import { UnsupportedByPlatformError } from '@lg/platform/not-implemented.js';
import { assertSafePath } from '@lg/platform/safe-path.js';
import type { PlatformStorage } from '@lg/platform/types.js';
import type { TizenApi, TizenError, TizenFileHandle } from './tizen-api.js';

/**
 * Ruajtja mbi `tizen.filesystem` (API-ja 5.0), nën rrënjën virtuale `wgt-private` — SAM-006.
 *
 * `wgt-private` është dosja private e app-it: e shkruajtshme, e padukshme për app-et e tjera, dhe
 * fshihet bashkë me app-in. Çdo shteg i bërthamës (`state/…`, `manifest/…`, `blobs/…`) kalon së pari
 * nga `assertSafePath` i LG-së, pastaj merr parashtesën. Një `assetKey` nga rrjeti nuk del dot jashtë.
 *
 * Metodat e API-së 5.0 janë dy llojesh: sinkrone që **hedhin** (`openFile`, `pathExists`) dhe me
 * callback (`moveFile`, `listDirectory`…). Të dyja mbështillen në `async`, ndaj asnjë metodë e
 * `PlatformStorage` nuk hedh sinkron — kërkesë e suitës së konformitetit.
 */
export const ROOT = 'wgt-private';

export interface TizenStorageOptions {
  /** `false` te TV-ja derisa SAM-002 ta provojë: `download` dhe `mediaSrc` refuzojnë me emër. */
  localMedia: boolean;
  /** Sa ms pa asnjë `onprogress` para se shkarkimi të anulohet. */
  downloadStallMs?: number;
}

const DEFAULT_DOWNLOAD_STALL_MS = 60_000;

const full = (safe: string): string => `${ROOT}/${safe}`;

function describe(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const { name, message } = error as TizenError;
    return name ? `${name}: ${message}` : message;
  }
  return String(error);
}

function fail(what: string, path: string, error: unknown): Error {
  return new Error(`${what} dështoi për «${path}» — ${describe(error)}`);
}

/** Një thirrje me callback si `Promise`. Një `throw` sinkron (p.sh. argument i gabuar) bëhet refuzim. */
function callback<T>(
  start: (resolve: (value: T) => void, reject: (error: TizenError) => void) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    try {
      start(resolve, reject);
    } catch (error) {
      reject(error as TizenError);
    }
  });
}

function withHandle<T>(handle: TizenFileHandle, use: (handle: TizenFileHandle) => T): T {
  try {
    return use(handle);
  } finally {
    handle.close();
  }
}

export class TizenStorage implements PlatformStorage {
  constructor(
    private readonly tizen: TizenApi,
    private readonly options: TizenStorageOptions,
  ) {}

  private get fs() {
    return this.tizen.filesystem;
  }

  async mkdir(path: string): Promise<void> {
    const safe = assertSafePath(path);
    if (this.fs.pathExists(full(safe))) return;
    await callback<void>((resolve, reject) =>
      this.fs.createDirectory(full(safe), true, () => resolve(), reject),
    ).catch((error: unknown) => {
      throw fail('createDirectory', safe, error);
    });
  }

  async exists(path: string): Promise<boolean> {
    return this.fs.pathExists(full(assertSafePath(path)));
  }

  async stat(path: string): Promise<{ sizeBytes: number } | null> {
    const safe = assertSafePath(path);
    if (!this.fs.pathExists(full(safe)) || !this.fs.isFile(full(safe))) return null;
    const sizeBytes = withHandle(this.fs.openFile(full(safe), 'r'), (handle) => handle.seek(0, 'END'));
    return { sizeBytes };
  }

  async readText(path: string): Promise<string> {
    const safe = assertSafePath(path);
    if (!this.fs.pathExists(full(safe))) throw new Error(`Skedari nuk ekziston: ${safe}`);
    return withHandle(this.fs.openFile(full(safe), 'r'), (handle) => handle.readString());
  }

  async readBytes(path: string, length?: number): Promise<Uint8Array> {
    const safe = assertSafePath(path);
    if (!this.fs.pathExists(full(safe))) throw new Error(`Skedari nuk ekziston: ${safe}`);
    return withHandle(this.fs.openFile(full(safe), 'r'), (handle) =>
      length === undefined ? handle.readData() : handle.readData(length),
    );
  }

