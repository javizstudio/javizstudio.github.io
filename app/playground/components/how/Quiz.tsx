"use client";

import { useState } from "react";
import { checkQuiz, quizScore } from "../../how-things-work/checks";
import type { Question } from "../../how-things-work/types";

/** Three questions, one at a time. Tells the page how each answer went and the final score. */
export default function Quiz({ quiz, onAnswer, onDone }: { quiz: Question[]; onAnswer: (correct: boolean) => void; onDone: (score: number) => void }) {
    const [i, setI] = useState(0);
    const [picks, setPicks] = useState<(number | null)[]>(() => quiz.map(() => null));
    const q = quiz[i];
    const picked = picks[i];
    const finished = i >= quiz.length;

    function answer(k: number) {
        if (picked !== null) return;
        setPicks((cur) => cur.map((p, n) => (n === i ? k : p)));
        onAnswer(checkQuiz(q, k));
    }
    function next() {
        if (i + 1 >= quiz.length) {
            onDone(quizScore(quiz, picks));
            setI(quiz.length);
        } else setI(i + 1);
    }
    function again() {
        setPicks(quiz.map(() => null));
        setI(0);
    }

    if (finished) {
        const score = quizScore(quiz, picks);
        return (
            <div>
                <p className="text-lg font-bold">
                    {score === quiz.length ? "🌟 Perfect!" : "Good try!"} You got {score} of {quiz.length}.
                </p>
                {score < quiz.length && <p className="mt-1 text-sm text-muted-foreground">Answer all three right to earn the third star.</p>}
                <button type="button" onClick={again} className="btn-chunky btn-chunky-sunny mt-3">
                    🔄 Try the quiz again
                </button>
            </div>
        );
    }

    return (
        <div>
            <p className="text-sm font-semibold text-muted-foreground">
                Question {i + 1} of {quiz.length}
            </p>
            <p className="mt-1 text-lg font-bold">{q.question}</p>
            <div className="mt-3 grid gap-2">
                {q.options.map((o, k) => {
                    const state = picked === null ? "idle" : k === q.answer ? "right" : k === picked ? "wrong" : "off";
                    return (
                        <button
                            key={o}
                            type="button"
                            onClick={() => answer(k)}
                            disabled={picked !== null}
                            className={`rounded-2xl border-2 px-4 py-3 text-left font-semibold ${state === "right" ? "border-[#4ade80] bg-[#4ade80]/25" : state === "wrong" ? "border-[#f87171] bg-[#f87171]/25" : "border-border bg-card hover:bg-accent"} ${state === "off" ? "opacity-50" : ""}`}
                        >
                            {state === "right" ? "✅ " : state === "wrong" ? "❌ " : ""}
                            {o}
                        </button>
                    );
                })}
            </div>
            {picked !== null && (
                <div className="mt-3" aria-live="polite">
                    <p className="text-sm">{q.why}</p>
                    <button type="button" onClick={next} className="btn-chunky btn-chunky-primary mt-3">
                        {i + 1 >= quiz.length ? "See my score" : "Next question →"}
                    </button>
                </div>
            )}
        </div>
    );
}
