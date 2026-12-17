// Maths for Singapore Primary 1: question generators (no React here, so the tests can run them).
// Topics follow the MOE 2021 Primary 1 syllabus: numbers to 100, addition and subtraction, multiplication within 40
// and division within 20, time, length, money, 2D shapes and picture graphs.
// Every generator takes a random number function and a difficulty 1 to 3, and returns one question.

export type Rng = () => number;

/** A small seeded random number generator (the same seed always gives the same questions). */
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

export type ShapeName = "circle" | "square" | "rectangle" | "triangle" | "half circle" | "quarter circle";
export type Piece = { shape: ShapeName; x: number; y: number; w: number; h: number; fill: string };

/** What the screen draws for a question. */
export type Visual =
    | { t: "objects"; emoji: string; n: number; perRow: number; crossed?: number }
    | { t: "sets"; sets: { emoji: string; n: number }[]; between: string }
    | { t: "groups"; emoji: string; groups: number; each: number }
    | { t: "blocks"; tens: number; ones: number }
    | { t: "bond"; whole: number | null; a: number | null; b: number | null }
    | { t: "model"; rows: { label: string; segs: { text: string; len: number; unknown?: boolean }[]; bracket?: string }[] }
    | { t: "vertical"; a: number; b: number; op: "+" | "−" }
    | { t: "sequence"; items: (number | null)[] }
    | { t: "row"; items: string[] }
    | { t: "clock"; h: number; m: number }
    | { t: "coins"; items: string[] }
    | { t: "pair"; a: Visual; b: Visual; labels: [string, string] }
    | { t: "ruler"; cm: number }
    | { t: "bars"; items: { label: string; cm: number }[]; showCm: boolean }
    | { t: "shape"; name: ShapeName }
    | { t: "figure"; pieces: Piece[] }
    | { t: "graph"; rows: { emoji: string; n: number }[] }
    | { t: "big"; text: string };

export type Choice = { text?: string; visual?: Visual };
export type Answer = { kind: "number"; value: number; unit?: "cm" | "¢" | "$" } | { kind: "choice"; choices: Choice[]; correct: number };

export type Question = {
    gen: string;
    prompt: string;
    visual?: Visual;
    answer: Answer;
    /** Shown after a wrong answer */
    explain: string;
    /** For tests: the sum behind a number answer, like "12+5" */
    expr?: string;
};

export type Gen = (r: Rng, d: number) => Question;

