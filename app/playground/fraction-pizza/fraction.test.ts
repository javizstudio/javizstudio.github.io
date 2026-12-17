// Checks the Fraction Pizza engine against independent truth (brute force, BigInt, counting slices), checks every
// question generator across many seeds, every level, and that common mistakes are rejected with a friendly hint.
// Run with: npm run test:fraction
import { add, compare, equal, frac, fromMixed, gcd, isSimplest, lcm, ofAmount, simplify, sub, toMixed, type Frac } from "./fraction";
import { DIFFICULTIES, GENERATORS, POOL_MAX, rng, type Question } from "./generators";
import { LEVELS, ROUND_LENGTH, WORLDS, levelMaxDen, makeRound, practiceLevel } from "./levels";
import { check, solve, startInput } from "./rules";
import { arcs, equalRays, isFairCut, nameShaded, partsEqual, polar, sliceAngles, slicePath, unevenRays } from "./slicing";
import { NOTES } from "./sound";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- independent truth ----------
const B = BigInt;
/** Compare by scaling to 40 decimal places with BigInt (a different method from cross-multiplying). */
const bigFloor = (f: Frac) => (B(f.n) * B(10) ** B(40)) / B(f.d);
const truthCompare = (a: Frac, b: Frac): -1 | 0 | 1 => {
    const x = bigFloor(a);
    const y = bigFloor(b);
    return x < y ? -1 : x > y ? 1 : 0;
};
const truthGcd = (n: number, d: number) => {
    for (let g = Math.max(n, d); g >= 1; g--) if (n % g === 0 && d % g === 0) return g;
    return 1;
};
const truthLcm = (a: number, b: number) => {
    for (let m = 1; ; m++) if (m % a === 0 && m % b === 0) return m;
};
/** Exact sum or difference with a big common bottom number (the product), as a BigInt pair. */
const truthSum = (a: Frac, b: Frac, sign: 1 | -1): [bigint, bigint] => [B(a.n) * B(b.d) + B(sign) * B(b.n) * B(a.d), B(a.d) * B(b.d)];
const sameBig = (f: Frac, [n, d]: [bigint, bigint]) => B(f.n) * d === n * B(f.d);
const parseFrac = (s: string): Frac => {
    const m = s.match(/(\d+)\/(\d+)/);
    if (!m) throw new Error(`no fraction in "${s}"`);
    return frac(Number(m[1]), Number(m[2]));
};
const allFracs = (s: string): Frac[] => [...s.matchAll(/(\d+)\/(\d+)/g)].map((m) => frac(Number(m[1]), Number(m[2])));
const fracAnswer = (q: Question): Frac => {
    if (q.answer.kind !== "fraction") throw new Error("not a fraction answer");
    return q.answer.value;
};
const numAnswer = (q: Question): number => {
    if (q.answer.kind !== "number") throw new Error("not a number answer");
    return q.answer.value;
};

