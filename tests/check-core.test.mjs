import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkCore } from '../tools/check-core.mjs';

/**
 * Porta e pin-it mbi një depo git të vërtetë, të përkohshme — jo mbi `../Digital-Signage-LG`,
 * që testi të mos varet nga gjendja e saj dhe të provojë secilin rast të refuzimit.
 */
describe('check:core', () => {
  let dir;
  let pin;
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
  const lock = () => ({ lgCommit: pin, paths: ['src/core'] });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'lg-pin-'));
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'prove@example.com');
    git('config', 'user.name', 'prove');
    mkdirSync(join(dir, 'src/core'), { recursive: true });
    writeFileSync(join(dir, 'src/core/a.ts'), 'export const a = 1;\n');
    writeFileSync(join(dir, 'README.md'), 'x\n');
    git('add', '.');
    git('commit', '-q', '-m', 'bërthama');
    pin = git('rev-parse', 'HEAD');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('kalon kur bërthama është ajo e pin-it', () => {
    expect(checkCore({ lgDir: dir, lock: lock() })).toEqual([]);
  });

  it('kalon kur LG ka ecur, por jo te shtigjet e përbashkëta', () => {
    writeFileSync(join(dir, 'README.md'), 'y\n');
    git('commit', '-qam', 'vetëm dokumente');
    expect(checkCore({ lgDir: dir, lock: lock() })).toEqual([]);
  });

  it('refuzon një ndryshim të commit-uar te bërthama', () => {
    writeFileSync(join(dir, 'src/core/a.ts'), 'export const a = 2;\n');
    git('commit', '-qam', 'bërthama ndryshon');
    const problems = checkCore({ lgDir: dir, lock: lock() });
    expect(problems.join('\n')).toContain('src/core/a.ts');
  });

  it('refuzon një ndryshim të pa-commit-uar te bërthama', () => {
    writeFileSync(join(dir, 'src/core/a.ts'), 'export const a = 3;\n');
    expect(checkCore({ lgDir: dir, lock: lock() }).join('\n')).toContain('src/core/a.ts');
  });

  it('refuzon një skedar të ri të pa-gjurmuar te bërthama', () => {
    writeFileSync(join(dir, 'src/core/b.ts'), 'export const b = 1;\n');
    expect(checkCore({ lgDir: dir, lock: lock() }).join('\n')).toContain('src/core/b.ts');
  });

  it('refuzon një HEAD që nuk e përmban pin-in', () => {
    git('checkout', '-q', '--orphan', 'tjeter');
    git('commit', '-q', '-m', 'histori tjetër');
    expect(checkCore({ lgDir: dir, lock: lock() }).join('\n')).toContain('nuk e përmban');
  });

  it('refuzon një pin të shkurtuar ose që mungon', () => {
    expect(checkCore({ lgDir: dir, lock: { lgCommit: pin.slice(0, 7), paths: ['src/core'] } }).join('\n')).toContain('SHA i plotë');
    expect(checkCore({ lgDir: dir, lock: { lgCommit: 'f'.repeat(40), paths: ['src/core'] } }).join('\n')).toContain('nuk ekziston');
  });

  it('refuzon një dosje që nuk është depo', () => {
    const empty = mkdtempSync(join(tmpdir(), 'jo-depo-'));
    try {
      expect(checkCore({ lgDir: empty, lock: lock() }).join('\n')).toContain('nuk është depo git');
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
