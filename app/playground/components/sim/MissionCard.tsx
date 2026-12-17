"use client";

import type { Phase, SimMission, SimWorld } from "./types";

/** The mission card: story, goal, a paid hint, then the quiz once the goal is met. */
export function MissionCard({
    mission,
    worlds,
    step,
    total,
    phase,
    hint,
    hintIsCommand,
    showHint,
    onShowHint,
    onUseHint,
    picked,
    onAnswer,
    onNext,
    hintAction,
}: {
    mission: SimMission;
    worlds: readonly SimWorld[];
    step: number;
    total: number;
    phase: Phase;
    hint: string;
    hintIsCommand: boolean;
    showHint: boolean;
    onShowHint: () => void;
    /** Put the hint command in the terminal */
    onUseHint: (cmd: string) => void;
    picked: number | null;
    onAnswer: (i: number) => void;
    onNext: () => void;
    /** Extra button shown with the hint, e.g. "Write the Dockerfile for me" */
    hintAction?: { label: string; onClick: () => void };
}) {
    const w = worlds[mission.world];
    return (
        <section className="card-pop shrink-0 p-4 lg:max-h-[45%] lg:overflow-y-auto" aria-live="polite">
            <div className="flex items-start gap-3">
                <span aria-hidden="true" className="text-3xl leading-none">
                    {mission.icon}
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-muted-foreground">
                        {w.icon} World {mission.world + 1}: {w.title} · Mission {step + 1}/{total} · {mission.title}
                    </p>
                    <p className="text-base">{mission.story}</p>
                    <p className="mt-2 font-semibold">🎯 {mission.goal}</p>
                </div>
            </div>

            {phase === "play" &&
                (showHint ? (
                    hintIsCommand ? (
                        <button
                            type="button"
                            onClick={() => onUseHint(hint)}
                            className="mt-3 w-full rounded-xl bg-background px-3 py-2 text-left font-mono text-sm break-all hover:bg-muted"
                            title="Tap to put this in the terminal"
                        >
                            💡 {hint}
                        </button>
                    ) : (
                        <p className="mt-3 rounded-xl bg-background px-3 py-2 text-sm">💡 {hint}</p>
                    )
                ) : null)}
            {phase === "play" && showHint && hintAction && (
                <button type="button" onClick={hintAction.onClick} className="mt-2 rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                    {hintAction.label}
                </button>
            )}
            {phase === "play" &&
                (showHint ? null : (
                    <button type="button" onClick={onShowHint} className="mt-2 text-sm font-semibold text-primary hover:underline">
                        💡 Stuck? Show me the next step (1 ⭐ instead of 2)
                    </button>
                ))}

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
