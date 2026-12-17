// Checks every Pattern Planet generator with thousands of random questions. For each one the test works out the rule
// again by itself (a repeating group, the same step, one more side...) and makes sure there is exactly one right answer.
// Run with: npm run test:patterns
import { GENERATORS, SHAPE_NAMES, rng, tileName, type PQuestion, type Tile } from "./generators";
import { LEVELS, ROUND_LENGTH, WORLDS, makeRound } from "./levels";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const key = (t: Tile) => JSON.stringify(t);
const nums = (ts: Tile[]) => ts.map((t) => (t.t === "num" ? t.v : t.t === "blocks" ? t.n : NaN));

/** Does the list repeat with this period? */
const periodic = (xs: string[], p: number) => xs.every((x, i) => x === xs[i % p]);

function checkCommon(name: string, d: number, q: PQuestion, tag: string) {
    const where = `${name} d${d}`;
    if (q.gen !== name) fail(where, `gen says ${q.gen}`);
    if (!q.prompt || !q.explain) fail(where, "missing text");
    if (q.choices.length !== 4 && q.kind !== "odd") fail(where, `${q.choices.length} choices`);
    if (new Set(q.choices.map(key)).size !== q.choices.length) fail(where, `repeated choices: ${tag}`);
    if (!(q.correct >= 0 && q.correct < q.choices.length)) fail(where, "correct is not an index");
    if (q.sequence.some((t) => t.t === "poly" && !(t.sides === 0 || (t.sides >= 3 && t.sides <= 10)))) fail(where, "a shape with an impossible number of sides");
    if (q.kind === "pattern") {
        const gaps = q.sequence.filter((t) => t.t === "gap").length;
        if (gaps !== 1) fail(where, `${gaps} gaps in ${tag}`);
        if (!q.full || q.full.length !== q.sequence.length) fail(where, "full is missing or has the wrong length");
    } else if (q.sequence.some((t) => t.t === "gap")) fail(where, "a gap in a question that has none");
}

