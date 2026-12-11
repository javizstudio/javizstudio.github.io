// Elliptic curves y^2 = x^3 + ax + b over a prime field, with BigInt. Includes P-256, ECDSA and X25519.
// Checked against: SEC 2 / FIPS 186-5 (P-256 parameters) https://www.secg.org/sec2-v2.pdf
//   FIPS 186-5 https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.186-5.pdf (ECDSA)
//   RFC 7748 https://www.rfc-editor.org/rfc/rfc7748 (X25519)
// and, in the tests, against node:crypto and Web Crypto.
// EDUCATION ONLY. Not constant-time. Toy curves are insecure. In real software use a vetted library.

import { bigFromBytes, bytesFromBig, concat, fromHex } from "./bytes";
import { mod, modinv, modpow } from "./modular";
import { hmacSha256, sha256 } from "./sha256";

const B_0 = BigInt("0");
const B_1 = BigInt("1");
const B_2 = BigInt("2");
const B_3 = BigInt("3");
const B_5 = BigInt("5");
const B_9 = BigInt("9");
const B_17 = BigInt("17");
const B_19 = BigInt("19");
const B_254 = BigInt("254");
const B_255 = BigInt("255");
const B_6582 = BigInt("6582");
const B_9973 = BigInt("9973");
const B_10067 = BigInt("10067");
const B_121665 = BigInt("121665");
const B_0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5 = BigInt("0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5");
const B_0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b = BigInt("0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b");
const B_0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296 = BigInt("0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296");
const B_0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551 = BigInt("0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551");
const B_0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff = BigInt("0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff");

export type Curve = { name: string; p: bigint; a: bigint; b: bigint; n: bigint; G: Point };
/** null is the point at infinity, written O: the zero of the group. */
export type Point = { x: bigint; y: bigint } | null;

export const P256: Curve = {
    name: "P-256",
    p: B_0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff,
    a: mod(-B_3, B_0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff),
    b: B_0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b,
    n: B_0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551,
    G: { x: B_0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296, y: B_0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5 },
};

/** The classic textbook curve y^2 = x^3 + 2x + 2 over F17. It has 19 points. */
export const TOY17: Curve = { name: "y² = x³ + 2x + 2 over F17", p: B_17, a: B_2, b: B_2, n: B_19, G: { x: B_5, y: B_1 } };

/** A bigger toy curve (about 14 bits) so that ECDSA signatures look real. The tests check that its order is prime. */
export const TOY_BIG: Curve = { name: "y² = x³ + 2x + 9 over F9973", p: B_9973, a: B_2, b: B_9, n: B_10067, G: { x: B_1, y: B_6582 } };

export const onCurve = (c: Curve, P: Point): boolean => P === null || mod(P.y * P.y - (P.x * P.x * P.x + c.a * P.x + c.b), c.p) === B_0;

export function neg(c: Curve, P: Point): Point {
    return P === null ? null : { x: P.x, y: mod(-P.y, c.p) };
}

export function add(c: Curve, P: Point, Q: Point): Point {
    if (P === null) return Q;
    if (Q === null) return P;
    let m: bigint;
    if (P.x === Q.x) {
        if (mod(P.y + Q.y, c.p) === B_0) return null; // P + (-P) = O (also covers y = 0 doubling)
        m = mod((B_3 * P.x * P.x + c.a) * modinv(B_2 * P.y, c.p)!, c.p); // tangent
    } else {
        m = mod((Q.y - P.y) * modinv(Q.x - P.x, c.p)!, c.p); // chord
    }
    const x = mod(m * m - P.x - Q.x, c.p);
    return { x, y: mod(m * (P.x - x) - P.y, c.p) };
}

/** Double-and-add. Also returns the steps for the lab. */
export function mul(c: Curve, k: bigint, P: Point): Point {
    let R: Point = null;
    let A = P;
    let e = mod(k, c.n);
    while (e > B_0) {
        if (e & B_1) R = add(c, R, A);
        A = add(c, A, A);
        e >>= B_1;
    }
    return R;
}

export function mulSteps(c: Curve, k: bigint, P: Point) {
    const bits = k.toString(2);
    let R: Point = null;
    const steps: { bit: string; doubled: Point; result: Point }[] = [];
    for (const bit of bits) {
        R = add(c, R, R);
        const doubled = R;
        if (bit === "1") R = add(c, R, P);
        steps.push({ bit, doubled, result: R });
    }
    return steps;
}

