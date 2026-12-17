// The algebra engine: pure functions, exact fractions, no React.
import { ONE, ZERO, abs, add, cmp, div, eq, fmtQ, fmtTerms, isInt, isZero, mul, neg, q, sign, sub, toNum, type Q } from "./rational";

export { q, fmtQ, parseQ, type Q } from "./rational";

// ---------- small seeded random numbers ----------
export type Rng = { next: () => number; int: (lo: number, hi: number) => number; pick: <T>(a: readonly T[]) => T; chance: (p: number) => boolean };
export function rng(seed: number): Rng {
    let s = (seed * 2654435761 + 12345) >>> 0;
    const next = () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
    return { next, int, pick: (a) => a[int(0, a.length - 1)], chance: (p) => next() < p };
}

// ---------- linear expressions and equations: a x + b ----------
export type Lin = { a: Q; b: Q };
export type Eq = { l: Lin; r: Lin };
export const lin = (a: number, b: number): Lin => ({ a: q(a), b: q(b) });
export const mkEq = (l: [number, number], r: [number, number]): Eq => ({ l: lin(l[0], l[1]), r: lin(r[0], r[1]) });

export const evalLin = (l: Lin, x: Q): Q => add(mul(l.a, x), l.b);
export const fmtLin = (l: Lin) => fmtTerms([[l.a, "x"], [l.b, ""]]);
export const fmtEq = (e: Eq) => `${fmtLin(e.l)} = ${fmtLin(e.r)}`;
export const holds = (e: Eq, x: Q) => eq(evalLin(e.l, x), evalLin(e.r, x));

export type OpKind = "add" | "sub" | "mul" | "div" | "addx" | "subx";
export type Op = { kind: OpKind; n: Q };
export const op = (kind: OpKind, n: number): Op => ({ kind, n: q(n) });

export function fmtOp(o: Op): string {
    const n = fmtQ(o.n);
    switch (o.kind) {
        case "add": return `+ ${n}`;
        case "sub": return `- ${n}`;
        case "mul": return `× ${n}`;
        case "div": return `÷ ${n}`;
        case "addx": return `+ ${o.n.n === 1 && o.n.d === 1 ? "" : n}x`;
        case "subx": return `- ${o.n.n === 1 && o.n.d === 1 ? "" : n}x`;
    }
}

function applyLin(l: Lin, o: Op): Lin {
    switch (o.kind) {
        case "add": return { a: l.a, b: add(l.b, o.n) };
        case "sub": return { a: l.a, b: sub(l.b, o.n) };
        case "mul": return { a: mul(l.a, o.n), b: mul(l.b, o.n) };
        case "div": return { a: div(l.a, o.n), b: div(l.b, o.n) };
        case "addx": return { a: add(l.a, o.n), b: l.b };
        case "subx": return { a: sub(l.a, o.n), b: l.b };
    }
}

/** Why an operation was refused. "nothing" means it would change nothing. */
export type Refusal = "zero" | "nothing";
const refusal = (o: Op): Refusal | null => {
    if (o.kind === "mul" || o.kind === "div") {
        if (isZero(o.n)) return "zero";
        return eq(o.n, ONE) ? "nothing" : null;
    }
    return isZero(o.n) ? "nothing" : null;
};

/** Does the same thing to both sides, so the scale stays level. */
export function applyOp(e: Eq, o: Op): { ok: true; eq: Eq } | { ok: false; reason: Refusal } {
    const why = refusal(o);
    if (why) return { ok: false, reason: why };
    return { ok: true, eq: { l: applyLin(e.l, o), r: applyLin(e.r, o) } };
}

/** The unique solution of the equation, or "all" / "none". */
export function solveEq(e: Eq): Q | "all" | "none" {
    const da = sub(e.l.a, e.r.a);
    const db = sub(e.r.b, e.l.b);
    if (isZero(da)) return isZero(db) ? "all" : "none";
    return div(db, da);
}

/** The (unbalanced) result of doing an operation to one side only. */
export function applyOneSide(e: Eq, o: Op, side: "l" | "r"): Eq {
    if (refusal(o)) return e;
    return side === "l" ? { l: applyLin(e.l, o), r: e.r } : { l: e.l, r: applyLin(e.r, o) };
}

