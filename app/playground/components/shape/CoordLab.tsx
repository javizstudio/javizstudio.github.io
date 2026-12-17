"use client";

import { MOVE_LABEL, samePoints, type MoveOp, type Pt } from "../../shape-builder/geometry";
import { svgPoint, type PlaySfx } from "./common";
import { useRef } from "react";

function Axes({ min, max, cell, ox, oy }: { min: number; max: number; cell: number; ox: number; oy: number }) {
    const X = (v: number) => ox + v * cell;
    const Y = (v: number) => oy - v * cell;
    const nums = Array.from({ length: max - min + 1 }, (_, i) => min + i);
    return (
        <g>
            {nums.map((v) => (
                <g key={v}>
                    <line x1={X(v)} y1={Y(min)} x2={X(v)} y2={Y(max)} stroke={v === 0 ? "#1e293b" : "#cbd5e1"} strokeWidth={v === 0 ? 2.5 : 1} />
                    <line x1={X(min)} y1={Y(v)} x2={X(max)} y2={Y(v)} stroke={v === 0 ? "#1e293b" : "#cbd5e1"} strokeWidth={v === 0 ? 2.5 : 1} />
                    {v !== 0 && (
                        <>
                            <text x={X(v)} y={Y(0) + 13} textAnchor="middle" fontSize="10" fill="#475569">{v}</text>
                            <text x={X(0) - 5} y={Y(v) + 3.5} textAnchor="end" fontSize="10" fill="#475569">{v}</text>
                        </>
                    )}
                </g>
            ))}
            <text x={X(max) + 2} y={Y(0) - 4} fontSize="12" fontWeight="bold" fill="#1e293b">x</text>
            <text x={X(0) + 5} y={Y(max) - 3} fontSize="12" fontWeight="bold" fill="#1e293b">y</text>
        </g>
    );
}

/** Tap grid points to plot them. Tap a plotted point again to take it away. */
export function PlotLab({ max, pts, onChange, sfx }: { max: number; pts: Pt[]; onChange: (p: Pt[]) => void; sfx: PlaySfx }) {
    const svg = useRef<SVGSVGElement>(null);
    const cell = 46;
    const pad = 26;
    const ox = pad;
    const oy = pad + max * cell + 8;
    const tap = (x: number, y: number) => {
        if (x < 0 || y < 0 || x > max || y > max) return;
        const has = pts.some((p) => p.x === x && p.y === y);
        onChange(has ? pts.filter((p) => !(p.x === x && p.y === y)) : [...pts, { x, y }]);
        sfx("snap");
    };
    return (
        <div className="flex flex-col items-center gap-2">
            <svg
                ref={svg}
                viewBox={`0 0 ${pad * 2 + max * cell + 10} ${pad * 2 + max * cell + 14}`}
                className="w-full max-w-md touch-none select-none rounded-3xl border-4 border-[#1e293b] bg-white"
                role="group"
                aria-label="Coordinate grid. Tap a crossing to plot a point."
                onPointerDown={(e) => {
                    const p = svgPoint(svg.current!, e);
                    tap(Math.round((p.x - ox) / cell), Math.round((oy - p.y) / cell));
                }}
            >
                <Axes min={0} max={max} cell={cell} ox={ox} oy={oy} />
                {pts.map((p, i) => (
                    <g key={i}>
                        <circle cx={ox + p.x * cell} cy={oy - p.y * cell} r={9} fill="#f97316" stroke="#fff" strokeWidth={3} />
                        <text x={ox + p.x * cell + 12} y={oy - p.y * cell - 10} fontSize="12" fontWeight="bold" fill="#9a3412" stroke="#fff" strokeWidth={3} paintOrder="stroke">
                            ({p.x}, {p.y})
                        </text>
                    </g>
                ))}
            </svg>
            <div className="flex flex-wrap items-center justify-center gap-2">
                <p className="text-sm font-bold">Plotted: {pts.length ? pts.map((p) => `(${p.x}, ${p.y})`).join("  ") : "nothing yet"}</p>
                {pts.length > 0 && (
                    <button type="button" onClick={() => onChange([])} className="rounded-full border-2 border-border bg-card px-3 py-0.5 text-xs font-bold hover:bg-accent">
                        Clear
                    </button>
                )}
            </div>
        </div>
    );
}

/** Slide, flip and turn a shape onto its ghost, one button at a time. */
export function MoveLab({ range, pts, target, ops, steps, onMove, onUndo, onReset, sfx }: { range: number; pts: Pt[]; target: Pt[]; ops: MoveOp[]; steps: MoveOp[]; onMove: (op: MoveOp) => void; onUndo: () => void; onReset: () => void; sfx: PlaySfx }) {
    const cell = 25;
    const pad = 22;
    const side = range * 2 * cell;
    const ox = pad + range * cell;
    const oy = pad + range * cell;
    const path = (p: Pt[]) => p.map((q) => `${ox + q.x * cell},${oy - q.y * cell}`).join(" ");
    const there = samePoints(pts, target);
    return (
        <div className="flex flex-col items-center gap-2">
            <svg viewBox={`0 0 ${side + pad * 2} ${side + pad * 2}`} className="w-full max-w-md select-none rounded-3xl border-4 border-[#1e293b] bg-white" role="img" aria-label="A shape and its ghost on a coordinate grid">
                <Axes min={-range} max={range} cell={cell} ox={ox} oy={oy} />
                <polygon points={path(target)} fill="#94a3b8" fillOpacity={0.3} stroke="#64748b" strokeWidth={3} strokeDasharray="6 5" strokeLinejoin="round" />
                <polygon points={path(pts)} fill={there ? "#4ade80" : "#38bdf8"} fillOpacity={0.6} stroke={there ? "#15803d" : "#0369a1"} strokeWidth={3.5} strokeLinejoin="round" />
                {pts.map((q, i) => (
                    <g key={i}>
                        <circle cx={ox + q.x * cell} cy={oy - q.y * cell} r={4} fill="#0c4a6e" />
                        <text x={ox + q.x * cell + 6} y={oy - q.y * cell - 6} fontSize="10" fontWeight="bold" fill="#0c4a6e" stroke="#fff" strokeWidth={3} paintOrder="stroke">
                            ({q.x}, {q.y})
                        </text>
                    </g>
                ))}
            </svg>
            <div className="flex max-w-md flex-wrap justify-center gap-2">
                {ops.map((op) => (
                    <button
                        key={op}
                        type="button"
                        onClick={() => {
                            onMove(op);
                            sfx(op.length === 1 ? "snap" : "ruler");
                        }}
                        className="rounded-xl border-2 border-border bg-card px-3 py-2 text-sm font-bold hover:bg-accent"
                        aria-label={MOVE_LABEL[op]}
                    >
                        {MOVE_LABEL[op]}
                    </button>
                ))}
            </div>
            <div className="flex items-center gap-2 text-sm">
                <span className="font-bold">Moves: {steps.length}</span>
                <button type="button" disabled={!steps.length} onClick={onUndo} className="rounded-full border-2 border-border bg-card px-3 py-0.5 text-xs font-bold hover:bg-accent disabled:opacity-40">
                    Undo
                </button>
                <button type="button" disabled={!steps.length} onClick={onReset} className="rounded-full border-2 border-border bg-card px-3 py-0.5 text-xs font-bold hover:bg-accent disabled:opacity-40">
                    Start again
                </button>
            </div>
        </div>
    );
}
