"use client";

import { useRef } from "react";
import { RAINBOW_COLOURS, cycleState, rainbowVisible, waterState, type CloudId } from "../../weather-lab/weather";

const CLOUD_PATH = "M-52,18 a24,24 0 0 1 8,-46 a30,30 0 0 1 56,-12 a26,26 0 0 1 44,22 a20,20 0 0 1 -4,36 Z";
const frac = (x: number) => x - Math.floor(x);
const hash = (i: number, salt = 0) => frac(Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453);

function Cloud({ x, y, scale = 1, fill = "#f8fafc", opacity = 1 }: { x: number; y: number; scale?: number; fill?: string; opacity?: number }) {
    return <path d={CLOUD_PATH} transform={`translate(${x} ${y}) scale(${scale})`} fill={fill} stroke="#cbd5e1" strokeWidth={2} opacity={opacity} />;
}

function Rays({ cx, cy, r, len, colour = "#f59e0b" }: { cx: number; cy: number; r: number; len: number; colour?: string }) {
    return (
        <g stroke={colour} strokeWidth={4} strokeLinecap="round">
            {Array.from({ length: 12 }, (_, i) => {
                const a = (i * Math.PI) / 6;
                return <line key={i} x1={cx + Math.cos(a) * (r + 6)} y1={cy + Math.sin(a) * (r + 6)} x2={cx + Math.cos(a) * (r + 6 + len)} y2={cy + Math.sin(a) * (r + 6 + len)} />;
            })}
        </g>
    );
}

