// Spelling Bee sounds, made with the Web Audio API (no sound files). Short and quiet.
// A browser only lets sound start after a click or key press, so the audio context is made on the first call from an event.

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

function tone(freq: number, delay: number, length: number, type: OscillatorType, volume: number, slideTo?: number) {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + length);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
    osc.connect(gain).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + length + 0.02);
}

/** A short, low buzz for a wrong try */
export function buzz() {
    tone(140, 0, 0.22, "sawtooth", 0.05);
    tone(147, 0, 0.22, "sawtooth", 0.05);
}
/** A pop for each right letter; later letters pop a little higher. `delay` is in seconds. */
export function pop(index: number, delay = 0) {
    tone(380 + Math.min(index, 12) * 40, delay, 0.09, "sine", 0.09, 220 + Math.min(index, 12) * 25);
}
/** The hive chime for a right word: three happy notes */
export function chime(delay = 0) {
    [523.25, 659.25, 783.99].forEach((f, i) => tone(f, delay + i * 0.11, 0.35, "triangle", 0.07));
}
/** Call from a click so the browser allows sound later */
export function unlock() {
    audio();
}
