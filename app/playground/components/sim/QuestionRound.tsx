"use client";

import { useState } from "react";
import type { SimQuestion } from "./types";

const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));
const answers = (q: SimQuestion) => (Array.isArray(q.answer) ? q.answer : [q.answer]);

/**
 * A round of multiple-choice questions, one at a time, with the explanation after each answer.
 * Calls onFinish with the number right; the parent decides what passing means.
 */
export function QuestionRound({
    title,
    questions,
    pass,
    onPass,
    compact,
}: {
    title: string;
    questions: SimQuestion[];
    /** How many must be right */
    pass: number;
    onPass: (score: number) => void;
    compact?: boolean;
}) {
    const [i, setI] = useState(0);
    const [picked, setPicked] = useState<number[]>([]);
    const [locked, setLocked] = useState(false);
    const [score, setScore] = useState(0);
    const [done, setDone] = useState(false);
    const q = questions[i];
    const multi = Array.isArray(q?.answer);
    const need = answers(q ?? { answer: 0 } as SimQuestion).length;

    function choose(k: number) {
        if (locked) return;
        if (!multi) {
            setPicked([k]);
            submit([k]);
            return;
        }
        setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : p.length < need ? [...p, k] : p));
    }
    function submit(p: number[]) {
        setLocked(true);
        if (sameSet(p, answers(q))) setScore((s) => s + 1);
    }
    function next() {
        if (i + 1 >= questions.length) {
            setDone(true);
            return;
        }
        setI(i + 1);
        setPicked([]);
        setLocked(false);
    }
    function retry() {
        setI(0);
        setPicked([]);
        setLocked(false);
        setScore(0);
        setDone(false);
    }

    if (done) {
        const ok = score >= pass;
        return (
            <div className="mt-3 border-t-2 border-border pt-3">
                <p className="text-lg font-bold">
                    {ok ? "🎉" : "📚"} {score}/{questions.length} right {ok ? "" : `(you need ${pass})`}
                </p>
                {ok ? (
                    <button type="button" onClick={() => onPass(score)} className="btn-chunky btn-chunky-primary mt-3 w-full">
                        Continue →
                    </button>
                ) : (
                    <button type="button" onClick={retry} className="btn-chunky btn-chunky-sunny mt-3 w-full">
                        🔄 Try the round again
                    </button>
                )}
            </div>
        );
    }

    const correct = answers(q);
    return (
        <div className="mt-3 border-t-2 border-border pt-3">
            <p className="text-sm font-bold text-muted-foreground">
                {title} · question {i + 1}/{questions.length} · {score} right so far
            </p>
            <p className="mt-1 font-bold">
                {q.question}
                {multi && <span className="ml-1 text-primary">(Choose {need === 2 ? "TWO" : need === 3 ? "THREE" : need})</span>}
            </p>
            <div className={`mt-2 grid gap-2 ${compact ? "" : "sm:grid-cols-2"}`}>
                {q.options.map((o, k) => {
                    const sel = picked.includes(k);
                    const right = locked && correct.includes(k);
                    const wrong = locked && sel && !correct.includes(k);
                    return (
                        <button
                            key={o}
                            type="button"
                            onClick={() => choose(k)}
                            disabled={locked}
                            className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold transition-colors ${right ? "border-mint bg-mint/30" : wrong ? "border-coral bg-coral/25" : sel ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}
                        >
                            {right ? "✅ " : wrong ? "❌ " : multi ? (sel ? "☑ " : "☐ ") : ""}
                            {o}
                        </button>
                    );
                })}
            </div>
            {multi && !locked && (
                <button type="button" disabled={picked.length !== need} onClick={() => submit(picked)} className="btn-chunky btn-chunky-primary mt-3 w-full disabled:opacity-50">
                    Check my {need} answers
                </button>
            )}
            {locked && (
                <>
                    <p className="mt-3 rounded-xl bg-background px-3 py-2 text-sm">
                        {sameSet(picked, correct) ? "✅ Right. " : "❌ Not quite. "}
                        {q.why}
                    </p>
                    <button type="button" onClick={next} className="btn-chunky btn-chunky-primary mt-3 w-full">
                        {i + 1 >= questions.length ? "See my score" : "Next question →"}
                    </button>
                </>
            )}
        </div>
    );
}
