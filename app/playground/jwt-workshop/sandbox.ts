/* eslint-disable @typescript-eslint/no-explicit-any */
// The sandbox: a pretend browser (two tabs, localStorage, a cookie jar, BroadcastChannel, a fake clock) plus the simulated API server.
// Your src/auth.js and src/api.js REALLY RUN here, against mini-axios. In the page this file runs inside a Web Worker
// (sandbox.worker.ts), so your code can never touch the real page, real localStorage or real cookies. The tests import it directly.
//
// Limits you should know about (they are honest, not hidden):
//   - Only src/*.js files run. src/App.jsx is shown for context. JSX and TypeScript are not compiled.
//   - import/export is turned into plain functions by a small regex transform. Named exports are live (getters), named imports are copied
//     when the module loads, so export functions (getAccessToken()) instead of exporting a `let` variable and importing it elsewhere.
//   - The network is a queue: one request is handled at a time, in order. The server clock is the fake clock (move it with "wait").
//   - Request timings in the network log are simulated numbers, not real measurements.

import { createAxios, type AxiosStatic, type Cfg } from "./mini-axios";
import { API_ORIGIN, APP_ORIGIN, CDN_HOST, EVIL_ORIGIN, SIM_NOW } from "./consts";
import { ApiServer, ThirdParty, USERS, type HttpRequest, type HttpResponse, type ServerConfig, type SameSite, DEFAULT_CONFIG } from "./server";
import { decodeToken, encodeToken } from "./jwt";

export type TabId = "A" | "B";
export type Actor = "app" | "thief" | "evil" | "devtools";

export type NetEntry = {
    id: number;
    actor: Actor;
    tab: TabId | null;
    method: string;
    url: string;
    path: string;
    host: string;
    status: number;
    statusText: string;
    reqHeaders: Record<string, string>;
    reqBody: string | null;
    resHeaders: Record<string, string>;
    resBody: unknown;
    /** Names of the cookies the browser sent */
    cookiesSent: string[];
    /** What the server tried to set, as text, and whether the browser kept it */
    setCookie: { text: string; stored: boolean; why?: string }[];
    startedAt: number;
    ms: number;
    /** A note in plain English (what the browser did that JS cannot see) */
    note?: string;
};

export type Ui = { user: string | null; orders: { id: number; item: string; total: number }[] | null; banner: string | null; message: string | null; avatar: string | null; admin: string | null; xss: string[] | null };

export type TabView = {
    id: TabId;
    loaded: boolean;
    ui: Ui;
    /** What getAccessToken() returns, or null. undefined means auth.js has no getAccessToken. */
    memToken: string | null | undefined;
    /** What isLoggedIn() returns. undefined means auth.js has no isLoggedIn. */
    loggedIn: boolean | undefined;
    logs: string[];
    errors: string[];
    jsCookie: string;
    session: Record<string, string>;
};

export type JarView = { name: string; host: string; path: string; httpOnly: boolean; secure: boolean; sameSite: SameSite | null; value: string };

export type Snapshot = {
    files: Record<string, string>;
    now: number;
    net: NetEntry[];
    server: { cfg: ServerConfig; stats: ApiServer["stats"]; families: { id: string; revoked: boolean }[] };
    tabs: TabView[];
    localStorage: Record<string, string>;
    jar: JarView[];
    events: string[];
    cdnLeaks: number;
    thief: { cookie: string | null; access: string | null };
    stalled: boolean;
};

export type ActionName =
    | "login" | "orders" | "ordersX5" | "logout" | "reload" | "thirdParty" | "adminPage" | "wait" | "refreshNow"
    | "forgeAdmin" | "xss" | "stealAccess" | "replayAccess" | "stealCookie" | "thiefReplay" | "evilCsrf" | "revokeSession";
export type Action = { name: ActionName; tab?: TabId; arg?: number };

const EMAIL = "ada@example.com";
const PASSWORD = "correct-horse";
const MAX_REQUESTS_PER_ACTION = 40;
const JWT_LOOK = /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/;
const emptyUi = (): Ui => ({ user: null, orders: null, banner: null, message: null, avatar: null, admin: null, xss: null });

// ---------- ES module syntax to plain functions ----------

