/* eslint-disable @typescript-eslint/no-explicit-any */
// Commands run inside a container with `docker exec`: a small shell, files, psql and redis-cli.

import { containerBytes, processesOf, type Container, type DockerHost } from "./engine";

/** du -h style sizes: 9.4G, 31M, 12K */
const duSize = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)}G` : b >= 1024 ** 2 ? `${Math.round(b / 1024 ** 2)}M` : `${Math.max(4, Math.round(b / 1024))}K`);

type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });

/** The docker CLI, set by cli.ts (a container with the Docker socket mounted can drive the host's Docker) */
let dockerCli: ((h: DockerHost, tokens: string[]) => { lines: Line[]; ok: boolean }) | undefined;
export const setDockerCli = (f: typeof dockerCli) => void (dockerCli = f);
export const DOCKER_SOCKET = "/var/run/docker.sock";

export type ExecExtra = { ifaces?: string[]; du?: Record<string, number>; ps?: { pid: number; cmd: string }[]; wrote: string[]; read?: string; readOk?: boolean; storage?: string; whoami?: string; sql?: { ok: boolean; rows?: number; table?: string }; http?: { status: number; target?: string; host?: string } };

function words(line: string): string[] {
    const outW: string[] = [];
    let cur = "";
    let has = false;
    let q = "";
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (q) {
            if (ch === q) q = "";
            else cur += ch;
        } else if (ch === '"' || ch === "'") {
            q = ch;
            has = true;
        } else if (/\s/.test(ch)) {
            if (has) outW.push(cur);
            cur = "";
            has = false;
        } else if (ch === ">") {
            if (has) outW.push(cur);
            cur = "";
            has = false;
            if (line[i + 1] === ">") {
                outW.push(">>");
                i++;
            } else outW.push(">");
        } else {
            cur += ch;
            has = true;
        }
    }
    if (has) outW.push(cur);
    return outW;
}

/** Split a script on ; and && outside quotes */
function splitScript(s: string): string[] {
    const parts: string[] = [];
    let cur = "";
    let q = "";
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (q) {
            cur += ch;
            if (ch === q) q = "";
        } else if (ch === '"' || ch === "'") {
            q = ch;
            cur += ch;
        } else if (ch === ";" || (ch === "&" && s[i + 1] === "&")) {
            parts.push(cur);
            cur = "";
            if (ch === "&") i++;
        } else cur += ch;
    }
    parts.push(cur);
    return parts.map((p) => p.trim()).filter(Boolean);
}

const binsOf = (h: DockerHost, c: Container) => [...(h.images.find((i) => i.id === c.imageId)?.bins ?? []), ...((c.fs["/.sim/installed"] ?? "").split(",").filter(Boolean))];
/** Does the container have a shell at all? (distroless images don't) */
export const hasShell = (h: DockerHost, c: Container) => binsOf(h, c).includes("sh");

export function containerExec(h: DockerHost, c: Container, argv: string[], userFlag?: string): { lines: Line[]; code: number; extra: ExecExtra } {
    const extra: ExecExtra = { wrote: [] };
    const lines: Line[] = [];
    const user = userFlag ?? c.user ?? "root";
    const bins = binsOf(h, c);
    const top = argv[0];
    if (!["sh", "bash", "/bin/sh", "/bin/bash", "ash"].includes(top) && !bins.includes(top) && !top.startsWith("/")) {
        return { lines: [err(`OCI runtime exec failed: exec failed: unable to start container process: exec: "${top}": executable file not found in $PATH: unknown`)], code: 127, extra };
    }
    // Images without any shell (distroless, hello-world)
    if (["sh", "/bin/sh", "ash"].includes(top) && !bins.includes("sh")) {
        return { lines: [err(`OCI runtime exec failed: exec failed: unable to start container process: exec: "${top}": executable file not found in $PATH: unknown`)], code: 127, extra };
    }
    if (["bash", "/bin/bash"].includes(top) && !bins.includes("bash")) {
        return { lines: [err(`OCI runtime exec failed: exec failed: unable to start container process: exec: "bash": executable file not found in $PATH: unknown`)], code: 127, extra };
    }
    const script = ["sh", "bash", "/bin/sh", "/bin/bash", "ash"].includes(top) && argv[1] === "-c" ? argv.slice(2).join(" ") : null;
    const commands = script !== null ? splitScript(script).map(words) : [argv];
    let code = 0;
    for (const cmd of commands) {
        code = runOne(h, c, cmd, user, bins, lines, extra);
        if (code !== 0) break;
    }
    h.touch();
    return { lines, code, extra };
}

function runOne(h: DockerHost, c: Container, cmd: string[], user: string, bins: string[], lines: Line[], extra: ExecExtra): number {
    const r = cmd.findIndex((w) => w === ">" || w === ">>");
    const target = r >= 0 ? cmd[r + 1] : undefined;
    const args = r >= 0 ? cmd.slice(0, r) : cmd;
    const [name, ...rest] = args;
    const shellName = bins.includes("bash") ? "bash" : "sh";
    let output: string[] = [];
    const abs = (p: string) => (p.startsWith("/") ? p : `${c.workdir.replace(/\/$/, "")}/${p}`);
    const builtin = ["echo", "cd", "pwd", "exit", "true", "export"];
    if (!builtin.includes(name) && !bins.includes(name)) {
        lines.push(err(`${shellName}: ${name}: command not found`));
        return 127;
    }
    switch (name) {
        case "echo":
            output = [rest.join(" ")];
            break;
        case "pwd":
            output = [c.workdir];
            break;
        case "cd":
        case "true":
        case "export":
        case "sleep":
            break;
        case "exit":
            return Number(rest[0]) || 0;
        case "cat": {
            for (const p of rest) {
                const path = abs(p);
                const s = h.storeFor(c, path);
                const text = h.readFile(c, path);
                extra.read = path;
                extra.storage = s.kind;
                extra.readOk = text !== undefined;
                if (text === undefined) {
                    lines.push(err(`cat: ${p}: No such file or directory`));
                    return 1;
                }
                output.push(...text.replace(/\n$/, "").split("\n"));
            }
            break;
        }
        case "ls": {
            const p = rest.find((x) => !x.startsWith("-")) ?? c.workdir;
            output = h.listDir(c, abs(p));
            if (rest.some((x) => x.startsWith("-l"))) output = [`total ${output.length * 4}`, ...output.map((n) => `-rw-r--r--    1 ${user.padEnd(8)} ${user.padEnd(8)}       615 Jan  6 09:00 ${n}`)];
            break;
        }
        case "rm":
            for (const p of rest.filter((x) => !x.startsWith("-"))) {
                const path = abs(p);
                const s = h.storeFor(c, path);
                if (s.readOnly) {
                    lines.push(err(`rm: can't remove '${p}': Read-only file system`));
                    return 1;
                }
                if (s.kind === "container") c.fs[path] = "\u0000deleted";
                else delete s.files[s.key];
            }
            break;
        case "touch":
        case "mkdir":
            if (name === "touch")
                for (const p of rest) {
                    const s = h.storeFor(c, abs(p));
                    s.files[s.key] = s.files[s.key] ?? "";
                    extra.wrote.push(abs(p));
                }
            break;
        case "ip": {
            // ip addr: the container's network interfaces (none: only the loopback)
            if (!["a", "addr", "address"].includes(rest[0] ?? "")) {
                lines.push(err("ip: only 'ip addr' works in this practice terminal"));
                return 1;
            }
            output = ["1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN qlen 1000", "    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00", "    inet 127.0.0.1/8 scope host lo"];
            if (c.networks.includes("host")) output.push("2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 65535 qdisc pfifo_fast state UP qlen 1000", "    inet 192.168.65.3/24 brd 192.168.65.255 scope global eth0", "    (the Docker Desktop VM's own interface: this container shares the host's network)");
            else
                c.networks
                    .filter((n) => n !== "none" && c.ips[n])
                    .forEach((n, i) => output.push(`${i + 2}: eth${i}@if${40 + i}: <BROADCAST,MULTICAST,UP,LOWER_UP,M-DOWN> mtu 65535 qdisc noqueue state UP`, `    inet ${c.ips[n]}/16 brd ${c.ips[n].split(".").slice(0, 2).join(".")}.255.255 scope global eth${i}   (network ${n})`));
            extra.ifaces = c.networks.includes("host") ? ["lo", "eth0"] : ["lo", ...c.networks.filter((n) => n !== "none" && c.ips[n]).map((_, i) => `eth${i}`)];
            h.memo.lastIfaces = { container: c.name, networks: [...c.networks], ifaces: extra.ifaces };
            break;
        }
        case "du": {
            // du -sh /var/lib/docker/containers/* (with Docker's own folder mounted in): one line per container
            const paths = rest.filter((x) => !x.startsWith("-"));
            const dockerDir = c.mounts.find((m) => m.source === "/var/lib/docker");
            const sizes: Record<string, number> = {};
            for (const p of paths.length ? paths : ["."]) {
                const path = abs(p).replace(/\/$/, "");
                if (dockerDir && (path === `${dockerDir.target}/containers/*` || path === `${dockerDir.target}/containers`)) {
                    const each = h.containers.map((x) => ({ x, size: (x.logBytes ?? 0) + containerBytes(x) + 8 * 1024 }));
                    if (path.endsWith("*")) for (const { x, size } of each) {
                        output.push(`${duSize(size)}\t${dockerDir.target}/containers/${x.id}`);
                        sizes[x.id] = size;
                    }
                    else output.push(`${duSize(each.reduce((n, e) => n + e.size, 0))}\t${path}`);
                } else if (path.startsWith("/var/lib/docker") && !dockerDir) {
                    lines.push(err(`du: cannot access '${p}': No such file or directory`));
                    return 1;
                } else {
                    const st = h.storeFor(c, path + "/x");
                    const prefix = st.key.replace(/x$/, "");
                    const n = Object.entries(st.files).filter(([k]) => k.startsWith(prefix)).reduce((t, [, v]) => t + v.length, 0);
                    output.push(`${duSize(n)}\t${path}`);
                }
            }
            extra.du = sizes;
            if (Object.keys(sizes).length) h.memo.lastDu = { sizes, at: h.now };
            break;
        }
        case "docker": {
            if (!c.mounts.some((m) => m.source === DOCKER_SOCKET) || !dockerCli) {
                lines.push(err(`Cannot connect to the Docker daemon at unix://${DOCKER_SOCKET}. Is the docker daemon running?`));
                return 1;
            }
            // Same daemon as the laptop: everything you can do outside, this container can do too
            const r = dockerCli(h, rest);
            h.memo.socketExec = { container: c.name, args: rest };
            if (target) output = r.lines.map((l) => l.text);
            else lines.push(...r.lines);
            if (!r.ok) return 1;
            if (!target) return 0;
            break;
        }
        case "whoami":
            output = [user];
            extra.whoami = user;
            break;
        case "id":
            output = [user === "root" ? "uid=0(root) gid=0(root) groups=0(root)" : `uid=1000(${user}) gid=1000(${user}) groups=1000(${user})`];
            extra.whoami = user;
            break;
        case "hostname":
            output = [c.id.slice(0, 12)];
            break;
        case "env":
        case "printenv": {
            const e = { HOSTNAME: c.id.slice(0, 12), HOME: user === "root" ? "/root" : `/home/${user}`, ...h.envOf(c) };
            output = rest.length ? rest.map((k) => (e as any)[k] ?? "") : Object.entries(e).map(([k, v]) => `${k}=${v}`);
            break;
        }
        case "ps":
            output = ["PID   USER     TIME  COMMAND", ...processesOf(c).map((p) => `${String(p.pid).padStart(5)} ${(c.user ?? "root").padEnd(8)}  0:00 ${p.cmd}`), `   23 ${user.padEnd(8)}  0:00 ps ${rest.join(" ")}`.trimEnd()];
            extra.ps = processesOf(c);
            break;
        case "df":
            {
                // The disk Docker's data lives on (the container's / is an overlay on top of it)
                const size = h.diskBytes ?? 59 * 1024 ** 3;
                const used = h.diskBytes ? Math.min(size, h.diskUsed()) : 8.1 * 1024 ** 3;
                const g = (b: number) => `${(b / 1024 ** 3).toFixed(1).replace(/\.0$/, "")}G`;
                const row = (fs: string, at: string) => `${fs.padEnd(16)}${g(size).padStart(5)} ${g(used).padStart(5)} ${g(size - used).padStart(5)} ${String(Math.round((used / size) * 100)).padStart(3)}% ${at}`;
                output = ["Filesystem      Size  Used Avail Use% Mounted on", row("overlay", "/"), ...c.mounts.map((m) => row(m.type === "volume" ? "/dev/vda1" : "grpcfuse", m.target))];
            }
            break;
        case "apk":
        case "apt-get": {
            if (user !== "root") {
                lines.push(err(name === "apk" ? "ERROR: Unable to lock database: Permission denied" : "E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)"));
                return 1;
            }
            const pk = rest.filter((x) => !x.startsWith("-") && !["add", "install", "update"].includes(x));
            c.fs["/.sim/installed"] = [...(c.fs["/.sim/installed"] ?? "").split(",").filter(Boolean), ...pk].join(",");
            output = pk.length ? [`(1/${pk.length}) Installing ${pk.join(", ")}`, "OK: 12 MiB in 18 packages"] : [];
            break;
        }
        case "node":
            output = rest[0] === "-v" || rest[0] === "--version" ? ["v20.18.0"] : [];
            break;
        case "npm":
            output = rest[0] === "-v" ? ["10.8.2"] : [];
            break;
        case "python":
        case "python3":
            output = rest[0] === "--version" ? ["Python 3.12.7"] : [];
            break;
        case "nginx":
            output = rest.includes("-v") ? ["nginx version: nginx/1.27.2"] : rest.includes("-s") ? [] : [];
            break;
        case "curl":
        case "wget": {
            const url = rest.find((x) => !x.startsWith("-") && x !== "-O");
            const m = url ? /^(?:https?:\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/.exec(url) : null;
            if (!m) {
                lines.push(err(`${name}: try '${name} --help' for more information`));
                return 2;
            }
            const [, host, portStr, path = "/"] = m;
            const isWget = name === "wget";
            const refused = (ip: string) => lines.push(err(isWget ? `wget: can't connect to remote host (${ip}): Connection refused` : `curl: (7) Failed to connect to ${host} port ${portStr ?? 80} after 0 ms: Couldn't connect to server`));
            const offline = c.networks.includes("none");
            // host.docker.internal: Docker Desktop's name for the laptop itself, seen from a container
            if (host === "host.docker.internal" && !offline) {
                const svc = h.hostServices[Number(portStr ?? 80)];
                const pub = h.portOwner(Number(portStr ?? 80));
                if (svc) {
                    output = [svc.body];
                    extra.http = { status: 200, host, target: svc.name };
                    break;
                }
                if (!pub) {
                    refused("192.168.65.254");
                    extra.http = { status: 0, host };
                    return isWget ? 1 : 7;
                }
                const r2 = h.request(pub.c, pub.containerPort, path);
                if ("error" in r2) {
                    refused("192.168.65.254");
                    return isWget ? 1 : 7;
                }
                output = r2.body;
                extra.http = { status: r2.status, host, target: pub.c.name };
                break;
            }
            const local = host === "localhost" || host === "127.0.0.1";
            const target = local ? c : offline ? undefined : h.resolve(c, host);
            if (!target) {
                // On the default bridge network there's no DNS for container names
                lines.push(err(name === "curl" ? `curl: (6) Could not resolve host: ${host}` : `wget: bad address '${host}'`));
                extra.http = { status: 0, host };
                return 6;
            }
            const port = Number(portStr ?? (target.program?.kind === "server" ? 80 : 80));
            const res = h.request(target, port, path);
            if ("error" in res) {
                // localhost inside a container is the container itself, not your laptop
                if (isWget) lines.push(err(res.error === "reset" && !local ? "wget: error getting response: Connection reset by peer" : `wget: can't connect to remote host (${local ? "127.0.0.1" : h.ipFor(target, c)}): Connection refused`));
                else lines.push(err(res.error === "reset" ? `curl: (56) Recv failure: Connection reset by peer` : `curl: (7) Failed to connect to ${host} port ${port} after 0 ms: Couldn't connect to server`));
                extra.http = { status: 0, target: target.name, host };
                return 7;
            }
            extra.http = { status: res.status, target: target.name, host };
            if (res.status >= 400 && (rest.includes("-f") || rest.includes("-fsS") || rest.includes("--fail"))) {
                lines.push(err(`curl: (22) The requested URL returned error: ${res.status}`));
                return 22;
            }
            output = rest.includes("-q") || name === "wget" || !rest.includes("-s") ? res.body : res.body;
            break;
        }
        case "psql":
            return psql(h, c, rest, lines, extra);
        case "redis-cli":
            return redisCli(h, c, rest, lines);
        case "pg_isready": {
            const ready = c.program?.kind === "server" && c.program.app === "postgres" && h.now - (c.startedAt ?? 0) >= c.program.readyAfter;
            output = [ready ? "/var/run/postgresql:5432 - accepting connections" : "/var/run/postgresql:5432 - no response"];
            if (!ready) {
                lines.push(...output.map(out));
                return 2;
            }
            break;
        }
        case "tar": {
            // tar czf /backup/x.tgz /data   or   tar xzf /backup/x.tgz -C /
            const create = rest[0]?.includes("c");
            const archive = rest[1];
            if (!archive) {
                lines.push(err("tar: no archive given"));
                return 2;
            }
            if (create) {
                const src = rest[2] ?? "/";
                const bundle: Record<string, string> = {};
                const sStore = h.storeFor(c, src + "/x");
                const prefix = sStore.key.replace(/x$/, "");
                for (const [k, v] of Object.entries(sStore.files)) if (k.startsWith(prefix)) bundle[k.slice(prefix.length)] = v;
                const t = h.storeFor(c, abs(archive));
                t.files[t.key] = "SIMTAR:" + JSON.stringify({ src, files: bundle });
                extra.wrote.push(abs(archive));
            } else {
                const t = h.readFile(c, abs(archive));
                if (!t?.startsWith("SIMTAR:")) {
                    lines.push(err(`tar: ${archive}: Cannot open: No such file or directory`));
                    return 2;
                }
                const { src, files } = JSON.parse(t.slice(7));
                for (const [k, v] of Object.entries(files)) {
                    const d = h.storeFor(c, `${src}/${k}`);
                    d.files[d.key] = v as string;
                }
            }
            break;
        }
        default:
            output = [];
    }
    if (target) {
        const path = abs(target);
        const s = h.storeFor(c, path);
        if (s.readOnly) {
            lines.push(err(`${shellName}: can't create ${target}: Read-only file system`));
            return 1;
        }
        const text = output.join("\n") + "\n";
        if (s.kind === "container") c.fs[path] = cmdAppend(cmd) ? (h.readFile(c, path) ?? "") + text : text;
        else s.files[s.key] = cmdAppend(cmd) ? (s.files[s.key] ?? "") + text : text;
        extra.wrote.push(path);
        extra.storage = s.kind;
        h.memo.writes = { ...(h.memo.writes ?? {}), [path]: { container: c.name, id: c.id, storage: s.kind, at: h.now } };
    } else lines.push(...output.map(out));
    return 0;
}

