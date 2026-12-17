// Poker School: a Texas Hold'em table with betting rounds, blinds, positions and side pots.
// Play money only. Pure TypeScript, no React.
//
// Rules used (standard no-limit Texas Hold'em, see https://en.wikipedia.org/wiki/Texas_hold_%27em):
// - Two hole cards each, then flop (3 cards), turn (1), river (1), with a betting round before each.
// - Blinds: the small blind is left of the button, the big blind left of that.
//   Heads-up (2 players) the button posts the small blind, acts first before the flop and last after it.
// - A raise must be at least as big as the last full raise (or the big blind). A short all-in raise is allowed
//   but does not re-open the betting for players who already acted.
// - Side pots are made from the different amounts players put in. Odd chips go to the first winner left of the button.

import { makeDeck, rng, shuffle, type Rng } from "./cards";
import type { Position } from "./chart";
import { evaluate } from "./eval";

export type Street = "preflop" | "flop" | "turn" | "river" | "showdown";
export const STREETS: Street[] = ["preflop", "flop", "turn", "river"];

export type BotStyle = "tight-passive" | "loose-aggressive" | "calling-station" | "tag";
export type Style = BotStyle | "human";

export type Seat = {
    id: number;
    name: string;
    style: Style;
    stack: number;
    hole: [number, number];
    folded: boolean;
    allIn: boolean;
    /** chips put in on the current street */
    bet: number;
    /** chips put in during the whole hand */
    committed: number;
    needsAct: boolean;
    canRaise: boolean;
    pos: Position;
};

export type Action = { type: "fold" } | { type: "check" } | { type: "call" } | { type: "raise"; to: number } | { type: "allin" };

export type LogEntry = {
    street: Street;
    seat: number;
    /** what happened: fold, check, call, bet, raise, allin, post (blinds) */
    what: "fold" | "check" | "call" | "bet" | "raise" | "post";
    /** the street total for this seat after the action (for bets and raises) or the chips paid */
    amount: number;
    allIn: boolean;
    potAfter: number;
};

export type Pot = { amount: number; eligible: number[] };
export type Award = { pot: number; amount: number; winners: number[] };
export type HandResult = {
    awards: Award[];
    /** chips won by each seat id in this hand (gross, before taking away what the seat put in) */
    won: Record<number, number>;
    /** net result per seat id (won minus committed) */
    net: Record<number, number>;
    /** score of each seat that reached the showdown */
    scores: Record<number, number>;
    showdown: boolean;
};

export type Hand = {
    seats: Seat[];
    button: number;
    sb: number;
    bb: number;
    board: number[];
    deck: number[];
    street: Street;
    toAct: number;
    currentBet: number;
    /** size of the last full raise (or the big blind), the minimum raise step */
    lastRaise: number;
    /** the big blind, the smallest bet */
    blind: number;
    raises: number;
    log: LogEntry[];
    done: boolean;
    result?: HandResult;
};

export type HandConfig = {
    stacks: number[];
    names?: string[];
    styles?: Style[];
    button: number;
    sb: number;
    bb: number;
    seed: number;
};

export const potOf = (h: Hand) => h.seats.reduce((a, s) => a + s.committed, 0);

/** Position labels, in seat order starting from the button */
export function positionsFor(n: number): Position[] {
    if (n === 2) return ["BTN", "BB"];
    const mid: Position[] = ["UTG", "MP", "CO"];
    return ["BTN", "SB", "BB", ...mid.slice(3 - (n - 3))];
}

/** Pay blinds, deal two cards to each seat and set the first player to act */
export function newHand(cfg: HandConfig): Hand {
    const n = cfg.stacks.length;
    if (n < 2 || n > 9) throw new Error("2 to 9 players");
    if (cfg.stacks.some((s) => s <= 0)) throw new Error("everyone needs chips");
    const deck = shuffle(makeDeck(), rng(cfg.seed));
    const labels = positionsFor(n);
    const seats: Seat[] = cfg.stacks.map((stack, i) => ({
        id: i,
        name: cfg.names?.[i] ?? `Seat ${i + 1}`,
        style: cfg.styles?.[i] ?? "tag",
        stack,
        hole: [deck[i * 2], deck[i * 2 + 1]],
        folded: false,
        allIn: false,
        bet: 0,
        committed: 0,
        needsAct: true,
        canRaise: true,
        pos: labels[(i - cfg.button + n) % n],
    }));
    const h: Hand = {
        seats,
        button: cfg.button,
        sb: n === 2 ? cfg.button : (cfg.button + 1) % n,
        bb: n === 2 ? (cfg.button + 1) % n : (cfg.button + 2) % n,
        board: [],
        deck: deck.slice(n * 2),
        street: "preflop",
        toAct: -1,
        currentBet: 0,
        lastRaise: cfg.bb,
        blind: cfg.bb,
        raises: 0,
        log: [],
        done: false,
    };
    const post = (i: number, blind: number) => {
        const s = h.seats[i];
        const pay = Math.min(blind, s.stack);
        s.stack -= pay;
        s.bet += pay;
        s.committed += pay;
        if (s.stack === 0) s.allIn = true;
        h.currentBet = Math.max(h.currentBet, s.bet);
        h.log.push({ street: "preflop", seat: i, what: "post", amount: pay, allIn: s.allIn, potAfter: potOf(h) });
    };
    post(h.sb, cfg.sb);
    post(h.bb, cfg.bb);
    h.currentBet = cfg.bb;
    for (const s of h.seats) s.needsAct = !s.allIn;
    settle(h, h.bb);
    return h;
}

