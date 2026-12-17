"use client";

import type { ReactNode } from "react";

export function Card({ title, children, accent = "#94a3b8", right }: { title: ReactNode; children: ReactNode; accent?: string; right?: ReactNode }) {
    return (
        <section className="rounded-2xl border-2 bg-card p-3 text-sm" style={{ borderColor: accent }}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">{title}</h3>
                {right}
            </div>
            {children}
        </section>
    );
}

export function Btn({ children, onClick, disabled, tone = "plain", title, small }: { children: ReactNode; onClick: () => void; disabled?: boolean; tone?: "plain" | "go" | "warn" | "bad"; title?: string; small?: boolean }) {
    const cls = tone === "go" ? "bg-[#16a34a] text-white" : tone === "warn" ? "border-[#f59e0b] bg-[#fffbeb] text-[#78350f]" : tone === "bad" ? "border-[#dc2626] bg-[#fee2e2] text-[#991b1b]" : "border-border bg-background hover:bg-accent";
    return (
        <button type="button" title={title} onClick={onClick} disabled={disabled} className={`rounded-full border-2 border-transparent font-semibold disabled:opacity-40 ${small ? "px-2.5 py-0.5 text-xs" : "px-3 py-1 text-sm"} ${cls}`}>
            {children}
        </button>
    );
}

export const Mono = ({ children, className = "" }: { children: ReactNode; className?: string }) => <code className={`break-all rounded bg-muted px-1 font-mono text-xs ${className}`}>{children}</code>;

export function Pill({ children, color }: { children: ReactNode; color: string }) {
    return (
        <span className="rounded-full px-2 py-0.5 text-xs font-bold text-white" style={{ background: color }}>
            {children}
        </span>
    );
}
