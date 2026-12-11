/* eslint-disable @typescript-eslint/no-explicit-any */
// The command line: kubectl (and a few shell friends) on top of the Cluster.

import { parseAll, YamlError } from "@/lib/k8s-sim/yaml";
import type { Cluster } from "./cluster";
import { logLines, type PodRt } from "./kubelet";
import { ClientError, KINDS, KubeError, clone, err, fmtAge, info, infoFor, kindOf, matchSelector, out, parseLabelQuery, unb64, type KindInfo, type Line, type Obj } from "./model";
import { endpointsFor, execIn, httpRequest } from "./net";
import { describe, getTable, iso, jsonpath, resName, toJson, toYaml, topNodes, topPods, view } from "./printers";
import { authorize, forbiddenMessage } from "./rbac";
import { build } from "./builders";

export type ExecResult = { lines: Line[]; ok: boolean; clear?: boolean; openFile?: string; cmd: string };

type Flags = Record<string, string[] | true>;
const VALUE_FLAGS = new Set([
    "n", "namespace", "l", "selector", "o", "output", "f", "filename", "c", "container", "image", "replicas", "port", "target-port", "type", "as", "tail", "from-literal", "e", "env", "labels", "requests", "limits", "restart", "schedule",
    "p", "verb", "resource", "role", "clusterrole", "user", "serviceaccount", "group", "name", "dry-run", "cpu-percent", "min", "max", "rule", "sort-by", "field-selector", "patch", "grace-period", "to-revision", "tcp", "class", "protocol", "H", "header", "completions", "from", "context", "resource-name", "timeout", "revision", "v", "request-timeout",
]);
const SHORT: Record<string, string> = { p: "patch", n: "namespace", l: "selector", o: "output", f: "filename", c: "container", e: "env" };

function parseFlags(tokens: string[], verb: string): { pos: string[]; flags: Flags; rest: string[] } {
    const pos: string[] = [];
    const flags: Flags = {};
    const add = (k: string, v: string | true) => {
        const key = SHORT[k] ?? k;
        if (v === true) flags[key] = true;
        else flags[key] = [...(Array.isArray(flags[key]) ? (flags[key] as string[]) : []), v];
    };
    let i = 0;
    for (; i < tokens.length; i++) {
        const t = tokens[i];
        if (t === "--") {
            i++;
            break;
        }
        if (t.startsWith("--")) {
            const eq = t.indexOf("=");
            const name = eq < 0 ? t.slice(2) : t.slice(2, eq);
            if (eq >= 0) add(name, t.slice(eq + 1));
            else if (VALUE_FLAGS.has(name) && i + 1 < tokens.length) add(name, tokens[++i]);
            else add(name, true);
        } else if (/^-[A-Za-z]/.test(t) && t.length >= 2) {
            const eq = t.indexOf("=");
            const name = t[1];
            if (t.length > 2 && eq < 0 && /^-[itAw]+$/.test(t)) {
                for (const ch of t.slice(1)) add(ch, true);
            } else if (eq > 0) add(name, t.slice(eq + 1));
            else if (name === "p" && verb !== "patch") add("previous", true);
            else if (VALUE_FLAGS.has(name) && i + 1 < tokens.length) add(name, tokens[++i]);
            else if (t.length > 2 && VALUE_FLAGS.has(name)) add(name, t.slice(2));
            else add(name, true);
        } else pos.push(t);
    }
    return { pos, flags, rest: tokens.slice(i) };
}

const flag = (f: Flags, k: string): string | undefined => {
    const v = f[k];
    return Array.isArray(v) ? v[v.length - 1] : undefined;
};
const flagAll = (f: Flags, k: string): string[] => (Array.isArray(f[k]) ? (f[k] as string[]) : []);

function tokenize(line: string): { text: string; op: boolean }[] {
    const toks: { text: string; op: boolean }[] = [];
    let cur = "";
    let has = false;
    let q = "";
    const push = () => {
        if (has) toks.push({ text: cur, op: false });
        cur = "";
        has = false;
    };
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (q) {
            if (ch === q) q = "";
            else cur += ch;
        } else if (ch === '"' || ch === "'") {
            q = ch;
            has = true;
        } else if (/\s/.test(ch)) push();
        else if (ch === "|" || ch === ">") {
            push();
            if (ch === ">" && line[i + 1] === ">") {
                toks.push({ text: ">>", op: true });
                i++;
            } else toks.push({ text: ch, op: true });
        } else {
            cur += ch;
            has = true;
        }
    }
    if (q) throw new ClientError("unterminated quoted string");
    push();
    return toks;
}

const ALL_KINDS = ["Pod", "Service", "DaemonSet", "Deployment", "ReplicaSet", "StatefulSet", "Job", "CronJob", "HorizontalPodAutoscaler"];
const WORKLOADS = ["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Pod", "Job"];

const singular = (o: Obj) => resName(o);

export const HELP = [
    "Commands you can use here (k is short for kubectl):",
    "  kubectl get <type> [name] [-n ns] [-A] [-l key=value] [-o wide|yaml|name|jsonpath=...] [--show-labels]",
    "  kubectl describe <type> <name>        kubectl logs <pod> [-c name] [--previous]",
    "  kubectl apply -f file.yaml            kubectl delete <type> <name> | -l key=value | -f file.yaml",
    "  kubectl run <name> --image=<image> [-- command args]    kubectl create deployment|namespace|configmap|secret|job|cronjob|role|rolebinding ...",
    "  kubectl expose deployment <name> --port=80 [--type=NodePort|LoadBalancer]",
    "  kubectl scale deployment <name> --replicas=3            kubectl set image|env|resources deployment/<name> ...",
    "  kubectl rollout status|history|undo|restart deployment/<name>",
    "  kubectl label|annotate <type> <name> key=value          kubectl taint nodes <node> key=value:NoSchedule",
    "  kubectl cordon|uncordon|drain <node>                    kubectl exec <pod> -- <command>",
    "  kubectl patch <type> <name> -p '{...}'                  kubectl autoscale deployment <name> --cpu-percent=50 --min=1 --max=5",
    "  kubectl top pods|nodes     kubectl auth can-i <verb> <resource> [--as user]     kubectl config set-context --current --namespace=<ns>",
    "  curl <url>        (a request from outside the cluster)     cat / ls / rm <file>     echo text > file     clear",
    "Add --dry-run=client -o yaml to create/run/expose to print YAML instead of creating. Add > file.yaml to save it.",
    "This is a simulation: it follows real Kubernetes rules for what the missions teach, and leaves the rest out.",
];

export class Shell {
    who: string | undefined;
    private cur: { flags: Flags; ns: string; allNs: boolean } = { flags: {}, ns: "default", allNs: false };

