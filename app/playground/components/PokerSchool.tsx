"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { OPEN_POSITIONS, POSITION_INFO, type OpenPosition } from "../poker-school/chart";
import { LEVELS, WORLDS, levelsOf } from "../poker-school/levels";
import { loadSoundSetting, setSoundEnabled, chipSound } from "../poker-school/sound";
import ChartGrid from "./poker/ChartGrid";
import FreePlay from "./poker/FreePlay";
import LevelPlay from "./poker/LevelPlay";

type Progress = Record<string, number>;
type Tab = "learn" | "play" | "chart";
const SAVE_KEY = "poker-school-v1";

export default function PokerSchool() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    const [tab, setTab] = useState<Tab>("learn");
    const [sound, setSound] = useState(true);
    const [chartPos, setChartPos] = useState<OpenPosition>("BTN");

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as { stars?: Progress } | null;
                if (saved?.stars) setProgress(saved.stars);
            } catch {
                /* ignore broken saves */
            }
            setSound(loadSoundSetting());
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify({ stars: progress }));
    }, [progress, loaded]);

    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    const level = LEVELS.find((l) => l.id === levelId);
    const index = level ? LEVELS.indexOf(level) : -1;

    if (level)
        return (
            <LevelPlay
                key={level.id}
                level={level}
                hasNext={index + 1 < LEVELS.length}
                onBack={() => setLevelId(null)}
                onNext={() => setLevelId(LEVELS[index + 1].id)}
                onDone={(stars) => setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, stars) }))}
            />
        );

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">♠️ Poker School</h1>
                    <p className="text-muted-foreground">Texas Hold&apos;em as a game of skill and probability. Play chips only.</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            const on = !sound;
                            setSound(on);
                            setSoundEnabled(on);
                            if (on) chipSound();
                        }}
                        aria-pressed={sound}
                        aria-label={sound ? "Sound is on. Turn it off" : "Sound is off. Turn it on"}
                        className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg"
                    >
                        {sound ? "🔊" : "🔇"}
                    </button>
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                </div>
            </header>
            <nav className="flex flex-wrap gap-2" aria-label="Poker School sections">
                {(
                    [
                        ["learn", "📚 Learn"],
                        ["play", "🎲 Free play"],
                        ["chart", "📋 Hand chart"],
                    ] as const
                ).map(([t, label]) => (
                    <button key={t} type="button" onClick={() => setTab(t)} aria-current={tab === t} className={`rounded-xl border-2 px-4 py-2 font-bold ${tab === t ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-accent"}`}>
                        {label}
                    </button>
                ))}
            </nav>
            {tab === "learn" && (
                <>
                    <div className="grid gap-4 md:grid-cols-2">
                        {WORLDS.map((w) => (
                            <section key={w.id} className="card-pop p-4">
                                <h2 className="text-xl font-bold">
                                    {w.icon} {w.id}. {w.title}
                                </h2>
                                <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                                <div className="flex flex-col gap-2">
                                    {levelsOf(w.id).map((l) => {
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
                    <p className="text-sm text-muted-foreground">
                        Related: <Link href="/playground/quant-arena" className="font-semibold text-primary hover:underline">Quant Arena</Link> teaches expected value and probability. <Link href="/playground/game-theory" className="font-semibold text-primary hover:underline">Game Theory Gym</Link> teaches mixed strategies, which is why good players bluff some of the time.
                    </p>
                </>
            )}
            {tab === "play" && <FreePlay />}
            {tab === "chart" && (
                <div className="card-pop flex flex-col gap-3 p-4">
                    <h2 className="text-xl font-bold">Opening chart (first one in, 6-max, 100 big blinds)</h2>
                    <div className="flex flex-wrap gap-2">
                        {OPEN_POSITIONS.map((p) => (
                            <button key={p} type="button" onClick={() => setChartPos(p)} className={`rounded-xl border-2 px-3 py-1 font-bold ${chartPos === p ? "border-primary bg-primary/10" : "border-border bg-card"}`}>
                                {p}
                            </button>
                        ))}
                    </div>
                    <ChartGrid pos={chartPos} />
                    <p className="text-sm">{POSITION_INFO[chartPos].note}</p>
                    <p className="text-sm text-muted-foreground">Charts are guidelines. They change with stack size, the rake, and the players at your table. Use them to learn which hands are strong, not to stop thinking.</p>
                </div>
            )}
            <footer className="rounded-xl border-2 border-border bg-card p-3 text-sm">
                <p className="font-bold">Play responsibly</p>
                <p>Poker School uses play chips only. No real money is used and nothing here is a way to make money. Poker for real stakes can lose money and become a problem. If it stops being fun, take a break and talk to someone you trust or a local support service.</p>
            </footer>
        </div>
    );
}
