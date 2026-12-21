#!/usr/bin/env node
/**
 * Paketimi i app-eve të matjes si `.wgt` të firmosur: «hello Tizen» (SAM-001) dhe matësi i SAM-002.
 *
 * I ndarë nga `tools/package.mjs` me qëllim: matësi nuk ka build, nuk ka version të lidhur me player-in,
 * dhe nuk guxon ta ndajë ID-në me të.
 *
 * Çfarë refuzon **para** se të niset `tizen package`:
 * - një `.js` që nuk lexohet si ES5. Motori i vjetër do e hidhte gjithë skriptin, dhe ekrani bosh do
 *   lexohej «TV-ja nuk e mban app-in»;
 * - ID, emër ose dysheme të ndryshme nga `tools/measure-apps.mjs`;
 * - privilegje ose cilësime të ndryshme nga ato të player-it (vetëm SAM-002): një matje me më shumë të drejta
 *   jep përgjigje që player-i nuk i merr dot;
 * - `--server` që mungon, ose që te TV-ja tregon te vetë TV-ja (`localhost`).
 *
 * Pastaj verifikohet `.wgt`-ja e prodhuar, si te `tools/package.mjs`: një e refuzuar riemërtohet.
 *
 * Përdorimi:
 *   npm run package:measure -- hello
 *   npm run package:measure -- sam002 --server http://<ip-e-laptopit>:8099 [--api-url https://…/api/v1/health]
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { parse } from 'acorn';
import { MEASURE_APPS, stageDir, wgtDir } from './measure-apps.mjs';
import { run, tizenCli } from './tizen-cli.mjs';
import { checkConfigXml, privilegesOf, readZip, settingsOf } from './wgt-checks.mjs';

const isLoopback = (host) =>
  host === 'localhost' || host.endsWith('.localhost') || host.startsWith('127.') || host === '0.0.0.0' || host === '[::1]' || host === '[::]';

function urlProblems(value, { originOnly }) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return [`«${value}» nuk është URL. Shkruaje të plotë: http://<ip-e-laptopit>:8099`];
  }
  const problems = [];
  if (url.protocol !== 'http:' && url.protocol !== 'https:') problems.push(`protokolli «${url.protocol}», duhet http:// ose https://`);
  if (isLoopback(url.hostname.toLowerCase())) {
    problems.push(`«${url.hostname}» te TV-ja është vetë TV-ja. Vendos IP-në e laptopit në LAN (npm run measure:server e shkruan)`);
  }
  if (url.username || url.password) problems.push('URL-ja mban emër ose fjalëkalim: app-i i matjes nuk mban asnjë sekret');
  if (originOnly && (url.pathname !== '/' || url.search || url.hash)) problems.push('vetëm origjina: http://<ip>:<porta>, pa rrugë');
  return problems;
}

/** Adresa e serverit të provës. Pa të, pyetjet 2–6 dhe 9 do dilnin `UNRESOLVED`, ndaj nuk paketohet. */
export function checkServerUrl(value) {
  if (!value) return ['mungon: --server http://<ip-e-laptopit>:8099 (ose MEASURE_SERVER)'];
  return urlProblems(value, { originOnly: true });
}

/** Adresa e API-së së vërtetë për pyetjen 4. Opsionale; përdoret një rrugë publike si `/health`. */
export function checkApiUrl(value) {
  return value ? urlProblems(value, { originOnly: false }) : [];
}

/**
 * `config.js` i paketës: numrat nga shablloni (një vend i vetëm), adresat nga komanda. URL-të kalojnë nga
 * `new URL(…).href`, pra ASCII; `JSON.stringify` mbyll thonjëzat. `paketuar` i thotë app-it nëse kjo nisje është e një
 * pakete të re mbi të vjetrën (pyetja 8: a mbijetojnë të dhënat një përditësim).
 */
export function configJs(template, { serverUrl, apiUrl = '', builtAt = new Date().toISOString() }) {
  const context = { window: {} };
  runInNewContext(template, context);
  const config = {
    ...context.window.SAM002_CONFIG,
    serverUrl: new URL(serverUrl).origin,
    apiUrl: apiUrl ? new URL(apiUrl).href : '',
    paketuar: builtAt,
  };
  const lines = Object.entries(config).map(([key, value]) => `  ${key}: ${JSON.stringify(value)}`);
  return [
    '/* Shkruar nga tools/package-measure.mjs. Shablloni: measure/sam002/config.js. */',
    'window.SAM002_CONFIG = {',
    lines.join(',\n'),
    '};',
    '',
  ].join('\n');
}

/** ES5 me acorn, pa shkak tjetër për refuzim: API-të që matësi i përmend te `typeof` janë matje. */
export function es5Problems(code, label) {
  try {
    parse(code, { ecmaVersion: 5, sourceType: 'script' });
    return [];
  } catch (error) {
    return [`${label}: nuk lexohet si ES5 — ${error.message}`];
  }
}

/**
 * `config.xml` i matjes: identiteti nga regjistri, dhe (për SAM-002) privilegjet dhe cilësimet e player-it. «Hello»
 * mban vlerat e parazgjedhura të TV-së: është krahasimi që tregon çfarë ndryshojnë ato të player-it (pyetja 11).
 */
