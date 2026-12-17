import { describe, expect, it } from 'vitest';
import { ContentCache } from '@lg/core/cache/content-cache.js';
import { sha256OfBytes } from '@lg/core/cache/media-verifier.js';
import type { ManifestV3 } from '@lg/core/manifest/types.js';
import { UnsupportedByPlatformError } from '@lg/platform/not-implemented.js';
import { UnsafePathError } from '@lg/platform/safe-path.js';
import type { Platform } from '@lg/platform/types.js';
import { createWebPlatform } from '@lg/platform/web/index.js';
import { describeConformance } from '@lg-tests/platform-conformance.js';
import { createTizenPlatform } from '../src/platform/tizen/index.js';
import { createFakeTizen, type FakeDownload } from './fake-tizen.js';

/**
 * Ruajtja Tizen (SAM-006), kundrejt `tizen`-it të rremë.
 *
 * Çfarë provohet këtu është **adapteri kundrejt leximit tonë të API-së**. A sillet TV-ja njësoj
 * (`moveFile` atomik, destinacioni i shkarkimit, `file://` te `<video>`) e provon SAM-002 në pajisje.
 *
 * Sekretet janë ende të SAM-005; për suitën e konformitetit merren nga adapteri `web` i LG-së, që
 * suita të provojë ruajtjen pa pritur identitetin. Kjo shkruhet këtu që të mos lexohet si provë
 * e sekreteve Tizen.
 */
const withMemorySecrets = (platform: Platform): Platform => ({ ...platform, secrets: createWebPlatform().secrets });

describeConformance(
  'Tizen Signage (tizen i rremë)',
  () => withMemorySecrets(createTizenPlatform('TIZEN_SIGNAGE', { tizen: createFakeTizen().api })),
  { localMedia: true },
);

