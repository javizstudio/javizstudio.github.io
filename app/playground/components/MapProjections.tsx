"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LEVELS, WORLDS } from "../map-projections/levels";
import { Lab } from "./mapproj/Lab";
import { LevelPlay } from "./mapproj/LevelPlay";

type Progress = Record<string, number>;
const SAVE_KEY = "map-projections-v1";

export default function MapProjections() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    const [lab, setLab] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress;
                if (raw && typeof raw === "object") setProgress(raw);
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    if (lab) return <Lab onBack={() => setLab(false)} />;
    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <LevelPlay
                key={level.id}
                level={level}
                onBack={() => setLevelId(null)}
                onDone={(stars) => {
                    setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, stars) }));
                    setLevelId(next ? next.id : null);
                }}
            />
        );
    }
    const total = LEVELS.reduce((a, l) => a + (progress[l.id] ?? 0), 0);
    const firstOpen = LEVELS.find((l) => !progress[l.id]);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🌍 Map Lab</h1>
                    <p className="text-muted-foreground">Why is Greenland as big as Africa on a map? Flatten the Earth, measure the damage and pick the right map for the job.</p>
                </div>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setLab(true)} className="rounded-full border-2 border-border bg-card px-4 py-1 font-bold hover:bg-accent">
                        🔬 Map lab
                    </button>
                    {firstOpen && (
                        <button type="button" onClick={() => setLevelId(firstOpen.id)} className="btn-chunky btn-chunky-primary">
                            {total === 0 ? "▶ Start" : "▶ Continue"}
                        </button>
                    )}
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                </div>
            </header>
            <p className="rounded-xl border-2 border-border bg-card px-3 py-2 text-sm text-muted-foreground">
                Coastlines: Natural Earth 1:110m (public domain). The shapes are simple, so small islands are missing. Areas and distances treat the Earth as a ball with a radius of 6,371 km.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => (
                    <section key={w.title} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {LEVELS.filter((l) => l.world === wi).map((l) => {
                                const s = progress[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                        <span className="flex-1">{l.title}</span>
                                        <span aria-label={`${s} of 3 stars`}>
                                            {"⭐".repeat(s)}
                                            <span className="opacity-30">{"⭐".repeat(3 - s)}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}
