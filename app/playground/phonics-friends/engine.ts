// Phonics Friends engine: splitting words into sounds, building questions, and checking answers. No React in here.
import { GRAPHEMES, GRAPHEME_BY_ID, LEVELS, TRICKY_WORDS, WORDS, soundKey, taughtAt, trickyAt, type Level, type SentenceItem } from "./data";

// ---------- randomness (seeded, so tests are repeatable) ----------
export function rngFrom(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export type Rng = () => number;

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// ---------- sounds in words ----------
/** Split a spelled word into sounds, longest sound first. Returns null when it cannot be done with the given sounds. */
export function segment(word: string, sounds: readonly string[]): string[] | null {
    if (word === "") return [];
    const ordered = [...sounds].sort((a, b) => b.length - a.length);
    for (const g of ordered) {
        if (word.startsWith(g)) {
            const rest = segment(word.slice(g.length), sounds);
            if (rest) return [g, ...rest];
        }
    }
    return null;
}

/** A dot goes under a single letter, a line under two or more letters that make one sound. */
export const markFor = (g: string): "dot" | "line" => (g.length === 1 ? "dot" : "line");

export const partsOfWord = (word: string): string[] => WORDS[word]?.parts ?? [];

export const levelIndex = (id: string) => LEVELS.findIndex((l) => l.id === id);

/** Every sound of the word has been taught by the time the level is reached. */
export function isDecodable(parts: readonly string[], taught: readonly string[]): boolean {
    return parts.every((p) => taught.includes(p));
}

export const isTricky = (word: string) => TRICKY_WORDS.includes(word);

// ---------- questions ----------
export type Pos = "start" | "middle" | "end";
export type Tile = { id: number; g: string };

export type Question =
    | { kind: "letter"; grapheme: string; word: string; pos: Pos; options: string[]; answer: number }
    | { kind: "picture"; grapheme: string; options: string[]; answer: number }
    | { kind: "blend"; word: string; parts: string[]; options: string[]; answer: number }
    | { kind: "build"; word: string; parts: string[]; tiles: Tile[] }
    | { kind: "tricky"; word: string; options: string[]; answer: number }
    | { kind: "sentence"; item: SentenceItem };

export function positionOf(parts: readonly string[], g: string): Pos {
    if (parts[0] === g) return "start";
    if (parts[parts.length - 1] === g) return "end";
    return "middle";
}

const pickN = <T>(pool: readonly T[], n: number, rng: Rng): T[] => shuffle(pool, rng).slice(0, n);

function letterQuestion(g: string, taught: readonly string[], rng: Rng): Question {
    const info = GRAPHEME_BY_ID[g];
    const blocked = new Set(info.kwParts.map(soundKey));
    const pool = taught.filter((x) => !blocked.has(soundKey(x)));
    const options = shuffle([g, ...pickN(pool, 2, rng)], rng);
    return { kind: "letter", grapheme: g, word: info.kw, pos: positionOf(info.kwParts, g), options, answer: options.indexOf(g) };
}

function pictureQuestion(g: string, taught: readonly string[], rng: Rng): Question {
    const key = soundKey(g);
    const pool = taught
        .filter((x) => x !== g)
        .map((x) => GRAPHEME_BY_ID[x])
        .filter((x) => !x.kwParts.some((p) => soundKey(p) === key))
        .map((x) => x.kw);
    const unique = [...new Set(pool)];
    const options = shuffle([GRAPHEME_BY_ID[g].kw, ...pickN(unique, 2, rng)], rng);
    return { kind: "picture", grapheme: g, options, answer: options.indexOf(GRAPHEME_BY_ID[g].kw) };
}

function blendQuestion(word: string, pool: readonly string[], rng: Rng): Question {
    const others = pool.filter((w) => w !== word);
    const options = shuffle([word, ...pickN(others, 2, rng)], rng);
    return { kind: "blend", word, parts: partsOfWord(word), options, answer: options.indexOf(word) };
}

/** Extra tiles for the build board: the pieces of single-letter splits ("s" and "h" for sh) come first, they are the likely mistakes. */
function buildQuestion(word: string, taught: readonly string[], rng: Rng): Question {
    const parts = partsOfWord(word);
    const lure: string[] = [];
    for (const p of parts) if (p.length > 1) for (const ch of p) if (taught.includes(ch) && !parts.includes(ch) && !lure.includes(ch)) lure.push(ch);
    const rest = taught.filter((g) => !parts.includes(g) && !lure.includes(g));
    const extras = [...lure.slice(0, 2), ...pickN(rest, Math.max(0, 2 - Math.min(2, lure.length)), rng)].slice(0, 2);
    const tiles = shuffle([...parts, ...extras], rng).map((g, id) => ({ id, g }));
    return { kind: "build", word, parts, tiles };
}

function trickyQuestion(word: string, known: readonly string[], rng: Rng): Question {
    const others = known.filter((w) => w !== word);
    const options = shuffle([word, ...pickN(others, 2, rng)], rng);
    return { kind: "tricky", word, options, answer: options.indexOf(word) };
}

export const ROUND_MAX = 10;

export function makeQuestions(level: Level, seed: number): Question[] {
    const rng = rngFrom(seed);
    const idx = levelIndex(level.id);
    const taught = taughtAt(idx);
    if (level.kind === "letters") {
        const teach = shuffle(level.teach ?? [], rng);
        const first = teach.map((g, i) => (i % 2 === 0 ? letterQuestion(g, taught, rng) : pictureQuestion(g, taught, rng)));
        const second = teach.map((g, i) => (i % 2 === 0 ? pictureQuestion(g, taught, rng) : letterQuestion(g, taught, rng)));
        return [...first, ...shuffle(second, rng)].slice(0, ROUND_MAX);
    }
    if (level.kind === "blend") {
        const words = level.words ?? [];
        return shuffle(words, rng).slice(0, 8).map((w) => blendQuestion(w, words, rng));
    }
    if (level.kind === "build") return shuffle(level.words ?? [], rng).slice(0, 6).map((w) => buildQuestion(w, taught, rng));
    if (level.kind === "tricky") {
        const known = trickyAt(idx);
        return shuffle(level.tricky ?? [], rng).slice(0, 8).map((w) => trickyQuestion(w, known, rng));
    }
    return shuffle(level.sentences ?? [], rng).map((item) => ({ kind: "sentence" as const, item }));
}

// ---------- checking answers ----------
/** Picking an option (letter, picture or word card). */
export function isRightChoice(q: Question, pick: number): boolean {
    if (q.kind === "letter" || q.kind === "picture" || q.kind === "blend" || q.kind === "tricky") return pick === q.answer;
    return false;
}

/** Answering a sentence question. */
export function isRightYesNo(q: Question, yes: boolean): boolean {
    return q.kind === "sentence" && q.item.answer === yes;
}

// build board: boxes[i] holds the id of the tile in box i, or null
export const emptyBoxes = (q: Extract<Question, { kind: "build" }>): (number | null)[] => q.parts.map(() => null);

export function placeTile(boxes: readonly (number | null)[], tileId: number, box: number): (number | null)[] {
    const next = boxes.map((b) => (b === tileId ? null : b));
    next[box] = tileId; // a tile that was already in this box goes back to the bank
    return next;
}
export const removeTile = (boxes: readonly (number | null)[], tileId: number): (number | null)[] => boxes.map((b) => (b === tileId ? null : b));
export const firstEmpty = (boxes: readonly (number | null)[]): number => boxes.indexOf(null);
export const isFull = (boxes: readonly (number | null)[]) => boxes.every((b) => b !== null);

export function placedSounds(q: Extract<Question, { kind: "build" }>, boxes: readonly (number | null)[]): (string | null)[] {
    return boxes.map((b) => (b === null ? null : (q.tiles.find((t) => t.id === b)?.g ?? null)));
}

export function isBuiltRight(q: Extract<Question, { kind: "build" }>, boxes: readonly (number | null)[]): boolean {
    const got = placedSounds(q, boxes);
    return got.length === q.parts.length && got.every((g, i) => g === q.parts[i]);
}

// ---------- blend buttons ----------
export type BlendState = { tapped: number };
/** The child taps the sound buttons from left to right. Returns the new state, or the same one when the wrong button was tapped. */
export function tapSound(state: BlendState, index: number, total: number): BlendState {
    if (state.tapped >= total) return state;
    return index === state.tapped ? { tapped: state.tapped + 1 } : state;
}
export const blendDone = (state: BlendState, total: number) => state.tapped >= total;

// ---------- sentences ----------
export const wordsOfSentence = (text: string): string[] => text.split(/\s+/).filter(Boolean);
export const cleanWord = (w: string) => w.replace(/[^A-Za-z']/g, "").toLowerCase();

/** Lay sentence words out in rows. Each word is as wide as its letters need, never narrower than a big tap target. */
export function layoutWords(words: readonly string[], maxWidth: number, gap = 14, charW = 34, pad = 40, minW = 96) {
    const rows: { word: string; x: number; row: number; w: number }[] = [];
    let x = 0;
    let row = 0;
    for (const word of words) {
        const w = Math.max(minW, word.length * charW + pad);
        if (x > 0 && x + w > maxWidth) {
            row++;
            x = 0;
        }
        rows.push({ word, x, row, w });
        x += w + gap;
    }
    return { cells: rows, rows: row + 1 };
}

// ---------- stars ----------
export function starsFor(firstTry: number, total: number): number {
    if (total <= 0) return 1;
    if (firstTry >= total) return 3;
    return firstTry / total >= 0.7 ? 2 : 1;
}

export const ALL_SOUND_IDS = GRAPHEMES.map((g) => g.g);
