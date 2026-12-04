/* eslint-disable @typescript-eslint/no-explicit-any */
// The "control plane" brain: each function below plays one Kubernetes controller.
// They run once per Cluster.tick() and only talk to the cluster through its store.

import type { Cluster } from "./cluster";
import { TICK_SECONDS } from "./cluster";
import { KubeError, clone, hashString, matchSelector, parseCpu, parseMem, type Obj } from "./model";
import { QUOTA_KEYS, fmtQuota, quotaUsage } from "./cluster";
import { checkImage } from "./registry";
import { probeDue, runProbe } from "./apps";
import { karpenter, deleteNodeAndClaim } from "./karpenter";
import { markSelectedNode, podVolumeProblem, volumeController, volumeFitsNode, volumesReady } from "./volumes";
import { commandPlan, cronJobController, jobController, statefulSetController } from "./workloads";
import { kubeletMinorOf, minor } from "./aws";
import { hasTopologyRules, nodeAffinityOk, topologyFits } from "./topology";

// ---------- shared helpers ----------
export const podReady = (p: Obj) => !!p.status?.conditions?.some((c: any) => c.type === "Ready" && c.status === "True");
export const podActive = (p: Obj) => !p.metadata.deletionTimestamp;
export const nodeReady = (n: Obj) => !!n.status?.conditions?.some((c: any) => c.type === "Ready" && c.status === "True");

export function setCond(o: Obj, type: string, status: "True" | "False", reason?: string, message?: string) {
    o.status = o.status ?? {};
    const conds: any[] = (o.status.conditions = o.status.conditions ?? []);
    const i = conds.findIndex((c) => c.type === type);
    const next = { type, status, ...(reason ? { reason } : {}), ...(message ? { message } : {}) };
    if (i < 0) conds.push(next);
    else conds[i] = next;
}

export function podRequests(p: Obj): { cpu: number; memory: number } {
    let cpu = 0;
    let memory = 0;
    for (const c of p.spec?.containers ?? []) {
        cpu += parseCpu(c.resources?.requests?.cpu);
        memory += parseMem(c.resources?.requests?.memory);
    }
    return { cpu, memory };
}

export const nodeAlloc = (n: Obj) => ({
    cpu: parseCpu(n.status.allocatable.cpu),
    memory: parseMem(n.status.allocatable.memory),
    pods: Number(n.status.allocatable.pods),
});

/** Pods that count against a node: bound to it and not finished. */
export const podsOn = (c: Cluster, node: Obj) => c.list("Pod").filter((p) => p.spec?.nodeName === node.metadata.name);

export function nodeUsage(c: Cluster, node: Obj) {
    let cpu = 0;
    let memory = 0;
    const pods = podsOn(c, node).filter((p) => !podFinished(p));
    for (const p of pods) {
        const r = podRequests(p);
        cpu += r.cpu;
        memory += r.memory;
    }
    return { cpu, memory, pods: pods.length };
}

/** Completed or failed pods (Jobs) stay listed but don't use their node any more. */
export const podFinished = (p: Obj) => p.status?.phase === "Succeeded" || p.status?.phase === "Failed";

const RESOURCE_REASONS = ["Too many pods", "Insufficient cpu", "Insufficient memory"];

export const isDaemonPod = (p: Obj) => !!p.metadata.ownerReferences?.some((r) => r.kind === "DaemonSet");

function tolerates(pod: Obj, taint: any): boolean {
    if (isDaemonPod(pod)) return true;
    return (pod.spec?.tolerations ?? []).some(
        (t: any) =>
            (!t.effect || t.effect === taint.effect) &&
            (t.operator === "Exists" ? !t.key || t.key === taint.key : t.key === taint.key && (t.value ?? "") === (taint.value ?? ""))
    );
}

/** Can this pod run on this node? Returns null when yes, or the reason it can't. */
export function podFitsNode(c: Cluster, pod: Obj, node: Obj, extra = { cpu: 0, memory: 0, pods: 0 }): string | null {
    if (!nodeReady(node)) return "node(s) had untolerated taint {node.kubernetes.io/not-ready: }";
    if (node.spec?.unschedulable && !isDaemonPod(pod)) return "node(s) were unschedulable";
    for (const t of node.spec?.taints ?? []) {
        if ((t.effect === "NoSchedule" || t.effect === "NoExecute") && !tolerates(pod, t)) {
            return `node(s) had untolerated taint {${t.key}: ${t.value ?? ""}}`;
        }
    }
    for (const [k, v] of Object.entries(pod.spec?.nodeSelector ?? {})) {
        if (node.metadata.labels?.[k] !== v) return "node(s) didn't match Pod's node affinity/selector";
    }
    if (!nodeAffinityOk(pod, node)) return "node(s) didn't match Pod's node affinity/selector";
    const vol = volumeFitsNode(c, pod, node);
    if (vol) return vol;
    const u = nodeUsage(c, node);
    const a = nodeAlloc(node);
    const r = podRequests(pod);
    if (u.pods + extra.pods + 1 > a.pods) return "Too many pods";
    if (u.cpu + extra.cpu + r.cpu > a.cpu) return "Insufficient cpu";
    if (u.memory + extra.memory + r.memory > a.memory) return "Insufficient memory";
    return null;
}

const sortKeys = (v: any): any =>
    Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;

export const templateHash = (tpl: any) => hashString(JSON.stringify(sortKeys(tpl)), 10);

export function deploymentPods(c: Cluster, d: Obj): Obj[] {
    return c.ownedBy(d, "ReplicaSet").flatMap((rs) => c.ownedBy(rs, "Pod")).filter(podActive);
}

