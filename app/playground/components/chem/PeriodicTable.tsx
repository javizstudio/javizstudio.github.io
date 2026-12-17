"use client";

import { CAT_COLOR, ELEMENTS, TABLE_ELEMENTS, type Category } from "../../chemistry-lab/elements";

const CELL_W = 48;
const CELL_H = 56;
const LEFT = 6;
const TOP = 22;

export const CATEGORIES = Object.keys(CAT_COLOR) as Category[];

/** Elements 1 to 36 in their real places. With `extra`, a few famous heavier elements show in rows 5 and 6. */
export function PeriodicTable({ extra = false, picked, onTap }: { extra?: boolean; picked: number[]; onTap?: (z: number) => void }) {
    const list = extra ? ELEMENTS : TABLE_ELEMENTS;
    const rows = extra ? 6 : 4;
    const width = LEFT * 2 + CELL_W * 18;
    const height = TOP + CELL_H * rows + 4;
    return (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[640px] touch-manipulation" role="group" aria-label="Periodic table">
            {Array.from({ length: 18 }, (_, g) => (
                <text key={g} x={LEFT + g * CELL_W + CELL_W / 2} y={15} fontSize="12" fontWeight="bold" textAnchor="middle" fill="#64748b">
                    {g + 1}
                </text>
            ))}
            {list.map((e) => {
                const x = LEFT + (e.group - 1) * CELL_W;
                const y = TOP + (e.period - 1) * CELL_H;
                const on = picked.includes(e.z);
                return (
                    <g
                        key={e.z}
                        role={onTap ? "button" : undefined}
                        tabIndex={onTap ? 0 : undefined}
                        aria-label={`${e.name}, atomic number ${e.z}`}
                        aria-pressed={onTap ? on : undefined}
                        className={onTap ? "cursor-pointer outline-none focus-visible:opacity-80" : undefined}
                        onClick={() => onTap?.(e.z)}
                        onKeyDown={(ev) => {
                            if (ev.key === "Enter" || ev.key === " ") {
                                ev.preventDefault();
                                onTap?.(e.z);
                            }
                        }}
                    >
                        <rect x={x + 2} y={y + 2} width={CELL_W - 4} height={CELL_H - 4} rx={7} fill={CAT_COLOR[e.cat]} stroke={on ? "#1e293b" : "#ffffff"} strokeWidth={on ? 4 : 1.5} />
                        {on && <rect x={x + 6} y={y + 6} width={CELL_W - 12} height={CELL_H - 12} rx={4} fill="none" stroke="#ffffff" strokeWidth={2} strokeDasharray="4 3" />}
                        <text x={x + 7} y={y + 16} fontSize="10" fontWeight="bold" fill="#1e293b">
                            {e.z}
                        </text>
                        <text x={x + CELL_W / 2} y={y + 36} fontSize="20" fontWeight="bold" textAnchor="middle" fill="#0f172a">
                            {e.sym}
                        </text>
                        <text x={x + CELL_W / 2} y={y + 49} fontSize="8.5" textAnchor="middle" fill="#1e293b">
                            {e.mass}
                        </text>
                    </g>
                );
            })}
            {[1, 2, 3, 4, 5, 6].slice(0, rows).map((p) => (
                <text key={p} x={2} y={TOP + (p - 1) * CELL_H + 30} fontSize="9" fill="#94a3b8">
                    {p}
                </text>
            ))}
        </svg>
    );
}
