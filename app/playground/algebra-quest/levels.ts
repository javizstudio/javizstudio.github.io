// Levels, worlds and the seeded puzzle makers for endless practice.
import { evalPoly, expandBracket, gradientOf, holds2, ineqSteps, intersect, isFactoring, isParallel, makeOptions, mkEq, mkEq2, mkIneq, mkLine, onLine, parabMeets, poly, polyFromTiles, pt, q, rng, solutionSteps, type Cmp, type Eq, type Eq2, type Ineq, type Line, type Parab, type ParabTarget, type Poly, type Rng, type Tile } from "./engine";
import { eq, isInt, mul, type Q } from "./rational";

export type Pair = [number, number];
type Base = { id: string; world: number; title: string; story: string; hint: string };
export type Level = Base &
    (
        | { kind: "balance"; eq: Eq; par: number }
        | { kind: "collect"; tiles: Tile[]; options: string[]; answer: number }
        | { kind: "expand"; a: number; b: number; c: number }
        | { kind: "substitute"; poly: Poly; x: Q }
        | { kind: "ineq"; ineq: Ineq; par: number }
        | { kind: "through"; stars: [Pair, Pair]; solution: Line }
        | { kind: "parallel"; ref: Line; star: Pair; solution: Line }
        | { kind: "gradient"; a: Pair; b: Pair }
        | { kind: "cross"; l1: Line; l2: Line }
        | { kind: "elim"; e1: Eq2; e2: Eq2 }
        | { kind: "factor"; b: number; c: number; roots: boolean }
        | { kind: "parabola"; target: ParabTarget; solution: Parab }
    );

export const WORLDS = [
    { icon: "⚖️", title: "Balance Beach", blurb: "Keep the scale level and find the mystery box.", idea: "An equation is a balance. Do the same thing to both sides and it stays level." },
    { icon: "🧩", title: "Expression Woods", blurb: "Group tiles, open brackets and plug in numbers.", idea: "Like terms can be grouped. A number outside a bracket multiplies every part inside." },
    { icon: "📏", title: "Inequality Hills", blurb: "Open circles, closed circles and a sign that sometimes flips.", idea: "Solve it like an equation, but flip the sign when you multiply or divide by a negative." },
    { icon: "📈", title: "Line Lagoon", blurb: "Slope, start height and lines through stars.", idea: "In y = mx + c, m is how steep the line is and c is where it crosses the y-axis." },
    { icon: "✖️", title: "Crossing Canyon", blurb: "Two lines, two scales, one answer.", idea: "Two equations can share one pair of numbers. Add or subtract them to get rid of one letter." },
    { icon: "🎢", title: "Parabola Peak", blurb: "Area tiles, factoring and curves.", idea: "x² + bx + c factors into (x + p)(x + q) where p × q = c and p + q = b. The roots are -p and -q." },
] as const;

// ---------- grading ----------
export const starsByTries = (wrong: number) => (wrong === 0 ? 3 : wrong <= 2 ? 2 : 1);
export const starsByOps = (ops: number, par: number) => (ops <= par ? 3 : ops <= par + 2 ? 2 : 1);

// ---------- helpers for hand-made levels ----------
const TOK: Record<string, Tile> = {};
for (const [t, p] of [["x2", 2], ["x", 1], ["1", 0]] as const) {
    TOK[t] = { p, neg: false };
    TOK["-" + t] = { p, neg: true };
}
export const tiles = (spec: string): Tile[] => spec.split(/\s+/).map((t) => TOK[t]);

const bal = (id: string, title: string, story: string, hint: string, l: Pair, r: Pair): Level => {
    const eq = mkEq(l, r);
    return { id, world: 0, title, story, hint, kind: "balance", eq, par: solutionSteps(eq).length };
};
const collect = (id: string, title: string, story: string, hint: string, spec: string, seed: number): Level => {
    const t = tiles(spec);
    return { id, world: 1, title, story, hint, kind: "collect", tiles: t, ...makeOptions(polyFromTiles(t), rng(seed)) };
};
const ineq = (id: string, title: string, story: string, hint: string, l: Pair, op: Cmp, r: Pair): Level => {
    const i = mkIneq(l, op, r);
    return { id, world: 2, title, story, hint, kind: "ineq", ineq: i, par: ineqSteps(i).length };
};

