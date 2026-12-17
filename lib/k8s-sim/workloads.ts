/* eslint-disable @typescript-eslint/no-explicit-any */
// StatefulSets, Jobs and CronJobs, plus how a toolbox container (busybox) runs its command.

import type { Cluster } from "./cluster";
import { TICK_SECONDS } from "./cluster";
import { KubeError, clone, wallClock, type Obj } from "./model";

// ---------- what a shell command in a container does over time ----------
export type CommandPlan = { forever: boolean; seconds: number; exitCode: number; echoes: string[] };

/** Read a container's command like `sh -c "echo hi; sleep 10; exit 1"`. */
export function commandPlan(container: any): CommandPlan | null {
    const words: string[] = [...(container.command ?? []), ...(container.args ?? [])].map(String);
    if (words.length === 0) return null;
    const script = words[0] === "sh" || words[0] === "/bin/sh" || words[0] === "bash" ? words.slice(words[1] === "-c" ? 2 : 1).join(" ") : words.join(" ");
    let seconds = 0;
    let exitCode = 0;
    let forever = false;
    const echoes: string[] = [];
    for (const part of script.split(/;|&&|\n/).map((x) => x.trim()).filter(Boolean)) {
        const [cmd, ...rest] = part.split(/\s+/);
        if (cmd === "sleep") {
            const n = Number(rest[0]);
            if (!Number.isFinite(n) || n >= 3600) forever = true;
            else seconds += n;
        } else if (cmd === "exit") {
            exitCode = Number(rest[0] ?? 0) || 0;
            break;
        } else if (cmd === "echo") {
            echoes.push(rest.join(" ").replace(/^["']|["']$/g, ""));
        } else if (cmd === "while" || cmd === "tail") forever = true;
    }
    return { forever, seconds, exitCode, echoes };
}

// ---------- StatefulSet ----------
const ordinalOf = (sts: Obj, pod: Obj) => Number(pod.metadata.name.slice(sts.metadata.name.length + 1));
const hashOf = (tpl: any) => {
    let h = 0;
    for (const ch of JSON.stringify(tpl)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
    return (h >>> 0).toString(36).slice(0, 8);
};
const ready = (p: Obj) => !!p.status?.conditions?.some((x: any) => x.type === "Ready" && x.status === "True");

export function statefulSetController(c: Cluster) {
    for (const sts of c.list("StatefulSet")) {
        const ns = sts.metadata.namespace!;
        const want: number = sts.spec.replicas;
        const rev = `${sts.metadata.name}-${hashOf(sts.spec.template)}`;
        const pods = c.ownedBy(sts, "Pod");
        const ordered = sts.spec.podManagementPolicy !== "Parallel";
        for (let i = 0; i < want; i++) {
            const name = `${sts.metadata.name}-${i}`;
            const existing = c.get("Pod", ns, name);
            if (existing) {
                if (ordered && (!ready(existing) || existing.metadata.deletionTimestamp)) break;
                continue;
            }
            // Each pod gets its own claims, named <template>-<pod>. They outlive the pod.
            const volumes: any[] = [...(sts.spec.template.spec.volumes ?? [])];
            for (const vct of sts.spec.volumeClaimTemplates ?? []) {
                const claim = `${vct.metadata.name}-${name}`;
                if (!c.get("PersistentVolumeClaim", ns, claim)) {
                    c.create({ apiVersion: "v1", kind: "PersistentVolumeClaim", metadata: { name: claim, namespace: ns, labels: { ...(sts.spec.template.metadata?.labels ?? {}) } } as any, spec: clone(vct.spec) });
                    c.event(sts, "Normal", "SuccessfulCreate", `create Claim ${claim} Pod ${name} in StatefulSet ${sts.metadata.name} success`, "statefulset-controller");
                }
                volumes.push({ name: vct.metadata.name, persistentVolumeClaim: { claimName: claim } });
            }
            c.create({
                apiVersion: "v1",
                kind: "Pod",
                metadata: {
                    name,
                    namespace: ns,
                    labels: { ...(sts.spec.template.metadata?.labels ?? {}), "statefulset.kubernetes.io/pod-name": name, "controller-revision-hash": rev, "apps.kubernetes.io/pod-index": String(i) },
                    ownerReferences: [{ apiVersion: "apps/v1", kind: "StatefulSet", name: sts.metadata.name, uid: sts.metadata.uid, controller: true }],
                } as any,
                spec: { ...clone(sts.spec.template.spec), volumes, hostname: name, subdomain: sts.spec.serviceName },
            });
            c.event(sts, "Normal", "SuccessfulCreate", `create Pod ${name} in StatefulSet ${sts.metadata.name} successful`, "statefulset-controller");
            if (ordered) break; // the next pod waits until this one is Ready
        }
        // Scale down from the highest ordinal, one at a time
        const extra = pods.filter((p) => !p.metadata.deletionTimestamp && ordinalOf(sts, p) >= want).sort((a, b) => ordinalOf(sts, b) - ordinalOf(sts, a));
        if (extra[0]) {
            c.remove(extra[0]);
            c.event(sts, "Normal", "SuccessfulDelete", `delete Pod ${extra[0].metadata.name} in StatefulSet ${sts.metadata.name} successful`, "statefulset-controller");
        }
        // Rolling update: replace the highest outdated pod once all are Ready
        const active = pods.filter((p) => !p.metadata.deletionTimestamp);
        if (!extra[0] && active.length === want && active.every(ready)) {
            const old = active.filter((p) => p.metadata.labels?.["controller-revision-hash"] !== rev).sort((a, b) => ordinalOf(sts, b) - ordinalOf(sts, a))[0];
            if (old) c.remove(old);
        }
        sts.status = {
            replicas: active.length,
            readyReplicas: active.filter(ready).length,
            currentReplicas: active.filter((p) => p.metadata.labels?.["controller-revision-hash"] === rev).length,
            updatedReplicas: active.filter((p) => p.metadata.labels?.["controller-revision-hash"] === rev).length,
            currentRevision: rev,
            updateRevision: rev,
        };
    }
}

// ---------- Job ----------
export const jobFinished = (j: Obj): "Complete" | "Failed" | undefined => j.status?.conditions?.find((x: any) => x.status === "True" && (x.type === "Complete" || x.type === "Failed"))?.type;

export function jobController(c: Cluster) {
    for (const job of c.list("Job")) {
        const ns = job.metadata.namespace!;
        const pods = c.ownedBy(job, "Pod");
        const succeeded = pods.filter((p) => p.status?.phase === "Succeeded").length;
        const failedPods = pods.filter((p) => p.status?.phase === "Failed").length;
        const onFailure = job.spec.template.spec.restartPolicy === "OnFailure";
        const failed = failedPods + (onFailure ? pods.reduce((n, p) => n + (p.status?.restartCount ?? 0), 0) : 0);
        const active = pods.filter((p) => !p.metadata.deletionTimestamp && p.status?.phase !== "Succeeded" && p.status?.phase !== "Failed");
        const st = (job.status = { ...(job.status ?? {}), active: active.length, succeeded, failed, ready: active.filter(ready).length });
        st.startTime = st.startTime ?? c.now;
        if (jobFinished(job)) continue;
        if (succeeded >= job.spec.completions) {
            st.completionTime = c.now;
            st.conditions = [{ type: "Complete", status: "True" }];
            c.event(job, "Normal", "Completed", "Job completed", "job-controller");
            c.changed = true;
            continue;
        }
        if (failed > job.spec.backoffLimit) {
            st.conditions = [{ type: "Failed", status: "True", reason: "BackoffLimitExceeded", message: "Job has reached the specified backoff limit" }];
            for (const p of active) c.remove(p);
            c.event(job, "Warning", "BackoffLimitExceeded", "Job has reached the specified backoff limit", "job-controller");
            c.changed = true;
            continue;
        }
        // Retry after a short back-off, like the real 10 s, 20 s, 40 s… delay
        if (st._retryAt !== undefined && c.now < st._retryAt) continue;
        const need = Math.min(job.spec.parallelism, job.spec.completions - succeeded) - active.length;
        for (let i = 0; i < need; i++) {
            const pod = c.create({
                apiVersion: "v1",
                kind: "Pod",
                metadata: {
                    name: `${job.metadata.name}-${c.rand(5)}`,
                    namespace: ns,
                    labels: { ...(job.spec.template.metadata?.labels ?? {}), "batch.kubernetes.io/job-name": job.metadata.name, "job-name": job.metadata.name, "batch.kubernetes.io/controller-uid": job.metadata.uid },
                    ownerReferences: [{ apiVersion: "batch/v1", kind: "Job", name: job.metadata.name, uid: job.metadata.uid, controller: true }],
                } as any,
                spec: clone(job.spec.template.spec),
            });
            c.event(job, "Normal", "SuccessfulCreate", `Created pod: ${pod.metadata.name}`, "job-controller");
        }
        if (need > 0 && failed > 0) st._retryAt = c.now + Math.min(4, failed) * TICK_SECONDS;
    }
}

// ---------- CronJob ----------
function fieldMatches(field: string, value: number, min: number): boolean {
    return field.split(",").some((part) => {
        const [range, stepStr] = part.split("/");
        const step = stepStr ? Number(stepStr) : 1;
        let lo = min;
        let hi = Number.MAX_SAFE_INTEGER;
        if (range !== "*") {
            const [a, b] = range.split("-").map(Number);
            lo = a;
            hi = b ?? (stepStr ? Number.MAX_SAFE_INTEGER : a);
        }
        return value >= lo && value <= hi && (value - lo) % step === 0;
    });
}

export function cronMatches(schedule: string, d: Date): boolean {
    const [mi, h, dom, mon, dow] = schedule.trim().split(/\s+/);
    return fieldMatches(mi, d.getUTCMinutes(), 0) && fieldMatches(h, d.getUTCHours(), 0) && fieldMatches(dom, d.getUTCDate(), 1) && fieldMatches(mon, d.getUTCMonth() + 1, 1) && fieldMatches(dow, d.getUTCDay(), 0);
}

const minuteOf = (now: number) => Math.floor(wallClock(now).getTime() / 60000);

/** Make a Job from a CronJob's template (also used by kubectl create job --from=cronjob/x). */
export function jobFromCronJob(c: Cluster, cj: Obj, name: string): Obj {
    if (c.get("Job", cj.metadata.namespace, name)) throw new KubeError(`jobs.batch "${name}" already exists`, "AlreadyExists");
    return c.create({
        apiVersion: "batch/v1",
        kind: "Job",
        metadata: {
            name,
            namespace: cj.metadata.namespace,
            labels: { ...(cj.spec.jobTemplate.metadata?.labels ?? {}) },
            ownerReferences: [{ apiVersion: "batch/v1", kind: "CronJob", name: cj.metadata.name, uid: cj.metadata.uid, controller: true }],
        } as any,
        spec: clone(cj.spec.jobTemplate.spec),
    });
}

export function cronJobController(c: Cluster) {
    const minute = minuteOf(c.now);
    for (const cj of c.list("CronJob")) {
        const st = (cj.status = cj.status ?? {});
        st._lastMinute = st._lastMinute ?? minuteOf(cj.metadata.creationTimestamp);
        if (!cj.spec.suspend && minute > st._lastMinute) {
            // Only the most recent missed run is started, like startingDeadlineSeconds in practice
            const due = [...Array(Math.min(60, minute - st._lastMinute)).keys()].map((k) => minute - k).find((m) => cronMatches(cj.spec.schedule, new Date(m * 60000)));
            st._lastMinute = minute;
            const running = c.ownedBy(cj, "Job").filter((j) => !jobFinished(j));
            if (due !== undefined && !(cj.spec.concurrencyPolicy === "Forbid" && running.length)) {
                const job = jobFromCronJob(c, cj, `${cj.metadata.name}-${due}`);
                st.lastScheduleTime = c.now;
                c.event(cj, "Normal", "SuccessfulCreate", `Created job ${job.metadata.name}`, "cronjob-controller");
                c.changed = true;
            }
        }
        // Keep only the newest finished jobs
        const jobs = c.ownedBy(cj, "Job").sort((a, b) => a.metadata.creationTimestamp - b.metadata.creationTimestamp);
        for (const [kind, limit] of [["Complete", cj.spec.successfulJobsHistoryLimit], ["Failed", cj.spec.failedJobsHistoryLimit]] as const) {
            const done = jobs.filter((j) => jobFinished(j) === kind);
            for (const j of done.slice(0, Math.max(0, done.length - limit))) {
                c.remove(j);
                c.event(cj, "Normal", "SuccessfulDelete", `Deleted job ${j.metadata.name}`, "cronjob-controller");
            }
        }
        st.active = c.ownedBy(cj, "Job").filter((j) => !jobFinished(j)).map((j) => ({ kind: "Job", name: j.metadata.name, namespace: j.metadata.namespace }));
        const last = jobs.filter((j) => jobFinished(j) === "Complete").at(-1);
        if (last) st.lastSuccessfulTime = last.status.completionTime;
    }
}
