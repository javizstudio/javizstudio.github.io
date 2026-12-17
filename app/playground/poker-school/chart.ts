// Poker School: preflop hand classes and the opening chart (guidelines, not laws).
//
// A "class" is a hand without suits: "AA", "AKs" (suited), "AKo" (offsuit).
// The ranges below are a common, simple 6-max "first one in" chart at 100 big blinds.
// Real charts differ between sources and change with stack depth, rake and the table.

import { RANKS, card, rankOf, suitOf, type Rng, int } from "./cards";

export type Position = "UTG" | "MP" | "CO" | "BTN" | "SB" | "BB";
export const POSITIONS: Position[] = ["UTG", "MP", "CO", "BTN", "SB", "BB"];
export const OPEN_POSITIONS = ["UTG", "MP", "CO", "SB", "BTN"] as const;
export type OpenPosition = (typeof OPEN_POSITIONS)[number];

export const POSITION_INFO: Record<Position, { name: string; note: string }> = {
    UTG: { name: "Under the gun", note: "First to act before the flop. Five players are still behind you, so play only strong hands." },
    MP: { name: "Middle position", note: "Four players are behind you. A few more hands are fine." },
    CO: { name: "Cutoff", note: "Only the button and the blinds act after you. You can open many hands." },
    BTN: { name: "Button", note: "The best seat. You act last on every street after the flop." },
    SB: { name: "Small blind", note: "You will be out of position after the flop, but only the big blind is left to beat." },
    BB: { name: "Big blind", note: "You already paid a blind. You act last before the flop and first after it." },
};

/** The class of two hole cards, for example "AKs" */
export function classOf(c1: number, c2: number): string {
    let r1 = rankOf(c1);
    let r2 = rankOf(c2);
    if (r1 < r2) [r1, r2] = [r2, r1];
    if (r1 === r2) return RANKS[r1] + RANKS[r2];
    return RANKS[r1] + RANKS[r2] + (suitOf(c1) === suitOf(c2) ? "s" : "o");
}

/** All 169 classes: pairs on the diagonal, suited above it, offsuit below it */
export function gridClass(row: number, col: number): string {
    // row and col 0 = ace ... 12 = deuce
    const a = RANKS[12 - row];
    const b = RANKS[12 - col];
    if (row === col) return a + b;
    return row < col ? a + b + "s" : b + a + "o";
}
export const ALL_CLASSES: string[] = Array.from({ length: 169 }, (_, i) => gridClass(Math.floor(i / 13), i % 13));

/** How many two-card combinations a class has: 6 for pairs, 4 suited, 12 offsuit */
export const comboCount = (cls: string) => (cls.length === 2 ? 6 : cls[2] === "s" ? 4 : 12);

/** Parse range text such as "66+, A9s+, KTs+, AJo+, T9s" into a set of classes */
export function parseRange(text: string): Set<string> {
    const out = new Set<string>();
    for (const raw of text.split(",")) {
        const t = raw.trim();
        if (!t) continue;
        const plus = t.endsWith("+");
        const body = plus ? t.slice(0, -1) : t;
        const hi = RANKS.indexOf(body[0]);
        const lo = RANKS.indexOf(body[1]);
        if (hi < 0 || lo < 0) throw new Error(`bad range item: ${t}`);
        if (hi === lo) {
            for (let r = lo; r <= (plus ? 12 : lo); r++) out.add(RANKS[r] + RANKS[r]);
            continue;
        }
        const suffix = body[2] ?? "";
        if (suffix !== "s" && suffix !== "o") throw new Error(`need s or o: ${t}`);
        if (hi < lo) throw new Error(`write the high card first: ${t}`);
        for (let r = lo; r <= (plus ? hi - 1 : lo); r++) out.add(RANKS[hi] + RANKS[r] + suffix);
    }
    return out;
}

