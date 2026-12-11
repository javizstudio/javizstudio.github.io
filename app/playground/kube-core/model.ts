// Shared types and helpers for the Kube Core engine (no React).

import { KubeError, NAME_RE, clone, deepEqual, fmtAge, fmtCpu, fmtMem, hashString, matchSelector, mulberry32, parseCpu, parseLabelQuery, parseMem, publicView, type Obj } from "@/lib/k8s-sim/model";

export { KubeError, NAME_RE, clone, deepEqual, fmtAge, fmtCpu, fmtMem, hashString, matchSelector, mulberry32, parseCpu, parseLabelQuery, parseMem, publicView };
export type { Obj };

/** An error in how the user typed a command: shown as `error: ...` */
export class ClientError extends Error {}

/** Simulated seconds that pass in one tick() */
export const TICK_SECONDS = 5;

export type KindInfo = { kind: string; plural: string; short: string[]; apiVersion: string; namespaced: boolean };

const K = (kind: string, plural: string, apiVersion: string, namespaced: boolean, short: string[] = []): KindInfo => ({ kind, plural, short, apiVersion, namespaced });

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
    K("PersistentVolumeClaim", "persistentvolumeclaims", "v1", true, ["pvc"]),
    K("PersistentVolume", "persistentvolumes", "v1", false, ["pv"]),
    K("Deployment", "deployments", "apps/v1", true, ["deploy"]),
    K("ReplicaSet", "replicasets", "apps/v1", true, ["rs"]),
    K("StatefulSet", "statefulsets", "apps/v1", true, ["sts"]),
    K("DaemonSet", "daemonsets", "apps/v1", true, ["ds"]),
    K("Job", "jobs", "batch/v1", true),
    K("CronJob", "cronjobs", "batch/v1", true, ["cj"]),
    K("HorizontalPodAutoscaler", "horizontalpodautoscalers", "autoscaling/v2", true, ["hpa"]),
    K("Ingress", "ingresses", "networking.k8s.io/v1", true, ["ing"]),
    K("Role", "roles", "rbac.authorization.k8s.io/v1", true),
    K("RoleBinding", "rolebindings", "rbac.authorization.k8s.io/v1", true),
    K("ClusterRole", "clusterroles", "rbac.authorization.k8s.io/v1", false),
    K("ClusterRoleBinding", "clusterrolebindings", "rbac.authorization.k8s.io/v1", false),
];

export function kindOf(word: string): KindInfo | undefined {
    const w = word.toLowerCase();
    return KINDS.find((k) => k.plural === w || k.kind.toLowerCase() === w || k.short.includes(w) || k.plural === w + "s" || k.plural === w + "es");
}

export const infoFor = (kind: string) => KINDS.find((k) => k.kind === kind)!;

export type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
export const out = (text: string): Line => ({ kind: "out", text });
export const err = (text: string): Line => ({ kind: "err", text });
export const info = (text: string): Line => ({ kind: "info", text });

/** Show a table the way kubectl does: columns padded to the widest cell plus three spaces. */
export function table(rows: string[][]): Line[] {
    const widths = rows[0].map((_, c) => Math.max(...rows.map((r) => (r[c] ?? "").length)));
    return rows.map((r) => out(r.map((cell, c) => (c === r.length - 1 ? cell : cell.padEnd(widths[c] + 3))).join("")));
}

export const b64 = (s: string): string => {
    const bytes = new TextEncoder().encode(s);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
};
export const unb64 = (s: string): string => {
    try {
        const bin = atob(s);
        return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
    } catch {
        return "";
    }
};

/** Wall clock of simulated second 0: Monday 6 January 2025, 09:00:00 UTC */
export const BASE_TIME = Date.UTC(2025, 0, 6, 9, 0, 0);

/** A percent or a number as Kubernetes reads it for maxSurge/maxUnavailable. */
export function intOrPercent(v: unknown, total: number, roundUp: boolean): number {
    if (typeof v === "string" && v.endsWith("%")) {
        const x = (total * Number(v.slice(0, -1))) / 100;
        return roundUp ? Math.ceil(x) : Math.floor(x);
    }
    return Number(v);
}

export const labelsOf = (o: Obj): Record<string, string> => o.metadata.labels ?? {};

/** The app a pod or controller belongs to, for colours and names */
export const appOf = (o: Obj): string => {
    const l = labelsOf(o);
    return l.app ?? l["app.kubernetes.io/name"] ?? l["k8s-app"] ?? o.metadata.name.split("-")[0];
};

/** Tiny cron reader: five fields with *, lists, ranges and steps. Returns true when `date` is a matching minute. */
export function cronMatches(expr: string, date: Date): boolean {
    const f = expr.trim().split(/\s+/);
    if (f.length !== 5) throw new KubeError(`Invalid value: "${expr}": Expected exactly 5 fields`, "Invalid");
    const vals = [date.getUTCMinutes(), date.getUTCHours(), date.getUTCDate(), date.getUTCMonth() + 1, date.getUTCDay()];
    const ranges: [number, number][] = [
        [0, 59],
        [0, 23],
        [1, 31],
        [1, 12],
        [0, 6],
    ];
    const field = (spec: string, v: number, [lo, hi]: [number, number]): boolean =>
        spec.split(",").some((part) => {
            const [rangeText, stepText] = part.split("/");
            const step = stepText === undefined ? 1 : Number(stepText);
            if (!Number.isInteger(step) || step < 1) throw new KubeError(`Invalid value: "${expr}": bad step "${part}"`, "Invalid");
            let a = lo;
            let b = hi;
            if (rangeText !== "*") {
                const [x, y] = rangeText.split("-");
                a = Number(x);
                b = y === undefined ? (stepText === undefined ? a : hi) : Number(y);
                if (Number.isNaN(a) || Number.isNaN(b)) throw new KubeError(`Invalid value: "${expr}": bad field "${part}"`, "Invalid");
            }
            return v >= a && v <= b && (v - a) % step === 0;
        });
    return f.every((spec, i) => field(spec, vals[i] === 0 && i === 4 ? 0 : vals[i], ranges[i]) || (i === 4 && vals[4] === 0 && field(spec, 7, [0, 7])));
}

export function validateCron(expr: string): void {
    cronMatches(expr, new Date(BASE_TIME));
}
