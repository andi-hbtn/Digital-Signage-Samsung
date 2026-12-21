import { globalWebapis } from './globals.js';
import type { WebapisApi } from './tizen-api.js';

/**
 * Mbrojtësi i ekranit (SAM-015).
 *
 * Samsung-u e nxjerr kur telekomanda nuk preket, dhe kërkon që app-i ta fikë vetë gjatë videos dhe
 * imazheve (`docs/teknologjia-tizen.md`). Te një ekran signage telekomanda nuk preket kurrë: te një OLED,
 * një fushatë me një imazh do mbulohej pas 2 minutash.
 *
 * Rri i fikur gjithë kohën që app-i duket, jo vetëm kur luan diçka, si `FLAG_KEEP_SCREEN_ON` te player-i
 * Android: edhe kodi i çiftimit duhet të lexohet.
 */

/** Pjesa e `document` që duhet. Injektohet te testet. */
export interface VisiblePage {
  readonly hidden: boolean;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface ScreenSaverOptions {
  webapis?: WebapisApi | undefined;
  page?: VisiblePage;
  log?: (line: string) => void;
}

/**
 * Fik mbrojtësin tani dhe pas çdo kthimi në ekran. Dokumentet nuk thonë nëse gjendja mbijeton kur app-i
 * fshihet, dhe një thirrje e tepërt nuk prish gjë.
 *
 * Nuk hedh kurrë: një mbrojtës që nuk fiket është defekt, por player-i duhet të luajë gjithsesi. Dështimi
 * shkruhet te log-u me emrin që jep TV-ja.
 */
export function keepScreenSaverOff(options: ScreenSaverOptions = {}): void {
  const page = options.page ?? document;
  const log = options.log ?? ((line: string): void => console.log(line));
  const failed = (reason: string): void => log(`[mbrojtësi i ekranit] NUK u fik: ${reason}`);

  const turnOff = (): void => {
    try {
      const appcommon = (options.webapis ?? globalWebapis())?.appcommon;
      if (!appcommon) {
        failed('`webapis.appcommon` mungon');
        return;
      }
      appcommon.setScreenSaver(
        appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF,
        () => log('[mbrojtësi i ekranit] i fikur'),
        (error) => failed(`${error.name}: ${error.message}`),
      );
    } catch (error) {
      failed(String(error));
    }
  };

  turnOff();
  page.addEventListener('visibilitychange', () => {
    if (!page.hidden) turnOff();
  });
}
