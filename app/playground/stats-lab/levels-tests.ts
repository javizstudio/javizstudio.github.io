// Stats Lab, worlds 5 and 6: hypothesis tests and A/B testing (no React here).
import { mean } from "./describe";
import { bonferroni, chiSquareIndependence, familyWiseError, nForPower, noiseTests, peekingRun, permutationTest, powerTwoSample, sampleSizeTwoProp, twoPropZ, welchFromSummary } from "./infer";
import { normCdf } from "./math";
import { gauss, int, pick, rng, uniform } from "./rng";
import { choiceInput, pct, rngFor, round, show, type Chart, type Level, type Trap } from "./types";

const trap = (value: number, message: string, tol = 0.011): Trap => ({ value, tol, message });

/** Type I or type II error, or neither, from what is really true and what the test said */
export function errorType(effectIsReal: boolean, testRejected: boolean): 0 | 1 | 2 {
    if (!effectIsReal && testRejected) return 0; // false positive
    if (effectIsReal && !testRejected) return 1; // false negative
    return 2;
}

/** The A/B scenarios of the "practical vs statistical" level */
export function practicalCase(seed: number) {
    const r = rngFor("practical", seed);
    const kind = seed % 3;
    let n: number;
    let p1: number;
    let p2: number;
    let minLift: number;
    if (kind === 0) {
        n = int(r, 4_500_000, 5_500_000);
        p1 = 0.1;
        p2 = 0.1005;
        minLift = 0.03;
    } else if (kind === 1) {
        n = int(r, 350, 450);
        p1 = 0.1;
        p2 = 0.14;
        minLift = 0.05;
    } else {
        n = int(r, 18_000, 22_000);
        p1 = 0.1;
        p2 = 0.115;
        minLift = 0.05;
    }
    const a = { n, x: Math.round(n * p1) };
    const b = { n, x: Math.round(n * p2) };
    const t = twoPropZ(a.x, a.n, b.x, b.n);
    const lift = t.pb / t.pa - 1;
    const significant = t.p < 0.05;
    const big = lift >= minLift;
    const correct = significant && big ? 0 : significant ? 1 : 2;
    return { a, b, minLift, p: t.p, lift, significant, big, correct };
}

const PEEK = { reps: 300, looks: 5, perLook: 100 };
export function peekingWorld(seed: number) {
    const run = peekingRun(rngFor("peek", seed), PEEK.reps, PEEK.looks, PEEK.perLook);
    const early = run.stoppedEarly.filter(Boolean).length / PEEK.reps;
    const atEnd = run.sigAtEnd.filter(Boolean).length / PEEK.reps;
    return { ...run, early, atEnd };
}

// ---------- world 5: hypothesis tests ----------
const phi = (z: number) => `Φ(${z}) = ${show(normCdf(z), 4)}`;

