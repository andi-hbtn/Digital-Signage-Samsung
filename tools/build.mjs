#!/usr/bin/env node
// Ndërtimi i një track-u. Env-i vendoset nga Node, që komanda të punojë edhe në Windows. Vite-ja niset
// me Node-in që ekzekuton këtë skript, jo me `npx`: në Windows `spawnSync('npx')` dështon pa asnjë
// rresht (LG-027 te depoja e LG-së).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const track = process.argv[2];
if (track !== 'signage' && track !== 'tv') {
  console.error('Përdorimi: node tools/build.mjs <signage|tv>');
  process.exit(2);
}

const require = createRequire(import.meta.url);
const manifestPath = require.resolve('vite/package.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const viteBin = join(dirname(manifestPath), typeof manifest.bin === 'string' ? manifest.bin : manifest.bin.vite);

const result = spawnSync(process.execPath, [viteBin, 'build'], {
  stdio: 'inherit',
  env: { ...process.env, TRACK: track },
});
process.exit(result.status ?? 1);
