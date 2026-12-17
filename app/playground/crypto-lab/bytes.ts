// Small byte helpers shared by the Crypto Lab modules.


const B_0 = BigInt("0");
export const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function fromHex(s: string): Uint8Array {
    const t = s.replace(/[\s:]/g, "");
    if (t.length % 2 !== 0 || /[^0-9a-fA-F]/.test(t)) throw new Error("Not valid hex");
    const out = new Uint8Array(t.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(t.slice(i * 2, i * 2 + 2), 16);
    return out;
}

/** Hex that never throws: returns null for bad input. */
export function tryHex(s: string): Uint8Array | null {
    try {
        return fromHex(s);
    } catch {
        return null;
    }
}

export const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
export const text = (b: Uint8Array): string => new TextDecoder().decode(b);

export function concat(...parts: Uint8Array[]): Uint8Array {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}

export function xor(a: Uint8Array, b: Uint8Array): Uint8Array {
    const n = Math.min(a.length, b.length);
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = a[i] ^ b[i];
    return out;
}

export const equalBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export function bitsDiffer(a: Uint8Array, b: Uint8Array): number {
    let n = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
        let v = a[i] ^ b[i];
        while (v) {
            n += v & 1;
            v >>= 1;
        }
    }
    return n;
}

export const bigFromBytes = (b: Uint8Array): bigint => (b.length ? BigInt("0x" + hex(b)) : B_0);

export function bytesFromBig(n: bigint, len: number): Uint8Array {
    return fromHex(n.toString(16).padStart(len * 2, "0"));
}

/** Small seeded random generator (mulberry32). Used so labs and tests are repeatable. */
export function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
