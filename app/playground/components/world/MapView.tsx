"use client";

import { memo, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { CONTINENTS, prettyName } from "../../world-explorer/facts";
import { MAP_H, MAP_W, MAX_ZOOM, SCALE, WORLD_VIEW, greatCircle, landAt, polylinePath, project, shapePath, unproject, worldShapes, type View } from "../../world-explorer/geo";
import type { Pt, Shape } from "../../world-explorer/topo";

/** The country at a point. A tap just off the coast (the 1:110m outline is rough) counts for the nearest side. */
function nearLand(at: Pt, slack: number): Shape | null {
    const direct = landAt(at[0], at[1]);
    if (direct) return direct;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const s = landAt(at[0] + dx * slack, at[1] + dy * slack);
        if (s) return s;
    }
    return null;
}

export type Marker = { id: string; at: Pt; text?: string; emoji?: string; color?: string; round?: boolean };
export type Route = { from: Pt; to: Pt; color: string; dashed?: boolean };
export type TapInfo = { at: Pt; shape: Shape | null; markerId: string | null };
export type MapHandle = { clientToLonLat: (x: number, y: number) => Pt | null; contains: (x: number, y: number) => boolean; zoomBy: (f: number) => void; reset: () => void };

type Cam = { cx: number; cy: number; k: number };
const clampCam = (c: Cam): Cam => {
    const k = Math.max(1, Math.min(MAX_ZOOM, c.k));
    const w = MAP_W / k;
    const h = MAP_H / k;
    return { k, cx: Math.max(w / 2, Math.min(MAP_W - w / 2, c.cx)), cy: Math.max(h / 2, Math.min(MAP_H - h / 2, c.cy)) };
};
const camOf = (v: View): Cam => {
    const [x, y] = project(v.lon, v.lat);
    return clampCam({ cx: x, cy: y, k: v.k });
};

const LAND_STROKE = "#64748b";
const continentColor = (code: string) => CONTINENTS.find((c) => c.code === code)?.color ?? "#e5e7eb";

const Land = memo(function Land({ fills, outline }: { fills: Record<string, string>; outline: boolean }) {
    return (
        <g stroke={LAND_STROKE} strokeWidth={0.7} strokeLinejoin="round" fill="none">
            {worldShapes().map((s) => (
                <path key={s.id + s.name} d={shapePath(s)} vectorEffect="non-scaling-stroke" fill={fills[s.iso2] ?? (outline ? "#f8fafc" : continentColor(s.continent))} />
            ))}
        </g>
    );
});

const Grid = memo(function Grid() {
    const lines: React.ReactNode[] = [];
    for (let lon = -180; lon <= 180; lon += 30) {
        const [x] = project(lon, 0);
        lines.push(<line key={`x${lon}`} x1={x} y1={0} x2={x} y2={MAP_H} stroke={lon === 0 ? "#dc2626" : "#475569"} strokeWidth={lon === 0 ? 1.6 : 0.6} strokeDasharray={lon === 0 ? undefined : "4 4"} vectorEffect="non-scaling-stroke" opacity={0.7} />);
    }
    for (let lat = -90; lat <= 80; lat += 30) {
        const [, y] = project(0, lat);
        lines.push(<line key={`y${lat}`} x1={0} y1={y} x2={MAP_W} y2={y} stroke={lat === 0 ? "#dc2626" : "#475569"} strokeWidth={lat === 0 ? 1.6 : 0.6} strokeDasharray={lat === 0 ? undefined : "4 4"} vectorEffect="non-scaling-stroke" opacity={0.7} />);
    }
    return <g pointerEvents="none">{lines}</g>;
});

type Props = {
    ref?: Ref<MapHandle>;
    initial?: View;
    fills?: Record<string, string>;
    outline?: boolean;
    names?: boolean;
    grid?: boolean;
    dots?: boolean;
    markers?: Marker[];
    routes?: Route[];
    plane?: { at: Pt; to: Pt } | null;
    onTap?: (t: TapInfo) => void;
    label: string;
};

