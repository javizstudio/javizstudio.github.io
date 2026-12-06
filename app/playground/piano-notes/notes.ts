// Piano Notes: the music and game logic (no React here, so the tests can run it).
// Notes are MIDI numbers: middle C is 60, C4 in scientific pitch notation.

export type Clef = "treble" | "bass";

const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const FLATS: Record<number, string> = { 1: "D♭", 3: "E♭", 6: "G♭", 8: "A♭", 10: "B♭" };
const LETTER_INDEX = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]; // which letter C D E F G A B a pitch class is written on (sharps sit on the lower letter)

export const pc = (m: number) => ((m % 12) + 12) % 12;
export const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(pc(m));
export const octaveOf = (m: number) => Math.floor(m / 12) - 1;
/** "F♯" */
export const pitchName = (m: number) => NAMES[pc(m)];
/** "F♯4" */
export const fullName = (m: number) => `${pitchName(m)}${octaveOf(m)}`;
/** The name on an answer button: "F♯/G♭" for black keys */
export const pitchLabel = (p: number) => (FLATS[p] ? `${NAMES[p]}/${FLATS[p]}` : NAMES[p]);
/** "G♭4" for the black key that is also F♯4, otherwise null */
export const altName = (m: number) => (FLATS[pc(m)] ? `${FLATS[pc(m)]}${octaveOf(m)}` : null);
export const freq = (m: number) => 440 * 2 ** ((m - 69) / 12);

// ---------- the staff ----------
const diatonic = (m: number) => octaveOf(m) * 7 + LETTER_INDEX[pc(m)];
/** Treble staff: bottom line is E4. Bass staff: bottom line is G2. */
const BOTTOM_LINE = { treble: diatonic(64), bass: diatonic(43) };
/** Steps above the bottom line: 0 is the bottom line, 1 the first space, 2 the second line … 8 the top line. */
export const staffPosition = (m: number, clef: Clef) => diatonic(m) - BOTTOM_LINE[clef];

// ---------- levels ----------
export type Level = {
    id: string;
    title: string;
    /** Which staff to draw. "both" picks bass below middle C and treble from middle C up. */
    clef: Clef | "both";
    notes: number[];
    tip: string;
};

const run = (from: number, to: number, black = false) => {
    const out: number[] = [];
    for (let m = from; m <= to; m++) if (black || !isBlack(m)) out.push(m);
    return out;
};

export const LEVELS: Level[] = [
    { id: "cde", title: "Meet C D E", clef: "treble", notes: run(60, 64), tip: "Middle C (C4) sits on a short ledger line below the treble staff. D hangs just under the bottom line, and E sits on the bottom line." },
    { id: "five", title: "Five fingers", clef: "treble", notes: run(60, 67), tip: "Put your right thumb on middle C: thumb C, then D E F G for the other four fingers." },
    { id: "octave", title: "One octave", clef: "treble", notes: run(60, 72), tip: "Notes repeat every 8 white keys. The two black keys always sit right of C and D, the three right of F, G and A." },
    { id: "treble", title: "Treble clef", clef: "treble", notes: run(60, 81), tip: "Lines, bottom to top: Every Good Boy Does Fine (E G B D F). Spaces spell FACE (F A C E)." },
    { id: "bass-intro", title: "Bass clef intro", clef: "bass", notes: run(48, 60), tip: "The two dots of the bass clef surround the F line. Middle C sits on a ledger line above the bass staff." },
    { id: "bass", title: "Bass clef", clef: "bass", notes: run(40, 60), tip: "Lines, bottom to top: Good Boys Do Fine Always (G B D F A). Spaces: All Cows Eat Grass (A C E G)." },
    { id: "grand", title: "Grand staff", clef: "both", notes: run(48, 72), tip: "Left hand reads the bass clef, right hand the treble clef. Middle C is the bridge between them." },
    { id: "black", title: "Black keys", clef: "both", notes: run(48, 72, true), tip: "A sharp (♯) is the key just to the right. The same black key is also a flat (♭) of the white key to its right." },
];

export const clefFor = (level: Level, m: number): Clef => (level.clef === "both" ? (m < 60 ? "bass" : "treble") : level.clef);

/** The keys to draw: from the C at or below the lowest note to the B above the highest (or that C itself). */
export function keyboardRange(notes: number[]): [number, number] {
    const lo = Math.min(...notes);
    const hi = Math.max(...notes);
    return [lo - pc(lo), pc(hi) === 0 ? hi : hi - pc(hi) + 11];
}

/** The answer buttons for naming notes: pitch classes, black ones only if the level has them. */
export const answerPitches = (level: Level) => (level.notes.some(isBlack) ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [0, 2, 4, 5, 7, 9, 11]);

// ---------- modes ----------
export type Mode = { id: string; icon: string; title: string; desc: string; prompt: "staff" | "key" | "name"; answer: "name" | "key" };
export const MODES: Mode[] = [
    { id: "staff-name", icon: "🎼", title: "Read the staff", desc: "A note appears on the staff. Name it.", prompt: "staff", answer: "name" },
    { id: "key-name", icon: "🎹", title: "Name the key", desc: "A key lights up on the keyboard. Name it.", prompt: "key", answer: "name" },
    { id: "name-key", icon: "🔤", title: "Find the key", desc: "You get a note name. Press that exact key.", prompt: "name", answer: "key" },
    { id: "staff-key", icon: "🎯", title: "Staff to keyboard", desc: "A note appears on the staff. Press its key.", prompt: "staff", answer: "key" },
];

// ---------- practising the notes you miss ----------
export type Stats = Record<number, { right: number; wrong: number }>;

export const missRate = (s: Stats, m: number) => {
    const x = s[m];
    return x && x.right + x.wrong > 0 ? x.wrong / (x.right + x.wrong) : 0;
};

/** Pick the next note. Notes you often miss come up more (up to 5 times as often). Never the same note twice in a row. */
export function pickNote(notes: number[], stats: Stats, last: number | null, rand = Math.random): number {
    const pool = notes.length > 1 ? notes.filter((m) => m !== last) : notes;
    const weights = pool.map((m) => 1 + 4 * missRate(stats, m));
    let r = rand() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r < 0) return pool[i];
    }
    return pool[pool.length - 1];
}

export const ROUND_LENGTH = 10;
/** 3 stars for a perfect round, 2 for 90%, 1 for 70%. One star unlocks the next level. */
export const starsFor = (correct: number, total: number) => {
    const r = total ? correct / total : 0;
    return r >= 1 ? 3 : r >= 0.9 ? 2 : r >= 0.7 ? 1 : 0;
};

export const isUnlocked = (index: number, stars: Record<string, number>) => index === 0 || (stars[LEVELS[index - 1].id] ?? 0) >= 1;

/** The notes you miss most, worst first (at least 2 answers and some misses). */
export function weakest(stats: Stats, n = 4): number[] {
    return Object.entries(stats)
        .map(([m, s]) => ({ m: Number(m), s, rate: missRate(stats, Number(m)) }))
        .filter(({ s, rate }) => s.right + s.wrong >= 2 && rate > 0)
        .sort((a, b) => b.rate - a.rate || b.s.wrong - a.s.wrong)
        .slice(0, n)
        .map((x) => x.m);
}