export const HAND_LEVELS: Level[] = [
    // 0: Balance Beach
    bal("w1-1", "Add a weight", "A mystery box x sits on the left. Four weights are next to it. Find x.", "Take 4 away from both sides.", [1, 4], [0, 9]),
    bal("w1-2", "Take one away", "Now something is missing on the left. Put it back on both sides.", "x - 5 means 5 are missing. Add 5 to both sides.", [1, -5], [0, 3]),
    bal("w1-3", "Three boxes", "Three mystery boxes weigh the same as 12 units.", "Divide both sides by 3.", [3, 0], [0, 12]),
    bal("w1-4", "Two steps", "3x + 2 = 11. Undo the plus first, then the times.", "Subtract 2 from both sides, then divide by 3.", [3, 2], [0, 11]),
    bal("w1-5", "Two steps, other way", "4x - 3 = 9. The minus 3 is a balloon pulling up.", "Add 3 to both sides, then divide by 4.", [4, -3], [0, 9]),
    bal("w1-6", "Boxes on both sides", "Both pans hold boxes. Take the same number of boxes off each side.", "Remove 2 x from both sides first.", [5, 2], [2, 14]),
    bal("w1-7", "Boxes on both sides, again", "More boxes on the right this time.", "Remove 3 x from both sides. Then subtract 1.", [3, 7], [5, 1]),
    bal("w1-8", "Balloons!", "A balloon pulls its pan up. The answer is a negative number.", "Subtract 7 from both sides.", [1, 7], [0, 2]),
    bal("w1-9", "Balloons and boxes", "2x + 5 = -1. A balloon is on the right.", "Subtract 5 from both sides, then divide by 2.", [2, 5], [0, -1]),
    bal("w1-10", "A fraction answer", "4x + 1 = 7. Not every answer is a whole number.", "Subtract 1, then divide by 4. The answer is a fraction.", [4, 1], [0, 7]),
    // 1: Expression Woods
    collect("w2-1", "Sort the tiles", "Drag each tile into the box for its own kind. Red tiles are negative.", "x tiles go with x tiles. Unit tiles go with unit tiles.", "x 1 x 1 1 -x", 11),
    collect("w2-2", "Squares too", "A new tile: x². It is a different kind from x.", "Three boxes: x², x and 1.", "x2 x -1 x2 -x2 1 x 1 x", 12),
    { id: "w2-3", world: 1, title: "Open the bracket", story: "3(x + 2) is a rectangle 3 tall. Work out the area of each part.", hint: "3 × x and 3 × 2.", kind: "expand", a: 3, b: 1, c: 2 },
    { id: "w2-4", world: 1, title: "Bracket with a minus", story: "2(3x - 4). The red part is negative.", hint: "2 × 3x = 6x, and 2 × -4 = -8.", kind: "expand", a: 2, b: 3, c: -4 },
    { id: "w2-5", world: 1, title: "Put a number in", story: "Replace x with 4 and work it out.", hint: "3 × 4 is 12. Then add 5.", kind: "substitute", poly: poly(5, 3, 0), x: q(4) },
    { id: "w2-6", world: 1, title: "Negative number in", story: "x is -2 this time. Square it first.", hint: "(-2)² = 4. Do the square before the times.", kind: "substitute", poly: poly(1, -2, 3), x: q(-2) },
    // 2: Inequality Hills
    ineq("w3-1", "Draw it: greater than", "Draw x > 3. The circle is open because 3 itself is not included.", "Drag the circle to 3. Open circle. Arrow to the right.", [1, 0], ">", [0, 3]),
    ineq("w3-2", "Draw it: at most", "Draw x ≤ -2. The circle is closed because -2 is included.", "Closed circle at -2. Arrow to the left.", [1, 0], "<=", [0, -2]),
    ineq("w3-3", "Solve and draw", "Solve x + 4 < 9, then draw the answer.", "Subtract 4 from both sides.", [1, 4], "<", [0, 9]),
    ineq("w3-4", "Two steps", "Solve 2x - 1 ≥ 7. Positive numbers keep the sign.", "Add 1, then divide by 2.", [2, -1], ">=", [0, 7]),
    ineq("w3-5", "The sign flips", "Solve -2x + 3 > 11. Dividing by a negative turns the sign around.", "Subtract 3. Then divide by -2 and choose the flipped sign.", [-2, 3], ">", [0, 11]),
    // 3: Line Lagoon
    { id: "w4-1", world: 3, title: "Two stars", story: "Make the line pass through both stars.", hint: "Move the first handle to set c. Move the second to tilt the line.", kind: "through", stars: [[0, 2], [2, 6]], solution: mkLine(2, 2) },
    { id: "w4-2", world: 3, title: "Downhill", story: "This line goes down. The gradient is negative.", hint: "Both stars are on a line that falls as x grows.", kind: "through", stars: [[-2, 5], [2, 1]], solution: mkLine(-1, 3) },
    { id: "w4-3", world: 3, title: "Side by side", story: "Make a line parallel to the dashed one that passes through the star.", hint: "Parallel lines have the same m. Then slide c until you hit the star.", kind: "parallel", ref: mkLine(2, -1), star: [1, 5], solution: mkLine(2, 3) },
    { id: "w4-4", world: 3, title: "Find the gradient", story: "Gradient = rise ÷ run. How steep is the line from A to B?", hint: "Count up (rise) and across (run). Then divide.", kind: "gradient", a: [1, 1], b: [4, 7] },
    { id: "w4-5", world: 3, title: "Gentle slope", story: "Same idea, but the answer is a fraction.", hint: "Rise 3, run 2. Write 3/2 or 1.5.", kind: "gradient", a: [-3, -2], b: [1, 4] },
    // 4: Crossing Canyon
    { id: "w5-1", world: 4, title: "Where they cross", story: "Two lines. Drag the dot to the point where they cross.", hint: "The crossing point is on both lines.", kind: "cross", l1: mkLine(1, 1), l2: mkLine(-1, 5) },
    { id: "w5-2", world: 4, title: "Crossing, steeper", story: "Find the crossing point again.", hint: "Look where the two lines meet on the grid.", kind: "cross", l1: mkLine(2, -3), l2: mkLine(-1, 3) },
    { id: "w5-3", world: 4, title: "Add the scales", story: "The y parts are +y and -y. Add the equations and y vanishes.", hint: "Press Add. Then solve for x, and put x back to find y.", kind: "elim", e1: mkEq2(2, 1, 11), e2: mkEq2(3, -1, 9) },
    { id: "w5-4", world: 4, title: "Subtract the scales", story: "Both equations have 2x. Subtract and x vanishes.", hint: "Press Subtract.", kind: "elim", e1: mkEq2(2, 3, 16), e2: mkEq2(2, 1, 8) },
    { id: "w5-5", world: 4, title: "Make them match first", story: "Multiply one equation so a letter matches, then add or subtract.", hint: "Double the second equation, then subtract.", kind: "elim", e1: mkEq2(3, 2, 19), e2: mkEq2(1, 1, 7) },
    // 5: Parabola Peak
    { id: "w6-1", world: 5, title: "Area tiles", story: "x² + 5x + 6. Find p and q so that p × q = 6 and p + q = 5.", hint: "Think of pairs that multiply to 6: 1 and 6, 2 and 3.", kind: "factor", b: 5, c: 6, roots: false },
    { id: "w6-2", world: 5, title: "One negative", story: "x² + x - 6. The product is negative, so one number is negative.", hint: "Product -6, sum 1: try 3 and -2.", kind: "factor", b: 1, c: -6, roots: false },
    { id: "w6-3", world: 5, title: "Both negative", story: "x² - 7x + 12. The sum is negative and the product is positive.", hint: "Both are negative: -3 and -4.", kind: "factor", b: -7, c: 12, roots: false },
    { id: "w6-4", world: 5, title: "Solve by factoring", story: "Factor x² - x - 6, then find where it crosses the x-axis.", hint: "(x - 3)(x + 2) = 0, so x - 3 = 0 or x + 2 = 0.", kind: "factor", b: -1, c: -6, roots: true },
    { id: "w6-5", world: 5, title: "Move the peak", story: "Put the vertex on the star and make the curve open upward.", hint: "In y = a(x - h)² + k, the vertex is (h, k).", kind: "parabola", target: { vertex: [2, -3], up: true }, solution: { a: q(1), h: q(2), k: q(-3) } },
    { id: "w6-6", world: 5, title: "Hit both roots", story: "Make the curve cross the x-axis at -1 and 3.", hint: "The vertex is halfway between the roots. Then lower it until it touches both.", kind: "parabola", target: { roots: [-1, 3] }, solution: { a: q(1), h: q(1), k: q(-4) } },
];

