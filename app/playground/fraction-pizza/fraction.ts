// Exact fraction arithmetic for the Fraction Pizza game (no React, no floats: whole numbers only).

export type Frac = { n: number; d: number };
export type Mixed = { w: number; n: number; d: number };

export const gcd = (a: number, b: number): number => {
    a = Math.abs(a);
    b = Math.abs(b);
    while (b) [a, b] = [b, a % b];
    return a;
};

export const lcm = (a: number, b: number): number => (a / gcd(a, b)) * b;

/** Make a fraction. It is NOT simplified. The bottom number must be a positive whole number. */
export function frac(n: number, d: number): Frac {
    if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d <= 0) throw new RangeError(`bad fraction ${n}/${d}`);
    return { n, d };
}

export const simplify = (f: Frac): Frac => {
    const g = gcd(f.n, f.d) || 1;
    return { n: f.n / g, d: f.d / g };
};

/** True when top and bottom share no factor (so the fraction cannot be written with smaller numbers). */
export const isSimplest = (f: Frac): boolean => gcd(f.n, f.d) === 1;

/** Cross-multiplication: a/b = c/d when a*d = c*b. */
export const equal = (a: Frac, b: Frac): boolean => a.n * b.d === b.n * a.d;

/** -1 when a is smaller, 0 when equal, 1 when a is bigger. */
export const compare = (a: Frac, b: Frac): -1 | 0 | 1 => {
    const x = a.n * b.d;
    const y = b.n * a.d;
    return x < y ? -1 : x > y ? 1 : 0;
};

/** Add using the lowest common denominator. The answer is not simplified. */
export function add(a: Frac, b: Frac): Frac {
    const d = lcm(a.d, b.d);
    return frac(a.n * (d / a.d) + b.n * (d / b.d), d);
}

/** Subtract using the lowest common denominator. The top may be negative. */
export function sub(a: Frac, b: Frac): Frac {
    const d = lcm(a.d, b.d);
    return frac(a.n * (d / a.d) - b.n * (d / b.d), d);
}

/** Multiply top and bottom by k (k parts per slice). */
export const scale = (f: Frac, k: number): Frac => frac(f.n * k, f.d * k);

/** 5/4 becomes 1 and 1/4. Only for fractions that are not negative. */
export function toMixed(f: Frac): Mixed {
    if (f.n < 0) throw new RangeError("negative fraction");
    return { w: Math.floor(f.n / f.d), n: f.n % f.d, d: f.d };
}

export const fromMixed = (m: Mixed): Frac => frac(m.w * m.d + m.n, m.d);

/** n/d of a whole amount, or null when the answer is not a whole number. */
export function ofAmount(f: Frac, total: number): number | null {
    const top = f.n * total;
    return top % f.d === 0 ? top / f.d : null;
}

export const show = (f: Frac): string => `${f.n}/${f.d}`;
export const showMixed = (m: Mixed): string => (m.n === 0 ? `${m.w}` : m.w === 0 ? `${m.n}/${m.d}` : `${m.w} ${m.n}/${m.d}`);
