"use client";

import { useState } from "react";
import { checkLabel } from "../../how-things-work/checks";
import type { Diagram } from "../../how-things-work/types";

/** Tap the part that matches the question. Wrong parts get a cross and can be tried again. */
export default function LabelCheck({ prompt, diagram, answer, why, onPass, onWrong }: { prompt: string; diagram: Diagram; answer: string; why: string; onPass: () => void; onWrong: () => void }) {
    const [wrong, setWrong] = useState<string[]>([]);
    const [done, setDone] = useState(false);

    function pick(id: string) {
        if (done || wrong.includes(id)) return;
        if (checkLabel(answer, id)) {
            setDone(true);
            onPass();
        } else {
            setWrong((w) => [...w, id]);
            onWrong();
        }
    }

    return (
        <div>
            <p className="font-semibold">{prompt}</p>
            <svg viewBox="0 0 400 220" className="mt-3 w-full rounded-2xl border-2 border-border bg-[#0b1220]" role="group" aria-label="Diagram. Tap a part.">
                {diagram.parts.map((p) => {
                    const isRight = done && p.id === answer;
                    const isWrong = wrong.includes(p.id);
                    return (
                        <g
                            key={p.id}
                            role="button"
                            tabIndex={0}
                            aria-label={p.name}
                            onClick={() => pick(p.id)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    pick(p.id);
                                }
                            }}
                            className="cursor-pointer outline-none focus-visible:opacity-90"
                        >
                            <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={14} fill={isRight ? "#14532d" : isWrong ? "#450a0a" : "#1e293b"} stroke={isRight ? "#4ade80" : isWrong ? "#f87171" : "#475569"} strokeWidth={3} />
                            <text x={p.x + p.w / 2} y={p.y + p.h / 2 - 2} textAnchor="middle" fontSize={26}>
                                {isWrong ? "❌" : p.icon}
                            </text>
                            <text x={p.x + p.w / 2} y={p.y + p.h - 10} textAnchor="middle" fontSize={13} fill="#e2e8f0" fontWeight={600}>
                                {p.name}
                            </text>
                        </g>
                    );
                })}
            </svg>
            <p aria-live="polite" className="mt-2 text-sm font-semibold">
                {done ? `🎉 Yes! ${why}` : wrong.length ? "Not that one. Try another part." : "Tap a part."}
            </p>
        </div>
    );
}