export function transformModule(src: string): { code: string; names: [string, string][] } {
    const names: [string, string][] = [];
    let n = 0;
    let code = src.replace(/^[ \t]*import\s+([^"';]+?)\s+from\s+["']([^"']+)["'][ \t]*;?/gm, (_m, clause: string, mod: string) => {
        const c = clause.trim();
        const m = JSON.stringify(mod);
        const named = (s: string) => s.replace(/\s+as\s+/g, ": ");
        let match: RegExpExecArray | null;
        if ((match = /^\*\s+as\s+(\w+)$/.exec(c))) return `const ${match[1]} = require(${m});`;
        if ((match = /^\{([\s\S]*)\}$/.exec(c))) return `const {${named(match[1])}} = require(${m});`;
        if ((match = /^(\w+)\s*,\s*\{([\s\S]*)\}$/.exec(c))) return `const __m${++n} = require(${m}); const ${match[1]} = __m${n}.default; const {${named(match[2])}} = __m${n};`;
        if ((match = /^(\w+)\s*,\s*\*\s+as\s+(\w+)$/.exec(c))) return `const ${match[2]} = require(${m}); const ${match[1]} = ${match[2]}.default;`;
        return `const ${c} = require(${m}).default;`;
    });
    code = code.replace(/^[ \t]*import\s+["']([^"']+)["'][ \t]*;?/gm, (_m, mod: string) => `require(${JSON.stringify(mod)});`);
    code = code.replace(/^export\s+default\s+(async\s+)?function\s*\*?\s*(\w+)/gm, (_m, a: string | undefined, name: string) => {
        names.push(["default", name]);
        return `${a ?? ""}function ${name}`;
    });
    code = code.replace(/^export\s+default\s+/gm, "exports.default = ");
    code = code.replace(/^export\s+(?:async\s+)?(?:function\s*\*?|const|let|var|class)\s+(\w+)/gm, (m, name: string) => {
        names.push([name, name]);
        return m.replace(/^export\s+/, "");
    });
    code = code.replace(/^export\s*\{([^}]*)\}\s*;?/gm, (_m, list: string) => {
        for (const part of list.split(",")) {
            const [local, as] = part.trim().split(/\s+as\s+/);
            if (local) names.push([as ?? local, local]);
        }
        return "";
    });
    return { code, names };
}

// ---------- storage, cookies, channels ----------

class MemStore {
    map = new Map<string, string>();
    onChange?: (key: string | null, value: string | null) => void;
    api() {
        const target = {
            getItem: (k: string) => (this.map.has(String(k)) ? this.map.get(String(k))! : null),
            setItem: (k: string, v: unknown) => {
                this.map.set(String(k), String(v));
                this.onChange?.(String(k), String(v));
            },
            removeItem: (k: string) => {
                this.map.delete(String(k));
                this.onChange?.(String(k), null);
            },
            clear: () => {
                this.map.clear();
                this.onChange?.(null, null);
            },
            key: (i: number) => [...this.map.keys()][i] ?? null,
        };
        return new Proxy(target as Record<string, any>, {
            get: (t, p) => {
                if (p === "length") return this.map.size;
                if (typeof p === "string" && p in t) return t[p];
                return typeof p === "string" && this.map.has(p) ? this.map.get(p) : undefined;
            },
            set: (_t, p, v) => {
                if (typeof p === "string") target.setItem(p, v);
                return true;
            },
            deleteProperty: (_t, p) => {
                if (typeof p === "string") target.removeItem(p);
                return true;
            },
            ownKeys: () => [...this.map.keys()],
            getOwnPropertyDescriptor: (_t, p) => (typeof p === "string" && this.map.has(p) ? { enumerable: true, configurable: true, value: this.map.get(p) } : undefined),
        });
    }
    dump(): Record<string, string> {
        return Object.fromEntries(this.map);
    }
}

type JarCookie = { name: string; value: string; host: string; path: string; httpOnly: boolean; secure: boolean; sameSite: SameSite | null };

class Tab {
    modules = new Map<string, any>();
    win: Record<string, any> = {};
    session = new MemStore();
    ui: Ui = emptyUi();
    logs: string[] = [];
    errors: string[] = [];
    channels = new Set<{ name: string; self: any }>();
    listeners: Record<string, ((e: any) => void)[]> = {};
    loaded = false;
    axios: AxiosStatic | null = null;
    constructor(public id: TabId) {}
}

// ---------- the sandbox ----------

export class Sandbox {
    files: Record<string, string>;
    cfg: ServerConfig;
    clockMs = SIM_NOW * 1000;
    server: ApiServer;
    cdn = new ThirdParty();
    jar = new Map<string, JarCookie>();
    local = new MemStore();
    tabs: Record<TabId, Tab> = { A: new Tab("A"), B: new Tab("B") };
    net: NetEntry[] = [];
    events: string[] = [];
    thief: { cookie: string | null; access: string | null } = { cookie: null, access: null };
    private seq = 0;
    private queue: Promise<unknown> = Promise.resolve();
    private budget = 0;
    private stalled = false;

    constructor(files: Record<string, string>, cfg: Partial<ServerConfig> = {}) {
        this.files = { ...files };
        this.cfg = { ...DEFAULT_CONFIG, ...cfg };
        this.server = new ApiServer(() => this.nowSec(), this.cfg);
        this.server.cfg = this.cfg;
        this.local.onChange = (key, value) => this.broadcastStorage(this.activeTab, key, value);
        this.boot("A");
    }

