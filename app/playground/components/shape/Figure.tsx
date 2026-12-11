"use client";

import { useEffect, useRef, useState } from "react";
import { dist, interiorAngles, perimeter, pointAlong, polyCells, triangleFromAngles, type Pt } from "../../shape-builder/geometry";
import type { Figure } from "../../shape-builder/levels";
import { fitPoints, useTween } from "./common";
import SolidView from "./SolidView";

const FRAME = "w-full max-w-[17rem] rounded-2xl border-2 border-[#cbd5e1] bg-white";
const rad = (d: number) => (d * Math.PI) / 180;
const fmt = (n: number) => String(Math.round(n * 10) / 10);

function PolyFigure({ pts, corners }: { pts: Pt[]; corners: boolean }) {
    const { map } = fitPoints(pts, 240, 180, 26);
    const q = pts.map(map);
    return (
        <svg viewBox="0 0 240 180" className={FRAME} role="img" aria-label={`A shape with ${pts.length} sides`}>
            <polygon points={q.map((p) => `${p.x},${p.y}`).join(" ")} fill="#bfdbfe" stroke="#1d4ed8" strokeWidth={3} strokeLinejoin="round" />
            {corners &&
                q.map((p, i) => (
                    <g key={i}>
                        <circle cx={p.x} cy={p.y} r={7} fill="#f97316" stroke="#fff" strokeWidth={2} />
                        <text x={p.x} y={p.y + 3.5} textAnchor="middle" fontSize="9" fontWeight="bold" fill="#fff">
                            {i + 1}
                        </text>
                    </g>
                ))}
        </svg>
    );
}

function ClockFigure({ h, m }: { h: number; m: number }) {
    const c = { x: 120, y: 90 };
    const hourDeg = (h % 12) * 30 + m / 2;
    const minDeg = m * 6;
    const at = (deg: number, r: number) => ({ x: c.x + r * Math.sin(rad(deg)), y: c.y - r * Math.cos(rad(deg)) });
    const a = at(hourDeg, 40);
    const b = at(minDeg, 56);
    const r0 = 22;
    const s = at(hourDeg, r0);
    const e = at(minDeg, r0);
    const diff = (((minDeg - hourDeg) % 360) + 360) % 360;
    const sweep = diff <= 180 ? 1 : 0;
    return (
        <svg viewBox="0 0 240 180" className={FRAME} role="img" aria-label={`A clock showing ${h}:${String(m).padStart(2, "0")}`}>
            <circle cx={c.x} cy={c.y} r={72} fill="#fff" stroke="#1e293b" strokeWidth={4} />
            {Array.from({ length: 12 }, (_, i) => {
                const p = at((i + 1) * 30, 60);
                return (
                    <text key={i} x={p.x} y={p.y + 4} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#334155">
                        {i + 1}
                    </text>
                );
            })}
            <path d={`M ${c.x} ${c.y} L ${s.x} ${s.y} A ${r0} ${r0} 0 0 ${sweep} ${e.x} ${e.y} Z`} fill="#fbbf24" fillOpacity={0.55} />
            <line x1={c.x} y1={c.y} x2={a.x} y2={a.y} stroke="#1e293b" strokeWidth={5} strokeLinecap="round" />
            <line x1={c.x} y1={c.y} x2={b.x} y2={b.y} stroke="#dc2626" strokeWidth={3} strokeLinecap="round" />
            <circle cx={c.x} cy={c.y} r={4} fill="#1e293b" />
        </svg>
    );
}

function LineFigure({ known }: { known: number }) {
    const c = { x: 120, y: 120 };
    const end = { x: c.x + 85 * Math.cos(rad(known)), y: c.y - 85 * Math.sin(rad(known)) };
    const arcStart = { x: c.x + 30, y: c.y };
    const arcEnd = { x: c.x + 30 * Math.cos(rad(known)), y: c.y - 30 * Math.sin(rad(known)) };
    const mid = (a: number) => ({ x: c.x + 52 * Math.cos(rad(a)), y: c.y - 52 * Math.sin(rad(a)) + 4 });
    const k = mid(known / 2);
    const q = mid(known + (180 - known) / 2);
    return (
        <svg viewBox="0 0 240 150" className={FRAME} role="img" aria-label={`Two angles on a straight line. One is ${known} degrees.`}>
            <line x1={15} y1={c.y} x2={225} y2={c.y} stroke="#1e293b" strokeWidth={4} strokeLinecap="round" />
            <line x1={c.x} y1={c.y} x2={end.x} y2={end.y} stroke="#1d4ed8" strokeWidth={4} strokeLinecap="round" />
            <path d={`M ${c.x} ${c.y} L ${arcStart.x} ${arcStart.y} A 30 30 0 0 0 ${arcEnd.x} ${arcEnd.y} Z`} fill="#fbbf24" fillOpacity={0.6} />
            <text x={k.x} y={k.y} textAnchor="middle" fontSize="13" fontWeight="bold">
                {known}°
            </text>
            <text x={q.x} y={q.y} textAnchor="middle" fontSize="18" fontWeight="bold" fill="#dc2626">
                ?
            </text>
        </svg>
    );
}

