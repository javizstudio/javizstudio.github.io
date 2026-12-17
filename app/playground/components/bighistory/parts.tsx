"use client";

import type { ReactNode } from "react";
import { SOURCES, CHAPTERS, type BEvent } from "../../big-history/data";
import { formatAgo, type Tick } from "../../big-history/calendar";

export const btn = "rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f97316]";
export const picked = "border-[#f97316] bg-[#fff7ed] text-[#7c2d12]";
export const primaryBtn = "rounded-full bg-[#1e293b] px-5 py-2 font-bold text-white hover:bg-[#334155] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f97316] disabled:opacity-40";

export function Stars({ n, size = "" }: { n: number; size?: string }) {
    return (
        <span className={size} aria-label={`${n} of 3 stars`}>
            {"⭐".repeat(n)}
            <span className="opacity-30">{"⭐".repeat(3 - n)}</span>
        </span>
    );
}

export function EventCard({ e }: { e: BEvent }) {
    const ch = CHAPTERS.find((c) => c.id === e.chapter)!;
    const src = SOURCES[e.src];
    return (
        <article className="card-pop p-4" style={{ borderColor: ch.color }} aria-live="polite">
            <p className="text-sm font-bold" style={{ color: ch.color }}>
                {ch.emoji} {ch.name}
            </p>
            <h3 className="text-xl font-extrabold">
                {e.emoji} {e.title}
            </h3>
            <p className="font-semibold">About {formatAgo(e.ago)}</p>
            <p className="mt-1">{e.text}</p>
            <p className="mt-2 text-sm">
                <a href={src.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                    Source: {src.name}
                </a>
            </p>
        </article>
    );
}

export type Marker = { id: string; pos: number; emoji: string; title: string; tone?: "ok" | "bad" | "sel" };

const TONE: Record<string, string> = { ok: "#16a34a", bad: "#dc2626", sel: "#f97316" };

/** A horizontal line with ticks and emoji markers. Used for the cosmic calendar and for the log timeline. */
export function AxisView({ ticks, markers, selected, onPick, label, ends }: { ticks: Tick[]; markers: Marker[]; selected?: string | null; onPick?: (id: string) => void; label: string; ends?: [string, string] }) {
    const X0 = 18;
    const X1 = 342;
    const x = (p: number) => X0 + p * (X1 - X0);
    // stagger markers that are close together over 3 rows
    const sorted = [...markers].sort((a, b) => a.pos - b.pos);
    const lanes: number[] = [];
    const rowOf = new Map<string, number>();
    for (const m of sorted) {
        let lane = 0;
        while (lane < 3 && lanes[lane] !== undefined && x(m.pos) - lanes[lane] < 26) lane++;
        lane = Math.min(lane, 3);
        lanes[lane] = x(m.pos);
        rowOf.set(m.id, lane);
    }
    const yAxis = 94;
    return (
        <svg viewBox="0 0 360 140" className="w-full rounded-2xl border-2 border-border bg-[#0f172a]" role="img" aria-label={label}>
            <line x1={X0} y1={yAxis} x2={X1} y2={yAxis} stroke="#94a3b8" strokeWidth={3} strokeLinecap="round" />
            {ticks.map((t, i) => (
                <g key={`${i}-${t.label}`}>
                    <line x1={x(t.pos)} y1={yAxis - 5} x2={x(t.pos)} y2={yAxis + 5} stroke="#cbd5e1" strokeWidth={1.5} />
                    {t.label && (
                        <text x={x(t.pos)} y={yAxis + 20} textAnchor="middle" fontSize={9} fill="#e2e8f0" fontWeight={600}>
                            {t.label}
                        </text>
                    )}
                </g>
            ))}
            {ends && (
                <>
                    <text x={X0} y={134} fontSize={8.5} fill="#94a3b8" textAnchor="start">
                        {ends[0]}
                    </text>
                    <text x={X1} y={134} fontSize={8.5} fill="#94a3b8" textAnchor="end">
                        {ends[1]}
                    </text>
                </>
            )}
            {sorted.map((m) => {
                const cx = x(m.pos);
                const row = rowOf.get(m.id) ?? 0;
                const cy = yAxis - 20 - row * 20;
                const isSel = selected === m.id;
                const tone = m.tone ?? (isSel ? "sel" : undefined);
                return (
                    <g key={m.id} onClick={onPick ? () => onPick(m.id) : undefined} style={{ cursor: onPick ? "pointer" : "default" }} role={onPick ? "button" : undefined} aria-label={m.title} tabIndex={onPick ? 0 : undefined} onKeyDown={onPick ? (ev) => (ev.key === "Enter" || ev.key === " ") && onPick(m.id) : undefined}>
                        <line x1={cx} y1={cy + 9} x2={cx} y2={yAxis} stroke={tone ? TONE[tone] : "#64748b"} strokeWidth={1.5} />
                        <circle cx={cx} cy={cy} r={10} fill={isSel ? "#fff7ed" : "#1e293b"} stroke={tone ? TONE[tone] : "#64748b"} strokeWidth={tone ? 2.5 : 1.5} />
                        <text x={cx} y={cy + 5} textAnchor="middle" fontSize={13}>
                            {m.emoji}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

function swap<T>(list: T[], i: number, d: number): T[] {
    const j = i + d;
    if (j < 0 || j >= list.length) return list;
    const out = [...list];
    [out[i], out[j]] = [out[j], out[i]];
    return out;
}
export { swap };

/** Cards you can move up and down. */
export function Reorder({ items, onMove, locked, marks }: { items: { key: string; title: string; note?: string }[]; onMove: (i: number, d: number) => void; locked: boolean; marks?: (boolean | null)[] }) {
    return (
        <ol className="flex flex-col gap-2">
            {items.map((it, i) => (
                <li key={it.key} className={`flex items-center gap-2 rounded-xl border-2 bg-card p-2 ${marks?.[i] === true ? "border-[#16a34a] bg-[#f0fdf4]" : marks?.[i] === false ? "border-[#dc2626] bg-[#fef2f2]" : "border-border"}`}>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#1e293b] text-sm font-extrabold text-white">{i + 1}</span>
                    <span className="flex-1 font-semibold">
                        {it.note && <span aria-hidden> {it.note} </span>}
                        {it.title}
                    </span>
                    <button type="button" disabled={locked || i === 0} onClick={() => onMove(i, -1)} className="h-11 w-11 rounded-lg border-2 border-border text-lg hover:bg-accent disabled:opacity-30" aria-label={`Move "${it.title}" up`}>
                        ▲
                    </button>
                    <button type="button" disabled={locked || i === items.length - 1} onClick={() => onMove(i, 1)} className="h-11 w-11 rounded-lg border-2 border-border text-lg hover:bg-accent disabled:opacity-30" aria-label={`Move "${it.title}" down`}>
                        ▼
                    </button>
                </li>
            ))}
        </ol>
    );
}

export function Panel({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "good" | "bad" | "info" }) {
    const c = tone === "good" ? "border-[#16a34a] bg-[#dcfce7] text-[#14532d]" : tone === "bad" ? "border-[#dc2626] bg-[#fee2e2] text-[#7f1d1d]" : tone === "info" ? "border-[#0369a1] bg-[#e0f2fe] text-[#0c4a6e]" : "border-border bg-card";
    return (
        <p role="status" className={`rounded-2xl border-2 p-3 font-semibold ${c}`}>
            {children}
        </p>
    );
}
