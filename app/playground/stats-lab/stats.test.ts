// Checks Stats Lab: the maths against textbook tables and hand-worked examples, the simulations against theory,
// and every level (solvable, not solved at the start, wrong answers rejected). Run with: npm run test:stats
import { boxStats, correlation, iqr, mean, median, modes, ols, outlierIndexes, quantile, sd, skewness, variance } from "./describe";
import { bootstrapCi, bonferroni, chiSquareIndependence, ciMean, coverageRun, familyWiseError, nForPower, noiseTests, peekingRun, permutationTest, powerTwoProp, powerTwoSample, sampleSizeTwoProp, twoPropZ, welch, welchFromSummary } from "./infer";
import { LEVELS, WORLDS } from "./levels";
import { fundWorld, overallRate, simpsonData, surveyWorld } from "./levels-sampling";
import { iceCreamWorld } from "./levels-relations";
import { errorType, practicalCase } from "./levels-tests";
import { betaI, binomCdf, binomPmf, chi2Cdf, chi2Inv, lgamma, normCdf, normInv, normPdf, poissonCdf, poissonPmf, tCdf, tInv, tPdf } from "./math";
import { exponential, gauss, normal, rng } from "./rng";
import { check, startResponse, type Response, type Task } from "./types";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};

// ---------- special functions against tables ----------
near("Φ(1.96)", normCdf(1.96), 0.9750021, 1e-6);
near("Φ(1)", normCdf(1), 0.8413447, 1e-6);
near("Φ(-1)", normCdf(-1), 0.1586553, 1e-6);
near("Φ(0)", normCdf(0), 0.5, 1e-12);
near("Φ(2.576)", normCdf(2.576), 0.995, 1e-4);
near("Φ(-3)", normCdf(-3), 0.0013499, 1e-6);
near("z(0.975)", normInv(0.975), 1.959964, 1e-5);
near("z(0.95)", normInv(0.95), 1.644854, 1e-5);
near("z(0.8)", normInv(0.8), 0.841621, 1e-5);
near("z(0.5)", normInv(0.5), 0, 1e-12);
near("z(0.001)", normInv(0.001), -3.090232, 1e-5);
for (const p of [0.0001, 0.01, 0.3, 0.77, 0.999]) near(`Φ(z(${p}))`, normCdf(normInv(p)), p, 1e-12);
// the normal CDF against a numeric integral of the density (Simpson's rule)
{
    const integral = (f: (x: number) => number, a: number, b: number, n = 4000) => {
        const h = (b - a) / n;
        let s = f(a) + f(b);
        for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
        return (s * h) / 3;
    };
    near("Φ(1.3) by integration", normCdf(1.3) - normCdf(-8), integral(normPdf, -8, 1.3), 1e-9);
    for (const [t, df] of [[1.5, 5], [-0.7, 3], [2.3, 15.5], [1.8974, 5.882]]) near(`tCdf(${t},${df}) by integration`, tCdf(t, df) - tCdf(-60, df), integral((x) => tPdf(x, df), -60, t, 20000), 2e-4);
}
near("lgamma(5) = ln 24", lgamma(5), Math.log(24), 1e-12);
near("lgamma(0.5) = ln √π", lgamma(0.5), 0.5 * Math.log(Math.PI), 1e-12);
near("I_0.5(2,2)", betaI(0.5, 2, 2), 0.5, 1e-12);
near("I_x(1,1) = x", betaI(0.3, 1, 1), 0.3, 1e-12);
// Student t quantiles (NIST / textbook tables)
near("t(0.975, 10)", tInv(0.975, 10), 2.228, 5e-4);
near("t(0.975, 5)", tInv(0.975, 5), 2.571, 5e-4);
near("t(0.975, 30)", tInv(0.975, 30), 2.042, 5e-4);
near("t(0.975, 1)", tInv(0.975, 1), 12.706, 5e-3);
near("t(0.995, 10)", tInv(0.995, 10), 3.169, 5e-4);
near("t(0.95, 20)", tInv(0.95, 20), 1.725, 5e-4);
near("t(0.975, 24)", tInv(0.975, 24), 2.064, 5e-4);
near("t(0.975, 8)", tInv(0.975, 8), 2.306, 5e-4);
near("t(0.975, 1000) is near z", tInv(0.975, 1000), 1.962, 1e-3);
near("t symmetric", tInv(0.025, 10), -2.228, 5e-4);
near("tCdf(0)", tCdf(0, 7), 0.5, 1e-12);
// chi-square critical values
near("χ²(0.95, 1)", chi2Inv(0.95, 1), 3.841, 5e-4);
near("χ²(0.95, 2)", chi2Inv(0.95, 2), 5.991, 5e-4);
near("χ²(0.95, 5)", chi2Inv(0.95, 5), 11.07, 5e-3);
near("χ²(0.99, 1)", chi2Inv(0.99, 1), 6.635, 5e-4);
near("χ²(0.95, 10)", chi2Inv(0.95, 10), 18.307, 5e-3);
near("χ² df=1 vs normal", chi2Cdf(1.96 ** 2, 1), 0.95, 1e-5);
// counts
near("Bin(10,.5) P(5) = 252/1024", binomPmf(5, 10, 0.5), 252 / 1024, 1e-12);
near("Bin(10,.3) P(3)", binomPmf(3, 10, 0.3), 0.266828, 1e-6);
near("Poisson(3) P(2) = 4.5 e^-3", poissonPmf(2, 3), 4.5 * Math.exp(-3), 1e-12);
near("Poisson(4) P(X<=2)", poissonCdf(2, 4), 0.238103, 1e-6);
for (const [n, p] of [[10, 0.5], [12, 0.3], [30, 0.07], [1, 0.9]]) {
    let s = 0;
    for (let k = 0; k <= n; k++) s += binomPmf(k, n, p);
    near(`Bin(${n},${p}) sums to 1`, s, 1, 1e-12);
    near(`Bin mean ${n},${p}`, Array.from({ length: n + 1 }, (_, k) => k * binomPmf(k, n, p)).reduce((a, b) => a + b, 0), n * p, 1e-10);
}
for (const l of [0.5, 3, 9]) {
    let s = 0;
    for (let k = 0; k < 80; k++) s += poissonPmf(k, l);
    near(`Poisson(${l}) sums to 1`, s, 1, 1e-12);
    near(`Poisson cdf(${l})`, poissonCdf(79, l), 1, 1e-12);
}
near("binomCdf by sum", binomCdf(4, 10, 0.5), (1 + 10 + 45 + 120 + 210) / 1024, 1e-12);

