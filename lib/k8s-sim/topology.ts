/* eslint-disable @typescript-eslint/no-explicit-any */
// Scheduling rules that depend on other pods or on node labels:
// node affinity, topology spread constraints and pod anti-affinity.

import type { Cluster } from "./cluster";
import { matchSelector, type Obj } from "./model";

export const ZONE = "topology.kubernetes.io/zone";
export const HOSTNAME = "kubernetes.io/hostname";
export const ZONES = ["us-east-1a", "us-east-1b", "us-east-1c"];

function exprOk(e: any, labels: Record<string, string>): boolean {
    const v = labels[e.key];
    switch (e.operator) {
        case "In":
            return v !== undefined && (e.values ?? []).includes(v);
        case "NotIn":
            return v === undefined || !(e.values ?? []).includes(v);
        case "Exists":
            return v !== undefined;
        case "DoesNotExist":
            return v === undefined;
        case "Gt":
            return v !== undefined && Number(v) > Number(e.values?.[0]);
        case "Lt":
            return v !== undefined && Number(v) < Number(e.values?.[0]);
    }
    return false;
}

const requiredTerms = (pod: Obj): any[] | undefined => pod.spec?.affinity?.nodeAffinity?.requiredDuringSchedulingIgnoredDuringExecution?.nodeSelectorTerms;

/** Required node affinity: at least one term must match (expressions in a term must all match). */
export function nodeAffinityOk(pod: Obj, node: Obj): boolean {
    const terms = requiredTerms(pod);
    if (!terms?.length) return true;
    const labels = node.metadata.labels ?? {};
    return terms.some((t) => (t.matchExpressions ?? []).every((e: any) => exprOk(e, labels)));
}

/** Values a pod requires for a node label, from nodeSelector or node affinity (e.g. allowed zones). */
export function allowedValues(pod: Obj, key: string): string[] | undefined {
    const sel = pod.spec?.nodeSelector?.[key];
    if (sel) return [sel];
    const terms = requiredTerms(pod);
    const vals = terms?.flatMap((t) => (t.matchExpressions ?? []).filter((e: any) => e.key === key && e.operator === "In").flatMap((e: any) => e.values ?? []));
    return vals?.length ? vals : undefined;
}

/** An empty selector matches everything here (as in spread constraints and affinity terms). */
const selects = (sel: any, labels: Record<string, string> = {}) => !sel || (!Object.keys(sel.matchLabels ?? {}).length && !(sel.matchExpressions ?? []).length) || matchSelector(sel, labels);

const placedPods = (c: Cluster, ns: string | undefined) => c.list("Pod", ns).filter((p) => p.spec.nodeName && !p.metadata.deletionTimestamp && p.status?.phase !== "Succeeded" && p.status?.phase !== "Failed");

const hardSpread = (pod: Obj): any[] => (pod.spec?.topologySpreadConstraints ?? []).filter((t: any) => (t.whenUnsatisfiable ?? "DoNotSchedule") === "DoNotSchedule");
const hardAnti = (pod: Obj): any[] => pod.spec?.affinity?.podAntiAffinity?.requiredDuringSchedulingIgnoredDuringExecution ?? [];

export const hasTopologyRules = (pod: Obj) => hardSpread(pod).length > 0 || hardAnti(pod).length > 0;

/** Count matching pods in each topology domain (e.g. per zone). */
export function domainCounts(c: Cluster, pod: Obj, tsc: any, nodes: Obj[]): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const n of nodes) {
        const d = n.metadata.labels?.[tsc.topologyKey];
        if (d !== undefined) counts[d] = counts[d] ?? 0;
    }
    const byName = new Map(c.list("Node").map((n) => [n.metadata.name, n]));
    for (const p of placedPods(c, pod.metadata.namespace)) {
        if (!selects(tsc.labelSelector, p.metadata.labels)) continue;
        const d = byName.get(p.spec.nodeName)?.metadata.labels?.[tsc.topologyKey];
        if (d !== undefined && d in counts) counts[d]++;
    }
    return counts;
}

/**
 * Topology spread and pod anti-affinity. `candidates` are the nodes the pod could otherwise use
 * (they define the topology domains, like nodeAffinityPolicy/nodeTaintsPolicy: Honor).
 */
export function topologyFits(c: Cluster, pod: Obj, node: Obj, candidates: Obj[]): string | null {
    for (const tsc of hardSpread(pod)) {
        const counts = domainCounts(c, pod, tsc, candidates);
        const domain = node.metadata.labels?.[tsc.topologyKey];
        if (domain === undefined) return "node(s) didn't match pod topology spread constraints (missing required label)";
        const values = Object.values(counts);
        // minDomains: with fewer domains than this, the global minimum counts as 0 (so pods wait for new domains)
        const globalMin = values.length < (tsc.minDomains ?? 1) ? 0 : Math.min(...values);
        if ((counts[domain] ?? 0) + 1 - globalMin > (tsc.maxSkew ?? 1)) return "node(s) didn't match pod topology spread constraints";
    }
    for (const term of hardAnti(pod)) {
        const key = term.topologyKey ?? HOSTNAME;
        const value = node.metadata.labels?.[key];
        const byName = new Map(c.list("Node").map((n) => [n.metadata.name, n]));
        const clash = placedPods(c, pod.metadata.namespace).some((p) => p !== pod && selects(term.labelSelector, p.metadata.labels) && byName.get(p.spec.nodeName)?.metadata.labels?.[key] === value);
        if (clash) return "node(s) didn't match pod anti-affinity rules";
    }
    return null;
}

/** Karpenter: does this pod need a node of its own (anti-affinity against its own kind on hostname)? */
export function needsOwnNode(pod: Obj): boolean {
    return hardAnti(pod).some((t) => (t.topologyKey ?? HOSTNAME) === HOSTNAME && selects(t.labelSelector, pod.metadata.labels));
}

/** Karpenter: the zone to launch in so the pod's zone spread constraint can be met. */
export function spreadZone(c: Cluster, pod: Obj, planned: Record<string, number>, allowed = ZONES): string | undefined {
    const tsc = hardSpread(pod).find((t) => t.topologyKey === ZONE);
    if (!tsc) return undefined;
    const counts: Record<string, number> = Object.fromEntries(allowed.map((z) => [z, planned[z] ?? 0]));
    const byName = new Map(c.list("Node").map((n) => [n.metadata.name, n]));
    for (const p of placedPods(c, pod.metadata.namespace)) {
        if (!selects(tsc.labelSelector, p.metadata.labels)) continue;
        const z = byName.get(p.spec.nodeName)?.metadata.labels?.[ZONE];
        if (z && z in counts) counts[z]++;
    }
    return [...allowed].sort((a, b) => counts[a] - counts[b] || a.localeCompare(b))[0];
}