    private activeTab: TabId = "A";
    nowSec() {
        return Math.floor(this.clockMs / 1000);
    }
    private ev(name: string, detail?: string) {
        this.events.push(detail === undefined ? name : `${name}:${detail}`);
    }
    setConfig(patch: Partial<ServerConfig>) {
        Object.assign(this.cfg, patch);
    }

    // ----- the tab: loading modules -----
    private boot(id: TabId) {
        const tab = this.tabs[id];
        tab.channels.clear();
        tab.modules.clear();
        tab.win = {};
        tab.listeners = {};
        tab.errors = [];
        tab.ui = emptyUi();
        tab.axios = createAxios((config) => this.adapter(tab, config));
        tab.loaded = true;
        for (const p of ["src/auth.js", "src/api.js"]) {
            try {
                this.load(tab, p);
            } catch (e) {
                tab.errors.push(`${p}: ${String((e as Error).message ?? e)}`);
            }
        }
    }

    private resolve(from: string, spec: string): string | null {
        const base = from.split("/").slice(0, -1);
        const parts = spec.split("/");
        const out = [...base];
        for (const p of parts) {
            if (p === "." || p === "") continue;
            if (p === "..") out.pop();
            else out.push(p);
        }
        const path = out.join("/");
        for (const cand of [path, `${path}.js`, `${path}.mjs`, `${path}/index.js`]) if (this.files[cand] !== undefined && /\.m?js$/.test(cand)) return cand;
        return null;
    }

    private load(tab: Tab, path: string): any {
        const cached = tab.modules.get(path);
        if (cached) return cached.exports;
        const src = this.files[path];
        if (src === undefined) throw new Error(`File ${path} does not exist.`);
        const mod = { exports: {} as Record<string, any> };
        tab.modules.set(path, mod);
        const { code, names } = transformModule(src);
        const head = names.map(([ex, local]) => `Object.defineProperty(exports, ${JSON.stringify(ex)}, { enumerable: true, get: () => ${local} });`).join("\n");
        const require = (spec: string) => this.requireFor(tab, path, spec);
        const win = this.windowFor(tab);
        const console_ = {
            log: (...a: unknown[]) => this.log(tab, a),
            info: (...a: unknown[]) => this.log(tab, a),
            warn: (...a: unknown[]) => this.log(tab, ["warn:", ...a]),
            error: (...a: unknown[]) => this.log(tab, ["error:", ...a]),
        };
        // eslint-disable-next-line @typescript-eslint/no-this-alias -- SimDate is a class defined inside this method and needs the outer `this`
        const sim = this;
        class SimDate extends Date {
            constructor(...args: any[]) {
                if (args.length === 0) super(sim.clockMs);
                else super(...(args as [any]));
            }
            static now() {
                return sim.clockMs;
            }
        }
        const doc = {
            get cookie() {
                return sim.jsCookie();
            },
            set cookie(v: string) {
                sim.setJsCookie(String(v));
            },
        };
        let fn: (...a: any[]) => void;
        try {
            fn = new Function("exports", "require", "module", "console", "localStorage", "sessionStorage", "document", "window", "globalThis", "self", "BroadcastChannel", "Date", "fetch", "XMLHttpRequest", "process", `"use strict";\n${head}\n${code}`) as any;
        } catch (e) {
            tab.modules.delete(path);
            throw e;
        }
        const BC = this.channelClass(tab);
        try {
            fn(mod.exports, require, mod, console_, this.storageFor(tab, this.local), tab.session.api(), doc, win, win, win, BC, SimDate, undefined, undefined, undefined);
        } catch (e) {
            tab.modules.delete(path);
            throw e;
        }
        return mod.exports;
    }

    private requireFor(tab: Tab, from: string, spec: string): any {
        if (spec === "axios") {
            const a = tab.axios!;
            return { default: a, create: a.create, AxiosError: a.AxiosError, isAxiosError: a.isAxiosError };
        }
        if (spec.startsWith(".")) {
            const p = this.resolve(from, spec);
            if (!p) throw new Error(`Cannot find module '${spec}' from '${from}'`);
            return this.load(tab, p);
        }
        throw new Error(`Cannot find module '${spec}'. This sandbox only runs src/*.js with axios. (React code such as App.jsx is shown for reading.)`);
    }

    private storageFor(_tab: Tab, store: MemStore) {
        return store.api();
    }

