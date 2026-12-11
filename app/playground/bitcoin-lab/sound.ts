// Bitcoin Lab sounds. All made in code with the Web Audio API (no audio files).
// Sound only starts after a click or tap (call unlock() from a click handler).
// Quiet by default. The mute choice is saved in localStorage.

const MUTE_KEY = "bitcoin-lab-sound-off";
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

export const isMuted = () => muted;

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

function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", vol = 1, endFreq?: number) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(VOLUME * vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
}

export const sfx = {
    /** a soft tick while mining (the caller limits how often) */
    tick() {
        tone(1400, 0, 0.025, "triangle", 0.25);
    },
    /** a block is found, or a mission is done */
    chime() {
        tone(660, 0, 0.16, "sine", 0.9);
        tone(880, 0.09, 0.16, "sine", 0.9);
        tone(1320, 0.18, 0.4, "sine", 0.8);
    },
    /** a transaction or block is rejected: a low thud */
    thud() {
        tone(120, 0, 0.2, "sine", 2, 50);
        tone(70, 0.02, 0.18, "triangle", 1.2, 40);
    },
    /** a small click for buttons */
    click() {
        tone(800, 0, 0.04, "triangle", 0.35);
    },
};
