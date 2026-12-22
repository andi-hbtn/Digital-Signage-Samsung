import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'acorn';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MEASURE_APPS } from '../tools/measure-apps.mjs';
import { MEDIA, manifestEntry } from '../tools/measure-media.mjs';
import { byteAt, createMeasureServer, patternChunk } from '../tools/measure-server.mjs';
import { createFakeLocalStorage, fakeAppCommon } from './fake-tizen.ts';
import { OFFICIAL_AGENTS, createFakeKeyManager, createStepEnv, createTv, htmlIds, loadMeasure, measureDir, tableXhr } from './measure-fakes.mjs';

const MB = 1048576;
const M = loadMeasure();
const read = (name) => readFileSync(new URL(name, measureDir), 'utf8');
const run = (step, env) => new Promise((resolve) => step(env, resolve));

describe('dosja `measure/` siç shkon te TV-ja', () => {
  it('çdo skript lexohet si ES5: motori i vjetër do e hidhte skriptin e tërë për një `=>` të vetme', () => {
    for (const app of Object.values(MEASURE_APPS)) {
      const root = new URL(`../${app.dir}/`, import.meta.url);
      const scripts = readdirSync(root).filter((name) => name.endsWith('.js'));
      expect(scripts.length, app.dir).toBeGreaterThan(0);
      for (const name of scripts) {
        expect(() => parse(readFileSync(new URL(name, root), 'utf8'), { ecmaVersion: 5, sourceType: 'script' }), `${app.dir}/${name}`).not.toThrow();
      }
    }
  });

  it('çdo përgjigje ka vendin e vet në ekran, dhe AVPlay `<object>`-in e vet', () => {
    const code = read('measure.js');
    const questions = new Set([...code.matchAll(/ui\.answer\('([^']+)'/g)].map((match) => match[1]));
    expect(questions.size).toBeGreaterThanOrEqual(17);
    for (const question of questions) expect(htmlIds, question).toContain(`pergjigja-${question}`);
    expect(htmlIds).toEqual(expect.arrayContaining(['gjendja', 'videot', 'avplayer']));
    expect(read('index.html')).toContain('type="application/avplayer"');
  });

  it('faqet e matjes e deklarojnë gjerësinë 1920: te një TV FHD ekrani standard i app-it është 1280×720 (SAM-021)', () => {
    for (const app of Object.values(MEASURE_APPS)) {
      const page = readFileSync(new URL(`../${app.dir}/index.html`, import.meta.url), 'utf8');
      expect(page, app.dir).toContain('<meta name="viewport" content="width=1920, user-scalable=no">');
    }
  });

  it('versioni te `measure.js` është ai i `config.xml`-it', () => {
    expect(read('config.xml')).toContain(`version="${M.VERSION}"`);
  });
});

describe('funksionet e pastra', () => {
  it('`byteAt` është i njëjti me atë të serverit, edhe afër fundit të 200 MB', () => {
    for (const start of [0, 250, 65530, 200 * MB - 5]) {
      for (let k = 0; k < 10; k += 1) expect(M.byteAt(start + k)).toBe(byteAt(start + k));
    }
    expect(M.firstMismatch(patternChunk(65536, 4096), 65536)).toBe(-1);
    const bad = Uint8Array.from(patternChunk(0, 4096));
    bad[4095] ^= 1;
    expect(M.firstMismatch(bad, 0)).toBe(4095);
  });

  it('gjurma: FNV-1a (vlera e njohur e «a») dhe djb2, dhe ndryshon me një shkronjë', () => {
    expect(M.fingerprint('a')).toBe('e40c292c0002b606');
    expect(M.fingerprint('ABCDEF12345678')).not.toBe(M.fingerprint('ABCDEF12345679'));
    expect(M.fingerprint('ë'.repeat(50))).toMatch(/^[0-9a-f]{16}$/);
  });

  it('DUID-i përshkruhet, nuk shkruhet', () => {
    const described = M.describeDuid('ABCDEF12345678');
    expect(described).toMatchObject({ gjatesia: 14, shenjat: 'A-Z 0-9' });
    expect(JSON.stringify(described)).not.toContain('ABCDEF12345678');
    expect(M.describeDuid('')).toMatchObject({ bosh: true, fingerprint: null });
    expect(M.describeDuid(undefined)).toMatchObject({ bosh: true });
  });

  it.each([
    [3000 * MB, 2048, 1024, 1976, '3 GB të lira: deri në 1 GB rezervë'],
    [8000 * MB, 2048, 1024, 2048, 'kufiri i sipërm i task-ut'],
    [1000 * MB, 2048, 1024, 0, 'nën rezervë: asnjë shkrim'],
    [null, 2048, 1024, 300, 'hapësira e panjohur: provë e vogël'],
    [-1, 2048, 1024, 300, 'numër i pakuptimtë: provë e vogël'],
  ])('mbushja lë gjithmonë rezervë (%s → %s)', (available, max, reserve, expected) => {
    expect(M.fillLimitMB(available, max, reserve, 300)).toBe(expected);
  });

  it.each(OFFICIAL_AGENTS)('motori nga agjenti zyrtar i Tizen-it %s', (_tizen, agent, chromium) => {
    expect(M.chromiumVersion(agent)).toBe(chromium);
  });

  it('motori: shfletuesi i laptopit lexohet, dhe një agjent pa numër motori mbetet i panjohur', () => {
    expect(M.chromiumVersion('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36')).toBe(153);
    expect(M.chromiumVersion('Mozilla/5.0 (SMART-TV; LINUX; Tizen 4.0) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 TV Safari/537.36')).toBeNull();
    expect(M.chromiumVersion('')).toBeNull();
    expect(M.chromiumVersion(undefined)).toBeNull();
  });

  it('verdikti i videos vendoset nga `currentTime`, dhe njeh kthimin në fillim (loop)', () => {
    const sample = (start, end, extra) => M.videoVerdict({ start, end, windowSec: 6, duration: 10, errorCode: null, ...extra });
    expect(sample(2, 8)).toBe('luan');
    expect(sample(8, 4)).toBe('luan'); // 8 → 10 → 4: gjashtë sekonda, me kthim
    expect(sample(2, 3)).toBe('ngec');
    expect(sample(0, 0)).toBe('nuk luan');
    expect(sample(2, 8, { errorCode: 'kodi 3' })).toBe('gabim');
  });

  it('dekoderat: një raund i dështuar e mbyll numërimin, edhe kur një më i madh kalon', () => {
    const round = (numri, ...verdicts) => ({ numri, videot: verdicts.map((verdikti) => ({ verdikti })) });
    expect(M.maxConcurrent([round(1, 'luan'), round(2, 'luan', 'luan'), round(3, 'luan', 'ngec', 'luan')])).toBe(2);
    expect(M.maxConcurrent([round(1, 'luan'), round(2, 'ngec', 'luan'), round(3, 'luan', 'luan', 'luan')])).toBe(1);
    expect(M.maxConcurrent([round(1, 'gabim')])).toBe(0);
    expect(M.maxConcurrent([])).toBe(0);
  });

  it('CORS: kontrolli e dallon motorin që zbaton CORS-in nga rrjeti i rënë', () => {
    const tests = (get, post, control) => ({
      xhrGetPaCors: { kaloi: get }, xhrPostMeAuthorization: { kaloi: post }, xhrGetKontroll: { kaloi: control },
    });
    expect(M.corsVerdict(tests(true, true, true), false).apiDoCors).toBe(false);
    expect(M.corsVerdict(tests(false, false, true), true)).toMatchObject({ apiDoCors: true, parapyetje: true });
    expect(M.corsVerdict(tests(true, false, true), true).tekst).toContain('vetëm te POST me Authorization'.replace('vetëm ', ''));
    expect(M.corsVerdict(tests(false, false, false), null)).toMatchObject({ apiDoCors: null, lloji: 'pyetje' });
  });

  it('foto 12 MP: kalon vetëm kur videoja eci në çdo fazë dhe të dyja fotot u hapën 4000×3000 (SAM-013)', () => {
    const free = (vlera) => ({ teLiraMB: { ok: true, vlera } });
    const phase = (verdikti, mb, foto) => ({ video: { verdikti }, kujtesa: free(mb), ...(foto ? { foto } : {}) });
    const shown = { verdikti: 'shfaqet', permasat: '4000x3000' };
    const ready = { verdikti: 'gati', permasat: '4000x3000' };
    const good = { para: free(700), fazat: { nje: phase('luan', 650, shown), dy: phase('luan', 604, ready), nderrimi: phase('luan', 640) } };
    expect(M.bigImageSummary(good)).toEqual({
      ok: true,
      text: 'një foto: video luan, foto 4000x3000 shfaqet · dy foto: video luan, foto 4000x3000 gati · ndërrimi: video luan · ' +
        'kujtesa e lirë -96 MB (dy foto)',
    });
    expect(M.bigImageSummary({ ...good, fazat: { ...good.fazat, dy: phase('ngec', 604, ready) } }))
      .toMatchObject({ ok: false, text: expect.stringContaining('dy foto: video ngec') });
    // Një server që dha foton e gabuar nuk e provon 12 MP-në.
    expect(M.bigImageSummary({ ...good, fazat: { ...good.fazat, nje: phase('luan', 650, { verdikti: 'shfaqet', permasat: '1920x1080' }) } }).ok).toBe(false);
    expect(M.bigImageSummary({ ...good, fazat: { ...good.fazat, dy: phase('luan', 604, { verdikti: 'gabim', permasat: null }) } }))
      .toMatchObject({ ok: false, text: expect.stringContaining('dy foto: video luan, foto gabim') });
    expect(M.bigImageSummary({ para: free(700), fazat: { nje: good.fazat.nje } }))
      .toMatchObject({ ok: false, text: expect.stringContaining('ndërrimi: nuk u arrit') });
    // Pa kujtesën e lirë të TV-së, nuk shpiket një numër.
    expect(M.bigImageSummary({ para: { teLiraMB: { ok: false, gabim: 'mungon' } }, fazat: good.fazat }).text).not.toContain('kujtesa');
  });

  it('njësia e hapësirës është ajo e adapterit: `INTERNAL`, kurrë USB-ja', () => {
    const usb = { lloji: 'USB_HOST', eLevizshme: true };
    const internal = { lloji: 'INTERNAL', eLevizshme: false };
    expect(M.internalUnit([usb, internal])).toBe(internal);
    expect(M.internalUnit([usb, { lloji: 'tjetër', eLevizshme: false }]).lloji).toBe('tjetër');
    expect(M.internalUnit([usb])).toBeNull();
  });
});

describe('hapat, një nga një, kundrejt `tizen`-it të rremë', () => {
  it('skedarët: çdo veprim i adapterit punon, dhe mbetet vetëm skedari i mbijetesës', async () => {
    const { env, fake, answers } = createStepEnv();
    await run(M.steps.files, env);
    const steps = env.report.results.q1_skedaret.hapat;
    expect(Object.entries(steps).filter(([, step]) => !step.ok)).toEqual([]);
    expect(Object.keys(steps).sort()).toEqual(
      ['fshi', 'krijoDosjen', 'lexo', 'listo', 'mbishkruajMeMoveFile', 'riemerto', 'shkruaj', 'skedariIMbijeteses', 'toURI'].sort());
    expect([...fake.files.keys()]).toEqual([`${M.DIR}/mbijetesa.txt`]);
    expect(answers.q1.kind).toBe('ok');
    expect(answers.q1.text).toContain('INTERNAL');
  });

  it('skedarët: zëvendësimi vëzhgohet, dhe një çast pa skedarin del te përgjigjja, jo si dështim (SAM-018)', async () => {
    // Veprimi «mbaron në sfond» te shikimi i pestë, ndërsa laku i matësit ende vështron; callback-u vjen pas tij.
    const watch = async (seenMeanwhile) => {
      const { env, fake, answers, clock } = createStepEnv({ config: { replaceBytes: 4096 } });
      const fs = fake.api.filesystem;
      const source = `${M.DIR}/pergatitje/zevendesim.bin`;
      const target = `${M.DIR}/zevendesim.bin`;
      const { moveFile, pathExists } = fs;
      let looks = null;
      fs.moveFile = (from, to, overwrite, ok, fail) => {
        if (from !== source) {
          moveFile(from, to, overwrite, ok, fail);
          return;
        }
        looks = 0;
        clock.setTimeout(() => ok(target), 5);
      };
      fs.pathExists = (path) => {
        if (looks !== null && path === source) {
          looks += 1;
          if (looks > 4) {
            looks = null;
            fake.files.set(target, fake.files.get(source));
            fake.files.delete(source);
          }
        } else if (looks !== null && looks <= 2 && path === target) return seenMeanwhile;
        return pathExists(path);
      };
      await run(M.steps.files, env);
      return { result: env.report.results.q1_skedaret.zevendesimi, answer: answers.q1, left: [...fake.files.keys()] };
    };

    const gap = await watch(false);
    expect(gap.result).toMatchObject({ verdikti: 'JO në një hap', vezhgime: 4, mungoi: 2 });
    expect(gap.answer).toMatchObject({ kind: 'ok', text: expect.stringContaining('JO në një hap') });

    const steady = await watch(true);
    expect(steady.result).toMatchObject({ verdikti: 'asnjë çast pa skedarin', vezhgime: 4, mungoi: 0, madhesiTjeter: 0 });
    expect(steady.answer.kind).toBe('ok');
    expect(steady.left).toEqual([`${M.DIR}/mbijetesa.txt`]);
  });

  it('skedarët: një `moveFile` që nuk mbishkruan (adapteri mbështetet te ai) del si dështim me emër', async () => {
    const { env, fake, answers } = createStepEnv();
    const moveFile = fake.api.filesystem.moveFile;
    fake.api.filesystem.moveFile = (from, to, overwrite, ok, fail) => moveFile(from, to, false, ok, fail);
    await run(M.steps.files, env);
    expect(env.report.results.q1_skedaret.hapat.mbishkruajMeMoveFile).toMatchObject({ ok: false });
    expect(answers.q1).toMatchObject({ kind: 'jo', text: expect.stringContaining('mbishkruajMeMoveFile') });
  });

  it('skedarët: një TV pa API-në 5.0 raportohet, nuk e rrëzon app-in', async () => {
    const { env, answers } = createStepEnv();
    env.tizen = { systeminfo: env.tizen.systeminfo };
    await run(M.steps.files, env);
    expect(env.report.results.q1_skedaret).toMatchObject({ api50: false, hapat: { openFile: { ok: false } } });
    expect(answers.q1.kind).toBe('jo');
  });

  const server = (bytes) => ({ respond: () => bytes });
  const headersFrom = (env) => ({ '/headers/rprove-d': [{ authorization: `Bearer matje-${env.runId}`, userAgent: 'SamsungDownload/1.0', headerNames: ['authorization', 'host'] }] });

  it('shkarkimi: në nëndosjen e adapterit, me `Authorization` të provës, dhe bajtat verifikohen', async () => {
    const step = createStepEnv({ download: server(Uint8Array.from(patternChunk(0, MB))) });
    const { XHR, sent } = tableXhr(headersFrom(step.env));
    step.env.XHR = XHR;
    await run(M.steps.download, step.env);
    const { q2_shkarkimi: q2, q3_header: q3 } = step.env.report.results;
    expect(q2).toMatchObject({ destinacioni: M.DIR, verifikimi: { ok: true, lexuar: MB, mosperputhjaEPare: -1 } });
    expect(step.fake.downloads).toHaveLength(1);
    expect(step.fake.downloads[0]).toMatchObject({ destination: M.DIR, httpHeader: { Authorization: 'Bearer matje-rprove' } });
    expect(q3).toMatchObject({ authorizationMberriti: true, kerkesa: 1, userAgent: ['SamsungDownload/1.0'] });
    expect(step.answers).toMatchObject({ q2: { kind: 'ok' }, q3: { kind: 'ok' } });
    expect(sent.map((one) => one.url)).toEqual(['http://laptop.local:8099/headers/rprove-d']);
    // Nisja pas rindezjes e gjen skedarin e paprekur.
    step.env.report.results = {};
    await run(M.steps.survival, step.env);
    expect(step.env.report.results.q2_mbijetesa.shkarkimi).toMatchObject({ ok: true, madhesia: MB, ngaNisja: 'rprove' });
    expect(step.answers.q2).toMatchObject({ kind: 'ok', text: expect.stringContaining('PO') });
  });

  it('shkarkimi: një bajt i ndryshuar gjendet në pozicionin e tij, dhe nuk premtohet mbijetesë', async () => {
    const bytes = Uint8Array.from(patternChunk(0, MB));
    bytes[700_000] ^= 1;
    const step = createStepEnv({ download: server(bytes), config: { verifyChunkBytes: 256 * 1024 } });
    step.env.XHR = tableXhr(headersFrom(step.env)).XHR;
    await run(M.steps.download, step.env);
    expect(step.env.report.results.q2_shkarkimi.verifikimi).toMatchObject({ ok: false, mosperputhjaEPare: 700_000 });
    expect(step.answers.q2.kind).toBe('jo');
    expect(step.store.values.has('sam002.shkarkimi')).toBe(false);
  });

  it('shkarkimi: kur nëndosja refuzohet, provohen të tjerat dhe ekrani thotë që adapteri do dështonte', async () => {
    const step = createStepEnv({ download: server(Uint8Array.from(patternChunk(0, MB))) });
    step.env.XHR = tableXhr(headersFrom(step.env)).XHR;
    const { start } = step.fake.api.download;
    step.fake.api.download.start = (request, callbacks) => {
      if (request.destination === M.DIR) {
        callbacks.onfailed(1, { name: 'InvalidValuesError', message: 'destinacion i pavlefshëm' });
        return 1;
      }
      return start(request, callbacks);
    };
    await run(M.steps.download, step.env);
    const q2 = step.env.report.results.q2_shkarkimi;
    expect(q2.provat.map((one) => [one.destinacioni, one.ok])).toEqual([[M.DIR, false], ['wgt-private', true]]);
    expect(step.answers.q2).toMatchObject({ kind: 'jo', text: expect.stringContaining('nëndosja e adapterit u refuzua') });
  });

  it('shkarkimi: një lidhje që ngec anulohet pas 60 s pa progres, te çdo destinacion', async () => {
    const step = createStepEnv({ download: { respond: () => new Uint8Array(), stall: true } });
    step.env.XHR = tableXhr({ '/headers/rprove-d': [] }).XHR;
    const before = step.clock.now();
    await run(M.steps.download, step.env);
    expect(step.fake.canceled).toHaveLength(3);
    expect(step.clock.now() - before).toBeGreaterThanOrEqual(3 * 60_000);
    expect(step.env.report.results.q2_shkarkimi.provat.every((one) => one.gabim.startsWith('ngeci'))).toBe(true);
    expect(step.env.report.results.q3_header.kerkesa).toBe(0);
    expect(step.answers.q3.kind).toBe('pyetje');
  });

  describe('mbushja e diskut', () => {
    const KB = 1024;
    const small = { fillChunkBytes: 100 * KB, fillMaxMB: 5 };

    it('ndalet te gabimi i parë i diskut, raporton sa u shkruan, dhe pastron', async () => {
      const step = createStepEnv({ config: small });
      step.fake.setDiskFullAt(3 * MB);
      await run(M.steps.fill, step.env);
      const q1 = step.env.report.results.q1_mbushja;
      expect(q1.shkruar).toMatchObject({ mb: 2.9, bajtNeDisk: 30 * 100 * KB });
      expect(q1.shkruar.ndaloi).toContain('IOError');
      expect(q1.pastrimi).toBe('u fshi');
      expect([...step.fake.files.keys()]).toEqual([]);
      expect(step.answers.q1m.text).toContain('ndaloi');
    });

    it('pa gabim, ndalet te kufiri i sigurisë dhe e thotë kështu', async () => {
      const step = createStepEnv({ config: small });
      await run(M.steps.fill, step.env);
      expect(step.env.report.results.q1_mbushja).toMatchObject({ kufiriMB: 5, shkruar: { mb: 5, ndaloi: 'kufiri i sigurisë' }, pastrimi: 'u fshi' });
      expect(step.env.state.filling).toBe(false);
    });

    it('nuk shkruan fare kur hapësira e lirë nuk e kalon rezervën', async () => {
      const step = createStepEnv({ config: small });
      step.fake.setStorageUnits([{ type: 'INTERNAL', capacity: 2000 * MB, availableCapacity: 900 * MB, isRemovable: false }]);
      await run(M.steps.fill, step.env);
      expect(step.env.report.results.q1_mbushja.kapercyer).toContain('900 MB');
      expect(step.env.report.results.q1_mbushja.shkruar).toBeUndefined();
    });

    it('Back gjatë mbushjes: pastrohet skedari, pastaj del', async () => {
      const step = createStepEnv({ config: { ...small, fillMaxMB: 500, fillChunkBytes: MB } });
      step.fake.setDiskFullAt(400 * MB);
      const originalLater = step.env.later;
      step.env.later = (fn, ms) => {
        // Pas grupit të parë të copave, përdoruesi shtyp Back.
        if (step.env.state.filling) step.env.exitRequested = true;
        return originalLater(fn, ms);
      };
      let finished = false;
      const original = step.env.exit;
      const exited = new Promise((resolve) => {
        step.env.exit = () => {
          original();
          resolve();
        };
      });
      M.steps.fill(step.env, () => {
        finished = true;
      });
      await exited;
      expect(step.env.report.results.q1_mbushja.shkruar.ndaloi).toBe('u ndërpre me Back');
      expect([...step.fake.files.keys()]).toEqual([]);
      expect(step.env.exits).toBe(1);
      expect(finished).toBe(false);
    });

    it('një mbetje nga rryma e ndërprerë fshihet në nisjen e radhës', async () => {
      const { env, fake } = createStepEnv();
      fake.files.set(`${M.DIR}/mbushje.bin`, new Uint8Array(10));
      await run(M.steps.leftovers, env);
      expect([...fake.files.keys()]).toEqual([]);
      expect(env.report.pastrimINisjes).toContain('u fshi');
    });
  });

  it('mbijetesa: një skedar i fshirë ose i ndryshuar del JO, jo PO', async () => {
    const saved = JSON.stringify({ virtuale: `${M.DIR}/x.bin`, bajt: 2 * MB, runId: 'rmepare', me: '2026-12-17T10:00:00Z' });
    const missing = createStepEnv();
    missing.store.values.set('sam002.shkarkimi', saved);
    await run(M.steps.survival, missing.env);
    expect(missing.env.report.results.q2_mbijetesa.shkarkimi).toMatchObject({ ok: false, ekziston: false });
    expect(missing.answers.q2.kind).toBe('jo');

    const corrupt = createStepEnv();
    corrupt.store.values.set('sam002.shkarkimi', saved);
    const bytes = Uint8Array.from(patternChunk(0, 2 * MB));
    bytes[2 * MB - 1] ^= 1;
    corrupt.fake.files.set(`${M.DIR}/x.bin`, bytes);
    await run(M.steps.survival, corrupt.env);
    expect(corrupt.env.report.results.q2_mbijetesa.shkarkimi).toMatchObject({ ok: false, ekziston: true, filliOk: true, fundiOk: false });
  });

  describe('identiteti', () => {
    const products = (duid) => ({ productinfo: { getDuid: () => duid, getRealModel: () => 'QE55Q60D', getModel: () => 'm', getModelCode: () => 'c', getFirmware: () => 'f' } });

    it('nisja e dytë thotë «i njëjtë», një DUID tjetër «NDRYSHOI», dhe vlera nuk shkruhet kurrë', async () => {
      const store = createFakeLocalStorage();
      const launch = async (duid) => {
        const step = createStepEnv({ store, webapis: products(duid) });
        step.env.XHR = tableXhr({ '/report': { ok: true, duid: { fingerprint: 'x', earlier: [{ same: true }, { same: false }] } } }).XHR;
        await run(M.steps.identity, step.env);
        expect(JSON.stringify(step.env.report) + JSON.stringify(step.answers) + JSON.stringify([...store.values])).not.toContain(duid);
        return step;
      };
      expect((await launch('SEKRET-DUID-1')).env.report.results.q7_identiteti.duid.meNisjenEMeparshme).toBe('nisja e parë e këtij instalimi');
      const second = await launch('SEKRET-DUID-1');
      expect(second.env.report.results.q7_identiteti).toMatchObject({ duid: { meNisjenEMeparshme: 'i njëjtë' }, serveri: { teNjejta: 1, teNdryshme: 1 } });
      expect((await launch('SEKRET-DUID-2')).env.report.results.q7_identiteti.duid.meNisjenEMeparshme).toBe('NDRYSHOI');
    });

    it('një privilegj i refuzuar shkruhet si gabim, pa e rrëzuar hapin', async () => {
      const step = createStepEnv({ webapis: { productinfo: { getDuid: () => { throw Object.assign(new Error('denied'), { name: 'SecurityError' }); } } } });
      step.env.XHR = tableXhr({}).XHR;
      await run(M.steps.identity, step.env);
      expect(step.env.report.results.q7_identiteti.duid).toEqual({ ok: false, gabim: 'SecurityError: denied' });
      expect(step.answers.q7.kind).toBe('jo');
    });
  });

  it('nisja: numëron, regjistron të parën dhe të mëparshmen, dhe dërgon një ngjarje `text/plain`', async () => {
    const store = createFakeLocalStorage();
    const clock = { current: 0 };
    const launch = async () => {
      const step = createStepEnv({ store });
      const { XHR, sent } = tableXhr({ '/event': {} });
      step.env.XHR = XHR;
      step.env.now = () => Date.UTC(2026, 11, 18, 9) + clock.current;
      await run(M.steps.launch, step.env);
      expect(sent[0].headers['Content-Type']).toBe('text/plain');
      expect(JSON.parse(sent[0].body)).toMatchObject({ lloji: 'nisja', runId: 'rprove' });
      return step.env.report.results.q8_nisja;
    };
    expect(await launch()).toMatchObject({ nisja: 1, ePara: '2026-12-18T09:00:00.000Z', eMeparshme: null, oreNgaEPara: 0 });
    clock.current = 36 * 3600 * 1000;
    expect(await launch()).toMatchObject({ nisja: 2, ePara: '2026-12-18T09:00:00.000Z', eMeparshme: '2026-12-18T09:00:00.000Z', oreNgaEPara: 36 });
  });

  describe('nisja e parë e një pakete të re: a mbijetuan të dhënat e të vjetrës? (SAM-021)', () => {
    const launch = async (store, paketuar, known = 0) => {
      const step = createStepEnv({ store, config: { paketuar } });
      step.env.XHR = tableXhr({ '/event': {} }).XHR;
      step.env.report.results.q7_identiteti = { serveri: { teNjejta: known, teNdryshme: 0 } };
      await run(M.steps.launch, step.env);
      return { paketa: step.env.report.results.q8_nisja.paketa, text: step.answers.q8.text };
    };

    it('mbi të vjetrën: `localStorage` mban ende paketën e mëparshme', async () => {
      const store = createFakeLocalStorage();
      expect((await launch(store, '2026-12-21T09:00:00Z')).paketa).toMatchObject({ teDhenat: 'instalim i parë', eMeparshme: null });
      expect((await launch(store, '2026-12-21T09:00:00Z')).paketa).toMatchObject({ teDhenat: 'e njëjta paketë' });
      const updated = await launch(store, '2026-12-21T10:00:00Z');
      expect(updated.paketa).toMatchObject({ teDhenat: 'MBIJETUAN', eMeparshme: '2026-12-21T09:00:00Z', ndertuar: '2026-12-21T10:00:00Z' });
      expect(updated.text).toContain('MBIJETUAN');
    });

    it('`localStorage` bosh te një TV që serveri e njeh: të dhënat HUMBËN, pra çdo përditësim do kërkonte çiftim', async () => {
      const lost = await launch(createFakeLocalStorage(), '2026-12-21T10:00:00Z', 2);
      expect(lost.paketa.teDhenat).toBe('HUMBËN');
      expect(lost.text).toContain('HUMBËN');
    });
  });

  describe('pyetja 11: hapja pa internet (SAM-021)', () => {
    const launch = async ({ store, network, serverOk, nr }) => {
      const step = createStepEnv({ store, network });
      step.env.state.serverOk = serverOk;
      step.env.window.navigator = { onLine: network !== 'NONE' };
      step.env.report.nisja = { nr };
      await run(M.steps.offline, step.env);
      return { result: step.env.report.results.q11_pa_internet, answer: step.answers.q11 };
    };

    it('një nisje pa rrjet ruhet, dhe nisja e radhës me server e dërgon: askush nuk ishte aty ta shihte', async () => {
      const store = createFakeLocalStorage();
      const before = await launch({ store, network: 'WIFI', serverOk: true, nr: 1 });
      expect(before.answer).toMatchObject({ kind: 'pyetje', text: expect.stringContaining('ende pa provë') });

      const offline = await launch({ store, network: 'NONE', serverOk: false, nr: 2 });
      expect(offline.answer).toMatchObject({ kind: 'ok', text: expect.stringContaining('U HAP pa rrjet') });
      expect(offline.result.rrjeti).toMatchObject({ lloji: 'NONE', onLine: false });

      const after = await launch({ store, network: 'WIFI', serverOk: true, nr: 3 });
      expect(after.result.nisjetPaServer).toMatchObject([{ nisja: 2, paRrjet: true, lloji: 'NONE' }]);
      expect(after.answer).toMatchObject({ kind: 'ok', text: expect.stringContaining('nisja #2') });
    });

    it('një laptop i fikur nuk është «pa internet»: TV-ja kishte rrjet, ndaj prova nuk vlen', async () => {
      const store = createFakeLocalStorage();
      const noServer = await launch({ store, network: 'WIFI', serverOk: false, nr: 2 });
      expect(noServer.answer).toMatchObject({ kind: 'pyetje', text: expect.stringContaining('ka rrjet (WIFI)') });
      const after = await launch({ store, network: 'WIFI', serverOk: true, nr: 3 });
      expect(after.result.nisjetPaServer).toMatchObject([{ nisja: 2, paRrjet: false }]);
      expect(after.answer).toMatchObject({ kind: 'pyetje', text: expect.stringContaining('ende pa provë') });
    });

    it('ruhen 50 nisjet e fundit, dhe një vlerë e prishur në `localStorage` nuk e rrëzon hapin', async () => {
      const store = createFakeLocalStorage();
      store.values.set('sam002.paServer', '{prishur');
      for (let nr = 1; nr <= 55; nr += 1) await launch({ store, network: 'NONE', serverOk: false, nr });
      const kept = JSON.parse(store.values.get('sam002.paServer'));
      expect(kept).toHaveLength(50);
      expect([kept[0].nisja, kept[49].nisja]).toEqual([6, 55]);
    });
  });

  describe('Key Manager-i, vendi i Tizen-it për token-in (SAM-021)', () => {
    const launch = async (keys, store = createFakeLocalStorage()) => {
      const step = createStepEnv({ keys, store });
      await run(M.steps.keys, step.env);
      return { result: step.env.report.results.q7_celesat, answer: step.answers.q7k };
    };

    it('ruan, lexon, zëvendëson, fshin; dhe vlera e lënë aty tregon mbijetesën', async () => {
      const [keys, store] = [createFakeKeyManager(), createFakeLocalStorage()];
      const first = await launch(keys, store);
      expect(first.result).toMatchObject({ ruan: 'po', lexon: 'po', zevendeson: 'po', fshin: 'po', mbijetesa: 'asgjë për të krahasuar' });
      expect(first.answer.kind).toBe('ok');
      expect([...keys.values.keys()]).toEqual(['sam002.mbijetesa']);

      const second = await launch(keys, store);
      expect(second.result.mbijetesa).toBe('PO, nga nisja e mëparshme');
      const reinstalled = await launch(keys, createFakeLocalStorage());
      expect(reinstalled.result.mbijetesa).toBe('PO, edhe pse localStorage u fshi');

      keys.values.delete('sam002.mbijetesa');
      const lost = await launch(keys, store);
      expect(lost.result.mbijetesa).toContain('JO: NotFoundError');
      expect(lost.answer.kind).toBe('jo');
      keys.values.set('sam002.mbijetesa', 'tjetër');
      expect((await launch(keys, store)).result.mbijetesa).toBe('NDRYSHOI');
    });

    it.each([['refuzon', 'jo: UnknownError: alias ekziston'], ['hesht', 'jo: u pranua, por mbeti vlera e vjetër']])(
      'zëvendësimi që %s del me emër: adapteri do fshinte përpara', async (onExisting, verdict) => {
        const { result, answer } = await launch(createFakeKeyManager({ onExisting }));
        expect(result).toMatchObject({ ruan: 'po', zevendeson: verdict, zevendesonPasFshirjes: 'po', fshin: 'po' });
        expect(answer).toMatchObject({ kind: 'ok', text: expect.stringContaining('zëvendëson vetëm pas fshirjes') });
      });

    it('një TV pa këtë API, ose që e refuzon ruajtjen, raportohet me emër', async () => {
      const missing = await launch(null);
      expect(missing.result).toEqual({ gabim: 'tizen.keymanager mungon' });
      expect(missing.answer.kind).toBe('jo');
      const keys = createFakeKeyManager();
      keys.api.saveData = () => { throw Object.assign(new Error('denied'), { name: 'SecurityError' }); };
      const refused = await launch(keys);
      expect(refused.result).toMatchObject({ ruan: 'jo: SecurityError: denied' });
      expect(refused.answer.kind).toBe('jo');
    });
  });

  it('mbijetesa: skedarët që mbetën pa `localStorage`-in thuhen, sepse ndahen dy vende ruajtjeje (SAM-021)', async () => {
    const step = createStepEnv();
    await run(M.steps.survival, step.env);
    expect(step.env.report.results.q2_mbijetesa.skedariIVogel).toMatchObject({ kapercyer: expect.any(String), mbetiNgaParaInstalimi: false });
    step.fake.files.set(`${M.DIR}/mbijetesa.txt`, new TextEncoder().encode('rvjeter x'));
    await run(M.steps.survival, step.env);
    expect(step.env.report.results.q2_mbijetesa.skedariIVogel.mbetiNgaParaInstalimi).toBe(true);
    expect(step.answers.q2).toMatchObject({ kind: 'info', text: expect.stringContaining('edhe pse localStorage u fshi') });
  });

  describe('mbrojtësi i ekranit', () => {
    const launch = async (webapis) => {
      const step = createStepEnv({ webapis });
      await run(M.steps.screenSaver, step.env);
      return { ...step, result: step.env.report.results.q10_mbrojtesi };
    };

    it('nisja e fik me vlerën e enum-it, dhe ekrani nuk e quan të provuar: thirrja e pranuar nuk është vëzhgim', async () => {
      const calls = [];
      const { answers, result } = await launch({ appcommon: fakeAppCommon(calls, (fn) => fn()) });
      expect(calls).toEqual([0]);
      expect(result.thirrjet).toMatchObject([{ kerkuar: 'fikur', pse: 'nisja', ok: true, gabim: null }]);
      expect(answers.q10).toMatchObject({ kind: 'pyetje' });
      expect(answers.q10.text).toContain('e pranoi «fikur»');
    });

    it('një TV pa këtë API, ose që e refuzon, raportohet me emër dhe suita vazhdon', async () => {
      const missing = await launch({});
      expect(missing.result.thirrjet).toMatchObject([{ ok: false, gabim: 'webapis.appcommon.setScreenSaver mungon' }]);
      expect(missing.answers.q10.kind).toBe('jo');
      const refused = await launch({ appcommon: fakeAppCommon([], (fn) => fn(), 'gabim') });
      expect(refused.result.thirrjet).toMatchObject([{ ok: false, gabim: 'SecurityError: denied' }]);
      expect(refused.env.state.screenSaver).toBeUndefined();
      const noEnum = await launch({ appcommon: { setScreenSaver: () => {} } });
      expect(noEnum.result.thirrjet[0]).toMatchObject({ ok: false });
      expect(noEnum.result.thirrjet[0].gabim).toContain('TypeError');
    });
  });

  it('JS-ja: Node-i i sotëm ka gjithë sintaksën; një motor pa `async` e thotë me emër', async () => {
    const modern = createStepEnv();
    modern.env.window = globalThis;
    await run(M.steps.js, modern.env);
    expect(modern.answers.q9js.text).toContain('sintaksë që mungon: asnjë');
    const old = createStepEnv();
    old.env.window = { Function: function (body) { if (/async|\?\./.test(body)) throw new SyntaxError('Unexpected token'); return () => {}; } };
    await run(M.steps.js, old.env);
    expect(old.env.report.results.q9_js.sintaksa['async/await (ES2017)']).toContain('SyntaxError');
    expect(old.answers.q9js.text).toContain('async/await (ES2017), for await (ES2018), ?. (ES2020)');
  });

  it('JS-ja: kur platforma e ndal `new Function`, sintaksa mbetet UNRESOLVED dhe nuk quhet «mungon» (SAM-021)', async () => {
    const step = createStepEnv();
    step.env.window = { Function: function () { throw Object.assign(new Error('unsafe-eval'), { name: 'EvalError' }); }, Promise };
    await run(M.steps.js, step.env);
    expect(step.env.report.results.q9_js.sintaksa).toEqual({ kapercyer: 'new Function u ndal: EvalError: unsafe-eval' });
    expect(step.answers.q9js).toMatchObject({ kind: 'pyetje', text: expect.stringContaining('sintaksa: UNRESOLVED') });
    expect(step.answers.q9js.text).not.toContain('sintaksë që mungon');
    expect(step.env.report.results.q9_js.api.Promise).toBe('po');
  });
});

describe('suita e plotë mbi një TV të rreme, kundrejt serverit të vërtetë të provës', () => {
  let dir;
  let server;
  let base;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'sam002-app-'));
    const media = join(dir, 'media');
    mkdirSync(media);
    for (const item of MEDIA) writeFileSync(join(media, item.name), Buffer.alloc(2048, 7));
    writeFileSync(join(media, 'manifest.json'), JSON.stringify({ files: MEDIA.map((item) => manifestEntry(item, 2048)) }));
    server = createMeasureServer({ mediaDir: media, reportsDir: join(dir, 'raporte') });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(() => {
    server?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const reportOf = (tv) => {
    const runId = tv.status().match(/(r[a-z0-9]+)\.json/)?.[1];
    return JSON.parse(readFileSync(join(dir, 'raporte', `${runId}.json`), 'utf8'));
  };

  it('nisja e parë i përgjigjet çdo pyetjeje; nisja pas «rindezjes» është e shpejtë dhe gjen skedarët', async () => {
    const duid = 'TVEPROVES00001';
    const tv = createTv({ base, duid }).start();
    await tv.waitFor(/^Mbaroi/);
    expect(tv.errors).toEqual([]);
    const { results, mode, runId } = reportOf(tv);
    expect(mode).toBe('plote');
    expect(Object.keys(results).sort()).toEqual([
      'q0_motori', 'q10_mbrojtesi', 'q11_pa_internet', 'q1_mbushja', 'q1_skedaret', 'q2_mbijetesa', 'q2_shkarkimi', 'q3_header', 'q4_cors',
      'q5_luajtja_lokale', 'q6_dekoderat', 'q7_celesat', 'q7_identiteti', 'q8_nisja', 'q9_formatet', 'q9_js', 's13_foto12mp', 'serveri',
    ]);
    // SAM-013: fotot 12 MP pranë videos, si i shfaq player-i. Gjurma ishte në disk para fotos së parë, dhe u fshi pas provës.
    expect(results.s13_foto12mp.fazat).toMatchObject({
      nje: { video: { verdikti: 'luan' }, foto: { verdikti: 'shfaqet', permasat: '4000x3000', dekodimi: '40 ms' } },
      dy: { video: { verdikti: 'luan' }, foto: { verdikti: 'gati', permasat: '4000x3000' } },
      nderrimi: { video: { verdikti: 'luan' } },
    });
    expect(Object.keys(results).at(-1), 'prova që mund ta mbyllë app-in vjen e fundit, pas çdo përgjigjeje tjetër').toBe('s13_foto12mp');
    expect(tv.photoMarks).toEqual([runId, runId]);
    expect(tv.store.values.get(M.BIG_IMAGE_MARK)).toBe('');
    expect(tv.elements.get('pergjigja-s13').className).toBe('pergjigje ok');
    expect(tv.elements.get('videot').children, 'asnjë element i provave nuk mbetet në faqe').toEqual([]);
    expect(results.q0_motori).toMatchObject({ chromium: 108, origjina: 'file://', shkarkimiIMundshem: { ok: true } });
    const memory = { gjithsejMB: { ok: true, vlera: 1920 }, teLiraMB: { ok: true, vlera: 700 }, js: { ok: true, vlera: { perdorurMB: 12, kufiriMB: 512 } } };
    expect(results.q0_motori.kujtesa).toMatchObject(memory);
    expect(results.q6_dekoderat.kujtesa, 'kujtesa pas videove, për krahasim').toMatchObject(memory);
    expect(results.s13_foto12mp, 'kujtesa para fotove dhe pas tyre').toMatchObject({ para: memory, pas: memory });
    expect(tv.text('q0')).toContain('RAM 1920 MB');
    expect(results.q2_shkarkimi).toMatchObject({ destinacioni: M.DIR, verifikimi: { ok: true } });
    expect(results.q3_header.authorizationMberriti).toBe(true);
    expect(results.q4_cors).toMatchObject({ verdikti: { apiDoCors: false, parapyetje: false }, origjinaTeServeri: 'file://' });
    expect(results.q4_cors.provat.fetchGetPaCors.kaloi).toBe(true);
    expect(results.q5_luajtja_lokale.video).toMatchObject({
      toURI: { verdikti: 'luan', kuadro: [0, 0] }, rrugaAbsolute: { verdikti: 'gabim' }, rrjeti: { verdikti: 'luan' }, blob: { verdikti: 'luan' },
      siPlayer: { verdikti: 'luan', src: expect.stringMatching(/\/a{64}$/) },
    });
    expect(results.q5_luajtja_lokale).toMatchObject({ imazhiLokal: { verdikti: 'shfaqet' }, leximi64KB: { ok: true, vlera: { bajt: expect.any(Number) } } });
    expect(results.q0_motori.zonaOrare).toMatchObject({ intl: { ok: true }, tizen: { ok: true, vlera: 'Europe/Tirane' }, minutaNgaUtc: expect.any(Number) });
    expect(results.q5_luajtja_lokale.avplay).toMatchObject({ toURI: { verdikti: 'luan' }, rrugaAbsolute: { verdikti: 'gabim' }, rrjeti: { verdikti: 'luan' } });
    expect(results.q6_dekoderat.maxConcurrentVideos).toBe(2);
    expect(results.q6_dekoderat.paZe.maksimumi).toBe(2);
    expect(results.q9_formatet.skedaret['img.avif'].verdikti).toBe('gabim');
    expect(results.q9_formatet.skedaret['img.webp'].verdikti).toBe('shfaqet');
    expect(Object.keys(results.q9_formatet.skedaret)).not.toContain('h264-1080p-pa-ze.mp4');
    expect(Object.keys(results.q9_formatet.skedaret)).not.toContain('foto-12mp-a.jpg');
    expect(results.q1_mbushja).toMatchObject({ shkruar: { mb: 20, ndaloi: 'kufiri i sigurisë' }, pastrimi: 'u fshi' });
    expect(tv.text('q5')).toBe('toURI luan · rrugaAbsolute gabim · rrjeti luan · blob luan · siPlayer luan · imazhi lokal shfaqet');
    expect(tv.text('q5av')).toBe('toURI luan · rrugaAbsolute gabim · rrjeti luan');
    expect(tv.text('q9')).toContain('jpg shfaqet · webp shfaqet · avif gabim');
    expect(tv.elements.get('pergjigja-q9js').className).toBe('pergjigje gjate info');
    expect(tv.elements.get('pergjigja-q5').className).toBe('pergjigje ok');
    for (const id of htmlIds.filter((one) => one.startsWith('pergjigja-'))) expect(tv.text(id.replace('pergjigja-', '')), id).not.toBe('…');

    const everything = readdirSync(join(dir, 'raporte')).map((name) => readFileSync(join(dir, 'raporte', name), 'utf8')).join('');
    expect(everything).not.toContain(duid);
    expect([...tv.fake.files.keys()].sort()).toEqual([`${M.DIR}/h264-1080p.mp4`, `${M.DIR}/mbijetesa.txt`, `${M.DIR}/shkarkim-1mb.bin`]);

    // «Rindezja»: i njëjti disk dhe i njëjti localStorage, app i ri. Rryma u ndërpre gjatë një mbushjeje:
    // skedari i mbetur (deri në 2 GB) duhet të ikë para çdo gjëje tjetër.
    tv.fake.files.set(`${M.DIR}/mbushje.bin`, new Uint8Array(10));
    const again = createTv({ base, duid, fake: tv.fake, store: tv.store, keys: tv.keys }).start();
    await again.waitFor(/^Nisja #2/);
    expect(tv.fake.files.has(`${M.DIR}/mbushje.bin`)).toBe(false);
    expect(again.status()).toContain('OK = suita e plotë');
    expect(again.errors).toEqual([]);
    expect(again.text('q2')).toContain('PO, të paprekur');
    expect(again.text('q7')).toContain('i njëjtë');
    expect(again.text('q7k')).toContain('PO, nga nisja e mëparshme');
    expect(again.text('s13'), 'prova e fotos mbaroi: nisja e radhës nuk ka çfarë të thotë').toBe('…');
    expect(again.downloads).toHaveLength(0);
    again.press(10009);
    expect(again.exits).toBe(1);
  });

  it('një platformë e rreptë: CORS-i i zbatuar, header-i i hequr, një dekoder, DUID-i i njëjtë pas riinstalimit', async () => {
    const duid = 'TVEPROVES00002';
    const engine = { enforceCors: true, stripsAuthorization: true, decoders: 1, needsExtension: true, imageDecode: false };
    const first = createTv({ base, duid, engine }).start();
    await first.waitFor(/^Mbaroi/);
    expect(first.errors).toEqual([]);
    // Raporti mbërriti edhe pse motori e zbaton CORS-in: `text/plain` dhe `/report` me `*`.
    const { results } = reportOf(first);
    expect(results.q4_cors.verdikti).toMatchObject({ apiDoCors: true, parapyetje: true, lloji: 'jo' });
    expect(results.q4_cors.provat.xhrGetKontroll.kaloi).toBe(true);
    expect(results.q3_header).toMatchObject({ authorizationMberriti: false, kerkesa: 1 });
    expect(first.text('q3')).toContain('NUK mbërriti');
    expect(results.q6_dekoderat.maxConcurrentVideos).toBe(1);
    // Para Chromium 64 `decode()` mungon: foto dekodohet kur vizatohet, si te `ImagePair`, dhe kjo shkruhet.
    expect(results.s13_foto12mp.fazat.nje.foto).toMatchObject({ verdikti: 'shfaqet', dekodimi: 'pa decode(): motori e dekodon kur e vizaton' });
    expect(results.s13_foto12mp.fazat.dy.video.verdikti).toBe('luan');

    // `.mp4`-ja luan, por player-i ruan pa prapashtesë: përgjigjja është «jo».
    expect(results.q5_luajtja_lokale.video).toMatchObject({ toURI: { verdikti: 'luan' }, siPlayer: { verdikti: 'gabim' } });
    expect(first.elements.get('pergjigja-q5').className).toBe('pergjigje jo');

    // Riinstalimi: disk dhe localStorage të rinj, i njëjti TV. Krahason serveri.
    const reinstalled = createTv({ base, duid, engine }).start();
    await reinstalled.waitFor(/^Mbaroi/);
    const { results: after } = reportOf(reinstalled);
    expect(after.q7_identiteti).toMatchObject({ duid: { meNisjenEMeparshme: 'nisja e parë e këtij instalimi' }, serveri: { teNjejta: 1 } });
    expect(reinstalled.text('q7')).toContain('1 të njëjta');
  });

  it('mbrojtësi i ekranit: Poshtë bën kontrollin dhe provën, dhe çdo humbje e ekranit mban sekondat nga prekja', async () => {
    const tv = createTv({ base, duid: 'TVEPROVES00004' }).start();
    await tv.waitFor(/^Mbushja: 10 /);
    tv.press(40);
    await tv.waitFor(/^Mbaroi/);
    const runId = tv.status().match(/(r[a-z0-9]+)\.json/)[1];
    expect(tv.screenSaver, 'Poshtë gjatë suitës nuk bën gjë').toEqual([0]);

    tv.press(40);
    await tv.waitFor(/^KONTROLLI: mbrojtësi i NDEZUR/);
    tv.clock.advance(121_000);
    tv.setFocus(false);
    tv.setHidden(true);
    const stored = () => JSON.parse(readFileSync(join(dir, 'raporte', `${runId}.json`), 'utf8')).results.q10_mbrojtesi;
    tv.setHidden(false);
    // Pas kthimit thirret përsëri me **gjendjen e kontrollit**, që prova të mos ndryshojë vetë mes rrugës.
    await tv.until(() => stored().thirrjet.length === 3, 'raporti pas kthimit');
    expect(tv.screenSaver).toEqual([0, 1, 1]);
    expect(stored().ngjarjet).toMatchObject([
      { ndodhi: 'humbi fokusin', mbrojtesi: 'ndezur', sekondaNgaPrekja: 121 },
      { ndodhi: 'u fsheh', mbrojtesi: 'ndezur', sekondaNgaPrekja: 121 },
      { ndodhi: 'u duk', mbrojtesi: 'ndezur', sekondaNgaPrekja: 121 },
    ]);

    tv.press(40);
    await tv.waitFor(/^PROVA: mbrojtësi i FIKUR/);
    expect(tv.screenSaver).toEqual([0, 1, 1, 0]);
    const events = readFileSync(join(dir, 'raporte', 'events.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line).event);
    expect(events.filter((event) => event.runId === runId && event.lloji === 'ekrani')).toHaveLength(3);

    // Suita e dytë nuk matet nën kontroll: e fik mbrojtësin para se të nisë.
    tv.press(40);
    await tv.waitFor(/^KONTROLLI/);
    tv.press(13);
    await tv.waitFor(/^Mbaroi/);
    expect(tv.screenSaver).toEqual([0, 1, 1, 0, 1, 0]);
    expect(tv.errors).toEqual([]);
  });

  it('mbrojtësi i ekranit: një TV që e refuzon thirrjen nuk merr fjali prove, dhe kthimi nuk e thërret kot', async () => {
    const tv = createTv({ base, duid: 'TVEPROVES00005', engine: { screenSaver: 'gabim' } }).start();
    await tv.waitFor(/^Mbaroi/);
    tv.press(40);
    await tv.until(() => tv.text('q10').includes('«ndezur»'), 'përgjigjja e refuzuar');
    expect(tv.text('q10')).toBe('setScreenSaver («ndezur»): SecurityError: denied');
    expect(tv.status()).toMatch(/^Mbaroi/);
    tv.setHidden(true);
    tv.setHidden(false);
    expect(tv.screenSaver).toEqual([0, 1]);
    expect(tv.errors).toEqual([]);
  });

  it('Back gjatë mbushjes së diskut: app-i pret pastrimin, pastaj del, dhe raporti e thotë', async () => {
    const tv = createTv({ base, duid: 'TVEPROVES00003' }).start();
    await tv.waitFor(/^Mbushja: 10 /);
    tv.press(10009);
    expect(tv.exits).toBe(0);
    expect(tv.status()).toContain('Po pastroj');
    while (tv.exits === 0) await new Promise((resolve) => setImmediate(resolve));
    expect([...tv.fake.files.keys()]).not.toContain(`${M.DIR}/mbushje.bin`);
    expect(tv.text('q1m')).toContain('u ndërpre me Back');
    expect(tv.text('q1m')).toContain('pastrimi: u fshi');
    tv.press(10009);
    expect(tv.exits).toBe(2);
  });

  it('pa server, app-i nuk fajëson TV-në: pyetjet e rrjetit dalin UNRESOLVED dhe provat lokale vazhdojnë', async () => {
    const tv = createTv({ base: 'http://127.0.0.1:1' }).start();
    await tv.waitFor(/^Mbaroi/);
    expect(tv.errors).toEqual([]);
    expect(tv.status()).toContain('NUK u dërgua');
    expect(tv.text('serveri')).toContain('NUK arrihet');
    for (const question of ['q2', 'q3', 'q4', 'q5', 'q5av', 'q6', 's13']) expect(tv.text(question), question).toContain('UNRESOLVED');
    expect(tv.text('q1m')).toContain('20 MB');
    expect(existsSync(join(dir, 'raporte'))).toBe(true);
  });

  it('foto 12 MP: një app i mbyllur në mes të provës e thotë nisja e radhës; Back nuk quhet mbyllje (SAM-013)', async () => {
    // Back gjatë provës: pronari doli vetë, ndaj gjurma fshihet bashkë me daljen.
    const tv = createTv({ base, duid: 'TVEPROVES00007' }).start();
    await tv.until(() => tv.photoMarks.length === 1, 'foto e parë');
    expect(tv.store.values.get(M.BIG_IMAGE_MARK)).toMatch(/^r[a-z0-9]+$/);
    tv.press(10009);
    expect(tv.exits).toBe(1);
    expect(tv.store.values.get(M.BIG_IMAGE_MARK)).toBe('');
    await tv.waitFor(/^Mbaroi/);

    // TV-ja e mbylli app-in në mes të provës: gjurma mbeti, dhe nisja e radhës e thotë te ekrani, raporti dhe ngjarja.
    const store = createFakeLocalStorage();
    store.values.set('sam002.nisjet', '3');
    store.values.set(M.BIG_IMAGE_MARK, 'rmbyllur1');
    const killed = createTv({ base, duid: 'TVEPROVES00008', store }).start();
    await killed.waitFor(/^Nisja #4/);
    expect(killed.text('s13')).toBe('JO: app-i u mbyll gjatë provës së fotos 12 MP, në nisjen e mëparshme');
    expect(killed.elements.get('pergjigja-s13').className).toBe('pergjigje jo');
    expect(store.values.get(M.BIG_IMAGE_MARK), 'e thënë një herë, jo në çdo nisje').toBe('');
    const reports = readdirSync(join(dir, 'raporte')).filter((name) => name.endsWith('.json')).map((name) => JSON.parse(readFileSync(join(dir, 'raporte', name), 'utf8')));
    const mine = reports.find((report) => report.results.s13_foto12mp?.ekzekutimi === 'rmbyllur1');
    expect(mine.results).toMatchObject({ s13_foto12mp: { mbaroi: false }, q8_nisja: { provaEFotos: 'u ndërpre: app-i u mbyll në mes të saj' } });
    const events = readFileSync(join(dir, 'raporte', 'events.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line).event);
    expect(events.find((event) => event.runId === mine.runId && event.lloji === 'nisja')?.ndodhi).toContain('u ndërpre');
    expect([...tv.errors, ...killed.errors]).toEqual([]);
  });

  it('TV-ja pa rrjet: nisja ruhet në TV, dhe raporti i nisjes së radhës e mban (SAM-021)', async () => {
    const offline = createTv({ base: 'http://127.0.0.1:1', duid: 'TVEPROVES00006', engine: { network: 'NONE' } }).start();
    await offline.waitFor(/^Mbaroi/);
    expect(offline.text('q11')).toContain('U HAP pa rrjet (NONE)');
    const back = createTv({ base, duid: 'TVEPROVES00006', fake: offline.fake, store: offline.store, keys: offline.keys }).start();
    await back.waitFor(/^Nisja #2/);
    expect(back.text('q11')).toContain('nisja #1');
    const reports = readdirSync(join(dir, 'raporte')).filter((name) => name.endsWith('.json')).map((name) => JSON.parse(readFileSync(join(dir, 'raporte', name), 'utf8')));
    const mine = reports.find((report) => report.nisja?.nr === 2 && report.results.q11_pa_internet?.nisjetPaServer.length === 1);
    expect(mine.results.q11_pa_internet.nisjetPaServer[0]).toMatchObject({ nisja: 1, paRrjet: true, lloji: 'NONE' });
    expect([...offline.errors, ...back.errors]).toEqual([]);
  });
});
