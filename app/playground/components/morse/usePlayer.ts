"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { schedule, type Timing } from "../../morse-code/morse";
import { playSegs } from "./audio";

/** Plays a text as Morse. `lit` follows the tone so a lamp can blink. Call play() from a click or tap. */
export function useMorsePlayer(sound: boolean) {
    const [lit, setLit] = useState(false);
    const [playing, setPlaying] = useState(false);
    const cancelRef = useRef<(() => void) | null>(null);

    const stop = useCallback(() => {
        cancelRef.current?.();
        cancelRef.current = null;
        setPlaying(false);
    }, []);

    const play = useCallback(
        (text: string, t: Timing, onDone?: () => void) => {
            cancelRef.current?.();
            setPlaying(true);
            cancelRef.current = playSegs(schedule(text, t), {
                sound,
                onLight: setLit,
                onDone: () => {
                    cancelRef.current = null;
                    setPlaying(false);
                    onDone?.();
                },
            });
        },
        [sound],
    );

    useEffect(
        () => () => {
            cancelRef.current?.();
        },
        [],
    );

    return { lit, playing, play, stop };
}
