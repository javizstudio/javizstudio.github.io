// Sketch Academy: tiny sounds made with Web Audio, no files. Off by default. Starts only after a click or tap.

export class SketchSound {
    private ctx: AudioContext | null = null;
    private gain: GainNode | null = null;
    on = false;

    /** Call from a click handler. Creates the audio engine the first time. */
    enable() {
        this.on = true;
        if (this.ctx) {
            void this.ctx.resume();
            return;
        }
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        const ctx = new Ctor();
        const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 3200;
        filter.Q.value = 0.8;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(filter).connect(gain).connect(ctx.destination);
        src.start();
        this.ctx = ctx;
        this.gain = gain;
    }
    disable() {
        this.on = false;
        this.stopScratch();
    }
    /** A faint scratch while the pencil moves. speed in pixels per second, pressure 0..1. Never louder than 0.04. */
    scratch(speed: number, pressure: number) {
        if (!this.on || !this.ctx || !this.gain) return;
        const level = Math.min(1, speed / 700) * (0.3 + 0.7 * pressure) * 0.04;
        this.gain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.03);
    }
    stopScratch() {
        if (this.ctx && this.gain) this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
    /** A soft two-note chime for a good score */
    chime() {
        if (!this.on || !this.ctx) return;
        const ctx = this.ctx;
        [660, 880].forEach((f, i) => {
            const o = ctx.createOscillator();
            const g = ctx.createGain();
            o.type = "sine";
            o.frequency.value = f;
            const t0 = ctx.currentTime + i * 0.16;
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.03);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
            o.connect(g).connect(ctx.destination);
            o.start(t0);
            o.stop(t0 + 0.55);
        });
    }
    close() {
        void this.ctx?.close();
        this.ctx = null;
        this.gain = null;
    }
}
