import { createXhrTransport } from '@lg/platform/http/xhr.js';
import { UnsupportedByPlatformError } from '@lg/platform/not-implemented.js';
import type { Platform, PlatformCapabilities, PlatformStorage } from '@lg/platform/types.js';
import { MirroredValues, type PersistentKeys, createTizenSecrets, forgetTizenDeviceId, tizenIdentity } from './identity.js';
import { TizenStorage } from './storage.js';
import type { TizenApi, WebapisApi } from './tizen-api.js';

/**
 * Adapteri Tizen — një për të dy produktet Samsung, me aftësitë sipas `kind`.
 *
 * - ruajtja: `tizen.filesystem` + `tizen.download` nën `wgt-private` (`storage.ts`, SAM-006);
 * - identiteti dhe sekretet: skedar nën `wgt-private` + `localStorage` (`identity.ts`, SAM-005);
 *   modeli nga `webapis.productinfo`, versioni nga `tizen.systeminfo`.
 *
 * Kur një API mungon, metoda refuzon **asinkronisht** me emër, si adapteri SCAP i LG-së: një vlerë
 * bosh do kalonte provat dhe do dështonte në TV, ku nuk ka debugger.
 */
export type TizenKind = 'TIZEN_SIGNAGE' | 'TIZEN_TV';

/**
 * Aftësitë, të deklaruara ngushtë derisa një matje t'i zgjerojë.
 *
 * - `maxConcurrentVideos: 1` për të dy: asnjë model nuk është matur (rregull i depos).
 * - `localMedia`: paneli po (API-të e skedarëve janë publike dhe paneli ruan media për
 *   ndërtim); TV-ja **jo** derisa SAM-002 ta provojë në një TV shitjeje — deri atëherë ajo
 *   luan në regjimin e deklaruar të LG TV-së, jo në një offline të supozuar.
 * - `selfUpdate: false` për të dy: paneli e përditëson vetë app-in nga `sssp_config.xml`
 *   (SAM-012); app-i nuk instalon paketa.
 * - `autoLaunch`: paneli e nis Custom App-in vetë; TV-ja `UNRESOLVED` (SAM-002, pyetja 8).
 */
export const TIZEN_CAPABILITIES: Record<TizenKind, PlatformCapabilities> = {
  TIZEN_SIGNAGE: { localMedia: true, maxConcurrentVideos: 1, selfUpdate: false, autoLaunch: true },
  TIZEN_TV: { localMedia: false, maxConcurrentVideos: 1, selfUpdate: false, autoLaunch: false },
};

/**
 * Pa `tizen` (shfletues, `npm run dev` me track-un e pajisjes): çdo metodë refuzon me emër. Në TV
 * globali ekziston gjithmonë; mungesa e tij do të thoshte paketë e ngarkuar jashtë Tizen-it.
 */
function unavailableStorage(): PlatformStorage {
  const no = (): Promise<never> =>
    Promise.reject(new UnsupportedByPlatformError('Ruajtja', '`tizen.filesystem` mungon — kjo nuk është një pajisje Tizen.'));
  return {
    mkdir: no,
    exists: no,
    stat: no,
    readText: no,
    readBytes: no,
    writeTextAtomic: no,
    download: no,
    move: no,
    remove: no,
    list: no,
    freeSpaceBytes: no,
    mediaSrc: no,
  };
}

declare const tizen: TizenApi | undefined;
declare const webapis: WebapisApi | undefined;

function globalTizen(): TizenApi | undefined {
  return typeof tizen === 'undefined' ? undefined : tizen;
}

function globalWebapis(): WebapisApi | undefined {
  return typeof webapis === 'undefined' ? undefined : webapis;
}

function globalLocalStorage(): PersistentKeys | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    // Disa motorë hedhin gabim te vetë leximi i `localStorage` kur të dhënat e faqes janë bllokuar.
    return undefined;
  }
}

export interface TizenPlatformOptions {
  /** Injektohet te testet; në pajisje është globali `tizen`. */
  tizen?: TizenApi;
  /** Injektohet te testet; në pajisje është globali `webapis` (`$WEBAPIS/webapis/webapis.js`). */
  webapis?: WebapisApi;
  /** `localStorage`-i i pajisjes; injektohet te testet. */
  persistentKeys?: PersistentKeys;
  /** Afati i ngecjes së një shkarkimi, ms (parazgjedhja: 60 s). */
  downloadStallMs?: number;
}

/** Zona IANA nga motori; `UTC` kur motori nuk e jep, që ora të mos hedhë gabim. */
function timezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function createTizenPlatform(kind: TizenKind, options: TizenPlatformOptions = {}): Platform {
  const capabilities = TIZEN_CAPABILITIES[kind];
  const api = options.tizen ?? globalTizen();
  const storage = api
    ? new TizenStorage(api, {
        localMedia: capabilities.localMedia,
        ...(options.downloadStallMs === undefined ? {} : { downloadStallMs: options.downloadStallMs }),
      })
    : unavailableStorage();
  const fileStorage = api ? storage : null;
  const mirror = options.persistentKeys ?? globalLocalStorage();
  const secretValues = new MirroredValues(fileStorage, mirror, 'secrets', 'absignage.secret.');
  const identityValues = new MirroredValues(fileStorage, mirror, 'identity', 'absignage.');
  const log = (line: string): void => {
    console.log(`[${kind === 'TIZEN_SIGNAGE' ? 'tizen-signage' : 'tizen-tv'}] ${line}`);
  };
  return {
    kind,
    capabilities,
    storage,
    // XHR, si te LG-ja: `fetch` pa `AbortController` nuk ka timeout (shih http/xhr.ts të LG-së).
    http: createXhrTransport(),
    secrets: createTizenSecrets(secretValues),
    clock: { now: () => Date.now(), timezone },
    identity: () =>
      tizenIdentity({
        kind,
        tizen: api,
        webapis: options.webapis ?? globalWebapis(),
        values: identityValues,
        log,
      }),
    forgetDeviceId: () => forgetTizenDeviceId(identityValues),
    log,
  };
}
