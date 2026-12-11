// "What comes next?" and "Odd one out" puzzles built from simple rules about shape, colour, count and rotation.
// A checker lists every answer the visible items allow, so each puzzle has exactly one answer.

import { makeRng, pick, shuffle, randInt, type Rng } from "./rng";

export type Attr = "shape" | "colour" | "count" | "rot";
export type Item = { shape: number; colour: number; count: number; rot: number };

export const SHAPES = ["circle", "square", "triangle", "star", "arrow", "heart", "diamond"];
export const ARROW = 4;
export const COLOURS = ["red", "blue", "green", "yellow", "purple"];
export const COLOUR_HEX = ["#ef4444", "#3b82f6", "#22c55e", "#facc15", "#a855f7"];
export const DIRECTIONS = ["up", "right", "down", "left"];
export const MAX_COUNT = 6;
export const ATTRS: Attr[] = ["shape", "colour", "count", "rot"];

export const DOMAIN: Record<Attr, number> = { shape: SHAPES.length, colour: COLOURS.length, count: MAX_COUNT, rot: 4 };
const lowest = (a: Attr) => (a === "count" ? 1 : 0);

export type SeqPuzzle = {
    kind: "next" | "odd";
    /** next: the items you see. odd: the items to choose from. */
    items: Item[];
    /** next: four choices. odd: same as items. */
    options: Item[];
    /** index into options */
    answer: number;
    /** the attributes that matter */
    focus: Attr[];
    explain: string;
};

const sameItem = (a: Item, b: Item) => a.shape === b.shape && a.colour === b.colour && a.count === b.count && a.rot === b.rot;
export const itemKey = (i: Item) => `${i.shape}-${i.colour}-${i.count}-${i.rot}`;

// ---------- what comes next ----------

/** Every next value that some simple rule (same, repeating pattern of 2 or 3, or counting by a step) allows. */
export function predictNext(attr: Attr, seq: readonly number[]): number[] {
    const out = new Set<number>();
    const n = seq.length;
    for (let p = 1; p <= 3; p++) {
        if (n < 2 * p) continue;
        let ok = true;
        for (let i = p; i < n; i++) if (seq[i] !== seq[i - p]) ok = false;
        if (ok) out.add(seq[n - p]);
    }
    if (attr === "count" || attr === "rot") {
        for (const d of [-2, -1, 1, 2]) {
            if (n < 3) break;
            let ok = true;
            for (let i = 1; i < n; i++) {
                const diff = attr === "rot" ? (((seq[i] - seq[i - 1]) % 4) + 4) % 4 : seq[i] - seq[i - 1];
                if (diff !== (attr === "rot" ? ((d % 4) + 4) % 4 : d)) ok = false;
            }
            if (!ok) continue;
            const next = attr === "rot" ? (((seq[n - 1] + d) % 4) + 4) % 4 : seq[n - 1] + d;
            if (attr === "count" && (next < 1 || next > MAX_COUNT)) continue;
            out.add(next);
        }
    }
    return [...out];
}

type Rule = { attr: Attr; type: "const"; value: number } | { attr: Attr; type: "cycle"; values: number[] } | { attr: Attr; type: "step"; start: number; step: number };

const ruleValue = (r: Rule, i: number): number => {
    if (r.type === "const") return r.value;
    if (r.type === "cycle") return r.values[i % r.values.length];
    return r.attr === "rot" ? (((r.start + r.step * i) % 4) + 4) % 4 : r.start + r.step * i;
};

const distinctValues = (rng: Rng, attr: Attr, k: number, avoid: number[] = []): number[] => {
    const all = Array.from({ length: DOMAIN[attr] }, (_, i) => i + lowest(attr)).filter((v) => !avoid.includes(v));
    return shuffle(rng, all).slice(0, k);
};

const listWords = (attr: Attr, vals: number[]) =>
    vals.map((v) => (attr === "colour" ? COLOURS[v] : attr === "shape" ? `${SHAPES[v]}` : String(v))).join(", ");

function explainRule(r: Rule, len: number, truth: number): string {
    if (r.type === "const") return "";
    const seen = Array.from({ length: Math.min(len, 6) }, (_, i) => ruleValue(r, i));
    if (r.attr === "colour") return `The colours repeat in the same order: ${listWords("colour", seen)}. So the next colour is ${COLOURS[truth]}.`;
    if (r.attr === "shape") return `The shapes repeat in the same order: ${listWords("shape", seen)}. So the next shape is the ${SHAPES[truth]}.`;
    if (r.attr === "count") {
        const d = (r as { step: number }).step;
        return `The number of shapes ${d > 0 ? "goes up" : "goes down"} by ${Math.abs(d)} each time (${seen.join(", ")}). So the next one has ${truth}.`;
    }
    const d = ((r as { step: number }).step + 4) % 4;
    const turn = d === 1 ? "a quarter turn to the right" : d === 3 ? "a quarter turn to the left" : "a half turn";
    return `The arrow makes ${turn} each time. So the next one points ${DIRECTIONS[truth]}.`;
}

