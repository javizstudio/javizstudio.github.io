"use client";

import type { ReactNode } from "react";
import type { EraId } from "../../history-time-machine/data";

// Original illustrations, drawn from simple shapes. One scene per era. All use a 400 x 240 picture.

const Stars = ({ n = 30, seed = 3 }: { n?: number; seed?: number }) => (
    <g fill="#fff">
        {Array.from({ length: n }, (_, i) => {
            const x = (i * 97 + seed * 41) % 400;
            const y = (i * 53 + seed * 17) % 150;
            return <circle key={i} cx={x} cy={y} r={0.8 + ((i * 7) % 3) * 0.5} opacity={0.5 + ((i * 11) % 5) / 10} />;
        })}
    </g>
);

const Person = ({ x, y, color = "#92400e", s = 1 }: { x: number; y: number; color?: string; s?: number }) => (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
        <circle cx={0} cy={-26} r={5} fill="#f1c9a5" />
        <path d="M-6 -20 H6 L8 6 H-8 Z" fill={color} />
        <rect x={-6} y={6} width={4} height={10} fill="#78350f" />
        <rect x={2} y={6} width={4} height={10} fill="#78350f" />
    </g>
);

function Deep() {
    return (
        <>
            <rect width={400} height={240} fill="#0b1026" />
            <Stars n={45} />
            <defs>
                <radialGradient id="hb-bang">
                    <stop offset="0" stopColor="#fff7ad" />
                    <stop offset="0.45" stopColor="#fbbf24" />
                    <stop offset="1" stopColor="#f97316" stopOpacity={0} />
                </radialGradient>
            </defs>
            <circle cx={62} cy={62} r={52} fill="url(#hb-bang)" />
            {[0, 40, 80, 120, 160, 200, 240, 280, 320].map((a) => (
                <line key={a} x1={62} y1={62} x2={62 + Math.cos((a * Math.PI) / 180) * 56} y2={62 + Math.sin((a * Math.PI) / 180) * 56} stroke="#fde68a" strokeWidth={2} strokeLinecap="round" opacity={0.7} />
            ))}
            <circle cx={330} cy={58} r={30} fill="#2563eb" />
            <path d="M310 48 q10 -8 18 2 q-4 10 -12 8 q-8 2 -6 -10 Z M338 66 q10 -2 14 6 q-6 8 -14 4 Z" fill="#22c55e" />
            <path d="M245 20 L285 55" stroke="#fb923c" strokeWidth={6} strokeLinecap="round" opacity={0.6} />
            <circle cx={288} cy={58} r={9} fill="#78716c" />
            <path d="M0 200 Q120 170 240 195 T400 190 V240 H0 Z" fill="#166534" />
            <path d="M0 215 Q150 190 400 210 V240 H0 Z" fill="#14532d" />
            {/* a long-necked dinosaur */}
            <g fill="#4d7c0f">
                <ellipse cx={170} cy={178} rx={42} ry={20} />
                <path d="M205 170 Q235 150 232 110 Q232 96 244 98 Q252 100 246 108 Q244 130 232 160 Z" />
                <circle cx={246} cy={101} r={7} />
                <path d="M130 172 Q95 175 70 190 Q100 188 132 186 Z" />
                <rect x={142} y={190} width={11} height={26} rx={4} />
                <rect x={178} y={190} width={11} height={26} rx={4} />
                <rect x={196} y={186} width={11} height={30} rx={4} />
            </g>
            <circle cx={248} cy={99} r={1.6} fill="#111" />
        </>
    );
}

