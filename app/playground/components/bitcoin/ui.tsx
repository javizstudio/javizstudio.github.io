"use client";

import type { ReactNode } from "react";
import type { Answer, Mission } from "../../bitcoin-lab/missions";

/** What every lab gets: its mission and a way to report the current answer. */
export type LabProps = { mission: Mission; onAnswer: (a: Answer) => void };

export const short = (h: string, n = 8) => (h.length > n * 2 + 1 ? `${h.slice(0, n)}…${h.slice(-4)}` : h);

export function Box({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
    return (
        <div className={`rounded-2xl border-2 border-border bg-background p-3 ${className}`}>
            {title && <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">{title}</p>}
            {children}
        </div>
    );
}

export function Mono({ children, className = "" }: { children: ReactNode; className?: string }) {
    return <code className={`block break-all rounded-lg bg-[#0f172a] px-2 py-1.5 font-mono text-[12px] leading-snug text-[#e2e8f0] ${className}`}>{children}</code>;
}

export function Btn({ onClick, children, disabled, tone = "plain", title }: { onClick: () => void; children: ReactNode; disabled?: boolean; tone?: "plain" | "go" | "warn"; title?: string }) {
    const color = tone === "go" ? "border-primary bg-primary text-primary-foreground" : tone === "warn" ? "border-coral bg-coral/30" : "border-border bg-card hover:bg-accent";
    return (
        <button type="button" title={title} disabled={disabled} onClick={onClick} className={`rounded-full border-2 px-3 py-1 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${color}`}>
            {children}
        </button>
    );
}

export function Slider({ label, value, min, max, step = 1, onChange, show }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; show?: string }) {
    return (
        <label className="block text-sm font-semibold">
            <span className="flex justify-between gap-2">
                <span>{label}</span>
                <span className="font-mono">{show ?? value}</span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#f97316]" />
        </label>
    );
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "good" | "bad" }) {
    const c = tone === "good" ? "border-mint bg-mint/20" : tone === "bad" ? "border-coral bg-coral/20" : "border-border bg-muted/50";
    return <p className={`rounded-xl border-2 px-3 py-2 text-sm ${c}`}>{children}</p>;
}

/** Hash text with the leading zero digits highlighted. */
export function ZeroHash({ hash }: { hash: string }) {
    const m = /^0*/.exec(hash)![0];
    return (
        <Mono>
            <span className="text-[#4ade80]">{m}</span>
            {hash.slice(m.length)}
        </Mono>
    );
}
