// The Primary 1 course: worlds and levels, and how a round of questions is made (no React here).
import { GENERATORS, rng, type Question, type Rng } from "./generators";

export type Level = {
    id: string;
    title: string;
    /** [generator, difficulty 1 to 3] pairs a round draws from */
    gens: [string, number][];
    /** The sticker earned for finishing the level */
    sticker: string;
};

export type World = { id: string; icon: string; title: string; blurb: string; color: string; levels: Level[] };

export const ROUND_LENGTH = 10;

export const WORLDS: World[] = [
    {
        id: "count", icon: "🔢", title: "Count to 100", blurb: "Count things, tens and ones, number words.", color: "oklch(0.85 0.1 85)",
        levels: [
            { id: "count-10", title: "Count to 10", sticker: "🐣", gens: [["count", 1]] },
            { id: "count-20", title: "Count to 20", sticker: "🐥", gens: [["count", 2], ["numberWords", 1]] },
            { id: "count-100", title: "Tens and ones", sticker: "🦆", gens: [["count", 3], ["placeValue", 1], ["placeValue", 2], ["numberWords", 2]] },
        ],
    },
    {
        id: "compare", icon: "⚖", title: "More, fewer, order", blurb: "Compare groups and numbers. Put numbers in order.", color: "oklch(0.85 0.09 200)",
        levels: [
            { id: "compare-sets", title: "More or fewer?", sticker: "🐢", gens: [["compareSets", 1], ["compareSets", 2], ["greaterSmaller", 1]] },
            { id: "compare-numbers", title: "Greater and smaller", sticker: "🐬", gens: [["greaterSmaller", 2], ["greaterSmaller", 3], ["oneMoreLess", 1], ["oneMoreLess", 2]] },
            { id: "compare-order", title: "Put in order", sticker: "🐳", gens: [["orderNumbers", 1], ["orderNumbers", 2], ["oneMoreLess", 3]] },
        ],
    },
    {
        id: "patterns", icon: "🚆", title: "Patterns and places", blurb: "Number patterns and 1st, 2nd, 3rd.", color: "oklch(0.85 0.1 150)",
        levels: [
            { id: "ordinal", title: "1st, 2nd, 3rd", sticker: "🚇", gens: [["ordinal", 1], ["ordinal", 2]] },
            { id: "patterns", title: "Number patterns", sticker: "🚄", gens: [["numberPattern", 1], ["numberPattern", 2], ["numberPattern", 3]] },
        ],
    },
    {
        id: "add20", icon: "➕", title: "Add and take away to 20", blurb: "Number bonds, adding, taking away, little stories.", color: "oklch(0.86 0.1 30)",
        levels: [
            { id: "add-pictures", title: "Add and take away", sticker: "🍎", gens: [["addPictures", 1], ["subtractPictures", 1], ["numberBond", 1]] },
            { id: "bonds", title: "Number bonds", sticker: "🍊", gens: [["numberBond", 2], ["factFamily", 1], ["factFamily", 2], ["addPictures", 2], ["subtractPictures", 2]] },
            { id: "story-20", title: "Number stories", sticker: "🍌", gens: [["wordProblem", 1], ["addThree", 1], ["addThree", 2]] },
        ],
    },
    {
        id: "add100", icon: "💯", title: "Add and take away to 100", blurb: "Bigger numbers, in your head and on paper.", color: "oklch(0.84 0.1 300)",
        levels: [
            { id: "mental", title: "In your head", sticker: "🧠", gens: [["mental", 1], ["mental", 2]] },
            { id: "algorithm", title: "On paper", sticker: "📝", gens: [["algorithm", 1], ["algorithm", 2], ["algorithm", 3]] },
            { id: "story-100", title: "Bigger stories", sticker: "📚", gens: [["wordProblem", 2], ["wordProblem", 3], ["mental", 2]] },
        ],
    },
    {
        id: "times", icon: "✖", title: "Groups and sharing", blurb: "Equal groups, times, and sharing.", color: "oklch(0.85 0.09 340)",
        levels: [
            { id: "groups", title: "Equal groups", sticker: "🍪", gens: [["equalGroups", 1], ["equalGroups", 2]] },
            { id: "times-share", title: "Times and sharing", sticker: "🥧", gens: [["multiply", 1], ["multiply", 2], ["divide", 1], ["divide", 2]] },
        ],
    },
    {
        id: "time", icon: "⏰", title: "Telling time", blurb: "Read the clock. Morning and afternoon.", color: "oklch(0.86 0.1 60)",
        levels: [
            { id: "time-hours", title: "O'clock and half past", sticker: "⏰", gens: [["clockRead", 1], ["clockPick", 1]] },
            { id: "time-5", title: "To 5 minutes", sticker: "🕒", gens: [["clockRead", 2], ["clockPick", 2], ["clockRead", 3]] },
            { id: "time-day", title: "am and pm", sticker: "🌞", gens: [["amPm", 1], ["duration", 1], ["duration", 2]] },
        ],
    },
    {
        id: "length", icon: "📏", title: "Length", blurb: "Longer, shorter, and measuring in cm.", color: "oklch(0.85 0.09 120)",
        levels: [
            { id: "length-compare", title: "Longer or shorter?", sticker: "🎀", gens: [["compareLength", 1], ["compareLength", 2]] },
            { id: "length-cm", title: "Measure in cm", sticker: "✏", gens: [["measureRuler", 1], ["measureRuler", 2], ["lengthDiff", 1], ["lengthDiff", 2]] },
        ],
    },
    {
        id: "money", icon: "💰", title: "Money", blurb: "Coins and notes, in cents and dollars.", color: "oklch(0.86 0.1 95)",
        levels: [
            { id: "cents", title: "Cents", sticker: "🪙", gens: [["countCoins", 1], ["countCoins", 2], ["moneyFacts", 1]] },
            { id: "cents-100", title: "More cents", sticker: "💵", gens: [["countCoins", 3], ["moneyCompare", 1]] },
            { id: "dollars", title: "Dollars", sticker: "🏦", gens: [["countDollars", 1], ["countDollars", 2], ["countDollars", 3], ["moneyCompare", 2], ["moneyFacts", 2]] },
        ],
    },
    {
        id: "shapes", icon: "🔷", title: "Shapes and graphs", blurb: "Name shapes, find them in pictures, read graphs.", color: "oklch(0.84 0.1 250)",
        levels: [
            { id: "shapes-name", title: "Name the shape", sticker: "🔵", gens: [["shapeName", 1], ["shapeName", 2], ["shapeClue", 1]] },
            { id: "shapes-find", title: "Shapes in pictures", sticker: "🏠", gens: [["shapeClue", 2], ["figureCount", 1], ["figureCount", 2]] },
            { id: "graphs", title: "Picture graphs", sticker: "📊", gens: [["pictureGraph", 1], ["pictureGraph", 2], ["pictureGraph", 3]] },
        ],
    },
];

export const LEVELS: Level[] = WORLDS.flatMap((w) => w.levels);

export const MIXED: Level = { id: "mixed", title: "Mixed review", sticker: "🌟", gens: [] };

const key = (q: Question) => JSON.stringify([q.prompt, q.visual]);

/**
 * The questions for one round. They cycle through the level's generators, and no question is repeated
 * (when the generator can make enough different ones). Mixed review draws each question from a random level.
 */
export function makeRound(level: Level, seed: number, length = ROUND_LENGTH): Question[] {
    const r: Rng = rng(seed);
    const pairs: [string, number][] =
        level.id === "mixed"
            ? Array.from({ length }, () => {
                  const l = LEVELS[Math.floor(r() * LEVELS.length)];
                  return l.gens[Math.floor(r() * l.gens.length)];
              })
            : Array.from({ length }, (_, i) => level.gens[i % level.gens.length]);
    const seen = new Set<string>();
    return pairs.map(([g, d]) => {
        const gen = GENERATORS[g];
        let q = gen(r, d);
        for (let tries = 0; tries < 30 && seen.has(key(q)); tries++) q = gen(r, d);
        seen.add(key(q));
        return q;
    });
}
