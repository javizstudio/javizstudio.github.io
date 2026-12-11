"use client";

import Link from "next/link";
import { useState } from "react";
import { LEVELS, WORLDS } from "../beat-maker/levels";
import { FreePlay } from "./beat/FreePlay";
import { LevelPlay } from "./beat/LevelPlay";
import { useProgress } from "./beat/store";
import { usePlayer } from "./beat/usePlayer";

type View = { kind: "home" } | { kind: "free" } | { kind: "level"; id: string };

export default function BeatMaker() {
    const { progress, setProgress } = useProgress();
    const [view, setView] = useState<View>({ kind: "home" });
    const player = usePlayer(progress.muted, progress.master);
    const toggleMute = () => setProgress((p) => ({ ...p, muted: !p.muted }));

    if (view.kind === "free") return <FreePlay player={player} progress={progress} setProgress={setProgress} onBack={() => setView({ kind: "home" })} />;
    if (view.kind === "level") {
        const level = LEVELS.find((l) => l.id === view.id);
        if (level) return <LevelPlay key={level.id} level={level} player={player} progress={progress} setProgress={setProgress} onBack={() => setView({ kind: "home" })} onGo={(id) => setView({ kind: "level", id })} />;
    }

    const total = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    const firstOpen = LEVELS.find((l) => !progress.stars[l.id])?.id;
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🥁 Beat Maker</h1>
                    <p className="text-muted-foreground">Tap the grid to build a beat, press play and listen. Learn what rhythm is on the way.</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <button type="button" onClick={() => { toggleMute(); }} aria-pressed={progress.muted} title={progress.muted ? "Sound is off" : "Sound is on"} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg hover:bg-accent">
                        {progress.muted ? "🔇" : "🔊"}
                    </button>
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                </div>
            </header>
            <button type="button" onClick={() => { player.eng().click("tap"); setView({ kind: "free" }); }} className="card-pop flex items-center gap-3 p-4 text-left hover:bg-accent">
                <span className="text-4xl" aria-hidden="true">🎛</span>
                <span>
                    <span className="block text-xl font-extrabold">Free play</span>
                    <span className="block text-muted-foreground">All the instruments, swing, a mixer, 8 saved beats and share codes.</span>
                </span>
            </button>
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => (
                    <section key={w.title} className="card-pop p-4">
                        <h2 className="text-xl font-bold">
                            {w.icon} {w.title}
                        </h2>
                        <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                        <div className="flex flex-col gap-2">
                            {LEVELS.filter((l) => l.world === wi).map((l) => {
                                const s = progress.stars[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => { player.eng().click("tap"); setView({ kind: "level", id: l.id }); }} className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left font-semibold hover:bg-accent ${l.id === firstOpen ? "border-[#f97316] bg-[#fff7ed]" : "border-border bg-card"}`}>
                                        <span className="flex-1">{l.title}</span>
                                        {l.id === firstOpen && <span className="text-xs font-extrabold text-[#c2410c]">NEXT</span>}
                                        <span aria-label={`${s} of 3 stars`}>{"⭐".repeat(s) || "☆"}</span>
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
