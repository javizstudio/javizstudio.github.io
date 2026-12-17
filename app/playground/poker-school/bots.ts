// Poker School: simple bots with distinct styles.
//
// Each bot looks at its own cards and the board only (it never sees other hole cards).
// - tight-passive: plays few hands, mostly calls, raises only with very strong hands.
// - loose-aggressive: plays many hands and bets or raises often, including bluffs.
// - calling-station: plays many hands, calls almost everything, rarely bets, rarely folds.
// - tag (tight-aggressive): follows the opening chart before the flop, bets strong hands, bluffs a little.

import { classOf, chen, FACING_RAISE_CONTINUE, FACING_RAISE_RERAISE, OPEN_RANGES, type OpenPosition } from "./chart";
import { equityVsRandom } from "./equity";
import { act, clampRaise, legal, opponentsOf, sizeTo, type Action, type BotStyle, type Hand } from "./table";
import { rng, type Rng } from "./cards";

export const BOT_STYLES: BotStyle[] = ["tight-passive", "loose-aggressive", "calling-station", "tag"];

export type Profile = {
    name: string;
    emoji: string;
    blurb: string;
    /** share of hands played before the flop (voluntarily put chips in), measured by the test simulation (the test re-measures it) */
    vpip: number;
    /** how often the bot folds when it faces a bet after the flop, measured by the test simulation */
    foldToBet: number;
    adjust: string;
};

export const PROFILES: Record<BotStyle, Profile> = {
    "tight-passive": {
        name: "The Rock",
        emoji: "🪨",
        blurb: "Plays few hands and mostly calls. When it bets big, it usually has it.",
        vpip: 0.16,
        foldToBet: 0.7,
        adjust: "Steal its blinds often, bet when it checks, and fold when it suddenly raises.",
    },
    "loose-aggressive": {
        name: "The Maniac",
        emoji: "🔥",
        blurb: "Plays lots of hands and bets or raises all the time, with many bluffs.",
        vpip: 0.5,
        foldToBet: 0.3,
        adjust: "Let it bluff into you. Call down lighter with medium hands and raise your strong hands for value.",
    },
    "calling-station": {
        name: "The Station",
        emoji: "📞",
        blurb: "Plays many hands and calls almost any bet. It rarely folds and rarely raises.",
        vpip: 0.5,
        foldToBet: 0.1,
        adjust: "Do not bluff. Bet your good hands for value, and bet them bigger.",
    },
    tag: {
        name: "The Regular",
        emoji: "🎯",
        blurb: "Follows a starting-hand chart and bets good hands. Folds when it is beaten.",
        vpip: 0.18,
        foldToBet: 0.43,
        adjust: "Play a solid game. Use position, pick your bluffs with care, and avoid big pots with weak hands.",
    },
};

const clampP = (x: number) => Math.max(0, Math.min(1, x));

