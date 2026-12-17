// Stats Lab, worlds 3 and 4: sampling and bias, estimation (no React here).
import { mean, sd } from "./describe";
import { coverageRun } from "./infer";
import { normInv, tInv } from "./math";
import { exponential, gauss, int, pick, uniform, type Rng } from "./rng";
import { choiceInput, rngFor, round, show, type Level, type Trap } from "./types";

const trap = (value: number, message: string, tol = 0.011): Trap => ({ value, tol, message });

// ---------- datasets that the tests also use ----------
/** A population of weekly hours in an app, and two samples of the same size: a random one, and a "pop-up" one
 *  where each user is chosen with a chance proportional to how often they open the app (heavy users see the pop-up more). */
export function surveyWorld(seed: number) {
    const r = rngFor("convenience", seed);
    const pop = Array.from({ length: 3000 }, () => round(exponential(r, 4), 1));
    const n = 100;
    const random = Array.from({ length: n }, () => pop[int(r, 0, pop.length - 1)]);
    const total = pop.reduce((a, b) => a + b, 0);
    const cum: number[] = [];
    pop.reduce((a, b, i) => (cum[i] = a + b), 0);
    const popup = Array.from({ length: n }, () => {
        const t = r() * total;
        let lo = 0;
        let hi = cum.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (cum[mid] < t) lo = mid + 1;
            else hi = mid;
        }
        return pop[lo];
    });
    return { pop, random, popup };
}

/** Funds with a yearly return. Funds that lost more than 5% closed down and vanish from the "current funds" list. */
export function fundWorld(seed: number) {
    const r = rngFor("survivor", seed);
    const all = Array.from({ length: 250 }, () => round(gauss(r, 3, 12), 1));
    const survivors = all.filter((x) => x > -5);
    return { all, survivors, cut: -5 };
}

export type Counts = { n: number[]; x: number[] };
/** An A/B test with two segments where design A wins in each segment but B wins overall (Simpson's paradox).
 *  Segment 0 is "easy" (high conversion), segment 1 is "hard". A mostly met hard visitors, B mostly easy ones. */
export function simpsonData(seed: number): { segments: [string, string]; a: Counts; b: Counts } {
    for (let attempt = 0; attempt < 500; attempt++) {
        const r = rngFor("simpson", seed * 1000 + attempt);
        const easyB = uniform(r, 0.8, 0.88);
        const hardB = uniform(r, 0.3, 0.4);
        const easyA = easyB + uniform(r, 0.03, 0.07);
        const hardA = hardB + uniform(r, 0.03, 0.07);
        const na = [int(r, 60, 110), int(r, 240, 320)];
        const nb = [int(r, 240, 320), int(r, 60, 110)];
        const a = { n: na, x: [Math.round(na[0] * easyA), Math.round(na[1] * hardA)] };
        const b = { n: nb, x: [Math.round(nb[0] * easyB), Math.round(nb[1] * hardB)] };
        const rate = (c: Counts, i: number) => c.x[i] / c.n[i];
        const overall = (c: Counts) => (c.x[0] + c.x[1]) / (c.n[0] + c.n[1]);
        if (rate(a, 0) > rate(b, 0) && rate(a, 1) > rate(b, 1) && overall(a) < overall(b)) return { segments: ["Returning visitors", "New visitors"], a, b };
    }
    throw new Error("simpson: no dataset");
}
export const overallRate = (c: Counts) => (c.x[0] + c.x[1]) / (c.n[0] + c.n[1]);

export const marginFor = (n: number, sigma: number, conf = 0.95) => normInv(1 - (1 - conf) / 2) * (sigma / Math.sqrt(n));

