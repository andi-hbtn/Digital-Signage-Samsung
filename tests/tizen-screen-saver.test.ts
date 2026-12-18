import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepScreenSaverOff } from '../src/platform/tizen/screen-saver.js';
import { fakeAppCommon } from './fake-tizen.js';

const OFF = 0;

/** `document` aq sa duhet: gjendja dhe dëgjuesi i vetëm. */
function createPage() {
  let notify = (): void => {};
  const page = {
    hidden: false,
    addEventListener: (_type: 'visibilitychange', listener: () => void): void => {
      notify = listener;
    },
  };
  return {
    page,
    setHidden(hidden: boolean): void {
      page.hidden = hidden;
      notify();
    },
  };
}

describe('mbrojtësi i ekranit (SAM-015)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fiket te nisja dhe pas çdo kthimi në ekran, jo kur app-i fshihet', () => {
    const calls: number[] = [];
    const lines: string[] = [];
    const { page, setHidden } = createPage();
    keepScreenSaverOff({ webapis: { appcommon: fakeAppCommon(calls) }, page, log: (line) => lines.push(line) });
    expect(calls).toEqual([OFF]);
    expect(lines).toEqual(['[mbrojtësi i ekranit] i fikur']);
    setHidden(true);
    expect(calls).toEqual([OFF]);
    setHidden(false);
    expect(calls).toEqual([OFF, OFF]);
  });

  it('një TV që e refuzon e thotë me emër, player-i vazhdon, dhe kthimi tjetër provon përsëri', () => {
    const calls: number[] = [];
    const lines: string[] = [];
    const { page, setHidden } = createPage();
    keepScreenSaverOff({
      webapis: { appcommon: fakeAppCommon(calls, undefined, 'gabim') },
      page,
      log: (line) => lines.push(line),
    });
    expect(lines).toEqual(['[mbrojtësi i ekranit] NUK u fik: SecurityError: denied']);
    setHidden(false);
    expect(calls).toEqual([OFF, OFF]);
  });

  it('një përjashtim i menjëhershëm (TypeMismatchError) nuk e ndal nisjen e player-it', () => {
    const lines: string[] = [];
    const appcommon = {
      ...fakeAppCommon([]),
      setScreenSaver: (): void => {
        throw Object.assign(new Error('gjendje e panjohur'), { name: 'TypeMismatchError' });
      },
    };
    expect(() => keepScreenSaverOff({ webapis: { appcommon }, page: createPage().page, log: (line) => lines.push(line) })).not.toThrow();
    expect(lines).toEqual(['[mbrojtësi i ekranit] NUK u fik: TypeMismatchError: gjendje e panjohur']);
  });

  it('pa `webapis.appcommon` e thotë; kur globali shfaqet më vonë, kthimi tjetër e përdor', () => {
    const calls: number[] = [];
    const lines: string[] = [];
    const { page, setHidden } = createPage();
    keepScreenSaverOff({ page, log: (line) => lines.push(line) });
    expect(lines).toEqual(['[mbrojtësi i ekranit] NUK u fik: `webapis.appcommon` mungon']);
    vi.stubGlobal('webapis', { appcommon: fakeAppCommon(calls) });
    setHidden(false);
    expect(calls).toEqual([OFF]);
  });
});

/** `startPlayer` zëvendësohet: këtu provohet vetëm lidhja te `src/main.ts`, jo player-i i LG-së. */
const started = vi.hoisted(() => ({ order: [] as string[] }));
vi.mock('@lg/app/run-player.js', () => ({
  startPlayer: () => {
    started.order.push('startPlayer');
  },
}));

describe('pika e hyrjes e fik mbrojtësin para se të nisë player-in', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function launch(track: string | undefined): Promise<string[]> {
    started.order.length = 0;
    vi.resetModules();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('__TRACK__', track);
    vi.stubGlobal('__API_BASE_URL__', 'https://api.shembull.al/api/v1/');
    vi.stubGlobal('__APP_VERSION__', '0.0.0');
    vi.stubGlobal('document', createPage().page);
    const appcommon = fakeAppCommon([], (done) => {
      started.order.push('setScreenSaver');
      done();
    });
    vi.stubGlobal('webapis', { appcommon });
    await import('../src/main.js');
    return [...started.order];
  }

  it.each(['tv', 'signage'])('%s: edhe ekrani i çiftimit dhe ai i gabimit mbeten të dukshëm', async (track) => {
    expect(await launch(track)).toEqual(['setScreenSaver', 'startPlayer']);
  });

  it('`npm run dev` në shfletues nuk prek asnjë API të TV-së', async () => {
    expect(await launch('web')).toEqual(['startPlayer']);
    expect(await launch(undefined)).toEqual(['startPlayer']);
  });
});
