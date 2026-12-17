// Poker School: the hand evaluator. Best five of five, six or seven cards.
//
// The score of a hand is one integer: category << 20, then up to five 4-bit ranks.
// A higher score is a better hand. Equal scores tie exactly (suits never break a tie).
//
// Checked against (see also the tests):
// - https://en.wikipedia.org/wiki/Poker_probability (5-card and 7-card frequency tables)
// - https://en.wikipedia.org/wiki/List_of_poker_hands (ranking order, ace-low straight A-2-3-4-5)
// - https://en.wikipedia.org/wiki/Texas_hold_%27em (hole cards, flop/turn/river, "play the board")

import { RANKS, RANK_PLURAL, RANK_WORDS, rankOf, suitOf } from "./cards";

export const CATEGORIES = ["High card", "One pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"] as const;
export type Category = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

// For each 13-bit rank mask: the top rank of the best straight inside it (the wheel A-2-3-4-5 counts as 3), or -1.
const STRAIGHT_TOP = new Int8Array(8192).fill(-1);
// For each mask: its five highest ranks packed as 5 nibbles (highest in the top nibble)
const TOP5 = new Int32Array(8192);
for (let m = 0; m < 8192; m++) {
    let packed = 0;
    let n = 0;
    for (let r = 12; r >= 0 && n < 5; r--) {
        if (m & (1 << r)) {
            packed |= r << (16 - 4 * n);
            n++;
        }
    }
    TOP5[m] = packed;
    for (let top = 12; top >= 3; top--) {
        let need = 0;
        for (let k = 0; k < 5; k++) need |= 1 << (top - k < 0 ? 12 : top - k); // top=3: ranks 3,2,1,0 and the ace (bit 12)
        if ((m & need) === need) {
            STRAIGHT_TOP[m] = top;
            break;
        }
    }
}

const rc = new Int8Array(13);
const sm = new Int32Array(4);
const sc = new Int8Array(4);

/** Pack k kickers (the highest ranks of `mask`) after n already-packed nibbles */
const kick = (mask: number, n: number, k: number) => (TOP5[mask] >> (20 - 4 * k)) << (4 * (5 - n - k));

/** Score of the best five-card hand inside the given 5 to 7 cards */
export function evaluate(cards: ArrayLike<number>): number {
    rc.fill(0);
    sm[0] = sm[1] = sm[2] = sm[3] = 0;
    sc[0] = sc[1] = sc[2] = sc[3] = 0;
    const len = cards.length;
    for (let i = 0; i < len; i++) {
        const c = cards[i];
        const r = c >> 2;
        const s = c & 3;
        rc[r]++;
        sm[s] |= 1 << r;
        sc[s]++;
    }
    const all = sm[0] | sm[1] | sm[2] | sm[3];
    let fs = -1;
    for (let s = 0; s < 4; s++) if (sc[s] >= 5) fs = s;
    if (fs >= 0) {
        const t = STRAIGHT_TOP[sm[fs]];
        if (t >= 0) return (8 << 20) | (t << 16);
    }
    let quad = -1;
    let t1 = -1;
    let t2 = -1;
    let p1 = -1;
    let p2 = -1;
    for (let r = 12; r >= 0; r--) {
        const n = rc[r];
        if (n === 4) quad = r;
        else if (n === 3) {
            if (t1 < 0) t1 = r;
            else if (t2 < 0) t2 = r;
        } else if (n === 2) {
            if (p1 < 0) p1 = r;
            else if (p2 < 0) p2 = r;
        }
    }
    if (quad >= 0) return (7 << 20) | (quad << 16) | kick(all & ~(1 << quad), 1, 1);
    if (t1 >= 0 && (t2 >= 0 || p1 >= 0)) {
        const pr = t2 > p1 ? t2 : p1;
        return (6 << 20) | (t1 << 16) | (pr << 12);
    }
    if (fs >= 0) return (5 << 20) | TOP5[sm[fs]];
    const st = STRAIGHT_TOP[all];
    if (st >= 0) return (4 << 20) | (st << 16);
    if (t1 >= 0) return (3 << 20) | (t1 << 16) | kick(all & ~(1 << t1), 1, 2);
    if (p1 >= 0 && p2 >= 0) return (2 << 20) | (p1 << 16) | (p2 << 12) | kick(all & ~(1 << p1) & ~(1 << p2), 2, 1);
    if (p1 >= 0) return (1 << 20) | (p1 << 16) | kick(all & ~(1 << p1), 1, 3);
    return TOP5[all];
}

export const categoryOf = (score: number) => (score >> 20) as Category;

/** Compare two scores: 1 if a wins, -1 if b wins, 0 for a tie */
export const compare = (a: number, b: number) => (a > b ? 1 : a < b ? -1 : 0);

/** The five cards that make the best hand (brute force over the choices of 5 cards) */
export function bestFive(cards: readonly number[]): number[] {
    if (cards.length <= 5) return cards.slice();
    const target = evaluate(cards);
    const n = cards.length;
    const idx = [0, 1, 2, 3, 4];
    for (;;) {
        const five = idx.map((i) => cards[i]);
        if (evaluate(five) === target) return five;
        let i = 4;
        while (i >= 0 && idx[i] === n - 5 + i) i--;
        if (i < 0) break;
        idx[i]++;
        for (let j = i + 1; j < 5; j++) idx[j] = idx[j - 1] + 1;
    }
    return cards.slice(0, 5);
}

const rn = (r: number) => RANK_WORDS[r];
const rp = (r: number) => RANK_PLURAL[r];

/** A plain-English name of a score, for example "Full house, Kings full of Fours" */
export function handName(score: number): string {
    const c = categoryOf(score);
    const n = (i: number) => (score >> (16 - 4 * i)) & 15;
    switch (c) {
        case 8:
            return n(0) === 12 ? "Royal flush" : n(0) === 3 ? "Straight flush, five high (the wheel)" : `Straight flush, ${rn(n(0))} high`;
        case 7:
            return `Four ${rp(n(0))}, ${rn(n(1))} kicker`;
        case 6:
            return `Full house, ${rp(n(0))} full of ${rp(n(1))}`;
        case 5:
            return `Flush, ${rn(n(0))} high`;
        case 4:
            return n(0) === 3 ? "Straight, five high (the wheel)" : `Straight, ${rn(n(0))} high`;
        case 3:
            return `Three ${rp(n(0))}, ${RANKS[n(1)]} ${RANKS[n(2)]} kickers`.replace(/T/g, "10");
        case 2:
            return `Two pair, ${rp(n(0))} and ${rp(n(1))}, ${rn(n(2))} kicker`;
        case 1:
            return `Pair of ${rp(n(0))}, ${[n(1), n(2), n(3)].map((x) => RANKS[x]).join(" ")} kickers`.replace(/T/g, "10");
        default:
            return `${rn(n(0))} high, ${[n(1), n(2), n(3), n(4)].map((x) => RANKS[x]).join(" ")}`.replace(/T/g, "10");
    }
}

/** Short category name only */
export const categoryName = (score: number) => CATEGORIES[categoryOf(score)];

/** True when the score is a straight or straight flush that uses the ace as a low card */
export const isWheel = (score: number) => (categoryOf(score) === 4 || categoryOf(score) === 8) && ((score >> 16) & 15) === 3;

export { rankOf, suitOf };
