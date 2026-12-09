// Poker School: equity, outs, pot odds, implied odds and expected value (pure maths, no React).
//
// Equity is the share of the pot you win on average, ties counted as a split.
// It is found by exact enumeration of every possible run-out when that is cheap, and by
// seeded Monte Carlo sampling when it is not.
//
// Checked against:
// - https://en.wikipedia.org/wiki/Poker_probability (pocket pair 3/51, flopping a set 11.8%)
// - https://en.wikipedia.org/wiki/Texas_hold_%27em (outs, rule of 4 and 2 chart)

import { makeDeck, nCr, rng, without, type Rng } from "./cards";
import { categoryOf, evaluate } from "./eval";

export type EquityResult = {
    /** equity of each hand, 0..1 (wins plus split shares) */
    equity: number[];
    /** probability of a clean win, and of a tie, for each hand */
    win: number[];
    tie: number[];
    exact: boolean;
    runouts: number;
};
export type EquityOptions = { seed?: number; iterations?: number; exactLimit?: number };

const DEFAULT_EXACT_LIMIT = 250_000;
const DEFAULT_ITERATIONS = 20_000;

/** Call f with every k-subset of xs (as a reused array) */
function eachCombo(xs: readonly number[], k: number, f: (combo: number[]) => void) {
    const n = xs.length;
    const combo = new Array<number>(k);
    const rec = (start: number, depth: number) => {
        if (depth === k) return f(combo);
        for (let i = start; i <= n - (k - depth); i++) {
            combo[depth] = xs[i];
            rec(i + 1, depth + 1);
        }
    };
    rec(0, 0);
}

/** Equity of known hole cards against each other, given a partial board (0 to 5 cards) */
export function equity(hands: readonly (readonly number[])[], board: readonly number[], o: EquityOptions = {}): EquityResult {
    const n = hands.length;
    const known = [...hands.flat(), ...board];
    if (new Set(known).size !== known.length) throw new Error("a card appears twice");
    const rest = without(known);
    const need = 5 - board.length;
    const wins = new Float64Array(n);
    const ties = new Float64Array(n);
    const share = new Float64Array(n);
    let total = 0;
    const seven: number[][] = hands.map((h) => [...h, ...board, 0, 0, 0, 0, 0].slice(0, h.length + 5));
    const tally = (runout: readonly number[]) => {
        let best = -1;
        let count = 0;
        const sc: number[] = new Array(n);
        for (let i = 0; i < n; i++) {
            const cs = seven[i];
            const base = hands[i].length + board.length;
            for (let j = 0; j < need; j++) cs[base + j] = runout[j];
            const s = evaluate(cs.length === base + need ? cs : cs.slice(0, base + need));
            sc[i] = s;
            if (s > best) {
                best = s;
                count = 1;
            } else if (s === best) count++;
        }
        for (let i = 0; i < n; i++) {
            if (sc[i] === best) {
                if (count === 1) wins[i]++;
                else ties[i]++;
                share[i] += 1 / count;
            }
        }
        total++;
    };
    const limit = o.exactLimit ?? DEFAULT_EXACT_LIMIT;
    const exact = need === 0 || nCr(rest.length, need) <= limit;
    if (need === 0) tally([]);
    else if (exact) eachCombo(rest, need, tally);
    else {
        const r = rng(o.seed ?? 1);
        const iters = o.iterations ?? DEFAULT_ITERATIONS;
        const pool = rest.slice();
        const run = new Array<number>(need);
        for (let it = 0; it < iters; it++) {
            for (let j = 0; j < need; j++) {
                const k = j + Math.floor(r() * (pool.length - j));
                [pool[j], pool[k]] = [pool[k], pool[j]];
                run[j] = pool[j];
            }
            tally(run);
        }
    }
    return { equity: Array.from(share, (x) => x / total), win: Array.from(wins, (x) => x / total), tie: Array.from(ties, (x) => x / total), exact, runouts: total };
}

/** Equity of one hand against `opponents` random hands */
export function equityVsRandom(hole: readonly number[], board: readonly number[], opponents: number, o: EquityOptions = {}): { equity: number; exact: boolean; samples: number } {
    const known = [...hole, ...board];
    const rest = without(known);
    const need = 5 - board.length;
    const limit = o.exactLimit ?? DEFAULT_EXACT_LIMIT;
    if (opponents === 1 && nCr(rest.length, 2) * nCr(rest.length - 2, need) <= limit) {
        // exact: every opponent hand and every run-out
        let share = 0;
        let total = 0;
        const mine = [...hole, ...board];
        eachCombo(rest, 2, (opp) => {
            const o1 = opp.slice();
            const left = rest.filter((c) => c !== o1[0] && c !== o1[1]);
            const run = (extra: readonly number[]) => {
                const a = evaluate([...mine, ...extra]);
                const b = evaluate([...o1, ...board, ...extra]);
                share += a > b ? 1 : a === b ? 0.5 : 0;
                total++;
            };
            if (need === 0) run([]);
            else eachCombo(left, need, (e) => run(e));
        });
        return { equity: share / total, exact: true, samples: total };
    }
    const r = rng(o.seed ?? 1);
    const iters = o.iterations ?? 4000;
    const pool = rest.slice();
    const draw = need + 2 * opponents;
    let share = 0;
    for (let it = 0; it < iters; it++) {
        for (let j = 0; j < draw; j++) {
            const k = j + Math.floor(r() * (pool.length - j));
            [pool[j], pool[k]] = [pool[k], pool[j]];
        }
        const full = [...board, ...pool.slice(0, need)];
        const mine = evaluate([...hole, ...full]);
        let best = -1;
        let ties = 0;
        for (let p = 0; p < opponents; p++) {
            const s = evaluate([pool[need + 2 * p], pool[need + 2 * p + 1], ...full]);
            if (s > best) {
                best = s;
                ties = 1;
            } else if (s === best) ties++;
        }
        if (mine > best) share += 1;
        else if (mine === best) share += 1 / (ties + 1);
    }
    return { equity: share / iters, exact: false, samples: iters };
}

