"use client";

import { Buddy, H, W, svgClass } from "./shared";

function Wheel({ cx, cy }: { cx: number; cy: number }) {
    return (
        <g>
            <circle cx={cx} cy={cy} r={62} fill="none" stroke="#1e293b" strokeWidth={8} />
            <circle cx={cx} cy={cy} r={54} fill="none" stroke="#94a3b8" strokeWidth={2} />
            {Array.from({ length: 12 }, (_, i) => (
                <line key={i} x1={cx} y1={cy} x2={cx + 54 * Math.cos((i * Math.PI) / 6)} y2={cy + 54 * Math.sin((i * Math.PI) / 6)} stroke="#94a3b8" strokeWidth={1.5} />
            ))}
            <circle cx={cx} cy={cy} r={7} fill="#475569" stroke="#1e293b" strokeWidth={2} />
        </g>
    );
}

function Cog({ cx, cy, r, teeth }: { cx: number; cy: number; r: number; teeth: number }) {
    const pts = Array.from({ length: teeth * 2 }, (_, i) => {
        const a = (i / (teeth * 2)) * Math.PI * 2;
        const rr = i % 2 ? r - 4 : r + 4;
        return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
    });
    return <polygon points={pts.join(" ")} fill="#fbbf24" stroke="#92400e" strokeWidth={2.5} />;
}

export function BikePicture() {
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className={svgClass} role="img" aria-label="A bicycle with two wheels, a chain joining two toothed gears, pedals and a brake lever on the handlebar">
            <rect x={0} y={250} width={W} height={H - 250} fill="#bbf7d0" />
            <Wheel cx={130} cy={198} />
            <Wheel cx={430} cy={198} />
            <polyline points="130,198 230,198 300,110 392,110 430,198" fill="none" stroke="#2563eb" strokeWidth={7} strokeLinejoin="round" />
            <polyline points="230,198 300,110" fill="none" stroke="#2563eb" strokeWidth={7} />
            <polyline points="230,198 340,198 392,110" fill="none" stroke="#2563eb" strokeWidth={7} strokeLinejoin="round" />
            <line x1={392} y1={110} x2={402} y2={84} stroke="#1e293b" strokeWidth={7} strokeLinecap="round" />
            <line x1={386} y1={80} x2={420} y2={86} stroke="#1e293b" strokeWidth={7} strokeLinecap="round" />
            <line x1={384} y1={86} x2={404} y2={94} stroke="#ef4444" strokeWidth={4} strokeLinecap="round" />
            <line x1={296} y1={110} x2={296} y2={94} stroke="#1e293b" strokeWidth={6} />
            <rect x={276} y={86} width={44} height={10} rx={5} fill="#1e293b" />
            <line x1={230} y1={198} x2={260} y2={238} stroke="#475569" strokeWidth={6} strokeLinecap="round" />
            <rect x={246} y={236} width={28} height={8} rx={3} fill="#1e293b" />
            <line x1={130} y1={198} x2={230} y2={198} stroke="#94a3b8" strokeWidth={3} strokeDasharray="2 5" />
            <Cog cx={230} cy={198} r={28} teeth={16} />
            <Cog cx={130} cy={198} r={12} teeth={8} />
            <path d="M230 170 L130 186 M230 226 L130 210" stroke="#1e293b" strokeWidth={3} fill="none" strokeDasharray="6 3" />
            <text x={W / 2} y={30} textAnchor="middle" fontSize="16" fontWeight="bold" fill="#1e293b">
                Look closely: wheels, pedals, a chain with toothed gears, and brake handles
            </text>
            <Buddy x={520} y={300} mood="wait" scale={0.7} />
        </svg>
    );
}

export function OpenerPicture() {
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className={svgClass} role="img" aria-label="A hand can opener: two handles joined at a pivot, a sharp cutting wheel and a turning knob, on a tin can">
            <rect x={0} y={270} width={W} height={H - 270} fill="#e2e8f0" />
            <rect x={150} y={190} width={140} height={110} rx={10} fill="#fca5a5" stroke="#991b1b" strokeWidth={4} />
            <ellipse cx={220} cy={190} rx={70} ry={14} fill="#e2e8f0" stroke="#991b1b" strokeWidth={4} />
            <text x={220} y={252} textAnchor="middle" fontSize="16" fontWeight="bold" fill="#7f1d1d">
                tin
            </text>
            <polygon points="300,150 420,60 430,78 316,170" fill="#64748b" stroke="#1e293b" strokeWidth={3} />
            <polygon points="300,170 420,260 410,278 290,186" fill="#64748b" stroke="#1e293b" strokeWidth={3} />
            <circle cx={296} cy={168} r={12} fill="#475569" stroke="#1e293b" strokeWidth={3} />
            <text x={296} y={200} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#1e293b">
                pivot
            </text>
            <circle cx={284} cy={196} r={17} fill="#e2e8f0" stroke="#1e293b" strokeWidth={4} />
            <circle cx={284} cy={196} r={6} fill="#94a3b8" />
            <text x={248} y={176} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#1e293b">
                sharp wheel
            </text>
            <line x1={296} y1={168} x2={296} y2={120} stroke="#475569" strokeWidth={6} />
            <rect x={270} y={104} width={52} height={14} rx={7} fill="#f97316" stroke="#9a3412" strokeWidth={3} />
            <text x={296} y={94} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#1e293b">
                turning knob
            </text>
            <text x={W / 2 + 80} y={310} textAnchor="middle" fontSize="12" fill="#475569">
                squeeze the handles, then turn the knob
            </text>
            <Buddy x={520} y={230} mood="wait" scale={0.9} />
        </svg>
    );
}
