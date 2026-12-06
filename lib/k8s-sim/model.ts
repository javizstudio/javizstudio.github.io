/* eslint-disable @typescript-eslint/no-explicit-any */
// Core types and helpers shared by the whole engine.

export type Meta = {
    name: string;
    namespace?: string;
    uid: string;
    labels?: Record<string, string>;
    annotations?: Record<string, string>;
    /** Simulated seconds since the cluster was created */
    creationTimestamp: number;
    deletionTimestamp?: number;
    ownerReferences?: { apiVersion?: string; kind: string; name: string; uid: string; controller?: boolean }[];
    generation?: number;
    [k: string]: any;
};

/** A Kubernetes object. spec/status/data are free-form like the real API. */
export type Obj = {
    apiVersion: string;
    kind: string;
    metadata: Meta;
    spec?: any;
    status?: any;
    data?: any;
    [k: string]: any;
};

export type KindInfo = {
    kind: string;
    plural: string;
    short: string[];
    apiVersion: string;
    group: string;
    namespaced: boolean;
};

const K = (kind: string, plural: string, apiVersion: string, namespaced: boolean, short: string[] = []): KindInfo => ({
    kind,
    plural,
    short,
    apiVersion,
    group: apiVersion.includes("/") ? apiVersion.split("/")[0] : "",
    namespaced,
});

export const KINDS: KindInfo[] = [
    K("Namespace", "namespaces", "v1", false, ["ns"]),
    K("Node", "nodes", "v1", false, ["no"]),
    K("Pod", "pods", "v1", true, ["po"]),
    K("Service", "services", "v1", true, ["svc"]),
    K("ConfigMap", "configmaps", "v1", true, ["cm"]),
    K("Secret", "secrets", "v1", true),
    K("ServiceAccount", "serviceaccounts", "v1", true, ["sa"]),
    K("Endpoints", "endpoints", "v1", true, ["ep"]),
    K("Event", "events", "v1", true, ["ev"]),
    K("Deployment", "deployments", "apps/v1", true, ["deploy"]),
    K("ReplicaSet", "replicasets", "apps/v1", true, ["rs"]),
    K("DaemonSet", "daemonsets", "apps/v1", true, ["ds"]),
    K("HorizontalPodAutoscaler", "horizontalpodautoscalers", "autoscaling/v2", true, ["hpa"]),
    K("Ingress", "ingresses", "networking.k8s.io/v1", true, ["ing"]),
    K("NetworkPolicy", "networkpolicies", "networking.k8s.io/v1", true, ["netpol"]),
    K("PodDisruptionBudget", "poddisruptionbudgets", "policy/v1", true, ["pdb"]),
    K("PersistentVolumeClaim", "persistentvolumeclaims", "v1", true, ["pvc"]),
    K("PersistentVolume", "persistentvolumes", "v1", false, ["pv"]),
    K("StorageClass", "storageclasses", "storage.k8s.io/v1", false, ["sc"]),
    K("StatefulSet", "statefulsets", "apps/v1", true, ["sts"]),
    K("Job", "jobs", "batch/v1", true),
    K("CronJob", "cronjobs", "batch/v1", true, ["cj"]),
    K("ResourceQuota", "resourcequotas", "v1", true, ["quota"]),
    K("LimitRange", "limitranges", "v1", true, ["limits"]),
    K("Role", "roles", "rbac.authorization.k8s.io/v1", true),
    K("RoleBinding", "rolebindings", "rbac.authorization.k8s.io/v1", true),
    K("ClusterRole", "clusterroles", "rbac.authorization.k8s.io/v1", false),
    K("ClusterRoleBinding", "clusterrolebindings", "rbac.authorization.k8s.io/v1", false),
    K("NodePool", "nodepools", "karpenter.sh/v1", false),
    K("NodeClaim", "nodeclaims", "karpenter.sh/v1", false),
    K("EC2NodeClass", "ec2nodeclasses", "karpenter.k8s.aws/v1", false, ["ec2nc"]),
];

export function kindOf(word: string): KindInfo | undefined {
    const w = word.toLowerCase();
    return KINDS.find(
        (k) =>
            k.plural === w ||
            k.kind.toLowerCase() === w ||
            k.short.includes(w) ||
            // singular of plural, e.g. "ingress" or "deployment"
            k.plural === w + "s" ||
            k.plural === w + "es"
    );
}

export const infoFor = (kind: string) => KINDS.find((k) => k.kind === kind)!;

export class KubeError extends Error {
    constructor(
        message: string,
        public reason: "NotFound" | "AlreadyExists" | "Invalid" | "Forbidden" | "BadRequest" | "Conflict" | "Error" = "Error"
    ) {
        super(message);
    }
}

// ---------- quantities ----------
export function parseCpu(v: unknown): number {
    if (v === undefined || v === null || v === "") return 0;
    const s = String(v);
    if (s.endsWith("m")) return Math.round(Number(s.slice(0, -1)));
    const n = Number(s);
    if (Number.isNaN(n)) throw new KubeError(`quantities must match the regular expression: "${s}"`, "Invalid");
    return Math.round(n * 1000);
}

