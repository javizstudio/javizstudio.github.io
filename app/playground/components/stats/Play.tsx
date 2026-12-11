"use client";

import { useMemo, useState } from "react";
import { WORLDS } from "../../stats-lab/levels";
import { check, startResponse, type Level, type Response } from "../../stats-lab/types";
import StatsChart from "./Charts";

const btn = "rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent";

function parseNumber(s: string): number | null {
    const t = s.replace(/[,%\s$]/g, "");
    if (t === "" || !/^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(t)) return null;
    return Number(t);
}

export default function Play({ level, startSeed, onDone, onBack }: { level: Level; startSeed: number; onDone: (stars: number) => void; onBack: () => void }) {
    const [seed, setSeed] = useState(startSeed);
    const task = useMemo(() => level.make(seed), [level, seed]);
    const [resp, setResp] = useState<Response>(() => startResponse(level.make(startSeed)));
    const [text, setText] = useState("");
    const [tries, setTries] = useState(0);
    const [msg, setMsg] = useState<string | null>(null);
    const [hint, setHint] = useState(false);
    const [solved, setSolved] = useState(false);
    const [quizPick, setQuizPick] = useState<number | null>(null);

    const inp = task.input;
    const chart = inp.kind === "slider" && task.chartAt && typeof resp === "number" ? task.chartAt(resp) : task.chart;

    function reroll() {
        const next = seed + 1;
        setSeed(next);
        setResp(startResponse(level.make(next)));
        setText("");
        setMsg(null);
    }
    function submit() {
        let r = resp;
        if (inp.kind === "number") {
            r = parseNumber(text);
            setResp(r);
        }
        const v = check(task, r);
        if (v.ok) {
            setSolved(true);
            setMsg(null);
        } else {
            setTries((n) => n + 1);
            setMsg(v.message);
        }
    }
    function togglePick(i: number) {
        if (solved) return;
        setMsg(null);
        setResp((p) => {
            const a = Array.isArray(p) ? p : [];
            return a.includes(i) ? a.filter((x) => x !== i) : [...a, i];
        });
    }
    const quizRight = quizPick === level.quiz.answer;
    const stars = 1 + (!hint && tries <= 2 ? 1 : 0) + (quizRight ? 1 : 0);
    const world = WORLDS[level.world];
    const picked = Array.isArray(resp) ? resp : [];

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className={btn}>
                    ← All levels
                </button>
                <p className="font-bold">
                    {world.icon} {level.title}
                </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
                <div className="flex flex-col gap-3">
                    <section className="card-pop p-3">
                        <p className="mb-2 font-semibold leading-relaxed">{task.prompt}</p>
                        <StatsChart chart={chart} picked={picked} onPick={inp.kind === "pick" && !solved ? togglePick : undefined} />
                        {task.facts.length > 0 && (
                            <ul className="mt-2 flex flex-col gap-0.5 rounded-xl bg-[#f1f5f9] px-3 py-2 text-sm text-[#0f172a]">
                                {task.facts.map((f, i) => (
                                    <li key={i}>{f}</li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="leading-relaxed">{level.story}</p>
                    </section>
                    <section className="card-pop flex flex-col gap-3 p-4">
                        {inp.kind === "number" && (
                            <form
                                className="flex items-center gap-2"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    if (!solved) submit();
                                }}
                            >
                                <input value={text} onChange={(e) => setText(e.target.value)} disabled={solved} inputMode="decimal" autoComplete="off" aria-label="Your answer" placeholder="Your answer" className="min-w-0 flex-1 rounded-xl border-2 border-border bg-white px-3 py-2 text-lg font-semibold text-[#0f172a]" />
                                {inp.unit && <span className="text-sm font-semibold text-muted-foreground">{inp.unit}</span>}
                                <button type="submit" disabled={solved} className="btn-chunky btn-chunky-primary">
                                    Check
                                </button>
                            </form>
                        )}
                        {inp.kind === "choice" && (
                            <div className="flex flex-col gap-2">
                                {inp.options.map((o, i) => (
                                    <button key={o} type="button" disabled={solved} onClick={() => setResp(i)} aria-pressed={resp === i} className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold ${resp === i ? "border-[#2563eb] bg-[#dbeafe] text-[#0f172a]" : "border-border bg-card hover:bg-accent"}`}>
                                        {o}
                                    </button>
                                ))}
                                <button type="button" disabled={solved || resp === null} onClick={submit} className="btn-chunky btn-chunky-primary">
                                    Check
                                </button>
                            </div>
                        )}
                        {inp.kind === "pick" && (
                            <>
                                <p className="text-sm">
                                    Picked: <b>{picked.length}</b>. Tap a dot again to un-pick it.
                                </p>
                                <button type="button" disabled={solved} onClick={submit} className="btn-chunky btn-chunky-primary">
                                    Check
                                </button>
                            </>
                        )}
                        {inp.kind === "slider" && (
                            <>
                                <label className="flex flex-col gap-1 text-sm font-semibold">
                                    <span>
                                        {inp.label}: <b className="text-lg">{typeof resp === "number" ? resp : inp.start}</b> {inp.unit}
                                    </span>
                                    <input type="range" min={inp.min} max={inp.max} step={inp.step} value={typeof resp === "number" ? resp : inp.start} disabled={solved} onChange={(e) => (setResp(Number(e.target.value)), setMsg(null))} className="w-full" />
                                </label>
                                <button type="button" disabled={solved} onClick={submit} className="btn-chunky btn-chunky-primary">
                                    Check
                                </button>
                            </>
                        )}
                        {msg && !solved && (
                            <p role="status" className="text-sm font-semibold text-[#b45309]">
                                🤔 {msg}
                            </p>
                        )}
                        {!solved && (
                            <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={() => setHint(true)} className={btn}>
                                    💡 Hint
                                </button>
                                <button type="button" onClick={reroll} className={btn} title="Same kind of question, different numbers">
                                    🎲 New data
                                </button>
                            </div>
                        )}
                        {hint && !solved && <p className="rounded-xl bg-[#fef9c3] p-3 text-sm text-[#422006]">💡 {level.hint}</p>}
                    </section>
                    {solved && (
                        <section className="card-pop flex flex-col gap-3 bg-[#dcfce7] p-4 text-[#052e16]">
                            <p className="text-lg font-extrabold">🎉 Right!</p>
                            <p className="text-sm leading-relaxed">{task.explain}</p>
                            <p className="text-sm leading-relaxed">
                                <b>What you learned:</b> {level.learned}
                            </p>
                            <div className="rounded-xl bg-white/70 p-3">
                                <p className="mb-2 text-sm font-bold">Quick check: {level.quiz.q}</p>
                                <div className="flex flex-col gap-1.5">
                                    {level.quiz.options.map((o, i) => {
                                        const done = quizPick !== null;
                                        const right = i === level.quiz.answer;
                                        return (
                                            <button key={o} type="button" disabled={done} onClick={() => setQuizPick(i)} className={`rounded-lg border-2 px-3 py-1.5 text-left text-sm font-semibold ${done && right ? "border-[#16a34a] bg-[#bbf7d0]" : done && quizPick === i ? "border-[#dc2626] bg-[#fecaca]" : "border-border bg-white hover:bg-[#f1f5f9]"}`}>
                                                {o}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            {quizPick !== null && (
                                <>
                                    <p className="font-bold">
                                        {"⭐".repeat(stars)}
                                        <span className="opacity-30">{"⭐".repeat(3 - stars)}</span> {quizRight ? "Nice." : "The quick check was a miss. Read \"What you learned\" again."}
                                    </p>
                                    <button type="button" onClick={() => onDone(stars)} className="btn-chunky btn-chunky-primary">
                                        Next →
                                    </button>
                                </>
                            )}
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}
