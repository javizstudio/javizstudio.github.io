// What the container images in this simulator do. Real images are programs; here a few well-known
// names behave like the real thing, and one made-up image (demo-app) can be steered with env vars.

export type ImageRef = { repo: string; tag: string; base: string };

export function parseImage(image: string): ImageRef {
    const slash = image.lastIndexOf("/");
    const colon = image.indexOf(":", slash + 1);
    const repo = colon < 0 ? image : image.slice(0, colon);
    const tag = colon < 0 ? "latest" : image.slice(colon + 1);
    return { repo, tag, base: repo.slice(repo.lastIndexOf("/") + 1) };
}

/** A pull error message, or null when the image can be pulled. */
export function pullProblem(image: string): string | null {
    const { repo, tag } = parseImage(image);
    if (/nonexist|typo|missing|broken|does-?not-?exist/.test(repo + tag) || /(^|\.)99(\.|$|-)/.test(tag)) {
        return `Failed to pull image "${image}": rpc error: code = NotFound desc = manifest for ${repo}:${tag} not found: manifest unknown`;
    }
    if (repo.startsWith("private.")) return `Failed to pull image "${image}": pull access denied, repository does not exist or may require authorization`;
    return null;
}

type Role = "server" | "shell" | "stress";
export type Profile = { role: Role; name: string; ports: number[]; http: boolean; paths: Record<string, number>; shellDefault: boolean };

const WEB_PATHS = { "/": 200, "/index.html": 200 };
const PROFILES: Record<string, Profile> = {
    nginx: { role: "server", name: "nginx", ports: [80], http: true, paths: WEB_PATHS, shellDefault: false },
    httpd: { role: "server", name: "httpd", ports: [80], http: true, paths: WEB_PATHS, shellDefault: false },
    caddy: { role: "server", name: "caddy", ports: [80], http: true, paths: WEB_PATHS, shellDefault: false },
    redis: { role: "server", name: "redis", ports: [6379], http: false, paths: {}, shellDefault: false },
    postgres: { role: "server", name: "postgres", ports: [5432], http: false, paths: {}, shellDefault: false },
    mysql: { role: "server", name: "mysql", ports: [3306], http: false, paths: {}, shellDefault: false },
    coredns: { role: "server", name: "coredns", ports: [53], http: false, paths: {}, shellDefault: false },
    "kube-proxy": { role: "server", name: "kube-proxy", ports: [], http: false, paths: {}, shellDefault: false },
    busybox: { role: "shell", name: "busybox", ports: [], http: false, paths: {}, shellDefault: true },
    alpine: { role: "shell", name: "alpine", ports: [], http: false, paths: {}, shellDefault: true },
    ubuntu: { role: "shell", name: "ubuntu", ports: [], http: false, paths: {}, shellDefault: true },
    curl: { role: "shell", name: "curl", ports: [], http: false, paths: {}, shellDefault: true },
    stress: { role: "stress", name: "stress", ports: [], http: false, paths: {}, shellDefault: false },
};
const DEMO: Profile = { role: "server", name: "demo-app", ports: [8080], http: true, paths: { "/": 200, "/healthz": 200, "/ready": 200 }, shellDefault: false };

export function profileOf(image: string): Profile {
    return PROFILES[parseImage(image).base] ?? DEMO;
}

/** Whether the image acts like demo-app (the steerable app): its own name, or any image the sim does not know. */
export const isDemo = (image: string) => profileOf(image) === DEMO;

// ---------- shell scripts ----------
export type ScriptEvent = { t: number; op: "echo" | "touch" | "rm"; arg: string };
export type Timeline = { events: ScriptEvent[]; /** seconds after start when the program ends, or null to run forever */ endAt: number | null; exitCode: number; loadgen?: { host: string } };

function splitWords(s: string): string[] {
    const words: string[] = [];
    let cur = "";
    let has = false;
    let q = "";
    for (const ch of s) {
        if (q) {
            if (ch === q) q = "";
            else cur += ch;
        } else if (ch === '"' || ch === "'") {
            q = ch;
            has = true;
        } else if (/\s/.test(ch)) {
            if (has) words.push(cur);
            cur = "";
            has = false;
        } else {
            cur += ch;
            has = true;
        }
    }
    if (has) words.push(cur);
    return words;
}

/** The text of the shell program that command + args describe. */
export function scriptText(command: string[] = [], args: string[] = []): string {
    const all = [...command, ...args];
    const sh = all.findIndex((w) => w === "-c");
    if (sh > 0 && /^(sh|bash|ash)$/.test(all[sh - 1].split("/").pop() ?? "")) return all.slice(sh + 1).join(" ");
    return all.map((w) => (/\s/.test(w) ? `"${w}"` : w)).join(" ");
}

