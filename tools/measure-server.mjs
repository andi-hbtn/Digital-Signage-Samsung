#!/usr/bin/env node
/**
 * Serveri i provës i SAM-002. Punon në laptopin e pronarit, në të njëjtin rrjet me TV-në, dhe vetëm
 * gjatë seancës së matjeve.
 *
 * Pse server i yni dhe jo API-ja e vërtetë: pyetjet 2–4 duan të dinë **çfarë mbërriti** te serveri:
 * header-i `Authorization`, origjina dhe parapyetja e CORS-it. Këtë e tregon vetëm një server që e
 * regjistron. App-i i matjes gjithashtu nuk mban asnjë token të vërtetë (SAM-002, kriteri 5). Token-i
 * që dërgon është `matje-<runId>` dhe nuk vlen askund tjetër.
 *
 * Rrugët:
 * - `GET /ping`: a arrihet serveri nga TV-ja.
 * - `GET|HEAD /data/<MB>?id=`: bajta me model të njohur (`byteAt`), me `Range`. Header-at e kërkesës
 *   ruhen sipas `id`, që `GET /headers/<id>` t'i kthejë (pyetja 3).
 * - `/cors/none?id=`: pa asnjë header CORS, edhe te `OPTIONS`. `/cors/open?id=`: me `*` (kontrolli).
 *   Të dyja regjistrojnë metodën, origjinën dhe parapyetjen. `GET /cors/log?id=a,b` i kthen (pyetja 4).
 * - `GET|HEAD /media/<emri>`: skedarët e `npm run measure:media`, me `Range` (pyetjet 5, 6, 9).
 * - `POST /event`: një rresht te `events.jsonl` (pyetja 8: kur u nis app-i, edhe pas rrymës; pyetja 10:
 *   kur e humbi ekranin).
 * - `POST /report`: `<runId>.json`, dhe krahasimi i gjurmës së DUID-it me raportet e mëparshme
 *   (pyetja 7: «i njëjtë pas riinstalimit?»; `localStorage` fshihet me çinstalimin, kjo dosje jo).
 *
 * App-i dërgon `Content-Type: text/plain`: kërkesë «e thjeshtë», pa parapyetje. Kështu raporti
 * mbërrin edhe kur motori e zbaton CORS-in, dhe pikërisht këtë e mat pyetja 4.
 *
 * Pa varësi, vetëm `node:http`, që të niset me Node 20+ në çdo laptop.
 *
 * Përdorimi: `npm run measure:server [-- --port 8099 --media build/measure-media --reports build/measure-reports]`
 */
import { createServer } from 'node:http';
import {
  appendFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { networkInterfaces } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const MB = 1048576;
/** Pyetja 2 kërkon 200 MB. Mbi 1 GB nuk ka pyetje, ka vetëm CPU të djegur. */
export const MAX_DATA_MB = 1024;
const MAX_REPORT_BYTES = 4 * MB;
const MAX_EVENT_BYTES = 64 * 1024;
/** Kufijtë e kujtesës: serveri dëgjon në LAN, dhe një klient i keq nuk duhet ta rrisë pa fund. */
const MAX_IDS = 500;
const MAX_ENTRIES_PER_ID = 20;
const MAX_REPORT_FILES = 500;
const MAX_EVENTS_BYTES = 10 * MB;

export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MEDIA_NAME = /^[a-z0-9][a-z0-9._-]{0,80}$/;
const MIME = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.json': 'application/json; charset=utf-8',
};

/**
 * Bajti në pozicionin `i`. I njëjti funksion jeton te `measure/sam002/measure.js`, dhe testi provon
 * që të dy japin të njëjtën gjë. Modeli nuk përsëritet çdo 256 bajt: një shkarkim që ngatërron dy
 * blloqe (p.sh. vazhdon nga zero pas një ndërprerjeje) del si mospërputhje, jo si kopje e saktë.
 */
export function byteAt(i) {
  return (i + Math.floor(i / 256) * 7 + Math.floor(i / 65536) * 13) & 255;
}

export function patternChunk(start, length) {
  const out = Buffer.allocUnsafe(length);
  for (let k = 0; k < length; k += 1) out[k] = byteAt(start + k);
  return out;
}

/**
 * `Range: bytes=…`, vetëm një interval, në formën që dërgojnë `<video>` dhe menaxheri i shkarkimeve.
 * Kthen `null` kur header-i mungon, `{ start, end }` (përfshirës), ose `'invalid'` (→ 416).
 */
