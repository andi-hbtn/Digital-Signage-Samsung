import { describe, expect, it, vi } from 'vitest';
import { ContentCache } from '@lg/core/cache/content-cache.js';
import { sha256OfBytes } from '@lg/core/cache/media-verifier.js';
import type { ManifestV3 } from '@lg/core/manifest/types.js';
import { createTizenPlatform } from '../src/platform/tizen/index.js';
import { TizenStorage } from '../src/platform/tizen/storage.js';
import { createFakeLocalStorage, createFakeTizen, type FakeTizen } from './fake-tizen.js';

/**
 * Ndërprerja e rrymës (SAM-018). TV-të në terren fiken nga priza, shpesh çdo mbrëmje.
 *
 * Prova e fotografon diskun pas **çdo** ndryshimi, dhe nga secila foto nis një app të ri: kjo është
 * ajo që do gjente TV-ja po të ikte rryma pikërisht aty.
 */
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

function bootFrom(disk: { files: Map<string, Uint8Array>; dirs: Set<string> }, respond = (): Uint8Array => bytes('')) {
  const fake = createFakeTizen({ respond });
  for (const [path, content] of disk.files) fake.files.set(path, content);
  for (const path of disk.dirs) fake.dirs.add(path);
  const lines: string[] = [];
  const storage = new TizenStorage(fake.api, { localMedia: true, log: (line) => lines.push(line) });
  return { fake, storage, lines };
}

interface Photo {
  files: Map<string, Uint8Array>;
  dirs: Set<string>;
}

/** Një foto pas çdo skedari të krijuar, të ndryshuar ose të fshirë. */
function photographEveryStep(fake: FakeTizen): Photo[] {
  const photos: Photo[] = [];
  const take = (): void => void photos.push({ files: new Map(fake.files), dirs: new Set(fake.dirs) });
  const set = fake.files.set.bind(fake.files);
  const remove = fake.files.delete.bind(fake.files);
  fake.files.set = (path, content) => {
    set(path, content);
    take();
    return fake.files;
  };
  fake.files.delete = (path) => {
    const found = remove(path);
    if (found) take();
    return found;
  };
  return photos;
}

/** Tri mënyrat si një sistem mund ta kryejë `moveFile(…, overwrite)`. Referenca nuk thotë cila është. */
const MOVES: Record<string, (fake: FakeTizen) => void> = {
  'në një hap': (fake) => {
    fake.api.filesystem.moveFile = (from, directory, _overwrite, ok) => {
      const target = `${directory}${from.slice(from.lastIndexOf('/') + 1)}`;
      setTimeout(() => {
        fake.files.set(target, fake.files.get(from) as Uint8Array);
        Map.prototype.delete.call(fake.files, from);
        ok?.(target);
      }, 0);
    };
  },
  'fshin të vjetrin, pastaj vendos të riun': (fake) => {
    fake.api.filesystem.moveFile = (from, directory, _overwrite, ok) => {
      const target = `${directory}${from.slice(from.lastIndexOf('/') + 1)}`;
      setTimeout(() => {
        fake.files.delete(target);
        setTimeout(() => {
          const content = fake.files.get(from) as Uint8Array;
          Map.prototype.delete.call(fake.files, from);
          fake.files.set(target, content);
          ok?.(target);
        }, 0);
      }, 0);
    };
  },
  'kopjon mbi të vjetrin, pastaj fshin burimin': (fake) => {
    fake.api.filesystem.moveFile = (from, directory, _overwrite, ok) => {
      const target = `${directory}${from.slice(from.lastIndexOf('/') + 1)}`;
      const content = fake.files.get(from) as Uint8Array;
      setTimeout(() => {
        fake.files.set(target, content.slice(0, 2));
        setTimeout(() => {
          fake.files.set(target, content);
          fake.files.delete(from);
          ok?.(target);
        }, 0);
      }, 0);
    };
  },
};

