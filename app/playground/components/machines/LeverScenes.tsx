"use client";

import { useRef } from "react";
import type { Ctl } from "../../simple-machines/game";
import { sliderValues } from "../../simple-machines/game";
import type { Level } from "../../simple-machines/levels";
import { fmtN, plankTrade, seesawNet, sideTurn, weightN, type Side } from "../../simple-machines/physics";
import { Arrow, Buddy, DragRing, H, W, clamp, keyStep, snapTo, svgClass, useDrag } from "./shared";

const PX = 62; // pixels per metre on the seesaw
const PX0 = 300;
const PY0 = 250;
const KID_COLORS = ["#f472b6", "#a78bfa", "#34d399", "#fbbf24", "#60a5fa"];

function Kid({ x, w, color, name }: { x: number; w: number; color: string; name?: string }) {
    const s = 0.6 + w / 100;
    return (
        <g transform={`translate(${x} ${PY0 - 6})`}>
            <rect x={-9 * s} y={-24 * s} width={18 * s} height={24 * s} rx={6 * s} fill={color} stroke="#1e293b" strokeWidth={2} />
            <circle cx={0} cy={-34 * s} r={11 * s} fill="#fde68a" stroke="#1e293b" strokeWidth={2} />
            <circle cx={-4 * s} cy={-35 * s} r={1.5} fill="#1e293b" />
            <circle cx={4 * s} cy={-35 * s} r={1.5} fill="#1e293b" />
            <text x={0} y={-48 * s} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b" stroke="#fff" strokeWidth={3} paintOrder="stroke">
                {name ? `${name} ` : ""}
                {w} kg
            </text>
        </g>
    );
}

type SeesawLevel = Extract<Level, { kind: "seesaw" | "pickkid" }>;

export function SeesawScene({ level, c, set, mood }: { level: SeesawLevel; c: Ctl; set: (p: Partial<Ctl>) => void; mood: "wait" | "happy" | "worried" }) {
    const left: Side[] = level.kind === "seesaw" ? level.left : [level.left];
    const right: Side = level.kind === "seesaw" ? { w: level.rightW, d: c.d } : { w: c.d, d: level.rightD };
    const net = seesawNet(left, [right]);
    const big = Math.max(sideTurn(left), sideTurn([right]));
    const angle = clamp(net / big, -1, 1) * 11;
    const values = level.kind === "seesaw" ? sliderValues(level) : [];
    const svg = useRef<SVGSVGElement>(null);
    const drag = useDrag(svg, (p) => {
        if (level.kind !== "seesaw") return;
        const a = (angle * Math.PI) / 180;
        const lx = (p.x - PX0) * Math.cos(a) + (p.y - PY0) * Math.sin(a); // undo the tilt
        set({ d: snapTo(lx / PX, values) });
    });
    const halfLen = (level.kind === "seesaw" ? level.max : 4) * PX + 20;
    const balanced = Math.abs(net) < 1e-9;
    const leftTurn = left.map((k) => `${k.w} × ${k.d}`).join(" + ");
    return (
        <svg ref={svg} {...drag.svgProps} viewBox={`0 0 ${W} ${H}`} className={svgClass} role="img" aria-label={`A seesaw. ${balanced ? "It is balanced." : net > 0 ? "The right side is down." : "The left side is down."}`}>
            <rect x={0} y={PY0 + 40} width={W} height={H - PY0 - 40} fill="#bbf7d0" />
            <polygon points={`${PX0},${PY0} ${PX0 - 34},${PY0 + 62} ${PX0 + 34},${PY0 + 62}`} fill="#94a3b8" stroke="#1e293b" strokeWidth={3} />
            <g transform={`rotate(${angle} ${PX0} ${PY0})`}>
                <rect x={PX0 - halfLen} y={PY0 - 6} width={halfLen * 2} height={12} rx={5} fill="#d97706" stroke="#78350f" strokeWidth={3} />
                {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((k) => (Math.abs(k) * PX < halfLen - 10 ? <g key={k}>
                    <line x1={PX0 + k * PX} y1={PY0 + 6} x2={PX0 + k * PX} y2={PY0 + 14} stroke="#78350f" strokeWidth={2} />
                    <text x={PX0 + k * PX} y={PY0 + 27} textAnchor="middle" fontSize="11" fill="#78350f" fontWeight="bold">{k === 0 ? "" : `${Math.abs(k)} m`}</text>
                </g> : null))}
                {left.map((k, i) => (
                    <Kid key={i} x={PX0 - k.d * PX} w={k.w} color={KID_COLORS[i % 5]} name={level.kind === "seesaw" ? level.names[i] : level.leftName} />
                ))}
                <Kid x={PX0 + right.d * PX} w={right.w} color={KID_COLORS[4]} name={level.kind === "seesaw" ? level.who : "New friend"} />
                {level.kind === "seesaw" && (
                    <g
                        tabIndex={0}
                        role="slider"
                        aria-label={`Where ${level.who} sits`}
                        aria-valuemin={level.min}
                        aria-valuemax={level.max}
                        aria-valuenow={c.d}
                        aria-valuetext={`${c.d} metres from the middle`}
                        onKeyDown={(e) => keyStep(e, level.step, (dd) => set({ d: snapTo(c.d + dd, values) }))}
                        onPointerDown={drag.grab}
                        className="cursor-grab outline-none"
                    >
                        <rect x={PX0 + right.d * PX - 26} y={PY0 - 80} width={52} height={140} fill="transparent" />
                        <DragRing cx={PX0 + right.d * PX} cy={PY0 + 46} r={13} />
                    </g>
                )}
            </g>
            <Buddy x={64} y={PY0 + 70} mood={mood} scale={0.9} />
            <text x={W / 2} y={30} textAnchor="middle" fontSize="16" fontWeight="bold" fill="#1e293b">
                Left: {leftTurn} = {Number(sideTurn(left).toFixed(2))}
            </text>
            <text x={W / 2} y={54} textAnchor="middle" fontSize="16" fontWeight="bold" fill="#1e293b">
                Right: {right.w} × {right.d} = {Number(sideTurn([right]).toFixed(2))}
            </text>
            <text x={W / 2} y={78} textAnchor="middle" fontSize="15" fontWeight="bold" fill={balanced ? "#15803d" : "#b45309"}>
                {balanced ? "Balanced!" : "weight × distance must match"}
            </text>
        </svg>
    );
}

