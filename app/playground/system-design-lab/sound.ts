// Sounds for System Design Lab, made with the Web Audio API (no audio files).
// The audio context is only created inside a click or tap handler (call unlock() there), because browsers block autoplay.
// Everything is short and quiet.

type Ctx = AudioContext;
const KEY_NOTE = 0.05; // master volume of one note

export type Sfx = {
    unlock(): void;
    blip(): void;
    alarm(): void;
    chime(): void;
    ready(): boolean;
};

export function createSfx(): Sfx {
    let ctx: Ctx | null = null;
    const note = (freq: number, start: number, dur: number, type: OscillatorType = "sine", vol = KEY_NOTE) => {
        if (!ctx) return;
        const t0 = ctx.currentTime + start;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
    };
    return {
        unlock() {
            if (ctx) {
                if (ctx.state === "suspended") void ctx.resume();
                return;
            }
            const AC = typeof window !== "undefined" ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
            if (AC) ctx = new AC();
        },
        ready: () => !!ctx && ctx.state === "running",
        /** a soft tick for traffic */
        blip() {
            note(660 + Math.random() * 120, 0, 0.06, "sine", 0.02);
        },
        /** two falling low notes for errors and outages */
        alarm() {
            note(330, 0, 0.18, "square", 0.03);
            note(247, 0.2, 0.28, "square", 0.03);
        },
        /** a calm rising chime when the goals are met */
        chime() {
            note(523.25, 0, 0.5, "sine", 0.06);
            note(659.25, 0.14, 0.5, "sine", 0.05);
            note(783.99, 0.28, 0.8, "sine", 0.05);
        },
    };
}
