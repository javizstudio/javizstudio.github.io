/* eslint-disable @typescript-eslint/no-explicit-any */
// The controllers: they compare what you asked for (spec) with what exists, and fix the difference.
// runControllers happens before the kubelet in a tick, runStatus after it.

import type { Cluster } from "./cluster";
import { controllerOf, isFinished, isReady, nodeSelected, podCpu, tolerates } from "./kubelet";
import { BASE_TIME, TICK_SECONDS, clone, cronMatches, hashString, intOrPercent, matchSelector, parseCpu, type Obj } from "./model";

const owns = (owner: Obj, o: Obj) => controllerOf(o)?.uid === owner.metadata.uid;
const ownerRef = (o: Obj) => ({ apiVersion: o.apiVersion, kind: o.kind, name: o.metadata.name, uid: o.metadata.uid, controller: true });
const active = (p: Obj) => !p.metadata.deletionTimestamp && !isFinished(p);

function addPod(c: Cluster, owner: Obj, template: any, name: string, extraLabels: Record<string, string> = {}, extraSpec: Record<string, any> = {}): Obj {
    const pod: Obj = {
        apiVersion: "v1",
        kind: "Pod",
        metadata: {
            name,
            namespace: owner.metadata.namespace,
            uid: c.uid(),
            creationTimestamp: c.now,
            labels: { ...(template.metadata?.labels ?? {}), ...extraLabels },
            annotations: { ...(template.metadata?.annotations ?? {}) },
            ownerReferences: [ownerRef(owner)],
        },
        spec: { ...clone(template.spec), ...extraSpec },
        status: { phase: "Pending" },
    };
    pod.spec.serviceAccountName = pod.spec.serviceAccountName ?? "default";
    c.objs.push(pod);
    c.version++;
    c.event(owner, "Normal", "SuccessfulCreate", `Created pod: ${name}`, `${owner.kind.toLowerCase()}-controller`);
    return pod;
}

const templateHash = (tpl: any): string => {
    const t = clone(tpl);
    if (t.metadata?.labels) delete t.metadata.labels["pod-template-hash"];
    return hashString(JSON.stringify(sortKeys(t)), 9);
};
function sortKeys(v: any): any {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
    return v;
}

// ---------- the order things happen in ----------
export function runControllers(c: Cluster) {
    namespaces(c);
    garbageCollect(c);
    for (const d of c.list("Deployment")) syncDeployment(c, d);
    for (const rs of c.list("ReplicaSet")) syncReplicaSet(c, rs);
    for (const s of c.list("StatefulSet")) syncStatefulSet(c, s);
    for (const d of c.list("DaemonSet")) syncDaemonSet(c, d);
    for (const j of c.list("Job")) syncJob(c, j);
    for (const cj of c.list("CronJob")) syncCronJob(c, cj);
    for (const h of c.list("HorizontalPodAutoscaler")) syncHpa(c, h);
    volumes(c);
}

export function runStatus(c: Cluster) {
    for (const rs of c.list("ReplicaSet")) rsStatus(c, rs);
    for (const d of c.list("Deployment")) deploymentStatus(c, d);
    for (const s of c.list("StatefulSet")) stsStatus(c, s);
    for (const d of c.list("DaemonSet")) dsStatus(c, d);
    for (const j of c.list("Job")) jobStatus(c, j);
    for (const s of c.list("Service")) serviceStatus(c, s);
    for (const i of c.list("Ingress")) ingressStatus(c, i);
}

// ---------- namespaces and garbage collection ----------
function namespaces(c: Cluster) {
    for (const ns of c.list("Namespace")) {
        if (ns.status?.phase === "Terminating") {
            const inside = c.objs.filter((o) => o.metadata.namespace === ns.metadata.name);
            for (const o of inside) if (o.kind === "Pod") c.remove(o);
            for (const o of inside) if (o.kind !== "Pod") c.objs = c.objs.filter((x) => x !== o);
            if (!inside.length) c.objs = c.objs.filter((x) => x !== ns);
        } else if (!c.objs.some((o) => o.kind === "ServiceAccount" && o.metadata.namespace === ns.metadata.name && o.metadata.name === "default")) {
            c.objs.push({ apiVersion: "v1", kind: "ServiceAccount", metadata: { name: "default", namespace: ns.metadata.name, uid: c.uid(), creationTimestamp: c.now } });
        }
    }
}

