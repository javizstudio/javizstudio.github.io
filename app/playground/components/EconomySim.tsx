"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LEVELS, WORLDS, levelsOf } from "../economy-sim/levels";
import LevelView from "./econ/LevelView";

type Progress = Record<string, number>;
const SAVE_KEY = "economy-sim-v1";

export default function EconomySim() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const raw = localStorage.getItem(SAVE_KEY);
                if (raw) {
                    const data = JSON.parse(raw) as Progress;
                    if (data && typeof data === "object") setProgress(data);
                }
            } catch {
                // ignore a broken save
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);

    function save(next: Progress) {
        setProgress(next);
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify(next));
        } catch {
            // storage may be full or blocked
        }
    }
    function finish(id: string, stars: number) {
        if ((progress[id] ?? 0) < stars) save({ ...progress, [id]: stars });
    }

    const index = LEVELS.findIndex((l) => l.id === levelId);
    if (index >= 0) {
        const level = LEVELS[index];
        const next = LEVELS[index + 1];
        return (
            <main className="flex min-h-screen flex-col">
                <LevelView key={level.id} level={level} best={progress[level.id] ?? 0} hasNext={!!next} onBack={() => setLevelId(null)} onNext={() => setLevelId(next.id)} onDone={(s) => finish(level.id, s)} />
            </main>
        );
    }

    const total = LEVELS.length;
    const doneCount = LEVELS.filter((l) => progress[l.id]).length;
    const starCount = LEVELS.reduce((s, l) => s + (progress[l.id] ?? 0), 0);
    const firstOpen = LEVELS.find((l) => !progress[l.id]);
    return (
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-3 py-6">
            <div className="flex flex-wrap items-center gap-3">
                <Link href="/playground" className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← Playground
                </Link>
                <h1 className="text-2xl font-extrabold">💹 Economy Sim</h1>
            </div>
            <p className="leading-relaxed">Learn how economies work by running one. Drag sliders, watch the charts, reach each goal. No economics background needed. These are textbook models, simplified on purpose.</p>
            <div className="card-pop flex flex-wrap items-center gap-3 p-4">
                <p className="font-bold" aria-live="polite">
                    {loaded ? `${doneCount} of ${total} levels done · ${starCount} of ${total * 3} stars` : "Loading your progress…"}
                </p>
                {firstOpen && (
                    <button type="button" onClick={() => setLevelId(firstOpen.id)} className="btn-chunky btn-chunky-primary ml-auto">
                        {doneCount ? "Continue" : "Start"}: {firstOpen.title}
                    </button>
                )}
            </div>
            {WORLDS.map((w) => (
                <section key={w.id} className="card-pop flex flex-col gap-3 p-4">
                    <div>
                        <h2 className="text-lg font-extrabold">
                            {w.icon} World {w.id}: {w.title}
                        </h2>
                        <p className="text-sm text-muted-foreground">{w.blurb}</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                        {levelsOf(w.id).map((l) => {
                            const s = progress[l.id] ?? 0;
                            return (
                                <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left font-semibold hover:bg-accent ${s ? "border-[#22c55e]/60 bg-[#22c55e]/10" : "border-border bg-card"}`}>
                                    <span className="flex-1">{l.title}</span>
                                    <span className="text-sm text-[#f59e0b]" aria-label={`${s} of 3 stars`}>
                                        {"★".repeat(s)}
                                        <span className="text-muted-foreground">{"☆".repeat(3 - s)}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </section>
            ))}
            <p className="text-xs leading-relaxed text-muted-foreground">
                Teaching models only. Real economies have many more moving parts. The bank model is simplified: modern central banks mostly steer interest rates, and the US Federal Reserve set reserve requirements to zero in 2020. Nothing here is financial advice.
            </p>
        </main>
    );
}
