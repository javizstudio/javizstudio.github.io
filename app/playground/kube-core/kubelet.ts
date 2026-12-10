/* eslint-disable @typescript-eslint/no-explicit-any */
// The scheduler (which node?) and the kubelet (start containers, probes, restarts).

import type { Cluster } from "./cluster";
import { appInfo, fileExistsAt, memoryUse, profileOf, pullProblem, reply, runScript, scriptText, stressTimeout, type AppInfo, type Timeline } from "./apps";
import { TICK_SECONDS, matchSelector, parseCpu, parseMem, unb64, type Obj } from "./model";

// ---------- shared helpers ----------
export const isReady = (p: Obj): boolean => !p.metadata.deletionTimestamp && !!p.status?.conditions?.some((c: any) => c.type === "Ready" && c.status === "True");
export const isFinished = (p: Obj): boolean => p.status?.phase === "Succeeded" || p.status?.phase === "Failed";

export function podRequests(p: Obj): { cpu: number; mem: number } {
    let cpu = 0;
    let mem = 0;
    for (const c of p.spec.containers) {
        cpu += parseCpu(c.resources?.requests?.cpu);
        mem += parseMem(c.resources?.requests?.memory);
    }
    return { cpu, mem };
}

export function nodeAlloc(n: Obj): { cpu: number; mem: number } {
    return { cpu: parseCpu(n.status.allocatable.cpu), mem: parseMem(n.status.allocatable.memory) };
}

export function nodeUsed(c: Cluster, nodeName: string): { cpu: number; mem: number; pods: number } {
    let cpu = 0;
    let mem = 0;
    let pods = 0;
    for (const p of c.pods()) {
        if (p.spec.nodeName !== nodeName || isFinished(p)) continue;
        const r = podRequests(p);
        cpu += r.cpu;
        mem += r.mem;
        pods++;
    }
    return { cpu, mem, pods };
}

export function tolerates(tolerations: any[] = [], taint: { key: string; value?: string; effect: string }): boolean {
    return tolerations.some((t) => {
        if (t.effect && t.effect !== taint.effect) return false;
        if (!t.key) return t.operator === "Exists";
        if (t.key !== taint.key) return false;
        if (t.operator === "Exists") return true;
        return (t.value ?? "") === (taint.value ?? "");
    });
}

function exprMatch(labels: Record<string, string>, e: { key: string; operator: string; values?: string[] }): boolean {
    const has = e.key in labels;
    const v = labels[e.key];
    switch (e.operator) {
        case "In":
            return has && !!e.values?.includes(v);
        case "NotIn":
            return !has || !e.values?.includes(v);
        case "Exists":
            return has;
        case "DoesNotExist":
            return !has;
        case "Gt":
            return has && Number(v) > Number(e.values?.[0]);
        case "Lt":
            return has && Number(v) < Number(e.values?.[0]);
        default:
            return false;
    }
}
const termMatches = (labels: Record<string, string>, term: any) => (term.matchExpressions ?? []).every((e: any) => exprMatch(labels, e)) && Object.keys(term.matchFields ?? {}).length === 0;

/** Does a node pass a pod's nodeSelector and required node affinity? */
export function nodeSelected(pod: Obj, node: Obj): boolean {
    const labels = node.metadata.labels ?? {};
    for (const [k, v] of Object.entries(pod.spec.nodeSelector ?? {})) if (labels[k] !== v) return false;
    const req = pod.spec.affinity?.nodeAffinity?.requiredDuringSchedulingIgnoredDuringExecution?.nodeSelectorTerms;
    if (req && !req.some((t: any) => termMatches(labels, t))) return false;
    return true;
}

export const controllerOf = (o: Obj) => o.metadata.ownerReferences?.find((r) => r.controller);

// ---------- scheduler ----------
function podsInDomain(c: Cluster, pod: Obj, node: Obj, term: any): Obj[] {
    const key = term.topologyKey ?? "kubernetes.io/hostname";
    const domain = node.metadata.labels?.[key];
    const namespaces: string[] = term.namespaces ?? [pod.metadata.namespace];
    return c.livePods().filter((q) => {
        if (q === pod || !namespaces.includes(q.metadata.namespace as string) || !q.spec.nodeName) return false;
        const n = c.find("Node", q.spec.nodeName);
        return !!n && domain !== undefined && n.metadata.labels?.[key] === domain && matchSelector(term.labelSelector, q.metadata.labels ?? {});
    });
}

