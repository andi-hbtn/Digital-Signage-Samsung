import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentCache } from '@lg/core/cache/content-cache.js';
import type { ManifestV3 } from '@lg/core/manifest/types.js';
import type { Platform } from '@lg/platform/types.js';
import { createTizenPlatform } from '../src/platform/tizen/index.js';
import { Sha256, finalBlocks } from '../src/platform/tizen/sha256.js';
import { createFakeTizen, type FakeTizen } from './fake-tizen.js';

/**
 * Verifikimi me sha256 në pajisje (SAM-017): një skedar me madhësinë dhe fillimin e duhur, por i prishur
 * në mes, nuk guxon të luajë. Orakulli është `node:crypto`, jo kodi ynë.
 */
const expected = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** Bajta që duken të rastit, por dalin njësoj në çdo ekzekutim. */
function noise(length: number, seed = 1): Uint8Array {
  const bytes = new Uint8Array(length);
  let x = seed;
  for (let index = 0; index < length; index += 1) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    bytes[index] = x >>> 16;
  }
  return bytes;
}

describe('Sha256', () => {
  it('çdo gjatësi nga 0 te 200 bajt — kufijtë 55/56, 63/64 dhe 119/120 përfshirë', () => {
    for (let length = 0; length <= 200; length += 1) {
      const bytes = noise(length, length + 1);
      const hash = new Sha256();
      hash.update(bytes);
      expect(hash.finish(), `${String(length)} bajt`).toBe(expected(bytes));
    }
  });

  it('i njëjti rezultat si të copëtohet hyrja', () => {
    const bytes = noise(5_000);
    for (const sizes of [[1], [63], [64], [65], [7, 120, 1, 64, 0, 300], [5_000]]) {
      const hash = new Sha256();
      for (let offset = 0, turn = 0; offset < bytes.length; turn += 1) {
        const size = sizes[turn % sizes.length] as number;
        hash.update(bytes.subarray(offset, offset + size));
        offset += size;
      }
      expect(hash.finish(), sizes.join(',')).toBe(expected(bytes));
    }
  });

  it('nga 512 MB e lart gjatësia në bit zë edhe 32 bitët e sipërm', () => {
    const lengthField = (bytes: number): number[] =>
      Array.from(finalBlocks(new Uint8Array(bytes % 64), bytes).slice(-8));

    expect(lengthField(512 * 1024 ** 2 - 1)).toEqual([0, 0, 0, 0, 0xff, 0xff, 0xff, 0xf8]);
    expect(lengthField(512 * 1024 ** 2)).toEqual([0, 0, 0, 1, 0, 0, 0, 0]);
    expect(lengthField(5 * 1024 ** 3 + 3)).toEqual([0, 0, 0, 10, 0, 0, 0, 24]);
  });
});

interface ReadWatch {
  /** Sa bajt u kërkuan te çdo `readData`, në rend. */
  reads: number[];
  /** Skedarët e hapur që nuk janë mbyllur ende. */
  open: number;
  closeFails: boolean;
  /** `true` e refuzon këtë lexim, si një sektor i prishur ose një madhësi që pajisja nuk e pranon. */
  refuse: (nth: number, size: number) => boolean;
  /** Sa bajt jep realisht një lexim; referenca nuk premton që janë aq sa u kërkuan. */
  give: (nth: number, size: number) => number;
  onRead: (nth: number) => void;
}

