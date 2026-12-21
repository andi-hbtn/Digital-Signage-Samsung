import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const TV = '192.168.1.50:26101';

/**
 * `npm run install:tv` si proces, me `sdb` dhe `tizen` të rremë. I remi `sdb` përsërit atë që bën i vërteti
 * (4.2.25): `connect` mbaron me status 0 edhe kur nuk u lidh, dhe gjendja lexohet vetëm te `devices`.
 */
describe('instalimi në TV (SAM-021)', () => {
  let dir;
  const calls = () => readFileSync(join(dir, 'thirrjet'), 'utf8').trim().split('\n');

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sam021-instalimi-'));
    mkdirSync(join(dir, 'build/wgt-tv'), { recursive: true });
    writeFileSync(join(dir, 'build/wgt-tv/ABSignage.wgt'), 'PK');
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    const tool = (name, body) => {
      writeFileSync(join(dir, name), `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(join(dir, 'thirrjet'))}, '${name} ' + args.join(' ') + '\\n');
${body}`);
      chmodSync(join(dir, name), 0o755);
    };
    tool('sdb', `if (args[0] === 'connect') console.log(process.env.LIDHJA);
if (args[0] === 'devices') console.log('List of devices attached \\n' + (process.env.PAJISJET ?? ''));`);
    tool('tizen', "process.exit(args[0] === (process.env.DESHTON ?? '') ? 255 : 0);");
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  beforeEach(() => writeFileSync(join(dir, 'thirrjet'), ''));

  const install = (env, target = '192.168.1.50') => {
    const result = spawnSync(process.execPath, [join(root, 'tools/install.mjs'), '--target', target], {
      cwd: dir, encoding: 'utf8', env: { ...process.env, SDB: join(dir, 'sdb'), TIZEN_CLI: join(dir, 'tizen'), ...env },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  };

  it('një TV e lidhur: instalohet dhe niset, me portën e parazgjedhur', () => {
    const { status, output } = install({ LIDHJA: `connected to ${TV}`, PAJISJET: `${TV}     \tdevice    \tQE55Q60D` });
    expect(status).toBe(0);
    expect(output).toContain('u instalua dhe u nis');
    expect(calls()).toEqual([
      `sdb connect ${TV}`,
      'sdb devices',
      `tizen install -s ${TV} -n ABSignage.wgt -- build/wgt-tv`,
      `tizen run -s ${TV} -p ABSignage1.Player`,
    ]);
  });

  it('`sdb connect` dështon me status 0: instalimi ndalet aty dhe thotë çfarë të kontrollohet', () => {
    const { status, output } = install({ LIDHJA: `error: failed to connect to remote target '${TV}'` });
    expect(status).toBe(1);
    expect(output).toContain('TV-ja nuk u lidh');
    expect(output).toContain('Developer Mode');
    expect(output).toMatch(/IP-ja e këtij kompjuteri: \d+\.\d+\.\d+\.\d+|nuk ka asnjë IP/);
    expect(calls().filter((line) => line.startsWith('tizen'))).toEqual([]);
  });

  it.each(['offline', 'unauthorized', 'locked'])('një TV në gjendjen «%s» nuk quhet e lidhur', (state) => {
    const { status, output } = install({ LIDHJA: `connected to ${TV}`, PAJISJET: `${TV}\t${state}\tQE55Q60D` });
    expect(status).toBe(1);
    expect(output).toContain(`«${state}»`);
    expect(calls().filter((line) => line.startsWith('tizen'))).toEqual([]);
  });

  it('një TV tjetër e lidhur nuk e zë vendin e asaj që u kërkua', () => {
    const { status } = install({ LIDHJA: '', PAJISJET: '192.168.1.5:26101\tdevice\tQE43' });
    expect(status).toBe(1);
  });

  it('kur TV-ja e refuzon paketën, app-i nuk niset dhe tregohet tabela e gabimeve', () => {
    const { status, output } = install({ LIDHJA: '', PAJISJET: `${TV}\tdevice\tQE55Q60D`, DESHTON: 'install' });
    expect(status).toBe(255);
    expect(output).toContain('runbook-certifikata-developer-mode.md');
    expect(calls().at(-1)).toContain('tizen install');
  });
});
