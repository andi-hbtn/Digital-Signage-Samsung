import { networkInterfaces } from 'node:os';

/** Adresat IPv4 të këtij kompjuteri në rrjet: ato që i duhen TV-së, te Developer Mode dhe te matjet. */
export function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((address) => address && address.family === 'IPv4' && !address.internal)
    .map((address) => address.address);
}
