"use client";

import { useState } from "react";
import { LAYOUTS, PALETTE, blankBuild, buildFlag, type BuildAnswer, type Layout } from "../../world-explorer/flags";
import { FlagView } from "./Flag";

export default function FlagBuilder({ onCheck }: { onCheck: (a: BuildAnswer) => void }) {
    const [draft, setDraft] = useState<BuildAnswer>(blankBuild);
    const layout = LAYOUTS.find((l) => l.id === draft.layout)!;
    const setLayout = (id: Layout) => setDraft((d) => ({ ...d, layout: id }));
    const setColor = (slot: number, name: string) => setDraft((d) => ({ ...d, colors: d.colors.map((c, i) => (i === slot ? name : c)) }));
    return (
        <div className="flex flex-col gap-3">
            <div>
                <p className="mb-1 text-sm font-bold">1. Pattern</p>
                <div className="flex flex-wrap gap-2">
                    {LAYOUTS.map((l) => (
                        <button key={l.id} type="button" onClick={() => setLayout(l.id)} aria-pressed={draft.layout === l.id} className={`rounded-xl border-2 px-3 py-1 text-sm font-semibold ${draft.layout === l.id ? "border-[#f97316] bg-[#fff7ed]" : "border-border bg-card"}`}>
                            {l.label}
                        </button>
                    ))}
                </div>
            </div>
            <div>
                <p className="mb-1 text-sm font-bold">2. Colours</p>
                <div className="flex flex-col gap-2">
                    {layout.slots.map((slot, i) => (
                        <div key={slot} className="flex flex-wrap items-center gap-2">
                            <span className="w-28 text-sm">{slot}</span>
                            {PALETTE.map((p) => (
                                <button key={p.name} type="button" aria-label={`${slot}: ${p.name}`} aria-pressed={draft.colors[i] === p.name} onClick={() => setColor(i, p.name)} className={`h-8 w-8 rounded-full border-2 ${draft.colors[i] === p.name ? "scale-110 border-[#f97316] ring-2 ring-[#f97316]" : "border-[#94a3b8]"}`} style={{ background: p.hex }} />
                            ))}
                        </div>
                    ))}
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-4">
                <FlagView spec={buildFlag(draft)} className="w-40" label="Your flag" />
                <button type="button" onClick={() => onCheck(draft)} className="rounded-xl bg-[#f97316] px-5 py-2 font-bold text-white shadow">
                    Check my flag
                </button>
            </div>
        </div>
    );
}
