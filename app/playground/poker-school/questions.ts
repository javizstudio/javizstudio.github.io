// Poker School: question generators and the pure functions that check answers.
// Every generator is seeded, so the same seed always gives the same question.

import { PROFILES } from "./bots";
import { buyinsNeeded, handsToProve, probBehind } from "./bankroll";
import { ALL_CLASSES, POSITION_INFO, cardsForClass, clearVerdict, chartVerdict, comboCount, type OpenPosition } from "./chart";
import { card, cardsPretty, int, makeDeck, pick, rankOf, shuffle, suitOf, type Rng, without, nCr, RANK_PLURAL } from "./cards";
import { bestOption, breakEvenFold, drawOuts, equityVsRandom, evCall, evRaise, exactFlopPercent, exactTurnPercent, hitChance, impliedNeeded, requiredEquity, ruleOf2, ruleOf4 } from "./equity";
import { CATEGORIES, categoryOf, evaluate, handName } from "./eval";
import { sidePots, type BotStyle } from "./table";
import { textureOf, TEXTURE_TEXT, type Texture } from "./texture";

export type CardGroup = { label: string; cards: number[] };
export type Answer =
    | { kind: "choice"; options: string[]; correct: number }
    | { kind: "number"; value: number; tol: number; unit: string }
    | { kind: "outs"; correct: number[]; pool: number[] }
    | { kind: "slider"; min: number; max: number; step: number; start: number; good: [number, number]; unit: string };

export type Question = {
    id: string;
    prompt: string;
    groups: CardGroup[];
    answer: Answer;
    explain: string;
    hint?: string;
    /** show the opening chart for this position as a hint */
    chart?: OpenPosition;
};
/** What the player gave: an option number, a number, a list of cards, or nothing yet */
export type Given = number | number[] | null;

export function isRight(q: Question, g: Given): boolean {
    const a = q.answer;
    if (g === null) return false;
    switch (a.kind) {
        case "choice":
            return typeof g === "number" && g === a.correct;
        case "number":
            return typeof g === "number" && Number.isFinite(g) && Math.abs(g - a.value) <= a.tol;
        case "outs": {
            if (!Array.isArray(g)) return false;
            const got = new Set(g);
            return got.size === a.correct.length && a.correct.every((c) => got.has(c));
        }
        case "slider":
            return typeof g === "number" && g >= a.good[0] && g <= a.good[1];
    }
}

/** The right answer, for tests and for "show me" */
export function solutionOf(q: Question): Given {
    const a = q.answer;
    switch (a.kind) {
        case "choice":
            return a.correct;
        case "number":
            return a.value;
        case "outs":
            return a.correct.slice();
        case "slider":
            return Math.round((a.good[0] + a.good[1]) / 2 / a.step) * a.step;
    }
}

/** The answer a player has before touching anything */
export function startingAnswer(q: Question): Given {
    return q.answer.kind === "slider" ? q.answer.start : null;
}

export const fmt = (x: number, digits = 1) => String(Math.round(x * 10 ** digits) / 10 ** digits);

function choice(r: Rng, id: string, prompt: string, groups: CardGroup[], right: string, wrong: string[], explain: string, hint?: string, extra?: Partial<Question>): Question {
    const distinct = [...new Set(wrong.filter((w) => w !== right))];
    const options = shuffle([right, ...distinct], r);
    return { id, prompt, groups, answer: { kind: "choice", options, correct: options.indexOf(right) }, explain, hint, ...extra };
}
function fixedChoice(id: string, prompt: string, groups: CardGroup[], options: string[], correct: number, explain: string, hint?: string): Question {
    return { id, prompt, groups, answer: { kind: "choice", options, correct }, explain, hint };
}
const number = (id: string, prompt: string, groups: CardGroup[], value: number, tol: number, unit: string, explain: string, hint?: string): Question => ({ id, prompt, groups, answer: { kind: "number", value, tol, unit }, explain, hint });

// ---------- World 1: rules and hand rankings ----------

function suitsPick(r: Rng, k: number): number[] {
    return shuffle([0, 1, 2, 3], r).slice(0, k);
}
function ranksPick(r: Rng, k: number, not: number[] = []): number[] {
    return shuffle(
        Array.from({ length: 13 }, (_, i) => i).filter((x) => !not.includes(x)),
        r,
    ).slice(0, k);
}
const run = (top: number) => (top === 3 ? [12, 0, 1, 2, 3] : [top, top - 1, top - 2, top - 3, top - 4]);

/** A random five-card hand of the given category (0 high card ... 8 straight flush) */
export function handOfCategory(r: Rng, cat: number): number[] {
    for (let tries = 0; tries < 1000; tries++) {
        let cs: number[] = [];
        if (cat === 8) {
            const s = int(r, 0, 3);
            cs = run(int(r, 3, 12)).map((x) => card(x, s));
        } else if (cat === 7) {
            const [q, k] = ranksPick(r, 2);
            cs = [0, 1, 2, 3].map((s) => card(q, s)).concat(card(k, int(r, 0, 3)));
        } else if (cat === 6) {
            const [t, p] = ranksPick(r, 2);
            cs = suitsPick(r, 3).map((s) => card(t, s)).concat(suitsPick(r, 2).map((s) => card(p, s)));
        } else if (cat === 5) {
            const s = int(r, 0, 3);
            cs = ranksPick(r, 5).map((x) => card(x, s));
        } else if (cat === 4) {
            cs = run(int(r, 3, 12)).map((x) => card(x, int(r, 0, 3)));
        } else if (cat === 3) {
            const [t, a, b] = ranksPick(r, 3);
            cs = suitsPick(r, 3).map((s) => card(t, s)).concat(card(a, int(r, 0, 3)), card(b, int(r, 0, 3)));
        } else if (cat === 2) {
            const [p, q, k] = ranksPick(r, 3);
            cs = suitsPick(r, 2).map((s) => card(p, s)).concat(suitsPick(r, 2).map((s) => card(q, s)), card(k, int(r, 0, 3)));
        } else if (cat === 1) {
            const [p, a, b, c] = ranksPick(r, 4);
            cs = suitsPick(r, 2).map((s) => card(p, s)).concat(card(a, int(r, 0, 3)), card(b, int(r, 0, 3)), card(c, int(r, 0, 3)));
        } else {
            cs = ranksPick(r, 5).map((x) => card(x, int(r, 0, 3)));
        }
        if (categoryOf(evaluate(cs)) === cat) return shuffle(cs, r);
    }
    throw new Error("no hand found");
}

