import { describe, expect, it } from 'vitest';
import { comparePlays, fromFirstPaint, showsOf, zoneReport } from '../tools/simulate/report.mjs';

const START = Date.parse('2026-12-18T10:00:00Z');
const video = (src, time) => ({ paints: 'video', src, time });
const image = (src) => ({ paints: 'image', src });

/** Mostra çdo 25 ms; `at(ms)` thotë çfarë shihet te zona e vetme. */
function film(ms, at) {
  return Array.from({ length: ms / 25 }, (_, index) => ({ t: START + index * 25, zones: [at(index * 25)] }));
}

describe('raporti i simulatorit', () => {
  it('një `<video>` pa kuadër, i pambuluar, numërohet si dritare e zezë me kohën e vet', () => {
    const clean = film(4000, (ms) => video('a', ms / 1000));
    expect(zoneReport(clean, 0).black).toEqual({ count: 0, longestMs: 0 });
    const gap = film(4000, (ms) => (ms >= 1000 && ms < 1400 ? { paints: 'black', src: 'a' } : video('a', ms / 1000)));
    expect(zoneReport(gap, 0).black).toEqual({ count: 1, longestMs: 400 });
    const empty = film(1000, (ms) => (ms < 200 ? { paints: 'nothing' } : image('b')));
    expect(zoneReport(empty, 0).black).toEqual({ count: 1, longestMs: 200 });
  });

  it('ekrani bosh para vizatimit të parë nuk numërohet; një boshllëk pas tij po', () => {
    const boot = film(1000, (ms) => (ms < 200 || (ms >= 500 && ms < 600) ? { paints: 'nothing' } : image('b')));
    expect(zoneReport(fromFirstPaint(boot), 0).black).toEqual({ count: 1, longestMs: 100 });
    expect(fromFirstPaint(film(200, () => ({ paints: 'nothing' })))).toEqual([]);
  });

  it('një video që nuk lëviz është ngrirje; një imazh dhe një kuadër i vonuar nuk janë', () => {
    expect(zoneReport(film(4000, (ms) => video('a', ms < 1000 ? ms / 1000 : 1)), 0).frozen).toEqual({ count: 1, longestMs: 2975 });
    expect(zoneReport(film(4000, (ms) => video('a', Math.floor(ms / 400) * 0.4)), 0).frozen.count).toBe(0);
    expect(zoneReport(film(4000, () => image('b')), 0).frozen.count).toBe(0);
  });

  it('gjumi i faqes nuk i ngarkohet as videos, as ngrirjes', () => {
    const asleep = film(2000, (ms) => video('a', ms / 1000));
    for (const sample of asleep.slice(40)) sample.t += 60_000;
    const report = zoneReport(asleep, 0);
    expect(report.frozen.count).toBe(0);
    expect(report.video).toBe(100);
  });

  it('çdo kthesë e një videoje me `loop` është shfaqje më vete', () => {
    const shows = showsOf(film(9000, (ms) => video('a', (ms % 3000) / 1000)), 0);
    expect(shows.map((show) => [show.src, show.from - START, show.to - START])).toEqual([
      ['a', 0, 3000],
      ['a', 3000, 6000],
      ['a', 6000, 8975],
    ]);
  });

  describe('proof-of-play kundrejt ekranit', () => {
    const order = ['a', 'b', 'a', 'b'];
    const samples = film(8000, (ms) => image(order[Math.floor(ms / 2000)]));
    const itemsOf = (_zone, src) => [src === 'a' ? 1 : 2];
    const play = (ms, playlistItemId, durationSeconds = 2) => ({
      playlistItemId,
      zoneIndex: 0,
      playedAt: new Date(START + ms).toISOString(),
      durationSeconds,
    });

    it('përputhet kur çdo shfaqje e mbaruar ka raportin e vet', () => {
      const result = comparePlays(samples, [play(0, 1), play(2000, 2), play(4000, 1)], itemsOf, 1);
      expect(result).toEqual({ reported: 3, phantom: [], missing: [] });
    });

    it('kap një luajtje të raportuar që ekrani nuk e pa, dhe një kohëzgjatje të trilluar', () => {
      const never = play(2000, 1);
      const tooLong = play(4000, 1, 36_000);
      const result = comparePlays(samples, [play(2000, 2), never, tooLong], itemsOf, 1);
      expect(result.phantom).toEqual([never, tooLong]);
    });

    it('kap një shfaqje të mbaruar pa raport; të parën dhe të fundit nuk i kërkon', () => {
      const result = comparePlays(samples, [play(2000, 2)], itemsOf, 1);
      expect(result.missing.map((show) => show.from - START)).toEqual([4000]);
    });

    it('një copë nën një sekondë nuk kërkon raport; një shfaqje e plotë po', () => {
      // Kthesa e `loop`-it, me një lexim të vjetër të pozicionit: cikli pritet në 2 000 ms + 25 ms + pjesën tjetër.
      const split = film(6000, (ms) => video('a', ms === 2025 ? 1.99 : (ms % 2000) / 1000));
      const result = comparePlays(split, [play(0, 1), play(2050, 1, 1.95), play(4000, 1)], () => [1], 1);
      expect(result.missing).toEqual([]);
      expect(comparePlays(split, [play(0, 1), play(4000, 1)], () => [1], 1).missing).toHaveLength(1);
    });

    it('videoja e përbërë përfaqëson artikullin e çdo zone', () => {
      const composite = film(6000, (ms) => video('k', (ms % 2000) / 1000));
      const result = comparePlays(composite, [play(2000, 7)], () => [7, 8], 1);
      expect(result.missing.map((show) => show.item)).toEqual([8]);
    });
  });
});
