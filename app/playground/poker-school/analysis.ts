// Poker School: the analysis of one decision (equity and the EV of each choice).
//
// Equity is measured against RANDOM hands. Real opponents who bet hold stronger hands than random ones,
// so treat these numbers as an upper bound, and use them to learn the shape of the decision.

import { rankOf, type Rng } from "./cards";
import { evCall, evRaise, equityVsRandom, requiredEquity } from "./equity";

export type Decision = {
    handNo: number;
    street: "preflop" | "flop" | "turn" | "river";
    pos: string;
    hole: [number, number];
    board: number[];
    /** chips in the middle, including the bet you face */
    pot: number;
    toCall: number;
    stack: number;
    bb: number;
    /** opponents still in the hand */
    opponents: number;
    /** the "raise to" amount this analysis uses for the raise option (street total) */
    raiseTo: number;
    action: "fold" | "check" | "call" | "bet" | "raise";
    /** the amount you put in with that action (call, bet or raise-to), 0 for fold and check */
    amount: number;
};

export type Analysis = {
    equity: number;
    exact: boolean;
    needed: number | null;
    /** EV in chips of each option (fold is always 0) */
    ev: { fold: number; check: number | null; call: number | null; raise: number };
    raiseTo: number;
    foldFreq: number;
    best: "fold" | "check" | "call" | "raise";
    chosen: "fold" | "check" | "call" | "raise";
    chosenEv: number;
    bestEv: number;
    /** chips lost compared with the best option */
    loss: number;
    grade: "good" | "close" | "costly";
    text: string;
};

export const DEFAULT_FOLD_FREQ = 0.35;

export function analyse(d: Decision, seed = 1, foldFreq = DEFAULT_FOLD_FREQ): Analysis {
    const eqRes = equityVsRandom(d.hole, d.board, Math.max(1, d.opponents), { seed, iterations: 3000 });
    const eq = eqRes.equity;
    const free = d.toCall === 0;
    const raiseTo = Math.min(d.stack, Math.max(d.raiseTo, d.toCall + 1));
    const ev = {
        fold: 0,
        check: free ? eq * d.pot : null,
        call: free ? null : evCall(eq, d.pot, d.toCall),
        raise: evRaise(eq, d.pot, d.toCall, raiseTo, d.opponents > 1 ? foldFreq * foldFreq : foldFreq),
    };
    const options: ("fold" | "check" | "call" | "raise")[] = free ? ["check", "raise"] : ["fold", "call", "raise"];
    const value = (o: "fold" | "check" | "call" | "raise") => (o === "fold" ? 0 : (ev[o] as number));
    const best = options.reduce((a, b) => (value(b) > value(a) ? b : a));
    const chosen = d.action === "bet" ? "raise" : d.action;
    // the amount you actually chose changes the raise EV
    const chosenEv = chosen === "raise" ? evRaise(eq, d.pot, d.toCall, Math.max(d.amount - 0, d.toCall + 1), d.opponents > 1 ? foldFreq * foldFreq : foldFreq) : value(chosen);
    const bestEv = Math.max(value(best), chosenEv);
    const loss = Math.max(0, bestEv - chosenEv);
    const grade = loss < 0.25 * d.bb ? "good" : loss < 1.5 * d.bb ? "close" : "costly";
    const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
    const bits: string[] = [`Your equity against random hands is about ${pct(eq)}.`];
    if (!free) bits.push(`The call needs ${pct(requiredEquity(d.pot, d.toCall))}. ${eq >= requiredEquity(d.pot, d.toCall) ? "You have enough." : "You are short."}`);
    bits.push(grade === "good" ? "Your choice is as good as the best option by this rough measure." : `The best option by this rough measure was ${best}, worth ${(bestEv / d.bb).toFixed(1)} big blinds more than yours is.`.replace("more than yours is", `(${(chosenEv / d.bb).toFixed(1)} for your choice)`));
    return { equity: eq, exact: eqRes.exact, needed: free ? null : requiredEquity(d.pot, d.toCall), ev, raiseTo, foldFreq, best, chosen, chosenEv, bestEv, loss, grade, text: bits.join(" ") };
}

/** Plain name of a two-card hand like "A♠ K♠" is done in the UI; this gives a short strength word for a score */
export function highCardWord(hole: readonly number[]): string {
    return String(Math.max(...hole.map(rankOf)));
}
export type { Rng };
