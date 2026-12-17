/* eslint-disable @typescript-eslint/no-explicit-any */
// kubectl for the simulated cluster: parses a command line and runs it against a Cluster.

import type { Cluster } from "./cluster";
import { TICK_SECONDS } from "./cluster";
import { podExec } from "./podshell";
import { commandPlan, jobFinished } from "./workloads";
import { checkImage } from "./registry";
import { pvOf } from "./volumes";
import { endpointsFor, evictFrom, ingressClassOf, podReady, revisionOf, isDaemonPod, podsOn } from "./controllers";
import {
    KINDS,
    KubeError,
    clone,
    fmtAge,
    infoFor,
    kindOf,
    parseLabelQuery,
    publicView,
    type KindInfo,
    type Obj,
} from "./model";
import { appProfile, upFor } from "./apps";
import { identityFromAws } from "./rbac";
import { SERVER } from "./aws";
import { authorize, forbiddenMessage, identityFor, type Identity } from "./rbac";
import { YamlError, parseAll, stringify } from "./yaml";

export type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };

export type Out = {
    lines: Line[];
    ok: boolean;
    verb: string;
    /** Plural of the first resource kind the command used, e.g. "pods" */
    resource?: string;
    name?: string;
    ns?: string;
    extra?: Record<string, any>;
};

// ---------- argument parsing ----------
const ALIASES: Record<string, string> = { n: "namespace", o: "output", l: "selector", f: "filename", A: "all-namespaces", c: "container", L: "label-columns", p: "patch", w: "watch", i: "stdin", t: "tty", r: "rm" };
const VALUE_FLAGS = new Set([
    "namespace", "output", "selector", "filename", "container", "label-columns", "as", "as-group", "context", "type", "image", "replicas", "port", "target-port", "name",
    "min", "max", "cpu-percent", "from-literal", "requests", "limits", "verb", "resource", "resource-name", "role", "clusterrole", "user", "group", "serviceaccount", "rule", "class",
    "to-revision", "tail", "field-selector", "patch", "env", "from", "restart", "current-replicas", "tcp", "cluster", "nodes", "nodes-min", "nodes-max", "region", "set", "set-string",
    "version", "repo", "timeout", "sort-by", "dry-run", "request-timeout", "since", "min-available", "max-unavailable", "hard", "schedule", "configuration-values", "kubernetes-version", "service-account-role-arn",
]);

export type Args = { pos: string[]; flags: Record<string, string[]> };

export function parseArgs(tokens: string[], valueFlags = VALUE_FLAGS): Args {
    const pos: string[] = [];
    const flags: Record<string, string[]> = {};
    const add = (k: string, v: string) => (flags[k] = [...(flags[k] ?? []), v]);
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (t === "--") {
            pos.push("--", ...tokens.slice(i + 1));
            break;
        }
        if (t.startsWith("--") && t.length > 2) {
            const eq = t.indexOf("=");
            const key = eq < 0 ? t.slice(2) : t.slice(2, eq);
            if (eq >= 0) add(key, t.slice(eq + 1));
            else if (valueFlags.has(key) && i + 1 < tokens.length) add(key, tokens[++i]);
            else add(key, "true");
        } else if (t.startsWith("-") && t.length > 1 && !/^-\d/.test(t)) {
            const body = t.slice(1);
            const key = ALIASES[body[0]] ?? body[0];
            if (body.length > 1 && !body.startsWith("=") && ALIASES[body[0]] && valueFlags.has(key)) add(key, body.slice(body[1] === "=" ? 2 : 1));
            else if (body.length > 1 && /^[A-Za-z]+$/.test(body) && !valueFlags.has(key)) for (const ch of body) add(ALIASES[ch] ?? ch, "true");
            else if (valueFlags.has(key) && i + 1 < tokens.length) add(key, tokens[++i]);
            else add(key, "true");
        } else pos.push(t);
    }
    return { pos, flags };
}

export const flag = (a: Args, k: string) => a.flags[k]?.[a.flags[k].length - 1];
export const hasFlag = (a: Args, k: string) => k in a.flags;

// ---------- output helpers ----------
const out = (text: string): Line => ({ kind: "out", text });
const info = (text: string): Line => ({ kind: "info", text });
const outs = (text: string): Line[] => text.split("\n").map(out);

export function table(rows: string[][]): Line[] {
    const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] ?? "").length)));
    return rows.map((r) => out(r.map((cell, i) => (i === r.length - 1 ? cell : (cell ?? "").padEnd(w[i] + 3))).join("")));
}

export function resName(o: Obj): string {
    const info = infoFor(o.kind);
    return `${o.kind.toLowerCase()}${info.group ? "." + info.group : ""}/${o.metadata.name}`;
}
const quotedName = (o: Obj) => {
    const info = infoFor(o.kind);
    return `${o.kind.toLowerCase()}${info.group ? "." + info.group : ""} "${o.metadata.name}"`;
};

const podStatus = (p: Obj) => (p.metadata.deletionTimestamp ? "Terminating" : p.status?.reason ?? p.status?.phase ?? "Pending");

function ingressHosts(o: Obj): string {
    const hosts = (o.spec.rules ?? []).map((r: any) => r.host).filter(Boolean);
    return hosts.length ? hosts.join(",") : "*";
}

function servicePorts(s: Obj): string {
    return s.spec.ports.map((p: any) => (p.nodePort ? `${p.port}:${p.nodePort}/${p.protocol}` : `${p.port}/${p.protocol}`)).join(",");
}

const lbHost = (o: Obj): string | undefined => o.status?.loadBalancer?.ingress?.[0]?.hostname;

type Printer = { head: string[]; wide?: string[]; row: (o: Obj, c: Cluster) => string[]; wideRow?: (o: Obj, c: Cluster) => string[] };

const age = (c: Cluster, o: Obj) => fmtAge(c.now - o.metadata.creationTimestamp);
const stamp = (c: Cluster, o: Obj) => new Date(Date.UTC(2025, 0, 3, 9, 0, 0) + (o.metadata.creationTimestamp ?? 0) * 1000).toISOString().replace(".000", "");

