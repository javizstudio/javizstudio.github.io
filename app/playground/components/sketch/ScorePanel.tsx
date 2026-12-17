"use client";

import type { Result } from "../../sketch-academy/score";
import { PASS_SCORE, starsFor } from "../../sketch-academy/score";

export default function ScorePanel({ result, best }: { result: Result; best: number }) {
    const stars = starsFor(result.score);
    return (
        <section aria-live="polite" className="card-pop flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center gap-3">
                <p className="text-3xl font-extrabold">{result.score}</p>
                <p className="text-lg font-bold">{result.verdict}</p>
                <p aria-label={`${stars} of 3 stars`} className="text-xl">
                    {"⭐".repeat(stars)}
                    <span className="opacity-30">{"⭐".repeat(3 - stars)}</span>
                </p>
                <p className="ml-auto text-sm text-muted-foreground">Best so far: {best}</p>
            </div>
            <ul className="flex flex-col gap-2">
                {result.parts.map((p) => (
                    <li key={p.label} className="text-sm">
                        <div className="flex items-center gap-2">
                            <span className="w-48 shrink-0 font-semibold">{p.label}</span>
                            <div className="h-3 flex-1 overflow-hidden rounded-full bg-[#e2e8f0]" role="presentation">
                                <div className={`h-full ${p.score >= 75 ? "bg-[#16a34a]" : p.score >= PASS_SCORE ? "bg-[#f59e0b]" : "bg-[#ef4444]"}`} style={{ width: `${p.score}%` }} />
                            </div>
                            <span className="w-8 text-right tabular-nums">{p.score}</span>
                        </div>
                        {p.note && <p className="ml-0 text-xs text-muted-foreground sm:ml-[3.25rem]">{p.note}</p>}
                    </li>
                ))}
            </ul>
            <p className="text-xs text-muted-foreground">These scores measure one skill at a time (accuracy, value, convergence). They say nothing about whether your drawing is good art.</p>
        </section>
    );
}
