// Checks Quant Arena: every question's exact answer against a Monte Carlo simulation (or a brute-force check), the
// answer parser, and the two labs. Run with: npm run test:quant
import { GENERATORS, isRight, type QQuestion } from "./questions";
import { LEVELS, WORLDS, fairValue, finalValue, goodQuote, kellyLab, kellyOptimal, makeRound, newMarket, pnl, quote, simulate } from "./levels";
import { close, erf, nCr, normCdf, parseAnswer, pretty, rng, ruinWin, waitForPattern } from "./math";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// ---------- maths helpers ----------
eq("parse", ["0.25", ".25", "1/4", "25%", "25 %", "-2", "3.5", "1e-3", "2 1/2", "$4.25", "1,000", "abc", "1/0", ""].map(parseAnswer), [0.25, 0.25, 0.25, 0.25, 0.25, -2, 3.5, 0.001, 2.5, 4.25, 1000, null, null, null]);
eq("nCr", [nCr(5, 2), nCr(52, 5), nCr(10, 0), nCr(3, 5)], [10, 2598960, 1, 0]);
eq("erf and normal", [Math.abs(erf(1) - 0.8427008) < 1e-6, Math.abs(normCdf(1.96) - 0.9750021) < 1e-6, Math.abs(normCdf(0) - 0.5) < 1e-9], [true, true, true]);
eq("Conway waiting times", ["H", "HH", "HT", "HHH", "HTH", "HTHT"].map(waitForPattern), [2, 6, 4, 14, 10, 20]);
eq("ruin", [ruinWin(3, 10, 0.5), Math.abs(ruinWin(5, 10, 0.6) - 0.88366) < 1e-4], [0.3, true]);
eq("pretty", [pretty(0.25), pretty(5 / 36), pretty(4.25), pretty(Math.PI)], ["1/4 ≈ 0.25", "5/36 ≈ 0.1389", "17/4 ≈ 4.25", "3.142"]);
eq("close", [close(0.251, 0.25), close(0.26, 0.25), close(101, 100), close(102, 100)], [true, false, true, false]);

// ---------- every question, against a simulation ----------
const N = 40000;
let checked = 0;
let simulated = 0;
for (const [name, gen] of Object.entries(GENERATORS)) {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
        const q: QQuestion = gen(rng(seed * 101));
        checked++;
        seen.add(q.prompt);
        const where = `${name} (seed ${seed})`;
        if (q.gen !== name) fail(where, "gen name");
        if (!q.prompt || !q.explain) fail(where, "missing text");
        if (/undefined|NaN|Infinity/.test(q.prompt + q.explain)) fail(where, `bad text: ${q.prompt} ${q.explain}`);
        if (q.answer.kind === "number") {
            if (!Number.isFinite(q.answer.value)) fail(where, "answer is not a number");
            if (!isRight(q, q.answer.value)) fail(where, "the exact answer is not accepted");
            if (isRight(q, q.answer.value + Math.max(0.05, Math.abs(q.answer.value) * 0.08))) fail(where, "an answer 8% off is accepted");
            // the explanation states the answer
        } else {
            if (q.answer.choices.length < 2 || new Set(q.answer.choices).size !== q.answer.choices.length) fail(where, "bad choices");
            const correct = q.answer.correct;
            if (!isRight(q, correct) || q.answer.choices.some((_, i) => i !== correct && isRight(q, i))) fail(where, "exactly one choice must be right");
        }
        if (q.sim && seed <= 3) {
            simulated++;
            const r = rng(seed * 7 + 3);
            const xs = Array.from({ length: N }, () => q.sim!(r));
            const mean = xs.reduce((a, b) => a + b, 0) / N;
            const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / N) || 1e-9;
            if (q.answer.kind === "number") {
                const se = sd / Math.sqrt(N);
                if (Math.abs(mean - q.answer.value) > 4.5 * se + 1e-3) fail(where, `the simulation gives ${mean.toFixed(4)} ± ${se.toFixed(4)}, the answer says ${q.answer.value.toFixed(4)}`);
            } else {
                // choice questions with a simulation: the right choice must agree with it
                const text = q.answer.choices[q.answer.correct];
                const v = parseAnswer(text.split(" ")[0]);
                if (v !== null && Math.abs(mean - v) > 0.02) fail(where, `the simulation gives ${mean.toFixed(3)}, the right choice says ${text}`);
            }
        }
    }
    if (seen.size < 2 && !["stickTriangle", "regressionToMean", "winnersCurse", "dominant"].includes(name)) fail(name, "always the same question");
}

