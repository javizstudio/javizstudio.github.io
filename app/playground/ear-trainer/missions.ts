// Ear Trainer: the mission course. Each goal is checked by the pure function checkTask().
import type { DrillKind } from "./drills";
import { MAJOR_TONICS } from "./theory";
import { pcOf, sp, type Clef, type Spelled } from "./theory";

export type Show = { clef: Clef; notes: Spelled[]; stack?: boolean } | { clef: Clef; keySig: number };
export type Task =
    | { kind: "keys"; lo: number; hi: number; target: number[]; /** true: the exact keys. false: any octave. */ exact: boolean; show?: Show; labels?: boolean }
    | { kind: "slots"; labels: string[]; options: string[]; target: string[]; show?: Show }
    | { kind: "grid"; sig: string; target: boolean[]; bpm: number }
    | { kind: "melody"; lo: number; hi: number; target: number[]; reference: number }
    | { kind: "round"; drill: DrillKind; level: string; n: number; need: number; seed: number }
    | { kind: "circle"; target: number };

export type RoundScore = { asked: number; correct: number };
export type Answer = number[] | string[] | boolean[] | RoundScore | number;

export type Mission = {
    id: string;
    world: number;
    icon: string;
    title: string;
    story: string;
    goal: string;
    hint: string;
    learned: string;
    quiz: { question: string; options: string[]; answer: number };
    task: Task;
    /** Plausible wrong answers that must be rejected. */
    wrong: Answer[];
};

export const WORLDS = [
    { icon: "🎹", title: "Keys and names", summary: "Find notes on the keyboard and the staff." },
    { icon: "🪜", title: "Scales", summary: "Half steps, whole steps, major and minor scales." },
    { icon: "🔑", title: "Key signatures", summary: "Sharps, flats and the circle of fifths." },
    { icon: "📏", title: "Intervals", summary: "The distance between two notes." },
    { icon: "🎶", title: "Chords", summary: "Triads, sevenths, inversions and progressions." },
    { icon: "🥁", title: "Rhythm and words", summary: "Note lengths, time signatures, dynamics and tempo." },
    { icon: "👂", title: "Use your ears", summary: "Short ear tests with real sound." },
];

const NOTE_OPTIONS = ["C", "D", "E", "F", "G", "A", "B"].flatMap((l) => [`${l}♭`, l, `${l}♯`]);
const LETTER_OPTIONS = ["A", "B", "C", "D", "E", "F", "G"];
const SIG_OPTIONS = ["no sharps or flats", "1 sharp", "2 sharps", "3 sharps", "4 sharps", "1 flat", "2 flats", "3 flats", "4 flats"];
const INTERVAL_OPTIONS = ["minor 3rd", "major 3rd", "perfect 4th", "augmented 4th", "diminished 5th", "perfect 5th", "major 9th", "major 10th", "perfect 12th", "perfect octave"];
const QUALITY_OPTIONS = ["Major", "Minor", "Diminished", "Augmented"];
const INVERSION_OPTIONS = ["root position", "first inversion", "second inversion"];
const ROMAN_OPTIONS = ["I", "ii", "iii", "IV", "V", "vi", "vii°"];
const CHORD_OPTIONS = ["G", "Am", "Bm", "C", "D", "Em", "F♯°"];
const BEAT_OPTIONS = ["½ beat", "1 beat", "2 beats", "3 beats", "4 beats"];
const WORD_OPTIONS = ["very soft", "soft", "loud", "very loud", "slow", "walking pace", "fast", "gradually louder"];

const q = (question: string, options: [string, string, string], answer: number) => ({ question, options, answer });

