/*
 * SAM-002: matësi i TV-së Samsung. Njëmbëdhjetë pyetjet e `tasks/P0/SAM-002.md`, me numra, në ekran dhe në
 * një raport JSON që dërgohet te serveri i provës (`npm run measure:server`) pas çdo hapi.
 *
 * Dy rregulla, të njëjtat si te matësi i LG-002:
 *
 * 1. **ES5, pa build.** Skedari ngarkohet ashtu siç është. Çdo shtresë mes burimit dhe TV-së është
 *    një vend ku matja gënjen. `npm run package:measure` e refuzon paketën kur një `.js` nuk lexohet
 *    si ES5.
 * 2. **Matësi nuk përdor asgjë që mat.** Pyetja 9 pyet për `Promise`, `fetch`, `Object.assign` e të
 *    tjera. Po t'i përdorte vetë, mungesa e tyre do e rrëzonte app-in para përgjigjes, dhe rrëzimi do
 *    lexohej «TV-ja nuk e mban app-in», jo «API-ja mungon». Ndaj kudo callback-e dhe `var`.
 *
 * Thirrjet e Tizen-it janë **ato të adapterit** (`src/platform/tizen/storage.ts`): `openFile`,
 * `moveFile(…, overwrite)`, `DownloadRequest` me destinacion nën `wgt-private/…`, `STORAGE` me njësinë
 * `INTERNAL`. Kështu çdo përgjigje këtu u përgjigjet drejtpërdrejt pyetjeve që `tizen-api.ts` i mban
 * `UNRESOLVED`.
 *
 * Nisja e parë pas instalimit ekzekuton suitën e plotë. Nisjet e tjera bëjnë vetëm pjesën e shpejtë
 * (identiteti, nisja, mbijetesa e skedarëve), që një rindezje me «Autorun Last App» të regjistrohet
 * pa mbushur diskun përsëri. OK = suita e plotë, Poshtë = mbrojtësi i ekranit ndezur/fikur, Back = dil.
 *
 * DUID-i nuk shfaqet dhe nuk dërgohet: vetëm gjatësia, llojet e shenjave dhe një gjurmë (rregulli i
 * depos: asnjë listë DUID-esh në dokumente).
 */
