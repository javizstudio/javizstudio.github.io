// Tiny sound effects made with the Web Audio API. No audio files. Started only after a click or key press.

export const SOUND_KEY = "svg-art-studio-sound";

type Ctor = typeof AudioContext;
let ctx: AudioContext | null = null;

function context(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!ctx) {
        const C: Ctor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
        if (!C) return null;
        ctx = new C();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
}

/** [frequency Hz, seconds] steps, played one after another */
const SOUNDS: Record<string, Array<[number, number]>> = {
    jump: [[330, 0.05], [440, 0.07]],
    coin: [[880, 0.05], [1175, 0.09]],
    stomp: [[220, 0.05], [330, 0.06]],
    hurt: [[200, 0.1], [140, 0.15]],
    fall: [[180, 0.1], [120, 0.2]],
    clear: [[523, 0.08], [659, 0.08], [784, 0.08], [1047, 0.18]],
};

export function playSound(name: string, on: boolean) {
    if (!on) return;
    const steps = SOUNDS[name];
    const c = context();
    if (!steps || !c) return;
    let t = c.currentTime;
    for (const [f, d] of steps) {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = "square";
        o.frequency.value = f;
        g.gain.setValueAtTime(0.04, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(c.destination);
        o.start(t);
        o.stop(t + d);
        t += d;
    }
}