function garbageCollect(c: Cluster) {
    for (const o of [...c.objs]) {
        const ref = controllerOf(o);
        if (!ref) continue;
        if (!c.byUid(ref.uid)) {
            if (o.kind === "Pod") c.remove(o);
            else c.objs = c.objs.filter((x) => x !== o);
        }
    }
}

// ---------- Deployments ----------
const rsOf = (c: Cluster, d: Obj) => c.list("ReplicaSet", d.metadata.namespace).filter((r) => owns(d, r));
const revisionOf = (rs: Obj) => Number(rs.metadata.annotations?.["deployment.kubernetes.io/revision"] ?? 0);
export const rsAvailable = (rs: Obj) => rs.status?.availableReplicas ?? 0;

export function strategyNumbers(d: Obj): { surge: number; unavailable: number } {
    const ru = d.spec.strategy?.rollingUpdate ?? {};
    const n = d.spec.replicas;
    return { surge: intOrPercent(ru.maxSurge ?? "25%", n, true), unavailable: intOrPercent(ru.maxUnavailable ?? "25%", n, false) };
}

function scaleRs(c: Cluster, d: Obj, rs: Obj, to: number) {
    if (rs.spec.replicas === to) return;
    c.event(d, "Normal", "ScalingReplicaSet", `Scaled ${to > rs.spec.replicas ? "up" : "down"} replica set ${rs.metadata.name} from ${rs.spec.replicas} to ${to}`, "deployment-controller");
    rs.spec.replicas = to;
}

function syncDeployment(c: Cluster, d: Obj) {
    const spec = d.spec;
    const all = rsOf(c, d);
    const hash = templateHash(spec.template);
    let newRs = all.find((r) => templateHash(r.spec.template) === hash);
    const maxRev = Math.max(0, ...all.map(revisionOf));
    const { surge, unavailable } = strategyNumbers(d);
    if (!newRs) {
        const tpl = clone(spec.template);
        tpl.metadata = tpl.metadata ?? {};
        tpl.metadata.labels = { ...(tpl.metadata.labels ?? {}), "pod-template-hash": hash };
        const total = all.reduce((s, r) => s + r.spec.replicas, 0);
        const first = spec.strategy.type === "Recreate" ? 0 : Math.min(spec.replicas, Math.max(0, spec.replicas + surge - total));
        newRs = {
            apiVersion: "apps/v1",
            kind: "ReplicaSet",
            metadata: {
                name: `${d.metadata.name}-${hash}`,
                namespace: d.metadata.namespace,
                uid: c.uid(),
                creationTimestamp: c.now,
                labels: { ...(spec.template.metadata?.labels ?? {}), "pod-template-hash": hash },
                annotations: { "deployment.kubernetes.io/revision": String(maxRev + 1) },
                ownerReferences: [ownerRef(d)],
            },
            spec: { replicas: all.length === 0 ? spec.replicas : first, selector: { matchLabels: { ...(spec.selector.matchLabels ?? {}), "pod-template-hash": hash } }, template: tpl },
            status: {},
        };
        c.objs.push(newRs);
        c.event(d, "Normal", "ScalingReplicaSet", `Scaled up replica set ${newRs.metadata.name} from 0 to ${newRs.spec.replicas}`, "deployment-controller");
        d._minAvail = undefined;
        d._rolloutFrom = all.reduce((s, r) => s + rsAvailable(r), 0);
        d._progressAt = c.now;
        return;
    }
    if (revisionOf(newRs) < maxRev) {
        newRs.metadata.annotations = { ...(newRs.metadata.annotations ?? {}), "deployment.kubernetes.io/revision": String(maxRev + 1) };
        d._minAvail = undefined;
        d._progressAt = c.now;
    }
    const olds = all.filter((r) => r !== newRs).sort((a, b) => a.metadata.creationTimestamp - b.metadata.creationTimestamp || revisionOf(a) - revisionOf(b));
    const oldCount = olds.reduce((s, r) => s + r.spec.replicas, 0);

    if (oldCount === 0) {
        // nothing is rolling: scaling just changes the one live ReplicaSet
        scaleRs(c, d, newRs, spec.replicas);
    } else if (spec.strategy.type === "Recreate") {
        for (const r of olds) scaleRs(c, d, r, 0);
        const stillThere = olds.some((r) => c.pods(d.metadata.namespace).some((p) => owns(r, p)));
        if (!stillThere) scaleRs(c, d, newRs, spec.replicas);
    } else {
        rollRolling(c, d, newRs, olds, surge, unavailable);
    }
    // keep a limited history of old ReplicaSets
    const idle = olds.filter((r) => r.spec.replicas === 0 && !c.pods(d.metadata.namespace).some((p) => owns(r, p)));
    const extra = idle.length - spec.revisionHistoryLimit;
    if (extra > 0) for (const r of idle.slice(0, extra)) c.objs = c.objs.filter((x) => x !== r);
}