function Stone() {
    return (
        <>
            <defs>
                <linearGradient id="st-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#fcd9a8" />
                    <stop offset="1" stopColor="#fef3c7" />
                </linearGradient>
            </defs>
            <rect width={400} height={240} fill="url(#st-sky)" />
            <circle cx={340} cy={50} r={26} fill="#fbbf24" />
            <path d="M0 150 Q70 90 140 130 Q190 70 260 120 Q330 80 400 140 V240 H0 Z" fill="#a8a29e" />
            <path d="M0 190 Q200 160 400 195 V240 H0 Z" fill="#78716c" />
            {/* the cave */}
            <path d="M25 205 Q25 120 90 118 Q155 120 155 205 Z" fill="#292524" />
            <path d="M75 205 Q90 175 105 205 Z M82 205 Q90 188 98 205 Z" fill="#f97316" />
            <path d="M84 205 Q90 190 96 205 Z" fill="#fde047" />
            {[[55, 150], [68, 142], [118, 148], [130, 160], [48, 170]].map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r={4} fill="#b91c1c" opacity={0.8} />
            ))}
            {/* a mammoth */}
            <g fill="#7c4a21">
                <ellipse cx={275} cy={172} rx={52} ry={30} />
                <circle cx={325} cy={160} r={20} />
                <path d="M340 160 Q362 170 355 200 Q348 204 346 196 Q352 178 336 170 Z" />
                <rect x={236} y={190} width={14} height={30} rx={5} />
                <rect x={262} y={194} width={14} height={28} rx={5} />
                <rect x={288} y={194} width={14} height={28} rx={5} />
                <rect x={310} y={190} width={14} height={30} rx={5} />
            </g>
            <path d="M338 172 Q352 190 338 206" stroke="#fef3c7" strokeWidth={5} fill="none" strokeLinecap="round" />
            <circle cx={330} cy={155} r={2} fill="#111" />
            <Person x={185} y={205} color="#b45309" />
            <line x1={197} y1={150} x2={197} y2={210} stroke="#78350f" strokeWidth={3} />
            <path d="M197 150 l-3 8 h6 Z" fill="#d6d3d1" />
        </>
    );
}

function Cities() {
    return (
        <>
            <rect width={400} height={240} fill="#fde7a8" />
            <circle cx={60} cy={55} r={28} fill="#fb923c" opacity={0.85} />
            <rect y={185} width={400} height={55} fill="#d6a964" />
            <path d="M0 200 Q100 188 200 205 T400 198 V215 Q300 225 200 215 T0 220 Z" fill="#38bdf8" />
            {/* a ziggurat */}
            <g stroke="#7c4a21" strokeWidth={1.5}>
                <rect x={150} y={150} width={140} height={36} fill="#c08a4a" />
                <rect x={170} y={120} width={100} height={30} fill="#cf9a5a" />
                <rect x={190} y={92} width={60} height={28} fill="#dcab6c" />
                <rect x={206} y={72} width={28} height={20} fill="#e6b97a" />
            </g>
            <path d="M205 186 L225 150 L245 186 Z" fill="#8b5a2b" />
            <path d="M218 150 L225 120 L232 150 Z" fill="#8b5a2b" opacity={0.8} />
            {/* houses */}
            {[[20, 150, 50], [75, 160, 40], [310, 155, 55], [370, 165, 28]].map(([x, y, w], i) => (
                <g key={i}>
                    <rect x={x} y={y} width={w} height={186 - y} fill="#d9a066" stroke="#7c4a21" strokeWidth={1.5} />
                    <rect x={x + w / 2 - 4} y={y + 14} width={8} height={12} fill="#5b3a1a" />
                </g>
            ))}
            {/* palm */}
            <rect x={285} y={115} width={5} height={70} fill="#7c4a21" />
            {[-40, -15, 15, 40].map((a) => (
                <path key={a} d="M0 0 Q18 -14 34 2" transform={`translate(288 115) rotate(${a})`} stroke="#16a34a" strokeWidth={5} fill="none" strokeLinecap="round" />
            ))}
            {/* a clay tablet */}
            <rect x={160} y={198} width={46} height={30} rx={4} fill="#c98f52" stroke="#7c4a21" strokeWidth={1.5} />
            {[0, 1, 2].map((i) => (
                <g key={i} stroke="#5b3a1a" strokeWidth={2} strokeLinecap="round">
                    <line x1={168} y1={206 + i * 7} x2={176} y2={208 + i * 7} />
                    <line x1={182} y1={205 + i * 7} x2={196} y2={205 + i * 7} />
                </g>
            ))}
        </>
    );
}