export function FulcrumScene({ level, c, set, prog, mood }: { level: Extract<Level, { kind: "fulcrum" }>; c: Ctl; set: (p: Partial<Ctl>) => void; prog: number; mood: "wait" | "happy" | "worried" }) {
    const P = 100; // pixels per metre
    const X0 = 100;
    const Y0 = 210;
    const f = c.d;
    const t = plankTrade(level.plank, f, weightN(level.loadKg), 0.3);
    const angle = Math.min(16, (Math.atan2(0.3 * P, f * P) * 180) / Math.PI) * prog;
    const values = sliderValues(level);
    const svg = useRef<SVGSVGElement>(null);
    const drag = useDrag(svg, (p) => set({ d: snapTo((p.x - X0) / P, values) }));
    const fx = X0 + f * P;
    const rockR = 16 + level.loadKg / 6;
    return (
        <svg ref={svg} {...drag.svgProps} viewBox={`0 0 ${W} ${H}`} className={svgClass} role="img" aria-label={`A plank on a fulcrum ${f} metres from the rock. A push of ${fmtN(t.effort)} newtons lifts the rock.`}>
            <rect x={0} y={Y0 + 70} width={W} height={H} fill="#bbf7d0" />
            <g transform={`rotate(${-angle} ${fx} ${Y0})`}>
                <rect x={X0} y={Y0 - 6} width={level.plank * P} height={12} rx={5} fill="#d97706" stroke="#78350f" strokeWidth={3} />
                <g>
                    <circle cx={X0 + rockR} cy={Y0 - 6 - rockR + 2} r={rockR} fill="#94a3b8" stroke="#475569" strokeWidth={3} />
                    <text x={X0 + rockR} y={Y0 - 10 - rockR} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b">
                        {level.loadKg} kg
                    </text>
                </g>
                <Buddy x={X0 + level.plank * P - 30} y={Y0 - 22} mood={mood} scale={0.75} />
            </g>
            <polygon points={`${fx},${Y0 + 4} ${fx - 30},${Y0 + 70} ${fx + 30},${Y0 + 70}`} fill="#94a3b8" stroke="#1e293b" strokeWidth={3} />
            <g
                tabIndex={0}
                role="slider"
                aria-label="Fulcrum position"
                aria-valuemin={level.min}
                aria-valuemax={level.max}
                aria-valuenow={f}
                aria-valuetext={`${f} metres from the rock`}
                onKeyDown={(e) => keyStep(e, level.step, (dd) => set({ d: snapTo(f + dd, values) }))}
                onPointerDown={drag.grab}
                className="cursor-grab outline-none"
            >
                <rect x={fx - 40} y={Y0 + 10} width={80} height={70} fill="transparent" />
                <DragRing cx={fx} cy={Y0 + 46} r={14} />
            </g>
            <line x1={X0} y1={Y0 + 112} x2={fx} y2={Y0 + 112} stroke="#1e293b" strokeWidth={2} />
            <text x={(X0 + fx) / 2} y={Y0 + 104} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b">
                {f} m
            </text>
            <line x1={fx} y1={Y0 + 112} x2={X0 + level.plank * P} y2={Y0 + 112} stroke="#1e293b" strokeWidth={2} />
            <text x={(fx + X0 + level.plank * P) / 2} y={Y0 + 104} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b">
                {Number((level.plank - f).toFixed(2))} m
            </text>
            <Arrow x1={X0 + level.plank * P + 34} y1={Y0 - 110} x2={X0 + level.plank * P + 34} y2={Y0 - 50} color="#f97316" label={`push ${fmtN(t.effort)} N`} lx={X0 + level.plank * P + 34} ly={Y0 - 118} />
            <text x={W / 2} y={28} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#1e293b">
                push × {Number((level.plank - f).toFixed(2))} = rock {fmtN(t.load)} N × {f}
            </text>
            <text x={W / 2} y={48} textAnchor="middle" fontSize="12" fill="#475569">
                (not to scale when it moves)
            </text>
        </svg>
    );
}

