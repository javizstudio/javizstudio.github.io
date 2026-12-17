"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { place, type Placed } from "../../body-quest/engine";
import { SCENES, type AssignLevel, type Item, type Slot } from "../../body-quest/levels";
import { sfx, unlock } from "../../body-quest/sound";
import { SceneArt, sceneBox } from "./Scenes";

type Drag = { id: string; x: number; y: number; moved: boolean };

/**
 * Drag items onto places. Works with mouse, touch and keyboard.
 * Tap or press Enter on an item to pick it up, then tap a place to put it there.
 */
export default function Placement({ level, placed, setPlaced, locked, flagged }: { level: AssignLevel; placed: Placed; setPlaced: (p: Placed) => void; locked: boolean; flagged: string[] }) {
    const [selected, setSelected] = useState<string | null>(null);
    const [drag, setDrag] = useState<Drag | null>(null);
    const [over, setOver] = useState<string | null>(null);

    const itemOf = (id: string) => level.items.find((i) => i.id === id)!;
    const inScene = level.scene !== "list";
    const trayItems = level.items.filter((i) => placed[i.id] === undefined);
    const filledIds = Object.values(placed);

    function drop(id: string, slotId: string | null) {
        setPlaced(place(level, placed, id, slotId));
        setSelected(null);
        if (slotId) sfx.pop();
    }

    function down(e: PointerEvent, id: string) {
        if (locked) return;
        unlock();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setDrag({ id, x: e.clientX, y: e.clientY, moved: false });
    }
    function move(e: PointerEvent) {
        if (!drag) return;
        const moved = drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6;
        setDrag({ ...drag, moved, x: moved ? e.clientX : drag.x, y: moved ? e.clientY : drag.y });
        if (moved) setOver(document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-slot]")?.getAttribute("data-slot") ?? null);
    }
    function up(e: PointerEvent) {
        if (!drag) return;
        const d = drag;
        setDrag(null);
        setOver(null);
        if (!d.moved) {
            setSelected(selected === d.id ? null : d.id);
            return;
        }
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const slot = el?.closest("[data-slot]")?.getAttribute("data-slot");
        if (slot) drop(d.id, slot);
        else if (el?.closest("[data-tray]")) drop(d.id, null);
    }
    function key(e: KeyboardEvent, fn: () => void) {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fn();
        }
    }

    function chip(item: Item, compact: boolean) {
        const isSel = selected === item.id;
        const bad = flagged.includes(item.id);
        return (
            <div
                key={item.id}
                role="button"
                tabIndex={locked ? -1 : 0}
                aria-label={item.label}
                aria-pressed={isSel}
                onPointerDown={(e) => down(e, item.id)}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => key(e, () => setSelected(isSel ? null : item.id))}
                onClick={(e) => e.stopPropagation()}
                className={`touch-none select-none rounded-2xl border-2 bg-white text-[#0f172a] shadow-sm ${locked ? "" : "cursor-grab active:cursor-grabbing"} ${isSel ? "border-[#f97316] ring-4 ring-[#fdba74]" : bad ? "border-[#ef4444] ring-2 ring-[#fca5a5]" : "border-[#94a3b8]"} ${drag?.id === item.id && drag.moved ? "opacity-40" : ""} ${compact ? "flex w-[4.4rem] flex-col items-center px-1 py-0.5 text-center" : "flex items-center gap-2 px-3 py-1.5"}`}
            >
                <span className={compact ? "text-xl leading-none" : "text-xl"}>{item.icon}</span>
                <span className={compact ? "text-[10px] font-bold leading-tight" : "text-sm font-bold"}>{item.label}</span>
            </div>
        );
    }

    function slotNumber(s: Slot) {
        const m = /(\d+)$/.exec(s.label);
        return m && /^s\d+$/.test(s.id) ? m[1] : "?";
    }

    function slotView(s: Slot) {
        const here = level.items.filter((i) => placed[i.id] === s.id);
        const glow = over === s.id || (selected !== null && here.length === 0);
        const common = {
            "data-slot": s.id,
            role: "button" as const,
            tabIndex: 0,
            "aria-label": `${s.label}${here.length ? `: ${here.map((h) => h.label).join(", ")}` : ", empty"}`,
            onClick: () => {
                if (selected && !locked) drop(selected, s.id);
            },
            onKeyDown: (e: KeyboardEvent) => key(e, () => selected && !locked && drop(selected, s.id)),
        };
        if (inScene) {
            const { w, h } = SCENES[level.scene];
            return (
                <div key={s.id} {...common} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${((s.x ?? 0) / w) * 100}%`, top: `${((s.y ?? 0) / h) * 100}%` }}>
                    {here.length ? (
                        chip(here[0], true)
                    ) : (
                        <div className={`flex h-11 w-11 items-center justify-center rounded-full border-2 border-dashed text-sm font-extrabold ${glow ? "border-[#f97316] bg-[#ffedd5]/90 text-[#9a3412]" : "border-[#475569] bg-white/80 text-[#475569]"} ${over === s.id ? "scale-110" : ""}`}>{slotNumber(s)}</div>
                    )}
                    {s.showLabel && !here.length && <span className="pointer-events-none absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap rounded bg-white/80 px-1 text-[10px] font-bold text-[#334155]">{s.label}</span>}
                </div>
            );
        }
        return (
            <div key={s.id} {...common} className={`rounded-2xl border-2 p-2 text-[#0f172a] ${glow ? "border-[#f97316] bg-[#fff7ed]" : "border-[#cbd5e1] bg-white/60"} ${over === s.id ? "ring-4 ring-[#fdba74]" : ""}`}>
                <p className="mb-1 text-sm font-extrabold">{s.label}</p>
                <div className="flex min-h-[2.75rem] flex-wrap gap-2 rounded-xl border-2 border-dashed border-[#cbd5e1] p-1">{here.map((i) => chip(i, false))}</div>
            </div>
        );
    }

    const ghost = drag?.moved ? itemOf(drag.id) : null;
    return (
        <div className="flex flex-col gap-3">
            {inScene ? (
                <div className="relative mx-auto w-full max-w-md overflow-visible rounded-3xl border-4 border-[#1e293b] bg-[#f0f9ff]" style={{ aspectRatio: `${SCENES[level.scene].w} / ${SCENES[level.scene].h}` }}>
                    <svg viewBox={sceneBox(level.scene)} className="absolute inset-0 h-full w-full" role="img" aria-label={level.title}>
                        <SceneArt scene={level.scene} filled={filledIds} trunkDone={level.id === "bones-limbs"} />
                    </svg>
                    {level.slots.map(slotView)}
                </div>
            ) : (
                <div className={`grid gap-2 ${level.slots.length > 3 ? "sm:grid-cols-2" : ""}`}>{level.slots.map(slotView)}</div>
            )}
            <div data-tray className="flex min-h-[3.5rem] flex-wrap items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#94a3b8] bg-[#f8fafc] p-2">
                {trayItems.length ? trayItems.map((i) => chip(i, false)) : <p className="text-sm font-semibold text-[#475569]">All placed. Drag one here to take it back.</p>}
            </div>
            <p className="text-center text-xs text-[#475569]">Drag an item to its place. Or tap an item, then tap the place.</p>
            {ghost && (
                <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 border-[#f97316] bg-white px-3 py-1.5 text-sm font-bold text-[#0f172a] shadow-lg" style={{ left: drag!.x, top: drag!.y }}>
                    {ghost.icon} {ghost.label}
                </div>
            )}
        </div>
    );
}
