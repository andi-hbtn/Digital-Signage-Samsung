import { describe, expect, it } from 'vitest';
import { TIZEN_CAPABILITIES, createTizenPlatform } from '../src/platform/tizen/index.js';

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
