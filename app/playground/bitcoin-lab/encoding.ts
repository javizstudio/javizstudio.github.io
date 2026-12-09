// Address encodings: Base58Check (legacy addresses) and Bech32 / Bech32m (SegWit and Taproot addresses).
// Checked against: BIP 173 https://github.com/bitcoin/bips/blob/master/bip-0173.mediawiki
//                  BIP 350 https://github.com/bitcoin/bips/blob/master/bip-0350.mediawiki
//                  Bitcoin Wiki, Base58Check encoding https://en.bitcoin.it/wiki/Base58Check_encoding

import { concat } from "../crypto-lab/bytes";
import { sha256 } from "../crypto-lab/sha256";
import { ripemd160 } from "./ripemd160";

export const sha256d = (b: Uint8Array): Uint8Array => sha256(sha256(b));
/** HASH160 = RIPEMD-160(SHA-256(x)). A public key becomes a 20-byte value. */
export const hash160 = (b: Uint8Array): Uint8Array => ripemd160(sha256(b));

// ---------- Base58Check ----------
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function base58Encode(bytes: Uint8Array): string {
    let zeros = 0;
    while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
    const digits: number[] = []; // base 58, least significant first
    for (let i = zeros; i < bytes.length; i++) {
        let carry = bytes[i];
        for (let j = 0; j < digits.length; j++) {
            carry += digits[j] * 256;
            digits[j] = carry % 58;
            carry = Math.floor(carry / 58);
        }
        while (carry > 0) {
            digits.push(carry % 58);
            carry = Math.floor(carry / 58);
        }
    }
    return "1".repeat(zeros) + digits.reverse().map((d) => B58[d]).join("");
}

export function base58Decode(s: string): Uint8Array | null {
    let zeros = 0;
    while (zeros < s.length && s[zeros] === "1") zeros++;
    const bytes: number[] = []; // base 256, least significant first
    for (let i = zeros; i < s.length; i++) {
        const v = B58.indexOf(s[i]);
        if (v < 0) return null;
        let carry = v;
        for (let j = 0; j < bytes.length; j++) {
            carry += bytes[j] * 58;
            bytes[j] = carry & 255;
            carry >>= 8;
        }
        while (carry > 0) {
            bytes.push(carry & 255);
            carry >>= 8;
        }
    }
    return Uint8Array.from([...new Array<number>(zeros).fill(0), ...bytes.reverse()]);
}

/** payload = version byte + data. The checksum is the first 4 bytes of SHA256d(payload). */
export function base58CheckEncode(version: number, data: Uint8Array): string {
    const payload = concat(Uint8Array.of(version), data);
    return base58Encode(concat(payload, sha256d(payload).slice(0, 4)));
}

export type Base58Result = { ok: true; version: number; data: Uint8Array } | { ok: false; reason: "characters" | "short" | "checksum" };

export function base58CheckDecode(s: string): Base58Result {
    const raw = base58Decode(s);
    if (raw === null) return { ok: false, reason: "characters" };
    if (raw.length < 5) return { ok: false, reason: "short" };
    const payload = raw.slice(0, raw.length - 4);
    const check = raw.slice(raw.length - 4);
    const want = sha256d(payload).slice(0, 4);
    if (!check.every((b, i) => b === want[i])) return { ok: false, reason: "checksum" };
    return { ok: true, version: payload[0], data: payload.slice(1) };
}

export const p2pkhAddress = (pubkey: Uint8Array, version = 0x00): string => base58CheckEncode(version, hash160(pubkey));

// ---------- Bech32 and Bech32m ----------
const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
export const BECH32_CONST = 1;
export const BECH32M_CONST = 0x2bc830a3;
export type Bech32Spec = "bech32" | "bech32m";
const SPEC_CONST: Record<Bech32Spec, number> = { bech32: BECH32_CONST, bech32m: BECH32M_CONST };

function polymod(values: number[]): number {
    let chk = 1;
    for (const v of values) {
        const top = chk >>> 25;
        chk = ((chk & 0x1ffffff) << 5) ^ v;
        for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i];
    }
    return chk >>> 0;
}

const hrpExpand = (hrp: string): number[] => [...Array.from(hrp, (c) => c.charCodeAt(0) >> 5), 0, ...Array.from(hrp, (c) => c.charCodeAt(0) & 31)];

export function bech32Encode(hrp: string, data: number[], spec: Bech32Spec): string {
    const values = [...hrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0];
    const mod = polymod(values) ^ SPEC_CONST[spec];
    const check = Array.from({ length: 6 }, (_, i) => (mod >>> (5 * (5 - i))) & 31);
    return hrp + "1" + [...data, ...check].map((d) => CHARSET[d]).join("");
}

export type Bech32Decoded = { hrp: string; data: number[]; spec: Bech32Spec };
export type Bech32Error = "length" | "characters" | "mixed-case" | "no-separator" | "empty-hrp" | "short-checksum" | "data-characters" | "checksum";

