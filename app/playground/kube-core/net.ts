/* eslint-disable @typescript-eslint/no-explicit-any */
// Services, DNS, Ingress and requests: what happens when something connects to something else.

import { fileExistsAt, reply } from "./apps";
import { INGRESS_IP } from "./controllers";
import type { Cluster } from "./cluster";
import { SERVICE_DNS_IP } from "./cluster";
import { isReady, resolvePort, type PodRt } from "./kubelet";
import { matchSelector, unb64, type Line, type Obj, out, err } from "./model";

// ---------- endpoints ----------
export type Endpoint = { pod: Obj; ip: string; port: number | null };

/** Ready pods behind a Service, with the container port each Service port leads to. */
export function endpointsFor(c: Cluster, svc: Obj, portIndex = 0): { ready: Endpoint[]; notReady: Endpoint[] } {
    const result = { ready: [] as Endpoint[], notReady: [] as Endpoint[] };
    const sel = svc.spec.selector;
    if (!sel || Object.keys(sel).length === 0) return result;
    const sp = svc.spec.ports?.[portIndex];
    for (const p of c.livePods(svc.metadata.namespace)) {
        if (!matchSelector(sel, p.metadata.labels ?? {}) || !p.status?.podIP) continue;
        const target = sp ? targetPortFor(p, sp.targetPort) : null;
        (isReady(p) ? result.ready : result.notReady).push({ pod: p, ip: p.status.podIP, port: target });
    }
    return result;
}

function targetPortFor(pod: Obj, target: unknown): number | null {
    for (const cdef of pod.spec.containers) {
        const n = resolvePort(cdef, target);
        if (n !== null && (typeof target === "number" || (cdef.ports ?? []).some((x: any) => x.name === target))) return n;
    }
    return typeof target === "number" ? target : null;
}

// ---------- DNS ----------
export type Resolved = { fqdn: string; ips: string[]; svc?: Obj; pod?: Obj };

export function resolveHost(c: Cluster, host: string, fromNs: string): Resolved | null {
    const h = host.toLowerCase().replace(/\.$/, "");
    if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return { fqdn: h, ips: [h] };
    const suffixes = [`${fromNs}.svc.cluster.local`, "svc.cluster.local", "cluster.local", ""];
    for (const s of suffixes) {
        const fqdn = s ? `${h}.${s}` : h;
        const m = /^(?:([a-z0-9-]+)\.)?([a-z0-9-]+)\.([a-z0-9-]+)\.svc\.cluster\.local$/.exec(fqdn);
        if (!m) continue;
        const [, podName, svcName, ns] = m;
        const svc = c.find("Service", svcName, ns);
        if (!svc) continue;
        if (podName) {
            const pod = c.livePods(ns).find((p) => p.metadata.name === podName && p.spec.subdomain === svcName && !!p.status?.podIP);
            if (pod) return { fqdn, ips: [pod.status.podIP], svc, pod };
            continue;
        }
        if (svc.spec.clusterIP === "None") return { fqdn, ips: endpointsFor(c, svc).ready.map((e) => e.ip), svc };
        return { fqdn, ips: [svc.spec.clusterIP], svc };
    }
    return null;
}

export const resolvConf = (ns: string) => `search ${ns}.svc.cluster.local svc.cluster.local cluster.local\nnameserver ${SERVICE_DNS_IP}\noptions ndots:5`;

