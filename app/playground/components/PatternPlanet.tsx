"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { tileName, type PQuestion, type Tile } from "../pattern-planet/generators";
import { LEVELS, ROUND_LENGTH, WORLDS, makeRound, type Level } from "../pattern-planet/levels";
import type { Action, Ask } from "../hand-control/gestures";
import HandControl from "./HandControl";

type Progress = { stars: Record<string, number>; sound: boolean; read: boolean };
type Status = "asking" | "again" | "right" | "revealed";
type Round = { level: Level; questions: Question[]; index: number; firstTry: number; status: Status; wrongPicks: number[] };
type Question = PQuestion;

const SAVE_KEY = "pattern-planet-v1";
/** A fresh random seed. (Kept outside the component, because the lint rules do not allow random numbers while rendering.) */
const newSeed = () => Math.floor(Math.random() * 2 ** 31);
const EMPTY: Progress = { stars: {}, sound: true, read: true };
const CHEERS = ["Great job!", "Well done!", "Super!", "You found it!", "Awesome!", "Brilliant!"];
const starsFor = (right: number) => (right >= ROUND_LENGTH ? 3 : right >= ROUND_LENGTH - 1 ? 2 : right >= ROUND_LENGTH - 3 ? 1 : 0);

/** What a speaker says for a question: the items, then the prompt. */
const sayQuestion = (q: Question) => `${q.sequence.map((t) => (t.t === "gap" ? "what" : tileName(t))).join(", ")}. ${q.prompt}`;

