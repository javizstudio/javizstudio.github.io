// Farm Planner: the schedule model. Time is a row of whole slots (usually hours). A schedule says, for each job card,
// which slot it starts in and which worker lane does it. Everything here is plain TypeScript with no React.
//
// Checked against (ideas and wording of the lessons):
//  - Critical path method: https://en.wikipedia.org/wiki/Critical_path_method
//  - Eisenhower matrix: https://en.wikipedia.org/wiki/Time_management (Eisenhower method section)
//  - Parkinson's law: https://en.wikipedia.org/wiki/Parkinson%27s_law
//  - EDD, SPT, WSPT and Hodgson-Moore: https://en.wikipedia.org/wiki/Single-machine_scheduling
//  - Pareto principle as a rule of thumb: https://en.wikipedia.org/wiki/Pareto_principle

export type Quad = "do" | "plan" | "hand" | "drop";

export type Job = {
    id: string;
    name: string;
    icon: string;
    dur: number; // slots
    kind: string; // where the work happens: field, barn, market ... (switching kinds can cost time)
    value: number; // points earned when it is done well
    deadline?: number; // finish must be <= deadline, else it is late
    decay?: number; // points lost for each slot of lateness (value = spoils at once)
    release?: number; // cannot start before this slot
    window?: [number, number]; // must sit inside [a, b)
    deps?: string[]; // jobs that must finish first
    needs?: string[]; // shared things (tractor, cart): one job at a time
    outdoor?: boolean; // cannot overlap rain
    flex?: [number, number]; // the card can be resized between these lengths
    need?: number; // the true work (used when the week runs); defaults to dur
    risk?: number; // at run time the work can take up to this many slots longer
    weight?: number; // importance for weighted objectives
    quad?: Quad; // the honest answer for the Eisenhower matrix
    why?: string; // one line that explains the quadrant
};

export type Entry = { start: number; lane: number; dur?: number };
export type Schedule = Record<string, Entry>;

export type Problem = {
    slots: number;
    lanes: number;
    jobs: Job[];
    rain: boolean[];
    switchCost: number;
    resources: string[];
    seed: number; // for run-time surprises
};

export type IssueKind = "bounds" | "clash" | "resource" | "dependency" | "window" | "rain" | "switch" | "size";
export type Issue = { kind: IssueKind | "late"; job: string; other?: string; msg: string; blocking: boolean };

export type Report = {
    issues: Issue[];
    valid: boolean;
    placed: string[];
    unplaced: string[];
    start: Record<string, number>;
    finish: Record<string, number>;
    lateness: Record<string, number>; // finish - deadline, only for jobs with a deadline
    lateJobs: string[];
    maxLateness: number | null;
    totalTardiness: number;
    score: number;
    makespan: number;
    totalCompletion: number;
    weightedCompletion: number;
    busy: number;
    idle: number;
    utilisation: number;
    clashing: string[]; // jobs involved in a clash (lane or shared resource)
};

export const jobById = (p: Problem, id: string) => p.jobs.find((j) => j.id === id);
export const effDur = (j: Job, e: Entry) => e.dur ?? j.dur;
export const minDur = (j: Job) => (j.flex ? j.flex[0] : j.dur);

const defaultLabel = (i: number) => `slot ${i}`;

/** Why can't this job go here? Returns a message or null. Looks only at the jobs already in `s` (not at `id` itself). */
export function whyNot(p: Problem, s: Schedule, id: string, e: Entry, label: (i: number) => string = defaultLabel): { kind: IssueKind; msg: string; other?: string } | null {
    const j = jobById(p, id);
    if (!j) return { kind: "bounds", msg: `Unknown job ${id}.` };
    const d = effDur(j, e);
    if (!Number.isInteger(e.start) || !Number.isInteger(e.lane) || !Number.isInteger(d)) return { kind: "bounds", msg: `${j.name} has a start or lane that is not a whole number.` };
    if (e.lane < 0 || e.lane >= p.lanes) return { kind: "bounds", msg: `${j.name} is on a worker that does not exist.` };
    if (e.start < 0 || e.start + d > p.slots) return { kind: "bounds", msg: `${j.name} does not fit on the board.` };
    if (j.flex ? d < j.flex[0] || d > j.flex[1] : d !== j.dur) return { kind: "size", msg: `${j.name} needs between ${minDur(j)} and ${j.flex ? j.flex[1] : j.dur} hours, not ${d}.` };
    const end = e.start + d;
    if (j.release !== undefined && e.start < j.release) return { kind: "window", msg: `${j.name} cannot start before ${label(j.release)}.` };
    if (j.window && (e.start < j.window[0] || end > j.window[1])) return { kind: "window", msg: `${j.name} must happen between ${label(j.window[0])} and ${label(j.window[1])}.` };
    if (j.outdoor) for (let t = e.start; t < end; t++) if (p.rain[t]) return { kind: "rain", msg: `${j.name} is outside and it rains at ${label(t)}.` };
    for (const dep of j.deps ?? []) {
        const de = s[dep];
        const dj = jobById(p, dep);
        if (!de || !dj) return { kind: "dependency", other: dep, msg: `${j.name} needs ${dj?.name ?? dep} first, and that is not planned.` };
        if (e.start < de.start + effDur(dj, de)) return { kind: "dependency", other: dep, msg: `${j.name} starts before ${dj.name} is finished.` };
    }
    // a job that needs this one must come after it
    for (const o of p.jobs) {
        if (o.id === id || !o.deps?.includes(id)) continue;
        const oe = s[o.id];
        if (oe && oe.start < end) return { kind: "dependency", other: o.id, msg: `${o.name} needs ${j.name} to be finished first.` };
    }
    for (const o of p.jobs) {
        if (o.id === id) continue;
        const oe = s[o.id];
        if (!oe) continue;
        const od = effDur(o, oe);
        const oEnd = oe.start + od;
        if (oe.lane === e.lane) {
            const gap = o.kind !== j.kind ? p.switchCost : 0;
            if (e.start < oEnd + gap && oe.start < end + gap) {
                const overlap = e.start < oEnd && oe.start < end;
                return overlap ? { kind: "clash", other: o.id, msg: `${j.name} and ${o.name} are on the same worker at the same time.` } : { kind: "switch", other: o.id, msg: `Moving from ${o.kind} to ${j.kind} takes ${p.switchCost} hour${p.switchCost === 1 ? "" : "s"}. Leave a gap between ${j.name} and ${o.name}.` };
            }
        }
        if (e.start < oEnd && oe.start < end) {
            const shared = (j.needs ?? []).find((r) => o.needs?.includes(r));
            if (shared) return { kind: "resource", other: o.id, msg: `${j.name} and ${o.name} both need the ${shared} at the same time.` };
        }
    }
    return null;
}

