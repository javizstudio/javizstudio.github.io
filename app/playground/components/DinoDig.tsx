"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DINOS, dinoById, type DinoId } from "../dino-dig/data";
import { LEVELS, WORLDS, levelsInWorld, type BuildLevel, type DigLevel, type Level, type MatchLevel, type QuizLevel } from "../dino-dig/levels";
import { combineStars, nameQuestion, periodQuestion } from "../dino-dig/play";
import { play } from "../dino-dig/sound";
import Build from "./dino/Build";
import DigSite from "./dino/DigSite";
import Gallery, { DinoCard } from "./dino/Gallery";
import Match from "./dino/Match";
import Quiz from "./dino/Quiz";

type Save = { stars: Record<string, number>; muted: boolean };
const SAVE_KEY = "dino-dig-v1";

type Stage = "intro" | "dig" | "build" | "name" | "card" | "play";

/** One dig, build or question level, from the story to the fact card. */
function LevelRunner({ level, sound, onDone }: { level: Level; sound: boolean; onDone: (stars: number) => void }) {
    const [stage, setStage] = useState<Stage>("intro");
    const [parts, setParts] = useState<number[]>([]);
    const dinoId: DinoId | null = level.kind === "dig" || level.kind === "build" ? level.dino : null;
    const dino = dinoId ? dinoById(dinoId) : undefined;
    const mystery = (level.kind === "dig" && !!level.mystery) || (level.kind === "build" && level.mystery);
    const finish = (extra: number[]) => onDone(combineStars([...parts, ...extra]));

    const intro = (
        <div className="flex flex-col gap-3">
            <p className="text-lg">{level.story}</p>
            <button
                type="button"
                onClick={() => {
                    play("good", sound);
                    setStage(level.kind === "build" ? "build" : level.kind === "dig" ? "dig" : "play");
                }}
                className="rounded-xl bg-[#f59e0b] px-4 py-3 text-lg font-extrabold text-white"
            >
                Let&apos;s go!
            </button>
        </div>
    );

    const after = (s: number) => {
        setParts((p) => [...p, s]);
        setStage(mystery ? "name" : "card");
    };

    let body: React.ReactNode = intro;
    if (stage === "play") {
        if (level.kind === "quiz") {
            const q = level as QuizLevel;
            body = <Quiz id={q.id} question={q.question} options={q.options} answer={q.answer} figure={q.figure} sound={sound} onSolved={(s) => (setParts([s]), setStage("card"))} label="See what we learned" />;
        } else if (level.kind === "match") {
            body = <Match level={level as MatchLevel} sound={sound} onSolved={(s) => (setParts([s]), setStage("card"))} />;
        }
    } else if (stage === "dig") {
        const d = level as DigLevel;
        body = <DigSite level={d} sound={sound} onFinish={(r) => (setParts([r.stars]), d.dino ? setStage("build") : setStage("card"))} />;
    } else if (stage === "build") {
        const b = level as DigLevel | BuildLevel;
        body = <Build dino={b.dino!} seed={level.id} sound={sound} hint={b.kind === "build" ? b.hint : "Drag each bone to its outline. The shapes tell you where they go."} onDone={after} />;
    } else if (stage === "name") {
        const q = nameQuestion(dinoId!);
        body = <Quiz id={`${level.id}-name`} question={q.question} options={q.options} answer={q.answer} sound={sound} onSolved={(s) => (setParts((p) => [...p, s]), setStage("card"))} label="Show the fact card" />;
    } else if (stage === "card") {
        const q = dinoId ? periodQuestion(dinoId) : null;
        body = (
            <div className="flex flex-col gap-3">
                {dino && <DinoCard dino={dino} />}
                <p className="rounded-xl bg-[#fef3c7] px-3 py-2 font-semibold text-[#78350f]">💡 {level.learned}</p>
                {q ? (
                    <Quiz id={`${level.id}-period`} question={q.question} options={q.options} answer={q.answer} sound={sound} onSolved={(s) => finish([s])} label="Add to my museum" />
                ) : (
                    <button type="button" onClick={() => finish([])} className="rounded-xl bg-[#16a34a] px-4 py-3 text-lg font-extrabold text-white">
                        Got it! Continue
                    </button>
                )}
            </div>
        );
    }
    return <div className="flex flex-col gap-3">{body}</div>;
}

export default function DinoDig() {
    const [save, setSave] = useState<Save>({ stars: {}, muted: false });
    const [loaded, setLoaded] = useState(false);
    const [view, setView] = useState<"map" | "gallery" | string>("map");

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Save> | null;
                if (raw) setSave({ stars: raw.stars ?? {}, muted: !!raw.muted });
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    }, [save, loaded]);

    const sound = !save.muted;
    const found = DINOS.filter((d) => LEVELS.some((l) => (l.kind === "dig" || l.kind === "build") && l.dino === d.id && save.stars[l.id])).map((d) => d.id);
    const total = Object.values(save.stars).reduce((a, b) => a + b, 0);

    const level = LEVELS.find((l) => l.id === view);
    const header = (
        <header className="flex flex-wrap items-center gap-3">
            <div>
                <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <h1 className="text-3xl font-extrabold">🦴 Dino Dig</h1>
            </div>
            <button
                type="button"
                onClick={() => setSave((s) => ({ ...s, muted: !s.muted }))}
                aria-label={sound ? "Sound is on. Tap to mute." : "Sound is off. Tap to turn on."}
                className="ml-auto rounded-full border-2 border-border bg-card px-3 py-1 text-xl"
            >
                {sound ? "🔊" : "🔇"}
            </button>
            <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                ⭐ {total} / {LEVELS.length * 3}
            </p>
        </header>
    );

    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
                {header}
                <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setView("map")} className="text-sm font-semibold text-primary hover:underline">
                        ← All levels
                    </button>
                    <h2 className="text-xl font-bold">{level.title}</h2>
                </div>
                <LevelRunner
                    key={level.id}
                    level={level}
                    sound={sound}
                    onDone={(stars) => {
                        setSave((s) => ({ ...s, stars: { ...s.stars, [level.id]: Math.max(s.stars[level.id] ?? 0, stars) } }));
                        setView(next ? next.id : "map");
                    }}
                />
            </div>
        );
    }

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            {header}
            <p className="text-muted-foreground">Brush away the sand, break the rock, find fossil bones and build the skeleton. Every dinosaur you find goes into your museum.</p>
            <div className="flex gap-2">
                <button type="button" onClick={() => setView("map")} aria-pressed={view === "map"} className={`rounded-xl border-2 px-4 py-2 font-bold ${view === "map" ? "border-[#f59e0b] bg-[#fef3c7]" : "border-border bg-card"}`}>
                    🗺️ Levels
                </button>
                <button type="button" onClick={() => setView("gallery")} aria-pressed={view === "gallery"} className={`rounded-xl border-2 px-4 py-2 font-bold ${view === "gallery" ? "border-[#f59e0b] bg-[#fef3c7]" : "border-border bg-card"}`}>
                    🏛️ Museum ({found.length}/{DINOS.length})
                </button>
            </div>
            {view === "gallery" ? (
                <Gallery found={found} />
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {WORLDS.map((w, wi) => (
                        <section key={w.title} className="card-pop p-4">
                            <h2 className="text-xl font-bold">
                                {w.icon} {w.title}
                            </h2>
                            <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                            <div className="flex flex-col gap-2">
                                {levelsInWorld(wi).map((l) => {
                                    const s = save.stars[l.id] ?? 0;
                                    return (
                                        <button key={l.id} type="button" onClick={() => setView(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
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
            )}
        </div>
    );
}