/** The rolling update, the way the real Deployment controller does it. One step per sync: first grow the new ReplicaSet, otherwise shrink the old ones. */
function rollRolling(c: Cluster, d: Obj, newRs: Obj, olds: Obj[], surge: number, unavailable: number) {
    const replicas = d.spec.replicas;
    const sum = (list: Obj[], f: (r: Obj) => number) => list.reduce((s, r) => s + f(r), 0);
    const everyRs = [newRs, ...olds];
    // 1. scale the new ReplicaSet up (never past replicas + maxSurge pods in total)
    if (newRs.spec.replicas > replicas) {
        scaleRs(c, d, newRs, replicas);
        return;
    }
    if (newRs.spec.replicas < replicas) {
        const maxTotal = replicas + surge;
        const current = sum(everyRs, (r) => r.spec.replicas);
        if (current < maxTotal) {
            scaleRs(c, d, newRs, newRs.spec.replicas + Math.min(maxTotal - current, replicas - newRs.spec.replicas));
            return;
        }
    }
    // 2. scale old ReplicaSets down (never below replicas - maxUnavailable pods that are available)
    if (sum(olds, (r) => r.spec.replicas) === 0) return;
    const minAvailable = replicas - unavailable;
    const newUnavailable = newRs.spec.replicas - rsAvailable(newRs);
    const maxScaledDown = sum(everyRs, (r) => r.spec.replicas) - minAvailable - newUnavailable;
    if (maxScaledDown <= 0) return;
    let cleaned = 0;
    for (const r of olds) {
        if (cleaned >= maxScaledDown) break;
        if (r.spec.replicas === 0 || r.spec.replicas <= rsAvailable(r)) continue;
        const down = Math.min(r.spec.replicas - rsAvailable(r), maxScaledDown - cleaned);
        scaleRs(c, d, r, r.spec.replicas - down);
        cleaned += down;
    }
    const totalDown = sum(everyRs, rsAvailable) - minAvailable;
    let done = 0;
    for (const r of olds) {
        if (done >= totalDown) break;
        if (r.spec.replicas === 0) continue;
        const down = Math.min(r.spec.replicas, totalDown - done);
        scaleRs(c, d, r, r.spec.replicas - down);
        done += down;
    }
}

function deploymentStatus(c: Cluster, d: Obj) {
    const all = rsOf(c, d);
    const hash = templateHash(d.spec.template);
    const newRs = all.find((r) => templateHash(r.spec.template) === hash);
    const sum = (f: (r: Obj) => number) => all.reduce((s, r) => s + f(r), 0);
    const replicas = sum((r) => r.status?.replicas ?? 0);
    const updated = newRs?.status?.replicas ?? 0;
    const ready = sum((r) => r.status?.readyReplicas ?? 0);
    const available = sum(rsAvailable);
    const want = d.spec.replicas;
    const complete = updated === want && replicas === updated && available === updated && !!newRs && all.every((r) => r === newRs || r.spec.replicas === 0);
    const key = `${updated}/${ready}/${available}/${replicas}`;
    if (d._key !== key) {
        d._key = key;
        d._progressAt = c.now;
    }
    if (!complete) d._minAvail = Math.min(d._minAvail ?? Infinity, available);
    const { unavailable } = strategyNumbers(d);
    const exceeded = !complete && c.now - (d._progressAt ?? c.now) > d.spec.progressDeadlineSeconds;
    d.status = {
        observedGeneration: d.metadata.generation,
        replicas,
        updatedReplicas: updated,
        readyReplicas: ready,
        availableReplicas: available,
        unavailableReplicas: Math.max(0, want - available),
        conditions: [
            { type: "Available", status: available >= want - unavailable ? "True" : "False", reason: available >= want - unavailable ? "MinimumReplicasAvailable" : "MinimumReplicasUnavailable" },
            { type: "Progressing", status: exceeded ? "False" : "True", reason: exceeded ? "ProgressDeadlineExceeded" : complete ? "NewReplicaSetAvailable" : "ReplicaSetUpdated" },
        ],
    };
    d._complete = complete;
}

