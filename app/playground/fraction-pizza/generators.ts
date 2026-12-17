// Fraction Pizza question generators (no React here, so the tests can run them).
// Every generator takes a random number function and a difficulty 1 to 3 and returns one customer order.
// Difficulty decides how big the bottom numbers can be: 1 up to 4, 2 up to 8, 3 up to 12.
import { add, compare, equal, frac, gcd, isSimplest, lcm, show, simplify, sub, type Frac, type Mixed } from "./fraction";
import { unevenRays } from "./slicing";

export type Rng = () => number;

/** A small seeded random number generator (the same seed always gives the same orders). */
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

// ---------- what the screen draws ----------
export type PizzaSpec = {
    parts: number;
    /** Slice numbers that are coloured */
    shaded: number[];
    /** Cut angles. Leave out for fair cuts. */
    rays?: number[];
    /** The player colours this pizza by tapping */
    pick?: boolean;
    /** The pizza follows the cutter the player is moving */
    live?: boolean;
};

export type Visual =
    | { t: "pizzas"; items: PizzaSpec[]; seps?: string[] }
    | { t: "bar"; rows: number; cols: number; shaded: number[]; widths?: number[]; pick?: boolean }
    | { t: "line"; den: number; point?: number }
    | { t: "sweets"; total: number; perRow: number; circled: number; kind: "candy" | "coin" }
    | { t: "pair"; a: Visual; b: Visual; between: string };

export type Choice = { text?: string; visual?: Visual; why?: string };

export type Answer =
    | { kind: "choice"; choices: Choice[]; correct: number }
    | { kind: "number"; value: number; unit?: string; prefix?: string }
    | { kind: "fraction"; value: Frac; simplest?: boolean }
    | { kind: "mixed"; value: Mixed }
    | { kind: "shade"; count: number }
    | { kind: "cut"; parts: number }
    | { kind: "tick"; correct: number };

/** What the player hands in: a choice number, a number, coloured slices, a fraction or a mixed number. */
export type Input = number | number[] | Frac | Mixed | null;

/** A common mistake and the friendly reason it is wrong. */
export type Trap = { when: Input; why: string };

export type Question = {
    gen: string;
    prompt: string;
    visual?: Visual;
    answer: Answer;
    explain: string;
    traps?: Trap[];
    /** For the tests: bottom numbers used, and the sum or difference when the question is one. */
    meta: { dens: number[]; operands?: Frac[]; op?: "+" | "-"; result?: Frac };
};

export type Generator = (r: Rng, d: number) => Question;

// ---------- helpers ----------
export const POOLS: Record<number, number[]> = { 1: [2, 3, 4], 2: [2, 3, 4, 6, 8], 3: [2, 3, 4, 5, 6, 8, 10, 12] };
export const POOL_MAX: Record<number, number> = { 1: 4, 2: 8, 3: 12 };
const NAMES: Record<number, string> = { 2: "halves", 3: "thirds", 4: "quarters", 5: "fifths", 6: "sixths", 8: "eighths", 10: "tenths", 12: "twelfths" };

