/* eslint-disable @typescript-eslint/no-explicit-any */
// docker build: reads the Dockerfile from the project folder (the Files tab), uses the folder as the
// build context, keeps a layer cache, supports multi-stage builds, and prints BuildKit-style output.

import { HOST_PLATFORM, type DockerHost, type Image } from "./engine";
import { fmtSize, SIZES, type ImageConfig, type Layer } from "./images";

const { MB, KB } = SIZES;

type Instr = { op: string; args: string; line: number; raw: string };

export function parseDockerfile(text: string): Instr[] {
    const out: Instr[] = [];
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    for (let i = 0; i < lines.length; i++) {
        let l = lines[i];
        const start = i;
        if (/^\s*#/.test(l) || !l.trim()) continue;
        while (/\\\s*$/.test(l) && i + 1 < lines.length) l = l.replace(/\\\s*$/, " ") + lines[++i].trim();
        const m = /^\s*(\w+)\s*(.*)$/.exec(l);
        if (!m) continue;
        out.push({ op: m[1].toUpperCase(), args: m[2].trim(), line: start + 1, raw: l.trim() });
    }
    return out;
}

/** JSON form ["a","b"] or shell form (wrapped in /bin/sh -c) */
function cmdForm(args: string): string[] {
    if (args.startsWith("[")) {
        try {
            const v = JSON.parse(args);
            if (Array.isArray(v)) return v.map(String);
        } catch {
            /* fall through to shell form */
        }
    }
    return ["/bin/sh", "-c", args];
}

/** .dockerignore: simple patterns (name, dir/, *.ext, **) */
function ignored(path: string, patterns: string[]): boolean {
    let skip = false;
    for (const raw of patterns) {
        const neg = raw.startsWith("!");
        const p = (neg ? raw.slice(1) : raw).replace(/^\.\//, "").replace(/\/$/, "");
        if (!p) continue;
        const re = new RegExp("^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "§").replace(/\*/g, "[^/]*").replace(/§/g, ".*").replace(/\?/g, ".") + "(/.*)?$");
        if (re.test(path)) skip = !neg;
    }
    return skip;
}

/** Line up the timing column like BuildKit (long lines just get one space) */
const pad = (s: string) => (s.length >= 63 ? s + " " : s.padEnd(64));

const hashText = (s: string) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(16).padStart(8, "0");
};

type Stage = { name?: string; index: number; layers: Layer[]; config: ImageConfig; bins: string[]; fs: Record<string, string>; key: string; baseRef: string };

export type BuildResult = { ok: boolean; lines: string[]; image?: Image; contextBytes: number; cachedSteps: number; ranSteps: number; /** Just the numbered steps, for multi-platform output */ steps?: string[]; seconds?: number };

/** "nginx" → docker.io/library/nginx, "gcr.io/distroless/x" stays as it is */
const fullRef = (ref: string) => {
    const first = ref.split("/")[0];
    if (ref.includes("/") && (first.includes(".") || first.includes(":"))) return ref;
    return `docker.io/${ref.includes("/") ? "" : "library/"}${ref}`;
};

export type BuildOptions = {
    tag?: string;
    file?: string;
    contextDir?: string;
    noCache?: boolean;
    /** --build-arg NAME=value */
    buildArgs?: Record<string, string>;
    /** --platform linux/amd64 (default: this laptop's) */
    platform?: string;
    /** Show the platform in each step, like a multi-platform build does */
    showPlatform?: boolean;
    /** --secret id=…: only RUN --mount=type=secret steps can read them, and they never reach a layer */
    secrets?: Record<string, string>;
};

export function build(h: DockerHost, opts: BuildOptions): BuildResult {
    const platform = opts.platform ?? HOST_PLATFORM;
    // Building for another CPU runs under QEMU emulation: much slower
    const slow = platform === HOST_PLATFORM ? 1 : 4;
    const args: Record<string, string> = {};
    const sub = (text: string, env: string[] = []) =>
        text.replace(/\$\{(\w+)(?::-([^}]*))?\}|\$(\w+)/g, (m, a: string | undefined, def: string | undefined, b: string | undefined) => {
            const k = (a ?? b)!;
            if (k in args) return args[k] || def || "";
            const e = env.find((x) => x.startsWith(k + "="));
            if (e) return e.slice(k.length + 1);
            return def ?? m;
        });
    const file = opts.file ?? "Dockerfile";
    const dir = (opts.contextDir ?? ".").replace(/^\.\/?/, "").replace(/\/$/, "");
    const rel = (k: string) => (dir ? (k.startsWith(dir + "/") ? k.slice(dir.length + 1) : null) : k);
    const dfPath = dir ? `${dir}/${file}` : file;
    const text = h.files[dfPath] ?? h.files[file];
    const fail = (msg: string, lines: string[] = []): BuildResult => ({ ok: false, lines: [...lines, `ERROR: ${msg}`], contextBytes: 0, cachedSteps: 0, ranSteps: 0 });
    if (text === undefined) return fail(`failed to solve: failed to read dockerfile: open ${file}: no such file or directory`);
    const instrs = parseDockerfile(text);
    if (!instrs.length || instrs.find((i) => i.op !== "ARG")?.op !== "FROM") return fail("failed to solve: dockerfile parse error on line 1: no build stage in current context");
    const known = ["FROM", "RUN", "COPY", "ADD", "WORKDIR", "ENV", "EXPOSE", "CMD", "ENTRYPOINT", "USER", "ARG", "LABEL", "HEALTHCHECK", "VOLUME", "SHELL", "STOPSIGNAL", "ONBUILD", "MAINTAINER"];
    const bad = instrs.find((i) => !known.includes(i.op));
    if (bad) return fail(`failed to solve: dockerfile parse error on line ${bad.line}: unknown instruction: ${bad.op}`);

    // Build context: the project folder minus .dockerignore
    const ignore = (h.files[dir ? `${dir}/.dockerignore` : ".dockerignore"] ?? "").split("\n").map((s) => s.trim()).filter((s) => s && !s.startsWith("#"));
    const ctx: Record<string, string> = {};
    for (const [k, v] of Object.entries(h.files)) {
        const r = rel(k);
        if (r !== null && !ignored(r, ignore)) ctx[r] = v;
    }
    const bulk: Record<string, number> = {};
    for (const [k, v] of Object.entries(h.bulk)) {
        const r = rel(k);
        if (r !== null && !ignored(r, ignore)) bulk[r] = v;
    }
    const contextBytes = Object.values(ctx).reduce((n, v) => n + v.length, 0) + Object.values(bulk).reduce((n, v) => n + v, 0);

    // BuildKit numbers only the steps that make layers
    const steps = instrs.filter((i) => ["FROM", "RUN", "COPY", "ADD", "WORKDIR"].includes(i.op)).length;
    const head = [
        pad(` => [internal] load build definition from ${file}`) + "0.0s",
        pad(` => => transferring dockerfile: ${text.length}B`) + "0.0s",
    ];
    const bases = instrs.filter((i) => i.op === "FROM").map((i) => i.args.split(/\s+/)[0]);
    for (const b of [...new Set(bases)]) if (!instrs.some((i) => i.op === "FROM" && new RegExp(`\\bAS\\s+${b}$`, "i").test(i.args))) head.push(pad(` => [internal] load metadata for ${fullRef(b.includes(":") || b.includes("$") ? b : b + ":latest")}`) + "0.9s");
    head.push(pad(` => [internal] load .dockerignore`) + "0.0s", pad(` => => transferring context: ${ignore.length ? 2 : 0}B`) + "0.0s", pad(` => [internal] load build context`) + "0.1s", pad(` => => transferring context: ${fmtSize(contextBytes)}`) + `${Math.max(0.1, contextBytes / (60 * MB)).toFixed(1)}s`);

    const stages: Stage[] = [];
    const body: string[] = [];
    let stage: Stage | undefined;
    let n = 0;
    let cached = 0;
    let ran = 0;
    let seconds = 1.2;

    const cachedLabels: string[] = [];
    const ranLabels: string[] = [];
    const stepPrefix = () => `${opts.showPlatform ? platform + " " : ""}${stage?.name ? stage.name + " " : ""}${n}/${steps}`;
    const stepLines: string[] = [];
    const stepLine = (label: string, hit: boolean, secs: number) => {
        (hit ? cachedLabels : ranLabels).push(label);
        const line = pad(` => ${hit ? "CACHED " : ""}[${stepPrefix()}] ${label}`) + `${hit ? "0.0" : (secs * slow).toFixed(1)}s`;
        body.push(line);
        stepLines.push(line);
        seconds += hit ? 0 : secs * slow;
    };
    let npmFromCache = 0;
    const err = (label: string, out: string[], msg: string): BuildResult => ({
        ok: false,
        lines: [`[+] Building ${seconds.toFixed(1)}s (${n}/${steps}) FINISHED`, ...head, ...body, pad(` => ERROR [${stepPrefix()}] ${label}`) + "1.2s", "------", ` > [${n}/${steps}] ${label}:`, ...out.map((l, i) => `${(0.4 + i * 0.05).toFixed(3)} ${l}`), "------", `ERROR: failed to solve: ${msg}`],
        contextBytes,
        cachedSteps: cached,
        ranSteps: ran,
    });

    /** Add a layer (or reuse it from the cache) */
    const layer = (instr: Instr, label: string, extraKey: string, make: () => { size: number; files?: Record<string, string>; secs: number } | { error: string[]; msg: string }, createdBy?: string): BuildResult | null => {
        const key = hashText(`${stage!.key}|${instr.op} ${instr.args}|${extraKey}`);
        const hit = !opts.noCache ? h.buildCache[key] : undefined;
        if (hit) {
            stage!.layers.push(hit);
            Object.assign(stage!.fs, hit.files ?? {});
            stage!.key = key;
            cached++;
            stepLine(label, true, 0);
            return null;
        }
        const r = make();
        if ("error" in r) return err(label, r.error, r.msg);
        const l: Layer = { id: h.hex(12), size: r.size, createdBy: createdBy ?? `${instr.op} ${instr.args} # buildkit`, files: r.files };
        h.buildCache[key] = l;
        stage!.layers.push(l);
        Object.assign(stage!.fs, r.files ?? {});
        stage!.key = key;
        ran++;
        stepLine(label, false, r.secs);
        return null;
    };
    const meta = (instr: Instr) => {
        stage!.layers.push({ id: "<missing>", size: 0, createdBy: `${instr.op} ${instr.args}` });
        stage!.key = hashText(`${stage!.key}|${instr.op} ${instr.args}`);
    };
    const abs = (p: string) => (p.startsWith("/") ? p : `${stage!.config.WorkingDir.replace(/\/$/, "")}/${p}`.replace(/\/\.$/, "").replace(/\/\.\//g, "/"));

    const consumed = new Set<string>();
    for (const raw of instrs) {
        if (raw.op === "ARG") {
            // ARG NAME or ARG NAME=default: a variable that only exists while building
            const m = /^(\w+)(?:=(.*))?$/.exec(raw.args.trim());
            if (m) {
                const given = opts.buildArgs?.[m[1]];
                if (given !== undefined) consumed.add(m[1]);
                args[m[1]] = given ?? (m[2] ?? "").replace(/^["']|["']$/g, "");
            }
            continue;
        }
        // $VAR and ${VAR} are replaced with ARG (and ENV) values, except in CMD, ENTRYPOINT and HEALTHCHECK, which run later
        const instr = ["CMD", "ENTRYPOINT", "HEALTHCHECK"].includes(raw.op) ? raw : { ...raw, args: sub(raw.args, stage?.config.Env) };
        n++;
        if (instr.op === "FROM") {
            const [ref, as, name] = instr.args.split(/\s+/);
            const prev = stages.find((s) => s.name === ref);
            let base: { layers: Layer[]; config: ImageConfig; bins: string[]; fs: Record<string, string>; key: string };
            if (prev) base = { layers: [...prev.layers], config: JSON.parse(JSON.stringify(prev.config)), bins: prev.bins, fs: { ...prev.fs }, key: prev.key };
            else {
                let img = h.imageByRef(ref);
                if (!img) {
                    const p = h.pull(ref);
                    if (!p.image) return err(`FROM docker.io/library/${ref}`, [], `${ref}: failed to resolve source metadata for docker.io/library/${ref}: ${p.error}`);
                    img = p.image;
                }
                base = { layers: [...img.layers], config: JSON.parse(JSON.stringify(img.config)), bins: img.bins, fs: h.imageFiles(img), key: hashText(platform === HOST_PLATFORM ? img.id : `${img.id}|${platform}`) };
            }
            stage = { name: as?.toUpperCase() === "AS" ? name : undefined, index: stages.length, ...base, baseRef: ref };
            stages.push(stage);
            body.push(pad(` => [${stepPrefix()}] FROM ${fullRef(ref)}`) + "0.0s");
            stepLines.push(body[body.length - 1]);
            continue;
        }
        const st = stage!;
        switch (instr.op) {
            case "WORKDIR": {
                st.config.WorkingDir = abs(instr.args);
                const e = layer(instr, `WORKDIR ${instr.args}`, "", () => ({ size: 0, secs: 0.1 }));
                if (e) return e;
                break;
            }
            case "ENV": {
                const m = /^(\w+)[= ](.*)$/.exec(instr.args);
                if (m) st.config.Env = [...st.config.Env.filter((x) => !x.startsWith(m[1] + "=")), `${m[1]}=${m[2].replace(/^["']|["']$/g, "")}`];
                meta(instr);
                n--;
                break;
            }
            case "EXPOSE":
                st.config.ExposedPorts = [...new Set([...st.config.ExposedPorts, ...instr.args.split(/\s+/).map((p) => Number(p.split("/")[0])).filter(Boolean)])];
                meta(instr);
                n--;
                break;
            case "CMD":
                st.config.Cmd = cmdForm(instr.args);
                meta(instr);
                n--;
                break;
            case "ENTRYPOINT":
                st.config.Entrypoint = cmdForm(instr.args);
                st.config.Cmd = undefined; // a new ENTRYPOINT resets the base image's CMD
                meta(instr);
                n--;
                break;
            case "USER":
                st.config.User = instr.args;
                meta(instr);
                n--;
                break;
            case "HEALTHCHECK": {
                const m = /CMD\s+(.*)$/.exec(instr.args);
                if (m) st.config.Healthcheck = { Test: ["CMD-SHELL", m[1]], Interval: Number(/--interval=(\d+)/.exec(instr.args)?.[1] ?? 30) };
                meta(instr);
                n--;
                break;
            }
            case "LABEL":
            case "VOLUME":
            case "SHELL":
            case "STOPSIGNAL":
            case "ONBUILD":
            case "MAINTAINER":
                meta(instr);
                n--;
                break;
            case "COPY":
            case "ADD": {
                const words = instr.args.split(/\s+/);
                const from = words.find((w) => w.startsWith("--from="))?.slice(7);
                const parts = words.filter((w) => !w.startsWith("--"));
                if (parts.length < 2) return err(`${instr.op} ${instr.args}`, [], `dockerfile parse error on line ${instr.line}: ${instr.op} requires at least two arguments`);
                const dest = parts[parts.length - 1];
                const srcs = parts.slice(0, -1);
                const srcStage = from ? stages.find((s) => s.name === from || String(s.index) === from) : undefined;
                if (from && !srcStage) return err(`${instr.op} ${instr.args}`, [], `failed to parse stage name "${from}": invalid reference format`);
                const source: Record<string, string> = srcStage ? srcStage.fs : ctx;
                const files: Record<string, string> = {};
                let size = 0;
                const destDir = dest.endsWith("/") || dest === "." || srcs.length > 1 || srcs.includes(".");
                for (const s of srcs) {
                    const sp = s.replace(/^\.\//, "").replace(/\/$/, "");
                    const matches = Object.keys(source).filter((k) => s === "." || k === sp || k.startsWith(sp + "/") || (srcStage && (k === s || k.startsWith(s.replace(/\/$/, "") + "/"))));
                    const bulkHits = srcStage ? [] : Object.keys(bulk).filter((k) => s === "." || k === sp || k.startsWith(sp + "/"));
                    if (!matches.length && !bulkHits.length) {
                        return err(`${instr.op} ${instr.args}`, [], `failed to compute cache key: failed to calculate checksum of ref ${h.hex(8)}::${h.hex(12)}: "/${sp}": not found`);
                    }
                    for (const k of matches) {
                        const base = srcStage ? s.replace(/\/$/, "") : sp;
                        const relPath = s === "." ? k : k === base ? k.split("/").pop()! : k.slice(base.length + 1);
                        const target = destDir || matches.length > 1 || k !== base ? `${abs(dest).replace(/\/$/, "")}/${relPath}` : abs(dest);
                        files[target] = source[k];
                        size += source[k].length;
                    }
                    for (const k of bulkHits) size += bulk[k];
                }
                if (bulkHits(srcs, bulk) && !srcStage) {
                    // e.g. node_modules copied from the laptop: counts towards size, and may hold the wrong binaries
                    files[`${abs(dest).replace(/\/$/, "")}/node_modules/.from-host`] = "copied from the build context";
                }
                const e = layer(instr, `${instr.op} ${instr.args}`, hashText(JSON.stringify(Object.entries(files).sort())) + String(size), () => ({ size: size + 4 * KB, files, secs: Math.max(0.1, size / (80 * MB)) }));
                if (e) return e;
                break;
            }
            case "RUN": {
                // RUN --mount=type=cache,target=/root/.npm npm install
                let script = instr.args;
                const caches: string[] = [];
                // What the step's processes see: ARG values, ENV, and secrets lent by --mount=type=secret
                const env: Record<string, string> = Object.fromEntries(st.config.Env.map((e) => [e.split("=")[0], e.slice(e.indexOf("=") + 1)]));
                Object.assign(env, args);
                const files: Record<string, string> = {};
                for (let m = /^--(mount|network)=(\S+)\s+/.exec(script); m; m = /^--(mount|network)=(\S+)\s+/.exec(script)) {
                    const o = Object.fromEntries(m[2].split(",").map((kv) => [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)]));
                    if (m[1] === "mount" && o.type === "cache" && o.target) caches.push(o.target);
                    if (m[1] === "mount" && o.type === "secret" && o.id && opts.secrets?.[o.id] !== undefined) {
                        if (o.env) env[o.env] = opts.secrets[o.id];
                        files[o.target ?? `/run/secrets/${o.id}`] = opts.secrets[o.id];
                    }
                    if (m[1] === "mount" && o.type === "secret" && o.required === "true" && opts.secrets?.[o.id] === undefined) return err(`RUN ${instr.args}`, [], `secret ${o.id}: not found`);
                    script = script.slice(m[0].length);
                }
                const cache = caches.length ? (h.cacheMounts[caches[0]] ??= []) : undefined;
                const run = () => {
                    const r = runStep(st, script, cache, env, files);
                    if ("fromCache" in r) npmFromCache += r.fromCache ?? 0;
                    return r;
                };
                // ARG values are environment variables for RUN: a new value means a new cache key from here on
                // BuildKit records the ARG values a RUN step saw in the image history: "RUN |1 NPM_TOKEN=… /bin/sh -c npm install"
                const argList = Object.entries(args).map(([k, v]) => `${k}=${v}`);
                const createdBy = argList.length ? `RUN |${argList.length} ${argList.join(" ")} /bin/sh -c ${instr.args} # buildkit` : undefined;
                const e = layer(instr, `RUN ${instr.args}`, Object.keys(args).length ? JSON.stringify(args) : "", run, createdBy);
                if (e) return e;
                break;
            }
        }
    }

    const unused = Object.keys(opts.buildArgs ?? {}).filter((k) => !consumed.has(k));
    if (unused.length) body.push(` 1 warning found: build-arg ${unused.join(", ")} was given but the Dockerfile has no ARG with that name`);

    const final = stages[stages.length - 1];
    const id = hashText(final.key + JSON.stringify(final.config)) + h.hex(56);
    const existing = h.images.find((i) => i.built && (i.platforms ?? [HOST_PLATFORM]).join() === platform && i.layers.length === final.layers.length && i.layers.every((l, k) => l.id === final.layers[k].id) && JSON.stringify(i.config) === JSON.stringify(final.config));
    const tag = opts.tag ? (opts.tag.includes(":") ? opts.tag : `${opts.tag}:latest`) : undefined;
    let image: Image;
    if (existing) image = existing;
    else {
        image = { id, tags: [], layers: final.layers, config: final.config, bins: final.bins, created: h.now, built: true, platforms: [platform] };
        h.images.push(image);
    }
    if (tag) {
        // The tag moves to the new image; the old one may be left as <none>:<none> (dangling)
        for (const i of h.images) if (i !== image) i.tags = i.tags.filter((t) => t !== tag);
        if (!image.tags.includes(tag)) image.tags.push(tag);
    }
    h.memo.lastBuild = { tag, cached, ran, contextBytes, size: h.imageSize(image), stages: stages.length, cachedLabels, ranLabels, buildArgs: { ...args }, platform, npmFromCache };
    h.touch();
    return {
        ok: true,
        contextBytes,
        cachedSteps: cached,
        ranSteps: ran,
        image,
        steps: stepLines,
        seconds,
        lines: [
            pad(`[+] Building ${seconds.toFixed(1)}s (${n + 4}/${n + 4}) FINISHED`) + "docker:desktop-linux",
            ...head,
            ...body,
            pad(` => exporting to image`) + "0.1s",
            pad(` => => exporting layers`) + "0.1s",
            pad(` => => writing image sha256:${image.id}`) + "0.0s",
            ...(tag ? [pad(` => => naming to docker.io/library/${tag}`) + "0.0s"] : []),
        ],
    };
}

const bulkHits = (srcs: string[], bulk: Record<string, number>) => srcs.some((s) => s === "." || Object.keys(bulk).some((k) => k.startsWith(s.replace(/^\.\//, "").replace(/\/$/, ""))));

/** What a RUN step does to the image. */
function runStep(st: Stage, script: string, cache?: string[], env: Record<string, string> = {}, secretFiles: Record<string, string> = {}): { size: number; files?: Record<string, string>; secs: number; fromCache?: number } | { error: string[]; msg: string } {
    let fromCache = 0;
    const files: Record<string, string> = {};
    let size = 0;
    let secs = 0.3;
    const wd = st.config.WorkingDir.replace(/\/$/, "");
    const failed = (out: string[], code: number) => ({ error: out, msg: `process "/bin/sh -c ${script}" did not complete successfully: exit code: ${code}` });
    for (const part of script.split(/&&|;/).map((s) => s.trim()).filter(Boolean)) {
        const [bin, ...args] = part.split(/\s+/);
        if (!st.bins.includes(bin) && !["cd", "true", "set", "export"].includes(bin)) return failed([`/bin/sh: 1: ${bin}: not found`], 127);
        if (bin === "npm" && ["install", "ci", "i"].includes(args[0])) {
            const pkgText = st.fs[`${wd}/package.json`];
            if (pkgText === undefined) {
                return failed(["npm error code ENOENT", "npm error syscall open", `npm error path ${wd}/package.json`, `npm error errno -2`, `npm error enoent Could not read package.json: Error: ENOENT: no such file or directory, open '${wd}/package.json'`], 254);
            }
            let pkg: any;
            try {
                pkg = JSON.parse(pkgText);
            } catch {
                return failed(["npm error code EJSONPARSE", `npm error JSON.parse Invalid package.json: ${wd}/package.json`], 1);
            }
            const deps = Object.keys({ ...(pkg.dependencies ?? {}), ...(args[0] === "ci" || args.includes("--omit=dev") ? {} : pkg.devDependencies ?? {}) });
            // Private @captain/* packages come from GitHub Packages and need a token (.npmrc reads ${NPM_TOKEN})
            const priv = deps.find((d) => d.startsWith("@captain/"));
            const npmrc = st.fs[`${wd}/.npmrc`] ?? st.fs["/root/.npmrc"] ?? secretFiles["/root/.npmrc"] ?? "";
            const token = /_authToken=\$\{NPM_TOKEN\}/.test(npmrc) ? env.NPM_TOKEN : /_authToken=(\S+)/.exec(npmrc)?.[1];
            if (priv && !token) return failed(["npm error code E401", `npm error 401 Unauthorized - GET https://npm.pkg.github.com/${priv.replace("/", "%2f")} - authentication token not provided`, "npm error A complete log of this run can be found in: /root/.npm/_logs/2025-01-08T09_00_00_000Z-debug-0.log"], 1);
            for (const d of deps) files[`${wd}/node_modules/${d}/package.json`] = JSON.stringify({ name: d });
            size += 1.5 * MB + deps.length * 2.4 * MB;
            // Each package is downloaded, unless a cache mount already has it from an earlier build
            for (const d of deps) {
                if (cache?.includes(d)) {
                    fromCache++;
                    secs += 0.2;
                } else {
                    secs += 3.1;
                    cache?.push(d);
                }
            }
            secs += 1.5;
        } else if (bin === "npm" && args[0] === "run") {
            const pkg = (() => {
                try {
                    return JSON.parse(st.fs[`${wd}/package.json`] ?? "{}");
                } catch {
                    return {};
                }
            })();
            const script2 = pkg.scripts?.[args[1]];
            if (!script2) return failed([`npm error Missing script: "${args[1]}"`], 1);
            if (args[1] === "build") {
                const src = Object.entries(st.fs).filter(([k]) => k.startsWith(`${wd}/src/`));
                if (!src.length) return failed(["> build", "Error: no src/ folder to build"], 1);
                for (const [k, v] of src) files[k.replace(`${wd}/src/`, `${wd}/dist/`)] = v.replace("{{BUILT}}", "built for production");
                size += 0.3 * MB;
                secs += 3.2;
            }
        } else if (bin === "pip" || bin === "pip3") {
            const pkgs = args[0] === "install" ? (args.includes("-r") ? (st.fs[`${wd}/${args[args.indexOf("-r") + 1]}`] ?? null) : args.filter((a) => !a.startsWith("-")).slice(1).join("\n")) : "";
            if (pkgs === null) return failed([`ERROR: Could not open requirements file: [Errno 2] No such file or directory: '${args[args.indexOf("-r") + 1]}'`], 1);
            for (const p of pkgs.split("\n").map((x) => x.split(/[=<>]/)[0].trim().toLowerCase()).filter(Boolean)) files[`/usr/local/lib/python3.12/site-packages/${p}/__init__.py`] = "";
            size += 8 * MB * Math.max(1, pkgs.split("\n").filter(Boolean).length);
            secs += 3;
        } else if (bin === "apk" || bin === "apt-get") {
            const names = args.filter((a) => !a.startsWith("-") && !["add", "install", "update", "upgrade"].includes(a));
            size += names.length * 4.5 * MB + (args.includes("update") ? 18 * MB : 0);
            for (const nme of names) st.bins = [...st.bins, nme];
            secs += 1.5 + names.length;
        } else if (bin === "adduser" || bin === "useradd" || bin === "addgroup") {
            const user = args.filter((a) => !a.startsWith("-")).pop();
            if (user) files["/etc/passwd"] = `${st.fs["/etc/passwd"] ?? "root:x:0:0:root:/root:/bin/sh\n"}${user}:x:1000:1000::/home/${user}:/bin/sh\n`;
            size += 4 * KB;
        } else {
            size += 2 * KB;
        }
    }
    return { size, files, secs, fromCache };
}