// ---------- ReplicaSets ----------
function syncReplicaSet(c: Cluster, rs: Obj) {
    const ns = rs.metadata.namespace;
    const sel = rs.spec.selector;
    for (const p of c.pods(ns)) {
        const mine = owns(rs, p);
        const matches = matchSelector(sel, p.metadata.labels ?? {});
        if (mine && !matches) {
            p.metadata.ownerReferences = p.metadata.ownerReferences?.filter((r) => r.uid !== rs.metadata.uid);
            c.event(rs, "Normal", "ReleasedPod", `Pod ${p.metadata.name} no longer matches the selector`, "replicaset-controller");
        } else if (!mine && matches && !controllerOf(p) && active(p)) {
            p.metadata.ownerReferences = [...(p.metadata.ownerReferences ?? []), ownerRef(rs)];
        }
    }
    const mine = c.pods(ns).filter((p) => owns(rs, p) && active(p));
    const diff = rs.spec.replicas - mine.length;
    if (diff > 0) {
        for (let i = 0; i < diff; i++) addPod(c, rs, rs.spec.template, `${rs.metadata.name}-${c.rand(5)}`);
    } else if (diff < 0) {
        const rank = (p: Obj) => (p.spec.nodeName ? 1 : 0) * 4 + (p.status?.phase === "Running" ? 1 : 0) * 2 + (isReady(p) ? 1 : 0);
        const victims = [...mine].sort((a, b) => rank(a) - rank(b) || b.metadata.creationTimestamp - a.metadata.creationTimestamp || a.metadata.name.localeCompare(b.metadata.name)).slice(0, -diff);
        for (const v of victims) {
            c.event(rs, "Normal", "SuccessfulDelete", `Deleted pod: ${v.metadata.name}`, "replicaset-controller");
            c.remove(v);
        }
    }
}

function rsStatus(c: Cluster, rs: Obj) {
    const mine = c.pods(rs.metadata.namespace).filter((p) => owns(rs, p) && active(p));
    const ready = mine.filter(isReady).length;
    rs.status = { replicas: mine.length, fullyLabeledReplicas: mine.length, readyReplicas: ready, availableReplicas: ready };
}

// ---------- StatefulSets ----------
function syncStatefulSet(c: Cluster, s: Obj) {
    const ns = s.metadata.namespace;
    const rev = templateHash(s.spec.template);
    const name = s.metadata.name;
    const pods = c.pods(ns).filter((p) => owns(s, p));
    const byOrd = new Map<number, Obj>();
    for (const p of pods) {
        const m = /-(\d+)$/.exec(p.metadata.name);
        if (m) byOrd.set(Number(m[1]), p);
    }
    for (const p of pods) if (!p.metadata.deletionTimestamp && isFinished(p)) c.remove(p);
    if (pods.some((p) => p.metadata.deletionTimestamp)) return;
    const parallel = s.spec.podManagementPolicy === "Parallel";
    // scale up in order
    for (let i = 0; i < s.spec.replicas; i++) {
        const p = byOrd.get(i);
        if (!p) {
            const prevOk = parallel || i === 0 || (byOrd.get(i - 1) && isReady(byOrd.get(i - 1)!));
            if (!prevOk) return;
            const pod = addPod(c, s, s.spec.template, `${name}-${i}`, { "statefulset.kubernetes.io/pod-name": `${name}-${i}`, "controller-revision-hash": `${name}-${rev}` }, { hostname: `${name}-${i}`, subdomain: s.spec.serviceName });
            for (const t of s.spec.volumeClaimTemplates ?? []) {
                const claim = `${t.metadata.name}-${name}-${i}`;
                if (!c.find("PersistentVolumeClaim", claim, ns)) {
                    c.objs.push({ apiVersion: "v1", kind: "PersistentVolumeClaim", metadata: { name: claim, namespace: ns, uid: c.uid(), creationTimestamp: c.now, labels: { ...(s.spec.selector.matchLabels ?? {}) } }, spec: { accessModes: ["ReadWriteOnce"], storageClassName: "standard", ...clone(t.spec) }, status: { phase: "Pending" } });
                }
                pod.spec.volumes = [...(pod.spec.volumes ?? []), { name: t.metadata.name, persistentVolumeClaim: { claimName: claim } }];
            }
            if (!parallel) return;
        } else if (!parallel && !isReady(p) && i < s.spec.replicas - 1 && byOrd.get(i + 1) === undefined) return;
    }
    // scale down from the highest ordinal
    const extra = [...byOrd.keys()].filter((i) => i >= s.spec.replicas).sort((a, b) => b - a);
    if (extra.length) {
        c.event(s, "Normal", "SuccessfulDelete", `delete Pod ${name}-${extra[0]} in StatefulSet ${name} successful`, "statefulset-controller");
        c.remove(byOrd.get(extra[0])!);
        return;
    }
    // rolling update: highest ordinal first, one at a time
    if ((s.spec.updateStrategy?.type ?? "RollingUpdate") === "RollingUpdate") {
        for (let i = s.spec.replicas - 1; i >= 0; i--) {
            const p = byOrd.get(i);
            if (!p) return;
            if (p.metadata.labels?.["controller-revision-hash"] !== `${name}-${rev}`) {
                if ([...byOrd.values()].every((q) => isReady(q))) c.remove(p);
                return;
            }
            if (!isReady(p)) return;
        }
    }
}

