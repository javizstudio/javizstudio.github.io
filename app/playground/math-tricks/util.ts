// Shared types and small helpers for Math Magic. Pure TypeScript, no React.

export type Rng = () => number;
export type Level = 1 | 2 | 3;
export type World = "multiply" | "addsub" | "divide" | "percent" | "magic";

/** One question. `answer` is always a string. `nums` holds the raw numbers the trick works on. */
export type Q = { prompt: string; answer: string; nums: number[]; choices?: string[] };
/** One line of a worked example. `show` is the working, `hi` is the part of it to light up. */
export type Step = { text: string; show: string; hi?: string };
export type Solved = { steps: Step[]; answer: string };

export type Demo = "1089" | "kaprekar" | "142857" | "binary" | "doomsday" | "birthday" | "monty" | "sunflower";
export type WhyVisual = "area" | "hands" | "binary" | "birthday" | "sunflower";

export type TrickDef = {
    id: string;
    world: World;
    icon: string;
    title: string;
    tagline: string;
    /** The trick in one to three short steps. */
    rule: string[];
    /** Why it works, one short line each. */
    why: string[];
    whyVisual?: WhyVisual;
    learnVisual?: "hands";
    demo?: Demo;
    /** Seconds per question that earns the speed star, at level 1. Higher levels get more time. */
    pace: number;
    gen: (level: Level, r: Rng) => Q;
    /** Runs the trick's method literally, one step at a time. */
    solve: (q: Q) => Solved;
};

/** Small, fast, seeded random numbers (mulberry32). */
export function makeRng(seed: number): Rng {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const int = (r: Rng, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
export const pick = <T,>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
export const digits = (n: number): number[] => String(n).split("").map(Number);
export const step = (text: string, show: string, hi?: string): Step => ({ text, show, hi });
export const mk = (prompt: string, answer: string | number, nums: number[], choices?: string[]): Q => ({ prompt, answer: String(answer), nums, choices });

/** Draw until `ok` accepts. Falls back to the last draw so a generator can never hang. */
export function draw<T>(draw1: () => T, ok: (x: T) => boolean): T {
    let x = draw1();
    for (let i = 0; i < 2000 && !ok(x); i++) x = draw1();
    return x;
}

/** Integer hundredths -> "9.6", "9.45", "12". */
export function fmtHundredths(h: number): string {
    const whole = Math.floor(h / 100);
    const frac = h % 100;
    if (frac === 0) return String(whole);
    return `${whole}.${String(frac).padStart(2, "0").replace(/0$/, "")}`;
}

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