export function checkMeasureConfigXml(xml, app, playerXml) {
  const version = /<widget\b[^>]*\sversion="([^"]*)"/.exec(xml)?.[1] ?? '';
  const problems = checkConfigXml(xml, { expectedVersion: version, identity: app });
  if (app.needsServer) {
    const mine = privilegesOf(xml);
    const player = privilegesOf(playerXml);
    for (const name of player) if (!mine.includes(name)) problems.push(`mungon privilegji i player-it: ${name}`);
    for (const name of mine) if (!player.includes(name)) problems.push(`privilegj që player-i nuk e ka: ${name}`);
    const [own, wanted] = [settingsOf(xml), settingsOf(playerXml)];
    const shown = (settings, name) => (settings.has(name) ? `"${settings.get(name)}"` : 'mungon');
    for (const name of new Set([...wanted.keys(), ...own.keys()])) {
      if (own.get(name) !== wanted.get(name)) problems.push(`cilësimi ${name}: ${shown(own, name)}, te player-i ${shown(wanted, name)}`);
    }
  }
  return problems;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const arg = (name) => {
    const index = process.argv.indexOf(name);
    return index > -1 ? process.argv[index + 1] : undefined;
  };
  const appName = process.argv[2];
  const app = Object.hasOwn(MEASURE_APPS, appName ?? '') ? MEASURE_APPS[appName] : undefined;
  if (!app) {
    console.error(`Përdorimi: npm run package:measure -- <${Object.keys(MEASURE_APPS).join('|')}> [--server http://<ip>:8099]`);
    process.exit(2);
  }
  const profile = arg('--profile') ?? process.env.TIZEN_PROFILE ?? 'absignage';
  const serverUrl = arg('--server') ?? process.env.MEASURE_SERVER;
  const apiUrl = arg('--api-url') ?? process.env.MEASURE_API_URL ?? '';

  const fail = (problems, status = 1) => {
    for (const problem of problems) console.error(`✗ ${problem}`);
    process.exit(status);
  };
  if (app.needsServer) {
    const problems = [
      ...checkServerUrl(serverUrl).map((problem) => `--server ${problem}`),
      ...checkApiUrl(apiUrl).map((problem) => `--api-url ${problem}`),
    ];
    if (problems.length > 0) fail(problems, 2);
  }

  const stage = resolve(stageDir(appName));
  const out = resolve(wgtDir(appName));
  rmSync(stage, { recursive: true, force: true });
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(app.dir, stage, { recursive: true });
  if (app.needsServer) {
    writeFileSync(join(stage, 'config.js'), configJs(readFileSync(join(app.dir, 'config.js'), 'utf8'), { serverUrl, apiUrl }));
  }

  const scripts = readdirSync(stage).filter((name) => name.endsWith('.js'));
  const before = scripts.flatMap((name) => es5Problems(readFileSync(join(stage, name), 'utf8'), name));
  before.push(...checkMeasureConfigXml(readFileSync(join(stage, 'config.xml'), 'utf8'), app, readFileSync(join('config', 'config.xml'), 'utf8'))
    .map((problem) => `config.xml: ${problem}`));
  if (before.length > 0) fail(before);

  const status = run(tizenCli(), ['package', '-t', 'wgt', '-s', profile, '-o', out, '--', stage]);
  if (status !== 0) {
    console.error(`\n\`tizen package\` dështoi (${status}). Profili «${profile}» ekziston? (tizen security-profiles list)`);
    process.exit(status);
  }

  const wgt = join(out, `${app.widget}.wgt`);
  if (!existsSync(wgt)) fail([`${wgt} nuk u prodhua: emri i paketës vjen nga <name> te config.xml`]);
  const after = [];
  const zip = readZip(readFileSync(wgt));
  if (!zip.ok) {
    after.push(zip.reason);
  } else {
    for (const required of ['config.xml', 'index.html', ...scripts, 'author-signature.xml', 'signature1.xml']) {
      if (!zip.entries.has(required)) after.push(`${required} mungon${required.includes('signature') ? ': paketa nuk është firmosur' : ''}`);
    }
    for (const [name, data] of zip.entries) if (name.endsWith('.js')) after.push(...es5Problems(data.toString('utf8'), name));
    if (app.needsServer && !zip.entries.get('config.js')?.toString('utf8').includes(new URL(serverUrl).origin)) {
      after.push(`config.js nuk mban ${new URL(serverUrl).origin}`);
    }
  }
  if (after.length > 0) {
    renameSync(wgt, `${wgt}.rejected`);
    fail([...after.map((problem) => `WGT: ${problem}`), `paketa u riemërtua ${wgt}.rejected`]);
  }
  const sha256 = createHash('sha256').update(readFileSync(wgt)).digest('hex');
  console.log(`\n✓ ${wgt} (${statSync(wgt).size} bajt, sha256 ${sha256})`);
  if (app.needsServer) console.log(`  serveri: ${new URL(serverUrl).origin}. Mos e mbyll npm run measure:server gjatë matjes.`);
  console.log(`  instaloje: npm run install:measure -- ${appName} --target <ip-e-tv>`);
}
