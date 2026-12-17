// Poker School: tiny sounds made with the Web Audio API (no audio files).
// Nothing plays until the player clicks or taps something, because browsers block autoplay.
// The sound is quiet and short by default, and the 🔊/🔇 switch is saved in localStorage.

const KEY = "poker-school-sound-v1";
let ctx: AudioContext | null = null;
let enabled = true;
let loaded = false;

export function loadSoundSetting(): boolean {
    if (!loaded && typeof localStorage !== "undefined") {
        loaded = true;
        try {
            enabled = localStorage.getItem(KEY) !== "off";
        } catch {
            /* ignore */
        }
    }
    return enabled;
}

export function setSoundEnabled(on: boolean) {
    enabled = on;
    loaded = true;
    try {
        localStorage.setItem(KEY, on ? "on" : "off");
    } catch {
        /* ignore */
    }
}

function audio(): AudioContext | null {
    if (!enabled || typeof window === "undefined") return null;
    if (!ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
}

const VOLUME = 0.12;

function tone(c: AudioContext, freq: number, start: number, length: number, peak: number, type: OscillatorType = "sine") {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak * VOLUME, start + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, start + length);
    o.connect(g).connect(c.destination);
    o.start(start);
    o.stop(start + length + 0.02);
}

function noise(c: AudioContext, start: number, length: number, peak: number, freq: number) {
    const n = Math.max(1, Math.floor(c.sampleRate * length));
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = peak * VOLUME;
    src.connect(f).connect(g).connect(c.destination);
    src.start(start);
}

/** A short chip click, two taps */
export function chipSound() {
    const c = audio();
    if (!c) return;
    const t = c.currentTime;
    tone(c, 2300, t, 0.05, 0.8, "triangle");
    tone(c, 1900, t + 0.06, 0.05, 0.6, "triangle");
    noise(c, t, 0.03, 0.5, 4000);
}

/** A card flip: a quick swish */
export function flipSound() {
    const c = audio();
    if (!c) return;
    noise(c, c.currentTime, 0.09, 0.9, 1800);
}

/** A soft chime for a right answer or a won pot */
export function chimeSound() {
    const c = audio();
    if (!c) return;
    const t = c.currentTime;
    tone(c, 880, t, 0.35, 0.7);
    tone(c, 1318.5, t + 0.1, 0.45, 0.6);
}

/** A low soft note for a wrong answer */
export function softNoSound() {
    const c = audio();
    if (!c) return;
    tone(c, 220, c.currentTime, 0.25, 0.6, "sine");
}
