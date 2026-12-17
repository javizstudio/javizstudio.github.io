"use client";

import { useRef, useState } from "react";
import type { DinoId } from "../../dino-dig/data";
import { buildStars, hashId, shuffled } from "../../dino-dig/play";
import { FRAME_H, FRAME_W, GROUND_Y, PART_IDS, VIEW_H, complete, shapeOf, tryPlace, trayPos, type PartId } from "../../dino-dig/skeleton";
import { play } from "../../dino-dig/sound";
import { PartG } from "./art";

type Drag = { id: PartId; x: number; y: number };
const LIFT = 24;

export default function Build({ dino, seed, sound, hint, onDone }: { dino: DinoId; seed: string; sound: boolean; hint: string; onDone: (stars: number) => void }) {
    const shape = shapeOf(dino);
    const order = shuffled(PART_IDS.length, hashId(seed)).map((i) => PART_IDS[i]);
    const [placed, setPlaced] = useState<PartId[]>([]);
    const [mistakes, setMistakes] = useState(0);
    const [msg, setMsg] = useState(hint);
    const [drag, setDrag] = useState<Drag | null>(null);
    const [picked, setPicked] = useState<PartId | null>(null);
    const svg = useRef<SVGSVGElement>(null);
    const done = complete(shape, placed);

    const toFrame = (e: React.PointerEvent) => {
        const b = svg.current!.getBoundingClientRect();
        return { x: ((e.clientX - b.left) / b.width) * FRAME_W, y: ((e.clientY - b.top) / b.height) * VIEW_H };
    };

    const attempt = (id: PartId, x: number, y: number) => {
        const r = tryPlace(shape, placed, id, x, y);
        if (r.ok) {
            const next = [...placed, id];
            setPlaced(next);
            setMsg(complete(shape, next) ? "The skeleton is complete! Listen to the roar." : "It fits! Next bone.");
            if (complete(shape, next)) play("roar", sound);
            else play("found", sound);
        } else if (r.reason === "elsewhere") {
            setMistakes((m) => m + 1);
            play("oops", sound);
            setMsg("That bone fits somewhere else. Look at its shape.");
        } else {
            play("oops", sound);
            setMsg("Not quite. Drop the bone right on its outline.");
        }
        setPicked(null);
    };

    const startDrag = (e: React.PointerEvent, id: PartId) => {
        svg.current!.setPointerCapture(e.pointerId);
        const p = toFrame(e);
        setDrag({ id, x: p.x, y: p.y - LIFT });
    };

    return (
        <div className="flex flex-col gap-3">
            <svg
                ref={svg}
                viewBox={`0 0 ${FRAME_W} ${VIEW_H}`}
                className="w-full touch-none select-none rounded-2xl border-4 border-[#cbd5e1] bg-[#f8fafc]"
                role="group"
                aria-label="Skeleton board"
                onPointerMove={(e) => {
                    if (!drag) return;
                    const p = toFrame(e);
                    setDrag({ ...drag, x: p.x, y: p.y - LIFT });
                }}
                onPointerUp={() => {
                    if (!drag) return;
                    attempt(drag.id, drag.x, drag.y);
                    setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
            >
                <line x1={10} y1={GROUND_Y + 2} x2={FRAME_W - 10} y2={GROUND_Y + 2} stroke="#cbd5e1" strokeWidth={3} />
                <line x1={0} y1={FRAME_H + 3} x2={FRAME_W} y2={FRAME_H + 3} stroke="#e2e8f0" strokeWidth={2} strokeDasharray="6 5" />
                {shape.parts.map((p) =>
                    placed.includes(p.id) ? (
                        <PartG key={p.id} part={p} x={p.cx} y={p.cy} />
                    ) : (
                        <g
                            key={p.id}
                            role="button"
                            tabIndex={0}
                            aria-label={`Outline for ${p.label}`}
                            onKeyDown={(e) => {
                                if ((e.key === "Enter" || e.key === " ") && picked) {
                                    e.preventDefault();
                                    attempt(picked, p.cx, p.cy);
                                }
                            }}
                            onClick={() => picked && !drag && attempt(picked, p.cx, p.cy)}
                        >
                            <PartG part={p} x={p.cx} y={p.cy} color="#94a3b8" opacity={0.3} />
                        </g>
                    ),
                )}
                {order.map((id, i) => {
                    if (placed.includes(id) || drag?.id === id) return null;
                    const part = shape.parts.find((p) => p.id === id)!;
                    const t = trayPos(i, part);
                    return (
                        <g
                            key={id}
                            role="button"
                            tabIndex={0}
                            aria-label={`Bone: ${part.label}`}
                            aria-pressed={picked === id}
                            style={{ cursor: "grab" }}
                            onPointerDown={(e) => startDrag(e, id)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    setPicked(id);
                                    setMsg(`${part.label} picked. Now choose its outline with Tab and Enter.`);
                                }
                            }}
                        >
                            <rect x={t.x - 62} y={t.y - 24} width={124} height={48} rx={10} fill={picked === id ? "#fef3c7" : "#fff"} stroke={picked === id ? "#f59e0b" : "#e2e8f0"} strokeWidth={2} />
                            <PartG part={part} x={t.x} y={t.y} scale={t.scale} />
                        </g>
                    );
                })}
                {drag && (
                    <g pointerEvents="none">
                        <PartG part={shape.parts.find((p) => p.id === drag.id)!} x={drag.x} y={drag.y} />
                    </g>
                )}
            </svg>
            <p role="status" className="rounded-xl bg-[#e0f2fe] px-3 py-2 font-semibold text-[#0c4a6e]">
                {msg}
            </p>
            {done && (
                <button type="button" onClick={() => onDone(buildStars(mistakes))} className="rounded-xl bg-[#16a34a] px-4 py-3 text-lg font-extrabold text-white">
                    Skeleton built! Continue
                </button>
            )}
        </div>
    );
}
