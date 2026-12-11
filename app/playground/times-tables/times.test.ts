// Checks Times Tables: every generated question against plain arithmetic, levels only ask their own tables,
// the Leitner scheduler (simulated), the turn-it-around pictures, and every level (solvable, not solved at the start).
// Run with: npm run test:times
import { TABLE_ORDER, allFactIds, buildQuestion, checkAnswer, choicesFor, factId, makeRng, poolFor, type Question } from "./facts";
import { INTERVALS, MASTERED_BOX, SLOW_MS, emptyDeck, isMastered, pickNext, record, review, type Deck } from "./leitner";
import { LEVELS, WORLDS, nextQuestion, solved, startRun, starsFor, submit } from "./levels";
import { arrayCells, digitSum, exampleFor, fingerTrick, hopPoints, patternFor, turnArray } from "./lessons";
import { STICKERS, stickersEarned, tableMastered } from "./rewards";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ok = (name: string, cond: boolean, msg = "failed") => {
    if (!cond) fail(name, msg);
};

// ---------- questions: read the prompt back and check it with plain arithmetic ----------
let questionsChecked = 0;
function readPrompt(q: Question): number | null {
    const mul = q.prompt.match(/^(\d+) × (\d+) = \?$/);
    if (mul) return Number(mul[1]) * Number(mul[2]);
    const div = q.prompt.match(/^(\d+) ÷ (\d+) = \?$/);
    if (div) return Number(div[1]) % Number(div[2]) === 0 ? Number(div[1]) / Number(div[2]) : null;
    const left = q.prompt.match(/^(\d+) × \? = (\d+)$/); // 3 × ? = 21
    if (left) return Number(left[2]) % Number(left[1]) === 0 ? Number(left[2]) / Number(left[1]) : null;
    const right = q.prompt.match(/^\? × (\d+) = (\d+)$/);
    if (right) return Number(right[2]) % Number(right[1]) === 0 ? Number(right[2]) / Number(right[1]) : null;
    return null;
}
for (const level of LEVELS) {
    const rng = makeRng(level.id.length * 7919);
    let deck: Deck = emptyDeck();
    let last: string | undefined;
    for (let i = 0; i < 120; i++) {
        const q = nextQuestion(level, deck, rng, last);
        questionsChecked++;
        const where = `${level.id}: ${q.prompt}`;
        eq(where + " (answer)", readPrompt(q), q.answer);
        ok(where + " (product)", q.product === q.table * q.other && q.product === q.a * q.b, "product wrong");
        ok(where + " (own table)", level.tables.includes(q.table), `table ${q.table} not in ${level.tables}`);
        ok(where + " (table is a factor)", q.a === q.table || q.b === q.table, "table not shown");
        ok(where + " (range)", q.other >= 1 && q.other <= (level.elevenTo9 && q.table === 11 ? 9 : 12), `other ${q.other}`);
        ok(where + " (id)", q.id === factId(q.table, q.other));
        if (q.kind === "div") {
            ok(where + " (division is exact)", q.product % q.table === 0 && q.answer * q.table === q.product);
            ok(where + " (story)", q.story.includes(`${q.product} shared into ${q.table}`));
        }
        if (q.kind === "missing") ok(where + " (hole)", q.prompt.includes("?") && q.prompt.endsWith(String(q.product)));
        if (level.kind === "missing") eq(where + " kind", q.kind, "missing");
        if (level.kind === "divide") eq(where + " kind", q.kind, "div");
        if (level.kind === "race" || level.kind === "learn") eq(where + " kind", q.kind, "mul");
        const ch = choicesFor(q, rng);
        eq(where + " (4 distinct choices)", new Set(ch).size, 4);
        ok(where + " (choices hold the answer)", ch.includes(q.answer));
        ok(where + " (choices not negative)", ch.every((n) => n >= 0 && Number.isInteger(n)));
        deck = record(deck, q.id, true, null);
        last = q.id;
    }
}
// every one of the 144 ordered products, built directly
let built = 0;
for (let a = 1; a <= 12; a++)
    for (let b = 1; b <= 12; b++) {
        const q = buildQuestion("mul", { table: a, other: b }, false);
        eq(`${a}×${b}`, q.answer, a * b);
        const d = buildQuestion("div", { table: a, other: b }, false);
        eq(`${a * b}÷${a}`, d.answer, b);
        built++;
    }
