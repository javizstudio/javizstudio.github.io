"use client";

import { useRef, useState } from "react";
import type { MatchItem, MatchLevel } from "../../dino-dig/levels";
import { fitsZone, matchDone, shuffled, hashId, starsFor } from "../../dino-dig/play";
import { play } from "../../dino-dig/sound";

type Drag = { id: string; x: number; y: number; moved: boolean };

export default function Match({ level, sound, onSolved }: { level: MatchLevel; sound: boolean; onSolved: (stars: number) => void }) {
    const [placed, setPlaced] = useState<Record<string, string>>({});
    const [mistakes, setMistakes] = useState(0);
    const [msg, setMsg] = useState<{ text: string; good: boolean } | null>(null);
    const [drag, setDrag] = useState<Drag | null>(null);
    const [picked, setPicked] = useState<string | null>(null);
    const start = useRef({ x: 0, y: 0 });

    const order = shuffled(level.items.length, hashId(level.id));
    const pool = order.map((i) => level.items[i]).filter((it) => !placed[it.id]);
    const done = matchDone(level, placed);

    const drop = (item: MatchItem, zoneId: string) => {
        const zone = level.zones.find((z) => z.id === zoneId)!;
        if (!zone.many && Object.values(placed).includes(zoneId)) {
            setMsg({ text: "That spot is taken. Try another one.", good: false });
            return;
        }
        if (fitsZone(item, zoneId)) {
            play("good", sound);
            setPlaced((p) => ({ ...p, [item.id]: zoneId }));
            setMsg({ text: item.why, good: true });
        } else {
            play("oops", sound);
            setMistakes((m) => m + 1);
            setMsg({ text: `${item.label} does not go there. Think again.`, good: false });
        }
        setPicked(null);
    };

    const zoneAt = (x: number, y: number) => {
        for (const el of document.elementsFromPoint(x, y)) {
            const z = (el as HTMLElement).dataset?.zone;
            if (z) return z;
        }
        return null;
    };

    const onDown = (e: React.PointerEvent, item: MatchItem) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, y: e.clientY };
        setDrag({ id: item.id, x: e.clientX, y: e.clientY, moved: false });
    };
    const onMove = (e: React.PointerEvent) => {
        if (!drag) return;
        const moved = drag.moved || Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8;
        setDrag({ ...drag, x: e.clientX, y: e.clientY, moved });
    };
    const onUp = (e: React.PointerEvent, item: MatchItem) => {
        if (!drag) return;
        if (!drag.moved) {
            setPicked((p) => (p === item.id ? null : item.id));
        } else {
            const z = zoneAt(e.clientX, e.clientY);
            if (z) drop(item, z);
        }
        setDrag(null);
    };

    const pickedItem = level.items.find((i) => i.id === picked);

    return (
        <div className="flex flex-col gap-3">
            <p className="font-semibold">{level.prompt}</p>
            <div className={`grid gap-3 ${level.zones.length > 3 ? "sm:grid-cols-4" : level.zones.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                {level.zones.map((z) => {
                    const inside = level.items.filter((i) => placed[i.id] === z.id);
                    return (
                        <button
                            key={z.id}
                            type="button"
                            data-zone={z.id}
                            onClick={() => pickedItem && drop(pickedItem, z.id)}
                            className={`min-h-28 rounded-2xl border-2 border-dashed p-2 text-left ${picked ? "border-[#f59e0b] bg-[#fef3c7]/60" : "border-border bg-card"}`}
                        >
                            <span className="block text-base font-extrabold">{z.label}</span>
                            {z.sub && <span className="block text-xs text-muted-foreground">{z.sub}</span>}
                            <span className="mt-1 flex flex-wrap gap-1">
                                {inside.map((i) => (
                                    <span key={i.id} className="rounded-full bg-[#dcfce7] px-2 py-1 text-sm font-bold text-[#14532d]">
                                        {i.icon} {i.label}
                                    </span>
                                ))}
                            </span>
                        </button>
                    );
                })}
            </div>
            <div className="flex min-h-16 flex-wrap gap-2 rounded-2xl bg-[#f1f5f9] p-3">
                {pool.length === 0 && <span className="text-sm text-muted-foreground">All sorted!</span>}
                {pool.map((it) => (
                    <button
                        key={it.id}
                        type="button"
                        onPointerDown={(e) => onDown(e, it)}
                        onPointerMove={onMove}
                        onPointerUp={(e) => onUp(e, it)}
                        onPointerCancel={() => setDrag(null)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setPicked((p) => (p === it.id ? null : it.id));
                            }
                        }}
                        style={{ touchAction: "none" }}
                        className={`select-none rounded-xl border-2 bg-white px-3 py-2 text-base font-bold shadow-sm ${picked === it.id ? "border-[#f59e0b]" : "border-border"} ${drag?.id === it.id && drag.moved ? "opacity-40" : ""}`}
                    >
                        {it.icon} {it.label}
                    </button>
                ))}
            </div>
            <p className="text-xs text-muted-foreground">Drag a card into a box. Or tap a card, then tap a box.</p>
            {msg && (
                <p role="status" className={`rounded-xl px-3 py-2 font-semibold ${msg.good ? "bg-[#dcfce7] text-[#14532d]" : "bg-[#fee2e2] text-[#7f1d1d]"}`}>
                    {msg.text}
                </p>
            )}
            {drag?.moved && (
                <div className="pointer-events-none fixed z-50 rounded-xl border-2 border-[#f59e0b] bg-white px-3 py-2 text-base font-bold shadow-lg" style={{ left: drag.x - 40, top: drag.y - 50 }}>
                    {level.items.find((i) => i.id === drag.id)?.icon} {level.items.find((i) => i.id === drag.id)?.label}
                </div>
            )}
            {done && (
                <button type="button" onClick={() => onSolved(starsFor(mistakes))} className="rounded-xl bg-[#16a34a] px-4 py-3 text-lg font-extrabold text-white">
                    All correct! Continue
                </button>
            )}
        </div>
    );
}
