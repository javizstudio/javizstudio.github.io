// Poker School: variance, sample size and risk of ruin (pure maths, no React).
//
// Winrate and standard deviation are in big blinds per 100 hands ("bb/100"). A "unit" below is 100 hands.
// A strong online 6-max winrate is about 3 to 6 bb/100 with a standard deviation of about 70 to 100 bb/100.
//
// Checked against:
// - https://en.wikipedia.org/wiki/Gambler%27s_ruin (ruin probability exp(-2 mu B / sigma^2) for a random walk with drift)
// - the normal distribution table (Phi(1.96) = 0.975)

import { rng, type Rng } from "./cards";

/** Standard normal cumulative distribution (error 1e-7, Abramowitz and Stegun 7.1.26) */
export function normalCdf(z: number): number {
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/** A normal random number from a seeded generator (Box-Muller) */
export function normal(r: Rng): number {
    const u = Math.max(r(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

/** Chance of being behind (below zero) after `units` x 100 hands, for a winner with the given winrate and sd */
export const probBehind = (winrate: number, sd: number, units: number) => normalCdf((-winrate * units) / (sd * Math.sqrt(units)));

/** The bankroll path of one player: cumulative big blinds after each 100 hands (starts at 0) */
export function simulatePath(seed: number, units: number, winrate: number, sd: number): number[] {
    const r = rng(seed);
    const out = [0];
    for (let i = 0; i < units; i++) out.push(out[i] + winrate + sd * normal(r));
    return out;
}

/** Probability of ever losing a bankroll of `bankroll` big blinds (continuous approximation) */
export const riskOfRuin = (bankroll: number, winrate: number, sd: number) => (winrate <= 0 ? 1 : Math.exp((-2 * winrate * bankroll) / (sd * sd)));

/** Smallest number of buy-ins (of `buyin` big blinds) that keeps the risk of ruin at or below `risk` */
export const buyinsNeeded = (winrate: number, sd: number, risk: number, buyin = 100) => Math.ceil((-Math.log(risk) * sd * sd) / (2 * winrate * buyin));

/** Hands (in thousands) needed before the 95% confidence interval of your measured winrate is no wider than +-winrate */
export const handsToProve = (winrate: number, sd: number, z = 1.96) => ((z * sd) / winrate) ** 2 * 0.1;

/** Fraction of simulated players who go below -bankroll at least once within `units` x 100 hands */
export function simulatedRuin(seed: number, players: number, units: number, bankroll: number, winrate: number, sd: number): number {
    let ruined = 0;
    for (let p = 0; p < players; p++) {
        const path = simulatePath(seed + p * 7919, units, winrate, sd);
        if (path.some((v) => v <= -bankroll)) ruined++;
    }
    return ruined / players;
}