export function parseRange(header, size) {
  if (header === undefined || header === null || header === '') return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match || (match[1] === '' && match[2] === '')) return 'invalid';
  let start;
  let end;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (suffix === 0) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start > end || start >= size) return 'invalid';
  return { start, end };
}

const httpError = (status, message) => Object.assign(new Error(message), { status });

/** Një `%` i keqformuar është thjesht një emër që nuk ekziston, jo një gabim i serverit. */
const safeDecode = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return '';
  }
};

/** Gjurma e DUID-it te një raport. Vlera e papërpunuar nuk mbërrin kurrë këtu: app-i dërgon vetëm gjurmën. */
const duidFingerprintOf = (report) => report?.results?.q7_identiteti?.duid?.vlera?.fingerprint ?? null;

/** Pyetja 7: a është gjurma e kësaj nisjeje e njëjtë me ato të raporteve të mëparshme në dosje? */
export function compareDuid(report, reportsDir) {
  const mine = duidFingerprintOf(report);
  const earlier = [];
  const names = existsSync(reportsDir) ? readdirSync(reportsDir) : [];
  for (const name of names) {
    if (!name.endsWith('.json') || name === `${report.runId}.json`) continue;
    let other;
    try {
      other = JSON.parse(readFileSync(join(reportsDir, name), 'utf8'));
    } catch {
      continue;
    }
    const theirs = duidFingerprintOf(other);
    if (!theirs) continue;
    earlier.push({ runId: other.runId, startedAt: other.startedAt ?? null, fingerprint: theirs, same: mine !== null && theirs === mine });
  }
  earlier.sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
  return { fingerprint: mine, earlier };
}

/** Vlerat vijnë nga rrjeti dhe shkojnë te terminali: pa shenja kontrolli (sekuenca ANSI), dhe të shkurtra. */
const clean = (value) => String(value).replace(/\p{Cc}/gu, ' ').slice(0, 120);

/** Një ngjarje e app-it si fjali, që pronari ta ndjekë seancën pa hapur `events.jsonl`. */
export function describeEvent(event) {
  const parts = [`«${clean(event?.lloji ?? '?')}»`];
  if (event?.nisja !== undefined) parts.push(`nisja #${clean(event.nisja)}`);
  if (event?.ndodhi !== undefined) parts.push(clean(event.ndodhi));
  if (event?.sekondaNgaPrekja !== undefined) parts.push(`${clean(event.sekondaNgaPrekja)} s pa prekur telekomandën`);
  if (event?.mbrojtesi !== undefined) parts.push(`mbrojtësi: ${clean(event.mbrojtesi)}`);
  return parts.join(', ');
}

/**
 * Serveri, pa e nisur. Testi e nis në portën 0; CLI-ja në 8099 mbi të gjitha ndërfaqet, sepse TV-ja
 * e arrin vetëm nga LAN-i.
 */