export const deploymentReady = (c: Cluster, ns: string, name: string) => (c.get("Deployment", ns, name)?.status?.readyReplicas ?? 0) >= 1;
/** Controllers like metrics-server or the ALB controller work from whichever namespace they were installed into. */
export const anyDeploymentReady = (c: Cluster, name: string) => c.list("Deployment").some((d) => d.metadata.name === name && (d.status?.readyReplicas ?? 0) >= 1);

export const revisionOf = (rs: Obj) => Number(rs.metadata.annotations?.["deployment.kubernetes.io/revision"] ?? 0);

// ---------- orchestration ----------
export function runControllers(c: Cluster) {
    namespaceController(c);
    garbageCollector(c);
    controlPlaneController(c);
    nodegroupController(c);
    nodeLifecycle(c);
    deploymentController(c);
    replicaSetController(c);
    daemonSetController(c);
    statefulSetController(c);
    cronJobController(c);
    jobController(c);
    hpaController(c);
    karpenter(c);
    scheduler(c);
    volumeController(c);
    kubelet(c);
    serviceController(c);
    ingressController(c);
    updateStatuses(c);
}

// ---------- namespaces and garbage collection ----------
function namespaceController(c: Cluster) {
    for (const ns of c.list("Namespace")) {
        if (ns.metadata.deletionTimestamp) {
            if (!c.objs.some((o) => o !== ns && o.metadata.namespace === ns.metadata.name)) {
                c.objs = c.objs.filter((o) => o !== ns);
                c.changed = true;
            }
        } else if (!c.get("ServiceAccount", ns.metadata.name, "default")) {
            c.create({ apiVersion: "v1", kind: "ServiceAccount", metadata: { name: "default", namespace: ns.metadata.name } as any });
        }
    }
}

function garbageCollector(c: Cluster) {
    for (const o of [...c.objs]) {
        const owners = o.metadata.ownerReferences;
        if (!owners?.length || o.metadata.deletionTimestamp) continue;
        if (owners.every((r) => !c.byUid(r.uid) || c.byUid(r.uid)?.metadata.deletionTimestamp)) c.remove(o);
    }
}

// ---------- nodes ----------
function nodeLifecycle(c: Cluster) {
    for (const n of c.list("Node")) {
        if (!nodeReady(n) && c.now >= n.status._readyAt) {
            setCond(n, "Ready", "True", "KubeletReady", "kubelet is posting ready status");
            c.event(n, "Normal", "NodeReady", `Node ${n.metadata.name} status is now: NodeReady`, "node-controller");
            c.changed = true;
        }
        // NoExecute taints evict pods that don't tolerate them, right away (PodDisruptionBudgets don't apply)
        for (const t of (n.spec?.taints ?? []).filter((x: any) => x.effect === "NoExecute")) {
            for (const p of podsOn(c, n)) {
                if (!podActive(p) || tolerates(p, t)) continue;
                c.event(p, "Normal", "TaintManagerEviction", `Marking for deletion Pod ${p.metadata.namespace}/${p.metadata.name}`, "taint-eviction-controller");
                c.remove(p);
                c.memo.noExecuteEvictions = (c.memo.noExecuteEvictions ?? 0) + 1;
            }
        }
        if (n.status._evicting) {
            // keep evicting, like kubectl drain retrying every 5 seconds
            evictFrom(c, n);
            const left = podsOn(c, n).filter((p) => !isDaemonPod(p));
            if (left.length === 0) {
                if (n.status._draining) deleteNodeAndClaim(c, n);
                else {
                    n.status._evicting = false;
                    c.counters.drains = (c.counters.drains ?? 0) + 1;
                    c.event(n, "Normal", "Drained", `Node ${n.metadata.name} drained: all pods evicted`, "kubectl");
                }
                c.changed = true;
            }
        }
    }
}

// ---------- evictions and PodDisruptionBudgets ----------
/** How many more pods the PDB lets go right now. */
export function disruptionsAllowed(c: Cluster, pdb: Obj): { allowed: number; healthy: number; desired: number; expected: number } {
    const pods = c.list("Pod", pdb.metadata.namespace).filter((p) => podActive(p) && matchSelector(pdb.spec.selector, p.metadata.labels));
    const expected = pods.length;
    const healthy = pods.filter(podReady).length;
    if (pdb.spec.minAvailable !== undefined) {
        const desired = intOrPercent(pdb.spec.minAvailable, expected, true);
        return { allowed: Math.max(0, healthy - desired), healthy, desired, expected };
    }
    const maxU = intOrPercent(pdb.spec.maxUnavailable, expected, true);
    return { allowed: Math.max(0, maxU - (expected - healthy)), healthy, desired: Math.max(0, expected - maxU), expected };
}

/** The PDB that blocks evicting this pod, if any. Pods that aren't ready can always be evicted. */
export function pdbBlocking(c: Cluster, pod: Obj): Obj | undefined {
    if (!podReady(pod)) return undefined;
    return c.list("PodDisruptionBudget", pod.metadata.namespace).find((b) => matchSelector(b.spec.selector, pod.metadata.labels) && disruptionsAllowed(c, b).allowed <= 0);
}

/** Evict every pod on the node that the PDBs allow. Returns the pods still blocked. */
export function evictFrom(c: Cluster, node: Obj): { evicted: Obj[]; blocked: { pod: Obj; pdb: Obj }[] } {
    const evicted: Obj[] = [];
    const blocked: { pod: Obj; pdb: Obj }[] = [];
    for (const p of podsOn(c, node)) {
        if (isDaemonPod(p) || !podActive(p)) continue;
        const pdb = pdbBlocking(c, p);
        if (pdb) {
            blocked.push({ pod: p, pdb });
            continue;
        }
        c.event(p, "Normal", "Evicted", `Evicted from node ${node.metadata.name}`, "eviction-api");
        c.remove(p);
        evicted.push(p);
    }
    return { evicted, blocked };
}

