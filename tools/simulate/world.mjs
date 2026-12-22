/**
 * Bota rreth player-it simulues, në dy serverë të ndarë:
 * - **pajisja**: disku (një dosje e vërtetë) dhe menaxheri i shkarkimeve, që te Tizen-i rrinë jashtë app-it;
 * - **platforma**: `/player/*` sipas kontratës dhe mediat. Mund të «bjerë» pa prekur diskun.
 *
 * Platforma këtu është një zëvendësues: nuk vërteton payload-et siç i vërteton serveri i vërtetë.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve, sep } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const listen = (server, port = 0) =>
  new Promise((done, failed) => {
    server.once('error', failed);
    server.listen(port, '127.0.0.1', () => done(server.address().port));
  });

async function bodyOf(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/** Çdo përgjigje lejon origjinën `file://` të player-it, si `<access origin="*">` te `config.xml`. */
function reply(response, status, body = '', headers = {}) {
  const json = typeof body === 'object' && !Buffer.isBuffer(body);
  response.writeHead(status, { ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers });
  response.end(json ? JSON.stringify(body) : body);
}

/** Disku dhe menaxheri i shkarkimeve. `root` mban `wgt-private/…`, me emrat që përdor adapteri. */
export async function startDevice(root) {
  mkdirSync(join(root, 'wgt-private'), { recursive: true });
  const inside = (path) => {
    const full = resolve(root, path ?? '');
    if (!full.startsWith(root + sep)) throw new Error(`jashtë diskut të simulatorit: ${path}`);
    return full;
  };
  const walk = (directory) =>
    readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
      const path = `${directory}/${entry.name}`;
      return entry.isDirectory() ? [{ dir: path }, ...walk(path)] : [{ file: path }];
    });
  const running = new Set();
  /** Skedarët që disku nuk i jep te leximi i radhës. */
  const busy = new Set();

  async function download({ url, headers, directory, name }) {
    const cut = new AbortController();
    running.add(cut);
    try {
      const response = await fetch(url, { headers, signal: cut.signal });
      if (!response.ok || !response.body) return { error: `HTTP ${response.status}` };
      mkdirSync(inside(directory), { recursive: true });
      let free = name;
      for (let copy = 1; existsSync(inside(`${directory}/${free}`)); copy += 1) free = `${name}(${copy})`;
      const target = inside(`${directory}/${free}`);
      await pipeline(Readable.fromWeb(response.body), createWriteStream(target), { signal: cut.signal });
      return { name: free, bytes: statSync(target).size };
    } catch (error) {
      return { error: String(error) };
    } finally {
      running.delete(cut);
    }
  }

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://pajisja');
    const path = url.searchParams.get('path');
    const what = `${request.method} ${url.pathname}`;
    try {
      if (what === 'GET /disk') {
        const entries = walk('wgt-private');
        return reply(response, 200, {
          files: entries.flatMap((entry) => entry.file ?? []),
          dirs: ['wgt-private', ...entries.flatMap((entry) => entry.dir ?? [])],
        });
      }
      if (what === 'GET /disk/file' && busy.delete(path)) return reply(response, 503, 'disku është i zënë');
      if (what === 'GET /disk/file') return reply(response, 200, readFileSync(inside(path)));
      if (what === 'PUT /disk/file') writeFileSync(inside(path), await bodyOf(request));
      else if (what === 'DELETE /disk/file') rmSync(inside(path));
      else if (what === 'PUT /disk/dir') mkdirSync(inside(path), { recursive: true });
      else if (what === 'DELETE /disk/dir') rmSync(inside(path), { recursive: true, force: true });
      else if (what === 'POST /disk/move') renameSync(inside(url.searchParams.get('from')), inside(url.searchParams.get('to')));
      else if (what === 'POST /download') return reply(response, 200, await download(JSON.parse(await bodyOf(request))));
      else return reply(response, 404);
      return reply(response, 200);
    } catch (error) {
      return reply(response, 500, String(error));
    }
  });
  const port = await listen(server);
  return {
    url: `http://127.0.0.1:${port}`,
    root,
    /** Shkarkimet në rrugë ndalen aty ku janë; skedari i përgjysmuar mbetet në disk. */
    cutPower: () => running.forEach((download_) => download_.abort()),
    files: () => walk('wgt-private').flatMap((entry) => entry.file ?? []),
    read: (path) => JSON.parse(readFileSync(inside(path), 'utf8')),
    has: (path) => existsSync(inside(path)),
    /** Leximi i radhës i secilit prej tyre dështon, një herë. `stillBusy`: ata që player-i nuk i kërkoi. */
    failNextRead: (...paths) => paths.forEach((path) => busy.add(`wgt-private/${path}`)),
    stillBusy: () => [...busy],
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

const MIME = { mp4: 'video/mp4', jpg: 'image/jpeg', png: 'image/png', avif: 'image/avif' };

/** Aseti i manifestit për një skedar, me hash-in dhe madhësinë e vërtetë. */
function assetOf(locate, base, name, poster) {
  const bytes = readFileSync(locate(name));
  const mimeType = MIME[name.split('.').pop()];
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return {
    type: mimeType.startsWith('video/') ? 'VIDEO' : 'IMAGE',
    url: `${base}/media/${name}`,
    sizeBytes: bytes.length,
    mimeType,
    sha256,
    ...(poster ? { posterUrl: poster.url, posterSha256: poster.sha256 } : {}),
  };
}

/**
 * Manifesti v3 i një fushate. `zones` është lista e artikujve të çdo zone: `['skedari', sekonda]`.
 * Çdo video merr posterin e vet (`<emri>.jpg`), si te platforma (TASK-889).
 *
 * `later` është një fushatë e dytë me po aq zona, që e zë vendin e së parës mes `from` dhe `until` (ms), ose në çdo
 * dritare `[nga, deri]` të `windows`.
 */
export function manifestOf(content, locate, base) {
  const assets = {};
  const add = (name) => {
    const poster = name.endsWith('.mp4') ? assetOf(locate, base, name.replace(/mp4$/, 'jpg')) : undefined;
    const asset = assetOf(locate, base, name, poster);
    assets[asset.sha256] = asset;
    return asset.sha256;
  };
  let item = 100;
  const campaignOf = (id, { mode, zones, composite }) => ({
    id,
    layout: { mode, zoneCount: zones.length },
    zones: zones.map((items, index) => ({
      index,
      items: items.map(([name, durationSeconds]) => ({ playlistItemId: (item += 1), assetKey: add(name), durationSeconds })),
    })),
    ...(composite ? { composite: { assetKey: add(composite) } } : {}),
  });
  const campaigns = [campaignOf(1, content)];
  const schedules = [{ campaignId: 1, priority: 0, always: true }];
  if (content.later) {
    const { from, until, windows = [[from, until]] } = content.later;
    campaigns.push(campaignOf(2, content.later));
    for (const [start, end] of windows) {
      schedules.push({
        campaignId: 2, priority: 1, always: false, timezone: 'Europe/Tirane', daysOfWeek: 0,
        activeFrom: new Date(start).toISOString(), activeUntil: new Date(end).toISOString(), startTimeLocal: null, endTimeLocal: null,
      });
    }
  }
  const revision = createHash('sha256').update(JSON.stringify([campaigns, assets, schedules])).digest('hex');
  return { schemaVersion: 3, revision, schedules, campaigns, assets };
}

/** Ngadalëson një rrjedhë, që një ndërprerje rryme të bjerë edhe në mes të një shkarkimi. */
function throttle(bytesPerSecond) {
  return new Transform({
    highWaterMark: 64 * 1024,
    transform(chunk, _encoding, next) {
      setTimeout(() => next(null, chunk), (chunk.length / bytesPerSecond) * 1000);
    },
  });
}

/** `/player/*` dhe mediat. Çiftimi miratohet te pyetja e parë për gjendjen, përveçse kur `hold` e mban pezull. */
export async function startPlatform(library, content) {
  let published = null;
  /** Një version i ri i një skedari e zë vendin e të vjetrit; të tjerët mbeten. */
  const locate = (name) => [published, library].filter(Boolean).map((directory) => join(directory, name)).find((path) => existsSync(path)) ?? join(library, name);
  const seen = {
    enrollments: [], plays: [], errors: [], heartbeats: 0, rejectedPlays: 0, refused: [], sessions: 0,
    /** Versioni që player-i tha se ka, për secilën rrugë (SAM-012): paneli i operatorit tregon këtë, jo atë të paketës. */
    versions: { enroll: new Set(), session: new Set(), heartbeat: new Set() },
  };
  /** Lejet e luajtjeve (TASK-848). Serveri i vërtetë i firmos; këtu mbahen mend, dhe vlejnë njësoj. */
  const permits = new Map();
  let blocked = false;
  let held = false;
  let refusedUpTo = 0;
  const known = new Set();
  let downloadBytesPerSecond = Infinity;
  let skewMs = 0;

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://platforma');
    const path = url.pathname.replace('/api/v1', '');
    const token = request.headers['x-enrollment-token'];
    const device = seen.enrollments.find((entry) => entry.token === token);
    if (path.startsWith('/media/')) return sendMedia(request, response, locate(path.slice(7)));
    const text = (await bodyOf(request)).toString();
    const body = text ? JSON.parse(text) : {};
    const said = (route) => seen.versions[route].add(body.appVersion ?? '(pa version)');
    if (path === '/player/enroll') {
      said('enroll');
      let entry = device ?? seen.enrollments.find((known_) => known_.deviceId === body.deviceId && known_.status === 'PENDING');
      if (!entry) {
        entry = { id: seen.enrollments.length + 1, token: randomUUID(), status: 'PENDING', ...body };
        seen.enrollments.push(entry);
      }
      return reply(response, 201, { enrollmentId: entry.id, pairingCode: '482913', enrollmentToken: entry.token, expiresIn: 900 });
    }
    if (path.endsWith('/status') && path.startsWith('/player/enroll/')) {
      if (!device) return reply(response, 404, {});
      device.status = blocked ? 'SUSPENDED' : held ? 'PENDING' : 'ACTIVATED';
      return reply(response, 200, { deviceId: device.deviceId, activationStatus: device.status, name: 'Simulator', suspendedBy: blocked ? 'DEVICE' : null });
    }
    if (path === '/player/session') {
      said('session');
      if (!device) return reply(response, 401, {});
      if (blocked) return reply(response, 403, {});
      seen.sessions += 1;
      return reply(response, 201, { accessToken: `sesion-${seen.sessions}`, tokenType: 'Bearer', expiresIn: 3600, device: { id: device.id, deviceId: device.deviceId, name: 'Simulator' } });
    }
    if (request.headers.authorization !== `Bearer sesion-${seen.sessions}` || seen.sessions <= refusedUpTo) return reply(response, 401, {});
    if (blocked) return reply(response, 403, {});
    const serverTime = new Date(Date.now() + skewMs).toISOString();
    if (path === '/player/heartbeat') {
      seen.heartbeats += 1;
      said('heartbeat');
      return reply(response, 201, { status: 'ok', serverTime, nextHeartbeatIn: 60 });
    }
    if (path === '/player/manifest') {
      const manifest = manifestOf(content, locate, `http://127.0.0.1:${port}`);
      // Si `@Header` te serveri i vërtetë: pa të, shfletuesi do ta kthente vetë manifestin e vjetër nga kujtesa e tij.
      const headers = { ETag: `"${manifest.revision}"`, 'Cache-Control': 'no-store, no-cache, must-revalidate' };
      if (request.headers['if-none-match'] === headers.ETag) return reply(response, 304, '', headers);
      const proofToken = `leja-${permits.size + 1}`;
      const items = manifest.campaigns.flatMap((campaign) => campaign.zones.flatMap((zone) => zone.items.map((item) => item.playlistItemId)));
      permits.set(proofToken, { revision: manifest.revision, items, issuedAt: Date.now(), valid: true });
      return reply(response, 200, { ...manifest, serverTime, proofToken }, headers);
    }
    if (path === '/player/telemetry') {
      const permit = permits.get(request.headers['x-manifest-capability']);
      const results = body.events.map((event, index) => {
        const reason = refusalOf(event, permit);
        if (reason) {
          seen.refused.push({ ...event, reason });
          return { occurrenceId: event.occurrenceId, index, disposition: 'rejected', reason };
        }
        const duplicate = known.has(event.occurrenceId);
        known.add(event.occurrenceId);
        if (!duplicate) seen.plays.push(event);
        else seen.rejectedPlays += 1;
        return { occurrenceId: event.occurrenceId, index, disposition: duplicate ? 'duplicate' : 'accepted' };
      });
      const count = (kind) => results.filter((result) => result.disposition === kind).length;
      return reply(response, 200, { results, accepted: count('accepted'), duplicate: count('duplicate'), rejected: count('rejected') });
    }
    if (path === '/player/playback-errors') {
      seen.errors.push(body);
      return reply(response, 201, {});
    }
    return reply(response, 404, {});
  });

  /** `manifestProofCovers` te serveri i vërtetë: revizioni, artikulli, dhe fillimi jo para lëshimit të lejes. */
  function refusalOf(event, permit) {
    if (!permit) return 'leja mungon';
    if (!permit.valid) return 'leja skadoi';
    if (event.manifestRevision !== permit.revision) return 'revizion tjetër nga ai i lejes';
    if (!permit.items.includes(event.playlistItemId)) return `artikulli ${event.playlistItemId} nuk është te leja`;
    return Date.parse(event.playedAt) < permit.issuedAt - 300_000 ? 'luajtja është më e vjetër se leja' : null;
  }

  /**
   * Imazhet mbahen nga kujtesa e shfletuesit me të njëjtin header si te serveri (`security-headers.ts`). Videoja jo:
   * motori i TV-së e merr vetë nga rrjeti në çdo nisje, si u mat te LG 55NANO763QA (LG-034).
   */
  function sendMedia(request, response, file) {
    if (!existsSync(file)) return reply(response, 404);
    const size = statSync(file).size;
    const type = MIME[file.split('.').pop()];
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Number(range[2]) : size - 1;
    response.writeHead(range ? 206 : 200, {
      'Content-Type': type,
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Cache-Control': type.startsWith('video/') ? 'no-store' : 'public, max-age=31536000, immutable',
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
    });
    const source = createReadStream(file, { start, end });
    const steps = Number.isFinite(downloadBytesPerSecond) ? [source, throttle(downloadBytesPerSecond), response] : [source, response];
    pipeline(steps).catch(() => {}); // pajisja e mbylli lidhjen: rryma iku ose videoja u ndërrua
  }

  const port = await listen(server);
  const stop = () => {
    server.closeAllConnections();
    server.close();
  };
  return {
    url: `http://127.0.0.1:${port}`,
    seen,
    publish: (directory) => (published = directory),
    locate,
    slowDownloads: (bytesPerSecond) => (downloadBytesPerSecond = bytesPerSecond),
    /** Sa përpara reales është ora që jep serveri; për TV-në, kjo është njësoj si një orë e gabuar. */
    skewClock: (ms) => (skewMs = ms),
    /** Lejet e lëshuara deri tani skadojnë, si pas 8 ditësh. */
    expirePermits: () => permits.forEach((permit) => (permit.valid = false)),
    /** Çdo sesion i dhënë refuzohet me `401`, si kur ndërrohet sekreti i serverit. I riu pranohet. */
    forgetSessions: () => (refusedUpTo = seen.sessions),
    /** Askush nuk e ka shkruar ende kodin te paneli. */
    hold: (value) => (held = value),
    /** Pajisja pezullohet nga paneli, ose lirohet. */
    block: (value) => (blocked = value),
    networkDown: stop,
    networkUp: () => listen(server, port),
    close: stop,
  };
}