/** The star scene: drag the sun up to make it stronger. */
export function WaterCycleScene({ sun, cool, onSun }: { sun: number; cool: number; onSun?: (v: number) => void }) {
    const svg = useRef<SVGSVGElement>(null);
    const drag = useRef(false);
    const s = cycleState(sun, cool);
    const sunY = 150 - sun;
    const vapour = Math.round(s.evaporation * 10);
    const cloudScale = 0.35 + s.cloud * 1.15;
    const rainy = s.raining;
    const active = (on: boolean) => ({ fontWeight: on ? 800 : 500, fill: on ? "#0f172a" : "#475569" });
    const setFrom = (e: React.PointerEvent) => {
        const el = svg.current;
        if (!el || !onSun) return;
        const r = el.getBoundingClientRect();
        const y = ((e.clientY - r.top) * 400) / r.height;
        onSun(Math.max(0, Math.min(100, Math.round(150 - y))));
    };
    return (
        <svg
            ref={svg}
            viewBox="0 0 600 400"
            className="w-full touch-none rounded-3xl border-4 border-[#1e293b] bg-[#bae6fd]"
            role="img"
            aria-label={`Water cycle. Sun strength ${sun} percent. Vapour ${Math.round(s.evaporation * 100)} percent. Cloud ${Math.round(s.cloud * 100)} percent. ${rainy ? "It is raining." : "No rain yet."}`}
            onPointerMove={(e) => drag.current && setFrom(e)}
            onPointerUp={() => (drag.current = false)}
            onPointerLeave={() => (drag.current = false)}
        >
            <rect x="0" y="0" width="600" height="300" fill="#bae6fd" />
            <rect x="300" y="0" width="300" height="260" fill="#1e3a8a" opacity={(cool / 100) * 0.28} />
            {/* land and mountains */}
            <polygon points="270,335 600,285 600,400 270,400" fill="#86efac" />
            <polygon points="250,300 360,190 470,300" fill="#a8a29e" />
            <polygon points="360,300 470,140 590,300" fill="#78716c" />
            <polygon points="470,140 441,184 462,176 477,194 492,178 505,186" fill="#f8fafc" />
            {/* sea */}
            <rect x="0" y="300" width="275" height="100" fill="#0ea5e9" />
            <path d="M10,330 q15,-10 30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0" fill="none" stroke="#7dd3fc" strokeWidth={3} />
            <path d="M0,365 q15,-10 30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0" fill="none" stroke="#7dd3fc" strokeWidth={3} />
            {/* river back to the sea */}
            <path d="M480,196 C455,240 500,262 440,292 S350,325 272,345" fill="none" stroke="#38bdf8" strokeWidth={4 + s.river * 12} strokeLinecap="round" />
            {s.river > 0 && (
                <path d="M480,196 C455,240 500,262 440,292 S350,325 272,345" fill="none" stroke="#e0f2fe" strokeWidth={2} strokeDasharray="6 12" strokeLinecap="round">
                    <animate attributeName="stroke-dashoffset" from="36" to="0" dur="1.2s" repeatCount="indefinite" />
                </path>
            )}
            {/* vapour rising */}
            {Array.from({ length: vapour }, (_, i) => {
                const x = 28 + i * 24;
                return (
                    <g key={i}>
                        <path d={`M${x},285 q6,-10 0,-20 q-6,-10 0,-20`} fill="none" stroke="#f8fafc" strokeWidth={4} strokeLinecap="round" opacity={0.9}>
                            <animateTransform attributeName="transform" type="translate" from="0 0" to="0 -70" dur="3s" begin={`${(i % 5) * 0.5}s`} repeatCount="indefinite" />
                            <animate attributeName="opacity" values="0;0.9;0" dur="3s" begin={`${(i % 5) * 0.5}s`} repeatCount="indefinite" />
                        </path>
                    </g>
                );
            })}
            {/* the cloud */}
            {s.cloud > 0.02 && <Cloud x={300} y={115} scale={cloudScale} fill={rainy ? "#94a3b8" : "#f8fafc"} opacity={Math.min(1, 0.25 + s.cloud * 4)} />}
            {rainy &&
                Array.from({ length: 6 + Math.round(s.river * 6) }, (_, i) => {
                    const x = 250 + i * (110 / (5 + Math.round(s.river * 6)));
                    return (
                        <line key={i} x1={x} y1={150} x2={x - 6} y2={168} stroke="#1d4ed8" strokeWidth={3} strokeLinecap="round">
                            <animateTransform attributeName="transform" type="translate" from="0 0" to="-10 120" dur="0.9s" begin={`${(i % 4) * 0.2}s`} repeatCount="indefinite" />
                        </line>
                    );
                })}
            {/* the sun: drag it up and down */}
            <Rays cx={80} cy={sunY} r={20 + sun * 0.12} len={5 + sun * 0.2} />
            <circle cx={80} cy={sunY} r={20 + sun * 0.12} fill="#fde047" stroke="#f59e0b" strokeWidth={3} className={onSun ? "cursor-grab" : ""} onPointerDown={(e) => { if (!onSun) return; (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = true; }} />
            {onSun && (
                <text x={80} y={sunY + 5} textAnchor="middle" fontSize="14" fontWeight="800" fill="#92400e" style={{ pointerEvents: "none" }}>
                    {sun}%
                </text>
            )}
            {/* stage labels */}
            <text x={20} y={205} fontSize="16" {...active(s.evaporation > 0.05)}>① Evaporation</text>
            <text x={330} y={50} fontSize="16" {...active(s.cloud >= 0.15)}>② Condensation</text>
            <text x={455} y={120} fontSize="16" {...active(rainy)}>③ Precipitation</text>
            <text x={300} y={385} fontSize="16" {...active(s.river > 0)}>④ Collection</text>
        </svg>
    );
}

/** Ice, water and steam in a pot, with the molecules next to it. */
export function StatesScene({ temp }: { temp: number }) {
    const st = waterState(temp);
    const liquid = st === "water" || st === "boiling" || st === "melting";
    const waterTop = st === "steam" ? 285 : st === "ice" ? 400 : st === "melting" ? 270 : 215;
    const dots = Array.from({ length: 16 }, (_, i) => {
        const col = i % 4;
        const row = Math.floor(i / 4);
        const lattice = { x: 455 + col * 30, y: 175 + row * 30 };
        const loose = { x: 450 + col * 32 + (hash(i) - 0.5) * 26, y: 235 + row * 22 + (hash(i, 1) - 0.5) * 24 };
        const gas = { x: 440 + hash(i, 2) * 130, y: 150 + hash(i, 3) * 140 };
        return st === "ice" ? lattice : st === "steam" ? gas : st === "melting" ? { x: (lattice.x + loose.x) / 2, y: (lattice.y + loose.y) / 2 } : loose;
    });
    return (
        <svg viewBox="0 0 600 400" className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#f0f9ff]" role="img" aria-label={`Water at ${temp} degrees Celsius is ${st === "melting" ? "melting ice" : st === "boiling" ? "boiling water" : st}`}>
            <text x={300} y={46} textAnchor="middle" fontSize="28" fontWeight="800" fill="#0f172a">
                {temp} °C
            </text>
            <text x={300} y={78} textAnchor="middle" fontSize="20" fontWeight="700" fill="#0369a1">
                {st === "ice" ? "Ice (solid)" : st === "melting" ? "Ice is melting!" : st === "water" ? "Water (liquid)" : st === "boiling" ? "Boiling!" : "Steam (gas)"}
            </text>
            {/* pot */}
            <clipPath id="pot-clip">
                <rect x="120" y="120" width="270" height="190" rx="18" />
            </clipPath>
            <g clipPath="url(#pot-clip)">
                {liquid || st === "steam" ? <rect x="120" y={waterTop} width="270" height={310 - waterTop} fill="#38bdf8" opacity={0.85} /> : null}
                {(st === "ice" || st === "melting") &&
                    [0, 1, 2].map((i) => (
                        <rect key={i} x={140 + i * 82} y={st === "ice" ? 215 : 235} width={st === "ice" ? 64 : 50} height={st === "ice" ? 64 : 44} rx={8} fill="#e0f2fe" stroke="#7dd3fc" strokeWidth={3} />
                    ))}
                {st === "ice" && <rect x="120" y="280" width="270" height="30" fill="#bae6fd" />}
                {st === "boiling" &&
                    [0, 1, 2, 3, 4, 5].map((i) => (
                        <circle key={i} cx={150 + i * 42} cy={285} r={8} fill="#e0f2fe" stroke="#7dd3fc" strokeWidth={2}>
                            <animate attributeName="cy" from="290" to="225" dur={`${1 + (i % 3) * 0.3}s`} repeatCount="indefinite" />
                        </circle>
                    ))}
            </g>
            <rect x="120" y="120" width="270" height="190" rx="18" fill="none" stroke="#334155" strokeWidth={6} />
            {st === "steam" &&
                [0, 1, 2, 3].map((i) => (
                    <path key={i} d={`M${165 + i * 55},112 q8,-6 0,-12 q-8,-6 0,-12`} fill="none" stroke="#94a3b8" strokeWidth={5} strokeLinecap="round" opacity={0.7}>
                        <animate attributeName="opacity" values="0.2;0.8;0.2" dur="2s" begin={`${i * 0.4}s`} repeatCount="indefinite" />
                    </path>
                ))}
            <text x={255} y={352} textAnchor="middle" fontSize="40">
                {temp > 20 ? "🔥" : temp < 0 ? "❄️" : ""}
            </text>
            {/* molecules */}
            <rect x="425" y="130" width="160" height="180" rx="12" fill="#ffffff" stroke="#94a3b8" strokeWidth={2} />
            {dots.map((d, i) => (
                <circle key={i} cx={d.x} cy={d.y} r={8} fill={st === "ice" ? "#38bdf8" : st === "steam" ? "#a5b4fc" : "#0ea5e9"} stroke="#0c4a6e" strokeWidth={1.5} />
            ))}
            <text x={505} y={334} textAnchor="middle" fontSize="14" fill="#475569">
                {st === "ice" ? "locked in place" : st === "steam" ? "flying free" : st === "melting" ? "starting to slide" : "sliding past"}
            </text>
        </svg>
    );
}

export function CloudPic({ id }: { id: CloudId }) {
    const sky = id === "stratus" ? "#cbd5e1" : id === "cumulonimbus" ? "#94a3b8" : id === "cirrus" ? "#38bdf8" : "#7dd3fc";
    return (
        <svg viewBox="0 0 600 400" className="w-full rounded-3xl border-4 border-[#1e293b]" style={{ background: sky }} role="img" aria-label={`A picture of a ${id} cloud`}>
            <rect x="0" y="340" width="600" height="60" fill={id === "cumulonimbus" ? "#4d7c0f" : "#86efac"} />
            {id === "cumulus" && (
                <g fill="#ffffff" stroke="#e2e8f0" strokeWidth={2}>
                    {[
                        [170, 220, 1.5],
                        [400, 150, 1.8],
                        [480, 270, 1.1],
                    ].map(([x, y, k]) => (
                        <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
                            <circle cx={-34} cy={4} r={26} />
                            <circle cx={0} cy={-14} r={36} />
                            <circle cx={36} cy={0} r={28} />
                            <rect x={-60} y={4} width={124} height={26} rx={4} stroke="none" />
                        </g>
                    ))}
                </g>
            )}
            {id === "stratus" && (
                <g>
                    <rect x="-20" y="90" width="660" height="70" rx="35" fill="#94a3b8" />
                    <rect x="30" y="140" width="580" height="70" rx="35" fill="#a3b0c2" />
                    <rect x="-10" y="190" width="640" height="70" rx="35" fill="#8794a8" />
                    <rect x="60" y="240" width="500" height="50" rx="25" fill="#9aa7ba" />
                </g>
            )}
            {id === "cirrus" && (
                <g fill="none" stroke="#ffffff" strokeLinecap="round" opacity={0.92}>
                    <path d="M40,90 C140,60 200,120 320,70" strokeWidth={8} />
                    <path d="M120,130 C220,100 300,170 440,110" strokeWidth={5} />
                    <path d="M260,60 C330,30 420,80 560,40" strokeWidth={7} />
                    <path d="M60,200 C150,170 230,230 330,190" strokeWidth={4} />
                    <path d="M380,170 C450,140 520,200 590,150" strokeWidth={6} />
                    <path d="M200,250 C260,230 320,270 400,240" strokeWidth={3} />
                </g>
            )}
            {id === "cumulonimbus" && (
                <g>
                    <rect x="190" y="250" width="240" height="30" fill="#475569" />
                    <ellipse cx={310} cy={100} rx={190} ry={26} fill="#e2e8f0" stroke="#cbd5e1" strokeWidth={2} />
                    <g fill="#64748b" stroke="#475569" strokeWidth={2}>
                        <circle cx={250} cy={225} r={50} />
                        <circle cx={370} cy={225} r={50} />
                        <circle cx={310} cy={170} r={65} />
                        <circle cx={310} cy={105} r={50} />
                    </g>
                    <g stroke="#1d4ed8" strokeWidth={3} strokeLinecap="round">
                        {[210, 240, 270, 350, 380, 410].map((x, i) => (
                            <line key={x} x1={x} y1={290 + (i % 2) * 14} x2={x - 8} y2={322 + (i % 2) * 14} />
                        ))}
                    </g>
                    <polygon points="318,235 292,290 314,288 300,335 345,272 322,274 338,235" fill="#fde047" stroke="#f59e0b" strokeWidth={2} />
                </g>
            )}
        </svg>
    );
}

export function RainbowScene({ sunSide, rainSide, height, onChange }: { sunSide: "behind" | "front"; rainSide: "behind" | "front"; height: number; onChange?: (p: { sunSide?: "behind" | "front"; rainSide?: "behind" | "front"; height?: number }) => void }) {
    const svg = useRef<SVGSVGElement>(null);
    const drag = useRef<"sun" | "rain" | null>(null);
    const ok = rainbowVisible(sunSide, rainSide, height);
    const sunX = sunSide === "behind" ? 70 : 530;
    const sunY = 300 - height * 2.6;
    const rainX = rainSide === "front" ? 450 : 150;
    const pos = (e: React.PointerEvent) => {
        const r = svg.current!.getBoundingClientRect();
        return { x: ((e.clientX - r.left) * 600) / r.width, y: ((e.clientY - r.top) * 400) / r.height };
    };
    return (
        <svg
            ref={svg}
            viewBox="0 0 600 400"
            className="w-full touch-none rounded-3xl border-4 border-[#1e293b] bg-[#e0f2fe]"
            role="img"
            aria-label={ok ? "A rainbow! The sun is behind you and the rain is in front." : "No rainbow yet. Move the sun and the rain."}
            onPointerMove={(e) => {
                if (!drag.current || !onChange) return;
                const p = pos(e);
                if (drag.current === "sun") onChange({ sunSide: p.x < 300 ? "behind" : "front", height: Math.max(0, Math.min(80, Math.round((300 - p.y) / 2.6))) });
                else onChange({ rainSide: p.x < 300 ? "behind" : "front" });
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerLeave={() => (drag.current = null)}
        >
            <rect x="0" y="330" width="600" height="70" fill="#86efac" />
            {/* the rainbow, red on the outside */}
            {ok &&
                RAINBOW_COLOURS.map((c, i) => (
                    <path key={c} d={`M${rainX - 140 + i * 9},330 A${140 - i * 9},${140 - i * 9} 0 0 1 ${rainX + 140 - i * 9},330`} fill="none" stroke={["#ef4444", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#4f46e5", "#a855f7"][i]} strokeWidth={9} opacity={0.9} />
                ))}
            {/* rain */}
            <Cloud x={rainX} y={90} scale={1.2} fill="#94a3b8" />
            <g stroke="#1d4ed8" strokeWidth={3} strokeLinecap="round">
                {Array.from({ length: 9 }, (_, i) => (
                    <line key={i} x1={rainX - 56 + i * 14} y1={130 + (i % 3) * 8} x2={rainX - 62 + i * 14} y2={160 + (i % 3) * 8} />
                ))}
            </g>
            {onChange && <circle cx={rainX} cy={90} r={52} fill="transparent" className="cursor-grab" onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = "rain"; }} />}
            {/* light from the sun */}
            <line x1={sunX} y1={sunY} x2={300} y2={310} stroke="#fde047" strokeWidth={3} strokeDasharray="8 8" opacity={0.8} />
            <Rays cx={sunX} cy={sunY} r={22} len={12} />
            <circle cx={sunX} cy={sunY} r={22} fill="#fde047" stroke="#f59e0b" strokeWidth={3} className="cursor-grab" onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); drag.current = "sun"; }} />
            {/* you */}
            <circle cx={300} cy={300} r={13} fill="#fbbf24" stroke="#1e293b" strokeWidth={2} />
            <rect x="288" y="313" width="24" height="42" rx="8" fill="#6366f1" />
            <polygon points="316,298 338,303 316,308" fill="#1e293b" />
            <text x={300} y={380} textAnchor="middle" fontSize="15" fontWeight="700" fill="#1e293b">
                you (looking right)
            </text>
            <text x={70} y={380} textAnchor="middle" fontSize="14" fill="#475569">
                behind you
            </text>
            <text x={530} y={380} textAnchor="middle" fontSize="14" fill="#475569">
                in front of you
            </text>
            <text x={300} y={32} textAnchor="middle" fontSize="20" fontWeight="800" fill={ok ? "#15803d" : "#b45309"}>
                {ok ? "🌈 A rainbow!" : "No rainbow yet"}
            </text>
        </svg>
    );
}