/** Begin graceful removal of a node: no new pods, existing pods are evicted (respecting PDBs), then the node goes away. */
export function startDraining(c: Cluster, node: Obj, taint?: any) {
    node.spec.unschedulable = true;
    if (taint) node.spec.taints = [...(node.spec.taints ?? []), taint];
    node.status._draining = true;
    node.status._evicting = true;
    evictFrom(c, node);
    c.changed = true;
}

function controlPlaneController(c: Cluster) {
    const cp = c.controlPlane;
    if (cp.status === "UPDATING" && c.now >= (cp.readyAt ?? 0)) {
        c.k8sVersion = cp.target!;
        c.controlPlane = { status: "ACTIVE" };
        c.changed = true;
    }
}

function nodegroupController(c: Cluster) {
    const ng = c.nodegroup;
    const mine = c.list("Node").filter((n) => n.metadata.labels?.["eks.amazonaws.com/nodegroup"] === ng.name && !n.status._draining);
    const outdated = mine.filter((n) => kubeletMinorOf(n) !== minor(ng.version));
    if (outdated.length) {
        // Rolling update: add one new node (surge), and once it's Ready, drain the oldest outdated node
        const booting = mine.some((n) => !nodeReady(n));
        const draining = c.list("Node").some((n) => n.metadata.labels?.["eks.amazonaws.com/nodegroup"] === ng.name && n.status._draining);
        if (mine.length <= ng.desired && !booting && !draining) {
            const n = c.addGroupNode();
            c.event(n, "Normal", "NodegroupUpdate", `Launched ${ng.version} node for nodegroup ${ng.name} rolling update`, "eks");
        } else if (mine.length > ng.desired && !booting && !draining) {
            const old = [...outdated].sort((a, b) => a.metadata.creationTimestamp - b.metadata.creationTimestamp)[0];
            c.event(old, "Normal", "NodegroupUpdate", `Draining outdated node (kubelet ${old.status.nodeInfo.kubeletVersion}) for nodegroup ${ng.name} rolling update`, "eks");
            startDraining(c, old);
        }
        return;
    }
    for (let i = mine.length; i < ng.desired; i++) c.addGroupNode();
    if (mine.length > ng.desired) {
        // AWS removes the emptiest nodes first and drains them before termination
        const victims = [...mine].sort((a, b) => podsOn(c, a).length - podsOn(c, b).length).slice(0, mine.length - ng.desired);
        for (const v of victims) startDraining(c, v);
    }
}

// ---------- workloads ----------
function intOrPercent(v: any, total: number, roundUp: boolean): number {
    if (typeof v === "string" && v.endsWith("%")) {
        const x = (total * Number(v.slice(0, -1))) / 100;
        return roundUp ? Math.ceil(x) : Math.floor(x);
    }
    return Number(v ?? 0);
}

function scaleRs(c: Cluster, d: Obj, rs: Obj, to: number) {
    const from = rs.spec.replicas;
    if (from === to) return;
    rs.spec.replicas = to;
    rs.metadata.annotations = { ...rs.metadata.annotations, "deployment.kubernetes.io/desired-replicas": String(d.spec.replicas) };
    c.event(d, "Normal", "ScalingReplicaSet", `Scaled ${to > from ? "up" : "down"} replica set ${rs.metadata.name} to ${to} from ${from}`, "deployment-controller");
    c.changed = true;
}

