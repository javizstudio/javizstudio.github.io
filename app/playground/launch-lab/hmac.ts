// SHA-256 and HMAC-SHA256 in plain TypeScript, so the simulator can sign and check webhooks
// synchronously in the browser. The tests compare every result with node:crypto.

const primes = (n: number) => {
    const out: number[] = [];
    for (let c = 2; out.length < n; c++) if (out.every((p) => c % p !== 0)) out.push(c);
    return out;
};
const frac32 = (x: number) => Math.floor((x - Math.floor(x)) * 2 ** 32) >>> 0;
const K = primes(64).map((p) => frac32(Math.cbrt(p)));
const H0 = primes(8).map((p) => frac32(Math.sqrt(p)));
const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);

export function sha256(data: Uint8Array): Uint8Array {
    const bitLen = data.length * 8;
    const padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
    padded.set(data);
    padded[data.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(padded.length - 8, Math.floor(bitLen / 2 ** 32));
    view.setUint32(padded.length - 4, bitLen >>> 0);
    const h = [...H0];
    const w = new Array<number>(64);
    for (let off = 0; off < padded.length; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let [a, b, c, d, e, f, g, hh] = h;
        for (let i = 0; i < 64; i++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + maj) >>> 0;
            hh = g;
            g = f;
            f = e;
            e = (d + t1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (t1 + t2) >>> 0;
        }
        h[0] = (h[0] + a) >>> 0;
        h[1] = (h[1] + b) >>> 0;
        h[2] = (h[2] + c) >>> 0;
        h[3] = (h[3] + d) >>> 0;
        h[4] = (h[4] + e) >>> 0;
        h[5] = (h[5] + f) >>> 0;
        h[6] = (h[6] + g) >>> 0;
        h[7] = (h[7] + hh) >>> 0;
    }
    const out = new Uint8Array(32);
    const ov = new DataView(out.buffer);
    h.forEach((v, i) => ov.setUint32(i * 4, v));
    return out;
}

export function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
    const block = 64;
    let k = key.length > block ? sha256(key) : key;
    if (k.length < block) {
        const padded = new Uint8Array(block);
        padded.set(k);
        k = padded;
    }
    const inner = new Uint8Array(block + message.length);
    const outer = new Uint8Array(block + 32);
    for (let i = 0; i < block; i++) {
        inner[i] = k[i] ^ 0x36;
        outer[i] = k[i] ^ 0x5c;
    }
    inner.set(message, block);
    outer.set(sha256(inner), block);
    return sha256(outer);
}

export const toHex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

/** What Lemon Squeezy sends in the X-Signature header: HMAC-SHA256 of the raw body, as lowercase hex. */
export const hmacHex = (secret: string, body: string) => toHex(hmacSha256(utf8(secret), utf8(body)));

export function toBase64(bytes: Uint8Array): string {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
        out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + (i + 1 < bytes.length ? chars[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? chars[n & 63] : "=");
    }
    return out;
}

/** Same idea as crypto.timingSafeEqual: look at every byte, no early exit. Different lengths never match. */
export function constantTimeEqual(a: string, b: string): boolean {
    const x = utf8(a);
    const y = utf8(b);
    if (x.length !== y.length) return false;
    let diff = 0;
    for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
    return diff === 0;
}
