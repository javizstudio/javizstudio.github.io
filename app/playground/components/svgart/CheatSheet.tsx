"use client";

import { useEffect } from "react";
import { CHEAT, SAFETY_NOTE } from "../../svg-art-studio/cheatsheet";

export default function CheatSheet({ onClose }: { onClose: () => void }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    const groups = Array.from(new Set(CHEAT.map((r) => r.group)));
    return (
        <div role="dialog" aria-modal="true" aria-label="Cheat sheet" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
            <div className="card-pop my-6 w-full max-w-3xl p-5" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-2xl font-bold">📖 SVG cheat sheet</h2>
                    <button type="button" onClick={onClose} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                        ✕ Close
                    </button>
                </div>
                <p className="mt-2 rounded-xl bg-background px-3 py-2 text-sm">🛡 {SAFETY_NOTE}</p>
                {groups.map((g) => (
                    <section key={g} className="mt-4">
                        <h3 className="text-sm font-bold uppercase text-muted-foreground">{g}</h3>
                        <table className="mt-1 w-full text-left text-sm">
                            <tbody>
                                {CHEAT.filter((r) => r.group === g).map((r) => (
                                    <tr key={r.code} className="border-t border-border align-top">
                                        <td className="py-1 pr-3 font-mono text-[12.5px]">{r.code}</td>
                                        <td className="py-1">{r.what}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </section>
                ))}
            </div>
        </div>
    );
}