/**
 * What happens when you do an operation to ONE side only. The scale tips toward the heavier side,
 * judged with the real value of x. +1 = left side is heavier, -1 = right side, 0 = still level.
 */
export function oneSidedTilt(e: Eq, o: Op, side: "l" | "r"): number {
    if (refusal(o)) return 0;
    const x = solveEq(e);
    if (typeof x === "string") return 0;
    const l = side === "l" ? applyLin(e.l, o) : e.l;
    const r = side === "r" ? applyLin(e.r, o) : e.r;
    return sign(sub(evalLin(l, x), evalLin(r, x)));
}

const xAlone = (l: Lin) => eq(l.a, ONE) && isZero(l.b);
/** x on its own on one side, a plain number on the other. */
export const isSolvedEq = (e: Eq) => (xAlone(e.l) && isZero(e.r.a)) || (xAlone(e.r) && isZero(e.l.a));

/** A short, sensible way to solve the equation (used for the star target). Throws if there is no single answer. */
export function solutionSteps(e: Eq): Op[] {
    const steps: Op[] = [];
    let cur = e;
    const go = (o: Op) => {
        const r = applyOp(cur, o);
        if (!r.ok) throw new Error("bad step");
        cur = r.eq;
        steps.push(o);
    };
    if (typeof solveEq(e) === "string") throw new Error("no single answer");
    if (isSolvedEq(cur)) return steps;
    if (!isZero(cur.l.a) && !isZero(cur.r.a)) {
        const m = cmp(cur.l.a, cur.r.a) <= 0 ? cur.l.a : cur.r.a;
        if (!isZero(m)) go({ kind: m.n > 0 ? "subx" : "addx", n: abs(m) });
    }
    const side: "l" | "r" = !isZero(cur.l.a) ? "l" : "r";
    const b = cur[side].b;
    if (!isZero(b)) go({ kind: b.n > 0 ? "sub" : "add", n: abs(b) });
    const a = cur[side].a;
    if (!eq(a, ONE)) go({ kind: "div", n: a });
    return steps;
}

// ---------- polynomials up to x^2 ----------
export type Poly = [Q, Q, Q]; // constant, x, x²
export const poly = (c0: number, c1: number, c2: number): Poly => [q(c0), q(c1), q(c2)];
export const fmtPoly = (p: Poly) => fmtTerms([[p[2], "x²"], [p[1], "x"], [p[0], ""]]);
export const evalPoly = (p: Poly, x: Q) => add(add(p[0], mul(p[1], x)), mul(p[2], mul(x, x)));
export const addPoly = (a: Poly, b: Poly): Poly => [add(a[0], b[0]), add(a[1], b[1]), add(a[2], b[2])];

/** A tile on the table: x² (p=2), x (p=1) or 1 (p=0), positive or negative. */
export type Tile = { p: 0 | 1 | 2; neg: boolean };
export const tilePoly = (t: Tile): Poly => {
    const p: Poly = poly(0, 0, 0);
    p[t.p] = q(t.neg ? -1 : 1);
    return p;
};
export const polyFromTiles = (tiles: readonly Tile[]): Poly => tiles.reduce((s, t) => addPoly(s, tilePoly(t)), poly(0, 0, 0));
const tileText = (t: Tile) => (t.p === 2 ? "x²" : t.p === 1 ? "x" : "1");
/** The tiles written out one by one, like x² + x - x + 3 */
export const fmtTiles = (tiles: readonly Tile[]) => tiles.map((t, i) => (i === 0 ? (t.neg ? "-" : "") : t.neg ? " - " : " + ") + tileText(t)).join("");

