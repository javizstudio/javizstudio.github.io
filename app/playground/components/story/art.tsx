"use client";

import type { Kind } from "../../story-studio/runtime";

// All the pictures of Story Studio are drawn here with SVG. The characters are original.
// Every sprite is drawn around (0, 0), looking to the right, about 80 wide. Costumes are 1, 2 and 3.

const INK = "#1e293b";

function Eyes({ x1, x2, y, costume, r = 5 }: { x1: number; x2: number; y: number; costume: number; r?: number }) {
    if (costume === 2) {
        // happy: two little arches
        return (
            <g fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round">
                <path d={`M${x1 - r} ${y + 2}q${r} ${-r * 1.6} ${r * 2} 0`} />
                <path d={`M${x2 - r} ${y + 2}q${r} ${-r * 1.6} ${r * 2} 0`} />
            </g>
        );
    }
    const big = costume === 3;
    return (
        <g>
            <circle cx={x1} cy={y} r={big ? r + 2 : r} fill="#fff" stroke={INK} strokeWidth="1.5" />
            <circle cx={x2} cy={y} r={big ? r + 2 : r} fill="#fff" stroke={INK} strokeWidth="1.5" />
            <circle cx={x1 + 1.5} cy={y} r={big ? 2 : r - 2} fill={INK} />
            <circle cx={x2 + 1.5} cy={y} r={big ? 2 : r - 2} fill={INK} />
        </g>
    );
}

function Cat({ costume }: { costume: number }) {
    const up = costume === 2;
    return (
        <g>
            <path d="M-26 12C-44 10 -48 -8 -40 -20" fill="none" stroke="#f97316" strokeWidth="9" strokeLinecap="round" />
            <ellipse cx="-4" cy="10" rx="25" ry="19" fill="#fb923c" />
            <ellipse cx="2" cy="16" rx="14" ry="9" fill="#fed7aa" />
            <path d="M-20 -2q4 8 0 14M-10 -6q4 10 0 18" fill="none" stroke="#ea580c" strokeWidth="3" strokeLinecap="round" />
            {up ? (
                <g stroke="#fb923c" strokeWidth="8" strokeLinecap="round">
                    <path d="M-16 8L-30 -14M10 6L26 -18" />
                </g>
            ) : (
                <g fill="#fb923c">
                    <rect x="-20" y="22" width="12" height="12" rx="5" />
                    <rect x="6" y="22" width="12" height="12" rx="5" />
                </g>
            )}
            <polygon points="-6,-20 -2,-42 14,-28" fill="#fb923c" />
            <polygon points="-3,-26 -1,-36 7,-29" fill="#f9a8d4" />
            <polygon points="18,-28 34,-40 34,-18" fill="#fb923c" />
            <polygon points="22,-28 30,-35 30,-23" fill="#f9a8d4" />
            <circle cx="14" cy="-10" r="22" fill="#fb923c" />
            <Eyes x1={6} x2={22} y={-14} costume={costume} />
            <polygon points="11,-5 17,-5 14,-1" fill="#ec4899" />
            {costume === 3 ? <ellipse cx="14" cy="6" rx="4" ry="5" fill={INK} /> : <path d="M8 2q6 7 12 0" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />}
            <path d="M-6 -4l-12 -3M-6 0l-12 2M34 -4l12 -3M34 0l12 2" stroke={INK} strokeWidth="1.5" strokeLinecap="round" />
        </g>
    );
}

function Robot({ costume }: { costume: number }) {
    const up = costume === 2;
    const lamp = costume === 3 ? "#facc15" : costume === 2 ? "#4ade80" : "#f87171";
    return (
        <g>
            <rect x="-14" y="22" width="9" height="14" rx="3" fill="#475569" />
            <rect x="5" y="22" width="9" height="14" rx="3" fill="#475569" />
            <g stroke="#64748b" strokeWidth="6" strokeLinecap="round">{up ? <path d="M-18 4L-32 -14M18 4L32 -14" /> : <path d="M-18 6L-28 22M18 6L28 22" />}</g>
            <rect x="-20" y="-6" width="40" height="32" rx="7" fill="#94a3b8" stroke="#64748b" strokeWidth="2" />
            <rect x="-10" y="2" width="20" height="14" rx="3" fill="#e2e8f0" />
            <circle cx="-4" cy="9" r="3" fill="#3b82f6" />
            <circle cx="5" cy="9" r="3" fill="#f59e0b" />
            <line x1="0" y1="-30" x2="0" y2="-42" stroke="#64748b" strokeWidth="3" />
            <circle cx="0" cy="-44" r="5" fill={lamp} stroke="#64748b" strokeWidth="1.5" />
            <rect x="-22" y="-32" width="44" height="30" rx="9" fill="#cbd5e1" stroke="#64748b" strokeWidth="2" />
            <rect x="-17" y="-27" width="34" height="18" rx="6" fill="#0f172a" />
            {costume === 2 ? (
                <g fill="none" stroke="#22d3ee" strokeWidth="3" strokeLinecap="round">
                    <path d="M-12 -16q4 -7 8 0M4 -16q4 -7 8 0" />
                </g>
            ) : costume === 3 ? (
                <g fill="#22d3ee">
                    <circle cx="-8" cy="-18" r="5" />
                    <circle cx="8" cy="-18" r="5" />
                </g>
            ) : (
                <g fill="#22d3ee">
                    <rect x="-12" y="-21" width="8" height="8" rx="2" />
                    <rect x="4" y="-21" width="8" height="8" rx="2" />
                </g>
            )}
            <rect x="-20" y="-4" width="40" height="4" fill="#64748b" opacity="0.5" />
        </g>
    );
}

