import { createXhrTransport } from '@lg/platform/http/xhr.js';
import { NotImplementedError, UnsupportedByPlatformError } from '@lg/platform/not-implemented.js';
import type { Platform, PlatformCapabilities, PlatformStorage } from '@lg/platform/types.js';
import { TizenStorage } from './storage.js';
import type { TizenApi } from './tizen-api.js';

/**
 * Adapteri Tizen — një për të dy produktet Samsung, me aftësitë sipas `kind`.
 *
 * - ruajtja: `tizen.filesystem` + `tizen.download` nën `wgt-private` (`storage.ts`, SAM-006);
 * - identiteti dhe sekretet (`webapis.productinfo`, `wgt-private`) — SAM-005, ende refuzojnë.
 *
 * Çdo metodë që ende nuk është shkruar e refuzon **asinkronisht** me task-un që e zbaton, si
 * adapteri SCAP i LG-së: një vlerë bosh do kalonte provat dhe do dështonte në TV, ku nuk ka
 * debugger.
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

const notYet = (what: string, task: string): Promise<never> =>
  Promise.reject(new NotImplementedError(what, task));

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

function globalTizen(): TizenApi | undefined {
  return typeof tizen === 'undefined' ? undefined : tizen;
}

export interface TizenPlatformOptions {
  /** Injektohet te testet; në pajisje është globali `tizen`. */
  tizen?: TizenApi;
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
  return {
    kind,
    capabilities,
    storage,
    // XHR, si te LG-ja: `fetch` pa `AbortController` nuk ka timeout (shih http/xhr.ts të LG-së).
    http: createXhrTransport(),
    secrets: {
      read: () => notYet('leximi i kredencialit (wgt-private + localStorage)', 'SAM-005'),
      write: () => notYet('shkrimi i kredencialit', 'SAM-005'),
      clear: () => notYet('fshirja e kredencialit', 'SAM-005'),
    },
    clock: { now: () => Date.now(), timezone },
    identity: () => notYet('webapis.productinfo.getDuid / UUID', 'SAM-005'),
    log(line: string): void {
      console.log(`[${kind === 'TIZEN_SIGNAGE' ? 'tizen-signage' : 'tizen-tv'}] ${line}`);
    },
  };
}