/** Three answers to pick from: the real one and two common slips. Returns the options and where the right one sits. */
export function makeOptions(p: Poly, r: Rng): { options: string[]; answer: number } {
    const right = fmtPoly(p);
    const wrong = new Set<string>();
    const slips: Poly[] = [];
    for (let i = 0; i < 3; i++) {
        if (!isZero(p[i])) {
            const f = [...p] as Poly;
            f[i] = neg(f[i]);
            slips.push(f);
        }
        const g = [...p] as Poly;
        g[i] = add(g[i], q(r.chance(0.5) ? 1 : -1));
        slips.push(g);
    }
    if (!isZero(p[1])) slips.push([p[0], ZERO, add(p[2], p[1])]); // mixing x and x²
    let guard = 0;
    while (wrong.size < 2 && guard++ < 200) {
        const s = fmtPoly(r.pick(slips));
        if (s !== right) wrong.add(s);
    }
    const options = [...wrong];
    if (options.length < 2) throw new Error("not enough slips");
    const answer = r.int(0, 2);
    options.splice(answer, 0, right);
    return { options, answer };
}

/** a(bx + c) written out */
export const fmtBracket = (a: number, b: number, c: number) => `${a}(${fmtTerms([[q(b), "x"], [q(c), ""]])})`;
export const expandBracket = (a: number, b: number, c: number): Poly => poly(a * c, a * b, 0);

/** "3(2)² - 2(2) + 1": the expression with a number put in for x */
export function fmtSubstituted(p: Poly, x: Q): string {
    const v = `(${fmtQ(x)})`;
    const parts: Array<[Q, string]> = [];
    for (const i of [2, 1, 0] as const) parts.push([p[i], i === 2 ? `${v}²` : i === 1 ? v : ""]);
    return fmtTerms(parts);
}

// ---------- inequalities ----------
export type Cmp = "<" | "<=" | ">" | ">=";
export type Ineq = { l: Lin; r: Lin; op: Cmp };
export const mkIneq = (l: [number, number], op: Cmp, r: [number, number]): Ineq => ({ l: lin(l[0], l[1]), op, r: lin(r[0], r[1]) });
const SIGN: Record<Cmp, string> = { "<": "<", "<=": "≤", ">": ">", ">=": "≥" };
export const fmtCmp = (c: Cmp) => SIGN[c];
export const fmtIneq = (i: Ineq) => `${fmtLin(i.l)} ${SIGN[i.op]} ${fmtLin(i.r)}`;
export const flipCmp = (c: Cmp): Cmp => (c === "<" ? ">" : c === "<=" ? ">=" : c === ">" ? "<" : "<=");

export function satisfies(i: Ineq, x: Q): boolean {
    const c = cmp(evalLin(i.l, x), evalLin(i.r, x));
    return i.op === "<" ? c < 0 : i.op === "<=" ? c <= 0 : i.op === ">" ? c > 0 : c >= 0;
}

/** Multiplying or dividing by a negative number turns the sign around. */
export const flipsSign = (o: Op) => (o.kind === "mul" || o.kind === "div") && o.n.n < 0;

export function applyIneq(i: Ineq, o: Op): { ok: true; ineq: Ineq; flipped: boolean } | { ok: false; reason: Refusal } {
    const r = applyOp({ l: i.l, r: i.r }, o);
    if (!r.ok) return r;
    const flipped = flipsSign(o);
    return { ok: true, ineq: { l: r.eq.l, r: r.eq.r, op: flipped ? flipCmp(i.op) : i.op }, flipped };
}

export const isSolvedIneq = (i: Ineq) => xAlone(i.l) && isZero(i.r.a);

export function ineqSteps(i: Ineq): Op[] {
    const e = solutionSteps({ l: i.l, r: i.r });
    return e;
}

/** What a number-line picture says: a circle at a point, open or closed, with an arrow left or right. */
export type NumberLine = { at: Q; closed: boolean; right: boolean };
export function graphOf(i: Ineq): NumberLine | null {
    if (!isSolvedIneq(i)) return null;
    return { at: i.r.b, closed: i.op === "<=" || i.op === ">=", right: i.op === ">" || i.op === ">=" };
}
export const graphMatches = (i: Ineq, g: NumberLine) => {
    const t = graphOf(i);
    return !!t && eq(t.at, g.at) && t.closed === g.closed && t.right === g.right;
};
/** Is x inside the shaded part of the picture? */
export function graphHas(g: NumberLine, x: Q): boolean {
    const c = cmp(x, g.at);
    if (c === 0) return g.closed;
    return g.right ? c > 0 : c < 0;
}

