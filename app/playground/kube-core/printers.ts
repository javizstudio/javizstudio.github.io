/* eslint-disable @typescript-eslint/no-explicit-any */
// How kubectl shows things: get tables, describe, YAML, JSON and jsonpath.

import { stringify } from "@/lib/k8s-sim/yaml";
import type { Cluster } from "./cluster";
import { nodeAlloc, nodeUsed, podCpu, podMem, podRequests, podStatusText } from "./kubelet";
import { endpointsFor } from "./net";
import { BASE_TIME, fmtAge, fmtCpu, fmtMem, parseCpu, parseMem, publicView, table, infoFor, out, type Line, type Obj } from "./model";

export const iso = (secs: number) => new Date(BASE_TIME + secs * 1000).toISOString().replace(/\.\d+Z$/, "Z");
const age = (c: Cluster, o: Obj) => fmtAge(c.now - o.metadata.creationTimestamp);
const groupName = (kind: string) => {
    const v = infoFor(kind)?.apiVersion ?? "v1";
    return v.includes("/") ? v.split("/")[0] : "";
};

/** "deployment.apps/web" */
export function resName(o: Obj): string {
    const g = o.kind === "Namespace" ? "" : groupName(o.kind);
    return `${o.kind.toLowerCase()}${g ? "." + g : ""}/${o.metadata.name}`;
}

// ---------- get tables ----------
function podRestarts(c: Cluster, p: Obj): string {
    const cs: any[] = p.status?.containerStatuses ?? [];
    const n = cs.reduce((s, x) => s + x.restartCount, 0);
    const lastAt = Math.max(0, ...cs.map((x) => x.lastState?.terminated?.finishedAt ?? 0));
    return n > 0 && lastAt ? `${n} (${fmtAge(c.now - lastAt)} ago)` : String(n);
}

const portsOf = (s: Obj) =>
    (s.spec.ports ?? []).map((p: any) => (p.nodePort ? `${p.port}:${p.nodePort}/${p.protocol}` : `${p.port}/${p.protocol}`)).join(",") || "<none>";

const externalIp = (s: Obj) => (s.spec.type === "LoadBalancer" ? (s.status?.loadBalancer?.ingress?.[0]?.ip ?? "<pending>") : "<none>");

export function endpointsText(c: Cluster, svc: Obj): string {
    const all: string[] = [];
    (svc.spec.ports ?? []).forEach((_: any, i: number) => {
        for (const e of endpointsFor(c, svc, i).ready) all.push(`${e.ip}:${e.port ?? "?"}`);
    });
    return all.length ? (all.length > 3 ? `${all.slice(0, 3).join(",")} + ${all.length - 3} more...` : all.join(",")) : "<none>";
}

const sel = (m?: Record<string, string>) => (m && Object.keys(m).length ? Object.entries(m).map(([k, v]) => `${k}=${v}`).join(",") : "<none>");

export function hpaTarget(h: Obj): string {
    const goal = (h.spec.metrics ?? []).find((m: any) => m.resource?.name === "cpu")?.resource?.target?.averageUtilization;
    const cur = h.status?.currentMetrics?.[0]?.resource?.current?.averageUtilization;
    return `${cur === undefined ? "<unknown>" : cur + "%"}/${goal ?? "?"}%`;
}

export function jobStatusText(j: Obj): string {
    const t = j.status?.conditions?.[0]?.type;
    return t === "Complete" ? "Complete" : t === "Failed" ? "Failed" : "Running";
}

type Cols = { head: string[]; row: (o: Obj) => string[]; wideHead?: string[]; wideRow?: (o: Obj) => string[] };

