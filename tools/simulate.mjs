#!/usr/bin/env node
/**
 * Player-i i ndërtuar, i luajtur në një Chromium të vërtetë kundrejt një Tizen-i simulues.
 *
 * Provon rrugën e plotë të paketës para se të ketë TV: çiftimi, shkarkimi në disk, sha256, luajtja nga
 * `file:///…`, nisja pa rrjet, ndërprerjet e rrymës, Home → kthim, dhe a thotë proof-of-play atë që pa ekrani.
 *
 * **Nuk provon asgjë për TV-në.** Motori është Chromium-i i sotëm dhe jo ai i Tizen-it, dekoderi është
 * softuerik, dhe `tizen` është leximi ynë i referencës. Asnjë numër këtu nuk mbyll një kriter që kërkon
 * pajisje.
 *
 * Përdorimi: npm run simulate [-- <prova>…] [--seconds 60] [--cuts 15]
 * Kërkon `ffmpeg` dhe një Chromium (`CHROME=<rruga>`, ose ai i Playwright-it). Nuk është pjesë e `npm run gate`.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'vite';
import { findChrome, openPage } from './simulate/browser.mjs';
import { comparePlays, fromFirstPaint, showsOf, zoneReport } from './simulate/report.mjs';
import { manifestOf, startDevice, startPlatform } from './simulate/world.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'build', 'simulate');
const MEDIA = join(OUT, 'media');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Video H.264 me zë, si ato që ngarkohen te paneli; `hue` i bën të dallueshme me sy. */
const VIDEOS = { 'reklama-a.mp4': [8, 0], 'reklama-b.mp4': [12, 120], 'reklama-c.mp4': [10, 240], 'e-gjate.mp4': [20, 60], 'kompozit.mp4': [11, 180], 'shkurt.mp4': [2, 300] };
const IMAGES = ['oferta.avif', 'menu.jpg', 'logo.png'];
/** Skedar i plotë, me hash-in e vet, që motori nuk e hap dot: AVIF-i për një TV Tizen 5.0–6.0. */
const UNKNOWN_FORMAT = 'i-panjohur.avif';

const FULL = { mode: 'FULL_SCREEN', zones: [[['reklama-a.mp4', 8], ['oferta.avif', 5], ['reklama-b.mp4', 12]]] };
const ZONES = {
  mode: 'FOUR_ZONE_VERTICAL',
  zones: [[['reklama-a.mp4', 8]], [['oferta.avif', 6], ['menu.jpg', 6]], [['logo.png', 5], ['menu.jpg', 7]]],
};
/** Tri zona me video: më shumë se dekoderat. Pa të përbërën, zonat e marrin dekoderin me radhë. */
const VIDEO_ZONES = { mode: 'FOUR_ZONE_VERTICAL', zones: [[['reklama-a.mp4', 8]], [['reklama-b.mp4', 12]], [['reklama-c.mp4', 10]]] };
const COMPOSITE = { ...VIDEO_ZONES, composite: 'kompozit.mp4' };
const LONG = { mode: 'FULL_SCREEN', zones: [[['e-gjate.mp4', 20], ['menu.jpg', 5]]] };
/** Kalime sa më të shpeshta: imazhe 1-sekondëshe dhe një video 2-sekondëshe, në po aq zona sa `COMPOSITE`. */
const CHURN = { mode: 'FOUR_ZONE_VERTICAL', zones: [[['shkurt.mp4', 2], ['menu.jpg', 1]], [['oferta.avif', 1], ['logo.png', 1]], [['logo.png', 1], ['menu.jpg', 1], ['oferta.avif', 1]]] };

function ffmpeg(...args) {
  const { status, stderr } = spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { encoding: 'utf8' });
  if (status !== 0) throw new Error(`ffmpeg: ${stderr}`);
}

