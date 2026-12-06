// The laptop terminal for AWS Captain: aws, export/unset for AWS_PROFILE and AWS_REGION, cat, ls, echo, pipes.

import { tokenize } from "@/lib/k8s-sim";
import { awsCli, CLI_VERSION, type Line, type Out } from "./cli";
import type { AwsAccount } from "./account";
import { curlUrl } from "./compute";
import { cfCurl } from "./mg-arch";

export type ExecResult = Out & { raw: string; tool: string; args: string[]; clear?: boolean };

const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });
const info = (text: string): Line => ({ kind: "info", text });

export const HELP: Line[] = [
    info("Commands you can try:"),
    out("  Who am I:  aws sts get-caller-identity   aws configure list   aws configure set region eu-west-1   export AWS_PROFILE=captain"),
    out("  Regions:   aws ec2 describe-regions [--all-regions]   aws ec2 describe-availability-zones --region eu-west-1   aws account list-regions"),
    out("  IAM:       aws iam get-account-summary | list-users | create-user | create-group | attach-group-policy | create-access-key | create-policy | create-role"),
    out("             aws iam simulate-principal-policy --policy-source-arn ARN --action-names s3:DeleteBucket"),
    out("  S3:        aws s3 ls   aws s3 mb s3://name   aws s3 cp file s3://name/   aws s3api get-public-access-block --bucket name"),
    out("  Security:  aws cloudtrail lookup-events   aws kms create-key   aws secretsmanager create-secret   aws guardduty create-detector --enable"),
    out("             aws configservice describe-compliance-by-config-rule"),
    out("  EC2:       aws ec2 describe-images --owners amazon   aws ec2 run-instances --image-id AMI --instance-type t3.micro   aws ec2 describe-instances"),
    out("  VPC:       aws ec2 create-vpc|create-subnet|create-internet-gateway|create-route-table|create-route|create-security-group|create-nat-gateway"),
    out("             aws ec2 create-network-insights-path … (Reachability Analyzer)   curl http://PUBLIC-IP   curl http://ALB-DNS"),
    out("  Scaling:   aws elbv2 create-load-balancer|create-target-group|register-targets|create-listener|describe-target-health"),
    out("             aws autoscaling create-auto-scaling-group|describe-scaling-activities|put-scaling-policy   hey -z 3m http://ALB-DNS   sleep 20"),
    out("  Lambda:    zip function.zip app.py   aws lambda create-function …   aws lambda invoke --function-name hello out.json"),
    out("  Storage:   aws ec2 create-snapshot|copy-snapshot|describe-snapshots   aws efs create-file-system|create-mount-target"),
    out("             aws s3api put-bucket-versioning|list-object-versions|put-bucket-lifecycle-configuration|restore-object"),
    out("  Databases: aws rds create-db-instance [--multi-az]|reboot-db-instance --force-failover|create-db-instance-read-replica|describe-events"),
    out("             aws dynamodb create-table|put-item|get-item|query|scan"),
    out("  Messaging: aws sqs create-queue|send-message|receive-message|delete-message   aws sns create-topic|subscribe|publish"),
    out("             aws events put-rule|put-targets|list-rules"),
    out("  Analytics: aws glue get-tables   aws athena start-query-execution|get-query-results"),
    out("  AI:        aws comprehend detect-sentiment|detect-entities   aws translate translate-text"),
    out("  Monitor:   aws cloudwatch get-metric-statistics|put-metric-alarm|describe-alarms|describe-alarm-history   aws logs tail /aws/lambda/hello"),
    out("  IaC/Ops:   aws cloudformation deploy --template-file audit.yaml --stack-name audit   aws ssm send-command|list-command-invocations"),
    out("  Govern:    aws organizations create-organization|create-account|create-organizational-unit|create-policy|attach-policy"),
    out("  Architect: aws cloudfront create-distribution   curl -I https://dxxxx.cloudfront.net   aws backup …   aws wellarchitected …"),
    out("  Billing:   aws ce get-cost-and-usage   aws budgets create-budget   aws pricing get-products --region us-east-1"),
    out("             aws support describe-trusted-advisor-checks --language en --region us-east-1 (Business support plan or higher)"),
    out("  Output:    --output json|text|table   --query 'Regions[].RegionName'   --profile NAME   --region NAME"),
    out("  Laptop:    ls   cat <file>   echo $AWS_PROFILE   env   clear   help        (files are in the Files tab)"),
];

