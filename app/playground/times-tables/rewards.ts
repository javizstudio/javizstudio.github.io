// Stickers: one for each table that is fully mastered.
import { TABLE_ORDER, factId, maxOther } from "./facts";
import { isMastered, type Deck } from "./leitner";

export const STICKERS: Record<number, { icon: string; name: string }> = {
    1: { icon: "🐥", name: "Chick" },
    10: { icon: "🚀", name: "Rocket" },
    2: { icon: "🐼", name: "Panda" },
    5: { icon: "🖐️", name: "High five" },
    11: { icon: "🦄", name: "Unicorn" },
    3: { icon: "🐙", name: "Octopus" },
    4: { icon: "🍀", name: "Clover" },
    9: { icon: "🐳", name: "Whale" },
    6: { icon: "🦊", name: "Fox" },
    8: { icon: "🐝", name: "Bee" },
    7: { icon: "🌈", name: "Rainbow" },
    12: { icon: "🏆", name: "Trophy" },
};

/** A table is mastered when all its facts are in the top boxes (the 11s count up to 11 × 9). */
export function tableMastered(deck: Deck, table: number): boolean {
    for (let m = 1; m <= maxOther(table, true); m++) if (!isMastered(deck.cards[factId(table, m)])) return false;
    return true;
}

export const stickersEarned = (deck: Deck): number[] => TABLE_ORDER.filter((t) => tableMastered(deck, t));
