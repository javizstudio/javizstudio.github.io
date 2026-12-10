/* eslint-disable @typescript-eslint/no-explicit-any */
// The simulated cluster: object store, admission (defaults and validation), events and the tick loop.

import { runControllers, runStatus } from "./controllers";
import { runKubelet, runScheduler } from "./kubelet";
import { KubeError, NAME_RE, b64, TICK_SECONDS, clone, deepEqual, hashString, infoFor, matchSelector, mulberry32, parseCpu, parseMem, intOrPercent, validateCron, type Obj } from "./model";

export type SimEvent = { ns: string; type: "Normal" | "Warning"; reason: string; message: string; kind: string; name: string; count: number; first: number; last: number; source: string };

export const CLUSTER_SCOPED = new Set(["Namespace", "Node", "PersistentVolume", "ClusterRole", "ClusterRoleBinding"]);
export const SERVICE_DNS_IP = "10.96.0.10";

export class Cluster {
    now = 0;
    objs: Obj[] = [];
    events: SimEvent[] = [];
    /** Files the player can edit and `kubectl apply -f` */
    files: Record<string, string> = {};
    /** Counts of things the player did, for missions to check */
    counters: Record<string, number> = {};
    /** Things that happened, for missions to check (e.g. which requests worked) */
    memo: Record<string, any> = {};
    /** Pod uid → tick time of the last request that reached it (for the picture) */
    hits: Record<string, number> = {};
    currentNamespace = "default";
    version = 0;
    changed = false;
    /** Ticks since the last visible change (the screen stops ticking when this gets big) */
    quiet = 0;
    rng: () => number;
    private uidCounter = 0;
    private serviceIpCounter = 100;
    private nodePortCounter = 0;
    private lastSig = "";
    private lbCounter = 10;

    constructor(opts: { seed?: number } = {}) {
        this.rng = mulberry32(opts.seed ?? 1234);
        this.bootstrap();
    }

    // ---------- helpers ----------
    uid(): string {
        this.uidCounter++;
        return `${hashString(`uid-${this.uidCounter}`, 8)}-${hashString(String(this.uidCounter * 7), 4)}`;
    }
    rand(n: number): string {
        const chars = "bcdfghjklmnpqrstvwxz2456789";
        return Array.from({ length: n }, () => chars[Math.floor(this.rng() * chars.length)]).join("");
    }
    nextServiceIp(): string {
        const n = this.serviceIpCounter++;
        return `10.96.${n >> 8}.${n & 255}`;
    }
    nextNodePort(): number {
        const used = new Set(this.list("Service").flatMap((s) => (s.spec.ports ?? []).map((p: any) => p.nodePort)));
        let p = 30100 + this.nodePortCounter;
        while (used.has(p)) p++;
        this.nodePortCounter = p - 30100 + 1;
        return p;
    }
    nextLbIp(): string {
        return `203.0.113.${this.lbCounter++}`;
    }
    count(name: string, by = 1) {
        this.counters[name] = (this.counters[name] ?? 0) + by;
    }
    deleteFile(name: string) {
        delete this.files[name];
        this.version++;
    }
    writeFile(name: string, text: string) {
        this.files[name] = text;
        this.version++;
    }

    // ---------- the store ----------
    list(kind: string, ns?: string): Obj[] {
        return this.objs.filter((o) => o.kind === kind && (ns === undefined || o.metadata.namespace === ns));
    }
    find(kind: string, name: string, ns?: string): Obj | undefined {
        const scoped = !CLUSTER_SCOPED.has(kind);
        return this.objs.find((o) => o.kind === kind && o.metadata.name === name && (!scoped || o.metadata.namespace === (ns ?? this.currentNamespace)));
    }
    byUid(uid: string): Obj | undefined {
        return this.objs.find((o) => o.metadata.uid === uid);
    }
    pods(ns?: string): Obj[] {
        return this.list("Pod", ns);
    }
    nodes(): Obj[] {
        return this.list("Node");
    }
    /** Pods that count as running workloads: not finished, not being deleted */
    livePods(ns?: string): Obj[] {
        return this.pods(ns).filter((p) => !p.metadata.deletionTimestamp && p.status?.phase !== "Succeeded" && p.status?.phase !== "Failed");
    }