export function qName(r: Rng, i: number): Question {
    const order = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], r);
    const cat = order[i % 9];
    const hand = handOfCategory(r, cat);
    const wrong = shuffle(
        CATEGORIES.filter((_, k) => k !== cat),
        r,
    ).slice(0, 3);
    return choice(r, `name-${i}`, "What is the best hand here?", [{ label: "Your five cards", cards: hand }], CATEGORIES[cat], wrong, `${handName(evaluate(hand))}. From the weakest: high card, pair, two pair, three of a kind, straight, flush, full house, four of a kind, straight flush.`, "From the top: straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, pair, high card.");
}

type Deal = { a: number[]; b: number[]; board: number[] };
const deal = (r: Rng): Deal => {
    const d = shuffle(makeDeck(), r);
    return { a: d.slice(0, 2), b: d.slice(2, 4), board: d.slice(4, 9) };
};
const WHO = ["Player A wins", "Player B wins", "Tie: split the pot"];
function dealQuestion(id: string, d: Deal, prompt: string, hint?: string): Question {
    const sa = evaluate([...d.a, ...d.board]);
    const sb = evaluate([...d.b, ...d.board]);
    const correct = sa > sb ? 0 : sa < sb ? 1 : 2;
    const verdict = correct === 2 ? "They tie, so the pot is split." : `${correct === 0 ? "A" : "B"} wins.`;
    return fixedChoice(
        id,
        prompt,
        [
            { label: "Board", cards: d.board },
            { label: "Player A", cards: d.a },
            { label: "Player B", cards: d.b },
        ],
        WHO,
        correct,
        `A makes: ${handName(sa)}. B makes: ${handName(sb)}. ${verdict}`,
        hint,
    );
}

export function qWinner(r: Rng, i: number): Question {
    for (;;) {
        const d = deal(r);
        const sa = evaluate([...d.a, ...d.board]);
        const sb = evaluate([...d.b, ...d.board]);
        if (sa !== sb && Math.max(categoryOf(sa), categoryOf(sb)) >= 1 && Math.abs(categoryOf(sa) - categoryOf(sb)) <= 3) return dealQuestion(`winner-${i}`, d, "Each player uses the best five of their two cards and the five board cards. Who wins?", "Name each player's best hand first, then compare the two names.");
    }
}

/** Both players make exactly one pair of the same rank, so only kickers decide */
export function qKicker(r: Rng, i: number): Question {
    for (let tries = 0; tries < 5000; tries++) {
        const [p, k1, k2, b1, b2, b3, b4] = ranksPick(r, 7);
        const [s1, s2, s3] = suitsPick(r, 3);
        const board = shuffle([card(p, s3), card(b1, int(r, 0, 3)), card(b2, int(r, 0, 3)), card(b3, int(r, 0, 3)), card(b4, int(r, 0, 3))], r);
        const d: Deal = { a: [card(p, s1), card(k1, int(r, 0, 3))], b: [card(p, s2), card(k2, int(r, 0, 3))], board };
        if (new Set([...d.a, ...d.b, ...board]).size !== 9) continue;
        const sa = evaluate([...d.a, ...d.board]);
        const sb = evaluate([...d.b, ...d.board]);
        if (categoryOf(sa) !== 1 || categoryOf(sb) !== 1) continue;
        if (sa === sb && i % 5 !== 4) continue;
        return dealQuestion(`kicker-${i}`, d, "Both players have a pair of the same rank. Who wins?", "Compare the best kicker first, then the next one. Look at all five cards of each hand.");
    }
    throw new Error("no kicker deal");
}

const wheelFirst = (sa: number, sb: number) => (sa >> 16 === 0x44 || sb >> 16 === 0x44) && false;
export function qTricky(r: Rng, i: number): Question {
    void wheelFirst;
    for (let tries = 0; tries < 200000; tries++) {
        const d = deal(r);
        const sa = evaluate([...d.a, ...d.board]);
        const sb = evaluate([...d.b, ...d.board]);
        const hi = Math.max(categoryOf(sa), categoryOf(sb));
        const lo = Math.min(categoryOf(sa), categoryOf(sb));
        const wheel = (s: number) => (categoryOf(s) === 4 || categoryOf(s) === 8) && ((s >> 16) & 15) === 3;
        if (sa !== sb && hi >= 4 && lo >= 2 && (i % 2 === 0 || wheel(sa) || wheel(sb) || hi !== lo)) {
            if (i === 0 && !(wheel(sa) || wheel(sb)) && tries < 150000) continue; // the first question shows an ace-low straight when it can
            return dealQuestion(`tricky-${i}`, d, "Careful: straights, flushes and full houses. Who wins?", "Rank order: flush beats straight, full house beats flush. A-2-3-4-5 is the lowest straight.");
        }
    }
    throw new Error("no tricky deal");
}

/** A broadway straight on the board with mixed suits: most hole cards cannot improve it, so the pot is split */
export function qTie(r: Rng, i: number): Question {
    for (let tries = 0; tries < 50000; tries++) {
        const top = i % 2 === 0 ? 12 : int(r, 8, 12);
        const suits = run(top).map(() => int(r, 0, 3));
        if (new Set(suits).size < 3) continue;
        const board = shuffle(run(top).map((x, k) => card(x, suits[k])), r);
        const rest = shuffle(without(board), r);
        const d: Deal = { a: rest.slice(0, 2), b: rest.slice(2, 4), board };
        const sa = evaluate([...d.a, ...d.board]);
        const sb = evaluate([...d.b, ...d.board]);
        if (sa === sb) return dealQuestion(`tie-${i}`, d, "The board is a straight. Who wins?", "Does either player have a card that makes a better hand than the board?");
    }
    throw new Error("no tie deal");
}

