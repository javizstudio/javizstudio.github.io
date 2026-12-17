"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { applyOp, applyOps, isProperPolygon, type MoveOp } from "../shape-builder/geometry";
import { LEVELS, WORLDS, solved, startState, starsFor, type Level, type State } from "../shape-builder/levels";
import { makePractice } from "../shape-builder/practice";
import { play, type Sfx } from "../shape-builder/sound";
import AngleLab from "./shape/AngleLab";
import ChoiceCard from "./shape/ChoiceCard";
import { MoveLab, PlotLab } from "./shape/CoordLab";
import Geoboard from "./shape/Geoboard";
import { NetLab, NetPick } from "./shape/NetLab";
import { LinesLab, MirrorLab } from "./shape/SymmetryLab";
import TilesLab from "./shape/TilesLab";

type Progress = { stars: Record<string, number>; best: number; sound: boolean };
const SAVE_KEY = "shape-builder-v1";
const EMPTY: Progress = { stars: {}, best: 0, sound: true };
const ROUND = 8;

type View = { t: "map" } | { t: "level"; id: string } | { t: "practice"; seed: number };

function Lab({ level, st, setSt, sfx, onChoice, wrongPicks }: { level: Level; st: State; setSt: (s: State) => void; sfx: (k: Sfx) => void; onChoice: (i: number) => void; wrongPicks: number[] }) {
    if (level.kind === "choice" && st.k === "choice") return <ChoiceCard choice={level} wrongPicks={wrongPicks} rightPick={st.pick === level.answer} onPick={onChoice} />;
    if (level.kind === "netpick" && st.k === "choice") return <NetPick nets={level.nets} pick={st.pick} onPick={(i) => setSt({ k: "choice", pick: i })} sfx={sfx} />;
    if (level.kind === "build" && st.k === "build") return <Geoboard pts={st.pts} onChange={(pts) => setSt({ k: "build", pts })} sfx={sfx} />;
    if (level.kind === "angle" && st.k === "angle") return <AngleLab deg={st.deg} full={level.full} onChange={(deg) => setSt({ k: "angle", deg })} sfx={sfx} />;
    if (level.kind === "lines" && st.k === "lines") return <LinesLab shape={level.shape} cands={level.cands} on={st.on} onChange={(on) => setSt({ k: "lines", on })} sfx={sfx} />;
    if (level.kind === "mirror" && st.k === "cells") return <MirrorLab n={level.n} axis={level.axis} fixed={level.fixed} cells={st.cells} onChange={(cells) => setSt({ k: "cells", cells })} sfx={sfx} />;
    if (level.kind === "tiles" && st.k === "cells") return <TilesLab cols={level.cols} rows={level.rows} cells={st.cells} onChange={(cells) => setSt({ k: "cells", cells })} sfx={sfx} />;
    if (level.kind === "net" && st.k === "cells") return <NetLab cells={st.cells} onChange={(cells) => setSt({ k: "cells", cells })} sfx={sfx} />;
    if (level.kind === "plot" && st.k === "plot") return <PlotLab max={level.max} pts={st.pts} onChange={(pts) => setSt({ k: "plot", pts })} sfx={sfx} />;
    if (level.kind === "move" && st.k === "move") {
        return (
            <MoveLab
                range={level.range}
                pts={st.pts}
                target={level.target}
                ops={level.ops}
                steps={st.steps}
                sfx={sfx}
                onMove={(op: MoveOp) => setSt({ k: "move", pts: applyOp(st.pts, op), steps: [...st.steps, op] })}
                onUndo={() => setSt({ k: "move", pts: applyOps(level.start, st.steps.slice(0, -1)), steps: st.steps.slice(0, -1) })}
                onReset={() => setSt({ k: "move", pts: level.start, steps: [] })}
            />
        );
    }
    return null;
}

