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

const noise = (c: AudioContext, seconds: number) => {
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    return src;
};

/** A rising and falling whoosh for travelling through time */
export function whoosh(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    const t = c.currentTime;
    const src = noise(c, 0.9);
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(250, t);
    filter.frequency.exponentialRampToValueAtTime(2400, t + 0.45);
    filter.frequency.exponentialRampToValueAtTime(300, t + 0.9);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.4);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t);
    src.stop(t + 0.95);
}

/** A soft thud, like a rubber stamp */
export function thud(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.16);
    const g = c.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 0.22);
}

/** A bright two-note chime for a right answer */
export function chime(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    const t = c.currentTime;
    [880, 1320].forEach((f, i) => {
        const o = c.createOscillator();
        o.type = "triangle";
        o.frequency.value = f;
        const g = c.createGain();
        const s = t + i * 0.11;
        g.gain.setValueAtTime(0.0001, s);
        g.gain.exponentialRampToValueAtTime(0.1, s + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, s + 0.45);
        o.connect(g).connect(c.destination);
        o.start(s);
        o.stop(s + 0.5);
    });
}
