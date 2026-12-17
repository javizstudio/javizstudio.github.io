// Small sounds made with the Web Audio API (no audio files). They only start after a tap or click, are short,
// and are quiet. The caller passes `on` so the mute button works.

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    ctx ??= new Ctx();
    void ctx.resume();
    return ctx;
}

type Note = { hz: number; at: number; len: number; type?: OscillatorType; vol?: number };

function play(notes: Note[]) {
    const c = context();
    if (!c) return;
    for (const n of notes) {
        const t0 = c.currentTime + n.at;
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = n.type ?? "sine";
        osc.frequency.value = n.hz;
        const peak = n.vol ?? 0.08;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.len);
        osc.connect(g).connect(c.destination);
        osc.start(t0);
        osc.stop(t0 + n.len + 0.02);
    }
}

export type Sfx = "tick" | "hour" | "clink" | "ding" | "chime" | "oops";

const SOUNDS: Record<Sfx, Note[]> = {
    // a dry little tick for each step of a clock hand
    tick: [{ hz: 1800, at: 0, len: 0.03, type: "square", vol: 0.025 }],
    // a cuckoo: two falling notes
    hour: [
        { hz: 880, at: 0, len: 0.18, vol: 0.07 },
        { hz: 698, at: 0.22, len: 0.28, vol: 0.07 },
    ],
    // a coin clink: two bright high notes close together
    clink: [
        { hz: 2637, at: 0, len: 0.12, vol: 0.05 },
        { hz: 3520, at: 0.03, len: 0.2, vol: 0.04 },
    ],
    // a shop till bell
    ding: [
        { hz: 1568, at: 0, len: 0.5, vol: 0.07 },
        { hz: 2349, at: 0, len: 0.4, vol: 0.03 },
    ],
    chime: [
        { hz: 523, at: 0, len: 0.2, type: "triangle", vol: 0.09 },
        { hz: 659, at: 0.12, len: 0.2, type: "triangle", vol: 0.09 },
        { hz: 784, at: 0.24, len: 0.35, type: "triangle", vol: 0.09 },
    ],
    oops: [{ hz: 262, at: 0, len: 0.25, type: "triangle", vol: 0.08 }],
};

export function sfx(name: Sfx, on: boolean) {
    if (on) play(SOUNDS[name]);
}