    private windowFor(tab: Tab) {
        const w = tab.win;
        if (!w.__ready) {
            Object.defineProperty(w, "__ready", { value: true, enumerable: false });
            w.location = { origin: APP_ORIGIN, href: `${APP_ORIGIN}/`, hostname: "app.example.com" };
            w.addEventListener = (type: string, fn: (e: any) => void) => {
                (tab.listeners[type] ??= []).push(fn);
            };
            w.removeEventListener = (type: string, fn: (e: any) => void) => {
                tab.listeners[type] = (tab.listeners[type] ?? []).filter((f) => f !== fn);
            };
            w.dispatchEvent = () => true;
            Object.defineProperty(w, "localStorage", { value: this.local.api(), enumerable: false });
            Object.defineProperty(w, "sessionStorage", { value: tab.session.api(), enumerable: false });
        }
        return w;
    }

    private channelClass(tab: Tab) {
        // eslint-disable-next-line @typescript-eslint/no-this-alias -- the BroadcastChannel class defined here needs the outer `this`
        const sim = this;
        return class BroadcastChannel {
            onmessage: ((e: { data: unknown }) => void) | null = null;
            private handlers: ((e: { data: unknown }) => void)[] = [];
            constructor(public name: string) {
                tab.channels.add({ name, self: this });
            }
            postMessage(data: unknown) {
                for (const t of [sim.tabs.A, sim.tabs.B]) {
                    if (!t.loaded) continue;
                    for (const ch of t.channels) {
                        if (ch.name !== this.name || ch.self === this) continue;
                        queueMicrotask(() => {
                            ch.self.onmessage?.({ data });
                            for (const h of ch.self.handlers) h({ data });
                        });
                    }
                }
            }
            addEventListener(type: string, fn: (e: { data: unknown }) => void) {
                if (type === "message") this.handlers.push(fn);
            }
            close() {
                for (const c of tab.channels) if (c.self === this) tab.channels.delete(c);
            }
        };
    }

    private broadcastStorage(from: TabId, key: string | null, value: string | null) {
        for (const id of ["A", "B"] as TabId[]) {
            if (id === from || !this.tabs[id].loaded) continue;
            for (const fn of this.tabs[id].listeners["storage"] ?? []) queueMicrotask(() => fn({ key, newValue: value }));
        }
    }

    private log(tab: Tab, args: unknown[]) {
        const text = args.map((a) => (typeof a === "string" ? a : a instanceof Error ? a.message : JSON.stringify(a))).join(" ");
        tab.logs = [...tab.logs, text].slice(-40);
    }

    // ----- cookies -----
    private jsCookie(): string {
        return [...this.jar.values()].filter((c) => !c.httpOnly && c.host === "app.example.com" && c.path === "/").map((c) => `${c.name}=${c.value}`).join("; ");
    }
    private setJsCookie(text: string) {
        const [pair, ...attrs] = text.split(";").map((s) => s.trim());
        const eq = pair.indexOf("=");
        if (eq < 1) return;
        const name = pair.slice(0, eq);
        const value = pair.slice(eq + 1);
        const old = this.jar.get(`app.example.com/|${name}`);
        if (old?.httpOnly) return; // JS cannot overwrite an httpOnly cookie
        const expired = attrs.some((a) => /^max-age=0$/i.test(a));
        if (expired) this.jar.delete(`app.example.com/|${name}`);
        else this.jar.set(`app.example.com/|${name}`, { name, value, host: "app.example.com", path: "/", httpOnly: false, secure: attrs.some((a) => /^secure$/i.test(a)), sameSite: null });
    }
    private cookiesFor(host: string, path: string, opts: { credentialed: boolean; crossSite: boolean }) {
        const sent: Record<string, string> = {};
        let blockedBySameSite = false;
        let blockedByCredentials = false;
        for (const c of this.jar.values()) {
            if (c.host !== host) continue;
            if (!(path === c.path || path.startsWith(c.path.endsWith("/") ? c.path : `${c.path}/`))) continue;
            if (!opts.credentialed) {
                blockedByCredentials = true;
                continue;
            }
            if (opts.crossSite && c.sameSite !== "None") {
                blockedBySameSite = true;
                continue;
            }
            sent[c.name] = c.value;
        }
        return { sent, blockedBySameSite, blockedByCredentials };
    }

    // ----- the network -----
    private enqueue<T>(fn: () => Promise<T>): Promise<T> {
        const p = this.queue.then(fn);
        this.queue = p.catch(() => undefined);
        return p;
    }

