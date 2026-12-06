/* eslint-disable @typescript-eslint/no-explicit-any */
// docker compose: reads compose.yaml from the project folder and manages a whole stack.

import { parseYaml, stringifyYaml } from "@/lib/k8s-sim";
import { build } from "./build";
import type { Container, DockerHost, Mount } from "./engine";
import { statusOf, type Line, type Out } from "./cli";
import { portLabel } from "./engine";
import { containerExec } from "./inside";

const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });
const info = (text: string): Line => ({ kind: "info", text });

export const PROJECT = "project";

type Service = {
    name: string;
    image?: string;
    build?: { context: string; dockerfile?: string };
    command?: string[];
    entrypoint?: string[];
    environment: string[];
    envFile: string[];
    ports: string[];
    volumes: string[];
    dependsOn: { name: string; condition: string }[];
    healthcheck?: { test: string; interval: number; retries: number };
    restart: Container["restart"];
    replicas: number;
    memoryMi?: number;
    /** Secrets mounted at /run/secrets/<name> */
    secrets: string[];
    init?: boolean;
    stopTimeout?: number;
    logging?: { driver?: string; options?: Record<string, string> };
    /** networks: [front, back] (none listed = the project's default network) */
    networks: string[];
    user?: string;
    workdir?: string;
    raw: any;
};

const seconds = (v: unknown, d: number) => {
    const m = /^(\d+)(ms|s|m)?$/.exec(String(v ?? ""));
    if (!m) return d;
    return m[2] === "m" ? Number(m[1]) * 60 : m[2] === "ms" ? Number(m[1]) / 1000 : Number(m[1]);
};
const memMi = (v: unknown) => {
    const m = /^(\d+(?:\.\d+)?)([kmg])?b?$/i.exec(String(v ?? ""));
    if (!m) return undefined;
    const n = Number(m[1]);
    const u = (m[2] ?? "").toLowerCase();
    return u === "g" ? n * 1024 : u === "m" ? n : u === "k" ? n / 1024 : n / (1024 * 1024);
};
/** "sleep infinity" → ["sleep", "infinity"]; lists stay lists */
const words = (v: unknown): string[] | undefined => (v === undefined || v === null ? undefined : Array.isArray(v) ? v.map(String) : String(v).match(/"[^"]*"|'[^']*'|\S+/g)?.map((w) => w.replace(/^["']|["']$/g, "")) ?? []);
const healthTest = (t: unknown): string | undefined => {
    if (!t) return undefined;
    if (typeof t === "string") return t;
    if (Array.isArray(t)) {
        if (t[0] === "CMD-SHELL") return t.slice(1).join(" ");
        if (t[0] === "CMD") return t.slice(1).join(" ");
        if (t[0] === "NONE") return undefined;
        return t.join(" ");
    }
    return undefined;
};

type Project = { services: Service[]; volumes: string[]; networks?: string[]; secrets?: Record<string, string>; error?: string; file: string; files?: string[]; doc?: any; warnings?: string[]; inactive?: string[] };

