"use client";

import { CHEAT } from "../../jooq-quest/cheat";

/** The "📖 Cheat sheet" tab */
export function CheatSheet() {
    return (
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
            <p className="text-xs text-[#94a3b8]">Every method here is one that this game runs. The real jOOQ has many more, see the manual at jooq.org.</p>
            {CHEAT.map((s) => (
                <section key={s.title}>
                    <h3 className="mb-1 font-bold text-[#93c5fd]">
                        <span aria-hidden="true">{s.icon}</span> {s.title}
                    </h3>
                    <ul className="space-y-1.5">
                        {s.items.map((it) => (
                            <li key={it.code} className="rounded-lg bg-[#111c33] px-2 py-1.5">
                                <code className="block whitespace-pre-wrap break-words font-mono text-[12.5px] text-[#e2e8f0]">{it.code}</code>
                                <span className="text-[#94a3b8]">{it.note}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
}
