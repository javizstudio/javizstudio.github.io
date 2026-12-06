/* eslint-disable @typescript-eslint/no-explicit-any */
// The docker command line.

import { build } from "./build";
import { DockerHost, TICK_SECONDS, containerBytes, logPath, portLabel, processesOf, volumeBytes, type Container, type Image, type Mount } from "./engine";
import { DOCKER_SOCKET, containerExec, hasShell, setDockerCli } from "./inside";
import { fmtSize, splitRef as splitRefPublic } from "./images";
import { compose } from "./compose";
import { ECR_HOST, HOST_PLATFORM, PUBLIC_REGISTRIES, archOf, platformsOf, registryHost } from "./engine";
import { findBase } from "./images";
import { pushRefused } from "./aws";

export type Line = { kind: "cmd" | "out" | "err" | "info"; text: string };
export type Out = { lines: Line[]; ok: boolean; verb: string; extra: Record<string, any> };

const out = (text: string): Line => ({ kind: "out", text });
const err = (text: string): Line => ({ kind: "err", text });
const info = (text: string): Line => ({ kind: "info", text });

export function table(rows: string[][]): Line[] {
    const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] ?? "").length)));
    return rows.map((r) => out(r.map((cell, i) => (i === r.length - 1 ? cell : (cell ?? "").padEnd(w[i] + 3))).join("").trimEnd()));
}

export function ago(sec: number): string {
    const s = Math.max(0, Math.floor(sec));
    if (s < 60) return `${Math.max(1, s)} second${s === 1 ? "" : "s"}`;
    if (s < 120) return "About a minute";
    if (s < 3600) return `${Math.floor(s / 60)} minutes`;
    if (s < 7200) return "About an hour";
    if (s < 86400 * 2) return `${Math.floor(s / 3600)} hours`;
    if (s < 86400 * 14) return `${Math.floor(s / 86400)} days`;
    if (s < 86400 * 60) return `${Math.floor(s / (86400 * 7))} weeks`;
    return `${Math.floor(s / (86400 * 30))} months`;
}

export function statusOf(h: DockerHost, c: Container): string {
    if (c.state === "running") return `Up ${ago(h.now - (c.startedAt ?? h.now))}${c.health ? ` (${c.health.status === "starting" ? "health: starting" : c.health.status})` : ""}`;
    if (c.state === "restarting") return `Restarting (${c.exitCode}) ${ago(h.now - (c.finishedAt ?? h.now))} ago`;
    if (c.state === "exited") return `Exited (${c.exitCode}) ${ago(h.now - (c.finishedAt ?? h.now))} ago`;
    if (c.state === "paused") return `Up ${ago(h.now - (c.startedAt ?? h.now))} (Paused)`;
    return "Created";
}

const portsOf = (c: Container) => (c.state === "running" ? c.ports.map(portLabel).join(", ") : "");
const short = (id: string) => id.slice(0, 12);
const imageName = (h: DockerHost, c: Container) => {
    const img = h.images.find((i) => i.id === c.imageId);
    return img?.tags.includes(c.imageRef.includes(":") ? c.imageRef : `${c.imageRef}:latest`) ? c.imageRef : img?.tags[0]?.replace(/:latest$/, "") ?? short(c.imageId);
};

// ---------- argument parsing ----------
type Args = { pos: string[]; flags: Record<string, string[]> };

/** Parse flags until the first positional when `stopAtPositional` (docker run IMAGE [CMD…]). */
function parse(tokens: string[], valueFlags: string[], stopAtPositional = false, aliases: Record<string, string> = {}): Args & { rest: string[] } {
    const pos: string[] = [];
    const flags: Record<string, string[]> = {};
    const add = (k: string, v: string) => (flags[k] = [...(flags[k] ?? []), v]);
    for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        if (t === "--") return { pos, flags, rest: tokens.slice(i + 1) };
        if (t.startsWith("--") && t.length > 2) {
            const eq = t.indexOf("=");
            const key = aliases[eq < 0 ? t.slice(2) : t.slice(2, eq)] ?? (eq < 0 ? t.slice(2) : t.slice(2, eq));
            if (eq >= 0) add(key, t.slice(eq + 1));
            else if (valueFlags.includes(key) && i + 1 < tokens.length) add(key, tokens[++i]);
            else add(key, "true");
        } else if (t.startsWith("-") && t.length > 1 && !/^-\d/.test(t)) {
            const letters = t.slice(1);
            // -dit, -dp 8080:80: only the last letter may take a value
            for (let k = 0; k < letters.length; k++) {
                const key = aliases[letters[k]] ?? letters[k];
                const isLast = k === letters.length - 1;
                if (valueFlags.includes(key) && isLast && i + 1 < tokens.length) add(key, tokens[++i]);
                else if (valueFlags.includes(key) && !isLast) {
                    add(key, letters.slice(k + 1));
                    break;
                } else add(key, "true");
            }
        } else {
            pos.push(t);
            if (stopAtPositional) return { pos, flags, rest: tokens.slice(i + 1) };
        }
    }
    return { pos, flags, rest: [] };
}
const last = (a: Args, k: string) => a.flags[k]?.[a.flags[k].length - 1];
const has = (a: Args, k: string) => k in a.flags;

const RUN_VALUES = ["publish", "env", "env-file", "volume", "name", "restart", "memory", "user", "workdir", "network", "entrypoint", "label", "hostname", "cpus", "health-cmd", "health-interval", "health-retries", "health-start-period", "platform", "cap-drop", "cap-add", "security-opt", "tmpfs", "stop-timeout", "log-opt", "log-driver"];
const RUN_ALIASES: Record<string, string> = { p: "publish", e: "env", v: "volume", m: "memory", u: "user", w: "workdir", d: "detach", i: "interactive", t: "tty", l: "label", net: "network", h: "hostname" };

function parseMemory(v: string): number | undefined {
    const m = /^(\d+(?:\.\d+)?)([bkmg])?$/i.exec(v.trim());
    if (!m) return undefined;
    const n = Number(m[1]);
    const u = (m[2] ?? "b").toLowerCase();
    return u === "g" ? n * 1024 : u === "m" ? n : u === "k" ? n / 1024 : n / (1024 * 1024);
}

// ---------- the docker command ----------
// (registered so a container with the Docker socket can run docker commands against this same host)
setDockerCli((h, tokens) => docker(h, tokens));

