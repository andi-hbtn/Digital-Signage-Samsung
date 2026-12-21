#!/usr/bin/env node
/**
 * Paketimi i `.wgt`-së për një track, pastaj **verifikimi i `.wgt`-së**, jo i `dist-*`.
 *
 * Pse verifikohet arkivi dhe jo dosja: te LG-ja `ares-package` e ri-minifikonte JS-in (LG-020), pra
 * porta lexonte një skedar që nuk ekzekutohej. `tizen package` i Tizen CLI 2.5.25 nuk e bën: të katër skedarët
 * tanë dalin bajt për bajt të njëjtë brenda `.wgt`-së (SAM-001, 2026-12-19). Kontrolli mbetet mbi arkivin, sepse
 * një version tjetër i CLI-së mund të sillet ndryshe.
 *
 * Kontrollohet edhe **kush** e firmosi (`AUTHOR_FILE`): certifikata e autorit nuk zëvendësohet dot.
 *
 * Dështimi e riemërton paketën `.wgt.rejected`: një skedar i refuzuar nuk duhet të duket gati.
 *
 * Përdorimi: `API_BASE_URL=https://… npm run package:<signage|tv> [-- --profile <emri>]`
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadLgFloor } from './lg-floor.mjs';
import { run, tizenCli } from './tizen-cli.mjs';
import { AUTHOR_FILE, WIDGET_NAME, authorOf, checkAuthor, checkBundledAssets, checkConfigXml, readZip } from './wgt-checks.mjs';

const track = process.argv[2];
if (track !== 'signage' && track !== 'tv') {
  console.error('Përdorimi: node tools/package.mjs <signage|tv> [--profile <emri>]');
  process.exit(2);
}
const profileIndex = process.argv.indexOf('--profile');
const profile = profileIndex > -1 ? process.argv[profileIndex + 1] : (process.env.TIZEN_PROFILE ?? 'absignage');

const dist = `dist-${track}`;
if (!existsSync(join(dist, 'config.xml'))) {
  console.error(`${dist}/config.xml nuk ekziston. Ndërto së pari: npm run build:${track}`);
  process.exit(2);
}

const stage = resolve('build', track);
const out = resolve('build', `wgt-${track}`);
rmSync(stage, { recursive: true, force: true });
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(dist, stage, { recursive: true });

const status = run(tizenCli(), ['package', '-t', 'wgt', '-s', profile, '-o', out, '--', stage]);
if (status !== 0) {
  console.error(`\n\`tizen package\` dështoi (${status}). Profili «${profile}» ekziston? (tizen security-profiles list)`);
  process.exit(status);
}

const wgt = join(out, `${WIDGET_NAME}.wgt`);
if (!existsSync(wgt)) {
  console.error(`\n${wgt} nuk u prodhua — emri i paketës vjen nga <name> te config.xml.`);
  process.exit(1);
}

const { checkApiBaseUrl, checkEntryHtml, checkJsAtFloor } = await loadLgFloor();
const expected = process.env.APP_VERSION ?? JSON.parse(readFileSync('package.json', 'utf8')).version;
const recordedAuthor = existsSync(AUTHOR_FILE) ? readFileSync(AUTHOR_FILE, 'utf8') : null;
const zip = readZip(readFileSync(wgt));
let failures = 0;
if (!zip.ok) {
  console.error(`✗ ${wgt}: ${zip.reason}`);
  failures += 1;
} else {
  const text = (name) => zip.entries.get(name)?.toString('utf8');
  for (const required of ['config.xml', 'index.html', 'author-signature.xml', 'signature1.xml']) {
    if (!zip.entries.has(required)) {
      console.error(`✗ WGT:${required} mungon${required.includes('signature') ? ' — paketa nuk është firmosur' : ''}`);
      failures += 1;
    }
  }
  if (zip.entries.has('author-signature.xml')) {
    for (const problem of checkAuthor(text('author-signature.xml'), recordedAuthor)) {
      console.error(`✗ WGT: ${problem}`);
      failures += 1;
    }
  }
  if (zip.entries.has('config.xml')) {
    const problems = checkConfigXml(text('config.xml'), { expectedVersion: expected });
    for (const problem of problems) console.error(`✗ WGT:config.xml: ${problem}`);
    failures += problems.length;
  }
  if (zip.entries.has('index.html')) failures += checkEntryHtml(text('index.html'), 'WGT:index.html');
  const scripts = [...zip.entries.keys()].filter((name) => name.endsWith('.js'));
  if (scripts.length === 0) {
    console.error('✗ WGT: asnjë .js');
    failures += 1;
  }
  for (const name of scripts) {
    failures += checkJsAtFloor(text(name), `WGT:${name}`);
    failures += checkApiBaseUrl(text(name), `WGT:${name}`);
  }
  const names = [...zip.entries.keys()];
  const texts = names.filter((name) => /\.(html|js)$|^config\.xml$/.test(name)).map((name) => [name, text(name)]);
  for (const problem of checkBundledAssets(names, Object.fromEntries(texts))) {
    console.error(`✗ WGT: ${problem}`);
    failures += 1;
  }
}

if (failures > 0) {
  renameSync(wgt, `${wgt}.rejected`);
  console.error(`\n${failures} gjetje. Paketa u riemërtua ${wgt}.rejected dhe nuk instalohet.`);
  process.exit(1);
}
const sha256 = createHash('sha256').update(readFileSync(wgt)).digest('hex');
console.log(`\n✓ ${wgt}\n  version ${expected} · ${statSync(wgt).size} bajt · sha256 ${sha256}`);
const author = authorOf(zip.entries.get('author-signature.xml').toString('utf8'));
console.log(`  autori: ${author.subject} · skadon ${author.validTo}`);
if (recordedAuthor === null) {
  console.log(
    '\n⚠ Autori nuk është shënuar ende, ndaj një certifikatë e gabuar nuk do kapej. Nëse kjo është certifikata e\n' +
      `  vërtetë e pronarit, shënoje një herë dhe bëje commit:\n  echo ${author.sha256} > ${AUTHOR_FILE}`,
  );
}
