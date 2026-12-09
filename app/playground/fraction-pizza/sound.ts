// Sounds made with the Web Audio API (no audio files). Short and quiet. Only call after a click or tap.

export type Sfx = "slice" | "ding" | "chime" | "oops";

/** A note: pitch in Hz, start time in seconds, length in seconds, volume 0 to 1. */
export type Note = { hz: number; at: number; len: number; vol: number; wave: OscillatorType };

/** Notes for each sound (the knife sound is noise, see playSfx). */
export const NOTES: Record<Exclude<Sfx, "slice">, Note[]> = {
    ding: [{ hz: 1320, at: 0, len: 0.45, vol: 0.12, wave: "sine" }, { hz: 1980, at: 0, len: 0.3, vol: 0.05, wave: "sine" }],
    chime: [523, 659, 784, 1047].map((hz, i) => ({ hz, at: i * 0.11, len: 0.35, vol: 0.1, wave: "triangle" as OscillatorType })),
    oops: [{ hz: 220, at: 0, len: 0.18, vol: 0.09, wave: "triangle" }, { hz: 175, at: 0.15, len: 0.25, vol: 0.09, wave: "triangle" }],
};

export function playSfx(ctx: AudioContext, sfx: Sfx): void {
    void ctx.resume();
    const t0 = ctx.currentTime;
    if (sfx === "slice") {
        // a short "shhk": a burst of noise that fades fast, through a high-pass filter
        const len = Math.floor(ctx.sampleRate * 0.12);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.sin(i * 12.9898) * 43758.5453) % 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = "highpass";
        filter.frequency.setValueAtTime(1500, t0);
        filter.frequency.exponentialRampToValueAtTime(5000, t0 + 0.1);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.1, t0);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
        src.connect(filter).connect(g).connect(ctx.destination);
        src.start(t0);
        return;
    }
    for (const n of NOTES[sfx]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = n.wave;
        osc.frequency.value = n.hz;
        g.gain.setValueAtTime(0.0001, t0 + n.at);
        g.gain.exponentialRampToValueAtTime(n.vol, t0 + n.at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.len);
        osc.connect(g).connect(ctx.destination);
        osc.start(t0 + n.at);
        osc.stop(t0 + n.at + n.len + 0.05);
    }
}