function Egypt() {
    return (
        <>
            <defs>
                <linearGradient id="eg-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#7dd3fc" />
                    <stop offset="1" stopColor="#fef3c7" />
                </linearGradient>
            </defs>
            <rect width={400} height={240} fill="url(#eg-sky)" />
            <circle cx={320} cy={55} r={30} fill="#fde047" />
            <rect y={150} width={400} height={90} fill="#f3d58a" />
            <path d="M40 160 L130 55 L220 160 Z" fill="#e0b25a" />
            <path d="M130 55 L220 160 L165 160 Z" fill="#c9983f" />
            <path d="M190 160 L255 90 L320 160 Z" fill="#e8bf70" />
            <path d="M255 90 L320 160 L280 160 Z" fill="#cfa04f" />
            <path d="M0 190 Q100 178 200 192 T400 186 V225 Q300 235 200 224 T0 228 Z" fill="#38bdf8" />
            {/* a sailing boat */}
            <path d="M90 200 H170 Q160 214 100 214 Z" fill="#92400e" />
            <rect x={128} y={150} width={3} height={52} fill="#78350f" />
            <path d="M131 152 L131 196 L168 196 Z" fill="#fff7ed" stroke="#d6b88a" />
            <path d="M125 152 L125 192 L96 192 Z" fill="#fde7c0" stroke="#d6b88a" />
            {/* palms */}
            {[[345, 168], [372, 176]].map(([x, y], i) => (
                <g key={i}>
                    <rect x={x} y={y - 38} width={4} height={40} fill="#7c4a21" />
                    {[-50, -20, 20, 50].map((a) => (
                        <path key={a} d="M0 0 Q14 -12 28 2" transform={`translate(${x + 2} ${y - 38}) rotate(${a})`} stroke="#15803d" strokeWidth={4} fill="none" strokeLinecap="round" />
                    ))}
                </g>
            ))}
            {/* an eye symbol, like a hieroglyph */}
            <g transform="translate(24 205)">
                <rect x={-4} y={-14} width={58} height={34} rx={5} fill="#d6b88a" stroke="#92400e" />
                <path d="M6 3 Q24 -9 42 3 Q24 15 6 3 Z" fill="#fff" stroke="#1e3a8a" strokeWidth={2} />
                <circle cx={24} cy={3} r={4.5} fill="#1e3a8a" />
            </g>
        </>
    );
}

function China() {
    return (
        <>
            <defs>
                <linearGradient id="cn-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#fecaca" />
                    <stop offset="1" stopColor="#fff7ed" />
                </linearGradient>
            </defs>
            <rect width={400} height={240} fill="url(#cn-sky)" />
            <circle cx={90} cy={60} r={30} fill="#ef4444" opacity={0.85} />
            <path d="M0 150 Q60 70 130 120 Q200 50 270 110 Q340 60 400 120 V240 H0 Z" fill="#a7c4bc" />
            <path d="M0 190 Q80 130 160 170 Q240 110 320 160 Q370 140 400 160 V240 H0 Z" fill="#6b9080" />
            {/* the wall */}
            <path d="M0 178 L50 160 L100 170 L150 140 L200 150 L250 120 L300 130 L350 105 L400 112" stroke="#9a3412" strokeWidth={9} fill="none" strokeLinejoin="round" />
            <path d="M0 178 L50 160 L100 170 L150 140 L200 150 L250 120 L300 130 L350 105 L400 112" stroke="#f59e0b" strokeWidth={3} fill="none" strokeDasharray="6 6" strokeLinejoin="round" />
            {[[150, 140], [250, 120], [350, 105]].map(([x, y], i) => (
                <g key={i}>
                    <rect x={x - 11} y={y - 26} width={22} height={26} fill="#b45309" stroke="#7c2d12" strokeWidth={1.5} />
                    <rect x={x - 5} y={y - 20} width={10} height={9} fill="#451a03" />
                    <path d={`M${x - 15} ${y - 26} H${x + 15} L${x + 10} ${y - 33} H${x - 10} Z`} fill="#7c2d12" />
                </g>
            ))}
            {/* a pagoda */}
            <g stroke="#7f1d1d" strokeWidth={1.5}>
                {[0, 1, 2].map((i) => (
                    <g key={i}>
                        <rect x={55 + i * 5} y={175 - i * 28 - 20} width={40 - i * 10} height={20} fill="#fde68a" />
                        <path d={`M${43 + i * 5} ${175 - i * 28 - 20} Q${75} ${175 - i * 28 - 36} ${107 - i * 5} ${175 - i * 28 - 20} Z`} fill="#dc2626" />
                    </g>
                ))}
            </g>
            {/* lanterns */}
            {[[200, 205], [240, 215], [280, 205]].map(([x, y], i) => (
                <g key={i}>
                    <line x1={x} y1={y - 22} x2={x} y2={y - 10} stroke="#7f1d1d" />
                    <ellipse cx={x} cy={y} rx={11} ry={13} fill="#ef4444" stroke="#7f1d1d" />
                    <rect x={x - 5} y={y - 14} width={10} height={3} fill="#facc15" />
                </g>
            ))}
        </>
    );
}