    constructor(public c: Cluster) {}

    // ---------- entry point ----------
    exec(raw: string): ExecResult {
        const cmd = raw.trim();
        const fail = (text: string): ExecResult => ({ cmd, ok: false, lines: [err(text)] });
        if (!cmd) return { cmd, ok: true, lines: [] };
        let toks;
        try {
            toks = tokenize(cmd);
        } catch (e) {
            return fail(`syntax error: ${(e as Error).message}`);
        }
        const segments: string[][] = [[]];
        let redirect: { file: string; append: boolean } | undefined;
        for (let i = 0; i < toks.length; i++) {
            const t = toks[i];
            if (t.op && t.text === "|") segments.push([]);
            else if (t.op && (t.text === ">" || t.text === ">>")) {
                const f = toks[i + 1];
                if (!f || f.op) return fail("syntax error near unexpected token `newline'");
                redirect = { file: f.text, append: t.text === ">>" };
                i++;
            } else segments[segments.length - 1].push(t.text);
        }
        const [main, ...pipes] = segments;
        let res: ExecResult;
        try {
            res = this.run(main, cmd);
        } catch (e) {
            res = { cmd, ok: false, lines: [err(this.explain(e))] };
        }
        if (res.ok && pipes.length) res = { ...res, lines: this.pipe(res.lines, pipes) };
        if (redirect && res.ok) {
            const text = res.lines.filter((l) => l.kind === "out").map((l) => l.text).join("\n") + "\n";
            this.c.writeFile(redirect.file, redirect.append ? (this.c.files[redirect.file] ?? "") + text : text);
            res = { ...res, lines: [info(`Saved to ${redirect.file}. Open the Files tab to see or edit it.`)] };
        }
        return res;
    }

    private explain(e: unknown): string {
        if (e instanceof ClientError) return `error: ${e.message}`;
        if (e instanceof YamlError) return `error: error parsing YAML: ${e.message}`;
        if (e instanceof KubeError) {
            if (e.reason === "Forbidden" && e.message.startsWith("Error from server")) return e.message;
            if (e.reason === "Error") return `error: ${e.message}`;
            return `Error from server (${e.reason}): ${e.message}`;
        }
        return `internal error: ${(e as Error).message}`;
    }

    private pipe(lines: Line[], pipes: string[][]): Line[] {
        let cur = lines;
        for (const p of pipes) {
            const [cmd, ...a] = p;
            if (cmd === "grep") {
                const pat = a.filter((x) => !x.startsWith("-"))[0] ?? "";
                const invert = a.includes("-v");
                const ci = a.includes("-i");
                cur = cur.filter((l) => (ci ? l.text.toLowerCase().includes(pat.toLowerCase()) : l.text.includes(pat)) !== invert);
            } else if (cmd === "base64" && (a.includes("-d") || a.includes("--decode"))) cur = cur.map((l) => out(unb64(l.text)));
            else if (cmd === "wc" && a.includes("-l")) cur = [out(String(cur.length))];
            else if (cmd === "head") cur = cur.slice(0, Number(a.find((x) => /^\d+$/.test(x)) ?? a.find((x) => /^-\d+$/.test(x))?.slice(1) ?? 10));
            else if (cmd === "sort") cur = [...cur].sort((x, y) => x.text.localeCompare(y.text));
            else cur = [err(`${cmd}: only grep, base64 -d, wc -l, head and sort work after a pipe here`)];
        }
        return cur;
    }

    private run(argv: string[], cmd: string): ExecResult {
        const ok = (lines: Line[]): ExecResult => ({ cmd, ok: true, lines });
        const [head, ...rest] = argv;
        if (!head) return ok([]);
        switch (head) {
            case "kubectl":
            case "k":
                return ok(this.kubectl(rest));
            case "help":
                return ok(HELP.map((t) => info(t)));
            case "clear":
                return { cmd, ok: true, lines: [], clear: true };
            case "curl":
                return this.curl(rest, cmd);
            case "ls":
                return ok(Object.keys(this.c.files).sort().map(out));
            case "cat": {
                const f = rest.filter((x) => !x.startsWith("-"));
                if (!f.length) throw new ClientError("cat: missing file name");
                const lines: Line[] = [];
                for (const name of f) {
                    const t = this.c.files[name];
                    if (t === undefined) return { cmd, ok: false, lines: [err(`cat: ${name}: No such file or directory`)] };
                    lines.push(...t.replace(/\n$/, "").split("\n").map(out));
                }
                return ok(lines);
            }
            case "rm": {
                const f = rest.filter((x) => !x.startsWith("-"))[0];
                if (!f || this.c.files[f] === undefined) return { cmd, ok: false, lines: [err(`rm: cannot remove '${f ?? ""}': No such file or directory`)] };
                delete this.c.files[f];
                this.c.version++;
                return ok([]);
            }
            case "echo":
                return ok([out(rest.join(" "))]);
            case "nano":
            case "vi":
            case "vim":
                if (!rest[0]) throw new ClientError(`${head}: give a file name, like ${head} web.yaml`);
                if (this.c.files[rest[0]] === undefined) this.c.writeFile(rest[0], "");
                return { cmd, ok: true, lines: [info(`Opening ${rest[0]} in the Files tab.`)], openFile: rest[0] };
            default:
                return { cmd, ok: false, lines: [err(`${head}: command not found. Type help to see what works here.`)] };
        }
    }

    private curl(args: string[], cmd: string): ExecResult {
        const { pos, flags } = parseFlags(args, "curl");
        const url = pos[pos.length - 1];
        if (!url) return { cmd, ok: false, lines: [err("curl: try 'curl <url>' for more information")] };
        const header = [...flagAll(flags, "H"), ...flagAll(flags, "header")].find((h) => /^host:/i.test(h));
        const r = httpRequest(this.c, "curl", { kind: "outside" }, url, header?.replace(/^host:\s*/i, ""));
        this.c.version++;
        return { cmd, ok: r.ok, lines: r.lines };
    }

