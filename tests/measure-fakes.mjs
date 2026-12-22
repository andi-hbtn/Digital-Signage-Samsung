import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { createFakeLocalStorage, createFakeTizen, fakeAppCommon } from './fake-tizen.ts';

/**
 * Bota e rreme ku ekzekutohet `measure/sam002/measure.js` në Node: ora, DOM-i, XHR-ja mbi `fetch`-un e
 * vërtetë, `tizen`, AVPlay. Ajo që provohet është **rrjedha dhe leximi i përgjigjeve**; çfarë bën një TV
 * e mat vetëm TV-ja.
 */
export const measureDir = new URL('../measure/sam002/', import.meta.url);
const code = readFileSync(new URL('measure.js', measureDir), 'utf8');
const html = readFileSync(new URL('index.html', measureDir), 'utf8');
export const htmlIds = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
/** Klasat e faqes, që testi të shohë nëse matësi i fshin. */
const pageClasses = new Map([...html.matchAll(/\sid="([^"]+)" class="([^"]*)"/g)].map((match) => [match[1], match[2]]));

const agent = (tizen, engine) =>
  `Mozilla/5.0 (SMART-TV; LINUX; Tizen ${tizen}) AppleWebKit/537.36 (KHTML, like Gecko) ${engine}/${tizen} TV Safari/537.36`;
/**
 * Agjentët zyrtarë të TV-ve: https://developer.samsung.com/smarttv/develop/guides/fundamentals/retrieving-platform-information.html
 * (lexuar më 2026-12-20). Asnjëri nuk e shkruan fjalën `Chrome`, dhe Tizen 5.0 nuk e jep fare numrin e motorit.
 */
export const OFFICIAL_AGENTS = [
  ['10.0', agent('10.0', '130.0.6723.116'), 130],
  ['9.0', agent('9.0', '120.0.6099.5'), 120],
  ['8.0', agent('8.0', '108.0.5359.1'), 108],
  ['7.0', agent('7.0', '94.0.4606.31'), 94],
  ['6.5', agent('6.5', '85.0.4183.93'), 85],
  ['6.0', agent('6.0', '76.0.3809.146'), 76],
  ['5.5', agent('5.5', '69.0.3497.106.1'), 69],
  ['5.0', agent('5.0', 'Version'), 63],
];
const agentOf = (tizen) => OFFICIAL_AGENTS.find(([version]) => version === tizen)[1];

/**
 * `tizen.keymanager` sipas referencës: `saveData` përgjigjet më vonë, të tjerat në vend. Çfarë ndodh kur emri ekziston
 * referenca nuk e thotë, ndaj provohen të tria: `mbishkruan`, `refuzon`, dhe `hesht` (thotë «po» dhe mban të vjetrën).
 */
export function createFakeKeyManager({ onExisting = 'mbishkruan' } = {}) {
  const values = new Map();
  let later = (fn) => fn();
  const missing = (name) => Object.assign(new Error(`nuk ekziston: ${name}`), { name: 'NotFoundError' });
  return {
    values,
    setDefer(next) {
      later = next;
    },
    api: {
      saveData(name, data, password, ok, fail) {
        later(() => {
          if (values.has(name) && onExisting === 'refuzon') {
            fail({ name: 'UnknownError', message: 'alias ekziston' });
            return;
          }
          if (!values.has(name) || onExisting === 'mbishkruan') values.set(name, data);
          ok();
        });
      },
      getData({ name }) {
        if (!values.has(name)) throw missing(name);
        return values.get(name);
      },
      removeData({ name }) {
        if (!values.delete(name)) throw missing(name);
      },
    },
  };
}

/** Matësi si modul, për funksionet e pastra dhe hapat një nga një. */
export function loadMeasure() {
  const context = createContext({ module: { exports: {} } });
  runInContext(code, context);
  return context.module.exports;
}