export function runScript(text: string): Timeline {
    const events: ScriptEvent[] = [];
    const tl: Timeline = { events, endAt: 0, exitCode: 0 };
    const loop = /\bwhile\b/.test(text);
    const req = /\b(?:wget|curl)\b[^;|&]*?(?:https?:\/\/)?([a-z0-9][a-z0-9.-]*)(?::\d+)?(?:\/\S*)?\s*["']?\s*(?:;|\bdone\b|$)/i.exec(text);
    if (loop && req) tl.loadgen = { host: req[1] };
    let t = 0;
    for (const raw of text.split(/;|&&|\|\||\n/)) {
        const w = splitWords(raw.trim());
        if (!w.length) continue;
        const cmd = w[0];
        if (cmd === "while" || cmd === "until" || cmd === "tail" || cmd === "nc" || cmd === "httpd" || cmd === "yes" || cmd === "cat" || cmd === "top") {
            tl.endAt = null;
            return tl;
        }
        if (cmd === "echo") {
            const redirect = w.findIndex((x) => x === ">" || x === ">>");
            const body = (redirect < 0 ? w.slice(1) : w.slice(1, redirect)).filter((x) => x !== "-n" && x !== "-e");
            if (redirect < 0) events.push({ t, op: "echo", arg: body.join(" ") });
        } else if (cmd === "touch" && w[1]) events.push({ t, op: "touch", arg: w[1] });
        else if (cmd === "rm") {
            const f = w.filter((x) => !x.startsWith("-"))[1];
            if (f) events.push({ t, op: "rm", arg: f });
        } else if (cmd === "sleep") {
            if (w[1] === "infinity" || w[1] === undefined) {
                tl.endAt = null;
                return tl;
            }
            const n = Number(w[1].replace(/[smh]$/, ""));
            t += (w[1].endsWith("m") ? 60 : w[1].endsWith("h") ? 3600 : 1) * (Number.isFinite(n) ? n : 0);
        } else if (cmd === "exit") {
            tl.endAt = t;
            tl.exitCode = Number(w[1] ?? 0) || 0;
            return tl;
        }
    }
    tl.endAt = t;
    return tl;
}

export const fileExistsAt = (tl: Timeline, path: string, age: number): boolean => {
    let exists = false;
    for (const e of tl.events) if (e.t <= age && e.arg === path) exists = e.op === "touch" ? true : e.op === "rm" ? false : exists;
    return exists;
};

// ---------- the steerable app and web servers ----------
export type AppInfo = {
    profile: Profile;
    image: ImageRef;
    delay: number;
    warmup: number;
    hangAfter: number | null;
    crashes: boolean;
    neverReady: boolean;
    missing: string | null;
};

export function appInfo(image: string, env: Record<string, string>): AppInfo {
    const ref = parseImage(image);
    const profile = profileOf(image);
    const demo = profile === DEMO;
    const num = (k: string) => (env[k] !== undefined && env[k] !== "" && !Number.isNaN(Number(env[k])) ? Number(env[k]) : null);
    const required = demo && env.REQUIRE ? env.REQUIRE.split(",").map((x) => x.trim()).filter(Boolean) : [];
    return {
        profile,
        image: ref,
        delay: demo ? (num("START_DELAY") ?? 0) : 0,
        warmup: demo ? (num("WARMUP") ?? 0) : 0,
        hangAfter: demo ? num("HANG_AFTER") : null,
        crashes: demo && /crash/.test(ref.tag),
        neverReady: demo && /unready/.test(ref.tag),
        missing: required.find((k) => env[k] === undefined || env[k] === "") ?? null,
    };
}

export type Reply = { ok: true; status: number; body: string } | { ok: false; why: "refused" | "timeout" | "empty" };

/** What happens when something connects to `port` of a container that has been running for `age` seconds. */
export function reply(app: AppInfo, port: number, path: string, age: number, pod: string, env: Record<string, string>, tcpOnly = false): Reply {
    if (!app.profile.ports.includes(port) || age < app.delay) return { ok: false, why: "refused" };
    if (tcpOnly) return { ok: true, status: 0, body: "" };
    if (app.hangAfter !== null && age >= app.hangAfter) return { ok: false, why: "timeout" };
    if (!app.profile.http) return { ok: false, why: "empty" };
    const clean = path.split("?")[0] || "/";
    let status = app.profile.paths[clean] ?? 404;
    const warming = age < app.delay + app.warmup;
    if (clean === "/ready" && status === 200 && (app.neverReady || warming)) status = 503;
    if (clean === "/" && status === 200 && app.warmup > 0 && warming) status = 503;
    if (status === 404) return { ok: true, status, body: `<html><h1>404 Not Found</h1> (${app.profile.name})` };
    if (status === 503) return { ok: true, status, body: "503 Service Unavailable: still warming up" };
    const g = app.profile.name === "demo-app" && env.GREETING ? ` · GREETING=${env.GREETING}` : "";
    return { ok: true, status, body: `[${app.profile.name}:${app.image.tag}] pod ${pod}${g}` };
}

/** Memory a running container uses, in MiB (the stress image eats what you ask it to). */
export function memoryUse(image: string, command: string[] = [], args: string[] = []): number {
    if (profileOf(image).role !== "stress") return profileOf(image).role === "shell" ? 2 : 24;
    const all = [...command, ...args];
    const i = all.indexOf("--vm-bytes");
    if (i < 0) return 8;
    const m = /^(\d+)([KMG]?)$/i.exec(all[i + 1] ?? "");
    if (!m) return 8;
    return Math.round((Number(m[1]) * ({ "": 1 / 1048576, K: 1 / 1024, M: 1, G: 1024 } as Record<string, number>)[m[2].toUpperCase()]));
}

/** For `stress --timeout N`: seconds until it ends. */
export function stressTimeout(command: string[] = [], args: string[] = []): number | null {
    const all = [...command, ...args];
    const i = all.indexOf("--timeout");
    return i >= 0 && !Number.isNaN(Number(all[i + 1])) ? Number(all[i + 1]) : null;
}
