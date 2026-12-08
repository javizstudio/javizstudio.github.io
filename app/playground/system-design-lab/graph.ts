// The design: nodes, arrows, settings and the rules for connecting them. No React here.

import { FAILOVER_SEC, FIELDS, KINDS, REGION_FIELD, RESTORE_SEC, type Kind, type Settings, type SettingValue } from "./config";

export type Node = { id: string; kind: Kind; x: number; y: number; s: Settings; /** set by a failure scenario */ down?: boolean };
export type Edge = { from: string; to: string };
export type Design = { nodes: Node[]; edges: Edge[] };

export type Scenario = {
    /** traffic multiplier (the "×10 spike" button) */
    spike?: number;
    /** the SQL primary fails */
    dbFail?: boolean;
    /** a whole region goes down */
    regionDown?: "A" | "B";
    /** share of all keys that hit one celebrity key */
    hotKey?: number;
    /** the third-party API answers this many times slower */
    slowExternal?: number;
    /** the caches were just restarted and are empty */
    coldCache?: boolean;
};

export const edgeId = (e: Edge) => `${e.from}>${e.to}`;

export function fieldsOf(kind: Kind) {
    const f = FIELDS[kind];
    return KINDS[kind].global ? f : [...f, REGION_FIELD];
}

export function defaults(kind: Kind): Settings {
    const s: Settings = {};
    for (const f of fieldsOf(kind)) s[f.key] = f.def;
    return s;
}

export function num(n: Node, key: string): number {
    const v = n.s[key];
    if (typeof v === "number") return v;
    const d = fieldsOf(n.kind).find((f) => f.key === key)?.def;
    return typeof d === "number" ? d : 0;
}
export function str(n: Node, key: string): string {
    const v = n.s[key];
    if (typeof v === "string") return v;
    const d = fieldsOf(n.kind).find((f) => f.key === key)?.def;
    return typeof d === "string" ? d : "";
}
export function flag(n: Node, key: string): boolean {
    const v = n.s[key];
    if (typeof v === "boolean") return v;
    const d = fieldsOf(n.kind).find((f) => f.key === key)?.def;
    return d === true;
}
export const regionOf = (n: Node): "A" | "B" | "G" => (KINDS[n.kind].global ? "G" : str(n, "region") === "B" ? "B" : "A");

export const ALLOWED: Record<Kind, Kind[]> = {
    client: ["dns", "cdn", "region", "lb", "limiter", "app"],
    dns: ["cdn", "region", "lb", "limiter", "app"],
    cdn: ["region", "lb", "limiter", "app", "objstore"],
    region: ["lb", "limiter", "app"],
    lb: ["limiter", "app"],
    limiter: ["lb", "app"],
    app: ["cache", "db", "replica", "shard", "kv", "queue", "objstore", "search", "external"],
    cache: ["db", "shard", "kv", "replica"],
    db: ["replica"],
    replica: [],
    shard: [],
    kv: [],
    queue: ["db", "shard", "kv", "external", "search", "objstore"],
    objstore: [],
    search: [],
    external: [],
};

export function nodeById(d: Design, id: string) {
    return d.nodes.find((n) => n.id === id);
}

export function succs(d: Design, id: string): Node[] {
    const out: Node[] = [];
    for (const e of d.edges) if (e.from === id) {
        const n = nodeById(d, e.to);
        if (n) out.push(n);
    }
    return out;
}
export function preds(d: Design, id: string): Node[] {
    const out: Node[] = [];
    for (const e of d.edges) if (e.to === id) {
        const n = nodeById(d, e.from);
        if (n) out.push(n);
    }
    return out;
}

function reaches(d: Design, from: string, to: string, seen = new Set<string>()): boolean {
    if (from === to) return true;
    if (seen.has(from)) return false;
    seen.add(from);
    return d.edges.some((e) => e.from === from && reaches(d, e.to, to, seen));
}

/** Why an arrow can not be drawn, or null if it can. */
export function canConnect(d: Design, from: string, to: string): string | null {
    const a = nodeById(d, from);
    const b = nodeById(d, to);
    if (!a || !b) return "Unknown component.";
    if (a.id === b.id) return "A component can not point to itself.";
    if (d.edges.some((e) => e.from === from && e.to === to)) return "Those two are already connected.";
    if (!ALLOWED[a.kind].includes(b.kind)) {
        const ok = ALLOWED[a.kind].map((k) => KINDS[k].label).join(", ");
        return ok ? `${KINDS[a.kind].label} can point to: ${ok}.` : `${KINDS[a.kind].label} does not send requests anywhere.`;
    }
    if (reaches(d, to, from)) return "That would make a loop.";
    return null;
}

