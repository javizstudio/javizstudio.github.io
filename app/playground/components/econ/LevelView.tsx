"use client";

import { useMemo, useState } from "react";
import { evaluate } from "../../economy-sim/engine";
import type { Control, Controls, Level } from "../../economy-sim/levels";
import { taylorPath } from "../../economy-sim/models";
import PlotView from "./Plot";

const shown = (c: Extract<Control, { min: number }>, v: number) => `${c.prefix ?? ""}${Math.round(v * 100) / 100}${c.unit ?? ""}`;

function Sliders({ level, values, onChange, locked }: { level: Level; values: Controls; onChange: (key: string, v: number) => void; locked: boolean }) {
    const compact = level.controls.length > 4;
    return (
        <div className={compact ? "grid gap-x-4 gap-y-2 sm:grid-cols-3" : "flex flex-col gap-3"}>
            {level.controls.map((c) =>
                "options" in c ? (
                    <fieldset key={c.key} className="flex flex-col gap-2" disabled={locked}>
                        <legend className="text-sm font-bold">{c.label}</legend>
                        <div className="flex flex-wrap gap-2">
                            {c.options.map((o, i) => (
                                <label key={o} className={`cursor-pointer rounded-xl border-2 px-3 py-2 text-sm font-semibold ${values[c.key] === i ? "border-[#38bdf8] bg-[#38bdf8]/15" : "border-border bg-card hover:bg-accent"}`}>
                                    <input type="radio" name={c.key} className="sr-only" checked={values[c.key] === i} onChange={() => onChange(c.key, i)} />
                                    {o}
                                </label>
                            ))}
                        </div>
                    </fieldset>
                ) : (
                    <label key={c.key} className="flex flex-col gap-1">
                        <span className="flex items-baseline justify-between gap-2 text-sm font-bold">
                            <span>{c.label}</span>
                            <span className="font-mono text-[#0ea5e9]">{shown(c, values[c.key])}</span>
                        </span>
                        <input type="range" min={c.min} max={c.max} step={c.step} value={values[c.key]} disabled={locked} onChange={(e) => onChange(c.key, Number(e.target.value))} className="h-8 w-full cursor-pointer accent-[#0ea5e9] disabled:opacity-60" />
                    </label>
                ),
            )}
        </div>
    );
}

