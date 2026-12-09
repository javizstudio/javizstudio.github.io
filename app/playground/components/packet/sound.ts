// Packet Quest sounds: tiny tones made with the Web Audio API. No audio files.
// The audio context is only created after a click or tap (browsers block autoplay). Short and quiet.

type Kind = "tcp" | "udp" | "arp" | "icmp";

let ctx: AudioContext | null = null;
let enabled = false;

const SAVE_KEY = "packet-quest-sound-v1";

export function loadSoundSetting(): boolean {
    try {
        return localStorage.getItem(SAVE_KEY) !== "off";
    } catch {
        return true;
    }
}

export function saveSoundSetting(on: boolean) {
    try {
        localStorage.setItem(SAVE_KEY, on ? "on" : "off");
    } catch {
        /* ignore */
    }
}

export function setSoundEnabled(on: boolean) {
    enabled = on;
}

/** Call from a click or tap handler. Creates the audio context the first time. */
export function unlockSound() {
    if (typeof window === "undefined") return;
    if (!ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume();
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, peak: number, slideTo?: number) {
    if (!ctx) return;
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
}

const play = (fn: () => void) => {
    if (!enabled || !ctx || ctx.state !== "running") return;
    fn();
};

/** A soft blip for one hop. TCP, UDP, ARP and ICMP each have their own pitch and shape. */
export function blip(kind: Kind) {
    play(() => {
        if (kind === "tcp") tone(523, 0, 0.09, "triangle", 0.05);
        else if (kind === "udp") tone(784, 0, 0.06, "sine", 0.045);
        else if (kind === "arp") tone(392, 0, 0.08, "sine", 0.04);
        else tone(659, 0, 0.07, "square", 0.02);
    });
}

/** A low thud when a packet is dropped or lost. */
export function thud() {
    play(() => tone(150, 0, 0.22, "sine", 0.09, 55));
}

/** A small chime when a mission is solved. */
export function chime() {
    play(() => {
        [523, 659, 784].forEach((f, i) => tone(f, i * 0.1, 0.25, "triangle", 0.06));
    });
}

/** A short low tick for a wrong answer. */
export function nope() {
    play(() => tone(220, 0, 0.12, "triangle", 0.04, 180));
}