export type Legal = {
    seat: number;
    toCall: number;
    canCheck: boolean;
    canRaise: boolean;
    /** smallest legal "raise to" (or bet) amount, street total. Equal to maxTo when only an all-in is possible */
    minTo: number;
    /** all-in "raise to" amount */
    maxTo: number;
    pot: number;
};

export function legal(h: Hand): Legal | null {
    if (h.done || h.toAct < 0) return null;
    const s = h.seats[h.toAct];
    const toCall = Math.min(h.currentBet - s.bet, s.stack);
    const maxTo = s.bet + s.stack;
    const others = h.seats.some((o) => o.id !== s.id && !o.folded && !o.allIn);
    const canRaise = s.canRaise && others && maxTo > h.currentBet;
    const minTo = Math.min(h.currentBet + h.lastRaise, maxTo);
    return { seat: s.id, toCall, canCheck: h.currentBet === s.bet, canRaise, minTo, maxTo, pot: potOf(h) };
}

/** Is this action allowed right now? */
export function isLegal(h: Hand, a: Action): boolean {
    const l = legal(h);
    if (!l) return false;
    switch (a.type) {
        case "fold":
            return true;
        case "check":
            return l.canCheck;
        case "call":
            return !l.canCheck;
        case "allin":
            return l.canCheck ? l.canRaise : true;
        case "raise":
            return l.canRaise && Number.isInteger(a.to) && a.to <= l.maxTo && (a.to >= l.minTo || a.to === l.maxTo) && a.to > h.currentBet;
    }
}

function clone(h: Hand): Hand {
    return structuredClone(h);
}

/** Apply an action and return the new hand (the old one is not changed). Throws on an illegal action. */
export function act(hand: Hand, a: Action): Hand {
    if (!isLegal(hand, a)) throw new Error(`illegal action ${JSON.stringify(a)} for seat ${hand.toAct}`);
    const h = clone(hand);
    const s = h.seats[h.toAct];
    const l = legal(hand)!;
    const push = (what: LogEntry["what"], amount: number) => h.log.push({ street: h.street, seat: s.id, what, amount, allIn: s.allIn, potAfter: potOf(h) });
    const pay = (chips: number) => {
        s.stack -= chips;
        s.bet += chips;
        s.committed += chips;
        if (s.stack === 0) s.allIn = true;
    };
    let action = a;
    if (action.type === "allin") action = l.canRaise && l.maxTo > h.currentBet ? { type: "raise", to: l.maxTo } : l.canCheck ? { type: "check" } : { type: "call" };
    if (action.type === "fold") {
        s.folded = true;
        s.needsAct = false;
        push("fold", 0);
    } else if (action.type === "check") {
        s.needsAct = false;
        push("check", 0);
    } else if (action.type === "call") {
        pay(l.toCall);
        s.needsAct = false;
        push("call", l.toCall);
    } else {
        const to = action.to;
        const inc = to - h.currentBet;
        const opening = h.currentBet === 0;
        pay(to - s.bet);
        const full = inc >= h.lastRaise;
        for (const o of h.seats) {
            if (o.id === s.id || o.folded || o.allIn) continue;
            if (full) {
                o.needsAct = true;
                o.canRaise = true;
            } else {
                if (!o.needsAct) o.canRaise = false;
                o.needsAct = true;
            }
        }
        if (full) h.lastRaise = inc;
        h.currentBet = to;
        h.raises++;
        s.needsAct = false;
        push(opening ? "bet" : "raise", to);
    }
    h.toAct = -1;
    settle(h, s.id);
    return h;
}

