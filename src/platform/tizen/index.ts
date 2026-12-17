import { createXhrTransport } from '@lg/platform/http/xhr.js';
import { NotImplementedError } from '@lg/platform/not-implemented.js';
import type { Platform, PlatformCapabilities, PlatformStorage } from '@lg/platform/types.js';

/**
 * Adapteri Tizen — një për të dy produktet Samsung, me aftësitë sipas `kind`. **Skelet (SAM-003).**
 *
 * Çdo metodë që ende nuk është shkruar e refuzon **asinkronisht** me task-un që e zbaton, si
 * adapteri SCAP i LG-së: një vlerë bosh do kalonte provat dhe do dështonte në TV, ku nuk ka
 * debugger.
 *
 * - ruajtja (`tizen.filesystem` + `tizen.download`) — SAM-006;
 * - identiteti dhe sekretet (`webapis.productinfo`, `wgt-private`) — SAM-005.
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

function stubStorage(): PlatformStorage {
  const task = 'SAM-006';
  return {
    mkdir: () => notYet('tizen.filesystem.createDirectory', task),
    exists: () => notYet('tizen.filesystem.pathExists', task),
    stat: () => notYet('tizen.filesystem (madhësia e skedarit)', task),
    readText: () => notYet('tizen.filesystem.openFile + readString', task),
    readBytes: () => notYet('tizen.filesystem.openFile + readData', task),
    writeTextAtomic: () => notYet('shkrimi atomik mbi wgt-private', task),
    download: () => notYet('tizen.download me httpHeader', task),
    move: () => notYet('tizen.filesystem.moveFile', task),
    remove: () => notYet('tizen.filesystem.deleteFile', task),
    list: () => notYet('tizen.filesystem.listDirectory', task),
    freeSpaceBytes: () => notYet('tizen.systeminfo STORAGE', task),
    mediaSrc: () => notYet('shtegu i skedarit për <video>', task),
  };
}

/** Zona IANA nga motori; `UTC` kur motori nuk e jep, që ora të mos hedhë gabim. */
function timezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function createTizenPlatform(kind: TizenKind): Platform {
  return {
    kind,
    capabilities: TIZEN_CAPABILITIES[kind],
    storage: stubStorage(),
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