function Classical() {
    return (
        <>
            <defs>
                <linearGradient id="cl-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#38bdf8" />
                    <stop offset="1" stopColor="#e0f2fe" />
                </linearGradient>
            </defs>
            <rect width={400} height={240} fill="url(#cl-sky)" />
            <circle cx={340} cy={45} r={24} fill="#fde047" />
            <path d="M0 165 Q100 150 200 165 T400 160 V240 H0 Z" fill="#60a5fa" />
            <path d="M0 190 Q120 175 240 190 T400 185 V240 H0 Z" fill="#a3b18a" />
            {/* the temple */}
            <g stroke="#a8a29e" strokeWidth={1.5}>
                <rect x={50} y={182} width={200} height={10} fill="#f5f5f4" />
                <rect x={58} y={192} width={184} height={10} fill="#e7e5e4" />
                {[0, 1, 2, 3, 4, 5].map((i) => (
                    <rect key={i} x={68 + i * 32} y={100} width={14} height={82} fill="#fafaf9" />
                ))}
                <rect x={58} y={90} width={184} height={12} fill="#f5f5f4" />
                <path d="M54 90 L150 48 L246 90 Z" fill="#f5f5f4" />
                <path d="M92 86 L150 62 L208 86 Z" fill="#fca5a5" opacity={0.7} />
            </g>
            {/* arches of a Roman aqueduct */}
            <g fill="#d6a56a" stroke="#92400e" strokeWidth={1.5}>
                <rect x={270} y={120} width={130} height={18} />
                {[0, 1, 2].map((i) => (
                    <path key={i} d={`M${275 + i * 42} 200 V165 Q${296 + i * 42} 135 ${317 + i * 42} 165 V200 Z`} fill="#87ceeb" />
                ))}
                <rect x={270} y={138} width={130} height={62} fill="none" />
            </g>
            <path d="M270 138 H400 V200 H270 Z" fill="none" />
            {/* olive tree */}
            <rect x={14} y={150} width={6} height={44} fill="#78350f" />
            <circle cx={17} cy={140} r={20} fill="#65a30d" />
            <circle cx={30} cy={152} r={14} fill="#84cc16" />
        </>
    );
}

function Americas() {
    return (
        <>
            <defs>
                <linearGradient id="am-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#fdba74" />
                    <stop offset="1" stopColor="#fef9c3" />
                </linearGradient>
            </defs>
            <rect width={400} height={240} fill="url(#am-sky)" />
            <circle cx={330} cy={60} r={26} fill="#fb923c" />
            <path d="M0 150 Q60 90 120 130 Q170 80 230 125 Q300 85 400 135 V240 H0 Z" fill="#15803d" />
            <rect y={190} width={400} height={50} fill="#166534" />
            {/* the stepped pyramid */}
            <g stroke="#57534e" strokeWidth={1.5}>
                <rect x={110} y={165} width={180} height={28} fill="#a8a29e" />
                <rect x={128} y={140} width={144} height={25} fill="#b6b0aa" />
                <rect x={146} y={115} width={108} height={25} fill="#c4bfb9" />
                <rect x={164} y={90} width={72} height={25} fill="#d4d0cb" />
                <rect x={182} y={62} width={36} height={28} fill="#e7e5e4" />
                <rect x={192} y={72} width={16} height={18} fill="#44403c" />
                <path d="M190 62 H210 L214 54 H186 Z" fill="#b91c1c" />
                <path d="M184 193 L200 62 L216 193 Z" fill="#8b857f" stroke="none" opacity={0.55} />
            </g>
            {Array.from({ length: 12 }, (_, i) => (
                <line key={i} x1={187 + i * 0.5} y1={188 - i * 10.5} x2={213 - i * 0.5} y2={188 - i * 10.5} stroke="#57534e" strokeWidth={1} />
            ))}
            {/* jungle trees */}
            {[[40, 190], [75, 200], [330, 195], [365, 205]].map(([x, y], i) => (
                <g key={i}>
                    <rect x={x - 3} y={y - 50} width={6} height={50} fill="#78350f" />
                    <circle cx={x} cy={y - 58} r={24} fill="#22c55e" />
                    <circle cx={x + 14} cy={y - 48} r={16} fill="#16a34a" />
                </g>
            ))}
            {/* a parrot */}
            <g transform="translate(300 100)">
                <ellipse cx={0} cy={0} rx={9} ry={6} fill="#ef4444" />
                <circle cx={9} cy={-4} r={4.5} fill="#ef4444" />
                <path d="M13 -4 l5 2 l-5 2 Z" fill="#facc15" />
                <path d="M-8 0 L-24 8 L-10 4 Z" fill="#2563eb" />
            </g>
        </>
    );
}