(function (root) {
  'use strict';

  var MB = 1048576;
  var VERSION = '0.3.0';
  var DIR = 'wgt-private/sam002';
  var KEY_ENTER = 13;
  var KEY_DOWN = 40;
  var KEY_BACK = 10009;
  var KEYS = ' · OK = suita e plotë (~11 min) · Poshtë = prova e mbrojtësit (10) · Back = dil';

  // ================================================================ funksione të pastra

  /** I njëjti model si `tools/measure-server.mjs`; testi provon që përputhen. */
  function byteAt(i) {
    return (i + Math.floor(i / 256) * 7 + Math.floor(i / 65536) * 13) & 255;
  }

  /** Pozicioni i bajtit të parë që nuk përputhet me modelin, ose -1. */
  function firstMismatch(bytes, offset) {
    for (var k = 0; k < bytes.length; k += 1) {
      if (bytes[k] !== byteAt(offset + k)) return offset + k;
    }
    return -1;
  }

  function hex8(n) {
    var text = (n >>> 0).toString(16);
    while (text.length < 8) text = '0' + text;
    return text;
  }

  /**
   * Gjurmë 64-bit: FNV-1a dhe djb2, pa `Math.imul` (pa ES2015). Mjafton për të thënë «i njëjtë apo
   * jo» mes nisjeve, pa e shkruar vlerën.
   */
  function fingerprint(text) {
    var h1 = 0x811c9dc5;
    var h2 = 5381;
    for (var i = 0; i < text.length; i += 1) {
      var c = text.charCodeAt(i);
      h1 ^= c;
      h1 = (h1 + (h1 << 1) + (h1 << 4) + (h1 << 7) + (h1 << 8) + (h1 << 24)) >>> 0;
      h2 = ((h2 << 5) + h2 + c) >>> 0;
    }
    return hex8(h1) + hex8(h2);
  }

  /** Çfarë raportohet për DUID-in: forma, jo vlera. */
  function describeDuid(value) {
    var text = value === undefined || value === null ? '' : String(value);
    if (text === '') return { gjatesia: 0, shenjat: '', fingerprint: null, bosh: true };
    var classes = [];
    if (/[A-Z]/.test(text)) classes.push('A-Z');
    if (/[a-z]/.test(text)) classes.push('a-z');
    if (/[0-9]/.test(text)) classes.push('0-9');
    if (/[^A-Za-z0-9]/.test(text)) classes.push('të tjera');
    return { gjatesia: text.length, shenjat: classes.join(' '), fingerprint: fingerprint(text) };
  }

  /**
   * Sa MB guxon të shkruajë prova e mbushjes. Një disk i mbushur deri në fund e prish TV-në (cilësimet,
   * app-et e tjera), ndaj lihet gjithmonë një rezervë. Kur hapësira nuk dihet, prova është e vogël.
   */
  function fillLimitMB(availableBytes, maxMB, reserveMB, fallbackMB) {
    if (typeof availableBytes !== 'number' || !isFinite(availableBytes) || availableBytes < 0) {
      return Math.min(maxMB, fallbackMB);
    }
    return Math.max(0, Math.min(maxMB, Math.floor(availableBytes / MB) - reserveMB));
  }

  /**
   * Verdikti i një videoje nga dy mostra. Vendos `currentTime`, jo numëruesi i kuadrove: te LG
   * 55NANO763QA numëruesi mbeti 0 ndërsa videoja luante (LG-037, `src/ui/frame-evidence.ts` i LG-së).
   * Numëruesi ruhet te raporti si dëshmi shtesë.
   */
  function videoVerdict(sample) {
    if (sample.errorCode) return 'gabim';
    var advanced = sample.end - sample.start;
    // `loop`: videoja u kthye në fillim mes dy mostrave.
    if (advanced < 0 && sample.duration > 0) advanced += sample.duration;
    if (advanced >= sample.windowSec * 0.5) return 'luan';
    if (advanced > 0.08) return 'ngec';
    return 'nuk luan';
  }

  /** N-ja më e madhe ku të gjitha videot luajtën, në çdo raund deri aty. Një raund i dështuar e mbyll. */
  function maxConcurrent(rounds) {
    var best = 0;
    for (var i = 0; i < rounds.length; i += 1) {
      var round = rounds[i];
      if (round.numri !== best + 1 || round.videot.length !== round.numri) break;
      var all = true;
      for (var j = 0; j < round.videot.length; j += 1) {
        if (round.videot[j].verdikti !== 'luan') all = false;
      }
      if (!all) break;
      best = round.numri;
    }
    return best;
  }

  /**
   * Motori nga agjenti. TV-të nuk e shkruajnë fjalën `Chrome`: nga 5.5 e lart numri vjen para versionit të Tizen-it
   * (`108.0.5359.1/8.0`), dhe 5.0 shkruan vetëm `Version/5.0`. Për të vlen tabela zyrtare: M63.
   * https://developer.samsung.com/smarttv/develop/guides/fundamentals/retrieving-platform-information.html
   */
  function chromiumVersion(userAgent) {
    var text = String(userAgent || '');
    var match = /Chrome\/(\d+)/.exec(text) || /\s(\d{2,3})\.\d+\.\d+\.\d+(?:\.\d+)?\/\d/.exec(text);
    if (match) return Number(match[1]);
    return /Tizen 5\.0\b/.test(text) ? 63 : null;
  }

  function errorText(error) {
    if (error && (error.name || error.message)) return String(error.name || 'Error') + ': ' + String(error.message || '');
    return String(error);
  }

  /** Njësia që lexon adapteri: `INTERNAL`, përndryshe e para jo e lëvizshme. */
  function internalUnit(units) {
    var i;
    for (i = 0; i < units.length; i += 1) if (units[i].lloji === 'INTERNAL') return units[i];
    for (i = 0; i < units.length; i += 1) if (!units[i].eLevizshme) return units[i];
    return null;
  }

  /**
   * Pyetja 4. `onerror` i XHR-së nuk e dallon CORS-in nga rrjeti i rënë, ndaj vendos kontrolli: e
   * njëjta kërkesë drejt një adrese me `Access-Control-Allow-Origin: *`.
   */
  function corsVerdict(tests, preflight) {
    var get = !!(tests.xhrGetPaCors && tests.xhrGetPaCors.kaloi);
    var post = !!(tests.xhrPostMeAuthorization && tests.xhrPostMeAuthorization.kaloi);
    var control = !!(tests.xhrGetKontroll && tests.xhrGetKontroll.kaloi);
    if (get && post) {
      return { lloji: 'ok', apiDoCors: false, parapyetje: preflight,
        tekst: 'CORS nuk zbatohet: GET dhe POST me Authorization kaluan pa Access-Control-Allow-Origin' };
    }
    if (control) {
      return { lloji: 'jo', apiDoCors: true, parapyetje: preflight,
        tekst: 'CORS zbatohet' + (get ? ' te POST me Authorization' : '') + ': API-ja do Access-Control-Allow-Origin' };
    }
    return { lloji: 'pyetje', apiDoCors: null, parapyetje: preflight,
      tekst: 'UNRESOLVED: as kontrolli me CORS të hapur nuk kaloi (rrjeti ose serveri)' };
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function toMB(bytes) {
    return typeof bytes === 'number' && isFinite(bytes) ? round1(bytes / MB) : null;
  }

  // ================================================================ mjetet

  function attempt(fn) {
    try {
      return { ok: true, vlera: fn() };
    } catch (e) {
      return { ok: false, gabim: errorText(e) };
    }
  }

  function once(fn) {
    var called = false;
    return function (value) {
      if (called) return;
      called = true;
      fn(value);
    };
  }

  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function parseJson(text) {
    try {
      return JSON.parse(text);
    } catch (e) {
      return null;
    }
  }

  /** Detyrat njëra pas tjetrës. Një detyrë që hedh shënohet dhe radha vazhdon. */
  function series(env, tasks, done) {
    var index = 0;
    function next() {
      if (index >= tasks.length) {
        done();
        return;
      }
      var task = tasks[index];
      index += 1;
      var proceed = once(function () {
        env.later(next, 0);
      });
      try {
        task(proceed);
      } catch (e) {
        env.log('detyra ' + index + ' hodhi: ' + errorText(e));
        proceed();
      }
    }
    next();
  }

  /** Një API asinkrone e Tizen-it (`onsuccess`, `onerror`), me afat. */
  function tizenAsync(env, ms, invoke, cb) {
    var timer = null;
    var done = once(function (result) {
      if (timer !== null) env.clear(timer);
      cb(result);
    });
    timer = env.later(function () {
      done({ ok: false, gabim: 'pa përgjigje pas ' + ms + ' ms' });
    }, ms);
    try {
      invoke(function (value) {
        done({ ok: true, vlera: value });
      }, function (error) {
        done({ ok: false, gabim: errorText(error) });
      });
    } catch (e) {
      done({ ok: false, gabim: errorText(e) });
    }
  }

  function storeGet(env, key) {
    try {
      return env.store ? env.store.getItem(key) : null;
    } catch (e) {
      return null;
    }
  }

  function storeSet(env, key, value) {
    try {
      if (!env.store) return false;
      env.store.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  /** XHR me afat. Kthen `{ ok, status, text, ms, gabim }`; nuk hedh kurrë. */
  function request(env, method, url, options, cb) {
    var started = env.now();
    var done = once(cb);
    var xhr;
    function result(extra) {
      extra.ms = env.now() - started;
      return extra;
    }
    try {
      xhr = new env.XHR();
      xhr.open(method, url, true);
      xhr.timeout = options.timeout || 10000;
      if (options.headers) {
        for (var name in options.headers) if (has(options.headers, name)) xhr.setRequestHeader(name, options.headers[name]);
      }
      xhr.onload = function () {
        done(result({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, text: String(xhr.responseText || '') }));
      };
      xhr.onerror = function () {
        done(result({ ok: false, status: xhr.status, gabim: 'onerror (rrjet ose CORS)' }));
      };
      xhr.ontimeout = function () {
        done(result({ ok: false, status: 0, gabim: 'timeout' }));
      };
      xhr.send(options.body === undefined ? null : options.body);
    } catch (e) {
      done(result({ ok: false, status: 0, gabim: 'hodhi: ' + errorText(e) }));
    }
  }

  /**
   * `text/plain`: kërkesë «e thjeshtë», pa parapyetje CORS. Raporti mbërrin edhe kur motori e zbaton
   * CORS-in, që është pikërisht ajo që mat pyetja 4.
   */
  function postJson(env, path, body, cb) {
    if (!env.config.serverUrl) {
      if (cb) cb(null);
      return;
    }
    request(env, 'POST', env.config.serverUrl + path, {
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(body),
      timeout: 15000,
    }, function (r) {
      if (cb) cb(r.ok ? parseJson(r.text) || {} : null);
    });
  }

  function postReport(env, cb) {
    postJson(env, '/report', env.report, function (answer) {
      if (answer === null) env.log('raporti nuk u dërgua');
      if (cb) cb(answer);
    });
  }

  function sendEvent(env, event, cb) {
    event.runId = env.runId;
    event.koha = new Date(env.now()).toISOString();
    postJson(env, '/event', event, cb);
  }

  function rec(env, key, value) {
    env.report.results[key] = value;
    var text = JSON.stringify(value);
    env.log(key + ' = ' + (text.length > 300 ? text.slice(0, 300) + '…' : text));
  }

  // ---------------------------------------------------------------- skedarët

  function closeQuietly(handle) {
    try {
      if (handle) handle.close();
    } catch (e) {
      // tashmë i mbyllur
    }
  }

  function exists(env, path) {
    try {
      return env.tizen.filesystem.pathExists(path);
    } catch (e) {
      return false;
    }
  }

  function writeText(env, path, text) {
    var handle = null;
    try {
      handle = env.tizen.filesystem.openFile(path, 'w');
      handle.writeString(text);
      handle.flush();
      if (typeof handle.sync === 'function') handle.sync();
      handle.close();
      return { ok: true };
    } catch (e) {
      closeQuietly(handle);
      return { ok: false, gabim: errorText(e) };
    }
  }

  function readText(env, path) {
    var handle = null;
    try {
      handle = env.tizen.filesystem.openFile(path, 'r');
      var text = handle.readString();
      handle.close();
      return { ok: true, vlera: text };
    } catch (e) {
      closeQuietly(handle);
      return { ok: false, gabim: errorText(e) };
    }
  }

  function ensureDir(env, path, cb) {
    if (exists(env, path)) {
      cb({ ok: true, ekzistonte: true });
      return;
    }
    tizenAsync(env, 10000, function (ok, fail) {
      env.tizen.filesystem.createDirectory(path, true, ok, fail);
    }, function (r) {
      cb(r.ok ? { ok: true, ekzistonte: false } : r);
    });
  }

  function removeFile(env, path, cb) {
    tizenAsync(env, 15000, function (ok, fail) {
      env.tizen.filesystem.deleteFile(path, ok, fail);
    }, cb);
  }

  function removeIfPresent(env, path, cb) {
    if (!exists(env, path)) {
      cb({ ok: true, mungonte: true });
      return;
    }
    removeFile(env, path, cb);
  }

  /** Njësitë e `STORAGE`, në bajt dhe në MB. */
  function storageUnits(env, cb) {
    tizenAsync(env, 10000, function (ok, fail) {
      env.tizen.systeminfo.getPropertyValue('STORAGE', ok, fail);
    }, function (r) {
      if (!r.ok) {
        cb(r);
        return;
      }
      var units = (r.vlera && r.vlera.units) || [];
      var list = [];
      for (var i = 0; i < units.length; i += 1) {
        list.push({
          lloji: units[i].type,
          kapaciteti: units[i].capacity,
          teLira: units[i].availableCapacity,
          kapacitetiMB: toMB(units[i].capacity),
          teLiraMB: toMB(units[i].availableCapacity),
          eLevizshme: !!units[i].isRemovable,
        });
      }
      cb({ ok: true, vlera: list });
    });
  }

  function internalFreeBytes(result) {
    var unit = result && result.ok ? internalUnit(result.vlera) : null;
    return unit ? unit.teLira : null;
  }

  /**
   * Shkarkimi me `tizen.download`, si adapteri: emri i kthyer nga `oncompleted` mund të jetë
   * `emri(1)`. Afati është mungesa e progresit, jo kohëzgjatja: 200 MB në Wi-Fi të dobët zgjasin.
   */
  function downloadFile(env, o, cb) {
    var started = env.now();
    var lastProgress = started;
    var lastPaint = 0;
    var received = 0;
    var downloadId = null;
    var finished = false;
    var watchTimer = null;
    var done = once(function (result) {
      finished = true;
      if (watchTimer !== null) env.clear(watchTimer);
      result.sekonda = round1((env.now() - started) / 1000);
      result.bajtNgaProgresi = received;
      cb(result);
    });
    var request;
    try {
      request = new env.tizen.DownloadRequest(o.url, o.destination, o.fileName, 'ALL', o.headers || {});
    } catch (e) {
      done({ ok: false, gabim: 'DownloadRequest: ' + errorText(e) });
      return;
    }
    try {
      downloadId = env.tizen.download.start(request, {
        onprogress: function (id, bytes, total) {
          received = bytes;
          lastProgress = env.now();
          if (lastProgress - lastPaint > 1000) {
            lastPaint = lastProgress;
            env.ui.status(o.label + ': ' + toMB(bytes) + ' / ' + toMB(total) + ' MB');
          }
        },
        oncompleted: function (id, path) {
          var name = String(path).split('/').pop();
          done({ ok: true, rruga: String(path), virtuale: o.destination + '/' + name, riemertuar: name !== o.fileName });
        },
        onfailed: function (id, error) {
          done({ ok: false, gabim: errorText(error) });
        },
        oncanceled: function () {
          done({ ok: false, gabim: 'u anulua' });
        },
        onpaused: function () {
          env.log('shkarkimi u ndal nga menaxheri');
        },
      });
    } catch (e) {
      done({ ok: false, gabim: 'download.start: ' + errorText(e) });
      return;
    }
    function watch() {
      if (finished) return;
      if (env.now() - lastProgress > o.stallMs) {
        try {
          env.tizen.download.cancel(downloadId);
        } catch (e) {
          // mbaroi ndërkohë
        }
        done({ ok: false, gabim: 'ngeci: ' + Math.round(o.stallMs / 1000) + ' s pa progres' });
        return;
      }
      watchTimer = env.later(watch, 2000);
    }
    watch();
  }

  /** Lexon skedarin me copa dhe e krahason me modelin; ekrani rifreskohet mes copave. */
  function verifyPattern(env, path, expectedBytes, cb) {
    var started = env.now();
    var handle;
    var size = null;
    var offset = 0;
    var chunk = env.config.verifyChunkBytes || 4 * MB;
    try {
      handle = env.tizen.filesystem.openFile(path, 'r');
    } catch (e) {
      cb({ ok: false, gabim: 'openFile: ' + errorText(e) });
      return;
    }
    try {
      size = handle.seek(0, 'END');
      handle.seek(0, 'BEGIN');
    } catch (e) {
      size = null;
    }
    function result(mismatch) {
      closeQuietly(handle);
      return {
        ok: mismatch === -1 && offset === expectedBytes && (size === null || size === expectedBytes),
        madhesia: size,
        lexuar: offset,
        mosperputhjaEPare: mismatch,
        sekonda: round1((env.now() - started) / 1000),
      };
    }
    function step() {
      try {
        var bytes = handle.readData(Math.min(chunk, expectedBytes - offset));
        if (!bytes || bytes.length === 0) {
          cb(result(-1));
          return;
        }
        var bad = firstMismatch(bytes, offset);
        offset += bytes.length;
        if (bad > -1 || offset >= expectedBytes) {
          cb(result(bad));
          return;
        }
        env.ui.status('Verifikimi i bajtave: ' + toMB(offset) + ' MB');
        env.later(step, 0);
      } catch (e) {
        closeQuietly(handle);
        cb({ ok: false, gabim: 'readData: ' + errorText(e), lexuar: offset });
      }
    }
    step();
  }

  /** Mbijetesa: vetëm MB-i i parë dhe i fundit, që nisja e shpejtë të mbetet e shpejtë. */
  function verifyEnds(env, path, expectedBytes, cb) {
    var handle = null;
    try {
      handle = env.tizen.filesystem.openFile(path, 'r');
      var size = handle.seek(0, 'END');
      var probe = Math.min(MB, expectedBytes);
      handle.seek(0, 'BEGIN');
      var head = firstMismatch(handle.readData(probe), 0);
      handle.seek(expectedBytes - probe, 'BEGIN');
      var tail = firstMismatch(handle.readData(probe), expectedBytes - probe);
      handle.close();
      cb({ ok: size === expectedBytes && head === -1 && tail === -1, ekziston: true, madhesia: size, filliOk: head === -1, fundiOk: tail === -1 });
    } catch (e) {
      closeQuietly(handle);
      cb({ ok: false, ekziston: exists(env, path), gabim: errorText(e) });
    }
  }

  // ---------------------------------------------------------------- video

  function decodedFrames(video) {
    try {
      if (typeof video.getVideoPlaybackQuality === 'function') {
        var quality = video.getVideoPlaybackQuality();
        if (quality && typeof quality.totalVideoFrames === 'number') return quality.totalVideoFrames;
      }
    } catch (e) {
      // mungon
    }
    return typeof video.webkitDecodedFrameCount === 'number' ? video.webkitDecodedFrameCount : null;
  }

  function startVideo(env, src, width) {
    var host = env.doc.getElementById('videot');
    var video = env.doc.createElement('video');
    var handle = { video: video, host: host, gabim: null, prit: 0, ngec: 0, play: null };
    video.muted = true;
    video.loop = true;
    video.autoplay = true;
    video.setAttribute('playsinline', '');
    video.style.width = width + 'px';
    video.addEventListener('error', function () {
      handle.gabim = video.error ? 'kodi ' + video.error.code : 'error';
    });
    video.addEventListener('waiting', function () {
      handle.prit += 1;
    });
    video.addEventListener('stalled', function () {
      handle.ngec += 1;
    });
    host.appendChild(video);
    video.src = src;
    try {
      var played = video.play();
      if (played && typeof played.then === 'function') {
        played.then(null, function (e) {
          handle.play = errorText(e);
        });
      }
    } catch (e) {
      handle.play = errorText(e);
    }
    return handle;
  }

  function sampleVideo(handle) {
    var video = handle.video;
    return {
      time: Math.round(video.currentTime * 100) / 100,
      frames: decodedFrames(video),
      readyState: video.readyState,
      duration: isFinite(video.duration) ? Math.round(video.duration * 100) / 100 : null,
    };
  }

  function stopVideo(handle) {
    try {
      handle.video.pause();
      handle.video.removeAttribute('src');
      handle.video.load();
    } catch (e) {
      // elementi u hoq tashmë
    }
    try {
      handle.host.removeChild(handle.video);
    } catch (e) {
      // elementi u hoq tashmë
    }
  }

  function describePlayback(handle, a, b, windowMs) {
    return {
      verdikti: videoVerdict({ start: a.time, end: b.time, windowSec: windowMs / 1000, duration: b.duration, errorCode: handle.gabim }),
      koha: [a.time, b.time],
      kuadro: [a.frames, b.frames],
      readyState: b.readyState,
      gabim: handle.gabim,
      play: handle.play,
      prit: handle.prit,
      ngec: handle.ngec,
    };
  }

  /** N video njëkohësisht: ngrohje, mostra, dritare, mostra. Çdo element merr URL-në e vet. */
  function playVideos(env, sources, o, cb) {
    var width = Math.floor(1280 / Math.max(sources.length, 1)) - 8;
    var handles = [];
    for (var i = 0; i < sources.length; i += 1) handles.push(startVideo(env, sources[i], width));
    env.later(function () {
      var first = [];
      for (var j = 0; j < handles.length; j += 1) first.push(sampleVideo(handles[j]));
      env.later(function () {
        var results = [];
        for (var k = 0; k < handles.length; k += 1) {
          results.push(describePlayback(handles[k], first[k], sampleVideo(handles[k]), o.windowMs));
          stopVideo(handles[k]);
        }
        cb(results);
      }, o.windowMs);
    }, o.warmupMs);
  }

  function playVideo(env, src, cb) {
    playVideos(env, [src], { warmupMs: 2000, windowMs: 6000 }, function (results) {
      cb(results[0]);
    });
  }

  function closeAvplay(av) {
    try {
      av.stop();
    } catch (e) {
      // nuk luante
    }
    try {
      av.close();
    } catch (e) {
      // nuk ishte hapur
    }
  }

  /** AVPlay: lojtari i Samsung-ut, një instancë, vizaton në `<object type="application/avplayer">`. */
  function avplayProbe(env, url, cb) {
    var av = env.webapis && env.webapis.avplay;
    if (!av) {
      cb({ verdikti: 'mungon', gabim: 'webapis.avplay mungon' });
      return;
    }
    var errors = [];
    var timer = null;
    var done = once(function (result) {
      if (timer !== null) env.clear(timer);
      closeAvplay(av);
      cb(result);
    });
    try {
      av.open(url);
      av.setListener({
        onerror: function (e) {
          errors.push(String(e));
        },
        onbufferingcomplete: function () {
          // pritet
        },
        onstreamcompleted: function () {
          // pritet
        },
      });
      av.setDisplayRect(0, 720, 640, 360);
    } catch (e) {
      done({ verdikti: 'gabim', gabim: 'open: ' + errorText(e) });
      return;
    }
    timer = env.later(function () {
      done({ verdikti: 'nuk u përgatit', gabim: 'prepareAsync pa përgjigje pas 15 s' });
    }, 15000);
    function current() {
      try {
        return av.getCurrentTime();
      } catch (e) {
        return null;
      }
    }
    try {
      av.prepareAsync(function () {
        env.clear(timer);
        timer = null;
        try {
          av.play();
        } catch (e) {
          done({ verdikti: 'gabim', gabim: 'play: ' + errorText(e) });
          return;
        }
        env.later(function () {
          var t0 = current();
          env.later(function () {
            var t1 = current();
            var state = attempt(function () {
              return av.getState();
            });
            var advanced = t0 === null || t1 === null ? 0 : (t1 - t0) / 1000;
            done({
              verdikti: errors.length > 0 ? 'gabim' : advanced >= 2.5 ? 'luan' : advanced > 0.08 ? 'ngec' : 'nuk luan',
              kohaMs: [t0, t1],
              gjendja: state.ok ? state.vlera : state.gabim,
              gabimet: errors,
            });
          }, 5000);
        }, 1500);
      }, function (e) {
        done({ verdikti: 'gabim', gabim: 'prepareAsync: ' + errorText(e) });
      });
    } catch (e) {
      done({ verdikti: 'gabim', gabim: 'prepareAsync: ' + errorText(e) });
    }
  }

  // ---------------------------------------------------------------- mbrojtësi i ekranit

  function screenSaverRecord(env) {
    var results = env.report.results;
    if (!results.q10_mbrojtesi) results.q10_mbrojtesi = { thirrjet: [], ngjarjet: [] };
    return results.q10_mbrojtesi;
  }

  /** Ora e TV-së, për fjalinë në ekran: `14:05`. */
  function clockText(env) {
    return new Date(env.now()).toTimeString().slice(0, 5);
  }

  /**
   * `webapis.appcommon.setScreenSaver`. Asnjë funksion nuk e lexon gjendjen: `ok` thotë vetëm që
   * thirrja u pranua. A del mbrojtësi e thotë vëzhgimi, ndaj ekrani nuk shkruan «ok».
   */
  function applyScreenSaver(env, on, why, cb) {
    var ac = env.webapis && env.webapis.appcommon;
    var wanted = on ? 'ndezur' : 'fikur';
    function finish(r) {
      // Një thirrje e refuzuar e lë TV-në siç ishte: gjendja e mëparshme mbetet e vërteta.
      if (r.ok) env.state.screenSaver = wanted;
      var out = screenSaverRecord(env);
      out.thirrjet.push({ koha: new Date(env.now()).toISOString(), kerkuar: wanted, pse: why, ok: r.ok, gabim: r.gabim || null });
      rec(env, 'q10_mbrojtesi', out);
      env.ui.answer('q10', r.ok ? 'setScreenSaver e pranoi «' + wanted + '» në ' + clockText(env) + ' · a del mbrojtësi: shihe me sy, pa prekur telekomandën'
        : 'setScreenSaver («' + wanted + '»): ' + r.gabim, r.ok ? 'pyetje' : 'jo');
      cb(r);
    }
    if (!ac || typeof ac.setScreenSaver !== 'function') {
      finish({ ok: false, gabim: 'webapis.appcommon.setScreenSaver mungon' });
      return;
    }
    tizenAsync(env, 10000, function (ok, fail) {
      ac.setScreenSaver(ac.AppCommonScreenSaverState[on ? 'SCREEN_SAVER_ON' : 'SCREEN_SAVER_OFF'], ok, fail);
    }, finish);
  }

  /**
   * Poshtë: ndezur ↔ fikur. Pa kontrollin me mbrojtësin **e ndezur**, «nuk doli» nuk provon gjë: ndoshta
   * TV-ja e nxjerr pas dy orësh, ose fare. Ekrani gjatë provës është i palëvizshëm me qëllim (asnjë
   * numërues): Samsung-u e nxjerr për «të njëjtën pamje».
   */
  function toggleScreenSaver(env) {
    var on = env.state.screenSaver !== 'ndezur';
    applyScreenSaver(env, on, 'Poshtë', function (r) {
      if (r.ok) {
        env.ui.status(on
          ? 'KONTROLLI: mbrojtësi i NDEZUR nga ' + clockText(env) + '. Mos e prek telekomandën derisa të dalë; pastaj Poshtë e fik.'
          : 'PROVA: mbrojtësi i FIKUR nga ' + clockText(env) + '. Mos e prek telekomandën dy herë më gjatë se te kontrolli: nuk duhet të dalë.');
      }
      sendEvent(env, { lloji: 'mbrojtesi', ndodhi: 'Poshtë: ' + (on ? 'ndezur' : 'fikur') + (r.ok ? '' : ' (' + r.gabim + ')') });
      postReport(env);
    });
  }

  /**
   * Shenjat që faqja mund të marrë kur del mbrojtësi. Cila vjen, nëse vjen ndonjë, nuk është e
   * dokumentuar: regjistrohen të gjitha, me sekondat nga prekja e fundit e telekomandës.
   */
  function screenSignal(env, what) {
    var event = {
      lloji: 'ekrani',
      ndodhi: what,
      mbrojtesi: env.state.screenSaver || 'si e kishte TV-ja',
      sekondaNgaPrekja: Math.round((env.now() - env.state.lastInput) / 1000),
    };
    var out = screenSaverRecord(env);
    if (out.ngjarjet.length < 200) out.ngjarjet.push(event);
    sendEvent(env, event);
    if (what !== 'u duk') return;
    // Si player-i: pas çdo kthimi thirret përsëri, sepse askund nuk shkruhet që gjendja mbijeton. Dhe
    // raporti niset përsëri: kërkesa e fundit para fshehjes mund të ketë humbur me pezullimin e app-it.
    if (!env.state.screenSaver) {
      postReport(env);
      return;
    }
    applyScreenSaver(env, env.state.screenSaver === 'ndezur', 'u duk përsëri', function () {
      postReport(env);
    });
  }

  // ================================================================ hapat

  function skipWithoutServer(env, key, question, done) {
    rec(env, key, { kapercyer: 'serveri i provës nuk u arrit' });
    env.ui.answer(question, 'UNRESOLVED: serveri i provës nuk u arrit', 'pyetje');
    done();
  }

  /** Një `mbushje.bin` e mbetur (rrymë e ndërprerë gjatë provës) fshihet para çdo gjëje tjetër. */
  function stepLeftovers(env, done) {
    var path = DIR + '/mbushje.bin';
    if (!exists(env, path)) {
      done();
      return;
    }
    removeFile(env, path, function (r) {
      env.report.pastrimINisjes = r.ok ? 'mbushje.bin e mbetur u fshi' : 'KUJDES: mbushje.bin e mbetur nuk u fshi: ' + r.gabim;
      env.log(env.report.pastrimINisjes);
      done();
    });
  }

  function capability(env, key) {
    return attempt(function () {
      return env.tizen.systeminfo.getCapability(key);
    });
  }

  /**
   * Kujtesa nga tri burime: çfarë ka TV-ja, sa i lë motori JavaScript-it, dhe klasa e pajisjes. Samsung-u u jep deri në
   * 120 MB app-eve të instaluara me vegla zhvillimi, ndaj SAM-013 do të dijë cili burim punon për ta ndjekur rritjen.
   */
  function memory(env) {
    var w = env.window || {};
    return {
      gjithsejMB: attempt(function () {
        return toMB(env.tizen.systeminfo.getTotalMemory());
      }),
      teLiraMB: attempt(function () {
        return toMB(env.tizen.systeminfo.getAvailableMemory());
      }),
      js: attempt(function () {
        var heap = w.performance.memory;
        return { perdorurMB: toMB(heap.usedJSHeapSize), kufiriMB: toMB(heap.jsHeapSizeLimit) };
      }),
      deviceMemoryGB: (w.navigator && w.navigator.deviceMemory) || null,
    };
  }

  function stepEngine(env, done) {
    var w = env.window || {};
    var nav = w.navigator || {};
    var loc = w.location || {};
    var out = {
      userAgent: String(nav.userAgent || ''),
      chromium: chromiumVersion(nav.userAgent),
      ekrani: w.screen ? w.screen.width + 'x' + w.screen.height : null,
      dritarja: w.innerWidth + 'x' + w.innerHeight,
      dpr: w.devicePixelRatio || null,
      adresa: String(loc.href || ''),
      origjina: loc.origin === undefined ? null : String(loc.origin),
      gjuha: nav.language || null,
      tizen: capability(env, 'http://tizen.org/feature/platform.version'),
      tizenWebApi: capability(env, 'http://tizen.org/feature/platform.web.api.version'),
      profili: capability(env, 'http://tizen.org/feature/profile'),
      // Download API-ja është «Optional» te TV-ja: pa këtë mundësi, ruajtja e SAM-006 nuk punon fare.
      shkarkimiIMundshem: capability(env, 'http://tizen.org/feature/download'),
      kujtesa: memory(env),
      webapis: attempt(function () {
        return env.webapis.productinfo.getVersion();
      }),
      // Player-i dërgon zonën e `tizen.time`, dhe të `Intl`-it kur ajo mungon (SAM-021). Të tria shkruhen krah për krah.
      zonaOrare: {
        intl: attempt(function () {
          return new Intl.DateTimeFormat().resolvedOptions().timeZone;
        }),
        tizen: attempt(function () {
          return String(env.tizen.time.getLocalTimezone());
        }),
        minutaNgaUtc: -new Date(env.now()).getTimezoneOffset(),
      },
    };
    rec(env, 'q0_motori', out);
    env.ui.answer('q0', 'Chromium ' + (out.chromium || '?') + ' · Tizen ' + (out.tizen.ok ? out.tizen.vlera : '?') +
      ' · ' + out.ekrani + ' · ' + out.origjina + ' · RAM ' + (out.kujtesa.gjithsejMB.ok ? out.kujtesa.gjithsejMB.vlera + ' MB' : '?'), 'info');
    done();
  }

  function stepPing(env, done) {
    var url = env.config.serverUrl;
    if (!url) {
      env.state.serverOk = false;
      rec(env, 'serveri', { ok: false, gabim: 'serverUrl bosh te config.js: paketo me --server' });
      env.ui.answer('serveri', 'mungon: paketo me npm run package:measure -- sam002 --server http://<ip>:8099', 'jo');
      done();
      return;
    }
    request(env, 'GET', url + '/ping', { timeout: 5000 }, function (r) {
      env.state.serverOk = r.ok;
      rec(env, 'serveri', { ok: r.ok, url: url, ms: r.ms, gabim: r.gabim || null });
      env.ui.answer('serveri', r.ok ? url + ' (' + r.ms + ' ms)' : url + ' NUK arrihet: ' + (r.gabim || r.status) +
        '. I njëjti rrjet? Firewall-i i laptopit?', r.ok ? 'ok' : 'jo');
      done();
    });
  }

  function stepIdentity(env, done) {
    var pi = env.webapis && env.webapis.productinfo;
    var out = {
      privilegji: 'http://developer.samsung.com/privilege/productinfo (i deklaruar te config.xml)',
      duid: attempt(function () {
        return describeDuid(pi.getDuid());
      }),
      modeliIVertete: attempt(function () {
        return pi.getRealModel();
      }),
      modeli: attempt(function () {
        return pi.getModel();
      }),
      kodiIModelit: attempt(function () {
        return pi.getModelCode();
      }),
      firmware: attempt(function () {
        return pi.getFirmware();
      }),
    };
    if (out.duid.ok && out.duid.vlera.fingerprint) {
      var previous = storeGet(env, 'sam002.duid');
      out.duid.meNisjenEMeparshme = previous === null ? 'nisja e parë e këtij instalimi' : previous === out.duid.vlera.fingerprint ? 'i njëjtë' : 'NDRYSHOI';
      storeSet(env, 'sam002.duid', out.duid.vlera.fingerprint);
    }
    function show() {
      var d = out.duid;
      var text = d.ok
        ? 'DUID ' + d.vlera.gjatesia + ' shenja (' + d.vlera.shenjat + '), gjurma ' + String(d.vlera.fingerprint).slice(0, 8) + '…, ' + d.meNisjenEMeparshme
        : 'DUID: ' + d.gabim;
      if (out.serveri && d.ok) text += ' · te serveri: ' + out.serveri.teNjejta + ' të njëjta, ' + out.serveri.teNdryshme + ' të ndryshme';
      text += ' · ' + (out.modeliIVertete.ok ? out.modeliIVertete.vlera : '?') + ' · fw ' + (out.firmware.ok ? out.firmware.vlera : '?');
      env.ui.answer('q7', text, d.ok && d.vlera.fingerprint ? 'ok' : 'jo');
    }
    tizenAsync(env, 10000, function (ok, fail) {
      env.tizen.systeminfo.getPropertyValue('BUILD', ok, fail);
    }, function (r) {
      out.build = r.ok ? { ok: true, vlera: { prodhuesi: r.vlera.manufacturer, modeli: r.vlera.model, versioni: r.vlera.buildVersion } } : r;
      rec(env, 'q7_identiteti', out);
      show();
      // Pas riinstalimit `localStorage` është bosh; krahasimi i vërtetë bëhet te serveri, me raportet e vjetra.
      postReport(env, function (answer) {
        if (answer && answer.duid && answer.duid.earlier) {
          var same = 0;
          var different = 0;
          for (var i = 0; i < answer.duid.earlier.length; i += 1) {
            if (answer.duid.earlier[i].same) same += 1;
            else different += 1;
          }
          out.serveri = { teNjejta: same, teNdryshme: different };
          rec(env, 'q7_identiteti', out);
          show();
        }
        done();
      });
    });
  }

  /**
   * Pyetja 8, përditësimi: te `tizen install` mbi një app ekzistues, dokumenti i Samsung-ut thotë se versioni i vjetër
   * çinstalohet vetë. Nëse bashkë me të ikin edhe të dhënat, çdo përditësim i player-it do kërkonte çiftim të ri. Ora e
   * paketimit (`config.js`) e dallon paketën e re nga një rindezje; kur `localStorage` është bosh, TV-në e njeh serveri.
   */
  function packageHistory(env) {
    var built = env.config.paketuar || null;
    var previous = storeGet(env, 'sam002.paketa');
    var known = env.report.results.q7_identiteti && env.report.results.q7_identiteti.serveri;
    if (built) storeSet(env, 'sam002.paketa', built);
    return {
      ndertuar: built,
      eMeparshme: previous,
      teDhenat: previous !== null ? (previous === built ? 'e njëjta paketë' : 'MBIJETUAN')
        : known && known.teNjejta > 0 ? 'HUMBËN' : 'instalim i parë',
    };
  }

  function stepLaunch(env, done) {
    var nowIso = new Date(env.now()).toISOString();
    var count = parseInt(storeGet(env, 'sam002.nisjet') || '0', 10) + 1;
    var first = storeGet(env, 'sam002.nisjaEPare');
    var previous = storeGet(env, 'sam002.nisjaEFundit');
    var persisted = storeSet(env, 'sam002.nisjet', String(count));
    if (!first) storeSet(env, 'sam002.nisjaEPare', nowIso);
    storeSet(env, 'sam002.nisjaEFundit', nowIso);
    var out = {
      nisja: count,
      ePara: first || nowIso,
      eMeparshme: previous,
      oreNgaEPara: first ? round1((env.now() - Date.parse(first)) / 3600000) : 0,
      localStorage: persisted ? 'shkruan' : 'refuzon',
      paketa: packageHistory(env),
      appControl: attempt(function () {
        var requested = env.tizen.application.getCurrentApplication().getRequestedAppControl();
        var control = requested && requested.appControl;
        return control ? { operation: control.operation, uri: control.uri || null } : null;
      }),
    };
    env.report.nisja = { nr: count, ePara: out.ePara };
    var interrupted = storeGet(env, BIG_IMAGE_MARK);
    if (interrupted) {
      storeSet(env, BIG_IMAGE_MARK, '');
      out.provaEFotos = 'u ndërpre: app-i u mbyll në mes të saj';
      rec(env, 's13_foto12mp', { mbaroi: false, ekzekutimi: interrupted,
        arsyeja: 'app-i u mbyll gjatë provës së fotos 12 MP: nga TV-ja, ose nga një ndërprerje rryme' });
      env.ui.answer('s13', 'JO: app-i u mbyll gjatë provës së fotos 12 MP, në nisjen e mëparshme', 'jo');
    }
    rec(env, 'q8_nisja', out);
    var kept = out.paketa.teDhenat;
    env.ui.answer('q8', 'nisja #' + count + (previous ? ', e mëparshmja ' + previous : ', e para') +
      ', ' + out.oreNgaEPara + ' orë nga e para' +
      (kept === 'MBIJETUAN' || kept === 'HUMBËN' ? ' · paketë e re: të dhënat e të vjetrës ' + kept : ''), 'info');
    sendEvent(env, { lloji: 'nisja', nisja: count, ePara: out.ePara, eMeparshme: previous, regjimi: env.report.mode,
      ndodhi: interrupted ? 'prova e fotos 12 MP u ndërpre: app-i u mbyll në mes të saj' : undefined }, function () {
      done();
    });
  }

  /** Rrjeti sipas TV-së. Një laptop i fikur nuk është «pa internet». */
  function networkState(env, cb) {
    var nav = (env.window && env.window.navigator) || {};
    var out = { lloji: null, onLine: typeof nav.onLine === 'boolean' ? nav.onLine : null };
    tizenAsync(env, 5000, function (ok, fail) {
      env.tizen.systeminfo.getPropertyValue('NETWORK', ok, fail);
    }, function (r) {
      if (r.ok && r.vlera) out.lloji = String(r.vlera.networkType);
      else out.gabim = r.gabim || 'bosh';
      out.paRrjet = out.lloji === 'NONE' || out.onLine === false;
      cb(out);
    });
  }

  /**
   * Pyetja 11: a hapet app-i pa internet, me `use.network` = `false`. Kur ndodh, serveri nuk e sheh, ndaj nisja ruhet në TV
   * dhe çdo raport i mëvonshëm i mban të gjitha. Krahasimi është «hello Tizen», që e ka cilësimin të parazgjedhur.
   */
  function stepOffline(env, done) {
    var past = parseJson(storeGet(env, 'sam002.paServer')) || [];
    networkState(env, function (net) {
      var i;
      var last = null;
      if (!env.state.serverOk) {
        past.push({ nisja: env.report.nisja.nr, koha: new Date(env.now()).toISOString(), paRrjet: net.paRrjet, lloji: net.lloji, onLine: net.onLine });
        past = past.slice(-50);
        storeSet(env, 'sam002.paServer', JSON.stringify(past));
      }
      for (i = 0; i < past.length; i += 1) if (past[i].paRrjet) last = past[i];
      rec(env, 'q11_pa_internet', { serveri: !!env.state.serverOk, rrjeti: net, nisjetPaServer: past });
      var network = net.lloji || 'onLine: ' + net.onLine;
      if (!env.state.serverOk && net.paRrjet) {
        env.ui.answer('q11', 'U HAP pa rrjet (' + network + ') në ' + clockText(env) + '. Nisja u ruajt; e mban raporti i radhës', 'ok');
      } else if (last) {
        env.ui.answer('q11', 'PO: u hap pa rrjet te nisja #' + last.nisja + ', ' + last.koha, 'ok');
      } else if (!env.state.serverOk) {
        env.ui.answer('q11', 'serveri nuk u arrit, por TV-ja ka rrjet (' + network + '): kjo nuk e provon', 'pyetje');
      } else {
        env.ui.answer('q11', 'ende pa provë: hiqe TV-në nga rrjeti dhe hape app-in (udhëzuesi, § 3)', 'pyetje');
      }
      done();
    });
  }

  /**
   * Pyetja 7, token-i. Sot player-i e ruan te `wgt-private`; `tizen.keymanager` është vendi i Tizen-it për një sekret, dhe
   * ADR-018 (vendimi 6) e pret këtë matje. Provohen pikërisht veprimet e adapterit. Zëvendësimi është më i dyshimti:
   * referenca nuk thotë ç'ndodh kur emri ekziston. Një vlerë mbetet aty, që nisja e radhës të matë mbijetesën.
   */
  function stepKeys(env, done) {
    var km = env.tizen && env.tizen.keymanager;
    var PROBE = 'sam002.prove';
    var KEPT = 'sam002.mbijetesa';
    var out = {};
    if (!km || typeof km.saveData !== 'function') {
      rec(env, 'q7_celesat', { gabim: 'tizen.keymanager mungon' });
      env.ui.answer('q7k', 'tizen.keymanager mungon: token-i mbetet te wgt-private', 'jo');
      done();
      return;
    }
    function read(name) {
      return attempt(function () {
        return String(km.getData({ name: name }));
      });
    }
    function remove(name) {
      return attempt(function () {
        km.removeData({ name: name });
        return true;
      });
    }
    function save(name, value, cb) {
      tizenAsync(env, 10000, function (ok, fail) {
        km.saveData(name, value, null, ok, fail);
      }, cb);
    }
    /** «po», ose arsyeja: callback-u i suksesit nuk mjafton, vlera duhet të lexohet mbrapsht. */
    function saved(name, value, cb) {
      save(name, value, function (r) {
        if (!r.ok) {
          cb('jo: ' + r.gabim);
          return;
        }
        var back = read(name);
        cb(back.ok && back.vlera === value ? 'po' : back.ok ? 'jo: u pranua, por mbeti vlera e vjetër' : 'jo: ' + back.gabim);
      });
    }

    var expected = storeGet(env, 'sam002.celesi');
    var kept = read(KEPT);
    if (kept.ok) {
      out.mbijetesa = expected === null ? 'PO, edhe pse localStorage u fshi' : expected === kept.vlera ? 'PO, nga nisja e mëparshme' : 'NDRYSHOI';
    } else {
      out.mbijetesa = expected === null ? 'asgjë për të krahasuar' : 'JO: ' + kept.gabim;
    }

    function finish() {
      rec(env, 'q7_celesat', out);
      var works = out.ruan === 'po' && out.lexon === 'po' && out.fshin === 'po' && (out.zevendeson === 'po' || out.zevendesonPasFshirjes === 'po');
      var lost = out.mbijetesa.indexOf('JO') === 0 || out.mbijetesa === 'NDRYSHOI';
      env.ui.answer('q7k', (works ? 'ruan, lexon dhe fshin' + (out.zevendeson === 'po' ? ', zëvendëson' : ', zëvendëson vetëm pas fshirjes')
        : 'nuk mjafton: ruan ' + out.ruan + ', fshin ' + (out.fshin || '—')) + ' · mbijetesa: ' + out.mbijetesa, works && !lost ? 'ok' : 'jo');
      done();
    }

    function keep() {
      if (kept.ok) {
        storeSet(env, 'sam002.celesi', kept.vlera);
        finish();
        return;
      }
      var value = 'matje-' + env.runId;
      save(KEPT, value, function (r) {
        if (r.ok) storeSet(env, 'sam002.celesi', value);
        else out.lenaPerMbijetese = r.gabim;
        finish();
      });
    }

    function removed() {
      var r = remove(PROBE);
      out.fshin = !r.ok ? 'jo: ' + r.gabim : read(PROBE).ok ? 'jo: vlera lexohet ende' : 'po';
      keep();
    }

    remove(PROBE);
    save(PROBE, 'nje', function (r) {
      out.ruan = r.ok ? 'po' : 'jo: ' + r.gabim;
      if (!r.ok) {
        finish();
        return;
      }
      var back = read(PROBE);
      out.lexon = back.ok ? (back.vlera === 'nje' ? 'po' : 'jo: vlerë tjetër') : 'jo: ' + back.gabim;
      saved(PROBE, 'dy', function (verdict) {
        out.zevendeson = verdict;
        if (verdict === 'po') {
          removed();
          return;
        }
        remove(PROBE);
        saved(PROBE, 'dy', function (after) {
          out.zevendesonPasFshirjes = after;
          removed();
        });
      });
    });
  }

  /** Pyetja 10, në çdo nisje: fike mbrojtësin, pikërisht siç do ta bëjë player-i. */
  function stepScreenSaver(env, done) {
    applyScreenSaver(env, false, 'nisja', function () {
      done();
    });
  }

  /** Pas një rindezjeje: a janë ende skedarët e suitës së fundit, të paprekur? */
  function stepSurvival(env, done) {
    var out = {};
    var probeRun = storeGet(env, 'sam002.mbijetesa');
    if (probeRun) {
      var probe = readText(env, DIR + '/mbijetesa.txt');
      out.skedariIVogel = probe.ok ? { ekziston: true, iPaprekur: probe.vlera.indexOf(probeRun + ' ') === 0 } : { ekziston: false, gabim: probe.gabim };
    } else {
      // Skedarët dhe `localStorage` janë dy vende: një përditësim mund ta fshijë njërin dhe ta lërë tjetrin.
      out.skedariIVogel = { kapercyer: 'asnjë suitë e plotë më parë', mbetiNgaParaInstalimi: exists(env, DIR + '/mbijetesa.txt') };
    }
    var saved = parseJson(storeGet(env, 'sam002.shkarkimi'));
    function finish() {
      rec(env, 'q2_mbijetesa', out);
      if (!saved) {
        if (out.skedariIVogel.mbetiNgaParaInstalimi) env.ui.answer('q2', 'skedarët e instalimit të mëparshëm MBETËN, edhe pse localStorage u fshi', 'info');
        done();
        return;
      }
      var big = out.shkarkimi;
      env.ui.answer('q2', 'mbijetesa e ' + saved.bajt / MB + ' MB nga ' + saved.me + ': ' + (big.ok ? 'PO, të paprekur' : 'JO: ' + (big.gabim || 'bajtat ndryshuan')), big.ok ? 'ok' : 'jo');
      done();
    }
    if (!saved) {
      out.shkarkimi = { kapercyer: 'asnjë shkarkim më parë' };
      finish();
      return;
    }
    verifyEnds(env, saved.virtuale, saved.bajt, function (r) {
      r.ngaNisja = saved.runId;
      r.shkarkuarMe = saved.me;
      out.shkarkimi = r;
      finish();
    });
  }

  var SYNTAX = [
    ['let/const (ES2015)', 'let a = 1; const b = a;'],
    ['shigjeta (ES2015)', 'var f = (a) => a;'],
    ['class (ES2015)', 'class A { m() { return 1; } }'],
    ['template (ES2015)', 'var s = \x60a${1}\x60;'],
    ['destrukturim (ES2015)', 'var { a } = {}; var [b] = [];'],
    ['parametra me vlerë (ES2015)', 'function f(a = 1) { return a; }'],
    ['spread (ES2015)', 'var a = [...[1]];'],
    ['for-of (ES2015)', 'for (var x of []) { x; }'],
    ['gjenerator (ES2015)', 'function* g() { yield 1; }'],
    ['** (ES2016)', 'var a = 2 ** 3;'],
    ['async/await (ES2017)', 'async function f() { await 1; }'],
    ['object spread (ES2018)', 'var o = { ...{} };'],
    ['for await (ES2018)', 'async function f() { for await (var x of []) { x; } }'],
    ['catch pa emër (ES2019)', 'try { } catch { }'],
    ['?. (ES2020)', 'var a = null; var b = a?.b;'],
    ['?? (ES2020)', 'var a = null ?? 1;'],
    ['BigInt 1n (ES2020)', 'var a = 1n;'],
    ['||= (ES2021)', 'var a; a ||= 1;'],
    ['fusha klase (ES2022)', 'class A { x = 1; }'],
  ];

  var APIS = [
    'Promise', 'Promise.prototype.finally', 'Promise.allSettled', 'fetch', 'Object.assign', 'Object.entries',
    'Object.values', 'Object.fromEntries', 'Array.from', 'Array.prototype.includes', 'Array.prototype.flat',
    'String.prototype.padStart', 'String.prototype.includes', 'Symbol', 'Symbol.asyncIterator', 'Map', 'Set',
    'WeakMap', 'Proxy', 'Reflect', 'globalThis', 'URL', 'URLSearchParams', 'AbortController', 'TextEncoder',
    'TextDecoder', 'IntersectionObserver', 'ResizeObserver', 'requestIdleCallback', 'crypto.subtle', 'indexedDB',
    'WebAssembly', 'Intl.DateTimeFormat.prototype.formatToParts', 'Intl.RelativeTimeFormat', 'MediaSource',
    'HTMLVideoElement.prototype.getVideoPlaybackQuality', 'HTMLVideoElement.prototype.requestVideoFrameCallback',
  ];

  function lookup(base, path) {
    var parts = path.split('.');
    var value = base;
    for (var i = 0; i < parts.length; i += 1) {
      if (value === undefined || value === null) return undefined;
      value = value[parts[i]];
    }
    return value;
  }

  /** Pyetja 9, pjesa e motorit. `new Function` vetëm e përpilon kodin, nuk e ekzekuton. */
  function stepJs(env, done) {
    var w = env.window || {};
    var syntax = {};
    var apis = {};
    var missingSyntax = [];
    var missingApis = [];
    var i;
    // Kontrolli: kur platforma e ndal vetë `new Function`, çdo rresht do dilte «mungon» dhe motori do dukej i vjetër.
    var control = attempt(function () {
      return typeof new w.Function('return 1');
    });
    if (!control.ok) syntax.kapercyer = 'new Function u ndal: ' + control.gabim;
    for (i = 0; control.ok && i < SYNTAX.length; i += 1) {
      var compiled = attempt(function () {
        return typeof new w.Function(SYNTAX[i][1]);
      });
      syntax[SYNTAX[i][0]] = compiled.ok ? 'po' : 'jo: ' + compiled.gabim;
      if (!compiled.ok) missingSyntax.push(SYNTAX[i][0]);
    }
    for (i = 0; i < APIS.length; i += 1) {
      var present = attempt(function () {
        return lookup(w, APIS[i]) !== undefined;
      });
      apis[APIS[i]] = present.ok && present.vlera ? 'po' : 'jo';
      if (!(present.ok && present.vlera)) missingApis.push(APIS[i]);
    }
    var out = {
      sintaksa: syntax,
      api: apis,
      isSecureContext: w.isSecureContext === undefined ? null : !!w.isSecureContext,
      zonaEKohes: attempt(function () {
        return new w.Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Tirane' }).resolvedOptions().timeZone;
      }),
      webkitDecodedFrameCount: attempt(function () {
        return 'webkitDecodedFrameCount' in w.HTMLVideoElement.prototype;
      }),
    };
    rec(env, 'q9_js', out);
    env.ui.answer('q9js', (control.ok ? 'sintaksë që mungon: ' + (missingSyntax.length ? missingSyntax.join(', ') : 'asnjë')
      : 'sintaksa: UNRESOLVED, ' + syntax.kapercyer) +
      ' · API që mungojnë: ' + (missingApis.length ? missingApis.join(', ') : 'asnjë'), control.ok ? 'info' : 'pyetje');
    done();
  }

  function fetchProbe(env, url, expected, cb) {
    var timer = null;
    var done = once(function (result) {
      if (timer !== null) env.clear(timer);
      cb(result);
    });
    if (typeof env.fetch !== 'function') {
      done({ kaloi: false, gabim: 'fetch mungon' });
      return;
    }
    timer = env.later(function () {
      done({ kaloi: false, gabim: 'timeout' });
    }, 10000);
    try {
      env.fetch(url).then(function (response) {
        return response.text().then(function (text) {
          done({ kaloi: response.ok && text === expected, status: response.status });
        });
      }).then(null, function (error) {
        done({ kaloi: false, gabim: errorText(error) });
      });
    } catch (e) {
      done({ kaloi: false, gabim: errorText(e) });
    }
  }

  function corsResult(r, expected) {
    return { kaloi: r.ok && (expected === null || r.text === expected), status: r.status, gabim: r.gabim || null, ms: r.ms };
  }

  /** Pyetja 4: kërkesat drejt një adrese pa `Access-Control-Allow-Origin`, dhe çfarë pa serveri. */
  function stepCors(env, done) {
    if (!env.state.serverOk) {
      skipWithoutServer(env, 'q4_cors', 'q4', done);
      return;
    }
    var base = env.config.serverUrl;
    var id = env.runId;
    var tests = {};
    var out = { provat: tests };
    series(env, [
      function (next) {
        request(env, 'GET', base + '/cors/none?id=' + id + '-g', {}, function (r) {
          tests.xhrGetPaCors = corsResult(r, 'ok-none');
          next();
        });
      },
      function (next) {
        request(env, 'POST', base + '/cors/none?id=' + id + '-p', {
          headers: { Authorization: 'Bearer matje-' + id, 'Content-Type': 'application/json' },
          body: '{"prove":1}',
        }, function (r) {
          tests.xhrPostMeAuthorization = corsResult(r, 'ok-none');
          next();
        });
      },
      function (next) {
        request(env, 'GET', base + '/cors/open?id=' + id + '-c', {}, function (r) {
          tests.xhrGetKontroll = corsResult(r, 'ok-open');
          next();
        });
      },
      function (next) {
        fetchProbe(env, base + '/cors/none?id=' + id + '-f', 'ok-none', function (r) {
          tests.fetchGetPaCors = r;
          next();
        });
      },
      function (next) {
        if (!env.config.apiUrl) {
          tests.apiEVertete = { kapercyer: 'apiUrl bosh (paketo me --api-url)' };
          next();
          return;
        }
        request(env, 'GET', env.config.apiUrl, {}, function (r) {
          tests.apiEVertete = corsResult(r, null);
          tests.apiEVertete.url = env.config.apiUrl;
          next();
        });
      },
      function (next) {
        request(env, 'GET', base + '/cors/log?id=' + [id + '-g', id + '-p', id + '-c', id + '-f'].join(','), {}, function (r) {
          out.serveriPa = r.ok ? parseJson(r.text) : { gabim: r.gabim || r.status };
          next();
        });
      },
    ], function () {
      var seen = out.serveriPa && out.serveriPa[id + '-p'];
      var preflight = null;
      if (seen && seen.length !== undefined) {
        preflight = false;
        for (var i = 0; i < seen.length; i += 1) if (seen[i].method === 'OPTIONS') preflight = true;
        if (seen.length > 0) out.origjinaTeServeri = seen[0].origin;
      }
      out.verdikti = corsVerdict(tests, preflight);
      rec(env, 'q4_cors', out);
      env.ui.answer('q4', out.verdikti.tekst + (preflight === null ? '' : preflight ? ' · parapyetje: po' : ' · parapyetje: jo') +
        (tests.apiEVertete && tests.apiEVertete.kapercyer === undefined ? ' · API-ja e vërtetë: ' + (tests.apiEVertete.kaloi ? 'kaloi' : 'nuk kaloi') : ''),
      out.verdikti.lloji);
      done();
    });
  }

  /** Skedar me një bajt të përsëritur, në copa: `true` kur u shkrua i tëri. */
  function writeBlock(env, path, bytes, value) {
    var handle = null;
    try {
      handle = env.tizen.filesystem.openFile(path, 'w');
      var chunk = new Uint8Array(Math.min(bytes, MB));
      for (var i = 0; i < chunk.length; i += 1) chunk[i] = value;
      for (var written = 0; written < bytes; written += chunk.length) handle.writeData(chunk);
      handle.flush();
      handle.close();
      return { ok: true };
    } catch (e) {
      closeQuietly(handle);
      return { ok: false, gabim: errorText(e) };
    }
  }

  function sizeOf(env, path) {
    var handle = null;
    try {
      handle = env.tizen.filesystem.openFile(path, 'r');
      return handle.seek(0, 'END');
    } catch (e) {
      return -1;
    } finally {
      closeQuietly(handle);
    }
  }

  /**
   * A e zëvendëson `moveFile` skedarin në një hap? Referenca nuk e thotë. Player-i e përballon edhe «jo»-në
   * (SAM-018), ndaj përgjigjja është njohuri për platformën, jo kusht.
   *
   * Veprimi kryhet jashtë rrymës së faqes, ndaj ndërkohë skedari shihet pa pushim. Një çast pa të, ose me
   * madhësi tjetër, e provon që nuk është në një hap. E kundërta nuk provohet: thuhet vetëm sa herë u pa.
   */
  function watchReplace(env, cb) {
    var source = DIR + '/pergatitje/zevendesim.bin';
    var target = DIR + '/zevendesim.bin';
    var bytes = env.config.replaceBytes || 8 * MB;
    var out = { bajt: bytes, vezhgime: 0, mungoi: 0, madhesiTjeter: 0 };
    var before = writeBlock(env, target, bytes, 2);
    var ready = before.ok ? writeBlock(env, source, bytes, 1) : before;
    function finish(verdict) {
      out.verdikti = verdict;
      removeIfPresent(env, source, function () {
        removeIfPresent(env, target, function () {
          cb(out);
        });
      });
    }
    if (!ready.ok) {
      finish('nuk u mat: ' + ready.gabim);
      return;
    }
    tizenAsync(env, 30000, function (ok, fail) {
      env.tizen.filesystem.moveFile(source, DIR + '/', true, ok, fail);
      var until = env.now() + 3000;
      // Kufiri i numrit: një orë që nuk ecën gjatë lakut nuk guxon ta ngrijë app-in.
      while (out.vezhgime < 20000 && env.now() < until && exists(env, source)) {
        out.vezhgime += 1;
        if (!exists(env, target)) out.mungoi += 1;
        else if (sizeOf(env, target) !== bytes) out.madhesiTjeter += 1;
      }
      out.uPaDeriNeFund = !exists(env, source);
    }, function (r) {
      if (!r.ok) finish('dështoi: ' + r.gabim);
      else if (out.mungoi + out.madhesiTjeter > 0) finish('JO në një hap');
      else if (out.uPaDeriNeFund) finish('asnjë çast pa skedarin');
      else finish('nuk u pa: veprimi nisi pas vëzhgimit');
    });
  }

  /** Pyetja 1, pjesa e veprimeve: ato që adapteri bën, një nga një. */
  function stepFiles(env, done) {
    var fs = env.tizen && env.tizen.filesystem;
    var steps = {};
    var out = {
      api50: !!(fs && typeof fs.openFile === 'function'),
      apiEVjeter: !!(fs && typeof fs.resolve === 'function'),
      hapat: steps,
    };
    function finish() {
      rec(env, 'q1_skedaret', out);
      var failed = [];
      for (var name in steps) if (has(steps, name) && !steps[name].ok) failed.push(name);
      var internal = out.njesite && out.njesite.ok ? internalUnit(out.njesite.vlera) : null;
      env.ui.answer('q1', (failed.length === 0 ? 'skedarët: të gjitha veprimet OK' : 'skedarët: dështuan ' + failed.join(', ')) +
        (out.zevendesimi ? ' · zëvendësimi: ' + out.zevendesimi.verdikti + ' (' + out.zevendesimi.vezhgime + ' vëzhgime)' : '') +
        ' · ' + (internal ? internal.lloji + ' ' + internal.teLiraMB + ' MB të lira nga ' + internal.kapacitetiMB : 'STORAGE: ?'),
      failed.length === 0 && out.api50 ? 'ok' : 'jo');
      done();
    }
    if (!out.api50) {
      steps.openFile = { ok: false, gabim: 'tizen.filesystem.openFile mungon (API-ja 5.0)' };
      storageUnits(env, function (r) {
        out.njesite = r;
        finish();
      });
      return;
    }
    var text = 'SAM-002 ' + env.runId;
    series(env, [
      function (next) {
        ensureDir(env, DIR, function (r) {
          steps.krijoDosjen = r;
          next();
        });
      },
      function (next) {
        steps.shkruaj = writeText(env, DIR + '/prova.txt', text);
        var read = readText(env, DIR + '/prova.txt');
        steps.lexo = read.ok ? { ok: read.vlera === text } : read;
        next();
      },
      function (next) {
        // `rename`: kështu e merr një blob emrin e vet pas verifikimit.
        tizenAsync(env, 10000, function (ok, fail) {
          fs.rename(DIR + '/prova.txt', 'prova-2.txt', ok, fail);
        }, function (r) {
          steps.riemerto = r.ok ? { ok: exists(env, DIR + '/prova-2.txt') && !exists(env, DIR + '/prova.txt') } : r;
          next();
        });
      },
      function (next) {
        // Rruga e çdo shkrimi të adapterit: `moveFile` merr dosjen, emri mbetet, dhe skedari i vjetër mbishkruhet.
        writeText(env, DIR + '/pergatitje/b.txt', 'A');
        writeText(env, DIR + '/b.txt', 'B');
        tizenAsync(env, 10000, function (ok, fail) {
          fs.moveFile(DIR + '/pergatitje/b.txt', DIR + '/', true, ok, fail);
        }, function (r) {
          var after = readText(env, DIR + '/b.txt');
          steps.mbishkruajMeMoveFile = r.ok ? { ok: after.ok && after.vlera === 'A' && !exists(env, DIR + '/pergatitje/b.txt') } : r;
          next();
        });
      },
      function (next) {
        watchReplace(env, function (r) {
          out.zevendesimi = r;
          next();
        });
      },
      function (next) {
        tizenAsync(env, 10000, function (ok, fail) {
          fs.listDirectory(DIR, ok, fail);
        }, function (r) {
          var names = r.ok && r.vlera ? r.vlera : [];
          var found = false;
          for (var i = 0; i < names.length; i += 1) if (String(names[i]).split('/').pop() === 'prova-2.txt') found = true;
          steps.listo = r.ok ? { ok: found, emra: names.length } : r;
          next();
        });
      },
      function (next) {
        var uri = attempt(function () {
          return fs.toURI(DIR + '/prova-2.txt');
        });
        steps.toURI = uri.ok ? { ok: /^file:\/\//.test(String(uri.vlera)), vlera: String(uri.vlera) } : uri;
        next();
      },
      function (next) {
        removeFile(env, DIR + '/prova-2.txt', function (r) {
          steps.fshi = r.ok ? { ok: !exists(env, DIR + '/prova-2.txt') } : r;
          removeIfPresent(env, DIR + '/b.txt', function () {
            next();
          });
        });
      },
      function (next) {
        // Nisja e radhës, pas rindezjes, e kërkon këtë skedar (`stepSurvival`).
        steps.skedariIMbijeteses = writeText(env, DIR + '/mbijetesa.txt', env.runId + ' ' + new Date(env.now()).toISOString());
        if (steps.skedariIMbijeteses.ok) storeSet(env, 'sam002.mbijetesa', env.runId);
        next();
      },
      function (next) {
        storageUnits(env, function (r) {
          out.njesite = r;
          next();
        });
      },
    ], finish);
  }

  /** Pyetjet 2 dhe 3: 200 MB me `tizen.download`, me `Authorization` të provës, pastaj modeli i bajtave. */
  function stepDownload(env, done) {
    if (!env.state.serverOk) {
      skipWithoutServer(env, 'q2_shkarkimi', 'q2', function () {
        skipWithoutServer(env, 'q3_header', 'q3', done);
      });
      return;
    }
    var mb = env.config.downloadMB || 200;
    var name = 'shkarkim-' + mb + 'mb.bin';
    var id = env.runId + '-d';
    var token = 'matje-' + env.runId;
    var url = env.config.serverUrl + '/data/' + mb + '?id=' + id;
    // E para është ajo e adapterit (nëndosje e `wgt-private`). Të tjerat tregojnë ku ndalet platforma.
    var destinations = [DIR, 'wgt-private', 'downloads'];
    var out = { madhesiaMB: mb, provat: [] };

    function attemptAt(index) {
      if (index >= destinations.length) {
        finish(null);
        return;
      }
      var destination = destinations[index];
      var target = destination + '/' + name;
      removeIfPresent(env, target, function () {
        downloadFile(env, {
          url: url,
          destination: destination,
          fileName: name,
          headers: { Authorization: 'Bearer ' + token },
          stallMs: 60000,
          label: 'Shkarkimi ' + mb + ' MB → ' + destination,
        }, function (r) {
          r.destinacioni = destination;
          out.provat.push(r);
          if (r.ok) finish(r);
          else attemptAt(index + 1);
        });
      });
    }

    function finish(success) {
      if (!success) {
        out.verdikti = 'asnjë destinacion nuk e pranoi shkarkimin';
        rec(env, 'q2_shkarkimi', out);
        env.ui.answer('q2', 'shkarkimi DËSHTOI kudo: ' + out.provat[out.provat.length - 1].gabim, 'jo');
        checkHeader(env, id, token, done);
        return;
      }
      env.state.destination = success.destinacioni;
      out.destinacioni = success.destinacioni;
      out.sekonda = success.sekonda;
      out.mbPerSekonde = success.sekonda > 0 ? round1(mb / success.sekonda) : null;
      out.rrugaERaportuar = success.rruga;
      out.riemertuar = success.riemertuar;
      verifyPattern(env, success.virtuale, mb * MB, function (v) {
        out.verifikimi = v;
        if (v.ok && success.destinacioni !== 'downloads') {
          storeSet(env, 'sam002.shkarkimi', JSON.stringify({ virtuale: success.virtuale, bajt: mb * MB, runId: env.runId, me: new Date(env.now()).toISOString() }));
        }
        rec(env, 'q2_shkarkimi', out);
        env.ui.answer('q2', mb + ' MB në ' + success.sekonda + ' s' +
          (out.mbPerSekonde === null ? '' : ' (' + out.mbPerSekonde + ' MB/s)') + ' → ' + success.destinacioni +
          ' · bajtat: ' + (v.ok ? 'të saktë' : 'GABIM te ' + (v.mosperputhjaEPare > -1 ? v.mosperputhjaEPare : v.gabim || v.madhesia)) +
          (success.destinacioni === DIR ? '' : ' · KUJDES: nëndosja e adapterit u refuzua'),
        v.ok && success.destinacioni === DIR ? 'ok' : 'jo');
        function after() {
          checkHeader(env, id, token, done);
        }
        // `downloads` është hapësirë e përbashkët: nuk e fshin çinstalimi, ndaj fshihet këtu.
        if (success.destinacioni === 'downloads') removeIfPresent(env, success.virtuale, after);
        else after();
      });
    }

    ensureDir(env, DIR, function (dir) {
      out.dosjaEkzistonte = dir.ok;
      attemptAt(0);
    });
  }

  function checkHeader(env, id, token, done) {
    request(env, 'GET', env.config.serverUrl + '/headers/' + id, {}, function (r) {
      var out;
      if (!r.ok) {
        out = { ok: false, gabim: r.gabim || 'status ' + r.status };
      } else {
        var list = parseJson(r.text) || [];
        var arrived = false;
        var other = false;
        var agents = [];
        for (var i = 0; i < list.length; i += 1) {
          if (list[i].authorization === 'Bearer ' + token) arrived = true;
          else if (list[i].authorization) other = true;
          if (list[i].userAgent && agents.indexOf(list[i].userAgent) === -1) agents.push(list[i].userAgent);
        }
        out = {
          ok: true,
          kerkesa: list.length,
          authorizationMberriti: arrived,
          authorizationTjeter: other,
          userAgent: agents,
          emratEHeaderave: list.length > 0 ? list[0].headerNames : [],
        };
      }
      rec(env, 'q3_header', out);
      var text = !out.ok ? 'UNRESOLVED: ' + out.gabim
        : out.kerkesa === 0 ? 'UNRESOLVED: shkarkimi nuk arriti te serveri'
          : out.authorizationMberriti ? 'Authorization: Bearer mbërriti te serveri (' + out.kerkesa + ' kërkesa)'
            : 'Authorization NUK mbërriti (' + out.kerkesa + ' kërkesa)';
      env.ui.answer('q3', text, out.ok && out.kerkesa > 0 ? (out.authorizationMberriti ? 'ok' : 'jo') : 'pyetje');
      done();
    });
  }

  /** Pyetja 5: videoja e shkarkuar, me çdo `src` të mundshëm, dhe AVPlay. */
  function stepLocalPlayback(env, done) {
    if (!env.state.serverOk) {
      env.ui.answer('q5av', 'UNRESOLVED: serveri i provës nuk u arrit', 'pyetje');
      skipWithoutServer(env, 'q5_luajtja_lokale', 'q5', done);
      return;
    }
    var media = 'h264-1080p.mp4';
    var network = env.config.serverUrl + '/media/' + media;
    var destination = env.state.destination || DIR;
    var out = { skedari: media, video: {}, avplay: {} };
    function finish(cleanupPath) {
      rec(env, 'q5_luajtja_lokale', out);
      function summarize(results) {
        var parts = [];
        var local = false;
        for (var name in results) if (has(results, name)) {
          parts.push(name + ' ' + results[name].verdikti);
          if (name !== 'rrjeti' && results[name].verdikti === 'luan') local = true;
        }
        return { text: parts.join(' · '), kind: local ? 'ok' : 'jo' };
      }
      if (!out.shkarkimi.ok) {
        env.ui.answer('q5', 'videoja nuk u shkarkua: ' + out.shkarkimi.gabim, 'jo');
        env.ui.answer('q5av', 'pa skedar lokal, nuk u provua', 'pyetje');
      } else {
        var video = summarize(out.video);
        var avplay = summarize(out.avplay);
        // Vendos forma e player-it: pa të, «luan» për `.mp4` nuk thotë asgjë për të.
        var asPlayer = out.video.siPlayer && out.video.siPlayer.verdikti === 'luan' && out.imazhiLokal && out.imazhiLokal.verdikti === 'shfaqet';
        env.ui.answer('q5', video.text + ' · imazhi lokal ' + (out.imazhiLokal ? out.imazhiLokal.verdikti : 'pa provuar'), asPlayer ? 'ok' : 'jo');
        env.ui.answer('q5av', avplay.text, avplay.kind);
      }
      if (cleanupPath && destination === 'downloads') removeIfPresent(env, cleanupPath, done);
      else done();
    }
    removeIfPresent(env, destination + '/' + media, function () {
      downloadFile(env, { url: network, destination: destination, fileName: media, headers: {}, stallMs: 30000, label: 'Videoja lokale' }, function (d) {
        out.shkarkimi = { ok: d.ok, gabim: d.gabim || null, sekonda: d.sekonda, rruga: d.rruga || null };
        if (!d.ok) {
          finish(null);
          return;
        }
        var uri = attempt(function () {
          return String(env.tizen.filesystem.toURI(d.virtuale));
        });
        var absolute = d.rruga && d.rruga.charAt(0) === '/' ? d.rruga : uri.ok ? uri.vlera.replace(/^file:\/\//, '') : null;
        var sources = [];
        if (uri.ok) sources.push(['toURI', uri.vlera]);
        if (absolute && (!uri.ok || 'file://' + absolute !== uri.vlera)) sources.push(['fileAbsolute', 'file://' + absolute]);
        if (absolute) sources.push(['rrugaAbsolute', absolute]);
        var tasks = [];
        function videoTask(label, src) {
          return function (next) {
            env.ui.status('Luajtja lokale: <video> me ' + label + '…');
            playVideo(env, src, function (v) {
              v.src = src;
              out.video[label] = v;
              next();
            });
          };
        }
        function avTask(label, src) {
          return function (next) {
            env.ui.status('Luajtja lokale: AVPlay me ' + label + '…');
            avplayProbe(env, src, function (a) {
              a.src = src;
              out.avplay[label] = a;
              next();
            });
          };
        }
        for (var i = 0; i < sources.length; i += 1) tasks.push(videoTask(sources[i][0], sources[i][1]));
        tasks.push(videoTask('rrjeti', network));
        tasks.push(function (next) {
          env.ui.status('Luajtja lokale: <video> me blob:…');
          blobVideo(env, d.virtuale, function (v) {
            out.video.blob = v;
            next();
          });
        });
        tasks.push(function (next) {
          asPlayerStores(env, network, destination, 'a', function (src, error, path) {
            if (!src) {
              out.video.siPlayer = { verdikti: 'nuk u ruajt', gabim: error };
              next();
              return;
            }
            out.leximi64KB = readSpeed(env, path);
            playVideo(env, src, function (v) {
              v.src = src;
              out.video.siPlayer = v;
              removeIfPresent(env, path, next);
            });
          });
        });
        tasks.push(function (next) {
          asPlayerStores(env, env.config.serverUrl + '/media/img.jpg', destination, 'b', function (src, error, path) {
            if (!src) {
              out.imazhiLokal = { verdikti: 'nuk u ruajt', gabim: error };
              next();
              return;
            }
            loadImage(env, src, function (r) {
              out.imazhiLokal = r;
              removeIfPresent(env, path, next);
            });
          });
        });
        for (var j = 0; j < sources.length; j += 1) tasks.push(avTask(sources[j][0], sources[j][1]));
        tasks.push(avTask('rrjeti', network));
        series(env, tasks, function () {
          finish(d.virtuale);
        });
      });
    });
  }

  /**
   * Siç e ruan player-i: shkarkim me emrin `<sha256>.part`, riemërtim te `<sha256>`, pa prapashtesë. Një
   * platformë që e gjen formatin nga emri do jepte «luan» për `video.mp4` dhe ekran bosh te player-i.
   * `cb(uri)`, ose `cb(null, gabimi)`.
   */
  function asPlayerStores(env, url, destination, digit, cb) {
    var name = new Array(65).join(digit);
    var fs = env.tizen.filesystem;
    removeIfPresent(env, destination + '/' + name, function () {
      downloadFile(env, { url: url, destination: destination, fileName: name + '.part', headers: {}, stallMs: 30000, label: 'Siç e ruan player-i' }, function (d) {
        if (!d.ok) {
          cb(null, d.gabim);
          return;
        }
        tizenAsync(env, 10000, function (ok, fail) {
          fs.rename(d.virtuale, name, ok, fail);
        }, function (r) {
          var uri = r.ok ? attempt(function () {
            return String(fs.toURI(destination + '/' + name));
          }) : r;
          if (uri.ok) cb(uri.vlera, null, destination + '/' + name);
          else cb(null, uri.gabim);
        });
      });
    });
  }

  /** Sa shpejt jep disku copat 64 KB që player-i lexon për sha256. */
  function readSpeed(env, path) {
    return attempt(function () {
      var handle = env.tizen.filesystem.openFile(path, 'r');
      var started = env.now();
      var total = 0;
      var slowest = 0;
      try {
        while (total < 8 * MB) {
          var before = env.now();
          var bytes = handle.readData(64 * 1024);
          slowest = Math.max(slowest, env.now() - before);
          if (!bytes.length) break;
          total += bytes.length;
          if (bytes.length < 64 * 1024) break;
        }
      } finally {
        handle.close();
      }
      return { bajt: total, ms: env.now() - started, copaMeENgadalteMs: slowest };
    });
  }

  function blobVideo(env, path, cb) {
    var w = env.window || {};
    if (!w.Blob || !w.URL || typeof w.URL.createObjectURL !== 'function') {
      cb({ verdikti: 'mungon', gabim: 'Blob ose URL.createObjectURL mungon' });
      return;
    }
    var read = attempt(function () {
      var handle = env.tizen.filesystem.openFile(path, 'r');
      try {
        return handle.readData();
      } finally {
        handle.close();
      }
    });
    if (!read.ok) {
      cb({ verdikti: 'nuk u lexua', gabim: read.gabim });
      return;
    }
    var url;
    try {
      url = w.URL.createObjectURL(new w.Blob([read.vlera], { type: 'video/mp4' }));
    } catch (e) {
      cb({ verdikti: 'gabim', gabim: errorText(e) });
      return;
    }
    playVideo(env, url, function (v) {
      try {
        w.URL.revokeObjectURL(url);
      } catch (e) {
        // u lirua tashmë
      }
      v.bajt = read.vlera.length;
      cb(v);
    });
  }

  var TYPES = [
    'video/mp4',
    'video/mp4; codecs="avc1.640029"',
    'video/mp4; codecs="avc1.640029, mp4a.40.2"',
    'video/mp4; codecs="hvc1.1.6.L120.90"',
    'video/mp4; codecs="hev1.1.6.L120.90"',
    'video/mp4; codecs="hvc1.1.6.L150.90"',
    'video/webm; codecs="vp9"',
    'video/webm; codecs="vp09.00.40.08"',
    'video/mp4; codecs="av01.0.08M.08"',
    'video/mp4; codecs="av01.0.12M.08"',
    'audio/mp4; codecs="mp4a.40.2"',
  ];

  function loadImage(env, url, cb) {
    var timer = null;
    var image = new env.window.Image();
    var done = once(function (result) {
      if (timer !== null) env.clear(timer);
      cb(result);
    });
    timer = env.later(function () {
      done({ verdikti: 'timeout' });
    }, 15000);
    image.onload = function () {
      done({ verdikti: image.naturalWidth > 0 ? 'shfaqet' : 'bosh', permasat: image.naturalWidth + 'x' + image.naturalHeight });
    };
    image.onerror = function () {
      done({ verdikti: 'gabim' });
    };
    image.src = url;
  }

  /** Pyetja 9, pjesa e formateve: `canPlayType` dhe skedarë të vërtetë nga `manifest.json`. */
  function stepFormats(env, done) {
    if (!env.state.serverOk) {
      skipWithoutServer(env, 'q9_formatet', 'q9', done);
      return;
    }
    var out = { canPlayType: {}, mediaSource: {}, skedaret: {} };
    var w = env.window || {};
    request(env, 'GET', env.config.serverUrl + '/media/manifest.json', {}, function (r) {
      var manifest = r.ok ? parseJson(r.text) : null;
      var files = manifest && manifest.files ? manifest.files : [];
      out.manifest = r.ok ? files.length + ' skedarë' : 'mungon: ' + (r.gabim || r.status) + ' (npm run measure:media)';
      var types = TYPES.slice();
      var i;
      for (i = 0; i < files.length; i += 1) if (files[i].kind === 'video' && types.indexOf(files[i].mime) === -1) types.push(files[i].mime);
      var probe = env.doc.createElement('video');
      for (i = 0; i < types.length; i += 1) {
        var type = types[i];
        var answer = attempt(function () {
          return probe.canPlayType(type);
        });
        out.canPlayType[type] = answer.ok ? answer.vlera || '(bosh)' : answer.gabim;
        out.mediaSource[type] = w.MediaSource && typeof w.MediaSource.isTypeSupported === 'function'
          ? attempt(function () {
            return w.MediaSource.isTypeSupported(type);
          }).vlera
          : 'mungon';
      }
      var tasks = [];
      function fileTask(file) {
        var url = env.config.serverUrl + '/media/' + file.name;
        return function (next) {
          env.ui.status('Formatet: ' + file.label + '…');
          function store(result) {
            result.lloji = file.label;
            out.skedaret[file.name] = result;
            next();
          }
          if (file.kind === 'image') loadImage(env, url, store);
          else playVideo(env, url, store);
        };
      }
      // `h264-1080p-pa-ze.mp4` i shërben pyetjes 6 dhe fotot hapit të SAM-013; këtu do ishin përsëritje.
      for (i = 0; i < files.length; i += 1) {
        if (files[i].name !== 'h264-1080p-pa-ze.mp4' && BIG_IMAGES.indexOf(files[i].name) === -1) tasks.push(fileTask(files[i]));
      }
      series(env, tasks, function () {
        rec(env, 'q9_formatet', out);
        var parts = [];
        // Imazhet dallohen vetëm nga prapashtesa; videot nga emri.
        for (var name in out.skedaret) if (has(out.skedaret, name)) {
          parts.push((/^img\./.test(name) ? name.slice(4) : name.replace(/\.[a-z0-9]+$/, '')) + ' ' + out.skedaret[name].verdikti);
        }
        env.ui.answer('q9', parts.length ? parts.join(' · ') : out.manifest, 'info');
        done();
      });
    });
  }

  function decoderRounds(env, file, max, cb) {
    var rounds = [];
    var count = 1;
    function next() {
      if (count > max) {
        cb(rounds);
        return;
      }
      env.ui.status('Dekoderat: ' + count + ' video njëkohësisht (' + file + ')…');
      var sources = [];
      for (var i = 0; i < count; i += 1) sources.push(env.config.serverUrl + '/media/' + file + '?n=' + count + '-' + i);
      playVideos(env, sources, { warmupMs: 3000, windowMs: 6000 }, function (results) {
        rounds.push({ numri: count, videot: results });
        count += 1;
        // Pushim: elementet e hequra e lirojnë dekoderin me vonesë.
        env.later(next, 1500);
      });
    }
    next();
  }

  /** Pyetja 6. Me zë si videot e vërteta; kur nuk arrin maksimumin, përsëritet pa zë. */
  function stepDecoders(env, done) {
    if (!env.state.serverOk) {
      skipWithoutServer(env, 'q6_dekoderat', 'q6', done);
      return;
    }
    var max = env.config.maxVideos || 4;
    var out = {};
    decoderRounds(env, 'h264-1080p.mp4', max, function (rounds) {
      out.meZe = { skedari: 'h264-1080p.mp4', maksimumi: maxConcurrent(rounds), raundet: rounds };
      function finish() {
        out.maxConcurrentVideos = out.meZe.maksimumi;
        // Krahasohet me `q0_motori.kujtesa`: sa mbeti pas videove, me të njëjtin app hapur.
        out.kujtesa = memory(env);
        rec(env, 'q6_dekoderat', out);
        env.ui.answer('q6', 'H.264 1080p njëkohësisht: ' + out.meZe.maksimumi + (out.paZe ? ' (pa zë: ' + out.paZe.maksimumi + ')' : '') +
          ' nga ' + max + ' të provuara', out.meZe.maksimumi > 0 ? 'ok' : 'jo');
        done();
      }
      if (out.meZe.maksimumi >= max) {
        finish();
        return;
      }
      decoderRounds(env, 'h264-1080p-pa-ze.mp4', max, function (silent) {
        out.paZe = { skedari: 'h264-1080p-pa-ze.mp4', maksimumi: maxConcurrent(silent), raundet: silent };
        finish();
      });
    });
  }

  // ---------------------------------------------------------------- SAM-013: foto 12 MP pranë videos

  /** Dy foto të ndryshme, që motori të mos e ndajë figurën e dekoduar mes tyre. */
  var BIG_IMAGES = ['foto-12mp-a.jpg', 'foto-12mp-b.jpg'];
  /** Shkruhet para provës së fotos dhe fshihet pas saj. Kur e gjen nisja e radhës, app-i u mbyll në mes të provës. */
  var BIG_IMAGE_MARK = 'sam002.foto12mp';
  var BIG_IMAGE_PHASES = [['nje', 'një foto'], ['dy', 'dy foto'], ['nderrimi', 'ndërrimi']];

  /**
   * Një foto si e ngarkon `ImagePair` i player-it (LG-054): `<img>` në faqe, dhe `decode()` kur motori e ka. `visible`:
   * del në ekran; përndryshe pret e fshehur, si imazhi i radhës. Matet koha nga `src` te `load`, dhe nga `load` te
   * `decode()`.
   */
  function loadBigImage(env, url, visible, cb) {
    var image = new env.window.Image();
    var started = env.now();
    var out = { verdikti: 'timeout', permasat: null, ngarkimiMs: null, dekodimi: null };
    var timer = null;
    var done = once(function () {
      if (timer !== null) env.clear(timer);
      cb(image, out);
    });
    timer = env.later(done, 20000);
    image.style.width = '640px';
    image.style.height = '360px';
    image.style.objectFit = 'contain';
    image.style.display = visible ? 'block' : 'none';
    image.onload = function () {
      var loaded = env.now();
      out.ngarkimiMs = loaded - started;
      out.permasat = image.naturalWidth + 'x' + image.naturalHeight;
      out.verdikti = image.naturalWidth > 0 ? (visible ? 'shfaqet' : 'gati') : 'bosh';
      if (typeof image.decode !== 'function') {
        out.dekodimi = 'pa decode(): motori e dekodon kur e vizaton';
        done();
        return;
      }
      var decoding = attempt(function () {
        return image.decode();
      });
      if (!decoding.ok || !decoding.vlera || typeof decoding.vlera.then !== 'function') {
        out.dekodimi = decoding.ok ? 'decode() nuk ktheu premtim' : 'decode() hodhi: ' + decoding.gabim;
        done();
        return;
      }
      decoding.vlera.then(function () {
        out.dekodimi = (env.now() - loaded) + ' ms';
        done();
      }, function (e) {
        out.dekodimi = 'decode() dështoi: ' + errorText(e);
        done();
      });
    };
    image.onerror = function () {
      out.verdikti = 'gabim';
      done();
    };
    var host = env.doc.getElementById('videot');
    if (host) host.appendChild(image);
    image.src = url;
  }

  /** Si `ImagePair.empty()`: pa `src` dhe e fshehur. `remove`: edhe elementi del nga faqja. */
  function dropImage(env, image, remove) {
    try {
      image.style.display = 'none';
      image.removeAttribute('src');
      if (remove) env.doc.getElementById('videot').removeChild(image);
    } catch (e) {
      // u hoq tashmë
    }
  }

  /**
   * Përgjigjja në ekran. Kalon kur videoja luajti në çdo fazë dhe të dyja fotot u hapën 4000×3000. Kujtesa jepet si
   * rënia më e madhe e kujtesës së lirë të TV-së nga fillimi: aty duket figura e dekoduar, jo te kujtesa e JavaScript-it.
   */
  function bigImageSummary(out) {
    var parts = [];
    var ok = true;
    var lowest = null;
    for (var i = 0; i < BIG_IMAGE_PHASES.length; i += 1) {
      var label = BIG_IMAGE_PHASES[i][1];
      var phase = out.fazat[BIG_IMAGE_PHASES[i][0]];
      if (!phase) {
        parts.push(label + ': nuk u arrit');
        ok = false;
        continue;
      }
      var text = label + ': video ' + phase.video.verdikti;
      if (phase.video.verdikti !== 'luan') ok = false;
      if (phase.foto) {
        text += ', foto ' + (phase.foto.permasat ? phase.foto.permasat + ' ' : '') + phase.foto.verdikti;
        if ((phase.foto.verdikti !== 'shfaqet' && phase.foto.verdikti !== 'gati') || phase.foto.permasat !== '4000x3000') ok = false;
      }
      parts.push(text);
      var free = phase.kujtesa && phase.kujtesa.teLiraMB;
      if (free && free.ok && typeof free.vlera === 'number' && (lowest === null || free.vlera < lowest.mb)) lowest = { mb: free.vlera, label: label };
    }
    var before = out.para && out.para.teLiraMB;
    if (lowest !== null && before && before.ok && typeof before.vlera === 'number') {
      parts.push('kujtesa e lirë ' + round1(lowest.mb - before.vlera) + ' MB (' + lowest.label + ')');
    }
    return { text: parts.join(' · '), ok: ok };
  }

  /**
   * SAM-013, kriteri 3, para orës së plotë me player-in: një foto 4000×3000 pranë një videoje 1080p, si i shfaq
   * player-i. «Një foto»: A në ekran. «Dy foto»: B ngarkohet dhe dekodohet e fshehur, si imazhi i radhës, ndërsa A
   * shihet. «Ndërrimi»: B del dhe A lirohet. Pas çdo faze: a eci videoja, dhe kujtesa.
   *
   * Një foto 12 MP e dekoduar zë rreth 46 MB, dhe TV-ja e mbyll mbi 120 MB një app të instaluar me Developer Mode
   * ([Samsung](https://developer.samsung.com/smarttv/develop/faq/other-features.html)). Po e mbylli, app-i nuk e shkruan
   * dot vetë: e thotë nisja e radhës, nga gjurma `BIG_IMAGE_MARK`. Hapi është i fundit i suitës, që një mbyllje të mos
   * marrë me vete asnjë përgjigje tjetër.
   *
   * Çdo pritje ka afatin e vet: manifesti 10 s, çdo foto 20 s, çdo fazë 10 s, ngjarja 15 s, gjithsej nën 2 minuta dhe
   * nën afatin e suitës (3). Pra gjurma e fshin vetë hapi sa kohë app-i jeton; mbetet vetëm kur app-i mbyllet.
   */
  function stepBigImage(env, done) {
    if (!env.state.serverOk) {
      skipWithoutServer(env, 's13_foto12mp', 's13', done);
      return;
    }
    var base = env.config.serverUrl + '/media/';
    var windowMs = 10000;
    var out = { para: null, fazat: {} };
    var images = [];
    var video = null;

    /** Një fazë: përgatitja, pastaj dritarja ku videoja duhet të ecë, pastaj kujtesa. */
    function phase(name, prepare) {
      return function (next) {
        prepare(function (photo) {
          var first = sampleVideo(video);
          env.later(function () {
            var record = { video: describePlayback(video, first, sampleVideo(video), windowMs), kujtesa: memory(env) };
            if (photo) record.foto = photo;
            out.fazat[name] = record;
            next();
          }, windowMs);
        });
      };
    }
    function photo(file, visible) {
      return function (ready) {
        loadBigImage(env, base + file, visible, function (image, result) {
          images.push(image);
          ready(result);
        });
      };
    }
    function finish() {
      stopVideo(video);
      for (var i = 0; i < images.length; i += 1) dropImage(env, images[i], true);
      // Pushim: figura e dekoduar dhe dekoderi lirohen me vonesë.
      env.later(function () {
        out.pas = memory(env);
        env.state.bigImage = false;
        storeSet(env, BIG_IMAGE_MARK, '');
        var summary = bigImageSummary(out);
        rec(env, 's13_foto12mp', out);
        env.ui.answer('s13', summary.text, summary.ok ? 'ok' : 'jo');
        sendEvent(env, { lloji: 'foto-12mp', ndodhi: 'mbaroi, app-i mbijetoi' }, function () {
          done();
        });
      }, 3000);
    }

    request(env, 'GET', base + 'manifest.json', {}, function (r) {
      var manifest = r.ok ? parseJson(r.text) : null;
      var names = [];
      var files = manifest && manifest.files ? manifest.files : [];
      for (var i = 0; i < files.length; i += 1) names.push(files[i].name);
      if (names.indexOf(BIG_IMAGES[0]) === -1 || names.indexOf(BIG_IMAGES[1]) === -1) {
        rec(env, 's13_foto12mp', { kapercyer: 'fotot 12 MP mungojnë te serveri i provës' });
        env.ui.answer('s13', 'UNRESOLVED: fotot 12 MP mungojnë te laptopi (npm run measure:media)', 'pyetje');
        done();
        return;
      }
      out.para = memory(env);
      storeSet(env, BIG_IMAGE_MARK, env.runId);
      env.state.bigImage = true;
      sendEvent(env, { lloji: 'foto-12mp', ndodhi: 'nisi: po u mbyll app-i tani, e mbylli TV-ja' });
      video = startVideo(env, base + 'h264-1080p.mp4?foto', 640);
      // Videoja ngrohet, dhe gjurma ka kohë të shkruhet në disk, para fotos së parë.
      env.later(function () {
        series(env, [
          phase('nje', photo(BIG_IMAGES[0], true)),
          phase('dy', photo(BIG_IMAGES[1], false)),
          phase('nderrimi', function (ready) {
            if (images.length === 2) {
              images[1].style.display = 'block';
              dropImage(env, images[0], false);
            }
            ready(null);
          }),
        ], finish);
      }, 3000);
    });
  }

  /**
   * Pyetja 1, mbushja: sa MB shkruhen para gabimit, me hapa nga 50 MB, deri në kufirin e sigurisë.
   * Pastrimi është i detyrueshëm, edhe kur shtypet Back gjatë provës.
   */
  function stepFill(env, done) {
    var fs = env.tizen && env.tizen.filesystem;
    var path = DIR + '/mbushje.bin';
    var chunkBytes = env.config.fillChunkBytes || MB;
    var maxMB = env.config.fillMaxMB || 2048;
    var reserveMB = env.config.fillReserveMB || 1024;
    var out = { kufiriMaksMB: maxMB, rezervaMB: reserveMB };
    function finish() {
      env.state.filling = false;
      rec(env, 'q1_mbushja', out);
      var w = out.shkruar;
      var text = out.kapercyer ? 'mbushja: ' + out.kapercyer
        : !w ? 'mbushja: ' + out.gabim
          : 'mbushja: ' + w.mb + ' MB, ' + (w.ndaloi === 'kufiri i sigurisë' ? 'pa gabim deri në kufirin ' + out.kufiriMB + ' MB' : 'ndaloi: ' + w.ndaloi) +
            (w.mbPerSekonde === null ? '' : ', ' + w.mbPerSekonde + ' MB/s') + ' · pastrimi: ' + out.pastrimi;
      env.ui.answer('q1m', text, out.gabim || (out.pastrimi && out.pastrimi !== 'u fshi') ? 'jo' : out.kapercyer ? 'pyetje' : 'ok');
      if (env.exitRequested) {
        env.exit();
        return;
      }
      done();
    }
    storageUnits(env, function (before) {
      var available = internalFreeBytes(before);
      var limitMB = fillLimitMB(available, maxMB, reserveMB, env.config.fillFallbackMB || 300);
      out.kufiriMB = limitMB;
      out.hapesira = { para: toMB(available) };
      if (!fs || typeof fs.openFile !== 'function') {
        out.gabim = 'tizen.filesystem.openFile mungon';
        finish();
        return;
      }
      if (limitMB <= 0) {
        out.kapercyer = 'hapësira e lirë (' + toMB(available) + ' MB) nuk e kalon rezervën prej ' + reserveMB + ' MB';
        finish();
        return;
      }
      var handle;
      try {
        handle = fs.openFile(path, 'w');
      } catch (e) {
        out.gabim = 'openFile: ' + errorText(e);
        finish();
        return;
      }
      if (typeof handle.writeData !== 'function') {
        closeQuietly(handle);
        out.gabim = 'FileHandle.writeData mungon';
        removeIfPresent(env, path, finish);
        return;
      }
      env.state.filling = true;
      var chunk = new Uint8Array(chunkBytes);
      for (var i = 0; i < chunkBytes; i += 1) chunk[i] = (i * 31 + 7) & 255;
      var limitChunks = Math.floor((limitMB * MB) / chunkBytes);
      var stepChunks = Math.max(1, Math.round((50 * MB) / chunkBytes));
      var batchChunks = Math.max(1, Math.round((10 * MB) / chunkBytes));
      var written = 0;
      var steps = [];
      var stoppedBy = null;
      var started = env.now();
      function mbOf(chunks) {
        return round1((chunks * chunkBytes) / MB);
      }
      function batch() {
        // Para shkrimit, jo pas tij: Back nuk duhet të presë edhe 10 MB të tjera.
        if (env.exitRequested) {
          stoppedBy = 'u ndërpre me Back';
          finishWrite();
          return;
        }
        var end = Math.min(written + batchChunks, limitChunks);
        try {
          while (written < end) {
            handle.writeData(chunk);
            written += 1;
            if (written % stepChunks === 0) steps.push({ mb: mbOf(written), sekonda: round1((env.now() - started) / 1000) });
          }
        } catch (e) {
          stoppedBy = errorText(e);
        }
        if (stoppedBy === null && written >= limitChunks) stoppedBy = 'kufiri i sigurisë';
        if (stoppedBy !== null) {
          finishWrite();
          return;
        }
        env.ui.status('Mbushja: ' + mbOf(written) + ' / ' + limitMB + ' MB… (Back e ndërpret dhe pastron)');
        env.later(batch, 0);
      }
      function finishWrite() {
        var seconds = (env.now() - started) / 1000;
        var size = null;
        try {
          handle.flush();
          size = handle.seek(0, 'END');
        } catch (e) {
          out.flush = errorText(e);
        }
        closeQuietly(handle);
        out.shkruar = {
          mb: mbOf(written),
          bajtNeDisk: size,
          ndaloi: stoppedBy,
          sekonda: round1(seconds),
          mbPerSekonde: seconds > 0 ? round1(mbOf(written) / seconds) : null,
          hapat: steps,
        };
        storageUnits(env, function (during) {
          out.hapesira.pasShkrimit = toMB(internalFreeBytes(during));
          removeFile(env, path, function (r) {
            out.pastrimi = r.ok && !exists(env, path) ? 'u fshi' : 'KUJDES: nuk u fshi: ' + (r.gabim || 'skedari mbeti');
            storageUnits(env, function (after) {
              out.hapesira.pasPastrimit = toMB(internalFreeBytes(after));
              finish();
            });
          });
        });
      }
      batch();
    });
  }

  // ================================================================ rrjedha dhe ekrani

  function createEnv(w, config) {
    var doc = w.document;
    var report = {
      schema: 'sam002/1',
      runId: 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
      startedAt: new Date().toISOString(),
      mode: 'shpejte',
      app: { paketa: 'ABSMatje02', versioni: VERSION },
      results: {},
      log: [],
    };
    var status = doc.getElementById('gjendja');
    var store = null;
    try {
      store = w.localStorage;
    } catch (e) {
      store = null;
    }
    var env = {
      config: config || {},
      runId: report.runId,
      report: report,
      window: w,
      doc: doc,
      tizen: w.tizen,
      webapis: w.webapis,
      store: store,
      XHR: w.XMLHttpRequest,
      fetch: typeof w.fetch === 'function' ? function (url) {
        return w.fetch(url);
      } : null,
      later: function (fn, ms) {
        return w.setTimeout(fn, ms);
      },
      clear: function (timer) {
        w.clearTimeout(timer);
      },
      now: function () {
        return Date.now();
      },
      state: {},
      exitRequested: false,
      log: function (line) {
        if (report.log.length < 400) report.log.push(line);
        if (w.console && w.console.log) w.console.log('[sam002] ' + line);
      },
      ui: {
        status: function (text) {
          if (status) status.textContent = text;
        },
        answer: function (question, text, kind) {
          var cell = doc.getElementById('pergjigja-' + question);
          if (!cell) return;
          cell.textContent = text;
          // Klasa e faqes (p.sh. `gjate`, që mbështjell rreshtin) ruhet; ndryshon vetëm ngjyra.
          if (cell.baseClass === undefined) cell.baseClass = cell.className;
          cell.className = cell.baseClass + ' ' + (kind || 'info');
        },
      },
      exit: function () {
        try {
          w.tizen.application.getCurrentApplication().exit();
        } catch (e) {
          env.ui.status('Dalja: ' + errorText(e));
        }
      },
    };
    return env;
  }

  /** Çdo hap i suitës ka një afat: një callback që nuk vjen nuk guxon ta ngrijë matjen. */
  function withDeadline(env, label, ms, step) {
    return function (next) {
      var finished = false;
      var timer = env.later(function () {
        if (finished) return;
        finished = true;
        env.log(label + ': afati ' + Math.round(ms / 1000) + ' s kaloi, hapi u ndërpre');
        postReport(env);
        next();
      }, ms);
      env.ui.status(label + '…');
      step(env, function () {
        if (finished) return;
        finished = true;
        env.clear(timer);
        postReport(env);
        next();
      });
    };
  }

  function runFull(env) {
    if (env.state.running) return;
    env.state.running = true;
    env.report.mode = 'plote';
    var minute = 60000;
    var steps = [
      withDeadline(env, 'JS dhe API-të (9)', minute, stepJs),
      withDeadline(env, 'CORS (4)', 2 * minute, stepCors),
      withDeadline(env, 'Skedarët dhe STORAGE (1)', 2 * minute, stepFiles),
      withDeadline(env, 'Shkarkimi dhe header-i (2, 3)', 15 * minute, stepDownload),
      withDeadline(env, 'Luajtja lokale (5)', 5 * minute, stepLocalPlayback),
      withDeadline(env, 'Formatet (9)', 5 * minute, stepFormats),
      withDeadline(env, 'Dekoderat (6)', 5 * minute, stepDecoders),
      withDeadline(env, 'Mbushja e diskut (1)', 20 * minute, stepFill),
      withDeadline(env, 'Foto 12 MP pranë videos (SAM-013)', 3 * minute, stepBigImage),
    ];
    // Suita nuk matet nën kontrollin e pyetjes 10: mbrojtësi do dilte mbi provat e gjata.
    if (env.state.screenSaver === 'ndezur') steps.unshift(withDeadline(env, 'Mbrojtësi i ekranit (10)', 30000, stepScreenSaver));
    series(env, steps, function () {
      env.state.running = false;
      env.report.mbaroiMe = new Date(env.now()).toISOString();
      env.log('RAPORTI_JSON ' + JSON.stringify(env.report.results).length + ' bajt');
      postReport(env, function (answer) {
        env.ui.status('Mbaroi. Raporti: ' + (answer ? 'te laptopi, build/measure-reports/' + env.runId + '.json' : 'NUK u dërgua, fotografo ekranin') +
          KEYS);
      });
    });
  }

  function start(w, config) {
    var env = createEnv(w, config);
    w.SAM002_ENV = env;
    env.state.lastInput = env.now();
    w.onerror = function (message, source, line) {
      env.log('gabim i pakapur: ' + message + ' @' + line);
    };
    w.document.addEventListener('visibilitychange', function () {
      screenSignal(env, w.document.hidden ? 'u fsheh' : 'u duk');
    });
    w.addEventListener('blur', function () {
      screenSignal(env, 'humbi fokusin');
    });
    w.addEventListener('focus', function () {
      screenSignal(env, 'mori fokusin');
    });
    w.document.addEventListener('keydown', function (event) {
      env.state.lastInput = env.now();
      if (event.keyCode === KEY_BACK) {
        if (env.state.filling) {
          env.exitRequested = true;
          env.ui.status('Po pastroj skedarin e mbushjes para daljes…');
          return;
        }
        if (env.state.bigImage) storeSet(env, BIG_IMAGE_MARK, '');
        env.exit();
        return;
      }
      if (env.state.running || !env.state.ready) return;
      if (event.keyCode === KEY_ENTER) runFull(env);
      if (event.keyCode === KEY_DOWN) toggleScreenSaver(env);
    });
    var firstLaunch = storeGet(env, 'sam002.nisjet') === null;
    series(env, [
      withDeadline(env, 'Pastrimi', 30000, stepLeftovers),
      withDeadline(env, 'Motori (0)', 30000, stepEngine),
      withDeadline(env, 'Serveri i provës', 30000, stepPing),
      withDeadline(env, 'Identiteti (7)', 60000, stepIdentity),
      withDeadline(env, 'Nisja (8)', 30000, stepLaunch),
      withDeadline(env, 'Hapja pa internet (11)', 30000, stepOffline),
      withDeadline(env, 'Key Manager (7)', 60000, stepKeys),
      withDeadline(env, 'Mbrojtësi i ekranit (10)', 30000, stepScreenSaver),
      withDeadline(env, 'Mbijetesa e skedarëve (1, 2)', 60000, stepSurvival),
    ], function () {
      env.state.ready = true;
      if (firstLaunch) {
        runFull(env);
        return;
      }
      env.ui.status('Nisja #' + env.report.nisja.nr + ' u regjistrua' + KEYS);
    });
    return env;
  }

  var api = {
    VERSION: VERSION,
    DIR: DIR,
    byteAt: byteAt,
    firstMismatch: firstMismatch,
    fingerprint: fingerprint,
    describeDuid: describeDuid,
    fillLimitMB: fillLimitMB,
    videoVerdict: videoVerdict,
    maxConcurrent: maxConcurrent,
    chromiumVersion: chromiumVersion,
    corsVerdict: corsVerdict,
    internalUnit: internalUnit,
    bigImageSummary: bigImageSummary,
    BIG_IMAGE_MARK: BIG_IMAGE_MARK,
    steps: {
      leftovers: stepLeftovers,
      engine: stepEngine,
      identity: stepIdentity,
      launch: stepLaunch,
      offline: stepOffline,
      keys: stepKeys,
      screenSaver: stepScreenSaver,
      survival: stepSurvival,
      js: stepJs,
      files: stepFiles,
      download: stepDownload,
      fill: stepFill,
      bigImage: stepBigImage,
    },
    start: start,
  };
  if (typeof module !== 'undefined' && module && module.exports) module.exports = api;
  else root.SAM002 = api;
}(this));
