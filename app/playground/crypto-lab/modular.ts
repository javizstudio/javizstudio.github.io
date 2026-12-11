// Modular arithmetic with BigInt: powers, inverses, discrete logs and Diffie-Hellman.
// TOY SIZES ARE INSECURE. Real systems use 2048-bit groups or elliptic curves, and a vetted library.


const B_0 = BigInt("0");
const B_1 = BigInt("1");
const B_2 = BigInt("2");
const B_3 = BigInt("3");
const B_5 = BigInt("5");
const B_7 = BigInt("7");
const B_11 = BigInt("11");
const B_13 = BigInt("13");
const B_17 = BigInt("17");
const B_19 = BigInt("19");
const B_23 = BigInt("23");
const B_29 = BigInt("29");
const B_31 = BigInt("31");
const B_37 = BigInt("37");
const B_127 = BigInt("127");
export const mod = (a: bigint, m: bigint): bigint => ((a % m) + m) % m;

/** Square-and-multiply: base^exp mod m. */
export function modpow(base: bigint, exp: bigint, m: bigint): bigint {
    if (m === B_1) return B_0;
    let result = B_1;
    let b = mod(base, m);
    let e = exp;
    while (e > B_0) {
        if (e & B_1) result = (result * b) % m;
        b = (b * b) % m;
        e >>= B_1;
    }
    return result;
}

/** The steps square-and-multiply takes, for display. */
export function modpowSteps(base: bigint, exp: bigint, m: bigint) {
    const bits = exp.toString(2);
    let r = B_1;
    const steps: { bit: string; squared: bigint; result: bigint }[] = [];
    for (const bit of bits) {
        r = (r * r) % m;
        const squared = r;
        if (bit === "1") r = (r * mod(base, m)) % m;
        steps.push({ bit, squared, result: r });
    }
    return steps;
}

export function egcd(a: bigint, b: bigint): { g: bigint; x: bigint; y: bigint } {
    let [r0, r1, s0, s1, t0, t1] = [a, b, B_1, B_0, B_0, B_1];
    while (r1 !== B_0) {
        const q = r0 / r1;
        [r0, r1] = [r1, r0 - q * r1];
        [s0, s1] = [s1, s0 - q * s1];
        [t0, t1] = [t1, t0 - q * t1];
    }
    return { g: r0, x: s0, y: t0 };
}

/** The x with a*x = 1 (mod m), or null when a and m share a factor. */
export function modinv(a: bigint, m: bigint): bigint | null {
    const { g, x } = egcd(mod(a, m), m);
    return g === B_1 ? mod(x, m) : null;
}

/** Try x = 0, 1, 2... until g^x = h. Returns how many tries it took. */
export function dlogBrute(g: bigint, h: bigint, p: bigint, limit = 5_000_000): { x: bigint | null; tries: number } {
    let v = B_1;
    for (let x = 0; x < limit; x++) {
        if (v === h) return { x: BigInt(x), tries: x + 1 };
        v = (v * g) % p;
        if (v === B_1 && x > 0) break;
    }
    return { x: null, tries: limit };
}

const SMALL_BASES = [B_2, B_3, B_5, B_7, B_11, B_13, B_17, B_19, B_23, B_29, B_31, B_37];
/** Miller-Rabin with the first 12 primes as bases: exact for every n below 3.3 * 10^24, very reliable above that. */
export function isPrime(n: bigint): boolean {
    if (n < B_2) return false;
    for (const p of SMALL_BASES) {
        if (n === p) return true;
        if (n % p === B_0) return false;
    }
    let d = n - B_1;
    let s = 0;
    while (d % B_2 === B_0) {
        d /= B_2;
        s++;
    }
    outer: for (const a of SMALL_BASES) {
        let x = modpow(a, d, n);
        if (x === B_1 || x === n - B_1) continue;
        for (let i = 1; i < s; i++) {
            x = (x * x) % n;
            if (x === n - B_1) continue outer;
        }
        return false;
    }
    return true;
}

export const dhPublic = (g: bigint, secret: bigint, p: bigint): bigint => modpow(g, secret, p);
export const dhShared = (theirPublic: bigint, secret: bigint, p: bigint): bigint => modpow(theirPublic, secret, p);

/** A 127-bit Mersenne prime: big enough to need BigInt, far too small to be safe. */
export const P127 = (B_1 << B_127) - B_1;