function applyPipes(lines: Line[], pipes: string[][]): Line[] {
    let cur = lines;
    for (const [cmd, ...a] of pipes) {
        if (cmd === "grep") {
            const pat = a.filter((x) => !x.startsWith("-")).join(" ");
            const inv = a.includes("-v");
            const ci = a.includes("-i");
            const hit = (t: string) => (ci ? t.toLowerCase().includes(pat.toLowerCase()) : t.includes(pat)) !== inv;
            cur = a.includes("-c") ? [out(String(cur.filter((l) => hit(l.text)).length))] : cur.filter((l) => hit(l.text));
        } else if (cmd === "wc") cur = [out(String(a.includes("-l") || !a.length ? cur.length : cur.map((l) => l.text).join("\n").length))];
        else if (cmd === "head") cur = cur.slice(0, Number(a.find((x) => /^\d+$/.test(x)) ?? 10));
        else if (cmd === "tail") cur = cur.slice(-Number(a.find((x) => /^\d+$/.test(x)) ?? 10));
        else if (cmd === "sort") cur = [...cur].sort((x, y) => x.text.localeCompare(y.text));
        else return [err(`${cmd}: only grep, head, tail, sort and wc work after a pipe here`)];
    }
    return cur;
}

export class AwsShell {
    constructor(public a: AwsAccount) {}

