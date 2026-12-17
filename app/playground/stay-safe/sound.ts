// Sounds for Stay Safe, made with the Web Audio API. No audio files.
// Nothing starts until the child taps something, and everything is short and quiet.
type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let hum: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

export function setMuted(m: boolean): void {
    muted = m;
    if (m) stopHum();
}

function audio(): AudioContext | null {
    if (muted || typeof window === "undefined") return null;
    if (!ctx) {
        const C = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
        if (!C) return null;
        ctx = new C();
        master = ctx.createGain();
        master.gain.value = 0.5;
        master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, peak: number): void {
    const c = audio();
    if (!c || !master) return;
    const t0 = c.currentTime + start;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
}

/** A soft chime for a right answer, a low gentle note for "try again" */
export function chime(kind: "good" | "soft" | "star"): void {
    if (kind === "good") {
        tone(659, 0, 0.35, "sine", 0.12);
        tone(988, 0.12, 0.45, "sine", 0.1);
    } else if (kind === "star") {
        [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.4, "sine", 0.1));
    } else {
        tone(330, 0, 0.3, "triangle", 0.07);
    }
}

/** A short smoke alarm style beep. Only used in the fire activities. Three quick beeps. */
export function alarm(): void {
    for (let i = 0; i < 3; i++) tone(3000, i * 0.28, 0.16, "square", 0.025);
}

/** The ring of the pretend phone: a double ring, played twice */
export function ring(): void {
    for (let r = 0; r < 2; r++) {
        const base = r * 1.1;
        for (let k = 0; k < 6; k++) {
            tone(440, base + k * 0.07, 0.05, "sine", 0.06);
            tone(480, base + k * 0.07, 0.05, "sine", 0.06);
        }
    }
}

export function keyBeep(): void {
    tone(880, 0, 0.06, "sine", 0.05);
}

/** A low traffic rumble. level goes from 0 (quiet) to 1 (cars are close). */
export function startHum(): void {
    const c = audio();
    if (!c || !master || hum) return;
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; // brown noise
        d[i] = last * 3.5;
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 400;
    const gain = c.createGain();
    gain.gain.value = 0;
    src.connect(lp).connect(gain).connect(master);
    src.start();
    hum = { src, gain };
}

export function setHum(level: number): void {
    if (!hum || !ctx) return;
    hum.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * 0.12, ctx.currentTime, 0.2);
}

export function stopHum(): void {
    if (!hum) return;
    try {
        hum.src.stop();
    } catch {
        /* already stopped */
    }
    hum = null;
}
