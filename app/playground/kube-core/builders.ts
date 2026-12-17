/* eslint-disable @typescript-eslint/no-explicit-any */
// kubectl create / run / expose: turn a command line into an object.

import type { Cluster } from "./cluster";
import type { Shell } from "./kubectl";
import { ClientError, KubeError, b64, kindOf, type Line, type Obj } from "./model";
import { groupOf } from "./rbac";

type Flags = Record<string, string[] | true>;

export type Built = { objs: Obj[]; message?: (o: Obj) => string; ephemeral?: (sh: Shell) => Line[] };

const one = (f: Flags, k: string): string | undefined => (Array.isArray(f[k]) ? f[k][f[k].length - 1] : undefined);
const many = (f: Flags, k: string): string[] => (Array.isArray(f[k]) ? f[k] : []);

const usage = (msg: string): never => {
    throw new ClientError(msg);
};

function csv(s: string | undefined): string[] {
    return s ? s.split(",").map((x) => x.trim()).filter(Boolean) : [];
}

function pairs(list: string[]): Record<string, string> {
    const m: Record<string, string> = {};
    for (const kv of list.flatMap((x) => (x.includes(",") && x.includes("=") ? x.split(",") : [x]))) {
        const i = kv.indexOf("=");
        if (i <= 0) usage(`invalid argument "${kv}": expected key=value`);
        m[kv.slice(0, i)] = kv.slice(i + 1);
    }
    return m;
}

const imageName = (image: string) => {
    const base = image.slice(image.lastIndexOf("/") + 1);
    return base.split(":")[0].split("@")[0];
};

function resources(f: Flags) {
    const req = one(f, "requests");
    const lim = one(f, "limits");
    if (!req && !lim) return undefined;
    return { ...(req ? { requests: pairs([req]) } : {}), ...(lim ? { limits: pairs([lim]) } : {}) };
}

function containerFrom(name: string, image: string, f: Flags, cmd: string[]): any {
    const port = one(f, "port");
    const env = many(f, "env");
    const c: any = { name, image };
    if (port) c.ports = [{ containerPort: Number(port) }];
    if (env.length) c.env = Object.entries(pairs(env)).map(([k, v]) => ({ name: k, value: v }));
    const res = resources(f);
    if (res) c.resources = res;
    else c.resources = {};
    if (cmd.length) c[f.command === true ? "command" : "args"] = cmd;
    return c;
}