// ---------- straight lines ----------
export type Line = { m: Q; c: Q };
export type Pt = { x: Q; y: Q };
export const pt = (x: number, y: number): Pt => ({ x: q(x), y: q(y) });
export const mkLine = (m: number, c: number, d = 1): Line => ({ m: q(m, d), c: q(c) });
export const fmtLine = (l: Line) => `y = ${fmtTerms([[l.m, "x"], [l.c, ""]])}`;
export const lineY = (l: Line, x: Q) => add(mul(l.m, x), l.c);
export const onLine = (l: Line, p: Pt) => eq(lineY(l, p.x), p.y);
export const isParallel = (a: Line, b: Line) => eq(a.m, b.m);
export const gradientOf = (a: Pt, b: Pt): Q | null => (eq(a.x, b.x) ? null : div(sub(b.y, a.y), sub(b.x, a.x)));
export function lineThrough(a: Pt, b: Pt): Line | null {
    const m = gradientOf(a, b);
    return m ? { m, c: sub(a.y, mul(m, a.x)) } : null;
}
export function intersect(a: Line, b: Line): Pt | "parallel" | "same" {
    if (eq(a.m, b.m)) return eq(a.c, b.c) ? "same" : "parallel";
    const x = div(sub(b.c, a.c), sub(a.m, b.m));
    return { x, y: lineY(a, x) };
}

// ---------- two equations, two unknowns: a x + b y = c ----------
export type Eq2 = { a: Q; b: Q; c: Q };
export const mkEq2 = (a: number, b: number, c: number): Eq2 => ({ a: q(a), b: q(b), c: q(c) });
export const fmtEq2 = (e: Eq2) => `${fmtTerms([[e.a, "x"], [e.b, "y"]])} = ${fmtQ(e.c)}`;
export const holds2 = (e: Eq2, x: Q, y: Q) => eq(add(mul(e.a, x), mul(e.b, y)), e.c);

/** Multiply each equation (m1, m2), then add or subtract them. Multiplying by zero is refused. */
export function combine(e1: Eq2, e2: Eq2, m1: Q, m2: Q, mode: "add" | "sub"): Eq2 | null {
    if (isZero(m1) || isZero(m2)) return null;
    const f = mode === "add" ? add : sub;
    return { a: f(mul(e1.a, m1), mul(e2.a, m2)), b: f(mul(e1.b, m1), mul(e2.b, m2)), c: f(mul(e1.c, m1), mul(e2.c, m2)) };
}
/** Which letter is left after combining: "x", "y", both (null) or neither ("none"). */
export function remaining(e: Eq2): "x" | "y" | null | "none" {
    const ax = !isZero(e.a);
    const by = !isZero(e.b);
    return ax && by ? null : ax ? "x" : by ? "y" : "none";
}
export function solveSimul(e1: Eq2, e2: Eq2): { x: Q; y: Q } | null {
    const det = sub(mul(e1.a, e2.b), mul(e2.a, e1.b));
    if (isZero(det)) return null;
    return { x: div(sub(mul(e1.c, e2.b), mul(e2.c, e1.b)), det), y: div(sub(mul(e1.a, e2.c), mul(e2.a, e1.c)), det) };
}
/** The multipliers and sign that cancel one letter, with the smallest numbers. */
export function planElim(e1: Eq2, e2: Eq2): { m1: Q; m2: Q; mode: "add" | "sub" } | null {
    let best: { m1: Q; m2: Q; mode: "add" | "sub" } | null = null;
    let bestCost = Infinity;
    for (let m1 = -6; m1 <= 6; m1++)
        for (let m2 = -6; m2 <= 6; m2++)
            for (const mode of ["add", "sub"] as const) {
                const r = combine(e1, e2, q(m1), q(m2), mode);
                if (!r) continue;
                const left = remaining(r);
                if (left !== "x" && left !== "y") continue;
                const cost = Math.abs(m1) + Math.abs(m2) + (m1 < 0 ? 1 : 0) + (m2 < 0 ? 1 : 0);
                if (cost < bestCost) {
                    bestCost = cost;
                    best = { m1: q(m1), m2: q(m2), mode };
                }
            }
    return best;
}

