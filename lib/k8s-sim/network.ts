/* eslint-disable @typescript-eslint/no-explicit-any */
// NetworkPolicy, as the VPC CNI enforces it (only once enableNetworkPolicy is on).

import type { Cluster } from "./cluster";
import { matchSelector, type Obj } from "./model";

/** An empty selector ({}) selects everything. */
const selects = (sel: any, labels: Record<string, string> = {}) => !sel || (!Object.keys(sel.matchLabels ?? {}).length && !(sel.matchExpressions ?? []).length) || matchSelector(sel, labels);

/** May traffic from `from` (a pod, or undefined for outside the cluster) reach pod `to` on `port`? */
export function networkAllows(c: Cluster, from: Obj | undefined, to: Obj, port: number): { ok: boolean; policy?: string } {
    if (!c.networkPolicyEnabled) return { ok: true };
    const ns = to.metadata.namespace;
    const pols = c.list("NetworkPolicy", ns).filter((p) => (p.spec.policyTypes ?? ["Ingress"]).includes("Ingress") && selects(p.spec.podSelector, to.metadata.labels));
    if (pols.length === 0) return { ok: true };
    for (const p of pols) {
        for (const rule of p.spec.ingress ?? []) {
            const portOk = !rule.ports?.length || rule.ports.some((x: any) => x.port === undefined || x.port === port);
            if (!portOk) continue;
            if (!rule.from?.length) return { ok: true };
            const fromOk = rule.from.some((f: any) => {
                if (f.ipBlock) return !from; // outside traffic (load balancers) arrives from VPC IP addresses
                if (!from) return false;
                const fromNs = c.get("Namespace", undefined, from.metadata.namespace!);
                const nsOk = f.namespaceSelector ? selects(f.namespaceSelector, fromNs?.metadata.labels) : from.metadata.namespace === ns;
                const podOk = f.podSelector ? selects(f.podSelector, from.metadata.labels) : true;
                return nsOk && podOk;
            });
            if (fromOk) return { ok: true };
        }
    }
    return { ok: false, policy: pols.map((p) => p.metadata.name).join(", ") };
}
