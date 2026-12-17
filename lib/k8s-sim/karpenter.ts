/* eslint-disable @typescript-eslint/no-explicit-any */
// A simplified Karpenter: it watches for pods that don't fit, launches the cheapest EC2 instance that does
// (spot first when allowed), and removes nodes that are empty or can be packed onto other nodes.

import type { Cluster } from "./cluster";
import { TICK_SECONDS } from "./cluster";
import { parseCpu, parseMem, type Obj } from "./model";
import { INSTANCE_TYPES, SPOT_DISCOUNT, allocatable, type InstanceType } from "./registry";
import { requiredZone } from "./volumes";
import { ZONE, ZONES, allowedValues, needsOwnNode, spreadZone, topologyFits } from "./topology";
import { kubeletMinorOf, minor } from "./aws";
import { isDaemonPod, nodeAlloc, nodeReady, nodeUsage, podFitsNode, podRequests, podsOn, setCond, startDraining } from "./controllers";

const CAPACITY = "karpenter.sh/capacity-type";
const POOL = "karpenter.sh/nodepool";

type Req = { key: string; operator: string; values?: string[] };

function typeAttr(t: InstanceType, key: string): string | undefined {
    switch (key) {
        case "node.kubernetes.io/instance-type":
            return t.name;
        case "karpenter.k8s.aws/instance-category":
            return t.category;
        case "karpenter.k8s.aws/instance-family":
            return t.family;
        case "karpenter.k8s.aws/instance-cpu":
            return String(t.vcpu);
        case "karpenter.k8s.aws/instance-memory":
            return String(t.memGiB * 1024);
        case "kubernetes.io/arch":
            return "amd64";
        case "kubernetes.io/os":
            return "linux";
    }
    return undefined;
}

function reqOk(r: Req, value: string | undefined): boolean {
    if (value === undefined) return r.operator === "DoesNotExist" || r.operator === "NotIn";
    const vals = r.values ?? [];
    switch (r.operator) {
        case "In":
            return vals.includes(value);
        case "NotIn":
            return !vals.includes(value);
        case "Exists":
            return true;
        case "Gt":
            return Number(value) > Number(vals[0]);
        case "Lt":
            return Number(value) < Number(vals[0]);
    }
    return true;
}

const poolReqs = (pool: Obj): Req[] => pool.spec.template.spec.requirements ?? [];

function poolCapacityTypes(pool: Obj): string[] {
    const r = poolReqs(pool).find((x) => x.key === CAPACITY);
    return r?.operator === "In" && r.values?.length ? r.values : ["on-demand"];
}

function poolTypes(pool: Obj, selector: Record<string, string> = {}): InstanceType[] {
    return INSTANCE_TYPES.filter(
        (t) =>
            poolReqs(pool).every((r) => r.key === CAPACITY || r.key.startsWith("topology.") || typeAttr(t, r.key) === undefined || reqOk(r, typeAttr(t, r.key))) &&
            Object.entries(selector).every(([k, v]) => typeAttr(t, k) === undefined || typeAttr(t, k) === v)
    );
}

function podEligible(pool: Obj, pod: Obj): boolean {
    const sel: Record<string, string> = pod.spec.nodeSelector ?? {};
    const labels = pool.spec.template.metadata?.labels ?? {};
    for (const [k, v] of Object.entries(sel)) {
        if (k === CAPACITY) {
            if (!poolCapacityTypes(pool).includes(v)) return false;
        } else if (k.startsWith("topology.") || k === "kubernetes.io/hostname") {
            continue;
        } else if (INSTANCE_TYPES.some((t) => typeAttr(t, k) !== undefined)) {
            if (poolTypes(pool, { [k]: v }).length === 0) return false;
        } else if (labels[k] !== v) return false;
    }
    for (const t of pool.spec.template.spec.taints ?? []) {
        const ok = (pod.spec.tolerations ?? []).some((x: any) => (x.operator === "Exists" ? !x.key || x.key === t.key : x.key === t.key && (x.value ?? "") === (t.value ?? "")));
        if (!ok) return false;
    }
    return true;
}

const dsOverhead = (c: Cluster) => {
    let cpu = 0;
    let memory = 0;
    let pods = 0;
    for (const ds of c.list("DaemonSet")) {
        pods++;
        for (const x of ds.spec.template.spec.containers) {
            cpu += parseCpu(x.resources?.requests?.cpu);
            memory += parseMem(x.resources?.requests?.memory);
        }
    }
    return { cpu, memory, pods };
};