    private async exchange(o: {
        actor: Actor;
        tab: TabId | null;
        method: string;
        url: string;
        headers: Record<string, string>;
        body: string | null;
        /** Does the request carry cookies? (withCredentials, credentials: "include") */
        credentialed: boolean;
        /** Is the page that sends it on a different site than the API? */
        crossSite: boolean;
        origin: string | null;
        /** A script (curl) has no cookie jar: it sends exactly this cookie */
        rawCookie?: string | null;
    }): Promise<NetEntry> {
        const u = new URL(o.url);
        const entry: NetEntry = {
            id: ++this.seq, actor: o.actor, tab: o.tab, method: o.method.toUpperCase(), url: o.url, path: u.pathname + u.search, host: u.host, status: 0, statusText: "",
            reqHeaders: { ...o.headers }, reqBody: o.body, resHeaders: {}, resBody: null, cookiesSent: [], setCookie: [], startedAt: this.clockMs, ms: 0,
        };
        this.net = [...this.net, entry].slice(-300);
        if (++this.budget > MAX_REQUESTS_PER_ACTION) {
            if (!this.stalled) this.ev("loop", "too many requests");
            this.stalled = true;
            entry.note = "Stopped by the sandbox: more than 40 requests in one click. This looks like an infinite loop.";
            throw Object.assign(new Error("loop"), { loop: true });
        }
        const isApi = u.origin === API_ORIGIN;
        if (!isApi && u.host !== CDN_HOST) {
            entry.note = `No server answers at ${u.host}.`;
            entry.ms = 5;
            this.clockMs += 5;
            throw Object.assign(new Error("Network Error"), { network: true });
        }
        if (o.origin) entry.reqHeaders["Origin"] = o.origin;
        let cookies: Record<string, string> = {};
        if (isApi) {
            if (o.rawCookie !== undefined) {
                if (o.rawCookie) cookies = { refresh_token: o.rawCookie };
            } else {
                const r = this.cookiesFor(u.hostname, u.pathname, { credentialed: o.credentialed, crossSite: o.crossSite });
                cookies = r.sent;
                if (r.blockedBySameSite) entry.note = "The browser did not send the refresh cookie: it is SameSite=" + (this.cfg.sameSite) + " and this request comes from another site.";
                else if (r.blockedByCredentials) entry.note = "The browser did not send the cookie: the request has no withCredentials: true.";
            }
            entry.cookiesSent = Object.keys(cookies);
            if (entry.cookiesSent.length) entry.reqHeaders["Cookie"] = entry.cookiesSent.map((k) => `${k}=${cookies[k]}`).join("; ");
        }
        const lower: Record<string, string> = {};
        for (const k of Object.keys(entry.reqHeaders)) lower[k.toLowerCase()] = entry.reqHeaders[k];
        let body: unknown = o.body;
        if (typeof body === "string") {
            try {
                body = JSON.parse(body);
            } catch {
                /* keep the text */
            }
        }
        const req: HttpRequest = { method: o.method, path: u.pathname, headers: lower, body, cookies, origin: lower["origin"] };
        const res: HttpResponse = await this.enqueue(async () => (isApi ? this.server.handle(req) : this.cdn.handle(req)));
        const ms = (isApi ? (u.pathname === "/auth/login" ? 120 : u.pathname.startsWith("/auth") ? 70 : 40) : 90) + (this.seq % 7) * 3;
        entry.ms = ms;
        this.clockMs += ms;
        entry.status = res.status;
        entry.statusText = res.statusText;
        entry.resHeaders = { ...res.headers };
        entry.resBody = res.body;
        if (isApi && o.origin === APP_ORIGIN) {
            entry.resHeaders["access-control-allow-origin"] = APP_ORIGIN;
            entry.resHeaders["access-control-allow-credentials"] = "true";
        }
        for (const c of res.setCookies) {
            const text = `${c.name}=${c.value || ""}; ${c.maxAge === 0 ? "Max-Age=0; " : ""}Path=${c.path}; ${c.httpOnly ? "HttpOnly; " : ""}${c.secure ? "Secure; " : ""}SameSite=${c.sameSite}`;
            const key = `${u.hostname}${c.path}|${c.name}`;
            if (o.rawCookie !== undefined) {
                entry.setCookie.push({ text, stored: false, why: "A script has no cookie jar" });
            } else if (!o.credentialed) {
                entry.setCookie.push({ text, stored: false, why: "The browser ignored it: the request had no withCredentials: true" });
                this.ev("cookie-ignored");
            } else {
                if (c.maxAge === 0) this.jar.delete(key);
                else this.jar.set(key, { name: c.name, value: c.value, host: u.hostname, path: c.path, httpOnly: c.httpOnly, secure: c.secure, sameSite: c.sameSite });
                entry.setCookie.push({ text, stored: true });
            }
        }
        return entry;
    }

