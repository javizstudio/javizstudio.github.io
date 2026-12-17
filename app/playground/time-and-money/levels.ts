// The levels of Time and Money, grouped in two worlds, and the function that builds one round of questions.
import { rng, type Rng } from "./clock";
import { moneyGens } from "./gen-money";
import { timeGens } from "./gen-time";
import { currencyById, type CurrencyId } from "./money";
import type { Question } from "./model";

export type Level = {
    id: string;
    world: "time" | "money";
    title: string;
    blurb: string;
    sticker: string;
    /** Questions in one round */
    length: number;
};

const L = (world: Level["world"], id: string, title: string, blurb: string, sticker: string, length = 8): Level => ({ id, world, title, blurb, sticker, length });

export const WORLDS = [
    {
        id: "time" as const,
        title: "Clock Tower",
        icon: "⏰",
        color: "#38bdf8",
        blurb: "Read clocks, set clocks, and plan your day.",
        levels: [
            L("time", "oclock", "O'clock", "Read and set whole hours.", "🕐"),
            L("time", "half", "Half past", "The long hand points to 6.", "🕧"),
            L("time", "quarter", "Quarter past and to", "Quarter past is 15. Quarter to is 45.", "🕒"),
            L("time", "five", "Five-minute steps", "Count in fives round the clock.", "🕔"),
            L("time", "any", "Any minute", "Read and set every minute.", "⏱️"),
            L("time", "ampm", "Morning and afternoon", "am and pm.", "🌅"),
            L("time", "h24", "The 24-hour clock", "14:00 is 2 pm.", "🚂"),
            L("time", "elapsed1", "How long? (easy)", "Add whole and half hours.", "🎬"),
            L("time", "elapsed2", "How long? (harder)", "Time lines with any minutes.", "⌛"),
            L("time", "week", "Days and months", "Weeks and years.", "📅"),
            L("time", "monthdays", "Days in a month", "Thirty days has September… and leap years.", "🗓️"),
            L("time", "calendar", "Using a calendar", "Find dates and weekdays.", "📆"),
            L("time", "plan1", "Plan a day", "Put the jobs in order.", "📝", 5),
            L("time", "plan2", "Plan a day with times", "Read the times to put jobs in order.", "🧭", 5),
        ],
    },
    {
        id: "money" as const,
        title: "Money Market",
        icon: "💰",
        color: "#f59e0b",
        blurb: "Count, spend, save and give change.",
        levels: [
            L("money", "recognise", "Know your money", "Coins and notes.", "🪙"),
            L("money", "count", "Count the pile", "How much is it all?", "🧮"),
            L("money", "make", "Make an amount", "Fill your purse.", "👛"),
            L("money", "fewest", "Fewest coins", "Use as few pieces as you can.", "🏅"),
            L("money", "pay", "At the shop", "Pay the right price.", "🛒"),
            L("money", "change", "Change", "What do you get back?", "🔁"),
            L("money", "checkchange", "Check the change", "Did the shopkeeper get it right?", "🕵️"),
            L("money", "prices", "Compare prices", "Which costs more?", "🏷️"),
            L("money", "picnic", "Picnic budget", "Spend 10 and no more.", "🧺", 5),
            L("money", "saving", "Saving up", "How many weeks until you can buy it?", "🐷"),
        ],
    },
];

export const LEVELS: Level[] = WORLDS.flatMap((w) => w.levels);
export const levelById = (id: string) => LEVELS.find((l) => l.id === id)!;

/** Questions get harder as the round goes on. */
export const difficulty = (i: number, length: number): 1 | 2 | 3 => (i < length * 0.4 ? 1 : i < length * 0.75 ? 2 : 3);

export function makeRound(level: Level, seed: number, currency: CurrencyId): Question[] {
    const r: Rng = rng(seed);
    const cur = currencyById(currency);
    const out: Question[] = [];
    for (let i = 0; i < level.length; i++) {
        const d = difficulty(i, level.length);
        let draft = level.world === "time" ? timeGens[level.id](r, i, d) : moneyGens[level.id](r, i, d, cur);
        // avoid asking the very same question twice in one round
        for (let tries = 0; tries < 8 && out.some((q) => q.prompt === draft.prompt && JSON.stringify(q.scene) === JSON.stringify(draft.scene)); tries++) {
            draft = level.world === "time" ? timeGens[level.id](r, i, d) : moneyGens[level.id](r, i, d, cur);
        }
        out.push({ ...draft, id: `${level.id}-${i}`, level: level.id, currency });
    }
    return out;
}

/** Stars for a round: all right the first time is 3, one slip is 2, at least 60% is 1. */
export const starsFor = (right: number, length: number) => (right >= length ? 3 : right >= length - 1 ? 2 : right >= Math.ceil(length * 0.6) ? 1 : 0);
