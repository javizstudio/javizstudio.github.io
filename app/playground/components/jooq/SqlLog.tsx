"use client";

import type { LogEntry } from "../../jooq-quest/engine";
import { ResultTable } from "./ResultTable";

const KIND: Record<string, { label: string; color: string }> = {
    select: { label: "SELECT", color: "text-[#93c5fd]" },
    plain: { label: "PLAIN SQL", color: "text-[#c4b5fd]" },
    insert: { label: "INSERT", color: "text-[#86efac]" },
    update: { label: "UPDATE", color: "text-[#fde68a]" },
    delete: { label: "DELETE", color: "text-[#fca5a5]" },
    tx: { label: "TRANSACTION", color: "text-[#94a3b8]" },
};

/** What jOOQ's debug log shows: the SQL with ? markers, the bind values, and what came back */
export function SqlLog({ log }: { log: LogEntry[] }) {
    return (
        <ol className="space-y-2 font-mono text-[12.5px]">
            {log.map((e, i) => {
                const k = KIND[e.kind];
                if (e.kind === "tx") {
                    return (
                        <li key={i} className="flex flex-wrap gap-2 rounded-lg bg-[#111c33] px-2 py-1 text-[#94a3b8]">
                            <span className="font-semibold">{k.label}</span>
                            <span>{e.sql}</span>
                            <span className="text-[#64748b]">({e.inlined})</span>
                        </li>
                    );
                }
                return (
                    <li key={i} className={`rounded-lg border px-2 py-1.5 ${e.note === "failed" ? "border-[#7f1d1d] bg-[#2a1215]" : "border-[#1e293b] bg-[#0b1220]"}`}>
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                            <span className={`font-bold ${k.color}`}>{k.label}</span>
                            <span className="text-[#64748b]">line {e.line}</span>
                            {e.batch ? <span className="rounded-full bg-[#334155] px-2 text-[11px] text-white">batch of {e.batch}</span> : null}
                        </div>
                        <p className="break-words text-[#64748b]">
                            Executing query <span className="text-[#475569]">: </span>
                            <span className={k.color}>{e.sql}</span>
                        </p>
                        {e.binds.length > 0 && (
                            <>
                                <p className="mt-1 break-words text-[#64748b]">
                                    Bind values <span className="text-[#475569]">: </span>
                                    {e.binds.map((b, j) => (
                                        <span key={j} className="mr-1 rounded bg-[#1e293b] px-1.5 text-[#fde68a]">
                                            {j + 1}: {b}
                                        </span>
                                    ))}
                                </p>
                                <p className="mt-1 break-words text-[#64748b]">
                                    With bind values <span className="text-[#475569]">: </span>
                                    <span className="text-[#cbd5e1]">{e.inlined}</span>
                                </p>
                            </>
                        )}
                        {e.rows && e.note !== "failed" && (
                            <div className="mt-1.5">
                                <p className="mb-1 text-[#64748b]">Fetched row(s): {e.rows.rows.length}</p>
                                {e.rows.rows.length > 0 && <ResultTable t={{ columns: e.rows.columns, rows: e.rows.rows.slice(0, 5) }} />}
                                {e.rows.rows.length > 5 && <p className="mt-1 text-[#64748b]">… {e.rows.rows.length - 5} more (see the Rows tab)</p>}
                            </div>
                        )}
                        {e.affected !== undefined && !e.rows && <p className="mt-1 text-[#64748b]">Affected row(s): {e.affected}</p>}
                        {e.note === "failed" && <p className="mt-1 text-[#fca5a5]">The database refused this statement.</p>}
                        {e.note && e.note !== "failed" && <p className="mt-1 text-[#fde68a]">⚠ {e.note}</p>}
                    </li>
                );
            })}
        </ol>
    );
}
