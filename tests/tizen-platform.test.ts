import { describe, expect, it } from 'vitest';
import { NotImplementedError } from '@lg/platform/not-implemented.js';
import { TIZEN_CAPABILITIES, createTizenPlatform } from '../src/platform/tizen/index.js';

/**
 * Skeleti i adapterit (SAM-003): çfarë pretendon dhe çfarë refuzon.
 *
 * Ajo që provohet këtu është **sinqeriteti**: çdo metodë e pashkruar refuzon asinkronisht dhe e emërton
 * task-un, në vend që të kthejë një vlerë bosh që kalon provat dhe dështon në TV.
 */
describe('adapteri Tizen (skelet)', () => {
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

  it('ruajtja refuzon me SAM-006, jo me vlerë bosh', async () => {
    const platform = createTizenPlatform('TIZEN_SIGNAGE');
    await expect(platform.storage.exists('/x')).rejects.toBeInstanceOf(NotImplementedError);
    await expect(platform.storage.download('https://x/y', '/y', {})).rejects.toThrow(/SAM-006/);
    await expect(platform.storage.freeSpaceBytes()).rejects.toThrow(/SAM-006/);
  });

  it('identiteti dhe sekretet refuzojnë me SAM-005', async () => {
    const platform = createTizenPlatform('TIZEN_TV');
    await expect(platform.identity()).rejects.toThrow(/SAM-005/);
    await expect(platform.secrets.read('k')).rejects.toThrow(/SAM-005/);
  });

  it('ora dhe zona punojnë që tani', () => {
    const platform = createTizenPlatform('TIZEN_TV');
    expect(Math.abs(platform.clock.now() - Date.now())).toBeLessThan(1000);
    expect(platform.clock.timezone()).toMatch(/\S/);
  });
});
