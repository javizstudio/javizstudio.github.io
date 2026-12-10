"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MAX_STARS, emptyProgress, parseProgress, totalStars, worldDone, worldStars, type Progress } from "../big-history/game";
import { LEVELS, WORLDS, levelsOf } from "../big-history/levels";
import { chime } from "../big-history/sound";
import { CalendarExplorer, ExtinctionsExplorer, FamilyExplorer, LogExplorer, RocksExplorer, StoryExplorer } from "./bighistory/Explorers";
import LevelPlay from "./bighistory/LevelPlay";
import { Stars } from "./bighistory/parts";

const SAVE_KEY = "big-history-v1";
type Tab = "missions" | "story" | "calendar" | "zoom" | "rocks" | "extinctions" | "family";
const TABS: { id: Tab; label: string }[] = [
    { id: "missions", label: "🎮 Missions" },
    { id: "story", label: "📖 Story" },
    { id: "calendar", label: "📅 Cosmic calendar" },
    { id: "zoom", label: "🔭 Zoom timeline" },
    { id: "rocks", label: "🪨 Rock column" },
    { id: "extinctions", label: "☄️ Extinctions" },
    { id: "family", label: "🦴 Family tree" },
];

export default function BigHistory() {
    const [progress, setProgress] = useState<Progress>(emptyProgress);
    const [loaded, setLoaded] = useState(false);
    const [tab, setTab] = useState<Tab>("missions");
    const [levelId, setLevelId] = useState<string | null>(null);

    useEffect(() => {
        const t = setTimeout(() => {
            setProgress(parseProgress(localStorage.getItem(SAVE_KEY)));
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    const sound = progress.sound;
    const toggleSound = () => {
        const on = !progress.sound;
        setProgress((p) => ({ ...p, sound: on }));
        if (on) chime(true);
    };

    const level = levelId ? LEVELS.find((l) => l.id === levelId) : undefined;
    if (level) {
        const idx = LEVELS.indexOf(level);
        const next = LEVELS[idx + 1];
        return (
            <LevelPlay
                key={level.id}
                level={level}
                sound={sound}
                onBack={() => {
                    setLevelId(null);
                    window.scrollTo({ top: 0 });
                }}
                onDone={(stars) => setProgress((p) => ({ ...p, done: { ...p.done, [level.id]: Math.max(p.done[level.id] ?? 0, stars) } }))}
                onNext={next ? () => {
                    setLevelId(next.id);
                    window.scrollTo({ top: 0 });
                } : null}
            />
        );
    }

    return (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🌌 Big History</h1>
                    <p className="text-muted-foreground">From the Big Bang to the first farmers.</p>
                </div>
                <span className="rounded-full border-2 border-border bg-card px-4 py-2 font-bold" aria-label={`${totalStars(progress)} of ${MAX_STARS} stars`}>
                    ⭐ {totalStars(progress)} / {MAX_STARS}
                </span>
                <button type="button" onClick={toggleSound} aria-pressed={sound} aria-label={sound ? "Sound is on. Tap to mute." : "Sound is off. Tap to turn on."} className="h-11 w-11 rounded-full border-2 border-border bg-card text-xl hover:bg-accent">
                    {sound ? "🔊" : "🔇"}
                </button>
            </header>

            <nav aria-label="Sections" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {TABS.map((t) => (
                    <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)} className={`shrink-0 rounded-full border-2 px-4 py-2 font-bold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f97316] ${tab === t.id ? "border-[#1e293b] bg-[#1e293b] text-white" : "border-border bg-card hover:bg-accent"}`}>
                        {t.label}
                    </button>
                ))}
            </nav>

            {tab === "missions" && (
                <>
                    <section className="card-pop p-4">
                        <p>
                            <b>Welcome, time traveller!</b> You will go from the Big Bang, 13.8 billion years ago, to the first farmers, about 11,000 years ago. This goes deeper than the History Time Machine, which starts with people. Place events on a cosmic calendar, dig fossils in the right rock layer, solve the family tree and meet the five mass extinctions. Dates are the best current estimates and the sources are in the Story tab.
                        </p>
                    </section>
                    {WORLDS.map((w) => {
                        const ls = levelsOf(w.id);
                        return (
                            <section key={w.id} className="flex flex-col gap-2">
                                <div>
                                    <h2 className="text-xl font-extrabold" style={{ color: w.color }}>
                                        {w.emoji} {w.name}
                                    </h2>
                                    <p className="text-sm text-muted-foreground">
                                        {w.blurb} · {worldDone(progress, w.id)} of {ls.length} done · ⭐ {worldStars(progress, w.id)} / {ls.length * 3}
                                    </p>
                                </div>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {ls.map((l) => {
                                        const s = progress.done[l.id] ?? 0;
                                        return (
                                            <button key={l.id} type="button" onClick={() => { setLevelId(l.id); window.scrollTo({ top: 0 }); }} className="flex items-center gap-2 rounded-xl border-2 bg-card px-3 py-3 text-left font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f97316]" style={{ borderColor: s ? w.color : undefined }}>
                                                <span className="flex-1">
                                                    {l.title}
                                                    <span className="block text-xs font-normal text-muted-foreground">{l.kind === "quiz" ? "Quiz" : l.kind === "order" ? "Put in order" : l.kind === "place" ? (l.axis === "cal" ? "Cosmic calendar" : "Log timeline") : l.mode === "dig" ? "Dig for fossils" : l.mode === "tree" ? "Family tree" : l.mode === "dino" ? "Dinosaur periods" : l.mode === "cause" ? "Match the cause" : "Sort the ages"}</span>
                                                </span>
                                                <Stars n={s} />
                                            </button>
                                        );
                                    })}
                                </div>
                            </section>
                        );
                    })}
                    <p className="text-sm text-muted-foreground">Your stars are saved in this browser.</p>
                </>
            )}
            {tab === "story" && <StoryExplorer />}
            {tab === "calendar" && <CalendarExplorer />}
            {tab === "zoom" && <LogExplorer />}
            {tab === "rocks" && <RocksExplorer />}
            {tab === "extinctions" && <ExtinctionsExplorer />}
            {tab === "family" && <FamilyExplorer />}
        </div>
    );
}
