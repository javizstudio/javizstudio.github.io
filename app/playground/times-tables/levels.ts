// 30 levels in 5 worlds. Tables come in a friendly order: 1, 10, 2, 5, 11 (to 9), 3, 4, 9, 6, 8, 7, 12, then mixed.
import { TABLE_ORDER, buildQuestion, pick, poolFor, type Question, type Rng } from "./facts";
import { pickNext, type Deck } from "./leitner";

export type LevelKind = "learn" | "race" | "missing" | "divide" | "mixed";

export type Level = {
    id: string;
    world: number;
    title: string;
    kind: LevelKind;
    tables: number[];
    length: number; // questions in the round
    elevenTo9: boolean;
    input: "choices" | "pad";
};

export const WORLDS = [
    { title: "Sunny Meadow", icon: "🌼", blurb: "Easy friends: the 1s, 10s, 2s and 5s." },
    { title: "Berry Forest", icon: "🍓", blurb: "The 11s (up to 9), 3s and 4s." },
    { title: "Rocky Hills", icon: "⛰️", blurb: "The 9s, 6s and 8s." },
    { title: "Starry Peak", icon: "🌟", blurb: "The tricky 7s and the big 12s." },
    { title: "Grand Speedway", icon: "🏁", blurb: "Missing numbers, sharing and mixed races." },
];

const WORLD_OF_TABLE: Record<number, number> = { 1: 0, 10: 0, 2: 0, 5: 0, 11: 1, 3: 1, 4: 1, 9: 2, 6: 2, 8: 2, 7: 3, 12: 3 };

function build(): Level[] {
    const out: Level[] = [];
    for (const t of TABLE_ORDER) {
        const world = WORLD_OF_TABLE[t];
        out.push({ id: `t${t}-learn`, world, title: `Meet the ${t}s`, kind: "learn", tables: [t], length: 6, elevenTo9: true, input: "choices" });
        out.push({ id: `t${t}-race`, world, title: `${t}s race`, kind: "race", tables: [t], length: 10, elevenTo9: true, input: "choices" });
    }
    const early = TABLE_ORDER.slice(0, 6);
    out.push({ id: "mix-missing-a", world: 4, title: "Missing numbers: easy tables", kind: "missing", tables: early, length: 8, elevenTo9: true, input: "choices" });
    out.push({ id: "mix-divide-a", world: 4, title: "Sharing: easy tables", kind: "divide", tables: early, length: 8, elevenTo9: true, input: "choices" });
    out.push({ id: "mix-missing-b", world: 4, title: "Missing numbers: all tables", kind: "missing", tables: TABLE_ORDER, length: 10, elevenTo9: false, input: "pad" });
    out.push({ id: "mix-divide-b", world: 4, title: "Sharing: all tables", kind: "divide", tables: TABLE_ORDER, length: 10, elevenTo9: false, input: "pad" });
    out.push({ id: "mix-race", world: 4, title: "Mixed race", kind: "mixed", tables: TABLE_ORDER, length: 12, elevenTo9: false, input: "choices" });
    out.push({ id: "mix-final", world: 4, title: "Grand finale", kind: "mixed", tables: TABLE_ORDER, length: 15, elevenTo9: false, input: "pad" });
    return out;
}

export const LEVELS: Level[] = build();

/** Ask the next question of a level. Facts the child finds hard come back more often. */
export function nextQuestion(level: Level, deck: Deck, rng: Rng, avoidId?: string): Question {
    const pair = pickNext(poolFor(level.tables, level.elevenTo9), deck, rng, avoidId);
    const flip = rng() < 0.5;
    const kind = level.kind === "missing" ? "missing" : level.kind === "divide" ? "div" : level.kind === "mixed" ? pick(rng, ["mul", "missing", "div"] as const) : "mul";
    return buildQuestion(kind, pair, flip, rng() < 0.5 ? "a" : "b");
}

// ---------- a round ----------
export type Run = { level: Level; done: number; firstTry: number; wrongNow: number };

export const startRun = (level: Level): Run => ({ level, done: 0, firstTry: 0, wrongNow: 0 });
export const solved = (run: Run) => run.done >= run.level.length;

/** A wrong answer changes nothing except the wrong counter. A right answer moves the car forward. */
export function submit(run: Run, q: Question, value: number): { run: Run; correct: boolean } {
    if (!Number.isInteger(value) || value !== q.answer) return { run: { ...run, wrongNow: run.wrongNow + 1 }, correct: false };
    return { run: { ...run, done: run.done + 1, firstTry: run.firstTry + (run.wrongNow === 0 ? 1 : 0), wrongNow: 0 }, correct: true };
}

/** One star for finishing, two for 70% right first time, three for 90%. */
export function starsFor(run: Run): number {
    if (!solved(run)) return 0;
    const ratio = run.firstTry / run.level.length;
    return ratio >= 0.9 ? 3 : ratio >= 0.7 ? 2 : 1;
}
