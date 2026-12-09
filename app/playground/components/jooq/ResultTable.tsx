"use client";

import type { Table } from "../../jooq-quest/db";

const SHOW_ROWS = 100;

/** A small table of rows, with NULL in grey and numbers on the right */
export function ResultTable({ t }: { t: Table }) {
    if (!t.columns.length) return null;
    return (
        <div className="overflow-auto rounded-xl border border-[#334155]">
            <table className="w-full border-collapse font-mono text-[12.5px]">
                <thead className="sticky top-0 bg-[#1e293b] text-left text-[#93c5fd]">
                    <tr>
                        {t.columns.map((c, i) => (
                            <th key={i} className="border-b border-[#334155] px-2 py-1 font-semibold">
                                {c}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {t.rows.slice(0, SHOW_ROWS).map((r, i) => (
                        <tr key={i} className="odd:bg-[#0f172a] even:bg-[#111c33]">
                            {r.map((v, j) => (
                                <td key={j} className={`whitespace-nowrap border-b border-[#1e293b] px-2 py-0.5 ${v === null ? "italic text-[#64748b]" : typeof v === "number" ? "text-right text-[#fde68a]" : ""}`}>
                                    {v === null ? "NULL" : typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : String(v)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