function Medieval() {
    return (
        <>
            <defs>
                <linearGradient id="md-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#4c1d95" />
                    <stop offset="1" stopColor="#fbcfe8" />
                </linearGradient>
            </defs>
            <rect width={400} height={240} fill="url(#md-sky)" />
            <Stars n={14} seed={5} />
            <circle cx={350} cy={42} r={14} fill="#fef9c3" />
            <rect y={185} width={400} height={55} fill="#d6b26a" />
            {/* a castle */}
            <g stroke="#475569" strokeWidth={1.5}>
                <rect x={10} y={110} width={52} height={78} fill="#94a3b8" />
                <path d="M10 110 V100 H20 V108 H28 V100 H38 V108 H46 V100 H56 V110 Z" fill="#94a3b8" />
                <rect x={30} y={140} width={12} height={48} rx={6} fill="#1e293b" />
                <rect x={26} y={122} width={6} height={12} fill="#1e293b" />
                <rect x={64} y={130} width={44} height={58} fill="#a1aab8" />
                <path d="M64 130 V122 H72 V128 H80 V122 H88 V128 H96 V122 H108 V130 Z" fill="#a1aab8" />
            </g>
            <line x1={36} y1={100} x2={36} y2={76} stroke="#334155" strokeWidth={2} />
            <path d="M36 76 L56 82 L36 88 Z" fill="#ef4444" />
            {/* a domed library with a minaret */}
            <g stroke="#0f766e" strokeWidth={1.5}>
                <rect x={150} y={140} width={110} height={48} fill="#f8fafc" />
                <path d="M160 140 Q205 70 250 140 Z" fill="#14b8a6" />
                <rect x={202} y={72} width={6} height={12} fill="#facc15" stroke="none" />
                <circle cx={205} cy={70} r={4} fill="#facc15" stroke="none" />
                <path d="M176 188 V160 Q190 142 204 160 V188 Z M214 188 V160 Q228 142 242 160 V188 Z" fill="#0f766e" />
                <rect x={268} y={90} width={14} height={98} fill="#f1f5f9" />
                <path d="M266 90 H284 L275 66 Z" fill="#14b8a6" />
                <rect x={270} y={110} width={6} height={10} fill="#0f766e" stroke="none" />
            </g>
            {/* a yurt */}
            <g stroke="#78350f" strokeWidth={1.5}>
                <rect x={310} y={160} width={76} height={28} fill="#fafaf9" />
                <path d="M304 160 L348 124 L392 160 Z" fill="#e7e5e4" />
                <path d="M334 188 V168 Q348 160 362 168 V188 Z" fill="#b45309" />
                <line x1={348} y1={124} x2={348} y2={112} />
            </g>
            <path d="M352 112 L366 116 L352 120 Z" fill="#2563eb" />
            {/* a camel */}
            <g fill="#c08a4a" transform="translate(120 205)">
                <ellipse cx={0} cy={0} rx={22} ry={9} />
                <circle cx={-8} cy={-12} r={7} />
                <circle cx={6} cy={-13} r={7} />
                <path d="M20 -2 Q30 -14 28 -26 Q36 -28 34 -20 Q34 -6 26 6 Z" />
                <rect x={-18} y={6} width={4} height={16} />
                <rect x={-8} y={6} width={4} height={16} />
                <rect x={8} y={6} width={4} height={16} />
                <rect x={16} y={6} width={4} height={16} />
            </g>
        </>
    );
}

function Exploration() {
    return (
        <>
            <defs>
                <linearGradient id="ex-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#7dd3fc" />
                    <stop offset="1" stopColor="#fde68a" />
                </linearGradient>
            </defs>
            <rect width={400} height={240} fill="url(#ex-sky)" />
            <circle cx={70} cy={140} r={26} fill="#fb923c" opacity={0.9} />
            <rect y={150} width={400} height={90} fill="#0369a1" />
            <path d="M0 160 Q25 150 50 160 T100 160 T150 160 T200 160 T250 160 T300 160 T350 160 T400 160 V240 H0 Z" fill="#0284c7" />
            <path d="M0 195 Q25 185 50 195 T100 195 T150 195 T200 195 T250 195 T300 195 T350 195 T400 195 V240 H0 Z" fill="#075985" />
            {/* a ship */}
            <g stroke="#451a03" strokeWidth={1.5}>
                <path d="M130 170 H290 Q280 205 190 205 Q150 205 130 170 Z" fill="#92400e" />
                <rect x={188} y={60} width={4} height={112} fill="#78350f" />
                <rect x={238} y={80} width={4} height={92} fill="#78350f" />
                <path d="M192 66 Q250 90 192 150 Z" fill="#fff7ed" />
                <path d="M190 66 Q140 90 190 150 Z" fill="#fde7c0" />
                <path d="M242 86 Q282 106 242 150 Z" fill="#fff7ed" />
                <path d="M192 60 L214 66 L192 72 Z" fill="#dc2626" />
            </g>
            <path d="M196 100 l16 0 M196 120 l24 0" stroke="#b91c1c" strokeWidth={4} />
            {/* a compass rose */}
            <g transform="translate(335 60)">
                <circle r={26} fill="#fef3c7" stroke="#92400e" strokeWidth={2} />
                <path d="M0 -22 L5 0 L0 22 L-5 0 Z" fill="#dc2626" />
                <path d="M-22 0 L0 -5 L22 0 L0 5 Z" fill="#1e3a8a" />
                <circle r={3} fill="#facc15" />
            </g>
            {/* distant land */}
            <path d="M300 152 Q330 130 360 150 Q380 138 400 152 Z" fill="#15803d" />
        </>
    );
}

