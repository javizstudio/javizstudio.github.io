"use client";

import type { Cell, Op } from "../../spelling-bee/engine";

const BOX = "inline-flex h-11 w-9 sm:h-12 sm:w-10 items-center justify-center rounded-lg border-2 text-2xl font-extrabold";
const TYPED: Record<Op, string> = {
    match: "border-[#16a34a] bg-[#bbf7d0] text-[#14532d]",
    sub: "border-[#dc2626] bg-[#fecaca] text-[#7f1d1d]",
    extra: "border-[#dc2626] bg-[#fecaca] text-[#7f1d1d] line-through",
    missing: "border-dashed border-[#a8a29e] bg-transparent text-[#a8a29e]",
    swap: "border-[#2563eb] bg-[#bfdbfe] text-[#1e3a8a]",
};
const WANT: Record<Op, string> = {
    match: "border-[#16a34a] bg-[#bbf7d0] text-[#14532d]",
    sub: "border-[#d97706] bg-[#fde68a] text-[#78350f]",
    missing: "border-[#d97706] bg-[#fde68a] text-[#78350f]",
    extra: "border-dashed border-[#a8a29e] bg-transparent text-[#a8a29e]",
    swap: "border-[#2563eb] bg-[#bfdbfe] text-[#1e3a8a]",
};

/** What you typed above, the right word below, with each column coloured: green is right, red is wrong, amber is the letter you needed, blue is swapped */
export default function DiffRow({ cells }: { cells: Cell[] }) {
    return (
        <div className="mx-auto w-fit max-w-full overflow-x-auto" role="img" aria-label={cells.map((c) => `${c.got || "nothing"} for ${c.want || "nothing"}`).join(", ")}>
            <div className="flex items-center gap-1">
                <span className="w-20 shrink-0 whitespace-nowrap pr-1 text-right text-xs font-bold text-muted-foreground">You typed</span>
                {cells.map((c, i) => (
                    <span key={i} className={`${BOX} ${TYPED[c.op]} uppercase`}>
                        {c.got || "·"}
                    </span>
                ))}
            </div>
            <div className="mt-1 flex items-center gap-1">
                <span className="w-20 shrink-0 whitespace-nowrap pr-1 text-right text-xs font-bold text-muted-foreground">The word</span>
                {cells.map((c, i) => (
                    <span key={i} className={`${BOX} ${WANT[c.op]} uppercase`}>
                        {c.want || "·"}
                    </span>
                ))}
            </div>
        </div>
    );
}

/** The letters typed so far, as boxes. Empty boxes show how long the word is once a hint is used. */
export function TypedBoxes({ typed, slots }: { typed: string; slots: number }) {
    const n = Math.max(typed.length, slots);
    return (
        <div className="flex flex-wrap items-center justify-center gap-1" aria-live="polite" aria-label={`You typed ${typed || "nothing yet"}`}>
            {Array.from({ length: Math.max(n, 1) }, (_, i) => (
                <span key={i} className={`${BOX} uppercase ${typed[i] ? "border-[#d97706] bg-[#fef3c7] text-[#451a03]" : "border-dashed border-[#a8a29e] text-transparent"}`}>
                    {typed[i] ?? "·"}
                </span>
            ))}
            {typed.length < 24 && <span className="ml-0.5 h-9 w-0.5 animate-pulse bg-[#d97706]" aria-hidden="true" />}
        </div>
    );
}
