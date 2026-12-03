/* eslint-disable @typescript-eslint/no-explicit-any */
// Offline Helm: a mini template engine (a subset of Go templates) plus a few built-in charts.

import type { Cluster, Release } from "./cluster";
import { KubeError, clone, deepEqual, infoFor, type Obj } from "./model";
import { parse as yamlParse, parseAll, stringify } from "./yaml";

export class HelmError extends Error {}

// ---------- template engine ----------
type Node = { t: "text"; v: string } | { t: "out"; expr: string } | { t: "if"; cond: string; then: Node[]; else: Node[] };

function tokenize(src: string): { kind: "text" | "action"; v: string }[] {
    const out: { kind: "text" | "action"; v: string }[] = [];
    const re = /\{\{(-?)\s*([\s\S]*?)\s*(-?)\}\}/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
        let text = src.slice(last, m.index);
        if (m[1] === "-") text = text.replace(/\s+$/, "");
        out.push({ kind: "text", v: text });
        out.push({ kind: "action", v: m[2] });
        last = m.index + m[0].length;
        if (m[3] === "-") {
            const rest = src.slice(last);
            last += rest.length - rest.replace(/^\s+/, "").length;
        }
    }
    out.push({ kind: "text", v: src.slice(last) });
    return out;
}

function buildTree(tokens: { kind: "text" | "action"; v: string }[]): Node[] {
    let i = 0;
    function block(stops: string[]): { nodes: Node[]; stop?: string } {
        const nodes: Node[] = [];
        while (i < tokens.length) {
            const tk = tokens[i++];
            if (tk.kind === "text") {
                if (tk.v) nodes.push({ t: "text", v: tk.v });
                continue;
            }
            const a = tk.v;
            if (a.startsWith("/*")) continue;
            if (stops.some((s) => a === s || a.startsWith(s + " "))) return { nodes, stop: a };
            if (a.startsWith("if ")) {
                const then = block(["else", "end"]);
                let els: Node[] = [];
                if (then.stop === "else") {
                    const e = block(["end"]);
                    els = e.nodes;
                }
                nodes.push({ t: "if", cond: a.slice(3), then: then.nodes, else: els });
            } else if (a === "end" || a === "else") {
                throw new HelmError(`unexpected {{${a}}}`);
            } else nodes.push({ t: "out", expr: a });
        }
        if (stops.length) throw new HelmError('unexpected EOF: missing {{ end }}');
        return { nodes };
    }
    return block([]).nodes;
}

const truthy = (v: any) => !(v === undefined || v === null || v === false || v === "" || v === 0 || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).length === 0));

function splitOutside(s: string, sep: string): string[] {
    const parts: string[] = [];
    let cur = "";
    let q = "";
    for (const ch of s) {
        if (q) {
            cur += ch;
            if (ch === q) q = "";
        } else if (ch === '"' || ch === "'") {
            q = ch;
            cur += ch;
        } else if (ch === sep) {
            parts.push(cur);
            cur = "";
        } else cur += ch;
    }
    parts.push(cur);
    return parts.map((p) => p.trim());
}