const RAW_MISSIONS: Mission[] = [
    // ---------- World 1: keys and names ----------
    {
        id: "find-c", world: 0, icon: "🎹", title: "Find middle C",
        story: "A piano has 88 keys but only seven letter names: A B C D E F G. Then the letters start again. Black keys come in groups of two and three. The white key just left of the two black keys is C.",
        goal: "Press middle C (C4). It is the C closest to the middle of a piano.",
        hint: "Find a group of two black keys. The white key on their left is a C. Take the C in the middle of the keyboard shown.",
        learned: "C sits left of the two black keys. Middle C is called C4 and is MIDI note 60.",
        quiz: q("Which white key is just left of a group of two black keys?", ["C", "F", "A"], 0),
        task: { kind: "keys", lo: 48, hi: 71, target: [60], exact: true, labels: true },
        wrong: [[48], [62], [61]],
    },
    {
        id: "black-key", world: 0, icon: "⚫", title: "A black key has two names",
        story: "A sharp (♯) raises a note by one half step. A flat (♭) lowers it by one half step. The black key between C and D is C♯ and also D♭. Two names for the same key are called enharmonic.",
        goal: "Press the black key that is C♯4. It is also called D♭4.",
        hint: "It is the first black key after middle C.",
        learned: "C♯ and D♭ are the same key. Names that sound the same but are spelled differently are enharmonic.",
        quiz: q("What is the black key between D and E?", ["D♯ or E♭", "D♭ or E♯", "C♯ or D♭"], 0),
        task: { kind: "keys", lo: 48, hi: 71, target: [61], exact: true },
        wrong: [[62], [60], [59]],
    },
    {
        id: "read-treble", world: 0, icon: "𝄞", title: "Read the treble clef",
        story: "Notes live on a staff of five lines. The treble clef curls around the G line, so that line is G4. Each line or space up is the next letter. The bottom line is E.",
        goal: "Press the key for the note on the staff.",
        hint: "Count from the bottom line: E (line), F (space), G (line). The note sits on the second line.",
        learned: "In treble clef the lines are E G B D F and the spaces are F A C E. The second line is G4.",
        quiz: q("What are the four spaces of the treble clef?", ["F A C E", "A C E G", "E G B D"], 0),
        task: { kind: "keys", lo: 60, hi: 83, target: [67], exact: true, show: { clef: "treble", notes: [sp("G", 0, 4)] } },
        wrong: [[65], [69], [79]],
    },
    {
        id: "read-bass", world: 0, icon: "𝄢", title: "Read the bass clef",
        story: "The bass clef is for low notes. Its two dots sit around the F line. The bottom line is G2. The F line is the fourth line from the bottom.",
        goal: "Press the key for the note on the bass staff.",
        hint: "The note is on the F line, between the two dots of the clef. That is F3.",
        learned: "In bass clef the lines are G B D F A and the spaces are A C E G. The line between the dots is F3.",
        quiz: q("Which line do the two dots of the bass clef surround?", ["G", "F", "C"], 1),
        task: { kind: "keys", lo: 48, hi: 71, target: [53], exact: true, show: { clef: "bass", notes: [sp("F", 0, 3)] } },
        wrong: [[55], [52], [65]],
    },
    {
        id: "enharmonic", world: 0, icon: "🔁", title: "Same key, other name",
        story: "Every black key has a sharp name and a flat name. The sharp name comes from the white key on its left. The flat name comes from the white key on its right.",
        goal: "Give each note its other name.",
        hint: "D♯ is the black key right of D. It is left of E, so E♭ is its flat name. A♭ is left of A, so the key right of G is G♯.",
        learned: "D♯ = E♭ and A♭ = G♯. Which name you use depends on the key you are in.",
        quiz: q("F♯ is the same key as…", ["G♭", "E♯", "F♭"], 0),
        task: { kind: "slots", labels: ["D♯ is the same key as", "A♭ is the same key as"], options: NOTE_OPTIONS, target: ["E♭", "G♯"] },
        wrong: [["E♭", "A♯"], ["D♭", "G♯"], ["E", "G"]],
    },

    // ---------- World 2: scales ----------
    {
        id: "half-step", world: 1, icon: "👣", title: "The half step",
        story: "A half step (semitone) is the smallest step on a piano, from one key to the very next key. Black keys count. E to F has no black key between them, so it is a half step too.",
        goal: "Press the key one half step above E4.",
        hint: "Look at the very next key to the right of E. There is no black key between E and F.",
        learned: "E–F and B–C are the only natural half steps. All other neighbouring white keys have a black key between them.",
        quiz: q("Which pair of white keys is only a half step apart?", ["B and C", "C and D", "G and A"], 0),
        task: { kind: "keys", lo: 60, hi: 83, target: [65], exact: true },
        wrong: [[64], [66], [67]],
    },
    {
        id: "whole-step", world: 1, icon: "🦶", title: "The whole step",
        story: "A whole step (whole tone) is two half steps. You skip one key. From E, one half step is F, and a second half step is F♯.",
        goal: "Press the key one whole step above E4.",
        hint: "Go up one half step to F, then one more half step.",
        learned: "A whole step is two half steps, the same as skipping one key.",
        quiz: q("How many half steps are in a whole step?", ["1", "2", "3"], 1),
        task: { kind: "keys", lo: 60, hi: 83, target: [66], exact: true },
        wrong: [[65], [67], [68]],
    },
    {
        id: "c-major", world: 1, icon: "🌞", title: "C major",
        story: "A major scale uses the pattern whole, whole, half, whole, whole, whole, half (W W H W W W H). Start on C and you only need the white keys.",
        goal: "Press the seven notes of C major (any octave): C D E F G A B.",
        hint: "Press all the white keys from C to B. Do not press black keys.",
        learned: "Major scale = W W H W W W H. C major is all white keys.",
        quiz: q("What is the major scale pattern?", ["W W H W W W H", "W H W W H W W", "H W W H W W W"], 0),
        task: { kind: "keys", lo: 60, hi: 83, target: [60, 62, 64, 65, 67, 69, 71], exact: false },
        wrong: [[60, 62, 64, 65, 67, 69], [60, 62, 64, 66, 67, 69, 71], [60, 62, 63, 65, 67, 69, 71], [60, 62, 64, 65, 67, 69, 71, 70]],
    },
    {
        id: "d-major", world: 1, icon: "🌤️", title: "D major",
        story: "Use the same pattern from another starting note. Start on D: whole step to E, whole step to F♯, half step to G, then whole, whole, whole (A, B, C♯) and a last half step back to D.",
        goal: "Press the notes of D major: D E F♯ G A B C♯.",
        hint: "Two black keys are needed: F♯ and C♯.",
        learned: "D major has two sharps, F♯ and C♯. The same pattern works from any note.",
        quiz: q("Which notes are sharp in D major?", ["F♯ and C♯", "B♭ and E♭", "F♯ only"], 0),
        task: { kind: "keys", lo: 60, hi: 83, target: [62, 64, 66, 67, 69, 71, 73], exact: false },
        wrong: [[62, 64, 65, 67, 69, 71, 72], [62, 64, 66, 67, 69, 71, 72], [62, 64, 66, 67, 69, 70, 73], [62, 64, 66, 67, 69, 71]],
    },
    {
        id: "spell-f-major", world: 1, icon: "✍️", title: "Spell F major",
        story: "When we write a scale, each letter name is used once. F major has a note between A and C. It must be a B (a flat), never an A♯, because A is already used.",
        goal: "Spell F major: choose the seven notes in order.",
        hint: "Pattern W W H W W W H from F: F, G, A, then a half step up. Which letter comes after A?",
        learned: "In F major the fourth note is B♭, not A♯. Every letter appears once.",
        quiz: q("Why is F major spelled with B♭ and not A♯?", ["A letter must not repeat. A is already used.", "Flats are easier to read.", "A♯ does not exist."], 0),
        task: { kind: "slots", labels: ["1", "2", "3", "4", "5", "6", "7"], options: NOTE_OPTIONS, target: ["F", "G", "A", "B♭", "C", "D", "E"] },
        wrong: [["F", "G", "A", "A♯", "C", "D", "E"], ["F", "G", "A", "B", "C", "D", "E"], ["F", "G", "A", "B♭", "C", "D", "E♭"], ["F", "G", "A", "B♭", "C", "D", "F♭"]],
    },
    {
        id: "a-minor", world: 1, icon: "🌙", title: "A natural minor",
        story: "The natural minor scale has the pattern W H W W H W W. Starting on A it uses only white keys. It has the same notes as C major, but starts and ends on A.",
        goal: "Press the notes of A natural minor: A B C D E F G.",
        hint: "All white keys again. Start from A.",
        learned: "Natural minor = W H W W H W W. A minor is the relative minor of C major (same notes).",
        quiz: q("What is the natural minor pattern?", ["W W H W W W H", "W H W W H W W", "W H W W W H W"], 1),
        task: { kind: "keys", lo: 60, hi: 83, target: [69, 71, 72, 74, 76, 77, 79], exact: false },
        wrong: [[69, 71, 72, 74, 76, 77, 78], [69, 71, 72, 74, 76, 77], [69, 71, 73, 74, 76, 77, 79], [60, 62, 64, 65, 67, 69, 71, 70]],
    },
    {
        id: "a-harmonic", world: 1, icon: "🌘", title: "A harmonic minor",
        story: "The harmonic minor scale is natural minor with the 7th note raised by a half step. This makes a strong pull up to the home note. It leaves a big step (three half steps) between the 6th and 7th notes.",
        goal: "Press the notes of A harmonic minor: A B C D E F G♯.",
        hint: "Same as A natural minor, but G becomes G♯.",
        learned: "Harmonic minor = natural minor with a raised 7th. The step from the 6th to the 7th note is then 3 half steps.",
        quiz: q("What changes from natural to harmonic minor?", ["The 7th note goes up a half step", "The 3rd note goes up a half step", "The 5th note goes down a half step"], 0),
        task: { kind: "keys", lo: 60, hi: 83, target: [69, 71, 72, 74, 76, 77, 80], exact: false },
        wrong: [[69, 71, 72, 74, 76, 77, 79], [69, 71, 72, 74, 76, 78, 80], [69, 71, 73, 74, 76, 77, 80], [69, 71, 72, 74, 76, 77, 80, 70]],
    },

    // ---------- World 3: key signatures ----------
    {
        id: "count-sig", world: 2, icon: "🔑", title: "Count the sharps and flats",
        story: "A key signature shows which notes are sharp or flat all through a piece. Going up a perfect 5th adds one sharp (C, G, D, A…). Going up a perfect 4th adds one flat (C, F, B♭, E♭…).",
        goal: "How many sharps or flats does each major key have?",
        hint: "G is one step clockwise from C on the circle, D is two. F is one step the other way. E♭ is three flats.",
        learned: "G = 1 sharp, D = 2 sharps, F = 1 flat, E♭ = 3 flats.",
        quiz: q("Which key has no sharps and no flats?", ["C major", "G major", "F major"], 0),
        task: { kind: "slots", labels: ["G major has", "D major has", "F major has", "E♭ major has"], options: SIG_OPTIONS, target: ["1 sharp", "2 sharps", "1 flat", "3 flats"] },
        wrong: [["1 flat", "2 sharps", "1 flat", "3 flats"], ["1 sharp", "2 flats", "1 flat", "3 flats"], ["1 sharp", "2 sharps", "1 sharp", "3 flats"], ["1 sharp", "2 sharps", "1 flat", "3 sharps"], ["2 sharps", "1 sharp", "1 flat", "3 flats"]],
    },
    {
        id: "sharp-order", world: 2, icon: "#️⃣", title: "The order of sharps",
        story: "Sharps always appear in the same order: F C G D A E B. A way to remember it: Father Charles Goes Down And Ends Battle. Flats come in the reverse order: B E A D G C F.",
        goal: "Put the first four sharps in order.",
        hint: "Father Charles Goes Down: F, C, G, D.",
        learned: "Order of sharps: F C G D A E B. Order of flats: B E A D G C F.",
        quiz: q("What is the order of flats?", ["B E A D G C F", "F C G D A E B", "F B E A D G C"], 0),
        task: { kind: "slots", labels: ["1st", "2nd", "3rd", "4th"], options: LETTER_OPTIONS, target: ["F", "C", "G", "D"] },
        wrong: [["C", "F", "G", "D"], ["F", "C", "D", "G"], ["B", "E", "A", "D"], ["F", "G", "C", "D"]],
    },
    {
        id: "circle-flats", world: 2, icon: "🧭", title: "Walk round the circle",
        story: "The circle of fifths puts the 12 keys in a ring. Clockwise from C each key is a perfect 5th higher and has one more sharp. Counter-clockwise each key is a perfect 5th lower and has one more flat.",
        goal: "Tap the major key that has three flats.",
        hint: "Go counter-clockwise from C: F (1 flat), B♭ (2), E♭ (3).",
        learned: "On the circle, going left from C adds flats: F, B♭, E♭, A♭, D♭.",
        quiz: q("Going clockwise on the circle of fifths, each key is…", ["a perfect 5th higher", "a perfect 4th higher", "a whole step higher"], 0),
        task: { kind: "circle", target: MAJOR_TONICS.indexOf("E♭") },
        wrong: [MAJOR_TONICS.indexOf("B♭"), MAJOR_TONICS.indexOf("A♭"), MAJOR_TONICS.indexOf("A"), MAJOR_TONICS.indexOf("C")],
    },
    {
        id: "relative-minor", world: 2, icon: "👯", title: "Relative minor",
        story: "Every major key shares its key signature with a minor key. The relative minor starts on the 6th note of the major scale, which is a minor 3rd below the major tonic. C major and A minor both have no sharps or flats.",
        goal: "Name the relative minor of each major key.",
        hint: "Count up to the 6th note of the scale. In C major that is A. In G major (G A B C D E) it is E.",
        learned: "The relative minor starts on the 6th note of the major scale. C → A minor, G → E minor, E♭ → C minor.",
        quiz: q("The relative minor is found on which scale degree of the major scale?", ["6th", "3rd", "5th"], 0),
        task: { kind: "slots", labels: ["C major → minor", "G major → minor", "E♭ major → minor"], options: NOTE_OPTIONS, target: ["A", "E", "C"] },
        wrong: [["C", "G", "E♭"], ["A", "D", "C"], ["E", "E", "C"], ["A", "E", "G"]],
    },

    // ---------- World 4: intervals ----------
    {
        id: "major-third", world: 3, icon: "🧱", title: "A major third",
        story: "An interval is the distance between two notes. Its number counts the letter names, both ends included: C up to E is C D E, so it is a 3rd. A major 3rd is 4 half steps.",
        goal: "Press C4 and the note a major 3rd above it.",
        hint: "Count 4 half steps up from C: C♯, D, D♯, E.",
        learned: "Major 3rd = 4 half steps. Minor 3rd = 3 half steps.",
        quiz: q("How many half steps are in a major 3rd?", ["3", "4", "5"], 1),
        task: { kind: "keys", lo: 60, hi: 83, target: [60, 64], exact: true },
        wrong: [[60], [60, 63], [60, 65], [64]],
    },
    {
        id: "perfect-fifth", world: 3, icon: "🖐️", title: "A perfect fifth",
        story: "The perfect 5th is 7 half steps wide. It sounds open and strong. The perfect 4th (5 half steps), the 5th and the octave are called perfect intervals.",
        goal: "Press D4 and the note a perfect 5th above it.",
        hint: "D E F G A: that is five letters. Seven half steps up from D is A.",
        learned: "Perfect 5th = 7 half steps. D up a 5th is A.",
        quiz: q("How many half steps are in a perfect 5th?", ["6", "7", "8"], 1),
        task: { kind: "keys", lo: 60, hi: 83, target: [62, 69], exact: true },
        wrong: [[62, 68], [62, 70], [62], [62, 67]],
    },
    {
        id: "name-intervals", world: 3, icon: "🏷️", title: "Name the interval",
        story: "To name an interval, count letters for the number, then count half steps for the quality. C to F♯ is a 4th (C D E F) with 6 half steps, one more than a perfect 4th, so it is augmented. C to G♭ is a 5th with 6 half steps, one fewer than a perfect 5th, so it is diminished. Both are played on the same key. That sound is called a tritone.",
        goal: "Name each interval from C.",
        hint: "Count letters first. C to E♭ is a 3rd. It is 3 half steps, so it is minor.",
        learned: "Number = letters counted. Quality = half steps. A4 and d5 are enharmonic: both are a tritone (6 half steps).",
        quiz: q("How many half steps are in a tritone?", ["5", "6", "7"], 1),
        task: { kind: "slots", labels: ["C up to E", "C up to E♭", "C up to G", "C up to F♯", "C up to G♭"], options: INTERVAL_OPTIONS, target: ["major 3rd", "minor 3rd", "perfect 5th", "augmented 4th", "diminished 5th"] },
        wrong: [["minor 3rd", "major 3rd", "perfect 5th", "augmented 4th", "diminished 5th"], ["major 3rd", "minor 3rd", "perfect 4th", "augmented 4th", "diminished 5th"], ["major 3rd", "minor 3rd", "perfect 5th", "diminished 5th", "augmented 4th"], ["major 3rd", "minor 3rd", "perfect 5th", "augmented 4th", "perfect 5th"]],
    },
    {
        id: "compound", world: 3, icon: "🏗️", title: "Bigger than an octave",
        story: "An interval larger than an octave is a compound interval. C4 up to E5 is a 10th: it works like a 3rd, one octave higher. It keeps the same quality, so it is a major 10th. A 9th is a 2nd plus an octave.",
        goal: "Name each compound interval.",
        hint: "Subtract 7 from the number to find the simple interval: 10 − 7 = 3.",
        learned: "Compound interval = simple interval + octave. C up to E an octave higher is a major 10th, and to D is a major 9th.",
        quiz: q("A major 10th is a major 3rd plus…", ["an octave", "a 5th", "a 4th"], 0),
        task: { kind: "slots", labels: ["C4 up to E5", "C4 up to D5", "G3 up to D5"], options: INTERVAL_OPTIONS, target: ["major 10th", "major 9th", "perfect 12th"] },
        wrong: [["major 3rd", "major 9th", "perfect 12th"], ["major 10th", "major 10th", "perfect 12th"], ["major 10th", "major 9th", "perfect 5th"], ["major 9th", "major 10th", "perfect 12th"]],
    },

    // ---------- World 5: chords ----------
    {
        id: "major-triad", world: 4, icon: "🔺", title: "Build a major triad",
        story: "A triad has three notes stacked in thirds: root, third, fifth. A major triad is a major 3rd (4 half steps) with a minor 3rd (3 half steps) on top.",
        goal: "Press the notes of the C major triad: C, E and G.",
        hint: "C, skip D, E, skip F, G. White keys only.",
        learned: "Major triad = root + major 3rd + perfect 5th (0, 4, 7 half steps).",
        quiz: q("Which notes make a C major triad?", ["C E G", "C E♭ G", "C F G"], 0),
        task: { kind: "keys", lo: 60, hi: 83, target: [60, 64, 67], exact: false },
        wrong: [[60, 63, 67], [60, 64, 68], [60, 65, 67], [60, 64]],
    },
    {
        id: "triad-qualities", world: 4, icon: "🎨", title: "Four kinds of triad",
        story: "Major (M3 + m3) and minor (m3 + M3) are the main triads. A diminished triad stacks two minor 3rds (0, 3, 6). An augmented triad stacks two major 3rds (0, 4, 8).",
        goal: "Name each triad.",
        hint: "Compare each chord with C E G. Which note moved, and which way?",
        learned: "Major 0-4-7, minor 0-3-7, diminished 0-3-6, augmented 0-4-8.",
        quiz: q("Which triad has a raised fifth?", ["Augmented", "Diminished", "Minor"], 0),
        task: { kind: "slots", labels: ["C E G", "C E♭ G", "C E♭ G♭", "C E G♯"], options: QUALITY_OPTIONS, target: ["Major", "Minor", "Diminished", "Augmented"] },
        wrong: [["Minor", "Major", "Diminished", "Augmented"], ["Major", "Minor", "Augmented", "Diminished"], ["Major", "Minor", "Minor", "Augmented"], ["Major", "Major", "Diminished", "Augmented"]],
    },
    {
        id: "spell-g7", world: 4, icon: "7️⃣", title: "Spell G7",
        story: "A seventh chord adds a fourth note, a 7th above the root. A dominant seventh is a major triad with a minor 7th on top. G7 is G B D and F. It is the chord on the 5th degree of C major.",
        goal: "Spell G7: root, third, fifth, seventh.",
        hint: "G major triad is G B D. A minor 7th above G is F.",
        learned: "Dominant 7th = major triad + minor 7th (0, 4, 7, 10). G7 = G B D F.",
        quiz: q("What kind of chord is G B D F?", ["Dominant seventh", "Major seventh", "Minor seventh"], 0),
        task: { kind: "slots", labels: ["root", "3rd", "5th", "7th"], options: NOTE_OPTIONS, target: ["G", "B", "D", "F"] },
        wrong: [["G", "B", "D", "F♯"], ["G", "B♭", "D", "F"], ["G", "B", "D", "E"], ["G", "B", "D♭", "F"]],
    },
    {
        id: "inversions", world: 4, icon: "🔄", title: "Turn a chord upside down",
        story: "A chord is in root position when the root is the lowest note. If the third is lowest it is in first inversion. If the fifth is lowest it is in second inversion. The notes are the same. Only the order changes.",
        goal: "Name the inversion of each C major chord (lowest note first).",
        hint: "Look at the lowest note. C is the root, E is the third, G is the fifth.",
        learned: "Root position: root at the bottom. First inversion: third at the bottom. Second inversion: fifth at the bottom.",
        quiz: q("In first inversion, which chord note is lowest?", ["The third", "The root", "The fifth"], 0),
        task: { kind: "slots", labels: ["C E G", "E G C", "G C E"], options: INVERSION_OPTIONS, target: ["root position", "first inversion", "second inversion"] },
        wrong: [["first inversion", "root position", "second inversion"], ["root position", "second inversion", "first inversion"], ["second inversion", "first inversion", "root position"], ["root position", "first inversion", "root position"]],
    },
    {
        id: "roman-ii-v-i", world: 4, icon: "🏛️", title: "Roman numerals",
        story: "Roman numerals name chords by the scale degree of their root. Capital letters are major chords and small letters are minor chords. In C major: Dm is ii, G is V, C is I. The same numbers work in every key.",
        goal: "Write ii–V–I for C major: name each chord with a numeral.",
        hint: "D is the 2nd note of C major, and Dm is minor, so small letters.",
        learned: "In a major key: I ii iii IV V vi vii°. The progression ii–V–I is Dm G C in C major.",
        quiz: q("In a major key, which numeral is a minor chord?", ["vi", "IV", "V"], 0),
        task: { kind: "slots", labels: ["Dm", "G", "C"], options: ROMAN_OPTIONS, target: ["ii", "V", "I"] },
        wrong: [["ii", "IV", "I"], ["iii", "V", "I"], ["vi", "V", "I"], ["ii", "V", "IV"]],
    },
    {
        id: "progression-g", world: 4, icon: "🛤️", title: "I–IV–V–I in G",
        story: "I–IV–V–I goes home, away, tension, home. To play it in G major, find the 1st, 4th and 5th notes of the G scale (G A B C D) and build a major chord on each.",
        goal: "Name the chords of I–IV–V–I in G major.",
        hint: "G major: G A B C D E F♯. I = G, IV = C, V = D.",
        learned: "In G major: I = G, IV = C, V = D. I–IV–V–I = G, C, D, G.",
        quiz: q("In G major, what is the V chord?", ["D", "C", "A"], 0),
        task: { kind: "slots", labels: ["I", "IV", "V", "I"], options: CHORD_OPTIONS, target: ["G", "C", "D", "G"] },
        wrong: [["G", "D", "C", "G"], ["G", "C", "Am", "G"], ["C", "G", "D", "C"], ["G", "C", "D", "Em"]],
    },

    // ---------- World 6: rhythm and words ----------
    {
        id: "note-values", world: 5, icon: "♩", title: "How long is a note?",
        story: "Note lengths are shared out of a beat. In 4/4 a quarter note gets one beat. A half note gets two. A whole note gets four. An eighth note is half a beat. A dot adds half of the note's own length.",
        goal: "How many beats does each note get in 4/4?",
        hint: "A dotted half note is a half note (2) plus half of that (1).",
        learned: "Whole 4, half 2, quarter 1, eighth ½, dotted half 3.",
        quiz: q("What does a dot after a note do?", ["Adds half its length", "Doubles its length", "Makes it louder"], 0),
        task: { kind: "slots", labels: ["Half note", "Whole note", "Eighth note", "Dotted half note"], options: BEAT_OPTIONS, target: ["2 beats", "4 beats", "½ beat", "3 beats"] },
        wrong: [["1 beat", "4 beats", "½ beat", "3 beats"], ["2 beats", "2 beats", "½ beat", "3 beats"], ["2 beats", "4 beats", "1 beat", "3 beats"], ["2 beats", "4 beats", "½ beat", "2 beats"]],
    },
    {
        id: "write-rhythm", world: 5, icon: "🥁", title: "Write a rhythm",
        story: "In 4/4 there are four beats in a bar. This grid has eight squares, one for each eighth note. Click a square to place a note there. A note lasts until the next one starts.",
        goal: "Write: quarter, quarter, eighth, eighth, quarter. Light up squares 1, 3, 5, 6 and 7.",
        hint: "Beats are the odd squares 1, 3, 5, 7. Squares 2, 4, 6, 8 are the 'and' between beats. Light up squares 1, 3, 5, 6 and 7.",
        learned: "4/4 = four beats per bar. Two eighth notes fit in one beat.",
        quiz: q("In 4/4, how many eighth notes fill one bar?", ["8", "4", "6"], 0),
        task: { kind: "grid", sig: "4/4", target: [true, false, true, false, true, true, true, false], bpm: 80 },
        wrong: [[true, false, true, false, true, false, true, false], [true, false, true, false, true, true, true, true], [true, true, true, false, true, true, true, false], [false, false, true, false, true, true, true, false]],
    },
    {
        id: "dynamics-tempo", world: 5, icon: "🔊", title: "Loud, soft, fast, slow",
        story: "Composers write Italian words to say how to play. p (piano) is soft and f (forte) is loud. Add m (mezzo) for medium and pp, ff for extra. Allegro is fast. Andante is a walking pace. Largo is very slow.",
        goal: "Match each word to its meaning.",
        hint: "Piano = soft. Forte = loud. ff has two f's, so it is even louder.",
        learned: "pp very soft, p soft, mf medium loud, f loud, ff very loud. Largo very slow, Andante walking pace, Allegro fast, Presto very fast.",
        quiz: q("What does 'crescendo' mean?", ["Gradually louder", "Gradually slower", "Very soft"], 0),
        task: { kind: "slots", labels: ["pp", "f", "Allegro", "Andante", "crescendo"], options: WORD_OPTIONS, target: ["very soft", "loud", "fast", "walking pace", "gradually louder"] },
        wrong: [["soft", "loud", "fast", "walking pace", "gradually louder"], ["very soft", "very loud", "fast", "walking pace", "gradually louder"], ["very soft", "loud", "slow", "walking pace", "gradually louder"], ["very soft", "loud", "fast", "slow", "gradually louder"]],
    },

    // ---------- World 7: ear missions ----------
    {
        id: "ear-intervals", world: 6, icon: "👂", title: "Hear three intervals",
        story: "Time to listen. You will hear two notes. Tell me if it is a major 3rd, a perfect 5th or an octave. The 5th sounds open and hollow. The octave sounds like the same note, higher. The major 3rd sounds bright.",
        goal: "Get 5 of 6 right.",
        hint: "Press 🔊 Play again as many times as you like. Sing the two notes if you can.",
        learned: "You can tell intervals apart by their size and colour. Practise in the Drills tab.",
        quiz: q("Which interval sounds like the same note, higher?", ["Octave", "Perfect 5th", "Major 3rd"], 0),
        task: { kind: "round", drill: "interval", level: "three", n: 6, need: 5, seed: 101 },
        wrong: [{ asked: 6, correct: 4 }, { asked: 6, correct: 0 }, { asked: 3, correct: 3 }, { asked: 0, correct: 0 }],
    },
    {
        id: "ear-chords", world: 6, icon: "🎧", title: "Major or minor?",
        story: "Major chords sound bright and happy. Minor chords sound darker and sadder. The only difference is the middle note, one half step lower in a minor chord.",
        goal: "Get 5 of 6 right.",
        hint: "Listen to the middle note of the chord. If it feels brighter, it is major.",
        learned: "Minor = major with the 3rd lowered a half step.",
        quiz: q("What changes between a major and a minor triad?", ["The 3rd is lowered", "The 5th is lowered", "The root is lowered"], 0),
        task: { kind: "round", drill: "chord", level: "maj-min", n: 6, need: 5, seed: 202 },
        wrong: [{ asked: 6, correct: 4 }, { asked: 6, correct: 2 }, { asked: 5, correct: 5 }, { asked: 0, correct: 0 }],
    },
    {
        id: "ear-melody", world: 6, icon: "✍️", title: "Write a tune you hear",
        story: "In melodic dictation you hear a short tune and write it down. First you hear the home note C. Then the tune plays. Press the keys in the same order. You may listen as often as you like.",
        goal: "Play back the tune you hear (three notes).",
        hint: "The tune moves by steps. Is each note higher or lower than the one before?",
        learned: "Find the home note first, then decide if each note goes up or down, and by how much.",
        quiz: q("What is a good first step in melodic dictation?", ["Find the home note", "Write the rhythm last", "Skip the first note"], 0),
        task: { kind: "melody", lo: 60, hi: 71, target: [64, 62, 60], reference: 60 },
        wrong: [[60, 62, 64], [64, 62], [64, 62, 61], [62, 64, 60]],
    },
    {
        id: "ear-degrees", world: 6, icon: "🧭", title: "Home, middle and top",
        story: "Every key has a home note (degree 1). Hear a cadence (I–IV–V–I) to set the key. Then a single note plays. Is it 1 (home, do), 3 (mi) or 5 (sol)? Do feels finished. Sol feels open. Mi sits in the middle.",
        goal: "Get 5 of 6 right.",
        hint: "Hum the home note after the cadence. Then hear if the next note is lower, the same or higher.",
        learned: "Scale degrees give each note a job in the key: 1 is home, 5 is the strong second note, 3 is the colour.",
        quiz: q("Which degree is the home note?", ["1", "3", "5"], 0),
        task: { kind: "round", drill: "degree", level: "maj-135", n: 6, need: 5, seed: 303 },
        wrong: [{ asked: 6, correct: 3 }, { asked: 6, correct: 4 }, { asked: 4, correct: 4 }, { asked: 0, correct: 0 }],
    },
];