export function runScheduler(c: Cluster) {
    const pending = c
        .pods()
        .filter((p) => !p.spec.nodeName && !p.metadata.deletionTimestamp && p.status?.phase === "Pending")
        .sort((a, b) => a.metadata.creationTimestamp - b.metadata.creationTimestamp || a.metadata.name.localeCompare(b.metadata.name));
    for (const pod of pending) schedule(c, pod);
}

function schedule(c: Cluster, pod: Obj) {
    const nodes = c.nodes();
    const why: Record<string, number> = {};
    const bump = (k: string) => (why[k] = (why[k] ?? 0) + 1);
    let resourceNodes = 0;
    const ok: Obj[] = [];
    // volumes: a claim that does not exist stops the pod before any node is tried
    for (const v of pod.spec.volumes ?? []) {
        const claim = v.persistentVolumeClaim?.claimName;
        if (claim && !c.find("PersistentVolumeClaim", claim, pod.metadata.namespace)) {
            return unschedulable(c, pod, `0/${nodes.length} nodes are available: persistentvolumeclaim "${claim}" not found. preemption: 0/${nodes.length} nodes are available: ${nodes.length} Preemption is not helpful for scheduling.`);
        }
    }
    const want = podRequests(pod);
    for (const n of nodes) {
        if (pod.spec.nodeName === n.metadata.name) {
            ok.push(n);
            continue;
        }
        if (n.spec.unschedulable) {
            bump("node(s) were unschedulable");
            continue;
        }
        const bad = (n.spec.taints ?? []).find((t: any) => (t.effect === "NoSchedule" || t.effect === "NoExecute") && !tolerates(pod.spec.tolerations, t));
        if (bad) {
            bump(`node(s) had untolerated taint {${bad.key}: ${bad.value ?? ""}}`);
            continue;
        }
        if (!nodeSelected(pod, n)) {
            bump("node(s) didn't match Pod's node affinity/selector");
            continue;
        }
        const anti = pod.spec.affinity?.podAntiAffinity?.requiredDuringSchedulingIgnoredDuringExecution ?? [];
        if (anti.some((t: any) => podsInDomain(c, pod, n, { ...t, namespaces: t.namespaces })?.length > 0)) {
            bump("node(s) didn't match pod anti-affinity rules");
            continue;
        }
        const aff = pod.spec.affinity?.podAffinity?.requiredDuringSchedulingIgnoredDuringExecution ?? [];
        if (aff.some((t: any) => podsInDomain(c, pod, n, t).length === 0)) {
            bump("node(s) didn't match pod affinity rules");
            continue;
        }
        const used = nodeUsed(c, n.metadata.name);
        const alloc = nodeAlloc(n);
        let short = false;
        if (used.cpu + want.cpu > alloc.cpu) {
            bump("Insufficient cpu");
            short = true;
        }
        if (used.mem + want.mem > alloc.mem) {
            bump("Insufficient memory");
            short = true;
        }
        if (short) {
            resourceNodes++;
            continue;
        }
        ok.push(n);
    }
    if (!ok.length) {
        // like the real scheduler: "<count> <reason>" strings, sorted as text
        const parts = Object.entries(why)
            .map(([k, n]) => `${n} ${k}`)
            .sort();
        const rest = nodes.length - resourceNodes;
        const pre = [resourceNodes ? `${resourceNodes} No preemption victims found for incoming pod` : "", rest ? `${rest} Preemption is not helpful for scheduling` : ""].filter(Boolean).sort().join(", ");
        return unschedulable(c, pod, `0/${nodes.length} nodes are available: ${parts.join(", ")}. preemption: 0/${nodes.length} nodes are available: ${pre}.`);
    }
    // score: preferred node affinity, then spreading siblings, then the emptiest node, then name
    const owner = controllerOf(pod);
    const prefs = pod.spec.affinity?.nodeAffinity?.preferredDuringSchedulingIgnoredDuringExecution ?? [];
    const scored = ok.map((n) => {
        const weight = prefs.reduce((s: number, p: any) => s + (termMatches(n.metadata.labels ?? {}, p.preference) ? p.weight : 0), 0);
        const siblings = owner ? c.livePods(pod.metadata.namespace).filter((q) => q.spec.nodeName === n.metadata.name && controllerOf(q)?.uid === owner.uid).length : 0;
        const used = nodeUsed(c, n.metadata.name);
        const alloc = nodeAlloc(n);
        const free = (1 - (used.cpu + want.cpu) / alloc.cpu + (1 - (used.mem + want.mem) / alloc.mem)) / 2;
        return { n, weight, siblings, free };
    });
    scored.sort((a, b) => b.weight - a.weight || a.siblings - b.siblings || b.free - a.free || a.n.metadata.name.localeCompare(b.n.metadata.name));
    const target = scored[0].n;
    pod.spec.nodeName = target.metadata.name;
    pod.status = { ...pod.status, conditions: [{ type: "PodScheduled", status: "True" }], hostIP: target.status.addresses[0].address };
    pod._rt = { c: {}, empty: {}, boundAt: c.now };
    c.event(pod, "Normal", "Scheduled", `Successfully assigned ${pod.metadata.namespace}/${pod.metadata.name} to ${target.metadata.name}`, "default-scheduler");
    // a claim waiting for its first pod gets its volume now
    for (const v of pod.spec.volumes ?? []) {
        const pvc = v.persistentVolumeClaim && c.find("PersistentVolumeClaim", v.persistentVolumeClaim.claimName, pod.metadata.namespace);
        if (pvc && pvc.status?.phase !== "Bound" && !pvc._bindAt) pvc._bindAt = c.now + TICK_SECONDS;
    }
}