    // ---------- kubectl ----------
    private kubectl(args: string[]): Line[] {
        const verb = args.find((a) => !a.startsWith("-")) ?? "";
        const idx = args.indexOf(verb);
        const { pos, flags, rest } = parseFlags([...args.slice(0, idx), ...args.slice(idx + 1)], verb);
        this.who = flag(flags, "as");
        const ns = flag(flags, "namespace") ?? this.c.currentNamespace;
        this.cur = { flags, ns, allNs: flags.A === true || flags["all-namespaces"] === true };
        const nsObj = this.c.find("Namespace", ns);
        void nsObj;
        switch (verb) {
            case "":
                return [info("kubectl controls the cluster. Type help for the commands that work here.")];
            case "get":
                return this.get(pos);
            case "describe":
                return this.describeCmd(pos);
            case "apply":
            case "create":
                return flag(flags, "filename") !== undefined ? this.applyFile(verb, flag(flags, "filename")!) : verb === "apply" ? this.fail("must specify one of -f and -k") : this.createNew(pos, rest);
            case "run":
                return this.createNew(["run", ...pos], rest, true);
            case "expose":
                return this.createNew(["expose", ...pos], rest, true);
            case "delete":
                return this.del(pos);
            case "scale":
                return this.scale(pos);
            case "set":
                return this.setCmd(pos);
            case "rollout":
                return this.rollout(pos);
            case "label":
            case "annotate":
                return this.labelCmd(verb, pos);
            case "taint":
                return this.taint(pos);
            case "cordon":
            case "uncordon":
                return this.cordon(verb, pos);
            case "drain":
                return this.drain(pos);
            case "logs":
                return this.logs(pos);
            case "exec":
                return this.exec_(pos, rest);
            case "top":
                return this.top(pos);
            case "patch":
                return this.patch(pos);
            case "autoscale":
                return this.autoscale(pos);
            case "auth":
                return this.auth(pos);
            case "config":
                return this.config(pos);
            case "events":
                return this.get(["events"]);
            case "version":
                return [out("Client Version: v1.31.0"), out("Kustomize Version: v5.4.2"), out("Server Version: v1.31.0")];
            case "cluster-info":
                return [out("Kubernetes control plane is running at https://127.0.0.1:6443"), out("CoreDNS is running at https://127.0.0.1:6443/api/v1/namespaces/kube-system/services/kube-dns:dns/proxy")];
            case "api-resources":
                return [out("NAME".padEnd(28) + "SHORTNAMES".padEnd(12) + "NAMESPACED   KIND"), ...KINDS.map((k) => out(k.plural.padEnd(28) + k.short.join(",").padEnd(12) + String(k.namespaced).padEnd(13) + k.kind))];
            case "edit":
                return this.fail("kubectl edit needs a text editor. Here, use kubectl patch, kubectl set, or edit the file in the Files tab and run kubectl apply -f.");
            case "port-forward":
            case "proxy":
                return this.fail(`kubectl ${verb} opens a tunnel to your computer, which this simulator cannot do. Use kubectl exec ... -- curl ... or curl from outside instead.`);
            default:
                return this.fail(`unknown command "${verb}" for "kubectl". Type help to see the commands that work here.`);
        }
    }

    private fail(msg: string): never {
        throw new ClientError(msg);
    }

    private can(verb: string, resource: string, ns?: string, name?: string) {
        if (!authorize(this.c, this.who, verb, resource, ns, name)) throw new KubeError(forbiddenMessage(this.who, verb, resource, ns, name), "Forbidden");
    }

    // ---------- finding things ----------
    private kindArg(word: string): KindInfo {
        const k = kindOf(word);
        if (!k) this.fail(`the server doesn't have a resource type "${word}"`);
        return k;
    }

    /** `pods`, `pod web`, `pod/web`, `deploy,svc`, `all` */
    private targets(pos: string[]): { kinds: KindInfo[]; names: string[]; multi: boolean } {
        if (!pos.length) this.fail("You must specify the type of resource to get. Use \"kubectl api-resources\" for a complete list of supported resources.");
        const first = pos[0];
        if (first.includes("/") && !first.includes(",")) {
            const kinds: KindInfo[] = [];
            const names: string[] = [];
            for (const p of pos) {
                const [k, n] = p.split("/");
                kinds.push(this.kindArg(k));
                names.push(n);
            }
            return { kinds: [kinds[0]], names, multi: false };
        }
        const words = first.split(",");
        const kinds = words.flatMap((w) => (w === "all" ? ALL_KINDS.map((k) => infoFor(k)) : [this.kindArg(w)]));
        return { kinds, names: pos.slice(1), multi: kinds.length > 1 };
    }

    private nsOf(k: KindInfo): string | undefined {
        return k.namespaced ? (this.cur.allNs ? undefined : this.cur.ns) : undefined;
    }

    private pseudo(kind: string, ns: string | undefined): Obj[] {
        if (kind === "Endpoints") {
            return this.c.list("Service", ns).map((s) => ({ apiVersion: "v1", kind: "Endpoints", metadata: { ...s.metadata, ownerReferences: undefined }, subsets: this.subsets(s) }) as Obj);
        }
        return this.c.list(kind, ns);
    }

    private subsets(s: Obj) {
        const eps = (s.spec.ports ?? []).map((_: any, i: number) => endpointsFor(this.c, s, i).ready);
        const addresses = (eps[0] ?? []).map((e: any) => ({ ip: e.ip, nodeName: e.pod.spec.nodeName, targetRef: { kind: "Pod", name: e.pod.metadata.name, namespace: e.pod.metadata.namespace } }));
        return addresses.length ? [{ addresses, ports: s.spec.ports.map((p: any, i: number) => ({ port: eps[i]?.[0]?.port ?? p.targetPort, protocol: p.protocol, name: p.name })) }] : [];
    }

    private select(k: KindInfo, names: string[], extra = true): Obj[] {
        const ns = this.nsOf(k);
        let list = this.pseudo(k.kind, ns);
        if (names.length) {
            const found: Obj[] = [];
            for (const n of names) {
                const o = list.find((x) => x.metadata.name === n);
                if (!o) throw new KubeError(`${k.plural}${this.groupSuffix(k)} "${n}" not found`, "NotFound");
                found.push(o);
            }
            list = found;
        }
        const sel = flag(this.cur.flags, "selector");
        if (extra && sel) {
            const test = parseLabelQuery(sel);
            list = list.filter((o) => test(o.metadata.labels ?? {}));
        }
        const fs = flag(this.cur.flags, "field-selector");
        if (extra && fs) {
            list = list.filter((o) =>
                fs.split(",").every((term) => {
                    const [k2, v] = term.split("=");
                    const got = k2 === "status.phase" ? o.status?.phase : k2 === "spec.nodeName" ? o.spec?.nodeName : k2 === "metadata.name" ? o.metadata.name : undefined;
                    return got === v;
                }),
            );
        }
        return list;
    }

    private groupSuffix(k: KindInfo) {
        return k.apiVersion.includes("/") ? "." + k.apiVersion.split("/")[0] : "";
    }

