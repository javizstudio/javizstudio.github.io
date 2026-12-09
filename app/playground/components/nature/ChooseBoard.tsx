"use client";

import type { BoardProps } from "./drag";

export default function ChooseBoard({ level, state, setState, win, onCheck, sound }: BoardProps<"choose">) {
    return (
        <div className="flex flex-col gap-3 rounded-3xl border-4 border-[#1e293b] bg-[#dcfce7] p-4">
            <svg viewBox="0 0 240 90" className="mx-auto w-full max-w-xs" role="img" aria-label="A green leaf in the sun">
                <circle cx="40" cy="40" r="20" fill="#facc15" />
                {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
                    <line key={a} x1={40 + 26 * Math.cos((a * Math.PI) / 180)} y1={40 + 26 * Math.sin((a * Math.PI) / 180)} x2={40 + 34 * Math.cos((a * Math.PI) / 180)} y2={40 + 34 * Math.sin((a * Math.PI) / 180)} stroke="#f59e0b" strokeWidth="4" strokeLinecap="round" />
                ))}
                <path d="M110 70 C120 20 190 10 215 25 C205 65 150 80 110 70 Z" fill="#22c55e" stroke="#166534" strokeWidth="3" />
                <path d="M112 70 C150 55 185 38 212 27" fill="none" stroke="#166534" strokeWidth="2.5" />
                <path d="M70 40 L100 48" stroke="#f59e0b" strokeWidth="3" strokeDasharray="5 5" strokeLinecap="round" />
            </svg>
            <p className="text-center text-lg font-extrabold">{level.question}</p>
            <div className="flex flex-col gap-2">
                {level.options.map((o, i) => {
                    const picked = state.answer === i;
                    return (
                        <button
                            key={o}
                            type="button"
                            disabled={win}
                            onClick={() => {
                                setState({ kind: "choose", answer: i });
                                sound("pop");
                                onCheck({ kind: "choose", answer: i });
                            }}
                            className={`rounded-2xl border-4 px-4 py-3 text-left font-bold ${win && picked ? "border-[#22c55e] bg-[#bbf7d0]" : picked ? "border-[#ef4444] bg-[#fee2e2]" : "border-[#e2e8f0] bg-white hover:bg-[#f0fdf4]"}`}
                        >
                            {o}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
