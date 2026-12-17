// Pattern Planet: question generators for a kids' game about finding the pattern (no React here, so the tests can run them).
// "Red, blue, red, blue, what comes next?", "2, 4, 6, 8...", and "triangle, square, pentagon... which shape is next?".
// Every generator takes a random number function and a difficulty 1 to 3, and returns one question.

import { rng, type Rng } from "../math-p1/generators";
export { rng, type Rng };

export type Tile =
    | { t: "emoji"; v: string }
    | { t: "num"; v: number }
    | { t: "text"; v: string }
    /** a regular shape with this many sides (0 means a circle) */
    | { t: "poly"; sides: number; color: string }
    | { t: "dot"; color: string }
    /** a stack of n little blocks */
    | { t: "blocks"; n: number; color: string }
    | { t: "arrow"; deg: number }
    | { t: "gap" };

export type PQuestion = {
    gen: string;
    kind: "pattern" | "name" | "odd";
    prompt: string;
    sequence: Tile[];
    choices: Tile[];
    correct: number;
    /** Shown after the answer */
    explain: string;
    /** For tests: the whole pattern with the answer in place of the gap */
    full?: Tile[];
};
export type Gen = (r: Rng, d: number) => PQuestion;

// ---------- helpers ----------
const int = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const pick = <T,>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
function shuffle<T>(r: Rng, xs: readonly T[]): T[] {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
const same = (a: Tile, b: Tile) => JSON.stringify(a) === JSON.stringify(b);
const uniq = (xs: Tile[]) => xs.filter((x, i) => xs.findIndex((y) => same(x, y)) === i);
/** four choices: the right one at a random place, and three different wrong ones */
function choose(r: Rng, right: Tile, wrong: Tile[], n = 4): { choices: Tile[]; correct: number } {
    const others = uniq(wrong).filter((w) => !same(w, right));
    if (others.length < n - 1) throw new Error("not enough different wrong answers");
    const picked = shuffle(r, others).slice(0, n - 1);
    const at = Math.floor(r() * n);
    const choices = [...picked.slice(0, at), right, ...picked.slice(at)];
    return { choices, correct: at };
}
const num = (v: number): Tile => ({ t: "num", v });

export const COLORS = [
    { name: "red", hex: "#ef4444" },
    { name: "blue", hex: "#3b82f6" },
    { name: "green", hex: "#22c55e" },
    { name: "yellow", hex: "#facc15" },
    { name: "purple", hex: "#a855f7" },
    { name: "orange", hex: "#f97316" },
] as const;
export const colorName = (hex: string) => COLORS.find((c) => c.hex === hex)?.name ?? hex;

export const SHAPE_NAMES: Record<number, string> = { 0: "circle", 3: "triangle", 4: "square", 5: "pentagon", 6: "hexagon", 7: "heptagon", 8: "octagon", 9: "nonagon", 10: "decagon" };

export const tileName = (t: Tile): string => {
    switch (t.t) {
        case "emoji":
            return t.v;
        case "num":
            return String(t.v);
        case "text":
            return t.v;
        case "poly":
            return `${colorName(t.color)} ${SHAPE_NAMES[t.sides]}`;
        case "dot":
            return colorName(t.color);
        case "blocks":
            return `${t.n} block${t.n === 1 ? "" : "s"}`;
        case "arrow":
            return ["up", "right", "down", "left"][(t.deg / 90) % 4];
        case "gap":
            return "?";
    }
};

// ---------- repeating patterns ----------
const UNITS: Record<number, string[]> = { 1: ["AB"], 2: ["AAB", "ABB", "ABC"], 3: ["ABC", "AABB", "ABAC", "AABC"] };

function repeating(r: Rng, d: number, pool: Tile[], gen: string, ask: string, noun: string): PQuestion {
    const unit = pick(r, UNITS[d] ?? UNITS[3]);
    const letters = [...new Set(unit)];
    const chosen = shuffle(r, pool).slice(0, letters.length);
    const tileOf = (ch: string) => chosen[letters.indexOf(ch)];
    const L = unit.length * 2 + int(r, 0, unit.length - 1);
    const full = Array.from({ length: L + 1 }, (_, i) => tileOf(unit[i % unit.length]));
    const right = full[L];
    const wrongPool = [...chosen, ...shuffle(r, pool)].filter((t) => !same(t, right));
    const { choices, correct } = choose(r, right, wrongPool);
    const names = unit.split("").map((c) => tileName(tileOf(c))).join(", ");
    return { gen, kind: "pattern", prompt: ask, sequence: [...full.slice(0, L), { t: "gap" }], full, choices, correct, explain: `The ${noun} repeat in a group: ${names}. Then the group starts again, so next comes ${tileName(right)}.` };
}

const repeatColours: Gen = (r, d) => repeating(r, d, COLORS.map((c) => ({ t: "dot" as const, color: c.hex })), "repeatColours", "What colour comes next?", "colours");
const repeatShapes: Gen = (r, d) => {
    const color = pick(r, COLORS).hex;
    return repeating(r, d, [0, 3, 4, 5, 6].map((sides) => ({ t: "poly" as const, sides, color })), "repeatShapes", "Which shape comes next?", "shapes");
};
const PICTURES = [["🍎", "🍌", "🍇", "🍓", "🍊"], ["🐶", "🐱", "🐰", "🐸", "🐵"], ["🚗", "🚲", "🚌", "✈️", "🚂"], ["⭐", "🌙", "☀️", "☁️", "🌈"]];
const repeatPictures: Gen = (r, d) => repeating(r, d, pick(r, PICTURES).map((v) => ({ t: "emoji" as const, v })), "repeatPictures", "Which picture comes next?", "pictures");

/** An arrow that turns a quarter turn each time. */
const rotate: Gen = (r, d) => {
    const clockwise = d < 3 || r() < 0.5;
    const start = int(r, 0, 3) * 90;
    const L = d === 1 ? 4 : int(r, 4, 6);
    const turn = clockwise ? 90 : 270;
    const full: Tile[] = Array.from({ length: L + 1 }, (_, i) => ({ t: "arrow", deg: (start + i * turn) % 360 }));
    const right = full[L];
    const { choices, correct } = choose(r, right, [0, 90, 180, 270].map((deg) => ({ t: "arrow" as const, deg })));
    return { gen: "rotate", kind: "pattern", prompt: "The arrow keeps turning. Which way does it point next?", sequence: [...full.slice(0, L), { t: "gap" }], full, choices, correct, explain: `Each arrow turns a quarter turn ${clockwise ? "to the right" : "to the left"}. After ${tileName(full[L - 1])} comes ${tileName(right)}.` };
};

// ---------- number patterns ----------
function numberChoices(r: Rng, right: number, hints: number[]) {
    const near = [right + 1, right - 1, right + 2, right - 2, right + 10, ...hints].filter((v) => v >= 0 && v !== right);
    return choose(r, num(right), near.map(num));
}

function arithmetic(r: Rng, d: number): { terms: number[]; step: number; dir: 1 | -1 } {
    const steps = d === 1 ? [1, 2] : d === 2 ? [2, 3, 5, 10] : [3, 4, 6, 7, 8, 9, 20, 25];
    const step = pick(r, steps);
    const dir: 1 | -1 = d >= 2 && r() < 0.35 ? -1 : 1;
    const base = d === 3 ? int(r, 1, 20) : step * int(r, 0, 4);
    const start = dir === 1 ? base : base + step * 7;
    return { terms: Array.from({ length: 7 }, (_, i) => start + dir * step * i), step, dir };
}

const countBy: Gen = (r, d) => {
    const { terms, step, dir } = arithmetic(r, d);
    const n = d === 1 ? (step === 1 ? 3 : 4) : 5;
    const shown = terms.slice(0, n);
    const right = terms[n];
    const { choices, correct } = numberChoices(r, right, [right + step, right - step, shown[n - 1], right + dir * 1]);
    return { gen: "countBy", kind: "pattern", prompt: "What number comes next?", sequence: [...shown.map(num), { t: "gap" }], full: terms.slice(0, n + 1).map(num), choices, correct, explain: `The numbers go ${dir === 1 ? "up" : "down"} by ${step} each time. ${shown[n - 1]} ${dir === 1 ? "+" : "−"} ${step} = ${right}.` };
};

const missingNumber: Gen = (r, d) => {
    const { terms, step, dir } = arithmetic(r, d);
    const n = 5;
    const hole = int(r, 1, 3);
    const right = terms[hole];
    const { choices, correct } = numberChoices(r, right, [right + step, right - step, terms[hole + 1] ?? right + 3]);
    const sequence: Tile[] = terms.slice(0, n).map((v, i) => (i === hole ? { t: "gap" } : num(v)));
    return { gen: "missingNumber", kind: "pattern", prompt: "Which number is missing?", sequence, full: terms.slice(0, n).map(num), choices, correct, explain: `The numbers go ${dir === 1 ? "up" : "down"} by ${step} each time. ${terms[hole - 1]} ${dir === 1 ? "+" : "−"} ${step} = ${right}.` };
};

/** Patterns where the step itself changes: +1 +2 +3, doubling, square numbers, adding the last two. */
const growingGap: Gen = (r, d) => {
    type Spec = { terms: number[]; why: string; wrong: number[] };
    const makers: Spec[] = [];
    const s = int(r, 1, 5);
    if (d === 1) {
        const t = [s];
        for (let i = 1; i <= 5; i++) t.push(t[i - 1] + i);
        makers.push({ terms: t, why: "The jump grows by 1 each time: +1, +2, +3, +4...", wrong: [t[3] + 3, t[3] + 5, t[3] + 1] });
    }
    if (d === 2) {
        const f = pick(r, [2, 3]);
        const t = Array.from({ length: 6 }, (_, i) => s * f ** i);
        makers.push({ terms: t, why: `Each number is ${f === 2 ? "double" : "three times"} the one before.`, wrong: [t[3] + t[3] - t[2], t[3] + 2, t[3] * 2 + 1] });
        const u = [s];
        for (let i = 1; i <= 5; i++) u.push(u[i - 1] + 2 * i);
        makers.push({ terms: u, why: "The jump grows by 2 each time: +2, +4, +6...", wrong: [u[3] + 4, u[3] + 8, u[3] + 5] });
    }
    if (d === 3) {
        const a = int(r, 1, 4);
        const sq = Array.from({ length: 6 }, (_, i) => (a + i) ** 2);
        makers.push({ terms: sq, why: `These are square numbers: ${a}×${a}, ${a + 1}×${a + 1}, ${a + 2}×${a + 2}...`, wrong: [sq[3] + (sq[3] - sq[2]), sq[3] + 2, sq[3] + 7] });
        const x = int(r, 1, 3);
        const y = int(r, 1, 4);
        const fib = [x, y];
        for (let i = 2; i < 7; i++) fib.push(fib[i - 1] + fib[i - 2]);
        makers.push({ terms: fib, why: "Add the last two numbers to get the next one.", wrong: [fib[4] + 1, fib[4] * 2, fib[4] + fib[2]] });
    }
    const spec = pick(r, makers);
    const n = spec.terms.length === 7 ? 5 : 4;
    const right = spec.terms[n];
    const { choices, correct } = numberChoices(r, right, spec.wrong);
    return { gen: "growingGap", kind: "pattern", prompt: "This pattern speeds up. What number comes next?", sequence: [...spec.terms.slice(0, n).map(num), { t: "gap" }], full: spec.terms.slice(0, n + 1).map(num), choices, correct, explain: `${spec.why} So the next number is ${right}.` };
};

const blocksGrow: Gen = (r, d) => {
    const a = pick(r, d === 3 ? [1, 3] : [1, 2]);
    const step = d === 1 ? pick(r, [1, 2]) : d === 2 ? pick(r, [2, 3]) : 2;
    const terms = Array.from({ length: 4 }, (_, i) => a + i * step);
    const color = pick(r, COLORS).hex;
    const stack = (n: number): Tile => ({ t: "blocks", n, color });
    const right = terms[3];
    const { choices, correct } = numberChoices(r, right, [right + 1, right - 1, terms[2], right + step]);
    return { gen: "blocksGrow", kind: "pattern", prompt: "Each stack has more blocks. How many blocks will the next stack have?", sequence: [...terms.slice(0, 3).map(stack), { t: "gap" }], full: terms.map(stack), choices, correct, explain: `Each stack has ${step} more block${step === 1 ? "" : "s"} than the one before: ${terms[2]} + ${step} = ${right}.` };
};

const letters: Gen = (r, d) => {
    const step = d === 1 ? 1 : d === 2 ? 2 : pick(r, [2, 3]);
    const dir = d === 3 && r() < 0.4 ? -1 : 1;
    const start = dir === 1 ? int(r, 0, 25 - 5 * step) : int(r, 5 * step, 25);
    const L = Array.from({ length: 6 }, (_, i) => String.fromCharCode(65 + start + dir * step * i));
    const right = L[4];
    const wrong = [start + dir * step * 4 + 1, start + dir * step * 4 - 1, start + dir * step * 4 + step, start + dir * step * 4 - step].filter((c) => c >= 0 && c <= 25).map((c) => ({ t: "text" as const, v: String.fromCharCode(65 + c) }));
    const { choices, correct } = choose(r, { t: "text", v: right }, [...wrong, { t: "text", v: L[3] }, { t: "text", v: "Z" }, { t: "text", v: "M" }]);
    return { gen: "letters", kind: "pattern", prompt: "Which letter comes next?", sequence: [...L.slice(0, 4).map((v): Tile => ({ t: "text", v })), { t: "gap" }], full: L.slice(0, 5).map((v): Tile => ({ t: "text", v })), choices, correct, explain: `The letters skip ${step - 1} letter${step === 2 ? "" : "s"} each time, going ${dir === 1 ? "forwards" : "backwards"} through the alphabet. After ${L[3]} comes ${right}.` };
};

// ---------- shapes with more and more sides ----------
const sidesWord = (n: number) => `${SHAPE_NAMES[n]} (${n} sides)`;

const polygonNext: Gen = (r, d) => {
    const color = pick(r, COLORS).hex;
    const down = d === 3 && r() < 0.5;
    const shown = d === 1 ? 3 : d === 2 ? pick(r, [3, 4]) : 4;
    const first = down ? int(r, shown + 3, 9) : d === 1 ? 3 : int(r, 3, 5);
    const dir = down ? -1 : 1;
    const sides = Array.from({ length: shown + 1 }, (_, i) => first + dir * i);
    const right = sides[shown];
    const poly = (n: number): Tile => ({ t: "poly", sides: n, color });
    const wrong = [3, 4, 5, 6, 7, 8, 9, 10].filter((n) => n !== right).map(poly);
    const { choices, correct } = choose(r, poly(right), wrong);
    const list = sides.slice(0, shown).map(sidesWord).join(", ");
    return { gen: "polygonNext", kind: "pattern", prompt: down ? "Each shape has one side FEWER than the one before. Which shape comes next?" : "Each shape has one more side than the one before. Which shape comes next?", sequence: [...sides.slice(0, shown).map(poly), { t: "gap" }], full: sides.map(poly), choices, correct, explain: `${list}. Each step has ${down ? "one side fewer" : "one more side"}, so next is a ${SHAPE_NAMES[right]}, with ${right} sides.` };
};

const shapeNames: Gen = (r, d) => {
    const color = pick(r, COLORS).hex;
    const sides = int(r, 3, d === 1 ? 6 : 10);
    const shape: Tile = { t: "poly", sides, color };
    if (r() < 0.45) {
        const { choices, correct } = choose(r, num(sides), [sides + 1, sides - 1, sides + 2, sides - 2, sides + 3].filter((n) => n >= 3).map(num));
        return { gen: "shapeNames", kind: "name", prompt: "How many sides does this shape have?", sequence: [shape], choices, correct, explain: `Count the straight sides: a ${SHAPE_NAMES[sides]} has ${sides} sides.` };
    }
    const maxSides = d === 1 ? 6 : 10;
    const pool = Array.from({ length: maxSides - 2 }, (_, i) => i + 3).filter((n) => n !== sides).map((n): Tile => ({ t: "text", v: SHAPE_NAMES[n] }));
    const { choices, correct } = choose(r, { t: "text", v: SHAPE_NAMES[sides] }, pool);
    return { gen: "shapeNames", kind: "name", prompt: "What is this shape called?", sequence: [shape], choices, correct, explain: `It has ${sides} sides, so it is a ${SHAPE_NAMES[sides]}.` };
};

// ---------- the odd one out ----------
const oddOneOut: Gen = (r, d) => {
    if (d === 1) {
        const cats = shuffle(r, PICTURES);
        const [main, other] = [cats[0], cats[1]];
        const three = shuffle(r, main).slice(0, 3);
        const odd = pick(r, other);
        const at = int(r, 0, 3);
        const row = [...three.slice(0, at), odd, ...three.slice(at)].map((v): Tile => ({ t: "emoji", v }));
        return { gen: "oddOneOut", kind: "odd", prompt: "Which one does NOT belong with the others?", sequence: row, choices: row, correct: at, explain: `${three.join(" ")} belong together. ${odd} is different.` };
    }
    const { terms, step } = arithmetic(r, d);
    const row = terms.slice(0, 4);
    const at = int(r, 0, 3);
    const bad = row[at] + pick(r, [1, -1, 2, -2, step + 1]) ;
    const shown = row.map((v, i) => (i === at ? bad : v));
    // exactly one number must be the one that breaks the pattern: the other three lie on one line
    const fits = (skip: number) => {
        const pts = shown.map((v, i) => [i, v]).filter(([i]) => i !== skip);
        const [[x0, y0], [x1, y1], [x2, y2]] = pts;
        return (y1 - y0) * (x2 - x0) === (y2 - y0) * (x1 - x0);
    };
    if (bad < 0 || row.includes(bad) || shown.some((v) => v < 0) || [0, 1, 2, 3].filter(fits).length !== 1) return oddOneOut(r, d);
    const tiles = shown.map(num);
    return { gen: "oddOneOut", kind: "odd", prompt: "One number breaks the pattern. Which one?", sequence: tiles, choices: tiles, correct: at, explain: `The pattern goes by ${step} each time, so ${row[at]} should be here. ${bad} breaks the pattern.` };
};

export const GENERATORS: Record<string, Gen> = { repeatColours, repeatShapes, repeatPictures, rotate, countBy, missingNumber, growingGap, blocksGrow, letters, polygonNext, shapeNames, oddOneOut };
