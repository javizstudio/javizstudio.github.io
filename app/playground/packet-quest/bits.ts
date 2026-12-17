// Bits on a cable: text to bits, parity, a simple sum checksum, CRC-32 (the Ethernet FCS), and a noisy cable.

export const toBits = (byte: number) => byte.toString(2).padStart(8, "0");

export const textToBits = (s: string): string => [...s].map((c) => toBits(c.charCodeAt(0) & 255)).join("");

export function bitsToText(bits: string): string {
    let out = "";
    for (let i = 0; i + 8 <= bits.length; i += 8) out += String.fromCharCode(parseInt(bits.slice(i, i + 8), 2));
    return out;
}

/** Even parity: the parity bit makes the number of 1s even. */
export function parityBit(bits: string): "0" | "1" {
    let ones = 0;
    for (const b of bits) if (b === "1") ones++;
    return ones % 2 === 0 ? "0" : "1";
}

/** A word with its parity bit on the end passes the even-parity check when its number of 1s is even. */
export const parityOk = (wordWithParity: string) => parityBit(wordWithParity) === "0";

/** The simplest checksum: add the bytes and keep the low 8 bits. */
export const sumChecksum = (bytes: readonly number[]) => bytes.reduce((a, b) => (a + b) & 255, 0);

let table: number[] | null = null;
/** CRC-32 as used by the Ethernet frame check sequence (polynomial 0xEDB88320, reflected). */
export function crc32(bytes: readonly number[]): number {
    if (!table) {
        table = [];
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            table.push(c >>> 0);
        }
    }
    let crc = 0xffffffff;
    for (const b of bytes) crc = table[(crc ^ b) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

export const textBytes = (s: string) => [...s].map((c) => c.charCodeAt(0) & 255);

/** Small deterministic random numbers (mulberry32), so noise is the same for the same seed. */
export function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Send bits over a noisy cable: each bit flips with probability `noise` (0 to 1). Returns the received bits and the flipped positions. */
export function noisyCable(bits: string, noise: number, seed: number): { received: string; flipped: number[] } {
    const r = rng(seed);
    const flipped: number[] = [];
    let received = "";
    for (let i = 0; i < bits.length; i++) {
        if (r() < noise) {
            flipped.push(i);
            received += bits[i] === "1" ? "0" : "1";
        } else received += bits[i];
    }
    return { received, flipped };
}

export function bitsToBytes(bits: string): number[] {
    const out: number[] = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
    return out;
}

export const hex32 = (n: number) => n.toString(16).padStart(8, "0");