    /** The adapter behind axios in one tab: what the browser's XMLHttpRequest does. */
    private async adapter(tab: Tab, config: Cfg) {
        const url = this.fullUrl(config);
        const headers: Record<string, string> = config.headers && typeof config.headers.toJSON === "function" ? config.headers.toJSON() : { ...(config.headers ?? {}) };
        let entry: NetEntry;
        try {
            entry = await this.exchange({
                actor: "app", tab: tab.id, method: config.method ?? "get", url, headers, body: typeof config.data === "string" ? config.data : null,
                credentialed: config.withCredentials === true, crossSite: false, origin: APP_ORIGIN,
            });
        } catch (e) {
            if ((e as any).loop || (e as any).network) throw new (tab.axios!.AxiosError)("Network Error", "ERR_NETWORK", config, {});
            throw e;
        }
        return { status: entry.status, statusText: entry.statusText, headers: entry.resHeaders, data: entry.resBody };
    }

    private fullUrl(config: Cfg): string {
        const u: string = config.url ?? "";
        const abs = /^([a-z][a-z\d+\-.]*:)?\/\//i.test(u);
        const full = config.baseURL && !abs ? config.baseURL.replace(/\/+$/, "") + "/" + u.replace(/^\/+/, "") : u;
        return full.startsWith("/") ? APP_ORIGIN + full : full;
    }

    // ----- the page: what the buttons do -----
    private modOf(tab: Tab) {
        const auth = tab.modules.get("src/auth.js")?.exports ?? {};
        const apiMod = tab.modules.get("src/api.js")?.exports ?? {};
        const api = apiMod.api ?? apiMod.default;
        return { auth, api };
    }
    private need(fn: unknown, name: string) {
        if (typeof fn !== "function") throw new Error(`${name} is missing. Export it from your code.`);
        return fn as (...a: any[]) => any;
    }
    private describe(e: unknown): string {
        const err = e as any;
        if (err?.response?.status) return `${err.response.status} ${err.response.data?.error ?? ""}`.trim();
        return String(err?.message ?? err);
    }

    async run(action: Action): Promise<void> {
        const tab = this.tabs[action.tab ?? "A"];
        this.activeTab = tab.id;
        this.budget = 0;
        const { name } = action;
        if (name === "wait") {
            this.clockMs += (action.arg ?? 60) * 1000;
            this.ev("wait", String(action.arg ?? 60));
            return;
        }
        if (name === "revokeSession") {
            this.server.revokeUser(USERS[0].id);
            this.ev("session-revoked");
            return;
        }
        if (name === "reload") {
            this.boot(tab.id);
            this.ev(`reload:${tab.id}`);
            try {
                const { auth } = this.modOf(tab);
                if (typeof auth.restoreSession === "function") await auth.restoreSession();
                if (this.hasToken(tab)) {
                    const { api } = this.modOf(tab);
                    const me = await api.get("/me");
                    tab.ui.user = me.data.name;
                    this.ev(`restored:${tab.id}`);
                }
            } catch (e) {
                tab.ui.message = `Restore failed: ${this.describe(e)}`;
                tab.errors.push(String((e as Error).message ?? e));
            }
            await this.settle();
            return;
        }
        if (!tab.loaded) {
            tab.errors.push(`Tab ${tab.id} is closed. Open it first (reload).`);
            return;
        }
        try {
            await this.perform(tab, action);
        } catch (e) {
            if ((e as any)?.loop) tab.ui.message = "Stopped: too many requests (an infinite loop?)";
            else {
                tab.ui.message = `Your code threw: ${this.describe(e)}`;
                if (!(e as any)?.isAxiosError) tab.errors.push(String((e as Error).message ?? e));
            }
        }
        await this.settle();
    }

    async runAll(actions: Action[]) {
        for (const a of actions) await this.run(a);
    }

    private async settle() {
        for (let i = 0; i < 5; i++) await Promise.resolve();
    }

    private hasToken(tab: Tab): boolean {
        const { auth } = this.modOf(tab);
        try {
            if (typeof auth.getAccessToken === "function") return !!auth.getAccessToken();
            if (typeof auth.isLoggedIn === "function") return !!auth.isLoggedIn();
        } catch {
            /* ignore */
        }
        return false;
    }