  /**
   * `${path}.part` → `flush` (+ `sync` kur ekziston) → `close` → `moveFile(…, overwrite: true)`.
   *
   * Nëse app-i vdes para `moveFile`, mbetet vetëm `.part`, të cilin `list()` nuk e tregon dhe shkrimi
   * i radhës e mbishkruan; `path` mban përmbajtjen e vjetër. A është vetë `moveFile` zëvendësim në një
   * hap është `UNRESOLVED` (SAM-002): nëse matja tregon që nuk është, kalohet te një skedar-tregues dhe
   * vendimi shkruhet si `ADR-SAM-001`.
   */
  async writeTextAtomic(path: string, text: string): Promise<void> {
    const safe = assertSafePath(path);
    const part = `${safe}.part`;
    try {
      withHandle(this.fs.openFile(full(part), 'w', true), (handle) => {
        handle.writeString(text);
        handle.flush();
        if (typeof handle.sync === 'function') handle.sync();
      });
    } catch (error) {
      throw fail('shkrimi', part, error);
    }
    await this.moveRaw(part, safe);
  }

  private async moveRaw(from: string, to: string): Promise<void> {
    await callback<void>((resolve, reject) =>
      this.fs.moveFile(full(from), full(to), true, () => resolve(), reject),
    ).catch((error: unknown) => {
      throw fail('moveFile', `${from} → ${to}`, error);
    });
  }

  async move(from: string, to: string): Promise<void> {
    const safeFrom = assertSafePath(from);
    const safeTo = assertSafePath(to);
    if (!this.fs.pathExists(full(safeFrom))) throw new Error(`Skedari nuk ekziston: ${safeFrom}`);
    await this.ensureParent(safeTo);
    await this.moveRaw(safeFrom, safeTo);
  }

  private async ensureParent(safe: string): Promise<void> {
    const parent = safe.split('/').slice(0, -1).join('/');
    if (parent) await this.mkdir(parent);
  }

  /** Fshirja e diçkaje që nuk ekziston nuk është gabim — si te adapterat e LG-së. */
  async remove(path: string, recursive = false): Promise<void> {
    const safe = assertSafePath(path);
    const target = full(safe);
    if (!this.fs.pathExists(target)) return;
    await callback<void>((resolve, reject) => {
      if (this.fs.isDirectory(target)) {
        this.fs.deleteDirectory(target, recursive, () => resolve(), reject);
      } else {
        this.fs.deleteFile(target, () => resolve(), reject);
      }
    }).catch((error: unknown) => {
      throw fail('fshirja', safe, error);
    });
  }

  /** Emrat e drejtpërdrejtë, të renditur, pa `.part`. Dosje që nuk ekziston → listë bosh. */
  async list(path: string): Promise<string[]> {
    const safe = assertSafePath(path);
    if (!this.fs.pathExists(full(safe))) return [];
    const names = await callback<string[]>((resolve, reject) =>
      this.fs.listDirectory(full(safe), (found) => resolve(found), reject),
    ).catch((error: unknown) => {
      throw fail('listDirectory', safe, error);
    });
    return names.filter((name) => !name.endsWith('.part')).sort();
  }

  /**
   * Hapësira e lirë e njësisë së brendshme, nga `tizen.systeminfo` (`STORAGE`).
   *
   * `null` kur platforma nuk e thotë, dhe atëherë bërthama bie te buxheti i konfiguruar dhe e raporton
   * si `ASSUMED` (LG-007). Një numër i trilluar do ishte më i keq se mungesa.
   */
  async freeSpaceBytes(): Promise<number | null> {
    const systeminfo = this.tizen.systeminfo;
    if (!systeminfo) return null;
    try {
      const units = await callback<Array<{ type: string; availableCapacity: number; isRemovable: boolean }>>(
        (resolve, reject) => systeminfo.getPropertyValue('STORAGE', (value) => resolve(value.units), reject),
      );
      const internal = units.find((unit) => unit.type === 'INTERNAL') ?? units.find((unit) => !unit.isRemovable);
      const free = internal?.availableCapacity;
      return typeof free === 'number' && Number.isFinite(free) && free >= 0 ? free : null;
    } catch {
      return null;
    }
  }

  /**
   * Adresa `file:///…` e skedarit, nga `toURI()`.
   *
   * A e luan `<video>` këtë adresë në TV është pyetja 2 e SAM-002. Te TV-ja, me `localMedia: false`,
   * bërthama nuk vjen kurrë këtu (`mediaSrcFor` kthen URL-në e largët); nëse vjen, refuzohet me emër.
   */
  async mediaSrc(path: string): Promise<string> {
    if (!this.options.localMedia) {
      throw new UnsupportedByPlatformError(
        'Luajtja nga skedar lokal',
        'kjo pajisje Samsung deklaron `localMedia: false` derisa SAM-002 ta provojë në TV.',
      );
    }
    const safe = assertSafePath(path);
    return this.fs.toURI(full(safe));
  }

