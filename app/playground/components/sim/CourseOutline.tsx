"use client";

import { useEffect } from "react";
import type { SimMission, SimWorld } from "./types";

/** The course map: every world with its summary, progress and a button to start it. */
export function CourseOutline({
    worlds,
    missions,
    step,
    busy,
    onClose,
    onJump,
    rebuildNote,
}: {
    worlds: readonly SimWorld[];
    missions: readonly SimMission[];
    step: number;
    busy: boolean;
    onClose: () => void;
    onJump: (world: number) => void;
    /** e.g. "Starting a world rebuilds the cluster as if you'd finished the worlds before it." */
    rebuildNote: string;
}) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    const current = missions[step]?.world ?? 0;
    return (
        <div role="dialog" aria-modal="true" aria-label="Course outline" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
            <div className="card-pop my-6 w-full max-w-3xl p-5" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-2xl font-bold">📚 Course outline</h2>
                    <button type="button" onClick={onClose} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" aria-label="Close outline">
                        ✕ Close
                    </button>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                    {worlds.length} worlds, {missions.length} missions. You&apos;re on mission {step + 1}. {rebuildNote}
                </p>
                <ol className="mt-4 space-y-4">
                    {worlds.map((w, wi) => {
                        const list = missions.map((m, i) => ({ m, i })).filter(({ m }) => m.world === wi);
                        const doneCount = list.filter(({ i }) => i < step).length;
                        return (
                            <li key={w.title} className={`rounded-2xl border-2 p-4 ${wi === current ? "border-primary" : "border-border"}`}>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-lg font-bold">
                                        {w.icon} World {wi + 1}: {w.title}
                                    </h3>
                                    <div className="flex items-center gap-2 text-sm">
                                        <span className="text-muted-foreground">
                                            {doneCount}/{list.length} done
                                        </span>
                                        <button type="button" disabled={busy} onClick={() => onJump(wi)} className="rounded-full bg-primary px-3 py-1 font-semibold text-primary-foreground disabled:opacity-50">
                                            {wi === current ? "Restart world" : "Start world"}
                                        </button>
                                    </div>
                                </div>
                                <p className="mt-1 text-sm text-muted-foreground">{w.summary}</p>
                                <ol className="mt-2 grid gap-1 sm:grid-cols-2">
                                    {list.map(({ m, i }) => (
                                        <li key={m.id} className={`rounded-lg px-2 py-1 text-sm ${i === step ? "bg-sunny/40 font-semibold" : ""}`} title={m.goal}>
                                            <span aria-hidden="true">{i < step ? "✅" : i === step ? "👉" : "⬜"}</span> {i + 1}. {m.icon} {m.title}
                                        </li>
                                    ))}
                                </ol>
                            </li>
                        );
                    })}
                </ol>
            </div>
        </div>
    );
}
