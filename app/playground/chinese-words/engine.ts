// Chinese Top Words: the game logic, with no React, so the tests can run it.
//   Tiers: the first 30, 100, 300 and 1000 words. Each tier is split into sets of 10 words.
//   Spaced repetition (Leitner boxes): a word you know moves up a box and comes back later; a word you miss goes
//   back to box 1 and comes back today. A word in box 3 or higher counts as learned.

import { WORDS, type Word } from "./words";

export const TIERS = [30, 100, 300, 1000] as const;
export type Tier = (typeof TIERS)[number];
export const SET_SIZE = 10;
export const MAX_BOX = 5;
export const LEARNED_BOX = 3;
const DAY = 24 * 60 * 60 * 1000;
/** Days until a word in each box comes back. Box 1 means "again today". */
export const INTERVAL_DAYS = [0, 0, 1, 3, 7, 21] as const;

export type Card = { box: number; due: number };
export type Progress = Record<string, Card>;

export const tierWords = (tier: Tier): Word[] => WORDS.slice(0, tier);
/** The tier a word belongs to first (the smallest tier that has it) */
export const tierOf = (index: number): Tier => TIERS.find((t) => index < t)!;

// ---------- sets of 10 ----------
export const setCount = Math.ceil(WORDS.length / SET_SIZE);
export const setWords = (set: number): Word[] => WORDS.slice(set * SET_SIZE, (set + 1) * SET_SIZE);
/** Which sets belong to a tier: the sets of the smaller tiers come first, so tier 100 is sets 1–10 */
export const setsOf = (tier: Tier): number[] => Array.from({ length: Math.ceil(tier / SET_SIZE) }, (_, i) => i);

// ---------- spaced repetition ----------
export function grade(progress: Progress, hanzi: string, correct: boolean, now: number): Progress {
    const old = progress[hanzi];
    const box = correct ? Math.min(MAX_BOX, (old?.box ?? 0) + 1) : 1;
    return { ...progress, [hanzi]: { box, due: now + INTERVAL_DAYS[box] * DAY } };
}
export const isLearned = (progress: Progress, hanzi: string) => (progress[hanzi]?.box ?? 0) >= LEARNED_BOX;
export const learnedCount = (progress: Progress, words: Word[]) => words.filter((w) => isLearned(progress, w.hanzi)).length;
/** Words you have seen that are due again now, the most overdue first */
export const dueWords = (progress: Progress, words: Word[], now: number): Word[] =>
    words.filter((w) => progress[w.hanzi] && progress[w.hanzi].due <= now).sort((a, b) => progress[a.hanzi].due - progress[b.hanzi].due);
/** The next words you have never seen, in order */
export const newWords = (progress: Progress, words: Word[], n = SET_SIZE): Word[] => words.filter((w) => !progress[w.hanzi]).slice(0, n);

// ---------- randomness (seeded, so the tests and the page agree) ----------
export function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function shuffle<T>(items: T[], rand: () => number): T[] {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// ---------- questions ----------
export type Mode = "flip" | "quiz" | "listen";
export type Kind = "flip" | "meaning" | "hanzi" | "listen";
export type Question = { word: Word; kind: Kind; options: Word[] };

/** Wrong answers that look like real choices: other words from the pool with a different meaning, similar length first */
export function distractors(word: Word, pool: Word[], n: number, rand: () => number): Word[] {
    const others = shuffle(
        pool.filter((w) => w.hanzi !== word.hanzi && w.en !== word.en && w.pinyin !== word.pinyin),
        rand,
    );
    const same = others.filter((w) => w.hanzi.length === word.hanzi.length);
    const rest = others.filter((w) => w.hanzi.length !== word.hanzi.length);
    return [...same, ...rest].slice(0, n);
}

/** One question per word. Quiz mode mixes "what does it mean", "which word is it" and (if sound works) "which did you hear". */
export function buildSession(words: Word[], mode: Mode, pool: Word[], seed: number, canListen = true): Question[] {
    const rand = rng(seed);
    const bigPool = pool.length >= 8 ? pool : WORDS.slice(0, Math.max(30, pool.length));
    return shuffle(words, rand).map((word, i) => {
        const kind: Kind = mode === "flip" ? "flip" : mode === "listen" ? (canListen ? "listen" : "hanzi") : (["meaning", "hanzi", canListen ? "listen" : "meaning"] as const)[i % 3];
        const options = kind === "flip" ? [] : shuffle([word, ...distractors(word, bigPool, 3, rand)], rand);
        return { word, kind, options };
    });
}

/** Where a missed word goes back into the queue: a few cards later, so you see it again soon but not straight away */
export const RETRY_GAP = 3;
export function requeue(queue: Question[], at: number, q: Question): Question[] {
    const pos = Math.min(queue.length, at + 1 + RETRY_GAP);
    return [...queue.slice(0, pos), q, ...queue.slice(pos)];
}

// ---------- pinyin tones ----------
const TONES: Record<string, number> = {};
for (const [i, set] of ["āēīōūǖ", "áéíóúǘ", "ǎěǐǒǔǚ", "àèìòùǜ"].entries()) for (const c of set) TONES[c] = i + 1;
/** The tone of one syllable: 1–4, or 5 for the neutral tone */
export function toneOf(syllable: string): number {
    for (const c of syllable) if (TONES[c]) return TONES[c];
    return 5;
}
export const syllables = (pinyin: string) => pinyin.split(" ").filter(Boolean);
/** A syllable that starts with a, o or e gets an apostrophe when it is not the first one (xī'ān, not xīān) */
export const needsApostrophe = (syllable: string, i: number) => i > 0 && /^[aoeāáǎàōóǒòēéěè]/.test(syllable);
/** Pinyin for display: the syllables of one word written together ("xiè xie" -> "xièxie") */
export const joined = (pinyin: string) => syllables(pinyin).map((s, i) => (needsApostrophe(s, i) ? "'" : "") + s).join("");
export const TONE_COLOURS = ["", "#e03131", "#e8890c", "#2f9e44", "#1c7ed6", "#868e96"] as const;
