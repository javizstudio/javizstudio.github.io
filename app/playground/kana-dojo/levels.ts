// The 30 levels of Kana Dojo, in 6 worlds. Every level builds the same questions every time (seeded).

import { CONFUSABLES, KANA, rowChars, type Script } from "./kana";
import { askable, choiceQuestion, rng, shuffle, traceQuestion, typeQuestion, typeWordQuestion, wordQuestion, type Question } from "./engine";
import { hasLongVowel, hasSokuon, wordsOf, WORDS, type Word } from "./words";

export type LevelKind = "quiz" | "mix" | "type" | "trace" | "words" | "spot" | "final";
export type Level = {
    id: number;
    world: number;
    title: string;
    blurb: string;
    kind: LevelKind;
    pool: string[];
    count: number;
    words?: Word[];
    /** For look-alike levels: the kana the level is about. The others in the pool are only wrong choices. */
    focus?: string[];
};

export const WORLDS = [
    { id: 0, icon: "⛰️", name: "Hiragana Hills", blurb: "The first 46 sounds of Japanese writing." },
    { id: 1, icon: "🗻", name: "Hiragana Peaks", blurb: "The last rows, and a test of everything so far." },
    { id: 2, icon: "🌊", name: "Katakana Coast", blurb: "The sharp, angular twin of hiragana." },
    { id: 3, icon: "✨", name: "Marks and Blends", blurb: "Dakuten, handakuten and the small ゃ ゅ ょ." },
    { id: 4, icon: "👀", name: "Look-alikes", blurb: "Kana that fool everyone at first." },
    { id: 5, icon: "📖", name: "Real Words", blurb: "Double consonants, long vowels and real words." },
];

const rows = (ids: string[], script: Script) => ids.flatMap((id) => rowChars(id, script));
const allBasic = (script: Script) => KANA.filter((k) => k.group === "basic" && k.script === script).map((k) => k.ch);
const lookalikes = CONFUSABLES.flatMap((c) => [...c.chars, ...c.extras]).filter((c, i, a) => a.indexOf(c) === i);
const spot = (id: string) => {
    const c = CONFUSABLES.find((x) => x.id === id)!;
    return { pool: [...c.chars, ...c.extras], chars: c.chars };
};

export const LEVELS: Level[] = [
    { id: 1, world: 0, title: "The vowels", blurb: "あ い う え お", kind: "quiz", pool: rows(["a"], "hira"), count: 10 },
    { id: 2, world: 0, title: "The k row", blurb: "か き く け こ", kind: "quiz", pool: rows(["k"], "hira"), count: 10 },
    { id: 3, world: 0, title: "The s row", blurb: "さ し す せ そ", kind: "quiz", pool: rows(["s"], "hira"), count: 10 },
    { id: 4, world: 0, title: "The t row", blurb: "た ち つ て と", kind: "quiz", pool: rows(["t"], "hira"), count: 10 },
    { id: 5, world: 0, title: "Draw the n row", blurb: "Trace な に ぬ ね の stroke by stroke", kind: "trace", pool: rows(["n"], "hira"), count: 5 },
    { id: 6, world: 0, title: "The h row", blurb: "は ひ ふ へ ほ", kind: "quiz", pool: rows(["h"], "hira"), count: 10 },
    { id: 7, world: 0, title: "The m and y rows", blurb: "ま み む め も and や ゆ よ", kind: "quiz", pool: rows(["m", "y"], "hira"), count: 10 },
    { id: 8, world: 1, title: "The r row, わ and ん", blurb: "ら り る れ ろ わ を ん", kind: "quiz", pool: rows(["r", "w"], "hira"), count: 10 },
    { id: 9, world: 1, title: "Hiragana test", blurb: "All 46, with some typing", kind: "mix", pool: allBasic("hira"), count: 10 },
    { id: 10, world: 2, title: "ア and カ rows", blurb: "ア イ ウ エ オ カ キ ク ケ コ", kind: "quiz", pool: rows(["a", "k"], "kata"), count: 10 },
    { id: 11, world: 2, title: "サ and タ rows", blurb: "サ シ ス セ ソ タ チ ツ テ ト", kind: "quiz", pool: rows(["s", "t"], "kata"), count: 10 },
    { id: 12, world: 2, title: "ナ and ハ rows", blurb: "ナ ニ ヌ ネ ノ ハ ヒ フ ヘ ホ", kind: "quiz", pool: rows(["n", "h"], "kata"), count: 10 },
    { id: 13, world: 2, title: "マ and ヤ rows", blurb: "マ ミ ム メ モ ヤ ユ ヨ", kind: "quiz", pool: rows(["m", "y"], "kata"), count: 10 },
    { id: 14, world: 2, title: "ラ row, ワ and ン", blurb: "ラ リ ル レ ロ ワ ヲ ン", kind: "quiz", pool: rows(["r", "w"], "kata"), count: 10 },
    { id: 15, world: 2, title: "Draw katakana", blurb: "Trace ア イ ウ カ サ", kind: "trace", pool: ["ア", "イ", "ウ", "カ", "サ"], count: 5 },
    { id: 16, world: 2, title: "Katakana test", blurb: "All 46, with some typing", kind: "mix", pool: allBasic("kata"), count: 10 },
    { id: 17, world: 3, title: "Dakuten in hiragana", blurb: "が ざ だ ば and ぱ: two ticks or a circle change the sound", kind: "quiz", pool: rows(["g", "z", "d", "b", "p"], "hira"), count: 10 },
    { id: 18, world: 3, title: "Dakuten in katakana", blurb: "ガ ザ ダ バ パ", kind: "mix", pool: rows(["g", "z", "d", "b", "p"], "kata"), count: 10 },
    { id: 19, world: 3, title: "Blends in hiragana", blurb: "きゃ しゅ ちょ にゃ ひゅ みょ…", kind: "quiz", pool: rows(["ky", "sh", "ch", "ny", "hy", "my", "ry", "gy", "j", "by", "py"], "hira"), count: 10 },
    { id: 20, world: 3, title: "Blends in katakana", blurb: "キャ シュ チョ ニャ ヒュ ミョ…", kind: "mix", pool: rows(["ky", "sh", "ch", "ny", "hy", "my", "ry", "gy", "j", "by", "py"], "kata"), count: 10 },
    { id: 21, world: 4, title: "シ or ツ?", blurb: "Look at the angle of the strokes", kind: "spot", ...spotLevel("shi-tsu"), count: 10 },
    { id: 22, world: 4, title: "ソ or ン?", blurb: "Look at where the long stroke starts", kind: "spot", ...spotLevel("so-n"), count: 10 },
    { id: 23, world: 4, title: "ぬ or め?", blurb: "Is there a loop at the end?", kind: "spot", ...spotLevel("nu-me"), count: 10 },
    { id: 24, world: 4, title: "わ, ね or れ?", blurb: "Three kana with one tall stroke", kind: "spot", ...spotLevel("wa-ne-re"), count: 10 },
    { id: 25, world: 4, title: "る or ろ?", blurb: "Closed loop or open curve", kind: "spot", ...spotLevel("ru-ro"), count: 10 },
    { id: 26, world: 4, title: "さ or ち?", blurb: "Where does the bar sit?", kind: "spot", ...spotLevel("sa-chi"), count: 10 },
    { id: 27, world: 5, title: "Small っ", blurb: "A tiny っ doubles the next consonant: きって = kitte", kind: "type", pool: [], count: 10, words: WORDS.filter(hasSokuon) },
    { id: 28, world: 5, title: "Long vowels", blurb: "ー in katakana, おう and えい in hiragana", kind: "type", pool: [], count: 10, words: WORDS.filter((w) => hasLongVowel(w) && !hasSokuon(w)) },
    { id: 29, world: 5, title: "Read the words", blurb: "Hiragana and katakana words: what do they mean?", kind: "words", pool: [], count: 10, words: WORDS },
    { id: 30, world: 5, title: "Final test", blurb: "Words, typing and look-alikes", kind: "final", pool: lookalikes, count: 10, words: WORDS },
];