export function qSplitChips(r: Rng, i: number): Question {
    const winners = pick(r, [2, 3]);
    const each = int(r, 12, 90) * 5;
    const pot = each * winners;
    return number(`split-${i}`, `${winners} players tie for the best hand. The pot is ${pot} chips. How many chips does each one win?`, [], each, 0, "chips", `${pot} ÷ ${winners} = ${each}. (With an odd chip left over, the first winner left of the button gets it.)`, "Share the pot equally.");
}

export function qSidePot(r: Rng, i: number): Question {
    const small = int(r, 3, 10) * 10;
    const mid = small + int(r, 4, 12) * 10;
    const big = mid + int(r, 4, 12) * 10;
    const players = [
        { id: 0, committed: small, folded: false },
        { id: 1, committed: mid, folded: false },
        { id: 2, committed: big, folded: false },
    ];
    const pots = sidePots(players);
    const which = i % 2;
    const lines = `A is all-in for ${small}. B is all-in for ${mid}. C puts in ${big}.`;
    return number(
        `side-${i}`,
        `${lines} ${which === 0 ? "How big is the main pot (all three can win it)?" : "How big is the first side pot (only B and C can win it)?"}`,
        [],
        pots[which].amount,
        0,
        "chips",
        `Main pot: ${small} from each of three players = ${pots[0].amount}. First side pot: (${mid} - ${small}) from B and C = ${pots[1].amount}. The rest (${big - mid}) is only C's, so it goes back to C.`,
        "A short stack can only win from each player the amount it put in itself.",
    );
}

// ---------- World 2: outs ----------

function suitedDraw(r: Rng, kind: "flop" | "turn" | "four"): { hole: number[]; board: number[] } {
    for (;;) {
        const s = int(r, 0, 3);
        const o = (s + 1 + int(r, 0, 2)) % 4;
        const rs = ranksPick(r, 6);
        let hole: number[];
        let board: number[];
        if (kind === "flop") {
            hole = [card(rs[0], s), card(rs[1], s)];
            board = [card(rs[2], s), card(rs[3], s), card(rs[4], o)];
        } else if (kind === "turn") {
            hole = [card(rs[0], s), card(rs[1], s)];
            board = [card(rs[2], s), card(rs[3], s), card(rs[4], o), card(rs[5], (o + 1) % 4 === s ? (o + 2) % 4 : (o + 1) % 4)];
        } else {
            hole = [card(rs[0], s), card(rs[1], o)];
            board = [card(rs[2], s), card(rs[3], s), card(rs[4], s), card(rs[5], o)];
        }
        if (drawOuts(hole, board, 5).length === 9 && categoryOf(evaluate([...hole, ...board])) <= 1) return { hole, board };
    }
}

function setDraw(r: Rng): { hole: number[]; board: number[] } {
    for (;;) {
        const [p, a, b, c] = ranksPick(r, 4);
        const [s1, s2] = suitsPick(r, 2);
        const hole = [card(p, s1), card(p, s2)];
        const board = [card(a, int(r, 0, 3)), card(b, int(r, 0, 3)), card(c, int(r, 0, 3))];
        if (drawOuts(hole, board, 3).length === 2 && new Set(board.map(suitOf)).size === 3) return { hole, board };
    }
}

type StraightKind = "open" | "gut" | "edge" | "combo";
function straightDraw(r: Rng, kind: StraightKind): { hole: number[]; board: number[]; outs: number } {
    for (let tries = 0; tries < 20000; tries++) {
        let ranks: number[];
        let expected: number;
        if (kind === "open") {
            const b = int(r, 1, 7);
            ranks = [b, b + 1, b + 2, b + 3];
            expected = 8;
        } else if (kind === "gut") {
            const b = int(r, 1, 8);
            ranks = [b, b + 1, b + 2, b + 4];
            expected = 4;
        } else if (kind === "edge") {
            ranks = pick(r, [[9, 10, 11, 12], [12, 0, 1, 2]]);
            expected = 4;
        } else {
            const b = int(r, 2, 7);
            ranks = [b, b + 1, b + 2, b + 3];
            expected = 15;
        }
        const fifth = ranksPick(r, 1, [...ranks, ...ranks.map((x) => x - 1), ...ranks.map((x) => x + 1), ...ranks.map((x) => x + 4), ...ranks.map((x) => x - 4)])[0];
        const mixed = shuffle([...ranks, fifth], r);
        const all = mixed;
        let cs: number[];
        if (kind === "combo") {
            const s = int(r, 0, 3);
            const o = (s + 1) % 4;
            // two hole cards of the draw and one more draw card in the suit, so four cards share the suit
            const sorted = shuffle(ranks, r);
            cs = [card(sorted[0], s), card(sorted[1], s), card(sorted[2], s), card(sorted[3], o), card(fifth, s)];
        } else {
            cs = all.map((x) => card(x, int(r, 0, 3)));
        }
        if (new Set(cs).size !== 5) continue;
        if (kind !== "combo") {
            const counts = [0, 0, 0, 0];
            for (const c of cs) counts[suitOf(c)]++;
            if (Math.max(...counts) > 2) continue;
        }
        const hole = cs.slice(0, 2);
        const board = cs.slice(2);
        if (drawOuts(hole, board, 4).length === expected && categoryOf(evaluate(cs)) <= 1) return { hole, board, outs: expected };
    }
    throw new Error("no straight draw");
}

const drawGroups = (hole: number[], board: number[]): CardGroup[] => [
    { label: "Board", cards: board },
    { label: "Your hand", cards: hole },
];

