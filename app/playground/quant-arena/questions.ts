// Quant Arena: question generators for quant-trader interview practice (no React here, so the tests can run them).
// Every generator takes a seeded random number function and returns one question with its exact answer and an
// explanation. `sim` plays the situation once at random; its average over many runs equals the answer, which the tests
// check, and which the player can watch with "Simulate".

import { close, coin, dec, die, gauss, harmonic, int, nCr, normCdf, pct, pick, pretty, ruinWin, waitForPattern, type Rng } from "./math";

export type Answer = { kind: "number"; value: number; abs?: number; rel?: number; unit?: string } | { kind: "choice"; choices: string[]; correct: number };
export type QQuestion = { gen: string; prompt: string; answer: Answer; explain: string; sim?: (r: Rng) => number; table?: { head: string[]; rows: string[][] } };
export type Gen = (r: Rng) => QQuestion;

const num = (value: number, extra: Partial<Extract<Answer, { kind: "number" }>> = {}): Answer => ({ kind: "number", value, ...extra });
function choice(r: Rng, right: string, wrong: string[]): Answer {
    const others = [...new Set(wrong)].filter((w) => w !== right).slice(0, 3);
    const at = Math.floor(r() * (others.length + 1));
    return { kind: "choice", choices: [...others.slice(0, at), right, ...others.slice(at)], correct: at };
}
const P = "Give a probability (like 0.25, 1/4 or 25%).";

// ---------- 0: Probability ----------
const diceSum: Gen = (r) => {
    const s = int(r, 3, 11);
    const ways = 6 - Math.abs(7 - s);
    return { gen: "diceSum", prompt: `Two fair dice are rolled. What is the probability that they add up to ${s}? ${P}`, answer: num(ways / 36), explain: `There are 36 equally likely pairs. ${ways} of them add up to ${s}, so ${ways}/36 = ${pretty(ways / 36)}.`, sim: (q) => (die(q) + die(q) === s ? 1 : 0) };
};
const atLeastOneSix: Gen = (r) => {
    const n = int(r, 2, 8);
    const v = 1 - (5 / 6) ** n;
    return { gen: "atLeastOneSix", prompt: `You roll a fair die ${n} times. What is the probability of at least one six? ${P}`, answer: num(v), explain: `"At least one" = 1 − "none". No six in ${n} rolls is (5/6)^${n} = ${dec((5 / 6) ** n)}, so the answer is ${dec(v)}.`, sim: (q) => (Array.from({ length: n }, () => die(q)).includes(6) ? 1 : 0) };
};
const sameSuit: Gen = (r) => {
    const k = int(r, 2, 4);
    const v = Array.from({ length: k - 1 }, (_, i) => (12 - i) / (51 - i)).reduce((a, b) => a * b, 1);
    return {
        gen: "sameSuit",
        prompt: `You draw ${k} cards from a shuffled 52-card deck. What is the probability that they are all the same suit? ${P}`,
        answer: num(v, { abs: 0.002 }),
        explain: `The first card can be anything. Then each next card must match: ${Array.from({ length: k - 1 }, (_, i) => `${12 - i}/${51 - i}`).join(" × ")} = ${dec(v)}.`,
        sim: (q) => {
            const deck = Array.from({ length: 52 }, (_, i) => i);
            const suits: number[] = [];
            for (let i = 0; i < k; i++) suits.push(deck.splice(Math.floor(q() * deck.length), 1)[0] % 4);
            return suits.every((s) => s === suits[0]) ? 1 : 0;
        },
    };
};
const birthday: Gen = (r) => {
    const n = pick(r, [10, 15, 23, 30, 40]);
    let none = 1;
    for (let i = 0; i < n; i++) none *= (365 - i) / 365;
    return {
        gen: "birthday",
        prompt: `${n} people are in a room (365 equally likely birthdays, no leap years). What is the probability that at least two share a birthday? ${P}`,
        answer: num(1 - none),
        explain: `All different: 365/365 × 364/365 × … × ${365 - n + 1}/365 = ${dec(none)}. So at least one shared birthday: ${dec(1 - none)}. With 23 people it is already above one half.`,
        sim: (q) => {
            const seen = new Set<number>();
            for (let i = 0; i < n; i++) {
                const b = Math.floor(q() * 365);
                if (seen.has(b)) return 1;
                seen.add(b);
            }
            return 0;
        },
    };
};
const committee: Gen = (r) => {
    const n = int(r, 6, 12);
    const k = int(r, 2, 4);
    return { gen: "committee", prompt: `In how many ways can you choose a team of ${k} people from ${n}? (The order does not matter.)`, answer: num(nCr(n, k), { abs: 0.5, rel: 0 }), explain: `"n choose k" = n! / (k! (n−k)!) = ${nCr(n, k)}.` };
};

