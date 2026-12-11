// SHA-256 written out step by step, so the labs can show the message schedule and every round.
// Checked against: FIPS 180-4 (SHA-2), https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.180-4.pdf
// and the NIST example values at https://csrc.nist.gov/projects/cryptographic-standards-and-guidelines/example-values
// EDUCATION ONLY. In real software use a vetted library (Web Crypto, libsodium, OpenSSL).

import { concat, utf8 } from "./bytes";

const B_8 = BigInt("8");
const B_0xff = BigInt("0xff");

export const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export const IV: readonly number[] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

const rotr = (x: number, n: number) => ((x >>> n) | (x << (32 - n))) >>> 0;
export const bigSigma0 = (x: number) => (rotr(x, 2) ^ rotr(x, 13) ^ rotr(x, 22)) >>> 0;
export const bigSigma1 = (x: number) => (rotr(x, 6) ^ rotr(x, 11) ^ rotr(x, 25)) >>> 0;
export const smallSigma0 = (x: number) => (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) >>> 0;
export const smallSigma1 = (x: number) => (rotr(x, 17) ^ rotr(x, 19) ^ (x >>> 10)) >>> 0;
export const ch = (e: number, f: number, g: number) => ((e & f) ^ (~e & g)) >>> 0;
export const maj = (a: number, b: number, c: number) => ((a & b) ^ (a & c) ^ (b & c)) >>> 0;

/** The padding that SHA-256 (and so every Merkle-Damgard hash) adds after a message of `len` bytes. */
export function padding(len: number): Uint8Array {
    const zeros = (55 - len) & 63; // so that len + 1 + zeros + 8 is a multiple of 64
    const out = new Uint8Array(1 + zeros + 8);
    out[0] = 0x80;
    const bits = BigInt(len) * B_8;
    for (let i = 0; i < 8; i++) out[out.length - 1 - i] = Number((bits >> BigInt(8 * i)) & B_0xff);
    return out;
}

/** The message schedule W[0..63] for one 64-byte block. */
export function schedule(block: Uint8Array): number[] {
    const w: number[] = [];
    for (let t = 0; t < 16; t++) w.push(((block[t * 4] << 24) | (block[t * 4 + 1] << 16) | (block[t * 4 + 2] << 8) | block[t * 4 + 3]) >>> 0);
    for (let t = 16; t < 64; t++) w.push((smallSigma1(w[t - 2]) + w[t - 7] + smallSigma0(w[t - 15]) + w[t - 16]) >>> 0);
    return w;
}

export type RoundInfo = { t: number; w: number; k: number; t1: number; t2: number; state: number[] };

/** One compression: returns the new chaining state, and every round if you ask for it. */
export function compress(state: readonly number[], block: Uint8Array, rounds?: RoundInfo[]): number[] {
    const w = schedule(block);
    let [a, b, c, d, e, f, g, h] = state;
    for (let t = 0; t < 64; t++) {
        const t1 = (h + bigSigma1(e) + ch(e, f, g) + K[t] + w[t]) >>> 0;
        const t2 = (bigSigma0(a) + maj(a, b, c)) >>> 0;
        h = g;
        g = f;
        f = e;
        e = (d + t1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) >>> 0;
        rounds?.push({ t, w: w[t], k: K[t], t1, t2, state: [a, b, c, d, e, f, g, h] });
    }
    return state.map((s, i) => (s + [a, b, c, d, e, f, g, h][i]) >>> 0);
}

export const stateToBytes = (s: readonly number[]): Uint8Array => {
    const out = new Uint8Array(32);
    s.forEach((v, i) => {
        out[i * 4] = v >>> 24;
        out[i * 4 + 1] = (v >>> 16) & 255;
        out[i * 4 + 2] = (v >>> 8) & 255;
        out[i * 4 + 3] = v & 255;
    });
    return out;
};

export function bytesToState(b: Uint8Array): number[] {
    const s: number[] = [];
    for (let i = 0; i < 8; i++) s.push(((b[i * 4] << 24) | (b[i * 4 + 1] << 16) | (b[i * 4 + 2] << 8) | b[i * 4 + 3]) >>> 0);
    return s;
}

/** Hash a message that starts after `prefixBlocks` blocks were already absorbed into `start`. */
export function sha256From(start: readonly number[], msg: Uint8Array, alreadyHashedBytes: number): Uint8Array {
    const data = concat(msg, padding(alreadyHashedBytes + msg.length));
    let s = [...start];
    for (let i = 0; i < data.length; i += 64) s = compress(s, data.subarray(i, i + 64));
    return stateToBytes(s);
}

export const sha256 = (msg: Uint8Array): Uint8Array => sha256From(IV, msg, 0);
export const sha256Text = (s: string): Uint8Array => sha256(utf8(s));

/** All blocks and rounds for a short message, for the round viewer. */
export function traceSha256(msg: Uint8Array) {
    const data = concat(msg, padding(msg.length));
    const blocks: { block: Uint8Array; w: number[]; rounds: RoundInfo[]; before: number[]; after: number[] }[] = [];
    let s = [...IV];
    for (let i = 0; i < data.length; i += 64) {
        const block = data.subarray(i, i + 64);
        const rounds: RoundInfo[] = [];
        const after = compress(s, block, rounds);
        blocks.push({ block, w: schedule(block), rounds, before: s, after });
        s = after;
    }
    return { padded: data, blocks, digest: stateToBytes(s) };
}

export function hmacSha256(key: Uint8Array, msg: Uint8Array): Uint8Array {
    let k = key.length > 64 ? sha256(key) : key;
    k = concat(k, new Uint8Array(64 - k.length));
    const ipad = k.map((x) => x ^ 0x36);
    const opad = k.map((x) => x ^ 0x5c);
    return sha256(concat(opad, sha256(concat(ipad, msg))));
}

/** PBKDF2-HMAC-SHA256 in plain TS (slow, for tests and tiny demos). The lab uses Web Crypto for the real timing. */
export function pbkdf2Sha256(password: Uint8Array, salt: Uint8Array, iterations: number, length: number): Uint8Array {
    const blocks: Uint8Array[] = [];
    for (let i = 1; blocks.length * 32 < length; i++) {
        let u = hmacSha256(password, concat(salt, new Uint8Array([i >>> 24, (i >>> 16) & 255, (i >>> 8) & 255, i & 255])));
        const t = Uint8Array.from(u);
        for (let j = 1; j < iterations; j++) {
            u = hmacSha256(password, u);
            for (let x = 0; x < 32; x++) t[x] ^= u[x];
        }
        blocks.push(t);
    }
    return concat(...blocks).slice(0, length);
}

/**
 * Length extension: given H = sha256(secret || msg), the length of secret || msg, and nothing else,
 * compute sha256(secret || msg || padding || extra) without knowing the secret.
 */
export function lengthExtend(mac: Uint8Array, knownLen: number, extra: Uint8Array) {
    const glue = padding(knownLen);
    const hashedSoFar = knownLen + glue.length;
    return { glue, forgedMac: sha256From(bytesToState(mac), extra, hashedSoFar), appended: concat(glue, extra) };
}
