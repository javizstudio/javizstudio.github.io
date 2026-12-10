"use client";

import Link from "next/link";
import { CHEAT } from "../../security-lab/cheatsheet";

export function CheatSheet() {
    return (
        <section aria-label="Cheat sheet" className="flex min-h-80 flex-1 flex-col gap-4 rounded-3xl border-4 border-border bg-card p-4">
            <div>
                <h2 className="text-xl font-bold">📖 Cheat sheet: security basics</h2>
                <p className="text-sm text-muted-foreground">Everything from the missions in one place. Readable without playing. The numbers are estimates under stated assumptions, and the models are simplified.</p>
            </div>
            <nav aria-label="Sections" className="flex flex-wrap gap-2">
                {CHEAT.map((s) => (
                    <a key={s.id} href={`#sec-${s.id}`} className="rounded-full border-2 border-border bg-background px-3 py-1 text-sm font-semibold hover:bg-accent">
                        {s.icon} {s.title}
                    </a>
                ))}
            </nav>
            {CHEAT.map((s) => (
                <article key={s.id} id={`sec-${s.id}`} className="scroll-mt-4">
                    <h3 className="mb-2 border-b-2 border-border pb-1 text-lg font-bold">
                        {s.icon} {s.title}
                    </h3>
                    {s.blocks.map((b, i) =>
                        b.kind === "table" && b.rows ? (
                            <div key={i} className="mb-3 overflow-x-auto">
                                {b.title && <p className="mb-1 text-sm font-bold">{b.title}</p>}
                                <table className="w-full border-collapse text-sm">
                                    <thead>
                                        <tr>
                                            {b.rows[0].map((h) => (
                                                <th key={h} className="border-b-2 border-border px-2 py-1 text-left font-bold">
                                                    {h}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {b.rows.slice(1).map((r, ri) => (
                                            <tr key={ri} className="odd:bg-background">
                                                {r.map((c, ci) => (
                                                    <td key={ci} className="px-2 py-1">
                                                        {c}
                                                    </td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div key={i} className={`mb-3 rounded-xl border-2 p-3 text-sm ${b.kind === "warn" ? "border-[#f59e0b] bg-[#fffbeb] text-[#78350f]" : "border-border bg-background"}`}>
                                {b.title && <p className="font-bold">{b.title}</p>}
                                <p>{b.text}</p>
                            </div>
                        ),
                    )}
                    {s.links.length > 0 && (
                        <p className="mb-4 text-sm">
                            Go deeper:{" "}
                            {s.links.map((l, i) => (
                                <span key={l.href}>
                                    {i > 0 && " · "}
                                    <Link href={l.href} className="font-semibold text-primary hover:underline">
                                        {l.label}
                                    </Link>
                                </span>
                            ))}
                        </p>
                    )}
                </article>
            ))}
        </section>
    );
}