    event(o: Obj, type: "Normal" | "Warning", reason: string, message: string, source = "kubelet") {
        const ns = o.metadata.namespace ?? "default";
        const same = this.events.find((e) => e.kind === o.kind && e.name === o.metadata.name && e.ns === ns && e.reason === reason && e.message === message);
        if (same) {
            same.count++;
            same.last = this.now;
            return;
        }
        this.events.push({ ns, type, reason, message, kind: o.kind, name: o.metadata.name, count: 1, first: this.now, last: this.now, source });
        if (this.events.length > 600) this.events.splice(0, 100);
    }

    // ---------- admission ----------
    private invalid(o: Obj, msg: string): never {
        throw new KubeError(`${o.kind}${o.apiVersion.includes("/") ? "." + o.apiVersion.split("/")[0].replace(/\..*/, "") : ""} "${o.metadata.name}" is invalid: ${msg}`, "Invalid");
    }

    /** Fill in defaults and check the object like the API server would. Mutates and returns it. */
    admit(o: Obj, old?: Obj): Obj {
        const info = infoFor(o.kind);
        o.apiVersion = info.apiVersion;
        o.metadata = o.metadata ?? ({} as any);
        const m = o.metadata;
        if (!m.name) throw new KubeError(`${o.kind} "" is invalid: metadata.name: Required value: name or generateName is required`, "Invalid");
        m.name = String(m.name);
        if (!NAME_RE.test(m.name) || m.name.length > (o.kind === "Pod" || o.kind === "Service" ? 63 : 253)) {
            throw new KubeError(`${o.kind} "${m.name}" is invalid: metadata.name: Invalid value: "${m.name}": a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character`, "Invalid");
        }
        if (info.namespaced) m.namespace = m.namespace ?? this.currentNamespace;
        else delete m.namespace;
        for (const k of ["labels", "annotations"] as const) {
            if (m[k]) for (const [lk, lv] of Object.entries(m[k])) m[k][lk] = String(lv);
        }
        o.spec = o.spec ?? {};
        const spec = o.spec;
        switch (o.kind) {
            case "Pod":
                this.admitPodSpec(o, spec);
                spec.restartPolicy = spec.restartPolicy ?? "Always";
                spec.serviceAccountName = spec.serviceAccountName ?? "default";
                break;
            case "Deployment":
            case "ReplicaSet":
            case "StatefulSet":
            case "DaemonSet":
            case "Job": {
                const tpl = spec.template;
                if (!tpl || !tpl.spec) this.invalid(o, "spec.template: Required value");
                this.admitPodSpec(o, tpl.spec, "spec.template.spec", (spec.volumeClaimTemplates ?? []).map((t: any) => t.metadata?.name));
                tpl.metadata = tpl.metadata ?? {};
                if (o.kind === "Job") {
                    spec.completions = spec.completions ?? 1;
                    spec.parallelism = spec.parallelism ?? 1;
                    spec.backoffLimit = spec.backoffLimit ?? 6;
                    const rp = tpl.spec.restartPolicy;
                    if (rp !== "Never" && rp !== "OnFailure") this.invalid(o, `spec.template.spec.restartPolicy: ${rp === undefined ? "Required value" : `Unsupported value: "${rp}"`}: supported values: "OnFailure", "Never"`);
                    if (old && !deepEqual(old.spec.template, tpl)) this.invalid(o, "spec.template: Invalid value: field is immutable");
                    break;
                }
                tpl.spec.restartPolicy = tpl.spec.restartPolicy ?? "Always";
                if (tpl.spec.restartPolicy !== "Always") this.invalid(o, `spec.template.spec.restartPolicy: Unsupported value: "${tpl.spec.restartPolicy}": supported values: "Always"`);
                if (!spec.selector || (!spec.selector.matchLabels && !spec.selector.matchExpressions)) this.invalid(o, "spec.selector: Required value");
                if (!matchSelector(spec.selector, tpl.metadata.labels ?? {})) {
                    this.invalid(o, `spec.template.metadata.labels: Invalid value: ${JSON.stringify(tpl.metadata.labels ?? {})}: \`selector\` does not match template \`labels\``);
                }
                if (old && !deepEqual(old.spec.selector, spec.selector)) this.invalid(o, "spec.selector: Invalid value: field is immutable");
                if (o.kind === "Deployment" || o.kind === "ReplicaSet" || o.kind === "StatefulSet") {
                    spec.replicas = spec.replicas ?? old?.spec.replicas ?? 1;
                    if (!Number.isInteger(spec.replicas) || spec.replicas < 0) this.invalid(o, `spec.replicas: Invalid value: ${spec.replicas}: must be greater than or equal to 0`);
                }
                if (o.kind === "Deployment") {
                    spec.strategy = spec.strategy ?? {};
                    spec.strategy.type = spec.strategy.type ?? "RollingUpdate";
                    if (spec.strategy.type === "RollingUpdate") {
                        const ru = (spec.strategy.rollingUpdate = spec.strategy.rollingUpdate ?? {});
                        ru.maxSurge = ru.maxSurge ?? "25%";
                        ru.maxUnavailable = ru.maxUnavailable ?? "25%";
                        const surge = intOrPercent(ru.maxSurge, spec.replicas, true);
                        const unav = intOrPercent(ru.maxUnavailable, spec.replicas, false);
                        if (Number.isNaN(surge) || Number.isNaN(unav) || surge < 0 || unav < 0) this.invalid(o, "spec.strategy.rollingUpdate.maxSurge: Invalid value: must be a non-negative number or a percentage");
                        const zero = (v: unknown) => v === 0 || v === "0" || v === "0%";
                        if (zero(ru.maxSurge) && zero(ru.maxUnavailable) && surge === 0 && unav === 0) this.invalid(o, `spec.strategy.rollingUpdate.maxUnavailable: Invalid value: ${JSON.stringify(ru.maxUnavailable)}: may not be 0 when \`maxSurge\` is 0`);
                    } else if (spec.strategy.type !== "Recreate") this.invalid(o, `spec.strategy.type: Unsupported value: "${spec.strategy.type}": supported values: "Recreate", "RollingUpdate"`);
                    spec.revisionHistoryLimit = spec.revisionHistoryLimit ?? 10;
                    spec.progressDeadlineSeconds = spec.progressDeadlineSeconds ?? 600;
                }
                if (o.kind === "StatefulSet") {
                    spec.serviceName = spec.serviceName ?? "";
                    if (!spec.serviceName) this.invalid(o, "spec.serviceName: Required value");
                    spec.podManagementPolicy = spec.podManagementPolicy ?? "OrderedReady";
                }
                break;
            }
            case "CronJob": {
                if (!spec.schedule) this.invalid(o, "spec.schedule: Required value");
                try {
                    validateCron(String(spec.schedule));
                } catch (e) {
                    this.invalid(o, `spec.schedule: ${(e as Error).message.replace(/^Invalid value: /, "Invalid value: ")}`);
                }
                const jt = spec.jobTemplate?.spec;
                if (!jt?.template?.spec) this.invalid(o, "spec.jobTemplate.spec.template: Required value");
                this.admitPodSpec(o, jt.template.spec, "spec.jobTemplate.spec.template.spec");
                const rp = jt.template.spec.restartPolicy;
                if (rp !== "Never" && rp !== "OnFailure") this.invalid(o, `spec.jobTemplate.spec.template.spec.restartPolicy: ${rp === undefined ? "Required value" : `Unsupported value: "${rp}"`}: supported values: "OnFailure", "Never"`);
                spec.concurrencyPolicy = spec.concurrencyPolicy ?? "Allow";
                spec.suspend = spec.suspend ?? false;
                spec.successfulJobsHistoryLimit = spec.successfulJobsHistoryLimit ?? 3;
                spec.failedJobsHistoryLimit = spec.failedJobsHistoryLimit ?? 1;
                break;
            }
            case "Service":
                this.admitService(o, spec, old);
                break;
            case "Ingress":
                if (!Array.isArray(spec.rules) && !spec.defaultBackend) this.invalid(o, "spec: Invalid value: either `defaultBackend` or `rules` must be specified");
                for (const [ri, r] of (spec.rules ?? []).entries()) {
                    for (const [pi, p] of (r.http?.paths ?? []).entries()) {
                        const at = `spec.rules[${ri}].http.paths[${pi}]`;
                        if (!p.path || !String(p.path).startsWith("/")) this.invalid(o, `${at}.path: Invalid value: "${p.path ?? ""}": must be an absolute path`);
                        if (!p.pathType) this.invalid(o, `${at}.pathType: Required value: pathType must be specified`);
                        if (!["Prefix", "Exact", "ImplementationSpecific"].includes(p.pathType)) this.invalid(o, `${at}.pathType: Unsupported value: "${p.pathType}"`);
                        if (!p.backend?.service?.name) this.invalid(o, `${at}.backend.service.name: Required value`);
                        if (!p.backend.service.port?.number && !p.backend.service.port?.name) this.invalid(o, `${at}.backend.service.port: Required value`);
                    }
                }
                break;
            case "HorizontalPodAutoscaler": {
                const t = spec.scaleTargetRef;
                if (!t?.kind || !t?.name) this.invalid(o, "spec.scaleTargetRef: Required value");
                spec.minReplicas = spec.minReplicas ?? 1;
                if (!spec.maxReplicas) this.invalid(o, "spec.maxReplicas: Required value: must be greater than 0");
                if (spec.maxReplicas < spec.minReplicas) this.invalid(o, `spec.maxReplicas: Invalid value: ${spec.maxReplicas}: must be greater than or equal to \`minReplicas\``);
                break;
            }
            case "PersistentVolumeClaim":
                if (!spec.resources?.requests?.storage) this.invalid(o, "spec.resources[storage]: Required value");
                spec.accessModes = spec.accessModes ?? ["ReadWriteOnce"];
                if (spec.storageClassName === undefined) spec.storageClassName = "standard";
                break;
            case "Role":
            case "ClusterRole":
                (o as any).rules = (o as any).rules ?? [];
                break;
            case "RoleBinding":
            case "ClusterRoleBinding": {
                const b = o as any;
                if (!b.roleRef?.name || !b.roleRef?.kind) this.invalid(o, "roleRef: Required value");
                if (old && !deepEqual(old.roleRef, b.roleRef)) this.invalid(o, "roleRef: Invalid value: cannot change roleRef");
                b.subjects = b.subjects ?? [];
                break;
            }
            case "ConfigMap":
            case "Secret": {
                const mm = o as any;
                mm.data = mm.data ?? {};
                if (o.kind === "Secret") {
                    mm.type = mm.type ?? "Opaque";
                    if (mm.stringData) {
                        for (const [k, v] of Object.entries(mm.stringData)) mm.data[k] = b64(String(v));
                        delete mm.stringData;
                    }
                } else {
                    for (const [k, v] of Object.entries(mm.data)) mm.data[k] = String(v);
                }
                break;
            }
            default:
                break;
        }
        return o;
    }

