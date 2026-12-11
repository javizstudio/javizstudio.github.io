"use client";

import { useState } from "react";
import type { Figure } from "../../dino-dig/levels";
import { hashId, shuffled, starsFor } from "../../dino-dig/play";
import { play } from "../../dino-dig/sound";
import FigureView from "./Figures";

export default function Quiz({ id, question, options, answer, figure, sound, onSolved, label = "Continue" }: { id: string; question: string; options: string[]; answer: number; figure?: Figure; sound: boolean; onSolved: (stars: number) => void; label?: string }) {
    const [wrong, setWrong] = useState<number[]>([]);
    const [right, setRight] = useState(false);
    const order = shuffled(options.length, hashId(id));
    return (
        <div className="flex flex-col gap-3">
            {figure && <FigureView figure={figure} />}
            <p className="text-lg font-bold">{question}</p>
            <div className="flex flex-col gap-2">
                {order.map((i) => {
                    const bad = wrong.includes(i);
                    const good = right && i === answer;
                    return (
                        <button
                            key={i}
                            type="button"
                            disabled={right || bad}
                            onClick={() => {
                                if (i === answer) {
                                    play("good", sound);
                                    setRight(true);
                                } else {
                                    play("oops", sound);
                                    setWrong((w) => [...w, i]);
                                }
                            }}
                            className={`rounded-xl border-2 px-4 py-3 text-left text-base font-semibold ${good ? "border-[#16a34a] bg-[#dcfce7]" : bad ? "border-[#fca5a5] bg-[#fee2e2] line-through opacity-70" : "border-border bg-card hover:bg-accent"}`}
                        >
                            {options[i]}
                        </button>
                    );
                })}
            </div>
            {wrong.length > 0 && !right && (
                <p role="status" className="rounded-xl bg-[#fee2e2] px-3 py-2 font-semibold text-[#7f1d1d]">
                    Not quite. Try another answer.
                </p>
            )}
            {right && (
                <button type="button" onClick={() => onSolved(starsFor(wrong.length))} className="rounded-xl bg-[#16a34a] px-4 py-3 text-lg font-extrabold text-white">
                    Correct! {label}
                </button>
            )}
        </div>
    );
}
