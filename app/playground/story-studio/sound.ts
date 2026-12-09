// Story Studio sounds. Made in code with the Web Audio API, no audio files.
// The audio context is only created after the player taps something (browsers block autoplay).
// Everything is short and quiet.

let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundOn(on: boolean) {
    enabled = on;
}

/** Call from a click or tap handler. Creates and wakes the audio context. */
export function unlockAudio() {
    if (typeof window === "undefined" || !enabled) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!ctx) ctx = new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
}

type Wave = OscillatorType;

function tone(freq: number, dur: number, opts: { type?: Wave; vol?: number; at?: number; to?: number } = {}) {
    if (!ctx || !enabled) return;
    const t0 = ctx.currentTime + (opts.at ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? "sine";
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    const v = opts.vol ?? 0.08;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(v, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
}

/** A short burst of noise, for the drum. */
function noise(dur: number, vol: number, at = 0) {
    if (!ctx || !enabled) return;
    const t0 = ctx.currentTime + at;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (((i * 7919) % 2003) / 1001 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buf;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(gain).connect(ctx.destination);
    src.start(t0);
}

export const sfx = {
    /** A block clicks into place. */
    click() {
        tone(900, 0.05, { type: "square", vol: 0.03 });
    },
    /** A block is taken away. */
    trash() {
        tone(500, 0.08, { type: "triangle", vol: 0.05, to: 250 });
    },
    /** The block lane is full or a drop was refused. */
    nope() {
        tone(200, 0.1, { type: "square", vol: 0.04 });
        tone(160, 0.12, { type: "square", vol: 0.04, at: 0.1 });
    },
    /** Level done. */
    jingle() {
        [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => tone(f, i === 5 ? 0.5 : 0.18, { vol: 0.08, at: i * 0.14, type: "triangle" }));
    },
};

/** The five sounds a sprite can play. */
export function playSound(name: string) {
    switch (name) {
        case "meow":
            tone(520, 0.12, { type: "triangle", vol: 0.09, to: 900 });
            tone(900, 0.28, { type: "triangle", vol: 0.08, at: 0.12, to: 420 });
            tone(1800, 0.3, { type: "sine", vol: 0.015, at: 0.1, to: 900 });
            break;
        case "beep":
            tone(880, 0.16, { type: "square", vol: 0.04 });
            break;
        case "pop":
            tone(700, 0.09, { type: "sine", vol: 0.1, to: 180 });
            break;
        case "drum":
            tone(160, 0.2, { type: "sine", vol: 0.15, to: 50 });
            noise(0.08, 0.05);
            break;
        case "magic":
            [1046.5, 1318.5, 1568, 2093, 2637].forEach((f, i) => tone(f, 0.3, { vol: 0.05, at: i * 0.07, type: "sine" }));
            break;
        default:
            break;
    }
}
