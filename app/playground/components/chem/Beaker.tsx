"use client";

import { indicatorColor } from "../../chemistry-lab/engine";

const W = 600;
const H = 360;
const ZONES = ["#dc2626", "#ef4444", "#f97316", "#fb923c", "#facc15", "#a3e635", "#22c55e", "#14b8a6", "#3b82f6", "#4f46e5", "#4f46e5", "#7c3aed", "#7c3aed", "#6b21a8", "#6b21a8"];

/** A strip with the pH numbers 0 to 14 in indicator colours and a pointer */
export function PhStrip({ x, y, width, pH, labels }: { x: number; y: number; width: number; pH?: number; labels?: { pH: number; text: string; row: number }[] }) {
    const cell = width / 15;
    return (
        <g>
            {ZONES.map((c, i) => (
                <g key={i}>
                    <rect x={x + i * cell} y={y} width={cell} height={26} fill={c} />
                    <text x={x + i * cell + cell / 2} y={y + 18} fontSize="13" fontWeight="bold" textAnchor="middle" fill="#fff">
                        {i}
                    </text>
                </g>
            ))}
            <rect x={x} y={y} width={width} height={26} fill="none" stroke="#1e293b" strokeWidth={3} rx={4} />
            {pH !== undefined && (
                <path d={`M ${x + (Math.max(0, Math.min(14, pH)) + 0.5) * cell} ${y - 2} l -9 -16 h 18 z`} fill="#1e293b" />
            )}
            {labels?.map((l, i) => {
                const cx = x + (l.pH + 0.5) * cell;
                const ly = y + 52 + l.row * 22;
                return (
                    <g key={`l${i}`}>
                        <line x1={cx} y1={y + 26} x2={cx} y2={ly - 14} stroke="#1e293b" strokeWidth={2} />
                        <circle cx={cx} cy={y + 26} r={4} fill="#1e293b" />
                    </g>
                );
            })}
            {labels?.map((l, i) => (
                <text key={`t${i}`} x={x + (l.pH + 0.5) * cell} y={y + 52 + l.row * 22} fontSize="14" fontWeight="bold" textAnchor="middle" fill="#1e293b" stroke="#f8fafc" strokeWidth={5} paintOrder="stroke">
                    {l.text}
                </text>
            ))}
        </g>
    );
}

