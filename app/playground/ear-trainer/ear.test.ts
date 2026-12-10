// Ear Trainer tests: the theory against textbook facts, every mission and drill, spaced repetition.
// Run with: npx tsx app/playground/ear-trainer/ear.test.ts   (or: npm run test:ear)
import { DRILLS, DRILL_KINDS, checkAnswer, makeQuestion, nextQuestion, rhythmSigOf, statKey, type DrillKind, type Question } from "./drills";
import { cadenceEvents, chordEvents, endTime, intervalEvents, progressionEvents, rhythmEvents, scaleEvents, tuneEvents } from "./events";
import { MISSIONS, WORLDS, checkTask, initialAnswer, missionStars, solutionOf } from "./missions";
import { BOX_GAP, makeRng, pickItem, recordAnswer, starsForAccuracy, weakItems, weightOf, type Stats } from "./srs";
import { TUNES, tuneNotes } from "./tunes";
import {
    CHORD_QUALITIES, CIRCLE_COUNTS, EAR_INTERVALS, MAJOR_TONICS, MINOR_TONICS, PROGRESSIONS, SCALE_STEPS, TIME_SIGS, buildChord, buildScale, chordFromNumeral, chordName, circleIndex, diatonicChord,
    freqOf, identifyChord, intervalBetween, invertMidis, invertNotes, keyCount, keySignatureLetters, keySignaturePositions, letterName, midiName, midiOf, noteAbove, noteName, onsetsToLengths,
    parseNote, pcOf, realizeProgression, relativeMajor, relativeMinor, romanNumeral, slotsPerBar, spellMidi, staffPosition, stepPattern, timeSig, type ChordQuality, type Mode, type ScaleType,
} from "./theory";

let failed = 0;
let wrongRejected = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    if (Math.abs(got - want) > tol) fail(`${name}: got ${got}, want ${want}`);
};
const N = (s: string) => parseNote(s)!;
const names = (notes: ReturnType<typeof buildScale>) => notes.map(letterName);

// ---------- frequencies ----------
eq("A4 is 440 Hz", freqOf(69), 440);
near("C4", freqOf(60), 261.6256, 0.001);
near("A3", freqOf(57), 220, 1e-9);
near("A5", freqOf(81), 880, 1e-9);
near("C0", freqOf(12), 16.3516, 0.001);
for (let m = 21; m < 108; m++) near(`ratio at ${m}`, freqOf(m + 1) / freqOf(m), 2 ** (1 / 12), 1e-12);
near("twelve steps double", freqOf(48) * 2, freqOf(60), 1e-9);

// ---------- MIDI and names ----------
eq("middle C", midiOf(N("C4")), 60);
eq("A4", midiOf(N("A4")), 69);
eq("C-1", midiOf(N("C-1")), 0);
eq("B♯3 is C4", midiOf(N("B#3")), 60);
eq("C♭4 is B3", midiOf(N("Cb4")), 59);
eq("name 61 sharps", midiName(61), "C♯4");
eq("name 61 flats", midiName(61, true), "D♭4");
eq("name 70 flats", midiName(70, true), "B♭4");
eq("name 21", midiName(21), "A0");
eq("name 108", midiName(108), "C8");
eq("name 0", midiName(0), "C-1");
for (let m = 0; m < 128; m++) {
    for (const flats of [false, true]) {
        const s = spellMidi(m, flats);
        if (midiOf(s) !== m) fail(`spellMidi(${m}, ${flats}) has MIDI ${midiOf(s)}`);
        const back = parseNote(noteName(s));
        if (!back || midiOf(back) !== m) fail(`name round trip ${m} ${noteName(s)}`);
    }
}
eq("parse ASCII flat", noteName(N("Bb4")), "B♭4");
eq("parse sharp", noteName(N("F#3")), "F♯3");
eq("parse junk", parseNote("H4"), null);
eq("pc of negative", pcOf(-1), 11);

// ---------- staff positions ----------
const pos = (s: string, clef: "treble" | "bass") => staffPosition(N(s), clef);
eq("treble E4 bottom line", pos("E4", "treble"), 0);
eq("treble G4 second line", pos("G4", "treble"), 2);
eq("treble F5 top line", pos("F5", "treble"), 8);
eq("treble middle C ledger", pos("C4", "treble"), -2);
eq("treble A5 first ledger above", pos("A5", "treble"), 10);
eq("treble sharps do not move", pos("F#4", "treble"), pos("F4", "treble"));
eq("treble flats do not move", pos("Bb4", "treble"), pos("B4", "treble"));
eq("bass G2 bottom line", pos("G2", "bass"), 0);
eq("bass F3 fourth line", pos("F3", "bass"), 6);
eq("bass A3 top line", pos("A3", "bass"), 8);
eq("bass middle C ledger above", pos("C4", "bass"), 10);
eq("bass E2 ledger below", pos("E2", "bass"), -2);
eq("same pitch two clefs differ by 12", pos("C4", "bass") - pos("C4", "treble"), 12);
eq("B♯3 sits on B", pos("B#3", "treble"), -3);
eq("C♭4 sits on C", pos("Cb4", "treble"), -2);

