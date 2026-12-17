#!/usr/bin/env node
/**
 * Instalimi në një TV Samsung me Developer Mode: `sdb connect`, `tizen install`, `tizen run`.
 *
 * Vetëm për TV-në (SAM-007). Paneli instalohet si Custom App nga `sssp_config.xml` (SAM-012), dhe
 * `sdb` aty raportohet i çaktivizuar.
 *
 * Përdorimi: `npm run install:tv -- --target <ip>[:26101] [--track signage]`
 *
 * TV-ja pranon lidhje `sdb` vetëm nga IP-ja e futur te Developer Mode (runbook-u, hapi 2), dhe vetëm
 * me certifikatë që mban DUID-in e saj.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { run, sdbCli, tizenCli } from './tizen-cli.mjs';
import { APPLICATION_ID, WIDGET_NAME } from './wgt-checks.mjs';

const arg = (name) => {
  const index = process.argv.indexOf(name);
  return index > -1 ? process.argv[index + 1] : undefined;
};
const track = arg('--track') ?? 'tv';
const rawTarget = arg('--target') ?? process.env.TIZEN_TARGET;
if (!rawTarget) {
  console.error('Përdorimi: npm run install:tv -- --target <ip>[:26101]');
  process.exit(2);
}
const target = rawTarget.includes(':') ? rawTarget : `${rawTarget}:26101`;

const wgt = join('build', `wgt-${track}`, `${WIDGET_NAME}.wgt`);
if (!existsSync(wgt)) {
  console.error(`${wgt} nuk ekziston. Paketo së pari: npm run package:${track}`);
  process.exit(2);
}

const steps = [
  [sdbCli(), ['connect', target]],
  [tizenCli(), ['install', '-s', target, '-n', `${WIDGET_NAME}.wgt`, '--', join('build', `wgt-${track}`)]],
  [tizenCli(), ['run', '-s', target, '-p', APPLICATION_ID]],
];
for (const [command, args] of steps) {
  const status = run(command, args);
  if (status !== 0) {
    console.error(`\nHapi dështoi (${status}). Shih tabelën e gabimeve te docs/runbook-certifikata-developer-mode.md.`);
    process.exit(status);
  }
}
console.log(`\n✓ ${APPLICATION_ID} u instalua dhe u nis në ${target}.`);
