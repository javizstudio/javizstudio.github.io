"use client";

import { useEffect } from "react";
import { CHEAT, NOT_COVERED } from "../../game-engine-lab/cheatsheet";
import { PHASER_VERSION } from "../../game-engine-lab/phaser-frame";

export default function CheatSheet({ onClose }: { onClose: () => void }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    const groups = Array.from(new Set(CHEAT.map((r) => r.group)));
    return (
        <div role="dialog" aria-modal="true" aria-label="Cheat sheet" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
            <div className="card-pop my-6 w-full max-w-4xl p-5" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-2xl font-bold">📖 Cheat sheet: Phaser APIs in this lab</h2>
                    <button type="button" onClick={onClose} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                        ✕ Close
                    </button>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                    The in-page engine is a small <strong>teaching copy</strong> of this part of Phaser. It is not Phaser. It copies the shape of the API so your code looks the same. Search the &quot;Docs name&quot; in the Phaser documentation (docs.phaser.io) for the real thing. This lab targets Phaser {PHASER_VERSION} (the latest on npm when it was written). The same APIs exist in Phaser 3.90.
                </p>
                {groups.map((g) => (
                    <section key={g} className="mt-4">
                        <h3 className="text-sm font-bold uppercase text-muted-foreground">{g}</h3>
                        <div className="mt-1 overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead>
                                    <tr className="text-xs text-muted-foreground">
                                        <th className="py-1 pr-3">In your code</th>
                                        <th className="py-1 pr-3">Docs name</th>
                                        <th className="py-1">What it does</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {CHEAT.filter((r) => r.group === g).map((r) => (
                                        <tr key={r.code} className="border-t border-border align-top">
                                            <td className="py-1 pr-3 font-mono text-[12.5px]">{r.code}</td>
                                            <td className="py-1 pr-3 text-xs">{r.docs}</td>
                                            <td className="py-1">{r.what}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                ))}
                <section className="mt-4 rounded-2xl bg-sunny/30 p-3 text-sm">
                    <strong>Not in the teaching copy:</strong> {NOT_COVERED.join("; ")}. Real Phaser has them. The &quot;Real Phaser&quot; view runs your code on the real library.
                </section>
            </div>
        </div>
    );
}
