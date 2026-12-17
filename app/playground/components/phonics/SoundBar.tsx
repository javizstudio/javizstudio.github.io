"use client";

import { markFor } from "../../phonics-friends/engine";
import { PALETTE } from "./Art";

const cellWidth = (g: string) => Math.max(130, g.length * 64 + 50);

/**
 * The word as big letters with a coloured sound button under each sound.
 * A dot is for one letter, a line is for two or more letters that make one sound (like sh or igh).
 * The child taps the buttons from left to right.
 */
export function SoundBar({ parts, tapped, onTap }: { parts: string[]; tapped: number; onTap: (index: number) => void }) {
    const gap = 16;
    const widths = parts.map(cellWidth);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (parts.length - 1);
    const cells = parts.map((g, i) => ({ g, i, x: widths.slice(0, i).reduce((sum, w) => sum + w + gap, 0), w: widths[i] }));
    return (
        <svg viewBox={`-10 -10 ${total + 20} 230`} xmlns="http://www.w3.org/2000/svg" className="mx-auto w-full select-none" style={{ maxWidth: Math.max(340, total + 20) }} role="group" aria-label="Sound buttons">
            {cells.map(({ g, i, x: cx, w }) => {
                const color = PALETTE[i % PALETTE.length];
                const done = i < tapped;
                const next = i === tapped;
                const mark = markFor(g);
                const mid = cx + w / 2;
                return (
                    <g
                        key={i}
                        role="button"
                        tabIndex={0}
                        aria-label={`Sound ${i + 1}: ${g}`}
                        onClick={() => onTap(i)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onTap(i);
                            }
                        }}
                        style={{ cursor: "pointer", touchAction: "manipulation" }}
                    >
                        <text x={mid} y="100" textAnchor="middle" fontSize="120" fontWeight="800" fill={done ? color : "#1e1b4b"} fontFamily="system-ui, sans-serif">
                            {g}
                        </text>
                        <rect x={cx} y="128" width={w} height="84" rx="26" fill={done ? color : "#ffffff"} stroke={color} strokeWidth={next ? 8 : 5} strokeDasharray={next ? "14 8" : undefined} />
                        {mark === "dot" ? (
                            <circle cx={mid} cy="170" r="20" fill={done ? "#ffffff" : color} />
                        ) : (
                            <rect x={cx + 28} y="162" width={w - 56} height="16" rx="8" fill={done ? "#ffffff" : color} />
                        )}
                    </g>
                );
            })}
        </svg>
    );
}