function stsStatus(c: Cluster, s: Obj) {
    const rev = `${s.metadata.name}-${templateHash(s.spec.template)}`;
    const pods = c.pods(s.metadata.namespace).filter((p) => owns(s, p) && !p.metadata.deletionTimestamp);
    s.status = { replicas: pods.length, readyReplicas: pods.filter(isReady).length, updatedReplicas: pods.filter((p) => p.metadata.labels?.["controller-revision-hash"] === rev).length, availableReplicas: pods.filter(isReady).length };
}

// ---------- DaemonSets ----------
function dsEligible(d: Obj, node: Obj): boolean {
    if (!nodeSelected({ spec: d.spec.template.spec } as Obj, node)) return false;
    return !(node.spec.taints ?? []).some((t: any) => (t.effect === "NoSchedule" || t.effect === "NoExecute") && !tolerates(d.spec.template.spec.tolerations, t));
}

function syncDaemonSet(c: Cluster, d: Obj) {
    const ns = d.metadata.namespace;
    const rev = `${d.metadata.name}-${templateHash(d.spec.template)}`;
    const mine = c.pods(ns).filter((p) => owns(d, p));
    for (const p of mine) if (!p.metadata.deletionTimestamp && isFinished(p)) c.remove(p);
    for (const n of c.nodes()) {
        const here = mine.filter((p) => p.spec.nodeName === n.metadata.name && !p.metadata.deletionTimestamp);
        if (!dsEligible(d, n)) {
            for (const p of here) c.remove(p);
        } else if (!here.length && !mine.some((p) => p.spec.nodeName === n.metadata.name && p.metadata.deletionTimestamp)) {
            const pod = addPod(c, d, d.spec.template, `${d.metadata.name}-${c.rand(5)}`, { "controller-revision-hash": rev, "pod-template-generation": "1" }, { nodeName: n.metadata.name });
            pod._rt = { c: {}, empty: {}, boundAt: c.now };
            pod.status.hostIP = n.status.addresses[0].address;
        } else if (here.length > 1) {
            for (const p of here.slice(1)) c.remove(p);
        }
    }
    // roll out a new template one node at a time
    const maxUnavailable = Math.max(1, intOrPercent(d.spec.updateStrategy?.rollingUpdate?.maxUnavailable ?? 1, c.nodes().length, false));
    const live = mine.filter((p) => !p.metadata.deletionTimestamp);
    const down = mine.filter((p) => p.metadata.deletionTimestamp || !isReady(p)).length;
    const stale = live.filter((p) => p.metadata.labels?.["controller-revision-hash"] !== rev);
    if ((d.spec.updateStrategy?.type ?? "RollingUpdate") === "RollingUpdate" && stale.length && down < maxUnavailable) c.remove(stale.sort((a, b) => a.spec.nodeName.localeCompare(b.spec.nodeName))[0]);
}

function dsStatus(c: Cluster, d: Obj) {
    const rev = `${d.metadata.name}-${templateHash(d.spec.template)}`;
    const pods = c.pods(d.metadata.namespace).filter((p) => owns(d, p) && !p.metadata.deletionTimestamp);
    const desired = c.nodes().filter((n) => dsEligible(d, n)).length;
    d.status = { desiredNumberScheduled: desired, currentNumberScheduled: pods.length, numberReady: pods.filter(isReady).length, updatedNumberScheduled: pods.filter((p) => p.metadata.labels?.["controller-revision-hash"] === rev).length, numberAvailable: pods.filter(isReady).length };
}

