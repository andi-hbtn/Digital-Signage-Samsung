import type { TizenApi } from './tizen-api.js';

/**
 * Zona orare e pajisjes si emër IANA («Europe/Tirane»): së pari nga TV-ja, pastaj nga motori (SAM-021).
 *
 * Serveri e vërteton emrin dhe përgjigjet `400` kur nuk e njeh. Regjistrimi do dështonte në çdo provë, dhe ekrani
 * nuk do tregonte kurrë kodin e çiftimit. Ndaj dërgohet vetëm një emër që e njeh edhe motori, ose `UTC`.
 *
 * Oraret e fushatave nuk varen prej tij: secili mban zonën e vet te manifesti.
 */
export function localTimezone(tizen: TizenApi | undefined): string {
  const sources: Array<() => unknown> = [
    () => tizen?.time?.getLocalTimezone(),
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
  ];
  for (const source of sources) {
    try {
      const name = source();
      // Motorët e rinj pranojnë edhe një zhvendosje si «+01:00», që serveri mund të mos e pranojë.
      if (typeof name !== 'string' || !/^[A-Za-z]/.test(name)) continue;
      Intl.DateTimeFormat('en-US', { timeZone: name });
      return name;
    } catch {
      /* burimi tjetër */
    }
  }
  return 'UTC';
}