    private admitPodSpec(o: Obj, ps: any, path = "spec", extraVolumes: string[] = []) {
        if (!Array.isArray(ps.containers) || ps.containers.length === 0) this.invalid(o, `${path}.containers: Required value`);
        const names = new Set<string>();
        for (const [i, c] of ps.containers.entries()) {
            if (!c.name) this.invalid(o, `${path}.containers[${i}].name: Required value`);
            if (names.has(c.name)) this.invalid(o, `${path}.containers[${i}].name: Duplicate value: "${c.name}"`);
            names.add(c.name);
            if (!c.image) this.invalid(o, `${path}.containers[${i}].image: Required value`);
            c.imagePullPolicy = c.imagePullPolicy ?? (/:latest$|^[^:]*$/.test(c.image.split("/").pop() ?? "") ? "Always" : "IfNotPresent");
            const r = c.resources;
            for (const res of ["cpu", "memory"] as const) {
                const req = r?.requests?.[res];
                const lim = r?.limits?.[res];
                const parse = res === "cpu" ? parseCpu : parseMem;
                if (req !== undefined && lim !== undefined && parse(req) > parse(lim)) {
                    this.invalid(o, `${path}.containers[${i}].resources.requests: Invalid value: "${req}": must be less than or equal to ${res} limit of ${lim}`);
                }
            }
            for (const probeName of ["livenessProbe", "readinessProbe", "startupProbe"]) {
                const p = c[probeName];
                if (!p) continue;
                const kinds = ["httpGet", "tcpSocket", "exec"].filter((k) => p[k]);
                if (kinds.length !== 1) this.invalid(o, `${path}.containers[${i}].${probeName}: Required value: must specify a handler type`);
                const port = p.httpGet?.port ?? p.tcpSocket?.port;
                if (kinds[0] !== "exec" && (port === undefined || port === null)) this.invalid(o, `${path}.containers[${i}].${probeName}.${kinds[0]}.port: Required value`);
                p.periodSeconds = p.periodSeconds ?? 10;
                p.failureThreshold = p.failureThreshold ?? 3;
                p.successThreshold = p.successThreshold ?? 1;
                p.initialDelaySeconds = p.initialDelaySeconds ?? 0;
                p.timeoutSeconds = p.timeoutSeconds ?? 1;
                if (probeName === "livenessProbe" && p.successThreshold !== 1) this.invalid(o, `${path}.containers[${i}].livenessProbe.successThreshold: Invalid value: ${p.successThreshold}: must be 1`);
            }
        }
        const vols = new Set([...(ps.volumes ?? []).map((v: any) => v.name), ...extraVolumes]);
        for (const [i, c] of ps.containers.entries()) {
            for (const vm of c.volumeMounts ?? []) {
                if (!vols.has(vm.name)) this.invalid(o, `${path}.containers[${i}].volumeMounts[0].name: Not found: "${vm.name}"`);
            }
        }
    }