// ---------- world 3: sampling and bias ----------
export const WORLD3: Level[] = [
    {
        id: "convenience",
        world: 2,
        title: "Who answered?",
        story: "You ask \"How many hours a week do you use our app?\" with a pop-up. Heavy users open the app more often, so they see the pop-up more often. We know the truth here because we built the whole user base.",
        hint: "Bias = estimate − truth. Subtract the true average from the pop-up average (use the numbers shown).",
        learned: "A random sample gives every user the same chance, so its errors are random and shrink with n. A convenience sample can be wrong in one direction, and a bigger sample does not fix that.",
        quiz: { q: "The pop-up survey is 100 times bigger. Is the bias gone?", options: ["Yes, big samples fix everything", "No, it just measures the wrong group more precisely", "Yes, but only for numbers"], answer: 1 },
        make(seed) {
            const { pop, random, popup } = surveyWorld(seed);
            const truth = round(mean(pop), 2);
            const rs = round(mean(random), 2);
            const ps = round(mean(popup), 2);
            return {
                prompt: "By how many hours per week does the pop-up survey overestimate the true average? Use the numbers shown (truth and pop-up). Round to 2 decimals.",
                facts: [`True average of all ${pop.length} users: ${truth} h`, `Random sample of 100 users: ${rs} h`, `Pop-up sample of 100 users: ${ps} h`],
                chart: { kind: "bars", labels: ["Truth", "Random sample", "Pop-up sample"], values: [truth, rs, ps] },
                input: { kind: "number", answer: round(ps - truth, 2), tolAbs: 0.06, unit: "h", traps: [trap(round(ps - rs, 2), "That compares with the random sample, which has its own small error. Compare with the truth.", 0.03)] },
                explain: `${ps} − ${truth} = ${show(ps - truth, 2)} hours too high. The random sample is off by only ${show(rs - truth, 2)}. The pop-up sample over-represents heavy users.`,
            };
        },
    },
    {
        id: "survivor",
        world: 2,
        title: "Only the survivors",
        story: "A website ranks \"current funds\" by their yearly return. Funds that lost more than 5% closed and vanished from the list. What does the list say about the average fund?",
        hint: "Overstatement = the average of the survivors − the average of all funds. Use the numbers shown.",
        learned: "Survivorship bias: the data you see leaves out the cases that dropped out, so it looks better than reality. Ask \"who is missing from this table?\"",
        quiz: { q: "A study of successful startups finds they all took big risks. What is wrong?", options: ["Nothing", "Failed startups also took big risks, but they are not in the data", "Startups should take fewer risks"], answer: 1 },
        make(seed) {
            const { all, survivors, cut } = fundWorld(seed);
            const ma = round(mean(all), 2);
            const ms = round(mean(survivors), 2);
            return {
                prompt: "By how many percentage points does the average of the surviving funds overstate the average of all funds? Round to 2 decimals.",
                facts: [`All ${all.length} funds: average return ${ma}%`, `${survivors.length} funds still open: average return ${ms}%`, `${all.length - survivors.length} funds closed (return below ${cut}%)`],
                chart: { kind: "hist", values: all, unit: "%", fromX: cut, xLabel: "yearly return, % (dark = still open)" },
                input: { kind: "number", answer: round(ms - ma, 2), tolAbs: 0.06, unit: "pts", traps: [trap(ms, "That is the survivors' average itself. Subtract the average of all funds.", 0.06)] },
                explain: `${ms} − ${ma} = ${show(ms - ma, 2)} points. Closed funds are the bad ones, so leaving them out makes the list look better than the real average.`,
            };
        },
    },
    {
        id: "simpson-rate",
        world: 2,
        title: "The overall rate",
        story: "You tested two checkout designs. Visitors fall into two groups: returning visitors (they buy easily) and new visitors (they buy less). First, work out how design A did overall.",
        hint: "Overall rate = total orders ÷ total visitors, added over BOTH groups. Do not average the two group rates, because the groups have different sizes.",
        learned: "An overall rate weighs each group by its size. Averaging two rates without weights is a common mistake.",
        quiz: { q: "Group 1: 90 of 100 buy. Group 2: 10 of 400 buy. What is the overall rate?", options: ["50%", "20%", "25%"], answer: 1 },
        make(seed) {
            const d = simpsonData(seed);
            const overall = overallRate(d.a) * 100;
            const plain = ((d.a.x[0] / d.a.n[0] + d.a.x[1] / d.a.n[1]) / 2) * 100;
            return {
                prompt: "What was design A's overall conversion rate, as a percent? Round to 1 decimal.",
                facts: [`Design A, ${d.segments[0]}: ${d.a.x[0]} of ${d.a.n[0]} bought`, `Design A, ${d.segments[1]}: ${d.a.x[1]} of ${d.a.n[1]} bought`],
                chart: simpsonChart(d),
                input: { kind: "number", answer: overall, tolAbs: 0.11, unit: "%", traps: [trap(plain, "You averaged the two group rates. The groups differ in size, so add up orders and visitors first.", 0.11)] },
                explain: `(${d.a.x[0]} + ${d.a.x[1]}) ÷ (${d.a.n[0]} + ${d.a.n[1]}) = ${show(overall, 1)}%.`,
            };
        },
    },
    {
        id: "simpson-decide",
        world: 2,
        title: "Simpson's paradox",
        story: "Now compare the two designs. Look at each group, then at the total. Something odd is going on.",
        hint: "Compare A and B inside each group first. Then compare the overall bars. Who saw which kind of visitors?",
        learned: "Simpson's paradox: a trend in each group can flip when the groups are combined. A hidden group variable (here, visitor type) decides who got which design. Compare like with like.",
        quiz: { q: "A wins in every group but B wins overall. Which number should guide the decision?", options: ["The overall rate", "The group rates, when visitor type was not randomised evenly", "Whichever is larger"], answer: 1 },
        make(seed) {
            const d = simpsonData(seed);
            const r = rngFor("simpson-decide", seed);
            const rate = (c: Counts, i: number) => c.x[i] / c.n[i];
            return {
                prompt: "Which statement is right?",
                facts: [`${d.segments[0]}: A ${show(rate(d.a, 0) * 100, 1)}% vs B ${show(rate(d.b, 0) * 100, 1)}%`, `${d.segments[1]}: A ${show(rate(d.a, 1) * 100, 1)}% vs B ${show(rate(d.b, 1) * 100, 1)}%`, `Overall: A ${show(overallRate(d.a) * 100, 1)}% vs B ${show(overallRate(d.b) * 100, 1)}%`, `Share of new visitors: A ${show((d.a.n[1] / (d.a.n[0] + d.a.n[1])) * 100, 0)}%, B ${show((d.b.n[1] / (d.b.n[0] + d.b.n[1])) * 100, 0)}%`],
                chart: simpsonChart(d),
                input: choiceInput(r, ["B is better: it wins overall, and overall is what counts.", "A is better in both groups. B only looks better overall because it met more of the easy visitors.", "The data contradict each other, so the result is just noise."], 1),
                explain: "Design A wins in both groups. B's overall lead comes from the mix: B was shown mostly to returning visitors, who buy easily. Comparing inside each group removes that effect.",
            };
        },
    },
];