function PolyShape({ sides, color }: { sides: number; color: string }) {
    if (sides === 0) return <circle cx={50} cy={50} r={38} fill={color} stroke="#1e293b" strokeWidth={4} />;
    const turn = sides % 2 === 0 ? Math.PI / sides : 0;
    const pts = Array.from({ length: sides }, (_, i) => {
        const a = -Math.PI / 2 + turn + (i * 2 * Math.PI) / sides;
        return `${(50 + 40 * Math.cos(a)).toFixed(1)},${(52 + 40 * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
    return <polygon points={pts} fill={color} stroke="#1e293b" strokeWidth={4} strokeLinejoin="round" />;
}

function TileView({ tile, big }: { tile: Tile; big?: boolean }) {
    const box = big ? "size-24 sm:size-28" : "size-16 sm:size-20";
    const text = big ? "text-5xl sm:text-6xl" : "text-4xl sm:text-5xl";
    switch (tile.t) {
        case "gap":
            return <span className={`${box} flex items-center justify-center rounded-2xl border-4 border-dashed border-[#f97316] bg-[#fff7ed] text-4xl font-extrabold text-[#f97316]`}>?</span>;
        case "emoji":
            return <span className={`${box} flex items-center justify-center ${text}`}>{tile.v}</span>;
        case "num":
            return <span className={`${box} flex items-center justify-center font-extrabold ${text}`}>{tile.v}</span>;
        case "text":
            return <span className={`${box} flex items-center justify-center text-center font-extrabold leading-none ${tile.v.length > 2 ? "text-xl sm:text-2xl" : text}`}>{tile.v}</span>;
        case "dot":
            return (
                <svg viewBox="0 0 100 100" className={box} role="img" aria-label={tileName(tile)}>
                    <circle cx={50} cy={50} r={40} fill={tile.color} stroke="#1e293b" strokeWidth={4} />
                </svg>
            );
        case "poly":
            return (
                <svg viewBox="0 0 100 100" className={box} role="img" aria-label={tileName(tile)}>
                    <PolyShape sides={tile.sides} color={tile.color} />
                </svg>
            );
        case "arrow":
            return (
                <svg viewBox="0 0 100 100" className={box} role="img" aria-label={`arrow pointing ${tileName(tile)}`}>
                    <g transform={`rotate(${tile.deg} 50 50)`}>
                        <path d="M50 12 L82 50 H62 V88 H38 V50 H18 Z" fill="#3b82f6" stroke="#1e293b" strokeWidth={4} strokeLinejoin="round" />
                    </g>
                </svg>
            );
        case "blocks":
            return (
                <span className={`${box} flex items-end justify-center`} role="img" aria-label={tileName(tile)}>
                    <span className="flex max-w-[3.6rem] flex-wrap-reverse justify-center gap-0.5">
                        {Array.from({ length: tile.n }, (_, i) => (
                            <span key={i} className="size-4 rounded-sm border-2 border-[#1e293b] sm:size-[1.15rem]" style={{ background: tile.color }} />
                        ))}
                    </span>
                </span>
            );
    }
}

export default function PatternPlanet() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [round, setRound] = useState<Round | null>(null);
    const [result, setResult] = useState<{ level: Level; right: number; stars: number } | null>(null);
    const audio = useRef<AudioContext | null>(null);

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
    useEffect(() => () => window.speechSynthesis?.cancel(), []);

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
        const u = new SpeechSynthesisUtterance(text);
        const voice = synth.getVoices().find((v) => v.lang.startsWith("en"));
        if (voice) u.voice = voice;
        u.lang = voice?.lang ?? "en-GB";
        u.rate = 0.85;
        synth.speak(u);
    }, []);

    function start(level: Level) {
        const questions = makeRound(level, newSeed());
        setResult(null);
        setRound({ level, questions, index: 0, firstTry: 0, status: "asking", wrongPicks: [] });
        if (progress.read) setTimeout(() => speak(sayQuestion(questions[0])), 250);
    }

    function pick(i: number) {
        if (!round || round.status === "right" || round.status === "revealed") return;
        const q = round.questions[round.index];
        if (q.kind === "odd" && round.wrongPicks.includes(i)) return;
        if (i === q.correct) {
            tone([660, 880, 1100]);
            setRound({ ...round, status: "right", firstTry: round.firstTry + (round.status === "asking" ? 1 : 0) });
        } else if (round.status === "asking") {
            tone([330]);
            setRound({ ...round, status: "again", wrongPicks: [...round.wrongPicks, i] });
        } else {
            tone([330, 262]);
            setRound({ ...round, status: "revealed", wrongPicks: [...round.wrongPicks, i] });
            if (progress.read) speak(q.explain);
        }
    }

    function next() {
        if (!round || (round.status !== "right" && round.status !== "revealed")) return;
        const index = round.index + 1;
        if (index >= round.questions.length) {
            const stars = starsFor(round.firstTry);
            tone(stars >= 2 ? [523, 659, 784, 1047] : [523, 659]);
            setProgress((p) => ({ ...p, stars: { ...p.stars, [round.level.id]: Math.max(p.stars[round.level.id] ?? 0, stars) } }));
            setResult({ level: round.level, right: round.firstTry, stars });
            setRound(null);
            return;
        }
        setRound({ ...round, index, status: "asking", wrongPicks: [] });
        if (progress.read) setTimeout(() => speak(sayQuestion(round.questions[index])), 150);
    }

    const totalStars = Object.values(progress.stars).reduce((a, b) => a + b, 0);

    // ---------- answering with hands (camera) ----------
    const current = round?.questions[round.index];
    const ask: Ask = !round || !current ? { kind: "idle" } : round.status === "right" || round.status === "revealed" ? { kind: "next" } : { kind: "choice", n: current.choices.length };
    function onHand(a: Action) {
        if (!round) return;
        if (a.kind === "choose") pick(a.index);
        else if (a.kind === "next") next();
    }
    const hand = <HandControl ask={ask} onAction={onHand} />;

    // ---------- a round ----------
    if (round) {
        const q = round.questions[round.index];
        const done = round.status === "right" || round.status === "revealed";
        return (
            <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
                {hand}
                <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setRound(null)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                        ← Back
                    </button>
                    <p className="font-bold">
                        {round.level.sticker} {round.level.title}
                    </p>
                    <p className="ml-auto text-sm font-semibold text-muted-foreground">
                        {round.index + 1} of {round.questions.length}
                    </p>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <div className="h-full bg-[#22c55e] transition-all" style={{ width: `${(round.index / round.questions.length) * 100}%` }} />
                </div>

                <section aria-live="polite" className="card-pop flex flex-col items-center gap-4 p-4 sm:p-6">
                    <div className="flex w-full items-start justify-between gap-2">
                        <h2 className="text-xl font-extrabold sm:text-2xl">{q.prompt}</h2>
                        <button type="button" onClick={() => speak(sayQuestion(q))} aria-label="Read the question aloud" className="shrink-0 rounded-full border-2 border-border bg-card px-3 py-1 text-lg hover:bg-accent">
                            🔊
                        </button>
                    </div>
                    {q.kind !== "odd" && (
                        <div className="flex flex-wrap items-center justify-center gap-1 rounded-3xl bg-[#f1f5f9] p-3">
                            {q.sequence.map((t, i) => (
                                <TileView key={i} tile={t} big={q.sequence.length === 1} />
                            ))}
                        </div>
                    )}
                    <div className={`grid w-full gap-3 ${q.kind === "odd" ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2"}`}>
                        {q.choices.map((c, i) => {
                            const wrong = round.wrongPicks.includes(i);
                            const right = done && i === q.correct;
                            return (
                                <button
                                    key={i}
                                    type="button"
                                    disabled={done || wrong}
                                    onClick={() => pick(i)}
                                    aria-label={tileName(c)}
                                    className={`flex min-h-28 items-center justify-center rounded-3xl border-4 p-2 transition ${right ? "border-[#22c55e] bg-[#dcfce7]" : wrong ? "border-[#fca5a5] bg-[#fee2e2] opacity-60" : "border-[#1e293b] bg-card hover:-translate-y-0.5 hover:bg-accent"}`}
                                >
                                    <TileView tile={c} big />
                                </button>
                            );
                        })}
                    </div>
                    <div className="min-h-16 w-full text-center">
                        {round.status === "again" && <p className="text-lg font-bold text-[#b45309]">Not quite. Look at the pattern again and try once more!</p>}
                        {round.status === "right" && <p className="text-lg font-bold text-[#15803d]">{CHEERS[round.index % CHEERS.length]} {q.explain}</p>}
                        {round.status === "revealed" && <p className="text-lg font-bold text-[#b45309]">The answer was the green one. {q.explain}</p>}
                        {done && (
                            <button type="button" onClick={next} className="btn-chunky btn-chunky-primary mt-3">
                                {round.index + 1 >= round.questions.length ? "See my stars ⭐" : "Next →"}
                            </button>
                        )}
                    </div>
                </section>
            </div>
        );
    }

    // ---------- the result of a round ----------
    if (result) {
        return (
            <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-4 px-3 py-8 text-center">
                {hand}
                <p className="text-6xl" aria-hidden="true">
                    {result.stars >= 2 ? "🎉" : "👍"}
                </p>
                <h2 className="text-3xl font-extrabold">
                    {result.right} of {ROUND_LENGTH} on the first try!
                </h2>
                <p className="text-5xl" aria-label={`${result.stars} stars`}>
                    {"⭐".repeat(result.stars)}
                    <span className="opacity-25">{"⭐".repeat(3 - result.stars)}</span>
                </p>
                <p className="text-lg">{result.stars === 3 ? `A perfect round! Sticker earned: ${result.level.sticker}` : "Play again for 3 stars. Look closely at the pattern before you choose."}</p>
                <div className="flex flex-wrap justify-center gap-3">
                    <button type="button" onClick={() => start(result.level)} className="btn-chunky btn-chunky-primary">
                        🔄 Play again
                    </button>
                    <button type="button" onClick={() => setResult(null)} className="btn-chunky btn-chunky-sunny">
                        🗺 All levels
                    </button>
                </div>
            </div>
        );
    }

    // ---------- the map ----------
    return (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 px-3 py-5">
            {hand}
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <h1 className="text-3xl font-extrabold">🪐 Pattern Planet</h1>
                    <p className="text-muted-foreground">Find the pattern. What comes next?</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold" aria-label={`${totalStars} stars`}>
                    ⭐ {totalStars} / {LEVELS.length * 3}
                </p>
                <button type="button" onClick={() => setProgress((p) => ({ ...p, sound: !p.sound }))} aria-pressed={progress.sound} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    {progress.sound ? "🔔 Sounds on" : "🔕 Sounds off"}
                </button>
                <button type="button" onClick={() => setProgress((p) => ({ ...p, read: !p.read }))} aria-pressed={progress.read} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    {progress.read ? "🗣 Reading aloud" : "🤐 Not reading"}
                </button>
            </header>
            {WORLDS.map((w) => (
                <section key={w.id} className="rounded-3xl border-4 border-[#1e293b] p-4" style={{ background: w.color }}>
                    <h2 className="text-xl font-extrabold">
                        {w.icon} {w.title}
                    </h2>
                    <p className="mb-3 text-sm">{w.blurb}</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                        {w.levels.map((l) => {
                            const s = progress.stars[l.id] ?? 0;
                            return (
                                <button key={l.id} type="button" onClick={() => start(l)} className="flex items-center gap-3 rounded-2xl border-4 border-[#1e293b] bg-white px-4 py-3 text-left transition hover:-translate-y-0.5">
                                    <span className="text-3xl" aria-hidden="true">
                                        {s === 3 ? l.sticker : "▶️"}
                                    </span>
                                    <span className="flex-1 font-bold">{l.title}</span>
                                    <span aria-label={`${s} of 3 stars`}>
                                        {"⭐".repeat(s)}
                                        <span className="opacity-25">{"⭐".repeat(3 - s)}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </section>
            ))}
        </div>
    );
}