export function SeaBreezeScene() {
    return (
        <svg viewBox="0 0 600 400" className="w-full rounded-3xl border-4 border-[#1e293b] bg-[#e0f2fe]" role="img" aria-label="A sea breeze: warm air rises over the land and cool air flows in from the sea">
            <rect x="0" y="260" width="300" height="140" fill="#0ea5e9" />
            <path d="M0,300 q15,-10 30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0 t30,0" fill="none" stroke="#7dd3fc" strokeWidth={3} />
            <rect x="300" y="260" width="300" height="140" fill="#fde68a" />
            <Rays cx={520} cy={70} r={26} len={14} />
            <circle cx={520} cy={70} r={26} fill="#fde047" stroke="#f59e0b" strokeWidth={3} />
            {/* warm air rising over the land */}
            <g stroke="#ef4444" strokeWidth={6} strokeLinecap="round" fill="none">
                {[390, 450, 510].map((x) => (
                    <g key={x}>
                        <path d={`M${x},250 q-10,-30 0,-60 q10,-30 0,-60`} />
                        <polygon points={`${x - 9},135 ${x},112 ${x + 9},135`} fill="#ef4444" stroke="none" />
                    </g>
                ))}
            </g>
            {/* cool air flowing in along the ground */}
            <g stroke="#2563eb" strokeWidth={6} strokeLinecap="round">
                <line x1="60" y1="238" x2="330" y2="238" />
                <line x1="90" y1="214" x2="340" y2="214" opacity={0.6} />
            </g>
            <polygon points="330,224 356,238 330,252" fill="#2563eb" />
            <text x={150} y={190} textAnchor="middle" fontSize="18" fontWeight="700" fill="#1d4ed8">
                cool air flows in
            </text>
            <text x={450} y={36} textAnchor="middle" fontSize="18" fontWeight="700" fill="#b91c1c">
                warm air rises
            </text>
            <text x={150} y={340} textAnchor="middle" fontSize="20" fontWeight="800" fill="#0c4a6e">
                Cool sea
            </text>
            <text x={450} y={340} textAnchor="middle" fontSize="20" fontWeight="800" fill="#92400e">
                Warm land
            </text>
        </svg>
    );
}

