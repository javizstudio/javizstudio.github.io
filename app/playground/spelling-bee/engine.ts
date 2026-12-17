// Spelling Bee: the game logic, with no React, so the tests can run it.
//   Items (a word and a sentence), UK/US spelling, checking what the child typed, the letter-by-letter diff,
//   spaced repetition (Leitner boxes, like Chinese Top Words) and the choice of words for one round.

export type Item = {
    /** Unique id; for most items it is the word itself */
    id: string;
    /** The word to spell, in UK spelling. For homophone items this is the right answer. */
    word: string;
    /** A short sentence that contains the word (UK spelling) */
    sentence: string;
    /** The word it grows from, for the -ing, -ed and plural levels (used to check the rule) */
    base?: string;
    /** Homophone items: the words to choose from (the answer is one of them) */
    choices?: string[];
};
export type Region = "uk" | "us";

// ---------- UK and US spelling ----------
export const VARIANTS: readonly (readonly [uk: string, us: string])[] = [
    ["colour", "color"],
    ["favourite", "favorite"],
    ["centre", "center"],
    ["neighbour", "neighbor"],
    ["marvellous", "marvelous"],
    ["programme", "program"],
    ["recognise", "recognize"],
    ["criticise", "criticize"],
    ["grey", "gray"],
];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A whole word, not part of a longer word. Apostrophes belong to words (they're, it's). Group 1 is what comes before the word.
 *  (No look-behind, so it also runs in older Safari.) */
export const wordRe = (word: string, flags = "i") => new RegExp(`(^|[^A-Za-z'])${esc(word)}(?![A-Za-z'])`, flags);
/** Replaces the word wherever it stands alone in the text */
export const replaceWord = (text: string, word: string, to: string | ((found: string) => string), flags = "gi") =>
    text.replace(wordRe(word, flags), (found: string, before: string) => before + (typeof to === "string" ? to : to(found.slice(before.length))));