// ---------- Jobs and CronJobs ----------
function syncJob(c: Cluster, j: Obj) {
    const ns = j.metadata.namespace;
    const cond = j.status?.conditions?.find((x: any) => x.status === "True" && (x.type === "Complete" || x.type === "Failed"));
    const pods = c.pods(ns).filter((p) => owns(j, p));
    if (cond) {
        for (const p of pods.filter(active)) c.remove(p);
        const ttl = j.spec.ttlSecondsAfterFinished;
        if (ttl !== undefined && c.now - (j.status.completionTime ?? j.status.failedAt ?? c.now) >= ttl) {
            c.objs = c.objs.filter((x) => x !== j);
            for (const p of pods) c.remove(p);
        }
        return;
    }
    if (j.status.startTime === undefined) j.status.startTime = c.now;
    const succeeded = pods.filter((p) => p.status?.phase === "Succeeded").length;
    const failedPods = pods.filter((p) => p.status?.phase === "Failed").length;
    const restarts = pods.reduce((s, p) => s + (p.spec.restartPolicy === "OnFailure" ? (p.status?.containerStatuses ?? []).reduce((a: number, x: any) => a + x.restartCount, 0) : 0), 0);
    const failed = failedPods + restarts;
    const running = pods.filter(active).length;
    if (succeeded >= j.spec.completions) return;
    if (failed > j.spec.backoffLimit) {
        for (const p of pods.filter(active)) c.remove(p);
        j.status.conditions = [{ type: "Failed", status: "True", reason: "BackoffLimitExceeded", message: "Job has reached the specified backoff limit" }];
        j.status.failedAt = c.now;
        c.event(j, "Warning", "BackoffLimitExceeded", "Job has reached the specified backoff limit", "job-controller");
        return;
    }
    if (j.spec.activeDeadlineSeconds !== undefined && c.now - j.status.startTime >= j.spec.activeDeadlineSeconds) {
        for (const p of pods.filter(active)) c.remove(p);
        j.status.conditions = [{ type: "Failed", status: "True", reason: "DeadlineExceeded", message: "Job was active longer than specified deadline" }];
        j.status.failedAt = c.now;
        return;
    }
    const need = Math.min(j.spec.parallelism, j.spec.completions - succeeded) - running;
    if (need <= 0) return;
    if (failedPods > 0) {
        const lastFail = Math.max(...pods.filter((p) => p.status?.phase === "Failed").map((p) => p._failedAt ?? 0));
        const delay = Math.min(10 * 2 ** (failedPods - 1), 360);
        if (c.now - lastFail < delay) return;
    }
    for (let i = 0; i < need; i++) addPod(c, j, j.spec.template, `${j.metadata.name}-${c.rand(5)}`, { "job-name": j.metadata.name, "batch.kubernetes.io/job-name": j.metadata.name });
}

function jobStatus(c: Cluster, j: Obj) {
    const pods = c.pods(j.metadata.namespace).filter((p) => owns(j, p));
    for (const p of pods) if (p.status?.phase === "Failed" && p._failedAt === undefined) p._failedAt = c.now;
    const succeeded = pods.filter((p) => p.status?.phase === "Succeeded").length;
    const failed = pods.filter((p) => p.status?.phase === "Failed").length;
    const act = pods.filter(active).length;
    j.status.succeeded = succeeded;
    j.status.failed = failed;
    j.status.active = act;
    j.status.ready = pods.filter((p) => active(p) && isReady(p)).length;
    if (succeeded >= j.spec.completions && !j.status.conditions?.length) {
        j.status.conditions = [{ type: "Complete", status: "True" }];
        j.status.completionTime = c.now;
        c.event(j, "Normal", "Completed", "Job completed", "job-controller");
    }
}

const minuteOfBase = (secs: number) => Math.floor(secs / 60);

