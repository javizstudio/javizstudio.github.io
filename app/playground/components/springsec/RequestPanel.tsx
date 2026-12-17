"use client";

import { useState } from "react";
import type { Browser } from "../../spring-security-lab/browser";
import type { Result } from "../../spring-security-lab/engine";
import { TOKEN_DEFS, tokenById } from "../../spring-security-lab/tokens";

type AuthMode = "none" | "basic" | "bearer";
const field = "rounded-lg border border-[#334155] bg-[#0b1220] px-2 py-1 text-[13px] text-[#e2e8f0] outline-none focus:border-[#60a5fa]";
const btn = "rounded-full border border-[#475569] px-3 py-1 text-sm hover:bg-[#1e293b]";

/** Build and send one request to the running app. The pretend browser keeps cookies between requests. */
export default function RequestPanel({ browser, onResult, version }: { browser: Browser; onResult: (r: Result) => void; version: number }) {
    const app = browser.app;
    const firstUser = app.users[0]?.name ?? "user";
    const [method, setMethod] = useState("GET");
    const [path, setPath] = useState(app.endpoints[0]?.pattern.replace(/\{[^}]*\}/g, "1") ?? "/");
    const [accept, setAccept] = useState("text/html");
    const [auth, setAuth] = useState<AuthMode>("none");
    const [user, setUser] = useState(firstUser);
    const [pw, setPw] = useState(app.generatedPassword ?? "pw");
    const [token, setToken] = useState(TOKEN_DEFS[0].id);
    const [origin, setOrigin] = useState("");
    const [preflight, setPreflight] = useState(false);
    const [pfMethod, setPfMethod] = useState("GET");
    const [pfHeaders, setPfHeaders] = useState("authorization");
    const [credentials, setCredentials] = useState(false);
    const [csrf, setCsrf] = useState(true);
    const [https, setHttps] = useState(false);
    const [form, setForm] = useState("");
    const [, setTick] = useState(0);

    const examples = app.endpoints.map((e) => ({ method: e.method, path: e.pattern.replace(/\{[^}]*\}/g, (m) => (m === "{id}" ? "alice" : "1")) }));
    const cookieList = Object.entries(browser.jar);

    function send() {
        const headers: Record<string, string> = { Accept: accept };
        if (auth === "basic") headers["Authorization"] = `Basic ${btoa(`${user}:${pw}`)}`;
        if (auth === "bearer") headers["Authorization"] = `Bearer ${tokenById(token)}`;
        if (origin.trim()) headers["Origin"] = origin.trim();
        let m = method;
        if (preflight) {
            m = "OPTIONS";
            headers["Access-Control-Request-Method"] = pfMethod;
            if (pfHeaders.trim()) headers["Access-Control-Request-Headers"] = pfHeaders.trim();
        }
        const unsafe = !["GET", "HEAD", "OPTIONS", "TRACE"].includes(m);
        if (unsafe && csrf) {
            const t = browser.csrf();
            if (t) headers[app.chain.csrf.repo === "cookie" ? "X-XSRF-TOKEN" : "X-CSRF-TOKEN"] = t;
        }
        const body = form.trim() ? form.trim() : undefined;
        if (body) headers["Content-Type"] = "application/x-www-form-urlencoded";
        onResult(browser.send({ method: m, path: path.trim() || "/", headers, body, https, credentials }));
        setTick((n) => n + 1);
    }

    function logIn() {
        onResult(browser.login(user, pw));
        setTick((n) => n + 1);
    }

    return (
        <div key={version} className="space-y-2 rounded-xl border border-[#334155] bg-[#111c33] p-3 text-[13px] text-[#e2e8f0]">
            <div className="flex flex-wrap gap-1.5" aria-label="Example requests">
                {examples.slice(0, 12).map((e) => (
                    <button
                        key={e.method + e.path}
                        type="button"
                        onClick={() => {
                            setMethod(e.method);
                            setPath(e.path);
                            setPreflight(false);
                        }}
                        className="rounded-full bg-[#1e293b] px-2 py-0.5 font-mono text-xs hover:bg-[#334155]"
                    >
                        {e.method} {e.path}
                    </button>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <select aria-label="HTTP method" value={method} onChange={(e) => setMethod(e.target.value)} className={field}>
                    {["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"].map((x) => (
                        <option key={x}>{x}</option>
                    ))}
                </select>
                <input aria-label="Path" value={path} onChange={(e) => setPath(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} className={`${field} min-w-40 flex-1 font-mono`} spellCheck={false} />
                <select aria-label="Accept header" value={accept} onChange={(e) => setAccept(e.target.value)} className={field}>
                    <option value="text/html">Accept: html (a browser)</option>
                    <option value="application/json">Accept: json (an API client)</option>
                </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1">
                    <span className="text-[#94a3b8]">Credentials:</span>
                    <select aria-label="Credentials" value={auth} onChange={(e) => setAuth(e.target.value as AuthMode)} className={field}>
                        <option value="none">none (only cookies)</option>
                        <option value="basic">HTTP Basic</option>
                        <option value="bearer">Bearer token</option>
                    </select>
                </label>
                {auth === "bearer" ? (
                    <select aria-label="Token" value={token} onChange={(e) => setToken(e.target.value)} className={`${field} min-w-0 flex-1`} title={TOKEN_DEFS.find((t) => t.id === token)?.explain}>
                        {TOKEN_DEFS.map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.label}
                            </option>
                        ))}
                    </select>
                ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <input aria-label="User name" value={user} onChange={(e) => setUser(e.target.value)} placeholder="user" className={`${field} w-28`} spellCheck={false} />
                <input aria-label="Password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="password" className={`${field} w-44`} spellCheck={false} />
                <button type="button" onClick={logIn} className={btn} title="Opens /login, reads the CSRF field, and posts the form. The cookie is kept.">
                    🔐 Log in with the form
                </button>
                <button
                    type="button"
                    onClick={() => {
                        browser.clearCookies();
                        setTick((n) => n + 1);
                    }}
                    className={btn}
                >
                    🧹 Clear cookies
                </button>
            </div>
            <p className="font-mono text-xs text-[#94a3b8]" aria-live="polite">
                🍪 {cookieList.length ? cookieList.map(([k, v]) => `${k}=${v.length > 12 ? v.slice(0, 8) + "…" : v}`).join("; ") : "no cookies yet. The next requests are anonymous."}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <label className="flex items-center gap-1">
                    Origin:
                    <input aria-label="Origin header" value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="https://app.example.com" className={`${field} w-52`} spellCheck={false} />
                </label>
                <label className="flex items-center gap-1">
                    <input type="checkbox" checked={preflight} onChange={(e) => setPreflight(e.target.checked)} /> preflight
                </label>
                {preflight && (
                    <>
                        <select aria-label="Method the real request will use" value={pfMethod} onChange={(e) => setPfMethod(e.target.value)} className={field}>
                            {["GET", "POST", "PUT", "DELETE"].map((x) => (
                                <option key={x}>{x}</option>
                            ))}
                        </select>
                        <input aria-label="Headers the real request will send" value={pfHeaders} onChange={(e) => setPfHeaders(e.target.value)} className={`${field} w-44`} spellCheck={false} />
                    </>
                )}
                <label className="flex items-center gap-1">
                    <input type="checkbox" checked={credentials} onChange={(e) => setCredentials(e.target.checked)} /> fetch with credentials
                </label>
                <label className="flex items-center gap-1">
                    <input type="checkbox" checked={csrf} onChange={(e) => setCsrf(e.target.checked)} /> add the CSRF token to POST, PUT, DELETE
                </label>
                <label className="flex items-center gap-1">
                    <input type="checkbox" checked={https} onChange={(e) => setHttps(e.target.checked)} /> https
                </label>
            </div>
            <label className="flex items-center gap-2">
                Form body:
                <input aria-label="Form body" value={form} onChange={(e) => setForm(e.target.value)} placeholder="name=value&other=value (optional)" className={`${field} flex-1 font-mono`} spellCheck={false} />
            </label>
            <button type="button" onClick={send} className="rounded-full bg-[#4ade80] px-5 py-1.5 font-semibold text-[#0f172a]">
                ▶ Send request
            </button>
        </div>
    );
}
