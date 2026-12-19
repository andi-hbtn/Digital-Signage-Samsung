import { describe, expect, it } from 'vitest';
import { resumeVideosOnReturn } from '../src/platform/tizen/resume-video.js';
import { createPage, fakeVideo } from './fake-page.js';

const named = (name: string, message: string): Error => Object.assign(new Error(message), { name });
/** Radha e mikro-detyrave bosh: refuzimi i `play()` ka mbërritur te log-u. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('videoja pas kthimit në ekran (SAM-019)', () => {
  it('një video që platforma e la të ndalur rinis sapo app-i duket përsëri, jo kur fshihet', async () => {
    const lines: string[] = [];
    const video = fakeVideo({ paused: false });
    const { page, setHidden } = createPage([video]);
    resumeVideosOnReturn({ page, log: (line) => lines.push(line) });
    expect(video.played).toBe(0);

    video.paused = true; // Home: platforma e ndal pa pyetur faqen.
    setHidden(true);
    expect(video.played).toBe(0);

    setHidden(false);
    await settled();
    expect(video.played).toBe(1);
    expect(video.paused).toBe(false);
    expect(lines).toEqual(['[kthimi në ekran] 1 video ishte ndalur; po riniset']);
  });

  it('çdo zonë me video rinis, jo vetëm e para', () => {
    const videos = [fakeVideo(), fakeVideo(), fakeVideo()];
    const { page, setHidden } = createPage(videos);
    resumeVideosOnReturn({ page, log: () => {} });
    setHidden(false);
    expect(videos.map((video) => video.played)).toEqual([1, 1, 1]);
  });

  it.each([
    ['që po luan (platforma e rinisi vetë)', { paused: false }],
    ['që mbaroi: `play()` do e niste nga fillimi dhe zona do e numëronte dy herë', { ended: true }],
    ['pa burim: zona pret radhën e dekoderit ose shfaq një imazh', { src: false }],
  ])('nuk prek një video %s', (_name, state) => {
    const lines: string[] = [];
    const video = fakeVideo(state);
    const { page, setHidden } = createPage([video]);
    resumeVideosOnReturn({ page, log: (line) => lines.push(line) });
    setHidden(true);
    setHidden(false);
    expect(video.played).toBe(0);
    expect(lines).toEqual([]);
  });

  it('një rinisje e refuzuar thuhet me emër, nuk del si refuzim i pakapur, dhe videot e tjera rinisin', async () => {
    const lines: string[] = [];
    const refused = fakeVideo({ refuse: named('NotAllowedError', 'play() kërkon një prekje') });
    const other = fakeVideo();
    const { page, setHidden } = createPage([refused, other]);
    resumeVideosOnReturn({ page, log: (line) => lines.push(line) });
    setHidden(false);
    await settled();
    expect(other.played).toBe(1);
    expect(lines).toEqual([
      '[kthimi në ekran] 2 video ishin ndalur; po rinisen',
      '[kthimi në ekran] NUK rinisi: NotAllowedError: play() kërkon një prekje',
    ]);
  });

  it('çdo kthim provon përsëri', () => {
    const video = fakeVideo();
    const { page, setHidden } = createPage([video]);
    resumeVideosOnReturn({ page, log: () => {} });
    setHidden(false);
    video.paused = true;
    setHidden(true);
    setHidden(false);
    expect(video.played).toBe(2);
  });
});
