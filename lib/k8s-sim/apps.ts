/* eslint-disable @typescript-eslint/no-explicit-any */
// How a running container answers HTTP: used by probes (kubelet) and by curl.

import type { Cluster } from "./cluster";
import type { Obj } from "./model";
import { checkImage, type AppProfile } from "./registry";

export function appProfile(pod: Obj): AppProfile {
    const img = checkImage(pod.spec.containers[0].image);
    return img.ok ? img.app : {};
}

/** Seconds the current container has been running (restarts reset it). */
export const upFor = (c: Cluster, pod: Obj) => (pod.status?._startedAt === undefined ? 0 : c.now - pod.status._startedAt);

export type HttpAnswer =
    | { kind: "ok"; status: 200 }
    | { kind: "status"; status: number; reason: string }
    | { kind: "refused" }
    | { kind: "timeout" };

/** What the app inside this pod answers for a request to `path` on `port`. */
export function appAnswer(c: Cluster, pod: Obj, path: string, port = 80): HttpAnswer {
    const app = appProfile(pod);
    if (pod.status?._stage !== "running") return { kind: "refused" };
    if ((app.port ?? 80) !== port) return { kind: "refused" };
    const t = upFor(c, pod);
    if (app.freezeAfter !== undefined && t >= app.freezeAfter) return { kind: "timeout" };
    const paths = app.paths ?? ["/"];
    const known = paths.includes(path) || (path.startsWith("/") && paths.includes("/") && !["/ready", "/healthz", "/livez", "/readyz"].includes(path));
    if (!known) return { kind: "status", status: 404, reason: "Not Found" };
    if (app.warmup !== undefined && t < app.warmup && path !== "/healthz") return { kind: "status", status: 503, reason: "Service Unavailable" };
    return { kind: "ok", status: 200 };
}

type Probe = { httpGet?: { path?: string; port?: number | string }; initialDelaySeconds?: number; periodSeconds?: number; failureThreshold?: number; timeoutSeconds?: number };

/** Run one HTTP probe. Returns null when it passes, or the failure message kubelet would log. */
export function runProbe(c: Cluster, pod: Obj, probe: Probe): string | null {
    const g = probe.httpGet;
    if (!g) return null; // exec and tcpSocket probes always pass here
    const path = g.path ?? "/";
    const ports = pod.spec.containers[0].ports ?? [];
    const port = typeof g.port === "string" ? ports.find((p: any) => p.name === g.port)?.containerPort ?? NaN : g.port ?? 80;
    const ip = pod.status?.podIP ?? "0.0.0.0";
    const a = appAnswer(c, pod, path, port);
    if (a.kind === "ok") return null;
    if (a.kind === "refused") return `Get "http://${ip}:${port}${path}": dial tcp ${ip}:${port}: connect: connection refused`;
    if (a.kind === "timeout") return `Get "http://${ip}:${port}${path}": context deadline exceeded (Client.Timeout exceeded while awaiting headers)`;
    return `HTTP probe failed with statuscode: ${a.status}`;
}

/** Should this probe run on this tick? Probes run every periodSeconds after initialDelaySeconds. */
export function probeDue(c: Cluster, pod: Obj, probe: Probe, key: string): boolean {
    if (upFor(c, pod) < (probe.initialDelaySeconds ?? 0)) return false;
    const last = pod.status?.[key];
    return last === undefined || c.now - last >= (probe.periodSeconds ?? 10);
}