const SPECIFIC: Record<string, (q: PQuestion, d: number) => string | null> = {
    // a repeating group, shown at least twice, with only one way to continue
    repeatColours: (q) => repeatCheck(q),
    repeatShapes: (q) => repeatCheck(q),
    repeatPictures: (q) => repeatCheck(q),
    rotate: (q) => {
        const f = q.full!;
        if (f.some((t) => t.t !== "arrow")) return "not arrows";
        const turns = f.slice(1).map((t, i) => (((t as { deg: number }).deg - (f[i] as { deg: number }).deg) % 360 + 360) % 360);
        if (new Set(turns).size !== 1 || ![90, 270].includes(turns[0])) return `turns ${turns}`;
        return q.choices[q.correct].t === "arrow" && key(q.choices[q.correct]) === key(f[f.length - 1]) ? null : "wrong answer";
    },
    countBy: (q) => stepCheck(q),
    missingNumber: (q) => stepCheck(q),
    blocksGrow: (q) => {
        const f = nums(q.full!);
        const diffs = f.slice(1).map((v, i) => v - f[i]);
        if (new Set(diffs).size !== 1 || diffs[0] < 1 || diffs[0] > 3) return `steps ${diffs}`;
        const want = f[f.length - 1];
        const c = q.choices[q.correct];
        return c.t === "num" && c.v === want && q.choices.every((x) => x.t === "num") ? null : "wrong answer";
    },
    letters: (q) => {
        const codes = q.full!.map((t) => (t.t === "text" ? t.v.charCodeAt(0) : NaN));
        const diffs = codes.slice(1).map((v, i) => v - codes[i]);
        if (new Set(diffs).size !== 1 || Math.abs(diffs[0]) < 1 || Math.abs(diffs[0]) > 3) return `steps ${diffs}`;
        if (codes.some((c) => c < 65 || c > 90)) return "left the alphabet";
        const a = q.choices[q.correct];
        return a.t === "text" && a.v.charCodeAt(0) === codes[codes.length - 1] ? null : "wrong answer";
    },
    growingGap: (q) => {
        const f = nums(q.full!);
        const d1 = f.slice(1).map((v, i) => v - f[i]);
        const d2 = d1.slice(1).map((v, i) => v - d1[i]);
        const ratio = f.slice(1).map((v, i) => v / f[i]);
        const isStepsGrow = new Set(d2).size === 1 && d2[0] >= 1;
        const isMultiply = new Set(ratio).size === 1 && ratio[0] >= 2 && Number.isInteger(ratio[0]);
        const isSquare = f.every((v) => Number.isInteger(Math.sqrt(v))) && new Set(f.slice(1).map((v, i) => Math.sqrt(v) - Math.sqrt(f[i]))).size === 1;
        const isFib = f.length >= 4 && f.slice(2).every((v, i) => v === f[i] + f[i + 1]);
        if (!(isStepsGrow || isMultiply || isSquare || isFib)) return `no known rule: ${f}`;
        const a = q.choices[q.correct];
        return a.t === "num" && a.v === f[f.length - 1] ? null : "wrong answer";
    },
    polygonNext: (q) => {
        const f = q.full!;
        if (f.some((t) => t.t !== "poly")) return "not shapes";
        const sides = f.map((t) => (t as { sides: number }).sides);
        const diffs = sides.slice(1).map((v, i) => v - sides[i]);
        if (new Set(diffs).size !== 1 || Math.abs(diffs[0]) !== 1) return `sides ${sides}`;
        if (sides.some((s) => s < 3 || s > 10)) return `sides out of range: ${sides}`;
        if (new Set(f.map((t) => (t as { color: string }).color)).size !== 1) return "colours differ";
        const a = q.choices[q.correct];
        return a.t === "poly" && a.sides === sides[sides.length - 1] && q.choices.every((c) => c.t === "poly") ? null : "wrong answer";
    },
    shapeNames: (q) => {
        const s = q.sequence[0];
        if (q.sequence.length !== 1 || s.t !== "poly" || s.sides < 3) return "should show one shape";
        const a = q.choices[q.correct];
        if (q.prompt.startsWith("How many")) return a.t === "num" && a.v === s.sides ? null : "wrong number of sides";
        return a.t === "text" && a.v === SHAPE_NAMES[s.sides] && q.choices.every((c) => c.t === "text" && Object.values(SHAPE_NAMES).includes(c.v)) ? null : "wrong name";
    },
    oddOneOut: (q) => {
        if (q.choices.length !== q.sequence.length || q.sequence.some((t, i) => key(t) !== key(q.choices[i]))) return "the choices are the shown items";
        if (q.sequence[0].t === "emoji") {
            const cats = [["🍎", "🍌", "🍇", "🍓", "🍊"], ["🐶", "🐱", "🐰", "🐸", "🐵"], ["🚗", "🚲", "🚌", "✈️", "🚂"], ["⭐", "🌙", "☀️", "☁️", "🌈"]];
            const cat = (t: Tile) => cats.findIndex((c) => t.t === "emoji" && c.includes(t.v));
            const counts = new Map<number, number>();
            q.sequence.forEach((t) => counts.set(cat(t), (counts.get(cat(t)) ?? 0) + 1));
            const odd = q.sequence.findIndex((t) => counts.get(cat(t)) === 1);
            return [...counts.values()].sort().join() === "1,3" && odd === q.correct ? null : "not exactly one odd picture";
        }
        const v = nums(q.sequence);
        const fits = (skip: number) => {
            const pts = v.map((y, i) => [i, y]).filter(([i]) => i !== skip);
            const [[x0, y0], [x1, y1], [x2, y2]] = pts;
            return (y1 - y0) * (x2 - x0) === (y2 - y0) * (x1 - x0);
        };
        const odds = [0, 1, 2, 3].filter(fits);
        return odds.length === 1 && odds[0] === q.correct ? null : `odd positions ${odds}, answer ${q.correct}`;
    },
};

function repeatCheck(q: PQuestion): string | null {
    const f = (q.full ?? []).map(key);
    const shown = f.slice(0, -1);
    const periods = [2, 3, 4].filter((p) => periodic(f, p));
    if (!periods.length) return "no repeating group of 2 to 4";
    const p = Math.min(...periods);
    if (shown.length < 2 * p) return `the group (${p}) is not shown twice (${shown.length} shown)`;
    // every group length that fits what is shown must give the same next item
    const preds = new Set<string>();
    for (let g = 2; g * 2 <= shown.length; g++) if (periodic(shown, g)) preds.add(shown[(shown.length) % g]);
    if (preds.size !== 1) return `more than one way to continue: ${[...preds]}`;
    return key(q.choices[q.correct]) === f[f.length - 1] ? null : "wrong answer";
}

function stepCheck(q: PQuestion): string | null {
    const f = nums(q.full!);
    if (f.some((v) => !Number.isInteger(v) || v < 0)) return `bad numbers ${f}`;
    const diffs = f.slice(1).map((v, i) => v - f[i]);
    if (new Set(diffs).size !== 1 || diffs[0] === 0) return `steps differ: ${diffs}`;
    const gap = q.sequence.findIndex((t) => t.t === "gap");
    const want = f[gap];
    const a = q.choices[q.correct];
    if (!(a.t === "num" && a.v === want)) return "wrong answer";
    if (q.choices.some((c) => c.t !== "num")) return "choices are not numbers";
    return null;
}

