// A tiny pretend browser (it keeps cookies) and the "probe" helpers the missions use to check a config
// by sending real requests through the simulated filter chain.

import type { App } from "./app";
import { Server, type Req, type Result } from "./engine";
import { tokenById } from "./tokens";

export type Send = { method?: string; path: string; headers?: Record<string, string>; form?: Record<string, string>; body?: string; https?: boolean; credentials?: boolean };

export class Browser {
    jar: Record<string, string> = {};
    last: Result | null = null;
    constructor(
        public server: Server,
        public app: App = server.app,
    ) {}

    clearCookies() {
        this.jar = {};
    }

    /** Another browser talking to the same server, for example an attacker using a stolen session id. */
    fork(cookies: Record<string, string> = {}): Browser {
        const b = new Browser(this.server);
        b.jar = { ...cookies };
        return b;
    }

    send(s: Send): Result {
        const [path, query] = s.path.split("?");
        const headers = { ...(s.headers ?? {}) };
        let body = s.body;
        if (s.form) {
            body = Object.entries(s.form)
                .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
                .join("&");
            headers["Content-Type"] = "application/x-www-form-urlencoded";
        }
        const req: Req = { method: s.method ?? "GET", path, query, headers, cookies: { ...this.jar }, body, https: s.https, credentials: s.credentials };
        const r = this.server.handle(req);
        for (const sc of r.resp.setCookies) {
            const [pair, ...attrs] = sc.split(";").map((x) => x.trim());
            const i = pair.indexOf("=");
            const name = pair.slice(0, i);
            const value = pair.slice(i + 1);
            if (attrs.some((a) => /^max-age=0$/i.test(a)) || value === "") delete this.jar[name];
            else this.jar[name] = value;
        }
        this.last = r;
        return r;
    }

    get(path: string, headers: Record<string, string> = {}) {
        return this.send({ path, headers: { Accept: "text/html", ...headers } });
    }

    /** The CSRF token this browser would put in a form or header. */
    csrf(): string | null {
        return this.server.csrfFor(this.jar);
    }

    /** Open the login page, read the hidden _csrf field, then post the form. Returns the answer to the POST. */
    login(user: string, password = "pw"): Result {
        const page = this.get("/login");
        const m = /name="_csrf"[^>]*value="([^"]+)"/.exec(page.resp.body);
        const form: Record<string, string> = { username: user, password };
        const token = this.csrf() ?? m?.[1];
        if (token) form["_csrf"] = token;
        const loginPath = this.app.chain.formLogin?.processingUrl ?? "/login";
        return this.send({ method: "POST", path: loginPath, form, headers: { Accept: "text/html" } });
    }
}

// ---------- probes ----------
export type Spec = {
    status?: number;
    location?: string | RegExp;
    header?: [string, string | RegExp];
    noHeader?: string;
    cookie?: string | RegExp;
    noCookie?: string | RegExp;
    body?: string | RegExp;
    browser?: "ok" | "blocked";
};
export type Who = { as?: string; pw?: string; basic?: [string, string]; token?: string };
export type Opt = Who & Omit<Send, "path"> & { accept?: string; csrf?: boolean; origin?: string; preflight?: { method: string; headers?: string } };
export type Check = { ok: boolean; detail: string };
export type Probe = { label: string; run: (b: Browser) => Check };
export type Outcome = { label: string; ok: boolean; detail: string; req: Req | null; result: Result | null };

const has = (v: string, want: string | RegExp) => (typeof want === "string" ? v === want : want.test(v));