function columns(c: Cluster, kind: string): Cols {
    const A = (o: Obj) => age(c, o);
    switch (kind) {
        case "Pod":
            return {
                head: ["NAME", "READY", "STATUS", "RESTARTS", "AGE"],
                row: (p) => [p.metadata.name, `${(p.status?.containerStatuses ?? []).filter((x: any) => x.ready).length}/${p.spec.containers.length}`, podStatusText(p), podRestarts(c, p), A(p)],
                wideHead: ["IP", "NODE"],
                wideRow: (p) => [p.status?.podIP ?? "<none>", p.spec.nodeName ?? "<none>"],
            };
        case "Deployment":
            return {
                head: ["NAME", "READY", "UP-TO-DATE", "AVAILABLE", "AGE"],
                row: (d) => [d.metadata.name, `${d.status?.readyReplicas ?? 0}/${d.spec.replicas}`, String(d.status?.updatedReplicas ?? 0), String(d.status?.availableReplicas ?? 0), A(d)],
                wideHead: ["CONTAINERS", "IMAGES", "SELECTOR"],
                wideRow: (d) => [d.spec.template.spec.containers.map((x: any) => x.name).join(","), d.spec.template.spec.containers.map((x: any) => x.image).join(","), sel(d.spec.selector.matchLabels)],
            };
        case "ReplicaSet":
            return {
                head: ["NAME", "DESIRED", "CURRENT", "READY", "AGE"],
                row: (r) => [r.metadata.name, String(r.spec.replicas), String(r.status?.replicas ?? 0), String(r.status?.readyReplicas ?? 0), A(r)],
                wideHead: ["CONTAINERS", "IMAGES", "SELECTOR"],
                wideRow: (r) => [r.spec.template.spec.containers.map((x: any) => x.name).join(","), r.spec.template.spec.containers.map((x: any) => x.image).join(","), sel(r.spec.selector.matchLabels)],
            };
        case "StatefulSet":
            return { head: ["NAME", "READY", "AGE"], row: (s) => [s.metadata.name, `${s.status?.readyReplicas ?? 0}/${s.spec.replicas}`, A(s)] };
        case "DaemonSet":
            return {
                head: ["NAME", "DESIRED", "CURRENT", "READY", "UP-TO-DATE", "AVAILABLE", "NODE SELECTOR", "AGE"],
                row: (d) => [d.metadata.name, String(d.status?.desiredNumberScheduled ?? 0), String(d.status?.currentNumberScheduled ?? 0), String(d.status?.numberReady ?? 0), String(d.status?.updatedNumberScheduled ?? 0), String(d.status?.numberAvailable ?? 0), sel(d.spec.template.spec.nodeSelector), A(d)],
            };
        case "Job":
            return {
                head: ["NAME", "STATUS", "COMPLETIONS", "DURATION", "AGE"],
                row: (j) => [j.metadata.name, jobStatusText(j), `${j.status?.succeeded ?? 0}/${j.spec.completions}`, j.status?.startTime !== undefined ? fmtAge((j.status.completionTime ?? j.status.failedAt ?? c.now) - j.status.startTime) : "", A(j)],
            };
        case "CronJob":
            return {
                head: ["NAME", "SCHEDULE", "TIMEZONE", "SUSPEND", "ACTIVE", "LAST SCHEDULE", "AGE"],
                row: (j) => [j.metadata.name, j.spec.schedule, "<none>", j.spec.suspend ? "True" : "False", String(j.status?.active?.length ?? 0), j.status?.lastScheduleTime !== undefined ? fmtAge(c.now - j.status.lastScheduleTime) : "<none>", A(j)],
            };
        case "Service":
            return {
                head: ["NAME", "TYPE", "CLUSTER-IP", "EXTERNAL-IP", "PORT(S)", "AGE"],
                row: (s) => [s.metadata.name, s.spec.type, s.spec.clusterIP, externalIp(s), portsOf(s), A(s)],
                wideHead: ["SELECTOR"],
                wideRow: (s) => [sel(s.spec.selector)],
            };
        case "Endpoints":
            return { head: ["NAME", "ENDPOINTS", "AGE"], row: (e) => [e.metadata.name, endpointsText(c, c.find("Service", e.metadata.name, e.metadata.namespace)!), A(e)] };
        case "Ingress":
            return {
                head: ["NAME", "CLASS", "HOSTS", "ADDRESS", "PORTS", "AGE"],
                row: (i) => [i.metadata.name, i.spec.ingressClassName ?? "<none>", (i.spec.rules ?? []).map((r: any) => r.host ?? "*").join(",") || "*", i.status?.loadBalancer?.ingress?.[0]?.ip ?? "", "80", A(i)],
            };
        case "HorizontalPodAutoscaler":
            return {
                head: ["NAME", "REFERENCE", "TARGETS", "MINPODS", "MAXPODS", "REPLICAS", "AGE"],
                row: (h) => [h.metadata.name, `${h.spec.scaleTargetRef.kind}/${h.spec.scaleTargetRef.name}`, hpaTarget(h), String(h.spec.minReplicas), String(h.spec.maxReplicas), String(h.status?.currentReplicas ?? 0), A(h)],
            };
        case "Node":
            return {
                head: ["NAME", "STATUS", "ROLES", "AGE", "VERSION"],
                row: (n) => [n.metadata.name, n.spec.unschedulable ? "Ready,SchedulingDisabled" : "Ready", "node-role.kubernetes.io/control-plane" in (n.metadata.labels ?? {}) ? "control-plane" : "<none>", A(n), n.status.nodeInfo.kubeletVersion],
                wideHead: ["INTERNAL-IP"],
                wideRow: (n) => [n.status.addresses[0].address],
            };
        case "Namespace":
            return { head: ["NAME", "STATUS", "AGE"], row: (n) => [n.metadata.name, n.status?.phase ?? "Active", A(n)] };
        case "ConfigMap":
            return { head: ["NAME", "DATA", "AGE"], row: (m) => [m.metadata.name, String(Object.keys(m.data ?? {}).length), A(m)] };
        case "Secret":
            return { head: ["NAME", "TYPE", "DATA", "AGE"], row: (m) => [m.metadata.name, m.type ?? "Opaque", String(Object.keys(m.data ?? {}).length), A(m)] };
        case "ServiceAccount":
            return { head: ["NAME", "SECRETS", "AGE"], row: (m) => [m.metadata.name, "0", A(m)] };
        case "PersistentVolumeClaim":
            return {
                head: ["NAME", "STATUS", "VOLUME", "CAPACITY", "ACCESS MODES", "STORAGECLASS", "AGE"],
                row: (v) => [v.metadata.name, v.metadata.deletionTimestamp ? "Terminating" : (v.status?.phase ?? "Pending"), v.spec.volumeName ?? "", v.status?.capacity?.storage ?? "", (v.spec.accessModes ?? []).map((m: string) => ({ ReadWriteOnce: "RWO", ReadWriteMany: "RWX", ReadOnlyMany: "ROX" })[m] ?? m).join(","), v.spec.storageClassName ?? "", A(v)],
            };
        case "PersistentVolume":
            return {
                head: ["NAME", "CAPACITY", "ACCESS MODES", "RECLAIM POLICY", "STATUS", "CLAIM", "STORAGECLASS", "AGE"],
                row: (v) => [v.metadata.name, v.spec.capacity.storage, "RWO", v.spec.persistentVolumeReclaimPolicy, v.status.phase, `${v.spec.claimRef.namespace}/${v.spec.claimRef.name}`, v.spec.storageClassName, A(v)],
            };
        case "Role":
        case "ClusterRole":
            return { head: ["NAME", "CREATED AT"], row: (r) => [r.metadata.name, iso(r.metadata.creationTimestamp)] };
        case "RoleBinding":
        case "ClusterRoleBinding":
            return { head: ["NAME", "ROLE", "AGE"], row: (b: any) => [b.metadata.name, `${b.roleRef.kind}/${b.roleRef.name}`, A(b)] };
        default:
            return { head: ["NAME", "AGE"], row: (o) => [o.metadata.name, A(o)] };
    }
}

