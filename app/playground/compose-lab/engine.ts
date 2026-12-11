// A small, deterministic "docker compose" for the practice terminal. No network, no real containers.
//
// How time works: `up` plays a timeline in simulated seconds (T=0 is when you press Enter). Every container
// gets a start time that follows depends_on, healthchecks and restart policies. Then the clock jumps SETTLE seconds
// ahead, and `ps`, `logs` and the picture show how things look at that moment.
//
// Simplified on purpose: restarts back off 1, 2, 4... seconds; the app programs are tiny scripts (see programs.ts);
// there is one host, one project and no real image pulls; `up` is always detached.

import { stringify } from "@/lib/k8s-sim/yaml";
import { DEFAULT_PROJECT, composeFiles, configView, loadConfig, parseEnvFile, selectServices, type Config, type ServiceCfg } from "./config";
import { BUILTIN, NGINX_WELCOME, imageKey, type Connect, type Program } from "./programs";
import { shellSplit } from "./yaml-lite";

export type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
export type Result = { lines: Line[]; code: number; text: string; data?: { status?: number; body?: string } };

export const SETTLE = 60;
const CAP = 600;
const LOCAL = ["localhost", "127.0.0.1", "::1", "0.0.0.0"];

export type Mount = { kind: "named" | "bind" | "anon" | "secret"; source: string; target: string; ro: boolean };
export type Binding = { hostIp: string; host: number; container: number; proto: string };
type LogLine = { t: number; text: string };
type Attempt = { start: number; ok: boolean; code: number; end?: number; readyAt: number; log: LogLine[]; events: { t: number; kind: "healthy" | "unhealthy" }[]; next?: number };
export type Ctr = {
    id: string;
    name: string;
    service: string;
    index: number;
    cfg: ServiceCfg;
    hash: string;
    image: string;
    prog: Program;
    state: "created" | "running" | "exited" | "restarting";
    health: "none" | "starting" | "healthy" | "unhealthy";
    exitCode: number;
    restarts: number;
    startedAt: number;
    endedAt: number;
    error?: string;
    layer: Record<string, string>;
    env: Record<string, string>;
    ports: Binding[];
    networks: string[];
    ip: string;
    mounts: Mount[];
    logs: LogLine[];
};
export type Vol = { name: string; files: Record<string, string>; anon: boolean };