eq("78 different facts", allFactIds().length, 78);
eq("facts are shared both ways", factId(3, 4), factId(4, 3));

// ---------- wrong answers are rejected ----------
let wrongRejected = 0;
{
    const q = buildQuestion("mul", { table: 7, other: 8 }, false);
    for (const w of [54, 49, 63, 15, 78, 0, -56, 56.5, NaN, 560, 65, 48]) {
        ok(`reject ${w}`, !checkAnswer(q, w));
        wrongRejected++;
    }
    ok("accept 56", checkAnswer(q, 56));
    const d = buildQuestion("div", { table: 3, other: 7 }, false);
    ok("21 ÷ 3 is 7", checkAnswer(d, 7));
    for (const w of [3, 6, 8, 21, 24]) {
        ok(`21÷3 reject ${w}`, !checkAnswer(d, w));
        wrongRejected++;
    }
    const m = buildQuestion("missing", { table: 3, other: 7 }, false, "b");
    eq("missing prompt", m.prompt, "3 × ? = 21");
    eq("missing answer", m.answer, 7);
}

// ---------- levels ----------
eq("30 levels", LEVELS.length, 30);
eq("5 worlds", WORLDS.length, 5);
eq("ids unique", new Set(LEVELS.map((l) => l.id)).size, 30);
eq("friendly order of tables", LEVELS.filter((l) => l.kind === "learn").map((l) => l.tables[0]), [1, 10, 2, 5, 11, 3, 4, 9, 6, 8, 7, 12]);
eq("table order constant", TABLE_ORDER, [1, 10, 2, 5, 11, 3, 4, 9, 6, 8, 7, 12]);
for (let w = 0; w < WORLDS.length; w++) ok(`world ${w} has levels`, LEVELS.some((l) => l.world === w));
for (const level of LEVELS) {
    ok(`${level.id} not solved at the start`, !solved(startRun(level)));
    eq(`${level.id} no stars at the start`, starsFor(startRun(level)), 0);
    ok(`${level.id} pool`, poolFor(level.tables, level.elevenTo9).length >= 9, "too few facts");
    // solve it with the right answers
    const rng = makeRng(99);
    let run = startRun(level);
    let deck = emptyDeck();
    let steps = 0;
    while (!solved(run) && steps < 100) {
        const q = nextQuestion(level, deck, rng);
        // a wrong answer first: rejected, nothing moves
        const before = run.done;
        const bad = submit(run, q, q.answer + 1);
        ok(`${level.id} wrong rejected`, !bad.correct && bad.run.done === before);
        wrongRejected++;
        const res = submit(run, q, q.answer);
        ok(`${level.id} right accepted`, res.correct && res.run.done === before + 1);
        run = res.run;
        deck = record(deck, q.id, true, null);
        steps++;
    }
    ok(`${level.id} solvable`, solved(run) && steps === level.length, `steps ${steps}`);
    eq(`${level.id} three stars when all right first time`, starsFor(run), 3);
    // a round of only second-try answers still finishes with one star
    let slow = startRun(level);
    for (let i = 0; i < level.length; i++) {
        const q = nextQuestion(level, emptyDeck(), rng);
        slow = submit(submit(slow, q, q.answer + 1).run, q, q.answer).run;
    }
    ok(`${level.id} finishing is worth a star`, solved(slow) && starsFor(slow) === 1);
}
// "learn" levels cover one table, the 11s only to 9
eq("11s stop at 9", Math.max(...poolFor([11], true).map((p) => p.other)), 9);
eq("11s go to 12 when mixed", Math.max(...poolFor([11], false).map((p) => p.other)), 12);