const RANGE_TEXT: Record<OpenPosition, string> = {
    UTG: "66+,A9s+,A5s,KTs+,QTs+,JTs,T9s,AJo+,KQo",
    MP: "44+,A7s+,A5s,A4s,K9s+,Q9s+,J9s+,T9s,98s,ATo+,KJo+,QJo",
    CO: "22+,A2s+,K7s+,Q9s+,J9s+,T8s+,97s+,87s,76s,65s,A9o+,KTo+,QTo+,JTo",
    SB: "22+,A2s+,K4s+,Q7s+,J8s+,T8s+,97s+,87s,76s,65s,A7o+,K9o+,QTo+,JTo",
    BTN: "22+,A2s+,K2s+,Q5s+,J7s+,T7s+,96s+,86s+,75s+,65s,54s,A2o+,K8o+,Q9o+,J9o+,T9o",
};
export const OPEN_RANGES: Record<OpenPosition, Set<string>> = {
    UTG: parseRange(RANGE_TEXT.UTG),
    MP: parseRange(RANGE_TEXT.MP),
    CO: parseRange(RANGE_TEXT.CO),
    SB: parseRange(RANGE_TEXT.SB),
    BTN: parseRange(RANGE_TEXT.BTN),
};
/** From tightest to loosest. Each range contains the one before it. */
export const LOOSENESS: OpenPosition[] = ["UTG", "MP", "CO", "SB", "BTN"];

/** Share of all hands (by combinations) that a position opens */
export function openShare(pos: OpenPosition): number {
    let c = 0;
    for (const k of OPEN_RANGES[pos]) c += comboCount(k);
    return c / 1326;
}

export type Verdict = "open" | "fold";
/** Chart answer for "everyone folded to you" */
export function chartVerdict(pos: Position, cls: string): Verdict {
    if (pos === "BB") return "fold"; // nobody to open against: the big blind just checks
    return OPEN_RANGES[pos].has(cls) ? "open" : "fold";
}

/**
 * Clear decisions only: "open" when the hand is also in the next tighter range, "fold" when it is also outside the
 * next looser range. Hands in between are close calls, and good players disagree about them.
 */
export function clearVerdict(pos: OpenPosition, cls: string): Verdict | null {
    const i = LOOSENESS.indexOf(pos);
    if (OPEN_RANGES[pos].has(cls)) {
        const tighter = LOOSENESS[Math.max(0, i - 1)];
        return OPEN_RANGES[tighter].has(cls) ? "open" : null;
    }
    const looser = LOOSENESS[Math.min(LOOSENESS.length - 1, i + 1)];
    return OPEN_RANGES[looser].has(cls) ? null : "fold";
}

/** Two cards of the given class with random suits */
export function cardsForClass(cls: string, r: Rng): [number, number] {
    const a = RANKS.indexOf(cls[0]);
    const b = RANKS.indexOf(cls[1]);
    if (a === b) {
        const s1 = int(r, 0, 3);
        let s2 = int(r, 0, 2);
        if (s2 >= s1) s2++;
        return [card(a, s1), card(b, s2)];
    }
    const s1 = int(r, 0, 3);
    if (cls[2] === "s") return [card(a, s1), card(b, s1)];
    let s2 = int(r, 0, 2);
    if (s2 >= s1) s2++;
    return [card(a, s1), card(b, s2)];
}

/** The Chen formula: a quick hand score. 20 is AA, about 5 is a playable hand, below 0 is trash. */
export function chen(c1: number, c2: number): number {
    let hi = rankOf(c1);
    let lo = rankOf(c2);
    if (hi < lo) [hi, lo] = [lo, hi];
    const pts = (r: number) => (r === 12 ? 10 : r === 11 ? 8 : r === 10 ? 7 : r === 9 ? 6 : (r + 2) / 2);
    let s = pts(hi);
    if (hi === lo) return Math.max(5, s * 2);
    if (suitOf(c1) === suitOf(c2)) s += 2;
    const gap = hi - lo - 1;
    s -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
    if (gap <= 1 && hi < 10) s += 1; // straight-making bonus when both cards are below a queen
    return Math.ceil(s);
}

export const FACING_RAISE_CONTINUE = parseRange("77+,AJs+,KQs,AQo+");
export const FACING_RAISE_RERAISE = parseRange("QQ+,AKs,AKo");
