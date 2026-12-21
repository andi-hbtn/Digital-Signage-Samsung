#!/usr/bin/env node
/**
 * Porta mbi **build-in**: motori (me kontrollet e LG-së), `config.xml` dhe skedarët që player-i kërkon
 * (me tonat).
 *
 * Dyshemeja e motorit që kontrollohet është **Chromium 53**, e LG-së, ndonëse dyshemeja e Samsung-ut
 * është M63 (Tizen 5.0). Arsyeja: bërthama është e njëjta dhe e mban tashmë kufirin më të ulët te LG-ja;
 * adapteri Tizen që i shtohet këtu nuk ka pse ta ulë. Një kufi, një vend (`floor-checks.mjs` i LG-së).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { loadLgFloor } from './lg-floor.mjs';
import { checkBundledAssets, checkConfigXml } from './wgt-checks.mjs';

const { checkEntryHtml, checkJsAtFloor } = await loadLgFloor();
const expected = process.env.APP_VERSION ?? JSON.parse(readFileSync('package.json', 'utf8')).version;

const dirs = ['dist-signage', 'dist-tv'].filter((dir) => existsSync(dir));
if (dirs.length === 0) {
  console.error('Asnjë dist-* nuk ekziston. Ndërto së pari: npm run build:signage && npm run build:tv');
  process.exit(2);
}

let failures = 0;
for (const dir of dirs) {
  const entry = join(dir, 'index.html');
  if (existsSync(entry)) failures += checkEntryHtml(readFileSync(entry, 'utf8'), entry);
  else {
    console.error(`✗ ${entry}: mungon — build-i nuk prodhoi pikën e hyrjes`);
    failures += 1;
  }

  const config = join(dir, 'config.xml');
  if (existsSync(config)) {
    const problems = checkConfigXml(readFileSync(config, 'utf8'), { expectedVersion: expected });
    for (const problem of problems) console.error(`✗ ${config}: ${problem}`);
    if (problems.length === 0) console.log(`✓ ${config} — ${expected}, paketa dhe dyshemeja`);
    failures += problems.length;
  } else {
    console.error(`✗ ${config}: mungon — pa të nuk ka paketë Tizen`);
    failures += 1;
  }

  const scripts = readdirSync(dir).filter((name) => name.endsWith('.js'));
  if (scripts.length === 0) {
    console.error(`✗ ${dir}: asnjë .js — build-i nuk prodhoi bundle`);
    failures += 1;
  }
  for (const name of scripts) failures += checkJsAtFloor(readFileSync(join(dir, name), 'utf8'), join(dir, name));

  const names = readdirSync(dir, { recursive: true }).map((name) => name.split(sep).join('/'));
  const texts = names.filter((name) => /\.(html|js)$|^config\.xml$/.test(name)).map((name) => [name, readFileSync(join(dir, name), 'utf8')]);
  const missing = checkBundledAssets(names, Object.fromEntries(texts));
  for (const problem of missing) console.error(`✗ ${dir}: ${problem}`);
  if (missing.length === 0) console.log(`✓ ${dir} — çdo skedar që player-i kërkon është në paketë`);
  failures += missing.length;
}

if (failures > 0) {
  console.error(`\n${failures} gjetje. Paketa do dështonte në TV — sintaksë, API, config.xml ose skedar që mungon.`);
  process.exit(1);
}
console.log('\nPorta e build-it (Chromium 53, config.xml, skedarët): kaluar.');
