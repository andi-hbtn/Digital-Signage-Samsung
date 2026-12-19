import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'acorn';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MEASURE_APPS } from '../tools/measure-apps.mjs';
import { MEDIA, manifestEntry } from '../tools/measure-media.mjs';
import { byteAt, createMeasureServer, patternChunk } from '../tools/measure-server.mjs';
import { createFakeLocalStorage, fakeAppCommon } from './fake-tizen.ts';
import { createStepEnv, createTv, htmlIds, loadMeasure, measureDir, tableXhr } from './measure-fakes.mjs';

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
    expect(questions.size).toBeGreaterThanOrEqual(15);
    for (const question of questions) expect(htmlIds, question).toContain(`pergjigja-${question}`);
    expect(htmlIds).toEqual(expect.arrayContaining(['gjendja', 'videot', 'avplayer']));
    expect(read('index.html')).toContain('type="application/avplayer"');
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
    const { results, mode } = reportOf(tv);
    expect(mode).toBe('plote');
    expect(Object.keys(results).sort()).toEqual([
      'q0_motori', 'q10_mbrojtesi', 'q1_mbushja', 'q1_skedaret', 'q2_mbijetesa', 'q2_shkarkimi', 'q3_header', 'q4_cors', 'q5_luajtja_lokale',
      'q6_dekoderat', 'q7_identiteti', 'q8_nisja', 'q9_formatet', 'q9_js', 'serveri',
    ]);
    expect(results.q0_motori).toMatchObject({ chromium: 108, origjina: 'file://' });
    expect(results.q2_shkarkimi).toMatchObject({ destinacioni: M.DIR, verifikimi: { ok: true } });
    expect(results.q3_header.authorizationMberriti).toBe(true);
    expect(results.q4_cors).toMatchObject({ verdikti: { apiDoCors: false, parapyetje: false }, origjinaTeServeri: 'file://' });
    expect(results.q4_cors.provat.fetchGetPaCors.kaloi).toBe(true);
    expect(results.q5_luajtja_lokale.video).toMatchObject({
      toURI: { verdikti: 'luan', kuadro: [0, 0] }, rrugaAbsolute: { verdikti: 'gabim' }, rrjeti: { verdikti: 'luan' }, blob: { verdikti: 'luan' },
      siPlayer: { verdikti: 'luan', src: expect.stringMatching(/\/a{64}$/) },
    });
    expect(results.q5_luajtja_lokale).toMatchObject({ imazhiLokal: { verdikti: 'shfaqet' }, leximi64KB: { ok: true, vlera: { bajt: expect.any(Number) } } });
    expect(results.q0_motori.zonaOrare).toMatchObject({ intl: { ok: true }, tizen: { ok: false }, minutaNgaUtc: expect.any(Number) });
    expect(results.q5_luajtja_lokale.avplay).toMatchObject({ toURI: { verdikti: 'luan' }, rrugaAbsolute: { verdikti: 'gabim' }, rrjeti: { verdikti: 'luan' } });
    expect(results.q6_dekoderat.maxConcurrentVideos).toBe(2);
    expect(results.q6_dekoderat.paZe.maksimumi).toBe(2);
    expect(results.q9_formatet.skedaret['img.avif'].verdikti).toBe('gabim');
    expect(results.q9_formatet.skedaret['img.webp'].verdikti).toBe('shfaqet');
    expect(Object.keys(results.q9_formatet.skedaret)).not.toContain('h264-1080p-pa-ze.mp4');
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
    const again = createTv({ base, duid, fake: tv.fake, store: tv.store }).start();
    await again.waitFor(/^Nisja #2/);
    expect(tv.fake.files.has(`${M.DIR}/mbushje.bin`)).toBe(false);
    expect(again.status()).toContain('OK = suita e plotë');
    expect(again.errors).toEqual([]);
    expect(again.text('q2')).toContain('PO, të paprekur');
    expect(again.text('q7')).toContain('i njëjtë');
    expect(again.downloads).toHaveLength(0);
    again.press(10009);
    expect(again.exits).toBe(1);
  });

  it('një platformë e rreptë: CORS-i i zbatuar, header-i i hequr, një dekoder, DUID-i i njëjtë pas riinstalimit', async () => {
    const duid = 'TVEPROVES00002';
    const engine = { enforceCors: true, stripsAuthorization: true, decoders: 1, needsExtension: true };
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
    for (const question of ['q2', 'q3', 'q4', 'q5', 'q5av', 'q6']) expect(tv.text(question), question).toContain('UNRESOLVED');
    expect(tv.text('q1m')).toContain('20 MB');
    expect(existsSync(join(dir, 'raporte'))).toBe(true);
  });
});
