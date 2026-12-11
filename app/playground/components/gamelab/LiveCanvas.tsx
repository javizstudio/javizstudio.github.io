"use client";

import { useEffect, useRef } from "react";
import { LiveRunner, keyName } from "../../game-engine-lab/live";

const PAD: Array<[string, string, string]> = [
    ["LEFT", "◀", "Left arrow"],
    ["RIGHT", "▶", "Right arrow"],
    ["UP", "▲", "Up arrow"],
    ["DOWN", "▼", "Down arrow"],
    ["SPACE", "␣", "Space"],
];

/** The teaching copy of Phaser, playing your game on a canvas. Click the canvas, then use the keyboard. */
export default function LiveCanvas({ source, runId, overrides, onError }: { source: string; runId: number; overrides: Record<string, string>; onError: (message: string) => void }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const runner = useRef<LiveRunner | null>(null);
    const art = JSON.stringify(overrides);

    useEffect(() => {
        const c = canvas.current;
        if (!c || !source) return;
        const r = new LiveRunner(c, source, JSON.parse(art) as Record<string, string>, (e) => onError(`${e.where}: ${e.message}${e.line ? ` (line ${e.line})` : ""}`));
        runner.current = r;
        r.start();
        return () => {
            r.stop();
            runner.current = null;
        };
    }, [source, runId, art, onError]);

    const onKey = (e: React.KeyboardEvent, down: boolean) => {
        const k = keyName(e.code);
        if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        runner.current?.key(k, down);
    };

    return (
        <div>
            <canvas
                ref={canvas}
                width={480}
                height={320}
                tabIndex={0}
                aria-label="Your game. Click it, then use the arrow keys and space."
                className="aspect-[3/2] w-full touch-none rounded-2xl border-4 border-[#1e293b] bg-[#0f172a] outline-none focus:border-[#4ade80]"
                onKeyDown={(e) => onKey(e, true)}
                onKeyUp={(e) => onKey(e, false)}
                onBlur={() => runner.current?.releaseAll()}
                onPointerDown={(e) => {
                    e.currentTarget.focus();
                    runner.current?.pointer("down", e.clientX, e.clientY);
                }}
                onPointerUp={(e) => runner.current?.pointer("up", e.clientX, e.clientY)}
                onPointerMove={(e) => runner.current?.pointer("move", e.clientX, e.clientY)}
            />
            <div className="mt-2 flex items-center justify-center gap-1.5" aria-label="Touch buttons for the keys">
                {PAD.map(([k, label, name]) => (
                    <button
                        key={k}
                        type="button"
                        aria-label={name}
                        className="h-10 w-12 touch-none select-none rounded-xl border-2 border-border bg-card text-lg font-bold active:bg-accent"
                        onPointerDown={(e) => {
                            e.currentTarget.setPointerCapture(e.pointerId);
                            runner.current?.key(k, true);
                        }}
                        onPointerUp={() => runner.current?.key(k, false)}
                        onPointerCancel={() => runner.current?.key(k, false)}
                    >
                        {label}
                    </button>
                ))}
            </div>
        </div>
    );
}
