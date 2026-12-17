"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Level, State } from "../../nature-lab/nature";

export type BoardProps<K extends Level["kind"]> = {
    level: Extract<Level, { kind: K }>;
    state: Extract<State, { kind: K }>;
    setState: (s: Extract<State, { kind: K }>) => void;
    /** ids to show in red after a wrong check */
    marks: string[];
    win: boolean;
    /** boards with their own Go button call this when their run is over */
    onCheck: (s: State) => void;
    /** play a sound from a click or tap */
    sound: (name: "pop" | "croak" | "chirp" | "rain" | "chime" | "nope") => void;
};

/**
 * Drag and drop with pointer events (works with a finger too).
 * A short press is a "tap": the caller can use it to select a card, then tap a drop zone.
 * Drop zones are any elements with a data-drop="<zone id>" attribute.
 */
export function useDrag(onDrop: (itemId: string, zone: string | null) => void, onTap: (itemId: string) => void) {
    const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
    const start = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);

    const bind = (id: string) => ({
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
            if (e.button !== 0 && e.pointerType === "mouse") return;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            start.current = { id, x: e.clientX, y: e.clientY, moved: false };
        },
        onPointerMove: (e: PointerEvent<HTMLElement>) => {
            const s = start.current;
            if (!s) return;
            if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 8) return;
            s.moved = true;
            setDrag({ id, x: e.clientX, y: e.clientY });
        },
        onPointerUp: (e: PointerEvent<HTMLElement>) => {
            const s = start.current;
            start.current = null;
            setDrag(null);
            if (!s) return;
            if (!s.moved) {
                onTap(id);
                return;
            }
            const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-drop]");
            onDrop(id, el ? el.getAttribute("data-drop") : null);
        },
        onPointerCancel: () => {
            start.current = null;
            setDrag(null);
        },
        onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onTap(id);
            }
        },
    });
    return { drag, bind };
}

/** The card that follows the finger or mouse while dragging */
export function Ghost({ at, children }: { at: { x: number; y: number } | null; children: ReactNode }) {
    if (!at) return null;
    return (
        <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 border-[#f97316] bg-white/95 px-3 py-2 shadow-xl" style={{ left: at.x, top: at.y }}>
            {children}
        </div>
    );
}
