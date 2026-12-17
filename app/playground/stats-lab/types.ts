// Stats Lab: the shapes of a level, a task (one seeded exercise) and the charts (no React here).
import { mixSeed, rng, shuffle, type Rng } from "./rng";

export type Chart =
    | { kind: "none" }
    | { kind: "dots"; values: number[]; unit?: string; marks?: { at: number; label: string }[]; box?: boolean; fences?: boolean }
    | { kind: "hist"; values: number[]; unit?: string; normal?: { mu: number; sigma: number }; mark?: number; markBoth?: boolean; bins?: number; xLabel?: string; fromX?: number }
    | { kind: "bars"; labels: string[]; values: number[]; pct?: boolean }
    | { kind: "groupbars"; groups: string[]; series: { name: string; values: number[]; notes: string[] }[] }
    | { kind: "normal"; mu: number; sigma: number; mark: number; shade: "below" | "above" | "both" | "none"; unit?: string }
    | { kind: "pmf"; ks: number[]; ps: number[]; highlight: number[] }
    | { kind: "scatter"; xs: number[]; ys: number[]; group?: number[]; groupNames?: string[]; fit?: { a: number; b: number }; residuals?: boolean; xLabel: string; yLabel: string; extendTo?: number }
    | { kind: "coverage"; intervals: { lo: number; hi: number; mean: number; miss: boolean }[]; truth: number }
    | { kind: "margin"; margin: number; target: number; n: number }
    | { kind: "power"; d: number; n: number; alpha: number }
    | { kind: "pvals"; ps: number[]; alpha: number }
    | { kind: "ab"; a: { n: number; x: number }; b: { n: number; x: number } }
    | { kind: "peek"; paths: number[][]; hits: boolean[]; crit: number }
    | { kind: "powercurve"; p1: number; p2: number; nMax: number };

export type Trap = { value: number; tol: number; message: string };

export type Input =
    | { kind: "number"; answer: number; tolAbs: number; tolRel?: number; unit?: string; traps?: Trap[] }
    | { kind: "choice"; options: string[]; correct: number }
    | { kind: "pick"; count: number; correct: number[] }
    /** A slider. Any value from lo to hi (inclusive) is a right answer. */
    | { kind: "slider"; min: number; max: number; step: number; start: number; lo: number; hi: number; label: string; unit?: string; tooLow: string; tooHigh: string };

export type Response = number | number[] | null;

export type Task = {
    prompt: string;
    /** Numbers and facts shown next to the chart */
    facts: string[];
    chart: Chart;
    /** For sliders: the chart for a given slider value */
    chartAt?: (v: number) => Chart;
    input: Input;
    /** Shown after the level is solved */
    explain: string;
};

export type Quiz = { q: string; options: [string, string, string]; answer: 0 | 1 | 2 };

export type Level = {
    id: string;
    world: number;
    title: string;
    story: string;
    hint: string;
    learned: string;
    quiz: Quiz;
    make: (seed: number) => Task;
};
export type World = { title: string; icon: string; blurb: string };

/** The starting response: nothing typed, nothing picked, slider at its start */
export function startResponse(t: Task): Response {
    if (t.input.kind === "slider") return t.input.start;
    if (t.input.kind === "pick") return [];
    return null;
}

export type Verdict = { ok: boolean; message: string };
/** The goal check for every kind of level */
export function check(t: Task, resp: Response): Verdict {
    const inp = t.input;
    if (inp.kind === "number") {
        if (typeof resp !== "number" || !Number.isFinite(resp)) return { ok: false, message: "Type a number first." };
        const tol = Math.max(inp.tolAbs, (inp.tolRel ?? 0) * Math.abs(inp.answer));
        if (Math.abs(resp - inp.answer) <= tol) return { ok: true, message: "Right!" };
        const trap = inp.traps?.find((x) => Math.abs(resp - x.value) <= x.tol);
        return { ok: false, message: trap ? trap.message : "Not quite. Check the steps and try again." };
    }
    if (inp.kind === "choice") {
        if (typeof resp !== "number") return { ok: false, message: "Pick an answer first." };
        return resp === inp.correct ? { ok: true, message: "Right!" } : { ok: false, message: "Not quite. Think about it again." };
    }
    if (inp.kind === "pick") {
        if (!Array.isArray(resp) || resp.length === 0) return { ok: false, message: "Tap the points you want to pick." };
        const a = [...new Set(resp)].sort((x, y) => x - y);
        const b = inp.correct.slice().sort((x, y) => x - y);
        if (a.length === b.length && a.every((v, i) => v === b[i])) return { ok: true, message: "Right!" };
        if (a.some((v) => !b.includes(v))) return { ok: false, message: "One of the points you picked is inside the fences. Look at the box plot again." };
        return { ok: false, message: "You missed at least one outlier. Look beyond the fences." };
    }
    if (typeof resp !== "number") return { ok: false, message: "Move the slider." };
    if (resp < inp.lo) return { ok: false, message: inp.tooLow };
    if (resp > inp.hi) return { ok: false, message: inp.tooHigh };
    return { ok: true, message: "Right!" };
}

// ---------- helpers for writing levels ----------
function strHash(s: string): number {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) + s.charCodeAt(i)) | 0;
    return h >>> 0;
}
/** The random stream for one level and one dataset seed */
export const rngFor = (id: string, seed: number): Rng => rng(mixSeed(strHash(id), seed));
export const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
/** A number for display: at most d decimals, no trailing zeros */
export const show = (x: number, d = 2) => String(round(x, d));
export const pct = (x: number, d = 1) => `${show(x * 100, d)}%`;

/** Shuffle choice options and keep track of the right one */
export function choiceInput(r: Rng, options: string[], correctIndex: number): Input {
    const order = shuffle(r, options.map((_, i) => i));
    return { kind: "choice", options: order.map((i) => options[i]), correct: order.indexOf(correctIndex) };
}