function Renaissance() {
    return (
        <>
            <rect width={400} height={240} fill="#fef3c7" />
            <rect y={170} width={400} height={70} fill="#a16207" />
            {/* a window with a view of a dome */}
            <g>
                <path d="M250 170 V70 Q300 20 350 70 V170 Z" fill="#bae6fd" stroke="#78350f" strokeWidth={5} />
                <path d="M250 170 V130 Q300 110 350 135 V170 Z" fill="#86efac" />
                <path d="M282 170 V135 Q300 108 318 135 V170 Z" fill="#fde68a" />
                <path d="M286 135 Q300 100 314 135 Z" fill="#ef4444" />
                <rect x={299} y={95} width={2} height={10} fill="#78350f" />
                <line x1={300} y1={170} x2={300} y2={50} stroke="#78350f" strokeWidth={4} />
                <line x1={250} y1={110} x2={350} y2={110} stroke="#78350f" strokeWidth={4} />
            </g>
            {/* a printing press */}
            <g stroke="#451a03" strokeWidth={2}>
                <rect x={50} y={180} width={130} height={14} fill="#92400e" />
                <rect x={62} y={90} width={10} height={90} fill="#b45309" />
                <rect x={158} y={90} width={10} height={90} fill="#b45309" />
                <rect x={56} y={80} width={118} height={14} fill="#b45309" />
                <rect x={108} y={94} width={10} height={52} fill="#78350f" />
                <rect x={78} y={146} width={70} height={9} fill="#6b7280" />
                <rect x={84} y={158} width={58} height={22} fill="#f5f5f4" />
                <line x1={113} y1={50} x2={113} y2={80} stroke="#78350f" strokeWidth={5} />
                <line x1={90} y1={50} x2={136} y2={50} stroke="#78350f" strokeWidth={5} strokeLinecap="round" />
            </g>
            {/* books */}
            <g stroke="#451a03" strokeWidth={1.5}>
                <rect x={200} y={164} width={70} height={10} fill="#1d4ed8" />
                <rect x={206} y={154} width={60} height={10} fill="#b91c1c" />
                <rect x={202} y={144} width={64} height={10} fill="#15803d" />
            </g>
            <g transform="translate(300 205)">
                <path d="M-40 0 Q-20 -10 0 0 Q20 -10 40 0 V22 Q20 12 0 22 Q-20 12 -40 22 Z" fill="#fff7ed" stroke="#78350f" strokeWidth={2} />
                <path d="M-34 6 Q-20 0 -6 6 M-34 12 Q-20 6 -6 12 M6 6 Q20 0 34 6 M6 12 Q20 6 34 12" stroke="#57534e" strokeWidth={1.5} fill="none" />
            </g>
        </>
    );
}

