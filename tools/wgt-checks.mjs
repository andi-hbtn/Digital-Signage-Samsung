/**
 * Kontrollet e paketës Tizen (`.wgt`) — vetëm ato që janë të Samsung-ut.
 *
 * Kufiri i motorit (sintaksa, API-të, tag-u i skriptit, adresa e API-s) **nuk** jeton këtu: jeton te
 * `../Digital-Signage-LG/tools/floor-checks.mjs`, që ky repo e lexon nga dosja fqinje dhe e pin-on me
 * `core.lock` (ADR-018). Këtu janë vetëm gjërat që LG-ja nuk i ka: `config.xml`, `sssp_config.xml`,
 * leximi i një arkivi ZIP dhe kodi numerik i versionit.
 *
 * Çdo funksion kthen një listë problemesh, jo `process.exit`, që testet të provojnë edhe rrugën e
 * dështimit pa nisur procese.
 */
import { X509Certificate } from 'node:crypto';
import { crc32, inflateRawSync } from 'node:zlib';

/** ID-ja e paketës: 10 shenja alfanumerike — rregull i Tizen-it, i pandryshueshëm pas instalimit. */
export const PACKAGE_ID = 'ABSignage1';
export const APPLICATION_ID = `${PACKAGE_ID}.Player`;
/** `<name>` te `config.xml`; emri i skedarit `.wgt` dhe `<widgetname>` te `sssp_config.xml`. */
export const WIDGET_NAME = 'ABSignage';
/** Dyshemeja e v1: Tizen 5.0, modelet 2019 (ADR-018). */
export const REQUIRED_VERSION = '5.0';

/** Sa bajt pranojmë nga një `.wgt` e hapur. Player-i është disa qindra KB. */
const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;

/**
 * Versioni i Tizen-it: tre numra, `[0-255].[0-255].[0-65535]` (dokumentacioni i `config.xml`).
 * Një version jashtë këtij forma refuzohet nga `tizen package` ose nga instaluesi, jo nga build-i.
 */
export function checkTizenVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) return [`versioni «${version}» nuk është x.y.z — Tizen-i e refuzon`];
  const [major, minor, patch] = match.slice(1).map(Number);
  const problems = [];
  if (major > 255) problems.push(`major ${major} > 255`);
  if (minor > 255) problems.push(`minor ${minor} > 255`);
  if (patch > 65535) problems.push(`patch ${patch} > 65535`);
  return problems.map((problem) => `versioni «${version}»: ${problem} — Tizen-i e refuzon`);
}

/**
 * Kodi numerik i versionit për `<ver>` te `sssp_config.xml`: `major·10000 + minor·100 + patch`.
 *
 * Pse numër dhe jo `0.1.0`: paneli e krahason `<ver>`-in për të vendosur nëse shkarkon. Si e krahason
 * (numër, varg, apo thjesht «ndryshe») është `UNRESOLVED` deri në SAM-012. Një numër i plotë që rritet
 * me çdo release është e vetmja formë që del e saktë në të tria rastet.
 *
 * Kufiri `< 100` për minor dhe patch nuk është dekor: pa të, `0.1.100` dhe `0.2.0` japin të njëjtin
 * kod, dhe paneli nuk e sheh përditësimin.
 */
export function versionCode(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`versioni «${version}» nuk është x.y.z`);
  const [major, minor, patch] = match.slice(1).map(Number);
  if (minor > 99 || patch > 99) {
    throw new Error(`versioni «${version}»: minor dhe patch duhet < 100, që kodi të rritet gjithmonë`);
  }
  return major * 10000 + minor * 100 + patch;
}

const attribute = (tag, name) => {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return match ? match[1] : null;
};

/** Identiteti i player-it. App-et e matjes kanë të tyren (`tools/measure-apps.mjs`). */
export const PLAYER_IDENTITY = { packageId: PACKAGE_ID, applicationId: APPLICATION_ID, widget: WIDGET_NAME };

/** Privilegjet e deklaruara, të renditura, pa përsëritje. */
export function privilegesOf(xml) {
  const names = [...xml.matchAll(/<tizen:privilege\s+name="([^"]*)"/g)].map((match) => match[1]);
  return [...new Set(names)].sort();
}