describe.each(Object.keys(MOVES))('rryma ikën gjatë një shkrimi, kur `moveFile` %s', (kind) => {
  const start = () => {
    const fake = createFakeTizen();
    (MOVES[kind] as (fake: FakeTizen) => void)(fake);
    return { fake, storage: new TizenStorage(fake.api, { localMedia: true }) };
  };

  it('pas çdo hapi, rindezja gjen ose tekstin e vjetër ose të riun, të plotë', async () => {
    const { fake, storage } = start();
    await storage.writeTextAtomic('state/activation.json', 'e vjetra');
    const photos = photographEveryStep(fake);
    await storage.writeTextAtomic('state/activation.json', 'e reja, më e gjatë');

    expect(photos.length).toBeGreaterThanOrEqual(3);
    for (const photo of photos) {
      const { fake: after, storage: again } = bootFrom(photo);
      expect(['e vjetra', 'e reja, më e gjatë']).toContain(await again.readText('state/activation.json'));
      expect([...after.files.keys()]).toEqual(['wgt-private/state/activation.json']);
    }
  });

  it('te shkrimi i parë, rindezja gjen ose asgjë ose tekstin e plotë', async () => {
    const { fake, storage } = start();
    const photos = photographEveryStep(fake);
    await storage.writeTextAtomic('secrets/enrollment-token', 'dsg_e-plotë');

    const found = new Set<string | null>();
    for (const photo of photos) {
      const { storage: again } = bootFrom(photo);
      found.add((await again.exists('secrets/enrollment-token')) ? await again.readText('secrets/enrollment-token') : null);
    }
    expect([...found].sort()).toEqual(['dsg_e-plotë', null].sort());
  });

  it('një lexim gjatë zëvendësimit nuk e gjen kurrë skedarin të munguar ose të cunguar', async () => {
    const { storage } = start();
    await storage.writeTextAtomic('manifest/active.json', 'e vjetra');

    let finished = false;
    const write = storage.writeTextAtomic('manifest/active.json', 'e reja').then(() => {
      finished = true;
    });
    const seen = new Set<string>();
    while (!finished) {
      expect(await storage.exists('manifest/active.json')).toBe(true);
      seen.add(await storage.readText('manifest/active.json'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await write;

    for (const text of seen) expect(['e vjetra', 'e reja']).toContain(text);
    expect(await storage.readText('manifest/active.json')).toBe('e reja');
  });
});

describe('çfarë mbetet te `staging/` pas një dështimi', () => {
  const refuseMove = (fake: FakeTizen): void => {
    fake.api.filesystem.moveFile = (_from, _to, _overwrite, _ok, onerror) => onerror?.({ name: 'IOError', message: 'disku u mbush' });
  };

  it('një shkrim i plotë që nuk u zhvendos dot kryhet te nisja tjetër', async () => {
    const fake = createFakeTizen();
    refuseMove(fake);
    const storage = new TizenStorage(fake.api, { localMedia: true });
    await expect(storage.writeTextAtomic('state/activation.json', 'e plota')).rejects.toThrow(/disku u mbush/);

    const { storage: again, lines } = bootFrom(fake);

    expect(await again.readText('state/activation.json')).toBe('e plota');
    expect(lines.join()).toContain('state/activation.json');
  });

  it('dy shkrime që nuk gjetën as dosjen e tyre kryhen të dyja te nisja tjetër (SAM-021)', async () => {
    const fake = createFakeTizen();
    const { createDirectory } = fake.api.filesystem;
    fake.api.filesystem.createDirectory = (_path, _parents, _ok, onerror) => onerror?.({ name: 'IOError', message: 'disku u mbush' });
    const storage = new TizenStorage(fake.api, { localMedia: true });
    await expect(storage.writeTextAtomic('state/a.json', 'A')).rejects.toThrow(/disku u mbush/);
    await expect(storage.writeTextAtomic('state/b.json', 'B')).rejects.toThrow(/disku u mbush/);
    fake.api.filesystem.createDirectory = createDirectory;

    const { storage: again } = bootFrom(fake);

    expect(await Promise.all([again.readText('state/a.json'), again.readText('state/b.json')])).toEqual(['A', 'B']);
  });

  it('një shkrim i papërfunduar fshihet menjëherë, jo te nisja tjetër', async () => {
    const fake = createFakeTizen();
    fake.api.filesystem.rename = (_path, _name, _ok, onerror) => onerror?.({ name: 'IOError', message: 'nuk riemërtohet' });
    const storage = new TizenStorage(fake.api, { localMedia: true });

    await expect(storage.writeTextAtomic('secrets/x', 'dsg_SEKRET')).rejects.toThrow(/nuk riemërtohet/);

    expect([...fake.files.keys()]).toEqual([]);
  });

  it('fshirja e një skedari fshin edhe tekstin e tij te `staging/`: një token i hequr nuk ringjallet', async () => {
    const fake = createFakeTizen();
    refuseMove(fake);
    const storage = new TizenStorage(fake.api, { localMedia: true });
    await expect(storage.writeTextAtomic('secrets/token', 'dsg_SEKRET')).rejects.toThrow();
    await storage.remove('secrets/token');

    expect([...fake.files.keys()]).toEqual([]);
  });

  it('`staging/` pastrohet para skedarit: po të ikë rryma mes tyre, vlera e hequr nuk kthehet', async () => {
    const fake = createFakeTizen();
    const storage = new TizenStorage(fake.api, { localMedia: true });
    await storage.writeTextAtomic('secrets/token', 'i vjetër');
    fake.files.set('wgt-private/staging/secrets/token', bytes('i dështuar'));
    const photos = photographEveryStep(fake);

    await storage.remove('secrets/token');

    for (const photo of photos) {
      const { storage: again } = bootFrom(photo);
      const value = (await again.exists('secrets/token')) ? await again.readText('secrets/token') : null;
      expect(value).not.toBe('i dështuar');
    }
  });

  it('fshirja e një dosjeje fshin edhe tekstet e saj te `staging/`', async () => {
    const fake = createFakeTizen();
    refuseMove(fake);
    const storage = new TizenStorage(fake.api, { localMedia: true });
    await expect(storage.writeTextAtomic('manifest/quarantine/1.json', '{}')).rejects.toThrow();

    await storage.remove('manifest', true);

    expect([...fake.files.keys()]).toEqual([]);
  });

  it('shkrimi i radhës e zëvendëson atë që dështoi', async () => {
    const fake = createFakeTizen();
    const works = fake.api.filesystem.moveFile;
    refuseMove(fake);
    const storage = new TizenStorage(fake.api, { localMedia: true });
    await expect(storage.writeTextAtomic('state/clock.json', 'e para')).rejects.toThrow();

    fake.api.filesystem.moveFile = works;
    await storage.writeTextAtomic('state/clock.json', 'e dyta');

    expect(await storage.readText('state/clock.json')).toBe('e dyta');
    expect([...fake.files.keys()]).toEqual(['wgt-private/state/clock.json']);
  });

  it('një shkrim i nisur bashkë me rimëkëmbjen fiton mbi mbetjen, dhe nuk quhet vetë mbetje', async () => {
    const fake = createFakeTizen();
    for (const directory of ['staging', 'staging/state']) fake.dirs.add(`wgt-private/${directory}`);
    fake.files.set('wgt-private/staging/state/clock.json', bytes('mbetja'));
    const storage = new TizenStorage(fake.api, { localMedia: true });

    await Promise.all([storage.exists('state/tjeter.json'), storage.writeTextAtomic('state/clock.json', 'e re')]);

    expect(await storage.readText('state/clock.json')).toBe('e re');
  });

  it('sekretet: një shkrim që dështon nuk lë asnjë kopje të tokenit në disk', async () => {
    const fake = createFakeTizen();
    refuseMove(fake);
    const mirror = createFakeLocalStorage();
    const { secrets } = createTizenPlatform('TIZEN_TV', { tizen: fake.api, persistentKeys: mirror.api });

    await secrets.write('enrollment-token', 'dsg_SEKRET');

    expect([...fake.files.keys()]).toEqual([]);
    expect(await secrets.read('enrollment-token')).toBe('dsg_SEKRET');
  });

  it('një nisje që nuk e rregullon dot diskun e thotë te log-u dhe vazhdon', async () => {
    const fake = createFakeTizen();
    fake.files.set('wgt-private/staging/state/x', bytes('x'));
    for (const directory of ['staging', 'staging/state', 'state']) fake.dirs.add(`wgt-private/${directory}`);
    fake.files.set('wgt-private/state/clock.json', bytes('ora'));
    refuseMove(fake);
    const lines: string[] = [];
    const storage = new TizenStorage(fake.api, { localMedia: true, log: (line) => lines.push(line) });

    expect(await storage.readText('state/clock.json')).toBe('ora');
    expect(lines.join()).toContain('disku u mbush');
  });
});

describe('mbetjet e shkarkimeve', () => {
  const SHA = 'a'.repeat(64);

  it('te nisja fshihen vetëm shkarkimet e papërfunduara', async () => {
    const disk = { files: new Map<string, Uint8Array>(), dirs: new Set(['wgt-private', 'wgt-private/blobs']) };
    for (const name of [SHA, `${SHA}.part`, `${SHA}.part(1)`, 'index.json', 'tjetër.part']) {
      disk.files.set(`wgt-private/blobs/${name}`, bytes('x'));
    }
    const { fake, storage } = bootFrom(disk);

    await storage.exists('state/activation.json');

    expect([...fake.files.keys()].sort()).toEqual(
      [`wgt-private/blobs/${SHA}`, 'wgt-private/blobs/index.json', 'wgt-private/blobs/tjetër.part'].sort(),
    );
  });

  it('vendi i tyre llogaritet i lirë: pastrimi bëhet para se të lexohet hapësira', async () => {
    const fake = createFakeTizen();
    fake.dirs.add('wgt-private/blobs');
    fake.files.set(`wgt-private/blobs/${SHA}.part`, bytes('x'));
    const storage = new TizenStorage(fake.api, { localMedia: true });

    await storage.freeSpaceBytes();

    expect(fake.files.size).toBe(0);
  });

  it('rryma ikën në çdo hap të një shkarkimi, dhe videoja nuk kërkohet më: disku mbetet i pastër', async () => {
    const VIDEO = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 1, 2, 3, 4, 5, 6, 7, 8]);
    const OTHER = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 8, 7, 6, 5, 4, 3, 2, 1]);
    const manifest = (revision: string, media: Uint8Array): ManifestV3 =>
      ({
        schemaVersion: 3,
        revision,
        contentRevision: `content-${revision}`,
        serverTime: '2026-12-18T12:00:00.000Z',
        schedules: [{ campaignId: 7, priority: 0, always: true }],
        campaigns: [{ id: 7, zones: [{ index: 0, items: [{ playlistItemId: 1, assetKey: 'v', durationSeconds: 8 }] }] }],
        assets: {
          v: {
            type: 'VIDEO',
            url: 'https://cdn.example.com/v',
            sizeBytes: media.byteLength,
            mimeType: 'video/mp4',
            sha256: sha256OfBytes(media),
            durationSeconds: null,
          },
        },
      }) as unknown as ManifestV3;
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const first = createFakeTizen({ respond: () => VIDEO });
    const photos = photographEveryStep(first);
    const platform = createTizenPlatform('TIZEN_SIGNAGE', { tizen: first.api });
    expect((await new ContentCache(platform).stage(manifest('rev-1', VIDEO), { headers: {} })).kind).toBe('prepared');
    expect(photos.some((photo) => [...photo.files.keys()].some((path) => path.endsWith('.part')))).toBe(true);

    for (const photo of photos) {
      const { fake } = bootFrom(photo, () => OTHER);
      const again = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
      const outcome = await new ContentCache(again).stage(manifest('rev-2', OTHER), { headers: {} });

      expect(outcome.kind).toBe('prepared');
      const leftovers = [...fake.files.keys()].filter((path) => /staging|\.part/.test(path));
      expect(leftovers).toEqual([]);
    }
    vi.restoreAllMocks();
  });
});
