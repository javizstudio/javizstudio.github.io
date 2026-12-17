"use client";

import { useRef, useState } from "react";
import { check, makeRound, starsFor, type Level, type Question } from "../../morse-code/levels";
import type { Memory } from "../../morse-code/koch";
import { timing } from "../../morse-code/morse";
import Lamp from "./Lamp";
import TapKey from "./TapKey";
import { useMorsePlayer } from "./usePlayer";

export type RoundResult = { stars: number; correct: number; total: number; questions: Question[]; answers: string[] };

const SIGNS = (m: string) => m.replace(/\./g, "·").replace(/-/g, "−");

type Phase = "ready" | "ask" | "fb" | "end";

export default function LevelPlay({ level, seed, memory, sound, onDone, onExit, onRetry, onNext }: { level: Level; seed: number; memory: Memory; sound: boolean; onDone: (r: RoundResult) => void; onExit: () => void; onRetry: () => void; onNext?: () => void }) {
    const [questions] = useState(() => makeRound(level, seed, memory));
    const [i, setI] = useState(0);
    const [phase, setPhase] = useState<Phase>("ready");
    const [input, setInput] = useState("");
    const [answers, setAnswers] = useState<string[]>([]);
    const [ok, setOk] = useState(false);
    const [result, setResult] = useState<RoundResult | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const heard = level.mode === "listen" || level.mode === "flash";
    const { lit, playing, play } = useMorsePlayer(sound && level.mode !== "flash");
    const tm = timing(level.wpm, level.eff);
    const q = questions[i];

    const start = () => {
        setPhase("ask");
        if (heard) play(q.text, tm);
        setTimeout(() => inputRef.current?.focus(), 0);
    };

    const submit = () => {
        if (phase !== "ask") return;
        setOk(check(q, input));
        setAnswers((a) => [...a, input]);
        setPhase("fb");
    };

    const next = () => {
        if (i + 1 < questions.length) {
            setI(i + 1);
            setInput("");
            setPhase("ask");
            if (heard) play(questions[i + 1].text, tm);
            setTimeout(() => inputRef.current?.focus(), 0);
            return;
        }
        const correct = questions.filter((qq, k) => check(qq, answers[k] ?? "")).length;
        const r: RoundResult = { stars: starsFor(correct, questions.length), correct, total: questions.length, questions, answers };
        setResult(r);
        setPhase("end");
        onDone(r);
    };

    const onKey = (e: React.KeyboardEvent) => {
        if (e.key === "Enter") {
            e.preventDefault();
            if (phase === "ask") submit();
            else if (phase === "fb") next();
        }
    };

    if (phase === "end" && result) {
        return (
            <div className="card-pop mx-auto flex max-w-xl flex-col items-center gap-3 p-6 text-center">
                <p className="text-5xl" aria-label={`${result.stars} of 3 stars`}>
                    {"⭐".repeat(result.stars)}
                    <span className="opacity-25">{"⭐".repeat(3 - result.stars)}</span>
                </p>
                <h2 className="text-2xl font-extrabold">{result.stars ? "Level complete!" : "Not yet. Try again!"}</h2>
                <p className="text-muted-foreground">
                    {result.correct} of {result.total} right. {result.stars ? "" : "You need 70% to pass."}
                </p>
                {result.correct < result.total && <p className="text-sm">Letters you missed come back more often next time.</p>}
                <div className="flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={onRetry} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent">
                        Play again
                    </button>
                    {result.stars > 0 && onNext && (
                        <button type="button" onClick={onNext} className="rounded-xl bg-[#f59e0b] px-4 py-2 font-bold text-[#1c1917] hover:brightness-110">
                            Next level →
                        </button>
                    )}
                    <button type="button" onClick={onExit} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent">
                        Level map
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onExit} className="text-sm font-semibold text-primary hover:underline">
                    ← Level map
                </button>
                <h2 className="text-lg font-extrabold">
                    {level.id}. {level.title}
                </h2>
                <span className="ml-auto text-sm font-bold">
                    {phase === "ready" ? 0 : i + (phase === "fb" ? 1 : 0)} / {questions.length}
                </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#1e293b]">
                <div className="h-full bg-[#f59e0b] transition-all" style={{ width: `${((phase === "ready" ? 0 : i + (phase === "fb" ? 1 : 0)) / questions.length) * 100}%` }} />
            </div>

            {phase === "ready" ? (
                <div className="card-pop flex flex-col items-center gap-3 p-6 text-center">
                    <p className="text-muted-foreground">{level.blurb}</p>
                    <p className="text-sm">
                        {questions.length} questions · {level.wpm} wpm{level.eff ? ` (spaced out like ${level.eff} wpm)` : ""} · {level.mode === "flash" ? "sound is off, watch the light" : level.mode === "send" ? "tap with the big button or the space bar" : level.mode === "encode" ? "write dots and dashes" : level.mode === "decode" ? "read the dots and dashes" : "listen and type"}
                    </p>
                    <button type="button" onClick={start} className="rounded-2xl bg-[#f59e0b] px-8 py-3 text-xl font-extrabold text-[#1c1917] hover:brightness-110">
                        Start
                    </button>
                </div>
            ) : (
                <div className="card-pop flex flex-col gap-4 p-5">
                    {heard && (
                        <div className="flex items-center gap-4">
                            <Lamp lit={lit} />
                            <div className="flex flex-col gap-1">
                                <p className="font-semibold">{level.mode === "flash" ? "Watch the light. What did it say?" : "Listen. What did you hear?"}</p>
                                <button type="button" disabled={playing} onClick={() => play(q.text, tm)} className="w-fit rounded-xl border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent disabled:opacity-50">
                                    ▶ Play again
                                </button>
                            </div>
                        </div>
                    )}
                    {level.mode === "decode" && (
                        <div className="text-center">
                            <p className="text-sm text-muted-foreground">Read the dots and dashes</p>
                            <p className="my-2 break-words font-mono text-3xl font-bold tracking-widest text-[#b45309]">{SIGNS(q.morse)}</p>
                        </div>
                    )}
                    {level.mode === "encode" && (
                        <div className="text-center">
                            <p className="text-sm text-muted-foreground">Write this in Morse (space between letters, / between words)</p>
                            <p className="my-2 text-3xl font-extrabold">{q.text.replace(/[<>]/g, "")}</p>
                        </div>
                    )}
                    {level.mode === "send" && (
                        <div className="text-center">
                            <p className="text-sm text-muted-foreground">Tap this message</p>
                            <p className="my-2 text-3xl font-extrabold">{q.text}</p>
                        </div>
                    )}

                    {level.mode === "send" && phase === "ask" ? (
                        <TapKey key={i} startWpm={level.wpm} sound={sound} onText={setInput} height="h-32" />
                    ) : (
                        <input
                            ref={inputRef}
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={onKey}
                            disabled={phase !== "ask"}
                            autoCapitalize="characters"
                            autoComplete="off"
                            spellCheck={false}
                            aria-label={level.mode === "encode" ? "Your dots and dashes" : "Your answer"}
                            placeholder={level.mode === "encode" ? "· − · −" : "Type here"}
                            className="w-full rounded-xl border-2 border-border bg-background px-3 py-2 text-center font-mono text-2xl font-bold uppercase tracking-widest"
                        />
                    )}
                    {level.mode === "encode" && phase === "ask" && (
                        <div className="flex flex-wrap justify-center gap-2">
                            {[
                                ["·", "."],
                                ["−", "-"],
                                ["letter gap", " "],
                                ["word gap /", " / "],
                            ].map(([label, v]) => (
                                <button key={label} type="button" onClick={() => setInput((s) => s + v)} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent">
                                    {label}
                                </button>
                            ))}
                            <button type="button" onClick={() => setInput((s) => s.slice(0, -1))} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent" aria-label="Delete last sign">
                                ⌫
                            </button>
                        </div>
                    )}

                    {phase === "ask" && (
                        <button type="button" onClick={submit} className="rounded-xl bg-[#f59e0b] px-6 py-2 text-lg font-extrabold text-[#1c1917] hover:brightness-110">
                            Check
                        </button>
                    )}
                    {phase === "fb" && (
                        <div className={`rounded-xl border-2 p-3 ${ok ? "border-[#16a34a] bg-[#16a34a]/10" : "border-[#dc2626] bg-[#dc2626]/10"}`} role="status">
                            <p className="font-bold">{ok ? "✓ Correct!" : "✗ Not quite."}</p>
                            {!ok && (
                                <p className="text-sm">
                                    It was <b className="font-mono">{q.label}</b>
                                    {level.mode === "encode" && (
                                        <>
                                            {" "}
                                            = <span className="font-mono">{SIGNS(q.morse)}</span>
                                        </>
                                    )}
                                    {level.mode !== "encode" && <span className="ml-2 font-mono text-[#b45309]">{SIGNS(q.morse)}</span>}
                                </p>
                            )}
                            <button type="button" onClick={next} className="mt-2 rounded-xl bg-[#f59e0b] px-5 py-2 font-extrabold text-[#1c1917] hover:brightness-110">
                                {i + 1 < questions.length ? "Next →" : "Finish"}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
