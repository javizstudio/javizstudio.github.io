"use client";

import type { ReactNode } from "react";
import type { LaunchHost } from "../../launch-lab/host";

/** Run something against the world, then redraw. A string it returns is printed in the terminal. */
export type Act = (fn: (h: LaunchHost) => string | void) => void;
export type PanelProps = { h: LaunchHost; act: Act };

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

export function Btn({ children, onClick, disabled, tone = "plain", title }: { children: ReactNode; onClick: () => void; disabled?: boolean; tone?: "plain" | "go" | "warn"; title?: string }) {
    const cls = tone === "go" ? "bg-[#16a34a] text-white" : tone === "warn" ? "border-[#dc2626] bg-[#fee2e2] text-[#991b1b]" : "border-border bg-background hover:bg-accent";
    return (
        <button type="button" title={title} onClick={onClick} disabled={disabled} className={`rounded-full border-2 border-transparent px-3 py-1 text-sm font-semibold disabled:opacity-40 ${cls}`}>
            {children}
        </button>
    );
}

export function Badge({ children, color }: { children: ReactNode; color: string }) {
    return (
        <span className="rounded-full px-2 py-0.5 text-xs font-bold text-white" style={{ background: color }}>
            {children}
        </span>
    );
}

export const Mono = ({ children }: { children: ReactNode }) => <code className="break-all rounded bg-muted px-1 font-mono text-xs">{children}</code>;

export function Field({ label, value, onChange, placeholder, wide }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; wide?: boolean }) {
    return (
        <label className={`flex flex-col gap-0.5 text-xs font-semibold ${wide ? "min-w-56 flex-1" : ""}`}>
            {label}
            <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} autoComplete="off" className="rounded-lg border-2 border-border bg-background px-2 py-1 font-mono text-sm font-normal" />
        </label>
    );
}

export const shorten = (s: string, n = 28) => (s.length > n ? `${s.slice(0, n - 8)}…${s.slice(-6)}` : s);