function Dragon({ costume }: { costume: number }) {
    const wingsUp = costume !== 2;
    return (
        <g>
            <path d="M-26 12C-44 20 -56 8 -60 -4L-46 4C-44 0 -40 -2 -34 2z" fill="#16a34a" />
            <polygon points="-62,-8 -52,-6 -58,4" fill="#f97316" />
            {wingsUp ? <path d="M-10 -6C-16 -30 -30 -42 -42 -44C-36 -32 -38 -22 -32 -10z" fill="#86efac" stroke="#16a34a" strokeWidth="2" /> : <path d="M-10 -2C-22 6 -32 22 -40 34C-26 30 -22 24 -12 16z" fill="#86efac" stroke="#16a34a" strokeWidth="2" />}
            <rect x="-14" y="22" width="12" height="14" rx="5" fill="#16a34a" />
            <rect x="8" y="22" width="12" height="14" rx="5" fill="#16a34a" />
            <ellipse cx="0" cy="8" rx="28" ry="21" fill="#22c55e" />
            <ellipse cx="4" cy="14" rx="17" ry="11" fill="#bbf7d0" />
            <g fill="#f97316">
                <polygon points="-18,-10 -12,-20 -6,-12" />
                <polygon points="-4,-12 2,-22 8,-12" />
            </g>
            <circle cx="28" cy="-10" r="17" fill="#22c55e" />
            <ellipse cx="42" cy="-5" rx="13" ry="9" fill="#4ade80" />
            <polygon points="20,-24 24,-38 30,-24" fill="#f97316" />
            <circle cx="30" cy="-15" r="5" fill="#fff" stroke={INK} strokeWidth="1.5" />
            <circle cx="31.5" cy="-15" r={costume === 3 ? 2 : 3} fill={INK} />
            <circle cx="46" cy="-9" r="1.8" fill={INK} />
            {costume === 3 ? <g>
                    <path d="M52 -6Q66 -24 82 -12Q74 -6 86 0Q70 8 52 2z" fill="#f97316" />
                    <path d="M54 -3Q66 -14 74 -6Q68 -2 76 1Q66 4 54 0z" fill="#facc15" />
                </g> : <path d="M38 0q8 5 16 0" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />}
        </g>
    );
}

function Ball({ costume }: { costume: number }) {
    const fill = costume === 2 ? "#3b82f6" : costume === 3 ? "#facc15" : "#ef4444";
    const dark = costume === 2 ? "#1d4ed8" : costume === 3 ? "#ca8a04" : "#b91c1c";
    return (
        <g>
            <circle cx="0" cy="0" r="26" fill={fill} stroke={dark} strokeWidth="2.5" />
            <path d="M-24 -8Q0 -22 24 -8" fill="none" stroke="#fff" strokeWidth="5" opacity="0.8" />
            <path d="M-24 10Q0 24 24 10" fill="none" stroke="#fff" strokeWidth="5" opacity="0.8" />
            <ellipse cx="-10" cy="-14" rx="6" ry="3" fill="#fff" opacity="0.6" transform="rotate(-30 -10 -14)" />
            <Eyes x1={-7} x2={9} y={-1} costume={costume} r={4} />
            {costume === 3 ? <ellipse cx="1" cy="12" rx="3.5" ry="4.5" fill={INK} /> : <path d="M-6 9q7 8 14 0" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />}
        </g>
    );
}

export function SpriteArt({ kind, costume }: { kind: Kind; costume: number }) {
    switch (kind) {
        case "cat":
            return <Cat costume={costume} />;
        case "robot":
            return <Robot costume={costume} />;
        case "dragon":
            return <Dragon costume={costume} />;
        default:
            return <Ball costume={costume} />;
    }
}