export function compare(r: Result, spec: Spec): string[] {
    const bad: string[] = [];
    const hv = (n: string) => r.resp.headers.find(([k]) => k.toLowerCase() === n.toLowerCase())?.[1];
    if (spec.status !== undefined && r.resp.status !== spec.status) bad.push(`expected status ${spec.status}`);
    if (spec.location !== undefined) {
        const loc = hv("Location");
        if (loc === undefined || !has(loc, spec.location)) bad.push(`expected Location ${String(spec.location)}`);
    }
    if (spec.header) {
        const v = hv(spec.header[0]);
        if (v === undefined || !has(v, spec.header[1])) bad.push(`expected header ${spec.header[0]}: ${String(spec.header[1])}`);
    }
    if (spec.noHeader && hv(spec.noHeader) !== undefined) bad.push(`expected no ${spec.noHeader} header`);
    if (spec.cookie !== undefined && !r.resp.setCookies.some((c) => has(c, typeof spec.cookie === "string" ? new RegExp(`^${spec.cookie}=`) : spec.cookie!))) bad.push(`expected Set-Cookie ${String(spec.cookie)}`);
    if (spec.noCookie !== undefined && r.resp.setCookies.some((c) => has(c, typeof spec.noCookie === "string" ? new RegExp(`^${spec.noCookie}=`) : spec.noCookie!))) bad.push(`expected no Set-Cookie ${String(spec.noCookie)}`);
    if (spec.body !== undefined && !(typeof spec.body === "string" ? r.resp.body.includes(spec.body) : spec.body.test(r.resp.body))) bad.push(`expected body ${String(spec.body)}`);
    if (spec.browser) {
        const ok = r.browser?.ok === true;
        if ((spec.browser === "ok") !== ok) bad.push(`expected the browser to ${spec.browser === "ok" ? "allow" : "block"} it`);
    }
    return bad;
}

export const describe = (r: Result) => {
    const loc = r.resp.headers.find(([k]) => k === "Location")?.[1];
    return `${r.resp.status} ${r.resp.reason}${loc ? ` → ${loc}` : ""}`;
};

/** One request, optionally after logging in. */
export function req(label: string, path: string, spec: Spec, o: Opt = {}): Probe {
    return {
        label,
        run: (b) => {
            if (b.app.failure) return { ok: false, detail: "the app does not start" };
            if (o.as) {
                const lr = b.login(o.as, o.pw);
                const loc = lr.resp.headers.find(([k]) => k === "Location")?.[1] ?? "";
                if (lr.resp.status !== 302 || /error/.test(loc)) return { ok: false, detail: `could not log in as ${o.as}: ${describe(lr)}` };
            }
            const headers: Record<string, string> = { Accept: o.accept ?? (o.basic || o.token ? "application/json" : "text/html"), ...(o.headers ?? {}) };
            if (o.basic) headers["Authorization"] = `Basic ${btoa(`${o.basic[0]}:${o.basic[1]}`)}`;
            if (o.token) headers["Authorization"] = `Bearer ${tokenById(o.token)}`;
            if (o.origin) headers["Origin"] = o.origin;
            const method = o.method ?? (o.preflight ? "OPTIONS" : "GET");
            if (o.preflight) {
                headers["Access-Control-Request-Method"] = o.preflight.method;
                if (o.preflight.headers) headers["Access-Control-Request-Headers"] = o.preflight.headers;
            }
            const unsafe = !["GET", "HEAD", "OPTIONS", "TRACE"].includes(method);
            if (unsafe && o.csrf !== false) {
                const t = b.csrf();
                if (t) headers[b.app.chain.csrf.repo === "cookie" ? "X-XSRF-TOKEN" : "X-CSRF-TOKEN"] = t;
            }
            const r = b.send({ method, path, headers, form: o.form, body: o.body, https: o.https, credentials: o.credentials });
            const bad = compare(r, spec);
            return { ok: bad.length === 0, detail: bad.length ? `got ${describe(r)}; ${bad.join("; ")}` : `got ${describe(r)}` };
        },
    };
}

export const probe = (label: string, run: (b: Browser) => Check): Probe => ({ label, run });

export function runProbes(app: App, probes: Probe[]): Outcome[] {
    return probes.map((p) => {
        const b = new Browser(new Server(app));
        let check: Check;
        try {
            check = p.run(b);
        } catch (e) {
            check = { ok: false, detail: `error: ${(e as Error).message}` };
        }
        return { label: p.label, ok: check.ok, detail: check.detail, req: b.last?.req ?? null, result: b.last };
    });
}
