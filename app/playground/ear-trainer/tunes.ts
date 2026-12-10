// Tunes for listening. Only traditional / public-domain tunes and short pieces composed for this game. No lyrics.
import { parseNote, midiOf } from "./theory";

export type Tune = {
    id: string;
    title: string;
    source: string;
    key: string;
    /** [note name with octave, beats] */
    notes: [string, number][];
    about: string;
};

export const TUNES: Tune[] = [
    {
        id: "twinkle",
        title: "Twinkle, Twinkle (first phrase)",
        source: "Traditional French tune, public domain",
        key: "C major",
        notes: [["C4", 1], ["C4", 1], ["G4", 1], ["G4", 1], ["A4", 1], ["A4", 1], ["G4", 2], ["F4", 1], ["F4", 1], ["E4", 1], ["E4", 1], ["D4", 1], ["D4", 1], ["C4", 2]],
        about: "It starts with a perfect 5th jump (C up to G), then moves by step.",
    },
    {
        id: "ode",
        title: "Ode to Joy (theme)",
        source: "Theme by Beethoven, public domain",
        key: "C major",
        notes: [["E4", 1], ["E4", 1], ["F4", 1], ["G4", 1], ["G4", 1], ["F4", 1], ["E4", 1], ["D4", 1], ["C4", 1], ["C4", 1], ["D4", 1], ["E4", 1], ["E4", 1.5], ["D4", 0.5], ["D4", 2]],
        about: "Almost all steps. Listen for how it rises, turns round, and comes home to C.",
    },
    {
        id: "frere",
        title: "Frère Jacques (melody)",
        source: "Traditional French round, public domain",
        key: "C major",
        notes: [["C4", 1], ["D4", 1], ["E4", 1], ["C4", 1], ["C4", 1], ["D4", 1], ["E4", 1], ["C4", 1], ["E4", 1], ["F4", 1], ["G4", 2], ["E4", 1], ["F4", 1], ["G4", 2]],
        about: "Each short line is played twice, like a round.",
    },
    {
        id: "morning",
        title: "Morning Walk",
        source: "Composed for this game",
        key: "G major",
        notes: [["G4", 1], ["B4", 1], ["D5", 1], ["B4", 1], ["A4", 1], ["C5", 1], ["B4", 2], ["G4", 1], ["A4", 1], ["B4", 1], ["D5", 1], ["G5", 3]],
        about: "Starts with the notes of the G major chord (G B D), then walks down and back up.",
    },
    {
        id: "rain",
        title: "Rain Dance",
        source: "Composed for this game",
        key: "A minor",
        notes: [["A4", 0.5], ["C5", 0.5], ["E5", 1], ["E5", 0.5], ["D5", 0.5], ["C5", 1], ["B4", 0.5], ["C5", 0.5], ["D5", 1], ["E5", 1], ["A4", 3]],
        about: "A minor tune. The first three notes spell the A minor chord.",
    },
    {
        id: "pond",
        title: "Moonlit Pond",
        source: "Composed for this game",
        key: "F major",
        notes: [["F4", 2], ["A4", 1], ["C5", 1], ["Bb4", 2], ["A4", 2], ["G4", 1], ["A4", 1], ["F4", 4]],
        about: "Slow and calm. The B♭ is the one flat in F major.",
    },
];

/** [midi, beats] pairs for the sound engine. */
export const tuneNotes = (t: Tune): [number, number][] => t.notes.map(([n, b]) => [midiOf(parseNote(n)!), b]);
