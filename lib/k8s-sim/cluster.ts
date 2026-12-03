/* eslint-disable @typescript-eslint/no-explicit-any */
import {
    KINDS,
    KubeError,
    NAME_RE,
    clone,
    deepEqual,
    hashString,
    infoFor,
    matchSelector,
    mulberry32,
    type KindInfo,
    type Obj,
} from "./model";
import { INSTANCE_TYPES, ZONES, allocatable, instanceType } from "./registry";
import { runControllers } from "./controllers";

export type SimEvent = {
    ns: string;
    type: "Normal" | "Warning";
    reason: string;
    message: string;
    kind: string;
    name: string;
    count: number;
    first: number;
    last: number;
    source: string;
};

export type Release = {
    name: string;
    namespace: string;
    chart: string;
    chartVersion: string;
    appVersion: string;
    revisions: { revision: number; values: any; manifest: string; status: string; updated: number; description: string; objects: { kind: string; ns: string; name: string }[] }[];
};

export type NodeGroup = { name: string; min: number; max: number; desired: number; instanceType: string };

/** Seconds of simulated time that pass in one tick() */
export const TICK_SECONDS = 5;

export class Cluster {
    now = 0;
    objs: Obj[] = [];
    events: SimEvent[] = [];
    /** Files the player can edit and `kubectl apply -f` */
    files: Record<string, string> = {};
    releases: Release[] = [];
    repos: Record<string, string> = {};
    traffic: Record<string, "low" | "normal" | "high"> = {};
    /** Round-robin counters so repeated curl calls visit different pods */
    rr: Record<string, number> = {};
    /** Counts of notable things the player did (e.g. drains), for lessons to check */
    counters: Record<string, number> = {};
    nodegroup: NodeGroup = { name: "workers", min: 1, max: 5, desired: 2, instanceType: "t3.medium" };
    clusterName = "my-cluster";
    /** kubectl's current namespace (kubectl config set-context --current --namespace=...) */
    currentNamespace = "default";
    /** True when the last tick() changed something, so a UI knows to keep ticking */
    changed = false;
    /** Bumps whenever anything may have changed; handy as a React key */
    version = 0;
    rng: () => number;
    private uidCounter = 0;
    private podIpCounter = 0;
    private serviceIpCounter = 10;

    constructor(opts: { seed?: number; bare?: boolean } = {}) {
        this.rng = mulberry32(opts.seed ?? Math.floor(Math.random() * 1e9));
        if (!opts.bare) this.bootstrap();
    }

    // ---------- helpers ----------
    uid(): string {
        return `${hashString(`uid-${this.uidCounter++}`, 8)}-${hashString(String(this.uidCounter), 4)}`;
    }
    rand(n: number): string {
        const chars = "bcdfghjklmnpqrstvwxz2456789";
        return Array.from({ length: n }, () => chars[Math.floor(this.rng() * chars.length)]).join("");
    }
    nextPodIp(): string {
        const n = this.podIpCounter++;
        return `192.168.${32 + (n >> 8)}.${(n & 255) + 1}`;
    }
    nextServiceIp(): string {
        const n = this.serviceIpCounter++;
        return `172.20.${n >> 8}.${n & 255}`;
    }
    touch() {
        this.version++;
    }

    // ---------- files the player edits (kubectl apply -f reads them) ----------
    writeFile(name: string, text: string) {
        this.files[name] = text;
        this.touch();
    }
    deleteFile(name: string) {
        delete this.files[name];
        this.touch();
    }

    // ---------- store ----------
    list(kind: string, ns?: string): Obj[] {
        return this.objs.filter((o) => o.kind === kind && (ns === undefined || o.metadata.namespace === ns));
    }
    get(kind: string, ns: string | undefined, name: string): Obj | undefined {
        const namespaced = infoFor(kind).namespaced;
        return this.objs.find((o) => o.kind === kind && o.metadata.name === name && (!namespaced || o.metadata.namespace === ns));
    }
    byUid(uid: string): Obj | undefined {
        return this.objs.find((o) => o.metadata.uid === uid);
    }
    ownedBy(owner: Obj, kind?: string): Obj[] {
        return this.objs.filter((o) => (!kind || o.kind === kind) && o.metadata.ownerReferences?.some((r) => r.uid === owner.metadata.uid));
    }
    namespaceExists(ns: string) {
        const n = this.get("Namespace", undefined, ns);
        return !!n && !n.metadata.deletionTimestamp;
    }

