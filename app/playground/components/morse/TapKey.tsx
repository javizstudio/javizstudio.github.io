"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { keyBackspace, keyClear, keyIdle, keyPress, keyWpm, startKey, type KeyState } from "../../morse-code/key";
import { keyTone } from "./audio";

/**
 * A tap key. Press and hold the big button or the space bar. Short press = dot, long press = dash.
 * The decoder learns your speed as you go.
 */
export default function TapKey({ startWpm, sound, onText, height = "h-40" }: { startWpm: number; sound: boolean; onText?: (text: string) => void; height?: string }) {
    const state = useRef<KeyState>(startKey(startWpm));
    const [view, setView] = useState<KeyState>(() => startKey(startWpm));
    const [down, setDown] = useState(false);
    const downAt = useRef<number | null>(null);
    const upAt = useRef<number | null>(null);
    const timer = useRef<number[]>([]);
    const soundRef = useRef(sound);
    useEffect(() => {
        soundRef.current = sound;
    }, [sound]);

    const apply = useCallback(
        (fn: (s: KeyState) => KeyState) => {
            state.current = fn(state.current);
            setView(state.current);
            onText?.(state.current.text);
        },
        [onText],
    );

    const clearTimers = () => {
        timer.current.forEach((t) => window.clearTimeout(t));
        timer.current = [];
    };

    const press = useCallback(() => {
        if (downAt.current !== null) return;
        const now = performance.now();
        clearTimers();
        if (upAt.current !== null) {
            const gap = now - upAt.current;
            apply((s) => keyIdle(s, gap));
        }
        downAt.current = now;
        setDown(true);
        if (soundRef.current) keyTone(true);
    }, [apply]);

    const release = useCallback(() => {
        if (downAt.current === null) return;
        const now = performance.now();
        const dur = now - downAt.current;
        downAt.current = null;
        upAt.current = now;
        setDown(false);
        keyTone(false);
        apply((s) => keyPress(s, dur));
        // when you stop, finish the letter after about 2.5 units and the word after about 5.5
        timer.current.push(window.setTimeout(() => apply((s) => keyIdle(s, s.unit * 2.5)), state.current.unit * 2.5));
        timer.current.push(window.setTimeout(() => apply((s) => keyIdle(s, s.unit * 5.5)), state.current.unit * 5.5));
    }, [apply]);

    useEffect(() => {
        const typing = (e: Event) => {
            const t = e.target as HTMLElement | null;
            return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
        };
        const onDown = (e: KeyboardEvent) => {
            if (e.code !== "Space" || typing(e)) return;
            e.preventDefault();
            if (!e.repeat) press();
        };
        const onUp = (e: KeyboardEvent) => {
            if (e.code !== "Space" || typing(e)) return;
            e.preventDefault();
            release();
        };
        window.addEventListener("keydown", onDown);
        window.addEventListener("keyup", onUp);
        return () => {
            window.removeEventListener("keydown", onDown);
            window.removeEventListener("keyup", onUp);
            timer.current.forEach((t) => window.clearTimeout(t));
            keyTone(false);
        };
    }, [press, release]);

    return (
        <div className="flex flex-col gap-3">
            <button
                type="button"
                aria-label="Tap key. Press and hold. Space bar also works."
                aria-pressed={down}
                onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    press();
                }}
                onPointerUp={release}
                onPointerCancel={release}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                    if (e.code === "Space") e.preventDefault();
                }}
                className={`${height} w-full touch-none select-none rounded-3xl border-4 text-xl font-extrabold transition-colors ${down ? "border-[#fbbf24] bg-[#f59e0b] text-[#1c1917]" : "border-[#334155] bg-[#1e293b] text-[#e2e8f0]"}`}
            >
                {down ? "●" : "Press and hold (or space bar)"}
            </button>
            <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-lg bg-[#0f172a] px-3 py-1 font-mono text-lg tracking-widest text-[#fde68a]" aria-label="Signs so far">
                    {view.symbols ? [...view.symbols].map((c) => (c === "." ? "·" : "−")).join(" ") : "…"}
                </span>
                <span className="font-mono text-lg font-bold" aria-live="polite">
                    {view.text || <span className="opacity-40">your text appears here</span>}
                </span>
                <span className="ml-auto text-muted-foreground">
                    I think you send at <b>{Math.round(keyWpm(view))} wpm</b>
                </span>
                <button type="button" onClick={() => apply(keyBackspace)} className="rounded-lg border-2 border-border px-2 py-1 font-semibold hover:bg-accent">
                    ⌫
                </button>
                <button type="button" onClick={() => apply(keyClear)} className="rounded-lg border-2 border-border px-2 py-1 font-semibold hover:bg-accent">
                    Clear
                </button>
            </div>
        </div>
    );
}