// ---------- 1. rational arithmetic against brute force ----------
const rand = rng(12345);
const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
let arithCases = 0;
for (let i = 0; i < 4000; i++) {
    const a = frac(int(0, 40), int(1, 24));
    const b = frac(int(0, 40), int(1, 24));
    arithCases++;
    const s = add(a, b);
    if (!sameBig(s, truthSum(a, b, 1))) fail("add", `${a.n}/${a.d}+${b.n}/${b.d} gave ${s.n}/${s.d}`);
    if (s.d !== truthLcm(a.d, b.d)) fail("add-denominator", `${a.n}/${a.d}+${b.n}/${b.d} bottom ${s.d}, lowest common is ${truthLcm(a.d, b.d)}`);
    const t = sub(a, b);
    if (!sameBig(t, truthSum(a, b, -1))) fail("sub", `${a.n}/${a.d}-${b.n}/${b.d} gave ${t.n}/${t.d}`);
    if (compare(a, b) !== truthCompare(a, b)) fail("compare", `${a.n}/${a.d} vs ${b.n}/${b.d}`);
    if (compare(a, a) !== 0) fail("compare-self", `${a.n}/${a.d}`);
    if (equal(a, b) !== (truthCompare(a, b) === 0)) fail("equal", `${a.n}/${a.d} vs ${b.n}/${b.d}`);
    const sim = simplify(a);
    const g = truthGcd(a.n, a.d);
    if (sim.n !== a.n / g || sim.d !== a.d / g) fail("simplify", `${a.n}/${a.d} gave ${sim.n}/${sim.d}`);
    if (gcd(a.n, a.d) !== g) fail("gcd", `${a.n},${a.d}`);
    if (isSimplest(a) !== (g === 1)) fail("isSimplest", `${a.n}/${a.d}`);
    if (lcm(a.d, b.d) !== truthLcm(a.d, b.d)) fail("lcm", `${a.d},${b.d}`);
    // every multiple of a fraction is equal to it
    const k = int(1, 9);
    if (!equal(a, frac(a.n * k, a.d * k))) fail("equivalent-multiple", `${a.n}/${a.d} x ${k}`);
    if (a.n !== 0 && equal(a, frac(a.n * k + 1, a.d * k))) fail("not-equivalent", `${a.n}/${a.d}`);
    // mixed numbers round-trip and match floor division
    const m = toMixed(a);
    if (m.w !== Math.floor(a.n / a.d) || m.n !== a.n - m.w * a.d || m.n >= m.d) fail("mixed", `${a.n}/${a.d} gave ${m.w} ${m.n}/${m.d}`);
    if (!equal(fromMixed(m), a)) fail("mixed-round-trip", `${a.n}/${a.d}`);
    // a fraction of a whole amount
    const amount = int(0, 60);
    const got = ofAmount(a, amount);
    let want: number | null = null;
    for (let x = 0; x <= a.n * amount; x++) if (x * a.d === a.n * amount) want = x;
    if (got !== want) fail("ofAmount", `${a.n}/${a.d} of ${amount}: got ${got}, want ${want}`);
}
eq("1/3 of 12", ofAmount(frac(1, 3), 12), 4);
eq("1/2+1/3", simplify(add(frac(1, 2), frac(1, 3))), { n: 5, d: 6 });
eq("1/2+1/4", simplify(add(frac(1, 2), frac(1, 4))), { n: 3, d: 4 });
eq("6/8", simplify(frac(6, 8)), { n: 3, d: 4 });
eq("5/4 mixed", toMixed(frac(5, 4)), { w: 1, n: 1, d: 4 });
eq("3/4-1/2", simplify(sub(frac(3, 4), frac(1, 2))), { n: 1, d: 4 });
let threw = 0;
for (const bad of [() => frac(1, 0), () => frac(1, -2), () => frac(0.5, 2), () => frac(1, 2.5), () => toMixed(frac(-1, 2))]) {
    try {
        bad();
    } catch {
        threw++;
    }
}
eq("bad fractions throw", threw, 5);

// ---------- 2. the slicing model ----------
let sliceCases = 0;
for (let n = 1; n <= 12; n++) {
    sliceCases++;
    const rays = equalRays(n);
    const a = arcs(rays);
    if (a.length !== n) fail("slices-count", `${n} slices gave ${a.length}`);
    if (Math.abs(a.reduce((x, y) => x + y, 0) - 360) > 1e-9) fail("arcs-sum", `${n}`);
    if (!isFairCut(rays)) fail("equal-cut-fair", `${n}`);
    if (!partsEqual(a.map(() => 360 / n))) fail("partsEqual", `${n}`);
    if (n >= 2) {
        for (const sign of [1, -1] as const) {
            const bad = unevenRays(n, sign);
            if (isFairCut(bad)) fail("uneven-detected", `${n} slices, sign ${sign}`);
            if (arcs(bad).length !== n) fail("uneven-count", `${n}`);
            if (Math.abs(arcs(bad).reduce((x, y) => x + y, 0) - 360) > 1e-9) fail("uneven-sum", `${n}`);
            if (nameShaded(bad, [0]) !== null) fail("uneven-no-name", `${n}`);
        }
        // a small slip (3 degrees) is still caught, a tiny rounding error is not
        const slip = equalRays(n);
        slip[1] += 3;
        if (isFairCut(slip)) fail("slip-detected", `${n}`);
        const rounding = equalRays(n).map((r) => r + 0.01);
        if (!isFairCut(rounding)) fail("rounding-ok", `${n}`);
    }
    eq(`name ${n}`, nameShaded(rays, [0]), { n: 1, d: n });
    eq(`name dup ${n}`, nameShaded(rays, [0, 0]), { n: 1, d: n });
    // slice angles tile the circle with no gap
    const sa = sliceAngles(rays);
    for (let i = 1; i < sa.length; i++) if (Math.abs(sa[i][0] - sa[i - 1][1]) > 1e-9) fail("tile", `${n}`);
}
eq("three equal cuts and one wide", arcs([0, 90, 180]), [90, 90, 180]);
eq("slice path", slicePath(0, 0, 10, 0, 90), "M0 0L0 -10A10 10 0 0 1 10 0Z");
eq("slice path big arc", slicePath(0, 0, 10, 0, 270).includes("0 1 1"), true);
{
    const [x, y] = polar(0, 0, 1, 90);
    if (Math.abs(x - 1) > 1e-9 || Math.abs(y) > 1e-9) fail("polar", `${x},${y}`);
}

