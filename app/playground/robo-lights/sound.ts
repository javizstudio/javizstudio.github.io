// Robo Lights sounds. Made in code with the Web Audio API, no audio files.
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

/** Pitch of the nth bulb that is lit in one run: it goes up a note each time (major scale). */
export function dingFreq(n: number): number {
    const scale = [0, 2, 4, 5, 7, 9, 11];
    const i = Math.max(0, n);
    const semis = scale[i % 7] + 12 * Math.floor(i / 7);
    return 659.25 * Math.pow(2, semis / 12);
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

export const sfx = {
    /** A block clicks into place. */
    click() {
        tone(900, 0.05, { type: "square", vol: 0.03 });
    },
    /** A block is taken away. */
    pop() {
        tone(500, 0.08, { type: "triangle", vol: 0.05, to: 250 });
    },
    /** The robot takes a step. */
    step() {
        tone(220, 0.12, { vol: 0.09, to: 330 });
    },
    /** The robot turns. */
    whoosh() {
        tone(700, 0.16, { type: "sawtooth", vol: 0.025, to: 1400 });
    },
    /** The robot jumps. */
    boing() {
        tone(260, 0.3, { type: "triangle", vol: 0.1, to: 620 });
        tone(620, 0.2, { type: "triangle", vol: 0.05, at: 0.3, to: 330 });
    },
    /** A bulb lights up. `n` counts the bulbs lit so far, the pitch goes up. */
    ding(n: number) {
        const f = dingFreq(n);
        tone(f, 0.45, { vol: 0.09 });
        tone(f * 2, 0.25, { vol: 0.03 });
    },
    /** A bulb switches off again. */
    off() {
        tone(400, 0.18, { vol: 0.06, to: 200 });
    },
    /** Light on a tile without a bulb. */
    dud() {
        tone(180, 0.08, { type: "triangle", vol: 0.05 });
    },
    /** The robot bumps and wobbles. */
    bump() {
        tone(150, 0.14, { type: "square", vol: 0.05, to: 90 });
        tone(300, 0.3, { type: "triangle", vol: 0.08, at: 0.14, to: 120 });
    },
    /** The block lane is full. */
    full() {
        tone(200, 0.1, { type: "square", vol: 0.04 });
        tone(160, 0.12, { type: "square", vol: 0.04, at: 0.1 });
    },
    /** Level done. */
    jingle() {
        [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => tone(f, i === 5 ? 0.5 : 0.18, { vol: 0.08, at: i * 0.14, type: "triangle" }));
    },
};