export function qCountFlush(r: Rng, i: number): Question {
    if (i === 3 || i === 4) {
        const d = setDraw(r);
        return number(`out-set-${i}`, "You hold a pocket pair and want to hit a set on the next card. How many cards help?", drawGroups(d.hole, d.board), drawOuts(d.hole, d.board, 3).length, 0, "outs", "Only two cards of your rank are left in the deck (4 minus the 2 in your hand).", "Count the cards of your pair's rank still unseen.");
    }
    const kind = (["flop", "turn", "four"] as const)[i % 3];
    const d = suitedDraw(r, kind);
    const outs = drawOuts(d.hole, d.board, 5).length;
    return number(`out-flush-${i}`, "How many unseen cards complete your flush on the next card?", drawGroups(d.hole, d.board), outs, 0, "outs", `A suit has 13 cards. You can see 4 of this suit, so 13 - 4 = ${outs} are left.`, "13 cards in a suit, minus the ones you can see.");
}

export function qCountStraight(r: Rng, i: number): Question {
    const kinds: StraightKind[] = ["open", "gut", "open", "edge", "combo"];
    const kind = kinds[i % 5];
    const d = straightDraw(r, kind);
    const why: Record<StraightKind, string> = {
        open: "Open-ended: two ranks complete it, 4 cards each = 8 outs.",
        gut: "Gutshot: only one rank fills the gap, 4 cards = 4 outs.",
        edge: "One end of the straight is at the edge (nothing above the ace, nothing below the ace-low straight), so only one rank helps: 4 outs.",
        combo: "A flush draw (9) and an open-ended straight draw (8) share two cards, so 9 + 8 - 2 = 15 outs.",
    };
    return number(`out-straight-${i}`, kind === "combo" ? "How many cards make a straight or a flush on the next card?" : "How many cards make a straight on the next card?", drawGroups(d.hole, d.board), d.outs, 0, "outs", why[kind], "Which ranks complete five in a row? Each rank has 4 cards.");
}

export function qPickOuts(r: Rng, i: number): Question {
    const kinds = ["gut", "flush", "open", "set", "combo"] as const;
    const kind = kinds[i % 5];
    let hole: number[];
    let board: number[];
    let target: number;
    let label: string;
    if (kind === "flush") {
        ({ hole, board } = suitedDraw(r, "flop"));
        target = 5;
        label = "Tap every card that completes your flush.";
    } else if (kind === "set") {
        ({ hole, board } = setDraw(r));
        target = 3;
        label = "Tap every card that gives you three of a kind.";
    } else {
        ({ hole, board } = straightDraw(r, kind === "gut" ? "gut" : kind === "open" ? "open" : "combo"));
        target = 4;
        label = kind === "combo" ? "Tap every card that gives you a straight or a flush." : "Tap every card that completes your straight.";
    }
    const correct = drawOuts(hole, board, target);
    return { id: `pick-${kind}-${i}`, prompt: label, groups: drawGroups(hole, board), answer: { kind: "outs", correct, pool: without([...hole, ...board]) }, explain: `There are ${correct.length} outs: ${cardsPretty(correct.slice().sort((x, y) => y - x))}.`, hint: "Think about which ranks (or which suit) finish the hand, then tap all four cards of each rank." };
}

export function qRule(r: Rng, i: number): Question {
    const flop = i % 2 === 0;
    const outs = pick(r, [4, 6, 8, 9, 12, 15]);
    return number(
        `rule-${i}`,
        flop ? `It is the flop and you have ${outs} outs. Use the rule of 4: about what percent are you to hit by the river?` : `It is the turn and you have ${outs} outs. Use the rule of 2: about what percent are you to hit on the river?`,
        [],
        flop ? ruleOf4(outs) : ruleOf2(outs),
        0,
        "%",
        flop ? `Rule of 4: ${outs} x 4 = ${ruleOf4(outs)}%. (The exact answer is ${fmt(exactFlopPercent(outs))}%.)` : `Rule of 2: ${outs} x 2 = ${ruleOf2(outs)}%. (The exact answer is ${fmt(exactTurnPercent(outs))}%.)`,
        flop ? "Two cards are still to come, so multiply by 4." : "One card is still to come, so multiply by 2.",
    );
}

export function qExact(r: Rng, i: number): Question {
    const flop = i % 2 === 0;
    const outs = pick(r, [4, 8, 9, 12, 15]);
    const exact = flop ? exactFlopPercent(outs) : exactTurnPercent(outs);
    return number(
        `exact-${i}`,
        flop ? `${outs} outs on the flop (47 unseen cards, two to come). What is the exact chance to hit by the river?` : `${outs} outs on the turn (46 unseen cards, one to come). What is the exact chance to hit on the river?`,
        [],
        Math.round(exact * 10) / 10,
        0.6,
        "%",
        flop ? `1 - (${47 - outs}/47 x ${46 - outs}/46) = ${fmt(exact)}%. The rule of 4 says ${ruleOf4(outs)}%, which is ${ruleOf4(outs) > exact ? "too high" : "close"}. The rule gets rough above about 8 outs.` : `${outs}/46 = ${fmt(exact)}%. The rule of 2 says ${ruleOf2(outs)}%.`,
        flop ? "Chance you miss twice = (unseen minus outs) / unseen, then the next one. Hit chance = 1 minus that." : "One card to come: outs divided by 46.",
    );
}

// ---------- World 3: pot odds and EV ----------

export function qRequired(r: Rng, i: number): Question {
    const pot = pick(r, [60, 80, 100, 120, 150, 200]);
    const frac = pick(r, [0.25, 0.5, 0.75, 1]);
    const bet = pot * frac;
    const need = requiredEquity(pot + bet, bet) * 100;
    return number(`req-${i}`, `The pot is ${pot}. Your opponent bets ${bet}. What equity (in percent) do you need to call?`, [], Math.round(need * 10) / 10, 0.6, "%", `After the bet the pot is ${pot + bet}. Calling ${bet} makes the pot ${pot + 2 * bet}. You need ${bet} / ${pot + 2 * bet} = ${fmt(need)}%.`, "Call amount divided by (pot after your call).");
}

