// Nature Lab sounds. All made in code with the Web Audio API (no audio files).
// Sound only starts after a click or tap (call unlock() from a click or pointer handler).
// Quiet and short by default. The mute choice is saved in localStorage.

const MUTE_KEY = "nature-lab-sound-off";
let ctx: AudioContext | null = null;
let muted = false;
let seed = 12345;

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

const VOLUME = 0.1;

function rand() {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", vol = 1, endFreq?: number, wobble = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    if (wobble > 0) {
        // a fast wobble in pitch makes a croak or a trill
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = wobble;
        depth.gain.value = freq * 0.35;
        lfo.connect(depth).connect(o.frequency);
        lfo.start(t0);
        lfo.stop(t0 + dur + 0.02);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(VOLUME * vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
}

function noise(at: number, dur: number, freq: number, vol = 1, q = 0.8) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + at;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = rand() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(VOLUME * vol, t0 + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t0);
}

export const sfx = {
    /** a stage or card snaps into place */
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
    /** frog: two low croaks */
    croak() {
        tone(130, 0, 0.16, "sawtooth", 0.7, 90, 38);
        tone(150, 0.22, 0.2, "sawtooth", 0.7, 100, 38);
    },
    /** bird: three quick chirps */
    chirp() {
        for (let i = 0; i < 3; i++) tone(2300 + i * 150, i * 0.13, 0.08, "sine", 0.6, 3300 + i * 150);
    },
    /** rain: soft hiss with a few drips */
    rain(seconds = 1.4) {
        noise(0, seconds, 4500, 0.8, 0.5);
        for (let i = 0; i < 5; i++) tone(1200 + rand() * 900, 0.15 + i * (seconds / 6), 0.05, "sine", 0.3, 700);
    },
};
