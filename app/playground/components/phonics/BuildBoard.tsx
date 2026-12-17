"use client";

import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { emptyBoxes, firstEmpty, isBuiltRight, isFull, placeTile, removeTile, type Question } from "../../phonics-friends/engine";
import { PALETTE } from "./Art";

type BuildQ = Extract<Question, { kind: "build" }>;

export const BOARD_W = 700;
const BOX_W = 124;
const BOX_H = 124;
const BOX_GAP = 10;
const BOX_Y = 24;
const TILE_H = 100;
const BANK_Y = 200;

const tileW = (g: string) => (g.length >= 3 ? 130 : g.length === 2 ? 100 : 84);

/** Fixed resting place (top-left corner) for every tile in the bank, wrapped into rows. */
export function bankSlots(tiles: BuildQ["tiles"]) {
    const slots: Record<number, { x: number; y: number }> = {};
    let x = 0;
    let row = 0;
    const rows: { id: number; w: number }[][] = [[]];
    for (const t of tiles) {
        const w = tileW(t.g);
        const used = rows[row].reduce((a, r) => a + r.w + 14, 0);
        if (rows[row].length > 0 && used + w > BOARD_W - 20) {
            row++;
            rows[row] = [];
        }
        rows[row].push({ id: t.id, w });
    }
    rows.forEach((r, ri) => {
        const total = r.reduce((a, b) => a + b.w, 0) + 14 * (r.length - 1);
        x = (BOARD_W - total) / 2;
        for (const item of r) {
            slots[item.id] = { x, y: BANK_Y + ri * (TILE_H + 14) };
            x += item.w + 14;
        }
    });
    return { slots, height: BANK_Y + rows.length * (TILE_H + 14) + 6 };
}

export function boxRects(n: number) {
    const total = n * BOX_W + (n - 1) * BOX_GAP;
    const x0 = (BOARD_W - total) / 2;
    return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (BOX_W + BOX_GAP), y: BOX_Y, w: BOX_W, h: BOX_H }));
}

type Drag = { id: number; x: number; y: number; sx: number; sy: number; moved: boolean };

