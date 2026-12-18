/**
 * SHA-256 me copa, për skedarët e medias — SAM-017.
 *
 * Bërthama ka `sha256HexOfBytes`, por ai e kopjon hyrjen te një varg numrash: i mirë për një tekst a një
 * poster, i pamundur për një video 200 MB. `crypto.subtle.digest` kërkon gjithashtu të gjithë skedarin në
 * kujtesë, dhe nuk premtohet nga `file://`. Këtu gjendja zë pak më shumë se një bllok 64 bajt, sado i
 * gjatë të jetë skedari.
 *
 * Zbatimi ndjek FIPS 180-4; `tests/sha256.test.ts` e krahason me `node:crypto` te kufijtë e bllokut.
 */
const BLOCK = 64;

const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Blloku i fundit, ose dy: bajtat e mbetur, `0x80`, zero, dhe gjatësia në bit si 64 bit big-endian.
 * Nga 512 MB e lart, 32 bitët e sipërm të gjatësisë nuk janë më zero.
 */
export function finalBlocks(rest: Uint8Array, totalBytes: number): Uint8Array {
  const tail = new Uint8Array(rest.length < BLOCK - 8 ? BLOCK : 2 * BLOCK);
  tail.set(rest);
  tail[rest.length] = 0x80;
  const view = new DataView(tail.buffer);
  view.setUint32(tail.length - 8, Math.floor(totalBytes / 0x20000000));
  view.setUint32(tail.length - 4, (totalBytes % 0x20000000) * 8);
  return tail;
}

export class Sha256 {
  private readonly state = new Int32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  private readonly schedule = new Int32Array(64);
  /** Bajtat që nuk e mbushën ende një bllok, nga copa e kaluar. */
  private readonly partial = new Uint8Array(BLOCK);
  private partialBytes = 0;
  private totalBytes = 0;

  update(bytes: Uint8Array): void {
    this.totalBytes += bytes.length;
    let offset = 0;
    if (this.partialBytes > 0) {
      offset = Math.min(BLOCK - this.partialBytes, bytes.length);
      this.partial.set(bytes.subarray(0, offset), this.partialBytes);
      this.partialBytes += offset;
      if (this.partialBytes < BLOCK) return;
      this.compress(this.partial, 0);
    }
    for (; offset + BLOCK <= bytes.length; offset += BLOCK) this.compress(bytes, offset);
    this.partial.set(bytes.subarray(offset));
    this.partialBytes = bytes.length - offset;
  }

  /** Mbyll llogaritjen dhe kthen 64 shifra hex. Thirret një herë. */
  finish(): string {
    const tail = finalBlocks(this.partial.subarray(0, this.partialBytes), this.totalBytes);
    for (let offset = 0; offset < tail.length; offset += BLOCK) this.compress(tail, offset);

    let hex = '';
    // `padStart` hyri në Chrome 57; dyshemeja është 53.
    for (const word of this.state) hex += `0000000${(word >>> 0).toString(16)}`.slice(-8);
    return hex;
  }

  private compress(bytes: Uint8Array, offset: number): void {
    const w = this.schedule;
    for (let i = 0; i < 16; i += 1) {
      const at = offset + i * 4;
      w[i] = (bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!;
    }
    for (let i = 16; i < 64; i += 1) {
      const x = w[i - 15]!;
      const y = w[i - 2]!;
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = w[i - 16]! + s0 + w[i - 7]! + s1;
    }

    const state = this.state;
    let a = state[0]!;
    let b = state[1]!;
    let c = state[2]!;
    let d = state[3]!;
    let e = state[4]!;
    let f = state[5]!;
    let g = state[6]!;
    let h = state[7]!;
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    // Vargu 32-bitësh e bën vetë mbledhjen modulo 2^32.
    state[0] = state[0]! + a;
    state[1] = state[1]! + b;
    state[2] = state[2]! + c;
    state[3] = state[3]! + d;
    state[4] = state[4]! + e;
    state[5] = state[5]! + f;
    state[6] = state[6]! + g;
    state[7] = state[7]! + h;
  }
}
