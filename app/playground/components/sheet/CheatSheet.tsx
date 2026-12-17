"use client";

import { useState } from "react";
import { CHEAT, CHEAT_GROUPS } from "../../sheet-school/cheat";

/** A searchable list of function syntax with an example and its result. */
export function CheatSheet({ onClose }: { onClose: () => void }) {
    const [q, setQ] = useState("");
    const term = q.trim().toLowerCase();
    const list = CHEAT.filter((c) => !term || c.name.toLowerCase().includes(term) || c.what.toLowerCase().includes(term) || c.group.toLowerCase().includes(term));
    return (
        <div role="dialog" aria-modal="true" aria-label="Cheat sheet" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-8">
            <div className="card-pop w-full max-w-3xl p-4">
                <div className="flex items-center gap-2">
                    <h2 className="text-xl font-bold">📖 Cheat sheet</h2>
                    <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: vlookup, text, dates…" aria-label="Search functions" className="min-w-0 flex-1 rounded-lg border-2 border-border bg-card px-2 py-1 text-sm" />
                    <button type="button" onClick={onClose} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                        ✖ Close
                    </button>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">An Excel-like spreadsheet for learning. It is not affiliated with Microsoft. The examples use a small sample sheet: A1:A5 = 10…50, B1:B5 = Apples, Pears, Apples, Plums, Pears, C1:C5 = 5, 3, 8, 2, 7.</p>
                {CHEAT_GROUPS.map((g) => {
                    const items = list.filter((c) => c.group === g);
                    if (!items.length) return null;
                    return (
                        <div key={g} className="mt-3">
                            <h3 className="text-sm font-bold text-muted-foreground">{g}</h3>
                            <ul className="mt-1 space-y-2">
                                {items.map((c) => (
                                    <li key={c.name} className="rounded-xl bg-background p-2">
                                        <p className="font-mono text-sm font-bold">{c.syntax}</p>
                                        <p className="text-sm">{c.what}</p>
                                        <p className="font-mono text-xs">
                                            {c.example} → <span className="font-bold text-[#15803d]">{c.result}</span>
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    );
                })}
                {!list.length && <p className="mt-3 text-sm">No function matches “{q}”.</p>}
                <div className="mt-4 rounded-xl bg-background p-2 text-sm">
                    <p className="font-bold">Good to know</p>
                    <ul className="list-disc pl-5">
                        <li>
                            <code>=-2^2</code> is 4 and <code>=2^3^2</code> is 64. In Excel, a minus sign binds tighter than ^, and ^ goes from left to right.
                        </li>
                        <li>
                            <code>$A$1</code> never moves, <code>A$1</code> keeps the row, <code>$A1</code> keeps the column. F4 cycles them while editing.
                        </li>
                        <li>Dates are numbers: 1 Jan 1900 is 1, 1 Jan 2024 is 45292. Excel wrongly counts a 29 Feb 1900, so serial 60 is that day. This sheet copies that for compatibility.</li>
                        <li>Errors: #DIV/0! divides by zero, #VALUE! wrong kind of value, #NAME? unknown name, #N/A not found, #REF! bad reference, #SPILL! the result has no room.</li>
                    </ul>
                </div>
            </div>
        </div>
    );
}