describeConformance(
  'Tizen TV (tizen i rremë, pa media lokale)',
  () => withMemorySecrets(createTizenPlatform('TIZEN_TV', { tizen: createFakeTizen().api })),
  { localMedia: false },
);

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('ruajtja Tizen — ajo që suita e përbashkët nuk e sheh', () => {
  it('çdo shteg jeton nën `wgt-private`, dhe shkrimi nuk lë `.part`', async () => {
    const fake = createFakeTizen();
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });

    await storage.writeTextAtomic('state/activation.json', '{"a":1}');

    expect([...fake.files.keys()]).toEqual(['wgt-private/state/activation.json']);
  });

  it('shkarkimi e çon token-in te `httpHeader`, jo te URL-ja, dhe shkruan te destinacioni', async () => {
    const seen: Array<Record<string, string>> = [];
    const fake = createFakeTizen({
      respond: (_url, headers) => {
        seen.push(headers);
        return bytes('video');
      },
    });
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });

    await storage.download('https://cdn.example.com/a.mp4', 'blobs/aa.part', { Authorization: 'Bearer t' });

    expect(fake.downloads[0]).toMatchObject({
      url: 'https://cdn.example.com/a.mp4',
      destination: 'wgt-private/blobs',
      fileName: 'aa.part',
      networkType: 'ALL',
    });
    expect(seen[0]).toEqual({ Authorization: 'Bearer t' });
    expect(await storage.readText('blobs/aa.part')).toBe('video');
  });

  it('kur menaxheri e riemërton (`emri(1)`), skedari kthehet te emri i kërkuar', async () => {
    const fake = createFakeTizen({ respond: () => bytes('e re') });
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    // Një skedar i pafshirë me të njëjtin emër, si pas një ndërprerjeje — i shkruar drejt te i rremi,
    // jashtë adapterit, që `remove()` i adapterit të mos e shohë si të tijin.
    fake.dirs.add('wgt-private/blobs');
    const originalDelete = fake.api.filesystem.deleteFile.bind(fake.api.filesystem);
    fake.api.filesystem.deleteFile = (path, onsuccess) => onsuccess?.(path); // fshirja «humbet»
    fake.files.set('wgt-private/blobs/aa.part', bytes('e vjetër'));

    await storage.download('https://cdn.example.com/a.mp4', 'blobs/aa.part', {});
    fake.api.filesystem.deleteFile = originalDelete;

    expect(await storage.readText('blobs/aa.part')).toBe('e re');
    expect(fake.files.has('wgt-private/blobs/aa.part(1)')).toBe(false);
  });

  it('kur kthimi te emri i kërkuar dështon, skedari i riemërtuar nuk mbetet jetim', async () => {
    const fake = createFakeTizen({ respond: () => bytes('e re') });
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    fake.dirs.add('wgt-private/blobs');
    const fs = fake.api.filesystem;
    const originalDelete = fs.deleteFile.bind(fs);
    fs.deleteFile = (path, onsuccess) => onsuccess?.(path); // fshirja e parë «humbet», si më sipër
    fake.files.set('wgt-private/blobs/aa.part', bytes('e vjetër'));
    const originalMove = fs.moveFile.bind(fs);
    fs.moveFile = (_from, _to, _overwrite, _onsuccess, onerror) => {
      fs.deleteFile = originalDelete; // pastrimi pas dështimit duhet të fshijë vërtet
      onerror?.({ name: 'IOError', message: 'disku u mbush' });
    };

    await expect(storage.download('https://x/a', 'blobs/aa.part', {})).rejects.toThrow(/disku u mbush/);
    fs.moveFile = originalMove;

    expect(fake.files.has('wgt-private/blobs/aa.part(1)')).toBe(false);
    expect(await storage.list('blobs')).toEqual([]);
  });

  it('një shkarkim i dështuar refuzon dhe nuk lë asgjë te destinacioni', async () => {
    const fake = createFakeTizen({ respond: () => new Error('HTTP 503') });
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });

    await expect(storage.download('https://x/a', 'blobs/aa.part', {})).rejects.toThrow(/HTTP 503/);
    expect(await storage.exists('blobs/aa.part')).toBe(false);
  });

  it('një shkarkim që ngec anulohet pas afatit, nuk pret përgjithmonë', async () => {
    const fake = createFakeTizen({ respond: () => bytes('x'), stall: true } satisfies FakeDownload);
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api, downloadStallMs: 20 });

    await expect(storage.download('https://x/a', 'blobs/aa.part', {})).rejects.toThrow(/ngeci/);
    expect(fake.canceled).toEqual([1]);
  });

  it('një shteg i pasigurt refuzohet para se të nisë shkarkimi', async () => {
    const fake = createFakeTizen({ respond: () => bytes('x') });
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });

    await expect(storage.download('https://x/a', '../state/enrollment-token', {})).rejects.toBeInstanceOf(
      UnsafePathError,
    );
    expect(fake.downloads).toEqual([]);
  });

  it('`mediaSrc` jep adresën `file://` të skedarit', async () => {
    const fake = createFakeTizen();
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    await storage.writeTextAtomic('blobs/abc', 'x');

    expect(await storage.mediaSrc('blobs/abc')).toBe('file:///opt/usr/home/owner/apps_rw/ABSignage1/data/blobs/abc');
  });

  it('TV-ja refuzon shkarkimin me emër, por e mban gjendjen e vet', async () => {
    const fake = createFakeTizen({ respond: () => bytes('x') });
    const { storage } = createTizenPlatform('TIZEN_TV', { tizen: fake.api });

    await expect(storage.download('https://x/a', 'blobs/aa.part', {})).rejects.toBeInstanceOf(
      UnsupportedByPlatformError,
    );
    await storage.writeTextAtomic('state/activation.json', '{}');
    expect(await storage.readText('state/activation.json')).toBe('{}');
    expect(fake.downloads).toEqual([]);
  });

  it('hapësira e lirë është ajo e njësisë së brendshme, jo e USB-së', async () => {
    const fake = createFakeTizen();
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });

    expect(await storage.freeSpaceBytes()).toBe(3_000_000_000);
  });

  it('kur `systeminfo` dështon ose nuk ka njësi, `null` — kurrë numër i trilluar', async () => {
    const fake = createFakeTizen();
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });

    fake.setStorageUnits(new Error('pa leje'));
    expect(await storage.freeSpaceBytes()).toBeNull();
    fake.setStorageUnits([]);
    expect(await storage.freeSpaceBytes()).toBeNull();
  });

  it('pa `tizen` (shfletues), ruajtja refuzon me emër', async () => {
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE');

    await expect(storage.readText('state/a')).rejects.toBeInstanceOf(UnsupportedByPlatformError);
  });
});