    private admitService(o: Obj, spec: any, old?: Obj) {
        spec.type = spec.type ?? "ClusterIP";
        if (!["ClusterIP", "NodePort", "LoadBalancer", "ExternalName"].includes(spec.type)) this.invalid(o, `spec.type: Unsupported value: "${spec.type}": supported values: "ClusterIP", "ExternalName", "LoadBalancer", "NodePort"`);
        if (!Array.isArray(spec.ports) || spec.ports.length === 0) this.invalid(o, "spec.ports: Required value");
        const seen = new Set<number>();
        for (const [i, p] of spec.ports.entries()) {
            if (!Number.isInteger(p.port) || p.port < 1 || p.port > 65535) this.invalid(o, `spec.ports[${i}].port: Invalid value: ${p.port}: must be between 1 and 65535, inclusive`);
            if (spec.ports.length > 1 && !p.name) this.invalid(o, `spec.ports[${i}].name: Required value`);
            p.protocol = p.protocol ?? "TCP";
            p.targetPort = p.targetPort ?? p.port;
            if (seen.has(p.port)) this.invalid(o, `spec.ports[${i}]: Duplicate value: ${p.port}`);
            seen.add(p.port);
            const oldPort = old?.spec.ports?.find((x: any) => x.port === p.port && x.protocol === p.protocol);
            if (spec.type === "ClusterIP") delete p.nodePort;
            else if (p.nodePort === undefined) p.nodePort = oldPort?.nodePort ?? this.nextNodePort();
            else if (p.nodePort < 30000 || p.nodePort > 32767) this.invalid(o, `spec.ports[${i}].nodePort: Invalid value: ${p.nodePort}: provided port is not in the valid range. The range of valid ports is 30000-32767`);
            else if (this.list("Service").some((s) => s !== old && s.spec.ports?.some((x: any) => x.nodePort === p.nodePort))) this.invalid(o, `spec.ports[${i}].nodePort: Invalid value: ${p.nodePort}: provided port is already allocated`);
        }
        if (spec.clusterIP === "None") return;
        spec.clusterIP = old?.spec.clusterIP ?? this.nextServiceIp();
    }

