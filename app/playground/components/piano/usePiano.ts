"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { freq, type Stats } from "../../piano-notes/notes";

export type Progress = {
    /** Stars per note-reading level */
    stars: Record<string, number>;
    /** Stars per song lesson */
    songStars: Record<string, number>;
    stats: Stats;
    muted: boolean;
    labels: boolean;
};

const SAVE_KEY = "piano-notes-v1";
const EMPTY: Progress = { stars: {}, songStars: {}, stats: {}, muted: false, labels: false };

/** Progress saved in this browser. `loaded` is false until it has been read, so nothing is overwritten too early. */
export function useProgress() {
    const [progress, setProgress] = useState<Progress>(EMPTY);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Progress> | null;
                if (s) setProgress({ ...EMPTY, ...s });
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);

    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    return { progress, setProgress, loaded };
}

/** Piano-like tones and a metronome click, made with the Web Audio API. */
export function useSound(muted: boolean) {
    const audio = useRef<AudioContext | null>(null);

    const context = useCallback(() => {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return null;
        const ctx = (audio.current ??= new Ctx());
        void ctx.resume();
        return ctx;
    }, []);

    /** A soft piano-like tone: three sine partials with a quick decay. */
    const play = useCallback(
        (m: number, delayMs = 0, volume = 0.25) => {
            const ctx = muted ? null : context();
            if (!ctx) return;
            const t0 = ctx.currentTime + delayMs / 1000;
            const out = ctx.createGain();
            out.gain.setValueAtTime(0.0001, t0);
            out.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
            out.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
            out.connect(ctx.destination);
            [1, 2, 3].forEach((k, i) => {
                const osc = ctx.createOscillator();
                const g = ctx.createGain();
                osc.frequency.value = freq(m) * k;
                g.gain.value = [1, 0.4, 0.15][i];
                osc.connect(g).connect(out);
                osc.start(t0);
                osc.stop(t0 + 1.5);
            });
        },
        [muted, context],
    );

    /** A short tick. The first beat of a bar is higher. */
    const click = useCallback(
        (accent: boolean) => {
            const ctx = muted ? null : context();
            if (!ctx) return;
            const t0 = ctx.currentTime;
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = "square";
            osc.frequency.value = accent ? 1500 : 1000;
            g.gain.setValueAtTime(0.06, t0);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
            osc.connect(g).connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + 0.06);
        },
        [muted, context],
    );

    return { play, click };
}
