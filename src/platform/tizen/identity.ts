import { randomUuid } from '@lg/core/crypto/uuid.js';
import type { DeviceIdentity, PlatformSecrets, PlatformStorage } from '@lg/platform/types.js';
import type { TizenApi, WebapisApi } from './tizen-api.js';

/**
 * Identiteti dhe sekretet në Tizen (SAM-005, ADR-018 vendimet 6 dhe 7).
 *
 * Çdo vlerë mbahet në **dy kopje**: një skedar nën `wgt-private` (kryesorja) dhe `localStorage`
 * (pasqyra). Pasqyra është rruga e LG TV-së, e provuar atje. Skedari është rruga që ADR-018 kërkon.
 * Asnjëra nuk është e provuar ende në një TV Samsung (SAM-002), ndaj njëra mbulon tjetrën.
 *
 * Kredencialet ruhen **të hapura**, si te LG-ja (amendimi i ADR-005 te ADR-017). Kontrolli është
 * revokimi, jo një fshehje me çelës që rri pranë tekstit. A e jep Tizen-i Key Manager-in te një app
 * web në TV është `UNRESOLVED`.
 */

/** Pjesa e `localStorage` që përdorim; injektohet te testet. */
export interface PersistentKeys {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEY = /^[A-Za-z0-9._-]+$/;

function assertKey(key: string): void {
  if (!KEY.test(key) || key === '.' || key === '..') {
    throw new Error(`Çelës i papranueshëm: «${key}». Lejohen vetëm [A-Za-z0-9._-].`);
  }
}

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Një vlerë në dy kopje. Rregullat kanë një qëllim: **një vlerë e vjetër nuk fiton kurrë leximin.**
 *
 * - `read`: skedari, kur ekziston. Përndryshe pasqyra, dhe skedari rimbushet prej saj. Kur skedari nuk lexohet
 *   dhe as pasqyra nuk e ka, refuzon: «nuk dihet» nuk është «nuk ka». Pa shenjën, një TV i çiftuar do regjistrohej
 *   si i ri dhe do e humbte çiftimin (LG-056).
 * - `write`: skedari, pastaj pasqyra. Nëse skedari nuk shkruhet, kopja e tij e vjetër fshihet para
 *   se pasqyra të marrë vlerën e re. Nëse as fshirja nuk bëhet, `write` refuzon.
 * - `clear`: të dyja. Refuzon nëse njëra mbetet, sepse leximi i radhës do ta ringjallte.
 */
export class MirroredValues {
  constructor(
    private readonly storage: PlatformStorage | null,
    private readonly mirror: PersistentKeys | undefined,
    private readonly directory: string,
    private readonly mirrorPrefix: string,
  ) {}

  private file(key: string): string {
    return `${this.directory}/${key}`;
  }

  private mirrorKey(key: string): string {
    return `${this.mirrorPrefix}${key}`;
  }

  private readMirror(key: string): string | null {
    try {
      return this.mirror?.getItem(this.mirrorKey(key)) ?? null;
    } catch {
      return null;
    }
  }

  async read(key: string): Promise<string | null> {
    assertKey(key);
    if (!this.storage) return this.readMirror(key);
    const path = this.file(key);
    try {
      if (await this.storage.exists(path)) return await this.storage.readText(path);
    } catch (error) {
      const mirrored = this.readMirror(key);
      if (mirrored === null) throw error;
      return mirrored;
    }
    const mirrored = this.readMirror(key);
    if (mirrored !== null) await this.storage.writeTextAtomic(path, mirrored).catch(() => undefined);
    return mirrored;
  }

  async write(key: string, value: string): Promise<void> {
    assertKey(key);
    let fileFailure: unknown = null;
    if (this.storage) {
      const path = this.file(key);
      fileFailure = await this.storage.writeTextAtomic(path, value).then(
        () => null,
        (error: unknown) => error ?? new Error('gabim pa emër'),
      );
      if (fileFailure === null) {
        this.setMirrorBestEffort(key, value);
        return;
      }
      // Skedari mbeti me vlerën e vjetër, dhe leximi e preferon atë: hiqet, ose nuk vazhdohet.
      await this.storage.remove(path).catch((error: unknown) => {
        throw new Error(
          `«${key}» nuk u shkrua (${message(fileFailure)}) dhe kopja e vjetër nuk u fshi (${message(error)})`,
        );
      });
    }
    if (!this.mirror) {
      throw new Error(
        fileFailure === null
          ? `«${key}» nuk ka ku të ruhet: as skedar, as localStorage`
          : `«${key}» nuk u shkrua (${message(fileFailure)}) dhe nuk ka localStorage`,
      );
    }
    try {
      this.mirror.setItem(this.mirrorKey(key), value);
    } catch (error) {
      throw new Error(`localStorage refuzoi «${key}» (${message(error)})`);
    }
  }