function unschedulable(c: Cluster, pod: Obj, message: string) {
    pod.status = { ...pod.status, conditions: [{ type: "PodScheduled", status: "False", reason: "Unschedulable", message }] };
    c.event(pod, "Warning", "FailedScheduling", message, "default-scheduler");
}

// ---------- the kubelet ----------
type CS = {
    name: string;
    phase: "waiting" | "running" | "terminated";
    reason?: string;
    message?: string;
    restarts: number;
    image: string;
    pulling: boolean;
    startedAt: number;
    finishedAt: number;
    exitCode?: number;
    backoffUntil?: number;
    ready: boolean;
    started: boolean;
    env: Record<string, string>;
    next: Record<string, number>;
    fails: Record<string, number>;
    succ: number;
    endAt: number | null;
    endCode: number;
    endReason?: string;
    tl: Timeline | null;
    app: AppInfo | null;
    logs: string[];
    prevLogs: string[];
    logIdx: number;
    last?: { reason: string; exitCode: number; at: number };
    everStarted: boolean;
    /** time the probes start counting from */
    base: number;
    /** readiness as the probe sees it */
    rdy: boolean;
};

export type PodRt = { c: Record<string, CS>; empty: Record<string, Record<string, string>>; boundAt: number; podIp?: string };

export function resolvePort(cdef: any, port: unknown): number | null {
    if (typeof port === "number") return port;
    if (typeof port === "string" && /^\d+$/.test(port)) return Number(port);
    const named = (cdef.ports ?? []).find((p: any) => p.name === port);
    return named ? named.containerPort : null;
}

