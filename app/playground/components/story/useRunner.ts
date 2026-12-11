"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Program } from "../../story-studio/blocks";
import { FPS, MAX_FRAMES, Runtime, type Run, type Snap, type SpriteSetup } from "../../story-studio/runtime";
import { playSound, unlockAudio } from "../../story-studio/sound";
import { initialSnap } from "./Stage";

export type Phase = "edit" | "running" | "won" | "ended";
const NO_BLOCKS: Set<string> = new Set();
const KEY_OF: Record<string, string> = { ArrowRight: "right", ArrowLeft: "left", ArrowUp: "up", ArrowDown: "down", " ": "space", d: "right", a: "left", w: "up", s: "down" };

type Options = {
    setups: SpriteSetup[];
    program: Program;
    /** A goal. When it becomes true the run stops with a win. */
    check?: (run: Run) => boolean;
    onWin?: () => void;
    /** How long a run may last, in frames. */
    maxFrames?: number;
};

/** Runs a program live: a fixed 30 frames a second clock, taps, keys, sounds, and the goal check. */
export function useRunner({ setups, program, check, onWin, maxFrames = MAX_FRAMES }: Options) {
    const [phase, setPhase] = useState<Phase>("edit");
    const [live, setLive] = useState<Snap | null>(null);
    const [active, setActive] = useState<Set<string>>(NO_BLOCKS);
    const [why, setWhy] = useState<"" | "idle" | "time" | "loop">("");
    const rt = useRef<Runtime | null>(null);
    const latest = useRef({ setups, program, check, onWin, maxFrames });
    useEffect(() => {
        latest.current = { setups, program, check, onWin, maxFrames };
    });
    const initial = useMemo(() => initialSnap(setups), [setups]);

    const start = useCallback(() => {
        unlockAudio();
        const o = latest.current;
        rt.current = new Runtime(o.setups, o.program);
        setLive(null);
        setWhy("");
        setActive(NO_BLOCKS);
        setPhase("running");
    }, []);

    const stop = useCallback(() => {
        rt.current = null;
        setLive(null);
        setActive(NO_BLOCKS);
        setWhy("");
        setPhase("edit");
    }, []);

    const tap = useCallback((id: string) => {
        if (rt.current) rt.current.tap(id);
    }, []);
    const key = useCallback((k: string, down: boolean) => {
        if (!rt.current) return;
        if (down) rt.current.keyDown(k);
        else rt.current.keyUp(k);
    }, []);

    // the clock
    useEffect(() => {
        if (phase !== "running") return;
        let raf = 0;
        let last = -1;
        let acc = 0;
        let heard = 0;
        let idleFrames = 0;
        const frameMs = 1000 / FPS;
        const tick = (now: number) => {
            const r = rt.current;
            if (!r) return;
            if (last < 0) last = now;
            acc += Math.min(100, now - last);
            last = now;
            let finished: Phase | null = null;
            let reason: "" | "idle" | "time" | "loop" = "";
            while (acc >= frameMs && !finished) {
                acc -= frameMs;
                r.step();
                for (; heard < r.events.length; heard++) {
                    const e = r.events[heard];
                    if (e.k === "sound") playSound(e.s);
                }
                idleFrames = r.idle && !r.waitsForTaps ? idleFrames + 1 : 0;
                const o = latest.current;
                if (o.check && r.frame % 5 === 0 && o.check(r.run)) finished = "won";
                else if (r.stopped) {
                    finished = "ended";
                    reason = "loop";
                } else if (r.frame >= o.maxFrames) {
                    finished = "ended";
                    reason = "time";
                } else if (idleFrames > 20) {
                    finished = "ended";
                    reason = "idle";
                }
            }
            const o = latest.current;
            if (!finished && o.check && r.frame > 0 && o.check(r.run)) finished = "won";
            setLive(r.snaps[r.snaps.length - 1] ?? null);
            setActive(r.activeBlocks());
            if (finished) {
                setWhy(reason);
                setPhase(finished);
                if (finished === "won") o.onWin?.();
                return;
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [phase]);

    // arrow keys and letters steer while a run is going
    useEffect(() => {
        if (phase !== "running") return;
        const handle = (down: boolean) => (e: KeyboardEvent) => {
            const k = KEY_OF[e.key];
            if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
            const t = e.target as HTMLElement | null;
            if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
            e.preventDefault();
            key(k, down);
        };
        const dn = handle(true);
        const up = handle(false);
        window.addEventListener("keydown", dn);
        window.addEventListener("keyup", up);
        return () => {
            window.removeEventListener("keydown", dn);
            window.removeEventListener("keyup", up);
        };
    }, [phase, key]);

    const snap = phase === "edit" || !live ? initial : live;
    return { phase, snap, active: phase === "edit" ? NO_BLOCKS : active, why, start, stop, tap, key };
}
