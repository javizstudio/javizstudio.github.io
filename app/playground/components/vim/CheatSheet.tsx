"use client";

import { CHEAT, DIFFERENCES } from "../../vim-voyage/cheat";

export default function CheatSheet() {
    return (
        <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
                {CHEAT.map((s) => (
                    <section key={s.title} className="card-pop p-3">
                        <h3 className="mb-2 text-lg font-bold">
                            {s.icon} {s.title}
                        </h3>
                        <dl className="space-y-1">
                            {s.rows.map(([keys, what]) => (
                                <div key={keys} className="flex gap-2 text-sm">
                                    <dt className="w-40 shrink-0 font-mono font-bold text-primary">{keys}</dt>
                                    <dd className="text-muted-foreground">{what}</dd>
                                </div>
                            ))}
                        </dl>
                    </section>
                ))}
            </div>
            <section className="card-pop p-3">
                <h3 className="mb-2 text-lg font-bold">🔍 How this game differs from real Vim</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {DIFFERENCES.map((d) => (
                        <li key={d}>{d}</li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