function deploymentController(c: Cluster) {
    for (const d of c.list("Deployment")) {
        if (d.metadata.deletionTimestamp) continue;
        const ns = d.metadata.namespace!;
        const rss = c.ownedBy(d, "ReplicaSet");
        const tpl = d.spec.template;
        const hash = templateHash(tpl);
        const maxRev = Math.max(0, ...rss.map(revisionOf));
        let rs = rss.find((r) => r.metadata.labels?.["pod-template-hash"] === hash);
        if (!rs) {
            rs = c.create({
                apiVersion: "apps/v1",
                kind: "ReplicaSet",
                metadata: {
                    name: `${d.metadata.name}-${hash}`,
                    namespace: ns,
                    labels: { ...(tpl.metadata?.labels ?? {}), "pod-template-hash": hash },
                    annotations: { "deployment.kubernetes.io/revision": String(maxRev + 1), "deployment.kubernetes.io/desired-replicas": String(d.spec.replicas) },
                    ownerReferences: [{ apiVersion: "apps/v1", kind: "Deployment", name: d.metadata.name, uid: d.metadata.uid, controller: true }],
                } as any,
                spec: {
                    replicas: 0,
                    selector: { matchLabels: { ...(d.spec.selector.matchLabels ?? {}), "pod-template-hash": hash } },
                    template: { metadata: { labels: { ...(tpl.metadata?.labels ?? {}), "pod-template-hash": hash } }, spec: clone(tpl.spec) },
                },
            });
            rss.push(rs);
        } else if (revisionOf(rs) < maxRev) {
            // Going back to an older template: that ReplicaSet becomes the newest revision (this is how rollback works)
            rs.metadata.annotations = { ...rs.metadata.annotations, "deployment.kubernetes.io/revision": String(maxRev + 1) };
            c.event(d, "Normal", "DeploymentRollback", `Rolled back deployment "${d.metadata.name}" to revision ${revisionOf(rs)}`, "deployment-controller");
            c.changed = true;
        }
        const old = rss.filter((r) => r !== rs).sort((a, b) => revisionOf(a) - revisionOf(b));
        const desired = d.spec.replicas as number;
        const ru = d.spec.strategy?.rollingUpdate ?? {};
        const surge = intOrPercent(ru.maxSurge ?? "25%", desired, true);
        let unavail = intOrPercent(ru.maxUnavailable ?? "25%", desired, false);
        if (surge === 0 && unavail === 0) unavail = 1;

        if (d.spec.paused) continue;
        // Old pods that never became healthy (a failed earlier rollout) are cleaned up first
        for (const r of old) {
            const unhealthy = r.spec.replicas - (r.status?.readyReplicas ?? 0);
            if (unhealthy > 0 && r.spec.replicas > 0) scaleRs(c, d, r, r.spec.replicas - unhealthy);
        }
        const oldTotal = old.reduce((n, r) => n + r.spec.replicas, 0);
        if (oldTotal === 0) {
            scaleRs(c, d, rs, desired);
        } else {
            const total = oldTotal + rs.spec.replicas;
            const add = Math.max(0, Math.min(desired + surge - total, desired - rs.spec.replicas));
            if (rs.spec.replicas > desired) scaleRs(c, d, rs, desired);
            else if (add > 0) scaleRs(c, d, rs, rs.spec.replicas + add);
            // scale old ReplicaSets down only as far as availability allows
            const ready = rss.reduce((n, r) => n + (r.status?.readyReplicas ?? 0), 0);
            let down = ready - (desired - unavail);
            for (const r of old) {
                if (down <= 0) break;
                const n = Math.min(r.spec.replicas, down);
                if (n > 0) {
                    scaleRs(c, d, r, r.spec.replicas - n);
                    down -= n;
                }
            }
        }
        // Keep a limited history of old ReplicaSets for rollback
        const idle = old.filter((r) => r.spec.replicas === 0 && c.ownedBy(r, "Pod").length === 0).sort((a, b) => revisionOf(a) - revisionOf(b));
        const limit = d.spec.revisionHistoryLimit ?? 10;
        for (const r of idle.slice(0, Math.max(0, idle.length - limit))) c.remove(r);
    }
}

function replicaSetController(c: Cluster) {
    for (const rs of c.list("ReplicaSet")) {
        if (rs.metadata.deletionTimestamp) continue;
        const pods = c.ownedBy(rs, "Pod").filter(podActive);
        const diff = rs.spec.replicas - pods.length;
        if (diff > 0) {
            for (let i = 0; i < diff; i++) {
                let created: Obj;
                try {
                    created = c.create({
                    apiVersion: "v1",
                    kind: "Pod",
                    metadata: {
                        name: `${rs.metadata.name}-${c.rand(5)}`,
                        namespace: rs.metadata.namespace,
                        labels: { ...(rs.spec.template.metadata?.labels ?? {}) },
                        annotations: { ...(rs.spec.template.metadata?.annotations ?? {}) },
                        ownerReferences: [{ apiVersion: "apps/v1", kind: "ReplicaSet", name: rs.metadata.name, uid: rs.metadata.uid, controller: true }],
                    } as any,
                    spec: clone(rs.spec.template.spec),
                });
                } catch (e) {
                    // e.g. a ResourceQuota refused it: report it on the ReplicaSet and try again next time
                    if (!(e instanceof KubeError)) throw e;
                    c.event(rs, "Warning", "FailedCreate", `Error creating: ${e.message.replace(/pods "[^"]+"/, `pods "${rs.metadata.name}-"`)}`, "replicaset-controller");
                    break;
                }
                c.event(rs, "Normal", "SuccessfulCreate", `Created pod: ${created.metadata.name}`, "replicaset-controller");
            }
        } else if (diff < 0) {
            const victims = [...pods]
                .sort((a, b) => Number(!!a.spec.nodeName) - Number(!!b.spec.nodeName) || Number(podReady(a)) - Number(podReady(b)) || b.metadata.creationTimestamp - a.metadata.creationTimestamp)
                .slice(0, -diff);
            for (const v of victims) {
                if (!v.spec.nodeName) c.objs = c.objs.filter((o) => o !== v);
                else c.remove(v);
            }
            c.event(rs, "Normal", "SuccessfulDelete", `Deleted pod: ${victims[0].metadata.name}`, "replicaset-controller");
            c.changed = true;
        }
    }
}

function daemonSetController(c: Cluster) {
    for (const ds of c.list("DaemonSet")) {
        const rev = templateHash(ds.spec.template);
        // Rolling update: replace one outdated pod at a time (maxUnavailable 1)
        const all = c.ownedBy(ds, "Pod");
        if (!all.some((p) => p.metadata.deletionTimestamp || !podReady(p))) {
            const old = all.find((p) => p.metadata.labels?.["controller-revision-hash"] !== rev);
            if (old) {
                c.remove(old);
                c.event(ds, "Normal", "SuccessfulDelete", `Deleted pod: ${old.metadata.name}`, "daemonset-controller");
            }
        }
        const pods = all.filter(podActive);
        for (const n of c.list("Node")) {
            if (n.status._draining) continue;
            if (pods.some((p) => p.spec.nodeName === n.metadata.name)) continue;
            c.create({
                apiVersion: "v1",
                kind: "Pod",
                metadata: {
                    name: `${ds.metadata.name}-${c.rand(5)}`,
                    namespace: ds.metadata.namespace,
                    labels: { ...(ds.spec.template.metadata?.labels ?? {}), "controller-revision-hash": rev },
                    ownerReferences: [{ apiVersion: "apps/v1", kind: "DaemonSet", name: ds.metadata.name, uid: ds.metadata.uid, controller: true }],
                } as any,
                spec: { ...clone(ds.spec.template.spec), nodeName: n.metadata.name },
            });
        }
    }
}

