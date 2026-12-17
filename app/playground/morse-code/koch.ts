// The Koch method and spaced repetition for missed letters. Pure functions, no React.

/** A common Koch order. Start with K and M at full speed, then add one character at a time. */
export const KOCH_ORDER: string[] = [..."KMURESNAPTLWIJZFOYVGQHBCDX", ..."1234567890", ".", ",", "?", "/"];
export const KOCH_START = 2;
export const KOCH_PASS = 0.9;
export const KOCH_MIN_CHARS = 10;

export const kochChars = (n: number) => KOCH_ORDER.slice(0, Math.max(KOCH_START, Math.min(n, KOCH_ORDER.length)));

/** Add one character when accuracy is 90% or more over at least 10 characters. Otherwise stay. */
export function kochAdvance(n: number, correct: number, total: number): number {
    if (total >= KOCH_MIN_CHARS && correct / total >= KOCH_PASS) return Math.min(n + 1, KOCH_ORDER.length);
    return n;
}

/** How many characters in the group are right, compared place by place. */
export function scoreGroup(answer: string, input: string): number {
    const a = input.toUpperCase().replace(/\s+/g, "");
    let n = 0;
    for (let i = 0; i < answer.length; i++) if (a[i] === answer[i]) n++;
    return n;
}

/** Small seeded random generator, so rounds can be rebuilt and tested. */
export function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ---------- spaced repetition (a Leitner box per character) ----------

export type Memory = Record<string, number>; // box 0..MAX_BOX, missing = never seen
export const MAX_BOX = 4;
const BOX_WEIGHT = [8, 5, 3, 2, 1];
const UNSEEN_WEIGHT = 3;

export const weightOf = (mem: Memory, ch: string): number => (mem[ch] === undefined ? UNSEEN_WEIGHT : BOX_WEIGHT[mem[ch]]);

/** A right answer moves a character up one box. A wrong answer sends it back to box 0. */
export function updateMemory(mem: Memory, chars: string[], ok: boolean[]): Memory {
    const next = { ...mem };
    chars.forEach((c, i) => {
        next[c] = ok[i] ? Math.min(MAX_BOX, (next[c] ?? 0) + 1) : 0;
    });
    return next;
}

export function pickWeighted(pool: string[], mem: Memory, rng: () => number): string {
    const w = pool.map((c) => weightOf(mem, c));
    let r = rng() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) {
        r -= w[i];
        if (r < 0) return pool[i];
    }
    return pool[pool.length - 1];
}

/** Characters that were missed and are not yet learnt, worst first. */
export const weakChars = (mem: Memory, limit = 8): string[] =>
    Object.keys(mem)
        .filter((c) => mem[c] <= 1)
        .sort((a, b) => mem[a] - mem[b] || a.localeCompare(b))
        .slice(0, limit);
