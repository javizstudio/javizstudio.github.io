// A small branch-and-bound that finds the best possible plan for tiny levels, so every level knows its top score.
// It tries job orders. Each job goes into the earliest place it fits (any worker, gaps allowed), which is enough
// for the objectives used here. The test compares it with a plain brute force over every start and lane.
import { earliestSlot, jobById, maximises, minDur, objectiveValue, validate, type Objective, type Problem, type Schedule } from "./schedule";

export type Best = { value: number; schedule: Schedule; nodes: number };

export function optimize(p: Problem, objective: Objective, must: string[] = [], limit = 3_000_000): Best | null {
    if (objective === "robust") return null;
    const max = maximises(objective);
    const needAll = !max;
    const mustSet = new Set(needAll ? p.jobs.map((j) => j.id) : must);
    let best: Best | null = null;
    let nodes = 0;
    const better = (a: number, b: number) => (max ? a > b : a < b);
    const s: Schedule = {};

    const visit = (left: string[]) => {
        if (++nodes > limit) throw new Error("optimizer node limit reached");
        const r = validate(p, s);
        const value = objectiveValue(p, s, objective, r);
        if (!left.length || max) {
            const complete = [...mustSet].every((id) => s[id]);
            if (complete && Number.isFinite(value) && (!best || better(value, best.value))) best = { value, schedule: structuredClone(s), nodes };
        }
        if (!left.length) return;
        // bounds: minimising objectives only grow as jobs are added; maximising is capped by the value still on the table
        if (best) {
            if (max) {
                const room = left.reduce((a, id) => a + jobById(p, id)!.value, 0);
                if (r.score + room <= best.value) return;
            } else if (partialBound(r, objective) >= best.value) return;
        }
        for (const id of left) {
            const j = jobById(p, id)!;
            if (!(j.deps ?? []).every((d) => s[d])) continue;
            const e = earliestSlot(p, s, id, minDur(j));
            if (!e) continue;
            s[id] = e;
            visit(left.filter((x) => x !== id));
            delete s[id];
        }
    };
    visit(p.jobs.map((j) => j.id));
    return best;
}

/** A lower bound for the minimising objectives from the jobs placed so far. */
function partialBound(r: ReturnType<typeof validate>, o: Objective): number {
    switch (o) {
        case "makespan":
            return r.makespan;
        case "totalCompletion":
            return r.totalCompletion;
        case "weighted":
            return r.weightedCompletion;
        case "maxLateness":
            return r.maxLateness ?? -Infinity;
        default:
            return -Infinity;
    }
}
