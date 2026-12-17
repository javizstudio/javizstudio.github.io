"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ROUND, check, makeRound, starsFor, targetSeconds } from "../../math-tricks/grade";
import type { Level, TrickDef } from "../../math-tricks/util";
import { StepList } from "./WorkedExample";

export type DrillResult = { correct: number; seconds: number; stars: number; bestStreak: number };
type Phase = "asking" | "right" | "wrong";

const DECIMAL_TRICKS = new Set(["div5", "pct-build"]);

/** One timed round of ten questions with a number pad. */
export default function Drill({ trick, level, seed, startMs, onFinish, onExit }: { trick: TrickDef; level: Level; seed: number; startMs: number; onFinish: (r: DrillResult) => void; onExit: () => void }) {
    const questions = useMemo(() => makeRound(trick, level, seed), [trick, level, seed]);
    const [i, setI] = useState(0);
    const [typed, setTyped] = useState("");
    const [phase, setPhase] = useState<Phase>("asking");
    const [correct, setCorrect] = useState(0);
    const [streak, setStreak] = useState(0);
    const [bestStreak, setBestStreak] = useState(0);
    const [acc, setAcc] = useState(0);
    const [seg, setSeg] = useState<number | null>(startMs);
    const [now, setNow] = useState(startMs);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const q = questions[i];
    const target = targetSeconds(trick.pace, level);
    const elapsed = acc + (seg !== null ? Math.max(0, now - seg) : 0);

    useEffect(() => {
        if (seg === null) return;
        const id = setInterval(() => setNow(Date.now()), 200);
        return () => clearInterval(id);
    }, [seg]);
    useEffect(
        () => () => {
            if (timer.current) clearTimeout(timer.current);
        },
        [],
    );

    const advance = (finalCorrect: number, finalBest: number, totalMs: number) => {
        if (i + 1 >= questions.length) {
            const seconds = Math.round(totalMs / 100) / 10;
            onFinish({ correct: finalCorrect, seconds, stars: starsFor(finalCorrect, seconds, target), bestStreak: finalBest });
            return;
        }
        setI(i + 1);
        setTyped("");
        setPhase("asking");
        if (seg === null) {
            const t = Date.now();
            setNow(t);
            setSeg(t);
        }
    };

    const submit = (value: string) => {
        if (phase !== "asking" || value.trim() === "") return;
        const t = Date.now();
        if (check(q, value)) {
            const s = streak + 1;
            const best = Math.max(bestStreak, s);
            setStreak(s);
            setBestStreak(best);
            setCorrect(correct + 1);
            setPhase("right");
            const total = acc + (seg !== null ? t - seg : 0);
            timer.current = setTimeout(() => advance(correct + 1, best, total), 450);
        } else {
            setStreak(0);
            setPhase("wrong");
            if (seg !== null) setAcc(acc + (t - seg));
            setSeg(null);
        }
    };
    const next = () => {
        if (phase === "wrong") advance(correct, bestStreak, acc);
    };

    const onKey = useEffectEvent((e: KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (phase === "wrong") {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                next();
            }
            return;
        }
        if (phase !== "asking") return;
        if (q.choices) return;
        if (/^\d$/.test(e.key)) setTyped((s) => (s.length < 9 ? s + e.key : s));
        else if (e.key === "." && DECIMAL_TRICKS.has(trick.id)) setTyped((s) => (s.includes(".") ? s : s + "."));
        else if (e.key === "Backspace") setTyped((s) => s.slice(0, -1));
        else if (e.key === "Enter") submit(typed);
    });
    useEffect(() => {
        const h = (e: KeyboardEvent) => onKey(e);
        window.addEventListener("keydown", h);
        return () => window.removeEventListener("keydown", h);
    }, []);

    const pad = ["1", "2", "3", "4", "5", "6", "7", "8", "9", DECIMAL_TRICKS.has(trick.id) ? "." : "", "0", "⌫"];
    const solved = phase === "wrong" ? trick.solve(q) : null;
    const secs = (elapsed / 1000).toFixed(1);
    const slow = elapsed / 1000 > target;

    return (
        <div className="mx-auto w-full max-w-xl">
            <div className="mb-3 flex items-center justify-between text-sm font-semibold">
                <button type="button" onClick={onExit} className="rounded-lg border border-[#475569] px-3 py-1 hover:bg-[#334155]">
                    ✕ Quit
                </button>
                <span>
                    Question {i + 1} / {ROUND}
                </span>
                <span className={slow ? "text-[#fda4af]" : "text-[#2dd4bf]"} aria-label="Time">
                    ⏱ {secs}s
                </span>
            </div>
            <div className="mb-3 h-2 overflow-hidden rounded-full bg-[#1e293b]" aria-hidden="true">
                <div className="h-full bg-[#a78bfa] transition-all" style={{ width: `${(i / ROUND) * 100}%` }} />
            </div>
            <div className="mb-2 flex justify-between text-sm text-[#94a3b8]">
                <span>🔥 Streak {streak}</span>
                <span>✅ {correct} right</span>
                <span>Target {target}s</span>
            </div>

            <div className={`rounded-2xl border-2 p-5 text-center transition ${phase === "right" ? "border-[#34d399] bg-[#064e3b]" : phase === "wrong" ? "border-[#fb7185] bg-[#4c0519]" : "border-[#334155] bg-[#1e293b]"}`}>
                <p className="text-3xl font-extrabold text-white sm:text-4xl" aria-live="polite">
                    {q.prompt}
                </p>
                {!q.choices && (
                    <p className="mt-3 min-h-12 rounded-xl bg-[#0f172a] px-3 py-2 font-mono text-3xl font-bold tracking-wider text-[#fbbf24]" aria-label="Your answer">
                        {typed || <span className="text-[#475569]">?</span>}
                    </p>
                )}
                {phase === "right" && <p className="mt-2 text-xl font-bold text-[#6ee7b7]">Yes! ✨</p>}
            </div>

            {phase === "wrong" && solved && (
                <div className="mt-3 rounded-2xl border border-[#fb7185] bg-[#1e293b] p-4">
                    <p className="text-lg font-bold text-[#fda4af]">
                        Not quite. The answer is <span className="text-white">{q.answer}</span>.
                    </p>
                    <p className="mb-2 text-sm text-[#cbd5e1]">Here is the trick, step by step:</p>
                    <StepList steps={solved.steps} shown={solved.steps.length} />
                    <button type="button" autoFocus onClick={next} className="mt-3 w-full rounded-xl bg-[#7c3aed] py-3 text-lg font-bold text-white hover:bg-[#6d28d9]">
                        {i + 1 >= questions.length ? "See my stars" : "Next question"} (Enter)
                    </button>
                </div>
            )}

            {phase !== "wrong" && q.choices && (
                <div className={`mt-3 grid gap-2 ${q.choices.length > 2 ? "grid-cols-2" : "grid-cols-2"}`}>
                    {q.choices.map((c) => (
                        <button key={c} type="button" disabled={phase !== "asking"} onClick={() => submit(c)} className="rounded-xl border-2 border-[#475569] bg-[#1e293b] py-3 text-lg font-bold text-white hover:border-[#a78bfa] hover:bg-[#334155] active:scale-95 disabled:opacity-60">
                            {c}
                        </button>
                    ))}
                </div>
            )}

            {phase !== "wrong" && !q.choices && (
                <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Number pad">
                    {pad.map((k, idx) =>
                        k === "" ? (
                            <span key={idx} />
                        ) : (
                            <button
                                key={idx}
                                type="button"
                                disabled={phase !== "asking"}
                                aria-label={k === "⌫" ? "Delete" : k}
                                onClick={() => (k === "⌫" ? setTyped((s) => s.slice(0, -1)) : setTyped((s) => (k === "." ? (s.includes(".") ? s : s + ".") : s.length < 9 ? s + k : s)))}
                                className="h-14 rounded-xl border-2 border-[#475569] bg-[#1e293b] text-2xl font-bold text-white hover:bg-[#334155] active:scale-95 disabled:opacity-60"
                            >
                                {k}
                            </button>
                        ),
                    )}
                    <button type="button" disabled={phase !== "asking" || typed === ""} onClick={() => submit(typed)} className="col-span-3 h-14 rounded-xl bg-[#7c3aed] text-xl font-extrabold text-white hover:bg-[#6d28d9] active:scale-95 disabled:opacity-50">
                        Go ✓
                    </button>
                </div>
            )}
        </div>
    );
}
