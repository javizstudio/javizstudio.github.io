// The laptop terminal for Docker Captain: docker, curl, ls, cat, pipes and "> file".

import { tokenize } from "@/lib/k8s-sim";
import { docker, type Line, type Out } from "./cli";
import { ECR_HOST, LAN_IP, type DockerHost } from "./engine";
import { ecrExtra, ecsCli, kompose, logsCli } from "./aws";

export type ExecResult = Out & { raw: string; tool: string; args: string[]; clear?: boolean; file?: string };

const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });
const info = (text: string): Line => ({ kind: "info", text });

export const HELP: Line[] = [
    info("Commands you can try:"),
    out("  Run:       docker run hello-world   docker run -d --name web -p 8080:80 nginx   docker run --rm alpine echo hi"),
    out("  Look:      docker ps   docker ps -a   docker logs web   docker inspect web   docker stats"),
    out("  Control:   docker stop|start|restart|rm [-f] web   docker exec web ls /usr/share/nginx/html"),
    out("  Images:    docker pull nginx:1.27   docker images   docker image history nginx   docker rmi nginx   docker image prune -f"),
    out("  Build:     docker build -t myapp:1.0 .   (the Dockerfile and your code are in the Files tab)"),
    out("             docker build --build-arg APP_VERSION=2.1 -t myapp:2.1 .   docker builder prune -f"),
    out("             docker buildx build --platform linux/amd64,linux/arm64 -t IMAGE --push .   docker buildx imagetools inspect IMAGE"),
    out("  Data:      docker volume create|ls|rm   docker run -v notes-data:/data …   docker run -v ./site:/usr/share/nginx/html …"),
    out("  Disk:      docker system df [-v]   docker system prune -f   docker image|container|volume|builder prune -f"),
    out("             docker run --log-opt max-size=10m --log-opt max-file=3 …   docker diff NAME   docker cp NAME:/path ./file"),
    out("             docker events --since 1h --until now [--filter container=NAME]"),
    out("  Network:   docker network create shopnet   docker run --network shopnet …   docker network inspect shopnet"),
    out("  Compose:   docker compose up -d [--build]   docker compose ps|logs|exec|down [-v]   (compose.yaml in the Files tab)"),
    out("             docker compose config   docker compose -f compose.yaml up -d   --profile debug   run --rm api CMD   up -d --scale app=3"),
    out("  Debug:     docker inspect -f '{{.State.ExitCode}}' NAME   docker stats --no-stream   docker run --restart on-failure -m 256m …"),
    out("  Ship:      aws ecr create-repository --repository-name myapp   docker tag   docker push   docker scout quickview IMAGE"),
    out("             aws ecr get-login-password | docker login --username AWS --password-stdin 111122223333.dkr.ecr.us-east-1.amazonaws.com"),
    out("  AWS:       aws ecr put-image-tag-mutability|put-lifecycle-policy|start-lifecycle-policy-preview|get-lifecycle-policy-preview"),
    out("             aws ecs register-task-definition --cli-input-json file://taskdef.json   aws ecs run-task|describe-tasks   aws logs tail /ecs/myapp"),
    out("             kompose convert -o k8s/"),
    out("  Laptop:    curl localhost:8080   ls   cat <file>   clear   help"),
];

function applyPipes(lines: Line[], pipes: string[][]): Line[] {
    let cur = lines;
    for (const [cmd, ...a] of pipes) {
        if (cmd === "grep") {
            const pat = a.filter((x) => !x.startsWith("-")).join(" ");
            const inv = a.includes("-v");
            if (a.includes("-c")) cur = [out(String(cur.filter((l) => l.text.includes(pat) !== inv).length))];
            else cur = cur.filter((l) => (a.includes("-i") ? l.text.toLowerCase().includes(pat.toLowerCase()) : l.text.includes(pat)) !== inv);
        } else if (cmd === "wc") cur = [out(String(cur.length))];
        else if (cmd === "head") cur = cur.slice(0, Number(a.find((x) => /^\d+$/.test(x)) ?? 10));
        else if (cmd === "tail") cur = cur.slice(-Number(a.find((x) => /^\d+$/.test(x)) ?? 10));
        else return [err(`${cmd}: only grep, head, tail and wc work after a pipe here`)];
    }
    return cur;
}

export class DockerShell {
    constructor(public h: DockerHost) {}

