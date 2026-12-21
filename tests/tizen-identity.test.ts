import { describe, expect, it, vi } from 'vitest';
import { PlayerApi } from '@lg/core/api/player-api.js';
import { ActivationController } from '@lg/core/state/activation.js';
import type { Platform } from '@lg/platform/types.js';
import { createFakeTransport, json } from '@lg-tests/fake-transport.js';
import { createTizenPlatform } from '../src/platform/tizen/index.js';
import type { WebapisApi } from '../src/platform/tizen/tizen-api.js';
import { createFakeLocalStorage, createFakeTizen, type FakeLocalStorage, type FakeTizen } from './fake-tizen.js';

/**
 * Identiteti dhe sekretet në Tizen (SAM-005), kundrejt `tizen`-it dhe `localStorage`-it të rremë.
 *
 * Rregulli që mbrohet më me kujdes: **një vlerë e vjetër nuk fiton kurrë leximin.** Një token i
 * vjetër që ringjallet pas `clear`, ose një `deviceId` që mbijeton `forgetDeviceId`, është pikërisht
 * cikli i 409-ave që LG-ja e mati dhe e mbylli.
 */
const DEVICE_ID = /^samsung-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CONTRACT_ID = /^[A-Za-z0-9._:-]+$/;

const productInfo = (over: Record<string, () => string> = {}): WebapisApi & { getDuid: () => string } => {
  const getDuid = vi.fn(() => 'DUID-QE-NUK-DUHET-LEXUAR');
  return {
    productinfo: { getRealModel: () => 'QE55Q60T', getFirmware: () => 'T-KTM2DEUC-1234.5', getDuid, ...over },
    getDuid,
  };
};

interface Rig {
  fake: FakeTizen;
  keys: FakeLocalStorage;
  build(kind?: 'TIZEN_SIGNAGE' | 'TIZEN_TV', webapis?: WebapisApi): Platform;
}

/** Një «TV»: disku (`fake`) dhe `localStorage` (`keys`) mbijetojnë; çdo `build()` është një nisje e re. */
const rig = (): Rig => {
  const fake = createFakeTizen();
  const keys = createFakeLocalStorage();
  return {
    fake,
    keys,
    build: (kind = 'TIZEN_TV', webapis = productInfo()) =>
      createTizenPlatform(kind, { tizen: fake.api, persistentKeys: keys.api, webapis }),
  };
};