function words(s: string): string[] {
    const out: string[] = [];
    let cur = "";
    let q = "";
    for (const ch of s) {
        if (q) {
            cur += ch;
            if (ch === q) q = "";
        } else if (ch === '"' || ch === "'") {
            q = ch;
            cur += ch;
        } else if (/\s/.test(ch)) {
            if (cur) out.push(cur);
            cur = "";
        } else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
}

function lookup(path: string, ctx: any): any {
    let v = ctx;
    for (const part of path.replace(/^\./, "").split(".").filter(Boolean)) {
        if (v === undefined || v === null) return undefined;
        v = v[part];
    }
    return v;
}

const FUNCS: Record<string, (...a: any[]) => any> = {
    quote: (v) => JSON.stringify(String(v ?? "")),
    squote: (v) => `'${v}'`,
    upper: (v) => String(v).toUpperCase(),
    lower: (v) => String(v).toLowerCase(),
    toString: (v: any) => String(v),
    int: (v) => parseInt(String(v), 10),
    default: (d: any, v: any) => (truthy(v) ? v : d),
    // like "required", but prints nothing: used by the built-in charts to check mandatory values
    validate: (msg: string, v: any) => {
        if (!truthy(v)) throw new HelmError(msg);
        return "";
    },
    required: (msg, v) => {
        if (!truthy(v)) throw new HelmError(msg);
        return v;
    },
    eq: (a, b) => a === b || String(a) === String(b),
    ne: (a, b) => !(a === b || String(a) === String(b)),
    not: (v) => !truthy(v),
    and: (a, b) => truthy(a) && truthy(b),
    or: (a, b) => (truthy(a) ? a : b),
    toYaml: (v) => stringify(v).trimEnd(),
    indent: (n: number, s: any) => String(s).split("\n").map((l) => " ".repeat(n) + l).join("\n"),
    nindent: (n: number, s: any) => "\n" + String(s).split("\n").map((l) => " ".repeat(n) + l).join("\n"),
    trunc: (n, s) => String(s).slice(0, n),
    replace: (a, b, s) => String(s).split(a).join(b),
    printf: (f, ...a) => a.reduce((s: string, x) => s.replace(/%[sdv]/, String(x)), f),
};

function evalAtom(tok: string, ctx: any): any {
    if (tok.startsWith('"') || tok.startsWith("'")) return tok.slice(1, -1);
    if (/^-?\d+(\.\d+)?$/.test(tok)) return Number(tok);
    if (tok === "true") return true;
    if (tok === "false") return false;
    if (tok === "nil") return null;
    if (tok.startsWith(".") || tok === "$") return lookup(tok, ctx);
    throw new HelmError(`function "${tok}" not defined`);
}

function evalPipeline(expr: string, ctx: any): any {
    const stages = splitOutside(expr, "|");
    let value: any;
    stages.forEach((stage, idx) => {
        const w = words(stage);
        const head = w[0];
        const isFn = head in FUNCS;
        if (isFn) {
            const args = w.slice(1).map((a) => evalAtom(a, ctx));
            value = idx === 0 ? FUNCS[head](...args) : FUNCS[head](...args, value);
        } else if (idx === 0) {
            value = evalAtom(head, ctx);
        } else {
            throw new HelmError(`function "${head}" not defined`);
        }
    });
    return value;
}

function renderNodes(nodes: Node[], ctx: any): string {
    return nodes
        .map((n) => {
            if (n.t === "text") return n.v;
            if (n.t === "out") {
                const v = evalPipeline(n.expr, ctx);
                return v === undefined || v === null ? "" : typeof v === "object" ? stringify(v).trimEnd() : String(v);
            }
            return truthy(evalPipeline(n.cond, ctx)) ? renderNodes(n.then, ctx) : renderNodes(n.else, ctx);
        })
        .join("");
}

export const renderTemplate = (src: string, ctx: any) => renderNodes(buildTree(tokenize(src)), ctx);

// ---------- chart catalog ----------
type Chart = {
    name: string;
    version: string;
    appVersion: string;
    description: string;
    repoUrl: string;
    values: string;
    templates: Record<string, string>;
    notes?: string;
};

const WEBAPP: Chart = {
    name: "webapp",
    version: "0.3.0",
    appVersion: "1.0.0",
    description: "A simple web app: Deployment, Service and optional Ingress",
    repoUrl: "https://javizstudio.github.io/helm-charts",
    values: `# Default values for webapp
replicaCount: 2
image:
  repository: nginx
  tag: "1.27"
service:
  type: ClusterIP
  port: 80
ingress:
  enabled: false
  className: alb
  host: shop.example.com
resources:
  requests:
    cpu: 100m
    memory: 64Mi
`,
    templates: {
        "deployment.yaml": `apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}
  labels:
    app.kubernetes.io/name: {{ .Chart.Name }}
    app.kubernetes.io/instance: {{ .Release.Name }}
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      app.kubernetes.io/instance: {{ .Release.Name }}
  template:
    metadata:
      labels:
        app.kubernetes.io/name: {{ .Chart.Name }}
        app.kubernetes.io/instance: {{ .Release.Name }}
    spec:
      containers:
        - name: web
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          ports:
            - containerPort: 80
          resources:
            {{- toYaml .Values.resources | nindent 12 }}
`,
        "service.yaml": `apiVersion: v1
kind: Service
metadata:
  name: {{ .Release.Name }}
  labels:
    app.kubernetes.io/instance: {{ .Release.Name }}
spec:
  type: {{ .Values.service.type }}
  selector:
    app.kubernetes.io/instance: {{ .Release.Name }}
  ports:
    - port: {{ .Values.service.port }}
      targetPort: 80
`,
        "ingress.yaml": `{{- if .Values.ingress.enabled }}
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: {{ .Release.Name }}
  annotations:
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
spec:
  ingressClassName: {{ .Values.ingress.className }}
  rules:
    - host: {{ .Values.ingress.host | quote }}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: {{ .Release.Name }}
                port:
                  number: {{ .Values.service.port }}
{{- end }}
`,
    },
    notes: "Your app is installed. Run: kubectl get all -l app.kubernetes.io/instance={{ .Release.Name }}",
};

const simpleDeployment = (name: string, container: string, priorityClass?: string) => `apiVersion: v1
kind: ServiceAccount
metadata:
  name: ${name}
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${name}
  labels:
    app.kubernetes.io/name: ${name}
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      app.kubernetes.io/name: ${name}
  template:
    metadata:
      labels:
        app.kubernetes.io/name: ${name}
    spec:
      serviceAccountName: ${name}${priorityClass ? `\n      priorityClassName: ${priorityClass}` : ""}
      containers:
        - name: ${container}
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          resources:
            {{- toYaml .Values.resources | nindent 12 }}
`;

const CHARTS: Record<string, Chart> = {
    webapp: WEBAPP,
    "aws-load-balancer-controller": {
        name: "aws-load-balancer-controller",
        version: "1.8.1",
        appVersion: "v2.8.1",
        description: "AWS Load Balancer Controller Helm chart for Kubernetes",
        repoUrl: "https://aws.github.io/eks-charts",
        values: `clusterName: ""
replicaCount: 2
image:
  repository: public.ecr.aws/eks/aws-load-balancer-controller
  tag: v2.8.1
resources:
  requests:
    cpu: 50m
    memory: 64Mi
`,
        templates: {
            "deployment.yaml": `{{- $c := required "clusterName is required" .Values.clusterName }}\n` + simpleDeployment("aws-load-balancer-controller", "aws-load-balancer-controller").replace("{{- $c", ""),
        },
        notes: "AWS Load Balancer controller installed!",
    },
    "metrics-server": {
        name: "metrics-server",
        version: "3.12.1",
        appVersion: "0.7.1",
        description: "Metrics Server is a scalable source of container resource metrics (needed by HPA and kubectl top)",
        repoUrl: "https://kubernetes-sigs.github.io/metrics-server/",
        values: `replicaCount: 1
image:
  repository: registry.k8s.io/metrics-server/metrics-server
  tag: v0.7.1
resources:
  requests:
    cpu: 100m
    memory: 200Mi
`,
        templates: { "deployment.yaml": simpleDeployment("metrics-server", "metrics-server") },
        notes: "* Metrics Server has been installed. HPAs can now read CPU usage.",
    },
    karpenter: {
        name: "karpenter",
        version: "1.0.0",
        appVersion: "1.0.0",
        description: "A Helm chart for Karpenter, an open-source node provisioning project built for Kubernetes.",
        repoUrl: "oci://public.ecr.aws/karpenter/karpenter",
        values: `replicaCount: 1
settings:
  clusterName: ""
image:
  repository: public.ecr.aws/karpenter/controller
  tag: "1.0.0"
resources:
  requests:
    cpu: 250m
    memory: 256Mi
`,
        templates: {
            "deployment.yaml": `{{- $c := required "settings.clusterName is required" .Values.settings.clusterName }}\n` + simpleDeployment("karpenter", "controller", "system-cluster-critical"),
        },
        notes: "Karpenter installed. Next, create a NodePool and an EC2NodeClass.",
    },
};
// "$c :=" assignments are not supported by the mini engine, so pre-validate required values instead
for (const ch of Object.values(CHARTS)) {
    for (const [k, v] of Object.entries(ch.templates)) {
        const m = /^\{\{- \$c := required "([^"]+)" (\.[\w.]+) \}\}\n/.exec(v);
        if (m) ch.templates[k] = `{{- validate "${m[1]}" ${m[2]} }}\n` + v.slice(m[0].length);
    }
}

export const KNOWN_REPOS: Record<string, string[]> = {
    "https://aws.github.io/eks-charts": ["aws-load-balancer-controller"],
    "https://kubernetes-sigs.github.io/metrics-server/": ["metrics-server"],
    "https://javizstudio.github.io/helm-charts": ["webapp"],
};

function resolveChart(c: Cluster, ref: string): Chart {
    if (ref.startsWith("oci://")) {
        const ch = Object.values(CHARTS).find((x) => x.repoUrl === ref);
        if (!ch) throw new HelmError(`failed to download "${ref}"`);
        return ch;
    }
    const [repo, name] = ref.split("/");
    if (!name) throw new HelmError(`chart "${ref}" not found in current directory. Use the form <repo>/<chart>, for example eks/aws-load-balancer-controller`);
    const url = c.repos[repo];
    if (!url) throw new HelmError(`repo ${repo} not found. Add it first: helm repo add ${repo} <url>`);
    const ch = CHARTS[name];
    if (!ch || ch.repoUrl !== url) throw new HelmError(`chart "${name}" matching not found in ${repo} index. (try 'helm repo update'): no chart name found`);
    return ch;
}

// ---------- values ----------
function setPath(obj: any, path: string, value: any) {
    const parts = path.split(".");
    let o = obj;
    parts.slice(0, -1).forEach((p) => {
        if (typeof o[p] !== "object" || o[p] === null) o[p] = {};
        o = o[p];
    });
    o[parts[parts.length - 1]] = value;
}

function coerce(v: string): any {
    if (v === "true") return true;
    if (v === "false") return false;
    if (v === "null") return null;
    if (/^-?\d+$/.test(v)) return Number(v);
    return v;
}

function mergeDeep(a: any, b: any): any {
    if (b && typeof b === "object" && !Array.isArray(b) && a && typeof a === "object" && !Array.isArray(a)) {
        const out = { ...a };
        for (const k of Object.keys(b)) out[k] = mergeDeep(a[k], b[k]);
        return out;
    }
    return b === undefined ? a : b;
}

type Flags = { set: string[]; setString: string[]; files: string[]; namespace?: string; createNamespace: boolean; version?: string; reuse: boolean; install: boolean; all: boolean };

function userValues(c: Cluster, f: Flags): any {
    let v: any = {};
    for (const file of f.files) {
        const text = c.files[file];
        if (text === undefined) throw new HelmError(`open ${file}: no such file or directory`);
        v = mergeDeep(v, (yamlParse(text) as any) ?? {});
    }
    for (const s of f.set) for (const kv of s.split(",")) {
        const i = kv.indexOf("=");
        if (i < 1) throw new HelmError(`failed parsing --set data: key "${kv}" has no value`);
        setPath(v, kv.slice(0, i), coerce(kv.slice(i + 1)));
    }
    for (const s of f.setString) for (const kv of s.split(",")) {
        const i = kv.indexOf("=");
        setPath(v, kv.slice(0, i), kv.slice(i + 1));
    }
    return v;
}

function renderChart(chart: Chart, release: string, ns: string, values: any): { manifest: string; notes: string } {
    const ctx = {
        Values: values,
        Release: { Name: release, Namespace: ns, Service: "Helm" },
        Chart: { Name: chart.name, Version: chart.version, AppVersion: chart.appVersion },
    };
    const docs: string[] = [];
    for (const [file, tpl] of Object.entries(chart.templates)) {
        let out: string;
        try {
            out = renderTemplate(tpl, ctx);
        } catch (e) {
            if (e instanceof HelmError) throw new HelmError(`execution error at (${chart.name}/templates/${file}:1:4): ${e.message}`);
            throw e;
        }
        // A template file may hold several documents
        for (const part of out.split(/^---\s*$/m)) if (part.trim()) docs.push(`# Source: ${chart.name}/templates/${file}\n${part.trim()}\n`);
    }
    return { manifest: docs.join("---\n"), notes: chart.notes ? renderTemplate(chart.notes, ctx) : "" };
}

// ---------- applying a manifest to the cluster ----------
const BASE_TIME = Date.UTC(2025, 0, 6, 9, 0, 0);
export function fmtDate(sec: number): string {
    const d = new Date(BASE_TIME + sec * 1000);
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const mons = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const p = (n: number) => String(n).padStart(2, "0");
    return `${days[d.getUTCDay()]} ${mons[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, " ")} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} ${d.getUTCFullYear()}`;
}

function objectsFromManifest(manifest: string, ns: string, rel: string): Obj[] {
    return (parseAll(manifest) as any[]).filter((d) => d && d.kind).map((d) => {
        const o = d as Obj;
        const info = infoFor(o.kind);
        o.metadata = o.metadata ?? ({} as any);
        if (info.namespaced) o.metadata.namespace = o.metadata.namespace ?? ns;
        o.metadata.labels = { ...(o.metadata.labels ?? {}), "app.kubernetes.io/managed-by": "Helm" };
        o.metadata.annotations = { ...(o.metadata.annotations ?? {}), "meta.helm.sh/release-name": rel, "meta.helm.sh/release-namespace": ns };
        return o;
    });
}

function ref(o: Obj) {
    return { kind: o.kind, ns: o.metadata.namespace ?? "", name: o.metadata.name };
}

function writeReleaseSecret(c: Cluster, r: Release) {
    const rev = r.revisions[r.revisions.length - 1];
    // Helm keeps one Secret per revision; older ones are labelled superseded
    for (const s of c.list("Secret", r.namespace).filter((x) => x.metadata.labels?.name === r.name && x.metadata.labels?.owner === "helm")) {
        if (s.metadata.labels!.version !== String(rev.revision)) s.metadata.labels!.status = "superseded";
    }
    c.create({
        apiVersion: "v1",
        kind: "Secret",
        metadata: { name: `sh.helm.release.v1.${r.name}.v${rev.revision}`, namespace: r.namespace, labels: { name: r.name, owner: "helm", status: rev.status, version: String(rev.revision) } } as any,
        type: "helm.sh/release.v1",
        data: { release: btoa(`helm release ${r.name} revision ${rev.revision}`) },
    });
}

function deployManifest(c: Cluster, r: Release, objs: Obj[], previous?: Release["revisions"][number]) {
    for (const o of objs) {
        const info = infoFor(o.kind);
        const existing = c.get(o.kind, o.metadata.namespace, o.metadata.name);
        if (existing && existing.metadata.annotations?.["meta.helm.sh/release-name"] !== r.name) {
            throw new HelmError(
                `Unable to continue with ${previous ? "update" : "install"}: ${o.kind} "${o.metadata.name}" in namespace "${o.metadata.namespace ?? ""}" exists and cannot be imported into the current release: invalid ownership metadata; annotation validation error: key "meta.helm.sh/release-name" must equal "${r.name}": current value is "${existing.metadata.annotations?.["meta.helm.sh/release-name"] ?? ""}"`
            );
        }
        void info;
    }
    for (const o of objs) c.apply(o, o.metadata.namespace);
    if (previous) {
        const keep = new Set(objs.map((o) => `${o.kind}/${o.metadata.namespace ?? ""}/${o.metadata.name}`));
        for (const old of previous.objects) {
            if (!keep.has(`${old.kind}/${old.ns}/${old.name}`)) {
                const o = c.get(old.kind, old.ns || undefined, old.name);
                if (o) c.remove(o);
            }
        }
    }
}

// ---------- command front end ----------
export type HelmOutput = { lines: string[]; ok: boolean; verb: string; release?: string };

function table(rows: string[][]): string[] {
    const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] ?? "").length)));
    return rows.map((r) => r.map((cell, i) => (i === r.length - 1 ? cell : cell.padEnd(w[i] + 3))).join(""));
}

