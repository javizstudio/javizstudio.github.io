// The practice terminal: takes one line the player typed, runs it against the cluster
// and returns what to print. Supports quotes, "> file" redirects, "| grep" pipes and a tiny virtual file system.

import type { Cluster } from "./cluster";
import { curl } from "./http";
import { eksctl } from "./eksctl";
import { PROFILES, aws } from "./aws";
import { helm } from "./helm";
import { kubectl, parseArgs, flag, type Args, type Line, type Out } from "./kubectl";

export type ExecResult = Out & {
    raw: string;
    /** First word, with "k" normalised to "kubectl" */
    tool: string;
    args: Args;
    clear?: boolean;
    /** Set when the command wrote or opened a file, so the UI can show it */
    file?: string;
};

type Tok = { text: string; op: boolean };

export function tokenize(line: string): Tok[] {
    const toks: Tok[] = [];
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
            else if (ch === "\\" && q === '"' && i + 1 < line.length) cur += line[++i];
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
    if (q) throw new Error("unterminated quote");
    push();
    return toks;
}

const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });
const info = (text: string): Line => ({ kind: "info", text });

export const HELP: Line[] = [
    info("Commands you can try (k is short for kubectl):"),
    out("  Look:      kubectl get pods|nodes|deployments|services|ingress|hpa|events [-n ns | -A] [-o wide|yaml] [-l app=web]"),
    out("             kubectl describe pod <name>     kubectl logs <pod>     kubectl get ns"),
    out("  Run:       kubectl create deployment web --image=nginx --replicas=3"),
    out("             kubectl scale deployment web --replicas=5"),
    out("             kubectl set image deployment web nginx=nginx:1.27"),
    out("             kubectl set resources deployment web --requests=cpu=500m,memory=256Mi"),
    out("             kubectl rollout status|undo|history|restart deployment web"),
    out("  Network:   kubectl expose deployment web --port=80 --type=LoadBalancer"),
    out("             kubectl create ingress shop --class=alb --rule=\"shop.example.com/=shop:80\""),
    out("             curl http://<address>          (try it on a load balancer address)"),
    out("  Config:    kubectl create configmap|secret generic|namespace|serviceaccount <name> ..."),
    out("             kubectl config set-context --current --namespace=dev"),
    out("  YAML:      kubectl apply -f file.yaml | create -f | delete -f"),
    out("             kubectl create deployment web --image=nginx --dry-run=client -o yaml > web.yaml"),
    out("             ls    cat file.yaml    (edit files in the Files tab)"),
    out("  Access:    kubectl create role|rolebinding ...   kubectl auth can-i list pods --as=jane -n dev"),
    out("  Nodes:     kubectl cordon|uncordon|drain <node> --ignore-daemonsets   eksctl get nodegroup"),
    out("             eksctl scale nodegroup --cluster=my-cluster --name=workers --nodes=3 [--nodes-min=1 --nodes-max=5]"),
    out("  Placement: kubectl taint nodes <node> dedicated=batch:NoSchedule   (… dedicated=batch:NoSchedule- removes it)"),
    out("             kubectl label node <node> dedicated=batch   nodeSelector / affinity / topologySpreadConstraints in YAML"),
    out("  Network:   kubectl get networkpolicies   (enforced once enableNetworkPolicy is on in the vpc-cni add-on)"),
    out("  Health:    readinessProbe / livenessProbe in YAML   kubectl create pdb web-pdb --selector=app=web --min-available=2"),
    out("  Budgets:   kubectl create quota team-quota --hard=pods=4,requests.cpu=2 -n team-a   (LimitRange via YAML)"),
    out("  Storage:   kubectl get pvc,pv,sc   eksctl create addon --name aws-ebs-csi-driver --cluster my-cluster"),
    out("  In a pod:  kubectl exec <pod> -- sh -c \"echo hi > /data/a.txt\"   kubectl exec <pod> -- cat /data/a.txt"),
    out("  Batch:     kubectl create job backup --image=busybox -- sh -c \"echo hi; sleep 5\""),
    out("             kubectl create cronjob nightly --image=busybox --schedule=\"*/1 * * * *\" -- sh -c \"echo hi\""),
    out("  Helm:      helm repo add|update   helm search repo   helm install|upgrade|rollback|uninstall|list|history"),
    out("  Autoscale: kubectl autoscale deployment web --min=2 --max=10 --cpu-percent=50   traffic high|low|normal"),
    out("  AWS:       aws sts get-caller-identity   export AWS_PROFILE=priya   unset AWS_PROFILE"),
    out("             aws eks list-access-entries --cluster-name my-cluster   aws eks create-access-entry …   aws eks associate-access-policy …"),
    out("             aws eks create-pod-identity-association …   aws eks list-insights --cluster-name my-cluster   aws s3 ls"),
    out("  Security:  kubectl auth whoami   kubectl get netpol   kubectl set serviceaccount deployment/<name> <sa>"),
    out("  Upgrades:  eksctl upgrade cluster --name my-cluster --version 1.31 --approve"),
    out("             eksctl update addon --name kube-proxy --cluster my-cluster   eksctl upgrade nodegroup --cluster my-cluster --name workers --kubernetes-version 1.31"),
    out("  Other:     clear   help"),
];

