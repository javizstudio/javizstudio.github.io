"use client";

import { useRef, useState } from "react";
import { triangleLegs, TRIANGLE, type Pt, type Triangle } from "../../house-architect/geometry";
import { overlap, type Placement, type PlanSpec, type RoomDef, type Zone } from "../../house-architect/plan";
import { FRAME } from "./scenes";

const ZONE_FILL: Record<Zone, string> = { public: "#fde68a", private: "#ddd6fe", service: "#bae6fd", circulation: "#e5e7eb" };
const S = 36; // pixels per metre on the plot
const TRAY = 0.55; // tray rooms are drawn smaller

type Drag = { id: string; gx: number; gy: number; offX: number; offY: number };

/** Drag rooms from the tray onto the plot. Tap a room and use the arrow keys to move it. */
export function PlanBoard({ spec, pos, onChange }: { spec: PlanSpec; pos: Placement; onChange: (p: Placement) => void }) {
    const svg = useRef<SVGSVGElement>(null);
    const [drag, setDrag] = useState<Drag | null>(null);
    const W = spec.cols * S;
    const lotTop = 30;
    const lotH = spec.rows * S;
    const trayTop = lotTop + lotH + 56;
    // lay the unplaced rooms out in rows
    const tray = new Map<string, { x: number; y: number }>();
    let tx = 0;
    let ty = 0;
    let rowH = 0;
    for (const r of spec.rooms) {
        if (pos[r.id]) continue;
        const w = r.w * S * TRAY;
        const h = r.h * S * TRAY;
        if (tx + w > W) {
            tx = 0;
            ty += rowH + 10;
            rowH = 0;
        }
        tray.set(r.id, { x: tx, y: ty });
        tx += w + 10;
        rowH = Math.max(rowH, h);
    }
    const trayH = Math.max(60, ty + rowH + 10);
    const H = trayTop + trayH + 10;
    const toSvg = (e: React.PointerEvent) => {
        const b = svg.current!.getBoundingClientRect();
        return { x: ((e.clientX - b.left) * (W + 20)) / b.width - 10, y: ((e.clientY - b.top) * H) / b.height };
    };
    const place = (id: string, gx: number, gy: number) => {
        const r = spec.rooms.find((q) => q.id === id)!;
        const cx = gx + r.w / 2;
        const cy = gy + r.h / 2;
        const next = { ...pos };
        if (cx < 0 || cy < 0 || cx > spec.cols || cy > spec.rows) delete next[id];
        else next[id] = { x: Math.max(0, Math.min(spec.cols - r.w, Math.round(gx))), y: Math.max(0, Math.min(spec.rows - r.h, Math.round(gy))) };
        onChange(next);
    };
    const start = (e: React.PointerEvent, r: RoomDef) => {
        e.preventDefault();
        svg.current?.setPointerCapture(e.pointerId);
        const p = toSvg(e);
        const placed = pos[r.id];
        const offX = placed ? p.x - placed.x * S : (r.w * S) / 2;
        const offY = placed ? p.y - lotTop - placed.y * S : (r.h * S) / 2;
        setDrag({ id: r.id, gx: (p.x - offX) / S, gy: (p.y - lotTop - offY) / S, offX, offY });
    };
    const move = (e: React.PointerEvent) => {
        if (!drag) return;
        const p = toSvg(e);
        setDrag({ ...drag, gx: (p.x - drag.offX) / S, gy: (p.y - lotTop - drag.offY) / S });
    };
    const end = () => {
        if (!drag) return;
        place(drag.id, drag.gx, drag.gy);
        setDrag(null);
    };
    const key = (e: React.KeyboardEvent, r: RoomDef) => {
        const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (e.key === "Delete" || e.key === "Backspace") {
            e.preventDefault();
            const next = { ...pos };
            delete next[r.id];
            onChange(next);
        } else if (d[e.key]) {
            e.preventDefault();
            const c = pos[r.id] ?? { x: 0, y: 0 };
            const mv = pos[r.id] ? d[e.key] : [0, 0];
            onChange({ ...pos, [r.id]: { x: Math.max(0, Math.min(spec.cols - r.w, c.x + mv[0])), y: Math.max(0, Math.min(spec.rows - r.h, c.y + mv[1])) } });
        }
    };
    const clash = new Set<string>();
    const placedRooms = spec.rooms.filter((r) => pos[r.id]);
    for (let i = 0; i < placedRooms.length; i++)
        for (let j = i + 1; j < placedRooms.length; j++) {
            const a = placedRooms[i];
            const b = placedRooms[j];
            const pa = pos[a.id]!;
            const pb = pos[b.id]!;
            if (overlap({ ...pa, w: a.w, h: a.h }, { ...pb, w: b.w, h: b.h })) {
                clash.add(a.id);
                clash.add(b.id);
            }
        }
    const roomBox = (r: RoomDef, x: number, y: number, scale: number, dragging: boolean) => {
        const w = r.w * S * scale;
        const h = r.h * S * scale;
        const big = scale === 1;
        return (
            <g
                key={r.id}
                tabIndex={0}
                role="button"
                aria-label={`${r.name}, ${r.w} by ${r.h} metres${pos[r.id] ? `, at column ${pos[r.id]!.x + 1}, row ${pos[r.id]!.y + 1}` : ", not placed"}. Arrow keys move it. Delete puts it back.`}
                className={`cursor-grab outline-none focus-visible:opacity-80 ${dragging ? "opacity-80" : ""}`}
                onPointerDown={(e) => start(e, r)}
                onKeyDown={(e) => key(e, r)}
            >
                <rect x={x} y={y} width={w} height={h} fill={ZONE_FILL[r.zone]} stroke={clash.has(r.id) ? "#dc2626" : "#334155"} strokeWidth={clash.has(r.id) ? 4 : 2} rx={3} />
                <text x={x + w / 2} y={y + h / 2 - (big ? 2 : 0)} textAnchor="middle" fontSize={big ? 17 : 13}>
                    {r.icon}
                </text>
                <text x={x + w / 2} y={y + h / 2 + (big ? 14 : 12)} textAnchor="middle" fontSize={big ? 10 : 7.5} fontWeight="bold" fill="#0f172a">
                    {r.name}
                </text>
                {big && (
                    <text x={x + w / 2} y={y + h / 2 + 25} textAnchor="middle" fontSize={9} fill="#475569">
                        {r.w}×{r.h} m
                    </text>
                )}
            </g>
        );
    };
    return (
        <svg ref={svg} viewBox={`-10 0 ${W + 20} ${H}`} className={`${FRAME} touch-none select-none`} role="group" aria-label="The plot and the rooms to place" onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(null)}>
            <text x={W / 2} y={16} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#475569">
                🚗 street (north)
            </text>
            <rect x={0} y={lotTop} width={W} height={lotH} fill="#f0fdf4" stroke="#334155" strokeWidth={3} />
            {Array.from({ length: spec.cols + 1 }, (_, i) => (
                <line key={`c${i}`} x1={i * S} x2={i * S} y1={lotTop} y2={lotTop + lotH} stroke="#cbd5e1" strokeWidth={1} />
            ))}
            {Array.from({ length: spec.rows + 1 }, (_, i) => (
                <line key={`r${i}`} y1={lotTop + i * S} y2={lotTop + i * S} x1={0} x2={W} stroke="#cbd5e1" strokeWidth={1} />
            ))}
            <rect x={0} y={lotTop + lotH - 4} width={W} height={4} fill="#fbbf24" />
            <text x={W / 2} y={lotTop + lotH + 18} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#b45309">
                ☀ sunny side (south) · 1 square = 1 m
            </text>
            {spec.rooms.filter((r) => pos[r.id] && drag?.id !== r.id).map((r) => roomBox(r, pos[r.id]!.x * S, lotTop + pos[r.id]!.y * S, 1, false))}
            <text x={0} y={trayTop - 8} fontSize="12" fontWeight="bold" fill="#475569">
                Rooms to place (drag them onto the plot)
            </text>
            <rect x={0} y={trayTop} width={W} height={trayH} fill="#f1f5f9" stroke="#cbd5e1" strokeDasharray="5 4" rx={6} />
            {spec.rooms.filter((r) => !pos[r.id] && drag?.id !== r.id).map((r) => roomBox(r, tray.get(r.id)!.x + 4, trayTop + tray.get(r.id)!.y + 4, TRAY, false))}
            {drag &&
                (() => {
                    const r = spec.rooms.find((q) => q.id === drag.id)!;
                    return roomBox(r, drag.gx * S, lotTop + drag.gy * S, 1, true);
                })()}
        </svg>
    );
}