// ---------- descriptive statistics, hand-worked ----------
{
    const xs = [2, 4, 4, 4, 5, 5, 7, 9];
    near("mean", mean(xs), 5, 1e-12);
    near("median (even)", median(xs), 4.5, 1e-12);
    eq("mode", modes(xs), [4]);
    eq("two modes", modes([1, 1, 2, 2, 3]), [1, 2]);
    near("population variance (÷ n)", variance(xs, 0), 4, 1e-12);
    near("population sd", sd(xs, 0), 2, 1e-12);
    near("sample variance (÷ n−1)", variance(xs), 32 / 7, 1e-12);
    near("sample sd", sd(xs), Math.sqrt(32 / 7), 1e-12);
    near("skewness of a symmetric set", skewness([1, 2, 3, 4, 5]), 0, 1e-12);
    if (!(skewness([1, 1, 1, 2, 10]) > 0.5)) fail("skewness sign", "a long right tail must give positive skew");
    near("median (odd)", median([9, 1, 5]), 5, 1e-12);
}
// quantiles: Excel PERCENTILE.INC and R type 7
near("PERCENTILE.INC({1,3,2,4}, 0.3) = 1.9 (Microsoft docs)", quantile([1, 3, 2, 4], 0.3), 1.9, 1e-12);
near("quantile 1..10 at .25 (R: 3.25)", quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.25), 3.25, 1e-12);
near("quantile 1..10 at .9 (R: 9.1)", quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9), 9.1, 1e-12);
near("quantile {15,20,35,40,50} at .4 (29)", quantile([15, 20, 35, 40, 50], 0.4), 29, 1e-12);
near("quantile at 0 and 1", quantile([5, 1, 9], 0) + quantile([5, 1, 9], 1), 10, 1e-12);
{
    const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 100];
    const b = boxStats(xs);
    near("Q1", b.q1, 3.25, 1e-12);
    near("Q3", b.q3, 7.75, 1e-12);
    near("IQR", iqr(xs), 4.5, 1e-12);
    near("high fence = 7.75 + 6.75", b.highFence, 14.5, 1e-12);
    eq("outlier index", outlierIndexes(xs), [9]);
    eq("whisker stops at 9", b.whiskerHi, 9);
}
// regression: the classic x = 1..5, y = 2,4,5,4,5 (slope 0.6, intercept 2.2, R² 0.6)
{
    const f = ols([1, 2, 3, 4, 5], [2, 4, 5, 4, 5]);
    near("OLS slope", f.slope, 0.6, 1e-12);
    near("OLS intercept", f.intercept, 2.2, 1e-12);
    near("OLS R²", f.r2, 0.6, 1e-12);
    near("OLS r = √0.6", f.r, Math.sqrt(0.6), 1e-12);
    near("residuals add to 0", f.residuals.reduce((a, b) => a + b, 0), 0, 1e-12);
    near("SSE", f.sse, 2.4, 1e-12);
    near("correlation of a perfect line", correlation([1, 2, 3], [3, 5, 7]), 1, 1e-12);
    near("correlation of a falling line", correlation([1, 2, 3], [7, 5, 3]), -1, 1e-12);
}