export const WORLD5: Level[] = [
    {
        id: "pvalue",
        world: 4,
        title: "The p-value from a z",
        story: "You tested a new checkout button. H0 (the null): the button changes nothing. H1: it changes the conversion rate. The test gives a z statistic. How surprising is it if H0 is true?",
        hint: "Two-sided p = 2 × P(Z > |z|) = 2 × (1 − Φ(|z|)). Use the Φ value given.",
        learned: "The p-value is the chance of seeing a result at least this extreme IF the null hypothesis is true. It is not the chance that the null is true.",
        quiz: { q: "p = 0.03. Which statement is correct?", options: ["There is a 3% chance the null hypothesis is true", "If the null were true, results this extreme would show up about 3% of the time", "The effect is real with 97% probability"], answer: 1 },
        make(seed) {
            const r = rngFor("pvalue", seed);
            const z = pick(r, [1.28, 1.64, 1.96, 2.33, 2.58]);
            const p = 2 * (1 - normCdf(z));
            return {
                prompt: `The z statistic is ${z}. What is the two-sided p-value? Round to 3 decimals.`,
                facts: [phi(z), "H0: no change. H1: the rate changed (up or down)."],
                chart: { kind: "normal", mu: 0, sigma: 1, mark: z, shade: "both" },
                input: { kind: "number", answer: p, tolAbs: 0.003, traps: [trap(1 - normCdf(z), "That is one tail only. A two-sided test counts both tails, so double it.", 0.0021), trap(normCdf(z), "That is the area to the LEFT of z. The p-value is the tail area beyond it.", 0.003)] },
                explain: `2 × (1 − ${show(normCdf(z), 4)}) = ${show(p, 4)}. ${p < 0.05 ? "That is below 0.05, so it is called statistically significant." : "That is above 0.05, so it is not significant at the usual level."}`,
            };
        },
    },
    {
        id: "permutation",
        world: 4,
        title: "Shuffle the labels",
        story: "No formula needed. If the new page truly changed nothing, the labels A and B would be arbitrary. So shuffle them 2000 times and see how often chance alone gives a gap as big as the real one. The orange lines mark the real gap, in both directions.",
        hint: "p = (shuffles at least as extreme + 1) ÷ (shuffles + 1). The count is given.",
        learned: "A permutation test builds the null distribution by shuffling labels. The p-value is the share of shuffles at least as extreme as what you observed. It agrees closely with the t-test on well-behaved data.",
        quiz: { q: "What does a permutation test assume under the null?", options: ["The labels A and B carry no information", "The data are normal", "The groups have equal sizes"], answer: 0 },
        make(seed) {
            const r = rngFor("permutation", seed);
            const a = Array.from({ length: 10 }, () => round(gauss(r, 50, 10), 1));
            const b = Array.from({ length: 10 }, () => round(gauss(r, 50 + uniform(r, 4, 13), 10), 1));
            const perm = permutationTest(a, b, rng(seed * 7 + 1), 2000);
            const p = perm.p;
            return {
                prompt: "What is the permutation p-value (two-sided)? Round to 3 decimals.",
                facts: [`Group A mean ${show(mean(a), 2)}, group B mean ${show(mean(b), 2)}, observed gap ${show(perm.observed, 2)}`, `${perm.extreme} of 2000 shuffles gave a gap at least that big in either direction`],
                chart: { kind: "hist", values: perm.diffs, mark: perm.observed, markBoth: true, xLabel: "gap between group means after shuffling" },
                input: { kind: "number", answer: p, tolAbs: 0.003, traps: [trap(perm.extreme / 2000 / 2, "That counts one tail only. Both directions count as extreme.", 0.0012)] },
                explain: `(${perm.extreme} + 1) ÷ (2000 + 1) = ${show(p, 4)}. The "+ 1" counts the real result as one of the possible shuffles.`,
            };
        },
    },
    {
        id: "welch",
        world: 4,
        title: "The t-test for two groups",
        story: "Two groups of different sizes and different spreads: page load times with the old and the new server. Welch's t-test does not assume equal spreads, which is the safe default.",
        hint: "t = (mean A − mean B) ÷ √( s_A² ÷ n_A + s_B² ÷ n_B ). Keep the sign: A first.",
        learned: "Welch's t = difference ÷ standard error of the difference, where each group contributes s² ÷ n. A big |t| (roughly above 2) means the gap is large compared to the noise.",
        quiz: { q: "Why use Welch's t-test instead of the pooled version?", options: ["It does not assume both groups have the same variance", "It always gives a smaller p-value", "It needs no sample sizes"], answer: 0 },
        make(seed) {
            const r = rngFor("welch", seed);
            const n1 = int(r, 10, 14);
            const n2 = int(r, 22, 30);
            const m1 = round(uniform(r, 300, 340), 1);
            const m2 = round(m1 - uniform(r, 12, 30), 1);
            const s1 = round(uniform(r, 14, 20), 1);
            const s2 = round(uniform(r, 6, 9), 1);
            const w = welchFromSummary(m1, s1, n1, m2, s2, n2);
            const sp = Math.sqrt(((n1 - 1) * s1 ** 2 + (n2 - 1) * s2 ** 2) / (n1 + n2 - 2));
            const pooled = (m1 - m2) / (sp * Math.sqrt(1 / n1 + 1 / n2));
            return {
                prompt: "What is Welch's t statistic for A − B? Round to 2 decimals.",
                facts: [`Old server A: mean ${m1} ms, sd ${s1}, n = ${n1}`, `New server B: mean ${m2} ms, sd ${s2}, n = ${n2}`],
                chart: { kind: "bars", labels: ["Old server A", "New server B"], values: [m1, m2] },
                input: { kind: "number", answer: w.t, tolAbs: 0.02, traps: [trap(pooled, "That is the pooled t-test, which assumes equal variances. Use each group's own s² ÷ n.", 0.02), trap(-w.t, "The sign is flipped. The difference is A minus B.", 0.02)] },
                explain: `Standard error = √(${show(s1 ** 2 / n1, 2)} + ${show(s2 ** 2 / n2, 2)}) = ${show(Math.sqrt(s1 ** 2 / n1 + s2 ** 2 / n2), 3)}. t = ${show(m1 - m2, 1)} ÷ that = ${show(w.t, 2)}, with about ${show(w.df, 1)} degrees of freedom (p ≈ ${show(w.p, 4)}).`,
            };
        },
    },
    {
        id: "chi2",
        world: 4,
        title: "Counting clicks: chi-square",
        story: "For counts (clicked or not) in two designs, use the chi-square test. It compares what you saw with what you would see if design did not matter.",
        hint: "Expected count for a cell = row total × column total ÷ grand total. Then χ² = Σ (observed − expected)² ÷ expected, over all four cells.",
        learned: "Chi-square compares observed counts with the counts expected under independence. A big χ² means the table is far from \"design does not matter\". With 2×2 tables the degrees of freedom are 1, and χ² above 3.84 is significant at 5%.",
        quiz: { q: "For a 2×2 table, what is the chi-square cutoff for p = 0.05?", options: ["1.96", "3.84", "5.99"], answer: 1 },
        make(seed) {
            const r = rngFor("chi2", seed);
            const nA = int(r, 200, 400);
            const nB = int(r, 200, 400);
            const xa = Math.round(nA * uniform(r, 0.08, 0.14));
            const xb = Math.round(nB * uniform(r, 0.14, 0.22));
            const table = [
                [xa, nA - xa],
                [xb, nB - xb],
            ];
            const c = chiSquareIndependence(table);
            return {
                prompt: "What is the chi-square statistic? Round to 2 decimals.",
                facts: [`Design A: ${xa} clicked, ${nA - xa} did not`, `Design B: ${xb} clicked, ${nB - xb} did not`, `Total visitors ${nA + nB}, total clicks ${xa + xb}`],
                chart: { kind: "bars", labels: ["Design A click rate", "Design B click rate"], values: [xa / nA, xb / nB], pct: true },
                input: { kind: "number", answer: c.chi2, tolAbs: 0.03, traps: [trap(c.p, "That is the p-value. The question asks for the χ² statistic.", 0.03)] },
                explain: `Expected clicks: A ${show(c.expected[0][0], 1)}, B ${show(c.expected[1][0], 1)}. χ² = ${show(c.chi2, 2)} with 1 degree of freedom, p ≈ ${show(c.p, 4)}.`,
            };
        },
    },
    {
        id: "errors",
        world: 4,
        title: "Two ways to be wrong",
        story: "A test can fail in two ways. Type I: you see an effect that is not there (false alarm). Type II: you miss an effect that is there. We peek behind the curtain: we know the truth.",
        hint: "Ask two questions. Is the effect really there? Did the test say \"significant\"? Said yes but not there: type I. Said no but it is there: type II.",
        learned: "Type I (false positive) happens with probability α when nothing is going on. Type II (false negative) happens with probability β, and power = 1 − β.",
        quiz: { q: "Lowering α from 0.05 to 0.01, with the same data size, makes which error more likely?", options: ["Type I", "Type II", "Neither"], answer: 1 },
        make(seed) {
            const r = rngFor("errors", seed);
            const s = seed % 4;
            const cases = [
                { text: "Your test gave p = 0.03, so you shipped the new feature. Later you learn it never changed anything.", real: false, rejected: true },
                { text: "Your test gave p = 0.30, so you did not ship the new feature. Later you learn it would have raised conversion by 3%.", real: true, rejected: false },
                { text: "Your test gave p = 0.01 and you shipped. Later you learn the feature really does raise conversion.", real: true, rejected: true },
                { text: "Your test gave p = 0.40 and you did not ship. Later you learn the feature changes nothing.", real: false, rejected: false },
            ];
            const c = cases[s];
            return {
                prompt: `${c.text} What happened?`,
                facts: ["Significance level α = 0.05"],
                chart: { kind: "none" },
                input: choiceInput(r, ["Type I error (false positive)", "Type II error (false negative)", "No error: the test got it right"], errorType(c.real, c.rejected)),
                explain: ["The test said \"something is there\" when nothing was: a type I error.", "The test said \"nothing there\" but something was: a type II error.", "The test said yes and there was something: correct.", "The test said no and there was nothing: correct."][s],
            };
        },
    },
    {
        id: "power",
        world: 4,
        title: "Enough people?",
        story: "A real effect exists, but a small test often fails to see it. Power is the chance that the test DOES detect a real effect. The usual goal is 80%.",
        hint: "Raise n per group until the power reaches 80%. Watch the orange area (power) in the picture grow.",
        learned: "Power depends on effect size d, sample size n and α. A smaller effect needs far more people: n per group ≈ 2 × ((1.96 + 0.84) ÷ d)².",
        quiz: { q: "You want to detect an effect half as big. Roughly how much more data per group?", options: ["Twice as much", "Four times as much", "The same"], answer: 1 },
        make(seed) {
            const r = rngFor("power", seed);
            const d = pick(r, [0.4, 0.5, 0.6, 0.8]);
            const need = nForPower(d);
            const chartAt = (n: number): Chart => ({ kind: "power", d, n, alpha: 0.05 });
            return {
                prompt: `The real effect is d = ${d} (the difference between groups, in standard deviations). Choose the sample size per group that gives at least 80% power.`,
                facts: [`Effect size d = ${d}`, "α = 0.05, two-sided"],
                chart: chartAt(10),
                chartAt,
                input: { kind: "slider", min: 5, max: 200, step: 1, start: 10, lo: need, hi: 200, label: "People per group", tooLow: "Power is still below 80%. A real effect would often be missed. Add people.", tooHigh: "" },
                explain: `With d = ${d} you need about ${need} per group. Power at n = ${need} is ${pct(powerTwoSample(d, need), 1)}.`,
            };
        },
    },
    {
        id: "phack",
        world: 4,
        title: "Fishing for significance",
        story: "You test many metrics, segments or variants, and all of them are pure noise. Each p-value below is from two identical groups. The dashed line is p = 0.05. Some tests cross it by luck.",
        hint: "P(at least one false positive) = 1 − (1 − 0.05)^m, where m is the number of independent tests.",
        learned: "Run enough tests and something will look significant. The fix: decide the tests up front, or use a stricter threshold such as Bonferroni (α ÷ m).",
        quiz: { q: "You run 20 independent tests at α = 0.05. What is the Bonferroni threshold?", options: ["0.05", "0.0025", "0.25"], answer: 1 },
        make(seed) {
            const r = rngFor("phack", seed);
            const m = pick(r, [10, 20, 40]);
            const ps = noiseTests(rng(seed * 13 + 5), m);
            const hits = ps.filter((p) => p < 0.05).length;
            const ans = familyWiseError(m) * 100;
            return {
                prompt: `${m} tests, nothing real. What is the chance that at least one shows p < 0.05? Answer in percent, 1 decimal.`,
                facts: [`Here ${hits} of ${m} came out "significant" by luck`, `With Bonferroni, each test would need p < ${show(bonferroni(m), 4)}`],
                chart: { kind: "pvals", ps, alpha: 0.05 },
                input: { kind: "number", answer: ans, tolAbs: 1.5, unit: "%", traps: [trap(5, "That is the chance for ONE test. With many tests the chances add up.", 1), trap(m * 5, "Adding 5% per test overshoots. Use 1 − 0.95^m.", 1.5)] },
                explain: `1 − 0.95^${m} = ${show(ans, 1)}%. Bonferroni would demand p < ${show(bonferroni(m), 4)} for each test.`,
            };
        },
    },
];