export function validate(p: Problem, s: Schedule, label: (i: number) => string = defaultLabel): Report {
    const issues: Issue[] = [];
    const placed: string[] = [];
    const unplaced: string[] = [];
    const start: Record<string, number> = {};
    const finish: Record<string, number> = {};
    const lateness: Record<string, number> = {};
    const clashing = new Set<string>();
    for (const j of p.jobs) {
        const e = s[j.id];
        if (!e) {
            unplaced.push(j.id);
            continue;
        }
        placed.push(j.id);
        start[j.id] = e.start;
        finish[j.id] = e.start + effDur(j, e);
    }
    const seen = new Set<string>();
    for (const id of placed) {
        const e = s[id];
        // check against the other jobs only (whyNot skips the job itself)
        const w = whyNot(p, s, id, e, label);
        if (w) {
            if (w.kind === "clash" || w.kind === "resource") clashing.add(id).add(w.other ?? id);
            // report each pair once
            const key = w.other ? [id, w.other].sort().join("|") + w.kind : id + w.kind;
            if (w.other && seen.has(key)) continue;
            seen.add(key);
            issues.push({ kind: w.kind, job: id, other: w.other, msg: w.msg, blocking: true });
        }
    }
    let score = 0;
    let totalTardiness = 0;
    let maxLateness: number | null = null;
    const lateJobs: string[] = [];
    let totalCompletion = 0;
    let weightedCompletion = 0;
    let busy = 0;
    let makespan = 0;
    for (const id of placed) {
        const j = jobById(p, id)!;
        const f = finish[id];
        makespan = Math.max(makespan, f);
        totalCompletion += f;
        weightedCompletion += (j.weight ?? 1) * f;
        busy += f - start[id];
        let tard = 0;
        if (j.deadline !== undefined) {
            const l = f - j.deadline;
            lateness[id] = l;
            maxLateness = maxLateness === null ? l : Math.max(maxLateness, l);
            tard = Math.max(0, l);
            if (tard > 0) {
                lateJobs.push(id);
                totalTardiness += tard;
                issues.push({ kind: "late", job: id, msg: `${j.name} finishes ${tard} hour${tard === 1 ? "" : "s"} after its deadline (${label(j.deadline)}).`, blocking: false });
            }
        }
        score += Math.max(0, j.value - (j.decay ?? 0) * tard);
    }
    let idle = 0;
    for (let lane = 0; lane < p.lanes; lane++) {
        const mine = placed.filter((id) => s[id].lane === lane);
        if (!mine.length) continue;
        const end = Math.max(...mine.map((id) => finish[id]));
        const used = new Array<boolean>(end).fill(false);
        for (const id of mine) for (let t = start[id]; t < finish[id] && t < end; t++) used[t] = true;
        idle += used.filter((u) => !u).length;
    }
    const utilisation = makespan > 0 ? Math.min(1, busy / (p.lanes * makespan)) : 0;
    return { issues, valid: !issues.some((i) => i.blocking), placed, unplaced, start, finish, lateness, lateJobs, maxLateness, totalTardiness, score, makespan, totalCompletion, weightedCompletion, busy, idle, utilisation, clashing: [...clashing] };
}

// ---------- placing jobs one by one (list scheduling) ----------

