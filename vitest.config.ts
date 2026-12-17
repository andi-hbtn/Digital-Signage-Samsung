import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@lg': fileURLToPath(new URL('../Digital-Signage-LG/src', import.meta.url)),
      // Suita e konformitetit e LG-së, e njëjta për çdo adapter (pin-uar te `core.lock`).
      '@lg-tests': fileURLToPath(new URL('../Digital-Signage-LG/tests', import.meta.url)),
    },
    // Suita importon `vitest` nga dosja e LG-së; pa `dedupe` do kishte dy kopje të runner-it, dhe
    // `describe` i së dytës nuk regjistrohet te kjo ekzekutim.
    dedupe: ['vitest'],
  },
  test: {
    // Adapteri provohet në Node me një `tizen`/`webapis` të rremë. Bërthama provohet te LG-ja.
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.mjs'],
    reporters: ['default'],
  },
});
