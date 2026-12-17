// Pitches. Equal temperament with A4 = 440 Hz. MIDI note 69 is A4.

export const midiFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Major pentatonic: C D E G A. Any mix of these notes sounds nice together. */
export const PENTATONIC = [0, 2, 4, 7, 9] as const;
export const NOTE_LETTERS = ["C", "D", "E", "G", "A"] as const;

/** Degree 0..4 are the five notes, degree 5 is the home note one octave up. */
export function scaleMidi(rootMidi: number, degree: number): number {
    const oct = Math.floor(degree / 5);
    return rootMidi + 12 * oct + PENTATONIC[((degree % 5) + 5) % 5];
}

export const MELODY_ROOT = 60; // middle C
export const BASS_MIDI = 36; // low C
