"use client";

import Link from "next/link";
import { useState } from "react";
import { MISSIONS } from "../ear-trainer/missions";
import { DrillsPanel } from "./ear/DrillsPanel";
import { LearnPanel } from "./ear/LearnPanel";
import { MissionsPanel } from "./ear/MissionsPanel";
import { useEarProgress, useEarSound } from "./ear/useEar";

type Tab = "learn" | "missions" | "drills";
const TABS: { id: Tab; icon: string; title: string }[] = [
    { id: "learn", icon: "🎓", title: "Learn" },
    { id: "missions", icon: "🗺️", title: "Missions" },
    { id: "drills", icon: "👂", title: "Ear drills" },
];

export default function EarTrainer() {
    const { progress, setProgress } = useEarProgress();
    const sound = useEarSound(progress.muted, progress.volume);
    const [tab, setTab] = useState<Tab>("learn");
    const stars = Object.values(progress.missions).reduce((a, b) => a + b, 0);
    const done = MISSIONS.filter((m) => progress.missions[m.id] > 0).length;

    return (
        <div className="flex-1 px-4 py-6 sm:px-6">
            <div className="mx-auto max-w-6xl">
                <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-2xl font-bold">
                        <span aria-hidden="true">👂</span> Ear Trainer
                    </h1>
                    <span className="text-sm font-semibold text-muted-foreground" title="Missions finished and stars">
                        🗺️ {done}/{MISSIONS.length} · ⭐ {stars}
                    </span>
                    <div className="ml-auto flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                if (!progress.muted) sound.stop();
                                setProgress((p) => ({ ...p, muted: !p.muted }));
                            }}
                            aria-pressed={progress.muted}
                            title={progress.muted ? "Sound is off. Tap to turn it on." : "Sound is on. Tap to mute."}
                            className="min-h-10 rounded-full border-2 border-border bg-card px-3 py-1 text-lg hover:bg-accent"
                        >
                            <span aria-hidden="true">{progress.muted ? "🔇" : "🔊"}</span>
                            <span className="sr-only">{progress.muted ? "Sound off" : "Sound on"}</span>
                        </button>
                        <label className="flex items-center gap-2 text-sm font-semibold">
                            <span className="sr-only">Volume</span>
                            <input
                                type="range"
                                min={0}
                                max={1}
                                step={0.05}
                                value={progress.volume}
                                disabled={progress.muted}
                                onChange={(e) => setProgress((p) => ({ ...p, volume: Number(e.target.value) }))}
                                onPointerUp={() => sound.note(69)}
                                className="w-24 sm:w-32"
                                aria-label="Volume"
                            />
                        </label>
                    </div>
                </div>

                <div role="tablist" aria-label="Sections" className="mb-5 flex flex-wrap gap-2">
                    {TABS.map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            role="tab"
                            aria-selected={tab === t.id}
                            onClick={() => setTab(t.id)}
                            className={`min-h-11 rounded-full border-2 px-5 py-2 text-base font-bold ${tab === t.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"}`}
                        >
                            <span aria-hidden="true">{t.icon}</span> {t.title}
                        </button>
                    ))}
                    <p className="self-center text-sm text-muted-foreground">Sound starts after your first tap.</p>
                </div>

                {tab === "learn" && <LearnPanel sound={sound} />}
                {tab === "missions" && <MissionsPanel sound={sound} progress={progress} setProgress={setProgress} />}
                {tab === "drills" && <DrillsPanel sound={sound} progress={progress} setProgress={setProgress} />}
            </div>
        </div>
    );
}
