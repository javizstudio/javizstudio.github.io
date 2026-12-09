"use client";

import { useMemo, useState } from "react";
import { PASS, ROUND, makeRound, passed, starsFor, type Level } from "../../poker-school/levels";
import { isRight, startingAnswer, type Given, type Question } from "../../poker-school/questions";
import { chimeSound, chipSound, flipSound, softNoSound } from "../../poker-school/sound";
import { suitOf } from "../../poker-school/cards";
import { classOf } from "../../poker-school/chart";
import BankrollLab from "./BankrollLab";
import { PlayingCard, cardLabel } from "./CardView";
import ChartGrid from "./ChartGrid";

function Groups({ q }: { q: Question }) {
    if (!q.groups.length) return null;
    return (
        <div className="flex flex-wrap gap-4">
            {q.groups.map((g) => (
                <div key={g.label} className="flex flex-col gap-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</span>
                    <div className="flex gap-1">
                        {g.cards.map((c) => (
                            <PlayingCard key={c} card={c} size="md" />
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );
}

function Round({ level, seed, onFinish, onBack }: { level: Level; seed: number; onFinish: (right: number) => void; onBack: () => void }) {
    const questions = useMemo(() => makeRound(level, seed), [level, seed]);
    const [i, setI] = useState(0);
    const [given, setGiven] = useState<Given>(() => startingAnswer(questions[0]));
    const [typed, setTyped] = useState("");
    const [state, setState] = useState<"asking" | "right" | "wrong">("asking");
    const [right, setRight] = useState(0);
    const [hint, setHint] = useState(false);
    const [chart, setChart] = useState(false);
    const q = questions[i];
    const a = q.answer;

    function check(value: Given) {
        if (state !== "asking" || value === null) return;
        const ok = isRight(q, value);
        setGiven(value);
        setState(ok ? "right" : "wrong");
        if (ok) {
            setRight((n) => n + 1);
            chimeSound();
        } else softNoSound();
    }
    function next() {
        if (i + 1 >= questions.length) return onFinish(right);
        const nq = questions[i + 1];
        setI(i + 1);
        setGiven(startingAnswer(nq));
        setTyped("");
        setState("asking");
        setHint(false);
        setChart(false);
        flipSound();
    }
    const parsed = a.kind === "number" ? Number.parseFloat(typed.replace(/[%,\s]/g, "")) : NaN;
    const picked = Array.isArray(given) ? given : [];
    const bySuit = a.kind === "outs" ? [3, 2, 1, 0].map((s) => a.pool.filter((c) => suitOf(c) === s).sort((x, y) => y - x)) : [];

    return (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-3 py-5">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="text-sm font-semibold text-primary hover:underline">
                    ← Back to the map
                </button>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-3 py-0.5 text-sm font-bold">
                    Question {i + 1} of {ROUND} · {right} right
                </p>
            </div>
            <div className="card-pop flex flex-col gap-4 p-4">
                <p className="text-lg font-bold">{q.prompt}</p>
                <Groups q={q} />
                {a.kind === "choice" && (
                    <div className="grid gap-2 sm:grid-cols-2">
                        {a.options.map((o, k) => {
                            const done = state !== "asking";
                            const style = done ? (k === a.correct ? "border-[#22c55e] bg-[#22c55e]/15" : given === k ? "border-[#ef4444] bg-[#ef4444]/10" : "border-border bg-card opacity-70") : "border-border bg-card hover:bg-accent";
                            return (
                                <button key={o} type="button" disabled={done} onClick={() => check(k)} className={`rounded-xl border-2 px-3 py-2 text-left font-semibold ${style}`}>
                                    {o}
                                </button>
                            );
                        })}
                    </div>
                )}
                {a.kind === "number" && (
                    <form
                        className="flex flex-wrap items-center gap-2"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (Number.isFinite(parsed)) check(parsed);
                        }}
                    >
                        <input value={typed} onChange={(e) => setTyped(e.target.value)} disabled={state !== "asking"} inputMode="decimal" aria-label="Your answer" placeholder="Type a number" className="w-40 rounded-xl border-2 border-border bg-card px-3 py-2 text-lg font-bold" />
                        <span className="text-muted-foreground">{a.unit}</span>
                        <button type="submit" disabled={state !== "asking" || !Number.isFinite(parsed)} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground disabled:opacity-40">
                            Check
                        </button>
                    </form>
                )}
                {a.kind === "slider" && (
                    <div className="flex flex-col gap-2">
                        <input type="range" min={a.min} max={a.max} step={a.step} value={typeof given === "number" ? given : a.start} disabled={state !== "asking"} onChange={(e) => setGiven(Number(e.target.value))} aria-label="Your choice" />
                        <div className="flex items-center gap-3">
                            <span className="text-xl font-extrabold">
                                {typeof given === "number" ? given : a.start} {a.unit}
                            </span>
                            <button
                                type="button"
                                disabled={state !== "asking"}
                                onClick={() => {
                                    chipSound();
                                    check(typeof given === "number" ? given : a.start);
                                }}
                                className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground disabled:opacity-40"
                            >
                                Check
                            </button>
                        </div>
                    </div>
                )}
                {a.kind === "outs" && (
                    <div className="flex flex-col gap-2">
                        {bySuit.map((row, r) => (
                            <div key={r} className="flex flex-wrap gap-1">
                                {row.map((c) => {
                                    const sel = picked.includes(c);
                                    const done = state !== "asking";
                                    const isOut = a.correct.includes(c);
                                    return (
                                        <div key={c} className={`rounded-md ${done && isOut ? "ring-2 ring-[#22c55e]" : done && sel ? "ring-2 ring-[#ef4444]" : ""}`}>
                                            <PlayingCard
                                                card={c}
                                                size="xs"
                                                label={cardLabel(c)}
                                                selected={sel}
                                                onClick={
                                                    done
                                                        ? undefined
                                                        : () => {
                                                              chipSound();
                                                              setGiven(sel ? picked.filter((x) => x !== c) : [...picked, c]);
                                                          }
                                                }
                                            />
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                        <div className="flex items-center gap-3">
                            <span className="font-semibold">{picked.length} selected</span>
                            <button type="button" disabled={state !== "asking" || !picked.length} onClick={() => check(picked)} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground disabled:opacity-40">
                                Check
                            </button>
                        </div>
                    </div>
                )}
                {state === "asking" && (q.hint || q.chart) && (
                    <div className="flex flex-wrap gap-2 text-sm">
                        {q.hint && (
                            <button type="button" onClick={() => setHint((h) => !h)} className="rounded-lg border-2 border-border px-2 py-1 font-semibold hover:bg-accent">
                                💡 {hint ? "Hide hint" : "Hint"}
                            </button>
                        )}
                        {q.chart && (
                            <button type="button" onClick={() => setChart((h) => !h)} className="rounded-lg border-2 border-border px-2 py-1 font-semibold hover:bg-accent">
                                📋 {chart ? "Hide the chart" : "Peek at the chart"}
                            </button>
                        )}
                    </div>
                )}
                {hint && state === "asking" && <p className="rounded-lg bg-[#facc15]/15 p-2 text-sm">💡 {q.hint}</p>}
                {(chart || state !== "asking") && q.chart && <ChartGrid pos={q.chart} mark={q.groups[0] ? classOf(q.groups[0].cards[0], q.groups[0].cards[1]) : undefined} />}
                {state !== "asking" && (
                    <div className={`rounded-xl border-2 p-3 ${state === "right" ? "border-[#22c55e] bg-[#22c55e]/10" : "border-[#ef4444] bg-[#ef4444]/10"}`}>
                        <p className="font-bold">{state === "right" ? "✅ Right!" : "❌ Not quite."}</p>
                        <p className="text-sm">{q.explain}</p>
                        <button type="button" onClick={next} className="mt-2 rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground">
                            {i + 1 >= questions.length ? "Finish" : "Next question"}
                        </button>
                    </div>
                )}
            </div>
            {level.tool === "bankroll" && <BankrollLab />}
        </div>
    );
}

export default function LevelPlay({ level, hasNext, onDone, onBack, onNext }: { level: Level; hasNext: boolean; onDone: (stars: number) => void; onBack: () => void; onNext: () => void }) {
    const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
    const [stage, setStage] = useState<"lesson" | "round" | "done">("lesson");
    const [right, setRight] = useState(0);

    if (stage === "lesson")
        return (
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-3 py-5">
                <button type="button" onClick={onBack} className="self-start text-sm font-semibold text-primary hover:underline">
                    ← Back to the map
                </button>
                <div className="card-pop flex flex-col gap-3 p-4">
                    <h2 className="text-2xl font-extrabold">{level.title}</h2>
                    <ul className="list-disc space-y-2 pl-5">
                        {level.lesson.map((t) => (
                            <li key={t}>{t}</li>
                        ))}
                    </ul>
                    <p className="text-sm text-muted-foreground">
                        {ROUND} questions. Get {PASS} right to pass. Five right is three stars.
                    </p>
                    <button
                        type="button"
                        onClick={() => {
                            flipSound();
                            setStage("round");
                        }}
                        className="self-start rounded-xl bg-primary px-5 py-2 text-lg font-bold text-primary-foreground"
                    >
                        Start
                    </button>
                </div>
                {level.tool === "bankroll" && <BankrollLab />}
            </div>
        );
    if (stage === "round")
        return (
            <Round
                level={level}
                seed={seed}
                onBack={onBack}
                onFinish={(r) => {
                    setRight(r);
                    setStage("done");
                    onDone(starsFor(r));
                }}
            />
        );
    const stars = starsFor(right);
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-3 py-8">
            <div className="card-pop flex flex-col items-center gap-3 p-6 text-center">
                <p className="text-5xl" aria-label={`${stars} of 3 stars`}>
                    {"⭐".repeat(stars)}
                    <span className="opacity-30">{"⭐".repeat(3 - stars)}</span>
                </p>
                <h2 className="text-2xl font-extrabold">{passed(right) ? "Level passed!" : "Not yet. Try again!"}</h2>
                <p>
                    You got {right} of {ROUND} right.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setSeed(Math.floor(Math.random() * 2 ** 31));
                            setStage("round");
                        }}
                        className="rounded-xl border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent"
                    >
                        New round
                    </button>
                    {passed(right) && hasNext && (
                        <button type="button" onClick={onNext} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground">
                            Next level →
                        </button>
                    )}
                    <button type="button" onClick={onBack} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent">
                        Back to the map
                    </button>
                </div>
            </div>
        </div>
    );
}