/** Move to the next player (clockwise after seat `from`), the next street, or the end of the hand */
function settle(h: Hand, start: number) {
    let from = start;
    const n = h.seats.length;
    for (;;) {
        const live = h.seats.filter((s) => !s.folded);
        if (live.length === 1) return finish(h, false);
        for (let k = 1; k <= n; k++) {
            const i = (from + k) % n;
            const s = h.seats[i];
            if (!s.folded && !s.allIn && s.needsAct) {
                h.toAct = i;
                return;
            }
        }
        // the betting round is over
        if (h.street === "river") return finish(h, true);
        for (const s of h.seats) {
            s.bet = 0;
            s.canRaise = true;
        }
        h.currentBet = 0;
        h.lastRaise = h.blind;
        h.raises = 0;
        if (h.street === "preflop") {
            h.board.push(h.deck.shift()!, h.deck.shift()!, h.deck.shift()!);
            h.street = "flop";
        } else if (h.street === "flop") {
            h.board.push(h.deck.shift()!);
            h.street = "turn";
        } else {
            h.board.push(h.deck.shift()!);
            h.street = "river";
        }
        const active = h.seats.filter((s) => !s.folded && !s.allIn).length;
        for (const s of h.seats) s.needsAct = !s.folded && !s.allIn && active >= 2;
        from = h.button;
    }
}

/** Split what every player put in into a main pot and side pots */
export function sidePots(players: { id: number; committed: number; folded: boolean }[]): Pot[] {
    const levels = [...new Set(players.filter((p) => !p.folded && p.committed > 0).map((p) => p.committed))].sort((a, b) => a - b);
    const pots: Pot[] = [];
    let prev = 0;
    for (const level of levels) {
        let amount = 0;
        for (const p of players) amount += Math.min(p.committed, level) - Math.min(p.committed, prev);
        const eligible = players.filter((p) => !p.folded && p.committed >= level).map((p) => p.id);
        const last = pots[pots.length - 1];
        if (last && last.eligible.length === eligible.length && last.eligible.every((x, i) => x === eligible[i])) last.amount += amount;
        else pots.push({ amount, eligible });
        prev = level;
    }
    // chips from folded players above the highest live commitment (cannot normally happen) go to the last pot
    const total = players.reduce((a, p) => a + p.committed, 0);
    const assigned = pots.reduce((a, p) => a + p.amount, 0);
    if (assigned < total && pots.length) pots[pots.length - 1].amount += total - assigned;
    return pots;
}

/** Give every pot to its best hand (ties split, odd chips to the first winner left of the button) */
export function distribute(pots: Pot[], scores: Record<number, number>, button: number, n: number): { awards: Award[]; won: Record<number, number> } {
    const awards: Award[] = [];
    const won: Record<number, number> = {};
    for (const pot of pots) {
        const best = Math.max(...pot.eligible.map((id) => scores[id]));
        const winners = pot.eligible.filter((id) => scores[id] === best);
        winners.sort((a, b) => ((a - button - 1 + n) % n) - ((b - button - 1 + n) % n));
        const each = Math.floor(pot.amount / winners.length);
        let odd = pot.amount - each * winners.length;
        for (const w of winners) {
            const extra = odd > 0 ? 1 : 0;
            odd -= extra;
            won[w] = (won[w] ?? 0) + each + extra;
        }
        awards.push({ pot: pot.amount, amount: pot.amount, winners });
    }
    return { awards, won };
}

function finish(h: Hand, showdown: boolean) {
    const n = h.seats.length;
    const live = h.seats.filter((s) => !s.folded);
    if (showdown) {
        // run out any missing board cards (everyone is all-in)
        while (h.board.length < 5) h.board.push(h.deck.shift()!);
        h.street = "showdown";
    }
    const scores: Record<number, number> = {};
    if (showdown) for (const s of live) scores[s.id] = evaluate([...s.hole, ...h.board]);
    else scores[live[0].id] = 0;
    const pots = sidePots(h.seats.map((s) => ({ id: s.id, committed: s.committed, folded: s.folded })));
    const { awards, won } = distribute(pots, scores, h.button, n);
    const net: Record<number, number> = {};
    for (const s of h.seats) {
        s.stack += won[s.id] ?? 0;
        net[s.id] = (won[s.id] ?? 0) - s.committed;
    }
    h.done = true;
    h.toAct = -1;
    h.result = { awards, won, net, scores, showdown };
}

// ---------- helpers for bots and for the screen ----------

/** Round a "raise to" amount into the legal range */
export function clampRaise(h: Hand, to: number): number {
    const l = legal(h);
    if (!l) return to;
    return Math.max(l.minTo, Math.min(l.maxTo, Math.round(to)));
}

/** A raise-to amount for a fraction of the pot, counted the usual way (after calling) */
export function sizeTo(h: Hand, fractionOfPot: number): number {
    const l = legal(h)!;
    const s = h.seats[l.seat];
    const potAfterCall = l.pot + l.toCall;
    return clampRaise(h, s.bet + l.toCall + fractionOfPot * potAfterCall);
}

/** Seats that can still win the pot, other than `id` */
export const opponentsOf = (h: Hand, id: number) => h.seats.filter((s) => s.id !== id && !s.folded).length;

export type { Rng, Position };