describe('sekretet Tizen — dy kopje, asnjë e vjetër', () => {
  it('shkrimi shkon te skedari nën `wgt-private` dhe te `localStorage`', async () => {
    const { fake, keys, build } = rig();
    await build().secrets.write('enrollment-token', 'dsg_abc');

    expect(new TextDecoder().decode(fake.files.get('wgt-private/secrets/enrollment-token'))).toBe('dsg_abc');
    expect(keys.values.get('absignage.secret.enrollment-token')).toBe('dsg_abc');
  });

  it('mbijeton një nisje të re të app-it', async () => {
    const { build } = rig();
    await build().secrets.write('enrollment-token', 'dsg_abc');

    expect(await build().secrets.read('enrollment-token')).toBe('dsg_abc');
  });

  it('kur skedari humbet, `localStorage` e ruan, dhe skedari rimbushet', async () => {
    const { fake, build } = rig();
    await build().secrets.write('enrollment-token', 'dsg_abc');
    fake.files.delete('wgt-private/secrets/enrollment-token');

    expect(await build().secrets.read('enrollment-token')).toBe('dsg_abc');
    expect(fake.files.has('wgt-private/secrets/enrollment-token')).toBe(true);
  });

  it('kur `localStorage` humbet, skedari e ruan', async () => {
    const { keys, build } = rig();
    await build().secrets.write('enrollment-token', 'dsg_abc');
    keys.values.clear();

    expect(await build().secrets.read('enrollment-token')).toBe('dsg_abc');
  });

  it('kur skedari nuk lexohet, pasqyra përgjigjet; pa të, leximi refuzon dhe nuk thotë «nuk ka» — SAM-022', async () => {
    const { fake, keys, build } = rig();
    await build().secrets.write('enrollment-token', 'dsg_abc');
    fake.api.filesystem.openFile = () => {
      throw { name: 'IOError', message: 'disku nuk përgjigjet' };
    };
    expect(await build().secrets.read('enrollment-token')).toBe('dsg_abc');

    keys.values.clear();
    await expect(build().secrets.read('enrollment-token')).rejects.toThrow('disku nuk përgjigjet');
  });

  it('kur skedari nuk shkruhet, kopja e vjetër e tij fshihet — vlera e re fiton leximin', async () => {
    const { fake, keys, build } = rig();
    const platform = build();
    await platform.secrets.write('enrollment-token', 'dsg_i_vjeter');
    fake.api.filesystem.moveFile = (_from, _to, _overwrite, _ok, onerror) =>
      onerror?.({ name: 'IOError', message: 'disku vetëm për lexim' });

    await platform.secrets.write('enrollment-token', 'dsg_i_ri');

    expect(fake.files.has('wgt-private/secrets/enrollment-token')).toBe(false);
    expect(keys.values.get('absignage.secret.enrollment-token')).toBe('dsg_i_ri');
    expect(await platform.secrets.read('enrollment-token')).toBe('dsg_i_ri');
  });

  it('kur as skedari nuk shkruhet, as kopja e vjetër nuk fshihet, shkrimi refuzon', async () => {
    const { fake, build } = rig();
    const platform = build();
    await platform.secrets.write('enrollment-token', 'dsg_i_vjeter');
    fake.api.filesystem.moveFile = (_from, _to, _overwrite, _ok, onerror) =>
      onerror?.({ name: 'IOError', message: 'disku vetëm për lexim' });
    fake.api.filesystem.deleteFile = (_path, _ok, onerror) => onerror?.({ name: 'IOError', message: 'jo' });

    await expect(platform.secrets.write('enrollment-token', 'dsg_i_ri')).rejects.toThrow(/kopja e vjetër nuk u fshi/);
  });

  it('`localStorage` që refuzon shkrimin nuk lë vlerën e vjetër atje', async () => {
    const { keys, build } = rig();
    const platform = build();
    await platform.secrets.write('enrollment-token', 'dsg_i_vjeter');
    keys.failWrites = true;

    await platform.secrets.write('enrollment-token', 'dsg_i_ri');

    expect(keys.values.has('absignage.secret.enrollment-token')).toBe(false);
    expect(await platform.secrets.read('enrollment-token')).toBe('dsg_i_ri');
  });

  it('`clear` fshin të dyja kopjet, dhe leximi i radhës nuk e ringjall', async () => {
    const { fake, keys, build } = rig();
    const platform = build();
    await platform.secrets.write('enrollment-token', 'dsg_abc');

    await platform.secrets.clear('enrollment-token');

    expect(fake.files.has('wgt-private/secrets/enrollment-token')).toBe(false);
    expect(keys.values.has('absignage.secret.enrollment-token')).toBe(false);
    expect(await build().secrets.read('enrollment-token')).toBeNull();
  });

  it('`clear` refuzon kur një kopje mbetet — përndryshe leximi i radhës do ta ringjallte', async () => {
    const { keys, build } = rig();
    const platform = build();
    await platform.secrets.write('enrollment-token', 'dsg_abc');
    keys.failRemoves = true;

    await expect(platform.secrets.clear('enrollment-token')).rejects.toThrow(/nuk u fshi plotësisht/);
  });

  it('asnjë mesazh gabimi nuk e përmban vlerën e kredencialit', async () => {
    const { fake, keys, build } = rig();
    const platform = build();
    fake.api.filesystem.moveFile = (_from, _to, _overwrite, _ok, onerror) =>
      onerror?.({ name: 'IOError', message: 'disku vetëm për lexim' });
    fake.api.filesystem.deleteFile = (_path, _ok, onerror) => onerror?.({ name: 'IOError', message: 'jo' });
    fake.files.set('wgt-private/secrets/enrollment-token', new Uint8Array([1]));
    keys.failWrites = true;

    const failure = await platform.secrets.write('enrollment-token', 'dsg_SEKRET_123').catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain('dsg_SEKRET_123');
  });

  it('një çelës që do dilte jashtë dosjes refuzohet', async () => {
    const { build } = rig();
    await expect(build().secrets.write('../state/activation.json', 'x')).rejects.toThrow(/Çelës i papranueshëm/);
  });
});

