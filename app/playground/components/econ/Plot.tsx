"use client";

import { useId } from "react";
import type { Bars, Item, Plot, XY } from "../../economy-sim/engine";

const W = 400;
const H = 260;
const ML = 44;
const MR = 12;
const MT = 12;
const MB = 34;

const fmt = (x: number) => (Math.abs(x) >= 100 || Number.isInteger(x) ? String(Math.round(x)) : String(Math.round(x * 10) / 10));
const ticks = (max: number) => {
    const raw = max / 4;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
    const out: number[] = [];
    for (let v = 0; v <= max + 1e-9; v += step) out.push(v);
    return out;
};

function legendOf(items: Item[]) {
    const seen = new Set<string>();
    const out: { label: string; color: string; kind: "line" | "area" | "dot" | "dash" }[] = [];
    for (const it of items) {
        if (!it.label || seen.has(it.label)) continue;
        seen.add(it.label);
        const kind = it.t === "area" ? "area" : it.t === "dot" ? "dot" : it.t === "line" ? (it.dash ? "dash" : "line") : "dash";
        out.push({ label: it.label, color: it.t === "area" ? it.fill : it.color, kind });
    }
    return out;
}

export function XYChart({ plot, alt }: { plot: XY; alt: string }) {
    const clip = useId();
    const pw = W - ML - MR;
    const ph = H - MT - MB;
    const x = (v: number) => ML + (v / plot.xmax) * pw;
    const y = (v: number) => MT + ph - (v / plot.ymax) * ph;
    const path = (pts: [number, number][]) => pts.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
    const legend = legendOf(plot.items);
    return (
        <figure className="flex flex-col gap-2">
            {plot.title && <figcaption className="text-sm font-bold">{plot.title}</figcaption>}
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl bg-[#0f172a]" role="img" aria-label={alt}>
                <defs>
                    <clipPath id={clip}>
                        <rect x={ML} y={MT} width={pw} height={ph} />
                    </clipPath>
                </defs>
                {ticks(plot.ymax).map((t) => (
                    <g key={`y${t}`}>
                        <line x1={ML} x2={W - MR} y1={y(t)} y2={y(t)} stroke="#1e293b" />
                        <text x={ML - 5} y={y(t) + 3} fontSize="9" fill="#94a3b8" textAnchor="end">
                            {fmt(t)}
                        </text>
                    </g>
                ))}
                {ticks(plot.xmax).map((t) => (
                    <g key={`x${t}`}>
                        <line x1={x(t)} x2={x(t)} y1={MT} y2={MT + ph} stroke="#1e293b" />
                        <text x={x(t)} y={MT + ph + 12} fontSize="9" fill="#94a3b8" textAnchor="middle">
                            {fmt(t)}
                        </text>
                    </g>
                ))}
                <line x1={ML} x2={ML} y1={MT} y2={MT + ph} stroke="#64748b" />
                <line x1={ML} x2={W - MR} y1={MT + ph} y2={MT + ph} stroke="#64748b" />
                <text x={ML + pw / 2} y={H - 6} fontSize="10" fill="#cbd5e1" textAnchor="middle">
                    {plot.xlabel}
                </text>
                <text x={10} y={MT + ph / 2} fontSize="10" fill="#cbd5e1" textAnchor="middle" transform={`rotate(-90 10 ${MT + ph / 2})`}>
                    {plot.ylabel}
                </text>
                <g clipPath={`url(#${clip})`}>
                    {plot.items.map((it, i) => {
                        if (it.t === "area") return <polygon key={i} points={path(it.pts)} fill={it.fill} fillOpacity={0.4} stroke={it.fill} strokeOpacity={0.7} strokeWidth={0.5} />;
                        if (it.t === "hline") return <line key={i} x1={ML} x2={W - MR} y1={y(it.v)} y2={y(it.v)} stroke={it.color} strokeDasharray="5 4" strokeWidth={1.5} />;
                        if (it.t === "vline") return <line key={i} x1={x(it.v)} x2={x(it.v)} y1={MT} y2={MT + ph} stroke={it.color} strokeDasharray="5 4" strokeWidth={1.5} />;
                        return null;
                    })}
                    {plot.items.map((it, i) =>
                        it.t === "line" ? <polyline key={i} points={path(it.pts)} fill="none" stroke={it.color} strokeWidth={it.w ?? 2.5} strokeDasharray={it.dash ? "6 4" : undefined} strokeLinejoin="round" strokeLinecap="round" /> : null,
                    )}
                </g>
                {plot.items.map((it, i) => (it.t === "dot" ? <circle key={i} cx={x(it.x)} cy={y(it.y)} r={5} fill={it.color} stroke="#0f172a" strokeWidth={1.5} /> : null))}
            </svg>
            {legend.length > 0 && (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {legend.map((l) => (
                        <li key={l.label} className="flex items-center gap-1.5">
                            <svg width="16" height="10" aria-hidden="true">
                                {l.kind === "area" ? <rect width="16" height="10" rx="2" fill={l.color} fillOpacity={0.5} /> : l.kind === "dot" ? <circle cx="8" cy="5" r="4" fill={l.color} /> : <line x1="0" x2="16" y1="5" y2="5" stroke={l.color} strokeWidth="3" strokeDasharray={l.kind === "dash" ? "4 3" : undefined} />}
                            </svg>
                            {l.label}
                        </li>
                    ))}
                </ul>
            )}
        </figure>
    );
}

export function BarChart({ plot, alt }: { plot: Bars; alt: string }) {
    const BH = 200;
    const hi = Math.max(plot.max ?? 0, ...plot.bars.map((b) => b.value), 1);
    const lo = Math.min(0, ...plot.bars.map((b) => b.value));
    const top = 18;
    const bottom = 26;
    const ph = BH - top - bottom;
    const y = (v: number) => top + ((hi - v) / (hi - lo)) * ph;
    const n = plot.bars.length;
    const slot = (W - 20) / n;
    const bw = Math.min(46, slot * 0.7);
    return (
        <figure className="flex flex-col gap-2">
            {plot.title && <figcaption className="text-sm font-bold">{plot.title}</figcaption>}
            <svg viewBox={`0 0 ${W} ${BH}`} className="w-full rounded-xl bg-[#0f172a]" role="img" aria-label={alt}>
                <line x1={10} x2={W - 10} y1={y(0)} y2={y(0)} stroke="#64748b" />
                {plot.bars.map((b, i) => {
                    const cx = 10 + slot * (i + 0.5);
                    const y0 = y(0);
                    const y1 = y(b.value);
                    const label = `${plot.unit === "$" ? "$" : ""}${fmt(b.value)}${plot.unit === "%" ? "%" : ""}`;
                    return (
                        <g key={`${b.label}${i}`}>
                            <rect x={cx - bw / 2} y={Math.min(y0, y1)} width={bw} height={Math.max(1, Math.abs(y1 - y0))} rx={3} fill={b.color} />
                            <text x={cx} y={b.value >= 0 ? y1 - 4 : y1 + 11} fontSize="10" fill="#e2e8f0" textAnchor="middle">
                                {label}
                            </text>
                            <text x={cx} y={BH - 8} fontSize={n > 8 ? 8 : 10} fill="#94a3b8" textAnchor="middle">
                                {b.label}
                            </text>
                        </g>
                    );
                })}
            </svg>
        </figure>
    );
}

export default function PlotView({ plot, alt }: { plot: Plot; alt: string }) {
    return plot.type === "xy" ? <XYChart plot={plot} alt={alt} /> : <BarChart plot={plot} alt={alt} />;
}
