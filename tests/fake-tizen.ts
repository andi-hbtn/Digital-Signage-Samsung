import type { PersistentKeys } from '../src/platform/tizen/identity.js';
import type {
  TizenApi,
  TizenDownloadCallback,
  TizenDownloadRequest,
  TizenError,
  TizenFileHandle,
  TizenNetworkType,
  TizenOpenMode,
  TizenStorageUnit,
  WebapisAppCommon,
} from '../src/platform/tizen/tizen-api.js';

/**
 * Një `tizen` i rremë, në kujtesë — **leximi ynë** i API-së 5.0, jo TV-ja.
 *
 * Zbaton të njëjtën formë si `src/platform/tizen/tizen-api.ts`, me sjelljet që adapteri duhet të
 * përballojë dhe që një maketë e sjellshme do i fshihte:
 * - `openFile` hedh `NotFoundError` kur skedari mungon dhe `makeParents` është `false`;
 * - `createDirectory` hedh `IOError` kur dosja ekziston;
 * - `moveFile` merr **dosjen** e mbërritjes, e cila duhet të ekzistojë; emri i skedarit nuk ndryshon;
 * - `rename` refuzon kur emri i ri ekziston;
 * - `isFile` dhe `isDirectory` hedhin `NotFoundError` për një shteg që nuk ekziston;
 * - veprimet me callback kryhen **pas** thirrjes, në radhë, siç thotë referenca («in background»): dy
 *   thirrje të njëpasnjëshme ngatërrohen këtu njësoj si në pajisje;
 * - shkarkimi riemërton në `emri(1)` kur emri ekziston, si menaxheri i vërtetë i shkarkimeve.
 *
 * Kur SAM-002 mat diçka ndryshe në TV, ndryshohen bashkë ky skedar dhe `tizen-api.ts`.
 */
export interface FakeDownload {
  /** Bajtat që «serveri» kthen, ose një gabim. */
  respond(url: string, headers: Record<string, string>): Uint8Array | Error;
  /** `true`: nuk thirret asnjë callback, si një lidhje që ngec. */
  stall?: boolean;
}

export interface FakeTizen {
  api: TizenApi;
  files: Map<string, Uint8Array>;
  dirs: Set<string>;
  /** Kërkesat e shkarkimit, për të pohuar header-at dhe destinacionin. */
  downloads: TizenDownloadRequest[];
  canceled: number[];
  setStorageUnits(units: TizenStorageUnit[] | Error): void;
  /** `writeData` hedh `IOError` sapo një skedar do kalonte këtë madhësi, si një disk i mbushur. */
  setDiskFullAt(bytes: number | undefined): void;
  /** Ora e re për callback-et: një «rindezje» mban diskun, por jo orën virtuale të nisjes së kaluar. */
  setDefer(defer: Defer): void;
}

export type Defer = (fn: () => void) => void;

/** Ku rri disku i të remit: në kujtesë te testet, një dosje e vërtetë te `tools/simulate`. */
export interface FakeDisk {
  files: Map<string, Uint8Array>;
  dirs: Set<string>;
  /** Në një hap. Dy veprime mbi një disk të vërtetë do e humbnin skedarin po të ikte rryma mes tyre. */
  relocate(from: string, to: string): void;
}

function memoryDisk(): FakeDisk {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    dirs: new Set<string>(['wgt-private']),
    relocate(from, to) {
      const bytes = files.get(from);
      if (!bytes) throw new Error(`nuk ekziston: ${from}`);
      files.delete(from);
      files.set(to, bytes);
    },
  };
}

const error = (name: string, message: string): TizenError & Error =>
  Object.assign(new Error(message), { name });

const parentOf = (path: string): string => path.split('/').slice(0, -1).join('/');

/**
 * `defer` thërret çdo callback. Testet e matësit i japin orën e tyre virtuale: një kohëmatës real do
 * mbërrinte pasi ora virtuale ka kaluar afatin e ngecjes.
 */