export function getTable(c: Cluster, kind: string, objs: Obj[], opts: { wide?: boolean; allNs?: boolean; labels?: boolean; prefix?: boolean }): Line[] {
    const cols = columns(c, kind);
    const head = [...(opts.allNs ? ["NAMESPACE"] : []), ...cols.head, ...(opts.wide ? (cols.wideHead ?? []) : []), ...(opts.labels ? ["LABELS"] : [])];
    const rows = objs.map((o) => {
        const base = cols.row(o);
        if (opts.prefix) base[0] = resName(o);
        return [...(opts.allNs ? [o.metadata.namespace ?? ""] : []), ...base, ...(opts.wide ? (cols.wideRow?.(o) ?? []) : []), ...(opts.labels ? [Object.entries(o.metadata.labels ?? {}).map(([k, v]) => `${k}=${v}`).join(",") || "<none>"] : [])];
    });
    return table([head, ...rows]);
}

// ---------- yaml / json / jsonpath ----------
const TIME_KEYS = /(Timestamp|At|Time)$/;

/** What `-o yaml` shows: private fields removed, times written as dates. */
export function view(o: any): any {
    const clean = (v: any, key = ""): any => {
        if (Array.isArray(v)) return v.map((x) => clean(x));
        if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x, k)]));
        if (typeof v === "number" && TIME_KEYS.test(key) && key !== "failedAt") return iso(v);
        return v;
    };
    return clean(publicView(o));
}