/** Mediat prodhohen një herë. Posteri i çdo videoje është kuadri i saj i parë, si te videoja e përbërë. */
function ensureMedia() {
  mkdirSync(MEDIA, { recursive: true });
  for (const [name, [seconds, hue]] of Object.entries(VIDEOS)) {
    const path = join(MEDIA, name);
    if (existsSync(path)) continue;
    ffmpeg('-f', 'lavfi', '-i', `testsrc2=size=1920x1080:rate=30:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`,
      '-vf', `hue=h=${hue}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', path);
    ffmpeg('-i', path, '-frames:v', '1', '-q:v', '3', path.replace(/mp4$/, 'jpg'));
  }
  for (const [index, name] of IMAGES.entries()) {
    const path = join(MEDIA, name);
    const still = name.endsWith('.avif') ? ['-c:v', 'libaom-av1', '-still-picture', '1', '-cpu-used', '8', '-pix_fmt', 'yuv420p'] : [];
    if (!existsSync(path)) ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=1', '-vf', `hue=h=${45 + index * 90}:s=2`, '-frames:v', '1', ...still, path);
  }
  const header = Buffer.from('\0\0\0\x1cftypavif\0\0\0\0avifmif1miaf', 'latin1');
  writeFileSync(join(MEDIA, UNKNOWN_FORMAT), Buffer.concat([header, Buffer.alloc(4_000, 'format i panjohur')]));
}

let building = Promise.resolve();
/** Një nga një: konfigurimi i Vite-s e lexon track-un dhe adresën nga mjedisi i procesit. */
function buildPlayer(track, apiBaseUrl, outDir) {
  building = building.then(async () => {
    Object.assign(process.env, { TRACK: track, API_BASE_URL: apiBaseUrl });
    await build({ root: ROOT, configFile: join(ROOT, 'vite.config.ts'), logLevel: 'error', build: { outDir, emptyOutDir: true } });
  });
  return building;
}

let pageScript;
function bundlePageScript() {
  pageScript ??= build({
    root: ROOT, configFile: false, logLevel: 'error',
    build: { write: false, minify: false, target: 'esnext', lib: { entry: join(ROOT, 'tools/simulate/page.ts'), formats: ['iife'], name: 'simulatorPage' } },
  }).then(([bundle]) => bundle.output[0].code);
  return pageScript;
}

/**
 * RSS-ja e proceseve nën shfletuesin `pid`, në KB, sipas llojit (`renderer`, `gpu-process`…): te `renderer` rrinë
 * faqja, imazhet e dekoduara dhe dekoderi i videos.
 */
function processKb(browserPid) {
  const { stdout, status } = spawnSync('ps', ['-eo', 'pid=,ppid=,rss=,args='], { encoding: 'utf8' });
  if (status !== 0) return null;
  const rows = stdout.trim().split('\n').map((line) => {
    const [pid, ppid, rss, ...args] = line.trim().split(/\s+/);
    return { pid: Number(pid), ppid: Number(ppid), rss: Number(rss), args: args.join(' ') };
  });
  const family = new Set([browserPid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const row of rows) {
      if (!family.has(row.pid) && family.has(row.ppid)) grew = family.add(row.pid) !== null;
    }
  }
  const byType = {};
  for (const row of rows.filter((candidate) => family.has(candidate.pid))) {
    const type = /--type=([\w-]+)/.exec(row.args)?.[1] ?? 'browser';
    byType[type] = (byType[type] ?? 0) + row.rss;
    if (type === 'renderer') byType[`renderer-${String(row.pid)}`] = row.rss;
  }
  return byType;
}

/** TV-ja e secilës provë, sipas emrit: kontrollet e përbashkëta (`versionProblems`) i lexojnë pasi prova mbaron. */
const tvs = new Map();

/**
 * Një TV i simuluar: disku dhe profili i shfletuesit mbeten mes nisjeve, si te pajisja.
 * `oldEngine`: faqja humb çdo funksion dhe stil që Chromium 53 nuk e ka (`page.ts`).
 */
async function createTv(name, track, content, { oldEngine = false, size } = {}) {
  const dir = join(OUT, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const platform = await startPlatform(MEDIA, content);
  const device = await startDevice(join(dir, 'disku'));
  await buildPlayer(track, `${platform.url}/api/v1/`, join(dir, 'app'));
  // Versioni që TV-ja lexon nga paketa, ku e vulos build-i. Player-i duhet të raportojë po këtë.
  const version = /<widget\b[^>]*\sversion="([^"]*)"/.exec(readFileSync(join(dir, 'app', 'config.xml'), 'utf8'))?.[1] ?? null;
  const zones = content.zones.length;
  const script = `var __SIMULATOR__ = ${JSON.stringify({ disk: device.url, root: device.root, zones, oldEngine })};\n${await bundlePageScript()}`;
  /** Mostrat e çdo nisjeje, më vete: një luajtje e prerë nga rryma nuk raportohet, dhe ashtu duhet. */
  const boots = [];
  const lines = [];
  let page = null;

  const collect = async () => {
    boots.at(-1).push(...(await page.evaluate('simulator.take()')));
  };
  const queued = (name) => device.files().filter((path) => name.test(path)).flatMap((path) => device.read(path).entries);
  const tv = {
    name, platform, device, boots, lines, zones, content, version,
    samples: () => boots.at(-1),
    /** `forgetful`: kujtesa e shfletuesit u zbraz ndërkohë, pra asnjë media nuk gjendet te pajisja. */
    powerOn: async ({ forgetful = false } = {}) => {
      if (forgetful) rmSync(join(dir, 'profili', 'Default', 'Cache'), { recursive: true, force: true });
      boots.push([]);
      const log = (line) => lines.push(`${new Date().toISOString().slice(11, 23)} ${line}`);
      page = await openPage({ chrome, page: join(dir, 'app', 'index.html'), script, profile: join(dir, 'profili'), log, size });
    },
    powerOff: async () => {
      device.cutPower();
      await page.kill();
    },
    watch: async (ms) => {
      for (const end = Date.now() + ms; Date.now() < end; ) {
        await sleep(Math.min(500, Math.max(1, end - Date.now())));
        await collect();
      }
    },
    until: async (what, condition, ms) => {
      for (const end = Date.now() + ms; ; await sleep(100)) {
        await collect();
        if (await condition()) return;
        if (Date.now() > end) throw new Error(`${name}: ${what} nuk ndodhi për ${ms / 1000} s. Log-u:\n  ${lines.slice(-15).join('\n  ')}`);
      }
    },
    /** Çdo zonë shfaq përmbajtje. Figura e një zone që pret dekoderin është po ashtu përmbajtje e saj. */
    playing: () => boots.at(-1).at(-1)?.zones.every((seen) => seen.paints === 'video' || seen.paints === 'image') ?? false,
    /** Home: platforma e fsheh faqen, e ndal videon pa e pyetur dhe ia ndal JavaScript-in. */
    home: async () => {
      await collect();
      const { targetId } = await page.send('Target.createTarget', { url: 'about:blank' });
      await page.evaluate('document.querySelectorAll("video").forEach((video) => video.pause())');
      await page.send('Page.setWebLifecycleState', { state: 'frozen' });
      return async () => {
        await page.send('Page.setWebLifecycleState', { state: 'active' });
        await page.send('Target.activateTarget', { targetId: page.tab });
        await page.send('Target.closeTarget', { targetId });
      };
    },
    screenshot: async (file = 'ekrani') => {
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(dir, `${file}.png`), Buffer.from(data, 'base64'));
    },
    /** Çfarë lexon njeriu në ekran, dhe sa piksela dalin jashtë tij. */
    screen: () => page.evaluate(`({ text: document.body.innerText, size: [innerWidth, innerHeight],
      outside: Math.max(document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight) })`),
    /** Kujtesa pas një pastrimi të plotë (GC): JavaScript-i, DOM-i, elementet e medias dhe proceset që vizatojnë. */
    memory: async (compositeKey) => {
      // Motori mban 1 000 mesazhet e fundit të konsolës, edhe pa DevTools: kosto e kufizuar, që para se të mbushet
      // duket si rrjedhje. Hiqen para çdo matjeje, që rritja e mbetur të jetë vetëm e player-it.
      await page.send('Runtime.discardConsoleEntries');
      await page.send('HeapProfiler.collectGarbage');
      const [{ usedSize }, counters, media] = await Promise.all([
        page.send('Runtime.getHeapUsage'),
        page.send('Memory.getDOMCounters'),
        page.evaluate(`({ videos: document.getElementsByTagName('video').length, images: document.images.length,
          composite: Array.from(document.querySelectorAll('video')).some((video) => (video.currentSrc || video.src).endsWith(${JSON.stringify(compositeKey)})) })`),
      ]);
      const processes = processKb(page.pid);
      // Procesi `renderer` më i madh është ai i faqes; të tjerët janë të shfletuesit vetë.
      const renderers = Object.entries(processes ?? {}).filter(([type]) => type.startsWith('renderer-')).map(([, kb]) => kb);
      return {
        t: Date.now(), heapBytes: usedSize, nodes: counters.nodes, listeners: counters.jsEventListeners, ...media,
        rendererKb: renderers.length > 0 ? Math.max(...renderers) : null, processes,
      };
    },
    /**
     * Fotografia e kujtesës së JavaScript-it, pas një GC: hapet te DevTools (Memory → Load), dhe dy të tilla krahasohen
     * aty. Kur prova e kujtesës dështon, ato tregojnë çfarë u shtua dhe kush e mban.
     */
    heapSnapshot: async (file) => {
      const chunks = [];
      page.on('HeapProfiler.addHeapSnapshotChunk', ({ chunk }) => chunks.push(chunk));
      try {
        await page.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
      } finally {
        page.on('HeapProfiler.addHeapSnapshotChunk', null);
      }
      writeFileSync(join(dir, file), chunks.join(''));
    },
    /** Motori e merr vesh vetë që lidhja u kthye, para se të përgjigjet serveri. */
    tellOnline: () => page.evaluate("void dispatchEvent(new Event('online'))"),
    /** Luajtjet e raportuara: ato që mori platforma, dhe ato që ende presin në diskun e pajisjes. */
    plays: () => [...platform.seen.plays, ...queued(/\/outbox\/proof-of-play(-\d+)?\.json$/)],
    /** Njësoj për gabimet e luajtjes. */
    errors: () => [...platform.seen.errors, ...queued(/\/outbox\/playback-errors\.json$/)],
    close: async () => {
      await page?.kill();
      writeFileSync(join(dir, 'player.log'), lines.join('\n'));
      platform.close();
      device.close();
    },
  };
  tvs.set(name, tv);
  return tv;
}

/** Artikujt që përfaqëson një burim te një zonë, sipas manifestit që mori player-i. */
function itemsOf(tv) {
  const manifest = manifestOf(tv.content, tv.platform.locate, tv.platform.url);
  const keyOf = (src) => (src.startsWith('file:') ? basename(src) : Object.keys(manifest.assets).find((key) => manifest.assets[key].url === src));
  return (zone, src) => {
    const key = keyOf(src);
    if (key === undefined) return []; // posteri i një videoje: figurë, jo artikull
    return manifest.campaigns.flatMap(({ zones, composite }) => {
      const { items } = zones[zone];
      return key === composite?.assetKey ? [items[0].playlistItemId] : items.filter((item) => item.assetKey === key).map((item) => item.playlistItemId);
    });
  };
}

const problem = (failed, text) => (failed ? [text] : []);

/** Zona që pret radhën e dekoderit e raporton vetë pritjen (LG-026): paralajmërim, jo dështim. */
const isWaitingForDecoder = (error) => error.errorCode === 'DECODER_BUDGET_DENIED';

/** Sa herë një zonë provoi një artikull që nuk u hap. */
const attempts = (tv) => tv.lines.filter((line) => line.includes('gabim luajtjeje')).length;

/** Çfarë nuk duhet të ndodhë kurrë gjatë luajtjes, për çdo nisje. `expected`: gabimet që prova i shkakton vetë. */
function playbackProblems(tv, allSamples = tv.samples(), expected = () => false) {
  const boot = fromFirstPaint(allSamples);
  const broken = [...new Set(boot.flatMap((sample) => sample.broken))];
  const zones = Array.from({ length: tv.zones }, (_, zone) => zoneReport(boot, zone));
  const inBoot = (play) => Date.parse(play.playedAt) <= (boot.at(-1)?.t ?? 0);
  const plays = comparePlays(boot, tv.plays().filter(inBoot), itemsOf(tv), tv.zones);
  const decoders = Math.max(0, ...boot.map((sample) => sample.decoders));
  return {
    zones,
    plays: { reported: plays.reported, phantom: plays.phantom.length, missing: plays.missing.length },
    decoders,
    problems: [
      ...zones.flatMap((zone, index) => [
        ...problem(zone.black.count > 0, `zona ${index}: ${zone.black.count} dritare të zeza, më e gjata ${zone.black.longestMs} ms`),
        ...problem(zone.frozen.count > 0, `zona ${index}: ${zone.frozen.count} ngrirje, më e gjata ${zone.frozen.longestMs} ms`),
      ]),
      ...problem(plays.phantom.length > 0, `proof-of-play: ${plays.phantom.length} luajtje që ekrani nuk i pa: ${JSON.stringify(plays.phantom[0])}`),
      ...problem(plays.missing.length > 0, `proof-of-play: ${plays.missing.length} shfaqje pa raport: ${JSON.stringify(plays.missing[0])}`),
      ...problem(decoders > 1, `${decoders} video njëherësh, me buxhet 1`),
      ...problem(tv.platform.seen.refused.length > 0, `serveri refuzoi ${tv.platform.seen.refused.length} luajtje: ${tv.platform.seen.refused[0]?.reason}`),
      ...problem(broken.length > 0, `imazh i prishur në ekran: ${broken.map((src) => basename(src)).join(', ')}`),
      ...tv.platform.seen.errors.filter((error) => !isWaitingForDecoder(error) && !expected(error)).map((error) => `gabim luajtjeje: ${error.errorCode} — ${error.message}`),
      ...tv.lines.filter((line) => line.includes('GABIM NË FAQE')),
    ],
  };
}

/**
 * SAM-012, rruga A: paneli i operatorit tregon versionin që raporton player-i, jo atë që TV-ja instaloi. Çiftimi, sesioni
 * dhe çdo heartbeat duhet të mbajnë versionin e `config.xml`-së së paketës. Përndryshe një ekran që nuk u përditësua
 * duket i përditësuar, ose serveri kërkon përditësim pa fund (`426`, `vite.config.ts`). E kontrollon çdo provë.
 * Heartbeat-i i parë vjen deri një minutë pas çiftimit (bërthama pret 60 s kur ende s'ka sesion), ndaj një provë më e
 * shkurtër sheh vetëm çiftimin dhe sesionin; `ora` dhe `sesioni` presin gjithmonë heartbeat-in.
 */
function versionProblems(tv) {
  if (!tv) return [];
  return Object.entries(tv.platform.seen.versions).flatMap(([route, said]) => {
    const wrong = [...said].filter((version) => version !== tv.version);
    return problem(wrong.length > 0, `${route}: player-i raportoi ${wrong.join(', ')}, paketa është ${tv.version}`);
  });
}

/** Luajtje e pandërprerë, nga çasti kur çdo zonë ka përmbajtje. */
const playback = (track, content, engine) => async (name, { seconds }) => {
  const tv = await createTv(name, track, content, engine);
  try {
    await tv.powerOn();
    const started = Date.now();
    await tv.until('luajtja e parë', tv.playing, 40_000);
    const firstContentMs = Date.now() - started;
    tv.samples().length = 0;
    await tv.watch(seconds * 1000);
    await tv.screenshot();
    return { firstContentMs, ...playbackProblems(tv) };
  } finally {
    await tv.close();
  }
};

/** Pa rrjet: dy nisje nga disku, pastaj rrjeti kthehet dhe çdo luajtje mbërrin një herë të vetme. */
async function offline(name) {
  const tv = await createTv(name, 'signage', ZONES);
  try {
    await tv.powerOn();
    await tv.until('luajtja e parë', tv.playing, 40_000);
    await tv.watch(14_000);
    tv.platform.networkDown();
    const starts = [];
    for (let boot = 0; boot < 2; boot += 1) {
      await tv.powerOff();
      const at = Date.now();
      await tv.powerOn();
      await tv.until('luajtja pa rrjet', tv.playing, 20_000);
      starts.push(Date.now() - at);
      await tv.watch(16_000);
    }
    const waiting = tv.plays().length - tv.platform.seen.plays.length;
    await tv.platform.networkUp();
    // Laku i sinkronizimit punon një herë në minutë.
    await tv.until('dërgimi pas kthimit të rrjetit', () => tv.platform.seen.plays.length >= waiting, 75_000);
    await tv.watch(1_000);
    const perBoot = tv.boots.map((boot) => playbackProblems(tv, boot));
    return {
      startsMs: starts,
      waiting,
      arrived: tv.platform.seen.plays.length,
      enrollments: tv.platform.seen.enrollments.length,
      problems: [
        ...new Set(perBoot.flatMap((report) => report.problems)),
        ...problem(waiting === 0, 'asnjë luajtje nuk u ruajt pa rrjet: prova nuk provoi asgjë'),
        ...problem(tv.platform.seen.rejectedPlays > 0, `${tv.platform.seen.rejectedPlays} luajtje u dërguan dy herë`),
        ...problem(tv.platform.seen.enrollments.length !== 1, `${tv.platform.seen.enrollments.length} çiftime në vend të një`),
      ],
    };
  } finally {
    await tv.close();
  }
}

/** Rryma ikën në çaste të rastit, ndërsa fushata ndryshon në çdo nisje dhe shkarkimi është i ngadaltë. */
async function powerCuts(name, { cuts }) {
  const tv = await createTv(name, 'signage', ZONES);
  const original = readFileSync(join(MEDIA, 'reklama-a.mp4'));
  const variants = join(OUT, name, 'media');
  mkdirSync(variants);
  let seed = 20261218;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  try {
    tv.platform.slowDownloads(3_000_000);
    const times = [];
    for (let cut = 0; cut <= cuts; cut += 1) {
      tv.platform.publish(variantOf(original, cut, variants));
      await tv.powerOn();
      if (cut === cuts) break;
      times.push(Math.round(100 + random() * 7_000));
      await sleep(times.at(-1));
      await tv.powerOff();
    }
    const last = createHash('sha256').update(readFileSync(join(variants, 'reklama-a.mp4'))).digest('hex');
    await tv.until('fushata e fundit', () => tv.playing() && tv.samples().at(-1).zones[0].src.endsWith(last), 60_000);
    const files = tv.device.files();
    const left = files.filter((path) => path.includes('.part') || path.startsWith('wgt-private/staging/'));
    const broken = files.filter((path) => /\/blobs\/[a-f0-9]{64}$/.test(path)).filter((path) => {
      return createHash('sha256').update(readFileSync(join(tv.device.root, path))).digest('hex') !== basename(path);
    });
    return {
      cuts: times.length,
      finished: tv.lines.filter((line) => line.includes('u krye shkrimi')).length,
      dropped: tv.lines.filter((line) => line.includes('u fshi shkarkimi')).length,
      enrollments: tv.platform.seen.enrollments.length,
      problems: [
        ...problem(left.length > 0, `mbetje në disk: ${left.join(', ')}`),
        ...problem(broken.length > 0, `blob-e të prishura: ${broken.join(', ')}`),
        ...problem(tv.platform.seen.enrollments.length !== 1, `${tv.platform.seen.enrollments.length} çiftime në vend të një`),
        ...tv.lines.filter((line) => line.includes('GABIM NË FAQE')),
      ],
    };
  } finally {
    await tv.close();
  }
}

/** E njëjta video me një kuti `free` në fund: luan njësoj, por hash-i është i ri dhe shkarkohet përsëri. */
function variantOf(original, number, directory) {
  const box = Buffer.alloc(16);
  box.writeUInt32BE(16, 0);
  box.write('free', 4);
  box.writeUInt32BE(number, 12);
  writeFileSync(join(directory, 'reklama-a.mp4'), Buffer.concat([original, box]));
  return directory;
}

/** Home në mes të një videoje 20-sekondëshe, me platformën që e lë të ndalur, dhe kthimi pas 5 sekondash. */
async function homeAndBack(name) {
  const tv = await createTv(name, 'signage', LONG);
  try {
    await tv.powerOn();
    await tv.until('videoja', () => tv.samples().at(-1)?.zones[0].paints === 'video' && tv.samples().at(-1).zones[0].time > 3, 60_000);
    const back = await tv.home();
    const stoppedAt = tv.samples().at(-1).zones[0].time;
    await sleep(5_000);
    const returned = Date.now();
    await back();
    const moved = () => tv.samples().find((sample) => sample.t >= returned && (sample.zones[0].time ?? 0) > stoppedAt + 0.5);
    await tv.until('rinisja e videos', moved, 45_000);
    return {
      resumedMs: moved().t - 500 - returned,
      problems: problem(moved().t - returned > 2_000, `videoja qëndroi e ngrirë ${moved().t - returned} ms pas kthimit`),
    };
  } finally {
    await tv.close();
  }
}

/**
 * Ora kthehet tri ditë prapa ndërsa luan, si kur një TV me datë të gabuar merr orën e saktë. Asnjë imazh nuk guxon të
 * rrijë më gjatë se koha e vet, dhe asnjë luajtje të raportohet më e gjatë se artikulli (LG-041).
 */
async function clockCorrected(name) {
  const tv = await createTv(name, 'signage', ZONES);
  const { seen, skewClock } = tv.platform;
  try {
    skewClock(3 * 24 * 3_600_000);
    await tv.powerOn();
    await tv.until('luajtja e parë', tv.playing, 40_000);
    const before = seen.heartbeats;
    skewClock(0);
    await tv.until('korrigjimi i orës', () => seen.heartbeats > before, 75_000);
    tv.samples().length = 0;
    await tv.watch(20_000);
    const longestImageMs = Math.max(...[1, 2].flatMap((zone) => showsOf(tv.samples(), zone)).map((show) => show.to - show.from));
    const longestPlay = Math.max(...tv.plays().map((play) => play.durationSeconds));
    const report = playbackProblems(tv);
    return {
      longestImageMs,
      longestPlay,
      ...report,
      problems: [
        ...problem(longestImageMs > 9_000, `një imazh 5–7 s qëndroi ${longestImageMs} ms në ekran`),
        ...problem(longestPlay > 9, `një artikull 5–8 s u raportua me ${longestPlay} s`),
        ...report.problems,
      ],
    };
  } finally {
    await tv.close();
  }
}

/**
 * Pa rrjet, fushata e dytë fillon dhe mbaron në orën e vet: oraret i kontrollon pajisja (LG-045). Vonesa e lejuar
 * është kontrolli çdo 10 s plus artikulli që luan, sepse kalimi bëhet në kufirin e tij. Fushatat nuk kanë asnjë
 * skedar të përbashkët, që çdo shfaqje të njihet se cilës i përket.
 */
async function offlineSchedule(name) {
  const from = Date.now() + 40_000;
  const until = from + 30_000;
  const later = { mode: 'FULL_SCREEN', zones: [[['menu.jpg', 5], ['reklama-a.mp4', 8]]], from, until };
  const tv = await createTv(name, 'signage', { mode: 'FULL_SCREEN', zones: [[['logo.png', 5], ['oferta.avif', 5]]], later });
  try {
    await tv.powerOn();
    await tv.until('luajtja e parë', tv.playing, 30_000);
    tv.platform.networkDown();
    await tv.watch(until + 20_000 - Date.now());
    const late = showsOf(tv.samples(), 0).filter((show) => itemsOf(tv)(0, show.src).some((item) => item >= 103));
    const startedMs = late.length > 0 ? late[0].from - from : null;
    const endedMs = late.length > 0 ? late.at(-1).to - until : null;
    const allowed = 10_000 + 8_000 + 1_500;
    return {
      startedMs,
      endedMs,
      problems: [
        ...problem(startedMs === null, 'fushata e dytë nuk filloi kurrë pa rrjet'),
        ...problem(startedMs !== null && (startedMs < -500 || startedMs > allowed), `fushata e dytë filloi ${startedMs} ms pas orës së vet`),
        ...problem(endedMs !== null && endedMs > allowed, `fushata e dytë luajti edhe ${endedMs} ms pas fundit të vet`),
        ...playbackProblems(tv).problems,
      ],
    };
  } finally {
    await tv.close();
  }
}

/** Sa kohë nuk u pa asnjë përmbajtje në asnjë zonë. */
const hiddenMs = (samples) =>
  samples.reduce((total, sample, index) => {
    const shows = sample.zones.some((seen) => seen.paints === 'video' || seen.paints === 'image');
    return shows ? total : total + Math.min(250, (samples[index + 1]?.t ?? sample.t) - sample.t);
  }, 0);

/** Serveri nuk e pranon më sesionin (`401`): ekrani vazhdon, dhe pajisja merr një sesion të ri (LG-047). */
async function refusedSession(name) {
  const tv = await createTv(name, 'signage', ZONES);
  try {
    await tv.powerOn();
    await tv.until('luajtja e parë', tv.playing, 40_000);
    tv.samples().length = 0;
    tv.platform.forgetSessions();
    const before = tv.platform.seen.heartbeats;
    await tv.until('sesioni i ri', () => tv.platform.seen.sessions === 2 && tv.platform.seen.heartbeats > before, 135_000);
    const hidden = hiddenMs(tv.samples());
    return { hiddenMs: hidden, problems: [...problem(hidden > 0, `ekrani u fsheh për ${hidden} ms`), ...playbackProblems(tv).problems] };
  } finally {
    await tv.close();
  }
}

/** Pajisja pezullohet nga paneli: luajtja ndalet vërtet, jo vetëm nën një ekran tjetër, dhe kthehet kur lirohet (LG-045). */
async function suspended(name) {
  const tv = await createTv(name, 'signage', ZONES);
  const shown = () => tv.samples().at(-1).zones.some((seen) => seen.paints === 'video' || seen.paints === 'image');
  try {
    await tv.powerOn();
    await tv.until('luajtja e parë', tv.playing, 40_000);
    tv.platform.block(true);
    await tv.until('ekrani i pezullimit', () => !shown(), 75_000);
    await tv.watch(1_000);
    tv.samples().length = 0;
    const before = tv.plays().length;
    await tv.watch(20_000);
    const hiddenPlays = tv.plays().length - before;
    const decoders = Math.max(...tv.samples().map((sample) => sample.decoders));
    tv.platform.block(false);
    await tv.until('kthimi i luajtjes', tv.playing, 30_000);
    tv.samples().length = 0;
    await tv.watch(15_000);
    return {
      hiddenPlays,
      decoders,
      problems: [
        ...problem(hiddenPlays > 0, `${hiddenPlays} luajtje u regjistruan ndërsa ekrani tregonte pezullimin`),
        ...problem(decoders > 0, `${decoders} video vazhdonte fshehtas, me dekoderin e zënë`),
        ...playbackProblems(tv).problems.filter((text) => !text.startsWith('proof-of-play')),
      ],
    };
  } finally {
    await tv.close();
  }
}

/** Leja e vjetër skadon ndërsa TV-ja është e fikur dhe përmbajtja nuk ndryshon: luajtjet e reja duhen pranuar (LG-044). */
async function renewedPermit(name) {
  const tv = await createTv(name, 'signage', ZONES);
  const { seen } = tv.platform;
  try {
    await tv.powerOn();
    await tv.until('luajtja e parë', tv.playing, 40_000);
    await tv.powerOff();
    tv.platform.expirePermits();
    const arrived = seen.plays.length;
    await tv.powerOn();
    await tv.until('luajtja pas nisjes', tv.playing, 20_000);
    // Dërgimi i parë mban artikujt që nisën para manifestit të ri, me lejen e vjetër: më së shumti një për zonë. Tjetri vjen pas një minute.
    await tv.until('luajtjet me lejen e re', () => seen.plays.length > arrived || seen.refused.length > tv.zones, 150_000);
    const lost = seen.refused.length;
    const accepted = seen.plays.length - arrived;
    return {
      accepted,
      lost,
      problems: [
        ...problem(accepted === 0, 'asnjë luajtje nuk u pranua me lejen e re'),
        ...problem(lost > tv.zones, `${lost} luajtje u refuzuan: ${seen.refused[0]?.reason}`),
        ...tv.lines.filter((line) => line.includes('GABIM NË FAQE')),
      ],
    };
  } finally {
    await tv.close();
  }
}

/**
 * Një TV FHD u jep app-eve 1280×720 px, jo 1920×1080. Kodi i çiftimit, «Serveri nuk mbërrihet» dhe luajtja duhen parë të
 * plota: një rresht jashtë ekranit nuk lexohet nga askush, sepse TV-ja nuk ka si ta rrëshqasë faqen (SAM-021).
 * https://developer.samsung.com/smarttv/develop/guides/fundamentals/managing-screen-resolution.html
 */
async function smallScreen(name) {
  const tv = await createTv(name, 'tv', ZONES, { size: [1280, 720] });
  const problems = [];
  const read = async (what, text) => {
    let seen;
    await tv.until(what, async () => (seen = await tv.screen()).text.includes(text), 30_000);
    await tv.screenshot(what.replaceAll(' ', '-'));
    problems.push(...problem(seen.outside > 0, `${what}: ${seen.outside} px jashtë ekranit ${seen.size.join('×')}`));
  };
  try {
    tv.platform.hold(true);
    await tv.powerOn();
    await read('kodi i çiftimit', '482913');
    tv.platform.networkDown();
    await read('serveri i paarritshëm', 'Serveri nuk mbërrihet');
    await tv.platform.networkUp();
    tv.platform.hold(false);
    await tv.until('luajtja', tv.playing, 60_000);
    tv.samples().length = 0;
    await tv.watch(15_000);
    await tv.screenshot();
    const { outside } = await tv.screen();
    const report = playbackProblems(tv);
    return { ...report, problems: [...problems, ...problem(outside > 0, `luajtja: ${outside} px jashtë ekranit`), ...report.problems] };
  } finally {
    await tv.close();
  }
}

/** Artikujt që nuk u hapën raportohen një herë në orë, sado herë të provohen (LG-049). `before`: para kësaj nisjeje. */
function repeatedErrors(tv, before = 0) {
  const keys = tv.errors().slice(before).map((error) => `${error.playlistItemId}:${error.errorCode}`);
  return problem(new Set(keys).size < keys.length, `${keys.length} gabime të shkruara për ${new Set(keys).size} shkaqe`);
}

const moves = (zone) => zone.paints === 'video' && zone.time > 0.5;

/**
 * Mëngjesi i një TV-je, ku mediat vijnë nga rrjeti. Zgjimi: app-i kthehet para rrjetit, sepse Samsung-u thotë se lidhja
 * nuk rifillon menjëherë. Pastaj rasti më i keq: nisje pa rrjet dhe pa asnjë media te pajisja. Para LG-049 ajo dha 7 961
 * gabime në 30,7 s; tani zona pushon mes provave, e thotë në ekran, dhe e gjen rrjetin vetë.
 * https://developer.samsung.com/smarttv/develop/faq/networking-and-connectivity.html
 */
async function morning(name) {
  const tv = await createTv(name, 'tv', ZONES);
  const since = (t) => tv.samples().filter((sample) => sample.t >= t);
  const black = (samples, what) =>
    [0, 1, 2].flatMap((zone) => {
      const { count, longestMs } = zoneReport(samples, zone).black;
      return problem(count > 0, `${what}, zona ${zone}: ${count} dritare të zeza, më e gjata ${longestMs} ms`);
    });
  try {
    await tv.powerOn();
    await tv.until('luajtja e parë', tv.playing, 40_000);
    await tv.watch(3_000);
    const wake = await tv.home();
    tv.platform.networkDown();
    await sleep(5_000);
    const woke = Date.now();
    await wake();
    await tv.watch(15_000);
    const blind = since(woke);
    await tv.platform.networkUp();
    const linked = Date.now();
    await tv.tellOnline();
    await tv.until('videoja pas kthimit të rrjetit', () => since(linked).some((sample) => moves(sample.zones[0])), 60_000);
    const wakeMs = since(linked).find((sample) => moves(sample.zones[0])).t - linked;

    await tv.powerOff();
    tv.platform.networkDown();
    const before = attempts(tv);
    const writtenBefore = tv.errors().length;
    await tv.powerOn({ forgetful: true });
    await tv.watch(20_000);
    const tried = attempts(tv) - before;
    const { text } = await tv.screen();
    await tv.screenshot('nisja-pa-rrjet');
    const dark = fromFirstPaint(tv.samples());
    const written = repeatedErrors(tv, writtenBefore);
    // Këtë herë askush nuk i thotë faqes se lidhja u kthye: e gjejnë provat e saj, ose përgjigjja e serverit.
    await tv.platform.networkUp();
    const back = Date.now();
    await tv.until('luajtja pas nisjes pa rrjet', tv.playing, 60_000);
    const coldMs = Date.now() - back;
    tv.samples().length = 0;
    await tv.watch(12_000);
    await tv.screenshot();
    const hidden = hiddenMs(blind);
    const after = playbackProblems(tv, undefined, () => true);
    return {
      hiddenMs: hidden, wakeMs, tried, coldMs, ...after,
      problems: [
        ...problem(hidden > 0, `pas zgjimit pa rrjet, ekrani mbeti pa përmbajtje ${hidden} ms`),
        ...black(blind, 'zgjimi'),
        ...problem(wakeMs > 2_000, `pas kthimit të lidhjes, videoja lëvizi për ${wakeMs} ms`),
        ...problem(tried === 0, 'asnjë media nuk dështoi pa rrjet: prova nuk provoi asgjë'),
        ...problem(tried > 40, `${tried} prova në 20 s pa rrjet`),
        ...silent(text),
        ...black(dark, 'nisja pa rrjet'),
        ...written,
        ...problem(coldMs > 20_000, `pas kthimit të rrjetit, përmbajtja doli pas ${coldMs} ms`),
        ...after.problems,
      ],
    };
  } finally {
    await tv.close();
  }
}

/** Vendimi «B» i pronarit (LG-015): pa përmbajtje, ekrani tregon markën dhe asnjë mesazh. */
const silent = (text) => {
  const words = text.split('ABSIGNAGE').join('').trim();
  return problem(words !== '', `ekrani shkruan «${words}»: duhej vetëm marka`);
};

/**
 * Një imazh që motori nuk e hap dot, me rrjet dhe skedar të mirë: AVIF te Tizen 5.0–6.0. Zona ku ai është i vetmi pushon
 * në heshtje; të tjerat luajnë pa boshllëk; dhe askush nuk faturohet për të (LG-049, LG-050).
 */
async function unknownFormat(name) {
  const content = {
    mode: 'FOUR_ZONE_VERTICAL',
    zones: [[['reklama-a.mp4', 8], [UNKNOWN_FORMAT, 5]], [[UNKNOWN_FORMAT, 5]], [['logo.png', 5], [UNKNOWN_FORMAT, 5], ['menu.jpg', 7]]],
  };
  const tv = await createTv(name, 'signage', content);
  const unknownItems = new Set([102, 103, 105]);
  const shows = (zone) => ['video', 'image'].includes(tv.samples().at(-1)?.zones[zone].paints);
  try {
    await tv.powerOn();
    await tv.until('luajtja e parë', () => shows(0) && shows(2), 40_000);
    tv.samples().length = 0;
    await tv.watch(45_000);
    const { text } = await tv.screen();
    await tv.screenshot();
    const tried = attempts(tv);
    const billed = tv.plays().filter((play) => unknownItems.has(play.playlistItemId)).length;
    const report = playbackProblems(tv, undefined, (error) => unknownItems.has(error.playlistItemId));
    return {
      tried, billed, ...report,
      problems: [
        ...problem(tried === 0, 'imazhi i panjohur nuk dështoi: prova nuk provoi asgjë'),
        ...problem(tried > 25, `${tried} prova të të njëjtit skedar në 45 s`),
        ...problem(billed > 0, `${billed} luajtje të raportuara për një imazh që askush nuk e pa`),
        ...silent(text),
        ...repeatedErrors(tv),
        ...report.problems,
      ],
    };
  } finally {
    await tv.close();
  }
}

/**
 * Një TV ndizet pa rrjet, dhe disku nuk përgjigjet te leximi i parë i çiftimit, i përmbajtjes dhe i radhës së luajtjeve
 * (LG-056, LG-057). Një gabim i çastit nuk guxon të lexohet si «nuk ka»: pajisja do çiftohej nga e para, ekrani do rrinte
 * bosh derisa të kthehej rrjeti, dhe luajtjet që prisnin do humbnin.
 */
async function busyDisk(name) {
  const tv = await createTv(name, 'signage', ZONES);
  const { seen } = tv.platform;
  try {
    await tv.powerOn();
    await tv.until('luajtja e parë', tv.playing, 40_000);
    await tv.watch(14_000);
    tv.platform.networkDown();
    await tv.powerOff();
    const waiting = tv.plays().slice(seen.plays.length).map((play) => play.occurrenceId);

    tv.device.failNextRead('state/activation.json', 'manifest/active.json', 'outbox/proof-of-play.json');
    const at = Date.now();
    await tv.powerOn();
    // Pa çiftimin asgjë nuk nis: ekrani e thotë, dhe app-i provon vetë pas një minute.
    await tv.until('mesazhi i nisjes', async () => (await tv.screen()).text.includes('Provohet sërish'), 10_000);
    await tv.until('luajtja pas leximeve të dështuara', tv.playing, 90_000);
    const startMs = Date.now() - at;
    tv.samples().length = 0;
    // Dhe një herë te sinkronizimi i parë pas kthimit të rrjetit, ndërsa ekrani luan.
    tv.device.failNextRead('manifest/active.json');
    await tv.platform.networkUp();
    const lost = () => waiting.filter((id) => !seen.plays.some((play) => play.occurrenceId === id));
    await tv.until('dërgimi i luajtjeve që prisnin', () => lost().length === 0, 75_000);
    await tv.watch(8_000);
    const hidden = hiddenMs(tv.samples());
    const report = playbackProblems(tv);
    return {
      startMs, waiting: waiting.length, enrollments: seen.enrollments.length, hiddenMs: hidden, ...report,
      problems: [
        ...problem(waiting.length === 0, 'asnjë luajtje nuk priste te radha: prova nuk provoi asgjë'),
        ...problem(tv.device.stillBusy().length > 0, `player-i nuk e lexoi ${tv.device.stillBusy().join(', ')}`),
        ...problem(seen.enrollments.length !== 1, `${seen.enrollments.length} çiftime në vend të një`),
        ...problem(seen.rejectedPlays > 0, `${seen.rejectedPlays} luajtje u dërguan dy herë`),
        ...problem(hidden > 0, `ekrani mbeti pa përmbajtje ${hidden} ms ndërsa sinkronizonte`),
        ...report.problems,
      ],
    };
  } finally {
    await tv.close();
  }
}

/**
 * Sa guxojnë të rriten objektet e faqes gjatë provës së kujtesës. Mbi zhurmën e matjes (~10 KB: elementet e medias që
 * po ndërrohen në çastin e fotografisë) dhe nën çdo rrjedhje që vlen: ~350 B për luajtje në 2 minuta, ~70 B në 10.
 */
const LEAK_BYTES = 64 * 1024;

/**
 * Fotografia e kujtesës, sipas llojit të nyjes. `code` është ajo që motori përpilon vetë (JIT, bytecode, feedback): rritet
 * sa më gjatë punon faqja dhe ndalet kur kodi i nxehtë është përpiluar. Gjithçka tjetër janë objektet e faqes, edhe DOM-i.
 */
function snapshotBytes(path) {
  const { snapshot: { meta }, nodes } = JSON.parse(readFileSync(path, 'utf8'));
  const width = meta.node_fields.length;
  const [typeAt, sizeAt] = [meta.node_fields.indexOf('type'), meta.node_fields.indexOf('self_size')];
  const bytes = { code: 0, objects: 0 };
  for (let index = 0; index < nodes.length; index += width) {
    bytes[meta.node_types[0][nodes[index + typeAt]] === 'code' ? 'code' : 'objects'] += nodes[index + sizeAt];
  }
  return bytes;
}

/**
 * Kujtesa nuk rritet me kalimet e artikujve — SAM-013.
 *
 * TV-ja me Developer Mode e mbyll app-in mbi 120 MB, dhe një ekran luan me muaj: një rrjedhje e vogël për çdo kalim
 * (dhjetëra mijë në ditë) e rrëzon brenda pak ditësh. Këtu kalimet bëhen me qindra: imazhe 1-sekondëshe dhe një video
 * 2-sekondëshe, dhe çdo 30 s videoja e përbërë e zë vendin për 10 s, pra zonat rindërtohen dy herë.
 *
 * Mat pas çdo pastrimi të kujtesës (GC). DOM-i, dëgjuesit dhe elementet e medias gjykohen nga **dyshemeja** e gjysmës
 * së parë dhe e së dytës, për çdo pamje veç: një rrjedhje e ngre dyshemenë, ndërsa një ndërrim në mes jep vetëm një
 * kulm. Kujtesa e JavaScript-it rritet edhe pa rrjedhje, sepse motori përpilon kodin që punon më shumë (JIT); ndaj ajo
 * gjykohet nga dy fotografi të kujtesës, në fillim dhe në fund, pa kodin e përpiluar. Motori nuk është ai i TV-së, ndaj
 * numrat nuk mbyllin kriterin 2; vetëm rritja ka kuptim.
 */
async function memory(name, { seconds }) {
  const startMs = Date.now();
  const windows = Array.from({ length: 30 }, (_, index) => [startMs + 30_000 * (index + 1), startMs + 30_000 * (index + 1) + 10_000]);
  const tv = await createTv(name, 'signage', { ...CHURN, later: { ...COMPOSITE, windows } });
  try {
    await tv.powerOn();
    await tv.until('luajtja e parë', tv.playing, 40_000);
    // Ngrohja: një rindërtim i plotë dhe kujtesat e shfletuesit të mbushura, para mostrës së parë.
    await tv.watch(Math.max(0, startMs + 45_000 - Date.now()));
    tv.samples().length = 0;
    const playsBefore = tv.plays().length;
    // Në panel `src` është hash-i i skedarit, jo emri i tij.
    const compositeKey = createHash('sha256').update(readFileSync(join(MEDIA, COMPOSITE.composite))).digest('hex');
    const measured = [await tv.memory(compositeKey)];
    await tv.heapSnapshot('fillimi.heapsnapshot');
    for (const end = Date.now() + Math.max(120, seconds) * 1000; Date.now() < end; ) {
      await tv.watch(5_000);
      measured.push(await tv.memory(compositeKey));
    }
    await tv.heapSnapshot('fundi.heapsnapshot');
    writeFileSync(join(OUT, name, 'kujtesa.json'), JSON.stringify(measured, null, 1));
    const plays = tv.plays().length - playsBefore;
    const half = Math.floor(measured.length / 2);
    /** Rritja e dyshemesë nga gjysma e parë te e dyta, për çdo pamje që u mat në të dyja. */
    const growth = (key) =>
      Math.max(0, ...[false, true].flatMap((composite) => {
        const floor = (part) => Math.min(...part.filter((sample) => sample.composite === composite).map((sample) => sample[key]));
        const [first, second] = [floor(measured.slice(0, half)), floor(measured.slice(half))];
        return Number.isFinite(first) && Number.isFinite(second) ? [second - first] : [];
      }));
    const [first, last] = ['fillimi', 'fundi'].map((file) => snapshotBytes(join(OUT, name, `${file}.heapsnapshot`)));
    const objectGrowth = last.objects - first.objects;
    const renderers = measured.map((sample) => sample.rendererKb).filter((kb) => kb !== null);
    const mb = (bytes) => Math.round((bytes / 1048576) * 10) / 10;
    const kb = (bytes) => Math.round(bytes / 1024);
    const report = {
      samples: measured.length,
      plays,
      layouts: new Set(measured.map((sample) => sample.composite)).size,
      objectsKb: { start: kb(first.objects), growth: kb(objectGrowth), perPlayBytes: Math.round(objectGrowth / Math.max(1, plays)) },
      jitKb: { start: kb(first.code), growth: kb(last.code - first.code) },
      growth: { nodes: growth('nodes'), listeners: growth('listeners'), videos: growth('videos'), images: growth('images') },
      rendererMb: renderers.length > 0 ? { first: mb(renderers[0] * 1024), last: mb(renderers.at(-1) * 1024), peak: mb(Math.max(...renderers) * 1024) } : null,
    };
    // Ndërrimi i layout-it nuk pret kufirin e artikullit (LG-018): ajo që po luante pritet, dhe me të drejtë nuk
    // faturohet. Këtu ndërrimet bëhen me qëllim, ndaj këto shfaqje nuk janë defekt; çdo kontroll tjetër vlen.
    const cut = (text) => text.startsWith('proof-of-play: ') && text.includes('shfaqje pa raport');
    const { problems, plays: checked } = playbackProblems(tv);
    report.cutAtLayoutChange = checked.missing;
    return {
      ...report,
      problems: [
        ...problem(report.layouts < 2, 'videoja e përbërë nuk u mat: ndërrimi i fushatës nuk ndodhi'),
        ...problem(plays < 100, `vetëm ${plays} luajtje: shumë pak kalime për të parë një rrjedhje`),
        ...problem(report.growth.nodes > 20, `nyjet e DOM-it u rritën me ${report.growth.nodes}`),
        ...problem(report.growth.listeners > 10, `dëgjuesit u rritën me ${report.growth.listeners}`),
        ...problem(report.growth.videos + report.growth.images > 0, 'elementet e medias u shtuan'),
        ...problem(objectGrowth > LEAK_BYTES, `objektet e faqes u rritën ${kb(objectGrowth)} KB (${report.objectsKb.perPlayBytes} B për luajtje): krahaso fillimi.heapsnapshot me fundi.heapsnapshot te DevTools`),
        ...problems.filter((text) => !cut(text)),
      ],
    };
  } finally {
    await tv.close();
  }
}

const SCENARIOS = {
  'ekran-i-plote': playback('signage', FULL),
  zona: playback('signage', ZONES),
  'zona-tv': playback('tv', ZONES),
  'video-me-radhe': playback('signage', VIDEO_ZONES),
  'video-e-perbere': playback('signage', COMPOSITE),
  'pa-rrjet': offline,
  rryma: powerCuts,
  kthimi: homeAndBack,
  ora: clockCorrected,
  orari: offlineSchedule,
  sesioni: refusedSession,
  pezullimi: suspended,
  leja: renewedPermit,
  'motor-i-vjeter': playback('signage', COMPOSITE, { oldEngine: true }),
  'ekran-fhd': smallScreen,
  mengjesi: morning,
  'format-i-panjohur': unknownFormat,
  disku: busyDisk,
  kujtesa: memory,
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { seconds: { type: 'string', default: '60' }, cuts: { type: 'string', default: '15' } },
});
const unknown = positionals.filter((name) => !(name in SCENARIOS));
const chrome = findChrome();
if (unknown.length > 0 || !chrome) {
  console.error(unknown.length > 0 ? `Prova të panjohura: ${unknown.join(', ')}. Ekzistojnë: ${Object.keys(SCENARIOS).join(', ')}` : 'Nuk u gjet Chromium. Jep rrugën me CHROME=…');
  process.exit(2);
}
ensureMedia();
const wanted = positionals.length > 0 ? positionals : Object.keys(SCENARIOS);
const options = { seconds: Number(values.seconds), cuts: Number(values.cuts) };
const results = await Promise.all(
  wanted.map(async (name) => {
    try {
      const result = await SCENARIOS[name](name, options);
      return [name, { ...result, problems: [...result.problems, ...versionProblems(tvs.get(name))] }];
    } catch (error) {
      return [name, { problems: [String(error?.stack ?? error)] }];
    }
  }),
);
for (const [name, { problems, zones, ...numbers }] of results) {
  console.log(`\n${problems.length === 0 ? '✓' : '✗'} ${name}  ${JSON.stringify(numbers)}`);
  zones?.forEach((zone, index) => {
    console.log(`    zona ${index}: video ${zone.video} % · imazh ${zone.image} % · sfond ${zone.background} % (më i gjati ${zone.longestBackgroundMs} ms) · e zezë ${zone.black.count} · ngrirje ${zone.frozen.count}`);
  });
  for (const text of problems) console.log(`    ! ${text}`);
}
writeFileSync(join(OUT, 'raporti.json'), JSON.stringify(Object.fromEntries(results), null, 2));
process.exit(results.every(([, { problems }]) => problems.length === 0) ? 0 : 1);
