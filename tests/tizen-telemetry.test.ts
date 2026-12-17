import { describe, expect, it } from 'vitest';
import { capabilitiesReport } from '@lg/core/api/capabilities-report.js';
import { PlayerApi } from '@lg/core/api/player-api.js';
import { HeartbeatRunner } from '@lg/core/net/heartbeat-runner.js';
import type { PlayedItem } from '@lg/core/playback/types.js';
import { PlaybackErrorQueue, ProofOfPlayQueue } from '@lg/core/telemetry/telemetry-queues.js';
import { ClockKeeper } from '@lg/core/time/clock-keeper.js';
import type { Platform } from '@lg/platform/types.js';
import { createFakeTransport, json, offline, type FakeTransport } from '@lg-tests/fake-transport.js';
import { createTizenPlatform, type TizenKind } from '../src/platform/tizen/index.js';
import { createFakeLocalStorage, createFakeTizen } from './fake-tizen.js';

/**
 * Telemetria mbi adapterin Tizen (SAM-009).
 *
 * Bërthama e LG-së i ka tashmë outbox-et, heartbeat-in dhe raportin e aftësive, të provuara atje mbi
 * adapterin `web`. Ajo që provohet këtu është se ato mbijetojnë **përmes ruajtjes Tizen**:
 * skedarët nën `wgt-private/outbox`, rindezja (një platformë e re mbi të njëjtin disk) dhe rikthimi
 * i rrjetit. Në TV e provon SAM-002/013; këtu provohet leximi ynë i API-së.
 */
const PLAYED_AT = Date.parse('2026-12-17T12:00:00.000Z');
const context = { manifestRevision: 'rev-1', capability: 'capability.jwt' };

const played = (playlistItemId: number): PlayedItem => ({
  playlistItemId,
  zoneIndex: 0,
  campaignId: 7,
  assetKey: `asset-${String(playlistItemId)}`,
  startedAtMs: PLAYED_AT,
  durationSeconds: 8,
});

/** Një «TV»: disku dhe `localStorage` mbijetojnë; çdo `boot()` është një nisje e re e app-it. */
const tv = (kind: TizenKind = 'TIZEN_TV') => {
  const fake = createFakeTizen();
  const keys = createFakeLocalStorage();
  return {
    fake,
    boot: (): Platform => createTizenPlatform(kind, { tizen: fake.api, persistentKeys: keys.api }),
  };
};

const apiOver = (transport: FakeTransport): PlayerApi =>
  new PlayerApi({ baseUrl: 'http://localhost:3000/api/v1/', transport });

type SentEvent = { occurrenceId: string; playlistItemId: number };

/** Serveri pranon çdo event dhe mban çdo `occurrenceId` që ka parë, për të numëruar dyfishimet. */
const acceptingServer = (transport: FakeTransport, seen: string[]): void => {
  transport.on('POST player/telemetry', () => {
    const { events } = transport.requests[transport.requests.length - 1]?.body as { events: SentEvent[] };
    seen.push(...events.map((event) => event.occurrenceId));
    return json(200, {
      results: events.map((event, index) => ({ occurrenceId: event.occurrenceId, index, disposition: 'accepted' })),
      accepted: events.length,
      duplicate: 0,
      rejected: 0,
    });
  });
};