function TurnFigure({ deg }: { deg: number }) {
    const c = { x: 120, y: 90 };
    const r = 52;
    const end = { x: c.x + r * Math.cos(rad(deg)), y: c.y - r * Math.sin(rad(deg)) };
    const names: Record<number, string> = { 90: "¼ turn", 180: "½ turn", 270: "¾ turn", 360: "full turn" };
    return (
        <svg viewBox="0 0 240 180" className={FRAME} role="img" aria-label={names[deg] ?? `${deg} degree turn`}>
            <circle cx={c.x} cy={c.y} r={r} fill="none" stroke="#cbd5e1" strokeWidth={2} strokeDasharray="4 4" />
            <path d={`M ${c.x} ${c.y} L ${c.x + r} ${c.y} A ${r} ${r} 0 ${deg > 180 ? 1 : 0} 0 ${deg >= 360 ? c.x + r - 0.01 : end.x} ${deg >= 360 ? c.y + 0.01 : end.y} Z`} fill="#fde68a" stroke="#d97706" strokeWidth={2.5} strokeLinejoin="round" />
            <line x1={c.x} y1={c.y} x2={c.x + r + 14} y2={c.y} stroke="#1e293b" strokeWidth={3} strokeLinecap="round" />
            <text x={c.x} y={c.y + r + 24} textAnchor="middle" fontSize="15" fontWeight="bold">
                {names[deg] ?? `${deg}°`}
            </text>
        </svg>
    );
}

function AngleFigure({ deg }: { deg: number }) {
    const c = { x: 120, y: 90 };
    const r = 62;
    const end = { x: c.x + r * Math.cos(rad(deg)), y: c.y - r * Math.sin(rad(deg)) };
    const a = 26;
    const ae = { x: c.x + a * Math.cos(rad(deg)), y: c.y - a * Math.sin(rad(deg)) };
    return (
        <svg viewBox="0 0 240 180" className={FRAME} role="img" aria-label={`An angle of ${deg} degrees`}>
            <path d={`M ${c.x} ${c.y} L ${c.x + a} ${c.y} A ${a} ${a} 0 ${deg > 180 ? 1 : 0} 0 ${ae.x} ${ae.y} Z`} fill="#fbbf24" fillOpacity={0.6} />
            <line x1={c.x} y1={c.y} x2={c.x + r} y2={c.y} stroke="#1e293b" strokeWidth={4} strokeLinecap="round" />
            <line x1={c.x} y1={c.y} x2={end.x} y2={end.y} stroke="#1d4ed8" strokeWidth={4} strokeLinecap="round" />
            <text x={120} y={172} textAnchor="middle" fontSize="14" fontWeight="bold">
                {deg}°
            </text>
        </svg>
    );
}

function GridPointFigure({ p, max }: { p: Pt; max: number }) {
    const cell = 28;
    const o = { x: 34, y: 150 };
    return (
        <svg viewBox="0 0 240 180" className={FRAME} role="img" aria-label="A star on a grid">
            {Array.from({ length: max + 1 }, (_, i) => (
                <g key={i}>
                    <line x1={o.x + i * cell} y1={o.y} x2={o.x + i * cell} y2={o.y - max * cell} stroke="#cbd5e1" />
                    <line x1={o.x} y1={o.y - i * cell} x2={o.x + max * cell} y2={o.y - i * cell} stroke="#cbd5e1" />
                    <text x={o.x + i * cell} y={o.y + 14} textAnchor="middle" fontSize="10" fill="#475569">{i}</text>
                    <text x={o.x - 8} y={o.y - i * cell + 3} textAnchor="end" fontSize="10" fill="#475569">{i}</text>
                </g>
            ))}
            <line x1={o.x} y1={o.y} x2={o.x + max * cell + 6} y2={o.y} stroke="#1e293b" strokeWidth={2} />
            <line x1={o.x} y1={o.y} x2={o.x} y2={o.y - max * cell - 6} stroke="#1e293b" strokeWidth={2} />
            <text x={o.x + p.x * cell} y={o.y - p.y * cell + 7} textAnchor="middle" fontSize="22">⭐</text>
        </svg>
    );
}