export function createMeasureServer({ mediaDir, reportsDir, log = () => {} }) {
  const headersById = new Map();
  const corsById = new Map();

  const remember = (map, id, entry) => {
    if (!id || !ID_PATTERN.test(id)) return;
    if (!map.has(id)) {
      if (map.size >= MAX_IDS) map.delete(map.keys().next().value);
      map.set(id, []);
    }
    const list = map.get(id);
    if (list.length < MAX_ENTRIES_PER_ID) list.push(entry);
  };

  const send = (res, status, body, headers = {}) => {
    const isText = typeof body === 'string';
    const payload = body === undefined ? '' : isText ? body : JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': isText ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
      'Cache-Control': 'no-store',
      ...headers,
    });
    res.end(payload);
  };
  const open = { 'Access-Control-Allow-Origin': '*' };

  const readBody = (req, limit) =>
    new Promise((resolveBody, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (chunk) => {
        size += chunk.length;
        // Mbi kufirin, pjesa tjetër lexohet dhe hidhet: një përgjigje para fundit të trupit do e prishte
        // lidhjen te klienti, dhe 413-a nuk do lexohej. Mbi katër herë kufirin lidhja pritet.
        if (size > limit * 4) {
          req.destroy(httpError(413, `trupi kalon ${limit * 4} bajt`));
          return;
        }
        if (size <= limit) chunks.push(chunk);
      });
      req.on('end', () => {
        if (size > limit) reject(httpError(413, `trupi kalon ${limit} bajt`));
        else resolveBody(Buffer.concat(chunks).toString('utf8'));
      });
      req.on('error', reject);
    });

  const streamPattern = (res, start, end) => {
    let at = start;
    res.on('close', () => {
      at = end + 1;
    });
    const pump = () => {
      while (at <= end) {
        const length = Math.min(MB, end - at + 1);
        const ok = res.write(patternChunk(at, length));
        at += length;
        if (!ok) {
          res.once('drain', pump);
          return;
        }
      }
      res.end();
    };
    pump();
  };

  const rangeHeaders = (range, size) =>
    range ? { 'Content-Range': `bytes ${range.start}-${range.end}/${size}` } : {};

  const handleData = (req, res, mb, id) => {
    if (!Number.isInteger(mb) || mb < 1 || mb > MAX_DATA_MB) {
      send(res, 400, `madhësia duhet 1–${MAX_DATA_MB} MB`, open);
      return;
    }
    const size = mb * MB;
    const range = parseRange(req.headers.range, size);
    if (range === 'invalid') {
      send(res, 416, 'Range i pavlefshëm', { ...open, 'Content-Range': `bytes */${size}` });
      return;
    }
    remember(headersById, id, {
      method: req.method,
      at: new Date().toISOString(),
      authorization: req.headers.authorization ?? null,
      range: req.headers.range ?? null,
      userAgent: req.headers['user-agent'] ?? null,
      origin: req.headers.origin ?? null,
      headerNames: Object.keys(req.headers).sort(),
    });
    const start = range ? range.start : 0;
    const end = range ? range.end : size - 1;
    res.writeHead(range ? 206 : 200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      ...open,
      ...rangeHeaders(range, size),
    });
    if (req.method === 'HEAD') res.end();
    else streamPattern(res, start, end);
  };

  const handleMedia = (req, res, name) => {
    const root = resolve(mediaDir);
    const file = resolve(root, name);
    if (!MEDIA_NAME.test(name) || !file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
      send(res, 404, `«${name}» nuk ekziston. Prodhoji me: npm run measure:media`, open);
      return;
    }
    const size = statSync(file).size;
    const range = parseRange(req.headers.range, size);
    if (range === 'invalid') {
      send(res, 416, 'Range i pavlefshëm', { ...open, 'Content-Range': `bytes */${size}` });
      return;
    }
    const start = range ? range.start : 0;
    const end = range ? range.end : size - 1;
    res.writeHead(range ? 206 : 200, {
      'Content-Type': MIME[extname(name)] ?? 'application/octet-stream',
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      ...open,
      ...rangeHeaders(range, size),
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file, { start, end }).pipe(res);
  };

  /** `none` nuk kthen asnjë header CORS, as te parapyetja: ashtu si API-ja jonë sot. */
  const handleCors = (req, res, kind, id) => {
    remember(corsById, id, {
      kind,
      method: req.method,
      at: new Date().toISOString(),
      origin: req.headers.origin ?? null,
      authorization: req.headers.authorization ? 'po' : 'jo',
      contentType: req.headers['content-type'] ?? null,
      preflightMethod: req.headers['access-control-request-method'] ?? null,
      preflightHeaders: req.headers['access-control-request-headers'] ?? null,
    });
    const headers =
      kind === 'open'
        ? { ...open, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' }
        : {};
    if (req.method === 'OPTIONS') {
      res.writeHead(204, headers);
      res.end();
      return;
    }
    send(res, 200, `ok-${kind}`, headers);
  };

  const handleReport = async (req, res) => {
    const text = await readBody(req, MAX_REPORT_BYTES);
    let report;
    try {
      report = JSON.parse(text);
    } catch {
      throw httpError(400, 'raporti nuk është JSON');
    }
    if (!report || typeof report !== 'object' || !ID_PATTERN.test(String(report.runId))) {
      throw httpError(400, 'runId mungon ose ka shenja të palejuara');
    }
    mkdirSync(reportsDir, { recursive: true });
    const file = join(reportsDir, `${report.runId}.json`);
    if (!existsSync(file) && readdirSync(reportsDir).length >= MAX_REPORT_FILES) {
      throw httpError(507, `më shumë se ${MAX_REPORT_FILES} raporte; zhvendosi dosjen`);
    }
    writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
    const duid = compareDuid(report, reportsDir);
    log(`raporti ${report.runId} (${clean(report.mode ?? '?')}, ${Object.keys(report.results ?? {}).length} rezultate) → ${file}`);
    send(res, 200, { ok: true, saved: `${report.runId}.json`, duid }, open);
  };

  const handleEvent = async (req, res) => {
    const text = await readBody(req, MAX_EVENT_BYTES);
    let event;
    try {
      event = JSON.parse(text);
    } catch {
      event = { raw: text.slice(0, 2000) };
    }
    mkdirSync(reportsDir, { recursive: true });
    const file = join(reportsDir, 'events.jsonl');
    if (existsSync(file) && statSync(file).size > MAX_EVENTS_BYTES) throw httpError(507, 'events.jsonl kaloi 10 MB');
    const from = req.socket.remoteAddress ?? null;
    appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), from, event })}\n`);
    log(`ngjarje ${describeEvent(event)}, nga ${from}`);
    res.writeHead(204, open);
    res.end();
  };

  const route = async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://matje.local');
    const path = url.pathname;
    const id = url.searchParams.get('id') ?? '';
    const read = req.method === 'GET' || req.method === 'HEAD';
    let match;

    if (path === '/ping' && read) return send(res, 200, { ok: true, at: new Date().toISOString() }, open);
    if ((match = /^\/data\/(\d+)$/.exec(path)) && read) return handleData(req, res, Number(match[1]), id);
    if ((match = /^\/headers\/([^/]+)$/.exec(path)) && read) return send(res, 200, headersById.get(match[1]) ?? [], open);
    if (path === '/cors/log' && read) {
      const ids = id.split(',').filter((one) => ID_PATTERN.test(one));
      return send(res, 200, Object.fromEntries(ids.map((one) => [one, corsById.get(one) ?? []])), open);
    }
    if ((match = /^\/cors\/(none|open)$/.exec(path)) && ['GET', 'POST', 'OPTIONS'].includes(req.method ?? '')) {
      if (req.method === 'POST') await readBody(req, MAX_EVENT_BYTES);
      return handleCors(req, res, match[1], id);
    }
    if ((match = /^\/media\/([^/]+)$/.exec(path)) && read) return handleMedia(req, res, safeDecode(match[1]));
    if (path === '/report' && req.method === 'POST') return handleReport(req, res);
    if (path === '/event' && req.method === 'POST') return handleEvent(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...open, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
      return res.end();
    }
    return send(res, 404, 'Rrugë e panjohur. Shih koken e tools/measure-server.mjs.', open);
  };

  return createServer((req, res) => {
    route(req, res)
      .then(() => {
        // `/report` dhe `/event` shkruajnë rreshtin e tyre, me më shumë kuptim se një status.
        if (req.url === '/report' || req.url === '/event') return;
        log(`${req.method} ${req.url} → ${res.statusCode}`);
      })
      .catch((error) => {
        log(`${req.method} ${req.url} ✗ ${error.message}`);
        if (res.headersSent || !res.socket || res.socket.destroyed) {
          res.destroy();
          return;
        }
        send(res, error.status ?? 500, error.message, { ...open, Connection: 'close' });
      });
  });
}

function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((address) => address && address.family === 'IPv4' && !address.internal)
    .map((address) => address.address);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const arg = (name) => {
    const index = process.argv.indexOf(name);
    return index > -1 ? process.argv[index + 1] : undefined;
  };
  const port = Number(arg('--port') ?? process.env.MEASURE_PORT ?? 8099);
  const mediaDir = resolve(arg('--media') ?? join('build', 'measure-media'));
  const reportsDir = resolve(arg('--reports') ?? join('build', 'measure-reports'));
  if (!existsSync(join(mediaDir, 'manifest.json'))) {
    console.warn(`⚠ ${mediaDir}/manifest.json mungon. Pyetjet 5, 6 dhe 9 duan mediat: npm run measure:media`);
  }
  const server = createMeasureServer({ mediaDir, reportsDir, log: (line) => console.log(line) });
  server.listen(port, '0.0.0.0', () => {
    console.log(`Serveri i matjeve dëgjon te porta ${port}. Raportet shkojnë te ${reportsDir}`);
    const addresses = lanAddresses();
    if (addresses.length === 0) console.warn('⚠ Asnjë adresë IPv4 në LAN. A je lidhur me rrjetin e TV-së?');
    for (const ip of addresses) console.log(`  paketo me: npm run package:measure -- sam002 --server http://${ip}:${port}`);
    console.log('Ndale me Ctrl+C kur mbaron seanca.');
  });
}