describe('proof-of-play mbi ruajtjen Tizen', () => {
  it('rrjet i rënë → rindezje → rrjet i rikthyer: çdo event arrin një herë, në rendin e luajtjes', async () => {
    const device = tv();
    const before = new ProofOfPlayQueue(device.boot());
    await before.load();
    for (const id of [1, 2, 3]) await before.enqueue(played(id), context);

    const down = createFakeTransport();
    down.on('POST player/telemetry', offline());
    expect(await before.flush(apiOver(down), 'jwt')).toMatchObject({ retryLater: true, retained: 3 });

    // Rindezja: app-i niset sërish, radha lexohet nga `wgt-private/outbox`.
    const after = new ProofOfPlayQueue(device.boot());
    await after.load();
    expect(after.size()).toBe(3);

    const up = createFakeTransport();
    const seen: string[] = [];
    acceptingServer(up, seen);
    await after.flush(apiOver(up), 'jwt');

    const sent = (up.requests[0]?.body as { events: SentEvent[] }).events;
    expect(sent.map((event) => event.playlistItemId)).toEqual([1, 2, 3]);
    expect(new Set(seen).size).toBe(3);
    expect(after.size()).toBe(0);

    // Një rindezje tjetër nuk ridërgon asgjë: konfirmimi u shkrua në disk, jo vetëm në kujtesë.
    const again = new ProofOfPlayQueue(device.boot());
    await again.load();
    expect(again.size()).toBe(0);
  });

  it('radha jeton nën `wgt-private/outbox`, pa `.part` të mbetur', async () => {
    const device = tv();
    const queue = new ProofOfPlayQueue(device.boot());
    await queue.load();
    await queue.enqueue(played(1), context);

    expect(device.fake.files.has('wgt-private/outbox/proof-of-play.json')).toBe(true);
    expect([...device.fake.files.keys()].filter((path) => path.endsWith('.part'))).toEqual([]);
  });
});

describe('gabimet e luajtjes mbi ruajtjen Tizen', () => {
  it('mbijetojnë rindezjen dhe arrijnë me kodin e tyre', async () => {
    const device = tv();
    const before = new PlaybackErrorQueue(device.boot(), '0.1.0');
    await before.load();
    await before.enqueue(
      { category: 'STALLED', playlistItemId: 51, detail: 'currentTime i ngrirë 30 s' },
      { manifestRevision: 'rev-1', occurredAtMs: PLAYED_AT },
    );

    const after = new PlaybackErrorQueue(device.boot(), '0.1.0');
    await after.load();
    const transport = createFakeTransport();
    transport.on('POST player/playback-errors', json(201, {}));
    const result = await after.flush(apiOver(transport), 'jwt');

    expect(result.accepted).toBe(1);
    expect(transport.requests[0]?.body).toMatchObject({
      category: 'PLAYBACK_FAILED',
      errorCode: 'STALLED',
      playlistItemId: 51,
      appVersion: '0.1.0',
    });
    const again = new PlaybackErrorQueue(device.boot(), '0.1.0');
    await again.load();
    expect(again.size()).toBe(0);
  });
});

describe('heartbeat-i mbi adapterin Tizen', () => {
  const heartbeatBody = async (kind: TizenKind): Promise<Record<string, unknown>> => {
    const platform = tv(kind).boot();
    const transport = createFakeTransport();
    transport.on(
      'POST player/heartbeat',
      json(201, { status: 'ACTIVE', serverTime: '2026-12-17T12:00:00.000Z', nextHeartbeatIn: 60 }),
    );
    const runner = new HeartbeatRunner({
      api: apiOver(transport),
      clock: new ClockKeeper(platform, () => 1_000),
      sessionToken: () => 'jwt',
      appVersion: '0.1.0',
      appVersionCode: 100,
      // Si te `run-player.ts`: aftësitë vijnë nga adapteri, jo nga një konstante e LG-së.
      capabilities: capabilitiesReport(platform.capabilities),
      log: () => undefined,
      jitter: () => 1,
    });
    await runner.step();
    return transport.requests[0]?.body as Record<string, unknown>;
  };

  it('TV-ja raporton aftësitë e veta: pa media lokale, një dekoder', async () => {
    expect(await heartbeatBody('TIZEN_TV')).toMatchObject({
      appVersion: '0.1.0',
      capabilities: { maxConcurrentVideos: 1, localMedia: false },
    });
  });

  it('paneli raporton media lokale', async () => {
    expect(await heartbeatBody('TIZEN_SIGNAGE')).toMatchObject({
      capabilities: { maxConcurrentVideos: 1, localMedia: true },
    });
  });
});
