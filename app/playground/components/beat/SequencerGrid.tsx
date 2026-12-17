"use client";

import { useRef, useState } from "react";
import { ROWS, type Grid } from "../../beat-maker/grid";

export const LABEL_W = 96;
export const CELL = 30;
export const GAP = 4;
export const GROUP_GAP = 8;
export const HEAD_H = 34;
const ROW_H = CELL + GAP;

/** Left edge of a step. A little extra space separates the four beats. */
export const stepX = (s: number) => LABEL_W + s * (CELL + GAP) + Math.floor(s / 4) * GROUP_GAP;
export const GRID_W = stepX(15) + CELL + 6;

const COUNT = ["1", "e", "&", "a"];

/** The sequencer: one row per instrument, 16 steps across. Tap a cell to switch it on or off. */
export function SequencerGrid({ rows, grid, step, onToggle, locked = false, label = "Beat grid" }: { rows: readonly string[]; grid: Grid; step: number; onToggle: (row: number, step: number) => void; locked?: boolean; label?: string }) {
    const ref = useRef<SVGSVGElement>(null);
    const list = rows.map((id) => ROWS.findIndex((r) => r.id === id)).filter((i) => i >= 0);
    const [focus, setFocus] = useState<[number, number]>([0, 0]);
    const height = HEAD_H + list.length * ROW_H + 4;

    function move(r: number, s: number) {
        const nr = Math.min(list.length - 1, Math.max(0, r));
        const ns = Math.min(15, Math.max(0, s));
        setFocus([nr, ns]);
        ref.current?.querySelector<SVGGElement>(`[data-cell="${nr}-${ns}"]`)?.focus();
    }

    function key(e: React.KeyboardEvent, r: number, s: number) {
        const k = e.key;
        if (k === "Enter" || k === " ") {
            e.preventDefault();
            if (!locked) onToggle(list[r], s);
        } else if (k === "ArrowRight" || k === "ArrowLeft" || k === "ArrowUp" || k === "ArrowDown") {
            e.preventDefault();
            move(r + (k === "ArrowDown" ? 1 : k === "ArrowUp" ? -1 : 0), s + (k === "ArrowRight" ? 1 : k === "ArrowLeft" ? -1 : 0));
        }
    }

    return (
        <svg ref={ref} viewBox={`0 0 ${GRID_W} ${height}`} className="block w-full select-none" role="group" aria-label={label}>
            {/* playhead column */}
            {step >= 0 && <rect x={stepX(step) - 3} y={HEAD_H - 4} width={CELL + 6} height={list.length * ROW_H + 6} rx={8} fill="#fde68a" opacity={0.55} />}
            {/* beat numbers */}
            {Array.from({ length: 16 }, (_, s) => (
                <text key={s} x={stepX(s) + CELL / 2} y={s % 4 === 0 ? 22 : 20} textAnchor="middle" fontSize={s % 4 === 0 ? 18 : 11} fontWeight={s % 4 === 0 ? 800 : 500} fill={s % 4 === 0 ? "#0f172a" : "#64748b"}>
                    {s % 4 === 0 ? s / 4 + 1 : COUNT[s % 4]}
                </text>
            ))}
            {list.map((ri, r) => {
                const row = ROWS[ri];
                const y = HEAD_H + r * ROW_H;
                return (
                    <g key={row.id}>
                        <text x={4} y={y + CELL / 2 + 6} fontSize={18}>
                            {row.icon}
                        </text>
                        <text x={30} y={y + CELL / 2 + 5} fontSize={11} fontWeight={700} fill="#334155">
                            {row.label}
                        </text>
                        {Array.from({ length: 16 }, (_, s) => {
                            const on = grid[ri][s];
                            const here = s === step;
                            return (
                                <g
                                    key={s}
                                    data-cell={`${r}-${s}`}
                                    role="button"
                                    tabIndex={focus[0] === r && focus[1] === s ? 0 : -1}
                                    aria-pressed={on}
                                    aria-label={`${row.label}, step ${s + 1}`}
                                    onClick={() => {
                                        setFocus([r, s]);
                                        if (!locked) onToggle(ri, s);
                                    }}
                                    onKeyDown={(e) => key(e, r, s)}
                                    onFocus={() => setFocus([r, s])}
                                    className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[#0f172a] [&:focus-visible>rect]:stroke-[3]"
                                >
                                    <rect x={stepX(s)} y={y} width={CELL} height={CELL} rx={7} fill={on ? row.color : s % 8 < 4 ? "#e2e8f0" : "#cbd5e1"} stroke={on ? "#0f172a" : "#94a3b8"} strokeWidth={on ? 2 : 1} transform={on && here ? `translate(0 -2)` : undefined} />
                                    {on && <rect x={stepX(s) + 5} y={y + 4} width={CELL - 10} height={6} rx={3} fill="#fff" opacity={0.35} />}
                                </g>
                            );
                        })}
                    </g>
                );
            })}
        </svg>
    );
}
