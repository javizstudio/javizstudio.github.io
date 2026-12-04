// The laptop terminal for Docker Captain: docker, curl, ls, cat, pipes and "> file".

import { tokenize } from "@/lib/k8s-sim";
import { docker, type Line, type Out } from "./cli";
import type { DockerHost } from "./engine";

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
    out("  Data:      docker volume create|ls|rm   docker run -v notes-data:/data …   docker run -v ./site:/usr/share/nginx/html …"),
    out("  Disk:      docker system df   docker system prune -f"),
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
                const m = url ? /^(?:https?:\/\/)?(localhost|127\.0\.0\.1|0\.0\.0\.0)(?::(\d+))?(\/.*)?$/.exec(url) : null;
                if (!url) return mk({ ok: false, lines: [err("curl: try 'curl --help' for more information")] }, "curl");
                if (!m) return mk({ ok: false, lines: [err(`curl: (6) Could not resolve host: ${url.replace(/^https?:\/\//, "").split(/[/:]/)[0]}`), info("Containers are reached from your laptop through published ports: curl localhost:<host-port>")] }, "curl");
                const port = Number(m[2] ?? 80);
                const owner = h.portOwner(port);
                if (!owner) return mk({ ok: false, lines: [err(`curl: (7) Failed to connect to localhost port ${port} after 0 ms: Couldn't connect to server`)], extra: { http: { status: 0, port } } }, "curl");
                const r = h.request(owner.c, owner.containerPort, m[3] ?? "/");
                if ("error" in r) {
                    return mk({ ok: false, lines: [err(r.error === "reset" ? "curl: (56) Recv failure: Connection reset by peer" : `curl: (7) Failed to connect to localhost port ${port} after 0 ms: Couldn't connect to server`)], extra: { http: { status: 0, port, container: owner.c.name, reset: r.error === "reset" } } }, "curl");
                }
                const head = rest.includes("-i") || rest.includes("-I") ? [out(`HTTP/1.1 ${r.status} ${r.status === 200 ? "OK" : "Not Found"}`), out("")] : [];
                return mk({ ok: r.status < 400, lines: [...head, ...r.body.map(out)], extra: { http: { status: r.status, port, container: owner.c.name, body: r.body.join("\n") } } }, "curl");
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
            case "kubectl":
                return mk({ ok: false, lines: [err("kubectl isn't installed on this laptop. Kubernetes lives in EKS Captain 😉")] }, tool);
            default:
                return mk({ ok: false, lines: [err(`zsh: command not found: ${tool}`), info("Try docker, curl, ls, cat or help.")] }, tool);
        }
    }
}
