import type { TizenApi, WebapisApi } from './tizen-api.js';

/**
 * Globalet e TV-së. Në shfletues dhe në teste mungojnë, ndaj lexohen vetëm këtu dhe kthejnë `undefined`:
 * kush i përdor vendos vetë çfarë thotë kur API-ja nuk është.
 */
declare const tizen: TizenApi | undefined;
/** Nga `$WEBAPIS/webapis/webapis.js`, që `index.html` e ngarkon para `player.js`-it. */
declare const webapis: WebapisApi | undefined;

export function globalTizen(): TizenApi | undefined {
  return typeof tizen === 'undefined' ? undefined : tizen;
}

export function globalWebapis(): WebapisApi | undefined {
  return typeof webapis === 'undefined' ? undefined : webapis;
}