/** Variables for ${…} in compose files: the .env file next to compose.yaml (this laptop's shell has none set) */
export function dotEnv(h: DockerHost): Record<string, string> {
    const vars: Record<string, string> = {};
    for (const l of (h.files[".env"] ?? "").split("\n").map((x) => x.trim())) {
        const m = /^(?:export\s+)?(\w+)\s*=\s*(.*)$/.exec(l);
        if (m && !l.startsWith("#")) vars[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
    return vars;
}

/** ${VAR}, ${VAR:-default}, ${VAR-default}, ${VAR:?error}, $VAR and $$ (a literal $) */
function interpolate(text: string, vars: Record<string, string>, warnings: string[]): { text: string; error?: string } {
    let error: string | undefined;
    const out = text.replace(/\$\$|\$\{(\w+)(?:(:?[-?])([^}]*))?\}|\$(\w+)/g, (m, a: string | undefined, op: string | undefined, arg: string | undefined, b: string | undefined) => {
        if (m === "$$") return "$";
        const k = (a ?? b)!;
        const v = vars[k];
        const empty = v === undefined || (op?.startsWith(":") && v === "");
        if (op?.endsWith("-")) return empty ? (arg ?? "") : v!;
        if (op?.endsWith("?")) {
            if (empty) error = error ?? `required variable ${k} is missing a value: ${arg || "variable is not set"}`;
            return v ?? "";
        }
        if (v === undefined) {
            const w = `WARN[0000] The "${k}" variable is not set. Defaulting to a blank string.`;
            if (!warnings.includes(w)) warnings.push(w);
            return "";
        }
        return v;
    });
    return { text: out, error };
}

/** How compose merges an override file: mappings merge, lists of ports/volumes/… are combined, other values are replaced */
function merge(base: any, over: any): any {
    if (Array.isArray(base) && Array.isArray(over)) return [...base, ...over.filter((x) => !base.some((y) => JSON.stringify(y) === JSON.stringify(x)))];
    if (base && over && typeof base === "object" && typeof over === "object" && !Array.isArray(base) && !Array.isArray(over)) {
        const r: any = { ...base };
        for (const [k, v] of Object.entries(over)) r[k] = k in base && !["command", "entrypoint", "image", "healthcheck"].includes(k) ? merge(base[k], v) : v;
        return r;
    }
    return over;
}

/** The compose project as compose sees it (for tools like kompose) */
export const loadComposeProject = (h: DockerHost, files: string[] = []) => loadProject(h, files);

function loadProject(h: DockerHost, fileArgs: string[] = [], profiles: string[] = []): Project {
    const main = ["compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml"].find((f) => h.files[f] !== undefined) ?? "compose.yaml";
    // Without -f, compose also reads compose.override.yaml when it exists
    const files = fileArgs.length ? fileArgs.map((f) => f.replace(/^\.\//, "")) : [main, ...["compose.override.yaml", "compose.override.yml", "docker-compose.override.yml"].filter((f) => h.files[f] !== undefined).slice(0, 1)];
    const name = files[0];
    const warnings: string[] = [];
    const vars = dotEnv(h);
    let doc: any = {};
    for (const f of files) {
        const raw = h.files[f];
        if (raw === undefined) return { services: [], volumes: [], file: name, error: fileArgs.length ? `open /Users/captain/project/${f}: no such file or directory` : "no configuration file provided: not found" };
        const it = interpolate(raw, vars, warnings);
        if (it.error) return { services: [], volumes: [], file: name, error: it.error };
        try {
            doc = merge(doc, parseYaml(it.text)[0] ?? {});
        } catch (e) {
            return { services: [], volumes: [], file: name, error: `${f}: yaml: ${(e as Error).message}` };
        }
    }
    // Profiles: services with profiles: only run when one of them is active (--profile, or COMPOSE_PROFILES in .env)
    const active = [...profiles, ...(vars.COMPOSE_PROFILES ?? "").split(",").map((x) => x.trim()).filter(Boolean)];
    const inactive: string[] = [];
    for (const [k, v] of Object.entries<any>(doc.services ?? {})) if (Array.isArray(v?.profiles) && v.profiles.length && !v.profiles.some((p: string) => active.includes(p))) inactive.push(k);
    if (!doc.services || typeof doc.services !== "object") return { services: [], volumes: [], file: name, error: `${name}: services must be a mapping` };
    const services: Service[] = [];
    for (const [svcName, def] of Object.entries<any>(doc.services)) {
        if (!def || (!def.image && !def.build)) return { services: [], volumes: [], file: name, error: `service "${svcName}" has neither an image nor a build context specified: invalid compose project` };
        const env = Array.isArray(def.environment) ? def.environment.map(String) : Object.entries(def.environment ?? {}).map(([k, v]) => `${k}=${v ?? ""}`);
        const dependsOn = Array.isArray(def.depends_on) ? def.depends_on.map((n: string) => ({ name: n, condition: "service_started" })) : Object.entries<any>(def.depends_on ?? {}).map(([n, v]) => ({ name: n, condition: v?.condition ?? "service_started" }));
        const test = healthTest(def.healthcheck?.test);
        services.push({
            name: svcName,
            image: def.image,
            build: def.build ? (typeof def.build === "string" ? { context: def.build } : { context: def.build.context ?? ".", dockerfile: def.build.dockerfile }) : undefined,
            command: words(def.command),
            entrypoint: words(def.entrypoint),
            environment: env,
            envFile: Array.isArray(def.env_file) ? def.env_file : def.env_file ? [def.env_file] : [],
            ports: (def.ports ?? []).map(String),
            volumes: (def.volumes ?? []).map(String),
            dependsOn,
            healthcheck: test ? { test, interval: seconds(def.healthcheck.interval, 30), retries: Number(def.healthcheck.retries ?? 3) } : undefined,
            restart: (def.restart ?? "no") as Container["restart"],
            replicas: Number(def.deploy?.replicas ?? 1),
            memoryMi: memMi(def.mem_limit ?? def.deploy?.resources?.limits?.memory),
            init: def.init === true || def.init === "true",
            networks: Array.isArray(def.networks) ? def.networks.map(String) : Object.keys(def.networks ?? {}),
            logging: def.logging ? { driver: def.logging.driver, options: Object.fromEntries(Object.entries<any>(def.logging.options ?? {}).map(([k, v]) => [k, String(v)])) } : undefined,
            stopTimeout: def.stop_grace_period !== undefined ? seconds(def.stop_grace_period, 10) : undefined,
            secrets: (def.secrets ?? []).map((x: any) => String(typeof x === "object" ? x.source : x)),
            user: def.user,
            workdir: def.working_dir,
            raw: def,
        });
    }
    for (const s of services) for (const d of s.dependsOn) if (!services.some((x) => x.name === d.name)) return { services: [], volumes: [], file: name, error: `service "${s.name}" depends on undefined service "${d.name}": invalid compose project` };
    // Top-level secrets: name → file on the laptop
    const secrets: Record<string, string> = {};
    for (const [k, v] of Object.entries<any>(doc.secrets ?? {})) {
        if (!v?.file) return { services: [], volumes: [], file: name, error: `secret "${k}" must declare either \`file\` or \`environment\`: invalid compose project` };
        secrets[k] = String(v.file).replace(/^\.\//, "");
    }
    const networks = Object.keys(doc.networks ?? {});
    for (const s of services) for (const n of s.networks) if (n !== "default" && !networks.includes(n)) return { services: [], volumes: [], file: name, error: `service "${s.name}" refers to undefined network ${n}: invalid compose project` };
    for (const s of services) for (const x of s.secrets) if (!secrets[x]) return { services: [], volumes: [], file: name, error: `service "${s.name}" refers to undefined secret ${x}: invalid compose project` };
    return { services, volumes: Object.keys(doc.volumes ?? {}), networks, secrets, file: name, files, doc, warnings, inactive };
}

const projectContainers = (h: DockerHost) => h.containers.filter((c) => c.labels["com.docker.compose.project"] === PROJECT);
/** A service's containers (not one-off docker compose run containers) */
const svcContainers = (h: DockerHost, svc: string) => projectContainers(h).filter((c) => c.labels["com.docker.compose.service"] === svc && !c.labels["com.docker.compose.oneoff"]).sort((a, b) => a.name.localeCompare(b.name));
/** Like compose's config hash: a change to the service or to its env_file contents recreates the container */
const hashOf = (h: DockerHost, s: Service) => {
    let x = 0;
    for (const ch of JSON.stringify(s.raw) + (s.build ? "b" : "") + s.envFile.map((f) => h.files[f.replace(/^\.\//, "")] ?? "").join("\0")) x = (Math.imul(x, 31) + ch.charCodeAt(0)) | 0;
    return (x >>> 0).toString(16);
};

/** Start order: dependencies first */
function ordered(services: Service[]): Service[] {
    const done: Service[] = [];
    const visit = (s: Service, seen: Set<string>) => {
        if (done.includes(s) || seen.has(s.name)) return;
        seen.add(s.name);
        for (const d of s.dependsOn) visit(services.find((x) => x.name === d.name)!, seen);
        done.push(s);
    };
    for (const s of services) visit(s, new Set());
    return done;
}

/** The Docker networks a service's containers join */
const netsOf = (s: Service) => (s.networks.length ? s.networks.map((n) => `${PROJECT}_${n}`) : [`${PROJECT}_default`]);
function ensureNetwork(h: DockerHost, name: string): boolean {
    if (h.networks.some((n) => n.name === name)) return false;
    h.networks.push({ name, id: h.hex(12), driver: "bridge", subnet: `172.${18 + h.networks.filter((n) => n.driver === "bridge").length}.0.0/16`, created: h.now });
    return true;
}

function makeContainer(h: DockerHost, s: Service, index: number, imageId: string, imageRef: string, project: Project): Container | string {
    const img = h.images.find((i) => i.id === imageId)!;
    const mounts: Mount[] = [];
    for (const v of s.volumes) {
        const [src, target, mode] = v.split(":");
        if (!target) {
            mounts.push({ type: "volume", source: h.hex(64), target: src, readOnly: false });
            h.volumes.push({ name: mounts[mounts.length - 1].source, created: h.now, files: {}, labels: { "sim.anonymous": "1" } });
            continue;
        }
        if (src.startsWith(".") || src.startsWith("/")) mounts.push({ type: "bind", source: src.replace(/^\.\/?/, "").replace(/\/$/, "") || ".", target, readOnly: mode === "ro" });
        else {
            if (!project.volumes.includes(src)) return `service "${s.name}" refers to undefined volume ${src}: invalid compose project`;
            mounts.push({ type: "volume", source: `${PROJECT}_${src}`, target, readOnly: mode === "ro" });
        }
    }
    // Secrets are files, mounted read-only: they don't show up in docker inspect like environment variables do
    for (const x of s.secrets) {
        const src = project.secrets![x];
        if (h.files[src] === undefined) return `secret ${x}: file /Users/captain/project/${src} not found`;
        mounts.push({ type: "bind", source: src, target: `/run/secrets/${x}`, readOnly: true });
    }
    const env = [...s.environment];
    for (const f of s.envFile) {
        const text = h.files[f.replace(/^\.\//, "")];
        if (text === undefined) return `env file /Users/captain/project/${f.replace(/^\.\//, "")} not found: stat /Users/captain/project/${f.replace(/^\.\//, "")}: no such file or directory`;
        for (const l of text.split("\n").map((x) => x.trim())) if (l && !l.startsWith("#") && l.includes("=")) env.unshift(l);
    }
    const ports: { host: number; container: number; ip?: string }[] = [];
    for (const p of s.ports) {
        const parts = p.replace(/\/tcp$/, "").replace(/^["']|["']$/g, "").split(":");
        const ip = parts.length === 3 && parts[0] !== "0.0.0.0" ? parts[0] : undefined;
        const hostPart = parts[parts.length - 2] ?? parts[0];
        // A range ("3006-3008:3000") gives each replica the next free port
        const range = /^(\d+)-(\d+)$/.exec(hostPart);
        let host = Number(hostPart);
        if (range) {
            host = Number(range[1]) + index - 1;
            if (host > Number(range[2])) return `Bind for 0.0.0.0:${range[1]}-${range[2]} failed: no free port left in the range for ${PROJECT}-${s.name}-${index}`;
        }
        ports.push({ host, container: Number(parts[parts.length - 1]), ...(ip ? { ip } : {}) });
    }
    const hc = s.healthcheck ?? (img.config.Healthcheck ? { test: img.config.Healthcheck.Test.slice(1).join(" "), interval: img.config.Healthcheck.Interval ?? 30, retries: img.config.Healthcheck.Retries ?? 3 } : undefined);
    return {
        id: h.hex(64),
        name: `${PROJECT}-${s.name}-${index}`,
        imageId,
        imageRef,
        cmd: s.entrypoint ? [...s.entrypoint, ...(s.command ?? [])] : [...(img.config.Entrypoint ?? []), ...(s.command ?? img.config.Cmd ?? [])],
        state: "created",
        exitCode: 0,
        oomKilled: false,
        created: h.now,
        ports,
        env,
        mounts,
        restart: s.restart,
        memoryMi: s.memoryMi,
        user: s.user ?? img.config.User ?? "root",
        workdir: s.workdir ?? img.config.WorkingDir ?? "/",
        fs: {},
        logs: [],
        networks: netsOf(s),
        ips: {},
        restartCount: 0,
        autoRemove: false,
        labels: { "com.docker.compose.project": PROJECT, "com.docker.compose.service": s.name, "com.docker.compose.config-hash": hashOf(h, s) },
        healthcheck: hc,
        init: s.init,
        stopTimeout: s.stopTimeout,
        logDriver: s.logging?.driver,
        logOpts: s.logging?.options && Object.keys(s.logging.options).length ? s.logging.options : undefined,
    };
}

/** Warnings from the last loadProject (unset variables), printed before compose's own output */
let warnings: string[] = [];

export function compose(h: DockerHost, tokens: string[]): Out {
    warnings = [];
    const r = composeCommand(h, tokens);
    return warnings.length ? { ...r, lines: [...warnings.map(info), ...r.lines] } : r;
}

function composeCommand(h: DockerHost, tokens: string[]): Out {
    // global flags: -f file, -p name
    const files: string[] = [];
    const profiles: string[] = [];
    const rest: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
        if ((tokens[i] === "-f" || tokens[i] === "--file") && tokens[i + 1]) files.push(tokens[++i]);
        else if (tokens[i] === "--profile" && tokens[i + 1]) profiles.push(tokens[++i]);
        else if ((tokens[i] === "-p" || tokens[i] === "--project-name") && tokens[i + 1]) i++;
        else rest.push(tokens[i]);
    }
    const [sub = "", ...args] = rest;
    const res: Out = { lines: [], ok: true, verb: `compose ${sub}`.trim(), extra: {} };
    const fail = (msg: string): Out => ({ ...res, ok: false, lines: msg.split("\n").map(err) });
    const lines = res.lines;
    const has = (f: string) => args.includes(f);

    if (!sub) return { ...res, lines: [out("Usage:  docker compose [OPTIONS] COMMAND"), info("Try: docker compose up -d, docker compose ps, docker compose logs, docker compose down")] };

    if (["up", "down", "ps", "logs", "exec", "stop", "start", "restart", "build", "config", "pull", "rm", "run"].includes(sub) === false) return fail(`unknown docker command: "compose ${sub}"`);

    const project = loadProject(h, files, profiles);
    warnings = project.warnings ?? [];
    if (project.error && sub !== "ps" && sub !== "down") return fail(project.error);

    switch (sub) {
        case "config": {
            // The file compose really uses: overrides merged, ${VARIABLES} filled in
            const doc = { name: PROJECT, ...project.doc };
            for (const k of project.inactive ?? []) delete doc.services[k];
            return { ...res, lines: stringifyYaml(doc).replace(/\n$/, "").split("\n").map(out), extra: { config: doc, files: project.files } };
        }

        case "run": {
            // docker compose run [--rm] [-d] [--service-ports] SERVICE [COMMAND…]: a one-off container
            let i = 0;
            const flags: string[] = [];
            while (i < args.length && args[i].startsWith("-")) flags.push(args[i++]);
            const [svc, ...cmd] = args.slice(i);
            const s = project.services.find((x) => x.name === svc);
            if (!svc) return fail('"docker compose run" requires at least 1 argument: SERVICE');
            if (!s) return fail(`no such service: ${svc}`);
            // Dependencies are started first, like up
            for (const d of s.dependsOn) if (!svcContainers(h, d.name).some((c) => c.state === "running")) {
                const r = composeCommand(h, ["up", "-d", d.name]);
                if (!r.ok) return r;
                lines.push(...r.lines);
            }
            let img = s.build ? h.imageByRef(`${PROJECT}-${s.name}:latest`) : h.imageByRef(s.image!);
            if (!img && s.image) img = h.pull(s.image).image;
            if (!img) return fail(s.build ? `image ${PROJECT}-${s.name} not built yet: run docker compose build ${s.name}` : `Error response from daemon: pull access denied for ${s.image}`);
            const made = makeContainer(h, { ...s, command: cmd.length ? cmd : s.command, ports: flags.includes("--service-ports") ? s.ports : [] }, 1, img.id, s.build ? `${PROJECT}-${s.name}:latest` : s.image!, project);
            if (typeof made === "string") return fail(made);
            made.name = `${PROJECT}-${s.name}-run-${h.hex(12)}`;
            made.labels["com.docker.compose.oneoff"] = "True";
            made.restart = "no";
            for (const n of netsOf(s)) ensureNetwork(h, n);
            h.containers.push(made);
            const p = h.start(made);
            if (p) return { ...res, ok: false, lines: [...lines, err(`Error response from daemon: ${p}`)] };
            if (flags.includes("-d") || flags.includes("--detach")) return { ...res, lines: [...lines, out(made.name)], extra: { run: { service: svc, container: made.name } } };
            // Attached: wait for it to finish and show its output
            for (let t = 0; t < 30 && made.state === "running"; t++) h.tick();
            lines.push(...made.logs.map((l) => (l.err ? err(l.text) : out(l.text))));
            const code = made.state === "running" ? undefined : made.exitCode;
            if (code !== undefined && flags.includes("--rm")) h.remove(made);
            if (code === undefined) lines.push(info(`(${made.name} is still running: one-off commands usually finish; use docker compose run -d for long ones)`));
            return { ...res, ok: code === 0 || code === undefined, lines, extra: { run: { service: svc, container: made.name, code, removed: flags.includes("--rm") && code !== undefined } } };
        }

        case "build":
        case "up": {
            const only = args.filter((a) => !a.startsWith("-") && !/^\w+=\d+$/.test(a));
            const scale: Record<string, number> = {};
            for (let i = 0; i < args.length; i++) if (args[i] === "--scale" && args[i + 1]) {
                const [k, v] = args[i + 1].split("=");
                scale[k] = Number(v);
            }
            // Services whose profile isn't active are left out, unless you name them
            const want = ordered(project.services).filter((s) => (!only.length ? !project.inactive?.includes(s.name) : only.includes(s.name) || project.services.some((x) => only.includes(x.name) && x.dependsOn.some((d) => d.name === s.name))));
            const progress: string[] = [];
            // Images: build or pull
            const images: Record<string, { id: string; ref: string }> = {};
            for (const s of want) {
                if (s.build) {
                    const tag = `${PROJECT}-${s.name}:latest`;
                    const existing = h.imageByRef(tag);
                    if (!existing || has("--build") || sub === "build") {
                        const r = build(h, { tag, contextDir: s.build.context, file: s.build.dockerfile });
                        if (!r.ok) return { ...res, ok: false, lines: [...r.lines.map((l) => (l.startsWith("ERROR") ? err(l) : out(l))), err(`failed to solve: service "${s.name}" failed to build`)] };
                        progress.push(` ✔ Service ${s.name}  Built`);
                        h.memo.composeBuilds = (h.memo.composeBuilds ?? 0) + 1;
                        res.extra.built = [...(res.extra.built ?? []), s.name];
                    }
                    const img = h.imageByRef(tag)!;
                    images[s.name] = { id: img.id, ref: tag };
                } else {
                    let img = h.imageByRef(s.image!);
                    if (!img) {
                        const p = h.pull(s.image!);
                        if (!p.image) return fail(`Error response from daemon: ${p.error}`);
                        progress.push(` ✔ ${s.name} Pulled`);
                        img = p.image;
                    }
                    images[s.name] = { id: img.id, ref: s.image! };
                }
            }
            if (sub === "build") return { ...res, lines: [...progress.map(out)] };
            // Network and volumes
            for (const net of [...new Set(want.flatMap(netsOf))]) if (ensureNetwork(h, net)) progress.push(` ✔ Network ${net}  Created`);
            for (const v of project.volumes) {
                const vn = `${PROJECT}_${v}`;
                if (!h.volumes.some((x) => x.name === vn)) {
                    h.volumes.push({ name: vn, created: h.now, files: {}, labels: { "com.docker.compose.project": PROJECT } });
                    progress.push(` ✔ Volume "${vn}"  Created`);
                }
            }
            // Containers, dependencies first
            for (const s of want) {
                for (const d of s.dependsOn) {
                    const dep = svcContainers(h, d.name)[0];
                    if (!dep) continue;
                    if (d.condition === "service_healthy") {
                        if (!dep.healthcheck) return { ...res, ok: false, lines: [...progress.map(out), err(`dependency failed to start: container ${dep.name} has no healthcheck configured`)] };
                        progress.push(` ✔ Container ${dep.name}  Waiting`);
                        for (let i = 0; i < 40 && dep.health?.status !== "healthy" && dep.health?.status !== "unhealthy" && dep.state === "running"; i++) h.tick();
                        if (dep.health?.status !== "healthy") return { ...res, ok: false, lines: [...progress.map(out), err(`dependency failed to start: container ${dep.name} is ${dep.state !== "running" ? "not running" : "unhealthy"}`)] };
                        progress.push(` ✔ Container ${dep.name}  Healthy`);
                    }
                }
                const n = scale[s.name] ?? s.replicas;
                const current = svcContainers(h, s.name);
                const hash = hashOf(h, s);
                for (let i = 1; i <= Math.max(n, current.length); i++) {
                    const name = `${PROJECT}-${s.name}-${i}`;
                    const existing = current.find((c) => c.name === name);
                    if (i > n) {
                        if (existing) {
                            h.stop(existing);
                            h.remove(existing);
                            progress.push(` ✔ Container ${name}  Removed`);
                        }
                        continue;
                    }
                    if (existing && existing.labels["com.docker.compose.config-hash"] === hash && existing.imageId === images[s.name].id) {
                        if (existing.state !== "running") {
                            const p = h.start(existing);
                            if (p) return { ...res, ok: false, lines: [...progress.map(out), err(`Error response from daemon: ${p}`)] };
                            progress.push(` ✔ Container ${name}  Started`);
                        } else progress.push(` ✔ Container ${name}  Running`);
                        continue;
                    }
                    if (existing) {
                        h.stop(existing);
                        h.remove(existing);
                    }
                    const made = makeContainer(h, s, i, images[s.name].id, images[s.name].ref, project);
                    if (typeof made === "string") return { ...res, ok: false, lines: [...progress.map(out), err(made)] };
                    h.containers.push(made);
                    progress.push(` ✔ Container ${name}  ${existing ? "Recreated" : "Created"}`);
                    const p = h.start(made);
                    if (p) return { ...res, ok: false, lines: [...progress.map(out), err(`Error response from daemon: ${p}`)] };
                    progress.push(` ✔ Container ${name}  Started`);
                }
            }
            h.touch();
            lines.push(out(`[+] Running ${progress.length}/${progress.length}`), ...progress.map(out));
            if (!has("-d") && !has("--detach")) {
                for (const c of projectContainers(h)) for (const l of c.logs) lines.push(out(`${c.labels["com.docker.compose.service"]}-${c.name.split("-").pop()}  | ${l.text}`));
                lines.push(info("(Without -d, compose stays attached and shows the logs until Ctrl+C. Here the stack keeps running in the background. Use -d next time.)"));
            }
            res.extra.up = want.map((s) => s.name);
            return res;
        }

        case "ps": {
            const list = projectContainers(h).filter((c) => has("-a") || has("--all") || c.state === "running" || c.state === "restarting");
            const rows = list.map((c) => {
                const st = statusOf(h, c);
                return [c.name, c.imageRef, `"${c.cmd.join(" ").slice(0, 18)}…"`, c.labels["com.docker.compose.service"], st, c.state === "running" ? c.ports.map(portLabel).join(", ") : ""];
            });
            return { ...res, lines: tableLines([["NAME", "IMAGE", "COMMAND", "SERVICE", "STATUS", "PORTS"], ...rows]) };
        }

        case "logs": {
            const svc = args.find((a) => !a.startsWith("-"));
            const list = projectContainers(h).filter((c) => !svc || c.labels["com.docker.compose.service"] === svc);
            if (svc && !list.length) return fail(`no such service: ${svc}`);
            const all = list.flatMap((c) => c.logs.map((l) => ({ ...l, who: `${c.labels["com.docker.compose.service"]}-${c.name.split("-").pop()}` }))).sort((a, b) => a.t - b.t);
            res.extra.service = svc;
            return { ...res, lines: all.map((l) => (l.err ? err(`${l.who}  | ${l.text}`) : out(`${l.who}  | ${l.text}`))) };
        }

        case "exec": {
            const clean = args.filter((a) => a !== "-T" && a !== "-it" && a !== "-i" && a !== "-t");
            const [svc, ...cmd] = clean;
            const c = svcContainers(h, svc ?? "")[0];
            if (!svc || !cmd.length) return fail('"docker compose exec" requires at least 2 arguments: SERVICE COMMAND');
            if (!c || c.state !== "running") return fail(`service "${svc}" is not running`);
            const r = containerExec(h, c, cmd);
            return { ...res, ok: r.code === 0, lines: r.lines, extra: { container: c.name, containerId: c.id, service: svc, ...r.extra } };
        }

        case "stop":
        case "start":
        case "restart":
        case "rm": {
            const only = args.filter((a) => !a.startsWith("-"));
            for (const c of projectContainers(h).filter((x) => !only.length || only.includes(x.labels["com.docker.compose.service"]))) {
                if (sub === "rm") h.stop(c);
                else if (sub !== "start") h.gracefulStop(c);
                if (sub === "rm") h.remove(c);
                if (sub === "start" || sub === "restart") {
                    c.stoppedByUser = false;
                    h.start(c);
                }
                lines.push(out(` ✔ Container ${c.name}  ${sub === "stop" ? "Stopped" : sub === "rm" ? "Removed" : "Started"}`));
            }
            return res;
        }

        case "down": {
            for (const c of [...projectContainers(h)]) {
                h.gracefulStop(c);
                h.remove(c);
                lines.push(out(` ✔ Container ${c.name}  Removed`));
            }
            // The project's networks: default, plus any declared in networks:
            for (const n of h.networks.filter((x) => !x.builtin && x.name.startsWith(`${PROJECT}_`))) {
                if (h.containers.some((c) => c.networks.includes(n.name) && c.state === "running")) continue;
                h.networks = h.networks.filter((x) => x !== n);
                lines.push(out(` ✔ Network ${n.name}  Removed`));
            }
            if (has("-v") || has("--volumes")) {
                for (const v of h.volumes.filter((x) => x.labels["com.docker.compose.project"] === PROJECT)) lines.push(out(` ✔ Volume ${v.name}  Removed`));
                h.volumes = h.volumes.filter((x) => x.labels["com.docker.compose.project"] !== PROJECT);
                res.extra.volumesRemoved = true;
            }
            lines.unshift(out(`[+] Running ${lines.length}/${lines.length}`));
            h.touch();
            return res;
        }

        default:
            return fail(`docker compose ${sub} isn't available in this practice terminal`);
    }
}

function tableLines(rows: string[][]): Line[] {
    const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] ?? "").length)));
    return rows.map((r) => out(r.map((cell, i) => (i === r.length - 1 ? cell : (cell ?? "").padEnd(w[i] + 3))).join("").trimEnd()));
}
