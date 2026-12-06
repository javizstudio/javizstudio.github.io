// Checks the music maths and the practice logic. Run with: npm run test:piano
import { LEVELS, MODES, ROUND_LENGTH, answerPitches, clefFor, freq, fullName, isBlack, isUnlocked, keyboardRange, octaveOf, pc, pickNote, pitchLabel, staffPosition, starsFor, weakest, type Stats } from "./notes";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
        failed++;
        console.log(`✗ ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    } else console.log(`✓ ${name}`);
};

// names and pitch
eq("middle C", fullName(60), "C4");
eq("A440", [fullName(69), freq(69)], ["A4", 440]);
eq("octave up doubles the frequency", freq(81) / freq(69), 2);
eq("black key names", [61, 63, 66, 68, 70].map(fullName), ["C♯4", "D♯4", "F♯4", "G♯4", "A♯4"]);
eq("lowest and highest used notes", [fullName(40), fullName(83)], ["E2", "B5"]);
eq("black keys", [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71].map(isBlack), [false, true, false, true, false, false, true, false, true, false, true, false]);
eq("pitch class of negative numbers", pc(-1), 11);
eq("button label for a black key", pitchLabel(1), "C♯/D♭");
eq("button label for a white key", pitchLabel(2), "D");
eq("octave", [octaveOf(60), octaveOf(59), octaveOf(48)], [4, 3, 3]);

// the staff: known reference notes
eq("treble: E4 is the bottom line", staffPosition(64, "treble"), 0);
eq("treble: G4 is the second line (the clef's curl)", staffPosition(67, "treble"), 2);
eq("treble: F5 is the top line", staffPosition(77, "treble"), 8);
eq("treble: middle C is on a ledger line below", staffPosition(60, "treble"), -2);
eq("treble: A5 is on a ledger line above", staffPosition(81, "treble"), 10);
eq("bass: G2 is the bottom line", staffPosition(43, "bass"), 0);
eq("bass: F3 is the line between the dots", staffPosition(53, "bass"), 6);
eq("bass: A3 is the top line", staffPosition(57, "bass"), 8);
eq("bass: middle C is on a ledger line above", staffPosition(60, "bass"), 10);
eq("bass: E2 is on a ledger line below", staffPosition(40, "bass"), -2);
eq("a sharp sits on its natural's line", staffPosition(61, "treble"), staffPosition(60, "treble"));
eq("grand staff picks the clef", [clefFor(LEVELS[6], 59), clefFor(LEVELS[6], 60)], ["bass", "treble"]);

// every note of every level fits on the staff (ledger lines at most 2 above or below) and on the keyboard
for (const l of LEVELS) {
    const clefs = l.notes.map((m) => staffPosition(m, clefFor(l, m)));
    const [lo, hi] = keyboardRange(l.notes);
    const ok = Math.min(...clefs) >= -4 && Math.max(...clefs) <= 12 && l.notes.every((m) => m >= lo && m <= hi) && pc(lo) === 0 && l.notes.length >= 3;
    eq(`level ${l.id} fits the staff and keyboard`, ok, true);
}
eq("level ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
eq("levels grow harder", LEVELS.slice(1).every((l, i) => l.notes.length >= LEVELS[i].notes.length || l.clef !== LEVELS[i].clef), true);
eq("only the last level has black keys", LEVELS.map((l) => l.notes.some(isBlack)), [false, false, false, false, false, false, false, true]);
eq("keyboard for C D E", keyboardRange(LEVELS[0].notes), [60, 71]);
eq("keyboard for one octave ends on the high C", keyboardRange(LEVELS[2].notes), [60, 72]);
eq("keyboard for treble clef", keyboardRange(LEVELS[3].notes), [60, 83]);
eq("white-key levels have 7 answer buttons, the black-key level 12", [answerPitches(LEVELS[0]).length, answerPitches(LEVELS[7]).length], [7, 12]);
eq("modes", MODES.map((m) => `${m.prompt}>${m.answer}`), ["staff>name", "key>name", "name>key", "staff>key"]);

// practice: weak notes come up more, never the same twice in a row
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const notes = [60, 62, 64, 65];
const stats: Stats = { 62: { right: 1, wrong: 9 }, 64: { right: 10, wrong: 0 } };
const rand = seeded(7);
const counts: Record<number, number> = {};
let last: number | null = null;
let repeats = 0;
for (let i = 0; i < 4000; i++) {
    const m = pickNote(notes, stats, last, rand);
    counts[m] = (counts[m] ?? 0) + 1;
    if (m === last) repeats++;
    last = m;
}
eq("never repeats the previous note", repeats, 0);
eq("the missed note D comes up most often", counts[62] > counts[64] * 2, true);
eq("a single-note pool still works", pickNote([60], {}, 60), 60);
eq("a pick is always in the pool", Object.keys(counts).every((k) => notes.includes(Number(k))), true);
eq("weakest notes", weakest({ 60: { right: 5, wrong: 5 }, 62: { right: 1, wrong: 9 }, 64: { right: 9, wrong: 0 }, 65: { right: 0, wrong: 1 } }), [62, 60]);

// stars and unlocking
eq("stars", [10, 9, 8, 7, 6, 0].map((c) => starsFor(c, ROUND_LENGTH)), [3, 2, 1, 1, 0, 0]);
eq("level 1 is always open", isUnlocked(0, {}), true);
eq("level 2 needs a star on level 1", [isUnlocked(1, {}), isUnlocked(1, { cde: 1 })], [false, true]);

console.log(failed ? `${failed} failure(s)` : "all Piano Notes checks pass");
process.exit(failed ? 1 : 0);