  /** Pasqyra mbetet ose me vlerën e re, ose bosh: kurrë me të vjetrën. */
  private setMirrorBestEffort(key: string, value: string): void {
    try {
      this.mirror?.setItem(this.mirrorKey(key), value);
    } catch {
      try {
        this.mirror?.removeItem(this.mirrorKey(key));
      } catch {
        /* skedari mban vlerën e re, dhe leximi e preferon atë */
      }
    }
  }

  async clear(key: string): Promise<void> {
    assertKey(key);
    const failures: string[] = [];
    if (this.storage) {
      await this.storage.remove(this.file(key)).catch((error: unknown) => {
        failures.push(`skedari: ${message(error)}`);
      });
    }
    try {
      this.mirror?.removeItem(this.mirrorKey(key));
    } catch (error) {
      failures.push(`localStorage: ${message(error)}`);
    }
    if (failures.length > 0) throw new Error(`«${key}» nuk u fshi plotësisht — ${failures.join('; ')}`);
  }
}

export function createTizenSecrets(values: MirroredValues): PlatformSecrets {
  return {
    read: (key) => values.read(key),
    write: (key, value) => values.write(key, value),
    clear: (key) => values.clear(key),
  };
}

const DEVICE_ID_KEY = 'device-id';
/** Kontrata: `^[A-Za-z0-9._:-]+$`, ≤100. */
const DEVICE_ID = /^[A-Za-z0-9._:-]{1,100}$/;
const MODEL_MAX = 120;
const PLATFORM_VERSION_MAX = 30;

const clip = (text: string, max: number): string => (text.length > max ? text.slice(0, max) : text);

/** Vlera e parë e lexueshme dhe jo bosh; çdo burim që hedh gabim kapërcehet. */
function firstText(sources: Array<() => unknown>): string | null {
  for (const source of sources) {
    try {
      const value = source();
      if ((typeof value === 'string' || typeof value === 'number') && String(value).trim() !== '') {
        return String(value).trim();
      }
    } catch {
      /* burimi tjetër */
    }
  }
  return null;
}

export interface TizenIdentitySources {
  kind: 'TIZEN_SIGNAGE' | 'TIZEN_TV';
  tizen: TizenApi | undefined;
  webapis: WebapisApi | undefined;
  values: MirroredValues;
  log(line: string): void;
}

/**
 * `deviceId` është **`samsung-<UUID v4>` i prodhuar dhe i ruajtur**, jo DUID-i.
 *
 * ADR-018 vendimi 7: DUID-i përdoret vetëm nëse SAM-002 (pyetja 7) e provon të qëndrueshëm dhe të
 * arritshëm me certifikatën tonë. Deri atëherë ai as nuk lexohet: një ID që ndryshon pas një
 * përditësimi firmware-i do ta çiftonte pajisjen sërish pa paralajmërim.
 */
export async function tizenIdentity(sources: TizenIdentitySources): Promise<DeviceIdentity> {
  const { kind, tizen, webapis, values } = sources;
  let deviceId = await values.read(DEVICE_ID_KEY);
  if (deviceId === null || !DEVICE_ID.test(deviceId)) {
    deviceId = `samsung-${randomUuid()}`;
    await values.write(DEVICE_ID_KEY, deviceId).catch((error: unknown) => {
      // Pa ruajtje, pajisja çiftohet sërish në çdo nisje. Raportohet, nuk fshihet.
      sources.log(`identiteti: deviceId nuk u ruajt (${message(error)}); nisja e radhës do çiftohet sërish`);
    });
  }

  const model = firstText([
    () => webapis?.productinfo?.getRealModel?.(),
    () => tizen?.systeminfo?.getCapability('http://tizen.org/system/model_name'),
  ]);
  const version = firstText([() => tizen?.systeminfo?.getCapability('http://tizen.org/feature/platform.version')]);

  return {
    deviceId,
    manufacturer: 'Samsung',
    brand: 'Samsung',
    model: clip(model ?? (kind === 'TIZEN_SIGNAGE' ? 'Samsung Signage' : 'Samsung TV'), MODEL_MAX),
    platformVersion: clip(version === null ? 'Tizen (i panjohur)' : `Tizen ${version}`, PLATFORM_VERSION_MAX),
  };
}

export async function forgetTizenDeviceId(values: MirroredValues): Promise<void> {
  await values.clear(DEVICE_ID_KEY);
}
