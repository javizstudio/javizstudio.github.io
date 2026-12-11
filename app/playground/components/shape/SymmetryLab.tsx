"use client";

import { useState } from "react";
import { cellKey, meanPoint, type Pt } from "../../shape-builder/geometry";
import type { PlaySfx } from "./common";

/** Tap the dashed lines that are lines of symmetry. A spin slider shows how the shape turns. */
export function LinesLab({ shape, cands, on, onChange, sfx }: { shape: Pt[]; cands: number[]; on: boolean[]; onChange: (on: boolean[]) => void; sfx: PlaySfx }) {
    const c0 = meanPoint(shape);
    const centred = shape.map((p) => ({ x: p.x - c0.x, y: p.y - c0.y }));
    const radius = Math.max(...centred.map((p) => Math.hypot(p.x, p.y)));
    const s = 85 / radius;
    const C = 150;
    const q = centred.map((p) => ({ x: C + p.x * s, y: C + p.y * s }));
    return (
        <div className="flex flex-col items-center gap-2">
            <svg viewBox="0 0 300 300" className="w-full max-w-md touch-none select-none rounded-3xl border-4 border-[#1e293b] bg-white" role="group" aria-label="A shape with lines through the middle. Tap a line to mark it as a line of symmetry.">
                <polygon points={q.map((p) => `${p.x},${p.y}`).join(" ")} fill="#bfdbfe" stroke="#1d4ed8" strokeWidth={4} strokeLinejoin="round" />
                {cands.map((a, i) => {
                    const t = (a * Math.PI) / 180;
                    const dx = Math.cos(t) * 135;
                    const dy = Math.sin(t) * 135;
                    const toggle = () => {
                        onChange(on.map((v, k) => (k === i ? !v : v)));
                        sfx("ruler");
                    };
                    return (
                        <g key={a}>
                            <line x1={C - dx} y1={C - dy} x2={C + dx} y2={C + dy} stroke={on[i] ? "#16a34a" : "#64748b"} strokeWidth={on[i] ? 5 : 2.5} strokeDasharray={on[i] ? undefined : "7 6"} strokeLinecap="round" />
                            <line
                                x1={C - dx}
                                y1={C - dy}
                                x2={C + dx}
                                y2={C + dy}
                                stroke="transparent"
                                strokeWidth={22}
                                className="cursor-pointer"
                                tabIndex={0}
                                role="checkbox"
                                aria-checked={on[i]}
                                aria-label={`Line ${i + 1}, at ${a} degrees`}
                                onClick={toggle}
                                onKeyDown={(e) => {
                                    if (e.key === " " || e.key === "Enter") {
                                        e.preventDefault();
                                        toggle();
                                    }
                                }}
                            />
                        </g>
                    );
                })}
                <circle cx={C} cy={C} r={4} fill="#1e293b" />
            </svg>
            <p className="text-sm font-bold">
                Chosen: {on.filter(Boolean).length} line{on.filter(Boolean).length === 1 ? "" : "s"}
            </p>
        </div>
    );
}

/** A mirror picture: the painted half is fixed, tap squares on the other half. */
export function MirrorLab({ n, axis, fixed, cells, onChange, sfx }: { n: number; axis: "v" | "h"; fixed: string[]; cells: string[]; onChange: (c: string[]) => void; sfx: PlaySfx }) {
    const cell = 44;
    const pad = 12;
    const [hover, setHover] = useState<string | null>(null);
    const free = (x: number, y: number) => (axis === "v" ? x >= n / 2 : y >= n / 2);
    const size = n * cell + pad * 2;
    return (
        <div className="flex flex-col items-center gap-2">
            <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-md touch-none select-none rounded-3xl border-4 border-[#1e293b] bg-white" role="group" aria-label="Mirror picture. Tap squares on the empty side.">
                {Array.from({ length: n * n }, (_, i) => {
                    const x = i % n;
                    const y = Math.floor(i / n);
                    const k = cellKey(x, y);
                    const isFixed = fixed.includes(k);
                    const canTap = free(x, y);
                    const painted = cells.includes(k);
                    const toggle = () => {
                        onChange(painted ? cells.filter((c) => c !== k) : [...cells, k]);
                        sfx("snap");
                    };
                    return (
                        <rect
                            key={k}
                            x={pad + x * cell}
                            y={pad + y * cell}
                            width={cell}
                            height={cell}
                            fill={isFixed ? "#3b82f6" : painted ? "#22c55e" : canTap ? (hover === k ? "#dcfce7" : "#f8fafc") : "#f1f5f9"}
                            stroke="#cbd5e1"
                            strokeWidth={1.5}
                            className={canTap ? "cursor-pointer" : ""}
                            tabIndex={canTap ? 0 : undefined}
                            role={canTap ? "checkbox" : undefined}
                            aria-checked={canTap ? painted : undefined}
                            aria-label={canTap ? `Square ${x + 1} across, ${y + 1} down` : undefined}
                            onPointerEnter={() => canTap && setHover(k)}
                            onPointerLeave={() => setHover(null)}
                            onClick={canTap ? toggle : undefined}
                            onKeyDown={
                                canTap
                                    ? (e) => {
                                          if (e.key === " " || e.key === "Enter") {
                                              e.preventDefault();
                                              toggle();
                                          }
                                      }
                                    : undefined
                            }
                        />
                    );
                })}
                {axis === "v" ? (
                    <line x1={pad + (n / 2) * cell} y1={pad - 6} x2={pad + (n / 2) * cell} y2={pad + n * cell + 6} stroke="#dc2626" strokeWidth={4} strokeDasharray="8 5" />
                ) : (
                    <line x1={pad - 6} y1={pad + (n / 2) * cell} x2={pad + n * cell + 6} y2={pad + (n / 2) * cell} stroke="#dc2626" strokeWidth={4} strokeDasharray="8 5" />
                )}
                <text x={axis === "v" ? pad + (n / 2) * cell : pad + 4} y={axis === "v" ? size - 1 : pad + (n / 2) * cell - 5} textAnchor={axis === "v" ? "middle" : "start"} fontSize="11" fontWeight="bold" fill="#dc2626">
                    mirror
                </text>
            </svg>
            <p className="text-sm font-bold">Painted so far: {cells.length}</p>
        </div>
    );
}