export function build(c: Cluster, pos: string[], rest: string[], f: Flags, ns: string): Built {
    const [what, a1, a2] = pos;
    const meta = (name: string, extra: Record<string, any> = {}) => ({ name, ...extra });
    switch (what) {
        case "namespace":
        case "ns": {
            if (!a1) usage("exactly one NAME is required, got 0");
            return { objs: [{ apiVersion: "v1", kind: "Namespace", metadata: meta(a1), status: {} } as unknown as Obj] };
        }
        case "deployment":
        case "deploy": {
            if (!a1) usage("exactly one NAME is required, got 0");
            const image = one(f, "image");
            if (!image) usage('required flag(s) "image" not set');
            const labels = { app: a1 };
            return {
                objs: [
                    {
                        apiVersion: "apps/v1",
                        kind: "Deployment",
                        metadata: meta(a1, { labels }),
                        spec: { replicas: Number(one(f, "replicas") ?? 1), selector: { matchLabels: labels }, strategy: {}, template: { metadata: { labels }, spec: { containers: [containerFrom(imageName(image!), image!, f, rest)] } } },
                    } as unknown as Obj,
                ],
            };
        }
        case "configmap":
        case "cm": {
            if (!a1) usage("exactly one NAME is required, got 0");
            const data = pairs(many(f, "from-literal"));
            if (!Object.keys(data).length && !f["from-file"]) usage("at least one --from-literal is needed in this game");
            return { objs: [{ apiVersion: "v1", kind: "ConfigMap", metadata: meta(a1), data } as unknown as Obj] };
        }
        case "secret": {
            if (a1 !== "generic" || !a2) usage("usage: kubectl create secret generic NAME --from-literal=key=value");
            const lit = pairs(many(f, "from-literal"));
            if (!Object.keys(lit).length) usage("at least one --from-literal is needed in this game");
            return { objs: [{ apiVersion: "v1", kind: "Secret", metadata: meta(a2), type: "Opaque", data: Object.fromEntries(Object.entries(lit).map(([k, v]) => [k, b64(v)])) } as unknown as Obj] };
        }
        case "serviceaccount":
        case "sa":
            if (!a1) usage("exactly one NAME is required, got 0");
            return { objs: [{ apiVersion: "v1", kind: "ServiceAccount", metadata: meta(a1) } as unknown as Obj] };
        case "role":
        case "clusterrole": {
            if (!a1) usage("exactly one NAME is required, got 0");
            const verbs = csv(one(f, "verb"));
            const res = many(f, "resource").flatMap(csv);
            if (!verbs.length) usage("at least one verb must be specified");
            if (!res.length) usage("at least one resource must be specified");
            const byGroup = new Map<string, string[]>();
            for (const r of res) {
                const [plural, g] = r.split(".");
                const k = kindOf(plural);
                const group = g ? r.slice(plural.length + 1) : k ? groupOf(k.kind) : "";
                byGroup.set(group, [...(byGroup.get(group) ?? []), k ? r.includes("/") ? r : k.plural : r]);
            }
            const names = csv(one(f, "resource-name"));
            const rules = [...byGroup.entries()].map(([g, r]) => ({ apiGroups: [g], resources: r, verbs, ...(names.length ? { resourceNames: names } : {}) }));
            return { objs: [{ apiVersion: "rbac.authorization.k8s.io/v1", kind: what === "role" ? "Role" : "ClusterRole", metadata: meta(a1), rules } as unknown as Obj] };
        }
        case "rolebinding":
        case "clusterrolebinding": {
            if (!a1) usage("exactly one NAME is required, got 0");
            const role = one(f, "role");
            const crole = one(f, "clusterrole");
            if (!role && !crole) usage("exactly one of --clusterrole or --role must be specified");
            const subjects: any[] = [
                ...many(f, "user").map((n) => ({ kind: "User", apiGroup: "rbac.authorization.k8s.io", name: n })),
                ...many(f, "group").map((n) => ({ kind: "Group", apiGroup: "rbac.authorization.k8s.io", name: n })),
                ...many(f, "serviceaccount").map((s) => {
                    const [sn, nm] = s.split(":");
                    if (!nm) usage(`serviceaccount must be <namespace>:<name>, got "${s}"`);
                    return { kind: "ServiceAccount", name: nm, namespace: sn };
                }),
            ];
            if (!subjects.length) usage("at least one of --user, --group or --serviceaccount must be specified");
            if (what === "clusterrolebinding" && role) usage("a ClusterRoleBinding can only point at a ClusterRole (use --clusterrole)");
            return {
                objs: [{ apiVersion: "rbac.authorization.k8s.io/v1", kind: what === "rolebinding" ? "RoleBinding" : "ClusterRoleBinding", metadata: meta(a1), roleRef: { apiGroup: "rbac.authorization.k8s.io", kind: role ? "Role" : "ClusterRole", name: role ?? crole }, subjects } as unknown as Obj],
            };
        }
        case "job": {
            if (!a1) usage("exactly one NAME is required, got 0");
            const image = one(f, "image");
            if (!image) usage('required flag(s) "image" not set');
            if (!rest.length && !f.command) rest = [];
            return { objs: [{ apiVersion: "batch/v1", kind: "Job", metadata: meta(a1), spec: { template: { spec: { containers: [{ ...containerFrom(a1, image!, f, []), ...(rest.length ? { command: rest } : {}) }], restartPolicy: "Never" } } }, status: {} } as unknown as Obj] };
        }
        case "cronjob":
        case "cj": {
            if (!a1) usage("exactly one NAME is required, got 0");
            const image = one(f, "image");
            const schedule = one(f, "schedule");
            if (!image) usage('required flag(s) "image" not set');
            if (!schedule) usage('required flag(s) "schedule" not set');
            return {
                objs: [
                    {
                        apiVersion: "batch/v1",
                        kind: "CronJob",
                        metadata: meta(a1),
                        spec: { schedule, jobTemplate: { metadata: {}, spec: { template: { spec: { containers: [{ ...containerFrom(a1, image!, f, []), ...(rest.length ? { command: rest } : {}) }], restartPolicy: "OnFailure" } } } } },
                    } as unknown as Obj,
                ],
            };
        }
        case "service": {
            const types: Record<string, string> = { clusterip: "ClusterIP", nodeport: "NodePort", loadbalancer: "LoadBalancer" };
            const type = types[(a1 ?? "").toLowerCase()];
            if (!type || !a2) usage("usage: kubectl create service clusterip|nodeport|loadbalancer NAME --tcp=port:targetPort");
            const tcp = one(f, "tcp");
            if (!tcp) usage('at least one tcp port specifier must be provided (--tcp=80:8080)');
            const [port, target] = tcp!.split(":");
            return { objs: [{ apiVersion: "v1", kind: "Service", metadata: meta(a2, { labels: { app: a2 } }), spec: { type, selector: { app: a2 }, ports: [{ name: `${port}-${target ?? port}`, port: Number(port), protocol: "TCP", targetPort: Number(target ?? port) }] } } as unknown as Obj] };
        }
        case "ingress":
        case "ing": {
            if (!a1) usage("exactly one NAME is required, got 0");
            const rules = many(f, "rule");
            if (!rules.length) usage("at least one --rule is required: --rule=\"host/path=service:port\"");
            const byHost = new Map<string, any[]>();
            for (const r of rules) {
                const m = /^([^/=]*)(\/[^=]*)?=([^:]+):(\d+|[a-z][\w-]*)$/.exec(r);
                if (!m) usage(`invalid rule "${r}": use host/path=service:port`);
                const [, host, rawPath = "/", svc, port] = m!;
                const prefix = rawPath.endsWith("*");
                const path = prefix ? rawPath.slice(0, -1) || "/" : rawPath;
                byHost.set(host, [...(byHost.get(host) ?? []), { path, pathType: prefix ? "Prefix" : "Exact", backend: { service: { name: svc, port: /^\d+$/.test(port) ? { number: Number(port) } : { name: port } } } }]);
            }
            const cls = one(f, "class");
            return { objs: [{ apiVersion: "networking.k8s.io/v1", kind: "Ingress", metadata: meta(a1), spec: { ...(cls ? { ingressClassName: cls } : {}), rules: [...byHost.entries()].map(([host, paths]) => ({ ...(host ? { host } : {}), http: { paths } })) } } as unknown as Obj] };
        }
        case "run": {
            const name = a1;
            if (!name) usage("NAME is required for run");
            const image = one(f, "image");
            if (!image) usage('required flag(s) "image" not set');
            const labels = one(f, "labels") ? pairs([one(f, "labels")!]) : { run: name! };
            const restart = one(f, "restart") ?? "Always";
            if (!["Always", "OnFailure", "Never"].includes(restart)) usage(`invalid restart policy: ${restart}`);
            const pod = { apiVersion: "v1", kind: "Pod", metadata: meta(name!, { labels }), spec: { containers: [containerFrom(name!, image!, f, rest)], restartPolicy: restart, dnsPolicy: "ClusterFirst" }, status: {} } as unknown as Obj;
            if (f.rm === true && rest.length) return { objs: [pod], ephemeral: (sh) => sh.runEphemeral(ns, image!, rest) };
            return { objs: [pod] };
        }
        case "expose": {
            const [kw, nm] = (a1 ?? "").includes("/") ? a1.split("/") : [a1, a2];
            if (!kw || !nm) usage("expose needs a resource and a name, like: kubectl expose deployment web --port=80");
            const k = kindOf(kw!);
            if (!k) usage(`the server doesn't have a resource type "${kw}"`);
            const src = c.find(k!.kind, nm!, ns);
            if (!src) throw new KubeError(`${k!.plural}${k!.apiVersion.includes("/") ? "." + k!.apiVersion.split("/")[0] : ""} "${nm}" not found`, "NotFound");
            let selector: Record<string, string> | undefined;
            let template: any;
            if (src.kind === "Pod") {
                selector = src.metadata.labels;
                template = src;
            } else if (["Deployment", "ReplicaSet", "StatefulSet", "DaemonSet"].includes(src.kind)) {
                selector = src.spec.selector?.matchLabels;
                template = src.spec.template;
            } else if (src.kind === "Service") selector = src.spec.selector;
            else usage(`cannot expose a ${src.kind}`);
            if (!selector || !Object.keys(selector).length) usage("couldn't retrieve selectors via --selector flag or introspection: the resource has no labels to select by");
            const spec = template?.spec;
            const introspected = spec?.containers?.[0]?.ports?.[0]?.containerPort;
            const port = Number(one(f, "port") ?? introspected);
            if (!port) usage("couldn't find port via --port flag or introspection");
            const type = one(f, "type") ?? "ClusterIP";
            if (!["ClusterIP", "NodePort", "LoadBalancer"].includes(type)) usage(`unknown service type "${type}"`);
            const name = one(f, "name") ?? nm!;
            const target = one(f, "target-port");
            return {
                objs: [
                    {
                        apiVersion: "v1",
                        kind: "Service",
                        metadata: meta(name, { labels: src.metadata.labels ?? {} }),
                        spec: { type, selector, ports: [{ port, protocol: (one(f, "protocol") ?? "TCP").toUpperCase(), targetPort: target ? (/^\d+$/.test(target) ? Number(target) : target) : port }] },
                        status: { loadBalancer: {} },
                    } as unknown as Obj,
                ],
            };
        }
        default:
            return usage(`unknown ${what ? `"create ${what}"` : "create"} command. Try: deployment, namespace, configmap, secret generic, serviceaccount, role, rolebinding, job, cronjob, service, ingress`);
    }
}
