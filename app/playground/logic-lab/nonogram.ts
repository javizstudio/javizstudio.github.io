// Nonograms (picture logic): clues come from a picture. A line solver does the logic,
// backtracking counts the solutions, and hints come from the line solver with a reason.

import { makeRng, type Rng } from "./rng";

export type Nonogram = { w: number; h: number; solution: number[]; rows: number[][]; cols: number[][]; name: string };

/** Run lengths of filled cells. An empty line is [0]. */
export function clueOf(line: readonly number[]): number[] {
    const out: number[] = [];
    let run = 0;
    for (const v of line) {
        if (v === 1) run++;
        else if (run) {
            out.push(run);
            run = 0;
        }
    }
    if (run) out.push(run);
    return out.length ? out : [0];
}

export function fromGrid(w: number, h: number, solution: number[], name = "picture"): Nonogram {
    const rows = Array.from({ length: h }, (_, r) => clueOf(solution.slice(r * w, r * w + w)));
    const cols = Array.from({ length: w }, (_, c) => clueOf(Array.from({ length: h }, (_, r) => solution[r * w + c])));
    return { w, h, solution, rows, cols, name };
}

export function fromRows(art: string[], name: string): Nonogram {
    const h = art.length;
    const w = art[0].length;
    return fromGrid(w, h, art.join("").split("").map((ch) => (ch === "#" ? 1 : 0)), name);
}

/** Every way to place `clue` in a line that fits the known cells (-1 unknown, 0 empty, 1 filled). */
export function lineForced(clue: readonly number[], known: readonly number[]): { forced: number[]; count: number } {
    const n = known.length;
    const blocks = clue[0] === 0 ? [] : clue;
    const orArr = new Array(n).fill(0);
    const andArr = new Array(n).fill(1);
    const cur = new Array(n).fill(0);
    let count = 0;
    const record = () => {
        count++;
        for (let i = 0; i < n; i++) {
            orArr[i] |= cur[i];
            andArr[i] &= cur[i];
        }
    };
    const rec = (bi: number, pos: number) => {
        if (bi === blocks.length) {
            for (let i = pos; i < n; i++) if (known[i] === 1) return;
            for (let i = pos; i < n; i++) cur[i] = 0;
            record();
            return;
        }
        const len = blocks[bi];
        let rest = 0;
        for (let k = bi + 1; k < blocks.length; k++) rest += blocks[k] + 1;
        for (let s = pos; s + len + rest <= n; s++) {
            if (s > pos && known[s - 1] === 1) break;
            let ok = true;
            for (let i = s; i < s + len; i++) if (known[i] === 0) { ok = false; break; }
            if (ok && s + len < n && known[s + len] === 1) ok = false;
            if (!ok) continue;
            for (let i = pos; i < s; i++) cur[i] = 0;
            for (let i = s; i < s + len; i++) cur[i] = 1;
            if (s + len < n) cur[s + len] = 0;
            rec(bi + 1, Math.min(n, s + len + 1));
        }
    };
    rec(0, 0);
    const forced = new Array(n).fill(-1);
    if (count > 0) for (let i = 0; i < n; i++) forced[i] = andArr[i] ? 1 : orArr[i] ? -1 : 0;
    return { forced, count };
}

export type LineStep = { orient: "row" | "column"; index: number; cells: { i: number; v: number }[] };

/** Repeats the single-line logic until nothing changes. */
export function lineSolve(p: Nonogram, start?: readonly number[]): { grid: number[]; solved: boolean; contradiction: boolean; steps: LineStep[] } {
    const grid = start ? start.slice() : new Array(p.w * p.h).fill(-1);
    const steps: LineStep[] = [];
    let changed = true;
    let contradiction = false;
    while (changed && !contradiction) {
        changed = false;
        for (const orient of ["row", "column"] as const) {
            const lines = orient === "row" ? p.h : p.w;
            for (let k = 0; k < lines; k++) {
                const idx: number[] = [];
                if (orient === "row") for (let c = 0; c < p.w; c++) idx.push(k * p.w + c);
                else for (let r = 0; r < p.h; r++) idx.push(r * p.w + k);
                const known = idx.map((i) => grid[i]);
                const { forced, count } = lineForced(orient === "row" ? p.rows[k] : p.cols[k], known);
                if (count === 0) {
                    contradiction = true;
                    break;
                }
                const cells: { i: number; v: number }[] = [];
                forced.forEach((v, j) => {
                    if (v !== -1 && known[j] === -1) {
                        grid[idx[j]] = v;
                        cells.push({ i: idx[j], v });
                    }
                });
                if (cells.length) {
                    steps.push({ orient, index: k, cells });
                    changed = true;
                }
            }
            if (contradiction) break;
        }
    }
    return { grid, solved: !contradiction && grid.every((v) => v !== -1), contradiction, steps };
}

/** Counts solutions (stops at `limit`). Uses the line solver, then guesses. */
export function countSolutions(p: Nonogram, limit = 2, start?: readonly number[]): { count: number; nodes: number } {
    let nodes = 0;
    const rec = (known: number[]): number => {
        nodes++;
        const r = lineSolve(p, known);
        if (r.contradiction) return 0;
        const u = r.grid.indexOf(-1);
        if (u < 0) return 1;
        let c = 0;
        for (const v of [1, 0]) {
            const k = r.grid.slice();
            k[u] = v;
            c += rec(k);
            if (c >= limit) return c;
        }
        return c;
    };
    const count = rec(start ? start.slice() : new Array(p.w * p.h).fill(-1));
    return { count, nodes };
}

