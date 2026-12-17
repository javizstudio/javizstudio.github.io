"use client";

import type { Level, State } from "../../rock-lab/levels";

export type Of<K extends Level["kind"]> = Extract<Level, { kind: K }>;
export interface SceneProps<K extends Level["kind"]> {
    level: Of<K>;
    state: State;
    set: (s: State) => void;
}

export function Slider({ label, value, min, max, step, unit, onChange, shown }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void; shown?: string }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between gap-2">
                <span>{label}</span>
                <span className="font-mono">{shown ?? `${Number(value.toFixed(3)).toLocaleString("en-US")} ${unit}`}</span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 h-8 w-full accent-[#ea580c]" />
        </label>
    );
}

export function Frame({ viewBox, children, label }: { viewBox: string; children: React.ReactNode; label: string }) {
    return (
        <svg viewBox={viewBox} role="img" aria-label={label} className="w-full touch-none select-none rounded-xl border-2 border-border bg-[#f1f5f9]">
            {children}
        </svg>
    );
}

/** Turns a pointer position into SVG coordinates */
export function svgPoint(svg: SVGSVGElement, e: { clientX: number; clientY: number }, w: number, h: number) {
    const r = svg.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * w) / r.width, y: ((e.clientY - r.top) * h) / r.height };
}

export function Chip({ children, tone = "plain" }: { children: React.ReactNode; tone?: "plain" | "good" | "bad" }) {
    const c = tone === "good" ? "border-[#16a34a] bg-[#dcfce7] text-[#14532d]" : tone === "bad" ? "border-[#dc2626] bg-[#fee2e2] text-[#7f1d1d]" : "border-border bg-card";
    return <span className={`inline-block rounded-full border-2 px-3 py-1 text-sm font-semibold ${c}`}>{children}</span>;
}