/**
 * Ora virtuale. Një `setTimeout` i provës nuk pret: koha hidhet te kohëmatësi i radhës, por vetëm kur
 * asnjë kërkesë HTTP nuk është në ajër. Kështu suita e plotë (~10 min në TV) zgjat fraksion sekonde, dhe
 * një ngadalësim i kompjuterit nuk e kthen një përgjigje të saktë në «timeout».
 */
export function createClock(start = Date.UTC(2026, 11, 18, 9)) {
  let time = start;
  let seq = 0;
  let pending = 0;
  let scheduled = false;
  let queue = [];
  const pump = () => {
    if (pending > 0 || queue.length === 0) return;
    queue.sort((a, b) => a.at - b.at || a.id - b.id);
    const next = queue.shift();
    time = Math.max(time, next.at);
    next.fn();
    schedule();
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    setImmediate(() => {
      scheduled = false;
      pump();
    });
  };
  return {
    now: () => time,
    advance(ms) {
      time += ms;
    },
    setTimeout(fn, ms) {
      seq += 1;
      queue.push({ id: seq, at: time + Math.max(0, ms || 0), fn });
      schedule();
      return seq;
    },
    clearTimeout(id) {
      queue = queue.filter((timer) => timer.id !== id);
    },
    /** I/O i vërtetë: ora rri në vend derisa të mbarojë, bashkë me callback-et që e vazhdojnë. */
    track(promise) {
      pending += 1;
      return promise.finally(() => {
        pending -= 1;
        schedule();
      });
    },
  };
}

/** `env` për një hap të vetëm: `tizen`-i i rremë, ora virtuale, dhe çdo shkrim në ekran i regjistruar. */
export function createStepEnv({ download, store = createFakeLocalStorage(), config = {}, XHR = null, webapis = {}, keys = null, network = 'WIFI' } = {}) {
  const clock = createClock();
  const fake = createFakeTizen(download, (fn) => {
    clock.setTimeout(fn, 0);
  });
  const answers = {};
  if (keys) {
    fake.api.keymanager = keys.api;
    keys.setDefer((fn) => clock.setTimeout(fn, 0));
  }
  const readProperty = fake.api.systeminfo.getPropertyValue;
  fake.api.systeminfo.getPropertyValue = (property, ok, fail) => {
    if (property === 'NETWORK') ok({ networkType: network });
    else readProperty(property, ok, fail);
  };
  const env = {
    config: { serverUrl: 'http://laptop.local:8099', downloadMB: 1, ...config },
    runId: 'rprove',
    report: { runId: 'rprove', mode: 'plote', results: {}, log: [] },
    window: {},
    doc: null,
    tizen: fake.api,
    webapis,
    store: store.api,
    XHR,
    fetch: null,
    later: (fn, ms) => clock.setTimeout(fn, ms),
    clear: (id) => clock.clearTimeout(id),
    now: () => clock.now(),
    state: { serverOk: true },
    exitRequested: false,
    exits: 0,
    exit() {
      env.exits += 1;
    },
    log: (line) => env.report.log.push(line),
    ui: {
      status: () => {},
      answer: (question, text, kind) => {
        answers[question] = { text, kind };
      },
    },
  };
  return { env, fake, clock, store, answers };
}

/** Një XHR që u përgjigjet rrugëve nga një tabelë, dhe regjistron çfarë u dërgua. */
export function tableXhr(routes) {
  const sent = [];
  class TableXhr {
    headers = {};
    open(method, url) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(name, value) {
      this.headers[name] = value;
    }
    send(body) {
      sent.push({ method: this.method, url: this.url, headers: this.headers, body });
      const path = this.url.replace(/^http:\/\/[^/]+/, '').split('?')[0];
      const answer = routes[path];
      if (answer === undefined) {
        this.status = 0;
        this.onerror?.();
        return;
      }
      this.status = 200;
      this.responseText = typeof answer === 'string' ? answer : JSON.stringify(answer);
      this.onload?.();
    }
  }
  return { XHR: TableXhr, sent };
}

/**
 * TV-ja e tërë, për rrjedhën nga `start` deri te raporti në disk.
 *
 * `engine` përshkruan sjelljen e platformës që matësi duhet ta raportojë saktë: a zbatohet CORS-i, sa
 * video luajnë bashkë, a e përcjell menaxheri i shkarkimeve `Authorization`-in.
 */
