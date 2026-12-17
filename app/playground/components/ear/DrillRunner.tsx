"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { DRILLS, checkAnswer, itemLabel, levelOf, nextQuestion, statKey, type DrillKind, type Question } from "../../ear-trainer/drills";
import type { RoundScore } from "../../ear-trainer/missions";
import type { Progress } from "../../ear-trainer/progress";
import { makeRng, recordAnswer, starsForAccuracy, type Rng } from "../../ear-trainer/srs";
import { onsetsToLengths, lengthName, spellMidi } from "../../ear-trainer/theory";
import { EarKeyboard, type KeyMark } from "./EarKeyboard";
import { RhythmGrid } from "./RhythmGrid";
import { StaffView } from "./StaffView";
import type { Sound } from "./useEar";

const BLOCK = 10;

type Props = {
    kind: DrillKind;
    levelId: string;
    sound: Sound;
    progress: Progress;
    setProgress: Dispatch<SetStateAction<Progress>>;
    /** A round with a fixed number of questions and a seed (for missions). Without it the drill never ends. */
    round?: { n: number; seed: number };
    onRound?: (score: RoundScore) => void;
};

type Phase = "idle" | "ask" | "result";

export function DrillRunner({ kind, levelId, sound, progress, setProgress, round, onRound }: Props) {
    const level = levelOf(kind, levelId);
    const [phase, setPhase] = useState<Phase>("idle");
    const [q, setQ] = useState<Question | null>(null);
    const [picked, setPicked] = useState<string | null>(null);
    const [notes, setNotes] = useState<number[]>([]);
    const [grid, setGrid] = useState<boolean[]>([]);
    const [right, setRight] = useState(false);
    const [asked, setAsked] = useState(0);
    const [correct, setCorrect] = useState(0);
    const [streak, setStreak] = useState(0);
    const [block, setBlock] = useState({ right: 0, total: 0 });
    const [blockNote, setBlockNote] = useState<string | null>(null);
    const rng = useRef<Rng | null>(null);
    const last = useRef<string | null>(null);

    function ask() {
        if (!rng.current) rng.current = makeRng(round?.seed ?? Date.now() % 1_000_000);
        const next = nextQuestion(kind, levelId, progress.stats, progress.tick, rng.current, last.current);
        last.current = next.item;
        setQ(next);
        setPicked(null);
        setNotes([]);
        setGrid(next.mode === "rhythm" ? next.answer.map(() => false) : []);
        setPhase("ask");
        setBlockNote(null);
        sound.play(next.events);
    }

    function finish(given: unknown, pickedId: string | null) {
        if (!q) return;
        const ok = checkAnswer(q, given);
        setPicked(pickedId);
        setRight(ok);
        setPhase("result");
        const key = statKey(kind, q.item);
        setProgress((p) => {
            const [r, t] = p.totals[kind] ?? [0, 0];
            return { ...p, stats: recordAnswer(p.stats, key, ok, p.tick), tick: p.tick + 1, totals: { ...p.totals, [kind]: [r + (ok ? 1 : 0), t + 1] } };
        });
        setAsked((a) => a + 1);
        setCorrect((c) => c + (ok ? 1 : 0));
        setStreak((s) => (ok ? s + 1 : 0));
        if (!round) {
            const b = { right: block.right + (ok ? 1 : 0), total: block.total + 1 };
            if (b.total >= BLOCK) {
                const stars = starsForAccuracy(b.right, b.total);
                const id = `${kind}:${level.id}`;
                setProgress((p) => ({ ...p, drills: { ...p.drills, [id]: Math.max(p.drills[id] ?? 0, stars) } }));
                setBlockNote(`Block of ${BLOCK}: ${b.right} right. ${"⭐".repeat(stars) || "No stars yet. Keep going!"}`);
                setBlock({ right: 0, total: 0 });
            } else setBlock(b);
        }
    }

    function pressKey(m: number) {
        sound.note(m);
        if (phase !== "ask" || !q || q.mode !== "melody") return;
        if (notes.length >= q.answer.length) return;
        setNotes([...notes, m]);
    }

    const done = round && asked >= round.n && phase === "result";
    const status = round ? `Question ${Math.min(asked + (phase === "result" ? 0 : 1), round.n)} of ${round.n}` : `${correct} right of ${asked}`;

    if (phase === "idle") {
        return (
            <div className="text-center">
                <p className="mb-3 text-base text-muted-foreground">{level.blurb}</p>
                <button type="button" onClick={ask} className="btn-chunky btn-chunky-primary">
                    ▶ {round ? "Start" : "Start listening"}
                </button>
                <p className="mt-2 text-sm text-muted-foreground">Sound starts when you tap. Turn your volume up a little.</p>
            </div>
        );
    }
    if (!q) return null;

    const marks: Record<number, KeyMark> = {};
    if (q.mode === "melody") {
        if (phase === "result") {
            q.answer.forEach((m) => (marks[m] = "good"));
            notes.forEach((m, i) => {
                if (q.answer[i] !== m) marks[m] = "bad";
            });
        } else notes.forEach((m) => (marks[m] = "sel"));
    }
    const badges: Record<number, string> = {};
    if (q.mode === "melody") notes.forEach((m, i) => (badges[m] = badges[m] ? `${badges[m]},${i + 1}` : String(i + 1)));
    const flats = q.mode === "melody" && ["F", "B♭"].includes(q.key);

    return (
        <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
                <span>{status}</span>
                <span>
                    {round ? `${correct} right` : `🔥 ${streak}`} {!round && <span className="text-muted-foreground">· {block.total}/{BLOCK} in this block</span>}
                </span>
            </div>
            <p className="mb-3 text-lg font-semibold">{q.prompt}</p>
            <div className="mb-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => sound.play(q.events)} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent">
                    🔊 Play again
                </button>
                {q.mode === "melody" && (
                    <button type="button" onClick={() => sound.play(q.events.slice(0, 1))} className="rounded-full border-2 border-border bg-card px-4 py-2 font-semibold hover:bg-accent">
                        🏠 Home note ({q.key})
                    </button>
                )}
            </div>

            {q.mode === "choice" && (
                <div className={`grid gap-2 ${q.options.length > 4 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"}`}>
                    {q.options.map((o) => {
                        const isAnswer = phase === "result" && o.id === q.answer;
                        const isWrong = phase === "result" && o.id === picked && !right;
                        return (
                            <button
                                key={o.id}
                                type="button"
                                disabled={phase === "result"}
                                onClick={() => finish(o.id, o.id)}
                                className={`min-h-12 rounded-2xl border-2 px-3 py-2 text-base font-semibold transition-colors ${
                                    isAnswer ? "border-[#16a34a] bg-[#bbf7d0] text-[#14532d]" : isWrong ? "border-[#dc2626] bg-[#fecaca] text-[#7f1d1d]" : "border-border bg-card hover:bg-accent"
                                }`}
                            >
                                {o.label}
                            </button>
                        );
                    })}
                </div>
            )}

            {q.mode === "melody" && (
                <div>
                    <EarKeyboard lo={q.lo} hi={q.hi} marks={marks} badges={badges} onPress={pressKey} labels="all" label="Keyboard for your answer" />
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">
                            {notes.length} of {q.answer.length} notes
                        </span>
                        {phase === "ask" && (
                            <>
                                <button type="button" onClick={() => setNotes(notes.slice(0, -1))} disabled={!notes.length} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent disabled:opacity-40">
                                    ↩ Undo
                                </button>
                                <button type="button" onClick={() => setNotes([])} disabled={!notes.length} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent disabled:opacity-40">
                                    Clear
                                </button>
                                <button type="button" onClick={() => finish(notes, null)} disabled={notes.length !== q.answer.length} className="btn-chunky btn-chunky-primary !min-h-10 !py-1 disabled:opacity-40">
                                    ✔ Check
                                </button>
                            </>
                        )}
                    </div>
                    {phase === "result" && (
                        <div className="mt-3">
                            <StaffView clef="treble" notes={q.answer.map((m) => ({ note: spellMidi(m, flats), color: "#16a34a" }))} layout="line" caption="The tune" />
                        </div>
                    )}
                </div>
            )}

            {q.mode === "rhythm" && (
                <div>
                    <RhythmGrid
                        slots={q.slots}
                        beatSlots={q.sig === "6/8" ? 3 : 2}
                        value={grid}
                        onToggle={phase === "ask" ? (i) => setGrid(grid.map((v, j) => (j === i ? !v : v))) : undefined}
                        expected={phase === "result" ? q.answer : undefined}
                    />
                    {phase === "ask" && (
                        <div className="mt-3 flex justify-center">
                            <button type="button" onClick={() => finish(grid, null)} disabled={!grid.some(Boolean)} className="btn-chunky btn-chunky-primary !min-h-10 !py-1 disabled:opacity-40">
                                ✔ Check
                            </button>
                        </div>
                    )}
                    {phase === "result" && (
                        <p className="mt-3 text-center text-sm text-muted-foreground">
                            Right answer: {onsetsToLengths(q.answer).map((l) => `${l.rest ? "rest" : lengthName(l.slots)}`).join(", ")}. Green squares were missed. Red squares were extra.
                        </p>
                    )}
                </div>
            )}

            {phase === "result" && (
                <div className={`mt-4 rounded-2xl border-2 p-3 ${right ? "border-[#16a34a] bg-[#dcfce7] text-[#14532d]" : "border-[#dc2626] bg-[#fee2e2] text-[#7f1d1d]"}`} role="status">
                    <p className="font-bold">{right ? "✅ Yes!" : "❌ Not this time."}</p>
                    <p className="text-sm">{q.explain}</p>
                    {!right && <p className="mt-1 text-sm">This one comes back soon: {itemLabel(kind, q.item)}.</p>}
                    {blockNote && <p className="mt-1 text-sm font-semibold">{blockNote}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                        {q.mode === "choice" && !right && (
                            <button type="button" onClick={() => sound.play(q.events)} className="rounded-full border-2 border-current px-3 py-1 text-sm font-semibold">
                                🔊 Hear it again
                            </button>
                        )}
                        {done ? (
                            <button type="button" onClick={() => onRound?.({ asked, correct })} className="btn-chunky btn-chunky-primary !min-h-10 !py-1" autoFocus>
                                Finish ✔
                            </button>
                        ) : (
                            <button type="button" onClick={ask} className="btn-chunky btn-chunky-primary !min-h-10 !py-1" autoFocus>
                                Next →
                            </button>
                        )}
                    </div>
                </div>
            )}
            <p className="sr-only">{DRILLS[kind].title}</p>
        </div>
    );
}