/** Memory in MiB */
export function parseMem(v: unknown): number {
    if (v === undefined || v === null || v === "") return 0;
    const s = String(v);
    const m = /^(\d+(?:\.\d+)?)(Ki|Mi|Gi|Ti|K|M|G|T)?$/.exec(s);
    if (!m) throw new KubeError(`quantities must match the regular expression: "${s}"`, "Invalid");
    const n = Number(m[1]);
    const mult: Record<string, number> = {
        "": 1 / (1024 * 1024),
        Ki: 1 / 1024,
        Mi: 1,
        Gi: 1024,
        Ti: 1024 * 1024,
        K: 1000 / (1024 * 1024),
        M: 1e6 / (1024 * 1024),
        G: 1e9 / (1024 * 1024),
        T: 1e12 / (1024 * 1024),
    };
    return Math.round(n * mult[m[2] ?? ""]);
}

export const fmtCpu = (m: number) => (m % 1000 === 0 && m >= 1000 ? String(m / 1000) : `${m}m`);
export const fmtMem = (mi: number) => (mi % 1024 === 0 && mi >= 1024 ? `${mi / 1024}Gi` : `${mi}Mi`);

export function fmtAge(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds));
    if (s < 120) return `${s}s`;
    if (s < 600) return `${Math.floor(s / 60)}m${s % 60 ? `${s % 60}s` : ""}`;
    if (s < 7200) return `${Math.floor(s / 60)}m`;
    if (s < 172800) return `${Math.floor(s / 3600)}h`;
    return `${Math.floor(s / 86400)}d`;
}

// ---------- labels ----------
export type Selector = { matchLabels?: Record<string, string>; matchExpressions?: { key: string; operator: string; values?: string[] }[] };

export function matchSelector(sel: Selector | Record<string, string> | undefined, labels: Record<string, string> = {}): boolean {
    if (!sel) return false;
    const s: Selector = "matchLabels" in sel || "matchExpressions" in sel ? (sel as Selector) : { matchLabels: sel as Record<string, string> };
    const ml = s.matchLabels ?? {};
    if (Object.keys(ml).length === 0 && !(s.matchExpressions?.length)) return false;
    for (const [k, v] of Object.entries(ml)) if (labels[k] !== String(v)) return false;
    for (const e of s.matchExpressions ?? []) {
        const has = e.key in labels;
        const v = labels[e.key];
        if (e.operator === "In" && !(has && e.values?.includes(v))) return false;
        if (e.operator === "NotIn" && has && e.values?.includes(v)) return false;
        if (e.operator === "Exists" && !has) return false;
        if (e.operator === "DoesNotExist" && has) return false;
    }
    return true;
}

/** Parse a kubectl -l string: "app=web,tier!=db,env in (a,b),!debug,release" */
export function parseLabelQuery(q: string): (labels: Record<string, string>) => boolean {
    const parts = q.split(/,(?![^(]*\))/).map((p) => p.trim()).filter(Boolean);
    const tests = parts.map((p): ((l: Record<string, string>) => boolean) => {
        let m: RegExpExecArray | null;
        if ((m = /^([\w./-]+)\s+in\s+\((.*)\)$/.exec(p))) {
            const vals = m[2].split(",").map((x) => x.trim());
            return (l) => vals.includes(l[m![1]]);
        }
        if ((m = /^([\w./-]+)\s+notin\s+\((.*)\)$/.exec(p))) {
            const vals = m[2].split(",").map((x) => x.trim());
            return (l) => !(m![1] in l) || !vals.includes(l[m![1]]);
        }
        if ((m = /^([\w./-]+)\s*!=\s*(.*)$/.exec(p))) return (l) => l[m![1]] !== m![2];
        if ((m = /^([\w./-]+)\s*==?\s*(.*)$/.exec(p))) return (l) => l[m![1]] === m![2];
        if (p.startsWith("!")) return (l) => !(p.slice(1) in l);
        return (l) => p in l;
    });
    return (labels) => tests.every((t) => t(labels ?? {}));
}

// ---------- misc ----------
export function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function hashString(s: string, len = 10): string {
    let h1 = 0xdeadbeef,
        h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
        const ch = s.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    const alphabet = "bcdfghjklmnpqrstvwxz2456789";
    let n = (h2 >>> 0) * 4294967296 + (h1 >>> 0);
    let out = "";
    for (let i = 0; i < len; i++) {
        out += alphabet[n % alphabet.length];
        n = Math.floor(n / alphabet.length);
    }
    return out;
}

export const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export function deepEqual(a: unknown, b: unknown): boolean {
    return JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
}
function sortKeys(v: any): any {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === "object") {
        return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
    }
    return v;
}

/** Remove engine-internal fields (those starting with "_") before showing an object to the user. */
export function publicView<T>(v: T): T {
    if (Array.isArray(v)) return v.map(publicView) as T;
    if (v && typeof v === "object") {
        return Object.fromEntries(
            Object.entries(v as Record<string, unknown>)
                .filter(([k]) => !k.startsWith("_"))
                .map(([k, x]) => [k, publicView(x)])
        ) as T;
    }
    return v;
}

export const NAME_RE = /^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/;

// ---------- simulated wall clock ----------
/** Simulated second 0 is this moment (UTC). */
export const BASE_TIME = Date.UTC(2025, 0, 6, 9, 0, 0);
export const wallClock = (now: number) => new Date(BASE_TIME + now * 1000);