    // ---------- creating, replacing and deleting ----------
    private checkNamespace(o: Obj) {
        const ns = o.metadata.namespace;
        if (!ns) return;
        const n = this.find("Namespace", ns);
        if (!n) throw new KubeError(`namespaces "${ns}" not found`, "NotFound");
        if (n.status?.phase === "Terminating") throw new KubeError(`unable to create new content in namespace ${ns} because it is being terminated`, "Forbidden");
    }

    create(raw: Obj): Obj {
        const o = this.admit(clone(raw));
        if (this.find(o.kind, o.metadata.name, o.metadata.namespace)) {
            throw new KubeError(`${infoFor(o.kind).plural}${o.apiVersion.includes("/") ? "." + o.apiVersion.split("/")[0] : ""} "${o.metadata.name}" already exists`, "AlreadyExists");
        }
        this.checkNamespace(o);
        o.metadata.uid = this.uid();
        o.metadata.creationTimestamp = this.now;
        o.metadata.generation = 1;
        o.status = o.status ?? {};
        if (o.kind === "Pod") o.status = { phase: "Pending" };
        this.objs.push(o);
        this.version++;
        return o;
    }

    /** Replace the user-editable parts of an existing object (what apply and patch do). */
    replace(existing: Obj, raw: Obj): "configured" | "unchanged" {
        const next = this.admit(clone(raw), existing);
        if (existing.kind === "Pod") this.checkPodUpdate(existing, next);
        const keep = existing.metadata;
        next.metadata.labels = { ...(keep.labels ?? {}), ...(next.metadata.labels ?? {}) };
        next.metadata.annotations = { ...(keep.annotations ?? {}), ...(next.metadata.annotations ?? {}) };
        const before = JSON.stringify([existing.spec, existing.data, (existing as any).rules, (existing as any).subjects, existing.metadata.labels ?? {}, existing.metadata.annotations ?? {}]);
        const after = JSON.stringify([next.spec, next.data, (next as any).rules, (next as any).subjects, next.metadata.labels, next.metadata.annotations]);
        if (before === after) return "unchanged";
        existing.spec = next.spec;
        if (next.data !== undefined) existing.data = next.data;
        if ((next as any).rules) (existing as any).rules = (next as any).rules;
        if ((next as any).subjects) (existing as any).subjects = (next as any).subjects;
        existing.metadata.labels = next.metadata.labels;
        existing.metadata.annotations = next.metadata.annotations;
        if (JSON.stringify(existing.spec) !== JSON.stringify(JSON.parse(before)[0])) existing.metadata.generation = (existing.metadata.generation ?? 1) + 1;
        this.version++;
        return "configured";
    }

