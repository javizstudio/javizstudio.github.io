// Small sounds made with the Web Audio API. No audio files.
// An AudioContext is only created inside a click or tap, because browsers block sound before that.
// All sounds are short and quiet.
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
}

function tone(freq: number, start: number, len: number, type: OscillatorType, gain: number, endFreq?: number) {
    const c = audio();
    if (!c) return;
    const t = c.currentTime + start;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + len + 0.02);
}

export type Sfx = "pop" | "chime" | "boop" | "whoosh";

export function play(name: Sfx, on: boolean) {
    if (!on) return;
    switch (name) {
        case "pop":
            tone(520, 0, 0.09, "sine", 0.12, 180);
            break;
        case "chime":
            tone(784, 0, 0.18, "triangle", 0.1);
            tone(1047, 0.12, 0.3, "triangle", 0.1);
            break;
        case "boop":
            tone(220, 0, 0.2, "sine", 0.1, 150);
            break;
        case "whoosh": {
            const c = audio();
            if (!c) return;
            const len = 1.1;
            const buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
            const d = buf.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / d.length);
            const src = c.createBufferSource();
            src.buffer = buf;
            const f = c.createBiquadFilter();
            f.type = "bandpass";
            f.Q.value = 1.2;
            f.frequency.setValueAtTime(500, c.currentTime);
            f.frequency.exponentialRampToValueAtTime(2600, c.currentTime + len);
            const g = c.createGain();
            g.gain.value = 0.09;
            src.connect(f).connect(g).connect(c.destination);
            src.start();
            break;
        }
    }
}
