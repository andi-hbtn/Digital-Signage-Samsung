/**
 * Pjesa e API-së Tizen që adapteri përdor, e shkruar si tipe — **jo** një përkufizim i plotë.
 *
 * Burimi: dokumentacioni i Tizen Web Device API (Filesystem 5.0+, Download, SystemInfo) dhe i Samsung
 * Product API (`webapis.productinfo`), lexuar më 2026-12-17 (`docs/teknologjia-tizen.md`). Forma këtu
 * është ajo që adapteri **pret**; `tests/fake-tizen.ts` e zbaton njësoj, ndaj testet provojnë
 * adapterin kundrejt këtij leximi, jo kundrejt një TV-je.
 *
 * Një keqlexim këtu kalon çdo test, sepse i remi e përsërit. SAM-016 gjeti një të tillë: `moveFile` merr
 * dosjen e mbërritjes, jo emrin e skedarit. Pas tij, çdo metodë u krahasua rresht për rresht me
 * referencën (2026-12-18), dhe me përkufizimet zyrtare që sjell Tizen CLI-ja (2026-12-19, SAM-001).
 *
 * Çfarë mbetet `UNRESOLVED` derisa SAM-002 ta matë në një TV të vërtetë:
 * - a pranon `DownloadRequest` një destinacion nën `wgt-private/…`;
 * - a e luan `<video>` adresën që kthen `toURI()` (`file:///…`);
 * - a jepen privilegjet e skedarëve dhe të shkarkimit në një TV shitjeje.
 *
 * A e zëvendëson `moveFile(…, overwrite: true)` skedarin në një hap nuk dihet as ajo, por adapteri nuk varet
 * prej saj (SAM-018).
 *
 * Një ndryshim i formës pas matjes ndryshohet **këtu dhe te i rremi**, në të njëjtin commit.
 */

export interface TizenError {
  name: string;
  message: string;
}

export type TizenErrorCallback = (error: TizenError) => void;

/** `FileHandle` i API-së 5.0 — metodat sinkrone, që hedhin `WebAPIException`. */
export interface TizenFileHandle {
  /** Kthen pozicionin e ri; `seek(0, 'END')` jep madhësinë. */
  seek(offset: number, whence?: 'BEGIN' | 'CURRENT' | 'END'): number;
  readString(count?: number, inputEncoding?: string): string;
  writeString(inputString: string, outputEncoding?: string): number;
  readData(size?: number): Uint8Array;
  /** Shkrim binar. Player-i shkruan vetëm tekst; e përdor app-i i matjeve të SAM-002 (`measure/sam002`). */
  writeData?(data: Uint8Array): void;
  flush(): void;
  sync?(): void;
  close(): void;
}

export type TizenOpenMode = 'r' | 'rw' | 'w' | 'a' | 'rwo';

/** `tizen.filesystem` i API-së 5.0. `resolve()` i vjetër (i zhvlerësuar që nga 5.0) nuk përdoret. */
export interface TizenFileSystemManager {
  openFile(path: string, openMode: TizenOpenMode, makeParents?: boolean): TizenFileHandle;
  createDirectory(
    path: string,
    makeParents?: boolean,
    onsuccess?: (path: string) => void,
    onerror?: TizenErrorCallback,
  ): void;
  deleteFile(path: string, onsuccess?: (path: string) => void, onerror?: TizenErrorCallback): void;
  deleteDirectory(
    path: string,
    recursive?: boolean,
    onsuccess?: (path: string) => void,
    onerror?: TizenErrorCallback,
  ): void;
  /**
   * `destinationPath` është **dosja** ku shkon skedari, jo emri i ri: shembulli zyrtar
   * `moveFile("documents/foo", "documents/foo_dir/", …)` jep `documents/foo_dir/foo`. Një dosje që nuk
   * ekziston jep `NotFoundError`.
   */
  moveFile(
    sourcePath: string,
    destinationPath: string,
    overwrite?: boolean,
    onsuccess?: (path: string) => void,
    onerror?: TizenErrorCallback,
  ): void;
  /** Emër i ri në të njëjtën dosje. `IOError` kur emri ekziston: nuk mbishkruan kurrë. */
  rename(
    path: string,
    newName: string,
    onsuccess?: (path: string) => void,
    onerror?: TizenErrorCallback,
  ): void;
  listDirectory(
    path: string,
    onsuccess: (names: string[], path: string) => void,
    onerror?: TizenErrorCallback,
  ): void;
  pathExists(path: string): boolean;
  /** `isFile` dhe `isDirectory` **hedhin** `NotFoundError` kur shtegu nuk ekziston; nuk kthejnë `false`. */
  isFile(path: string): boolean;
  isDirectory(path: string): boolean;
  toURI(path: string): string;
}

