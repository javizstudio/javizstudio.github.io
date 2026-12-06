/* eslint-disable @typescript-eslint/no-explicit-any */
// A pretend `curl`: follows a request from the internet (or from inside a pod) to a pod and
// reports what a visitor would see. This is how players check that their Services and Ingress work.

import type { Cluster } from "./cluster";
import { endpointsFor, ingressClassOf } from "./controllers";
import type { Obj } from "./model";
import { imageRepo } from "./registry";
import { appAnswer } from "./apps";
import { networkAllows } from "./network";

type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
export type HttpResult = { status: number; pod?: string; via?: string; timeout?: boolean; blocked?: boolean };

const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });

function bodyFor(pod: Obj): string[] {
    const repo = imageRepo(pod.spec.containers[0].image);
    if (repo === "captain/slow-api") return [`{"service":"api","status":"ok","pod":"${pod.metadata.name}"}`];
    if (repo === "captain/stuck-app") return [`🛒 cart OK, served by ${pod.metadata.name}`];
    if (repo === "captain/report") return [`📊 report ready, built by ${pod.metadata.name}`];
    if (repo === "captain/shop") return [`🛍  Captain Shop (${pod.spec.containers[0].image.split(":")[1] ?? "latest"}), served by ${pod.metadata.name}`];
    if (repo === "nginx") return ["<h1>Welcome to nginx!</h1>", `served by ${pod.metadata.name}`];
    return [`OK from ${pod.metadata.name}`];
}

function pickPod(c: Cluster, key: string, pods: Obj[]): Obj {
    const n = c.rr[key] ?? 0;
    c.rr[key] = n + 1;
    return pods[n % pods.length];
}

function toService(c: Cluster, svc: Obj, port: number, inCluster: boolean, path = "/", from?: Obj): { lines: Line[]; http: HttpResult } {
    const sp = svc.spec.ports.find((p: any) => p.port === port);
    if (!sp) {
        return { lines: [err(`curl: (7) Failed to connect to ${svc.metadata.name} port ${port} after 3 ms: Couldn't connect to server`)], http: { status: 0 } };
    }
    const { ready } = endpointsFor(c, svc);
    if (ready.length === 0) {
        return inCluster
            ? { lines: [err(`curl: (7) Failed to connect to ${svc.metadata.name} port ${port} after 2 ms: Connection refused`), out("(the Service has no ready pods behind it: check its selector and kubectl get endpoints)")], http: { status: 0 } }
            : { lines: [out("<html><body><h1>503 Service Temporarily Unavailable</h1></body></html>"), out("(the Service has no ready pods behind it: check kubectl get endpoints)")], http: { status: 503, via: svc.metadata.name } };
    }
    const pod = pickPod(c, `${svc.metadata.namespace}/${svc.metadata.name}`, ready);
    const targetPort = typeof sp.targetPort === "number" ? sp.targetPort : 80;
    const net = networkAllows(c, inCluster ? from : undefined, pod, targetPort);
    if (!net.ok) {
        // The VPC CNI drops the packets: the caller just waits
        return inCluster
            ? { lines: [err(`curl: (28) Failed to connect to ${svc.metadata.name} port ${port} after 10002 ms: Timeout was reached`)], http: { status: 0, timeout: true, blocked: true, pod: pod.metadata.name, via: svc.metadata.name } }
            : { lines: [out("<html><body><h1>504 Gateway Time-out</h1></body></html>"), out("(the load balancer couldn't reach any pod)")], http: { status: 504, timeout: true, blocked: true, pod: pod.metadata.name, via: svc.metadata.name } };
    }
    return answerFrom(c, pod, path, inCluster, svc.metadata.name);
}

/** The app in the pod answers (or doesn't): warming up, frozen, wrong path… */
function answerFrom(c: Cluster, pod: Obj, path: string, inCluster: boolean, via?: string): { lines: Line[]; http: HttpResult } {
    const a = appAnswer(c, pod, path);
    const base = { pod: pod.metadata.name, via };
    if (a.kind === "ok") return { lines: bodyFor(pod).map(out), http: { status: 200, ...base } };
    if (a.kind === "timeout") {
        return inCluster
            ? { lines: [err("curl: (28) Operation timed out after 10001 milliseconds with 0 bytes received"), out(`(${pod.metadata.name} accepted the connection but never answered)`)], http: { status: 0, timeout: true, ...base } }
            : { lines: [out("<html><body><h1>504 Gateway Time-out</h1></body></html>"), out(`(${pod.metadata.name} never answered)`)], http: { status: 504, timeout: true, ...base } };
    }
    if (a.kind === "refused") return { lines: [err(`curl: (7) Failed to connect: Connection refused (${pod.metadata.name})`)], http: { status: 0, ...base } };
    const body = a.status === 503 ? `{"error":"warming up cache, try again later","pod":"${pod.metadata.name}"}` : `<html><body><h1>${a.status} ${a.reason}</h1></body></html>`;
    return { lines: [out(body)], http: { status: a.status, ...base } };
}

