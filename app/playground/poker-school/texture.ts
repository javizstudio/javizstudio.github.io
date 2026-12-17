// Poker School: reading the board. How wet (connected, suited) or dry is a flop?
//
// A board is "paired" if two cards share a rank. Otherwise it gets a wetness score:
//   flush: three of a suit +3, two of a suit +1
//   straight: all three cards inside a five-card window +3, otherwise +1 for each neighbouring pair that is one or two ranks apart
// Wet is 3 or more, dry is 1 or less. A score of 2 is a "medium" board, where players disagree.

import { rankOf, suitOf } from "./cards";

export type Texture = "dry" | "wet" | "paired" | "medium";

export function wetness(flop: readonly number[]): number {
    const ranks = flop.map(rankOf).sort((a, b) => a - b);
    const suits = [0, 0, 0, 0];
    for (const c of flop) suits[suitOf(c)]++;
    const maxSuit = Math.max(...suits);
    const flush = maxSuit === 3 ? 3 : maxSuit === 2 ? 1 : 0;
    // the ace can also play low (as rank -1)
    const sets = [ranks];
    if (ranks.includes(12)) sets.push([-1, ...ranks.filter((r) => r !== 12)].sort((a, b) => a - b));
    let straight = 0;
    for (const rs of sets) {
        if (rs[rs.length - 1] - rs[0] <= 4) straight = Math.max(straight, 3);
        else {
            let near = 0;
            for (let i = 1; i < rs.length; i++) if (rs[i] - rs[i - 1] <= 2) near++;
            straight = Math.max(straight, near);
        }
    }
    return flush + straight;
}

export function textureOf(flop: readonly number[]): Texture {
    const ranks = flop.map(rankOf);
    if (new Set(ranks).size < 3) return "paired";
    const w = wetness(flop);
    return w >= 3 ? "wet" : w <= 1 ? "dry" : "medium";
}

export const TEXTURE_TEXT: Record<Texture, string> = {
    dry: "Dry: few draws are possible. Whoever was ahead usually stays ahead.",
    wet: "Wet: flush and straight draws are everywhere. Hands change fast.",
    paired: "Paired: fewer strong hands are possible, and a pair on the board makes full houses likely to be rare.",
    medium: "Medium: some draws, not many.",
};
