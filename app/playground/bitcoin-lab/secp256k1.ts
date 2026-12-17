// secp256k1, the curve Bitcoin uses: y² = x³ + 7 over the prime field F_p, p = 2²⁵⁶ − 2³² − 977.
// Built on Crypto Lab's generic curve code (../crypto-lab/ec.ts).
// Checked against: SEC 2 v2, section 2.4.1 https://www.secg.org/sec2-v2.pdf
//                  Bitcoin Wiki, Secp256k1 https://en.bitcoin.it/wiki/Secp256k1
// Signatures: ECDSA with the "low s" rule (BIP 62 / BIP 146). The nonce comes from Crypto Lab (HMAC-based, in the spirit of RFC 6979 but NOT RFC 6979).
// Schnorr signatures (BIP 340, used by Taproot) are only described in the missions, not implemented.
// EDUCATION ONLY. Not constant-time. Never use this code to protect real money.

import { bigFromBytes, bytesFromBig, concat, hex } from "../crypto-lab/bytes";
import { type Curve, type Point, type Signature, add, ecdsaSign, ecdsaVerify, mul, onCurve } from "../crypto-lab/ec";
import { mod, modpow } from "../crypto-lab/modular";
import { hash160, sha256d } from "./encoding";

const B_0 = BigInt("0");
const B_1 = BigInt("1");
const B_2 = BigInt("2");
const B_4 = BigInt("4");
const B_7 = BigInt("7");
const P = BigInt("0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f");
const N = BigInt("0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141");
const GX = BigInt("0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798");
const GY = BigInt("0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8");

export const SECP256K1: Curve = { name: "secp256k1", p: P, a: B_0, b: B_7, n: N, G: { x: GX, y: GY } };

export const CURVE_ORDER = N;
export const FIELD_PRIME = P;

/** A private key is valid when 1 <= k < n. */
export const isValidPrivateKey = (k: bigint): boolean => k >= B_1 && k < N;

export function publicPoint(k: bigint): Point {
    if (!isValidPrivateKey(k)) throw new Error("A private key must be from 1 to n - 1");
    return mul(SECP256K1, k, SECP256K1.G);
}

/** Compressed SEC1 form: 02 or 03 (the parity of y), then the 32-byte x. */
export function compressPoint(Pt: NonNullable<Point>): Uint8Array {
    return concat(Uint8Array.of(Pt.y % B_2 === B_0 ? 2 : 3), bytesFromBig(Pt.x, 32));
}

export function uncompressPoint(b: Uint8Array): Point | null {
    if (b.length === 65 && b[0] === 4) {
        const pt = { x: bigFromBytes(b.slice(1, 33)), y: bigFromBytes(b.slice(33)) };
        return onCurve(SECP256K1, pt) && pt.x < P && pt.y < P ? pt : null;
    }
    if (b.length !== 33 || (b[0] !== 2 && b[0] !== 3)) return null;
    const x = bigFromBytes(b.slice(1));
    if (x >= P) return null;
    const y2 = mod(x * x * x + B_7, P);
    let y = modpow(y2, (P + B_1) / B_4, P); // p ≡ 3 (mod 4), so this is a square root when one exists
    if (mod(y * y, P) !== y2) return null;
    if ((y % B_2 === B_0) !== (b[0] === 2)) y = P - y;
    return { x, y };
}

export const publicKeyBytes = (k: bigint): Uint8Array => compressPoint(publicPoint(k)!);

export const keyFromHex = (h: string): bigint => BigInt("0x" + (h.trim().replace(/^0x/i, "") || "0"));

export const keyToHex = (k: bigint): string => k.toString(16).padStart(64, "0");

/** P2PKH address (mainnet) for a private key, using the compressed public key. */
export const addressFromPubkey = (pub: Uint8Array): Uint8Array => hash160(pub);

// ---------- ECDSA ----------
/** Sign a 32-byte hash. Bitcoin signs the double SHA-256 of the transaction data. Uses the low-s form. */
export function sign(k: bigint, hash32: Uint8Array): Signature {
    const sig = ecdsaSign(SECP256K1, k, hash32);
    return sig.s > N / B_2 ? { r: sig.r, s: N - sig.s } : sig;
}

export function verify(pub: Point, hash32: Uint8Array, sig: Signature): boolean {
    return ecdsaVerify(SECP256K1, pub, hash32, sig);
}

/** Sign the double SHA-256 of a message. */
export const signMessage = (k: bigint, message: Uint8Array): Signature => sign(k, sha256d(message));
export const verifyMessage = (pub: Point, message: Uint8Array, sig: Signature): boolean => verify(pub, sha256d(message), sig);

export const sigToCompact = (s: Signature): string => hex(bytesFromBig(s.r, 32)) + hex(bytesFromBig(s.s, 32));

export function sigFromCompact(h: string): Signature | null {
    if (!/^[0-9a-fA-F]{128}$/.test(h)) return null;
    return { r: BigInt("0x" + h.slice(0, 64)), s: BigInt("0x" + h.slice(64)) };
}

const derInt = (v: bigint): Uint8Array => {
    let b = bytesFromBig(v, 32);
    let i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    b = b.slice(i);
    return b[0] & 0x80 ? concat(Uint8Array.of(0), b) : b;
};

/** DER encoding, the format Bitcoin puts in transactions (and node:crypto uses). */
export function sigToDer(s: Signature): Uint8Array {
    const r = derInt(s.r);
    const sv = derInt(s.s);
    return concat(Uint8Array.of(0x30, r.length + sv.length + 4, 0x02, r.length), r, Uint8Array.of(0x02, sv.length), sv);
}

export function sigFromDer(d: Uint8Array): Signature | null {
    if (d.length < 8 || d[0] !== 0x30 || d[1] !== d.length - 2 || d[2] !== 0x02) return null;
    const rl = d[3];
    if (4 + rl + 2 > d.length || d[4 + rl] !== 0x02) return null;
    const sl = d[5 + rl];
    if (6 + rl + sl !== d.length) return null;
    return { r: bigFromBytes(d.slice(4, 4 + rl)), s: bigFromBytes(d.slice(6 + rl)) };
}

export { add, mul };