/** The action a bot takes now. Always a legal action. */
export function botAction(h: Hand, r: Rng): Action {
    const l = legal(h)!;
    const s = h.seats[l.seat];
    const style = s.style as BotStyle;
    const sane = (a: Action): Action => {
        // turn anything impossible into the safest legal action
        if (a.type === "raise") {
            if (!l.canRaise) return l.canCheck ? { type: "check" } : { type: "call" };
            return { type: "raise", to: clampRaise(h, a.to) };
        }
        if (a.type === "check" && !l.canCheck) return { type: "call" };
        if (a.type === "call" && l.canCheck) return { type: "check" };
        return a;
    };
    const free = l.canCheck;
    const potOdds = l.toCall / (l.pot + l.toCall || 1);
    const bb = h.blind;

    if (h.street === "preflop") {
        const cls = classOf(s.hole[0], s.hole[1]);
        const raised = h.currentBet > bb;
        const score = chen(s.hole[0], s.hole[1]);
        const roll = r();
        const cheap = l.toCall <= bb * 3; // calling a normal open raise or less
        if (style === "tag") {
            if (!raised) {
                if (s.pos === "BB") return free ? (roll < 0.1 && FACING_RAISE_RERAISE.has(cls) ? sane({ type: "raise", to: bb * 3 }) : { type: "check" }) : sane({ type: "call" });
                const open = OPEN_RANGES[s.pos as OpenPosition]?.has(cls);
                if (open) return sane({ type: "raise", to: bb * 2.5 + (h.log.filter((e) => e.what === "call").length) * bb });
                return s.pos === "SB" && l.toCall <= bb / 2 && score >= 6 ? sane({ type: "call" }) : free ? { type: "check" } : { type: "fold" };
            }
            if (FACING_RAISE_RERAISE.has(cls)) return sane({ type: "raise", to: h.currentBet * 3 });
            if (FACING_RAISE_CONTINUE.has(cls) && l.toCall <= h.currentBet * 1.2 + l.pot * 0.2) return sane({ type: "call" });
            return free ? { type: "check" } : s.pos === "BB" && l.toCall <= bb * 2 && score >= 9 ? { type: "call" } : { type: "fold" };
        }
        if (style === "tight-passive") {
            if (score >= 12 && roll < 0.7) return sane({ type: "raise", to: h.currentBet * (raised ? 3 : 3) });
            if (score >= (raised ? 9 : 6) && (cheap || score >= 11)) return sane({ type: "call" });
            return free ? { type: "check" } : { type: "fold" };
        }
        if (style === "loose-aggressive") {
            if (score >= 6 || roll < 0.12) if (roll < 0.6) return sane({ type: "raise", to: h.currentBet * 2.6 + bb });
            if (score >= 4 && (cheap || roll < 0.3)) return sane({ type: "call" });
            return free ? { type: "check" } : roll < 0.12 ? { type: "call" } : { type: "fold" };
        }
        // calling station
        if (score >= 13 && roll < 0.5) return sane({ type: "raise", to: h.currentBet * 3 });
        if (score >= 4 && (cheap || score >= 8)) return sane({ type: "call" });
        return free ? { type: "check" } : roll < 0.15 ? { type: "call" } : { type: "fold" };
    }

    // after the flop: look at equity against random hands
    const opps = Math.max(1, opponentsOf(h, s.id));
    const raw = equityVsRandom(s.hole, h.board, opps, { seed: Math.floor(r() * 2 ** 31), iterations: 160 }).equity;
    // a bettor has a stronger hand than a random one: each style respects that a different amount
    const respect = style === "tight-passive" ? 0.3 : style === "tag" ? 0.2 : style === "loose-aggressive" ? 0.04 : 0;
    const betSize = l.toCall / Math.max(1, l.pot - l.toCall);
    const eq = Math.max(0, raw - respect * Math.min(1.2, betSize) * (l.toCall > 0 ? 1 : 0));
    const roll = r();
    const single = opps === 1;
    // against several opponents a hand needs more equity than "random hand" equity suggests
    const need = potOdds + (style === "calling-station" ? -0.12 : style === "loose-aggressive" ? -0.02 : style === "tag" ? 0.04 : 0.1);
    const facing = !free;
    if (style === "calling-station") {
        if (eq > 0.88 && roll < 0.45) return sane({ type: "raise", to: sizeTo(h, 0.5) });
        if (free) return eq > 0.75 && roll < 0.3 ? sane({ type: "raise", to: sizeTo(h, 0.4) }) : { type: "check" };
        return eq > need || roll < 0.12 ? { type: "call" } : { type: "fold" };
    }
    if (style === "tight-passive") {
        if (eq > 0.85 && roll < 0.6) return sane({ type: "raise", to: sizeTo(h, 0.6) });
        if (free) return eq > 0.82 ? sane({ type: "raise", to: sizeTo(h, 0.5) }) : { type: "check" };
        return eq > need + 0.1 ? { type: "call" } : { type: "fold" };
    }
    if (style === "loose-aggressive") {
        if (eq > 0.62 || roll < 0.22) {
            if (free || roll < 0.55) return sane({ type: "raise", to: sizeTo(h, 0.55 + 0.4 * roll) });
        }
        if (free) return { type: "check" };
        return eq > need || roll < 0.15 ? { type: "call" } : { type: "fold" };
    }
    // tag
    if (eq > (single ? 0.72 : 0.78)) {
        if (free || roll < 0.5) return sane({ type: "raise", to: sizeTo(h, 0.66) });
    }
    if (free) return single && roll < clampP(0.22) && h.street === "flop" ? sane({ type: "raise", to: sizeTo(h, 0.5) }) : { type: "check" };
    if (!facing) return { type: "check" };
    return eq > need ? { type: "call" } : { type: "fold" };
}

/** Let bots act until it is the human's turn (or the hand ends). `humanSeat` = -1 means all bots. */
export function playBots(h: Hand, humanSeat: number, seed: number): Hand {
    const r = rng(seed);
    let cur = h;
    let guard = 0;
    while (!cur.done && cur.toAct !== humanSeat && guard++ < 500) cur = act(cur, botAction(cur, r));
    return cur;
}
