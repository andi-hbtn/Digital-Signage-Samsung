import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MEASURE_APPS } from '../tools/measure-apps.mjs';
import { MEDIA, ffmpegArgs, manifestEntry } from '../tools/measure-media.mjs';
import { checkApiUrl, checkMeasureConfigXml, checkServerUrl, configJs, es5Problems } from '../tools/package-measure.mjs';
import { PACKAGE_ID, privilegesOf, readZip, settingsOf } from '../tools/wgt-checks.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const playerXml = read('config/config.xml');
const template = read('measure/sam002/config.js');

describe('app-et e matjes', () => {
  it('kanë paketa të ndryshme nga njëra-tjetra dhe nga player-i: matja nuk e prek kurrë player-in', () => {
    const ids = Object.values(MEASURE_APPS).map((app) => app.packageId);
    expect(new Set([PACKAGE_ID, ...ids]).size).toBe(ids.length + 1);
    for (const app of Object.values(MEASURE_APPS)) {
      expect(app.packageId).toMatch(/^[A-Za-z0-9]{10}$/);
      expect(app.applicationId.startsWith(`${app.packageId}.`)).toBe(true);
    }
  });

  it.each(Object.entries(MEASURE_APPS))('`%s`: `config.xml` përputhet me regjistrin', (_, app) => {
    expect(checkMeasureConfigXml(read(`${app.dir}/config.xml`), app, playerXml)).toEqual([]);
  });

  it('matësi i SAM-002 ka saktësisht privilegjet e player-it, as më shumë, as më pak', () => {
    const xml = read('measure/sam002/config.xml');
    expect(privilegesOf(xml)).toEqual(privilegesOf(playerXml));
    const missing = xml.replace(/\s*<tizen:privilege name="http:\/\/tizen\.org\/privilege\/download"\/>/, '');
    expect(checkMeasureConfigXml(missing, MEASURE_APPS.sam002, playerXml).join()).toContain('mungon privilegji i player-it: http://tizen.org/privilege/download');
    const extra = xml.replace('<access ', '<tizen:privilege name="http://tizen.org/privilege/externalstorage"/>\n    <access ');
    expect(checkMeasureConfigXml(extra, MEASURE_APPS.sam002, playerXml).join()).toContain('që player-i nuk e ka');
  });

  it('matësi i SAM-002 ka edhe cilësimet e player-it: përndryshe TV-ja do hapte një app tjetër nga ai që matet (SAM-021)', () => {
    const xml = read('measure/sam002/config.xml');
    expect(settingsOf(xml)).toEqual(settingsOf(playerXml));
    const other = xml.replace('use.network" value="false"', 'use.network" value="true"');
    expect(checkMeasureConfigXml(other, MEASURE_APPS.sam002, playerXml).join()).toContain('use.network: "true", te player-i "false"');
    const extra = xml.replace('hwkey-event="enable"', 'hwkey-event="enable" nodisplay="true"');
    expect(checkMeasureConfigXml(extra, MEASURE_APPS.sam002, playerXml).join()).toContain('nodisplay: "true", te player-i mungon');
  });

  it('ID-ja e player-it te një app matjeje refuzohet', () => {
    const xml = read('measure/hello/config.xml').replace('package="ABSMatje01"', `package="${PACKAGE_ID}"`);
    expect(checkMeasureConfigXml(xml, MEASURE_APPS.hello, playerXml).join()).toContain('duhet ABSMatje01');
  });
});