export function qCallFold(r: Rng, i: number): Question {
    for (;;) {
        const pot = pick(r, [100, 120, 150, 200, 240]);
        const call = pick(r, [30, 40, 50, 60, 80, 100]);
        const eq = int(r, 15, 60) / 100;
        const need = requiredEquity(pot, call);
        if (Math.abs(eq - need) < 0.04) continue;
        const ev = evCall(eq, pot, call);
        return fixedChoice(`callfold-${i}`, `The pot is ${pot} (the bet is already in). You must call ${call}. Your hand wins ${Math.round(eq * 100)}% of the time. Call or fold?`, [], ["Call", "Fold"], ev > 0 ? 0 : 1, `You need ${fmt(need * 100)}%. You have ${Math.round(eq * 100)}%. The call is worth ${fmt(ev)} chips on average, so ${ev > 0 ? "call" : "fold"}.`, "Compare your equity with the equity the price asks for.");
    }
}

export function qEvNumber(r: Rng, i: number): Question {
    const pot = pick(r, [100, 120, 150, 200]);
    const call = pick(r, [30, 40, 50, 60, 80]);
    const eq = pick(r, [0.2, 0.25, 0.3, 0.35, 0.4, 0.45]);
    const ev = evCall(eq, pot, call);
    return number(`ev-${i}`, `The pot is ${pot} (the bet is in). You call ${call} and win ${Math.round(eq * 100)}% of the time. What is the expected value of calling, in chips? (Folding is 0.)`, [], Math.round(ev * 10) / 10, 0.6, "chips", `${Math.round(eq * 100)}% x ${pot + call} = ${fmt(eq * (pot + call))}, minus the ${call} you pay = ${fmt(ev)} chips. ${ev > 0 ? "Positive, so calling wins money over many hands." : "Negative, so folding is better."}`, "EV = equity x (pot + call) - call.");
}

export function qImplied(r: Rng, i: number): Question {
    for (;;) {
        const outs = pick(r, [8, 9, 12]);
        const pot = pick(r, [60, 80, 100, 120]);
        const call = pick(r, [30, 40, 50, 60]);
        const hit = outs / 46;
        const need = impliedNeeded(hit, pot, call);
        if (need < 10 || need > 400) continue;
        return number(`impl-${i}`, `Turn: you have ${outs} outs (one card to come, 46 unseen). The pot is ${pot} including the bet, and you must call ${call}. How many MORE chips must you win on average on the river, when you hit, for the call to break even?`, [], Math.round(need), 4, "chips", `Break-even: ${outs}/46 x (${pot} + ${call} + extra) = ${call}. So extra = ${call} / ${fmt(hit, 3)} - ${pot} - ${call} = ${fmt(need, 0)} chips.`, "Set EV = 0: hit chance x (pot + call + extra) = call. Solve for extra.");
    }
}

export function qBestOption(r: Rng, i: number): Question {
    for (let tries = 0; tries < 5000; tries++) {
        const pot = pick(r, [100, 120, 150, 200]);
        const call = pick(r, [30, 40, 50, 60]);
        const eq = int(r, 20, 60) / 100;
        const raiseTo = call * 3;
        const f = pick(r, [0.2, 0.3, 0.4, 0.5]);
        const { best, ev } = bestOption(eq, pot, call, raiseTo, f);
        const sorted = Object.values(ev).sort((a, b) => b - a);
        if (sorted[0] - sorted[1] < 5) continue;
        const names = { fold: "Fold", call: "Call", raise: "Raise" } as const;
        return fixedChoice(`best-${i}`, `The pot is ${pot} (bet included). You face a bet of ${call}. Your hand wins ${Math.round(eq * 100)}% when called. If you raise to ${raiseTo}, the opponent folds ${Math.round(f * 100)}% of the time. Best choice?`, [], ["Fold", "Call", "Raise"], ["fold", "call", "raise"].indexOf(best), `Fold = 0. Call = ${fmt(ev.call)}. Raise = ${fmt(ev.raise)}. The best is ${names[best].toLowerCase()}.`, "Work out the EV of each option. Fold is always 0.");
    }
    throw new Error("no option question");
}

// ---------- World 4: preflop ----------

const holeCombos = (): [number, number][] => {
    const out: [number, number][] = [];
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) out.push([a, b]);
    return out;
};
const COMBOS = holeCombos();
const share = (pred: (a: number, b: number) => boolean) => (COMBOS.filter(([a, b]) => pred(a, b)).length / COMBOS.length) * 100;

export function qPreflopFacts(r: Rng, i: number): Question {
    const facts: Question[] = [
        number("f-pair", "You are dealt two cards. What is the chance of a pocket pair (percent)?", [], Math.round(share((a, b) => rankOf(a) === rankOf(b)) * 100) / 100, 0.15, "%", "When you hold one card, 3 of the other 51 cards match its rank: 3/51 = 5.88%.", "Whatever your first card is, how many of the remaining 51 match it?"),
        number("f-suited", "What is the chance that your two cards are suited (percent)?", [], Math.round(share((a, b) => suitOf(a) === suitOf(b)) * 100) / 100, 0.2, "%", "12 of the other 51 cards share your first card's suit: 12/51 = 23.5%.", "12 of the other 51 cards share the suit of your first card."),
        number("f-ak", "What is the chance of being dealt ace-king (any suits), in percent?", [], Math.round(share((a, b) => (rankOf(a) === 12 && rankOf(b) === 11) || (rankOf(a) === 11 && rankOf(b) === 12)) * 100) / 100, 0.06, "%", "4 aces x 4 kings = 16 combinations out of 1,326: 1.21%.", "Count the combinations: 4 x 4. There are 1,326 two-card hands."),
        number("f-set", "You hold a pocket pair. What is the chance the flop gives you a set or better (one of the two remaining cards of your rank), in percent?", [], Math.round((1 - nCr(48, 3) / nCr(50, 3)) * 1000) / 10, 0.3, "%", "The flop misses both cards with C(48,3)/C(50,3) = 88.2%. So you hit 11.8% of the time, about 1 in 8.5.", "Find the chance that none of the 3 flop cards is one of your 2 outs."),
        number("f-fd", "You hold two suited cards. The flop brings exactly two more of your suit. What is the chance to complete the flush by the river, in percent?", [], Math.round(exactFlopPercent(9) * 10) / 10, 0.6, "%", "9 outs, 47 unseen cards, two to come: 1 - (38/47 x 37/46) = 35.0%.", "Use 9 outs. The rule of 4 says 36%, the exact answer is a little lower."),
    ];
    const order = shuffle([0, 1, 2, 3, 4], r);
    return facts[order[i % 5]];
}

