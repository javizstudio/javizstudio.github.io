// The sound. Every instrument is made with the Web Audio API, so there are no audio files.
// Timing uses the "two clocks" idea: a loose setInterval wakes up often, looks a little way ahead on the
// precise audio clock, and schedules the notes that start soon.
import { MAX_BPM, MIN_BPM, dueSteps, retempo, type Sched } from "./clock";
import { ROWS } from "./grid";
import { midiFreq } from "./music";

const LOOK_AHEAD = 0.12; // seconds of music scheduled in advance
const TICK_MS = 25; // how often the loose timer wakes up

export type StepHandler = (n: number, time: number) => void;

export class BeatEngine {
    private ctx: AudioContext | null = null;
    private master: GainNode | null = null;
    private rowGain: GainNode[] = [];
    private noise: AudioBuffer | null = null;
    private timer: ReturnType<typeof setInterval> | null = null;
    private sched: Sched = { start: 0, n: 0 };
    private bpm = 100;
    private swing = 0;
    private onStep: StepHandler = () => {};
    private level = 0.8;
    private silent = false;

    /** Create the audio context. Call it from a tap or click, or the browser keeps it quiet. */
    unlock(): boolean {
        if (!this.ctx) {
            const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctx) return false;
            const ctx = new Ctx();
            const comp = ctx.createDynamicsCompressor();
            comp.connect(ctx.destination);
            this.master = ctx.createGain();
            this.master.connect(comp);
            this.rowGain = ROWS.map(() => {
                const g = ctx.createGain();
                g.connect(this.master!);
                return g;
            });
            const len = ctx.sampleRate;
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const data = buf.getChannelData(0);
            let s = 1;
            for (let i = 0; i < len; i++) {
                s = (s * 16807) % 2147483647;
                data[i] = (s / 2147483647) * 2 - 1;
            }
            this.noise = buf;
            this.ctx = ctx;
            this.applyMaster();
        }
        void this.ctx.resume();
        return true;
    }

    get now() {
        return this.ctx?.currentTime ?? 0;
    }

    /** Seconds between the audio clock and the speaker, so a tap can be compared with what the player heard. */
    get latency() {
        const c = this.ctx;
        return c ? (c.outputLatency || c.baseLatency || 0) : 0;
    }

    get playing() {
        return this.timer !== null;
    }

    private applyMaster() {
        if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.silent ? 0 : this.level * 0.7, this.ctx.currentTime, 0.01);
    }

    setMaster(v: number) {
        this.level = v;
        this.applyMaster();
    }

    /** The speaker button: silences everything, including the clicks. */
    setSilent(v: boolean) {
        this.silent = v;
        this.applyMaster();
    }

    setRowGains(gains: readonly number[]) {
        if (!this.ctx) return;
        gains.forEach((g, i) => this.rowGain[i]?.gain.setTargetAtTime(g, this.ctx!.currentTime, 0.01));
    }

    /** Change tempo and swing, also while playing. */
    setTempo(bpm: number, swing: number) {
        const next = { bpm: Math.min(MAX_BPM, Math.max(MIN_BPM, bpm)), swing };
        if (this.timer) this.sched = retempo(this.sched, { bpm: this.bpm, swing: this.swing }, next);
        this.bpm = next.bpm;
        this.swing = next.swing;
    }

    /** Start the loop. `onStep(n, time)` is called slightly before each step; it schedules the sounds. */
    start(onStep: StepHandler, bpm: number, swing: number) {
        if (!this.unlock()) return;
        this.stop();
        this.bpm = bpm;
        this.swing = swing;
        this.onStep = onStep;
        this.sched = { start: this.now + 0.06, n: 0 };
        this.timer = setInterval(() => this.tick(), TICK_MS);
        this.tick();
    }

    stop() {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    private tick() {
        const r = dueSteps(this.sched, this.now, LOOK_AHEAD, this.bpm, this.swing);
        this.sched = r.next;
        for (const e of r.events) this.onStep(e.n, Math.max(e.time, this.now));
    }

    // ---------- instruments ----------

    /** Play one instrument (a row of the grid) at an audio time. */
    voice(row: number, time: number, velocity = 1) {
        const ctx = this.ctx;
        if (!ctx || !this.noise) return;
        const r = ROWS[row];
        const out = this.rowGain[row];
        const t = Math.max(time, ctx.currentTime);
        const v = velocity;
        switch (r.id) {
            case "kick": {
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.frequency.setValueAtTime(160, t);
                o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
                g.gain.setValueAtTime(0.9 * v, t);
                g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
                o.connect(g).connect(out);
                o.start(t);
                o.stop(t + 0.4);
                break;
            }
            case "snare": {
                this.burst(out, t, { type: "highpass", freq: 1200, q: 0.7, peak: 0.55 * v, decay: 0.17 });
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.type = "triangle";
                o.frequency.setValueAtTime(220, t);
                o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
                g.gain.setValueAtTime(0.4 * v, t);
                g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
                o.connect(g).connect(out);
                o.start(t);
                o.stop(t + 0.12);
                break;
            }
            case "hat":
                this.burst(out, t, { type: "highpass", freq: 7000, q: 0.7, peak: 0.28 * v, decay: 0.045 });
                break;
            case "open":
                this.burst(out, t, { type: "highpass", freq: 6500, q: 0.7, peak: 0.26 * v, decay: 0.28 });
                break;
            case "clap":
                [0, 0.012, 0.024].forEach((d) => this.burst(out, t + d, { type: "bandpass", freq: 1500, q: 1.2, peak: 0.45 * v, decay: 0.02 }));
                this.burst(out, t + 0.036, { type: "bandpass", freq: 1500, q: 1.2, peak: 0.45 * v, decay: 0.16 });
                break;
            case "bass": {
                const f = midiFreq(r.midi!);
                const o = ctx.createOscillator();
                const o2 = ctx.createOscillator();
                const lp = ctx.createBiquadFilter();
                const g = ctx.createGain();
                o.type = "triangle";
                o2.type = "sine";
                o.frequency.value = f;
                o2.frequency.value = f * 2;
                lp.type = "lowpass";
                lp.frequency.value = 500;
                g.gain.setValueAtTime(0.0001, t);
                g.gain.exponentialRampToValueAtTime(0.7 * v, t + 0.01);
                g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
                o.connect(lp);
                o2.connect(lp);
                lp.connect(g).connect(out);
                o.start(t);
                o2.start(t);
                o.stop(t + 0.45);
                o2.stop(t + 0.45);
                break;
            }
            default: {
                // melody: a soft pluck with a little octave on top
                const f = midiFreq(r.midi!);
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.0001, t);
                g.gain.exponentialRampToValueAtTime(0.35 * v, t + 0.012);
                g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
                g.connect(out);
                [[1, "triangle", 1], [2, "sine", 0.3]].forEach(([k, type, amp]) => {
                    const o = ctx.createOscillator();
                    const a = ctx.createGain();
                    o.type = type as OscillatorType;
                    o.frequency.value = f * (k as number);
                    a.gain.value = amp as number;
                    o.connect(a).connect(g);
                    o.start(t);
                    o.stop(t + 0.55);
                });
            }
        }
    }

    private burst(out: AudioNode, t: number, o: { type: BiquadFilterType; freq: number; q: number; peak: number; decay: number }) {
        const ctx = this.ctx!;
        const src = ctx.createBufferSource();
        src.buffer = this.noise;
        const f = ctx.createBiquadFilter();
        f.type = o.type;
        f.frequency.value = o.freq;
        f.Q.value = o.q;
        const g = ctx.createGain();
        g.gain.setValueAtTime(o.peak, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + o.decay);
        src.connect(f).connect(g).connect(out);
        src.start(t, Math.random() * 0.5);
        src.stop(t + o.decay + 0.02);
    }

    /** The metronome tick. The first beat of a bar is higher. */
    tick1(time: number, accent: boolean) {
        const ctx = this.ctx;
        if (!ctx || !this.master) return;
        const t = Math.max(time, ctx.currentTime);
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "square";
        o.frequency.value = accent ? 1600 : 1100;
        g.gain.setValueAtTime(0.14, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        o.connect(g).connect(this.master);
        o.start(t);
        o.stop(t + 0.06);
    }

    /** A soft click for buttons. */
    click(kind: "tap" | "good" | "bad" = "tap") {
        if (!this.unlock() || !this.ctx || !this.master) return;
        const ctx = this.ctx;
        const t = ctx.currentTime;
        const notes = kind === "good" ? [660, 880] : kind === "bad" ? [300, 240] : [760];
        notes.forEach((f, i) => {
            const o = ctx.createOscillator();
            const g = ctx.createGain();
            o.type = "sine";
            o.frequency.value = f;
            g.gain.setValueAtTime(0.0001, t + i * 0.08);
            g.gain.exponentialRampToValueAtTime(0.1, t + i * 0.08 + 0.008);
            g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.08 + 0.09);
            o.connect(g).connect(this.master!);
            o.start(t + i * 0.08);
            o.stop(t + i * 0.08 + 0.1);
        });
    }

    dispose() {
        this.stop();
        void this.ctx?.close();
        this.ctx = null;
    }
}
