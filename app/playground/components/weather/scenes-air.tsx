"use client";

import { useRef } from "react";
import { cToF, pinwheelTurnsPerSecond, sockExtension, type Clues } from "../../weather-lab/weather";

const T_MIN = -20;
const T_MAX = 50;
const yOf = (c: number) => 320 - ((c - T_MIN) * 290) / (T_MAX - T_MIN);

/** A thermometer. Draw the °C scale, the °F scale or both. Drag it when onChange is given. */
export function Thermometer({ value, scales, readout, onChange, min = T_MIN, max = T_MAX }: { value: number; scales: "c" | "f" | "both"; readout?: boolean; onChange?: (v: number) => void; min?: number; max?: number }) {
    const svg = useRef<SVGSVGElement>(null);
    const drag = useRef(false);
    const setFrom = (e: React.PointerEvent) => {
        const el = svg.current;
        if (!el || !onChange) return;
        const r = el.getBoundingClientRect();
        const y = ((e.clientY - r.top) * 400) / r.height;
        const c = Math.round(T_MIN + ((320 - y) * (T_MAX - T_MIN)) / 290);
        onChange(Math.max(min, Math.min(max, c)));
    };
    const cTicks = Array.from({ length: T_MAX - T_MIN + 1 }, (_, i) => T_MIN + i);
    const fTicks: number[] = [];
    for (let f = Math.ceil(cToF(T_MIN)); f <= cToF(T_MAX); f++) if (f % 2 === 0) fTicks.push(f);
    const top = yOf(value);
    return (
        <svg
            ref={svg}
            viewBox="0 0 600 400"
            className="w-full touch-none rounded-3xl border-4 border-[#1e293b] bg-[#f8fafc]"
            role="img"
            aria-label={readout ? `A thermometer showing ${value} degrees Celsius` : "A thermometer"}
            onPointerDown={(e) => {
                if (!onChange) return;
                (e.target as Element).setPointerCapture?.(e.pointerId);
                drag.current = true;
                setFrom(e);
            }}
            onPointerMove={(e) => drag.current && setFrom(e)}
            onPointerUp={() => (drag.current = false)}
            onPointerLeave={() => (drag.current = false)}
        >
            <rect x="286" y="24" width="28" height="310" rx="14" fill="#ffffff" stroke="#334155" strokeWidth={4} />
            <circle cx={300} cy={352} r={30} fill="#ef4444" stroke="#334155" strokeWidth={4} />
            <rect x="294" y={top} width="12" height={340 - top} fill="#ef4444" />
            <circle cx={300} cy={352} r={26} fill="#ef4444" />
            {(scales === "c" || scales === "both") && (
                <g>
                    <text x={232} y={22} textAnchor="end" fontSize="20" fontWeight="800" fill="#1d4ed8">
                        °C
                    </text>
                    {cTicks.map((c) => (
                        <g key={c}>
                            <line x1={c % 5 === 0 ? 262 : 272} x2={282} y1={yOf(c)} y2={yOf(c)} stroke="#334155" strokeWidth={c % 5 === 0 ? 2.5 : 1.2} />
                            {c % 5 === 0 && (
                                <text x={256} y={yOf(c) + 5} textAnchor="end" fontSize="15" fill="#1e293b">
                                    {c}
                                </text>
                            )}
                        </g>
                    ))}
                </g>
            )}
            {(scales === "f" || scales === "both") && (
                <g>
                    <text x={368} y={22} fontSize="20" fontWeight="800" fill="#b91c1c">
                        °F
                    </text>
                    {fTicks.map((f) => {
                        const y = yOf(((f - 32) * 5) / 9);
                        return (
                            <g key={f}>
                                <line x1={318} x2={f % 10 === 0 ? 338 : 328} y1={y} y2={y} stroke="#334155" strokeWidth={f % 10 === 0 ? 2.5 : 1.2} />
                                {f % 10 === 0 && (
                                    <text x={344} y={y + 5} fontSize="15" fill="#1e293b">
                                        {f}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                </g>
            )}
            {readout && (
                <text x={90} y={200} textAnchor="middle" fontSize="40" fontWeight="800" fill="#0f172a">
                    {value} °C
                </text>
            )}
            {onChange && (
                <text x={510} y={200} textAnchor="middle" fontSize="16" fill="#475569">
                    drag the thermometer
                </text>
            )}
        </svg>
    );
}

export function MountainScene({ seaLevelC, metres }: { seaLevelC: number; metres: number }) {
    return (
        <svg viewBox="0 0 600 400" className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#bae6fd]" role="img" aria-label={`A mountain ${metres} metres high. It is ${seaLevelC} degrees at the bottom.`}>
            <rect x="0" y="330" width="600" height="70" fill="#86efac" />
            <polygon points="60,330 330,50 600,330" fill="#78716c" />
            <polygon points="330,50 282,100 312,94 332,116 354,92 380,104" fill="#f8fafc" />
            {[0, 1, 2].map((i) => (
                <g key={i}>
                    <line x1={40} x2={560} y1={330 - (i * 280) / 2} y2={330 - (i * 280) / 2} stroke="#1e293b" strokeWidth={1.5} strokeDasharray="5 6" opacity={0.5} />
                    <text x={14} y={324 - (i * 280) / 2} fontSize="16" fontWeight="700" fill="#1e293b">
                        {(i * metres) / 2} m
                    </text>
                </g>
            ))}
            <g>
                <rect x="410" y="296" width="150" height="30" rx="8" fill="#ffffff" stroke="#334155" strokeWidth={2} />
                <text x={485} y={317} textAnchor="middle" fontSize="18" fontWeight="800" fill="#b91c1c">
                    {seaLevelC} °C here
                </text>
            </g>
            <g>
                <rect x="360" y="14" width="150" height="30" rx="8" fill="#ffffff" stroke="#334155" strokeWidth={2} />
                <text x={435} y={35} textAnchor="middle" fontSize="18" fontWeight="800" fill="#1d4ed8">
                    ? °C at the top
                </text>
            </g>
            <text x={300} y={380} textAnchor="middle" fontSize="16" fontWeight="700" fill="#14532d">
                every 1000 m up: 6.5 °C colder
            </text>
        </svg>
    );
}

const frac = (x: number) => x - Math.floor(x);

/** Trees and smoke, a windsock or a pinwheel, all driven by one wind speed in km/h. */
export function WindScene({ wind, show }: { wind: number; show: "trees" | "sock" | "pinwheel" }) {
    const bend = Math.min(35, wind * 0.38);
    const leaves = Math.min(8, Math.floor(wind / 10));
    const lines = Math.min(7, Math.floor(wind / 8));
    const turns = pinwheelTurnsPerSecond(wind);
    const ext = sockExtension(wind);
    const droop = (1 - ext) * 80;
    const tree = (x: number, k: number) => (
        <g key={x}>
            <g>
                {wind > 5 && <animateTransform attributeName="transform" type="rotate" values={`0 ${x} 320;${Math.min(6, bend * 0.25 + 1)} ${x} 320;0 ${x} 320`} dur={`${Math.max(0.5, 2.4 - wind / 50)}s`} repeatCount="indefinite" />}
                <g transform={`rotate(${bend} ${x} 320)`}>
                    <rect x={x - 9 * k} y={220} width={18 * k} height={100} fill="#92400e" />
                    <circle cx={x} cy={196} r={55 * k} fill="#22c55e" stroke="#15803d" strokeWidth={3} />
                    <circle cx={x - 22 * k} cy={216} r={34 * k} fill="#16a34a" />
                </g>
            </g>
        </g>
    );
    return (
        <svg viewBox="0 0 600 400" className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#bae6fd]" role="img" aria-label={`Wind at ${wind} kilometres per hour`}>
            <rect x="0" y="320" width="600" height="80" fill="#86efac" />
            {Array.from({ length: lines }, (_, i) => (
                <line key={i} x1={20 + (i % 2) * 40} y1={60 + i * 34} x2={110 + (i % 3) * 40} y2={60 + i * 34} stroke="#ffffff" strokeWidth={4} strokeLinecap="round" opacity={0.85} />
            ))}
            {show === "trees" && (
                <g>
                    {/* house with smoke */}
                    <rect x="60" y="250" width="110" height="70" fill="#fca5a5" stroke="#b91c1c" strokeWidth={2} />
                    <polygon points="50,252 115,200 180,252" fill="#b45309" />
                    <rect x="140" y="205" width="16" height="36" fill="#78350f" />
                    <polyline points={`148,205 ${148 + Math.min(wind, 90) * 0.35},180 ${148 + Math.min(wind, 90) * 0.75},158 ${148 + Math.min(wind, 90) * 1.2},142`} fill="none" stroke="#e2e8f0" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
                    {tree(330, 1)}
                    {tree(490, 0.85)}
                    {Array.from({ length: leaves }, (_, i) => (
                        <text key={i} x={200} y={120 + frac(Math.sin(i * 5.3) * 99) * 150} fontSize="20">
                            🍃
                            <animateTransform attributeName="transform" type="translate" from="0 0" to="420 40" dur={`${Math.max(1.2, 4 - wind / 30)}s`} begin={`${i * 0.4}s`} repeatCount="indefinite" />
                        </text>
                    ))}
                </g>
            )}
            {show === "sock" && (
                <g>
                    <rect x="146" y="120" width="8" height="205" fill="#64748b" />
                    <circle cx={150} cy={120} r={9} fill="#334155" />
                    <g transform={`rotate(${droop} 150 120)`}>
                        {[0, 1, 2, 3, 4].map((i) => (
                            <polygon key={i} points={`${150 + i * 64},${120 - (22 - i * 3)} ${214 + i * 64},${120 - (19 - i * 3)} ${214 + i * 64},${120 + (19 - i * 3)} ${150 + i * 64},${120 + (22 - i * 3)}`} fill={i % 2 ? "#ffffff" : "#f97316"} stroke="#9a3412" strokeWidth={2} />
                        ))}
                    </g>
                    <text x={300} y={375} textAnchor="middle" fontSize="16" fontWeight="700" fill="#14532d">
                        {Math.round(ext * 100)}% out
                    </text>
                </g>
            )}
            {show === "pinwheel" && (
                <g>
                    <rect x="296" y="190" width="8" height="135" fill="#92400e" />
                    <g key={turns.toFixed(2)}>
                        <g transform="translate(300 190)">
                            <g>
                                {turns > 0 && <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur={`${1 / turns}s`} repeatCount="indefinite" />}
                                {[0, 90, 180, 270].map((a, i) => (
                                    <path key={a} d="M0,0 L0,-85 Q55,-85 55,-35 Z" transform={`rotate(${a})`} fill={["#ef4444", "#facc15", "#22c55e", "#3b82f6"][i]} stroke="#1e293b" strokeWidth={2} />
                                ))}
                            </g>
                            <circle r={9} fill="#1e293b" />
                        </g>
                    </g>
                    <text x={300} y={375} textAnchor="middle" fontSize="16" fontWeight="700" fill="#14532d">
                        {turns.toFixed(1)} turns each second
                    </text>
                </g>
            )}
            <text x={580} y={30} textAnchor="end" fontSize="20" fontWeight="800" fill="#0c4a6e">
                {wind} km/h
            </text>
        </svg>
    );
}

/** A small weather map built from the clues. */
export function ForecastMap({ clues }: { clues: Clues }) {
    const thick = clues.clouds === "thick";
    const n = clues.clouds === "none" ? 0 : thick ? 4 : 2;
    const trend = clues.pressure === "falling" ? "20,30 90,50 160,78" : clues.pressure === "rising" ? "20,78 90,50 160,30" : "20,54 90,54 160,54";
    return (
        <svg viewBox="0 0 600 400" className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#bfdbfe]" role="img" aria-label={`Weather map. Pressure is ${clues.pressure}. Clouds coming: ${clues.clouds}. ${clues.strongWind ? "Strong wind." : "Light wind."} ${clues.tempC} degrees.`}>
            <path d="M230,70 C340,40 480,70 520,150 C560,240 470,330 360,350 C250,370 180,300 190,220 C195,160 170,100 230,70 Z" fill="#bbf7d0" stroke="#4ade80" strokeWidth={4} />
            <text x={400} y={235} fontSize="30">📍</text>
            <text x={360} y={262} fontSize="15" fontWeight="700" fill="#14532d">your town</text>
            {/* pressure systems */}
            {clues.pressure === "falling" && (
                <g>
                    <circle cx={110} cy={250} r={70} fill="none" stroke="#ef4444" strokeWidth={2} strokeDasharray="6 5" />
                    <circle cx={110} cy={250} r={44} fill="none" stroke="#ef4444" strokeWidth={2} strokeDasharray="6 5" />
                    <text x={110} y={266} textAnchor="middle" fontSize="48" fontWeight="900" fill="#b91c1c">L</text>
                </g>
            )}
            {clues.pressure === "rising" && (
                <g>
                    <circle cx={110} cy={250} r={70} fill="none" stroke="#2563eb" strokeWidth={2} strokeDasharray="6 5" />
                    <circle cx={110} cy={250} r={44} fill="none" stroke="#2563eb" strokeWidth={2} strokeDasharray="6 5" />
                    <text x={110} y={266} textAnchor="middle" fontSize="48" fontWeight="900" fill="#1d4ed8">H</text>
                </g>
            )}
            {/* clouds drifting in from the west */}
            {Array.from({ length: n }, (_, i) => (
                <path key={i} d="M-52,18 a24,24 0 0 1 8,-46 a30,30 0 0 1 56,-12 a26,26 0 0 1 44,22 a20,20 0 0 1 -4,36 Z" transform={`translate(${190 + i * 26} ${130 + i * 42}) scale(0.8)`} fill={thick ? "#64748b" : "#f8fafc"} stroke="#94a3b8" strokeWidth={2} />
            ))}
            {n > 0 && (
                <g>
                    <line x1={20} y1={120} x2={120} y2={120} stroke="#334155" strokeWidth={4} />
                    <polygon points="120,110 140,120 120,130" fill="#334155" />
                    <text x={20} y={108} fontSize="14" fontWeight="700" fill="#1e293b">clouds coming</text>
                </g>
            )}
            {/* wind */}
            <g>
                {Array.from({ length: clues.strongWind ? 3 : 1 }, (_, i) => (
                    <g key={i}>
                        <line x1={420} y1={310 + i * 14} x2={500 + (clues.strongWind ? 40 : 0)} y2={310 + i * 14} stroke="#334155" strokeWidth={clues.strongWind ? 5 : 3} />
                        <polygon points={`${500 + (clues.strongWind ? 40 : 0)},${302 + i * 14} ${516 + (clues.strongWind ? 40 : 0)},${310 + i * 14} ${500 + (clues.strongWind ? 40 : 0)},${318 + i * 14}`} fill="#334155" />
                    </g>
                ))}
                <text x={420} y={298} fontSize="14" fontWeight="700" fill="#1e293b">{clues.strongWind ? "strong wind" : "light wind"}</text>
            </g>
            {/* temperature */}
            <rect x="470" y="14" width="116" height="40" rx="10" fill="#ffffff" stroke="#334155" strokeWidth={2} />
            <text x={528} y={42} textAnchor="middle" fontSize="22" fontWeight="800" fill={clues.tempC <= 0 ? "#1d4ed8" : "#b91c1c"}>{clues.tempC} °C</text>
            {/* pressure graph */}
            <rect x="410" y="64" width="180" height="90" rx="10" fill="#ffffff" stroke="#334155" strokeWidth={2} />
            <text x={500} y={146} textAnchor="middle" fontSize="14" fontWeight="700" fill="#1e293b">pressure: {clues.pressure}</text>
            <polyline points={trend.split(" ").map((p) => { const [x, y] = p.split(","); return `${Number(x) + 410},${Number(y) + 58}`; }).join(" ")} fill="none" stroke={clues.pressure === "falling" ? "#dc2626" : clues.pressure === "rising" ? "#2563eb" : "#64748b"} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

/** A map with the symbols used in the quiz. */
export function SymbolMap() {
    return (
        <svg viewBox="0 0 600 400" className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#bfdbfe]" role="img" aria-label="A weather map with an L, an H, a storm, a sun and snow">
            <path d="M60,90 C170,40 440,50 540,120 C580,200 520,320 380,350 C230,380 100,330 70,240 C50,180 40,130 60,90 Z" fill="#bbf7d0" stroke="#4ade80" strokeWidth={4} />
            <circle cx={170} cy={200} r={68} fill="none" stroke="#ef4444" strokeWidth={2} strokeDasharray="6 5" />
            <text x={170} y={218} textAnchor="middle" fontSize="52" fontWeight="900" fill="#b91c1c">L</text>
            <text x={236} y={130} fontSize="40">⛈️</text>
            <circle cx={430} cy={240} r={68} fill="none" stroke="#2563eb" strokeWidth={2} strokeDasharray="6 5" />
            <text x={430} y={258} textAnchor="middle" fontSize="52" fontWeight="900" fill="#1d4ed8">H</text>
            <text x={455} y={150} fontSize="40">☀️</text>
            <text x={100} y={110} fontSize="36">❄️</text>
            <line x1={300} y1={310} x2={400} y2={310} stroke="#334155" strokeWidth={4} />
            <polygon points="400,300 420,310 400,320" fill="#334155" />
        </svg>
    );
}
