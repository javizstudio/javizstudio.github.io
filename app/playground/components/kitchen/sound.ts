// Tiny sounds made with the Web Audio API. Only call these from a click or tap handler.
let ctx: AudioContext | null = null;

export type Cue = "good" | "nope" | "star";
const NOTES: Record<Cue, number[]> = { good: [523, 659, 784], nope: [200, 170], star: [660, 880, 1100] };

export function playCue(cue: Cue, on: boolean) {
    if (!on || typeof window === "undefined") return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    ctx ??= new Ctx();
    void ctx.resume();
    NOTES[cue].forEach((hz, i) => {
        const t0 = ctx!.currentTime + i * 0.11;
        const osc = ctx!.createOscillator();
        const g = ctx!.createGain();
        osc.type = cue === "nope" ? "sawtooth" : "triangle";
        osc.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
        osc.connect(g).connect(ctx!.destination);
        osc.start(t0);
        osc.stop(t0 + 0.25);
    });
}
