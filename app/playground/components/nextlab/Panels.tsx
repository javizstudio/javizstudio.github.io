"use client";

import { useEffect, useState } from "react";
import { CHEAT_SHEET, QUESTIONS } from "../../next-lab/questions";
import { QuestionRound } from "../sim";

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    return (
        <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
            <div className="card-pop my-6 w-full max-w-3xl p-5" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-2xl font-bold">{title}</h2>
                    <button type="button" onClick={onClose} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" aria-label={`Close ${title}`}>
                        ✕ Close
                    </button>
                </div>
                {children}
            </div>
        </div>
    );
}

export function CheatSheet({ onClose }: { onClose: () => void }) {
    return (
        <Modal title="📋 Cheat sheet" onClose={onClose}>
            <p className="mt-1 text-sm text-muted-foreground">React 19 and Next.js 16 (App Router). Some details are simplified in the labs.</p>
            {CHEAT_SHEET.map((s) => (
                <section key={s.title} className="mt-4">
                    <h3 className="mb-1 text-sm font-bold uppercase text-muted-foreground">
                        {s.icon} {s.title}
                    </h3>
                    <ul className="space-y-1.5">
                        {s.items.map((i) => (
                            <li key={i.code} className="rounded-xl bg-background px-3 py-2 text-sm">
                                <code className="block overflow-x-auto font-mono text-[12.5px] font-bold">{i.code}</code>
                                <span>{i.text}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </Modal>
    );
}

const ROUND = 10;

/** A practice round: ten questions picked from the bank, a different set each time. */
export function QuizPanel({ onClose }: { onClose: () => void }) {
    const [round, setRound] = useState(0);
    const start = (round * ROUND) % QUESTIONS.length;
    const questions = Array.from({ length: ROUND }, (_, i) => QUESTIONS[(start + i) % QUESTIONS.length]);
    return (
        <Modal title="🧠 Practice quiz" onClose={onClose}>
            <QuestionRound key={round} title={`Round ${round + 1}`} questions={questions} pass={7} compact onPass={() => setRound((r) => r + 1)} />
            <p className="mt-3 text-xs text-muted-foreground">Get 7 of {ROUND} to move on to the next set. {QUESTIONS.length} questions in all.</p>
        </Modal>
    );
}