// ---------- autoscaling (HPA) ----------
const DEMAND = { low: 1, normal: 2, high: 20 } as const;

function hpaController(c: Cluster) {
    for (const h of c.list("HorizontalPodAutoscaler")) {
        const ns = h.metadata.namespace!;
        const ref = h.spec.scaleTargetRef;
        const d = ref.kind === "Deployment" ? c.get("Deployment", ns, ref.name) : undefined;
        h.status = h.status ?? {};
        if (!d) {
            setCond(h, "AbleToScale", "False", "FailedGetScale", `the HPA controller was unable to get the target's current scale: deployments.apps "${ref.name}" not found`);
            h.status.currentMetrics = null;
            continue;
        }
        const target = h.spec.metrics?.find((m: any) => m.resource?.name === "cpu")?.resource?.target?.averageUtilization ?? 80;
        h.status.currentReplicas = d.status?.replicas ?? 0;
        h.status.desiredReplicas = d.spec.replicas;
        h.status._target = target;
        const pods = deploymentPods(c, d);
        const ready = pods.filter(podReady);
        if (!anyDeploymentReady(c, "metrics-server")) {
            h.status.currentCPU = null;
            setCond(h, "ScalingActive", "False", "FailedGetResourceMetric", "the HPA was unable to compute the replica count: failed to get cpu utilization: unable to get metrics for resource cpu: unable to fetch metrics from resource metrics API: the server could not find the requested resource (get pods.metrics.k8s.io)");
            continue;
        }
        const noReq = d.spec.template.spec.containers.find((x: any) => !x.resources?.requests?.cpu);
        if (noReq) {
            h.status.currentCPU = null;
            setCond(h, "ScalingActive", "False", "FailedGetResourceMetric", `the HPA was unable to compute the replica count: failed to get cpu utilization: missing request for cpu in container ${noReq.name} of Pod ${pods[0]?.metadata.name ?? d.metadata.name}`);
            continue;
        }
        if (ready.length === 0) {
            h.status.currentCPU = null;
            continue;
        }
        setCond(h, "ScalingActive", "True", "ValidMetricFound", "the HPA was able to successfully calculate a replica count from cpu resource utilization (percentage of request)");
        const demand = DEMAND[c.traffic[`${ns}/${d.metadata.name}`] ?? "normal"];
        const util = Math.round((demand * target) / ready.length);
        h.status.currentCPU = util;
        const ratio = util / target;
        let want = Math.abs(ratio - 1) <= 0.1 ? d.spec.replicas : Math.ceil(ready.length * ratio);
        want = Math.max(h.spec.minReplicas, Math.min(h.spec.maxReplicas, want));
        const cur = d.spec.replicas as number;
        const since = c.now - (h.status._lastScale ?? -1e9);
        if (want > cur) want = Math.min(want, Math.max(cur * 2, cur + 4), h.spec.maxReplicas);
        if (want < cur && since < 3 * TICK_SECONDS) want = cur; // wait a little before scaling down
        if (want !== cur) {
            c.update("Deployment", ns, d.metadata.name, (x) => (x.spec.replicas = want));
            h.status._lastScale = c.now;
            h.status.desiredReplicas = want;
            c.event(h, "Normal", "SuccessfulRescale", `New size: ${want}; reason: cpu resource utilization (percentage of request) ${want > cur ? "above" : "below"} target`, "horizontal-pod-autoscaler");
        }
    }
}

// ---------- scheduler ----------
function scheduler(c: Cluster) {
    const nodes = c.list("Node");
    const pending = c
        .list("Pod")
        .filter((p) => !p.spec.nodeName && podActive(p))
        // like the real scheduling queue: higher priority first, then oldest first
        .sort((a, b) => Number(isCritical(b)) - Number(isCritical(a)) || a.metadata.creationTimestamp - b.metadata.creationTimestamp);
    for (const pod of pending) {
        const volProblem = podVolumeProblem(c, pod);
        if (volProblem) {
            const msg = `0/${nodes.length} nodes are available: ${volProblem}. preemption: 0/${nodes.length} nodes are available: ${nodes.length} Preemption is not helpful for scheduling.`;
            const first = !pod.status._unsched;
            pod.status._unsched = { reasons: {}, volume: true };
            setCond(pod, "PodScheduled", "False", "Unschedulable", msg);
            c.event(pod, "Warning", "FailedScheduling", msg, "default-scheduler");
            if (first) c.changed = true;
            continue;
        }
        const reasons: Record<string, number> = {};
        let best: { n: Obj; score: number } | null = null;
        // Topology domains are the nodes the pod may use at all (full nodes still count as a domain)
        const candidates = hasTopologyRules(pod) ? nodes.filter((n) => { const w = podFitsNode(c, pod, n); return w === null || RESOURCE_REASONS.includes(w); }) : nodes;
        for (const n of nodes) {
            const why = podFitsNode(c, pod, n) ?? (hasTopologyRules(pod) ? topologyFits(c, pod, n, candidates) : null);
            if (why) {
                reasons[why] = (reasons[why] ?? 0) + 1;
                continue;
            }
            const u = nodeUsage(c, n);
            const a = nodeAlloc(n);
            // prefer the emptiest node, and spread pods of the same app across nodes
            const owner = pod.metadata.ownerReferences?.[0]?.uid;
            const siblings = owner ? podsOn(c, n).filter((x) => x.metadata.ownerReferences?.[0]?.uid === owner).length : 0;
            const score = (a.cpu - u.cpu) / a.cpu + (a.memory - u.memory) / a.memory - siblings * 0.2;
            if (!best || score > best.score) best = { n, score };
        }
        if (best) {
            pod.spec.nodeName = best.n.metadata.name;
            pod.status.hostIP = best.n.status.addresses[0].address;
            pod.status.podIP = c.nextPodIp();
            pod.status._stage = undefined;
            pod.status._unsched = undefined;
            pod.status._preempting = undefined;
            setCond(pod, "PodScheduled", "True");
            markSelectedNode(c, pod, best.n);
            c.event(pod, "Normal", "Scheduled", `Successfully assigned ${pod.metadata.namespace}/${pod.metadata.name} to ${best.n.metadata.name}`, "default-scheduler");
            c.changed = true;
        } else if (isCritical(pod) && preempt(c, pod, nodes)) {
            continue;
        } else {
            const parts = Object.entries(reasons).map(([r, k]) => (r.startsWith("node(s)") ? `${k} ${r}` : `${k} ${r}`));
            const msg = `0/${nodes.length} nodes are available: ${parts.join(", ")}.${Object.keys(reasons).some((r) => r.startsWith("Insufficient") || r === "Too many pods") ? " preemption: 0/" + nodes.length + " nodes are available: " + nodes.length + " No preemption victims found for incoming pod." : ""}`;
            if (nodes.length === 0) {
                pod.status._unsched = { reasons: {} };
            } else {
                const first = !pod.status._unsched;
                pod.status._unsched = { reasons };
                setCond(pod, "PodScheduled", "False", "Unschedulable", msg);
                c.event(pod, "Warning", "FailedScheduling", msg, "default-scheduler");
                if (first) c.changed = true;
            }
        }
    }
}

