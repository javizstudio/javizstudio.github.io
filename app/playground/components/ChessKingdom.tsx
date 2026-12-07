"use client";

import { useEffect, useMemo, useState } from "react";
import { GLYPH, PIECE_NAME, colorOf, findMove, inCheck, legalMoves, other, sqName, sqOf, type Move } from "../chess-kingdom/engine";
import { applyMove, hintMove, startPlay, type Play } from "../chess-kingdom/logic";
import { WORLDS, missions, rankFor, worldStart } from "../chess-kingdom/missions";
import type { Action, Ask } from "../hand-control/gestures";
import { CourseDone, CourseOutline, CourseTopBar, MissionCard, SavedBanner, type Phase } from "./sim";
import HandControl from "./HandControl";

type Saved = { step: number; stars: number; quizStars: number };
const SAVE_KEY = "chess-kingdom-progress-v1";
const LIGHT = "#fff1c9";
const DARK = "#7fc8e8";

function Board({ play, flip, selected, targets, hintMove: hm, onSquare, stars }: { play: Play; flip: boolean; selected: number | null; targets: Set<number>; hintMove?: Move; onSquare: (sq: number) => void; stars: Set<number> }) {
    const order = Array.from({ length: 64 }, (_, i) => i).map((i) => {
        const r = 7 - (i >> 3);
        const f = i & 7;
        return flip ? (7 - r) * 8 + (7 - f) : r * 8 + f;
    });
    const check = inCheck(play.pos, play.pos.turn);
    return (
        <div role="grid" aria-label="Chess board" className="mx-auto grid aspect-square w-full max-w-[34rem] grid-cols-8 overflow-hidden rounded-2xl border-4 border-[#1e293b] shadow-lg">
            {order.map((sq) => {
                const piece = play.pos.board[sq];
                const light = ((sq >> 3) + (sq & 7)) % 2 === 1;
                const isTarget = targets.has(sq);
                const last = play.last && (play.last.from === sq || play.last.to === sq);
                const reply = play.reply && (play.reply.from === sq || play.reply.to === sq);
                const hinted = hm && (hm.from === sq || hm.to === sq);
                const white = colorOf(piece) === "w";
                return (
                    <button
                        key={sq}
                        type="button"
                        role="gridcell"
                        onClick={() => onSquare(sq)}
                        aria-label={`${sqName(sq)}${piece ? ` ${white ? "white" : "black"} ${PIECE_NAME[piece.toLowerCase()]}` : ""}${isTarget ? ", you can move here" : ""}`}
                        className="relative flex aspect-square items-center justify-center text-[clamp(1.6rem,7.5vw,3.4rem)] leading-none outline-none focus-visible:ring-4 focus-visible:ring-[#f97316]"
                        style={{ background: light ? LIGHT : DARK }}
                    >
                        {(last || reply) && <span className="absolute inset-0" style={{ background: reply ? "rgba(244,114,182,0.45)" : "rgba(250,204,21,0.45)" }} />}
                        {hinted && <span className="absolute inset-1 animate-pulse rounded-lg border-4 border-[#f97316]" />}
                        {selected === sq && <span className="absolute inset-0 border-4 border-[#f97316]" />}
                        {stars.has(sq) && !piece && <span className="absolute text-[0.8em]">⭐</span>}
                        {stars.has(sq) && piece && <span className="absolute right-0 top-0 text-[0.4em]">⭐</span>}
                        {piece && (
                            <span
                                className="relative"
                                style={white ? { color: "#ffffff", WebkitTextStroke: "1.5px #1e293b", textShadow: "0 2px 0 #1e293b" } : { color: "#334155", WebkitTextStroke: "1px #0f172a", textShadow: "0 2px 0 rgba(15,23,42,.35)" }}
                            >
                                {GLYPH[piece]}
                                {"\uFE0E"}
                            </span>
                        )}
                        {isTarget && <span className={`absolute rounded-full ${piece ? "inset-1 border-4 border-[#22c55e]" : "size-[28%] bg-[#22c55e]/80"}`} />}
                        {check && piece.toLowerCase() === "k" && colorOf(piece) === play.pos.turn && <span className="absolute inset-0 bg-[#ef4444]/40" />}
                    </button>
                );
            })}
        </div>
    );
}

