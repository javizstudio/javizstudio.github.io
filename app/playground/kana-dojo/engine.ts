// Kana Dojo: questions, answer checks, scoring and spaced repetition, with no React so the tests can run it.
//   Spaced repetition (Leitner boxes): a kana you know moves up a box and comes back later; a kana you miss goes back
//   to box 1 and comes back today. A kana in box 3 or higher counts as learned.

import { convert, isComplete } from "./ime";
import { KANA, KANA_BY_CH, kanaOf, type Kana, type Script } from "./kana";
import { matchKana, type Pt } from "./strokes";
import { WORDS, typedForm, type Word } from "./words";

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

// ---------- spaced repetition ----------
export const MAX_BOX = 5;
export const LEARNED_BOX = 3;
const DAY = 24 * 60 * 60 * 1000;
/** Days until an item in each box comes back. Box 1 means "again today". */
export const INTERVAL_DAYS = [0, 0, 1, 3, 7, 21] as const;
export type Card = { box: number; due: number };
export type Progress = Record<string, Card>;

/** The key for a word in the progress record (kana keys are the kana themselves) */
export const wordKey = (w: Word) => "w:" + w.kana;

export function grade(progress: Progress, key: string, correct: boolean, now: number): Progress {
    const old = progress[key];
    // a kana seen for the first time counts as box 1, so a first right answer lands in box 2
    const box = correct ? Math.min(MAX_BOX, (old?.box ?? 1) + 1) : 1;
    return { ...progress, [key]: { box, due: now + INTERVAL_DAYS[box] * DAY } };
}
export const isLearned = (progress: Progress, key: string) => (progress[key]?.box ?? 0) >= LEARNED_BOX;
/** Keys you have seen that are due now, the most overdue first */
export const dueKeys = (progress: Progress, now: number): string[] =>
    Object.keys(progress)
        .filter((k) => progress[k].due <= now)
        .sort((a, b) => progress[a].due - progress[b].due);

// ---------- questions ----------
export type Question =
    | { id: string; kind: "k2r" | "r2k" | "word"; prompt: string; options: string[]; answer: string; keys: string[]; retry: number }
    | { id: string; kind: "type"; prompt: string; target: string; script: Script; meaning?: string; keys: string[]; retry: number }
    | { id: string; kind: "trace"; prompt: string; kana: string; keys: string[]; retry: number };

/** Kana you may ask "romaji to kana" about: not the ones that share their romaji with another kana */
export const askable = (ch: string) => !kanaOf(ch).dupe;

/** `n` other kana to use as wrong choices. Same script, different romaji, the pool first and then anything nearby. */
function wrongKana(ch: string, pool: string[], n: number, rand: () => number, needAskable: boolean): Kana[] {
    const me = kanaOf(ch);
    const ok = (k: Kana) => k.script === me.script && k.romaji !== me.romaji && (!needAskable || !k.dupe);
    const chosen: Kana[] = [];
    const seen = new Set([me.romaji]);
    const take = (list: Kana[]) => {
        for (const k of shuffle(list, rand)) {
            if (chosen.length >= n) return;
            if (!seen.has(k.romaji)) {
                seen.add(k.romaji);
                chosen.push(k);
            }
        }
    };
    take(pool.map((c) => kanaOf(c)).filter(ok));
    take(KANA.filter((k) => ok(k) && k.group === me.group));
    take(KANA.filter(ok));
    return chosen;
}

