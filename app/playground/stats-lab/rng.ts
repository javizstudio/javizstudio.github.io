// Stats Lab: seeded random numbers. The same seed always gives the same numbers, so every dataset can be rebuilt.

export type Rng = () => number;

/** A small, fast seeded generator (mulberry32) */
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

/** Mixes a few numbers into one seed, so each level and each "new data" roll gets its own stream */
export function mixSeed(...parts: number[]): number {
    let h = 2166136261;
    for (const p of parts) {
        h ^= p | 0;
        h = Math.imul(h, 16777619);
        h ^= h >>> 13;
    }
    return h >>> 0;
}

export const int = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
export const pick = <T,>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
export const uniform = (r: Rng, lo: number, hi: number) => lo + r() * (hi - lo);

/** A standard normal number (Box-Muller transform) */
export function normal(r: Rng): number {
    const u = 1 - r(); // in (0, 1], so log is finite
    const v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
export const gauss = (r: Rng, mu: number, sigma: number) => mu + sigma * normal(r);
/** An exponential number with the given mean (a skewed distribution: skewness 2) */
export const exponential = (r: Rng, mean: number) => -mean * Math.log(1 - r());

/** Fisher-Yates shuffle, returns a new array */
export function shuffle<T>(r: Rng, xs: readonly T[]): T[] {
    const a = xs.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