// ---------- 3. the question generators ----------
const kinds = new Set<string>();
const num = (s: string) => Number(s);
const BASE_WORDS: Record<string, [number, number]> = { half: [1, 2], "a third": [1, 3], "a quarter": [1, 4], "two thirds": [2, 3], "three quarters": [3, 4] };
const wordFrac = (text: string): Frac => {
    for (const [w, [n, d]] of Object.entries(BASE_WORDS)) if (text.includes(w)) return frac(n, d);
    return parseFrac(text);
};
const shadedCount = (q: Question) => {
    const v = q.visual;
    if (v?.t === "pizzas") return v.items.reduce((s, i) => s + new Set(i.shaded).size, 0);
    if (v?.t === "bar") return new Set(v.shaded).size;
    return -1;
};
const slicesOf = (q: Question) => {
    const v = q.visual;
    if (v?.t === "pizzas") return v.items[0].parts;
    if (v?.t === "bar") return v.rows * v.cols;
    return -1;
};

function semantic(q: Question, g: string, d: number, where: string) {
    const a = q.answer;
    switch (g) {
        case "fairCut": {
            if (a.kind !== "choice") return fail(where, "not a choice");
            const unfair = a.choices.map((c) => {
                const v = c.visual;
                if (v?.t === "pizzas") return !isFairCut(v.items[0].rays ?? equalRays(v.items[0].parts));
                if (v?.t === "bar") return !partsEqual(v.widths ?? Array.from({ length: v.cols }, () => 1), 0.001);
                return false;
            });
            if (unfair.filter(Boolean).length !== 1 || !unfair[a.correct]) fail(where, "exactly one picture must be uneven, and it must be the answer");
            break;
        }
        case "whichShows": {
            if (a.kind !== "choice") return fail(where, "not a choice");
            const want = parseFrac(q.prompt);
            const good = a.choices.map((c) => {
                const v = c.visual;
                if (v?.t !== "pizzas") return false;
                const it = v.items[0];
                return isFairCut(it.rays ?? equalRays(it.parts)) && it.parts === want.d && new Set(it.shaded).size === want.n;
            });
            if (good.filter(Boolean).length !== 1 || !good[a.correct]) fail(where, "exactly one picture must show the fraction");
            if (d === 1 && want.n !== 1) fail(where, "level 1 should use unit fractions");
            break;
        }
        case "nameShaded":
            eq(where, simplify(fracAnswer(q)), simplify(frac(shadedCount(q), slicesOf(q))));
            if (fracAnswer(q).d !== slicesOf(q)) fail(where, "bottom number must be the number of slices");
            break;
        case "numDen": {
            const f = parseFrac(q.prompt.includes("/") ? q.prompt : `${shadedCount(q)}/${slicesOf(q)}`);
            if (f.n !== shadedCount(q) || f.d !== slicesOf(q)) fail(where, "prompt does not match the picture");
            if (a.kind === "number") eq(where, a.value, q.prompt.includes("numerator") ? f.n : f.d);
            break;
        }
        case "cutIt":
            if (a.kind !== "cut" || a.parts !== num(q.prompt.match(/into (\d+)/)![1])) fail(where, "wrong cut number");
            break;
        case "serve": {
            const f = parseFrac(q.prompt);
            if (a.kind !== "shade" || a.count !== f.n) fail(where, "wrong number of slices");
            const v = q.visual;
            const total = v?.t === "pizzas" ? v.items[0].parts : v?.t === "bar" ? v.rows * v.cols : -1;
            if (total !== f.d) fail(where, "picture does not have the right number of slices");
            if (v?.t === "pizzas" ? v.items[0].shaded.length : v?.t === "bar" ? v.shaded.length : 1) fail(where, "starts with slices already coloured");
            break;
        }
        case "setOf": {
            const f = parseFrac(q.prompt);
            const total = num(q.prompt.match(/of these (\d+) sweets/)![1]);
            let count = 0;
            for (let i = 1; i <= total; i++) if (i * f.d <= f.n * total) count++;
            eq(where, numAnswer(q), count);
            if (q.visual?.t !== "sweets" || q.visual.total !== total || q.visual.perRow * f.d !== total) fail(where, "rows do not match the fraction");
            if (total > 12) fail(where, "more than 12 sweets");
            break;
        }
        case "setName": {
            const v = q.visual;
            if (v?.t !== "sweets") return fail(where, "no sweets");
            eq(where, simplify(fracAnswer(q)), simplify(frac(v.circled, v.total)));
            break;
        }
        case "cmpUnit":
        case "cmpSameDen":
        case "cmpSameNum":
        case "cmpAny": {
            if (a.kind !== "choice") return fail(where, "not a choice");
            const [x, y] = allFracs(q.prompt);
            const bigger = truthCompare(x, y) > 0 ? x : y;
            if (truthCompare(x, y) === 0) fail(where, "equal fractions");
            eq(where, parseFrac(a.choices[a.correct].text ?? ""), bigger);
            eq(where + "-choices", a.choices.map((c) => c.text), [`${x.n}/${x.d}`, `${y.n}/${y.d}`]);
            if (g === "cmpSameDen" && x.d !== y.d) fail(where, "bottoms differ");
            if (g === "cmpSameNum" && x.n !== y.n) fail(where, "tops differ");
            if (g === "cmpUnit" && (x.n !== 1 || y.n !== 1)) fail(where, "not unit fractions");
            if (x.n >= x.d || y.n >= y.d) fail(where, "not a proper fraction");
            break;
        }
        case "cmpHalf": {
            if (a.kind !== "choice") return fail(where, "not a choice");
            const f = parseFrac(q.prompt);
            const c = truthCompare(f, frac(1, 2));
            eq(where, a.choices[a.correct].text, c > 0 ? "more than 1/2" : c < 0 ? "less than 1/2" : "equal to 1/2");
            break;
        }
        case "smallest": {
            if (a.kind !== "choice") return fail(where, "not a choice");
            const fs = allFracs(q.prompt);
            const min = fs.reduce((m, f) => (truthCompare(f, m) < 0 ? f : m));
            eq(where, parseFrac(a.choices[a.correct].text ?? ""), min);
            if (new Set(fs.map((f) => f.d)).size !== 3) fail(where, "bottoms repeat");
            break;
        }
        case "lineTap": {
            const f = parseFrac(q.prompt);
            if (a.kind !== "tick" || q.visual?.t !== "line" || q.visual.den !== f.d || a.correct !== f.n) fail(where, "wrong mark");
            break;
        }
        case "lineName": {
            const v = q.visual;
            if (v?.t !== "line" || v.point === undefined) return fail(where, "no dot");
            eq(where, fracAnswer(q), { n: v.point, d: v.den });
            break;
        }
        case "cutMore":
        case "missing": {
            const top = q.prompt.match(/= \?\/(\d+)/);
            const bottom = q.prompt.match(/= (\d+)\/\?/);
            const src = parseFrac(q.prompt);
            if (top) eq(where, numAnswer(q) * src.d, src.n * num(top[1]));
            else if (bottom) eq(where, src.n * numAnswer(q), num(bottom[1]) * src.d);
            else fail(where, "no gap in the prompt");
            if (g === "cutMore" && q.visual?.t === "pair") {
                const b = q.visual.b;
                if (b.t !== "pizzas" || b.items[0].parts !== (top ? num(top[1]) : 0)) fail(where, "second pizza has the wrong number of slices");
            }
            break;
        }
        case "simplify": {
            const f = parseFrac(q.prompt);
            const ans = fracAnswer(q);
            if (!equal(f, ans) || truthGcd(ans.n, ans.d) !== 1 || ans.d >= f.d) fail(where, "not the simplest form");
            if (a.kind !== "fraction" || !a.simplest) fail(where, "must demand the simplest form");
            break;
        }
        case "matchEq": {
            if (a.kind !== "choice") return fail(where, "not a choice");
            const f = parseFrac(q.prompt);
            const eqs = a.choices.map((c) => truthCompare(parseFrac(c.text ?? ""), f) === 0);
            if (eqs.filter(Boolean).length !== 1 || !eqs[a.correct]) fail(where, "exactly one choice must be equal");
            break;
        }
        case "addSame":
        case "addDiff":
        case "subSame":
        case "subDiff": {
            const [x, y] = allFracs(q.prompt);
            const sign = q.prompt.includes("+") ? 1 : -1;
            const res = q.meta.result;
            if (!res || !q.meta.operands || !sameBig(res, truthSum(x, y, sign))) return fail(where, "meta result is wrong");
            eq(where + "-operands", q.meta.operands, [x, y]);
            if (sign === -1 && truthCompare(x, y) <= 0) fail(where, "negative or zero result");
            if (sign === 1 && truthCompare(res, frac(1, 1)) > 0) fail(where, "sum is bigger than 1");
            if (x.n === 0 || y.n === 0) fail(where, "zero operand");
            if (a.kind === "fraction") {
                if (!sameBig(a.value, truthSum(x, y, sign))) fail(where, "wrong answer");
            } else if (a.kind === "shade") {
                if (!sameBig(frac(a.count, x.d), truthSum(x, y, 1))) fail(where, "wrong count");
            }
            if (g.endsWith("Same") && x.d !== y.d) fail(where, "bottoms differ");
            if (g.endsWith("Diff") && x.d === y.d) fail(where, "bottoms are the same");
            break;
        }
        case "commonDen": {
            const [x, y] = allFracs(q.prompt);
            eq(where, numAnswer(q), truthLcm(x.d, y.d));
            break;
        }
        case "serveMixed": {
            const m = q.prompt.match(/Serve (\d+) (\d+)\/(\d+)/)!;
            const f = frac(num(m[1]) * num(m[3]) + num(m[2]), num(m[3]));
            if (a.kind !== "shade" || a.count !== f.n) fail(where, "wrong count");
            if (q.visual?.t !== "pizzas" || q.visual.items.length * f.d < f.n) fail(where, "not enough pizzas");
            break;
        }
        case "improper": {
            const total = shadedCount(q);
            const p = slicesOf(q);
            if (a.kind === "mixed") {
                eq(where, fromMixed(a.value), frac(total, p));
                if (a.value.n >= a.value.d || a.value.w < 1) fail(where, "not a proper mixed number");
            } else eq(where, fracAnswer(q), frac(total, p));
            if (total <= p) fail(where, "not an improper fraction");
            break;
        }
        case "share": {
            if (a.kind === "number") {
                const f = q.prompt.match(/has (\d+) slices\. (\d+) friends/)!;
                eq(where, a.value * num(f[2]), num(f[1]));
            } else eq(where, fracAnswer(q), { n: 1, d: num(q.prompt.match(/^(\d+) friends/)![1]) });
            break;
        }
        case "recipe": {
            const m = q.prompt.match(/needs (\d+) .* You make (.*) of the recipe/)!;
            const f = wordFrac(m[2]);
            eq(where, numAnswer(q), ofAmount(f, num(m[1])));
            if (ofAmount(f, num(m[1])) === null) fail(where, "not a whole number");
            break;
        }
        case "time": {
            const f = wordFrac(q.prompt.replace("How many minutes are in ", ""));
            eq(where, numAnswer(q), ofAmount(f, 60));
            if (ofAmount(f, 60) === null) fail(where, "not a whole number of minutes");
            const v = q.visual;
            if (v?.t !== "pizzas" || v.items[0].parts !== f.d || v.items[0].shaded.length !== f.n) fail(where, "clock picture does not match");
            break;
        }
        case "money": {
            const m = q.prompt.match(/What is (.*) of \$(\d+)\?/)!;
            const f = wordFrac(m[1]);
            eq(where, numAnswer(q), ofAmount(f, num(m[2])));
            if (ofAmount(f, num(m[2])) === null) fail(where, "not whole dollars");
            if (q.visual?.t !== "sweets" || q.visual.total !== num(m[2])) fail(where, "coins do not match");
            break;
        }
    }
}

