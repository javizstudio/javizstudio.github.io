// Leitner boxes for facts. Wrong facts drop to box 1 and come back soon. Known facts come back later and later.
import { factId, type Pair, type Rng } from "./facts";

export type Card = { box: number; due: number };
export type Deck = { cards: Record<string, Card>; tick: number };

export const BOXES = 5;
/** Questions to wait before a fact is due again, by box (index 0 is not used). */
export const INTERVALS = [0, 2, 5, 12, 30, 80];
export const SLOW_MS = 5000;
export const MASTERED_BOX = 4;

export const emptyDeck = (): Deck => ({ cards: {}, tick: 0 });

/**
 * Update one card after a question.
 * `ms` is null in calm mode. A slow right answer still helps, but it cannot lift a fact into the mastered boxes.
 */
export function review(card: Card | undefined, tick: number, firstTry: boolean, ms: number | null): Card {
    const box = card?.box ?? 1;
    if (!firstTry) return { box: 1, due: tick + INTERVALS[1] };
    let next = Math.min(BOXES, box + 1);
    if (ms !== null && ms > SLOW_MS) next = Math.min(next, Math.max(box, MASTERED_BOX - 1));
    return { box: next, due: tick + INTERVALS[next] };
}

export const isMastered = (card: Card | undefined) => !!card && card.box >= MASTERED_BOX;

/** Apply one answered question to the deck. */
export function record(deck: Deck, id: string, firstTry: boolean, ms: number | null): Deck {
    const tick = deck.tick + 1;
    return { tick, cards: { ...deck.cards, [id]: review(deck.cards[id], tick, firstTry, ms) } };
}

/**
 * Pick the next fact: overdue ones first (lowest box, most overdue), then new ones, then the soonest due.
 * Every third question skips the box-1 facts, so a few hard facts can never crowd out everything else.
 */
export function pickNext(pool: readonly Pair[], deck: Deck, rng: Rng, avoidId?: string): Pair {
    let list = pool.filter((p) => factId(p.table, p.other) !== avoidId);
    if (list.length === 0) list = [...pool];
    const info = list.map((p) => ({ p, card: deck.cards[factId(p.table, p.other)] }));
    const choose = <T,>(xs: T[]) => xs[Math.floor(rng() * xs.length)];
    const overdue = (xs: typeof info) => {
        const score = (x: { card?: Card }) => x.card!.box * 1000 - (deck.tick - x.card!.due);
        const best = Math.min(...xs.map(score));
        return choose(xs.filter((x) => score(x) === best)).p;
    };
    const due = info.filter((x) => x.card && x.card.due <= deck.tick);
    const fresh = info.filter((x) => !x.card);
    if (deck.tick % 3 === 2) {
        const calmer = due.filter((x) => x.card!.box > 1);
        if (calmer.length) return overdue(calmer);
        if (fresh.length) return choose(fresh).p;
    }
    if (due.length) return overdue(due);
    if (fresh.length) return choose(fresh).p;
    const soonest = Math.min(...info.map((x) => x.card!.due));
    return choose(info.filter((x) => x.card!.due === soonest)).p;
}

export const boxOf = (deck: Deck, id: string) => deck.cards[id]?.box ?? 0;
export const knownCount = (deck: Deck) => Object.values(deck.cards).filter(isMastered).length;
