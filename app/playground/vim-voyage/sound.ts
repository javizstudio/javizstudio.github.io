// Sounds made in code with the Web Audio API. No audio files. The audio context is only created after a key press or
// a click (browsers block sound before that). Everything is short and quiet.
import type { Ev } from "./game";

type Tone = { f: number; t: number; d: number; type?: OscillatorType; v?: number; to?: number };

const SOUNDS: Partial<Record<Ev | "type", Tone[]>> = {
    step: [{ f: 330, t: 0, d: 0.05, type: "triangle", v: 0.05 }],
    gem: [
        { f: 784, t: 0, d: 0.08, type: "sine", v: 0.07 },
        { f: 1175, t: 0.07, d: 0.14, type: "sine", v: 0.07 },
    ],
    key: [
        { f: 660, t: 0, d: 0.08, type: "square", v: 0.04 },
        { f: 990, t: 0.08, d: 0.14, type: "square", v: 0.04 },
    ],
    scroll: [
        { f: 523, t: 0, d: 0.1, type: "triangle", v: 0.07 },
        { f: 659, t: 0.09, d: 0.1, type: "triangle", v: 0.07 },
        { f: 784, t: 0.18, d: 0.1, type: "triangle", v: 0.07 },
        { f: 1047, t: 0.27, d: 0.22, type: "triangle", v: 0.07 },
    ],
    break: [
        { f: 180, t: 0, d: 0.16, type: "sawtooth", v: 0.07, to: 50 },
        { f: 90, t: 0.02, d: 0.2, type: "square", v: 0.05, to: 40 },
    ],
    ok: [
        { f: 392, t: 0, d: 0.1, type: "sine", v: 0.07 },
        { f: 523, t: 0.1, d: 0.1, type: "sine", v: 0.07 },
        { f: 659, t: 0.2, d: 0.18, type: "sine", v: 0.07 },
    ],
    bump: [{ f: 130, t: 0, d: 0.12, type: "square", v: 0.05, to: 90 }],
    deny: [
        { f: 200, t: 0, d: 0.1, type: "square", v: 0.04 },
        { f: 150, t: 0.1, d: 0.14, type: "square", v: 0.04 },
    ],
    win: [
        { f: 523, t: 0, d: 0.14, type: "triangle", v: 0.08 },
        { f: 659, t: 0.14, d: 0.14, type: "triangle", v: 0.08 },
        { f: 784, t: 0.28, d: 0.14, type: "triangle", v: 0.08 },
        { f: 1047, t: 0.42, d: 0.4, type: "triangle", v: 0.08 },
    ],
    edit: [{ f: 440, t: 0, d: 0.04, type: "triangle", v: 0.04 }],
    type: [{ f: 520, t: 0, d: 0.03, type: "triangle", v: 0.03 }],
};

export class VoyageSound {
    private ctx: AudioContext | null = null;
    muted = false;

    setMuted(m: boolean) {
        this.muted = m;
    }

    /** Call from a click or key handler. */
    wake() {
        if (this.ctx || typeof window === "undefined") return;
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        try {
            this.ctx = new AC();
        } catch {
            this.ctx = null;
        }
    }

    play(name: Ev | "type") {
        if (this.muted) return;
        this.wake();
        const ctx = this.ctx;
        const tones = SOUNDS[name];
        if (!ctx || !tones) return;
        if (ctx.state === "suspended") void ctx.resume();
        const now = ctx.currentTime;
        for (const t of tones) {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = t.type ?? "sine";
            osc.frequency.setValueAtTime(t.f, now + t.t);
            if (t.to) osc.frequency.exponentialRampToValueAtTime(t.to, now + t.t + t.d);
            gain.gain.setValueAtTime(0.0001, now + t.t);
            gain.gain.exponentialRampToValueAtTime(t.v ?? 0.05, now + t.t + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + t.t + t.d);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now + t.t);
            osc.stop(now + t.t + t.d + 0.02);
        }
    }

    /** Play the most important sound of a list of events. */
    playEvents(evs: Ev[]) {
        const order: Ev[] = ["win", "scroll", "gem", "key", "break", "ok", "deny", "bump", "step", "edit"];
        for (const e of order) {
            if (evs.includes(e)) {
                this.play(e);
                return;
            }
        }
    }
}
