"use client";

import { useEffect, useState } from "react";
import { goTo, startPlayer, tick, toggle } from "../../inventors/anim";
import type { Story } from "../../inventors/types";
import { SCENES } from "./scenes";

/** The "how it works" animation with play, pause, back and next. Remount it (key) for each story. */
export default function AnimPlayer({ story }: { story: Story }) {
    const n = story.steps.length;
    const [player, setPlayer] = useState(() => startPlayer(false));
    const Scene = SCENES[story.id];

    // Start playing after the first paint, unless the child's device asks for less motion.
    useEffect(() => {
        const id = setTimeout(() => {
            if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlayer((p) => ({ ...p, playing: true }));
        }, 0);
        return () => clearTimeout(id);
    }, []);

    useEffect(() => {
        if (!player.playing) return;
        let last: number | null = null;
        let id = 0;
        const frame = (now: number) => {
            const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
            last = now;
            setPlayer((p) => tick(p, dt, n));
            id = requestAnimationFrame(frame);
        };
        id = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(id);
    }, [player.playing, n]);

    const playLabel = player.done ? "↻ Play again" : player.playing ? "⏸ Pause" : "▶ Play";
    return (
        <div>
            <div className="overflow-hidden rounded-2xl border-2 border-border bg-card">
                <Scene step={player.step} t={player.t} />
            </div>
            <p className="mt-3 text-sm font-bold text-muted-foreground" aria-live="polite">
                Step {player.step + 1} of {n}
            </p>
            <p className="mt-1 min-h-[3.5rem] text-xl font-semibold leading-snug">{story.steps[player.step]}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setPlayer((p) => goTo(p, p.step - 1, n))} disabled={player.step === 0} className="rounded-full border-2 border-border bg-card px-4 py-2 text-base font-bold hover:bg-accent disabled:opacity-40">
                    ◀ Back
                </button>
                <button type="button" onClick={() => setPlayer((p) => toggle(p))} className="btn-chunky btn-chunky-primary px-5 py-2 text-base">
                    {playLabel}
                </button>
                <button type="button" onClick={() => setPlayer((p) => goTo(p, p.step + 1, n))} disabled={player.step === n - 1} className="rounded-full border-2 border-border bg-card px-4 py-2 text-base font-bold hover:bg-accent disabled:opacity-40">
                    Next ▶
                </button>
                <div className="ml-auto flex gap-1.5" role="group" aria-label="Pick a step">
                    {story.steps.map((_, i) => (
                        <button key={i} type="button" aria-label={`Go to step ${i + 1}`} aria-current={i === player.step} onClick={() => setPlayer((p) => goTo(p, i, n))} className={`h-4 w-4 rounded-full border-2 border-border ${i === player.step ? "bg-primary" : "bg-card"}`} />
                    ))}
                </div>
            </div>
            {story.modelNote && <p className="mt-3 rounded-xl bg-accent px-3 py-2 text-sm text-muted-foreground">Good to know: {story.modelNote}</p>}
        </div>
    );
}