export default function LevelView({ level, best, hasNext, onBack, onNext, onDone }: { level: Level; best: number; hasNext: boolean; onBack: () => void; onNext: () => void; onDone: (stars: number) => void }) {
    const [values, setValues] = useState<Controls>(level.start);
    const [hint, setHint] = useState(false);
    const [tried, setTried] = useState(0);
    const [done, setDone] = useState(false);
    const [picked, setPicked] = useState<number | null>(null);
    const [quizFirstTry, setQuizFirstTry] = useState<boolean | null>(null);
    const [usedRule, setUsedRule] = useState(false);

    const result = useMemo(() => evaluate(level, values), [level, values]);
    const live = level.spec.kind !== "calc" && level.spec.kind !== "choice";
    const kindCb = level.spec.kind === "cb";
    const stars = 1 + (hint || usedRule ? 0 : 1) + (quizFirstTry ? 1 : 0);
    const quizDone = picked === level.quiz.answer;

    function change(key: string, v: number) {
        setValues((old) => ({ ...old, [key]: v }));
        setTried(0);
    }
    function check() {
        if (result.solved) {
            setDone(true);
        } else {
            setTried((n) => n + 1);
        }
    }
    function answerQuiz(i: number) {
        if (quizDone) return;
        setPicked(i);
        if (quizFirstTry === null) setQuizFirstTry(i === level.quiz.answer);
        if (i === level.quiz.answer) onDone(1 + (hint || usedRule ? 0 : 1) + (quizFirstTry === null ? 1 : 0));
    }
    function useRule() {
        if (level.spec.kind !== "cb") return;
        const path = taylorPath(level.spec.s);
        setValues(Object.fromEntries(path.map((r, t) => [`r${t}`, r])));
        setUsedRule(true);
    }

    return (
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-3 py-5">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← Map
                </button>
                <h1 className="text-lg font-extrabold">{level.title}</h1>
                <span className="ml-auto text-sm text-muted-foreground" aria-label={`Best score ${best} of 3 stars`}>
                    {"★".repeat(best)}
                    {"☆".repeat(3 - best)}
                </span>
            </div>

            <section className="card-pop flex flex-col gap-3 p-4">
                <p className="leading-relaxed">{level.story}</p>
                <ul className="rounded-xl bg-[#0f172a] p-3 font-mono text-[12.5px] leading-relaxed text-[#fde68a]">
                    {level.formulas.map((f) => (
                        <li key={f}>{f}</li>
                    ))}
                </ul>
                <p className="rounded-xl bg-[#38bdf8]/15 p-3 font-semibold">🎯 {level.goal}</p>
            </section>

            <section className="card-pop flex flex-col gap-4 p-4">
                {result.plots.map((p, i) => (
                    <PlotView key={i} plot={p} alt={`${level.title}: chart ${i + 1}`} />
                ))}
                {result.table && (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-sm">
                            <thead>
                                <tr>
                                    {result.table.head.map((h) => (
                                        <th key={h} className="border border-border px-2 py-1 text-left">
                                            {h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {result.table.rows.map((r, i) => (
                                    <tr key={i}>
                                        {r.map((c, k) => (
                                            <td key={k} className={`border border-border px-2 py-1 ${k === 0 ? "font-semibold" : "font-mono"}`}>
                                                {c}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {result.readouts.map((r) => (
                        <div key={r.label} className={`rounded-xl border-2 px-3 py-2 ${r.tone === "good" ? "border-[#22c55e] bg-[#22c55e]/10" : r.tone === "bad" ? "border-[#ef4444]/60 bg-[#ef4444]/10" : "border-border bg-card"}`}>
                            <dt className="text-xs text-muted-foreground">{r.label}</dt>
                            <dd className="font-mono text-sm font-bold">{r.value}</dd>
                        </div>
                    ))}
                </dl>
                <Sliders level={level} values={values} onChange={change} locked={done} />
                {!done && (
                    <div className="flex flex-wrap items-center gap-2">
                        <button type="button" onClick={check} className="btn-chunky btn-chunky-primary">
                            Check
                        </button>
                        {!hint && (
                            <button type="button" onClick={() => setHint(true)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                💡 Hint
                            </button>
                        )}
                        {kindCb && (
                            <button type="button" onClick={useRule} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                📐 Try the rule of thumb
                            </button>
                        )}
                        {live && result.solved && <span className="text-sm font-semibold text-[#16a34a]">Looks right. Press Check.</span>}
                        {tried > 0 && <span className="text-sm font-semibold text-[#d97706]">Not yet. Look at the goal again.</span>}
                    </div>
                )}
                {hint && !done && <p className="rounded-xl bg-[#f59e0b]/15 p-3 text-sm leading-relaxed">💡 {level.hint}</p>}
                {kindCb && <p className="text-xs text-muted-foreground">This is a teaching model with made-up numbers. Real central banks use many more signals. The rule of thumb is a simplified Taylor-style rule.</p>}
            </section>

            {done && (
                <section className="card-pop flex flex-col gap-3 p-4" aria-live="polite">
                    <p className="text-lg font-extrabold">✅ Goal reached!</p>
                    <p className="leading-relaxed">{level.learned}</p>
                    <div className="rounded-xl bg-card p-3">
                        <p className="font-bold">Quick check: {level.quiz.q}</p>
                        <div className="mt-2 grid gap-2">
                            {level.quiz.options.map((o, i) => (
                                <button key={o} type="button" disabled={quizDone} onClick={() => answerQuiz(i)} className={`rounded-xl border-2 px-3 py-2 text-left font-semibold ${quizDone && i === level.quiz.answer ? "border-[#22c55e] bg-[#22c55e]/15" : picked === i ? "border-[#ef4444]/60 bg-[#ef4444]/10" : "border-border bg-card hover:bg-accent"}`}>
                                    {o}
                                </button>
                            ))}
                        </div>
                        {picked !== null && !quizDone && <p className="mt-2 text-sm font-semibold text-[#d97706]">Not quite. Try another one.</p>}
                    </div>
                    {quizDone && (
                        <div className="flex flex-wrap items-center gap-3">
                            <p className="font-bold">
                                {"★".repeat(stars)}
                                {"☆".repeat(3 - stars)}
                            </p>
                            {hasNext ? (
                                <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary">
                                    Next level →
                                </button>
                            ) : (
                                <button type="button" onClick={onBack} className="btn-chunky btn-chunky-primary">
                                    Back to the map
                                </button>
                            )}
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}