export const toYaml = (o: any) => stringify(view(o));
export const toJson = (o: any) => JSON.stringify(view(o), null, 2);

function pathParts(path: string): string[] {
    const parts: string[] = [];
    let cur = "";
    for (let i = 0; i < path.length; i++) {
        const ch = path[i];
        if (ch === "\\" && path[i + 1] === ".") {
            cur += ".";
            i++;
        } else if (ch === ".") {
            if (cur) parts.push(cur);
            cur = "";
        } else if (ch === "[") {
            if (cur) parts.push(cur);
            const end = path.indexOf("]", i);
            parts.push(path.slice(i, end + 1));
            cur = "";
            i = end;
        } else cur += ch;
    }
    if (cur) parts.push(cur);
    return parts;
}

function evalPath(root: any, path: string): any[] {
    let cur: any[] = [root];
    for (const part of pathParts(path.replace(/^\./, "").trim())) {
        const next: any[] = [];
        for (const v of cur) {
            if (v === undefined || v === null) continue;
            if (part === "[*]") next.push(...(Array.isArray(v) ? v : Object.values(v)));
            else if (/^\[\d+\]$/.test(part)) next.push(v[Number(part.slice(1, -1))]);
            else next.push(v[part]);
        }
        cur = next;
    }
    return cur.filter((x) => x !== undefined);
}

const show = (v: any): string => (typeof v === "object" && v !== null ? JSON.stringify(v) : String(v));

export function jsonpath(root: any, template: string): string {
    const parts: string[] = [];
    const re = /\{([^}]*)\}/g;
    let last = 0;
    let m: RegExpExecArray | null;
    const tokens: { text?: string; expr?: string }[] = [];
    while ((m = re.exec(template))) {
        if (m.index > last) tokens.push({ text: template.slice(last, m.index) });
        tokens.push({ expr: m[1].trim() });
        last = re.lastIndex;
    }
    if (last < template.length) tokens.push({ text: template.slice(last) });
    const run = (list: typeof tokens, ctx: any) => {
        let res = "";
        for (let i = 0; i < list.length; i++) {
            const t = list[i];
            if (t.text !== undefined) res += t.text;
            else if (t.expr!.startsWith("range ")) {
                let depth = 1;
                let j = i + 1;
                while (j < list.length && depth > 0) {
                    if (list[j].expr?.startsWith("range ")) depth++;
                    if (list[j].expr === "end") depth--;
                    j++;
                }
                for (const item of evalPath(ctx, t.expr!.slice(6))) res += run(list.slice(i + 1, j - 1), item);
                i = j - 1;
            } else if (t.expr!.startsWith('"')) res += JSON.parse(t.expr!.replace(/\\n/g, "\\n"));
            else res += evalPath(ctx, t.expr!).map(show).join(" ");
        }
        return res;
    };
    parts.push(run(tokens, root));
    return parts.join("");
}

// ---------- describe ----------
const kv = (k: string, v: string, width = 18) => out(`${(k + ":").padEnd(Math.max(width, k.length + 3))}${v}`);