    private checkPodUpdate(old: Obj, next: Obj) {
        const strip = (p: Obj) => {
            const s = clone(p.spec);
            for (const c of s.containers) delete c.image;
            delete s.nodeName;
            return s;
        };
        const oldSpec = strip(old);
        const newSpec = strip(next);
        delete oldSpec.serviceAccountName;
        delete newSpec.serviceAccountName;
        if (!deepEqual(oldSpec, newSpec)) {
            throw new KubeError(`Pod "${old.metadata.name}" is invalid: spec: Forbidden: pod updates may not change fields other than \`spec.containers[*].image\`, \`spec.initContainers[*].image\`, \`spec.activeDeadlineSeconds\`, \`spec.tolerations\` (only additions to existing tolerations) or \`spec.terminationGracePeriodSeconds\` (allow it to be set to 1 if it was previously negative)`, "Invalid");
        }
    }

    /** Delete an object. Pods get a short Terminating phase, other kinds go at once (their children follow). */
    remove(o: Obj, opts: { force?: boolean } = {}) {
        this.count("deleted:" + o.kind);
        if (o.kind === "Pod") {
            if (o.metadata.deletionTimestamp && !opts.force) return;
            if (!o.spec.nodeName || opts.force) {
                this.objs = this.objs.filter((x) => x !== o);
            } else {
                o.metadata.deletionTimestamp = this.now;
                o._deleteAt = this.now + TICK_SECONDS;
            }
            this.version++;
            return;
        }
        if (o.kind === "Namespace") {
            o.status = { phase: "Terminating" };
            o.metadata.deletionTimestamp = this.now;
            this.version++;
            return;
        }
        if (o.kind === "PersistentVolumeClaim" && this.livePods(o.metadata.namespace).some((p) => (p.spec.volumes ?? []).some((v: any) => v.persistentVolumeClaim?.claimName === o.metadata.name))) {
            o.metadata.deletionTimestamp = this.now;
            this.version++;
            return;
        }
        this.objs = this.objs.filter((x) => x !== o);
        this.version++;
    }