const READ_VERBS = new Set(["get", "describe", "logs", "version", "cluster-info", "api-resources", "config", "auth", "exec"]);

function applyPipes(lines: Line[], pipes: string[][]): Line[] {
    let cur = lines;
    for (const p of pipes) {
        const [cmd, ...a] = p;
        if (cmd === "grep") {
            const pattern = a.filter((x) => !x.startsWith("-")).join(" ");
            const invert = a.includes("-v");
            const ci = a.includes("-i");
            if (a.includes("-c")) {
                const pat = a.filter((x) => !x.startsWith("-")).join(" ");
                const inv = a.includes("-v");
                cur = [out(String(cur.filter((l) => l.text.includes(pat) !== inv).length))];
                continue;
            }
            let re: RegExp;
            try {
                re = a.includes("-E") ? new RegExp(pattern, ci ? "i" : "") : new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), ci ? "i" : "");
            } catch {
                return [err(`grep: invalid pattern: ${pattern}`)];
            }
            cur = cur.filter((l) => re.test(l.text) !== invert);
        } else if (cmd === "wc") {
            cur = [out(String(cur.length))];
        } else if (cmd === "head") {
            const n = Number(a.find((x) => /^\d+$/.test(x))) || 10;
            cur = cur.slice(0, n);
        } else if (cmd === "tail") {
            const n = Number(a.find((x) => /^\d+$/.test(x))) || 10;
            cur = cur.slice(-n);
        } else {
            return [err(`${cmd}: only grep, head, tail and wc work after a pipe here`)];
        }
    }
    return cur;
}

export class Shell {
    constructor(public c: Cluster) {}

    exec(raw: string): ExecResult {
        const base = (tool: string, verb: string, args: Args = { pos: [], flags: {} }): ExecResult => ({ lines: [], ok: true, verb, raw, tool, args });
        let toks: Tok[];
        try {
            toks = tokenize(raw);
        } catch {
            return { ...base("", ""), ok: false, lines: [err("syntax error: unterminated quote")] };
        }
        if (toks.length === 0) return base("", "");

        // split off pipes and one redirect
        const segments: string[][] = [[]];
        let redirect: { file: string; append: boolean } | undefined;
        for (let i = 0; i < toks.length; i++) {
            const t = toks[i];
            if (t.op && t.text === "|") segments.push([]);
            else if (t.op && (t.text === ">" || t.text === ">>")) {
                const f = toks[i + 1];
                if (!f || f.op) return { ...base("", ""), ok: false, lines: [err("syntax error near unexpected token `newline'")] };
                redirect = { file: f.text, append: t.text === ">>" };
                i++;
            } else segments[segments.length - 1].push(t.text);
        }
        const [main, ...pipes] = segments;
        let res: ExecResult;
        try {
            res = this.run(main, raw);
        } catch (e) {
            // A bug in the simulator must never break the game
            res = { ...base(main[0] ?? "", ""), ok: false, lines: [err(`internal error: ${(e as Error).message}`)] };
        }
        if (res.ok && pipes.length) res = { ...res, lines: applyPipes(res.lines, pipes) };
        if (redirect) {
            if (res.ok) {
                const text = res.lines.filter((l) => l.kind === "out").map((l) => l.text).join("\n") + "\n";
                this.c.files[redirect.file] = redirect.append && this.c.files[redirect.file] ? this.c.files[redirect.file] + text : text;
                res = { ...res, lines: [], file: redirect.file };
            }
        }
        return res;
    }

