// Ear Trainer: what to play and when (pure data, so the tests can check it). The sound engine turns these into tones.
import { diatonicChord, midiOf, parseNote, type KeyInfo } from "./theory";

export type Ev = {
    /** Start in seconds from the first sound */
    t: number;
    /** MIDI notes that start together */
    midis: number[];
    /** Length in seconds */
    dur: number;
    /** "click" is a short wood tick for rhythms. "tick" is the quiet count-in. */
    kind?: "note" | "click" | "tick";
    accent?: boolean;
};
export const endTime = (events: Ev[]) => events.reduce((m, e) => Math.max(m, e.t + e.dur), 0);

export type IntervalMode = "up" | "down" | "harmonic";
export function intervalEvents(low: number, semitones: number, mode: IntervalMode): Ev[] {
    const high = low + semitones;
    if (mode === "harmonic") return [{ t: 0, midis: [low, high], dur: 1.8 }];
    const [a, b] = mode === "up" ? [low, high] : [high, low];
    return [
        { t: 0, midis: [a], dur: 1.2 },
        { t: 0.85, midis: [b], dur: 1.6 },
    ];
}

export function chordEvents(midis: number[], style: "block" | "arp"): Ev[] {
    if (style === "block") return [{ t: 0, midis: [...midis], dur: 2 }];
    return midis.map((m, i) => ({ t: i * 0.36, midis: [m], dur: 1.8 }));
}

/** A scale up (and down for the melodic minor, to show the difference). */
export function scaleEvents(midis: number[], step = 0.36): Ev[] {
    return midis.map((m, i) => ({ t: i * step, midis: [m], dur: 0.7 }));
}

export function melodyEvents(midis: number[], beat = 0.55, start = 0): Ev[] {
    return midis.map((m, i) => ({ t: start + i * beat, midis: [m], dur: beat * 1.6 }));
}

/** Note lengths in beats: [midi, beats]. */
export function tuneEvents(notes: [number, number][], beat = 0.5): Ev[] {
    const out: Ev[] = [];
    let t = 0;
    for (const [m, b] of notes) {
        if (m > 0) out.push({ t, midis: [m], dur: b * beat * 1.4 });
        t += b * beat;
    }
    return out;
}

/** I–IV–V–I in the given key (the tonic is a MIDI number). Chords are voiced close together so they sound smooth. */
export function cadenceEvents(tonic: number, mode: "major" | "minor", beat = 0.8): Ev[] {
    const third = mode === "major" ? 4 : 3;
    const sixth = mode === "major" ? 9 : 8;
    const chords: number[][] = [
        [tonic - 12, tonic, tonic + third, tonic + 7],
        [tonic - 7, tonic, tonic + 5, tonic + sixth],
        [tonic - 5, tonic - 1, tonic + 2, tonic + 7],
        [tonic - 12, tonic, tonic + third, tonic + 7],
    ];
    return chords.map((c, i) => ({ t: i * beat, midis: c, dur: i === 3 ? beat * 2 : beat * 1.05 }));
}

/** A rhythm: onsets per eighth-note slot. A count-in of one bar of ticks comes first when `countIn` is set. */
export function rhythmEvents(onsets: boolean[], bpm: number, opts: { countIn?: number; beatSlots?: number } = {}): Ev[] {
    const slot = 30 / bpm; // an eighth note in seconds when the beat is a quarter
    const beatSlots = opts.beatSlots ?? 2;
    const ev: Ev[] = [];
    const lead = (opts.countIn ?? 0) * beatSlots * slot;
    for (let i = 0; i < (opts.countIn ?? 0); i++) ev.push({ t: i * beatSlots * slot, midis: [], dur: 0.08, kind: "tick", accent: i === 0 });
    onsets.forEach((on, i) => {
        if (on) ev.push({ t: lead + i * slot, midis: [], dur: 0.12, kind: "click", accent: i % beatSlots === 0 });
    });
    return ev;
}

/** The notes of a diatonic chord in a key, voiced above middle C: used to play progressions. */
export function progressionEvents(key: KeyInfo, numerals: string[], beat = 0.9): Ev[] {
    return numerals.map((n, i) => {
        const base = n.replace(/[°+ø7]/g, "");
        const degree = ["I", "II", "III", "IV", "V", "VI", "VII"].indexOf(base.toUpperCase()) + 1;
        const c = diatonicChord(key, degree, n.includes("7"), key.mode === "minor" && degree === 5);
        const root = midiOf(c.notes[0]);
        const low = root >= 65 ? root - 12 : root; // keep roots from C4 to B4 range
        const midis = c.notes.map((nt) => midiOf(nt) - midiOf(c.notes[0]) + low);
        return { t: i * beat, midis: [low - 12, ...midis], dur: beat * 1.1 };
    });
}

export const tonicMidi = (name: string, oct = 4) => midiOf({ ...parseNote(name + "4")!, oct });
