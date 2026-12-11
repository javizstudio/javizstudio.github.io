"use client";

import { useRef, useState } from "react";
import type { SortItem } from "../../stay-safe/activities";
import { wrap } from "../../stay-safe/engine";
import { Kid } from "./Guide";

const W = 480;
const H = 368;
const CX = 240;
const CY = 124;
const RX = 215;
const RY = 92;
const SLOTS = [-90, -30, 30, 90, 150, 210].map((deg) => ({ x: CX + 150 * Math.cos((deg * Math.PI) / 180), y: CY + 62 * Math.sin((deg * Math.PI) / 180) }));
const CHIP_H = 40;

function Chip({ item, x, y, w, ghost = false }: { item: SortItem; x: number; y: number; w: number; ghost?: boolean }) {
    const lines = wrap(item.text, w > 130 ? 20 : 16);
    return (
        <g opacity={ghost ? 0.85 : 1}>
            <rect x={x - w / 2} y={y - CHIP_H / 2} width={w} height={CHIP_H} rx="12" fill="#ffffff" stroke="#8b5cf6" strokeWidth="2.5" />
            <text x={x - w / 2 + 16} y={y + 6} textAnchor="middle" fontSize="16">
                {item.icon}
            </text>
            {lines.map((l, i) => (
                <text key={i} x={x - w / 2 + 30} y={y + (lines.length === 1 ? 4 : i === 0 ? -3 : 9)} fontSize="10.5" fontWeight="700" fill="#1e1b4b">
                    {l}
                </text>
            ))}
        </g>
    );
}

/** Drag people into the circle. Tapping a person also tries to put them in the circle. */
export function CircleView({ items, placed, wrong, onTry }: { items: SortItem[]; placed: string[]; wrong: string | null; onTry: (id: string) => void }) {
    const svg = useRef<SVGSVGElement>(null);
    const [drag, setDrag] = useState<{ id: string; x: number; y: number; moved: boolean } | null>(null);
    const pool = items.filter((i) => !placed.includes(i.id));

    const toSvg = (e: React.PointerEvent): { x: number; y: number } => {
        const el = svg.current;
        const m = el?.getScreenCTM();
        if (!el || !m) return { x: 0, y: 0 };
        const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
        return { x: p.x, y: p.y };
    };
    const inside = (x: number, y: number) => ((x - CX) / RX) ** 2 + ((y - CY) / RY) ** 2 <= 1;

    return (
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none rounded-2xl bg-[#f5f3ff]" role="group" aria-label="My trusted circle. Drag people into the circle, or tap them.">
            <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill="#ede9fe" stroke="#8b5cf6" strokeWidth="3" strokeDasharray="10 8" />
            <text x={CX} y="16" textAnchor="middle" fontSize="12" fontWeight="800" fill="#6d28d9">
                My trusted circle
            </text>
            <Kid x={CX} y={CY + 26} scale={1.2} />
            {placed.map((id, i) => {
                const item = items.find((x) => x.id === id);
                const slot = SLOTS[i % SLOTS.length];
                return item ? <Chip key={id} item={item} x={slot.x} y={slot.y} w={124} /> : null;
            })}
            {pool.map((item, i) => {
                const col = i % 3;
                const row = Math.floor(i / 3);
                const x = 80 + col * 160;
                const y = 246 + row * 48;
                const dragging = drag?.id === item.id;
                return (
                    <g
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        aria-label={item.text}
                        className="cursor-grab outline-none focus-visible:opacity-80"
                        opacity={dragging ? 0.35 : 1}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onTry(item.id);
                            }
                        }}
                        onPointerDown={(e) => {
                            e.currentTarget.setPointerCapture(e.pointerId);
                            const p = toSvg(e);
                            setDrag({ id: item.id, x: p.x, y: p.y, moved: false });
                        }}
                        onPointerMove={(e) => {
                            if (drag?.id !== item.id) return;
                            const p = toSvg(e);
                            setDrag({ id: item.id, x: p.x, y: p.y, moved: drag.moved || Math.hypot(p.x - x, p.y - y) > 8 });
                        }}
                        onPointerUp={(e) => {
                            const p = toSvg(e);
                            const wasDrag = drag?.moved ?? false;
                            setDrag(null);
                            if (!wasDrag || inside(p.x, p.y)) onTry(item.id);
                        }}
                        onPointerCancel={() => setDrag(null)}
                    >
                        <Chip item={item} x={x} y={y} w={146} />
                        {wrong === item.id && <rect x={x - 73} y={y - CHIP_H / 2} width="146" height={CHIP_H} rx="12" fill="none" stroke="#f59e0b" strokeWidth="4" strokeDasharray="6 4" />}
                    </g>
                );
            })}
            {drag && (
                <g pointerEvents="none">
                    {(() => {
                        const it = items.find((x) => x.id === drag.id);
                        return it ? <Chip item={it} x={drag.x} y={drag.y} w={146} ghost /> : null;
                    })()}
                </g>
            )}
        </svg>
    );
}