const cmdAppend = (cmd: string[]) => cmd.includes(">>");

// ---------- a tiny psql ----------
function psql(h: DockerHost, c: Container, args: string[], lines: Line[], extra: ExecExtra): number {
    if (c.program?.kind !== "server" || c.program.app !== "postgres" || h.now - (c.startedAt ?? 0) < c.program.readyAfter) {
        lines.push(err('psql: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: No such file or directory'), err("\tIs the server running locally and accepting connections on that socket?"));
        return 2;
    }
    const ci = args.indexOf("-c");
    if (ci < 0) {
        lines.push(err("Interactive psql isn't available in this practice terminal. Use: psql -U postgres -c \"SELECT 1\""));
        return 1;
    }
    const sql = args[ci + 1] ?? "";
    const dataDir = h.envOf(c).PGDATA ?? "/var/lib/postgresql/data";
    const path = `${dataDir}/base/tables.json`;
    const store = h.storeFor(c, path);
    const db: Record<string, { cols: string[]; rows: string[][] }> = JSON.parse(store.files[store.key] ?? "{}");
    const save = () => (store.files[store.key] = JSON.stringify(db));
    for (const stmt of sql.split(";").map((s) => s.trim()).filter(Boolean)) {
        let m: RegExpExecArray | null;
        if ((m = /^create\s+table\s+(\w+)\s*\((.*)\)$/i.exec(stmt))) {
            if (db[m[1]]) {
                lines.push(err(`ERROR:  relation "${m[1]}" already exists`));
                extra.sql = { ok: false };
                return 1;
            }
            db[m[1]] = { cols: m[2].split(",").map((x) => x.trim().split(/\s+/)[0]), rows: [] };
            save();
            lines.push(out("CREATE TABLE"));
            extra.sql = { ok: true, table: m[1] };
        } else if ((m = /^insert\s+into\s+(\w+)(?:\s*\([^)]*\))?\s+values\s*(.*)$/i.exec(stmt))) {
            const t = db[m[1]];
            if (!t) {
                lines.push(err(`ERROR:  relation "${m[1]}" does not exist`));
                extra.sql = { ok: false };
                return 1;
            }
            const tuples = [...m[2].matchAll(/\(([^)]*)\)/g)].map((x) => x[1].split(",").map((v) => v.trim().replace(/^'|'$/g, "")));
            t.rows.push(...tuples);
            save();
            h.memo.sqlInsert = { container: c.name, id: c.id, table: m[1], at: h.now };
            lines.push(out(`INSERT 0 ${tuples.length}`));
            extra.sql = { ok: true, table: m[1], rows: tuples.length };
        } else if ((m = /^select\s+(.+?)\s+from\s+(\w+)$/i.exec(stmt))) {
            const t = db[m[2]];
            if (!t) {
                lines.push(err(`ERROR:  relation "${m[2]}" does not exist`), err(`LINE 1: ${stmt}`));
                extra.sql = { ok: false, table: m[2] };
                return 1;
            }
            if (/count\(\*\)/i.test(m[1])) {
                lines.push(out(" count "), out("-------"), out(`     ${t.rows.length}`), out("(1 row)"));
            } else {
                const w = t.cols.map((col, i) => Math.max(col.length, ...t.rows.map((r) => (r[i] ?? "").length)));
                lines.push(out(" " + t.cols.map((col, i) => col.padEnd(w[i])).join(" | ")), out(w.map((x) => "-".repeat(x + 2)).join("+")), ...t.rows.map((r) => out(" " + t.cols.map((_, i) => (r[i] ?? "").padEnd(w[i])).join(" | "))), out(`(${t.rows.length} row${t.rows.length === 1 ? "" : "s"})`));
            }
            extra.sql = { ok: true, table: m[2], rows: t.rows.length };
        } else if (/^\\dt$/.test(stmt)) {
            const names = Object.keys(db);
            if (!names.length) lines.push(out("Did not find any relations."));
            else lines.push(out("          List of relations"), out(" Schema | Name  | Type  |  Owner"), out("--------+-------+-------+----------"), ...names.map((n) => out(` public | ${n.padEnd(5)} | table | postgres`)));
            extra.sql = { ok: true };
        } else if (/^drop\s+table\s+(\w+)$/i.test(stmt)) {
            delete db[/^drop\s+table\s+(\w+)$/i.exec(stmt)![1]];
            save();
            lines.push(out("DROP TABLE"));
        } else if (/^select\s+1$/i.test(stmt)) {
            lines.push(out(" ?column? "), out("----------"), out("        1"), out("(1 row)"));
        } else {
            lines.push(err(`ERROR:  this practice psql understands CREATE TABLE, INSERT INTO … VALUES, SELECT … FROM, DROP TABLE and \\dt`));
            return 1;
        }
    }
    h.touch();
    return 0;
}

