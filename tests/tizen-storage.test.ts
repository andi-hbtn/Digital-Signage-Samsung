import { describe, expect, it } from 'vitest';
import { ContentCache } from '@lg/core/cache/content-cache.js';
import { sha256OfBytes } from '@lg/core/cache/media-verifier.js';
import type { ManifestV3 } from '@lg/core/manifest/types.js';
import { UnsupportedByPlatformError } from '@lg/platform/not-implemented.js';
import { UnsafePathError } from '@lg/platform/safe-path.js';
import { describeConformance } from '@lg-tests/platform-conformance.js';
import { createTizenPlatform } from '../src/platform/tizen/index.js';
import { TizenStorage } from '../src/platform/tizen/storage.js';
import { createFakeLocalStorage, createFakeTizen, type FakeDownload, type FakeTizen } from './fake-tizen.js';

/**
 * Ruajtja Tizen (SAM-006), kundrejt `tizen`-it të rremë.
 *
 * Çfarë provohet këtu është **adapteri kundrejt leximit tonë të API-së**. A sillet TV-ja njësoj
 * (destinacioni i shkarkimit, `file://` te `<video>`) e provon SAM-002 në pajisje.
 *
 * Suita e përbashkët ekzekutohet me adapterin e plotë, përfshirë sekretet Tizen të SAM-005
 * (skedar + `localStorage` i rremë).
 */
describeConformance(
  'Tizen Signage (tizen i rremë)',
  () =>
    createTizenPlatform('TIZEN_SIGNAGE', {
      tizen: createFakeTizen().api,
      persistentKeys: createFakeLocalStorage().api,
    }),
  { localMedia: true },
);

describeConformance(
  'Tizen TV (tizen i rremë, pa media lokale)',
  () =>
    createTizenPlatform('TIZEN_TV', { tizen: createFakeTizen().api, persistentKeys: createFakeLocalStorage().api }),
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

  /**
   * Një shkarkim i nisjes së mëparshme mbaron vonë dhe e zë emrin ndërsa i riu është në rrugë: menaxheri i
   * platformës, jo app-i, i çon shkarkimet deri në fund. I riu mbërrin atëherë si `aa.part(1)`.
   */
  const lateArrival = () => {
    const fake = createFakeTizen({
      respond: () => {
        fake.files.set('wgt-private/blobs/aa.part', bytes('e vjetër'));
        return bytes('e re');
      },
    });
    return fake;
  };

  it('kur menaxheri e riemërton (`emri(1)`), skedari merr prapë emrin e kërkuar', async () => {
    const fake = lateArrival();
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });

    await storage.download('https://cdn.example.com/a.mp4', 'blobs/aa.part', {});

    expect(await storage.readText('blobs/aa.part')).toBe('e re');
    expect(fake.files.has('wgt-private/blobs/aa.part(1)')).toBe(false);
  });

  it('kur kthimi te emri i kërkuar dështon, skedari i riemërtuar nuk mbetet jetim', async () => {
    const fake = lateArrival();
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    fake.api.filesystem.rename = (_path, _name, _ok, onerror) => onerror?.({ name: 'IOError', message: 'disku u mbush' });

    await expect(storage.download('https://x/a', 'blobs/aa.part', {})).rejects.toThrow(/disku u mbush/);

    expect([...fake.files.keys()]).toEqual([]);
  });

  it('pa rrjet (`start` kthen -1), refuzohet menjëherë, jo pas afatit të ngecjes', async () => {
    const fake = createFakeTizen();
    const manager = fake.api.download;
    if (!manager) throw new Error('i rremi duhet të ketë `download`');
    manager.start = () => -1;
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api, downloadStallMs: 60_000 });

    await expect(storage.download('https://x/a', 'blobs/aa.part', {})).rejects.toThrow(/nuk ka rrjet/);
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

  it('një shkarkim që mbaron brenda vetë `start` nuk anulohet më vonë nga afati i ngecjes (SAM-021)', async () => {
    const fake = createFakeTizen();
    const manager = fake.api.download;
    if (!manager) throw new Error('i rremi duhet të ketë `download`');
    manager.start = (_request, callback) => {
      fake.files.set('wgt-private/blobs/aa.part', bytes('video'));
      callback?.oncompleted?.(7, 'wgt-private/blobs/aa.part');
      return 7;
    };
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api, downloadStallMs: 20 });
    await storage.download('https://x/a', 'blobs/aa.part', {});
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(fake.canceled).toEqual([]);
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
 * SAM-016: shkrimi sipas referencës zyrtare. `moveFile` merr **dosjen** e mbërritjes, dhe e dokumentuara
 * është e vetmja formë që adapteri lejohet të përdorë.
 */
/**
 * Referenca jep `IOError` kur dosja ekziston dhe `NotFoundError` kur skedari nuk është më. Të dyja thonë se puna
 * është kryer tashmë nga një thirrje tjetër, jo se dështoi.
 */