/** Drag letter tiles into the sound boxes (or just tap a tile, it jumps to the next empty box). */
export function BuildBoardView({
    q,
    boxes,
    locked,
    wrong,
    onBoxes,
}: {
    q: BuildQ;
    boxes: (number | null)[];
    locked: boolean;
    wrong: boolean;
    onBoxes: (next: (number | null)[]) => void;
}) {
    const svgRef = useRef<SVGSVGElement | null>(null);
    const [drag, setDrag] = useState<Drag | null>(null);
    const rects = boxRects(q.parts.length);
    const { slots, height } = bankSlots(q.tiles);

    const toSvg = (e: ReactPointerEvent) => {
        const svg = svgRef.current;
        const ctm = svg?.getScreenCTM();
        if (!svg || !ctm) return { x: 0, y: 0 };
        const pt = svg.createSVGPoint();
        pt.x = e.clientX;
        pt.y = e.clientY;
        const p = pt.matrixTransform(ctm.inverse());
        return { x: p.x, y: p.y };
    };

    const tapTile = (id: number) => {
        if (locked) return;
        if (boxes.includes(id)) onBoxes(removeTile(boxes, id));
        else {
            const slot = firstEmpty(boxes);
            if (slot >= 0) onBoxes(placeTile(boxes, id, slot));
        }
    };

    const down = (id: number, e: ReactPointerEvent<SVGGElement>) => {
        if (locked) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = toSvg(e);
        setDrag({ id, x: p.x, y: p.y, sx: p.x, sy: p.y, moved: false });
    };
    const move = (e: ReactPointerEvent<SVGGElement>) => {
        if (!drag) return;
        const p = toSvg(e);
        setDrag({ ...drag, x: p.x, y: p.y, moved: drag.moved || Math.hypot(p.x - drag.sx, p.y - drag.sy) > 10 });
    };
    const up = (e: ReactPointerEvent<SVGGElement>) => {
        if (!drag) return;
        const p = toSvg(e);
        const d = drag;
        setDrag(null);
        if (!d.moved) return tapTile(d.id);
        const target = rects.findIndex((r) => p.x >= r.x - 12 && p.x <= r.x + r.w + 12 && p.y >= r.y - 12 && p.y <= r.y + r.h + 12);
        if (target >= 0) onBoxes(placeTile(boxes, d.id, target));
        else onBoxes(removeTile(boxes, d.id)); // dropped somewhere else: back to the bank
    };

    const tileAt = (id: number) => {
        const boxIndex = boxes.indexOf(id);
        const t = q.tiles.find((x) => x.id === id)!;
        const w = tileW(t.g);
        if (boxIndex >= 0) return { x: rects[boxIndex].x + (BOX_W - w) / 2, y: rects[boxIndex].y + (BOX_H - TILE_H) / 2, w };
        return { x: slots[id].x, y: slots[id].y, w };
    };

    const order = [...q.tiles].sort((a, b) => (drag && drag.id === a.id ? 1 : drag && drag.id === b.id ? -1 : 0));

    return (
        <svg
            ref={svgRef}
            viewBox={`0 0 ${BOARD_W} ${height}`}
            xmlns="http://www.w3.org/2000/svg"
            className="mx-auto w-full select-none"
            style={{ maxWidth: BOARD_W, touchAction: "none" }}
            role="group"
            aria-label={`Build the word. ${q.parts.length} boxes.`}
        >
            {rects.map((r, i) => (
                <g key={i}>
                    <rect x={r.x} y={r.y} width={r.w} height={r.h} rx="24" fill={locked ? "#dcfce7" : wrong ? "#fee2e2" : "#eef2ff"} stroke={PALETTE[i % PALETTE.length]} strokeWidth="6" strokeDasharray="12 8" />
                    <text x={r.x + r.w / 2} y={r.y + r.h + 26} textAnchor="middle" fontSize="20" fontWeight="700" fill="#64748b" fontFamily="system-ui, sans-serif">
                        {i + 1}
                    </text>
                </g>
            ))}
            {q.tiles.map((t) => (
                <rect key={`slot-${t.id}`} x={slots[t.id].x} y={slots[t.id].y} width={tileW(t.g)} height={TILE_H} rx="22" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="3" strokeDasharray="6 6" />
            ))}
            {order.map((t) => {
                const dragging = drag?.id === t.id && drag.moved;
                const base = tileAt(t.id);
                const x = dragging ? drag.x - base.w / 2 : base.x;
                const y = dragging ? drag.y - TILE_H / 2 : base.y;
                const inBox = boxes.includes(t.id);
                const color = PALETTE[Math.max(0, boxes.indexOf(t.id)) % PALETTE.length];
                return (
                    <g
                        key={t.id}
                        role="button"
                        tabIndex={locked ? -1 : 0}
                        aria-label={`Letter tile ${t.g}${inBox ? ", in a box" : ""}`}
                        onPointerDown={(e) => down(t.id, e)}
                        onPointerMove={move}
                        onPointerUp={up}
                        onPointerCancel={() => setDrag(null)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                tapTile(t.id);
                            }
                        }}
                        style={{ cursor: locked ? "default" : "grab", touchAction: "none" }}
                    >
                        <rect x={x} y={y + (dragging ? -6 : 0)} width={base.w} height={TILE_H} rx="22" fill="#ffffff" stroke={inBox ? color : "#6366f1"} strokeWidth="6" />
                        <text x={x + base.w / 2} y={y + 70 + (dragging ? -6 : 0)} textAnchor="middle" fontSize="64" fontWeight="800" fill="#1e1b4b" fontFamily="system-ui, sans-serif" pointerEvents="none">
                            {t.g}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

/** Keeps the boxes and tells the parent when the word is right or wrong. */
export function BuildBoard({ q, onRight, onWrong, onChange }: { q: BuildQ; onRight: () => void; onWrong: () => void; onChange?: () => void }) {
    const [boxes, setBoxes] = useState<(number | null)[]>(() => emptyBoxes(q));
    const [wrong, setWrong] = useState(false);
    const [solved, setSolved] = useState(false);

    const commit = (next: (number | null)[]) => {
        setBoxes(next);
        onChange?.();
        if (isFull(next)) {
            if (isBuiltRight(q, next)) {
                setWrong(false);
                setSolved(true);
                onRight();
            } else {
                setWrong(true);
                onWrong();
            }
        } else setWrong(false);
    };

    return (
        <div>
            <BuildBoardView q={q} boxes={boxes} locked={solved} wrong={wrong} onBoxes={commit} />
            <p className="mt-2 min-h-7 text-center text-lg font-bold" aria-live="polite">
                {wrong ? "Nearly! Tap a letter to move it." : solved ? "You built it!" : "Drag the letters into the boxes."}
            </p>
        </div>
    );
}
