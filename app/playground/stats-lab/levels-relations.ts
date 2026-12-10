// Stats Lab, world 7: relationships, correlation and regression (no React here).
import { correlation, mean, ols, sd } from "./describe";
import { gauss, int, pick, shuffle, uniform } from "./rng";
import { choiceInput, rngFor, round, show, type Level, type Trap } from "./types";

const trap = (value: number, message: string, tol = 0.011): Trap => ({ value, tol, message });

/** Days with an ice cream sales number and a drowning number. Both just follow the weather: within one kind of day they are unrelated. */
export function iceCreamWorld(seed: number) {
    for (let attempt = 0; attempt < 500; attempt++) {
        const r = rngFor("confound", seed * 1000 + attempt);
        const xs: number[] = [];
        const ys: number[] = [];
        const group: number[] = [];
        for (let g = 0; g < 2; g++) {
            for (let i = 0; i < 12; i++) {
                xs.push(round(gauss(r, g ? 130 : 45, 12), 0)); // ice creams sold
                ys.push(round(Math.max(0, gauss(r, g ? 7 : 2.5, 1.4)), 1)); // drownings that day
                group.push(g);
            }
        }
        const within = [0, 1].map((g) => correlation(xs.filter((_, i) => group[i] === g), ys.filter((_, i) => group[i] === g)));
        if (correlation(xs, ys) > 0.75 && within.every((w) => Math.abs(w) < 0.3)) return { xs, ys, group, overall: correlation(xs, ys), within };
    }
    throw new Error("confound: no dataset");
}

/** Six points for the slope and R² levels: x = 1..6, y is a line plus noise, all whole numbers */
export function lineData(seed: number, id: string) {
    for (let attempt = 0; attempt < 500; attempt++) {
        const r = rngFor(id, seed * 1000 + attempt);
        const slope = pick(r, [-3, -2, 2, 3, 4]);
        const base = int(r, 5, 20) + (slope < 0 ? 18 : 0);
        const xs = [1, 2, 3, 4, 5, 6];
        const ys = xs.map((x) => Math.round(base + slope * x + gauss(r, 0, 2.2)));
        const f = ols(xs, ys);
        if (f.r2 > 0.6 && f.r2 < 0.97) return { xs, ys, fit: f };
    }
    throw new Error("line: no dataset");
}