    private async perform(tab: Tab, action: Action) {
        const { auth, api } = this.modOf(tab);
        const ui = tab.ui;
        const needApi = () => {
            if (!api || typeof api.get !== "function") throw new Error('src/api.js must export an axios instance as "api" (or as the default export).');
            return api as AxiosStatic;
        };
        switch (action.name) {
            case "login": {
                ui.message = null;
                ui.banner = null;
                this.ev(`login:${tab.id}`);
                await this.need(auth.login, "login()")(EMAIL, PASSWORD);
                try {
                    const me = await needApi().get("/me");
                    ui.user = me.data.name;
                } catch (e) {
                    ui.message = `Logged in, but GET /me failed: ${this.describe(e)}`;
                }
                return;
            }
            case "orders": {
                ui.message = null;
                try {
                    const r = await needApi().get("/orders");
                    ui.orders = r.data;
                    ui.banner = null;
                    this.ev("orders-ok");
                } catch (e) {
                    ui.orders = null;
                    ui.message = `Orders failed: ${this.describe(e)}`;
                    if ((e as any)?.response?.status === 401) {
                        ui.banner = "Session expired. Please log in again.";
                        this.ev("banner");
                    }
                }
                return;
            }
            case "ordersX5": {
                ui.message = null;
                const a = needApi();
                const results = await Promise.allSettled([1, 2, 3, 4, 5].map(() => a.get("/orders")));
                const ok = results.filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<any>[];
                this.ev("orders5", `${ok.length}`);
                if (ok.length) ui.orders = ok[0].value.data;
                if (ok.length < 5) {
                    ui.message = `${5 - ok.length} of 5 requests failed.`;
                    if (results.some((r) => r.status === "rejected" && (r.reason as any)?.response?.status === 401)) ui.banner = "Session expired. Please log in again.";
                } else ui.banner = null;
                return;
            }
            case "logout": {
                await this.need(auth.logout, "logout()")();
                ui.user = null;
                ui.orders = null;
                ui.banner = null;
                ui.admin = null;
                ui.message = null;
                this.ev(`logout:${tab.id}`);
                return;
            }
            case "refreshNow": {
                ui.message = null;
                await this.need(auth.refresh, "refresh()")();
                ui.message = "Token refreshed.";
                this.ev("refresh-now");
                return;
            }
            case "thirdParty": {
                ui.message = null;
                try {
                    const r = await needApi().get(`https://${CDN_HOST}/avatar.json`);
                    ui.avatar = r.data.avatar;
                    this.ev("avatar-ok");
                } catch (e) {
                    ui.message = `Avatar failed: ${this.describe(e)}`;
                }
                return;
            }
            case "adminPage": {
                ui.message = null;
                try {
                    const r = await needApi().get("/admin/stats");
                    ui.admin = `${r.data.users} users`;
                    this.ev("admin-ok");
                } catch (e) {
                    ui.admin = null;
                    const s = (e as any)?.response?.status;
                    ui.message = `Admin page: the server said ${s ?? "no"}.`;
                    if (s === 403) this.ev("admin:forbidden");
                    if (s === 401) this.ev("admin:unauthorized");
                }
                return;
            }
            case "forgeAdmin": {
                // Someone edits the token in DevTools: role -> admin. The signature part stays the old one.
                const token = typeof auth.getAccessToken === "function" ? auth.getAccessToken() : null;
                if (!token) {
                    ui.message = "Nothing to forge: log in first.";
                    this.ev("forge:no-token");
                    return;
                }
                const d = decodeToken(token);
                if (!d.ok) return;
                const forged = encodeToken(d.header, { ...d.payload, role: "admin" }, d.signature);
                const none = encodeToken({ ...d.header, alg: "none" }, { ...d.payload, role: "admin" }, "");
                const results: number[] = [];
                for (const t of [forged, none]) {
                    const e = await this.exchange({ actor: "devtools", tab: tab.id, method: "GET", url: `${API_ORIGIN}/admin/stats`, headers: { Authorization: `Bearer ${t}` }, body: null, credentialed: false, crossSite: false, origin: APP_ORIGIN });
                    results.push(e.status);
                }
                ui.message = results.every((s) => s === 401) ? "Forged tokens: the server said 401 to both." : "A forged token WORKED. The server is broken!";
                this.ev(results.every((s) => s === 401) ? "forge:rejected" : "forge:ACCEPTED");
                return;
            }
            case "xss": {
                const found: string[] = [];
                const look = (where: string, k: string, v: unknown) => {
                    if (typeof v === "string" && (JWT_LOOK.test(v) || /^rt_/.test(v) || /(^|[^\w])eyJ[\w-]+\.[\w-]+\.[\w-]*/.test(v))) found.push(`${where}["${k}"] = ${v.slice(0, 28)}…`);
                };
                for (const [k, v] of this.local.map) look("localStorage", k, v);
                for (const [k, v] of tab.session.map) look("sessionStorage", k, v);
                for (const pair of this.jsCookie().split("; ").filter(Boolean)) {
                    const eq = pair.indexOf("=");
                    look("document.cookie", pair.slice(0, eq), pair.slice(eq + 1));
                }
                for (const k of Object.keys(tab.win)) look("window", k, tab.win[k]);
                ui.xss = found;
                ui.message = found.length ? `💥 The injected script stole ${found.length} token${found.length > 1 ? "s" : ""}.` : "💥 The injected script ran and found no token to steal. (It can still call your API while the page is open.)";
                this.ev("xss:ran");
                this.ev("xss:stolen", String(found.length));
                return;
            }
            case "stealAccess": {
                this.thief.access = typeof auth.getAccessToken === "function" ? auth.getAccessToken() : null;
                this.ev("steal-access", this.thief.access ? "got-one" : "none");
                return;
            }
            case "replayAccess": {
                if (!this.thief.access) {
                    this.ev("thief-access", "none");
                    return;
                }
                const e = await this.exchange({ actor: "thief", tab: null, method: "GET", url: `${API_ORIGIN}/orders`, headers: { Authorization: `Bearer ${this.thief.access}` }, body: null, credentialed: false, crossSite: true, origin: null, rawCookie: null });
                this.ev("thief-access", e.status === 200 ? "ok" : "rejected");
                return;
            }
            case "stealCookie": {
                const c = [...this.jar.values()].find((x) => x.name === "refresh_token");
                this.thief.cookie = c ? c.value : null;
                this.ev("steal-cookie", c ? "got-one" : "none");
                return;
            }
            case "thiefReplay": {
                if (!this.thief.cookie) {
                    this.ev("thief-replay", "no-cookie");
                    return;
                }
                const e = await this.exchange({ actor: "thief", tab: null, method: "POST", url: `${API_ORIGIN}/auth/refresh`, headers: { Origin: APP_ORIGIN }, body: null, credentialed: false, crossSite: true, origin: null, rawCookie: this.thief.cookie });
                if (e.status === 200) {
                    const body = e.resBody as { accessToken: string };
                    this.thief.access = body.accessToken;
                    const m = e.setCookie.length ? /refresh_token=([^;]+)/.exec(e.setCookie[0].text) : null;
                    if (m) this.thief.cookie = m[1];
                    this.ev("thief-replay", "ok");
                } else this.ev("thief-replay", String((e.resBody as { error?: string })?.error ?? e.status));
                return;
            }
            case "evilCsrf": {
                // A page on another site makes the victim's browser call our refresh endpoint.
                const e = await this.exchange({ actor: "evil", tab: null, method: "POST", url: `${API_ORIGIN}/auth/refresh`, headers: {}, body: null, credentialed: true, crossSite: true, origin: EVIL_ORIGIN });
                if (e.status === 200) {
                    e.note = "The server accepted a refresh request that came from evil.example.net.";
                    this.ev("evil", "accepted");
                } else if (e.status === 403) this.ev("evil", "blocked-origin");
                else if (e.cookiesSent.length === 0) this.ev("evil", "blocked-cookie");
                else this.ev("evil", "blocked-other");
                return;
            }
        }
    }