export function topo(d: Design): Node[] {
    const indeg = new Map<string, number>();
    for (const n of d.nodes) indeg.set(n.id, 0);
    for (const e of d.edges) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
    const q = d.nodes.filter((n) => (indeg.get(n.id) ?? 0) === 0);
    const out: Node[] = [];
    while (q.length) {
        const n = q.shift()!;
        out.push(n);
        for (const e of d.edges) if (e.from === n.id) {
            const k = (indeg.get(e.to) ?? 0) - 1;
            indeg.set(e.to, k);
            if (k === 0) q.push(nodeById(d, e.to)!);
        }
    }
    return out;
}

export function addNode(d: Design, kind: Kind, x: number, y: number, s: Settings = {}): Design {
    let i = 1;
    while (d.nodes.some((n) => n.id === `${kind}${i}`)) i++;
    return { ...d, nodes: [...d.nodes, { id: `${kind}${i}`, kind, x, y, s: { ...defaults(kind), ...s } }] };
}
export function removeNode(d: Design, id: string): Design {
    return { nodes: d.nodes.filter((n) => n.id !== id), edges: d.edges.filter((e) => e.from !== id && e.to !== id) };
}
export function setSetting(d: Design, id: string, key: string, v: SettingValue): Design {
    return { ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, s: { ...n.s, [key]: v } } : n)) };
}
export function connect(d: Design, from: string, to: string): Design {
    return canConnect(d, from, to) ? d : { ...d, edges: [...d.edges, { from, to }] };
}

export const clientOf = (d: Design) => d.nodes.find((n) => n.kind === "client");

/**
 * Apply a failure to a design. Failed nodes stay on the board but are marked down. A failed SQL primary with a surviving replica is replaced by it
 * (promotion), which takes FAILOVER_SEC. Without a replica the outage lasts until someone restores it.
 */
export function applyFailures(d: Design, scn: Scenario): { design: Design; failedIds: string[]; promoted: { primary: string; replica: string }[]; outageSec: number; unrecovered: boolean } {
    const failed = new Set<string>();
    if (scn.regionDown) for (const n of d.nodes) if (regionOf(n) === scn.regionDown) failed.add(n.id);
    if (scn.dbFail) for (const n of d.nodes) if (n.kind === "db") failed.add(n.id);
    let design: Design = d;
    const promoted: { primary: string; replica: string }[] = [];
    let outageSec = 0;
    let unrecovered = false;
    for (const n of d.nodes) {
        if (n.kind !== "db" || !failed.has(n.id)) continue;
        const reps = d.edges.filter((e) => e.from === n.id).map((e) => nodeById(d, e.to)).filter((r): r is Node => !!r && r.kind === "replica" && !failed.has(r.id));
        // prefer a sync replica: it has every committed write
        reps.sort((a, b) => Number(str(b, "mode") === "sync") - Number(str(a, "mode") === "sync"));
        if (reps.length === 0) {
            unrecovered = true;
            continue;
        }
        promoted.push({ primary: n.id, replica: reps[0].id });
        outageSec = Math.max(outageSec, FAILOVER_SEC);
    }
    if (promoted.length) {
        const nodes = d.nodes.map((n) => {
            const p = promoted.find((x) => x.replica === n.id);
            return p ? ({ ...n, kind: "db", s: { tier: num(n, "tier"), region: str(n, "region") } } as Node) : n;
        });
        const edges: Edge[] = [];
        for (const e of d.edges) {
            const pf = promoted.find((x) => x.primary === e.from);
            const pt = promoted.find((x) => x.primary === e.to);
            if (pf && e.to === pf.replica) continue;
            edges.push({ from: pf ? pf.replica : e.from, to: pt ? pt.replica : e.to });
        }
        design = { nodes, edges };
    }
    const dead = new Set([...failed].filter((id) => !promoted.some((p) => p.replica === id)));
    for (const p of promoted) dead.add(p.primary);
    design = { nodes: design.nodes.map((n) => (dead.has(n.id) ? { ...n, down: true } : n)), edges: design.edges };
    if (unrecovered) outageSec = Math.max(outageSec, RESTORE_SEC);
    return { design, failedIds: [...failed], promoted, outageSec, unrecovered };
}
