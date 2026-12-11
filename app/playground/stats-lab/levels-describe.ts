// Stats Lab, worlds 1 and 2: describing data and distributions (no React here).
import { boxStats, iqr, mean, median, outlierIndexes, quantile, sd, skewness, sorted, variance } from "./describe";
import { binomPmf, normCdf, poissonCdf, poissonPmf } from "./math";
import { exponential, gauss, int, pick, uniform, type Rng } from "./rng";
import { choiceInput, rngFor, round, show, type Level, type Trap } from "./types";

const ints = (r: Rng, n: number, lo: number, hi: number) => Array.from({ length: n }, () => int(r, lo, hi));
const list = (xs: number[]) => xs.join(", ");
const trap = (value: number, message: string, tol = 0.011): Trap => ({ value, tol, message });

// ---------- world 1: describing data ----------
export const WORLD1: Level[] = [
    {
        id: "mean",
        world: 0,
        title: "The average",
        story: "Your product team tracks daily signups. The boss asks: \"How many signups do we get on an average day?\"",
        hint: "Add all the values, then divide by how many values there are.",
        learned: "The mean is the sum divided by the count. It uses every value, so one huge value pulls it up.",
        quiz: { q: "Signups are 10, 12, 11, 13, 54. What happens to the mean if the 54 becomes 14?", options: ["It goes down a lot", "It stays the same", "It goes down a little"], answer: 0 },
        make(seed) {
            const r = rngFor("mean", seed);
            const xs = ints(r, int(r, 6, 9), 18, 62);
            const m = mean(xs);
            return {
                prompt: "What is the mean number of signups per day? Round to 1 decimal.",
                facts: [`Signups: ${list(xs)}`, `Days: ${xs.length}`],
                chart: { kind: "dots", values: xs, marks: [], unit: "signups" },
                input: { kind: "number", answer: m, tolAbs: 0.06, traps: [trap(median(xs), "That is the median (the middle value). The mean adds everything up and divides by the count.", 0.06), trap(xs.reduce((a, b) => a + b, 0), "That is the total. Divide it by the number of days.", 0.5)] },
                explain: `The sum is ${xs.reduce((a, b) => a + b, 0)} and there are ${xs.length} days, so the mean is ${show(m, 2)}.`,
            };
        },
    },
    {
        id: "median",
        world: 0,
        title: "The middle value",
        story: "One day a customer bought in bulk and the numbers look odd. The median ignores that kind of surprise.",
        hint: "Sort the values from small to big. With an odd count take the middle one. With an even count take the mean of the two middle ones.",
        learned: "The median is the middle of the sorted values. It barely moves when one value is extreme.",
        quiz: { q: "Why is the median called \"robust\"?", options: ["It is always equal to the mean", "One extreme value hardly changes it", "It uses every value in the sum"], answer: 1 },
        make(seed) {
            const r = rngFor("median", seed);
            const n = int(r, 0, 1) ? 8 : 9;
            const xs = ints(r, n - 1, 12, 40);
            xs.splice(int(r, 0, n - 1), 0, int(r, 90, 150));
            const s = sorted(xs);
            const med = median(xs);
            const upper = s[Math.floor(n / 2)];
            return {
                prompt: "What is the median order size?",
                facts: [`Order sizes (not sorted): ${list(xs)}`, `${n} orders`],
                chart: { kind: "dots", values: xs, unit: "items" },
                input: { kind: "number", answer: med, tolAbs: 0.01, traps: [trap(mean(xs), "That is the mean. The median is the middle value of the sorted list.", 0.06), ...(n % 2 === 0 ? [trap(upper, "With an even count there are two middle values. Take their mean.")] : [])] },
                explain: `Sorted: ${list(s)}. ${n % 2 ? `The middle one is ${med}.` : `The two middle values are ${s[n / 2 - 1]} and ${s[n / 2]}, so the median is ${show(med)}.`} The mean would be ${show(mean(xs), 1)}, pulled up by the big order.`,
            };
        },
    },
    {
        id: "sd",
        world: 0,
        title: "How spread out?",
        story: "Two checkout pages have the same average load time. The one with the bigger spread feels random to users. Measure the spread with the standard deviation of this sample of page loads.",
        hint: "s = √( Σ(x − mean)² ÷ (n − 1) ). Square each distance from the mean, add them, divide by n − 1, then take the square root.",
        learned: "For a sample, divide by n − 1, not n. The sample mean is closer to your data than the true mean is, so dividing by n would come out a little too small.",
        quiz: { q: "You have a sample of 5 values. Which divisor gives the sample variance?", options: ["5", "4", "6"], answer: 1 },
        make(seed) {
            const r = rngFor("sd", seed);
            const xs = ints(r, 6, 4, 22);
            const m = mean(xs);
            const s = sd(xs);
            return {
                prompt: "What is the sample standard deviation? Round to 2 decimals.",
                facts: [`Load times (s): ${list(xs)}`, `Mean = ${show(m, 3)}`, `n = ${xs.length}`],
                chart: { kind: "dots", values: xs, marks: [{ at: m, label: "mean" }], unit: "s" },
                input: { kind: "number", answer: s, tolAbs: 0.02, traps: [trap(sd(xs, 0), "You divided by n. For a sample, divide by n − 1.", 0.02), trap(variance(xs), "That is the variance. Take the square root to get the standard deviation.", 0.02)] },
                explain: `The squared distances add up to ${show(variance(xs) * (xs.length - 1), 2)}. Divide by ${xs.length - 1} to get the variance ${show(variance(xs), 2)}, then the square root is ${show(s, 2)}.`,
            };
        },
    },
    {
        id: "popvar",
        world: 0,
        title: "The whole team",
        story: "Now you know every value, not just a sample: the ages of all 5 people on the team. There is nothing to estimate, so the rule changes.",
        hint: "Population variance = Σ(x − mean)² ÷ n. Divide by n here, because this is the whole population.",
        learned: "Whole population: divide by n. A sample used to estimate a bigger population: divide by n − 1.",
        quiz: { q: "A table lists every order from last month and you want its spread. Which one fits?", options: ["Divide by n − 1", "Divide by n", "Divide by n + 1"], answer: 1 },
        make(seed) {
            const r = rngFor("popvar", seed);
            const xs = ints(r, 5, 22, 48);
            const m = mean(xs);
            return {
                prompt: "What is the population variance of these ages? Round to 2 decimals.",
                facts: [`Ages of the whole team: ${list(xs)}`, `Mean = ${show(m, 2)}`],
                chart: { kind: "dots", values: xs, marks: [{ at: m, label: "mean" }], unit: "years" },
                input: { kind: "number", answer: variance(xs, 0), tolAbs: 0.02, traps: [trap(variance(xs, 1), "You divided by n − 1. This is the whole team, so divide by n.", 0.02), trap(sd(xs, 0), "That is the standard deviation. You need the variance (no square root).", 0.02)] },
                explain: `The squared distances add up to ${show(variance(xs, 0) * 5, 2)}. Divide by 5 to get ${show(variance(xs, 0), 2)}.`,
            };
        },
    },
    {
        id: "percentile",
        world: 0,
        title: "Percentiles",
        story: "Your API team promises \"90% of requests finish fast\". That is a percentile. Spreadsheets compute it with PERCENTILE.INC, and so do we.",
        hint: "Sort the values. The position is (n − 1) × p, counting from 0. If it falls between two values, go that fraction of the way between them.",
        learned: "PERCENTILE.INC (R type 7): position = (n − 1) × p, then interpolate. Other tools use other definitions, so small samples can differ a little.",
        quiz: { q: "What does \"the 90th percentile is 300 ms\" say?", options: ["About 90% of requests took 300 ms or less", "The average request took 300 ms", "90 requests took exactly 300 ms"], answer: 0 },
        make(seed) {
            const r = rngFor("percentile", seed);
            const p = pick(r, [0.25, 0.75, 0.9]);
            const xs = ints(r, int(r, 9, 14), 110, 480);
            const s = sorted(xs);
            const n = xs.length;
            const q = quantile(xs, p);
            const pos = (n - 1) * p;
            const rank = s[Math.ceil(p * n) - 1];
            const type6 = (() => {
                const k = (n + 1) * p - 1;
                const lo = Math.max(0, Math.min(n - 1, Math.floor(k)));
                const hi = Math.min(n - 1, lo + 1);
                return s[lo] + (k - Math.floor(k)) * (s[hi] - s[lo]);
            })();
            const traps = [trap(rank, "That is the \"nearest rank\" method. Use interpolation: position (n − 1) × p.", 0.005), trap(type6, "That is a different definition (position (n + 1) × p). Use position (n − 1) × p.", 0.005), trap(s[n - 1], "That is the maximum.", 0.005)];
            return {
                prompt: `What is the ${Math.round(p * 100)}th percentile (PERCENTILE.INC) of these response times? Round to 2 decimals.`,
                facts: [`Response times (ms), sorted: ${list(s)}`, `n = ${n}, so the position is (${n} − 1) × ${p} = ${show(pos, 3)} (counting from 0)`],
                chart: { kind: "dots", values: xs, box: true, unit: "ms", marks: [] },
                input: { kind: "number", answer: q, tolAbs: 0.01, unit: "ms", traps },
                explain: `Position ${show(pos, 3)} sits between ${s[Math.floor(pos)]} and ${s[Math.ceil(pos)]}, so the percentile is ${show(q, 2)}.`,
            };
        },
    },
    {
        id: "outliers",
        world: 0,
        title: "Spot the outliers",
        story: "A box plot marks points that sit far from the rest. The usual rule: anything below Q1 − 1.5 × IQR or above Q3 + 1.5 × IQR is flagged. These are the order totals of one day.",
        hint: "The box runs from Q1 to Q3, and IQR = Q3 − Q1. The fences sit 1.5 IQR beyond the box. Tap every dot outside the fences.",
        learned: "Tukey's fences flag points beyond 1.5 × IQR from the box. Flagged does not mean wrong: look into why before you delete anything.",
        quiz: { q: "A point is flagged as an outlier. What should you do first?", options: ["Delete it", "Find out what it is (a typo, a bot, a real big customer)", "Replace it with the mean"], answer: 1 },
        make(seed) {
            // build data with 1 or 2 clearly planted outliers; retry until no point sits close to a fence
            for (let attempt = 0; attempt < 200; attempt++) {
                const r = rngFor("outliers", seed * 1000 + attempt);
                const n = int(r, 13, 16);
                const xs = Array.from({ length: n }, () => Math.round(gauss(r, 60, 8)));
                const b0 = boxStats(xs);
                const spread = b0.q3 - b0.q1;
                const k = int(r, 1, 2);
                for (let j = 0; j < k; j++) {
                    const high = j === 0 ? true : r() < 0.5;
                    xs[j] = Math.round(high ? b0.q3 + 1.5 * spread + uniform(r, 8, 22) : b0.q1 - 1.5 * spread - uniform(r, 8, 22));
                }
                const b = boxStats(xs);
                const margin = 2;
                const clear = xs.every((x) => Math.abs(x - b.lowFence) > margin && Math.abs(x - b.highFence) > margin);
                const flagged = outlierIndexes(xs);
                if (!clear || flagged.length === 0) continue;
                return {
                    prompt: "Tap every point that is an outlier by the 1.5 × IQR rule, then press Check.",
                    facts: [`Q1 = ${show(b.q1)}, Q3 = ${show(b.q3)}, IQR = ${show(iqr(xs))}`, `Fences: ${show(b.lowFence)} and ${show(b.highFence)}`],
                    chart: { kind: "dots" as const, values: xs, box: true, fences: true, unit: "$" },
                    input: { kind: "pick" as const, count: flagged.length, correct: flagged },
                    explain: `Values below ${show(b.lowFence)} or above ${show(b.highFence)} are flagged: ${list(flagged.map((i) => xs[i]))}.`,
                };
            }
            throw new Error("outliers: no clean dataset");
        },
    },
    {
        id: "skew",
        world: 0,
        title: "Which way does it lean?",
        story: "A histogram shows the shape of the data. When one tail is long, the data is skewed and the mean and the median drift apart.",
        hint: "Find the long thin tail. A tail to the right means right-skewed (positive skew). A tail to the left means left-skewed.",
        learned: "Right-skewed data has a long tail to the right and a mean above the median. Money, waiting times and file sizes are often right-skewed.",
        quiz: { q: "In right-skewed data, how do the mean and the median compare?", options: ["Mean is above the median", "Mean is below the median", "They are always equal"], answer: 0 },
        make(seed) {
            const r = rngFor("skew", seed);
            const want = seed % 3; // 0 right, 1 left, 2 symmetric
            for (let attempt = 0; attempt < 200; attempt++) {
                const xs = Array.from({ length: 70 }, () => (want === 0 ? exponential(r, 12) : want === 1 ? 80 - exponential(r, 12) : gauss(r, 50, 10))).map((x) => round(x, 1));
                const g = skewness(xs);
                const kind = g > 0.6 ? 0 : g < -0.6 ? 1 : Math.abs(g) < 0.3 ? 2 : -1;
                if (kind !== want) continue;
                return {
                    prompt: "How would you describe this distribution?",
                    facts: [`${xs.length} values`],
                    chart: { kind: "hist" as const, values: xs, unit: "" },
                    input: { kind: "choice" as const, options: ["Right-skewed (long tail to the right)", "Left-skewed (long tail to the left)", "Roughly symmetric"], correct: kind },
                    explain: `The skewness is ${show(g, 2)}: ${kind === 0 ? "positive, so the tail points right" : kind === 1 ? "negative, so the tail points left" : "close to 0, so the two sides look alike"}. Mean ${show(mean(xs), 1)}, median ${show(median(xs), 1)}.`,
                };
            }
            throw new Error("skew: no clean dataset");
        },
    },
    {
        id: "summary",
        world: 0,
        title: "Pick the right summary",
        story: "Mean, median or mode? The right one depends on the data and on the question you are asked.",
        hint: "Skewed numbers with a typical value wanted: median. Categories: mode (the most common). A total from an average: mean.",
        learned: "Median for typical values in skewed data, mode for categories, mean when you need totals (mean × count = total).",
        quiz: { q: "Which summary can you use for a column of browser names?", options: ["Mean", "Median", "Mode"], answer: 2 },
        make(seed) {
            const r = rngFor("summary", seed);
            const scenario = seed % 3;
            const options = ["Mean", "Median", "Mode"];
            if (scenario === 0) {
                const xs = Array.from({ length: 60 }, () => round(exponential(r, 30) + 8, 0));
                return { prompt: "A shop's order values are below. A friend asks what a TYPICAL order looks like. Which summary fits best?", facts: [`Mean ${show(mean(xs), 1)}, median ${show(median(xs), 1)}`], chart: { kind: "hist", values: xs, unit: "$" }, input: choiceInput(r, options, 1), explain: `The data is right-skewed (a few big orders), so the mean (${show(mean(xs), 1)}) is pulled up. The median (${show(median(xs), 1)}) is a better "typical".` };
            }
            if (scenario === 1) {
                const names = ["Chrome", "Safari", "Firefox", "Edge"];
                const counts = [int(r, 55, 70), int(r, 20, 30), int(r, 8, 14), int(r, 3, 7)];
                const top = counts.indexOf(Math.max(...counts));
                return { prompt: "These are the browsers of last week's visitors. Which browser is the most common? Which summary answers that?", facts: [names.map((n, i) => `${n}: ${counts[i]}`).join(", "), `The most common is ${names[top]}`], chart: { kind: "bars", labels: names, values: counts }, input: choiceInput(r, options, 2), explain: "Browser names are categories. You cannot average them. The mode is the most common value." };
            }
            const xs = Array.from({ length: 40 }, () => round(gauss(r, 25, 6), 0));
            const orders = int(r, 4, 9) * 1000;
            return { prompt: `Finance expects ${orders.toLocaleString("en-US")} orders next month and wants the total revenue. Which per-order summary lets you get the total?`, facts: [`Recent order values: mean ${show(mean(xs), 1)}, median ${show(median(xs), 1)}`], chart: { kind: "dots", values: xs, unit: "$" }, input: choiceInput(r, options, 0), explain: `Total = mean × count. ${orders.toLocaleString("en-US")} × ${show(mean(xs), 2)} ≈ ${Math.round(orders * mean(xs)).toLocaleString("en-US")}. A median times the count would not add up to the total.` };
        },
    },
];

