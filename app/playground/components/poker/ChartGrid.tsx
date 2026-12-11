"use client";

import { ALL_CLASSES, OPEN_RANGES, POSITION_INFO, openShare, type OpenPosition } from "../../poker-school/chart";

/** The 13 x 13 starting-hand grid. Pairs run down the diagonal, suited hands are above it, offsuit below. */
export default function ChartGrid({ pos, mark, onPick }: { pos: OpenPosition; mark?: string; onPick?: (cls: string) => void }) {
    const range = OPEN_RANGES[pos];
    const pct = Math.round(openShare(pos) * 100);
    return (
        <div className="w-full max-w-md">
            <p className="mb-1 text-sm font-semibold">
                {POSITION_INFO[pos].name} ({pos}): raise first in with about {pct}% of hands
            </p>
            <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-px rounded-lg bg-[#0f172a] p-px" role="table" aria-label={`Opening chart for ${pos}`}>
                {ALL_CLASSES.map((cls) => {
                    const inside = range.has(cls);
                    const isMark = cls === mark;
                    const base = inside ? "bg-[#16a34a] text-white" : "bg-[#1e293b] text-[#94a3b8]";
                    return (
                        <button key={cls} type="button" onClick={() => onPick?.(cls)} disabled={!onPick} title={`${cls}: ${inside ? "raise" : "fold"}`} className={`flex aspect-square items-center justify-center text-[8px] font-semibold leading-none sm:text-[10px] ${base} ${isMark ? "ring-2 ring-inset ring-[#facc15]" : ""}`}>
                            {cls}
                        </button>
                    );
                })}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Green = raise, grey = fold. Pairs on the diagonal, suited above it, offsuit below. A guideline only.</p>
        </div>
    );
}