function redisCli(h: DockerHost, c: Container, args: string[], lines: Line[]): number {
    if (c.program?.kind !== "server" || c.program.app !== "redis") {
        lines.push(err("Could not connect to Redis at 127.0.0.1:6379: Connection refused"));
        return 1;
    }
    const store = h.storeFor(c, "/data/dump.rdb");
    const db: Record<string, string> = JSON.parse(store.files[store.key] ?? "{}");
    const [op = "", ...rest] = args.filter((a) => !a.startsWith("-"));
    switch (op.toUpperCase()) {
        case "PING":
            lines.push(out("PONG"));
            break;
        case "SET":
            db[rest[0]] = rest.slice(1).join(" ");
            lines.push(out("OK"));
            break;
        case "GET":
            lines.push(out(db[rest[0]] === undefined ? "(nil)" : `"${db[rest[0]]}"`));
            break;
        case "INCR":
            db[rest[0]] = String(Number(db[rest[0]] ?? 0) + 1);
            lines.push(out(`(integer) ${db[rest[0]]}`));
            break;
        case "KEYS":
            lines.push(...(Object.keys(db).length ? Object.keys(db).map((k, i) => out(`${i + 1}) "${k}"`)) : [out("(empty array)")]));
            break;
        default:
            lines.push(err(`(error) ERR unknown command '${op}'`));
            return 1;
    }
    store.files[store.key] = JSON.stringify(db);
    return 0;
}