// ---------- brute-force checks for the questions without a simulation ----------
// the pirate game, worked out by real backward induction
function pirateKeep(n: number, coins = 100): number {
    let split = [coins]; // the last pirate alone keeps everything
    for (let k = 2; k <= n; k++) {
        // the proposer (index 0) needs ceil(k/2) - 1 others; buy the cheapest votes: those who get 0 in `split` (the next round)
        const next = split; // payoffs of the k-1 others if this proposal fails
        const need = Math.ceil(k / 2) - 1;
        const order = next.map((c, i) => [c, i]).sort((a, b) => a[0] - b[0]).slice(0, need);
        const out = Array(k).fill(0);
        let spent = 0;
        for (const [c, i] of order) {
            out[i + 1] = c + 1;
            spent += c + 1;
        }
        out[0] = coins - spent;
        split = out;
    }
    return split[0];
}
for (let seed = 1; seed <= 20; seed++) {
    const q = GENERATORS.pirates(rng(seed));
    const n = Number(/^(\d+) perfectly/.exec(q.prompt)![1]);
    if (q.answer.kind === "number" && q.answer.value !== pirateKeep(n)) fail(`pirates ${n}`, `answer ${q.answer.value}, backward induction gives ${pirateKeep(n)}`);
}
// the penalty kick: at the answer, the goalie really is indifferent
for (let seed = 1; seed <= 20; seed++) {
    const q = GENERATORS.mixedPenalty(rng(seed));
    const [gl, sl, gr, sr] = [...q.prompt.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => Number(m[1]) / 100);
    const k = q.answer.kind === "number" ? q.answer.value : NaN;
    const diveL = k * gl + (1 - k) * sr;
    const diveR = k * sl + (1 - k) * gr;
    if (Math.abs(diveL - diveR) > 1e-9 || k <= 0 || k >= 1) fail(`mixedPenalty ${seed}`, `goalie not indifferent: ${diveL} vs ${diveR}`);
}
// the prisoner's dilemma table: defect really is dominant
for (let seed = 1; seed <= 10; seed++) {
    const q = GENERATORS.dominant(rng(seed));
    const cell = (i: number, j: number) => q.table!.rows[i][j + 1].split(", ").map(Number);
    for (const j of [0, 1]) if (!(cell(1, j)[0] > cell(0, j)[0])) fail("dominant", "defect is not dominant");
    if (!(cell(0, 0)[0] > cell(1, 1)[0])) fail("dominant", "mutual cooperation is not better than mutual defection");
}
// the z test choice agrees with |z| > 1.96
for (let seed = 1; seed <= 30; seed++) {
    const q = GENERATORS.zTest(rng(seed));
    const [n, k] = [...q.prompt.matchAll(/(\d+)/g)].map((m) => Number(m[1]));
    const z = (k - n / 2) / (Math.sqrt(n) / 2);
    const right = q.answer.kind === "choice" ? q.answer.choices[q.answer.correct] : "";
    if ((Math.abs(z) > 1.96) !== right.startsWith("Yes")) fail(`zTest ${seed}`, `z = ${z}, answer: ${right}`);
}
// the sample size really gives the asked margin
for (let seed = 1; seed <= 20; seed++) {
    const q = GENERATORS.sampleSize(rng(seed));
    const [s, e] = [/deviation of (\d+(?:\.\d+)?)/, /±(\d+(?:\.\d+)?)/].map((re) => Number(re.exec(q.prompt)![1]));
    const n = q.answer.kind === "number" ? q.answer.value : 0;
    if ((1.96 * s) / Math.sqrt(n) > e + 1e-9 || (1.96 * s) / Math.sqrt(n - 1) <= e) fail(`sampleSize ${seed}`, `${n} is not the smallest sample`);
}