const price = (t: InstanceType, ct: string) => t.price * (ct === "spot" ? SPOT_DISCOUNT : 1);

function seconds(v: unknown, fallback: number): number {
    if (v === undefined || v === null || v === "Never") return v === "Never" ? Infinity : fallback;
    const m = /^(\d+)(s|m|h)$/.exec(String(v));
    if (!m) return fallback;
    return Number(m[1]) * { s: 1, m: 60, h: 3600 }[m[2] as "s"];
}

export function deleteNodeAndClaim(c: Cluster, node: Obj) {
    c.objs = c.objs.filter((o) => o !== node && !(o.kind === "Pod" && o.spec?.nodeName === node.metadata.name) && !(o.kind === "NodeClaim" && o.status?.nodeName === node.metadata.name));
    c.event(node, "Normal", "RemovingNode", `Node ${node.metadata.name} event: Removing Node ${node.metadata.name} from Controller`, "node-controller");
    c.changed = true;
}

export function karpenter(c: Cluster) {
    const pools = c.list("NodePool");
    // Status is shown even when the controller isn't installed
    for (const p of pools) {
        const nodes = c.list("Node").filter((n) => n.metadata.labels?.[POOL] === p.metadata.name);
        const cls = c.get("EC2NodeClass", undefined, p.spec.template.spec.nodeClassRef.name);
        p.status = {
            ...p.status,
            nodes: nodes.length,
            resources: { cpu: String(nodes.reduce((n, x) => n + Number(x.status.capacity.cpu), 0)), nodes: String(nodes.length) },
        };
        setCond(p, "Ready", cls ? "True" : "False", cls ? "Ready" : "NodeClassNotReady", cls ? undefined : `NodeClass "${p.spec.template.spec.nodeClassRef.name}" not found`);
    }
    for (const cls of c.list("EC2NodeClass")) setCond(cls, "Ready", "True", "Ready");

    const controller = c.list("Deployment").find((d) => d.metadata.name === "karpenter" && (d.status?.readyReplicas ?? 0) >= 1);
    if (!controller) return;

    materializeClaims(c);
    provision(c, pools);
    disrupt(c, pools);
}

function materializeClaims(c: Cluster) {
    for (const claim of c.list("NodeClaim")) {
        const st = claim.status;
        if (!st.nodeName && c.now >= st._launchAt) {
            const pool = c.get("NodePool", undefined, claim.metadata.labels![POOL]);
            if (!pool) continue;
            const node = c.addNode({
                type: claim.metadata.labels!["node.kubernetes.io/instance-type"],
                zone: claim.metadata.labels!["topology.kubernetes.io/zone"],
                labels: { ...(pool.spec.template.metadata?.labels ?? {}), [POOL]: pool.metadata.name, [CAPACITY]: claim.metadata.labels![CAPACITY] },
                taints: pool.spec.template.spec.taints ?? [],
                readyAfter: 2,
                version: c.k8sVersion,
            });
            st.nodeName = node.metadata.name;
            st.providerID = node.spec.providerID;
            setCond(claim, "Launched", "True");
            c.event(claim, "Normal", "Launched", `Launched ${claim.metadata.labels!["node.kubernetes.io/instance-type"]} (${claim.metadata.labels![CAPACITY]}) in ${claim.metadata.labels!["topology.kubernetes.io/zone"]}`, "karpenter");
            c.changed = true;
        }
        const node = st.nodeName ? c.get("Node", undefined, st.nodeName) : undefined;
        if (node && nodeReady(node)) setCond(claim, "Ready", "True");
        else setCond(claim, "Ready", "False");
    }
}

