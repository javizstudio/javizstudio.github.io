"use client";

import { Kid } from "./Guide";

function Puff({ x, y, r, o = 0.9 }: { x: number; y: number; r: number; o?: number }) {
    return (
        <g fill="#94a3b8" opacity={o}>
            <circle cx={x} cy={y} r={r} />
            <circle cx={x + r * 0.9} cy={y + 2} r={r * 0.8} />
            <circle cx={x - r * 0.9} cy={y + 3} r={r * 0.7} />
        </g>
    );
}

/** A calm cut-away of a house. stage 0: in the room, 1: low in the hall, 2: at the door, 3: outside. Only a little smoke is drawn. */
export function FireScene({ stage }: { stage: number }) {
    const kid = [
        { x: 90, y: 236, lying: false },
        { x: 240, y: 236, lying: true },
        { x: 318, y: 236, lying: false },
        { x: 420, y: 236, lying: false },
    ][Math.min(3, Math.max(0, stage))];
    return (
        <svg viewBox="0 0 520 260" className="w-full rounded-2xl" role="img" aria-label="A house with smoke high up and a child finding the way out">
            <rect width="520" height="260" fill="#dbeafe" />
            <rect y="238" width="520" height="22" fill="#86efac" />
            {/* house */}
            <path d="M10 70 L180 14 L340 70Z" fill="#b45309" />
            <rect x="20" y="70" width="320" height="170" fill="#fef3c7" stroke="#a16207" strokeWidth="4" />
            <path d="M170 70 V240" stroke="#d6a95b" strokeWidth="3" strokeDasharray="6 6" />
            <rect x="320" y="150" width="20" height="90" fill="#92400e" />
            <rect x="46" y="116" width="46" height="40" fill="#bae6fd" stroke="#a16207" strokeWidth="3" />
            <rect x="30" y="196" width="108" height="30" rx="6" fill="#f472b6" />
            <rect x="30" y="188" width="30" height="18" rx="6" fill="#fda4af" />
            {/* smoke up near the ceiling only */}
            {stage <= 0 && <Puff x={70} y={92} r={13} />}
            {stage === 1 && (
                <>
                    <Puff x={70} y={92} r={14} />
                    <Puff x={150} y={90} r={14} />
                    <Puff x={230} y={92} r={14} />
                    <Puff x={300} y={90} r={12} />
                </>
            )}
            {stage === 2 && (
                <>
                    <Puff x={220} y={92} r={12} />
                    <Puff x={290} y={90} r={14} />
                </>
            )}
            {stage >= 3 && <Puff x={250} y={50} r={10} o={0.5} />}
            {/* smoke alarm */}
            <g transform="translate(120 82)">
                <circle r="9" fill="#f8fafc" stroke="#64748b" strokeWidth="2" />
                <circle r="3" fill="#ef4444" />
                {stage === 0 && <path d="M13 -6 q6 6 0 12 M18 -10 q10 10 0 20" stroke="#f59e0b" strokeWidth="2.5" fill="none" strokeLinecap="round" />}
            </g>
            {/* outside: tree and meeting place sign */}
            <rect x="466" y="150" width="14" height="90" fill="#92400e" />
            <circle cx="473" cy="132" r="36" fill="#4ade80" />
            <rect x="378" y="150" width="6" height="90" fill="#78350f" />
            <rect x="354" y="136" width="82" height="34" rx="6" fill="#facc15" stroke="#a16207" strokeWidth="2" />
            <text x="395" y="152" textAnchor="middle" fontSize="11" fontWeight="700" fill="#422006">
                Meeting
            </text>
            <text x="395" y="165" textAnchor="middle" fontSize="11" fontWeight="700" fill="#422006">
                place
            </text>
            <Kid x={kid.x} y={kid.y} scale={1.4} lying={kid.lying} look="right" />
        </svg>
    );
}