describe('dy thirrje njëherësh për të njëjtën gjë (SAM-021)', () => {
  it('e njëjta dosje krijohet nga të dyja', async () => {
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: createFakeTizen().api });
    await Promise.all([storage.mkdir('blobs'), storage.mkdir('blobs')]);
    expect(await storage.exists('blobs')).toBe(true);
  });

  it('i njëjti skedar fshihet nga të dyja', async () => {
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: createFakeTizen().api });
    await storage.writeTextAtomic('state/a.json', '1');
    await Promise.all([storage.remove('state/a.json'), storage.remove('state/a.json')]);
    expect(await storage.exists('state/a.json')).toBe(false);
  });

  it('një dështim i vërtetë mbetet dështim: emrin e dosjes e zë një skedar, ose skedari nuk fshihet', async () => {
    const fake = createFakeTizen();
    const { storage } = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    fake.files.set('wgt-private/blobs', bytes('skedar, jo dosje'));
    await expect(storage.writeTextAtomic('blobs/a.json', '1')).rejects.toThrow(/createDirectory|moveFile/);
    await storage.writeTextAtomic('state/a.json', '1');
    fake.api.filesystem.deleteFile = (_path, _ok, onerror) => onerror?.({ name: 'IOError', message: 'disku nuk shkruan' });
    await expect(storage.remove('state/a.json')).rejects.toThrow(/disku nuk shkruan/);
  });
});

describe('shkrimi atomik dhe zhvendosja — sipas referencës, jo sipas hamendjes', () => {
  const storageOver = (fake: FakeTizen, callbackTimeoutMs?: number): TizenStorage =>
    new TizenStorage(fake.api, { localMedia: true, ...(callbackTimeoutMs === undefined ? {} : { callbackTimeoutMs }) });
  const text = (fake: FakeTizen, path: string): string | null => {
    const found = fake.files.get(`wgt-private/${path}`);
    return found === undefined ? null : new TextDecoder().decode(found);
  };

  it('`moveFile` merr dosjen me `/` në fund, dhe skedari i përgatitur ka tashmë emrin përfundimtar', async () => {
    const fake = createFakeTizen();
    const calls: unknown[][] = [];
    const original = fake.api.filesystem.moveFile;
    fake.api.filesystem.moveFile = (from, to, overwrite, ok, fail) => {
      calls.push([from, to, overwrite]);
      original(from, to, overwrite, ok, fail);
    };
    const storage = storageOver(fake);

    await storage.writeTextAtomic('state/activation.json', 'A');
    await storage.writeTextAtomic('te-rrenja.json', 'B');

    expect(calls).toEqual([
      ['wgt-private/staging/state/activation.json', 'wgt-private/state/', true],
      ['wgt-private/staging/te-rrenja.json', 'wgt-private/', true],
    ]);
    expect([...fake.files.keys()].sort()).toEqual(['wgt-private/state/activation.json', 'wgt-private/te-rrenja.json']);
  });

  it('shkrime të njëkohshme te i njëjti skedar: të gjitha mbarojnë, dhe fiton i fundit', async () => {
    const fake = createFakeTizen();
    const storage = storageOver(fake);
    const versions = ['1', '22', '333', '4444'];

    await Promise.all(versions.map((version) => storage.writeTextAtomic('state/clock.json', version)));

    expect(text(fake, 'state/clock.json')).toBe('4444');
  });

  it('një callback që nuk vjen e lë përmbajtjen e vjetër, dhe nuk i mban peng shkrimet e tjera', async () => {
    const fake = createFakeTizen();
    const storage = storageOver(fake, 20);
    await storage.writeTextAtomic('state/activation.json', 'e vjetër');
    const original = fake.api.filesystem.moveFile;
    fake.api.filesystem.moveFile = (from, to, overwrite, ok, fail) => {
      if (!from.endsWith('activation.json')) original(from, to, overwrite, ok, fail);
    };

    const stuck = storage.writeTextAtomic('state/activation.json', 'e re');
    const next = storage.writeTextAtomic('state/clock.json', 'ora');
    await expect(stuck).rejects.toThrow(/TimeoutError/);
    await next;

    expect(text(fake, 'state/activation.json')).toBe('e vjetër');
    expect(text(fake, 'state/clock.json')).toBe('ora');
  });

  it('`move` mbishkruan destinacionin, dhe `move` mbi vetveten nuk e humb skedarin', async () => {
    const fake = createFakeTizen();
    const storage = storageOver(fake);
    await storage.writeTextAtomic('blobs/aa.part', 'e re');
    await storage.writeTextAtomic('blobs/aa', 'e vjetër');

    await storage.move('blobs/aa.part', 'blobs/aa');
    expect(text(fake, 'blobs/aa')).toBe('e re');
    expect(text(fake, 'blobs/aa.part')).toBeNull();

    await storage.move('blobs/aa', 'blobs/aa');
    expect(text(fake, 'blobs/aa')).toBe('e re');
  });

  it('`move` mes dosjeve, me të njëjtin emër dhe me emër tjetër', async () => {
    const fake = createFakeTizen();
    const storage = storageOver(fake);
    await storage.writeTextAtomic('a/x', '1');
    await storage.move('a/x', 'b/c/x');
    expect(text(fake, 'b/c/x')).toBe('1');

    await storage.writeTextAtomic('a/x', '2');
    await storage.move('a/x', 'b/y');
    expect(text(fake, 'b/y')).toBe('2');
    expect(text(fake, 'a/x')).toBeNull();
  });

  it('`move` me emër tjetër nuk prek një skedar të huaj me atë emër te dosja e burimit', async () => {
    const fake = createFakeTizen();
    const storage = storageOver(fake);
    await storage.writeTextAtomic('a/x', 'burimi');
    await storage.writeTextAtomic('a/y', 'i huaj');

    await expect(storage.move('a/x', 'b/y')).rejects.toThrow(/emri ekziston/);

    expect(text(fake, 'a/x')).toBe('burimi');
    expect(text(fake, 'a/y')).toBe('i huaj');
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