    // ---------- the clock ----------
    tick() {
        this.now += TICK_SECONDS;
        runControllers(this);
        runScheduler(this);
        runKubelet(this);
        runStatus(this);
        this.version++;
        const sig = this.signature();
        this.changed = sig !== this.lastSig;
        this.lastSig = sig;
        this.quiet = this.changed ? 0 : this.quiet + 1;
    }

    /** What would show up in `kubectl get`: used to notice that nothing moves any more. */
    private signature(): string {
        return this.objs
            .map((o) => {
                const s = o.status ?? {};
                const rt = o._rt ? Object.values(o._rt.c as Record<string, any>).map((c: any) => `${c.phase}${c.reason ?? ""}${c.ready}${c.restarts}`).join("") : "";
                return `${o.kind}/${o.metadata.namespace ?? ""}/${o.metadata.name}/${o.metadata.deletionTimestamp ?? ""}/${s.phase ?? ""}/${s.readyReplicas ?? ""}/${s.replicas ?? ""}/${s.succeeded ?? ""}/${o.spec?.replicas ?? ""}/${o.spec?.nodeName ?? ""}/${o.spec?.unschedulable ?? ""}/${rt}/${s.loadBalancer?.ingress?.[0]?.ip ?? ""}`;
            })
            .join("|");
    }

    /** Run ticks until nothing changes for a while (used when a mission starts). */
    settle(maxTicks = 60) {
        let idle = 0;
        for (let i = 0; i < maxTicks && idle < 3; i++) {
            this.tick();
            idle = this.changed ? 0 : idle + 1;
        }
    }