const STARS: [number, number, number][] = [[-200, -150, 2], [-120, -90, 1.5], [-60, -160, 2], [20, -120, 1.5], [80, -165, 2.5], [150, -100, 2], [210, -150, 1.5], [-30, -60, 1.5], [212, -62, 2], [-215, -40, 1.5]];

export const BACKDROP_NAMES = ["Meadow", "Beach", "Castle night"];

/** The pictures behind the sprites. They fill the stage, x from -240 to 240 and y from -180 to 180 (y points down here). */
export function BackdropArt({ index }: { index: number }) {
    if (index === 1) {
        return (
            <g>
                <rect x="-240" y="-180" width="480" height="360" fill="#bae6fd" />
                <circle cx="-170" cy="-115" r="30" fill="#fde047" />
                <ellipse cx="60" cy="-120" rx="44" ry="14" fill="#fff" opacity="0.9" />
                <ellipse cx="90" cy="-132" rx="28" ry="12" fill="#fff" opacity="0.9" />
                <rect x="-240" y="-30" width="480" height="90" fill="#38bdf8" />
                <path d="M-240 -10q30 -12 60 0t60 0 60 0 60 0 60 0 60 0 60 0 60 0" fill="none" stroke="#e0f2fe" strokeWidth="4" opacity="0.8" />
                <path d="M-240 20q30 -12 60 0t60 0 60 0 60 0 60 0 60 0 60 0 60 0" fill="none" stroke="#e0f2fe" strokeWidth="4" opacity="0.6" />
                <path d="M-240 60Q-120 40 0 56T240 50V180H-240z" fill="#fde68a" />
                <g>
                    <path d="M170 90q-4 -50 6 -86" fill="none" stroke="#92400e" strokeWidth="7" strokeLinecap="round" />
                    <path d="M176 6q-30 -20 -52 -2M176 6q28 -26 52 -6M176 6q-6 -30 6 -44M176 6q-20 -6 -34 14" fill="none" stroke="#16a34a" strokeWidth="7" strokeLinecap="round" />
                </g>
                <circle cx="-150" cy="130" r="6" fill="#fda4af" />
                <circle cx="-60" cy="150" r="5" fill="#fda4af" />
            </g>
        );
    }
    if (index === 2) {
        return (
            <g>
                <rect x="-240" y="-180" width="480" height="360" fill="#1e1b4b" />
                {STARS.map(([x, y, r], i) => (
                    <circle key={i} cx={x} cy={y} r={r} fill="#fef9c3" />
                ))}
                <circle cx="-165" cy="-110" r="28" fill="#fef3c7" />
                <circle cx="-153" cy="-118" r="24" fill="#1e1b4b" />
                <g fill="#312e81">
                    <rect x="70" y="-60" width="110" height="130" />
                    <rect x="60" y="-96" width="30" height="50" />
                    <rect x="160" y="-96" width="30" height="50" />
                    <rect x="105" y="-110" width="40" height="64" />
                    <polygon points="60,-96 75,-122 90,-96" />
                    <polygon points="160,-96 175,-122 190,-96" />
                    <polygon points="105,-110 125,-140 145,-110" />
                </g>
                <rect x="112" y="-10" width="26" height="40" rx="13" fill="#fbbf24" />
                <rect x="116" y="-84" width="8" height="14" fill="#fbbf24" />
                <rect x="136" y="-84" width="8" height="14" fill="#fbbf24" />
                <path d="M-240 70Q-120 40 0 66T240 70V180H-240z" fill="#312e81" />
                <path d="M-240 120Q-100 96 40 126T240 116V180H-240z" fill="#3730a3" />
            </g>
        );
    }
    return (
        <g>
            <defs>
                <linearGradient id="ss-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#7dd3fc" />
                    <stop offset="1" stopColor="#e0f2fe" />
                </linearGradient>
            </defs>
            <rect x="-240" y="-180" width="480" height="360" fill="url(#ss-sky)" />
            <circle cx="170" cy="-115" r="28" fill="#fde047" />
            <ellipse cx="-120" cy="-110" rx="42" ry="13" fill="#fff" />
            <ellipse cx="-90" cy="-122" rx="26" ry="11" fill="#fff" />
            <path d="M-240 40Q-160 -20 -80 30T60 20T240 40V180H-240z" fill="#86efac" />
            <path d="M-240 90Q-120 50 0 90T240 80V180H-240z" fill="#4ade80" />
            <g>
                <circle cx="-170" cy="120" r="5" fill="#f472b6" />
                <circle cx="-110" cy="140" r="5" fill="#fbbf24" />
                <circle cx="120" cy="125" r="5" fill="#f472b6" />
                <circle cx="190" cy="145" r="5" fill="#fff" />
                <circle cx="30" cy="150" r="5" fill="#fbbf24" />
            </g>
        </g>
    );
}
