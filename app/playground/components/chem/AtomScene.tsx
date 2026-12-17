"use client";

import { byZ } from "../../chemistry-lab/elements";
import { SHELL_CAPS, chargeText, shells, type AtomState } from "../../chemistry-lab/engine";

const SIZE = 400;
const C = SIZE / 2;
const RINGS = [60, 94, 128, 162];

/** Golden-angle spiral so the nucleus particles pack neatly */
function nucleusPoints(count: number) {
    return Array.from({ length: count }, (_, i) => {
        const r = 7.5 * Math.sqrt(i + 0.5);
        const a = i * 2.39996;
        return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) };
    });
}

export type AtomTap = "p" | "n" | "e" | "shell";

export function AtomScene({ atom, onTap }: { atom: AtomState; onTap?: (what: AtomTap) => void }) {
    const el = byZ(atom.p);
    const sh = shells(atom.e);
    // protons and neutrons are mixed so both are visible
    const pts = nucleusPoints(atom.p + atom.n);
    const kinds: ("p" | "n")[] = [];
    {
        let p = 0;
        let n = 0;
        for (let i = 0; i < atom.p + atom.n; i++) {
            const wantP = p < atom.p && (n >= atom.n || p * (atom.n + 1) <= n * (atom.p + 1));
            if (wantP) {
                kinds.push("p");
                p++;
            } else {
                kinds.push("n");
                n++;
            }
        }
    }
    const c = atom.p - atom.e;
    return (
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="w-full touch-manipulation rounded-3xl border-4 border-[#1e293b] bg-[#0f172a]" role="img" aria-label={`${el ? el.name : "Empty atom"}: ${atom.p} protons, ${atom.n} neutrons, ${atom.e} electrons`}>
            {sh.map((count, i) => {
                const full = count === SHELL_CAPS[i] && i < 3;
                return (
                    <g key={i}>
                        <circle cx={C} cy={C} r={RINGS[i]} fill="none" stroke={full ? "#4ade80" : "#475569"} strokeWidth={2} strokeDasharray={full ? undefined : "6 6"} />
                        {onTap && <circle cx={C} cy={C} r={RINGS[i]} fill="none" stroke="transparent" strokeWidth={18} className="cursor-pointer" onClick={() => onTap("shell")} />}
                    </g>
                );
            })}
            {sh.map((count, i) =>
                Array.from({ length: count }, (_, k) => {
                    const a = (2 * Math.PI * k) / count + i * 0.7 - Math.PI / 2;
                    const x = C + RINGS[i] * Math.cos(a);
                    const y = C + RINGS[i] * Math.sin(a);
                    return (
                        <g key={`${i}-${k}`} onClick={() => onTap?.("e")} className={onTap ? "cursor-pointer" : undefined}>
                            <circle cx={x} cy={y} r={11} fill="#38bdf8" stroke="#e0f2fe" strokeWidth={2} />
                            <text x={x} y={y + 4} fontSize="13" fontWeight="bold" textAnchor="middle" fill="#0c4a6e">
                                −
                            </text>
                        </g>
                    );
                }),
            )}
            {pts.map((pt, i) => (
                <g key={i} onClick={() => onTap?.(kinds[i])} className={onTap ? "cursor-pointer" : undefined}>
                    <circle cx={pt.x} cy={pt.y} r={8} fill={kinds[i] === "p" ? "#ef4444" : "#94a3b8"} stroke={kinds[i] === "p" ? "#fecaca" : "#e2e8f0"} strokeWidth={1.5} />
                    {kinds[i] === "p" && (
                        <text x={pt.x} y={pt.y + 4} fontSize="11" fontWeight="bold" textAnchor="middle" fill="#fff">
                            +
                        </text>
                    )}
                </g>
            ))}
            {atom.p + atom.n === 0 && (
                <text x={C} y={C + 5} fontSize="16" textAnchor="middle" fill="#94a3b8">
                    add a proton
                </text>
            )}
            {/* name tag */}
            <g>
                <rect x={6} y={6} width={66} height={66} rx={10} fill="#1e293b" stroke={el ? "#fbbf24" : "#475569"} strokeWidth={3} />
                <text x={13} y={23} fontSize="12" fill="#fbbf24" fontWeight="bold">
                    {atom.p + atom.n}
                </text>
                <text x={39} y={52} fontSize="28" fontWeight="bold" textAnchor="middle" fill="#fff">
                    {el ? el.sym : "?"}
                </text>
                <text x={13} y={66} fontSize="11" fill="#94a3b8">
                    {atom.p}
                </text>
                {c !== 0 && (
                    <text x={67} y={23} fontSize="14" fontWeight="bold" textAnchor="end" fill={c > 0 ? "#f87171" : "#38bdf8"}>
                        {chargeText(c)}
                    </text>
                )}
            </g>
        </svg>
    );
}