let questions = 0;
let combos = 0;
const SEEDS = 500;
for (const g of Object.keys(GENERATORS)) {
    if (!DIFFICULTIES[g]) fail(`${g}-difficulties`, "no difficulty list");
    for (const d of DIFFICULTIES[g] ?? []) {
        combos++;
        for (let s = 1; s <= SEEDS; s++) {
            const where = `${g}/${d}`;
            let q: Question;
            try {
                q = GENERATORS[g](rng(s * 977 + d), d);
            } catch (e) {
                fail(where, `threw: ${(e as Error).message} (seed ${s})`);
                break;
            }
            questions++;
            kinds.add(q.answer.kind);
            if (q.gen !== g) fail(where, `gen name ${q.gen}`);
            if (!q.prompt || !q.explain) fail(where, "empty prompt or explanation");
            // same seed gives the same question
            if (s <= 20) eq(where + "-seeded", GENERATORS[g](rng(s * 977 + d), d), q);
            // solvable, and not solved at the start
            const v = check(q, solve(q));
            if (!v.ok) fail(where, `solution rejected: ${q.prompt} (${v.hint})`);
            const start = check(q, startInput(q));
            if (start.ok) fail(where, `solved at the start: ${q.prompt}`);
            // bottom numbers stay small
            for (const den of q.meta.dens) if (!Number.isInteger(den) || den < 2 || den > POOL_MAX[d]) fail(where, `bottom number ${den} too big for level ${d} (${q.prompt})`);
            // results in range
            const r = q.meta.result;
            if (r && (r.n < 0 || r.d <= 0)) fail(where, "negative result");
            // choices
            if (q.answer.kind === "choice") {
                const a = q.answer;
                const labels = a.choices.map((c) => c.text ?? "");
                if (a.choices.length < 2 || a.choices.length > 4) fail(where, "2 to 4 choices needed");
                if (new Set(labels).size !== labels.length || labels.some((l) => !l)) fail(where, `choices not distinct: ${labels}`);
                if (!(a.correct >= 0 && a.correct < a.choices.length)) fail(where, "bad correct index");
                a.choices.forEach((c, i) => {
                    if (i !== a.correct && !c.why) fail(where, `wrong choice without a reason (${q.prompt})`);
                });
            }
            // traps are mistakes, not right answers
            for (const t of q.traps ?? []) {
                if (check(q, t.when).ok) fail(where, `a trap is actually right (${q.prompt})`);
                if (!t.why) fail(where, "trap without a reason");
            }
            if (q.visual?.t === "pizzas") {
                for (const it of q.visual.items) {
                    if (it.parts < 1 || it.parts > 12) fail(where, `${it.parts} slices`);
                    if (it.rays && it.rays.length !== it.parts) fail(where, "rays do not match parts");
                    if (it.shaded.some((x) => x < 0 || x >= it.parts) || new Set(it.shaded).size !== it.shaded.length) fail(where, "bad coloured slices");
                }
            }
            try {
                semantic(q, g, d, where);
            } catch (e) {
                fail(where, `semantic check crashed on "${q.prompt}": ${(e as Error).message}`);
            }
        }
    }
}