const pick = <T,>(r: Rng, a: readonly T[]): T => a[Math.floor(r() * a.length)];
const int = (r: Rng, lo: number, hi: number): number => lo + Math.floor(r() * (hi - lo + 1));
function shuffle<T>(r: Rng, a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
const pool = (d: number): number[] => POOLS[d];
const range = (lo: number, hi: number): number[] => Array.from({ length: Math.max(0, hi - lo + 1) }, (_, i) => lo + i);
/** k slices in a row, starting at a random slice. */
const run = (r: Rng, p: number, k: number): number[] => {
    const s = int(r, 0, p - 1);
    return Array.from({ length: k }, (_, i) => (s + i) % p);
};
const pizza = (r: Rng, p: number, k: number, extra: Partial<PizzaSpec> = {}): PizzaSpec => ({ parts: p, shaded: run(r, p, k), ...extra });
const one = (spec: PizzaSpec): Visual => ({ t: "pizzas", items: [spec] });

/** Rows and columns for a chocolate bar with p pieces. */
export function barDims(p: number): { rows: number; cols: number } {
    const table: Record<number, [number, number]> = { 4: [1, 4], 6: [2, 3], 8: [2, 4], 10: [2, 5], 12: [3, 4] };
    const [rows, cols] = table[p] ?? [1, p];
    return { rows, cols };
}
const bar = (r: Rng, p: number, k: number, extra: { pick?: boolean; widths?: number[] } = {}): Visual => {
    const { rows, cols } = barDims(p);
    return { t: "bar", rows, cols, shaded: run(r, p, k), ...extra };
};

/** Bar widths where the first two pieces are not the same size. */
const unevenWidths = (cols: number): number[] => Array.from({ length: cols }, (_, i) => (i === 0 ? 0.55 : i === 1 ? 1.45 : 1));

function mk(gen: string, prompt: string, answer: Answer, explain: string, dens: number[], extra: Partial<Question> = {}): Question {
    return { gen, prompt, answer, explain, ...extra, meta: { dens, ...extra.meta } };
}

/** Shuffle the right choice in with the wrong ones. Pictures get the letters A, B, C. */
function choices(r: Rng, right: Choice, wrongs: Choice[]): { kind: "choice"; choices: Choice[]; correct: number } {
    const all = shuffle(
        r,
        [right, ...wrongs].map((c, i) => ({ c, i })),
    );
    return {
        kind: "choice",
        choices: all.map(({ c }, pos) => (c.visual && !c.text ? { ...c, text: String.fromCharCode(65 + pos) } : c)),
        correct: all.findIndex((x) => x.i === 0),
    };
}

/** "half", "a third", "three quarters", or "5/8" when there is no everyday word. */
export function fracWords(n: number, p: number): string {
    if (n === 1 && p === 2) return "half";
    if (n === 1 && p === 3) return "a third";
    if (n === 1 && p === 4) return "a quarter";
    if (n === 2 && p === 3) return "two thirds";
    if (n === 3 && p === 4) return "three quarters";
    return `${n}/${p}`;
}

const halfOf = (p: number): string => (p % 2 === 0 ? String(p / 2) : `${(p - 1) / 2} and a half`);

// ---------- world 1: what is a fraction ----------
const fairCut: Generator = (r, d) => {
    const p = pick(r, pool(d));
    const useBar = d >= 2 && r() < 0.4;
    const bad = int(r, 0, 2);
    const sign = r() < 0.5 ? 1 : -1;
    const fairWhy = useBar ? "All the pieces in this bar are the same size, so it is fair." : "All the slices in this pizza are the same size, so it is fair.";
    const items = [0, 1, 2].map((i): Choice => {
        const unfair = i === bad;
        const visual: Visual = useBar
            ? { t: "bar", rows: 1, cols: p, shaded: [], widths: unfair ? unevenWidths(p) : undefined }
            : one({ parts: p, shaded: [], rays: unfair ? unevenRays(p, sign) : undefined });
        return { visual, why: unfair ? undefined : fairWhy };
    });
    const right = items[bad];
    const wrongs = items.filter((_, i) => i !== bad);
    return mk(
        "fairCut",
        useBar ? "Which chocolate bar is NOT cut into equal pieces?" : "Which pizza is NOT cut into equal slices?",
        choices(r, right, wrongs),
        "The parts are different sizes. Fractions only work when all the parts are equal.",
        [p],
    );
};

const whichShows: Generator = (r, d) => {
    const ps = pool(d);
    const p = d === 1 ? pick(r, [2, 3, 4]) : pick(r, ps);
    const k = d === 1 ? 1 : int(r, 1, p - 1);
    const sign = r() < 0.5 ? 1 : -1;
    const wrongDens = ps.filter((x) => x !== p && x > k);
    const wrongNums = [k + 1, k - 1].filter((x) => x >= 1 && x < p);
    const other: Choice[] = [];
    if (wrongDens.length && (wrongNums.length === 0 || r() < 0.5)) {
        const p2 = pick(r, wrongDens);
        other.push({ visual: one(pizza(r, p2, k)), why: `This pizza has ${p2} equal slices, so each slice is 1/${p2}. We need ${p} slices.` });
    } else {
        const k2 = pick(r, wrongNums);
        other.push({ visual: one(pizza(r, p, k2)), why: `This pizza has ${k2} coloured slices. We need ${k}.` });
    }
    const unfair: Choice = { visual: one({ ...pizza(r, p, k), rays: unevenRays(p, sign) }), why: "These slices are not all the same size, so this is not a fair fraction." };
    const right: Choice = { visual: one(pizza(r, p, k)) };
    return mk("whichShows", `Which pizza shows ${k}/${p}?`, choices(r, right, [other[0], unfair]), `${k}/${p} means ${k} of ${p} equal slices are coloured.`, [p]);
};

const nameShaded: Generator = (r, d) => {
    const p = pick(r, pool(d));
    const k = int(r, 1, p - 1);
    const useBar = d >= 2 && r() < 0.4;
    const traps: Trap[] = [{ when: { n: k, d: p - k }, why: "The bottom number counts ALL the equal slices, not just the ones that are not coloured." }];
    return mk("nameShaded", useBar ? "What fraction of the chocolate bar is coloured?" : "What fraction of the pizza is coloured?", { kind: "fraction", value: frac(k, p) }, `${k} of the ${p} equal slices are coloured, so the fraction is ${k}/${p}.`, [p], {
        visual: useBar ? bar(r, p, k) : one(pizza(r, p, k)),
        traps,
    });
};

const numDen: Generator = (r, d) => {
    const p = pick(r, pool(d));
    const k = int(r, 1, p - 1);
    const visual = one(pizza(r, p, k));
    const type = int(r, 0, 3);
    if (type === 0) {
        const wrongs: Choice[] = [
            { text: `${k} slices are coloured`, why: "The bottom number does not count the coloured slices. The top number does that." },
            { text: `${p} friends are eating`, why: "The bottom number is about the slices, not about people." },
        ];
        return mk("numDen", `Look at ${k}/${p}. What does the bottom number ${p} tell us?`, choices(r, { text: `The pizza has ${p} equal slices` }, wrongs), `The bottom number (denominator) says how many equal slices the whole pizza has.`, [p], { visual });
    }
    if (type === 1) {
        const wrongs: Choice[] = [
            { text: `The pizza has ${k} slices`, why: "The number of slices in the whole pizza is the bottom number." },
            { text: `The slices are ${k} cm big`, why: "A fraction counts slices. It does not measure size in cm." },
        ];
        return mk("numDen", `Look at ${k}/${p}. What does the top number ${k} tell us?`, choices(r, { text: `${k} slices are coloured` }, wrongs), `The top number (numerator) says how many equal slices we are talking about.`, [p], { visual });
    }
    if (type === 2) {
        return mk("numDen", `${k} of ${p} equal slices are coloured. What is the numerator (the top number)?`, { kind: "number", value: k }, `The numerator is the top number. It counts the coloured slices: ${k}.`, [p], {
            visual,
            traps: [{ when: p, why: "That is the denominator (the bottom number). The numerator is the top number." }],
        });
    }
    return mk("numDen", `${k} of ${p} equal slices are coloured. What is the denominator (the bottom number)?`, { kind: "number", value: p }, `The denominator is the bottom number. It counts all the equal slices: ${p}.`, [p], {
        visual,
        traps: [{ when: k, why: "That is the numerator (the top number). The denominator is the bottom number." }],
    });
};

const cutIt: Generator = (r, d) => {
    const p = pick(r, pool(d));
    return mk("cutIt", `Cut the pizza into ${p} equal slices (${NAMES[p]}). Move the cutter.`, { kind: "cut", parts: p }, `${p} equal slices make ${NAMES[p]}. Each slice is 1/${p} of the pizza.`, [p], {
        visual: one({ parts: 1, shaded: [], live: true }),
    });
};

// ---------- world 2: make and name ----------
const serve: Generator = (r, d) => {
    const p = pick(r, pool(d));
    const k = int(r, 1, p - 1);
    const useBar = d >= 2 && r() < 0.4;
    const visual: Visual = useBar ? { t: "bar", ...barDims(p), shaded: [], pick: true } : one({ parts: p, shaded: [], pick: true });
    return mk("serve", `Serve ${k}/${p} of the ${useBar ? "chocolate bar" : "pizza"}. Tap the ${useBar ? "pieces" : "slices"} to colour them.`, { kind: "shade", count: k }, `${k}/${p} means ${k} of the ${p} equal ${useBar ? "pieces" : "slices"}. Colour ${k}.`, [p], { visual });
};

const setOf: Generator = (r, d) => {
    const p = pick(r, pool(d));
    const total = p * int(r, 1, Math.floor(12 / p));
    const n = d === 1 ? 1 : int(r, 1, p - 1);
    const each = total / p;
    const value = n * each;
    const traps: Trap[] = [];
    if (n > 1) traps.push({ when: each, why: `That is only 1/${p} of the sweets. You need ${n} of those groups.` });
    else if (p !== value) traps.push({ when: p, why: `${p} is the number of groups. How many sweets are in one group?` });
    return mk("setOf", `What is ${n}/${p} of these ${total} sweets? The sweets are in ${p} equal rows.`, { kind: "number", value, unit: "sweets" }, `${total} sweets in ${p} equal groups is ${each} in each group. ${n}/${p} is ${n} group${n > 1 ? "s" : ""}: ${value} sweets.`, [p], {
        visual: { t: "sweets", total, perRow: each, circled: 0, kind: "candy" },
        traps,
        meta: { dens: [p], result: frac(value, total) },
    });
};

const setName: Generator = (r, d) => {
    const t = pick(r, pool(d));
    const k = int(r, 1, t - 1);
    return mk("setName", `In a box of ${t} sweets, ${k} are chocolate (the ringed ones). What fraction of the sweets is chocolate?`, { kind: "fraction", value: frac(k, t) }, `${k} of the ${t} sweets are chocolate, so the fraction is ${k}/${t}.`, [t], {
        visual: { t: "sweets", total: t, perRow: Math.min(t, 6), circled: k, kind: "candy" },
        traps: [{ when: { n: k, d: t - k }, why: "The bottom number is ALL the sweets in the box, not only the other kind." }],
    });
};

// ---------- world 3: compare ----------
const cmpPair = (gen: string, a: Frac, b: Frac, r: Rng, why: (bigger: Frac, smaller: Frac) => string): Question => {
    const aBigger = compare(a, b) > 0;
    const bigger = aBigger ? a : b;
    const smaller = aBigger ? b : a;
    const text = (f: Frac) => show(f);
    const spec = (f: Frac): Visual => one({ parts: f.d, shaded: range(0, f.n - 1) });
    const order = r() < 0.5;
    const first = order ? a : b;
    const second = order ? b : a;
    const mkChoice = (f: Frac): Choice => ({ text: text(f), why: f === bigger ? undefined : why(bigger, smaller) });
    const list = [mkChoice(first), mkChoice(second)];
    return mk(gen, `Which is bigger: ${text(first)} or ${text(second)}?`, { kind: "choice", choices: list, correct: first === bigger ? 0 : 1 }, why(bigger, smaller), [a.d, b.d], {
        visual: { t: "pair", a: spec(first), b: spec(second), between: "or" },
        meta: { dens: [a.d, b.d], operands: [first, second] },
    });
};

const cmpUnit: Generator = (r, d) => {
    const [x, y] = shuffle(r, [...pool(d)]).slice(0, 2);
    return cmpPair("cmpUnit", frac(1, x), frac(1, y), r, (big, small) => `More slices means smaller slices. A slice of ${show(small)} is smaller than a slice of ${show(big)}.`);
};

const cmpSameDen: Generator = (r, d) => {
    const p = pick(r, pool(d).filter((x) => x >= 3));
    const [x, y] = shuffle(r, range(1, p - 1)).slice(0, 2);
    return cmpPair("cmpSameDen", frac(x, p), frac(y, p), r, (big, small) => `The slices are the same size. ${big.n} slices is more than ${small.n} slices.`);
};

const cmpSameNum: Generator = (r, d) => {
    const [x, y] = shuffle(r, [...pool(d)]).slice(0, 2);
    const n = int(r, 1, Math.min(x, y) - 1);
    return cmpPair("cmpSameNum", frac(n, x), frac(n, y), r, (big, small) => `Both have ${n} slice${n > 1 ? "s" : ""}, but ${show(big)} has bigger slices. Fewer slices in the whole pizza means each slice is bigger (1/${big.d} is bigger than 1/${small.d}).`);
};

const cmpHalf: Generator = (r, d) => {
    const p = pick(r, pool(d).filter((x) => x >= 3));
    const n = int(r, 1, p - 1);
    const c = compare(frac(n, p), frac(1, 2));
    const why = c === 0 ? `Half of ${p} slices is ${halfOf(p)}. ${n} is exactly half, so ${n}/${p} = 1/2.` : `Half of ${p} slices is ${halfOf(p)}. ${n} is ${c > 0 ? "more" : "less"} than that.`;
    const texts = ["more than 1/2", "less than 1/2", "equal to 1/2"];
    const right = c > 0 ? 0 : c < 0 ? 1 : 2;
    return mk("cmpHalf", `Is ${n}/${p} more than, less than or equal to 1/2?`, { kind: "choice", choices: texts.map((text, i) => ({ text, why: i === right ? undefined : why })), correct: right }, why, [p], {
        visual: one(pizza(r, p, n)),
        meta: { dens: [p], operands: [frac(n, p), frac(1, 2)] },
    });
};

const cmpAny: Generator = (r) => {
    const dens = [2, 3, 4, 5, 6, 8, 10, 12];
    const options: [Frac, Frac][] = [];
    for (const a of dens) for (const b of dens) {
        if (a === b || lcm(a, b) > 24) continue;
        for (const x of range(1, a - 1)) for (const y of range(1, b - 1)) if (compare(frac(x, a), frac(y, b)) !== 0) options.push([frac(x, a), frac(y, b)]);
    }
    const [a, b] = pick(r, options);
    return cmpPair("cmpAny", a, b, r, (big, small) => {
        const l = lcm(big.d, small.d);
        const bigDen = big.d > small.d ? " A bigger bottom number does not make a bigger fraction." : "";
        return `Use the same slices: ${big.n * (l / big.d)}/${l} and ${small.n * (l / small.d)}/${l}. Now ${show(big)} is bigger.${bigDen}`;
    });
};

const smallest: Generator = (r, d) => {
    const dens = shuffle(r, [...pool(d)]).slice(0, 3);
    const fs = dens.map((p) => frac(1, p));
    const small = Math.max(...dens);
    const why = "More slices means smaller slices. The biggest bottom number gives the smallest slice.";
    const list: Choice[] = fs.map((f) => ({ text: show(f), why: f.d === small ? undefined : why }));
    return mk("smallest", `Which is the SMALLEST: ${fs.map(show).join(", ")}?`, { kind: "choice", choices: list, correct: dens.indexOf(small) }, why, dens, { meta: { dens, operands: fs } });
};

const lineTap: Generator = (r, d) => {
    const p = pick(r, pool(d));
    const k = int(r, 1, p - 1);
    return mk("lineTap", `Tap ${k}/${p} on the number line. The line is cut into ${p} equal steps.`, { kind: "tick", correct: k }, `Count ${k} steps of 1/${p} from 0. That is ${k}/${p}.`, [p], { visual: { t: "line", den: p } });
};

const lineName: Generator = (r, d) => {
    const p = pick(r, pool(d));
    const k = int(r, 1, p - 1);
    return mk("lineName", `What fraction is the red dot on the number line?`, { kind: "fraction", value: frac(k, p) }, `The line has ${p} equal steps from 0 to 1. The dot is ${k} steps along, so it is ${k}/${p}.`, [p], {
        visual: { t: "line", den: p, point: k },
        traps: [{ when: { n: k, d: p + 1 }, why: `Count the steps, not the marks. The line has ${p} steps from 0 to 1.` }],
    });
};

// ---------- world 4: equivalent fractions ----------
const cutMore: Generator = (r, d) => {
    const cands: [number, number][] = [];
    for (const p of d === 2 ? [2, 3, 4] : [2, 3, 4, 5, 6]) for (const m of d === 2 ? [2] : [2, 3, 4]) if (p * m <= POOL_MAX[d]) cands.push([p, m]);
    const [p, m] = pick(r, cands);
    const k = int(r, 1, p - 1);
    const a = pizza(r, p, k);
    const start = a.shaded[0];
    const bShaded = d === 2 ? range(0, k * m - 1).map((i) => (start * m + i) % (p * m)) : [];
    return mk("cutMore", `Cut every slice into ${m} smaller slices. Then ${k}/${p} = ?/${p * m}. What is the missing top number?`, { kind: "number", value: k * m }, `Each of the ${k} coloured slices becomes ${m} slices, so ${k} × ${m} = ${k * m}. ${k}/${p} = ${k * m}/${p * m}.`, [p, p * m], {
        visual: { t: "pair", a: one(a), b: one({ parts: p * m, shaded: bShaded }), between: "=" },
        traps: [{ when: k, why: `The top number changes too! There are ${m} times as many slices, so ${m} times as many are coloured.` }],
    });
};

const missing: Generator = (r, d) => {
    const cands: [number, number][] = [];
    for (const p of d === 2 ? [2, 3, 4] : [2, 3, 4, 5, 6]) for (const m of d === 2 ? [2] : [2, 3, 4, 5, 6]) if (p * m <= POOL_MAX[d]) cands.push([p, m]);
    const [p, m] = pick(r, cands);
    const k = int(r, 1, p - 1);
    const topMissing = d === 2 || r() < 0.5;
    if (topMissing) {
        return mk("missing", `${k}/${p} = ?/${p * m}. What number is missing?`, { kind: "number", value: k * m }, `The bottom went × ${m} (${p} → ${p * m}), so the top goes × ${m} too: ${k} × ${m} = ${k * m}.`, [p, p * m], {
            traps: [{ when: k + p * m - p, why: "Adding the same number does not keep the size. Multiply the top and the bottom by the same number." }],
        });
    }
    return mk("missing", `${k}/${p} = ${k * m}/?. What number is missing?`, { kind: "number", value: p * m }, `The top went × ${m} (${k} → ${k * m}), so the bottom goes × ${m} too: ${p} × ${m} = ${p * m}.`, [p, p * m], {
        traps: [{ when: p + k * m - k, why: "Adding the same number does not keep the size. Multiply the top and the bottom by the same number." }],
    });
};

const simplifyGen: Generator = (r, d) => {
    const cands: Frac[] = [];
    for (const b of range(2, 6)) for (const g of range(2, 6)) {
        if (b * g > POOL_MAX[d]) continue;
        for (const a of range(1, b - 1)) if (gcd(a, b) === 1) cands.push(frac(a * g, b * g));
    }
    const f = pick(r, cands);
    const s = simplify(f);
    const g = f.d / s.d;
    return mk("simplify", `Write ${show(f)} in its simplest form.`, { kind: "fraction", value: s, simplest: true }, `Divide the top and the bottom by ${g}: ${f.n} ÷ ${g} = ${s.n} and ${f.d} ÷ ${g} = ${s.d}. So ${show(f)} = ${show(s)}.`, [f.d, s.d], {
        visual: one(pizza(r, f.d, f.n)),
        traps: [{ when: { n: s.n, d: f.d }, why: "You divided only the top. Divide the top AND the bottom by the same number." }],
    });
};

const matchEq: Generator = (r, d) => {
    const cands: [number, number, number][] = [];
    for (const b of range(2, 6)) for (const m of range(2, 6)) {
        if (b * m > POOL_MAX[d]) continue;
        for (const a of range(1, b - 1)) if (gcd(a, b) === 1) cands.push([a, b, m]);
    }
    const [a, b, m] = pick(r, cands);
    const f = frac(a, b);
    const right = frac(a * m, b * m);
    const w1 = frac(a, b * m);
    const w2 = frac(a + 1, b + 1);
    const w3 = frac(a * m + 1, b * m);
    const list: Choice[] = [
        { text: show(right) },
        { text: show(w1), why: `Only the bottom changed. Change the top and the bottom the same way: ${a} × ${m} = ${a * m}.` },
        { text: show(w2), why: "Adding 1 to the top and the bottom does not keep the size. Multiply them by the same number." },
        { text: show(w3), why: `Close! The top should be ${a} × ${m} = ${a * m}.` },
    ];
    const pickedWrong = shuffle(r, [list[1], list[2], list[3]]).slice(0, 2);
    return mk("matchEq", `Which fraction is equal to ${show(f)}?`, choices(r, list[0], pickedWrong), `Multiply the top and the bottom by ${m}: ${show(f)} = ${show(right)}.`, [b, b * m], { visual: one(pizza(r, b, a)) });
};

// ---------- world 5: add and subtract ----------
const addSame: Generator = (r, d) => {
    const p = pick(r, pool(d).filter((x) => x >= 3));
    const total = int(r, 2, p);
    const k1 = int(r, 1, total - 1);
    const k2 = total - k1;
    const a = frac(k1, p);
    const b = frac(k2, p);
    const meta = { dens: [p], operands: [a, b], op: "+" as const, result: add(a, b) };
    if (d === 1) {
        return mk("addSame", `${show(a)} + ${show(b)} = ?  Serve the total: tap the slices on the last pizza.`, { kind: "shade", count: total }, `${k1} slices + ${k2} slices = ${total} slices out of ${p}. ${show(a)} + ${show(b)} = ${total}/${p}.`, [p], {
            visual: { t: "pizzas", items: [pizza(r, p, k1), pizza(r, p, k2), { parts: p, shaded: [], pick: true }], seps: ["+", "="] },
            meta,
        });
    }
    return mk("addSame", `${show(a)} + ${show(b)} = ?`, { kind: "fraction", value: frac(total, p) }, `The slices are the same size, so add the tops and keep the bottom: ${k1} + ${k2} = ${total}. The answer is ${total}/${p}.`, [p], {
        visual: { t: "pizzas", items: [pizza(r, p, k1), pizza(r, p, k2)], seps: ["+"] },
        traps: [{ when: { n: total, d: 2 * p }, why: "The slices stay the same size, so the bottom number stays the same. Only the tops are added." }],
        meta,
    });
};

const subSame: Generator = (r, d) => {
    const p = pick(r, pool(d).filter((x) => x >= 3));
    const k1 = int(r, 2, p);
    const k2 = int(r, 1, k1 - 1);
    const a = frac(k1, p);
    const b = frac(k2, p);
    return mk("subSame", `${show(a)} − ${show(b)} = ?`, { kind: "fraction", value: frac(k1 - k2, p) }, `The slices are the same size, so take away the tops and keep the bottom: ${k1} − ${k2} = ${k1 - k2}. The answer is ${k1 - k2}/${p}.`, [p], {
        visual: { t: "pizzas", items: [pizza(r, p, k1), pizza(r, p, k2)], seps: ["−"] },
        traps: [
            { when: { n: k1 + k2, d: p }, why: "That is adding. Take the slices away." },
        ],
        meta: { dens: [p], operands: [a, b], op: "-", result: sub(a, b) },
    });
};

const serveMixed: Generator = (r, d) => {
    const p = pick(r, pool(d).filter((x) => x <= (d === 1 ? 4 : 8)));
    const w = d === 1 ? 1 : int(r, 1, 2);
    const k = int(r, 1, p - 1);
    const items: PizzaSpec[] = Array.from({ length: w + 1 }, () => ({ parts: p, shaded: [], pick: true }));
    return mk("serveMixed", `Serve ${w} ${k}/${p} pizzas. That is ${w} whole pizza${w > 1 ? "s" : ""} and ${k}/${p} of another. Tap the slices.`, { kind: "shade", count: w * p + k }, `${w} whole pizza${w > 1 ? "s" : ""} is ${w * p} slices, and ${k} more slices make ${w * p + k}. So ${w} ${k}/${p} = ${w * p + k}/${p}.`, [p], {
        visual: { t: "pizzas", items },
    });
};

const improper: Generator = (r, d) => {
    const p = pick(r, pool(d).filter((x) => x <= (d === 1 ? 4 : 8)));
    const w = d === 1 ? 1 : int(r, 1, 2);
    const k = int(r, 1, p - 1);
    const n = w * p + k;
    const items: PizzaSpec[] = Array.from({ length: w + 1 }, (_, i) => ({ parts: p, shaded: range(0, Math.min(p, n - i * p) - 1) }));
    const visual: Visual = { t: "pizzas", items };
    if (d === 1) {
        return mk("improper", `The pizzas show ${n}/${p}. Write it as a mixed number (whole pizzas and a fraction).`, { kind: "mixed", value: { w, n: k, d: p } }, `${p} slices make 1 whole pizza. ${n}/${p} is ${w} whole pizza${w > 1 ? "s" : ""} and ${k}/${p}, so ${w} ${k}/${p}.`, [p], { visual });
    }
    return mk("improper", `The pizzas show ${w} ${k}/${p}. Write it as one fraction over ${p}.`, { kind: "fraction", value: frac(n, p) }, `${w} whole pizza${w > 1 ? "s" : ""} is ${w * p}/${p}. Add ${k}/${p} to get ${n}/${p}.`, [p], {
        visual,
        traps: [{ when: { n: w + k, d: p }, why: `Each whole pizza has ${p} slices. Work out ${w} × ${p} first, then add ${k}.` }],
    });
};

/** Pairs of bottom numbers for different-denominator sums, easiest first. */
const DIFF_PAIRS: Record<number, [number, number][]> = {
    2: [[2, 4], [2, 6], [3, 6], [2, 8], [4, 8]],
    3: [[2, 4], [2, 6], [3, 6], [2, 8], [4, 8], [2, 3], [3, 4], [4, 6], [3, 12], [4, 12], [6, 12], [2, 10], [5, 10], [2, 12]],
};

const commonDen: Generator = (r, d) => {
    const [a, b] = pick(r, DIFF_PAIRS[d]);
    const l = lcm(a, b);
    const traps: Trap[] = [];
    if (a * b !== l) traps.push({ when: a * b, why: `${a * b} works, but a smaller number works too. Count up in ${Math.max(a, b)}s and check it also fits ${Math.min(a, b)}.` });
    return mk("commonDen", `To add 1/${a} and 1/${b} we need slices of the same size. What is the smallest number that both ${a} and ${b} go into?`, { kind: "number", value: l }, `${a} and ${b} both go into ${l}. Cut the pizza into ${l} slices and both fractions fit.`, [a, b, l], { traps });
};

const diffSum = (r: Rng, d: number, op: "+" | "-", gen: string): Question => {
    const [a0, b0] = pick(r, DIFF_PAIRS[d]);
    const [a, b] = r() < 0.5 ? [a0, b0] : [b0, a0];
    const opts: [Frac, Frac][] = [];
    for (const x of range(1, a - 1)) for (const y of range(1, b - 1)) {
        const f = frac(x, a);
        const g = frac(y, b);
        if (op === "+" ? compare(add(f, g), frac(1, 1)) <= 0 : compare(f, g) > 0) opts.push([f, g]);
    }
    const [f, g] = pick(r, opts);
    const res = op === "+" ? add(f, g) : sub(f, g);
    const l = res.d;
    const fl = `${f.n * (l / f.d)}/${l}`;
    const gl = `${g.n * (l / g.d)}/${l}`;
    const traps: Trap[] = [];
    if (op === "+") traps.push({ when: { n: f.n + g.n, d: f.d + g.d }, why: `Do not add the bottoms! Slices of different sizes cannot be counted together. Change both to ${l}ths first.` });
    else if (f.n - g.n > 0 && !equal(frac(f.n - g.n, Math.max(f.d, g.d)), res)) traps.push({ when: { n: f.n - g.n, d: Math.max(f.d, g.d) }, why: `Different slice sizes. Change both to ${l}ths first, then take away.` });
    return mk(gen, `${show(f)} ${op === "+" ? "+" : "−"} ${show(g)} = ?`, { kind: "fraction", value: res }, `Use ${l}ths: ${show(f)} = ${fl} and ${show(g)} = ${gl}. ${op === "+" ? "Add" : "Take away"}: ${res.n}/${l}${isSimplest(res) ? "" : ` = ${show(simplify(res))}`}.`, [f.d, g.d], {
        visual: { t: "pizzas", items: [pizza(r, f.d, f.n), pizza(r, g.d, g.n)], seps: [op === "+" ? "+" : "−"] },
        traps,
        meta: { dens: [f.d, g.d], operands: [f, g], op, result: res },
    });
};
const addDiff: Generator = (r, d) => diffSum(r, d, "+", "addDiff");
const subDiff: Generator = (r, d) => diffSum(r, d, "-", "subDiff");

// ---------- world 6: fractions in life ----------
const share: Generator = (r, d) => {
    const p = pick(r, pool(d));
    if (d >= 2 && r() < 0.5) {
        const cands = pool(d).filter((x) => x >= 3 && x * 2 <= POOL_MAX[d]).flatMap((x) => range(2, 4).filter((m) => x * m <= POOL_MAX[d]).map((m) => [x, m] as const));
        const [friends, each] = pick(r, cands);
        const slices = friends * each;
        return mk("share", `A pizza has ${slices} slices. ${friends} friends share it fairly. How many slices does each friend get?`, { kind: "number", value: each, unit: "slices" }, `${slices} slices ÷ ${friends} friends = ${each} slices each. That is ${each}/${slices}, or 1/${friends} of the pizza.`, [slices], {
            visual: one({ parts: slices, shaded: [] }),
            traps: friends === each ? [] : [{ when: friends, why: `${friends} is the number of friends. Share the ${slices} slices equally among them.` }],
        });
    }
    return mk("share", `${p} friends share 1 pizza fairly. What fraction of the pizza does each friend get?`, { kind: "fraction", value: frac(1, p) }, `The pizza is cut into ${p} equal slices, one for each friend. Each friend gets 1/${p}.`, [p], {
        visual: d === 1 ? one({ parts: p, shaded: [0] }) : undefined,
        traps: [{ when: { n: 1, d: p - 1 }, why: `The bottom number is the number of equal shares: all ${p} friends, not the other ${p - 1}.` }],
    });
};

const recipe: Generator = (r, d) => {
    const p = pick(r, pool(d));
    const n = d === 1 ? 1 : int(r, 1, p - 1);
    const each = int(r, 1, p >= 6 ? 2 : 4);
    const total = p * each;
    const item = pick(r, ["cups of flour", "eggs", "spoons of sugar", "tomatoes", "slices of cheese"]);
    const value = n * each;
    const traps: Trap[] = [{ when: total, why: "That is the whole recipe. We only make part of it." }];
    if (n > 1) traps.push({ when: each, why: `That is only 1/${p} of the recipe. You need ${n} of those parts.` });
    return mk("recipe", `A recipe needs ${total} ${item}. You make ${fracWords(n, p)} of the recipe. How many ${item} do you need?`, { kind: "number", value, unit: item }, `Split ${total} into ${p} equal parts: ${each} in each part. ${n}/${p} is ${n} part${n > 1 ? "s" : ""}: ${value}.`, [p], { traps, meta: { dens: [p], result: frac(value, total) } });
};

const time: Generator = (r, d) => {
    const ps = d === 1 ? [2, 3, 4] : d === 2 ? [2, 3, 4, 6] : [2, 3, 4, 5, 6, 10, 12];
    const p = pick(r, ps);
    const n = d === 1 ? 1 : int(r, 1, p - 1);
    const each = 60 / p;
    const value = n * each;
    const traps: Trap[] = [];
    if (value !== p) traps.push({ when: p, why: `${p} is the bottom number. An hour has 60 minutes, so split 60 into ${p} equal parts.` });
    if (n > 1) traps.push({ when: each, why: `That is only 1/${p} of an hour. You need ${n} of those parts.` });
    return mk("time", `How many minutes are in ${fracWords(n, p)} of an hour?`, { kind: "number", value, unit: "minutes" }, `An hour has 60 minutes. 60 ÷ ${p} = ${each}. ${n}/${p} of an hour is ${value} minutes.`, [p], {
        visual: one({ parts: p, shaded: range(0, n - 1) }),
        traps,
        meta: { dens: [p], result: frac(value, 60) },
    });
};

const money: Generator = (r, d) => {
    const p = pick(r, d === 1 ? [2, 4] : d === 2 ? [2, 3, 4] : [2, 3, 4, 5, 10]);
    const n = d === 1 ? 1 : int(r, 1, p - 1);
    const amounts = range(4, 20).filter((a) => a % p === 0);
    const total = pick(r, amounts);
    const each = total / p;
    const value = n * each;
    const traps: Trap[] = [];
    if (n > 1) traps.push({ when: each, why: `That is only 1/${p} of $${total}. You need ${n} of those parts.` });
    traps.push({ when: total, why: `That is all the money. We want ${fracWords(n, p)} of it.` });
    return mk("money", `What is ${fracWords(n, p)} of $${total}?`, { kind: "number", value, prefix: "$" }, `Split $${total} into ${p} equal parts: $${each} each. ${n}/${p} is ${n} part${n > 1 ? "s" : ""}: $${value}.`, [p], {
        visual: { t: "sweets", total, perRow: each, circled: 0, kind: "coin" },
        traps,
        meta: { dens: [p], result: frac(value, total) },
    });
};

export const GENERATORS: Record<string, Generator> = {
    fairCut, whichShows, nameShaded, numDen, cutIt,
    serve, setOf, setName,
    cmpUnit, cmpSameDen, cmpSameNum, cmpHalf, cmpAny, smallest, lineTap, lineName,
    cutMore, missing, simplify: simplifyGen, matchEq,
    addSame, subSame, serveMixed, improper, commonDen, addDiff, subDiff,
    share, recipe, time, money,
};

/** Which difficulties each generator is built for. */
export const DIFFICULTIES: Record<string, number[]> = {
    fairCut: [1, 2, 3], whichShows: [1, 2, 3], nameShaded: [1, 2, 3], numDen: [1, 2, 3], cutIt: [1, 2, 3],
    serve: [1, 2, 3], setOf: [1, 2, 3], setName: [1, 2, 3],
    cmpUnit: [1, 2, 3], cmpSameDen: [1, 2, 3], cmpSameNum: [1, 2, 3], cmpHalf: [1, 2, 3], cmpAny: [3], smallest: [1, 2, 3], lineTap: [1, 2, 3], lineName: [1, 2, 3],
    cutMore: [2, 3], missing: [2, 3], simplify: [2, 3], matchEq: [2, 3],
    addSame: [1, 2, 3], subSame: [1, 2, 3], serveMixed: [1, 2, 3], improper: [1, 2, 3], commonDen: [2, 3], addDiff: [2, 3], subDiff: [2, 3],
    share: [1, 2, 3], recipe: [1, 2, 3], time: [1, 2, 3], money: [1, 2, 3],
};
