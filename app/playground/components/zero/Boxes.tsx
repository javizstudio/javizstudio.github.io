"use client";

import type { FrameSnap } from "../../code-from-zero/interp";

/** Variables as labelled boxes. Boxes that changed since the previous step glow. */
export function Boxes({ frames, before }: { frames: FrameSnap[]; before: FrameSnap[] | null }) {
    return (
        <div className="space-y-2" aria-label="Boxes: the names your program has made, and what is inside">
            {frames.map((f, fi) => {
                const prev = before?.[fi];
                const shown = f.vars.filter((v) => !v.isFn);
                const fns = f.vars.filter((v) => v.isFn);
                return (
                    <div key={fi} className={`rounded-xl border p-2 ${fi === frames.length - 1 ? "border-[#facc15]" : "border-[#334155]"}`}>
                        <p className="mb-1 text-xs font-semibold text-[#93c5fd]">{f.title}</p>
                        {shown.length === 0 && fns.length === 0 && <p className="text-xs text-[#64748b]">No boxes yet.</p>}
                        <div className="flex flex-wrap gap-2">
                            {shown.map((v) => {
                                const old = prev?.vars.find((x) => x.name === v.name);
                                const changed = !!before && (!old || old.text !== v.text);
                                return (
                                    <div key={v.name} className={`min-w-24 max-w-full rounded-lg border-2 px-2 py-1 ${changed ? "border-[#4ade80] bg-[#052e16]" : "border-[#475569] bg-[#1e293b]"}`}>
                                        <p className="text-[11px] font-bold text-[#fde68a]">
                                            {v.name} {v.isConst ? "🔒" : ""}
                                        </p>
                                        <p className="break-all font-mono text-[13px] text-white">{v.text}</p>
                                        <p className="text-[10px] text-[#94a3b8]">{v.kind}</p>
                                    </div>
                                );
                            })}
                            {fns.map((v) => (
                                <div key={v.name} className="rounded-lg border border-dashed border-[#475569] px-2 py-1 text-[11px] text-[#94a3b8]">
                                    🧰 function <strong className="text-[#e2e8f0]">{v.name}</strong>
                                </div>
                            ))}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