/** Earliest start >= from at which `id` can sit (on the given lane, or any lane when lane is undefined). */
export function earliestSlot(p: Problem, s: Schedule, id: string, dur?: number, lane?: number): Entry | null {
    const j = jobById(p, id)!;
    const d = dur ?? minDur(j);
    const from = Math.max(0, j.release ?? 0, j.window?.[0] ?? 0);
    let best: Entry | null = null;
    for (let t = from; t + d <= p.slots; t++) {
        for (let l = 0; l < p.lanes; l++) {
            if (lane !== undefined && l !== lane) continue;
            const e: Entry = { start: t, lane: l, dur: d === j.dur ? undefined : d };
            if (!whyNot(p, s, id, e)) {
                best = e;
                break;
            }
        }
        if (best) break;
    }
    return best;
}

export type Rule = "edd" | "spt" | "wspt" | "lpt" | "value" | "fifo";

const rank = (j: Job, rule: Rule): number => {
    switch (rule) {
        case "edd":
            return j.deadline ?? 1e9;
        case "spt":
            return minDur(j);
        case "wspt":
            return minDur(j) / (j.weight ?? 1);
        case "lpt":
            return -minDur(j);
        case "value":
            return -j.value / minDur(j);
        default:
            return 0;
    }
};

/** Greedy list scheduling: always take the ready job with the best rank and put it in the earliest place it fits. */
export function listSchedule(p: Problem, rule: Rule): Schedule {
    const s: Schedule = {};
    const left = new Set(p.jobs.map((j) => j.id));
    const dead = new Set<string>();
    while (left.size) {
        const ready = p.jobs.filter((j) => left.has(j.id) && (j.deps ?? []).every((d) => s[d]));
        if (!ready.length) break;
        ready.sort((a, b) => rank(a, rule) - rank(b, rule) || p.jobs.indexOf(a) - p.jobs.indexOf(b));
        const j = ready[0];
        left.delete(j.id);
        const e = earliestSlot(p, s, j.id);
        if (e) s[j.id] = e;
        else dead.add(j.id);
    }
    return s;
}

/** One worker, jobs back to back from slot 0 in the given order (the classic single-machine picture). */
export function inOrder(p: Problem, order: string[]): Schedule {
    const s: Schedule = {};
    let t = 0;
    for (const id of order) {
        const j = jobById(p, id)!;
        s[id] = { start: t, lane: 0 };
        t += j.dur;
    }
    return s;
}

// ---------- the week actually runs ----------

function hash(str: string, seed: number) {
    let h = (2166136261 ^ seed) >>> 0;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
}

/** How many slots longer a risky job really takes, 0..risk, the same every time for the same seed. */
export const overrun = (j: Job, seed: number) => (j.risk ? hash(j.id, seed) % (j.risk + 1) : 0);

export type RunResult = { start: Record<string, number>; finish: Record<string, number>; late: string[]; overran: string[]; makespan: number };

/** Plays the plan forward. A job that takes longer than its box pushes everything that waits for it. */
export function runWeek(p: Problem, s: Schedule): RunResult {
    const ids = p.jobs.filter((j) => s[j.id]).map((j) => j.id);
    ids.sort((a, b) => s[a].start - s[b].start || s[a].lane - s[b].lane);
    const laneFree: number[] = new Array(p.lanes).fill(0);
    const resFree: Record<string, number> = {};
    const start: Record<string, number> = {};
    const finish: Record<string, number> = {};
    const overran: string[] = [];
    for (const id of ids) {
        const j = jobById(p, id)!;
        const e = s[id];
        const box = effDur(j, e);
        const real = Math.max(box, (j.need ?? j.dur) + overrun(j, p.seed));
        if (real > box) overran.push(id);
        let st = Math.max(e.start, laneFree[e.lane]);
        for (const d of j.deps ?? []) st = Math.max(st, finish[d] ?? 0);
        for (const r of j.needs ?? []) st = Math.max(st, resFree[r] ?? 0);
        start[id] = st;
        finish[id] = st + real;
        laneFree[e.lane] = finish[id];
        for (const r of j.needs ?? []) resFree[r] = finish[id];
    }
    const late = ids.filter((id) => {
        const j = jobById(p, id)!;
        return j.deadline !== undefined && finish[id] > j.deadline;
    });
    return { start, finish, late, overran, makespan: ids.length ? Math.max(...ids.map((i) => finish[i])) : 0 };
}

// ---------- objectives ----------

export type Objective = "score" | "maxLateness" | "totalCompletion" | "weighted" | "makespan" | "robust";
export const maximises = (o: Objective) => o === "score";

/** The number a level cares about. Lower is better except for "score". Infinity means "not everything is planned". */
export function objectiveValue(p: Problem, s: Schedule, o: Objective, r: Report = validate(p, s)): number {
    if (o === "score") return r.score;
    if (r.unplaced.length) return Infinity;
    switch (o) {
        case "maxLateness":
            return r.maxLateness ?? 0;
        case "totalCompletion":
            return r.totalCompletion;
        case "weighted":
            return r.weightedCompletion;
        case "makespan":
            return r.makespan;
        case "robust": {
            const run = runWeek(p, s);
            return run.late.length * 100 + run.makespan;
        }
    }
}

export const meets = (o: Objective, value: number, target: number) => (maximises(o) ? value >= target : value <= target);