const isCritical = (p: Obj) => /^system-(cluster|node)-critical$/.test(p.spec?.priorityClassName ?? "");

/** Make room for a critical pod by evicting normal pods from one node (newest first), like real preemption. */
function preempt(c: Cluster, pod: Obj, nodes: Obj[]): boolean {
    if (pod.status._preempting) return true;
    for (const n of nodes) {
        const victims = podsOn(c, n)
            .filter((x) => podActive(x) && !isDaemonPod(x) && !isCritical(x))
            .sort((a, b) => b.metadata.creationTimestamp - a.metadata.creationTimestamp);
        const freed = { cpu: 0, memory: 0, pods: 0 };
        const chosen: Obj[] = [];
        for (const v of victims) {
            if (podFitsNode(c, pod, n, { cpu: -freed.cpu, memory: -freed.memory, pods: -freed.pods }) === null) break;
            const r = podRequests(v);
            freed.cpu += r.cpu;
            freed.memory += r.memory;
            freed.pods++;
            chosen.push(v);
        }
        if (chosen.length && podFitsNode(c, pod, n, { cpu: -freed.cpu, memory: -freed.memory, pods: -freed.pods }) === null) {
            for (const v of chosen) {
                c.event(v, "Normal", "Preempted", `Preempted by pod ${pod.metadata.uid.slice(0, 8)} on node ${n.metadata.name}`, "default-scheduler");
                c.remove(v);
            }
            pod.status._preempting = true;
            c.event(pod, "Normal", "Preempting", `Evicting ${chosen.length} lower-priority pod(s) on ${n.metadata.name} to make room (priorityClassName ${pod.spec.priorityClassName})`, "default-scheduler");
            c.changed = true;
            return true;
        }
    }
    return false;
}

// ---------- kubelet: starts containers on each node ----------
function kubelet(c: Cluster) {
    for (const pod of c.list("Pod")) {
        const node = pod.spec.nodeName;
        if (!node) continue;
        const st = pod.status;
        if (pod.metadata.deletionTimestamp) {
            // graceful shutdown takes one tick
            if (c.now > pod.metadata.deletionTimestamp) {
                c.objs = c.objs.filter((o) => o !== pod);
                c.changed = true;
            }
            continue;
        }
        if (!c.get("Node", undefined, node)) {
            c.objs = c.objs.filter((o) => o !== pod);
            c.changed = true;
            continue;
        }
        const container = pod.spec.containers[0];
        const stage: string | undefined = st._stage;
        if (stage === "done") continue;
        if ((!stage || stage === "creating") && volumesReady(c, pod)) {
            st.reason = "ContainerCreating";
            continue;
        }
        if (!stage) {
            st._stage = "creating";
            st.reason = "ContainerCreating";
            st.startTime = c.now;
            c.event(pod, "Normal", "Pulling", `Pulling image "${container.image}"`);
            c.changed = true;
        } else if (stage === "creating") {
            const img = checkImage(container.image);
            if (!img.ok) {
                st._stage = "errpull";
                st.reason = "ErrImagePull";
                st._pullError = img.error;
                c.event(pod, "Warning", "Failed", `Failed to pull image "${container.image}": ${img.error}`);
                c.event(pod, "Warning", "Failed", "Error: ErrImagePull");
            } else if (img.app.memMi !== undefined && container.resources?.limits?.memory && parseMem(container.resources.limits.memory) < img.app.memMi) {
                // The app uses more memory than its limit: the kernel kills it
                st._stage = "crash";
                st.phase = "Running";
                st.reason = "OOMKilled";
                st._lastReason = "OOMKilled";
                st.restartCount = 1;
                st._exit = 137;
                setCond(pod, "Ready", "False", "ContainersNotReady");
                c.event(pod, "Normal", "Pulled", `Successfully pulled image "${container.image}"`);
                c.event(pod, "Normal", "Started", `Started container ${container.name}`);
            } else if (img.behavior === "ok" || (img.behavior === "exits" && (container.command?.length || container.args?.length))) {
                startContainer(c, pod);
                c.event(pod, "Normal", "Pulled", `Successfully pulled image "${container.image}"`);
                c.event(pod, "Normal", "Created", `Created container ${container.name}`);
                c.event(pod, "Normal", "Started", `Started container ${container.name}`);
            } else {
                st._stage = "crash";
                st.phase = "Running";
                st.reason = "Error";
                st.restartCount = 1;
                st._exit = img.behavior === "exits" ? 0 : 1;
                st._lastReason = st._exit === 0 ? "Completed" : "Error";
                setCond(pod, "Ready", "False", "ContainersNotReady");
                c.event(pod, "Normal", "Started", `Started container ${container.name}`);
            }
            c.changed = true;
        } else if (stage === "errpull") {
            st._stage = "backoff";
            st.reason = "ImagePullBackOff";
            c.event(pod, "Normal", "BackOff", `Back-off pulling image "${container.image}"`);
            c.changed = true;
        } else if (stage === "crash") {
            st._stage = "crashloop";
            st.reason = "CrashLoopBackOff";
            c.event(pod, "Warning", "BackOff", `Back-off restarting failed container ${container.name} in pod ${pod.metadata.name}`);
            c.changed = true;
        } else if (stage === "crashloop" && Math.floor(c.now / TICK_SECONDS) % 4 === 0) {
            st.restartCount = (st.restartCount ?? 1) + 1; // restarts keep happening, but nothing about the picture changes
        } else if (stage === "running") {
            if (st._exitAt !== undefined && c.now >= st._exitAt) finishContainer(c, pod, st._planExit ?? 0);
            else runProbes(c, pod);
        }
    }
}