function chartQuestion(r: Rng, id: string, positions: OpenPosition[]): Question {
    for (let tries = 0; tries < 10000; tries++) {
        const pos = pick(r, positions);
        const cls = pick(r, ALL_CLASSES);
        const v = clearVerdict(pos, cls);
        if (!v) continue;
        const hole = cardsForClass(cls, r);
        const info = POSITION_INFO[pos];
        return {
            ...fixedChoice(
            id,
            `Everyone folded to you in the ${info.name} (${pos}). 100 big blinds deep, six players. What is your first action?`,
            [{ label: "Your hand", cards: hole }],
            ["Raise (open)", "Fold"],
            v === "open" ? 0 : 1,
            `${cls} is a ${v === "open" ? "clear open" : "clear fold"} from ${pos} on a standard chart. ${info.note} Charts are guidelines: tables, stack sizes and opponents change the best play.`,
            "Open the stronger hands more from late position. Pairs, suited aces and suited connectors gain the most from position.",
            ),
            chart: pos,
        };
    }
    throw new Error("no chart question");
}
export const qChartLate = (r: Rng, i: number) => chartQuestion(r, `chart-late-${i}`, ["CO", "BTN"]);
export const qChartEarly = (r: Rng, i: number) => chartQuestion(r, `chart-early-${i}`, ["UTG", "MP"]);
export const qChartMixed = (r: Rng, i: number) => chartQuestion(r, `chart-mixed-${i}`, ["UTG", "MP", "CO", "SB", "BTN"]);

// ---------- World 5: postflop ----------

function flopOfTexture(r: Rng, want: Texture): number[] {
    for (let tries = 0; tries < 20000; tries++) {
        const d = shuffle(makeDeck(), r).slice(0, 3);
        if (textureOf(d) === want) return d;
    }
    throw new Error("no flop");
}
export function qTexture(r: Rng, i: number): Question {
    const wants: Texture[] = shuffle(["dry", "wet", "paired", "dry", "wet"] as Texture[], r);
    const want = wants[i % 5];
    const flop = flopOfTexture(r, want);
    const names: Record<Texture, string> = { dry: "Dry", wet: "Wet", paired: "Paired", medium: "Medium" };
    return fixedChoice(`texture-${i}`, "How would you describe this flop?", [{ label: "Flop", cards: flop }], ["Dry", "Wet", "Paired"], ["dry", "wet", "paired"].indexOf(want), `${names[want]}. ${TEXTURE_TEXT[want]}`, "Look for three of one suit, or cards close together in rank, or a pair.");
}

export function qSizing(r: Rng, i: number): Question {
    const want: Texture = i % 2 === 0 ? "dry" : "wet";
    const flop = flopOfTexture(r, want);
    return fixedChoice(
        `sizing-${i}`,
        "You raised before the flop and one player called. You act first on this flop and want to bet. What size fits the board best?",
        [{ label: "Flop", cards: flop }],
        ["Small bet (about 1/3 of the pot)", "Big bet (about 3/4 of the pot)"],
        want === "dry" ? 0 : 1,
        want === "dry" ? "On a dry board few draws exist, so a small bet is enough: weaker hands fold and you risk little." : "On a wet board many draws exist. A bigger bet makes the draws pay a fair price instead of drawing cheaply. (A common guideline, not a law.)",
        "Dry boards: bet small. Wet boards: bet bigger.",
    );
}

export function qBreakEven(r: Rng, i: number): Question {
    const pot = pick(r, [60, 80, 100, 120, 150, 200]);
    const bet = pot * pick(r, [0.25, 0.5, 0.75, 1]);
    const f = breakEvenFold(pot, bet) * 100;
    return number(`bluff-${i}`, `You bluff with a hand that cannot win if called. The pot is ${pot} and you bet ${bet}. How often must the opponent fold (percent) for the bluff to break even?`, [], Math.round(f * 10) / 10, 0.6, "%", `You risk ${bet} to win ${pot}. Break-even fold = ${bet} / (${pot} + ${bet}) = ${fmt(f)}%. Bigger bets need more folds.`, "Risk divided by (risk plus reward).");
}

export function qBluffSize(r: Rng, i: number): Question {
    const pot = pick(r, [60, 100, 120, 200]);
    const f = pick(r, [0.4, 0.5, 0.6]);
    const step = pot / 20;
    const profitable = (b: number) => f * pot - (1 - f) * b > 0;
    let hi = 0;
    for (let b = step; b <= 2 * pot + 1e-9; b += step) if (profitable(b)) hi = b;
    const lo = pot / 2;
    return {
        id: `bluffsize-${i}`,
        prompt: `You will bluff the river and the opponent folds ${Math.round(f * 100)}% of the time, whatever you bet. The pot is ${pot}. Pick a bet of at least half the pot that still makes money.`,
        groups: [],
        answer: { kind: "slider", min: 0, max: 2 * pot, step, start: 2 * pot, good: [lo, hi], unit: "chips" },
        explain: `A bluff of size B earns ${Math.round(f * 100)}% x ${pot} - ${Math.round((1 - f) * 100)}% x B. That is above 0 only when B < ${fmt((pot * f) / (1 - f))}. So bets between ${lo} and ${fmt(hi)} work.`,
        hint: "Bluff EV = fold% x pot - (1 - fold%) x bet. Find where it is above zero.",
    };
}

