"use client";

import { useEffect, useRef, useState } from "react";
import { scoreTaps, type TapRating } from "../../beat-maker/clock";
import { ROWS, cloneGrid, rowIndex, toggleCell, type Grid } from "../../beat-maker/grid";
import { LEVELS, WORLDS, starsFor, type Level } from "../../beat-maker/levels";
import type { Progress } from "./store";
import { gridPlayer, type Player } from "./usePlayer";
import { NoteBlocks, NoteLegend } from "./NoteBlocks";
import { SequencerGrid } from "./SequencerGrid";
import { Transport } from "./Transport";

type TapPhase = "idle" | "running" | "done";
type TapScore = ReturnType<typeof scoreTaps>;

const RATING_ICON: Record<TapRating, string> = { perfect: "🌟", good: "👍", close: "🙂", miss: "❌" };

export function LevelPlay({ level, player, progress, setProgress, onBack, onGo }: { level: Level; player: Player; progress: Progress; setProgress: (f: (p: Progress) => Progress) => void; onBack: () => void; onGo: (id: string) => void }) {
    const [grid, setGrid] = useState<Grid>(() => cloneGrid(level.start.grid));
    const [bpm, setBpm] = useState(level.start.bpm);
    const [checks, setChecks] = useState(0);
    const [hint, setHint] = useState(false);
    const [solved, setSolved] = useState<number | null>(null);
    const [message, setMessage] = useState("");
    const [quizPick, setQuizPick] = useState<number | null>(null);
    const [playing, setPlaying] = useState<"mine" | "target" | null>(null);
    const live = useRef(grid);
    const { setGains, setTempo, start, stop, eng, step, playing: engineOn } = player;

    // tap along
    const [phase, setPhase] = useState<TapPhase>("idle");
    const [score, setScore] = useState<TapScore | null>(null);
    const taps = useRef<number[]>([]);
    const beatTimes = useRef<number[]>([]);
    const finished = useRef(false);
    const [flash, setFlash] = useState(false);

    const index = LEVELS.indexOf(level);
    const next = LEVELS[index + 1];
    const world = WORLDS[level.world];
    const done = solved !== null;

    useEffect(() => {
        live.current = grid;
    }, [grid]);
    useEffect(() => {
        setGains(ROWS.map(() => 0.8));
        return () => stop();
    }, [level, setGains, stop]);
    useEffect(() => {
        if (engineOn) setTempo(bpm, 0);
    }, [bpm, engineOn, setTempo]);

    function save(stars: number) {
        setSolved(stars);
        setProgress((p) => ({ ...p, stars: { ...p.stars, [level.id]: Math.max(p.stars[level.id] ?? 0, stars) } }));
        eng().click("good");
    }

    // ---------- grid and listen levels ----------
    function toggle(row: number, s: number) {
        setGrid((g) => toggleCell(g, row, s));
        const e = eng();
        if (!grid[row][s]) {
            e.voice(row, e.now, 0.9);
        } else e.click("tap");
    }

    function playMine() {
        if (playing === "mine") {
            stop();
            setPlaying(null);
            return;
        }
        start(gridPlayer(() => live.current), bpm, 0);
        setPlaying("mine");
    }

    function playTarget() {
        if (playing === "target") {
            stop();
            setPlaying(null);
            return;
        }
        const target = level.target!;
        start(gridPlayer(() => target), level.start.bpm, 0);
        setPlaying("target");
    }

    function check() {
        const n = checks + 1;
        setChecks(n);
        if (level.check({ grid, bpm })) {
            setMessage("");
            save(starsFor(n, hint));
        } else {
            eng().click("bad");
            setMessage("Not yet. Read the goal again and look at the grid. You can do it!");
        }
    }

    // ---------- tap along ----------
    function finish() {
        if (finished.current) return;
        finished.current = true;
        stop();
        const s = scoreTaps(taps.current, beatTimes.current);
        setScore(s);
        setPhase("done");
        if (s.passed) save(s.stars);
        else eng().click("bad");
    }

    function startTap() {
        const t = level.tap!;
        taps.current = [];
        beatTimes.current = [];
        finished.current = false;
        setScore(null);
        setPhase("running");
        start(
            (n, time, e) => {
                if (n % 4 !== 0) return;
                const b = n / 4;
                if (b >= 4 + t.beats) {
                    if (!finished.current) setTimeout(finish, Math.max(0, (time - e.now) * 1000) + 250);
                    return;
                }
                e.tick1(time, b % 4 === 0);
                if (b >= 4) beatTimes.current.push(time);
            },
            t.bpm,
            0,
        );
    }

    function tap() {
        if (phase !== "running") return;
        const e = eng();
        taps.current.push(e.now - e.latency);
        e.voice(rowIndex("clap"), e.now, 0.9);
        setFlash(true);
        setTimeout(() => setFlash(false), 90);
    }

    const stepText = phase === "running" ? String(Math.floor(Math.max(step, 0) / 4) + 1) : "";

    return (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="text-sm font-semibold text-muted-foreground">
                    {world.icon} {world.title} · Level {index + 1} of {LEVELS.length}
                </p>
                <p className="ml-auto text-lg" aria-label={`${progress.stars[level.id] ?? 0} of 3 stars`}>
                    {"⭐".repeat(progress.stars[level.id] ?? 0) || "☆☆☆"}
                </p>
            </header>

            <section className="card-pop p-4">
                <h1 className="text-2xl font-extrabold">{level.title}</h1>
                <p className="mt-1 text-muted-foreground">{level.story}</p>
                <p className="mt-2 rounded-xl bg-[#fef3c7] px-3 py-2 font-bold text-[#78350f]">🎯 {level.goal}</p>
                {hint ? (
                    <p className="mt-2 rounded-xl bg-[#e0f2fe] px-3 py-2 text-[#0c4a6e]">💡 {level.hint}</p>
                ) : (
                    <button type="button" onClick={() => setHint(true)} className="mt-2 rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                        💡 Show a hint
                    </button>
                )}
            </section>

            {level.kind === "tap" ? (
                <section className="card-pop flex flex-col items-center gap-3 p-4">
                    <p className="text-sm text-muted-foreground">
                        {level.tap!.bpm} BPM · {level.tap!.beats} beats to tap, after a count-in of 4 clicks
                    </p>
                    <div className="flex h-16 items-center gap-2" aria-live="polite">
                        {phase === "running" ? <span className="text-5xl font-extrabold tabular-nums">{stepText}</span> : phase === "idle" ? <span className="text-muted-foreground">Press Start when you are ready.</span> : null}
                    </div>
                    <button
                        type="button"
                        onPointerDown={(e) => {
                            e.preventDefault();
                            tap();
                        }}
                        onKeyDown={(e) => {
                            if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                                e.preventDefault();
                                tap();
                            }
                        }}
                        disabled={phase !== "running"}
                        aria-label="Tap on the beat"
                        className={`h-40 w-40 touch-manipulation select-none rounded-full border-4 border-[#0f172a] text-2xl font-extrabold text-white transition-transform ${flash ? "scale-95 bg-[#ec4899]" : phase === "running" ? "bg-[#f97316]" : "bg-[#94a3b8]"}`}
                    >
                        👏 TAP
                    </button>
                    <button type="button" onClick={phase === "running" ? finishEarly : startTap} className="rounded-full border-2 border-[#0f172a] bg-[#16a34a] px-6 py-2 text-lg font-extrabold text-white">
                        {phase === "running" ? "■ Stop" : phase === "done" ? "↻ Try again" : "▶ Start"}
                    </button>
                    {score && (
                        <div className="w-full text-center">
                            <p className="flex flex-wrap justify-center gap-2 text-3xl" aria-label="Result for each beat">
                                {score.results.map((r, i) => (
                                    <span key={i} title={r.error === null ? "No tap" : `${Math.round(Math.abs(r.error) * 1000)} ms ${r.error < 0 ? "early" : "late"}`}>
                                        {RATING_ICON[r.rating]}
                                    </span>
                                ))}
                            </p>
                            <p className="mt-1 font-semibold">
                                {score.hits} of {score.total} beats on time
                                {score.avgError !== null && ` · off by ${Math.round(score.avgError * 1000)} ms on average`}
                            </p>
                            {!score.passed && <p className="text-sm text-muted-foreground">You need {Math.ceil(score.total * 0.75)} on time. Listen to the clicks and try again.</p>}
                        </div>
                    )}
                </section>
            ) : (
                <>
                    <Transport
                        playing={playing === "mine"}
                        onPlay={playMine}
                        bpm={bpm}
                        onBpm={setBpm}
                        master={progress.master}
                        onMaster={(v) => setProgress((p) => ({ ...p, master: v }))}
                        muted={progress.muted}
                        onMute={() => setProgress((p) => ({ ...p, muted: !p.muted }))}
                        tempoLocked={level.kind === "listen"}
                    />
                    {level.kind === "listen" && (
                        <button type="button" onClick={playTarget} className={`self-start rounded-full border-2 border-[#0f172a] px-5 py-2 text-lg font-extrabold text-white ${playing === "target" ? "bg-[#ef4444]" : "bg-[#8b5cf6]"}`}>
                            {playing === "target" ? "■ Stop" : "👂 Hear it"}
                        </button>
                    )}
                    {level.blocks && (
                        <div className="card-pop overflow-x-auto p-3">
                            <div className="min-w-[520px]">
                                <NoteBlocks blocks={level.blocks} />
                            </div>
                        </div>
                    )}
                    <div className="card-pop overflow-x-auto p-3">
                        <div className="min-w-[520px]">
                            <SequencerGrid rows={level.rows} grid={playing === "target" ? level.target! : grid} step={step} onToggle={toggle} locked={playing === "target" || done} label={`${level.title} grid`} />
                        </div>
                    </div>
                    {level.world === 2 && (
                        <details className="rounded-2xl border-2 border-border bg-card p-3">
                            <summary className="cursor-pointer font-bold">🧱 How long is each note?</summary>
                            <div className="mt-2 overflow-x-auto">
                                <div className="min-w-[520px]">
                                    <NoteLegend />
                                </div>
                            </div>
                        </details>
                    )}
                    {!done && (
                        <div className="flex flex-wrap items-center gap-3">
                            <button type="button" onClick={check} className="rounded-full border-2 border-[#0f172a] bg-[#f97316] px-6 py-2 text-lg font-extrabold text-white">
                                ✔ Check my beat
                            </button>
                            <button type="button" onClick={() => setGrid(cloneGrid(level.start.grid))} className="rounded-full border-2 border-border bg-card px-4 py-1 font-semibold hover:bg-accent">
                                🧹 Start again
                            </button>
                            {message && (
                                <p role="status" className="font-semibold text-[#b45309]">
                                    {message}
                                </p>
                            )}
                        </div>
                    )}
                </>
            )}

            {done && (
                <section className="card-pop border-[#16a34a] p-4" role="status">
                    <p className="text-2xl font-extrabold">🎉 {"⭐".repeat(solved)} Well done!</p>
                    <p className="mt-1">
                        <span className="font-bold">You learned:</span> {level.learned}
                    </p>
                    <div className="mt-3">
                        <p className="font-bold">Quick question: {level.quiz.q}</p>
                        <div className="mt-1 flex flex-col gap-1 sm:flex-row">
                            {level.quiz.options.map((o, i) => {
                                const picked = quizPick === i;
                                const right = i === level.quiz.answer;
                                return (
                                    <button key={o} type="button" onClick={() => { setQuizPick(i); eng().click(right ? "good" : "bad"); }} className={`rounded-xl border-2 px-3 py-1 text-left font-semibold ${picked ? (right ? "border-[#16a34a] bg-[#dcfce7]" : "border-[#dc2626] bg-[#fee2e2]") : "border-border bg-card hover:bg-accent"}`}>
                                        {o}
                                    </button>
                                );
                            })}
                        </div>
                        {quizPick !== null && <p className="mt-1 text-sm font-semibold">{quizPick === level.quiz.answer ? "Yes, that is right!" : `Not quite. The answer is: ${level.quiz.options[level.quiz.answer]}.`}</p>}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                        {next && (
                            <button type="button" onClick={() => onGo(next.id)} className="rounded-full border-2 border-[#0f172a] bg-[#16a34a] px-5 py-2 font-extrabold text-white">
                                Next level →
                            </button>
                        )}
                        <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent">
                            All levels
                        </button>
                    </div>
                </section>
            )}
        </div>
    );

    function finishEarly() {
        finished.current = true;
        stop();
        setPhase("idle");
    }
}
