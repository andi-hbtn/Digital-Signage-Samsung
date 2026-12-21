import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
// @ts-expect-error — mjet i LG-së në .mjs, pa tipe; i njëjti modul që përdor porta e përbashkët.
import { FLOOR_PRELUDE } from '../Digital-Signage-LG/tools/forbidden-apis.mjs';

/**
 * Dy build-e nga një burim — `TRACK=signage` (panel komercial) dhe `TRACK=tv` (Smart TV).
 * Pa `TRACK`, track-u është `web`: `npm run dev` hap adapterin në kujtesë të LG-së.
 *
 * Bërthama, UI-ja dhe rrjedha e player-it vijnë nga `../Digital-Signage-LG/src` përmes aliasit
 * `@lg` (ADR-018). Asnjë skedar nuk kopjohet; `check:core` provon që ajo dosje është commit-i i
 * provuar (`core.lock`).
 */
const LG_SRC = fileURLToPath(new URL('../Digital-Signage-LG/src', import.meta.url));
/** Asetet që UI-ja e përbashkët kërkon me emër: vula e markës. Pa to, në ekran del ikona e imazhit të prishur. */
const LG_PUBLIC = fileURLToPath(new URL('../Digital-Signage-LG/public', import.meta.url));

const packageVersion = (
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
).version;

const track =
  process.env.TRACK === 'tv' ? 'tv' : process.env.TRACK === 'signage' ? 'signage' : 'web';

/**
 * Tag-u klasik me `defer`, si te LG-ja, dhe për të njëjtën arsye: Vite-ja lëshon
 * `type="module" crossorigin`, dhe app-i ngarkohet nga paketa `.wgt`, jo nga një server.
 * `check:syntax` e verifikon rezultatin me portën e LG-së (`checkEntryHtml`), jo këtë kod.
 */
function classicScriptTag(): Plugin {
  return {
    name: 'absignage-classic-script-tag',
    enforce: 'post',
    transformIndexHtml(html: string): string {
      return html.replace(/<script\b[^>]*>/g, (tag) => {
        if (!/\ssrc=/.test(tag)) return tag;
        let next = tag.replace(/\s+type="module"/g, '').replace(/\s+crossorigin(?:="[^"]*")?/g, '');
        if (!/\s(?:defer|async)\b/.test(next)) next = next.replace(/\s*>$/, ' defer>');
        return next;
      });
    },
  };
}

/**
 * `config.xml` i paketës, me versionin nga `package.json` — një burim i vetëm, dhe ikona që ai përmend. Një `.wgt` që
 * thotë një version dhe raporton një tjetër është cikli i `426`-ës që LG-ja e pa (vite.config.ts
 * atje). Vetëm për build-et e pajisjes; `npm run dev` nuk e do.
 */
function tizenConfigXml(): Plugin {
  return {
    name: 'absignage-tizen-config-xml',
    apply: 'build',
    generateBundle(): void {
      if (track === 'web') return;
      const template = readFileSync(new URL('./config/config.xml', import.meta.url), 'utf8');
      this.emitFile({
        type: 'asset',
        fileName: 'config.xml',
        source: template.replace(/\{\{VERSION\}\}/g, process.env.APP_VERSION ?? packageVersion),
      });
      this.emitFile({ type: 'asset', fileName: 'icon.png', source: readFileSync(new URL('./config/icon.png', import.meta.url)) });
    },
  };
}

/** Rreshti i parë i bundle-it, si te LG-ja: një funksion që e kërkon esbuild dhe mungon te Chromium 53 (LG-048). */
function floorPrelude(): Plugin {
  return {
    name: 'absignage-floor-prelude',
    apply: 'build',
    generateBundle(_options, bundle): void {
      for (const name of Object.keys(bundle)) {
        const file = bundle[name];
        if (file?.type === 'chunk') file.code = FLOOR_PRELUDE + file.code;
      }
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: LG_PUBLIC,
  plugins: [classicScriptTag(), tizenConfigXml(), floorPrelude()],
  resolve: { alias: { '@lg': LG_SRC } },
  define: {
    __TRACK__: JSON.stringify(track),
    __API_BASE_URL__: JSON.stringify(process.env.API_BASE_URL ?? 'http://localhost:3000/api/v1/'),
    __APP_VERSION__: JSON.stringify(process.env.APP_VERSION ?? packageVersion),
  },
  // 5173 i panelit, 5174 i player-it LG, 5175 ky. `strictPort`: arsyeja është te LG-ja (CORS).
  server: { port: 5175, strictPort: true, fs: { allow: ['.', LG_SRC] } },
  build: {
    target: 'chrome53',
    outDir: `dist-${track}`,
    emptyOutDir: true,
    modulePreload: false,
    cssCodeSplit: false,
    rollupOptions: { output: { format: 'iife', entryFileNames: 'player.js', assetFileNames: '[name][extname]' } },
  },
});