/** `<tizen:metadata>` dhe atributet e `<tizen:setting>`, si emër → vlerë. */
export function settingsOf(xml) {
  const metadata = [...xml.matchAll(/<tizen:metadata\s+key="([^"]*)"\s+value="([^"]*)"/g)].map((match) => [match[1], match[2]]);
  const setting = /<tizen:setting\b[^>]*>/.exec(xml)?.[0] ?? '';
  return new Map([...metadata, ...[...setting.matchAll(/\s([\w-]+)="([^"]*)"/g)].map((match) => [match[1], match[2]])]);
}

/**
 * Cilësimet që player-i i kërkon nga TV-ja (SAM-021). Asnjë mjet nuk ankohet kur njëra mungon: sjellja e gabuar
 * shihet vetëm te ekrani, dhe për të parën vetëm ditën kur ikën interneti.
 */
const PLAYER_SETTINGS = [
  ['http://samsung.com/tv/metadata/use.network', 'false', 'TV-ja e kontrollon rrjetin para hapjes, dhe pa internet player-i mund të mos hapet'],
  ['http://samsung.com/tv/metadata/floating.navigation', 'false', 'nga Tizen 8.0, një maus i lidhur nxjerr menunë lundruese mbi përmbajtjen'],
  ['http://samsung.com/tv/metadata/devel.api.version', REQUIRED_VERSION, 'Samsung-u kërkon versionin e API-së që përdor app-i'],
  ['pointing-device-support', 'disable', 'një maus i lidhur nxjerr kursorin mbi përmbajtjen'],
  ['background-support', 'disable', 'Samsung-u nuk e lejon vlerën tjetër'],
  ['context-menu', 'disable', 'menuja e shfletuesit mund të dalë mbi përmbajtjen'],
];

function checkPlayerSettings(xml) {
  const settings = settingsOf(xml);
  const problems = PLAYER_SETTINGS.filter(([name, value]) => settings.get(name) !== value).map(([name, value, why]) =>
    settings.has(name) ? `${name}="${settings.get(name)}", duhet "${value}": ${why}` : `mungon ${name}="${value}": ${why}`,
  );
  if (!/<icon\s+src="[^"]+"/.test(xml)) problems.push('`<icon src="…"/>` mungon: lista e app-eve e TV-së nuk tregon logon');
  return problems;
}

/**
 * `config.xml` i paketës, kundrejt asaj që ky repo pret. Cilësimet e player-it kontrollohen vetëm për player-in:
 * app-et e matjes krahasohen me të te `tools/package-measure.mjs`.
 *
 * Kontrolli është me shprehje, jo me parser XML, me qëllim: forma vjen nga `config/config.xml` i këtij
 * repo-ja, jo nga bota, dhe një parser do ishte varësia e parë e mjeteve vetëm për këtë.
 */
export function checkConfigXml(xml, { expectedVersion, identity = PLAYER_IDENTITY }) {
  const problems = [];
  if (xml.includes('{{VERSION}}')) problems.push('`{{VERSION}}` nuk u zëvendësua — build-i nuk e vulosi versionin');

  const widget = /<widget\b[^>]*>/.exec(xml)?.[0];
  if (!widget) return [...problems, 'mungon `<widget>`'];
  const version = attribute(widget, 'version');
  if (version !== expectedVersion) {
    problems.push(`version="${version}" te config.xml, package.json thotë ${expectedVersion}`);
  } else {
    problems.push(...checkTizenVersion(version));
  }

  const application = /<tizen:application\b[^>]*>/.exec(xml)?.[0];
  if (!application) return [...problems, 'mungon `<tizen:application>`'];
  const pkg = attribute(application, 'package');
  if (pkg !== identity.packageId) {
    problems.push(`package="${pkg}", duhet ${identity.packageId} (nuk ndryshon pas instalimit të parë)`);
  }
  if (attribute(application, 'id') !== identity.applicationId) {
    problems.push(`id="${attribute(application, 'id')}", duhet ${identity.applicationId}`);
  }
  if (attribute(application, 'required_version') !== REQUIRED_VERSION) {
    problems.push(`required_version="${attribute(application, 'required_version')}", dyshemeja është ${REQUIRED_VERSION}`);
  }
  if (!/<tizen:profile\s+name="tv-samsung"\s*\/>/.test(xml)) problems.push('profili duhet `tv-samsung`');
  const name = /<name>([^<]*)<\/name>/.exec(xml)?.[1];
  if (name !== identity.widget) {
    problems.push(`<name>${name}</name>, duhet ${identity.widget} (= emri i .wgt dhe <widgetname>)`);
  }
  if (!/<content\s+src="index\.html"\s*\/>/.test(xml)) problems.push('`<content src="index.html"/>` mungon');
  if (!/<access\s+origin="\*"/.test(xml)) {
    problems.push('`<access origin="*">` mungon — kërkesat drejt API-s bllokohen në heshtje');
  }
  if (identity === PLAYER_IDENTITY) problems.push(...checkPlayerSettings(xml));
  return problems;
}

const RELATIVE_FILE = /["'`(]\.\/([\w./-]+\.\w+)["'`)]/g;
/** Te `config.xml` emrat shkruhen pa `./`. */
const CONFIG_FILE = /<(?:icon|content)\s+src="([^"]+)"/g;

/**
 * Çdo skedar që player-i ose `config.xml` kërkon duhet të jetë në paketë.
 *
 * Bërthama e LG-së kërkon asete që rrinë jashtë `src/` (`public/`). Një që mungon nuk e rrëzon build-in:
 * del si ikonë imazhi të prishur në ekranin e klientit (SAM-020, vula e markës).
 *
 * `names`: emrat te paketa. `texts`: `{ emri: përmbajtja }` e `config.xml` dhe e skedarëve `.html` dhe `.js`.
 */
export function checkBundledAssets(names, texts) {
  const present = new Set(names);
  return Object.entries(texts).flatMap(([file, text]) => {
    const asked = [...text.matchAll(file === 'config.xml' ? CONFIG_FILE : RELATIVE_FILE)].map((match) => match[1]);
    return [...new Set(asked)]
      .filter((name) => !present.has(name))
      .map((name) => `${file} kërkon «./${name}», që nuk është në paketë`);
  });
}

/** Gjurma publike e certifikatës sonë të autorit: shënohet një herë, pas firmës së parë të vërtetë. Nuk është sekret. */
export const AUTHOR_FILE = 'config/author-certificate.sha256';

/**
 * Autori që firmosi paketën, nga `author-signature.xml`; `null` kur certifikata mungon ose nuk lexohet.
 *
 * Firma mban zinxhirin e plotë. Autori është certifikata që nuk lëshoi asnjë tjetër: rendin e tyre askush nuk e premton.
 */
export function authorOf(signatureXml) {
  let chain;
  try {
    chain = [...signatureXml.matchAll(/<X509Certificate>([^<]+)<\/X509Certificate>/g)]
      .map((match) => new X509Certificate(Buffer.from(match[1], 'base64')));
  } catch {
    return null;
  }
  const author = chain.find((cert) => !chain.some((other) => other !== cert && other.checkIssued(cert)));
  if (!author) return null;
  return {
    subject: author.subject.replace(/\n/g, ', '),
    sha256: author.fingerprint256.replace(/:/g, '').toLowerCase(),
    validTo: author.validTo,
  };
}

/**
 * A e firmosi paketën autori ynë? Tizen-i e refuzon përditësimin e firmosur me një certifikatë tjetër autori, ndaj
 * një paketë e tillë, sapo të instalohet diku, e lë atë ekran pa rrugë përditësimi (SAM-001).
 *
 * `recorded`: përmbajtja e `AUTHOR_FILE`, ose `null` kur skedari nuk ekziston, pra para firmës së parë. Një skedar i
 * dëmtuar është gabim, jo «ende pa u shënuar».
 */
export function checkAuthor(signatureXml, recorded) {
  const author = authorOf(signatureXml);
  if (!author) return ['author-signature.xml nuk mban një certifikatë autori që lexohet'];
  if (recorded === null) return [];
  const expected = /(?:^|[\s=])([0-9a-f]{64})\s*$/.exec(recorded.replace(/:/g, '').toLowerCase())?.[1];
  if (!expected) return [`${AUTHOR_FILE} nuk mban një gjurmë sha256 me 64 shenja`];
  if (author.sha256 === expected) return [];
  return [
    `e firmosi një autor tjetër: «${author.subject}», sha256 ${author.sha256}; i yni është ${expected}. ` +
      'Asnjë ekran i instaluar nuk e pranon si përditësim. Zgjidh profilin e duhur me --profile',
  ];
}

/** `sssp_config.xml` për instalimin si Custom App në panel (SAM-012). */
export function ssspConfigXml({ ver, size, widgetname }) {
  if (!Number.isInteger(ver) || ver <= 0) throw new Error(`<ver> duhet numër i plotë pozitiv, jo ${ver}`);
  if (!Number.isInteger(size) || size <= 0) throw new Error(`<size> duhet madhësia e .wgt në bajt, jo ${size}`);
  if (!/^[A-Za-z0-9]+$/.test(widgetname)) throw new Error(`<widgetname> «${widgetname}» nuk është alfanumerik`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<widget>',
    `  <ver>${ver}</ver>`,
    `  <size>${size}</size>`,
    `  <widgetname>${widgetname}</widgetname>`,
    '  <webtype>tizen</webtype>',
    '</widget>',
    '',
  ].join('\n');
}

/**
 * `sssp_config.xml` kundrejt `.wgt`-së që shoqëron. Paneli nuk jep mesazh kur `<size>` gabon: thjesht
 * nuk instalon. Ndaj kontrolli bëhet para publikimit, mbi skedarët e vërtetë.
 */
export function checkSsspConfig(xml, { wgtSize, wgtName, expectedVer }) {
  const problems = [];
  const read = (tag) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1];
  if (Number(read('size')) !== wgtSize) problems.push(`<size>${read('size')}</size>, .wgt-ja ka ${wgtSize} bajt`);
  if (read('widgetname') !== wgtName) problems.push(`<widgetname>${read('widgetname')}</widgetname>, skedari është ${wgtName}.wgt`);
  if (Number(read('ver')) !== expectedVer) problems.push(`<ver>${read('ver')}</ver>, package.json jep ${expectedVer}`);
  if (read('webtype') !== 'tizen') problems.push('<webtype>tizen</webtype> mungon');
  return problems;
}