// ---------- tests and intervals ----------
// NIST e-Handbook 7.3.1 worked example: t = 2.2694, df = 15.5
{
    const old = [32, 37, 35, 28, 41, 44, 35, 31, 34, 38, 42];
    const nu = [36, 31, 30, 31, 34, 36, 29, 32, 31];
    const w = welch(old, nu);
    near("Welch t (NIST)", w.t, 2.2694, 5e-4);
    near("Welch df (NIST)", w.df, 15.5, 0.05);
    const s = welchFromSummary(36.0909, 4.9082, 11, 32.2222, 2.5386, 9);
    near("Welch from summary", s.t, 2.2694, 5e-4);
    // one-sided critical value for df 16 is 1.746, and t = 2.269 > 1.746; the two-sided p is between 0.02 and 0.05
    if (!(w.p > 0.02 && w.p < 0.05)) fail("Welch p", `p = ${w.p}`);
    // hand-worked: A = 1..5, B = 2,4,6,8,10, t = -3/√2.5, df = 6.25 / 1.0625
    const h = welch([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
    near("Welch hand t", h.t, -3 / Math.sqrt(2.5), 1e-12);
    near("Welch hand df", h.df, 6.25 / 1.0625, 1e-12);
    // independent p: numeric integral of the t density
    const integral = (f: (x: number) => number, a: number, b: number, n = 40000) => {
        const hh = (b - a) / n;
        let sum = f(a) + f(b);
        for (let i = 1; i < n; i++) sum += f(a + i * hh) * (i % 2 ? 4 : 2);
        return (sum * hh) / 3;
    };
    near("Welch hand p by integration", h.p, 2 * integral((x) => tPdf(x, h.df), -400, h.t), 2e-4);
}
// chi-square by hand: [[10,20],[30,40]], expected [[12,18],[28,42]], chi2 = 4/12 + 4/18 + 4/28 + 4/42
{
    const c = chiSquareIndependence([[10, 20], [30, 40]]);
    near("χ² hand", c.chi2, 4 / 12 + 4 / 18 + 4 / 28 + 4 / 42, 1e-12);
    eq("χ² df", c.df, 1);
    eq("expected", c.expected.map((r) => r.map((v) => Math.round(v * 1e9) / 1e9)), [[12, 18], [28, 42]]);
    near("χ² p (df 1 = 2(1 − Φ(√χ²)))", c.p, 2 * (1 - normCdf(Math.sqrt(c.chi2))), 1e-9);
    near("3x2 table df", chiSquareIndependence([[10, 20], [30, 40], [20, 20]]).df, 2, 0);
}
// sample size: R's power.prop.test documentation examples
near("power.prop.test n (p1 .5, p2 .75, power .9) = 76.7 (R docs print 76.7)", sampleSizeTwoProp(0.5, 0.75, 0.05, 0.9), 76.7, 0.05);
near("power.prop.test power (n 50, .5 vs .75) = 0.740", powerTwoProp(50, 0.5, 0.75), 0.7401659, 5e-4);
near("power.prop.test n (p1 .9, p2 1) = 73.37", sampleSizeTwoProp(0.9, 1, 0.05, 0.8), 73.37, 5e-3);
near("sample size grows 4x when the lift halves (roughly)", sampleSizeTwoProp(0.1, 0.11) / sampleSizeTwoProp(0.1, 0.12), 3.9, 0.4);
near("two-sample power at the planned n", powerTwoSample(0.5, nForPower(0.5)), 0.8, 0.012);
eq("n for d = 0.5 (z approximation)", nForPower(0.5), 63);
if (powerTwoSample(0.5, nForPower(0.5) - 1) >= 0.8) fail("nForPower", "one fewer should not reach 80%");
near("familywise 20 tests", familyWiseError(20), 1 - 0.95 ** 20, 1e-12);
near("Bonferroni", bonferroni(20), 0.0025, 1e-12);
{
    const t = twoPropZ(100, 1000, 130, 1000);
    near("two-proportion z", t.z, 30 / 1000 / Math.sqrt(0.115 * 0.885 * (2 / 1000)), 1e-9);
}
// simulations against theory
{
    // the central limit theorem: the sd of sample means is sigma / sqrt(n), skew 2 / sqrt(n)
    for (const n of [4, 25, 100]) {
        const r = rng(n * 17);
        const means = Array.from({ length: 4000 }, () => {
            let s = 0;
            for (let i = 0; i < n; i++) s += exponential(r, 10);
            return s / n;
        });
        near(`CLT sd of means, n = ${n}`, sd(means), 10 / Math.sqrt(n), (10 / Math.sqrt(n)) * 0.05);
        near(`CLT mean of means, n = ${n}`, mean(means), 10, 0.5);
        near(`CLT skew of means, n = ${n}`, skewness(means), 2 / Math.sqrt(n), 0.25);
    }
    // the Box-Muller normal has mean 0, sd 1, and 95% inside ±1.96
    const r = rng(5);
    const zs = Array.from({ length: 60000 }, () => normal(r));
    near("normal mean", mean(zs), 0, 0.02);
    near("normal sd", sd(zs), 1, 0.02);
    near("normal 95%", zs.filter((z) => Math.abs(z) < 1.96).length / zs.length, 0.95, 0.005);
    // confidence intervals catch the truth about 95% of the time (and 80% / 90% for those levels)
    for (const conf of [0.8, 0.9, 0.95]) {
        const iv = coverageRun(rng(99 + conf * 100), 6000, 25, conf);
        near(`coverage at ${conf}`, iv.filter((i) => !i.miss).length / iv.length, conf, 0.012);
    }
    // the same with n = 5: the t interval still covers 95% (a z interval would not)
    near("coverage of the t interval at n = 5", coverageRun(rng(7), 6000, 5, 0.95).filter((i) => !i.miss).length / 6000, 0.95, 0.012);
    // peeking: 5 looks give about 14% false wins (Armitage, McPherson and Rowe 1969: 0.142), a single look gives 5%
    const pk = peekingRun(rng(3), 4000, 5, 100);
    near("peeking 5 looks", pk.stoppedEarly.filter(Boolean).length / 4000, 0.142, 0.02);
    near("single look", pk.sigAtEnd.filter(Boolean).length / 4000, 0.05, 0.012);
    // p-hacking: 20 noise tests, P(at least one p < .05) = 1 - .95^20 = 0.642
    const hits = Array.from({ length: 1500 }, (_, i) => noiseTests(rng(i + 1000), 20, 20).some((p) => p < 0.05)).filter(Boolean).length / 1500;
    near("p-hacking with 20 tests", hits, 1 - 0.95 ** 20, 0.04);
    // under the null, p-values are uniform: about 5% are below 0.05
    near("null p-values below .05", noiseTests(rng(11), 3000, 25).filter((p) => p < 0.05).length / 3000, 0.05, 0.012);
    // permutation test and Welch's t-test agree on normal data
    let gap = 0;
    const cases = 12;
    for (let k = 0; k < cases; k++) {
        const g = rng(500 + k);
        const a = Array.from({ length: 15 }, () => gauss(g, 50, 10));
        const b = Array.from({ length: 15 }, () => gauss(g, 50 + (k % 4) * 3, 10));
        gap += Math.abs(permutationTest(a, b, rng(k + 1), 4000).p - welch(a, b).p);
    }
    near("permutation p vs Welch p (mean gap)", gap / cases, 0, 0.02);
    // the permutation p-value never goes below 1 / (reps + 1) and is about 1 when the groups are identical
    near("permutation p of equal groups", permutationTest([1, 2, 3, 4], [1, 2, 3, 4], rng(1), 500).p, 1, 1e-12);
    // bootstrap interval for the mean is close to the t interval
    const sample = Array.from({ length: 40 }, () => gauss(rng(77), 100, 15)).map((_, i) => 100 + 15 * normal(rng(1000 + i)));
    const bt = bootstrapCi(sample, mean, rng(8), 3000);
    const tt = ciMean(sample);
    near("bootstrap lower vs t lower", bt.lo, tt.lo, (tt.hi - tt.lo) * 0.12);
    near("bootstrap upper vs t upper", bt.hi, tt.hi, (tt.hi - tt.lo) * 0.12);
    near("ciMean is centred", (tt.lo + tt.hi) / 2, mean(sample), 1e-9);
}

// ---------- datasets behind the levels ----------
let simpsonSeeds = 0;
let surveyBiased = 0;
let fundsBiased = 0;
let iceSeeds = 0;
for (let seed = 0; seed < 60; seed++) {
    const d = simpsonData(seed);
    const rate = (c: { n: number[]; x: number[] }, i: number) => c.x[i] / c.n[i];
    if (!(rate(d.a, 0) > rate(d.b, 0) && rate(d.a, 1) > rate(d.b, 1) && overallRate(d.a) < overallRate(d.b))) fail(`simpson ${seed}`, "the trend does not flip");
    // independent: add the raw counts
    const oa = (d.a.x[0] + d.a.x[1]) / (d.a.n[0] + d.a.n[1]);
    near(`simpson overall ${seed}`, overallRate(d.a), oa, 1e-12);
    simpsonSeeds++;
    const sw = surveyWorld(seed);
    if (mean(sw.popup) > mean(sw.pop) + 0.8 && Math.abs(mean(sw.random) - mean(sw.pop)) < mean(sw.popup) - mean(sw.pop)) surveyBiased++;
    else fail(`survey ${seed}`, "the pop-up sample should be clearly more biased than the random one");
    const fw = fundWorld(seed);
    if (mean(fw.survivors) > mean(fw.all) + 1 && fw.survivors.length < fw.all.length) fundsBiased++;
    else fail(`funds ${seed}`, "survivors should look better than all funds");
    const ice = iceCreamWorld(seed);
    if (ice.overall > 0.75 && ice.within.every((w) => Math.abs(w) < 0.3)) iceSeeds++;
    else fail(`ice cream ${seed}`, "overall correlation high, within-group low");
}
eq("error types", [errorType(false, true), errorType(true, false), errorType(true, true), errorType(false, false)], [0, 1, 2, 2]);
{
    const seen = new Set<number>();
    for (let seed = 0; seed < 30; seed++) {
        const c = practicalCase(seed);
        seen.add(c.correct);
        // independent check of the two numbers behind the verdict
        const t = twoPropZ(c.a.x, c.a.n, c.b.x, c.b.n);
        if ((t.p < 0.05) !== c.significant) fail(`practical ${seed}`, "significance");
        if (c.correct !== [0, 1, 2][c.significant && c.big ? 0 : c.significant ? 1 : 2]) fail(`practical ${seed}`, "verdict");
        if (seed % 3 === 0 && !(c.significant && !c.big)) fail(`practical ${seed}`, "huge n tiny lift should be significant but too small");
        if (seed % 3 === 1 && !(!c.significant && c.lift > 0.2)) fail(`practical ${seed}`, "small n big lift should be not significant");
        if (seed % 3 === 2 && !(c.significant && c.big)) fail(`practical ${seed}`, "good case should be significant and big");
    }
    eq("practical covers all three verdicts", [...seen].sort(), [0, 1, 2]);
}

// ---------- every level ----------
const SEEDS = [...Array.from({ length: 30 }, (_, i) => i), ...Array.from({ length: 10 }, (_, i) => 1000 + i * 37)]; // 30 visible, 10 hidden
const ids = new Set<string>();
let tasks = 0;
let wrong = 0;
let solutions = 0;
let sliders = 0;
const expectRejected = (where: string, t: Task, resp: Response, why: string) => {
    wrong++;
    if (check(t, resp).ok) fail(where, `${why} was accepted: ${JSON.stringify(resp)}`);
};
const worldCounts = new Array(WORLDS.length).fill(0);
for (const l of LEVELS) {
    if (ids.has(l.id)) fail(l.id, "duplicate id");
    ids.add(l.id);
    if (l.world < 0 || l.world >= WORLDS.length) fail(l.id, "bad world");
    worldCounts[l.world]++;
    if (!l.title || !l.story || !l.hint || !l.learned) fail(l.id, "missing text");
    if (new Set(l.quiz.options).size !== 3 || ![0, 1, 2].includes(l.quiz.answer) || !l.quiz.q) fail(l.id, "quiz needs 3 distinct options and a valid answer");
    for (const seed of SEEDS) {
        const where = `${l.id} (seed ${seed})`;
        let t: Task;
        try {
            t = l.make(seed);
        } catch (e) {
            fail(where, `make failed: ${(e as Error).message}`);
            continue;
        }
        tasks++;
        const text = [t.prompt, t.explain, ...t.facts].join(" ");
        if (/undefined|NaN|Infinity|\[object/.test(text)) fail(where, `bad text: ${text.slice(0, 120)}`);
        if (!t.prompt || !t.explain) fail(where, "missing prompt or explanation");
        if (JSON.stringify(t.chart).includes("null") || /NaN/.test(JSON.stringify(t.chart))) fail(where, "chart has a bad number");
        const inp = t.input;
        // not solved at the start
        if (check(t, startResponse(t)).ok) fail(where, "solved at the start");
        if (inp.kind === "number") {
            if (!Number.isFinite(inp.answer)) fail(where, "answer is not a number");
            solutions++;
            if (!check(t, inp.answer).ok) fail(where, "the exact answer is rejected");
            const tol = Math.max(inp.tolAbs, (inp.tolRel ?? 0) * Math.abs(inp.answer));
            for (const bad of [inp.answer + 3 * tol + 0.5, inp.answer - 3 * tol - 0.5, inp.answer * 1.25 + 1, -inp.answer - 1, inp.answer * 10 + 7]) {
                if (Math.abs(bad - inp.answer) > tol) expectRejected(where, t, bad, "a wrong number");
            }
            expectRejected(where, t, null, "an empty answer");
            expectRejected(where, t, Number.NaN, "NaN");
            for (const tr of inp.traps ?? []) {
                if (Math.abs(tr.value - inp.answer) <= tol) continue; // this seed's mistake happens to equal the answer: it is not a mistake here
                const v = check(t, tr.value);
                const first = inp.traps!.find((x) => Math.abs(tr.value - x.value) <= x.tol)!;
                wrong++;
                if (v.ok || v.message !== first.message) fail(where, `trap not rejected with its message: ${tr.message.slice(0, 40)}`);
            }
        } else if (inp.kind === "choice") {
            if (inp.options.length !== 3 || new Set(inp.options).size !== 3) fail(where, "need 3 distinct options");
            if (!(inp.correct >= 0 && inp.correct < inp.options.length)) fail(where, "bad correct index");
            solutions++;
            if (!check(t, inp.correct).ok) fail(where, "the right option is rejected");
            inp.options.forEach((_, i) => i !== inp.correct && expectRejected(where, t, i, "a wrong option"));
        } else if (inp.kind === "pick") {
            if (inp.correct.length === 0) fail(where, "nothing to pick");
            solutions++;
            if (!check(t, inp.correct).ok) fail(where, "the right picks are rejected");
            if (!check(t, [...inp.correct].reverse().concat(inp.correct)).ok) fail(where, "order or duplicates should not matter");
            const n = t.chart.kind === "dots" ? t.chart.values.length : 0;
            const others = Array.from({ length: n }, (_, i) => i).filter((i) => !inp.correct.includes(i));
            expectRejected(where, t, [], "no picks");
            expectRejected(where, t, others.slice(0, 1), "only a normal point");
            expectRejected(where, t, [...inp.correct, others[0]], "an extra point");
            if (inp.correct.length > 1) expectRejected(where, t, inp.correct.slice(1), "a missing outlier");
            expectRejected(where, t, Array.from({ length: n }, (_, i) => i), "every point");
        } else {
            sliders++;
            solutions++;
            for (const v of [inp.lo, Math.round((inp.lo + inp.hi) / 2), inp.hi]) if (!check(t, v).ok) fail(where, `slider ${v} is rejected`);
            if (inp.lo - inp.step >= inp.min) expectRejected(where, t, inp.lo - inp.step, "one step too low");
            expectRejected(where, t, inp.min, "the minimum");
            if (inp.start >= inp.lo && inp.start <= inp.hi) fail(where, "the slider starts on a solution");
            if (inp.lo > inp.max || inp.hi > inp.max) fail(where, "slider range out of bounds");
            if (!t.chartAt) fail(where, "slider without chartAt");
        }
    }
}

// ---------- independent truth for many levels (brute force, not the level code) ----------
const byId = (id: string) => LEVELS.find((l) => l.id === id)!;
const answerOf = (id: string, seed: number) => {
    const t = byId(id).make(seed);
    return { t, a: t.input.kind === "number" ? t.input.answer : NaN };
};
const numbersIn = (s: string) => (s.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
const factList = (t: Task, prefix: string) => {
    const line = t.facts.find((f) => f.startsWith(prefix));
    if (!line) throw new Error(`no fact starting with ${prefix}`);
    return numbersIn(line.slice(prefix.length));
};
for (const seed of [0, 1, 2, 3, 1000, 1037]) {
    {
        const { t, a } = answerOf("mean", seed);
        const xs = factList(t, "Signups: ");
        near(`mean ${seed}`, a, xs.reduce((s, x) => s + x, 0) / xs.length, 1e-9);
    }
    {
        const { t, a } = answerOf("median", seed);
        const xs = factList(t, "Order sizes (not sorted): ").sort((p, q) => p - q);
        const n = xs.length;
        near(`median ${seed}`, a, n % 2 ? xs[(n - 1) / 2] : (xs[n / 2 - 1] + xs[n / 2]) / 2, 1e-9);
    }
    {
        const { t, a } = answerOf("sd", seed);
        const xs = factList(t, "Load times (s): ");
        const m = xs.reduce((s, x) => s + x, 0) / xs.length;
        near(`sample sd ${seed}`, a, Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)), 1e-9);
    }
    {
        const { t, a } = answerOf("popvar", seed);
        const xs = factList(t, "Ages of the whole team: ");
        const m = xs.reduce((s, x) => s + x, 0) / xs.length;
        near(`population variance ${seed}`, a, xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length, 1e-9);
    }
    {
        // Excel PERCENTILE.INC: k = p (n - 1) + 1, interpolate between the floor(k)-th and the next value
        const { t, a } = answerOf("percentile", seed);
        const xs = factList(t, "Response times (ms), sorted: ");
        const p = Number(/(\d+)th percentile/.exec(t.prompt)![1]) / 100;
        const k = p * (xs.length - 1) + 1;
        const f = Math.floor(k);
        near(`percentile ${seed}`, a, xs[f - 1] + (k - f) * ((xs[f] ?? xs[f - 1]) - xs[f - 1]), 1e-9);
    }
    {
        const { t, a } = answerOf("outliers", seed);
        void a;
        const xs = t.chart.kind === "dots" ? t.chart.values : [];
        const s = xs.slice().sort((p, q) => p - q);
        const q = (p: number) => {
            const pos = (s.length - 1) * p;
            return s[Math.floor(pos)] + (pos - Math.floor(pos)) * (s[Math.ceil(pos)] - s[Math.floor(pos)]);
        };
        const lo = q(0.25) - 1.5 * (q(0.75) - q(0.25));
        const hi = q(0.75) + 1.5 * (q(0.75) - q(0.25));
        eq(`outliers ${seed}`, t.input.kind === "pick" ? t.input.correct : [], xs.map((x, i) => (x < lo || x > hi ? i : -1)).filter((i) => i >= 0));
    }
    {
        const { t, a } = answerOf("zscore", seed);
        const [mu, sigma, x] = factList(t, "μ = ");
        near(`z-score ${seed}`, a, (x - mu) / sigma, 1e-9);
    }
    {
        const { t, a } = answerOf("normprob", seed);
        const mu = Number(/mean (\S+) and sd (\S+)\./.exec(t.prompt)![1]);
        const sigma = Number(/sd (\S+)\./.exec(t.prompt)![1]);
        const x = Number(/below (\S+)\?/.exec(t.prompt)![1]);
        // numeric integral of the normal density from far left to x
        let s = 0;
        const steps = 200000;
        const lo = mu - 10 * sigma;
        const h = (x - lo) / steps;
        for (let i = 0; i < steps; i++) {
            const u = lo + (i + 0.5) * h;
            s += Math.exp(-0.5 * ((u - mu) / sigma) ** 2) / (sigma * Math.sqrt(2 * Math.PI)) * h;
        }
        near(`normal area ${seed}`, a, s * 100, 1e-4);
    }
    {
        const { t, a } = answerOf("binomial", seed);
        const [n, p, k] = factList(t, "n = ");
        let c = 1;
        for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i; // C(n, k)
        near(`binomial ${seed}`, a, c * p ** k * (1 - p) ** (n - k) * 100, 1e-9);
    }
    {
        const { t, a } = answerOf("poisson", seed);
        const [lambda, k] = factList(t, "λ = ");
        let cdf = 0;
        let term = Math.exp(-lambda);
        for (let i = 0; i < k; i++) {
            cdf += term;
            term *= lambda / (i + 1);
        }
        near(`Poisson ${seed}`, a, (1 - cdf) * 100, 1e-9);
    }
    {
        const { t, a } = answerOf("se", seed);
        const [n] = factList(t, "n = ");
        const [s] = factList(t, "Sample sd s = ");
        near(`standard error ${seed}`, a, s / Math.sqrt(n), 1e-12);
    }
    {
        const { t, a } = answerOf("ci", seed);
        const [n, m, s] = (t.facts[0].match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
        const [tStar] = factList(t, "t* for ");
        void tStar;
        const ts = numbersIn(t.facts[1]).pop()!;
        near(`CI lower ${seed}`, a, m - (ts * s) / Math.sqrt(n), 1e-9);
        near(`t* is the table value ${seed}`, ts, { 8: 2.306, 15: 2.131, 24: 2.064 }[n - 1 as 8 | 15 | 24], 6e-4);
    }
    {
        const { t, a } = answerOf("ab-size", seed);
        const p1 = Number(/rate is (\d+)%/.exec(t.prompt)![1]) / 100;
        const p2 = Number(/rise to ([\d.]+)%/.exec(t.prompt)![1]) / 100;
        // the textbook formula written out
        const za = 1.959964;
        const zb = 0.841621;
        const pb = (p1 + p2) / 2;
        const n = (za * Math.sqrt(2 * pb * (1 - pb)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2;
        near(`A/B sample size ${seed}`, a, Math.ceil(n), 2);
    }
    {
        const { t, a } = answerOf("slope", seed);
        const pts = (t.facts[0].match(/\((-?\d+), (-?\d+)\)/g) ?? []).map((s) => numbersIn(s));
        const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
        const my = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        const b = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
        near(`slope ${seed}`, a, b, 1e-9);
    }
    {
        const { t, a } = answerOf("r2", seed);
        const xs = t.chart.kind === "scatter" ? t.chart.xs : [];
        const ys = t.chart.kind === "scatter" ? t.chart.ys : [];
        const mx = mean(xs);
        const my = mean(ys);
        const b = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
        const r = correlation(xs, ys);
        near(`R² equals r² ${seed}`, a, r * r, 0.0105);
        void b;
    }
    {
        const { t, a } = answerOf("corr", seed);
        const xs = t.chart.kind === "scatter" ? t.chart.xs : [];
        const ys = t.chart.kind === "scatter" ? t.chart.ys : [];
        near(`correlation ${seed}`, a, correlation(xs, ys), 0.01);
    }
    {
        const { t, a } = answerOf("chi2", seed);
        const rows = t.facts.slice(0, 2).map((f) => numbersIn(f.replace(/Design [AB]/, "")));
        near(`chi-square ${seed}`, a, chiSquareIndependence(rows).chi2, 1e-9);
    }
    {
        const { t, a } = answerOf("pvalue", seed);
        const z = Number(/z statistic is (\d+\.\d+)/.exec(t.prompt)![1]);
        near(`two-sided p ${seed}`, a, 2 * (1 - normCdf(z)), 1e-12);
    }
    {
        // permutation: the p-value is in (0, 1] and the count shown matches the chart
        const t = byId("permutation").make(seed);
        const c = t.chart.kind === "hist" ? t.chart : null;
        if (!c || c.mark === undefined) fail(`permutation ${seed}`, "chart");
        else {
            const extreme = c.values.filter((d) => Math.abs(d) >= Math.abs(c.mark!) - 1e-12).length;
            near(`permutation count ${seed}`, extreme, numbersIn(t.facts[1])[0], 0);
            near(`permutation p ${seed}`, t.input.kind === "number" ? t.input.answer : NaN, (extreme + 1) / 2001, 1e-12);
        }
    }
    {
        // Welch: recompute from the facts
        const { t, a } = answerOf("welch", seed);
        const [m1, s1, n1] = numbersIn(t.facts[0].replace("Old server A:", ""));
        const [m2, s2, n2] = numbersIn(t.facts[1].replace("New server B:", ""));
        near(`Welch ${seed}`, a, (m1 - m2) / Math.sqrt(s1 ** 2 / n1 + s2 ** 2 / n2), 1e-9);
    }
    {
        // coverage level: the answer is the number of red bars drawn
        const t = byId("coverage").make(seed);
        const n = t.chart.kind === "coverage" ? t.chart.intervals.filter((i) => 50 < i.lo || 50 > i.hi).length : -1;
        eq(`coverage count ${seed}`, t.input.kind === "number" ? t.input.answer : null, n);
    }
}
// the CLT level: the histogram of means is lopsided at n = 1 and bell-shaped at the minimum n that the level accepts
{
    const t = byId("clt").make(1);
    if (t.input.kind !== "slider" || !t.chartAt) fail("clt", "needs a slider");
    else {
        const g = (n: number) => {
            const c = t.chartAt!(n);
            return c.kind === "hist" ? skewness(c.values) : NaN;
        };
        if (!(g(1) > 1.4)) fail("clt n=1", `skewness ${g(1)}`);
        if (!(g(t.input.lo) < 0.55)) fail("clt at the minimum n", `skewness ${g(t.input.lo)}`);
        const c = t.chartAt(100);
        if (c.kind === "hist") near("clt chart sd = σ/√n", sd(c.values), 1, 0.08);
    }
}
// the margin level: the minimum n really gives a margin within the target, one less does not
for (const seed of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const t = byId("margin").make(seed);
    if (t.input.kind !== "slider" || !t.chartAt) continue;
    const at = (n: number) => {
        const c = t.chartAt!(n);
        return c.kind === "margin" ? c : null;
    };
    const c1 = at(t.input.lo);
    const c0 = at(t.input.lo - 1);
    if (!c1 || !c0 || c1.margin > c1.target + 1e-9 || c0.margin <= c0.target) fail(`margin ${seed}`, "the minimum n is wrong");
    if (t.input.lo > 1) wrong++;
}
// the power level: the minimum n gives >= 80% power, one less does not
for (const seed of [0, 1, 2, 3, 4, 5]) {
    const t = byId("power").make(seed);
    if (t.input.kind !== "slider") continue;
    const d = t.chart.kind === "power" ? t.chart.d : 0;
    if (powerTwoSample(d, t.input.lo) < 0.8 || powerTwoSample(d, t.input.lo - 1) >= 0.8) fail(`power ${seed}`, "minimum n is wrong");
}
// the peeking level: the right option matches the simulation, and the wrong ones are far from it
for (const seed of [0, 1, 2, 3]) {
    const t = byId("peek").make(seed);
    if (t.input.kind === "choice") {
        const shown = Number(/About (\d+)%/.exec(t.input.options[t.input.correct])![1]);
        if (shown < 9 || shown > 20) fail(`peek ${seed}`, `the right option says ${shown}%`);
    }
}
// different seeds give different data
for (const l of LEVELS) {
    const sigs = new Set(Array.from({ length: 12 }, (_, s) => JSON.stringify(l.make(s).chart).slice(0, 4000) + l.make(s).facts.join("|")));
    if (sigs.size < 4 && !["errors", "pvalue", "summary", "shape", "skew", "coverage", "practical", "peek"].includes(l.id)) fail(l.id, `only ${sigs.size} distinct datasets in 12 seeds`);
}
// every world has levels
worldCounts.forEach((c, w) => c < 3 && fail(`world ${w}`, `only ${c} levels`));
if (wrong < 40) fail("wrong answers", `only ${wrong} wrong answers were tested`);
// the banned-word guard is intentionally not here: see the brief.

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${LEVELS.length} levels in ${WORLDS.length} worlds, ${tasks} seeded datasets (${SEEDS.length} seeds each, 10 hidden) all solvable and none solved at the start, ${wrong} wrong answers rejected, ${simpsonSeeds} Simpson datasets flip, ${sliders / SEEDS.length} slider levels checked, ${surveyBiased} survey, ${fundsBiased} fund and ${iceSeeds} confounder datasets behave, ${solutions} exact solutions accepted, maths matches NIST/R/Excel values`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