function resolveEnv(c: Cluster, pod: Obj, cdef: any): { env: Record<string, string> } | { error: string } {
    const env: Record<string, string> = {};
    const ns = pod.metadata.namespace;
    for (const ef of cdef.envFrom ?? []) {
        const ref = ef.configMapRef ?? ef.secretRef;
        const isCm = !!ef.configMapRef;
        const o = c.find(isCm ? "ConfigMap" : "Secret", ref.name, ns);
        if (!o) {
            if (ref.optional) continue;
            return { error: `${isCm ? "configmap" : "secret"} "${ref.name}" not found` };
        }
        for (const [k, v] of Object.entries(o.data ?? {})) env[(ef.prefix ?? "") + k] = isCm ? String(v) : unb64(String(v));
    }
    for (const e of cdef.env ?? []) {
        if (e.value !== undefined) env[e.name] = String(e.value);
        else if (e.valueFrom?.configMapKeyRef || e.valueFrom?.secretKeyRef) {
            const isCm = !!e.valueFrom.configMapKeyRef;
            const ref = e.valueFrom.configMapKeyRef ?? e.valueFrom.secretKeyRef;
            const o = c.find(isCm ? "ConfigMap" : "Secret", ref.name, ns);
            if (!o) {
                if (ref.optional) continue;
                return { error: `${isCm ? "configmap" : "secret"} "${ref.name}" not found` };
            }
            if (!(ref.key in (o.data ?? {}))) {
                if (ref.optional) continue;
                return { error: `couldn't find key ${ref.key} in ${isCm ? "ConfigMap" : "Secret"} ${ns}/${ref.name}` };
            }
            env[e.name] = isCm ? String(o.data[ref.key]) : unb64(String(o.data[ref.key]));
        } else if (e.valueFrom?.fieldRef) {
            const f = e.valueFrom.fieldRef.fieldPath;
            env[e.name] = f === "metadata.name" ? pod.metadata.name : f === "metadata.namespace" ? ns : f === "status.podIP" ? (pod.status?.podIP ?? "") : f === "spec.nodeName" ? pod.spec.nodeName : "";
        }
    }
    return { env };
}

function newCS(cdef: any): CS {
    return { name: cdef.name, phase: "waiting", reason: "ContainerCreating", restarts: 0, image: cdef.image, pulling: false, startedAt: 0, finishedAt: 0, ready: false, started: false, env: {}, next: {}, fails: { startup: 0, liveness: 0, readiness: 0 }, succ: 0, endAt: null, endCode: 0, tl: null, app: null, logs: [], prevLogs: [], logIdx: 0, everStarted: false, base: 0, rdy: false };
}

export function runKubelet(c: Cluster) {
    // NoExecute taints evict pods that do not tolerate them
    for (const p of c.livePods()) {
        const node = p.spec.nodeName && c.find("Node", p.spec.nodeName);
        if (!node) continue;
        const bad = (node.spec.taints ?? []).find((t: any) => t.effect === "NoExecute" && !tolerates(p.spec.tolerations, t));
        if (bad) {
            c.event(p, "Normal", "TaintManagerEviction", `Marking for deletion Pod ${p.metadata.namespace}/${p.metadata.name}`, "taint-manager");
            c.remove(p);
        }
    }
    for (const p of [...c.pods()]) {
        if (p.metadata.deletionTimestamp) {
            if (c.now >= (p._deleteAt ?? 0)) c.objs = c.objs.filter((x) => x !== p);
            continue;
        }
        if (!p.spec.nodeName) continue;
        stepPod(c, p);
    }
}

function podIpFor(c: Cluster, pod: Obj): string {
    const node = c.find("Node", pod.spec.nodeName)!;
    node._ipn = (node._ipn ?? 1) + 1;
    return `10.244.${node._index}.${node._ipn}`;
}

function volumesReady(c: Cluster, pod: Obj): string | null {
    for (const v of pod.spec.volumes ?? []) {
        if (v.configMap && !v.configMap.optional && !c.find("ConfigMap", v.configMap.name, pod.metadata.namespace)) return `MountVolume.SetUp failed for volume "${v.name}" : configmap "${v.configMap.name}" not found`;
        if (v.secret && !v.secret.optional && !c.find("Secret", v.secret.secretName, pod.metadata.namespace)) return `MountVolume.SetUp failed for volume "${v.name}" : secret "${v.secret.secretName}" not found`;
        if (v.persistentVolumeClaim) {
            const pvc = c.find("PersistentVolumeClaim", v.persistentVolumeClaim.claimName, pod.metadata.namespace);
            if (!pvc || pvc.status?.phase !== "Bound") return `Unable to attach or mount volumes: unmounted volumes=[${v.name}], unattached volumes=[${v.name}]: persistentvolumeclaim "${v.persistentVolumeClaim.claimName}" is not bound yet`;
        }
    }
    return null;
}