// ---------- 1: Expected value and variance ----------
const maxTwoDice: Gen = (r) => {
    const n = pick(r, [4, 6, 8]);
    let ev = 0;
    for (let m = 1; m <= n; m++) ev += (m * (2 * m - 1)) / (n * n);
    return { gen: "maxTwoDice", prompt: `Roll two fair ${n}-sided dice (numbers 1 to ${n}). What is the expected value of the larger number?`, answer: num(ev, { abs: 0.01 }), explain: `P(max = m) = (m² − (m−1)²)/${n}² = (2m − 1)/${n * n}. Summing m × (2m − 1)/${n * n} over m gives ${pretty(ev)}.`, sim: (q) => Math.max(die(q, n), die(q, n)) };
};
const rerollDie: Gen = (r) => {
    const n = pick(r, [6, 8, 10, 12]);
    const mean = (n + 1) / 2;
    let ev = 0;
    for (let x = 1; x <= n; x++) ev += (x > mean ? x : mean) / n;
    return {
        gen: "rerollDie",
        prompt: `You roll a fair ${n}-sided die and win that many dollars. Once, you may throw the roll away and roll again (then you must keep the second roll). With the best strategy, what is the game worth?`,
        answer: num(ev, { abs: 0.01, unit: "$" }),
        explain: `A second roll is worth ${dec(mean)} on average, so keep a first roll above ${dec(mean)} and reroll otherwise. Value = average of max(roll, ${dec(mean)}) = ${pretty(ev)}. Interviewers love this one, and the 3-roll version builds on it.`,
        sim: (q) => {
            const a = die(q, n);
            return a > mean ? a : die(q, n);
        },
    };
};
const varianceDice: Gen = (r) => {
    const k = int(r, 2, 6);
    const v = (k * 35) / 12;
    return { gen: "varianceDice", prompt: `What is the variance of the sum of ${k} fair six-sided dice?`, answer: num(v, { abs: 0.02 }), explain: `One die has variance E[X²] − E[X]² = 91/6 − 49/4 = 35/12. Independent variances add, so ${k} × 35/12 = ${pretty(v)}.`, sim: (q) => {
        const s = Array.from({ length: k }, () => die(q)).reduce((a, b) => a + b, 0);
        return (s - 3.5 * k) ** 2;
    } };
};
const fixedPoints: Gen = (r) => {
    const n = int(r, 5, 52);
    return {
        gen: "fixedPoints",
        prompt: `${n} people throw their hats in a box and each takes one back at random. On average, how many people get their own hat?`,
        answer: num(1, { abs: 0.02 }),
        explain: "Linearity of expectation: each person has a 1/n chance of their own hat, and there are n people, so the expected number is n × 1/n = 1, whatever n is. The events are not independent, but linearity does not care.",
        sim: (q) => {
            const a = Array.from({ length: n }, (_, i) => i);
            for (let i = n - 1; i > 0; i--) {
                const j = Math.floor(q() * (i + 1));
                [a[i], a[j]] = [a[j], a[i]];
            }
            return a.filter((x, i) => x === i).length;
        },
    };
};
const couponCollector: Gen = (r) => {
    const n = pick(r, [4, 6, 8, 10]);
    const v = n * harmonic(n);
    return {
        gen: "couponCollector",
        prompt: `You roll a fair ${n}-sided die until every number has appeared at least once. What is the expected number of rolls?`,
        answer: num(v, { abs: 0.05 }),
        explain: `When you have k numbers already, a new one comes with probability (${n}−k)/${n}, so it takes ${n}/(${n}−k) rolls on average. Add them up: ${n} × (1 + 1/2 + … + 1/${n}) = ${dec(v)}.`,
        sim: (q) => {
            const seen = new Set<number>();
            let t = 0;
            while (seen.size < n) {
                seen.add(die(q, n));
                t++;
            }
            return t;
        },
    };
};

