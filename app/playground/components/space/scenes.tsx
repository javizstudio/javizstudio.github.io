"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BODIES, CITIES, CONSTELLATIONS, EARTH_RADIUS_KM, FAR_THINGS, ISS_ALT_KM, ISS_PERIOD_MIN, PHASES, PLANETS, cityById, gRatio, planetById } from "../../space-station/data";
import { edgeId, planetsForTap, type Mission, type State } from "../../space-station/missions";
import {
    DOCK_MAX_CLOSING,
    DOCK_MAX_OFFSET,
    DOCK_MAX_SIDE,
    circularSpeed,
    dockStart,
    dockStep,
    eclipseKind,
    formatHour,
    galaxyFraction,
    gravityAtAltitude,
    isDaytime,
    jumpHeight,
    lightSeconds,
    litFraction,
    localHour,
    moonFaceAngle,
    orbitInfo,
    panelPower,
    phaseIndex,
    planetRadius,
    seasonOf,
    simulateOrbit,
    sunDeclination,
    sunrisesAfter,
    visiblePlanets,
    weightOn,
    wrap360,
    zoomRange,
    PANEL_GOAL,
    type DockState,
} from "../../space-station/sim";
import { bonk, thud, tick } from "../../space-station/sound";
import { MoonDisc, PlanetCard, SCENE, StarField, svgPoint, usePlayback } from "./ui";

type Of<K extends Mission["kind"]> = Extract<Mission, { kind: K }>;
interface SceneProps<K extends Mission["kind"]> {
    m: Of<K>;
    s: State;
    set: (p: State) => void;
    sfx: boolean;
}
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