    // ---------- get / describe ----------
    private get(pos: string[]): Line[] {
        const t = this.targets(pos);
        const f = this.cur.flags;
        const o = flag(f, "output");
        const lines: Line[] = [];
        const all: Obj[] = [];
        for (const k of t.kinds) {
            if (k.kind === "Event") {
                const evs = this.c.events.filter((e) => this.cur.allNs || e.ns === this.cur.ns).sort((a, b) => a.last - b.last);
                if (!evs.length) lines.push(out(`No resources found in ${this.cur.ns} namespace.`));
                else lines.push(...getEventTable(this.c, evs));
                continue;
            }
            this.can(t.names.length === 1 ? "get" : "list", k.plural, this.nsOf(k), t.names[0]);
            const list = this.select(k, t.names);
            all.push(...list);
            if (o && o !== "wide" && o !== "name") continue;
            if (!list.length) {
                lines.push(out(k.namespaced && !this.cur.allNs ? `No resources found in ${this.cur.ns} namespace.` : "No resources found"));
                continue;
            }
            if (o === "name") lines.push(...list.map((x) => out(resName(x))));
            else {
                if (lines.length) lines.push(out(""));
                lines.push(...getTable(this.c, k.kind, list, { wide: o === "wide", allNs: this.cur.allNs && k.namespaced, labels: f["show-labels"] === true, prefix: t.multi }));
            }
        }
        if (o && o !== "wide" && o !== "name") {
            const single = t.names.length === 1 && !t.multi;
            const doc = single ? all[0] : { apiVersion: "v1", kind: "List", items: all };
            if (o === "yaml") return toYaml(doc).trimEnd().split("\n").map(out);
            if (o === "json") return toJson(doc).split("\n").map(out);
            if (o.startsWith("jsonpath=")) return jsonpath(view(doc), o.slice(9).replace(/^'|'$/g, "")).split("\n").map(out);
            this.fail(`unable to match a printer suitable for the output format "${o}", allowed formats are: json,yaml,name,wide,jsonpath`);
        }
        return lines;
    }

    private describeCmd(pos: string[]): Line[] {
        const t = this.targets(pos);
        const lines: Line[] = [];
        for (const k of t.kinds) {
            this.can("get", k.plural, this.nsOf(k), t.names[0]);
            const list = this.select(k, t.names);
            if (!list.length) return [out(`No resources found in ${this.cur.ns} namespace.`)];
            for (const o of list) {
                if (lines.length) lines.push(out(""), out("---"), out(""));
                lines.push(...describe(this.c, o));
            }
        }
        return lines;
    }

    // ---------- apply / create from files and shortcuts ----------
    private readFile(name: string): Obj[] {
        const text = this.c.files[name];
        if (text === undefined) this.fail(`the path "${name}" does not exist`);
        let docs: unknown[];
        try {
            docs = parseAll(text);
        } catch (e) {
            this.fail(`error parsing ${name}: error converting YAML to JSON: ${(e as Error).message}`);
        }
        const objs: Obj[] = [];
        for (const d of docs) {
            if (d === null || typeof d !== "object" || Array.isArray(d)) this.fail(`error: error validating "${name}": error validating data: invalid object to validate`);
            const o = d as any;
            if (o.kind === "List" && Array.isArray(o.items)) objs.push(...o.items);
            else objs.push(o);
        }
        return objs;
    }

    private applyFile(verb: "apply" | "create", file: string): Line[] {
        const objs = this.readFile(file);
        if (!objs.length) this.fail(`no objects passed to ${verb}`);
        const lines: Line[] = [];
        let bad = false;
        for (const raw of objs) {
            const miss = [!raw.apiVersion && "apiVersion not set", !raw.kind && "kind not set"].filter(Boolean);
            if (miss.length) {
                lines.push(err(`error: error validating "${file}": error validating data: [${miss.join(", ")}]; if you choose to ignore these errors, turn validation off with --validate=false`));
                bad = true;
                continue;
            }
            const k = KINDS.find((x) => x.kind === raw.kind);
            if (!k || k.kind === "Event" || k.kind === "Endpoints" || k.apiVersion !== raw.apiVersion) {
                lines.push(err(`error: resource mapping not found for name: "${raw.metadata?.name ?? ""}" namespace: "${raw.metadata?.namespace ?? ""}" from "${file}": no matches for kind "${raw.kind}" in version "${raw.apiVersion}"`), err("ensure CRDs are installed first"));
                bad = true;
                continue;
            }
            raw.metadata = raw.metadata ?? {};
            if (k.namespaced && !raw.metadata.namespace) raw.metadata.namespace = this.cur.ns;
            let creating = true;
            try {
                const ns = k.namespaced ? raw.metadata.namespace : undefined;
                const existing = this.c.find(raw.kind, raw.metadata.name, ns);
                creating = !(verb === "apply" && existing);
                if (verb === "apply" && existing) {
                    this.can("patch", k.plural, ns, raw.metadata.name);
                    const res = this.c.replace(existing, raw);
                    lines.push(out(`${singular(existing)} ${res}`));
                } else {
                    this.can("create", k.plural, ns);
                    const o = this.c.create(raw);
                    lines.push(out(`${singular(o)} created`));
                }
            } catch (e) {
                const msg = this.explain(e);
                lines.push(err(msg.replace(/^Error from server \((\w+)\):/, `Error from server ($1): error when ${creating ? "creating" : "applying patch to"} "${file}":`)));
                bad = true;
            }
        }
        this.c.version++;
        if (bad && !lines.some((l) => l.kind === "out")) return lines;
        return lines;
    }

    private createNew(pos: string[], rest: string[], shortcut = false): Line[] {
        void shortcut;
        const f = this.cur.flags;
        const made = build(this.c, pos, rest, f, this.cur.ns);
        const dry = flag(f, "dry-run");
        const o = flag(f, "output");
        for (const raw of made.objs) {
            const k = infoFor(raw.kind);
            if (k.namespaced && !raw.metadata.namespace) raw.metadata.namespace = this.cur.ns;
        }
        if (dry === "client" || dry === "server" || f["dry-run"] === true) {
            if (o === "yaml" || o === "json") {
                const shown = made.objs.map((x) => {
                    const y: any = clone(x);
                    y.metadata = { creationTimestamp: null, ...y.metadata };
                    delete y.metadata.namespace;
                    y.status = y.status ?? {};
                    return y;
                });
                return (o === "yaml" ? shown.map((x) => toYaml(x)).join("---\n") : toJson(shown[0])).trimEnd().split("\n").map(out);
            }
            return made.objs.map((x) => out(`${singular(x)} created (dry run)`));
        }
        const lines: Line[] = [];
        for (const raw of made.objs) {
            const k = infoFor(raw.kind);
            this.can("create", k.plural, k.namespaced ? raw.metadata.namespace : undefined);
            if (made.ephemeral) continue;
            const created = this.c.create(raw);
            lines.push(out(made.message?.(created) ?? `${singular(created)} created`));
        }
        if (made.ephemeral) return made.ephemeral(this);
        this.c.version++;
        return lines;
    }

