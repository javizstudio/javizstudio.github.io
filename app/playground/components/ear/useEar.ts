"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Ev } from "../../ear-trainer/events";
import { EMPTY_PROGRESS, SAVE_KEY, normalizeProgress, type Progress } from "../../ear-trainer/progress";
import { freqOf } from "../../ear-trainer/theory";

/** Progress saved in this browser. `loaded` is false until it has been read, so nothing is overwritten too early. */
export function useEarProgress() {
    const [progress, setProgress] = useState<Progress>(EMPTY_PROGRESS);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => {
            try {
                const raw = localStorage.getItem(SAVE_KEY);
                if (raw) setProgress(normalizeProgress(JSON.parse(raw)));
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);

    useEffect(() => {
        if (loaded) {
            try {
                localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
            } catch {
                /* storage may be full or blocked */
            }
        }
    }, [progress, loaded]);

    return { progress, setProgress, loaded };
}

export type Sound = {
    /** Play a list of timed events. Stops whatever was playing. */
    play: (events: Ev[]) => void;
    /** One note right now (for pressing keys). */
    note: (midi: number) => void;
    stop: () => void;
};

// A piano-like tone: six sine harmonics. The higher ones fade faster, as on a real string.
const PARTIALS = [1, 0.55, 0.32, 0.2, 0.12, 0.07];

/** Web Audio sound. The audio context is made on the first call, which always comes from a tap or a key press. */
export function useEarSound(muted: boolean, volume: number): Sound {
    const ctxRef = useRef<AudioContext | null>(null);
    const masterRef = useRef<GainNode | null>(null);
    const groupRef = useRef<GainNode | null>(null);
    const mutedRef = useRef(muted);
    const volumeRef = useRef(volume);

    useEffect(() => {
        mutedRef.current = muted;
        volumeRef.current = volume;
        const ctx = ctxRef.current;
        const master = masterRef.current;
        if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.02);
        if (muted) groupRef.current?.gain.setTargetAtTime(0, ctx?.currentTime ?? 0, 0.02);
    }, [muted, volume]);

    const context = useCallback(() => {
        if (ctxRef.current) {
            void ctxRef.current.resume();
            return ctxRef.current;
        }
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return null;
        const ctx = new Ctx();
        const master = ctx.createGain();
        master.gain.value = mutedRef.current ? 0 : volumeRef.current;
        const comp = ctx.createDynamicsCompressor();
        master.connect(comp).connect(ctx.destination);
        ctxRef.current = ctx;
        masterRef.current = master;
        void ctx.resume();
        return ctx;
    }, []);

    const stop = useCallback(() => {
        const ctx = ctxRef.current;
        const g = groupRef.current;
        if (ctx && g) {
            g.gain.cancelScheduledValues(ctx.currentTime);
            g.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
            setTimeout(() => g.disconnect(), 400);
        }
        groupRef.current = null;
    }, []);

    const play = useCallback(
        (events: Ev[]) => {
            if (mutedRef.current) return;
            const ctx = context();
            const master = masterRef.current;
            if (!ctx || !master) return;
            stop();
            const group = ctx.createGain();
            group.gain.value = 1;
            group.connect(master);
            groupRef.current = group;
            const t0 = ctx.currentTime + 0.06;
            for (const ev of events) {
                const t = t0 + ev.t;
                if (ev.kind === "click" || ev.kind === "tick") {
                    const osc = ctx.createOscillator();
                    const g = ctx.createGain();
                    osc.type = "triangle";
                    osc.frequency.value = ev.kind === "tick" ? (ev.accent ? 900 : 700) : ev.accent ? 1500 : 1100;
                    const peak = ev.kind === "tick" ? 0.12 : 0.4;
                    g.gain.setValueAtTime(0.0001, t);
                    g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
                    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
                    osc.connect(g).connect(group);
                    osc.start(t);
                    osc.stop(t + 0.09);
                    continue;
                }
                const each = 0.32 / Math.sqrt(Math.max(1, ev.midis.length));
                for (const m of ev.midis) {
                    const f = freqOf(m);
                    // low notes ring longer than high notes
                    const ring = Math.min(3, Math.max(0.9, ev.dur * 0.9 + 1.1 - (m - 48) / 50));
                    PARTIALS.forEach((amp, k) => {
                        const harmonic = k + 1;
                        if (f * harmonic > 9000) return;
                        const osc = ctx.createOscillator();
                        const g = ctx.createGain();
                        osc.type = "sine";
                        osc.frequency.value = f * harmonic;
                        const peak = each * amp;
                        const end = t + ring / (1 + 0.5 * k);
                        g.gain.setValueAtTime(0.00001, t);
                        g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
                        // a soft body for the length of the note, then a short release
                        g.gain.exponentialRampToValueAtTime(peak * 0.35, t + Math.min(0.5, ev.dur * 0.5) / (1 + 0.3 * k));
                        g.gain.exponentialRampToValueAtTime(0.00001, end);
                        osc.connect(g).connect(group);
                        osc.start(t);
                        osc.stop(end + 0.05);
                    });
                }
            }
        },
        [context, stop],
    );

    const note = useCallback((midi: number) => play([{ t: 0, midis: [midi], dur: 0.9 }]), [play]);

    return { play, note, stop };
}
