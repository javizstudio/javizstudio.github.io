"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { HAND_LEVELS, WORLDS, generate, type Level } from "../algebra-quest/levels";
import BalanceLevel from "./algebra/Balance";
import { CollectLevel, ExpandLevel, SubstituteLevel } from "./algebra/Expressions";
import IneqLevel from "./algebra/Inequality";
import { GradientLevel, ParallelLevel, ThroughLevel } from "./algebra/Lines";
import { FactorLevel, ParabolaLevel } from "./algebra/Quad";
import { CrossLevel, ElimLevel } from "./algebra/Simul";
import { Btn } from "./algebra/shared";

type Progress = { stars: Record<string, number>; practice: number[] };
const SAVE_KEY = "algebra-quest-v1";
const EMPTY: Progress = { stars: {}, practice: WORLDS.map(() => 0) };
const COLORS = ["#38bdf8", "#4ade80", "#fbbf24", "#2dd4bf", "#f472b6", "#a78bfa"];
const MAP_POINTS = WORLDS.map((_, i) => ({ x: 60 + i * 104, y: i % 2 === 0 ? 140 : 75 }));

function LevelBody({ level, onSolved }: { level: Level; onSolved: (stars: number) => void }) {
    switch (level.kind) {
        case "balance": return <BalanceLevel level={level} onSolved={onSolved} />;
        case "collect": return <CollectLevel level={level} onSolved={onSolved} />;
        case "expand": return <ExpandLevel level={level} onSolved={onSolved} />;
        case "substitute": return <SubstituteLevel level={level} onSolved={onSolved} />;
        case "ineq": return <IneqLevel level={level} onSolved={onSolved} />;
        case "through": return <ThroughLevel level={level} onSolved={onSolved} />;
        case "parallel": return <ParallelLevel level={level} onSolved={onSolved} />;
        case "gradient": return <GradientLevel level={level} onSolved={onSolved} />;
        case "cross": return <CrossLevel level={level} onSolved={onSolved} />;
        case "elim": return <ElimLevel level={level} onSolved={onSolved} />;
        case "factor": return <FactorLevel level={level} onSolved={onSolved} />;
        case "parabola": return <ParabolaLevel level={level} onSolved={onSolved} />;
    }
}

function Play({ level, practice, onBack, onResult, onNext }: { level: Level; practice: boolean; onBack: () => void; onResult: (stars: number) => void; onNext: () => void }) {
    const [won, setWon] = useState<number | null>(null);
    const [hint, setHint] = useState(false);
    const [round, setRound] = useState(0);
    const world = WORLDS[level.world];
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <Btn onClick={onBack}>← Map</Btn>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-muted-foreground">
                        {world.icon} {world.title}
                        {practice ? " · Endless practice" : ""}
                    </p>
                    <h1 className="text-2xl font-extrabold">{level.title}</h1>
                </div>
                <Btn onClick={() => setHint((h) => !h)}>{hint ? "Hide hint" : "💡 Hint"}</Btn>
            </header>
            <p className="rounded-xl bg-card px-3 py-2 text-lg font-semibold">{level.story}</p>
            {hint && <p className="rounded-xl border-2 border-[#facc15] bg-[#fefce8] px-3 py-2 font-semibold text-[#713f12]">💡 {level.hint}</p>}
            <LevelBody
                key={`${level.id}-${round}`}
                level={level}
                onSolved={(s) => {
                    setWon(s);
                    onResult(s);
                }}
            />
            {won !== null && (
                <div className="card-pop flex flex-col items-center gap-3 p-5 text-center" role="status">
                    <p className="text-3xl" aria-label={`${won} of 3 stars`}>
                        {"⭐".repeat(won)}
                        <span className="opacity-25">{"⭐".repeat(3 - won)}</span>
                    </p>
                    <p className="text-xl font-extrabold">Level complete!</p>
                    <p className="max-w-xl font-semibold">💡 {world.idea}</p>
                    <div className="flex flex-wrap justify-center gap-2">
                        <Btn tone="go" onClick={onNext}>
                            {practice ? "Another one!" : "Next level →"}
                        </Btn>
                        <Btn
                            onClick={() => {
                                setWon(null);
                                setRound((r) => r + 1);
                            }}
                        >
                            Play again
                        </Btn>
                        <Btn onClick={onBack}>Back to map</Btn>
                    </div>
                </div>
            )}
        </div>
    );
}

