/**
 * Ku janë `tizen` dhe `sdb`. Rendi: variabla e mjedisit, instalimi i SAM-001 (`~/tizen-studio`), `PATH`.
 *
 * Nuk niset me shell: shtigjet me hapësira dhe Windows-i (LG-027) e bëjnë `shell: true` kurth.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const isWindows = process.platform === 'win32';

function locate(envName, candidates, bare) {
  const fromEnv = process.env[envName];
  if (fromEnv) return fromEnv;
  const found = candidates.find((path) => existsSync(path));
  return found ?? bare;
}

export function tizenCli() {
  const root = process.env.TIZEN_STUDIO ?? join(homedir(), 'tizen-studio');
  return locate('TIZEN_CLI', [join(root, 'tools', 'ide', 'bin', isWindows ? 'tizen.bat' : 'tizen')], 'tizen');
}

export function sdbCli() {
  const root = process.env.TIZEN_STUDIO ?? join(homedir(), 'tizen-studio');
  return locate('SDB', [join(root, 'tools', isWindows ? 'sdb.exe' : 'sdb')], 'sdb');
}

/** Ekzekuton dhe e kthen rezultatin; `ENOENT` bëhet mesazh që thotë çfarë mungon dhe ku ta marrësh. */
export function run(command, args, options = {}) {
  console.log(`$ ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error && result.error.code === 'ENOENT') {
    console.error(
      `\n«${command}» nuk u gjet. Instalo Tizen CLI-në (SAM-001, docs/runbook-certifikata-developer-mode.md) ` +
        'ose vendos TIZEN_STUDIO / TIZEN_CLI / SDB.',
    );
    return 127;
  }
  return result.status ?? 1;
}

/**
 * Gjendja e një TV-je sipas `sdb devices`: `device` kur është gati, `offline`, `unauthorized` ose `locked` kur jo, dhe
 * `null` kur nuk është fare në listë.
 */
export function deviceState(target) {
  const { stdout } = spawnSync(sdbCli(), ['devices'], { encoding: 'utf8' });
  const rows = String(stdout ?? '').split('\n').map((line) => line.trim().split(/\s+/));
  return rows.find(([serial]) => serial === target)?.[1] ?? null;
}
