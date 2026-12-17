"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { overhangAltitudes, shadowDrop, type OverhangSpec, type Side, noonAltitude, OPPOSITE, uValue, R_SURFACES, type Layer } from "../../house-architect/climate";
import { doorSweep, rad, ridgeRiseM, stairStats, STAIR, type Swing } from "../../house-architect/geometry";
import { sagMm, SAG_LIMIT, LINTEL_BEARING, type WallPlan } from "../../house-architect/structure";
import type { DoorScene as DoorData } from "../../house-architect/levels";

export const FRAME = "mx-auto w-full rounded-3xl border-4 border-[#1e293b] bg-[#f8fafc]";

function Svg({ w = 600, h = 360, label, children, className = "" }: { w?: number; h?: number; label: string; children: ReactNode; className?: string }) {
    return (
        <svg viewBox={`0 0 ${w} ${h}`} className={`${FRAME} ${className}`} role="img" aria-label={label}>
            {children}
        </svg>
    );
}

const onKey = (fn: () => void) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fn();
    }
};

// ---------- a slice through a house ----------
export type PartId = "rafter" | "ridge" | "roofCover" | "ceilingJoist" | "wall" | "lintel" | "window" | "floorJoist" | "foundation";
const PART_NAMES: Record<PartId, string> = { rafter: "Rafter", ridge: "Ridge", roofCover: "Roof covering", ceilingJoist: "Ceiling joist", wall: "Wall", lintel: "Lintel", window: "Window", floorJoist: "Floor joist", foundation: "Foundation" };

export function SectionScene({ selected = [], onToggle, labels = false, push = false }: { selected?: string[]; onToggle?: (id: PartId) => void; labels?: boolean; push?: boolean }) {
    const part = (id: PartId, children: (fill: (base: string) => string) => ReactNode) => {
        const on = selected.includes(id);
        return (
            <g
                key={id}
                role={onToggle ? "button" : undefined}
                tabIndex={onToggle ? 0 : undefined}
                aria-label={onToggle ? `${PART_NAMES[id]}${on ? ", selected" : ""}` : undefined}
                aria-pressed={onToggle ? on : undefined}
                className={onToggle ? "cursor-pointer outline-none focus-visible:opacity-80" : ""}
                onClick={onToggle ? () => onToggle(id) : undefined}
                onKeyDown={onToggle ? onKey(() => onToggle(id)) : undefined}
            >
                {children((base) => (on ? "#fb923c" : base))}
            </g>
        );
    };
    const lab = (x: number, y: number, t: string, anchor: "start" | "end" | "middle" = "start") =>
        labels && (
            <text x={x} y={y} fontSize="14" fontWeight="bold" fill="#0f172a" textAnchor={anchor} stroke="#f8fafc" strokeWidth={4} paintOrder="stroke">
                {t}
            </text>
        );
    return (
        <Svg h={400} label="A slice through a small house showing the roof, walls, floor and foundation">
            <rect x="0" y="300" width="600" height="100" fill="#a98467" />
            <rect x="0" y="300" width="600" height="6" fill="#4d7c0f" />
            {part("foundation", (f) => (
                <>
                    <rect x="112" y="300" width="32" height="40" fill={f("#94a3b8")} stroke="#475569" strokeWidth={2} />
                    <rect x="98" y="340" width="60" height="16" fill={f("#94a3b8")} stroke="#475569" strokeWidth={2} />
                    <rect x="456" y="300" width="32" height="40" fill={f("#94a3b8")} stroke="#475569" strokeWidth={2} />
                    <rect x="442" y="340" width="60" height="16" fill={f("#94a3b8")} stroke="#475569" strokeWidth={2} />
                </>
            ))}
            {part("floorJoist", (f) => (
                <>
                    <rect x="112" y="286" width="376" height="14" fill={f("#d6a35c")} stroke="#92400e" strokeWidth={2} />
                    {[160, 220, 280, 340, 400, 450].map((x) => (
                        <rect key={x} x={x} y="286" width="6" height="14" fill={f("#b7791f")} />
                    ))}
                </>
            ))}
            {part("wall", (f) => (
                <>
                    <rect x="112" y="150" width="30" height="136" fill={f("#e7c8a9")} stroke="#92400e" strokeWidth={2} />
                    <rect x="458" y="150" width="30" height="28" fill={f("#e7c8a9")} stroke="#92400e" strokeWidth={2} />
                    <rect x="458" y="250" width="30" height="36" fill={f("#e7c8a9")} stroke="#92400e" strokeWidth={2} />
                </>
            ))}
            {part("window", (f) => <rect x="464" y="190" width="18" height="60" fill={f("#7dd3fc")} stroke="#0369a1" strokeWidth={2} />)}
            {part("lintel", (f) => <rect x="452" y="178" width="42" height="12" fill={f("#475569")} stroke="#0f172a" strokeWidth={2} />)}
            {part("ceilingJoist", (f) => <rect x="112" y="138" width="376" height="12" fill={f("#d6a35c")} stroke="#92400e" strokeWidth={2} />)}
            {part("roofCover", (f) => <polyline points="84,142 300,28 516,142" fill="none" stroke={f("#dc2626")} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />)}
            {part("rafter", (f) => (
                <>
                    <line x1="96" y1="140" x2="300" y2="40" stroke={f("#b45309")} strokeWidth={10} strokeLinecap="round" />
                    <line x1="504" y1="140" x2="300" y2="40" stroke={f("#b45309")} strokeWidth={10} strokeLinecap="round" />
                </>
            ))}
            {part("ridge", (f) => <rect x="292" y="32" width="16" height="26" fill={f("#78350f")} stroke="#451a03" strokeWidth={2} />)}
            {push && (
                <g stroke="#dc2626" strokeWidth={5} fill="#dc2626">
                    <line x1="108" y1="152" x2="70" y2="168" />
                    <polygon points="62,172 76,160 80,174" />
                    <line x1="492" y1="152" x2="530" y2="168" />
                    <polygon points="538,172 524,160 520,174" />
                    <text x="300" y="196" fontSize="15" fontWeight="bold" textAnchor="middle" stroke="none">
                        The rafters push the walls out!
                    </text>
                </g>
            )}
            {lab(300, 22, "Ridge", "middle")}
            {lab(190, 62, "Rafter", "end")}
            {lab(470, 80, "Roof covering")}
            {lab(300, 128, "Ceiling joist", "middle")}
            {lab(100, 220, "Wall", "end")}
            {lab(500, 184, "Lintel")}
            {lab(500, 224, "Window")}
            {lab(300, 330, "Floor joists", "middle")}
            {lab(90, 350, "Foundation", "end")}
        </Svg>
    );
}