function Industrial() {
    return (
        <>
            <defs>
                <linearGradient id="in-sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#94a3b8" />
                    <stop offset="1" stopColor="#e2e8f0" />
                </linearGradient>
            </defs>
            <rect width={400} height={240} fill="url(#in-sky)" />
            {/* smoke */}
            <g fill="#cbd5e1" opacity={0.9}>
                <circle cx={110} cy={52} r={16} />
                <circle cx={132} cy={36} r={20} />
                <circle cx={160} cy={24} r={22} />
                <circle cx={230} cy={58} r={14} />
                <circle cx={252} cy={42} r={18} />
            </g>
            <rect y={185} width={400} height={55} fill="#57534e" />
            {/* the factory */}
            <g stroke="#3f2d20" strokeWidth={1.5}>
                <rect x={30} y={120} width={260} height={66} fill="#b45309" />
                <path d="M30 120 L60 96 V120 M60 120 L90 96 V120 M90 120 L120 96 V120 M120 120 L150 96 V120 M150 120 L180 96 V120 M180 120 L210 96 V120 M210 120 L240 96 V120 M240 120 L270 96 V120 Z" fill="#92400e" />
                <rect x={96} y={60} width={16} height={60} fill="#7c2d12" />
                <rect x={226} y={70} width={16} height={50} fill="#7c2d12" />
            </g>
            {[0, 1, 2, 3, 4, 5].map((i) => (
                <rect key={i} x={46 + i * 40} y={140} width={20} height={22} fill="#fde68a" stroke="#3f2d20" />
            ))}
            {/* rails and a steam train */}
            <rect y={212} width={400} height={5} fill="#292524" />
            {Array.from({ length: 20 }, (_, i) => (
                <rect key={i} x={i * 21} y={216} width={8} height={9} fill="#57534e" />
            ))}
            <g stroke="#111827" strokeWidth={1.5}>
                <rect x={250} y={170} width={90} height={32} rx={4} fill="#1f2937" />
                <rect x={316} y={150} width={44} height={52} fill="#dc2626" />
                <rect x={324} y={158} width={18} height={16} fill="#bae6fd" />
                <rect x={262} y={146} width={16} height={26} fill="#111827" />
                <path d="M255 146 H285 L278 138 H262 Z" fill="#111827" />
                <circle cx={274} cy={206} r={10} fill="#374151" />
                <circle cx={306} cy={206} r={10} fill="#374151" />
                <circle cx={344} cy={206} r={8} fill="#374151" />
                <rect x={350} y={186} width={46} height={16} fill="#78350f" />
                <circle cx={364} cy={206} r={8} fill="#374151" />
                <circle cx={384} cy={206} r={8} fill="#374151" />
            </g>
            <g fill="#e2e8f0">
                <circle cx={270} cy={128} r={8} />
                <circle cx={282} cy={112} r={11} />
            </g>
        </>
    );
}

function Modern() {
    return (
        <>
            <rect width={400} height={240} fill="#020617" />
            <Stars n={55} seed={9} />
            <circle cx={300} cy={60} r={34} fill="#2563eb" />
            <path d="M278 46 q14 -10 26 2 q-6 14 -16 10 q-12 2 -10 -12 Z M306 68 q12 -2 18 8 q-8 10 -18 4 Z" fill="#22c55e" />
            <path d="M270 70 Q300 60 330 80" stroke="#fff" strokeWidth={5} fill="none" opacity={0.55} strokeLinecap="round" />
            <path d="M0 200 Q100 170 220 190 T400 180 V240 H0 Z" fill="#a8a29e" />
            <path d="M0 220 Q150 195 400 215 V240 H0 Z" fill="#78716c" />
            {[[60, 214, 12], [330, 206, 9], [250, 222, 7]].map(([x, y, r], i) => (
                <ellipse key={i} cx={x} cy={y} rx={r * 1.6} ry={r * 0.5} fill="#57534e" />
            ))}
            {/* the lander */}
            <g stroke="#78716c" strokeWidth={1.5}>
                <path d="M122 150 H198 L208 120 H112 Z" fill="#fbbf24" />
                <rect x={118} y={96} width={84} height={28} rx={8} fill="#e5e7eb" />
                <rect x={132} y={104} width={20} height={12} rx={5} fill="#1e293b" />
                <line x1={116} y1={150} x2={92} y2={196} />
                <line x1={204} y1={150} x2={228} y2={196} />
                <line x1={150} y1={150} x2={140} y2={196} />
                <line x1={170} y1={150} x2={180} y2={196} />
                <ellipse cx={92} cy={198} rx={12} ry={3} fill="#d6d3d1" />
                <ellipse cx={228} cy={198} rx={12} ry={3} fill="#d6d3d1" />
                <path d="M144 150 L150 150 L139 196 L133 196 Z" fill="#e5e7eb" stroke="none" />
            </g>
            {/* an astronaut */}
            <g transform="translate(290 190)">
                <rect x={-8} y={-26} width={16} height={22} rx={5} fill="#f1f5f9" />
                <circle cx={0} cy={-34} r={9} fill="#f8fafc" />
                <rect x={-5} y={-38} width={10} height={7} rx={3} fill="#f59e0b" />
                <rect x={-8} y={-4} width={6} height={14} fill="#e2e8f0" />
                <rect x={2} y={-4} width={6} height={14} fill="#e2e8f0" />
                <rect x={-13} y={-24} width={6} height={14} rx={3} fill="#e2e8f0" />
                <rect x={7} y={-24} width={6} height={14} rx={3} fill="#e2e8f0" />
            </g>
        </>
    );
}