export default function MapView({ ref, initial = WORLD_VIEW, fills = {}, outline = false, names = false, grid = false, dots = false, markers = [], routes = [], plane = null, onTap, label }: Props) {
    const [cam, setCam] = useState<Cam>(() => camOf(initial));
    const box = useRef<HTMLDivElement>(null);
    const svg = useRef<SVGSVGElement>(null);
    const pointers = useRef(new Map<number, { x: number; y: number }>());
    const gesture = useRef({ moved: 0, pinched: false, dot: null as string | null, startX: 0, startY: 0, last: 0 });

    const w = MAP_W / cam.k;
    const h = MAP_H / cam.k;
    const x0 = cam.cx - w / 2;
    const y0 = cam.cy - h / 2;
    const u = w / 100; // about 1% of what you can see: a good size for markers

    const toMap = (clientX: number, clientY: number): Pt | null => {
        const r = svg.current?.getBoundingClientRect();
        if (!r || !r.width) return null;
        return [x0 + ((clientX - r.left) / r.width) * w, y0 + ((clientY - r.top) / r.height) * h];
    };
    const zoomAt = (factor: number, clientX: number, clientY: number) => {
        const r = svg.current?.getBoundingClientRect();
        if (!r || !r.width) return;
        setCam((c) => {
            const k = Math.max(1, Math.min(MAX_ZOOM, c.k * factor));
            const rx = (clientX - r.left) / r.width;
            const ry = (clientY - r.top) / r.height;
            const px = c.cx - MAP_W / c.k / 2 + rx * (MAP_W / c.k);
            const py = c.cy - MAP_H / c.k / 2 + ry * (MAP_H / c.k);
            return clampCam({ k, cx: px - rx * (MAP_W / k) + MAP_W / k / 2, cy: py - ry * (MAP_H / k) + MAP_H / k / 2 });
        });
    };
    const zoomCentre = (factor: number) => setCam((c) => clampCam({ ...c, k: c.k * factor }));

    useImperativeHandle(ref, () => ({
        clientToLonLat: (x, y) => {
            const p = toMap(x, y);
            return p ? unproject(p[0], p[1]) : null;
        },
        contains: (x, y) => {
            const r = svg.current?.getBoundingClientRect();
            return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
        },
        zoomBy: zoomCentre,
        reset: () => setCam(camOf(initial)),
    }));

    // the mouse wheel needs a listener that is allowed to stop the page from scrolling
    useEffect(() => {
        const el = svg.current;
        if (!el) return;
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            zoomAt(Math.exp(-e.deltaY * 0.0018), e.clientX, e.clientY);
        };
        el.addEventListener("wheel", onWheel, { passive: false });
        return () => el.removeEventListener("wheel", onWheel);
    });

    const down = (e: React.PointerEvent<SVGSVGElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const g = gesture.current;
        if (pointers.current.size === 1) {
            g.moved = 0;
            g.pinched = false;
            g.startX = e.clientX;
            g.startY = e.clientY;
            g.dot = (e.target as Element).closest("[data-dot]")?.getAttribute("data-dot") ?? null;
        } else g.pinched = true;
    };
    const move = (e: React.PointerEvent<SVGSVGElement>) => {
        const prev = pointers.current.get(e.pointerId);
        if (!prev) return;
        const r = svg.current!.getBoundingClientRect();
        const g = gesture.current;
        if (pointers.current.size === 1) {
            const dx = e.clientX - prev.x;
            const dy = e.clientY - prev.y;
            g.moved += Math.abs(dx) + Math.abs(dy);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (g.moved > 8) setCam((c) => clampCam({ ...c, cx: c.cx - (dx / r.width) * (MAP_W / c.k), cy: c.cy - (dy / r.height) * (MAP_H / c.k) }));
        } else if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            const before = Math.hypot(a.x - b.x, a.y - b.y);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            const [c, d] = [...pointers.current.values()];
            const after = Math.hypot(c.x - d.x, c.y - d.y);
            if (before > 10 && after > 10) zoomAt(after / before, (c.x + d.x) / 2, (c.y + d.y) / 2);
        }
    };
    const up = (e: React.PointerEvent<SVGSVGElement>) => {
        const had = pointers.current.delete(e.pointerId);
        const g = gesture.current;
        if (!had || g.pinched || g.moved > 8 || pointers.current.size > 0) {
            if (pointers.current.size === 0) g.pinched = false;
            return;
        }
        const p = toMap(e.clientX, e.clientY);
        if (!p || !onTap) return;
        const at = unproject(p[0], p[1]);
        // a tap near a marker counts as a tap on the marker
        const r = svg.current!.getBoundingClientRect();
        const tol = (w / r.width) * 18;
        let markerId: string | null = g.dot;
        if (!markerId) {
            let best = tol;
            for (const m of markers) {
                const [mx, my] = project(m.at[0], m.at[1]);
                const d = Math.hypot(mx - p[0], my - p[1]);
                if (d < best) {
                    best = d;
                    markerId = m.id;
                }
            }
        }
        const shape = markerId && g.dot === markerId ? (worldShapes().find((s) => s.iso2 === markerId) ?? null)
            : nearLand(at, tol / SCALE / 2);
        onTap({ at, shape, markerId: g.dot ? null : markerId });
    };
    const key = (e: React.KeyboardEvent) => {
        const step = 0.12;
        const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
        const dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        if (dx || dy) {
            e.preventDefault();
            setCam((c) => clampCam({ ...c, cx: c.cx + dx * step * (MAP_W / c.k), cy: c.cy + dy * step * (MAP_H / c.k) }));
        } else if (e.key === "+" || e.key === "=") zoomCentre(1.4);
        else if (e.key === "-" || e.key === "_") zoomCentre(1 / 1.4);
    };

    const shapes = worldShapes();
    const fs = u * 1.7;
    const showNames = names && cam.k >= 2.2;
    const visible = (lon: number, lat: number) => {
        const [x, y] = project(lon, lat);
        return x > x0 - 20 && x < x0 + w + 20 && y > y0 - 20 && y < y0 + h + 20;
    };

    return (
        <div ref={box} className="relative select-none">
            <svg
                ref={svg}
                viewBox={`${x0} ${y0} ${w} ${h}`}
                className="block w-full touch-none rounded-3xl border-4 border-[#1e293b] bg-[#bae6fd] outline-none focus-visible:ring-4 focus-visible:ring-[#f97316]"
                tabIndex={0}
                role="application"
                aria-label={`${label}. Drag to move. Pinch or use the buttons to zoom. Arrow keys move the map, plus and minus zoom.`}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
                onKeyDown={key}
            >
                <Land fills={fills} outline={outline} />
                {grid && <Grid />}
                {showNames &&
                    shapes
                        .filter((s) => !s.tiny && (s.bbox[2] - s.bbox[0]) * cam.k > 11 && visible(s.center[0], s.center[1]))
                        .map((s) => {
                            const [x, y] = project(s.center[0], s.center[1]);
                            return (
                                <text key={s.id + s.name} x={x} y={y} fontSize={fs} textAnchor="middle" fill="#0f172a" stroke="#ffffffcc" strokeWidth={fs * 0.22} paintOrder="stroke" fontWeight={700} pointerEvents="none">
                                    {prettyName(s.name)}
                                </text>
                            );
                        })}
                {routes.map((r, i) => (
                    <path key={i} d={polylinePath(greatCircle(r.from, r.to, 40))} fill="none" stroke={r.color} strokeWidth={2.6} strokeDasharray={r.dashed ? "6 5" : undefined} strokeLinecap="round" vectorEffect="non-scaling-stroke" pointerEvents="none" />
                ))}
                {dots &&
                    shapes
                        .filter((s) => s.tiny && s.iso2 && cam.k < 9 && visible(s.center[0], s.center[1]))
                        .map((s) => {
                            const [x, y] = project(s.center[0], s.center[1]);
                            return <circle key={s.iso2} data-dot={s.iso2} cx={x} cy={y} r={u * 0.9} fill="#f97316" fillOpacity={0.45} stroke="#c2410c" strokeWidth={1.4} vectorEffect="non-scaling-stroke" className="cursor-pointer" />;
                        })}
                {markers.map((m) => {
                    const [x, y] = project(m.at[0], m.at[1]);
                    const text = m.text ?? "";
                    const tw = text.length * fs * 0.58 + fs * 0.9;
                    return (
                        <g key={m.id} pointerEvents="none">
                            {m.round ? (
                                <>
                                    <circle cx={x} cy={y} r={u * 1.7} fill={m.color ?? "#ef4444"} stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                                    {text && (
                                        <text x={x} y={y + fs * 0.36} fontSize={fs} textAnchor="middle" fill="#fff" fontWeight={800}>
                                            {text}
                                        </text>
                                    )}
                                </>
                            ) : (
                                <>
                                    <circle cx={x} cy={y} r={u * 0.7} fill={m.color ?? "#ef4444"} stroke="#fff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                                    {text && (
                                        <>
                                            <rect x={x - tw / 2} y={y - fs * 2.5} width={tw} height={fs * 1.6} rx={fs * 0.5} fill={m.color ?? "#0f172a"} stroke="#fff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                                            <text x={x} y={y - fs * 1.32} fontSize={fs} textAnchor="middle" fill="#fff" fontWeight={800}>
                                                {m.emoji ? `${m.emoji} ` : ""}
                                                {text}
                                            </text>
                                        </>
                                    )}
                                </>
                            )}
                        </g>
                    );
                })}
                {plane && <PlaneIcon at={plane.at} to={plane.to} size={fs * 2.4} />}
            </svg>
            <div className="absolute right-2 top-2 flex flex-col gap-1">
                <button type="button" aria-label="Zoom in" onClick={() => zoomCentre(1.6)} className="h-9 w-9 rounded-full border-2 border-[#1e293b] bg-white text-xl font-bold shadow">
                    +
                </button>
                <button type="button" aria-label="Zoom out" onClick={() => zoomCentre(1 / 1.6)} className="h-9 w-9 rounded-full border-2 border-[#1e293b] bg-white text-xl font-bold shadow">
                    −
                </button>
                <button type="button" aria-label="Show the whole world" onClick={() => setCam(camOf(WORLD_VIEW))} className="h-9 w-9 rounded-full border-2 border-[#1e293b] bg-white text-base shadow">
                    🌍
                </button>
            </div>
            {grid && <p className="pointer-events-none absolute bottom-2 left-3 rounded bg-white/80 px-2 text-xs font-bold">Red lines: equator and prime meridian</p>}
        </div>
    );
}

export function PlaneIcon({ at, to, size }: { at: Pt; to: Pt; size: number }) {
    const [x, y] = project(at[0], at[1]);
    const [x2, y2] = project(to[0], to[1]);
    const angle = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI + 45;
    return (
        <g transform={`translate(${x} ${y}) rotate(${Number.isFinite(angle) ? angle : 0})`} pointerEvents="none">
            <text fontSize={size} textAnchor="middle" dominantBaseline="central">
                ✈️
            </text>
        </g>
    );
}