// ---------- 4. wrong answers must be rejected, with a friendly hint ----------
let rejected = 0;
const reject = (q: Question, input: Parameters<typeof check>[1], where: string) => {
    const v = check(q, input);
    if (v.ok) fail(where, `wrong answer accepted: ${q.prompt} <- ${JSON.stringify(input)}`);
    else if (!v.hint || v.hint.length < 8) fail(where, `no friendly hint for ${JSON.stringify(input)} on ${q.prompt}`);
    else rejected++;
};
for (const g of Object.keys(GENERATORS)) {
    for (const d of DIFFICULTIES[g]) {
        for (let s = 1; s <= 40; s++) {
            const q = GENERATORS[g](rng(s * 31 + d), d);
            const a = q.answer;
            const where = `wrong/${g}`;
            if (a.kind === "choice") a.choices.forEach((_, i) => i !== a.correct && reject(q, i, where));
            if (a.kind === "number") for (const x of [a.value + 1, a.value + 10, a.value * 2 + 3, ...(a.value > 0 ? [a.value - 1] : [])]) reject(q, x, where);
            if (a.kind === "fraction") {
                const f = a.value;
                const tries: Frac[] = [frac(f.n + 1, f.d), frac(f.n, f.d + 1), frac(f.n + 2, f.d + 2), frac(f.n, f.d * 2 + 1)];
                for (const t of tries) if (!equal(t, f)) reject(q, t, where);
                if (a.simplest) reject(q, frac(f.n * 2, f.d * 2), where + "-unsimplified");
            }
            if (a.kind === "mixed") {
                const m = a.value;
                reject(q, { w: m.w + 1, n: m.n, d: m.d }, where);
                reject(q, { w: m.w, n: m.n + 1, d: m.d }, where);
                reject(q, { w: 0, n: m.w * m.d + m.n, d: m.d }, where);
            }
            if (a.kind === "shade") {
                reject(q, Array.from({ length: a.count + 1 }, (_, i) => i), where);
                reject(q, Array.from({ length: a.count - 1 }, (_, i) => i), where);
            }
            if (a.kind === "cut") for (const x of [a.parts + 1, a.parts - 1, 1]) reject(q, x, where);
            if (a.kind === "tick") for (const x of [a.correct + 1, a.correct - 1, 0]) reject(q, x, where);
        }
    }
}
// empty answers are rejected too
{
    const q = GENERATORS.addDiff(rng(3), 2);
    eq("empty answer", check(q, null).ok, false);
}

