// The shop: six worlds, five levels each, and how a round of customers is made (no React here).
import { DIFFICULTIES, GENERATORS, POOL_MAX, rng, type Question } from "./generators";

export type Level = {
    id: string;
    title: string;
    /** [generator, difficulty 1 to 3] pairs a round draws from */
    gens: [string, number][];
    practice?: boolean;
};

export type World = { id: string; icon: string; title: string; blurb: string; color: string; levels: Level[] };

export const ROUND_LENGTH = 6;

export const WORLDS: World[] = [
    {
        id: "what", icon: "🍕", title: "What is a fraction?", blurb: "Equal slices, halves, thirds, quarters, top and bottom numbers.", color: "oklch(0.85 0.1 55)",
        levels: [
            { id: "what-1", title: "Fair slices", gens: [["fairCut", 1]] },
            { id: "what-2", title: "Halves and quarters", gens: [["cutIt", 1], ["whichShows", 1]] },
            { id: "what-3", title: "Thirds", gens: [["cutIt", 1], ["nameShaded", 1], ["whichShows", 1]] },
            { id: "what-4", title: "Top and bottom", gens: [["numDen", 1], ["nameShaded", 1]] },
            { id: "what-5", title: "More slices", gens: [["fairCut", 2], ["cutIt", 2], ["numDen", 2], ["nameShaded", 2]] },
        ],
    },
    {
        id: "make", icon: "🍫", title: "Make and name", blurb: "Serve a fraction, name the coloured part, take a fraction of a set.", color: "oklch(0.85 0.09 30)",
        levels: [
            { id: "make-1", title: "Serve it", gens: [["serve", 1]] },
            { id: "make-2", title: "Serve more", gens: [["serve", 2], ["nameShaded", 2]] },
            { id: "make-3", title: "Name it", gens: [["nameShaded", 2], ["nameShaded", 3], ["serve", 3]] },
            { id: "make-4", title: "Sweets", gens: [["setOf", 1], ["setName", 1]] },
            { id: "make-5", title: "More sweets", gens: [["setOf", 2], ["setName", 2], ["setOf", 3]] },
        ],
    },
    {
        id: "compare", icon: "⚖", title: "Compare", blurb: "Which is bigger? Same bottoms, same tops, the number line, and 1/2.", color: "oklch(0.85 0.09 200)",
        levels: [
            { id: "compare-1", title: "Same bottoms", gens: [["cmpSameDen", 1], ["cmpHalf", 1]] },
            { id: "compare-2", title: "Same tops", gens: [["cmpSameNum", 1], ["cmpUnit", 1]] },
            { id: "compare-3", title: "Bigger slices?", gens: [["cmpUnit", 2], ["cmpSameNum", 2], ["cmpSameDen", 2]] },
            { id: "compare-4", title: "Number line", gens: [["lineTap", 1], ["lineName", 1], ["lineTap", 2]] },
            { id: "compare-5", title: "Compare with 1/2", gens: [["cmpHalf", 2], ["cmpAny", 3], ["lineName", 2], ["smallest", 3]] },
        ],
    },
    {
        id: "equal", icon: "🟰", title: "Equal fractions", blurb: "Cut each slice in two, find missing numbers, simplify, match.", color: "oklch(0.85 0.1 150)",
        levels: [
            { id: "equal-1", title: "Cut in two", gens: [["cutMore", 2]] },
            { id: "equal-2", title: "Missing number", gens: [["cutMore", 3], ["missing", 2]] },
            { id: "equal-3", title: "More missing numbers", gens: [["missing", 2], ["missing", 3]] },
            { id: "equal-4", title: "Simplify", gens: [["simplify", 2], ["simplify", 3]] },
            { id: "equal-5", title: "Match them", gens: [["matchEq", 2], ["matchEq", 3], ["simplify", 3], ["missing", 3]] },
        ],
    },
    {
        id: "add", icon: "➕", title: "Add and subtract", blurb: "Same bottoms, mixed numbers, then different bottoms.", color: "oklch(0.85 0.1 280)",
        levels: [
            { id: "add-1", title: "Add slices", gens: [["addSame", 1]] },
            { id: "add-2", title: "Take away", gens: [["subSame", 1], ["addSame", 2]] },
            { id: "add-3", title: "Whole pizzas", gens: [["serveMixed", 1], ["improper", 1]] },
            { id: "add-4", title: "Mixed numbers", gens: [["improper", 2], ["serveMixed", 2], ["subSame", 2]] },
            { id: "add-5", title: "Different bottoms", gens: [["commonDen", 2], ["addDiff", 2], ["subDiff", 3], ["addDiff", 3]] },
        ],
    },
    {
        id: "life", icon: "🕒", title: "Fractions in life", blurb: "Share fairly, recipes, time and money.", color: "oklch(0.85 0.1 90)",
        levels: [
            { id: "life-1", title: "Fair shares", gens: [["share", 1], ["share", 2]] },
            { id: "life-2", title: "Time", gens: [["time", 1], ["time", 2]] },
            { id: "life-3", title: "Recipes", gens: [["recipe", 1], ["recipe", 2]] },
            { id: "life-4", title: "Money", gens: [["money", 1], ["money", 2]] },
            { id: "life-5", title: "Mixed order", gens: [["share", 2], ["time", 3], ["recipe", 3], ["money", 3]] },
        ],
    },
];

export const LEVELS: Level[] = WORLDS.flatMap((w) => w.levels);

/** Endless practice for a world: every kind of order the world uses. */
export function practiceLevel(world: World): Level {
    const seen = new Set<string>();
    const gens: [string, number][] = [];
    for (const l of world.levels) for (const g of l.gens) {
        const key = g.join(":");
        if (!seen.has(key)) {
            seen.add(key);
            gens.push(g);
        }
    }
    return { id: `practice-${world.id}`, title: `${world.title}: practice`, gens, practice: true };
}

/** The biggest bottom number a level may use. */
export const levelMaxDen = (level: Level): number => Math.max(...level.gens.map(([, d]) => POOL_MAX[d]));

/** The same seed always gives the same round. Every kind of order in the level shows up. */
export function makeRound(level: Level, seed: number, length = ROUND_LENGTH): Question[] {
    const r = rng(seed);
    const out: Question[] = [];
    let queue: [string, number][] = [];
    for (let i = 0; i < length; i++) {
        if (queue.length === 0) {
            queue = [...level.gens];
            for (let j = queue.length - 1; j > 0; j--) {
                const k = Math.floor(r() * (j + 1));
                [queue[j], queue[k]] = [queue[k], queue[j]];
            }
        }
        const [gen, d] = queue.shift()!;
        if (!DIFFICULTIES[gen]?.includes(d)) throw new Error(`${gen} has no difficulty ${d}`);
        let q = GENERATORS[gen](r, d);
        const key = (x: Question) => x.prompt + JSON.stringify([x.visual ?? null, x.answer]);
        for (let tries = 0; tries < 6 && out.some((o) => key(o) === key(q)); tries++) q = GENERATORS[gen](r, d);
        out.push(q);
    }
    return out;
}
