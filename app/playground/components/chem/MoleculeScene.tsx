"use client";

import { ATOM_COLOR } from "../../chemistry-lab/elements";
import { VALENCE, bondsUsed, type Bond } from "../../chemistry-lab/engine";

export const MOL_W = 600;
export const MOL_H = 360;
const R = 30;

export function MoleculeScene({ atoms, pos, bonds, selected, onTap }: { atoms: string[]; pos: [number, number][]; bonds: Bond[]; selected: number | null; onTap?: (i: number) => void }) {
    const used = bondsUsed(atoms, bonds);
    return (
        <svg viewBox={`0 0 ${MOL_W} ${MOL_H}`} className="w-full touch-manipulation rounded-3xl border-4 border-[#1e293b] bg-[#ecfeff]" role="img" aria-label="Tap two atoms to join them with a bond">
            {bonds.map(([i, j, o]) => {
                const [x1, y1] = pos[i];
                const [x2, y2] = pos[j];
                const len = Math.hypot(x2 - x1, y2 - y1) || 1;
                const nx = -(y2 - y1) / len;
                const ny = (x2 - x1) / len;
                return (
                    <g key={`${i}-${j}`}>
                        {Array.from({ length: o }, (_, k) => {
                            const off = (k - (o - 1) / 2) * 12;
                            return <line key={k} x1={x1 + nx * off} y1={y1 + ny * off} x2={x2 + nx * off} y2={y2 + ny * off} stroke="#1e293b" strokeWidth={6} strokeLinecap="round" />;
                        })}
                    </g>
                );
            })}
            {atoms.map((sym, i) => {
                const [x, y] = pos[i];
                const left = (VALENCE[sym] ?? 0) - used[i];
                const color = ATOM_COLOR[sym] ?? "#94a3b8";
                const dark = sym === "C" || sym === "N" || sym === "O" || sym === "Na";
                return (
                    <g
                        key={i}
                        role={onTap ? "button" : undefined}
                        tabIndex={onTap ? 0 : undefined}
                        aria-label={`${sym} atom, ${left} bonds still wanted`}
                        onClick={() => onTap?.(i)}
                        onKeyDown={(ev) => {
                            if (ev.key === "Enter" || ev.key === " ") {
                                ev.preventDefault();
                                onTap?.(i);
                            }
                        }}
                        className={onTap ? "cursor-pointer outline-none" : undefined}
                    >
                        {selected === i && <circle cx={x} cy={y} r={R + 9} fill="none" stroke="#f97316" strokeWidth={5} strokeDasharray="8 6" />}
                        <circle cx={x} cy={y} r={R} fill={color} stroke="#1e293b" strokeWidth={4} />
                        <text x={x} y={y + 8} fontSize="24" fontWeight="bold" textAnchor="middle" fill={dark ? "#fff" : "#1e293b"}>
                            {sym}
                        </text>
                        <circle cx={x + 26} cy={y - 26} r={13} fill={left === 0 ? "#22c55e" : "#f59e0b"} stroke="#1e293b" strokeWidth={3} />
                        <text x={x + 26} y={y - 21} fontSize="15" fontWeight="bold" textAnchor="middle" fill={left === 0 ? "#fff" : "#1e293b"}>
                            {left}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

/** Electron hand-over for ionic bonds: the metal on the left, the nonmetals on the right */
export function IonicScene({ metal, metalZ, nonmetals, got }: { metal: string; metalZ: number; nonmetals: string[]; got: number[] }) {
    const given = got.reduce((a, b) => a + b, 0);
    const mc = given;
    const n = nonmetals.length;
    const ys = n === 1 ? [180] : [95, 265];
    return (
        <svg viewBox={`0 0 ${MOL_W} ${MOL_H}`} className="w-full touch-manipulation rounded-3xl border-4 border-[#1e293b] bg-[#ecfeff]" role="img" aria-label={`${metal} gives ${given} electrons away`}>
            <circle cx={120} cy={180} r={64} fill={ATOM_COLOR[metal] ?? "#a855f7"} stroke="#1e293b" strokeWidth={5} />
            <text x={120} y={196} fontSize="48" fontWeight="bold" textAnchor="middle" fill="#fff">
                {metal}
            </text>
            <text x={120} y={274} fontSize="20" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                {mc === 0 ? "neutral" : `${mc}+`} · {metalZ - mc} electrons
            </text>
            {nonmetals.map((sym, i) => {
                const y = ys[i];
                const k = got[i];
                return (
                    <g key={i}>
                        <path d={`M 190 180 Q 300 ${y} 410 ${y}`} fill="none" stroke={k > 0 ? "#38bdf8" : "#cbd5e1"} strokeWidth={4} strokeDasharray="8 8" />
                        {Array.from({ length: k }, (_, e) => (
                            <g key={e}>
                                <circle cx={290 + e * 30} cy={180 + (y - 180) * 0.55} r={11} fill="#38bdf8" stroke="#0c4a6e" strokeWidth={2} />
                                <text x={290 + e * 30} y={180 + (y - 180) * 0.55 + 4} fontSize="14" fontWeight="bold" textAnchor="middle" fill="#0c4a6e">
                                    −
                                </text>
                            </g>
                        ))}
                        <circle cx={480} cy={y} r={46} fill={ATOM_COLOR[sym] ?? "#22c55e"} stroke="#1e293b" strokeWidth={5} />
                        <text x={480} y={y + 12} fontSize="34" fontWeight="bold" textAnchor="middle" fill="#fff">
                            {sym}
                        </text>
                        <text x={480} y={y + 70} fontSize="18" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                            {k === 0 ? "neutral" : `${k}−`}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}
