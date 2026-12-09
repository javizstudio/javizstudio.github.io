"use client";

import type { Req, Result } from "../../spring-security-lab/engine";

const CHIP: Record<number, string> = { 200: "bg-[#14532d] text-[#86efac]", 302: "bg-[#1e3a8a] text-[#93c5fd]", 401: "bg-[#78350f] text-[#fde68a]", 403: "bg-[#7f1d1d] text-[#fca5a5]" };

export function requestText(r: Req): string {
    const q = r.query ? `?${r.query}` : "";
    const lines = [`${r.method} ${r.path}${q} HTTP/1.1`, "Host: localhost:8080"];
    for (const [k, v] of Object.entries(r.headers)) lines.push(`${k}: ${v.length > 70 ? v.slice(0, 67) + "..." : v}`);
    const ck = Object.entries(r.cookies).map(([k, v]) => `${k}=${v.length > 14 ? v.slice(0, 10) + "…" : v}`);
    if (ck.length) lines.push(`Cookie: ${ck.join("; ")}`);
    if (r.body) lines.push("", r.body.length > 120 ? r.body.slice(0, 117) + "..." : r.body);
    return lines.join("\n");
}

export function RequestView({ req }: { req: Req }) {
    return (
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-[#334155] bg-[#0b1220] p-3 font-mono text-[12.5px] text-[#cbd5e1]">
            {requestText(req)}
        </pre>
    );
}

export function ResponseView({ result }: { result: Result }) {
    const r = result.resp;
    if (result.down) {
        return <p className="rounded-xl border border-[#7f1d1d] bg-[#2a1215] p-3 text-sm text-[#fca5a5]">🔌 Connection refused. {result.explain}</p>;
    }
    return (
        <div className="space-y-2 text-[13px]">
            <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-3 py-0.5 font-mono text-sm font-bold ${CHIP[r.status] ?? "bg-[#334155] text-[#e2e8f0]"}`}>
                    {r.status} {r.reason}
                </span>
                {result.auth && (
                    <span className="rounded-full bg-[#1e293b] px-2.5 py-0.5 text-xs text-[#cbd5e1]" title={result.auth.authorities.join(", ")}>
                        {result.auth.anonymous ? "👤 anonymous" : `🙂 ${result.auth.name}`} · {result.auth.authorities.join(", ")}
                    </span>
                )}
            </div>
            <p className="rounded-xl bg-[#111c33] px-3 py-2 text-[#e2e8f0]">💬 {result.explain}</p>
            {result.browser && (
                <p className={`rounded-xl px-3 py-2 ${result.browser.ok ? "bg-[#14301f] text-[#86efac]" : "bg-[#3b1d1d] text-[#fca5a5]"}`}>
                    🌐 {result.browser.kind === "preflight" ? "Browser, preflight:" : "Browser:"} {result.browser.text}
                </p>
            )}
            <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-[#334155] bg-[#0b1220] p-3 font-mono text-[12.5px] text-[#cbd5e1]">
                {[`HTTP/1.1 ${r.status} ${r.reason}`, ...r.headers.map(([k, v]) => `${k}: ${v}`), ...r.setCookies.map((c) => `Set-Cookie: ${c.length > 90 ? c.slice(0, 87) + "..." : c}`), ...(r.body ? ["", r.body.length > 300 ? r.body.slice(0, 297) + "..." : r.body] : [])].join("\n")}
            </pre>
        </div>
    );
}