// ---------- helpers ----------
const int = (r: Rng, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const pick = <T,>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
function shuffle<T>(r: Rng, xs: readonly T[]): T[] {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

const EMOJI = ["🍎", "🐟", "🐥", "🎈", "⭐", "🚗", "🌸", "🐱", "🍪", "⚽"];
const NAMES = ["Ali", "Mei Ling", "Raj", "Siti", "Wei Jie", "Aisha", "Ben", "Kai"];
const ITEMS = ["marbles", "stickers", "apples", "stamps", "cards", "balloons", "sweets"];

/** Text choices: the right one is at a random place. */
function textChoice(r: Rng, correct: string, wrong: string[], n = 4): Answer {
    const others = [...new Set(wrong)].filter((w) => w !== correct);
    const all = shuffle(r, [correct, ...shuffle(r, others).slice(0, n - 1)]);
    return { kind: "choice", choices: all.map((text) => ({ text })), correct: all.indexOf(correct) };
}

/** Number choices that are close to the answer, so guessing is not easy. */
function numChoice(r: Rng, ans: number, lo: number, hi: number, n = 4, show: (x: number) => string = String): Answer {
    const near = shuffle(r, [ans - 1, ans + 1, ans - 2, ans + 2, ans - 10, ans + 10]).filter((v) => v >= lo && v <= hi && v !== ans);
    const rest = shuffle(r, Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)).filter((v) => v !== ans && !near.includes(v));
    const wrong = [...near, ...rest].slice(0, Math.min(n, hi - lo + 1) - 1);
    return textChoice(r, show(ans), wrong.map(show), n);
}

const num = (value: number, unit?: "cm" | "¢" | "$"): Answer => ({ kind: "number", value, unit });

const two = (n: number) => (n < 10 ? `0${n}` : String(n));
export const timeText = (h: number, m: number) => `${h}:${two(m)}`;

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
/** 0 to 100 in words: 47 is "forty-seven" */
export function words(n: number): string {
    if (n === 100) return "one hundred";
    if (n < 20) return ONES[n];
    return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
}

const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th"];
export const ORDINAL_WORDS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
export const ordinalSay = (i: number) => ORDINAL_WORDS[i];

// ---------- 1. Counting and place value ----------
const count: Gen = (r, d) => {
    const n = d === 1 ? int(r, 3, 10) : d === 2 ? int(r, 11, 20) : int(r, 21, 100);
    const emoji = pick(r, EMOJI);
    const visual: Visual = { t: "objects", emoji, n, perRow: d === 3 ? 10 : 5 };
    return {
        gen: "count",
        prompt: "How many are there?",
        visual,
        answer: d === 1 ? numChoice(r, n, 1, 12) : num(n),
        explain: d === 3 ? `Count the rows of ten, then the ones left: there are ${n}.` : `Count them one by one. There are ${n}.`,
    };
};

const placeValue: Gen = (r, d) => {
    const tens = int(r, 1, d === 1 ? 5 : 9);
    const ones = int(r, 0, 9);
    const n = tens * 10 + ones;
    if (r() < 0.5) return { gen: "placeValue", prompt: "What number is shown?", visual: { t: "blocks", tens, ones }, answer: num(n), explain: `${tens} tens is ${tens * 10}. ${ones} ones more makes ${n}.` };
    const label = (t: number, o: number) => `${t} ${t === 1 ? "ten" : "tens"} ${o} ${o === 1 ? "one" : "ones"}`;
    return {
        gen: "placeValue",
        prompt: `${n} is how many tens and ones?`,
        answer: textChoice(r, label(tens, ones), [label(ones, tens), label(tens, (ones + 1) % 10), label(Math.max(1, tens - 1), ones), label(tens + 1, ones)].filter((x) => x !== label(tens, ones))),
        explain: `${n} has ${tens} ${tens === 1 ? "ten" : "tens"} and ${ones} ${ones === 1 ? "one" : "ones"}.`,
    };
};

const numberWords: Gen = (r, d) => {
    const n = d === 1 ? int(r, 1, 20) : int(r, 11, 99);
    const wrong = [n + 1, n - 1];
    if (n >= 13 && n <= 19) wrong.push((n - 10) * 10); // "fourteen" and "forty" sound alike
    if (n >= 20 && n % 10 === 0 && n <= 90) wrong.push(n / 10 + 10);
    if (n > 20 && n % 11 !== 0 && n % 10 !== 0) wrong.push((n % 10) * 10 + Math.floor(n / 10)); // digits swapped
    wrong.push(n > 10 ? n - 10 : n + 10);
    const ok = wrong.filter((x) => x >= 1 && x <= 100 && x !== n);
    if (r() < 0.5) return { gen: "numberWords", prompt: "Which number is this?", visual: { t: "big", text: words(n) }, answer: textChoice(r, String(n), ok.map(String)), explain: `${words(n)} is written ${n}.` };
    return { gen: "numberWords", prompt: "How do we say this number?", visual: { t: "big", text: String(n) }, answer: textChoice(r, words(n), ok.map(words)), explain: `${n} is said ${words(n)}.` };
};

// ---------- 2. Comparing and ordering ----------
const compareSets: Gen = (r, d) => {
    const hi = d === 1 ? 8 : d === 2 ? 14 : 20;
    const a = int(r, 1, hi);
    let b = int(r, 1, hi);
    if (d < 3 && b === a) b = a === hi ? a - 1 : a + 1;
    const [e1, e2] = shuffle(r, EMOJI);
    const more = r() < 0.5;
    const right = more ? (a > b ? 0 : a < b ? 1 : 2) : a < b ? 0 : a > b ? 1 : 2;
    const labels = ["The left group", "The right group", "Both are the same"];
    return {
        gen: "compareSets",
        prompt: more ? "Which group has more?" : "Which group has fewer?",
        visual: { t: "pair", a: { t: "objects", emoji: e1, n: a, perRow: 5 }, b: { t: "objects", emoji: e2, n: b, perRow: 5 }, labels: ["Left", "Right"] },
        answer: { kind: "choice", choices: labels.map((text) => ({ text })), correct: right },
        explain: a === b ? `Both groups have ${a}.` : `Left has ${a} and right has ${b}. ${Math.max(a, b)} is more, ${Math.min(a, b)} is fewer.`,
    };
};

const greaterSmaller: Gen = (r, d) => {
    let a: number;
    let b: number;
    if (d === 3) {
        // same tens, so the ones decide
        const t = int(r, 1, 9) * 10;
        a = t + int(r, 0, 9);
        do b = t + int(r, 0, 9);
        while (b === a);
    } else {
        const hi = d === 1 ? 20 : 100;
        a = int(r, 1, hi);
        do b = int(r, 1, hi);
        while (b === a);
    }
    const greater = r() < 0.5;
    const ans = greater ? Math.max(a, b) : Math.min(a, b);
    const other = a === ans ? b : a;
    return {
        gen: "greaterSmaller",
        prompt: greater ? `Which number is greater, ${a} or ${b}?` : `Which number is smaller, ${a} or ${b}?`,
        answer: textChoice(r, String(ans), [String(other)], 2),
        explain: `${ans} is ${greater ? "greater" : "smaller"} than ${other}.`,
    };
};

const orderNumbers: Gen = (r, d) => {
    const hi = d === 1 ? 20 : 100;
    const count = d === 1 ? 3 : 4;
    const nums = shuffle(r, Array.from({ length: hi }, (_, i) => i + 1)).slice(0, count);
    const up = r() < 0.5;
    const sorted = [...nums].sort((x, y) => (up ? x - y : y - x));
    const text = (xs: number[]) => xs.join(", ");
    const wrong = [text([...sorted].reverse()), text(nums), text([sorted[1], sorted[0], ...sorted.slice(2)]), text([...sorted.slice(0, -2), sorted[sorted.length - 1], sorted[sorted.length - 2]])];
    return {
        gen: "orderNumbers",
        prompt: up ? `Put ${text(nums)} in order. Start with the smallest.` : `Put ${text(nums)} in order. Start with the greatest.`,
        answer: textChoice(r, text(sorted), wrong, 3),
        explain: `${up ? "Smallest to greatest" : "Greatest to smallest"}: ${text(sorted)}.`,
    };
};

const oneMoreLess: Gen = (r, d) => {
    const ops: [string, number][] = d < 3 ? [["1 more than", 1], ["1 less than", -1]] : [["10 more than", 10], ["10 less than", -10], ["1 more than", 1], ["1 less than", -1]];
    const [label, delta] = pick(r, ops);
    const hi = d === 1 ? 20 : 100;
    const lo = delta < 0 ? -delta : 1;
    const top = delta > 0 ? hi - delta : hi;
    const n = int(r, lo, Math.max(lo, top));
    return { gen: "oneMoreLess", prompt: `What is ${label} ${n}?`, answer: num(n + delta), explain: `${label} ${n} is ${n + delta}.`, expr: `${n}${delta < 0 ? "-" : "+"}${Math.abs(delta)}` };
};

// ---------- 3. Ordinal numbers and patterns ----------
const ordinal: Gen = (r, d) => {
    const items = shuffle(r, ["🐶", "🐱", "🐰", "🐼", "🦁", "🐸", "🐵", "🐯", "🐮", "🐷", "🐘", "🐔"]).slice(0, d === 1 ? 5 : 10);
    const i = int(r, 0, items.length - 1);
    const visual: Visual = { t: "row", items };
    if (r() < 0.5) {
        return { gen: "ordinal", prompt: `Which one is ${ORDINALS[i]} from the left?`, visual, answer: textChoice(r, items[i], items.filter((_, k) => k !== i), 4), explain: `Count from the left: ${items[i]} is ${ORDINALS[i]}.` };
    }
    return { gen: "ordinal", prompt: `What place is ${items[i]} from the left?`, visual, answer: textChoice(r, ORDINALS[i], ORDINALS.slice(0, items.length), 4), explain: `${items[i]} is ${ORDINALS[i]}.` };
};

const numberPattern: Gen = (r, d) => {
    const step = d === 1 ? pick(r, [1, 2]) : pick(r, [2, 5, 10]);
    const down = d === 3 && r() < 0.5;
    const len = 6;
    const start = down ? int(r, 60, 100) : int(r, 0, 30);
    const seq = Array.from({ length: len }, (_, i) => start + (down ? -1 : 1) * step * i);
    const gap = int(r, 1, len - 2);
    return {
        gen: "numberPattern",
        prompt: "What number is missing?",
        visual: { t: "sequence", items: seq.map((v, i) => (i === gap ? null : v)) },
        answer: num(seq[gap]),
        explain: `The numbers go ${down ? "down" : "up"} by ${step}. ${seq[gap - 1]} ${down ? "−" : "+"} ${step} = ${seq[gap]}.`,
    };
};

// ---------- 4. Adding and subtracting ----------
const addPictures: Gen = (r, d) => {
    const hi = d === 1 ? 9 : 19;
    const a = int(r, 1, hi - 1);
    const b = int(r, 1, hi - a);
    const [e1, e2] = shuffle(r, EMOJI);
    return {
        gen: "addPictures",
        prompt: `${a} + ${b} = ?`,
        visual: { t: "sets", sets: [{ emoji: e1, n: a }, { emoji: e2, n: b }], between: "+" },
        answer: num(a + b),
        explain: `Put them together: ${a} and ${b} more is ${a + b}.`,
        expr: `${a}+${b}`,
    };
};

const subtractPictures: Gen = (r, d) => {
    const n = int(r, 3, d === 1 ? 10 : 20);
    const k = int(r, 1, n - 1);
    return { gen: "subtractPictures", prompt: `${n} − ${k} = ?`, visual: { t: "objects", emoji: pick(r, EMOJI), n, perRow: 5, crossed: k }, answer: num(n - k), explain: `Take away ${k} from ${n}. ${n - k} are left.`, expr: `${n}-${k}` };
};

const numberBond: Gen = (r, d) => {
    const whole = d === 1 ? int(r, 3, 10) : int(r, 6, 20);
    const a = int(r, 1, whole - 1);
    const b = whole - a;
    const hide = pick(r, ["whole", "a", "b"] as const);
    const ans = hide === "whole" ? whole : hide === "a" ? a : b;
    return {
        gen: "numberBond",
        prompt: "Find the missing number in the number bond.",
        visual: { t: "bond", whole: hide === "whole" ? null : whole, a: hide === "a" ? null : a, b: hide === "b" ? null : b },
        answer: num(ans),
        explain: `${a} and ${b} make ${whole}. ${hide === "whole" ? `${a} + ${b} = ${whole}` : `${whole} − ${hide === "a" ? b : a} = ${ans}`}.`,
        expr: hide === "whole" ? `${a}+${b}` : `${whole}-${hide === "a" ? b : a}`,
    };
};

const factFamily: Gen = (r, d) => {
    const whole = int(r, 5, d === 1 ? 10 : 20);
    const a = int(r, 1, whole - 1);
    const b = whole - a;
    const forms = [
        { text: `${a} + ? = ${whole}`, ans: b, expr: `${whole}-${a}` },
        { text: `? + ${b} = ${whole}`, ans: a, expr: `${whole}-${b}` },
        { text: `${whole} − ${a} = ?`, ans: b, expr: `${whole}-${a}` },
        { text: `${whole} − ? = ${a}`, ans: b, expr: `${whole}-${a}` },
        { text: `${b} + ${a} = ?`, ans: whole, expr: `${b}+${a}` },
    ];
    const f = pick(r, forms);
    return { gen: "factFamily", prompt: f.text, visual: { t: "bond", whole, a, b }, answer: num(f.ans), explain: `${a}, ${b} and ${whole} go together: ${a} + ${b} = ${whole} and ${whole} − ${a} = ${b}.`, expr: f.expr };
};

const addThree: Gen = (r, d) => {
    const total = d === 1 ? int(r, 6, 12) : int(r, 10, 20);
    let a: number, b: number, c: number;
    do {
        a = int(r, 1, 9);
        b = int(r, 1, 9);
        c = total - a - b;
    } while (c < 1 || c > 9);
    return { gen: "addThree", prompt: `${a} + ${b} + ${c} = ?`, answer: num(total), explain: `Add two numbers first: ${a} + ${b} = ${a + b}. Then ${a + b} + ${c} = ${total}.`, expr: `${a}+${b}+${c}` };
};

const mental: Gen = (r, d) => {
    const kind = d === 1 ? pick(r, [0, 1] as const) : pick(r, [0, 1, 2, 3] as const);
    if (kind === 0) {
        const t = int(r, 1, 9);
        const o = int(r, 0, 8);
        const b = int(r, 1, 9 - o);
        return { gen: "mental", prompt: `${t * 10 + o} + ${b} = ?`, answer: num(t * 10 + o + b), explain: `Only the ones change: ${o} + ${b} = ${o + b}. So ${t * 10 + o + b}.`, expr: `${t * 10 + o}+${b}` };
    }
    if (kind === 1) {
        const t = int(r, 1, 9);
        const o = int(r, 1, 9);
        const b = int(r, 1, o);
        return { gen: "mental", prompt: `${t * 10 + o} − ${b} = ?`, answer: num(t * 10 + o - b), explain: `Only the ones change: ${o} − ${b} = ${o - b}. So ${t * 10 + o - b}.`, expr: `${t * 10 + o}-${b}` };
    }
    if (kind === 2) {
        const n = int(r, 1, 79);
        const b = int(r, 1, Math.floor((100 - n) / 10)) * 10;
        return { gen: "mental", prompt: `${n} + ${b} = ?`, answer: num(n + b), explain: `Add ${b / 10} tens. The ones stay ${n % 10}. ${n} + ${b} = ${n + b}.`, expr: `${n}+${b}` };
    }
    const n = int(r, 21, 99);
    const b = int(r, 1, Math.floor((n - 1) / 10)) * 10;
    return { gen: "mental", prompt: `${n} − ${b} = ?`, answer: num(n - b), explain: `Take away ${b / 10} tens. The ones stay ${n % 10}. ${n} − ${b} = ${n - b}.`, expr: `${n}-${b}` };
};

const algorithm: Gen = (r, d) => {
    const add = d === 3 ? r() < 0.4 : r() < 0.6;
    if (add) {
        let a: number, b: number;
        do {
            a = int(r, 10, 89);
            b = int(r, 2, 99 - a);
        } while (d === 1 ? (a % 10) + (b % 10) > 9 : (a % 10) + (b % 10) < 10);
        return { gen: "algorithm", prompt: "Work it out. Start with the ones.", visual: { t: "vertical", a, b, op: "+" }, answer: num(a + b), explain: `Ones: ${a % 10} + ${b % 10} = ${(a % 10) + (b % 10)}. ${(a % 10) + (b % 10) > 9 ? "Rename 10 ones as 1 ten. " : ""}Then the tens. The answer is ${a + b}.`, expr: `${a}+${b}` };
    }
    let a: number, b: number;
    do {
        a = int(r, 20, 99);
        b = int(r, 2, a - 1);
    } while (d === 3 ? (a % 10) >= (b % 10) : (a % 10) < (b % 10));
    return { gen: "algorithm", prompt: "Work it out. Start with the ones.", visual: { t: "vertical", a, b, op: "−" }, answer: num(a - b), explain: `${(a % 10) < (b % 10) ? "Not enough ones, so rename 1 ten as 10 ones. " : ""}Ones, then tens. The answer is ${a - b}.`, expr: `${a}-${b}` };
};

const wordProblem: Gen = (r, d) => {
    const cap = d === 1 ? 20 : d === 2 ? 50 : 100;
    const [A, B] = shuffle(r, NAMES);
    const items = pick(r, ITEMS);
    const kind = int(r, 0, 5);
    const x = int(r, 4, cap - 2);
    const small = int(r, 1, Math.max(1, Math.min(x - 1, cap - x)));
    if (kind === 0) {
        const y = int(r, 1, cap - x);
        return { gen: "wordProblem", prompt: `${A} has ${x} ${items}. ${B} has ${y} ${items}. How many ${items} do they have in all?`, visual: { t: "model", rows: [{ label: "", bracket: "?", segs: [{ text: String(x), len: x }, { text: String(y), len: y }] }] }, answer: num(x + y), explain: `Put the two parts together: ${x} + ${y} = ${x + y}.`, expr: `${x}+${y}` };
    }
    if (kind === 1) {
        const y = int(r, 1, x - 1);
        return { gen: "wordProblem", prompt: `${A} has ${x} ${items}. ${A} gives ${y} to ${B}. How many ${items} does ${A} have left?`, visual: { t: "model", rows: [{ label: "", bracket: String(x), segs: [{ text: String(y), len: y }, { text: "?", len: x - y, unknown: true }] }] }, answer: num(x - y), explain: `Take away the part given: ${x} − ${y} = ${x - y}.`, expr: `${x}-${y}` };
    }
    if (kind === 2) {
        return { gen: "wordProblem", prompt: `${A} has ${x} ${items}. ${B} has ${small} more ${items} than ${A}. How many ${items} does ${B} have?`, visual: { t: "model", rows: [{ label: A, segs: [{ text: String(x), len: x }] }, { label: B, bracket: "?", segs: [{ text: String(x), len: x }, { text: `${small} more`, len: small }] }] }, answer: num(x + small), explain: `${B} has ${A}'s ${x} and ${small} more: ${x} + ${small} = ${x + small}.`, expr: `${x}+${small}` };
    }
    if (kind === 3) {
        const y = int(r, 1, x - 1);
        return { gen: "wordProblem", prompt: `${A} has ${x} ${items}. ${B} has ${y} fewer ${items} than ${A}. How many ${items} does ${B} have?`, visual: { t: "model", rows: [{ label: A, segs: [{ text: String(x), len: x }] }, { label: B, segs: [{ text: "?", len: x - y, unknown: true }, { text: `${y} fewer`, len: y }] }] }, answer: num(x - y), explain: `${B} has ${y} fewer than ${x}: ${x} − ${y} = ${x - y}.`, expr: `${x}-${y}` };
    }
    if (kind === 4) {
        const y = int(r, 1, x - 1);
        return { gen: "wordProblem", prompt: `${A} has ${x} ${items}. ${B} has ${y} ${items}. How many more ${items} does ${A} have than ${B}?`, visual: { t: "model", rows: [{ label: A, segs: [{ text: String(x), len: x }] }, { label: B, segs: [{ text: String(y), len: y }, { text: "?", len: x - y, unknown: true }] }] }, answer: num(x - y), explain: `Find the difference: ${x} − ${y} = ${x - y}.`, expr: `${x}-${y}` };
    }
    const y = int(r, 1, x - 1);
    const thing = pick(r, ["balloons", "flowers", "marbles"]);
    return { gen: "wordProblem", prompt: `There are ${x} ${thing}. ${y} are red. The rest are blue. How many are blue?`, visual: { t: "model", rows: [{ label: "", bracket: String(x), segs: [{ text: String(y), len: y }, { text: "?", len: x - y, unknown: true }] }] }, answer: num(x - y), explain: `The whole is ${x}. One part is ${y}. ${x} − ${y} = ${x - y}.`, expr: `${x}-${y}` };
};

// ---------- 5. Multiplying and dividing ----------
const equalGroups: Gen = (r, d) => {
    const each = pick(r, d === 1 ? [2, 5, 10] : [2, 3, 4, 5, 10]);
    const groups = int(r, 2, Math.min(d === 1 ? 4 : 8, Math.floor(40 / each)));
    const emoji = pick(r, EMOJI);
    return {
        gen: "equalGroups",
        prompt: `There are ${groups} groups of ${each}. How many are there in all?`,
        visual: { t: "groups", emoji, groups, each },
        answer: num(groups * each),
        explain: `${Array(groups).fill(each).join(" + ")} = ${groups * each}. We can write ${groups} × ${each} = ${groups * each}.`,
        expr: `${groups}*${each}`,
    };
};

const multiply: Gen = (r, d) => {
    const a = pick(r, d === 1 ? [2, 5, 10] : [2, 3, 4, 5, 10]);
    const b = int(r, 2, Math.min(10, Math.floor(40 / a)));
    return { gen: "multiply", prompt: `${b} × ${a} = ?`, visual: { t: "groups", emoji: pick(r, EMOJI), groups: b, each: a }, answer: num(a * b), explain: `${b} groups of ${a}: ${Array(b).fill(a).join(" + ")} = ${a * b}.`, expr: `${b}*${a}` };
};

const divide: Gen = (r, d) => {
    const kids = pick(r, d === 1 ? [2, 5] : [2, 3, 4, 5]);
    const each = int(r, 2, Math.floor(20 / kids));
    const total = kids * each;
    const emoji = pick(r, EMOJI);
    if (r() < 0.5) {
        return { gen: "divide", prompt: `${total} ${emoji} are shared equally among ${kids} children. How many does each child get?`, visual: { t: "objects", emoji, n: total, perRow: 5 }, answer: num(each), explain: `${total} ÷ ${kids} = ${each}. Each child gets ${each}.`, expr: `${total}/${kids}` };
    }
    return { gen: "divide", prompt: `${total} ${emoji} are put into groups of ${each}. How many groups are there?`, visual: { t: "objects", emoji, n: total, perRow: 5 }, answer: num(kids), explain: `${total} ÷ ${each} = ${kids}. There are ${kids} groups.`, expr: `${total}/${each}` };
};

// ---------- 6. Time ----------
const minutesFor = (r: Rng, d: number) => (d === 1 ? pick(r, [0, 30]) : pick(r, [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]));

const clockRead: Gen = (r, d) => {
    const h = int(r, 1, 12);
    const m = minutesFor(r, d);
    const swap = m >= 5 ? timeText(m / 5, (h * 5) % 60) : "12:00";
    const wrong = [timeText(h === 12 ? 1 : h + 1, m), timeText(h === 1 ? 12 : h - 1, m), swap, timeText(h, m === 0 ? 30 : 0), timeText(h, (m + 5) % 60)];
    return { gen: "clockRead", prompt: "What time does the clock show?", visual: { t: "clock", h, m }, answer: textChoice(r, timeText(h, m), wrong), explain: `The short hand points to ${h}. The long hand shows ${m} minutes. It is ${timeText(h, m)}.` };
};

const clockPick: Gen = (r, d) => {
    const h = int(r, 1, 12);
    const m = minutesFor(r, d);
    const faces: { h: number; m: number }[] = [{ h, m }];
    const others = [{ h: h === 12 ? 1 : h + 1, m }, { h: m >= 5 ? m / 5 : 12, m: (h * 5) % 60 }, { h, m: m === 0 ? 30 : 0 }, { h: h === 1 ? 12 : h - 1, m }];
    for (const o of shuffle(r, others)) if (faces.length < 3 && !faces.some((f) => f.h === o.h && f.m === o.m)) faces.push(o);
    const all = shuffle(r, faces);
    return {
        gen: "clockPick",
        prompt: `Which clock shows ${timeText(h, m)}?`,
        answer: { kind: "choice", choices: all.map((f) => ({ visual: { t: "clock", h: f.h, m: f.m } as Visual })), correct: all.findIndex((f) => f.h === h && f.m === m) },
        explain: `${timeText(h, m)}: the short hand is at ${h} and the long hand is at ${m / 5 || 12}.`,
    };
};

const AM_PM_EVENTS: [string, number, number, "am" | "pm"][] = [
    ["Mei Ling wakes up for school", 6, 30, "am"],
    ["Ali eats breakfast", 7, 0, "am"],
    ["School starts", 7, 30, "am"],
    ["Raj has lunch", 12, 30, "pm"],
    ["School ends", 1, 0, "pm"],
    ["Siti eats dinner", 7, 0, "pm"],
    ["Ben goes to bed", 9, 0, "pm"],
    ["The sun rises", 7, 0, "am"],
];
const amPm: Gen = (r) => {
    const [what, h, m, ap] = pick(r, AM_PM_EVENTS);
    return { gen: "amPm", prompt: `${what} at ${timeText(h, m)}. Is it am or pm?`, visual: { t: "clock", h, m }, answer: textChoice(r, ap, ["am", "pm"], 2), explain: `am is the morning (night to noon). pm is the afternoon and evening. ${what} in the ${ap === "am" ? "morning" : h === 12 || h < 6 ? "afternoon" : "evening"}.` };
};

const duration: Gen = (r, d) => {
    const h = int(r, 1, 12);
    const half = d >= 2 && r() < 0.5;
    const m0 = half && r() < 0.5 ? 30 : 0;
    let eh = h;
    let em = m0;
    if (half) {
        em = m0 + 30;
        if (em >= 60) {
            em -= 60;
            eh = h === 12 ? 1 : h + 1;
        }
    } else eh = h === 12 ? 1 : h + 1;
    return {
        gen: "duration",
        prompt: `The clock shows ${timeText(h, m0)}. What time will it be ${half ? "half an hour" : "1 hour"} later?`,
        visual: { t: "clock", h, m: m0 },
        answer: textChoice(r, timeText(eh, em), [timeText(h === 12 ? 1 : h + 1, m0 === 0 && half ? 0 : m0), timeText(h === 1 ? 12 : h - 1, em), timeText(eh, em === 0 ? 30 : 0), timeText(h, m0 === 0 ? 30 : 0)]),
        explain: half ? "Half an hour is 30 minutes. The long hand moves halfway round." : "1 hour later, the short hand moves to the next number.",
    };
};

// ---------- 7. Length ----------
const compareLength: Gen = (r, d) => {
    const n = d === 1 ? 2 : 3;
    const cms = shuffle(r, Array.from({ length: 11 }, (_, i) => i + 2)).slice(0, n);
    const labels = ["A", "B", "C"].slice(0, n);
    const longest = r() < 0.5;
    const ext = longest ? Math.max(...cms) : Math.min(...cms);
    return {
        gen: "compareLength",
        prompt: longest ? "Which ribbon is the longest?" : "Which ribbon is the shortest?",
        visual: { t: "bars", items: labels.map((label, i) => ({ label, cm: cms[i] })), showCm: false },
        answer: { kind: "choice", choices: labels.map((text) => ({ text })), correct: cms.indexOf(ext) },
        explain: `${labels[cms.indexOf(ext)]} is the ${longest ? "longest" : "shortest"}.`,
    };
};

const measureRuler: Gen = (r, d) => {
    const cm = int(r, 2, d === 1 ? 10 : 15);
    return { gen: "measureRuler", prompt: "How long is the pencil? Start at 0.", visual: { t: "ruler", cm }, answer: num(cm, "cm"), explain: `The pencil starts at 0 and ends at ${cm}. It is ${cm} cm long.` };
};

const lengthDiff: Gen = (r, d) => {
    const a = int(r, 6, d === 1 ? 12 : 20);
    const b = int(r, 2, a - 1);
    return { gen: "lengthDiff", prompt: "How many cm longer is A than B?", visual: { t: "bars", items: [{ label: "A", cm: a }, { label: "B", cm: b }], showCm: true }, answer: num(a - b, "cm"), explain: `${a} cm − ${b} cm = ${a - b} cm.`, expr: `${a}-${b}` };
};

// ---------- 8. Money ----------
const coinValue = (s: string) => (s.endsWith("c") ? parseInt(s, 10) : parseInt(s.slice(1), 10) * 100);

const countCoins: Gen = (r, d) => {
    const kinds = d === 1 ? [5, 10] : d === 2 ? [5, 10, 20] : [5, 10, 20, 50];
    const cap = d === 1 ? 50 : 100;
    const items: number[] = [];
    let total = 0;
    const tries = int(r, 2, 6);
    for (let i = 0; i < tries; i++) {
        const c = pick(r, kinds);
        if (total + c <= cap) {
            items.push(c);
            total += c;
        }
    }
    if (items.length < 2) {
        items.push(10, 20);
        total = items.reduce((p, c) => p + c, 0);
    }
    items.sort((x, y) => y - x);
    return { gen: "countCoins", prompt: "How many cents are there in all?", visual: { t: "coins", items: items.map((c) => `${c}c`) }, answer: num(total, "¢"), explain: `Add them: ${items.join(" + ")} = ${total} cents.`, expr: items.join("+") };
};

const countDollars: Gen = (r, d) => {
    const kinds = d === 1 ? [1, 2, 5, 10] : [1, 2, 5, 10, 50];
    const cap = d === 1 ? 20 : d === 2 ? 60 : 100;
    const items: number[] = [];
    let total = 0;
    const tries = int(r, 2, 6);
    for (let i = 0; i < tries; i++) {
        const c = pick(r, kinds);
        if (total + c <= cap) {
            items.push(c);
            total += c;
        }
    }
    if (items.length < 2) return countDollars(r, d);
    items.sort((x, y) => y - x);
    return { gen: "countDollars", prompt: "How many dollars are there in all?", visual: { t: "coins", items: items.map((c) => `$${c}`) }, answer: num(total, "$"), explain: `Add them: ${items.map((c) => `$${c}`).join(" + ")} = $${total}.`, expr: items.join("+") };
};

const moneyCompare: Gen = (r, d) => {
    const dollars = d >= 2;
    const make = (): number[] => {
        const kinds = dollars ? [1, 2, 5, 10] : [5, 10, 20];
        const k = int(r, 2, 4);
        const items = Array.from({ length: k }, () => pick(r, kinds));
        return items.sort((x, y) => y - x);
    };
    const a = make();
    let b = make();
    const sum = (xs: number[]) => xs.reduce((p, c) => p + c, 0);
    let guard = 0;
    while (sum(a) === sum(b) && guard++ < 20) b = make();
    if (sum(a) === sum(b)) b = [...b, dollars ? 1 : 5];
    const show = (xs: number[]): Visual => ({ t: "coins", items: xs.map((x) => (dollars ? `$${x}` : `${x}c`)) });
    const more = r() < 0.5;
    const pickA = more ? sum(a) > sum(b) : sum(a) < sum(b);
    return {
        gen: "moneyCompare",
        prompt: more ? "Who has more money?" : "Who has less money?",
        visual: { t: "pair", a: show(a), b: show(b), labels: ["Mei Ling", "Raj"] },
        answer: { kind: "choice", choices: [{ text: "Mei Ling" }, { text: "Raj" }], correct: pickA ? 0 : 1 },
        explain: `Mei Ling has ${dollars ? "$" : ""}${sum(a)}${dollars ? "" : "¢"}. Raj has ${dollars ? "$" : ""}${sum(b)}${dollars ? "" : "¢"}.`,
    };
};

const moneyFacts: Gen = (r, d) => {
    if (d === 1 && r() < 0.5) {
        return { gen: "moneyFacts", prompt: "How many cents make 1 dollar?", answer: textChoice(r, "100", ["10", "50", "1", "20"], 3), explain: "100 cents make $1." };
    }
    const have = int(r, 5, d === 1 ? 20 : 100);
    const cost = int(r, 1, have - 1);
    const toy = pick(r, ["a toy car", "a book", "a ball", "a kite", "a pencil case"]);
    return { gen: "moneyFacts", prompt: `Mei Ling has $${have}. She buys ${toy} for $${cost}. How much money does she have left?`, answer: num(have - cost, "$"), explain: `$${have} − $${cost} = $${have - cost}.`, expr: `${have}-${cost}` };
};

// ---------- 9. Shapes and picture graphs ----------
const SHAPES: ShapeName[] = ["circle", "square", "rectangle", "triangle", "half circle", "quarter circle"];
const PLURAL: Record<ShapeName, string> = { circle: "circles", square: "squares", rectangle: "rectangles", triangle: "triangles", "half circle": "half circles", "quarter circle": "quarter circles" };

const shapeName: Gen = (r, d) => {
    const pool = d === 1 ? SHAPES.slice(0, 4) : SHAPES;
    const s = pick(r, pool);
    return { gen: "shapeName", prompt: "What shape is this?", visual: { t: "shape", name: s }, answer: textChoice(r, s, pool.filter((x) => x !== s), 4), explain: `This is a ${s}.` };
};

const CLUES: [string, ShapeName][] = [
    ["I have 3 sides and 3 corners.", "triangle"],
    ["I have 4 equal sides.", "square"],
    ["I have 4 sides. Two are long and two are short.", "rectangle"],
    ["I am round and I have no corners.", "circle"],
    ["I have 1 straight side and 1 curved side.", "half circle"],
    ["I have 2 straight sides and 1 curved side.", "quarter circle"],
];
const shapeClue: Gen = (r, d) => {
    const pool = d === 1 ? CLUES.slice(0, 4) : CLUES;
    const [clue, s] = pick(r, pool);
    const wrong = shuffle(r, pool.map((c) => c[1]).filter((x) => x !== s)).slice(0, 2);
    const all = shuffle(r, [s, ...wrong]);
    return { gen: "shapeClue", prompt: `Which shape am I? ${clue}`, answer: { kind: "choice", choices: all.map((n) => ({ visual: { t: "shape", name: n } as Visual })), correct: all.indexOf(s) }, explain: `A ${s}: ${clue.toLowerCase()}` };
};

const FIGURES: { name: string; pieces: Piece[] }[] = [
    { name: "house", pieces: [{ shape: "square", x: 28, y: 45, w: 44, h: 44, fill: "#fcd34d" }, { shape: "triangle", x: 22, y: 12, w: 56, h: 33, fill: "#f87171" }, { shape: "rectangle", x: 44, y: 62, w: 12, h: 27, fill: "#92400e" }] },
    { name: "robot", pieces: [{ shape: "square", x: 34, y: 4, w: 32, h: 30, fill: "#93c5fd" }, { shape: "rectangle", x: 28, y: 38, w: 44, h: 34, fill: "#a5b4fc" }, { shape: "circle", x: 41, y: 14, w: 7, h: 7, fill: "#ffffff" }, { shape: "circle", x: 53, y: 14, w: 7, h: 7, fill: "#ffffff" }, { shape: "rectangle", x: 34, y: 75, w: 10, h: 20, fill: "#818cf8" }, { shape: "rectangle", x: 56, y: 75, w: 10, h: 20, fill: "#818cf8" }] },
    { name: "rocket", pieces: [{ shape: "rectangle", x: 38, y: 26, w: 24, h: 50, fill: "#e5e7eb" }, { shape: "triangle", x: 38, y: 4, w: 24, h: 22, fill: "#f87171" }, { shape: "triangle", x: 20, y: 56, w: 18, h: 26, fill: "#60a5fa" }, { shape: "triangle", x: 62, y: 56, w: 18, h: 26, fill: "#60a5fa" }, { shape: "circle", x: 44, y: 40, w: 12, h: 12, fill: "#38bdf8" }] },
    { name: "rainbow", pieces: [{ shape: "half circle", x: 6, y: 26, w: 88, h: 64, fill: "#f87171" }, { shape: "half circle", x: 16, y: 38, w: 68, h: 52, fill: "#fcd34d" }, { shape: "half circle", x: 26, y: 50, w: 48, h: 40, fill: "#60a5fa" }, { shape: "circle", x: 4, y: 78, w: 16, h: 16, fill: "#f1f5f9" }, { shape: "circle", x: 80, y: 78, w: 16, h: 16, fill: "#f1f5f9" }] },
];
const figureCount: Gen = (r, d) => {
    const fig = pick(r, d === 1 ? FIGURES.slice(0, 3) : FIGURES);
    const present = [...new Set(fig.pieces.map((p) => p.shape))];
    const s = pick(r, present);
    const n = fig.pieces.filter((p) => p.shape === s).length;
    return { gen: "figureCount", prompt: `How many ${PLURAL[s]} are in the ${fig.name}?`, visual: { t: "figure", pieces: fig.pieces }, answer: numChoice(r, n, 1, 6, 4), explain: `Look at each shape one by one. There ${n === 1 ? "is" : "are"} ${n} ${n === 1 ? s : PLURAL[s]}.` };
};

const GRAPH_EMOJI = ["🍎", "🍌", "🍇", "🍓", "🥕", "🍊"];
const pictureGraph: Gen = (r, d) => {
    const cats = shuffle(r, GRAPH_EMOJI).slice(0, d === 1 ? 3 : 4);
    let counts: number[];
    do counts = cats.map(() => int(r, 1, d === 1 ? 6 : 9));
    while (new Set(counts).size !== counts.length);
    const rows = cats.map((emoji, i) => ({ emoji, n: counts[i] }));
    const kind = d === 1 ? 0 : d === 2 ? pick(r, [0, 1, 2]) : pick(r, [1, 2, 3]);
    const i = int(r, 0, rows.length - 1);
    if (kind === 0) return { gen: "pictureGraph", prompt: `How many ${rows[i].emoji} are there?`, visual: { t: "graph", rows }, answer: numChoice(r, rows[i].n, 1, 9, 4), explain: `Count the ${rows[i].emoji}: ${rows[i].n}.` };
    if (kind === 1 || kind === 2) {
        const most = kind === 1;
        const best = rows.reduce((p, c) => ((most ? c.n > p.n : c.n < p.n) ? c : p));
        return { gen: "pictureGraph", prompt: most ? "Which has the most?" : "Which has the fewest?", visual: { t: "graph", rows }, answer: textChoice(r, best.emoji, rows.map((x) => x.emoji).filter((e) => e !== best.emoji), 4), explain: `${best.emoji} has ${best.n}, which is the ${most ? "most" : "fewest"}.` };
    }
    const j = (i + 1) % rows.length;
    const [big, small] = rows[i].n > rows[j].n ? [rows[i], rows[j]] : [rows[j], rows[i]];
    return { gen: "pictureGraph", prompt: `How many more ${big.emoji} than ${small.emoji} are there?`, visual: { t: "graph", rows }, answer: num(big.n - small.n), explain: `${big.n} − ${small.n} = ${big.n - small.n}.`, expr: `${big.n}-${small.n}` };
};

export const GENERATORS: Record<string, Gen> = {
    count, placeValue, numberWords,
    compareSets, greaterSmaller, orderNumbers, oneMoreLess,
    ordinal, numberPattern,
    addPictures, subtractPictures, numberBond, factFamily, addThree,
    mental, algorithm, wordProblem,
    equalGroups, multiply, divide,
    clockRead, clockPick, amPm, duration,
    compareLength, measureRuler, lengthDiff,
    countCoins, countDollars, moneyCompare, moneyFacts,
    shapeName, shapeClue, figureCount, pictureGraph,
};

/** How much money a coin or note is worth, in cents ("50c" is 50, "$2" is 200). */
export const moneyValue = coinValue;
