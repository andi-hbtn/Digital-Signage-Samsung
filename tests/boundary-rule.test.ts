import { existsSync } from 'node:fs';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/**
 * Prova që kufiri i ADR-018 **dështon** kur shkelet — përndryshe `no-restricted-imports` është dekor.
 *
 * Shtigjet mbarojnë me `.probe.ts`: nuk ekzistojnë në disk, ndaj blloku type-aware i
 * `eslint.config.js` i kapërcen (si te LG-ja), dhe gjetja që testi pret nuk fshihet nga një gabim
 * `projectService`.
 */
const lintAs = async (filePath: string, code: string) => {
  const eslint = new ESLint({});
  const [result] = await eslint.lintText(code, { filePath, warnIgnored: false });
  return (result?.messages ?? []).filter((message) => message.ruleId === 'no-restricted-imports');
};

describe('kufiri Samsung ↔ LG', () => {
  it('bllokon adapterin SCAP të LG-së', async () => {
    const blocked = await lintAs(
      'src/platform/tizen/boundary.probe.ts',
      "import { createSignagePlatform } from '@lg/platform/signage/index.js';\nexport const x = createSignagePlatform;\n",
    );
    expect(blocked).toHaveLength(1);
    expect(blocked[0]?.message).toMatch(/Adapterat webOS/);
  });

  it('bllokon adapterin webOS TV të LG-së', async () => {
    const blocked = await lintAs(
      'src/main.probe.ts',
      "import { createTvPlatform } from '@lg/platform/tv/index.js';\nexport const x = createTvPlatform;\n",
    );
    expect(blocked).toHaveLength(1);
  });

  it('bllokon një shteg relativ drejt LG-së, që anashkalon aliasin', async () => {
    const blocked = await lintAs(
      'src/platform/tizen/boundary.probe.ts',
      "import { createScheduler } from '../../../../Digital-Signage-LG/src/core/index.js';\nexport const x = createScheduler;\n",
    );
    expect(blocked).toHaveLength(1);
    expect(blocked[0]?.message).toMatch(/aliasin @lg/);
  });

  it('lejon ndërfaqen, transportin dhe rrjedhën e përbashkët', async () => {
    const blocked = await lintAs(
      'src/platform/tizen/boundary.probe.ts',
      [
        "import type { Platform } from '@lg/platform/types.js';",
        "import { createXhrTransport } from '@lg/platform/http/xhr.js';",
        "import { startPlayer } from '@lg/app/run-player.js';",
        'export type P = Platform;',
        'export const x = [createXhrTransport, startPlayer];',
        '',
      ].join('\n'),
    );
    expect(blocked).toEqual([]);
  });

  it('asnjë kopje e bërthamës, UI-së ose rrjedhës nuk jeton këtu', () => {
    for (const copy of ['src/core', 'src/ui', 'src/app', 'src/platform/types.ts', 'src/platform/http', 'src/platform/web']) {
      expect(existsSync(copy), copy).toBe(false);
    }
  });
});
