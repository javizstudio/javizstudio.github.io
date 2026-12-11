"use client";

import { useEffect } from "react";
import { CHEAT_SHEET } from "../../type-quest/cheatsheet";

/** The cheat sheet: every topic of the course with a short example. */
export function CheatSheet({ onClose }: { onClose: () => void }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    return (
        <div role="dialog" aria-modal="true" aria-label="Cheat sheet" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
            <div className="card-pop my-6 w-full max-w-3xl p-5" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-2xl font-bold">📒 TypeScript cheat sheet</h2>
                    <button type="button" onClick={onClose} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" aria-label="Close cheat sheet">
                        ✕ Close
                    </button>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">Every example here type-checks. This course uses a small model of the checker, so very exotic code may behave differently in the real compiler.</p>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                    {CHEAT_SHEET.map((s) => (
                        <section key={s.title} className="rounded-2xl border-2 border-border p-3">
                            <h3 className="font-bold">
                                <span aria-hidden="true">{s.icon}</span> {s.title}
                            </h3>
                            <p className="mt-1 text-sm">{s.text}</p>
                            <pre className="mt-2 overflow-x-auto rounded-xl bg-[#0f172a] p-3 font-mono text-[12.5px] leading-5 text-[#e2e8f0]">{s.code}</pre>
                        </section>
                    ))}
                </div>
            </div>
        </div>
    );
}
