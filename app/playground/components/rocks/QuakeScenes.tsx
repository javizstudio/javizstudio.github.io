"use client";

import { useRef, useState } from "react";
import { MAP_H, MAP_W, VP, VS, distanceFromGap, energyJoules } from "../../rock-lab/quake";
import { Frame, svgPoint, type SceneProps } from "./common";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function QuakeScene({ level, state, set }: SceneProps<"quake">) {
    const svg = useRef<SVGSVGElement>(null);
    const [dragging, setDragging] = useState(false);
    const [shown, setShown] = useState<number[]>([]);
    const x = state.x ?? 200;
    const y = state.y ?? 150;
    const move = (px: number, py: number) => set({ x: Math.round(clamp(px, 0, MAP_W)), y: Math.round(clamp(py, 0, MAP_H)) });
    const toggle = (i: number) => setShown((s) => (s.includes(i) ? s.filter((k) => k !== i) : [...s, i]));
    return (
        <div className="flex flex-col gap-3">
            <svg
                ref={svg}
                viewBox={`0 0 ${MAP_W} ${MAP_H}`}
                role="img"
                aria-label="Map with three seismograph stations. Drag the red pin to the epicentre."
                className="w-full touch-none select-none rounded-xl border-2 border-border bg-[#ecfccb]"
                onPointerDown={(e) => {
                    if (!svg.current || (e.target as Element).closest("[data-station]")) return;
                    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                    setDragging(true);
                    const p = svgPoint(svg.current, e, MAP_W, MAP_H);
                    move(p.x, p.y);
                }}
                onPointerMove={(e) => {
                    if (dragging && svg.current) {
                        const p = svgPoint(svg.current, e, MAP_W, MAP_H);
                        move(p.x, p.y);
                    }
                }}
                onPointerUp={() => setDragging(false)}
                onPointerCancel={() => setDragging(false)}
            >
                {Array.from({ length: 7 }, (_, i) => (
                    <g key={i} stroke="#bef264" strokeWidth={1}>
                        <line x1={(i + 1) * 50} y1={0} x2={(i + 1) * 50} y2={MAP_H} />
                        <line x1={0} y1={(i + 1) * 50} x2={MAP_W} y2={(i + 1) * 50} />
                    </g>
                ))}
                {level.stations.map((s, i) => (
                    <g key={s.name}>
                        {shown.includes(i) && <circle cx={s.x} cy={s.y} r={distanceFromGap(s.gap)} fill="#3b82f61a" stroke="#2563eb" strokeWidth={2} strokeDasharray="6 4" />}
                    </g>
                ))}
                {level.stations.map((s, i) => (
                    <g key={s.name} data-station role="button" tabIndex={0} aria-label={`Station ${s.name}`} className="cursor-pointer outline-none" onClick={() => toggle(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && toggle(i)}>
                        <circle cx={s.x} cy={s.y} r={20} fill="transparent" />
                        <polygon points={`${s.x},${s.y - 13} ${s.x - 12},${s.y + 9} ${s.x + 12},${s.y + 9}`} fill="#1d4ed8" stroke="#0f172a" strokeWidth={2} />
                        <text x={s.x} y={s.y + 5} textAnchor="middle" fontSize={11} fontWeight={800} fill="#fff" pointerEvents="none">
                            {s.name}
                        </text>
                    </g>
                ))}
                <g pointerEvents="none">
                    <circle cx={x} cy={y} r={12} fill="#ef444455" stroke="#b91c1c" strokeWidth={2} />
                    <circle cx={x} cy={y} r={4} fill="#b91c1c" />
                </g>
                <text x={MAP_W - 6} y={MAP_H - 6} textAnchor="end" fontSize={10} fill="#365314">
                    grid squares: 50 km
                </text>
            </svg>
            <ul className="grid gap-2 sm:grid-cols-3">
                {level.stations.map((s, i) => (
                    <li key={s.name}>
                        <button type="button" aria-pressed={shown.includes(i)} onClick={() => toggle(i)} className={`w-full rounded-xl border-2 px-3 py-2 text-left text-sm ${shown.includes(i) ? "border-[#2563eb] bg-[#dbeafe]" : "border-border bg-card hover:bg-accent"}`}>
                            <b>Station {s.name}</b>: S minus P = {s.gap} s
                            <span className="block text-xs text-muted-foreground">{shown.includes(i) ? `${s.gap} x 8.4 = about ${Math.round(distanceFromGap(s.gap))} km away` : "Tap to draw its circle"}</span>
                        </button>
                    </li>
                ))}
            </ul>
            <div className="flex items-center gap-2" role="group" aria-label="Nudge the pin">
                <span className="text-sm font-bold">Nudge the pin</span>
                {([["⬅️", -4, 0], ["⬆️", 0, -4], ["⬇️", 0, 4], ["➡️", 4, 0]] as const).map(([icon, dx, dy]) => (
                    <button key={icon} type="button" onClick={() => move(x + dx, y + dy)} className="h-10 w-10 rounded-xl border-2 border-border bg-card hover:bg-accent">
                        {icon}
                    </button>
                ))}
            </div>
            <p className="text-xs text-muted-foreground">
                Rule used: distance = gap x (6 x 3.5) / (6 − 3.5) = gap x 8.4 km. P waves travel about {VP} km/s and S waves about {VS} km/s in the crust. Real speeds change with depth.
            </p>
        </div>
    );
}

/** A little seismogram with the P arrival and (optionally) the S arrival */
export function Trace({ gap, showS = true }: { gap: number; showS?: boolean }) {
    const tP = 60;
    const scale = 8; // px per second
    const tS = Math.min(380, tP + gap * scale);
    const pts: string[] = [];
    for (let px = 0; px <= 400; px += 2) {
        let a = 2 * Math.sin(px * 0.9) * Math.sin(px * 0.31);
        if (px > tP) a += 14 * Math.exp(-(px - tP) / 70) * Math.sin(px * 0.8);
        if (showS && px > tS) a += 34 * Math.exp(-(px - tS) / 90) * Math.sin(px * 0.45);
        pts.push(`${px},${90 + a}`);
    }
    return (
        <Frame viewBox="0 0 400 180" label="A seismogram. The P wave arrives first.">
            <rect width={400} height={180} fill="#fffbeb" />
            <polyline points={pts.join(" ")} fill="none" stroke="#0f172a" strokeWidth={1.6} />
            <line x1={tP} y1={25} x2={tP} y2={155} stroke="#2563eb" strokeWidth={2} strokeDasharray="4 3" />
            <text x={tP + 4} y={36} fontSize={13} fontWeight={800} fill="#2563eb">P arrives</text>
            {showS ? (
                <g>
                    <line x1={tS} y1={25} x2={tS} y2={155} stroke="#dc2626" strokeWidth={2} strokeDasharray="4 3" />
                    <text x={Math.min(tS + 4, 330)} y={36} fontSize={13} fontWeight={800} fill="#dc2626">S arrives</text>
                    <line x1={tP} y1={165} x2={tS} y2={165} stroke="#0f172a" strokeWidth={2} />
                    <text x={(tP + tS) / 2} y={176} textAnchor="middle" fontSize={11} fontWeight={700} fill="#0f172a">S minus P = {gap} s</text>
                </g>
            ) : (
                <text x={250} y={40} textAnchor="middle" fontSize={13} fontWeight={800} fill="#dc2626">No S wave arrives</text>
            )}
            <text x={6} y={14} fontSize={10} fill="#64748b">time →</text>
        </Frame>
    );
}

/** Bars whose heights show the energy of magnitude 5, 6 and 7 quakes, on a log scale */
export function MagnitudeBars() {
    return (
        <Frame viewBox="0 0 400 200" label="Energy of magnitude 5, 6 and 7 quakes">
            <rect width={400} height={200} fill="#fff7ed" />
            {[5, 6, 7].map((m, i) => {
                const h = 25 + (m - 5) * 60;
                const x = 40 + i * 120;
                return (
                    <g key={m}>
                        <rect x={x} y={170 - h} width={80} height={h} fill={["#fdba74", "#fb923c", "#ea580c"][i]} stroke="#0f172a" strokeWidth={2} />
                        <text x={x + 40} y={188} textAnchor="middle" fontSize={14} fontWeight={800}>M{m}</text>
                        <text x={x + 40} y={164 - h} textAnchor="middle" fontSize={11}>{energyJoules(m).toExponential(1).replace("e+", " x 10^")} J</text>
                    </g>
                );
            })}
            <text x={200} y={16} textAnchor="middle" fontSize={11} fill="#7c2d12">Bar height only shows the order. The real energies are far further apart.</text>
        </Frame>
    );
}