    // ----- reading the state -----
    private readToken(tab: Tab): { mem: string | null | undefined; loggedIn: boolean | undefined } {
        const { auth } = this.modOf(tab);
        let mem: string | null | undefined;
        let loggedIn: boolean | undefined;
        try {
            if (typeof auth.getAccessToken === "function") mem = auth.getAccessToken() ?? null;
        } catch {
            mem = undefined;
        }
        try {
            if (typeof auth.isLoggedIn === "function") loggedIn = !!auth.isLoggedIn();
        } catch {
            loggedIn = undefined;
        }
        return { mem, loggedIn };
    }

    async setFile(name: string, text: string) {
        this.files[name] = text;
        for (const id of ["A", "B"] as TabId[]) if (this.tabs[id].loaded) this.boot(id);
        for (const id of ["A", "B"] as TabId[]) {
            if (!this.tabs[id].loaded) continue;
            const tab = this.tabs[id];
            try {
                const { auth } = this.modOf(tab);
                if (typeof auth.restoreSession === "function") await auth.restoreSession();
            } catch {
                /* a broken file is reported through tab.errors already */
            }
        }
    }

    snapshot(): Snapshot {
        return {
            files: { ...this.files },
            now: this.nowSec(),
            net: this.net.map((e) => ({ ...e })),
            server: { cfg: { ...this.cfg }, stats: { ...this.server.stats }, families: [...this.server.families].map(([id, f]) => ({ id, revoked: f.revoked })) },
            tabs: (["A", "B"] as TabId[]).map((id) => {
                const t = this.tabs[id];
                const { mem, loggedIn } = t.loaded ? this.readToken(t) : { mem: null, loggedIn: undefined };
                return { id, loaded: t.loaded, ui: { ...t.ui, orders: t.ui.orders ? [...t.ui.orders] : null, xss: t.ui.xss ? [...t.ui.xss] : null }, memToken: mem, loggedIn, logs: [...t.logs], errors: [...t.errors], jsCookie: this.jsCookie(), session: t.session.dump() };
            }),
            localStorage: this.local.dump(),
            jar: [...this.jar.values()].map((c) => ({ ...c })),
            events: [...this.events],
            cdnLeaks: this.cdn.leaks,
            thief: { ...this.thief },
            stalled: this.stalled,
        };
    }
}
