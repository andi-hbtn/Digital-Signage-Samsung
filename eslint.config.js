import tseslint from 'typescript-eslint';

/**
 * Kufiri i këtij repo-ja — ADR-018.
 *
 * Bërthama, UI-ja dhe rrjedha e player-it lexohen nga `../Digital-Signage-LG/src` me aliasin `@lg`.
 * Dy gjëra nuk lejohen, dhe `tests/boundary-rule.test.ts` provon që secila **dështon**:
 *
 * 1. Adapterat webOS të LG-së (`@lg/platform/signage`, `@lg/platform/tv`). Kodi i tyre thërret SCAP
 *    dhe `webOS.*`; në një TV Samsung do ishte ekran i zi.
 * 2. Shtigje relative drejt `Digital-Signage-LG`. Ato anashkalojnë aliasin, pra edhe `core.lock`-un
 *    dhe këtë rregull. Gjithçka nga LG-ja kalon nga `@lg/…`, që të shihet me një `grep`.
 */
const lgBoundary = {
  patterns: [
    {
      group: ['@lg/platform/signage', '@lg/platform/signage/**', '@lg/platform/tv', '@lg/platform/tv/**'],
      message: 'Adapterat webOS të LG-së nuk hyjnë këtu. Përdor @lg/platform/types.js dhe src/platform/tizen.',
    },
    {
      group: ['**/Digital-Signage-LG/**', '**/Digital-Signage-LG'],
      message: 'Kodi i LG-së lexohet vetëm me aliasin @lg/… (ADR-018), që core.lock-u dhe ky rregull ta shohin.',
    },
  ],
};

export default tseslint.config(
  { ignores: ['dist-*/**', 'build/**', 'node_modules/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', lgBoundary] },
  },
  /**
   * Rregullat që duan tipat, të njëjtat si te LG-ja dhe për të njëjtën arsye (shih eslint.config.js
   * atje): një premtim i lëshuar pa `.catch` vret lakun në heshtje, dhe në TV askush nuk lexon konsolën.
   * `*.probe.ts` nuk ekziston në disk — testi i kufirit e linton si tekst.
   */
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    ignores: ['**/*.probe.ts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false }],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
    },
  },
  {
    files: ['tools/**/*.mjs', 'tests/**/*.mjs'],
    rules: { 'no-console': 'off' },
  },
  /**
   * App-i matës i SAM-002 ngarkohet pa build në motorin e TV-së, ndaj ES5 dhe `var` janë forma e
   * duhur atje. Përjashtimi vlen vetëm për këtë dosje. `caughtErrors: 'none'`: ES5 e kërkon emrin te
   * `catch (e)` — `catch {}` pa të hyn në ES2019 dhe motori i vjetër do e refuzonte gjithë skriptin.
   */
  {
    files: ['measure/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { window: 'readonly', document: 'readonly', navigator: 'readonly', tizen: 'readonly', webapis: 'readonly' },
    },
    rules: {
      'no-var': 'off',
      'no-undef': 'off',
      'no-console': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { caughtErrors: 'none' }],
    },
  },
);
