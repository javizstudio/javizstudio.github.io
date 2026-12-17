// The 30 levels, how a round is built, and how answers are checked. Pure functions, no React.
import { mulberry32, pickWeighted, type Memory } from "./koch";
import { CODE, DIGITS, LETTERS, encodeText, tokenize } from "./morse";

export type Mode = "listen" | "flash" | "decode" | "encode" | "send";

export type Level = {
    id: number;
    world: number;
    title: string;
    blurb: string;
    mode: Mode;
    /** Characters (or prosigns like <AR>) to practise. */
    pool: string[];
    /** Whole words or phrases. When set, they are used instead of random groups from the pool. */
    words?: string[];
    /** Characters per item when drawing from the pool. */
    group: number;
    items: number;
    wpm: number;
    /** Overall speed for Farnsworth spacing (lower than wpm). */
    eff?: number;
};

export type Question = {
    mode: Mode;
    /** The source text, prosigns written like <AR>. */
    text: string;
    /** What a person types for listen, flash, decode and send: the text without brackets. */
    label: string;
    /** Dots and dashes with letter and word gaps. */
    morse: string;
    /** The expected answer: the label, or the morse for "encode". */
    answer: string;
    /** The characters being tested, for spaced repetition. */
    chars: string[];
};

export const WORLDS = [
    { title: "First sounds", icon: "👂", blurb: "Six easy letters. Dot is short, dash is long." },
    { title: "Koch start", icon: "⚡", blurb: "Learn fast letters at full speed, one at a time." },
    { title: "The alphabet", icon: "🔤", blurb: "The rest of the letters, then send them yourself." },
    { title: "Numbers", icon: "🔢", blurb: "Every digit has five signs. Spot the pattern." },
    { title: "Words and signs", icon: "📡", blurb: "Short words, punctuation and prosigns like SOS." },
    { title: "Radio operator", icon: "🏅", blurb: "Faster speeds and whole phrases." },
];

const split = (s: string) => [...s];
const P = {
    ET: split("ET"),
    IMAN: split("IMAN"),
    FIRST: split("ETIMAN"),
    KM: split("KM"),
    KMRSU: split("KMRSU"),
    APTLO: split("APTLO"),
    KOCH10: split("KMRSUAPTLO"),
    BCDFGH: split("BCDFGH"),
    JQVWXYZ: split("JQVWXYZ"),
    ALL: split(LETTERS),
    D15: split("12345"),
    D60: split("67890"),
    DIG: split(DIGITS),
    PUN1: split(".,?/'"),
    PUN2: split('-():=+@"'),
    SIGNS: ["<SOS>", "<AR>", "<SK>", "<BT>"],
};
const W1 = ["SOS", "CQ", "SEA", "SUN", "CAT", "MAP", "BOAT", "TREE"];
const W2 = ["HELLO", "MORSE", "LIGHT", "RADIO", "SHIP", "WAVE", "CODE", "STAR"];
const SENT = ["SEND HELP", "RADIO CHECK", "SEE YOU SOON", "ALL IS WELL", "ROOM 42", "AT 9.30", "COME BACK", "HELLO WORLD"];

type Row = [world: number, title: string, blurb: string, mode: Mode, pool: string[], group: number, items: number, wpm: number, eff?: number, words?: string[]];
const ROWS: Row[] = [
    [0, "Meet E and T", "E is one dot. T is one dash. Read them.", "decode", P.ET, 1, 6, 10],
    [0, "Hear E and T", "Listen to the two shortest letters.", "listen", P.ET, 1, 6, 10],
    [0, "I, M, A and N", "Each one has two signs.", "decode", P.IMAN, 1, 8, 10],
    [0, "Six letters by ear", "E T I M A N, no dots and dashes shown.", "listen", P.FIRST, 1, 8, 10],
    [0, "Write it in Morse", "Build the dots and dashes yourself.", "encode", P.FIRST, 1, 6, 10],
    [1, "K and M", "The first two Koch letters, at full speed.", "listen", P.KM, 1, 8, 18, 10],
    [1, "K M R S U", "Three new letters. Hear the rhythm, not the dots.", "listen", P.KMRSU, 1, 8, 18, 12],
    [1, "Flash K M R S U", "Watch the light. Sound is off.", "flash", P.KMRSU, 1, 8, 15, 10],
    [1, "A P T L O pairs", "Two letters at a time.", "listen", P.APTLO, 2, 8, 18, 12],
    [1, "Tap your first letters", "Tap them on the key.", "send", P.KOCH10, 1, 6, 10],
    [2, "B C D F G H", "Long letters with dashes first.", "decode", P.BCDFGH, 1, 8, 12],
    [2, "Six letters, two at a time", "Listen to pairs.", "listen", P.BCDFGH, 2, 8, 12],
    [2, "J Q V W X Y Z", "The last seven letters.", "decode", P.JQVWXYZ, 1, 8, 12],
    [2, "Flash the odd ones", "Light only. Read J Q V W X Y Z.", "flash", P.JQVWXYZ, 1, 8, 12],
    [2, "Tap any letter", "Send letters with the key.", "send", P.ALL, 1, 8, 10],
    [3, "Digits 1 to 5", "Dots grow: 1 has one dot, 5 has five.", "decode", P.D15, 1, 8, 10],
    [3, "Digits 6 to 0", "Now the dashes take over.", "decode", P.D60, 1, 8, 10],
    [3, "Hear the digits", "Pairs of digits by ear.", "listen", P.DIG, 2, 8, 12],
    [3, "Write digits", "Build the signs for two digits.", "encode", P.DIG, 2, 6, 10],
    [3, "Tap digits", "Send two digits on the key.", "send", P.DIG, 2, 6, 10],
    [4, "Short words", "Read whole words in dots and dashes.", "decode", [], 1, 6, 10, undefined, W1],
    [4, "Words by ear", "Listen to short words.", "listen", [], 1, 6, 12, undefined, W1],
    [4, "Words in light", "Words as flashes.", "flash", [], 1, 6, 10, undefined, W2],
    [4, "Prosigns", "SOS, AR, SK and BT are sent as one run. Type their letters.", "listen", P.SIGNS, 1, 8, 12],
    [4, "Punctuation by ear", ". , ? / and the apostrophe.", "listen", P.PUN1, 1, 8, 10],
    [4, "More punctuation", "Dash, brackets, colon, equals, plus, at sign and quote.", "decode", P.PUN2, 1, 8, 10],
    [5, "Faster words", "Fifteen words per minute, a little pause between letters.", "listen", [], 1, 6, 15, 12, W2],
    [5, "Tap words", "Send whole words on the key.", "send", [], 1, 5, 12, undefined, W1],
    [5, "Encode phrases", "Write full phrases in Morse.", "encode", [], 1, 4, 12, undefined, SENT.slice(0, 4)],
    [5, "Radio operator", "Twenty words per minute, with some Farnsworth spacing.", "listen", [], 1, 6, 20, 15, SENT],
];

