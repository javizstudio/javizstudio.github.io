"use client";

import { useEffect, useState } from "react";
import { type Planet } from "../../space-station/data";
import { wrap360 } from "../../space-station/sim";

export function Slider({ label, value, min, max, step, unit, onChange, show }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void; show?: string }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between gap-2">
                <span>{label}</span>
                <span className="font-mono">{show ?? `${Number(value.toFixed(2))} ${unit}`}</span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#6366f1]" />
        </label>
    );
}

/** Plays frames 0..frames-1 over `ms` after `go` changes. -1 means not started. */
export function usePlayback(frames: number, ms: number, go: number) {
    const [i, setI] = useState(-1);
    useEffect(() => {
        if (!go || !frames) return;
        let raf = 0;
        const t0 = performance.now();
        const tick = (t: number) => {
            const k = Math.min(frames - 1, Math.floor(((t - t0) / ms) * frames));
            setI(k);
            if (k < frames - 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [go, frames, ms]);
    return i;
}

/** The path of the lit part of the Moon, seen from Earth, for an angle α (0 = new). Centre (0,0), radius r. */
export function moonLitPath(alpha: number, r: number): string {
    const a = wrap360(alpha);
    const waxing = a <= 180;
    const eff = waxing ? a : 360 - a;
    const c = Math.cos((eff * Math.PI) / 180);
    const rx = Math.abs(c) * r;
    if (eff < 0.5) return "";
    if (eff > 179.5) return `M0,${-r} A${r},${r} 0 1 1 0,${r} A${r},${r} 0 1 1 0,${-r} Z`;
    // right half circle, then back along the terminator
    const back = c >= 0 ? 0 : 1;
    return `M0,${-r} A${r},${r} 0 0 1 0,${r} A${rx},${r} 0 0 ${back} 0,${-r} Z`;
}

export function MoonDisc({ alpha, r, cx, cy }: { alpha: number; r: number; cx: number; cy: number }) {
    const a = wrap360(alpha);
    const mirror = a > 180;
    return (
        <g transform={`translate(${cx} ${cy})`}>
            <circle r={r} fill="#1e293b" stroke="#475569" strokeWidth={1.5} />
            <path d={moonLitPath(a, r)} fill="#f1f5f9" transform={mirror ? "scale(-1 1)" : undefined} />
            <circle r={r} fill="none" stroke="#94a3b8" strokeWidth={1} />
        </g>
    );
}

const fmt = (n: number) => (n >= 100 ? Math.round(n).toLocaleString("en-US") : String(Number(n.toPrecision(3))));
export function dayText(hours: number): string {
    if (hours >= 48) return `${fmt(hours / 24)} Earth days`;
    return `${fmt(hours)} hours`;
}
export function yearText(days: number): string {
    return days >= 730 ? `${fmt(days / 365.25)} Earth years` : `${fmt(days)} Earth days`;
}

export function PlanetCard({ p }: { p: Planet }) {
    const type = p.type === "rocky" ? "rocky planet" : p.type === "gas" ? "gas giant" : "ice giant";
    return (
        <section className="card-pop p-4 text-sm" aria-live="polite">
            <p className="text-lg font-extrabold">
                <span style={{ color: p.color }}>●</span> {p.name} <span className="text-sm font-semibold text-muted-foreground">({type})</span>
            </p>
            <p className="mt-1 leading-relaxed">{p.fact}</p>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                <dt className="font-semibold">Width</dt>
                <dd>{fmt(p.diameterKm)} km</dd>
                <dt className="font-semibold">From the Sun</dt>
                <dd>
                    {fmt(p.au)} AU ({fmt(p.distMkm)} million km)
                </dd>
                <dt className="font-semibold">One day</dt>
                <dd>{dayText(p.spinHours)}</dd>
                <dt className="font-semibold">One year</dt>
                <dd>{yearText(p.yearDays)}</dd>
                <dt className="font-semibold">Gravity</dt>
                <dd>{fmt(p.gravity / 9.8)}× Earth</dd>
                <dt className="font-semibold">Moons</dt>
                <dd>{p.moons}</dd>
            </dl>
        </section>
    );
}

export const SCENE = "w-full touch-none select-none rounded-3xl border-4 border-[#1e293b] bg-[#050816]";

/** pointer position in SVG units */
export function svgPoint(svg: SVGSVGElement, e: { clientX: number; clientY: number }, w: number, h: number) {
    const r = svg.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * w) / r.width, y: ((e.clientY - r.top) * h) / r.height };
}

/** a small fixed star field behind the scenes (seeded, so it never changes between renders) */
export function stars(n: number, w: number, h: number, seed = 7) {
    let s = seed;
    const rnd = () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
    };
    return Array.from({ length: n }, () => ({ x: rnd() * w, y: rnd() * h, r: 0.4 + rnd() * 1.1, o: 0.25 + rnd() * 0.6 }));
}
export function StarField({ w, h, n = 60, seed = 7 }: { w: number; h: number; n?: number; seed?: number }) {
    return (
        <g>
            {stars(n, w, h, seed).map((s, i) => (
                <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff" opacity={s.o} />
            ))}
        </g>
    );
}
