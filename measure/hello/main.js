/*
 * SAM-001 — «hello Tizen». ES5 me qëllim: nuk kalon nga asnjë ndërtim, dhe duhet të hapet edhe
 * në një TV më të vjetër se dyshemeja e player-it, që të tregojë vetë se çfarë TV-je është.
 *
 * Çdo vlerë lexohet brenda try/catch: një API që mungon ose një privilegj i refuzuar shfaqet si
 * gabim në ekran, jo si faqe e zezë. Kjo vetë është matje.
 */
(function () {
  'use strict';

  var tabela = document.getElementById('rreshtat');

  function rresht(emri, vlera, gabim) {
    var tr = document.createElement('tr');
    var a = document.createElement('td');
    var b = document.createElement('td');
    a.textContent = emri;
    b.textContent = vlera;
    if (gabim) b.className = 'gabim';
    tr.appendChild(a);
    tr.appendChild(b);
    tabela.appendChild(tr);
  }

  function lexo(emri, fn) {
    try {
      var v = fn();
      rresht(emri, v === undefined || v === null || v === '' ? '(bosh)' : String(v), false);
    } catch (e) {
      rresht(emri, 'mungon: ' + (e && (e.name || e.message) ? (e.name + ' ' + e.message) : e), true);
    }
  }

  lexo('userAgent', function () { return navigator.userAgent; });
  lexo('Ekrani', function () { return screen.width + '×' + screen.height + ', DPR ' + window.devicePixelRatio; });
  lexo('Tizen (platforma)', function () {
    return tizen.systeminfo.getCapability('http://tizen.org/feature/platform.version');
  });
  lexo('Tizen Web API', function () {
    return tizen.systeminfo.getCapability('http://tizen.org/feature/platform.web.api.version');
  });
  lexo('Modeli', function () { return webapis.productinfo.getRealModel(); });
  lexo('Firmware', function () { return webapis.productinfo.getFirmware(); });
  lexo('DUID', function () { return webapis.productinfo.getDuid(); });
  lexo('webapis', function () { return webapis.productinfo.getVersion(); });
  lexo('Ora dhe zona', function () {
    return new Date().toString() + ' · ' + Intl.DateTimeFormat().resolvedOptions().timeZone;
  });

  // Ruajtja e asinkronizuar e BUILD-it: emri i prodhuesit dhe modelit sipas Tizen-it.
  try {
    tizen.systeminfo.getPropertyValue('BUILD', function (b) {
      rresht('BUILD', b.manufacturer + ' · ' + b.model + ' · ' + b.buildVersion, false);
    }, function (e) {
      rresht('BUILD', 'gabim: ' + e.name + ' ' + e.message, true);
    });
  } catch (e) {
    rresht('BUILD', 'mungon: ' + e, true);
  }

  // Butoni «Back» / «Return» mbyll app-in, që prova të mos ngecë në ekran.
  document.addEventListener('keydown', function (ev) {
    if (ev.keyCode === 10009) {
      try { tizen.application.getCurrentApplication().exit(); } catch (e) { /* jashtë TV-së */ }
    }
  });
}());