export function docker(h: DockerHost, tokens: string[], stdin?: string): Out {
    let [sub = "", ...rest] = tokens;
    // "docker container ls", "docker image rm" … map to the classic short forms
    const group = sub;
    if (["container", "image", "volume", "network", "system", "buildx", "builder"].includes(sub)) {
        const [verb = "", ...more] = rest;
        rest = more;
        const map: Record<string, Record<string, string>> = {
            container: { ls: "ps", list: "ps", rm: "rm", prune: "container-prune", inspect: "inspect", logs: "logs", start: "start", stop: "stop", restart: "restart", run: "run", exec: "exec", kill: "kill", stats: "stats", port: "port", rename: "rename", cp: "cp", create: "create", top: "top", diff: "diff" },
            image: { ls: "images", list: "images", rm: "rmi", pull: "pull", prune: "image-prune", history: "history", inspect: "inspect", tag: "tag", build: "build", push: "push" },
            volume: { ls: "volume-ls", list: "volume-ls", create: "volume-create", rm: "volume-rm", remove: "volume-rm", inspect: "volume-inspect", prune: "volume-prune" },
            network: { ls: "network-ls", list: "network-ls", create: "network-create", rm: "network-rm", inspect: "network-inspect", connect: "network-connect", disconnect: "network-disconnect" },
            system: { df: "system-df", prune: "system-prune", info: "info", events: "events" },
            buildx: { build: "build", imagetools: "imagetools" },
            builder: { prune: "builder-prune", build: "build" },
        };
        sub = map[group][verb] ?? `${group}-${verb}`;
    }
    const res: Out = { lines: [], ok: true, verb: sub, extra: {} };
    const fail = (text: string, extra: Record<string, any> = {}): Out => ({ lines: text.split("\n").map(err), ok: false, verb: sub, extra });
    const lines = res.lines;
    const findC = (ref?: string) => (ref ? h.container(ref) : undefined);
    const noSuch = (ref: string) => fail(`Error response from daemon: No such container: ${ref}`);

    switch (sub) {
        case "":
        case "help":
        case "--help":
            return { ...res, lines: [out("Usage:  docker [OPTIONS] COMMAND"), info("Try: docker run hello-world, docker ps -a, docker images, docker build -t app . , or type help")] };

        case "version":
            return { ...res, lines: ["Client:", " Version:           27.3.1", " API version:       1.47", "", h.emulation ? "Server: Docker Desktop 4.35.1" : "Server: Docker Engine - Community", " Engine:", "  Version:          27.3.1", "  API version:      1.47 (minimum version 1.24)", `  OS/Arch:          ${h.platform}`, " containerd:", "  Version:          1.7.21"].map(out) };

        case "info":
            return { ...res, lines: [`Containers: ${h.containers.length}`, ` Running: ${h.containers.filter((c) => c.state === "running").length}`, ` Paused: 0`, ` Stopped: ${h.containers.filter((c) => c.state !== "running").length}`, `Images: ${h.images.length}`, "Server Version: 27.3.1", "Storage Driver: overlayfs", "Operating System: Docker Desktop", "CPUs: 8", "Total Memory: 7.66GiB"].map(out) };

        case "pull": {
            const ref = rest.find((x) => !x.startsWith("-"));
            if (!ref) return fail('"docker pull" requires exactly 1 argument.');
            const p = h.pull(ref);
            if (!p.image) return fail(`Error response from daemon: ${p.error}`);
            return { ...res, lines: p.lines.map(out), extra: { image: ref } };
        }

        case "images": {
            const a = parse(rest, ["filter", "format"], false, { f: "filter", q: "quiet", a: "all" });
            let imgs = [...h.images].sort((x, y) => y.created - x.created);
            const repo = a.pos[0];
            if (repo) imgs = imgs.filter((i) => i.tags.some((t) => t.split(":")[0] === repo || t === repo));
            if (last(a, "filter") === "dangling=true") imgs = imgs.filter((i) => i.tags.length === 0);
            if (has(a, "quiet")) return { ...res, lines: imgs.map((i) => out(short(i.id))) };
            const rows = imgs.flatMap((i) => (i.tags.length ? i.tags : ["<none>:<none>"]).map((t) => [t.slice(0, t.lastIndexOf(":")), t.slice(t.lastIndexOf(":") + 1), short(i.id), `${ago(h.now - i.created)} ago`, fmtSize(h.imageSize(i))]));
            return { ...res, lines: table([["REPOSITORY", "TAG", "IMAGE ID", "CREATED", "SIZE"], ...rows]) };
        }

        case "history": {
            const ref = rest.find((x) => !x.startsWith("-"));
            const img = ref ? h.imageByRef(ref) : undefined;
            if (!img) return fail(`Error response from daemon: No such image: ${ref ?? ""}`);
            const full = rest.includes("--no-trunc");
            const rows = [...img.layers].reverse().map((l, i) => [i === 0 ? short(img.id) : "<missing>", `${ago(h.now - img.created + i)} ago`, !full && l.createdBy.length > 45 ? l.createdBy.slice(0, 44) + "…" : l.createdBy, fmtSize(l.size).replace("0B", "0B")]);
            return { ...res, lines: table([["IMAGE", "CREATED", "CREATED BY", "SIZE"], ...rows]), extra: { image: ref } };
        }

        case "tag": {
            const [src, target] = rest;
            const img = src ? h.imageByRef(src) : undefined;
            if (!img || !target) return fail(img ? '"docker tag" requires exactly 2 arguments.' : `Error response from daemon: No such image: ${src}`);
            const t = target.includes(":") && target.lastIndexOf(":") > target.lastIndexOf("/") ? target : `${target}:latest`;
            for (const i of h.images) i.tags = i.tags.filter((x) => x !== t);
            img.tags.push(t);
            h.touch();
            return res;
        }

        case "rmi": {
            const a = parse(rest, [], false, { f: "force" });
            for (const ref of a.pos) {
                const img = h.imageByRef(ref);
                if (!img) {
                    lines.push(err(`Error response from daemon: No such image: ${ref}`));
                    res.ok = false;
                    continue;
                }
                const users = h.containers.filter((c) => c.imageId === img.id);
                const full = ref.includes(":") ? ref : `${ref}:latest`;
                if (img.tags.length > 1 && img.tags.includes(full)) {
                    img.tags = img.tags.filter((t) => t !== full);
                    lines.push(out(`Untagged: ${full}`));
                    continue;
                }
                if (users.length && !has(a, "force")) {
                    lines.push(err(`Error response from daemon: conflict: unable to remove repository reference "${ref}" (must force) - container ${short(users[0].id)} is using its referenced image ${short(img.id)}`));
                    res.ok = false;
                    continue;
                }
                if (users.some((c) => c.state === "running")) {
                    lines.push(err(`Error response from daemon: conflict: unable to delete ${short(img.id)} (cannot be forced) - image is being used by running container ${short(users[0].id)}`));
                    res.ok = false;
                    continue;
                }
                for (const t of img.tags) lines.push(out(`Untagged: ${t}`));
                h.images = h.images.filter((i) => i !== img);
                lines.push(out(`Deleted: sha256:${img.id}`));
                h.touch();
            }
            return res;
        }

        case "image-prune":
        case "system-prune":
        case "container-prune":
        case "volume-prune":
        case "builder-prune": {
            const a = parse(rest, ["filter"], false, { f: "force", a: "all" });
            if (!has(a, "force")) {
                return { ...res, ok: false, lines: [out(`WARNING! This will remove ${sub === "image-prune" ? (has(a, "all") ? "all images without at least one container associated to them" : "all dangling images") : sub === "volume-prune" ? (has(a, "all") ? "all unused volumes" : "all anonymous local volumes not used by at least one container") : sub === "container-prune" ? "all stopped containers" : "unused data"}.`), out("Are you sure you want to continue? [y/N]"), info("This terminal can't answer prompts. Add -f to skip the question.")] };
            }
            let reclaimed = 0;
            if (sub === "container-prune" || sub === "system-prune") {
                const gone = h.containers.filter((c) => c.state !== "running" && c.state !== "restarting");
                if (gone.length) lines.push(out("Deleted Containers:"), ...gone.map((c) => out(c.id)));
                h.containers = h.containers.filter((c) => !gone.includes(c));
            }
            if (sub === "image-prune" || sub === "system-prune") {
                const used = new Set(h.containers.map((c) => c.imageId));
                const gone = h.images.filter((i) => !used.has(i.id) && (i.tags.length === 0 || has(a, "all")));
                if (gone.length) lines.push(out("Deleted Images:"), ...gone.flatMap((i) => [...i.tags.map((t) => out(`untagged: ${t}`)), out(`deleted: sha256:${i.id}`)]));
                h.images = h.images.filter((i) => !gone.includes(i));
                // Only layers no remaining image uses are actually freed
                const kept = new Set(h.images.flatMap((i) => i.layers.map((l) => l.id)));
                const freed = new Map(gone.flatMap((i) => i.layers.filter((l) => !kept.has(l.id)).map((l) => [l.id, l.size] as const)));
                reclaimed += [...freed.values()].reduce((n, x) => n + x, 0);
            }
            if (sub === "volume-prune") {
                const used = new Set(h.containers.flatMap((c) => c.mounts.filter((m) => m.type === "volume").map((m) => m.source)));
                const gone = h.volumes.filter((v) => !used.has(v.name) && (has(a, "all") || v.labels["sim.anonymous"]));
                if (gone.length) lines.push(out("Deleted Volumes:"), ...gone.map((v) => out(v.name)));
                h.volumes = h.volumes.filter((v) => !gone.includes(v));
            }
            if (sub === "builder-prune" || sub === "system-prune") {
                const n = Object.keys(h.buildCache).length;
                reclaimed += Object.values(h.buildCache).reduce((s, l) => s + l.size, 0);
                h.buildCache = {};
                h.cacheMounts = {};
                if (n) lines.push(out(`Deleted build cache objects: ${n}`));
            }
            lines.push(out(""), out(`Total reclaimed space: ${fmtSize(reclaimed)}`));
            h.touch();
            return res;
        }

        case "build": {
            const a = parse(rest, ["tag", "file", "build-arg", "target", "platform", "progress", "secret"], false, { t: "tag", f: "file" });
            const ctxDir = a.pos[0];
            if (!ctxDir) return fail('ERROR: "docker buildx build" requires exactly 1 argument.\nSee \'docker buildx build --help\'.\n\nUsage:  docker buildx build [OPTIONS] PATH | URL | -\n(use "." for the current folder)');
            const buildArgs: Record<string, string> = {};
            for (const kv of a.flags["build-arg"] ?? []) {
                const eq = kv.indexOf("=");
                if (eq > 0) buildArgs[kv.slice(0, eq)] = kv.slice(eq + 1);
            }
            // --secret id=npm_token,src=npm_token.txt: a file BuildKit lends to RUN --mount=type=secret steps
            const secrets: Record<string, string> = {};
            for (const spec of a.flags.secret ?? []) {
                const o = Object.fromEntries(spec.split(",").map((kv) => [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)]));
                if (!o.id) return fail(`ERROR: invalid secret ${spec}: id is required (--secret id=NAME,src=FILE)`);
                const src = (o.src ?? o.source ?? o.id).replace(/^\.\//, "");
                if (h.files[src] === undefined) return fail(`ERROR: failed to stat ${src}: stat ${src}: no such file or directory`);
                secrets[o.id] = h.files[src].trim();
            }
            const platforms = (last(a, "platform") ?? "").split(",").map((p) => p.trim()).filter(Boolean);
            const bad = platforms.find((p) => !["linux/amd64", "linux/arm64"].includes(p));
            if (bad) return fail(`ERROR: failed to solve: ${bad}: this practice builder supports linux/amd64 and linux/arm64`);
            const tag = last(a, "tag");
            const push = has(a, "push") || last(a, "output")?.includes("push=true");
            const base = { tag, file: last(a, "file"), contextDir: ctxDir, noCache: has(a, "no-cache"), buildArgs, secrets };
            if (platforms.length <= 1 && !push) {
                const r = build(h, { ...base, platform: platforms[0] });
                return { ...res, ok: r.ok, lines: r.lines.map((l) => (l.startsWith("ERROR") ? err(l) : out(l))), extra: { build: { ok: r.ok, cached: r.cachedSteps, ran: r.ranSteps, context: r.contextBytes, tag, size: r.image ? h.imageSize(r.image) : 0, platforms: platforms.length ? platforms : [HOST_PLATFORM] } } };
            }
            // Multi-platform (or --push): one build per platform, then one image index that lists them all
            const plats = platforms.length ? platforms : [HOST_PLATFORM];
            const main = plats.includes(HOST_PLATFORM) ? HOST_PLATFORM : plats[0];
            const results = [];
            for (const p of [main, ...plats.filter((x) => x !== main)]) {
                const r = build(h, { ...base, tag: p === main ? tag : undefined, platform: p, showPlatform: plats.length > 1 });
                if (!r.ok) return { ...res, ok: false, lines: r.lines.map((l) => (l.startsWith("ERROR") ? err(l) : out(l))) };
                // The other platforms' images only live inside the index
                if (p !== main) h.images = h.images.filter((i) => i !== r.image || i.tags.length > 0);
                results.push(r);
            }
            const image = results[0].image!;
            image.platforms = plats;
            const total = results.reduce((s, r) => s + (r.seconds ?? 0), 0);
            const steps = results.flatMap((r) => r.steps ?? []).sort((x, y) => (x.replace(/^ => (CACHED )?\[/, "").replace(/^linux\/\w+ /, "") < y.replace(/^ => (CACHED )?\[/, "").replace(/^linux\/\w+ /, "") ? -1 : 1));
            const headLines = results[0].lines.filter((l) => l.startsWith(" => [internal]") || l.startsWith(" => => transferring"));
            const outLines = [`[+] Building ${total.toFixed(1)}s FINISHED`.padEnd(64) + "docker:desktop-linux", ...headLines, ...steps, " => exporting to image", " => => exporting layers", ...plats.map((p) => ` => => exporting manifest sha256:${h.hex(64)} for ${p}`), ` => => exporting manifest list sha256:${image.id}`];
            if (plats.some((p) => p !== HOST_PLATFORM)) outLines.push(" (the linux/amd64 steps ran under QEMU emulation on this arm64 Mac, which is why they took longer)");
            let pushed: string | undefined;
            if (push) {
                if (!tag) return fail("ERROR: failed to solve: tag is needed when pushing to registry");
                const full = tag.includes(":") && tag.lastIndexOf(":") > tag.lastIndexOf("/") ? tag : `${tag}:latest`;
                const host = registryHost(full);
                const repo = full.slice(0, full.lastIndexOf(":"));
                if (host === "docker.io") return { ...res, ok: false, lines: [...outLines.map(out), err(`ERROR: failed to solve: failed to push ${full}: push access denied, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed`)] };
                if (!h.logins.includes(host)) return { ...res, ok: false, lines: [...outLines.map(out), err(`ERROR: failed to solve: failed to push ${full}: failed to authorize: failed to fetch oauth token: unexpected status from GET request to https://${host}/v2/: 401 Unauthorized`)] };
                const name = repo.slice(host.length + 1);
                if (!h.ecrRepos.includes(name)) return { ...res, ok: false, lines: [...outLines.map(out), err(`ERROR: failed to solve: failed to push ${full}: name unknown: The repository with name '${name}' does not exist in the registry with id '111122223333'`)] };
                const refused = pushRefused(h, full, image);
                if (refused) return { ...res, ok: false, lines: [...outLines.map(out), err(`ERROR: failed to solve: failed to push ${full}: ${refused}`)] };
                h.registry[full] = { ...image, tags: [full], platforms: plats, pushedAt: h.now };
                outLines.push(" => => pushing layers", ` => => pushing manifest for ${full}`);
                pushed = full;
            }
            h.memo.lastBuild = { ...h.memo.lastBuild, tag, platforms: plats, pushed };
            h.touch();
            return { ...res, lines: outLines.map(out), extra: { build: { ok: true, tag, size: h.imageSize(image), platforms: plats, pushed } } };
        }

        case "imagetools": {
            const [verb, ref] = rest.filter((x) => !x.startsWith("-"));
            if (verb !== "inspect" || !ref) return fail("Usage:  docker buildx imagetools inspect [OPTIONS] NAME");
            const full = ref.includes(":") && ref.lastIndexOf(":") > ref.lastIndexOf("/") ? ref : `${ref}:latest`;
            const host = registryHost(full);
            let plats: string[] | undefined;
            if (host === "docker.io" || PUBLIC_REGISTRIES.includes(host)) plats = findBase(full) ? ["linux/amd64", "linux/arm64"] : undefined;
            else {
                if (!h.logins.includes(host)) return fail(`ERROR: failed to authorize: failed to fetch oauth token: unexpected status from GET request to https://${host}/v2/: 401 Unauthorized`);
                const remote = h.registry[full];
                plats = remote ? platformsOf(remote) : undefined;
            }
            if (!plats) return fail(`ERROR: ${full}: not found`);
            const name = host === "docker.io" ? `docker.io/${full.includes("/") ? "" : "library/"}${full}` : full;
            const digest = (s: string) => `sha256:${(s + h.hex(64)).slice(0, 64)}`;
            const lines2 = [`Name:      ${name}`];
            if (plats.length === 1) lines2.push("MediaType: application/vnd.oci.image.manifest.v1+json", `Digest:    ${digest("")}`, "", `(a single image, not an index: it only runs natively on ${plats[0]})`);
            else {
                lines2.push("MediaType: application/vnd.oci.image.index.v1+json", `Digest:    ${digest("")}`, "", "Manifests:");
                for (const p of plats) lines2.push(`  Name:        ${name}@${digest("")}`, "  MediaType:   application/vnd.oci.image.manifest.v1+json", `  Platform:    ${p}`, "");
            }
            return { ...res, lines: lines2.map((l) => (l.startsWith("(") ? info(l) : out(l))), extra: { imagetools: { ref: full, platforms: plats } } };
        }

        case "run":
        case "create": {
            const a = parse(rest, RUN_VALUES, true, RUN_ALIASES);
            const ref = a.pos[0];
            if (!ref) return fail(`"docker ${sub}" requires at least 1 argument.\nSee 'docker ${sub} --help'.\n\nUsage:  docker ${sub} [OPTIONS] IMAGE [COMMAND] [ARG...]`);
            const name = last(a, "name");
            if (name) {
                const taken = h.containers.find((c) => c.name === name);
                if (taken) return fail(`docker: Error response from daemon: Conflict. The container name "/${name}" is already in use by container "${taken.id}". You have to remove (or rename) that container to be able to reuse that name.\n\nRun 'docker run --help' for more information`, { conflict: name });
                if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name)) return fail(`docker: Error response from daemon: Invalid container name (${name}), only [a-zA-Z0-9][a-zA-Z0-9_.-] are allowed.`);
            }
            // Ports
            // -p 8080:80, -p 127.0.0.1:8080:80 (only this machine), -p 80 (a random host port)
            const ports: { host: number; container: number; ip?: string }[] = [];
            for (const p of a.flags.publish ?? []) {
                const parts = p.replace(/\/tcp$/, "").split(":");
                const cport = Number(parts[parts.length - 1]);
                const hport = parts.length >= 2 ? Number(parts[parts.length - 2]) : 32768 + Math.floor(h.rng() * 30000);
                const ip = parts.length === 3 ? parts[0] : undefined;
                if (!cport || !hport || (ip !== undefined && !/^\d+\.\d+\.\d+\.\d+$/.test(ip))) return fail(`docker: invalid publish opts format (should be name=value but got '${p}')`);
                ports.push({ host: hport, container: cport, ...(ip && ip !== "0.0.0.0" ? { ip } : {}) });
            }
            // Image (pull if needed)
            let img = h.imageByRef(ref);
            if (!img) {
                const p = h.pull(ref);
                if (!p.image) return fail(`Unable to find image '${ref.includes(":") ? ref : ref + ":latest"}' locally\ndocker: Error response from daemon: ${p.error}.\n\nRun 'docker run --help' for more information`);
                lines.push(out(`Unable to find image '${ref.includes(":") ? ref : ref + ":latest"}' locally`), ...p.lines.map(out));
                img = p.image;
            }
            // CPU platform: --platform must be in the image; without it, a foreign image runs under emulation
            const wanted = last(a, "platform");
            const plats = platformsOf(img);
            if (wanted && !plats.includes(wanted)) {
                h.memo.platformMismatch = { ref, wanted, have: plats };
                return fail(`docker: Error response from daemon: image with reference ${ref} was found but its platform (${plats.join(", ")}) does not match the specified platform (${wanted}).\n\nRun 'docker run --help' for more information`, { platformMismatch: { ref, wanted, have: plats } });
            }
            if (!wanted && !plats.includes(h.platform)) lines.push(err(`WARNING: The requested image's platform (${plats[0]}) does not match the detected host platform (${h.platform === HOST_PLATFORM ? "linux/arm64/v8" : h.platform}) and no specific platform was requested`));
            // Volumes and bind mounts
            const mounts: Mount[] = [];
            for (const v of a.flags.volume ?? []) {
                const segs = v.replace(/^\$\(pwd\)|^\$\{PWD\}|^\$PWD/, ".").split(":");
                if (segs.length === 1) {
                    const anon = h.hex(64);
                    h.volumes.push({ name: anon, created: h.now, files: {}, labels: { "sim.anonymous": "1" } });
                    mounts.push({ type: "volume", source: anon, target: segs[0], readOnly: false });
                    continue;
                }
                const [src, target, mode] = segs;
                if (!target?.startsWith("/")) return fail(`docker: Error response from daemon: invalid volume specification: '${v}': invalid mount config for type "volume": invalid mount path: '${target ?? ""}' mount path must be absolute.`);
                const isBind = src.startsWith(".") || src.startsWith("/") || src.startsWith("~");
                if (src === DOCKER_SOCKET || src === "/var/lib/docker") {
                    // Paths inside Docker Desktop's VM: the API socket, or Docker's own data folder
                    // The Docker daemon's API socket: whoever has it controls Docker on this machine
                    mounts.push({ type: "bind", source: src, target, readOnly: mode === "ro" });
                } else if (isBind) {
                    const rel = src.replace(/^\.\/?/, "").replace(/^\/Users\/captain\/project\/?/, "").replace(/\/$/, "");
                    if (src.startsWith("/") && !src.startsWith("/Users/captain/project")) return fail(`docker: Error response from daemon: invalid mount config: bind source path does not exist: ${src}\n(this practice laptop only shares the project folder: use ./something)`);
                    mounts.push({ type: "bind", source: rel || ".", target, readOnly: mode === "ro" });
                } else {
                    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(src)) return fail(`docker: Error response from daemon: create ${src}: "${src}" includes invalid characters for a local volume name.`);
                    if (!h.volumes.some((x) => x.name === src)) h.volumes.push({ name: src, created: h.now, files: {}, labels: {} });
                    mounts.push({ type: "volume", source: src, target, readOnly: mode === "ro" });
                }
            }
            const network = last(a, "network") ?? "bridge";
            if (!h.networks.some((n) => n.name === network)) return fail(`docker: Error response from daemon: network ${network} not found.`);
            // On the host network the container uses the laptop's ports directly: -p means nothing
            if ((network === "host" || network === "none") && ports.length) {
                lines.push(err(network === "host" ? "WARNING: Published ports are discarded when using host network mode" : "WARNING: Published ports are discarded when using the none network"));
                ports.length = 0;
            }
            const memLimit = last(a, "memory");
            const memoryMi = memLimit ? parseMemory(memLimit) : undefined;
            if (memLimit && memoryMi === undefined) return fail(`invalid argument "${memLimit}" for "-m, --memory" flag: invalid size: '${memLimit}'`);
            if (memoryMi !== undefined && memoryMi < 6) return fail("docker: Error response from daemon: Minimum memory limit allowed is 6MB.");
            const restart = (last(a, "restart") ?? "no").split(":")[0] as Container["restart"];
            if (!["no", "always", "on-failure", "unless-stopped"].includes(restart)) return fail(`docker: invalid restart policy '${restart}'`);
            const entry = last(a, "entrypoint");
            const userCmd = a.rest;
            const cmd = entry !== undefined ? [entry, ...userCmd] : [...(img.config.Entrypoint ?? []), ...(userCmd.length ? userCmd : img.config.Cmd ?? [])];
            const tty = has(a, "tty");
            // With -t a bare shell keeps running (it has a terminal to read from)
            const shellOnly = cmd.length > 0 && ["sh", "/bin/sh", "bash", "/bin/bash", "ash"].includes(cmd[cmd.length - 1]) && !cmd.includes("-c");
            const env = (a.flags.env ?? []).map((e) => (e.includes("=") ? e : `${e}=`));
            for (const f of a.flags["env-file"] ?? []) {
                const text = h.files[f.replace(/^\.\//, "")];
                if (text === undefined) return fail(`docker: open ${f}: no such file or directory.`);
                for (const l of text.split("\n").map((x) => x.trim())) if (l && !l.startsWith("#") && l.includes("=")) env.push(l);
            }
            const c: Container = {
                id: h.hex(64),
                name: name ?? h.randomName(),
                imageId: img.id,
                imageRef: ref,
                cmd: tty && shellOnly ? ["sleep", "infinity"] : cmd,
                state: "created",
                exitCode: 0,
                oomKilled: false,
                created: h.now,
                ports,
                env,
                mounts,
                restart,
                memoryMi,
                user: last(a, "user") ?? img.config.User ?? "root",
                workdir: last(a, "workdir") ?? img.config.WorkingDir ?? "/",
                fs: {},
                logs: [],
                networks: [network],
                ips: {},
                restartCount: 0,
                autoRemove: has(a, "rm"),
                labels: {},
                readOnlyRoot: has(a, "read-only") && last(a, "read-only") !== "false",
                tmpfs: (a.flags.tmpfs ?? []).map((t) => t.split(":")[0]),
                capDrop: (a.flags["cap-drop"] ?? []).flatMap((x) => x.split(",")).map((x) => x.toUpperCase()),
                capAdd: (a.flags["cap-add"] ?? []).flatMap((x) => x.split(",")).map((x) => x.toUpperCase()),
                securityOpt: a.flags["security-opt"] ?? [],
                init: has(a, "init") && last(a, "init") !== "false",
                stopTimeout: last(a, "stop-timeout") !== undefined ? Number(last(a, "stop-timeout")) : undefined,
                logDriver: last(a, "log-driver"),
                logOpts: a.flags["log-opt"] ? Object.fromEntries(a.flags["log-opt"].map((kv) => [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)])) : undefined,
            };
            const badOpt = Object.keys(c.logOpts ?? {}).find((k) => !["max-size", "max-file", "compress", "labels", "tag", "mode"].includes(k));
            if (badOpt) return fail(`docker: Error response from daemon: unknown log opt '${badOpt}' for json-file log driver.`);
            if (tty && shellOnly) c.labels["sim.shell"] = cmd.join(" ");
            // Health check: --health-cmd, or the image's HEALTHCHECK
            const hcmd = last(a, "health-cmd");
            const secs = (v?: string) => Number(/^(\d+)/.exec(v ?? "")?.[1] ?? 30);
            if (hcmd) c.healthcheck = { test: hcmd, interval: secs(last(a, "health-interval")), retries: Number(last(a, "health-retries") ?? 3) };
            else if (img.config.Healthcheck && !has(a, "no-healthcheck")) c.healthcheck = { test: img.config.Healthcheck.Test.slice(1).join(" "), interval: img.config.Healthcheck.Interval ?? 30, retries: img.config.Healthcheck.Retries ?? 3 };
            h.containers.push(c);
            h.event(c, "create");
            h.touch();
            res.extra = { container: c.name, id: c.id, image: ref, detached: has(a, "detach") };
            if (sub === "create") return { ...res, lines: [...lines, out(c.id)] };
            const problem = h.start(c);
            if (problem) {
                c.state = "created";
                return { ...res, ok: false, lines: [...lines, err(`docker: Error response from daemon: ${problem}.`), err(""), err("Run 'docker run --help' for more information")], extra: { ...res.extra, startError: problem } };
            }
            if (has(a, "detach")) return { ...res, lines: [...lines, out(c.id)] };
            if (has(a, "interactive") && tty) {
                return { ...res, lines: [...lines, info(`Interactive terminals aren't available in this practice terminal. ${c.name} is running in the background instead. Run commands in it with: docker exec ${c.name} <command>`)] };
            }
            // Attached: show what it prints
            for (const l of c.logs) lines.push(l.err ? err(l.text) : out(l.text));
            if (c.program?.kind === "exit") {
                // the process finishes; with --rm the container goes away
                h.tick();
                if (c.autoRemove) h.remove(c);
            } else {
                lines.push(info(`(${c.name} keeps running. In a real terminal this would hold your prompt until Ctrl+C; here it runs in the background. Use -d to start containers in the background on purpose.)`));
            }
            return res;
        }

        case "ps": {
            const a = parse(rest, ["filter", "format"], false, { a: "all", q: "quiet", f: "filter", n: "last" });
            let list = has(a, "all") ? h.containers : h.containers.filter((c) => c.state === "running" || c.state === "restarting" || c.state === "paused");
            const f = last(a, "filter");
            if (f?.startsWith("status=")) list = list.filter((c) => c.state === f.slice(7));
            if (f?.startsWith("name=")) list = list.filter((c) => c.name.includes(f.slice(5)));
            if (f?.startsWith("health=")) list = list.filter((c) => c.health?.status === f.slice(7));
            list = [...list].sort((x, y) => y.created - x.created);
            if (has(a, "quiet")) return { ...res, lines: list.map((c) => out(short(c.id))), extra: { all: has(a, "all") } };
            const rows = list.map((c) => {
                const cmd = `"${c.cmd.join(" ")}"`;
                return [short(c.id), imageName(h, c), cmd.length > 22 ? cmd.slice(0, 20) + "…\"" : cmd, `${ago(h.now - c.created)} ago`, statusOf(h, c), portsOf(c), c.name];
            });
            return { ...res, lines: table([["CONTAINER ID", "IMAGE", "COMMAND", "CREATED", "STATUS", "PORTS", "NAMES"], ...rows]), extra: { all: has(a, "all") } };
        }

        case "logs": {
            const a = parse(rest, ["tail", "since"], false, { f: "follow", t: "timestamps", n: "tail" });
            const c = findC(a.pos[0]);
            if (!a.pos[0]) return fail('"docker logs" requires exactly 1 argument.');
            if (!c) return noSuch(a.pos[0]);
            let l = c.logs;
            const tail = last(a, "tail");
            if (tail && tail !== "all") l = l.slice(-Number(tail));
            const shown = l.map((x) => (x.err ? err(x.text) : out(x.text)));
            if (has(a, "follow")) shown.push(info("(-f keeps following in a real terminal. Here it shows the logs so far; run it again for new lines.)"));
            return { ...res, lines: shown.length ? shown : [], extra: { container: c.name } };
        }

        case "start":
        case "stop":
        case "restart":
        case "kill":
        case "pause":
        case "unpause": {
            const a = parse(rest, ["time", "signal", "timeout"], false, { t: "time", a: "attach", s: "signal" });
            const timeout = last(a, "time") ?? last(a, "timeout");
            const stopped: { name: string; seconds: number; code: number }[] = [];
            if (!a.pos.length) return fail(`"docker ${sub}" requires at least 1 argument.`);
            for (const ref of a.pos) {
                const c = findC(ref);
                if (!c) {
                    lines.push(err(`Error response from daemon: No such container: ${ref}`));
                    res.ok = false;
                    continue;
                }
                if (sub === "start") {
                    if (c.state === "running") {
                        lines.push(out(ref));
                        continue;
                    }
                    c.stoppedByUser = false;
                    const p = h.start(c);
                    if (p) {
                        lines.push(err(`Error response from daemon: ${p}`), err(`Error: failed to start containers: ${ref}`));
                        res.ok = false;
                        continue;
                    }
                } else if (sub === "stop" || sub === "kill") {
                    if (c.state !== "running" && c.state !== "restarting" && c.state !== "paused") {
                        if (sub === "kill") {
                            lines.push(err(`Error response from daemon: cannot kill container: ${ref}: container ${c.id} is not running`));
                            res.ok = false;
                            continue;
                        }
                    } else if (sub === "kill") h.stop(c, 137);
                    else {
                        // SIGTERM, wait up to the timeout (default 10 s), then SIGKILL
                        const o = h.gracefulStop(c, timeout !== undefined ? Number(timeout) : undefined);
                        stopped.push({ name: c.name, seconds: o.seconds, code: o.code });
                    }
                } else if (sub === "restart") {
                    const o = h.gracefulStop(c, timeout !== undefined ? Number(timeout) : undefined);
                    stopped.push({ name: c.name, seconds: o.seconds, code: o.code });
                    c.stoppedByUser = false;
                    const p = h.start(c);
                    if (p) {
                        lines.push(err(`Error response from daemon: ${p}`));
                        res.ok = false;
                        continue;
                    }
                } else if (sub === "pause") c.state = "paused";
                else if (sub === "unpause") c.state = "running";
                lines.push(out(ref));
                h.touch();
            }
            res.extra = { containers: a.pos, stopped };
            const slow = stopped.reduce((n, x) => n + x.seconds, 0);
            if (stopped.some((x) => x.seconds > 0)) lines.push(info(`⏱ docker ${sub} took ${slow.toFixed(1)}s`));
            return res;
        }

        case "rm": {
            const a = parse(rest, [], false, { f: "force", v: "volumes" });
            if (!a.pos.length) return fail('"docker rm" requires at least 1 argument.');
            for (const ref of a.pos) {
                const c = findC(ref);
                if (!c) {
                    lines.push(err(`Error response from daemon: No such container: ${ref}`));
                    res.ok = false;
                    continue;
                }
                if ((c.state === "running" || c.state === "restarting") && !has(a, "force")) {
                    lines.push(err(`Error response from daemon: cannot remove container "/${c.name}": container is running: stop the container before removing or force remove`));
                    res.ok = false;
                    continue;
                }
                // rm -f on a running container kills it first (SIGKILL, no grace period)
                if (c.state === "running" || c.state === "restarting") h.stop(c, 137);
                h.remove(c);
                if (has(a, "volumes")) h.volumes = h.volumes.filter((v) => !(v.labels["sim.anonymous"] && c.mounts.some((m) => m.source === v.name)));
                lines.push(out(ref));
                h.memo.removed = [...(h.memo.removed ?? []), { name: c.name, id: c.id, at: h.now }];
            }
            return res;
        }

        case "exec": {
            const a = parse(rest, ["user", "workdir", "env"], true, { u: "user", w: "workdir", e: "env", i: "interactive", t: "tty", d: "detach" });
            const ref = a.pos[0];
            if (!ref || !a.rest.length) return fail('"docker exec" requires at least 2 arguments.\nSee \'docker exec --help\'.\n\nUsage:  docker exec [OPTIONS] CONTAINER COMMAND [ARG...]');
            const c = findC(ref);
            if (!c) return noSuch(ref);
            if (c.state === "paused") return fail(`Error response from daemon: container ${c.id} is paused, unpause the container before exec`);
            if (c.state !== "running") return fail(`Error response from daemon: container ${c.id} is not running`);
            const argv = a.rest;
            if (["sh", "bash", "/bin/sh", "/bin/bash", "ash"].includes(argv[0]) && argv.length === 1 && hasShell(h, c)) {
                return { ...res, ok: false, lines: [info(`Interactive shells aren't available in this practice terminal. Run one command at a time, e.g.: docker exec ${c.name} ls /, or docker exec ${c.name} sh -c "echo hi > /tmp/a.txt"`)] };
            }
            const r = containerExec(h, c, argv, last(a, "user"));
            return { ...res, ok: r.code === 0, lines: r.lines, extra: { container: c.name, containerId: c.id, ...r.extra, code: r.code } };
        }

        case "top": {
            const c = findC(rest[0]);
            if (!c) return noSuch(rest[0] ?? "");
            if (c.state !== "running") return fail(`Error response from daemon: container ${c.id} is not running`);
            // PIDs as the laptop's Linux VM sees them; PPID shows who started whom
            const base = 4100 + (parseInt(c.id.slice(0, 3), 16) % 800);
            const procs = processesOf(c);
            const rows = procs.map((p, i) => [c.user === "root" ? "root" : "1000", String(base + i), i === 0 ? String(base - 21) : String(base + i - 1), "0", "09:00", "?", "00:00:00", p.cmd]);
            return { ...res, lines: table([["UID", "PID", "PPID", "C", "STIME", "TTY", "TIME", "CMD"], ...rows]), extra: { container: c.name, ps: procs } };
        }

        case "inspect": {
            const a = parse(rest, ["format", "type"], false, { f: "format" });
            const items = a.pos.map((ref) => {
                const c = findC(ref);
                if (c) return inspectContainer(h, c);
                const img = h.imageByRef(ref);
                if (img) return inspectImage(h, img);
                const v = h.volumes.find((x) => x.name === ref);
                if (v) return { Name: v.name, Driver: "local", Mountpoint: `/var/lib/docker/volumes/${v.name}/_data`, Scope: "local" };
                return null;
            });
            const missing = a.pos.find((_, i) => !items[i]);
            if (missing) return fail(`Error: No such object: ${missing}`);
            const fmt = last(a, "format");
            if (fmt) return { ...res, lines: items.map((it) => out(goTemplate(fmt, it))) };
            return { ...res, lines: JSON.stringify(items, null, 4).split("\n").map(out) };
        }

        case "port": {
            const c = findC(rest[0]);
            if (!c) return noSuch(rest[0] ?? "");
            return { ...res, lines: c.ports.map((p) => out(`${p.container}/tcp -> ${p.ip ?? "0.0.0.0"}:${p.host}`)), extra: { container: c.name, ports: c.ports } };
        }

        case "rename": {
            const [from, to] = rest;
            const c = findC(from);
            if (!c || !to) return c ? fail('"docker rename" requires exactly 2 arguments.') : noSuch(from ?? "");
            if (h.containers.some((x) => x.name === to)) return fail(`Error response from daemon: Error when allocating new name: Conflict. The container name "/${to}" is already in use`);
            c.name = to;
            h.touch();
            return res;
        }

        case "cp": {
            const [src, dst] = rest;
            if (!src || !dst) return fail('"docker cp" requires exactly 2 arguments.');
            const parts = (p: string): [string | null, string] => (p.includes(":") && !p.startsWith(".") && !p.startsWith("/") ? [p.slice(0, p.indexOf(":")), p.slice(p.indexOf(":") + 1)] : [null, p]);
            const [sc, sp] = parts(src);
            const [dc, dp] = parts(dst);
            if (sc && !dc) {
                const c = findC(sc);
                if (!c) return noSuch(sc);
                const text = h.readFile(c, sp);
                if (text === undefined) return fail(`Error response from daemon: Could not find the file ${sp} in container ${sc}`);
                const name = dp.replace(/^\.\/?/, "") || sp.split("/").pop()!;
                h.writeFile(name.endsWith("/") ? name + sp.split("/").pop() : name, text);
                return { ...res, lines: [out(`Successfully copied ${fmtSize(text.length)} to ${dp}`)] };
            }
            if (dc && !sc) {
                const c = findC(dc);
                if (!c) return noSuch(dc);
                const text = h.files[sp.replace(/^\.\//, "")];
                if (text === undefined) return fail(`lstat ${sp}: no such file or directory`);
                const target = dp.endsWith("/") ? dp + (sp.split("/").pop() ?? "") : dp;
                const s = h.storeFor(c, target);
                s.files[s.key] = text;
                h.touch();
                return { ...res, lines: [out(`Successfully copied ${fmtSize(text.length)} to ${dc}:${target}`)] };
            }
            return fail("copying between containers is not supported. Use the laptop as the middle step.");
        }

        case "stats": {
            const list = h.containers.filter((c) => c.state === "running");
            const rows = list.map((c) => {
                const mem = c.program && c.program.kind !== "exit" ? (c.program.memMi ?? 1) : 1;
                const limit = c.memoryMi ?? 7843;
                return [short(c.id), c.name, `${(c.program?.kind === "server" ? 0.4 + h.rng() * 2 : 0).toFixed(2)}%`, `${mem.toFixed(1)}MiB / ${limit >= 1024 ? (limit / 1024).toFixed(2) + "GiB" : limit + "MiB"}`, `${((mem / limit) * 100).toFixed(2)}%`, "1.2kB / 0B", "0B / 0B", "3"];
            });
            const shown = table([["CONTAINER ID", "NAME", "CPU %", "MEM USAGE / LIMIT", "MEM %", "NET I/O", "BLOCK I/O", "PIDS"], ...rows]);
            if (!rest.includes("--no-stream")) shown.push(info("(docker stats keeps refreshing in a real terminal; this is one snapshot. --no-stream does the same.)"));
            return { ...res, lines: shown };
        }

        case "system-df": {
            const used = new Set(h.containers.map((c) => c.imageId));
            const imgSize = h.images.reduce((n, i) => n + h.imageSize(i), 0);
            const unusedImg = h.images.filter((i) => !used.has(i.id)).reduce((n, i) => n + h.imageSize(i), 0);
            const ctSize = h.containers.reduce((n, c) => n + containerBytes(c), 0);
            const stoppedSize = h.containers.filter((c) => c.state !== "running").reduce((n, c) => n + containerBytes(c), 0);
            const volSize = h.volumes.reduce((n, v) => n + volumeBytes(v), 0);
            const cache = Object.values(h.buildCache).reduce((n, l) => n + l.size, 0);
            const usedVol = new Set(h.containers.flatMap((c) => c.mounts.map((m) => m.source)));
            const unusedVol = h.volumes.filter((v) => !usedVol.has(v.name)).reduce((n, v) => n + volumeBytes(v), 0);
            const pct = (a: number, b: number) => `${fmtSize(a)} (${b ? Math.round((a / b) * 100) : 0}%)`;
            const summary = table([
                ["TYPE", "TOTAL", "ACTIVE", "SIZE", "RECLAIMABLE"],
                ["Images", String(h.images.length), String(used.size), fmtSize(imgSize), pct(unusedImg, imgSize)],
                ["Containers", String(h.containers.length), String(h.containers.filter((c) => c.state === "running").length), fmtSize(ctSize), pct(stoppedSize, ctSize)],
                ["Local Volumes", String(h.volumes.length), String(h.volumes.filter((v) => usedVol.has(v.name)).length), fmtSize(volSize), pct(unusedVol, volSize)],
                ["Build Cache", String(Object.keys(h.buildCache).length), "0", fmtSize(cache), fmtSize(cache)],
            ]);
            if (!rest.includes("-v") && !rest.includes("--verbose")) return { ...res, lines: summary, extra: { verbose: false } };
            // -v: one row per image, container, volume and cache entry
            const layerUsers = new Map<string, number>();
            for (const i of h.images) for (const l of i.layers) layerUsers.set(l.id, (layerUsers.get(l.id) ?? 0) + 1);
            const imgRows = [...h.images].sort((x, y) => y.created - x.created).map((i) => {
                const shared = i.layers.filter((l) => (layerUsers.get(l.id) ?? 0) > 1).reduce((n, l) => n + l.size, 0);
                const t = i.tags[0] ?? "<none>:<none>";
                return [t.slice(0, t.lastIndexOf(":")), t.slice(t.lastIndexOf(":") + 1), short(i.id), `${ago(h.now - i.created)} ago`, fmtSize(h.imageSize(i)), fmtSize(shared), fmtSize(h.imageSize(i) - shared), String(h.containers.filter((c) => c.imageId === i.id).length)];
            });
            const ctRows = h.containers.map((c) => [short(c.id), c.imageRef.length > 24 ? c.imageRef.slice(0, 23) + "…" : c.imageRef, String(c.mounts.filter((m) => m.type === "volume").length), fmtSize(containerBytes(c)), `${ago(h.now - c.created)} ago`, statusOf(h, c), c.name]);
            const volRows = h.volumes.map((v) => [v.name.length > 30 ? v.name.slice(0, 29) + "…" : v.name, String(h.containers.filter((c) => c.mounts.some((m) => m.source === v.name)).length), fmtSize(volumeBytes(v))]);
            const cacheRows = Object.entries(h.buildCache).slice(-8).map(([k, l]) => [k.slice(0, 12), l.createdBy.startsWith("RUN") ? "regular" : "source.local", fmtSize(l.size), "false"]);
            return {
                ...res,
                lines: [
                    out("Images space usage:"), out(""), ...table([["REPOSITORY", "TAG", "IMAGE ID", "CREATED", "SIZE", "SHARED SIZE", "UNIQUE SIZE", "CONTAINERS"], ...imgRows]), out(""),
                    out("Containers space usage:"), out(""), ...table([["CONTAINER ID", "IMAGE", "LOCAL VOLUMES", "SIZE", "CREATED", "STATUS", "NAMES"], ...ctRows]), out(""),
                    out("Local Volumes space usage:"), out(""), ...table([["VOLUME NAME", "LINKS", "SIZE"], ...volRows]), out(""),
                    out("Build cache usage: " + fmtSize(cache)), out(""), ...(cacheRows.length ? table([["CACHE ID", "CACHE TYPE", "SIZE", "SHARED"], ...cacheRows]) : []),
                    info("Container logs aren't counted here: they live in /var/lib/docker/containers/<id>/."),
                ],
                extra: { verbose: true },
            };
        }

        case "diff": {
            // Changes in the container's writable layer: A added, C changed, D deleted
            const c = findC(rest[0]);
            if (!c) return noSuch(rest[0] ?? "");
            const img = h.images.find((i) => i.id === c.imageId);
            const base = img ? h.imageFiles(img) : {};
            const rows = new Map<string, string>();
            for (const [p, v] of Object.entries(c.fs)) {
                if (p.startsWith("/.sim/")) continue;
                rows.set(p, v === "\u0000deleted" ? "D" : p in base ? "C" : "A");
                // the folders on the way were changed too
                const parts = p.split("/").slice(1, -1);
                for (let i = 1; i <= parts.length; i++) {
                    const dir = "/" + parts.slice(0, i).join("/");
                    if (!rows.has(dir)) rows.set(dir, "C");
                }
            }
            const lines2 = [...rows.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([p, k]) => out(`${k} ${p}`));
            return { ...res, lines: lines2, extra: { container: c.name, changes: Object.fromEntries(rows) } };
        }

        case "events": {
            // docker events streams forever; with --until it stops. Here it always prints what happened so far.
            const a = parse(rest, ["since", "until", "filter", "format"], false, { f: "filter" });
            const when = (v: string | undefined, d: number) => {
                if (!v) return d;
                if (v === "now") return h.now;
                const m = /^(\d+)(s|m|h)$/.exec(v);
                if (m) return h.now - Number(m[1]) * (m[2] === "h" ? 3600 : m[2] === "m" ? 60 : 1);
                const t = Date.parse(v);
                return Number.isNaN(t) ? d : (t - Date.UTC(2025, 0, 6, 9, 0, 0)) / 1000;
            };
            const since = when(last(a, "since"), last(a, "until") ? 0 : h.now);
            const until = when(last(a, "until"), h.now);
            let list = h.events.filter((e) => e.t >= since && e.t <= until);
            for (const f of a.flags.filter ?? []) {
                const [k, v] = [f.slice(0, f.indexOf("=")), f.slice(f.indexOf("=") + 1)];
                if (k === "container") list = list.filter((e) => e.attrs.name === v || e.id.startsWith(v));
                else if (k === "event") list = list.filter((e) => e.action === v);
                else if (k === "image") list = list.filter((e) => e.attrs.image === v || e.attrs.image.startsWith(v + ":"));
                else if (k === "type") list = list.filter((e) => e.type === v);
            }
            const stamp = (t: number) => new Date(Date.UTC(2025, 0, 6, 9, 0, 0) + t * 1000).toISOString().replace(/\.\d+Z$/, ".000000000Z");
            const shown = list.map((e) => out(`${stamp(e.t)} ${e.type} ${e.action} ${e.id} (${Object.entries(e.attrs).map(([k, v]) => `${k}=${v}`).join(", ")})`));
            if (!last(a, "until")) shown.push(info(last(a, "since") ? "(docker events keeps waiting for new events until Ctrl+C. Add --until now to stop.)" : "(docker events only shows new events, and keeps waiting. To look back, add --since 1h --until now.)"));
            return { ...res, lines: shown, extra: { events: list.map((e) => ({ action: e.action, name: e.attrs.name })) } };
        }

        case "volume-create": {
            const name = rest.find((x) => !x.startsWith("-")) ?? h.hex(64);
            if (!h.volumes.some((v) => v.name === name)) h.volumes.push({ name, created: h.now, files: {}, labels: {} });
            h.touch();
            return { ...res, lines: [out(name)], extra: { volume: name } };
        }
        case "volume-ls": {
            const rows = h.volumes.map((v) => ["local", v.name]);
            return { ...res, lines: table([["DRIVER", "VOLUME NAME"], ...rows]) };
        }
        case "volume-inspect": {
            const v = h.volumes.find((x) => x.name === rest[0]);
            if (!v) return fail(`Error response from daemon: get ${rest[0]}: no such volume`);
            return { ...res, lines: JSON.stringify([{ CreatedAt: new Date(Date.UTC(2025, 0, 6, 9, 0, 0) + v.created * 1000).toISOString().replace(/\.\d+Z$/, "Z"), Driver: "local", Labels: Object.keys(v.labels).some((k) => !k.startsWith("sim.")) ? Object.fromEntries(Object.entries(v.labels).filter(([k]) => !k.startsWith("sim."))) : null, Mountpoint: `/var/lib/docker/volumes/${v.name}/_data`, Name: v.name, Options: null, Scope: "local" }], null, 4).split("\n").map(out) };
        }
        case "volume-rm": {
            const a = parse(rest, [], false, { f: "force" });
            for (const name of a.pos) {
                const v = h.volumes.find((x) => x.name === name);
                if (!v) {
                    lines.push(err(`Error response from daemon: get ${name}: no such volume`));
                    res.ok = false;
                    continue;
                }
                const users = h.containers.filter((c) => c.mounts.some((m) => m.type === "volume" && m.source === name));
                if (users.length) {
                    lines.push(err(`Error response from daemon: remove ${name}: volume is in use - [${users.map((u) => u.id).join(", ")}]`));
                    res.ok = false;
                    continue;
                }
                h.volumes = h.volumes.filter((x) => x !== v);
                lines.push(out(name));
            }
            h.touch();
            return res;
        }

        case "network-ls":
            return { ...res, lines: table([["NETWORK ID", "NAME", "DRIVER", "SCOPE"], ...h.networks.map((n) => [n.id, n.name, n.driver, "local"])]) };
        case "network-create": {
            const name = rest.find((x) => !x.startsWith("-"));
            if (!name) return fail('"docker network create" requires exactly 1 argument.');
            if (h.networks.some((n) => n.name === name)) return fail(`Error response from daemon: network with name ${name} already exists`);
            const k = h.networks.filter((n) => n.driver === "bridge").length;
            const id = h.hex(64);
            h.networks.push({ name, id: id.slice(0, 12), driver: "bridge", subnet: `172.${17 + k}.0.0/16`, created: h.now });
            h.touch();
            return { ...res, lines: [out(id)], extra: { network: name } };
        }
        case "network-rm": {
            for (const name of rest) {
                const n = h.networks.find((x) => x.name === name);
                if (!n || n.builtin) {
                    lines.push(err(n ? `Error response from daemon: ${name} is a pre-defined network and cannot be removed` : `Error response from daemon: network ${name} not found`));
                    res.ok = false;
                    continue;
                }
                const users = h.containers.filter((c) => c.networks.includes(name) && c.state === "running");
                if (users.length) {
                    lines.push(err(`Error response from daemon: error while removing network: network ${name} id ${n.id} has active endpoints`));
                    res.ok = false;
                    continue;
                }
                h.networks = h.networks.filter((x) => x !== n);
                lines.push(out(name));
            }
            h.touch();
            return res;
        }
        case "network-connect":
        case "network-disconnect": {
            const [net, ref] = rest.filter((x) => !x.startsWith("-"));
            const n = h.networks.find((x) => x.name === net);
            const c = findC(ref);
            if (!n) return fail(`Error response from daemon: network ${net} not found`);
            if (!c) return noSuch(ref ?? "");
            if (sub === "network-connect") {
                if (!c.networks.includes(net)) c.networks.push(net);
                if (c.state === "running") c.ips[net] = h.nextIp(net);
            } else {
                c.networks = c.networks.filter((x) => x !== net);
                delete c.ips[net];
            }
            h.touch();
            return res;
        }
        case "network-inspect": {
            const n = h.networks.find((x) => x.name === rest[0]);
            if (!n) return fail(`Error response from daemon: network ${rest[0]} not found`);
            const members = Object.fromEntries(h.containers.filter((c) => c.networks.includes(n.name) && c.state === "running").map((c) => [c.id, { Name: c.name, IPv4Address: `${c.ips[n.name]}/16` }]));
            return { ...res, lines: JSON.stringify([{ Name: n.name, Id: n.id, Driver: n.driver, IPAM: { Config: [{ Subnet: n.subnet }] }, Containers: members }], null, 4).split("\n").map(out) };
        }

        case "compose": {
            const r = compose(h, rest);
            for (let i = 0; i < 2; i++) h.tick();
            return r;
        }

        case "login": {
            const a = parse(rest, ["username", "password"], false, { u: "username", p: "password" });
            const server = a.pos[0] ?? "docker.io";
            const pass = has(a, "password-stdin") ? stdin?.trim() : last(a, "password");
            if (!pass) return fail("Error: Cannot perform an interactive login from a non TTY device");
            if (server === ECR_HOST || server.endsWith(".amazonaws.com")) {
                if (last(a, "username") !== "AWS") return fail(`Error response from daemon: Get "https://${server}/v2/": denied: Your authorization token is invalid. (the username for ECR is always AWS)`);
                if (!pass.startsWith("eyJ")) return fail(`Error response from daemon: Get "https://${server}/v2/": denied: Your authorization token has expired. Reauthenticate and try again.`);
            }
            if (!h.logins.includes(server)) h.logins.push(server);
            h.touch();
            return { ...res, lines: [out("Login Succeeded")], extra: { login: server } };
        }
        case "logout": {
            const server = rest[0] ?? "docker.io";
            h.logins = h.logins.filter((x) => x !== server);
            return { ...res, lines: [out(`Removing login credentials for ${server}`)] };
        }

        case "push": {
            const ref = rest.find((x) => !x.startsWith("-"));
            if (!ref) return fail('"docker push" requires exactly 1 argument.');
            const img = h.imageByRef(ref);
            const { repo, tag } = splitRefPublic(ref);
            if (!img) return fail(`An image does not exist locally with the tag: ${repo}`);
            const host = registryHost(ref);
            const lines2 = [out(`The push refers to repository [${host === "docker.io" ? "docker.io/library/" + repo : repo}]`)];
            if (host === "docker.io") return { ...res, ok: false, lines: [...lines2, err("denied: requested access to the resource is denied")], extra: { push: { ok: false } } };
            if (!h.logins.includes(host)) return { ...res, ok: false, lines: [...lines2, err("no basic auth credentials")], extra: { push: { ok: false, auth: true } } };
            const name = repo.slice(host.length + 1);
            if (!h.ecrRepos.includes(name)) return { ...res, ok: false, lines: [...lines2, err(`name unknown: The repository with name '${name}' does not exist in the registry with id '111122223333'`)], extra: { push: { ok: false, repo: true } } };
            const remoteLayers = new Set(Object.values(h.registry).flatMap((i) => i.layers.map((l) => l.id)));
            for (const l of [...img.layers].reverse().filter((x) => x.size > 0)) lines2.push(out(`${l.id}: ${remoteLayers.has(l.id) ? "Layer already exists" : "Pushed"}`));
            lines2.push(out(`${tag}: digest: sha256:${img.id.slice(0, 64).padEnd(64, "0")} size: ${1000 + img.layers.length * 211}`));
            const refused = pushRefused(h, `${repo}:${tag}`, img);
            if (refused) return { ...res, ok: false, lines: [...lines2.slice(0, 1), err(refused)], extra: { push: { ok: false, immutable: true } } };
            h.registry[`${repo}:${tag}`] = { ...img, tags: [`${repo}:${tag}`], pushedAt: h.now };
            h.touch();
            return { ...res, lines: lines2, extra: { push: { ok: true, ref: `${repo}:${tag}`, reused: img.layers.filter((l) => remoteLayers.has(l.id)).length } } };
        }

        case "scout": {
            const [what = "", ref] = rest.filter((x) => !x.startsWith("-"));
            if (!["quickview", "cves", "recommendations"].includes(what) || !ref) return fail("Usage: docker scout quickview IMAGE   or   docker scout cves IMAGE");
            const img = h.imageByRef(ref);
            if (!img) return fail(`ERROR could not find image ${ref}: image not found locally`);
            const v = vulnsOf(img);
            const fmt = (x: { C: number; H: number; M: number; L: number }) => `${String(x.C).padStart(3)}C ${String(x.H).padStart(4)}H ${String(x.M).padStart(4)}M ${String(x.L).padStart(4)}L`;
            const base = v.base;
            const header = [out("    ✓ Image stored for indexing"), out(`    ✓ Indexed ${120 + img.layers.length * 37} packages`), out("")];
            if (what === "quickview") {
                return {
                    ...res,
                    lines: [...header, out(`  Target     │  ${ref.padEnd(24)} │ ${fmt(v.total)}`), out(`  Base image │  ${base.name.padEnd(24)} │ ${fmt(base)}`), ...(base.better ? [out(`  Updated base image │  ${base.better.padEnd(16)} │ ${fmt({ C: 0, H: 0, M: 1, L: 2 })}`)] : []), out(""), info("C, H, M, L = critical, high, medium and low vulnerabilities. Most come from the base image.")],
                    extra: { scout: { ref, ...v.total } },
                };
            }
            return {
                ...res,
                lines: [...header, out(`    ✗ Detected ${v.packages.length} vulnerable packages with a total of ${v.total.C + v.total.H + v.total.M + v.total.L} vulnerabilities`), out(""), ...v.packages.flatMap((p) => [out(`   ${p.sev.padEnd(9)} ${p.cve}  ${p.pkg}`), out(`              Fixed version: ${p.fix}`)])],
                extra: { scout: { ref, ...v.total } },
            };
        }

        default:
            return fail(`docker: '${group === sub ? sub : group + " " + rest[0]}' is not a docker command.\nSee 'docker --help'`);
    }
}

function inspectContainer(h: DockerHost, c: Container) {
    return {
        Id: c.id,
        Created: new Date(Date.UTC(2025, 0, 6) + c.created * 1000).toISOString(),
        Path: c.cmd[0],
        Args: c.cmd.slice(1),
        State: { Status: c.state, Running: c.state === "running", Restarting: c.state === "restarting", OOMKilled: c.oomKilled, ExitCode: c.exitCode, ...(c.health ? { Health: { Status: c.health.status, FailingStreak: c.health.failingStreak, Log: c.health.log.map((l) => ({ Output: l })) } } : {}) },
        Image: `sha256:${c.imageId}`,
        LogPath: logPath(c),
        Name: `/${c.name}`,
        RestartCount: c.restartCount,
        HostConfig: { RestartPolicy: { Name: c.restart }, Init: !!c.init, LogConfig: { Type: c.logDriver ?? "json-file", Config: c.logOpts ?? {} }, ReadonlyRootfs: !!c.readOnlyRoot, CapDrop: c.capDrop?.length ? c.capDrop : null, CapAdd: c.capAdd?.length ? c.capAdd : null, SecurityOpt: c.securityOpt?.length ? c.securityOpt : null, Tmpfs: c.tmpfs?.length ? Object.fromEntries(c.tmpfs.map((t) => [t, ""])) : null, Memory: c.memoryMi ? Math.round(c.memoryMi * 1024 * 1024) : 0, PortBindings: Object.fromEntries(c.ports.map((p) => [`${p.container}/tcp`, [{ HostIp: "", HostPort: String(p.host) }]])) },
        Mounts: c.mounts.map((m) => ({ Type: m.type, Name: m.type === "volume" ? m.source : undefined, Source: m.type === "volume" ? `/var/lib/docker/volumes/${m.source}/_data` : m.source.startsWith("/") ? m.source : `/Users/captain/project/${m.source}`, Destination: m.target, RW: !m.readOnly })),
        Config: { Hostname: c.id.slice(0, 12), User: c.user === "root" ? "" : c.user, Env: Object.entries(h.envOf(c)).map(([k, v]) => `${k}=${v}`), Cmd: c.cmd, Image: c.imageRef, WorkingDir: c.workdir },
        NetworkSettings: { IPAddress: c.ips.bridge ?? "", Networks: Object.fromEntries(c.networks.map((n) => [n, { IPAddress: c.ips[n] ?? "" }])) },
    };
}

function inspectImage(h: DockerHost, img: Image) {
    return {
        Id: `sha256:${img.id}`,
        RepoTags: img.tags,
        Created: new Date(Date.UTC(2025, 0, 6) + img.created * 1000).toISOString(),
        Architecture: archOf(img, h.platform),
        Os: "linux",
        Config: { User: img.config.User ?? "", ExposedPorts: Object.fromEntries(img.config.ExposedPorts.map((p) => [`${p}/tcp`, {}])), Env: img.config.Env, Cmd: img.config.Cmd ?? null, Entrypoint: img.config.Entrypoint ?? null, WorkingDir: img.config.WorkingDir },
        Size: h.imageSize(img),
        RootFS: { Type: "layers", Layers: img.layers.filter((l) => l.size > 0).map((l) => `sha256:${l.id}`) },
    };
}

/** A small subset of Go templates: {{.A.B}}, {{json .A}} */
function goTemplate(fmt: string, data: any): string {
    return fmt.replace(/^['"]|['"]$/g, "").replace(/\{\{\s*(json\s+)?\.([\w.]*)\s*\}\}/g, (_, json, path: string) => {
        let v = data;
        for (const k of path.split(".").filter(Boolean)) v = v?.[k];
        return json ? JSON.stringify(v) : v === undefined || v === null ? "<no value>" : typeof v === "object" ? JSON.stringify(v) : String(v);
    });
}

export { TICK_SECONDS };

/** A rough vulnerability count, driven by the base image (like real scanners: most findings come from the OS). */
function vulnsOf(img: Image) {
    const ids = new Set(img.layers.map((l) => l.id));
    const fullNode = ids.has("d6a1d0d4b5c2");
    const debian = ids.has("a2318d6c47ec");
    const alpine = ids.has("43c4264eed91");
    const distroless = ids.has("d1570a5e0b17");
    const base = distroless
        ? { name: "distroless/nodejs20-debian12", C: 0, H: 0, M: 1, L: 5, better: undefined as string | undefined }
        : fullNode
        ? { name: "node:20", C: 2, H: 14, M: 38, L: 121, better: "node:20-alpine" }
        : debian
          ? { name: "debian:12-slim", C: 0, H: 4, M: 17, L: 62, better: "alpine-based tag" }
          : alpine
            ? { name: "alpine:3.20", C: 0, H: 0, M: 2, L: 4, better: undefined as string | undefined }
            : { name: "scratch", C: 0, H: 0, M: 0, L: 0, better: undefined };
    const files = Object.assign({}, ...img.layers.map((l) => l.files ?? {}));
    const express = Object.keys(files).some((k) => k.endsWith("node_modules/express/package.json"));
    const total = { C: base.C, H: base.H + (express ? 1 : 0), M: base.M + (express ? 1 : 0), L: base.L };
    const packages = [
        ...(fullNode ? [{ sev: "CRITICAL", cve: "CVE-2024-45491", pkg: "pkg:deb/debian/expat@2.5.0-1", fix: "2.5.0-1+deb12u1" }, { sev: "HIGH", cve: "CVE-2024-6119", pkg: "pkg:deb/debian/openssl@3.0.13-1~deb12u1", fix: "3.0.14-1~deb12u2" }] : []),
        ...(debian && !fullNode ? [{ sev: "HIGH", cve: "CVE-2024-6119", pkg: "pkg:deb/debian/openssl@3.0.13-1~deb12u1", fix: "3.0.14-1~deb12u2" }] : []),
        ...(express ? [{ sev: "HIGH", cve: "CVE-2024-45590", pkg: "pkg:npm/body-parser@1.20.2", fix: "1.20.3" }] : []),
        ...(alpine ? [{ sev: "MEDIUM", cve: "CVE-2024-9143", pkg: "pkg:apk/alpine/openssl@3.3.2-r0", fix: "3.3.2-r1" }] : []),
    ];
    return { base, total, packages };
}