const releaseStatus = (r: Release) => r.revisions[r.revisions.length - 1];
const chartLabel = (r: Release) => `${r.chart}-${r.chartVersion}`;

function findRelease(c: Cluster, name: string, ns: string): Release {
    const r = c.releases.find((x) => x.name === name && x.namespace === ns);
    if (!r) throw new HelmError(`release: not found`);
    return r;
}

export function helm(c: Cluster, pos: string[], flags: Record<string, string[]>, nsDefault: string): HelmOutput {
    const last = (k: string) => flags[k]?.[flags[k].length - 1];
    const f: Flags = {
        set: flags.set ?? [],
        setString: flags["set-string"] ?? [],
        files: flags.filename ?? [],
        namespace: last("namespace"),
        createNamespace: !!flags["create-namespace"],
        version: last("version"),
        reuse: !!flags["reuse-values"],
        install: !!flags.install,
        all: !!flags["all-namespaces"],
    };
    const ns = f.namespace ?? nsDefault;
    const [verb = "", ...rest] = pos;
    const out = (lines: string[]): HelmOutput => ({ lines, ok: true, verb, release: rest[0] });
    try {
        switch (verb) {
            case "version":
                return out(['version.BuildInfo{Version:"v3.15.4", GitCommit:"fa9efb07d9d8debbb4306d72af76a383895aa8c4", GoVersion:"go1.22.6"}']);
            case "repo": {
                const [sub, name, url] = rest;
                if (sub === "add") {
                    if (!name || !url) throw new HelmError("need 2 argument(s): helm repo add [NAME] [URL]");
                    if (!KNOWN_REPOS[url]) throw new HelmError(`looks like "${url}" is not a valid chart repository or cannot be reached: failed to fetch ${url}/index.yaml : 404 Not Found`);
                    c.repos[name] = url;
                    return out([`"${name}" has been added to your repositories`]);
                }
                if (sub === "update") {
                    const names = Object.keys(c.repos);
                    if (names.length === 0) throw new HelmError("no repositories found. You must add one before updating");
                    return out(["Hang tight while we grab the latest from your chart repositories...", ...names.map((n) => `...Successfully got an update from the "${n}" chart repository`), "Update Complete. ⎈Happy Helming!⎈"]);
                }
                if (sub === "list") {
                    const names = Object.keys(c.repos);
                    if (names.length === 0) throw new HelmError("no repositories to show");
                    return out(table([["NAME", "URL"], ...names.map((n) => [n, c.repos[n]])]));
                }
                throw new HelmError("Try: helm repo add | update | list");
            }
            case "search": {
                const kw = (rest[1] ?? "").toLowerCase();
                const rows = Object.entries(c.repos).flatMap(([repo, url]) => (KNOWN_REPOS[url] ?? []).map((n) => ({ repo, ch: CHARTS[n] })));
                const hits = rows.filter((r) => !kw || r.ch.name.includes(kw) || r.ch.description.toLowerCase().includes(kw));
                if (hits.length === 0) return out(["No results found"]);
                return out(table([["NAME", "CHART VERSION", "APP VERSION", "DESCRIPTION"], ...hits.map((r) => [`${r.repo}/${r.ch.name}`, r.ch.version, r.ch.appVersion, r.ch.description])]));
            }
            case "show": {
                const ch = resolveChart(c, rest[1]);
                if (rest[0] === "values") return out(ch.values.trimEnd().split("\n"));
                if (rest[0] === "chart") return out([`name: ${ch.name}`, `version: ${ch.version}`, `appVersion: ${ch.appVersion}`, `description: ${ch.description}`]);
                throw new HelmError("Try: helm show values <chart>");
            }
            case "template":
            case "install":
            case "upgrade": {
                const upgrade = verb === "upgrade";
                const [name, chartRef] = rest;
                if (!name || !chartRef) throw new HelmError(`"helm ${verb}" requires ${verb === "template" ? "at least 1" : "2"} argument${verb === "template" ? "" : "s"}: ${verb === "upgrade" ? "helm upgrade [RELEASE] [CHART]" : `helm ${verb} [NAME] [CHART]`}`);
                const chart = resolveChart(c, chartRef);
                const existing = c.releases.find((r) => r.name === name && r.namespace === ns);
                if (verb === "install" && existing) throw new HelmError(`INSTALLATION FAILED: cannot re-use a name that is still in use`);
                if (upgrade && !existing && !f.install) throw new HelmError(`UPGRADE FAILED: "${name}" has no deployed releases`);
                const prev = existing ? releaseStatus(existing) : undefined;
                const supplied = userValues(c, f);
                const userVals = upgrade && f.reuse && prev ? mergeDeep(prev.values, supplied) : supplied;
                const values = mergeDeep(yamlParse(chart.values) ?? {}, userVals);
                let rendered;
                try {
                    rendered = renderChart(chart, name, ns, values);
                } catch (e) {
                    if (e instanceof HelmError) throw new HelmError(`${verb === "template" ? "" : verb === "upgrade" ? "UPGRADE FAILED: " : "INSTALLATION FAILED: "}${e.message}`);
                    throw e;
                }
                if (verb === "template") return out(["---", ...rendered.manifest.trimEnd().split("\n")]);
                if (!c.namespaceExists(ns)) {
                    if (f.createNamespace) c.create({ apiVersion: "v1", kind: "Namespace", metadata: { name: ns } as any });
                    else throw new HelmError(`${upgrade ? "UPGRADE" : "INSTALLATION"} FAILED: create: failed to create: namespaces "${ns}" not found. Add --create-namespace`);
                }
                const objs = objectsFromManifest(rendered.manifest, ns, name);
                const release: Release = existing ?? { name, namespace: ns, chart: chart.name, chartVersion: chart.version, appVersion: chart.appVersion, revisions: [] };
                try {
                    deployManifest(c, release, objs, prev);
                } catch (e) {
                    if (e instanceof KubeError) throw new HelmError(`${upgrade ? "UPGRADE" : "INSTALLATION"} FAILED: ${e.message}`);
                    throw e;
                }
                if (prev) prev.status = "superseded";
                release.chart = chart.name;
                release.chartVersion = chart.version;
                release.appVersion = chart.appVersion;
                release.revisions.push({
                    revision: (prev?.revision ?? 0) + 1,
                    values: userVals,
                    manifest: rendered.manifest,
                    status: "deployed",
                    updated: c.now,
                    description: prev ? "Upgrade complete" : "Install complete",
                    objects: objs.map(ref),
                });
                if (!existing) c.releases.push(release);
                writeReleaseSecret(c, release);
                const rev = releaseStatus(release);
                return {
                    ...out([
                        `${upgrade ? "Release \"" + name + "\" has been upgraded. Happy Helming!" : ""}`.trim(),
                        `NAME: ${name}`,
                        `LAST DEPLOYED: ${fmtDate(c.now)}`,
                        `NAMESPACE: ${ns}`,
                        `STATUS: deployed`,
                        `REVISION: ${rev.revision}`,
                        `TEST SUITE: None`,
                        ...(rendered.notes ? ["NOTES:", rendered.notes] : []),
                    ].filter((l, i) => i > 0 || l !== "")),
                    release: name,
                };
            }
            case "list":
            case "ls": {
                const rels = c.releases.filter((r) => f.all || r.namespace === ns);
                const rows = rels.map((r) => [r.name, r.namespace, String(releaseStatus(r).revision), fmtDate(releaseStatus(r).updated), releaseStatus(r).status, chartLabel(r), r.appVersion]);
                return out(table([["NAME", "NAMESPACE", "REVISION", "UPDATED", "STATUS", "CHART", "APP VERSION"], ...rows]));
            }
            case "status": {
                const r = findRelease(c, rest[0], ns);
                const rev = releaseStatus(r);
                return out([`NAME: ${r.name}`, `LAST DEPLOYED: ${fmtDate(rev.updated)}`, `NAMESPACE: ${r.namespace}`, `STATUS: ${rev.status}`, `REVISION: ${rev.revision}`, "TEST SUITE: None"]);
            }
            case "history": {
                const r = findRelease(c, rest[0], ns);
                return out(table([["REVISION", "UPDATED", "STATUS", "CHART", "APP VERSION", "DESCRIPTION"], ...r.revisions.map((v) => [String(v.revision), fmtDate(v.updated), v.status, chartLabel(r), r.appVersion, v.description])]));
            }
            case "get": {
                const [what, name] = rest;
                const r = findRelease(c, name, ns);
                const rev = releaseStatus(r);
                if (what === "values") return out(Object.keys(rev.values).length ? ["USER-SUPPLIED VALUES:", ...stringify(rev.values).trimEnd().split("\n")] : ["USER-SUPPLIED VALUES:", "null"]);
                if (what === "manifest") return out(rev.manifest.trimEnd().split("\n"));
                throw new HelmError("Try: helm get values <release>  or  helm get manifest <release>");
            }
            case "rollback": {
                const [name, revStr] = rest;
                const r = findRelease(c, name, ns);
                const cur = releaseStatus(r);
                const target = revStr ? r.revisions.find((v) => v.revision === Number(revStr)) : r.revisions[r.revisions.length - 2];
                if (!target) throw new HelmError(revStr ? `ROLLBACK FAILED: release has no ${revStr}` : "ROLLBACK FAILED: no previous revision to roll back to");
                const objs = objectsFromManifest(target.manifest, ns, name);
                deployManifest(c, r, objs, cur);
                cur.status = "superseded";
                r.revisions.push({ ...clone(target), revision: cur.revision + 1, status: "deployed", updated: c.now, description: `Rollback to ${target.revision}`, objects: objs.map(ref) });
                writeReleaseSecret(c, r);
                return out([`Rollback was a success! Happy Helming!`]);
            }
            case "uninstall":
            case "delete": {
                const r = findRelease(c, rest[0], ns);
                for (const o of releaseStatus(r).objects) {
                    const obj = c.get(o.kind, o.ns || undefined, o.name);
                    if (obj) c.remove(obj);
                }
                for (const s of c.list("Secret", r.namespace).filter((x) => x.metadata.labels?.name === r.name && x.metadata.labels?.owner === "helm")) c.objs = c.objs.filter((x) => x !== s);
                c.releases = c.releases.filter((x) => x !== r);
                return out([`release "${r.name}" uninstalled`]);
            }
            default:
                throw new HelmError(verb ? `unknown command "${verb}" for "helm"` : "The Kubernetes package manager. Try: helm repo add, helm install, helm list, helm upgrade, helm rollback, helm uninstall");
        }
    } catch (e) {
        if (e instanceof HelmError) {
            const msg = e.message.startsWith("release: not found") ? `Error: ${verb === "uninstall" ? "uninstall: " : ""}release: not found` : `Error: ${e.message}`;
            return { lines: [msg], ok: false, verb };
        }
        if (e instanceof KubeError) return { lines: [`Error: ${e.message}`], ok: false, verb };
        throw e;
    }
}

export { deepEqual as _deepEqual };