export function createFakeTizen(
  download: FakeDownload = { respond: () => new Uint8Array() },
  defer: Defer = (fn) => {
    setTimeout(fn, 0);
  },
  disk: FakeDisk = memoryDisk(),
): FakeTizen {
  let currentDefer = defer;
  const later: Defer = (fn) => currentDefer(fn);
  const { files, dirs } = disk;
  const downloads: TizenDownloadRequest[] = [];
  const canceled: number[] = [];
  let units: TizenStorageUnit[] | Error = [
    { type: 'INTERNAL', capacity: 8_000_000_000, availableCapacity: 3_000_000_000, isRemovable: false },
    { type: 'USB_HOST', capacity: 16_000_000_000, availableCapacity: 15_000_000_000, isRemovable: true },
  ];
  let nextId = 1;
  let diskFullAtBytes: number | undefined;

  const ensureDirs = (path: string): void => {
    const parts = path.split('/');
    for (let index = 1; index <= parts.length; index += 1) dirs.add(parts.slice(0, index).join('/'));
  };
  const exists = (path: string): boolean => files.has(path) || dirs.has(path);

  const handle = (path: string, mode: TizenOpenMode): TizenFileHandle => {
    let position = 0;
    let closed = false;
    const guard = (): void => {
      if (closed) throw error('IOError', 'handle i mbyllur');
    };
    return {
      seek(offset, whence = 'BEGIN') {
        guard();
        const size = files.get(path)?.length ?? 0;
        position = whence === 'END' ? size + offset : whence === 'CURRENT' ? position + offset : offset;
        return position;
      },
      readString(count) {
        guard();
        const bytes = files.get(path) ?? new Uint8Array();
        const text = new TextDecoder().decode(bytes.subarray(position));
        const out = count === undefined ? text : text.slice(0, count);
        position += new TextEncoder().encode(out).length;
        return out;
      },
      writeString(text) {
        guard();
        if (mode === 'r') throw error('IOError', 'handle vetëm për lexim');
        const bytes = new TextEncoder().encode(text);
        const before = files.get(path) ?? new Uint8Array();
        const merged = new Uint8Array(Math.max(before.length, position + bytes.length));
        merged.set(before);
        merged.set(bytes, position);
        files.set(path, merged);
        position += bytes.length;
        return bytes.length;
      },
      readData(size) {
        guard();
        const bytes = files.get(path) ?? new Uint8Array();
        const out = bytes.slice(position, size === undefined ? undefined : position + size);
        position += out.length;
        return out;
      },
      writeData(data) {
        guard();
        if (mode === 'r') throw error('IOError', 'handle vetëm për lexim');
        if (diskFullAtBytes !== undefined && position + data.length > diskFullAtBytes) {
          throw error('IOError', 'No space left on device');
        }
        const before = files.get(path) ?? new Uint8Array();
        const merged = new Uint8Array(Math.max(before.length, position + data.length));
        merged.set(before);
        merged.set(data, position);
        files.set(path, merged);
        position += data.length;
      },
      flush() {
        guard();
      },
      sync() {
        guard();
      },
      close() {
        closed = true;
      },
    };
  };

  const api: TizenApi = {
    filesystem: {
      openFile(path, mode, makeParents = true) {
        if (mode === 'r' || mode === 'rw') {
          if (!files.has(path)) throw error('NotFoundError', `nuk ekziston: ${path}`);
        } else {
          const parent = parentOf(path);
          if (!dirs.has(parent)) {
            if (!makeParents) throw error('NotFoundError', `dosja mungon: ${parent}`);
            ensureDirs(parent);
          }
          if (mode === 'w' || mode === 'rwo' || !files.has(path)) files.set(path, new Uint8Array());
        }
        return handle(path, mode);
      },
      createDirectory(path, makeParents = true, onsuccess, onerror) {
        later(() => {
          if (exists(path)) {
            onerror?.(error('IOError', `ekziston: ${path}`));
            return;
          }
          if (!makeParents && !dirs.has(parentOf(path))) {
            onerror?.(error('NotFoundError', `dosja mungon: ${parentOf(path)}`));
            return;
          }
          ensureDirs(path);
          onsuccess?.(path);
        });
      },
      // Te fshirjet, callback-u merr shtegun e dosjes që e mbante, siç thotë `PathSuccessCallback`.
      deleteFile(path, onsuccess, onerror) {
        later(() => {
          if (!files.delete(path)) {
            onerror?.(error('NotFoundError', `nuk ekziston: ${path}`));
            return;
          }
          onsuccess?.(parentOf(path));
        });
      },
      deleteDirectory(path, recursive = true, onsuccess, onerror) {
        later(() => {
          const prefix = `${path}/`;
          const inside = [...files.keys(), ...dirs].some((key) => key.startsWith(prefix));
          if (!dirs.has(path)) {
            onerror?.(error('NotFoundError', `nuk ekziston: ${path}`));
            return;
          }
          if (inside && !recursive) {
            onerror?.(error('IOError', `dosja nuk është bosh: ${path}`));
            return;
          }
          for (const key of [...files.keys()]) if (key.startsWith(prefix)) files.delete(key);
          for (const key of [...dirs]) if (key.startsWith(prefix)) dirs.delete(key);
          dirs.delete(path);
          onsuccess?.(parentOf(path));
        });
      },
      moveFile(sourcePath, destinationPath, overwrite = false, onsuccess, onerror) {
        later(() => {
          const directory = destinationPath.replace(/\/$/, '');
          const found = files.has(sourcePath);
          if (!found || !dirs.has(directory)) {
            onerror?.(error('NotFoundError', `nuk ekziston: ${found ? destinationPath : sourcePath}`));
            return;
          }
          const target = `${directory}/${sourcePath.slice(sourcePath.lastIndexOf('/') + 1)}`;
          if (files.has(target) && !overwrite) {
            onerror?.(error('IOError', `destinacioni ekziston: ${target}`));
            return;
          }
          disk.relocate(sourcePath, target);
          onsuccess?.(target);
        });
      },
      rename(path, newName, onsuccess, onerror) {
        if (newName === '' || newName.includes('/')) throw error('InvalidValuesError', `emër i pavlefshëm: ${newName}`);
        later(() => {
          const target = `${parentOf(path)}/${newName}`;
          if (!files.has(path)) {
            onerror?.(error('NotFoundError', `nuk ekziston: ${path}`));
            return;
          }
          if (exists(target)) {
            onerror?.(error('IOError', `emri ekziston: ${target}`));
            return;
          }
          disk.relocate(path, target);
          onsuccess?.(target);
        });
      },
      listDirectory(path, onsuccess, onerror) {
        later(() => {
          if (!dirs.has(path)) {
            onerror?.(error('NotFoundError', `nuk ekziston: ${path}`));
            return;
          }
          const prefix = `${path}/`;
          const names = new Set<string>();
          for (const key of [...files.keys(), ...dirs]) {
            if (!key.startsWith(prefix)) continue;
            const rest = key.slice(prefix.length).split('/')[0];
            if (rest) names.add(rest);
          }
          onsuccess([...names], path);
        });
      },
      pathExists: exists,
      isFile(path) {
        if (!exists(path)) throw error('NotFoundError', `nuk ekziston: ${path}`);
        return files.has(path);
      },
      isDirectory(path) {
        if (!exists(path)) throw error('NotFoundError', `nuk ekziston: ${path}`);
        return dirs.has(path);
      },
      toURI: (path) => `file:///opt/usr/home/owner/apps_rw/ABSignage1/data/${path.replace(/^wgt-private\//, '')}`,
    },
    DownloadRequest: class implements TizenDownloadRequest {
      readonly destination: string | null;
      readonly fileName: string | null;
      readonly networkType: TizenNetworkType | null;
      readonly httpHeader: Record<string, string> | null;

      constructor(
        public url: string,
        destination?: string,
        fileName?: string,
        networkType?: TizenNetworkType,
        httpHeader?: Record<string, string>,
      ) {
        this.destination = destination ?? null;
        this.fileName = fileName ?? null;
        this.networkType = networkType ?? null;
        this.httpHeader = httpHeader ?? null;
      }
    },
    download: {
      start(request: TizenDownloadRequest, callback?: TizenDownloadCallback): number {
        const id = nextId;
        nextId += 1;
        downloads.push(request);
        if (download.stall) return id;
        const result = download.respond(request.url, request.httpHeader ?? {});
        later(() => {
          if (canceled.includes(id)) return;
          if (result instanceof Error) {
            callback?.onfailed?.(id, error('NetworkError', result.message));
            return;
          }
          const directory = request.destination ?? 'downloads';
          let name = request.fileName ?? 'download';
          if (files.has(`${directory}/${name}`)) name = `${name}(1)`;
          ensureDirs(directory);
          files.set(`${directory}/${name}`, result);
          callback?.onprogress?.(id, result.length, result.length);
          callback?.oncompleted?.(id, `/opt/usr/home/owner/apps_rw/ABSignage1/data/${directory.replace(/^wgt-private\/?/, '')}/${name}`);
        });
        return id;
      },
      cancel(id: number): void {
        canceled.push(id);
      },
    },
    systeminfo: {
      getPropertyValue(_property, onsuccess, onerror) {
        if (units instanceof Error) onerror?.(error('UnknownError', units.message));
        else onsuccess({ units });
      },
      getCapability: (key: string) => (key === 'http://tizen.org/feature/platform.version' ? '6.5' : undefined),
    },
    time: { getLocalTimezone: () => 'Europe/Tirane' },
  };

  return {
    api,
    files,
    dirs,
    downloads,
    canceled,
    setStorageUnits(value) {
      units = value;
    },
    setDiskFullAt(bytes) {
      diskFullAtBytes = bytes;
    },
    setDefer(next) {
      currentDefer = next;
    },
  };
}