/** tier 1: one thing changes. tier 2: two things change. tier 3: harder rules, rotation, longer patterns. */
export function makeNext(tier: 1 | 2 | 3, seed: number): SeqPuzzle {
    for (let salt = 0; salt < 300; salt++) {
        const rng = makeRng(seed * 7919 + salt);
        const arrow = tier === 3 && rng() < 0.6;
        const varying: Attr[] = [];
        const rules: Rule[] = [];
        const cycleRule = (attr: Attr, p: number): Rule => ({ attr, type: "cycle", values: distinctValues(rng, attr, p, attr === "shape" && arrow ? [ARROW] : []) });
        const stepRule = (attr: Attr, step: number): Rule => {
            if (attr === "rot") return { attr, type: "step", start: randInt(rng, 4), step };
            return { attr, type: "step", start: step > 0 ? 1 : MAX_COUNT, step };
        };
        const choose: Attr[] = arrow ? ["colour", "count"] : ["colour", "shape", "count"];
        if (tier === 1) {
            const a = pick(rng, choose);
            varying.push(a);
            rules.push(a === "count" ? stepRule(a, pick(rng, [1, -1])) : cycleRule(a, pick(rng, [2, 3])));
        } else if (tier === 2) {
            const pair = shuffle(rng, choose).slice(0, 2);
            for (const a of pair) {
                varying.push(a);
                rules.push(a === "count" ? stepRule(a, pick(rng, [1, -1])) : cycleRule(a, 2));
            }
        } else if (arrow) {
            varying.push("rot");
            rules.push(stepRule("rot", pick(rng, [1, 3, 2])));
            const a = pick(rng, ["colour", "count"] as Attr[]);
            varying.push(a);
            rules.push(a === "count" ? stepRule(a, pick(rng, [1, -1])) : cycleRule(a, pick(rng, [2, 3])));
        } else {
            const pair = shuffle(rng, ["colour", "shape", "count"] as Attr[]).slice(0, 2);
            for (const a of pair) {
                varying.push(a);
                rules.push(a === "count" ? stepRule(a, pick(rng, [1, -1, 2])) : cycleRule(a, pick(rng, [2, 3])));
            }
        }
        const len = rules.some((r) => r.type === "cycle" && r.values.length === 3) ? 6 : 5;
        // a count that goes up by 2 would leave the range: keep it in bounds
        const value = (attr: Attr, i: number): number => {
            const r = rules.find((x) => x.attr === attr);
            if (r) return ruleValue(r, i);
            if (attr === "shape") return arrow ? ARROW : constShape;
            if (attr === "rot") return 0;
            if (attr === "colour") return constColour;
            return constCount;
        };
        const constShape = randInt(rng, 4);
        const constColour = randInt(rng, COLOURS.length);
        const constCount = 1 + randInt(rng, 3);
        const at = (i: number): Item => ({ shape: value("shape", i), colour: value("colour", i), count: value("count", i), rot: value("rot", i) });
        const items = Array.from({ length: len }, (_, i) => at(i));
        const truth = at(len);
        if (items.some((it) => it.count < 1 || it.count > MAX_COUNT) || truth.count < 1 || truth.count > MAX_COUNT) continue;
        // uniqueness: every attribute must have exactly one allowed next value, and it must be the true one
        const okAll = ATTRS.every((a) => {
            const pred = predictNext(a, items.map((it) => it[a]));
            return pred.length === 1 && pred[0] === truth[a];
        });
        if (!okAll) continue;
        // choices: the true item plus three that break one rule
        const wrong: Item[] = [];
        const tries = shuffle(rng, varying.flatMap((a) => Array.from({ length: DOMAIN[a] }, (_, k) => ({ a, v: k + lowest(a) }))));
        for (const t of tries) {
            if (t.v === truth[t.a]) continue;
            if (t.a === "shape" && arrow) continue;
            const cand = { ...truth, [t.a]: t.v } as Item;
            if (!wrong.some((w) => sameItem(w, cand))) wrong.push(cand);
            if (wrong.length === 3) break;
        }
        if (wrong.length < 3) continue;
        const options = shuffle(rng, [truth, ...wrong]);
        const answer = options.findIndex((o) => sameItem(o, truth));
        const explain = rules.map((r) => explainRule(r, len, truth[r.attr])).filter(Boolean).join(" ");
        return { kind: "next", items, options, answer, focus: varying, explain };
    }
    throw new Error("could not build a sequence");
}

