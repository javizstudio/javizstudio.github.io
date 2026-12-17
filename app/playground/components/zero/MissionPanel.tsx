"use client";

import type { Phase, SimWorld } from "../sim";
import type { ZeroMission } from "../../code-from-zero/missions";

/** The mission card: story, a short lesson with an example, the goal, hints one step at a time, then the quiz. */
export function MissionPanel({
    mission,
    worlds,
    step,
    total,
    phase,
    hintsShown,
    onNextHint,
    onWriteForMe,
    picked,
    onAnswer,
    onNext,
}: {
    mission: ZeroMission;
    worlds: readonly SimWorld[];
    step: number;
    total: number;
    phase: Phase;
    hintsShown: number;
    onNextHint: () => void;
    onWriteForMe: () => void;
    picked: number | null;
    onAnswer: (i: number) => void;
    onNext: () => void;
}) {
    const w = worlds[mission.world];
    const hints = mission.hints.slice(0, hintsShown);
    const more = hintsShown < mission.hints.length;
    return (
        <section className="card-pop shrink-0 p-4 lg:max-h-[58%] lg:overflow-y-auto" aria-live="polite">
            <div className="flex items-start gap-3">
                <span aria-hidden="true" className="text-3xl leading-none">
                    {mission.icon}
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-muted-foreground">
                        {w.icon} World {mission.world + 1}: {w.title} · Mission {step + 1}/{total} · {mission.title}
                    </p>
                    <p className="text-base">{mission.story}</p>
                </div>
            </div>
            <details className="mt-3 rounded-xl bg-background px-3 py-2 text-sm" open={phase === "play" && hintsShown === 0}>
                <summary className="cursor-pointer font-semibold">📖 Short lesson</summary>
                {mission.lesson.map((p, i) => (
                    <p key={i} className="mt-2">
                        {p}
                    </p>
                ))}
                <pre className="mt-2 overflow-x-auto rounded-lg bg-[#0f172a] p-2 font-mono text-[12.5px] leading-relaxed text-[#e2e8f0]">{mission.example}</pre>
            </details>
            <p className="mt-3 font-semibold">🎯 {mission.goal}</p>

            {phase === "play" && hints.length > 0 && (
                <ol className="mt-3 space-y-1 rounded-xl bg-background px-3 py-2 text-sm">
                    {hints.map((h, i) => (
                        <li key={i}>
                            💡 <strong>Hint {i + 1}:</strong> {h}
                        </li>
                    ))}
                </ol>
            )}
            {phase === "play" && (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                    {more ? (
                        <button type="button" onClick={onNextHint} className="text-sm font-semibold text-primary hover:underline">
                            💡 {hintsShown === 0 ? "Stuck? Show me a hint" : `Show hint ${hintsShown + 1} of ${mission.hints.length}`} (1 ⭐ instead of 2)
                        </button>
                    ) : (
                        <button type="button" onClick={onWriteForMe} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                            ✏ Write the code for me
                        </button>
                    )}
                </div>
            )}

            {phase === "quiz" && (
                <div className="mt-3 border-t-2 border-border pt-3">
                    <p className="font-bold">🧠 {mission.quiz.question}</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        {mission.quiz.options.map((o, i) => {
                            const right = picked !== null && i === mission.quiz.answer;
                            const wrong = picked === i && i !== mission.quiz.answer;
                            return (
                                <button
                                    key={o}
                                    type="button"
                                    onClick={() => onAnswer(i)}
                                    disabled={picked !== null}
                                    className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold transition-colors ${right ? "border-mint bg-mint/30" : wrong ? "border-coral bg-coral/25" : "border-border bg-card hover:bg-accent"}`}
                                >
                                    {right ? "✅ " : wrong ? "❌ " : ""}
                                    {o}
                                </button>
                            );
                        })}
                    </div>
                    {picked !== null && (
                        <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary mt-3 w-full">
                            {step + 1 >= total ? "🏁 Finish" : "Next mission →"}
                        </button>
                    )}
                </div>
            )}
        </section>
    );
}
