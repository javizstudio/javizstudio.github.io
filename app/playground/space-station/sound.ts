// Space Station sounds. Web Audio only, made in code, started after a click or tap. Quiet by default.
export type SoundSettings = { sfx: boolean; ambience: boolean };
export const SOUND_KEY = "space-station-sound-v1";
export const DEFAULT_SOUND: SoundSettings = { sfx: true, ambience: false };

export function loadSound(raw: string | null): SoundSettings {
    try {
        const v = JSON.parse(raw ?? "null") as Partial<SoundSettings> | null;
        return { sfx: typeof v?.sfx === "boolean" ? v.sfx : DEFAULT_SOUND.sfx, ambience: typeof v?.ambience === "boolean" ? v.ambience : DEFAULT_SOUND.ambience };
    } catch {
        return DEFAULT_SOUND;
    }
}

type Ctx = AudioContext;
let ctx: Ctx | null = null;
let ambience: { stop: () => void } | null = null;

/** Call from a click/tap handler. Returns null when audio is not available. */
function audio(): Ctx | null {
    if (typeof window === "undefined") return null;
    if (!ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
}

function tone(c: Ctx, freq: number, start: number, dur: number, vol: number, type: OscillatorType = "sine", endFreq?: number) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(c.destination);
    o.start(start);
    o.stop(start + dur + 0.05);
}

function noise(c: Ctx, dur: number): AudioBufferSourceNode {
    const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource();
    s.buffer = buf;
    return s;
}

/** Mission Control beep, two short notes */
export function beep(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    const t = c.currentTime;
    tone(c, 880, t, 0.09, 0.05, "square");
    tone(c, 1175, t + 0.12, 0.09, 0.05, "square");
}

/** whoosh for a launch */
export function whoosh(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    const t = c.currentTime;
    const n = noise(c, 0.9);
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + 0.8);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    n.connect(f).connect(g).connect(c.destination);
    n.start(t);
}

/** gentle thud for docking */
export function thud(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    tone(c, 120, c.currentTime, 0.25, 0.12, "sine", 50);
}

/** a small bump for a crash */
export function bonk(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    tone(c, 200, c.currentTime, 0.3, 0.07, "sawtooth", 70);
}

/** success chime, three rising notes */
export function chime(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    const t = c.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, f, t + i * 0.1, 0.5, 0.05, "triangle"));
}

/** soft click for picking things up */
export function tick(on: boolean) {
    const c = on ? audio() : null;
    if (!c) return;
    tone(c, 660, c.currentTime, 0.05, 0.03, "triangle");
}

/** low, soft hum. Returns nothing; call stopAmbience to end it. */
export function startAmbience() {
    if (ambience) return;
    const c = audio();
    if (!c) return;
    const master = c.createGain();
    master.gain.value = 0.0001;
    master.gain.exponentialRampToValueAtTime(0.03, c.currentTime + 2);
    master.connect(c.destination);
    const oscs = [55, 82.4, 110.3].map((f, i) => {
        const o = c.createOscillator();
        o.type = "sine";
        o.frequency.value = f;
        const lfo = c.createOscillator();
        const lg = c.createGain();
        lfo.frequency.value = 0.07 + i * 0.03;
        lg.gain.value = 1.5;
        lfo.connect(lg).connect(o.frequency);
        o.connect(master);
        o.start();
        lfo.start();
        return [o, lfo];
    });
    ambience = {
        stop: () => {
            const t = c.currentTime;
            master.gain.cancelScheduledValues(t);
            master.gain.setValueAtTime(master.gain.value, t);
            master.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
            oscs.flat().forEach((o) => o.stop(t + 0.7));
        },
    };
}
export function stopAmbience() {
    ambience?.stop();
    ambience = null;
}
