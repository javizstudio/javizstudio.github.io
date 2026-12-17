"use client";

import { useState } from "react";
import { CHEATSHEET } from "../../spring-security-lab/cheatsheet";

/** Copy-ready snippets. */
export default function CheatSheet() {
    const [copied, setCopied] = useState<string | null>(null);
    async function copy(title: string, code: string) {
        try {
            await navigator.clipboard.writeText(code);
            setCopied(title);
            setTimeout(() => setCopied((c) => (c === title ? null : c)), 1500);
        } catch {
            setCopied(null);
        }
    }
    return (
        <div className="space-y-4 text-[13px] text-[#e2e8f0]">
            <p className="text-[#94a3b8]">Spring Boot 3 and Spring Security 6. The lab leaves imports out of its files. These snippets show them where it matters.</p>
            {CHEATSHEET.map((sec) => (
                <section key={sec.title} aria-label={sec.title}>
                    <h3 className="mb-1 text-sm font-bold uppercase text-[#93c5fd]">
                        {sec.icon} {sec.title}
                    </h3>
                    {sec.snippets.map((s) => (
                        <div key={s.title} className="mb-3 rounded-xl border border-[#334155] bg-[#0b1220]">
                            <div className="flex items-start gap-2 border-b border-[#1e293b] px-3 py-2">
                                <div className="min-w-0 flex-1">
                                    <p className="font-semibold">{s.title}</p>
                                    <p className="text-[#94a3b8]">{s.note}</p>
                                </div>
                                <button type="button" onClick={() => void copy(s.title, s.code)} className="shrink-0 rounded-full border border-[#475569] px-2.5 py-0.5 text-xs hover:bg-[#1e293b]">
                                    {copied === s.title ? "✅ Copied" : "📋 Copy"}
                                </button>
                            </div>
                            <pre className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed text-[#cbd5e1]">{s.code}</pre>
                        </div>
                    ))}
                </section>
            ))}
        </div>
    );
}