// ---------- 2: Conditional probability and Bayes ----------
const bayesTest: Gen = (r) => {
    const prev = pick(r, [0.001, 0.005, 0.01, 0.02, 0.05]);
    const sens = pick(r, [0.9, 0.95, 0.99]);
    const fp = pick(r, [0.01, 0.02, 0.05, 0.1]);
    const v = (prev * sens) / (prev * sens + (1 - prev) * fp);
    return {
        gen: "bayesTest",
        prompt: `A disease affects ${pct(prev)} of people. A test finds it ${pct(sens)} of the time, and wrongly says "positive" for ${pct(fp)} of healthy people. Someone tests positive. What is the probability they have the disease? ${P}`,
        answer: num(v, { abs: 0.005 }),
        explain: `Imagine 1,000,000 people: ${dec(1e6 * prev * sens)} sick and positive, ${dec(1e6 * (1 - prev) * fp)} healthy and positive. P(sick | positive) = ${dec(prev * sens)} / (${dec(prev * sens)} + ${dec((1 - prev) * fp)}) = ${dec(v)}. When the disease is rare, most positives are false: the base rate matters.`,
        sim: (q) => {
            for (;;) {
                const sick = q() < prev;
                const pos = sick ? q() < sens : q() < fp;
                if (pos) return sick ? 1 : 0;
            }
        },
    };
};
const montyHall: Gen = (r) => {
    const n = pick(r, [3, 4, 5, 10]);
    const v = (n - 1) / (n * (n - 2));
    return {
        gen: "montyHall",
        prompt: `A game show has ${n} doors; one hides a car. You pick a door. The host, who knows where the car is, opens one other door with a goat. You switch to one of the other ${n - 2} closed doors at random. What is the probability you win the car? ${P}`,
        answer: num(v, { abs: 0.004 }),
        explain: `Your first pick is wrong with probability ${n - 1}/${n}. Then the car is behind one of the ${n - 2} doors you can switch to, so (${n - 1}/${n}) × 1/${n - 2} = ${pretty(v)}, better than staying (1/${n}).`,
        sim: (q) => {
            const car = Math.floor(q() * n);
            const mine = Math.floor(q() * n);
            const goats = Array.from({ length: n }, (_, i) => i).filter((d) => d !== car && d !== mine);
            const opened = goats[Math.floor(q() * goats.length)];
            const rest = Array.from({ length: n }, (_, i) => i).filter((d) => d !== mine && d !== opened);
            return rest[Math.floor(q() * rest.length)] === car ? 1 : 0;
        },
    };
};
const conditionalDice: Gen = (r) => {
    const k = int(r, 8, 11);
    let hit = 0;
    let both = 0;
    for (let a = 1; a <= 6; a++)
        for (let b = 1; b <= 6; b++)
            if (a + b >= k) {
                hit++;
                if (a === 6 || b === 6) both++;
            }
    const v = both / hit;
    return {
        gen: "conditionalDice",
        prompt: `Two dice are rolled and you are told the sum is at least ${k}. What is the probability that at least one die shows a 6? ${P}`,
        answer: num(v),
        explain: `Only the ${hit} pairs with sum ≥ ${k} count now. ${both} of them contain a 6, so ${both}/${hit} = ${pretty(v)}. Conditioning shrinks the sample space.`,
        sim: (q) => {
            for (;;) {
                const a = die(q);
                const b = die(q);
                if (a + b >= k) return a === 6 || b === 6 ? 1 : 0;
            }
        },
    };
};
const twoChildren: Gen = (r) => {
    const which = pick(r, ["older", "atLeastOne"] as const);
    const right = which === "older" ? "1/2" : "1/3";
    return {
        gen: "twoChildren",
        prompt: which === "older" ? "A family has two children. The older one is a boy. What is the probability that both are boys?" : "A family has two children, and at least one of them is a boy. What is the probability that both are boys?",
        answer: choice(r, right, ["1/2", "1/3", "1/4", "2/3"]),
        explain: which === "older" ? "Only the younger child is unknown, so 1/2." : "Equally likely families: BB, BG, GB, GG. 'At least one boy' leaves BB, BG, GB, and only one of those three is BB: 1/3.",
        sim: (q) => {
            for (;;) {
                const a = coin(q);
                const b = coin(q);
                if (which === "older" ? a === 1 : a + b >= 1) return a + b === 2 ? 1 : 0;
            }
        },
    };
};

