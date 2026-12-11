// The beat grid: instruments (rows) by 16 steps (columns), plus a short share code.
import { BASS_MIDI, MELODY_ROOT, scaleMidi } from "./music";
import { MAX_BPM, MIN_BPM, STEPS } from "./clock";

export type RowKind = "drum" | "bass" | "melody";

export type Row = {
    id: string;
    label: string;
    icon: string;
    kind: RowKind;
    /** Pitch for bass and melody rows */
    midi?: number;
    color: string;
};

export const ROWS: readonly Row[] = [
    { id: "kick", label: "Kick", icon: "🥁", kind: "drum", color: "#f97316" },
    { id: "snare", label: "Snare", icon: "🪘", kind: "drum", color: "#ef4444" },
    { id: "hat", label: "Hi-hat", icon: "🎩", kind: "drum", color: "#eab308" },
    { id: "open", label: "Open hat", icon: "💿", kind: "drum", color: "#84cc16" },
    { id: "clap", label: "Clap", icon: "👏", kind: "drum", color: "#ec4899" },
    { id: "bass", label: "Bass", icon: "🎸", kind: "bass", midi: BASS_MIDI, color: "#8b5cf6" },
    { id: "mC2", label: "High C", icon: "🏠", kind: "melody", midi: scaleMidi(MELODY_ROOT, 5), color: "#06b6d4" },
    { id: "mA", label: "A", icon: "🎹", kind: "melody", midi: scaleMidi(MELODY_ROOT, 4), color: "#0ea5e9" },
    { id: "mG", label: "G", icon: "🎹", kind: "melody", midi: scaleMidi(MELODY_ROOT, 3), color: "#3b82f6" },
    { id: "mE", label: "E", icon: "🎹", kind: "melody", midi: scaleMidi(MELODY_ROOT, 2), color: "#6366f1" },
    { id: "mD", label: "D", icon: "🎹", kind: "melody", midi: scaleMidi(MELODY_ROOT, 1), color: "#14b8a6" },
    { id: "mC", label: "Home C", icon: "🏠", kind: "melody", midi: scaleMidi(MELODY_ROOT, 0), color: "#10b981" },
];

export type RowId = string;

/** grid[row][step] is true when that cell makes a sound. Rows follow the ROWS order. */
export type Grid = boolean[][];

export const HOME_ROWS: readonly string[] = ["mC", "mC2"];
export const MELODY_IDS = ROWS.filter((r) => r.kind === "melody").map((r) => r.id);

export const rowIndex = (id: string) => {
    const i = ROWS.findIndex((r) => r.id === id);
    if (i < 0) throw new Error(`unknown row ${id}`);
    return i;
};

export const emptyGrid = (): Grid => ROWS.map(() => Array<boolean>(STEPS).fill(false));

export const cloneGrid = (g: Grid): Grid => g.map((r) => r.slice());

/** Build a grid from lists of step numbers, e.g. pat({ kick: [0, 8], snare: [4, 12] }). */
export function pat(spec: Record<string, readonly number[]>): Grid {
    const g = emptyGrid();
    for (const [id, steps] of Object.entries(spec)) for (const s of steps) g[rowIndex(id)][s] = true;
    return g;
}

/** The steps that are switched on in a row. */
export const stepsOf = (g: Grid, id: string): number[] => g[rowIndex(id)].flatMap((on, i) => (on ? [i] : []));

export const toggleCell = (g: Grid, row: number, step: number): Grid => g.map((r, i) => (i === row ? r.map((on, s) => (s === step ? !on : on)) : r));

export const countNotes = (g: Grid) => g.reduce((a, r) => a + r.filter(Boolean).length, 0);

export const gridsEqual = (a: Grid, b: Grid) => a.length === b.length && a.every((r, i) => r.every((v, s) => v === b[i][s]));

// ---------- share code ----------
// The check digit uses odd weights, so any single wrong digit is caught.
// BM1-<bpm 2 hex><swing 1 hex><check 1 hex>-<12 rows x 4 hex>, written in groups of four.

const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, "0");

const checksum = (digits: string) => {
    let sum = 0;
    for (let i = 0; i < digits.length; i++) sum += (parseInt(digits[i], 16) * (2 * (i % 8) + 1)) % 16;
    return sum % 16;
};

export type Beat = { grid: Grid; bpm: number; swing: number };

export function encodeBeat({ grid, bpm, swing }: Beat): string {
    const rows = grid.map((r) => hex(r.reduce((a, on, s) => a | (on ? 1 << s : 0), 0), 4)).join("");
    const head = hex(Math.round(bpm), 2) + hex(Math.round(swing * 10), 1);
    const body = head + hex(checksum(head + rows), 1) + rows;
    return "BM1-" + (body.match(/.{1,4}/g) ?? []).join("-");
}

export type Decoded = { ok: true; beat: Beat } | { ok: false; error: string };

export function decodeBeat(code: string): Decoded {
    const text = code.trim().toUpperCase().replace(/[\s-]/g, "");
    if (!text.startsWith("BM1")) return { ok: false, error: "A beat code starts with BM1." };
    const body = text.slice(3);
    if (body.length !== 4 + ROWS.length * 4) return { ok: false, error: "This code is the wrong length. Check that you copied all of it." };
    if (!/^[0-9A-F]+$/.test(body)) return { ok: false, error: "A beat code only has the digits 0 to 9 and the letters A to F." };
    const head = body.slice(0, 3);
    const rows = body.slice(4);
    if (parseInt(body[3], 16) !== checksum(head + rows)) return { ok: false, error: "The code has a typo somewhere. Check it and try again." };
    const bpm = parseInt(head.slice(0, 2), 16);
    const swing = parseInt(head[2], 16) / 10;
    if (bpm < MIN_BPM || bpm > MAX_BPM || swing > 1) return { ok: false, error: "The tempo in this code is out of range." };
    const grid = ROWS.map((_, r) => {
        const bits = parseInt(rows.slice(r * 4, r * 4 + 4), 16);
        return Array.from({ length: STEPS }, (_, s) => (bits & (1 << s)) !== 0);
    });
    return { ok: true, beat: { grid, bpm, swing } };
}