function stepPod(c: Cluster, pod: Obj) {
    const rt: PodRt = (pod._rt = pod._rt ?? { c: {}, empty: {}, boundAt: c.now });
    if (!rt.podIp) {
        rt.podIp = podIpFor(c, pod);
        pod.status.podIP = rt.podIp;
    }
    for (const cdef of pod.spec.containers) if (!rt.c[cdef.name]) rt.c[cdef.name] = newCS(cdef);
    if (c.now - rt.boundAt >= TICK_SECONDS || Object.values(rt.c).some((x) => x.everStarted)) {
        const mountProblem = volumesReady(c, pod);
        if (mountProblem && !Object.values(rt.c).some((x) => x.everStarted)) {
            for (const cs of Object.values(rt.c)) cs.reason = "ContainerCreating";
            c.event(pod, "Warning", "FailedMount", mountProblem);
            publish(c, pod);
            return;
        }
        for (const cdef of pod.spec.containers) stepContainer(c, pod, cdef, rt.c[cdef.name]);
    }
    publish(c, pod);
}

function stepContainer(c: Cluster, pod: Obj, cdef: any, cs: CS) {
    const now = c.now;
    // the image was changed on a running pod: restart this container with the new one
    if (cs.image !== cdef.image && cs.phase !== "waiting") {
        c.event(pod, "Normal", "Killing", `Container ${cdef.name} definition changed, will be restarted`);
        cs.image = cdef.image;
        cs.restarts++;
        cs.phase = "waiting";
        cs.reason = "ContainerCreating";
        cs.pulling = false;
        cs.backoffUntil = undefined;
        cs.ready = false;
        return;
    }
    if (cs.phase === "waiting") return startContainer(c, pod, cdef, cs);
    if (cs.phase === "terminated") {
        const policy = pod.spec.restartPolicy;
        if (policy === "Always" || (policy === "OnFailure" && cs.exitCode !== 0)) {
            const delay = Math.min(10 * 2 ** Math.min(cs.restarts, 5), 300);
            cs.phase = "waiting";
            cs.reason = "CrashLoopBackOff";
            cs.message = `back-off ${delay}s restarting failed container=${cdef.name} pod=${pod.metadata.name}_${pod.metadata.namespace}`;
            cs.backoffUntil = cs.finishedAt + delay;
            c.event(pod, "Warning", "BackOff", `Back-off restarting failed container ${cdef.name} in pod ${pod.metadata.name}_${pod.metadata.namespace}`);
        }
        return;
    }
    // running
    const age = now - cs.startedAt;
    flushLogs(cs, age);
    if (cs.endAt !== null && age >= cs.endAt) {
        terminate(c, pod, cs, cs.endCode, cs.endReason);
        return;
    }
    const ready = runProbes(c, pod, cdef, cs);
    if (cs.phase === "running") cs.ready = ready;
}

