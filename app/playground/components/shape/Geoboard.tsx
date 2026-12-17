"use client";

import { useRef } from "react";
import { TRAPEZIUM_NAME, classifyQuad, classifyTriangle, dist, interiorAngles, isProperPolygon, isRight, polygonName, type Pt } from "../../shape-builder/geometry";
import { svgPoint, type PlaySfx } from "./common";

const SIZE = 8;
const STEP = 40;
const PAD = 22;
const px = (v: number) => PAD + v * STEP;
const fmt = (n: number) => String(Math.round(n * 10) / 10);

function describe(p: Pt[]): string {
    if (!isProperPolygon(p)) return "Not a shape yet. Move the dots so the sides do not cross or touch.";
    if (p.length === 3) {
        const t = classifyTriangle(p)!;
        return `A ${t.bySides} triangle${t.byAngles === "right" ? " with a right angle" : t.byAngles === "obtuse" ? " with an obtuse angle" : ""}`;
    }
    if (p.length === 4) {
        const q = classifyQuad(p);
        const label = q.best === "trapezium" ? TRAPEZIUM_NAME : q.best;
        const more = q.names.filter((n) => n !== q.best && n !== "trapezium" && n !== "kite");
        return `A ${label}${more.length ? `, which is also a ${more.join(" and a ")}` : ""}`;
    }
    return `A ${polygonName(p.length)}`;
}

/** A geoboard: drag the orange dots (they snap to the pegs) to make a shape. */
export default function Geoboard({ pts, onChange, sfx }: { pts: Pt[]; onChange: (p: Pt[]) => void; sfx: PlaySfx }) {
    const svg = useRef<SVGSVGElement>(null);
    const drag = useRef<number | null>(null);
    const move = (i: number, x: number, y: number) => {
        const nx = Math.max(0, Math.min(SIZE, x));
        const ny = Math.max(0, Math.min(SIZE, y));
        if (pts[i].x === nx && pts[i].y === ny) return;
        onChange(pts.map((p, k) => (k === i ? { x: nx, y: ny } : p)));
        sfx("snap");
    };
    const onMove = (e: React.PointerEvent) => {
        if (drag.current === null) return;
        const p = svgPoint(svg.current!, e);
        move(drag.current, Math.round((p.x - PAD) / STEP), Math.round((p.y - PAD) / STEP));
    };
    const proper = isProperPolygon(pts);
    const angles = proper ? interiorAngles(pts) : [];
    return (
        <div className="flex flex-col items-center gap-2">
            <svg
                ref={svg}
                viewBox={`0 0 ${PAD * 2 + SIZE * STEP} ${PAD * 2 + SIZE * STEP}`}
                className="w-full max-w-md touch-none select-none rounded-3xl border-4 border-[#78350f] bg-[#fef3c7]"
                role="group"
                aria-label="Geoboard. Drag the orange dots."
                onPointerMove={onMove}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
            >
                {Array.from({ length: SIZE + 1 }, (_, y) => Array.from({ length: SIZE + 1 }, (_, x) => <circle key={`${x}-${y}`} cx={px(x)} cy={px(y)} r={3} fill="#b45309" />))}
                <polygon points={pts.map((p) => `${px(p.x)},${px(p.y)}`).join(" ")} fill={proper ? "#38bdf8" : "#f87171"} fillOpacity={0.35} stroke={proper ? "#0369a1" : "#dc2626"} strokeWidth={4} strokeLinejoin="round" />
                {proper &&
                    pts.map((a, i) => {
                        const b = pts[(i + 1) % pts.length];
                        const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
                        const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
                        const mx = (a.x + b.x) / 2;
                        const my = (a.y + b.y) / 2;
                        const len = Math.hypot(mx - cx, my - cy) || 1;
                        return (
                            <text key={i} x={px(mx + ((mx - cx) / len) * 0.4)} y={px(my + ((my - cy) / len) * 0.4) + 4} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#78350f" stroke="#fef3c7" strokeWidth={3} paintOrder="stroke">
                                {fmt(dist(a, b))}
                            </text>
                        );
                    })}
                {proper &&
                    pts.map((v, i) => {
                        if (!isRight(angles[i])) return null;
                        const prev = pts[(i + pts.length - 1) % pts.length];
                        const next = pts[(i + 1) % pts.length];
                        const u = { x: (next.x - v.x) / dist(next, v), y: (next.y - v.y) / dist(next, v) };
                        const w = { x: (prev.x - v.x) / dist(prev, v), y: (prev.y - v.y) / dist(prev, v) };
                        const k = 0.62;
                        const a = { x: px(v.x + u.x * k), y: px(v.y + u.y * k) };
                        const b = { x: px(v.x + (u.x + w.x) * k), y: px(v.y + (u.y + w.y) * k) };
                        const c = { x: px(v.x + w.x * k), y: px(v.y + w.y * k) };
                        return <polyline key={i} points={`${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y}`} fill="none" stroke="#15803d" strokeWidth={3} />;
                    })}
                {pts.map((p, i) => (
                    <g key={i}>
                        <circle
                            cx={px(p.x)}
                            cy={px(p.y)}
                            r={16}
                            fill="#f97316"
                            stroke="#fff"
                            strokeWidth={3}
                            className="cursor-grab"
                            tabIndex={0}
                            role="slider"
                            aria-label={`Corner ${i + 1} at ${p.x}, ${p.y}. Use the arrow keys.`}
                            aria-valuetext={`${p.x}, ${p.y}`}
                            onPointerDown={(e) => {
                                (e.target as Element).setPointerCapture?.(e.pointerId);
                                drag.current = i;
                            }}
                            onKeyDown={(e) => {
                                const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
                                if (d[e.key]) {
                                    e.preventDefault();
                                    move(i, p.x + d[e.key][0], p.y + d[e.key][1]);
                                }
                            }}
                        />
                        <text x={px(p.x)} y={px(p.y) + 4.5} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#fff" pointerEvents="none">
                            {i + 1}
                        </text>
                    </g>
                ))}
            </svg>
            <p className="min-h-[2.5rem] text-center font-bold" aria-live="polite">
                {describe(pts)}
            </p>
            {proper && (
                <p className="text-center text-xs text-muted-foreground">
                    Angles: {angles.map((a) => `${fmt(a)}°`).join(", ")}. Green corners are right angles.
                </p>
            )}
        </div>
    );
}
