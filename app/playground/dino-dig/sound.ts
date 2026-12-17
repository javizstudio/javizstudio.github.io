// Sounds made in code with the Web Audio API. No audio files.
// The audio context is only created after the player touches or clicks something, so browsers allow it.

export type SoundName = "scratch" | "tap" | "crack" | "found" | "roar" | "good" | "oops";

let ctx: AudioContext | null = null;
let lastScratch = 0;

function context(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
}

function tone(c: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, vol: number, slideTo?: number) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(c.destination);
    o.start(start);
    o.stop(start + dur + 0.05);
}

function noise(c: AudioContext, start: number, dur: number, vol: number, freq: number) {
    const n = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(c.destination);
    src.start(start);
}

/** Call from a click or pointer handler. Does nothing when `on` is false. */
export function play(name: SoundName, on: boolean) {
    if (!on) return;
    const c = context();
    if (!c) return;
    const t = c.currentTime;
    switch (name) {
        case "scratch": {
            if (t - lastScratch < 0.07) return;
            lastScratch = t;
            noise(c, t, 0.09, 0.06, 2600 + Math.random() * 800);
            break;
        }
        case "tap":
            tone(c, 180, t, 0.08, "square", 0.05, 90);
            noise(c, t, 0.05, 0.05, 900);
            break;
        case "crack":
            tone(c, 520, t, 0.12, "sawtooth", 0.05, 200);
            tone(c, 330, t + 0.12, 0.16, "sawtooth", 0.05, 120);
            break;
        case "found":
            [660, 880, 1100, 1320].forEach((f, i) => tone(c, f, t + i * 0.08, 0.25, "sine", 0.06));
            break;
        case "good":
            tone(c, 523, t, 0.12, "triangle", 0.06);
            tone(c, 784, t + 0.1, 0.2, "triangle", 0.06);
            break;
        case "oops":
            tone(c, 220, t, 0.18, "triangle", 0.05, 160);
            break;
        case "roar": {
            // a gentle, low rumble that swells and fades
            const o = c.createOscillator();
            const o2 = c.createOscillator();
            const f = c.createBiquadFilter();
            const g = c.createGain();
            o.type = "sawtooth";
            o2.type = "triangle";
            o.frequency.setValueAtTime(70, t);
            o.frequency.linearRampToValueAtTime(110, t + 0.5);
            o.frequency.linearRampToValueAtTime(55, t + 1.4);
            o2.frequency.setValueAtTime(35, t);
            o2.frequency.linearRampToValueAtTime(55, t + 0.5);
            o2.frequency.linearRampToValueAtTime(28, t + 1.4);
            f.type = "lowpass";
            f.frequency.setValueAtTime(260, t);
            f.frequency.linearRampToValueAtTime(520, t + 0.5);
            f.frequency.linearRampToValueAtTime(180, t + 1.4);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.1, t + 0.45);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
            o.connect(f);
            o2.connect(f);
            f.connect(g).connect(c.destination);
            o.start(t);
            o2.start(t);
            o.stop(t + 1.6);
            o2.stop(t + 1.6);
            break;
        }
    }
}
