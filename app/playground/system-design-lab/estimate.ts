// Back-of-the-envelope helpers and the checker for the estimate step in the capstone missions.

export const SECONDS_PER_DAY = 86_400;
export const SECONDS_PER_MONTH_EST = 30 * SECONDS_PER_DAY; // the usual interview shortcut: a month is 30 days

/** Average requests per second for a number of events per month. */
export const qpsFromPerMonth = (perMonth: number) => perMonth / SECONDS_PER_MONTH_EST;
export const qpsFromPerDay = (perDay: number) => perDay / SECONDS_PER_DAY;
/** Gigabytes (1 GB = 10^9 bytes) stored per year when `perMonth` items of `bytes` each are kept forever. */
export const storageGbPerYear = (perMonth: number, bytes: number) => (perMonth * 12 * bytes) / 1e9;
/** Megabits per second for qps requests of `bytes` each. */
export const bandwidthMbps = (qps: number, bytes: number) => (qps * bytes * 8) / 1e6;

/** Is a guess close enough? A relative tolerance (0.2 means within 20%). */
export function withinTolerance(guess: number, truth: number, tol = 0.2): boolean {
    if (!Number.isFinite(guess) || !Number.isFinite(truth)) return false;
    if (truth === 0) return guess === 0;
    return Math.abs(guess - truth) <= Math.abs(truth) * tol + 1e-12;
}

/** Reads a number the way people type it: "3,900", "3.9k", "1.5M", "600 GB" (the unit word is ignored). */
export function parseGuess(text: string): number {
    const m = text.trim().toLowerCase().replace(/,/g, "").match(/^(-?\d*\.?\d+)\s*([kmbt])?/);
    if (!m) return NaN;
    const mult = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[m[2] as "k" | "m" | "b" | "t"] ?? 1;
    return parseFloat(m[1]) * mult;
}

export type EstimateItem = { label: string; unit: string; truth: number; how: string };
export type Estimate = { prompt: string; items: EstimateItem[]; tol: number };
export type Clarify = { q: string; options: string[]; best: number; why: string };

export function estimateScore(e: Estimate, guesses: string[]): { right: boolean[]; count: number } {
    const right = e.items.map((it, i) => withinTolerance(parseGuess(guesses[i] ?? ""), it.truth, e.tol));
    return { right, count: right.filter(Boolean).length };
}

export type InterviewInput = { clarified: (number | null)[]; clarify: Clarify[]; estimate: Estimate; guesses: string[]; goalsMet: number; goalsTotal: number; costOk: boolean };
/** Interview score out of 100: 20 for the questions, 20 for the estimate, 50 for the design, 10 for a sensible bill. */
export function interviewScore(i: InterviewInput): { total: number; parts: { questions: number; estimate: number; design: number; cost: number }; grade: string } {
    const qRight = i.clarify.filter((c, k) => i.clarified[k] === c.best).length;
    const questions = i.clarify.length ? (20 * qRight) / i.clarify.length : 20;
    const est = estimateScore(i.estimate, i.guesses);
    const estimate = i.estimate.items.length ? (20 * est.count) / i.estimate.items.length : 20;
    const design = i.goalsTotal ? (50 * i.goalsMet) / i.goalsTotal : 0;
    const cost = i.goalsMet === i.goalsTotal && i.costOk ? 10 : 0;
    const total = Math.round(questions + estimate + design + cost);
    const grade = total >= 90 ? "Strong hire" : total >= 75 ? "Hire" : total >= 55 ? "Borderline" : "Keep practising";
    return { total, parts: { questions, estimate, design, cost }, grade };
}
