// Weather Lab sounds. Web Audio only, everything is made in code. Nothing starts until unlock() is called
// from a click or tap. Quiet by default.
export interface WeatherSound {
    unlock: () => void;
    setMuted: (m: boolean) => void;
    click: () => void;
    chime: () => void;
    /** rain loudness 0..1 (0 = off) */
    rain: (amount: number) => void;
    /** wind speed 0..100 km/h (0 = off). The whoosh follows the number. */
    wind: (kmh: number) => void;
    /** a rumble that starts after delaySeconds */
    thunder: (delaySeconds: number) => void;
    stop: () => void;
}

export function createSound(): WeatherSound {
    let ctx: AudioContext | null = null;
    let muted = false;
    let master: GainNode | null = null;
    let rainGain: GainNode | null = null;
    let windGain: GainNode | null = null;
    let windFilter: BiquadFilterNode | null = null;
    let rainLevel = 0;
    let windLevel = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const noiseBuffer = (c: AudioContext, seconds: number) => {
        const len = Math.floor(c.sampleRate * seconds);
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
            const white = Math.random() * 2 - 1;
            last = (last + 0.04 * white) / 1.04; // a little brown noise: softer and rounder
            d[i] = white * 0.5 + last * 6;
        }
        return buf;
    };
    const loop = (c: AudioContext, type: BiquadFilterType, freq: number) => {
        const src = c.createBufferSource();
        src.buffer = noiseBuffer(c, 2);
        src.loop = true;
        const f = c.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        const g = c.createGain();
        g.gain.value = 0;
        src.connect(f).connect(g).connect(master!);
        src.start();
        return { g, f };
    };
    const ensure = (): AudioContext | null => {
        if (ctx) return ctx;
        const AC = typeof window !== "undefined" ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) : undefined;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.5;
        master.connect(ctx.destination);
        const r = loop(ctx, "highpass", 1800);
        rainGain = r.g;
        const w = loop(ctx, "bandpass", 300);
        windGain = w.g;
        windFilter = w.f;
        applySteady();
        return ctx;
    };
    const applySteady = () => {
        if (!ctx || !rainGain || !windGain || !windFilter) return;
        const t = ctx.currentTime;
        rainGain.gain.setTargetAtTime(rainLevel > 0 ? 0.03 + 0.08 * Math.min(1, rainLevel) : 0, t, 0.1);
        const k = Math.max(0, Math.min(1, windLevel / 100));
        windGain.gain.setTargetAtTime(windLevel > 0 ? 0.02 + 0.16 * k : 0, t, 0.08);
        windFilter.frequency.setTargetAtTime(250 + 900 * k, t, 0.08);
    };
    const tone = (freq: number, start: number, dur: number, vol: number, type: OscillatorType = "sine") => {
        const c = ctx; // sounds only play after unlock() (a click or tap)
        if (!c || !master || muted) return;
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type;
        const t0 = c.currentTime + start;
        o.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g).connect(master);
        o.start(t0);
        o.stop(t0 + dur + 0.05);
    };
    const rumble = () => {
        const c = ctx;
        if (!c || !master || muted) return;
        const src = c.createBufferSource();
        src.buffer = noiseBuffer(c, 3);
        const f = c.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.setValueAtTime(260, c.currentTime);
        f.frequency.exponentialRampToValueAtTime(70, c.currentTime + 2.6);
        const g = c.createGain();
        const t0 = c.currentTime;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.8);
        src.connect(f).connect(g).connect(master);
        src.start(t0);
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
            tone(1100, 0, 0.04, 0.1, "square");
        },
        chime() {
            [523.25, 659.25, 783.99, 1046.5].forEach((f, k) => tone(f, k * 0.11, 0.35, 0.14, "triangle"));
        },
        rain(amount) {
            rainLevel = amount;
            if (ctx) applySteady();
        },
        wind(kmh) {
            windLevel = kmh;
            if (ctx) applySteady();
        },
        thunder(delaySeconds) {
            if (!ctx) return;
            timers.push(setTimeout(rumble, Math.max(0, delaySeconds) * 1000));
        },
        stop() {
            rainLevel = 0;
            windLevel = 0;
            timers.forEach(clearTimeout);
            timers.length = 0;
            if (ctx) {
                applySteady();
                const c = ctx;
                ctx = null;
                master = null;
                rainGain = null;
                windGain = null;
                windFilter = null;
                setTimeout(() => void c.close(), 300);
            }
        },
    };
}