export function qRiverPlan(r: Rng, i: number): Question {
    const goal = (["value", "check", "bluff", "value", "check"] as const)[i % 5];
    for (let tries = 0; tries < 20000; tries++) {
        const d = shuffle(makeDeck(), r);
        const hole = d.slice(0, 2);
        const board = d.slice(2, 7);
        const eq = equityVsRandom(hole, board, 1).equity;
        const zone = eq >= 0.78 ? "value" : eq >= 0.38 && eq <= 0.58 ? "check" : eq <= 0.2 ? "bluff" : null;
        if (zone !== goal) continue;
        const name = handName(evaluate([...hole, ...board]));
        const text = { value: "Bet for value: you beat most hands that will call.", check: "Check: you beat some hands but a bet mostly gets called by better ones and folded by worse ones.", bluff: "Nothing to show down with. If you bet, it is a bluff. Pick bluffs with care, or give up." }[goal];
        return fixedChoice(`river-${i}`, "River. The opponent checks to you. Against an average random hand, what is the best plan?", [{ label: "Board", cards: board }, { label: "Your hand", cards: hole }], ["Bet for value", "Check (showdown value)", "Bluff or give up"], ["value", "check", "bluff"].indexOf(goal), `You have ${name}. You beat about ${Math.round(eq * 100)}% of random hands. ${text}`, "How many of the possible opponent hands do you beat?");
    }
    throw new Error("no river hand");
}

export function qSemiBluff(r: Rng, i: number): Question {
    const pot = pick(r, [60, 100, 120]);
    const bet = pot * pick(r, [0.5, 0.75]);
    const eq = pick(r, [0.3, 0.35, 0.4, 0.45]);
    const f = pick(r, [0.3, 0.4, 0.5]);
    const ev = evRaise(eq, pot, 0, bet, f);
    return number(`semi-${i}`, `Flop. You have a draw that wins ${Math.round(eq * 100)}% of the time if called. The pot is ${pot}. You bet ${bet} and the opponent folds ${Math.round(f * 100)}% of the time. What is the expected value of the bet, in chips?`, [], Math.round(ev * 10) / 10, 1, "chips", `Folds: ${Math.round(f * 100)}% x ${pot} = ${fmt(f * pot)}. Calls: ${Math.round((1 - f) * 100)}% x (${fmt(eq)} x ${pot + 2 * bet} - ${bet}) = ${fmt((1 - f) * (eq * (pot + 2 * bet) - bet))}. Total ${fmt(ev)}. Fold equity adds to your draw equity.`, "EV = fold% x pot + call% x (equity x final pot - your bet).");
}

// ---------- World 6: opponents ----------

const STYLE_NAME: Record<BotStyle, string> = { "tight-passive": "The Rock (tight-passive)", "loose-aggressive": "The Maniac (loose-aggressive)", "calling-station": "The Station (calling station)", tag: "The Regular (tight-aggressive)" };
const STYLES = Object.keys(STYLE_NAME) as BotStyle[];
const pc = (x: number) => `${Math.round(x * 100)}%`;

export function qWhichStyle(r: Rng, i: number): Question {
    const style = STYLES[(int(r, 0, 3) + i) % 4];
    const p = PROFILES[style];
    return choice(r, `style-${i}`, `A player enters about ${pc(p.vpip)} of the pots and folds to a bet after the flop ${pc(p.foldToBet)} of the time. ${style === "calling-station" ? "They almost never raise." : style === "loose-aggressive" ? "They bet and raise a lot." : style === "tag" ? "They bet their good hands." : "They call a lot and raise rarely."} Which style is this?`, [], STYLE_NAME[style], STYLES.filter((s) => s !== style).map((s) => STYLE_NAME[s]), `${STYLE_NAME[style]}: ${p.blurb}`, "Tight = few hands. Loose = many. Passive = calls. Aggressive = bets and raises.");
}

export function qBluffVs(r: Rng, i: number): Question {
    for (let tries = 0; tries < 1000; tries++) {
        const style = pick(r, STYLES);
        const f = PROFILES[style].foldToBet;
        const pot = pick(r, [80, 100, 120]);
        const bet = pot * pick(r, [0.5, 0.66, 1]);
        const be = breakEvenFold(pot, bet);
        if (Math.abs(f - be) < 0.08) continue;
        return fixedChoice(`bluffvs-${i}`, `You missed completely. The pot is ${pot}. You think about bluffing ${fmt(bet, 0)}. Your opponent is ${STYLE_NAME[style]}, who folds to a bet about ${pc(f)} of the time. Bluff or give up?`, [], ["Bluff", "Give up"], f > be ? 0 : 1, `The bluff needs ${fmt(be * 100)}% folds. ${PROFILES[style].name} folds ${pc(f)}. ${f > be ? "That is enough, so bluffing makes money." : "That is not enough, so bluffing loses money."}`, "Compare the break-even fold rate with how often this player folds.");
    }
    throw new Error("no bluff question");
}

export function qAdjust(r: Rng, i: number): Question {
    const style = STYLES[(int(r, 0, 3) + i) % 4];
    return choice(r, `adjust-${i}`, `Which plan is best against ${STYLE_NAME[style]}?`, [], PROFILES[style].adjust, shuffle(STYLES.filter((s) => s !== style), r).slice(0, 2).map((s) => PROFILES[s].adjust), `${PROFILES[style].name}: ${PROFILES[style].blurb} ${PROFILES[style].adjust}`);
}

