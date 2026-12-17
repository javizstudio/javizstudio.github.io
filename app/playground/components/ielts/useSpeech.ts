"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Part } from "../../ielts/vocab";

/**
 * Speaking with the browser's own voices (no audio files). Two speakers use two different voices when the device
 * has them, and one voice at a different pitch when it does not.
 */
export function useSpeech(preferred: string) {
    const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
    const [speaking, setSpeaking] = useState(false);
    const token = useRef(0);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        const synth = window.speechSynthesis;
        if (!synth) return;
        const load = () => setVoices(synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en")));
        load();
        synth.addEventListener("voiceschanged", load);
        return () => {
            synth.removeEventListener("voiceschanged", load);
            synth.cancel();
            if (timer.current) clearTimeout(timer.current);
        };
    }, []);

    const stop = useCallback(() => {
        token.current++;
        if (timer.current) clearTimeout(timer.current);
        window.speechSynthesis?.cancel();
        setSpeaking(false);
    }, []);

    const speak = useCallback(
        (parts: Part[], rate: number, onEnd?: () => void) => {
            const synth = window.speechSynthesis;
            if (!synth) return;
            stop();
            const mine = token.current;
            const british = voices.filter((v) => /^en[-_](GB|AU|IE|NZ)/i.test(v.lang));
            const first = voices.find((v) => v.name === preferred) ?? british[0] ?? voices[0];
            const second = voices.find((v) => v !== first && (v.lang === first?.lang || /^en[-_](GB|AU)/i.test(v.lang))) ?? voices.find((v) => v !== first);
            setSpeaking(true);
            let i = 0;
            const next = () => {
                if (token.current !== mine) return;
                if (i >= parts.length) {
                    setSpeaking(false);
                    onEnd?.();
                    return;
                }
                const p = parts[i++];
                const u = new SpeechSynthesisUtterance(p.text);
                const v = p.voice === 0 ? first : (second ?? first);
                if (v) {
                    u.voice = v;
                    u.lang = v.lang;
                } else u.lang = "en-GB";
                u.rate = rate;
                u.pitch = p.voice === 1 && !second ? 1.35 : 1;
                u.onend = () => {
                    timer.current = setTimeout(next, parts.length > 1 ? 450 : 0);
                };
                u.onerror = () => {
                    if (token.current === mine) {
                        setSpeaking(false);
                    }
                };
                synth.speak(u);
            };
            next();
        },
        [voices, preferred, stop],
    );

    const supported = typeof window !== "undefined" && "speechSynthesis" in window;
    return { voices, speaking, speak, stop, supported };
}