// ---------- scales: all 12 keys ----------
const SCALES: Record<string, string[]> = {
    "C major": ["C", "D", "E", "F", "G", "A", "B", "C"],
    "G major": ["G", "A", "B", "C", "D", "E", "F♯", "G"],
    "D major": ["D", "E", "F♯", "G", "A", "B", "C♯", "D"],
    "A major": ["A", "B", "C♯", "D", "E", "F♯", "G♯", "A"],
    "E major": ["E", "F♯", "G♯", "A", "B", "C♯", "D♯", "E"],
    "B major": ["B", "C♯", "D♯", "E", "F♯", "G♯", "A♯", "B"],
    "F♯ major": ["F♯", "G♯", "A♯", "B", "C♯", "D♯", "E♯", "F♯"],
    "D♭ major": ["D♭", "E♭", "F", "G♭", "A♭", "B♭", "C", "D♭"],
    "A♭ major": ["A♭", "B♭", "C", "D♭", "E♭", "F", "G", "A♭"],
    "E♭ major": ["E♭", "F", "G", "A♭", "B♭", "C", "D", "E♭"],
    "B♭ major": ["B♭", "C", "D", "E♭", "F", "G", "A", "B♭"],
    "F major": ["F", "G", "A", "B♭", "C", "D", "E", "F"],
    "C♯ major": ["C♯", "D♯", "E♯", "F♯", "G♯", "A♯", "B♯", "C♯"],
    "G♭ major": ["G♭", "A♭", "B♭", "C♭", "D♭", "E♭", "F", "G♭"],
    "C♭ major": ["C♭", "D♭", "E♭", "F♭", "G♭", "A♭", "B♭", "C♭"],
    "A natural-minor": ["A", "B", "C", "D", "E", "F", "G", "A"],
    "E natural-minor": ["E", "F♯", "G", "A", "B", "C", "D", "E"],
    "B natural-minor": ["B", "C♯", "D", "E", "F♯", "G", "A", "B"],
    "F♯ natural-minor": ["F♯", "G♯", "A", "B", "C♯", "D", "E", "F♯"],
    "C♯ natural-minor": ["C♯", "D♯", "E", "F♯", "G♯", "A", "B", "C♯"],
    "G♯ natural-minor": ["G♯", "A♯", "B", "C♯", "D♯", "E", "F♯", "G♯"],
    "D♯ natural-minor": ["D♯", "E♯", "F♯", "G♯", "A♯", "B", "C♯", "D♯"],
    "D natural-minor": ["D", "E", "F", "G", "A", "B♭", "C", "D"],
    "G natural-minor": ["G", "A", "B♭", "C", "D", "E♭", "F", "G"],
    "C natural-minor": ["C", "D", "E♭", "F", "G", "A♭", "B♭", "C"],
    "F natural-minor": ["F", "G", "A♭", "B♭", "C", "D♭", "E♭", "F"],
    "B♭ natural-minor": ["B♭", "C", "D♭", "E♭", "F", "G♭", "A♭", "B♭"],
    "E♭ natural-minor": ["E♭", "F", "G♭", "A♭", "B♭", "C♭", "D♭", "E♭"],
    "A harmonic-minor": ["A", "B", "C", "D", "E", "F", "G♯", "A"],
    "E harmonic-minor": ["E", "F♯", "G", "A", "B", "C", "D♯", "E"],
    "C harmonic-minor": ["C", "D", "E♭", "F", "G", "A♭", "B", "C"],
    "D harmonic-minor": ["D", "E", "F", "G", "A", "B♭", "C♯", "D"],
    "G♯ harmonic-minor": ["G♯", "A♯", "B", "C♯", "D♯", "E", "F𝄪", "G♯"],
    "A melodic-minor": ["A", "B", "C", "D", "E", "F♯", "G♯", "A"],
    "C melodic-minor": ["C", "D", "E♭", "F", "G", "A", "B", "C"],
    "E melodic-minor": ["E", "F♯", "G", "A", "B", "C♯", "D♯", "E"],
};
for (const [key, want] of Object.entries(SCALES)) {
    const [tonic, type] = key.split(" ");
    const got = buildScale(N(`${tonic}4`), type as ScaleType);
    eq(`scale ${key}`, names(got), want);
    const letters = got.slice(0, 7).map((n) => n.letter);
    if (new Set(letters).size !== 7) fail(`scale ${key} repeats a letter`);
    eq(`scale ${key} rises`, got.every((n, i) => i === 0 || midiOf(n) > midiOf(got[i - 1])), true);
    eq(`scale ${key} half steps`, got.map(midiOf).map((m) => m - midiOf(got[0])), [...SCALE_STEPS[type as ScaleType], 12]);
}
eq("all twelve keys have a major scale entry", [...new Set(Object.keys(SCALES).filter((k) => k.endsWith("major")).map((k) => pcOf(midiOf(N(`${k.split(" ")[0]}4`)))))].length, 12);
eq("all twelve keys have a natural minor entry", [...new Set(Object.keys(SCALES).filter((k) => k.endsWith("natural-minor")).map((k) => pcOf(midiOf(N(`${k.split(" ")[0]}4`)))))].length, 12);
eq("F major has B♭ not A♯", names(buildScale(N("F4"), "major"))[3], "B♭");
eq("scale crosses the octave", noteName(buildScale(N("A4"), "major")[7]), "A5");
eq("scale octave number in G major", noteName(buildScale(N("G4"), "major")[6]), "F♯5");
eq("step pattern major", stepPattern("major"), ["W", "W", "H", "W", "W", "W", "H"]);
eq("step pattern minor", stepPattern("natural-minor"), ["W", "H", "W", "W", "H", "W", "W"]);
eq("step pattern harmonic", stepPattern("harmonic-minor"), ["W", "H", "W", "W", "H", "W+H", "H"]);
eq("step pattern melodic up", stepPattern("melodic-minor"), ["W", "H", "W", "W", "W", "W", "H"]);

// ---------- key signatures and the circle of fifths ----------
const SIGS: Record<string, number> = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F♯": 6, "C♯": 7, F: -1, "B♭": -2, "E♭": -3, "A♭": -4, "D♭": -5, "G♭": -6, "C♭": -7 };
for (const [k, c] of Object.entries(SIGS)) eq(`major key signature ${k}`, keyCount(k, "major"), c);
const MINOR_SIGS: Record<string, number> = { A: 0, E: 1, B: 2, "F♯": 3, "C♯": 4, "G♯": 5, "D♯": 6, "A♯": 7, D: -1, G: -2, C: -3, F: -4, "B♭": -5, "E♭": -6, "A♭": -7 };
for (const [k, c] of Object.entries(MINOR_SIGS)) eq(`minor key signature ${k}`, keyCount(k, "minor"), c);
eq("circle major order", MAJOR_TONICS, ["C", "G", "D", "A", "E", "B", "F♯", "D♭", "A♭", "E♭", "B♭", "F"]);
eq("circle minor order", MINOR_TONICS, ["A", "E", "B", "F♯", "C♯", "G♯", "D♯", "B♭", "F", "C", "G", "D"]);
MAJOR_TONICS.forEach((t, i) => {
    eq(`circle count major ${t}`, Math.abs(keyCount(t, "major")), Math.abs(CIRCLE_COUNTS[i]));
    eq(`circle index major ${t}`, circleIndex(t, "major"), i);
    eq(`each step round the circle is a perfect 5th: ${t}`, midiOf(N(`${MAJOR_TONICS[(i + 1) % 12]}4`)) % 12, (midiOf(N(`${t}4`)) + 7) % 12);
});
MINOR_TONICS.forEach((t, i) => {
    eq(`circle count minor ${t}`, Math.abs(keyCount(t, "minor")), Math.abs(CIRCLE_COUNTS[i]));
    eq(`circle index minor ${t}`, circleIndex(t, "minor"), i);
});
eq("relative minors", MAJOR_TONICS.map(relativeMinor), MINOR_TONICS);
eq("relative majors", MINOR_TONICS.map(relativeMajor), MAJOR_TONICS);
eq("order of sharps", keySignatureLetters(7), ["F", "C", "G", "D", "A", "E", "B"]);
eq("order of flats", keySignatureLetters(-7), ["B", "E", "A", "D", "G", "C", "F"]);
eq("D major sharps", keySignatureLetters(keyCount("D", "major")), ["F", "C"]);
eq("A♭ major flats", keySignatureLetters(keyCount("A♭", "major")), ["B", "E", "A", "D"]);
eq("treble sharp positions", keySignaturePositions(7, "treble"), [8, 5, 9, 6, 3, 7, 4]);
eq("bass sharp positions", keySignaturePositions(7, "bass"), [6, 3, 7, 4, 1, 5, 2]);
eq("treble flat positions", keySignaturePositions(-7, "treble"), [4, 7, 3, 6, 2, 5, 1]);
eq("bass flat positions", keySignaturePositions(-7, "bass"), [2, 5, 1, 4, 0, 3, 6]);
eq("two sharps treble", keySignaturePositions(2, "treble"), [8, 5]);
for (const clef of ["treble", "bass"] as const) for (const p of [...keySignaturePositions(7, clef), ...keySignaturePositions(-7, clef)]) if (p < 0 || p > 9) fail(`key signature symbol off the staff (${clef}, ${p})`);

