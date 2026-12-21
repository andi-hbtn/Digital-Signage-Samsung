import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepScreenSaverOff } from '../src/platform/tizen/screen-saver.js';
import { createPage } from './fake-page.js';
import { fakeAppCommon } from './fake-tizen.js';

const OFF = 0;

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

  it('një `webapis` që hedh gabim te vetë leximi i `appcommon` nuk e ndal nisjen e player-it (SAM-021)', () => {
    const lines: string[] = [];
    const webapis = {
      get appcommon(): never {
        throw Object.assign(new Error('moduli nuk u ngarkua'), { name: 'UnknownError' });
      },
    };
    expect(() => keepScreenSaverOff({ webapis, page: createPage().page, log: (line) => lines.push(line) })).not.toThrow();
    expect(lines).toEqual(['[mbrojtësi i ekranit] NUK u fik: UnknownError: moduli nuk u ngarkua']);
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
