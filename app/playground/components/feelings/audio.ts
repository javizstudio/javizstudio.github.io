// Soft sounds made in code with the Web Audio API. No sound files.
// Nothing plays until a child taps something, and everything is quiet.

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

let ctx: AudioContext | null = null;
let breathOsc: OscillatorNode | null = null;
let breathGain: GainNode | null = null;

function context(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!ctx) {
        const Ctor = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
        if (!Ctor) return null;
        ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
}

function note(freq: number, start: number, length: number, volume: number, type: OscillatorType = "sine") {
    const c = context();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t = c.currentTime + start;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + length + 0.05);
}

/** A soft two-note chime. */
export function chime(on: boolean) {
    if (!on) return;
    note(659.25, 0, 0.7, 0.05);
    note(987.77, 0.12, 0.9, 0.04);
}

/** A tiny happy chime for a right answer. */
export function happyChime(on: boolean) {
    if (!on) return;
    note(523.25, 0, 0.5, 0.05);
    note(659.25, 0.1, 0.5, 0.045);
    note(783.99, 0.2, 0.8, 0.04);
}

/** A soft low note for "let's think again". Gentle, never a buzzer. */
export function softNote(on: boolean) {
    if (!on) return;
    note(329.63, 0, 0.6, 0.035);
}

/** A sticker pop. */
export function pop(on: boolean) {
    if (!on) return;
    const c = context();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = "sine";
    const t = c.currentTime;
    o.frequency.setValueAtTime(300, t);
    o.frequency.exponentialRampToValueAtTime(900, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 0.18);
}

/** Starts the breathing tone. Call breathTone() every frame to make it follow the guide. */
export function breathStart(on: boolean) {
    if (!on) return;
    const c = context();
    if (!c || breathOsc) return;
    breathOsc = c.createOscillator();
    breathGain = c.createGain();
    breathOsc.type = "sine";
    breathOsc.frequency.value = 180;
    breathGain.gain.value = 0.0001;
    breathOsc.connect(breathGain).connect(c.destination);
    breathOsc.start();
}

/** Low and quiet at the bottom of the breath, a little higher and louder at the top. */
export function breathTone(size: number) {
    const c = ctx;
    if (!c || !breathOsc || !breathGain) return;
    const t = c.currentTime;
    breathOsc.frequency.setTargetAtTime(180 + size * 90, t, 0.08);
    breathGain.gain.setTargetAtTime(0.012 + size * 0.03, t, 0.08);
}

export function breathStop() {
    const c = ctx;
    if (!c || !breathOsc || !breathGain) return;
    const o = breathOsc;
    const g = breathGain;
    breathOsc = null;
    breathGain = null;
    g.gain.setTargetAtTime(0.0001, c.currentTime, 0.1);
    o.stop(c.currentTime + 0.5);
}

/** Reads text aloud with the browser's own voice. No network. */
export function speak(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-GB";
    u.rate = 0.85;
    u.pitch = 1.1;
    window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
