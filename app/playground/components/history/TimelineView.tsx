"use client";

import { useEffect, useRef, useState } from "react";
import { ERAS, type HEvent } from "../../history-time-machine/data";
import { ANCHORS, MAX_ZOOM, SEGMENT_NOTES, TOTAL, segmentName, camFor, clampCam, layoutMarkers, ticksFor, toPos, zoomCam, type Cam } from "../../history-time-machine/timeline";

const H = 250;
const AXIS = 176;
const LANES = [138, 98, 58];
const eraColor = (id: string) => ERAS.find((e) => e.id === id)?.color ?? "#64748b";
const eraEmoji = (id: string) => ERAS.find((e) => e.id === id)?.emoji ?? "•";
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

type Props = {
    events: HEvent[];
    selectedId: string | null;
    onSelect: (id: string) => void;
    focus: [number, number] | null; // years to bring into view when it changes
    label: string;
    initialCam?: Cam; // for pictures and tests: start at this zoom
    width?: number; // first width in pixels, until the page measures the real one
};

/** A timeline you can drag, pinch and wheel-zoom. The ruler is piecewise, see timeline.ts. */
export default function TimelineView({ events, selectedId, onSelect, focus, label, initialCam, width = 800 }: Props) {
    const [cam, setCam] = useState<Cam>(initialCam ?? { k: 1, c: TOTAL / 2 });
    const [W, setW] = useState(width);
    const box = useRef<HTMLDivElement>(null);
    const svg = useRef<SVGSVGElement>(null);
    const pointers = useRef(new Map<number, { x: number; y: number }>());
    const gesture = useRef({ moved: 0, pinched: false, target: null as string | null });

    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const fa = focus?.[0];
    const fb = focus?.[1];
    useEffect(() => {
        if (fa === undefined || fb === undefined) return;
        const t = setTimeout(() => setCam(camFor(fa, fb)), 0);
        return () => clearTimeout(t);
    }, [fa, fb]);

    const viewW = TOTAL / cam.k;
    const p0 = cam.c - viewW / 2;
    const px = W / viewW;
    const X = (pos: number) => (pos - p0) * px;

    const zoomAt = (factor: number, clientX: number) => {
        const r = svg.current?.getBoundingClientRect();
        const frac = r && r.width ? (clientX - r.left) / r.width : 0.5;
        setCam((c) => zoomCam(c, factor, frac));
    };
    const zoomMid = (factor: number) => setCam((c) => zoomCam(c, factor, 0.5));

    useEffect(() => {
        const el = svg.current;
        if (!el) return;
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const r = el.getBoundingClientRect();
            const frac = r.width ? (e.clientX - r.left) / r.width : 0.5;
            setCam((c) => zoomCam(c, Math.exp(-e.deltaY * 0.0018), frac));
        };
        el.addEventListener("wheel", onWheel, { passive: false });
        return () => el.removeEventListener("wheel", onWheel);
    }, []);

    const down = (e: React.PointerEvent<SVGSVGElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const g = gesture.current;
        if (pointers.current.size === 1) {
            g.moved = 0;
            g.pinched = false;
            g.target = (e.target as Element).closest("[data-event]")?.getAttribute("data-event") ?? null;
        } else g.pinched = true;
    };
    const move = (e: React.PointerEvent<SVGSVGElement>) => {
        const prev = pointers.current.get(e.pointerId);
        if (!prev) return;
        const g = gesture.current;
        if (pointers.current.size === 1) {
            const dx = e.clientX - prev.x;
            g.moved += Math.abs(dx) + Math.abs(e.clientY - prev.y);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (g.moved > 8) setCam((c) => clampCam({ ...c, c: c.c - dx / (W / (TOTAL / c.k)) }));
        } else if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            const before = Math.abs(a.x - b.x);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            const [c, d] = [...pointers.current.values()];
            const after = Math.abs(c.x - d.x);
            if (before > 10 && after > 10) zoomAt(after / before, (c.x + d.x) / 2);
        }
    };
    const up = (e: React.PointerEvent<SVGSVGElement>) => {
        const had = pointers.current.delete(e.pointerId);
        const g = gesture.current;
        if (!had || g.pinched || g.moved > 8 || pointers.current.size > 0) {
            if (pointers.current.size === 0) g.pinched = false;
            return;
        }
        if (g.target) onSelect(g.target);
    };
    const key = (e: React.KeyboardEvent) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            setCam((c) => clampCam({ ...c, c: c.c + (e.key === "ArrowLeft" ? -1 : 1) * 0.15 * (TOTAL / c.k) }));
        } else if (e.key === "+" || e.key === "=") zoomMid(1.5);
        else if (e.key === "-" || e.key === "_") zoomMid(1 / 1.5);
    };

    const ticks = ticksFor(p0, p0 + viewW, px, W < 500 ? 70 : 90);
    const gap = W < 500 ? 66 : 94;
    const markers = layoutMarkers(
        events.map((e) => ({ id: e.id, pos: toPos(e.year), prio: e.prio + (e.id === selectedId ? 10 : 0) })),
        px,
        gap,
        LANES.length,
    ).filter((m) => X(m.pos) > -20 && X(m.pos) < W + 20);
    const byId = new Map(events.map((e) => [e.id, e]));

    return (
        <div className="select-none">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-bold">
                <button type="button" onClick={() => zoomMid(1.6)} className="h-10 w-10 rounded-full border-2 border-border bg-card text-xl hover:bg-accent" aria-label="Zoom in">
                    +
                </button>
                <button type="button" onClick={() => zoomMid(1 / 1.6)} className="h-10 w-10 rounded-full border-2 border-border bg-card text-xl hover:bg-accent" aria-label="Zoom out">
                    −
                </button>
                <button type="button" onClick={() => setCam({ k: 1, c: TOTAL / 2 })} className="rounded-full border-2 border-border bg-card px-3 py-2 hover:bg-accent">
                    Whole line
                </button>
                <button type="button" onClick={() => setCam(camFor(1900, 2025))} className="rounded-full border-2 border-border bg-card px-3 py-2 hover:bg-accent">
                    Last 125 years
                </button>
                <span className="ml-auto text-xs font-semibold text-muted-foreground">Zoom ×{cam.k.toFixed(1)}</span>
            </div>
            <div ref={box} className="w-full">
                <svg
                    ref={svg}
                    viewBox={`0 0 ${W} ${H}`}
                    width={W}
                    height={H}
                    className="block w-full touch-none rounded-3xl border-4 border-[#1e293b] bg-[#f8fafc] outline-none focus-visible:ring-4 focus-visible:ring-[#f97316]"
                    tabIndex={0}
                    role="application"
                    aria-label={`${label}. Drag to move along time. Pinch, wheel or plus and minus keys to zoom. Arrow keys move.`}
                    onPointerDown={down}
                    onPointerMove={move}
                    onPointerUp={up}
                    onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
                    onKeyDown={key}
                >
                    {/* the six stretches, each with its own ruler */}
                    {ANCHORS.slice(0, -1).map(([, pa], i) => {
                        const pb = ANCHORS[i + 1][1];
                        const x0 = X(pa);
                        const x1 = X(pb);
                        if (x1 < 0 || x0 > W) return null;
                        return (
                            <g key={i}>
                                <clipPath id={`seg-${i}`}>
                                    <rect x={x0} y={0} width={Math.max(0, x1 - x0)} height={24} />
                                </clipPath>
                                <rect x={x0} y={0} width={x1 - x0} height={H} fill={i % 2 ? "#e2e8f0" : "#f1f5f9"} />
                                <text x={Math.max(x0, 0) + 6} y={16} fontSize={10.5} fontWeight={700} fill="#64748b" clipPath={`url(#seg-${i})`}>
                                    {segmentName(i)}
                                </text>
                            </g>
                        );
                    })}
                    <line x1={0} y1={AXIS} x2={W} y2={AXIS} stroke="#1e293b" strokeWidth={3} />
                    {/* spans, like dynasties */}
                    {events
                        .filter((e) => e.end !== undefined)
                        .map((e) => {
                            const a = X(toPos(e.year));
                            const b = X(toPos(e.end!));
                            if (b < 0 || a > W) return null;
                            return <rect key={e.id} x={a} y={AXIS - 5} width={Math.max(5, b - a)} height={10} rx={4} fill={eraColor(e.era)} opacity={0.55} />;
                        })}
                    {ticks.map((t) => (
                        <g key={t.pos}>
                            <line x1={X(t.pos)} y1={AXIS - 6} x2={X(t.pos)} y2={AXIS + 8} stroke="#1e293b" strokeWidth={t.big ? 2.4 : 1.4} />
                            <text x={X(t.pos)} y={AXIS + 24} fontSize={11} textAnchor="middle" fill="#334155" fontWeight={600}>
                                {t.label}
                            </text>
                        </g>
                    ))}
                    {markers.map((m) => {
                        const e = byId.get(m.id)!;
                        const x = X(m.pos);
                        const y = LANES[m.lane];
                        const on = e.id === selectedId;
                        return (
                            <g key={m.id} data-event={m.id} className="cursor-pointer">
                                <line x1={x} y1={y + 14} x2={x} y2={AXIS} stroke={eraColor(e.era)} strokeWidth={2} />
                                <circle cx={x} cy={y} r={on ? 17 : 14} fill="#fff" stroke={eraColor(e.era)} strokeWidth={on ? 5 : 3.5} />
                                <text x={x} y={y + 5.5} fontSize={on ? 17 : 15} textAnchor="middle">
                                    {eraEmoji(e.era)}
                                </text>
                                <text x={x} y={y - 21} fontSize={10.5} textAnchor="middle" fontWeight={700} fill="#0f172a" stroke="#f8fafc" strokeWidth={3} paintOrder="stroke">
                                    {short(e.title, Math.floor(gap / 6.4))}
                                </text>
                                <title>{e.title}</title>
                            </g>
                        );
                    })}
                </svg>
            </div>
            {/* a small map of the whole line: tap it to jump */}
            <div className="relative mt-2 flex h-9 w-full overflow-hidden rounded-xl border-2 border-[#1e293b] text-[10px] font-bold text-slate-600" role="group" aria-label="Whole timeline. Tap to jump.">
                {ANCHORS.slice(0, -1).map(([, pa], i) => (
                    <button
                        key={i}
                        type="button"
                        style={{ width: `${((ANCHORS[i + 1][1] - pa) / TOTAL) * 100}%` }}
                        className={`h-full truncate px-1 text-left ${i % 2 ? "bg-slate-200" : "bg-slate-100"} hover:bg-amber-100`}
                        onClick={() => setCam((c) => clampCam({ ...c, c: (pa + ANCHORS[i + 1][1]) / 2 }))}
                        title={SEGMENT_NOTES[i]}
                    >
                        {segmentName(i)}
                    </button>
                ))}
                <div className="pointer-events-none absolute top-0 h-full border-x-4 border-[#f97316] bg-[#f97316]/20" style={{ left: `${((cam.c - viewW / 2) / TOTAL) * 100}%`, width: `${(viewW / TOTAL) * 100}%` }} />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
                <b>How the ruler works.</b> The line is cut into six stretches. Each stretch has its own ruler. The oldest stretch squeezes two million years into a short space. The newest gives 225 years the same room as 100,000 years. Without this, recent history would be too small to see. Zoom in to see more events.
            </p>
            <span className="sr-only">Maximum zoom is {MAX_ZOOM} times.</span>
        </div>
    );
}