    /** Add a new object. Fills in defaults and checks it like the API server would. */
    create(input: Obj, defaultNs?: string): Obj {
        const obj = clone(input) as Obj;
        const info = KINDS.find((k) => k.kind === obj.kind);
        if (!obj.kind) throw new KubeError('error: Object \'Kind\' is missing', "BadRequest");
        if (!info) throw new KubeError(`no matches for kind "${obj.kind}" in version "${obj.apiVersion}"`, "BadRequest");
        if (obj.apiVersion !== info.apiVersion) {
            throw new KubeError(`no matches for kind "${obj.kind}" in version "${obj.apiVersion}". Did you mean apiVersion: ${info.apiVersion}?`, "BadRequest");
        }
        obj.metadata = obj.metadata ?? ({} as any);
        const name = obj.metadata.name;
        if (!name) throw new KubeError(`${info.kind} "" is invalid: metadata.name: Required value: name or generateName is required`, "Invalid");
        if (!NAME_RE.test(name) || name.length > 253) {
            throw new KubeError(
                `${info.kind} "${name}" is invalid: metadata.name: Invalid value: "${name}": a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character`,
                "Invalid"
            );
        }
        if (info.namespaced) {
            obj.metadata.namespace = obj.metadata.namespace || defaultNs || "default";
            const nsName = obj.metadata.namespace;
            if (!this.namespaceExists(nsName)) {
                throw new KubeError(`namespaces "${nsName}" not found`, "NotFound");
            }
        } else delete obj.metadata.namespace;
        if (this.get(info.kind, obj.metadata.namespace, name)) {
            throw new KubeError(`${this.longName(info)} "${name}" already exists`, "AlreadyExists");
        }
        obj.metadata.uid = this.uid();
        obj.metadata.creationTimestamp = this.now;
        obj.metadata.generation = 1;
        this.admit(obj, info);
        this.objs.push(obj);
        this.changed = true;
        this.touch();
        return obj;
    }

    /** Create the object, or update it when it already exists (kubectl apply). */
    apply(input: Obj, defaultNs?: string): { obj: Obj; result: "created" | "configured" | "unchanged" } {
        const info = KINDS.find((k) => k.kind === input.kind);
        if (!info) return { obj: this.create(input, defaultNs), result: "created" };
        const ns = info.namespaced ? input.metadata?.namespace || defaultNs || "default" : undefined;
        const existing = input.metadata?.name ? this.get(info.kind, ns, input.metadata.name) : undefined;
        if (!existing) return { obj: this.create(input, defaultNs), result: "created" };
        const next = clone(input) as Obj;
        const merged: Obj = {
            ...existing,
            metadata: {
                ...existing.metadata,
                labels: next.metadata.labels ?? existing.metadata.labels,
                annotations: { ...(existing.metadata.annotations ?? {}), ...(next.metadata.annotations ?? {}) },
            },
        };
        for (const k of Object.keys(next)) if (!["apiVersion", "kind", "metadata", "status"].includes(k)) (merged as any)[k] = next[k];
        this.admit(merged, info, existing);
        // Unchanged check ignores fields the controllers fill in
        const strip = (o: Obj) => ({ labels: o.metadata.labels ?? {}, ann: o.metadata.annotations ?? {}, spec: o.spec, data: o.data, rules: o.rules, subjects: o.subjects, roleRef: o.roleRef, stringData: undefined });
        if (deepEqual(strip(existing), strip(merged))) return { obj: existing, result: "unchanged" };
        if (!deepEqual(existing.spec, merged.spec) || !deepEqual(existing.data, merged.data)) {
            merged.metadata.generation = (existing.metadata.generation ?? 1) + 1;
        }
        const i = this.objs.indexOf(existing);
        this.objs[i] = merged;
        this.changed = true;
        this.touch();
        return { obj: merged, result: "configured" };
    }