// ---------- seeded puzzle makers ----------
const signed = (r: Rng, lo: number, hi: number) => (r.chance(0.5) ? -1 : 1) * r.int(lo, hi);
const make = (id: string, world: number, title: string, story: string, hint: string) => ({ id, world, title, story, hint });

/** tier 0 one step, 1 times, 2 two steps, 3 x on both sides, 4 negative answers, 5 fraction answers */
export function genBalance(seed: number, tier: number): Level {
    const r = rng(seed * 31 + tier);
    let l: Pair;
    let rr: Pair;
    if (tier === 0) {
        const x = r.int(3, 12);
        if (r.chance(0.5)) {
            const b = r.int(1, 9);
            l = [1, b];
            rr = [0, x + b];
        } else {
            const b = r.int(1, x - 1);
            l = [1, -b];
            rr = [0, x - b];
        }
    } else if (tier === 1) {
        const a = r.int(2, 8);
        const x = r.int(2, 9);
        l = [a, 0];
        rr = [0, a * x];
    } else if (tier === 2) {
        const a = r.int(2, 6);
        const b = signed(r, 1, 9);
        const x = r.int(2, 9);
        l = [a, b];
        rr = [0, a * x + b];
    } else if (tier === 3) {
        const c = r.int(1, 4);
        const a = c + r.int(1, 4);
        const x = r.int(1, 9);
        const b = r.int(0, 9);
        l = [a, b];
        rr = [c, b + (a - c) * x];
    } else if (tier === 4) {
        const a = r.int(1, 5);
        const b = signed(r, 1, 9);
        const x = -r.int(1, 9);
        l = [a, b];
        rr = [0, a * x + b];
    } else {
        const a = r.int(2, 5);
        let n = r.int(1, 11);
        if (n % a === 0) n++;
        if (n % a === 0) n++;
        const b = signed(r, 0, 8);
        l = [a, b];
        rr = [0, n + b];
    }
    const eq = mkEq(l, rr);
    return { ...make(`w1-g${seed}-${tier}`, 0, "Practice scale", "Find x. Keep the scale level.", "Do the same to both sides."), kind: "balance", eq, par: solutionSteps(eq).length };
}