// ---------- world 6: A/B testing ----------
export const WORLD6: Level[] = [
    {
        id: "ab-size",
        world: 5,
        title: "Plan the test",
        story: "Before you start an A/B test, decide the metric, the smallest lift worth detecting, and the sample size. Otherwise you will stop when it \"looks good\".",
        hint: "n per group = ( 1.96 × √(2 p̄ q̄) + 0.8416 × √(p1 q1 + p2 q2) )² ÷ (p1 − p2)², where p̄ = (p1 + p2) ÷ 2 and q = 1 − p. Round up.",
        learned: "Sample size depends on the baseline rate, the minimum detectable effect, α and power. Small lifts on small rates need a lot of traffic. Decide the size BEFORE the test.",
        quiz: { q: "You want to detect a lift half as large. What happens to the needed sample size?", options: ["About 2× larger", "About 4× larger", "It stays the same"], answer: 1 },
        make(seed) {
            const r = rngFor("ab-size", seed);
            const p1 = pick(r, [0.05, 0.1, 0.2]);
            const rel = pick(r, [0.1, 0.2, 0.25]);
            const p2 = round(p1 * (1 + rel), 4);
            const n = Math.ceil(sampleSizeTwoProp(p1, p2));
            return {
                prompt: `Your signup rate is ${pct(p1, 0)}. You want to detect a rise to ${pct(p2, 1)} (a ${Math.round(rel * 100)}% relative lift). How many visitors do you need per group?`,
                facts: ["α = 0.05 (two-sided), power = 80% (z = 0.8416)", "Answer within 4%"],
                chart: { kind: "powercurve", p1, p2, nMax: Math.round(n * 1.6) },
                input: { kind: "number", answer: n, tolAbs: 1, tolRel: 0.04, traps: [trap(2 * n, "That is the total across both groups. The question asks per group.", n * 0.04)] },
                explain: `About ${n.toLocaleString("en-US")} per group, ${(2 * n).toLocaleString("en-US")} in total.`,
            };
        },
    },
    {
        id: "peek",
        world: 5,
        title: "Do not peek",
        story: "Each line is an A/A test: both groups are identical, so there is nothing to find. You look 5 times as the data comes in and stop the first time the result looks significant (|z| > 1.96, the dashed lines). Lines that crossed are in red.",
        hint: "Count how many of the drawn lines cross a dashed line at ANY look. If you only look once, 5% would cross. Looking five times gives chance five tries.",
        learned: "Peeking inflates false positives: five looks turn a 5% error rate into about 14%. Fix the sample size in advance and look once, or use a sequential method built for repeated looks.",
        quiz: { q: "What is a safe way to monitor a test?", options: ["Stop when p dips under 0.05", "Plan the sample size in advance and decide at the end", "Look daily and ship the first win"], answer: 1 },
        make(seed) {
            const w = peekingWorld(seed);
            const r = rngFor("peek-choice", seed);
            const guess = Math.round(w.early * 100);
            const shown = w.paths.slice(0, 30).map((p, i) => ({ p, hit: w.stoppedEarly[i] }));
            return {
                prompt: `${PEEK.reps} A/A tests, stopped at the first look with p < 0.05. About what share of them are wrongly declared a "winner"?`,
                facts: [`${PEEK.looks} looks per test, ${PEEK.perLook} users per group added each time`, "30 of the 300 paths are drawn"],
                chart: { kind: "peek", paths: shown.map((s) => s.p), hits: shown.map((s) => s.hit), crit: 1.96 },
                input: choiceInput(r, ["About 5%", `About ${guess}%`, "About 50%"], 1),
                explain: `${guess}% of the A/A tests were declared winners at some look. With one look at the end it would have been about ${Math.round(w.atEnd * 100)}%.`,
            };
        },
    },
    {
        id: "practical",
        world: 5,
        title: "Significant is not important",
        story: "Statistical significance says the gap is probably not noise. It does not say the gap is big enough to matter. Compare the p-value AND the size of the lift with the smallest lift worth shipping.",
        hint: "Two checks. Is p below 0.05? Is the relative lift at least the minimum worth shipping? You need both for a clear \"ship\".",
        learned: "With huge samples, tiny lifts become significant. With small samples, big lifts can look like noise. Always look at the effect size and its interval, not only at p.",
        quiz: { q: "p < 0.001 and the lift is 0.1%. What is the most useful reply?", options: ["Ship it, the result is highly significant", "It is real, but small. Is it worth the cost?", "The test is broken"], answer: 1 },
        make(seed) {
            const c = practicalCase(seed);
            const r = rngFor("practical-choice", seed);
            return {
                prompt: "What is the sensible call?",
                facts: [`Each group: ${c.a.n.toLocaleString("en-US")} visitors`, `Conversions: A ${c.a.x.toLocaleString("en-US")} (${pct(c.a.x / c.a.n, 2)}), B ${c.b.x.toLocaleString("en-US")} (${pct(c.b.x / c.b.n, 2)})`, `Relative lift of B: ${show(c.lift * 100, 1)}%, p-value: ${c.p < 0.001 ? "< 0.001" : show(c.p, 3)}`, `Smallest lift worth shipping: ${show(c.minLift * 100, 0)}%`],
                chart: { kind: "ab", a: c.a, b: c.b },
                input: choiceInput(r, ["Ship it: significant and big enough to matter", "Significant, but the lift is too small to matter", "Not significant: it could easily be noise, so collect more data"], c.correct),
                explain: c.correct === 0 ? "Both checks pass: unlikely to be noise, and the lift is above the minimum worth shipping." : c.correct === 1 ? "The lift is real (p is small) but below the minimum worth shipping. Millions of visitors made a tiny gap significant." : "p is large, so the gap could be noise. The lift looks big, but the interval is wide. Collect more data before deciding.",
            };
        },
    },
];
