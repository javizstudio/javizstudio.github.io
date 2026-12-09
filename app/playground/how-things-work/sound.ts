// Gentle sounds made with the Web Audio API. There are no audio files. The audio context is only made on the
// first call, and the page only calls this from a click or tap, because browsers block sound before that.
import type { SoundName } from "./types";

type Win = Window & { webkitAudioContext?: typeof AudioContext };
let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function context(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const Ctx = window.AudioContext ?? (window as Win).webkitAudioContext;
    if (!Ctx) return null;
    if (!ctx) {
        ctx = new Ctx();
        master = ctx.createGain();
        master.gain.value = 0.5;
        master.connect(ctx.destination);
    }
    void ctx.resume();
    return ctx;
}

function tone(c: AudioContext, type: OscillatorType, from: number, to: number, start: number, length: number, peak: number) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + length);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.03, length / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(g).connect(master!);
    osc.start(start);
    osc.stop(start + length + 0.05);
}

function noise(c: AudioContext, start: number, length: number, peak: number, filter: BiquadFilterType, from: number, to: number) {
    const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate);
    const data = buffer.getChannelData(0);
    // a fixed pattern of pseudo-random numbers is enough for a hiss
    let seed = 12345;
    for (let i = 0; i < data.length; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = seed / 2147483648 - 1;
    }
    const src = c.createBufferSource();
    src.buffer = buffer;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(from, start);
    f.frequency.exponentialRampToValueAtTime(to, start + length);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + length * 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, start + length);
    src.connect(f).connect(g).connect(master!);
    src.start(start);
}

/** Plays a short, quiet sound. Does nothing if sound is off. */
export function playSound(name: SoundName, enabled: boolean) {
    if (!enabled) return;
    const c = context();
    if (!c) return;
    const t = c.currentTime + 0.01;
    switch (name) {
        case "hum":
            tone(c, "sawtooth", 95, 100, t, 1.4, 0.04);
            tone(c, "sine", 190, 195, t, 1.4, 0.03);
            break;
        case "click":
            noise(c, t, 0.06, 0.2, "highpass", 2500, 4000);
            tone(c, "square", 1800, 900, t, 0.04, 0.05);
            break;
        case "beep":
            tone(c, "sine", 880, 880, t, 0.12, 0.08);
            tone(c, "sine", 1175, 1175, t + 0.16, 0.12, 0.08);
            break;
        case "whoosh":
            noise(c, t, 0.9, 0.18, "bandpass", 300, 2200);
            break;
        case "pop":
            tone(c, "sine", 520, 160, t, 0.12, 0.12);
            break;
        case "buzz":
            tone(c, "square", 120, 122, t, 0.7, 0.03);
            break;
        case "tick":
            tone(c, "sine", 1200, 1200, t, 0.05, 0.07);
            tone(c, "sine", 1200, 1200, t + 0.18, 0.05, 0.05);
            break;
        case "sizzle":
            noise(c, t, 1.0, 0.1, "highpass", 5000, 7000);
            break;
        case "chime":
            [523.25, 659.25, 783.99].forEach((hz, i) => tone(c, "triangle", hz, hz, t + i * 0.12, 0.35, 0.09));
            break;
        case "wrong":
            tone(c, "triangle", 220, 150, t, 0.25, 0.08);
            break;
    }
}
