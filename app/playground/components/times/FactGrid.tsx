"use client";

import { MAX_FACTOR, factId } from "../../times-tables/facts";
import { boxOf, type Deck } from "../../times-tables/leitner";

const BOX_STYLE = [
    "bg-[#e2e8f0] text-[#64748b]", // not seen yet
    "bg-[#fecaca] text-[#7f1d1d]", // box 1: keep practising
    "bg-[#fde68a] text-[#78350f]", // box 2
    "bg-[#bef264] text-[#365314]", // box 3
    "bg-[#4ade80] text-[#14532d]", // box 4: known
    "bg-[#16a34a] text-white", // box 5: known well
];

/** The 12 × 12 grid. Each square colours in as the fact moves up the Leitner boxes. */
export function FactGrid({ deck, selected, onSelect }: { deck: Deck; selected: string | null; onSelect: (a: number, b: number) => void }) {
    const nums = Array.from({ length: MAX_FACTOR }, (_, i) => i + 1);
    return (
        <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-[2px] sm:gap-1" role="grid" aria-label="Multiplication facts grid">
            <div className="flex aspect-square items-center justify-center text-xs font-extrabold text-[#7c3aed]">×</div>
            {nums.map((n) => (
                <div key={`h${n}`} className="flex aspect-square items-center justify-center text-[11px] font-extrabold text-[#7c3aed] sm:text-sm">
                    {n}
                </div>
            ))}
            {nums.map((a) => (
                <div key={a} className="contents">
                    <div className="flex aspect-square items-center justify-center text-[11px] font-extrabold text-[#7c3aed] sm:text-sm">{a}</div>
                    {nums.map((b) => {
                        const id = factId(a, b);
                        const box = boxOf(deck, id);
                        return (
                            <button
                                key={b}
                                type="button"
                                onClick={() => onSelect(a, b)}
                                aria-label={`${a} times ${b} is ${a * b}. ${box >= 4 ? "I know it." : box === 0 ? "Not tried yet." : "Still practising."}`}
                                className={`flex aspect-square items-center justify-center rounded-[4px] text-[9px] font-bold touch-manipulation sm:rounded-md sm:text-xs ${BOX_STYLE[box]} ${selected === id ? "ring-2 ring-[#7c3aed] ring-offset-1" : ""}`}
                            >
                                {box >= 4 ? a * b : ""}
                            </button>
                        );
                    })}
                </div>
            ))}
        </div>
    );
}

export const GRID_LEGEND = [
    { style: BOX_STYLE[0], label: "Not tried" },
    { style: BOX_STYLE[1], label: "Practise more" },
    { style: BOX_STYLE[2], label: "Getting there" },
    { style: BOX_STYLE[3], label: "Nearly" },
    { style: BOX_STYLE[4], label: "I know it!" },
];