// ---------- 3: Distributions ----------
const binomialExact: Gen = (r) => {
    const n = int(r, 5, 12);
    const k = int(r, 1, n - 1);
    const p = pick(r, [0.5, 0.3, 0.6]);
    const v = nCr(n, k) * p ** k * (1 - p) ** (n - k);
    return { gen: "binomialExact", prompt: `A coin lands heads with probability ${p}. You flip it ${n} times. What is the probability of exactly ${k} heads? ${P}`, answer: num(v, { abs: 0.003 }), explain: `Binomial: C(${n}, ${k}) × ${p}^${k} × ${dec(1 - p)}^${n - k} = ${nCr(n, k)} × … = ${dec(v)}.`, sim: (q) => (Array.from({ length: n }, (): number => coin(q, p)).reduce((a, b) => a + b, 0) === k ? 1 : 0) };
};
const geometric: Gen = (r) => {
    const p = pick(r, [0.1, 0.2, 0.25, 1 / 6]);
    return { gen: "geometric", prompt: `Each try succeeds with probability ${pretty(p).split(" ")[0]}. On average, how many tries until the first success (counting that try)?`, answer: num(1 / p, { abs: 0.05 }), explain: `Geometric distribution: the expected wait is 1/p = ${dec(1 / p)}.`, sim: (q) => {
        let t = 1;
        while (q() >= p) t++;
        return t;
    } };
};
const poissonNone: Gen = (r) => {
    const lam = pick(r, [0.5, 1, 2, 3]);
    const t = pick(r, [0.5, 1, 2]);
    const v = Math.exp(-lam * t);
    return { gen: "poissonNone", prompt: `Trades arrive at random at ${lam} per minute on average (a Poisson process). What is the probability of no trade in ${t} minute${t === 1 ? "" : "s"}? ${P}`, answer: num(v, { abs: 0.004 }), explain: `For a Poisson process, P(no event in time t) = e^(−λt) = e^(−${dec(lam * t)}) = ${dec(v)}.`, sim: (q) => {
        let time = 0;
        time += -Math.log(1 - q()) / lam;
        return time > t ? 1 : 0;
    } };
};
const normalTail: Gen = (r) => {
    const mu = pick(r, [0, 100, 50]);
    const sd = pick(r, [1, 10, 15]);
    const z = pick(r, [1, 1.5, 2, -1, 0.5]);
    const x = mu + z * sd;
    const v = 1 - normCdf(z);
    return { gen: "normalTail", prompt: `X is normal with mean ${mu} and standard deviation ${sd}. What is P(X > ${dec(x)})? ${P}`, answer: num(v, { abs: 0.004 }), explain: `z = (${dec(x)} − ${mu}) / ${sd} = ${z}. P(Z > ${z}) = ${dec(v)}. Remember: ±1 sd ≈ 68%, ±2 sd ≈ 95%, ±3 sd ≈ 99.7%.`, sim: (q) => (mu + sd * gauss(q) > x ? 1 : 0) };
};
const cltSd: Gen = (r) => {
    const sd = pick(r, [10, 20, 30]);
    const n = pick(r, [4, 16, 25, 100]);
    const v = sd / Math.sqrt(n);
    return { gen: "cltSd", prompt: `Daily P&L has a standard deviation of ${sd}. What is the standard deviation of the AVERAGE of ${n} independent days?`, answer: num(v, { abs: 0.05 }), explain: `The average of n independent values has sd σ/√n = ${sd}/√${n} = ${dec(v)}. That is why averages are steadier, and why the error shrinks only with the square root of the sample size.` };
};