/** Spread the right quiz answer over the three places, the same way every time. */
function rotateQuiz(m: Mission, i: number): Mission {
    const right = m.quiz.options[m.quiz.answer];
    const others = m.quiz.options.filter((_, k) => k !== m.quiz.answer);
    const place = i % 3;
    const options = [...others.slice(0, place), right, ...others.slice(place)] as [string, string, string];
    return { ...m, quiz: { ...m.quiz, options, answer: place } };
}
export const MISSIONS: Mission[] = RAW_MISSIONS.map(rotateQuiz);

export const missionIndex = (id: string) => MISSIONS.findIndex((m) => m.id === id);
export const worldStart = (w: number) => MISSIONS.findIndex((m) => m.world === w);

// ---------- checking ----------
export function initialAnswer(task: Task): Answer {
    switch (task.kind) {
        case "keys":
            return [];
        case "melody":
            return [];
        case "slots":
            return task.labels.map(() => "");
        case "grid":
            return task.target.map(() => false);
        case "round":
            return { asked: 0, correct: 0 };
        case "circle":
            return -1;
    }
}

export function solutionOf(task: Task): Answer {
    switch (task.kind) {
        case "keys":
        case "melody":
            return [...task.target];
        case "slots":
            return [...task.target];
        case "grid":
            return [...task.target];
        case "round":
            return { asked: task.n, correct: task.n };
        case "circle":
            return task.target;
    }
}

