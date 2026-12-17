// Checks Algebra Quest: the engine against plain arithmetic (substitution, brute force, JS numbers), every hand-made
// level (solvable, not solved at the start), the endless-practice makers over many seeds, and the wrong moves.
// Run with: npm run test:algebra
import {
    applyIneq, applyOp, checkRoots, combine, evalPoly, expandBracket, expandFactors, findFactors, fmtBracket, fmtEq, fmtEq2, fmtFactors, fmtIneq, fmtLine, fmtLin, fmtOp, fmtParab, fmtPoly, fmtQuad, fmtSubstituted, fmtTiles,
    flipCmp, gradientOf, graphHas, graphMatches, graphOf, holds, holds2, ineqSteps, integerRoots, intersect, isFactoring, isParallel, isSolvedEq, isSolvedIneq, lineThrough, lineY, mkEq, mkEq2, mkIneq, mkLine, onLine, oneSidedTilt,
    op, parabMeets, parabRoots, parabRootsApprox, parabY, parseQ, planElim, poly, polyFromTiles, pt, q, remaining, rng, satisfies, solutionSteps, solveEq, solveSimul, type Cmp, type Eq, type Ineq, type Op, type Q,
} from "./engine";
import { add, eq as qeq, fmtQ, isInt, mul, sub, toNum } from "./rational";
import {
    A_LIST, H_RANGE, HAND_LEVELS, K_RANGE, PARAB_START, WORLDS, checkExpand, checkGradient, checkSubstitute, crossAnswer, crossSolved, elimSolved, factorSolved, generate, genBalance, genCollect, genCross, genElim, genExpand, genFactor, genGradient,
    genIneq, genParabola, genParallel, genSubstitute, genThrough, parallelSolved, starsByOps, starsByTries, throughSolved, tiles, type Kind, type Level,
} from "./levels";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const is = (where: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(where, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const yes = (where: string, cond: boolean, msg = "expected true") => {
    if (!cond) fail(where, msg);
};
const counts: Record<string, number> = {};
const tick = (k: string, n = 1) => (counts[k] = (counts[k] ?? 0) + n);

// sample values of x: whole numbers, halves and thirds, positive and negative
const SAMPLES: Q[] = [];
for (let n = -24; n <= 24; n++) SAMPLES.push(q(n, 2), q(n, 3));
const approx = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// ---------- fractions and text ----------
{
    is("fraction add", add(q(1, 2), q(1, 3)), q(5, 6));
    is("fraction normalises", q(6, -4), { n: -3, d: 2 });
    is("fraction mul/sub", [mul(q(2, 3), q(3, 4)), sub(q(1, 4), q(1, 2))], [q(1, 2), q(-1, 4)]);
    is("negative zero", q(0, -5), { n: 0, d: 1 });
    is("parse", ["3", "-4", "3/2", "-1.5", "\u22122", " 7 ", "0.25"].map((s) => fmtQ(parseQ(s)!)), ["3", "-4", "3/2", "-3/2", "-2", "7", "1/4"]);
    is("parse rejects junk", ["", "x", "1/0", "3/", "1.2.3", "--2"].map((s) => parseQ(s)), [null, null, null, null, null, null]);
    const fe: Array<[Eq, string]> = [
        [mkEq([3, 2], [0, 11]), "3x + 2 = 11"],
        [mkEq([3, -2], [0, 11]), "3x - 2 = 11"],
        [mkEq([1, -4], [0, 3]), "x - 4 = 3"],
        [mkEq([-1, 5], [0, 2]), "-x + 5 = 2"],
        [mkEq([5, 2], [2, 14]), "5x + 2 = 2x + 14"],
        [mkEq([1, 0], [0, -5]), "x = -5"],
        [mkEq([0, 0], [0, 0]), "0 = 0"],
        [mkEq([-2, -3], [0, -1]), "-2x - 3 = -1"],
    ];
    for (const [e, want] of fe) is(`format ${want}`, fmtEq(e), want);
    is("format fractions", [fmtLin({ a: q(1, 2), b: q(0) }), fmtLin({ a: q(3, 2), b: q(1, 2) }), fmtLin({ a: q(-1, 3), b: q(-2, 3) })], ["x/2", "3x/2 + 1/2", "-x/3 - 2/3"]);
    is("no '+ -' ever", fmtLin({ a: q(2), b: q(-3) }).includes("+ -"), false);
    is("format ops", [fmtOp(op("add", 3)), fmtOp(op("sub", 3)), fmtOp(op("mul", 2)), fmtOp(op("div", -2)), fmtOp(op("subx", 1)), fmtOp(op("addx", 3))], ["+ 3", "- 3", "× 2", "÷ -2", "- x", "+ 3x"]);
    is("format poly", [fmtPoly(poly(-1, 0, 2)), fmtPoly(poly(3, -1, -1)), fmtPoly(poly(0, 0, 0)), fmtPoly(poly(0, 5, 0))], ["2x² - 1", "-x² - x + 3", "0", "5x"]);
    is("format line", [fmtLine(mkLine(-1, 3)), fmtLine(mkLine(2, 0)), fmtLine(mkLine(0, 3)), fmtLine(mkLine(1, -2, 2))], ["y = -x + 3", "y = 2x", "y = 3", "y = x/2 - 2"]);
    is("format simultaneous", [fmtEq2(mkEq2(2, 1, 11)), fmtEq2(mkEq2(3, -1, 9)), fmtEq2(mkEq2(-1, -2, -3))], ["2x + y = 11", "3x - y = 9", "-x - 2y = -3"]);
    is("format quadratics", [fmtQuad(-7, 12), fmtQuad(0, -4), fmtQuad(5, 6), fmtFactors(3, -4)], ["x² - 7x + 12", "x² - 4", "x² + 5x + 6", "(x + 3)(x - 4)"]);
    is("format parabola", [fmtParab({ a: q(1), h: q(2), k: q(-3) }), fmtParab({ a: q(-1), h: q(0), k: q(4) }), fmtParab({ a: q(1, 2), h: q(-1), k: q(0) }), fmtParab({ a: q(2), h: q(1), k: q(5) })], ["y = (x - 2)² - 3", "y = -x² + 4", "y = (1/2)(x + 1)²", "y = 2(x - 1)² + 5"]);
    is("format inequality", [fmtIneq(mkIneq([-2, 3], ">", [0, 11])), fmtIneq(mkIneq([1, 0], "<=", [0, -2])), fmtIneq(mkIneq([2, -1], ">=", [0, 7]))], ["-2x + 3 > 11", "x ≤ -2", "2x - 1 ≥ 7"]);
    is("format tiles + bracket + substitution", [fmtTiles(tiles("x2 -x 1 -1")), fmtBracket(2, 3, -4), fmtSubstituted(poly(1, -2, 3), q(-2))], ["x² - x + 1 - 1", "2(3x - 4)", "3(-2)² - 2(-2) + 1"]);
    tick("format cases", fe.length + 9);
}

// ---------- operations keep the answers (checked by substitution) ----------
{
    const r = rng(1);
    let checked = 0;
    const kinds = ["add", "sub", "mul", "div", "addx", "subx"] as const;
    for (let i = 0; i < 400; i++) {
        const e = mkEq([r.int(-6, 6), r.int(-9, 9)], [r.int(-6, 6), r.int(-9, 9)]);
        const o = op(r.pick(kinds), r.int(-9, 9));
        const res = applyOp(e, o);
        const refused = (o.kind === "mul" || o.kind === "div") ? o.n.n === 0 || o.n.n === o.n.d : o.n.n === 0;
        if (!res.ok) {
            yes(`refusal is right ${fmtOp(o)}`, refused, "refused something fine");
            continue;
        }
        yes(`accepted ${fmtOp(o)}`, !refused, "accepted something silly");
        for (const x of SAMPLES) {
            if (holds(e, x) !== holds(res.eq, x)) {
                fail("operation changes the solution set", `${fmtEq(e)} then ${fmtOp(o)} gives ${fmtEq(res.eq)}, differs at x = ${fmtQ(x)}`);
                break;
            }
        }
        checked++;
    }
    tick("operations checked", checked);
    // the exact example from the brief
    const e = mkEq([3, 2], [0, 11]);
    const a = applyOp(e, op("sub", 2));
    is("3x + 2 = 11, minus 2 on both sides", a.ok && fmtEq(a.eq), "3x = 9");
    const b = a.ok ? applyOp(a.eq, op("div", 3)) : null;
    is("then divide by 3", b && b.ok && fmtEq(b.eq), "x = 3");
    is("x alone is detected", [isSolvedEq(mkEq([1, 0], [0, 3])), isSolvedEq(mkEq([0, 3], [1, 0])), isSolvedEq(mkEq([3, 0], [0, 9])), isSolvedEq(mkEq([1, 1], [0, 4])), isSolvedEq(mkEq([1, 0], [1, 3]))], [true, true, false, false, false]);
}

// ---------- wrong moves: one-sided operations, zero ----------
{
    const e = mkEq([3, 2], [0, 11]); // x = 3
    let bad = 0;
    for (const o of [op("add", 2), op("sub", 5), op("mul", 2), op("div", 3), op("addx", 1), op("subx", 2), op("mul", -1)]) {
        for (const side of ["l", "r"] as const) {
            const t = oneSidedTilt(e, o, side);
            // independent: apply to one side by hand and weigh the sides at x = 3
            // independent: at x = 3 both sides weigh 11; change one weight with plain numbers
            const n = toNum(o.n);
            const change = o.kind === "add" ? (v: number) => v + n : o.kind === "sub" ? (v: number) => v - n : o.kind === "mul" ? (v: number) => v * n : o.kind === "div" ? (v: number) => v / n : o.kind === "addx" ? (v: number) => v + n * 3 : (v: number) => v - n * 3;
            const L = side === "l" ? change(11) : 11;
            const R = side === "r" ? change(11) : 11;
            const want = Math.sign(L - R);
            if (t !== want) fail("one-sided tilt", `${fmtOp(o)} on ${side}: got ${t}, want ${want}`);
            if (t === 0) bad++;
        }
    }
    is("every one-sided change tips the scale", bad, 0);
    is("adding to the left only tips left", oneSidedTilt(e, op("add", 2), "l"), 1);
    is("adding to the right only tips right", oneSidedTilt(e, op("add", 2), "r"), -1);
    is("dividing by zero is refused", applyOp(e, op("div", 0)), { ok: false, reason: "zero" });
    is("multiplying by zero is refused", applyOp(e, op("mul", 0)), { ok: false, reason: "zero" });
    is("times 1 changes nothing", applyOp(e, op("mul", 1)), { ok: false, reason: "nothing" });
    // a one-sided change really breaks the equation: x = 3 no longer fits
    const broken: Eq = { l: { a: e.l.a, b: add(e.l.b, q(2)) }, r: e.r };
    is("a one-sided change breaks the answer", holds(broken, q(3)), false);
    tick("wrong moves rejected", 14 + 5);
}

// ---------- the solver against brute force ----------
{
    const r = rng(7);
    let n = 0;
    for (let i = 0; i < 300; i++) {
        const e = mkEq([r.int(-5, 5), r.int(-9, 9)], [r.int(-5, 5), r.int(-9, 9)]);
        const s = solveEq(e);
        const hits = SAMPLES.filter((x) => holds(e, x));
        if (typeof s === "string") {
            is(`degenerate ${fmtEq(e)}`, hits.length > 0, s === "all");
        } else {
            yes(`solution holds ${fmtEq(e)}`, holds(e, s));
            const other = hits.filter((x) => !qeq(x, s));
            is(`unique ${fmtEq(e)}`, other.length, 0);
            if (s.d <= 3 && Math.abs(toNum(s)) <= 12) yes(`brute force finds ${fmtEq(e)}`, hits.some((x) => qeq(x, s)));
            // solutionSteps, replayed with applyOp, ends with x alone and the same answer
            const steps = solutionSteps(e);
            let cur = e;
            for (const o of steps) {
                const res = applyOp(cur, o);
                if (!res.ok) {
                    fail("steps are legal", fmtEq(e));
                    break;
                }
                cur = res.eq;
            }
            yes(`steps finish ${fmtEq(e)}`, isSolvedEq(cur), `ended at ${fmtEq(cur)}`);
            if (isSolvedEq(cur)) yes(`steps reach the answer ${fmtEq(e)}`, qeq(cur.l.a.n === 1 && cur.l.a.d === 1 ? cur.r.b : cur.l.b, s));
            n++;
        }
    }
    tick("equations solved and verified by substitution", n);
}

// ---------- balance generators ----------
{
    let n = 0;
    for (let tier = 0; tier < 6; tier++)
        for (let seed = 0; seed < 300; seed++) {
            const l = genBalance(seed, tier) as Kind<"balance">;
            const w = `balance tier ${tier} seed ${seed} (${fmtEq(l.eq)})`;
            const s = solveEq(l.eq);
            if (typeof s === "string") {
                fail(w, "no single answer");
                continue;
            }
            yes(`${w} holds`, holds(l.eq, s));
            yes(`${w} not solved at start`, !isSolvedEq(l.eq));
            yes(`${w} par matches`, l.par === solutionSteps(l.eq).length && l.par >= 1 && l.par <= 4);
            if (tier <= 3) yes(`${w} whole positive answer`, isInt(s) && s.n >= 1 && s.n <= 12, `x = ${fmtQ(s)}`);
            if (tier === 4) yes(`${w} negative whole answer`, isInt(s) && s.n <= -1 && s.n >= -9, `x = ${fmtQ(s)}`);
            if (tier === 5) yes(`${w} fraction answer`, !isInt(s) && s.d <= 5, `x = ${fmtQ(s)}`);
            if (tier === 3) yes(`${w} has x on both sides`, l.eq.l.a.n !== 0 && l.eq.r.a.n !== 0 && l.eq.l.a.n > l.eq.r.a.n);
            if (tier === 0) yes(`${w} one step`, l.par === 1);
            const coefs = [l.eq.l.a, l.eq.l.b, l.eq.r.a, l.eq.r.b].map((v) => Math.abs(v.n));
            yes(`${w} small numbers`, Math.max(...coefs) <= 72);
            n++;
        }
    tick("balance puzzles", n);
}

// ---------- expressions ----------
{
    const r = rng(3);
    let n = 0;
    for (let i = 0; i < 300; i++) {
        const spec = Array.from({ length: r.int(2, 9) }, () => r.pick(["x2", "-x2", "x", "-x", "1", "-1"])).join(" ");
        const t = tiles(spec);
        const p = polyFromTiles(t);
        for (const x of SAMPLES.slice(0, 20)) {
            // independent: add up the tile values as plain numbers
            const xv = toNum(x);
            const sum = t.reduce((s, k) => s + (k.neg ? -1 : 1) * xv ** k.p, 0);
            if (!approx(sum, toNum(evalPoly(p, x)))) fail("tiles add up", spec);
        }
        n++;
    }
    tick("tile sets collected", n);
    for (const [a, b, c] of [[3, 1, 2], [2, 3, -4], [5, 2, 7], [4, 1, -9]]) {
        const p = expandBracket(a, b, c);
        for (const x of SAMPLES) if (!qeq(evalPoly(p, x), mul(q(a), add(mul(q(b), x), q(c))))) fail("expand", `${a}(${b}x+${c})`);
    }
    // substitution against plain JS numbers
    for (let i = 0; i < 200; i++) {
        const p = poly(r.int(-9, 9), r.int(-9, 9), r.int(-3, 3));
        const x = r.int(-6, 6);
        const want = toNum(p[0]) + toNum(p[1]) * x + toNum(p[2]) * x * x;
        if (!approx(want, toNum(evalPoly(p, q(x))))) fail("substitute", fmtPoly(p));
    }
    is("expanding (x+3)(x-4) by area", expandFactors(3, -4), { b: -1, c: -12 });
}

// ---------- inequalities ----------
{
    const r = rng(11);
    let flips = 0;
    let n = 0;
    const kinds = ["add", "sub", "mul", "div"] as const;
    const noFlip = (i: Ineq, o: Op): Ineq => {
        const res = applyOp({ l: i.l, r: i.r }, o);
        if (!res.ok) throw new Error("x");
        return { l: res.eq.l, r: res.eq.r, op: i.op };
    };
    for (let i = 0; i < 500; i++) {
        const ops: Cmp[] = ["<", "<=", ">", ">="];
        const ineq = mkIneq([r.int(-5, 5), r.int(-9, 9)], r.pick(ops), [r.int(-5, 5), r.int(-9, 9)]);
        const o = op(r.pick(kinds), r.int(-6, 6));
        const res = applyIneq(ineq, o);
        if (!res.ok) continue;
        n++;
        const negative = (o.kind === "mul" || o.kind === "div") && o.n.n < 0;
        is(`flipped flag for ${fmtOp(o)}`, res.flipped, negative);
        is(`sign after ${fmtOp(o)}`, res.ineq.op, negative ? flipCmp(ineq.op) : ineq.op);
        for (const x of SAMPLES) if (satisfies(ineq, x) !== satisfies(res.ineq, x)) {
            fail("inequality changes its solutions", `${fmtIneq(ineq)} ${fmtOp(o)} -> ${fmtIneq(res.ineq)} differs at ${fmtQ(x)}`);
            break;
        }
        if (negative) {
            flips++;
            // forgetting to flip must be WRONG: some sample disagrees
            const lazy = noFlip(ineq, o);
            const differs = SAMPLES.some((x) => satisfies(ineq, x) !== satisfies(lazy, x));
            yes(`keeping the sign is wrong for ${fmtIneq(ineq)} ${fmtOp(o)}`, differs, "no sample showed the mistake");
        }
    }
    tick("inequality steps checked", n);
    tick("sign flips confirmed", flips);
    is("flip table", (["<", "<=", ">", ">="] as Cmp[]).map(flipCmp), [">", ">=", "<", "<="]);
    // number-line pictures
    const cases: Array<[Ineq, { at: number; closed: boolean; right: boolean }]> = [
        [mkIneq([1, 0], ">", [0, 3]), { at: 3, closed: false, right: true }],
        [mkIneq([1, 0], "<=", [0, -2]), { at: -2, closed: true, right: false }],
        [mkIneq([1, 0], ">=", [0, 0]), { at: 0, closed: true, right: true }],
        [mkIneq([1, 0], "<", [0, 5]), { at: 5, closed: false, right: false }],
    ];
    for (const [i, want] of cases) {
        const g = graphOf(i)!;
        is(`picture of ${fmtIneq(i)}`, [fmtQ(g.at), g.closed, g.right], [String(want.at), want.closed, want.right]);
        for (const x of SAMPLES) if (graphHas(g, x) !== satisfies(i, x)) fail("picture disagrees with the inequality", fmtIneq(i));
        yes(`${fmtIneq(i)} accepts its own picture`, graphMatches(i, g));
        // wrong pictures: wrong direction, wrong circle, wrong place
        yes(`${fmtIneq(i)} rejects wrong direction`, !graphMatches(i, { ...g, right: !g.right }));
        yes(`${fmtIneq(i)} rejects wrong circle`, !graphMatches(i, { ...g, closed: !g.closed }));
        yes(`${fmtIneq(i)} rejects wrong place`, !graphMatches(i, { ...g, at: add(g.at, q(1)) }));
        tick("wrong pictures rejected", 3);
    }
    yes("an unsolved inequality has no picture", graphOf(mkIneq([2, 0], ">", [0, 6])) === null);
    // the brief's flipping example: -2x + 3 > 11  ->  x < -4
    let cur = mkIneq([-2, 3], ">", [0, 11]);
    for (const o of [op("sub", 3), op("div", -2)]) {
        const res = applyIneq(cur, o);
        if (res.ok) cur = res.ineq;
    }
    is("-2x + 3 > 11 becomes x < -4", fmtIneq(cur), "x < -4");
    is("and x = -5 fits, x = -4 and -3 do not", [-5, -4, -3].map((v) => satisfies(mkIneq([-2, 3], ">", [0, 11]), q(v))), [true, false, false]);
    yes("isSolvedIneq", isSolvedIneq(cur));
}

// ---------- ineq generators ----------
{
    let n = 0;
    for (let tier = 0; tier < 5; tier++)
        for (let seed = 0; seed < 200; seed++) {
            const l = genIneq(seed, tier) as Kind<"ineq">;
            const w = `ineq tier ${tier} seed ${seed} (${fmtIneq(l.ineq)})`;
            let cur = l.ineq;
            let flippedSomewhere = false;
            for (const o of ineqSteps(l.ineq)) {
                const res = applyIneq(cur, o);
                if (!res.ok) {
                    fail(w, "illegal step");
                    break;
                }
                flippedSomewhere ||= res.flipped;
                cur = res.ineq;
            }
            yes(`${w} ends solved`, isSolvedIneq(cur));
            const g = graphOf(cur);
            yes(`${w} has a picture`, !!g);
            if (g) {
                yes(`${w} whole-number boundary`, isInt(g.at) && Math.abs(g.at.n) <= 60);
                for (const x of SAMPLES) if (graphHas(g, x) !== satisfies(l.ineq, x)) {
                    fail(`${w} picture`, `differs at ${fmtQ(x)}`);
                    break;
                }
            }
            if (tier === 0) yes(`${w} starts solved (draw only)`, isSolvedIneq(l.ineq) && l.par === 0);
            else yes(`${w} not solved at the start`, !isSolvedIneq(l.ineq));
            if (tier === 4) yes(`${w} needs a flip`, flippedSomewhere);
            else yes(`${w} needs no flip`, !flippedSomewhere);
            n++;
        }
    tick("inequality puzzles", n);
}

// ---------- lines ----------
{
    const r = rng(5);
    let n = 0;
    for (let i = 0; i < 300; i++) {
        const a = pt(r.int(-8, 8), r.int(-8, 8));
        const b = pt(r.int(-8, 8), r.int(-8, 8));
        const l = lineThrough(a, b);
        if (qeq(a.x, b.x)) {
            is("a vertical line has no y = mx + c", l, null);
            continue;
        }
        yes("line through both points", !!l && onLine(l, a) && onLine(l, b));
        // independent float check of the gradient
        const g = gradientOf(a, b)!;
        yes("gradient = rise / run", approx(toNum(g), (toNum(b.y) - toNum(a.y)) / (toNum(b.x) - toNum(a.x))));
        n++;
    }
    for (let i = 0; i < 300; i++) {
        const l1 = mkLine(r.int(-6, 6), r.int(-9, 9), 2);
        const l2 = mkLine(r.int(-6, 6), r.int(-9, 9), 2);
        const p = intersect(l1, l2);
        if (typeof p === "string") {
            is("parallel lines never meet", [p, isParallel(l1, l2)], [qeq(l1.c, l2.c) ? "same" : "parallel", true]);
            continue;
        }
        yes(`crossing is on line 1 (${fmtLine(l1)})`, qeq(lineY(l1, p.x), p.y));
        yes(`crossing is on line 2 (${fmtLine(l2)})`, qeq(lineY(l2, p.x), p.y));
        // a point off the crossing is not on both
        const off = { x: add(p.x, q(1)), y: p.y };
        yes("a nearby point is not on both lines", !(onLine(l1, off) && onLine(l2, off)));
        n++;
    }
    tick("lines and crossings", n);
}

// ---------- simultaneous equations ----------
{
    const e1 = mkEq2(2, 1, 11);
    const e2 = mkEq2(3, -1, 9);
    const add12 = combine(e1, e2, q(1), q(1), "add")!;
    is("adding 2x + y = 11 and 3x - y = 9", [fmtEq2(add12), remaining(add12)], ["5x = 20", "x"]);
    const sub12 = combine(e1, e2, q(1), q(1), "sub")!;
    is("subtracting does not cancel anything here", [fmtEq2(sub12), remaining(sub12)], ["-x + 2y = 2", null]);
    is("multiplier zero refused", combine(e1, e2, q(0), q(1), "add"), null);
    const s = solveSimul(e1, e2)!;
    is("solution of the pair", [fmtQ(s.x), fmtQ(s.y)], ["4", "3"]);
    is("parallel equations have no single answer", solveSimul(mkEq2(1, 1, 2), mkEq2(2, 2, 7)), null);
    const lv = HAND_LEVELS.filter((l) => l.kind === "elim") as Array<Kind<"elim">>;
    is("hand elimination levels", lv.length, 3);
    is("wrong final answers are rejected", [elimSolved(lv[0], q(4), q(2)), elimSolved(lv[0], q(3), q(4)), elimSolved(lv[0], null, q(3)), elimSolved(lv[0], q(4), q(3))], [false, false, false, true]);
    tick("wrong simultaneous answers rejected", 3);
    let n = 0;
    for (let type = 0; type < 3; type++)
        for (let seed = 0; seed < 200; seed++) {
            const l = genElim(seed, type) as Kind<"elim">;
            const w = `elim type ${type} seed ${seed} (${fmtEq2(l.e1)}, ${fmtEq2(l.e2)})`;
            const sol = solveSimul(l.e1, l.e2);
            if (!sol) {
                fail(w, "no solution");
                continue;
            }
            yes(`${w} whole answers`, isInt(sol.x) && isInt(sol.y));
            yes(`${w} verified by substitution`, holds2(l.e1, sol.x, sol.y) && holds2(l.e2, sol.x, sol.y) && elimSolved(l, sol.x, sol.y));
            const direct = (["add", "sub"] as const).some((m) => ["x", "y"].includes(String(remaining(combine(l.e1, l.e2, q(1), q(1), m)!))));
            if (type < 2) yes(`${w} cancels directly`, direct);
            else yes(`${w} needs a multiplier`, !direct);
            const plan = planElim(l.e1, l.e2);
            yes(`${w} can be eliminated`, !!plan);
            if (plan) {
                const res = combine(l.e1, l.e2, plan.m1, plan.m2, plan.mode)!;
                const left = remaining(res);
                // the combined equation still holds at the solution
                yes(`${w} combined equation holds`, holds2(res, sol.x, sol.y));
                yes(`${w} one letter left`, left === "x" || left === "y");
            }
            n++;
        }
    for (let tier = 0; tier < 2; tier++)
        for (let seed = 0; seed < 200; seed++) {
            const l = genCross(seed, tier) as Kind<"cross">;
            const p = crossAnswer(l);
            const w = `cross tier ${tier} seed ${seed} (${fmtLine(l.l1)}, ${fmtLine(l.l2)})`;
            if (!p) {
                fail(w, "no crossing");
                continue;
            }
            yes(`${w} whole crossing`, isInt(p.x) && isInt(p.y) && Math.abs(p.x.n) <= 6 && Math.abs(p.y.n) <= 6);
            yes(`${w} on both lines`, onLine(l.l1, p) && onLine(l.l2, p));
            yes(`${w} solved by the answer`, crossSolved(l, p.x.n, p.y.n));
            yes(`${w} not solved by a neighbour`, !crossSolved(l, p.x.n + 1, p.y.n) && !crossSolved(l, p.x.n, p.y.n - 1));
            yes(`${w} not solved at the start (0, 0)`, !crossSolved(l, 0, 0));
            n++;
        }
    tick("simultaneous puzzles", n);
}

// ---------- quadratics ----------
{
    let n = 0;
    for (let b = -15; b <= 15; b++)
        for (let c = -40; c <= 40; c++) {
            const f = findFactors(b, c);
            // brute force: any whole pair in a wide range
            let truth = false;
            for (let p = -60; p <= 60 && !truth; p++) truth = p * (b - p) === c;
            is(`factors of x² + ${b}x + ${c} exist`, f !== null, truth);
            if (f) {
                const e = expandFactors(f[0], f[1]);
                is(`(x + ${f[0]})(x + ${f[1]}) expands back`, e, { b, c });
                is(`roots of x² + ${b}x + ${c}`, integerRoots(b, c), [-f[1], -f[0]]);
                const rts = integerRoots(b, c)!;
                for (const rt of rts) is(`root ${rt} makes it zero`, rt * rt + b * rt + c, 0);
                n++;
            }
        }
    tick("quadratics factored and expanded back", n);
    // wrong factor pairs: same product but wrong sum, same sum but wrong product
    is("x² + 5x + 6 = (x+2)(x+3)", [isFactoring(5, 6, 2, 3), isFactoring(5, 6, 3, 2)], [true, true]);
    is("wrong pairs rejected", [isFactoring(5, 6, 1, 6), isFactoring(5, 6, -2, -3), isFactoring(5, 6, 2, 2), isFactoring(5, 6, 0, 5), isFactoring(1, -6, -3, 2), isFactoring(-7, 12, 3, 4)], [false, false, false, false, false, false]);
    tick("wrong factor pairs rejected", 6);
    is("roots check", [checkRoots(5, 6, q(-2), q(-3)), checkRoots(5, 6, q(-3), q(-2)), checkRoots(5, 6, q(2), q(3)), checkRoots(5, 6, q(-2), q(-2)), checkRoots(-1, -6, q(3), q(-2)), checkRoots(-1, -6, q(3), q(2)), checkRoots(2, 5, q(1), q(1)), checkRoots(2, 1, q(-1), q(-1))], [true, true, false, false, true, false, false, true]);
    // parabolas
    const p1 = { a: q(1), h: q(2), k: q(-3) };
    is("vertex form value", [fmtQ(parabY(p1, q(2))), fmtQ(parabY(p1, q(0))), fmtQ(parabY(p1, q(5)))], ["-3", "1", "6"]);
    let rootsChecked = 0;
    const rr = rng(9);
    for (let i = 0; i < 500; i++) {
        const p = { a: rr.pick(A_LIST), h: q(rr.int(-6, 6)), k: q(rr.int(-9, 9)) };
        const ex = parabRoots(p);
        const ap = parabRootsApprox(p);
        if (ex) {
            for (const x of ex) is(`exact root of ${fmtParab(p)}`, parabY(p, x), q(0));
            is(`root count of ${fmtParab(p)}`, ex.length, ap.length);
            rootsChecked += ex.length;
        }
        for (const x of ap) if (Math.abs(toNum(p.a) * (x - toNum(p.h)) ** 2 + toNum(p.k)) > 1e-9) fail("approx root", fmtParab(p));
        // sign of a decides the opening: far away the curve is above (a>0) or below (a<0) the vertex
        const far = parabY(p, add(p.h, q(7)));
        yes("opens up or down", (p.a.n > 0) === (toNum(far) > toNum(p.k)));
    }
    tick("parabola roots verified", rootsChecked);
    // targets
    is("targets: vertex", [parabMeets({ vertex: [2, -3], up: true }, p1), parabMeets({ vertex: [2, -3], up: false }, p1), parabMeets({ vertex: [2, -2], up: true }, p1), parabMeets({ vertex: [-2, -3], up: true }, p1)], [true, false, false, false]);
    is("targets: roots", [parabMeets({ roots: [-1, 3] }, { a: q(1), h: q(1), k: q(-4) }), parabMeets({ roots: [-1, 3] }, { a: q(-2), h: q(1), k: q(8) }), parabMeets({ roots: [-1, 3] }, { a: q(1), h: q(1), k: q(-3) }), parabMeets({ roots: [-1, 3] }, { a: q(1), h: q(0), k: q(-4) })], [true, true, false, false]);
    tick("wrong parabolas rejected", 6);
}

// ---------- every level ----------
function checkLevel(l: Level, hand: boolean) {
    const w = `${l.id} (${l.title})`;
    yes(`${w} has text`, l.story.length > 10 && l.hint.length > 5 && l.title.length > 2);
    yes(`${w} world index`, l.world >= 0 && l.world < WORLDS.length);
    switch (l.kind) {
        case "balance": {
            const s = solveEq(l.eq);
            yes(`${w} solvable`, typeof s !== "string" && holds(l.eq, s));
            yes(`${w} not solved at the start`, !isSolvedEq(l.eq));
            let cur = l.eq;
            for (const o of solutionSteps(l.eq)) cur = (applyOp(cur, o) as { eq: Eq }).eq;
            yes(`${w} solved by its steps`, isSolvedEq(cur));
            yes(`${w} par`, l.par >= 1);
            break;
        }
        case "collect": {
            yes(`${w} three distinct options`, l.options.length === 3 && new Set(l.options).size === 3);
            yes(`${w} answer is valid and right`, l.answer >= 0 && l.answer < 3 && l.options[l.answer] === fmtPoly(polyFromTiles(l.tiles)));
            yes(`${w} nothing is sorted at the start`, l.tiles.length >= 3);
            yes(`${w} has like terms to combine`, new Set(l.tiles.map((t) => t.p)).size >= 2);
            break;
        }
        case "expand": {
            const p = expandBracket(l.a, l.b, l.c);
            yes(`${w} solved by the right numbers`, checkExpand(l, p[1], p[0]));
            yes(`${w} not solved by nothing`, !checkExpand(l, null, null));
            const wrong: Array<[number, number]> = [[l.a * l.b, l.c], [l.a * l.b, l.a + l.c], [l.a + l.b, l.a * l.c], [l.a * l.c, l.a * l.b], [l.a * l.b, -l.a * l.c]];
            for (const [x, c] of wrong) if (!(x === p[1].n && c === p[0].n)) yes(`${w} rejects ${x}x ${c}`, !checkExpand(l, q(x), q(c)));
            break;
        }
        case "substitute": {
            const v = evalPoly(l.poly, l.x);
            yes(`${w} solved by the value`, checkSubstitute(l, v));
            yes(`${w} not solved by nothing`, !checkSubstitute(l, null));
            yes(`${w} rejects off-by-one`, !checkSubstitute(l, add(v, q(1))) && !checkSubstitute(l, sub(v, q(1))));
            if (l.poly[2].n !== 0) {
                const noSquare = add(add(l.poly[0], mul(l.poly[1], l.x)), mul(l.poly[2], l.x)); // forgot to square
                if (!qeq(noSquare, v)) yes(`${w} rejects forgetting the square`, !checkSubstitute(l, noSquare));
            }
            break;
        }
        case "ineq": {
            let cur = l.ineq;
            for (const o of ineqSteps(l.ineq)) {
                const res = applyIneq(cur, o);
                if (res.ok) cur = res.ineq;
            }
            const g = graphOf(cur);
            yes(`${w} solvable and drawable`, !!g && graphMatches(cur, g));
            yes(`${w} drawing from the start is wrong`, !hand || l.par === 0 || graphOf(l.ineq) === null);
            yes(`${w} sample points agree`, !!g && SAMPLES.every((x) => graphHas(g, x) === satisfies(l.ineq, x)));
            break;
        }
        case "through": {
            yes(`${w} solution passes both stars`, throughSolved(l, l.solution));
            yes(`${w} not solved by the starting line y = 0`, !throughSolved(l, mkLine(0, 0)));
            const [[x1, y1], [x2, y2]] = l.stars;
            yes(`${w} stars are different columns`, x1 !== x2);
            const one = mkLine(0, y1);
            yes(`${w} one star is not enough`, !throughSolved(l, one) || y1 === y2);
            yes(`${w} wrong gradient rejected`, !throughSolved(l, { m: add(l.solution.m, q(1)), c: l.solution.c }));
            yes(`${w} wrong intercept rejected`, !throughSolved(l, { m: l.solution.m, c: add(l.solution.c, q(1)) }));
            yes(`${w} stars in the picture`, [x1, y1, x2, y2].every((v) => Math.abs(v) <= 9));
            yes(`${w} solution reachable with handles`, isInt(l.solution.c) && Math.abs(l.solution.c.n) <= 10 && isInt(mul(l.solution.m, q(2))) && Math.abs(toNum(l.solution.m)) <= 6);
            break;
        }
        case "parallel": {
            yes(`${w} solution works`, parallelSolved(l, l.solution));
            yes(`${w} the reference line misses the star`, !onLine(l.ref, pt(...l.star)));
            yes(`${w} same line as the reference is wrong`, !parallelSolved(l, l.ref));
            yes(`${w} right slope, wrong height`, !parallelSolved(l, { m: l.ref.m, c: add(l.solution.c, q(1)) }));
            const m2 = add(l.ref.m, q(1, 2));
            const through = lineThrough(pt(...l.star), { x: add(q(l.star[0]), q(1)), y: add(q(l.star[1]), m2) })!;
            yes(`${w} through the star with a wrong slope is rejected`, onLine(through, pt(...l.star)) && !parallelSolved(l, through));
            yes(`${w} solution fits sliders`, isInt(l.solution.c) && Math.abs(l.solution.c.n) <= 10 && Math.abs(toNum(l.solution.m)) <= 6);
            break;
        }
        case "gradient": {
            const g = gradientOf(pt(...l.a), pt(...l.b))!;
            yes(`${w} answer accepted`, checkGradient(l, g));
            yes(`${w} not solved by nothing`, !checkGradient(l, null));
            yes(`${w} run/rise swapped is rejected`, g.n === 0 || qeq(g, q(1)) || qeq(g, q(-1)) || !checkGradient(l, q(g.d, g.n)));
            yes(`${w} negated is rejected`, !checkGradient(l, q(-g.n, g.d)));
            yes(`${w} points on the grid`, [...l.a, ...l.b].every((v) => Math.abs(v) <= 9) && l.a[0] < l.b[0] && g.n !== 0);
            break;
        }
        case "cross": {
            const p = crossAnswer(l);
            yes(`${w} lines cross`, !!p);
            if (p) yes(`${w} crossing is whole and on the grid`, isInt(p.x) && isInt(p.y) && crossSolved(l, p.x.n, p.y.n) && Math.abs(p.x.n) <= 9 && Math.abs(p.y.n) <= 9);
            yes(`${w} not solved at the start`, !crossSolved(l, 0, 0));
            break;
        }
        case "elim": {
            const s = solveSimul(l.e1, l.e2);
            yes(`${w} solvable`, !!s && elimSolved(l, s.x, s.y));
            yes(`${w} plan exists`, !!planElim(l.e1, l.e2));
            yes(`${w} not solved by nothing`, !elimSolved(l, null, null));
            if (s) yes(`${w} one right number is not enough`, !elimSolved(l, s.x, add(s.y, q(1))));
            break;
        }
        case "factor": {
            const f = findFactors(l.b, l.c);
            yes(`${w} has a pair`, !!f && factorSolved(l, f[0], f[1]) && factorSolved(l, f[1], f[0]));
            yes(`${w} not solved at the start (0, 0)`, !factorSolved(l, 0, 0));
            yes(`${w} wrong sum rejected`, !factorSolved(l, f![0] + 1, f![1]));
            yes(`${w} wrong sign rejected`, l.b === 0 || !factorSolved(l, -f![0], -f![1]));
            break;
        }
        case "parabola": {
            yes(`${w} solution meets the target`, parabMeets(l.target, l.solution));
            yes(`${w} not solved at the start`, !parabMeets(l.target, PARAB_START));
            yes(`${w} solution is on the sliders`, A_LIST.some((a) => qeq(a, l.solution.a)) && isInt(l.solution.h) && l.solution.h.n >= H_RANGE[0] && l.solution.h.n <= H_RANGE[1] && isInt(l.solution.k) && l.solution.k.n >= K_RANGE[0] && l.solution.k.n <= K_RANGE[1]);
            const bump = { ...l.solution, k: add(l.solution.k, q(1)) };
            yes(`${w} a slightly wrong curve is rejected`, !parabMeets(l.target, bump));
            break;
        }
    }
}

{
    const ids = HAND_LEVELS.map((l) => l.id);
    is("level ids are unique", new Set(ids).size, ids.length);
    yes("about 35 hand-made levels", HAND_LEVELS.length >= 35, `only ${HAND_LEVELS.length}`);
    const perWorld = WORLDS.map((_, w) => HAND_LEVELS.filter((l) => l.world === w).length);
    yes("every world has at least 4 levels", perWorld.every((c) => c >= 4), perWorld.join(","));
    for (const l of HAND_LEVELS) checkLevel(l, true);
    tick("hand-made levels", HAND_LEVELS.length);

    const seen = new Set<string>();
    let made = 0;
    for (let world = 0; world < WORLDS.length; world++)
        for (let n = 0; n < 60; n++) {
            const l = generate(world, n);
            yes(`generated id ${l.id}`, !seen.has(l.id) && l.world === world);
            seen.add(l.id);
            checkLevel(l, false);
            made++;
        }
    // every maker, directly, over many seeds
    for (let seed = 0; seed < 150; seed++) {
        for (const t of [0, 1]) {
            checkLevel(genCollect(seed, t), false);
            checkLevel(genParallel(seed, t), false);
            checkLevel(genGradient(seed, t), false);
            checkLevel(genThrough(seed, t), false);
            checkLevel(genCross(seed, t), false);
            made += 5;
        }
        for (const t of [0, 1, 2]) {
            checkLevel(genExpand(seed, t), false);
            checkLevel(genSubstitute(seed, t), false);
            checkLevel(genParabola(seed, t), false);
            made += 3;
        }
        for (const t of [0, 1, 2, 3]) {
            checkLevel(genFactor(seed, t), false);
            made++;
        }
    }
    tick("generated levels checked", made);
    // the same seed always gives the same puzzle
    is("seeded puzzles repeat", JSON.stringify(generate(0, 5)) === JSON.stringify(generate(0, 5)) && JSON.stringify(generate(3, 7)) === JSON.stringify(generate(3, 7)), true);
    yes("different seeds give different puzzles", new Set(Array.from({ length: 30 }, (_, n) => JSON.stringify(generate(0, n)))).size >= 25);
    // stars
    is("stars by tries", [0, 1, 2, 3, 9].map(starsByTries), [3, 2, 2, 1, 1]);
    is("stars by steps", [starsByOps(2, 2), starsByOps(1, 2), starsByOps(3, 2), starsByOps(4, 2), starsByOps(5, 2)], [3, 3, 2, 2, 1]);
    // practice stays solvable with a different kind of first move: parabolas A_LIST has the opening choices
    is("slider openings", [A_LIST.filter((a) => a.n < 0).length, A_LIST.filter((a) => a.n > 0).length], [4, 4]);
}

const total = Object.entries(counts)
    .map(([k, v]) => `${v} ${k}`)
    .join(", ");
console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${total}; ${HAND_LEVELS.length} hand-made levels in ${WORLDS.length} worlds are solvable and not solved at the start`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
