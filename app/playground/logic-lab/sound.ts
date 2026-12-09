// Quiet sounds made with the Web Audio API. Nothing plays until the player taps something,
// and every call does nothing when sound is switched off.

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        ctx = new Ctor();
    }
    void ctx.resume();
    return ctx;
}

function note(c: AudioContext, hz: number, at: number, length: number, volume: number, type: OscillatorType = "triangle") {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.value = hz;
    const t0 = c.currentTime + at;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
    osc.connect(gain).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + length + 0.05);
}

function play(on: boolean, notes: { hz: number; at: number; len: number; vol: number; type?: OscillatorType }[]) {
    if (!on) return;
    const c = context();
    if (!c) return;
    for (const n of notes) note(c, n.hz, n.at, n.len, n.vol, n.type);
}

export const sfx = {
    /** a soft tick for a tap */
    click: (on: boolean) => play(on, [{ hz: 520, at: 0, len: 0.07, vol: 0.05 }]),
    /** a gentle low tone for a mistake */
    oops: (on: boolean) => play(on, [{ hz: 220, at: 0, len: 0.18, vol: 0.06 }]),
    /** a chime when a row, column or box is complete */
    chime: (on: boolean) =>
        play(on, [
            { hz: 784, at: 0, len: 0.25, vol: 0.07, type: "sine" },
            { hz: 1175, at: 0.09, len: 0.35, vol: 0.06, type: "sine" },
        ]),
    /** a short fanfare when the puzzle is solved */
    fanfare: (on: boolean) =>
        play(on, [
            { hz: 523, at: 0, len: 0.16, vol: 0.08 },
            { hz: 659, at: 0.14, len: 0.16, vol: 0.08 },
            { hz: 784, at: 0.28, len: 0.16, vol: 0.08 },
            { hz: 1047, at: 0.42, len: 0.5, vol: 0.09 },
        ]),
};