function eventLines(c: Cluster, o: Obj): Line[] {
    const evs = c.events.filter((e) => e.kind === o.kind && e.name === o.metadata.name && e.ns === (o.metadata.namespace ?? "default"));
    if (!evs.length) return [out("Events:             <none>")];
    return [out("Events:"), ...table([["  Type", "Reason", "Age", "From", "Message"], ...evs.slice(-12).map((e) => ["  " + e.type, e.reason, e.count > 1 ? `${fmtAge(c.now - e.last)} (x${e.count} over ${fmtAge(c.now - e.first)})` : fmtAge(c.now - e.last), e.source, e.message])])];
}

function probeText(kind: string, p: any, port?: string): string {
    const h = p.httpGet ? `http-get http://:${p.httpGet.port}${p.httpGet.path ?? "/"}` : p.tcpSocket ? `tcp-socket :${p.tcpSocket.port}` : `exec [${(p.exec?.command ?? []).join(" ")}]`;
    void port;
    return `${kind}: ${h} delay=${p.initialDelaySeconds ?? 0}s timeout=${p.timeoutSeconds ?? 1}s period=${p.periodSeconds ?? 10}s #success=${p.successThreshold ?? 1} #failure=${p.failureThreshold ?? 3}`;
}

function containerLines(cdef: any, status: any, indent = "  "): Line[] {
    const L: Line[] = [out(`${indent}${cdef.name}:`)];
    const i2 = indent + "  ";
    const k = (key: string, v: string) => out(`${i2}${(key + ":").padEnd(16)}${v}`);
    const sub = (key: string, v: string) => out(`${i2}  ${(key + ":").padEnd(14)}${v}`);
    L.push(k("Image", cdef.image));
    L.push(k("Port", (cdef.ports ?? []).map((p: any) => `${p.containerPort}/${p.protocol ?? "TCP"}`).join(", ") || "<none>"));
    if (status) {
        const s = status.state ?? {};
        if (s.running) L.push(k("State", "Running"));
        else if (s.waiting) L.push(k("State", "Waiting"), sub("Reason", s.waiting.reason));
        else if (s.terminated) L.push(k("State", "Terminated"), sub("Reason", s.terminated.reason), sub("Exit Code", String(s.terminated.exitCode)));
        const last = status.lastState?.terminated;
        if (last) L.push(k("Last State", "Terminated"), sub("Reason", last.reason), sub("Exit Code", String(last.exitCode)));
        L.push(k("Ready", status.ready ? "True" : "False"), k("Restart Count", String(status.restartCount)));
    }
    const r = cdef.resources ?? {};
    if (r.limits) L.push(out(`${i2}Limits:`), ...Object.entries(r.limits).map(([key, v]) => out(`${i2}  ${key}:  ${v}`)));
    if (r.requests) L.push(out(`${i2}Requests:`), ...Object.entries(r.requests).map(([key, v]) => out(`${i2}  ${key}:  ${v}`)));
    if (cdef.livenessProbe) L.push(k("Liveness", probeText("", cdef.livenessProbe).slice(2)));
    if (cdef.readinessProbe) L.push(k("Readiness", probeText("", cdef.readinessProbe).slice(2)));
    if (cdef.startupProbe) L.push(k("Startup", probeText("", cdef.startupProbe).slice(2)));
    const env = [
        ...(cdef.envFrom ?? []).map((e: any) => `${i2}  <set to the ${e.configMapRef ? "config map" : "secret"} '${(e.configMapRef ?? e.secretRef).name}'>  Optional: false`),
        ...(cdef.env ?? []).map((e: any) =>
            e.valueFrom?.configMapKeyRef
                ? `${i2}  ${e.name}:  <set to the key '${e.valueFrom.configMapKeyRef.key}' of config map '${e.valueFrom.configMapKeyRef.name}'>  Optional: false`
                : e.valueFrom?.secretKeyRef
                  ? `${i2}  ${e.name}:  <set to the key '${e.valueFrom.secretKeyRef.key}' in secret '${e.valueFrom.secretKeyRef.name}'>  Optional: false`
                  : `${i2}  ${e.name}:  ${e.value ?? ""}`,
        ),
    ];
    L.push(k("Environment", env.length ? "" : "<none>"), ...env.map(out));
    if (cdef.volumeMounts?.length) L.push(out(`${i2}Mounts:`), ...cdef.volumeMounts.map((m: any) => out(`${i2}  ${m.mountPath} from ${m.name} (rw)`)));
    return L;
}