    exec(raw: string): ExecResult {
        const base = (tool: string, verb: string, args: string[] = []): ExecResult => ({ lines: [], ok: true, verb, extra: {}, raw, tool, args });
        let toks;
        try {
            toks = tokenize(raw);
        } catch {
            return { ...base("", ""), ok: false, lines: [err("syntax error: unterminated quote")] };
        }
        if (!toks.length) return base("", "");
        const segs: string[][] = [[]];
        let redirect: string | undefined;
        for (let i = 0; i < toks.length; i++) {
            const t = toks[i];
            if (t.op && t.text === "|") segs.push([]);
            else if (t.op && (t.text === ">" || t.text === ">>")) redirect = toks[++i]?.text;
            else segs[segs.length - 1].push(t.text);
        }
        const [main, ...pipes] = segs;
        let res: ExecResult;
        try {
            res = this.run(main, raw);
            // "… | docker login --password-stdin": the left side's output becomes docker's input
            if (pipes[0]?.[0] === "docker" && res.ok) {
                const stdin = res.lines.filter((l) => l.kind === "out").map((l) => l.text).join("\n");
                const o = docker(this.h, pipes[0].slice(1), stdin);
                this.h.tick();
                return { ...o, raw, tool: "docker", args: pipes[0].slice(1) };
            }
        } catch (e) {
            res = { ...base(main[0] ?? "", ""), ok: false, lines: [err(`internal error: ${(e as Error).message}`)] };
        }
        if (res.ok && pipes.length) res = { ...res, lines: applyPipes(res.lines, pipes) };
        if (redirect && res.ok) {
            this.h.writeFile(redirect.replace(/^\.\//, ""), res.lines.filter((l) => l.kind === "out").map((l) => l.text).join("\n") + "\n");
            res = { ...res, lines: [], file: redirect };
        }
        return res;
    }

    private run(argv: string[], raw: string): ExecResult {
        const h = this.h;
        const [tool = "", ...rest] = argv;
        const mk = (o: Partial<Out> & { lines: Line[] }, verb: string): ExecResult => ({ ok: true, verb, extra: {}, ...o, raw, tool, args: rest });
        switch (tool) {
            case "docker": {
                const o = docker(h, rest);
                h.tick();
                return { ...o, raw, tool, args: rest };
            }
            case "curl": {
                const url = rest.find((x) => !x.startsWith("-"));
                const m = url ? new RegExp(`^(?:https?:\\/\\/)?(localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|${LAN_IP.replace(/\./g, "\\.")})(?::(\\d+))?(\\/.*)?$`).exec(url) : null;
                if (!url) return mk({ ok: false, lines: [err("curl: try 'curl --help' for more information")] }, "curl");
                if (!m) return mk({ ok: false, lines: [err(`curl: (6) Could not resolve host: ${url.replace(/^https?:\/\//, "").split(/[/:]/)[0]}`), info("Containers are reached from your laptop through published ports: curl localhost:<host-port>")] }, "curl");
                const port = Number(m[2] ?? 80);
                const from = m[1] === LAN_IP ? LAN_IP : "127.0.0.1";
                const owner = h.portOwner(port, from);
                // Something running on the laptop itself (not in Docker), e.g. npm run dev
                const local = h.hostServices[port];
                if (!owner && local) return mk({ lines: [out(local.body)], extra: { http: { status: 200, port, host: m[1], local: local.name, body: local.body } } }, "curl");
                if (!owner) return mk({ ok: false, lines: [err(`curl: (7) Failed to connect to ${m[1]} port ${port} after 0 ms: Couldn't connect to server`)], extra: { http: { status: 0, port, host: m[1] } } }, "curl");
                const r = h.request(owner.c, owner.containerPort, m[3] ?? "/");
                if ("error" in r) {
                    return mk({ ok: false, lines: [err(r.error === "reset" ? "curl: (56) Recv failure: Connection reset by peer" : `curl: (7) Failed to connect to localhost port ${port} after 0 ms: Couldn't connect to server`)], extra: { http: { status: 0, port, container: owner.c.name, reset: r.error === "reset" } } }, "curl");
                }
                const reason: Record<number, string> = { 200: "OK", 404: "Not Found", 500: "Internal Server Error", 502: "Bad Gateway" };
                const head = rest.includes("-i") || rest.includes("-I") ? [out(`HTTP/1.1 ${r.status} ${reason[r.status] ?? ""}`.trimEnd()), ...Object.entries(r.headers ?? {}).map(([k, v]) => out(`${k}: ${v}`)), out("")] : [];
                return mk({ ok: r.status < 400, lines: [...head, ...r.body.map(out)], extra: { http: { status: r.status, port, host: m[1], container: owner.c.name, body: r.body.join("\n"), headers: r.headers } } }, "curl");
            }
            case "ls": {
                const dir = (rest.find((x) => !x.startsWith("-")) ?? "").replace(/^\.\/?/, "").replace(/\/$/, "");
                const prefix = dir ? dir + "/" : "";
                const names = new Set<string>();
                for (const k of [...Object.keys(h.files), ...Object.keys(h.bulk)]) if (k.startsWith(prefix)) names.add(k.slice(prefix.length).split("/")[0] + (k.slice(prefix.length).includes("/") ? "/" : ""));
                return mk({ lines: [...names].sort().map(out) }, "ls");
            }
            case "cat": {
                const f = rest[0]?.replace(/^\.\//, "");
                const text = f ? h.files[f] : undefined;
                if (text === undefined) return mk({ ok: false, lines: [err(`cat: ${rest[0] ?? ""}: No such file or directory`)] }, "cat");
                return mk({ lines: text.replace(/\n$/, "").split("\n").map(out) }, "cat");
            }
            case "pwd":
                return mk({ lines: [out("/Users/captain/project")] }, "pwd");
            case "echo":
                return mk({ lines: [out(rest.join(" "))] }, "echo");
            case "rm": {
                const f = rest.find((x) => !x.startsWith("-"))?.replace(/^\.\//, "");
                if (!f || h.files[f] === undefined) return mk({ ok: false, lines: [err(`rm: ${f ?? ""}: No such file or directory`)] }, "rm");
                h.deleteFile(f);
                return mk({ lines: [] }, "rm");
            }
            case "clear":
                return { ...mk({ lines: [] }, "clear"), clear: true };
            case "help":
                return mk({ lines: HELP }, "help");
            case "aws":
                return mk(awsCli(h, rest), `aws ${rest.slice(0, 2).join(" ")}`);
            case "kompose":
                return mk(kompose(h, rest), "kompose");
            case "kubectl":
                return mk({ ok: false, lines: [err("kubectl isn't installed on this laptop. Kubernetes lives in EKS Captain 😉")] }, tool);
            default:
                return mk({ ok: false, lines: [err(`zsh: command not found: ${tool}`), info("Try docker, curl, ls, cat or help.")] }, tool);
        }
    }
}

/** Just enough of the AWS CLI for Amazon ECR */
function awsCli(h: DockerHost, args: string[]): { ok: boolean; lines: Line[]; extra: Record<string, unknown> } {
    const [svc, op] = args;
    const flag = (k: string) => {
        const i = args.indexOf(`--${k}`);
        if (i >= 0) return args[i + 1];
        return args.find((x) => x.startsWith(`--${k}=`))?.split("=")[1];
    };
    const json = (v: unknown) => JSON.stringify(v, null, 4).split("\n").map(out);
    const fail = (t: string) => ({ ok: false, lines: ["", t].map(err), extra: {} });
    if (svc === "sts" && op === "get-caller-identity") return { ok: true, lines: json({ UserId: "AROAEXAMPLE:captain", Account: "111122223333", Arn: "arn:aws:sts::111122223333:assumed-role/captain-admin/captain" }), extra: {} };
    if (svc === "ecs") return ecsCli(h, op ?? "", args);
    if (svc === "logs") return logsCli(h, op ?? "", args);
    const extra = svc === "ecr" ? ecrExtra(h, op ?? "", args) : undefined;
    if (extra) return extra;
    if (svc !== "ecr") return fail("aws: this laptop's practice AWS CLI supports: aws ecr …, aws ecs …, aws logs tail, aws sts get-caller-identity (type help)");
    const repoUri = (n: string) => `${ECR_HOST}/${n}`;
    switch (op) {
        case "get-login-password":
            return { ok: true, lines: [out("eyJwYXlsb2FkIjoiY2FwdGFpbi1kZW1vLXRva2VuIiwidmVyc2lvbiI6IjIiLCJ0eXBlIjoiREFUQV9LRVkifQ==")], extra: { ecrToken: true } };
        case "create-repository": {
            const name = flag("repository-name");
            if (!name) return fail("aws: error: the following arguments are required: --repository-name");
            if (h.ecrRepos.includes(name)) return fail(`An error occurred (RepositoryAlreadyExistsException) when calling the CreateRepository operation: The repository with name '${name}' already exists in the registry with id '111122223333'`);
            h.ecrRepos.push(name);
            h.touch();
            return { ok: true, lines: json({ repository: { repositoryArn: `arn:aws:ecr:us-east-1:111122223333:repository/${name}`, registryId: "111122223333", repositoryName: name, repositoryUri: repoUri(name), imageTagMutability: "MUTABLE", imageScanningConfiguration: { scanOnPush: false } } }), extra: { repo: name } };
        }
        case "describe-repositories":
            return { ok: true, lines: json({ repositories: h.ecrRepos.map((n) => ({ repositoryName: n, repositoryUri: repoUri(n) })) }), extra: {} };
        case "describe-images": {
            const name = flag("repository-name");
            if (!name || !h.ecrRepos.includes(name)) return fail(`An error occurred (RepositoryNotFoundException) when calling the DescribeImages operation: The repository with name '${name ?? ""}' does not exist in the registry with id '111122223333'`);
            const imgs = Object.entries(h.registry).filter(([k]) => k.startsWith(repoUri(name) + ":"));
            return { ok: true, lines: json({ imageDetails: imgs.map(([k, v]) => ({ repositoryName: name, imageTags: [k.split(":").pop()], imageSizeInBytes: Math.round(h.imageSize(v) * 0.45), imageDigest: `sha256:${v.id}` })) }), extra: {} };
        }
        default:
            return fail(`aws ecr ${op ?? ""}: not available in this practice CLI`);
    }
}
