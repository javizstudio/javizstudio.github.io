"use client";

import { useMemo, useRef } from "react";
import { PLANET_COLOR, starColor, type PlanetName } from "../../night-sky/astro";
import { groundColor, milkyWayPoints, skyColor, starAlpha, trail, type Sky } from "../../night-sky/scene";
import { CONSTELLATIONS, STARS } from "../../night-sky/stars";
import { MAX_FOV, MIN_FOV, clampView, groundPath, project, scaleOf, type View } from "../../night-sky/view";
import { RAD } from "../../night-sky/astro";
import { MoonDisc } from "./MoonDiagram";

export const DOME_W = 800;
export const DOME_H = 520;

export interface DomeOptions {
    lines: boolean;
    names: boolean;
    trails: boolean;
    milky: boolean;
    grid: boolean;
}
export interface DomeProps {
    sky: Sky;
    lat: number;
    date: string;
    hour: number;
    camera: { az: number; alt: number; fov: number };
    options: DomeOptions;
    selected: string | null;
    onCamera: (c: { az: number; alt: number; fov: number }) => void;
    onSelect: (id: string | null) => void;
    ariaLabel: string;
}

interface Hit {
    id: string;
    x: number;
    y: number;
    r: number;
}

const STAR_INDEX = new Map(STARS.map((s, i) => [s.name, i]));
const starRadius = (mag: number, fov: number) => Math.max(0.9, (0.9 + (4.4 - mag) * 0.7) * Math.pow(100 / fov, 0.25));