export function genCollect(seed: number, tier: number): Level {
    const r = rng(seed * 17 + tier + 5);
    const pool: string[] = [];
    const add = (tok: string, n: number) => {
        for (let i = 0; i < n; i++) pool.push(tok);
    };
    add("x", r.int(2, 4));
    add("-x", r.int(0, 2));
    add("1", r.int(1, 4));
    add("-1", r.int(0, 3));
    if (tier >= 1) {
        add("x2", r.int(1, 3));
        add("-x2", r.int(0, 2));
    }
    for (let i = pool.length - 1; i > 0; i--) {
        const j = r.int(0, i);
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const t = tiles(pool.join(" "));
    return { ...make(`w2-c${seed}-${tier}`, 1, "Practice tiles", "Sort the tiles, then pick the simplest form.", "Like tiles go together."), kind: "collect", tiles: t, ...makeOptions(polyFromTiles(t), r) };
}

export function genExpand(seed: number, tier: number): Level {
    const r = rng(seed * 13 + tier + 9);
    const a = r.int(2, tier === 0 ? 5 : 9);
    const b = tier >= 2 ? r.int(2, 4) : 1;
    const c = tier === 0 ? r.int(1, 9) : signed(r, 1, 9);
    return { ...make(`w2-e${seed}-${tier}`, 1, "Practice brackets", "Find the area of each part.", "Multiply the outside number by each part inside."), kind: "expand", a, b, c };
}

export function genSubstitute(seed: number, tier: number): Level {
    const r = rng(seed * 19 + tier + 3);
    const x = tier === 0 ? r.int(1, 6) : signed(r, 1, 5);
    const p = tier === 0 ? poly(r.int(1, 9), r.int(2, 6), 0) : tier === 1 ? poly(signed(r, 1, 9), signed(r, 1, 6), 0) : poly(signed(r, 1, 9), signed(r, 1, 5), signed(r, 1, 3));
    return { ...make(`w2-s${seed}-${tier}`, 1, "Practice substitution", "Put the number in for x.", "Use brackets around negative numbers. Squares first."), kind: "substitute", poly: p, x: q(x) };
}

/** tier 0 draw, 1 one step, 2 divide, 3 two steps, 4 negative coefficient */
export function genIneq(seed: number, tier: number): Level {
    const r = rng(seed * 23 + tier + 1);
    const t = r.int(-6, 6);
    const op = r.pick(["<", "<=", ">", ">="] as const);
    let a = 1;
    let b = 0;
    if (tier === 1) b = signed(r, 1, 9);
    if (tier === 2) a = r.int(2, 5);
    if (tier === 3) {
        a = r.int(2, 5);
        b = signed(r, 1, 9);
    }
    if (tier === 4) {
        a = -r.int(1, 4);
        b = r.chance(0.6) ? signed(r, 1, 9) : 0;
    }
    const i = mkIneq([a, b], op, [0, a * t + b]);
    return { ...make(`w3-g${seed}-${tier}`, 2, "Practice inequality", "Solve it, then draw the answer.", "Flip the sign if you multiply or divide by a negative."), kind: "ineq", ineq: i, par: ineqSteps(i).length };
}

const halfOk = (m2: number, x: number, c: number) => (m2 * x) % 2 === 0 && Math.abs((m2 * x) / 2 + c) <= 9;

export function genThrough(seed: number, tier: number): Level {
    const r = rng(seed * 29 + tier + 7);
    for (let guard = 0; guard < 500; guard++) {
        const m2 = tier === 0 ? 2 * signed(r, 1, 3) : signed(r, 1, 6);
        const c = r.int(-5, 5);
        const x1 = r.int(-8, 6);
        const x2 = x1 + r.int(2, 6);
        if (!halfOk(m2, x1, c) || !halfOk(m2, x2, c) || x2 > 8) continue;
        const y1 = (m2 * x1) / 2 + c;
        const y2 = (m2 * x2) / 2 + c;
        if (y1 === 0 && y2 === 0) continue;
        return { ...make(`w4-t${seed}-${tier}`, 3, "Practice: through the stars", "Make the line pass through both stars.", "Set c with the first handle, then tilt with the second."), kind: "through", stars: [[x1, y1], [x2, y2]], solution: mkLine(m2, c, 2) };
    }
    throw new Error("no line found");
}

export function genParallel(seed: number, tier: number): Level {
    const r = rng(seed * 37 + tier + 2);
    for (let guard = 0; guard < 500; guard++) {
        const m2 = tier === 0 ? 2 * signed(r, 1, 3) : signed(r, 1, 6);
        const c = r.int(-5, 5);
        const sx = r.int(-6, 6);
        const sy = r.int(-8, 8);
        if (!halfOk(m2, sx, 0)) continue;
        const c2 = sy - (m2 * sx) / 2;
        if (c2 === c || Math.abs(c2) > 9) continue;
        return { ...make(`w4-p${seed}-${tier}`, 3, "Practice: parallel", "Make a parallel line through the star.", "Copy m. Then change c."), kind: "parallel", ref: mkLine(m2, c, 2), star: [sx, sy], solution: mkLine(m2, c2, 2) };
    }
    throw new Error("no line found");
}

export function genGradient(seed: number, tier: number): Level {
    const r = rng(seed * 41 + tier + 4);
    for (let guard = 0; guard < 500; guard++) {
        const x1 = r.int(-7, 3);
        const dx = r.int(2, 5);
        const y1 = r.int(-7, 7);
        const dy = tier === 0 ? dx * signed(r, 1, 3) : signed(r, 1, 7);
        if (tier === 1 && dy % dx === 0) continue;
        const y2 = y1 + dy;
        if (Math.abs(y2) > 8) continue;
        return { ...make(`w4-g${seed}-${tier}`, 3, "Practice gradient", "How steep is the line from A to B?", "Gradient = rise ÷ run."), kind: "gradient", a: [x1, y1], b: [x1 + dx, y2] };
    }
    throw new Error("no points found");
}

export function genCross(seed: number, tier: number): Level {
    const r = rng(seed * 43 + tier + 6);
    for (let guard = 0; guard < 500; guard++) {
        const half = tier >= 1;
        const x0 = half ? 2 * r.int(-3, 3) : r.int(-5, 5);
        const y0 = r.int(-6, 6);
        if (x0 === 0 && y0 === 0) continue;
        const ms = [r.int(-6, 6), r.int(-6, 6)].map((v) => (half ? v : Math.round(v / 2)));
        if (ms[0] === ms[1] || ms[0] === 0 || ms[1] === 0) continue;
        const cs = ms.map((m) => y0 - (m * x0) / (half ? 2 : 1));
        if (cs.some((c) => Math.abs(c) > 9)) continue;
        const [l1, l2] = ms.map((m, i) => mkLine(m, cs[i], half ? 2 : 1));
        return { ...make(`w5-x${seed}-${tier}`, 4, "Practice: where they cross", "Drag the dot to the crossing point.", "It sits on both lines."), kind: "cross", l1, l2 };
    }
    throw new Error("no lines found");
}

/** type 0: add, 1: subtract, 2: multiply one equation first */
export function genElim(seed: number, type: number): Level {
    const r = rng(seed * 47 + type + 8);
    for (let guard = 0; guard < 500; guard++) {
        const x = r.int(-4, 8);
        const y = r.int(-4, 8);
        if (x === 0 || y === 0) continue;
        let a1 = r.int(1, 5);
        let b1 = r.int(1, 4);
        let a2 = r.int(1, 5);
        let b2 = r.int(1, 4);
        if (type === 0) b2 = -b1;
        if (type === 1) {
            a2 = a1;
            if (b2 === b1) continue;
        }
        if (type === 2) {
            const k = r.int(2, 3);
            b2 = k * b1;
            if (a2 === k * a1 || a2 === a1) continue;
        }
        if (a1 * b2 === a2 * b1) continue;
        if (type === 0 && a1 + a2 === 0) continue;
        if (type === 2 && r.chance(0.5)) [a1, b1, a2, b2] = [a2, b2, a1, b1];
        const e1 = mkEq2(a1, b1, a1 * x + b1 * y);
        const e2 = mkEq2(a2, b2, a2 * x + b2 * y);
        return { ...make(`w5-e${seed}-${type}`, 4, "Practice: elimination", "Add or subtract the equations to get rid of one letter.", "Make one letter match first if you need to."), kind: "elim", e1, e2 };
    }
    throw new Error("no equations found");
}

/** tier 0 both positive, 1 mixed, 2 both negative, 3 difference of two squares. Odd tiers also ask for the roots. */
export function genFactor(seed: number, tier: number): Level {
    const r = rng(seed * 53 + tier + 10);
    let p = r.int(1, 7);
    let s = r.int(1, 7);
    if (tier === 1) s = -s;
    if (tier === 2) {
        p = -p;
        s = -s;
    }
    if (tier === 3) s = -p;
    const b = p + s;
    const c = p * s;
    return { ...make(`w6-f${seed}-${tier}`, 5, "Practice factoring", "Find p and q.", "p × q = c and p + q = b."), kind: "factor", b, c, roots: tier % 2 === 1 };
}

export const A_LIST = [q(-3), q(-2), q(-1), q(-1, 2), q(1, 2), q(1), q(2), q(3)];
export const H_RANGE: [number, number] = [-8, 8];
export const K_RANGE: [number, number] = [-10, 10];
export const PARAB_START: Parab = { a: q(1), h: q(0), k: q(0) };

/** tier 0 vertex, 1 roots, 2 through two stars */
export function genParabola(seed: number, tier: number): Level {
    const r = rng(seed * 59 + tier + 12);
    for (let guard = 0; guard < 500; guard++) {
        let target: ParabTarget;
        let solution: Parab;
        if (tier === 0) {
            const h = r.int(-5, 5);
            const k = r.int(-7, 7);
            const up = r.chance(0.5);
            target = { vertex: [h, k], up };
            solution = { a: q(up ? 1 : -1), h: q(h), k: q(k) };
        } else if (tier === 1) {
            const d = r.int(1, 3);
            const h = r.int(-4, 4);
            target = { roots: [h - d, h + d] };
            solution = { a: q(1), h: q(h), k: q(-d * d) };
        } else {
            const a = r.pick(A_LIST);
            const h = r.int(-4, 4);
            const k = r.int(-5, 5);
            const t1 = r.int(1, 3);
            const t2 = r.int(1, 3);
            if (t1 === t2) continue;
            const y1 = mul(a, q(t1 * t1));
            const y2 = mul(a, q(t2 * t2));
            if (!isInt(y1) || !isInt(y2)) continue;
            const pts: Array<[number, number]> = [[h - t1, y1.n + k], [h + t2, y2.n + k]];
            if (pts.some(([, y]) => Math.abs(y) > 9)) continue;
            target = { points: pts };
            solution = { a, h: q(h), k: q(k) };
        }
        if (parabMeets(target, PARAB_START)) continue;
        return { ...make(`w6-q${seed}-${tier}`, 5, "Practice parabola", "Shape the curve to meet the target.", "Vertex form: y = a(x - h)² + k."), kind: "parabola", target, solution };
    }
    throw new Error("no parabola found");
}

/** The n-th endless-practice puzzle of a world. It varies kind and difficulty with n. */
export function generate(world: number, n: number): Level {
    const lv = ((): Level => {
        switch (world) {
            case 0: return genBalance(n, n % 6);
            case 1: return [genCollect, genExpand, genSubstitute][n % 3](Math.floor(n / 3), Math.floor(n / 3) % 3);
            case 2: return genIneq(n, n % 5);
            case 3: return [genThrough, genParallel, genGradient][n % 3](Math.floor(n / 3), Math.floor(n / 3) % 2);
            case 4: return n % 2 === 0 ? genCross(n, Math.floor(n / 2) % 2) : genElim(n, Math.floor(n / 2) % 3);
            default: return n % 3 === 2 ? genParabola(n, Math.floor(n / 3) % 3) : genFactor(n, n % 4);
        }
    })();
    return { ...lv, id: `p${world}-${n}` };
}

export const LEVELS = HAND_LEVELS;

// ---------- checks the game and the tests share ----------
export type Kind<K extends Level["kind"]> = Extract<Level, { kind: K }>;
export const checkExpand = (l: Kind<"expand">, x: Q | null, c: Q | null) => {
    const p = expandBracket(l.a, l.b, l.c);
    return !!x && !!c && eq(x, p[1]) && eq(c, p[0]);
};
export const checkSubstitute = (l: Kind<"substitute">, v: Q | null) => !!v && eq(v, evalPoly(l.poly, l.x));
export const checkGradient = (l: Kind<"gradient">, v: Q | null) => {
    const g = gradientOf(pt(...l.a), pt(...l.b));
    return !!v && !!g && eq(v, g);
};
export const throughSolved = (l: Kind<"through">, line: Line) => l.stars.every(([x, y]) => onLine(line, pt(x, y)));
export const parallelSolved = (l: Kind<"parallel">, line: Line) => isParallel(line, l.ref) && onLine(line, pt(...l.star));
export const crossAnswer = (l: Kind<"cross">) => {
    const p = intersect(l.l1, l.l2);
    return typeof p === "string" ? null : p;
};
export const crossSolved = (l: Kind<"cross">, x: number, y: number) => {
    const p = crossAnswer(l);
    return !!p && eq(p.x, q(x)) && eq(p.y, q(y));
};
export const elimSolved = (l: Kind<"elim">, x: Q | null, y: Q | null) => !!x && !!y && holds2(l.e1, x, y) && holds2(l.e2, x, y);
export const factorSolved = (l: Kind<"factor">, p: number, r: number) => isFactoring(l.b, l.c, p, r);
export type { Eq, Ineq };