// ---------- outs ----------

/**
 * Cards that lift your best hand to `target` category or better, when it is below that now.
 * Looks one card ahead (the next card). Use it for "which cards complete my flush / straight / trips".
 */
export function drawOuts(hole: readonly number[], board: readonly number[], target: number): number[] {
    const before = categoryOf(evaluate([...hole, ...board]));
    if (before >= target) return [];
    return without([...hole, ...board]).filter((c) => categoryOf(evaluate([...hole, ...board, c])) >= target);
}

/** Cards that turn a losing or tied hand into a winning one against a known opponent hand (next card only) */
export function outsAgainst(hole: readonly number[], villain: readonly number[], board: readonly number[]): number[] {
    const now = evaluate([...hole, ...board]) - evaluate([...villain, ...board]);
    if (now > 0) return [];
    return without([...hole, ...villain, ...board]).filter((c) => evaluate([...hole, ...board, c]) > evaluate([...villain, ...board, c]));
}

/** Chance of hitting at least one of `outs` cards with `toCome` cards still to be dealt from `unseen` cards */
export function hitChance(outs: number, unseen: number, toCome: number): number {
    return 1 - nCr(unseen - outs, toCome) / nCr(unseen, toCome);
}
/** Exact chance (in percent) to hit by the river from the flop (47 unseen, two cards to come) */
export const exactFlopPercent = (outs: number) => 100 * hitChance(outs, 47, 2);
/** Exact chance (in percent) to hit on the river from the turn (46 unseen, one card to come) */
export const exactTurnPercent = (outs: number) => 100 * hitChance(outs, 46, 1);
/** The rule of 4 (flop, two cards to come) and the rule of 2 (turn, one card to come), in percent */
export const ruleOf4 = (outs: number) => 4 * outs;
export const ruleOf2 = (outs: number) => 2 * outs;

// ---------- pot odds and expected value ----------

/** Equity needed to break even when you call `toCall` into a pot that already holds `pot` (the bet included) */
export const requiredEquity = (pot: number, toCall: number) => toCall / (pot + toCall);
/** The same as odds "x to 1": how many chips you can win per chip you risk */
export const potOddsRatio = (pot: number, toCall: number) => pot / toCall;

/** Expected chips won or lost by calling, compared with folding (which is 0) */
export const evCall = (eq: number, pot: number, toCall: number) => eq * (pot + toCall) - toCall;

/**
 * Expected value of raising to `raiseTo` more chips in total (this includes the call), when the opponent folds
 * with probability `foldFreq` and otherwise calls, and you win `eq` of the final pot with no more betting.
 * `pot` includes the bet you face. With toCall = 0 this is an ordinary bet of `raiseTo`.
 */
export function evRaise(eq: number, pot: number, toCall: number, raiseTo: number, foldFreq: number): number {
    const called = eq * (pot + 2 * raiseTo - toCall) - raiseTo;
    return foldFreq * pot + (1 - foldFreq) * called;
}

/** The fold frequency a pure bluff (no equity when called) needs to break even: bet / (pot + bet) */
export const breakEvenFold = (pot: number, bet: number) => bet / (pot + bet);

/**
 * Implied odds: the extra chips you must win on later streets, when you hit, for a call to break even.
 * `hit` is the chance you improve. Returns 0 when the call is already good.
 */
export function impliedNeeded(hit: number, pot: number, toCall: number): number {
    return Math.max(0, toCall / hit - pot - toCall);
}
/** EV of a call when you also win `extra` more chips on later streets each time you hit */
export const evCallImplied = (hit: number, pot: number, toCall: number, extra: number) => hit * (pot + toCall + extra) - toCall;

export type Option = "fold" | "call" | "raise";
/** The option with the best EV, and every EV, for a decision facing a bet */
export function bestOption(eq: number, pot: number, toCall: number, raiseTo: number, foldFreq: number): { best: Option; ev: Record<Option, number> } {
    const ev = { fold: 0, call: evCall(eq, pot, toCall), raise: evRaise(eq, pot, toCall, raiseTo, foldFreq) };
    const best = (Object.keys(ev) as Option[]).reduce((a, b) => (ev[b] > ev[a] ? b : a));
    return { best, ev };
}

export { makeDeck };
export type { Rng };