// ---------- Leitner scheduler (simulation) ----------
{
    eq("intervals grow", INTERVALS.every((v, i) => i < 2 || v > INTERVALS[i - 1]), true);
    const right = review({ box: 2, due: 0 }, 10, true, null);
    eq("right moves up one box", right.box, 3);
    eq("wrong goes to box 1", review({ box: 4, due: 0 }, 10, false, null).box, 1);
    ok("wrong comes back sooner than right", review({ box: 3, due: 0 }, 10, false, null).due < right.due);
    eq("a slow answer cannot master a fact", review({ box: 3, due: 0 }, 5, true, SLOW_MS + 1).box, MASTERED_BOX - 1);
    eq("a fast answer can", review({ box: 3, due: 0 }, 5, true, SLOW_MS - 1).box, MASTERED_BOX);
    eq("calm mode has no timer", review({ box: 3, due: 0 }, 5, true, null).box, MASTERED_BOX);
    eq("a slow answer keeps a mastered fact", review({ box: 5, due: 0 }, 5, true, 20000).box, 5);

    // The child never gets the hard facts right the first time, and the others always right.
    const pool = poolFor([3, 4], true); // 3s and 4s: 22 facts
    const hard = new Set(["3x7", "4x7", "3x8"]);
    const rng = makeRng(2024);
    let deck = emptyDeck();
    const asks: Record<string, number> = {};
    const gapsAfterWrong: number[] = [];
    const gapsAfterRight: number[] = [];
    const lastAsk: Record<string, { at: number; wrong: boolean }> = {};
    let prev: string | undefined;
    const TURNS = 600;
    for (let t = 0; t < TURNS; t++) {
        const p = pickNext(pool, deck, rng, prev);
        const id = factId(p.table, p.other);
        asks[id] = (asks[id] ?? 0) + 1;
        const before = lastAsk[id];
        if (before) (before.wrong ? gapsAfterWrong : gapsAfterRight).push(t - before.at);
        const wrong = hard.has(id);
        lastAsk[id] = { at: t, wrong };
        deck = record(deck, id, !wrong, null);
        prev = id;
    }
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
    ok("wrong facts return sooner than right ones", mean(gapsAfterWrong) < mean(gapsAfterRight), `${mean(gapsAfterWrong)} vs ${mean(gapsAfterRight)}`);
    ok("wrong facts return within 6 questions", Math.max(...gapsAfterWrong) <= 6, `max gap ${Math.max(...gapsAfterWrong)}`);
    const hardAsks = [...hard].map((id) => asks[id] ?? 0);
    const easyIds = pool.map((p) => factId(p.table, p.other)).filter((id) => !hard.has(id));
    const easyMean = mean(easyIds.map((id) => asks[id] ?? 0));
    ok("hard facts are asked more often", Math.min(...hardAsks) > easyMean * 3, `hard ${hardAsks} vs easy mean ${easyMean.toFixed(1)}`);
    ok("every easy fact is still asked", easyIds.every((id) => (asks[id] ?? 0) > 0));
    ok("known facts reach the mastered boxes", easyIds.every((id) => isMastered(deck.cards[id])));
    ok("hard facts stay in box 1", [...hard].every((id) => deck.cards[id].box === 1));
    // after one slip, a mastered fact is asked again soon
    let d2: Deck = emptyDeck();
    for (let i = 0; i < 5; i++) d2 = record(d2, "3x4", true, null);
    d2 = record(d2, "3x4", false, null);
    const r2 = makeRng(5);
    const two = poolFor([3], true);
    let sawAgain = -1;
    for (let i = 0; i < 6 && sawAgain < 0; i++) {
        const p = pickNext(two, d2, r2, i === 0 ? undefined : "x");
        const id = factId(p.table, p.other);
        d2 = record(d2, id, true, null);
        if (id === "3x4") sawAgain = i;
    }
    ok("a slipped fact comes back within 6 questions", sawAgain >= 0);
    // new facts first, then overdue first (lowest box)
    const dueDeck: Deck = { tick: 51, cards: { "1x3": { box: 1, due: 40 }, "2x3": { box: 4, due: 10 } } };
    const first = pickNext([{ table: 3, other: 1 }, { table: 3, other: 2 }], dueDeck, makeRng(1));
    eq("overdue low box first", first.other, 1);
}

