"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { KOCH_START, type Memory, updateMemory, weakChars } from "../morse-code/koch";
import { LEVELS, WORLDS, isUnlocked, missedChars, type Level } from "../morse-code/levels";
import KochTrainer from "./morse/KochTrainer";
import LevelPlay, { type RoundResult } from "./morse/LevelPlay";
import { ChartPanel, SenderPanel, StoryPanel, TimingPanel, TranslatePanel, type Speed } from "./morse/Panels";

type Progress = { stars: Record<string, number>; memory: Memory; koch: number; wpm: number; eff: number; sound: boolean };
const SAVE_KEY = "morse-code-v1";
const newSeed = () => Date.now() % 2147483647;
const FRESH: Progress = { stars: {}, memory: {}, koch: KOCH_START, wpm: 15, eff: 15, sound: true };

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** Reads a saved game. Anything odd falls back to the default. */
function parse(raw: string | null): Progress {
    try {
        const o = JSON.parse(raw ?? "{}") as Partial<Progress>;
        const wpm = num(o.wpm, 5, 30, FRESH.wpm);
        return {
            stars: o.stars && typeof o.stars === "object" ? o.stars : {},
            memory: o.memory && typeof o.memory === "object" ? o.memory : {},
            koch: Math.round(num(o.koch, KOCH_START, 40, KOCH_START)),
            wpm,
            eff: Math.min(wpm, num(o.eff, 3, 30, wpm)),
            sound: o.sound !== false,
        };
    } catch {
        return FRESH;
    }
}

const TABS = [
    ["learn", "🎮 Levels"],
    ["koch", "⚡ Koch"],
    ["send", "🔘 Tap key"],
    ["translate", "↔ Translate"],
    ["chart", "🌳 Chart"],
    ["timing", "⏱ Timing"],
    ["story", "📜 Story"],
] as const;
type Tab = (typeof TABS)[number][0];

