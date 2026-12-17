"use client";

import { useState } from "react";
import type { Lane, Step } from "../../jpa-lab/engine";

export const LANE_STYLE: Record<Lane, { name: string; bg: string; text: string; border: string }> = {
    A: { name: "Lane A", bg: "bg-[#dbeafe]", text: "text-[#1e3a8a]", border: "border-[#60a5fa]" },
    B: { name: "Lane B", bg: "bg-[#fce7f3]", text: "text-[#831843]", border: "border-[#f472b6]" },
    C: { name: "Lane C", bg: "bg-[#dcfce7]", text: "text-[#14532d]", border: "border-[#4ade80]" },
};

/** The steps of all lanes in one list. The row order is the order in time. Each step sits in its lane's column. */
export function Timeline({ steps, order, lanes, activeId, locked, onMove, onReorder }: { steps: Step[]; order: string[]; lanes: Lane[]; activeId: string | null; locked: boolean; onMove: (index: number, dir: -1 | 1) => void; onReorder: (from: number, to: number) => void }) {
    const [drag, setDrag] = useState<number | null>(null);
    const [over, setOver] = useState<number | null>(null);
    const byId = Object.fromEntries(steps.map((s) => [s.id, s]));
    return (
        <div aria-label="Timeline" className="rounded-2xl border-2 border-border bg-card p-2">
            <div className="grid gap-1.5" style={{ gridTemplateColumns: `1.25rem repeat(${lanes.length}, minmax(0, 1fr))` }}>
                <span />
                {lanes.map((l) => (
                    <div key={l} className={`rounded-lg px-2 py-0.5 text-center text-xs font-bold ${LANE_STYLE[l].bg} ${LANE_STYLE[l].text}`}>
                        {LANE_STYLE[l].name}
                    </div>
                ))}
                {order.map((id, i) => {
                    const s = byId[id];
                    if (!s) return null;
                    const col = lanes.indexOf(s.lane);
                    const st = LANE_STYLE[s.lane];
                    const active = id === activeId;
                    return (
                        <div key={id} className="contents" onDragOver={(e) => (drag !== null && !locked ? (e.preventDefault(), setOver(i)) : undefined)} onDrop={() => (drag !== null && !locked ? (onReorder(drag, i), setDrag(null), setOver(null)) : undefined)}>
                            <span className="self-center text-center text-[10px] text-muted-foreground">{i + 1}</span>
                            {lanes.map((l, c) => (
                                <div key={l} className="min-h-0">
                                    {c === col && (
                                        <div
                                            draggable={!locked}
                                            onDragStart={() => setDrag(i)}
                                            onDragEnd={() => (setDrag(null), setOver(null))}
                                            className={`flex items-start gap-1 rounded-lg border-2 px-1.5 py-1 text-[11.5px] leading-snug ${st.bg} ${st.text} ${st.border} ${active ? "ring-2 ring-[#facc15]" : ""} ${over === i && drag !== i ? "outline-2 outline-dashed outline-[#475569]" : ""} ${locked ? "" : "cursor-grab"}`}
                                        >
                                            <span className="min-w-0 flex-1 break-words font-mono">
                                                <b>{s.id}</b> {s.label}
                                            </span>
                                            {!locked && (
                                                <span className="flex shrink-0 flex-col">
                                                    <button type="button" aria-label={`Move ${s.id} up`} disabled={i === 0} onClick={() => onMove(i, -1)} className="rounded px-1 text-xs leading-none hover:bg-white/60 disabled:opacity-25">
                                                        ▲
                                                    </button>
                                                    <button type="button" aria-label={`Move ${s.id} down`} disabled={i === order.length - 1} onClick={() => onMove(i, 1)} className="rounded px-1 text-xs leading-none hover:bg-white/60 disabled:opacity-25">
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
