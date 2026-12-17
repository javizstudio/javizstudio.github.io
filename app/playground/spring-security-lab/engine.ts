// The simulated Spring Security filter chain. Give it a built App (app.ts) and an HTTP request; it walks the filters
// in Spring Security's real order, records what each one did, and returns the response.
// It is a teaching model of Spring Security 6: it keeps the rules that matter for the missions and leaves out the rest.

import { antMatch, type App, type Auth0, type CorsCfg, type Rule } from "./app";
import { EncoderError, matches } from "./crypto-sim";
import { evalSpel, SpelError } from "./spel";
import { checkJwt } from "./tokens";

export type Req = { method: string; path: string; query?: string; headers: Record<string, string>; cookies: Record<string, string>; body?: string; https?: boolean; credentials?: boolean };
export type Resp = { status: number; reason: string; headers: [string, string][]; setCookies: string[]; body: string };
export type StepState = "pass" | "act" | "stop" | "off" | "unreached";
export type Step = { filter: string; state: StepState; note: string };
export type Auth = Auth0;
export type BrowserNote = { kind: "preflight" | "request"; ok: boolean; text: string };
export type Result = { req: Req; steps: Step[]; resp: Resp; auth: Auth | null; stoppedAt: string | null; explain: string; browser: BrowserNote | null; down: boolean };

export const FILTERS = [
    "SecurityContextHolderFilter",
    "HeaderWriterFilter",
    "CorsFilter",
    "CsrfFilter",
    "LogoutFilter",
    "UsernamePasswordAuthenticationFilter",
    "DefaultLoginPageGeneratingFilter",
    "ConcurrentSessionFilter",
    "BearerTokenAuthenticationFilter",
    "BasicAuthenticationFilter",
    "RequestCacheAwareFilter",
    "AnonymousAuthenticationFilter",
    "SessionManagementFilter",
    "ExceptionTranslationFilter",
    "AuthorizationFilter",
    "Controller",
] as const;
export type FilterName = (typeof FILTERS)[number];

export const HOST = "localhost:8080";
const STATUS: Record<number, string> = { 200: "OK", 302: "Found", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 500: "Internal Server Error" };
const TIMESTAMP = "2027-01-15T08:00:00.000+00:00";
const SAFE = new Set(["GET", "HEAD", "TRACE", "OPTIONS"]);

type SessionData = { id: string; context: Auth | null; csrf: string | null; saved: string | null; expired: boolean };

function hex(seed: string, n: number): string {
    let h = 2166136261;
    let out = "";
    let i = 0;
    while (out.length < n) {
        const s = `${seed}:${i++}`;
        for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619);
        out += (h >>> 0).toString(16).padStart(8, "0");
    }
    return out.slice(0, n);
}
const tokenText = (seed: string) => `${hex(seed + "a", 8)}-${hex(seed + "b", 4)}-${hex(seed + "c", 4)}-${hex(seed + "d", 4)}-${hex(seed + "e", 12)}`;

const jsonError = (status: number, path: string, message?: string) => JSON.stringify({ timestamp: TIMESTAMP, status, error: STATUS[status] ?? "Error", ...(message ? { message } : {}), path });

export function parseForm(body: string | undefined): Record<string, string> {
    const out: Record<string, string> = {};
    if (!body) return out;
    for (const part of body.split("&")) {
        if (!part) continue;
        const i = part.indexOf("=");
        const dec = (s: string) => {
            try {
                return decodeURIComponent(s.replace(/\+/g, " "));
            } catch {
                return s;
            }
        };
        out[dec(i < 0 ? part : part.slice(0, i))] = i < 0 ? "" : dec(part.slice(i + 1));
    }
    return out;
}