function provision(c: Cluster, pools: Obj[]) {
    const pending = c
        .list("Pod")
        .filter((p) => !p.spec.nodeName && !p.metadata.deletionTimestamp && p.status._unsched)
        .filter((p) => !c.list("NodeClaim").some((cl) => cl.status._reserved?.includes(p.metadata.uid)));
    if (pending.length === 0) return;
    const claims = c.list("NodeClaim");
    const ov = dsOverhead(c);
    const sorted = [...pending].sort((a, b) => podRequests(b).cpu - podRequests(a).cpu);
    // Pods that pass the same pool + selector rules are packed together
    const bins: { pool: Obj; sig: string; zone?: string; pods: Obj[]; cpu: number; mem: number }[] = [];
    const plannedZones: Record<string, number> = {};
    for (const pod of sorted) {
        const pool = [...pools]
            .sort((a, b) => (b.spec.weight ?? 0) - (a.spec.weight ?? 0))
            .find((p) => c.get("EC2NodeClass", undefined, p.spec.template.spec.nodeClassRef.name) && podEligible(p, pod));
        if (!pool) continue;
        // The zone a new node must be in: the pod's EBS volume, its zone selector/affinity, or its zone spread
        const allowed = allowedValues(pod, ZONE);
        const zone = requiredZone(c, pod) ?? spreadZone(c, pod, plannedZones, allowed ?? ZONES) ?? allowed?.[0];
        if (zone && spreadZone(c, pod, {}, allowed ?? ZONES) !== undefined) plannedZones[zone] = (plannedZones[zone] ?? 0) + 1;
        // Anti-affinity against its own kind on hostname: one pod per new node
        const sig = JSON.stringify(pod.spec.nodeSelector ?? {}) + JSON.stringify(pod.spec.affinity ?? {}) + (zone ?? "") + (needsOwnNode(pod) ? pod.metadata.uid : "");
        const req = podRequests(pod);
        const biggest = [...poolTypes(pool, pod.spec.nodeSelector)].sort((a, b) => b.vcpu - a.vcpu || b.memGiB - a.memGiB)[0];
        if (!biggest) continue;
        const cap = allocatable(biggest);
        if (req.cpu + ov.cpu > cap.cpu || req.memory + ov.memory > cap.memory) {
            c.event(pod, "Warning", "FailedScheduling", `Failed to schedule pod, incompatible with nodepool "${pool.metadata.name}": no instance type has enough resources for this pod`, "karpenter");
            continue;
        }
        const bin = bins.find((b) => b.pool === pool && b.sig === sig && b.cpu + req.cpu + ov.cpu <= cap.cpu && b.mem + req.memory + ov.memory <= cap.memory && b.pods.length + 1 + ov.pods <= biggest.maxPods);
        if (bin) {
            bin.pods.push(pod);
            bin.cpu += req.cpu;
            bin.mem += req.memory;
        } else bins.push({ pool, sig, zone, pods: [pod], cpu: req.cpu, mem: req.memory });
    }
    for (const b of bins) {
        const pool = b.pool;
        const sel = b.pods[0].spec.nodeSelector ?? {};
        const types = poolTypes(pool, sel).filter((t) => {
            const a = allocatable(t);
            return a.cpu - ov.cpu >= b.cpu && a.memory - ov.memory >= b.mem && t.maxPods - ov.pods >= b.pods.length;
        });
        const capTypes = poolCapacityTypes(pool).filter((x) => !sel[CAPACITY] || sel[CAPACITY] === x);
        const ct = capTypes.includes("spot") ? "spot" : capTypes[0];
        const choice = [...types].sort((x, y) => price(x, ct) - price(y, ct))[0];
        if (!choice) continue;
        const limit = pool.spec.limits?.cpu !== undefined ? parseCpu(pool.spec.limits.cpu) / 1000 : Infinity;
        const used = c.list("Node").filter((n) => n.metadata.labels?.[POOL] === pool.metadata.name).reduce((n, x) => n + Number(x.status.capacity.cpu), 0) + claims.filter((cl) => !cl.status.nodeName && cl.metadata.labels?.[POOL] === pool.metadata.name).reduce((n, x) => n + Number(x.spec.resources?.requests?.vcpu ?? 0), 0);
        if (used + choice.vcpu > limit) {
            c.event(pool, "Warning", "LimitExceeded", `NodePool limit of ${pool.spec.limits.cpu} cpu reached; not launching ${choice.name}`, "karpenter");
            continue;
        }
        const name = `${pool.metadata.name}-${c.rand(5)}`;
        const claim = c.create({
            apiVersion: "karpenter.sh/v1",
            kind: "NodeClaim",
            metadata: {
                name,
                labels: {
                    [POOL]: pool.metadata.name,
                    [CAPACITY]: ct,
                    "node.kubernetes.io/instance-type": choice.name,
                    "topology.kubernetes.io/zone": b.zone ?? ["us-east-1a", "us-east-1b", "us-east-1c"][Math.floor(c.rng() * 3)],
                },
                ownerReferences: [{ kind: "NodePool", name: pool.metadata.name, uid: pool.metadata.uid }],
            } as any,
            spec: { nodeClassRef: pool.spec.template.spec.nodeClassRef, resources: { requests: { cpu: `${b.cpu + ov.cpu}m`, vcpu: choice.vcpu } } },
        });
        claim.status = { _launchAt: c.now + TICK_SECONDS, _reserved: b.pods.map((p) => p.metadata.uid), conditions: [] };
        for (const p of b.pods) c.event(p, "Normal", "Nominated", `Pod should schedule on: nodeclaim/${name}`, "karpenter");
        c.event(pool, "Normal", "Launching", `Launching NodeClaim ${name}: ${choice.name} (${ct}) for ${b.pods.length} pod(s)`, "karpenter");
    }
}