// ---------- small diagrams: foundations and roof shapes ----------
export function DiagramIcon({ id }: { id: string }) {
    const ground = <rect x="0" y="34" width="80" height="16" fill="#a98467" />;
    const roof = (pts: string) => <polygon points={pts} fill="#ef4444" stroke="#7f1d1d" strokeWidth={2} strokeLinejoin="round" />;
    const house = <rect x="14" y="24" width="52" height="12" fill="#fde68a" stroke="#92400e" strokeWidth={2} />;
    const roofs: Record<string, ReactNode> = {
        gable: roof("10,26 40,6 70,26"),
        hip: roof("6,26 22,10 58,10 74,26"),
        flat: <rect x="8" y="18" width="64" height="8" fill="#ef4444" stroke="#7f1d1d" strokeWidth={2} />,
        shed: roof("10,26 10,14 70,4 70,26"),
        mansard: roof("6,26 20,12 30,6 50,6 60,12 74,26"),
        gambrel: roof("8,26 18,13 40,4 62,13 72,26"),
    };
    if (id in roofs)
        return (
            <svg viewBox="0 0 80 40" className="h-10 w-16" aria-hidden>
                {house}
                {roofs[id]}
            </svg>
        );
    return (
        <svg viewBox="0 0 80 50" className="h-10 w-16" aria-hidden>
            {id === "basement" && <rect x="16" y="34" width="48" height="14" fill="#e2e8f0" />}
            {ground}
            {id === "slab" && <rect x="12" y="28" width="56" height="8" fill="#94a3b8" stroke="#475569" strokeWidth={2} />}
            {id === "crawl" && (
                <>
                    <rect x="12" y="22" width="56" height="5" fill="#d6a35c" stroke="#92400e" strokeWidth={1.5} />
                    <rect x="12" y="27" width="6" height="9" fill="#94a3b8" />
                    <rect x="62" y="27" width="6" height="9" fill="#94a3b8" />
                    <rect x="37" y="27" width="6" height="9" fill="#94a3b8" />
                </>
            )}
            {id === "basement" && (
                <>
                    <rect x="12" y="22" width="56" height="5" fill="#d6a35c" stroke="#92400e" strokeWidth={1.5} />
                    <rect x="12" y="27" width="5" height="22" fill="#94a3b8" stroke="#475569" strokeWidth={1.5} />
                    <rect x="63" y="27" width="5" height="22" fill="#94a3b8" stroke="#475569" strokeWidth={1.5} />
                    <rect x="12" y="46" width="56" height="3" fill="#94a3b8" />
                </>
            )}
            {id === "pad" && (
                <>
                    <rect x="12" y="20" width="56" height="5" fill="#d6a35c" stroke="#92400e" strokeWidth={1.5} />
                    {[16, 37, 58].map((x) => (
                        <g key={x}>
                            <rect x={x} y="25" width="5" height="16" fill="#92400e" />
                            <rect x={x - 4} y="41" width="13" height="5" fill="#94a3b8" stroke="#475569" strokeWidth={1.5} />
                        </g>
                    ))}
                </>
            )}
        </svg>
    );
}

