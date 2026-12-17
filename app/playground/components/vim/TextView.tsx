"use client";

import { matchesIn } from "../../vim-voyage/text";
import type { Vim } from "../../vim-voyage/engine";

/** The text buffer drawn like a terminal: block cursor, Visual highlight, search matches and the goal spot. */
export default function TextView({ vim, goal, focused, label }: { vim: Vim; goal?: { row: number; col: number }; focused: boolean; label: string }) {
    const sel = vim.selection();
    const re = vim.searchRegex();
    const insert = vim.mode === "insert" || vim.mode === "replace";
    const conf = vim.confirm?.current ?? null;
    return (
        <div
            className={`overflow-x-auto rounded-2xl border-4 bg-[#0b1020] p-3 font-mono text-[15px] leading-6 text-[#e2e8f0] ${focused ? "border-[#22c55e]" : "border-[#1e293b]"}`}
            role="img"
            aria-label={label}
        >
            {vim.lines.map((line, r) => {
                const hits = re ? matchesIn(line, re).filter((m) => m.e > m.s) : [];
                const cells: React.ReactNode[] = [];
                for (let c = 0; c <= line.length; c++) {
                    const ch = c < line.length ? line[c] : " ";
                    const isCursor = vim.row === r && vim.col === c && vim.mode !== "confirm";
                    const s = sel.find((x) => x.row === r && c >= x.c1 && c <= x.c2);
                    const hit = hits.some((m) => c >= m.s && c < m.e);
                    const isGoal = goal && goal.row === r && goal.col === c;
                    const isConf = conf && conf.row === r && c >= conf.s && c < conf.e;
                    let cls = "inline-block min-w-[1ch] whitespace-pre";
                    if (isCursor) cls += insert ? " border-l-4 border-[#facc15] -ml-[2px]" : " bg-[#f97316] text-[#0b1020]";
                    else if (isConf) cls += " bg-[#f43f5e] text-white";
                    else if (s) cls += " bg-[#7c3aed] text-white";
                    else if (hit) cls += " bg-[#854d0e] text-[#fef08a]";
                    if (isGoal) cls += " outline outline-2 outline-offset-1 outline-[#4ade80]";
                    if (c === line.length && !isCursor && !s && !isGoal) cls += " opacity-0";
                    cells.push(
                        <span key={c} className={cls}>
                            {ch}
                        </span>,
                    );
                }
                return (
                    <div key={r} className="flex">
                        <span className="mr-3 w-5 shrink-0 select-none text-right text-[12px] text-[#64748b]">{r + 1}</span>
                        <span className="whitespace-pre">{cells}</span>
                    </div>
                );
            })}
        </div>
    );
}