/** Decode a Bech32 or Bech32m string, with the reason when it is invalid. */
export function bech32Decode(str: string): { ok: true; value: Bech32Decoded } | { ok: false; reason: Bech32Error } {
    if (str.length > 90) return { ok: false, reason: "length" };
    for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        if (c < 33 || c > 126) return { ok: false, reason: "characters" };
    }
    const lower = str.toLowerCase();
    const upper = str.toUpperCase();
    if (str !== lower && str !== upper) return { ok: false, reason: "mixed-case" };
    const s = lower;
    const pos = s.lastIndexOf("1");
    if (pos < 0) return { ok: false, reason: "no-separator" };
    if (pos < 1) return { ok: false, reason: "empty-hrp" };
    if (pos + 7 > s.length) return { ok: false, reason: "short-checksum" };
    const hrp = s.slice(0, pos);
    const data: number[] = [];
    for (const ch of s.slice(pos + 1)) {
        const v = CHARSET.indexOf(ch);
        if (v < 0) return { ok: false, reason: "data-characters" };
        data.push(v);
    }
    const p = polymod([...hrpExpand(hrp), ...data]);
    const spec: Bech32Spec | null = p === BECH32_CONST ? "bech32" : p === BECH32M_CONST ? "bech32m" : null;
    if (spec === null) return { ok: false, reason: "checksum" };
    return { ok: true, value: { hrp, data: data.slice(0, -6), spec } };
}

/** Regroup bits, for example 8-bit bytes into 5-bit groups. Returns null on bad padding. */
export function convertBits(data: ArrayLike<number>, from: number, to: number, pad: boolean): number[] | null {
    let acc = 0;
    let bits = 0;
    const out: number[] = [];
    const maxv = (1 << to) - 1;
    for (let i = 0; i < data.length; i++) {
        const v = data[i];
        if (v < 0 || v >> from !== 0) return null;
        acc = ((acc << from) | v) & 0xfffff;
        bits += from;
        while (bits >= to) {
            bits -= to;
            out.push((acc >> bits) & maxv);
        }
    }
    if (pad) {
        if (bits > 0) out.push((acc << (to - bits)) & maxv);
    } else if (bits >= from || ((acc << (to - bits)) & maxv) !== 0) {
        return null;
    }
    return out;
}

/** A SegWit address: witness version 0 uses Bech32, versions 1 to 16 (Taproot is 1) use Bech32m. */
export function segwitEncode(hrp: string, version: number, program: Uint8Array): string {
    const spec: Bech32Spec = version === 0 ? "bech32" : "bech32m";
    return bech32Encode(hrp, [version, ...convertBits(program, 8, 5, true)!], spec);
}

export type SegwitResult = { ok: true; hrp: string; version: number; program: Uint8Array; spec: Bech32Spec } | { ok: false; reason: Bech32Error | "hrp" | "version" | "program-length" | "padding" | "wrong-checksum-type" | "empty-data" };

export function segwitDecode(addr: string, expectedHrps: readonly string[] = ["bc", "tb"]): SegwitResult {
    const d = bech32Decode(addr);
    if (!d.ok) return d;
    const { hrp, data, spec } = d.value;
    if (!expectedHrps.includes(hrp)) return { ok: false, reason: "hrp" };
    if (data.length < 1) return { ok: false, reason: "empty-data" };
    const version = data[0];
    if (version > 16) return { ok: false, reason: "version" };
    const program = convertBits(data.slice(1), 5, 8, false);
    if (program === null) return { ok: false, reason: "padding" };
    if (program.length < 2 || program.length > 40) return { ok: false, reason: "program-length" };
    if (version === 0 && program.length !== 20 && program.length !== 32) return { ok: false, reason: "program-length" };
    if ((version === 0 && spec !== "bech32") || (version !== 0 && spec !== "bech32m")) return { ok: false, reason: "wrong-checksum-type" };
    return { ok: true, hrp, version, program: Uint8Array.from(program), spec };
}

/** A human sentence for each reason an address can be rejected. */
export function explainAddressError(reason: string): string {
    const text: Record<string, string> = {
        characters: "It has a character that is not allowed.",
        short: "It is too short.",
        checksum: "The checksum does not match. Something was mistyped.",
        length: "It is too long.",
        "mixed-case": "It mixes upper and lower case letters.",
        "no-separator": "It has no separator character 1.",
        "empty-hrp": "The part before the 1 is empty.",
        "short-checksum": "The checksum part is too short.",
        "data-characters": "It has a character that Bech32 does not use.",
        hrp: "The network prefix is not bc or tb.",
        version: "The witness version is bigger than 16.",
        "program-length": "The program has the wrong length.",
        padding: "The padding bits are wrong.",
        "wrong-checksum-type": "It uses the wrong checksum type for its version (Bech32 for version 0, Bech32m for version 1 and up).",
        "empty-data": "There is no data.",
    };
    return text[reason] ?? "Not a valid address.";
}
