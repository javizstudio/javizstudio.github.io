"use client";

import { BAND_HEX, LED_VF, bandsOf, fmtAmps, fmtOhms, fmtVolts, propsOf, type Part, type PartState } from "../../circuit-lab/engine";

export const CELL = 40;
const LED_HEX = { red: "#ef4444", yellow: "#facc15", green: "#22c55e", blue: "#3b82f6" } as const;

function Leads({ from = 40, to = 120 }: { from?: number; to?: number }) {
    return (
        <g stroke="#94a3b8" strokeWidth={5} strokeLinecap="round">
            <line x1={0} y1={0} x2={from} y2={0} />
            <line x1={to} y1={0} x2={4 * CELL} y2={0} />
        </g>
    );
}

function Smoke({ x = 80 }: { x?: number }) {
    return (
        <g opacity={0.7}>
            <circle cx={x - 8} cy={-30} r={9} fill="#64748b" />
            <circle cx={x + 6} cy={-40} r={11} fill="#94a3b8" />
            <circle cx={x - 2} cy={-54} r={9} fill="#cbd5e1" />
        </g>
    );
}

/** One part drawn in its own coordinates: terminal a at (0, 0), terminal b at (160, 0), wiper w at (80, 80) */
export function PartArt({ part, st, t, hideOhms = false }: { part: Part; st?: PartState; t: number; hideOhms?: boolean }) {
    const p = propsOf(part);
    const burnt = !!st?.burnt;
    const level = st?.level ?? 0;
    const label = (text: string, color = "#cbd5e1") => (
        <text x={80} y={46} textAnchor="middle" fontSize={13} fontWeight={700} fill={color} style={{ pointerEvents: "none" }}>
            {text}
        </text>
    );
    switch (part.kind) {
        case "cell": {
            const n = Math.max(1, Math.min(6, Math.round(p.cells ?? 1)));
            const w = 80 / n;
            return (
                <g>
                    <Leads />
                    {Array.from({ length: n }, (_, k) => (
                        <g key={k}>
                            <rect x={40 + k * w + 1} y={-15} width={w - 2} height={30} rx={5} fill="#16a34a" stroke="#14532d" strokeWidth={2} />
                            <rect x={40 + k * w + w - 5} y={-6} width={4} height={12} fill="#bbf7d0" />
                        </g>
                    ))}
                    <text x={30} y={-8} textAnchor="middle" fontSize={16} fontWeight={800} fill="#f87171">
                        +
                    </text>
                    <text x={130} y={-8} textAnchor="middle" fontSize={16} fontWeight={800} fill="#93c5fd">
                        −
                    </text>
                    {label(`${(1.5 * n).toFixed(1)} V`)}
                </g>
            );
        }
        case "battery9":
            return (
                <g>
                    <Leads />
                    <rect x={38} y={-20} width={84} height={40} rx={6} fill="#334155" stroke="#0f172a" strokeWidth={2} />
                    <rect x={38} y={-20} width={84} height={12} rx={6} fill="#facc15" />
                    <text x={80} y={13} textAnchor="middle" fontSize={20} fontWeight={900} fill="#f8fafc">
                        9 V
                    </text>
                    <text x={28} y={-8} textAnchor="middle" fontSize={16} fontWeight={800} fill="#f87171">
                        +
                    </text>
                    <text x={132} y={-8} textAnchor="middle" fontSize={16} fontWeight={800} fill="#93c5fd">
                        −
                    </text>
                </g>
            );
        case "supply":
            return (
                <g>
                    <Leads from={28} to={132} />
                    <rect x={28} y={-26} width={104} height={52} rx={8} fill="#1e293b" stroke="#38bdf8" strokeWidth={2.5} />
                    <rect x={36} y={-18} width={88} height={24} rx={4} fill="#052e16" />
                    <text x={80} y={0} textAnchor="middle" fontSize={17} fontWeight={800} fill="#4ade80" fontFamily="monospace">
                        {(p.volts ?? 0).toFixed(1)} V
                    </text>
                    <text x={40} y={21} fontSize={14} fontWeight={800} fill="#f87171">
                        +
                    </text>
                    <text x={114} y={21} fontSize={14} fontWeight={800} fill="#93c5fd">
                        −
                    </text>
                    <circle cx={80} cy={15} r={7} fill="#64748b" stroke="#cbd5e1" strokeWidth={2} />
                    <line x1={80} y1={15} x2={80 + 5 * Math.sin(((p.volts ?? 0) / (p.max ?? 12)) * 4)} y2={15 - 5 * Math.cos(((p.volts ?? 0) / (p.max ?? 12)) * 4)} stroke="#f8fafc" strokeWidth={2} />
                </g>
            );
        case "switch":
            return (
                <g>
                    <Leads />
                    <rect x={30} y={-6} width={100} height={12} rx={4} fill="#475569" opacity={0.5} />
                    <circle cx={40} cy={0} r={6} fill="#cbd5e1" />
                    <circle cx={120} cy={0} r={6} fill="#cbd5e1" />
                    <line x1={40} y1={0} x2={p.closed ? 120 : 108} y2={p.closed ? 0 : -30} stroke="#f59e0b" strokeWidth={7} strokeLinecap="round" />
                    {label(p.closed ? "ON" : "OFF", p.closed ? "#4ade80" : "#fca5a5")}
                </g>
            );
        case "button":
            return (
                <g>
                    <Leads />
                    <rect x={48} y={-8} width={64} height={16} rx={4} fill="#475569" />
                    <circle cx={80} cy={p.closed ? -4 : -14} r={18} fill={p.closed ? "#b91c1c" : "#ef4444"} stroke="#7f1d1d" strokeWidth={3} />
                    {label("hold me", "#94a3b8")}
                </g>
            );
        case "switch2": {
            const tx = p.up ? 40 : 120;
            return (
                <g>
                    <Leads from={36} to={124} />
                    <line x1={80} y1={80} x2={80} y2={20} stroke="#94a3b8" strokeWidth={5} strokeLinecap="round" />
                    <rect x={30} y={-14} width={100} height={42} rx={8} fill="#475569" opacity={0.55} />
                    <circle cx={40} cy={-2} r={6} fill="#cbd5e1" />
                    <circle cx={120} cy={-2} r={6} fill="#cbd5e1" />
                    <circle cx={80} cy={20} r={6} fill="#cbd5e1" />
                    <line x1={80} y1={20} x2={tx} y2={-2} stroke="#f59e0b" strokeWidth={6} strokeLinecap="round" />
                    <text x={16} y={22} fontSize={11} fill="#94a3b8" fontWeight={700}>
                        a
                    </text>
                    <text x={144} y={22} fontSize={11} fill="#94a3b8" fontWeight={700}>
                        b
                    </text>
                    <text x={92} y={76} fontSize={11} fill="#94a3b8" fontWeight={700}>
                        w
                    </text>
                </g>
            );
        }
        case "bulb": {
            const glow = burnt ? 0 : Math.min(1, level);
            return (
                <g>
                    <Leads from={56} to={104} />
                    {glow > 0.02 && <circle cx={80} cy={0} r={26 + glow * 26} fill="url(#cl-glow)" opacity={Math.min(1, 0.25 + glow * 0.8)} />}
                    <circle cx={80} cy={0} r={24} fill={glow > 0.02 ? `rgba(254,240,138,${0.35 + 0.6 * glow})` : "rgba(226,232,240,0.25)"} stroke={st?.hot ? "#f97316" : "#cbd5e1"} strokeWidth={3} />
                    <polyline points="60,12 66,-8 74,8 80,-8 86,8 94,-8 100,12" fill="none" stroke={burnt ? "#334155" : glow > 0.02 ? "#fff7ed" : "#94a3b8"} strokeWidth={3} strokeLinejoin="round" />
                    {burnt && <line x1={74} y1={-12} x2={86} y2={12} stroke="#0f172a" strokeWidth={3} />}
                    {burnt && <Smoke />}
                    {label(burnt ? "burnt!" : `${fmtOhms(p.ohms ?? 10)} bulb`, burnt ? "#fca5a5" : "#cbd5e1")}
                </g>
            );
        }
        case "led": {
            const hex = LED_HEX[p.color ?? "red"];
            const glow = burnt ? 0 : Math.min(1, level);
            return (
                <g>
                    <Leads from={60} to={100} />
                    {glow > 0.03 && <circle cx={78} cy={0} r={22 + glow * 24} fill={hex} opacity={0.18 + glow * 0.45} />}
                    <polygon points="60,-17 60,17 94,0" fill={burnt ? "#334155" : glow > 0.03 ? hex : `${hex}66`} stroke="#0f172a" strokeWidth={2.5} strokeLinejoin="round" />
                    <line x1={94} y1={-18} x2={94} y2={18} stroke="#e2e8f0" strokeWidth={5} strokeLinecap="round" />
                    <text x={48} y={-12} fontSize={12} fontWeight={800} fill="#f87171">
                        +
                    </text>
                    {burnt && <Smoke x={78} />}
                    {label(burnt ? "burnt!" : `LED ${LED_VF[p.color ?? "red"].toFixed(1)} V`, burnt ? "#fca5a5" : "#cbd5e1")}
                </g>
            );
        }
        case "resistor": {
            const bands = bandsOf(p.ohms ?? 1000);
            const xs = [54, 68, 82, 104];
            return (
                <g>
                    <Leads />
                    <rect x={40} y={-12} width={80} height={24} rx={11} fill={burnt ? "#334155" : "#e7d3a6"} stroke={st?.hot ? "#ef4444" : "#92784a"} strokeWidth={st?.hot ? 4 : 2} />
                    {!burnt && bands.map((b, k) => <rect key={k} x={xs[k]} y={-12} width={8} height={24} fill={BAND_HEX[b]} />)}
                    {burnt && <Smoke />}
                    {label(burnt ? "burnt!" : st?.hot ? "hot!" : hideOhms ? "? Ω" : fmtOhms(p.ohms ?? 1000), burnt || st?.hot ? "#fca5a5" : "#cbd5e1")}
                </g>
            );
        }
        case "buzzer": {
            const on = !!st?.on;
            return (
                <g>
                    <Leads from={56} to={104} />
                    <circle cx={80} cy={0} r={24} fill="#334155" stroke={on ? "#facc15" : "#64748b"} strokeWidth={3} />
                    <path d="M68 -6 h6 l8 -8 v28 l-8 -8 h-6 z" fill="#e2e8f0" />
                    {on &&
                        [0, 1].map((k) => (
                            <path key={k} d={`M${88 + k * 7} ${-6 - k * 3} q${6 + k * 2} ${6 + k * 3} 0 ${12 + k * 6}`} fill="none" stroke="#facc15" strokeWidth={2.5} strokeLinecap="round" opacity={0.5 + 0.5 * Math.sin(t * 14 + k * 2)} />
                        ))}
                    {label(on ? "BZZZ" : "buzzer", on ? "#fde047" : "#cbd5e1")}
                </g>
            );
        }
        case "motor": {
            const angle = (t * (st?.level ?? 0) * 900) % 360;
            return (
                <g>
                    <Leads from={56} to={104} />
                    <circle cx={80} cy={0} r={25} fill="#475569" stroke="#94a3b8" strokeWidth={3} />
                    <g transform={`translate(80 0) rotate(${angle})`}>
                        {[0, 120, 240].map((a) => (
                            <rect key={a} x={-3} y={-20} width={6} height={20} rx={3} fill="#f97316" transform={`rotate(${a})`} />
                        ))}
                    </g>
                    <circle cx={80} cy={0} r={5} fill="#e2e8f0" />
                    {label(st?.on ? `${Math.round((st.level ?? 0) * 100)}% speed` : "motor")}
                </g>
            );
        }
        case "fuse": {
            const maxA = p.amps ?? 0.5;
            return (
                <g>
                    <Leads from={46} to={114} />
                    <rect x={46} y={-11} width={68} height={22} rx={11} fill="rgba(186,230,253,0.25)" stroke="#bae6fd" strokeWidth={2.5} />
                    {burnt ? (
                        <g>
                            <line x1={52} y1={0} x2={66} y2={0} stroke="#475569" strokeWidth={2.5} />
                            <line x1={94} y1={0} x2={108} y2={0} stroke="#475569" strokeWidth={2.5} />
                            <circle cx={80} cy={0} r={9} fill="#1e293b" opacity={0.7} />
                        </g>
                    ) : (
                        <line x1={52} y1={0} x2={108} y2={0} stroke="#f59e0b" strokeWidth={2.5} />
                    )}
                    {label(burnt ? "blown!" : `fuse ${maxA} A`, burnt ? "#fca5a5" : "#cbd5e1")}
                </g>
            );
        }
        case "pot": {
            const pos = Math.max(0, Math.min(1, p.pos ?? 0.5));
            const wx = 46 + 68 * pos;
            return (
                <g>
                    <Leads from={36} to={124} />
                    <rect x={36} y={-16} width={88} height={32} rx={8} fill="#78350f" stroke="#451a03" strokeWidth={2} />
                    <line x1={46} y1={0} x2={114} y2={0} stroke="#fcd34d" strokeWidth={4} strokeLinecap="round" />
                    <polyline points={`80,80 80,44 ${wx},44 ${wx},8`} fill="none" stroke="#94a3b8" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
                    <polygon points={`${wx - 6},14 ${wx + 6},14 ${wx},4`} fill="#f8fafc" />
                    <text x={80} y={-22} textAnchor="middle" fontSize={12} fontWeight={700} fill="#cbd5e1">
                        {fmtOhms(p.ohms ?? 100)} pot
                    </text>
                    <text x={92} y={76} fontSize={11} fill="#94a3b8" fontWeight={700}>
                        w
                    </text>
                </g>
            );
        }
        case "ammeter":
        case "voltmeter":
        case "multimeter": {
            const isA = part.kind === "ammeter" || (part.kind === "multimeter" && p.mode === "A");
            const color = part.kind === "multimeter" ? "#f97316" : isA ? "#4ade80" : "#60a5fa";
            const text = isA ? fmtAmps(st?.reading ?? 0) : fmtVolts(st?.reading ?? 0);
            return (
                <g>
                    <Leads from={34} to={126} />
                    <rect x={34} y={-24} width={92} height={48} rx={9} fill="#0f172a" stroke={color} strokeWidth={3} />
                    <text x={50} y={8} textAnchor="middle" fontSize={26} fontWeight={900} fill={color}>
                        {isA ? "A" : "V"}
                    </text>
                    <rect x={64} y={-16} width={56} height={26} rx={4} fill="#052e16" />
                    <text x={92} y={3} textAnchor="middle" fontSize={text.length > 8 ? 11 : 13} fontWeight={800} fill="#4ade80" fontFamily="monospace">
                        {text}
                    </text>
                    <text x={80} y={36} textAnchor="middle" fontSize={11} fontWeight={700} fill="#94a3b8">
                        {part.kind === "multimeter" ? `multimeter (${isA ? "A" : "V"})` : isA ? "in series" : "in parallel"}
                    </text>
                </g>
            );
        }
    }
}