// ---------- Ingress ----------
export function routeIngress(c: Cluster, host: string | undefined, path: string): { svc: string; ns: string; port: number | string; ingress: Obj } | null {
    let best: { len: number; r: any; ing: Obj } | null = null;
    for (const ing of c.list("Ingress")) {
        if (ing.spec.ingressClassName && ing.spec.ingressClassName !== "nginx") continue;
        for (const rule of ing.spec.rules ?? []) {
            if (rule.host && rule.host !== host) continue;
            for (const p of rule.http?.paths ?? []) {
                const hit = p.pathType === "Exact" ? path === p.path : path === p.path || path.startsWith(p.path.endsWith("/") ? p.path : p.path + "/");
                const prefixAll = p.path === "/" && p.pathType !== "Exact";
                if (!hit && !prefixAll) continue;
                const len = p.path.length + (rule.host ? 1000 : 0);
                if (!best || len > best.len) best = { len, r: p, ing };
            }
        }
    }
    if (best) {
        const sv = best.r.backend.service;
        return { svc: sv.name, ns: best.ing.metadata.namespace as string, port: sv.port.number ?? sv.port.name, ingress: best.ing };
    }
    for (const ing of c.list("Ingress")) {
        const d = ing.spec.defaultBackend?.service;
        if (d) return { svc: d.name, ns: ing.metadata.namespace as string, port: d.port.number ?? d.port.name, ingress: ing };
    }
    return null;
}

// ---------- requests ----------
export type Origin = { kind: "pod"; pod: Obj } | { kind: "outside" } | { kind: "ns"; ns: string };
export type Tool = "curl" | "wget";
export type Response = { ok: boolean; status?: number; body?: string; lines: Line[]; pod?: Obj; svc?: Obj };

const rr = (c: Cluster, key: string) => {
    c.memo.rr = c.memo.rr ?? {};
    return (c.memo.rr[key] = (c.memo.rr[key] ?? -1) + 1);
};

function fromNs(o: Origin): string {
    return o.kind === "pod" ? (o.pod.metadata.namespace as string) : o.kind === "ns" ? o.ns : "default";
}

function fail(tool: Tool, host: string, port: number, why: "refused" | "timeout" | "empty" | "dns"): Response {
    const text =
        tool === "curl"
            ? { refused: `curl: (7) Failed to connect to ${host} port ${port} after 3 ms: Couldn't connect to server`, timeout: `curl: (28) Failed to connect to ${host} port ${port} after 5001 ms: Timeout was reached`, empty: "curl: (52) Empty reply from server", dns: `curl: (6) Could not resolve host: ${host}` }[why]
            : { refused: `wget: can't connect to remote host: Connection refused`, timeout: "wget: download timed out", empty: "wget: error getting response: Connection reset by peer", dns: `wget: bad address '${host}'` }[why];
    return { ok: false, lines: [err(text)] };
}

/** Deliver a request to one pod. */
function toPod(c: Cluster, tool: Tool, origin: Origin, host: string, pod: Obj, port: number, path: string, svc?: Obj, record = true): Response {
    const rt: PodRt | undefined = pod._rt;
    if (!rt) return fail(tool, host, port, "refused");
    for (const cdef of pod.spec.containers) {
        const cs = rt.c[cdef.name];
        if (!cs || cs.phase !== "running" || !cs.app) continue;
        const r = reply(cs.app, port, path, c.now - cs.startedAt, pod.metadata.name, cs.env);
        if (!r.ok) {
            if (r.why === "refused") continue;
            return { ...fail(tool, host, port, r.why), pod, svc };
        }
        if (record) {
            c.hits[pod.metadata.uid] = c.now;
            cs.logs.push(`${origin.kind === "outside" ? "203.0.113.200" : "10.244.0.1"} - - "GET ${path} HTTP/1.1" ${r.status} ${r.body.length}`);
            const key = `${origin.kind === "pod" ? origin.pod.metadata.namespace : origin.kind === "ns" ? origin.ns : "outside"}->${svc ? `${svc.metadata.namespace}/${svc.metadata.name}` : "pod/" + pod.metadata.name}`;
            c.memo.reached = c.memo.reached ?? {};
            if (r.status < 400) c.memo.reached[key] = (c.memo.reached[key] ?? 0) + 1;
            c.memo.servedBy = c.memo.servedBy ?? {};
            c.memo.servedBy[pod.metadata.name] = r.body;
        }
        if (r.status >= 400) {
            return { ok: false, status: r.status, body: r.body, pod, svc, lines: tool === "wget" ? [err(`wget: server returned error: HTTP/1.1 ${r.status} ${r.status === 404 ? "Not Found" : "Service Unavailable"}`)] : [out(r.body)] };
        }
        return { ok: true, status: r.status, body: r.body, pod, svc, lines: [out(r.body)] };
    }
    return { ...fail(tool, host, port, "refused"), pod, svc };
}

