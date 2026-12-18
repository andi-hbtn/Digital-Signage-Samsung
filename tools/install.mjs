#!/usr/bin/env node
/**
 * Instalimi në një TV Samsung me Developer Mode: `sdb connect`, `tizen install`, `tizen run`.
 *
 * Vetëm për TV-në (SAM-007). Paneli instalohet si Custom App nga `sssp_config.xml` (SAM-012), dhe
 * `sdb` aty raportohet i çaktivizuar.
 *
 * Përdorimi:
 * - player-i: `npm run install:tv -- --target <ip>[:26101] [--track signage]`
 * - app-et e matjes: `npm run install:measure -- <hello|sam002> --target <ip>[:26101]`
 *
 * TV-ja pranon lidhje `sdb` vetëm nga IP-ja e futur te Developer Mode (runbook-u, hapi 2), dhe vetëm
 * me certifikatë që mban DUID-in e saj.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { MEASURE_APPS, wgtDir } from './measure-apps.mjs';
import { run, sdbCli, tizenCli } from './tizen-cli.mjs';
import { APPLICATION_ID, WIDGET_NAME } from './wgt-checks.mjs';

const arg = (name) => {
  const index = process.argv.indexOf(name);
  return index > -1 ? process.argv[index + 1] : undefined;
};
const track = arg('--track') ?? 'tv';
/**
 * Vendos **prania** e `--app`, jo vlera: `npm run install:measure` pa emër duhet të dalë me gabim, jo të
 * instalojë player-in në vend të matësit.
 */
const wantsApp = process.argv.includes('--app');
const appName = arg('--app');
const app = wantsApp && appName !== undefined && Object.hasOwn(MEASURE_APPS, appName) ? MEASURE_APPS[appName] : undefined;
if (wantsApp && !app) {
  console.error(`Përdorimi: npm run install:measure -- <${Object.keys(MEASURE_APPS).join('|')}> --target <ip>[:26101]`);
  process.exit(2);
}
const rawTarget = arg('--target') ?? process.env.TIZEN_TARGET;
if (!rawTarget) {
  console.error(`Përdorimi: npm run ${app ? `install:measure -- ${appName}` : 'install:tv --'} --target <ip>[:26101]`);
  process.exit(2);
}
const target = rawTarget.includes(':') ? rawTarget : `${rawTarget}:26101`;

/** Player-i ose një app matjeje: të njëjtat tre hapa, paketë tjetër. */
const pkg = app
  ? { dir: wgtDir(appName), file: `${app.widget}.wgt`, id: app.applicationId, build: `npm run package:measure -- ${appName}` }
  : { dir: join('build', `wgt-${track}`), file: `${WIDGET_NAME}.wgt`, id: APPLICATION_ID, build: `npm run package:${track}` };
if (!existsSync(join(pkg.dir, pkg.file))) {
  console.error(`${join(pkg.dir, pkg.file)} nuk ekziston. Paketo së pari: ${pkg.build}`);
  process.exit(2);
}

const steps = [
  [sdbCli(), ['connect', target]],
  [tizenCli(), ['install', '-s', target, '-n', pkg.file, '--', pkg.dir]],
  [tizenCli(), ['run', '-s', target, '-p', pkg.id]],
];
for (const [command, args] of steps) {
  const status = run(command, args);
  if (status !== 0) {
    console.error(`\nHapi dështoi (${status}). Shih tabelën e gabimeve te docs/runbook-certifikata-developer-mode.md.`);
    process.exit(status);
  }
}
console.log(`\n✓ ${pkg.id} u instalua dhe u nis në ${target}.`);