function AreaFigure({ poly, walk, rect }: { poly: Pt[]; walk: boolean; rect?: Pt[] }) {
    const outer = rect ?? poly;
    const { scale, map } = fitPoints(outer, 240, 180, 30);
    const [d, setD] = useState(0);
    const raf = useRef(0);
    useEffect(() => () => cancelAnimationFrame(raf.current), []);
    const total = perimeter(poly);
    const start = () => {
        cancelAnimationFrame(raf.current);
        let t0: number | null = null;
        const tick = (time: number) => {
            t0 ??= time;
            const v = Math.min(total, ((time - t0) / 1000) * 3);
            setD(v);
            if (v < total) raf.current = requestAnimationFrame(tick);
        };
        raf.current = requestAnimationFrame(tick);
    };
    const cells = polyCells(rect ?? poly);
    const q = poly.map(map);
    const showLens = walk || !!rect || poly.length === 4;
    const walker = map(pointAlong(poly, d));
    const sc = (p: Pt) => map(p);
    return (
        <div className="flex flex-col items-center gap-2">
            <svg viewBox="0 0 240 180" className={FRAME} role="img" aria-label="A shape drawn on squares">
                {cells.map((k) => {
                    const [x, y] = k.split(",").map(Number);
                    const a = sc({ x, y });
                    return <rect key={k} x={a.x} y={a.y} width={scale} height={scale} fill={rect ? "#e0f2fe" : "#bfdbfe"} stroke="#fff" strokeWidth={1.5} />;
                })}
                <polygon points={q.map((p) => `${p.x},${p.y}`).join(" ")} fill={rect ? "#60a5fa" : "none"} fillOpacity={0.7} stroke="#1d4ed8" strokeWidth={3} strokeLinejoin="round" />
                {showLens &&
                    poly.map((a, i) => {
                        const b = poly[(i + 1) % poly.length];
                        const len = dist(a, b);
                        if (rect && Math.abs(a.x - b.x) > 1e-9 && Math.abs(a.y - b.y) > 1e-9) return null;
                        const m = map({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
                        const dx = b.x - a.x;
                        const dy = b.y - a.y;
                        const nx = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : -1) : 0; // push the label out of the shape
                        const ny = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? -1 : 1) : 0;
                        return (
                            <text key={i} x={m.x + nx * 12} y={m.y + ny * 10 + 4} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#0f172a">
                                {fmt(len)}
                            </text>
                        );
                    })}
                {walk && (
                    <text x={walker.x} y={walker.y + 6} textAnchor="middle" fontSize="20">
                        🚶
                    </text>
                )}
            </svg>
            {walk && (
                <div className="flex items-center gap-3">
                    <button type="button" onClick={start} className="rounded-full border-2 border-border bg-card px-4 py-1 text-sm font-bold hover:bg-accent">
                        🚶 Walk round
                    </button>
                    <span className="text-sm font-bold">Steps: {Math.floor(d + 1e-9)}</span>
                </div>
            )}
        </div>
    );
}

function wedgePath(v: Pt, d1: number, d2: number, sweep: number, r: number) {
    const a = { x: v.x + r * Math.cos(d1), y: v.y + r * Math.sin(d1) };
    const b = { x: v.x + r * Math.cos(d2), y: v.y + r * Math.sin(d2) };
    return `M ${v.x} ${v.y} L ${a.x} ${a.y} A ${r} ${r} 0 0 ${sweep > 0 ? 1 : 0} ${b.x} ${b.y} Z`;
}

