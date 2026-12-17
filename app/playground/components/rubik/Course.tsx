"use client";

import { useEffect, useState } from "react";
import { applyMoves, invertMove, isSolved, parseSeq, type Cube } from "../../rubik-cube/cube";
import { LESSONS, WORLDS, lessonPassed, startCube, type Lesson } from "../../rubik-cube/lessons";
import { solveSteps, tidyMoves } from "../../rubik-cube/solver";
import CubeStage from "./CubeStage";
import { useCubeAnimator } from "./useCubeAnimator";

type Demo = { moves: string[]; idx: number; label: string };

export function Chips({ moves, active = -1 }: { moves: readonly string[]; active?: number }) {
    return (
        <div className="flex flex-wrap gap-1">
            {moves.map((m, i) => (
                <span key={i} className={`rounded-md px-1.5 py-0.5 font-mono text-sm font-bold ${i < active ? "bg-[#14532d] text-[#bbf7d0]" : i === active ? "bg-[#facc15] text-[#0f172a]" : "bg-[#1e293b] text-[#e2e8f0]"}`}>
                    {m}
                </span>
            ))}
        </div>
    );
}

const btn = "rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-semibold hover:bg-muted disabled:opacity-40";
const primary = "rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-40";

/** The next stretch of the solver's answer for this lesson, from the cube as it is now. */
export function hintMoves(l: Lesson, cube: Cube): string[] {
    const stage = l.goal.kind === "stage" ? l.goal.stage : "solved";
    if (l.goal.kind === "state") return [];
    const step = solveSteps(cube, stage).find((s) => s.stage !== "orient" && s.moves.length);
    return step ? tidyMoves(step.moves) : [];
}

