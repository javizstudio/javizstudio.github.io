/* eslint-disable @typescript-eslint/no-explicit-any */
// The pretend Docker Engine on your laptop: images, containers, volumes, networks and time.

import { CATALOG, findBase, splitRef, SIZES, type ImageConfig, type Layer } from "./images";
import { containerExec } from "./inside";
import type { AwsState } from "./aws";

export type Image = {
    id: string;
    tags: string[];
    layers: Layer[];
    config: ImageConfig;
    bins: string[];
    created: number;
    /** Built locally with docker build (vs pulled) */
    built?: boolean;
    /** CPU platforms the image has, e.g. ["linux/amd64", "linux/arm64"]. See platformsOf for the defaults. */
    platforms?: string[];
    /** When it was pushed (registry copies only) */
    pushedAt?: number;
};

/** The laptop's address on the office Wi-Fi: other people reach published ports there */
export const LAN_IP = "192.168.1.23";
/** Where a published port can be reached from: 127.0.0.1 only from this machine */
export const reachable = (p: { ip?: string }, from: string) => !p.ip || p.ip === "0.0.0.0" || p.ip === from || (from === "localhost" && p.ip === "127.0.0.1");
export const portLabel = (p: { host: number; container: number; ip?: string }) => `${p.ip ?? "0.0.0.0"}:${p.host}->${p.container}/tcp`;

/** This laptop is a Mac with an Apple chip */
export const HOST_PLATFORM = "linux/arm64";
/** Official images are multi-platform. Your own builds are only for the machine that built them, unless you ask for more. */
export const platformsOf = (img: Image): string[] => img.platforms ?? (img.built ? [HOST_PLATFORM] : ["linux/amd64", HOST_PLATFORM]);
/** The architecture docker inspect shows: the host's if the image has it */
export const archOf = (img: Image, host = HOST_PLATFORM): string => (platformsOf(img).includes(host) ? host : platformsOf(img)[0]).split("/")[1];
/** Registries anyone can pull from without docker login */
export const PUBLIC_REGISTRIES = ["gcr.io", "ghcr.io", "quay.io", "public.ecr.aws", "registry.k8s.io"];

export type Mount = { type: "volume" | "bind"; source: string; target: string; readOnly: boolean };

export type Program =
    | { kind: "exit"; code: number; output: string[]; stderr?: boolean; after: number }
    | { kind: "server"; app: "nginx" | "node" | "python" | "redis" | "postgres" | "api" | "php"; port: number; message?: string; memMi: number; /** nginx proxy_pass: the containers it found at start, the port, and whether it adds X-Upstream */ proxy?: { host: string; port: number; ids: string[]; header: boolean }; /** Bytes of log written every tick (a chatty app) */ logRate?: number; readyAfter: number; growMi?: number; db?: string; /** The app has a SIGTERM handler (process.on("SIGTERM")) */ sigterm?: boolean; sigtermLog?: string }
    | { kind: "forever"; memMi?: number };

export type Container = {
    id: string;
    name: string;
    imageId: string;
    imageRef: string;
    cmd: string[];
    state: "created" | "running" | "exited" | "restarting" | "paused";
    exitCode: number;
    oomKilled: boolean;
    created: number;
    startedAt?: number;
    finishedAt?: number;
    /** Published ports. ip is where it listens on the laptop (127.0.0.1 = only this machine; none = every interface) */
    ports: { host: number; container: number; ip?: string }[];
    env: string[];
    mounts: Mount[];
    restart: "no" | "always" | "on-failure" | "unless-stopped";
    memoryMi?: number;
    user: string;
    workdir: string;
    /** The container's writable layer: files created or changed inside it */
    fs: Record<string, string>;
    logs: { t: number; err: boolean; text: string }[];
    networks: string[];
    ips: Record<string, string>;
    restartCount: number;
    autoRemove: boolean;
    labels: Record<string, string>;
    program?: Program;
    exitAt?: number;
    restartAt?: number;
    /** Explicitly stopped (restart policies don't bring it back) */
    stoppedByUser?: boolean;
    /** --read-only: the container's own filesystem can't be changed (volumes, binds and --tmpfs still can) */
    readOnlyRoot?: boolean;
    /** --tmpfs /tmp: in-memory folders that stay writable */
    tmpfs?: string[];
    capDrop?: string[];
    capAdd?: string[];
    securityOpt?: string[];
    /** --init: tini runs as PID 1 and passes signals on */
    init?: boolean;
    /** Seconds docker stop waits after SIGTERM before SIGKILL (--stop-timeout, compose stop_grace_period) */
    stopTimeout?: number;
    /** Size of the container's json-file log on disk (logs[] only keeps the last lines) */
    logBytes?: number;
    /** --log-opt max-size=10m --log-opt max-file=3 */
    logOpts?: Record<string, string>;
    logDriver?: string;
    /** Health check, from the image (HEALTHCHECK), docker run --health-cmd or compose */
    healthcheck?: { test: string; interval: number; retries: number; startPeriod?: number };
    health?: { status: "starting" | "healthy" | "unhealthy"; failingStreak: number; lastCheck?: number; log: string[] };
};

export type Volume = { name: string; created: number; files: Record<string, string>; labels: Record<string, string> };
export type Network = { name: string; id: string; driver: string; subnet: string; created: number; builtin?: boolean };

export const TICK_SECONDS = 2;
const ADJ = ["admiring", "brave", "clever", "dreamy", "eager", "festive", "gifted", "happy", "jolly", "keen", "lucid", "modest", "nifty", "optimistic", "peaceful", "quirky", "relaxed", "sharp", "trusting", "vibrant", "wizardly", "zealous"];
const NAMES = ["turing", "hopper", "lovelace", "curie", "einstein", "hamilton", "torvalds", "ritchie", "babbage", "noether", "johnson", "goldberg", "kare", "liskov", "knuth", "meitner"];

export class DockerHost {
    now = 0;
    images: Image[] = [];
    containers: Container[] = [];
    volumes: Volume[] = [];
    networks: Network[] = [];
    /** The project folder on your laptop (the Files tab). Also the build context. */
    files: Record<string, string> = {};
    /** Big folders that exist on disk but aren't shown as files (e.g. node_modules), in bytes */
    bulk: Record<string, number> = {};
    /** Build cache: cache key → layer */
    buildCache: Record<string, Layer> = {};
    /** Things lessons may check */
    memo: Record<string, any> = {};
    /** Remote registries (Amazon ECR): full image ref → image */
    registry: Record<string, Image> = {};
    /** Registries you're logged in to */
    logins: string[] = [];
    /** ECR repositories that exist */
    ecrRepos: string[] = [];
    /** The pretend AWS account: ECR repository settings, ECS task definitions and tasks (CloudWatch logs come from the tasks) */
    aws: AwsState = { repos: {}, taskDefs: {}, tasks: [], clusters: ["captain"] };
    /** Programs running on the laptop itself, outside Docker (port → what answers) */
    hostServices: Record<number, { name: string; body: string }> = {};
    /** What happened, for docker events */
    events: { t: number; type: "container" | "image" | "volume" | "network"; action: string; id: string; attrs: Record<string, string> }[] = [];
    /** BuildKit cache mounts (RUN --mount=type=cache,target=…): target → what's stored there, kept between builds */
    cacheMounts: Record<string, string[]> = {};
    version = 0;
    rng: () => number;
    private ipCounter: Record<string, number> = {};

