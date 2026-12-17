/**
 * Porta e motorit e LG-së, e lexuar nga dosja fqinje — **jo e kopjuar** (ADR-018).
 *
 * `floor-checks.mjs` i LG-së është i pin-uar nga `core.lock`, si bërthama. Ai importon `acorn` nga
 * `node_modules` i **LG-së**, ndaj LG-ja duhet të jetë e instaluar (`npm ci` atje); mesazhi më poshtë
 * e thotë kur nuk është, në vend të një `ERR_MODULE_NOT_FOUND` pa kontekst.
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LG_DIR = resolve(process.env.LG_DIR ?? '../Digital-Signage-LG');

export async function loadLgFloor() {
  const file = join(LG_DIR, 'tools', 'floor-checks.mjs');
  if (!existsSync(file)) {
    throw new Error(`${file} nuk ekziston — Digital-Signage-LG duhet të jetë dosje fqinje (ose LG_DIR=…)`);
  }
  try {
    return await import(pathToFileURL(file).href);
  } catch (error) {
    throw new Error(
      `porta e LG-së nuk u ngarkua (${error.message}). Ekzekuto \`npm ci\` te ${LG_DIR}: ` +
        'floor-checks.mjs lexon `acorn` nga node_modules i LG-së.',
    );
  }
}
