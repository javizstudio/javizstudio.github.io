"use client";

import { useState } from "react";
import type { ReadMission } from "../../game-engine-lab/types";

function CopyBlock({ title, file, code, text }: { title: string; file?: string; code?: string; text?: string }) {
    const [copied, setCopied] = useState(false);
    return (
        <div className="mt-3 rounded-2xl border-2 border-border bg-card p-3">
            <p className="font-bold">{title}</p>
            {text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}
            {code && (
                <div className="mt-2 overflow-hidden rounded-xl border border-[#334155] bg-[#0f172a] text-[#e2e8f0]">
                    <div className="flex items-center justify-between bg-[#1e293b] px-3 py-1 text-xs text-[#94a3b8]">
                        <span className="font-mono">{file ?? "file"}</span>
                        <button
                            type="button"
                            className="rounded-full border border-[#475569] px-2 py-0.5 hover:bg-[#334155]"
                            onClick={() => {
                                void navigator.clipboard?.writeText(code).then(() => {
                                    setCopied(true);
                                    setTimeout(() => setCopied(false), 1500);
                                });
                            }}
                        >
                            {copied ? "✅ Copied" : "📋 Copy"}
                        </button>
                    </div>
                    <pre className="max-h-72 overflow-auto p-3 font-mono text-[12.5px] leading-relaxed">{code}</pre>
                </div>
            )}
        </div>
    );
}

/** A reading mission: copyable files, a checklist, then the quiz. */
export default function ReadCard({
    mission,
    ticks,
    onTick,
    picked,
    onAnswer,
    onNext,
    step,
    total,
    done,
    worldLabel,
}: {
    mission: ReadMission;
    ticks: boolean[];
    onTick: (i: number) => void;
    picked: number | null;
    onAnswer: (i: number) => void;
    onNext: () => void;
    step: number;
    total: number;
    done: boolean;
    worldLabel: string;
}) {
    return (
        <section className="card-pop p-4" aria-live="polite">
            <div className="flex items-start gap-3">
                <span aria-hidden="true" className="text-3xl leading-none">
                    {mission.icon}
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-muted-foreground">
                        {worldLabel} · Mission {step + 1}/{total} · {mission.title}
                    </p>
                    <p className="text-base">{mission.story}</p>
                    <p className="mt-2 font-semibold">🎯 {mission.goal}</p>
                    <p className="mt-1 text-xs text-muted-foreground">⚠ {mission.hint}</p>
                </div>
            </div>
            {mission.blocks.map((b) => (
                <CopyBlock key={b.title} {...b} />
            ))}
            <fieldset className="mt-4 rounded-2xl border-2 border-border p-3">
                <legend className="px-2 text-sm font-bold">✅ Checklist</legend>
                {mission.checklist.map((c, i) => (
                    <label key={c} className="flex cursor-pointer items-start gap-2 py-1 text-sm">
                        <input type="checkbox" checked={ticks[i] ?? false} disabled={done} onChange={() => onTick(i)} className="mt-1 h-4 w-4" />
                        <span>{c}</span>
                    </label>
                ))}
            </fieldset>
            {done && (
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
                                    className={`rounded-xl border-2 px-3 py-2 text-left text-sm font-semibold ${right ? "border-mint bg-mint/30" : wrong ? "border-coral bg-coral/25" : "border-border bg-card hover:bg-accent"}`}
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
