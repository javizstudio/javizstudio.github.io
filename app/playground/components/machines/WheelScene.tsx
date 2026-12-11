"use client";

import { useRef } from "react";
import { sliderValues, readout } from "../../simple-machines/game";
import { fmtN } from "../../simple-machines/physics";
import { Arrow, Buddy, DragRing, H, W, clamp, keyStep, snapTo, svgClass, useDrag, type SceneProps } from "./shared";

const CX = 230;
const CY = 165;

export function WheelScene({ level, c, set, prog, mood }: SceneProps<"wheel">) {
    const scale = 120 / level.max; // pixels per cm
    const R = c.d * scale;
    const r = Math.max(level.axle * scale, 8);
    const values = sliderValues(level);
    const t = readout(level, c)!;
    const svg = useRef<SVGSVGElement>(null);
    const drag = useDrag(svg, (p) => set({ d: snapTo(Math.hypot(p.x - CX, p.y - CY) / scale, values) }));
    const spin = prog * 360;
    const hx = CX + R * Math.cos(-0.8);
    const hy = CY + R * Math.sin(-0.8);
    return (
        <svg ref={svg} {...drag.svgProps} viewBox={`0 0 ${W} ${H}`} className={svgClass} role="img" aria-label={`A ${level.thing} with a wheel of radius ${c.d} centimetres on an axle of radius ${level.axle} centimetres`}>
            <circle cx={CX} cy={CY} r={R} fill="#fef3c7" stroke="#b45309" strokeWidth={5} />
            <g transform={`rotate(${spin} ${CX} ${CY})`}>
                {[0, 60, 120].map((a) => (
                    <line key={a} x1={CX + R * Math.cos((a * Math.PI) / 180)} y1={CY + R * Math.sin((a * Math.PI) / 180)} x2={CX - R * Math.cos((a * Math.PI) / 180)} y2={CY - R * Math.sin((a * Math.PI) / 180)} stroke="#b45309" strokeWidth={4} />
                ))}
                <circle cx={CX + R - 10 > r ? CX + R - 10 : CX + r + 4} cy={CY} r={4} fill="#b45309" />
            </g>
            <circle cx={CX} cy={CY} r={r} fill="#64748b" stroke="#1e293b" strokeWidth={4} />
            <circle cx={CX} cy={CY} r={Math.min(3, r / 3)} fill="#e2e8f0" />
            <line x1={CX} y1={CY} x2={CX + R * Math.cos(0.5)} y2={CY + R * Math.sin(0.5)} stroke="#1e293b" strokeWidth={2} strokeDasharray="5 4" />
            <Arrow x1={CX - r - 40} y1={CY - 6} x2={CX - r - 6} y2={CY - 6} color="#3b82f6" label={`stuck ${fmtN(level.load)} N`} lx={CX - r - 70} ly={CY - 14} anchor="middle" />
            <text x={CX} y={CY + 120 + 22} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b">
                wheel radius {Number(c.d.toFixed(1))} cm · axle radius {level.axle} cm
            </text>
            <Arrow x1={CX} y1={CY - R - 38} x2={CX + 40} y2={CY - R - 10} color="#f97316" label={`you ${fmtN(t.effort)} N`} lx={CX - 30} ly={CY - R - 30} />
            <g
                tabIndex={0}
                role="slider"
                aria-label="Wheel size"
                aria-valuemin={level.min}
                aria-valuemax={level.max}
                aria-valuenow={c.d}
                aria-valuetext={`${c.d} centimetres`}
                onKeyDown={(e) => keyStep(e, level.step, (dd) => set({ d: clamp(snapTo(c.d + dd, values), level.min, level.max) }))}
                onPointerDown={drag.grab}
                className="cursor-grab outline-none"
            >
                <circle cx={hx} cy={hy} r={26} fill="transparent" />
                <DragRing cx={hx} cy={hy} r={13} />
            </g>
            <Buddy x={500} y={250} mood={mood} />
            <text x={500} y={286} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b">
                Turn the {level.thing}!
            </text>
        </svg>
    );
}
