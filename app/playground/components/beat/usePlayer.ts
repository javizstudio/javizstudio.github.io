"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BeatEngine } from "../../beat-maker/engine";
import { ROWS, type Grid } from "../../beat-maker/grid";

export type StepFn = (n: number, time: number, engine: BeatEngine) => void;

/** One sound engine for the whole game, a playhead for the screen, and play/stop. */
export function usePlayer(muted: boolean, master: number) {
    const engine = useRef<BeatEngine | null>(null);
    const settings = useRef<{ muted: boolean; master: number; gains: readonly number[] }>({ muted, master, gains: ROWS.map(() => 0.8) });
    const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
    const [step, setStep] = useState(-1);
    const [playing, setPlaying] = useState(false);

    /** The engine. Calling it from a tap or click is what lets the browser play sound. */
    const eng = useCallback(() => {
        if (!engine.current) engine.current = new BeatEngine();
        const e = engine.current;
        e.unlock();
        e.setSilent(settings.current.muted);
        e.setMaster(settings.current.master);
        e.setRowGains(settings.current.gains);
        return e;
    }, []);

    useEffect(() => {
        settings.current = { ...settings.current, muted, master };
        const e = engine.current;
        if (!e) return;
        e.setSilent(muted);
        e.setMaster(master);
    }, [muted, master]);

    /** How loud each row plays (after mute and solo). */
    const setGains = useCallback((gains: readonly number[]) => {
        settings.current = { ...settings.current, gains };
        engine.current?.setRowGains(gains);
    }, []);

    const clearTimers = useCallback(() => {
        timers.current.forEach(clearTimeout);
        timers.current.clear();
    }, []);

    const stop = useCallback(() => {
        engine.current?.stop();
        clearTimers();
        setStep(-1);
        setPlaying(false);
    }, [clearTimers]);

    const start = useCallback(
        (fn: StepFn, bpm: number, swing: number) => {
            const e = eng();
            clearTimers();
            e.start(
                (n, time) => {
                    fn(n, time, e);
                    // move the playhead when the sound is due
                    const id = setTimeout(() => {
                        timers.current.delete(id);
                        setStep(n % 16);
                    }, Math.max(0, (time - e.now) * 1000));
                    timers.current.add(id);
                },
                bpm,
                swing,
            );
            setPlaying(true);
        },
        [eng, clearTimers],
    );

    const setTempo = useCallback((bpm: number, swing: number) => engine.current?.setTempo(bpm, swing), []);

    useEffect(() => {
        const timerSet = timers.current;
        return () => {
            timerSet.forEach(clearTimeout);
            engine.current?.dispose();
            engine.current = null;
        };
    }, []);

    return { eng, start, stop, setTempo, setGains, step, playing };
}

export type Player = ReturnType<typeof usePlayer>;

/** A step handler that plays a grid. `get` returns the newest grid, so edits are heard straight away. */
export const gridPlayer =
    (get: () => Grid): StepFn =>
    (n, time, e) => {
        const g = get();
        const s = n % 16;
        g.forEach((row, ri) => {
            if (row[s]) e.voice(ri, time, s % 4 === 0 ? 1 : 0.85);
        });
    };
