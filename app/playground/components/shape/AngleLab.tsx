"use client";

import { useRef } from "react";
import { angleType } from "../../shape-builder/geometry";
import { svgPoint, type PlaySfx } from "./common";

const C = { x: 150, y: 150 };
const R = 118;
const rad = (d: number) => (d * Math.PI) / 180;
const pt = (deg: number, r: number) => ({ x: C.x + r * Math.cos(rad(deg)), y: C.y - r * Math.sin(rad(deg)) });
const NAMES: Record<string, string> = { zero: "no turn", acute: "acute (small)", right: "right angle", obtuse: "obtuse (wide)", straight: "straight line", reflex: "reflex (bigger than a half turn)", "full turn": "full turn" };

/** A protractor with an arm you can drag. Angles go anticlockwise from the flat arm, in steps of 5°. */
export default function AngleLab({ deg, onChange, full, sfx }: { deg: number; onChange: (d: number) => void; full: boolean; sfx: PlaySfx }) {
    const svg = useRef<SVGSVGElement>(null);
    const dragging = useRef(false);
    const max = full ? 355 : 180;
    const set = (d: number) => {
        const v = Math.max(0, Math.min(max, d));
        if (v !== deg) {
            onChange(v);
            sfx(v % 90 === 0 ? "snap" : "ruler");
        }
    };
    const fromPointer = (e: React.PointerEvent) => {
        const p = svgPoint(svg.current!, e);
        let d = (Math.atan2(-(p.y - C.y), p.x - C.x) * 180) / Math.PI;
        if (d < 0) d += 360;
        d = Math.round(d / 5) * 5;
        if (d >= 360) d = 0;
        if (!full && d > 180) d = d > 270 ? 0 : 180;
        set(d);
    };
    const end = pt(deg, R);
    const a = pt(deg, 44);
    const type = angleType(deg);
    return (
        <div className="flex flex-col items-center gap-2">
            <svg
                ref={svg}
                viewBox="0 0 300 300"
                className="w-full max-w-md touch-none select-none rounded-3xl border-4 border-[#1e293b] bg-white"
                role="group"
                aria-label={`An angle of ${deg} degrees. Drag the orange dot to change it.`}
                onPointerMove={(e) => dragging.current && fromPointer(e)}
                onPointerUp={() => (dragging.current = false)}
                onPointerCancel={() => (dragging.current = false)}
            >
                <circle cx={C.x} cy={C.y} r={R + 16} fill="#ecfeff" stroke="#67e8f9" strokeWidth={2} />
                {Array.from({ length: 36 }, (_, i) => {
                    const d = i * 10;
                    const major = d % 30 === 0;
                    if (!full && d > 180) return null;
                    const o = pt(d, R + 16);
                    const n = pt(d, R + (major ? 4 : 9));
                    const l = pt(d, R - 20);
                    return (
                        <g key={d}>
                            <line x1={o.x} y1={o.y} x2={n.x} y2={n.y} stroke="#0e7490" strokeWidth={major ? 2 : 1} />
                            {major && (
                                <text x={l.x} y={l.y + 3.5} textAnchor="middle" fontSize="10" fill="#155e75" fontWeight="bold">
                                    {d}
                                </text>
                            )}
                        </g>
                    );
                })}
                {!full && <line x1={C.x - R - 16} y1={C.y} x2={C.x + R + 16} y2={C.y} stroke="#0e7490" strokeWidth={1} />}
                <path d={`M ${C.x} ${C.y} L ${C.x + 44} ${C.y} A 44 44 0 ${deg > 180 ? 1 : 0} 0 ${a.x} ${a.y} Z`} fill="#fbbf24" fillOpacity={deg === 0 ? 0 : 0.6} />
                {deg === 90 && <path d={`M ${C.x + 16} ${C.y} V ${C.y - 16} H ${C.x}`} fill="none" stroke="#b45309" strokeWidth={2} />}
                <line x1={C.x} y1={C.y} x2={C.x + R + 10} y2={C.y} stroke="#1e293b" strokeWidth={5} strokeLinecap="round" />
                <line x1={C.x} y1={C.y} x2={end.x} y2={end.y} stroke="#1d4ed8" strokeWidth={5} strokeLinecap="round" />
                <circle cx={C.x} cy={C.y} r={5} fill="#1e293b" />
                <circle
                    cx={end.x}
                    cy={end.y}
                    r={15}
                    fill="#f97316"
                    stroke="#fff"
                    strokeWidth={3}
                    className="cursor-grab"
                    tabIndex={0}
                    role="slider"
                    aria-label="Angle arm"
                    aria-valuemin={0}
                    aria-valuemax={max}
                    aria-valuenow={deg}
                    onPointerDown={(e) => {
                        (e.target as Element).setPointerCapture?.(e.pointerId);
                        dragging.current = true;
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "ArrowRight" || e.key === "ArrowDown") {
                            e.preventDefault();
                            set(deg + (e.key === "ArrowLeft" || e.key === "ArrowDown" ? -5 : 5));
                        }
                    }}
                />
            </svg>
            <p className="text-center text-2xl font-extrabold">
                {deg}° <span className="text-base font-bold text-muted-foreground">{NAMES[type]}</span>
            </p>
            <input type="range" min={0} max={max} step={5} value={deg} onChange={(e) => set(Number(e.target.value))} className="w-full max-w-md accent-[#f97316]" aria-label="Angle in degrees" />
        </div>
    );
}
