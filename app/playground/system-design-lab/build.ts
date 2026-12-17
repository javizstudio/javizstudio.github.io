// Small helpers to write designs in code (missions, tests).
import type { Kind, Settings } from "./config";
import { defaults, type Design } from "./graph";

export type NodeSpec = [id: string, kind: Kind, x: number, y: number, s?: Settings];

export function mk(nodes: NodeSpec[], edges: [string, string][]): Design {
    return {
        nodes: nodes.map(([id, kind, x, y, s]) => ({ id, kind, x, y, s: { ...defaults(kind), ...(s ?? {}) } })),
        edges: edges.map(([from, to]) => ({ from, to })),
    };
}

/** Copy a design with changes: settings by node id, nodes to add, arrows to add, nodes to remove. */
export function change(d: Design, o: { set?: Record<string, Settings>; add?: NodeSpec[]; edges?: [string, string][]; remove?: string[]; removeEdges?: [string, string][] }): Design {
    const rm = new Set(o.remove ?? []);
    const nodes = d.nodes.filter((n) => !rm.has(n.id)).map((n) => (o.set?.[n.id] ? { ...n, s: { ...n.s, ...o.set[n.id] } } : n));
    for (const [id, kind, x, y, s] of o.add ?? []) nodes.push({ id, kind, x, y, s: { ...defaults(kind), ...(s ?? {}) } });
    const gone = new Set((o.removeEdges ?? []).map(([a, b]) => `${a}>${b}`));
    const edges = d.edges.filter((e) => !rm.has(e.from) && !rm.has(e.to) && !gone.has(`${e.from}>${e.to}`));
    for (const [from, to] of o.edges ?? []) edges.push({ from, to });
    return { nodes, edges };
}