// ---------- world 2: distributions ----------
const zTable = "Φ(z): z=0.5 → 0.6915, z=1 → 0.8413, z=1.5 → 0.9332, z=2 → 0.9772 (and Φ(−z) = 1 − Φ(z))";

export const WORLD2: Level[] = [
    {
        id: "shape",
        world: 1,
        title: "Name that shape",
        story: "Before any formula, look at the histogram. Its shape tells you which tools make sense.",
        hint: "Count the peaks. One round hump is bell-shaped. Two humps with a gap means two different groups mixed together. A flat top is uniform.",
        learned: "Two peaks usually mean two groups (for example desktop and mobile). Do not summarise them with one mean.",
        quiz: { q: "Load times have two clear peaks. What is the best next step?", options: ["Report one mean", "Split the data by group and look at each", "Delete the smaller peak"], answer: 1 },
        make(seed) {
            const r = rngFor("shape", seed);
            const kind = seed % 3; // 0 bell, 1 two peaks, 2 flat
            const n = 200;
            const xs = Array.from({ length: n }, () => (kind === 0 ? gauss(r, 50, 10) : kind === 1 ? (r() < 0.5 ? gauss(r, 30, 5) : gauss(r, 70, 5)) : uniform(r, 20, 80))).map((x) => round(x, 1));
            return {
                prompt: "Which description fits this histogram best?",
                facts: [`${n} values`],
                chart: { kind: "hist", values: xs },
                input: choiceInput(r, ["Bell-shaped: one peak, symmetric", "Two peaks: two groups mixed together", "Uniform: flat, every value about equally likely"], kind),
                explain: kind === 0 ? "One symmetric hump: bell-shaped, like a normal distribution." : kind === 1 ? "Two separate humps: two groups were mixed into one column." : "A flat top: every range is about equally likely, a uniform shape.",
            };
        },
    },
    {
        id: "zscore",
        world: 1,
        title: "How unusual is it?",
        story: "A z-score tells you how many standard deviations a value sits from the mean. It lets you compare things on different scales.",
        hint: "z = (x − mean) ÷ sd. A value below the mean gives a negative z.",
        learned: "z = (x − μ) ÷ σ. Roughly 95% of normal data has |z| < 2, so |z| above 3 is rare.",
        quiz: { q: "A score has z = −1.5. What does that mean?", options: ["1.5 standard deviations below the mean", "1.5 points below the mean", "1.5 times the mean"], answer: 0 },
        make(seed) {
            const r = rngFor("zscore", seed);
            const mu = pick(r, [60, 100, 250, 500]);
            const sigma = pick(r, [5, 10, 15, 20]) * (mu >= 250 ? 2 : 1);
            const z = pick(r, [-2.5, -1.5, -0.5, 0.8, 1.2, 2, 2.4]);
            const x = round(mu + z * sigma, 1);
            const zz = (x - mu) / sigma;
            return {
                prompt: `A page load took ${x} ms. Loads follow a normal distribution with mean ${mu} ms and sd ${sigma} ms. What is its z-score? Round to 2 decimals.`,
                facts: [`μ = ${mu}, σ = ${sigma}, x = ${x}`],
                chart: { kind: "normal", mu, sigma, mark: x, shade: "none", unit: "ms" },
                input: { kind: "number", answer: zz, tolAbs: 0.011, traps: [trap(-zz, "The sign is flipped. Subtract the mean from x, not the other way round.", 0.011), trap(x - mu, "That is the distance in ms. Divide it by the standard deviation.", 0.011)] },
                explain: `z = (${x} − ${mu}) ÷ ${sigma} = ${show(zz, 2)}.`,
            };
        },
    },
    {
        id: "normprob",
        world: 1,
        title: "Area under the bell",
        story: "On a normal curve, the area to the left of a value is the share of data below it. That share is Φ(z).",
        hint: "First find z = (x − μ) ÷ σ. Then look up Φ(z) in the table. For a negative z use Φ(−z) = 1 − Φ(z). Answer as a percent.",
        learned: "The share of a normal population below x is Φ(z) with z = (x − μ) ÷ σ. About 68% lie within 1 sd and 95% within 2 sd.",
        quiz: { q: "About what share of normal data lies within 2 standard deviations of the mean?", options: ["68%", "95%", "99.9%"], answer: 1 },
        make(seed) {
            const r = rngFor("normprob", seed);
            const mu = pick(r, [70, 100, 500]);
            const sigma = pick(r, [8, 10, 12, 50]) * (mu === 500 ? 1 : mu === 100 ? 1.5 : 1);
            const z = pick(r, [-2, -1.5, -1, -0.5, 0.5, 1, 1.5, 2]);
            const x = round(mu + z * sigma, 2);
            const ans = normCdf((x - mu) / sigma) * 100;
            return {
                prompt: `Scores are normal with mean ${mu} and sd ${show(sigma, 1)}. What percent of people score below ${x}? Round to 1 decimal.`,
                facts: [zTable],
                chart: { kind: "normal", mu, sigma, mark: x, shade: "below" },
                input: { kind: "number", answer: ans, tolAbs: 0.6, unit: "%", traps: [trap(100 - ans, "That is the share ABOVE the value. You were asked for below.", 0.6)] },
                explain: `z = ${show((x - mu) / sigma, 2)}, and Φ(z) ≈ ${show(ans, 1)}%.`,
            };
        },
    },
    {
        id: "binomial",
        world: 1,
        title: "Counting successes",
        story: "Out of n users, how many click? When every user acts independently with the same probability p, the count follows a binomial distribution.",
        hint: "P(X = k) = C(n, k) × p^k × (1 − p)^(n − k). C(n, k) = n! ÷ (k! (n − k)!). Answer as a percent.",
        learned: "Binomial: n independent yes/no trials with the same chance p. The mean count is n × p.",
        quiz: { q: "Which situation is NOT a good fit for a binomial count?", options: ["Clicks among 50 independent visitors", "Heads in 20 coin flips", "Number of bugs per file (any whole number, no fixed n)"], answer: 2 },
        make(seed) {
            const r = rngFor("binomial", seed);
            const n = pick(r, [8, 10, 12]);
            const p = pick(r, [0.2, 0.3, 0.5]);
            const k = Math.max(1, Math.round(n * p) + pick(r, [-1, 0, 1]));
            const ks = Array.from({ length: n + 1 }, (_, i) => i);
            const ps = ks.map((i) => binomPmf(i, n, p));
            const ans = ps[k] * 100;
            return {
                prompt: `Each of ${n} visitors clicks with probability ${p}. What is the probability that exactly ${k} click? Answer in percent, 1 decimal.`,
                facts: [`n = ${n}, p = ${p}, k = ${k}`, `Expected clicks: n × p = ${show(n * p, 1)}`],
                chart: { kind: "pmf", ks, ps, highlight: [k] },
                input: { kind: "number", answer: ans, tolAbs: 0.15, unit: "%", traps: [trap(ps.slice(0, k + 1).reduce((a, b) => a + b, 0) * 100, "That is P(X ≤ k), at most k. You need exactly k.", 0.15)] },
                explain: `C(${n}, ${k}) × ${p}^${k} × ${show(1 - p)}^${n - k} = ${show(ans, 2)}%.`,
            };
        },
    },
    {
        id: "poisson",
        world: 1,
        title: "Events per minute",
        story: "Errors arrive at random, about λ per minute, with no upper limit. Counts like this follow a Poisson distribution.",
        hint: "P(X = k) = e^(−λ) × λ^k ÷ k!. For \"at least k\", use 1 − P(X ≤ k − 1) = 1 − (P(0) + … + P(k − 1)).",
        learned: "Poisson counts events in a fixed window when events are independent and happen at a steady average rate λ. Its mean and variance are both λ.",
        quiz: { q: "For a Poisson count with λ = 4, what is the variance?", options: ["2", "4", "16"], answer: 1 },
        make(seed) {
            const r = rngFor("poisson", seed);
            const lambda = pick(r, [2, 3, 4]);
            const k = lambda + pick(r, [1, 2, 3]);
            const ks = Array.from({ length: 13 }, (_, i) => i);
            const ps = ks.map((i) => poissonPmf(i, lambda));
            const ans = (1 - poissonCdf(k - 1, lambda)) * 100;
            return {
                prompt: `A service logs ${lambda} errors per minute on average. What is the probability of ${k} or more errors in one minute? Answer in percent, 1 decimal.`,
                facts: [`λ = ${lambda}, k = ${k}`],
                chart: { kind: "pmf", ks, ps, highlight: ks.filter((i) => i >= k) },
                input: { kind: "number", answer: ans, tolAbs: 0.15, unit: "%", traps: [trap(poissonPmf(k, lambda) * 100, "That is exactly k. \"At least k\" adds every count from k upward.", 0.15), trap(poissonCdf(k, lambda) * 100, "That is P(X ≤ k), at most k. You need k or more.", 0.15)] },
                explain: `P(X ≥ ${k}) = 1 − P(X ≤ ${k - 1}) = ${show(ans, 2)}%.`,
            };
        },
    },
    {
        id: "clt",
        world: 1,
        title: "The central limit theorem",
        story: "Page-view times are very skewed (a few visits last forever). But the AVERAGE of many visits is bell-shaped. Each histogram shows 1500 sample means. Make the means look bell-shaped.",
        hint: "Raise the sample size n until the histogram of means is symmetric and fits the dashed bell curve. The rule of thumb: skewness of the mean is 2 ÷ √n for this population. Get it to 0.3 or less.",
        learned: "Averages of many independent values are close to normal, whatever the shape of the data. Their spread is σ ÷ √n, so a bigger n gives a narrower, more normal curve.",
        quiz: { q: "You average 100 values instead of 25. How does the spread of the average change?", options: ["Halves (÷ 2)", "Stays the same", "Drops by a quarter (÷ 4)"], answer: 0 },
        make(seed) {
            const mkChart = (n: number) => {
                const r = rngFor("clt", seed * 1000 + n);
                const means = Array.from({ length: 1500 }, () => {
                    let s = 0;
                    for (let i = 0; i < n; i++) s += exponential(r, 10);
                    return s / n;
                });
                return { kind: "hist" as const, values: means, normal: { mu: 10, sigma: 10 / Math.sqrt(n) }, xLabel: `mean of ${n}` };
            };
            const lo = Math.ceil((2 / 0.3) ** 2);
            return {
                prompt: "Choose the sample size n. Each dot of the histogram is the mean of n visits.",
                facts: ["Population: exponential, mean 10 s, sd 10 s (skewness 2)", "Theory: sd of the mean = 10 ÷ √n, skewness = 2 ÷ √n"],
                chart: mkChart(1),
                chartAt: mkChart,
                input: { kind: "slider", min: 1, max: 200, step: 1, start: 1, lo, hi: 200, label: "Sample size n", tooLow: "Still lopsided. The means keep a long right tail. Try a bigger n.", tooHigh: "" },
                explain: `With n = ${lo}, the skewness of the average is 2 ÷ √${lo} ≈ 0.3, and the sd shrinks to 10 ÷ √${lo} ≈ ${show(10 / Math.sqrt(lo), 2)}.`,
            };
        },
    },
];
