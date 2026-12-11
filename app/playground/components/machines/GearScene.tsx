"use client";

import { useEffect, useState } from "react";
import { gearStates } from "../../simple-machines/game";
import { Buddy, H, W, svgClass, type SceneProps } from "./shared";

const COLORS = ["#f87171", "#fbbf24", "#34d399", "#60a5fa", "#a78bfa", "#f472b6"];

function gearPath(teeth: number, r: number, depth: number) {
    const pts: string[] = [];
    const n = teeth * 4;
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const rr = i % 4 === 0 || i % 4 === 1 ? r + depth / 2 : r - depth / 2;
        pts.push(`${(rr * Math.cos(a)).toFixed(2)},${(rr * Math.sin(a)).toFixed(2)}`);
    }
    return pts.join(" ");
}

/** Time in seconds that keeps counting while the scene is on screen (stays 0 if the child prefers less motion) */
function useClock() {
    const [t, setT] = useState(0);
    useEffect(() => {
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
        let raf = 0;
        let t0 = -1;
        const tick = (now: number) => {
            if (t0 < 0) t0 = now;
            setT((now - t0) / 1000);
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, []);
    return t;
}

export function GearScene({ level, c, mood, run }: SceneProps<"gears"> & { run: boolean }) {
    const t = useClock();
    const gears = gearStates(level, c);
    const toothPx = 11; // one tooth takes this much of the rim
    const radii = gears.map((g) => (g.teeth * toothPx) / (2 * Math.PI));
    const total = radii.reduce((a, r) => a + 2 * r, 0);
    const k = Math.min(2.4, 520 / total);
    const R = radii.map((r) => r * k);
    const start = 40 + (520 - total * k) / 2;
    const xs = R.map((r, i) => start + R.slice(0, i).reduce((a, q) => a + 2 * q, 0) + r);
    const y = 170;
    // Slow motion: 1 rpm shows as 1.5 degrees a second. Each gear's angle follows from the one before,
    // so the teeth stay locked together: angle = 180 + 180 / teeth - previous angle x previous teeth / teeth.
    const first = (level.driver.dir === "cw" ? 1 : -1) * (run ? t * level.driver.rpm * 1.5 : 0);
    const angles: number[] = [];
    gears.forEach((g, i) => {
        angles.push(i === 0 ? first : 180 + 180 / g.teeth - (angles[i - 1] * gears[i - 1].teeth) / g.teeth);
    });
    const last = gears[gears.length - 1];
    const arrow = (d: string) => (d === "cw" ? "↻" : "↺");
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className={svgClass} role="img" aria-label={`A gear train of ${gears.length} gears. The last gear turns ${last.dir === "cw" ? "clockwise" : "anticlockwise"} at ${Number(last.rpm.toFixed(1))} turns a minute.`}>
            {gears.map((g, i) => (
                <g key={i}>
                    <g transform={`translate(${xs[i]} ${y}) rotate(${angles[i]})`}>
                        <polygon transform={`rotate(${-45 / g.teeth})`} points={gearPath(g.teeth, R[i], Math.max(6, 8 * k))} fill={COLORS[i % COLORS.length]} stroke="#1e293b" strokeWidth={2.5} strokeLinejoin="round" />
                        <circle r={Math.max(R[i] * 0.55, 4)} fill="#fff" fillOpacity={0.35} />
                        <line x1={0} y1={0} x2={R[i] * 0.75} y2={0} stroke="#1e293b" strokeWidth={3} strokeLinecap="round" />
                    </g>
                    <circle cx={xs[i]} cy={y} r={4} fill="#1e293b" />
                    <text x={xs[i]} y={y + R[i] + 24 + (i % 2) * 36} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1e293b">
                        {g.teeth} teeth
                    </text>
                    <text x={xs[i]} y={y + R[i] + 42 + (i % 2) * 36} textAnchor="middle" fontSize="13" fill="#475569">
                        {arrow(g.dir)} {Number(g.rpm.toFixed(1))} rpm
                    </text>
                    {i === 0 && (
                        <text x={xs[i]} y={y - R[i] - 14} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#b91c1c">
                            driver
                        </text>
                    )}
                    {i === gears.length - 1 && (
                        <text x={xs[i]} y={y - R[i] - 14} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#1d4ed8">
                            last gear
                        </text>
                    )}
                </g>
            ))}
            <text x={W / 2} y={34} textAnchor="middle" fontSize="16" fontWeight="bold" fill="#1e293b">
                Goal: last gear {arrow(level.goal.dir)} at {level.goal.rpm} rpm
            </text>
            <text x={W / 2} y={58} textAnchor="middle" fontSize="12" fill="#475569">
                rpm = turns a minute. Meshing gears turn opposite ways.
            </text>
            <Buddy x={64} y={H - 22} mood={mood} scale={0.6} />
        </svg>
    );
}