/**
 * Hyrjet e një arkivi ZIP (`.wgt` është ZIP), pa `unzip` të jashtëm.
 *
 * Pse pa mjet të jashtëm: e njëjta arsye si te LG-027 — një mjet që sillet ndryshe në Windows e kthen
 * portën në lotari. Mbështet vetëm atë që `tizen package` prodhon: `stored` dhe `deflate`, pa ZIP64,
 * pa enkriptim. Çdo gjë tjetër refuzohet me emër, nuk lexohet përgjysmë. CRC-ja verifikohet.
 *
 * Kthen `{ ok: true, entries: Map<emri, Buffer> }` ose `{ ok: false, reason }`.
 */
export function readZip(buffer) {
  const eocdSig = 0x06054b50;
  let eocd = -1;
  for (let at = buffer.length - 22; at >= Math.max(0, buffer.length - 22 - 0xffff); at -= 1) {
    if (buffer.readUInt32LE(at) === eocdSig) {
      eocd = at;
      break;
    }
  }
  if (eocd < 0) return { ok: false, reason: 'nuk është ZIP (mungon fundi i direktorisë qendrore)' };

  const count = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOffset === 0xffffffff) return { ok: false, reason: 'ZIP64 nuk mbështetet' };

  const entries = new Map();
  let total = 0;
  let at = cdOffset;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== 0x02014b50) {
      return { ok: false, reason: `hyrja ${index} e direktorisë qendrore është e dëmtuar` };
    }
    const flags = buffer.readUInt16LE(at + 8);
    const method = buffer.readUInt16LE(at + 10);
    const crc = buffer.readUInt32LE(at + 16);
    const compressedSize = buffer.readUInt32LE(at + 20);
    const size = buffer.readUInt32LE(at + 24);
    const nameLength = buffer.readUInt16LE(at + 28);
    const extraLength = buffer.readUInt16LE(at + 30);
    const commentLength = buffer.readUInt16LE(at + 32);
    const localOffset = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extraLength + commentLength;

    if (flags & 0x1) return { ok: false, reason: `${name}: i enkriptuar` };
    if (name.endsWith('/')) continue;
    total += size;
    if (total > MAX_UNPACKED_BYTES) return { ok: false, reason: `më shumë se ${MAX_UNPACKED_BYTES} bajt të hapur` };

    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) return { ok: false, reason: `${name}: koka lokale e dëmtuar` };
    const start = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
    const raw = buffer.subarray(start, start + compressedSize);
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = inflateRawSync(raw);
    else return { ok: false, reason: `${name}: metoda e ngjeshjes ${method} nuk mbështetet` };
    if (data.length !== size || crc32(data) !== crc) return { ok: false, reason: `${name}: CRC ose madhësi që nuk përputhet` };
    entries.set(name, data);
  }
  return { ok: true, entries };
}