/** A paper triangle whose three corners can be torn off and laid side by side on a line. */
function TearFigure({ angles }: { angles: [number, number, number] }) {
    const { t, go } = useTween(1400);
    const tri0 = triangleFromAngles(angles[0], angles[1], angles[2]).map((p) => ({ x: p.x, y: -p.y }));
    const { map } = fitPoints(tri0, 260, 100, 14);
    const tri = tri0.map(map).map((p) => ({ x: p.x, y: p.y + 4 }));
    const r = 40;
    const P0 = { x: 130, y: 196 };
    const sigma = Math.sign((tri[1].x - tri[0].x) * (tri[2].y - tri[0].y) - (tri[1].y - tri[0].y) * (tri[2].x - tri[0].x)) || 1;
    const alphas = interiorAngles(tri0);
    const colors = ["#fca5a5", "#86efac", "#93c5fd"];
    const wedges = tri.map((v, i) => {
        const n1 = tri[(i + 1) % 3];
        const n2 = tri[(i + 2) % 3];
        const d1 = Math.atan2(n1.y - v.y, n1.x - v.x);
        const d2 = Math.atan2(n2.y - v.y, n2.x - v.x);
        const sg = Math.sign((n1.x - v.x) * (n2.y - v.y) - (n1.y - v.y) * (n2.x - v.x)) || 1;
        // where this corner's first side points once it lies on the line: after the corners before it
        const phi = (sigma > 0 ? Math.PI : 0) + alphas.slice(0, i).reduce((acc, a) => acc + sigma * rad(a), 0);
        const rot = ((phi - d1 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
        return { v, d1, d2, sg, rot, mid: d1 + (sg * rad(alphas[i])) / 2 };
    });
    return (
        <div className="flex flex-col items-center gap-2">
            <svg viewBox="0 0 260 220" className={FRAME} role="img" aria-label="A triangle whose corners are torn off and placed on a straight line">
                <line x1={15} y1={P0.y} x2={245} y2={P0.y} stroke="#1e293b" strokeWidth={3} strokeLinecap="round" />
                <polygon points={tri.map((p) => `${p.x},${p.y}`).join(" ")} fill="#f1f5f9" stroke="#334155" strokeWidth={2.5} strokeLinejoin="round" />
                {wedges.map((w, i) => {
                    const c = Math.cos(w.rot * t);
                    const s = Math.sin(w.rot * t);
                    const lx0 = 0.68 * r * Math.cos(w.mid);
                    const ly0 = 0.68 * r * Math.sin(w.mid);
                    const lx = w.v.x + (P0.x - w.v.x) * t + lx0 * c - ly0 * s;
                    const ly = w.v.y + (P0.y - w.v.y) * t + lx0 * s + ly0 * c;
                    return (
                        <g key={i}>
                            <path d={wedgePath(w.v, w.d1, w.d2, w.sg, r)} fill={colors[i]} stroke="#334155" strokeWidth={1.5} transform={`translate(${(P0.x - w.v.x) * t} ${(P0.y - w.v.y) * t}) rotate(${((w.rot * t) / Math.PI) * 180} ${w.v.x} ${w.v.y})`} />
                            <text x={lx} y={ly + 4} textAnchor="middle" fontSize="11" fontWeight="bold" fill="#0f172a">
                                {i === 2 ? "?" : `${angles[i]}°`}
                            </text>
                        </g>
                    );
                })}
                {t > 0.98 && (
                    <text x={P0.x} y={P0.y + 16} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#15803d">
                        a straight line = 180°
                    </text>
                )}
            </svg>
            <button type="button" onClick={() => go(t < 0.5 ? 1 : 0)} className="rounded-full border-2 border-border bg-card px-4 py-1 text-sm font-bold hover:bg-accent">
                {t < 0.5 ? "✂ Tear off the corners" : "↩ Put them back"}
            </button>
        </div>
    );
}

/** Draws any of the pictures a question can have. */
export default function FigureView({ figure }: { figure: Figure }) {
    switch (figure.kind) {
        case "poly": return <PolyFigure pts={figure.pts} corners={figure.marks === "corners"} />;
        case "circle":
            return (
                <svg viewBox="0 0 240 180" className={FRAME} role="img" aria-label="A circle">
                    <circle cx={120} cy={90} r={62} fill="#bfdbfe" stroke="#1d4ed8" strokeWidth={3} />
                </svg>
            );
        case "solid": return <SolidView id={figure.id} compact />;
        case "clock": return <ClockFigure h={figure.h} m={figure.m} />;
        case "line": return <LineFigure known={figure.known} />;
        case "turn": return <TurnFigure deg={figure.deg} />;
        case "tear": return <TearFigure key={figure.angles.join("-")} angles={figure.angles} />;
        case "area": return <AreaFigure poly={figure.poly} walk={!!figure.walk} rect={figure.rect} />;
        case "gridpoint": return <GridPointFigure p={figure.p} max={figure.max} />;
        case "angle": return <AngleFigure deg={figure.deg} />;
    }
}