describe('adresa e serverit', () => {
  it.each(['http://192.168.1.10:8099', 'http://laptop.lan:8099', 'https://10.0.0.5', 'http://192.168.1.10:8099/'])('pranon %s', (url) => {
    expect(checkServerUrl(url)).toEqual([]);
  });

  it.each([
    [undefined, 'mungon'],
    ['http://localhost:8099', 'vetë TV-ja'],
    ['http://127.0.0.1:8099', 'vetë TV-ja'],
    ['http://[::1]:8099', 'vetë TV-ja'],
    ['http://0.0.0.0:8099', 'vetë TV-ja'],
    ['ftp://192.168.1.10', 'protokolli'],
    ['192.168.1.10:8099', 'http://<ip-e-laptopit>:8099'],
    ['laptop.lan:8099', 'protokolli'],
    ['http://192.168.1.10:8099/data', 'vetëm origjina'],
    ['http://user:pass@192.168.1.10:8099', 'asnjë sekret'],
    ['jo url', 'nuk është URL'],
  ])('refuzon %s', (url, reason) => {
    expect(checkServerUrl(url).join()).toContain(reason);
  });

  it('API-ja e vërtetë është opsionale, mund të ketë rrugë, por jo kredenciale', () => {
    expect(checkApiUrl('')).toEqual([]);
    expect(checkApiUrl('https://api.shembull.al/api/v1/health')).toEqual([]);
    expect(checkApiUrl('https://u:p@api.shembull.al/health').join()).toContain('asnjë sekret');
  });

  it('`config.js` merr numrat nga shablloni, dhe një thonjëz te URL-ja nuk del nga vargu', () => {
    const script = configJs(template, { serverUrl: 'http://192.168.1.10:8099/', apiUrl: 'https://api.shembull.al/a"b;alert(1)//' });
    expect(es5Problems(script, 'config.js')).toEqual([]);
    const context = { window: {} };
    runInNewContext(script, context);
    expect(context.window.SAM002_CONFIG).toMatchObject({ serverUrl: 'http://192.168.1.10:8099', downloadMB: 200, fillReserveMB: 1024, maxVideos: 4 });
    expect(context.window.SAM002_CONFIG.apiUrl).toBe('https://api.shembull.al/a%22b;alert(1)//');
  });

  it('`config.js` mban orën e paketimit: pa të, një përditësim nuk dallohet nga një rindezje (SAM-021)', () => {
    const read = (options) => {
      const context = { window: {} };
      runInNewContext(configJs(template, { serverUrl: 'http://192.168.1.10:8099', ...options }), context);
      return context.window.SAM002_CONFIG.paketuar;
    };
    expect(read({ builtAt: '2026-12-21T09:00:00.000Z' })).toBe('2026-12-21T09:00:00.000Z');
    expect(Date.parse(read({}))).toBeGreaterThan(Date.UTC(2026, 11, 1));
  });

  it('shablloni në git mban adresa bosh: adresa e një rrjeti shtëpie nuk commit-ohet', () => {
    const context = { window: {} };
    runInNewContext(template, context);
    expect(context.window.SAM002_CONFIG).toMatchObject({ serverUrl: '', apiUrl: '' });
  });
});

describe('mediat e provës', () => {
  it('çdo skedar që app-i kërkon prodhohet nga `measure:media`', () => {
    const names = new Set(MEDIA.map((item) => item.name));
    const wanted = [...read('measure/sam002/measure.js').matchAll(/'([a-z0-9][a-z0-9-]*\.(?:mp4|webm|jpg|webp|avif))'/g)].map((match) => match[1]);
    expect(wanted.length).toBeGreaterThan(0);
    for (const name of wanted) expect(names, name).toContain(name);
  });

  it('vetëm videoja kryesore ka zë: një kodek audio nuk guxon të fajësojë videon', () => {
    const withAudio = MEDIA.filter((item) => ffmpegArgs(item, 'x').includes('aac')).map((item) => item.name);
    expect(withAudio).toEqual(['h264-1080p.mp4']);
    for (const item of MEDIA.filter((one) => one.kind === 'video' && !one.audio)) expect(ffmpegArgs(item, 'x'), item.name).toContain('-an');
  });

  it('manifesti nuk mban argumentet e koduesit, vetëm atë që app-i lexon', () => {
    expect(manifestEntry(MEDIA[0], 10)).toEqual({ name: 'h264-1080p.mp4', kind: 'video', mime: MEDIA[0].mime, label: MEDIA[0].label, bytes: 10, seconds: 20 });
  });
});