/** Every point on a small curve, found by brute force, plus O at the end. */
export function allPoints(c: Curve): Point[] {
    const pts: Point[] = [];
    const sq = new Map<bigint, bigint[]>();
    for (let y = B_0; y < c.p; y++) {
        const k = mod(y * y, c.p);
        sq.set(k, [...(sq.get(k) ?? []), y]);
    }
    for (let x = B_0; x < c.p; x++) for (const y of sq.get(mod(x * x * x + c.a * x + c.b, c.p)) ?? []) pts.push({ x, y });
    return [...pts, null];
}

export function pointOrder(c: Curve, P: Point): number {
    let R = P;
    let k = 1;
    while (R !== null) {
        R = add(c, R, P);
        k++;
    }
    return k;
}

export const samePoint = (A: Point, B: Point): boolean => (A === null || B === null ? A === B : A.x === B.x && A.y === B.y);
export const showPoint = (P: Point): string => (P === null ? "O" : `(${P.x}, ${P.y})`);

// ---------- the real numbers picture ----------

export type RPoint = { x: number; y: number } | null;
export const realY2 = (a: number, b: number, x: number): number => x * x * x + a * x + b;

export function realAdd(a: number, P: RPoint, Q: RPoint): RPoint {
    if (!P) return Q;
    if (!Q) return P;
    const same = Math.abs(P.x - Q.x) < 1e-12;
    if (same && Math.abs(P.y + Q.y) < 1e-9) return null;
    const m = same ? (3 * P.x * P.x + a) / (2 * P.y) : (Q.y - P.y) / (Q.x - P.x);
    const x = m * m - P.x - Q.x;
    return { x, y: m * (P.x - x) - P.y };
}

// ---------- ECDSA ----------

const bitLen = (n: bigint) => n.toString(2).length;
/** The hash as a number, cut to the size of n (FIPS 186-5, section 6.4). */
export function hashToInt(c: Curve, hash: Uint8Array): bigint {
    const h = bigFromBytes(hash);
    const extra = hash.length * 8 - bitLen(c.n);
    return mod(extra > 0 ? h >> BigInt(extra) : h, c.n);
}

export type Signature = { r: bigint; s: bigint };

/** Sign with a CHOSEN nonce k. Reusing k for two messages reveals the private key. */
export function ecdsaSignWithK(c: Curve, d: bigint, hash: Uint8Array, k: bigint): Signature | null {
    const R = mul(c, k, c.G);
    if (R === null) return null;
    const r = mod(R.x, c.n);
    const kinv = modinv(k, c.n);
    if (r === B_0 || kinv === null) return null;
    const s = mod(kinv * (hashToInt(c, hash) + r * d), c.n);
    return s === B_0 ? null : { r, s };
}

export function ecdsaVerify(c: Curve, Q: Point, hash: Uint8Array, sig: Signature): boolean {
    const { r, s } = sig;
    if (Q === null || !onCurve(c, Q) || r <= B_0 || r >= c.n || s <= B_0 || s >= c.n) return false;
    const w = modinv(s, c.n);
    if (w === null) return false;
    const X = add(c, mul(c, mod(hashToInt(c, hash) * w, c.n), c.G), mul(c, mod(r * w, c.n), Q));
    return X !== null && mod(X.x, c.n) === r;
}

/** A simple deterministic nonce from the key and the hash. In the spirit of RFC 6979, but NOT RFC 6979. */
export function nonceFor(c: Curve, d: bigint, hash: Uint8Array): bigint {
    const len = Math.ceil(bitLen(c.n) / 8);
    let k = bigFromBytes(hmacSha256(bytesFromBig(d, len), concat(hash, new Uint8Array([0])))) ;
    k = mod(k, c.n - B_1) + B_1;
    return k;
}

export function ecdsaSign(c: Curve, d: bigint, hash: Uint8Array): Signature {
    for (let tweak = B_0; ; tweak++) {
        const sig = ecdsaSignWithK(c, d, hash, mod(nonceFor(c, d, hash) + tweak, c.n - B_1) + B_1);
        if (sig) return sig;
    }
}