function syncCronJob(c: Cluster, cj: Obj) {
    const ns = cj.metadata.namespace;
    const last = cj._checked ?? cj.metadata.creationTimestamp;
    cj._checked = c.now;
    const jobs = c.list("Job", ns).filter((j) => owns(cj, j));
    let fire: number | null = null;
    for (let m = minuteOfBase(last) + 1; m <= minuteOfBase(c.now); m++) {
        if (cronMatches(cj.spec.schedule, new Date(BASE_TIME + m * 60000))) fire = m;
    }
    if (fire !== null && !cj.spec.suspend) {
        const running = jobs.filter((j) => !j.status.conditions?.length);
        if (cj.spec.concurrencyPolicy === "Forbid" && running.length) {
            c.event(cj, "Normal", "JobAlreadyActive", `Not starting job because prior execution is still running and concurrency policy is Forbid`, "cronjob-controller");
        } else {
            if (cj.spec.concurrencyPolicy === "Replace") for (const j of running) c.objs = c.objs.filter((x) => x !== j);
            const unixMinutes = Math.floor(BASE_TIME / 60000) + fire;
            const name = `${cj.metadata.name}-${unixMinutes}`;
            if (!c.find("Job", name, ns)) {
                const tpl = cj.spec.jobTemplate;
                const job = c.admit({
                    apiVersion: "batch/v1",
                    kind: "Job",
                    metadata: { name, namespace: ns, labels: { ...(tpl.metadata?.labels ?? {}) }, ownerReferences: [ownerRef(cj)] },
                    spec: clone(tpl.spec),
                    status: {},
                } as unknown as Obj);
                job.metadata.uid = c.uid();
                job.metadata.creationTimestamp = c.now;
                c.objs.push(job);
                cj.status = { ...cj.status, lastScheduleTime: fire * 60 };
                c.event(cj, "Normal", "SuccessfulCreate", `Created job ${name}`, "cronjob-controller");
            }
        }
    }
    const fresh = c.list("Job", ns).filter((j) => owns(cj, j));
    cj.status = { ...cj.status, active: fresh.filter((j) => !j.status.conditions?.length).map((j) => j.metadata.name) };
    const prune = (kind: "Complete" | "Failed", limit: number) => {
        const done = fresh.filter((j) => j.status.conditions?.some((x: any) => x.type === kind)).sort((a, b) => a.metadata.creationTimestamp - b.metadata.creationTimestamp);
        for (const j of done.slice(0, Math.max(0, done.length - limit))) c.objs = c.objs.filter((x) => x !== j);
    };
    prune("Complete", cj.spec.successfulJobsHistoryLimit);
    prune("Failed", cj.spec.failedJobsHistoryLimit);
}

// ---------- autoscaling ----------
export const HPA_SYNC_SECONDS = 15;
export const HPA_DOWN_WINDOW = 300;

function syncHpa(c: Cluster, h: Obj) {
    const ns = h.metadata.namespace;
    const ref = h.spec.scaleTargetRef;
    const target = c.find(ref.kind, ref.name, ns);
    if (!target || !["Deployment", "StatefulSet", "ReplicaSet"].includes(ref.kind)) {
        h.status = { conditions: [{ type: "AbleToScale", status: "False", reason: "FailedGetScale", message: `the HPA controller was unable to get the target's current scale: ${ref.kind.toLowerCase()}s.apps "${ref.name}" not found` }] };
        return;
    }
    if (c.now - (h._syncAt ?? h.metadata.creationTimestamp) < HPA_SYNC_SECONDS) return;
    h._syncAt = c.now;
    const current = target.spec.replicas;
    const pods = c.livePods(ns).filter((p) => owns(target, p) || (ref.kind === "Deployment" && matchSelector(target.spec.selector, p.metadata.labels ?? {})));
    const ready = pods.filter(isReady);
    const metric = (h.spec.metrics ?? []).find((m: any) => m.type === "Resource" && m.resource?.name === "cpu");
    const goal = metric?.resource?.target?.averageUtilization;
    if (!goal || current === 0) return;
    const requests = ready.map((p) => p.spec.containers.reduce((s: number, x: any) => s + parseCpu(x.resources?.requests?.cpu), 0));
    if (!ready.length || requests.some((r) => r === 0)) {
        h.status = { currentReplicas: current, desiredReplicas: current, conditions: [{ type: "ScalingActive", status: "False", reason: "FailedGetResourceMetric", message: ready.length ? "the HPA was unable to compute the replica count: failed to get cpu utilization: missing request for cpu" : "no ready pods yet" }] };
        c.event(h, "Warning", "FailedGetResourceMetric", "failed to get cpu utilization: missing request for cpu", "horizontal-pod-autoscaler");
        return;
    }
    const usage = ready.reduce((s, p) => s + podCpu(c, p), 0);
    const util = (usage / requests.reduce((s, r) => s + r, 0)) * 100;
    const ratio = util / goal;
    let desired = Math.abs(ratio - 1) <= 0.1 ? ready.length : Math.ceil(ratio * ready.length);
    if (desired > current) desired = Math.min(desired, Math.max(2 * current, 4));
    desired = Math.max(h.spec.minReplicas, Math.min(h.spec.maxReplicas, desired));
    h._recs = [...(h._recs ?? []).filter((r: any) => c.now - r.at < HPA_DOWN_WINDOW), { at: c.now, n: desired }];
    // stabilisation: scale up at once, scale down only to the highest recommendation of the last 5 minutes
    const high = Math.max(...h._recs.map((r: any) => r.n));
    let next = current;
    if (next < desired) next = desired;
    if (next > high) next = high;
    h.status = { currentReplicas: current, desiredReplicas: next, currentMetrics: [{ type: "Resource", resource: { name: "cpu", current: { averageUtilization: Math.round(util) } } }], conditions: [{ type: "ScalingActive", status: "True", reason: "ValidMetricFound" }] };
    if (next !== current) {
        target.spec.replicas = next;
        target.metadata.generation = (target.metadata.generation ?? 1) + 1;
        h.status.lastScaleTime = c.now;
        c.event(h, "Normal", "SuccessfulRescale", `New size: ${next}; reason: cpu resource utilization (percentage of request) ${next > current ? "above" : "below"} target`, "horizontal-pod-autoscaler");
        c.count("hpaScaled");
    }
}