// ---------- odd one out ----------

/** Items that are the only one different on some attribute. A good puzzle has exactly one. */
export function oddCandidates(items: readonly Item[]): { index: number; attr: Attr }[] {
    const out: { index: number; attr: Attr }[] = [];
    for (const attr of ATTRS) {
        for (let i = 0; i < items.length; i++) {
            const others = items.filter((_, j) => j !== i);
            if (others.every((o) => o[attr] === others[0][attr]) && items[i][attr] !== others[0][attr]) out.push({ index: i, attr });
        }
    }
    return out;
}

const describeValue = (attr: Attr, v: number): string =>
    attr === "colour" ? COLOURS[v] : attr === "shape" ? `${SHAPES[v]}${v === ARROW ? "" : ""}` : attr === "count" ? `${v} shape${v === 1 ? "" : "s"}` : `pointing ${DIRECTIONS[v]}`;

/** tier 1: five items, one different colour/shape/count. tier 2: six items, two things match and one of them breaks. */
export function makeOdd(tier: 1 | 2, seed: number): SeqPuzzle {
    for (let salt = 0; salt < 400; salt++) {
        const rng = makeRng(seed * 104729 + salt);
        const arrow = rng() < 0.3;
        const pool: Attr[] = arrow ? ["colour", "count", "rot"] : ["colour", "shape", "count"];
        const shared = shuffle(rng, pool).slice(0, tier === 1 ? 1 : 2);
        const odd = shared[0];
        const n = tier === 1 ? 5 : 6;
        const base: Item = { shape: arrow ? ARROW : randInt(rng, 4), colour: randInt(rng, COLOURS.length), count: 1 + randInt(rng, 4), rot: 0 };
        const free = (attr: Attr): number => (attr === "rot" ? (arrow ? randInt(rng, 4) : 0) : attr === "shape" && arrow ? ARROW : randInt(rng, DOMAIN[attr]) + lowest(attr));
        const make = (): Item => {
            const it = { ...base };
            for (const a of ATTRS) if (!shared.includes(a)) it[a] = free(a);
            return it;
        };
        const items = Array.from({ length: n }, make);
        const index = randInt(rng, n);
        const other = distinctValues(rng, odd, 1, [base[odd]]);
        if (!other.length) continue;
        items[index][odd] = other[0];
        if (items.some((it) => it.count < 1 || it.count > MAX_COUNT)) continue;
        const cands = oddCandidates(items);
        if (cands.length !== 1 || cands[0].index !== index) continue;
        const others = shared.filter((a) => a !== odd);
        const extra = others.length ? ` They also all have the same ${others.map((a) => (a === "rot" ? "direction" : a === "count" ? "number of shapes" : a)).join(" and ")}, so look closely.` : "";
        const verb = odd === "count" ? ["show", "shows"] : odd === "rot" ? ["point", "points"] : ["are", "is"];
        const val = (v: number) => (odd === "rot" ? DIRECTIONS[v] : describeValue(odd, v));
        const explain = `All the others ${verb[0]} ${val(base[odd])}. This one ${verb[1]} ${val(items[index][odd])}.${extra}`;
        return { kind: "odd", items, options: items, answer: index, focus: [odd], explain };
    }
    throw new Error("could not build an odd one out");
}

export function makeRound(kind: "next" | "odd" | "mixed", tier: 1 | 2 | 3, seed: number, count = 5): SeqPuzzle[] {
    return Array.from({ length: count }, (_, i) => {
        const k = kind === "mixed" ? (i % 2 === 0 ? "next" : "odd") : kind;
        return k === "next" ? makeNext(tier, seed + i * 31) : makeOdd(tier === 1 ? 1 : 2, seed + i * 31);
    });
}

export type SeqHint = { text: string; remove?: number };

/** Hint 1 says where to look. Hint 2 and later cross out a wrong choice. */
export function seqHint(p: SeqPuzzle, level: number, removed: readonly number[]): SeqHint {
    const names = p.focus.map((a) => (a === "rot" ? "direction" : a === "count" ? "number of shapes" : a));
    if (level === 0) return { text: p.kind === "next" ? `Look at the ${names.join(" and the ")} of the items, one after another.` : `Compare the ${names[0]} of the items. Which one does not match the rest?` };
    const wrong = p.options.map((_, i) => i).filter((i) => i !== p.answer && !removed.includes(i));
    if (!wrong.length) return { text: "Only the right choice is left." };
    return { text: "One wrong choice is crossed out for you.", remove: wrong[0] };
}