function spotLevel(id: string) {
    const s = spot(id);
    return { pool: s.pool, focus: s.chars };
}

/** The questions of a level. The same list every time. */
export function buildQuestions(level: Level): Question[] {
    const rand = rng(7000 + level.id);
    const id = (i: number) => `L${level.id}q${i}`;
    const out: Question[] = [];
    const n = level.count;
    const sampleWords = (list: Word[], k: number) => shuffle(list, rand).slice(0, k);
    switch (level.kind) {
        case "quiz": {
            const order = shuffle(level.pool, rand);
            for (let i = 0; i < n; i++) {
                const ch = order[i % order.length];
                out.push(choiceQuestion(ch, i % 2 === 1 && askable(ch) ? "r2k" : "k2r", level.pool, rand, id(i)));
            }
            break;
        }
        case "mix": {
            const order = shuffle(level.pool, rand);
            for (let i = 0; i < n; i++) {
                const ch = order[i % order.length];
                if (i % 5 >= 3 && askable(ch)) out.push(typeQuestion(ch, id(i)));
                else out.push(choiceQuestion(ch, i % 2 === 1 && askable(ch) ? "r2k" : "k2r", level.pool, rand, id(i)));
            }
            break;
        }
        case "trace":
            shuffle(level.pool, rand).slice(0, n).forEach((ch, i) => out.push(traceQuestion(ch, id(i))));
            break;
        case "type":
            sampleWords(level.words ?? [], n).forEach((w, i) => out.push(typeWordQuestion(w, id(i))));
            break;
        case "words": {
            const hira = sampleWords(wordsOf("hira"), n / 2);
            const kata = sampleWords(wordsOf("kata"), n / 2);
            for (let i = 0; i < n; i++) out.push(wordQuestion(i % 2 === 0 ? hira[i >> 1] : kata[i >> 1], rand, id(i)));
            break;
        }
        case "spot": {
            const focus = level.focus ?? [];
            for (let i = 0; i < n; i++) {
                const ch = focus[i % focus.length];
                out.push(choiceQuestion(ch, Math.floor(i / focus.length) % 2 === 1 ? "r2k" : "k2r", level.pool, rand, id(i)));
            }
            break;
        }
        case "final": {
            const words = sampleWords(level.words ?? [], 7);
            for (let i = 0; i < 4; i++) out.push(wordQuestion(words[i], rand, id(i)));
            for (let i = 4; i < 7; i++) out.push(typeWordQuestion(words[i], id(i)));
            const marks = shuffle(level.pool, rand);
            for (let i = 7; i < n; i++) out.push(choiceQuestion(marks[i], i % 2 === 1 ? "r2k" : "k2r", level.pool, rand, id(i)));
            break;
        }
    }
    return out;
}

export const levelsOf = (world: number) => LEVELS.filter((l) => l.world === world);
/** A level opens when the one before it has at least one star */
export const isUnlocked = (stars: Record<number, number>, levelId: number) => levelId === 1 || (stars[levelId - 1] ?? 0) >= 1;
export const totalStars = (stars: Record<number, number>) => Object.values(stars).reduce((a, b) => a + b, 0);