  /**
   * Shkarkim drejt në disk me `tizen.download`, me header-at (token-i) te `httpHeader`.
   *
   * Bajtat nuk kalojnë nëpër JS, si `Storage.copyFile` i SCAP-it te LG-ja. Tri gjëra që nuk lihen te
   * fati:
   * - **destinacioni fshihet më parë.** Menaxheri i shkarkimeve mund ta riemërtojë skedarin kur emri
   *   ekziston (`emri(1)`); ndaj, nëse emri i kthyer nga `oncompleted` ndryshon, skedari zhvendoset te
   *   emri i kërkuar;
   * - **ngecja ka afat** (`downloadStallMs` pa asnjë `onprogress`): shkarkimi anulohet dhe refuzohet, që
   *   laku i sinkronizimit të mos presë përgjithmonë;
   * - **dështimi nuk lë gjurmë** në destinacion.
   *
   * `oncompleted` nuk do të thotë «bajtat janë të sakta»: bërthama e verifikon sha256-in mbi skedarin
   * para `move` (invarianti i `ContentCache`).
   */
  async download(url: string, path: string, headers: Record<string, string>): Promise<void> {
    if (!this.options.localMedia) {
      throw new UnsupportedByPlatformError(
        'Shkarkimi i medias në disk',
        'kjo pajisje Samsung deklaron `localMedia: false` derisa SAM-002 ta provojë në TV; media luhet nga rrjeti.',
      );
    }
    const safe = assertSafePath(path);
    const manager = this.tizen.download;
    const Request = this.tizen.DownloadRequest;
    if (!manager || !Request) {
      throw new UnsupportedByPlatformError('Shkarkimi i medias në disk', '`tizen.download` mungon në këtë pajisje.');
    }
    const segments = safe.split('/');
    const fileName = segments[segments.length - 1] as string;
    const directory = segments.slice(0, -1).join('/');
    if (directory) await this.mkdir(directory);
    await this.remove(safe);

    const stallMs = this.options.downloadStallMs ?? DEFAULT_DOWNLOAD_STALL_MS;
    const destination = directory ? full(directory) : ROOT;
    let completedName: string;
    try {
      completedName = await new Promise<string>((resolve, reject) => {
        let id = -1;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const arm = (): void => {
          if (timer !== undefined) clearTimeout(timer);
          timer = setTimeout(() => {
            try {
              if (id >= 0) manager.cancel(id);
            } catch {
              /* anulimi është përpjekje; refuzimi më poshtë vlen gjithsesi */
            }
            reject(new Error(`shkarkimi ngeci më shumë se ${stallMs} ms pa progres`));
          }, stallMs);
        };
        const done = (): void => {
          if (timer !== undefined) clearTimeout(timer);
        };
        try {
          id = manager.start(new Request(url, destination, fileName, 'ALL', { ...headers }), {
            onprogress: () => arm(),
            oncompleted: (_id, completedPath) => {
              done();
              const name = completedPath.split('/').pop() ?? fileName;
              resolve(name);
            },
            onfailed: (_id, error) => {
              done();
              reject(new Error(describe(error)));
            },
            oncanceled: () => {
              done();
              reject(new Error('shkarkimi u anulua'));
            },
          });
          arm();
        } catch (error) {
          done();
          reject(new Error(describe(error)));
        }
      });
    } catch (error) {
      await this.remove(safe).catch(() => undefined);
      throw fail('tizen.download', safe, error);
    }

    if (completedName !== fileName) {
      // Emri vjen nga menaxheri i shkarkimeve (p.sh. `aa.part(1)`), jo nga rrjeti: kllapat nuk
      // kalojnë `assertSafePath`, ndaj pranohet vetëm si emër i thjeshtë, pa `/` dhe pa `..`.
      if (completedName === '' || completedName === '.' || completedName === '..' || completedName.includes('\\')) {
        throw new Error(`tizen.download ktheu një emër të papranueshëm: «${completedName}»`);
      }
      const renamed = `${destination}/${completedName}`;
      await callback<void>((resolve, reject) =>
        this.fs.moveFile(renamed, full(safe), true, () => resolve(), reject),
      ).catch(async (error: unknown) => {
        // `aa.part(1)` nuk mbaron me `.part`, pra `list()` do ta tregonte: nuk lihet jetim.
        await callback<void>((resolve, reject) => this.fs.deleteFile(renamed, () => resolve(), reject)).catch(
          () => undefined,
        );
        throw fail('moveFile', `${completedName} → ${safe}`, error);
      });
    }
    if (!this.fs.pathExists(full(safe))) {
      throw new Error(`tizen.download raportoi sukses, por «${safe}» nuk ekziston`);
    }
  }
}
