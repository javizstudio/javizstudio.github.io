// Quant Arena: worlds, levels, rounds, and the two labs (Kelly betting and market making). No React here.

import { GENERATORS, type QQuestion } from "./questions";
import { die, rng, type Rng } from "./math";

export type Level = { id: string; title: string; gens: string[]; kind?: "quiz" | "kelly" | "market" };
export type World = { id: string; icon: string; title: string; blurb: string; levels: Level[] };

export const ROUND = 6;

export const WORLDS: World[] = [
    { id: "prob", icon: "🎲", title: "Probability", blurb: "Dice, cards, birthdays and counting.", levels: [{ id: "prob-1", title: "Dice and complements", gens: ["diceSum", "atLeastOneSix", "committee"] }, { id: "prob-2", title: "Cards and birthdays", gens: ["sameSuit", "birthday", "atLeastOneSix"] }] },
    { id: "ev", icon: "💰", title: "Expected value", blurb: "Linearity, variance and optimal stopping.", levels: [{ id: "ev-1", title: "Fair value of a game", gens: ["maxTwoDice", "rerollDie", "fixedPoints"] }, { id: "ev-2", title: "Variance and waiting", gens: ["varianceDice", "couponCollector", "rerollDie"] }] },
    { id: "bayes", icon: "🧠", title: "Conditional probability", blurb: "Bayes, Monty Hall and shrinking the sample space.", levels: [{ id: "bayes-1", title: "Bayes' rule", gens: ["bayesTest", "conditionalDice"] }, { id: "bayes-2", title: "Classic traps", gens: ["montyHall", "twoChildren", "bayesTest"] }] },
    { id: "dist", icon: "📈", title: "Distributions", blurb: "Binomial, geometric, Poisson, normal and the CLT.", levels: [{ id: "dist-1", title: "Counting successes", gens: ["binomialExact", "geometric", "poissonNone"] }, { id: "dist-2", title: "Normal and CLT", gens: ["normalTail", "cltSd", "binomialExact"] }] },
    { id: "stats", icon: "📊", title: "Statistics", blurb: "Confidence intervals, tests, regression and luck.", levels: [{ id: "stats-1", title: "How sure are you?", gens: ["confidenceInterval", "sampleSize", "zTest"] }, { id: "stats-2", title: "Regression", gens: ["regressionSlope", "regressionToMean", "zTest"] }] },
    { id: "teasers", icon: "🧩", title: "Brainteasers", blurb: "Waiting for patterns, random walks and ruin.", levels: [{ id: "teasers-1", title: "Coin patterns", gens: ["patternWait", "stickTriangle", "walkDuration"] }, { id: "teasers-2", title: "Random walks", gens: ["gamblersRuin", "walkDuration", "patternWait"] }] },
    { id: "risk", icon: "⚖️", title: "Betting and risk", blurb: "Edge, Kelly, Sharpe and volatility drag.", levels: [{ id: "risk-1", title: "Edge and sizing", gens: ["breakEven", "kelly", "martingale"] }, { id: "risk-2", title: "Risk-adjusted returns", gens: ["sharpe", "volDrag", "kelly"] }, { id: "risk-lab", title: "🧪 Kelly lab", gens: [], kind: "kelly" }] },
    { id: "games", icon: "♟️", title: "Game theory", blurb: "Nash, mixed strategies, auctions and backward induction.", levels: [{ id: "games-1", title: "Equilibrium", gens: ["dominant", "mixedPenalty", "guessTwoThirds"] }, { id: "games-2", title: "Auctions and bargaining", gens: ["secondPrice", "winnersCurse", "pirates"] }] },
    { id: "trading", icon: "🏦", title: "Market making", blurb: "Quote a bid and an ask against traders who may know more than you.", levels: [{ id: "market-lab", title: "🧪 Make a market", gens: [], kind: "market" }] },
];
export const LEVELS = WORLDS.flatMap((w) => w.levels);

/** A round of questions: the same seed gives the same round; generators take turns and questions do not repeat */
export function makeRound(level: Level, seed: number, length = ROUND): QQuestion[] {
    const r = rng(seed);
    const out: QQuestion[] = [];
    const seen = new Set<string>();
    for (let tries = 0; out.length < length && tries < 400; tries++) {
        // take the generators in turn; one that only knows a few questions is skipped once they are used up
        const q = GENERATORS[level.gens[tries % level.gens.length]](r);
        if (seen.has(q.prompt)) continue;
        seen.add(q.prompt);
        out.push(q);
    }
    return out;
}