    /** Run a command in a throwaway pod (kubectl run --rm -it) */
    runEphemeral(ns: string, image: string, argv: string[]): Line[] {
        const fake: Obj = {
            apiVersion: "v1",
            kind: "Pod",
            metadata: { name: "tmp", namespace: ns, uid: "tmp", creationTimestamp: this.c.now },
            spec: { nodeName: "worker-1", containers: [{ name: "tmp", image }] },
            status: { podIP: "10.244.0.250" },
            _rt: { c: { tmp: { phase: "running", env: {}, tl: null, app: null, logs: [], startedAt: this.c.now } }, empty: {}, boundAt: 0 },
        } as any;
        const r = execIn(this.c, fake, "tmp", argv);
        return [...r.lines, out(`pod "tmp" deleted`)];
    }

    // ---------- delete ----------
    private del(pos: string[]): Line[] {
        const f = this.cur.flags;
        const file = flag(f, "filename");
        const force = f.force === true || flag(f, "grace-period") === "0";
        const lines: Line[] = [];
        const targets: { k: KindInfo; o: Obj }[] = [];
        if (file) {
            for (const raw of this.readFile(file)) {
                const k = KINDS.find((x) => x.kind === raw.kind);
                if (!k) this.fail(`no matches for kind "${raw.kind}"`);
                const o = this.c.find(raw.kind, raw.metadata.name, raw.metadata.namespace ?? this.cur.ns);
                if (!o) lines.push(err(`Error from server (NotFound): ${k.plural}${this.groupSuffix(k)} "${raw.metadata.name}" not found`));
                else targets.push({ k, o });
            }
        } else {
            const t = this.targets(pos);
            const all = f.all === true;
            if (!t.names.length && !all && !flag(f, "selector")) this.fail("resource(s) were provided, but no name was specified");
            for (const k of t.kinds) {
                for (const o of this.select(k, all || flag(f, "selector") ? [] : t.names)) targets.push({ k, o });
            }
            if (!targets.length) return [out(`No resources found in ${this.cur.ns} namespace.`)];
        }
        for (const { k, o } of targets) {
            this.can("delete", k.plural, o.metadata.namespace, o.metadata.name);
            if (o.kind === "Namespace" && ["default", "kube-system", "kube-public"].includes(o.metadata.name)) {
                lines.push(err(`Error from server (Forbidden): namespaces "${o.metadata.name}" is forbidden: this namespace may not be deleted`));
                continue;
            }
            this.c.remove(o, { force });
            lines.push(out(`${o.kind.toLowerCase()}${this.groupSuffix(k)} "${o.metadata.name}" ${force && o.kind === "Pod" ? "force deleted" : "deleted"}`));
        }
        return lines;
    }

    // ---------- changing things ----------
    private one(pos: string[], kinds?: string[]): { k: KindInfo; o: Obj } {
        const t = this.targets(pos);
        const k = t.kinds[0];
        if (kinds && !kinds.includes(k.kind)) this.fail(`cannot do that to ${k.plural}`);
        if (!t.names.length) this.fail(`resource name may not be empty`);
        const o = this.select(k, [t.names[0]], false)[0];
        return { k, o };
    }

    private change(o: Obj, fn: (copy: Obj) => void, verb = "patch"): "configured" | "unchanged" {
        const k = infoFor(o.kind);
        this.can(verb, k.plural, o.metadata.namespace, o.metadata.name);
        const copy = clone(o);
        fn(copy);
        const r = this.c.replace(o, copy);
        this.c.version++;
        return r;
    }

    private scale(pos: string[]): Line[] {
        const n = flag(this.cur.flags, "replicas");
        if (n === undefined) this.fail("required flag(s) \"replicas\" not set");
        const num = Number(n);
        if (!Number.isInteger(num) || num < 0) this.fail(`invalid replicas value "${n}"`);
        const { o } = this.one(pos, ["Deployment", "ReplicaSet", "StatefulSet"]);
        this.change(o, (x) => {
            x.spec.replicas = num;
        });
        this.c.count("scaled");
        return [out(`${singular(o)} scaled`)];
    }

    private setCmd(pos: string[]): Line[] {
        const [what, ...rest] = pos;
        const f = this.cur.flags;
        if (what === "image") {
            const { o } = this.one(rest.slice(0, 1), WORKLOADS);
            const pairs = rest.slice(1).filter((x) => x.includes("="));
            if (!pairs.length) this.fail("at least one image update is required");
            const podSpec = (x: Obj) => (x.kind === "Pod" ? x.spec : x.spec.template.spec);
            for (const pr of pairs) {
                const [cn] = pr.split("=");
                if (cn !== "*" && !podSpec(o).containers.some((x: any) => x.name === cn)) this.fail(`unable to find container named "${cn}"`);
            }
            this.change(o, (x) => {
                for (const pr of pairs) {
                    const [cn, img] = [pr.slice(0, pr.indexOf("=")), pr.slice(pr.indexOf("=") + 1)];
                    for (const cd of podSpec(x).containers) if (cn === "*" || cd.name === cn) cd.image = img;
                }
            });
            this.c.count("setImage");
            return [out(`${singular(o)} image updated`)];
        }
        if (what === "env") {
            const { o } = this.one(rest.slice(0, 1), WORKLOADS);
            const pairs = rest.slice(1).filter((x) => /^[A-Za-z_][\w.-]*(=|-$)/.test(x));
            const from = flag(f, "from");
            this.change(o, (x) => {
                const cds = (x.kind === "Pod" ? x.spec : x.spec.template.spec).containers;
                const target = flag(f, "container") ? cds.filter((cd: any) => cd.name === flag(f, "container")) : cds;
                for (const cd of target) {
                    cd.env = cd.env ?? [];
                    for (const pr of pairs) {
                        if (pr.endsWith("-")) cd.env = cd.env.filter((e: any) => e.name !== pr.slice(0, -1));
                        else {
                            const [k, ...v] = pr.split("=");
                            cd.env = [...cd.env.filter((e: any) => e.name !== k), { name: k, value: v.join("=") }];
                        }
                    }
                    if (from) {
                        const [fk, fn] = from.split("/");
                        cd.envFrom = [...(cd.envFrom ?? []), fk.startsWith("secret") ? { secretRef: { name: fn } } : { configMapRef: { name: fn } }];
                    }
                }
            });
            return [out(`${singular(o)} env updated`)];
        }
        if (what === "resources") {
            const { o } = this.one(rest.slice(0, 1), WORKLOADS);
            const parse = (s?: string) => (s ? Object.fromEntries(s.split(",").map((p) => p.split("="))) : undefined);
            const lim = parse(flag(f, "limits"));
            const req = parse(flag(f, "requests"));
            if (!lim && !req) this.fail("you must specify an update to requests or limits (in the form of --requests/--limits)");
            this.change(o, (x) => {
                for (const cd of (x.kind === "Pod" ? x.spec : x.spec.template.spec).containers) {
                    if (flag(f, "container") && cd.name !== flag(f, "container")) continue;
                    cd.resources = cd.resources ?? {};
                    if (lim) cd.resources.limits = { ...(cd.resources.limits ?? {}), ...lim };
                    if (req) cd.resources.requests = { ...(cd.resources.requests ?? {}), ...req };
                }
            });
            return [out(`${singular(o)} resource requirements updated`)];
        }
        return this.fail(`unknown "set" subcommand "${what ?? ""}". Try: set image, set env, set resources`);
    }

