"use client";

import type { Switch } from "../../next-lab/types";

/** A dark code box. */
export function CodeBox({ code, label }: { code: string; label?: string }) {
    return (
        <pre aria-label={label ?? "Code"} className="overflow-x-auto rounded-2xl border-4 border-[#1e293b] bg-[#0f172a] p-3 font-mono text-[12.5px] leading-relaxed text-[#e2e8f0]">
            {code}
        </pre>
    );
}

/** One switch as a row of buttons. */
export function SwitchRow({ sw, value, onChange }: { sw: Switch; value: string; onChange: (v: string) => void }) {
    return (
        <div>
            <p className="mb-1 text-sm font-bold">{sw.label}</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={sw.label}>
                {sw.options.map((o) => (
                    <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={value === o.value}
                        onClick={() => onChange(o.value)}
                        className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${value === o.value ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}
                    >
                        {value === o.value ? "● " : "○ "}
                        {o.label}
                    </button>
                ))}
            </div>
        </div>
    );
}
