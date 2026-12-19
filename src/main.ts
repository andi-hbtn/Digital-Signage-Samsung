import { startPlayer } from '@lg/app/run-player.js';
import { createWebPlatform } from '@lg/platform/web/index.js';
import type { Platform } from '@lg/platform/types.js';
import { createTizenPlatform } from './platform/tizen/index.js';
import { resumeVideosOnReturn } from './platform/tizen/resume-video.js';
import { keepScreenSaverOff } from './platform/tizen/screen-saver.js';

/**
 * Pika e hyrjes së player-it Samsung: fik mbrojtësin e ekranit, rinis videot pas Home → kthim, zgjedh
 * adapterin Tizen dhe nis player-in e përbashkët.
 *
 * E gjithë rrjedha (aktivizimi, sinkronizimi, heartbeat-i, luajtja, watchdog-u) është
 * `startPlayer` i LG-së (LG-039), i lexuar nga dosja fqinje dhe jo i kopjuar (ADR-018).
 */

/** Vendosen nga Vite — shih `vite.config.ts`. */
declare const __TRACK__: string;
declare const __API_BASE_URL__: string;
declare const __APP_VERSION__: string;

function platformForTrack(track: string): Platform {
  if (track === 'signage') return createTizenPlatform('TIZEN_SIGNAGE');
  if (track === 'tv') return createTizenPlatform('TIZEN_TV');
  return createWebPlatform();
}

const track = typeof __TRACK__ === 'string' ? __TRACK__ : 'web';

if (track !== 'web') {
  // Para player-it dhe jashtë adapterit: një ekran gabimi («Nisja dështoi») nuk duhet të mbulohet as ai.
  keepScreenSaverOff();
  resumeVideosOnReturn();
}

startPlayer(() => platformForTrack(track), {
  apiBaseUrl: __API_BASE_URL__,
  appVersion: __APP_VERSION__,
});