    private patch(pos: string[]): Line[] {
        const text = flag(this.cur.flags, "patch");
        if (!text) this.fail("must specify --patch or --patch-file");
        let p: any;
        try {
            p = JSON.parse(text);
        } catch {
            this.fail(`unable to parse "${text}": invalid JSON. Use single quotes around the JSON, like -p '{"spec":{"replicas":3}}'`);
        }
        const merge = flag(this.cur.flags, "type") === "merge";
        const { o } = this.one(pos);
        const r = this.change(o, (x) => {
            const patched = smp(x, p, merge);
            Object.assign(x, patched);
        });
        return [out(`${singular(o)} ${r === "unchanged" ? "patched (no change)" : "patched"}`)];
    }

    private rollout(pos: string[]): Line[] {
        const [sub, ...rest] = pos;
        const { o } = this.one(rest, ["Deployment", "StatefulSet", "DaemonSet"]);
        const c = this.c;
        if (sub === "restart") {
            this.change(o, (x) => {
                x.spec.template.metadata = x.spec.template.metadata ?? {};
                x.spec.template.metadata.annotations = { ...(x.spec.template.metadata.annotations ?? {}), "kubectl.kubernetes.io/restartedAt": iso(c.now) };
            });
            return [out(`${singular(o)} restarted`)];
        }
        if (o.kind !== "Deployment" && sub !== "status") this.fail(`rollout ${sub} works on deployments in this game`);
        const rss = c.list("ReplicaSet", o.metadata.namespace).filter((r) => r.metadata.ownerReferences?.some((x) => x.uid === o.metadata.uid));
        const rev = (r: Obj) => Number(r.metadata.annotations?.["deployment.kubernetes.io/revision"] ?? 0);
        if (sub === "status") {
            if (o.kind === "StatefulSet" || o.kind === "DaemonSet") {
                const ready = o.kind === "StatefulSet" ? (o.status?.readyReplicas ?? 0) : (o.status?.numberReady ?? 0);
                const want = o.kind === "StatefulSet" ? o.spec.replicas : (o.status?.desiredNumberScheduled ?? 0);
                return [out(ready === want ? `${o.kind === "StatefulSet" ? "statefulset rolling update complete" : `daemon set "${o.metadata.name}" successfully rolled out`}` : `Waiting for ${o.kind.toLowerCase()} rollout to finish: ${ready} of ${want} updated pods are ready...`)];
            }
            const st = o.status ?? {};
            if (o._complete) return [out(`deployment "${o.metadata.name}" successfully rolled out`)];
            if (st.conditions?.some((x: any) => x.reason === "ProgressDeadlineExceeded")) throw new ClientError(`deployment "${o.metadata.name}" exceeded its progress deadline`);
            const want = o.spec.replicas;
            const msg =
                (st.updatedReplicas ?? 0) < want
                    ? `${st.updatedReplicas ?? 0} out of ${want} new replicas have been updated...`
                    : (st.replicas ?? 0) > (st.updatedReplicas ?? 0)
                      ? `${(st.replicas ?? 0) - (st.updatedReplicas ?? 0)} old replicas are pending termination...`
                      : `${st.availableReplicas ?? 0} of ${st.updatedReplicas ?? 0} updated replicas are available...`;
            return [out(`Waiting for deployment "${o.metadata.name}" rollout to finish: ${msg}`), info("(The real command waits until it is done. Here it answers at once. Run it again to see progress.)")];
        }
        if (sub === "history") {
            const list = rss.filter((r) => rev(r) > 0).sort((a, b) => rev(a) - rev(b));
            return [out(`${singular(o)} `), ...[["REVISION", "CHANGE-CAUSE"], ...list.map((r) => [String(rev(r)), r.metadata.annotations?.["kubernetes.io/change-cause"] ?? "<none>"])].map((r) => out(r[0].padEnd(10) + r[1]))];
        }
        if (sub === "undo") {
            const to = flag(this.cur.flags, "to-revision");
            const sorted = rss.filter((r) => rev(r) > 0).sort((a, b) => rev(b) - rev(a));
            const target = to ? sorted.find((r) => rev(r) === Number(to)) : sorted[1];
            if (!target) this.fail(to ? `unable to find specified revision ${to} in history` : `no rollout history found for deployment "${o.metadata.name}"`);
            this.change(o, (x) => {
                const tpl = clone(target.spec.template);
                delete tpl.metadata.labels["pod-template-hash"];
                x.spec.template = tpl;
            });
            c.count("rollbacks");
            return [out(`${singular(o)} rolled back`)];
        }
        return this.fail(`unknown rollout subcommand "${sub ?? ""}". Try: status, history, undo, restart`);
    }

    private labelCmd(verb: "label" | "annotate", pos: string[]): Line[] {
        const f = this.cur.flags;
        const isKv = (x: string) => /^[\w./-]+=/.test(x) || /^[\w./-]+-$/.test(x);
        const first = pos[0]?.includes("/") ? [pos[0]] : pos.slice(0, 1);
        const nameTokens = pos.slice(first.length).filter((x) => !isKv(x));
        const kvs = pos.slice(first.length).filter(isKv);
        if (!kvs.length) this.fail(`at least one ${verb} update is required`);
        const t = this.targets([...first, ...nameTokens]);
        const k = t.kinds[0];
        const list = this.select(k, t.names, true).filter(() => true);
        const targets = f.all === true || flag(f, "selector") ? list : t.names.length ? list : this.fail("one or more resources must be specified as <resource> <name> or <resource>/<name>");
        const lines: Line[] = [];
        for (const o of targets) {
            this.can("patch", k.plural, o.metadata.namespace, o.metadata.name);
            const key = verb === "label" ? "labels" : "annotations";
            const m: Record<string, string> = { ...(o.metadata[key] ?? {}) };
            for (const kv of kvs) {
                if (kv.endsWith("-") && !kv.includes("=")) delete m[kv.slice(0, -1)];
                else {
                    const [name, ...v] = kv.split("=");
                    if (name in m && m[name] !== v.join("=") && f.overwrite !== true) this.fail(`'${name}' already has a value (${m[name]}), and --overwrite is false`);
                    m[name] = v.join("=");
                }
            }
            o.metadata[key] = m;
            this.c.version++;
            this.c.count(verb);
            lines.push(out(`${singular(o)} ${verb}ed`));
        }
        return lines;
    }

