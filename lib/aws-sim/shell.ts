// The laptop terminal for AWS Captain: aws, export/unset for AWS_PROFILE and AWS_REGION, cat, ls, echo, pipes.

import { tokenize } from "@/lib/k8s-sim";
import { awsCli, CLI_VERSION, type Line, type Out } from "./cli";
import type { AwsAccount } from "./account";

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
        for (const t of toks) {
            if (t.op && t.text === "|") segs.push([]);
            else segs[segs.length - 1].push(t.text);
        }
        const [main, ...pipes] = segs;
        // $AWS_PROFILE and friends
        const argv = main.map((w) => w.replace(/\$\{?(\w+)\}?/g, (_, k: string) => this.a.env[k] ?? ""));
        let res = this.run(argv, raw);
        if (pipes.length && res.ok) res = { ...res, lines: applyPipes(res.lines, pipes) };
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
            case "terraform":
                return mk({ ok: false, lines: [err("zsh: command not found: terraform"), info("Terraform comes in Terraform Captain, after this game 😉")] });
            default:
                if (tool === "--version") return mk({ lines: [out(CLI_VERSION)] });
                return mk({ ok: false, lines: [err(`zsh: command not found: ${tool}`), info("Try aws, ls, cat, export, echo, clear or help.")] });
        }
    }
}
