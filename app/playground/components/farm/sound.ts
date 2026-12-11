// Farm sounds made with the Web Audio API. Nothing plays until the player clicks or taps something,
// and every sound is short and quiet.

export type FarmSound = {
    setOn: (on: boolean) => void;
    unlock: () => void;
    moo: () => void;
    thud: () => void;
    chime: () => void;
    startHum: () => void;
    stopHum: () => void;
};

type AudioCtor = typeof AudioContext;

export function createFarmSound(): FarmSound {
    let on = true;
    const isOn = () => on;
    let ctx: AudioContext | null = null;
    let hum: { osc: OscillatorNode; lfo: OscillatorNode; gain: GainNode } | null = null;
    const get = () => {
        if (!isOn()) return null;
        if (!ctx) {
            const C: AudioCtor | undefined = typeof window === "undefined" ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext);
            if (!C) return null;
            ctx = new C();
        }
        if (ctx.state === "suspended") void ctx.resume();
        return ctx;
    };
    const tone = (c: AudioContext, type: OscillatorType, f0: number, f1: number, at: number, dur: number, peak: number, lowpass?: number) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, at);
        osc.frequency.exponentialRampToValueAtTime(f1, at + dur);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.06, dur / 3));
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        let node: AudioNode = osc;
        if (lowpass) {
            const f = c.createBiquadFilter();
            f.type = "lowpass";
            f.frequency.value = lowpass;
            osc.connect(f);
            node = f;
        }
        node.connect(g).connect(c.destination);
        osc.start(at);
        osc.stop(at + dur + 0.05);
    };
    return {
        setOn: (v) => {
            on = v;
            if (!v) {
                if (hum && ctx) {
                    hum.osc.stop();
                    hum.lfo.stop();
                    hum = null;
                }
            }
        },
        unlock: () => void get(),
        moo: () => {
            const c = get();
            if (!c) return;
            const t = c.currentTime;
            tone(c, "sawtooth", 150, 105, t, 0.8, 0.07, 500);
            tone(c, "sawtooth", 300, 210, t, 0.8, 0.02, 700);
        },
        thud: () => {
            const c = get();
            if (!c) return;
            const t = c.currentTime;
            tone(c, "sine", 110, 45, t, 0.18, 0.12);
        },
        chime: () => {
            const c = get();
            if (!c) return;
            const t = c.currentTime;
            [523.25, 659.25, 783.99].forEach((f, i) => tone(c, "sine", f, f, t + i * 0.13, 0.5, 0.06));
        },
        startHum: () => {
            const c = get();
            if (!c || hum) return;
            const osc = c.createOscillator();
            const lfo = c.createOscillator();
            const lfoGain = c.createGain();
            const gain = c.createGain();
            const f = c.createBiquadFilter();
            osc.type = "sawtooth";
            osc.frequency.value = 58;
            lfo.frequency.value = 9;
            lfoGain.gain.value = 4;
            f.type = "lowpass";
            f.frequency.value = 260;
            gain.gain.value = 0.025;
            lfo.connect(lfoGain).connect(osc.frequency);
            osc.connect(f).connect(gain).connect(c.destination);
            osc.start();
            lfo.start();
            hum = { osc, lfo, gain };
        },
        stopHum: () => {
            if (!hum || !ctx) return;
            const { osc, lfo, gain } = hum;
            const t = ctx.currentTime;
            gain.gain.setTargetAtTime(0.0001, t, 0.05);
            osc.stop(t + 0.3);
            lfo.stop(t + 0.3);
            hum = null;
        },
    };
}