export const WORLD7: Level[] = [
    {
        id: "corr",
        world: 6,
        title: "How tightly related?",
        story: "Does time on the page go with buying more? The correlation r is a number from −1 to +1: +1 is a perfect rising line, −1 a perfect falling line, 0 means no straight-line link.",
        hint: "r = covariance ÷ (sx × sy). The covariance, sx and sy are given. Keep the sign of the cloud.",
        learned: "Correlation r measures the strength and direction of a straight-line relationship. It says nothing about causes and it can miss curves.",
        quiz: { q: "The points rise from left to right but are scattered. What could r be?", options: ["−0.8", "0.0", "+0.5"], answer: 2 },
        make(seed) {
            const r = rngFor("corr", seed);
            const n = 9;
            const sign = pick(r, [1, -1]);
            const noise = pick(r, [4, 8, 12]);
            const xs = Array.from({ length: n }, () => round(uniform(r, 1, 10), 1));
            const ys = xs.map((x) => round(30 + sign * 4 * x + gauss(r, 0, noise), 1));
            const mx = mean(xs);
            const my = mean(ys);
            const cov = round(xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / (n - 1), 3);
            const sx = round(sd(xs), 3);
            const sy = round(sd(ys), 3);
            const rr = cov / (sx * sy);
            return {
                prompt: "What is the correlation r? Round to 2 decimals.",
                facts: [`covariance = ${cov}`, `sx = ${sx}, sy = ${sy}`, `n = ${n} points`],
                chart: { kind: "scatter", xs, ys, xLabel: "minutes on page", yLabel: "spend ($)" },
                input: { kind: "number", answer: rr, tolAbs: 0.011, traps: [trap(rr * rr, "That is r², not r. Do not square it.", 0.011), trap(cov / (sx * sx), "That is the slope. For r divide by sx × sy.", 0.011)] },
                explain: `r = ${cov} ÷ (${sx} × ${sy}) = ${show(rr, 3)}.`,
            };
        },
    },
    {
        id: "confound",
        world: 6,
        title: "Correlation is not causation",
        story: "Ice cream sales and drownings rise and fall together (the red and blue dots together form a rising cloud). Should the city ban ice cream? Look at the colours: blue dots are mild days, red dots are hot days.",
        hint: "Look inside one colour. Is there any rising pattern within the blue dots alone, or within the red dots alone?",
        learned: "A confounder (here, hot weather) can drive both variables. Within each kind of day the link disappears. Correlation alone cannot tell you what causes what: you need an experiment or a careful design.",
        quiz: { q: "Which is the best way to learn whether a feature CAUSES more purchases?", options: ["Compare users who used it with users who did not", "Randomly give it to half the users and compare", "Check the correlation with revenue"], answer: 1 },
        make(seed) {
            const w = iceCreamWorld(seed);
            const r = rngFor("confound-choice", seed);
            return {
                prompt: "What is the best explanation?",
                facts: [`Overall correlation r = ${show(w.overall, 2)}`, `Within mild days r = ${show(w.within[0], 2)}, within hot days r = ${show(w.within[1], 2)}`],
                chart: { kind: "scatter", xs: w.xs, ys: w.ys, group: w.group, groupNames: ["Mild days", "Hot days"], xLabel: "ice creams sold", yLabel: "drownings" },
                input: choiceInput(r, ["Ice cream causes drownings, so ban it", "Hot weather drives both: more swimming and more ice cream", "Drownings make people buy ice cream"], 1),
                explain: "On hot days more people swim (more drownings) and more people buy ice cream. Inside each kind of day, ice cream and drownings are unrelated. The weather is the confounder.",
            };
        },
    },
    {
        id: "slope",
        world: 6,
        title: "Draw the best line",
        story: "Regression draws the straight line that fits best: the one with the smallest sum of squared vertical distances. Its slope tells you how much y changes when x goes up by 1.",
        hint: "slope = Σ(x − x̄)(y − ȳ) ÷ Σ(x − x̄)². Work out each (x − x̄) and (y − ȳ), multiply, add up.",
        learned: "Least squares slope = Sxy ÷ Sxx and intercept = ȳ − slope × x̄. The line always passes through the point (x̄, ȳ).",
        quiz: { q: "A slope of 2.5 means:", options: ["When x rises by 1, the line predicts y rises by 2.5", "y is 2.5 times x", "x causes y to grow by 2.5"], answer: 0 },
        make(seed) {
            const d = lineData(seed, "slope");
            const mx = mean(d.xs);
            const my = mean(d.ys);
            return {
                prompt: "What is the slope of the least squares line? Round to 2 decimals.",
                facts: [`Points (x, y): ${d.xs.map((x, i) => `(${x}, ${d.ys[i]})`).join(" ")}`, `x̄ = ${show(mx, 2)}, ȳ = ${show(my, 3)}`],
                chart: { kind: "scatter", xs: d.xs, ys: d.ys, xLabel: "x", yLabel: "y" },
                input: { kind: "number", answer: d.fit.slope, tolAbs: 0.011, traps: [trap(d.fit.r, "That is the correlation r, not the slope.", 0.011), trap(d.fit.intercept, "That is the intercept (where the line meets x = 0).", 0.011)] },
                explain: `Sxy ÷ Sxx = ${show(d.fit.slope, 3)}. The intercept is ${show(my, 3)} − ${show(d.fit.slope, 3)} × ${show(mx, 2)} = ${show(d.fit.intercept, 2)}.`,
            };
        },
    },
    {
        id: "r2",
        world: 6,
        title: "How much does the line explain?",
        story: "The grey sticks are residuals: the gap between each point and the line. R² says what share of the variation in y the line accounts for.",
        hint: "R² = 1 − SSE ÷ SST. SSE is the sum of squared residuals (the grey sticks). SST is the total squared variation of y around its mean. Both are given.",
        learned: "R² = 1 − SSE ÷ SST, between 0 and 1. In simple regression it equals r². A good fit has residuals with no pattern. A curve in the residuals means a line is the wrong model.",
        quiz: { q: "R² = 0.64 in a simple regression. What is |r|?", options: ["0.80", "0.64", "0.41"], answer: 0 },
        make(seed) {
            const d = lineData(seed, "r2");
            const sse = round(d.fit.sse, 2);
            const sst = round(d.fit.sst, 2);
            const ans = 1 - sse / sst;
            return {
                prompt: "What is R² for this line? Round to 2 decimals.",
                facts: [`Line: y = ${show(d.fit.intercept, 2)} + ${show(d.fit.slope, 2)} x`, `SSE (sum of squared residuals) = ${sse}`, `SST (total variation of y) = ${sst}`],
                chart: { kind: "scatter", xs: d.xs, ys: d.ys, fit: { a: d.fit.intercept, b: d.fit.slope }, residuals: true, xLabel: "x", yLabel: "y" },
                input: { kind: "number", answer: ans, tolAbs: 0.011, traps: [trap(Math.abs(d.fit.r), "That is |r|. R² is r squared (or 1 − SSE ÷ SST).", 0.011), trap(sse / sst, "That is the share the line does NOT explain. R² is 1 minus it.", 0.011)] },
                explain: `1 − ${sse} ÷ ${sst} = ${show(ans, 3)}. The line explains ${show(ans * 100, 1)}% of the variation in y.`,
            };
        },
    },
    {
        id: "extrapolate",
        world: 6,
        title: "Do not trust the line too far",
        story: "A line fitted on 1 to 8 years of experience says how salary changes inside that range. Outside it, nobody knows. People retire, pay flattens, jobs change.",
        hint: "Look at the range of x in the data. A prediction inside the range is interpolation. Outside it is extrapolation.",
        learned: "Predict only inside the range of the data you fitted. Beyond it the line may stop being true, and the fit statistics say nothing about that.",
        quiz: { q: "A model is fitted on ages 20 to 40. Where is a prediction least trustworthy?", options: ["Age 30", "Age 38", "Age 75"], answer: 2 },
        make(seed) {
            const r = rngFor("extrapolate", seed);
            const xs = Array.from({ length: 14 }, () => round(uniform(r, 1, 8), 1));
            const ys = xs.map((x) => round(42 + 5.5 * x + gauss(r, 0, 3), 1));
            const f = ols(xs, ys);
            const inside = int(r, 3, 6);
            const far = pick(r, [20, 25]);
            const farther = far + pick(r, [10, 15]);
            const say = (x: number) => `At ${x} years of experience, trust the predicted salary of $${show(f.intercept + f.slope * x, 0)}k`;
            const options = shuffle(r, [say(inside), say(far), say(farther)]);
            return {
                prompt: `The data covers ${show(Math.min(...xs), 1)} to ${show(Math.max(...xs), 1)} years of experience. Which prediction is the one you can reasonably trust?`,
                facts: [`Fitted line: salary = ${show(f.intercept, 1)} + ${show(f.slope, 2)} × years (in $k)`, `R² = ${show(f.r2, 2)}`],
                chart: { kind: "scatter", xs, ys, fit: { a: f.intercept, b: f.slope }, xLabel: "years of experience", yLabel: "salary ($k)", extendTo: farther },
                input: { kind: "choice", options, correct: options.indexOf(say(inside)) },
                explain: `Only ${inside} years lies inside the data. The other two are far outside, where the line is a guess, even though R² looks great.`,
            };
        },
    },
];