describe('identiteti Tizen', () => {
  it('`deviceId` është `samsung-<UUID v4>`, sipas kontratës, dhe ruhet në të dyja kopjet', async () => {
    const { fake, keys, build } = rig();
    const { deviceId } = await build().identity();

    expect(deviceId).toMatch(DEVICE_ID);
    expect(deviceId).toMatch(CONTRACT_ID);
    expect(deviceId.length).toBeLessThanOrEqual(100);
    expect(new TextDecoder().decode(fake.files.get('wgt-private/identity/device-id'))).toBe(deviceId);
    expect(keys.values.get('absignage.device-id')).toBe(deviceId);
  });

  it('i njëjti `deviceId` pas një nisjeje të re', async () => {
    const { build } = rig();
    const first = await build().identity();
    const second = await build().identity();

    expect(second.deviceId).toBe(first.deviceId);
  });

  it('DUID-i nuk lexohet fare para se SAM-002 ta provojë', async () => {
    const webapis = productInfo();
    const { build } = rig();
    await build('TIZEN_TV', webapis).identity();

    expect(webapis.getDuid).not.toHaveBeenCalled();
  });

  it('`forgetDeviceId` fshin të dyja kopjet, dhe `identity()` prodhon një id tjetër', async () => {
    const { fake, keys, build } = rig();
    const platform = build();
    const before = await platform.identity();

    await platform.forgetDeviceId?.();

    expect(fake.files.has('wgt-private/identity/device-id')).toBe(false);
    expect(keys.values.has('absignage.device-id')).toBe(false);
    expect((await build().identity()).deviceId).not.toBe(before.deviceId);
  });

  it('një id e prishur në disk zëvendësohet, nuk i dërgohet serverit', async () => {
    const { fake, keys, build } = rig();
    fake.dirs.add('wgt-private/identity');
    fake.files.set('wgt-private/identity/device-id', new TextEncoder().encode('id me hapësira!'));
    keys.values.set('absignage.device-id', 'id me hapësira!');

    expect((await build().identity()).deviceId).toMatch(DEVICE_ID);
  });

  it('modeli nga `getRealModel`, versioni nga `tizen.systeminfo`, prodhuesi Samsung', async () => {
    const { build } = rig();
    expect(await build().identity()).toMatchObject({
      manufacturer: 'Samsung',
      brand: 'Samsung',
      model: 'QE55Q60T',
      platformVersion: 'Tizen 6.5',
    });
  });

  it('kur `productinfo` refuzon (privilegj), modeli vjen nga `systeminfo`; kur s’ka asgjë, emri i produktit', async () => {
    const denied = productInfo({
      getRealModel: () => {
        throw new Error('SecurityError');
      },
    });
    const { fake, build } = rig();
    const systeminfo = fake.api.systeminfo;
    if (!systeminfo) throw new Error('i rremi duhet të ketë systeminfo');
    const original = systeminfo.getCapability.bind(systeminfo);
    systeminfo.getCapability = (key) => (key === 'http://tizen.org/system/model_name' ? 'QE55Q60T-sys' : original(key));
    expect((await build('TIZEN_TV', denied).identity()).model).toBe('QE55Q60T-sys');

    systeminfo.getCapability = () => {
      throw new Error('NotSupportedError');
    };
    const identity = await build('TIZEN_SIGNAGE', denied).identity();
    expect(identity.model).toBe('Samsung Signage');
    expect(identity.platformVersion).toBe('Tizen (i panjohur)');
  });

  it('`platformVersion` nuk kalon 30 shenja — kufiri i kontratës', async () => {
    const { fake, build } = rig();
    const systeminfo = fake.api.systeminfo;
    if (!systeminfo) throw new Error('i rremi duhet të ketë systeminfo');
    systeminfo.getCapability = () => '9.0.0.20991231-build-shumë-i-gjatë';

    expect((await build().identity()).platformVersion.length).toBeLessThanOrEqual(30);
  });

  it('pa `tizen` (shfletues), identiteti punon vetëm me `localStorage`', async () => {
    const keys = createFakeLocalStorage();
    const platform = createTizenPlatform('TIZEN_TV', { persistentKeys: keys.api, webapis: productInfo() });
    const first = await platform.identity();

    expect(first.deviceId).toMatch(DEVICE_ID);
    expect(first.platformVersion).toBe('Tizen (i panjohur)');
    expect((await createTizenPlatform('TIZEN_TV', { persistentKeys: keys.api }).identity()).deviceId).toBe(
      first.deviceId,
    );
  });
});

/**
 * Fund e krye me `ActivationController` e vërtetë të LG-së mbi adapterin Tizen. Serveri është
 * `fake-transport` i LG-së. Rindezja është një platformë e re mbi të njëjtin disk dhe `localStorage`.
 */