    /** Change an existing object in place. The callback may throw KubeError to refuse the change. */
    update(kind: string, ns: string | undefined, name: string, fn: (o: Obj) => void): Obj {
        const o = this.get(kind, ns, name);
        if (!o) throw new KubeError(`${this.longName(infoFor(kind))} "${name}" not found`, "NotFound");
        const before = JSON.stringify(o.spec) + JSON.stringify(o.data);
        const draft = clone(o);
        fn(draft);
        this.admit(draft, infoFor(kind), o);
        Object.assign(o, draft);
        if (JSON.stringify(o.spec) + JSON.stringify(o.data) !== before) o.metadata.generation = (o.metadata.generation ?? 1) + 1;
        this.changed = true;
        this.touch();
        return o;
    }

    /** Delete an object. Pods stop gracefully (Terminating first). Dependents are cleaned up by the garbage collector. */
    delete(kind: string, ns: string | undefined, name: string): Obj {
        const o = this.get(kind, ns, name);
        if (!o) throw new KubeError(`${this.longName(infoFor(kind))} "${name}" not found`, "NotFound");
        this.remove(o);
        return o;
    }

    remove(o: Obj) {
        if (o.metadata.deletionTimestamp) return;
        if (o.kind === "Pod" && o.spec?.nodeName) {
            o.metadata.deletionTimestamp = this.now;
            o.status = { ...o.status, reason: "Terminating", _stage: "terminating" };
        } else if (o.kind === "Namespace") {
            if (["default", "kube-system", "kube-public", "kube-node-lease"].includes(o.metadata.name)) {
                throw new KubeError(`namespaces "${o.metadata.name}" is forbidden: this namespace may not be deleted`, "Forbidden");
            }
            o.metadata.deletionTimestamp = this.now;
            o.status = { phase: "Terminating" };
            for (const x of this.objs.filter((y) => y.metadata.namespace === o.metadata.name)) this.remove(x);
        } else {
            this.objs = this.objs.filter((x) => x !== o);
        }
        this.changed = true;
        this.touch();
    }

    // ---------- admission: defaults and validation ----------
    private longName(info: KindInfo) {
        return info.group ? `${info.plural}.${info.group}` : info.plural;
    }

