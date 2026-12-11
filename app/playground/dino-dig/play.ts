// Small rules shared by the screens: shuffling, stars, and checking a sorting level.

import { rng } from "./dig";
import type { MatchItem, MatchLevel } from "./levels";

/** A fixed shuffle of 0..n-1 for a given seed (so the screen does not change on every render). */
export function shuffled(n: number, seed: number): number[] {
    const r = rng(seed);
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

export const hashId = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Stars from the number of mistakes. */
export const starsFor = (mistakes: number) => (mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1);
export const buildStars = starsFor;
export const combineStars = (parts: number[]) => Math.max(1, Math.round(parts.reduce((a, b) => a + b, 0) / parts.length));

/** Is this item allowed to go into this zone? */
export const fitsZone = (item: MatchItem, zoneId: string) => item.zone === zoneId;

/** Is a sorting level finished? Every item sits in its own zone. */
export function matchDone(level: MatchLevel, placed: Record<string, string>) {
    return level.items.every((i) => placed[i.id] === i.zone);
}

// ---------- the quick questions after a skeleton is built ----------

import { DINOS, PERIODS, dinoById, type DinoId } from "./data";

export type Question = { question: string; options: [string, string, string]; answer: number };

/** "Which period did it live in?" The three options are the three periods. */
export function periodQuestion(id: DinoId): Question {
    const d = dinoById(id)!;
    return { question: `In which period did ${d.name} live?`, options: PERIODS.map((p) => p.name) as [string, string, string], answer: PERIODS.findIndex((p) => p.id === d.period) };
}

/** Mystery levels: "Which dinosaur did you build?" with two other dinosaurs as wrong answers. */
export function nameQuestion(id: DinoId): Question {
    const i = DINOS.findIndex((d) => d.id === id);
    const others = [DINOS[(i + 3) % DINOS.length], DINOS[(i + 6) % DINOS.length]];
    return { question: "Which dinosaur did you build?", options: [DINOS[i].name, others[0].name, others[1].name], answer: 0 };
}
