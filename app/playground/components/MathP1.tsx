"use client";

import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Question } from "../math-p1/generators";
import { sayText } from "../math-p1/say";
import { LEVELS, MIXED, ROUND_LENGTH, WORLDS, makeRound, type Level } from "../math-p1/levels";
import { VisualView } from "./math/Visuals";
import type { Action, Ask } from "../hand-control/gestures";
import HandControl from "./HandControl";

type Progress = { stars: Record<string, number>; sound: boolean; read: boolean };
type Status = "asking" | "again" | "right" | "revealed";
type Round = { level: Level; questions: Question[]; index: number; firstTry: number; status: Status; wrongPicks: number[]; typed: string; best: number; streak: number };

const SAVE_KEY = "math-p1-v1";
const EMPTY: Progress = { stars: {}, sound: true, read: true };
const CHEERS = ["Great job!", "Well done!", "Super!", "You got it!", "Awesome!", "Brilliant!"];
const starsFor = (right: number) => (right >= ROUND_LENGTH ? 3 : right >= 9 ? 2 : right >= 7 ? 1 : 0);

export default function MathP1() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [round, setRound] = useState<Round | null>(null);
    const [result, setResult] = useState<{ level: Level; right: number; stars: number; first: boolean } | null>(null);
    const audio = useRef<AudioContext | null>(null);
    const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

    // ---------- saved progress ----------
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s) setProgress({ ...EMPTY, ...s });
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
    useEffect(() => {
        const pending = timers.current;
        return () => {
            pending.forEach(clearTimeout);
            window.speechSynthesis?.cancel();
        };
    }, []);

    // ---------- sounds and reading aloud ----------
    const tone = useCallback(
        (notes: number[]) => {
            if (!progress.sound) return;
            const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctx) return;
            const ctx = (audio.current ??= new Ctx());
            void ctx.resume();
            notes.forEach((hz, i) => {
                const t0 = ctx.currentTime + i * 0.13;
                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                osc.type = "triangle";
                osc.frequency.value = hz;
                g.gain.setValueAtTime(0.0001, t0);
                g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
                osc.connect(g).connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.4);
            });
        },
        [progress.sound],
    );

    const speak = useCallback((text: string) => {
        const synth = window.speechSynthesis;
        if (!synth) return;
        synth.cancel();
        const u = new SpeechSynthesisUtterance(sayText(text));
        const voices = synth.getVoices();
        const voice = voices.find((v) => v.lang === "en-SG") ?? voices.find((v) => v.lang === "en-GB") ?? voices.find((v) => v.lang.startsWith("en"));
        if (voice) u.voice = voice;
        u.lang = voice?.lang ?? "en-GB";
        u.rate = 0.85;
        synth.speak(u);
    }, []);

    // ---------- a round ----------
    function start(level: Level) {
        timers.current.forEach(clearTimeout);
        const questions = makeRound(level, Math.floor(Math.random() * 2 ** 31));
        setResult(null);
        setRound({ level, questions, index: 0, firstTry: 0, status: "asking", wrongPicks: [], typed: "", best: 0, streak: 0 });
        if (progress.read) timers.current.push(setTimeout(() => speak(questions[0].prompt), 250));
    }

    function submit(pick: number) {
        if (!round || round.status === "right" || round.status === "revealed") return;
        const q = round.questions[round.index];
        const right = q.answer.kind === "number" ? pick === q.answer.value : pick === q.answer.correct;
        const firstTime = round.status === "asking";
        if (right) {
            tone([660, 880, 1100]);
            const streak = firstTime ? round.streak + 1 : 0;
            setRound({ ...round, status: "right", firstTry: round.firstTry + (firstTime ? 1 : 0), streak, best: Math.max(round.best, streak), typed: "" });
        } else if (firstTime) {
            tone([330]);
            setRound({ ...round, status: "again", wrongPicks: [...round.wrongPicks, pick], typed: "", streak: 0 });
        } else {
            tone([330, 262]);
            setRound({ ...round, status: "revealed", wrongPicks: [...round.wrongPicks, pick], typed: "" });
            if (progress.read) speak(q.explain);
        }
    }

    function next() {
        if (!round || (round.status !== "right" && round.status !== "revealed")) return;
        const index = round.index + 1;
        if (index >= round.questions.length) {
            const stars = starsFor(round.firstTry);
            const first = (progress.stars[round.level.id] ?? 0) === 0 && stars > 0;
            setProgress((p) => ({ ...p, stars: { ...p.stars, [round.level.id]: Math.max(p.stars[round.level.id] ?? 0, stars) } }));
            setResult({ level: round.level, right: round.firstTry, stars, first });
            setRound(null);
            if (stars > 0) tone([523, 659, 784, 1047]);
            return;
        }
        setRound({ ...round, index, status: "asking", wrongPicks: [], typed: "" });
        if (progress.read) speak(round.questions[index].prompt);
    }

    const onKey = useEffectEvent((e: KeyboardEvent) => {
        if (!round || e.ctrlKey || e.metaKey || e.altKey) return;
        const q = round.questions[round.index];
        if (e.key === "Enter") {
            e.preventDefault();
            if (round.status === "right" || round.status === "revealed") next();
            else if (q.answer.kind === "number" && round.typed) submit(Number(round.typed));
        } else if (q.answer.kind === "number" && (round.status === "asking" || round.status === "again")) {
            if (/^\d$/.test(e.key) && round.typed.length < 3) setRound({ ...round, typed: round.typed + e.key });
            else if (e.key === "Backspace") setRound({ ...round, typed: round.typed.slice(0, -1) });
        }
    });
    useEffect(() => {
        const h = (e: KeyboardEvent) => onKey(e);
        window.addEventListener("keydown", h);
        return () => window.removeEventListener("keydown", h);
    }, []);

    const totalStars = Object.values(progress.stars).reduce((a, b) => a + b, 0);
    const stickers = LEVELS.filter((l) => (progress.stars[l.id] ?? 0) > 0);

    // ---------- answering with hands (camera) ----------
    const current = round?.questions[round.index];
    const ask: Ask = !round || !current ? { kind: "idle" } : round.status === "right" || round.status === "revealed" ? { kind: "next" } : current.answer.kind === "number" ? { kind: "number", typed: round.typed, maxDigits: 3 } : { kind: "choice", n: current.answer.choices.length };
    function onHand(a: Action) {
        if (!round) return;
        if (a.kind === "choose") submit(a.index);
        else if (a.kind === "type") setRound({ ...round, typed: a.typed });
        else if (a.kind === "submit" && round.typed) submit(Number(round.typed));
        else if (a.kind === "next") next();
    }
    const hand = <HandControl ask={ask} onAction={onHand} />;

    // ---------- results ----------
    if (result) {
        const { level, right, stars, first } = result;
        const flat = LEVELS.findIndex((l) => l.id === level.id);
        const nextLevel = level.id === "mixed" ? undefined : LEVELS[flat + 1];
        return (
            <div className="flex-1 px-4 py-10 sm:px-6">
                {hand}
                <div className="mx-auto max-w-xl text-center">
                    <p aria-hidden="true" className="mb-2 animate-float text-8xl">
                        {stars === 3 ? "🏆" : stars > 0 ? "🎉" : "💪"}
                    </p>
                    <h1 className="text-4xl font-extrabold">{stars === 3 ? "Perfect!" : stars > 0 ? "Well done!" : "Good try!"}</h1>
                    <p className="mt-2 text-5xl" aria-label={`${stars} of 3 stars`}>
                        {"⭐".repeat(stars)}
                        {"☆".repeat(3 - stars)}
                    </p>
                    <p className="mt-3 text-xl text-muted-foreground">
                        You got {right} out of {ROUND_LENGTH} right the first time.
                    </p>
                    {stars === 0 && <p className="mt-2 text-lg">Practise a little more. You can do it! 🦁</p>}
                    {first && (
                        <div className="card-pop mx-auto mt-5 w-fit p-4">
                            <p className="text-lg font-bold">New sticker!</p>
                            <p className="text-7xl">{level.sticker}</p>
                        </div>
                    )}
                    <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                        <button type="button" onClick={() => start(level)} className="btn-chunky btn-chunky-primary text-xl">
                            🔁 Again
                        </button>
                        {stars > 0 && nextLevel && (
                            <button type="button" onClick={() => start(nextLevel)} className="btn-chunky btn-chunky-primary text-xl">
                                Next: {nextLevel.title} ➜
                            </button>
                        )}
                        <button type="button" onClick={() => setResult(null)} className="btn-chunky btn-chunky-sunny text-xl">
                            🏠 Home
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // ---------- a question ----------
    if (round) {
        const q = round.questions[round.index];
        const done = round.status === "right" || round.status === "revealed";
        const a = q.answer;
        const unit = a.kind === "number" ? a.unit : undefined;
        return (
            <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-4 sm:px-5">
                {hand}
                <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => { window.speechSynthesis?.cancel(); setRound(null); }} className="text-lg font-bold text-primary hover:underline">
                        🏠 Home
                    </button>
                    <ol className="flex min-w-32 flex-1 gap-1" aria-label={`Question ${round.index + 1} of ${round.questions.length}`}>
                        {round.questions.map((_, i) => (
                            <li key={i} className={`h-3 flex-1 rounded-full ${i < round.index ? "bg-primary" : i === round.index ? "bg-sunny" : "bg-muted"}`} />
                        ))}
                    </ol>
                    <span className="text-lg font-bold" title="Right the first time">
                        ✅ {round.firstTry}
                    </span>
                </div>

                <section className="card-pop p-4 text-center" aria-live="polite">
                    <div className="flex items-start justify-center gap-3">
                        <p className="text-2xl font-extrabold leading-snug sm:text-3xl">{q.prompt}</p>
                        <button type="button" onClick={() => speak(q.prompt)} className="grid size-12 shrink-0 place-items-center rounded-full border-4 border-border bg-card text-2xl hover:bg-accent" aria-label="Read the question aloud" title="Read to me">
                            🔊
                        </button>
                    </div>
                    {q.visual && (
                        <div className="mt-4">
                            <VisualView v={q.visual} />
                        </div>
                    )}
                </section>

                {a.kind === "choice" ? (
                    <div className={`grid gap-3 ${a.choices.length === 2 ? "grid-cols-2" : a.choices.length === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2"}`} role="group" aria-label="Answers">
                        {a.choices.map((c, i) => {
                            const isRight = round.status === "right" || round.status === "revealed" ? i === a.correct : false;
                            const isWrong = round.wrongPicks.includes(i);
                            return (
                                <button
                                    key={i}
                                    type="button"
                                    disabled={done || isWrong}
                                    onClick={() => submit(i)}
                                    className={`grid min-h-20 place-items-center rounded-3xl border-4 px-3 py-3 text-2xl font-extrabold transition-transform active:scale-95 ${isRight ? "border-mint bg-mint/40" : isWrong ? "border-coral bg-coral/25 opacity-60" : "border-border bg-card hover:bg-accent"}`}
                                >
                                    {c.visual ? <VisualView v={c.visual} small /> : c.text}
                                </button>
                            );
                        })}
                    </div>
                ) : (
                    <NumberPad typed={round.typed} unit={unit} disabled={done} onType={(typed) => setRound({ ...round, typed })} onSubmit={() => round.typed && submit(Number(round.typed))} shown={done && a.kind === "number" ? a.value : undefined} />
                )}

                {round.status === "again" && (
                    <p className="rounded-2xl bg-sunny/40 px-4 py-3 text-center text-xl font-bold" role="status">
                        Not quite. Try again! 🦁
                    </p>
                )}
                {done && (
                    <div className={`rounded-2xl border-4 p-4 ${round.status === "right" ? "border-mint bg-mint/20" : "border-sunny bg-sunny/20"}`} role="status">
                        <p className="text-2xl font-extrabold">{round.status === "right" ? `🎉 ${CHEERS[(round.index + round.firstTry) % CHEERS.length]}` : "Let's look at the answer 🦁"}</p>
                        {round.status === "revealed" && <p className="mt-1 text-lg">{q.explain}</p>}
                        <button type="button" onClick={next} className="btn-chunky btn-chunky-primary mt-3 w-full text-xl">
                            {round.index + 1 >= round.questions.length ? "🏁 Finish" : "Next ➜"}
                        </button>
                    </div>
                )}
            </div>
        );
    }

    // ---------- home ----------
    return (
        <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
            {hand}
            <div className="flex flex-wrap items-center gap-3">
                <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                    ← Playground
                </Link>
                <div className="ml-auto flex gap-2 text-sm font-semibold">
                    <button type="button" aria-pressed={progress.sound} onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} className="rounded-full border-2 border-border bg-card px-3 py-1 hover:bg-accent">
                        {progress.sound ? "🔊 Sounds on" : "🔇 Sounds off"}
                    </button>
                    <button type="button" aria-pressed={progress.read} onClick={() => setProgress((p) => ({ ...p, read: !p.read }))} className="rounded-full border-2 border-border bg-card px-3 py-1 hover:bg-accent">
                        {progress.read ? "🗣 Read to me: on" : "🗣 Read to me: off"}
                    </button>
                </div>
            </div>

            <div className="mt-4 flex items-center gap-4">
                <span aria-hidden="true" className="animate-float text-7xl">
                    🦁
                </span>
                <div>
                    <h1 className="text-4xl font-extrabold">Maths with Leo</h1>
                    <p className="text-lg text-muted-foreground">Hi! Let&apos;s do some maths. Pick a game and get stars ⭐ and stickers!</p>
                    <p className="mt-1 font-bold">⭐ {totalStars} stars</p>
                </div>
            </div>

            <button type="button" onClick={() => start(MIXED)} className="btn-chunky btn-chunky-sunny mt-5 w-full text-2xl">
                🌟 Mixed review: a bit of everything
            </button>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {WORLDS.map((w) => (
                    <section key={w.id} className="card-pop p-4" style={{ borderColor: w.color }}>
                        <h2 className="flex items-center gap-2 text-xl font-extrabold">
                            <span aria-hidden="true" className="text-3xl">
                                {w.icon}
                            </span>
                            {w.title}
                        </h2>
                        <p className="text-sm text-muted-foreground">{w.blurb}</p>
                        <ul className="mt-3 space-y-2">
                            {w.levels.map((l) => {
                                const s = progress.stars[l.id] ?? 0;
                                return (
                                    <li key={l.id}>
                                        <button type="button" onClick={() => start(l)} className="flex w-full items-center gap-3 rounded-2xl border-4 border-border bg-card px-3 py-2 text-left hover:bg-accent">
                                            <span aria-hidden="true" className="w-9 text-center text-3xl">
                                                {s > 0 ? l.sticker : "▶"}
                                            </span>
                                            <span className="flex-1 text-lg font-bold">{l.title}</span>
                                            <span aria-label={`${s} of 3 stars`} className="text-lg">
                                                {"⭐".repeat(s)}
                                                {"☆".repeat(3 - s)}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ))}
            </div>

            <section className="card-pop mt-6 p-4">
                <h2 className="text-xl font-extrabold">My stickers</h2>
                <p className="mt-1 flex flex-wrap gap-2 text-5xl" aria-label={`${stickers.length} stickers`}>
                    {stickers.length === 0 ? <span className="text-base text-muted-foreground">Finish a game to win your first sticker!</span> : stickers.map((l) => <span key={l.id} title={l.title}>{l.sticker}</span>)}
                </p>
            </section>

            <p className="mt-4 text-xs text-muted-foreground">
                For Primary 1 children in Singapore. The topics follow the Ministry of Education Primary 1 mathematics syllabus: numbers to 100, adding and taking away, multiplication and division, time, length, money, shapes and picture graphs. Progress is saved in this browser.
            </p>
        </div>
    );
}

function NumberPad({ typed, unit, disabled, shown, onType, onSubmit }: { typed: string; unit?: "cm" | "¢" | "$"; disabled: boolean; shown?: number; onType: (v: string) => void; onSubmit: () => void }) {
    const text = shown !== undefined ? String(shown) : typed;
    return (
        <div className="mx-auto w-full max-w-xs">
            <div className="mb-3 flex min-h-16 items-center justify-center gap-1 rounded-2xl border-4 border-primary bg-card px-3 text-4xl font-extrabold" aria-live="polite" aria-label={`Your answer: ${text || "nothing yet"}`}>
                {unit === "$" && <span>$</span>}
                <span>{text || <span className="text-muted-foreground">?</span>}</span>
                {unit && unit !== "$" && <span className="text-2xl">{unit}</span>}
            </div>
            <div className="grid grid-cols-3 gap-2">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                    <button key={d} type="button" disabled={disabled} onClick={() => typed.length < 3 && onType(typed + d)} className="min-h-16 rounded-2xl border-4 border-border bg-card text-3xl font-extrabold hover:bg-accent active:scale-95 disabled:opacity-50">
                        {d}
                    </button>
                ))}
                <button type="button" disabled={disabled} onClick={() => onType(typed.slice(0, -1))} aria-label="Delete" className="min-h-16 rounded-2xl border-4 border-border bg-card text-3xl hover:bg-accent active:scale-95 disabled:opacity-50">
                    ⌫
                </button>
                <button type="button" disabled={disabled} onClick={() => typed.length < 3 && onType(typed + "0")} className="min-h-16 rounded-2xl border-4 border-border bg-card text-3xl font-extrabold hover:bg-accent active:scale-95 disabled:opacity-50">
                    0
                </button>
                <button type="button" disabled={disabled || !typed} onClick={onSubmit} aria-label="Check my answer" className="min-h-16 rounded-2xl border-4 border-mint bg-mint/40 text-3xl font-extrabold hover:bg-mint/60 active:scale-95 disabled:opacity-40">
                    ✔
                </button>
            </div>
        </div>
    );
}