function startContainer(c: Cluster, pod: Obj, cdef: any, cs: CS) {
    const now = c.now;
    if (cs.backoffUntil !== undefined && now < cs.backoffUntil) {
        cs.reason = "CrashLoopBackOff";
        return;
    }
    const res = resolveEnv(c, pod, cdef);
    if ("error" in res) {
        cs.reason = "CreateContainerConfigError";
        cs.message = res.error;
        c.event(pod, "Warning", "Failed", `Error: ${res.error}`);
        return;
    }
    const restarting = cs.backoffUntil !== undefined;
    if (!restarting) {
        const problem = pullProblem(cdef.image);
        if (problem) {
            cs.reason = cs.reason === "ErrImagePull" || cs.reason === "ImagePullBackOff" ? "ImagePullBackOff" : "ErrImagePull";
            cs.message = problem;
            c.event(pod, "Warning", "Failed", problem);
            if (cs.reason === "ImagePullBackOff") c.event(pod, "Normal", "BackOff", `Back-off pulling image "${cdef.image}"`);
            else c.event(pod, "Normal", "Pulling", `Pulling image "${cdef.image}"`);
            return;
        }
        if (!cs.pulling) {
            cs.pulling = true;
            cs.reason = "ContainerCreating";
            c.event(pod, "Normal", "Pulling", `Pulling image "${cdef.image}"`);
            return;
        }
        c.event(pod, "Normal", "Pulled", `Successfully pulled image "${cdef.image}"`);
    } else {
        cs.restarts++;
        c.event(pod, "Normal", "Pulled", `Container image "${cdef.image}" already present on machine`);
    }
    // go
    cs.image = cdef.image;
    cs.phase = "running";
    cs.reason = undefined;
    cs.message = undefined;
    cs.startedAt = now;
    cs.backoffUntil = undefined;
    cs.everStarted = true;
    cs.env = res.env;
    cs.ready = false;
    cs.started = !cdef.startupProbe;
    cs.base = now;
    cs.rdy = false;
    cs.next = {};
    cs.fails = { startup: 0, liveness: 0, readiness: 0 };
    cs.succ = 0;
    cs.prevLogs = cs.logs.length ? cs.logs : cs.prevLogs;
    cs.logs = [];
    cs.logIdx = 0;
    cs.tl = null;
    cs.app = null;
    cs.endAt = null;
    cs.endCode = 0;
    cs.endReason = undefined;
    c.event(pod, "Normal", "Created", `Created container ${cdef.name}`);
    c.event(pod, "Normal", "Started", `Started container ${cdef.name}`);
    const prof = profileOf(cdef.image);
    const hasCommand = (cdef.command?.length ?? 0) + (cdef.args?.length ?? 0) > 0;
    const limit = cdef.resources?.limits?.memory ? parseMem(cdef.resources.limits.memory) : null;
    if (prof.role === "stress") {
        const mem = memoryUse(cdef.image, cdef.command, cdef.args);
        cs.logs.push(`stress: info: [1] dispatching hogs: 0 cpu, 0 io, 1 vm, 0 hdd`);
        const t = stressTimeout(cdef.command, cdef.args);
        if (limit !== null && mem > limit) {
            cs.endAt = TICK_SECONDS;
            cs.endCode = 137;
            cs.endReason = "OOMKilled";
        } else if (t !== null) cs.endAt = t;
        return;
    }
    if (prof.role === "shell" || (hasCommand && !isServerCommand(cdef))) {
        const tl = runScript(scriptText(cdef.command, cdef.args));
        cs.tl = tl;
        cs.endAt = tl.endAt;
        cs.endCode = tl.exitCode;
        return;
    }
    // a server
    const app = appInfo(cdef.image, cs.env);
    cs.app = app;
    if (app.missing) {
        cs.logs.push(`FATAL: environment variable ${app.missing} is not set`);
        cs.endAt = TICK_SECONDS;
        cs.endCode = 1;
    } else if (app.crashes) {
        cs.logs.push("FATAL: this version cannot read its config file");
        cs.endAt = TICK_SECONDS;
        cs.endCode = 1;
    } else {
        cs.logs.push(`${app.profile.name} ${app.image.tag} starting`);
        if (app.delay) cs.logs.push(`warming up for ${app.delay}s...`);
    }
}

/** `command: ["sleep", "3600"]` on a server image is a script. Real server commands stay servers. */
function isServerCommand(cdef: any): boolean {
    const first = String((cdef.command ?? cdef.args ?? [])[0] ?? "");
    return /^(nginx|httpd|redis-server|postgres|caddy|\/docker-entrypoint\.sh|demo-app|\/app)/.test(first);
}

function flushLogs(cs: CS, age: number) {
    if (!cs.tl) return;
    for (const e of cs.tl.events) {
        if (e.op === "echo" && e.t <= age && !cs.logs.includes(`#${e.t}:${e.arg}`)) {
            cs.logs.push(`#${e.t}:${e.arg}`);
        }
    }
}

