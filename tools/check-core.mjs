#!/usr/bin/env node
/**
 * Porta e pin-it — ADR-018, vendimi 2.
 *
 * Bërthama, UI-ja dhe rrjedha e player-it lexohen nga dosja fqinje `../Digital-Signage-LG`,
 * jo nga një kopje. Kjo e bën çdo rregullim të LG-së të vlejë edhe këtu — por e bën këtë
 * build-in të varur nga ajo që ndodh të jetë në atë dosje. `core.lock` mban commit-in mbi të
 * cilin kjo depo u provua; kjo portë refuzon çdo gjendje tjetër:
 *
 * 1. dosja fqinje mungon, ose nuk është depo git;
 * 2. commit-i i fiksuar nuk ekziston atje (LG nuk është tërhequr);
 * 3. HEAD-i i LG-së nuk e përmban commit-in (një degë tjetër, më e vjetër);
 * 4. një shteg i përbashkët ndryshon nga commit-i — i commit-uar, i pa-commit-uar, ose skedar
 *    i ri i pa-gjurmuar.
 *
 * Rasti 4 është ai që ka rëndësi: një ndryshim te bërthama që LG e provoi, por Samsung-u jo.
 * Zgjidhja nuk është anashkalimi i portës — është `npm run gate` këtu mbi commit-in e ri, pastaj
 * rritja e `lgCommit`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function git(dir, args) {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function gitOk(dir, args) {
  try {
    git(dir, args);
    return true;
  } catch {
    return false;
  }
}

/** Kthen listën e problemeve; bosh = porta kalon. */
export function checkCore({ lgDir, lock }) {
  const problems = [];
  if (!existsSync(lgDir) || !gitOk(lgDir, ['rev-parse', '--git-dir'])) {
    problems.push(`dosja e LG-së mungon ose nuk është depo git: ${lgDir}`);
    return problems;
  }
  const pin = lock.lgCommit;
  if (!/^[0-9a-f]{40}$/.test(pin ?? '')) {
    problems.push(`core.lock: lgCommit duhet të jetë SHA i plotë (40 shenja), jo «${String(pin)}»`);
    return problems;
  }
  if (!gitOk(lgDir, ['cat-file', '-e', `${pin}^{commit}`])) {
    problems.push(`commit-i ${pin.slice(0, 10)} nuk ekziston te LG — bëj git fetch atje`);
    return problems;
  }
  if (!gitOk(lgDir, ['merge-base', '--is-ancestor', pin, 'HEAD'])) {
    const head = git(lgDir, ['rev-parse', '--short', 'HEAD']).trim();
    problems.push(`HEAD-i i LG-së (${head}) nuk e përmban ${pin.slice(0, 10)} — dega e LG-së është më e vjetër se pin-i`);
    return problems;
  }
  const paths = lock.paths ?? [];
  if (paths.length === 0) problems.push('core.lock: lista e shtigjeve është bosh');
  const changed = git(lgDir, ['diff', '--name-only', pin, '--', ...paths]).trim();
  if (changed) {
    problems.push(`ndryshuar nga ${pin.slice(0, 10)} (të pa-provuara këtu):\n  ${changed.split('\n').join('\n  ')}`);
  }
  const untracked = git(lgDir, ['ls-files', '--others', '--exclude-standard', '--', ...paths]).trim();
  if (untracked) {
    problems.push(`skedarë të rinj, të pa-gjurmuar, te shtigjet e përbashkëta:\n  ${untracked.split('\n').join('\n  ')}`);
  }
  return problems;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const lgDir = resolve(process.env.LG_DIR ?? '../Digital-Signage-LG');
  const lock = JSON.parse(readFileSync('core.lock', 'utf8'));
  const problems = checkCore({ lgDir, lock });
  if (problems.length > 0) {
    for (const p of problems) console.error(`✗ ${p}`);
    console.error('\nPorta e pin-it dështoi. Provo bërthamën e re këtu (npm run gate), pastaj rrit lgCommit te core.lock.');
    process.exit(1);
  }
  console.log(`✓ bërthama e LG-së përputhet me pin-in ${lock.lgCommit.slice(0, 10)} (${lock.paths.length} shtigje)`);
}