// ---------- 4: Statistics ----------
const confidenceInterval: Gen = (r) => {
    const s = pick(r, [5, 10, 20]);
    const n = pick(r, [25, 100, 400]);
    const v = (1.96 * s) / Math.sqrt(n);
    return { gen: "confidenceInterval", prompt: `A sample of ${n} trades has a standard deviation of ${s}. What is the half-width of a 95% confidence interval for the mean? (Use 1.96.)`, answer: num(v, { abs: 0.02 }), explain: `Half-width = 1.96 × s/√n = 1.96 × ${s}/√${n} = ${dec(v)}.` };
};
const sampleSize: Gen = (r) => {
    const s = pick(r, [10, 15, 20]);
    const e = pick(r, [1, 2, 2.5]);
    const v = Math.ceil(((1.96 * s) / e) ** 2);
    return { gen: "sampleSize", prompt: `Returns have a standard deviation of ${s}. How many observations do you need so that a 95% confidence interval for the mean is ±${e}? (Use 1.96 and round up.)`, answer: num(v, { abs: 1.5, rel: 0 }), explain: `Solve 1.96 × ${s}/√n = ${e}: n = (1.96 × ${s}/${e})² = ${dec(((1.96 * s) / e) ** 2)}, rounded up to ${v}. Twice the precision needs four times the data.` };
};
const zTest: Gen = (r) => {
    const n = pick(r, [100, 400, 900]);
    const k = n / 2 + pick(r, [1, 1.5, 2, 2.5, 3]) * (Math.sqrt(n) / 2);
    const z = (k - n / 2) / (Math.sqrt(n) / 2);
    return {
        gen: "zTest",
        prompt: `You flip a coin ${n} times and get ${Math.round(k)} heads. Is that evidence (at 5%, two-sided) that the coin is not fair?`,
        answer: choice(r, z > 1.96 ? "Yes: z is above 1.96" : "No: z is below 1.96", ["Yes: z is above 1.96", "No: z is below 1.96", "Yes: any result above half is evidence", "No: you can never tell with a coin"]),
        explain: `Under a fair coin the number of heads has mean ${n / 2} and sd √(${n}×0.25) = ${dec(Math.sqrt(n) / 2)}. z = (${Math.round(k)} − ${n / 2}) / ${dec(Math.sqrt(n) / 2)} = ${dec((Math.round(k) - n / 2) / (Math.sqrt(n) / 2))}. Reject at 5% (two-sided) when |z| > 1.96.`,
    };
};
const regressionSlope: Gen = (r) => {
    const rho = pick(r, [0.3, 0.5, 0.8, -0.4]);
    const sx = pick(r, [1, 2, 4]);
    const sy = pick(r, [2, 3, 5]);
    const v = (rho * sy) / sx;
    return { gen: "regressionSlope", prompt: `X and Y have correlation ${rho}, sd(X) = ${sx}, sd(Y) = ${sy}. In the regression Y = a + bX, what is the slope b?`, answer: num(v, { abs: 0.01 }), explain: `b = ρ × sd(Y)/sd(X) = ${rho} × ${sy}/${sx} = ${dec(v)}. And R² = ρ² = ${dec(rho * rho)}: the share of the variance of Y explained by X.` };
};
const regressionToMean: Gen = (r) => {
    const right = "Regression to the mean: the best traders were partly lucky";
    return { gen: "regressionToMean", prompt: "The 10 traders with the best results last year did worse this year, on average. The most likely reason is…", answer: choice(r, right, ["They became lazy after their bonus", "The market got harder for everyone", "Their strategies stopped working"]), explain: "Results are skill plus luck. The top of last year's ranking had above-average luck too, and luck does not repeat, so they fall back towards the average. This is regression to the mean: always ask how much of a result is noise." };
};

