"use client";

import { HOMININS, hominById } from "../../big-history/data";

const W = 360;
const H = 300;
const Y_TOP = 26;
const Y_BOTTOM = 270;
const MAX_AGO = 7.1e6;
const COLORS = ["#0369a1", "#15803d", "#b45309", "#be185d", "#7c3aed", "#0e7490", "#c2410c", "#4d7c0f", "#1d4ed8"];

/** Older is lower. A square root scale gives the busy last 2 million years more room. */
const yOf = (ago: number) => Y_TOP + (Y_BOTTOM - Y_TOP) * Math.sqrt(Math.max(0, ago) / MAX_AGO);
const xOf = (x: number) => 24 + (x / 100) * (W - 48);

/** The nearest ancestor that is also in the set, so a smaller puzzle still has a connected tree */
export const nearestParent = (id: string, ids: string[]): string | null => {
    let cur = hominById(id).parent;
    while (cur && !ids.includes(cur)) cur = hominById(cur).parent;
    return cur;
};

export default function FamilyTree({ ids, nameOf, onTap, selectedSlot, letters }: { ids: string[]; nameOf: (id: string) => string | null; onTap?: (id: string) => void; selectedSlot?: string | null; letters?: boolean }) {
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-2xl border-2 border-border bg-[#fefce8]" role="img" aria-label="A simplified family tree of early humans. Older species are lower down.">
            {[0, 1e6, 2e6, 3e6, 4e6, 5e6, 6e6, 7e6].map((a) => (
                <g key={a}>
                    <line x1={0} y1={yOf(a)} x2={W} y2={yOf(a)} stroke="#e7e5e4" strokeWidth={1} strokeDasharray="3 4" />
                    <text x={W - 4} y={yOf(a) - 2} textAnchor="end" fontSize={8} fill="#78716c">
                        {a === 0 ? "today" : `${a / 1e6} m years ago`}
                    </text>
                </g>
            ))}
            {ids.map((id, i) => {
                const h = hominById(id);
                const x = xOf(h.x);
                const y1 = yOf(h.hi);
                const y0 = yOf(h.lo);
                const parent = nearestParent(id, ids);
                const color = COLORS[HOMININS.findIndex((p) => p.id === id) % COLORS.length];
                let link = null;
                if (parent) {
                    const p = hominById(parent);
                    const px = xOf(p.x);
                    const py = Math.min(yOf(p.hi), Math.max(yOf(p.lo), y1));
                    link = <path d={`M ${px} ${py} C ${px} ${(py + y1) / 2}, ${x} ${(py + y1) / 2}, ${x} ${y1}`} fill="none" stroke="#78716c" strokeWidth={2} />;
                }
                const name = nameOf(id);
                const labelRight = x < 240;
                const selected = selectedSlot === id;
                return (
                    <g key={id}>
                        {link}
                        <rect x={x - 4} y={Math.min(y0, y1 - 1)} width={8} height={Math.max(2, y1 - y0)} rx={4} fill={color} opacity={0.85} />
                        <g onClick={onTap ? () => onTap(id) : undefined} style={{ cursor: onTap ? "pointer" : "default" }} role={onTap ? "button" : undefined} tabIndex={onTap ? 0 : undefined} aria-label={letters ? `Branch ${String.fromCharCode(65 + i)}` : hominById(id).name} onKeyDown={onTap ? (ev) => (ev.key === "Enter" || ev.key === " ") && onTap(id) : undefined}>
                            <circle cx={x} cy={y1} r={11} fill={name ? "#ffffff" : "#fff7ed"} stroke={selected ? "#f97316" : color} strokeWidth={selected ? 4 : 2.5} />
                            <text x={x} y={y1 + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill="#1c1917">
                                {letters && !name ? String.fromCharCode(65 + i) : hominById(id).emoji}
                            </text>
                            {name && (
                                <text x={labelRight ? x + 15 : x - 15} y={y1 + 3.5} textAnchor={labelRight ? "start" : "end"} fontSize={9.5} fontWeight={700} fill="#1c1917">
                                    {name}
                                </text>
                            )}
                        </g>
                    </g>
                );
            })}
        </svg>
    );
}