const PRINTERS: Record<string, Printer> = {
    Pod: {
        head: ["NAME", "READY", "STATUS", "RESTARTS", "AGE"],
        row: (p, c) => [p.metadata.name, `${podReady(p) ? p.spec.containers.length : 0}/${p.spec.containers.length}`, podStatus(p), String(p.status?.restartCount ?? 0), age(c, p)],
        wide: ["IP", "NODE"],
        wideRow: (p) => [p.status?.podIP ?? "<none>", p.spec.nodeName ?? "<none>"],
    },
    Deployment: {
        head: ["NAME", "READY", "UP-TO-DATE", "AVAILABLE", "AGE"],
        row: (d, c) => [d.metadata.name, `${d.status?.readyReplicas ?? 0}/${d.spec.replicas}`, String(d.status?.updatedReplicas ?? 0), String(d.status?.availableReplicas ?? 0), age(c, d)],
        wide: ["CONTAINERS", "IMAGES", "SELECTOR"],
        wideRow: (d) => [d.spec.template.spec.containers.map((x: any) => x.name).join(","), d.spec.template.spec.containers.map((x: any) => x.image).join(","), Object.entries(d.spec.selector.matchLabels ?? {}).map(([k, v]) => `${k}=${v}`).join(",")],
    },
    ReplicaSet: {
        head: ["NAME", "DESIRED", "CURRENT", "READY", "AGE"],
        row: (r, c) => [r.metadata.name, String(r.spec.replicas), String(r.status?.replicas ?? 0), String(r.status?.readyReplicas ?? 0), age(c, r)],
    },
    DaemonSet: {
        head: ["NAME", "DESIRED", "CURRENT", "READY", "UP-TO-DATE", "AVAILABLE", "AGE"],
        row: (d, c) => [d.metadata.name, String(d.status?.desiredNumberScheduled ?? 0), String(d.status?.currentNumberScheduled ?? 0), String(d.status?.numberReady ?? 0), String(d.status?.currentNumberScheduled ?? 0), String(d.status?.numberAvailable ?? 0), age(c, d)],
    },
    Service: {
        head: ["NAME", "TYPE", "CLUSTER-IP", "EXTERNAL-IP", "PORT(S)", "AGE"],
        row: (s, c) => [s.metadata.name, s.spec.type, s.spec.clusterIP, s.spec.type === "LoadBalancer" ? lbHost(s) ?? "<pending>" : "<none>", servicePorts(s), age(c, s)],
        wide: ["SELECTOR"],
        wideRow: (s) => [Object.entries(s.spec.selector ?? {}).map(([k, v]) => `${k}=${v}`).join(",") || "<none>"],
    },
    Endpoints: {
        head: ["NAME", "ENDPOINTS", "AGE"],
        row: (e, c) => [e.metadata.name, e._eps || "<none>", age(c, e)],
    },
    Node: {
        head: ["NAME", "STATUS", "ROLES", "AGE", "VERSION"],
        row: (n, c) => [n.metadata.name, (n.status.conditions[0].status === "True" ? "Ready" : "NotReady") + (n.spec.unschedulable ? ",SchedulingDisabled" : ""), "<none>", age(c, n), n.status.nodeInfo.kubeletVersion],
        wide: ["INTERNAL-IP", "OS-IMAGE", "CONTAINER-RUNTIME"],
        wideRow: (n) => [n.status.addresses[0].address, n.status.nodeInfo.osImage, n.status.nodeInfo.containerRuntimeVersion],
    },
    Namespace: { head: ["NAME", "STATUS", "AGE"], row: (n, c) => [n.metadata.name, n.metadata.deletionTimestamp ? "Terminating" : "Active", age(c, n)] },
    ConfigMap: { head: ["NAME", "DATA", "AGE"], row: (o, c) => [o.metadata.name, String(Object.keys(o.data ?? {}).length), age(c, o)] },
    Secret: { head: ["NAME", "TYPE", "DATA", "AGE"], row: (o, c) => [o.metadata.name, o.type, String(Object.keys(o.data ?? {}).length), age(c, o)] },
    ServiceAccount: { head: ["NAME", "SECRETS", "AGE"], row: (o, c) => [o.metadata.name, "0", age(c, o)] },
    HorizontalPodAutoscaler: {
        head: ["NAME", "REFERENCE", "TARGETS", "MINPODS", "MAXPODS", "REPLICAS", "AGE"],
        row: (h, c) => {
            const cur = h.status?.currentCPU;
            const d = c.get(h.spec.scaleTargetRef.kind, h.metadata.namespace, h.spec.scaleTargetRef.name);
            return [h.metadata.name, `${h.spec.scaleTargetRef.kind}/${h.spec.scaleTargetRef.name}`, `${cur === null || cur === undefined ? "<unknown>" : cur + "%"}/${h.status?._target ?? 80}%`, String(h.spec.minReplicas), String(h.spec.maxReplicas), String(d?.status?.replicas ?? 0), age(c, h)];
        },
    },
    Ingress: {
        head: ["NAME", "CLASS", "HOSTS", "ADDRESS", "PORTS", "AGE"],
        row: (i, c) => [i.metadata.name, ingressClassOf(i) ?? "<none>", ingressHosts(i), lbHost(i) ?? "", "80", age(c, i)],
    },
    PodDisruptionBudget: {
        head: ["NAME", "MIN AVAILABLE", "MAX UNAVAILABLE", "ALLOWED DISRUPTIONS", "AGE"],
        row: (o, c) => [o.metadata.name, o.spec.minAvailable === undefined ? "N/A" : String(o.spec.minAvailable), o.spec.maxUnavailable === undefined ? "N/A" : String(o.spec.maxUnavailable), String(o.status?.disruptionsAllowed ?? 0), age(c, o)],
    },
    ResourceQuota: {
        head: ["NAME", "AGE", "REQUEST", "LIMIT"],
        row: (o, c) => {
            const keys = Object.keys(o.spec.hard);
            const fmt = (ks: string[]) => ks.map((k) => `${k}: ${o.status?.used?.[k] ?? 0}/${o.spec.hard[k]}`).join(", ");
            return [o.metadata.name, age(c, o), fmt(keys.filter((k) => !k.startsWith("limits."))), fmt(keys.filter((k) => k.startsWith("limits.")))];
        },
    },
    LimitRange: { head: ["NAME", "CREATED AT"], row: (o, c) => [o.metadata.name, stamp(c, o)] },
    NetworkPolicy: {
        head: ["NAME", "POD-SELECTOR", "AGE"],
        row: (o, c) => [o.metadata.name, Object.entries(o.spec.podSelector?.matchLabels ?? {}).map(([k, v]) => `${k}=${v}`).join(",") || "<none>", age(c, o)],
    },
    PersistentVolumeClaim: {
        head: ["NAME", "STATUS", "VOLUME", "CAPACITY", "ACCESS MODES", "STORAGECLASS", "AGE"],
        row: (o, c) => [o.metadata.name, o.status?.phase ?? "Pending", o.spec.volumeName ?? "", o.status?.capacity?.storage ?? "", accessShort(o.spec.accessModes), o.spec.storageClassName ?? "<unset>", age(c, o)],
    },
    PersistentVolume: {
        head: ["NAME", "CAPACITY", "ACCESS MODES", "RECLAIM POLICY", "STATUS", "CLAIM", "STORAGECLASS", "AGE"],
        row: (o, c) => [o.metadata.name, o.spec.capacity?.storage ?? "", accessShort(o.spec.accessModes), o.spec.persistentVolumeReclaimPolicy, o.status?.phase ?? "", o.spec.claimRef ? `${o.spec.claimRef.namespace}/${o.spec.claimRef.name}` : "", o.spec.storageClassName ?? "", age(c, o)],
    },
    StorageClass: {
        head: ["NAME", "PROVISIONER", "RECLAIMPOLICY", "VOLUMEBINDINGMODE", "ALLOWVOLUMEEXPANSION", "AGE"],
        row: (o, c) => [o.metadata.name + (o.metadata.annotations?.["storageclass.kubernetes.io/is-default-class"] === "true" ? " (default)" : ""), o.provisioner, o.reclaimPolicy, o.volumeBindingMode, String(!!o.allowVolumeExpansion), age(c, o)],
    },
    StatefulSet: { head: ["NAME", "READY", "AGE"], row: (o, c) => [o.metadata.name, `${o.status?.readyReplicas ?? 0}/${o.spec.replicas}`, age(c, o)] },
    Job: {
        head: ["NAME", "STATUS", "COMPLETIONS", "DURATION", "AGE"],
        row: (o, c) => {
            const done = jobFinished(o);
            const status = done === "Complete" ? "Complete" : done === "Failed" ? "Failed" : "Running";
            const dur = o.status?.startTime === undefined ? "" : fmtAge((o.status.completionTime ?? c.now) - o.status.startTime);
            return [o.metadata.name, status, `${o.status?.succeeded ?? 0}/${o.spec.completions}`, dur, age(c, o)];
        },
    },
    CronJob: {
        head: ["NAME", "SCHEDULE", "TIMEZONE", "SUSPEND", "ACTIVE", "LAST SCHEDULE", "AGE"],
        row: (o, c) => [o.metadata.name, o.spec.schedule, "<none>", o.spec.suspend ? "True" : "False", String(o.status?.active?.length ?? 0), o.status?.lastScheduleTime === undefined ? "<none>" : fmtAge(c.now - o.status.lastScheduleTime), age(c, o)],
    },
    Role: { head: ["NAME", "CREATED AT"], row: (o, c) => [o.metadata.name, stamp(c, o)] },
    ClusterRole: { head: ["NAME", "CREATED AT"], row: (o, c) => [o.metadata.name, stamp(c, o)] },
    RoleBinding: {
        head: ["NAME", "ROLE", "AGE"],
        row: (o, c) => [o.metadata.name, `${o.roleRef.kind}/${o.roleRef.name}`, age(c, o)],
        wide: ["USERS", "GROUPS", "SERVICEACCOUNTS"],
        wideRow: (o) => subjectColumns(o),
    },
    ClusterRoleBinding: {
        head: ["NAME", "ROLE", "AGE"],
        row: (o, c) => [o.metadata.name, `${o.roleRef.kind}/${o.roleRef.name}`, age(c, o)],
        wide: ["USERS", "GROUPS", "SERVICEACCOUNTS"],
        wideRow: (o) => subjectColumns(o),
    },
    NodePool: {
        head: ["NAME", "NODECLASS", "NODES", "READY", "AGE"],
        row: (p, c) => [p.metadata.name, p.spec.template.spec.nodeClassRef.name, String(p.status?.nodes ?? 0), p.status?.conditions?.find((x: any) => x.type === "Ready")?.status ?? "Unknown", age(c, p)],
    },
    EC2NodeClass: { head: ["NAME", "READY", "AGE"], row: (o, c) => [o.metadata.name, o.status?.conditions?.[0]?.status ?? "Unknown", age(c, o)] },
    NodeClaim: {
        head: ["NAME", "TYPE", "CAPACITY", "ZONE", "NODE", "READY", "AGE"],
        row: (o, c) => [o.metadata.name, o.metadata.labels!["node.kubernetes.io/instance-type"], o.metadata.labels!["karpenter.sh/capacity-type"], o.metadata.labels!["topology.kubernetes.io/zone"], o.status?.nodeName ?? "", o.status?.conditions?.find((x: any) => x.type === "Ready")?.status ?? "Unknown", age(c, o)],
    },
};

const accessShort = (modes: string[] = []) => modes.map((m) => ({ ReadWriteOnce: "RWO", ReadOnlyMany: "ROX", ReadWriteMany: "RWX", ReadWriteOncePod: "RWOP" })[m] ?? m).join(",");

function subjectColumns(o: Obj): string[] {
    const by = (k: string) => o.subjects.filter((s: any) => s.kind === k).map((s: any) => (k === "ServiceAccount" ? `${s.namespace ?? o.metadata.namespace}/${s.name}` : s.name)).join(",");
    return [by("User"), by("Group"), by("ServiceAccount")];
}