function Digital() {
    return (
        <>
            <defs>
                <linearGradient id="dg-bg" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#134e4a" />
                    <stop offset="1" stopColor="#1e1b4b" />
                </linearGradient>
            </defs>
            <rect width={400} height={240} fill="url(#dg-bg)" />
            {/* a globe with a network */}
            <g transform="translate(110 110)">
                <circle r={70} fill="#0ea5e9" />
                <path d="M-50 -30 q20 -20 40 -5 q-5 20 -25 20 q-18 5 -15 -15 Z M10 10 q25 -5 38 15 q-12 25 -30 15 q-14 -8 -8 -30 Z" fill="#22c55e" />
                <ellipse rx={70} ry={26} fill="none" stroke="#bae6fd" strokeWidth={1.5} opacity={0.7} />
                <ellipse rx={26} ry={70} fill="none" stroke="#bae6fd" strokeWidth={1.5} opacity={0.7} />
                {[[-40, -30], [30, -40], [50, 10], [-10, 50], [-55, 20]].map(([x, y], i) => (
                    <g key={i}>
                        <line x1={0} y1={0} x2={x} y2={y} stroke="#fde047" strokeWidth={1.5} />
                        <circle cx={x} cy={y} r={5} fill="#fde047" />
                    </g>
                ))}
                <circle r={6} fill="#f97316" />
            </g>
            {/* a laptop */}
            <g stroke="#0f172a" strokeWidth={2}>
                <rect x={215} y={96} width={120} height={78} rx={6} fill="#1e293b" />
                <rect x={223} y={104} width={104} height={62} fill="#7dd3fc" />
                <path d="M205 174 H345 L335 188 H215 Z" fill="#94a3b8" />
                <rect x={228} y={110} width={60} height={8} rx={3} fill="#fff" stroke="none" />
                <rect x={228} y={124} width={94} height={6} rx={3} fill="#e0f2fe" stroke="none" />
                <rect x={228} y={136} width={80} height={6} rx={3} fill="#e0f2fe" stroke="none" />
                <circle cx={300} cy={152} r={8} fill="#f43f5e" stroke="none" />
            </g>
            {/* a phone */}
            <g stroke="#0f172a" strokeWidth={2}>
                <rect x={350} y={120} width={36} height={66} rx={7} fill="#1e293b" />
                <rect x={354} y={128} width={28} height={48} fill="#a5f3fc" />
            </g>
            {/* wifi arcs */}
            <g stroke="#fde047" strokeWidth={3} fill="none" strokeLinecap="round">
                <path d="M258 62 q28 -22 56 0" />
                <path d="M270 74 q16 -12 32 0" />
                <circle cx={286} cy={86} r={3} fill="#fde047" />
            </g>
        </>
    );
}

const SCENES: Record<EraId, () => ReactNode> = {
    deep: Deep, stone: Stone, cities: Cities, egypt: Egypt, china: China, classical: Classical, americas: Americas,
    medieval: Medieval, exploration: Exploration, renaissance: Renaissance, industrial: Industrial, modern: Modern, digital: Digital,
};

export function EraScene({ id, label }: { id: EraId; label: string }) {
    const Scene = SCENES[id];
    return (
        <svg viewBox="0 0 400 240" className="block w-full rounded-3xl border-4 border-[#1e293b]" role="img" aria-label={label}>
            <Scene />
        </svg>
    );
}

/** The time machine itself: a round pod with a clock face and a spinning ring. */
export function TimeMachineIcon({ spin = false, size = 64 }: { spin?: boolean; size?: number }) {
    return (
        <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label="The time machine">
            <ellipse cx={50} cy={90} rx={30} ry={6} fill="#0f172a" opacity={0.25} />
            <g className={spin ? "animate-spin" : ""} style={{ transformOrigin: "50px 50px", animationDuration: "1.2s" }}>
                <ellipse cx={50} cy={50} rx={46} ry={14} fill="none" stroke="#f97316" strokeWidth={5} strokeDasharray="14 8" />
            </g>
            <circle cx={50} cy={50} r={30} fill="#1e3a8a" stroke="#0f172a" strokeWidth={3} />
            <circle cx={50} cy={50} r={22} fill="#fef3c7" stroke="#0f172a" strokeWidth={2} />
            <line x1={50} y1={50} x2={50} y2={34} stroke="#0f172a" strokeWidth={3} strokeLinecap="round" />
            <line x1={50} y1={50} x2={62} y2={56} stroke="#dc2626" strokeWidth={3} strokeLinecap="round" />
            <circle cx={50} cy={50} r={3} fill="#0f172a" />
            <path d="M36 30 Q50 14 64 30" fill="none" stroke="#7dd3fc" strokeWidth={4} strokeLinecap="round" />
        </svg>
    );
}