    exec(raw: string): ExecResult {
        const mk = (o: Partial<Out> & { lines: Line[] }, tool: string, args: string[] = []): ExecResult => ({ ok: true, verb: tool, extra: {}, ...o, raw, tool, args });
        let toks;
        try {
            toks = tokenize(raw);
        } catch {
            return mk({ ok: false, lines: [err("zsh: unmatched quote")] }, "");
        }
        if (!toks.length) return mk({ lines: [] }, "");
        const segs: string[][] = [[]];
        let redirect: string | undefined;
        for (let k = 0; k < toks.length; k++) {
            const t = toks[k];
            if (t.op && t.text === "|") segs.push([]);
            else if (t.op && (t.text === ">" || t.text === ">>")) redirect = toks[++k]?.text;
            else segs[segs.length - 1].push(t.text);
        }
        const [main, ...pipes] = segs;
        // $AWS_PROFILE and friends (unknown variables, like $Latest in 'Version=$Latest', are left alone)
        const argv = main.map((w) => w.replace(/\$\{?(\w+)\}?/g, (m, k: string) => this.a.env[k] ?? m));
        let res = this.run(argv, raw);
        if (pipes.length && res.ok) res = { ...res, lines: applyPipes(res.lines, pipes) };
        if (redirect && res.ok) {
            this.a.writeFile(redirect.replace(/^~\//, "").replace(/^\.\//, ""), res.lines.filter((l) => l.kind === "out").map((l) => l.text).join("\n") + "\n");
            res = { ...res, lines: [], extra: { ...res.extra, savedTo: redirect } };
        }
        this.a.tick();
        return res;
    }

    private run(argv: string[], raw: string): ExecResult {
        const a = this.a;
        const [tool = "", ...rest] = argv;
        const mk = (o: Partial<Out> & { lines: Line[] }, verb = tool): ExecResult => ({ ok: true, verb, extra: {}, ...o, raw, tool, args: rest });
        switch (tool) {
            case "aws": {
                const o = awsCli(a, rest);
                return { ...o, raw, tool, args: rest };
            }
            case "export": {
                for (const kv of rest) {
                    const m = /^(\w+)=(.*)$/.exec(kv);
                    if (!m) return mk({ ok: false, lines: [err(`export: not valid in this context: ${kv}`)] });
                    a.env[m[1]] = m[2];
                }
                a.touch();
                return mk({ lines: [], extra: { env: { ...a.env } } });
            }
            case "unset":
                for (const k of rest) delete a.env[k];
                a.touch();
                return mk({ lines: [], extra: { env: { ...a.env } } });
            case "env":
            case "printenv":
                return mk({ lines: [...Object.entries(a.env).map(([k, v]) => out(`${k}=${v}`)), out("HOME=/Users/captain"), out("SHELL=/bin/zsh")] });
            case "echo":
                return mk({ lines: [out(rest.join(" "))] });
            case "ls": {
                const all = rest.includes("-a") || rest.includes("-la") || rest.includes("-al");
                const dir = (rest.find((x) => !x.startsWith("-")) ?? "").replace(/^~\/?/, "").replace(/^\.\/?/, "").replace(/\/$/, "");
                const prefix = dir ? dir + "/" : "";
                const names = new Set<string>();
                for (const k of Object.keys(a.files)) if (k.startsWith(prefix)) names.add(k.slice(prefix.length).split("/")[0] + (k.slice(prefix.length).includes("/") ? "/" : ""));
                return mk({ lines: [...names].filter((n) => all || !n.startsWith(".")).sort().map(out) });
            }
            case "cat": {
                const f = rest[0]?.replace(/^~\//, "").replace(/^\.\//, "");
                const text = f ? a.files[f] : undefined;
                if (text === undefined) return mk({ ok: false, lines: [err(`cat: ${rest[0] ?? ""}: No such file or directory`)] });
                return mk({ lines: text.replace(/\n$/, "").split("\n").map(out), extra: { file: f } });
            }
            case "clear":
                return { ...mk({ lines: [] }), clear: true };
            case "pwd":
                return mk({ lines: [out("/Users/captain")] });
            case "whoami":
                return mk({ lines: [out("captain"), info("(that's your laptop user. Your AWS identity: aws sts get-caller-identity)")] });
            case "help":
                return mk({ lines: HELP });
            case "curl": {
                const url = rest.find((x) => !x.startsWith("-"));
                if (!url) return mk({ ok: false, lines: [err("curl: try 'curl --help' for more information")] });
                const r: ReturnType<typeof curlUrl> & { headers?: string[]; cache?: string } = cfCurl(a, url) ?? curlUrl(a, url);
                // -I prints only the response headers, -i prints them before the body
                const head = r.headers ?? (r.status ? [`HTTP/1.1 ${r.status} ${r.status === 200 ? "OK" : "Service Temporarily Unavailable"}`, "content-type: text/html"] : []);
                const body = rest.includes("-I") || rest.includes("--head") ? head : rest.includes("-i") ? [...head, "", ...r.lines] : r.lines;
                return mk({ ok: r.ok, lines: (r.status ? body : r.lines).map((l) => (r.ok || r.status ? out(l) : err(l))), extra: { http: { status: r.status ?? 0, served: r.served, host: r.host, cache: r.cache } } });
            }
            case "hey": {
                // hey -z 3m -c 50 http://… : a load generator. Here it runs in the background.
                const url = rest.find((x) => /^https?:\/\//.test(x));
                const z = rest[rest.indexOf("-z") + 1] ?? "2m";
                const secs = /^(\d+)m$/.test(z) ? Number(z.slice(0, -1)) * 60 : /^(\d+)s?$/.test(z) ? Number(z.replace("s", "")) : 120;
                if (!url) return mk({ ok: false, lines: [err("Usage: hey [options...] <url>"), info("e.g. hey -z 3m -c 50 http://my-alb-123.ap-northeast-1.elb.amazonaws.com/")] });
                // -c is the number of workers sending at once: about 16 requests/second each
                const workers = Number(rest[rest.indexOf("-c") + 1]) || 50;
                const rps = Math.min(8000, workers * 16);
                a.net.load = { rps, until: a.now + secs, url };
                return mk({ lines: [info(`Sending about ${rps} requests/second to ${url} for ${z} (in a real terminal hey blocks and prints a summary at the end; here it runs in the background).`)], extra: { load: { url, secs } } });
            }
            case "zip": {
                const [zipName, ...inputs] = rest.filter((x) => !x.startsWith("-"));
                if (!zipName || !inputs.length) return mk({ ok: false, lines: [err("zip error: Nothing to do! (try: zip function.zip app.py)")] });
                const files: Record<string, string> = {};
                for (const f of inputs) {
                    const p = f.replace(/^\.\//, "");
                    if (a.files[p] === undefined) return mk({ ok: false, lines: [err(`\tzip warning: name not matched: ${f}`), err("zip error: Nothing to do!")] });
                    files[p.split("/").pop()!] = a.files[p];
                }
                a.writeFile(zipName.replace(/^\.\//, ""), "PK-SIM:" + JSON.stringify(files));
                return mk({ lines: inputs.map((f) => out(`  adding: ${f} (deflated 38%)`)) });
            }
            case "base64": {
                const f = rest.find((x) => !x.startsWith("-"));
                const text = f ? a.files[f.replace(/^\.\//, "")] : undefined;
                if (text === undefined) return mk({ ok: false, lines: [err(`base64: ${f ?? ""}: No such file or directory`)] });
                const enc = typeof btoa === "function" ? btoa(unescape(encodeURIComponent(text))) : Buffer.from(text).toString("base64");
                return mk({ lines: [out(enc)] });
            }
            case "sleep": {
                // Let time pass (each tick is 2 seconds)
                const n = Math.min(300, Number(rest[0] ?? 1) || 1);
                for (let k = 0; k < Math.floor(n / 2); k++) a.tick();
                return mk({ lines: [] });
            }
            case "terraform":
                return mk({ ok: false, lines: [err("zsh: command not found: terraform"), info("Terraform comes in Terraform Captain, after this game 😉")] });
            default:
                if (tool === "--version") return mk({ lines: [out(CLI_VERSION)] });
                return mk({ ok: false, lines: [err(`zsh: command not found: ${tool}`), info("Try aws, ls, cat, export, echo, clear or help.")] });
        }
    }
}