// ---------- pictures ----------
{
    for (let a = 1; a <= 12; a++)
        for (let b = 1; b <= 12; b++) {
            const cells = arrayCells(a, b);
            const turned = turnArray(cells);
            eq(`${a}×${b} has ${a * b} dots`, cells.length, a * b);
            const want = new Set(arrayCells(b, a).map((c) => `${c.r},${c.c}`));
            const got = new Set(turned.map((c) => `${c.r},${c.c}`));
            eq(`${a}×${b} turned is ${b}×${a}`, [...got].sort(), [...want].sort());
            ok(`${a}×${b} fits inside its rows and columns`, cells.every((c) => c.r < a && c.c < b) && turned.every((c) => c.r < b && c.c < a));
        }
    for (const t of TABLE_ORDER) {
        const ex = exampleFor(t);
        eq(`example ${t}: groups × size`, ex.groups * ex.size, arrayCells(ex.rows, ex.cols).length);
        eq(`example ${t}: hops end at the answer`, ex.hops[ex.hops.length - 1], ex.groups * t);
        eq(`example ${t}: hops start at 0`, ex.hops[0], 0);
        ok(`example ${t}: hops step by ${t}`, ex.hops.every((h, i) => h === i * t));
    }
    eq("hops of 3", hopPoints(3, 4), [0, 3, 6, 9, 12]);
    // patterns
    for (let n = 1; n <= 12; n++) {
        eq(`×10 adds a zero (${n})`, String(n * 10), `${n}0`);
        eq(`×5 ends in 0 or 5 (${n})`, [0, 5].includes((n * 5) % 10), true);
        eq(`×2 doubles (${n})`, n * 2, n + n);
        eq(`×4 is double double (${n})`, n * 4, n * 2 * 2);
    }
    for (let n = 1; n <= 9; n++) {
        const s = String(11 * n);
        eq(`11×${n} repeats the digit`, [s.length, s[0] === s[1]], [2, true]);
    }
    for (let n = 1; n <= 10; n++) {
        eq(`9×${n} digits add to 9`, digitSum(9 * n), 9);
        const f = fingerTrick(n);
        eq(`finger trick ${n}`, f.answer, 9 * n);
        eq(`finger trick ${n} uses all 9 fingers`, f.tens + f.ones, 9);
    }
    // every example sentence in the patterns is a true equation
    for (const t of TABLE_ORDER) {
        const p = patternFor(t);
        ok(`pattern ${t} has a title and lines`, p.title.length > 0 && p.lines.length > 0 && p.examples.length >= 2);
        for (const ex of p.examples) {
            const m = ex.match(/^(\d+) × (\d+) = (\d+)/);
            if (m) eq(`pattern ${t}: ${ex}`, Number(m[1]) * Number(m[2]), Number(m[3]));
            const plus = ex.match(/^(\d+) \+ (\d+) = (\d+)$/);
            if (plus) eq(`pattern ${t}: ${ex}`, Number(plus[1]) + Number(plus[2]), Number(plus[3]));
            const chain = ex.match(/^(\d+) → (\d+) → (\d+)$/);
            if (chain) eq(`pattern ${t}: ${ex}`, [Number(chain[1]) * 2, Number(chain[1]) * 4], [Number(chain[2]), Number(chain[3])]);
        }
    }
    eq("square numbers", Array.from({ length: 12 }, (_, i) => arrayCells(i + 1, i + 1).length), [1, 4, 9, 16, 25, 36, 49, 64, 81, 100, 121, 144]);
}

// ---------- stickers ----------
{
    eq("12 stickers", Object.keys(STICKERS).length, 12);
    let deck: Deck = emptyDeck();
    eq("no stickers at the start", stickersEarned(deck), []);
    for (let m = 1; m <= 9; m++) deck = { ...deck, cards: { ...deck.cards, [factId(11, m)]: { box: 4, due: 0 } } };
    ok("11s sticker needs only up to 11 × 9", tableMastered(deck, 11));
    eq("only the 11s", stickersEarned(deck), [11]);
    let partial: Deck = emptyDeck();
    for (let m = 1; m <= 11; m++) partial = { ...partial, cards: { ...partial.cards, [factId(2, m)]: { box: 5, due: 0 } } };
    ok("the 2s are not done with one fact missing", !tableMastered(partial, 2));
    partial = { ...partial, cards: { ...partial.cards, [factId(2, 12)]: { box: 3, due: 0 } } };
    ok("box 3 is not mastered", !tableMastered(partial, 2));
}

if (failed) {
    for (const [where, msg] of [...problems].slice(0, 30)) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} checks failed`);
    process.exit(1);
}
console.log(
    `all good: ${questionsChecked} generated questions and ${built * 2} built facts are correct, ${LEVELS.length} levels in ${WORLDS.length} worlds only ask their own tables, are solvable and not solved at the start, ${wrongRejected} wrong answers rejected, Leitner simulation brings wrong facts back sooner, arrays turn into their commutative twin`,
);