// ---------- volumes ----------
function volumes(c: Cluster) {
    for (const pvc of c.list("PersistentVolumeClaim")) {
        const ns = pvc.metadata.namespace;
        if (pvc.metadata.deletionTimestamp) {
            const used = c.livePods(ns).some((p) => (p.spec.volumes ?? []).some((v: any) => v.persistentVolumeClaim?.claimName === pvc.metadata.name));
            if (!used) {
                c.objs = c.objs.filter((x) => x !== pvc && !(x.kind === "PersistentVolume" && x.metadata.name === pvc.spec.volumeName));
            }
            continue;
        }
        if (pvc.status?.phase === "Bound") continue;
        const sc = c.objs.find((o) => o.kind === "StorageClass" && o.metadata.name === pvc.spec.storageClassName);
        if (!sc) {
            c.event(pvc, "Warning", "ProvisioningFailed", `storageclass.storage.k8s.io "${pvc.spec.storageClassName}" not found`, "persistentvolume-controller");
            continue;
        }
        if (pvc._bindAt === undefined) {
            c.event(pvc, "Normal", "WaitForFirstConsumer", "waiting for first consumer to be created before binding", "persistentvolume-controller");
            continue;
        }
        if (c.now >= pvc._bindAt) {
            const pvName = `pvc-${pvc.metadata.uid}`;
            c.objs.push({ apiVersion: "v1", kind: "PersistentVolume", metadata: { name: pvName, uid: c.uid(), creationTimestamp: c.now }, spec: { capacity: { storage: pvc.spec.resources.requests.storage }, accessModes: pvc.spec.accessModes, persistentVolumeReclaimPolicy: "Delete", storageClassName: pvc.spec.storageClassName, claimRef: { name: pvc.metadata.name, namespace: ns } }, status: { phase: "Bound" } });
            pvc.spec.volumeName = pvName;
            pvc.status = { phase: "Bound", capacity: { storage: pvc.spec.resources.requests.storage }, accessModes: pvc.spec.accessModes };
            c.event(pvc, "Normal", "ProvisioningSucceeded", `Successfully provisioned volume ${pvName}`, "persistentvolume-controller");
        }
    }
}

// ---------- networking status ----------
function serviceStatus(c: Cluster, s: Obj) {
    if (s.spec.type !== "LoadBalancer") {
        if (s.status?.loadBalancer) s.status = {};
        s._lbSince = undefined;
        return;
    }
    if (s._lbSince === undefined) {
        s._lbSince = c.now;
        s.status = { loadBalancer: {} };
        c.event(s, "Normal", "EnsuringLoadBalancer", "Ensuring load balancer", "service-controller");
    } else if (!s.status?.loadBalancer?.ingress && c.now - s._lbSince >= 2 * TICK_SECONDS) {
        s.status = { loadBalancer: { ingress: [{ ip: c.nextLbIp() }] } };
        c.event(s, "Normal", "EnsuredLoadBalancer", "Ensured load balancer", "service-controller");
    }
}

export const INGRESS_IP = "203.0.113.5";

function ingressStatus(c: Cluster, ing: Obj) {
    const cls = ing.spec.ingressClassName;
    if (cls && cls !== "nginx") {
        ing.status = {};
        return;
    }
    if (ing._seen === undefined) ing._seen = c.now;
    else if (!ing.status?.loadBalancer?.ingress && c.now - ing._seen >= 2 * TICK_SECONDS) {
        ing.status = { loadBalancer: { ingress: [{ ip: INGRESS_IP }] } };
        c.event(ing, "Normal", "Sync", "Scheduled for sync", "nginx-ingress-controller");
    }
}