    private admit(o: Obj, info: KindInfo, existing?: Obj) {
        const invalid = (field: string, why: string): never => {
            throw new KubeError(`${info.kind}${info.group ? "." + info.group.split(".")[0] : ""} "${o.metadata.name}" is invalid: ${field}: ${why}`, "Invalid");
        };
        o.metadata.labels = o.metadata.labels ?? {};
        switch (o.kind) {
            case "Namespace":
                o.metadata.labels["kubernetes.io/metadata.name"] = o.metadata.name;
                o.status = existing?.status ?? { phase: "Active" };
                break;
            case "Pod": {
                const cs = o.spec?.containers;
                if (!Array.isArray(cs) || cs.length === 0) invalid("spec.containers", "Required value");
                for (const c of cs) {
                    if (!c.name) invalid("spec.containers[0].name", "Required value");
                    if (!c.image) invalid("spec.containers[0].image", "Required value");
                    this.checkResources(c, invalid);
                }
                o.spec.restartPolicy = o.spec.restartPolicy ?? "Always";
                o.status = existing?.status ?? { phase: "Pending" };
                break;
            }
            case "Deployment": {
                const s = o.spec ?? (o.spec = {});
                if (!s.selector) invalid("spec.selector", "Required value");
                if (!s.template?.spec?.containers?.length) invalid("spec.template.spec.containers", "Required value");
                const tl = s.template.metadata?.labels ?? {};
                if (!matchSelector(s.selector, tl)) {
                    invalid("spec.template.metadata.labels", `Invalid value: ${JSON.stringify(tl)}: \`selector\` does not match template \`labels\``);
                }
                for (const c of s.template.spec.containers) {
                    if (!c.name) invalid("spec.template.spec.containers[0].name", "Required value");
                    if (!c.image) invalid("spec.template.spec.containers[0].image", "Required value");
                    this.checkResources(c, invalid);
                }
                s.replicas = s.replicas ?? 1;
                if (!Number.isInteger(s.replicas) || s.replicas < 0) invalid("spec.replicas", `Invalid value: ${s.replicas}: must be greater than or equal to 0`);
                s.strategy = s.strategy ?? { type: "RollingUpdate", rollingUpdate: { maxSurge: "25%", maxUnavailable: "25%" } };
                s.revisionHistoryLimit = s.revisionHistoryLimit ?? 10;
                o.status = existing?.status ?? {};
                break;
            }
            case "DaemonSet":
                if (!o.spec?.template?.spec?.containers?.length) invalid("spec.template.spec.containers", "Required value");
                o.status = existing?.status ?? {};
                break;
            case "ReplicaSet":
                o.status = existing?.status ?? {};
                break;
            case "Service": {
                const s = o.spec ?? (o.spec = {});
                if (!Array.isArray(s.ports) || s.ports.length === 0) invalid("spec.ports", "Required value");
                s.type = s.type ?? "ClusterIP";
                if (!["ClusterIP", "NodePort", "LoadBalancer", "ExternalName"].includes(s.type)) invalid("spec.type", `Unsupported value: "${s.type}": supported values: "ClusterIP", "ExternalName", "LoadBalancer", "NodePort"`);
                s.clusterIP = existing?.spec?.clusterIP ?? s.clusterIP ?? this.nextServiceIp();
                s.ports = s.ports.map((p: any, i: number) => {
                    if (!Number.isInteger(p.port) || p.port < 1 || p.port > 65535) invalid(`spec.ports[${i}].port`, `Invalid value: ${p.port}: must be between 1 and 65535, inclusive`);
                    const np = existing?.spec?.ports?.[i]?.nodePort;
                    return {
                        protocol: "TCP",
                        ...p,
                        targetPort: p.targetPort ?? p.port,
                        ...(s.type !== "ClusterIP" ? { nodePort: p.nodePort ?? np ?? 30000 + Math.floor(this.rng() * 2767) } : {}),
                    };
                });
                o.status = existing?.status ?? {};
                break;
            }
            case "ConfigMap":
                o.data = o.data ?? {};
                break;
            case "Secret": {
                o.type = o.type ?? "Opaque";
                const data: Record<string, string> = { ...(o.data ?? {}) };
                for (const [k, v] of Object.entries(o.stringData ?? {})) data[k] = btoa(String(v));
                o.data = data;
                delete o.stringData;
                break;
            }
            case "HorizontalPodAutoscaler": {
                const s = o.spec ?? (o.spec = {});
                if (!s.scaleTargetRef?.name) invalid("spec.scaleTargetRef.name", "Required value");
                if (!(s.maxReplicas >= 1)) invalid("spec.maxReplicas", "Invalid value: 0: must be greater than 0");
                s.minReplicas = s.minReplicas ?? 1;
                if (s.minReplicas > s.maxReplicas) invalid("spec.maxReplicas", `Invalid value: ${s.maxReplicas}: must be greater than or equal to \`minReplicas\``);
                s.metrics = s.metrics ?? [{ type: "Resource", resource: { name: "cpu", target: { type: "Utilization", averageUtilization: 80 } } }];
                o.status = existing?.status ?? {};
                break;
            }
            case "Ingress": {
                const rules = o.spec?.rules ?? [];
                if (!o.spec?.defaultBackend && rules.length === 0) invalid("spec", "Invalid value: either `defaultBackend` or `rules` must be specified");
                for (const r of rules) {
                    for (const p of r.http?.paths ?? []) {
                        if (!p.pathType) invalid("spec.rules[0].http.paths[0].pathType", "Required value: pathType must be specified");
                        if (!p.backend?.service?.name) invalid("spec.rules[0].http.paths[0].backend.service", "Required value");
                    }
                }
                o.status = existing?.status ?? {};
                break;
            }
            case "RoleBinding":
            case "ClusterRoleBinding":
                if (!o.roleRef?.name) invalid("roleRef", "Required value");
                o.subjects = o.subjects ?? [];
                break;
            case "Role":
            case "ClusterRole":
                o.rules = o.rules ?? [];
                break;
            case "NodePool":
                if (!o.spec?.template?.spec?.nodeClassRef?.name) invalid("spec.template.spec.nodeClassRef.name", "Required value");
                o.status = existing?.status ?? {};
                break;
            case "EC2NodeClass":
                for (const f of ["role", "amiSelectorTerms", "subnetSelectorTerms", "securityGroupSelectorTerms"]) {
                    if (!o.spec?.[f]) invalid(`spec.${f}`, "Required value");
                }
                o.status = existing?.status ?? {};
                break;
        }
    }