const CLASS_TEXT = ["", "1: pivot in the middle", "2: load in the middle", "3: effort in the middle"];

export function SortScene({ level, c, set }: { level: Extract<Level, { kind: "sort" }>; c: Ctl; set: (p: Partial<Ctl>) => void }) {
    const rowH = 84;
    const h = level.items.length * rowH + 24;
    return (
        <svg viewBox={`0 0 ${W} ${h}`} className={svgClass} role="group" aria-label="Give each lever a class">
            {level.items.map((it, i) => {
                const y = 14 + i * rowH;
                const bx = 150;
                const bw = 220;
                const px = (v: number) => bx + (v / 10) * bw;
                const cls = c.list[i];
                return (
                    <g key={it.name}>
                        <rect x={8} y={y} width={W - 16} height={rowH - 8} rx={14} fill="#fff" stroke="#cbd5e1" strokeWidth={2} />
                        <text x={20} y={y + 30} fontSize="26">
                            {it.emoji}
                        </text>
                        <text x={20} y={y + 58} fontSize="14" fontWeight="bold" fill="#1e293b">
                            {it.name}
                        </text>
                        <rect x={bx} y={y + 34} width={bw} height={8} rx={4} fill="#d97706" stroke="#78350f" strokeWidth={2} />
                        <polygon points={`${px(it.parts.fulcrum)},${y + 44} ${px(it.parts.fulcrum) - 9},${y + 62} ${px(it.parts.fulcrum) + 9},${y + 62}`} fill="#64748b" />
                        <text x={px(it.parts.fulcrum)} y={y + 24} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#475569">
                            pivot
                        </text>
                        <rect x={px(it.parts.load) - 9} y={y + 18} width={18} height={16} rx={3} fill="#3b82f6" />
                        <text x={px(it.parts.load)} y={y + 14} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#1d4ed8">
                            load
                        </text>
                        <Arrow x1={px(it.parts.effort)} y1={y + 70} x2={px(it.parts.effort)} y2={y + 46} color="#f97316" />
                        <text x={px(it.parts.effort) + 12} y={y + 68} fontSize="12" fontWeight="bold" fill="#c2410c">
                            effort
                        </text>
                        {[1, 2, 3].map((k) => (
                            <g
                                key={k}
                                role="button"
                                tabIndex={0}
                                aria-label={`${it.name}: class ${CLASS_TEXT[k]}`}
                                aria-pressed={cls === k}
                                className="cursor-pointer outline-none"
                                onClick={() => set({ list: c.list.map((v, j) => (j === i ? k : v)) })}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        set({ list: c.list.map((v, j) => (j === i ? k : v)) });
                                    }
                                }}
                            >
                                <rect x={400 + (k - 1) * 62} y={y + 14} width={54} height={48} rx={12} fill={cls === k ? "#22c55e" : "#e2e8f0"} stroke={cls === k ? "#166534" : "#94a3b8"} strokeWidth={3} />
                                <text x={427 + (k - 1) * 62} y={y + 46} textAnchor="middle" fontSize="24" fontWeight="bold" fill={cls === k ? "#fff" : "#334155"}>
                                    {k}
                                </text>
                            </g>
                        ))}
                    </g>
                );
            })}
        </svg>
    );
}
