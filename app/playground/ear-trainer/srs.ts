// Ear Trainer: seeded randomness and spaced repetition (a simple Leitner box system).
// "tick" counts the questions answered so far, so the rules do not need a clock.

/** A small seeded random generator (mulberry32). Same seed, same numbers. */
export function makeRng(seed: number) {
    let a = seed >>> 0;
    const next = () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    return {
        next,
        int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
        pick: <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)],
    };
}
export type Rng = ReturnType<typeof makeRng>;

export type ItemStat = { box: number; due: number; right: number; wrong: number };
export type Stats = Record<string, ItemStat>;

export const MAX_BOX = 5;
/** Questions to wait before an item in this box is due again. */
export const BOX_GAP = [0, 2, 5, 10, 20, 40];

/** Right: up one box. Wrong: back to box 1 and due again very soon. */
export function recordAnswer(stats: Stats, key: string, right: boolean, tick: number): Stats {
    const old = stats[key] ?? { box: 0, due: 0, right: 0, wrong: 0 };
    const box = right ? Math.min(MAX_BOX, old.box + 1) : 1;
    const next: ItemStat = { box, due: tick + (right ? BOX_GAP[box] : 1), right: old.right + (right ? 1 : 0), wrong: old.wrong + (right ? 0 : 1) };
    return { ...stats, [key]: next };
}

/** How likely an item is to be picked. New items are medium, weak items due now are high, mastered items are low. */
export function weightOf(stat: ItemStat | undefined, tick: number): number {
    if (!stat) return 4;
    if (stat.due > tick) return 0.25;
    return (MAX_BOX + 1 - stat.box) ** 2 + Math.min(stat.wrong, 5);
}

export function pickItem(items: readonly string[], keyOf: (item: string) => string, stats: Stats, tick: number, rng: Rng, last: string | null): string {
    const pool = items.length > 1 ? items.filter((i) => i !== last) : [...items];
    const weights = pool.map((i) => weightOf(stats[keyOf(i)], tick));
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rng.next() * total;
    for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r <= 0) return pool[i];
    }
    return pool[pool.length - 1];
}

/** The items missed most often, worst first. */
export function weakItems(stats: Stats, limit = 5): { key: string; wrong: number; right: number }[] {
    return Object.entries(stats)
        .filter(([, s]) => s.wrong > 0 && s.box <= 2)
        .sort((a, b) => b[1].wrong - b[1].right - (a[1].wrong - a[1].right) || b[1].wrong - a[1].wrong)
        .slice(0, limit)
        .map(([key, s]) => ({ key, wrong: s.wrong, right: s.right }));
}

/** Stars for a block of questions: 70% one star, 85% two, all right three. */
export function starsForAccuracy(right: number, total: number): number {
    if (total <= 0) return 0;
    const a = right / total;
    return a >= 1 ? 3 : a >= 0.85 ? 2 : a >= 0.7 ? 1 : 0;
}