export function checkTask(task: Task, answer: Answer): boolean {
    switch (task.kind) {
        case "keys": {
            if (!Array.isArray(answer)) return false;
            const given = (answer as number[]).map((m) => (task.exact ? m : pcOf(m)));
            const want = task.target.map((m) => (task.exact ? m : pcOf(m)));
            const a = [...new Set(given)].sort((x, y) => x - y);
            const b = [...new Set(want)].sort((x, y) => x - y);
            return a.length === b.length && a.every((v, i) => v === b[i]);
        }
        case "melody":
            return Array.isArray(answer) && answer.length === task.target.length && (answer as number[]).every((m, i) => m === task.target[i]);
        case "slots":
            return Array.isArray(answer) && answer.length === task.target.length && (answer as string[]).every((v, i) => v === task.target[i]);
        case "grid":
            return Array.isArray(answer) && answer.length === task.target.length && (answer as boolean[]).every((v, i) => v === task.target[i]);
        case "round": {
            const r = answer as RoundScore;
            return typeof r === "object" && !Array.isArray(r) && r.asked >= task.n && r.correct >= task.need;
        }
        case "circle":
            return answer === task.target;
    }
}

/** Stars for a solved mission. Round missions use accuracy. Others use the number of checks: 1 check = 3 stars. */
export function missionStars(task: Task, attempts: number, score?: RoundScore): number {
    if (task.kind === "round" && score) {
        const a = score.asked ? score.correct / score.asked : 0;
        return a >= 1 ? 3 : a >= 0.85 ? 2 : 1;
    }
    return attempts <= 1 ? 3 : attempts === 2 ? 2 : 1;
}
