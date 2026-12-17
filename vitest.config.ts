import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@lg': fileURLToPath(new URL('../Digital-Signage-LG/src', import.meta.url)) },
  },
  test: {
    // Adapteri provohet në Node me një `tizen`/`webapis` të rremë. Bërthama provohet te LG-ja.
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.mjs'],
    reporters: ['default'],
  },
});