function watchReads(fake: FakeTizen): ReadWatch {
  const watch: ReadWatch = {
    reads: [],
    open: 0,
    closeFails: false,
    refuse: () => false,
    give: (_nth, size) => size,
    onRead: () => undefined,
  };
  const open = fake.api.filesystem.openFile;
  fake.api.filesystem.openFile = (path, mode, makeParents) => {
    const handle = open(path, mode, makeParents);
    const { readData: read, close } = handle;
    watch.open += 1;
    handle.close = () => {
      watch.open -= 1;
      close();
      if (watch.closeFails) throw Object.assign(new Error('mbyllja dështoi'), { name: 'IOError' });
    };
    let nth = 0;
    handle.readData = (size = Number.MAX_SAFE_INTEGER) => {
      nth += 1;
      watch.reads.push(size);
      watch.onRead(nth);
      if (watch.refuse(nth, size)) throw Object.assign(new Error('leximi dështoi'), { name: 'IOError' });
      return read(watch.give(nth, size));
    };
    return handle;
  };
  return watch;
}

const lines: string[] = [];
beforeEach(() => {
  lines.length = 0;
  vi.spyOn(console, 'log').mockImplementation((line: string) => void lines.push(line));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('sha256File mbi `tizen.filesystem`', () => {
  const setup = (content: Uint8Array) => {
    const fake = createFakeTizen();
    fake.files.set('wgt-private/blobs/x', content);
    const watch = watchReads(fake);
    const platform = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    const hashOf = async (path: string): Promise<string | null> =>
      (platform.digest as NonNullable<Platform['digest']>).sha256File(path);
    return { fake, watch, storage: platform.storage, hashOf };
  };

  it.each([0, 1, 64 * 1024 - 1, 64 * 1024, 64 * 1024 + 1, 200_000])('%i bajt', async (length) => {
    const content = noise(length);
    expect(await setup(content).hashOf('blobs/x')).toBe(expected(content));
  });

  it('filli kryesor lëshohet sapo kalojnë 8 ms punë, sado copa të jenë bërë', async () => {
    const { watch, hashOf } = setup(noise(6 * 64 * 1024));
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const order: string[] = [];
    let millisPerPiece = 5;
    watch.onRead = (nth) => {
      clock += millisPerPiece;
      order.push(`copa ${String(nth)}`);
      setTimeout(() => order.push('ekrani'), 0);
      if (nth === 4) millisPerPiece = 50;
    };

    await hashOf('blobs/x');

    expect(order).toEqual([
      'copa 1', 'copa 2', 'ekrani', 'ekrani',
      'copa 3', 'copa 4', 'ekrani', 'ekrani',
      'copa 5', 'ekrani',
      'copa 6',
    ]);
  });

  it('kurrë nuk kërkohen më shumë bajt se sa kanë mbetur (një lexim përtej fundit nuk përshkruhet)', async () => {
    const { watch, hashOf } = setup(noise(200_000));

    await hashOf('blobs/x');

    expect(watch.reads).toEqual([65_536, 65_536, 65_536, 3_392]);
  });

  it('skedari mbyllet edhe kur leximi dështon, dhe një mbyllje e dështuar nuk e prish hash-in', async () => {
    const content = noise(200_000);
    const good = setup(content);
    good.watch.closeFails = true;
    expect(await good.hashOf('blobs/x')).toBe(expected(content));
    expect(good.watch.open).toBe(0);

    const bad = setup(content);
    bad.watch.refuse = (nth) => nth === 2;
    expect(await bad.hashOf('blobs/x')).toBe('palexueshem');
    expect(bad.watch.open).toBe(0);
  });

  it('një lexim që jep më pak bajt se u kërkuan nuk e ndryshon hash-in', async () => {
    const content = noise(5_000);
    const { watch, hashOf } = setup(content);
    watch.give = (_nth, size) => Math.min(size, 999);

    expect(await hashOf('blobs/x')).toBe(expected(content));
  });

  it('një lexim bosh në mes e mbyll punën si skedar i prishur, nuk pret përgjithmonë', async () => {
    const { watch, hashOf } = setup(noise(200_000));
    watch.give = (nth, size) => (nth === 2 ? 0 : size);

    expect(await hashOf('blobs/x')).toBe('palexueshem');
    expect(lines.join()).toContain('u ndal pas 65536 bajtësh');
  });

  it('hash-i i vjetër nuk i mbijeton asnjë ndryshimi të skedarit', async () => {
    const old = noise(100, 1);
    const next = noise(100, 2);
    const other = noise(100, 3);
    const { fake, storage, hashOf } = setup(old);
    const plant = (path: string, content: Uint8Array): void => void fake.files.set(`wgt-private/${path}`, content);
    const changes: Array<[string, () => Promise<string>]> = [
      ['remove', async () => {
        await storage.remove('blobs/x');
        plant('blobs/x', next);
        return expected(next);
      }],
      ['remove i dosjes', async () => {
        await storage.remove('blobs', true);
        plant('blobs/x', next);
        return expected(next);
      }],
      ['writeTextAtomic', async () => {
        await storage.writeTextAtomic('blobs/x', 'tekst');
        return expected(new TextEncoder().encode('tekst'));
      }],
      ['move mbi të', async () => {
        plant('blobs/y', other);
        await storage.move('blobs/y', 'blobs/x');
        return expected(other);
      }],
      ['move mbi të, me hash të njohur', async () => {
        plant('blobs/y', other);
        await hashOf('blobs/y');
        await storage.move('blobs/y', 'blobs/x');
        return expected(other);
      }],
      ['move prej tij', async () => {
        await storage.move('blobs/x', 'blobs/z');
        plant('blobs/x', next);
        return expected(next);
      }],
    ];
    for (const [name, change] of changes) {
      fake.dirs.add('wgt-private/blobs');
      plant('blobs/x', old);
      await storage.remove('blobs/x');
      plant('blobs/x', old);
      expect(await hashOf('blobs/x'), name).toBe(expected(old));
      const wanted = await change();
      expect(await hashOf('blobs/x'), name).toBe(wanted);
    }
  });

  it('një shkarkim i ri mbi të njëjtin emër hashohet sërish', async () => {
    let content = noise(100, 1);
    const fake = createFakeTizen({ respond: () => content });
    const platform = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    const digest = platform.digest as NonNullable<Platform['digest']>;

    await platform.storage.download('https://cdn.example.com/a', 'blobs/x', {});
    expect(await digest.sha256File('blobs/x')).toBe(expected(content));
    content = noise(100, 2);
    await platform.storage.download('https://cdn.example.com/a', 'blobs/x', {});
    expect(await digest.sha256File('blobs/x')).toBe(expected(content));
  });

  it('një hash i kërkuar ndërsa skedari ende shkarkohet nuk mbetet pasi ai mbërrin', async () => {
    const content = noise(100);
    let early: Promise<string | null> | undefined;
    const fake = createFakeTizen({
      respond: () => {
        early = digest.sha256File('blobs/x');
        return content;
      },
    });
    const platform = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    const digest = platform.digest as NonNullable<Platform['digest']>;

    await platform.storage.download('https://cdn.example.com/a', 'blobs/x', {});

    expect(await early).toBe('palexueshem');
    expect(await digest.sha256File('blobs/x')).toBe(expected(content));
  });

  it('të dy llojet e kanë hash-in; pa `tizen` fusha mungon krejt', () => {
    expect(createTizenPlatform('TIZEN_SIGNAGE', { tizen: createFakeTizen().api }).digest).toBeDefined();
    expect(createTizenPlatform('TIZEN_TV', { tizen: createFakeTizen().api }).digest).toBeDefined();
    expect('digest' in createTizenPlatform('TIZEN_SIGNAGE')).toBe(false);
  });
});

describe('ContentCache i vërtetë, me një video prej katër copash', () => {
  const VIDEO = noise(200_000);
  VIDEO.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]);
  const SHA = expected(VIDEO);
  const manifest = (revision: string): ManifestV3 =>
    ({
      schemaVersion: 3,
      revision,
      contentRevision: `content-${revision}`,
      serverTime: '2026-12-18T12:00:00.000Z',
      schedules: [{ campaignId: 7, priority: 0, always: true }],
      campaigns: [{ id: 7, zones: [{ index: 0, items: [{ playlistItemId: 100, assetKey: 'vid-1', durationSeconds: 8 }] }] }],
      assets: {
        'vid-1': {
          type: 'VIDEO',
          url: 'https://cdn.example.com/vid-1',
          sizeBytes: VIDEO.byteLength,
          mimeType: 'video/mp4',
          sha256: SHA,
          durationSeconds: null,
        },
      },
    }) as unknown as ManifestV3;

  const boot = (fake: FakeTizen) => {
    const platform = createTizenPlatform('TIZEN_SIGNAGE', { tizen: fake.api });
    const cache = new ContentCache(platform);
    return { platform, stage: (revision: string) => cache.stage(manifest(revision), { headers: {} }) };
  };

  it('një bajt i ndryshuar në mes e refuzon shkarkimin, dhe nuk mbetet asgjë me emrin e blob-it', async () => {
    const corrupt = VIDEO.slice();
    corrupt[100_000] = (corrupt[100_000] as number) ^ 1;
    const { platform, stage } = boot(createFakeTizen({ respond: () => corrupt }));

    expect(await stage('rev-1')).toMatchObject({ kind: 'failed', reason: 'HASH_MISMATCH' });
    expect(await platform.storage.exists(`blobs/${SHA}`)).toBe(false);
    expect(await platform.storage.exists(`blobs/${SHA}.part`)).toBe(false);
  });

  it('çdo blob lexohet një herë për nisje, dhe një i prishur ndërkohë kapet pas rindezjes', async () => {
    const fake = createFakeTizen({ respond: () => VIDEO });
    const watch = watchReads(fake);
    const first = boot(fake);

    expect(await first.stage('rev-1')).toMatchObject({ downloaded: 1, levels: { SHA256: 1, SIZE_AND_MAGIC: 0 } });
    expect(watch.reads).toHaveLength(4);
    expect(await first.stage('rev-2')).toMatchObject({ downloaded: 0, reused: 1, levels: { SHA256: 1 } });
    expect(watch.reads).toHaveLength(4);

    const onDisk = VIDEO.slice();
    onDisk[100_000] = (onDisk[100_000] as number) ^ 1;
    fake.files.set(`wgt-private/blobs/${SHA}`, onDisk);
    expect(await boot(fake).stage('rev-3')).toMatchObject({ kind: 'prepared', downloaded: 1, reused: 0 });
    expect(fake.files.get(`wgt-private/blobs/${SHA}`)).toEqual(VIDEO);
  });

  it.each([
    ['nga bajti i parë', 1],
    ['pas copës së parë', 2],
  ])('një blob që nuk lexohet %s shkarkohet sërish', async (_name, from) => {
    let broken = false;
    const fake = createFakeTizen({
      respond: () => {
        broken = false;
        return VIDEO;
      },
    });
    const watch = watchReads(fake);
    watch.refuse = (nth) => broken && nth >= from;
    expect((await boot(fake).stage('rev-1')).kind).toBe('prepared');

    broken = true;
    expect(await boot(fake).stage('rev-2')).toMatchObject({ kind: 'prepared', downloaded: 1, reused: 0 });
    expect(lines.join()).toContain('skedari quhet i prishur');
  });

  it('një panel që refuzon leximet e mëdha luan me verifikimin e zbutur, jo me ekran të zi', async () => {
    const fake = createFakeTizen({ respond: () => VIDEO });
    watchReads(fake).refuse = (_nth, size) => size > 1_000;

    expect(await boot(fake).stage('rev-1')).toMatchObject({
      kind: 'prepared',
      levels: { SHA256: 0, SIZE_AND_MAGIC: 1 },
    });
    expect(lines.join()).toContain('verifikohen vetëm madhësia dhe bajtat e parë');
  });
});