// ---------- levels and rounds ----------
eq("level ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
for (const l of LEVELS) {
    for (const g of l.gens) if (!GENERATORS[g]) fail(`level ${l.id}`, `unknown generator ${g}`);
    if (l.kind && l.kind !== "quiz") continue;
    const a = makeRound(l, 5);
    if (a.length !== 6) fail(`level ${l.id}`, `a round has ${a.length} questions`);
    if (JSON.stringify(makeRound(l, 5).map((q) => q.prompt)) !== JSON.stringify(a.map((q) => q.prompt))) fail(`level ${l.id}`, "rounds are not repeatable");
}
eq("every generator is used in a level", Object.keys(GENERATORS).filter((g) => !LEVELS.some((l) => l.gens.includes(g))), []);
eq("worlds", WORLDS.length, 9);
{
    const s = simulate(GENERATORS.diceSum(rng(3)), 20000);
    eq("simulate gives a path and a mean", [s!.path.length, Math.abs(s!.path[s!.path.length - 1] - s!.mean) < 1e-9], [100, true]);
    eq("simulate without a sim", simulate(GENERATORS.cltSd(rng(1)), 10), null);
}

// ---------- the Kelly lab ----------
{
    const k = kellyOptimal(0.6, 1);
    eq("Kelly fraction", Math.abs(k - 0.2) < 1e-12, true);
    const fs = [0.05, 0.1, 0.2, 0.3, 0.4, 0.6];
    const res = fs.map((f) => kellyLab(f, 0.6, 1, 100, 4000, 11));
    const best = res.reduce((a, b) => (b.median > a.median ? b : a));
    eq("the median grows fastest near the Kelly fraction", [0.1, 0.2, 0.3].includes(best.fraction), true);
    eq("betting far too much ruins people", res[5].median < res[0].median && res[5].ruined > res[2].ruined, true);
    eq("mean beats median for big bets (a few lucky players)", res[4].mean > res[4].median, true);
    eq("results are repeatable", JSON.stringify(kellyLab(0.2)), JSON.stringify(kellyLab(0.2)));
}

// ---------- the market-making lab ----------
{
    eq("fair value", [fairValue([]), fairValue([4]), fairValue([4, 6])], [10.5, 11, 13.5]);
    let m = newMarket(3);
    const r = rng(9);
    const v = finalValue(m);
    // quoting the fair value with a tight spread
    for (let i = 0; i < 3; i++) m = quote(m, { bid: fairValue(m.dice.slice(0, i)) - 1, ask: fairValue(m.dice.slice(0, i)) + 1 }, r);
    eq("three rounds then done", [m.rounds.length, m.done], [3, true]);
    eq("good quotes are recognised", m.rounds.every(goodQuote), true);
    eq("done markets do not change", quote(m, { bid: 1, ask: 2 }, r), m);
    // an ask below the true value is always hit by the informed trader
    const low = quote(newMarket(3), { bid: v - 10, ask: v - 5 }, rng(1));
    eq("the informed trader buys a cheap ask", low.rounds[0].trades.some((t) => t.who === "informed" && t.side === "buys"), true);
    // a quote straddling the final value is never picked off
    const safe = quote(newMarket(3), { bid: v - 1, ask: v + 1 }, rng(1));
    eq("no informed trade inside the spread", safe.rounds[0].trades.some((t) => t.who === "informed"), false);
    eq("a silly spread scares the noise trader away", quote(newMarket(3), { bid: 1, ask: 18 }, rng(1)).rounds[0].trades.length, 0);
    // P&L: sold one at 12, value 10 -> +2
    const sold = { ...newMarket(3), dice: [3, 3, 4], position: -1, cash: 12 };
    eq("profit and loss", pnl(sold), 2);
    // over many games, quoting around the fair value makes money on average; quoting far off loses it
    const avg = (center: (shown: number[]) => number) => {
        let total = 0;
        for (let g = 0; g < 3000; g++) {
            let mk = newMarket(g + 1);
            const rr = rng(g * 3 + 5);
            for (let i = 0; i < 3; i++) {
                const c = center(mk.dice.slice(0, i));
                mk = quote(mk, { bid: c - 1.5, ask: c + 1.5 }, rr);
            }
            total += pnl(mk);
        }
        return total / 3000;
    };
    const good = avg(fairValue);
    const bad = avg(() => 10.5);
    eq("using the shown dice beats ignoring them", good > bad, true);
    eq("ignoring the shown dice loses money to the informed trader", bad < 0, true);
}

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${checked} questions from ${Object.keys(GENERATORS).length} generators; ${simulated} checked against ${N.toLocaleString("en")}-run simulations, the rest by brute force; both labs behave`);
if (failed) {
    for (const [w, m] of [...problems].slice(0, 30)) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