function tryAgain(level: Level, st: State): string {
    if (level.kind === "build" && st.k === "build" && !isProperPolygon(st.pts)) return "The sides must not cross or touch. Move a dot.";
    if (level.kind === "angle" && st.k === "angle") return `That is ${st.deg}°. Try again.`;
    if (level.kind === "lines" && st.k === "lines") return "Not all the lines are right yet. A line of symmetry splits the shape into two mirror halves.";
    if (level.kind === "tiles") return "Check the area and the way round against the goal.";
    if (level.kind === "net") return "That net does not fold into a cube. Press Fold to see why.";
    if (level.kind === "netpick") return "That one does not fold into a cube. Fold it to see why.";
    if (level.kind === "mirror") return "Each painted square needs a partner the same distance from the mirror.";
    if (level.kind === "plot") return "Not quite. Remember: across first, then up.";
    return "Not yet. Look at the goal and try again.";
}

function Play({ level, onDone, onBack, sfx }: { level: Level; onDone: (stars: number) => void; onBack: () => void; sfx: (k: Sfx) => void }) {
    const [st, setSt] = useState<State>(() => startState(level));
    const [wrong, setWrong] = useState(0);
    const [wrongPicks, setWrongPicks] = useState<number[]>([]);
    const [note, setNote] = useState("");
    const [hint, setHint] = useState(false);
    const [win, setWin] = useState(false);
    const stars = starsFor(wrong);

    function finish() {
        setWin(true);
        setNote("");
        sfx("chime");
    }
    function check(s: State = st) {
        if (solved(level, s)) return finish();
        setWrong((n) => n + 1);
        setNote(tryAgain(level, s));
        sfx("oops");
    }
    function pick(i: number) {
        const s: State = { k: "choice", pick: i };
        if (level.kind === "choice" && i !== level.answer) {
            setWrong((n) => n + 1);
            setWrongPicks((w) => [...w, i]);
            setNote("Not quite. Try another one.");
            sfx("oops");
            return;
        }
        setSt(s);
        check(s);
    }
    const isChoice = level.kind === "choice";
    const update = (s: State) => {
        setSt(s);
        setNote("");
    };
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="font-bold">
                    {WORLDS[level.world].icon} {level.title}
                </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <div className="flex justify-center">
                    <Lab level={level} st={st} setSt={update} sfx={sfx} onChoice={pick} wrongPicks={wrongPicks} />
                </div>
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="font-semibold leading-relaxed">{level.story}</p>
                        <p className="mt-2 font-extrabold text-[#c2410c]">🎯 {level.goal}</p>
                    </section>
                    {!win && (
                        <section className="card-pop flex flex-col gap-3 p-4">
                            {!isChoice && (
                                <button type="button" onClick={() => check()} className="btn-chunky btn-chunky-primary" disabled={level.kind === "netpick" && st.k === "choice" && st.pick === null}>
                                    ✅ Check
                                </button>
                            )}
                            {note && (
                                <p className="text-sm font-semibold text-[#b45309]" aria-live="polite">
                                    {note}
                                </p>
                            )}
                            <button type="button" onClick={() => setHint(true)} className="self-start rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-bold hover:bg-accent">
                                💡 Hint
                            </button>
                            {hint && <p className="text-sm leading-relaxed">{level.hint}</p>}
                        </section>
                    )}
                    {win && (
                        <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4">
                            <p className="text-xl font-extrabold">🎉 You did it! {"⭐".repeat(stars)}</p>
                            <p className="text-sm leading-relaxed">💡 {level.learned}</p>
                            <button type="button" onClick={() => onDone(stars)} className="btn-chunky btn-chunky-primary">
                                Next →
                            </button>
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}

function Practice({ seed, onBack, onFinish, sfx }: { seed: number; onBack: () => void; onFinish: (score: number) => void; sfx: (k: Sfx) => void }) {
    const [questions] = useState(() => makePractice(seed, ROUND));
    const [i, setI] = useState(0);
    const [score, setScore] = useState(0);
    const [wrongPicks, setWrongPicks] = useState<number[]>([]);
    const [right, setRight] = useState(false);
    const [done, setDone] = useState(false);
    const q = questions[i];
    function pick(k: number) {
        if (k === q.answer) {
            setRight(true);
            sfx("chime");
            if (wrongPicks.length === 0) setScore((s) => s + 1);
        } else {
            setWrongPicks((w) => [...w, k]);
            sfx("oops");
        }
    }
    function next() {
        if (i + 1 >= questions.length) {
            setDone(true);
            onFinish(score);
            return;
        }
        setI(i + 1);
        setWrongPicks([]);
        setRight(false);
    }
    return (
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 px-3 py-4">
            <button type="button" onClick={onBack} className="self-start rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                ← All levels
            </button>
            {done ? (
                <section className="card-pop flex flex-col items-center gap-3 p-6 text-center">
                    <p className="text-2xl font-extrabold">
                        {score} / {questions.length} first time!
                    </p>
                    <p>{score === questions.length ? "Perfect round! 🌟" : score >= 6 ? "Great work! 🎉" : "Good try. Practice makes it easier!"}</p>
                    <button type="button" onClick={onBack} className="btn-chunky btn-chunky-primary">
                        Back to the map
                    </button>
                </section>
            ) : (
                <section className="card-pop flex flex-col gap-3 p-4">
                    <p className="text-sm font-bold text-muted-foreground">
                        Question {i + 1} of {questions.length} · {score} right first time
                    </p>
                    <ChoiceCard key={i} choice={q} wrongPicks={wrongPicks} rightPick={right} onPick={pick} />
                    {wrongPicks.length > 0 && !right && <p className="text-center text-sm font-semibold text-[#b45309]">Not quite. Try another one.</p>}
                    {right && (
                        <>
                            <p className="text-center text-sm font-semibold">✅ {q.explain}</p>
                            <button type="button" onClick={next} className="btn-chunky btn-chunky-primary">
                                {i + 1 >= questions.length ? "Finish" : "Next →"}
                            </button>
                        </>
                    )}
                </section>
            )}
        </div>
    );
}

export default function ShapeBuilder() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [view, setView] = useState<View>({ t: "map" });

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s) setProgress({ ...EMPTY, ...s, stars: { ...(s.stars ?? {}) } });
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

    const sfx = (k: Sfx) => play(k, progress.sound);
    const total = Object.values(progress.stars).reduce((a, b) => a + b, 0);

    const toggleSound = (
        <button type="button" onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} className="rounded-full border-2 border-border bg-card px-3 py-1 text-lg hover:bg-accent" aria-pressed={progress.sound} aria-label={progress.sound ? "Sound is on. Tap to turn it off." : "Sound is off. Tap to turn it on."}>
            {progress.sound ? "🔊" : "🔇"}
        </button>
    );

    if (view.t === "level") {
        const level = LEVELS.find((l) => l.id === view.id)!;
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                sfx={sfx}
                onBack={() => setView({ t: "map" })}
                onDone={(stars) => {
                    setProgress((p) => ({ ...p, stars: { ...p.stars, [level.id]: Math.max(p.stars[level.id] ?? 0, stars) } }));
                    setView(next ? { t: "level", id: next.id } : { t: "map" });
                }}
            />
        );
    }
    if (view.t === "practice") {
        return <Practice key={view.seed} seed={view.seed} sfx={sfx} onBack={() => setView({ t: "map" })} onFinish={(score) => setProgress((p) => ({ ...p, best: Math.max(p.best, score) }))} />;
    }
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">📐 Shape Builder</h1>
                    <p className="text-muted-foreground">Build shapes, turn angles, fold mirrors and cubes. Geometry you can touch!</p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    {toggleSound}
                    <p className="rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                        ⭐ {total} / {LEVELS.length * 3}
                    </p>
                </div>
            </header>
            <section className="card-pop flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-[12rem] flex-1">
                    <h2 className="text-xl font-bold">🎲 Quick practice</h2>
                    <p className="text-sm text-muted-foreground">8 new questions every time. Best so far: {progress.best} / {ROUND}.</p>
                </div>
                <button type="button" onClick={() => setView({ t: "practice", seed: (Date.now() % 1000000) + 1 })} className="btn-chunky btn-chunky-primary">
                    Start a round
                </button>
            </section>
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
                                    <button key={l.id} type="button" onClick={() => setView({ t: "level", id: l.id })} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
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