// ---------- 5: Brainteasers: waits, walks and ruin ----------
const patternWait: Gen = (r) => {
    const pattern = pick(r, ["HH", "HT", "HHH", "HTH", "HHT", "THH", "HTHT"]);
    const v = waitForPattern(pattern);
    return {
        gen: "patternWait",
        prompt: `You flip a fair coin until you see ${pattern.split("").join(" ")} in a row. What is the expected number of flips?`,
        answer: num(v, { abs: 0.05 }),
        explain: `Conway's rule: add 2^k for every k where the first k letters of ${pattern} equal the last k. That gives ${v}. HH (6) takes longer than HT (4) because a failed HH can throw away your progress.`,
        sim: (q) => {
            let s = "";
            let t = 0;
            while (!s.endsWith(pattern)) {
                s = (s + (q() < 0.5 ? "H" : "T")).slice(-pattern.length);
                t++;
            }
            return t;
        },
    };
};
const gamblersRuin: Gen = (r) => {
    const target = pick(r, [10, 20]);
    const start = int(r, 2, target - 2);
    const p = pick(r, [0.5, 0.45, 0.55]);
    const v = ruinWin(start, target, p);
    return {
        gen: "gamblersRuin",
        prompt: `You have $${start} and bet $1 at a time, winning each bet with probability ${p}. You stop when you reach $${target} or go broke. What is the probability of reaching $${target}? ${P}`,
        answer: num(v, { abs: 0.005 }),
        explain: p === 0.5 ? `In a fair game your expected money stays the same, so P(reach ${target}) × ${target} = ${start}: the answer is ${start}/${target} = ${dec(v)}.` : `Gambler's ruin with q/p = ${dec((1 - p) / p)}: P = (1 − (q/p)^${start}) / (1 − (q/p)^${target}) = ${dec(v)}. A small edge changes the odds a lot over many bets.`,
        sim: (q) => {
            let m = start;
            while (m > 0 && m < target) m += q() < p ? 1 : -1;
            return m === target ? 1 : 0;
        },
    };
};
const walkDuration: Gen = (r) => {
    const n = pick(r, [6, 10, 20]);
    const i = int(r, 1, n - 1);
    return { gen: "walkDuration", prompt: `A random walk starts at ${i} and steps +1 or −1 with equal chance. It stops at 0 or at ${n}. What is the expected number of steps?`, answer: num(i * (n - i), { abs: 0.3, rel: 0 }), explain: `For a symmetric walk the expected time to hit 0 or N from i is i × (N − i) = ${i} × ${n - i} = ${i * (n - i)}.`, sim: (q) => {
        let x = i;
        let t = 0;
        while (x > 0 && x < n) {
            x += q() < 0.5 ? 1 : -1;
            t++;
        }
        return t;
    } };
};
const stickTriangle: Gen = (r) => {
    void r;
    return { gen: "stickTriangle", prompt: `A stick is broken at two points chosen uniformly at random. What is the probability that the three pieces make a triangle? ${P}`, answer: num(0.25), explain: "The pieces make a triangle when every piece is shorter than half the stick. In the unit square of the two break points, that region is 1/4 of the area.", sim: (q) => {
        const [a, b] = [q(), q()].sort((x, y) => x - y);
        const parts = [a, b - a, 1 - b];
        return parts.every((p) => p < 0.5) ? 1 : 0;
    } };
};

// ---------- 6: Betting, edge and risk ----------
const kelly: Gen = (r) => {
    const p = pick(r, [0.55, 0.6, 0.65]);
    const b = pick(r, [1, 2]);
    const v = p - (1 - p) / b;
    return { gen: "kelly", prompt: `A bet pays ${b}:1 and wins with probability ${p}. What fraction of your bankroll should you bet each time to grow it fastest (the Kelly fraction)?`, answer: num(v, { abs: 0.005 }), explain: `Kelly: f* = p − q/b = ${p} − ${dec(1 - p)}/${b} = ${dec(v)}. Bet more and growth falls; bet twice Kelly and expected growth is about zero. Many traders use half Kelly.` };
};
const breakEven: Gen = (r) => {
    const b = pick(r, [1, 1.5, 2, 3, 4]);
    return { gen: "breakEven", prompt: `A bet pays ${b}:1 (you win $${b} for each $1 staked, or lose the $1). What win probability makes it break even? ${P}`, answer: num(1 / (1 + b), { abs: 0.004 }), explain: `Break even when p × ${b} = (1 − p) × 1, so p = 1/(1 + ${b}) = ${dec(1 / (1 + b))}.` };
};
const sharpe: Gen = (r) => {
    const mu = pick(r, [0.04, 0.05, 0.08, 0.1]);
    const sd = pick(r, [1, 1.2, 1.5, 2]);
    const v = (mu / sd) * Math.sqrt(252);
    return { gen: "sharpe", prompt: `A strategy earns ${mu}% per day on average with a daily standard deviation of ${sd}%. What is its annualised Sharpe ratio (252 trading days, ignore the risk-free rate)?`, answer: num(v, { abs: 0.03 }), explain: `Daily Sharpe = ${mu}/${sd} = ${dec(mu / sd)}. Returns scale with days and sd with √days, so annual Sharpe = ${dec(mu / sd)} × √252 = ${dec(v)}.` };
};
const volDrag: Gen = (r) => {
    const up = pick(r, [0.2, 0.5, 1]);
    const down = pick(r, [0.2, 0.4, 0.5]);
    const g = Math.sqrt((1 + up) * (1 - down)) - 1;
    return {
        gen: "volDrag",
        prompt: `Each round a stock goes up ${up * 100}% or down ${down * 100}%, with equal chance. In the long run, what is its typical growth rate per round? (A negative number means it shrinks.)`,
        answer: num(g, { abs: 0.003 }),
        explain: `The average return is ${pct((up - down) / 2)}, but wealth multiplies: over two rounds it is typically ×${dec(1 + up)} × ${dec(1 - down)}. Per round that is √(${dec((1 + up) * (1 - down))}) − 1 = ${pct(g)}. Volatility drags the typical (median) growth below the average.`,
        sim: (q) => {
            let logw = 0;
            for (let i = 0; i < 400; i++) logw += Math.log(q() < 0.5 ? 1 + up : 1 - down);
            return Math.exp(logw / 400) - 1;
        },
    };
};
const martingale: Gen = (r) => {
    const k = pick(r, [5, 7, 10]);
    const p = pick(r, [0.5, 18 / 37]);
    const v = (1 - p) ** k;
    return { gen: "martingale", prompt: `You double your bet after every loss and can afford ${k} losses in a row. Each bet wins with probability ${dec(p)}. What is the probability that a sequence ends in ruin (${k} losses in a row) before your next win? ${P}`, answer: num(v, { abs: 0.002 }), explain: `Ruin = ${k} losses in a row: ${dec(1 - p)}^${k} = ${dec(v)}. Small, but the loss then is ${2 ** k - 1} times your first bet, while a win only earns 1 unit. The expected value is not improved at all.`, sim: (q) => (Array.from({ length: k }, () => q() >= p).every(Boolean) ? 1 : 0) };
};

