// AES-128 for one block at a time, plus ECB, CBC, CTR and GCM built on top of it.
// Checked against: FIPS 197 https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.197-upd1.pdf (Appendix B and C.1)
// and NIST SP 800-38D (GCM) https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-38d.pdf
// EDUCATION ONLY: not constant-time. In real software use Web Crypto or a vetted library.

import { concat, equalBytes, xor } from "./bytes";

const B_0 = BigInt("0");
const B_1 = BigInt("1");
const B_8 = BigInt("8");
const B_120 = BigInt("120");
const B_127 = BigInt("127");
const B_255 = BigInt("255");
const B_0xe1 = BigInt("0xe1");

const SBOX = new Uint8Array(256);
const INV = new Uint8Array(256);
const mul2 = (x: number) => ((x << 1) ^ (x & 0x80 ? 0x11b : 0)) & 255;
function gmul(a: number, b: number) {
    let r = 0;
    for (; b; b >>= 1) {
        if (b & 1) r ^= a;
        a = mul2(a);
    }
    return r;
}
{
    // S-box from its definition: multiplicative inverse in GF(2^8), then an affine map.
    let p = 1;
    let q = 1;
    do {
        p = p ^ mul2(p); // p * 3
        q ^= q << 1;
        q ^= q << 2;
        q ^= q << 4;
        q &= 255;
        if (q & 0x80) q ^= 0x09;
        const rot = (v: number, n: number) => ((v << n) | (v >> (8 - n))) & 255;
        const x = q ^ rot(q, 1) ^ rot(q, 2) ^ rot(q, 3) ^ rot(q, 4);
        SBOX[p] = (x ^ 0x63) & 255;
    } while (p !== 1);
    SBOX[0] = 0x63;
    for (let i = 0; i < 256; i++) INV[SBOX[i]] = i;
}
export { SBOX };

/** The 11 round keys (16 bytes each). */
export function expandKey(key: Uint8Array): Uint8Array[] {
    if (key.length !== 16) throw new Error("AES-128 needs a 16-byte key");
    const w = new Uint8Array(176);
    w.set(key);
    let rcon = 1;
    for (let i = 16; i < 176; i += 4) {
        let t = [w[i - 4], w[i - 3], w[i - 2], w[i - 1]];
        if (i % 16 === 0) {
            t = [SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
            rcon = mul2(rcon);
        }
        for (let j = 0; j < 4; j++) w[i + j] = w[i - 16 + j] ^ t[j];
    }
    return Array.from({ length: 11 }, (_, r) => w.slice(r * 16, r * 16 + 16));
}

const subBytes = (s: Uint8Array) => s.map((x) => SBOX[x]);
const shiftRows = (s: Uint8Array) => Uint8Array.from({ length: 16 }, (_, i) => s[((i % 4) + 4 * (Math.floor(i / 4) + (i % 4))) % 16]);
function mixColumns(s: Uint8Array) {
    const o = new Uint8Array(16);
    for (let c = 0; c < 4; c++) {
        const [a, b, d, e] = [s[c * 4], s[c * 4 + 1], s[c * 4 + 2], s[c * 4 + 3]];
        o[c * 4] = mul2(a) ^ (mul2(b) ^ b) ^ d ^ e;
        o[c * 4 + 1] = a ^ mul2(b) ^ (mul2(d) ^ d) ^ e;
        o[c * 4 + 2] = a ^ b ^ mul2(d) ^ (mul2(e) ^ e);
        o[c * 4 + 3] = mul2(a) ^ a ^ b ^ d ^ mul2(e);
    }
    return o;
}

/** State after each step of encrypting one block: [start, round1, ... round10]. For the viewer. */
export function encryptTrace(key: Uint8Array, block: Uint8Array): Uint8Array[] {
    const rk = expandKey(key);
    let s = xor(block, rk[0]);
    const states = [s];
    for (let r = 1; r <= 10; r++) {
        s = shiftRows(subBytes(s));
        if (r < 10) s = mixColumns(s);
        s = xor(s, rk[r]);
        states.push(s);
    }
    return states;
}

export function encryptBlock(key: Uint8Array, block: Uint8Array): Uint8Array {
    const t = encryptTrace(key, block);
    return t[10];
}

const invShift = (s: Uint8Array) => {
    const o = new Uint8Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[((c + r) % 4) * 4 + r] = s[c * 4 + r];
    return o;
};
function invMix(s: Uint8Array) {
    const o = new Uint8Array(16);
    for (let c = 0; c < 4; c++) {
        const [a, b, d, e] = [s[c * 4], s[c * 4 + 1], s[c * 4 + 2], s[c * 4 + 3]];
        o[c * 4] = gmul(a, 14) ^ gmul(b, 11) ^ gmul(d, 13) ^ gmul(e, 9);
        o[c * 4 + 1] = gmul(a, 9) ^ gmul(b, 14) ^ gmul(d, 11) ^ gmul(e, 13);
        o[c * 4 + 2] = gmul(a, 13) ^ gmul(b, 9) ^ gmul(d, 14) ^ gmul(e, 11);
        o[c * 4 + 3] = gmul(a, 11) ^ gmul(b, 13) ^ gmul(d, 9) ^ gmul(e, 14);
    }
    return o;
}
export function decryptBlock(key: Uint8Array, block: Uint8Array): Uint8Array {
    const rk = expandKey(key);
    let s = xor(block, rk[10]);
    for (let r = 9; r >= 0; r--) {
        s = invShift(s).map((x) => INV[x]);
        s = xor(s, rk[r]);
        if (r > 0) s = invMix(s);
    }
    return s;
}

export const pkcs7 = (m: Uint8Array): Uint8Array => concat(m, new Uint8Array(16 - (m.length % 16)).fill(16 - (m.length % 16)));

/** ECB: every block on its own. Equal plaintext blocks give equal ciphertext blocks. Never use it. */
export function ecbEncrypt(key: Uint8Array, data: Uint8Array): Uint8Array {
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i += 16) out.set(encryptBlock(key, data.subarray(i, i + 16)), i);
    return out;
}