// ---------- order board (planets, moon phases, light travel) ----------
function shortName(name: string) {
    return name.split(" (")[0];
}
function shuffled(ids: string[], seed: number): string[] {
    const a = [...ids];
    let x = seed * 9301 + 49297;
    for (let i = a.length - 1; i > 0; i--) {
        x = (x * 9301 + 49297) % 233280;
        const j = Math.floor((x / 233280) * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    if (a.every((id, i) => id === ids[i])) a.reverse();
    return a;
}

export function OrderBoard({ m, s, set, sfx }: SceneProps<"order">) {
    const [toScale, setToScale] = useState(false);
    const [selected, setSelected] = useState<string | null>(null);
    const [drag, setDrag] = useState<{ id: string; x: number; y: number; from: number; sx: number; sy: number; moved: boolean } | null>(null);
    const n = m.items.length;
    const W = 800;
    const H = 420;
    const gap = m.style === "light" ? 150 : 84;
    const x0 = m.style === "planet" ? 140 : (W - gap * (n - 1)) / 2;
    const slotX = (i: number) => x0 + i * gap;
    const slotY = 120;
    const tray = useMemo(() => shuffled(m.items, m.seed), [m.items, m.seed]);
    const trayX = (id: string) => (W - gap * (n - 1)) / 2 + tray.indexOf(id) * gap;
    const trayY = 320;
    const slots = s.slots ?? [];
    const placed = (id: string) => slots.indexOf(id);
    const pos = (id: string) => {
        if (drag?.id === id) return { x: drag.x, y: drag.y };
        const i = placed(id);
        return i >= 0 ? { x: slotX(i), y: slotY } : { x: trayX(id), y: trayY };
    };
    const label = (id: string) => {
        if (m.style === "planet") return planetById(id).name;
        if (m.style === "phase") return PHASES.find((p) => p.id === id)!.name;
        return shortName(FAR_THINGS.find((f) => f.id === id)!.name);
    };
    const place = (id: string, slot: number | null, from: number) => {
        const next = [...slots];
        if (from >= 0) next[from] = null;
        if (slot !== null) {
            const other = next[slot];
            next[slot] = id;
            if (other && from >= 0) next[from] = other;
        }
        set({ slots: next });
    };
    const down = (id: string, e: React.PointerEvent) => {
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        const p = svgPoint((e.currentTarget as SVGGElement).ownerSVGElement!, e, W, H);
        const at = pos(id);
        setDrag({ id, x: at.x, y: at.y, from: placed(id), sx: p.x, sy: p.y, moved: false });
    };
    const move = (e: React.PointerEvent<SVGSVGElement>) => {
        if (!drag) return;
        const p = svgPoint(e.currentTarget, e, W, H);
        const moved = drag.moved || Math.hypot(p.x - drag.sx, p.y - drag.sy) > 8;
        const base = drag.from >= 0 ? { x: slotX(drag.from), y: slotY } : { x: trayX(drag.id), y: trayY };
        setDrag({ ...drag, moved, x: moved ? p.x : base.x, y: moved ? p.y : base.y });
    };
    const up = () => {
        if (!drag) return;
        if (!drag.moved) {
            setSelected(drag.id);
            setDrag(null);
            return;
        }
        let best = -1;
        let bd = 55;
        for (let i = 0; i < n; i++) {
            const d = Math.hypot(drag.x - slotX(i), drag.y - slotY);
            if (d < bd) {
                bd = d;
                best = i;
            }
        }
        if (sfx) tick(true);
        place(drag.id, best >= 0 ? best : null, drag.from);
        setSelected(drag.id);
        setDrag(null);
    };
    const tapSlot = (i: number) => {
        if (!selected || drag) return;
        if (sfx) tick(true);
        place(selected, i, placed(selected));
    };
    const item = (id: string) => {
        const { x, y } = pos(id);
        const isSel = selected === id;
        let body;
        if (m.style === "planet") {
            const p = planetById(id);
            const r = planetRadius(p.diameterKm, toScale);
            body = (
                <>
                    <circle r={r} fill={p.color} stroke="#fff" strokeWidth={isSel ? 2 : 0.6} />
                    {id === "saturn" && <ellipse rx={r * 1.8} ry={r * 0.45} fill="none" stroke="#fcd34d" strokeWidth={Math.max(1.5, r * 0.15)} transform="rotate(-18)" />}
                    <text y={Math.max(48, r + 18)} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#e2e8f0">
                        {p.name}
                    </text>
                </>
            );
        } else if (m.style === "phase") {
            const idx = PHASES.findIndex((q) => q.id === id);
            body = (
                <>
                    <MoonDisc alpha={idx * 45} r={28} cx={0} cy={0} />
                    {isSel && <circle r={33} fill="none" stroke="#fff" strokeWidth={2} />}
                    <text y={50} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#e2e8f0">
                        {label(id)
                            .split(" ")
                            .map((w, k) => (
                                <tspan key={w} x={0} dy={k ? 14 : 0}>
                                    {w}
                                </tspan>
                            ))}
                    </text>
                </>
            );
        } else {
            const f = FAR_THINGS.find((q) => q.id === id)!;
            body = (
                <>
                    <rect x={-62} y={-34} width={124} height={96} rx={14} fill="#1e293b" stroke={isSel ? "#fff" : "#475569"} strokeWidth={isSel ? 3 : 1.5} />
                    <text y={4} textAnchor="middle" fontSize="30">
                        {f.emoji}
                    </text>
                    <text y={30} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#e2e8f0">
                        {shortName(f.name).slice(0, 22)}
                    </text>
                    <text y={50} textAnchor="middle" fontSize="11" fill="#94a3b8">
                        light: {f.say}
                    </text>
                </>
            );
        }
        return (
            <g key={id} transform={`translate(${x} ${y})`} className="cursor-grab" onPointerDown={(e) => down(id, e)} role="button" aria-label={label(id)}>
                <circle r={m.style === "light" ? 56 : 36} fill="transparent" />
                {body}
            </g>
        );
    };
    return (
        <div className="flex flex-col gap-3">
            {m.style === "planet" && (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                    <button type="button" onClick={() => setToScale((v) => !v)} className="rounded-full border-2 border-border bg-card px-3 py-1 font-bold hover:bg-accent" aria-pressed={toScale}>
                        {toScale ? "🔭 To scale (real sizes)" : "👀 Easy to see"}
                    </button>
                    <span className="text-muted-foreground">{toScale ? "Real sizes, side by side. Jupiter is the biggest and Mercury is a tiny dot." : "Planets are drawn bigger than real so you can see them. Tap the button to see the true sizes."}</span>
                </div>
            )}
            <svg viewBox={`0 0 ${W} ${H}`} className={SCENE} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="group" aria-label="Drag the cards onto the numbered slots">
                <StarField w={W} h={H} />
                {m.style === "planet" && (
                    <>
                        <circle cx={-10} cy={slotY} r={78} fill="#facc15" opacity={0.9} />
                        <circle cx={-10} cy={slotY} r={100} fill="#facc15" opacity={0.12} />
                        <text x={48} y={slotY + 100} fontSize="13" fill="#fde68a" fontWeight="bold">
                            ☀ Sun
                        </text>
                        <line x1={70} x2={W - 10} y1={slotY} y2={slotY} stroke="#334155" strokeDasharray="3 6" />
                    </>
                )}
                {m.items.map((_, i) => (
                    <g key={i} onPointerUp={() => tapSlot(i)} className={selected ? "cursor-pointer" : ""}>
                        <circle cx={slotX(i)} cy={slotY} r={m.style === "light" ? 62 : 38} fill="#0f172a" stroke={drag && Math.hypot(drag.x - slotX(i), drag.y - slotY) < 55 ? "#fbbf24" : "#334155"} strokeWidth={2} strokeDasharray="5 5" opacity={0.9} />
                        <text x={slotX(i)} y={slotY - (m.style === "light" ? 70 : 46)} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#94a3b8">
                            {i + 1}
                        </text>
                    </g>
                ))}
                <text x={W / 2} y={trayY - 70} textAnchor="middle" fontSize="13" fill="#64748b">
                    {slots.some((x) => !x) ? "Drag from here, or tap a card and then tap a numbered slot" : "All placed. Press Check!"}
                </text>
                {tray.filter((id) => placed(id) < 0 && drag?.id !== id).map(item)}
                {m.items.filter((id) => placed(id) >= 0 && drag?.id !== id).map(item)}
                {drag && item(drag.id)}
            </svg>
            {m.style === "planet" && selected && <PlanetCard p={planetById(selected)} />}
            {m.style === "phase" && selected && <p className="card-pop p-3 text-sm font-semibold">{PHASES.find((p) => p.id === selected)!.name}: {Math.round(litFraction(PHASES.findIndex((p) => p.id === selected) * 45) * 100)}% of the Moon looks lit from Earth.</p>}
            {m.style === "light" && selected && <p className="card-pop p-3 text-sm font-semibold">{FAR_THINGS.find((f) => f.id === selected)!.name}: its light takes {FAR_THINGS.find((f) => f.id === selected)!.say} to reach us.</p>}
        </div>
    );
}

// ---------- tap the right ones ----------
export function TapBoard({ m, s, set }: SceneProps<"tap">) {
    const picked = s.picked ?? [];
    const [last, setLast] = useState<string | null>(null);
    const items = planetsForTap(m.style, m.options);
    return (
        <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Tap to pick">
                {items.map((it) => {
                    const on = picked.includes(it.id);
                    const r = m.style === "planet" ? planetRadius(planetById(it.id).diameterKm, false) : 24;
                    return (
                        <button
                            key={it.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                                set({ picked: on ? picked.filter((x) => x !== it.id) : [...picked, it.id] });
                                setLast(it.id);
                            }}
                            className={`flex flex-col items-center gap-1 rounded-2xl border-4 p-3 font-bold transition ${on ? "border-[#facc15] bg-[#1e293b] text-white" : "border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] hover:border-[#475569]"}`}
                        >
                            <svg viewBox="-42 -42 84 84" className="h-16 w-16" aria-hidden="true">
                                <circle r={r} fill={it.color} />
                                {it.id === "saturn" && <ellipse rx={r * 1.7} ry={r * 0.42} fill="none" stroke="#fcd34d" strokeWidth={3} transform="rotate(-18)" />}
                                {m.style === "star" && (
                                    <text y={9} textAnchor="middle" fontSize="26">
                                        {it.emoji}
                                    </text>
                                )}
                            </svg>
                            <span>{it.label}</span>
                            {on && <span className="text-xs text-[#facc15]">✔ picked</span>}
                        </button>
                    );
                })}
            </div>
            {m.style === "planet" && last && <PlanetCard p={planetById(last)} />}
        </div>
    );
}

// ---------- zoom out along the planets ----------
export function ZoomScene({ s, set }: SceneProps<"zoom">) {
    const z = s.zoom ?? 0;
    const range = zoomRange(z);
    const W = 800;
    const H = 260;
    const x = (au: number) => 40 + (au / range) * 720;
    const vis = visiblePlanets(range);
    const ticks = [0.5, 1, 2, 5, 10, 20, 30].filter((t) => t <= range).filter((t, i, a) => i === 0 || x(t) - x(a[i - 1]) > 34);
    return (
        <div className="flex flex-col gap-3">
            <svg viewBox={`0 0 ${W} ${H}`} className={SCENE} role="img" aria-label={`A map of the solar system out to ${range.toFixed(1)} AU`}>
                <StarField w={W} h={H} seed={3} />
                <circle cx={22} cy={130} r={16} fill="#facc15" />
                <line x1={40} x2={760} y1={130} y2={130} stroke="#334155" />
                {ticks.map((t) => (
                    <g key={t}>
                        <line x1={x(t)} x2={x(t)} y1={124} y2={136} stroke="#64748b" />
                        <text x={x(t)} y={158} textAnchor="middle" fontSize="11" fill="#64748b">
                            {t} AU
                        </text>
                    </g>
                ))}
                {PLANETS.filter((p) => vis.includes(p.id)).map((p, i) => (
                    <g key={p.id}>
                        <circle cx={x(p.au)} cy={130} r={5} fill={p.color} />
                        <text x={x(p.au)} y={100 - (i % 4) * 16} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#e2e8f0">
                            {p.name}
                        </text>
                        <line x1={x(p.au)} x2={x(p.au)} y1={104 - (i % 4) * 16} y2={124} stroke="#475569" />
                    </g>
                ))}
                <text x={W / 2} y={225} textAnchor="middle" fontSize="14" fill="#cbd5e1">
                    This map shows {range < 10 ? range.toFixed(1) : Math.round(range)} AU ({Math.round((range * 149.6) / 1) .toLocaleString("en-US")} million km). Sunlight crosses it in {lightSeconds(range * 149597870.7) < 3600 ? Math.round(lightSeconds(range * 149597870.7) / 60) + " minutes" : (lightSeconds(range * 149597870.7) / 3600).toFixed(1) + " hours"}.
                </text>
                <text x={W / 2} y={246} textAnchor="middle" fontSize="12" fill="#64748b">
                    The planet dots are NOT to scale. Real planets would be too small to see.
                </text>
            </svg>
            <label className="block text-sm font-bold">
                🔍 Zoom out
                <input type="range" min={0} max={1} step={0.005} value={z} onChange={(e) => set({ zoom: Number(e.target.value) })} className="mt-1 w-full accent-[#6366f1]" />
            </label>
            {vis.length > 0 && <PlanetCard p={planetById(vis[vis.length - 1])} />}
        </div>
    );
}

// ---------- spin the Earth ----------
export function SpinScene({ m, s, set }: SceneProps<"spin">) {
    const svg = useRef<SVGSVGElement>(null);
    const last = useRef<number | null>(null);
    const W = 640;
    const H = 420;
    const cx = 250;
    const cy = 210;
    const R = 140;
    const rot = s.rot ?? 0;
    const city = cityById(m.city);
    const hour = localHour(city.lon, rot);
    const ang = (e: React.PointerEvent) => {
        const p = svgPoint(svg.current!, e, W, H);
        return deg(Math.atan2(-(p.y - cy), p.x - cx));
    };
    const at = (lon: number, r: number) => ({ x: cx + r * Math.cos(rad(lon + rot)), y: cy - r * Math.sin(rad(lon + rot)) });
    return (
        <svg
            ref={svg}
            viewBox={`0 0 ${W} ${H}`}
            className={SCENE}
            onPointerDown={(e) => {
                (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                last.current = ang(e);
            }}
            onPointerMove={(e) => {
                if (last.current === null) return;
                const a = ang(e);
                let d = a - last.current;
                if (d > 180) d -= 360;
                if (d < -180) d += 360;
                last.current = a;
                set({ rot: rot + d });
            }}
            onPointerUp={() => (last.current = null)}
            onPointerCancel={() => (last.current = null)}
            role="img"
            aria-label={`The Earth seen from above the North Pole. It is ${formatHour(hour)} in ${city.name}.`}
        >
            <StarField w={W} h={H} seed={5} />
            <defs>
                <clipPath id="earth-clip">
                    <circle cx={cx} cy={cy} r={R} />
                </clipPath>
            </defs>
            {/* sunlight */}
            <circle cx={W + 40} cy={cy} r={120} fill="#facc15" />
            {[-110, -55, 0, 55, 110].map((dy) => (
                <g key={dy}>
                    <line x1={560} x2={cx + R + 20} y1={cy + dy} y2={cy + dy} stroke="#fde047" strokeWidth={2} opacity={0.5} strokeDasharray="8 8" />
                </g>
            ))}
            <circle cx={cx} cy={cy} r={R} fill="#0b1d3a" />
            <g clipPath="url(#earth-clip)">
                <rect x={cx} y={cy - R} width={R} height={2 * R} fill="#3b82f6" />
                <g transform={`rotate(${-rot} ${cx} ${cy})`}>
                    {/* a few simple continents so you can see the Earth turn */}
                    <path d={`M${cx + 40},${cy - 40} q30,-30 60,-5 q20,25 -10,45 q-35,15 -50,-40z`} fill="#16a34a" />
                    <path d={`M${cx - 30},${cy + 60} q20,-30 55,-10 q10,30 -20,45 q-30,5 -35,-35z`} fill="#16a34a" />
                    <path d={`M${cx - 100},${cy - 20} q30,-45 60,-10 q-5,40 -45,45 q-20,-10 -15,-35z`} fill="#15803d" />
                    <path d={`M${cx - 20},${cy - 105} q40,-12 55,10 q-20,22 -55,-10z`} fill="#16a34a" />
                </g>
                {/* night shading over the dark half */}
                <rect x={cx - R} y={cy - R} width={R} height={2 * R} fill="#020617" opacity={0.55} />
            </g>
            <circle cx={cx} cy={cy} r={R} fill="none" stroke="#93c5fd" strokeWidth={2} />
            <circle cx={cx} cy={cy} r={5} fill="#e2e8f0" />
            <text x={cx} y={cy - 12} textAnchor="middle" fontSize="11" fill="#e2e8f0">
                N pole
            </text>
            {CITIES.map((c) => {
                const p = at(c.lon, R);
                const out = at(c.lon, R + 16);
                const target = c.id === m.city;
                return (
                    <g key={c.id}>
                        <circle cx={p.x} cy={p.y} r={target ? 8 : 5} fill={target ? "#f43f5e" : "#f8fafc"} stroke="#0f172a" strokeWidth={2} />
                        <text x={out.x} y={out.y + 4} textAnchor={out.x < cx ? "end" : "start"} fontSize={target ? 15 : 12} fontWeight="bold" fill={target ? "#fda4af" : "#94a3b8"}>
                            {c.name}
                        </text>
                    </g>
                );
            })}
            <text x={cx - R - 6} y={30} fontSize="15" fontWeight="bold" fill="#93c5fd">
                🌙 Night side
            </text>
            <text x={cx + 20} y={30} fontSize="15" fontWeight="bold" fill="#fde047">
                ☀ Day side
            </text>
            <g transform="translate(480 300)">
                <rect x={-10} y={-30} width={150} height={92} rx={14} fill="#0f172a" stroke={isDaytime(hour) ? "#fde047" : "#6366f1"} strokeWidth={3} />
                <text x={65} y={-6} textAnchor="middle" fontSize="13" fill="#cbd5e1">
                    {city.name}
                </text>
                <text x={65} y={26} textAnchor="middle" fontSize="28" fontWeight="bold" fill="#fff">
                    {formatHour(hour)}
                </text>
                <text x={65} y={50} textAnchor="middle" fontSize="13" fill="#cbd5e1">
                    {isDaytime(hour) ? "☀ day" : "🌙 night"}
                </text>
            </g>
            <text x={W / 2} y={H - 10} textAnchor="middle" fontSize="12" fill="#64748b">
                Seen from above the North Pole. Drag the Earth round and round.
            </text>
        </svg>
    );
}

// ---------- seasons ----------
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function approxDate(L: number): string {
    const day = Math.round((wrap360(L) / 360) * 365 + 79) % 365; // 79 = 20 March
    const starts = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    let mo = 11;
    for (let i = 0; i < 12; i++) if (day >= starts[i]) mo = i;
    return `about ${MONTHS[mo]} ${day - starts[mo] + 1}`;
}
const SEASON_ICON = { spring: "🌱", summer: "☀️", autumn: "🍂", winter: "❄️" };
export function SeasonScene({ s, set }: { s: State; set: (p: State) => void }) {
    const svg = useRef<SVGSVGElement>(null);
    const [on, setOn] = useState(false);
    const W = 720;
    const H = 440;
    const cx = 360;
    const cy = 220;
    const rx = 270;
    const ry = 120;
    const L = s.L ?? 0;
    const tilt = s.tilt ?? 23.44;
    const phi = rad(90 - L);
    const ex = cx + rx * Math.cos(phi);
    const ey = cy + ry * Math.sin(phi);
    const away = Math.atan2(ey - cy, ex - cx);
    const E = 34;
    const n = seasonOf(L, "north");
    const so = seasonOf(L, "south");
    const none = tilt < 1;
    const decl = sunDeclination(L, tilt);
    const pick = (e: React.PointerEvent) => {
        const p = svgPoint(svg.current!, e, W, H);
        const a = deg(Math.atan2((p.y - cy) / ry, (p.x - cx) / rx));
        set({ L: wrap360(90 - a) });
    };
    const lean = rad(tilt);
    return (
        <svg
            ref={svg}
            viewBox={`0 0 ${W} ${H}`}
            className={SCENE}
            onPointerDown={(e) => {
                (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                setOn(true);
                pick(e);
            }}
            onPointerMove={(e) => on && pick(e)}
            onPointerUp={() => setOn(false)}
            onPointerCancel={() => setOn(false)}
            role="img"
            aria-label={none ? "The Earth with a straight axis goes round the Sun. No seasons." : `The Earth goes round the Sun. North: ${n}. South: ${so}.`}
        >
            <StarField w={W} h={H} seed={9} />
            <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="#334155" strokeWidth={2} strokeDasharray="6 6" />
            <circle cx={cx} cy={cy} r={46} fill="#facc15" opacity={0.2} />
            <circle cx={cx} cy={cy} r={32} fill="#facc15" />
            {/* where the Earth sits on each solstice and equinox */}
            {[0, 90, 180, 270].map((a) => {
                const q = rad(90 - a);
                const px = cx + rx * Math.cos(q);
                const py = cy + ry * Math.sin(q);
                const names: Record<number, string> = { 0: "Mar 20", 90: "Jun 21", 180: "Sep 22", 270: "Dec 21" };
                return (
                    <text key={a} x={px} y={py + (Math.sin(q) >= 0 ? 62 : -48)} textAnchor="middle" fontSize="11" fill="#64748b">
                        {names[a]}
                    </text>
                );
            })}
            <g transform={`translate(${ex} ${ey})`}>
                <circle r={E} fill="#3b82f6" />
                <path d={`M0,${-E} A${E},${E} 0 0 1 0,${E} Z`} fill="#020617" opacity={0.6} transform={`rotate(${deg(away)})`} />
                <circle r={E} fill="none" stroke="#bfdbfe" strokeWidth={1.5} />
                <line x1={-Math.sin(lean) * (E + 18)} y1={-Math.cos(lean) * (E + 18)} x2={Math.sin(lean) * (E + 18)} y2={Math.cos(lean) * (E + 18)} stroke="#f8fafc" strokeWidth={2.5} />
                <text x={-Math.sin(lean) * (E + 30)} y={-Math.cos(lean) * (E + 24)} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#fda4af">
                    N
                </text>
                <text x={Math.sin(lean) * (E + 28)} y={Math.cos(lean) * (E + 32)} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#93c5fd">
                    S
                </text>
                <circle r={E + 8} fill="transparent" className="cursor-grab" />
            </g>
            <g fontSize="15" fontWeight="bold">
                <rect x={14} y={14} width={230} height={86} rx={12} fill="#0f172a" stroke="#334155" />
                <text x={26} y={40} fill="#fda4af">
                    North: {none ? "no seasons" : `${n} ${SEASON_ICON[n]}`}
                </text>
                <text x={26} y={64} fill="#93c5fd">
                    South: {none ? "no seasons" : `${so} ${SEASON_ICON[so]}`}
                </text>
                <text x={26} y={88} fontSize="12" fill="#94a3b8" fontWeight="normal">
                    {approxDate(L)} · Sun over {Math.abs(decl).toFixed(0)}° {decl >= 0 ? "N" : "S"}
                </text>
            </g>
            <text x={W / 2} y={H - 10} textAnchor="middle" fontSize="12" fill="#64748b">
                Drag the Earth round its orbit. The axis always points the same way.
            </text>
        </svg>
    );
}

// ---------- the Moon ----------
export function MoonScene({ m, s, set }: { m: Mission; s: State; set: (p: State) => void }) {
    const svg = useRef<SVGSVGElement>(null);
    const [on, setOn] = useState(false);
    const W = 760;
    const H = 400;
    const cx = 220;
    const cy = 200;
    const OR = 130;
    const alpha = s.alpha ?? 0;
    const rate = s.rate ?? 1;
    const tidal = m.kind === "tidal";
    const mx = cx + OR * Math.cos(rad(alpha));
    const my = cy - OR * Math.sin(rad(alpha));
    const idx = phaseIndex(alpha);
    const ecl = eclipseKind(alpha);
    const face = rad(moonFaceAngle(alpha, rate));
    const pick = (e: React.PointerEvent) => {
        const p = svgPoint(svg.current!, e, W, H);
        set({ alpha: wrap360(deg(Math.atan2(-(p.y - cy), p.x - cx))) });
    };
    return (
        <svg
            ref={svg}
            viewBox={`0 0 ${W} ${H}`}
            className={SCENE}
            onPointerDown={(e) => {
                (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                setOn(true);
                pick(e);
            }}
            onPointerMove={(e) => on && pick(e)}
            onPointerUp={() => setOn(false)}
            onPointerCancel={() => setOn(false)}
            role="img"
            aria-label={`The Moon is at ${Math.round(alpha)} degrees round the Earth. We see a ${PHASES[idx].name}.`}
        >
            <StarField w={W} h={H} seed={11} />
            <circle cx={cx} cy={cy} r={OR} fill="none" stroke="#334155" strokeWidth={2} strokeDasharray="5 6" />
            {[70, 135, 200, 265, 330].map((y) => (
                <g key={y} stroke="#fde047" opacity={0.55}>
                    <line x1={470} x2={cx + OR + 40} y1={y} y2={y} strokeWidth={2} strokeDasharray="8 7" />
                    <path d={`M${cx + OR + 46},${y} l8,-5 v10 z`} fill="#fde047" stroke="none" />
                </g>
            ))}
            <text x={470} y={52} textAnchor="end" fontSize="13" fontWeight="bold" fill="#fde047">
                ☀ sunlight comes from here →
            </text>
            {/* shadows during an eclipse */}
            {ecl === "lunar" && <path d={`M${cx},${cy - 30} L${cx - 220},${cy - 18} L${cx - 220},${cy + 18} L${cx},${cy + 30} Z`} fill="#000" opacity={0.55} />}
            {ecl === "solar" && <path d={`M${mx},${my - 6} L${cx - 20},${cy - 6} L${cx - 20},${cy + 6} L${mx},${my + 6} Z`} fill="#000" opacity={0.7} />}
            {/* Earth */}
            <circle cx={cx} cy={cy} r={32} fill="#3b82f6" />
            <path d={`M0,-32 A32,32 0 0 0 0,32 Z`} transform={`translate(${cx} ${cy})`} fill="#020617" opacity={0.6} />
            <circle cx={cx} cy={cy} r={32} fill="none" stroke="#bfdbfe" strokeWidth={1.5} />
            <path d={`M${cx + 6},${cy - 18} q14,-6 18,6 q-6,14 -18,8z M${cx - 10},${cy + 8} q8,-4 10,8 q-6,6 -10,-8z`} fill="#16a34a" />
            <text x={cx} y={cy + 52} textAnchor="middle" fontSize="12" fill="#bfdbfe">
                Earth
            </text>
            {/* Moon */}
            <g className="cursor-grab">
                <circle cx={mx} cy={my} r={30} fill="transparent" />
                <circle cx={mx} cy={my} r={15} fill="#1e293b" stroke="#64748b" />
                <path d={`M0,-15 A15,15 0 0 1 0,15 Z`} transform={`translate(${mx} ${my})`} fill="#f1f5f9" />
                <circle cx={mx} cy={my} r={15} fill="none" stroke="#cbd5e1" strokeWidth={1.2} />
                {tidal && (
                    <>
                        <line x1={mx} y1={my} x2={mx + 26 * Math.cos(face)} y2={my - 26 * Math.sin(face)} stroke="#f43f5e" strokeWidth={2} />
                        <circle cx={mx + 15 * Math.cos(face)} cy={my - 15 * Math.sin(face)} r={4.5} fill="#f43f5e" stroke="#fff" strokeWidth={1} />
                    </>
                )}
            </g>
            {tidal && <line x1={mx} y1={my} x2={cx} y2={cy} stroke="#94a3b8" strokeDasharray="3 5" opacity={0.7} />}
            {/* what we see from Earth */}
            <g>
                <rect x={500} y={150} width={240} height={220} rx={16} fill="#0f172a" stroke="#334155" />
                {tidal ? (
                    <>
                        <text x={620} y={180} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#e2e8f0">
                            Turns per trip round the Earth
                        </text>
                        <text x={620} y={250} textAnchor="middle" fontSize="54" fontWeight="bold" fill={rate === 1 ? "#4ade80" : "#fff"}>
                            {rate}
                        </text>
                        <text x={620} y={290} textAnchor="middle" fontSize="13" fill="#94a3b8">
                            {rate === 1 ? "The dot keeps facing Earth!" : "The dot turns away from Earth."}
                        </text>
                    </>
                ) : (
                    <>
                        <text x={620} y={176} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#e2e8f0">
                            What we see from Earth
                        </text>
                        <MoonDisc alpha={alpha} r={52} cx={620} cy={256} />
                        <text x={620} y={338} textAnchor="middle" fontSize="15" fontWeight="bold" fill="#fff">
                            {PHASES[idx].name}
                        </text>
                        <text x={620} y={356} textAnchor="middle" fontSize="12" fill="#94a3b8">
                            {Math.round(litFraction(alpha) * 100)}% lit {ecl === "solar" ? "· ☀ Solar eclipse!" : ecl === "lunar" ? "· 🌑 Lunar eclipse!" : ""}
                        </text>
                    </>
                )}
            </g>
            <text x={cx} y={H - 10} textAnchor="middle" fontSize="12" fill="#64748b">
                Drag the Moon round the Earth.
            </text>
        </svg>
    );
}

// ---------- weight and jumping ----------
export function WorldScene({ m, s, set, kg }: { m: Of<"world">; s: State; set: (p: State) => void; kg: number }) {
    const body = BODIES.find((b) => b.id === (s.body ?? "earth"))!;
    const w = weightOn(kg, body);
    const jump = jumpHeight(0.5, body);
    const maxW = Math.max(...BODIES.map((b) => weightOn(kg, b)));
    return (
        <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="group" aria-label="Choose a world">
                {BODIES.map((b) => (
                    <button key={b.id} type="button" aria-pressed={b.id === body.id} onClick={() => set({ body: b.id })} className={`rounded-2xl border-4 p-2 text-sm font-bold ${b.id === body.id ? "border-[#facc15] bg-[#1e293b] text-white" : "border-[#1e293b] bg-[#0f172a] text-[#e2e8f0] hover:border-[#475569]"}`}>
                        <span className="block text-2xl">{b.emoji}</span>
                        {b.name.replace("the ", "")}
                    </button>
                ))}
            </div>
            <div className="rounded-3xl border-4 border-[#1e293b] bg-[#050816] p-4 text-white">
                <p className="text-sm text-[#94a3b8]">You have a mass of {kg} kg. On Earth you weigh {kg} kg.</p>
                <p className="mt-1 text-2xl font-extrabold">
                    On {body.name}: <span className="text-[#facc15]">{w < 10 ? w.toFixed(1) : Math.round(w)} kg</span> <span className="text-sm font-semibold text-[#94a3b8]">({gRatio(body).toFixed(2)}× Earth gravity)</span>
                </p>
                <div className="mt-3 flex flex-col gap-2 text-xs font-bold">
                    <div className="flex items-center gap-2">
                        <span className="w-14">Earth</span>
                        <div className="h-5 rounded-full bg-[#38bdf8]" style={{ width: `${(kg / maxW) * 100}%` }} />
                        <span>{kg} kg</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="w-14 truncate">{body.name.replace("the ", "")}</span>
                        <div className="h-5 rounded-full bg-[#facc15]" style={{ width: `${(w / maxW) * 100}%` }} />
                        <span>{w < 10 ? w.toFixed(1) : Math.round(w)} kg</span>
                    </div>
                </div>
                <p className="mt-4 text-sm">
                    🦘 A jump of 0.5 m on Earth becomes <b className="text-[#4ade80]">{jump.toFixed(1)} m</b> here.
                </p>
                <div className="mt-2 flex h-28 items-end gap-6 border-b-2 border-[#334155] px-4">
                    <div className="flex flex-col items-center">
                        <span className="text-3xl" style={{ marginBottom: `${Math.min(100, 0.5 * 28)}px` }}>
                            🧒
                        </span>
                        <span className="text-xs text-[#94a3b8]">Earth</span>
                    </div>
                    <div className="flex flex-col items-center">
                        <span className="text-3xl" style={{ marginBottom: `${Math.min(84, jump * 28)}px` }}>
                            🧒
                        </span>
                        <span className="text-xs text-[#94a3b8]">{body.name.replace("the ", "")}</span>
                    </div>
                </div>
                {m.rule.type === "jump" && <p className="mt-2 text-xs text-[#94a3b8]">Goal: a jump of {m.rule.atLeastM} m or more.</p>}
            </div>
        </div>
    );
}

// ---------- the orbit sandbox ----------
export function OrbitScene({ speed, alt, go, sfx }: { speed: number; alt: number; go: number; sfx: boolean }) {
    const W = 640;
    const H = 420;
    const cx = 320;
    const cy = 210;
    const scale = 52 / EARTH_RADIUS_KM; // px per km
    const info = orbitInfo(speed, alt);
    const run = useMemo(() => simulateOrbit(speed, alt, 3, 1500), [speed, alt]);
    const i = usePlayback(run.pts.length, 7000, go);
    const pos = (p: { x: number; y: number }) => ({ x: cx + p.x * scale, y: cy - p.y * scale });
    const trail = i >= 0 ? run.pts.slice(0, i + 1).map(pos) : [];
    const head = i >= 0 ? pos(run.pts[i]) : pos({ x: EARTH_RADIUS_KM + alt, y: 0 });
    const done = i === run.pts.length - 1 && go > 0;
    const msg = info.outcome === "orbit" ? "🛰 It keeps going round: an orbit!" : info.outcome === "fall" ? "💥 It falls back into the air." : "🚀 It escapes into space!";
    const sound = useRef(0);
    useEffect(() => {
        if (go && go !== sound.current) {
            sound.current = go;
            // the whoosh is played by the Launch button handler, nothing to do here
        }
    }, [go]);
    void sfx;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className={SCENE} role="img" aria-label={`A satellite launched at ${speed} km/s from ${alt} km up. ${msg}`}>
            <StarField w={W} h={H} seed={13} />
            <circle cx={cx} cy={cy} r={52} fill="#2563eb" />
            <circle cx={cx} cy={cy} r={52 + 100 * scale} fill="none" stroke="#7dd3fc" strokeOpacity={0.35} strokeWidth={2} />
            <path d={`M${cx - 20},${cy - 10} q14,-14 30,-4 q4,16 -12,22 q-18,0 -18,-18z`} fill="#16a34a" />
            <circle cx={cx} cy={cy} r={52} fill="none" stroke="#bfdbfe" strokeWidth={1.5} />
            <text x={cx} y={cy + 4} textAnchor="middle" fontSize="12" fill="#e0f2fe" fontWeight="bold">
                Earth
            </text>
            <line x1={cx + 52} y1={cy} x2={head.x > 0 ? pos({ x: EARTH_RADIUS_KM + alt, y: 0 }).x : cx + 60} y2={cy} stroke="#fde047" strokeWidth={2} />
            <path d={`M${pos({ x: EARTH_RADIUS_KM + alt, y: 0 }).x},${cy} l-5,12 h10 z`} fill="#fde047" transform={`rotate(180 ${pos({ x: EARTH_RADIUS_KM + alt, y: 0 }).x} ${cy})`} />
            <text x={pos({ x: EARTH_RADIUS_KM + alt, y: 0 }).x + 10} y={cy + 4} fontSize="11" fill="#fde047">
                launch
            </text>
            {trail.length > 1 && <polyline points={trail.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#f97316" strokeWidth={2.5} />}
            {i >= 0 && !done && (
                <text x={head.x} y={head.y + 6} textAnchor="middle" fontSize="20">
                    🛰
                </text>
            )}
            {done && (
                <text x={W / 2} y={40} textAnchor="middle" fontSize="20" fontWeight="bold" fill={info.outcome === "orbit" ? "#4ade80" : "#fbbf24"}>
                    {msg}
                </text>
            )}
            <text x={12} y={H - 12} fontSize="12" fill="#94a3b8">
                {info.outcome === "escape" ? "Furthest point: never comes back" : `Closest ${Math.round(info.peri - EARTH_RADIUS_KM).toLocaleString("en-US")} km · Furthest ${Math.round(info.apo - EARTH_RADIUS_KM).toLocaleString("en-US")} km above the ground`}
            </text>
            <text x={W - 12} y={H - 12} textAnchor="end" fontSize="12" fill="#94a3b8">
                circular speed here: {circularSpeed(alt).toFixed(2)} km/s
            </text>
        </svg>
    );
}

// ---------- gravity high up ----------
export function GravAltScene({ s, set }: { s: State; set: (p: State) => void }) {
    const alt = s.alt ?? 0;
    const g = gravityAtAltitude(alt) * 100;
    const W = 700;
    const H = 260;
    const maxAlt = 12000;
    const x = (a: number) => 90 + (a / maxAlt) * 580;
    return (
        <div className="flex flex-col gap-3">
            <svg viewBox={`0 0 ${W} ${H}`} className={SCENE} role="img" aria-label={`At ${alt} km up, gravity is ${g.toFixed(0)} percent of the ground value`}>
                <StarField w={W} h={H} seed={17} />
                <circle cx={-300} cy={130} r={380} fill="#2563eb" />
                <circle cx={-300} cy={130} r={380} fill="none" stroke="#bfdbfe" strokeWidth={2} />
                <line x1={x(0)} x2={x(maxAlt)} y1={130} y2={130} stroke="#334155" strokeDasharray="4 6" />
                {[0, 3000, 6000, 9000, 12000].map((a) => (
                    <text key={a} x={x(a)} y={158} textAnchor="middle" fontSize="11" fill="#64748b">
                        {a.toLocaleString("en-US")} km
                    </text>
                ))}
                <g>
                    <line x1={x(ISS_ALT_KM)} x2={x(ISS_ALT_KM)} y1={100} y2={130} stroke="#94a3b8" />
                    <text x={x(ISS_ALT_KM)} y={94} textAnchor="middle" fontSize="11" fill="#cbd5e1">
                        Space station (400 km)
                    </text>
                </g>
                <text x={x(alt)} y={136} textAnchor="middle" fontSize="26">
                    🧑‍🚀
                </text>
                <rect x={90} y={190} width={580} height={22} rx={11} fill="#0f172a" stroke="#334155" />
                <rect x={90} y={190} width={Math.max(4, 5.8 * g)} height={22} rx={11} fill="#facc15" />
                <text x={380} y={234} textAnchor="middle" fontSize="14" fontWeight="bold" fill="#e2e8f0">
                    Gravity: {g.toFixed(0)}% of what you feel on the ground
                </text>
            </svg>
            <label className="block text-sm font-bold">
                <span className="flex justify-between">
                    <span>🧑‍🚀 Height above the ground</span>
                    <span className="font-mono">{alt.toLocaleString("en-US")} km</span>
                </span>
                <input type="range" min={0} max={maxAlt} step={50} value={alt} onChange={(e) => set({ alt: Number(e.target.value) })} className="mt-1 w-full accent-[#6366f1]" />
            </label>
        </div>
    );
}

// ---------- a day of sunrises ----------
export function ClockScene({ s }: { s: State }) {
    const minutes = s.minutes ?? 0;
    const W = 640;
    const H = 380;
    const cx = 250;
    const cy = 190;
    const R = 100;
    const th = rad(270 + (360 * minutes) / ISS_PERIOD_MIN);
    const sx = cx + (R + 38) * Math.cos(th);
    const sy = cy - (R + 38) * Math.sin(th);
    const lit = Math.cos(th) > 0;
    const rises = sunrisesAfter(minutes);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className={SCENE} role="img" aria-label={`After ${(minutes / 60).toFixed(1)} hours the station has seen ${rises} sunrises`}>
            <StarField w={W} h={H} seed={19} />
            {[-80, -40, 0, 40, 80].map((dy) => (
                <line key={dy} x1={600} x2={cx + R + 60} y1={cy + dy} y2={cy + dy} stroke="#fde047" strokeOpacity={0.5} strokeWidth={2} strokeDasharray="8 8" />
            ))}
            <text x={620} y={cy - 110} textAnchor="end" fontSize="13" fill="#fde047" fontWeight="bold">
                ☀ Sun
            </text>
            <circle cx={cx} cy={cy} r={R} fill="#2563eb" />
            <path d={`M0,${-R} A${R},${R} 0 0 0 0,${R} Z`} transform={`translate(${cx} ${cy})`} fill="#020617" opacity={0.6} />
            <circle cx={cx} cy={cy} r={R + 38} fill="none" stroke="#334155" strokeDasharray="4 6" />
            <circle cx={cx} cy={cy} r={R} fill="none" stroke="#bfdbfe" strokeWidth={1.5} />
            <g transform={`translate(${sx} ${sy})`}>
                <rect x={-26} y={-3} width={14} height={6} fill="#1d4ed8" stroke="#93c5fd" />
                <rect x={12} y={-3} width={14} height={6} fill="#1d4ed8" stroke="#93c5fd" />
                <rect x={-9} y={-7} width={18} height={14} rx={3} fill="#e2e8f0" stroke="#94a3b8" />
            </g>
            <text x={sx} y={sy + (sy > cy ? 30 : -18)} textAnchor="middle" fontSize="11" fill={lit ? "#fde047" : "#93c5fd"}>
                {lit ? "in sunlight" : "in Earth's shadow"}
            </text>
            <g transform="translate(470 250)">
                <rect x={-10} y={-30} width={160} height={110} rx={14} fill="#0f172a" stroke="#334155" />
                <text x={70} y={-6} textAnchor="middle" fontSize="12" fill="#94a3b8">
                    Time passed
                </text>
                <text x={70} y={22} textAnchor="middle" fontSize="22" fontWeight="bold" fill="#fff">
                    {Math.floor(minutes / 60)} h {String(minutes % 60).padStart(2, "0")} m
                </text>
                <text x={70} y={50} textAnchor="middle" fontSize="12" fill="#94a3b8">
                    Sunrises seen
                </text>
                <text x={70} y={74} textAnchor="middle" fontSize="24" fontWeight="bold" fill="#fde047">
                    {rises} {rises === 1 ? "sunrise" : "sunrises"}
                </text>
            </g>
        </svg>
    );
}

// ---------- solar panels ----------
export function PanelScene({ sun, panel }: { sun: number; panel: number }) {
    const W = 640;
    const H = 360;
    const cx = 270;
    const cy = 190;
    const power = panelPower(panel, sun);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className={SCENE} role="img" aria-label={`The solar panel makes ${Math.round(power)} percent power`}>
            <StarField w={W} h={H} seed={23} />
            {/* the sun arrow */}
            <g transform={`rotate(${-sun} ${cx} ${cy})`}>
                <line x1={cx + 70} y1={cy} x2={cx + 230} y2={cy} stroke="#fde047" strokeWidth={4} />
                <path d={`M${cx + 70},${cy} l16,-9 v18 z`} fill="#fde047" />
                <circle cx={cx + 262} cy={cy} r={26} fill="#facc15" />
            </g>
            <text x={cx} y={34} textAnchor="middle" fontSize="12" fill="#fde047">
                The yellow arrow points to the Sun
            </text>
            <rect x={cx - 34} y={cy - 22} width={68} height={44} rx={8} fill="#cbd5e1" stroke="#64748b" strokeWidth={2} />
            <text x={cx} y={cy + 5} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#0f172a">
                Station
            </text>
            <g transform={`rotate(${-panel} ${cx} ${cy})`}>
                <line x1={cx} y1={cy} x2={cx + 62} y2={cy} stroke="#94a3b8" strokeWidth={4} />
                <rect x={cx + 58} y={cy - 62} width={14} height={124} rx={3} fill="#1d4ed8" stroke="#93c5fd" strokeWidth={2} />
                {[-40, -14, 14, 40].map((dy) => (
                    <line key={dy} x1={cx + 58} x2={cx + 72} y1={cy + dy} y2={cy + dy} stroke="#93c5fd" />
                ))}
                <path d={`M${cx + 86},${cy} l12,-8 v16 z`} fill="#4ade80" />
            </g>
            <rect x={470} y={60} width={34} height={240} rx={10} fill="#0f172a" stroke="#334155" />
            <rect x={474} y={296 - 2.36 * power} width={26} height={2.36 * power} rx={6} fill={power >= PANEL_GOAL ? "#4ade80" : "#facc15"} />
            <line x1={462} x2={512} y1={296 - 2.36 * PANEL_GOAL} y2={296 - 2.36 * PANEL_GOAL} stroke="#4ade80" strokeDasharray="4 3" />
            <text x={487} y={50} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#e2e8f0">
                Power
            </text>
            <text x={487} y={324} textAnchor="middle" fontSize="16" fontWeight="bold" fill="#fff">
                {Math.round(power)}%
            </text>
            <text x={540} y={86} fontSize="11" fill="#4ade80">
                goal: 97%
            </text>
        </svg>
    );
}

// ---------- docking ----------
const PX = 5; // pixels per metre
export function DockScene({ m, sfx, onStatus }: { m: Of<"dock">; sfx: boolean; onStatus: (s: DockState["status"]) => void }) {
    const [st, setSt] = useState<DockState>(() => dockStart(m.start));
    const cur = useRef<DockState>(st);
    const pending = useRef({ dx: 0, dy: 0 });
    const [running, setRunning] = useState(false);
    const [tries, setTries] = useState(0);
    const tap = (dx: number, dy: number) => {
        if (!running && cur.current.status === "flying") setRunning(true);
        pending.current = { dx: pending.current.dx + dx, dy: pending.current.dy + dy };
        if (sfx) tick(true);
    };
    useEffect(() => {
        if (!running) return;
        const id = window.setInterval(() => {
            const before = cur.current;
            const p = pending.current;
            pending.current = { dx: 0, dy: 0 };
            const next = dockStep(before, p.dx || p.dy ? p : undefined);
            cur.current = next;
            setSt(next);
            if (next.status !== before.status) {
                setRunning(false);
                if (next.status === "docked") thud(sfx);
                else bonk(sfx);
                onStatus(next.status);
            }
        }, 100);
        return () => window.clearInterval(id);
    }, [running, sfx, onStatus]);
    useEffect(() => {
        const key = (e: KeyboardEvent) => {
            const map: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
            const v = map[e.key];
            if (v) {
                e.preventDefault();
                tap(v[0], v[1]);
            }
        };
        window.addEventListener("keydown", key);
        return () => window.removeEventListener("keydown", key);
    });
    const restart = () => {
        cur.current = dockStart(m.start);
        pending.current = { dx: 0, dy: 0 };
        setSt(cur.current);
        setRunning(false);
        setTries((t) => t + 1);
        onStatus("flying");
    };
    const W = 640;
    const H = 440;
    const px = 320;
    const py = 70;
    const cx = px + st.x * PX;
    const cy = py + Math.max(-10, st.y) * PX;
    const okClose = -st.vy <= DOCK_MAX_CLOSING;
    const okSide = Math.abs(st.vx) <= DOCK_MAX_SIDE;
    const okOff = Math.abs(st.x) <= DOCK_MAX_OFFSET;
    const chip = (ok: boolean) => (ok ? "text-[#4ade80]" : "text-[#fbbf24]");
    const btn = "grid h-14 w-14 place-items-center rounded-2xl border-4 border-[#334155] bg-[#1e293b] text-2xl font-bold text-white active:bg-[#475569]";
    return (
        <div className="flex flex-col gap-3">
            <svg viewBox={`0 0 ${W} ${H}`} className={SCENE} role="img" aria-label={`The capsule is ${st.y.toFixed(0)} metres from the port`} key={tries}>
                <StarField w={W} h={H} seed={29} />
                <rect x={px - 150} y={py - 60} width={300} height={60} rx={10} fill="#64748b" stroke="#cbd5e1" strokeWidth={2} />
                <rect x={px - DOCK_MAX_OFFSET * PX - 6} y={py - 16} width={DOCK_MAX_OFFSET * 2 * PX + 12} height={16} rx={4} fill="#0f172a" stroke="#4ade80" strokeWidth={2} />
                <text x={px} y={py - 26} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#f8fafc">
                    Dock port
                </text>
                <line x1={px} x2={px} y1={py} y2={H - 10} stroke="#334155" strokeDasharray="3 6" />
                <g transform={`translate(${cx} ${cy})`}>
                    <path d="M0,-18 L14,10 H-14 Z" fill={st.status === "crashed" ? "#ef4444" : "#e2e8f0"} stroke="#94a3b8" strokeWidth={2} />
                    <rect x={-10} y={10} width={20} height={8} rx={2} fill="#38bdf8" />
                    <circle cy={-2} r={4} fill="#0f172a" />
                </g>
                {st.status !== "flying" && (
                    <text x={W / 2} y={H / 2 + 30} textAnchor="middle" fontSize="22" fontWeight="bold" fill={st.status === "docked" ? "#4ade80" : "#fbbf24"}>
                        {st.status === "docked" ? "🎉 " : ""}
                        {st.why}
                    </text>
                )}
                {!running && st.status === "flying" && st.steps === 0 && (
                    <text x={W / 2} y={H / 2 + 80} textAnchor="middle" fontSize="15" fill="#cbd5e1">
                        Tap a thruster (or use the arrow keys) to start.
                    </text>
                )}
                <g fontSize="13" fontWeight="bold" fill="#e2e8f0">
                    <text x={14} y={H - 56}>Distance: {Math.max(0, st.y).toFixed(1)} m</text>
                    <text x={14} y={H - 36} fill={okClose ? "#4ade80" : "#fbbf24"}>Closing speed: {Math.max(0, -st.vy).toFixed(2)} m/s (max {DOCK_MAX_CLOSING})</text>
                    <text x={14} y={H - 16} fill={okSide ? "#4ade80" : "#fbbf24"}>Sideways speed: {Math.abs(st.vx).toFixed(2)} m/s (max {DOCK_MAX_SIDE})</text>
                </g>
            </svg>
            <div className="flex flex-wrap items-center justify-center gap-4">
                <div className="grid grid-cols-3 gap-2" role="group" aria-label="Thrusters">
                    <span />
                    <button type="button" className={btn} onClick={() => tap(0, -1)} aria-label="Push towards the port">
                        ▲
                    </button>
                    <span />
                    <button type="button" className={btn} onClick={() => tap(-1, 0)} aria-label="Push left">
                        ◀
                    </button>
                    <button type="button" className={btn} onClick={() => tap(0, 1)} aria-label="Push away from the port">
                        ▼
                    </button>
                    <button type="button" className={btn} onClick={() => tap(1, 0)} aria-label="Push right">
                        ▶
                    </button>
                </div>
                <div className="flex flex-col gap-2 text-sm">
                    <p className={`font-bold ${chip(okOff)}`}>{okOff ? "✔ In line with the port" : `↔ ${st.x > 0 ? "Port is to the left" : "Port is to the right"}`}</p>
                    <p className="text-muted-foreground">Each tap changes speed by only 0.05 m/s. Nothing slows you down by itself.</p>
                    <button type="button" onClick={restart} className="rounded-full border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent">
                        ↺ Try again
                    </button>
                </div>
            </div>
        </div>
    );
}

// ---------- constellations ----------
export function ConnectScene({ m, s, set }: { m: Of<"connect">; s: State; set: (p: State) => void }) {
    const c = CONSTELLATIONS.find((x) => x.id === m.constellation)!;
    const [from, setFrom] = useState<number | null>(null);
    const edges = s.edges ?? [];
    const W = 640;
    const H = 360;
    const P = (i: number) => ({ x: 40 + (c.stars[i].x / 100) * (W - 80), y: 40 + (c.stars[i].y / 100) * (H - 100) });
    const click = (i: number) => {
        if (from === null) return setFrom(i);
        if (from === i) return setFrom(null);
        const k = edgeId(from, i);
        set({ edges: edges.includes(k) ? edges.filter((e) => e !== k) : [...edges, k] });
        setFrom(null);
    };
    return (
        <div className="flex flex-col gap-3">
            <svg viewBox={`0 0 ${W} ${H}`} className={SCENE} role="group" aria-label={`Join the stars of ${c.name}`}>
                <StarField w={W} h={H} n={90} seed={31} />
                {edges.map((k) => {
                    const [a, b] = k.split("-").map(Number);
                    const pa = P(a);
                    const pb = P(b);
                    return <line key={k} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="#93c5fd" strokeWidth={3} strokeLinecap="round" />;
                })}
                {c.stars.map((st, i) => {
                    const p = P(i);
                    return (
                        <g key={st.name} className="cursor-pointer" onClick={() => click(i)} role="button" aria-label={`Star ${st.name}`}>
                            <circle cx={p.x} cy={p.y} r={26} fill="transparent" />
                            {from === i && <circle cx={p.x} cy={p.y} r={16} fill="none" stroke="#facc15" strokeWidth={2} />}
                            <circle cx={p.x} cy={p.y} r={7} fill="#fef9c3" style={{ filter: "drop-shadow(0 0 6px #fde047)" }} />
                            <text x={p.x} y={p.y + 26} textAnchor="middle" fontSize="11" fill="#94a3b8">
                                {st.name}
                            </text>
                        </g>
                    );
                })}
                <text x={W / 2} y={H - 10} textAnchor="middle" fontSize="12" fill="#64748b">
                    Tap one star, then another, to draw a line. Tap the same two again to erase it.
                </text>
            </svg>
            <button type="button" onClick={() => { set({ edges: [] }); setFrom(null); }} className="self-start rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                🧹 Clear lines
            </button>
        </div>
    );
}

// ---------- the Milky Way ----------
const GAL_STARS = (() => {
    let seed = 42;
    const rnd = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
    };
    const out: { x: number; y: number; r: number; o: number }[] = [];
    for (let i = 0; i < 900; i++) {
        const t = Math.pow(rnd(), 0.8);
        const arm = i % 2 ? 0 : Math.PI;
        const a = arm + t * 5.5 + (rnd() - 0.5) * (0.5 - t * 0.2);
        const r = 0.08 + t * 0.92;
        out.push({ x: r * Math.cos(a), y: r * Math.sin(a), r: 0.5 + rnd() * 1.1, o: 0.3 + rnd() * 0.6 });
    }
    for (let i = 0; i < 160; i++) {
        const a = rnd() * 6.28;
        const r = Math.pow(rnd(), 1.6) * 0.22;
        out.push({ x: r * Math.cos(a), y: r * Math.sin(a), r: 0.6 + rnd(), o: 0.6 + rnd() * 0.4 });
    }
    return out;
})();
export function GalaxyScene({ s, set, done }: { s: State; set: (p: State) => void; done: boolean }) {
    const svg = useRef<SVGSVGElement>(null);
    const W = 560;
    const H = 460;
    const cx = W / 2;
    const cy = H / 2;
    const R = 200;
    return (
        <svg
            ref={svg}
            viewBox={`0 0 ${W} ${H}`}
            className={SCENE}
            onPointerDown={(e) => {
                const p = svgPoint(svg.current!, e, W, H);
                set({ tap: { x: (p.x - cx) / R, y: (cy - p.y) / R } });
            }}
            role="img"
            aria-label="Top view of the Milky Way galaxy. Tap where our Solar System is."
        >
            <circle cx={cx} cy={cy} r={R} fill="#1e1b4b" opacity={0.35} />
            {GAL_STARS.map((st, i) => (
                <circle key={i} cx={cx + st.x * R} cy={cy - st.y * R} r={st.r} fill="#e0e7ff" opacity={st.o} />
            ))}
            <circle cx={cx} cy={cy} r={22} fill="#fde68a" opacity={0.45} />
            <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fill="#1e1b4b" fontWeight="bold">
                centre
            </text>
            <line x1={cx - R} x2={cx + R} y1={H - 18} y2={H - 18} stroke="#64748b" />
            <text x={cx} y={H - 4} textAnchor="middle" fontSize="11" fill="#94a3b8">
                about 100,000 light-years across
            </text>
            {s.tap && (
                <g transform={`translate(${cx + s.tap.x * R} ${cy - s.tap.y * R})`}>
                    <circle r={9} fill="#facc15" stroke="#fff" strokeWidth={2} />
                    <text y={-14} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#fde047">
                        {done ? "☀ You are here!" : `${Math.round(galaxyFraction(s.tap.x, s.tap.y) * 50000).toLocaleString("en-US")} ly from the centre`}
                    </text>
                </g>
            )}
        </svg>
    );
}

export { PHASES };