export const LEVELS: Level[] = ROWS.map(([world, title, blurb, mode, pool, group, items, wpm, eff, words], i) => ({
    id: i + 1,
    world,
    title,
    blurb,
    mode,
    pool,
    words,
    group,
    items,
    wpm,
    eff,
}));

// ---------- rounds ----------

const labelOf = (text: string) => tokenize(text).map((w) => w.map((t) => t.label).join("")).join(" ");
const charsOf = (text: string) => tokenize(text).flatMap((w) => w.map((t) => (t.label.length > 1 ? `<${t.label}>` : t.label)));

/** Builds the questions for one play of a level. Same seed and memory give the same round. */
export function makeRound(level: Level, seed: number, mem: Memory = {}): Question[] {
    const rng = mulberry32(seed);
    const out: Question[] = [];
    let last = "";
    for (let i = 0; i < level.items; i++) {
        let text = "";
        if (level.words) {
            do text = level.words[Math.floor(rng() * level.words.length)];
            while (text === last && level.words.length > 1);
        } else {
            for (let g = 0; g < level.group; g++) text += pickWeighted(level.pool, mem, rng);
        }
        last = text;
        const label = labelOf(text);
        const morse = encodeText(text);
        out.push({ mode: level.mode, text, label, morse, answer: level.mode === "encode" ? morse : label, chars: charsOf(text) });
    }
    return out;
}

/** Makes typed dots and dashes comparable: one space between signs, " / " between words. */
export function normMorse(s: string): string {
    return s
        .replace(/[·•]/g, ".")
        .replace(/[−–—_]/g, "-")
        .replace(/[^.\-/\s]/g, "")
        .replace(/\s*\/\s*/g, " / ")
        .replace(/\s+/g, " ")
        .trim();
}

export const normText = (s: string) => s.toUpperCase().replace(/[<>]/g, "").replace(/\s+/g, " ").trim();

export function check(q: Question, input: string): boolean {
    return q.mode === "encode" ? normMorse(input) === q.answer : normText(input) === q.answer;
}

/** The characters of the question that went wrong, for spaced repetition. */
export function missedChars(q: Question, input: string): string[] {
    if (check(q, input)) return [];
    if (q.mode === "encode" || q.mode === "send" || q.label.includes(" ")) return q.chars;
    const a = normText(input);
    return q.chars.filter((_, i) => a[i] !== q.label[i]);
}

export const PASS_RATIO = 0.7;
export const TWO_STARS_RATIO = 0.8;

export function starsFor(correct: number, total: number): number {
    if (!total) return 0;
    if (correct === total) return 3;
    if (correct / total >= TWO_STARS_RATIO) return 2;
    if (correct / total >= PASS_RATIO) return 1;
    return 0;
}

export function levelResult(questions: Question[], answers: string[]) {
    const correct = questions.filter((q, i) => check(q, answers[i] ?? "")).length;
    const stars = starsFor(correct, questions.length);
    return { correct, total: questions.length, stars, passed: stars > 0 };
}

/** Level 1 is open. Every other level opens after the one before earns a star. */
export const isUnlocked = (stars: Record<string, number>, id: number) => id === 1 || (stars[String(id - 1)] ?? 0) > 0;

/** Every sign the levels use must exist in the table. */
export const poolIsKnown = (level: Level) => level.pool.every((p) => (p.startsWith("<") ? tokenize(p).length === 1 : CODE[p] !== undefined));