/** Run the situation many times and give the running average (what "Simulate" shows) */
export function simulate(q: QQuestion, n: number, seed = 1): { mean: number; path: number[] } | null {
    if (!q.sim) return null;
    const r = rng(seed);
    let sum = 0;
    const path: number[] = [];
    const every = Math.max(1, Math.floor(n / 100));
    for (let i = 1; i <= n; i++) {
        sum += q.sim(r);
        if (i % every === 0) path.push(sum / i);
    }
    return { mean: sum / n, path };
}

// ---------- the Kelly lab ----------
export type KellyResult = { fraction: number; median: number; mean: number; ruined: number; p10: number; p90: number };
/** Many players each bet `fraction` of their money on a biased coin for `rounds` rounds. What happens to them? */
export function kellyLab(fraction: number, p = 0.6, b = 1, rounds = 100, players = 2000, seed = 7): KellyResult {
    const r = rng(seed);
    const finals: number[] = [];
    for (let k = 0; k < players; k++) {
        let w = 100;
        for (let i = 0; i < rounds && w > 0.01; i++) w += w * fraction * (r() < p ? b : -1);
        finals.push(w);
    }
    finals.sort((a, c) => a - c);
    const at = (q: number) => finals[Math.min(players - 1, Math.floor(q * players))];
    return { fraction, median: at(0.5), mean: finals.reduce((a, c) => a + c, 0) / players, ruined: finals.filter((w) => w < 1).length / players, p10: at(0.1), p90: at(0.9) };
}
export const kellyOptimal = (p: number, b: number) => p - (1 - p) / b;

// ---------- the market-making lab ----------
// The value is the sum of 3 dice, revealed one at a time. In each of 3 rounds you quote a bid and an ask.
// A noise trader buys or sells at random; an informed trader knows the final sum and trades only when your price is wrong.
export type Quote = { bid: number; ask: number };
export type Trade = { who: "noise" | "informed"; side: "buys" | "sells"; price: number; qty: number };
export type MarketRound = { shown: number[]; fair: number; quote: Quote; trades: Trade[] };
export type Market = { dice: number[]; rounds: MarketRound[]; position: number; cash: number; done: boolean };

export const newMarket = (seed: number): Market => {
    const r = rng(seed);
    return { dice: [die(r), die(r), die(r)], rounds: [], position: 0, cash: 0, done: false };
};
/** What the sum is worth on average, given the dice already shown */
export const fairValue = (shown: number[]) => shown.reduce((a, b) => a + b, 0) + 3.5 * (3 - shown.length);
export const finalValue = (m: Market) => m.dice.reduce((a, b) => a + b, 0);

/** Quote for this round. `r` decides what the noise trader does. Returns the new market. */
export function quote(m: Market, q: Quote, r: Rng): Market {
    if (m.done) return m;
    const shown = m.dice.slice(0, m.rounds.length);
    const value = finalValue(m);
    const trades: Trade[] = [];
    // the noise trader: half the time buys at your ask, half the time sells at your bid, but only if your spread is not silly
    if (q.ask - q.bid <= 6) trades.push(r() < 0.5 ? { who: "noise", side: "buys", price: q.ask, qty: 1 } : { who: "noise", side: "sells", price: q.bid, qty: 1 });
    // the informed trader knows the final value, and trades bigger
    if (q.ask < value) trades.push({ who: "informed", side: "buys", price: q.ask, qty: 2 });
    else if (q.bid > value) trades.push({ who: "informed", side: "sells", price: q.bid, qty: 2 });
    let { position, cash } = m;
    for (const t of trades) {
        // they buy from you: you sell (position down, cash up)
        if (t.side === "buys") {
            position -= t.qty;
            cash += t.price * t.qty;
        } else {
            position += t.qty;
            cash -= t.price * t.qty;
        }
    }
    const rounds = [...m.rounds, { shown, fair: fairValue(shown), quote: q, trades }];
    return { ...m, rounds, position, cash, done: rounds.length >= 3 };
}
/** Profit when the dice are all shown and your position is settled at the final value */
export const pnl = (m: Market) => m.cash + m.position * finalValue(m);
/** Did the player quote well? Centred close to the fair value, with a spread that is not too wide */
export const goodQuote = (rd: MarketRound) => Math.abs((rd.quote.bid + rd.quote.ask) / 2 - rd.fair) <= 1 && rd.quote.ask - rd.quote.bid <= 4 && rd.quote.ask > rd.quote.bid;
