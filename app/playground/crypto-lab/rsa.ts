// Textbook RSA on tiny primes. INSECURE on purpose. Real RSA uses 2048+ bit keys, OAEP or PSS padding, and a vetted library.

import { modinv, modpow } from "./modular";

const B_0 = BigInt("0");
const B_1 = BigInt("1");
const B_2 = BigInt("2");

export type RsaKey = { p: bigint; q: bigint; n: bigint; phi: bigint; e: bigint; d: bigint };

export function rsaKeygen(p: bigint, q: bigint, e: bigint): RsaKey | null {
    const phi = (p - B_1) * (q - B_1);
    const d = modinv(e, phi);
    if (d === null || p === q) return null;
    return { p, q, n: p * q, phi, e, d };
}

export const rsaEncrypt = (m: bigint, k: Pick<RsaKey, "n" | "e">): bigint => modpow(m, k.e, k.n);
export const rsaDecrypt = (c: bigint, k: Pick<RsaKey, "n" | "d">): bigint => modpow(c, k.d, k.n);
export const rsaSign = (m: bigint, k: Pick<RsaKey, "n" | "d">): bigint => modpow(m, k.d, k.n);
export const rsaVerify = (m: bigint, sig: bigint, k: Pick<RsaKey, "n" | "e">): boolean => modpow(sig, k.e, k.n) === m % k.n;

/** Without padding anyone can try every message: the cipher is deterministic. Returns the plaintext or null. */
export function rsaGuessPlaintext(c: bigint, k: Pick<RsaKey, "n" | "e">): bigint | null {
    for (let m = B_0; m < k.n; m++) if (modpow(m, k.e, k.n) === c) return m;
    return null;
}

/** Textbook RSA is malleable: c * 2^e decrypts to 2m. */
export const rsaDouble = (c: bigint, k: Pick<RsaKey, "n" | "e">): bigint => (c * modpow(B_2, k.e, k.n)) % k.n;