export type TizenNetworkType = 'CELLULAR' | 'WIFI' | 'ALL';

/** Atributet e pavendosura janë `null` te objekti i vërtetë (`DOMString?` në IDL-në e Tizen-it). */
export interface TizenDownloadRequest {
  url: string;
  destination?: string | null;
  fileName?: string | null;
  networkType?: TizenNetworkType | null;
  httpHeader?: Record<string, string> | null;
}

export type TizenDownloadRequestConstructor = new (
  url: string,
  destination?: string,
  fileName?: string,
  networkType?: TizenNetworkType,
  httpHeader?: Record<string, string>,
) => TizenDownloadRequest;

export interface TizenDownloadCallback {
  onprogress?(downloadId: number, receivedSize: number, totalSize: number): void;
  onpaused?(downloadId: number): void;
  oncanceled?(downloadId: number): void;
  /** `path` është shtegu i plotë i skedarit; emri mund të ndryshojë nëse ekzistonte. */
  oncompleted?(downloadId: number, path: string): void;
  onfailed?(downloadId: number, error: TizenError): void;
}

export interface TizenDownloadManager {
  /** ID-ja e shkarkimit, ose **`-1`** kur nuk ka rrjet. */
  start(request: TizenDownloadRequest, callback?: TizenDownloadCallback): number;
  cancel(downloadId: number): void;
}

export interface TizenStorageUnit {
  type: string;
  capacity: number;
  availableCapacity: number;
  isRemovable: boolean;
}

export interface TizenSystemInfo {
  getPropertyValue(
    property: 'STORAGE',
    onsuccess: (value: { units: TizenStorageUnit[] }) => void,
    onerror?: TizenErrorCallback,
  ): void;
  getCapability(key: string): unknown;
}

/** `tizen.time`, i detyrueshëm te TV-ja. Zona jepet si emër IANA, p.sh. «Europe/Berlin». */
export interface TizenTime {
  getLocalTimezone(): string;
}

/** E gjithë `tizen`-i që adapteri prek. Injektohet te testet; në TV është globali. */
export interface TizenApi {
  filesystem: TizenFileSystemManager;
  download?: TizenDownloadManager;
  DownloadRequest?: TizenDownloadRequestConstructor;
  systeminfo?: TizenSystemInfo;
  time?: TizenTime;
}

/** `webapis.productinfo` — vetëm fushat pa privilegj partneri që na duhen për identitetin. */
export interface WebapisProductInfo {
  getRealModel?(): string;
  getModel?(): string;
  getFirmware?(): string;
  /** **Nuk lexohet** derisa SAM-002 (pyetja 7) ta provojë të qëndrueshëm (ADR-018, vendimi 7). */
  getDuid?(): string;
}

/** Vlerat e `webapis.appcommon.AppCommonScreenSaverState` (0 dhe 1 te referenca). */
export interface WebapisScreenSaverStates {
  SCREEN_SAVER_OFF: number;
  SCREEN_SAVER_ON: number;
}

/** `webapis.appcommon` — për TV dhe B2B. Referenca nuk thotë cili privilegj duhet (SAM-002, pyetja 10). */
export interface WebapisAppCommon {
  AppCommonScreenSaverState: WebapisScreenSaverStates;
  /** Mund të hedhë `TypeMismatchError` menjëherë. Asnjë funksion nuk e lexon gjendjen e vendosur. */
  setScreenSaver(state: number, onsuccess?: () => void, onerror?: TizenErrorCallback): void;
}

export interface WebapisApi {
  productinfo?: WebapisProductInfo;
  appcommon?: WebapisAppCommon;
}
