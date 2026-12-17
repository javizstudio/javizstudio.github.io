// Tiny sounds made with the Web Audio API. Nothing is played until the player taps something,
// and every sound is short and quiet. `on` is the player's 🔊 / 🔇 choice.

let ctx: AudioContext | null = null;

const audio = () => {
    if (typeof window === "undefined") return null;
    if (!ctx) {
        const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!C) return null;
        ctx = new C();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
};

const tone = (c: AudioContext, freq: number, start: number, length: number, type: OscillatorType, peak: number) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + length);
    o.connect(g).connect(c.destination);
    o.start(start);
    o.stop(start + length + 0.05);
};

/** Two soft rising notes: right! */
export function chime(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    const t = c.currentTime;
    tone(c, 523.25, t, 0.25, "sine", 0.12);
    tone(c, 783.99, t + 0.12, 0.35, "sine", 0.12);
}

/** A low, short thump: not that one. */
export function thud(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 0.25);
}

/** A little scrape and pop when you dig up a fossil */
export function dig(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    const t = c.currentTime;
    tone(c, 330, t, 0.08, "triangle", 0.08);
    tone(c, 440, t + 0.07, 0.08, "triangle", 0.08);
    tone(c, 660, t + 0.14, 0.18, "sine", 0.1);
}

/** Three notes up: level done */
export function fanfare(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    const t = c.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, f, t + i * 0.12, 0.3, "triangle", 0.1));
}
