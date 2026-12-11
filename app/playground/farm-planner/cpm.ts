// Critical path method (activity-on-node). Forward pass gives the earliest start/finish, the backward pass the latest.
// Slack (total float) = latest start - earliest start. Jobs with zero slack form the critical path.
// Checked against: https://en.wikipedia.org/wiki/Critical_path_method

export type Act = { id: string; dur: number; deps?: string[] };

export type CpmOk = {
    ok: true;
    length: number;
    order: string[];
    es: Record<string, number>;
    ef: Record<string, number>;
    ls: Record<string, number>;
    lf: Record<string, number>;
    slack: Record<string, number>;
    critical: string[];
};
export type CpmBad = { ok: false; cycle: string[] };

/** Returns the schedule numbers, or the jobs that wait for each other in a circle. */
export function cpm(acts: Act[]): CpmOk | CpmBad {
    const ids = new Set(acts.map((a) => a.id));
    for (const a of acts) for (const d of a.deps ?? []) if (!ids.has(d)) throw new Error(`${a.id} depends on unknown job ${d}`);
    const left = new Map(acts.map((a) => [a.id, new Set(a.deps ?? [])]));
    const order: string[] = [];
    while (left.size) {
        const ready = [...left.entries()].filter(([, d]) => d.size === 0).map(([id]) => id);
        if (!ready.length) return { ok: false, cycle: findCycle(acts, [...left.keys()]) };
        for (const id of ready) {
            left.delete(id);
            order.push(id);
        }
        for (const d of left.values()) for (const id of ready) d.delete(id);
    }
    const byId = new Map(acts.map((a) => [a.id, a]));
    const es: Record<string, number> = {};
    const ef: Record<string, number> = {};
    for (const id of order) {
        const a = byId.get(id)!;
        es[id] = Math.max(0, ...(a.deps ?? []).map((d) => ef[d]));
        ef[id] = es[id] + a.dur;
    }
    const length = Math.max(0, ...order.map((id) => ef[id]));
    const ls: Record<string, number> = {};
    const lf: Record<string, number> = {};
    for (const id of [...order].reverse()) {
        const next = acts.filter((x) => x.deps?.includes(id));
        lf[id] = next.length ? Math.min(...next.map((x) => ls[x.id])) : length;
        ls[id] = lf[id] - byId.get(id)!.dur;
    }
    const slack: Record<string, number> = {};
    for (const id of order) slack[id] = ls[id] - es[id];
    return { ok: true, length, order, es, ef, ls, lf, slack, critical: order.filter((id) => slack[id] === 0) };
}

function findCycle(acts: Act[], stuck: string[]): string[] {
    const inStuck = new Set(stuck);
    const byId = new Map(acts.map((a) => [a.id, a]));
    // every stuck job has a stuck dependency, so walking dependencies must repeat a job
    const seen: string[] = [];
    let cur = stuck[0];
    while (!seen.includes(cur)) {
        seen.push(cur);
        cur = (byId.get(cur)!.deps ?? []).find((d) => inStuck.has(d))!;
    }
    return seen.slice(seen.indexOf(cur));
}

/** How long the project takes if one job takes `extra` slots longer. */
export function withDelay(acts: Act[], id: string, extra: number): number {
    const r = cpm(acts.map((a) => (a.id === id ? { ...a, dur: a.dur + extra } : a)));
    return r.ok ? r.length : Infinity;
}