// ---------- every generator, many seeds, every difficulty ----------
const DIFFS: Record<string, number[]> = { repeatColours: [1, 2, 3], repeatShapes: [1, 2, 3], repeatPictures: [1, 2, 3], rotate: [1, 2, 3], countBy: [1, 2, 3], missingNumber: [1, 2, 3], growingGap: [1, 2, 3], blocksGrow: [1, 2, 3], letters: [1, 2, 3], polygonNext: [1, 2, 3], shapeNames: [1, 2], oddOneOut: [1, 2, 3] };
let total = 0;
for (const [name, gen] of Object.entries(GENERATORS)) {
    const seen = new Set<string>();
    const positions = [0, 0, 0, 0];
    for (const d of DIFFS[name]) {
        for (let seed = 1; seed <= 400; seed++) {
            let q: PQuestion;
            try {
                q = gen(rng(seed * 31 + d), d);
            } catch (e) {
                fail(`${name} d${d}`, `seed ${seed} threw: ${e}`);
                continue;
            }
            total++;
            checkCommon(name, d, q, `seed ${seed}`);
            const why = SPECIFIC[name](q, d);
            if (why) fail(`${name} d${d}`, `seed ${seed}: ${why}`);
            seen.add(key(q.sequence as unknown as Tile));
            if (q.choices.length === 4) positions[q.correct]++;
            const again = gen(rng(seed * 31 + d), d);
            if (JSON.stringify(again) !== JSON.stringify(q)) fail(`${name} d${d}`, "the same seed gave a different question");
        }
    }
    if (seen.size < 12) fail(name, `only ${seen.size} different questions`);
    const n = positions.reduce((a, b) => a + b, 0);
    if (n > 100 && positions.some((p) => p < n * 0.15)) fail(name, `the right answer is not spread over the places: ${positions}`);
}

// ---------- the examples a parent would try ----------
{
    const sides = [3, 4, 5];
    const polyNext = Array.from({ length: 400 }, (_, i) => GENERATORS.polygonNext(rng(i + 5), 1)).find((q) => q.sequence.slice(0, 3).every((t, i) => t.t === "poly" && t.sides === sides[i]));
    if (!polyNext) fail("polygonNext", "triangle, square, pentagon never appears at difficulty 1");
    else {
        const a = polyNext.choices[polyNext.correct];
        if (!(a.t === "poly" && a.sides === 6)) fail("polygonNext", "after triangle, square, pentagon the answer must be the hexagon");
        if (!polyNext.explain.includes("hexagon")) fail("polygonNext", "the explanation does not say hexagon");
    }
    const counting = Array.from({ length: 200 }, (_, i) => GENERATORS.countBy(rng(i + 1), 1)).find((q) => nums(q.sequence).slice(0, 3).join() === "1,2,3");
    if (!counting) fail("countBy", "1, 2, 3 never appears at difficulty 1");
    else if (nums([counting.choices[counting.correct]])[0] !== 4) fail("countBy", "after 1, 2, 3 comes 4");
}
eq("tile names", [tileName({ t: "poly", sides: 6, color: "#ef4444" }), tileName({ t: "arrow", deg: 90 }), tileName({ t: "dot", color: "#3b82f6" })], ["red hexagon", "right", "blue"]);
function eq(name: string, got: unknown, want: unknown) {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

// ---------- the levels ----------
eq("level ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
for (const w of WORLDS) if (w.levels.length < 3) fail("worlds", `${w.id} has fewer than 3 levels`);
for (const level of LEVELS) {
    for (const [g, d] of level.gens) if (!GENERATORS[g] || !DIFFS[g]?.includes(d)) fail(`level ${level.id}`, `unknown generator ${g} at ${d}`);
    for (let seed = 1; seed <= 60; seed++) {
        const round = makeRound(level, seed);
        if (round.length !== ROUND_LENGTH) fail(`level ${level.id}`, `a round has ${round.length} questions`);
        const keys = round.map((q) => JSON.stringify([q.sequence, q.choices]));
        if (new Set(keys).size !== keys.length) fail(`level ${level.id}`, "a question repeats inside a round");
        if (JSON.stringify(makeRound(level, seed)) !== JSON.stringify(round)) fail(`level ${level.id}`, "a round is not repeatable");
    }
}

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${total} questions from ${Object.keys(GENERATORS).length} generators checked against their own rules; ${LEVELS.length} levels in ${WORLDS.length} worlds`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