/** A storm, a flash, and a counter. `count` is the seconds counted so far (null = nothing to show). */
export function FlashScene({ flash, count, km }: { flash: boolean; count: number | null; km?: number }) {
    return (
        <svg viewBox="0 0 600 400" className="w-full rounded-3xl border-4 border-[#1e293b]" style={{ background: flash ? "#fef9c3" : "#334155" }} role="img" aria-label="A storm cloud far away and a person watching it">
            <rect x="0" y="330" width="600" height="70" fill="#365314" />
            <Cloud x={130} y={110} scale={1.8} fill="#64748b" />
            {flash && <polygon points="140,160 108,240 132,238 112,310 162,226 138,228 158,160" fill="#fde047" stroke="#f59e0b" strokeWidth={3} />}
            <g>
                <circle cx={520} cy={290} r={13} fill="#fbbf24" stroke="#1e293b" strokeWidth={2} />
                <rect x="508" y="303" width="24" height="40" rx="8" fill="#6366f1" />
            </g>
            <line x1="140" y1="322" x2="505" y2="322" stroke="#e2e8f0" strokeWidth={3} strokeDasharray="10 8" />
            {km !== undefined && (
                <text x={320} y={312} textAnchor="middle" fontSize="20" fontWeight="800" fill="#e2e8f0">
                    {km} km
                </text>
            )}
            <text x={300} y={60} textAnchor="middle" fontSize="44" fontWeight="800" fill="#f8fafc">
                {count === null ? "⚡ ? s" : `${count.toFixed(1)} s`}
            </text>
            <text x={300} y={376} textAnchor="middle" fontSize="15" fill="#e2e8f0">
                Count from the flash to the thunder.
            </text>
        </svg>
    );
}
