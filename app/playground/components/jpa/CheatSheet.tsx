"use client";

import { CHEATS } from "../../jpa-lab/cheatsheet";

export function CheatSheet() {
    return (
        <div className="space-y-5">
            {CHEATS.map((c) => (
                <section key={c.id} id={`cheat-${c.id}`} className="card-pop p-4">
                    <h2 className="text-lg font-bold">{c.title}</h2>
                    {c.intro && <p className="mt-1 text-sm text-muted-foreground">{c.intro}</p>}
                    <div className="mt-2 overflow-x-auto">
                        <table className="w-full border-collapse text-left text-[13px]">
                            <thead>
                                <tr className="bg-muted">
                                    {c.header.map((h) => (
                                        <th key={h} className="border border-border px-2 py-1 font-semibold">
                                            {h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {c.rows.map((r, i) => (
                                    <tr key={i} className="odd:bg-card even:bg-background">
                                        {r.map((cell, j) => (
                                            <td key={j} className={`border border-border px-2 py-1 align-top ${j === 0 ? "font-semibold" : ""} ${cell === "possible" ? "text-[#b91c1c]" : cell === "prevented" ? "text-[#15803d]" : ""}`}>
                                                {cell}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {c.notes && (
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                            {c.notes.map((n) => (
                                <li key={n}>{n}</li>
                            ))}
                        </ul>
                    )}
                    <p className="mt-2 text-sm">
                        📚{" "}
                        {c.links.map((l, i) => (
                            <span key={l.url}>
                                {i > 0 && " · "}
                                <a href={l.url} target="_blank" rel="noreferrer" className="text-primary underline">
                                    {l.label}
                                </a>
                            </span>
                        ))}
                    </p>
                </section>
            ))}
        </div>
    );
}
