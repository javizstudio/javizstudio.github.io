"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LEVELS, WORLDS, solved, solutionState, startState, stars, type Level, type State } from "../rock-lab/levels";
import { processById } from "../rock-lab/rockcycle";
import { ChoiceScene } from "./rocks/ChoiceScenes";
import { DepthScene } from "./rocks/EarthScenes";
import { IdentifyScene, OrderScene, ScratchScene } from "./rocks/MineralScenes";
import { QuakeScene } from "./rocks/QuakeScenes";
import { RockCycleScene } from "./rocks/RockCycleScene";
import { BoundaryScene, VolcanoScene } from "./rocks/TectonicScenes";
import { NumericScene, PangaeaScene } from "./rocks/TimeScenes";

type Progress = Record<string, number>;
const SAVE_KEY = "rock-lab-v1";

function Scene({ level, state, set }: { level: Level; state: State; set: (s: State) => void }) {
    switch (level.kind) {
        case "depth":
            return <DepthScene level={level} state={state} set={set} />;
        case "choice":
            return <ChoiceScene level={level} state={state} set={set} />;
        case "rock":
            return <RockCycleScene level={level} state={state} set={set} />;
        case "order":
            return <OrderScene level={level} state={state} set={set} />;
        case "scratch":
            return <ScratchScene level={level} state={state} set={set} />;
        case "identify":
            return <IdentifyScene level={level} state={state} set={set} />;
        case "boundary":
            return <BoundaryScene level={level} state={state} set={set} />;
        case "volcano":
            return <VolcanoScene level={level} state={state} set={set} />;
        case "quake":
            return <QuakeScene level={level} state={state} set={set} />;
        case "numeric":
            return <NumericScene level={level} state={state} set={set} />;
        case "timeline":
            return <PangaeaScene level={level} state={state} set={set} />;
    }
}

function Play({ level, onBack, onDone }: { level: Level; onBack: () => void; onDone: (stars: number) => void }) {
    const [state, setState] = useState<State>(() => startState(level));
    const [wrong, setWrong] = useState(0);
    const [done, setDone] = useState<number | null>(null);
    const [note, setNote] = useState("");
    const [hint, setHint] = useState(false);
    const isRock = level.kind === "rock";
    const steps = state.steps?.length ?? 0;

    const finish = (s: State) => {
        const earned = stars(level, wrong, s.steps?.length ?? 0);
        setDone(earned);
    };
    const set = (s: State) => {
        if (done !== null) return;
        setState(s);
        setNote("");
        if (isRock && solved(level, s)) finish(s);
    };
    const check = () => {
        if (solved(level, state)) finish(state);
        else {
            setWrong((w) => w + 1);
            setNote(level.kind === "scratch" && state.tool ? "That tool is not the softest one that works. Try another." : "Not yet. Look at the hint or try again.");
        }
    };
    const showSolution = () => {
        setState(solutionState(level));
        setNote("This is one way to do it. Try the next level!");
        setWrong(99);
    };
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
            <header>
                <button type="button" onClick={onBack} className="text-sm font-semibold text-primary hover:underline">
                    ← All levels
                </button>
                <p className="text-sm text-muted-foreground">
                    {WORLDS[level.world].icon} {WORLDS[level.world].title}
                </p>
                <h1 className="text-2xl font-extrabold">{level.title}</h1>
                <p className="mt-1">{level.story}</p>
                <p className="mt-2 rounded-xl border-2 border-[#fdba74] bg-[#fff7ed] p-3 font-bold text-[#7c2d12]">🎯 {level.goal}</p>
            </header>
            <Scene level={level} state={state} set={set} />
            {!isRock && done === null && (
                <button type="button" onClick={check} className="rounded-xl border-2 border-[#9a3412] bg-[#ea580c] px-4 py-3 text-lg font-extrabold text-white hover:bg-[#c2410c]">
                    Check
                </button>
            )}
            {isRock && done === null && (
                <button type="button" onClick={() => setState(startState(level))} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent">
                    ↺ Start again with {level.from}
                </button>
            )}
            {note && (
                <p aria-live="polite" className="rounded-xl bg-[#fee2e2] p-3 text-sm font-semibold text-[#7f1d1d]">
                    {note}
                </p>
            )}
            {isRock && steps > 0 && done === null && (
                <p className="text-sm text-muted-foreground">Your path: {(state.steps ?? []).map((p) => processById(p).name).join(" → ")}</p>
            )}
            {done === null && (
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setHint((h) => !h)} className="rounded-xl border-2 border-border bg-card px-3 py-2 text-sm font-bold hover:bg-accent">
                        💡 {hint ? "Hide hint" : "Hint"}
                    </button>
                    {wrong >= 3 && (
                        <button type="button" onClick={showSolution} className="rounded-xl border-2 border-border bg-card px-3 py-2 text-sm font-bold hover:bg-accent">
                            👀 Show me
                        </button>
                    )}
                </div>
            )}
            {hint && done === null && <p className="rounded-xl bg-[#fef9c3] p-3 text-sm text-[#713f12]">{level.hint}</p>}
            {done !== null && (
                <section className="card-pop p-4" aria-live="polite">
                    <p className="text-2xl font-extrabold">{wrong === 99 ? "Here is the answer" : "✅ Solved!"} {wrong !== 99 && "⭐".repeat(done)}</p>
                    <p className="mt-2 text-sm">
                        <b>What you learned:</b> {level.learned}
                    </p>
                    <div className="mt-3 flex gap-2">
                        <button type="button" onClick={() => onDone(wrong === 99 ? 0 : done)} className="rounded-xl border-2 border-[#9a3412] bg-[#ea580c] px-4 py-2 font-extrabold text-white hover:bg-[#c2410c]">
                            Next →
                        </button>
                    </div>
                </section>
            )}
        </div>
    );
}

export default function RockLab() {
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
            <Play
                key={level.id}
                level={level}
                onBack={() => setLevelId(null)}
                onDone={(earned) => {
                    if (earned > 0) setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, earned) }));
                    setLevelId(next ? next.id : null);
                }}
            />
        );
    }
    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🪨 Rock Lab</h1>
                    <p className="text-muted-foreground">Dig through the Earth, turn rocks into new rocks, find quakes and slide the continents. Simplified models of real geology.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LEVELS.length * 3}
                </p>
            </header>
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