function disrupt(c: Cluster, pools: Obj[]) {
    const anyPending = c.list("Pod").some((p) => !p.spec.nodeName && !p.metadata.deletionTimestamp);
    const inFlight = c.list("NodeClaim").some((cl) => !cl.status?.nodeName);
    let acted = false;
    for (const pool of pools) {
        const dis = pool.spec.disruption ?? {};
        const policy = dis.consolidationPolicy ?? "WhenEmptyOrUnderutilized";
        const after = seconds(dis.consolidateAfter, 0);
        const nodes = c.list("Node").filter((n) => n.metadata.labels?.[POOL] === pool.metadata.name && !n.status._draining && nodeReady(n));
        // Drift: after a control plane upgrade, the EC2NodeClass AMI alias (al2023@latest) points at a newer
        // image, so nodes on the old version no longer match and are replaced one at a time
        const drifted = nodes.find((n) => kubeletMinorOf(n) !== minor(c.k8sVersion));
        if (drifted && !acted && !anyPending && !inFlight && c.controlPlane.status === "ACTIVE") {
            c.event(drifted, "Normal", "DisruptionTerminating", "Disrupting Node: Drifted/Replace", "karpenter");
            startDraining(c, drifted, { key: "karpenter.sh/disrupted", effect: "NoSchedule" });
            acted = true;
        }
        for (const n of nodes) {
            const user = podsOn(c, n).filter((p) => !isDaemonPod(p));
            const blocked = user.some((p) => p.metadata.annotations?.["karpenter.sh/do-not-disrupt"] === "true");
            if (user.length === 0) {
                n.status._idleSince = n.status._idleSince ?? c.now;
                if (after !== Infinity && c.now - n.status._idleSince >= Math.max(after, TICK_SECONDS) && !acted) {
                    c.event(n, "Normal", "DisruptionTerminating", "Disrupting Node: Empty/Delete", "karpenter");
                    startDraining(c, n, { key: "karpenter.sh/disrupted", effect: "NoSchedule" });
                    acted = true;
                }
                continue;
            }
            n.status._idleSince = undefined;
            if (policy !== "WhenEmptyOrUnderutilized" || anyPending || inFlight || blocked || acted) continue;
            // Could every pod here run on the other nodes? Then this node is not needed.
            const others = c.list("Node").filter((o) => o !== n && nodeReady(o) && !o.status._draining);
            const extra = new Map<string, { cpu: number; memory: number; pods: number }>();
            const fits = user.every((p) => {
                for (const o of others) {
                    const e = extra.get(o.metadata.name) ?? { cpu: 0, memory: 0, pods: 0 };
                    if (podFitsNode(c, p, o, e) === null && topologyFits(c, p, o, others) === null) {
                        const r = podRequests(p);
                        extra.set(o.metadata.name, { cpu: e.cpu + r.cpu, memory: e.memory + r.memory, pods: e.pods + 1 });
                        return true;
                    }
                }
                return false;
            });
            if (fits) {
                n.status._underSince = n.status._underSince ?? c.now;
                if (c.now - n.status._underSince >= Math.max(after, TICK_SECONDS)) {
                    c.event(n, "Normal", "DisruptionTerminating", "Disrupting Node: Underutilized/Delete", "karpenter");
                    startDraining(c, n, { key: "karpenter.sh/disrupted", effect: "NoSchedule" });
                    acted = true;
                }
            } else n.status._underSince = undefined;
        }
    }
    void nodeAlloc;
    void nodeUsage;
}