// ---------- walls on a plan ----------
export function WallsScene({ plan, sel, onToggle, reveal }: { plan: WallPlan; sel: string[]; onToggle: (id: string) => void; reveal?: string[] }) {
    const S = 50;
    const ox = 50;
    const oy = 30;
    const joists = [] as number[];
    for (let i = 0.5; i < (plan.joist === "x" ? plan.h : plan.w); i += 0.5) joists.push(i);
    return (
        <Svg h={420} label="A floor plan. The grey lines are floor joists. Tap inside walls to mark them.">
            <rect x={ox} y={oy} width={plan.w * S} height={plan.h * S} fill="#ffffff" />
            {joists.map((j) => (plan.joist === "x" ? <line key={j} x1={ox} x2={ox + plan.w * S} y1={oy + j * S} y2={oy + j * S} stroke="#cbd5e1" strokeWidth={2} /> : <line key={j} y1={oy} y2={oy + plan.h * S} x1={ox + j * S} x2={ox + j * S} stroke="#cbd5e1" strokeWidth={2} />))}
            <text x={ox + (plan.w * S) / 2} y={oy + plan.h * S + 36} textAnchor="middle" fontSize="15" fontWeight="bold" fill="#475569">
                Grey lines: floor joists run {plan.joist === "x" ? "left to right ↔" : "up and down ↕"}
            </text>
            {plan.walls.map((w) => {
                const on = sel.includes(w.id);
                const x1 = ox + w.x1 * S;
                const y1 = oy + w.y1 * S;
                const x2 = ox + w.x2 * S;
                const y2 = oy + w.y2 * S;
                const mx = x1 + (x2 - x1) * 0.3;
                const my = y1 + (y2 - y1) * 0.3;
                if (w.exterior) return <line key={w.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#334155" strokeWidth={12} strokeLinecap="square" />;
                const shown = reveal?.includes(w.id);
                return (
                    <g key={w.id} role="button" tabIndex={0} aria-pressed={on} aria-label={`Wall ${w.id}${on ? ", selected" : ""}`} className="cursor-pointer outline-none" onClick={() => onToggle(w.id)} onKeyDown={onKey(() => onToggle(w.id))}>
                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={34} />
                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={on ? "#f97316" : shown ? "#16a34a" : "#64748b"} strokeWidth={on ? 12 : 8} strokeLinecap="round" />
                        <circle cx={mx} cy={my} r={13} fill="#fff" stroke={on ? "#f97316" : "#64748b"} strokeWidth={2} />
                        <text x={mx} y={my + 5} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#0f172a">
                            {w.id}
                        </text>
                    </g>
                );
            })}
        </Svg>
    );
}

// ---------- roof pitch ----------
export function PitchScene({ halfSpan, pitch, overhang = 0, snow = false }: { halfSpan: number; pitch: number; overhang?: number; snow?: boolean }) {
    const rise = ridgeRiseM(halfSpan, pitch);
    const run = halfSpan + overhang;
    const s = Math.min(240 / run, 170 / Math.max(rise, 1));
    const cx = 300;
    const base = 270;
    const top = base - rise * s;
    const L = cx - halfSpan * s;
    const R = cx + halfSpan * s;
    const eaveL = cx - run * s;
    const eaveR = cx + run * s;
    const eaveY = base + overhang * Math.tan(rad(pitch)) * s;
    return (
        <Svg label={`A roof at ${pitch} degrees`}>
            <rect x={L} y={base} width={R - L} height={60} fill="#fde68a" stroke="#92400e" strokeWidth={3} />
            <polygon points={`${eaveL},${eaveY} ${cx},${top} ${eaveR},${eaveY} ${R},${base} ${L},${base}`} fill="#fecaca" stroke="#991b1b" strokeWidth={3} strokeLinejoin="round" />
            <line x1={cx} y1={top} x2={cx} y2={base} stroke="#64748b" strokeDasharray="5 5" />
            <line x1={cx} y1={base + 24} x2={R} y2={base + 24} stroke="#0369a1" strokeWidth={2} />
            <text x={(cx + R) / 2} y={base + 44} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#0369a1">
                half span {halfSpan} m
            </text>
            {overhang > 0 && (
                <text x={(R + eaveR) / 2 + 10} y={base - 8} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#0369a1">
                    overhang {overhang} m
                </text>
            )}
            <text x={cx + 8} y={(top + base) / 2} fontSize="14" fontWeight="bold" fill="#7f1d1d">
                rise {rise.toFixed(2)} m
            </text>
            <path d={`M ${eaveL + 60},${eaveY} A 60 60 0 0 0 ${eaveL + 60 * Math.cos(rad(pitch))},${eaveY - 60 * Math.sin(rad(pitch))}`} fill="none" stroke="#0f172a" strokeWidth={2} />
            <text x={eaveL + 70} y={eaveY - 8} fontSize="15" fontWeight="bold">
                {pitch}°
            </text>
            {overhang > 0 && (
                <text x={cx - 20} y={top - 12} textAnchor="end" fontSize="13" fontWeight="bold" fill="#7f1d1d">
                    rafter = ? (along the slope)
                </text>
            )}
            {snow && pitch < 30 && (
                <g fill="#e0f2fe" stroke="#7dd3fc">
                    <ellipse cx={cx} cy={top - 4} rx={40} ry={9} />
                </g>
            )}
        </Svg>
    );
}

// ---------- lintel ----------
export function LintelScene({ open, len }: { open: number; len: number }) {
    const k = 0.2;
    const wx = 40;
    const wy = 50;
    const ww = 520;
    const ox = 300 - (open * k) / 2;
    const lx = 300 - (len * k) / 2;
    const each = (len - open) / 2;
    const good = each >= LINTEL_BEARING;
    return (
        <Svg label="A wall with a window opening and a lintel above it">
            <defs>
                <pattern id="bricks" width="40" height="20" patternUnits="userSpaceOnUse">
                    <rect width="40" height="20" fill="#e7a58a" />
                    <path d="M0 0H40M0 10H40M0 20H40M20 0V10M0 10V20M40 10V20" stroke="#b45309" strokeWidth={1.5} fill="none" />
                </pattern>
            </defs>
            <rect x={wx} y={wy} width={ww} height={260} fill="url(#bricks)" stroke="#7c2d12" strokeWidth={3} />
            <rect x={ox} y={150} width={open * k} height={160} fill="#bae6fd" stroke="#0369a1" strokeWidth={3} />
            <rect x={lx} y={132} width={len * k} height={18} fill={len < open ? "#ef4444" : "#475569"} stroke="#0f172a" strokeWidth={3} />
            {each > 0 && (
                <>
                    <rect x={lx} y={152} width={each * k} height={8} fill={good ? "#22c55e" : "#ef4444"} />
                    <rect x={lx + len * k - each * k} y={152} width={each * k} height={8} fill={good ? "#22c55e" : "#ef4444"} />
                </>
            )}
            <text x={300} y={34} textAnchor="middle" fontSize="15" fontWeight="bold">
                opening {open} mm · lintel {len} mm · rests {Math.round(each)} mm each side
            </text>
            <text x={300} y={338} textAnchor="middle" fontSize="13" fill="#475569">
                green = enough wall under each end (at least {LINTEL_BEARING} mm)
            </text>
        </Svg>
    );
}

// ---------- beams and joists ----------
export function BeamScene({ spanMm, w, b, h, label }: { spanMm: number; w: number; b?: number; h?: number; label?: string }) {
    const x0 = 80;
    const x1 = 520;
    const y0 = 150;
    const sag = b && h ? sagMm(w, spanMm, { b, h }) : 0;
    const lim = spanMm / SAG_LIMIT;
    const k = Math.min(1, 100 / Math.max(sag, lim * 1.5)) * 6;
    const px = Math.min(sag * k, 130);
    const thick = h ? 8 + (h / 340) * 22 : 14;
    const pts = Array.from({ length: 41 }, (_, i) => {
        const t = i / 40;
        return `${x0 + (x1 - x0) * t},${y0 + 4 * t * (1 - t) * px}`;
    }).join(" ");
    const ok = sag <= lim;
    return (
        <Svg h={320} label={label ?? "A beam sagging under its load"}>
            {Array.from({ length: 12 }, (_, i) => (
                <g key={i} stroke="#6366f1" strokeWidth={2}>
                    <line x1={x0 + 20 + i * 36} y1={50} x2={x0 + 20 + i * 36} y2={y0 - 6} />
                    <polygon points={`${x0 + 14 + i * 36},${y0 - 12} ${x0 + 26 + i * 36},${y0 - 12} ${x0 + 20 + i * 36},${y0 - 3}`} fill="#6366f1" />
                </g>
            ))}
            <text x={300} y={40} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#4338ca">
                even load {w} kN/m
            </text>
            <line x1={x0} x2={x1} y1={y0 + lim * k + thick / 2} y2={y0 + lim * k + thick / 2} stroke="#16a34a" strokeDasharray="6 5" strokeWidth={2} />
            <text x={x1 + 4} y={y0 + lim * k + thick / 2 + 4} fontSize="11" fill="#16a34a">
                limit
            </text>
            <polyline points={pts} fill="none" stroke={b ? (ok ? "#92400e" : "#dc2626") : "#94a3b8"} strokeWidth={thick} strokeLinejoin="round" strokeDasharray={b ? undefined : "8 6"} />
            <polygon points={`${x0 - 14},${y0 + 40} ${x0 + 14},${y0 + 40} ${x0},${y0 + 14}`} fill="#64748b" />
            <polygon points={`${x1 - 14},${y0 + 40} ${x1 + 14},${y0 + 40} ${x1},${y0 + 14}`} fill="#64748b" />
            <line x1={x0} x2={x1} y1={y0 + 190} y2={y0 + 190} stroke="#0f172a" strokeWidth={2} />
            <text x={300} y={y0 + 184} textAnchor="middle" fontSize="14" fontWeight="bold">
                span {(spanMm / 1000).toFixed(1)} m
            </text>
            {b && h ? (
                <text x={300} y={y0 + 214} textAnchor="middle" fontSize="15" fontWeight="bold" fill={ok ? "#15803d" : "#b91c1c"}>
                    {b} × {h} mm: sags {sag.toFixed(1)} mm (limit {lim.toFixed(1)} mm)
                </text>
            ) : (
                <text x={300} y={y0 + 214} textAnchor="middle" fontSize="14" fill="#475569">
                    Pick a size to see how much it sags (the sag is drawn bigger than real).
                </text>
            )}
        </Svg>
    );
}

export function JoistScene({ spacing, widthM = 4.2 }: { spacing: number | null; widthM?: number }) {
    const S = 100;
    const x0 = 50;
    const sp = spacing ?? 600;
    const lines: number[] = [];
    for (let y = 0; y <= 3000 + 1; y += sp) lines.push(y);
    return (
        <Svg h={320} label="A floor seen from above with joists at the chosen spacing">
            <rect x={x0} y={40} width={widthM * S} height={190} fill="#fef3c7" stroke="#92400e" strokeWidth={3} />
            {lines.map((y) => (
                <rect key={y} x={x0} y={40 + (y / 3000) * 190 - (y === 3000 ? 6 : 0)} width={widthM * S} height={6} fill="#d6a35c" stroke="#92400e" />
            ))}
            <text x={x0 + (widthM * S) / 2} y={262} textAnchor="middle" fontSize="14" fontWeight="bold">
                joists span {widthM} m, spaced {spacing ? `${spacing} mm` : "?"} apart
            </text>
            <text x={x0 + (widthM * S) / 2} y={288} textAnchor="middle" fontSize="13" fill="#475569">
                Each joist carries a strip of floor as wide as the spacing.
            </text>
        </Svg>
    );
}

// ---------- stairs ----------
export function StairScene({ floor, risers, going, runAvail }: { floor: number; risers: number; going: number; runAvail: number }) {
    const k = 0.075;
    const x0 = 40;
    const yb = 330;
    const R = floor / risers;
    const st = stairStats(floor, risers, going);
    const pts = [`${x0},${yb}`];
    let x = x0;
    let y = yb;
    for (let i = 0; i < risers; i++) {
        y -= R * k;
        pts.push(`${x},${y}`);
        if (i < risers - 1) {
            x += going * k;
            pts.push(`${x},${y}`);
        }
    }
    const fits = st.run <= runAvail;
    const comfy = st.rule >= STAIR.ruleMin && st.rule <= STAIR.ruleMax;
    return (
        <Svg h={380} label="A staircase seen from the side">
            <line x1={x0} x2={x0 + runAvail * k} y1={yb} y2={yb} stroke="#16a34a" strokeWidth={5} />
            <text x={x0 + (runAvail * k) / 2} y={yb + 24} textAnchor="middle" fontSize="13" fill="#15803d" fontWeight="bold">
                free floor length {(runAvail / 1000).toFixed(1)} m
            </text>
            <line x1={x0 + runAvail * k} x2={x0 + runAvail * k} y1={yb - floor * k - 10} y2={yb} stroke="#16a34a" strokeDasharray="5 5" />
            <line x1={x0} x2={x0 + 540} y1={yb - floor * k} y2={yb - floor * k} stroke="#94a3b8" strokeWidth={3} />
            <polyline points={pts.join(" ")} fill="none" stroke={fits ? "#92400e" : "#dc2626"} strokeWidth={5} strokeLinejoin="round" />
            <text x={560} y={yb - floor * k - 8} textAnchor="end" fontSize="13" fill="#475569">
                upper floor, {floor} mm up
            </text>
            <text x={300} y={30} textAnchor="middle" fontSize="15" fontWeight="bold" fill={comfy ? "#15803d" : "#b45309"}>
                R = {st.riser.toFixed(0)} mm · G = {going} mm · 2R + G = {st.rule.toFixed(0)} mm
            </text>
            <text x={300} y={52} textAnchor="middle" fontSize="13" fill="#475569">
                angle {st.angle.toFixed(0)}° · needs {(st.run / 1000).toFixed(2)} m of floor
            </text>
        </Svg>
    );
}

// ---------- doors and corridors ----------
export function AccessScene({ door, hall }: { door: number; hall: number }) {
    const k = 0.2;
    const chair = 700 * k;
    return (
        <Svg h={360} label="A door and a corridor with a wheelchair">
            <text x={150} y={26} textAnchor="middle" fontSize="14" fontWeight="bold">
                Door
            </text>
            <rect x={20} y={90} width={130 - (door * k) / 2 + 10 > 0 ? 130 - (door * k) / 2 : 0} height={14} fill="#334155" />
            <rect x={150 + (door * k) / 2} y={90} width={130 - (door * k) / 2} height={14} fill="#334155" />
            <rect x={150 - chair / 2} y={118} width={chair} height={50} rx={8} fill={door >= 800 ? "#86efac" : "#fca5a5"} stroke="#0f172a" strokeWidth={2} />
            <text x={150} y={148} textAnchor="middle" fontSize="12" fontWeight="bold">
                ♿ 700 mm
            </text>
            <line x1={150 - (door * k) / 2} x2={150 + (door * k) / 2} y1={84} y2={84} stroke="#0369a1" strokeWidth={2} />
            <text x={150} y={76} textAnchor="middle" fontSize="13" fill="#0369a1" fontWeight="bold">
                {door} mm
            </text>
            <text x={450} y={26} textAnchor="middle" fontSize="14" fontWeight="bold">
                Corridor
            </text>
            <rect x={340} y={60} width={220} height={12} fill="#334155" />
            <rect x={340} y={60 + 12 + hall * k} width={220} height={12} fill="#334155" />
            <rect x={450 - chair / 2} y={72 + (hall * k - 50) / 2} width={chair} height={50} rx={8} fill={hall >= 1000 ? "#86efac" : "#fca5a5"} stroke="#0f172a" strokeWidth={2} />
            <text x={450} y={72 + hall * k / 2 + 4} textAnchor="middle" fontSize="12" fontWeight="bold">
                ♿
            </text>
            <text x={450} y={72 + hall * k + 50} textAnchor="middle" fontSize="13" fill="#0369a1" fontWeight="bold">
                {hall} mm wide
            </text>
        </Svg>
    );
}

// ---------- door swing ----------
export function DoorScene({ data, picked, hits, onPick }: { data: DoorData; picked: string | null; hits: Record<string, boolean>; onPick: (s: Swing) => void }) {
    const { x0, wallY, width, room } = data;
    const sector = (s: Swing) => {
        const sw = doorSweep(x0, wallY, width, s);
        const flag = sw.sx * sw.sy > 0 ? 1 : 0;
        return { sw, d: `M ${sw.cx} ${sw.cy} L ${sw.cx + sw.sx * sw.r} ${sw.cy} A ${sw.r} ${sw.r} 0 0 ${flag} ${sw.cx} ${sw.cy + sw.sy * sw.r} Z` };
    };
    const names: Record<Swing, string> = { LI: "hinge left, opens in", RI: "hinge right, opens in", LO: "hinge left, opens out", RO: "hinge right, opens out" };
    return (
        <svg viewBox={`-20 -20 ${room.w + 40} ${room.h + 120}`} className={`${FRAME} max-h-[34rem]`} role="img" aria-label="A bedroom door with four possible swings">
            <rect x={-20} y={wallY + 5} width={room.w + 40} height={95} fill="#e2e8f0" />
            <text x={room.w - 6} y={wallY + 90} textAnchor="end" fontSize="11" fill="#64748b">
                hall
            </text>
            <rect x={0} y={0} width={room.w} height={room.h} fill="#fffbeb" />
            <text x={150} y={40} textAnchor="middle" fontSize="14" fill="#92400e">
                bedroom
            </text>
            <rect x={190} y={60} width={100} height={150} fill="#c7d2fe" stroke="#4338ca" strokeWidth={2} rx={6} />
            <text x={240} y={140} textAnchor="middle" fontSize="13" fill="#3730a3">
                🛏 bed
            </text>
            {data.furniture.map((f) => (
                <g key={f.name}>
                    <rect x={f.x} y={f.y} width={f.w} height={f.h} fill="#a78bfa" stroke="#5b21b6" strokeWidth={2} />
                    <text x={f.x - 4} y={f.y - 5} fontSize="11" fill="#5b21b6">
                        {f.name}
                    </text>
                </g>
            ))}
            <rect x={data.hallStuff.x} y={data.hallStuff.y} width={data.hallStuff.w} height={data.hallStuff.h} fill="#fdba74" stroke="#9a3412" strokeWidth={2} />
            <text x={data.hallStuff.x + data.hallStuff.w / 2} y={data.hallStuff.y + 19} textAnchor="middle" fontSize="11" fill="#7c2d12">
                {data.hallStuff.name}
            </text>
            <line x1={0} y1={wallY} x2={x0} y2={wallY} stroke="#334155" strokeWidth={6} />
            <line x1={x0 + width} y1={wallY} x2={room.w} y2={wallY} stroke="#334155" strokeWidth={6} />
            <line x1={0} y1={0} x2={room.w} y2={0} stroke="#334155" strokeWidth={6} />
            <line x1={0} y1={0} x2={0} y2={room.h} stroke="#334155" strokeWidth={6} />
            <line x1={room.w} y1={0} x2={room.w} y2={room.h} stroke="#334155" strokeWidth={6} />
            {(["LI", "RI", "LO", "RO"] as Swing[]).map((s) => {
                const { sw, d } = sector(s);
                const on = picked === s;
                const bad = hits[s];
                return (
                    <g key={s} role="button" tabIndex={0} aria-label={`Door ${names[s]}${on ? ", selected" : ""}`} aria-pressed={on} className="cursor-pointer outline-none" onClick={() => onPick(s)} onKeyDown={onKey(() => onPick(s))}>
                        <path d={d} fill={on ? (bad ? "#ef444466" : "#22c55e66") : "#94a3b822"} stroke={on ? (bad ? "#dc2626" : "#16a34a") : "#64748b"} strokeWidth={on ? 3 : 1.5} strokeDasharray={on ? undefined : "4 4"} />
                        {on && <line x1={sw.cx} y1={sw.cy} x2={sw.cx} y2={sw.cy + sw.sy * sw.r} stroke={bad ? "#dc2626" : "#16a34a"} strokeWidth={5} strokeLinecap="round" />}
                        <text x={sw.cx + sw.sx * 28} y={sw.cy + sw.sy * 36 + 4} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#334155">
                            {s}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

// ---------- compass ----------
export function CompassScene({ side, hemisphere }: { side: string | null; hemisphere: string }) {
    const cx = 300;
    const cy = 170;
    const pos: Record<string, [number, number, number, number]> = { N: [cx - 70, cy - 70, 140, 8], S: [cx - 70, cy + 62, 140, 8], E: [cx + 62, cy - 70, 8, 140], W: [cx - 70, cy - 70, 8, 140] };
    return (
        <Svg h={340} label="A house seen from above with a compass">
            <circle cx={cx} cy={cy} r={140} fill="#ecfeff" stroke="#0e7490" strokeWidth={3} />
            <rect x={cx - 70} y={cy - 70} width={140} height={140} fill="#fef3c7" stroke="#92400e" strokeWidth={3} />
            {side && <rect x={pos[side][0]} y={pos[side][1]} width={pos[side][2]} height={pos[side][3]} fill="#38bdf8" stroke="#0369a1" strokeWidth={2} />}
            {([["N", cx, cy - 148], ["S", cx, cy + 162], ["E", cx + 156, cy + 6], ["W", cx - 156, cy + 6]] as const).map(([t, x, y]) => (
                <text key={t} x={x} y={y} textAnchor="middle" fontSize="20" fontWeight="bold" fill="#0e7490">
                    {t}
                </text>
            ))}
            <text x={cx} y={cy + 5} textAnchor="middle" fontSize="14" fill="#92400e">
                living room
            </text>
            <text x={cx} y={330} textAnchor="middle" fontSize="13" fill="#475569">
                {hemisphere}
            </text>
        </Svg>
    );
}

// ---------- the sun ----------
export function SunScene({ lat }: { lat: number }) {
    const eq = noonAltitude(lat, 0);
    const summer = noonAltitude(lat, 23.44);
    const winter = noonAltitude(lat, -23.44);
    const hy = 290;
    const R = 220;
    const sun = (a: number, color: string, label: string, dash = false) => {
        const y = hy - 6 - R * Math.sin(rad(a));
        const ex = 300 - R * Math.cos(rad(a)) * 0.9;
        return (
            <g key={label}>
                <line x1={300} y1={hy} x2={ex} y2={y} stroke={color} strokeWidth={2} strokeDasharray={dash ? "5 5" : undefined} />
                <circle cx={ex} cy={y} r={14} fill={color} />
                <text x={ex - 24} y={y + 5} textAnchor="end" fontSize="13" fontWeight="bold" fill="#0f172a">
                    {label}
                </text>
            </g>
        );
    };
    return (
        <Svg h={340} label={`The noon sun at three times of the year, latitude ${lat}`}>
            <rect x={0} y={hy} width={600} height={50} fill="#86efac" />
            <rect x={285} y={hy - 34} width={30} height={34} fill="#fde68a" stroke="#92400e" strokeWidth={2} />
            <polygon points={`280,${hy - 34} 300,${hy - 52} 320,${hy - 34}`} fill="#ef4444" />
            {sun(eq, "#fbbf24", `March / September: ${eq.toFixed(1)}°`)}
            {sun(summer, "#f97316", `21 June: ${summer.toFixed(1)}°`)}
            {sun(winter, "#94a3b8", "21 December: ?", true)}
            <text x={300} y={26} textAnchor="middle" fontSize="14" fontWeight="bold">
                Latitude {lat}° N · noon sun heights (drawn from the house)
            </text>
        </Svg>
    );
}

export function OverhangScene({ spec, depth }: { spec: OverhangSpec; depth: number }) {
    const a = overhangAltitudes(spec);
    const k = 90;
    const panel = (px: number, alt: number, title: string, summer: boolean) => {
        const wallX = px + 100;
        const y0 = 70;
        const drop = shadowDrop(depth, alt);
        const winTop = y0 + spec.topGap * k;
        const winBot = winTop + spec.winH * k;
        const shadeBot = Math.min(winBot, Math.max(winTop, y0 + drop * k));
        const shadowY = Math.min(y0 + drop * k, 330);
        const tipX = wallX + depth * k;
        const rayLen = 120;
        const dx = rayLen * Math.cos(rad(alt));
        const dy = rayLen * Math.sin(rad(alt));
        const good = summer ? drop >= spec.topGap + spec.winH : drop <= spec.topGap + spec.winterShade;
        return (
            <g>
                <text x={px + 140} y={30} textAnchor="middle" fontSize="14" fontWeight="bold">
                    {title} · sun {alt.toFixed(0)}°
                </text>
                <rect x={px} y={y0 - 4} width={100} height={250} fill="#fde68a" stroke="#92400e" strokeWidth={2} />
                <rect x={wallX - 12} y={winTop} width={12} height={winBot - winTop} fill="#7dd3fc" stroke="#0369a1" strokeWidth={2} />
                <rect x={wallX - 12} y={winTop} width={12} height={Math.max(0, shadeBot - winTop)} fill="#1e3a8a" />
                <rect x={wallX} y={y0 - 6} width={Math.max(depth * k, 2)} height={6} fill="#78350f" />
                <line x1={tipX} y1={y0} x2={tipX + dx} y2={y0 - dy} stroke="#f59e0b" strokeWidth={3} />
                <line x1={tipX} y1={y0} x2={wallX} y2={shadowY} stroke="#f59e0b" strokeWidth={3} strokeDasharray="6 4" />
                <text x={tipX + dx} y={y0 - dy - 6} fontSize="22" textAnchor="middle">
                    ☀
                </text>
                <text x={px + 140} y={344} textAnchor="middle" fontSize="12" fontWeight="bold" fill={good ? "#15803d" : "#b91c1c"}>
                    {summer ? "window shaded?" : "winter sun gets in?"} {good ? "✔ yes" : "✘ no"}
                </text>
            </g>
        );
    };
    return (
        <Svg h={360} label="Side view of a window with an overhang, at summer noon and winter noon">
            {panel(10, a.summer, "Summer noon", true)}
            {panel(310, a.winter, "Winter noon", false)}
        </Svg>
    );
}

// ---------- air flow ----------
export function VentScene({ windFrom, open, onToggle }: { windFrom: Side; open: string[]; onToggle: (s: Side) => void }) {
    const x = 170;
    const y = 80;
    const w = 260;
    const h = 190;
    const slots: Record<Side, [number, number, number, number]> = { N: [x + w / 2 - 35, y - 5, 70, 10], S: [x + w / 2 - 35, y + h - 5, 70, 10], W: [x - 5, y + h / 2 - 35, 10, 70], E: [x + w - 5, y + h / 2 - 35, 10, 70] };
    const inOpen = open.includes(windFrom);
    const outOpen = open.includes(OPPOSITE[windFrom]);
    const flows = inOpen && outOpen;
    return (
        <Svg h={350} label="A house seen from above. Tap a wall to open or close its window.">
            <rect x={x} y={y} width={w} height={h} fill="#fef3c7" stroke="#334155" strokeWidth={8} />
            <text x={x + w / 2} y={y + h / 2 + 5} textAnchor="middle" fontSize="15" fill="#92400e">
                🏠 inside
            </text>
            {[0, 1, 2].map((i) => (
                <text key={i} x={30 + i * 18} y={y + 40 + i * 50} fontSize="22" fill="#38bdf8">
                    💨
                </text>
            ))}
            <text x={10} y={y + 200} fontSize="13" fontWeight="bold" fill="#0369a1">
                wind from the west →
            </text>
            {(["N", "E", "S", "W"] as Side[]).map((s) => {
                const [sx, sy, sw, sh] = slots[s];
                const on = open.includes(s);
                return (
                    <g key={s} role="button" tabIndex={0} aria-pressed={on} aria-label={`${s} window ${on ? "open" : "closed"}`} className="cursor-pointer outline-none" onClick={() => onToggle(s)} onKeyDown={onKey(() => onToggle(s))}>
                        <rect x={sx - 14} y={sy - 14} width={sw + 28} height={sh + 28} fill="transparent" />
                        <rect x={sx} y={sy} width={sw} height={sh} fill={on ? "#bbf7d0" : "#7dd3fc"} stroke={on ? "#16a34a" : "#0369a1"} strokeWidth={3} />
                        <text x={sx + sw / 2} y={s === "N" ? sy - 10 : s === "S" ? sy + sh + 20 : sy + sh / 2 + 5} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#0f172a" dx={s === "W" ? -22 : s === "E" ? 22 : 0}>
                            {s} {on ? "open" : "shut"}
                        </text>
                    </g>
                );
            })}
            {flows && (
                <g stroke="#16a34a" strokeWidth={4} fill="#16a34a">
                    <line x1={x - 10} y1={y + h / 2 - 12} x2={x + w + 20} y2={y + h / 2 - 12} />
                    <line x1={x - 10} y1={y + h / 2 + 24} x2={x + w + 20} y2={y + h / 2 + 24} />
                    <polygon points={`${x + w + 34},${y + h / 2 - 12} ${x + w + 18},${y + h / 2 - 20} ${x + w + 18},${y + h / 2 - 4}`} />
                    <polygon points={`${x + w + 34},${y + h / 2 + 24} ${x + w + 18},${y + h / 2 + 16} ${x + w + 18},${y + h / 2 + 32}`} />
                </g>
            )}
            {!flows && inOpen && (
                <text x={x + w / 2} y={y + h / 2 + 40} textAnchor="middle" fontSize="13" fill="#b91c1c" fontWeight="bold">
                    Air comes in but has nowhere to go
                </text>
            )}
            {flows && (
                <text x={x + w / 2} y={y + h / 2 + 60} textAnchor="middle" fontSize="13" fill="#15803d" fontWeight="bold">
                    A cool breeze runs through!
                </text>
            )}
        </Svg>
    );
}

// ---------- insulation ----------
export function InsulationScene({ fixed, mm, lambda }: { fixed: Layer[]; mm: number; lambda: number }) {
    const layers: (Layer & { color: string })[] = [
        { ...fixed[0], color: "#e7a58a" },
        { name: "Insulation", mm, lambda, color: "#fde047" },
        { ...fixed[1], color: "#cbd5e1" },
        { ...fixed[2], color: "#fef3c7" },
    ];
    const k = 1.1;
    const total = layers.reduce((a, l) => a + l.mm, 0) * k;
    const x0 = 300 - total / 2;
    const rTot = 1 / uValue(layers);
    const outT = 0;
    const inT = 20;
    let x = x0;
    let r = R_SURFACES * (0.04 / 0.17);
    const pts: string[] = [`${x0 - 70},${230 - outT * 5}`];
    const temp = (rr: number) => outT + ((inT - outT) * rr) / rTot;
    pts.push(`${x0},${230 - temp(r) * 5}`);
    const boxes = layers.map((l) => {
        const bx = x;
        const w = l.mm * k;
        x += w;
        r += l.mm / 1000 / l.lambda;
        pts.push(`${x},${230 - temp(r) * 5}`);
        return { l, bx, w };
    });
    pts.push(`${x + 70},${230 - inT * 5}`);
    return (
        <Svg h={330} label="A cross-section of a cavity wall and the temperature through it">
            <text x={40} y={30} fontSize="14" fontWeight="bold" fill="#0369a1">
                OUTSIDE 0°C
            </text>
            <text x={560} y={30} textAnchor="end" fontSize="14" fontWeight="bold" fill="#b91c1c">
                INSIDE 20°C
            </text>
            {boxes.map(({ l, bx, w }) => (
                <g key={l.name}>
                    <rect x={bx} y={240} width={Math.max(w, 1)} height={60} fill={l.color} stroke="#475569" strokeWidth={1.5} />
                    {w > 40 && (
                        <text x={bx + w / 2} y={275} textAnchor="middle" fontSize="11" fontWeight="bold">
                            {l.name === "Insulation" ? `${l.mm}` : l.name}
                        </text>
                    )}
                </g>
            ))}
            <polyline points={pts.join(" ")} fill="none" stroke="#ef4444" strokeWidth={3} />
            <text x={300} y={322} textAnchor="middle" fontSize="12" fill="#475569">
                The red line is the temperature through the wall. A steep drop means the layer is holding the heat in.
            </text>
            <text x={300} y={60} textAnchor="middle" fontSize="14" fontWeight="bold">
                U = {uValue(layers).toFixed(2)} W/m²K
            </text>
        </Svg>
    );
}

// ---------- stilts ----------
export function StiltScene({ h, flood, freeboard }: { h: number; flood: number; freeboard: number }) {
    const k = 62;
    const g = 300;
    const floorY = g - h * k;
    const ok = h >= flood + freeboard - 1e-9;
    return (
        <Svg h={360} label="A house on stilts above a flood">
            <rect x={0} y={g} width={600} height={60} fill="#a98467" />
            <rect x={0} y={g - flood * k} width={600} height={flood * k} fill="#38bdf8" opacity={0.7} />
            <line x1={0} x2={600} y1={g - (flood + freeboard) * k} y2={g - (flood + freeboard) * k} stroke="#16a34a" strokeDasharray="6 5" strokeWidth={2} />
            <text x={590} y={g - (flood + freeboard) * k - 6} textAnchor="end" fontSize="12" fontWeight="bold" fill="#15803d">
                flood {flood} m + safety margin {freeboard} m
            </text>
            {[200, 260, 340, 400].map((x) => (
                <rect key={x} x={x - 4} y={floorY} width={8} height={g - floorY + 20} fill="#92400e" />
            ))}
            <rect x={170} y={floorY - 6} width={260} height={8} fill="#d6a35c" stroke="#92400e" strokeWidth={2} />
            <rect x={180} y={floorY - 70} width={240} height={64} fill={ok ? "#fde68a" : "#fecaca"} stroke="#92400e" strokeWidth={3} />
            <polygon points={`165,${floorY - 70} 300,${floorY - 120} 435,${floorY - 70}`} fill="#ef4444" stroke="#7f1d1d" strokeWidth={3} strokeLinejoin="round" />
            <text x={300} y={floorY - 30} textAnchor="middle" fontSize="14" fontWeight="bold">
                floor {h.toFixed(1)} m above ground
            </text>
        </Svg>
    );
}

// ---------- a scaled drawing ----------
export function ScaleScene({ w, h, denom }: { w: number; h: number; denom: number }) {
    const k = 4;
    const x0 = 60;
    const y0 = 60;
    const mmPerM = 1000 / denom;
    return (
        <Svg h={360} label={`A room drawn at 1:${denom}. It is ${w} mm wide and ${h} mm deep on paper.`}>
            <rect x={x0} y={y0} width={w * k} height={h * k} fill="#fffbeb" stroke="#334155" strokeWidth={6} />
            <text x={x0 + (w * k) / 2} y={y0 + (h * k) / 2 + 5} textAnchor="middle" fontSize="16" fontWeight="bold" fill="#92400e">
                Living room
            </text>
            <line x1={x0} x2={x0 + w * k} y1={y0 - 18} y2={y0 - 18} stroke="#0369a1" strokeWidth={2} />
            <text x={x0 + (w * k) / 2} y={y0 - 24} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#0369a1">
                {w} mm on paper
            </text>
            <line x1={x0 + w * k + 20} x2={x0 + w * k + 20} y1={y0} y2={y0 + h * k} stroke="#0369a1" strokeWidth={2} />
            <text x={x0 + w * k + 28} y={y0 + (h * k) / 2} fontSize="14" fontWeight="bold" fill="#0369a1">
                {h} mm
            </text>
            <g transform={`translate(${x0} ${y0 + h * k + 50})`}>
                {[0, 1, 2, 3].map((m) => (
                    <g key={m}>
                        <rect x={m * mmPerM * k} y={0} width={mmPerM * k} height={12} fill={m % 2 ? "#fff" : "#0f172a"} stroke="#0f172a" />
                        <text x={m * mmPerM * k} y={30} textAnchor="middle" fontSize="12">
                            {m} m
                        </text>
                    </g>
                ))}
                <text x={4 * mmPerM * k} y={30} textAnchor="middle" fontSize="12">
                    4 m
                </text>
                <text x={0} y={52} fontSize="12" fill="#475569">
                    Scale bar: this length is 1 m in real life at 1:{denom}
                </text>
            </g>
        </Svg>
    );
}

// ---------- a pad footing ----------
export function FootingScene({ load, soil, side }: { load: number; soil: number; side: number }) {
    const w = Math.max(30, Math.min(side * 130, 360));
    return (
        <Svg h={360} label="A post standing on a square concrete pad in the soil">
            <rect x={0} y={230} width={600} height={130} fill="#a98467" />
            <rect x={0} y={230} width={600} height={6} fill="#4d7c0f" />
            <rect x={300 - w / 2} y={236} width={w} height={26} fill="#94a3b8" stroke="#475569" strokeWidth={3} />
            <rect x={292} y={90} width={16} height={146} fill="#92400e" />
            <text x={300} y={50} textAnchor="middle" fontSize="15" fontWeight="bold">
                {load} kN from the building
            </text>
            <polygon points="300,78 288,58 312,58" fill="#dc2626" />
            {Array.from({ length: 7 }, (_, i) => {
                const x = 300 - w / 2 + ((i + 0.5) * w) / 7;
                return <polygon key={i} points={`${x},266 ${x - 5},280 ${x + 5},280`} fill="#16a34a" />;
            })}
            <text x={300} y={308} textAnchor="middle" fontSize="13" fill="#14532d" fontWeight="bold">
                soil pushes back, safe at {soil} kN per m²
            </text>
            <text x={300} y={338} textAnchor="middle" fontSize="13" fill="#0f172a">
                {w > 30 ? `your pad: ${side.toFixed(2)} m × ${side.toFixed(2)} m = ${(side * side).toFixed(2)} m² → ${((load / (side * side))).toFixed(0)} kN/m²` : "Type a side length to draw the pad."}
            </text>
        </Svg>
    );
}

// ---------- frost line ----------
export function FrostScene() {
    return (
        <Svg h={340} label="A house where the ground freezes 1.2 metres deep">
            <rect x={0} y={150} width={600} height={190} fill="#a98467" />
            <rect x={0} y={150} width={600} height={6} fill="#4d7c0f" />
            <rect x={0} y={150} width={600} height={90} fill="#bae6fd" opacity={0.45} />
            <line x1={0} x2={600} y1={240} y2={240} stroke="#0369a1" strokeWidth={3} strokeDasharray="8 6" />
            <text x={590} y={232} textAnchor="end" fontSize="13" fontWeight="bold" fill="#0369a1">
                frost line: the ground freezes down to here (1.2 m)
            </text>
            <rect x={200} y={90} width={200} height={60} fill="#fde68a" stroke="#92400e" strokeWidth={3} />
            <polygon points="185,90 300,40 415,90" fill="#ef4444" stroke="#7f1d1d" strokeWidth={3} strokeLinejoin="round" />
            <text x={300} y={128} textAnchor="middle" fontSize="14" fontWeight="bold">
                the house
            </text>
            <text x={300} y={290} textAnchor="middle" fontSize="14" fill="#fff" fontWeight="bold">
                Freezing soil swells and lifts things above this line.
            </text>
            <text x={300} y={316} textAnchor="middle" fontSize="13" fill="#fff">
                The family also wants a store room and a workshop.
            </text>
        </Svg>
    );
}

// ---------- wall material ----------
const MATERIAL_FILL: Record<string, string> = { timber: "#d6a35c", brick: "#e7a58a", earth: "#c08457", concrete: "#cbd5e1", steel: "#94a3b8", glass: "#bae6fd" };
export function MaterialScene({ mode, picked }: { mode: "quake" | "mass"; picked: string | null }) {
    const fill = picked ? (MATERIAL_FILL[picked] ?? "#e5e7eb") : "#e5e7eb";
    const heavy = picked === "brick" || picked === "earth" || picked === "concrete";
    return (
        <Svg h={320} label={mode === "quake" ? "A house on shaking ground" : "A house in the desert, day and night"}>
            {mode === "quake" ? (
                <>
                    <rect x={0} y={250} width={600} height={70} fill="#a98467" />
                    <path d="M0 250 L60 244 L120 256 L180 244 L240 256 L300 244 L360 256 L420 244 L480 256 L540 244 L600 250" fill="none" stroke="#7c2d12" strokeWidth={4} />
                    <rect x={200} y={140} width={200} height={104} fill={fill} stroke="#475569" strokeWidth={4} />
                    <polygon points="185,140 300,80 415,140" fill="#ef4444" stroke="#7f1d1d" strokeWidth={3} strokeLinejoin="round" />
                    <text x={300} y={200} textAnchor="middle" fontSize="14" fontWeight="bold">
                        {picked ? (heavy ? "heavy and stiff" : "light") : "pick a material"}
                    </text>
                    <text x={120} y={200} fontSize="26">
                        〰
                    </text>
                    <text x={450} y={200} fontSize="26">
                        〰
                    </text>
                    <text x={300} y={40} textAnchor="middle" fontSize="15" fontWeight="bold" fill="#7c2d12">
                        The ground shakes. Heavy walls get shaken harder.
                    </text>
                </>
            ) : (
                <>
                    <rect x={0} y={0} width={300} height={320} fill="#fef3c7" />
                    <rect x={300} y={0} width={300} height={320} fill="#1e293b" />
                    <text x={150} y={36} textAnchor="middle" fontSize="16" fontWeight="bold" fill="#b45309">
                        Day 40°C ☀
                    </text>
                    <text x={450} y={36} textAnchor="middle" fontSize="16" fontWeight="bold" fill="#e0f2fe">
                        Night 10°C ☾
                    </text>
                    {[0, 300].map((o) => (
                        <g key={o}>
                            <rect x={o + 80} y={150} width={140} height={110} fill={fill} stroke="#475569" strokeWidth={4} />
                            <polygon points={`${o + 70},150 ${o + 150},110 ${o + 230},150`} fill="#ef4444" stroke="#7f1d1d" strokeWidth={3} strokeLinejoin="round" />
                        </g>
                    ))}
                    <text x={150} y={215} textAnchor="middle" fontSize="13" fontWeight="bold">
                        {picked ? (heavy ? "inside stays cool" : "inside gets hot") : "pick a material"}
                    </text>
                    <text x={450} y={215} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#0f172a">
                        {picked ? (heavy ? "walls give back the heat" : "inside gets cold") : ""}
                    </text>
                    <rect x={0} y={260} width={600} height={60} fill="#d6a35c" opacity={0.6} />
                </>
            )}
        </Svg>
    );
}