function Lessons({ lesson, done, onPick }: { lesson: number; done: Record<string, boolean>; onPick: (i: number) => void }) {
    return (
        <div className="grid gap-3 rounded-2xl border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-3">
            {WORLDS.map((w) => (
                <div key={w.id}>
                    <p className="text-sm font-extrabold">
                        {w.icon} {w.name}
                    </p>
                    <p className="mb-1 text-xs text-muted-foreground">{w.blurb}</p>
                    <div className="flex flex-col gap-1">
                        {LESSONS.map((l, i) =>
                            l.world !== w.id ? null : (
                                <button key={l.id} onClick={() => onPick(i)} className={`rounded-lg border px-2 py-1 text-left text-sm ${i === lesson ? "border-primary bg-primary/10 font-bold" : "border-border hover:bg-muted"}`}>
                                    {done[l.id] ? "✅" : l.icon} {l.title}
                                </button>
                            ),
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
}

export default function Course({ done, onPass, startAt }: { done: Record<string, boolean>; onPass: (id: string) => void; startAt: number }) {
    const [li, setLi] = useState(startAt);
    const lesson = LESSONS[li];
    const [movesDone, setMovesDone] = useState(0);
    const [demo, setDemo] = useState<Demo | null>(null);
    const [showList, setShowList] = useState(false);
    const [hint, setHint] = useState<string[] | null>(null);

    const { cube, anim, busy, play, reset } = useCubeAnimator(startCube(LESSONS[startAt]), (_m, _c, manual) => {
        if (manual) setMovesDone((n) => n + 1);
    });

    const passed = demo === null && lessonPassed(lesson, cube, movesDone);
    const wasDone = !!done[lesson.id];
    useEffect(() => {
        if (!passed || wasDone) return;
        const t = setTimeout(() => onPass(lesson.id), 0);
        return () => clearTimeout(t);
    }, [passed, wasDone, lesson.id, onPass]);

    function open(i: number) {
        setLi(i);
        setMovesDone(0);
        setDemo(null);
        setHint(null);
        setShowList(false);
        reset(startCube(LESSONS[i]));
    }
    function restart() {
        setMovesDone(0);
        setDemo(null);
        setHint(null);
        reset(startCube(lesson));
    }
    function turn(move: string) {
        if (demo) setDemo(null);
        play(move, true);
    }
    function showAlg() {
        const moves = parseSeq(lesson.alg ? lesson.alg.moves : lesson.solution);
        setMovesDone(0);
        setHint(null);
        reset(startCube(lesson));
        setDemo({ moves, idx: 0, label: lesson.alg ? lesson.alg.name : "The solution" });
    }
    function forward() {
        if (!demo || demo.idx >= demo.moves.length || busy) return;
        play(demo.moves[demo.idx]);
        setDemo({ ...demo, idx: demo.idx + 1 });
    }
    function back() {
        if (!demo || demo.idx <= 0 || busy) return;
        play(invertMove(demo.moves[demo.idx - 1]));
        setDemo({ ...demo, idx: demo.idx - 1 });
    }
    function playAll() {
        if (!demo || busy) return;
        play(demo.moves.slice(demo.idx));
        setDemo({ ...demo, idx: demo.moves.length });
    }
    function askHint() {
        const h = hintMoves(lesson, cube);
        if (!h.length) {
            setHint([]);
            return;
        }
        setHint(h);
        setDemo({ moves: h, idx: 0, label: "Hint" });
    }

    const next = LESSONS[li + 1];
    const goalCube = lesson.goal.kind === "state" ? applyMoves(startCube(lesson), lesson.goal.moves) : null;

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
                <button className={btn} onClick={() => setShowList((v) => !v)}>
                    ☰ Lessons ({Object.keys(done).length}/{LESSONS.length} done)
                </button>
                <button className={btn} disabled={li === 0} onClick={() => open(li - 1)}>
                    ← Back
                </button>
                <button className={btn} disabled={!next} onClick={() => open(li + 1)}>
                    Next →
                </button>
            </div>
            {showList && <Lessons lesson={li} done={done} onPick={open} />}
            <div className="grid gap-5 lg:grid-cols-2">
                <CubeStage cube={cube} anim={anim} onTurn={turn} />
                <div className="flex flex-col gap-3">
                    <div className="rounded-2xl border border-border bg-card p-4">
                        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                            {WORLDS[lesson.world - 1].icon} World {lesson.world}: {WORLDS[lesson.world - 1].name} · Lesson {li + 1} of {LESSONS.length}
                        </p>
                        <h2 className="mt-1 text-2xl font-extrabold">
                            {lesson.icon} {lesson.title}
                        </h2>
                        <div className="mt-2 space-y-2 text-[15px] leading-relaxed">
                            {lesson.story.map((p, i) => (
                                <p key={i}>{p}</p>
                            ))}
                        </div>
                        {lesson.alg && (
                            <div className="mt-3 rounded-xl bg-[#0f172a] p-3">
                                <p className="mb-1 text-xs font-bold text-[#93c5fd]">{lesson.alg.name}</p>
                                <Chips moves={parseSeq(lesson.alg.moves)} active={demo?.label === lesson.alg.name ? demo.idx : -1} />
                            </div>
                        )}
                    </div>

                    <div className="rounded-2xl border-2 border-primary/40 bg-card p-4">
                        <p className="text-xs font-bold uppercase tracking-wide text-primary">Your turn</p>
                        <p className="mt-1 font-semibold">{lesson.task}</p>
                        {goalCube && !isSolved(goalCube) && <p className="mt-1 text-sm text-muted-foreground">The check compares your cube with the one after those moves.</p>}
                        {lesson.minMoves && (
                            <p className="mt-1 text-sm text-muted-foreground">
                                Moves so far: {movesDone} of {lesson.minMoves}
                            </p>
                        )}
                        <div className="mt-3 flex flex-wrap gap-2">
                            <button className={primary} onClick={showAlg}>
                                ▶ Show me{lesson.alg ? " the move" : ""}
                            </button>
                            {lesson.goal.kind === "stage" && (
                                <button className={btn} onClick={askHint}>
                                    💡 Show me the moves
                                </button>
                            )}
                            <button className={btn} onClick={restart}>
                                ↺ Start again
                            </button>
                        </div>
                        {demo && (
                            <div className="mt-3 rounded-xl bg-[#0f172a] p-3">
                                <p className="mb-1 text-xs font-bold text-[#93c5fd]">
                                    {demo.label}: step {demo.idx} of {demo.moves.length}
                                </p>
                                <Chips moves={demo.moves} active={demo.idx} />
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <button className={btn} onClick={back} disabled={busy || demo.idx === 0}>
                                        ◀ Step back
                                    </button>
                                    <button className={btn} onClick={forward} disabled={busy || demo.idx >= demo.moves.length}>
                                        Step ▶
                                    </button>
                                    <button className={btn} onClick={playAll} disabled={busy || demo.idx >= demo.moves.length}>
                                        ⏵ Play all
                                    </button>
                                </div>
                                <p className="mt-2 text-xs text-[#94a3b8]">Watching does not count. Press Start again, then try it yourself.</p>
                            </div>
                        )}
                        {hint && hint.length === 0 && !demo && <p className="mt-2 text-sm text-muted-foreground">Nothing left to do for this goal.</p>}
                        {passed && (
                            <div className="mt-3 rounded-xl bg-[#14532d] p-3 text-[#bbf7d0]">
                                <p className="font-extrabold">✅ Well done! Lesson passed.</p>
                                {next ? (
                                    <button className="mt-2 rounded-lg bg-[#bbf7d0] px-3 py-1.5 text-sm font-bold text-[#14532d]" onClick={() => open(li + 1)}>
                                        Next lesson →
                                    </button>
                                ) : (
                                    <p className="mt-1">You finished the course. Try the Practice tab and beat your time.</p>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