    private checkResources(c: any, invalid: (f: string, w: string) => never) {
        const r = c.resources ?? {};
        for (const kind of ["requests", "limits"] as const) {
            for (const [k, v] of Object.entries(r[kind] ?? {})) {
                if (!/^\d+(\.\d+)?(m|[KMGT]i?)?$/.test(String(v))) invalid(`spec.containers[0].resources.${kind}[${k}]`, `Invalid value: "${v}": quantities must match the regular expression '^([+-]?[0-9.]+)([eEinumkKMGTP]*[-+]?[0-9]*)$'`);
            }
        }
    }

    // ---------- events ----------
    event(o: Obj, type: "Normal" | "Warning", reason: string, message: string, source = "kubelet") {
        const ns = o.metadata.namespace ?? "default";
        const last = this.events[this.events.length - 1];
        const dup = this.events.slice(-30).find((e) => e.kind === o.kind && e.name === o.metadata.name && e.ns === ns && e.reason === reason && e.message === message);
        if (dup) {
            dup.count++;
            dup.last = this.now;
            return;
        }
        void last;
        this.events.push({ ns, type, reason, message, kind: o.kind, name: o.metadata.name, count: 1, first: this.now, last: this.now, source });
        if (this.events.length > 400) this.events.shift();
    }

    eventsFor(o: Obj): SimEvent[] {
        return this.events.filter((e) => e.kind === o.kind && e.name === o.metadata.name && e.ns === (o.metadata.namespace ?? "default"));
    }

    // ---------- nodes ----------
    nodeName(): string {
        for (;;) {
            const n = `ip-192-168-${Math.floor(this.rng() * 250) + 1}-${Math.floor(this.rng() * 250) + 1}.ec2.internal`;
            if (!this.get("Node", undefined, n)) return n;
        }
    }

    addNode(opts: { type: string; labels?: Record<string, string>; taints?: any[]; ready?: boolean; readyAfter?: number; zone?: string }): Obj {
        const t = instanceType(opts.type) ?? INSTANCE_TYPES[0];
        const alloc = allocatable(t);
        const name = this.nodeName();
        const zone = opts.zone ?? ZONES[Math.floor(this.rng() * ZONES.length)];
        const node: Obj = {
            apiVersion: "v1",
            kind: "Node",
            metadata: {
                name,
                uid: this.uid(),
                creationTimestamp: this.now,
                labels: {
                    "kubernetes.io/hostname": name,
                    "kubernetes.io/os": "linux",
                    "kubernetes.io/arch": "amd64",
                    "node.kubernetes.io/instance-type": t.name,
                    "topology.kubernetes.io/region": "us-east-1",
                    "topology.kubernetes.io/zone": zone,
                    ...(opts.labels ?? {}),
                },
            },
            spec: { providerID: `aws:///${zone}/i-${this.rand(17)}`, taints: opts.taints ?? [] },
            status: {
                capacity: { cpu: String(t.vcpu), memory: `${t.memGiB * 1024}Mi`, pods: String(t.maxPods) },
                allocatable: { cpu: `${alloc.cpu}m`, memory: `${alloc.memory}Mi`, pods: String(t.maxPods) },
                addresses: [{ type: "InternalIP", address: name.replace(/^ip-/, "").replace(".ec2.internal", "").replace(/-/g, ".") }],
                nodeInfo: { kubeletVersion: "v1.30.4-eks-a737599", osImage: "Amazon Linux 2023", containerRuntimeVersion: "containerd://1.7.20" },
                conditions: [{ type: "Ready", status: opts.ready ? "True" : "False", reason: opts.ready ? "KubeletReady" : "KubeletNotReady" }],
                _readyAt: this.now + (opts.readyAfter ?? 2) * TICK_SECONDS,
            },
        };
        this.objs.push(node);
        this.changed = true;
        this.touch();
        return node;
    }

    // ---------- time ----------
    /** Advance simulated time by one step and run every controller once. Returns whether anything changed. */
    tick(): boolean {
        this.now += TICK_SECONDS;
        this.changed = false;
        runControllers(this);
        this.touch();
        return this.changed;
    }

    /** Run ticks until the cluster stops changing (or maxTicks). Handy for tests and for fast-forward. */
    settle(maxTicks = 60): number {
        let n = 0;
        while (n < maxTicks) {
            n++;
            if (!this.tick()) break;
        }
        return n;
    }

