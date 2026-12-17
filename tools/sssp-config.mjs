#!/usr/bin/env node
/**
 * `sssp_config.xml` për një `.wgt` të prodhuar, kurrë me dorë (SAM-012).
 *
 * `<size>` lexohet nga skedari, `<ver>` nga `package.json` (`versionCode`), `<widgetname>` nga emri i
 * skedarit. Pastaj skedari i shkruar lexohet prapë dhe krahasohet me `.wgt`-në: paneli nuk jep mesazh
 * kur `<size>` gabon, thjesht nuk instalon.
 *
 * Përdorimi: `npm run sssp-config [-- build/wgt-signage/ABSignage.wgt]`
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { WIDGET_NAME, checkSsspConfig, readZip, ssspConfigXml, versionCode } from './wgt-checks.mjs';

const wgt = process.argv[2] ?? join('build', 'wgt-signage', `${WIDGET_NAME}.wgt`);
if (!existsSync(wgt)) {
  console.error(`${wgt} nuk ekziston. Paketo së pari: npm run package:signage`);
  process.exit(2);
}
const name = basename(wgt, '.wgt');
const version = process.env.APP_VERSION ?? JSON.parse(readFileSync('package.json', 'utf8')).version;

/*
 * Versioni brenda paketës duhet të jetë ai që `<ver>` pretendon. Përndryshe paneli shkarkon «N+1» dhe
 * instalon N — dhe e bën sa herë kontrollon.
 */
const zip = readZip(readFileSync(wgt));
const inside = zip.ok ? /<widget\b[^>]*\sversion="([^"]*)"/.exec(zip.entries.get('config.xml')?.toString('utf8') ?? '')?.[1] : null;
if (inside !== version) {
  console.error(`${wgt} mban versionin ${inside ?? '(i palexueshëm)'}, package.json ${version}. Ripaketo.`);
  process.exit(1);
}

const ver = versionCode(version);
const size = statSync(wgt).size;
const target = join(dirname(wgt), 'sssp_config.xml');
writeFileSync(target, ssspConfigXml({ ver, size, widgetname: name }));

const problems = checkSsspConfig(readFileSync(target, 'utf8'), { wgtSize: statSync(wgt).size, wgtName: name, expectedVer: ver });
if (problems.length > 0) {
  for (const problem of problems) console.error(`✗ ${target}: ${problem}`);
  process.exit(1);
}
const sha256 = createHash('sha256').update(readFileSync(wgt)).digest('hex');
console.log(`✓ ${target}\n  <ver>${ver}</ver> (${version}) · <size>${size}</size> · ${name}.wgt · sha256 ${sha256}`);