const hex = (n: number) => (0x1a2b3c4d5e + n * 7919).toString(16).slice(-12).padStart(12, "0");
const fmtAgo = (s: number) => {
    const n = Math.max(0, Math.round(s));
    return n < 120 ? `${n} seconds` : `${Math.round(n / 60)} minutes`;
};
const norm = (p: string) => p.replace(/\/+/g, "/").replace(/(.)\/$/, "$1");
const hostKey = (src: string) => (src === "." || src === "./" ? "" : src.replace(/^\.\//, "").replace(/\/$/, ""));

export class ComposeHost {
    files: Record<string, string>;
    /** Extra programs for images of this project: key is the image name, or "build:<folder>" for a build context */
    apps: Record<string, Program>;
    /** Host ports that something else on the laptop already uses */
    busyPorts: number[];
    project = DEFAULT_PROJECT;
    clock = 0;
    containers: Ctr[] = [];
    volumes: Vol[] = [];
    networks: string[] = [];
    built = new Set<string>();
    private seq = 0;
    private ephemeral = 32768;

    constructor(files: Record<string, string>, opts: { apps?: Record<string, Program>; busyPorts?: number[] } = {}) {
        this.files = { ...files };
        this.apps = opts.apps ?? {};
        this.busyPorts = opts.busyPorts ?? [];
    }

    /** Put the files from the editor on the laptop (bind-mounted folders keep their own files). */
    syncFiles(files: Record<string, string>) {
        Object.assign(this.files, files);
    }

    // ---------- lookups for tests and the picture ----------
    ctr(service: string, index = 1): Ctr | undefined {
        return this.containers.find((c) => c.service === service && c.index === index);
    }
    running(service: string): number {
        return this.containers.filter((c) => c.service === service && c.state === "running").length;
    }
    /** Can a container of service `a` open a connection to a container of service `b`? (They must share a network.) */
    canReach(a: string, b: string): boolean {
        const x = this.ctr(a);
        const y = this.ctr(b);
        return !!x && !!y && x.networks.some((n) => y.networks.includes(n));
    }
    volumeFiles(shortName: string): Record<string, string> | undefined {
        return this.volumes.find((v) => v.name === `${this.project}_${shortName}`)?.files;
    }
    private fullNet = (n: string) => `${this.project}_${n}`;

    // ---------- files inside containers ----------
    private storeFor(c: Ctr, path: string) {
        const p = norm(path);
        const m = c.mounts.filter((x) => p === x.target || p.startsWith(x.target.replace(/\/$/, "") + "/")).sort((a, b) => b.target.length - a.target.length)[0];
        if (!m) return { map: c.layer, key: p, ro: false, mount: undefined as Mount | undefined };
        const rel = p.slice(m.target.length);
        if (m.kind === "secret") return { map: this.files, key: m.source, ro: true, mount: m };
        if (m.kind === "bind") {
            const base = hostKey(m.source);
            return { map: this.files, key: base ? base + rel : rel.replace(/^\//, ""), ro: m.ro, mount: m };
        }
        const vol = this.volumes.find((v) => v.name === m.source)!;
        return { map: vol.files, key: rel || "/", ro: m.ro, mount: m };
    }
    fsRead(c: Ctr, path: string): string | undefined {
        const s = this.storeFor(c, path);
        return s.map[s.key];
    }
    fsWrite(c: Ctr, path: string, text: string): boolean {
        const s = this.storeFor(c, path);
        if (s.ro) return false;
        s.map[s.key] = text;
        return true;
    }
    private allPaths(c: Ctr): string[] {
        const out: string[] = [];
        const covered = (p: string) => c.mounts.some((m) => p === m.target || p.startsWith(m.target.replace(/\/$/, "") + "/"));
        for (const k of Object.keys(c.layer)) if (!covered(k)) out.push(k);
        for (const m of c.mounts) {
            if (m.kind === "secret") {
                if (this.files[m.source] !== undefined) out.push(m.target);
            } else if (m.kind === "bind") {
                const base = hostKey(m.source);
                for (const k of Object.keys(this.files)) {
                    if (base === "" ? true : k.startsWith(base + "/")) out.push(norm(m.target + "/" + (base ? k.slice(base.length + 1) : k)));
                }
            } else {
                const vol = this.volumes.find((v) => v.name === m.source);
                for (const k of Object.keys(vol?.files ?? {})) out.push(norm(m.target + k));
            }
        }
        return out;
    }
    private fsList(c: Ctr, dir: string): string[] | null {
        const d = norm(dir);
        const prefix = d === "/" ? "/" : d + "/";
        const names = new Set<string>();
        for (const p of this.allPaths(c)) if (p.startsWith(prefix)) names.add(p.slice(prefix.length).split("/")[0]);
        const isDir = names.size > 0 || c.mounts.some((m) => m.target === d);
        return isDir ? [...names].sort() : null;
    }

    // ---------- images, volumes, networks ----------
    private imageRef(s: ServiceCfg) {
        return s.image ?? `${this.project}-${s.name}`;
    }
    /** The program for a service, or an error message like the real one */
    private program(s: ServiceCfg): Program | string {
        if (s.build !== undefined) {
            const ctx = s.build === "." ? "" : s.build + "/";
            const dirExists = ctx === "" || Object.keys(this.files).some((f) => f.startsWith(ctx));
            if (!dirExists) return `unable to prepare context: path "~/${this.project}/${s.build}" not found`;
            if (this.files[ctx + "Dockerfile"] === undefined) return "failed to solve: failed to read dockerfile: open Dockerfile: no such file or directory";
            return this.apps[`build:${s.build}`] ?? { kind: "app", listen: 3000, ready: 2, body: "Hello from the app", tools: ["wget", "curl"] };
        }
        const key = imageKey(s.image!).replace(/^docker\.io\/(library\/)?/, "");
        const p = this.apps[key] ?? BUILTIN[key];
        if (!p) return `pull access denied for ${key}, repository does not exist or may require 'docker login': denied: requested access to the resource is denied`;
        return p;
    }
    private envOf(s: ServiceCfg): Record<string, string> | string {
        const env: Record<string, string> = {};
        for (const f of s.envFiles) {
            if (this.files[f] === undefined) return `env file ~/${this.project}/${f} not found: stat ~/${this.project}/${f}: no such file or directory`;
            Object.assign(env, parseEnvFile(this.files[f]));
        }
        return { ...env, ...s.env };
    }

    // ---------- the timeline ----------
    private simulate(targets: Ctr[], base: number): Map<Ctr, { t: number } | { error: string }> {
        const tset = new Set(targets);
        const startMemo = new Map<Ctr, { t: number } | { error: string }>();
        const attMemo = new Map<Ctr, Attempt[]>();
        const guard = new Set<Ctr>();
        const siblings = (svc: string) => this.containers.filter((c) => c.service === svc);
        const kept = (c: Ctr) => !tset.has(c) && c.state === "running";
        const pseudo = (): Attempt => ({ start: -Infinity, ok: true, code: 0, readyAt: -Infinity, log: [], events: [{ t: -Infinity, kind: "healthy" }] });

        const isReadyAt = (c: Ctr, t: number): boolean => attemptsOf(c).some((a) => a.ok && a.readyAt <= t && (a.end === undefined || t < a.end));

        const namesOf = (t: Ctr, from: Ctr): string[] => {
            const shared = t.networks.filter((n) => from.networks.includes(n));
            return [t.service, t.cfg.containerName ?? "", t.name, t.id.slice(0, 12), ...shared.flatMap((n) => t.cfg.aliases[n] ?? [])].filter(Boolean);
        };

        /** Open a connection from c to what `conn` points at. Returns the target or the error text. */
        const connect = (c: Ctr, conn: Connect, t: number): Ctr | string => {
            let host = c.env[conn.host] ?? "";
            let port = conn.port && c.env[conn.port] ? Number(c.env[conn.port]) : conn.defPort;
            let user = conn.user ? c.env[conn.user] : undefined;
            let pass = conn.pass ? c.env[conn.pass] : undefined;
            if (conn.url) {
                const m = /^\w+:\/\/(?:([^:@/]*)(?::([^@/]*))?@)?([^:/?#]+)(?::(\d+))?/.exec(c.env[conn.url] ?? "");
                if (!m) return `Error: ${conn.url} is not set`;
                [user, pass, host] = [m[1] || user, m[2] ?? pass, m[3]];
                if (m[4]) port = Number(m[4]);
            }
            if (!host) return `Error: ${conn.url ?? conn.host} is not set`;
            if (pass === undefined && conn.passFile && c.env[conn.passFile]) {
                const f = this.fsRead(c, c.env[conn.passFile]);
                if (f === undefined) return `Error: ENOENT: no such file or directory, open '${c.env[conn.passFile]}'`;
                pass = f.trim();
            }
            if (LOCAL.includes(host)) return `Error: connect ECONNREFUSED 127.0.0.1:${port}`;
            const target = this.containers.find((x) => x !== c && x.networks.some((n) => c.networks.includes(n)) && namesOf(x, c).includes(host));
            if (!target) return `Error: getaddrinfo ENOTFOUND ${host}`;
            if (target.prog.listen !== port || !isReadyAt(target, t)) return `Error: connect ECONNREFUSED ${target.ip}:${port}`;
            if (target.prog.kind === "postgres") {
                const dir = target.prog.dataDir!;
                const stored = this.fsRead(target, `${dir}/auth`);
                const who = this.fsRead(target, `${dir}/user`) ?? "postgres";
                if (user && user !== who) return `error: role "${user}" does not exist`;
                if ((pass ?? "") !== stored) return `error: password authentication failed for user "${user ?? who}"`;
                if (conn.table) {
                    const tables = JSON.parse(this.fsRead(target, `${dir}/tables.json`) ?? "{}") as Record<string, { at?: number }>;
                    const tb = tables[conn.table];
                    if (!tb || (tb.at !== undefined && t < tb.at)) return `error: relation "${conn.table}" does not exist`;
                }
            }
            return target;
        };

        const probeOk = (c: Ctr, test: string, a: Attempt, t: number): boolean => {
            const readyNow = a.ok && a.readyAt <= t && (a.end === undefined || t < a.end);
            const one = (cmd: string): boolean => {
                const w = shellSplit(cmd.trim());
                const tool = w[0];
                if (!tool) return false;
                if (tool === "true" || tool === ":" || cmd.trim() === "exit 0") return true;
                if (tool === "false" || cmd.trim() === "exit 1") return false;
                if (!c.prog.tools.includes(tool)) return false;
                if (tool === "pg_isready") return c.prog.kind === "postgres" && readyNow;
                if (tool === "redis-cli") return c.prog.kind === "redis" && w.includes("ping") && readyNow;
                if (tool === "curl" || tool === "wget") {
                    const url = w.find((x) => /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:\d+)?/.test(x));
                    if (!url) return false;
                    const pm = /:(\d+)/.exec(url.replace(/^https?:\/\//, ""));
                    const port = pm ? Number(pm[1]) : 80;
                    return c.prog.listen === port && readyNow;
                }
                return false;
            };
            return test.split("||").some((alt) => alt.split("&&").every((x) => one(x)));
        };

        const tryStart = (c: Ctr, s: number): Attempt => {
            const p = c.prog;
            const a: Attempt = { start: s, ok: false, code: 1, readyAt: Infinity, log: [], events: [] };
            const say = (t: number, text: string) => a.log.push({ t, text });
            const die = (msg: string, code = 1) => {
                say(s + 1, msg);
                a.end = s + 1;
                a.code = code;
                return a;
            };
            const finish = () => {
                const h = c.cfg.healthcheck;
                if (h && a.ok) {
                    const every = h.interval > 0 ? h.interval : 30;
                    const limit = Math.min(a.end ?? Infinity, base + CAP);
                    let state = "starting";
                    let fails = 0;
                    for (let k = 1; s + k * every < limit; k++) {
                        const t = s + k * every;
                        if (probeOk(c, h.test, a, t)) {
                            fails = 0;
                            if (state !== "healthy") {
                                state = "healthy";
                                a.events.push({ t, kind: "healthy" });
                            }
                        } else if (t - s >= h.startPeriod) {
                            fails++;
                            if (fails >= h.retries && state !== "unhealthy") {
                                state = "unhealthy";
                                a.events.push({ t, kind: "unhealthy" });
                            }
                        }
                    }
                }
                return a;
            };
            if (p.kind === "sleeper") {
                const cmd = (c.cfg.command ?? "").trim();
                const m = /^sleep (\d+|infinity)$/.exec(cmd);
                if (m && m[1] === "infinity") {
                    a.ok = true;
                    a.readyAt = s;
                    return finish();
                }
                if (cmd === "tail -f /dev/null") {
                    a.ok = true;
                    a.readyAt = s;
                    return finish();
                }
                a.ok = true;
                a.readyAt = s;
                a.end = s + (m ? Number(m[1]) : 1);
                a.code = 0;
                return finish();
            }
            if (p.kind === "postgres") {
                const dir = p.dataDir!;
                if (this.fsRead(c, `${dir}/PG_VERSION`) === undefined) {
                    let pw = c.env.POSTGRES_PASSWORD ?? "";
                    if (!pw && c.env.POSTGRES_PASSWORD_FILE) {
                        const f = this.fsRead(c, c.env.POSTGRES_PASSWORD_FILE);
                        if (f === undefined) return die(`Error: could not read ${c.env.POSTGRES_PASSWORD_FILE}`);
                        pw = f.trim();
                    }
                    if (!pw) return die("Error: Database is uninitialized and superuser password is not specified.\n       You must specify POSTGRES_PASSWORD to a non-empty value for the superuser.");
                    if (!this.fsWrite(c, `${dir}/PG_VERSION`, "16")) return die(`initdb: error: could not create directory "${dir}": Read-only file system`);
                    this.fsWrite(c, `${dir}/auth`, pw);
                    this.fsWrite(c, `${dir}/user`, c.env.POSTGRES_USER || "postgres");
                    this.fsWrite(c, `${dir}/tables.json`, "{}");
                    say(s + 1, "PostgreSQL init process complete; ready for start up.");
                } else say(s + 1, "PostgreSQL Database directory appears to contain a database; Skipping initialization");
                say(s + p.ready, "database system is ready to accept connections");
                a.ok = true;
                a.readyAt = s + p.ready;
                return finish();
            }
            if (p.kind === "redis") {
                say(s + p.ready, "Ready to accept connections tcp");
                a.ok = true;
                a.readyAt = s + p.ready;
                return finish();
            }
            // web, app and job programs
            for (const v of p.requireEnv ?? []) if (!c.env[v]) return die(`Error: ${v} is not set`);
            let target: Ctr | undefined;
            for (const conn of p.connects ?? []) {
                const r = connect(c, conn, s + 1);
                if (typeof r === "string") return die(r);
                target = r;
                say(s + 1, `connected to ${conn.label} at ${r.name}`);
            }
            a.ok = true;
            a.readyAt = s + p.ready;
            if (p.kind === "job") {
                a.readyAt = s + 1;
                a.end = s + 1 + (p.job?.secs ?? 1);
                a.code = 0;
                if (p.job?.creates && target?.prog.kind === "postgres") {
                    const f = `${target.prog.dataDir}/tables.json`;
                    const tables = JSON.parse(this.fsRead(target, f) ?? "{}") as Record<string, unknown>;
                    tables[p.job.creates] = { cols: ["id"], rows: [], at: a.end };
                    this.fsWrite(target, f, JSON.stringify(tables));
                    say(a.end, `created table ${p.job.creates}`);
                }
                say(a.end, "migrations done");
            } else say(a.readyAt, p.kind === "web" ? "start worker processes" : `Server listening on port ${p.listen}`);
            return finish();
        };

        const depTime = (r: Ctr, cond: ServiceCfg["dependsOn"][string]): { t: number } | { error: string } => {
            const atts = attemptsOf(r);
            if (!atts.length) return { error: `dependency failed to start: container ${r.name} ${r.error ? "could not be created" : "is not running"}` };
            if (cond === "service_started") return { t: atts[0].start };
            const last = atts[atts.length - 1];
            if (cond === "service_healthy") {
                const evs = atts.flatMap((a) => a.events).sort((x, y) => x.t - y.t);
                const h = evs.find((e) => e.kind === "healthy");
                const u = evs.find((e) => e.kind === "unhealthy");
                if (h && (!u || h.t <= u.t)) return { t: h.t };
                return { error: `dependency failed to start: container ${r.name} ${!u && last.end !== undefined ? `exited (${last.code})` : "is unhealthy"}` };
            }
            const done = atts.find((a) => a.ok && a.end !== undefined && a.code === 0);
            if (done) return { t: done.end! };
            return { error: `dependency failed to start: container ${r.name} ${last.end !== undefined ? `exited (${last.code})` : "is still running"}` };
        };

        const startOf = (c: Ctr): { t: number } | { error: string } => {
            const m = startMemo.get(c);
            if (m) return m;
            let res: { t: number } | { error: string };
            if (c.error) res = { error: c.error };
            else {
                let t = base;
                res = { t };
                for (const [d, cond] of Object.entries(c.cfg.dependsOn)) {
                    for (const r of siblings(d)) {
                        const x = depTime(r, cond);
                        if ("error" in x) {
                            res = x;
                            break;
                        }
                        t = Math.max(t, x.t);
                    }
                    if ("error" in res) break;
                }
                if (!("error" in res)) res = { t };
            }
            startMemo.set(c, res);
            return res;
        };

        function attemptsOf(c: Ctr): Attempt[] {
            if (kept(c)) return [pseudo()];
            if (!tset.has(c)) return [];
            const memo = attMemo.get(c);
            if (memo) return memo;
            if (guard.has(c)) return [];
            guard.add(c);
            const st = startOf(c);
            const list: Attempt[] = [];
            if ("t" in st) {
                let s = st.t;
                for (let k = 0; ; k++) {
                    const a = tryStart(c, s);
                    list.push(a);
                    if (a.ok && a.end === undefined) break;
                    const pol = c.cfg.restart;
                    const again = pol === "always" || pol === "unless-stopped" || (pol === "on-failure" && a.code !== 0 && k < c.cfg.maxRetries);
                    if (!again) break;
                    a.next = (a.end ?? s) + Math.min(2 ** k, 60);
                    if (a.next > base + CAP) break;
                    s = a.next;
                }
            }
            guard.delete(c);
            attMemo.set(c, list);
            return list;
        }

        // 1. every start time
        let last = base;
        for (const c of targets) {
            const st = startOf(c);
            if ("t" in st && attemptsOf(c).length) last = Math.max(last, st.t);
        }
        const now = last + SETTLE;
        // 2. the state of every container at `now`
        for (const c of targets) {
            const st = startOf(c);
            c.restarts = 0;
            c.logs = [];
            c.ports = c.ports ?? [];
            const atts = "t" in st ? attemptsOf(c).filter((a) => a.start <= now) : [];
            if (!atts.length) {
                c.state = "created";
                c.health = "none";
                continue;
            }
            const a = atts[atts.length - 1];
            c.restarts = atts.length - 1;
            c.startedAt = a.start;
            c.logs = atts.flatMap((x) => x.log).filter((l) => l.t <= now).sort((x, y) => x.t - y.t);
            if (a.end !== undefined && a.end <= now) {
                c.state = a.next !== undefined ? "restarting" : "exited";
                c.exitCode = a.code;
                c.endedAt = a.end;
                c.health = "none";
            } else {
                c.state = "running";
                c.exitCode = 0;
                const evs = a.events.filter((e) => e.t <= now);
                const lastEv = evs[evs.length - 1];
                c.health = !c.cfg.healthcheck ? "none" : lastEv ? lastEv.kind : "starting";
            }
        }
        this.clock = now;
        const out = new Map<Ctr, { t: number } | { error: string }>();
        for (const c of targets) out.set(c, startOf(c));
        return out;
    }

    // ---------- creating containers ----------
    private makeContainer(s: ServiceCfg, index: number, prog: Program, env: Record<string, string>): Ctr {
        this.seq++;
        const name = s.containerName ?? `${this.project}-${s.name}-${index}`;
        const nets = s.networks.length ? s.networks : ["default"];
        const c: Ctr = {
            id: hex(this.seq),
            name,
            service: s.name,
            index,
            cfg: s,
            hash: "",
            image: this.imageRef(s),
            prog,
            state: "created",
            health: "none",
            exitCode: 0,
            restarts: 0,
            startedAt: 0,
            endedAt: 0,
            layer: {},
            env,
            ports: [],
            networks: nets,
            ip: `172.18.0.${this.seq + 1}`,
            mounts: [],
            logs: [],
        };
        if (prog.webRoot) c.layer[`${prog.webRoot}/index.html`] = NGINX_WELCOME;
        // volumes
        for (const v of s.volumes) {
            if (v.kind === "bind") c.mounts.push({ kind: "bind", source: v.source, target: v.target, ro: v.ro });
            else {
                const full = v.kind === "named" ? `${this.project}_${v.source}` : `anon_${hex(this.seq * 31 + c.mounts.length)}`;
                let vol = this.volumes.find((x) => x.name === full);
                if (!vol) {
                    vol = { name: full, files: {}, anon: v.kind === "anon" };
                    this.volumes.push(vol);
                }
                // Docker copies the image's files into an empty named volume the first time it is mounted
                if (prog.webRoot && v.target === prog.webRoot && Object.keys(vol.files).length === 0) vol.files["/index.html"] = NGINX_WELCOME;
                c.mounts.push({ kind: v.kind, source: full, target: v.target, ro: v.ro });
            }
        }
        for (const sec of s.secrets) c.mounts.push({ kind: "secret", source: this.cfgSecrets[sec], target: `/run/secrets/${sec}`, ro: true });
        c.hash = JSON.stringify([{ ...s, replicas: 0 }, env, c.image]);
        return c;
    }
    private cfgSecrets: Record<string, string> = {};

    private remove(c: Ctr) {
        this.containers = this.containers.filter((x) => x !== c);
    }

    // ---------- commands ----------
    run(line: string): Result {
        const lines: Line[] = [];
        let code = 0;
        let data: Result["data"];
        const out = (text: string) => lines.push({ kind: "out", text });
        const err = (text: string) => {
            lines.push({ kind: "err", text });
            code = code || 1;
        };
        const info = (text: string) => lines.push({ kind: "info", text });
        const argv = shellSplit(line.trim());
        const finish = (): Result => ({ lines, code, text: lines.map((l) => l.text).join("\n"), data });
        if (!argv.length) return finish();

        const tool = argv[0];
        if (tool === "docker-compose") {
            info("docker-compose (with a dash) is the old Compose v1, which is retired. Use `docker compose`. Running it that way for you.");
            return this.merge(lines, this.compose(argv.slice(1)), finish);
        }
        if (tool === "docker" && argv[1] === "compose") return this.merge(lines, this.compose(argv.slice(2)), finish);
        if (tool === "docker" && argv[1] === "volume" && argv[2] === "ls") {
            out("DRIVER    VOLUME NAME");
            for (const v of this.volumes) out(`local     ${v.name}`);
            return finish();
        }
        if (tool === "docker" && argv[1] === "network" && argv[2] === "ls") {
            out("NETWORK ID     NAME      DRIVER    SCOPE");
            for (const n of ["bridge", "host", "none"]) out(`${hex(n.length).slice(0, 12)}   ${n.padEnd(9)} ${n === "bridge" ? "bridge" : "null"}     local`);
            for (const n of this.networks) out(`${hex(n.length * 3).slice(0, 12)}   ${n}   bridge    local`);
            return finish();
        }
        if (tool === "docker" && argv[1] === "ps") {
            out("CONTAINER ID   IMAGE   NAMES   STATUS");
            for (const c of this.containers.filter((x) => x.state === "running")) out(`${c.id.slice(0, 12)}   ${c.image}   ${c.name}   ${this.status(c)}`);
            return finish();
        }
        if (tool === "curl") {
            const r = this.curl(argv.slice(1));
            r.lines.forEach((l) => lines.push(l));
            return { lines, code: r.code, text: lines.map((l) => l.text).join("\n"), data: r.data };
        }
        if (tool === "cat" && argv[1]) {
            const f = argv[1].replace(/^\.\//, "");
            if (this.files[f] === undefined) err(`cat: ${argv[1]}: No such file or directory`);
            else out(this.files[f].replace(/\n$/, ""));
            return finish();
        }
        if (tool === "ls") {
            const names = new Set<string>();
            for (const f of Object.keys(this.files)) names.add(f.split("/")[0] + (f.includes("/") ? "/" : ""));
            out([...names].sort().join("  "));
            return finish();
        }
        if (tool === "docker") err(`docker ${argv.slice(1).join(" ")}: only \`docker compose ...\`, \`docker ps\`, \`docker volume ls\` and \`docker network ls\` work in this practice terminal`);
        else err(`${tool}: command not found. Try: docker compose up -d`);
        return finish();
    }

    private merge(lines: Line[], r: Result, finish: () => Result): Result {
        lines.push(...r.lines);
        const f = finish();
        return { ...f, code: r.code, data: r.data };
    }

    private status(c: Ctr): string {
        const now = this.clock;
        if (c.state === "running") return `Up ${fmtAgo(now - c.startedAt)}${c.health === "healthy" ? " (healthy)" : c.health === "starting" ? " (health: starting)" : c.health === "unhealthy" ? " (unhealthy)" : ""}`;
        if (c.state === "restarting") return `Restarting (${c.exitCode}) ${fmtAgo(now - c.endedAt)} ago`;
        if (c.state === "exited") return `Exited (${c.exitCode}) ${fmtAgo(now - c.endedAt)} ago`;
        return "Created";
    }

    private compose(args: string[]): Result {
        const lines: Line[] = [];
        const out = (t: string) => lines.push({ kind: "out", text: t });
        const err = (t: string) => lines.push({ kind: "err", text: t });
        const warn = (ws: string[]) => ws.forEach((w) => lines.push({ kind: "info", text: `WARN[0000] ${w}` }));
        const done = (code = 0, data?: Result["data"]): Result => ({ lines, code, text: lines.map((l) => l.text).join("\n"), data });

        const fileArgs: string[] = [];
        const profiles: string[] = [];
        let i = 0;
        for (; i < args.length && args[i].startsWith("-"); i++) {
            const a = args[i];
            if (a === "-f" || a === "--file") fileArgs.push(args[++i]?.replace(/^\.\//, "") ?? "");
            else if (a === "--profile") profiles.push(args[++i] ?? "");
            else if (a === "-p" || a === "--project-name" || a === "--env-file") i++;
            else {
                err(`unknown flag: ${a}`);
                return done(1);
            }
        }
        const sub = args[i];
        const rest = args.slice(i + 1);
        if (!sub) {
            err("Usage: docker compose [-f FILE] [--profile NAME] COMMAND  (up, down, ps, logs, exec, config, stop, start, restart)");
            return done(1);
        }
        const flags = new Set(rest.filter((x) => x.startsWith("-")));
        const positional: string[] = [];
        const scale: Record<string, number> = {};
        for (let k = 0; k < rest.length; k++) {
            const a = rest[k];
            if (a === "--scale") {
                const m = /^(\S+)=(\d+)$/.exec(rest[++k] ?? "");
                if (m) scale[m[1]] = Number(m[2]);
            } else if (a === "--tail") k++;
            else if (!a.startsWith("-")) positional.push(a);
        }
        if (!["up", "down", "ps", "logs", "exec", "config", "stop", "start", "restart", "build", "run"].includes(sub)) {
            err(`docker compose ${sub} is not available in this practice terminal. Try up, down, ps, logs, exec, config, stop, start or restart.`);
            return done(1);
        }

        const profs = [...profiles, ...(parseEnvFile(this.files[".env"] ?? "").COMPOSE_PROFILES?.split(",") ?? [])].filter(Boolean);
        const cfg = loadConfig(this.files, { fileArgs, profiles: profs });
        if (cfg.error) {
            warn(cfg.warnings);
            err(cfg.error);
            return done(1);
        }
        this.project = cfg.project;

        if (sub === "config") {
            if (flags.has("-q") || flags.has("--quiet")) {
                warn(cfg.warnings);
                return done(0);
            }
            warn(cfg.warnings);
            if (flags.has("--services")) cfg.services.forEach((s) => out(s.name));
            else out(stringify(configView(cfg)).trimEnd());
            return done(0);
        }
        if (sub === "run") {
            err("docker compose run is not available in this practice terminal. Use `up` or `exec`.");
            return done(1);
        }
        if (sub === "build") {
            warn(cfg.warnings);
            for (const s of cfg.services.filter((x) => x.build !== undefined)) {
                const p = this.program(s);
                if (typeof p === "string") {
                    err(p);
                    return done(1);
                }
                this.built.add(this.imageRef(s));
                out(` ✔ Image ${this.imageRef(s)}  Built`);
            }
            return done(0);
        }
        if (sub === "ps") {
            warn(cfg.warnings);
            const all = flags.has("-a") || flags.has("--all");
            const rows = [["NAME", "IMAGE", "SERVICE", "STATUS", "PORTS"]];
            for (const c of [...this.containers].sort((a, b) => a.name.localeCompare(b.name))) {
                if (positional.length && !positional.includes(c.service)) continue;
                if (!all && c.state !== "running" && c.state !== "restarting") continue;
                const ports = c.state === "running" ? (c.ports.length ? c.ports.map((p) => `${p.hostIp}:${p.host}->${p.container}/${p.proto}`) : c.prog.listen ? [`${c.prog.listen}/tcp`] : []) : [];
                rows.push([c.name, c.image, c.service, this.status(c), ports.join(", ")]);
            }
            const w = rows[0].map((_, k) => Math.max(...rows.map((r) => r[k].length)));
            for (const r of rows) out(r.map((cell, k) => (k === r.length - 1 ? cell : cell.padEnd(w[k] + 2))).join("").trimEnd());
            return done(0);
        }
        if (sub === "logs") {
            const list = this.containers.filter((c) => !positional.length || positional.includes(c.service));
            if (positional.length && positional.some((p) => !this.containers.some((c) => c.service === p))) {
                err(`no such service: ${positional.find((p) => !this.containers.some((c) => c.service === p))}`);
                return done(1);
            }
            const w = Math.max(0, ...list.map((c) => c.name.length));
            const all = list.flatMap((c) => c.logs.map((l) => ({ c, ...l }))).sort((a, b) => a.t - b.t || a.c.name.localeCompare(b.c.name));
            const tailIdx = rest.indexOf("--tail");
            const n = tailIdx >= 0 ? Number(rest[tailIdx + 1]) : all.length;
            for (const l of all.slice(-n)) for (const t of l.text.split("\n")) out(`${l.c.name.padEnd(w)}  | ${t}`);
            return done(0);
        }
        if (sub === "exec") {
            const svcName = positional[0];
            const cmdWords = rest.slice(rest.indexOf(svcName) + 1);
            if (!svcName || !cmdWords.length) {
                err("Usage: docker compose exec SERVICE COMMAND");
                return done(1);
            }
            const known = cfg.services.some((s) => s.name === svcName);
            if (!known) {
                err(`no such service: ${svcName}`);
                return done(1);
            }
            const c = this.containers.find((x) => x.service === svcName && x.state === "running");
            if (!c) {
                err(`service "${svcName}" is not running`);
                return done(1);
            }
            const r = this.exec(c, cmdWords);
            for (const l of r.out) out(l);
            for (const l of r.err) err(l);
            return done(r.code, { body: r.out.join("\n") });
        }

        // up, down, stop, start, restart
        const svcFilter = (names: string[]) => this.containers.filter((c) => !names.length || names.includes(c.service));
        if (sub === "down") {
            warn(cfg.warnings);
            const withVolumes = flags.has("-v") || flags.has("--volumes");
            const gone = [...this.containers];
            for (const c of gone) out(` ✔ Container ${c.name}  Removed`);
            this.containers = [];
            for (const n of this.networks) out(` ✔ Network ${n}  Removed`);
            this.networks = [];
            if (withVolumes) {
                for (const v of this.volumes) out(` ✔ Volume ${v.name}  Removed`);
                this.volumes = [];
            }
            this.clock += 5;
            if (!gone.length) out("Nothing to remove.");
            return done(0);
        }
        if (sub === "stop" || sub === "restart") {
            const list = svcFilter(positional).filter((c) => c.state === "running" || c.state === "restarting");
            for (const c of list) {
                c.state = "exited";
                c.exitCode = 0;
                c.endedAt = this.clock;
                c.health = "none";
                c.ports = [];
                if (sub === "stop") out(` ✔ Container ${c.name}  Stopped`);
            }
            this.clock += 1;
            if (sub === "stop") return done(0);
        }
        if (sub === "start" || sub === "restart") {
            const targets = svcFilter(positional).filter((c) => c.state !== "running");
            if (!targets.length && sub === "start") {
                err("no container to start");
                return done(1);
            }
            const alloc = this.allocate(targets);
            const base = this.clock;
            const res = this.simulate(targets, base);
            for (const c of targets) {
                const e = alloc.get(c);
                if (e) {
                    err(`Error response from daemon: ${e}`);
                    continue;
                }
                const r = res.get(c)!;
                out(` ✔ Container ${c.name}  ${"t" in r ? "Started" : "Error"}`);
                if ("error" in r) err(r.error);
            }
            return done(lines.some((l) => l.kind === "err") ? 1 : 0);
        }
        return this.up(cfg, fileArgs, positional, scale, lines, warn);
    }

    /** Give host ports to containers that are about to start. Returns an error text for the ones that cannot get them. */
    private allocate(targets: Ctr[]): Map<Ctr, string> {
        const errors = new Map<Ctr, string>();
        const taken = new Map<string, Ctr | "laptop">();
        for (const p of this.busyPorts) taken.set(`tcp:${p}`, "laptop");
        for (const c of this.containers) if (!targets.includes(c) && (c.state === "running" || c.state === "restarting")) for (const b of c.ports) taken.set(`${b.proto}:${b.host}`, c);
        for (const c of targets) {
            c.error = undefined;
            c.ports = [];
            const got: Binding[] = [];
            for (const p of c.cfg.ports) {
                let host = p.host;
                if (host === null) host = this.ephemeral++;
                else if (p.hostEnd) {
                    const free = Array.from({ length: p.hostEnd - p.host! + 1 }, (_, k) => p.host! + k).find((x) => !taken.has(`${p.proto}:${x}`));
                    if (free === undefined) {
                        errors.set(c, `no free host port in range ${p.host}-${p.hostEnd}`);
                        break;
                    }
                    host = free;
                }
                const who = taken.get(`${p.proto}:${host}`);
                if (who === "laptop") {
                    errors.set(c, `ports are not available: exposing port ${p.proto.toUpperCase()} ${p.hostIp}:${host} -> 127.0.0.1:0: listen ${p.proto} ${p.hostIp}:${host}: bind: address already in use`);
                    break;
                }
                if (who) {
                    errors.set(c, `driver failed programming external connectivity on endpoint ${c.name}: Bind for ${p.hostIp}:${host} failed: port is already allocated`);
                    break;
                }
                got.push({ hostIp: p.hostIp, host, container: p.container, proto: p.proto });
            }
            if (errors.has(c)) {
                c.error = errors.get(c);
                continue;
            }
            for (const b of got) taken.set(`${b.proto}:${b.host}`, c);
            c.ports = got;
        }
        return errors;
    }

    private up(cfg: Config, fileArgs: string[], names: string[], scale: Record<string, number>, lines: Line[], warn: (w: string[]) => void): Result {
        const out = (t: string) => lines.push({ kind: "out", text: t });
        const err = (t: string) => lines.push({ kind: "err", text: t });
        const done = (code = 0): Result => ({ lines, code, text: lines.map((l) => l.text).join("\n") });
        warn(cfg.warnings);
        const sel = selectServices(cfg, names, this.files, fileArgs);
        if (sel.error) {
            err(sel.error);
            return done(1);
        }
        const services = sel.services;
        this.cfgSecrets = cfg.secrets;
        // before anything starts: images, build folders, env files, secret files
        const progs = new Map<string, Program>();
        const envs = new Map<string, Record<string, string>>();
        for (const s of services) {
            const p = this.program(s);
            if (typeof p === "string") {
                out(` ✘ Image ${this.imageRef(s)}  Error`);
                err(`Error response from daemon: ${p}`);
                return done(1);
            }
            const e = this.envOf(s);
            if (typeof e === "string") {
                err(e);
                return done(1);
            }
            for (const sec of s.secrets) {
                if (this.files[cfg.secrets[sec]] === undefined) {
                    err(`Error response from daemon: invalid mount config for type "bind": bind source path does not exist: ~/${this.project}/${cfg.secrets[sec]}`);
                    return done(1);
                }
            }
            progs.set(s.name, p);
            envs.set(s.name, e);
            if (s.build !== undefined && !this.built.has(this.imageRef(s))) {
                this.built.add(this.imageRef(s));
                out(` ✔ Image ${this.imageRef(s)}  Built`);
            }
        }
        // networks and volumes
        const usedNets = new Set(services.flatMap((s) => (s.networks.length ? s.networks : ["default"])));
        for (const n of [...usedNets].sort()) {
            const full = this.fullNet(n);
            if (!this.networks.includes(full)) {
                this.networks.push(full);
                out(` ✔ Network ${full}  Created`);
            }
        }
        const volsBefore = new Set(this.volumes.map((v) => v.name));
        // plan the containers
        type Plan = { c: Ctr; status: "Created" | "Started" | "Running" | "Recreated" };
        const plan: Plan[] = [];
        for (const s of services) {
            const n = scale[s.name] ?? s.replicas;
            const prog = progs.get(s.name)!;
            const env = envs.get(s.name)!;
            const existing = this.containers.filter((c) => c.service === s.name);
            for (const c of existing) if (c.index > n) this.remove(c);
            for (let idx = 1; idx <= n; idx++) {
                const ex = existing.find((c) => c.index === idx);
                const hash = JSON.stringify([{ ...s, replicas: 0 }, env, this.imageRef(s)]);
                if (ex && ex.hash === hash) {
                    plan.push({ c: ex, status: ex.state === "running" ? "Running" : "Started" });
                    continue;
                }
                if (ex) this.remove(ex);
                const c = this.makeContainer(s, idx, prog, env);
                this.containers.push(c);
                plan.push({ c, status: ex ? "Recreated" : "Created" });
            }
        }
        for (const v of this.volumes) if (!volsBefore.has(v.name) && !v.anon) out(` ✔ Volume "${v.name}"  Created`);
        const targets = plan.filter((p) => p.status !== "Running").map((p) => p.c);
        const allocErr = this.allocate(targets);
        const base = this.clock;
        const res = this.simulate(targets, base);
        let failed = false;
        const dependedOnHealthy = new Set(targets.flatMap((c) => Object.entries(c.cfg.dependsOn).filter(([, cond]) => cond === "service_healthy").map(([d]) => d)));
        const order = [...plan].sort((a, b) => {
            const ta = res.get(a.c);
            const tb = res.get(b.c);
            const x = ta && "t" in ta ? ta.t : Infinity;
            const y = tb && "t" in tb ? tb.t : Infinity;
            return x - y || a.c.name.localeCompare(b.c.name);
        });
        const errors: string[] = [];
        for (const p of order) {
            const r = res.get(p.c);
            if (p.status === "Running") {
                out(` ✔ Container ${p.c.name}  Running`);
                continue;
            }
            if (allocErr.has(p.c)) {
                out(` ✘ Container ${p.c.name}  Error`);
                errors.push(`Error response from daemon: ${allocErr.get(p.c)}`);
                failed = true;
                continue;
            }
            if (r && "error" in r) {
                out(` ✘ Container ${p.c.name}  ${p.c.state === "created" ? "Created" : "Error"}`);
                if (!errors.includes(r.error)) errors.push(r.error);
                failed = true;
                continue;
            }
            const word = p.c.cfg.healthcheck && dependedOnHealthy.has(p.c.service) ? "Healthy" : p.status === "Created" || p.status === "Recreated" ? "Started" : p.status;
            out(` ✔ Container ${p.c.name}  ${word}  ${(((r as { t: number }).t ?? base) - base).toFixed(1)}s`);
        }
        for (const e of errors) err(e);
        return done(failed ? 1 : 0);
    }

    // ---------- curl from the laptop ----------
    private curl(args: string[]): Result {
        const lines: Line[] = [];
        const url = args.find((a) => !a.startsWith("-")) ?? "";
        const m = /^(?:https?:\/\/)?([^:/]+)(?::(\d+))?(\/.*)?$/.exec(url);
        const fail = (code: number, text: string): Result => ({ lines: [{ kind: "err", text }], code, text });
        if (!m) return fail(3, "curl: (3) URL rejected: Bad hostname");
        const host = m[1];
        const port = m[2] ? Number(m[2]) : 80;
        if (!["localhost", "127.0.0.1"].includes(host)) return fail(6, `curl: (6) Could not resolve host: ${host}. (This practice curl only reaches localhost.)`);
        const c = this.containers.find((x) => x.state === "running" && x.ports.some((b) => b.host === port));
        if (!c) return fail(7, `curl: (7) Failed to connect to localhost port ${port} after 0 ms: Couldn't connect to server`);
        const b = c.ports.find((x) => x.host === port)!;
        if (c.prog.listen !== b.container) return fail(52, "curl: (52) Empty reply from server");
        let body = c.prog.body ?? "OK";
        let status = 200;
        if (c.prog.webRoot) {
            const f = this.fsRead(c, `${c.prog.webRoot}/index.html`);
            if (f === undefined) {
                status = 403;
                body = "<html><head><title>403 Forbidden</title></head><body><center><h1>403 Forbidden</h1></center><hr><center>nginx</center></body></html>";
            } else body = f;
        }
        for (const l of body.split("\n")) lines.push({ kind: "out", text: l });
        return { lines, code: 0, text: lines.map((l) => l.text).join("\n"), data: { status, body } };
    }

    // ---------- exec inside a container ----------
    private exec(c: Ctr, w: string[]): { out: string[]; err: string[]; code: number } {
        const out: string[] = [];
        const err: string[] = [];
        const ok = (code = 0) => ({ out, err, code });
        const bad = (msg: string, code = 1) => {
            err.push(msg);
            return { out, err, code };
        };
        const cmd = w[0];
        if ((cmd === "sh" || cmd === "bash") && w[1] === "-c" && w[2] !== undefined) {
            let code = 0;
            for (const part of w[2].split(/\s*(?:&&|;)\s*/).filter(Boolean)) {
                const r = this.exec(c, shellSplit(part));
                out.push(...r.out);
                err.push(...r.err);
                code = r.code;
                if (code) break;
            }
            return ok(code);
        }
        const redir = w.findIndex((x) => x === ">" || x === ">>");
        if (redir > 0) {
            const inner = this.exec(c, w.slice(0, redir));
            const path = w[redir + 1];
            if (!path) return bad("sh: syntax error: unexpected newline");
            const prev = w[redir] === ">>" ? (this.fsRead(c, path) ?? "") : "";
            if (!this.fsWrite(c, path, prev + inner.out.join("\n") + (inner.out.length ? "\n" : ""))) return bad(`sh: can't create ${path}: Read-only file system`);
            return { out: [], err: inner.err, code: inner.code };
        }
        const names = (h: string) => this.containers.find((x) => x.networks.some((n) => c.networks.includes(n)) && [x.service, x.cfg.containerName ?? "", x.name, ...x.networks.flatMap((n) => x.cfg.aliases[n] ?? [])].includes(h));
        switch (cmd) {
            case "echo":
                out.push(w.slice(1).join(" "));
                return ok();
            case "hostname":
                out.push(c.id.slice(0, 12));
                return ok();
            case "whoami":
                out.push("root");
                return ok();
            case "env":
            case "printenv": {
                if (cmd === "printenv" && w[1]) {
                    if (c.env[w[1]] === undefined) return ok(1);
                    out.push(c.env[w[1]]);
                    return ok();
                }
                for (const k of Object.keys(c.env).sort()) out.push(`${k}=${c.env[k]}`);
                out.push(`HOSTNAME=${c.id.slice(0, 12)}`);
                return ok();
            }
            case "cat": {
                const t = this.fsRead(c, w[1] ?? "");
                if (t === undefined) return bad(`cat: can't open '${w[1]}': No such file or directory`);
                out.push(...t.replace(/\n$/, "").split("\n"));
                return ok();
            }
            case "touch":
                if (!this.fsWrite(c, w[1] ?? "", this.fsRead(c, w[1] ?? "") ?? "")) return bad(`touch: ${w[1]}: Read-only file system`);
                return ok();
            case "ls": {
                const l = this.fsList(c, w.find((x, k) => k > 0 && !x.startsWith("-")) ?? "/");
                if (!l) return bad(`ls: ${w[1]}: No such file or directory`);
                out.push(...l);
                return ok();
            }
            case "getent":
            case "nslookup":
            case "ping":
            case "nc": {
                const host = w.slice(1).filter((x) => !x.startsWith("-") && !/^\d+$/.test(x) && x !== "hosts").pop() ?? "";
                const t = LOCAL.includes(host) ? c : names(host);
                if (!t) {
                    if (cmd === "ping") return bad(`ping: bad address '${host}'`, 1);
                    if (cmd === "nc") return bad(`nc: bad address '${host}'`, 1);
                    if (cmd === "nslookup") return bad(`** server can't find ${host}: NXDOMAIN`, 1);
                    return ok(2);
                }
                if (cmd === "getent") out.push(`${t.ip.padEnd(15)} ${host}`);
                else if (cmd === "nslookup") out.push(`Name:   ${host}`, `Address: ${t.ip}`);
                else if (cmd === "ping") out.push(`PING ${host} (${t.ip}): 56 data bytes`, `64 bytes from ${t.ip}: seq=0 ttl=64 time=0.1 ms`);
                else {
                    const port = Number(w[w.length - 1]);
                    if (t.prog.listen !== port || t.state !== "running") return bad(`nc: ${host} (${t.ip}:${port}): Connection refused`);
                    out.push(`${host} (${t.ip}:${port}) open`);
                }
                return ok();
            }
            case "wget":
            case "curl": {
                if (!c.prog.tools.includes(cmd)) return bad(`sh: ${cmd}: not found`, 127);
                const url = w.slice(1).find((x) => !x.startsWith("-")) ?? "";
                const m = /^(?:https?:\/\/)?([^:/]+)(?::(\d+))?/.exec(url);
                if (!m) return bad(`${cmd}: bad address`);
                const port = m[2] ? Number(m[2]) : 80;
                const t = LOCAL.includes(m[1]) ? c : names(m[1]);
                if (!t) return bad(cmd === "wget" ? `wget: bad address '${m[1]}'` : `curl: (6) Could not resolve host: ${m[1]}`, cmd === "wget" ? 1 : 6);
                if (t.prog.listen !== port || t.state !== "running") return bad(cmd === "wget" ? `wget: can't connect to remote host (${t.ip}): Connection refused` : `curl: (7) Failed to connect to ${m[1]} port ${port}`, cmd === "wget" ? 1 : 7);
                out.push(t.prog.webRoot ? (this.fsRead(t, `${t.prog.webRoot}/index.html`) ?? "403 Forbidden") : (t.prog.body ?? "OK"));
                return ok();
            }
            case "pg_isready":
                if (c.prog.kind !== "postgres") return bad("sh: pg_isready: not found", 127);
                out.push("/var/run/postgresql:5432 - accepting connections");
                return ok();
            case "redis-cli": {
                if (c.prog.kind !== "redis") return bad("sh: redis-cli: not found", 127);
                const a = w[1]?.toLowerCase();
                const f = "/data/dump.json";
                const db = JSON.parse(this.fsRead(c, f) ?? "{}") as Record<string, string>;
                if (a === "ping") out.push("PONG");
                else if (a === "set" && w[2] !== undefined) {
                    db[w[2]] = w[3] ?? "";
                    this.fsWrite(c, f, JSON.stringify(db));
                    out.push("OK");
                } else if (a === "get") out.push(db[w[2]] ?? "(nil)");
                else if (a === "dbsize") out.push(`(integer) ${Object.keys(db).length}`);
                else return bad("ERR unknown command");
                return ok();
            }
            case "psql": {
                if (c.prog.kind !== "postgres") return bad("sh: psql: not found", 127);
                const sqlIdx = w.indexOf("-c");
                const sql = sqlIdx >= 0 ? (w[sqlIdx + 1] ?? "") : "";
                const f = `${c.prog.dataDir}/tables.json`;
                const tables = JSON.parse(this.fsRead(c, f) ?? "{}") as Record<string, { cols: string[]; rows: string[][] }>;
                for (const stmt of sql.split(";").map((x) => x.trim()).filter(Boolean)) {
                    let m = /^create table (\w+)\s*\(([^)]*)\)$/i.exec(stmt);
                    if (m) {
                        tables[m[1]] = { cols: m[2].split(",").map((x) => x.trim().split(/\s+/)[0]), rows: [] };
                        out.push("CREATE TABLE");
                        continue;
                    }
                    m = /^insert into (\w+)\s+values\s*(.+)$/i.exec(stmt);
                    if (m) {
                        const t = tables[m[1]];
                        if (!t) return bad(`ERROR:  relation "${m[1]}" does not exist`);
                        const tuples = [...m[2].matchAll(/\(([^)]*)\)/g)].map((x) => x[1].split(",").map((v) => v.trim().replace(/^'|'$/g, "")));
                        t.rows.push(...tuples);
                        out.push(`INSERT 0 ${tuples.length}`);
                        continue;
                    }
                    m = /^select (\*|count\(\*\)) from (\w+)$/i.exec(stmt);
                    if (m) {
                        const t = tables[m[2]];
                        if (!t) return bad(`ERROR:  relation "${m[2]}" does not exist`);
                        if (m[1] === "*") {
                            const widths = t.cols.map((h, k) => Math.max(h.length, ...t.rows.map((r) => (r[k] ?? "").length)));
                            out.push(" " + t.cols.map((h, k) => h.padEnd(widths[k])).join(" | "));
                            out.push(widths.map((x) => "-".repeat(x + 2)).join("+"));
                            for (const r of t.rows) out.push(" " + t.cols.map((_, k) => (r[k] ?? "").padEnd(widths[k])).join(" | "));
                            out.push(`(${t.rows.length} row${t.rows.length === 1 ? "" : "s"})`);
                        } else out.push(" count", "-------", ` ${String(t.rows.length).padStart(5)}`, "(1 row)");
                        continue;
                    }
                    return bad(`ERROR:  this practice psql only knows CREATE TABLE, INSERT INTO ... VALUES and SELECT * / count(*) FROM`);
                }
                this.fsWrite(c, f, JSON.stringify(tables));
                return ok();
            }
            default:
                return bad(`OCI runtime exec failed: exec failed: unable to start container process: exec: "${cmd}": executable file not found in $PATH: unknown`, 126);
        }
    }

    /** The files compose would read, for the title bar of the picture */
    composeFileNames(fileArgs: string[] = []): string[] {
        return composeFiles(this.files, fileArgs);
    }
}
