"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { choicesFor, makeRng, type Question } from "../../times-tables/facts";
import { SLOW_MS, record, type Deck } from "../../times-tables/leitner";
import { nextQuestion, solved, startRun, submit, type Level, type Run } from "../../times-tables/levels";
import { Lesson } from "./Lesson";
import { ArrayScene, RaceTrack } from "./Scenes";

export type Sfx = "right" | "wrong" | "win" | "tap";

const CHEERS = ["Great!", "Super!", "Yes!", "Nice one!", "Brilliant!", "You got it!"];
const OOPS = ["Not quite. Try another!", "Almost! Look at the dots.", "Have another go!"];
const CHOICE_COLOURS = ["bg-[#f97316] border-[#c2410c]", "bg-[#3b82f6] border-[#1d4ed8]", "bg-[#a855f7] border-[#7e22ce]", "bg-[#14b8a6] border-[#0f766e]"];

/** Wall clock in ms. Only called from effects and event handlers. */
const clock = () => Date.now();

type Current = { q: Question; choices: number[] };

export function Play({
    level,
    deck,
    seed,
    calm,
    sfx,
    onDeck,
    onFinish,
    onBack,
}: {
    level: Level;
    deck: Deck;
    seed: number;
    calm: boolean;
    sfx: (s: Sfx) => void;
    onDeck: (d: Deck) => void;
    onFinish: (run: Run, deck: Deck) => void;
    onBack: () => void;
}) {
    const [rng] = useState(() => makeRng(seed));
    const deckRef = useRef(deck);
    const shownAt = useRef(0);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [phase, setPhase] = useState<"lesson" | "quiz">(level.kind === "learn" ? "lesson" : "quiz");
    const [run, setRun] = useState<Run>(() => startRun(level));
    const [cur, setCur] = useState<Current>(() => {
        const q = nextQuestion(level, deck, rng);
        return { q, choices: choicesFor(q, rng) };
    });
    const [wrong, setWrong] = useState<number[]>([]);
    const [typed, setTyped] = useState("");
    const [locked, setLocked] = useState(false);
    const [note, setNote] = useState("");

    useEffect(() => {
        shownAt.current = clock();
        return () => {
            if (timer.current) clearTimeout(timer.current);
        };
    }, []);

    const answer = (value: number) => {
        if (locked || !Number.isFinite(value)) return;
        const res = submit(run, cur.q, value);
        if (!res.correct) {
            setRun(res.run);
            setWrong((w) => [...w, value]);
            setTyped("");
            setNote(OOPS[wrong.length % OOPS.length]);
            sfx("wrong");
            return;
        }
        const first = run.wrongNow === 0;
        const ms = calm ? null : clock() - shownAt.current;
        deckRef.current = record(deckRef.current, cur.q.id, first, ms);
        onDeck(deckRef.current);
        setRun(res.run);
        setLocked(true);
        setNote(first && ms !== null && ms <= SLOW_MS ? `⚡ ${CHEERS[res.run.done % CHEERS.length]}` : CHEERS[res.run.done % CHEERS.length]);
        sfx("right");
        timer.current = setTimeout(() => {
            if (solved(res.run)) {
                onFinish(res.run, deckRef.current);
                return;
            }
            const q = nextQuestion(level, deckRef.current, rng, cur.q.id);
            setCur({ q, choices: choicesFor(q, rng) });
            setWrong([]);
            setTyped("");
            setNote("");
            setLocked(false);
            shownAt.current = clock();
        }, 900);
    };

    const startQuiz = () => {
        shownAt.current = clock();
        setPhase("quiz");
    };

    const { q } = cur;
    const showHint = wrong.length > 0 || locked;
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-4 text-[#1e1b4b]">
            <header className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="min-h-12 rounded-2xl bg-white px-4 text-base font-extrabold text-[#5b21b6] shadow">
                    ← Map
                </button>
                <div className="min-w-0 flex-1">
                    <h1 className="truncate text-xl font-extrabold sm:text-2xl">{level.title}</h1>
                    <p className="text-sm font-semibold text-[#5b21b6]">{calm ? "Calm mode: no timer" : "Speedy mode: answer in 5 seconds for a ⚡"}</p>
                </div>
                <p className="rounded-full bg-white px-3 py-1 text-lg font-extrabold shadow">
                    {Math.min(run.done + (locked ? 0 : 1), level.length)} / {level.length}
                </p>
            </header>

            {phase === "lesson" ? (
                <Lesson table={level.tables[0]} onDone={startQuiz} />
            ) : (
                <>
                    <RaceTrack progress={run.done / level.length} />
                    <section className="rounded-3xl border-4 border-[#c4b5fd] bg-white p-4 text-center">
                        <p className="text-base font-semibold text-[#5b21b6]">{q.story}</p>
                        <p className="my-2 text-5xl font-extrabold tracking-wide sm:text-6xl" aria-live="polite">
                            {q.prompt}
                        </p>
                        {level.input === "choices" ? (
                            <div className="mx-auto mt-3 grid max-w-xl grid-cols-2 gap-3">
                                {cur.choices.map((c, i) => {
                                    const isWrong = wrong.includes(c);
                                    const isRight = locked && c === q.answer;
                                    return (
                                        <button
                                            key={c}
                                            type="button"
                                            disabled={isWrong || locked}
                                            onClick={() => answer(c)}
                                            className={`min-h-20 rounded-2xl border-b-4 text-4xl font-extrabold text-white touch-manipulation active:translate-y-0.5 active:border-b-2 ${isRight ? "bg-[#22c55e] border-[#15803d]" : CHOICE_COLOURS[i % 4]} ${isWrong ? "opacity-25" : ""}`}
                                        >
                                            {c}
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <NumberPad typed={typed} setTyped={setTyped} disabled={locked} onGo={() => typed && answer(Number(typed))} />
                        )}
                        <p className="mt-3 min-h-8 text-xl font-extrabold text-[#7c3aed]" aria-live="polite">
                            {note}
                            {!locked && wrong.length >= 3 && ` The answer is ${q.answer}.`}
                        </p>
                    </section>
                    {showHint && (
                        <section className="mx-auto w-full max-w-md rounded-3xl bg-white p-3 text-center">
                            <p className="text-sm font-bold text-[#5b21b6]">
                                {q.table} × {q.other} = {q.product}. {q.other} × {q.table} = {q.product} too.
                            </p>
                            <div className="mx-auto max-w-xs">
                                <ArrayScene rows={q.table} cols={q.other} />
                            </div>
                        </section>
                    )}
                </>
            )}
        </div>
    );
}

function NumberPad({ typed, setTyped, onGo, disabled }: { typed: string; setTyped: (s: string) => void; onGo: () => void; disabled: boolean }) {
    const onKey = useEffectEvent((e: KeyboardEvent) => {
        if (disabled) return;
        if (/^[0-9]$/.test(e.key) && typed.length < 3 && !(typed === "" && e.key === "0")) setTyped(typed + e.key);
        else if (e.key === "Backspace") setTyped(typed.slice(0, -1));
        else if (e.key === "Enter" && typed) onGo();
    });
    useEffect(() => {
        const handler = (e: KeyboardEvent) => onKey(e);
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, []);
    const key = "min-h-16 rounded-2xl border-b-4 border-[#cbd5e1] bg-[#f1f5f9] text-3xl font-extrabold touch-manipulation active:translate-y-0.5 active:border-b-2 disabled:opacity-40";
    return (
        <div className="mx-auto mt-3 max-w-xs">
            <p className="mb-2 min-h-16 rounded-2xl border-4 border-[#c4b5fd] bg-[#f5f3ff] py-2 text-5xl font-extrabold" aria-label="Your answer">
                {typed || "\u00a0"}
            </p>
            <div className="grid grid-cols-3 gap-2">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                    <button key={d} type="button" disabled={disabled} onClick={() => typed.length < 3 && setTyped(typed + d)} className={key}>
                        {d}
                    </button>
                ))}
                <button type="button" disabled={disabled} onClick={() => setTyped(typed.slice(0, -1))} aria-label="Delete" className={key}>
                    ⌫
                </button>
                <button type="button" disabled={disabled} onClick={() => typed.length < 3 && typed !== "" && setTyped(typed + "0")} className={key}>
                    0
                </button>
                <button type="button" disabled={disabled || typed === ""} onClick={onGo} className="min-h-16 rounded-2xl border-b-4 border-[#15803d] bg-[#22c55e] text-3xl font-extrabold text-white touch-manipulation disabled:opacity-40">
                    ✓
                </button>
            </div>
        </div>
    );
}