// ---------- 7: Game theory ----------
type Matrix = [number, number][][];
const showMatrix = (m: Matrix, rows: string[], cols: string[]) => ({ head: ["You \\ Them", ...cols], rows: m.map((row, i) => [rows[i], ...row.map(([a, b]) => `${a}, ${b}`)]) });
const dominant: Gen = (r) => {
    const t = int(r, 4, 6);
    const rew = t - 1;
    const pun = int(r, 1, 2);
    const suck = 0;
    const m: Matrix = [
        [[rew, rew], [suck, t]],
        [[t, suck], [pun, pun]],
    ];
    return {
        gen: "dominant",
        prompt: "Two traders each choose to Cooperate or Defect. The table gives (your payoff, their payoff). What is the Nash equilibrium?",
        table: showMatrix(m, ["Cooperate", "Defect"], ["Cooperate", "Defect"]),
        answer: choice(r, "Both defect", ["Both cooperate", "Both defect", "You cooperate, they defect", "There is none"]),
        explain: `Defect is better for you whatever they do (${t} > ${rew}, and ${pun} > ${suck}), and the same for them. So both defect and get ${pun} each, although both cooperating would give ${rew} each. This is the prisoner's dilemma: individually rational choices can be bad for everyone.`,
    };
};
const mixedPenalty: Gen = (r) => {
    // the kicker scores with probability a when the goalie guesses wrong to the left side etc.
    const sl = pick(r, [0.9, 0.95]);
    const sr = pick(r, [0.8, 0.85]);
    const gl = pick(r, [0.4, 0.5]);
    const gr = pick(r, [0.3, 0.4]);
    // kicker kicks Left with q; goalie indifferent: q*gl + (1-q)*sr = q*sl + (1-q)*gr  (goalie dives L or R)
    const q = (sr - gr) / (sr - gr + sl - gl);
    return {
        gen: "mixedPenalty",
        prompt: `A penalty kick: if the kicker aims Left and the goalie dives Left, the kicker scores ${pct(gl)}; Left and goalie Right: ${pct(sl)}; Right and goalie Right: ${pct(gr)}; Right and goalie Left: ${pct(sr)}. In equilibrium, how often should the kicker aim Left? ${P}`,
        answer: num(q, { abs: 0.01 }),
        explain: `In a mixed equilibrium the kicker makes the goalie indifferent: q × ${gl} + (1 − q) × ${sr} = q × ${sl} + (1 − q) × ${gr}. So q = (${sr} − ${gr}) / ((${sr} − ${gr}) + (${sl} − ${gl})) = ${dec(q)}. If you are predictable, you can be exploited.`,
    };
};
const secondPrice: Gen = (r) => {
    const v = pick(r, [50, 80, 120]);
    return { gen: "secondPrice", prompt: `In a sealed second-price auction (the highest bid wins and pays the second-highest bid), the item is worth $${v} to you. What should you bid?`, answer: choice(r, `Exactly $${v}`, [`Exactly $${v}`, `Less than $${v}, to save money`, `More than $${v}, to be sure to win`, "It depends on how many bidders there are"]), explain: "Your bid only decides WHETHER you win, not what you pay. Bidding your true value wins exactly when winning is worth it. Bidding less risks losing a good deal; bidding more risks paying too much. Truthful bidding is a dominant strategy." };
};
const winnersCurse: Gen = (r) => {
    const right = "Bid below your estimate: if you win, you were probably the most optimistic";
    return { gen: "winnersCurse", prompt: "Many traders estimate the value of an oil field, each with some random error, and bid. The highest bid wins. What should a smart bidder do?", answer: choice(r, right, ["Bid your honest estimate", "Bid above your estimate to win", "Bid the average of all bids"]), explain: "Winning means your estimate was the highest, so it probably had the biggest positive error: the winner's curse. Shade your bid down to allow for it, more so when there are many bidders or estimates are noisy." };
};
const pirates: Gen = (r) => {
    const n = int(r, 3, 8);
    const coins = 100;
    // backward induction: the proposer needs floor((n-1)/2) other votes (a tie passes with the proposer's vote), and buys them with 1 coin each from those who would get nothing otherwise
    const v = coins - Math.floor((n - 1) / 2);
    return { gen: "pirates", prompt: `${n} perfectly rational, greedy pirates split ${coins} coins. The oldest proposes a split; everyone votes, and it passes with at least half the votes (the proposer votes too). If it fails, the proposer is thrown overboard and the next oldest proposes. Pirates prefer to stay alive, then more coins. How many coins does the oldest pirate keep?`, answer: num(v, { abs: 0.5, rel: 0 }), explain: `Work backwards from 2 pirates (the proposer keeps everything). Each proposer buys the votes he needs, ${Math.floor((n - 1) / 2)} of them, with 1 coin each, from the pirates who would get nothing in the next round. So he keeps ${coins} − ${Math.floor((n - 1) / 2)} = ${v}.` };
};
const guessTwoThirds: Gen = (r) => {
    const k = int(r, 1, 3);
    const v = 50 * (2 / 3) ** k;
    return { gen: "guessTwoThirds", prompt: `Everyone picks a number from 0 to 100. The winner is closest to 2/3 of the average. Level-0 players pick at random (average 50). A level-1 player best-responds to level-0, a level-2 player to level-1, and so on. What does a level-${k} player pick?`, answer: num(v, { abs: 0.2 }), explain: `Each level multiplies by 2/3: 50 × (2/3)^${k} = ${dec(v)}. The Nash equilibrium is 0, but real winners are usually around levels 1 to 3: knowing your opponents matters.` };
};

export const GENERATORS: Record<string, Gen> = {
    diceSum, atLeastOneSix, sameSuit, birthday, committee,
    maxTwoDice, rerollDie, varianceDice, fixedPoints, couponCollector,
    bayesTest, montyHall, conditionalDice, twoChildren,
    binomialExact, geometric, poissonNone, normalTail, cltSd,
    confidenceInterval, sampleSize, zTest, regressionSlope, regressionToMean,
    patternWait, gamblersRuin, walkDuration, stickTriangle,
    kelly, breakEven, sharpe, volDrag, martingale,
    dominant, mixedPenalty, secondPrice, winnersCurse, pirates, guessTwoThirds,
};

/** Is this typed answer right? */
export function isRight(q: QQuestion, typed: string | number): boolean {
    if (q.answer.kind === "choice") return typed === q.answer.correct;
    const n = typeof typed === "number" ? typed : null;
    if (n === null) return false;
    return close(n, q.answer.value, q.answer.abs ?? 0.006, q.answer.rel ?? 0.01);
}
