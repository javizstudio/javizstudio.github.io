// Checks a player's answer against a level's goal. Pure functions: the page only shows what these return.
import { cpm } from "./cpm";
import { LEVELS, parseSchedule, type Level } from "./levels";
import { SOL } from "./solutions";
import { meets, maximises, objectiveValue, runWeek, validate, type Quad, type Schedule } from "./schedule";

export type MatrixAnswer = Record<string, Quad | undefined>;
export type CpmAnswer = { critical: string[]; length: number | null };
export type Answer = { schedule?: Schedule; matrix?: MatrixAnswer; cpm?: CpmAnswer };

export type Verdict = {
    ok: boolean;
    reasons: string[]; // why the goal is not met (empty when ok)
    stars: 0 | 1 | 2 | 3;
    value?: number; // the objective value of a schedule
    best?: number;
};

export const label = (l: Level) => (i: number) => l.labels[i] ?? `slot ${i}`;

/** The best possible objective value for a level (known from the optimiser or, for two levels, set by hand). */
export function bestValue(l: Level): number | undefined {
    if (l.kind !== "schedule") return undefined;
    return SOL[l.id]?.best ?? l.great;
}

/** The stored answer for a level, used by the tests and by the "show me" button. */
export function solutionFor(l: Level): Answer {
    if (l.kind === "matrix") return { matrix: Object.fromEntries(l.jobs.map((j) => [j.id, j.quad])) };
    if (l.kind === "cpm") {
        const r = cpm(l.jobs.map((j) => ({ id: j.id, dur: j.dur, deps: j.deps })));
        return r.ok ? { cpm: { critical: r.critical, length: r.length } } : {};
    }
    return { schedule: parseSchedule(SOL[l.id].solution) };
}

export const QUAD_NAME: Record<Quad, string> = { do: "Do now", plan: "Plan it", hand: "Hand it off", drop: "Drop it" };

export function check(l: Level, a: Answer): Verdict {
    const reasons: string[] = [];
    if (l.kind === "matrix") {
        const m = a.matrix ?? {};
        for (const j of l.jobs) {
            const got = m[j.id];
            if (!got) reasons.push(`"${j.name}" is not sorted yet.`);
            else if (got !== j.quad) reasons.push(`"${j.name}" does not belong in "${QUAD_NAME[got]}". ${j.why ?? ""}`.trim());
        }
        const ok = reasons.length === 0;
        return { ok, reasons, stars: ok ? 3 : 0 };
    }
    if (l.kind === "cpm") {
        const r = cpm(l.jobs.map((j) => ({ id: j.id, dur: j.dur, deps: j.deps })));
        if (!r.ok) return { ok: false, reasons: ["This network has a loop."], stars: 0 };
        const mine = new Set(a.cpm?.critical ?? []);
        for (const id of r.critical) if (!mine.has(id)) reasons.push(`"${name(l, id)}" is on the critical path. It has no slack.`);
        for (const id of mine) if (!r.critical.includes(id)) reasons.push(`"${name(l, id)}" is not critical. It has ${r.slack[id]} hour${r.slack[id] === 1 ? "" : "s"} of slack.`);
        if (a.cpm?.length !== r.length) reasons.push(a.cpm?.length == null ? "Type the project length in hours." : `The project takes ${r.length} hours, not ${a.cpm.length}.`);
        const ok = reasons.length === 0;
        return { ok, reasons, stars: ok ? 3 : 0 };
    }
    const s = a.schedule ?? {};
    const rep = validate(l, s, label(l));
    for (const i of rep.issues) if (i.blocking) reasons.push(i.msg);
    const must = l.must === "all" ? l.jobs.map((j) => j.id) : l.must;
    for (const id of must) if (!s[id]) reasons.push(`"${name(l, id)}" is not on the board yet.`);
    const value = objectiveValue(l, s, l.objective, rep);
    const best = bestValue(l);
    if (!meets(l.objective, value, l.target) && must.every((id) => s[id])) reasons.push(why(l, value, rep.lateJobs));
    if (l.objective === "robust" && rep.valid) {
        const run = runWeek(l, s);
        for (const id of run.late) reasons.push(`When the week runs, "${name(l, id)}" ends up late. ${run.overran.length ? "Some jobs took longer than planned." : ""}`.trim());
    }
    const ok = reasons.length === 0;
    let stars: 0 | 1 | 2 | 3 = 0;
    if (ok) {
        stars = 1;
        if (best !== undefined && value === best) stars = 3;
        else if (best !== undefined && (maximises(l.objective) ? value >= best * 0.9 : value <= best * 1.15)) stars = 2;
    }
    return { ok, reasons: dedupe(reasons), stars, value, best };
}

const dedupe = (a: string[]) => [...new Set(a)];
const name = (l: Level, id: string) => l.jobs.find((j) => j.id === id)?.name ?? id;

function why(l: Level, value: number, late: string[]): string {
    const lateNote = late.length ? ` Late: ${late.map((id) => name(l, id)).join(", ")}.` : "";
    switch (l.objective) {
        case "score":
            return `You have ${value} points. You need at least ${l.target}.${lateNote}`;
        case "makespan":
            return `The plan ends after ${value} hours. It must end within ${l.target}.`;
        case "maxLateness":
            return `The worst job is ${value} hour${value === 1 ? "" : "s"} late. It must be at most ${l.target}.${lateNote}`;
        case "totalCompletion":
            return `The finishing times add up to ${value}. They must add up to at most ${l.target}.`;
        case "weighted":
            return `The weighted total is ${value}. It must be at most ${l.target}.`;
        case "robust":
            return value >= 100 ? `After the week runs, ${Math.floor(value / 100)} job${value >= 200 ? "s are" : " is"} late.` : `The week ends at hour ${value}, later than ${l.target}.`;
    }
}

export const levelIndex = (id: string) => LEVELS.findIndex((l) => l.id === id);
