// Pattern Planet: worlds, levels, and how a round of questions is made (no React here).
import { GENERATORS, rng, type PQuestion } from "./generators";

export type Level = { id: string; title: string; /** [generator, difficulty 1 to 3] pairs a round draws from */ gens: [string, number][]; sticker: string };
export type World = { id: string; icon: string; title: string; blurb: string; color: string; levels: Level[] };

export const ROUND_LENGTH = 8;

export const WORLDS: World[] = [
    {
        id: "repeat", icon: "🎨", title: "Repeating patterns", blurb: "Colours, shapes and pictures that repeat.", color: "oklch(0.86 0.1 25)",
        levels: [
            { id: "colours", title: "Colour patterns", sticker: "🔴", gens: [["repeatColours", 1], ["repeatColours", 2]] },
            { id: "shapes", title: "Shape patterns", sticker: "🔷", gens: [["repeatShapes", 1], ["repeatShapes", 2]] },
            { id: "pictures", title: "Picture patterns", sticker: "🍎", gens: [["repeatPictures", 1], ["repeatPictures", 2], ["rotate", 1]] },
            { id: "harder-repeat", title: "Longer patterns", sticker: "🌈", gens: [["repeatColours", 3], ["repeatShapes", 3], ["repeatPictures", 3], ["rotate", 2], ["rotate", 3]] },
        ],
    },
    {
        id: "numbers", icon: "🔢", title: "Number patterns", blurb: "Count on, count back, find the missing number.", color: "oklch(0.86 0.09 200)",
        levels: [
            { id: "count-up", title: "Count on", sticker: "1️⃣", gens: [["countBy", 1]] },
            { id: "skip", title: "Skip counting", sticker: "🦘", gens: [["countBy", 2], ["missingNumber", 1]] },
            { id: "missing", title: "Missing numbers", sticker: "🕵️", gens: [["missingNumber", 2], ["countBy", 2], ["countBy", 3]] },
            { id: "big-steps", title: "Big steps", sticker: "🚀", gens: [["countBy", 3], ["missingNumber", 3]] },
        ],
    },
    {
        id: "growing", icon: "🌱", title: "Growing patterns", blurb: "Patterns that get bigger: blocks, letters and speeding up.", color: "oklch(0.86 0.1 140)",
        levels: [
            { id: "blocks", title: "Growing blocks", sticker: "🧱", gens: [["blocksGrow", 1], ["blocksGrow", 2]] },
            { id: "letters", title: "Letter patterns", sticker: "🔤", gens: [["letters", 1], ["letters", 2]] },
            { id: "speeding", title: "Speeding up", sticker: "⚡", gens: [["growingGap", 1], ["blocksGrow", 3]] },
            { id: "super-growing", title: "Super patterns", sticker: "🌟", gens: [["growingGap", 2], ["growingGap", 3], ["letters", 3]] },
        ],
    },
    {
        id: "shapes", icon: "🔺", title: "Shapes with more sides", blurb: "Triangle, square, pentagon, hexagon... the sides keep growing.", color: "oklch(0.86 0.1 300)",
        levels: [
            { id: "count-sides", title: "Count the sides", sticker: "✋", gens: [["shapeNames", 1]] },
            { id: "next-shape", title: "Which shape is next?", sticker: "⬡", gens: [["polygonNext", 1]] },
            { id: "shape-names", title: "Shape names", sticker: "📛", gens: [["shapeNames", 2], ["polygonNext", 2]] },
            { id: "shape-detective", title: "Shape detective", sticker: "🔍", gens: [["polygonNext", 3], ["polygonNext", 2], ["shapeNames", 2]] },
        ],
    },
    {
        id: "detective", icon: "🕵️", title: "Pattern detective", blurb: "Spot the odd one out, then mix everything.", color: "oklch(0.86 0.1 80)",
        levels: [
            { id: "odd-pictures", title: "Odd one out", sticker: "🧩", gens: [["oddOneOut", 1]] },
            { id: "odd-numbers", title: "The number that breaks it", sticker: "🔨", gens: [["oddOneOut", 2], ["oddOneOut", 3]] },
            { id: "mix-1", title: "Mix 1", sticker: "🎲", gens: [["repeatColours", 2], ["countBy", 2], ["polygonNext", 1], ["blocksGrow", 2], ["rotate", 1], ["oddOneOut", 1]] },
            { id: "mix-2", title: "Mix 2", sticker: "🏆", gens: [["repeatShapes", 3], ["missingNumber", 3], ["polygonNext", 3], ["growingGap", 2], ["letters", 3], ["oddOneOut", 3], ["shapeNames", 2]] },
        ],
    },
];

export const LEVELS: Level[] = WORLDS.flatMap((w) => w.levels);

/** The questions of one round: the same seed always gives the same round. Questions in a round are all different. */
export function makeRound(level: Level, seed: number, length = ROUND_LENGTH): PQuestion[] {
    const r = rng(seed);
    const out: PQuestion[] = [];
    const seen = new Set<string>();
    for (let tries = 0; out.length < length && tries < 400; tries++) {
        const [name, d] = level.gens[out.length % level.gens.length];
        const q = GENERATORS[name](r, d);
        const key = JSON.stringify([q.sequence, q.choices]);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(q);
    }
    return out;
}
