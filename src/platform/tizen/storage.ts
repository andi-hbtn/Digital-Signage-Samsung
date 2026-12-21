import { UnsupportedByPlatformError } from '@lg/platform/not-implemented.js';
import { assertSafePath } from '@lg/platform/safe-path.js';
import type { PlatformDigest, PlatformStorage } from '@lg/platform/types.js';
import { Sha256 } from './sha256.js';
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

/**
 * Ku përgatitet çdo shkrim. `moveFile` merr dosjen e mbërritjes dhe e mban emrin e skedarit, ndaj teksti
 * merr këtu emrin e vet përfundimtar dhe zhvendoset i tëri mbi të vjetrin (SAM-016).
 *
 * Me `.part` në fund teksti është ende i papërfunduar. Pa të është i plotë, dhe i takon vendit të vet: nëse
 * nuk arriti atje, e çon nisja tjetër (SAM-018).
 */
const STAGING = 'staging';
const UNFINISHED = '.part';

/** Dosja e `ContentCache`-it, dhe emrat që ai nuk i sheh: `<sha256>.part`, `<sha256>.part(1)`. */
const BLOBS = 'blobs';
const UNFINISHED_DOWNLOAD = /^[a-f0-9]{64}./;

export interface TizenStorageOptions {
  /** `false` te TV-ja derisa SAM-002 ta provojë: `download` dhe `mediaSrc` refuzojnë me emër. */
  localMedia: boolean;
  /** Sa ms pa asnjë `onprogress` para se shkarkimi të anulohet. */
  downloadStallMs?: number;
  /** Sa ms pritet një callback i sistemit të skedarëve. Shkurtohet te testet. */
  callbackTimeoutMs?: number;
  log?: (line: string) => void;
}

const DEFAULT_DOWNLOAD_STALL_MS = 60_000;
/** Shkrimet presin njëri-tjetrin: një callback që nuk vjen do i ndalte të gjitha, dhe bashkë sinkronizimin. */
const DEFAULT_CALLBACK_TIMEOUT_MS = 30_000;

/**
 * Hash-i punon në fillin kryesor, bashkë me ekranin: lexon copa të vogla dhe e lëshon fillin pas çdo
 * `HASH_TURN_MS`. Një madhësi e fiksuar do ishte ose e ngadaltë te një panel i shpejtë, ose e gjatë te një i
 * ngadaltë (matur në Chromium me procesor 10 herë më të ngadaltë, SAM-017).
 */
const HASH_PIECE_BYTES = 64 * 1024;
const HASH_TURN_MS = 8;
/** Në vend të hash-it kur skedari nuk lexohet: nuk përputhet me asnjë sha256, dhe lexohet te log-u. */
const UNREADABLE = 'palexueshem';

/** Ekrani dhe kohëmatësit e marrin radhën. */
const nextTurn = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** Shtegu i plotë virtual. `''` është vetë rrënja. */
const full = (safe: string): string => (safe === '' ? ROOT : `${ROOT}/${safe}`);

const directoryOf = (safe: string): string => safe.split('/').slice(0, -1).join('/');
const nameOf = (safe: string): string => safe.slice(safe.lastIndexOf('/') + 1);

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

function withHandle<T>(handle: TizenFileHandle, use: (handle: TizenFileHandle) => T): T {
  try {
    return use(handle);
  } finally {
    handle.close();
  }
}

export class TizenStorage implements PlatformStorage, PlatformDigest {
  constructor(
    private readonly tizen: TizenApi,
    private readonly options: TizenStorageOptions,
  ) {}

  private get fs() {
    return this.tizen.filesystem;
  }

