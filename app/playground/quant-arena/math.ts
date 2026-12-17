// Quant Arena: small maths helpers used by the questions, the labs and the tests (no React here).

export type Rng = () => number;

/** A seeded random number generator: the same seed always gives the same numbers */
export function rng(seed: number): Rng {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const int = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
export const pick = <T,>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
export const die = (r: Rng, sides = 6) => 1 + Math.floor(r() * sides);
export const coin = (r: Rng, p = 0.5) => (r() < p ? 1 : 0);

export function nCr(n: number, k: number): number {
    if (k < 0 || k > n) return 0;
    let c = 1;
    for (let i = 1; i <= Math.min(k, n - k); i++) c = (c * (n - Math.min(k, n - k) + i)) / i;
    return Math.round(c);
}
export const harmonic = (n: number) => Array.from({ length: n }, (_, i) => 1 / (i + 1)).reduce((a, b) => a + b, 0);

/** The error function, to about 1e-7 (Abramowitz and Stegun 7.1.26) */
export function erf(x: number): number {
    const s = Math.sign(x);
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
    return s * y;
}
/** P(Z <= z) for a standard normal Z */
export const normCdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
/** A standard normal number (Box-Muller) */
export const gauss = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Expected number of fair coin flips until a pattern like "HTH" first appears: the sum of 2^k over every k where the first k letters equal the last k (Conway's rule) */
export function waitForPattern(pattern: string): number {
    let total = 0;
    for (let k = 1; k <= pattern.length; k++) if (pattern.slice(0, k) === pattern.slice(pattern.length - k)) total += 2 ** k;
    return total;
}

/** Probability of reaching `target` before 0, starting at `start`, winning each step with probability p */
export function ruinWin(start: number, target: number, p: number): number {
    if (Math.abs(p - 0.5) < 1e-12) return start / target;
    const q = (1 - p) / p;
    return (1 - q ** start) / (1 - q ** target);
}

/** Show a number nicely: a fraction when it is a simple one, otherwise up to 4 significant decimals */
export function pretty(x: number, maxDen = 400): string {
    if (!Number.isFinite(x)) return String(x);
    if (Number.isInteger(x)) return String(x);
    for (let d = 2; d <= maxDen; d++) {
        const n = Math.round(x * d);
        if (Math.abs(n / d - x) < 1e-9) return `${n}/${d} ≈ ${dec(x)}`;
    }
    return dec(x);
}
export const dec = (x: number) => (Math.abs(x) >= 100 ? x.toFixed(1) : Math.abs(x) >= 1 ? x.toFixed(3).replace(/\.?0+$/, "") : x.toPrecision(4).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""));
export const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Read an answer the way a person types it: 0.25, .25, 1/4, 25%, 3.5, -2, 1e-3, "2 1/2" */
export function parseAnswer(text: string): number | null {
    const s = text.trim().replace(/,/g, "").replace(/\s+/g, " ").replace(/^\$/, "");
    if (!s) return null;
    let m: RegExpExecArray | null;
    if ((m = /^(-?\d*\.?\d+(?:e-?\d+)?) ?%$/i.exec(s))) return Number(m[1]) / 100;
    if ((m = /^(-?\d+) (\d+)\/(\d+)$/.exec(s))) return Number(m[1]) + Math.sign(Number(m[1]) || 1) * (Number(m[2]) / Number(m[3]));
    if ((m = /^(-?\d*\.?\d+)\s*\/\s*(\d*\.?\d+)$/.exec(s))) return Number(m[2]) === 0 ? null : Number(m[1]) / Number(m[2]);
    if (/^-?\d*\.?\d+(e-?\d+)?$/i.test(s)) return Number(s);
    return null;
}

/** Is the typed number close enough? Absolute tolerance for probabilities, relative for other numbers */
export function close(got: number, want: number, abs = 0.006, rel = 0.01): boolean {
    return Math.abs(got - want) <= Math.max(abs, Math.abs(want) * rel);
}