/** Two bottles pour into a beaker. The liquid takes the universal indicator colour. */
export function BeakerScene({ va, vb, pH, maxTotal, acidLabel, baseLabel }: { va: number; vb: number; pH: number; maxTotal: number; acidLabel: string; baseLabel: string }) {
    const total = va + vb;
    const color = total > 0 ? indicatorColor(pH) : "#e2e8f0";
    const top = 120;
    const bottom = 270;
    const level = (bottom - top) * Math.min(1, total / maxTotal);
    const fillY = bottom - level;
    const bx = 215;
    const bw = 170;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#f8fafc]" role="img" aria-label={`Beaker with ${va} mL acid and ${vb} mL base. pH ${pH.toFixed(2)}`}>
            {/* acid bottle */}
            <g>
                <rect x={30} y={40} width={90} height={110} rx={14} fill="#fecaca" stroke="#1e293b" strokeWidth={4} />
                <rect x={60} y={20} width={30} height={26} rx={4} fill="#fecaca" stroke="#1e293b" strokeWidth={4} />
                <rect x={36} y={46 + 98 * (1 - va / 100)} width={78} height={98 * (va / 100)} rx={8} fill="#ef4444" opacity={0.8} />
                <text x={75} y={100} fontSize="16" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                    Acid
                </text>
                <text x={75} y={172} fontSize="13" textAnchor="middle" fill="#1e293b">
                    {acidLabel}
                </text>
                <text x={75} y={190} fontSize="15" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                    {va} mL
                </text>
            </g>
            {/* base bottle */}
            <g>
                <rect x={480} y={40} width={90} height={110} rx={14} fill="#c7d2fe" stroke="#1e293b" strokeWidth={4} />
                <rect x={510} y={20} width={30} height={26} rx={4} fill="#c7d2fe" stroke="#1e293b" strokeWidth={4} />
                <rect x={486} y={46 + 98 * (1 - vb / 100)} width={78} height={98 * (vb / 100)} rx={8} fill="#6366f1" opacity={0.8} />
                <text x={525} y={100} fontSize="16" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                    Base
                </text>
                <text x={525} y={172} fontSize="13" textAnchor="middle" fill="#1e293b">
                    {baseLabel}
                </text>
                <text x={525} y={190} fontSize="15" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                    {vb} mL
                </text>
            </g>
            {/* beaker */}
            <path d={`M ${bx} ${top - 10} V ${bottom} Q ${bx} ${bottom + 14} ${bx + 16} ${bottom + 14} H ${bx + bw - 16} Q ${bx + bw} ${bottom + 14} ${bx + bw} ${bottom} V ${top - 10}`} fill="#ffffff" stroke="#1e293b" strokeWidth={5} />
            {total > 0 && <path d={`M ${bx + 3} ${fillY} H ${bx + bw - 3} V ${bottom} Q ${bx + bw - 3} ${bottom + 11} ${bx + bw - 19} ${bottom + 11} H ${bx + 19} Q ${bx + 3} ${bottom + 11} ${bx + 3} ${bottom} Z`} fill={color} style={{ transition: "fill 0.3s" }} />}
            {[0.25, 0.5, 0.75].map((f) => (
                <g key={f}>
                    <line x1={bx + bw - 26} y1={bottom - (bottom - top) * f} x2={bx + bw - 3} y2={bottom - (bottom - top) * f} stroke="#1e293b" strokeWidth={2} />
                </g>
            ))}
            {/* meter */}
            <rect x={30} y={218} width={130} height={50} rx={10} fill="#0f172a" stroke="#64748b" strokeWidth={3} />
            <text x={95} y={254} fontSize="28" fontWeight="bold" textAnchor="middle" fill="#4ade80" fontFamily="monospace">
                {total > 0 ? `pH ${pH.toFixed(2)}` : "pH --"}
            </text>
            <PhStrip x={30} y={322} width={540} pH={total > 0 ? pH : undefined} />
            {/* pour lines */}
            {va > 0 && <path d="M 120 80 Q 190 40 250 108" fill="none" stroke="#ef4444" strokeWidth={5} strokeLinecap="round" strokeDasharray="2 9" />}
            {vb > 0 && <path d="M 480 80 Q 410 40 350 108" fill="none" stroke="#6366f1" strokeWidth={5} strokeLinecap="round" strokeDasharray="2 9" />}
        </svg>
    );
}

/** Kitchen items on the pH scale. Items are drawn at the pH the player has chosen. */
export function KitchenScene({ items, guess }: { items: { id: string; name: string }[]; guess: Record<string, number> }) {
    const sorted = [...items].sort((a, b) => (guess[a.id] ?? 7) - (guess[b.id] ?? 7));
    return (
        <svg viewBox="0 0 600 270" className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#f8fafc]" role="img" aria-label="Kitchen items on the pH scale">
            <text x={300} y={30} fontSize="18" fontWeight="bold" textAnchor="middle" fill="#1e293b">
                Where does each one sit on the pH scale?
            </text>
            <text x={30} y={62} fontSize="13" fontWeight="bold" fill="#dc2626">
                acid
            </text>
            <text x={300} y={62} fontSize="13" fontWeight="bold" textAnchor="middle" fill="#16a34a">
                neutral
            </text>
            <text x={570} y={62} fontSize="13" fontWeight="bold" textAnchor="end" fill="#6d28d9">
                base
            </text>
            <PhStrip x={30} y={72} width={540} labels={sorted.map((it, k) => ({ pH: guess[it.id] ?? 7, text: it.name, row: k }))} />
        </svg>
    );
}