    private taint(pos: string[]): Line[] {
        const [kind, name, ...specs] = pos;
        if (!kind || !name || !specs.length) this.fail("at least one taint update is required: kubectl taint nodes <node> key=value:NoSchedule");
        const k = this.kindArg(kind);
        if (k.kind !== "Node") this.fail("taints work on nodes");
        const node = this.c.find("Node", name);
        if (!node) throw new KubeError(`nodes "${name}" not found`, "NotFound");
        this.can("patch", "nodes", undefined, name);
        let removed = false;
        for (const s of specs) {
            const del = s.endsWith("-");
            const body = del ? s.slice(0, -1) : s;
            const [kv, effect] = body.split(":");
            const [key, value] = kv.split("=");
            if (!del && !["NoSchedule", "PreferNoSchedule", "NoExecute"].includes(effect ?? "")) this.fail(`invalid taint effect: ${effect ?? ""}, unsupported taint effect`);
            const taints: any[] = node.spec.taints ?? [];
            if (del) {
                const left = taints.filter((t) => !(t.key === key && (!effect || t.effect === effect)));
                if (left.length === taints.length) this.fail(`taint "${body}" not found`);
                node.spec.taints = left;
                removed = true;
            } else {
                if (taints.some((t) => t.key === key && t.effect === effect) && this.cur.flags.overwrite !== true) this.fail(`node ${name} already has ${key} taint(s) with same effect(s) and --overwrite is false`);
                node.spec.taints = [...taints.filter((t) => !(t.key === key && t.effect === effect)), { key, ...(value !== undefined ? { value } : {}), effect }];
            }
        }
        this.c.version++;
        this.c.count("taint");
        return [out(`node/${name} ${removed ? "untainted" : "tainted"}`)];
    }