/** Një `localStorage` i rremë, me çelësa që e bëjnë të refuzojë si në regjim privat. */
export interface FakeLocalStorage {
  api: PersistentKeys;
  values: Map<string, string>;
  failWrites: boolean;
  failRemoves: boolean;
}

export function createFakeLocalStorage(): FakeLocalStorage {
  const values = new Map<string, string>();
  const fake: FakeLocalStorage = {
    values,
    failWrites: false,
    failRemoves: false,
    api: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        if (fake.failWrites) throw new Error('QuotaExceededError');
        values.set(key, value);
      },
      removeItem: (key) => {
        if (fake.failRemoves) throw new Error('SecurityError');
        values.delete(key);
      },
    },
  };
  return fake;
}

/**
 * `webapis.appcommon`, me vlerat e enum-it nga referenca e Samsung-ut. `'gabim'`: TV-ja e refuzon
 * thirrjen. E përdorin edhe matësi i SAM-002 edhe player-i, që të dy të provohen kundrejt të njëjtit
 * lexim të API-së.
 */
export function fakeAppCommon(
  calls: number[],
  later: (fn: () => void) => void = (fn) => fn(),
  behaviour: 'ok' | 'gabim' = 'ok',
): WebapisAppCommon {
  return {
    AppCommonScreenSaverState: { SCREEN_SAVER_OFF: 0, SCREEN_SAVER_ON: 1 },
    setScreenSaver(state, ok, fail) {
      calls.push(state);
      later(() => {
        if (behaviour === 'gabim') fail?.({ name: 'SecurityError', message: 'denied' });
        else ok?.();
      });
    },
  };
}
