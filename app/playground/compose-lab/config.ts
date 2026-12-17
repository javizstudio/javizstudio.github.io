// Reads compose files (Compose Specification) into a checked, normalised model.
// Simplified: no host environment variables (only .env), no extends/include, no anchors, short messages that follow the real ones.

import { isObj, readYaml, seconds, type Obj } from "./yaml-lite";

export type Condition = "service_started" | "service_healthy" | "service_completed_successfully";
export type PortSpec = { hostIp: string; host: number | null; hostEnd: number | null; container: number; proto: "tcp" | "udp" };
export type VolumeSpec = { kind: "named" | "bind" | "anon"; source: string; target: string; ro: boolean };
export type Health = { test: string; interval: number; retries: number; startPeriod: number };
export type Restart = "no" | "always" | "unless-stopped" | "on-failure";

export type ServiceCfg = {
    name: string;
    image?: string;
    build?: string;
    env: Record<string, string>;
    envFiles: string[];
    ports: PortSpec[];
    volumes: VolumeSpec[];
    networks: string[];
    aliases: Record<string, string[]>;
    dependsOn: Record<string, Condition>;
    healthcheck?: Health;
    restart: Restart;
    maxRetries: number;
    profiles: string[];
    replicas: number;
    secrets: string[];
    containerName?: string;
    command?: string;
};

export type Config = {
    project: string;
    services: ServiceCfg[];
    volumes: string[];
    networks: string[];
    secrets: Record<string, string>;
    warnings: string[];
    error?: string;
    files: string[];
};

export const DEFAULT_PROJECT = "myapp";
const MAIN_FILES = ["compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"];
const OVERRIDE_FILES = ["compose.override.yaml", "compose.override.yml", "docker-compose.override.yaml", "docker-compose.override.yml"];
const SERVICE_KEYS = ["image", "build", "command", "entrypoint", "environment", "env_file", "ports", "expose", "volumes", "networks", "depends_on", "healthcheck", "restart", "profiles", "deploy", "scale", "secrets", "container_name", "hostname", "working_dir", "user", "labels", "init", "stop_grace_period", "platform", "pull_policy", "logging", "cap_drop", "read_only", "tty", "stdin_open", "extra_hosts", "mem_limit"];
const TOP_KEYS = ["name", "version", "services", "volumes", "networks", "secrets", "configs", "include", "x-"];

/** Compose reads variables from .env next to the compose file. */
export function parseEnvFile(text: string): Record<string, string> {
    const vars: Record<string, string> = {};
    for (const raw of text.split("\n")) {
        const l = raw.trim();
        if (!l || l.startsWith("#")) continue;
        const m = /^(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*)$/.exec(l);
        if (!m) continue;
        let v = m[2].trim();
        if (/^".*"$/.test(v) || /^'.*'$/.test(v)) v = v.slice(1, -1);
        else v = v.replace(/\s+#.*$/, "");
        vars[m[1]] = v;
    }
    return vars;
}

/** ${VAR}, ${VAR:-default}, ${VAR-default}, ${VAR:?message}, $VAR and $$ (a literal $). */
export function interpolate(text: string, vars: Record<string, string>, warnings: string[]): string {
    return text.replace(/\$\$|\$\{([A-Za-z_]\w*)(?:(:?[-?])([^}]*))?\}|\$([A-Za-z_]\w*)/g, (m, a: string | undefined, op: string | undefined, arg: string | undefined, b: string | undefined) => {
        if (m === "$$") return "$";
        const k = (a ?? b)!;
        const v = vars[k];
        const empty = v === undefined || (op?.startsWith(":") === true && v === "");
        if (op?.endsWith("-")) return empty ? (arg ?? "") : v!;
        if (op?.endsWith("?")) {
            if (empty) throw new Error(`required variable ${k} is missing a value: ${arg || "variable is not set"}`);
            return v!;
        }
        if (v === undefined) {
            const w = `The "${k}" variable is not set. Defaulting to a blank string.`;
            if (!warnings.includes(w)) warnings.push(w);
            return "";
        }
        return v;
    });
}

