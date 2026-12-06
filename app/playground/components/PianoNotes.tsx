"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { LEVELS, MODES, ROUND_LENGTH, altName, answerPitches, clefFor, fullName, isUnlocked, keyboardRange, pc, pickNote, pitchLabel, starsFor, weakest, type Level, type Mode } from "../piano-notes/notes";
import { Staff } from "./piano/Staff";
import { PianoTabs } from "./piano/PianoTabs";
import { useProgress, useSound } from "./piano/usePiano";
import { PianoKeyboard } from "./piano/PianoKeyboard";

type Round = {
    level: Level;
    mode: Mode;
    /** Questions answered so far */
    asked: number;
    correct: number;
    streak: number;
    best: number;
    current: number;
    /** What the player pressed, once they have answered */
    answer: { pick: number; right: boolean } | null;
    missed: number[];
};

const LETTER_KEYS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const nameWithFlat = (m: number) => (altName(m) ? `${fullName(m)} / ${altName(m)}` : fullName(m));

export default function PianoNotes() {
    const { progress, setProgress } = useProgress();
    const [modeId, setModeId] = useState(MODES[0].id);
    const [round, setRound] = useState<Round | null>(null);
    const [result, setResult] = useState<{ round: Round; stars: number } | null>(null);
    const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
    const roundRef = useRef<Round | null>(null);
    useEffect(() => {
        roundRef.current = round;
    });

    useEffect(() => {
        const pending = timers.current;
        return () => pending.forEach(clearTimeout);
    }, []);

    const { play } = useSound(progress.muted);

    // ---------- a round ----------
    function startRound(level: Level, mode: Mode) {
        timers.current.forEach(clearTimeout);
        setResult(null);
        const first = pickNote(level.notes, progress.stats, null);
        setRound({ level, mode, asked: 0, correct: 0, streak: 0, best: 0, current: first, answer: null, missed: [] });
        if (mode.prompt === "key") play(first);
    }

    function answer(pick: number) {
        if (!round || round.answer) return;
        const right = round.mode.answer === "name" ? pick === pc(round.current) : pick === round.current;
        if (round.mode.answer === "key") {
            play(pick);
            if (!right) play(round.current, 500);
        } else play(round.current);
        setProgress((p) => {
            const s = p.stats[round.current] ?? { right: 0, wrong: 0 };
            return { ...p, stats: { ...p.stats, [round.current]: { right: s.right + (right ? 1 : 0), wrong: s.wrong + (right ? 0 : 1) } } };
        });
        const streak = right ? round.streak + 1 : 0;
        setRound({ ...round, answer: { pick, right }, correct: round.correct + (right ? 1 : 0), streak, best: Math.max(round.best, streak), missed: right ? round.missed : [...round.missed, round.current] });
        if (right) timers.current.push(setTimeout(() => next(), 900));
    }

    /** Move on after an answer (reads the latest round, because it can run from a timer). */
    function next() {
        const r = roundRef.current;
        timers.current.forEach(clearTimeout);
        timers.current = [];
        if (!r || !r.answer) return;
        const asked = r.asked + 1;
        if (asked >= ROUND_LENGTH) {
            const stars = starsFor(r.correct, ROUND_LENGTH);
            setResult({ round: { ...r, asked }, stars });
            setProgress((p) => ({ ...p, stars: { ...p.stars, [r.level.id]: Math.max(p.stars[r.level.id] ?? 0, stars) } }));
            setRound(null);
            return;
        }
        const current = pickNote(r.level.notes, progress.stats, r.current);
        setRound({ ...r, asked, current, answer: null });
        if (r.mode.prompt === "key") timers.current.push(setTimeout(() => play(current), 150));
    }

    const onKey = useEffectEvent((e: KeyboardEvent) => {
        if (!round || e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key.toLowerCase();
        if (round.answer && (k === "enter" || k === " ")) {
            e.preventDefault();
            next();
        } else if (!round.answer && round.mode.answer === "name" && !round.level.notes.some((m) => [1, 3, 6, 8, 10].includes(pc(m))) && k in LETTER_KEYS) answer(LETTER_KEYS[k]);
    });
    useEffect(() => {
        const h = (e: KeyboardEvent) => onKey(e);
        window.addEventListener("keydown", h);
        return () => window.removeEventListener("keydown", h);
    }, []);

    const mode = MODES.find((m) => m.id === modeId)!;
    const weak = weakest(progress.stats);

    // ---------- results ----------
    if (result) {
        const { round: r, stars } = result;
        const li = LEVELS.indexOf(r.level);
        const nextLevel = LEVELS[li + 1];
        return (
            <div className="flex-1 px-4 py-10 sm:px-6">
                <div className="mx-auto max-w-xl text-center">
                    <p aria-hidden="true" className="mb-2 text-6xl">
                        {stars === 3 ? "🏆" : stars > 0 ? "🎉" : "💪"}
                    </p>
                    <h1 className="text-3xl font-bold">{stars > 0 ? "Round complete!" : "Not quite yet"}</h1>
                    <p className="mt-1 text-xl" aria-label={`${stars} of 3 stars`}>
                        {"⭐".repeat(stars)}
                        {"☆".repeat(3 - stars)}
                    </p>
                    <p className="mt-2 text-lg text-muted-foreground">
                        {r.correct} of {ROUND_LENGTH} right · best streak {r.best} 🔥
                    </p>
                    {stars === 0 && <p className="mt-1 text-sm text-muted-foreground">You need 7 right for a star. The notes you missed will come up more often.</p>}
                    {r.missed.length > 0 && (
                        <div className="card-pop mt-5 p-4 text-left">
                            <h2 className="font-bold">Practise these</h2>
                            <p className="mt-1 flex flex-wrap gap-2">
                                {[...new Set(r.missed)].map((m) => (
                                    <button key={m} type="button" onClick={() => play(m)} className="rounded-full border-2 border-border px-3 py-1 font-semibold hover:bg-accent" title="Tap to hear it">
                                        🔊 {nameWithFlat(m)}
                                    </button>
                                ))}
                            </p>
                        </div>
                    )}
                    <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                        <button type="button" onClick={() => startRound(r.level, r.mode)} className="btn-chunky btn-chunky-primary">
                            🔁 Again
                        </button>
                        {stars > 0 && nextLevel && (
                            <button type="button" onClick={() => startRound(nextLevel, r.mode)} className="btn-chunky btn-chunky-primary">
                                Next level: {nextLevel.title} →
                            </button>
                        )}
                        <button type="button" onClick={() => setResult(null)} className="btn-chunky btn-chunky-sunny">
                            🏠 Menu
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // ---------- a question ----------
    if (round) {
        const { level, mode: m, current, answer: ans } = round;
        const [lo, hi] = keyboardRange(level.notes);
        const showKeys = m.prompt === "key" || m.answer === "key" || !!ans;
        const pitches = answerPitches(level);
        return (
            <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-4 sm:px-5">
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => setRound(null)} className="text-base font-semibold text-primary hover:underline">
                        ← Menu
                    </button>
                    <h1 className="text-xl font-bold">
                        {m.icon} {level.title}
                    </h1>
                    <ol className="flex min-w-32 flex-1 gap-1" aria-label="Progress">
                        {Array.from({ length: ROUND_LENGTH }, (_, i) => (
                            <li key={i} className={`h-2.5 flex-1 rounded-full ${i < round.asked ? "bg-primary" : i === round.asked ? "bg-sunny" : "bg-muted"}`} />
                        ))}
                    </ol>
                    <span className="font-semibold" title="Streak">
                        🔥 {round.streak}
                    </span>
                    <span className="font-semibold">
                        ✅ {round.correct}/{ROUND_LENGTH}
                    </span>
                </div>

                <section className="card-pop p-4 text-center" aria-live="polite">
                    {m.prompt === "staff" && <Staff midi={current} clef={clefFor(level, current)} />}
                    {m.prompt === "key" && <p className="py-4 text-2xl font-bold">Which note is lit up?</p>}
                    {m.prompt === "name" && (
                        <p className="py-4 text-5xl font-bold" aria-label={`Find ${nameWithFlat(current)}`}>
                            {fullName(current)}
                            {altName(current) && <span className="ml-3 text-2xl text-muted-foreground">or {altName(current)}</span>}
                        </p>
                    )}
                    <p className="mt-2 text-lg font-semibold">
                        {m.answer === "name" ? (m.prompt === "staff" ? "What note is this?" : "") : m.prompt === "staff" ? "Press this note on the keyboard." : "Press that key on the keyboard."}
                    </p>
                    <button type="button" onClick={() => play(current)} className="mt-2 rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                        🔊 Hear it
                    </button>
                </section>

                {showKeys && (
                    <PianoKeyboard
                        lo={lo}
                        hi={hi}
                        lit={m.prompt === "key" && !ans ? current : undefined}
                        correct={ans ? current : undefined}
                        wrong={ans && !ans.right && m.answer === "key" ? ans.pick : undefined}
                        labels={progress.labels && m.prompt !== "key"}
                        onPress={m.answer === "key" && !ans ? answer : undefined}
                    />
                )}

                {m.answer === "name" && (
                    <div className={`grid gap-2 ${pitches.length > 7 ? "grid-cols-4 sm:grid-cols-6" : "grid-cols-4 sm:grid-cols-7"}`} role="group" aria-label="Note names">
                        {pitches.map((p) => {
                            const right = !!ans && p === pc(current);
                            const wrong = !!ans && !ans.right && p === ans.pick;
                            return (
                                <button
                                    key={p}
                                    type="button"
                                    disabled={!!ans}
                                    onClick={() => answer(p)}
                                    className={`rounded-2xl border-2 px-2 py-3 text-lg font-bold transition-colors ${right ? "border-mint bg-mint/30" : wrong ? "border-coral bg-coral/25" : "border-border bg-card hover:bg-accent"}`}
                                >
                                    {pitchLabel(p)}
                                </button>
                            );
                        })}
                    </div>
                )}

                {ans && (
                    <div className={`rounded-2xl border-2 p-3 ${ans.right ? "border-mint bg-mint/20" : "border-coral bg-coral/20"}`} role="status">
                        <p className="font-bold">{ans.right ? `✅ Yes! ${nameWithFlat(current)}` : `❌ That note is ${nameWithFlat(current)}`}</p>
                        {!ans.right && (
                            <button type="button" onClick={next} className="btn-chunky btn-chunky-primary mt-2 w-full !py-1.5">
                                {round.asked + 1 >= ROUND_LENGTH ? "🏁 See the results" : "Next →"} <span className="text-xs opacity-70">(Enter)</span>
                            </button>
                        )}
                    </div>
                )}

                <p className="rounded-xl bg-muted px-3 py-2 text-sm">💡 {level.tip}</p>
                {m.answer === "name" && !level.notes.some((n) => [1, 3, 6, 8, 10].includes(pc(n))) && <p className="text-center text-xs text-muted-foreground">Tip: you can also type the letters A to G.</p>}
            </div>
        );
    }

    // ---------- the menu ----------
    return (
        <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
                <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <h1 className="text-3xl font-bold">🎹 Piano Notes</h1>
                <div className="ml-auto flex gap-2 text-sm font-semibold">
                    <button type="button" aria-pressed={progress.muted} onClick={() => setProgress((p) => ({ ...p, muted: !p.muted }))} className="rounded-full border-2 border-border bg-card px-3 py-1 hover:bg-accent">
                        {progress.muted ? "🔇 Sound off" : "🔊 Sound on"}
                    </button>
                    <button type="button" aria-pressed={progress.labels} onClick={() => setProgress((p) => ({ ...p, labels: !p.labels }))} className="rounded-full border-2 border-border bg-card px-3 py-1 hover:bg-accent" title="Show every key's name while you answer">
                        🏷 Key names {progress.labels ? "on" : "off"}
                    </button>
                </div>
            </div>
            <PianoTabs current="notes" />
            <p className="mt-3 text-muted-foreground">Learn to read notes and find them on the keyboard. Each round is {ROUND_LENGTH} notes. 7 right earns a star and opens the next level. Notes you miss come back more often.</p>

            <h2 className="mt-6 text-lg font-bold">1. Pick a game</h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Game">
                {MODES.map((m) => (
                    <button key={m.id} type="button" role="radio" aria-checked={m.id === modeId} onClick={() => setModeId(m.id)} className={`rounded-2xl border-2 p-3 text-left ${m.id === modeId ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-accent"}`}>
                        <span className="font-bold">
                            {m.icon} {m.title}
                        </span>
                        <span className="block text-sm text-muted-foreground">{m.desc}</span>
                    </button>
                ))}
            </div>

            <h2 className="mt-6 text-lg font-bold">2. Pick a level</h2>
            <ol className="mt-2 space-y-2">
                {LEVELS.map((l, i) => {
                    const open = isUnlocked(i, progress.stars);
                    const s = progress.stars[l.id] ?? 0;
                    return (
                        <li key={l.id} className={`card-pop flex flex-wrap items-center gap-3 p-3 ${open ? "" : "opacity-60"}`}>
                            <span className="w-6 text-center font-bold text-muted-foreground">{i + 1}</span>
                            <div className="min-w-0 flex-1">
                                <p className="font-bold">
                                    {l.title} <span className="text-sm font-normal text-muted-foreground">{fullName(Math.min(...l.notes))} to {fullName(Math.max(...l.notes))}</span>
                                </p>
                                <p className="text-sm" aria-label={`${s} of 3 stars`}>
                                    {"⭐".repeat(s)}
                                    {"☆".repeat(3 - s)}
                                </p>
                            </div>
                            <button type="button" disabled={!open} onClick={() => startRound(l, mode)} className="btn-chunky btn-chunky-primary !py-1.5 disabled:opacity-50">
                                {open ? "▶ Play" : "🔒 Locked"}
                            </button>
                        </li>
                    );
                })}
            </ol>

            {weak.length > 0 && (
                <div className="card-pop mt-6 p-4">
                    <h2 className="font-bold">Needs practice</h2>
                    <p className="mt-1 flex flex-wrap gap-2">
                        {weak.map((m) => (
                            <button key={m} type="button" onClick={() => play(m)} className="rounded-full border-2 border-border px-3 py-1 font-semibold hover:bg-accent" title="Tap to hear it">
                                🔊 {nameWithFlat(m)}
                            </button>
                        ))}
                    </p>
                </div>
            )}
            <p className="mt-4 text-xs text-muted-foreground">Progress is saved in this browser.</p>
        </div>
    );
}