export const isLineSolvable = (p: Nonogram) => lineSolve(p).solved;

export function makeRandomNonogram(w: number, h: number, density: number, seed: number): Nonogram {
    const rng: Rng = makeRng(seed);
    let fallback: Nonogram | null = null;
    for (let attempt = 0; attempt < 600; attempt++) {
        const sol = Array.from({ length: w * h }, () => (rng() < density ? 1 : 0));
        const filled = sol.filter(Boolean).length;
        if (filled < w * h * 0.3) continue;
        const p = fromGrid(w, h, sol, "mystery picture");
        if (isLineSolvable(p)) return p;
        if (!fallback && countSolutions(p, 2).count === 1) fallback = p;
    }
    if (fallback) return fallback;
    // last resort: a full block picture is always unique
    return fromGrid(w, h, new Array(w * h).fill(1), "mystery picture");
}

export type NonogramHint = { index: number; value: number; kind: "fix" | "line" | "search"; reason: string };

function describe(p: Nonogram, orient: "row" | "column", k: number, known: number[], value: number): string {
    const clue = orient === "row" ? p.rows[k] : p.cols[k];
    const n = known.length;
    const name = `${orient} ${k + 1}`;
    const sum = clue[0] === 0 ? 0 : clue.reduce((a, b) => a + b, 0);
    const gaps = clue[0] === 0 ? 0 : clue.length - 1;
    if (sum === 0) return `The clue for ${name} is 0, so every cell in it stays empty.`;
    if (sum + gaps === n) return `The blocks and gaps in ${name} add up to exactly ${n}, so there is no room to move. Every block is fixed.`;
    const filledKnown = known.filter((v) => v === 1).length;
    if (value === 0 && filledKnown === sum) return `${name[0].toUpperCase()}${name.slice(1)} already has all ${sum} of its filled cells, so the rest are empty.`;
    if (value === 1 && filledKnown === 0) return `Slide the blocks of ${name} as far left or up and then as far right or down. The cells that are always covered must be filled.`;
    return `Look at the clue for ${name} and the cells you have marked. Only this choice fits.`;
}

/** marks: 0 = untouched, 1 = filled, 2 = crossed. Returns a cell that is certain. */
export function nonogramHint(p: Nonogram, marks: readonly number[]): NonogramHint | null {
    const sol = p.solution;
    const wrong = marks.findIndex((m, i) => (m === 1 && sol[i] !== 1) || (m === 2 && sol[i] !== 0));
    if (wrong >= 0) {
        return { index: wrong, value: sol[wrong], kind: "fix", reason: `The mark in row ${Math.floor(wrong / p.w) + 1}, column ${(wrong % p.w) + 1} is not right. Check its row and column clues.` };
    }
    const known = marks.map((m) => (m === 1 ? 1 : m === 2 ? 0 : -1));
    if (known.every((v) => v !== -1)) return null;
    // 1. a single line with what the player has marked
    let best: { orient: "row" | "column"; k: number; i: number; v: number; count: number } | null = null;
    for (const orient of ["row", "column"] as const) {
        const lines = orient === "row" ? p.h : p.w;
        for (let k = 0; k < lines; k++) {
            const idx: number[] = [];
            if (orient === "row") for (let c = 0; c < p.w; c++) idx.push(k * p.w + c);
            else for (let r = 0; r < p.h; r++) idx.push(r * p.w + k);
            const kn = idx.map((i) => known[i]);
            const { forced, count } = lineForced(orient === "row" ? p.rows[k] : p.cols[k], kn);
            for (let j = 0; j < forced.length; j++) {
                if (forced[j] !== -1 && kn[j] === -1 && (!best || count < best.count)) best = { orient, k, i: idx[j], v: forced[j], count };
            }
        }
    }
    if (best) {
        const idx: number[] = [];
        if (best.orient === "row") for (let c = 0; c < p.w; c++) idx.push(best.k * p.w + c);
        else for (let r = 0; r < p.h; r++) idx.push(r * p.w + best.k);
        return { index: best.i, value: best.v, kind: "line", reason: describe(p, best.orient, best.k, idx.map((i) => known[i]), best.v) };
    }
    // 2. several lines working together
    const r = lineSolve(p, known);
    const first = r.steps[0]?.cells[0];
    if (first && !r.contradiction) {
        return { index: first.i, value: first.v, kind: "line", reason: "Use the clues of the rows and the columns together. The crossing clues leave only this choice." };
    }
    const i = known.indexOf(-1);
    return { index: i, value: sol[i], kind: "search", reason: "This one needs a careful try: the other choice would break a clue later." };
}

export const rowDone = (p: Nonogram, marks: readonly number[], r: number) =>
    clueOf(marks.slice(r * p.w, r * p.w + p.w).map((m) => (m === 1 ? 1 : 0))).join() === p.rows[r].join();
export const colDone = (p: Nonogram, marks: readonly number[], c: number) =>
    clueOf(Array.from({ length: p.h }, (_, r) => (marks[r * p.w + c] === 1 ? 1 : 0))).join() === p.cols[c].join();
export const isNonogramSolved = (p: Nonogram, marks: readonly number[]) => p.solution.every((v, i) => (marks[i] === 1) === (v === 1));