function interpolateDeep(v: unknown, vars: Record<string, string>, warnings: string[]): unknown {
    if (typeof v === "string") return interpolate(v, vars, warnings);
    if (Array.isArray(v)) return v.map((x) => interpolateDeep(x, vars, warnings));
    if (isObj(v)) {
        const o: Obj = {};
        for (const [k, x] of Object.entries(v)) o[k] = interpolateDeep(x, vars, warnings);
        return o;
    }
    return v;
}

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** environment as a list of "K=V" or a map, both become a map */
function envMap(v: unknown): Record<string, string> {
    const out: Record<string, string> = {};
    if (Array.isArray(v)) {
        for (const item of v) {
            const s = str(item);
            const i = s.indexOf("=");
            if (i < 0) out[s] = "";
            else out[s.slice(0, i)] = s.slice(i + 1);
        }
    } else if (isObj(v)) {
        for (const [k, x] of Object.entries(v)) out[k] = str(x);
    }
    return out;
}

/** How compose merges an override file: maps merge, ports/volumes lists are combined, other values are replaced. */
function mergeService(base: Obj, over: Obj): Obj {
    const out: Obj = { ...base };
    for (const [k, v] of Object.entries(over)) {
        const b = base[k];
        if (k === "environment" || k === "labels") out[k] = { ...envMap(b), ...envMap(v) };
        else if (k === "ports" && Array.isArray(b) && Array.isArray(v)) out[k] = [...b, ...v.filter((x) => !b.some((y) => str(y) === str(x)))];
        else if (k === "volumes" && Array.isArray(b) && Array.isArray(v)) {
            const target = (x: unknown) => (isObj(x) ? str(x.target) : str(x).split(":")[1] ?? str(x));
            out[k] = [...b.filter((x) => !v.some((y) => target(y) === target(x))), ...v];
        } else if (k === "depends_on" && (isObj(b) || Array.isArray(b)) && (isObj(v) || Array.isArray(v))) out[k] = { ...depMap(b), ...depMap(v) };
        else if (k === "env_file" && b !== undefined) out[k] = [...asList(b), ...asList(v)];
        else if (isObj(b) && isObj(v) && !["healthcheck"].includes(k)) out[k] = mergeService(b, v);
        else out[k] = v;
    }
    return out;
}
const asList = (v: unknown): unknown[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const depMap = (v: unknown): Obj => {
    if (Array.isArray(v)) return Object.fromEntries(v.map((n) => [str(n), { condition: "service_started" }]));
    return isObj(v) ? v : {};
};

function parsePort(p: unknown, where: string): PortSpec[] {
    if (isObj(p)) {
        const target = Number(p.target);
        if (!Number.isInteger(target)) throw new Error(`${where}: ports need a target`);
        const pub = p.published === undefined ? null : Number(p.published);
        return [{ hostIp: str(p.host_ip) || "0.0.0.0", host: pub, hostEnd: null, container: target, proto: p.protocol === "udp" ? "udp" : "tcp" }];
    }
    let s = str(p);
    let proto: "tcp" | "udp" = "tcp";
    const pm = /\/(tcp|udp)$/.exec(s);
    if (pm) {
        proto = pm[1] as "tcp" | "udp";
        s = s.slice(0, -pm[0].length);
    }
    const parts = s.split(":");
    const num = (x: string) => {
        if (!/^\d+$/.test(x) || Number(x) < 1 || Number(x) > 65535) throw new Error(`${where}: invalid containerPort: ${x || "(empty)"}`);
        return Number(x);
    };
    let hostIp = "0.0.0.0";
    if (parts.length === 3) hostIp = parts.shift()!;
    if (parts.length === 1) return [{ hostIp, host: null, hostEnd: null, container: num(parts[0]), proto }];
    if (parts.length !== 2) throw new Error(`${where}: invalid port "${str(p)}"`);
    const range = /^(\d+)-(\d+)$/.exec(parts[0]);
    if (range) {
        const a = num(range[1]);
        const b = num(range[2]);
        if (b < a) throw new Error(`${where}: invalid hostPort range ${parts[0]}`);
        return [{ hostIp, host: a, hostEnd: b, container: num(parts[1]), proto }];
    }
    return [{ hostIp, host: parts[0] === "" ? null : num(parts[0]), hostEnd: null, container: num(parts[1]), proto }];
}

function parseVolume(v: unknown, where: string): VolumeSpec {
    if (isObj(v)) {
        const type = str(v.type) || "volume";
        const target = str(v.target);
        if (!target) throw new Error(`${where}: volume needs a target`);
        const source = str(v.source);
        return { kind: type === "bind" ? "bind" : source ? "named" : "anon", source, target, ro: v.read_only === true };
    }
    const s = str(v);
    const parts = s.split(":");
    if (parts.length === 1) return { kind: "anon", source: "", target: parts[0], ro: false };
    const source = parts[0];
    const target = parts[1];
    const ro = (parts[2] ?? "").split(",").includes("ro");
    if (!target.startsWith("/")) throw new Error(`${where}: invalid mount path: "${target}" mount path must be absolute`);
    const bind = source.startsWith(".") || source.startsWith("/") || source.startsWith("~");
    return { kind: bind ? "bind" : "named", source, target, ro };
}

function healthOf(h: unknown, where: string): Health | undefined {
    if (!isObj(h)) return undefined;
    if (h.disable === true) return undefined;
    let test = "";
    if (Array.isArray(h.test)) {
        const t = h.test.map(str);
        if (t[0] === "NONE") return undefined;
        test = t[0] === "CMD-SHELL" || t[0] === "CMD" ? t.slice(1).join(" ") : t.join(" ");
    } else test = str(h.test);
    if (!test) throw new Error(`${where}.healthcheck: test is missing`);
    const dur = (k: string, d: number) => {
        if (h[k] === undefined) return d;
        const s = seconds(h[k]);
        if (s === null) throw new Error(`${where}.healthcheck.${k}: invalid duration "${str(h[k])}". Use 5s, 1m30s ...`);
        return s;
    };
    return { test, interval: dur("interval", 30), retries: h.retries === undefined ? 3 : Number(h.retries), startPeriod: dur("start_period", 0) };
}

/** Pick the files compose would read. */
export function composeFiles(files: Record<string, string>, fileArgs: string[] = []): string[] {
    if (fileArgs.length) return fileArgs;
    const main = MAIN_FILES.find((f) => files[f] !== undefined);
    if (!main) return [];
    const over = OVERRIDE_FILES.find((f) => files[f] !== undefined);
    return over ? [main, over] : [main];
}

export function loadConfig(files: Record<string, string>, opts: { fileArgs?: string[]; profiles?: string[]; project?: string; allProfiles?: boolean } = {}): Config {
    const cfg: Config = { project: opts.project ?? DEFAULT_PROJECT, services: [], volumes: [], networks: [], secrets: {}, warnings: [], files: [] };
    const fail = (error: string): Config => ({ ...cfg, error });
    const used = composeFiles(files, opts.fileArgs);
    if (!used.length) return fail("no configuration file provided: not found");
    cfg.files = used;
    const vars = parseEnvFile(files[".env"] ?? "");

    let doc: Obj = {};
    for (const f of used) {
        if (files[f] === undefined) return fail(`open ~/${cfg.project}/${f}: no such file or directory`);
        const r = readYaml(files[f]);
        if (!r.ok) return fail(r.error);
        if (r.value === null) continue;
        if (!isObj(r.value)) return fail(`${f}: top-level object must be a mapping`);
        let one: Obj;
        try {
            one = interpolateDeep(r.value, vars, cfg.warnings) as Obj;
        } catch (e) {
            return fail((e as Error).message);
        }
        if (one.version !== undefined) cfg.warnings.push(`${f}: the attribute \`version\` is obsolete, it will be ignored, please remove it to avoid potential confusion`);
        for (const k of Object.keys(one)) if (!TOP_KEYS.includes(k) && !k.startsWith("x-")) return fail(`validating ${f}: Additional property ${k} is not allowed`);
        const merged: Obj = { ...doc };
        for (const [k, v] of Object.entries(one)) {
            if (k === "services" && isObj(v)) {
                const base = isObj(doc.services) ? doc.services : {};
                const out: Obj = { ...base };
                for (const [sn, sv] of Object.entries(v)) out[sn] = isObj(sv) && isObj(base[sn]) ? mergeService(base[sn] as Obj, sv) : sv;
                merged.services = out;
            } else if ((k === "volumes" || k === "networks" || k === "secrets") && isObj(v)) merged[k] = { ...(isObj(doc[k]) ? (doc[k] as Obj) : {}), ...v };
            else merged[k] = v;
        }
        doc = merged;
    }
    if (typeof doc.name === "string" && !opts.project) cfg.project = doc.name;
    if (!isObj(doc.services) || !Object.keys(doc.services).length) return fail("no service selected");

    const topVolumes = isObj(doc.volumes) ? Object.keys(doc.volumes) : [];
    const topNetworks = isObj(doc.networks) ? Object.keys(doc.networks) : [];
    const topSecrets: Record<string, string> = {};
    if (isObj(doc.secrets)) {
        for (const [k, v] of Object.entries(doc.secrets)) {
            if (isObj(v) && typeof v.file === "string") topSecrets[k] = v.file.replace(/^\.\//, "");
            else return fail(`secrets.${k}: only "file:" secrets are supported in this practice editor`);
        }
    }
    cfg.volumes = topVolumes;
    cfg.networks = topNetworks;
    cfg.secrets = topSecrets;

    const raws = doc.services as Obj;
    const all: ServiceCfg[] = [];
    try {
        for (const [name, rawV] of Object.entries(raws)) {
            const where = `services.${name}`;
            if (!isObj(rawV)) return fail(`${where} must be a mapping`);
            const raw = rawV;
            for (const k of Object.keys(raw)) if (!SERVICE_KEYS.includes(k) && !k.startsWith("x-")) return fail(`validating ${cfg.files[cfg.files.length - 1]}: ${where} Additional property ${k} is not allowed`);
            if (raw.ports !== undefined && !Array.isArray(raw.ports)) return fail(`validating ${cfg.files[0]}: ${where}.ports must be a list`);
            if (raw.volumes !== undefined && !Array.isArray(raw.volumes)) return fail(`validating ${cfg.files[0]}: ${where}.volumes must be a list`);
            if (raw.environment !== undefined && !isObj(raw.environment) && !Array.isArray(raw.environment)) return fail(`validating ${cfg.files[0]}: ${where}.environment must be a mapping or a list`);
            if (raw.depends_on !== undefined && !isObj(raw.depends_on) && !Array.isArray(raw.depends_on)) return fail(`validating ${cfg.files[0]}: ${where}.depends_on must be a list or a mapping`);
            const build = isObj(raw.build) ? str(raw.build.context) || "." : raw.build !== undefined ? str(raw.build) : undefined;
            const image = raw.image === undefined ? undefined : str(raw.image);
            if (!image && build === undefined) return fail(`service "${name}" has neither an image nor a build context specified: invalid compose project`);
            const dependsOn: Record<string, Condition> = {};
            for (const [d, v] of Object.entries(depMap(raw.depends_on))) {
                const c = isObj(v) ? str(v.condition) || "service_started" : "service_started";
                if (!["service_started", "service_healthy", "service_completed_successfully"].includes(c)) return fail(`validating ${cfg.files[0]}: ${where}.depends_on.${d}.condition must be one of service_started, service_healthy, service_completed_successfully`);
                dependsOn[d] = c as Condition;
            }
            const nets: string[] = [];
            const aliases: Record<string, string[]> = {};
            if (Array.isArray(raw.networks)) nets.push(...raw.networks.map(str));
            else if (isObj(raw.networks)) {
                for (const [n, v] of Object.entries(raw.networks)) {
                    nets.push(n);
                    if (isObj(v) && Array.isArray(v.aliases)) aliases[n] = v.aliases.map(str);
                }
            }
            const restartRaw = raw.restart === undefined || raw.restart === false ? "no" : str(raw.restart);
            const rm = /^(no|always|unless-stopped|on-failure)(?::(\d+))?$/.exec(restartRaw);
            if (!rm) return fail(`validating ${cfg.files[0]}: ${where}.restart must be one of no, always, on-failure, unless-stopped`);
            const deploy = isObj(raw.deploy) ? raw.deploy : {};
            const replicas = raw.scale !== undefined ? Number(raw.scale) : deploy.replicas !== undefined ? Number(deploy.replicas) : 1;
            if (!Number.isInteger(replicas) || replicas < 0) return fail(`${where}: replicas must be a whole number`);
            const secretsList = asList(raw.secrets).map((s) => (isObj(s) ? str(s.source) : str(s)));
            const envFiles = asList(raw.env_file).map((e) => (isObj(e) ? str(e.path) : str(e)).replace(/^\.\//, ""));
            const cmd = raw.command === undefined ? undefined : Array.isArray(raw.command) ? raw.command.map(str).join(" ") : str(raw.command);
            const svc: ServiceCfg = {
                name,
                image,
                build: build === undefined ? undefined : build.replace(/^\.\//, "").replace(/\/$/, "") || ".",
                env: envMap(raw.environment),
                envFiles,
                ports: asList(raw.ports).flatMap((p) => parsePort(p, where)),
                volumes: asList(raw.volumes).map((v) => parseVolume(v, where)),
                networks: nets,
                aliases,
                dependsOn,
                healthcheck: healthOf(raw.healthcheck, where),
                restart: rm[1] as Restart,
                maxRetries: rm[2] ? Number(rm[2]) : Infinity,
                profiles: asList(raw.profiles).map(str),
                replicas,
                secrets: secretsList,
                containerName: raw.container_name === undefined ? undefined : str(raw.container_name),
                command: cmd,
            };
            if (svc.containerName && svc.replicas > 1) return fail(`can't set container_name and ${name} as container name must be unique: invalid compose project`);
            all.push(svc);
        }
    } catch (e) {
        return fail(`validating ${cfg.files[0]}: ${(e as Error).message}`);
    }

    const names = all.map((s) => s.name);
    const active = (s: ServiceCfg) => opts.allProfiles || s.profiles.length === 0 || s.profiles.some((p) => (opts.profiles ?? []).includes(p));
    for (const s of all) {
        if (!active(s)) continue;
        for (const d of Object.keys(s.dependsOn)) {
            const target = all.find((x) => x.name === d);
            if (!target || !active(target)) return fail(`service "${s.name}" depends on undefined service "${d}": invalid compose project`);
            if (s.dependsOn[d] === "service_healthy" && !target.healthcheck) return fail(`service "${s.name}" depends on "${d}" with condition service_healthy, but "${d}" has no healthcheck`);
        }
        for (const v of s.volumes) if (v.kind === "named" && !topVolumes.includes(v.source)) return fail(`service "${s.name}" refers to undefined volume ${v.source}: invalid compose project`);
        for (const n of s.networks) if (n !== "default" && !topNetworks.includes(n)) return fail(`service "${s.name}" refers to undefined network ${n}: invalid compose project`);
        for (const sec of s.secrets) if (!(sec in topSecrets)) return fail(`service "${s.name}" refers to undefined secret ${sec}: invalid compose project`);
    }
    // dependency cycles
    const seen = new Map<string, number>();
    const visit = (n: string, path: string[]): string | null => {
        if (seen.get(n) === 2) return null;
        if (seen.get(n) === 1) return [...path.slice(path.indexOf(n)), n].join(" -> ");
        seen.set(n, 1);
        const s = all.find((x) => x.name === n);
        for (const d of Object.keys(s?.dependsOn ?? {})) {
            const c = visit(d, [...path, n]);
            if (c) return c;
        }
        seen.set(n, 2);
        return null;
    };
    for (const n of names) {
        const c = visit(n, []);
        if (c) return fail(`dependency cycle detected: ${c}`);
    }
    cfg.services = all.filter(active);
    return cfg;
}

/** The services that start for `up` with these names (the names, plus everything they depend on). Empty names = every active service. */
export function selectServices(cfg: Config, names: string[], files: Record<string, string>, fileArgs: string[] = []): { services: ServiceCfg[]; error?: string } {
    if (!names.length) return { services: cfg.services };
    const everything = loadConfig(files, { fileArgs, project: cfg.project, allProfiles: true });
    if (everything.error) return { services: [], error: everything.error };
    const want = new Set<string>();
    const add = (n: string): string | null => {
        const s = everything.services.find((x) => x.name === n);
        if (!s) return `no such service: ${n}`;
        if (want.has(n)) return null;
        want.add(n);
        for (const d of Object.keys(s.dependsOn)) {
            const e = add(d);
            if (e) return e;
        }
        return null;
    };
    for (const n of names) {
        const e = add(n);
        if (e) return { services: [], error: e };
    }
    return { services: everything.services.filter((s) => want.has(s.name)) };
}

/** What `docker compose config` prints, as plain data (the real command sorts keys the same way). */
export function configView(cfg: Config): Obj {
    const services: Obj = {};
    for (const s of cfg.services) {
        const o: Obj = {};
        if (s.build !== undefined) o.build = { context: `~/${cfg.project}${s.build === "." ? "" : "/" + s.build}` };
        if (s.command) o.command = s.command.split(" ");
        if (s.containerName) o.container_name = s.containerName;
        if (Object.keys(s.dependsOn).length) o.depends_on = Object.fromEntries(Object.entries(s.dependsOn).map(([k, c]) => [k, { condition: c, required: true }]));
        if (Object.keys(s.env).length) o.environment = s.env;
        if (s.envFiles.length) o.env_file = s.envFiles.map((f) => ({ path: `~/${cfg.project}/${f}`, required: true }));
        if (s.healthcheck) o.healthcheck = { test: ["CMD-SHELL", s.healthcheck.test], interval: `${s.healthcheck.interval}s`, retries: s.healthcheck.retries, ...(s.healthcheck.startPeriod ? { start_period: `${s.healthcheck.startPeriod}s` } : {}) };
        if (s.image) o.image = s.image;
        o.networks = Object.fromEntries((s.networks.length ? s.networks : ["default"]).map((n) => [n, s.aliases[n] ? { aliases: s.aliases[n] } : null]));
        if (s.ports.length) o.ports = s.ports.map((p) => ({ mode: "ingress", ...(p.hostIp !== "0.0.0.0" ? { host_ip: p.hostIp } : {}), target: p.container, ...(p.host !== null ? { published: p.hostEnd ? `${p.host}-${p.hostEnd}` : String(p.host) } : {}), protocol: p.proto }));
        if (s.profiles.length) o.profiles = s.profiles;
        if (s.restart !== "no") o.restart = s.restart + (s.maxRetries !== Infinity ? `:${s.maxRetries}` : "");
        if (s.secrets.length) o.secrets = s.secrets.map((n) => ({ source: n }));
        if (s.volumes.length) o.volumes = s.volumes.map((v) => ({ type: v.kind === "bind" ? "bind" : "volume", ...(v.source ? { source: v.kind === "bind" ? `~/${cfg.project}/${v.source.replace(/^\.\//, "")}` : v.source } : {}), target: v.target, ...(v.ro ? { read_only: true } : {}) }));
        if (s.replicas !== 1) o.deploy = { replicas: s.replicas };
        services[s.name] = o;
    }
    const used = new Set(cfg.services.flatMap((s) => (s.networks.length ? s.networks : ["default"])));
    const networks: Obj = {};
    for (const n of [...used].sort()) networks[n] = { name: `${cfg.project}_${n}` };
    const volumes: Obj = {};
    for (const v of cfg.volumes) volumes[v] = { name: `${cfg.project}_${v}` };
    const secrets: Obj = {};
    for (const [k, f] of Object.entries(cfg.secrets)) secrets[k] = { name: `${cfg.project}_${k}`, file: `~/${cfg.project}/${f}` };
    const view: Obj = { name: cfg.project, services, networks };
    if (Object.keys(volumes).length) view.volumes = volumes;
    if (Object.keys(secrets).length) view.secrets = secrets;
    return view;
}