export function Dome({ sky, lat, date, hour, camera, options, selected, onCamera, onSelect, ariaLabel }: DomeProps) {
    const milky = useMemo(() => (options.milky ? milkyWayPoints(lat, date, hour) : []), [options.milky, lat, date, hour]);
    const trails = useMemo(() => (options.trails ? sky.stars.filter((s) => s.mag < 2.3 || s.star.name === "Polaris").map((s) => ({ id: s.id, pts: trail(s.star, lat, date, hour) })) : []), [options.trails, sky, lat, date, hour]);
    const drag = useRef<{ x: number; y: number; az: number; alt: number; moved: number } | null>(null);
    const svg = useRef<SVGSVGElement>(null);

    const view: View = { ...camera, width: DOME_W, height: DOME_H };
    const sc = scaleOf(view);
    const alpha = starAlpha(sky.sunAlt);
    const hits: Hit[] = [];
    const at = (az: number, alt: number) => project(az, alt, view);
    const on = (p: { x: number; y: number; front: boolean }, pad = 40) => p.front && p.x > -pad && p.x < DOME_W + pad && p.y > -pad && p.y < DOME_H + pad;

    // constellation figures
    const figures = options.lines
        ? CONSTELLATIONS.map((c) => {
              const segs: { x1: number; y1: number; x2: number; y2: number }[] = [];
              const pts: { x: number; y: number }[] = [];
              for (const [a, b] of c.lines) {
                  const sa = sky.stars[STAR_INDEX.get(a) ?? -1];
                  const sb = sky.stars[STAR_INDEX.get(b) ?? -1];
                  if (!sa || !sb || (sa.alt < -3 && sb.alt < -3)) continue;
                  const pa = at(sa.az, sa.alt);
                  const pb = at(sb.az, sb.alt);
                  if (!pa.front || !pb.front) continue;
                  segs.push({ x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y });
                  pts.push(pa, pb);
              }
              const cx = pts.reduce((t, p) => t + p.x, 0) / (pts.length || 1);
              const cy = pts.reduce((t, p) => t + p.y, 0) / (pts.length || 1);
              return { id: c.id, name: c.name, segs, cx, cy, show: pts.length > 0 && cx > 20 && cx < DOME_W - 20 && cy > 20 && cy < DOME_H - 20 };
          })
        : [];

    const sel = (id: string) => selected === id;
    const pointerPos = (e: React.PointerEvent) => {
        const r = svg.current!.getBoundingClientRect();
        return { x: ((e.clientX - r.left) * DOME_W) / r.width, y: ((e.clientY - r.top) * DOME_H) / r.height };
    };
    const nearest = (p: { x: number; y: number }): string | null => {
        let best: Hit | null = null;
        let bestD = 26;
        for (const h of hits) {
            const d = Math.hypot(h.x - p.x, h.y - p.y) - h.r;
            if (d < bestD) {
                bestD = d;
                best = h;
            }
        }
        return best ? best.id : null;
    };
    const step = (daz: number, dalt: number) => onCamera(clampView({ ...camera, az: camera.az + daz, alt: camera.alt + dalt }));

    const labelled = (id: string) => {
        const st = sky.stars.find((x) => x.id === id);
        if (st) return st.star.name;
        const s = sky.dsos.find((x) => x.id === id) ?? sky.planets.find((x) => x.id === id);
        if (s) return s.name;
        return id === "moon" ? "Moon" : id === "sun" ? "Sun" : id;
    };

    return (
        <svg
            ref={svg}
            viewBox={`0 0 ${DOME_W} ${DOME_H}`}
            className="w-full cursor-grab touch-none select-none rounded-3xl border-4 border-[#1e293b] outline-none focus-visible:ring-4 focus-visible:ring-[#38bdf8]"
            style={{ background: skyColor(sky.sunAlt) }}
            tabIndex={0}
            role="application"
            aria-label={ariaLabel}
            onPointerDown={(e) => {
                const p = pointerPos(e);
                e.currentTarget.setPointerCapture?.(e.pointerId);
                drag.current = { x: p.x, y: p.y, az: camera.az, alt: camera.alt, moved: 0 };
            }}
            onPointerMove={(e) => {
                const d = drag.current;
                if (!d) return;
                const p = pointerPos(e);
                const dx = p.x - d.x;
                const dy = p.y - d.y;
                d.moved = Math.max(d.moved, Math.hypot(dx, dy));
                if (d.moved < 4) return;
                const k = 1 / (sc * RAD);
                onCamera(clampView({ ...camera, az: d.az - dx * k, alt: d.alt + dy * k }));
            }}
            onPointerUp={(e) => {
                const d = drag.current;
                drag.current = null;
                if (d && d.moved < 6) onSelect(nearest(pointerPos(e)));
            }}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(e) => {
                const k = camera.fov / 12;
                if (e.key === "ArrowLeft") step(-k, 0);
                else if (e.key === "ArrowRight") step(k, 0);
                else if (e.key === "ArrowUp") step(0, k);
                else if (e.key === "ArrowDown") step(0, -k);
                else if (e.key === "+" || e.key === "=") onCamera(clampView({ ...camera, fov: Math.max(MIN_FOV, camera.fov * 0.8) }));
                else if (e.key === "-") onCamera(clampView({ ...camera, fov: Math.min(MAX_FOV, camera.fov * 1.25) }));
                else return;
                e.preventDefault();
            }}
        >
            <defs>
                <radialGradient id="ns-milky">
                    <stop offset="0%" stopColor="#dbeafe" stopOpacity="1" />
                    <stop offset="100%" stopColor="#dbeafe" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="ns-sun">
                    <stop offset="0%" stopColor="#fef08a" stopOpacity="1" />
                    <stop offset="35%" stopColor="#fde047" stopOpacity="0.8" />
                    <stop offset="100%" stopColor="#fde047" stopOpacity="0" />
                </radialGradient>
            </defs>

            <rect x={0} y={0} width={DOME_W} height={DOME_H} fill={skyColor(sky.sunAlt)} />

            {/* Milky Way */}
            <g opacity={Math.min(0.5, alpha) * 0.9}>
                {milky.map((m, i) => {
                    const p = at(m.az, m.alt);
                    if (!on(p, 30) || m.alt < -8) return null;
                    return <circle key={i} cx={p.x} cy={p.y} r={sc * RAD * 5.5} fill="url(#ns-milky)" opacity={0.04 + 0.12 * m.w} />;
                })}
            </g>

            {/* alt-az grid */}
            {options.grid && (
                <g fill="none" stroke="#94a3b8" strokeWidth={0.6} opacity={0.35}>
                    {[30, 60].map((a) => (
                        <polyline key={a} points={Array.from({ length: 73 }, (_, i) => at(i * 5, a)).filter((p) => p.front).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} />
                    ))}
                    {Array.from({ length: 12 }, (_, i) => i * 30).map((az) => (
                        <polyline key={az} points={[0, 15, 30, 45, 60, 75, 90].map((a) => at(az, a)).filter((p) => p.front).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} />
                    ))}
                </g>
            )}

            {/* constellation figures */}
            {options.lines && (
                <g stroke="#7dd3fc" strokeWidth={1} opacity={0.5 * Math.max(0.3, alpha)} strokeLinecap="round">
                    {figures.flatMap((f) => f.segs.map((s, i) => <line key={`${f.id}${i}`} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />))}
                </g>
            )}

            {/* star trails */}
            {options.trails && (
                <g fill="none" stroke="#fde68a" strokeWidth={1.2} opacity={0.7 * Math.max(0.3, alpha)} strokeDasharray="1 3" strokeLinecap="round">
                    {trails.map((t) => {
                        const pts = t.pts.map((q) => at(q.az, q.alt));
                        const segs: string[] = [];
                        let run: string[] = [];
                        for (const p of pts) {
                            if (p.front) run.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
                            else if (run.length) {
                                segs.push(run.join(" "));
                                run = [];
                            }
                        }
                        if (run.length) segs.push(run.join(" "));
                        return segs.map((s, i) => <polyline key={`${t.id}${i}`} points={s} />);
                    })}
                </g>
            )}

            {/* deep sky */}
            {sky.dsos.map((d) => {
                const p = at(d.az, d.alt);
                if (!on(p) || d.alt < -2) return null;
                hits.push({ id: d.id, x: p.x, y: p.y, r: 10 });
                return (
                    <g key={d.id} opacity={Math.max(0.35, alpha)}>
                        <ellipse cx={p.x} cy={p.y} rx={9} ry={4.5} transform={`rotate(-30 ${p.x} ${p.y})`} fill="none" stroke={sel(d.id) ? "#fde047" : "#c4b5fd"} strokeWidth={1.4} />
                        {(options.names || sel(d.id) || camera.fov < 70) && (
                            <text x={p.x + 12} y={p.y + 4} fontSize="11" fill="#c4b5fd">
                                {d.dso.id}
                            </text>
                        )}
                    </g>
                );
            })}

            {/* stars */}
            <g opacity={alpha}>
                {sky.stars.map((s) => {
                    const p = at(s.az, s.alt);
                    if (!on(p) || s.alt < -2) return null;
                    const r = starRadius(s.mag, camera.fov);
                    hits.push({ id: s.id, x: p.x, y: p.y, r });
                    return <circle key={s.id} cx={p.x} cy={p.y} r={r} fill={starColor(s.star.bv)} />;
                })}
            </g>
            <g opacity={Math.max(alpha, 0.5)} fontSize="12" fill="#e2e8f0">
                {sky.stars.map((s) => {
                    const p = at(s.az, s.alt);
                    if (!on(p, 0) || s.alt < -2) return null;
                    const r = starRadius(s.mag, camera.fov);
                    const isSel = sel(s.id);
                    const show = isSel || (options.names && (s.mag < 2.0 || camera.fov < 70 || s.star.name === "Polaris"));
                    return (
                        <g key={s.id}>
                            {isSel && <circle cx={p.x} cy={p.y} r={r + 7} fill="none" stroke="#fde047" strokeWidth={2} />}
                            {show && (
                                <text x={p.x + r + 4} y={p.y + 4} style={{ paintOrder: "stroke" }} stroke="#020617" strokeWidth={3}>
                                    {s.star.name}
                                </text>
                            )}
                        </g>
                    );
                })}
            </g>
            {options.lines && (
                <g fontSize="12" fill="#7dd3fc" textAnchor="middle" opacity={0.85} style={{ paintOrder: "stroke" }} stroke="#020617" strokeWidth={3}>
                    {figures
                        .filter((f) => f.show)
                        .map((f) => (
                            <text key={f.id} x={f.cx} y={f.cy - 14}>
                                {f.name}
                            </text>
                        ))}
                </g>
            )}

            {/* planets */}
            {sky.planets.map((pl) => {
                const p = at(pl.az, pl.alt);
                if (!on(p) || pl.alt < -2) return null;
                hits.push({ id: pl.id, x: p.x, y: p.y, r: 8 });
                const color = PLANET_COLOR[pl.name as PlanetName];
                return (
                    <g key={pl.id}>
                        {sel(pl.id) && <circle cx={p.x} cy={p.y} r={14} fill="none" stroke="#fde047" strokeWidth={2} />}
                        <circle cx={p.x} cy={p.y} r={4.5} fill={color} stroke="#0f172a" strokeWidth={0.8} />
                        <text x={p.x + 9} y={p.y + 4} fontSize="12" fill={color} style={{ paintOrder: "stroke" }} stroke="#020617" strokeWidth={3}>
                            {pl.name}
                        </text>
                    </g>
                );
            })}

            {/* the Moon (drawn bigger than it is, so the phase can be seen) */}
            {(() => {
                const m = sky.moon;
                const p = at(m.az, m.alt);
                if (!on(p) || m.alt < -3) return null;
                hits.push({ id: "moon", x: p.x, y: p.y, r: 14 });
                return (
                    <g transform={`translate(${p.x} ${p.y})`}>
                        {sel("moon") && <circle r={21} fill="none" stroke="#fde047" strokeWidth={2} />}
                        <MoonDisc lit={m.lit} waxing={m.waxing} r={13} />
                        <text x={18} y={4} fontSize="12" fill="#f1f5f9" style={{ paintOrder: "stroke" }} stroke="#020617" strokeWidth={3}>
                            Moon
                        </text>
                    </g>
                );
            })()}

            {/* the Sun */}
            {(() => {
                const p = at(sky.sun.az, sky.sun.alt);
                if (!on(p, 60) || sky.sun.alt < -4) return null;
                hits.push({ id: "sun", x: p.x, y: p.y, r: 16 });
                return (
                    <g transform={`translate(${p.x} ${p.y})`}>
                        <circle r={46} fill="url(#ns-sun)" />
                        <circle r={13} fill="#fde047" stroke="#f59e0b" strokeWidth={2} />
                        {sel("sun") && <circle r={22} fill="none" stroke="#fff" strokeWidth={2} />}
                        <text x={20} y={5} fontSize="13" fontWeight="bold" fill="#fff7ed" style={{ paintOrder: "stroke" }} stroke="#78350f" strokeWidth={3}>
                            Sun
                        </text>
                    </g>
                );
            })()}

            {/* the ground and the compass */}
            <path d={groundPath(view)} fill={groundColor(sky.sunAlt)} fillRule="evenodd" stroke="#e2e8f0" strokeOpacity={0.5} strokeWidth={1.5} />
            {[
                    ["N", 0],
                    ["E", 90],
                    ["S", 180],
                    ["W", 270],
            ].map(([label, az]) => {
                const p = at(az as number, 0);
                if (!on(p, 0)) return null;
                return (
                    <g key={label}>
                        <circle cx={p.x} cy={p.y} r={13} fill="#0f172a" stroke="#e2e8f0" strokeWidth={2} />
                        <text x={p.x} y={p.y + 5} textAnchor="middle" fontSize="15" fontWeight="bold" fill={label === "N" ? "#f87171" : "#f1f5f9"}>
                            {label}
                        </text>
                    </g>
                );
            })}

            {/* the circle you aim with */}
            <g fill="none" stroke="#f8fafc" strokeOpacity={0.8} strokeWidth={1.5}>
                <circle cx={DOME_W / 2} cy={DOME_H / 2} r={16} />
                <line x1={DOME_W / 2 - 26} y1={DOME_H / 2} x2={DOME_W / 2 - 10} y2={DOME_H / 2} />
                <line x1={DOME_W / 2 + 10} y1={DOME_H / 2} x2={DOME_W / 2 + 26} y2={DOME_H / 2} />
                <line x1={DOME_W / 2} y1={DOME_H / 2 - 26} x2={DOME_W / 2} y2={DOME_H / 2 - 10} />
                <line x1={DOME_W / 2} y1={DOME_H / 2 + 10} x2={DOME_W / 2} y2={DOME_H / 2 + 26} />
            </g>
            <text x={12} y={DOME_H - 12} fontSize="12" fill="#e2e8f0" opacity={0.9} aria-hidden="true">
                {selected ? `Selected: ${labelled(selected)}` : "Drag to look around. Tap a star to learn about it."}
            </text>
        </svg>
    );
}