/** Send a request to a Service port: pick one ready endpoint (round-robin; kube-proxy really picks at random). */
function toService(c: Cluster, tool: Tool, origin: Origin, host: string, svc: Obj, port: number | string, path: string, record: boolean): Response {
    const idx = svc.spec.ports.findIndex((p: any) => p.port === port || p.name === port || p.nodePort === port);
    if (idx < 0) return { ...fail(tool, host, Number(port), "timeout"), svc };
    const eps = endpointsFor(c, svc, idx).ready;
    if (!eps.length) return { ...fail(tool, host, Number(port), "refused"), svc };
    const pick = eps[rr(c, `${svc.metadata.namespace}/${svc.metadata.name}`) % eps.length];
    if (pick.port === null) return { ...fail(tool, host, Number(port), "refused"), svc };
    return toPod(c, tool, origin, host, pick.pod, pick.port, path, svc, record);
}

/** One HTTP request, from a pod or from outside the cluster. */
export function httpRequest(c: Cluster, tool: Tool, origin: Origin, url: string, hostHeader?: string, record = true): Response {
    const m = /^(?:https?:\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/.exec(url.trim());
    if (!m) return { ok: false, lines: [err(tool === "curl" ? `curl: (3) URL rejected: Malformed input to a URL function` : "wget: bad address")] };
    const host = m[1];
    const explicit = m[2] ? Number(m[2]) : undefined;
    const path = m[3] ?? "/";
    const port = explicit ?? 80;

    if (origin.kind !== "outside") {
        const res = resolveHost(c, host, fromNs(origin));
        if (!res) return fail(tool, host, port, "dns");
        if (res.pod) return toPod(c, tool, origin, host, res.pod, port, path, res.svc, record);
        if (res.svc) {
            if (res.svc.spec.clusterIP === "None") {
                const e = endpointsFor(c, res.svc).ready[0];
                return e ? toPod(c, tool, origin, host, e.pod, explicit ?? e.port ?? 80, path, res.svc, record) : fail(tool, host, port, "refused");
            }
            return toService(c, tool, origin, host, res.svc, port, path, record);
        }
        // a raw IP: a Service IP, a pod IP, or a node IP with a NodePort
        const ip = res.ips[0];
        const svc = c.list("Service").find((s) => s.spec.clusterIP === ip);
        if (svc) return toService(c, tool, origin, host, svc, port, path, record);
        const pod = c.livePods().find((p) => p.status?.podIP === ip);
        if (pod) return toPod(c, tool, origin, host, pod, port, path, undefined, record);
        const node = c.nodes().find((n) => n.status.addresses[0].address === ip);
        if (node) return viaNodePort(c, tool, origin, host, port, path, record);
        return fail(tool, host, port, "timeout");
    }

    // from outside: node addresses with a NodePort, load balancer IPs, and the Ingress controller
    const isNode = c.nodes().some((n) => n.metadata.name === host || n.status.addresses[0].address === host);
    if (isNode) return viaNodePort(c, tool, origin, host, port, path, record);
    const lb = c.list("Service").find((s) => s.status?.loadBalancer?.ingress?.[0]?.ip === host);
    if (lb) return toService(c, tool, origin, host, lb, port, path, record);
    const ingressHosts = new Set(c.list("Ingress").flatMap((i) => (i.spec.rules ?? []).map((r: any) => r.host).filter(Boolean)));
    if (host === INGRESS_IP || ingressHosts.has(host)) {
        const want = hostHeader ?? (host === INGRESS_IP ? undefined : host);
        const hit = routeIngress(c, want, path.split("?")[0]);
        if (!hit) return { ok: false, status: 404, lines: [out("<html><h1>404 Not Found</h1> (nginx ingress controller: no rule matches this host and path)")] };
        const svc = c.find("Service", hit.svc, hit.ns);
        if (!svc) return { ok: false, status: 503, lines: [out(`<html><h1>503 Service Temporarily Unavailable</h1> (Service "${hit.svc}" does not exist)`)] };
        const idx = svc.spec.ports.findIndex((p: any) => p.port === hit.port || p.name === hit.port);
        if (idx < 0) return { ok: false, status: 503, lines: [out(`<html><h1>503 Service Temporarily Unavailable</h1> (Service "${hit.svc}" has no port ${hit.port})`)], svc };
        const eps = endpointsFor(c, svc, idx).ready;
        if (!eps.length) return { ok: false, status: 503, lines: [out(`<html><h1>503 Service Temporarily Unavailable</h1> (Service "${hit.svc}" has no ready endpoints)`)], svc };
        const rewrite = hit.ingress.metadata.annotations?.["nginx.ingress.kubernetes.io/rewrite-target"];
        const forwarded = rewrite ? rewrite.replace(/\$\d/g, "") || "/" : path;
        return toService(c, tool, origin, host, svc, svc.spec.ports[idx].port, forwarded, record);
    }
    const svcByIp = c.list("Service").find((s) => s.spec.clusterIP === host);
    if (svcByIp || c.livePods().some((p) => p.status?.podIP === host)) return fail(tool, host, port, "timeout");
    return fail(tool, host, port, "dns");
}

function viaNodePort(c: Cluster, tool: Tool, origin: Origin, host: string, port: number, path: string, record: boolean): Response {
    const svc = c.list("Service").find((s) => s.spec.ports.some((p: any) => p.nodePort === port));
    if (!svc) return fail(tool, host, port, "refused");
    return toService(c, tool, origin, host, svc, port, path, record);
}

/** Can a client inside `ns` get an answer from this Service? (used by missions; leaves no trace) */
export function serviceWorks(c: Cluster, svcName: string, svcNs: string, clientNs = svcNs, path = "/"): boolean {
    const svc = c.find("Service", svcName, svcNs);
    if (!svc) return false;
    const port = svc.spec.ports[0].port;
    return httpRequest(c, "curl", { kind: "ns", ns: clientNs }, `http://${svcName}.${svcNs}:${port}${path}`, undefined, false).ok;
}

// ---------- files inside a container ----------
function mountFor(pod: Obj, cname: string, path: string): { vol: any; rel: string } | null {
    const cdef = pod.spec.containers.find((x: any) => x.name === cname);
    let best: { vol: any; rel: string; len: number } | null = null;
    for (const vm of cdef?.volumeMounts ?? []) {
        const mp = String(vm.mountPath).replace(/\/$/, "");
        if (path === mp || path.startsWith(mp + "/")) {
            const vol = (pod.spec.volumes ?? []).find((v: any) => v.name === vm.name);
            if (vol && (!best || mp.length > best.len)) best = { vol, rel: path.slice(mp.length).replace(/^\//, ""), len: mp.length };
        }
    }
    return best;
}

function readFile(c: Cluster, pod: Obj, cname: string, path: string): string | null {
    const rt: PodRt = pod._rt;
    if (path === "/etc/resolv.conf") return resolvConf(pod.metadata.namespace as string);
    if (path === "/etc/hostname") return pod.metadata.name;
    const mt = mountFor(pod, cname, path);
    if (mt) {
        const { vol, rel } = mt;
        if (vol.configMap) return String(c.find("ConfigMap", vol.configMap.name, pod.metadata.namespace)?.data?.[rel] ?? "") || null;
        if (vol.secret) {
            const v = c.find("Secret", vol.secret.secretName, pod.metadata.namespace)?.data?.[rel];
            return v === undefined ? null : unb64(String(v));
        }
        if (vol.persistentVolumeClaim) return c.find("PersistentVolumeClaim", vol.persistentVolumeClaim.claimName, pod.metadata.namespace)?._files?.[rel] ?? null;
        if (vol.emptyDir) return rt.empty[vol.name]?.[rel] ?? null;
    }
    const cs = rt.c[cname];
    if (cs?.tl && fileExistsAt(cs.tl, path, c.now - cs.startedAt)) return "";
    return rt.empty.__root__?.[path] ?? null;
}

function writeFile(c: Cluster, pod: Obj, cname: string, path: string, text: string, append: boolean): string | null {
    const rt: PodRt = pod._rt;
    const put = (store: Record<string, string>, key: string) => {
        store[key] = (append && store[key] ? store[key] : "") + text;
    };
    const mt = mountFor(pod, cname, path);
    if (mt) {
        if (mt.vol.configMap || mt.vol.secret) return `can't create ${path}: Read-only file system`;
        if (mt.vol.persistentVolumeClaim) {
            const pvc = c.find("PersistentVolumeClaim", mt.vol.persistentVolumeClaim.claimName, pod.metadata.namespace);
            if (!pvc) return `can't create ${path}: No such file or directory`;
            pvc._files = pvc._files ?? {};
            put(pvc._files, mt.rel);
            return null;
        }
        rt.empty[mt.vol.name] = rt.empty[mt.vol.name] ?? {};
        put(rt.empty[mt.vol.name], mt.rel);
        return null;
    }
    rt.empty.__root__ = rt.empty.__root__ ?? {};
    put(rt.empty.__root__, path);
    return null;
}

function listDir(c: Cluster, pod: Obj, cname: string, path: string): string[] | null {
    const mt = mountFor(pod, cname, path.replace(/\/$/, ""));
    if (!mt || mt.rel) return null;
    const { vol } = mt;
    if (vol.configMap) return Object.keys(c.find("ConfigMap", vol.configMap.name, pod.metadata.namespace)?.data ?? {});
    if (vol.secret) return Object.keys(c.find("Secret", vol.secret.secretName, pod.metadata.namespace)?.data ?? {});
    if (vol.persistentVolumeClaim) return Object.keys(c.find("PersistentVolumeClaim", vol.persistentVolumeClaim.claimName, pod.metadata.namespace)?._files ?? {});
    return Object.keys(pod._rt.empty[vol.name] ?? {});
}

// ---------- kubectl exec ----------
export function execIn(c: Cluster, pod: Obj, cname: string, argv: string[]): { lines: Line[]; code: number } {
    const rt: PodRt | undefined = pod._rt;
    const cs = rt?.c[cname];
    if (!pod.spec.nodeName || !cs) return { lines: [err(`Error from server (BadRequest): pod ${pod.metadata.name} does not have a host assigned`)], code: 1 };
    if (cs.phase !== "running") {
        const why = cs.reason ?? (cs.phase === "terminated" ? "terminated" : "not started");
        return { lines: [err(`error: unable to upgrade connection: container not found ("${cname}")`), err(`(the container is ${cs.phase === "waiting" ? "waiting to start: " + why : why})`)], code: 126 };
    }
    return runShell(c, pod, cname, argv.length === 3 && /^(sh|bash|ash)$/.test(argv[0]) && argv[1] === "-c" ? argv[2] : argv.map((w) => (/[\s"']/.test(w) ? JSON.stringify(w) : w)).join(" "));
}

function words(s: string): string[] {
    const w: string[] = [];
    let cur = "";
    let has = false;
    let q = "";
    for (const ch of s) {
        if (q) {
            if (ch === q) q = "";
            else cur += ch;
        } else if (ch === '"' || ch === "'") {
            q = ch;
            has = true;
        } else if (/\s/.test(ch)) {
            if (has) w.push(cur);
            cur = "";
            has = false;
        } else if (ch === ">" && !q) {
            if (has) w.push(cur);
            cur = "";
            has = false;
            w.push(">");
        } else {
            cur += ch;
            has = true;
        }
    }
    if (has) w.push(cur);
    return w.reduce<string[]>((a, x) => (x === ">" && a[a.length - 1] === ">" ? [...a.slice(0, -1), ">>"] : [...a, x]), []);
}

function runShell(c: Cluster, pod: Obj, cname: string, text: string): { lines: Line[]; code: number } {
    const lines: Line[] = [];
    let code = 0;
    const cs = pod._rt.c[cname];
    const expand = (s: string) => s.replace(/\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?/g, (_, k) => cs.env[k] ?? (k === "HOSTNAME" ? pod.metadata.name : ""));
    for (const stmt of text.split(/;|&&|\n/)) {
        const w = words(stmt.trim());
        if (!w.length) continue;
        const redir = w.findIndex((x) => x === ">" || x === ">>");
        const argv = (redir < 0 ? w : w.slice(0, redir)).map((x, i) => (i === 0 ? x : expand(x)));
        const produced: Line[] = [];
        const cmd = argv[0];
        code = 0;
        if (cmd === "echo") produced.push(out(argv.slice(1).join(" ")));
        else if (cmd === "hostname") produced.push(out(pod.metadata.name));
        else if (cmd === "whoami") produced.push(out("root"));
        else if (cmd === "date") produced.push(out("Mon Jan  6 09:00:00 UTC 2025"));
        else if (cmd === "env" || cmd === "printenv") {
            const base: Record<string, string> = { HOSTNAME: pod.metadata.name, ...cs.env };
            const k = argv[1];
            if (k) {
                if (base[k] === undefined) code = 1;
                else produced.push(out(base[k]));
            } else for (const [kk, v] of Object.entries(base)) produced.push(out(`${kk}=${v}`));
        } else if (cmd === "cat") {
            for (const f of argv.slice(1)) {
                const t = readFile(c, pod, cname, f);
                if (t === null) {
                    produced.push(err(`cat: can't open '${f}': No such file or directory`));
                    code = 1;
                } else if (t !== "") produced.push(...t.split("\n").map(out));
            }
        } else if (cmd === "ls") {
            const f = argv.slice(1).find((x) => !x.startsWith("-")) ?? "/";
            const l = listDir(c, pod, cname, f);
            if (l) produced.push(...l.map(out));
            else if (readFile(c, pod, cname, f) !== null) produced.push(out(f));
            else {
                produced.push(err(`ls: ${f}: No such file or directory`));
                code = 1;
            }
        } else if (cmd === "touch" && argv[1]) {
            const e = writeFile(c, pod, cname, argv[1], "", true);
            if (e) {
                produced.push(err(`touch: ${e}`));
                code = 1;
            }
        } else if (cmd === "nslookup" && argv[1]) {
            const r = resolveHost(c, argv[1], pod.metadata.namespace as string);
            produced.push(out(`Server:\t\t${SERVICE_DNS_IP}`), out(`Address:\t${SERVICE_DNS_IP}:53`), out(""));
            if (!r) {
                produced.push(out(`** server can't find ${argv[1]}.${pod.metadata.namespace}.svc.cluster.local: NXDOMAIN`));
                code = 1;
            } else {
                produced.push(out(`Name:\t${r.fqdn}`));
                for (const ip of r.ips) produced.push(out(`Address: ${ip}`));
            }
        } else if (cmd === "curl" || cmd === "wget") {
            const url = argv.slice(1).filter((x) => !x.startsWith("-")).pop();
            if (!url) {
                produced.push(err(`${cmd}: missing URL`));
                code = 1;
            } else {
                const r = httpRequest(c, cmd, { kind: "pod", pod }, url);
                produced.push(...r.lines);
                code = r.ok ? 0 : 1;
            }
        } else if (cmd === "sleep") {
            /* a command that just waits */
        } else {
            produced.push(err(`sh: ${cmd}: not found`));
            code = 127;
        }
        if (redir >= 0 && w[redir + 1]) {
            const e = writeFile(c, pod, cname, w[redir + 1], produced.filter((l) => l.kind === "out").map((l) => l.text).join("\n") + "\n", w[redir] === ">>");
            if (e) {
                lines.push(err(`sh: ${e}`));
                code = 1;
            }
        } else lines.push(...produced);
        if (code !== 0 && cmd !== "cat" && cmd !== "ls") break;
    }
    return { lines, code };
}