  /**
   * Një thirrje me callback si `Promise`. Një `throw` sinkron (p.sh. argument i gabuar) bëhet refuzim, dhe
   * heshtja po ashtu, pas `callbackTimeoutMs`.
   */
  private callback<T>(
    start: (resolve: (value: T) => void, reject: (error: TizenError) => void) => void,
  ): Promise<T> {
    const timeoutMs = this.options.callbackTimeoutMs ?? DEFAULT_CALLBACK_TIMEOUT_MS;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        () => reject({ name: 'TimeoutError', message: `asnjë përgjigje pas ${timeoutMs} ms` } satisfies TizenError),
        timeoutMs,
      );
      const refuse = (error: TizenError): void => {
        clearTimeout(timer);
        reject(error);
      };
      try {
        start((value) => {
          clearTimeout(timer);
          resolve(value);
        }, refuse);
      } catch (error) {
        refuse(error as TizenError);
      }
    });
  }

  private recovery: Promise<void> | undefined;

  /**
   * Mbyll punën që një ndërprerje rryme e la përgjysmë. Kryhet një herë, para përdorimit të parë.
   *
   * - Një tekst i plotë te `staging/` është shkrimi i fundit i atij shtegu: çohet te vendi i vet. Kështu nuk
   *   ka rëndësi a e zëvendëson `moveFile` skedarin në një hap, gjë që referenca nuk e thotë.
   * - Një shkarkim i papërfunduar fshihet: `list()` e fsheh dhe eviction-i i bërthamës nuk e sheh, ndaj
   *   përndryshe do ta zinte vendin përgjithmonë.
   *
   * Asnjë dështim këtu nuk e ndal nisjen.
   */
  private recovered(): Promise<void> {
    this.recovery ??= Promise.all([this.finishWrites(STAGING), this.dropUnfinishedDownloads()]).then(() => undefined);
    return this.recovery;
  }

  private async finishWrites(directory: string): Promise<void> {
    await this.forEachName(directory, async (path) => {
      if (this.fs.isDirectory(full(path))) return this.finishWrites(path);
      if (path.endsWith(UNFINISHED)) return this.drop(path);
      const target = path.slice(STAGING.length + 1);
      await this.ensureParent(target);
      await this.moveInto(path, directoryOf(target));
      this.options.log?.(`nisja: u përfundua shkrimi i ndërprerë i «${target}»`);
    });
  }

  private async dropUnfinishedDownloads(): Promise<void> {
    await this.forEachName(BLOBS, async (path) => {
      if (!UNFINISHED_DOWNLOAD.test(nameOf(path))) return;
      await this.drop(path);
      this.options.log?.(`nisja: u fshi shkarkimi i papërfunduar «${path}»`);
    });
  }

  private async forEachName(directory: string, work: (path: string) => Promise<void>): Promise<void> {
    const attempt = (what: string, run: () => Promise<void>): Promise<void> =>
      run().catch((error: unknown) => this.options.log?.(`nisja: «${what}» nuk u rregullua — ${describe(error)}`));
    await attempt(directory, async () => {
      const names = await this.names(directory);
      await Promise.all(names.map((name) => attempt(name, () => work(`${directory}/${name}`))));
    });
  }

  /** Shkrimet në rrugë, sipas shtegut. */
  private readonly pending = new Map<string, Promise<void>>();

  /**
   * Shtegu i kontrolluar, gati për përdorim: nisja ka mbaruar, dhe po ashtu çdo shkrim në rrugë mbi të.
   * Një lexim gjatë zëvendësimit do ta gjente skedarin të munguar, nëse `moveFile` e bën në dy hapa.
   */
  private async at(path: string): Promise<string> {
    const safe = assertSafePath(path);
    await this.recovered();
    await this.pending.get(safe);
    return safe;
  }

  async mkdir(path: string): Promise<void> {
    await this.makeDirectory(await this.at(path));
  }

  private async makeDirectory(safe: string): Promise<void> {
    if (this.fs.pathExists(full(safe))) return;
    await this.callback<void>((resolve, reject) =>
      this.fs.createDirectory(full(safe), true, () => resolve(), reject),
    ).catch((error: unknown) => {
      // Nga dy thirrje njëherësh, e dyta merr `IOError`: dosjen e krijoi tashmë e para.
      if (this.fs.pathExists(full(safe))) return;
      throw fail('createDirectory', safe, error);
    });
  }

  async exists(path: string): Promise<boolean> {
    return this.fs.pathExists(full(await this.at(path)));
  }

  async stat(path: string): Promise<{ sizeBytes: number } | null> {
    const safe = await this.at(path);
    if (!this.fs.pathExists(full(safe)) || !this.fs.isFile(full(safe))) return null;
    const sizeBytes = withHandle(this.fs.openFile(full(safe), 'r'), (handle) => handle.seek(0, 'END'));
    return { sizeBytes };
  }

  async readText(path: string): Promise<string> {
    const safe = await this.at(path);
    if (!this.fs.pathExists(full(safe))) throw new Error(`Skedari nuk ekziston: ${safe}`);
    return withHandle(this.fs.openFile(full(safe), 'r'), (handle) => handle.readString());
  }

  async readBytes(path: string, length?: number): Promise<Uint8Array> {
    const safe = await this.at(path);
    if (!this.fs.pathExists(full(safe))) throw new Error(`Skedari nuk ekziston: ${safe}`);
    return withHandle(this.fs.openFile(full(safe), 'r'), (handle) =>
      length === undefined ? handle.readData() : handle.readData(length),
    );
  }

  /** Hash-et e kësaj nisjeje, sipas shtegut. Çdo metodë që prek një skedar e harron hash-in e tij. */
  private readonly hashes = new Map<string, Promise<string | null>>();

  /**
   * sha256 i skedarit, i lexuar me copa.
   *
   * Bërthama e verifikon çdo blob në çdo revizion të ri. Rezultati mbahet derisa skedari të ndryshojë ose
   * app-i të rindizet: përndryshe çdo ndryshim në panel do rilexonte të gjithë bibliotekën.
   *
   * Dështimi i leximit nuk refuzohet, se do ta ndalte staging-un në çdo cikël pa e hequr skedarin:
   * - `null` kur pajisja nuk lexon copa kaq të mëdha, por fillimin e lexon. Bërthama kontrollon atëherë
   *   madhësinë dhe bajtat e parë, dhe ekrani nuk mbetet pa përmbajtje;
   * - `UNREADABLE` kur nuk lexohet vetë skedari. Bërthama e fshin dhe e shkarkon sërish.
   */
  async sha256File(path: string): Promise<string | null> {
    const safe = await this.at(path);
    const known = this.hashes.get(safe);
    if (known) return known;
    const hash = this.hashInChunks(safe);
    this.hashes.set(safe, hash);
    return hash;
  }

  private async hashInChunks(safe: string): Promise<string | null> {
    let handle: TizenFileHandle | undefined;
    let offset = 0;
    try {
      handle = this.fs.openFile(full(safe), 'r');
      const size = handle.seek(0, 'END');
      handle.seek(0, 'BEGIN');
      const hash = new Sha256();
      let turnEnds = performance.now() + HASH_TURN_MS;
      while (offset < size) {
        const bytes = handle.readData(Math.min(HASH_PIECE_BYTES, size - offset));
        if (bytes.length === 0) throw new Error('leximi nuk dha asnjë bajt');
        hash.update(bytes);
        offset += bytes.length;
        if (offset < size && performance.now() >= turnEnds) {
          await nextTurn();
          turnEnds = performance.now() + HASH_TURN_MS;
        }
      }
      return hash.finish();
    } catch (error) {
      const weaker = offset === 0 && this.readsHead(safe);
      this.options.log?.(
        `sha256: leximi i «${safe}» u ndal pas ${offset} bajtësh (${describe(error)}); ` +
          (weaker ? 'verifikohen vetëm madhësia dhe bajtat e parë' : 'skedari quhet i prishur'),
      );
      return weaker ? null : UNREADABLE;
    } finally {
      try {
        handle?.close();
      } catch {
        /* hash-i është llogaritur; mbyllja e një leximi nuk ndryshon asgjë në disk */
      }
    }
  }

  /** I njëjti lexim që bën bërthama kur `sha256File` kthen `null`. */
  private readsHead(safe: string): boolean {
    try {
      return withHandle(this.fs.openFile(full(safe), 'r'), (handle) => handle.readData(16).length > 0);
    } catch {
      return false;
    }
  }

  private forgetHash(safe: string): void {
    for (const path of this.hashes.keys()) {
      if (path === safe || path.startsWith(`${safe}/`)) this.hashes.delete(path);
    }
  }

  private writes: Promise<unknown> = Promise.resolve();

  /**
   * Shkrimet kryhen një nga një, në rendin e thirrjes.
   *
   * Bërthama shkruan të njëjtin skedar nga disa vende njëherësh (ora nga heartbeat-i dhe nga manifesti,
   * radha nga luajtja dhe nga dërgimi). `openFile(…, 'w')` i të dytit do e cungonte skedarin e përgatitur
   * ndërsa i pari ende po e zhvendos.
   */
  private inOrder<T>(work: () => Promise<T>): Promise<T> {
    const run = this.writes.then(work, work);
    this.writes = run.catch(() => undefined);
    return run;
  }

  /**
   * `staging/<path>.part` → `flush` (+ `sync` kur ekziston) → `close` → `rename` te `staging/<path>` →
   * `moveFile(…, dosja, overwrite)`.
   *
   * Sado të ikë rryma, rindezja gjen tekstin e vjetër ose të riun, të plotë: `recovered()` e çon në vend
   * një tekst të plotë që mbeti rrugës.
   */
  async writeTextAtomic(path: string, text: string): Promise<void> {
    const safe = assertSafePath(path);
    await this.recovered();
    const write = this.inOrder(() => this.stageAndMove(safe, text));
    const settled = write.catch(() => undefined);
    this.pending.set(safe, settled);
    try {
      await write;
    } finally {
      if (this.pending.get(safe) === settled) this.pending.delete(safe);
    }
  }

  private async stageAndMove(safe: string, text: string): Promise<void> {
    const staged = `${STAGING}/${safe}`;
    const unfinished = `${staged}${UNFINISHED}`;
    try {
      withHandle(this.fs.openFile(full(unfinished), 'w', true), (handle) => {
        handle.writeString(text);
        handle.flush();
        if (typeof handle.sync === 'function') handle.sync();
      });
      await this.drop(staged);
      await this.rename(full(unfinished), nameOf(safe));
    } catch (error) {
      // Teksti mund të jetë një kredencial.
      await this.drop(unfinished).catch(() => undefined);
      throw error instanceof Error ? error : fail('shkrimi', safe, error);
    }
    // Nga këtu teksti i plotë nuk fshihet as kur zhvendosja dështon: mund të jetë kopja e vetme.
    await this.ensureParent(safe);
    await this.moveInto(staged, directoryOf(safe));
    this.forgetHash(safe);
  }

  /** Emri nuk ndryshon. `/` në fund është forma e shembullit zyrtar (`"documents/foo_dir/"`). */
  private async moveInto(from: string, directory: string): Promise<void> {
    await this.callback<void>((resolve, reject) =>
      this.fs.moveFile(full(from), `${full(directory)}/`, true, () => resolve(), reject),
    ).catch((error: unknown) => {
      throw fail('moveFile', `${from} → ${directory}/`, error);
    });
  }

  private async rename(from: string, name: string): Promise<void> {
    await this.callback<void>((resolve, reject) => this.fs.rename(from, name, () => resolve(), reject)).catch(
      (error: unknown) => {
        throw fail('rename', `${from} → ${name}`, error);
      },
    );
  }

  async move(from: string, to: string): Promise<void> {
    const safeFrom = await this.at(from);
    const safeTo = await this.at(to);
    if (!this.fs.pathExists(full(safeFrom))) throw new Error(`Skedari nuk ekziston: ${safeFrom}`);
    if (safeFrom === safeTo) return;
    const hash = this.hashes.get(safeFrom);
    this.forgetHash(safeFrom);
    const source = directoryOf(safeFrom);
    const target = directoryOf(safeTo);
    const name = nameOf(safeTo);
    // `rename` refuzon mbi një emër që ekziston. Fshihet vetëm destinacioni vetë, kurrë një skedar tjetër
    // me të njëjtin emër te dosja e burimit.
    if (source === target) await this.drop(safeTo);
    if (nameOf(safeFrom) !== name) await this.rename(full(safeFrom), name);
    if (source !== target) {
      await this.ensureParent(safeTo);
      await this.moveInto(source === '' ? name : `${source}/${name}`, target);
    }
    // Bajtat nuk ndryshuan: blob-i trashëgon hash-in e `.part`-it, dhe nuk lexohet dy herë.
    this.forgetHash(safeTo);
    if (hash) this.hashes.set(safeTo, hash);
  }

  private async ensureParent(safe: string): Promise<void> {
    const parent = directoryOf(safe);
    if (parent) await this.makeDirectory(parent);
  }

  /**
   * Fshirja e diçkaje që nuk ekziston nuk është gabim — si te adapterat e LG-së.
   *
   * `staging/` pastrohet i pari: një shkrim i dështuar mund ta ketë lënë atje tekstin, dhe nisja tjetër do
   * e ringjallte vlerën e fshirë.
   */
  async remove(path: string, recursive = false): Promise<void> {
    const safe = await this.at(path);
    await this.drop(`${STAGING}/${safe}`, true);
    await this.drop(safe, recursive);
  }

  private async drop(safe: string, recursive = false): Promise<void> {
    const target = full(safe);
    this.forgetHash(safe);
    if (!this.fs.pathExists(target)) return;
    await this.callback<void>((resolve, reject) => {
      if (this.fs.isDirectory(target)) {
        this.fs.deleteDirectory(target, recursive, () => resolve(), reject);
      } else {
        this.fs.deleteFile(target, () => resolve(), reject);
      }
    }).catch((error: unknown) => {
      // Nga dy thirrje njëherësh, e dyta merr `NotFoundError`: e fshiu tashmë e para.
      if (!this.fs.pathExists(target)) return;
      throw fail('fshirja', safe, error);
    });
  }

  /** Emrat e drejtpërdrejtë, të renditur, pa `.part`. Dosje që nuk ekziston → listë bosh. */
  async list(path: string): Promise<string[]> {
    const names = await this.names(await this.at(path));
    return names.filter((name) => !name.endsWith('.part')).sort();
  }

  private async names(directory: string): Promise<string[]> {
    if (!this.fs.pathExists(full(directory))) return [];
    return this.callback<string[]>((resolve, reject) =>
      this.fs.listDirectory(full(directory), (found) => resolve(found), reject),
    ).catch((error: unknown) => {
      throw fail('listDirectory', directory, error);
    });
  }

  /**
   * Hapësira e lirë e njësisë së brendshme, nga `tizen.systeminfo` (`STORAGE`).
   *
   * `null` kur platforma nuk e thotë, dhe atëherë bërthama bie te buxheti i konfiguruar dhe e raporton
   * si `ASSUMED` (LG-007). Një numër i trilluar do ishte më i keq se mungesa.
   */
  async freeSpaceBytes(): Promise<number | null> {
    await this.recovered();
    const systeminfo = this.tizen.systeminfo;
    if (!systeminfo) return null;
    try {
      const units = await this.callback<Array<{ type: string; availableCapacity: number; isRemovable: boolean }>>(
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
   * A e luan `<video>` këtë adresë në TV është pyetja 5 e SAM-002. Te TV-ja, me `localMedia: false`,
   * bërthama nuk vjen kurrë këtu (`mediaSrcFor` kthen URL-në e largët); nëse vjen, refuzohet me emër.
   */
  async mediaSrc(path: string): Promise<string> {
    if (!this.options.localMedia) {
      throw new UnsupportedByPlatformError(
        'Luajtja nga skedar lokal',
        'kjo pajisje Samsung deklaron `localMedia: false` derisa SAM-002 ta provojë në TV.',
      );
    }
    return this.fs.toURI(full(await this.at(path)));
  }

  /**
   * Shkarkim drejt në disk me `tizen.download`, me header-at (token-i) te `httpHeader`.
   *
   * Bajtat nuk kalojnë nëpër JS, si `Storage.copyFile` i SCAP-it te LG-ja. Tri gjëra që nuk lihen te
   * fati:
   * - **destinacioni fshihet më parë.** Menaxheri i shkarkimeve mund ta riemërtojë skedarin kur emri
   *   ekziston (`emri(1)`); ndaj, nëse emri i kthyer nga `oncompleted` ndryshon, skedari merr prapë
   *   emrin e kërkuar;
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
    const safe = await this.at(path);
    const manager = this.tizen.download;
    const Request = this.tizen.DownloadRequest;
    if (!manager || !Request) {
      throw new UnsupportedByPlatformError('Shkarkimi i medias në disk', '`tizen.download` mungon në këtë pajisje.');
    }
    const fileName = nameOf(safe);
    await this.ensureParent(safe);
    await this.drop(safe);

    const stallMs = this.options.downloadStallMs ?? DEFAULT_DOWNLOAD_STALL_MS;
    const destination = full(directoryOf(safe));
    let completedName: string;
    try {
      completedName = await new Promise<string>((resolve, reject) => {
        let id = -1;
        let settled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const arm = (): void => {
          // Referenca nuk thotë që callback-et vijnë gjithmonë pas `start`: afati nuk vihet pas një fundi.
          if (settled) return;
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
          settled = true;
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
          if (id < 0) {
            // Pa rrjet, `start` kthen -1. Asnjë callback nuk premtohet, ndaj nuk pritet afati i ngecjes.
            reject(new Error('menaxheri i shkarkimeve nuk e nisi (-1): nuk ka rrjet'));
            return;
          }
          arm();
        } catch (error) {
          done();
          reject(new Error(describe(error)));
        }
      });
    } catch (error) {
      await this.drop(safe).catch(() => undefined);
      throw fail('tizen.download', safe, error);
    }

    if (completedName !== fileName) {
      // Emri vjen nga menaxheri i shkarkimeve (p.sh. `aa.part(1)`), jo nga rrjeti: kllapat nuk
      // kalojnë `assertSafePath`, ndaj pranohet vetëm si emër i thjeshtë, pa `/` dhe pa `..`.
      if (completedName === '' || completedName === '.' || completedName === '..' || completedName.includes('\\')) {
        throw new Error(`tizen.download ktheu një emër të papranueshëm: «${completedName}»`);
      }
      const renamed = `${destination}/${completedName}`;
      try {
        await this.drop(safe);
        await this.rename(renamed, fileName);
      } catch (error) {
        // `aa.part(1)` nuk mbaron me `.part`, pra `list()` do ta tregonte: nuk lihet jetim.
        await this.callback<void>((resolve, reject) => this.fs.deleteFile(renamed, () => resolve(), reject)).catch(
          () => undefined,
        );
        throw error;
      }
    }
    this.forgetHash(safe);
    if (!this.fs.pathExists(full(safe))) {
      throw new Error(`tizen.download raportoi sukses, por «${safe}» nuk ekziston`);
    }
  }
}
