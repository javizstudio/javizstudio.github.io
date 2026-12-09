"use client";

import type { ReactNode } from "react";
import type { Mission } from "../../crypto-lab/missions";

export type LabProps = { mission: Mission; answer: string; setAnswer: (s: string) => void };

/** A dark panel with a small title. */
export function Box({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
    return (
        <div className={`rounded-2xl border border-[#334155] bg-[#111c33] p-3 ${className}`}>
            {title && <h3 className="mb-2 text-xs font-bold tracking-wide text-[#93c5fd] uppercase">{title}</h3>}
            {children}
        </div>
    );
}

export function Mono({ children, className = "" }: { children: ReactNode; className?: string }) {
    return <code className={`font-mono text-[12.5px] break-all text-[#e2e8f0] ${className}`}>{children}</code>;
}

export function Btn({ onClick, children, disabled, tone = "plain" }: { onClick: () => void; children: ReactNode; disabled?: boolean; tone?: "plain" | "go" | "warn" }) {
    const c = tone === "go" ? "bg-[#4ade80] text-[#0f172a]" : tone === "warn" ? "bg-[#fb7185] text-[#0f172a]" : "border border-[#475569] hover:bg-[#1e293b]";
    return (
        <button type="button" onClick={onClick} disabled={disabled} className={`rounded-full px-3 py-1 text-sm font-semibold disabled:opacity-40 ${c}`}>
            {children}
        </button>
    );
}

export function Field({ label, value, onChange, mono = true, placeholder, className = "", type = "text", max }: { label: string; value: string; onChange: (s: string) => void; mono?: boolean; placeholder?: string; className?: string; type?: string; max?: number }) {
    return (
        <label className={`block text-xs text-[#94a3b8] ${className}`}>
            {label}
            <input
                type={type}
                value={value}
                maxLength={max}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className={`mt-0.5 w-full rounded-lg border border-[#334155] bg-[#0f172a] px-2 py-1 text-sm text-[#e2e8f0] outline-none focus:border-[#60a5fa] ${mono ? "font-mono" : ""}`}
            />
        </label>
    );
}

/** A hex string shown in groups, with a highlighted prefix. */
export function HexView({ hex, mark = 0, className = "" }: { hex: string; mark?: number; className?: string }) {
    return (
        <Mono className={className}>
            <span className="text-[#fde68a]">{hex.slice(0, mark)}</span>
            {hex.slice(mark)}
        </Mono>
    );
}

export const randomHex = (n: number): string => {
    const b = new Uint8Array(n);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
};

export function Note({ children }: { children: ReactNode }) {
    return <p className="text-xs leading-relaxed text-[#94a3b8]">{children}</p>;
}

export function Toy({ children }: { children?: ReactNode }) {
    return <p className="rounded-lg bg-[#3b1d1d] px-2 py-1 text-xs text-[#fca5a5]">⚠ {children ?? "Toy sizes and demo keys. Insecure on purpose. In real software use a vetted library."}</p>;
}