/** The container process starts (first time or after a restart). */
function startContainer(c: Cluster, pod: Obj) {
    const st = pod.status;
    const container = pod.spec.containers[0];
    st._stage = "running";
    st.phase = "Running";
    st.reason = undefined;
    st._startedAt = c.now;
    st._readyProbeAt = undefined;
    st._liveProbeAt = undefined;
    st._readyFails = 0;
    st._liveFails = 0;
    st._fs = {}; // a restarted container gets a fresh filesystem (volumes keep their data)
    // A toolbox image runs its command and then exits
    const plan = checkImage(container.image).ok && (checkImage(container.image) as { behavior: string }).behavior === "exits" ? commandPlan(container) : null;
    st._exitAt = plan && !plan.forever ? c.now + Math.max(TICK_SECONDS, plan.seconds) : undefined;
    st._planExit = plan?.exitCode ?? 0;
    // With a readiness probe, the pod only becomes Ready after the probe passes
    if (container.readinessProbe) setCond(pod, "Ready", "False", "ContainersNotReady", "containers with unready status: [" + container.name + "]");
    else setCond(pod, "Ready", "True");
}

/** The container's process ended with this exit code. What happens next depends on restartPolicy. */
function finishContainer(c: Cluster, pod: Obj, code: number) {
    const st = pod.status;
    const policy = pod.spec.restartPolicy ?? "Always";
    st._exit = code;
    st._lastReason = code === 0 ? "Completed" : "Error";
    if (policy === "Never" || (policy === "OnFailure" && code === 0)) {
        st._stage = "done";
        st.phase = code === 0 ? "Succeeded" : "Failed";
        st.reason = code === 0 ? "Completed" : "Error";
        st._exitAt = undefined;
        setCond(pod, "Ready", "False", "PodCompleted");
    } else if (policy === "OnFailure") {
        st.restartCount = (st.restartCount ?? 0) + 1;
        startContainer(c, pod);
    } else {
        // Always: a server that exits is restarted again and again (CrashLoopBackOff)
        st._stage = "crash";
        st.reason = code === 0 ? "Completed" : "Error";
        st.restartCount = (st.restartCount ?? 0) + 1;
        st._exitAt = undefined;
        setCond(pod, "Ready", "False", "ContainersNotReady");
    }
    c.changed = true;
}

function runProbes(c: Cluster, pod: Obj) {
    const st = pod.status;
    const container = pod.spec.containers[0];
    const rp = container.readinessProbe;
    if (rp && probeDue(c, pod, rp, "_readyProbeAt")) {
        st._readyProbeAt = c.now;
        const fail = runProbe(c, pod, rp);
        if (fail === null) {
            st._readyFails = 0;
            if (!podReady(pod)) {
                setCond(pod, "Ready", "True");
                c.changed = true;
            }
        } else {
            st._readyFails = (st._readyFails ?? 0) + 1;
            c.event(pod, "Warning", "Unhealthy", `Readiness probe failed: ${fail}`);
            if (podReady(pod) && st._readyFails >= (rp.failureThreshold ?? 3)) {
                setCond(pod, "Ready", "False", "ContainersNotReady", "containers with unready status: [" + container.name + "]");
                c.changed = true;
            }
        }
    }
    const lp = container.livenessProbe;
    if (lp && probeDue(c, pod, lp, "_liveProbeAt")) {
        st._liveProbeAt = c.now;
        const fail = runProbe(c, pod, lp);
        if (fail === null) st._liveFails = 0;
        else {
            st._liveFails = (st._liveFails ?? 0) + 1;
            c.event(pod, "Warning", "Unhealthy", `Liveness probe failed: ${fail}`);
            if (st._liveFails >= (lp.failureThreshold ?? 3)) {
                c.event(pod, "Normal", "Killing", `Container ${container.name} failed liveness probe, will be restarted`);
                st.restartCount = (st.restartCount ?? 0) + 1;
                st._lastReason = "Error";
                st._exit = 137;
                startContainer(c, pod);
                c.event(pod, "Normal", "Started", `Started container ${container.name}`);
                c.changed = true;
            }
        }
    }
}