    /** This machine's CPU platform. Your laptop is an arm64 Mac; prod-1 (incident mode) is an amd64 Linux server. */
    platform = HOST_PLATFORM;
    /** Docker Desktop can run other CPUs' images through emulation; a plain Linux server can't */
    emulation = true;
    /** Disk size for Docker's data, in bytes (undefined = plenty) */
    diskBytes?: number;

    constructor(opts: { seed?: number; platform?: string; emulation?: boolean; diskBytes?: number } = {}) {
        if (opts.platform) this.platform = opts.platform;
        if (opts.emulation !== undefined) this.emulation = opts.emulation;
        this.diskBytes = opts.diskBytes;
        let a = (opts.seed ?? Math.floor(Math.random() * 1e9)) >>> 0;
        this.rng = () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        this.networks = [
            { name: "bridge", id: this.hex(12), driver: "bridge", subnet: "172.17.0.0/16", created: 0, builtin: true },
            { name: "host", id: this.hex(12), driver: "host", subnet: "", created: 0, builtin: true },
            { name: "none", id: this.hex(12), driver: "null", subnet: "", created: 0, builtin: true },
        ];
        this.now = 3600 * 24 * 2;
    }

    touch() {
        this.version++;
    }
    hex(n: number) {
        return Array.from({ length: n }, () => "0123456789abcdef"[Math.floor(this.rng() * 16)]).join("");
    }
    randomName(): string {
        for (;;) {
            const n = `${ADJ[Math.floor(this.rng() * ADJ.length)]}_${NAMES[Math.floor(this.rng() * NAMES.length)]}`;
            if (!this.containers.some((c) => c.name === n)) return n;
        }
    }
    writeFile(name: string, text: string) {
        this.files[name] = text;
        this.touch();
    }
    deleteFile(name: string) {
        delete this.files[name];
        this.touch();
    }

    // ---------- images ----------
    imageByRef(ref: string): Image | undefined {
        const { repo, tag } = splitRef(ref);
        const full = `${repo}:${tag}`;
        return this.images.find((i) => i.tags.includes(full)) ?? this.images.find((i) => i.id.startsWith(ref.replace(/^sha256:/, "")) && ref.length >= 4);
    }
    imageSize(img: Image) {
        return img.layers.reduce((n, l) => n + l.size, 0);
    }
    /** Pull from the pretend registry. Returns the progress lines docker pull prints. */
    pull(ref: string): { image?: Image; lines: string[]; error?: string } {
        const { repo, tag } = splitRef(ref);
        const host = registryHost(ref);
        if (host !== "docker.io" && !PUBLIC_REGISTRIES.includes(host)) {
            // A private registry such as Amazon ECR
            const full = `${repo}:${tag}`;
            const path = repo.slice(host.length + 1);
            if (!this.logins.includes(host)) return { lines: [], error: `Head "https://${host}/v2/${path}/manifests/${tag}": no basic auth credentials` };
            const remote = this.registry[full];
            if (!remote) return { lines: [], error: `manifest for ${full} not found: manifest unknown: Requested image not found` };
            const have = new Set(this.images.flatMap((i) => i.layers.map((l) => l.id)));
            let img = this.images.find((i) => i.id === remote.id);
            if (!img) {
                img = { ...remote, tags: [] };
                this.images.push(img);
            }
            if (!img.tags.includes(full)) img.tags.push(full);
            this.memo.registryPull = full;
            this.touch();
            return { image: img, lines: [`${tag}: Pulling from ${path}`, ...remote.layers.filter((l) => l.size > 0).map((l) => `${l.id}: ${have.has(l.id) ? "Already exists" : "Pull complete"}`), `Digest: sha256:${this.hex(64)}`, `Status: Downloaded newer image for ${full}`, full] };
        }
        const found = findBase(ref);
        if (!found) {
            const known = CATALOG.some((b) => b.repo === repo);
            return { lines: [], error: known ? `manifest for ${repo}:${tag} not found: manifest unknown: manifest unknown` : `pull access denied for ${repo}, repository does not exist or may require 'docker login': denied: requested access to the resource is denied` };
        }
        const full = `${repo}:${tag}`;
        const have = new Set(this.images.flatMap((i) => i.layers.map((l) => l.id)));
        const from = host !== "docker.io" ? repo.slice(host.length + 1) : repo.includes("/") ? repo : "library/" + repo;
        const fullName = host !== "docker.io" ? full : `docker.io/${repo.includes("/") ? "" : "library/"}${full}`;
        const lines = [`${tag}: Pulling from ${from}`];
        for (const l of found.base.layers) lines.push(`${l.id}: ${have.has(l.id) ? "Already exists" : "Pull complete"}`);
        // Same content under another tag = same image id
        let img = this.images.find((i) => i.layers.length === found.base.layers.length && i.layers.every((l, k) => l.id === found.base.layers[k].id) && !i.built);
        const digest = this.hex(64);
        if (img) {
            if (img.tags.includes(full)) return { image: img, lines: [`${tag}: Pulling from ${from}`, `Digest: sha256:${digest}`, `Status: Image is up to date for ${full}`, fullName] };
            img.tags.push(full);
        } else {
            img = { id: this.hex(64), tags: [full], layers: found.base.layers.map((l) => ({ ...l })), config: JSON.parse(JSON.stringify(found.base.config)), bins: found.base.bins, created: this.now - found.base.ageDays * 86400 };
            this.images.push(img);
        }
        this.touch();
        lines.push(`Digest: sha256:${digest}`, `Status: Downloaded newer image for ${full}`, fullName);
        return { image: img, lines };
    }

