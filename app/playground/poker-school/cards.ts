// Poker School: cards, deck and a seeded random number generator (no React here).
//
// A card is a number 0..51. rank = card >> 2 (0 = deuce ... 12 = ace), suit = card & 3.

export type Rng = () => number;

export const RANKS = "23456789TJQKA";
export const SUITS = "cdhs";
export const SUIT_GLYPH = ["♣", "♦", "♥", "♠"] as const;
export const RANK_WORDS = ["Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Jack", "Queen", "King", "Ace"] as const;
export const RANK_PLURAL = ["Twos", "Threes", "Fours", "Fives", "Sixes", "Sevens", "Eights", "Nines", "Tens", "Jacks", "Queens", "Kings", "Aces"] as const;

/** A seeded random number generator: the same seed always gives the same numbers */
export function rng(seed: number): Rng {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const card = (rank: number, suit: number) => rank * 4 + suit;
export const rankOf = (c: number) => c >> 2;
export const suitOf = (c: number) => c & 3;
export const cardName = (c: number) => RANKS[c >> 2] + SUITS[c & 3];
export const cardPretty = (c: number) => RANKS[c >> 2].replace("T", "10") + SUIT_GLYPH[c & 3];
export const cardsPretty = (cs: readonly number[]) => cs.map(cardPretty).join(" ");

export function parseCard(s: string): number {
    const r = RANKS.indexOf(s[0].toUpperCase());
    const u = SUITS.indexOf(s[1].toLowerCase());
    if (r < 0 || u < 0 || s.length !== 2) throw new Error(`bad card: ${s}`);
    return card(r, u);
}
export const parseCards = (s: string) => s.trim().split(/\s+/).filter(Boolean).map(parseCard);

export const makeDeck = () => Array.from({ length: 52 }, (_, i) => i);

/** Fisher-Yates shuffle, returns a new array */
export function shuffle<T>(xs: readonly T[], r: Rng): T[] {
    const a = xs.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

/** All cards that are not in `used` */
export function without(used: readonly number[]): number[] {
    const u = new Set(used);
    return makeDeck().filter((c) => !u.has(c));
}

export function nCr(n: number, k: number): number {
    if (k < 0 || k > n) return 0;
    k = Math.min(k, n - k);
    let c = 1;
    for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
    return Math.round(c);
}

/** Random integer in [lo, hi] */
export const int = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
export const pick = <T,>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