export default function MorseCode() {
    const [progress, setProgress] = useState<Progress>(FRESH);
    const [loaded, setLoaded] = useState(false);
    const [tab, setTab] = useState<Tab>("learn");
    const [play, setPlay] = useState<{ level: Level; seed: number } | null>(null);

    useEffect(() => {
        const t = setTimeout(() => {
            setProgress(parse(localStorage.getItem(SAVE_KEY)));
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    const speed: Speed = { wpm: progress.wpm, eff: progress.eff, sound: progress.sound };
    const setSpeed = (s: Speed) => setProgress((p) => ({ ...p, wpm: s.wpm, eff: s.eff, sound: s.sound }));
    const totalStars = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    const weak = weakChars(progress.memory);

    const open = (level: Level) => setPlay({ level, seed: newSeed() });

    const finish = (r: RoundResult) => {
        const level = play!.level;
        let mem = progress.memory;
        r.questions.forEach((q, k) => {
            const missed = new Set(missedChars(q, r.answers[k] ?? ""));
            mem = updateMemory(mem, q.chars, q.chars.map((c) => !missed.has(c)));
        });
        setProgress((p) => ({ ...p, memory: mem, stars: { ...p.stars, [level.id]: Math.max(p.stars[level.id] ?? 0, r.stars) } }));
    };

    if (play) {
        const next = LEVELS[play.level.id];
        return (
            <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
                <LevelPlay
                    key={`${play.level.id}-${play.seed}`}
                    level={play.level}
                    seed={play.seed}
                    memory={progress.memory}
                    sound={progress.sound}
                    onDone={finish}
                    onExit={() => setPlay(null)}
                    onRetry={() => setPlay({ level: play.level, seed: newSeed() })}
                    onNext={next ? () => setPlay({ level: next, seed: newSeed() }) : undefined}
                />
            </div>
        );
    }

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">📡 Morse Code</h1>
                    <p className="text-muted-foreground">Learn the code of dots and dashes. Listen, tap, flash and decode.</p>
                </div>
                <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {totalStars} / {LEVELS.length * 3}
                </p>
                <button
                    type="button"
                    onClick={() => setSpeed({ ...speed, sound: !speed.sound })}
                    aria-pressed={speed.sound}
                    aria-label={speed.sound ? "Sound is on. Tap to mute." : "Sound is off. Tap to turn on."}
                    className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold hover:bg-accent"
                >
                    {speed.sound ? "🔊" : "🔇"}
                </button>
            </header>

            <nav className="flex flex-wrap gap-1.5" aria-label="Sections">
                {TABS.map(([id, label]) => (
                    <button key={id} type="button" onClick={() => setTab(id)} aria-current={tab === id} className={`rounded-full border-2 px-3 py-1 text-sm font-bold ${tab === id ? "border-[#f59e0b] bg-[#f59e0b] text-[#1c1917]" : "border-border bg-card hover:bg-accent"}`}>
                        {label}
                    </button>
                ))}
            </nav>

            {(tab === "koch" || tab === "send" || tab === "translate") && (
                <div className="card-pop grid gap-3 p-3 sm:grid-cols-2">
                    <label className="block text-sm font-bold">
                        Letter speed: {progress.wpm} wpm
                        <input type="range" min={5} max={30} value={progress.wpm} onChange={(e) => setProgress((p) => ({ ...p, wpm: Number(e.target.value), eff: Math.min(p.eff, Number(e.target.value)) }))} className="mt-1 w-full accent-[#f59e0b]" />
                    </label>
                    <label className="block text-sm font-bold">
                        Overall speed: {progress.eff} wpm {progress.eff < progress.wpm ? "(Farnsworth)" : ""}
                        <input type="range" min={3} max={progress.wpm} value={progress.eff} onChange={(e) => setProgress((p) => ({ ...p, eff: Number(e.target.value) }))} className="mt-1 w-full accent-[#f59e0b]" />
                    </label>
                </div>
            )}

            {tab === "learn" && (
                <>
                    {weak.length > 0 && (
                        <p className="card-pop p-3 text-sm">
                            Letters to practise: <b className="font-mono">{weak.join(" ")}</b>. They show up more often in the levels.
                        </p>
                    )}
                    <div className="grid gap-4 md:grid-cols-2">
                        {WORLDS.map((w, wi) => (
                            <section key={w.title} className="card-pop p-4">
                                <h2 className="text-xl font-bold">
                                    {w.icon} {w.title}
                                </h2>
                                <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                                <div className="flex flex-col gap-2">
                                    {LEVELS.filter((l) => l.world === wi).map((l) => {
                                        const s = progress.stars[String(l.id)] ?? 0;
                                        const open_ = isUnlocked(progress.stars, l.id);
                                        return (
                                            <button key={l.id} type="button" disabled={!open_} onClick={() => open(l)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent disabled:opacity-50">
                                                <span className="w-6 text-sm text-muted-foreground">{open_ ? l.id : "🔒"}</span>
                                                <span className="flex-1">
                                                    {l.title}
                                                    <span className="block text-xs font-normal text-muted-foreground">{{ listen: "Listen", flash: "Flash", decode: "Decode", encode: "Encode", send: "Tap key" }[l.mode]}</span>
                                                </span>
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
                </>
            )}
            {tab === "koch" && <KochTrainer n={progress.koch} memory={progress.memory} sound={progress.sound} wpm={progress.wpm} eff={progress.eff} onChange={(n, memory) => setProgress((p) => ({ ...p, koch: n, memory }))} />}
            {tab === "send" && <SenderPanel speed={speed} />}
            {tab === "translate" && <TranslatePanel speed={speed} />}
            {tab === "chart" && <ChartPanel speed={speed} />}
            {tab === "timing" && <TimingPanel speed={speed} setSpeed={setSpeed} />}
            {tab === "story" && <StoryPanel speed={speed} />}

            <p className="text-xs text-muted-foreground">Real Morse is a little more varied than this game. Here the tone is a plain sine wave and the timing is exact. Your progress is saved in this browser.</p>
        </div>
    );
}