export default function AlgebraQuest() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [world, setWorld] = useState(0);
    const [play, setPlay] = useState<{ level: Level; practice: boolean } | null>(null);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (raw && typeof raw === "object") setProgress({ stars: raw.stars ?? {}, practice: WORLDS.map((_, i) => raw.practice?.[i] ?? 0) });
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

    const worldLevels = (w: number) => HAND_LEVELS.filter((l) => l.world === w);
    const total = Object.entries(progress.stars).reduce((a, [id, s]) => a + (HAND_LEVELS.some((l) => l.id === id) ? s : 0), 0);

    if (play) {
        const { level, practice } = play;
        return (
            <Play
                key={level.id}
                level={level}
                practice={practice}
                onBack={() => setPlay(null)}
                onResult={(s) =>
                    setProgress((p) =>
                        practice
                            ? { ...p, practice: p.practice.map((c, i) => (i === level.world && generate(level.world, c).id === level.id ? c + 1 : c)) }
                            : { ...p, stars: { ...p.stars, [level.id]: Math.max(p.stars[level.id] ?? 0, s) } },
                    )
                }
                onNext={() => {
                    if (practice) {
                        const done = progress.practice[level.world];
                        const n = generate(level.world, done).id === level.id ? done + 1 : done;
                        return setPlay({ level: generate(level.world, n), practice: true });
                    }
                    const next = HAND_LEVELS[HAND_LEVELS.indexOf(HAND_LEVELS.find((l) => l.id === level.id)!) + 1];
                    if (next) {
                        setWorld(next.world);
                        setPlay({ level: next, practice: false });
                    } else setPlay(null);
                }}
            />
        );
    }

    const w = WORLDS[world];
    const stars = (id: string) => progress.stars[id] ?? 0;
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">⚖️ Algebra Quest</h1>
                    <p className="text-muted-foreground">An equation is a balance. Do the same thing to both sides and it stays level.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {HAND_LEVELS.length * 3}
                </p>
            </header>

            <svg viewBox="0 0 640 220" className="w-full rounded-3xl border-4 border-[#1e293b] bg-gradient-to-b from-[#bae6fd] to-[#fef9c3]" role="group" aria-label="World map">
                <polyline points={MAP_POINTS.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#92400e" strokeWidth={5} strokeDasharray="4 10" strokeLinecap="round" />
                {WORLDS.map((wd, i) => {
                    const p = MAP_POINTS[i];
                    const got = worldLevels(i).reduce((a, l) => a + stars(l.id), 0);
                    const max = worldLevels(i).length * 3;
                    return (
                        <g key={wd.title} role="button" tabIndex={0} aria-label={`${wd.title}: ${got} of ${max} stars`} aria-pressed={world === i} className="cursor-pointer" onClick={() => setWorld(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setWorld(i)}>
                            {world === i && <circle cx={p.x} cy={p.y} r={44} fill="none" stroke="#0f172a" strokeWidth={4} strokeDasharray="6 5" />}
                            <circle cx={p.x} cy={p.y} r={36} fill={COLORS[i]} stroke="#1e293b" strokeWidth={4} />
                            <text x={p.x} y={p.y + 12} fontSize="34" textAnchor="middle">
                                {wd.icon}
                            </text>
                            <text x={p.x} y={p.y + (i % 2 === 0 ? 62 : -48)} fontSize="12" fontWeight="bold" textAnchor="middle" fill="#0f172a">
                                {wd.title}
                            </text>
                            <text x={p.x} y={p.y + (i % 2 === 0 ? 77 : -34)} fontSize="11" textAnchor="middle" fill="#334155">
                                {got}/{max} ★
                            </text>
                        </g>
                    );
                })}
            </svg>

            <section className="card-pop p-4">
                <h2 className="text-xl font-bold">
                    {w.icon} {w.title}
                </h2>
                <p className="text-sm text-muted-foreground">{w.blurb}</p>
                <p className="mb-3 mt-1 text-sm font-semibold">💡 {w.idea}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                    {worldLevels(world).map((l, i) => (
                        <button key={l.id} type="button" onClick={() => setPlay({ level: l, practice: false })} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                            <span className="w-6 text-muted-foreground">{i + 1}</span>
                            <span className="flex-1">{l.title}</span>
                            <span aria-label={`${stars(l.id)} of 3 stars`}>
                                {"⭐".repeat(stars(l.id))}
                                <span className="opacity-30">{"⭐".repeat(3 - stars(l.id))}</span>
                            </span>
                        </button>
                    ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Btn tone="go" onClick={() => setPlay({ level: generate(world, progress.practice[world]), practice: true })}>
                        ♾️ Endless practice
                    </Btn>
                    <span className="text-sm font-semibold text-muted-foreground">{progress.practice[world]} practice puzzles done in this world</span>
                </div>
            </section>
        </div>
    );
}