function simpsonChart(d: ReturnType<typeof simpsonData>) {
    const rate = (c: Counts, i: number) => c.x[i] / c.n[i];
    const row = (c: Counts, name: string) => ({
        name,
        values: [rate(c, 0), rate(c, 1), overallRate(c)],
        notes: [`${c.x[0]}/${c.n[0]}`, `${c.x[1]}/${c.n[1]}`, `${c.x[0] + c.x[1]}/${c.n[0] + c.n[1]}`],
    });
    return { kind: "groupbars" as const, groups: [d.segments[0], d.segments[1], "Overall"], series: [row(d.a, "Design A"), row(d.b, "Design B")] };
}

// ---------- world 4: estimation ----------
function sampleOf(r: Rng, n: number, mu: number, sigma: number) {
    return Array.from({ length: n }, () => round(gauss(r, mu, sigma), 1));
}

export const WORLD4: Level[] = [
    {
        id: "se",
        world: 3,
        title: "How shaky is the mean?",
        story: "You measured the average session length of a small sample. Another sample would give a slightly different mean. The standard error says by how much.",
        hint: "Standard error of the mean = s ÷ √n. Use the s and n shown.",
        learned: "The standard deviation s describes the spread of the data. The standard error s ÷ √n describes the spread of the sample MEAN, and it shrinks as n grows.",
        quiz: { q: "To cut the standard error in half, how much more data do you need?", options: ["Twice as much", "Four times as much", "Half as much"], answer: 1 },
        make(seed) {
            const r = rngFor("se", seed);
            const n = pick(r, [16, 25, 36]);
            const xs = sampleOf(r, n, pick(r, [40, 60, 90]), pick(r, [8, 12, 15, 20]));
            const m = round(mean(xs), 2);
            const s = round(sd(xs), 2);
            return {
                prompt: "What is the standard error of the mean? Round to 2 decimals.",
                facts: [`n = ${n}`, `Mean = ${m}`, `Sample sd s = ${s}`],
                chart: { kind: "dots", values: xs, marks: [{ at: m, label: "mean" }], unit: "s" },
                input: { kind: "number", answer: s / Math.sqrt(n), tolAbs: 0.011, traps: [trap(s, "That is the spread of the data. The standard error divides it by √n.", 0.011), trap(s / n, "You divided by n. Divide by the square root of n.", 0.011)] },
                explain: `${s} ÷ √${n} = ${show(s / Math.sqrt(n), 3)}.`,
            };
        },
    },
    {
        id: "ci",
        world: 3,
        title: "A confidence interval",
        story: "\"The mean is 104\" is not enough. Give a range. A 95% confidence interval for a mean is: mean ± t* × standard error.",
        hint: "Standard error = s ÷ √n. Margin = t* × SE. Lower bound = mean − margin. The t* value for your sample size is given.",
        learned: "A 95% CI is mean ± t* × SE. With small samples t* is bigger than 1.96, so the interval is wider.",
        quiz: { q: "Which makes a confidence interval narrower?", options: ["A bigger sample", "A higher confidence level", "More spread in the data"], answer: 0 },
        make(seed) {
            const r = rngFor("ci", seed);
            const n = pick(r, [9, 16, 25]);
            const xs = sampleOf(r, n, 100, 18);
            const m = round(mean(xs), 2);
            const s = round(sd(xs), 2);
            const tStar = round(tInv(0.975, n - 1), 3);
            const se = s / Math.sqrt(n);
            const lower = m - tStar * se;
            return {
                prompt: "What is the LOWER end of the 95% confidence interval? Round to 1 decimal.",
                facts: [`n = ${n}, mean = ${m}, s = ${s}`, `t* for ${n - 1} degrees of freedom = ${tStar}`],
                chart: { kind: "dots", values: xs, marks: [{ at: m, label: "mean" }], unit: "" },
                input: { kind: "number", answer: lower, tolAbs: 0.06, traps: [trap(m - 1.96 * se, "That used 1.96 (the normal value). For a small sample use the t* given.", 0.06), trap(m + tStar * se, "That is the upper end. You were asked for the lower end.", 0.06)] },
                explain: `SE = ${show(se, 3)}, margin = ${tStar} × ${show(se, 3)} = ${show(tStar * se, 2)}. Interval: ${show(lower, 1)} to ${show(m + tStar * se, 1)}.`,
            };
        },
    },
    {
        id: "margin",
        world: 3,
        title: "How many people do I need?",
        story: "You are polling users. You want the 95% margin of error to be small enough to act on. The spread of the data is known: σ.",
        hint: "Margin = 1.96 × σ ÷ √n. Slide n until the margin bar fits inside the target. Or solve n = (1.96 × σ ÷ margin)².",
        learned: "The margin shrinks with √n: to halve the margin you need four times the sample. n = (1.96 σ ÷ margin)².",
        quiz: { q: "Your margin is 4 with n = 100. About what n gives margin 2?", options: ["200", "400", "800"], answer: 1 },
        make(seed) {
            const r = rngFor("margin", seed);
            const sigma = pick(r, [10, 12, 15]);
            const target = pick(r, [1.5, 2, 3]);
            const need = Math.ceil((normInv(0.975) * sigma / target) ** 2);
            const chartAt = (n: number) => ({ kind: "margin" as const, margin: marginFor(n, sigma), target, n });
            return {
                prompt: `Choose the sample size n so the 95% margin of error is at most ±${target}.`,
                facts: [`σ = ${sigma}`, `Target margin = ${target}`],
                chart: chartAt(10),
                chartAt,
                input: { kind: "slider", min: 5, max: 600, step: 1, start: 10, lo: need, hi: 600, label: "Sample size n", tooLow: "The margin is still wider than the target. You need more people.", tooHigh: "" },
                explain: `n = (1.96 × ${sigma} ÷ ${target})² = ${show((normInv(0.975) * sigma / target) ** 2, 1)}, so you need at least ${need}.`,
            };
        },
    },
    {
        id: "coverage",
        world: 3,
        title: "What \"95%\" really means",
        story: "We know the true average here: 50 (the dashed line). Each bar is a confidence interval from a fresh random sample of 25 people. Count the intervals that MISSED the truth.",
        hint: "Count the red bars: the ones that do not cross the dashed line.",
        learned: "A 95% confidence level is about the METHOD: if you repeated the study many times, about 95% of the intervals would catch the true value. Any single interval either has it or does not. It is not \"a 95% chance the truth is in this one\".",
        quiz: { q: "What does a 95% confidence interval mean?", options: ["There is a 95% chance the true mean is inside this particular interval", "Intervals built this way catch the true mean in about 95% of repeated studies", "95% of the data lies inside the interval"], answer: 1 },
        make(seed) {
            const r = rngFor("coverage", seed);
            const conf = [0.8, 0.9, 0.95][seed % 3];
            const intervals = coverageRun(r, 40, 25, conf);
            const misses = intervals.filter((i) => i.miss).length;
            return {
                prompt: `These are 40 intervals at ${Math.round(conf * 100)}% confidence. How many of them missed the true mean (50)?`,
                facts: [`Confidence level: ${Math.round(conf * 100)}%`, `Expected misses in the long run: about ${show(40 * (1 - conf), 1)} of 40`],
                chart: { kind: "coverage", intervals, truth: 50 },
                input: { kind: "number", answer: misses, tolAbs: 0 },
                explain: `${misses} of 40 missed. At ${Math.round(conf * 100)}% you expect about ${show(40 * (1 - conf), 1)} misses, give or take. In real life you never see the dashed line, so you cannot tell which ones missed.`,
            };
        },
    },
];
