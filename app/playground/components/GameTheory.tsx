"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LEVELS, WORLDS, levelsOf, type Level } from "../game-theory/levels";
import { CurseView, FirstPriceView, SecondPriceView } from "./game-theory/Auctions";
import { Stars } from "./game-theory/common";
import { CommonsView, HuntView, PublicView, UltimatumView } from "./game-theory/Groups";
import { DominanceLevelView, NashLevelView } from "./game-theory/Matrix";
import { AdaptiveLevelView, IndifferenceLevelView } from "./game-theory/Mixed";
import { BuildLevelView, MatchLevelView } from "./game-theory/Prisoner";
import { TreeLevelView } from "./game-theory/TreeView";
import { TwoThirdsLevelView } from "./game-theory/TwoThirds";

type Progress = Record<string, number>;
const SAVE_KEY = "game-theory-v1";

function LevelView({ level, onBack, onDone }: { level: Level; onBack: () => void; onDone: (stars: number) => void }) {
    const p = { onBack, onDone };
    switch (level.kind) {
        case "match":
            return <MatchLevelView level={level} {...p} />;
        case "build":
            return <BuildLevelView level={level} {...p} />;
        case "nash":
            return <NashLevelView level={level} {...p} />;
        case "dominance":
            return <DominanceLevelView level={level} {...p} />;
        case "twothirds":
            return <TwoThirdsLevelView level={level} {...p} />;
        case "adaptive":
            return <AdaptiveLevelView level={level} {...p} />;
        case "indifference":
            return <IndifferenceLevelView level={level} {...p} />;
        case "tree":
            return <TreeLevelView level={level} {...p} />;
        case "ultimatum":
            return <UltimatumView level={level} {...p} />;
        case "second":
            return <SecondPriceView level={level} {...p} />;
        case "first":
            return <FirstPriceView level={level} {...p} />;
        case "curse":
            return <CurseView level={level} {...p} />;
        case "public":
            return <PublicView level={level} {...p} />;
        case "commons":
            return <CommonsView level={level} {...p} />;
        case "hunt":
            return <HuntView level={level} {...p} />;
    }
}

export default function GameTheory() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress);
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

    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <LevelView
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

    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    const nextUp = LEVELS.find((l) => !(progress[l.id] > 0));
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">♟️ Game Theory Gym</h1>
                    <p className="text-muted-foreground">Play, click and drag your way through equilibria, auctions and bargaining. Bots, tournaments and simulations instead of quizzes.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LEVELS.length * 3}
                </p>
            </header>
            <nav aria-label="World map" className="card-pop flex items-center gap-1 overflow-x-auto p-3">
                {WORLDS.map((w, wi) => {
                    const ls = levelsOf(wi);
                    const done = ls.filter((l) => progress[l.id] > 0).length;
                    return (
                        <div key={w.id} className="flex items-center gap-1">
                            {wi > 0 && <span className={`h-1 w-5 rounded sm:w-8 ${done > 0 || (progress[levelsOf(wi - 1)[0].id] ?? 0) > 0 ? "bg-[#6366f1]" : "bg-border"}`} />}
                            <a href={`#world-${w.id}`} className={`flex min-w-16 flex-col items-center rounded-2xl border-2 px-2 py-1 text-center ${done === ls.length ? "border-[#22c55e] bg-[#22c55e]/15" : done > 0 ? "border-[#6366f1] bg-[#6366f1]/10" : "border-border bg-card"}`} aria-label={`${w.title}: ${done} of ${ls.length} levels done`}>
                                <span className="text-2xl">{w.icon}</span>
                                <span className="text-xs font-bold">
                                    {done}/{ls.length}
                                </span>
                            </a>
                        </div>
                    );
                })}
            </nav>
            {nextUp && (
                <button type="button" onClick={() => setLevelId(nextUp.id)} className="btn-chunky btn-chunky-primary self-start">
                    ▶ {loaded && total > 0 ? "Continue" : "Start"}: {nextUp.title}
                </button>
            )}
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => {
                    const ls = levelsOf(wi);
                    const got = ls.reduce((s, l) => s + (progress[l.id] ?? 0), 0);
                    return (
                        <section key={w.id} id={`world-${w.id}`} className="card-pop scroll-mt-4 p-4">
                            <h2 className="flex items-center gap-2 text-xl font-bold">
                                <span>
                                    {w.icon} {w.title}
                                </span>
                                <span className="ml-auto text-sm font-semibold text-muted-foreground">
                                    ⭐ {got}/{ls.length * 3}
                                </span>
                            </h2>
                            <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                            <div className="flex flex-col gap-2">
                                {ls.map((l) => (
                                    <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-left font-semibold hover:bg-accent ${nextUp?.id === l.id ? "border-[#6366f1] bg-[#6366f1]/10" : "border-border bg-card"}`}>
                                        <span className="flex-1">{l.title}</span>
                                        <Stars n={progress[l.id] ?? 0} />
                                    </button>
                                ))}
                            </div>
                        </section>
                    );
                })}
            </div>
        </div>
    );
}
