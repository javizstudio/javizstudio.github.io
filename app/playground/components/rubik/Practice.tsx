"use client";

import { useEffect, useRef, useState } from "react";
import { currentStage, isSolved, scrambleMoves, scrambledCube } from "../../rubik-cube/cube";
import { INSPECTION_SECONDS, averageOf5, bestTime, formatTime, meanTime } from "../../rubik-cube/practice";
import { solveSteps, tidyMoves } from "../../rubik-cube/solver";
import { STAGE_INFO, stageProgress } from "../../rubik-cube/stages";
import CubeStage from "./CubeStage";
import { Chips } from "./Course";
import { useCubeAnimator } from "./useCubeAnimator";

type Phase = "idle" | "ready" | "inspect" | "running" | "done";
const btn = "rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-semibold hover:bg-muted disabled:opacity-40";
const primary = "rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-40";

export default function Practice({ times, onTime, onClear }: { times: number[]; onTime: (ms: number) => void; onClear: () => void }) {
    const [phase, setPhase] = useState<Phase>("idle");
    const [scramble, setScramble] = useState<string[]>([]);
    const [elapsed, setElapsed] = useState(0);
    const [left, setLeft] = useState(INSPECTION_SECONDS);
    const [coach, setCoach] = useState(true);
    const [helped, setHelped] = useState(false);
    const [lastNote, setLastNote] = useState("");
    const phaseRef = useRef<Phase>("idle");
    const startRef = useRef(0);
    const helpedRef = useRef(false);
    const timesRef = useRef(onTime);
    useEffect(() => {
        timesRef.current = onTime;
    });

    function setPhaseBoth(p: Phase) {
        phaseRef.current = p;
        setPhase(p);
    }
    function startTimer() {
        startRef.current = performance.now();
        setElapsed(0);
        setPhaseBoth("running");
    }

    const { cube, anim, play, reset } = useCubeAnimator(scrambledCube(1, 0), (move, c, manual) => {
        const p = phaseRef.current;
        if (manual && (p === "ready" || p === "inspect") && !"xyz".includes(move[0])) startTimer();
        if ((p === "ready" || p === "inspect" || p === "running") && isSolved(c) && !"xyz".includes(move[0])) {
            const ms = performance.now() - startRef.current;
            setElapsed(ms);
            setPhaseBoth("done");
            if (helpedRef.current) setLastNote("Solved with help, so this time is not saved.");
            else {
                setLastNote("Saved.");
                timesRef.current(ms);
            }
        }
    });

    useEffect(() => {
        if (phase !== "running" && phase !== "inspect") return;
        const id = setInterval(() => {
            const now = performance.now();
            if (phaseRef.current === "running") setElapsed(now - startRef.current);
            else if (phaseRef.current === "inspect") {
                const remaining = INSPECTION_SECONDS - (now - startRef.current) / 1000;
                if (remaining <= 0) {
                    startRef.current = now;
                    setElapsed(0);
                    phaseRef.current = "running";
                    setPhase("running");
                } else setLeft(Math.ceil(remaining));
            }
        }, 50);
        return () => clearInterval(id);
    }, [phase]);

    function newScramble() {
        const seed = Math.floor(Math.random() * 1_000_000_000);
        const moves = scrambleMoves(seed, 20);
        setScramble(moves);
        reset(scrambledCube(seed, 20));
        helpedRef.current = false;
        setHelped(false);
        setLastNote("");
        setElapsed(0);
        setPhaseBoth("ready");
    }
    function inspect() {
        startRef.current = performance.now();
        setLeft(INSPECTION_SECONDS);
        setPhaseBoth("inspect");
    }
    function giveUp() {
        setLastNote("Stopped. Nothing saved.");
        setPhaseBoth("idle");
    }
    function turn(move: string) {
        if (phaseRef.current === "idle" || phaseRef.current === "done") {
            // free play before a scramble or after a solve: just turn
            play(move);
            return;
        }
        play(move, true);
    }
    function coachHint() {
        const step = solveSteps(cube).find((s) => s.stage !== "orient" && s.moves.length);
        if (!step) return;
        helpedRef.current = true;
        setHelped(true);
        play(tidyMoves(step.moves));
    }

    const stage = currentStage(cube);
    const info = STAGE_INFO[stage];
    const avg = averageOf5(times);
    const live = phase === "inspect" ? String(left) : formatTime(elapsed);

    return (
        <div className="grid gap-5 lg:grid-cols-2">
            <CubeStage cube={cube} anim={anim} onTurn={turn} />
            <div className="flex flex-col gap-3">
                <div className="rounded-2xl border border-border bg-card p-4 text-center">
                    <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{phase === "inspect" ? "Inspection. Look at the cube." : phase === "running" ? "Solving" : phase === "done" ? "Solved!" : phase === "ready" ? "Ready. The timer starts with your first turn." : "Start with a scramble"}</p>
                    <p className={`font-mono text-6xl font-extrabold tabular-nums ${phase === "inspect" ? "text-[#facc15]" : phase === "done" ? "text-[#22c55e]" : ""}`}>{live}</p>
                    {lastNote && <p className="text-sm text-muted-foreground">{lastNote}</p>}
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                        <button className={primary} onClick={newScramble}>
                            🎲 New scramble
                        </button>
                        <button className={btn} onClick={inspect} disabled={phase !== "ready"}>
                            👀 Inspect (15 s)
                        </button>
                        <button className={btn} onClick={giveUp} disabled={phase !== "running" && phase !== "inspect" && phase !== "ready"}>
                            Stop
                        </button>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">Hold green in front and white at the bottom. Whole-cube turns (x y z) do not start the timer.</p>
                </div>

                {scramble.length > 0 && (
                    <div className="rounded-2xl border border-border bg-card p-4">
                        <p className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Scramble (20 random moves)</p>
                        <Chips moves={scramble} />
                    </div>
                )}

                <div className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center gap-2">
                        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Coach</p>
                        <label className="ml-auto flex items-center gap-1 text-sm">
                            <input type="checkbox" checked={coach} onChange={(e) => setCoach(e.target.checked)} /> On
                        </label>
                    </div>
                    {coach ? (
                        isSolved(cube) ? (
                            <p className="mt-1 font-semibold">The cube is solved. 🎉</p>
                        ) : (
                            <div className="mt-1 space-y-1">
                                <p className="font-bold">You are on: {info.title}</p>
                                <p className="text-sm text-muted-foreground">{stageProgress(cube)}</p>
                                <p className="text-sm">{info.goal}</p>
                                <p className="text-sm">{info.how}</p>
                                {info.alg && (
                                    <div className="rounded-xl bg-[#0f172a] p-2">
                                        <p className="mb-1 text-xs font-bold text-[#93c5fd]">Use: {info.alg.name}</p>
                                        <Chips moves={info.alg.moves.split(" ")} />
                                    </div>
                                )}
                                <button className={btn} onClick={coachHint}>
                                    💡 Do this step for me
                                </button>
                                {helped && <p className="text-xs text-[#f59e0b]">You used help in this solve. The time will not be saved.</p>}
                            </div>
                        )
                    ) : (
                        <p className="mt-1 text-sm text-muted-foreground">Coach is off. Turn it on if you get stuck.</p>
                    )}
                </div>

                <div className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-center">
                        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Your times</p>
                        <button className="ml-auto text-xs text-muted-foreground underline" onClick={onClear} disabled={!times.length}>
                            Clear
                        </button>
                    </div>
                    <div className="mt-1 grid grid-cols-3 gap-2 text-center">
                        <div>
                            <p className="text-xs text-muted-foreground">Best</p>
                            <p className="font-mono text-lg font-bold">{bestTime(times) === null ? "-" : formatTime(bestTime(times) as number)}</p>
                        </div>
                        <div>
                            <p className="text-xs text-muted-foreground">Average of 5</p>
                            <p className="font-mono text-lg font-bold">{avg === null ? "-" : formatTime(avg)}</p>
                        </div>
                        <div>
                            <p className="text-xs text-muted-foreground">Mean</p>
                            <p className="font-mono text-lg font-bold">{meanTime(times) === null ? "-" : formatTime(meanTime(times) as number)}</p>
                        </div>
                    </div>
                    {times.length > 0 && (
                        <p className="mt-2 break-words font-mono text-sm text-muted-foreground">
                            {[...times]
                                .reverse()
                                .slice(0, 12)
                                .map((t) => formatTime(t))
                                .join("  ")}
                        </p>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">Average of 5 drops the best and worst of your last five solves.</p>
                </div>
            </div>
        </div>
    );
}
