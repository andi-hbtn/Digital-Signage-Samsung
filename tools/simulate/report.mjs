/** Nga mostrat e ekranit te përgjigjet: çfarë u pa, sa zgjati, dhe a thotë proof-of-play të njëjtën gjë. */

/** Më shumë se kaq mes dy mostrave: faqja flinte ose ishte e fikur. Ajo kohë nuk i ngarkohet askujt. */
const GAP_MS = 250;
/** Një kuadër i vetëm vonë nuk është ngrirje. */
const FROZEN_MS = 500;
/** Nisja sipas player-it kundrejt asaj që pa regjistruesi: kuadri i parë dhe rrumbullakimi në sekonda. */
const MATCH_MS = 1_500;
/**
 * Një shfaqje më e shkurtër se kaq nuk kërkon raport: askush nuk e faturon (LG-028). Te kthesa e një `loop`-i regjistruesi
 * lexon herë pas here `currentTime` të vjetër gjatë kërkimit, dhe e pret ciklin në një copë 28 ms (2026-12-20, 1 në 4 xhiro).
 */
const SHORTEST_SHOW_MS = 1_000;
/** Kthesa e një videoje me `loop`, si te bërthama: pozicioni bie më shumë se kaq. */
const WRAP_SECONDS = 0.3;

/** Copat e njëpasnjëshme të një zone ku `key` nuk ndryshon. `null` nuk hap copë. */
function runsOf(samples, zone, key) {
  const runs = [];
  let previous;
  samples.forEach((sample, index) => {
    const seen = sample.zones[zone];
    const value = key(seen, previous);
    previous = seen;
    const to = Math.min(samples[index + 1]?.t ?? sample.t, sample.t + GAP_MS);
    const last = runs.at(-1);
    if (last && last.key === value && sample.t - last.to <= GAP_MS) last.to = to;
    else runs.push({ key: value, from: sample.t, to });
  });
  return runs.filter((run) => run.key !== null);
}

/** Pa mostrat para se faqja të vizatojë gjënë e parë: ekrani i zi i nisjes i takon platformës, jo player-it. */
export function fromFirstPaint(samples) {
  const first = samples.findIndex((sample) => sample.zones.some((seen) => seen.paints !== 'nothing'));
  return first < 0 ? [] : samples.slice(first);
}

const length = (run) => run.to - run.from;
const longest = (runs) => runs.reduce((most, run) => Math.max(most, length(run)), 0);

/** Shfaqjet e një zone: çdo imazh, dhe çdo cikël i një videoje, me fillimin dhe mbarimin. */
export function showsOf(samples, zone) {
  let cycle = 0;
  return runsOf(samples, zone, (seen, previous) => {
    if (seen.paints !== 'video' && seen.paints !== 'image') return null;
    if (seen.paints === 'video' && previous?.src === seen.src && seen.time + WRAP_SECONDS < previous.time) cycle += 1;
    return `${seen.src}#${seen.paints === 'video' ? cycle : 0}`;
  }).map((run) => ({ zone, src: run.key.replace(/#\d+$/, ''), from: run.from, to: run.to }));
}

/** Një zonë: sa kohë pa shikuesi secilën gjë, dhe çfarë nuk duhej të shihte. */
export function zoneReport(samples, zone) {
  const paints = runsOf(samples, zone, (seen) => seen.paints);
  const total = paints.reduce((sum, run) => sum + length(run), 0);
  const of = (kind) => paints.filter((run) => run.key === kind);
  const black = [...of('black'), ...of('nothing')];
  const frozen = runsOf(samples, zone, (seen) => (seen.paints === 'video' ? `${seen.src}@${seen.time}` : null)).filter(
    (run) => length(run) >= FROZEN_MS,
  );
  const share = (kind) => Math.round((of(kind).reduce((sum, run) => sum + length(run), 0) / Math.max(1, total)) * 100);
  return {
    video: share('video'),
    image: share('image'),
    background: share('background'),
    longestBackgroundMs: longest(of('background')),
    black: { count: black.length, longestMs: longest(black) },
    frozen: { count: frozen.length, longestMs: longest(frozen) },
  };
}

/**
 * Proof-of-play kundrejt ekranit. `itemsOf(zona, src)` jep artikujt që përfaqëson një burim: një për një
 * skedar të zakonshëm, një për çdo zonë kur luan videoja e përbërë.
 *
 * - `phantom`: një luajtje e raportuar që regjistruesi nuk e pa;
 * - `missing`: një shfaqje e mbaruar që nuk u raportua. E para dhe e fundit nuk kërkohen: mund të jenë të
 *   prera nga nisja ose nga mbarimi i matjes.
 */
export function comparePlays(samples, plays, itemsOf, zones) {
  const shows = Array.from({ length: zones }, (_, zone) => showsOf(samples, zone)).flat();
  const left = new Set(plays);
  const missing = [];
  for (let zone = 0; zone < zones; zone += 1) {
    const ofZone = shows.filter((show) => show.zone === zone);
    ofZone.forEach((show, index) => {
      for (const item of itemsOf(zone, show.src)) {
        const play = [...left].find(
          (candidate) =>
            candidate.zoneIndex === zone &&
            candidate.playlistItemId === item &&
            Math.abs(Date.parse(candidate.playedAt) - show.from) <= MATCH_MS &&
            Math.abs(candidate.durationSeconds * 1000 - length(show)) <= MATCH_MS,
        );
        if (play) left.delete(play);
        else if (index > 0 && index < ofZone.length - 1 && length(show) >= SHORTEST_SHOW_MS) missing.push({ ...show, item });
      }
    });
  }
  const seenFrom = samples[0]?.t ?? Infinity;
  const phantom = [...left].filter((play) => Date.parse(play.playedAt) >= seenFrom);
  return { reported: plays.length, phantom, missing };
}