describe('`npm run package:measure` si proces', () => {
  let dir;
  let fakeTizen;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sam002-wgt-'));
    for (const path of ['measure', 'config']) cpSync(join(root, path), join(dir, path), { recursive: true });
    fakeTizen = join(dir, 'tizen');
    // `tizen package` i rremë: zip-on dosjen, si i vërteti, me ose pa firmë.
    writeFileSync(fakeTizen, `#!/usr/bin/env node
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeZip } from ${JSON.stringify(new URL('./make-zip.mjs', import.meta.url).href)};
const args = process.argv.slice(2);
const out = args[args.indexOf('-o') + 1];
const stage = args[args.length - 1];
const name = /<name>([^<]*)<\\/name>/.exec(readFileSync(join(stage, 'config.xml'), 'utf8'))[1];
const files = readdirSync(stage).map((file) => [file, readFileSync(join(stage, file)), 8]);
if (!process.env.PA_FIRME) files.push(['author-signature.xml', '<a/>', 0], ['signature1.xml', '<s/>', 0]);
if (process.env.PRISH_JS) files.find(([file]) => file === 'measure.js')[1] = 'var f = (a) => a;';
writeFileSync(join(out, name + '.wgt'), makeZip(files));
`);
    chmodSync(fakeTizen, 0o755);
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const pack = (args, env = {}) => {
    const result = spawnSync(process.execPath, [join(root, 'tools/package-measure.mjs'), ...args], {
      cwd: dir, encoding: 'utf8', env: { ...process.env, TIZEN_CLI: fakeTizen, MEASURE_SERVER: '', MEASURE_API_URL: '', ...env },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  };
  const server = ['--server', 'http://192.168.1.10:8099'];

  it('paketon matësin me adresën e laptopit, dhe burimi në git mbetet pa të', () => {
    const { status, output } = pack(['sam002', ...server]);
    expect(output).toContain('✓');
    expect(status).toBe(0);
    const zip = readZip(readFileSync(join(dir, 'build/wgt-measure-sam002/ABSMatje2.wgt')));
    expect(zip.ok).toBe(true);
    expect(zip.entries.get('config.js').toString()).toContain('"http://192.168.1.10:8099"');
    expect(readFileSync(join(dir, 'measure/sam002/config.js'), 'utf8')).toBe(template);
  });

  it('«hello» paketohet pa server', () => {
    expect(pack(['hello']).status).toBe(0);
    expect(existsSync(join(dir, 'build/wgt-measure-hello/ABSMatje.wgt'))).toBe(true);
  });

  it('një paketë pa firmë, ose me JS që `tizen` e ndryshoi, riemërtohet `.rejected`', () => {
    for (const [env, reason] of [[{ PA_FIRME: '1' }, 'nuk është firmosur'], [{ PRISH_JS: '1' }, 'nuk lexohet si ES5']]) {
      const { status, output } = pack(['sam002', ...server], env);
      expect(status).toBe(1);
      expect(output).toContain(reason);
      expect(existsSync(join(dir, 'build/wgt-measure-sam002/ABSMatje2.wgt'))).toBe(false);
      expect(existsSync(join(dir, 'build/wgt-measure-sam002/ABSMatje2.wgt.rejected'))).toBe(true);
    }
  });

  it('pa `--server`, me një emër të panjohur, ose me JS jo-ES5 te burimi, `tizen` nuk niset fare', () => {
    expect(pack(['sam002']).output).toContain('--server mungon');
    expect(pack(['constructor']).output).toContain('Përdorimi');
    mkdirSync(join(dir, 'measure-kopje'), { recursive: true });
    cpSync(join(dir, 'measure'), join(dir, 'measure-kopje'), { recursive: true });
    writeFileSync(join(dir, 'measure/sam002/measure.js'), 'const a = 1;\n');
    const { status, output } = pack(['sam002', ...server]);
    cpSync(join(dir, 'measure-kopje'), join(dir, 'measure'), { recursive: true });
    expect(status).toBe(1);
    expect(output).toContain('measure.js: nuk lexohet si ES5');
    expect(output).not.toContain('$ ');
  });
});