// ---------- jsonpath (the common subset) ----------
function jsonpath(expr: string, data: any): string {
    const m = /^\{?(.*?)\}?$/.exec(expr.replace(/^['"]|['"]$/g, ""))!;
    const results: any[] = [];
    const walk = (v: any, parts: string[]) => {
        if (parts.length === 0) return void results.push(v);
        const [head, ...tail] = parts;
        const mm = /^([^[\]]*)(?:\[(\*|\d+)\])?$/.exec(head);
        if (!mm || v === undefined || v === null) return;
        let next = mm[1] ? v[mm[1]] : v;
        if (mm[2] !== undefined) {
            if (!Array.isArray(next)) return;
            if (mm[2] === "*") return void next.forEach((x) => walk(x, tail));
            next = next[Number(mm[2])];
        }
        walk(next, tail);
    };
    walk(data, m[1].replace(/^\./, "").split(".").filter(Boolean));
    return results.map((r) => (typeof r === "object" ? JSON.stringify(r) : String(r))).join(" ");
}

const USERS: KindInfo = { kind: "User", plural: "users", short: [], apiVersion: "v1", group: "", namespaced: false };

// ---------- the command runner ----------
type Ctx = {
    c: Cluster;
    id: Identity;
    ns: string;
    allNs: boolean;
    args: Args;
    lines: Line[];
    extra: Record<string, any>;
};

function must(ctx: Ctx, verb: string, info: KindInfo, ns?: string, name?: string) {
    if (!authorize(ctx.c, ctx.id, verb, info, ns, name)) throw new KubeError(forbiddenMessage(ctx.id, verb, info, ns, name), "Forbidden");
}

const errPrefix = (e: KubeError) => `Error from server (${e.reason}): ${e.message}`;

/** Split targets like "pods,svc", "pod/web", "pod web1 web2" into kinds and names. */
function targets(pos: string[]): { kinds: KindInfo[]; names: string[]; all: boolean } {
    const [first, ...rest] = pos;
    if (!first) throw new KubeError("You must specify the type of resource to get. Use \"kubectl api-resources\" for a complete list of supported resources.", "BadRequest");
    if (first === "all") return { kinds: ["Pod", "Service", "DaemonSet", "Deployment", "ReplicaSet", "StatefulSet", "HorizontalPodAutoscaler", "CronJob", "Job"].map(infoFor), names: [], all: true };
    if (first.includes("/")) {
        const [k, n] = first.split("/");
        const kind = kindOf(k);
        if (!kind) throw new KubeError(`the server doesn't have a resource type "${k}"`, "NotFound");
        return { kinds: [kind], names: [n, ...rest.filter((x) => !x.includes("/"))], all: false };
    }
    const kinds = first.split(",").map((k) => {
        const kind = kindOf(k);
        if (!kind) throw new KubeError(`the server doesn't have a resource type "${k}"`, "NotFound");
        return kind;
    });
    return { kinds, names: rest, all: false };
}

function listObjects(ctx: Ctx, kind: KindInfo, names: string[]): Obj[] {
    const { c, ns, allNs } = ctx;
    const sel = flag(ctx.args, "selector");
    const test = sel ? parseLabelQuery(sel) : () => true;
    const scope = kind.namespaced && !allNs ? ns : undefined;
    if (kind.kind === "Endpoints") {
        return c.list("Service", scope).filter((s) => names.length === 0 || names.includes(s.metadata.name)).map((s) => {
            const { ready } = endpointsFor(c, s);
            return { apiVersion: "v1", kind: "Endpoints", metadata: { ...s.metadata, ownerReferences: undefined }, subsets: [], _eps: ready.map((p) => `${p.status.podIP}:${s.spec.ports[0].targetPort}`).slice(0, 3).join(",") + (ready.length > 3 ? ` + ${ready.length - 3} more...` : "") } as unknown as Obj;
        });
    }
    if (kind.kind === "Event") return [];
    if (names.length) {
        return names.map((n) => {
            const o = c.get(kind.kind, scope ?? ns, n);
            if (!o) throw new KubeError(`${kind.group ? kind.plural + "." + kind.group : kind.plural} "${n}" not found`, "NotFound");
            return o;
        });
    }
    return c.list(kind.kind, scope).filter((o) => test(o.metadata.labels ?? {})).sort((x, y) => (x.metadata.namespace ?? "").localeCompare(y.metadata.namespace ?? "") || x.metadata.name.localeCompare(y.metadata.name));
}

function eventsTable(ctx: Ctx): Line[] {
    const { c, ns, allNs } = ctx;
    const evs = c.events.filter((e) => allNs || e.ns === ns).slice().sort((a, b) => a.last - b.last);
    if (evs.length === 0) return [out(allNs ? "No resources found" : `No resources found in ${ns} namespace.`)];
    return table([[...(allNs ? ["NAMESPACE"] : []), "LAST SEEN", "TYPE", "REASON", "OBJECT", "MESSAGE"], ...evs.map((e) => [...(allNs ? [e.ns] : []), fmtAge(c.now - e.last), e.type, e.reason, `${e.kind.toLowerCase()}/${e.name}`, e.message])]);
}

function printGet(ctx: Ctx): void {
    const { c, args } = ctx;
    const [, ...pos] = args.pos;
    const t = targets(pos);
    const output = flag(args, "output");
    const wide = output === "wide";
    const showLabels = hasFlag(args, "show-labels");
    const extraCols = (flag(args, "label-columns") ?? "").split(",").filter(Boolean);
    const multi = t.kinds.length > 1;
    const all: { kind: KindInfo; objs: Obj[] }[] = [];
    for (const kind of t.kinds) {
        if (kind.kind === "Event") {
            if (!output) {
                must(ctx, "list", kind, ctx.ns);
                ctx.lines.push(...eventsTable(ctx));
                return;
            }
        }
        must(ctx, t.names.length === 1 ? "get" : "list", kind, ctx.allNs ? undefined : ctx.ns, t.names[0]);
        all.push({ kind, objs: listObjects(ctx, kind, t.names) });
    }
    ctx.extra.count = all.reduce((n, x) => n + x.objs.length, 0);
    if (output === "yaml" || output === "json") {
        const items = all.flatMap((x) => x.objs).map((o) => publicView(o));
        const single = items.length === 1 && t.names.length > 0;
        const doc = single ? items[0] : { apiVersion: "v1", kind: "List", items, metadata: { resourceVersion: "" } };
        ctx.lines.push(...outs(output === "yaml" ? stringify(doc).trimEnd() : JSON.stringify(doc, null, 2)));
        return;
    }
    if (output === "name") {
        for (const x of all) for (const o of x.objs) ctx.lines.push(out(resName(o)));
        return;
    }
    if (output && output.startsWith("jsonpath=")) {
        const items = all.flatMap((x) => x.objs).map((o) => publicView(o));
        const data = items.length === 1 && t.names.length ? items[0] : { items };
        ctx.lines.push(out(jsonpath(output.slice(9), data)));
        return;
    }
    let first = true;
    for (const { kind, objs } of all) {
        if (objs.length === 0) continue;
        const pr = PRINTERS[kind.kind] ?? { head: ["NAME", "AGE"], row: (o: Obj) => [o.metadata.name, age(c, o)] };
        const head = [...(ctx.allNs && kind.namespaced ? ["NAMESPACE"] : []), ...pr.head.slice(0, -1), ...(wide && pr.wide ? [] : []), ...pr.head.slice(-1)];
        void head;
        const rows = objs.map((o) => {
            const base = pr.row(o, c);
            const body = [...base, ...(wide && pr.wideRow ? pr.wideRow(o, c) : [])];
            const labelCells = extraCols.map((k) => o.metadata.labels?.[k] ?? "");
            const cells = [...body, ...labelCells, ...(showLabels ? [Object.entries(o.metadata.labels ?? {}).map(([k, v]) => `${k}=${v}`).join(",") || "<none>"] : [])];
            if (multi || t.all) cells[0] = `${kind.kind.toLowerCase()}${kind.group ? "." + kind.group : ""}/${cells[0]}`;
            return ctx.allNs && kind.namespaced ? [o.metadata.namespace!, ...cells] : cells;
        });
        const heads = [
            ...(ctx.allNs && kind.namespaced ? ["NAMESPACE"] : []),
            ...pr.head,
            ...(wide && pr.wide ? pr.wide : []),
            ...extraCols.map((k) => k.toUpperCase()),
            ...(showLabels ? ["LABELS"] : []),
        ];
        // Keep AGE last like kubectl: move it after the wide columns
        const ageIdx = heads.indexOf("AGE");
        if (ageIdx >= 0 && ageIdx < heads.length - 1 && wide) {
            heads.push(...heads.splice(ageIdx, 1));
            rows.forEach((r) => r.push(...r.splice(ageIdx, 1)));
        }
        if (!first) ctx.lines.push(out(""));
        first = false;
        ctx.lines.push(...table([heads, ...rows]));
    }
    if (first) {
        ctx.lines.push(out(ctx.allNs || !all[0]?.kind.namespaced ? "No resources found" : `No resources found in ${ctx.ns} namespace.`));
        if (all[0]?.kind.kind === "Pod" && !ctx.allNs && ctx.ns === "default" && c.list("Deployment", "default").length === 0) {
            ctx.lines.push(info("You haven't launched an app yet, so there are no pods here. EKS's own pods live in kube-system: kubectl get pods -n kube-system"));
        }
    }
    if (hasFlag(args, "watch")) ctx.lines.push(info("Watching isn't supported in this terminal. The picture on the right updates live, and you can run the command again."));
}

// ---------- describe ----------
function kv(k: string, v: string | number | undefined, pad = 18) {
    return out(`${(k + ":").padEnd(pad)}${v ?? ""}`);
}
const labelStr = (m?: Record<string, string>) => Object.entries(m ?? {}).map(([k, v]) => `${k}=${v}`).join(",") || "<none>";

function describeEvents(c: Cluster, o: Obj): Line[] {
    const evs = c.eventsFor(o);
    if (evs.length === 0) return [out("Events:               <none>")];
    return [out("Events:"), ...table([["  Type", "Reason", "Age", "From", "Message"], ...evs.map((e) => ["  " + e.type, e.reason, e.count > 1 ? `${fmtAge(c.now - e.last)} (x${e.count} over ${fmtAge(c.now - e.first)})` : fmtAge(c.now - e.last), e.source, e.message])])];
}

function describeObj(ctx: Ctx, o: Obj): Line[] {
    const c = ctx.c;
    const m = o.metadata;
    const head = (extra: Line[]): Line[] => [kv("Name", m.name), ...(m.namespace ? [kv("Namespace", m.namespace)] : []), ...extra];
    switch (o.kind) {
        case "Pod": {
            const co = o.spec.containers[0];
            const st = o.status;
            const waiting = st._stage === "creating" || st._stage === "errpull" || st._stage === "backoff" || st._stage === "crashloop";
            const state = !st._stage || st._stage === "terminating" ? ["    State:          Pending"] : st._stage === "running" ? ["    State:          Running", `      Started:      ${fmtAge(c.now - (st._startedAt ?? st.startTime ?? c.now))} ago`, ...(st.restartCount ? ["    Last State:     Terminated", `      Reason:       ${st._lastReason ?? "Error"}`, `      Exit Code:    ${st._exit ?? 137}`] : [])] : st._stage === "crash" || st._stage === "crashloop" ? ["    State:          Waiting", `      Reason:       ${st.reason}`, "    Last State:     Terminated", `      Reason:       ${st._lastReason ?? (st._exit === 0 ? "Completed" : "Error")}`, `      Exit Code:    ${st._exit ?? 1}`] : ["    State:          Waiting", `      Reason:       ${st.reason}`];
            void waiting;
            const own = m.ownerReferences?.[0];
            return [
                ...head([
                    kv("Node", o.spec.nodeName ? `${o.spec.nodeName}/${c.get("Node", undefined, o.spec.nodeName)?.status.addresses[0].address}` : "<none>"),
                    kv("Labels", labelStr(m.labels)),
                    kv("Status", podStatus(o)),
                    kv("IP", st.podIP ?? ""),
                    kv("Controlled By", own ? `${own.kind}/${own.name}` : "<none>"),
                ]),
                out("Containers:"),
                out(`  ${co.name}:`),
                out(`    Image:          ${co.image}`),
                ...state.map(out),
                out(`    Ready:          ${podReady(o) ? "True" : "False"}`),
                ...(["livenessProbe", "readinessProbe"] as const).filter((k) => co[k]).map((k) => {
                    const p = co[k];
                    return out(`    ${k === "livenessProbe" ? "Liveness: " : "Readiness:"}      http-get http://:${p.httpGet?.port ?? 80}${p.httpGet?.path ?? "/"} delay=${p.initialDelaySeconds ?? 0}s timeout=${p.timeoutSeconds ?? 1}s period=${p.periodSeconds ?? 10}s #failure=${p.failureThreshold ?? 3}`);
                }),
                out(`    Restart Count:  ${st.restartCount ?? 0}`),
                ...(co.resources?.limits ? [out("    Limits:"), ...Object.entries(co.resources.limits).map(([k, v]) => out(`      ${k}:  ${v}`))] : []),
                ...(co.resources?.requests ? [out("    Requests:"), ...Object.entries(co.resources.requests).map(([k, v]) => out(`      ${k}:  ${v}`))] : []),
                ...describeEvents(c, o),
                ...(st.reason === "ImagePullBackOff" || st.reason === "ErrImagePull" ? [info("The Events show why: the image can't be pulled (wrong name or tag).")] : []),
                ...(st.reason === "CrashLoopBackOff" && st._lastReason === "OOMKilled" ? [info("Last State says OOMKilled (exit code 137): the app used more memory than its limit, so the kernel killed it.")] : []),
                ...(st.reason === "CrashLoopBackOff" && st._lastReason !== "OOMKilled" ? [info("The container starts, exits, and Kubernetes keeps restarting it. Check the exit code above and the logs.")] : []),
                ...(st._unsched ? [info("The pod is Pending because no node has room or matches. Read the FailedScheduling event for the exact reason.")] : []),
            ];
        }
        case "Deployment": {
            const s = o.status ?? {};
            const rss = c.ownedBy(o, "ReplicaSet");
            const newest = [...rss].sort((a, b) => revisionOf(b) - revisionOf(a))[0];
            return [
                ...head([kv("Labels", labelStr(m.labels)), kv("Selector", labelStr(o.spec.selector.matchLabels)), kv("Replicas", `${o.spec.replicas} desired | ${s.updatedReplicas ?? 0} updated | ${s.replicas ?? 0} total | ${s.availableReplicas ?? 0} available | ${s.unavailableReplicas ?? 0} unavailable`), kv("StrategyType", o.spec.strategy?.type ?? "RollingUpdate")]),
                out("Pod Template:"),
                out(`  Containers:`),
                ...o.spec.template.spec.containers.flatMap((x: any) => [out(`   ${x.name}:`), out(`    Image:      ${x.image}`), ...(x.resources?.requests ? [out(`    Requests:   ${Object.entries(x.resources.requests).map(([k, v]) => `${k}=${v}`).join(", ")}`)] : [])]),
                out("Conditions:"),
                ...table([["  Type", "Status", "Reason"], ...(s.conditions ?? []).map((x: any) => ["  " + x.type, x.status, x.reason ?? ""])]),
                kv("NewReplicaSet", newest ? `${newest.metadata.name} (${newest.status?.replicas ?? 0}/${newest.spec.replicas} replicas created)` : "<none>"),
                ...describeEvents(c, o),
            ];
        }
        case "Service": {
            const eps = endpointsFor(c, o);
            return [
                ...head([kv("Labels", labelStr(m.labels)), kv("Selector", labelStr(o.spec.selector)), kv("Type", o.spec.type), kv("IP", o.spec.clusterIP), ...(lbHost(o) ? [kv("LoadBalancer Ingress", lbHost(o))] : []), ...o.spec.ports.map((p: any) => kv("Port", `${p.name ?? "<unset>"}  ${p.port}/${p.protocol}`)), ...o.spec.ports.map((p: any) => kv("TargetPort", `${p.targetPort}/${p.protocol}`)), kv("Endpoints", eps.ready.map((p) => `${p.status.podIP}:${o.spec.ports[0].targetPort}`).join(",") || "<none>")]),
                ...describeEvents(c, o),
            ];
        }
        case "Node": {
            const used = podsOn(c, o).reduce((a, p) => a + (p.spec.containers.reduce((n: number, x: any) => n + (x.resources?.requests?.cpu ? Number(String(x.resources.requests.cpu).replace("m", "")) / (String(x.resources.requests.cpu).endsWith("m") ? 1 : 0.001) : 0), 0)), 0);
            return [
                kv("Name", m.name),
                kv("Labels", Object.entries(m.labels ?? {}).map(([k, v]) => `${k}=${v}`).join("\n" + " ".repeat(18))),
                kv("Taints", (o.spec.taints ?? []).map((t: any) => `${t.key}=${t.value ?? ""}:${t.effect}`).join(", ") || "<none>"),
                kv("Unschedulable", String(!!o.spec.unschedulable)),
                kv("Capacity", `cpu: ${o.status.capacity.cpu}, memory: ${o.status.capacity.memory}, pods: ${o.status.capacity.pods}`),
                kv("Allocatable", `cpu: ${o.status.allocatable.cpu}, memory: ${o.status.allocatable.memory}, pods: ${o.status.allocatable.pods}`),
                out(`Non-terminated Pods:  (${podsOn(c, o).length} in total)`),
                ...table([["  Namespace", "Name", "CPU Requests"], ...podsOn(c, o).map((p) => ["  " + p.metadata.namespace, p.metadata.name, p.spec.containers[0].resources?.requests?.cpu ?? "0 (0%)"])]),
                out(`Allocated: cpu requests ${Math.round(used)}m`),
                ...describeEvents(c, o),
            ];
        }
        case "Ingress":
            return [
                ...head([kv("Address", lbHost(o) ?? ""), kv("Ingress Class", ingressClassOf(o) ?? "<none>"), out("Rules:"), ...table([["  Host", "Path", "Backends"], ...(o.spec.rules ?? []).flatMap((r: any) => (r.http?.paths ?? []).map((p: any) => ["  " + (r.host ?? "*"), p.path ?? "/", `${p.backend.service.name}:${p.backend.service.port?.number ?? p.backend.service.port?.name} (${endpointsFor(c, c.get("Service", m.namespace, p.backend.service.name) ?? ({ spec: {}, metadata: m } as Obj)).ready.map((x) => x.status.podIP).join(",") || "<error: endpoints not found>"})`]))]), kv("Annotations", Object.entries(m.annotations ?? {}).map(([k, v]) => `${k}: ${v}`).join("\n" + " ".repeat(18)) || "<none>")]),
                ...describeEvents(c, o),
            ];
        case "HorizontalPodAutoscaler": {
            const cur = o.status?.currentCPU;
            return [
                ...head([kv("Reference", `${o.spec.scaleTargetRef.kind}/${o.spec.scaleTargetRef.name}`), kv("Metrics", "( current / target )"), out(`  resource cpu on pods  (as a percentage of request):  ${cur === null || cur === undefined ? "<unknown>" : cur + "%"} / ${o.status?._target ?? 80}%`), kv("Min replicas", o.spec.minReplicas), kv("Max replicas", o.spec.maxReplicas), kv("Deployment pods", `${o.status?.currentReplicas ?? 0} current / ${o.status?.desiredReplicas ?? 0} desired`)]),
                out("Conditions:"),
                ...table([["  Type", "Status", "Reason", "Message"], ...(o.status?.conditions ?? []).map((x: any) => ["  " + x.type, x.status, x.reason ?? "", x.message ?? ""])]),
                ...describeEvents(c, o),
                ...((o.status?.conditions ?? []).some((x: any) => x.reason === "FailedGetResourceMetric") ? [info("The autoscaler can't read CPU usage. It needs the metrics-server add-on, and the pods need a CPU request (kubectl set resources).")] : []),
            ];
        }
        case "PersistentVolumeClaim": {
            const users = c.list("Pod", m.namespace).filter((p) => (p.spec.volumes ?? []).some((v: any) => v.persistentVolumeClaim?.claimName === m.name)).map((p) => p.metadata.name);
            const pv = pvOf(c, o);
            return [
                ...head([
                    kv("StorageClass", o.spec.storageClassName ?? ""),
                    kv("Status", o.status?.phase ?? "Pending"),
                    kv("Volume", o.spec.volumeName ?? ""),
                    kv("Labels", labelStr(m.labels)),
                    kv("Annotations", Object.entries(m.annotations ?? {}).map(([k, v]) => `${k}: ${v}`).join("\n" + " ".repeat(18)) || "<none>"),
                    kv("Capacity", o.status?.capacity?.storage ?? ""),
                    kv("Access Modes", accessShort(o.spec.accessModes)),
                    ...(pv ? [kv("Zone", pv.spec.nodeAffinity?.required?.nodeSelectorTerms?.[0]?.matchExpressions?.[0]?.values?.[0] ?? "")] : []),
                    kv("Used By", users.join(", ") || "<none>"),
                ]),
                ...describeEvents(c, o),
            ];
        }
        case "Job": {
            const pods = c.ownedBy(o, "Pod");
            const failed = pods.filter((p) => p.status?.phase === "Failed").length;
            return [
                ...head([
                    kv("Labels", labelStr(m.labels)),
                    kv("Parallelism", o.spec.parallelism),
                    kv("Completions", o.spec.completions),
                    kv("Backoff Limit", o.spec.backoffLimit),
                    kv("Pods Statuses", `${o.status?.active ?? 0} Active (${o.status?.ready ?? 0} Ready) / ${o.status?.succeeded ?? 0} Succeeded / ${failed} Failed`),
                    out("Pod Template:"),
                    out(`  Containers:`),
                    ...o.spec.template.spec.containers.flatMap((x: any) => [out(`   ${x.name}:`), out(`    Image:      ${x.image}`), ...(x.command ? [out(`    Command:    ${x.command.join(" ")}`)] : [])]),
                    out(`  Restart Policy: ${o.spec.template.spec.restartPolicy}`),
                    ...((o.status?.conditions ?? []).map((x: any) => kv("Condition", `${x.type}${x.reason ? " (" + x.reason + ")" : ""}`))),
                ]),
                ...describeEvents(c, o),
            ];
        }
        case "ResourceQuota":
            return [
                ...head([]),
                ...table([["Resource", "Used", "Hard"], ["--------", "----", "----"], ...Object.keys(o.spec.hard).map((k) => [k, String(o.status?.used?.[k] ?? 0), String(o.spec.hard[k])])]),
            ];
        case "PodDisruptionBudget":
            return [
                ...head([
                    kv(o.spec.minAvailable !== undefined ? "Min available" : "Max unavailable", o.spec.minAvailable ?? o.spec.maxUnavailable),
                    kv("Selector", labelStr(o.spec.selector?.matchLabels)),
                    out("Status:"),
                    out(`    Allowed disruptions:  ${o.status?.disruptionsAllowed ?? 0}`),
                    out(`    Current:              ${o.status?.currentHealthy ?? 0}`),
                    out(`    Desired:              ${o.status?.desiredHealthy ?? 0}`),
                    out(`    Total:                ${o.status?.expectedPods ?? 0}`),
                ]),
                ...describeEvents(c, o),
            ];
        case "Namespace":
            return [kv("Name", m.name), kv("Labels", labelStr(m.labels)), kv("Status", o.metadata.deletionTimestamp ? "Terminating" : "Active"), ...describeEvents(c, o)];
        default: {
            const { metadata, apiVersion, kind, status, ...body } = publicView(o) as any;
            void apiVersion;
            void status;
            return [
                ...head([kv("Labels", labelStr(metadata.labels)), kv("Annotations", Object.entries(metadata.annotations ?? {}).map(([k, v]) => `${k}: ${v}`).join(", ") || "<none>"), kv("API Version", o.apiVersion), kv("Kind", kind)]),
                ...outs(stringify(body).trimEnd()),
                ...describeEvents(c, o),
            ];
        }
    }
}

// ---------- manifests ----------
function readManifests(ctx: Ctx): Obj[] {
    const files = ctx.args.flags.filename ?? [];
    if (files.length === 0) throw new KubeError("error: must specify one of -f and -k", "BadRequest");
    const objs: Obj[] = [];
    for (const f of files) {
        const text = ctx.c.files[f];
        if (text === undefined) throw new KubeError(`error: the path "${f}" does not exist`, "BadRequest");
        let docs: unknown[];
        try {
            docs = parseAll(text);
        } catch (e) {
            if (e instanceof YamlError) throw new KubeError(`error: error parsing ${f}: error converting YAML to JSON: yaml: ${e.message}`, "BadRequest");
            throw e;
        }
        for (const d of docs) {
            if (!d || typeof d !== "object") throw new KubeError(`error: error parsing ${f}: yaml document is not an object`, "BadRequest");
            const o = d as unknown as Obj;
            if (o.kind === "List" && Array.isArray((o as any).items)) objs.push(...(o as any).items);
            else objs.push(o);
        }
    }
    return objs;
}

function manifestNs(ctx: Ctx, o: Obj): string | undefined {
    const info = KINDS.find((k) => k.kind === o.kind);
    if (!info?.namespaced) return undefined;
    const explicit = flag(ctx.args, "namespace");
    const declared = o.metadata?.namespace;
    if (declared && explicit && declared !== explicit) {
        throw new KubeError(`error: the namespace from the provided object does not match the namespace "${explicit}". You must pass '--namespace=${declared}' to perform this operation.`, "BadRequest");
    }
    return declared ?? ctx.ns;
}

// ---------- imperative object builders ----------
const baseName = (image: string) => image.split("/").pop()!.split(":")[0].split("@")[0];

function selectorLabels(o: Obj): Record<string, string> {
    return o.kind === "Deployment" ? o.spec.selector.matchLabels : o.kind === "Pod" ? o.metadata.labels ?? {} : o.spec?.selector?.matchLabels ?? o.spec?.selector ?? {};
}

function splitList(v?: string): string[] {
    return (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
}

function parseResources(v: string): Record<string, string> {
    const o: Record<string, string> = {};
    for (const kv of splitList(v)) {
        const [k, val] = kv.split("=");
        if (!k || !val) throw new KubeError(`error: invalid resource requirement "${kv}": use cpu=500m,memory=256Mi`, "BadRequest");
        o[k] = val;
    }
    return o;
}

function subjectsFrom(args: Args, ns?: string) {
    const subjects: any[] = [];
    for (const u of args.flags.user ?? []) subjects.push({ apiGroup: "rbac.authorization.k8s.io", kind: "User", name: u });
    for (const g of args.flags.group ?? []) subjects.push({ apiGroup: "rbac.authorization.k8s.io", kind: "Group", name: g });
    for (const s of args.flags.serviceaccount ?? []) {
        const [sns, name] = s.includes(":") ? s.split(":") : [ns, s];
        subjects.push({ kind: "ServiceAccount", name, namespace: sns });
    }
    return subjects;
}

function buildCreate(ctx: Ctx, sub: string, rest: string[]): Obj {
    const { args, ns } = ctx;
    const name = rest[0];
    const need = (what: string) => {
        if (!name) throw new KubeError(`error: exactly one NAME is required, got 0. Try: kubectl create ${what}`, "BadRequest");
    };
    const meta = (extra: any = {}) => ({ name, ...extra });
    switch (sub) {
        case "deployment":
        case "deploy": {
            need("deployment web --image=nginx --replicas=3");
            const image = flag(args, "image");
            if (!image) throw new KubeError('error: required flag(s) "image" not set. Add --image=nginx', "BadRequest");
            const replicas = flag(args, "replicas");
            return {
                apiVersion: "apps/v1",
                kind: "Deployment",
                metadata: meta({ labels: { app: name } }),
                spec: {
                    replicas: replicas === undefined ? 1 : Number(replicas),
                    selector: { matchLabels: { app: name } },
                    strategy: {},
                    template: { metadata: { labels: { app: name } }, spec: { containers: [{ name: baseName(image), image, ...(flag(args, "port") ? { ports: [{ containerPort: Number(flag(args, "port")) }] } : {}), resources: {} }] } },
                },
            } as unknown as Obj;
        }
        case "namespace":
        case "ns":
            need("namespace dev");
            return { apiVersion: "v1", kind: "Namespace", metadata: meta() } as unknown as Obj;
        case "configmap":
        case "cm": {
            need("configmap app-config --from-literal=COLOR=blue");
            const data: Record<string, string> = {};
            for (const l of args.flags["from-literal"] ?? []) {
                const i = l.indexOf("=");
                if (i < 1) throw new KubeError(`error: invalid literal source ${l}, expected key=value`, "BadRequest");
                data[l.slice(0, i)] = l.slice(i + 1);
            }
            return { apiVersion: "v1", kind: "ConfigMap", metadata: meta(), data } as unknown as Obj;
        }
        case "secret": {
            const [type, sname] = rest;
            if (type !== "generic") throw new KubeError("error: Try: kubectl create secret generic <name> --from-literal=password=s3cret", "BadRequest");
            if (!sname) throw new KubeError("error: exactly one NAME is required, got 0", "BadRequest");
            const data: Record<string, string> = {};
            for (const l of args.flags["from-literal"] ?? []) {
                const i = l.indexOf("=");
                if (i < 1) throw new KubeError(`error: invalid literal source ${l}, expected key=value`, "BadRequest");
                data[l.slice(0, i)] = btoa(l.slice(i + 1));
            }
            return { apiVersion: "v1", kind: "Secret", metadata: { name: sname }, type: "Opaque", data } as unknown as Obj;
        }
        case "serviceaccount":
        case "sa":
            need("serviceaccount ci");
            return { apiVersion: "v1", kind: "ServiceAccount", metadata: meta() } as unknown as Obj;
        case "role":
        case "clusterrole": {
            need(`${sub} pod-reader --verb=get,list --resource=pods`);
            const verbs = (args.flags.verb ?? []).flatMap(splitList);
            const resources = (args.flags.resource ?? []).flatMap(splitList);
            if (verbs.length === 0 || resources.length === 0) throw new KubeError("error: at least one verb and one resource are required: --verb=get,list --resource=pods", "BadRequest");
            const rules = resources.map((r) => {
                const [plural, , ] = r.split("/");
                const info = kindOf(plural);
                return { apiGroups: [info?.group ?? ""], resources: [info?.plural ?? plural], verbs, ...(args.flags["resource-name"] ? { resourceNames: args.flags["resource-name"] } : {}) };
            });
            return { apiVersion: "rbac.authorization.k8s.io/v1", kind: sub === "role" ? "Role" : "ClusterRole", metadata: meta(), rules } as unknown as Obj;
        }
        case "rolebinding":
        case "clusterrolebinding": {
            need(`${sub} jane-reads --role=pod-reader --user=jane`);
            const role = flag(args, "role");
            const crole = flag(args, "clusterrole");
            if (!role && !crole) throw new KubeError("error: exactly one of --clusterrole or --role is required", "BadRequest");
            if (sub === "clusterrolebinding" && role) throw new KubeError("error: unknown flag: --role. A ClusterRoleBinding needs --clusterrole", "BadRequest");
            const subjects = subjectsFrom(args, ns);
            if (subjects.length === 0) throw new KubeError("error: at least one of --user, --group or --serviceaccount is required", "BadRequest");
            return {
                apiVersion: "rbac.authorization.k8s.io/v1",
                kind: sub === "rolebinding" ? "RoleBinding" : "ClusterRoleBinding",
                metadata: meta(),
                roleRef: { apiGroup: "rbac.authorization.k8s.io", kind: crole ? "ClusterRole" : "Role", name: crole ?? role },
                subjects,
            } as unknown as Obj;
        }
        case "poddisruptionbudget":
        case "pdb": {
            need("pdb web-pdb --selector=app=web --min-available=2");
            const sel = flag(args, "selector");
            const min = flag(args, "min-available");
            const max = flag(args, "max-unavailable");
            if (!sel) throw new KubeError("error: a selector must be specified: --selector=app=web", "BadRequest");
            if ((min === undefined) === (max === undefined)) throw new KubeError("error: exactly one of --min-available or --max-unavailable must be set", "BadRequest");
            const matchLabels = Object.fromEntries(splitList(sel).map((kv) => kv.split("=")));
            const val = (v: string) => (v.endsWith("%") ? v : Number(v));
            return { apiVersion: "policy/v1", kind: "PodDisruptionBudget", metadata: meta(), spec: { selector: { matchLabels }, ...(min !== undefined ? { minAvailable: val(min) } : { maxUnavailable: val(max!) }) } } as unknown as Obj;
        }
        case "job": {
            need("job backup --image=busybox -- sh -c \"echo hi\"");
            const from = flag(args, "from");
            if (from) {
                const [k, n] = from.split("/");
                if (kindOf(k)?.kind !== "CronJob") throw new KubeError("error: --from must be cronjob/<name>", "BadRequest");
                const cj = ctx.c.get("CronJob", ns, n);
                if (!cj) throw new KubeError(`cronjobs.batch "${n}" not found`, "NotFound");
                return { ...clone(cj.spec.jobTemplate), apiVersion: "batch/v1", kind: "Job", metadata: { name, annotations: { "cronjob.kubernetes.io/instantiate": "manual" } }, spec: clone(cj.spec.jobTemplate.spec) } as unknown as Obj;
            }
            const image = flag(args, "image");
            if (!image) throw new KubeError('error: required flag(s) "image" not set', "BadRequest");
            const dd = rest.indexOf("--");
            const command = dd >= 0 ? rest.slice(dd + 1) : undefined;
            return { apiVersion: "batch/v1", kind: "Job", metadata: meta(), spec: { template: { spec: { containers: [{ name, image, ...(command?.length ? { command } : {}), resources: {} }], restartPolicy: "Never" } } } } as unknown as Obj;
        }
        case "cronjob":
        case "cj": {
            need('cronjob nightly --image=busybox --schedule="*/1 * * * *" -- sh -c "echo hi"');
            const image = flag(args, "image");
            const schedule = flag(args, "schedule");
            if (!image) throw new KubeError('error: required flag(s) "image" not set', "BadRequest");
            if (!schedule) throw new KubeError('error: required flag(s) "schedule" not set', "BadRequest");
            const dd = rest.indexOf("--");
            const command = dd >= 0 ? rest.slice(dd + 1) : undefined;
            return {
                apiVersion: "batch/v1",
                kind: "CronJob",
                metadata: meta(),
                spec: { schedule, jobTemplate: { metadata: { name }, spec: { template: { spec: { containers: [{ name, image, ...(command?.length ? { command } : {}), resources: {} }], restartPolicy: "OnFailure" } } } } },
            } as unknown as Obj;
        }
        case "quota":
        case "resourcequota": {
            need("quota team-quota --hard=pods=4,requests.cpu=2");
            const hard = Object.fromEntries(splitList(flag(args, "hard")).map((kv) => kv.split("=")));
            if (Object.keys(hard).length === 0) throw new KubeError("error: --hard is required, e.g. --hard=pods=4,requests.cpu=2", "BadRequest");
            return { apiVersion: "v1", kind: "ResourceQuota", metadata: meta(), spec: { hard } } as unknown as Obj;
        }
        case "ingress":
        case "ing": {
            need('ingress shop --class=alb --rule="shop.example.com/=shop:80"');
            const rules = (args.flags.rule ?? []).map((r) => {
                const m = /^([^/]*)(\/[^=]*)?=([\w.-]+):(\d+)(?:,.*)?$/.exec(r);
                if (!m) throw new KubeError(`error: invalid rule "${r}": use host/path=service:port`, "BadRequest");
                const path = (m[2] ?? "/").replace(/\*$/, "");
                return { ...(m[1] ? { host: m[1] } : {}), http: { paths: [{ path, pathType: "Prefix", backend: { service: { name: m[3], port: { number: Number(m[4]) } } } }] } };
            });
            return { apiVersion: "networking.k8s.io/v1", kind: "Ingress", metadata: meta(), spec: { ...(flag(args, "class") ? { ingressClassName: flag(args, "class") } : {}), rules } } as unknown as Obj;
        }
        default:
            throw new KubeError("error: unknown resource. You can create: deployment, namespace, configmap, secret generic, serviceaccount, role, rolebinding, clusterrole, clusterrolebinding, ingress, or use -f file.yaml", "BadRequest");
    }
}

function applyOne(ctx: Ctx, o: Obj, mode: "create" | "apply"): string {
    const { c } = ctx;
    const info = KINDS.find((k) => k.kind === o.kind);
    if (!info) throw new KubeError(`error: resource mapping not found for name: "${o.metadata?.name}" namespace: "" from "file": no matches for kind "${o.kind}" in version "${o.apiVersion}"\nensure CRDs are installed first`, "BadRequest");
    const ns = manifestNs(ctx, o);
    const exists = !!c.get(o.kind, ns, o.metadata?.name);
    must(ctx, mode === "apply" && exists ? "patch" : "create", info, ns, o.metadata?.name);
    if (mode === "create") {
        c.create(o, ns);
        return `${resName(o)} created`;
    }
    const r = c.apply(o, ns);
    return `${resName(r.obj)} ${r.result}`;
}

const dryRun = (a: Args) => hasFlag(a, "dry-run") && flag(a, "dry-run") !== "none";

// ---------- verbs ----------
function run(ctx: Ctx, verb: string, rest: string[]): void {
    const { c, args, lines } = ctx;
    const ns = ctx.ns;
    switch (verb) {
        case "get":
            return printGet(ctx);

        case "describe": {
            const t = targets(rest);
            for (const kind of t.kinds) {
                must(ctx, "get", kind, ns, t.names[0]);
                const objs = t.names.length ? t.names.map((n) => c.get(kind.kind, ns, n) ?? (() => { throw new KubeError(`${kind.plural} "${n}" not found`, "NotFound"); })()) : c.list(kind.kind, kind.namespaced ? ns : undefined);
                if (objs.length === 0) lines.push(out(`No resources found in ${ns} namespace.`));
                objs.forEach((o, i) => {
                    if (i) lines.push(out(""), out("---"));
                    lines.push(...describeObj(ctx, o));
                });
            }
            return;
        }

        case "create": {
            if (hasFlag(args, "filename")) {
                if (dryRun(args)) return void lines.push(...readManifests(ctx).map((o) => out(`${resName(o)} created (dry run)`)));
                for (const o of readManifests(ctx)) lines.push(out(applyOne(ctx, o, "create")));
                return;
            }
            const [sub, ...more] = rest;
            if (!sub) throw new KubeError("error: Required subcommand: deployment, namespace, configmap, secret, serviceaccount, role, rolebinding, ingress", "BadRequest");
            const o = buildCreate(ctx, sub, more);
            const info = infoFor(o.kind);
            if (dryRun(args)) {
                const output = flag(args, "output");
                if (output === "yaml" || output === "json") {
                    const view = { ...publicView(o), status: o.kind === "Deployment" ? {} : undefined };
                    return void lines.push(...outs(output === "yaml" ? stringify(view).trimEnd() : JSON.stringify(view, null, 2)));
                }
                return void lines.push(out(`${resName(o)} created (dry run)`));
            }
            const ons = info.namespaced ? ns : undefined;
            must(ctx, "create", info, ons, o.metadata.name);
            const made = c.create(o, ns);
            ctx.extra.created = resName(made);
            lines.push(out(`${resName(made)} created`));
            return;
        }

        case "apply": {
            const objs = readManifests(ctx);
            if (dryRun(args)) return void lines.push(...objs.map((o) => out(`${resName(o)} configured (dry run)`)));
            for (const o of objs) lines.push(out(applyOne(ctx, o, "apply")));
            return;
        }

        case "delete": {
            if (hasFlag(args, "filename")) {
                for (const o of readManifests(ctx)) {
                    const info = KINDS.find((k) => k.kind === o.kind);
                    if (!info) throw new KubeError(`error: no matches for kind "${o.kind}"`, "BadRequest");
                    const ons = manifestNs(ctx, o);
                    must(ctx, "delete", info, ons, o.metadata.name);
                    c.delete(o.kind, ons, o.metadata.name);
                    lines.push(out(`${quotedName(o)} deleted`));
                }
                return;
            }
            const t = targets(rest);
            for (const kind of t.kinds) {
                const sel = flag(args, "selector");
                let objs: Obj[];
                if (t.names.length) objs = t.names.map((n) => {
                    must(ctx, "delete", kind, kind.namespaced ? ns : undefined, n);
                    const o = c.get(kind.kind, kind.namespaced ? ns : undefined, n);
                    if (!o) throw new KubeError(`${kind.group ? kind.plural + "." + kind.group : kind.plural} "${n}" not found`, "NotFound");
                    return o;
                });
                else if (hasFlag(args, "all") || sel) objs = c.list(kind.kind, kind.namespaced ? ns : undefined).filter((o) => !sel || parseLabelQuery(sel)(o.metadata.labels ?? {}));
                else throw new KubeError("error: resource(s) were provided, but no name was specified", "BadRequest");
                if (objs.length === 0) lines.push(out("No resources found"));
                for (const o of objs) {
                    must(ctx, "delete", kind, kind.namespaced ? ns : undefined, o.metadata.name);
                    c.remove(o);
                    lines.push(out(`${quotedName(o)} deleted`));
                }
            }
            return;
        }

        case "scale": {
            const t = targets(rest);
            const kind = t.kinds[0];
            const name = t.names[0];
            if (kind.kind !== "Deployment" || !name) throw new KubeError("error: Try: kubectl scale deployment web --replicas=5", "BadRequest");
            const n = flag(args, "replicas");
            if (n === undefined || !/^\d+$/.test(n)) throw new KubeError("error: required flag(s) \"replicas\" not set", "BadRequest");
            must(ctx, "patch", kind, ns, name);
            c.update("Deployment", ns, name, (d) => (d.spec.replicas = Number(n)));
            lines.push(out(`deployment.apps/${name} scaled`));
            return;
        }

        case "set": {
            const [what, ...r] = rest;
            // "container=image" assignments (images may contain "/") vs the resource words
            const isAssign = (x: string) => /^[\w*.-]+=/.test(x) && !/^(deployment|deploy|deployments)\//.test(x);
            const t = targets(r.filter((x) => !isAssign(x)));
            const kind = t.kinds[0];
            const name = t.names[0];
            if (!kind || kind.kind !== "Deployment" || !name) throw new KubeError("error: Try: kubectl set image deployment/web nginx=nginx:1.27", "BadRequest");
            must(ctx, "patch", kind, ns, name);
            const assigns = r.filter(isAssign);
            if (what === "image") {
                if (assigns.length === 0) throw new KubeError("error: at least one image update is required. Use: nginx=nginx:1.27", "BadRequest");
                c.update("Deployment", ns, name, (d) => {
                    for (const a of assigns) {
                        const i = a.indexOf("=");
                        const cname = a.slice(0, i);
                        const targetsC = d.spec.template.spec.containers.filter((x: any) => cname === "*" || x.name === cname);
                        if (targetsC.length === 0) throw new KubeError(`error: unable to find container named "${cname}"`, "BadRequest");
                        for (const x of targetsC) x.image = a.slice(i + 1);
                    }
                });
                return void lines.push(out(`deployment.apps/${name} image updated`));
            }
            if (what === "resources") {
                const req = flag(args, "requests");
                const lim = flag(args, "limits");
                if (!req && !lim) throw new KubeError("error: you must specify --requests and/or --limits, e.g. --requests=cpu=500m,memory=256Mi", "BadRequest");
                c.update("Deployment", ns, name, (d) => {
                    for (const x of d.spec.template.spec.containers) {
                        x.resources = x.resources ?? {};
                        if (req) x.resources.requests = { ...(x.resources.requests ?? {}), ...parseResources(req) };
                        if (lim) x.resources.limits = { ...(x.resources.limits ?? {}), ...parseResources(lim) };
                    }
                });
                return void lines.push(out(`deployment.apps/${name} resource requirements updated`));
            }
            if (what === "serviceaccount" || what === "sa") {
                const sa = r.find((x) => !x.includes("/") && !kindOf(x) && x !== t.names[0]);
                if (!sa) throw new KubeError("error: Try: kubectl set serviceaccount deployment/reports reports-sa", "BadRequest");
                c.update("Deployment", ns, name, (d) => (d.spec.template.spec.serviceAccountName = sa));
                return void lines.push(out(`deployment.apps/${name} serviceaccount updated`));
            }
            if (what === "env") {
                const from = flag(args, "from");
                c.update("Deployment", ns, name, (d) => {
                    for (const x of d.spec.template.spec.containers) {
                        if (from) {
                            const [fk, fn] = from.split("/");
                            const key = fk.startsWith("secret") ? "secretRef" : "configMapRef";
                            x.envFrom = [...(x.envFrom ?? []).filter((e: any) => !(e[key]?.name === fn)), { [key]: { name: fn } }];
                        }
                        for (const a of assigns) {
                            const i = a.indexOf("=");
                            x.env = [...(x.env ?? []).filter((e: any) => e.name !== a.slice(0, i)), { name: a.slice(0, i), value: a.slice(i + 1) }];
                        }
                    }
                });
                return void lines.push(out(`deployment.apps/${name} env updated`));
            }
            throw new KubeError("error: Try: kubectl set image | resources | env", "BadRequest");
        }

        case "rollout": {
            const [sub, ...r] = rest;
            const t = targets(r);
            const name = t.names[0];
            if (t.kinds[0]?.kind !== "Deployment" || !name) throw new KubeError(`error: Try: kubectl rollout ${sub ?? "status"} deployment/web`, "BadRequest");
            const d = c.get("Deployment", ns, name);
            if (!d) throw new KubeError(`deployments.apps "${name}" not found`, "NotFound");
            const rss = c.ownedBy(d, "ReplicaSet").sort((a, b) => revisionOf(b) - revisionOf(a));
            if (sub === "status") {
                must(ctx, "get", infoFor("Deployment"), ns, name);
                const s = d.status ?? {};
                const want = d.spec.replicas;
                if ((s.updatedReplicas ?? 0) < want) lines.push(out(`Waiting for deployment "${name}" rollout to finish: ${s.updatedReplicas ?? 0} out of ${want} new replicas have been updated...`));
                else if ((s.replicas ?? 0) > want) lines.push(out(`Waiting for deployment "${name}" rollout to finish: ${(s.replicas ?? 0) - want} old replicas are pending termination...`));
                else if ((s.availableReplicas ?? 0) < want) lines.push(out(`Waiting for deployment "${name}" rollout to finish: ${s.availableReplicas ?? 0} of ${want} updated replicas are available...`));
                else lines.push(out(`deployment "${name}" successfully rolled out`));
                const stuck = deploymentStuck(c, d);
                if (stuck) lines.push(info(`The rollout is stuck: a new pod can't start (${stuck}). In a real terminal this command would keep waiting. Try kubectl get pods, then describe the broken pod, or kubectl rollout undo.`));
                return;
            }
            must(ctx, "patch", infoFor("Deployment"), ns, name);
            if (sub === "history") {
                lines.push(out(`deployment.apps/${name}`), ...table([["REVISION", "CHANGE-CAUSE"], ...rss.slice().reverse().map((r) => [String(revisionOf(r)), "<none>"])]));
                return;
            }
            if (sub === "undo") {
                const toRev = flag(args, "to-revision");
                const target = toRev ? rss.find((r) => revisionOf(r) === Number(toRev)) : rss[1];
                if (!target) throw new KubeError(toRev ? `error: unable to find specified revision ${toRev} in history` : `error: no rollout history found for deployment "${name}"`, "BadRequest");
                c.update("Deployment", ns, name, (x) => {
                    const tpl = clone(target.spec.template);
                    delete tpl.metadata.labels["pod-template-hash"];
                    x.spec.template = tpl;
                });
                return void lines.push(out(`deployment.apps/${name} rolled back`));
            }
            if (sub === "restart") {
                c.update("Deployment", ns, name, (x) => {
                    x.spec.template.metadata = x.spec.template.metadata ?? {};
                    x.spec.template.metadata.annotations = { ...(x.spec.template.metadata.annotations ?? {}), "kubectl.kubernetes.io/restartedAt": String(c.now) };
                });
                return void lines.push(out(`deployment.apps/${name} restarted`));
            }
            throw new KubeError("error: Try: kubectl rollout status | undo | history | restart deployment/web", "BadRequest");
        }

        case "expose": {
            const t = targets(rest);
            const kind = t.kinds[0];
            const name = t.names[0];
            if (!kind || !name || !["Deployment", "Pod"].includes(kind.kind)) throw new KubeError("error: Try: kubectl expose deployment web --port=80 --type=LoadBalancer", "BadRequest");
            const target = c.get(kind.kind, ns, name);
            if (!target) throw new KubeError(`${kind.plural} "${name}" not found`, "NotFound");
            const port = Number(flag(args, "port"));
            if (!(port >= 1 && port <= 65535)) throw new KubeError("error: couldn't find port via --port flag or introspection", "BadRequest");
            const type = flag(args, "type") ?? "ClusterIP";
            const svcName = flag(args, "name") ?? name;
            const svc = {
                apiVersion: "v1",
                kind: "Service",
                metadata: { name: svcName, labels: target.metadata.labels },
                spec: { type, selector: selectorLabels(target), ports: [{ port, targetPort: flag(args, "target-port") ? Number(flag(args, "target-port")) : port, protocol: "TCP" }] },
            } as unknown as Obj;
            if (dryRun(args) && flag(args, "output") === "yaml") return void lines.push(...outs(stringify(publicView(svc)).trimEnd()));
            must(ctx, "create", infoFor("Service"), ns, svcName);
            const made = c.create(svc, ns);
            lines.push(out(`service/${made.metadata.name} exposed`));
            return;
        }

        case "autoscale": {
            const t = targets(rest);
            const name = t.names[0];
            if (t.kinds[0]?.kind !== "Deployment" || !name) throw new KubeError("error: Try: kubectl autoscale deployment web --min=2 --max=10 --cpu-percent=50", "BadRequest");
            if (!c.get("Deployment", ns, name)) throw new KubeError(`deployments.apps "${name}" not found`, "NotFound");
            const max = Number(flag(args, "max"));
            if (!(max >= 1)) throw new KubeError("error: required flag(s) \"max\" not set", "BadRequest");
            const cpu = Number(flag(args, "cpu-percent") ?? 80);
            must(ctx, "create", infoFor("HorizontalPodAutoscaler"), ns, name);
            c.create({
                apiVersion: "autoscaling/v2",
                kind: "HorizontalPodAutoscaler",
                metadata: { name } as any,
                spec: { scaleTargetRef: { apiVersion: "apps/v1", kind: "Deployment", name }, minReplicas: Number(flag(args, "min") ?? 1), maxReplicas: max, metrics: [{ type: "Resource", resource: { name: "cpu", target: { type: "Utilization", averageUtilization: cpu } } }] },
            }, ns);
            lines.push(out(`horizontalpodautoscaler.autoscaling/${name} autoscaled`));
            return;
        }

        case "label": {
            const t = targets(rest.filter((x) => !/^[\w./-]+=|^[\w./-]+-$/.test(x) || x.includes("/") && !x.includes("=")));
            const changes = rest.filter((x) => /^[\w./-]+=|^[\w./-]+-$/.test(x) && !(x.includes("/") && !x.includes("=")));
            if (!t.kinds[0] || !t.names[0] || changes.length === 0) throw new KubeError("error: Try: kubectl label pod web-x tier=frontend", "BadRequest");
            const kind = t.kinds[0];
            must(ctx, "patch", kind, kind.namespaced ? ns : undefined, t.names[0]);
            c.update(kind.kind, ns, t.names[0], (o) => {
                o.metadata.labels = { ...(o.metadata.labels ?? {}) };
                for (const ch of changes) {
                    if (ch.endsWith("-")) delete o.metadata.labels[ch.slice(0, -1)];
                    else {
                        const i = ch.indexOf("=");
                        const k = ch.slice(0, i);
                        if (k in o.metadata.labels && !hasFlag(args, "overwrite")) throw new KubeError(`error: '${k}' already has a value (${o.metadata.labels[k]}), and --overwrite is false`, "BadRequest");
                        o.metadata.labels[k] = ch.slice(i + 1);
                    }
                }
            });
            lines.push(out(`${kind.kind.toLowerCase()}/${t.names[0]} labeled`));
            return;
        }

        case "patch": {
            const t = targets(rest);
            const kind = t.kinds[0];
            const patchText = flag(args, "patch");
            if (!kind || !t.names[0] || !patchText) throw new KubeError(`error: Try: kubectl patch deployment web -p '{"spec":{"replicas":5}}'`, "BadRequest");
            let patch: any;
            try {
                patch = JSON.parse(patchText);
            } catch {
                throw new KubeError("error: unable to parse patch: it must be JSON, like '{\"spec\":{\"replicas\":5}}'", "BadRequest");
            }
            must(ctx, "patch", kind, kind.namespaced ? ns : undefined, t.names[0]);
            const merge = (a: any, b: any): any => (b && typeof b === "object" && !Array.isArray(b) && a && typeof a === "object" ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, k in b ? (b[k] === null ? undefined : merge(a[k], b[k])) : a[k]])) : b);
            c.update(kind.kind, ns, t.names[0], (o) => {
                const next = merge(o, patch);
                for (const k of Object.keys(o)) delete (o as any)[k];
                Object.assign(o, next);
            });
            lines.push(out(`${resName(c.get(kind.kind, ns, t.names[0])!)} patched`));
            return;
        }

        case "logs": {
            const [first] = rest;
            if (!first) throw new KubeError("error: expected 'logs (POD | TYPE/NAME) [CONTAINER_NAME]'. Try: kubectl logs <pod-name>", "BadRequest");
            let pod: Obj | undefined;
            if (first.includes("/") && !first.startsWith("pod/")) {
                const [k, n] = first.split("/");
                const kind = kindOf(k);
                const owner = kind ? c.get(kind.kind, ns, n) : undefined;
                if (!owner) throw new KubeError(`${k}s "${n}" not found`, "NotFound");
                const pods =
                    owner.kind === "Deployment"
                        ? c.list("Pod", ns).filter((p) => Object.entries(owner.spec.selector.matchLabels).every(([lk, lv]) => p.metadata.labels?.[lk] === lv))
                        : c.ownedBy(owner, "Pod").sort((a, b) => b.metadata.creationTimestamp - a.metadata.creationTimestamp);
                pod = pods.find(podReady) ?? pods[0];
                if (pod) lines.push(info(`Found ${pods.length} pod(s), using pod/${pod.metadata.name}`));
            } else pod = c.get("Pod", ns, first.replace(/^pod\//, ""));
            if (!pod) throw new KubeError(`pods "${first}" not found`, "NotFound");
            must(ctx, "get", infoFor("Pod"), ns, pod.metadata.name);
            lines.push(...podLogs(c, pod, flag(args, "tail")));
            return;
        }

        case "exec": {
            const dd = rest.indexOf("--");
            const before = rest.slice(0, dd < 0 ? rest.length : dd);
            const cmd = dd < 0 ? [] : rest.slice(dd + 1);
            const podName = before[0]?.replace(/^pod\//, "");
            const pod = podName ? c.get("Pod", ns, podName) : undefined;
            if (!podName || cmd.length === 0) throw new KubeError("error: Try: kubectl exec <pod> -- curl http://web", "BadRequest");
            if (!pod) throw new KubeError(`pods "${podName}" not found`, "NotFound");
            must(ctx, "create", infoFor("Pod"), ns, podName);
            if (pod.status?._stage !== "running") throw new KubeError(`error: unable to upgrade connection: container not found ("${pod.spec.containers[0].name}")`, "BadRequest");
            const r = podExec(c, pod, cmd, ns);
            ctx.extra.exec = r.info;
            if (r.info.http) ctx.extra.http = r.info.http;
            lines.push(...r.lines);
            if (r.lines.some((l) => l.kind === "err")) throw new KubeError("command terminated with exit code 1", "Error");
            return;
        }

        case "run": {
            const [name] = rest;
            const image = flag(args, "image");
            if (!name || !image) throw new KubeError("error: Try: kubectl run web --image=nginx", "BadRequest");
            must(ctx, "create", infoFor("Pod"), ns, name);
            const pod = { apiVersion: "v1", kind: "Pod", metadata: { name, labels: { run: name } }, spec: { containers: [{ name, image }], restartPolicy: "Always" } } as unknown as Obj;
            if (dryRun(args) && flag(args, "output") === "yaml") return void lines.push(...outs(stringify(publicView(pod)).trimEnd()));
            c.create(pod, ns);
            lines.push(out(`pod/${name} created`));
            return;
        }

        case "cordon":
        case "uncordon":
        case "drain": {
            const [name] = rest.map((x) => x.replace(/^nodes?\//, ""));
            if (!name) throw new KubeError(`error: Try: kubectl ${verb} <node-name>`, "BadRequest");
            const node = c.get("Node", undefined, name);
            if (!node) throw new KubeError(`nodes "${name}" not found`, "NotFound");
            must(ctx, "patch", infoFor("Node"), undefined, name);
            if (verb === "uncordon") {
                c.update("Node", undefined, name, (n) => {
                    n.spec.unschedulable = false;
                    n.spec.taints = (n.spec.taints ?? []).filter((t: any) => t.key !== "node.kubernetes.io/unschedulable");
                });
                return void lines.push(out(`node/${name} uncordoned`));
            }
            if (verb === "cordon") {
                c.update("Node", undefined, name, (n) => (n.spec.unschedulable = true));
                return void lines.push(out(`node/${name} cordoned`));
            }
            if (!hasFlag(args, "ignore-daemonsets")) {
                const ds = podsOn(c, node).filter(isDaemonPod).map((p) => p.metadata.name);
                throw new KubeError(`error: cannot delete DaemonSet-managed Pods (use --ignore-daemonsets to ignore): ${ds.map((n) => "kube-system/" + n).join(", ")}`, "BadRequest");
            }
            c.update("Node", undefined, name, (n) => (n.spec.unschedulable = true));
            lines.push(out(`node/${name} cordoned`), out(`Warning: ignoring DaemonSet-managed Pods: ${podsOn(c, node).filter(isDaemonPod).map((p) => "kube-system/" + p.metadata.name).join(", ")}`));
            const r = evictFrom(c, node);
            for (const p of r.evicted) lines.push(out(`evicting pod ${p.metadata.namespace}/${p.metadata.name}`));
            for (const p of r.evicted) lines.push(out(`pod/${p.metadata.name} evicted`));
            ctx.extra.drained = name;
            if (r.blocked.length === 0) {
                lines.push(out(`node/${name} drained`));
                c.counters.drains = (c.counters.drains ?? 0) + 1;
                return;
            }
            node.status._evicting = true;
            for (const b of r.blocked) {
                lines.push({ kind: "err", text: `error when evicting pods/"${b.pod.metadata.name}" -n "${b.pod.metadata.namespace}" (will retry after 5s): Cannot evict pod as it would violate the pod's disruption budget.` });
            }
            lines.push(info(`PodDisruptionBudget ${r.blocked[0].pdb.metadata.name} protects these pods. kubectl drain keeps retrying: each time a replacement pod is Ready somewhere else, the next one can go. Watch with kubectl get pods -o wide and kubectl get pdb.`));
            ctx.extra.blocked = r.blocked.length;
            return;
        }

        case "taint": {
            // kubectl taint nodes <name> key=value:Effect | key:Effect- | key-
            const words = rest.filter((x) => !x.startsWith("-"));
            const [kindWord, nameArg, ...specs] = words[0]?.includes("/") ? [words[0].split("/")[0], words[0].split("/")[1], ...words.slice(1)] : words;
            if (kindOf(kindWord ?? "")?.kind !== "Node" || !nameArg || specs.length === 0) throw new KubeError("error: Try: kubectl taint nodes <node> dedicated=batch:NoSchedule  (add - at the end to remove)", "BadRequest");
            const node = c.get("Node", undefined, nameArg);
            if (!node) throw new KubeError(`nodes "${nameArg}" not found`, "NotFound");
            must(ctx, "patch", infoFor("Node"), undefined, nameArg);
            const removals = rest.filter((x) => x.endsWith("-") && x.length > 1 && x !== nameArg);
            const adds = specs.filter((x) => !x.endsWith("-"));
            let taints: any[] = [...(node.spec.taints ?? [])];
            for (const r of removals) {
                const body = r.slice(0, -1);
                const [kv, effect] = body.split(":");
                const key = kv.split("=")[0];
                const before = taints.length;
                taints = taints.filter((t) => !(t.key === key && (!effect || t.effect === effect)));
                if (taints.length === before) throw new KubeError(`error: taint "${body}" not found`, "NotFound");
            }
            for (const a of adds) {
                const m = /^([\w./-]+)(?:=([\w./-]*))?:(NoSchedule|PreferNoSchedule|NoExecute)$/.exec(a);
                if (!m) throw new KubeError(`error: invalid taint spec: ${a}. Use key=value:NoSchedule, key=value:PreferNoSchedule or key=value:NoExecute`, "BadRequest");
                const [, key, value, effect] = m;
                const same = taints.find((t) => t.key === key && t.effect === effect);
                if (same && !hasFlag(args, "overwrite")) throw new KubeError(`error: node ${nameArg} already has ${key} taint(s) with same effect(s) and --overwrite is false`, "BadRequest");
                taints = [...taints.filter((t) => !(t.key === key && t.effect === effect)), { key, ...(value ? { value } : {}), effect, ...(effect === "NoExecute" ? { timeAdded: String(c.now) } : {}) }];
                c.memo.taintedAt = { ...(c.memo.taintedAt ?? {}), [`${nameArg}/${key}`]: c.now };
            }
            c.update("Node", undefined, nameArg, (n) => (n.spec.taints = taints));
            lines.push(out(`node/${nameArg} ${adds.length ? "tainted" : "untainted"}`));
            return;
        }

        case "auth": {
            const [sub, v, res] = rest;
            if (sub === "whoami") {
                const extra = ctx.id.arn ? [["Extra: arn", `[${ctx.id.arn}]`], ["Extra: canonicalArn", `[${ctx.id.principal}]`], ["Extra: principalId", `[AROAEXAMPLE:${ctx.id.arn.split("/").pop()}]`]] : [];
                return void lines.push(...table([["ATTRIBUTE", "VALUE"], ["Username", ctx.id.user], ["Groups", `[${ctx.id.groups.join(" ")}]`], ...extra]));
            }
            if (sub !== "can-i" || !v || !res) throw new KubeError("error: Try: kubectl auth can-i list pods --as=jane -n dev", "BadRequest");
            const [rname, name] = res.split("/");
            const kind = kindOf(rname);
            if (!kind && rname !== "*") throw new KubeError(`the server doesn't have a resource type "${rname}"`, "NotFound");
            const ok = kind ? authorize(c, ctx.id, v, kind, ctx.allNs ? undefined : ns, name) : authorize(c, ctx.id, v, { ...infoFor("Pod"), plural: "*", group: "*" }, ns);
            ctx.extra.answer = ok;
            lines.push(out(ok ? "yes" : "no"));
            return;
        }

        case "config": {
            const [sub] = rest;
            if (sub === "current-context") return void lines.push(out("captain@my-cluster.us-east-1.eksctl.io"));
            if (sub === "get-contexts") {
                return void lines.push(...table([["CURRENT", "NAME", "CLUSTER", "AUTHINFO", "NAMESPACE"], ["*", "captain@my-cluster.us-east-1.eksctl.io", "my-cluster.us-east-1.eksctl.io", "captain@my-cluster.us-east-1.eksctl.io", c.currentNamespace === "default" ? "" : c.currentNamespace]]));
            }
            if (sub === "set-context") {
                const nsv = flag(args, "namespace");
                if (!hasFlag(args, "current") || !nsv) throw new KubeError("error: Try: kubectl config set-context --current --namespace=dev", "BadRequest");
                if (!c.get("Namespace", undefined, nsv)) lines.push(info(`Note: namespace "${nsv}" doesn't exist yet. Create it with kubectl create namespace ${nsv}.`));
                c.currentNamespace = nsv;
                ctx.extra.namespaceSet = nsv;
                return void lines.push(out('Context "captain@my-cluster.us-east-1.eksctl.io" modified.'));
            }
            throw new KubeError("error: Try: kubectl config get-contexts | current-context | set-context --current --namespace=dev", "BadRequest");
        }

        case "cluster-info":
            return void lines.push(out("Kubernetes control plane is running at https://3F2A9C1B0D.gr7.us-east-1.eks.amazonaws.com"), out("CoreDNS is running at https://3F2A9C1B0D.gr7.us-east-1.eks.amazonaws.com/api/v1/namespaces/kube-system/services/kube-dns:dns/proxy"));

        case "version":
            return void lines.push(out("Client Version: v1.31.1"), out("Kustomize Version: v5.4.2"), out(`Server Version: ${SERVER[c.k8sVersion]}`));

        case "api-resources":
            return void lines.push(...table([["NAME", "SHORTNAMES", "APIVERSION", "NAMESPACED", "KIND"], ...KINDS.map((k) => [k.plural, k.short.join(","), k.apiVersion, String(k.namespaced), k.kind])]));

        case "edit":
            throw new KubeError("error: kubectl edit opens an editor, which this terminal doesn't have. Save the object to a file instead: kubectl get deployment web -o yaml > web.yaml, edit it in the Files tab, then kubectl apply -f web.yaml", "BadRequest");

        default:
            throw new KubeError(`error: unknown command "${verb}" for "kubectl". Type help to see what you can do.`, "BadRequest");
    }
}

function deploymentStuck(c: Cluster, d: Obj): string | undefined {
    const bad = c.ownedBy(d, "ReplicaSet").flatMap((r) => c.ownedBy(r, "Pod")).find((p) => ["ImagePullBackOff", "ErrImagePull", "CrashLoopBackOff"].includes(p.status?.reason));
    return bad?.status.reason;
}

function podLogs(c: Cluster, pod: Obj, tail?: string): Line[] {
    const st = pod.status;
    if (!pod.spec.nodeName || st._stage === "creating" || st._stage === "errpull" || st._stage === "backoff") {
        return [{ kind: "err", text: `Error from server (BadRequest): container "${pod.spec.containers[0].name}" in pod "${pod.metadata.name}" is waiting to start: ${st._stage === "backoff" || st._stage === "errpull" ? "trying and failing to pull image" : "ContainerCreating"}` }];
    }
    if ((st.reason === "CrashLoopBackOff" || st.reason === "OOMKilled") && st._lastReason === "OOMKilled") {
        return [out("starting report builder"), out("loading 1.2 million rows into memory..."), out("allocated 128Mi... 192Mi... 256Mi..."), info("The log just stops: the kernel killed the process for using too much memory. kubectl describe pod shows OOMKilled.")];
    }
    const image = pod.spec.containers[0].image;
    const shellPlan = checkImage(image).ok && (checkImage(image) as { behavior: string }).behavior === "exits" ? commandPlan(pod.spec.containers[0]) : null;
    if (shellPlan) return shellPlan.echoes.length ? shellPlan.echoes.map(out) : [out("(no output)")];
    if (st.reason === "CrashLoopBackOff" || st.reason === "Error") {
        return st._exit === 0
            ? [out("(no output)"), info("The container ran and exited at once without printing anything. Try kubectl describe pod to see the exit code.")]
            : [out("panic: cannot connect to database: connection refused"), out("goroutine 1 [running]:"), out("main.main()\n\t/app/main.go:21 +0x7c"), info("The app crashed on start. The error above is the reason.")];
    }
    const repo = image;
    const app = appProfile(pod);
    if (app.warmup !== undefined || app.freezeAfter !== undefined) {
        const t = upFor(c, pod);
        const lines = ["api starting, loading cache..."];
        if (app.warmup !== undefined) lines.push(t >= app.warmup ? "cache loaded, ready to serve" : `cache ${Math.min(99, Math.round((t / app.warmup) * 100))}% loaded`);
        if (app.freezeAfter !== undefined) lines.push("listening on :80", ...(t >= app.freezeAfter ? ["acquiring lock for order table...", "(nothing printed since: the app is stuck waiting for a lock)"] : ['"GET /cart" 200']));
        return lines.map(out);
    }
    const all = repo.includes("karpenter")
        ? ['{"level":"INFO","message":"discovered cluster","cluster":"my-cluster"}', '{"level":"INFO","message":"waiting for NodePool"}']
        : repo.includes("load-balancer")
          ? ['{"level":"info","msg":"version","GitVersion":"v2.8.1"}', '{"level":"info","msg":"watching Ingress and Service resources"}']
          : ['10.0.1.17 - - "GET / HTTP/1.1" 200 615', '10.0.2.43 - - "GET /logo.png HTTP/1.1" 200 4821', '10.0.1.17 - - "GET /about HTTP/1.1" 404 153', '10.0.3.9  - - "GET / HTTP/1.1" 200 615'];
    const n = tail ? Number(tail) : all.length;
    return [...all.slice(-n).map(out), ...(repo.startsWith("nginx") ? [info("Logs are what your app prints. They're the first place to look when something is odd.")] : [])];
}

export function kubectl(c: Cluster, tokens: string[]): Out {
    const args = parseArgs(tokens);
    const [verb = "", ...rest] = args.pos;
    const ns = flag(args, "namespace") ?? c.currentNamespace;
    // Who is calling: the IAM identity from the AWS profile, mapped by an EKS access entry
    const base = identityFromAws(c);
    const offline = ["config", "version", "api-resources"].includes(verb);
    if (!base && !offline) {
        return { lines: [{ kind: "err", text: "error: You must be logged in to the server (Unauthorized)" }], ok: false, verb, ns, extra: { unauthorized: true, profile: c.awsProfile } };
    }
    let id = base ?? identityFor("system:anonymous");
    const as = flag(args, "as");
    if (as && base) {
        // Impersonation (--as) is itself a permission
        if (!authorize(c, base, "impersonate", USERS, undefined, as)) {
            return { lines: [{ kind: "err", text: `Error from server (Forbidden): users "${as}" is forbidden: User "${base.user}" cannot impersonate resource "users" in API group "" at the cluster scope` }], ok: false, verb, ns };
        }
        id = identityFor(as, args.flags["as-group"]);
    }
    const ctx: Ctx = { c, id, ns, allNs: hasFlag(args, "all-namespaces"), args, lines: [], extra: { profile: c.awsProfile, user: id.user } };
    const kindWord = verb === "get" || verb === "describe" || verb === "delete" || verb === "scale" || verb === "expose" || verb === "autoscale" ? rest[0]?.split(/[,/]/)[0] : verb === "create" ? rest[0] : undefined;
    const res: Out = { lines: [], ok: true, verb, ns, resource: kindWord ? kindOf(kindWord)?.plural : undefined, name: rest[1] ?? rest[0]?.split("/")[1] };
    if (!verb) {
        res.lines = [out("kubectl controls the Kubernetes cluster manager."), info("Try: kubectl get pods | kubectl create deployment web --image=nginx | kubectl apply -f file.yaml. Type help for more.")];
        res.ok = false;
        return res;
    }
    try {
        run(ctx, verb, rest);
        res.lines = ctx.lines;
        res.extra = ctx.extra;
    } catch (e) {
        if (e instanceof KubeError) {
            const text = e.message.startsWith("error:") || e.reason === "Error" ? e.message : errPrefix(e);
            res.lines = [...ctx.lines, ...text.split("\n").map((t) => ({ kind: "err" as const, text: t }))];
            res.ok = false;
            res.extra = { ...ctx.extra, reason: e.reason };
        } else throw e;
    }
    void TICK_SECONDS;
    return res;
}