const matchCase = (from: string, to: string) => (from[0] === from[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to);
function swapWords(text: string, pairs: readonly (readonly [string, string])[]): string {
    let out = text;
    for (const [from, to] of pairs) out = replaceWord(out, from, (m) => matchCase(m, to));
    return out;
}
export const toUS = (text: string) => swapWords(text, VARIANTS);
export const toUK = (text: string) =>
    swapWords(
        text,
        VARIANTS.map(([uk, us]) => [us, uk] as const),
    );
export const inRegion = (text: string, region: Region) => (region === "us" ? toUS(text) : text);
/** True when the word is spelled differently in the two regions */
export const hasVariant = (word: string) => VARIANTS.some(([uk]) => uk === word.toLowerCase());

// ---------- the word, the sentence, the blank ----------
export const spellingOf = (item: Item, region: Region) => inRegion(item.word, region);
export const sentenceOf = (item: Item, region: Region) => inRegion(item.sentence, region);
/** The sentence with the word taken out: "The ___ is barking." */
export function blanked(item: Item, region: Region): string {
    return replaceWord(sentenceOf(item, region), spellingOf(item, region), "___", "i");
}
/** The sentence for the bee to read out: a homophone is replaced by "buzz" so the sentence does not give it away */
export function spokenSentence(item: Item, region: Region): string {
    return item.choices ? replaceWord(sentenceOf(item, region), spellingOf(item, region), "buzz", "i") : sentenceOf(item, region);
}
export const isHomophone = (item: Item) => !!item.choices;

// ---------- checking ----------
/** Lower case, curly apostrophes made straight, spaces removed */
export const normalise = (s: string) => s.toLowerCase().replace(/[\u2018\u2019\u02bc`]/g, "'").replace(/\s+/g, "");
/** "right", "other" (right in the other region, so it counts, with a note) or "wrong" */
export function check(typed: string, item: Item, region: Region): "right" | "other" | "wrong" {
    const t = normalise(typed);
    if (!t) return "wrong";
    if (t === normalise(spellingOf(item, region))) return "right";
    const otherRegion: Region = region === "uk" ? "us" : "uk";
    if (t === normalise(spellingOf(item, otherRegion))) return "other";
    return "wrong";
}

// ---------- the letter diff ----------
export type Op = "match" | "sub" | "missing" | "extra" | "swap";
/** One column of the diff. `got` is what was typed (empty when a letter is missing), `want` the right letter (empty when extra). */
export type Cell = { op: Op; got: string; want: string };

/** Aligns what was typed with the right word by edit distance (insert, delete, change, swap two neighbours) */
export function diff(typed: string, target: string): Cell[] {
    const a = normalise(typed);
    const b = normalise(target);
    const n = a.length;
    const m = b.length;
    const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = 0; i <= n; i++) d[i][0] = i;
    for (let j = 0; j <= m; j++) d[0][j] = j;
    const canSwap = (i: number, j: number) => i >= 2 && j >= 2 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && a[i - 1] !== a[i - 2];
    for (let i = 1; i <= n; i++) {
        for (let j = 1; j <= m; j++) {
            let best = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (canSwap(i, j)) best = Math.min(best, d[i - 2][j - 2] + 1);
            d[i][j] = best;
        }
    }
    const cells: Cell[] = [];
    let i = n;
    let j = m;
    while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && d[i][j] === d[i - 1][j - 1]) {
            cells.push({ op: "match", got: a[i - 1], want: b[j - 1] });
            i--;
            j--;
        } else if (canSwap(i, j) && d[i][j] === d[i - 2][j - 2] + 1) {
            cells.push({ op: "swap", got: a[i - 1], want: b[j - 1] }, { op: "swap", got: a[i - 2], want: b[j - 2] });
            i -= 2;
            j -= 2;
        } else if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + 1) {
            cells.push({ op: "sub", got: a[i - 1], want: b[j - 1] });
            i--;
            j--;
        } else if (j > 0 && d[i][j] === d[i][j - 1] + 1) {
            cells.push({ op: "missing", got: "", want: b[j - 1] });
            j--;
        } else {
            cells.push({ op: "extra", got: a[i - 1], want: "" });
            i--;
        }
    }
    return cells.reverse();
}
export const editDistance = (cells: Cell[]) => {
    let swaps = 0;
    let cost = 0;
    for (const c of cells) {
        if (c.op === "swap") swaps++;
        else if (c.op !== "match") cost++;
    }
    return cost + swaps / 2;
};
export const lettersRight = (cells: Cell[]) => cells.filter((c) => c.op === "match").length;
/** A gentle one-line summary of what to fix */
export function describeDiff(cells: Cell[]): string {
    const right = lettersRight(cells);
    const total = cells.filter((c) => c.want).length;
    const missing = cells.filter((c) => c.op === "missing");
    const extra = cells.filter((c) => c.op === "extra");
    const swapped = cells.some((c) => c.op === "swap");
    const subs = cells.filter((c) => c.op === "sub");
    const parts: string[] = [];
    if (missing.length) parts.push(missing.length === 1 ? `a letter is missing (${missing[0].want})` : `${missing.length} letters are missing`);
    if (extra.length) parts.push(extra.length === 1 ? `there is one letter too many (${extra[0].got})` : `there are ${extra.length} letters too many`);
    if (swapped) parts.push("two letters are swapped");
    if (subs.length) parts.push(subs.length === 1 ? `one letter is different (${subs[0].got} should be ${subs[0].want})` : `${subs.length} letters are different`);
    return `${right} of ${total} letters are in the right place: ${parts.join(", and ")}.`;
}

// ---------- hints ----------
/** Hint 1: the number of letters. Hint 2: the first letter. Hint 3: the first two letters. */
export function hintText(target: string, level: number): string {
    const w = target.toLowerCase();
    const shown = Math.max(0, Math.min(level - 1, 2, w.length - 1));
    return w
        .split("")
        .map((ch, i) => (ch === "'" ? "'" : i < shown ? ch : "_"))
        .join(" ");
}

// ---------- spaced repetition (Leitner boxes) ----------
//   A word you spell right the first time moves up a box and comes back later (a new word you know starts in box 2).
//   A word you miss goes back to box 1 and comes back today, a few words later in the same round.
//   A word in box 3 or higher counts as learned.
export const MAX_BOX = 5;
export const LEARNED_BOX = 3;
const DAY = 24 * 60 * 60 * 1000;
/** Days until a word in each box comes back. Box 1 means "again today". */
export const INTERVAL_DAYS = [0, 0, 1, 3, 7, 21] as const;
export type Card = { box: number; due: number };
export type Progress = Record<string, Card>;

export function grade(progress: Progress, id: string, correct: boolean, now: number): Progress {
    const old = progress[id];
    const box = correct ? Math.min(MAX_BOX, (old?.box ?? 1) + 1) : 1;
    return { ...progress, [id]: { box, due: now + INTERVAL_DAYS[box] * DAY } };
}
export const isLearned = (progress: Progress, id: string) => (progress[id]?.box ?? 0) >= LEARNED_BOX;
export const learnedCount = (progress: Progress, items: Item[]) => items.filter((it) => isLearned(progress, it.id)).length;
export const dueItems = (progress: Progress, items: Item[], now: number): Item[] =>
    items.filter((it) => progress[it.id] && progress[it.id].due <= now).sort((a, b) => progress[a.id].due - progress[b.id].due);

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

// ---------- one round ----------
export const SESSION_SIZE = 10;
/** Small levels use every word. Bigger levels use 10: words that are due or new first, then the weakest boxes. */
export function pickSession(items: Item[], progress: Progress, now: number, seed: number, size = SESSION_SIZE): Item[] {
    const rand = rng(seed);
    if (items.length <= size + 2) return shuffle(items, rand);
    const keyed = shuffle(items, rand).map((it) => {
        const card = progress[it.id];
        return { it, box: card?.box ?? 0, later: card && card.due > now ? 1 : 0 };
    });
    keyed.sort((x, y) => x.later - y.later || x.box - y.box);
    return shuffle(
        keyed.slice(0, size).map((k) => k.it),
        rand,
    );
}
/** A review round: the words you have met that are due again, the most overdue first */
export const reviewSession = (progress: Progress, all: Item[], now: number, size = SESSION_SIZE): Item[] => dueItems(progress, all, now).slice(0, size);

/** Where a missed word goes back into the queue: a few words later, so you see it again soon but not straight away */
export const RETRY_GAP = 3;
export function requeue(queue: Item[], at: number, item: Item): Item[] {
    const pos = Math.min(queue.length, at + 1 + RETRY_GAP);
    return [...queue.slice(0, pos), item, ...queue.slice(pos)];
}
/** 3 stars for a clean round, 2 for a few slips (a quarter of the words), otherwise 1 */
export const starsFor = (slips: number, total: number) => (slips === 0 ? 3 : slips <= Math.ceil(total / 4) ? 2 : 1);