    // ---------- the starting cluster ----------
    private bootstrap() {
        const node = (name: string, zone: string, role: "cp" | "worker", index: number) => {
            const labels: Record<string, string> = { "kubernetes.io/hostname": name, "kubernetes.io/os": "linux", "topology.kubernetes.io/zone": zone };
            if (role === "cp") labels["node-role.kubernetes.io/control-plane"] = "";
            this.objs.push({
                apiVersion: "v1",
                kind: "Node",
                metadata: { name, uid: this.uid(), creationTimestamp: -86400 * 3, labels },
                spec: role === "cp" ? { taints: [{ key: "node-role.kubernetes.io/control-plane", effect: "NoSchedule" }] } : {},
                status: { capacity: { cpu: "2", memory: "4Gi", pods: "110" }, allocatable: { cpu: "2", memory: "4Gi", pods: "110" }, addresses: [{ type: "InternalIP", address: `192.168.49.${index + 2}` }], nodeInfo: { kubeletVersion: "v1.31.0" } },
                _index: index,
            } as any);
        };
        node("control-plane", "zone-a", "cp", 0);
        node("worker-1", "zone-a", "worker", 1);
        node("worker-2", "zone-b", "worker", 2);
        node("worker-3", "zone-b", "worker", 3);
        for (const ns of ["default", "kube-system", "kube-public"]) {
            this.objs.push({ apiVersion: "v1", kind: "Namespace", metadata: { name: ns, uid: this.uid(), creationTimestamp: -86400 * 3, labels: { "kubernetes.io/metadata.name": ns } }, status: { phase: "Active" } });
        }
        this.objs.push({ apiVersion: "v1", kind: "ServiceAccount", metadata: { name: "default", namespace: "default", uid: this.uid(), creationTimestamp: -86400 * 3 } });
        this.objs.push({ apiVersion: "storage.k8s.io/v1", kind: "StorageClass", metadata: { name: "standard", uid: this.uid(), creationTimestamp: -86400 * 3, annotations: { "storageclass.kubernetes.io/is-default-class": "true" } }, provisioner: "sim/hostpath" } as any);
        for (const [name, rules] of [
            ["cluster-admin", [{ apiGroups: ["*"], resources: ["*"], verbs: ["*"] }]],
            ["admin", [{ apiGroups: ["*"], resources: ["*"], verbs: ["*"] }]],
            ["edit", [{ apiGroups: ["", "apps", "batch", "networking.k8s.io", "autoscaling"], resources: ["pods", "pods/log", "services", "configmaps", "secrets", "deployments", "replicasets", "statefulsets", "daemonsets", "jobs", "cronjobs", "ingresses", "persistentvolumeclaims", "horizontalpodautoscalers"], verbs: ["get", "list", "watch", "create", "update", "patch", "delete"] }]],
            ["view", [{ apiGroups: ["", "apps", "batch", "networking.k8s.io", "autoscaling"], resources: ["pods", "pods/log", "services", "configmaps", "deployments", "replicasets", "statefulsets", "daemonsets", "jobs", "cronjobs", "ingresses", "persistentvolumeclaims", "horizontalpodautoscalers", "endpoints"], verbs: ["get", "list", "watch"] }]],
        ] as [string, any[]][]) {
            this.objs.push({ apiVersion: "rbac.authorization.k8s.io/v1", kind: "ClusterRole", metadata: { name, uid: this.uid(), creationTimestamp: -86400 * 3 }, rules } as any);
        }
        this.currentNamespace = "kube-system";
        this.create({
            apiVersion: "apps/v1",
            kind: "Deployment",
            metadata: { name: "coredns", namespace: "kube-system", labels: { "k8s-app": "kube-dns" } },
            spec: {
                replicas: 2,
                selector: { matchLabels: { "k8s-app": "kube-dns" } },
                template: { metadata: { labels: { "k8s-app": "kube-dns" } }, spec: { containers: [{ name: "coredns", image: "registry.k8s.io/coredns/coredns:v1.11.1", ports: [{ containerPort: 53, protocol: "UDP" }] }] } },
            },
        } as unknown as Obj);
        this.create({
            apiVersion: "v1",
            kind: "Service",
            metadata: { name: "kube-dns", namespace: "kube-system", labels: { "k8s-app": "kube-dns" } },
            spec: { selector: { "k8s-app": "kube-dns" }, ports: [{ name: "dns", port: 53, protocol: "UDP", targetPort: 53 }] },
        } as unknown as Obj).spec.clusterIP = SERVICE_DNS_IP;
        this.create({
            apiVersion: "apps/v1",
            kind: "DaemonSet",
            metadata: { name: "kube-proxy", namespace: "kube-system", labels: { "k8s-app": "kube-proxy" } },
            spec: {
                selector: { matchLabels: { "k8s-app": "kube-proxy" } },
                template: { metadata: { labels: { "k8s-app": "kube-proxy" } }, spec: { tolerations: [{ operator: "Exists" }], containers: [{ name: "kube-proxy", image: "registry.k8s.io/kube-proxy:v1.31.0" }] } },
            },
        } as unknown as Obj);
        this.currentNamespace = "default";
        this.settle();
        this.events = [];
        this.counters = {};
        this.memo = {};
    }
}