// named common mistakes, each with the explanation a child should get
function find(gen: string, d: number, want: (q: Question) => boolean): Question {
    for (let s = 1; s < 60000; s++) {
        const q = GENERATORS[gen](rng(s), d);
        if (want(q)) return q;
    }
    throw new Error(`no ${gen} question found`);
}
const mistakes: [string, Question, Parameters<typeof check>[1], RegExp][] = [
    ["1/2 + 1/3 = 2/5", find("addDiff", 3, (q) => q.prompt.startsWith("1/2 + 1/3 ") || q.prompt.startsWith("1/3 + 1/2 ")), { n: 2, d: 5 }, /Do not add the bottoms/],
    ["1/4 + 1/2 = 2/6", find("addDiff", 2, (q) => q.prompt === "1/4 + 1/2 = ?"), { n: 2, d: 6 }, /Do not add the bottoms/],
    ["3/8 + 2/8 = 5/16", find("addSame", 2, (q) => q.prompt === "3/8 + 2/8 = ?"), { n: 5, d: 16 }, /bottom number stays the same/],
    ["bigger bottom is bigger: 1/4 over 1/3", find("cmpUnit", 1, (q) => q.prompt === "Which is bigger: 1/3 or 1/4?" || q.prompt === "Which is bigger: 1/4 or 1/3?"), 0, /More slices means smaller slices/],
    ["bigger bottom is bigger: 1/8 over 1/2", find("cmpUnit", 2, (q) => q.prompt.includes("1/8") && q.prompt.includes("1/2")), 0, /More slices means smaller slices/],
    ["3/8 vs 5/8: picking the smaller top", find("cmpSameDen", 2, (q) => q.prompt.includes("3/8") && q.prompt.includes("5/8")), 0, /3 slices is more than 3 slices|more than/],
    ["same top: 3/8 over 3/6", find("cmpSameNum", 2, (q) => q.prompt.includes("3/8") && q.prompt.includes("3/6")), 0, /bigger slices/],
    ["6/8 not simplified", find("simplify", 2, (q) => q.prompt === "Write 6/8 in its simplest form."), { n: 6, d: 8 }, /smaller numbers/],
    ["6/8 = 3/8 (only the top divided)", find("simplify", 2, (q) => q.prompt === "Write 6/8 in its simplest form."), { n: 3, d: 8 }, /divided only the top/],
    ["6/12 = 3/6 is not finished", find("simplify", 3, (q) => q.prompt === "Write 6/12 in its simplest form."), { n: 3, d: 6 }, /smaller numbers/],
    ["1/2 = ?/4 answered 1", find("missing", 2, (q) => q.prompt === "1/2 = ?/4. What number is missing?"), 1, /top number|too small|multiply/i],
    ["1/2 = ?/4 answered 3 (adding)", find("missing", 2, (q) => q.prompt === "1/2 = ?/4. What number is missing?"), 3, /Adding the same number/],
    ["2/3 = 4/? answered 5 (adding)", find("missing", 3, (q) => q.prompt === "2/3 = 4/?. What number is missing?"), 5, /Adding the same number/],
    ["1/2 = 1/4 (only bottom changed)", find("matchEq", 2, (q) => q.prompt === "Which fraction is equal to 1/2?" && q.answer.kind === "choice" && q.answer.choices.some((c) => c.text === "1/4")), -1, /./],
    ["5/4 as 1 5/4", find("improper", 1, (q) => q.answer.kind === "mixed" && q.answer.value.n === 1 && q.answer.value.d === 4), { w: 1, n: 5, d: 4 }, /smaller than 1/],
    ["5/4 as 5 1/4", find("improper", 1, (q) => q.answer.kind === "mixed" && q.answer.value.n === 1 && q.answer.value.d === 4), { w: 5, n: 1, d: 4 }, /Count the whole pizzas/],
    ["1 1/4 as 2/4", find("improper", 2, (q) => q.answer.kind === "fraction" && q.answer.value.n === 5 && q.answer.value.d === 4), { n: 2, d: 4 }, /whole pizza/],
    ["share 1 pizza among 4 as 1/3", find("share", 1, (q) => q.prompt.startsWith("4 friends share 1 pizza")), { n: 1, d: 3 }, /equal shares/],
    ["3/4 shown as 4/3", find("nameShaded", 1, (q) => q.answer.kind === "fraction" && q.answer.value.n === 3 && q.answer.value.d === 4), { n: 4, d: 3 }, /top number counts/],
    ["1 of 4 coloured named 1/3", find("nameShaded", 1, (q) => q.answer.kind === "fraction" && q.answer.value.n === 1 && q.answer.value.d === 4), { n: 1, d: 3 }, /ALL the equal slices/],
    ["a quarter of an hour as 4 minutes", find("time", 1, (q) => q.prompt.includes("a quarter")), 4, /60/],
    ["a quarter of an hour as 60", find("time", 1, (q) => q.prompt.includes("a quarter")), 60, /./],
    ["half of 10 as 10", find("money", 1, (q) => q.prompt === "What is half of $10?"), 10, /all the money/],
    ["1/3 of 12 as 3 (the groups)", find("setOf", 1, (q) => q.prompt.startsWith("What is 1/3 of these 12")), 3, /number of groups/],
    ["tap the wrong mark", find("lineTap", 1, (q) => q.prompt.startsWith("Tap 3/4")), 2, /Count 3 steps/],
    ["count the marks, not the steps", find("lineName", 1, (q) => q.answer.kind === "fraction" && q.answer.value.n === 1 && q.answer.value.d === 4), { n: 1, d: 5 }, /Count the steps/],
    ["colour too few slices", find("serve", 1, (q) => q.prompt.startsWith("Serve 3/4")), [0, 1], /order needs 3/],
    ["cut 3 slices for quarters", find("cutIt", 1, (q) => q.prompt.includes("4 equal slices")), 3, /order needs 4/],
    ["not cutting at all", find("cutIt", 1, (q) => q.prompt.includes("4 equal slices")), 1, /Move the cutter/],
    ["numerator is the bottom one", find("numDen", 1, (q) => q.answer.kind === "number" && q.prompt.includes("numerator")), 0, /./],
    ["unfair pizza picked as fair", find("fairCut", 1, () => true), -1, /./],
    ["recipe: whole recipe", find("recipe", 1, (q) => q.prompt.includes("half of the recipe")), 0, /./],
];
for (const [name, q, input, hint] of mistakes) {
    if (typeof input === "number" && input === -1) {
        // a distractor picked from a choice list: every wrong choice needs a friendly reason
        const a = q.answer;
        if (a.kind !== "choice") {
            fail(name, "expected a choice question");
            continue;
        }
        a.choices.forEach((c, i) => {
            if (i === a.correct) return;
            const v = check(q, i);
            if (v.ok || !v.hint) fail(name, `choice ${c.text} not rejected with a hint`);
            else rejected++;
        });
        continue;
    }
    if (q.answer.kind === "number" && typeof input === "number" && input === 0 && name.startsWith("numerator")) {
        reject(q, q.answer.value + 1, name);
        continue;
    }
    if (name.startsWith("recipe")) {
        const total = Number(q.prompt.match(/needs (\d+)/)![1]);
        const v = check(q, total);
        if (v.ok || !/whole recipe/.test(v.hint ?? "")) fail(name, `hint was "${v.hint}"`);
        else rejected++;
        continue;
    }
    // for choice questions, "0" means pick the first WRONG choice
    let pick = input;
    if (q.answer.kind === "choice" && typeof input === "number") {
        const a = q.answer;
        // these questions have exactly one wrong choice, which is the mistake named in the test
        pick = a.choices.findIndex((_, i) => i !== a.correct);
    }
    const v = check(q, pick);
    if (v.ok) fail(name, "mistake accepted");
    else if (!hint.test(v.hint ?? "")) fail(name, `hint was "${v.hint}"`);
    else rejected++;
}
eq("rejected at least 30 wrong answers", rejected >= 30, true);