    private cordon(verb: string, pos: string[]): Line[] {
        const name = pos.find((p) => p !== "node" && p !== "nodes") ?? pos[0];
        const node = name ? this.c.find("Node", name.replace(/^nodes?\//, "")) : undefined;
        if (!node) throw new KubeError(`nodes "${name ?? ""}" not found`, "NotFound");
        this.can("patch", "nodes", undefined, node.metadata.name);
        node.spec.unschedulable = verb === "cordon" ? true : undefined;
        this.c.version++;
        this.c.count(verb);
        return [out(`node/${node.metadata.name} ${verb === "cordon" ? "cordoned" : "uncordoned"}`)];
    }

    private drain(pos: string[]): Line[] {
        const name = pos.find((p) => p !== "node" && p !== "nodes") ?? "";
        const node = this.c.find("Node", name.replace(/^nodes?\//, ""));
        if (!node) throw new KubeError(`nodes "${name}" not found`, "NotFound");
        const f = this.cur.flags;
        const pods = this.c.livePods().filter((p) => p.spec.nodeName === node.metadata.name);
        const ds = pods.filter((p) => p.metadata.ownerReferences?.some((r) => r.kind === "DaemonSet" && r.controller));
        const bare = pods.filter((p) => !p.metadata.ownerReferences?.length);
        node.spec.unschedulable = true;
        const lines: Line[] = [out(`node/${node.metadata.name} cordoned`)];
        if (ds.length && f["ignore-daemonsets"] !== true) {
            throw new ClientError(`cannot delete DaemonSet-managed Pods (use --ignore-daemonsets to ignore): ${ds.map((p) => `${p.metadata.namespace}/${p.metadata.name}`).join(", ")}`);
        }
        if (bare.length && f.force !== true) throw new ClientError(`cannot delete cannot delete Pods that declare no controller (use --force to override): ${bare.map((p) => `${p.metadata.namespace}/${p.metadata.name}`).join(", ")}`);
        if (ds.length) lines.push(err(`Warning: ignoring DaemonSet-managed Pods: ${ds.map((p) => `${p.metadata.namespace}/${p.metadata.name}`).join(", ")}`));
        for (const p of pods.filter((x) => !ds.includes(x))) {
            this.c.remove(p);
            lines.push(out(`evicting pod ${p.metadata.namespace}/${p.metadata.name}`));
        }
        lines.push(out(`node/${node.metadata.name} drained`));
        this.c.count("drain");
        this.c.version++;
        return lines;
    }

    private autoscale(pos: string[]): Line[] {
        const f = this.cur.flags;
        const { o } = this.one(pos, ["Deployment", "StatefulSet", "ReplicaSet"]);
        const max = Number(flag(f, "max"));
        if (!max) this.fail("required flag(s) \"max\" not set");
        const cpu = flag(f, "cpu-percent");
        const hpa: any = {
            apiVersion: "autoscaling/v2",
            kind: "HorizontalPodAutoscaler",
            metadata: { name: flag(f, "name") ?? o.metadata.name, namespace: o.metadata.namespace },
            spec: { scaleTargetRef: { apiVersion: o.apiVersion, kind: o.kind, name: o.metadata.name }, minReplicas: Number(flag(f, "min") ?? 1), maxReplicas: max, metrics: cpu ? [{ type: "Resource", resource: { name: "cpu", target: { type: "Utilization", averageUtilization: Number(cpu) } } }] : [] },
        };
        this.can("create", "horizontalpodautoscalers", o.metadata.namespace);
        const made = this.c.create(hpa);
        return [out(`${singular(made)} autoscaled`)];
    }

    // ---------- looking inside ----------
    private podArg(pos: string[], flagsC?: string): { pod: Obj } {
        const first = pos[0];
        if (!first) this.fail("expected 'logs [-f] [-p] (POD | TYPE/NAME) [-c CONTAINER]'.\nPOD or TYPE/NAME is a required argument for the logs command");
        void flagsC;
        const [kw, nm] = first.includes("/") ? first.split("/") : ["pod", first];
        const k = this.kindArg(kw);
        if (k.kind === "Pod") {
            const pod = this.c.find("Pod", nm, this.cur.ns);
            if (!pod) throw new KubeError(`pods "${nm}" not found`, "NotFound");
            return { pod };
        }
        const owner = this.c.find(k.kind, nm, this.cur.ns);
        if (!owner) throw new KubeError(`${k.plural}${this.groupSuffix(k)} "${nm}" not found`, "NotFound");
        const sel = owner.spec.selector;
        const pod = this.c.livePods(this.cur.ns).find((p) => matchSelector(sel, p.metadata.labels ?? {}) && p.status?.phase === "Running") ?? this.c.livePods(this.cur.ns).find((p) => matchSelector(sel, p.metadata.labels ?? {}));
        if (!pod) this.fail(`no pods found for ${first}`);
        return { pod };
    }

    private logs(pos: string[]): Line[] {
        const f = this.cur.flags;
        const sel = flag(f, "selector");
        let pod: Obj;
        if (sel && !pos.length) {
            const test = parseLabelQuery(sel);
            const p = this.c.livePods(this.cur.ns).find((x) => test(x.metadata.labels ?? {}));
            if (!p) return [out(`No resources found in ${this.cur.ns} namespace.`)];
            pod = p;
        } else pod = this.podArg(pos).pod;
        this.can("get", "pods/log", pod.metadata.namespace, pod.metadata.name);
        const cname = flag(f, "container") ?? pod.spec.containers[0].name;
        if (!pod.spec.containers.some((x: any) => x.name === cname)) throw new KubeError(`container ${cname} is not valid for pod ${pod.metadata.name}`, "BadRequest");
        const cs = (pod._rt as PodRt | undefined)?.c[cname];
        if (!cs || !cs.everStarted) {
            throw new KubeError(`container "${cname}" in pod "${pod.metadata.name}" is waiting to start: ${cs?.reason ?? (pod.spec.nodeName ? "ContainerCreating" : "PodInitializing")}`, "BadRequest");
        }
        if (f.previous === true) {
            if (!cs.prevLogs.length && cs.restarts === 0) throw new KubeError(`previous terminated container "${cname}" in pod "${pod.metadata.name}" not found`, "BadRequest");
            return logLines({ logs: cs.prevLogs.length ? cs.prevLogs : cs.logs }).map(out);
        }
        const tail = flag(f, "tail");
        const lines = logLines(cs);
        return (tail ? lines.slice(-Number(tail)) : lines).map(out);
    }

    private exec_(pos: string[], rest: string[]): Line[] {
        const { pod } = this.podArg(pos.slice(0, 1));
        this.can("create", "pods/exec", pod.metadata.namespace, pod.metadata.name);
        const cname = flag(this.cur.flags, "container") ?? pod.spec.containers[0].name;
        const argv = rest.length ? rest : pos.slice(1);
        if (!argv.length) this.fail("you must specify at least one command for the container");
        const r = execIn(this.c, pod, cname, argv);
        this.c.version++;
        return r.lines;
    }

    private top(pos: string[]): Line[] {
        const k = this.kindArg(pos[0] ?? "");
        if (k.kind === "Node") return topNodes(this.c);
        if (k.kind !== "Pod") this.fail("top works on pods and nodes");
        this.can("list", "pods", this.nsOf(k));
        const pods = this.select(k, pos.slice(1));
        if (!pods.some((p) => p.status?.phase === "Running")) return [out(`No resources found in ${this.cur.ns} namespace.`)];
        return topPods(this.c, pods, this.cur.allNs);
    }

    private auth(pos: string[]): Line[] {
        if (pos[0] !== "can-i") this.fail('unknown auth command. Try: kubectl auth can-i <verb> <resource>');
        const [, verb, target] = pos;
        if (!verb || !target) this.fail("you must specify two or three arguments: verb, resource, and optional resourceName");
        const [rname, name] = target.split("/");
        const k = kindOf(rname.split("/")[0]);
        const res = k ? k.plural : rname;
        const ns = k && !k.namespaced ? undefined : this.cur.ns;
        return [out(authorize(this.c, this.who, verb, res, ns, name) ? "yes" : "no")];
    }

    private config(pos: string[]): Line[] {
        const f = this.cur.flags;
        if (pos[0] === "set-context") {
            const n = flag(f, "namespace");
            if (n === undefined) this.fail("set-context needs --namespace=<name> (and --current)");
            this.c.currentNamespace = n;
            this.c.version++;
            return [out('Context "kind-kube-core" modified.')];
        }
        if (pos[0] === "current-context") return [out("kind-kube-core")];
        if (pos[0] === "get-contexts") return [out("CURRENT   NAME            CLUSTER         AUTHINFO        NAMESPACE"), out(`*         kind-kube-core  kind-kube-core  kind-kube-core  ${this.c.currentNamespace}`)];
        if (pos[0] === "view") return [out("current-context: kind-kube-core"), out(`namespace: ${this.c.currentNamespace}`)];
        return this.fail('unknown config command. Try: config set-context --current --namespace=<ns>, config get-contexts');
    }
}

function getEventTable(c: Cluster, evs: { type: string; reason: string; kind: string; name: string; message: string; last: number; count: number }[]): Line[] {
    const rows = [["LAST SEEN", "TYPE", "REASON", "OBJECT", "MESSAGE"], ...evs.slice(-30).map((e) => [fmtAge(c.now - e.last), e.type, e.reason, `${e.kind.toLowerCase()}/${e.name}`, e.message])];
    const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
    return rows.map((r) => out(r.map((x, i) => (i === r.length - 1 ? x : x.padEnd(widths[i] + 3))).join("")));
}

/** Strategic merge patch (lists of objects with a name merge by name) or plain JSON merge patch. */
export function smp(target: any, patch: any, plain = false): any {
    if (patch === null) return undefined;
    if (Array.isArray(patch)) {
        if (plain || !Array.isArray(target) || !patch.every((x) => x && typeof x === "object" && "name" in x) || !target.every((x) => x && typeof x === "object" && "name" in x)) return patch;
        const merged = target.map((t: any) => {
            const p = patch.find((x) => x.name === t.name);
            return p ? smp(t, p, plain) : t;
        });
        for (const p of patch) if (!target.some((t: any) => t.name === p.name)) merged.push(p);
        return merged;
    }
    if (patch && typeof patch === "object") {
        const base = target && typeof target === "object" && !Array.isArray(target) ? { ...target } : {};
        for (const [k, v] of Object.entries(patch)) {
            const r = smp(base[k], v, plain);
            if (r === undefined) delete base[k];
            else base[k] = r;
        }
        return base;
    }
    return patch;
}