// ---------- quadratics ----------
/** x² + b x + c with whole-number b and c */
export const fmtQuad = (b: number, c: number) => fmtTerms([[ONE, "x²"], [q(b), "x"], [q(c), ""]]);
export const fmtFactors = (p: number, r: number) => `(${fmtTerms([[ONE, "x"], [q(p), ""]])})(${fmtTerms([[ONE, "x"], [q(r), ""]])})`;
/** (x + p)(x + r) = x² + (p + r)x + p r */
export const expandFactors = (p: number, r: number) => ({ b: p + r, c: p * r });
export const isFactoring = (b: number, c: number, p: number, r: number) => p * r === c && p + r === b;
/** The pair (p, r) with p r = c and p + r = b, smaller first, or null if there is no whole-number pair. */
export function findFactors(b: number, c: number): [number, number] | null {
    for (let p = -200; p <= 200; p++) {
        const r = b - p;
        if (p <= r && p * r === c) return [p, r];
    }
    return null;
}
/** Whole-number roots of x² + bx + c = 0, smaller first (a double root is listed twice). */
export function integerRoots(b: number, c: number): number[] | null {
    const f = findFactors(b, c);
    return f ? [-f[1], -f[0]] : null;
}
/** Do these two numbers solve x² + bx + c = 0 as the two roots? */
export function checkRoots(b: number, c: number, r1: Q, r2: Q): boolean {
    const real = integerRoots(b, c);
    if (!real) return false;
    const sorted = [r1, r2].sort((u, v) => cmp(u, v));
    const zero = (r: Q) => isZero(add(add(mul(r, r), mul(q(b), r)), q(c)));
    return zero(sorted[0]) && zero(sorted[1]) && eq(sorted[0], q(real[0])) && eq(sorted[1], q(real[1]));
}

export type Parab = { a: Q; h: Q; k: Q };
export const parabY = (p: Parab, x: Q) => add(mul(p.a, mul(sub(x, p.h), sub(x, p.h))), p.k);
export function fmtParab(p: Parab): string {
    const a = p.a;
    const aText = a.n === 1 && a.d === 1 ? "" : a.n === -1 && a.d === 1 ? "-" : isInt(a) ? String(a.n) : `(${fmtQ(a)})`;
    const sq = isZero(p.h) ? "x²" : `(${fmtTerms([[ONE, "x"], [neg(p.h), ""]])})²`;
    const k = isZero(p.k) ? "" : p.k.n < 0 ? ` - ${fmtQ(abs(p.k))}` : ` + ${fmtQ(p.k)}`;
    return `y = ${aText}${sq}${k}`;
}
/** The exact x-axis crossings when they are fractions; null when there are none or they are not fractions. */
export function parabRoots(p: Parab): Q[] | null {
    const t = div(neg(p.k), p.a); // (x - h)² = t
    if (t.n < 0) return null;
    const root = (v: number) => {
        const r = Math.round(Math.sqrt(v));
        return r * r === v ? r : null;
    };
    const rn = root(t.n);
    const rd = root(t.d);
    if (rn === null || rd === null) return null;
    const s = q(rn, rd);
    const out = [sub(p.h, s), add(p.h, s)];
    return isZero(s) ? [out[0]] : out;
}
/** x-axis crossings as plain numbers, for drawing only. */
export function parabRootsApprox(p: Parab): number[] {
    const t = -toNum(p.k) / toNum(p.a);
    if (t < 0) return [];
    const s = Math.sqrt(t);
    return s === 0 ? [toNum(p.h)] : [toNum(p.h) - s, toNum(p.h) + s];
}
export type ParabTarget = { vertex?: [number, number]; up?: boolean; points?: Array<[number, number]>; roots?: number[] };
export function parabMeets(t: ParabTarget, p: Parab): boolean {
    if (isZero(p.a)) return false;
    if (t.vertex && !(eq(p.h, q(t.vertex[0])) && eq(p.k, q(t.vertex[1])))) return false;
    if (t.up !== undefined && (p.a.n > 0) !== t.up) return false;
    if (t.points && !t.points.every(([x, y]) => eq(parabY(p, q(x)), q(y)))) return false;
    if (t.roots && !t.roots.every((r) => isZero(parabY(p, q(r))))) return false;
    return true;
}