    private run(argv: string[], raw: string): ExecResult {
        const c = this.c;
        const [first = "", ...rest] = argv;
        const tool = first === "k" ? "kubectl" : first;
        const args = parseArgs(rest);
        const mk = (o: Partial<Out> & { lines: Line[] }, verb = rest[0] ?? ""): ExecResult => ({ ok: true, verb, ...o, raw, tool, args });
        const ns = flag(args, "namespace") ?? c.currentNamespace;

        switch (tool) {
            case "kubectl": {
                const o = kubectl(c, rest);
                if (!READ_VERBS.has(o.verb) && o.ok) c.tick();
                return { ...o, raw, tool, args };
            }
            case "eksctl": {
                const o = eksctl(c, rest);
                if (o.ok) c.tick();
                return { ...o, raw, tool, args };
            }
            case "helm": {
                const o = helm(c, args.pos, args.flags, c.currentNamespace);
                if (o.ok && ["install", "upgrade", "rollback", "uninstall", "delete"].includes(o.verb)) c.tick();
                return mk({ lines: o.lines.map((t) => ({ kind: o.ok ? ("out" as const) : ("err" as const), text: t })), ok: o.ok, verb: o.verb, name: o.release, resource: "helm" }, o.verb);
            }
            case "curl": {
                const r = curl(c, rest, { inCluster: false, ns });
                return mk({ lines: r.lines, ok: r.http.status > 0 && r.http.status < 400, extra: { http: r.http } }, "curl");
            }
            case "ls":
                return mk({ lines: Object.keys(c.files).sort().map(out).concat(Object.keys(c.files).length ? [] : [info("No files yet. Create one in the Files tab, or save YAML with: kubectl create deployment web --image=nginx --dry-run=client -o yaml > web.yaml")]) }, "ls");
            case "cat": {
                const f = rest[0];
                if (!f) return mk({ ok: false, lines: [err("cat: missing file name")] }, "cat");
                const text = c.files[f];
                if (text === undefined) return mk({ ok: false, lines: [err(`cat: ${f}: No such file or directory`)] }, "cat");
                return mk({ lines: text.replace(/\n$/, "").split("\n").map(out), extra: { file: f } }, "cat");
            }
            case "rm": {
                const f = rest.find((x) => !x.startsWith("-"));
                if (!f || c.files[f] === undefined) return mk({ ok: false, lines: [err(`rm: cannot remove '${f ?? ""}': No such file or directory`)] }, "rm");
                delete c.files[f];
                return mk({ lines: [] }, "rm");
            }
            case "touch": {
                for (const f of rest) if (c.files[f] === undefined) c.files[f] = "";
                return mk({ lines: [], file: rest[0] } as never, "touch");
            }
            case "echo":
                return mk({ lines: [out(rest.join(" ").replace(/\$\{?AWS_PROFILE\}?/g, c.awsProfile === "default" ? "" : c.awsProfile))] }, "echo");
            case "export":
            case "unset": {
                const arg = rest[0] ?? "";
                const [k, v] = tool === "unset" ? [arg, "default"] : arg.split("=");
                if (k !== "AWS_PROFILE") return mk({ ok: false, lines: [err(`${tool}: only AWS_PROFILE is used in this practice shell`)] }, tool);
                if (!PROFILES[v]) return mk({ ok: false, lines: [err(`The config profile (${v}) could not be found. Profiles: ${Object.keys(PROFILES).join(", ")}`)] }, tool);
                c.awsProfile = v;
                c.touch();
                return mk({ lines: [], extra: { profile: v } }, tool);
            }
            case "aws": {
                const o = aws(c, rest);
                if (o.ok) c.tick();
                return mk({ lines: o.lines, ok: o.ok, verb: o.verb, extra: o.extra, resource: "aws" }, o.verb);
            }
            case "vi":
            case "vim":
            case "nano":
            case "code":
                return mk({ lines: [info(`There's no text editor in this terminal. Open "${rest[0] ?? "a file"}" in the Files tab, edit it there and press Save. Then run: kubectl apply -f ${rest[0] ?? "file.yaml"}`)], extra: { openFile: rest[0] } }, tool);
            case "clear":
                return { ...mk({ lines: [] }, "clear"), clear: true };
            case "help":
                return mk({ lines: HELP }, "help");
            case "traffic": {
                const level = rest[0];
                if (level !== "high" && level !== "low" && level !== "normal") return mk({ ok: false, lines: [err("Try: traffic high | low | normal")] }, "traffic");
                const hpas = c.list("HorizontalPodAutoscaler", flag(args, "all-namespaces") ? undefined : ns);
                if (hpas.length === 0) return mk({ ok: false, lines: [err("Nobody is watching the load yet. Create an autoscaler first: kubectl autoscale deployment web --min=2 --max=10 --cpu-percent=50")] }, "traffic");
                for (const h of hpas) c.traffic[`${h.metadata.namespace}/${h.spec.scaleTargetRef.name}`] = level;
                c.changed = true;
                c.tick();
                return mk({ lines: [info(level === "high" ? "🚶🚶🚶 Lots of visitors arrive! CPU usage climbs." : level === "low" ? "🌙 Visitors leave. CPU usage drops." : "🙂 Traffic is back to normal."), info("Run kubectl get hpa to watch the autoscaler react.")], extra: { level } }, "traffic");
            }
            case "sudo":
                return mk({ ok: false, lines: [err("You're already the captain. No sudo needed.")] }, "sudo");
            default:
                return mk({ ok: false, lines: [err(`${tool}: command not found. Try kubectl, eksctl, helm, curl or help.`)] }, tool);
        }
    }
}