export const logLines = (cs: { logs: string[] }) => cs.logs.map((l) => l.replace(/^#\d+:/, ""));

function terminate(c: Cluster, pod: Obj, cs: CS, code: number, reason?: string) {
    flushLogs(cs, c.now - cs.startedAt);
    cs.phase = "terminated";
    cs.exitCode = code;
    cs.reason = reason ?? (code === 0 ? "Completed" : "Error");
    cs.finishedAt = c.now;
    cs.ready = false;
    cs.last = { reason: cs.reason, exitCode: code, at: c.now };
    if (cs.reason === "OOMKilled") c.event(pod, "Warning", "OOMKilling", `Memory cgroup out of memory: killed process in container ${cs.name}`);
}

// ---------- probes ----------
function probeHandler(c: Cluster, pod: Obj, cdef: any, cs: CS, probe: any, at: number): { ok: boolean; message: string } {
    const age = at - cs.startedAt;
    const ip = pod.status.podIP;
    if (probe.exec) {
        const cmd: string[] = probe.exec.command ?? [];
        const file = cmd.find((w, i) => i > 0 && w.startsWith("/"));
        if (/^(cat|ls|test|stat)$/.test(cmd[0] ?? "") && file) {
            const ok = cs.tl ? fileExistsAt(cs.tl, file, age) : false;
            return { ok, message: ok ? "" : `command "${cmd.join(" ")}" timed out` };
        }
        const text = scriptText(cmd.slice(0, 1), cmd.slice(1));
        const tl = runScript(text);
        return { ok: tl.exitCode === 0, message: tl.exitCode === 0 ? "" : `command exited with ${tl.exitCode}` };
    }
    const port = resolvePort(cdef, probe.httpGet?.port ?? probe.tcpSocket?.port);
    if (port === null || !cs.app) return { ok: false, message: `dial tcp ${ip}:${probe.httpGet?.port ?? probe.tcpSocket?.port}: connect: connection refused` };
    const path = probe.httpGet?.path ?? "/";
    const r = reply(cs.app, port, path, age, pod.metadata.name, cs.env, !!probe.tcpSocket);
    if (!r.ok) {
        return { ok: false, message: r.why === "refused" ? `dial tcp ${ip}:${port}: connect: connection refused` : r.why === "timeout" ? `Get "http://${ip}:${port}${path}": context deadline exceeded (Client.Timeout exceeded while awaiting headers)` : "EOF" };
    }
    if (probe.httpGet) {
        if (!cs.app.profile.http) return { ok: false, message: "EOF" };
        if (r.status >= 400) return { ok: false, message: `HTTP probe failed with statuscode: ${r.status}` };
    }
    return { ok: true, message: "" };
}

/** Run every probe that is due. Returns whether the container is ready. */
function runProbes(c: Cluster, pod: Obj, cdef: any, cs: CS): boolean {
    const kinds: ["startup" | "liveness" | "readiness", any][] = [
        ["startup", cdef.startupProbe],
        ["liveness", cdef.livenessProbe],
        ["readiness", cdef.readinessProbe],
    ];
    for (const [kind, probe] of kinds) {
        if (!probe) continue;
        if (kind !== "startup" && !cs.started) continue;
        if (cs.next[kind] === undefined) cs.next[kind] = cs.base + (probe.initialDelaySeconds ?? 0);
        let guard = 0;
        while (cs.next[kind] <= c.now && cs.phase === "running" && guard++ < 12) {
            if (kind !== "startup" && !cs.started) break;
            const at = cs.next[kind];
            const r = probeHandler(c, pod, cdef, cs, probe, at);
            cs.next[kind] = at + Math.max(1, probe.periodSeconds ?? 10);
            if (r.ok) {
                cs.fails[kind] = 0;
                if (kind === "startup") {
                    cs.started = true;
                    cs.base = at;
                } else if (kind === "readiness") {
                    cs.succ++;
                    if (cs.succ >= (probe.successThreshold ?? 1)) cs.rdy = true;
                }
            } else {
                cs.fails[kind]++;
                if (kind === "readiness") {
                    cs.succ = 0;
                    if (cs.fails.readiness >= (probe.failureThreshold ?? 3)) cs.rdy = false;
                }
                const label = kind[0].toUpperCase() + kind.slice(1);
                c.event(pod, "Warning", "Unhealthy", `${label} probe failed: ${r.message}`);
                if (cs.fails[kind] >= (probe.failureThreshold ?? 3) && kind !== "readiness") {
                    c.event(pod, "Normal", "Killing", `Container ${cdef.name} failed ${kind} probe, will be restarted`);
                    terminate(c, pod, cs, 137, "Error");
                    return false;
                }
            }
        }
    }
    if (!cs.started) return false;
    return cdef.readinessProbe ? cs.rdy : true;
}

// ---------- publishing the status like the real API ----------
function publish(c: Cluster, pod: Obj) {
    const rt: PodRt = pod._rt;
    const list = pod.spec.containers.map((cdef: any) => rt.c[cdef.name]);
    let phase = "Pending";
    const done = list.every((cs: CS) => cs.phase === "terminated");
    if (done && pod.spec.restartPolicy !== "Always") phase = list.every((cs: CS) => cs.exitCode === 0) ? "Succeeded" : pod.spec.restartPolicy === "Never" ? "Failed" : "Running";
    else if (list.some((cs: CS) => cs.everStarted)) phase = "Running";
    const allReady = list.every((cs: CS) => cs.ready && cs.phase === "running");
    pod.status.phase = phase;
    const sched = pod.status.conditions?.find((x: any) => x.type === "PodScheduled") ?? { type: "PodScheduled", status: "True" };
    pod.status.conditions = [sched, { type: "Initialized", status: "True" }, { type: "ContainersReady", status: allReady ? "True" : "False" }, { type: "Ready", status: allReady && phase === "Running" ? "True" : "False" }];
    pod.status.containerStatuses = list.map((cs: CS) => ({
        name: cs.name,
        ready: cs.ready && cs.phase === "running",
        restartCount: cs.restarts,
        image: cs.image,
        started: cs.phase === "running",
        state:
            cs.phase === "running"
                ? { running: { startedAt: cs.startedAt } }
                : cs.phase === "terminated"
                  ? { terminated: { exitCode: cs.exitCode, reason: cs.reason, finishedAt: cs.finishedAt } }
                  : { waiting: { reason: cs.reason, message: cs.message } },
        lastState: cs.last ? { terminated: { exitCode: cs.last.exitCode, reason: cs.last.reason, finishedAt: cs.last.at } } : {},
    }));
}

/** The STATUS column of kubectl get pods */
export function podStatusText(p: Obj): string {
    if (p.metadata.deletionTimestamp) return "Terminating";
    const phase = p.status?.phase ?? "Pending";
    const cs: any[] = p.status?.containerStatuses ?? [];
    for (const s of cs) {
        if (s.state?.waiting?.reason) return s.state.waiting.reason;
        if (s.state?.terminated?.reason) return s.state.terminated.reason;
    }
    return phase === "Succeeded" ? "Completed" : phase === "Failed" ? "Error" : phase;
}

// ---------- metrics (what metrics-server would report) ----------
export const LOAD_MILLICORES = 400;

/** CPU in millicores one pod uses: 1m idle plus its share of every load generator aimed at its Service */
export function podCpu(c: Cluster, pod: Obj): number {
    if (pod.status?.phase !== "Running") return 0;
    let use = 1;
    for (const gen of c.livePods()) {
        const rt: PodRt | undefined = gen._rt;
        if (!rt) continue;
        for (const cs of Object.values(rt.c)) {
            if (cs.phase !== "running" || !cs.tl?.loadgen) continue;
            const svc = c.find("Service", cs.tl.loadgen.host.split(".")[0], cs.tl.loadgen.host.split(".")[1] ?? gen.metadata.namespace);
            if (!svc?.spec.selector || svc.metadata.namespace !== pod.metadata.namespace) continue;
            if (!matchSelector(svc.spec.selector, pod.metadata.labels ?? {})) continue;
            const backing = c.livePods(svc.metadata.namespace).filter((q) => isReady(q) && matchSelector(svc.spec.selector, q.metadata.labels ?? {}));
            if (isReady(pod) && backing.length) use += LOAD_MILLICORES / backing.length;
        }
    }
    const limit = pod.spec.containers.reduce((s: number, x: any) => s + parseCpu(x.resources?.limits?.cpu), 0);
    const all = pod.spec.containers.every((x: any) => x.resources?.limits?.cpu);
    return all && limit ? Math.min(use, limit) : Math.round(use * 100) / 100;
}

export function podMem(pod: Obj): number {
    return pod.spec.containers.reduce((s: number, x: any) => s + memoryUse(x.image, x.command, x.args), 0);
}
