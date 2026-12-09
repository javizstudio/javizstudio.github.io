// Body Quest sounds. All made in code with the Web Audio API (no audio files).
// Sound only starts after a click or tap (call unlock() from a click handler).
// Quiet by default. The mute choice is saved in localStorage.

const MUTE_KEY = "body-quest-sound-off";
let ctx: AudioContext | null = null;
let muted = false;

export function loadMuted(): boolean {
    try {
        muted = localStorage.getItem(MUTE_KEY) === "1";
    } catch {
        muted = false;
    }
    return muted;
}

export function setMuted(m: boolean) {
    muted = m;
    try {
        localStorage.setItem(MUTE_KEY, m ? "1" : "0");
    } catch {
        /* ignore */
    }
}

export function isMuted() {
    return muted;
}

/** Call from a click or tap handler. Browsers block sound before that. */
export function unlock() {
    if (typeof window === "undefined") return;
    if (!ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume();
}

const VOLUME = 0.12;

function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", vol = 1, endFreq?: number) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(VOLUME * vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
}

function noise(at: number, dur: number, freqFrom: number, freqTo: number, vol = 1, q = 1) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + at;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(freqFrom, t0);
    f.frequency.exponentialRampToValueAtTime(freqTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(VOLUME * vol, t0 + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t0);
}

export const sfx = {
    /** a bone snaps into place */
    pop() {
        tone(520, 0, 0.09, "triangle", 1, 180);
    },
    /** success */
    chime() {
        tone(660, 0, 0.18, "sine", 0.9);
        tone(880, 0.1, 0.18, "sine", 0.9);
        tone(1320, 0.2, 0.35, "sine", 0.8);
    },
    /** not yet */
    nope() {
        tone(220, 0, 0.18, "triangle", 0.7, 160);
    },
    /** one heartbeat: lub-dub */
    thump() {
        tone(70, 0, 0.14, "sine", 2.2, 45);
        tone(60, 0.16, 0.12, "sine", 1.6, 40);
    },
    /** breathing: air in rises, air out falls */
    whoosh(breatheIn: boolean, seconds = 1.2) {
        if (breatheIn) noise(0, seconds, 300, 1800, 1.3, 0.6);
        else noise(0, seconds, 1800, 300, 1.3, 0.6);
    },
    /** chewing: a few short crunches */
    crunch() {
        for (let i = 0; i < 3; i++) noise(i * 0.11, 0.07, 2200 + i * 300, 900, 1.8, 2);
    },
    /** a small tick for taps */
    tick() {
        tone(900, 0, 0.04, "square", 0.4);
    },
};