/**
 * Fund e krye me `ContentCache` e vërtetë të LG-së: invarianti «shkarko → verifiko → bëje të dukshëm»
 * mbahet **përmes** adapterit Tizen.
 */
describe('ContentCache mbi adapterin Tizen', () => {
  const MP4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 1, 2, 3, 4, 5, 6, 7, 8]);
  const manifest = (): ManifestV3 =>
    ({
      schemaVersion: 3,
      revision: 'rev-1',
      contentRevision: 'content-rev-1',
      serverTime: '2026-12-17T12:00:00.000Z',
      schedules: [{ campaignId: 7, priority: 0, always: true }],
      campaigns: [{ id: 7, zones: [{ index: 0, items: [{ playlistItemId: 100, assetKey: 'vid-1', durationSeconds: 8 }] }] }],
      assets: {
        'vid-1': {
          type: 'VIDEO',
          url: 'https://cdn.example.com/vid-1',
          sizeBytes: MP4.byteLength,
          mimeType: 'video/mp4',
          sha256: sha256OfBytes(MP4),
          durationSeconds: null,
        },
      },
    }) as unknown as ManifestV3;

  it('një shkarkim i cunguar nuk bëhet kurrë blob i luajtshëm', async () => {
    const fake = createFakeTizen({ respond: () => MP4.slice(0, 8) });
    const platform = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    const cache = new ContentCache(platform);
    const sha = sha256OfBytes(MP4);

    const outcome = await cache.stage(manifest(), { headers: { Authorization: 'Bearer t' } });

    expect(outcome.kind).toBe('failed');
    expect(await platform.storage.exists(`blobs/${sha}`)).toBe(false);
    expect(await platform.storage.exists(`blobs/${sha}.part`)).toBe(false);
  });

  it('një revizion që nuk nxë refuzohet para shkarkimit, edhe kur USB-ja ka vend', async () => {
    const fake = createFakeTizen({ respond: () => MP4 });
    // 100 MB te memoria e brendshme: nën rezervën 150 MB të bërthamës. USB-ja ka 15 GB, por media
    // nuk shkruhet atje, ndaj nuk duhet të numërohet.
    fake.setStorageUnits([
      { type: 'INTERNAL', capacity: 8_000_000_000, availableCapacity: 100 * 1024 * 1024, isRemovable: false },
      { type: 'USB_HOST', capacity: 16_000_000_000, availableCapacity: 15_000_000_000, isRemovable: true },
    ]);
    const platform = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });

    const outcome = await new ContentCache(platform).stage(manifest(), { headers: {} });

    expect(outcome).toMatchObject({ kind: 'failed', reason: 'INSUFFICIENT_SPACE' });
    expect(fake.downloads).toHaveLength(0);
  });

  it('një shkarkim i plotë verifikohet dhe luhet nga `file://`', async () => {
    const fake = createFakeTizen({ respond: () => MP4 });
    const platform = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    const cache = new ContentCache(platform);
    const asset = manifest().assets['vid-1'];

    const outcome = await cache.stage(manifest(), { headers: { Authorization: 'Bearer t' } });

    expect(outcome.kind).toBe('prepared');
    expect(fake.downloads[0]?.httpHeader).toEqual({ Authorization: 'Bearer t' });
    expect(await cache.mediaSrcFor(asset as NonNullable<typeof asset>)).toMatch(/^file:\/\/\/.*\/blobs\/[a-f0-9]{64}$/);
  });
});
