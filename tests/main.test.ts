import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPage, fakeVideo } from './fake-page.js';
import { fakeAppCommon } from './fake-tizen.js';

/** `startPlayer` zëvendësohet: këtu provohet vetëm lidhja te `src/main.ts`, jo player-i i LG-së. */
const started = vi.hoisted(() => ({ order: [] as string[] }));
vi.mock('@lg/app/run-player.js', () => ({
  startPlayer: () => {
    started.order.push('startPlayer');
  },
}));

describe('pika e hyrjes (src/main.ts)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function launch(track: string | undefined, page = createPage()) {
    started.order.length = 0;
    vi.resetModules();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('__TRACK__', track);
    vi.stubGlobal('__API_BASE_URL__', 'https://api.shembull.al/api/v1/');
    vi.stubGlobal('__APP_VERSION__', '0.0.0');
    vi.stubGlobal('document', page.page);
    const appcommon = fakeAppCommon([], (done) => {
      started.order.push('setScreenSaver');
      done();
    });
    vi.stubGlobal('webapis', { appcommon });
    await import('../src/main.js');
    return [...started.order];
  }

  it.each(['tv', 'signage'])('%s: mbrojtësi i ekranit fiket para player-it, që të duken edhe çiftimi dhe gabimi', async (track) => {
    expect(await launch(track)).toEqual(['setScreenSaver', 'startPlayer']);
  });

  it.each(['tv', 'signage'])('%s: pas Home → kthim, videoja e ndalur rinis', async (track) => {
    const video = fakeVideo();
    const page = createPage([video]);
    await launch(track, page);
    page.setHidden(true);
    page.setHidden(false);
    expect(video.played).toBe(1);
  });

  it('`npm run dev` në shfletues nuk prek asnjë API të TV-së dhe asnjë video', async () => {
    for (const track of ['web', undefined]) {
      const video = fakeVideo();
      const page = createPage([video]);
      expect(await launch(track, page)).toEqual(['startPlayer']);
      page.setHidden(false);
      expect(video.played).toBe(0);
    }
  });
});
