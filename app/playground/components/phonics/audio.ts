"use client";

import { useCallback, useEffect, useRef } from "react";
import { speechText } from "../../phonics-friends/speech";

export type Tone = "pop" | "chime" | "boop" | "tap" | "fanfare";

const NOTES: Record<Tone, { hz: number; at: number; len: number; type: OscillatorType; gain: number }[]> = {
    pop: [{ hz: 520, at: 0, len: 0.12, type: "sine", gain: 0.12 }, { hz: 780, at: 0.05, len: 0.12, type: "sine", gain: 0.1 }],
    chime: [{ hz: 784, at: 0, len: 0.3, type: "triangle", gain: 0.12 }, { hz: 988, at: 0.12, len: 0.3, type: "triangle", gain: 0.12 }, { hz: 1319, at: 0.24, len: 0.45, type: "triangle", gain: 0.1 }],
    boop: [{ hz: 300, at: 0, len: 0.22, type: "sine", gain: 0.08 }, { hz: 250, at: 0.12, len: 0.25, type: "sine", gain: 0.07 }],
    tap: [{ hz: 440, at: 0, len: 0.08, type: "sine", gain: 0.07 }],
    fanfare: [
        { hz: 523, at: 0, len: 0.25, type: "triangle", gain: 0.12 },
        { hz: 659, at: 0.15, len: 0.25, type: "triangle", gain: 0.12 },
        { hz: 784, at: 0.3, len: 0.25, type: "triangle", gain: 0.12 },
        { hz: 1047, at: 0.45, len: 0.6, type: "triangle", gain: 0.12 },
    ],
};

/** Quiet sound effects (Web Audio, made in code) and the browser voice. Both are only started from taps. */
export function useAudio(soundOn: boolean, voiceOn: boolean) {
    const ctx = useRef<AudioContext | null>(null);

    useEffect(
        () => () => {
            if (typeof window !== "undefined") window.speechSynthesis?.cancel();
        },
        [],
    );

    const tone = useCallback(
        (kind: Tone) => {
            if (!soundOn) return;
            const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctx) return;
            const c = (ctx.current ??= new Ctx());
            void c.resume();
            for (const n of NOTES[kind]) {
                const t0 = c.currentTime + n.at;
                const osc = c.createOscillator();
                const g = c.createGain();
                osc.type = n.type;
                osc.frequency.value = n.hz;
                g.gain.setValueAtTime(0.0001, t0);
                g.gain.exponentialRampToValueAtTime(n.gain, t0 + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.len);
                osc.connect(g).connect(c.destination);
                osc.start(t0);
                osc.stop(t0 + n.len + 0.05);
            }
        },
        [soundOn],
    );

    /** Says whole words only. Anything that is not a known whole word is dropped (see speechText). */
    const speak = useCallback(
        (text: string, quiet = false) => {
            if (!voiceOn || typeof window === "undefined" || !("speechSynthesis" in window)) return;
            const safe = speechText(text);
            if (!safe) return;
            const synth = window.speechSynthesis;
            synth.cancel();
            const u = new SpeechSynthesisUtterance(safe);
            const voices = synth.getVoices();
            const voice = voices.find((v) => v.lang === "en-GB") ?? voices.find((v) => v.lang.startsWith("en"));
            if (voice) u.voice = voice;
            u.lang = voice?.lang ?? "en-GB";
            u.rate = 0.8;
            u.volume = quiet ? 0.55 : 1;
            synth.speak(u);
        },
        [voiceOn],
    );

    return { tone, speak };
}

export type AudioApi = ReturnType<typeof useAudio>;