describe('çiftimi mbi adapterin Tizen', () => {
  const ENROLLED = { enrollmentId: 41, pairingCode: '482913', enrollmentToken: 'dsg_token_tizen', expiresIn: 600 };
  const SESSION = {
    accessToken: 'jwt.vetem.ne.kujtese',
    tokenType: 'Bearer',
    expiresIn: 86_400,
    device: { id: 41, deviceId: 'x', name: 'TV i Lobit' },
  };

  const controllerFor = (platform: Platform, transport = createFakeTransport()) => ({
    transport,
    controller: new ActivationController(
      platform,
      new PlayerApi({ baseUrl: 'http://localhost:3000/api/v1/', transport }),
      { appVersion: '0.1.0', appVersionCode: 100 },
    ),
  });

  const activate = (transport: ReturnType<typeof createFakeTransport>, deviceId: string): void => {
    transport.on('POST player/enroll', json(201, ENROLLED));
    transport.on('POST player/session', json(201, SESSION));
    transport.on(
      'GET player/enroll',
      json(200, { deviceId, activationStatus: 'ACTIVATED', name: 'TV i Lobit', suspendedBy: null }),
    );
  };

  it('serveri e sheh si `TIZEN_TV`, me modelin dhe versionin e Tizen-it', async () => {
    const { build } = rig();
    const { transport, controller } = controllerFor(build());
    transport.on('POST player/enroll', json(201, ENROLLED));
    await controller.start();

    const phase = await controller.tick();

    expect(phase.phase).toBe('PENDING');
    expect(transport.requests[0]?.body).toMatchObject({
      platform: 'TIZEN_TV',
      platformVersion: 'Tizen 6.5',
      manufacturer: 'Samsung',
      model: 'QE55Q60T',
      capabilities: { maxConcurrentVideos: 1, localMedia: false },
    });
    expect((transport.requests[0]?.body as { deviceId: string }).deviceId).toMatch(DEVICE_ID);
  });

  it('pas rindezjes mbetet e aktivizuar, pa çiftim të ri dhe pa asnjë kërkesë', async () => {
    const tv = rig();
    const first = controllerFor(tv.build());
    activate(first.transport, (await tv.build().identity()).deviceId);
    await first.controller.start();
    await first.controller.tick();
    expect((await first.controller.tick()).phase).toBe('ACTIVATED');

    const restarted = controllerFor(tv.build());
    const phase = await restarted.controller.start();

    expect(phase.phase).toBe('ACTIVATED');
    expect(restarted.transport.requests).toHaveLength(0);
  });

  it('një 409 e rinis identitetin, dhe regjistrimi i radhës dërgon një id tjetër — pa cikël', async () => {
    const { build } = rig();
    const { transport, controller } = controllerFor(build());
    transport.on('POST player/enroll', json(409, { message: 'deviceId already registered' }));
    await controller.start();
    expect((await controller.tick()).phase).toBe('REPAIRING');
    const firstId = (transport.requests[0]?.body as { deviceId: string }).deviceId;

    transport.on('POST player/enroll', json(201, ENROLLED));
    await controller.tick();
    const sent = transport.requests[transport.requests.length - 1]?.body as { deviceId: string };

    expect(sent.deviceId).toMatch(DEVICE_ID);
    expect(sent.deviceId).not.toBe(firstId);
  });

  it('asnjë token nuk del në log, dhe sesioni nuk shkruhet kurrë në disk', async () => {
    const tv = rig();
    const lines: string[] = [];
    const platform: Platform = { ...tv.build(), log: (line) => lines.push(line) };
    const { transport, controller } = controllerFor(platform);
    activate(transport, (await platform.identity()).deviceId);
    await controller.start();
    await controller.tick();
    expect((await controller.tick()).phase).toBe('ACTIVATED');

    for (const line of lines) {
      expect(line).not.toContain('dsg_token_tizen');
      expect(line).not.toContain('jwt.vetem.ne.kujtese');
    }
    for (const [path, content] of tv.fake.files) {
      expect(new TextDecoder().decode(content), path).not.toContain('jwt.vetem.ne.kujtese');
    }
    for (const value of tv.keys.values.values()) expect(value).not.toContain('jwt.vetem.ne.kujtese');
    expect(await platform.secrets.read('enrollment-token')).toBe('dsg_token_tizen');
  });
});
