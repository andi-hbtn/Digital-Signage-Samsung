import { createFakeTizen, fakeAppCommon, type FakeDisk } from '../../tests/fake-tizen.js';

/**
 * Ana e faqes e simulatorit: injektohet para player-it, në vend të platformës Samsung.
 *
 * `tizen` është i njëjti i remi që përdorin testet, pra i njëjti lexim i referencës. Vetëm disku dhe
 * shkarkimi janë të vërtetë: skedarët rrinë te një dosje e kompjuterit (`world.mjs`), që motori i videos t'i
 * hapë si `file:///…` dhe që të mbijetojnë kur shfletuesi vritet.
 *
 * Regjistruesi lexon 40 herë në sekondë se çfarë **pikturohet** te qendra e çdo zone. Nuk e di si e ndërton
 * player-i faqen: merr elementet nga sipër poshtë dhe ndalet te i pari që ka piksela.
 */
interface SimulatorConfig {
  /** Serveri i diskut, p.sh. `http://127.0.0.1:41234`. */
  disk: string;
  /** Dosja e vërtetë që mban `wgt-private`. */
  root: string;
  zones: number;
  oldEngine: boolean;
}
declare const __SIMULATOR__: SimulatorConfig;

/** Çfarë sheh shikuesi në një pikë. `black`: një `<video>` pa kuadër, i pambuluar — «dritarja e zezë». */
export interface Seen {
  paints: 'video' | 'image' | 'background' | 'black' | 'nothing';
  src?: string;
  time?: number;
  paused?: boolean;
}
export interface Sample {
  t: number;
  zones: Seen[];
  /** Sa `<video>` mbajnë burim: aq dekodera kërkon player-i. */
  decoders: number;
  /** Imazhe të dukshme që nuk u ngarkuan: në ekran del ikona e shfletuesit. */
  broken: string[];
}

const config = __SIMULATOR__;

/**
 * Chromium 53 (webOS 4.0/4.1; Tizen-i më i vjetër i mbështetur ka 63): funksionet që erdhën më vonë hiqen, dhe stilet
 * që ai i injoron hiqen nga teksti i tyre. Sintaksën e kontrollon `check:syntax`; kjo provon se player-i **punon**.
 */