    // ---------- files inside containers ----------
    /** All files of the image (later layers win) */
    imageFiles(img: Image): Record<string, string> {
        return Object.assign({}, ...img.layers.map((l) => l.files ?? {}));
    }
    mountFor(c: Container, path: string): { m: Mount; rel: string } | undefined {
        const m = c.mounts.filter((x) => path === x.target || path.startsWith(x.target.replace(/\/$/, "") + "/")).sort((a, b) => b.target.length - a.target.length)[0];
        return m ? { m, rel: path.slice(m.target.replace(/\/$/, "").length).replace(/^\//, "") } : undefined;
    }
    /** Where a path's files live: a volume, a folder in the project (bind mount), or the container layer */
    storeFor(c: Container, path: string): { files: Record<string, string>; key: string; kind: "volume" | "bind" | "container"; readOnly: boolean; label: string } {
        const hit = this.mountFor(c, path);
        if (hit?.m.type === "volume") {
            const v = this.volumes.find((x) => x.name === hit.m.source)!;
            return { files: v.files, key: hit.rel, kind: "volume", readOnly: hit.m.readOnly, label: `volume ${v.name}` };
        }
        if (hit?.m.type === "bind") {
            const prefix = hit.m.source.replace(/^\.\//, "").replace(/\/$/, "");
            // A single file mounted (e.g. a compose secret) has no rest of the path
            const key = prefix && prefix !== "." ? (hit.rel ? `${prefix}/${hit.rel}` : prefix) : hit.rel;
            return { files: this.files, key, kind: "bind", readOnly: hit.m.readOnly, label: `./${prefix} on your laptop` };
        }
        const tmp = c.tmpfs?.some((t) => path === t || path.startsWith(t.replace(/\/$/, "") + "/"));
        return { files: c.fs, key: path, kind: "container", readOnly: !!c.readOnlyRoot && !tmp, label: "the container's writable layer" };
    }
    readFile(c: Container, path: string): string | undefined {
        const s = this.storeFor(c, path);
        if (s.kind !== "container") return s.files[s.key];
        if (path in c.fs) return c.fs[path] === "\u0000deleted" ? undefined : c.fs[path];
        const img = this.images.find((i) => i.id === c.imageId);
        return img ? this.imageFiles(img)[path] : undefined;
    }
    listDir(c: Container, dir: string): string[] {
        const d = dir.replace(/\/$/, "") || "";
        const names = new Set<string>();
        const s = this.storeFor(c, d + "/x");
        if (s.kind !== "container") {
            const prefix = s.key.replace(/x$/, "");
            for (const k of Object.keys(s.files)) if (k.startsWith(prefix)) names.add(k.slice(prefix.length).split("/")[0]);
            if (s.kind === "bind") for (const k of Object.keys(this.bulk)) if (k.startsWith(prefix)) names.add(k.slice(prefix.length).split("/")[0]);
            return [...names].filter(Boolean).sort();
        }
        const img = this.images.find((i) => i.id === c.imageId);
        const all = { ...(img ? this.imageFiles(img) : {}), ...c.fs };
        for (const [k, v] of Object.entries(all)) if (k.startsWith(d + "/") && v !== "\u0000deleted") names.add(k.slice(d.length + 1).split("/")[0]);
        for (const m of c.mounts) if (m.target.startsWith(d + "/")) names.add(m.target.slice(d.length + 1).split("/")[0]);
        return [...names].filter(Boolean).sort();
    }

    // ---------- networks ----------
    nextIp(net: string): string {
        const n = this.networks.find((x) => x.name === net);
        const base = n?.subnet.split(".").slice(0, 2).join(".") ?? "172.17";
        this.ipCounter[net] = (this.ipCounter[net] ?? 1) + 1;
        return `${base}.0.${this.ipCounter[net]}`;
    }

    // ---------- containers ----------
    container(ref: string): Container | undefined {
        return this.containers.find((c) => c.name === ref || c.name === ref.replace(/^\//, "")) ?? (ref.length >= 3 ? this.containers.find((c) => c.id.startsWith(ref)) : undefined);
    }
    envOf(c: Container): Record<string, string> {
        const img = this.images.find((i) => i.id === c.imageId);
        return Object.fromEntries([...(img?.config.Env ?? []), ...c.env].map((e) => [e.split("=")[0], e.slice(e.indexOf("=") + 1)]));
    }

    log(c: Container, text: string, err = false) {
        for (const t of text.split("\n")) c.logs.push({ t: this.now, err, text: t });
        if (c.logs.length > 400) c.logs.splice(0, c.logs.length - 400);
        // The json-file driver stores each line with a timestamp and the stream name
        this.growLog(c, text.length + 80);
    }

    /** Add to the log file on disk, keeping it under max-size × max-file when rotation is set */
    growLog(c: Container, bytes: number) {
        // A full disk can't take more log lines
        if (this.diskFull()) return;
        c.logBytes = (c.logBytes ?? 0) + bytes;
        const cap = logCap(c);
        if (cap !== undefined && c.logBytes > cap) c.logBytes = cap * 0.8 + ((c.logBytes - cap * 0.8) % (cap * 0.2));
    }

    /** Disk used by Docker: images, containers' layers and logs, volumes, build cache */
    diskUsed(): number {
        const layers = new Map(this.images.flatMap((i) => i.layers.map((l) => [l.id, l.size] as const)));
        return [...layers.values()].reduce((n, x) => n + x, 0) + this.containers.reduce((n, c) => n + (c.logBytes ?? 0) + containerBytes(c), 0) + this.volumes.reduce((n, v) => n + volumeBytes(v), 0) + Object.values(this.buildCache).reduce((n, l) => n + l.size, 0);
    }
    diskFull(): boolean {
        return this.diskBytes !== undefined && this.diskUsed() >= this.diskBytes;
    }

    /** Record something docker events will show */
    event(c: Container, action: string, attrs: Record<string, string> = {}) {
        this.events.push({ t: this.now, type: "container", action, id: c.id, attrs: { image: c.imageRef, name: c.name, ...attrs } });
        if (this.events.length > 2000) this.events.splice(0, this.events.length - 2000);
    }

    /** Start (or restart) the container's main process. Returns an error message when it can't start. */
    start(c: Container): string | null {
        const conflict = c.ports.find((p) => this.containers.some((o) => o !== c && o.state === "running" && o.ports.some((q) => q.host === p.host)));
        if (conflict) return `driver failed programming external connectivity on endpoint ${c.name} (${this.hex(64)}): Bind for 0.0.0.0:${conflict.host} failed: port is already allocated`;
        const img = this.images.find((i) => i.id === c.imageId)!;
        const bin = programName(c.cmd);
        if (bin && !img.bins.includes(bin) && !bin.includes("/") && !["docker-entrypoint.sh"].includes(bin)) {
            c.state = "created";
            c.exitCode = 127;
            return `failed to create task for container: failed to create shim task: OCI runtime create failed: runc create failed: unable to start container process: exec: "${bin}": executable file not found in $PATH: unknown`;
        }
        if (bin?.startsWith("./") || (bin?.startsWith("/") && bin !== "/hello" && bin !== "/docker-entrypoint.sh" && bin !== "/bin/sh" && bin !== "/bin/bash" && this.readFile(c, bin) === undefined)) {
            c.state = "created";
            c.exitCode = 127;
            return `failed to create task for container: failed to create shim task: OCI runtime create failed: runc create failed: unable to start container process: exec: "${bin}": stat ${bin}: no such file or directory: unknown`;
        }
        // A new named volume is filled with whatever the image has at that path (like real Docker)
        for (const m of c.mounts) {
            if (m.type !== "volume") continue;
            const v = this.volumes.find((x) => x.name === m.source)!;
            if (Object.keys(v.files).length === 0 && !v.labels["sim.seeded"]) {
                for (const [k, val] of Object.entries(this.imageFiles(img))) if (k.startsWith(m.target + "/")) v.files[k.slice(m.target.length + 1)] = val;
                v.labels["sim.seeded"] = "1";
            }
        }
        if (!c.networks.length) c.networks = ["bridge"];
        for (const n of c.networks) if (!c.ips[n] && n !== "host" && n !== "none") c.ips[n] = this.nextIp(n);
        c.state = "running";
        this.event(c, "start");
        c.startedAt = this.now;
        c.exitAt = undefined;
        c.oomKilled = false;
        if (c.healthcheck) c.health = { status: "starting", failingStreak: 0, log: [] };
        const prog = runProgram(this, c);
        c.program = prog;
        if (prog.kind === "exit") {
            for (const l of prog.output) this.log(c, l, !!prog.stderr);
            c.exitAt = this.now + prog.after;
            c.exitCode = prog.code;
        } else if (prog.kind === "server" || prog.kind === "forever") {
            const mem = prog.memMi ?? 0;
            if (c.memoryMi !== undefined && mem > c.memoryMi) {
                c.exitAt = this.now + TICK_SECONDS;
                c.exitCode = 137;
                c.oomKilled = true;
            }
        }
        this.touch();
        return null;
    }

    stop(c: Container, code = 0) {
        if (c.state !== "running" && c.state !== "restarting" && c.state !== "paused") return;
        if (code === 137) this.event(c, "kill", { signal: "9" });
        this.event(c, "die", { exitCode: String(code) });
        this.event(c, "stop");
        c.state = "exited";
        c.exitCode = code;
        c.finishedAt = this.now;
        c.stoppedByUser = true;
        c.restartAt = undefined;
        // Killed processes say nothing; Node apps only log what their own SIGTERM handler prints
        if (c.program?.kind === "server" && code === 0 && c.program.app !== "node") this.log(c, stopMessage(c.program.app));
        if (c.autoRemove) this.containers = this.containers.filter((x) => x !== c);
        this.touch();
    }

    /**
     * docker stop: SIGTERM to PID 1, wait up to the timeout, then SIGKILL.
     * PID 1 is special in Linux: signals it has no handler for are ignored. So a shell (shell-form CMD) or an app
     * without a SIGTERM handler never stops on its own, and Docker kills it after the timeout (exit code 137).
     */
    stopOutcome(c: Container, timeout = c.stopTimeout ?? 10): { seconds: number; code: number; why: "graceful" | "default" | "killed" } {
        const p = c.program;
        const procs = processesOf(c);
        // Well-behaved servers (nginx, Postgres, Redis, the notes API) handle SIGTERM themselves
        const handles = p?.kind === "server" && (p.app !== "node" || !!p.sigterm);
        if (c.init) return handles ? { seconds: 1, code: 0, why: "graceful" } : { seconds: 0.5, code: 143, why: "default" };
        if (procs.length > 1 || !handles) return { seconds: timeout, code: 137, why: "killed" };
        return { seconds: 1, code: 0, why: "graceful" };
    }

    /** Stop the way docker stop does, letting time pass while Docker waits. Returns what happened. */
    gracefulStop(c: Container, timeout?: number) {
        if (c.state !== "running") {
            this.stop(c);
            return { seconds: 0, code: c.exitCode, why: "graceful" as const };
        }
        const o = this.stopOutcome(c, timeout);
        const p = c.program;
        this.event(c, "kill", { signal: "15" });
        if (o.why === "graceful" && p?.kind === "server" && p.sigterm && p.sigtermLog) this.log(c, p.sigtermLog);
        for (let t = 0; t + TICK_SECONDS <= o.seconds; t += TICK_SECONDS) this.tick();
        if (c.state === "running") this.stop(c, o.code);
        return o;
    }

    remove(c: Container) {
        if (this.containers.includes(c)) this.event(c, "destroy");
        this.containers = this.containers.filter((x) => x !== c);
        this.touch();
    }

    /** One step of time: processes finish, restart policies kick in. */
    tick() {
        this.now += TICK_SECONDS;
        for (const c of [...this.containers]) {
            if (c.state === "running" && c.exitAt !== undefined && this.now >= c.exitAt) {
                if (c.oomKilled) this.event(c, "oom");
                this.event(c, "die", { exitCode: String(c.exitCode) });
                c.state = "exited";
                c.finishedAt = this.now;
                c.exitAt = undefined;
                const failed = c.exitCode !== 0;
                const again = c.restart === "always" || c.restart === "unless-stopped" || (c.restart === "on-failure" && failed);
                if (again) {
                    // Docker waits longer each time (100 ms doubling); here a few seconds
                    c.state = "restarting";
                    c.restartAt = this.now + Math.min(16, 2 ** Math.min(c.restartCount, 4)) * TICK_SECONDS / 2;
                } else if (c.autoRemove) this.containers = this.containers.filter((x) => x !== c);
                this.touch();
            } else if (c.state === "restarting" && c.restartAt !== undefined && this.now >= c.restartAt) {
                c.restartCount++;
                c.restartAt = undefined;
                this.start(c);
            } else if (c.state === "running") {
                // A leaking app grows until it hits its memory limit
                const p = c.program;
                // Postgres can't write its WAL on a full disk: it panics and stops
                if (p?.kind === "server" && p.app === "postgres" && this.diskFull() && c.exitAt === undefined) {
                    this.log(c, 'PANIC:  could not write to file "pg_wal/xlogtemp.31": No space left on device', true);
                    this.log(c, "LOG:  database system is shut down");
                    c.exitAt = this.now;
                    c.exitCode = 1;
                }
                if (p?.kind === "server" && p.logRate) {
                    this.log(c, `DEBUG ${stamp(this.now).slice(12, 20)} cache lookup key=user:${Math.floor(this.rng() * 90000) + 10000} hit=false took=0.${Math.floor(this.rng() * 90) + 10}ms`);
                    this.growLog(c, p.logRate);
                }
                if (p?.kind === "server" && p.growMi) {
                    p.memMi += p.growMi;
                    if (c.memoryMi !== undefined && p.memMi > c.memoryMi && c.exitAt === undefined) {
                        c.exitAt = this.now;
                        c.exitCode = 137;
                        c.oomKilled = true;
                    }
                }
                this.runHealthcheck(c);
            }
        }
        this.touch();
    }

    /** Run the container's health check when it's due */
    runHealthcheck(c: Container) {
        const hc = c.healthcheck;
        if (!hc || c.state !== "running") return;
        c.health = c.health ?? { status: "starting", failingStreak: 0, log: [] };
        const due = c.health.lastCheck === undefined ? this.now - (c.startedAt ?? 0) >= Math.min(hc.interval, 4) : this.now - c.health.lastCheck >= Math.min(hc.interval, 6);
        if (!due) return;
        c.health.lastCheck = this.now;
        const r = containerExec(this, c, ["sh", "-c", hc.test.replace(/\|\|\s*exit\s+1\s*$/, "").trim()]);
        if (r.code === 0) {
            c.health.status = "healthy";
            c.health.failingStreak = 0;
        } else {
            c.health.failingStreak++;
            if (c.health.failingStreak >= hc.retries) c.health.status = "unhealthy";
        }
        c.health.log = [...c.health.log.slice(-4), `${r.code === 0 ? "ok" : "failed"}: ${r.lines.map((l) => l.text).join(" ").slice(0, 120)}`];
        this.touch();
    }

    /** Find a container by name the way Docker's DNS does: only on user-defined networks shared with `from` */
    resolve(from: Container, host: string): Container | undefined {
        return this.containers.find(
            (o) =>
                o.state === "running" &&
                (Object.values(o.ips).includes(host) || ((o.name === host || o.labels["com.docker.compose.service"] === host) && o.networks.some((n) => n !== "bridge" && n !== "host" && from.networks.includes(n))))
        );
    }

    settle(n = 10) {
        for (let i = 0; i < n; i++) this.tick();
    }

    /** Ask a running container's app for a page. Used by curl on the host and inside containers. */
    request(c: Container, port: number, path: string, quiet = false): { status: number; body: string[]; headers?: Record<string, string> } | { error: string } {
        const p = c.program;
        if (c.state !== "running" || !p) return { error: "refused" };
        if (p.kind !== "server" || p.port !== port) return { error: "reset" };
        if (this.now - (c.startedAt ?? 0) < p.readyAfter) return { error: "refused" };
        if (p.app === "nginx" && p.proxy) {
            // A reverse proxy: pass the request on to one of the upstream containers
            const up = this.nextUpstream(c, p.proxy);
            const r = up ? this.request(up, p.proxy.port, path, quiet) : { error: "refused" };
            const addr = up ? `${this.ipFor(up, c)}:${p.proxy.port}` : "";
            if (!quiet) this.log(c, `172.17.0.1 - - [${stamp(this.now)}] "GET ${path} HTTP/1.1" ${"error" in r ? 502 : r.status} - "-" "curl/8.7.1" upstream=${addr || "-"}`);
            if ("error" in r) return { status: 502, body: ["<html>", "<head><title>502 Bad Gateway</title></head>", "<body>", "<center><h1>502 Bad Gateway</h1></center>", "<hr><center>nginx/1.27.2</center>", "</body>", "</html>"], headers: { Server: "nginx/1.27.2" } };
            return { ...r, headers: { Server: "nginx/1.27.2", ...(p.proxy.header ? { "X-Upstream": addr } : {}) } };
        }
        if (p.app === "nginx") {
            const file = path === "/" || path.endsWith("/") ? `${path}index.html` : path;
            const html = this.readFile(c, `/usr/share/nginx/html${file}`);
            if (!quiet) this.log(c, `172.17.0.1 - - [${stamp(this.now)}] "GET ${path} HTTP/1.1" ${html === undefined ? 404 : 200} ${html?.length ?? 153} "-" "curl/8.7.1" "-"`);
            if (html === undefined) return { status: 404, body: ["<html>", "<head><title>404 Not Found</title></head>", "<body>", "<center><h1>404 Not Found</h1></center>", "<hr><center>nginx/1.27.2</center>", "</body>", "</html>"] };
            return { status: 200, body: html.replace(/\n$/, "").split("\n") };
        }
        if (p.app === "api") {
            const db = this.apiDatabase(c);
            if (!db) return { status: 500, body: ['{"error":"lost connection to the database"}'] };
            const notes = notesIn(this, db);
            if (!quiet) this.log(c, `GET ${path} 200`);
            return { status: 200, body: [`{"status":"connected","database":"${p.message}","notes":${notes}}`] };
        }
        if (p.app === "node" || p.app === "python" || p.app === "php") {
            if (!quiet) this.log(c, `GET ${path} 200`);
            return { status: 200, body: [p.message ?? "OK"] };
        }
        return { error: "reset" };
    }

    /** The database a notes-api container talks to. Like a real connection pool, it reconnects when the old one is gone. */
    apiDatabase(c: Container): Container | undefined {
        const p = c.program;
        if (p?.kind !== "server" || p.app !== "api") return undefined;
        // The old connection works while that Postgres is running and ready
        const ready = (x: Container) => x.state === "running" && x.program?.kind === "server" && x.program.app === "postgres" && this.now - (x.startedAt ?? 0) >= x.program.readyAfter;
        const db = this.containers.find((x) => x.id === p.db && ready(x));
        if (db) return db;
        const again = this.resolve(c, p.message ?? "db");
        const ap = again?.program;
        if (!again || ap?.kind !== "server" || ap.app !== "postgres" || this.now - (again.startedAt ?? 0) < ap.readyAfter) return undefined;
        if ((secretOf(this, c, "DB_PASSWORD") ?? "") !== (secretOf(this, again, "POSTGRES_PASSWORD") ?? "")) return undefined;
        p.db = again.id;
        return again;
    }

    /** Who answers on the laptop's port: a published port reachable from `from`, or a container using the host's network */
    portOwner(hostPort: number, from = "127.0.0.1"): { c: Container; containerPort: number } | undefined {
        for (const c of this.containers) {
            if (c.state !== "running") continue;
            const p = c.ports.find((x) => x.host === hostPort && reachable(x, from));
            if (p) return { c, containerPort: p.container };
            if (c.networks.includes("host") && c.program?.kind === "server" && c.program.port === hostPort) return { c, containerPort: hostPort };
        }
        return undefined;
    }

    /** The address a container has on a network it shares with another */
    ipFor(target: Container, from: Container): string {
        const net = target.networks.find((n) => from.networks.includes(n) && n !== "host" && n !== "none") ?? target.networks[0];
        return target.ips[net] ?? "";
    }

    /** nginx proxy_pass: the next upstream, round robin over the ones nginx found at start that still run */
    nextUpstream(c: Container, proxy: { ids: string[] }): Container | undefined {
        const alive = proxy.ids.map((id) => this.containers.find((x) => x.id === id && x.state === "running")).filter((x): x is Container => !!x);
        if (!alive.length) return undefined;
        const k = `rr:${c.id}`;
        this.memo[k] = ((this.memo[k] as number | undefined) ?? -1) + 1;
        return alive[(this.memo[k] as number) % alive.length];
    }
}

/** Entrypoint scripts of official images that set things up, then exec "$@" (the real command) */
const WRAPPERS = ["/docker-entrypoint.sh", "docker-entrypoint.sh", "entrypoint.sh", "docker-php-entrypoint"];
const unwrap = (cmd: string[]) => {
    let i = 0;
    while (i < cmd.length - 1 && WRAPPERS.includes(cmd[i])) i++;
    return cmd.slice(i);
};

export const programName = (cmd: string[]): string | undefined => {
    const w = WRAPPERS.includes(cmd[0]) ? unwrap(cmd)[0] : cmd[0];
    if (!w) return undefined;
    return w.startsWith("-") ? undefined : w;
};

const stamp = (now: number) => {
    const d = new Date(Date.UTC(2025, 0, 6, 9, 0, 0) + now * 1000);
    const mons = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const p = (n: number) => String(n).padStart(2, "0");
    return `${p(d.getUTCDate())}/${mons[d.getUTCMonth()]}/${d.getUTCFullYear()}:${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
};

function stopMessage(app: string): string {
    if (app === "nginx") return "2025/01/06 09:12:44 [notice] 1#1: signal 3 (SIGQUIT) received, shutting down";
    if (app === "postgres") return "LOG:  received fast shutdown request";
    if (app === "redis") return "1:signal-handler Received SIGTERM scheduling shutdown...";
    return "SIGTERM received, shutting down";
}

const HELLO = `
Hello from Docker!
This message shows that your installation appears to be working correctly.

To generate this message, Docker took the following steps:
 1. The Docker client contacted the Docker daemon.
 2. The Docker daemon pulled the "hello-world" image from the Docker Hub.
    (arm64v8)
 3. The Docker daemon created a new container from that image which runs the
    executable that produces the output you are currently reading.
 4. The Docker daemon streamed that output to the Docker client, which sent it
    to your terminal.

To try something more ambitious, you can run an Ubuntu container with:
 $ docker run -it ubuntu bash
`;

/** Work out what the container's command does. */
export function runProgram(h: DockerHost, c: Container): Program {
    let cmd = [...c.cmd];
    if (WRAPPERS.includes(cmd[0])) {
        cmd = cmd.length > 1 ? unwrap(cmd) : cmd.slice(1);
        if (cmd[0]?.startsWith("-")) cmd = [programForImage(h, c), ...cmd];
    }
    const [bin, ...args] = cmd;
    const env = h.envOf(c);
    // An image for another CPU: Docker Desktop emulates it, a Linux server without emulation can't run it
    const img = h.images.find((i) => i.id === c.imageId);
    if (img && !h.emulation && !platformsOf(img).includes(h.platform)) {
        const path = c.cmd[0]?.startsWith("/") ? c.cmd[0] : `/usr/local/bin/${c.cmd[0] ?? "sh"}`;
        return { kind: "exit", code: 1, stderr: true, after: TICK_SECONDS, output: [`exec ${path}: exec format error`] };
    }
    switch (bin) {
        case "/hello":
            return { kind: "exit", code: 0, output: HELLO.split("\n"), after: TICK_SECONDS };
        case "nginx": {
            // A site config with proxy_pass makes nginx a reverse proxy. It looks the name up once, when it starts.
            const conf = h.readFile(c, "/etc/nginx/conf.d/default.conf") ?? "";
            const pass = /proxy_pass\s+https?:\/\/([\w.-]+)(?::(\d+))?/.exec(conf);
            let proxy: Extract<Program, { kind: "server" }>["proxy"];
            if (pass) {
                const name = pass[1];
                const ids = h.containers.filter((o) => o !== c && o.state === "running" && (o.name === name || o.labels["com.docker.compose.service"] === name) && o.networks.some((n) => n !== "bridge" && n !== "host" && c.networks.includes(n))).map((o) => o.id);
                if (!ids.length) {
                    const line = conf.split("\n").findIndex((l) => l.includes("proxy_pass")) + 1;
                    return { kind: "exit", code: 1, stderr: true, after: TICK_SECONDS, output: ["/docker-entrypoint.sh: Configuration complete; ready for start up", `2025/01/06 09:00:00 [emerg] 1#1: host not found in upstream "${name}${pass[2] ? ":" + pass[2] : ""}" in /etc/nginx/conf.d/default.conf:${line}`, `nginx: [emerg] host not found in upstream "${name}${pass[2] ? ":" + pass[2] : ""}" in /etc/nginx/conf.d/default.conf:${line}`] };
                }
                proxy = { host: name, port: Number(pass[2] ?? 80), ids, header: /add_header\s+X-Upstream\s+\$upstream_addr/i.test(conf) };
            }
            h.log(c, "/docker-entrypoint.sh: Configuration complete; ready for start up");
            h.log(c, "2025/01/06 09:00:00 [notice] 1#1: nginx/1.27.2");
            h.log(c, "2025/01/06 09:00:00 [notice] 1#1: start worker processes");
            return { kind: "server", app: "nginx", port: 80, memMi: 8, readyAfter: 0, proxy };
        }
        case "redis-server":
            h.log(c, "1:M 06 Jan 2025 09:00:00.000 * Ready to accept connections tcp");
            return { kind: "server", app: "redis", port: 6379, memMi: 12, readyAfter: 0 };
        case "postgres": {
            if (h.diskFull()) return { kind: "exit", code: 1, stderr: true, after: TICK_SECONDS, output: ['PANIC:  could not write to file "pg_wal/xlogtemp.31": No space left on device', "LOG:  database system is shut down"] };
            if (!secretOf(h, c, "POSTGRES_PASSWORD") && env.POSTGRES_HOST_AUTH_METHOD !== "trust") {
                return {
                    kind: "exit",
                    code: 1,
                    stderr: true,
                    after: TICK_SECONDS,
                    output: [
                        "Error: Database is uninitialized and superuser password is not specified.",
                        '       You must specify POSTGRES_PASSWORD to a non-empty value for the',
                        '       superuser. For example, "-e POSTGRES_PASSWORD=password" on "docker run".',
                    ],
                };
            }
            const dataDir = env.PGDATA ?? "/var/lib/postgresql/data";
            if (h.readFile(c, `${dataDir}/PG_VERSION`) === undefined) {
                const s = h.storeFor(c, `${dataDir}/PG_VERSION`);
                s.files[s.key] = "16\n";
                const db = h.storeFor(c, `${dataDir}/base/tables.json`);
                db.files[db.key] = "{}";
                h.log(c, "The files belonging to this database system will be owned by user \"postgres\".");
                h.log(c, "PostgreSQL init process complete; ready for start up.");
            } else h.log(c, "PostgreSQL Database directory appears to contain a database; Skipping initialization");
            h.log(c, "LOG:  database system is ready to accept connections");
            return { kind: "server", app: "postgres", port: 5432, memMi: 40, readyAfter: 2 * TICK_SECONDS };
        }
        case "node":
        case "/nodejs/bin/node": {
            if (!args.length) return { kind: "exit", code: 0, output: [], after: TICK_SECONDS };
            return nodeApp(h, c, args[0]);
        }
        case "npm": {
            if (args[0] === "start" || (args[0] === "run" && args[1] === "start")) {
                const pkg = parseJson(h.readFile(c, `${c.workdir}/package.json`));
                const start = pkg?.scripts?.start as string | undefined;
                if (!start) return { kind: "exit", code: 1, stderr: true, after: TICK_SECONDS, output: ['npm error Missing script: "start"'] };
                const m = /node\s+(\S+)/.exec(start);
                return m ? nodeApp(h, c, m[1]) : { kind: "exit", code: 0, output: [], after: TICK_SECONDS };
            }
            return { kind: "exit", code: 1, stderr: true, after: TICK_SECONDS, output: [`npm error could not determine executable to run`] };
        }
        case "python":
        case "python3": {
            if (!args.length) return { kind: "exit", code: 0, output: [], after: TICK_SECONDS };
            const file = args[0].startsWith("/") ? args[0] : `${c.workdir}/${args[0]}`;
            const code = h.readFile(c, file);
            if (code === undefined) return { kind: "exit", code: 2, stderr: true, after: TICK_SECONDS, output: [`python3: can't open file '${file}': [Errno 2] No such file or directory`] };
            for (const m of code.matchAll(/^\s*(?:from|import)\s+(\w+)/gm)) {
                const mod = m[1];
                if (["os", "sys", "time", "json"].includes(mod)) continue;
                if (h.readFile(c, `/usr/local/lib/python3.12/site-packages/${mod}/__init__.py`) === undefined) {
                    return { kind: "exit", code: 1, stderr: true, after: TICK_SECONDS, output: ["Traceback (most recent call last):", `  File "${file}", line 1, in <module>`, `ModuleNotFoundError: No module named '${mod}'`] };
                }
            }
            const port = Number(/port\s*=\s*(\d+)/.exec(code)?.[1] ?? 5000);
            h.log(c, ` * Running on http://0.0.0.0:${port}`);
            return { kind: "server", app: "python", port, message: /return\s+["'](.+?)["']/.exec(code)?.[1] ?? "OK", memMi: 45, readyAfter: 0 };
        }
        case "notes-api": {
            const host = env.DB_HOST ?? "db";
            const db = h.resolve(c, host);
            const fail = (msg: string): Program => ({ kind: "exit", code: 1, stderr: true, after: TICK_SECONDS, output: ["notes-api 1.0 starting", `Connecting to postgres at ${host}:5432 ...`, msg, "    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1607:16)", "Node.js v20.18.0"] });
            if (!db) return fail(`Error: getaddrinfo ENOTFOUND ${host}`);
            const dbProg = db.program;
            if (dbProg?.kind !== "server" || dbProg.app !== "postgres" || h.now - (db.startedAt ?? 0) < dbProg.readyAfter) return fail(`Error: connect ECONNREFUSED ${db.ips[db.networks.find((n) => c.networks.includes(n)) ?? "bridge"] ?? host}:5432`);
            if ((secretOf(h, c, "DB_PASSWORD") ?? "") !== (secretOf(h, db, "POSTGRES_PASSWORD") ?? "")) return fail(`error: password authentication failed for user "postgres"`);
            const store = h.storeFor(db, `${h.envOf(db).PGDATA ?? "/var/lib/postgresql/data"}/base/tables.json`);
            const tables = JSON.parse(store.files[store.key] ?? "{}");
            if (!tables.notes) {
                tables.notes = { cols: ["text"], rows: [] };
                store.files[store.key] = JSON.stringify(tables);
            }
            // notes-api migrate: a one-off job that updates the database schema, then exits
            if (args[0] === "migrate") {
                const out = ["notes-api 1.0 migrate", `Connected to postgres at ${host}:5432`, "  001_create_notes        already applied"];
                if (!tables.notes.cols.includes("done")) {
                    tables.notes.cols.push("done");
                    for (const r of tables.notes.rows) r.push("false");
                    store.files[store.key] = JSON.stringify(tables);
                    out.push("  002_add_done_column     applied");
                } else out.push("  002_add_done_column     already applied");
                out.push("Migrations complete.");
                return { kind: "exit", code: 0, output: out, after: TICK_SECONDS };
            }
            h.log(c, "notes-api 1.0 starting");
            h.log(c, `Connected to postgres at ${host}:5432`);
            h.log(c, "Listening on :3000");
            return { kind: "server", app: "api", port: 3000, memMi: 48, readyAfter: 0, db: db.id, message: host };
        }
        case "php": {
            // Adminer: a database admin page in one PHP file
            const port = Number(/:(\d+)$/.exec(args[1] ?? "")?.[1] ?? 8080);
            h.log(c, `[Wed Jan  8 09:00:00 2025] PHP 8.3.13 Development Server (http://[::]:${port}) started`);
            return { kind: "server", app: "php", port, memMi: 20, readyAfter: 0, message: "Adminer 4.8.1 · Log in · System: PostgreSQL · Server: db · Username: postgres" };
        }
        case "chatty":
            // Logs every request at DEBUG level: about 25 MB of log every few seconds
            h.log(c, "chatty 1.0 listening on :3000 (LOG_LEVEL=debug)");
            return { kind: "server", app: "node", port: 3000, memMi: 40, readyAfter: 0, message: "OK", logRate: 25 * SIZES.MB, sigterm: true };
        case "report":
            h.log(c, "building monthly report: loading 1.2 million rows into memory...");
            return { kind: "server", app: "node", port: 3000, memMi: 300, readyAfter: 0, message: "report ready" };
        case "leaky":
            h.log(c, "cache warming up (this version never frees its cache…)");
            return { kind: "server", app: "node", port: 3000, memMi: 60, growMi: 25, readyAfter: 0, message: "OK" };
        case "sleep":
            return args[0] === "infinity" || Number(args[0]) >= 3600 ? { kind: "forever" } : { kind: "exit", code: 0, output: [], after: Math.max(TICK_SECONDS, Number(args[0]) || 0) };
        case "tail":
            return args.includes("-f") ? { kind: "forever" } : { kind: "exit", code: 0, output: [], after: TICK_SECONDS };
        case "echo":
            return { kind: "exit", code: 0, output: [args.join(" ")], after: TICK_SECONDS };
        case "sh":
        case "/bin/sh":
        case "bash":
        case "/bin/bash":
        case "ash": {
            if (args[0] !== "-c") return { kind: "exit", code: 0, output: [], after: TICK_SECONDS }; // no terminal attached: the shell has nothing to read and exits
            // sh -c "node server.js" (a shell-form CMD): the shell starts the app as its child and waits for it
            const one = args.slice(1).join(" ").trim().replace(/^exec\s+/, "");
            if (!/[;&|]/.test(one) && ["node", "npm", "python", "python3", "nginx", "redis-server", "postgres", "notes-api"].includes(one.split(/\s+/)[0])) return runProgram(h, { ...c, cmd: one.split(/\s+/) });
            const plan = scriptProgram(args.slice(1).join(" "));
            if (plan.kind !== "exit") return plan;
            // A one-off script: really run it (files it writes stay in the container or its volumes)
            const r = containerExec(h, c, ["sh", "-c", args.slice(1).join(" ")]);
            return { kind: "exit", code: r.code, output: r.lines.map((l) => l.text), stderr: r.code !== 0, after: plan.after };
        }
        default: {
            if (!bin) return { kind: "exit", code: 0, output: [], after: TICK_SECONDS };
            // Any other program (tar, ls, cat, curl…) runs once and exits
            const r = containerExec(h, c, cmd);
            return { kind: "exit", code: r.code, output: r.lines.map((l) => l.text), stderr: r.code !== 0, after: TICK_SECONDS };
        }
    }
}

function programForImage(h: DockerHost, c: Container): string {
    const img = h.images.find((i) => i.id === c.imageId);
    return img?.config.Cmd?.[0] ?? "sh";
}

function scriptProgram(script: string): Program {
    const output: string[] = [];
    let after = 0;
    for (const part of script.split(/;|&&|\n/).map((s) => s.trim()).filter(Boolean)) {
        const [w, ...rest] = part.split(/\s+/);
        if (w === "echo") output.push(rest.join(" ").replace(/^["']|["']$/g, ""));
        else if (w === "sleep") {
            if (rest[0] === "infinity" || Number(rest[0]) >= 3600) return { kind: "forever" };
            after += Number(rest[0]) || 0;
        } else if (w === "exit") return { kind: "exit", code: Number(rest[0]) || 0, output, after: Math.max(TICK_SECONDS, after) };
        else if (w === "while" || (w === "tail" && rest.includes("-f"))) return { kind: "forever" };
    }
    return { kind: "exit", code: 0, output, after: Math.max(TICK_SECONDS, after) };
}

function parseJson(s?: string): any {
    try {
        return s ? JSON.parse(s) : undefined;
    } catch {
        return undefined;
    }
}

function nodeApp(h: DockerHost, c: Container, fileArg: string): Program {
    const file = fileArg.startsWith("/") ? fileArg : `${c.workdir.replace(/\/$/, "")}/${fileArg}`;
    const code = h.readFile(c, file);
    if (code === undefined) {
        return {
            kind: "exit",
            code: 1,
            stderr: true,
            after: TICK_SECONDS,
            output: ["node:internal/modules/cjs/loader:1228", "  throw err;", "  ^", "", `Error: Cannot find module '${file}'`, "    at Module._resolveFilename (node:internal/modules/cjs/loader:1225:15)", "  code: 'MODULE_NOT_FOUND',", "  requireStack: []", "}", "", "Node.js v20.18.0"],
        };
    }
    for (const m of code.matchAll(/require\(\s*["']([^"'./][^"']*)["']\s*\)/g)) {
        const mod = m[1];
        if (["http", "fs", "path", "os"].includes(mod)) continue;
        if (h.readFile(c, `${c.workdir.replace(/\/$/, "")}/node_modules/${mod}/package.json`) === undefined) {
            return { kind: "exit", code: 1, stderr: true, after: TICK_SECONDS, output: ["node:internal/modules/cjs/loader:1228", "  throw err;", "  ^", "", `Error: Cannot find module '${mod}'`, `Require stack:`, `- ${file}`, "", "Node.js v20.18.0"] };
        }
    }
    const port = Number(/listen\(\s*(\d+)/.exec(code)?.[1] ?? 3000);
    const sigterm = /process\.on\(\s*["']SIGTERM["']/.test(code);
    const sigtermLog = /process\.on\(\s*["']SIGTERM["'][\s\S]*?console\.log\(\s*["'`](.+?)["'`]/.exec(code)?.[1];
    // Template strings can read the container's environment: `v${process.env.APP_VERSION}`
    const env = h.envOf(c);
    const message = /res\.send\(\s*["'`](.+?)["'`]\s*\)/.exec(code)?.[1]?.replace(/\$\{process\.env\.(\w+)\}/g, (_, k: string) => env[k] ?? "undefined");
    const mem = Number(/memoryMiB\s*=\s*(\d+)/.exec(code)?.[1] ?? 55);
    h.log(c, `Server listening on port ${port}`);
    return { kind: "server", app: "node", port, message, memMi: mem, readyAfter: 0, sigterm, sigtermLog };
}

/** The processes in a container, as ps shows them: PID 1 first */
export function processesOf(c: Container): { pid: number; cmd: string }[] {
    let cmd = [...c.cmd];
    // The official images' entrypoint scripts end with exec "$@": the command replaces the script as PID 1
    if (WRAPPERS.includes(cmd[0])) cmd = unwrap(cmd);
    const list: { pid: number; cmd: string }[] = [];
    if (c.init) list.push({ pid: 1, cmd: `/sbin/docker-init -- ${c.cmd.join(" ")}` });
    const shellForm = ["sh", "/bin/sh", "bash", "/bin/bash", "ash"].includes(cmd[0]) && cmd[1] === "-c" && !/^\s*exec\s/.test(cmd.slice(2).join(" "));
    if (shellForm) {
        list.push({ pid: list.length ? 7 : 1, cmd: cmd.join(" ") });
        list.push({ pid: list.length > 1 ? 8 : 7, cmd: cmd.slice(2).join(" ").replace(/^exec\s+/, "") });
    } else list.push({ pid: list.length ? 7 : 1, cmd: cmd.join(" ").replace(/^(\/bin\/sh|sh) -c exec /, "") });
    return list;
}

export const MiB = SIZES.MB;

/** "10m" → bytes */
export function parseBytes(v: string | undefined): number | undefined {
    const m = /^(\d+(?:\.\d+)?)([kmg])?b?$/i.exec(v ?? "");
    if (!m) return undefined;
    const u = (m[2] ?? "").toLowerCase();
    return Number(m[1]) * (u === "g" ? 1024 ** 3 : u === "m" ? 1024 ** 2 : u === "k" ? 1024 : 1);
}
/** The most a rotated log can take: max-size × max-file (no limit without max-size) */
export const logCap = (c: Container) => {
    const size = parseBytes(c.logOpts?.["max-size"]);
    return size === undefined ? undefined : size * Math.max(1, Number(c.logOpts?.["max-file"] ?? 1));
};
/** Where Docker keeps the container's log */
export const logPath = (c: Container) => `/var/lib/docker/containers/${c.id}/${c.id}-json.log`;
/** How big a volume is on disk (Postgres data directories are about 47 MB once initialised) */
export const volumeBytes = (v: Volume) => Object.values(v.files).reduce((n, x) => n + x.length, 0) + ("PG_VERSION" in v.files ? 47.3 * SIZES.MB : 0) + (v.labels["sim.bytes"] ? Number(v.labels["sim.bytes"]) : 0);
/** A container's own disk use: its writable layer plus its log */
export const containerBytes = (c: Container) => Object.values(c.fs).reduce((n, x) => n + x.length, 0);

/** NAME from the environment, or the contents of the file NAME_FILE points to (how /run/secrets is used) */
export function secretOf(h: DockerHost, c: Container, name: string): string | undefined {
    const env = h.envOf(c);
    if (env[name]) return env[name];
    const file = env[`${name}_FILE`];
    return file ? h.readFile(c, file)?.trim() : undefined;
}

/** How many rows the notes table holds in a Postgres container */
export function notesIn(h: DockerHost, db: Container): number {
    const store = h.storeFor(db, `${h.envOf(db).PGDATA ?? "/var/lib/postgresql/data"}/base/tables.json`);
    try {
        return JSON.parse(store.files[store.key] ?? "{}").notes?.rows?.length ?? 0;
    } catch {
        return 0;
    }
}

/** "111122223333.dkr.ecr.us-east-1.amazonaws.com/myapp:1.4" → the registry host; plain names → docker.io */
export function registryHost(ref: string): string {
    const first = ref.split("/")[0];
    return ref.includes("/") && (first.includes(".") || first.includes(":")) && first !== "docker.io" ? first : "docker.io";
}

export const ECR_HOST = "111122223333.dkr.ecr.us-east-1.amazonaws.com";