    // ---------- bootstrap an empty EKS cluster ----------
    private bootstrap() {
        for (const ns of ["default", "kube-system", "kube-public", "kube-node-lease"]) {
            this.create({ apiVersion: "v1", kind: "Namespace", metadata: { name: ns } as any });
        }
        this.create({
            apiVersion: "v1",
            kind: "Service",
            metadata: { name: "kubernetes", namespace: "default", labels: { component: "apiserver", provider: "kubernetes" } } as any,
            spec: { ports: [{ name: "https", port: 443, targetPort: 443 }], clusterIP: "172.20.0.1" },
        });
        const ds = (name: string, cpu: string, image: string) =>
            this.create({
                apiVersion: "apps/v1",
                kind: "DaemonSet",
                metadata: { name, namespace: "kube-system", labels: { "k8s-app": name } } as any,
                spec: {
                    selector: { matchLabels: { "k8s-app": name } },
                    template: {
                        metadata: { labels: { "k8s-app": name } },
                        spec: { containers: [{ name, image, resources: { requests: { cpu } } }] },
                    },
                },
            });
        ds("aws-node", "25m", "public.ecr.aws/eks/aws-node:v1.18.3");
        ds("kube-proxy", "100m", "public.ecr.aws/eks/kube-proxy:v1.30.0");
        this.create({
            apiVersion: "apps/v1",
            kind: "Deployment",
            metadata: { name: "coredns", namespace: "kube-system", labels: { "k8s-app": "kube-dns" } } as any,
            spec: {
                replicas: 2,
                selector: { matchLabels: { "k8s-app": "kube-dns" } },
                template: {
                    metadata: { labels: { "k8s-app": "kube-dns" } },
                    spec: { containers: [{ name: "coredns", image: "public.ecr.aws/eks/coredns:v1.11.1", resources: { requests: { cpu: "100m", memory: "70Mi" } } }] },
                },
            },
        });
        const verbs = (v: string[]) => v;
        const view = [{ apiGroups: ["", "apps", "autoscaling", "networking.k8s.io"], resources: ["pods", "services", "endpoints", "configmaps", "deployments", "replicasets", "daemonsets", "horizontalpodautoscalers", "ingresses", "namespaces", "serviceaccounts", "events"], verbs: verbs(["get", "list", "watch"]) }];
        const edit = [{ apiGroups: ["", "apps", "autoscaling", "networking.k8s.io"], resources: ["pods", "services", "endpoints", "configmaps", "secrets", "deployments", "replicasets", "daemonsets", "horizontalpodautoscalers", "ingresses", "serviceaccounts", "events"], verbs: verbs(["get", "list", "watch", "create", "update", "patch", "delete"]) }];
        const roles: [string, any[]][] = [
            ["cluster-admin", [{ apiGroups: ["*"], resources: ["*"], verbs: ["*"] }]],
            ["admin", [...edit, { apiGroups: ["rbac.authorization.k8s.io"], resources: ["roles", "rolebindings"], verbs: ["*"] }]],
            ["edit", edit],
            ["view", view],
        ];
        for (const [name, rules] of roles) this.create({ apiVersion: "rbac.authorization.k8s.io/v1", kind: "ClusterRole", metadata: { name, labels: { "kubernetes.io/bootstrapping": "rbac-defaults" } } as any, rules });
        this.create({
            apiVersion: "rbac.authorization.k8s.io/v1",
            kind: "ClusterRoleBinding",
            metadata: { name: "cluster-admin" } as any,
            roleRef: { apiGroup: "rbac.authorization.k8s.io", kind: "ClusterRole", name: "cluster-admin" },
            subjects: [{ kind: "Group", name: "system:masters", apiGroup: "rbac.authorization.k8s.io" }],
        });
        for (let i = 0; i < this.nodegroup.desired; i++) this.addGroupNode();
        // Let the control plane and kubelets settle so the game starts with a healthy cluster
        this.settle(30);
        for (const e of this.events) e.first = e.last = 0;
        this.now = 3600 * 24 * 3 + 120; // the cluster is a few days old
        this.events = [];
        this.touch();
    }

    addGroupNode(ready = false): Obj {
        const ng = this.nodegroup;
        return this.addNode({ type: ng.instanceType, labels: { "eks.amazonaws.com/nodegroup": ng.name, "eks.amazonaws.com/capacityType": "ON_DEMAND" }, ready });
    }
}