function pretendOldEngine(): void {
  const later: Array<[object, string[]]> = [
    [Object, ['entries', 'values', 'fromEntries', 'getOwnPropertyDescriptors', 'hasOwn', 'groupBy']],
    [Array.prototype, ['flat', 'flatMap', 'at', 'findLast', 'findLastIndex', 'toSorted', 'toReversed', 'toSpliced', 'with', 'values']],
    [String.prototype, ['padStart', 'padEnd', 'trimStart', 'trimEnd', 'replaceAll', 'matchAll', 'at']],
    [Promise, ['allSettled', 'any', 'withResolvers', 'try']],
    [Promise.prototype, ['finally']],
    [Element.prototype, ['append', 'prepend', 'before', 'after', 'replaceWith', 'replaceChildren', 'toggleAttribute']],
    [Intl.DateTimeFormat.prototype, ['formatToParts', 'formatRange']],
    [window, ['structuredClone', 'queueMicrotask', 'AbortController', 'ResizeObserver', 'globalThis', 'TransformStream']],
    [Crypto.prototype, ['randomUUID']],
  ];
  for (const [owner, names] of later) for (const name of names) Reflect.deleteProperty(owner, name);

  const unknownStyles = /(^|[;"'\s])(?:inset|gap|row-gap|aspect-ratio|place-items|place-content)\s*:[^;"']*;?|(^|[;"'\s])[\w-]+\s*:\s*(?:min|max|clamp)\([^;"']*;?/g;
  const forget = (text: string): string => text.replace(unknownStyles, '$1$2');
  for (const [owner, name] of [[CSSStyleDeclaration.prototype, 'cssText'], [Element.prototype, 'innerHTML']] as const) {
    const own = Object.getOwnPropertyDescriptor(owner, name);
    Object.defineProperty(owner, name, { ...own, set(value: string) { own?.set?.call(this, forget(value)); } });
  }
}

/** Thirrje sinkrone, si vetë API-ja e skedarëve e Tizen-it. */
function call(method: string, route: string, body?: Uint8Array<ArrayBuffer>): string {
  const request = new XMLHttpRequest();
  request.open(method, config.disk + route, false);
  request.overrideMimeType('text/plain; charset=x-user-defined');
  request.send(body ?? null);
  if (request.status !== 200) throw new Error(`${method} ${route}: ${String(request.status)}`);
  return request.responseText;
}
const at = (kind: 'file' | 'dir', path: string): string => `/disk/${kind}?path=${encodeURIComponent(path)}`;

/** Emrat mbahen në kujtesë; përmbajtja lexohet nga disku kur kërkohet. */
class DiskFiles extends Map<string, Uint8Array> {
  private last: { path: string; bytes: Uint8Array } | null = null;

  /** Skedari ekziston në disk, pa u lexuar: lista e nisjes, shkarkimet dhe zhvendosjet. */
  note(path: string): void {
    if (this.last?.path === path) this.last = null;
    super.set(path, new Uint8Array());
  }
  forget(path: string): void {
    if (this.last?.path === path) this.last = null;
    super.delete(path);
  }
  override get(path: string): Uint8Array | undefined {
    if (!this.has(path)) return undefined;
    if (this.last?.path !== path) {
      const text = call('GET', at('file', path));
      const bytes = new Uint8Array(text.length);
      for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index) & 0xff;
      this.last = { path, bytes };
    }
    return this.last.bytes;
  }
  override set(path: string, bytes: Uint8Array): this {
    call('PUT', at('file', path), new Uint8Array(bytes));
    super.set(path, new Uint8Array());
    this.last = { path, bytes };
    return this;
  }
  override delete(path: string): boolean {
    if (!this.has(path)) return false;
    call('DELETE', at('file', path));
    this.forget(path);
    return true;
  }
}

class DiskDirs extends Set<string> {
  note(path: string): void {
    super.add(path);
  }
  override add(path: string): this {
    if (!this.has(path)) call('PUT', at('dir', path));
    return super.add(path);
  }
  override delete(path: string): boolean {
    if (this.has(path)) call('DELETE', at('dir', path));
    return super.delete(path);
  }
}

const files = new DiskFiles();
const dirs = new DiskDirs();
const disk: FakeDisk = {
  files,
  dirs,
  relocate(from, to) {
    call('POST', `/disk/move?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    files.forget(from);
    files.note(to);
  },
};
const listing = JSON.parse(call('GET', '/disk')) as { files: string[]; dirs: string[] };
for (const path of listing.dirs) dirs.note(path);
for (const path of listing.files) files.note(path);

const { api } = createFakeTizen(undefined, undefined, disk);
api.filesystem.toURI = (path) => `file://${encodeURI(`${config.root}/${path}`)}`;

/** Shkarkimi bëhet nga serveri i simulatorit, jashtë faqes, si menaxheri i shkarkimeve i platformës. */
const canceled = new Set<number>();
let nextDownload = 1;
api.download = {
  start(request, callback) {
    const id = nextDownload;
    nextDownload += 1;
    const directory = request.destination ?? 'downloads';
    fetch(`${config.disk}/download`, {
      method: 'POST',
      body: JSON.stringify({ url: request.url, headers: request.httpHeader ?? {}, directory, name: request.fileName ?? 'download' }),
    })
      .then(async (response) => (await response.json()) as { name?: string; bytes?: number; error?: string })
      .then(({ name, bytes = 0, error }) => {
        if (canceled.has(id)) return;
        if (name === undefined) {
          callback?.onfailed?.(id, { name: 'NetworkError', message: error ?? 'pa arsye' });
          return;
        }
        dirs.note(directory);
        files.note(`${directory}/${name}`);
        callback?.onprogress?.(id, bytes, bytes);
        callback?.oncompleted?.(id, `${config.root}/${directory}/${name}`);
      })
      .catch((error: unknown) => callback?.onfailed?.(id, { name: 'UnknownError', message: String(error) }));
    return id;
  },
  cancel(id) {
    canceled.add(id);
  },
};

const screenSaverCalls: number[] = [];
const samples: Sample[] = [];
if (config.oldEngine) pretendOldEngine();
Object.assign(window, {
  tizen: api,
  webapis: {
    productinfo: { getRealModel: () => 'SIMULATOR', getModel: () => 'SIMULATOR', getFirmware: () => 'nuk është TV' },
    appcommon: fakeAppCommon(screenSaverCalls),
  },
  /** Lexohet nga `simulate.mjs` përmes DevTools. `take` jep mostrat e reja dhe i heq nga kujtesa. */
  simulator: { take: () => samples.splice(0), screenSaverCalls },
});

function paintsBackground(element: Element): boolean {
  const style = getComputedStyle(element);
  return style.backgroundImage !== 'none' || !/^(transparent|rgba\(\d+, \d+, \d+, 0\))$/.test(style.backgroundColor);
}

/**
 * Videot që kanë vizatuar një kuadër të burimit të tyre. Në kthesën e një `loop`-i `readyState` bie për 7–16 ms, por
 * ekrani mban kuadrin e fundit: 139 kapje në 38 kthesa, asnjë e errët (2026-12-19). Një burim i ri nis nga e para.
 */
const painted = new WeakSet<EventTarget>();
document.addEventListener('emptied', ({ target }) => void (target && painted.delete(target)), true);

function seenAt(x: number, y: number): Seen {
  for (const element of document.elementsFromPoint(x, y)) {
    if (element instanceof HTMLVideoElement) {
      if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) painted.add(element);
      const shows = element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA || (element.seeking && painted.has(element));
      return { paints: shows ? 'video' : 'black', src: element.currentSrc || element.src, time: element.currentTime, paused: element.paused };
    }
    if (element instanceof HTMLImageElement) {
      // Një imazh pa piksela nuk fsheh asgjë: shihet ajo që është poshtë tij.
      if (element.complete && element.naturalWidth > 0) return { paints: 'image', src: element.currentSrc || element.src };
    } else if (paintsBackground(element)) {
      return { paints: 'background' };
    }
  }
  return { paints: 'nothing' };
}

setInterval(() => {
  const zones: Seen[] = [];
  for (let index = 0; index < config.zones; index += 1) {
    zones.push(seenAt(((index + 0.5) / config.zones) * window.innerWidth, window.innerHeight / 2));
  }
  const broken = Array.from(document.images).filter((image) => image.complete && image.naturalWidth === 0 && image.offsetWidth > 0 && image.hasAttribute('src'));
  samples.push({ t: Date.now(), zones, decoders: document.querySelectorAll('video[src]').length, broken: broken.map((image) => image.src) });
}, 25);