export function qBluffEv(r: Rng, i: number): Question {
    const style = STYLES[(int(r, 0, 3) + i) % 4];
    const f = PROFILES[style].foldToBet;
    const pot = pick(r, [100, 120]);
    const bet = pot * pick(r, [0.5, 0.66]);
    const ev = f * pot - (1 - f) * bet;
    return number(`bluffev-${i}`, `Pure bluff (no chance if called). The pot is ${pot}, you bet ${fmt(bet, 0)}. ${STYLE_NAME[style]} folds ${pc(f)} of the time. What is your expected value in chips?`, [], Math.round(ev * 10) / 10, 1.5, "chips", `${pc(f)} x ${pot} - ${pc(1 - f)} x ${fmt(bet, 0)} = ${fmt(ev)} chips. ${ev > 0 ? "Profitable." : "Losing."}`, "EV = fold% x pot - call% x bet.");
}

// ---------- World 7: bankroll and variance ----------

export function qBehind(r: Rng, i: number): Question {
    const wr = pick(r, [3, 4, 5, 6]);
    const sd = pick(r, [80, 90, 100]);
    const hands = pick(r, [5000, 10000, 20000, 50000]);
    const p = probBehind(wr, sd, hands / 100) * 100;
    return number(`behind-${i}`, `A winning player earns ${wr} big blinds per 100 hands with a standard deviation of ${sd} per 100 hands. After ${hands.toLocaleString("en-US")} hands, what is the chance (percent) they are still behind (below zero)? Use the normal curve.`, [], Math.round(p * 10) / 10, 1.5, "%", `Mean after ${hands / 100} units = ${wr * (hands / 100)} bb. Spread = ${sd} x sqrt(${hands / 100}) = ${fmt(sd * Math.sqrt(hands / 100), 0)} bb. z = ${fmt((wr * (hands / 100)) / (sd * Math.sqrt(hands / 100)), 2)}. Chance below zero = ${fmt(p)}%. Even a winner is often behind.`, "Chance below 0 = Phi(-mean / spread). Mean = winrate x units. Spread = sd x sqrt(units).");
}

export function qBankroll(r: Rng, i: number): Question {
    const wr = pick(r, [3, 4, 5]);
    const sd = pick(r, [70, 80, 90]);
    const risk = pick(r, [0.05, 0.02, 0.1]);
    const need = buyinsNeeded(wr, sd, risk);
    return {
        id: `roll-${i}`,
        prompt: `You win ${wr} bb/100 with a standard deviation of ${sd} bb/100. A buy-in is 100 big blinds. How many buy-ins keep your risk of ruin at ${Math.round(risk * 100)}% or less?`,
        groups: [],
        answer: { kind: "slider", min: 1, max: 80, step: 1, start: 5, good: [need, 80], unit: "buy-ins" },
        explain: `Risk of ruin is about exp(-2 x winrate x bankroll / sd squared). For ${Math.round(risk * 100)}% you need ${need} buy-ins. It is a model, not a promise: the winrate itself is uncertain.`,
        hint: "Risk of ruin = e^(-2 x winrate x bankroll / sd^2).",
    };
}

export function qSample(r: Rng, i: number): Question {
    const wr = pick(r, [2, 3, 4, 5, 6]);
    const sd = pick(r, [80, 90, 100]);
    const k = handsToProve(wr, sd);
    return number(`sample-${i}`, `You win ${wr} bb/100 with a standard deviation of ${sd} bb/100. About how many thousand hands until the 95% confidence interval of your measured winrate is as narrow as +-${wr} bb/100? (z = 1.96)`, [], Math.round(k), Math.max(3, Math.round(k * 0.03)), "thousand hands", `Standard error = sd / sqrt(units). Set 1.96 x ${sd} / sqrt(n) = ${wr}, so n = (${fmt((1.96 * sd) / wr)})² = ${fmt(k * 10, 0)} units of 100 hands = ${fmt(k, 0)},000 hands. Short results tell you very little.`, "1.96 x sd / sqrt(n) = winrate, solve for n (n counts blocks of 100 hands).");
}

const HABITS: { q: string; right: string; wrong: string[]; why: string }[] = [
    { q: "You lost three big pots in a row to bad luck. You feel angry and want to win it back fast. What do you do?", right: "Take a break or stop for the day", wrong: ["Move up to bigger stakes to win it back", "Play faster so you do not think about it"], why: "Anger makes you play too many hands and call too much. This is tilt. Step away." },
    { q: "Your bankroll is 12 buy-ins and you want to play a game where one buy-in is a third of your whole bankroll. What is wise?", right: "Stay at your usual stakes", wrong: ["Take the shot with all of it", "Borrow money to play bigger"], why: "A bankroll plan protects you from variance. Use play money for learning, and never use money you need." },
    { q: "You made a good call with 40% equity at the right price, but lost. What does that tell you?", right: "Nothing is wrong: a correct decision can lose", wrong: ["You should never call with draws", "The odds calculation was wrong"], why: "Judge decisions by their expected value, not by one result." },
    { q: "You have played 2,000 hands and your results are negative, but your analysis says you played well. What is the sensible view?", right: "The sample is too small to say much", wrong: ["You are a losing player for sure", "You should change everything now"], why: "2,000 hands is a tiny sample. Variance swamps the signal for tens of thousands of hands." },
    { q: "Which habit helps most over time?", right: "Review hands afterwards and fix leaks", wrong: ["Play as many hours in a row as you can", "Only remember the hands you won"], why: "Review and rest build skill. Marathon sessions and selective memory do not." },
    { q: "You are tired and distracted but there is a nice game. What is the best move?", right: "Skip it. Play when you can focus", wrong: ["Play anyway, the opponents are weak", "Play twice as many tables to stay busy"], why: "Your A-game matters more than the opponents. Tired play leaks chips." },
];
export function qHabit(r: Rng, i: number): Question {
    const order = shuffle(HABITS.map((_, k) => k), r);
    const h = HABITS[order[i % HABITS.length]];
    return choice(r, `habit-${i}`, h.q, [], h.right, h.wrong, h.why);
}

export { RANK_PLURAL, comboCount, chartVerdict, evCall, hitChance, sidePots as sidePotsFor };