/** Two signatures with the same r share the nonce k. Solve for k, then for the private key. */
export function recoverKeyFromReusedNonce(c: Curve, h1: Uint8Array, s1: Signature, h2: Uint8Array, s2: Signature): { k: bigint; d: bigint } | null {
    if (s1.r !== s2.r) return null;
    const z1 = hashToInt(c, h1);
    const z2 = hashToInt(c, h2);
    const ds = modinv(s1.s - s2.s, c.n);
    const rinv = modinv(s1.r, c.n);
    if (ds === null || rinv === null) return null;
    const k = mod((z1 - z2) * ds, c.n);
    return { k, d: mod((s1.s * k - z1) * rinv, c.n) };
}

export const publicKey = (c: Curve, d: bigint): Point => mul(c, d, c.G);

export const ecdhShared = (c: Curve, d: bigint, theirs: Point): Point => mul(c, d, theirs);

/** Uncompressed SEC1 form: 04 || X || Y. */
export function encodePoint(c: Curve, P: NonNullable<Point>): Uint8Array {
    const len = Math.ceil(bitLen(c.p) / 8);
    return concat(new Uint8Array([4]), bytesFromBig(P.x, len), bytesFromBig(P.y, len));
}
export function decodePoint(c: Curve, b: Uint8Array): Point | undefined {
    const len = Math.ceil(bitLen(c.p) / 8);
    if (b.length !== 1 + 2 * len || b[0] !== 4) return undefined;
    const P = { x: bigFromBytes(b.slice(1, 1 + len)), y: bigFromBytes(b.slice(1 + len)) };
    return onCurve(c, P) ? P : undefined;
}

/** The raw r||s form used by Web Crypto. */
export const sigToRaw = (c: Curve, s: Signature): Uint8Array => concat(bytesFromBig(s.r, Math.ceil(bitLen(c.n) / 8)), bytesFromBig(s.s, Math.ceil(bitLen(c.n) / 8)));
export function sigFromRaw(c: Curve, b: Uint8Array): Signature {
    const h = b.length / 2;
    return { r: bigFromBytes(b.slice(0, h)), s: bigFromBytes(b.slice(h)) };
}

// ---------- X25519 (RFC 7748) ----------

const P25519 = (B_1 << B_255) - B_19;

function decodeScalar(k: Uint8Array): bigint {
    const b = Uint8Array.from(k);
    b[0] &= 248;
    b[31] &= 127;
    b[31] |= 64;
    return bigFromBytes(b.slice().reverse());
}

/** The Montgomery ladder on Curve25519, straight from RFC 7748, section 5. */
export function x25519(k: Uint8Array, u: Uint8Array): Uint8Array {
    const scalar = decodeScalar(k);
    const ub = Uint8Array.from(u);
    ub[31] &= 127;
    const x1 = bigFromBytes(ub.slice().reverse()) % P25519;
    let [x2, z2, x3, z3, swap] = [B_1, B_0, x1, B_1, B_0];
    const a24 = B_121665;
    for (let t = B_254; t >= B_0; t--) {
        const kt = (scalar >> t) & B_1;
        swap ^= kt;
        if (swap) [x2, x3, z2, z3] = [x3, x2, z3, z2];
        swap = kt;
        const A = x2 + z2;
        const AA = (A * A) % P25519;
        const B = mod(x2 - z2, P25519);
        const BB = (B * B) % P25519;
        const E = mod(AA - BB, P25519);
        const C = x3 + z3;
        const D = mod(x3 - z3, P25519);
        const DA = (D * A) % P25519;
        const CB = (C * B) % P25519;
        x3 = modpow(DA + CB, B_2, P25519);
        z3 = (x1 * modpow(DA - CB, B_2, P25519)) % P25519;
        x2 = (AA * BB) % P25519;
        z2 = (E * (AA + a24 * E)) % P25519;
    }
    if (swap) [x2, x3, z2, z3] = [x3, x2, z3, z2];
    const out = (x2 * modpow(z2, P25519 - B_2, P25519)) % P25519;
    return bytesFromBig(out, 32).reverse();
}

export const X25519_BASE = fromHex("0900000000000000000000000000000000000000000000000000000000000000");
export const x25519Public = (k: Uint8Array): Uint8Array => x25519(k, X25519_BASE);

export { sha256 };
