// The "Who invented it?" matching game. Pure logic.
// Each round has some inventions and some name cards. A card belongs to exactly one invention (same id).

export type Pair = { id: string; who: string };
export type Round = {
    /** Inventions, in the order shown on the left. */
    inventions: string[];
    /** Name cards, in the order shown on the right. Same ids as the inventions, shuffled. */
    cards: string[];
    matched: string[];
    wrong: number;
};

export function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffle<T>(items: T[], rnd: () => number): T[] {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

export function makeRound(pool: Pair[], seed: number, size = 5): Round {
    const rnd = mulberry32(seed);
    const n = Math.min(size, pool.length);
    const inventions = shuffle(pool.map((p) => p.id), rnd).slice(0, n);
    let cards = shuffle(inventions, rnd);
    // Never start with every card already lined up.
    for (let tries = 0; tries < 20 && n > 1 && cards.every((c, i) => c === inventions[i]); tries++) cards = shuffle(inventions, rnd);
    return { inventions, cards, matched: [], wrong: 0 };
}

/** The child puts the name card `cardId` on the invention `inventionId`. Wrong matches change nothing except the counter. */
export function tryMatch(r: Round, inventionId: string, cardId: string): { round: Round; ok: boolean } {
    if (!r.inventions.includes(inventionId) || !r.cards.includes(cardId) || r.matched.includes(inventionId)) return { round: r, ok: false };
    if (inventionId !== cardId) return { round: { ...r, wrong: r.wrong + 1 }, ok: false };
    return { round: { ...r, matched: [...r.matched, inventionId] }, ok: true };
}

export const isSolved = (r: Round): boolean => r.inventions.length > 0 && r.inventions.every((i) => r.matched.includes(i));

/** Stars for a finished round: fewer wrong tries is better. */
export const starsFor = (wrong: number): number => (wrong === 0 ? 3 : wrong <= 2 ? 2 : 1);
