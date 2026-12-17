// Ear Trainer: music theory (no React here, so the tests can run it).
// Notes are "spelled": a letter, an accidental and an octave. MIDI 60 is middle C (C4), A4 = 69 = 440 Hz.
//
// Checked against:
//  - https://openmusictheory.github.io/intervals.html (interval number + semitones -> quality, compound intervals, inversion)
//  - https://openmusictheory.github.io/triads.html (triad and seventh chord qualities, roman numeral case and symbols)
//  - https://openmusictheory.github.io/keySignatures.html (circle of fifths, order of sharps and flats, relative keys)
//  - https://en.wikipedia.org/wiki/Minor_scale (natural, harmonic and melodic minor)
//  - https://en.wikipedia.org/wiki/Tempo (tempo words and their rough beats per minute)
// (musictheory.net lessons need JavaScript, so they could not be fetched by a script.)

export type Spelled = { letter: number; acc: number; oct: number };
export type Clef = "treble" | "bass";

export const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const ACC_SYMBOL: Record<number, string> = { [-2]: "𝄫", [-1]: "♭", 0: "", 1: "♯", 2: "𝄪" };

export const midiOf = (n: Spelled) => 12 * (n.oct + 1) + LETTER_PC[n.letter] + n.acc;
export const pcOf = (m: number) => ((m % 12) + 12) % 12;
export const freqOf = (m: number) => 440 * 2 ** ((m - 69) / 12);
export const isBlackKey = (m: number) => [1, 3, 6, 8, 10].includes(pcOf(m));
export const accSymbol = (acc: number) => ACC_SYMBOL[acc] ?? "";
/** "B♭" (no octave) */
export const letterName = (n: Pick<Spelled, "letter" | "acc">) => `${LETTERS[n.letter]}${accSymbol(n.acc)}`;
/** "B♭4" */
export const noteName = (n: Spelled) => `${letterName(n)}${n.oct}`;
export const sp = (letter: string, acc: number, oct = 4): Spelled => ({ letter: LETTERS.indexOf(letter as (typeof LETTERS)[number]), acc, oct });

