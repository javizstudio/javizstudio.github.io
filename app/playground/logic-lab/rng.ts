// Seeded random numbers for Logic Lab (the same seed always gives the same puzzle).

export type Rng = () => number;

export const makeRng = (seed: number): Rng => {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

export const randInt = (r: Rng, n: number): number => Math.floor(r() * n);

export function shuffle<T>(r: Rng, items: readonly T[]): T[] {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = randInt(r, i + 1);
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

export const pick = <T>(r: Rng, items: readonly T[]): T => items[randInt(r, items.length)];
