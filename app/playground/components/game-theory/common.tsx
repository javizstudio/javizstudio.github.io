"use client";

import type { ReactNode } from "react";
import { WORLDS, type Level } from "../../game-theory/levels";

export function Stars({ n, of = 3 }: { n: number; of?: number }) {
    return (
        <span aria-label={`${n} of ${of} stars`}>
            {"⭐".repeat(n)}
            <span className="opacity-30">{"⭐".repeat(of - n)}</span>
        </span>
    );
}

export function Slider({ label, value, min, max, step, unit = "", onChange, disabled, format }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void; disabled?: boolean; format?: (v: number) => string }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between gap-2">
                <span>{label}</span>
                <span className="font-mono">
                    {format ? format(value) : Number(value.toFixed(3))}
                    {unit}
                </span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 h-8 w-full accent-[#6366f1]" />
        </label>
    );
}

/** The frame around every level: back button, story, goal, and a win card once stars are earned. */
export function LevelFrame({ level, earned, onBack, onNext, children }: { level: Level; earned: number; onBack: () => void; onNext: () => void; children: ReactNode }) {
    const world = WORLDS[level.world];
    return (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <p className="font-bold">
                    {world.icon} {level.title}
                </p>
            </div>
            <section className="card-pop p-4">
                <p className="leading-relaxed">{level.story}</p>
                <p className="mt-2 rounded-xl bg-[#6366f1]/10 px-3 py-2 text-sm font-bold">🎯 {level.goal}</p>
            </section>
            {children}
            {earned > 0 && (
                <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4 text-[#14532d]" aria-live="polite">
                    <p className="text-xl font-extrabold">
                        🎉 Solved! <Stars n={earned} />
                    </p>
                    <p className="text-sm leading-relaxed">💡 {level.tip}</p>
                    <button type="button" onClick={onNext} className="btn-chunky btn-chunky-primary self-start">
                        Next →
                    </button>
                </section>
            )}
        </div>
    );
}

export const fmt = (v: number, d = 2) => String(Number(v.toFixed(d)));
