// Tiny sounds made with the Web Audio API. Nothing plays until the child has clicked or tapped something.

export type Sfx = "snap" | "ruler" | "chime" | "oops";

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    ctx ??= new Ctx();
    void ctx.resume();
    return ctx;
}

function beep(c: AudioContext, freq: number, start: number, length: number, type: OscillatorType, volume: number) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, c.currentTime + start);
    gain.gain.exponentialRampToValueAtTime(volume, c.currentTime + start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + length);
    osc.connect(gain).connect(c.destination);
    osc.start(c.currentTime + start);
    osc.stop(c.currentTime + start + length + 0.02);
}

/** The notes of each sound: [frequency, start, length, wave, volume]. All are short and quiet. */
export const SOUNDS: Record<Sfx, [number, number, number, OscillatorType, number][]> = {
    snap: [[900, 0, 0.05, "square", 0.04]],
    ruler: [[1500, 0, 0.025, "triangle", 0.05], [1800, 0.03, 0.025, "triangle", 0.04]],
    chime: [[523.25, 0, 0.18, "sine", 0.08], [659.25, 0.1, 0.18, "sine", 0.08], [783.99, 0.2, 0.3, "sine", 0.08]],
    oops: [[220, 0, 0.16, "sine", 0.06], [185, 0.12, 0.22, "sine", 0.06]],
};

export function play(kind: Sfx, on: boolean) {
    if (!on) return;
    const c = context();
    if (!c) return;
    for (const [f, s, l, t, v] of SOUNDS[kind]) beep(c, f, s, l, t, v);
}