function originAllowed(cfg: CorsCfg, origin: string): string | null {
    const o = origin.replace(/\/$/, "");
    for (const a of cfg.origins) {
        if (a === "*") return cfg.credentials ? null : "*";
        if (a.replace(/\/$/, "") === o) return origin;
    }
    for (const p of cfg.originPatterns) {
        const rx = new RegExp("^" + p.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");
        if (rx.test(o)) return origin;
    }
    return null;
}

export class Server {
    sessions = new Map<string, SessionData>();
    private counter = 0;
    constructor(public app: App) {}

    private newSessionId() {
        return hex(`session-${this.counter++}`, 32).toUpperCase();
    }
    private newToken() {
        return tokenText(`csrf-${this.counter++}`);
    }

    /** The CSRF token a page would carry for this session (a real app puts it in a form or a meta tag). */
    csrfFor(cookies: Record<string, string>): string | null {
        if (this.app.chain.csrf.repo === "cookie") return cookies["XSRF-TOKEN"] ?? null;
        const s = this.sessions.get(cookies["JSESSIONID"] ?? "");
        return s?.csrf ?? null;
    }

    handle(raw: Req): Result {
        const app = this.app;
        const chain = app.chain;
        const hd: Record<string, string> = {};
        for (const [k, v] of Object.entries(raw.headers)) hd[k.toLowerCase()] = v;
        const req: Req = { ...raw, path: raw.path || "/", method: raw.method.toUpperCase() };
        const H = (n: string) => hd[n.toLowerCase()];
        const steps = new Map<string, Step>();
        const mark = (f: FilterName, state: StepState, note: string) => steps.set(f, { filter: f, state, note });
        const resp: Resp = { status: 200, reason: "OK", headers: [], setCookies: [], body: "" };
        const addHeader = (k: string, v: string) => resp.headers.push([k, v]);
        let auth: Auth | null = null;
        let sess: SessionData | null = null;
        let explain = "";
        let browser: BrowserNote | null = null;
        const scheme = req.https ? "https" : "http";
        const origin = H("origin");
        const crossOrigin = !!origin && origin !== `${scheme}://${HOST}`;
        const isPreflight = crossOrigin && req.method === "OPTIONS" && !!H("access-control-request-method");

        if (app.failure) {
            for (const f of FILTERS) mark(f, "unreached", "The app did not start.");
            return { req, steps: FILTERS.map((f) => steps.get(f)!), resp: { status: 0, reason: "Connection refused", headers: [], setCookies: [], body: "" }, auth: null, stoppedAt: null, explain: "The app did not start, so nobody is listening on port 8080. Fix the error first.", browser: null, down: true };
        }

        // filters that are not part of this chain
        if (!chain.formLogin) {
            mark("UsernamePasswordAuthenticationFilter", "off", "Not in the chain: no formLogin(...).");
            mark("DefaultLoginPageGeneratingFilter", "off", "Not in the chain: no formLogin(...).");
        }
        if (!chain.session.maxSessions) mark("ConcurrentSessionFilter", "off", "Not in the chain: no maximumSessions(...).");
        if (!chain.jwt) mark("BearerTokenAuthenticationFilter", "off", "Not in the chain: no oauth2ResourceServer(...).");
        if (!chain.httpBasic) mark("BasicAuthenticationFilter", "off", "Not in the chain: no httpBasic(...).");
        if (!chain.cors.on) mark("CorsFilter", "off", "Not in the chain: no cors(...), so Spring Security does not handle CORS.");
        if (!chain.rules) mark("AuthorizationFilter", "off", "Not in the chain: no authorizeHttpRequests(...), so nothing checks who may enter.");

        const finish = (status: number, body: string, at: FilterName | null, why: string): Result => {
            resp.status = status;
            resp.reason = STATUS[status] ?? "";
            resp.body = body;
            explain = why;
            // HeaderWriterFilter writes headers on the way out
            const hh = chain.headers;
            if (!hh.disabled) {
                if (hh.nosniff) addHeader("X-Content-Type-Options", "nosniff");
                if (hh.hsts && req.https) addHeader("Strict-Transport-Security", "max-age=31536000 ; includeSubDomains");
                if (hh.cacheControl) {
                    addHeader("Cache-Control", "no-cache, no-store, max-age=0, must-revalidate");
                    addHeader("Pragma", "no-cache");
                    addHeader("Expires", "0");
                }
                if (hh.frame !== "OFF") addHeader("X-Frame-Options", hh.frame);
                addHeader("X-XSS-Protection", "0");
                if (hh.csp) addHeader("Content-Security-Policy", hh.csp);
            }
            if (chain.csrf.enabled && chain.csrf.repo === "cookie" && !req.cookies["XSRF-TOKEN"]) {
                resp.setCookies.push(`XSRF-TOKEN=${this.newToken()}; Path=/${chain.csrf.httpOnly ? "; HttpOnly" : ""}`);
            }
            if (at) {
                let reached = false;
                for (const f of FILTERS) {
                    if (f === at) reached = true;
                    else if (!steps.has(f)) mark(f, reached ? "unreached" : "pass", reached ? "Never reached: an earlier filter ended the request." : "Nothing to do.");
                }
            }
            for (const f of FILTERS) if (!steps.has(f)) mark(f, "pass", "Nothing to do.");
            if (crossOrigin) {
                const acao = resp.headers.find(([k]) => k.toLowerCase() === "access-control-allow-origin")?.[1];
                const acac = resp.headers.find(([k]) => k.toLowerCase() === "access-control-allow-credentials")?.[1];
                const creds = !!req.credentials;
                let ok = true;
                let text = "The browser lets the page read the response.";
                if (isPreflight && (status < 200 || status > 299)) {
                    ok = false;
                    text = `The preflight answer is ${status}, not 2xx. The browser blocks the real request.`;
                } else if (!acao) {
                    ok = false;
                    text = "There is no Access-Control-Allow-Origin header. The browser blocks the page from reading the response.";
                } else if (acao !== "*" && acao !== origin) {
                    ok = false;
                    text = `Access-Control-Allow-Origin is ${acao}, but the page comes from ${origin}. The browser blocks it.`;
                } else if (creds && acao === "*") {
                    ok = false;
                    text = 'The request sends cookies, so Access-Control-Allow-Origin must not be "*". The browser blocks it.';
                } else if (creds && acac !== "true") {
                    ok = false;
                    text = "The request sends cookies, but Access-Control-Allow-Credentials: true is missing. The browser blocks it.";
                } else if (isPreflight) text = "The preflight passes. The browser now sends the real request.";
                browser = { kind: isPreflight ? "preflight" : "request", ok, text };
            }
            return { req, steps: FILTERS.map((f) => steps.get(f)!), resp, auth, stoppedAt: at, explain, browser, down: false };
        };
        const setSessionCookie = (id: string) => resp.setCookies.push(`JSESSIONID=${id}; Path=/; HttpOnly`);
        const redirect = (to: string, at: FilterName, why: string) => {
            addHeader("Location", to);
            return finish(302, "", at, why);
        };

        // ---------- SecurityContextHolderFilter ----------
        const sid = req.cookies["JSESSIONID"];
        const found = sid ? this.sessions.get(sid) : undefined;
        if (chain.session.policy === "STATELESS") {
            mark("SecurityContextHolderFilter", "pass", "STATELESS: Spring Security never reads or writes the session.");
        } else if (found) {
            sess = found;
            if (found.context && !found.expired) {
                auth = { ...found.context, via: "session" };
                mark("SecurityContextHolderFilter", "act", `Found session ${sid!.slice(0, 6)}…: restored ${found.context.name} (${found.context.authorities.join(", ")}).`);
            } else mark("SecurityContextHolderFilter", "pass", found.expired ? "Found the session, but it has been expired." : "Found a session with nobody logged in.");
        } else if (sid) mark("SecurityContextHolderFilter", "pass", "The JSESSIONID cookie points to no session (expired, logged out, or made up). Ignored.");
        else mark("SecurityContextHolderFilter", "pass", "No session cookie. Empty security context.");

        mark("HeaderWriterFilter", "pass", "Will add the security headers to the response on the way out.");

        // ---------- CorsFilter ----------
        if (chain.cors.on) {
            const src = chain.cors.source;
            const cfg = src?.mappings.find((m) => antMatch(m.pattern, req.path))?.cfg;
            if (!crossOrigin) mark("CorsFilter", "pass", "Not a cross-origin request (no Origin header, or the same origin). CORS is not involved.");
            else if (!cfg) mark("CorsFilter", "pass", "No CORS configuration matches this path. Nothing is added to the response.");
            else if (cfg.credentials && cfg.origins.includes("*")) {
                mark("CorsFilter", "stop", 'IllegalArgumentException: When allowCredentials is true, allowedOrigins cannot contain the special value "*".');
                return finish(500, jsonError(500, req.path), "CorsFilter", 'Spring refuses this CORS config: allowCredentials(true) cannot be combined with allowedOrigins "*". Use explicit origins or allowedOriginPatterns.');
            } else {
                const echo = originAllowed(cfg, origin!);
                if (!echo) {
                    mark("CorsFilter", "stop", `Origin ${origin} is not allowed by the CORS configuration.`);
                    return finish(403, "Invalid CORS request", "CorsFilter", "The origin is not in the allowed list, so CorsFilter rejects it.");
                }
                const methods = cfg.methods.length ? cfg.methods : ["GET", "HEAD"];
                const cors = () => {
                    addHeader("Access-Control-Allow-Origin", echo);
                    if (cfg.credentials) addHeader("Access-Control-Allow-Credentials", "true");
                };
                if (isPreflight) {
                    const wantM = H("access-control-request-method").toUpperCase();
                    const wantH = (H("access-control-request-headers") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
                    const methodOk = methods.includes("*") || methods.includes(wantM);
                    const badH = wantH.filter((x) => !cfg.headers.includes("*") && !cfg.headers.some((a) => a.toLowerCase() === x.toLowerCase()));
                    if (!methodOk) {
                        mark("CorsFilter", "stop", `Preflight asks for method ${wantM}, which is not allowed (${methods.join(", ")}).`);
                        return finish(403, "Invalid CORS request", "CorsFilter", `The preflight asks for ${wantM}, but allowedMethods does not include it.`);
                    }
                    if (badH.length) {
                        mark("CorsFilter", "stop", `Preflight asks for header ${badH.join(", ")}, which is not allowed.`);
                        return finish(403, "Invalid CORS request", "CorsFilter", `The preflight asks for the header ${badH.join(", ")}, but allowedHeaders does not include it.`);
                    }
                    cors();
                    addHeader("Vary", "Origin, Access-Control-Request-Method, Access-Control-Request-Headers");
                    addHeader("Access-Control-Allow-Methods", methods.includes("*") ? wantM : methods.join(","));
                    if (wantH.length) addHeader("Access-Control-Allow-Headers", wantH.join(", "));
                    if (cfg.maxAge !== null) addHeader("Access-Control-Max-Age", String(cfg.maxAge));
                    mark("CorsFilter", "stop", "Preflight: answers it right here with 200 and the Access-Control-* headers. No login needed. The rest of the chain never sees it.");
                    return finish(200, "", "CorsFilter", "CorsFilter answered the preflight itself, before authentication, which is why preflight works without cookies or tokens.");
                }
                if (!methods.includes("*") && !methods.includes(req.method)) {
                    mark("CorsFilter", "stop", `${req.method} is not in allowedMethods (${methods.join(", ")}).`);
                    return finish(403, "Invalid CORS request", "CorsFilter", `${req.method} is not allowed for cross-origin requests.`);
                }
                cors();
                addHeader("Vary", "Origin");
                if (cfg.exposed.length) addHeader("Access-Control-Expose-Headers", cfg.exposed.join(", "));
                mark("CorsFilter", "act", `Origin ${origin} is allowed. Adds Access-Control-Allow-Origin to the response and continues.`);
            }
        }

        // ---------- CsrfFilter ----------
        const form = parseForm(req.body);
        if (!chain.csrf.enabled) mark("CsrfFilter", "off", "Not in the chain: csrf is disabled. Forged cross-site requests are NOT stopped.");
        else {
            const bearer = !!chain.jwt && /^bearer /i.test(H("authorization") ?? "");
            const ignored = chain.csrf.ignoring.some((p) => antMatch(p, req.path));
            if (SAFE.has(req.method)) mark("CsrfFilter", "pass", `${req.method} is a safe method. No token needed.`);
            else if (bearer) mark("CsrfFilter", "pass", "The request carries a Bearer token. The resource server turns CSRF checking off for these.");
            else if (ignored) mark("CsrfFilter", "pass", `${req.path} is listed in ignoringRequestMatchers. No token needed.`);
            else {
                const cookieRepo = chain.csrf.repo === "cookie";
                const expected = cookieRepo ? req.cookies["XSRF-TOKEN"] : chain.session.policy === "STATELESS" ? null : (sess?.csrf ?? null);
                const headerName = cookieRepo ? "X-XSRF-TOKEN" : "X-CSRF-TOKEN";
                const actual = H(headerName) ?? form["_csrf"];
                if (!expected) {
                    mark("CsrfFilter", "stop", `MissingCsrfTokenException: Could not verify the provided CSRF token because no token was found to compare. (${cookieRepo ? "no XSRF-TOKEN cookie" : "no session, or no token stored in it"})`);
                    return finish(403, jsonError(403, req.path), "CsrfFilter", "The server has no CSRF token for this client to compare with, so the POST is rejected with 403. This happens before login is checked.");
                }
                if (!actual || actual !== expected) {
                    mark("CsrfFilter", "stop", `InvalidCsrfTokenException: Invalid CSRF Token '${actual ?? "null"}' was found on the request parameter '_csrf' or header '${headerName}'.`);
                    return finish(403, jsonError(403, req.path), "CsrfFilter", actual ? "The token in the request does not match the one the server stored." : `The request has no CSRF token (header ${headerName} or form field _csrf), so it is rejected with 403.`);
                }
                mark("CsrfFilter", "act", "The CSRF token matches. Continue.");
            }
        }

        // ---------- LogoutFilter ----------
        const lo = chain.logout;
        const logoutHit = req.path === lo.url && (chain.csrf.enabled ? req.method === "POST" : true);
        if (logoutHit) {
            if (sess && lo.invalidate) this.sessions.delete(sess.id);
            else if (sess) sess.context = null;
            for (const c of lo.deleteCookies) resp.setCookies.push(`${c}=; Max-Age=0; Path=/`);
            if (chain.csrf.enabled && chain.csrf.repo === "cookie") resp.setCookies.push("XSRF-TOKEN=; Max-Age=0; Path=/");
            auth = null;
            mark("LogoutFilter", "stop", `${req.method} ${lo.url}: invalidates the session, clears the security context${lo.deleteCookies.length ? `, deletes cookie ${lo.deleteCookies.join(", ")}` : ""}, redirects.`);
            return redirect(lo.successUrl, "LogoutFilter", `Logged out. The server forgot the session${lo.deleteCookies.length ? " and asked the browser to delete the cookie" : ", but the browser still has its JSESSIONID cookie (it points to nothing now)"}.`);
        }
        mark("LogoutFilter", "pass", req.path === lo.url ? `${req.path} matched, but with CSRF on, logout only accepts POST (a GET link could log users out from other sites).` : `Not ${lo.url}.`);

        // ---------- UsernamePasswordAuthenticationFilter ----------
        const fl = chain.formLogin;
        if (fl && req.method === "POST" && req.path === fl.processingUrl) {
            const username = form["username"] ?? "";
            const password = form["password"] ?? "";
            const u = app.users.find((x) => x.name === username);
            let failure: string | null = null;
            if (!u) failure = "Bad credentials (no such user; Spring hides this on purpose)";
            else if (u.locked) failure = "User account is locked";
            else if (u.disabled) failure = "User is disabled";
            else {
                try {
                    if (!matches(app.encoder, password, u.password)) failure = "Bad credentials";
                } catch (e) {
                    if (e instanceof EncoderError) {
                        mark("UsernamePasswordAuthenticationFilter", "stop", `java.lang.IllegalArgumentException: ${e.message}`);
                        return finish(500, jsonError(500, req.path), "UsernamePasswordAuthenticationFilter", `The password check threw an exception: ${e.message}. It is not a login failure, it is a server error (500).`);
                    }
                    throw e;
                }
            }
            if (failure) {
                mark("UsernamePasswordAuthenticationFilter", "stop", `Authentication failed: ${failure}.`);
                return redirect(fl.failureUrl, "UsernamePasswordAuthenticationFilter", "Wrong username or password. Spring sends the browser to the failure URL.");
            }
            // concurrency control
            const maxS = chain.session.maxSessions;
            if (maxS) {
                const live = [...this.sessions.values()].filter((s) => !s.expired && s.context?.name === username);
                if (live.length >= maxS) {
                    if (chain.session.preventsLogin) {
                        mark("UsernamePasswordAuthenticationFilter", "stop", `SessionAuthenticationException: Maximum sessions of ${maxS} for this principal exceeded.`);
                        return redirect(fl.failureUrl, "UsernamePasswordAuthenticationFilter", "maxSessionsPreventsLogin(true): the second login is refused. The first session stays valid.");
                    }
                    for (const s of live.slice(0, live.length - maxS + 1)) s.expired = true;
                }
            }
            const policy = chain.session.fixation;
            let id: string;
            let note: string;
            let saved: string | null = sess?.saved ?? null;
            const oldCsrf = sess?.csrf ?? null;
            if (chain.session.policy === "STATELESS") {
                id = "";
                note = "STATELESS: the login succeeds for this request, but nothing is saved. No session is created.";
                auth = { name: u!.name, authorities: u!.authorities, anonymous: false, via: "form" };
                mark("UsernamePasswordAuthenticationFilter", "stop", `Login OK as ${u!.name}. ${note}`);
                return redirect(fl.defaultSuccessUrl, "UsernamePasswordAuthenticationFilter", "Login worked, but with STATELESS sessions the server remembers nothing, so the next request is anonymous again.");
            }
            if (sess && policy === "none") {
                id = sess.id;
                note = "Session fixation protection is OFF (none): the session id stays the same after login.";
            } else if (sess && policy === "newSession") {
                this.sessions.delete(sess.id);
                id = this.newSessionId();
                note = "newSession(): a brand-new session id, old attributes are dropped.";
            } else if (sess) {
                this.sessions.delete(sess.id);
                id = this.newSessionId();
                note = policy === "migrateSession" ? "migrateSession(): new session id, attributes copied." : "changeSessionId() (the default): the session id changes at login, so an id planted by an attacker is useless.";
            } else {
                id = this.newSessionId();
                note = "No session existed. Creates one.";
            }
            const ns: SessionData = { id, context: { name: u!.name, authorities: u!.authorities, anonymous: false, via: "form" }, csrf: chain.csrf.enabled && chain.csrf.repo === "session" ? (policy === "none" && oldCsrf ? oldCsrf : this.newToken()) : null, saved: null, expired: false };
            this.sessions.set(id, ns);
            if (!sess || sess.id !== id) setSessionCookie(id);
            auth = ns.context;
            const to = saved && !fl.alwaysUse ? saved : fl.defaultSuccessUrl;
            saved = null;
            mark("UsernamePasswordAuthenticationFilter", "stop", `Login OK as ${u!.name}. ${note} Saves the security context in the session.`);
            return redirect(to, "UsernamePasswordAuthenticationFilter", `Login worked. Spring redirects to ${to} ${to === fl.defaultSuccessUrl ? "(the default success URL)" : "(the page you wanted before logging in)"}.`);
        }
        if (fl) mark("UsernamePasswordAuthenticationFilter", "pass", `Only handles POST ${fl.processingUrl}.`);

        // ---------- DefaultLoginPageGeneratingFilter ----------
        if (fl && !fl.loginPage) {
            if (req.method === "GET" && req.path === "/login") {
                let token: string | null = null;
                if (chain.csrf.enabled) {
                    if (chain.csrf.repo === "session" && chain.session.policy !== "STATELESS") {
                        if (!sess) {
                            sess = { id: this.newSessionId(), context: null, csrf: this.newToken(), saved: null, expired: false };
                            this.sessions.set(sess.id, sess);
                            setSessionCookie(sess.id);
                        } else if (!sess.csrf) sess.csrf = this.newToken();
                        token = sess.csrf;
                    } else if (chain.csrf.repo === "cookie") token = req.cookies["XSRF-TOKEN"] ?? "(set in the XSRF-TOKEN cookie of this response)";
                }
                const q = req.query ?? "";
                const msg = q.includes("error") ? "Invalid credentials" : q.includes("logout") ? "You have been signed out" : "";
                mark("DefaultLoginPageGeneratingFilter", "stop", "Generates Spring's default login page. This happens before authorization, so it needs no permitAll().");
                return finish(200, `<h2>Please sign in</h2>${msg ? `<div>${msg}</div>` : ""}<form method="post" action="/login"><input name="username"/><input name="password" type="password"/>${token ? `<input name="_csrf" type="hidden" value="${token}"/>` : ""}<button>Sign in</button></form>`, "DefaultLoginPageGeneratingFilter", "Spring's built-in login page. It shows a hidden _csrf field when CSRF is on.");
            }
            mark("DefaultLoginPageGeneratingFilter", "pass", "Only handles GET /login.");
        }

        // ---------- ConcurrentSessionFilter ----------
        if (chain.session.maxSessions) {
            if (sess?.expired) {
                mark("ConcurrentSessionFilter", "stop", "This session was expired by a newer login of the same user.");
                return finish(200, "This session has been expired (possibly due to multiple concurrent logins being attempted as the same user).", "ConcurrentSessionFilter", "The first session lost: only maximumSessions(1) sessions per user are allowed, and a newer login expired this one.");
            }
            mark("ConcurrentSessionFilter", "pass", "Session not expired.");
        }

        // ---------- BearerTokenAuthenticationFilter ----------
        const authz = H("authorization") ?? "";
        if (chain.jwt) {
            const m = /^bearer\s+(.+)$/i.exec(authz);
            if (!m) mark("BearerTokenAuthenticationFilter", "pass", "No Authorization: Bearer header. Moves on, anonymous for now.");
            else {
                const r = checkJwt(m[1].trim(), { issuerUri: app.jwt.issuerUri, audiences: app.jwt.audiences });
                if (!r.ok) {
                    addHeader("WWW-Authenticate", `Bearer error="invalid_token", error_description="${r.message}", error_uri="https://tools.ietf.org/html/rfc6750#section-3.1"`);
                    mark("BearerTokenAuthenticationFilter", "stop", `Invalid token: ${r.message}`);
                    return finish(401, "", "BearerTokenAuthenticationFilter", "The token did not pass validation, so the filter answers 401 with WWW-Authenticate: Bearer error=\"invalid_token\".");
                }
                const prefix = chain.jwt.prefix ?? "SCOPE_";
                const raw = chain.jwt.claim ? r.claims[chain.jwt.claim] : (r.claims["scope"] ?? r.claims["scp"]);
                const list = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? raw.split(" ").filter(Boolean) : [];
                const auths = list.map((x) => prefix + x);
                auth = { name: r.sub, authorities: auths, anonymous: false, via: "jwt" };
                mark("BearerTokenAuthenticationFilter", "act", `Token is valid. User ${r.sub}, authorities: ${auths.join(", ") || "(none)"}.`);
            }
        }

        // ---------- BasicAuthenticationFilter ----------
        if (chain.httpBasic) {
            const m = /^basic\s+(.+)$/i.exec(authz);
            if (!m) mark("BasicAuthenticationFilter", "pass", "No Authorization: Basic header.");
            else {
                let user = "";
                let pass = "";
                try {
                    const dec = atob(m[1].trim());
                    const i = dec.indexOf(":");
                    user = i < 0 ? dec : dec.slice(0, i);
                    pass = i < 0 ? "" : dec.slice(i + 1);
                } catch {
                    /* leave empty */
                }
                const u = app.users.find((x) => x.name === user);
                let bad: string | null = null;
                if (!u) bad = "Bad credentials";
                else if (u.locked) bad = "User account is locked";
                else if (u.disabled) bad = "User is disabled";
                else {
                    try {
                        if (!matches(app.encoder, pass, u.password)) bad = "Bad credentials";
                    } catch (e) {
                        if (e instanceof EncoderError) {
                            mark("BasicAuthenticationFilter", "stop", `java.lang.IllegalArgumentException: ${e.message}`);
                            return finish(500, jsonError(500, req.path), "BasicAuthenticationFilter", `The password check threw an exception: ${e.message}.`);
                        }
                        throw e;
                    }
                }
                if (bad) {
                    addHeader("WWW-Authenticate", 'Basic realm="Realm"');
                    mark("BasicAuthenticationFilter", "stop", `${bad}.`);
                    return finish(401, jsonError(401, req.path), "BasicAuthenticationFilter", "HTTP Basic credentials were sent but they are wrong, so the answer is 401.");
                }
                auth = { name: u!.name, authorities: u!.authorities, anonymous: false, via: "basic" };
                mark("BasicAuthenticationFilter", "act", `Basic credentials are correct: ${u!.name}. Valid for this request only (no session is created).`);
            }
        }

        mark("RequestCacheAwareFilter", "pass", "No saved request to replay.");

        // ---------- AnonymousAuthenticationFilter ----------
        if (!auth) {
            auth = { name: "anonymousUser", authorities: ["ROLE_ANONYMOUS"], anonymous: true, via: "anonymous" };
            mark("AnonymousAuthenticationFilter", "act", "Nobody is logged in: fills the context with anonymousUser (ROLE_ANONYMOUS).");
        } else mark("AnonymousAuthenticationFilter", "pass", `Already authenticated as ${auth.name}.`);
        mark("SessionManagementFilter", "pass", "Nothing to do.");

        // ---------- AuthorizationFilter ----------
        const current: Auth = auth;
        const has = (a: string) => current.authorities.includes(a);
        const decide = (acc: Rule["access"]): boolean => {
            switch (acc.k) {
                case "permitAll":
                    return true;
                case "denyAll":
                    return false;
                case "authenticated":
                    return !current.anonymous;
                case "anonymous":
                    return current.anonymous;
                case "hasRole":
                    return acc.roles.some((r) => has(`ROLE_${r}`));
                case "hasAuthority":
                    return acc.auths.some(has);
            }
        };
        const describe = (acc: Rule["access"]) => {
            switch (acc.k) {
                case "hasRole":
                    return `hasRole(${acc.roles.map((r) => `"${r}"`).join(", ")}) (needs ${acc.roles.map((r) => "ROLE_" + r).join(" or ")})`;
                case "hasAuthority":
                    return `hasAuthority(${acc.auths.map((r) => `"${r}"`).join(", ")})`;
                default:
                    return `${acc.k}()`;
            }
        };

        /** The user may not enter: anonymous users get the entry point (login, 401 or 403), logged-in users get 403. */
        const denied = (at: FilterName, reason: string): Result => {
            const hasForm = !!chain.formLogin;
            const accept = H("accept") ?? "*/*";
            const xhr = (H("x-requested-with") ?? "").toLowerCase() === "xmlhttprequest";
            const wantsHtml = accept.includes("text/html") && !xhr;
            if (!current.anonymous) {
                if (chain.jwt && current.via === "jwt") {
                    addHeader("WWW-Authenticate", 'Bearer error="insufficient_scope", error_description="The request requires higher privileges than provided by the access token.", error_uri="https://tools.ietf.org/html/rfc6750#section-3.1"');
                }
                mark("ExceptionTranslationFilter", "act", `Caught AccessDeniedException (${reason}). ${current.name} is logged in, so: 403 Forbidden. (Logging in again would not help.)`);
                if (at === "AuthorizationFilter") mark("AuthorizationFilter", "stop", `Denied: ${reason}.`);
                else mark(at, "stop", `Denied: ${reason}.`);
                return finish(403, jsonError(403, req.path), at, `${current.name} is authenticated but lacks permission, so the answer is 403 (not 401).`);
            }
            // anonymous: pick the authentication entry point
            let mode: "form" | "basic" | "bearer" | "none";
            if (hasForm && (wantsHtml || (!chain.httpBasic && !chain.jwt))) mode = "form";
            else if (chain.jwt) mode = "bearer";
            else if (chain.httpBasic) mode = "basic";
            else if (hasForm) mode = "form";
            else mode = "none";
            if (at === "AuthorizationFilter") mark("AuthorizationFilter", "stop", `Denied: ${reason}.`);
            else mark(at, "stop", `Denied: ${reason}.`);
            if (mode === "form") {
                const loginUrl = chain.formLogin!.loginPage ?? "/login";
                const saveable = req.method === "GET" && !xhr && !accept.includes("application/json") && chain.session.policy !== "STATELESS";
                if (saveable) {
                    if (!sess) {
                        sess = { id: this.newSessionId(), context: null, csrf: chain.csrf.enabled && chain.csrf.repo === "session" ? this.newToken() : null, saved: null, expired: false };
                        this.sessions.set(sess.id, sess);
                        setSessionCookie(sess.id);
                    }
                    sess.saved = req.path + (req.query ? `?${req.query}` : "");
                }
                mark("ExceptionTranslationFilter", "act", `Caught AccessDeniedException for an anonymous user: starts authentication. LoginUrlAuthenticationEntryPoint redirects to ${loginUrl}${saveable ? " and remembers the page you wanted in the session" : ""}.`);
                const loop = req.path === loginUrl;
                return redirect(loginUrl, at, loop ? `${loginUrl} itself requires login, so the browser is sent to ${loginUrl} again and again: a redirect loop.` : "Nobody is logged in, so the browser is sent to the login page (302).");
            }
            if (mode === "bearer") {
                addHeader("WWW-Authenticate", "Bearer");
                mark("ExceptionTranslationFilter", "act", "Caught AccessDeniedException for an anonymous user: BearerTokenAuthenticationEntryPoint answers 401 with WWW-Authenticate: Bearer.");
                return finish(401, jsonError(401, req.path), at, "No valid token, so 401 with WWW-Authenticate: Bearer. API clients do not get redirected to a login page.");
            }
            if (mode === "basic") {
                addHeader("WWW-Authenticate", 'Basic realm="Realm"');
                mark("ExceptionTranslationFilter", "act", 'Caught AccessDeniedException for an anonymous user: BasicAuthenticationEntryPoint answers 401 with WWW-Authenticate: Basic realm="Realm".');
                return finish(401, jsonError(401, req.path), at, "No credentials, so 401 and a Basic challenge.");
            }
            mark("ExceptionTranslationFilter", "act", "Caught AccessDeniedException for an anonymous user, but no login method is configured (no formLogin, httpBasic or resource server). Http403ForbiddenEntryPoint answers 403.");
            return finish(403, jsonError(403, req.path, "Access Denied"), at, "Nobody is logged in, and no login mechanism is configured, so Spring has nothing to ask for: it answers 403 instead of 401.");
        };

        if (chain.rules) {
            const rule = chain.rules.find((r) => (r.any || r.patterns.some((p) => antMatch(p, req.path))) && (!r.method || r.method === req.method || (r.method === "GET" && req.method === "HEAD")));
            if (!rule) {
                return denied("AuthorizationFilter", "no rule matches this request, and Spring denies by default");
            }
            const what = rule.any ? "anyRequest()" : `requestMatchers(${rule.method ? rule.method + ", " : ""}${rule.patterns.map((p) => `"${p}"`).join(", ")})`;
            if (!decide(rule.access)) return denied("AuthorizationFilter", `${what} → ${describe(rule.access)}; ${current.name} has [${current.authorities.join(", ")}]`);
            mark("AuthorizationFilter", "act", `First matching rule: ${what}${rule.auto ? " (added by permitAll() on formLogin/logout)" : ""} → ${describe(rule.access)}. Allowed.`);
            mark("ExceptionTranslationFilter", "pass", "No exception was thrown.");
        } else mark("ExceptionTranslationFilter", "pass", "No exception was thrown.");

        // ---------- the controller ----------
        const candidates = app.endpoints.filter((e) => antMatch(e.pattern, req.path));
        const ep = candidates.find((e) => e.method === req.method || (e.method === "GET" && req.method === "HEAD"));
        if (!candidates.length) {
            mark("Controller", "stop", `No controller maps ${req.path}.`);
            return finish(404, jsonError(404, req.path), "Controller", "Security let the request through, but no controller handles this path. (Security runs first: an anonymous user would have seen 401 or 302 instead of 404.)");
        }
        if (!ep) {
            addHeader("Allow", [...new Set(candidates.map((c) => c.method))].join(","));
            mark("Controller", "stop", `${req.path} exists, but not for ${req.method}.`);
            return finish(405, jsonError(405, req.path), "Controller", "The path exists, but not for this HTTP method.");
        }
        if (app.methodSecurity && ep.preAuthorize) {
            const vars = antMatch(ep.pattern, req.path) ?? {};
            const params: Record<string, string> = {};
            for (const [javaName, urlName] of Object.entries(ep.params)) params[javaName] = vars[urlName] ?? "";
            let allowed = false;
            try {
                allowed = evalSpel(ep.preAuthorize, current, params);
            } catch (e) {
                if (e instanceof SpelError) {
                    mark("Controller", "stop", `Failed to evaluate expression '${ep.preAuthorize}': ${e.message}`);
                    return finish(500, jsonError(500, req.path), "Controller", `The @PreAuthorize expression cannot be evaluated: ${e.message}`);
                }
                throw e;
            }
            if (!allowed) return denied("Controller", `@PreAuthorize("${ep.preAuthorize}") is false for ${current.name}`);
            mark("Controller", "act", `@PreAuthorize("${ep.preAuthorize}") is true. The method runs.`);
        } else mark("Controller", "act", ep.preAuthorize ? "Runs the method. (@PreAuthorize is present, but @EnableMethodSecurity is missing, so it is NOT checked.)" : "Runs the method.");
        let body = ep.body;
        if (fl?.loginPage === req.path && req.method === "GET" && chain.csrf.enabled && chain.csrf.repo === "session" && chain.session.policy !== "STATELESS") {
            // a template (for example Thymeleaf) renders the hidden _csrf field of the login form, which creates the session
            if (!sess) {
                sess = { id: this.newSessionId(), context: null, csrf: null, saved: null, expired: false };
                this.sessions.set(sess.id, sess);
                setSessionCookie(sess.id);
            }
            if (!sess.csrf) sess.csrf = this.newToken();
            body += `<form method="post" action="${fl.processingUrl}"><input name="_csrf" type="hidden" value="${sess.csrf}"/></form>`;
        }
        return finish(200, body, "Controller", "The request got all the way to the controller.");
    }
}
