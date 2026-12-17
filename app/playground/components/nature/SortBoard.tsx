"use client";

import { useState } from "react";
import type { SortItem } from "../../nature-lab/nature";
import { Art } from "./Art";
import { Ghost, useDrag, type BoardProps } from "./drag";

function Chip({ item, bad = false, selected = false, ok = false }: { item: SortItem; bad?: boolean; selected?: boolean; ok?: boolean }) {
    return (
        <span className={`flex items-center gap-1.5 rounded-xl border-2 bg-white px-2 py-1 ${ok ? "border-[#22c55e] bg-[#dcfce7]" : bad ? "border-[#ef4444] bg-[#fee2e2]" : selected ? "border-[#f97316] bg-[#ffedd5]" : "border-[#cbd5e1]"}`}>
            <Art art={item.art} size={32} />
            <span className="text-left text-sm font-bold leading-tight">{item.label}</span>
        </span>
    );
}

export default function SortBoard({ level, state, setState, marks, win, sound }: BoardProps<"sort">) {
    const [sel, setSel] = useState<string | null>(null);
    const byId = new Map(level.items.map((i) => [i.id, i]));

    function put(id: string, bin: string | null) {
        if (win) return;
        setState({ kind: "sort", put: { ...state.put, [id]: bin } });
        setSel(null);
        sound("pop");
    }
    const { drag, bind } = useDrag(
        (id, zone) => {
            if (zone === "tray") put(id, null);
            else if (zone?.startsWith("bin-")) put(id, zone.slice(4));
        },
        (id) => !win && setSel((s) => (s === id ? null : id)),
    );
    const unplaced = level.items.filter((i) => state.put[i.id] === null);
    const dragged = drag ? byId.get(drag.id) : null;
    const cols = level.bins.length >= 5 ? "sm:grid-cols-3" : level.bins.length === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3";

    return (
        <div className="flex flex-col gap-3 rounded-3xl border-4 border-[#1e293b] bg-[#e0f2fe] p-3 sm:p-4">
            {!win && (
                <div data-drop="tray" onClick={() => sel && put(sel, null)} className="flex min-h-[4.2rem] flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#94a3b8] bg-white/70 p-2" aria-label="Cards to sort">
                    {unplaced.length === 0 && <span className="text-sm font-semibold text-[#64748b]">All cards are sorted. Press Check!</span>}
                    {unplaced.map((i) => (
                        <button key={i.id} type="button" {...bind(i.id)} onClick={(e) => e.stopPropagation()} className="touch-none" aria-label={`${i.label}. Press to pick up, then press a group.`}>
                            <Chip item={i} selected={sel === i.id} />
                        </button>
                    ))}
                </div>
            )}
            <div className={`grid grid-cols-1 gap-3 ${cols}`}>
                {level.bins.map((b) => {
                    const inside = level.items.filter((i) => state.put[i.id] === b.id);
                    return (
                        <div key={b.id} data-drop={`bin-${b.id}`} onClick={() => sel && put(sel, b.id)} className={`flex min-h-[7rem] flex-col gap-2 rounded-2xl border-2 p-2 ${sel ? "border-[#f97316] bg-[#fff7ed]" : "border-[#38bdf8] bg-white/80"}`} aria-label={`Group: ${b.label}`}>
                            <span className="flex items-center gap-2">
                                <Art art={b.art} size={30} />
                                <span className="text-sm font-extrabold leading-tight">{b.label}</span>
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                                {inside.map((i) =>
                                    win ? (
                                        <span key={i.id} title={i.note}>
                                            <Chip item={i} ok />
                                        </span>
                                    ) : (
                                        <button key={i.id} type="button" {...bind(i.id)} onClick={(e) => e.stopPropagation()} className="touch-none" aria-label={`${i.label}, in ${b.label}`}>
                                            <Chip item={i} bad={marks.includes(i.id)} selected={sel === i.id} />
                                        </button>
                                    ),
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
            {win && level.items.some((i) => i.note) && (
                <ul className="flex flex-col gap-1 rounded-2xl bg-white/80 p-3 text-sm font-semibold">
                    {level.items.filter((i) => i.note).map((i) => (
                        <li key={i.id}>
                            {i.art.startsWith("svg:") ? "" : i.art} {i.note}
                        </li>
                    ))}
                </ul>
            )}
            {!win && <p className="text-center text-xs font-semibold text-[#0369a1]">Drag a card into a group. Or tap a card, then tap a group.</p>}
            <Ghost at={drag}>{dragged && <Chip item={dragged} />}</Ghost>
        </div>
    );
}