export function choiceQuestion(ch: string, dir: "k2r" | "r2k", pool: string[], rand: () => number, id: string): Question {
    const me = kanaOf(ch);
    const wrong = wrongKana(ch, pool, 3, rand, dir === "r2k");
    if (dir === "k2r") {
        return { id, kind: "k2r", prompt: ch, options: shuffle([me.romaji, ...wrong.map((k) => k.romaji)], rand), answer: me.romaji, keys: [ch], retry: 0 };
    }
    return { id, kind: "r2k", prompt: me.romaji, options: shuffle([ch, ...wrong.map((k) => k.ch)], rand), answer: ch, keys: [ch], retry: 0 };
}
export function typeQuestion(ch: string, id: string): Question {
    return { id, kind: "type", prompt: ch, target: ch, script: kanaOf(ch).script, keys: [ch], retry: 0 };
}
export function traceQuestion(ch: string, id: string): Question {
    return { id, kind: "trace", prompt: ch, kana: ch, keys: [ch], retry: 0 };
}
/** Read a word, pick its meaning from three */
export function wordQuestion(w: Word, rand: () => number, id: string): Question {
    const others = shuffle(WORDS.filter((x) => x.en !== w.en), rand).slice(0, 2);
    return { id, kind: "word", prompt: w.kana, options: shuffle([w.en, ...others.map((o) => o.en)], rand), answer: w.en, keys: [wordKey(w)], retry: 0 };
}
export function typeWordQuestion(w: Word, id: string): Question {
    return { id, kind: "type", prompt: w.kana, target: w.kana, script: w.script, meaning: w.en, keys: [wordKey(w)], retry: 0 };
}

/** The romaji you can type for a type question, in the most common spelling */
export function typedAnswer(q: Question): string {
    if (q.kind !== "type") throw new Error("not a typing question");
    const word = WORDS.find((w) => w.kana === q.target);
    if (word) return typedForm(word);
    return kanaOf(q.target).romaji;
}

/** Is this answer right? For trace questions use checkTrace instead. */
export function checkAnswer(q: Question, input: string): boolean {
    if (q.kind === "type") return isComplete(input, q.script) && convert(input, q.script, true).text === q.target;
    if (q.kind === "trace") return false;
    return input === q.answer;
}
export function checkTrace(q: Question, strokes: Pt[][]): boolean {
    return q.kind === "trace" && matchKana(q.kana, strokes);
}

// ---------- scoring ----------
/** Mistakes allowed to pass a level: 3 in 10 */
export const maxMistakes = (n: number) => Math.floor(n * 0.3);
export function starsFor(mistakes: number, n: number): number {
    if (mistakes === 0) return 3;
    if (mistakes <= Math.ceil(n * 0.1)) return 2;
    return mistakes <= maxMistakes(n) ? 1 : 0;
}

// ---------- free practice and review ----------
export type PracticeMode = "quiz" | "type" | "trace";

export function practiceQuestions(pool: string[], mode: PracticeMode, n: number, rand: () => number, tag = "p"): Question[] {
    const chars = shuffle(pool, rand);
    const out: Question[] = [];
    for (let i = 0; i < n && chars.length > 0; i++) {
        const ch = chars[i % chars.length];
        const id = `${tag}${i}`;
        if (mode === "trace") out.push(traceQuestion(ch, id));
        else if (mode === "type") out.push(askable(ch) ? typeQuestion(ch, id) : choiceQuestion(ch, "k2r", pool, rand, id));
        else out.push(choiceQuestion(ch, askable(ch) && rand() < 0.5 ? "r2k" : "k2r", pool, rand, id));
    }
    return out;
}

/** Questions for what is due now: missed kana and words come back first */
export function reviewQuestions(progress: Progress, now: number, n: number, rand: () => number): Question[] {
    const out: Question[] = [];
    for (const key of dueKeys(progress, now).slice(0, n)) {
        const id = `r${out.length}`;
        if (key.startsWith("w:")) {
            const w = WORDS.find((x) => "w:" + x.kana === key);
            if (w) out.push(wordQuestion(w, rand, id));
        } else if (KANA_BY_CH.has(key)) {
            out.push(choiceQuestion(key, askable(key) && rand() < 0.5 ? "r2k" : "k2r", KANA.filter((k) => k.script === kanaOf(key).script && k.group === kanaOf(key).group).map((k) => k.ch), rand, id));
        }
    }
    return out;
}

/** After a miss, ask the same thing again a few questions later (at most twice) */
export function requeue(queue: Question[], at: number, q: Question): Question[] {
    if (q.retry >= 2) return queue;
    const copy = { ...q, id: `${q.id}r`, retry: q.retry + 1 };
    const next = [...queue];
    next.splice(Math.min(next.length, at + 4), 0, copy);
    return next;
}