export function createTv({ base, config = {}, engine = {}, fake = createFakeTizen(), store = createFakeLocalStorage(), keys = createFakeKeyManager(), duid = 'ABCDEF12345678' }) {
  const { enforceCors = false, decoders = 2, stripsAuthorization = false, screenSaver = 'ok', needsExtension = false, network = 'WIFI', imageDecode = true } = engine;
  const clock = createClock();
  fake.setDefer((fn) => {
    clock.setTimeout(fn, 0);
  });
  keys.setDefer((fn) => clock.setTimeout(fn, 0));
  const elements = new Map();
  const playing = new Set();
  const tv = { clock, fake, store, keys, elements, exits: 0, keydown: null, downloads: [], errors: [], screenSaver: [], photoMarks: [] };
  const listeners = {};

  const element = (id) => {
    if (!elements.has(id)) {
      elements.set(id, {
        id,
        textContent: '…',
        className: pageClasses.get(id) ?? '',
        children: [],
        appendChild(child) {
          this.children.push(child);
        },
        removeChild(child) {
          this.children = this.children.filter((one) => one !== child);
        },
      });
    }
    return elements.get(id);
  };

  class FakeVideo {
    style = {};
    listeners = {};
    error = null;
    readyState = 0;
    duration = 20;
    startedAt = null;
    /** Si te LG 55NANO763QA: numëruesi ekziston dhe rri te 0 ndërsa videoja luan. */
    webkitDecodedFrameCount = 0;
    setAttribute() {}
    addEventListener(type, fn) {
      this.listeners[type] = fn;
    }
    removeAttribute() {
      this.src = '';
    }
    canPlayType(type) {
      return /avc1|hvc1/.test(type) ? 'probably' : '';
    }
    play() {
      // Vetëm një rrugë pa skemë («/opt/…») refuzohet, si një shteg që motori nuk e njeh.
      const unnamed = needsExtension && /^file:.*\/[^/.]+$/.test(this.src);
      if (!/^(https?|file|blob):/.test(this.src) || unnamed) {
        this.error = { code: 4 };
        this.listeners.error?.();
        return Promise.reject(Object.assign(new Error('src i panjohur'), { name: 'NotSupportedError' }));
      }
      if (playing.size >= decoders) return Promise.resolve();
      playing.add(this);
      this.startedAt = clock.now();
      this.readyState = 4;
      return Promise.resolve();
    }
    pause() {
      playing.delete(this);
      this.startedAt = null;
    }
    load() {}
    get currentTime() {
      return this.startedAt === null ? 0 : ((clock.now() - this.startedAt) / 1000) % this.duration;
    }
  }

  /** Fotot 12 MP kanë përmasat e tyre; `decode()` ekziston vetëm te një motor që e ka (`imageDecode`). */
  class FakeImage {
    style = {};
    constructor() {
      if (imageDecode) this.decode = () => new Promise((resolve) => clock.setTimeout(resolve, 40));
    }
    set src(url) {
      const photo = /foto-12mp/.test(url);
      // Gjurma e provës duhet të jetë shkruar para se foto të nisë.
      if (photo) tv.photoMarks.push(store.api.getItem('sam002.foto12mp'));
      clock.setTimeout(() => {
        if (url.endsWith('.avif')) {
          this.onerror();
          return;
        }
        this.naturalWidth = photo ? 4000 : 1920;
        this.naturalHeight = photo ? 3000 : 1080;
        this.onload();
      }, 10);
    }
    removeAttribute() {}
  }

  const originHeaders = { Origin: 'file://' };
  const checkedFetch = async (url, options) => {
    const nonSimple = Object.keys(options.headers ?? {}).some((name) => !/^(content-type|accept)$/i.test(name)) ||
      /json/.test(options.headers?.['Content-Type'] ?? '');
    if (enforceCors && nonSimple) {
      const preflight = await fetch(url, { method: 'OPTIONS', headers: { ...originHeaders, 'Access-Control-Request-Method': options.method } });
      if (!preflight.headers.get('access-control-allow-origin')) throw new TypeError('CORS');
    }
    const response = await fetch(url, { ...options, headers: { ...options.headers, ...originHeaders } });
    if (enforceCors && !response.headers.get('access-control-allow-origin')) throw new TypeError('CORS');
    return response;
  };

  class FetchXhr {
    headers = {};
    open(method, url) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(name, value) {
      this.headers[name] = value;
    }
    send(body) {
      const exchange = async () => {
        let response;
        let text;
        try {
          response = await checkedFetch(this.url, { method: this.method, headers: this.headers, body: body ?? undefined });
          text = await response.text();
        } catch {
          this.status = 0;
          this.onerror?.();
          return;
        }
        this.status = response.status;
        this.responseText = text;
        this.onload?.();
      };
      // Një përjashtim nga callback-u i matësit është defekt i matësit: regjistrohet dhe e rrëzon testin.
      clock.track(exchange()).catch((error) => tv.errors.push(error));
    }
  }

  let avplayStart = null;
  const webapis = {
    productinfo: {
      getVersion: () => '1.0',
      getDuid: () => duid,
      getRealModel: () => 'QE55Q60D',
      getModel: () => '24_PONTUSM_QTV',
      getModelCode: () => 'QE55Q60DAUXXH',
      getFirmware: () => 'T-PTMDEUC-1234',
    },
    avplay: {
      open: (url) => {
        if (!/^(https?|file):/.test(url)) throw Object.assign(new Error('url'), { name: 'PLAYER_ERROR_INVALID_URI' });
      },
      setListener: () => {},
      setDisplayRect: () => {},
      prepareAsync: (ok) => clock.setTimeout(ok, 300),
      play: () => {
        avplayStart = clock.now();
      },
      getCurrentTime: () => (avplayStart === null ? 0 : clock.now() - avplayStart),
      getState: () => 'PLAYING',
      stop: () => {
        avplayStart = null;
      },
      close: () => {},
    },
    appcommon: screenSaver === 'mungon' ? undefined : fakeAppCommon(tv.screenSaver, (fn) => clock.setTimeout(fn, 5), screenSaver),
  };

  const tizen = {
    ...fake.api,
    // Rrugët e paketës së matësit: ajo e `oncompleted` dhe ajo e `toURI` përputhen, si në një TV të vërtetë.
    filesystem: {
      ...fake.api.filesystem,
      toURI: (path) => `file:///opt/usr/home/owner/apps_rw/ABSMatje02/data/${path.replace(/^wgt-private\//, '')}`,
    },
    application: {
      getCurrentApplication: () => ({
        exit: () => {
          tv.exits += 1;
        },
        getRequestedAppControl: () => ({ appControl: { operation: 'http://tizen.org/appcontrol/operation/default', uri: '' } }),
      }),
    },
    systeminfo: {
      ...fake.api.systeminfo,
      getPropertyValue(property, ok, fail) {
        if (property === 'BUILD') ok({ manufacturer: 'Samsung Electronics', model: 'QE55Q60D', buildVersion: 'T-PTMDEUC-1234' });
        else if (property === 'NETWORK') ok({ networkType: network });
        else fake.api.systeminfo.getPropertyValue(property, ok, fail);
      },
      getTotalMemory: () => 1920 * 1048576,
      getAvailableMemory: () => 700 * 1048576,
    },
    keymanager: keys.api,
    /** Shkarkim i vërtetë nga serveri i provës, me header-at e kërkesës, në skedarët e `tizen`-it të rremë. */
    download: {
      start(request, callbacks) {
        const id = tv.downloads.length + 1;
        tv.downloads.push(request);
        const headers = stripsAuthorization ? {} : request.httpHeader ?? {};
        const transfer = async () => {
          let bytes;
          try {
            const response = await fetch(request.url, { headers });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            bytes = new Uint8Array(await response.arrayBuffer());
          } catch (error) {
            callbacks.onfailed(id, { name: 'NetworkError', message: error.message });
            return;
          }
          fake.files.set(`${request.destination}/${request.fileName}`, bytes);
          clock.advance(1500);
          callbacks.onprogress(id, bytes.length, bytes.length);
          callbacks.oncompleted(id, `/opt/usr/home/owner/apps_rw/ABSMatje02/data/${request.destination.replace('wgt-private/', '')}/${request.fileName}`);
        };
        clock.track(transfer()).catch((error) => tv.errors.push(error));
        return id;
      },
      cancel() {},
    },
  };

  class ClockDate extends Date {
    constructor(...args) {
      super(...(args.length > 0 ? args : [clock.now()]));
    }
    static now() {
      return clock.now();
    }
  }

  const document = {
    getElementById: (id) => (htmlIds.includes(id) ? element(id) : null),
    createElement: (tag) => (tag === 'video' ? new FakeVideo() : {}),
    hidden: false,
    addEventListener: (type, fn) => {
      if (type === 'keydown') tv.keydown = fn;
      else listeners[type] = fn;
    },
  };
  const context = createContext({
    document,
    addEventListener: (type, fn) => {
      listeners[type] = fn;
    },
    navigator: { userAgent: agentOf('8.0'), language: 'sq', onLine: network !== 'NONE' },
    performance: { memory: { usedJSHeapSize: 12 * 1048576, totalJSHeapSize: 20 * 1048576, jsHeapSizeLimit: 512 * 1048576 } },
    location: { href: 'file:///opt/usr/apps/ABSMatje02/res/wgt/index.html', origin: 'file://' },
    screen: { width: 1920, height: 1080 },
    innerWidth: 1920,
    innerHeight: 1080,
    devicePixelRatio: 1,
    localStorage: store.api,
    XMLHttpRequest: FetchXhr,
    fetch: (url) => clock.track(checkedFetch(url, { method: 'GET' })),
    setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
    clearTimeout: (id) => clock.clearTimeout(id),
    Date: ClockDate,
    Image: FakeImage,
    HTMLVideoElement: FakeVideo,
    Blob,
    URL: { createObjectURL: () => 'blob:null/1', revokeObjectURL: () => {} },
    MediaSource: { isTypeSupported: (type) => /avc1/.test(type) },
    tizen,
    webapis,
  });
  runInContext(code, context);
  context.SAM002_CONFIG = { serverUrl: base, apiUrl: '', downloadMB: 1, fillMaxMB: 20, fillReserveMB: 1024, fillFallbackMB: 10, maxVideos: 4, ...config };

  tv.status = () => element('gjendja').textContent;
  tv.text = (question) => element(`pergjigja-${question}`).textContent;
  tv.press = (keyCode) => tv.keydown({ keyCode });
  tv.setHidden = (hidden) => {
    document.hidden = hidden;
    listeners.visibilitychange();
  };
  tv.setFocus = (focused) => listeners[focused ? 'focus' : 'blur']();
  /** Pret derisa kushti të bëhet i vërtetë: për punën që matësi e nis vetë, pa ndryshuar gjendjen. */
  tv.until = async (ready, what, timeoutMs = 10_000) => {
    const deadline = performance.now() + timeoutMs;
    while (!ready()) {
      if (performance.now() > deadline) throw new Error(`nuk ndodhi: ${what}`);
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  /** Nis app-in dhe pret derisa gjendja të përputhet. Kufiri është kohë reale: ora virtuale nuk ngec vetë. */
  tv.start = () => {
    runInContext('SAM002.start(this, SAM002_CONFIG)', context);
    return tv;
  };
  tv.waitFor = async (pattern, timeoutMs = 10_000) => {
    const deadline = performance.now() + timeoutMs;
    while (!pattern.test(tv.status())) {
      if (performance.now() > deadline) throw new Error(`«${tv.status()}» nuk u bë ${pattern}`);
      await new Promise((resolve) => setImmediate(resolve));
    }
    return tv;
  };
  return tv;
}