function qos(p: Obj): string {
    const cs = p.spec.containers;
    const any = cs.some((x: any) => x.resources?.requests || x.resources?.limits);
    if (!any) return "BestEffort";
    const g = cs.every((x: any) => x.resources?.limits?.cpu && x.resources?.limits?.memory && (x.resources?.requests?.cpu ?? x.resources.limits.cpu) === x.resources.limits.cpu && (x.resources?.requests?.memory ?? x.resources.limits.memory) === x.resources.limits.memory);
    return g ? "Guaranteed" : "Burstable";
}

export function describe(c: Cluster, o: Obj): Line[] {
    const ns = o.metadata.namespace;
    const head: Line[] = [kv("Name", o.metadata.name), ...(ns ? [kv("Namespace", ns)] : [])];
    const labels = Object.entries(o.metadata.labels ?? {}).map(([k, v]) => `${k}=${v}`);
    const lab = (l: string[]) => (l.length ? [kv("Labels", l[0]), ...l.slice(1).map((x) => out(" ".repeat(18) + x))] : [kv("Labels", "<none>")]);
    const anns = Object.entries(o.metadata.annotations ?? {}).map(([k, v]) => `${k}: ${v}`);
    const ann = anns.length ? [kv("Annotations", anns[0]), ...anns.slice(1).map((x) => out(" ".repeat(18) + x))] : [kv("Annotations", "<none>")];
    switch (o.kind) {
        case "Pod": {
            const owner = o.metadata.ownerReferences?.[0];
            const L: Line[] = [
                ...head,
                kv("Service Account", o.spec.serviceAccountName),
                kv("Node", o.spec.nodeName ? `${o.spec.nodeName}/${c.find("Node", o.spec.nodeName)!.status.addresses[0].address}` : "<none>"),
                ...(o.spec.nodeName ? [kv("Start Time", new Date(BASE_TIME + o.metadata.creationTimestamp * 1000).toUTCString())] : []),
                ...lab(labels),
                ...ann,
                kv("Status", o.metadata.deletionTimestamp ? "Terminating" : (o.status?.phase ?? "Pending")),
                kv("IP", o.status?.podIP ?? ""),
                kv("Controlled By", owner ? `${owner.kind}/${owner.name}` : "<none>"),
                out("Containers:"),
            ];
            for (const cdef of o.spec.containers) L.push(...containerLines(cdef, o.status?.containerStatuses?.find((s: any) => s.name === cdef.name)));
            L.push(out("Conditions:"), out("  Type                        Status"), ...(o.status?.conditions ?? []).map((x: any) => out(`  ${x.type.padEnd(28)}${x.status}`)));
            if (o.spec.volumes?.length) {
                L.push(out("Volumes:"));
                for (const v of o.spec.volumes) {
                    const src = v.configMap ? `ConfigMap (a volume populated by a ConfigMap)\n    Name:  ${v.configMap.name}` : v.secret ? `Secret (a volume populated by a Secret)\n    SecretName:  ${v.secret.secretName}` : v.persistentVolumeClaim ? `PersistentVolumeClaim (a reference to a PersistentVolumeClaim in the same namespace)\n    ClaimName:  ${v.persistentVolumeClaim.claimName}` : "EmptyDir (a temporary directory that shares a pod's lifetime)";
                    L.push(...`  ${v.name}:\n    Type:  ${src}`.split("\n").map(out));
                }
            }
            L.push(kv("QoS Class", qos(o)), kv("Node-Selectors", sel(o.spec.nodeSelector)));
            const tol = o.spec.tolerations ?? [];
            L.push(kv("Tolerations", tol.length ? tol.map((t: any) => `${t.key ?? ""}${t.operator === "Exists" ? "" : "=" + (t.value ?? "")}:${t.effect ?? ""} op=${t.operator ?? "Equal"}`).join("; ") : "node.kubernetes.io/not-ready:NoExecute op=Exists for 300s"));
            return [...L, ...eventLines(c, o)];
        }
        case "Deployment": {
            const st = o.status ?? {};
            const ru = o.spec.strategy.rollingUpdate;
            const rss = c.list("ReplicaSet", ns).filter((r) => r.metadata.ownerReferences?.some((x) => x.uid === o.metadata.uid));
            const hashNew = rss.find((r) => r.status?.replicas !== undefined && JSON.stringify(r.spec.template.spec) === JSON.stringify(o.spec.template.spec));
            const L: Line[] = [
                ...head,
                kv("CreationTimestamp", new Date(BASE_TIME + o.metadata.creationTimestamp * 1000).toUTCString()),
                ...lab(labels),
                kv("Annotations", `deployment.kubernetes.io/revision: ${Math.max(0, ...rss.map((r) => Number(r.metadata.annotations?.["deployment.kubernetes.io/revision"] ?? 0)))}`),
                kv("Selector", sel(o.spec.selector.matchLabels)),
                kv("Replicas", `${o.spec.replicas} desired | ${st.updatedReplicas ?? 0} updated | ${st.replicas ?? 0} total | ${st.availableReplicas ?? 0} available | ${st.unavailableReplicas ?? 0} unavailable`),
                kv("StrategyType", o.spec.strategy.type),
                kv("MinReadySeconds", "0"),
                ...(ru ? [kv("RollingUpdateStrategy", `${ru.maxUnavailable} max unavailable, ${ru.maxSurge} max surge`)] : []),
                out("Pod Template:"),
                out(`  Labels:  ${labels.length ? Object.entries(o.spec.template.metadata?.labels ?? {}).map(([k, v]) => `${k}=${v}`).join(",") : "<none>"}`),
                out("  Containers:"),
            ];
            for (const cdef of o.spec.template.spec.containers) L.push(...containerLines(cdef, null, "   "));
            L.push(out("Conditions:"), out("  Type           Status  Reason"), ...(st.conditions ?? []).map((x: any) => out(`  ${x.type.padEnd(15)}${x.status.padEnd(8)}${x.reason}`)));
            const olds = rss.filter((r) => r !== hashNew && r.spec.replicas > 0).map((r) => `${r.metadata.name} (${r.status?.replicas ?? 0}/${r.spec.replicas} replicas created)`);
            L.push(kv("OldReplicaSets", olds.join(", ") || "<none>"), kv("NewReplicaSet", hashNew ? `${hashNew.metadata.name} (${hashNew.status?.replicas ?? 0}/${hashNew.spec.replicas} replicas created)` : "<none>"));
            const evs = c.events.filter((e) => e.kind === "Deployment" && e.name === o.metadata.name && e.ns === ns);
            L.push(out("Events:"), ...table([["  Type", "Reason", "Age", "From", "Message"], ...evs.slice(-10).map((e) => ["  " + e.type, e.reason, fmtAge(c.now - e.last), e.source, e.message])]));
            return L;
        }
        case "Service": {
            const L: Line[] = [...head, ...lab(labels), ...ann, kv("Selector", sel(o.spec.selector)), kv("Type", o.spec.type), kv("IP Family Policy", "SingleStack"), kv("IP Families", "IPv4"), kv("IP", o.spec.clusterIP), kv("IPs", o.spec.clusterIP)];
            if (o.spec.type === "LoadBalancer") L.push(kv("LoadBalancer Ingress", o.status?.loadBalancer?.ingress?.[0]?.ip ?? "<pending>"));
            o.spec.ports.forEach((p: any, i: number) => {
                const nm = p.name ? `${p.name}` : "<unset>";
                L.push(kv("Port", `${nm}  ${p.port}/${p.protocol}`), kv("TargetPort", `${p.targetPort}/${p.protocol}`));
                if (p.nodePort) L.push(kv("NodePort", `${nm}  ${p.nodePort}/${p.protocol}`));
                const eps = endpointsFor(c, o, i).ready.map((e) => `${e.ip}:${e.port}`);
                L.push(kv("Endpoints", eps.join(",") || "<none>"));
            });
            L.push(kv("Session Affinity", "None"));
            return [...L, ...eventLines(c, o)];
        }
        case "Node": {
            const used = nodeUsed(c, o.metadata.name);
            const a = nodeAlloc(o);
            const pods = c.pods().filter((p) => p.spec.nodeName === o.metadata.name);
            const lim = pods.reduce((s, p) => s + p.spec.containers.reduce((x: number, y: any) => x + parseCpu(y.resources?.limits?.cpu), 0), 0);
            const limMem = pods.reduce((s, p) => s + p.spec.containers.reduce((x: number, y: any) => x + parseMem(y.resources?.limits?.memory), 0), 0);
            const taints = (o.spec.taints ?? []).map((t: any) => `${t.key}${t.value ? "=" + t.value : ""}:${t.effect}`);
            return [
                ...head,
                kv("Roles", "node-role.kubernetes.io/control-plane" in (o.metadata.labels ?? {}) ? "control-plane" : "<none>"),
                ...lab(labels),
                kv("Taints", taints.length ? taints[0] : "<none>"),
                ...taints.slice(1).map((t: string) => out(" ".repeat(18) + t)),
                kv("Unschedulable", o.spec.unschedulable ? "true" : "false"),
                out("Capacity:"),
                ...Object.entries(o.status.capacity).map(([k, v]) => out(`  ${k}:  ${v}`)),
                out("Allocatable:"),
                ...Object.entries(o.status.allocatable).map(([k, v]) => out(`  ${k}:  ${v}`)),
                out(`Non-terminated Pods:          (${pods.filter((p) => p.status?.phase !== "Succeeded" && p.status?.phase !== "Failed").length} in total)`),
                ...table([["  Namespace", "Name", "CPU Requests", "Memory Requests"], ...pods.map((p) => ["  " + p.metadata.namespace, p.metadata.name, `${fmtCpu(podRequests(p).cpu)} (${Math.round((podRequests(p).cpu / a.cpu) * 100)}%)`, `${fmtMem(podRequests(p).mem)} (${Math.round((podRequests(p).mem / a.mem) * 100)}%)`])]),
                out("Allocated resources:"),
                ...table([
                    ["  Resource", "Requests", "Limits"],
                    ["  cpu", `${fmtCpu(used.cpu)} (${Math.round((used.cpu / a.cpu) * 100)}%)`, `${fmtCpu(lim)} (${Math.round((lim / a.cpu) * 100)}%)`],
                    ["  memory", `${fmtMem(used.mem)} (${Math.round((used.mem / a.mem) * 100)}%)`, `${fmtMem(limMem)} (${Math.round((limMem / a.mem) * 100)}%)`],
                ]),
                ...eventLines(c, o),
            ];
        }
        default: {
            const body = toYaml({ ...(o.spec ? { Spec: o.spec } : {}), ...(o.data ? { Data: o.kind === "Secret" ? Object.fromEntries(Object.keys(o.data).map((k) => [k, `${String(o.data[k]).length} bytes`])) : o.data } : {}) });
            return [...head, ...lab(labels), ...ann, ...body.trimEnd().split("\n").map(out), ...eventLines(c, o)];
        }
    }
}

export function topPods(c: Cluster, pods: Obj[], allNs: boolean): Line[] {
    return table([[...(allNs ? ["NAMESPACE"] : []), "NAME", "CPU(cores)", "MEMORY(bytes)"], ...pods.filter((p) => p.status?.phase === "Running").map((p) => [...(allNs ? [p.metadata.namespace ?? ""] : []), p.metadata.name, `${Math.round(podCpu(c, p))}m`, `${podMem(p)}Mi`])]);
}

export function topNodes(c: Cluster): Line[] {
    return table([
        ["NAME", "CPU(cores)", "CPU%", "MEMORY(bytes)", "MEMORY%"],
        ...c.nodes().map((n) => {
            const pods = c.pods().filter((p) => p.spec.nodeName === n.metadata.name && p.status?.phase === "Running");
            const cpu = Math.round(pods.reduce((s, p) => s + podCpu(c, p), 0)) + 100;
            const mem = pods.reduce((s, p) => s + podMem(p), 0) + 600;
            const a = nodeAlloc(n);
            return [n.metadata.name, `${cpu}m`, `${Math.round((cpu / a.cpu) * 100)}%`, `${mem}Mi`, `${Math.round((mem / a.mem) * 100)}%`];
        }),
    ]);
}