// ---------- services, load balancers, ingress ----------
export function endpointsFor(c: Cluster, svc: Obj): { ready: Obj[]; notReady: Obj[] } {
    const sel = svc.spec.selector;
    if (!sel || Object.keys(sel).length === 0) return { ready: [], notReady: [] };
    const pods = c.list("Pod", svc.metadata.namespace).filter(
        (p) => podActive(p) && p.status.podIP && Object.entries(sel).every(([k, v]) => p.metadata.labels?.[k] === v)
    );
    return { ready: pods.filter(podReady), notReady: pods.filter((p) => !podReady(p)) };
}

function serviceController(c: Cluster) {
    for (const s of c.list("Service")) {
        if (s.spec.type !== "LoadBalancer") continue;
        s.status = s.status ?? {};
        if (s.status.loadBalancer?.ingress) continue;
        if (s.status._lbAt === undefined) {
            s.status._lbAt = c.now + 2 * TICK_SECONDS;
            c.event(s, "Normal", "EnsuringLoadBalancer", "Ensuring load balancer", "service-controller");
            c.changed = true;
        } else if (c.now >= s.status._lbAt) {
            s.status.loadBalancer = { ingress: [{ hostname: `a${c.rand(31)}-${100000000 + Math.floor(c.rng() * 899999999)}.us-east-1.elb.amazonaws.com` }] };
            c.event(s, "Normal", "EnsuredLoadBalancer", "Ensured load balancer", "service-controller");
            c.changed = true;
        }
    }
}

export const ingressClassOf = (i: Obj) => i.spec?.ingressClassName ?? i.metadata.annotations?.["kubernetes.io/ingress.class"];

function ingressController(c: Cluster) {
    const controllerUp = anyDeploymentReady(c, "aws-load-balancer-controller");
    for (const ing of c.list("Ingress")) {
        if (!controllerUp || ingressClassOf(ing) !== "alb") continue;
        ing.status = ing.status ?? {};
        const backends: string[] = [
            ...(ing.spec.rules ?? []).flatMap((r: any) => (r.http?.paths ?? []).map((p: any) => p.backend.service.name)),
            ...(ing.spec.defaultBackend?.service?.name ? [ing.spec.defaultBackend.service.name] : []),
        ];
        const missing = backends.find((b) => !c.get("Service", ing.metadata.namespace, b));
        if (missing) {
            if (ing.status.loadBalancer) continue;
            c.event(ing, "Warning", "FailedDeployModel", `Failed deploy model due to couldn't find backend service: Service "${missing}" not found`, "ingress");
            continue;
        }
        if (ing.status.loadBalancer?.ingress) continue;
        if (ing.status._albAt === undefined) {
            ing.status._albAt = c.now + 2 * TICK_SECONDS;
            c.changed = true;
        } else if (c.now >= ing.status._albAt) {
            ing.status.loadBalancer = {
                ingress: [{ hostname: `k8s-${ing.metadata.namespace}-${ing.metadata.name}-${hashString(ing.metadata.uid, 10)}-${100000000 + Math.floor(c.rng() * 899999999)}.us-east-1.elb.amazonaws.com` }],
            };
            c.event(ing, "Normal", "SuccessfullyReconciled", "Successfully reconciled", "ingress");
            c.changed = true;
        }
    }
}

// ---------- status fields ----------
function updateStatuses(c: Cluster) {
    for (const rs of c.list("ReplicaSet")) {
        const pods = c.ownedBy(rs, "Pod").filter(podActive);
        rs.status = { replicas: pods.length, readyReplicas: pods.filter(podReady).length, availableReplicas: pods.filter(podReady).length };
    }
    for (const d of c.list("Deployment")) {
        const rss = c.ownedBy(d, "ReplicaSet");
        const rs = rss.find((r) => r.metadata.labels?.["pod-template-hash"] === templateHash(d.spec.template));
        const total = rss.reduce((n, r) => n + (r.status?.replicas ?? 0), 0);
        const ready = rss.reduce((n, r) => n + (r.status?.readyReplicas ?? 0), 0);
        d.status = {
            ...d.status,
            observedGeneration: d.metadata.generation,
            replicas: total,
            updatedReplicas: rs?.status?.replicas ?? 0,
            readyReplicas: ready,
            availableReplicas: ready,
            unavailableReplicas: Math.max(0, d.spec.replicas - ready),
        };
        setCond(d, "Available", ready >= Math.max(0, d.spec.replicas - 1) && ready > 0 ? "True" : "False", ready > 0 ? "MinimumReplicasAvailable" : "MinimumReplicasUnavailable");
    }
    for (const pdb of c.list("PodDisruptionBudget")) {
        const d = disruptionsAllowed(c, pdb);
        pdb.status = { currentHealthy: d.healthy, desiredHealthy: d.desired, expectedPods: d.expected, disruptionsAllowed: d.allowed };
    }
    for (const q of c.list("ResourceQuota")) {
        const used = quotaUsage(c, q.metadata.namespace!);
        q.status = { hard: { ...q.spec.hard }, used: Object.fromEntries(Object.keys(q.spec.hard).filter((k) => QUOTA_KEYS.includes(k)).map((k) => [k, fmtQuota(k, used[k] ?? 0)])) };
    }
    for (const ds of c.list("DaemonSet")) {
        const pods = c.ownedBy(ds, "Pod").filter(podActive);
        const n = c.list("Node").length;
        ds.status = { desiredNumberScheduled: n, currentNumberScheduled: pods.length, numberReady: pods.filter(podReady).length, numberAvailable: pods.filter(podReady).length };
    }
}
