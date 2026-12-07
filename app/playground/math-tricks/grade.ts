// Drill rules: building a round, checking answers, stars.
import { makeRng, type Level, type Q, type TrickDef } from "./util";

export const ROUND = 10;
export const LEVEL_NAMES: Record<Level, string> = { 1: "Easy", 2: "Medium", 3: "Hard" };

/** Ten questions with no repeated prompt. The same seed always gives the same round. */
export function makeRound(trick: TrickDef, level: Level, seed: number, size = ROUND): Q[] {
    const r = makeRng(seed);
    const out: Q[] = [];
    const seen = new Set<string>();
    for (let tries = 0; out.length < size && tries < size * 50; tries++) {
        const q = trick.gen(level, r);
        if (!seen.has(q.prompt)) {
            seen.add(q.prompt);
            out.push(q);
        }
    }
    // A tiny question space (like the 9 times table) can run out of new prompts. Allow repeats then.
    while (out.length < size) out.push(trick.gen(level, r));
    return out;
}

const clean = (s: string) => s.trim().replace(/[,\s]/g, "");

/** Right if the typed answer equals the real one. Numbers compare as numbers ("8.60" = "8.6"). */
export function check(q: Q, typed: string): boolean {
    const t = clean(typed);
    if (t === "") return false;
    const a = clean(q.answer);
    if (/^-?\d+(\.\d+)?$/.test(a) && /^-?\d+(\.\d+)?$/.test(t)) return Number(a) === Number(t);
    return a.toLowerCase() === t.toLowerCase();
}

/** Seconds allowed for the speed star: harder levels get more time per question. */
export const targetSeconds = (pace: number, level: Level, size = ROUND) => Math.round(pace * (1 + (level - 1) * 0.5) * size);

/** 0 to 3 stars. Accuracy gives up to 2 stars. A fast, near-perfect round adds the third. */
export function starsFor(correct: number, seconds: number, target: number, size = ROUND): number {
    const frac = correct / size;
    const base = frac >= 0.9 ? 2 : frac >= 0.7 ? 1 : 0;
    return base === 2 && seconds <= target ? 3 : base;
}

export const isNewBest = (prev: number | undefined, seconds: number) => prev === undefined || seconds < prev;
