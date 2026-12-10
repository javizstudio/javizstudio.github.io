// Web Audio for Morse: a quiet sine tone, created only after a click or tap. No audio files.
import type { Seg } from "../../morse-code/morse";

export const TONE_HZ = 600;
const VOLUME = 0.12;
const RAMP = 0.005; // seconds, stops clicks at the start and end of a tone

let ctx: AudioContext | null = null;
let keyGain: GainNode | null = null;

export function getCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!ctx) {
        const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!C) return null;
        ctx = new C();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
}

/** Plays a pattern. Calls onLight(true/false) in time with the tone so a lamp can blink. Returns a cancel function. */
export function playSegs(segs: Seg[], opts: { sound: boolean; onLight: (on: boolean) => void; onDone: () => void }): () => void {
    const c = opts.sound ? getCtx() : null;
    const timers: number[] = [];
    const lead = 0.06; // seconds
    let osc: OscillatorNode | null = null;
    let gain: GainNode | null = null;
    if (c) {
        osc = c.createOscillator();
        osc.type = "sine";
        osc.frequency.value = TONE_HZ;
        gain = c.createGain();
        gain.gain.value = 0;
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start();
    }
    const t0 = c ? c.currentTime + lead : 0;
    let t = 0;
    for (const seg of segs) {
        if (seg.on) {
            const s = t / 1000;
            const e = (t + seg.ms) / 1000;
            if (gain && c) {
                const g = gain.gain;
                g.setValueAtTime(0, t0 + s);
                g.linearRampToValueAtTime(VOLUME, t0 + s + RAMP);
                g.setValueAtTime(VOLUME, t0 + Math.max(s + RAMP, e - RAMP));
                g.linearRampToValueAtTime(0, t0 + e);
            }
            timers.push(window.setTimeout(() => opts.onLight(true), t + lead * 1000));
            timers.push(window.setTimeout(() => opts.onLight(false), t + seg.ms + lead * 1000));
        }
        t += seg.ms;
    }
    timers.push(
        window.setTimeout(() => {
            osc?.stop();
            opts.onDone();
        }, t + lead * 1000 + 40),
    );
    return () => {
        timers.forEach((id) => window.clearTimeout(id));
        if (gain && c) {
            gain.gain.cancelScheduledValues(0);
            gain.gain.value = 0;
        }
        try {
            osc?.stop();
        } catch {
            /* already stopped */
        }
        opts.onLight(false);
    };
}

/** A held tone for the tap key: on while pressed, off when released. */
export function keyTone(on: boolean) {
    const c = getCtx();
    if (!c) return;
    if (!keyGain) {
        const osc = c.createOscillator();
        osc.type = "sine";
        osc.frequency.value = TONE_HZ;
        keyGain = c.createGain();
        keyGain.gain.value = 0;
        osc.connect(keyGain);
        keyGain.connect(c.destination);
        osc.start();
    }
    keyGain.gain.setTargetAtTime(on ? VOLUME : 0, c.currentTime, RAMP);
}
