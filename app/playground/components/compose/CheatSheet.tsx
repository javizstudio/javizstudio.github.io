"use client";

import { useEffect, useState } from "react";
import { CI_SHEET, CI_SIMPLIFIED, COMPOSE_SHEET, COMPOSE_SIMPLIFIED } from "../../compose-lab/cheatsheet";

/** A pop-up with the cheat sheet for both parts, and what the simulators leave out. */
export function CheatSheet({ start, onClose }: { start: "compose" | "ci"; onClose: () => void }) {
    const [part, setPart] = useState<"compose" | "ci">(start);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    const sheet = part === "compose" ? COMPOSE_SHEET : CI_SHEET;
    const simplified = part === "compose" ? COMPOSE_SIMPLIFIED : CI_SIMPLIFIED;
    return (
        <div role="dialog" aria-modal="true" aria-label="Cheat sheet" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
            <div className="card-pop my-6 w-full max-w-3xl p-5" onClick={(e) => e.stopPropagation()}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-2xl font-bold">📋 Cheat sheet</h2>
                    <div className="flex gap-2">
                        {(["compose", "ci"] as const).map((p) => (
                            <button key={p} type="button" onClick={() => setPart(p)} aria-pressed={part === p} className={`rounded-full border-2 px-3 py-1 text-sm font-semibold ${part === p ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"}`}>
                                {p === "compose" ? "🐳 Compose" : "🚦 CI/CD"}
                            </button>
                        ))}
                        <button type="button" onClick={onClose} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" aria-label="Close cheat sheet">
                            ✕ Close
                        </button>
                    </div>
                </div>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                    {sheet.map((s) => (
                        <section key={s.title} className="rounded-2xl border-2 border-border p-3">
                            <h3 className="mb-2 font-bold">
                                {s.icon} {s.title}
                            </h3>
                            <dl className="space-y-2 text-sm">
                                {s.rows.map(([code, text]) => (
                                    <div key={code}>
                                        <dt>
                                            <code className="break-words rounded bg-muted px-1.5 py-0.5 font-mono text-[12.5px]">{code}</code>
                                        </dt>
                                        <dd className="mt-0.5 text-muted-foreground">{text}</dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    ))}
                </div>
                <section className="mt-4 rounded-2xl border-2 border-dashed border-border p-3">
                    <h3 className="mb-1 font-bold">🧪 What is simplified here</h3>
                    <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                        {simplified.map((t) => (
                            <li key={t}>{t}</li>
                        ))}
                    </ul>
                </section>
            </div>
        </div>
    );
}
