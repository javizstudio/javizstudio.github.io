"use client";

import { useEffect, useState } from "react";
import type { Item } from "../../nature-lab/data";
import { Art } from "./Art";
import { Ghost, useDrag, type BoardProps } from "./drag";

function Card({ item, active = false, bad = false, selected = false }: { item: Item; active?: boolean; bad?: boolean; selected?: boolean }) {
    return (
        <span className={`flex w-24 flex-col items-center gap-1 rounded-2xl border-2 bg-white px-1 py-2 text-center transition-transform duration-300 sm:w-28 ${active ? "scale-110 border-[#22c55e] bg-[#dcfce7]" : bad ? "border-[#ef4444] bg-[#fee2e2]" : selected ? "border-[#f97316] bg-[#ffedd5]" : "border-[#cbd5e1]"}`}>
            <Art art={item.art} size={48} />
            <span className="text-xs font-bold leading-tight">{item.label}</span>
        </span>
    );
}

export default function OrderBoard({ level, state, setState, marks, win, sound }: BoardProps<"order">) {
    const [sel, setSel] = useState<string | null>(null);
    const [step, setStep] = useState(-1);
    const byId = new Map(level.stages.map((s) => [s.id, s]));
    const inTray = level.tray.filter((id) => !state.placed.includes(id));

    function place(id: string, slot: number | null) {
        if (win) return;
        const next = state.placed.map((p) => (p === id ? null : p));
        if (slot !== null) next[slot] = id;
        setState({ kind: "order", placed: next });
        setSel(null);
        sound("pop");
    }
    const { drag, bind } = useDrag(
        (id, zone) => {
            if (zone === "tray") place(id, null);
            else if (zone?.startsWith("slot-")) place(id, Number(zone.slice(5)));
        },
        (id) => !win && setSel((s) => (s === id ? null : id)),
    );

    // the little "growing" animation after a correct answer
    useEffect(() => {
        if (!win) return;
        const n = level.stages.length;
        let i = 0;
        const first = setTimeout(() => setStep(0), 0);
        const t = setInterval(() => {
            i = (i + 1) % (n + 1);
            setStep(i >= n ? -1 : i);
        }, 900);
        return () => {
            clearTimeout(first);
            clearInterval(t);
        };
    }, [win, level.stages.length]);

    const dragged = drag ? byId.get(drag.id) : null;
    return (
        <div className="flex flex-col gap-4 rounded-3xl border-4 border-[#1e293b] bg-[#ecfccb] p-3 sm:p-4">
            <div className="flex flex-wrap items-start justify-center gap-1 sm:gap-2" role="list" aria-label="Stages in order">
                {level.stages.map((st, i) => {
                    const id = state.placed[i];
                    const item = id ? byId.get(id) : null;
                    return (
                        <div key={i} className="flex items-center gap-1 sm:gap-2">
                            <div
                                role="listitem"
                                data-drop={`slot-${i}`}
                                onClick={() => sel && place(sel, i)}
                                className={`relative flex min-h-[8.2rem] w-[6.4rem] items-center justify-center rounded-2xl border-2 border-dashed p-0.5 sm:w-[7.4rem] ${sel ? "border-[#f97316] bg-[#fff7ed]" : "border-[#65a30d] bg-white/60"}`}
                                aria-label={`Step ${i + 1}${item ? `: ${item.label}` : ", empty"}`}
                            >
                                <span className="absolute -left-1 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#1e293b] text-xs font-extrabold text-white">{i + 1}</span>
                                {item ? (
                                    <button type="button" {...bind(item.id)} onClick={(e) => e.stopPropagation()} disabled={win} className="touch-none" aria-label={`${item.label}, step ${i + 1}`}>
                                        <Card item={item} active={win && step === i} bad={marks.includes(`slot-${i}`)} selected={sel === item.id} />
                                    </button>
                                ) : (
                                    <span className="text-3xl opacity-25">{st ? "❔" : ""}</span>
                                )}
                            </div>
                            {i < level.stages.length - 1 && <span className="text-xl font-extrabold text-[#65a30d]">➜</span>}
                        </div>
                    );
                })}
            </div>
            {win ? (
                <p className="min-h-[3rem] rounded-2xl bg-white/80 p-3 text-center font-bold">{step >= 0 ? `${level.stages[step].label}: ${level.stages[step].note ?? ""}` : "And the cycle begins again! 🔁"}</p>
            ) : (
                <div data-drop="tray" onClick={() => sel && place(sel, null)} className="flex min-h-[8.2rem] flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#94a3b8] bg-white/70 p-2" aria-label="Cards to place">
                    {inTray.length === 0 && <span className="text-sm font-semibold text-[#64748b]">All cards are placed. Press Check!</span>}
                    {inTray.map((id) => (
                        <button key={id} type="button" {...bind(id)} onClick={(e) => e.stopPropagation()} className="touch-none" aria-label={`${byId.get(id)!.label}. Press to pick up, then press a box.`}>
                            <Card item={byId.get(id)!} selected={sel === id} />
                        </button>
                    ))}
                </div>
            )}
            {!win && <p className="text-center text-xs font-semibold text-[#4d7c0f]">Drag a card to a numbered box. Or tap a card, then tap a box.</p>}
            <Ghost at={drag}>{dragged && <Card item={dragged} />}</Ghost>
        </div>
    );
}