function viaIngress(c: Cluster, ing: Obj, host: string | undefined, path: string): { lines: Line[]; http: HttpResult } {
    type Rule = { host?: string; path: string; type: string; svc: string; port: any };
    const rules: Rule[] = (ing.spec.rules ?? []).flatMap((r: any) => (r.http?.paths ?? []).map((p: any) => ({ host: r.host, path: p.path ?? "/", type: p.pathType, svc: p.backend.service.name, port: p.backend.service.port?.number ?? p.backend.service.port?.name })));
    const hostOk = (rh?: string) => !rh || (host !== undefined && (rh === host || (rh.startsWith("*.") && host.endsWith(rh.slice(1)))));
    const pathOk = (r: Rule) => (r.type === "Exact" ? path === r.path : r.path === "/" || path === r.path || path.startsWith(r.path.replace(/\/$/, "") + "/"));
    const matches = rules.filter((r) => hostOk(r.host) && pathOk(r)).sort((a, b) => b.path.length - a.path.length);
    const rule = matches[0];
    const dflt = ing.spec.defaultBackend?.service;
    const target = rule ? { svc: rule.svc, port: rule.port } : dflt ? { svc: dflt.name, port: dflt.port?.number } : undefined;
    if (!target) return { lines: [out("<html><body><h1>404 Not Found</h1></body></html>"), out(`(the load balancer has no rule for host "${host ?? "?"}" and path "${path}": check the Ingress rules)`)], http: { status: 404, via: ing.metadata.name } };
    const svc = c.get("Service", ing.metadata.namespace, target.svc);
    if (!svc) return { lines: [out("<html><body><h1>503 Service Temporarily Unavailable</h1></body></html>"), out(`(Service "${target.svc}" does not exist)`)], http: { status: 503, via: ing.metadata.name } };
    const sp = svc.spec.ports.find((p: any) => p.port === target.port || p.name === target.port);
    if (!sp) return { lines: [out("<html><body><h1>503 Service Temporarily Unavailable</h1></body></html>"), out(`(Service "${target.svc}" has no port ${target.port}: the Ingress points at the wrong port)`)], http: { status: 503, via: ing.metadata.name } };
    const r = toService(c, svc, sp.port, false, path);
    return { lines: r.lines, http: { ...r.http, via: `${ing.metadata.name} → ${svc.metadata.name}` } };
}

export function curl(c: Cluster, tokens: string[], opts: { inCluster: boolean; ns: string; from?: Obj }): { lines: Line[]; http: HttpResult } {
    let url = "";
    let hostHeader: string | undefined;
    let showHeaders = false;
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (t === "-H" || t === "--header") {
            const h = tokens[++i] ?? "";
            const m = /^host:\s*(.+)$/i.exec(h);
            if (m) hostHeader = m[1].trim();
        } else if (t === "-i" || t === "-I" || t === "-v") showHeaders = true;
        else if (t.startsWith("-")) continue;
        else url = t;
    }
    if (!url) return { lines: [err("curl: try 'curl http://<address>' for more information")], http: { status: 0 } };
    const m = /^(?:(https?):\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/.exec(url);
    if (!m) return { lines: [err(`curl: (3) URL rejected: ${url}`)], http: { status: 0 } };
    const [, scheme = "http", host, portStr, rawPath = "/"] = m;
    const path = rawPath.split("?")[0];
    const port = portStr ? Number(portStr) : scheme === "https" ? 443 : 80;
    if (scheme === "https") return { lines: [err("curl: (35) SSL connect error"), out("(this practice cluster has no TLS certificates: use http://)")], http: { status: 0 } };

    const svcs = c.list("Service");
    const ings = c.list("Ingress");
    const finish = (r: { lines: Line[]; http: HttpResult }) => {
        const names: Record<number, string> = { 200: "OK", 404: "Not Found", 503: "Service Unavailable", 504: "Gateway Time-out" };
        const head = showHeaders && r.http.status ? [out(`HTTP/1.1 ${r.http.status} ${names[r.http.status] ?? ""}`.trim()), out("")] : [];
        return { lines: [...head, ...r.lines], http: r.http };
    };

    // 1. A LoadBalancer Service's public address
    const lbSvc = svcs.find((s) => s.status?.loadBalancer?.ingress?.[0]?.hostname === host);
    if (lbSvc) return finish(toService(c, lbSvc, port, false, path));
    // 2. An ALB created for an Ingress
    const alb = ings.find((i) => i.status?.loadBalancer?.ingress?.[0]?.hostname === host);
    if (alb) return finish(viaIngress(c, alb, hostHeader, path));
    // 3. A hostname from an Ingress rule (pretend DNS already points it at the ALB)
    const byHost = ings.find((i) => i.status?.loadBalancer?.ingress && (i.spec.rules ?? []).some((r: any) => r.host === host) && ingressClassOf(i) === "alb");
    if (byHost) return finish(viaIngress(c, byHost, host, path));
    // 4. Private names that only work from inside the cluster
    if (opts.inCluster) {
        const parts = host.split(".");
        const svcName = parts[0];
        const svcNs = parts[1] && (parts.length === 2 || parts[2] === "svc") ? parts[1] : opts.ns;
        const svc = c.get("Service", svcNs, svcName) ?? svcs.find((s) => s.spec.clusterIP === host);
        if (svc && (parts.length <= 2 || (parts[2] === "svc" && (parts.length === 3 || parts.slice(3).join(".") === "cluster.local")) || svc.spec.clusterIP === host)) {
            return finish(toService(c, svc, port, true, path, opts.from));
        }
        const pod = c.list("Pod").find((p) => p.status?.podIP === host);
        if (pod) return finish(answerFrom(c, pod, path, true));
    }
    return { lines: [err(`curl: (6) Could not resolve host: ${host}`), ...(!opts.inCluster && c.get("Service", opts.ns, host.split(".")[0]) ? [{ kind: "info" as const, text: "Cluster-internal names only work from inside a pod. Try: kubectl exec <pod> -- curl http://" + host }] : [])], http: { status: 0 } };
}
