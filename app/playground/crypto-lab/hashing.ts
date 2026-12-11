// Hash experiments: avalanche, truncated-hash collisions and preimages, password storage.
// EDUCATION ONLY. For real passwords use a vetted library with Argon2id, scrypt, bcrypt or PBKDF2 with many iterations.

import { bitsDiffer, fromHex, hex, tryHex, utf8 } from "./bytes";
import { sha256, hmacSha256 } from "./sha256";
import { concat } from "./bytes";

/** The first `bits` bits of SHA-256(msg) as a number (bits <= 32). */
export function truncHash(msg: Uint8Array, bits: number): number {
    const h = sha256(msg);
    const v = ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0;
    return bits >= 32 ? v : v >>> (32 - bits);
}

export const flipBit = (msg: Uint8Array, bit: number): Uint8Array => {
    const out = Uint8Array.from(msg);
    out[bit >> 3] ^= 0x80 >> (bit & 7);
    return out;
};

/** How many of the 256 output bits change when one input bit is flipped. */
export const avalancheBits = (msg: Uint8Array, bit: number): number => bitsDiffer(sha256(msg), sha256(flipBit(msg, bit)));

export function avalancheStats(msg: Uint8Array) {
    const counts: number[] = [];
    for (let i = 0; i < msg.length * 8; i++) counts.push(avalancheBits(msg, i));
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
    return { counts, mean, min: Math.min(...counts), max: Math.max(...counts) };
}

/** Birthday search: hash m0, m1, m2... until two different messages share the same truncated hash. */
export function findCollision(bits: number, prefix = "msg-"): { a: string; b: string; tries: number } {
    const seen = new Map<number, string>();
    for (let i = 0; ; i++) {
        const m = `${prefix}${i}`;
        const h = truncHash(utf8(m), bits);
        const other = seen.get(h);
        if (other !== undefined) return { a: other, b: m, tries: i + 1 };
        seen.set(h, m);
    }
}

/** Preimage search: find a message that hashes to the target. Takes about 2^bits tries. */
export function findPreimage(bits: number, target: number, prefix = "pre-"): { msg: string; tries: number } {
    for (let i = 0; ; i++) {
        const m = `${prefix}${i}`;
        if (truncHash(utf8(m), bits) === target) return { msg: m, tries: i + 1 };
    }
}

export const hasZeroPrefix = (msg: string, hexZeros: number): boolean => hex(sha256(utf8(msg))).startsWith("0".repeat(hexZeros));

/** A tiny "proof of work": find a nonce so that the hash starts with `hexZeros` zero hex digits. */
export function mine(base: string, hexZeros: number): { text: string; tries: number } {
    for (let n = 0; ; n++) {
        const text = `${base}#${n}`;
        if (hasZeroPrefix(text, hexZeros)) return { text, tries: n + 1 };
    }
}

// ---------- password storage records: pbkdf2$<iterations>$<salt hex> ----------

export type StoredRecord = { iterations: number; salt: Uint8Array };
export function parseRecord(s: string): StoredRecord | null {
    const m = /^pbkdf2\$(\d{1,9})\$([0-9a-fA-F]+)$/.exec(s.trim());
    if (!m) return null;
    const salt = tryHex(m[2]);
    return salt ? { iterations: Number(m[1]), salt } : null;
}
export const MIN_ITERATIONS = 600_000; // OWASP Password Storage Cheat Sheet (2023) for PBKDF2-HMAC-SHA256
export const MIN_SALT_BYTES = 16;

// ---------- the toy signing app for the length extension mission ----------

export const APP_SECRET = fromHex("5f3c9a71b2d84e06c1aa97f0"); // 12 bytes, known length, unknown value to the player
export const APP_MESSAGE = "user=guest&coins=1";

/** Broken: MAC = SHA-256(secret || message). */
export const badMac = (secret: Uint8Array, msg: Uint8Array): Uint8Array => sha256(concat(secret, msg));
export const goodMac = (secret: Uint8Array, msg: Uint8Array): Uint8Array => hmacSha256(secret, msg);
export const suffixMac = (secret: Uint8Array, msg: Uint8Array): Uint8Array => sha256(concat(msg, secret));

export const MAC_SCHEMES = {
    "key||msg": { label: "SHA-256(key || message)", mac: badMac },
    "msg||key": { label: "SHA-256(message || key)", mac: suffixMac },
    hmac: { label: "HMAC-SHA256(key, message)", mac: goodMac },
} as const;
export type MacScheme = keyof typeof MAC_SCHEMES;
