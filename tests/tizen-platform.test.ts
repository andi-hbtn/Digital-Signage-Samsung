import { afterEach, describe, expect, it, vi } from 'vitest';
import { TIZEN_CAPABILITIES, createTizenPlatform } from '../src/platform/tizen/index.js';
import { createFakeTizen } from './fake-tizen.js';

/**
 * Adapteri Tizen: çfarë pretendon dhe çfarë refuzon.
 *
 * Ajo që provohet këtu është **sinqeriteti**: kur një API mungon, metoda refuzon asinkronisht me emër,
 * në vend që të kthejë një vlerë bosh që kalon provat dhe dështon në TV.
 */
describe('adapteri Tizen — aftësitë dhe ajo që ende refuzon', () => {
  it('raporton llojin që i kërkohet — serveri e sheh si TIZEN_*', () => {
    expect(createTizenPlatform('TIZEN_SIGNAGE').kind).toBe('TIZEN_SIGNAGE');
    expect(createTizenPlatform('TIZEN_TV').kind).toBe('TIZEN_TV');
  });

  it('një dekoder për të dy, derisa një model i emëruar të provojë ndryshe', () => {
    expect(TIZEN_CAPABILITIES.TIZEN_SIGNAGE.maxConcurrentVideos).toBe(1);
    expect(TIZEN_CAPABILITIES.TIZEN_TV.maxConcurrentVideos).toBe(1);
  });

  it('TV-ja nuk pretendon media lokale para SAM-002', () => {
    expect(TIZEN_CAPABILITIES.TIZEN_TV.localMedia).toBe(false);
    expect(TIZEN_CAPABILITIES.TIZEN_SIGNAGE.localMedia).toBe(true);
  });

  it('asnjë nuk vetë-instalon paketa — paneli e bën me sssp_config.xml', () => {
    expect(TIZEN_CAPABILITIES.TIZEN_SIGNAGE.selfUpdate).toBe(false);
    expect(TIZEN_CAPABILITIES.TIZEN_TV.selfUpdate).toBe(false);
  });

  it('pa `tizen` dhe pa `localStorage`, sekretet refuzojnë shkrimin me emër — nuk e humbin në heshtje', async () => {
    const platform = createTizenPlatform('TIZEN_TV');
    await expect(platform.secrets.read('k')).resolves.toBeNull();
    await expect(platform.secrets.write('k', 'v')).rejects.toThrow(/nuk ka ku të ruhet/);
  });

  it('ora dhe zona punojnë që tani', () => {
    const platform = createTizenPlatform('TIZEN_TV');
    expect(Math.abs(platform.clock.now() - Date.now())).toBeLessThan(1000);
    expect(platform.clock.timezone()).toMatch(/\S/);
  });
});

/**
 * Serveri e vërteton zonën (`@IsTimeZone`) dhe përgjigjet `400` kur nuk e njeh. Regjistrimi do dështonte në çdo provë,
 * dhe ekrani nuk do tregonte kurrë kodin e çiftimit.
 */
describe('zona orare (SAM-021)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const zoneWith = (getLocalTimezone: () => unknown): string => {
    const { api } = createFakeTizen();
    api.time = { getLocalTimezone: getLocalTimezone as () => string };
    return createTizenPlatform('TIZEN_TV', { tizen: api }).clock.timezone();
  };
  const engineZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

  it('e jep TV-ja, jo motori: motori i vjetër mund të mos e dijë', () => {
    expect(engineZone()).not.toBe('Asia/Tokyo');
    expect(zoneWith(() => 'Asia/Tokyo')).toBe('Asia/Tokyo');
  });

  it.each(['Etc/Unknown', '', 'GMT+01:00', '+01:00', 'Tirana, Albania', null])('«%s» nuk është zonë IANA: merret ajo e motorit', (value) => {
    expect(zoneWith(() => value)).toBe(engineZone());
  });

  it('kur API-ja hedh gabim ose mungon, merret ajo e motorit', () => {
    const refuse = (): never => {
      throw Object.assign(new Error('denied'), { name: 'SecurityError' });
    };
    expect(zoneWith(refuse)).toBe(engineZone());
    const { api } = createFakeTizen();
    delete api.time;
    expect(createTizenPlatform('TIZEN_TV', { tizen: api }).clock.timezone()).toBe(engineZone());
  });

  it.each([undefined, 'Etc/Unknown'])('kur as motori nuk jep zonë të vlefshme (%s), `UTC`', (timeZone) => {
    const options = Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ ...options, timeZone } as Intl.ResolvedDateTimeFormatOptions);
    expect(zoneWith(() => 'e panjohur')).toBe('UTC');
  });
});
