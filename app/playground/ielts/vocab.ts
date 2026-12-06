// Learning words: spaced repetition (a Leitner box system) and the quiz questions.
import { WORDS, type Word } from "./words";
import type { Norm } from "./check";

export type Rng = () => number;
export const rng = (seed: number): Rng => {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};
const int = (r: Rng, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
export function shuffle<T>(r: Rng, xs: readonly T[]): T[] {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// ---------- questions (shared by quizzes, drills and spelling) ----------
/** One piece of audio: who says it (0 or 1, two different voices) and what. */
export type Part = { text: string; voice: 0 | 1 };

export type Item = {
    id: string;
    kind: "choice" | "type";
    prompt: string;
    /** Played when the question appears */
    audio?: Part[];
    options?: string[];
    correct?: number;
    norm?: Norm;
    answers?: string[];
    /** Shown after the answer */
    explain: string;
};

// ---------- spaced repetition ----------
export type Card = { box: number; due: number };
export type Srs = Record<string, Card>;
/** Days until a card comes back, by box. Box 0 means "again, soon". */
export const INTERVAL_DAYS = [0, 1, 3, 7, 14];
export const DAY = 86_400_000;
export const MAX_BOX = INTERVAL_DAYS.length - 1;

/** Record that you knew a word (it moves up a box) or not (back to box 0). */
export function review(srs: Srs, word: string, knew: boolean, now: number): Srs {
    const box = knew ? Math.min(MAX_BOX, (srs[word]?.box ?? -1) + 1) : 0;
    return { ...srs, [word]: { box, due: now + INTERVAL_DAYS[box] * DAY } };
}
/** Words you have seen that are ready to review, the most overdue first. */
export const dueWords = (srs: Srs, words: Word[], now: number) =>
    words
        .filter((w) => srs[w.w] && srs[w.w].due <= now)
        .sort((a, b) => srs[a.w].due - srs[b.w].due);
export const newWords = (srs: Srs, words: Word[]) => words.filter((w) => !srs[w.w]);
export const progressOf = (srs: Srs, words: Word[]) => ({
    total: words.length,
    seen: words.filter((w) => srs[w.w]).length,
    learned: words.filter((w) => (srs[w.w]?.box ?? 0) >= 2).length,
    mastered: words.filter((w) => srs[w.w]?.box === MAX_BOX).length,
});

// ---------- quiz questions ----------
/** Wrong choices for a word: the same kind of word, from the same topic first. */
function distractors(r: Rng, word: Word, n: number): Word[] {
    const others = WORDS.filter((x) => x.w !== word.w);
    const rank = (x: Word) => (x.topic === word.topic ? 0 : 2) + (x.pos === word.pos ? 0 : 1);
    return shuffle(r, others)
        .sort((a, b) => rank(a) - rank(b))
        .slice(0, n);
}

function withCorrect<T>(r: Rng, correct: T, wrong: T[]): { options: T[]; correct: number } {
    const options = shuffle(r, [correct, ...wrong]);
    return { options, correct: options.indexOf(correct) };
}

/** The example sentence with the word replaced by a gap. */
export const gapSentence = (w: Word) => w.ex.replace(new RegExp(`\\b${w.w.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}\\b`, "i"), "_____");

export type QuizKind = "meaning" | "word" | "gap" | "listen";

export function quizItem(r: Rng, word: Word, kind: QuizKind): Item {
    const wrong = distractors(r, word, 3);
    if (kind === "word") {
        const o = withCorrect(r, word.w, wrong.map((x) => x.w));
        return { id: `word:${word.w}`, kind: "choice", prompt: `Which word means: "${word.def}"?`, ...o, explain: `${word.w} (${word.pos}): ${word.def}.` };
    }
    if (kind === "gap") {
        const o = withCorrect(r, word.w, wrong.map((x) => x.w));
        return { id: `gap:${word.w}`, kind: "choice", prompt: gapSentence(word), ...o, explain: `${word.ex}` };
    }
    const o = withCorrect(r, word.def, wrong.map((x) => x.def));
    if (kind === "listen") {
        return { id: `listen:${word.w}`, kind: "choice", prompt: "Listen. What does the word mean?", audio: [{ text: word.w, voice: 0 }], ...o, explain: `${word.w} (${word.pos}): ${word.def}.` };
    }
    return { id: `meaning:${word.w}`, kind: "choice", prompt: `What does "${word.w}" mean?`, ...o, explain: `${word.w} (${word.pos}): ${word.def}.` };
}

/** Hear a word and type it. */
export function spellItem(word: Word): Item {
    return { id: `spell:${word.w}`, kind: "type", prompt: "Listen and type the word.", audio: [{ text: word.w, voice: 0 }], norm: "letters", answers: [word.w], explain: `The word is "${word.w}": ${word.def}.` };
}

const KINDS: QuizKind[] = ["meaning", "word", "gap", "listen"];
/** A quiz of n questions about the given words, mixing the four kinds. Words you find hard can be listed first. */
export function makeQuiz(words: Word[], n: number, r: Rng): Item[] {
    const pool = shuffle(r, words).slice(0, n);
    while (pool.length < n && words.length) pool.push(words[int(r, 0, words.length - 1)]);
    return pool.map((w, i) => quizItem(r, w, KINDS[(i + int(r, 0, 3)) % KINDS.length]));
}