export default function ChessKingdom() {
    const [step, setStep] = useState(0);
    const [phase, setPhase] = useState<Phase>("play");
    const [play, setPlay] = useState<Play>(() => startPlay(missions[0]));
    const [selected, setSelected] = useState<number | null>(null);
    const [showHint, setShowHint] = useState(false);
    const [shown, setShown] = useState<Move | undefined>();
    const [picked, setPicked] = useState<number | null>(null);
    const [stars, setStars] = useState(0);
    const [quizStars, setQuizStars] = useState(0);
    const [saved, setSaved] = useState<Saved | null>(null);
    const [showOutline, setShowOutline] = useState(false);
    const [usedHint, setUsedHint] = useState(false);
    const [handOn, setHandOn] = useState(false);

    const mission = missions[Math.min(step, missions.length - 1)];
    const player = useMemo(() => startPlay(mission).pos.turn, [mission]);
    const flip = player === "b";

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Saved | null;
                if (s && s.step > 0 && s.step < missions.length) setSaved(s);
            } catch {
                /* ignore broken saves */
            }
        }, 0);
        return () => clearTimeout(t);
    }, []);

    useEffect(() => {
        if (step === 0 && stars === 0) return;
        localStorage.setItem(SAVE_KEY, JSON.stringify({ step, stars, quizStars }));
    }, [step, stars, quizStars]);

    function goTo(index: number, keep?: Saved) {
        setStep(index);
        setPhase("play");
        setPlay(startPlay(missions[index]));
        setSelected(null);
        setShowHint(false);
        setShown(undefined);
        setUsedHint(false);
        setPicked(null);
        if (keep) {
            setStars(keep.stars);
            setQuizStars(keep.quizStars);
        }
        setSaved(null);
    }

    const destinations = useMemo(() => {
        if (selected === null || phase !== "play" || play.done) return new Set<number>();
        return new Set(legalMoves(play.pos).filter((m) => m.from === selected).map((m) => m.to));
    }, [selected, play, phase]);

    function onSquare(sq: number) {
        if (phase !== "play" || play.done) return;
        const piece = play.pos.board[sq];
        if (selected !== null && destinations.has(sq)) {
            const mv = findMove(play.pos, selected, sq, "q");
            if (!mv) return;
            const next = applyMove(mission, play, mv);
            setPlay(next);
            setSelected(null);
            setShown(undefined);
            if (next.done) {
                setStars((s) => s + (usedHint ? Math.min(1, next.earned) : next.earned >= 3 ? 2 : Math.max(1, next.earned - 1)));
                setPhase("quiz");
                setPicked(null);
            }
            return;
        }
        if (piece && colorOf(piece) === play.pos.turn) setSelected(sq === selected ? null : sq);
        else {
            setSelected(null);
            if (piece && colorOf(piece) === other(play.pos.turn)) setPlay({ ...play, message: "That is an enemy piece. Click one of YOUR pieces first." });
        }
    }

    function answer(i: number) {
        if (picked !== null) return;
        setPicked(i);
        if (i === mission.quiz.answer) setQuizStars((s) => s + 1);
    }

    function nextMission() {
        if (step + 1 >= missions.length) {
            setPhase("done");
            localStorage.removeItem(SAVE_KEY);
            return;
        }
        goTo(step + 1);
    }

    function restart() {
        localStorage.removeItem(SAVE_KEY);
        setStars(0);
        setQuizStars(0);
        goTo(0);
    }

    const completed = phase === "done" ? missions.length : phase === "quiz" ? step + 1 : step;
    const rank = rankFor(completed, missions.length);
    const maxStars = missions.length * 3;
    const goal = useMemo(() => new Set((mission.stars ?? []).filter((n) => !play.collected.includes(n)).map(sqOf)), [mission, play.collected]);

    if (phase === "done") {
        return (
            <CourseDone
                heading="You're a Chess Champion!"
                rank={rank}
                total={stars + quizStars}
                maxStars={maxStars}
                worlds={WORLDS}
                missions={missions}
                actions={
                    <button type="button" onClick={restart} className="btn-chunky btn-chunky-sunny">
                        🔄 Play again
                    </button>
                }
            />
        );
    }

    const over = phase === "play" && !play.done && legalMoves(play.pos).length === 0;

    // ---------- playing with hands (camera) ----------
    // On the board: point at a piece and pinch to pick it, then point at a green spot and pinch to move (a pinch taps
    // whatever is under the finger). In the quiz: hold up 1, 2 or 3 fingers. After it: thumbs up for the next mission.
    const ask: Ask = phase === "quiz" ? (picked === null ? { kind: "choice", n: mission.quiz.options.length } : { kind: "next" }) : { kind: "idle" };
    function onHand(a: Action) {
        if (phase !== "quiz") return;
        if (a.kind === "choose" && picked === null) answer(a.index);
        else if (a.kind === "next" && picked !== null) nextMission();
    }
    return (
        // room at the bottom on small screens, so the board can scroll clear of the hand panel
        <div className={`flex flex-1 flex-col px-3 pt-4 sm:px-5 lg:pb-4 ${handOn ? "pb-[20rem]" : "pb-32"}`}>
            <CourseTopBar
                icon="♞"
                title="Chess Kingdom"
                worlds={WORLDS}
                missions={missions}
                step={step}
                busy={false}
                onPickWorld={(w) => goTo(worldStart(w), { step: 0, stars, quizStars })}
                onOutline={() => setShowOutline(true)}
                pickerTitle="Jump to a world. You keep your stars."
                rank={rank}
                stars={stars + quizStars}
                maxStars={maxStars}
            />

            {showOutline && (
                <CourseOutline
                    worlds={WORLDS}
                    missions={missions}
                    step={step}
                    busy={false}
                    rebuildNote="You can start any world. Each mission is a little puzzle on its own."
                    onClose={() => setShowOutline(false)}
                    onJump={(w) => {
                        setShowOutline(false);
                        goTo(worldStart(w), { step: 0, stars, quizStars });
                    }}
                />
            )}

            {saved && <SavedBanner title={missions[saved.step].title} step={saved.step} busy={false} onContinue={() => goTo(saved.step, saved)} onDismiss={() => setSaved(null)} />}

            <div className="grid flex-1 gap-4 lg:grid-cols-2">
                <div className="flex min-h-0 flex-col gap-3">
                    <MissionCard
                        mission={mission}
                        worlds={WORLDS}
                        step={step}
                        total={missions.length}
                        phase={phase}
                        hint={mission.hint}
                        hintIsCommand={false}
                        showHint={showHint}
                        onShowHint={() => setShowHint(true)}
                        onUseHint={() => {}}
                        picked={picked}
                        onAnswer={answer}
                        onNext={nextMission}
                        hintAction={{
                            label: "👀 Show me the move",
                            onClick: () => {
                                setUsedHint(true);
                                setShown(hintMove(mission, play));
                            },
                        }}
                    />
                    <section aria-live="polite" className="rounded-3xl border-4 border-[#1e293b] bg-card p-4 text-sm">
                        {mission.kind === "reach" && (
                            <p className="font-semibold">
                                ⭐ {play.collected.length} of {mission.stars?.length} collected · moves: {play.moves} (best possible: {mission.par})
                            </p>
                        )}
                        {mission.kind === "play" && <p className="font-semibold">Moves: {play.moves}. A quick win takes about {mission.par}.</p>}
                        {play.reply && <p className="mt-1">🤖 The bot answered: {GLYPH[play.reply.piece]}{"\uFE0E"} {sqName(play.reply.from)} → {sqName(play.reply.to)}</p>}
                        {play.message && <p className={`mt-1 font-semibold ${play.done ? "text-[#15803d]" : ""}`}>{play.message}</p>}
                        {phase === "play" && !play.message && !play.reply && mission.kind !== "reach" && <p className="text-muted-foreground">Click one of your pieces, then click a green spot to move it. Take your time: you can always press “Show me the move”.</p>}
                        {phase === "play" && !play.message && mission.kind === "reach" && play.moves === 0 && <p className="text-muted-foreground">Click your piece, then click a green spot to move it. Collect the ⭐ stars.</p>}
                        {over && <p className="mt-1 font-semibold text-[#b45309]">No moves left here. Press “Try again”.</p>}
                        {phase === "play" && (
                            <button
                                type="button"
                                onClick={() => {
                                    setPlay(startPlay(mission));
                                    setSelected(null);
                                    setShown(undefined);
                                }}
                                className="mt-2 rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent"
                            >
                                ↺ Try again
                            </button>
                        )}
                    </section>
                </div>

                <div className="flex flex-col items-center justify-start">
                    <Board play={play} flip={flip} selected={selected} targets={destinations} hintMove={shown} onSquare={onSquare} stars={goal} />
                    <p className="mt-2 text-xs text-muted-foreground">You play {player === "w" ? "White (the light pieces)" : "Black (the dark pieces)"}.</p>
                </div>
            </div>
            <HandControl ask={ask} onAction={onHand} startLabel="✋ Play with my hands" onActive={setHandOn} idleHow="Point at your piece and pinch 🤏 to pick it. Then point at a green spot and pinch to move." />
        </div>
    );
}