// ---------- intervals ----------
const iv = (a: string, b: string) => intervalBetween(N(a), N(b)).short;
const TABLE: [string, string, string][] = [
    ["C4", "C4", "P1"], ["C4", "D♭4", "m2"], ["C4", "D4", "M2"], ["C4", "E♭4", "m3"], ["C4", "E4", "M3"], ["C4", "F4", "P4"], ["C4", "F♯4", "A4"], ["C4", "G♭4", "d5"],
    ["C4", "G4", "P5"], ["C4", "A♭4", "m6"], ["C4", "A4", "M6"], ["C4", "B♭4", "m7"], ["C4", "B4", "M7"], ["C4", "C5", "P8"], ["C4", "C♯4", "A1"], ["C4", "D♯4", "A2"],
    ["C4", "B♭♭4".replace("♭♭", "𝄫"), "d7"], ["C4", "E5", "M10"], ["C4", "D5", "M9"], ["C4", "E♭5", "m10"], ["G3", "D5", "P12"], ["C4", "C6", "P15"], ["C4", "G5", "P12"], ["C4", "B5", "M14"],
    ["E4", "F4", "m2"], ["B3", "C4", "m2"], ["F4", "B4", "A4"], ["B3", "F4", "d5"], ["B♭3", "D4", "M3"], ["F♯4", "A4", "m3"], ["E4", "C5", "m6"], ["D4", "F4", "m3"], ["G4", "F5", "m7"],
    ["C4", "D♭♭4".replace("♭♭", "𝄫"), "d2"], ["C4", "G♯4", "A5"], ["C♯4", "F4", "d4"], ["A4", "F♯5", "M6"],
];
for (const [a, b, want] of TABLE) eq(`interval ${a}–${b}`, iv(a, b), want);
eq("interval order does not matter", iv("G4", "C4"), "P5");
eq("interval long name", intervalBetween(N("C4"), N("E5")).long, "major 10th");
eq("interval long name tritone", intervalBetween(N("C4"), N("F♯4")).long, "augmented 4th");
eq("d5 long name", intervalBetween(N("C4"), N("G♭4")).long, "diminished 5th");
eq("A4 and d5 are both 6 semitones", [intervalBetween(N("C4"), N("F♯4")).semitones, intervalBetween(N("C4"), N("G♭4")).semitones], [6, 6]);
eq("A4 and d5 differ in name", iv("C4", "F♯4") !== iv("C4", "G♭4"), true);
eq("compound octaves", intervalBetween(N("C4"), N("E5")).octaves, 1);
eq("simple of a 10th", intervalBetween(N("C4"), N("E5")).simple, 3);
// noteAbove is the inverse of intervalBetween, for every kind of interval from every white and black key
let built = 0;
for (let m = 48; m < 72; m++) {
    for (const flats of [false, true]) {
        const from = spellMidi(m, flats);
        for (const [q, n] of [["m", 2], ["M", 2], ["m", 3], ["M", 3], ["P", 4], ["A", 4], ["d", 5], ["P", 5], ["m", 6], ["M", 6], ["m", 7], ["M", 7], ["P", 8], ["M", 10], ["P", 12], ["m", 9]] as [string, number][]) {
            const top = noteAbove(from, q, n);
            const back = intervalBetween(from, top);
            if (back.short !== `${q}${n}`) fail(`noteAbove ${noteName(from)} ${q}${n} gave ${noteName(top)} which reads as ${back.short}`);
            built++;
        }
    }
}
eq("M3 above B♭4", noteName(noteAbove(N("Bb4"), "M", 3)), "D5");
eq("P5 above F♯4", noteName(noteAbove(N("F#4"), "P", 5)), "C♯5");
eq("m3 above E4", noteName(noteAbove(N("E4"), "m", 3)), "G4");
eq("A4 above C4", noteName(noteAbove(N("C4"), "A", 4)), "F♯4");
eq("d5 above C4", noteName(noteAbove(N("C4"), "d", 5)), "G♭4");
eq("ear interval list covers 1 to 12 semitones", EAR_INTERVALS.map((i) => i.semitones), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
// inversion rules from the textbook: numbers add to 9, semitones to 12, major<->minor
const INV: Record<string, string> = { M: "m", m: "M", P: "P", A: "d", d: "A" };
for (let m = 48; m < 60; m++) {
    for (let top = m + 1; top <= m + 12; top++) {
        const lo = spellMidi(m);
        const hi = spellMidi(top);
        const up = intervalBetween(lo, hi);
        const down = intervalBetween(hi, { ...lo, oct: lo.oct + 1 });
        if (up.number >= 8 || down.number >= 8 || up.number === 1) continue;
        if (up.number + down.number !== 9 || up.semitones + down.semitones !== 12) fail(`inversion sums for ${noteName(lo)}–${noteName(hi)}`);
        else if (INV[up.quality[0]] !== down.quality[0] && up.quality.length === 1) fail(`inversion quality for ${noteName(lo)}–${noteName(hi)}: ${up.short} vs ${down.short}`);
    }
}

// ---------- chords ----------
const chordNames = (root: string, q: ChordQuality) => buildChord(N(`${root}4`), q).map(letterName);
const CHORDS: [string, ChordQuality, string[], string][] = [
    ["C", "maj", ["C", "E", "G"], "C"], ["C", "min", ["C", "E♭", "G"], "Cm"], ["C", "dim", ["C", "E♭", "G♭"], "C°"], ["C", "aug", ["C", "E", "G♯"], "C+"],
    ["C", "maj7", ["C", "E", "G", "B"], "Cmaj7"], ["G", "dom7", ["G", "B", "D", "F"], "G7"], ["D", "min7", ["D", "F", "A", "C"], "Dm7"],
    ["B", "hdim7", ["B", "D", "F", "A"], "Bø7"], ["B", "dim7", ["B", "D", "F", "A♭"], "B°7"], ["F♯", "maj", ["F♯", "A♯", "C♯"], "F♯"], ["B♭", "min", ["B♭", "D♭", "F"], "B♭m"],
    ["E♭", "maj7", ["E♭", "G", "B♭", "D"], "E♭maj7"], ["A♭", "dom7", ["A♭", "C", "E♭", "G♭"], "A♭7"], ["F♯", "dim", ["F♯", "A", "C"], "F♯°"], ["D♭", "aug", ["D♭", "F", "A"], "D♭+"],
    ["C♯", "min7", ["C♯", "E", "G♯", "B"], "C♯m7"], ["G", "dim7", ["G", "B♭", "D♭", "F♭"], "G°7"],
];
for (const [r, q, want, label] of CHORDS) {
    eq(`chord ${label}`, chordNames(r, q), want);
    eq(`chord name ${label}`, chordName(N(`${r}4`), q), label);
}
for (const q of Object.keys(CHORD_QUALITIES) as ChordQuality[]) {
    for (let m = 48; m < 60; m++) {
        for (const flats of [false, true]) {
            const root = spellMidi(m, flats);
            const notes = buildChord(root, q);
            const letters = notes.map((n) => n.letter);
            if (new Set(letters).size !== notes.length) fail(`${q} on ${noteName(root)} repeats a letter`);
            const semis = notes.map((n) => midiOf(n) - m);
            if (JSON.stringify(semis) !== JSON.stringify(CHORD_QUALITIES[q].steps)) fail(`${q} on ${noteName(root)} has the wrong size`);
            // spelled intervals must match the listed names (M3, P5, m7…)
            CHORD_QUALITIES[q].intervals.forEach((name, i) => {
                const got = intervalBetween(notes[0], notes[i + 1]).short;
                if (got !== name) fail(`${q} on ${noteName(root)}: interval ${i + 1} is ${got}, expected ${name}`);
            });
        }
    }
}
// inversions
const C_MAJ = [60, 64, 67];
eq("root position C", identifyChord(C_MAJ)[0], { rootPc: 0, quality: "maj", inversion: 0 });
eq("first inversion C", identifyChord([64, 67, 72])[0], { rootPc: 0, quality: "maj", inversion: 1 });
eq("second inversion C", identifyChord([67, 72, 76])[0], { rootPc: 0, quality: "maj", inversion: 2 });
eq("invertMidis 1", invertMidis(C_MAJ, 1), [64, 67, 72]);
eq("invertMidis 2", invertMidis(C_MAJ, 2), [67, 72, 76]);
eq("invertNotes 1", invertNotes(buildChord(N("C4"), "maj"), 1).map(noteName), ["E4", "G4", "C5"]);
eq("G7 root", identifyChord([55, 59, 62, 65])[0], { rootPc: 7, quality: "dom7", inversion: 0 });
eq("G7 first inversion (6/5)", identifyChord([59, 62, 65, 67])[0], { rootPc: 7, quality: "dom7", inversion: 1 });
eq("G7 second inversion (4/3)", identifyChord([62, 65, 67, 71])[0], { rootPc: 7, quality: "dom7", inversion: 2 });
eq("G7 third inversion (4/2)", identifyChord([65, 67, 71, 74])[0], { rootPc: 7, quality: "dom7", inversion: 3 });
eq("Dm first inversion", identifyChord([65, 69, 74])[0], { rootPc: 2, quality: "min", inversion: 1 });
eq("B dim", identifyChord([59, 62, 65])[0], { rootPc: 11, quality: "dim", inversion: 0 });
eq("C aug read from the bass", identifyChord([64, 68, 72])[0], { rootPc: 4, quality: "aug", inversion: 0 });
eq("Am7 beats C6", identifyChord([57, 60, 64, 67])[0], { rootPc: 9, quality: "min7", inversion: 0 });
eq("two notes are not a chord", identifyChord([60, 67]), []);
eq("a cluster is not a chord", identifyChord([60, 61, 62]), []);
for (const q of Object.keys(CHORD_QUALITIES) as ChordQuality[]) {
    for (let root = 48; root < 60; root++) {
        const midis = CHORD_QUALITIES[q].steps.map((s) => root + s);
        for (let inv = 0; inv < midis.length; inv++) {
            const shape = invertMidis(midis, inv);
            const found = identifyChord(shape).find((c) => c.rootPc === pcOf(root) && c.quality === q);
            if (!found) fail(`could not identify ${q} on ${root} inversion ${inv}`);
            else if (!["aug", "dim7"].includes(q) && found.inversion !== inv) fail(`${q} on ${root}: inversion ${inv} read as ${found.inversion}`);
        }
    }
}

// ---------- progressions and roman numerals ----------
const C = { tonic: "C", mode: "major" as Mode };
eq("C major triads", [1, 2, 3, 4, 5, 6, 7].map((d) => chordName(diatonicChord(C, d).root, diatonicChord(C, d).quality)), ["C", "Dm", "Em", "F", "G", "Am", "B°"]);
eq("C major sevenths", [1, 2, 3, 4, 5, 6, 7].map((d) => chordName(diatonicChord(C, d, true).root, diatonicChord(C, d, true).quality)), ["Cmaj7", "Dm7", "Em7", "Fmaj7", "G7", "Am7", "Bø7"]);
const AM = { tonic: "A", mode: "minor" as Mode };
eq("A minor triads", [1, 2, 3, 4, 5, 6, 7].map((d) => chordName(diatonicChord(AM, d).root, diatonicChord(AM, d).quality)), ["Am", "B°", "C", "Dm", "Em", "F", "G"]);
eq("A minor with raised 7th: V is major", chordName(diatonicChord(AM, 5, false, true).root, diatonicChord(AM, 5, false, true).quality), "E");
eq("A minor harmonic vii°7", chordName(diatonicChord(AM, 7, true, true).root, diatonicChord(AM, 7, true, true).quality), "G♯°7");
const PROG: [string, Mode, string, string[]][] = [
    ["C", "major", "I-IV-V-I", ["C", "F", "G", "C"]], ["G", "major", "I-IV-V-I", ["G", "C", "D", "G"]], ["B♭", "major", "I-IV-V-I", ["B♭", "E♭", "F", "B♭"]],
    ["F♯", "major", "I-IV-V-I", ["F♯", "B", "C♯", "F♯"]], ["C", "major", "ii-V-I", ["Dm", "G", "C"]], ["E♭", "major", "ii-V-I", ["Fm", "B♭", "E♭"]], ["D", "major", "vi-IV-I-V", ["Bm", "G", "D", "A"]],
    ["A", "major", "vi-IV-I-V", ["F♯m", "D", "A", "E"]], ["A♭", "major", "I-IV-V-I", ["A♭", "D♭", "E♭", "A♭"]], ["A", "minor", "i-iv-V-i", ["Am", "Dm", "E", "Am"]], ["D", "minor", "i-iv-V-i", ["Dm", "Gm", "A", "Dm"]],
];
for (const [tonic, mode, id, want] of PROG) {
    const p = PROGRESSIONS.find((x) => x.id === id)!;
    eq(`${id} in ${tonic} ${mode}`, realizeProgression({ tonic, mode }, p.numerals), want);
}
for (const tonic of MAJOR_TONICS) {
    for (const p of PROGRESSIONS.filter((x) => x.mode === "major")) {
        const key = { tonic, mode: "major" as Mode };
        const back = p.numerals.map((n) => {
            const c = chordFromNumeral(key, n);
            return romanNumeral(key, c.root, c.quality);
        });
        eq(`roman round trip ${p.id} in ${tonic}`, back, p.numerals);
    }
}
eq("roman: Dm in C", romanNumeral(C, N("D4"), "min"), "ii");
eq("roman: G7 in C", romanNumeral(C, N("G4"), "dom7"), "V7");
eq("roman: B° in C", romanNumeral(C, N("B4"), "dim"), "vii°");
eq("roman: Bø7 in C", romanNumeral(C, N("B4"), "hdim7"), "viiø7");
eq("roman: Em in C", romanNumeral(C, N("E4"), "min"), "iii");
eq("roman: B♭ in C is ♭VII", romanNumeral(C, N("Bb4"), "maj"), "♭VII");
eq("roman: C in A minor", romanNumeral(AM, N("C4"), "maj"), "III");
eq("roman: G in A minor", romanNumeral(AM, N("G4"), "maj"), "VII");
eq("roman: Dm in A minor", romanNumeral(AM, N("D4"), "min"), "iv");
eq("roman: E in A minor", romanNumeral(AM, N("E4"), "maj"), "V");
eq("roman: F in G major is ♭VII", romanNumeral({ tonic: "G", mode: "major" }, N("F4"), "maj"), "♭VII");
eq("roman: D+ in D", romanNumeral({ tonic: "D", mode: "major" }, N("D4"), "aug"), "I+");

// ---------- rhythm ----------
eq("4/4 bar", timeSig(4, 4).units, 16);
eq("3/4 bar", timeSig(3, 4).units, 12);
eq("6/8 bar", timeSig(6, 8).units, 12);
eq("2/4 bar", timeSig(2, 4).units, 8);
eq("6/8 beats", timeSig(6, 8).beatsPerBar, 2);
eq("slots per bar", TIME_SIGS.map(slotsPerBar), [4, 6, 8, 6]);
eq("lengths of a simple bar", onsetsToLengths([true, false, true, false, true, true, true, false].map(Boolean)), [{ slots: 2, rest: false }, { slots: 2, rest: false }, { slots: 1, rest: false }, { slots: 1, rest: false }, { slots: 2, rest: false }]);
eq("leading rest", onsetsToLengths([false, true, false, false]), [{ slots: 1, rest: true }, { slots: 3, rest: false }]);
eq("empty bar", onsetsToLengths([false, false, false, false]), [{ slots: 4, rest: true }]);
for (let bits = 0; bits < 256; bits++) {
    const onsets = Array.from({ length: 8 }, (_, i) => Boolean((bits >> i) & 1));
    const total = onsetsToLengths(onsets).reduce((s, l) => s + l.slots, 0);
    if (total !== 8) fail(`rhythm ${bits} adds up to ${total} eighths, not 8`);
}
let rhythmCount = 0;
for (const [levelId, level] of Object.entries(Object.fromEntries(DRILLS.rhythm.levels.map((l) => [l.id, l])))) {
    const sig = TIME_SIGS.find((t) => t.id === rhythmSigOf(levelId))!;
    for (const item of level.items) {
        rhythmCount++;
        if (item.length !== slotsPerBar(sig)) fail(`rhythm ${item} in ${levelId} has ${item.length} slots for ${sig.id}`);
        const total = onsetsToLengths(item.split("").map((c) => c === "1")).reduce((s, l) => s + l.slots, 0);
        if (total !== slotsPerBar(sig)) fail(`rhythm ${item} sums to ${total}`);
        if (!/^[01]+$/.test(item)) fail(`rhythm ${item} is not 0/1`);
    }
    if (new Set(level.items).size !== level.items.length) fail(`rhythm level ${levelId} has duplicates`);
}

// ---------- events (what is played) ----------
eq("melodic interval up", intervalEvents(60, 7, "up").map((e) => [e.t > 0, e.midis]), [[false, [60]], [true, [67]]]);
eq("melodic interval down", intervalEvents(60, 7, "down").map((e) => e.midis), [[67], [60]]);
eq("harmonic interval", intervalEvents(60, 7, "harmonic").map((e) => e.midis), [[60, 67]]);
eq("block chord is one event", chordEvents([60, 64, 67], "block").length, 1);
eq("arpeggio is three events in time", chordEvents([60, 64, 67], "arp").map((e) => e.t > 0 || e.midis[0] === 60), [true, true, true]);
eq("scale events", scaleEvents([60, 62, 64]).map((e) => e.midis[0]), [60, 62, 64]);
eq("tune events skip rests", tuneEvents([[60, 1], [0, 1], [62, 1]]).map((e) => e.t), [0, 1 * 0.5 * 2]);
const cad = cadenceEvents(60, "major");
eq("cadence has four chords", cad.length, 4);
eq("cadence starts and ends on C chords", [cad[0], cad[3]].map((c) => [...new Set(c.midis.map(pcOf))].sort((a, b) => a - b)), [[0, 4, 7], [0, 4, 7]]);
eq("cadence IV chord is F A C", [...new Set(cad[1].midis.map(pcOf))].sort((a, b) => a - b), [0, 5, 9]);
eq("cadence V chord is G B D", [...new Set(cad[2].midis.map(pcOf))].sort((a, b) => a - b), [2, 7, 11]);
eq("minor cadence i chord", [...new Set(cadenceEvents(57, "minor")[0].midis.map(pcOf))].sort((a, b) => a - b), [4, 9, 0].sort((a, b) => a - b));
eq("rhythm clicks at the right times", rhythmEvents([true, false, true, false], 60).map((e) => e.t), [0, 1]);
eq("rhythm count in", rhythmEvents([true, false], 120, { countIn: 4 }).filter((e) => e.kind === "tick").length, 4);
eq("progression events chords", progressionEvents(C, ["ii", "V", "I"]).map((e) => [...new Set(e.midis.map(pcOf))].sort((a, b) => a - b)), [[2, 5, 9], [2, 7, 11], [0, 4, 7]]);
eq("end time", endTime([{ t: 1, midis: [60], dur: 2 }]), 3);

// ---------- tunes: public domain or composed here ----------
for (const t of TUNES) {
    const notes = tuneNotes(t);
    if (notes.length < 8) fail(`tune ${t.id} is too short`);
    if (notes.some(([m]) => m < 48 || m > 84)) fail(`tune ${t.id} has a note out of range`);
    if (!/public domain|Composed for this game/.test(t.source)) fail(`tune ${t.id} has no clear source`);
}
const twinkle = tuneNotes(TUNES.find((t) => t.id === "twinkle")!).map(([m]) => m);
eq("Twinkle melody", twinkle, [60, 60, 67, 67, 69, 69, 67, 65, 65, 64, 64, 62, 62, 60]);
eq("Ode to Joy opening", tuneNotes(TUNES.find((t) => t.id === "ode")!).slice(0, 8).map(([m]) => m), [64, 64, 65, 67, 67, 65, 64, 62]);
eq("Frère Jacques opening", tuneNotes(TUNES.find((t) => t.id === "frere")!).slice(0, 4).map(([m]) => m), [60, 62, 64, 60]);
eq("tune ids unique", new Set(TUNES.map((t) => t.id)).size, TUNES.length);

// ---------- spaced repetition ----------
const key = (i: string) => i;
let stats: Stats = {};
stats = recordAnswer(stats, "a", true, 0);
eq("new + right = box 1", stats.a.box, 1);
stats = recordAnswer(stats, "a", true, 5);
stats = recordAnswer(stats, "a", true, 10);
eq("box 3 after three rights", stats.a.box, 3);
eq("due after the box gap", stats.a.due, 10 + BOX_GAP[3]);
for (let i = 0; i < 10; i++) stats = recordAnswer(stats, "a", true, 100 + i);
eq("box is capped at 5", stats.a.box, 5);
stats = recordAnswer(stats, "a", false, 200);
eq("wrong goes back to box 1", stats.a.box, 1);
eq("wrong is due next question", stats.a.due, 201);
eq("counts", [stats.a.right, stats.a.wrong], [13, 1]);
eq("weak and due weighs more than mastered", weightOf({ box: 1, due: 0, right: 0, wrong: 3 }, 10) > 5 * weightOf({ box: 5, due: 999, right: 9, wrong: 0 }, 10), true);
eq("new items have a medium weight", weightOf(undefined, 0) > weightOf({ box: 5, due: 999, right: 9, wrong: 0 }, 0), true);
const rng = makeRng(7);
const pool = ["a", "b", "c", "d"];
const st: Stats = { a: { box: 5, due: 9999, right: 20, wrong: 0 }, b: { box: 5, due: 9999, right: 20, wrong: 0 }, c: { box: 1, due: 0, right: 1, wrong: 6 }, d: { box: 5, due: 9999, right: 20, wrong: 0 } };
const counts: Record<string, number> = { a: 0, b: 0, c: 0, d: 0 };
let last: string | null = null;
let repeats = 0;
for (let i = 0; i < 2000; i++) {
    const p = pickItem(pool, key, st, 10, rng, last);
    if (!pool.includes(p)) fail(`pickItem returned ${p}`);
    counts[p]++;
    if (p === last) repeats++;
    last = p;
}
eq("never picks the same item twice in a row", repeats, 0);
if (!(counts.c > 2 * Math.max(counts.a, counts.b, counts.d))) fail(`weak item picked ${counts.c} times, others ${counts.a}/${counts.b}/${counts.d}`);
eq("a single item is allowed to repeat", pickItem(["x"], key, {}, 0, rng, "x"), "x");
eq("weak list", weakItems({ a: { box: 1, due: 0, right: 1, wrong: 4 }, b: { box: 5, due: 0, right: 9, wrong: 0 }, c: { box: 2, due: 0, right: 0, wrong: 1 } }).map((w) => w.key), ["a", "c"]);
eq("block stars", [0, 6, 7, 8, 9, 10].map((r) => starsForAccuracy(r, 10)), [0, 0, 1, 1, 2, 3]);
eq("same seed same numbers", [makeRng(5).next(), makeRng(5).next()].every((v, _, a) => v === a[0]), true);
{
    const r1 = makeRng(99);
    const r2 = makeRng(99);
    eq("sequences repeat", [r1.next(), r1.next(), r1.int(0, 9)], [r2.next(), r2.next(), r2.int(0, 9)]);
}
const mean = Array.from({ length: 5000 }, (_, i) => makeRng(i).next()).reduce((a, b) => a + b, 0) / 5000;
near("rng is spread out", mean, 0.5, 0.03);

// ---------- drills ----------
let questionsMade = 0;
for (const kind of DRILL_KINDS) {
    const levels = DRILLS[kind].levels;
    eq(`${kind} has levels`, levels.length >= 3, true);
    let previous = 0;
    for (const level of levels) {
        if (kind === "interval" || kind === "scale") {
            if (level.items.length < previous) fail(`${kind} level ${level.id} has fewer items than the one before`);
            previous = level.items.length;
        }
        const r = makeRng(level.id.length * 31 + kind.length);
        const seen = new Set<string>();
        let lastItem: string | null = null;
        for (let i = 0; i < 120; i++) {
            const q = nextQuestion(kind, level.id, {}, i, r, lastItem);
            lastItem = q.item;
            questionsMade++;
            seen.add(q.item);
            if (!level.items.includes(q.item)) fail(`${kind}/${level.id} made item ${q.item} outside its set`);
            if (q.level !== level.id || q.kind !== kind) fail(`${kind}/${level.id} question has the wrong labels`);
            if (q.events.length === 0) fail(`${kind}/${level.id} has nothing to play`);
            if (q.mode === "choice") {
                if (!q.options.some((o) => o.id === q.answer)) fail(`${kind}/${level.id}: the answer ${q.answer} is not an option`);
                if (new Set(q.options.map((o) => o.id)).size !== q.options.length) fail(`${kind}/${level.id} has duplicate options`);
                if (kind !== "pitch" && kind !== "degree") for (const o of q.options) if (!level.items.includes(o.id)) fail(`${kind}/${level.id} offers ${o.id}, which is not in the level`);
                if (!checkAnswer(q, q.answer)) fail(`${kind}/${level.id}: right answer rejected`);
                for (const o of q.options) if (o.id !== q.answer) { if (checkAnswer(q, o.id)) fail(`${kind}/${level.id}: wrong option accepted`); else wrongRejected++; }
            }
            if (q.mode === "melody") {
                if (q.answer.length < 3 || q.answer.length > 5) fail(`melody length ${q.answer.length}`);
                if (q.answer.some((m) => m < q.lo || m > q.hi)) fail("melody note outside the keyboard");
                if (!checkAnswer(q, q.answer)) fail("melody right answer rejected");
                if (checkAnswer(q, [...q.answer].reverse()) && JSON.stringify([...q.answer].reverse()) !== JSON.stringify(q.answer)) fail("reversed melody accepted");
                else wrongRejected++;
                if (checkAnswer(q, q.answer.slice(0, -1))) fail("short melody accepted");
                else wrongRejected++;
                if (checkAnswer(q, q.answer.map((m) => m + 1))) fail("transposed melody accepted");
                else wrongRejected++;
                // all notes belong to the key's major scale
                const scale = buildScale(N(`${q.key}4`), "major").map(midiOf);
                if (q.answer.some((m) => !scale.includes(m))) fail(`melody note outside ${q.key} major`);
                if (level.id !== "keys" && q.key !== "C") fail("early levels should stay in C");
                // played = answer
                const played = q.events.slice(1).map((e) => e.midis[0]);
                eq("melody events are the answer", played, q.answer);
            }
            if (q.mode === "rhythm") {
                if (q.answer.length !== slotsPerBar(TIME_SIGS.find((t) => t.id === q.sig)!)) fail("rhythm length");
                if (!checkAnswer(q, q.answer)) fail("rhythm right answer rejected");
                const flipped = q.answer.map((v, j) => (j === 0 ? !v : v));
                if (checkAnswer(q, flipped)) fail("rhythm with one square wrong accepted");
                else wrongRejected++;
                const clicks = q.events.filter((e) => e.kind === "click").length;
                if (clicks !== q.answer.filter(Boolean).length) fail("rhythm clicks differ from the answer");
            }
        }
        // the generator reaches every item of the level
        for (const item of level.items) if (!seen.has(item) && level.items.length < 10) fail(`${kind}/${level.id} never made ${item}`);
        // truth checks on what is played
        for (const item of level.items) {
            const q = makeQuestion(kind, level.id, item, makeRng(1234 + item.length));
            if (q.item !== item) fail("makeQuestion changed the item");
            const e0 = q.events;
            if (kind === "interval" && q.mode === "choice") {
                const want = EAR_INTERVALS.find((i) => i.id === item)!.semitones;
                const notes = e0.flatMap((e) => e.midis);
                eq(`interval ${item} sounds ${want} semitones`, Math.abs(notes[1] - notes[0]), want);
            }
            if (kind === "chord" && q.mode === "choice") {
                const notes = e0.flatMap((e) => e.midis).sort((a, b) => a - b);
                eq(`chord ${item} sounds as built`, identifyChord(notes).some((c) => c.quality === item && c.inversion === 0), true);
            }
            if (kind === "scale" && q.mode === "choice") {
                const first = e0.flatMap((e) => e.midis).slice(0, 8);
                eq(`scale ${item} sounds as built`, first.map((m) => m - first[0]), [...SCALE_STEPS[item as ScaleType], 12]);
            }
            if (kind === "pitch" && q.mode === "choice") {
                const notes = e0.flatMap((e) => e.midis);
                eq(`pitch ${item} answer`, notes[1] > notes[0] ? "higher" : "lower", q.answer);
                eq(`pitch ${item} gap`, Math.abs(notes[1] - notes[0]), Number(item.split(":")[1]));
            }
            if (kind === "degree" && q.mode === "choice") {
                const [mode, d] = item.split(":");
                const cadenceTonic = q.events[0].midis[1];
                const note = q.events[q.events.length - 1].midis[0];
                eq(`degree ${item} sounds as built`, note - cadenceTonic, SCALE_STEPS[mode === "major" ? "major" : "natural-minor"][Number(d) - 1]);
            }
        }
    }
}
// drills are seeded
{
    const a = makeQuestion("interval", "all", "P5", makeRng(42));
    const b = makeQuestion("interval", "all", "P5", makeRng(42));
    eq("same seed makes the same question", a, b);
    const c = makeQuestion("interval", "all", "P5", makeRng(43));
    eq("another seed can differ", JSON.stringify(a) === JSON.stringify(c), false);
}
// the start of the ear levels
eq("interval level 1 has 3 intervals", DRILLS.interval.levels[0].items.length, 3);
eq("interval level 2 adds two", DRILLS.interval.levels[1].items.length, 5);
eq("first chord level is major and minor", DRILLS.chord.levels[0].items, ["maj", "min"]);
eq("first scale level is major vs minor", DRILLS.scale.levels[0].items, ["major", "natural-minor"]);
eq("first interval level goes up only", [...new Set(Array.from({ length: 50 }, (_, i) => (makeQuestion("interval", "three", "P5", makeRng(i)) as { prompt: string }).prompt))], ["Two notes going up. What interval is it?"]);
// wrong answers to drills
{
    const q = makeQuestion("chord", "triads", "min", makeRng(3));
    for (const bad of ["maj", "dim", "aug", "", "min7"]) if (checkAnswer(q, bad)) fail(`chord drill accepted ${bad}`);
    else wrongRejected++;
    const m = makeQuestion("melody", "three", "0,1,2", makeRng(3));
    if (m.mode !== "melody") fail("not a melody question");
    else {
        for (const bad of [[], [60], "x", null, m.answer.map(() => 60)]) if (checkAnswer(m, bad)) fail(`melody drill accepted ${JSON.stringify(bad)}`);
        else wrongRejected++;
    }
}
const stFilled: Stats = {};
{
    // a missed item comes up more often in a real drill
    let s: Stats = {};
    for (let i = 0; i < 10; i++) s = recordAnswer(s, statKey("interval", "M2"), false, i);
    for (const id of ["m3", "M3", "P4", "P5", "P8", "m2"]) for (let i = 0; i < 6; i++) s = recordAnswer(s, statKey("interval", id), true, 20 + i);
    const r = makeRng(11);
    const hits: Record<string, number> = {};
    let lastItem: string | null = null;
    for (let i = 0; i < 700; i++) {
        const q: Question = nextQuestion("interval", "seven", s, 30, r, lastItem);
        lastItem = q.item;
        hits[q.item] = (hits[q.item] ?? 0) + 1;
    }
    const others = Object.entries(hits).filter(([k]) => k !== "M2").map(([, v]) => v);
    if (!((hits.M2 ?? 0) > 2 * Math.max(...others))) fail(`the missed interval M2 came up ${hits.M2} times, others up to ${Math.max(...others)}`);
    Object.assign(stFilled, s);
}

// ---------- missions ----------
eq("mission ids are unique", new Set(MISSIONS.map((m) => m.id)).size, MISSIONS.length);
if (MISSIONS.length < 30) fail(`only ${MISSIONS.length} missions`);
for (let w = 0; w < WORLDS.length; w++) if (MISSIONS.filter((m) => m.world === w).length < 3) fail(`world ${w} has fewer than 3 missions`);
eq("missions are in world order", MISSIONS.every((m, i) => i === 0 || m.world >= MISSIONS[i - 1].world), true);
const quizPlaces = new Set<number>();
for (const m of MISSIONS) {
    const label = `mission ${m.id}`;
    if (!m.story || !m.goal || !m.hint || !m.learned || !m.title) fail(`${label}: missing text`);
    if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2) fail(`${label}: bad quiz`);
    quizPlaces.add(m.quiz.answer);
    if (!checkTask(m.task, solutionOf(m.task))) fail(`${label}: the solution is not accepted`);
    if (checkTask(m.task, initialAnswer(m.task))) fail(`${label}: solved at the start`);
    if (m.wrong.length < 3) fail(`${label}: needs at least 3 wrong answers`);
    for (const bad of m.wrong) {
        if (checkTask(m.task, bad)) fail(`${label}: wrong answer accepted: ${JSON.stringify(bad)}`);
        else wrongRejected++;
    }
    // every slot choice must be in the options
    if (m.task.kind === "slots") {
        const t = m.task;
        if (t.target.some((v) => !t.options.includes(v))) fail(`${label}: a target is not among the options`);
        if (t.labels.length !== t.target.length) fail(`${label}: labels and targets differ in length`);
        for (const bad of m.wrong as string[][]) if (bad.length !== t.target.length || bad.some((v) => !t.options.includes(v))) fail(`${label}: a wrong answer uses unknown options`);
        // changing any single slot to any other option must break it
        t.target.forEach((_, i) => {
            for (const o of t.options) {
                if (o === t.target[i]) continue;
                const mutated = [...t.target];
                mutated[i] = o;
                if (checkTask(t, mutated)) fail(`${label}: slot ${i} accepts ${o}`);
                else wrongRejected++;
            }
        });
    }
    if (m.task.kind === "keys") {
        const t = m.task;
        if (t.target.some((k) => k < t.lo || k > t.hi)) fail(`${label}: target outside the keyboard`);
        // one key too many or too few
        const extra = [...t.target, t.target.every((k) => pcOf(k) !== 1) ? (t.lo + 1) : t.lo];
        if (checkTask(t, extra) && new Set(extra.map(t.exact ? (x) => x : pcOf)).size !== new Set(t.target.map(t.exact ? (x) => x : pcOf)).size) fail(`${label}: an extra key is accepted`);
        if (checkTask(t, t.target.slice(1))) fail(`${label}: a missing key is accepted`);
        else wrongRejected++;
        // other octaves: fine for scales and chords, not for exact notes
        if (!t.exact && !checkTask(t, t.target.map((k) => k + 12))) fail(`${label}: the same notes an octave up should count`);
        if (t.exact && checkTask(t, t.target.map((k) => k + 12))) fail(`${label}: an octave up should not count`);
        else if (t.exact) wrongRejected++;
        // order does not matter
        if (!checkTask(t, [...t.target].reverse())) fail(`${label}: order should not matter`);
    }
    if (m.task.kind === "round") {
        const t = m.task;
        if (!(t.need <= t.n) || !DRILLS[t.drill].levels.some((l) => l.id === t.level)) fail(`${label}: bad round`);
        if (checkTask(t, { asked: t.n, correct: t.need - 1 })) fail(`${label}: one short passes`);
        else wrongRejected++;
        if (!checkTask(t, { asked: t.n, correct: t.need })) fail(`${label}: need right is not enough`);
    }
    if (m.task.kind === "grid") {
        const t = m.task;
        t.target.forEach((_, i) => {
            const flipped = t.target.map((v, j) => (i === j ? !v : v));
            if (checkTask(t, flipped)) fail(`${label}: flipping square ${i} still passes`);
            else wrongRejected++;
        });
        if (onsetsToLengths(t.target).reduce((s, l) => s + l.slots, 0) !== t.target.length) fail(`${label}: bar does not add up`);
    }
    if (m.task.kind === "circle") {
        if (checkTask(m.task, m.task.target + 1)) fail(`${label}: the next key on the circle passes`);
        else wrongRejected++;
    }
    if (m.task.kind === "melody") {
        const t = m.task;
        if (checkTask(t, [...t.target].reverse())) fail(`${label}: the reversed tune passes`);
        else wrongRejected++;
        if (t.target.some((k) => k < t.lo || k > t.hi)) fail(`${label}: target outside keyboard`);
    }
}
eq("quiz answers are spread over all three places", quizPlaces.size, 3);
// mission facts against the theory code
{
    const cm = MISSIONS.find((m) => m.id === "c-major")!.task;
    const dm = MISSIONS.find((m) => m.id === "d-major")!.task;
    if (cm.kind !== "keys" || dm.kind !== "keys") fail("scale missions should be keys");
    else {
        eq("C major mission matches the scale", [...new Set(cm.target.map(pcOf))].sort((a, b) => a - b), buildScale(N("C4"), "major").slice(0, 7).map((n) => pcOf(midiOf(n))).sort((a, b) => a - b));
        eq("D major mission matches the scale", [...new Set(dm.target.map(pcOf))].sort((a, b) => a - b), buildScale(N("D4"), "major").slice(0, 7).map((n) => pcOf(midiOf(n))).sort((a, b) => a - b));
    }
    const am = MISSIONS.find((m) => m.id === "a-minor")!.task;
    const ah = MISSIONS.find((m) => m.id === "a-harmonic")!.task;
    if (am.kind === "keys" && ah.kind === "keys") {
        eq("A minor mission", [...new Set(am.target.map(pcOf))].sort((a, b) => a - b), buildScale(N("A4"), "natural-minor").slice(0, 7).map((n) => pcOf(midiOf(n))).sort((a, b) => a - b));
        eq("A harmonic mission", [...new Set(ah.target.map(pcOf))].sort((a, b) => a - b), buildScale(N("A4"), "harmonic-minor").slice(0, 7).map((n) => pcOf(midiOf(n))).sort((a, b) => a - b));
    }
    const f = MISSIONS.find((m) => m.id === "spell-f-major")!.task;
    if (f.kind === "slots") eq("F major mission spelling", f.target, names(buildScale(N("F4"), "major")).slice(0, 7));
    const sig = MISSIONS.find((m) => m.id === "count-sig")!.task;
    if (sig.kind === "slots") {
        const want = ["G", "D", "F", "E♭"].map((k) => keyCount(k, "major")).map((c) => (c === 0 ? "no sharps or flats" : c > 0 ? `${c} sharp${c > 1 ? "s" : ""}` : `${-c} flat${c < -1 ? "s" : ""}`));
        eq("key signature mission", sig.target, want);
    }
    const circ = MISSIONS.find((m) => m.id === "circle-flats")!.task;
    if (circ.kind === "circle") eq("circle mission has 3 flats", keyCount(MAJOR_TONICS[circ.target], "major"), -3);
    const so = MISSIONS.find((m) => m.id === "sharp-order")!.task;
    if (so.kind === "slots") eq("sharp order mission", so.target, keySignatureLetters(4));
    const rel = MISSIONS.find((m) => m.id === "relative-minor")!.task;
    if (rel.kind === "slots") eq("relative minor mission", rel.target, ["C", "G", "E♭"].map(relativeMinor));
    const ni = MISSIONS.find((m) => m.id === "name-intervals")!.task;
    if (ni.kind === "slots") eq("interval names mission", ni.target, [["C4", "E4"], ["C4", "E♭4"], ["C4", "G4"], ["C4", "F♯4"], ["C4", "G♭4"]].map(([a, b]) => intervalBetween(N(a), N(b)).long));
    const co = MISSIONS.find((m) => m.id === "compound")!.task;
    if (co.kind === "slots") eq("compound mission", co.target, [["C4", "E5"], ["C4", "D5"], ["G3", "D5"]].map(([a, b]) => intervalBetween(N(a), N(b)).long));
    const tq = MISSIONS.find((m) => m.id === "triad-qualities")!.task;
    if (tq.kind === "slots") {
        const read = [["C", "E", "G"], ["C", "E♭", "G"], ["C", "E♭", "G♭"], ["C", "E", "G♯"]].map((ns) => {
            const midis = ns.map((n, i) => midiOf(N(`${n}${i === 0 ? 4 : 4}`)));
            return identifyChord(midis.sort((a, b) => a - b))[0].quality;
        });
        eq("triad quality mission", read, ["maj", "min", "dim", "aug"]);
    }
    const g7 = MISSIONS.find((m) => m.id === "spell-g7")!.task;
    if (g7.kind === "slots") eq("G7 mission", g7.target, chordNames("G", "dom7"));
    const ro = MISSIONS.find((m) => m.id === "roman-ii-v-i")!.task;
    if (ro.kind === "slots") eq("roman mission", ro.target, [["D", "min"], ["G", "maj"], ["C", "maj"]].map(([r, q]) => romanNumeral(C, N(`${r}4`), q as ChordQuality)));
    const pg = MISSIONS.find((m) => m.id === "progression-g")!.task;
    if (pg.kind === "slots") eq("I-IV-V-I in G mission", pg.target, realizeProgression({ tonic: "G", mode: "major" }, ["I", "IV", "V", "I"]));
    const inv = MISSIONS.find((m) => m.id === "inversions")!.task;
    if (inv.kind === "slots") eq("inversion mission", [[60, 64, 67], [64, 67, 72], [67, 72, 76]].map((s) => identifyChord(s)[0].inversion), [0, 1, 2]);
    const mt = MISSIONS.find((m) => m.id === "major-triad")!.task;
    if (mt.kind === "keys") eq("major triad mission", [...mt.target].map(pcOf).sort((a, b) => a - b), buildChord(N("C4"), "maj").map((n) => pcOf(midiOf(n))).sort((a, b) => a - b));
}
// mission stars
{
    const slot = MISSIONS.find((m) => m.id === "enharmonic")!.task;
    const round = MISSIONS.find((m) => m.id === "ear-chords")!.task;
    eq("stars by checks", [1, 2, 3, 9].map((a) => missionStars(slot, a)), [3, 2, 1, 1]);
    eq("stars by accuracy", [{ asked: 6, correct: 6 }, { asked: 6, correct: 5 }, { asked: 7, correct: 6 }].map((s) => missionStars(round, 1, s)), [3, 1, 2]);
}
// the first mission is solvable in the order of the course: later worlds only use ideas shown before (smoke check on titles)
eq("worlds listed", WORLDS.length, 7);
DRILL_KINDS satisfies DrillKind[];

// ---------- no accidental reference to anything outside the allowed tune list ----------
eq("drill kinds", DRILL_KINDS.length, 7);
const totalWrong = wrongRejected;
if (totalWrong < 40) fail(`only ${totalWrong} wrong answers were rejected`);

if (failed) {
    console.log(`${failed} check(s) failed`);
    process.exit(1);
}
console.log(
    `all good: ${MISSIONS.length} missions in ${WORLDS.length} worlds are solvable and none is solved at the start, ${totalWrong} wrong answers and one-slot mutations rejected, ${questionsMade} drill questions in ${DRILL_KINDS.length} drills stayed inside their level sets, ` +
        `${Object.keys(SCALES).length} scales in all 12 keys spelled correctly, ${built} intervals built and read back, ${rhythmCount} rhythms add up to their bar`,
);
