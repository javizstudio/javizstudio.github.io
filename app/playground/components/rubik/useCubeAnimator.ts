"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { applyMove, applyMoves, parseSeq, type Cube } from "../../rubik-cube/cube";
import type { Anim } from "./CubeViews";

type Queued = { move: string; manual: boolean };
const ease = (p: number) => p * p * (3 - 2 * p);

/**
 * Holds the cube and plays moves one after the other with a quarter-turn animation.
 * `onMove` is called after each move lands. `manual` is true for moves the player made.
 */
export function useCubeAnimator(initial: Cube, onMove?: (move: string, cube: Cube, manual: boolean) => void) {
    const [cube, setCube] = useState<Cube>(initial);
    const [anim, setAnim] = useState<Anim | null>(null);
    const [busy, setBusy] = useState(false);
    const cubeRef = useRef<Cube>(initial);
    const queue = useRef<Queued[]>([]);
    const running = useRef(false);
    const raf = useRef(0);
    const callback = useRef(onMove);
    useEffect(() => {
        callback.current = onMove;
    });
    useEffect(() => () => cancelAnimationFrame(raf.current), []);

    const loop = useCallback(function next() {
        const item = queue.current.shift();
        if (!item) {
            running.current = false;
            setBusy(false);
            setAnim(null);
            return;
        }
        const crowded = queue.current.length >= 2;
        const duration = (crowded ? 70 : 170) * (item.move.includes("2") ? 1.4 : 1);
        const t0 = performance.now();
        const tick = (t: number) => {
            const p = Math.min(1, (t - t0) / duration);
            if (p < 1) {
                setAnim({ move: item.move, p: ease(p) });
                raf.current = requestAnimationFrame(tick);
                return;
            }
            const done = applyMove(cubeRef.current, item.move);
            cubeRef.current = done;
            setCube(done);
            setAnim(null);
            callback.current?.(item.move, done, item.manual);
            next();
        };
        raf.current = requestAnimationFrame(tick);
    }, []);

    /** Plays moves with animation, one after the other. */
    const play = useCallback(
        (moves: string | readonly string[], manual = false) => {
            for (const move of parseSeq(moves)) queue.current.push({ move, manual });
            if (!running.current && queue.current.length) {
                running.current = true;
                setBusy(true);
                loop();
            }
        },
        [loop],
    );

    /** Drops anything still playing and sets the cube straight away. */
    const reset = useCallback((next: Cube) => {
        cancelAnimationFrame(raf.current);
        queue.current = [];
        running.current = false;
        cubeRef.current = next;
        setCube(next);
        setAnim(null);
        setBusy(false);
    }, []);

    const jump = useCallback(
        (moves: string | readonly string[]) => {
            reset(applyMoves(cubeRef.current, moves));
        },
        [reset],
    );

    return { cube, anim, busy, play, reset, jump };
}