/** Parse "B♭4", "Bb4", "F#3", "C4". Returns null when it is not a note. */
export function parseNote(text: string): Spelled | null {
    const m = /^([A-Ga-g])((?:#|♯|b|♭|x|𝄪|𝄫)*)(-?\d+)?$/.exec(text.trim());
    if (!m) return null;
    let acc = 0;
    for (const ch of m[2]) acc += ch === "#" || ch === "♯" ? 1 : ch === "b" || ch === "♭" ? -1 : ch === "𝄫" ? -2 : 2;
    return { letter: LETTERS.indexOf(m[1].toUpperCase() as (typeof LETTERS)[number]), acc, oct: m[3] === undefined ? 4 : Number(m[3]) };
}

const SHARP_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const FLAT_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
/** Name a MIDI number with sharps or flats, with its octave: midiName(70) = "A♯4", midiName(70, true) = "B♭4" */
export function midiName(m: number, flats = false) {
    return `${(flats ? FLAT_NAMES : SHARP_NAMES)[pcOf(m)]}${Math.floor(m / 12) - 1}`;
}
/** The note on a MIDI key, spelled with sharps or flats. */
export function spellMidi(m: number, flats = false): Spelled {
    const name = (flats ? FLAT_NAMES : SHARP_NAMES)[pcOf(m)];
    const p = parseNote(name + "4")!;
    // an octave belongs to the letter: B♯ and C♭ are not used here, so the octave is simply the MIDI octave
    return { ...p, oct: Math.floor(m / 12) - 1 };
}
/** Black keys have two names. */
export const enharmonicName = (m: number) => (isBlackKey(m) ? `${SHARP_NAMES[pcOf(m)]}/${FLAT_NAMES[pcOf(m)]}` : SHARP_NAMES[pcOf(m)]);

// ---------- the staff ----------
export const diatonicIndex = (n: Spelled) => n.oct * 7 + n.letter;
const BOTTOM_LINE = { treble: diatonicIndex(sp("E", 0, 4)), bass: diatonicIndex(sp("G", 0, 2)) };
/** Steps above the bottom line: 0 is the bottom line, 1 the first space, 8 the top line, -2 and 10 first ledger lines. */
export const staffPosition = (n: Spelled, clef: Clef) => diatonicIndex(n) - BOTTOM_LINE[clef];

const SHARP_ORDER = ["F", "C", "G", "D", "A", "E", "B"];
const FLAT_ORDER = ["B", "E", "A", "D", "G", "C", "F"];
const SHARPS_TREBLE = ["F5", "C5", "G5", "D5", "A4", "E5", "B4"];
const SHARPS_BASS = ["F3", "C3", "G3", "D3", "A2", "E3", "B2"];
const FLATS_TREBLE = ["B4", "E5", "A4", "D5", "G4", "C5", "F4"];
const FLATS_BASS = ["B2", "E3", "A2", "D3", "G2", "C3", "F3"];
/** Staff positions of the key signature symbols, in the order they are written. count > 0 is sharps, < 0 flats. */
export function keySignaturePositions(count: number, clef: Clef) {
    const list = count >= 0 ? (clef === "treble" ? SHARPS_TREBLE : SHARPS_BASS) : clef === "treble" ? FLATS_TREBLE : FLATS_BASS;
    return list.slice(0, Math.abs(count)).map((s) => staffPosition(parseNote(s)!, clef));
}
export const keySignatureLetters = (count: number) => (count >= 0 ? SHARP_ORDER : FLAT_ORDER).slice(0, Math.abs(count));

/** Which clef a note reads best in. */
export const clefOf = (m: number): Clef => (m < 60 ? "bass" : "treble");

// ---------- scales ----------
export type ScaleType = "major" | "natural-minor" | "harmonic-minor" | "melodic-minor";
export const SCALE_STEPS: Record<ScaleType, number[]> = {
    major: [0, 2, 4, 5, 7, 9, 11],
    "natural-minor": [0, 2, 3, 5, 7, 8, 10],
    "harmonic-minor": [0, 2, 3, 5, 7, 8, 11],
    "melodic-minor": [0, 2, 3, 5, 7, 9, 11], // going up. Coming down it is the natural minor.
};
export const SCALE_TITLE: Record<ScaleType, string> = { major: "Major", "natural-minor": "Natural minor", "harmonic-minor": "Harmonic minor", "melodic-minor": "Melodic minor (going up)" };
/** The pattern in whole (W) and half (H) steps, with W+H for the step of three semitones. */
export function stepPattern(type: ScaleType) {
    const s = SCALE_STEPS[type];
    return [...s.slice(1), 12].map((v, i) => v - s[i]).map((d) => (d === 1 ? "H" : d === 2 ? "W" : "W+H"));
}

/** Build a scale from a tonic: each letter is used once, so F major has B♭ and not A♯. Returns 8 notes, tonic to tonic. */
export function buildScale(tonic: Spelled, type: ScaleType): Spelled[] {
    const steps = [...SCALE_STEPS[type], 12];
    const root = midiOf(tonic);
    return steps.map((st, i) => {
        const letterIdx = tonic.letter + i;
        const letter = letterIdx % 7;
        const oct = tonic.oct + Math.floor(letterIdx / 7);
        const natural = 12 * (oct + 1) + LETTER_PC[letter];
        return { letter, oct, acc: root + st - natural };
    });
}

// ---------- keys and the circle of fifths ----------
export type Mode = "major" | "minor";
export const MAJOR_TONICS = ["C", "G", "D", "A", "E", "B", "F♯", "D♭", "A♭", "E♭", "B♭", "F"]; // clockwise on the circle of fifths
export const MINOR_TONICS = ["A", "E", "B", "F♯", "C♯", "G♯", "D♯", "B♭", "F", "C", "G", "D"];
/** Sharps (positive) or flats (negative) at each place of the circle, clockwise from the top. The bottom has 6 sharps or 6 flats. */
export const CIRCLE_COUNTS = [0, 1, 2, 3, 4, 5, 6, -5, -4, -3, -2, -1];
export const CIRCLE_ALT_BOTTOM = { major: "G♭", minor: "E♭" };

const tonicNote = (name: string) => parseNote(name + "4")!;
/** The key signature of a key: the number of sharps (positive) or flats (negative). Works from the scale itself. */
export function keyCount(tonic: string, mode: Mode): number {
    const scale = buildScale(tonicNote(tonic), mode === "major" ? "major" : "natural-minor").slice(0, 7);
    return scale.reduce((sum, n) => sum + n.acc, 0);
}
/** Where a key sits on the circle: 0 is the top (no sharps or flats), going clockwise. Keys with 7 sharps or flats return -1. */
export function circleIndex(tonic: string, mode: Mode): number {
    const c = keyCount(tonic, mode);
    if (Math.abs(c) > 6) return -1;
    return c >= 0 ? c : 12 + c;
}
export const relativeMinor = (majorTonic: string) => letterName(buildScale(tonicNote(majorTonic), "major")[5]);
export const relativeMajor = (minorTonic: string) => letterName(buildScale(tonicNote(minorTonic), "natural-minor")[2]);

// ---------- intervals ----------
export type Quality = "d" | "m" | "P" | "M" | "A";
const PERFECT_NUMBERS = [1, 4, 5, 8];
const BASE_SEMITONES: Record<number, number> = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11, 8: 12 };
const QUALITY_WORD: Record<string, string> = { d: "diminished", m: "minor", P: "perfect", M: "major", A: "augmented", dd: "doubly diminished", AA: "doubly augmented" };
const ORDINAL: Record<number, string> = { 1: "unison", 2: "2nd", 3: "3rd", 4: "4th", 5: "5th", 6: "6th", 7: "7th", 8: "octave" };

export type IntervalInfo = {
    /** Letter-name count, both notes included: C4 to E4 is a 3rd, C4 to E5 a 10th */
    number: number;
    /** 1 to 8 */
    simple: number;
    octaves: number;
    semitones: number;
    /** "M", "m", "P", "A", "d", "AA", "dd" */
    quality: string;
    /** "M3", "P12", "d5" */
    short: string;
    /** "major 3rd", "perfect 5th", "major 10th" */
    long: string;
};
const ordinal = (n: number) => (ORDINAL[n] ?? `${n}th`);

/** The interval from the lower note to the higher note (the two notes may be given in any order). */
export function intervalBetween(a: Spelled, b: Spelled): IntervalInfo {
    let lo = a;
    let hi = b;
    if (diatonicIndex(a) > diatonicIndex(b) || (diatonicIndex(a) === diatonicIndex(b) && midiOf(a) > midiOf(b))) [lo, hi] = [b, a];
    const number = diatonicIndex(hi) - diatonicIndex(lo) + 1;
    const semitones = midiOf(hi) - midiOf(lo);
    const octaves = number >= 2 ? Math.floor((number - 2) / 7) : 0;
    const simple = number === 1 ? 1 : ((number - 2) % 7) + 2;
    const simpleSemis = semitones - 12 * octaves;
    const base = BASE_SEMITONES[simple];
    const diff = simpleSemis - base;
    let quality: string;
    if (PERFECT_NUMBERS.includes(simple)) quality = diff === 0 ? "P" : diff > 0 ? "A".repeat(Math.min(diff, 2)) : "d".repeat(Math.min(-diff, 2));
    else quality = diff === 0 ? "M" : diff === -1 ? "m" : diff > 0 ? "A".repeat(Math.min(diff, 2)) : "d".repeat(Math.min(-diff - 1, 2));
    const word = QUALITY_WORD[quality] ?? quality;
    return { number, simple, octaves, semitones, quality, short: `${quality}${number}`, long: `${word} ${ordinal(number)}` };
}

/** The note above `from` that makes the given interval (for example M3 above B♭4 is D5). */
export function noteAbove(from: Spelled, quality: string, number: number): Spelled {
    const octaves = number >= 2 ? Math.floor((number - 2) / 7) : 0;
    const simple = number === 1 ? 1 : ((number - 2) % 7) + 2;
    const base = BASE_SEMITONES[simple];
    let diff: number;
    if (PERFECT_NUMBERS.includes(simple)) diff = quality === "P" ? 0 : quality[0] === "A" ? quality.length : -quality.length;
    else diff = quality === "M" ? 0 : quality === "m" ? -1 : quality[0] === "A" ? quality.length : -quality.length - 1;
    const semis = base + diff + 12 * octaves;
    const idx = from.letter + number - 1;
    const letter = idx % 7;
    const oct = from.oct + Math.floor(idx / 7);
    const natural = 12 * (oct + 1) + LETTER_PC[letter];
    return { letter, oct, acc: midiOf(from) + semis - natural };
}

/** Interval names used in the ear drills, by id. Semitones count from the lower note. */
export const EAR_INTERVALS: { id: string; semitones: number; short: string; name: string }[] = [
    { id: "m2", semitones: 1, short: "m2", name: "Minor 2nd" },
    { id: "M2", semitones: 2, short: "M2", name: "Major 2nd" },
    { id: "m3", semitones: 3, short: "m3", name: "Minor 3rd" },
    { id: "M3", semitones: 4, short: "M3", name: "Major 3rd" },
    { id: "P4", semitones: 5, short: "P4", name: "Perfect 4th" },
    { id: "TT", semitones: 6, short: "TT", name: "Tritone (A4 or d5)" },
    { id: "P5", semitones: 7, short: "P5", name: "Perfect 5th" },
    { id: "m6", semitones: 8, short: "m6", name: "Minor 6th" },
    { id: "M6", semitones: 9, short: "M6", name: "Major 6th" },
    { id: "m7", semitones: 10, short: "m7", name: "Minor 7th" },
    { id: "M7", semitones: 11, short: "M7", name: "Major 7th" },
    { id: "P8", semitones: 12, short: "P8", name: "Octave" },
];

// ---------- chords ----------
export type ChordQuality = "maj" | "min" | "dim" | "aug" | "maj7" | "dom7" | "min7" | "hdim7" | "dim7";
export const CHORD_QUALITIES: Record<ChordQuality, { name: string; steps: number[]; symbol: string; intervals: string[]; roman: string }> = {
    maj: { name: "Major triad", steps: [0, 4, 7], symbol: "", intervals: ["M3", "P5"], roman: "" },
    min: { name: "Minor triad", steps: [0, 3, 7], symbol: "m", intervals: ["m3", "P5"], roman: "" },
    dim: { name: "Diminished triad", steps: [0, 3, 6], symbol: "°", intervals: ["m3", "d5"], roman: "°" },
    aug: { name: "Augmented triad", steps: [0, 4, 8], symbol: "+", intervals: ["M3", "A5"], roman: "+" },
    maj7: { name: "Major seventh", steps: [0, 4, 7, 11], symbol: "maj7", intervals: ["M3", "P5", "M7"], roman: "7" },
    dom7: { name: "Dominant seventh", steps: [0, 4, 7, 10], symbol: "7", intervals: ["M3", "P5", "m7"], roman: "7" },
    min7: { name: "Minor seventh", steps: [0, 3, 7, 10], symbol: "m7", intervals: ["m3", "P5", "m7"], roman: "7" },
    hdim7: { name: "Half-diminished seventh", steps: [0, 3, 6, 10], symbol: "ø7", intervals: ["m3", "d5", "m7"], roman: "ø7" },
    dim7: { name: "Diminished seventh", steps: [0, 3, 6, 9], symbol: "°7", intervals: ["m3", "d5", "d7"], roman: "°7" },
};
export const TRIADS: ChordQuality[] = ["maj", "min", "dim", "aug"];
export const SEVENTHS: ChordQuality[] = ["maj7", "dom7", "min7", "hdim7", "dim7"];
export const isMinorish = (q: ChordQuality) => q === "min" || q === "dim" || q === "min7" || q === "hdim7" || q === "dim7";

/** The spelled notes of a chord in root position: letters are stacked in thirds (C, E, G, B). */
export function buildChord(root: Spelled, quality: ChordQuality): Spelled[] {
    const rootMidi = midiOf(root);
    return CHORD_QUALITIES[quality].steps.map((st, i) => {
        const idx = root.letter + 2 * i;
        const letter = idx % 7;
        const oct = root.oct + Math.floor(idx / 7);
        const natural = 12 * (oct + 1) + LETTER_PC[letter];
        return { letter, oct, acc: rootMidi + st - natural };
    });
}
/** "C", "Cm", "B♭maj7", "F♯ø7" */
export const chordName = (root: Pick<Spelled, "letter" | "acc">, quality: ChordQuality) => `${letterName(root)}${CHORD_QUALITIES[quality].symbol}`;

/** Move the lowest note up an octave, n times. n = 1 is first inversion. Works on MIDI numbers or spelled notes. */
export function invertMidis(midis: number[], n: number): number[] {
    const out = [...midis].sort((a, b) => a - b);
    for (let i = 0; i < n; i++) out.push(out.shift()! + 12);
    return out;
}
export function invertNotes(notes: Spelled[], n: number): Spelled[] {
    const out = [...notes];
    for (let i = 0; i < n; i++) {
        const first = out.shift()!;
        out.push({ ...first, oct: first.oct + 1 });
    }
    return out;
}

export const INVERSION_NAMES = ["Root position", "First inversion", "Second inversion", "Third inversion"];
export const FIGURES_TRIAD = ["", "6", "6/4"];
export const FIGURES_SEVENTH = ["7", "6/5", "4/3", "4/2"];

export type ChordMatch = { rootPc: number; quality: ChordQuality; inversion: number };
/**
 * Name a chord from the MIDI numbers that sound. Candidates are tried with the lowest note as root first,
 * so symmetrical chords (augmented triads, diminished sevenths) read as root position.
 * C6 and Am7 share their notes: it is read as the seventh chord.
 */
export function identifyChord(midis: number[]): ChordMatch[] {
    const sorted = [...midis].sort((a, b) => a - b);
    const pcs = [...new Set(sorted.map(pcOf))];
    const bass = pcOf(sorted[0]);
    const out: ChordMatch[] = [];
    const roots = [bass, ...pcs.filter((p) => p !== bass)];
    for (const rootPc of roots) {
        for (const quality of [...TRIADS, ...SEVENTHS] as ChordQuality[]) {
            const set = CHORD_QUALITIES[quality].steps.map((s) => (rootPc + s) % 12);
            if (set.length === pcs.length && set.every((p) => pcs.includes(p))) {
                out.push({ rootPc, quality, inversion: set.indexOf(bass) });
            }
        }
    }
    return out;
}

// ---------- chords in a key ----------
export type KeyInfo = { tonic: string; mode: Mode };
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

/** The triad or seventh chord built on a scale degree (1 to 7) using only the notes of the key's scale. For minor keys: pass harmonic = true to raise the 7th (that gives the usual major V). */
export function diatonicChord(key: KeyInfo, degree: number, sevenths = false, harmonic = false): { root: Spelled; quality: ChordQuality; notes: Spelled[] } {
    const type: ScaleType = key.mode === "major" ? "major" : harmonic ? "harmonic-minor" : "natural-minor";
    const scale = buildScale(tonicNote(key.tonic), type).slice(0, 7);
    const pcs = [0, 2, 4, 6].slice(0, sevenths ? 4 : 3).map((o) => midiOf(scale[(degree - 1 + o) % 7]) + 12 * Math.floor((degree - 1 + o) / 7));
    const steps = pcs.map((p) => p - pcs[0]);
    const quality = (Object.keys(CHORD_QUALITIES) as ChordQuality[]).find((q) => {
        const s = CHORD_QUALITIES[q].steps;
        return s.length === steps.length && s.every((v, i) => v === steps[i]);
    })!;
    const root = scale[degree - 1];
    return { root, quality, notes: buildChord(root, quality) };
}

/** Roman numeral for a chord in a key: "V7", "ii", "vii°", "♭VII". Compared with the key's own scale (major, or natural minor). */
export function romanNumeral(key: KeyInfo, root: Spelled, quality: ChordQuality): string {
    const tonic = tonicNote(key.tonic);
    const scale = buildScale(tonic, key.mode === "major" ? "major" : "natural-minor");
    const degree = ((root.letter - tonic.letter + 7) % 7) + 1;
    const inScale = scale[degree - 1];
    const accDiff = root.acc - inScale.acc;
    const prefix = accDiff === 0 ? "" : accDiff > 0 ? "♯".repeat(accDiff) : "♭".repeat(-accDiff);
    const base = ROMAN[degree - 1];
    const lower = isMinorish(quality);
    return `${prefix}${lower ? base.toLowerCase() : base}${CHORD_QUALITIES[quality].roman}`;
}

export type Progression = { id: string; title: string; numerals: string[]; mode: Mode; note: string };
export const PROGRESSIONS: Progression[] = [
    { id: "I-IV-V-I", title: "I–IV–V–I", numerals: ["I", "IV", "V", "I"], mode: "major", note: "The classic cadence: home, away, tension, home." },
    { id: "ii-V-I", title: "ii–V–I", numerals: ["ii", "V", "I"], mode: "major", note: "Very common in jazz and classical music." },
    { id: "vi-IV-I-V", title: "vi–IV–I–V", numerals: ["vi", "IV", "I", "V"], mode: "major", note: "A generic loop. Many tunes can use it." },
    { id: "i-iv-V-i", title: "i–iv–V–i", numerals: ["i", "iv", "V", "i"], mode: "minor", note: "A minor-key cadence with the raised 7th in the V chord." },
];
/** The notes of a chord written as a roman numeral in a key ("V" or "ii" or "V7"). Minor keys use the raised 7th for V. */
export function chordFromNumeral(key: KeyInfo, numeral: string): { root: Spelled; quality: ChordQuality; notes: Spelled[]; name: string } {
    const base = numeral.replace(/[°+ø7]/g, "");
    const degree = ROMAN.indexOf(base.toUpperCase()) + 1;
    const seventh = numeral.includes("7");
    const harmonic = key.mode === "minor" && degree === 5;
    const c = diatonicChord(key, degree, seventh, harmonic);
    return { ...c, name: chordName(c.root, c.quality) };
}
/** Spelled chord names of a progression in a key: realize(G, I-IV-V-I) = ["G","C","D","G"] */
export const realizeProgression = (key: KeyInfo, numerals: string[]) => numerals.map((n) => chordFromNumeral(key, n).name);

// ---------- rhythm ----------
/** Durations in sixteenth notes. */
export type NoteValue = { id: string; name: string; units: number; beats: string; symbol: string };
export const NOTE_VALUES: NoteValue[] = [
    { id: "whole", name: "Whole note", units: 16, beats: "4", symbol: "𝅝" },
    { id: "dotted-half", name: "Dotted half note", units: 12, beats: "3", symbol: "𝅗𝅥." },
    { id: "half", name: "Half note", units: 8, beats: "2", symbol: "𝅗𝅥" },
    { id: "dotted-quarter", name: "Dotted quarter note", units: 6, beats: "1½", symbol: "♩." },
    { id: "quarter", name: "Quarter note", units: 4, beats: "1", symbol: "♩" },
    { id: "dotted-eighth", name: "Dotted eighth note", units: 3, beats: "¾", symbol: "♪." },
    { id: "eighth", name: "Eighth note", units: 2, beats: "½", symbol: "♪" },
    { id: "sixteenth", name: "Sixteenth note", units: 1, beats: "¼", symbol: "𝅘𝅥𝅯" },
];
export type TimeSig = { id: string; top: number; bottom: number; beatsPerBar: number; units: number; feel: string };
/** Units per bar: top × (16 / bottom). 6/8 has six eighth notes, felt as two groups of three. */
export const timeSig = (top: number, bottom: number): TimeSig => ({
    id: `${top}/${bottom}`,
    top,
    bottom,
    beatsPerBar: top === 6 && bottom === 8 ? 2 : top,
    units: top * (16 / bottom),
    feel: top === 6 && bottom === 8 ? "Two beats, each split in three: ONE-two-three FOUR-five-six" : top === 3 ? "Three beats: ONE two three" : top === 2 ? "Two beats: ONE two" : "Four beats: ONE two THREE four",
});
export const TIME_SIGS = [timeSig(2, 4), timeSig(3, 4), timeSig(4, 4), timeSig(6, 8)];

/** Eighth-note slots in a bar for the rhythm drills: 4/4 has 8, 3/4 has 6, 6/8 has 6, 2/4 has 4. */
export const slotsPerBar = (ts: TimeSig) => ts.units / 2;
/** Turn onsets (true = a note starts in that eighth-note slot) into note lengths in eighth notes. A leading rest is included. */
export function onsetsToLengths(onsets: boolean[]): { slots: number; rest: boolean }[] {
    const out: { slots: number; rest: boolean }[] = [];
    const first = onsets.indexOf(true);
    if (first === -1) return [{ slots: onsets.length, rest: true }];
    if (first > 0) out.push({ slots: first, rest: true });
    let start = first;
    for (let i = first + 1; i <= onsets.length; i++) {
        if (i === onsets.length || onsets[i]) {
            out.push({ slots: i - start, rest: false });
            start = i;
        }
    }
    return out;
}
/** The usual name of a length in eighth notes. */
export const lengthName = (slots: number) => ({ 1: "eighth", 2: "quarter", 3: "dotted quarter", 4: "half", 6: "dotted half", 8: "whole" })[slots] ?? `${slots} eighths tied`;

// ---------- words ----------
export const DYNAMICS = [
    { sym: "pp", word: "pianissimo", meaning: "very soft" },
    { sym: "p", word: "piano", meaning: "soft" },
    { sym: "mp", word: "mezzo piano", meaning: "medium soft" },
    { sym: "mf", word: "mezzo forte", meaning: "medium loud" },
    { sym: "f", word: "forte", meaning: "loud" },
    { sym: "ff", word: "fortissimo", meaning: "very loud" },
    { sym: "cresc.", word: "crescendo", meaning: "gradually louder" },
    { sym: "dim.", word: "diminuendo", meaning: "gradually softer" },
];
export const TEMPO_WORDS = [
    { word: "Largo", meaning: "very slow and broad", bpm: "about 40–66" },
    { word: "Adagio", meaning: "slow", bpm: "about 44–76" },
    { word: "Andante", meaning: "walking pace", bpm: "about 56–108" },
    { word: "Moderato", meaning: "moderate", bpm: "about 108–120" },
    { word: "Allegro", meaning: "fast and bright", bpm: "about 120–156" },
    { word: "Presto", meaning: "very fast", bpm: "about 168–200" },
    { word: "Ritardando", meaning: "gradually slower", bpm: "" },
    { word: "Accelerando", meaning: "gradually faster", bpm: "" },
];