// the mistake "bigger bottom number means bigger fraction" gets exactly the wrong pick
{
    const q = find("cmpUnit", 1, (q) => q.prompt.includes("1/3") && q.prompt.includes("1/4"));
    if (q.answer.kind === "choice") {
        const wrong = q.answer.choices.findIndex((c) => c.text === "1/4");
        eq("1/3 is the bigger one", q.answer.choices[q.answer.correct].text, "1/3");
        eq("1/4 rejected", check(q, wrong).ok, false);
        eq("1/3 accepted", check(q, q.answer.correct).ok, true);
    }
}

// ---------- 5. levels ----------
eq("worlds", WORLDS.length, 6);
eq("levels", LEVELS.length, 30);
eq("level ids unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
let rounds = 0;
let roundQuestions = 0;
for (const w of WORLDS) {
    if (w.levels.length !== 5) fail(w.id, "needs 5 levels");
    for (const l of [...w.levels, practiceLevel(w)]) {
        if (!l.title || l.gens.length === 0) fail(l.id, "empty level");
        for (const [g, d] of l.gens) {
            if (!GENERATORS[g]) fail(l.id, `unknown generator ${g}`);
            else if (!DIFFICULTIES[g].includes(d)) fail(l.id, `${g} has no difficulty ${d}`);
        }
        for (let seed = 1; seed <= 40; seed++) {
            const qs = makeRound(l, seed);
            rounds++;
            eq(`${l.id}-length`, qs.length, ROUND_LENGTH);
            eq(`${l.id}-seeded`, makeRound(l, seed).map((q) => q.prompt), qs.map((q) => q.prompt));
            for (const q of qs) {
                roundQuestions++;
                if (!check(q, solve(q)).ok) fail(l.id, `unsolvable: ${q.prompt}`);
                if (check(q, startInput(q)).ok) fail(l.id, `solved at the start: ${q.prompt}`);
                for (const den of q.meta.dens) if (den > levelMaxDen(l)) fail(l.id, `bottom number ${den} above the level limit ${levelMaxDen(l)}`);
            }
            for (const [g] of l.gens) if (qs.length >= l.gens.length && !qs.some((q) => q.gen === g)) fail(l.id, `${g} never asked in a round`);
            if (new Set(qs.map((q) => q.prompt + JSON.stringify([q.visual ?? null, q.answer]))).size < qs.length - 2) fail(l.id, "too many repeats in one round");
        }
    }
}
// early levels only use small bottom numbers
for (const l of WORLDS[0].levels.slice(0, 4)) if (levelMaxDen(l) > 4) fail(l.id, "early level goes above 4ths");
// the older-kids content comes last
eq("different bottoms is the last add level", WORLDS[4].levels[4].gens.some(([g]) => g === "addDiff"), true);

// ---------- 6. sounds ----------
for (const [name, notes] of Object.entries(NOTES)) {
    if (notes.length === 0 || notes.some((n) => n.vol > 0.15 || n.len > 0.6 || n.hz < 100 || n.hz > 4000)) fail("sound", `${name} is too loud, long or odd`);
}

if (failed) {
    for (const [w, m] of problems) console.log(`✗ ${w}: ${m}`);
    console.log(`${failed} problem${failed === 1 ? "" : "s"} in ${problems.size} place${problems.size === 1 ? "" : "s"}`);
    process.exit(1);
}
console.log(
    `all good: ${arithCases} random fraction pairs match brute force (add, subtract, compare, simplify, equal, mixed), ${sliceCases} pizza cuts checked, ` +
        `${questions} questions from ${Object.keys(GENERATORS).length} generators (${combos} generator levels, ${kinds.size} answer types) are solvable and not solved at the start, ` +
        `${LEVELS.length} levels in ${WORLDS.length} worlds make ${rounds} rounds (${roundQuestions} questions) that are all solvable, ${rejected} wrong answers rejected with a hint`,
);
