"use client";

import { CHORD_QUALITIES, buildChord, chordName, clefOf, invertNotes, midiOf, type ChordQuality, type Spelled } from "../../ear-trainer/theory";
import { EarKeyboard, type KeyMark } from "./EarKeyboard";
import { StaffView } from "./StaffView";

type Props = {
    root: Spelled;
    quality: ChordQuality;
    inversion?: number;
    onPress?: (midi: number) => void;
};

/** A chord drawn on a keyboard and on a staff, with its name and its recipe. */
export function ChordDiagram({ root, quality, inversion = 0, onPress }: Props) {
    const notes = invertNotes(buildChord(root, quality), inversion);
    const midis = notes.map(midiOf);
    const lo = Math.floor(Math.min(...midis) / 12) * 12;
    const marks: Record<number, KeyMark> = {};
    for (const m of midis) marks[m] = "sel";
    const rootMidi = midis.find((m) => (m - midiOf(root)) % 12 === 0);
    if (rootMidi !== undefined) marks[rootMidi] = "root";
    const clef = clefOf(Math.round(midis.reduce((a, b) => a + b, 0) / midis.length));
    const q = CHORD_QUALITIES[quality];
    return (
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:items-center">
            <StaffView clef={clef} notes={notes.map((n) => ({ note: n }))} layout="chord" caption={`${chordName(root, quality)} · ${q.name}`} />
            <div>
                <EarKeyboard lo={lo} hi={lo + 23} marks={marks} onPress={onPress} labels="all" label="Chord on the keyboard" />
                <p className="mt-1 text-center text-sm text-muted-foreground">
                    Blue is the root. {q.name}: root + {q.intervals.join(" + ")}.
                </p>
            </div>
        </div>
    );
}