export function cbcEncrypt(key: Uint8Array, iv: Uint8Array, data: Uint8Array): Uint8Array {
    const out = new Uint8Array(data.length);
    let prev = iv;
    for (let i = 0; i < data.length; i += 16) {
        prev = encryptBlock(key, xor(data.subarray(i, i + 16), prev));
        out.set(prev, i);
    }
    return out;
}

/** CTR with a 16-byte counter block whose last 4 bytes count up (the GCM style, inc32). */
export function ctrXor(key: Uint8Array, counter0: Uint8Array, data: Uint8Array): Uint8Array {
    const out = new Uint8Array(data.length);
    const ctr = Uint8Array.from(counter0);
    for (let i = 0; i < data.length; i += 16) {
        const ks = encryptBlock(key, ctr);
        const n = Math.min(16, data.length - i);
        for (let j = 0; j < n; j++) out[i + j] = data[i + j] ^ ks[j];
        for (let j = 15; j >= 12; j--) if (++ctr[j] !== 256) break; else ctr[j] = 0;
    }
    return out;
}

/** A stream cipher made from AES-CTR with a 12-byte nonce. No tag: anyone can flip bits. */
export const ctrEncrypt = (key: Uint8Array, nonce12: Uint8Array, data: Uint8Array): Uint8Array => ctrXor(key, concat(nonce12, new Uint8Array([0, 0, 0, 1])), data);

const R = B_0xe1 << B_120;
const toBig = (b: Uint8Array) => b.reduce((n, x) => (n << B_8) | BigInt(x), B_0);
function gfMul(x: bigint, y: bigint): bigint {
    let z = B_0;
    let v = y;
    for (let i = B_127; i >= B_0; i--) {
        if ((x >> i) & B_1) z ^= v;
        v = v & B_1 ? (v >> B_1) ^ R : v >> B_1;
    }
    return z;
}
function ghash(h: bigint, aad: Uint8Array, ct: Uint8Array): Uint8Array {
    const pad = (b: Uint8Array) => concat(b, new Uint8Array((16 - (b.length % 16)) % 16));
    const lens = new Uint8Array(16);
    const dv = new DataView(lens.buffer);
    dv.setBigUint64(0, BigInt(aad.length) * B_8);
    dv.setBigUint64(8, BigInt(ct.length) * B_8);
    const data = concat(pad(aad), pad(ct), lens);
    let y = B_0;
    for (let i = 0; i < data.length; i += 16) y = gfMul(y ^ toBig(data.subarray(i, i + 16)), h);
    return Uint8Array.from({ length: 16 }, (_, i) => Number((y >> BigInt(120 - 8 * i)) & B_255));
}

/** AES-128-GCM with a 12-byte nonce. Returns ciphertext and a 16-byte tag. */
export function gcmEncrypt(key: Uint8Array, nonce12: Uint8Array, plain: Uint8Array, aad: Uint8Array = new Uint8Array(0)) {
    const j0 = concat(nonce12, new Uint8Array([0, 0, 0, 1]));
    const inc = concat(nonce12, new Uint8Array([0, 0, 0, 2]));
    const ciphertext = ctrXor(key, inc, plain);
    const h = toBig(encryptBlock(key, new Uint8Array(16)));
    const tag = xor(encryptBlock(key, j0), ghash(h, aad, ciphertext));
    return { ciphertext, tag };
}

/** Returns the plaintext, or null when the tag does not match. */
export function gcmDecrypt(key: Uint8Array, nonce12: Uint8Array, ciphertext: Uint8Array, tag: Uint8Array, aad: Uint8Array = new Uint8Array(0)): Uint8Array | null {
    const again = gcmEncryptTagOnly(key, nonce12, ciphertext, aad);
    if (!equalBytes(again, tag)) return null;
    return ctrXor(key, concat(nonce12, new Uint8Array([0, 0, 0, 2])), ciphertext);
}

function gcmEncryptTagOnly(key: Uint8Array, nonce12: Uint8Array, ciphertext: Uint8Array, aad: Uint8Array) {
    const h = toBig(encryptBlock(key, new Uint8Array(16)));
    return xor(encryptBlock(key, concat(nonce12, new Uint8Array([0, 0, 0, 1]))), ghash(h, aad, ciphertext));
}
