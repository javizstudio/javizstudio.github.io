// Circuit Lab sounds. Web Audio only, everything is made in code. Nothing starts until unlock() is called
// from a click or tap. Quiet by default.
export interface CircuitSound {
    unlock: () => void;
    setMuted: (m: boolean) => void;
    click: () => void;
    pop: () => void;
    crackle: () => void;
    chime: () => void;
    /** loudness 0..1 and pitch factor 0..1 of the loudest buzzer (0 = silent) */
    buzz: (loud: number) => void;
    /** motor speed 0..1.5 (0 = stopped) */
    whirr: (speed: number) => void;
    stop: () => void;
}

type Ctx = AudioContext;

export function createSound(): CircuitSound {
    let ctx: Ctx | null = null;
    let muted = false;
    let master: GainNode | null = null;
    let buzzOsc: OscillatorNode | null = null;
    let buzzGain: GainNode | null = null;
    let whirrOsc: OscillatorNode | null = null;
    let whirrGain: GainNode | null = null;
    let buzzLevel = 0;
    let whirrLevel = 0;

    const ensure = (): Ctx | null => {
        if (ctx) return ctx;
        const AC = typeof window !== "undefined" ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.5;
        master.connect(ctx.destination);
        // the two steady sounds are created once and only change their gain
        buzzOsc = ctx.createOscillator();
        buzzOsc.type = "square";
        buzzOsc.frequency.value = 180;
        buzzGain = ctx.createGain();
        buzzGain.gain.value = 0;
        buzzOsc.connect(buzzGain).connect(master);
        buzzOsc.start();
        whirrOsc = ctx.createOscillator();
        whirrOsc.type = "sawtooth";
        whirrOsc.frequency.value = 50;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 500;
        whirrGain = ctx.createGain();
        whirrGain.gain.value = 0;
        whirrOsc.connect(lp).connect(whirrGain).connect(master);
        whirrOsc.start();
        applySteady();
        return ctx;
    };
    const applySteady = () => {
        if (!ctx || !buzzGain || !buzzOsc || !whirrGain || !whirrOsc) return;
        const t = ctx.currentTime;
        buzzGain.gain.setTargetAtTime(buzzLevel > 0 ? 0.01 + 0.05 * Math.min(1, buzzLevel) : 0, t, 0.03);
        buzzOsc.frequency.setTargetAtTime(160 + 220 * Math.min(1, buzzLevel), t, 0.05);
        whirrGain.gain.setTargetAtTime(whirrLevel > 0 ? 0.015 + 0.04 * Math.min(1.5, whirrLevel) : 0, t, 0.05);
        whirrOsc.frequency.setTargetAtTime(35 + 110 * Math.min(1.5, whirrLevel), t, 0.08);
    };
    const tone = (freq: number, start: number, dur: number, vol: number, type: OscillatorType = "sine", slideTo?: number) => {
        const c = ctx; // sounds only play after unlock() (a click or tap)
        if (!c || !master || muted) return;
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type;
        const t0 = c.currentTime + start;
        o.frequency.setValueAtTime(freq, t0);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g).connect(master);
        o.start(t0);
        o.stop(t0 + dur + 0.05);
    };
    const noise = (dur: number, vol: number, freq: number) => {
        const c = ctx;
        if (!c || !master || muted) return;
        const len = Math.max(1, Math.floor(c.sampleRate * dur));
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = c.createBufferSource();
        src.buffer = buf;
        const f = c.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = freq;
        const g = c.createGain();
        g.gain.value = vol;
        src.connect(f).connect(g).connect(master);
        src.start();
    };

    return {
        unlock() {
            const c = ensure();
            if (c && c.state === "suspended") void c.resume();
        },
        setMuted(m) {
            muted = m;
            if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.02);
        },
        click() {
            tone(1400, 0, 0.03, 0.12, "square");
            tone(900, 0.03, 0.03, 0.08, "square");
        },
        pop() {
            noise(0.12, 0.35, 600);
            tone(220, 0, 0.15, 0.2, "sine", 60);
        },
        crackle() {
            for (let k = 0; k < 4; k++) noise(0.025, 0.2, 2500 + k * 700);
        },
        chime() {
            [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => tone(f, k * 0.11, 0.35, 0.14, "triangle"));
        },
        buzz(loud) {
            buzzLevel = loud;
            if (ctx) applySteady();
        },
        whirr(speed) {
            whirrLevel = speed;
            if (ctx) applySteady();
        },
        stop() {
            buzzLevel = 0;
            whirrLevel = 0;
            if (ctx) {
                applySteady();
                const c = ctx;
                ctx = null;
                try {
                    buzzOsc?.stop();
                    whirrOsc?.stop();
                } catch {
                    /* already stopped */
                }
                void c.close();
            }
        },
    };
}
