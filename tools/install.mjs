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
import { lanAddresses } from './lan.mjs';
import { MEASURE_APPS, wgtDir } from './measure-apps.mjs';
import { deviceState, run, sdbCli, tizenCli } from './tizen-cli.mjs';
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

const step = (command, args) => {
  const status = run(command, args);
  if (status === 0) return;
  console.error(`\nHapi dështoi (${status}). Shih tabelën e gabimeve te docs/runbook-certifikata-developer-mode.md.`);
  process.exit(status);
};

step(sdbCli(), ['connect', target]);
// `sdb connect` mbaron me status 0 edhe kur nuk u lidh. Pa këtë kontroll, hapi tjetër do ankohej për «no connected
// target», që nuk thotë se çfarë duhet kontrolluar.
const state = deviceState(target);
if (state !== 'device') {
  // Me disa rrjete (Docker, VPN) tregohet vetëm adresa që TV-ja e sheh.
  const network = target.slice(0, target.lastIndexOf('.') + 1);
  const all = lanAddresses();
  const near = all.filter((address) => address.startsWith(network));
  const addresses = near.length > 0 ? near : all;
  console.error(
    [
      `\n✗ TV-ja nuk u lidh${state === null ? '' : `: gjendja është «${state}»`}. Kontrollo me radhë:`,
      `  1. TV-ja është e ndezur, në të njëjtin rrjet me këtë kompjuter, dhe ${target.replace(/:\d+$/, '')} është adresa e saj.`,
      '  2. Developer Mode është «On», dhe TV-ja u rindez pasi u ndez ai.',
      `  3. Te Developer Mode është shkruar IP-ja e këtij kompjuteri: ${addresses.join(' ose ') || 'nuk ka asnjë IP, pra nuk është në rrjet'}.`,
      '  Hapat: docs/runbook-certifikata-developer-mode.md, pika 2.',
    ].join('\n'),
  );
  process.exit(1);
}
step(tizenCli(), ['install', '-s', target, '-n', pkg.file, '--', pkg.dir]);
step(tizenCli(), ['run', '-s', target, '-p', pkg.id]);
console.log(`\n✓ ${pkg.id} u instalua dhe u nis në ${target}.`);