/** Three draggable kitchen items and the triangle between them */
export function KitchenBoard({ room, tri, onChange }: { room: { w: number; h: number }; tri: Triangle; onChange: (t: Triangle) => void }) {
    const svg = useRef<SVGSVGElement>(null);
    const [drag, setDrag] = useState<keyof Triangle | null>(null);
    const k = 100;
    const m = 30;
    const W = room.w * k + m * 2;
    const H = room.h * k + m * 2;
    const to = (e: React.PointerEvent): Pt => {
        const b = svg.current!.getBoundingClientRect();
        const x = (((e.clientX - b.left) * W) / b.width - m) / k;
        const y = (((e.clientY - b.top) * H) / b.height - m) / k;
        return { x: Math.round(Math.max(0, Math.min(room.w, x)) * 10) / 10, y: Math.round(Math.max(0, Math.min(room.h, y)) * 10) / 10 };
    };
    const legs = triangleLegs(tri);
    const items: { id: keyof Triangle; icon: string; name: string }[] = [
        { id: "fridge", icon: "🧊", name: "Fridge" },
        { id: "sink", icon: "🚰", name: "Sink" },
        { id: "cooker", icon: "🔥", name: "Cooker" },
    ];
    const pairs: [keyof Triangle, keyof Triangle, number][] = [["fridge", "sink", legs.fridgeSink], ["sink", "cooker", legs.sinkCooker], ["cooker", "fridge", legs.cookerFridge]];
    const nudge = (id: keyof Triangle, dx: number, dy: number) => {
        const p = tri[id];
        onChange({ ...tri, [id]: { x: Math.round(Math.max(0, Math.min(room.w, p.x + dx)) * 10) / 10, y: Math.round(Math.max(0, Math.min(room.h, p.y + dy)) * 10) / 10 } });
    };
    return (
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className={`${FRAME} touch-none select-none`} role="group" aria-label="A kitchen. Drag the fridge, sink and cooker." onPointerMove={(e) => drag && onChange({ ...tri, [drag]: to(e) })} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
            <rect x={m} y={m} width={room.w * k} height={room.h * k} fill="#fffbeb" stroke="#334155" strokeWidth={6} />
            {pairs.map(([a, b, d]) => {
                const good = d >= TRIANGLE.legMin && d <= TRIANGLE.legMax;
                const pa = tri[a];
                const pb = tri[b];
                return (
                    <g key={a + b}>
                        <line x1={m + pa.x * k} y1={m + pa.y * k} x2={m + pb.x * k} y2={m + pb.y * k} stroke={good ? "#16a34a" : "#dc2626"} strokeWidth={4} strokeDasharray={good ? undefined : "8 6"} />
                        <text x={m + ((pa.x + pb.x) / 2) * k} y={m + ((pa.y + pb.y) / 2) * k - 6} textAnchor="middle" fontSize="14" fontWeight="bold" fill={good ? "#15803d" : "#b91c1c"} stroke="#fffbeb" strokeWidth={4} paintOrder="stroke">
                            {d.toFixed(1)} m
                        </text>
                    </g>
                );
            })}
            {items.map((it) => (
                <g
                    key={it.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`${it.name}. Arrow keys move it.`}
                    className="cursor-grab outline-none focus-visible:opacity-80"
                    onPointerDown={(e) => {
                        e.preventDefault();
                        svg.current?.setPointerCapture(e.pointerId);
                        setDrag(it.id);
                    }}
                    onKeyDown={(e) => {
                        const d: Record<string, [number, number]> = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
                        if (d[e.key]) {
                            e.preventDefault();
                            nudge(it.id, d[e.key][0], d[e.key][1]);
                        }
                    }}
                >
                    <circle cx={m + tri[it.id].x * k} cy={m + tri[it.id].y * k} r={28} fill="#fff" stroke="#0f172a" strokeWidth={3} />
                    <text x={m + tri[it.id].x * k} y={m + tri[it.id].y * k + 9} textAnchor="middle" fontSize="26">
                        {it.icon}
                    </text>
                </g>
            ))}
            <text x={W / 2} y={H - 8} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#475569">
                Walking total {legs.sum.toFixed(1)} m (aim for {TRIANGLE.sumMin} to {TRIANGLE.sumMax} m)
            </text>
        </svg>
    );
}
