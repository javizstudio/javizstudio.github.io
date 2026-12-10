"use client";

import { useState } from "react";
import { parseToken, type Frame, type Program } from "../../java-concurrency/engine";
import { laneColor } from "./Views";

/** The schedule: row 1 runs first. Each row says which thread takes the next step. Move rows to change the interleaving. */
export function Timeline({ prog, order, preview, activeRow, locked, onMove, onReorder }: { prog: Program; order: string[]; preview: Frame[]; activeRow: number | null; locked: boolean; onMove: (i: number, dir: -1 | 1) => void; onReorder: (from: number, to: number) => void }) {
    const [drag, setDrag] = useState<number | null>(null);
    const [over, setOver] = useState<number | null>(null);
    const n = Math.min(prog.threads.length, 6);
    return (
        <div aria-label="Schedule" className="rounded-2xl border-2 border-border bg-card p-2">
            <div className="grid gap-1.5" style={{ gridTemplateColumns: `1.25rem repeat(${n}, minmax(0, 1fr))` }}>
                <span />
                {prog.threads.slice(0, n).map((t, i) => (
                    <div key={t.id} className="rounded-lg px-2 py-0.5 text-center text-xs font-bold text-[#0f172a]" style={{ background: laneColor(i) }}>
                        {t.name}
                    </div>
                ))}
                {order.map((tok, i) => {
                    const pt = parseToken(tok);
                    const col = prog.threads.findIndex((t) => t.id === pt.id);
                    if (col < 0 || col >= n) return null;
                    const f = preview[i + 1];
                    const text = f ? (f.skipped ? "⏳ blocked, skipped" : (f.ev?.text ?? "")) : "…";
                    const active = activeRow === i;
                    return (
                        <div key={i} className="contents" onDragOver={(e) => (drag !== null && !locked ? (e.preventDefault(), setOver(i)) : undefined)} onDrop={() => (drag !== null && !locked ? (onReorder(drag, i), setDrag(null), setOver(null)) : undefined)}>
                            <span className="self-center text-center text-[10px] text-muted-foreground">{i + 1}</span>
                            {prog.threads.slice(0, n).map((t, c) => (
                                <div key={t.id} className="min-h-0">
                                    {c === col && (
                                        <div
                                            draggable={!locked}
                                            onDragStart={() => setDrag(i)}
                                            onDragEnd={() => (setDrag(null), setOver(null))}
                                            className={`flex items-start gap-1 rounded-lg border-2 px-1.5 py-1 text-[11.5px] leading-snug text-[#0f172a] ${active ? "ring-2 ring-[#facc15]" : ""} ${over === i && drag !== i ? "outline-2 outline-dashed outline-[#475569]" : ""} ${locked ? "" : "cursor-grab"} ${f?.skipped ? "opacity-60" : ""}`}
                                            style={{ background: `${laneColor(col)}55`, borderColor: laneColor(col) }}
                                        >
                                            <span className="min-w-0 flex-1 break-words font-mono text-foreground">
                                                <b>{tok}</b> {text}
                                            </span>
                                            {!locked && (
                                                <span className="flex shrink-0 flex-col">
                                                    <button type="button" aria-label={`Move row ${i + 1} up`} disabled={i === 0} onClick={() => onMove(i, -1)} className="rounded px-1 text-xs leading-none text-foreground hover:bg-white/60 disabled:opacity-25">
                                                        ▲
                                                    </button>
                                                    <button type="button" aria-label={`Move row ${i + 1} down`} disabled={i === order.length - 1} onClick={() => onMove(i, 1)} className="rounded px-1 text-xs leading-none text-foreground hover:bg-white/60 disabled:opacity-25">
                                                        ▼
                                                    </button>
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
