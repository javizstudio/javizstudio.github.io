// Mini sudoku: 4x4 (2x2 boxes) and 6x6 (boxes 2 rows tall, 3 columns wide).
// Solver counts solutions (up to a limit), generator removes cells while the puzzle stays unique.

import { makeRng, shuffle, type Rng } from "./rng";

export type SudokuSpec = { size: number; boxR: number; boxC: number };
export const SPEC4: SudokuSpec = { size: 4, boxR: 2, boxC: 2 };
export const SPEC6: SudokuSpec = { size: 6, boxR: 2, boxC: 3 };

export type SudokuPuzzle = {
    spec: SudokuSpec;
    givens: number[]; // 0 = empty
    solution: number[];
    /** logic: solvable with only "single" steps. nodes: search nodes the backtracking solver needed. */
    rating: { givens: number; logic: boolean; nodes: number };
};

export type Unit = { kind: "row" | "column" | "box"; cells: number[] };

export function unitsOf(spec: SudokuSpec): Unit[] {
    const { size, boxR, boxC } = spec;
    const units: Unit[] = [];
    for (let r = 0; r < size; r++) units.push({ kind: "row", cells: Array.from({ length: size }, (_, c) => r * size + c) });
    for (let c = 0; c < size; c++) units.push({ kind: "column", cells: Array.from({ length: size }, (_, r) => r * size + c) });
    for (let br = 0; br < size / boxR; br++) {
        for (let bc = 0; bc < size / boxC; bc++) {
            const cells: number[] = [];
            for (let r = 0; r < boxR; r++) for (let c = 0; c < boxC; c++) cells.push((br * boxR + r) * size + bc * boxC + c);
            units.push({ kind: "box", cells });
        }
    }
    return units;
}

const peerCache = new Map<string, number[][]>();
export function peersOf(spec: SudokuSpec): number[][] {
    const key = `${spec.size}-${spec.boxR}-${spec.boxC}`;
    const hit = peerCache.get(key);
    if (hit) return hit;
    const n = spec.size * spec.size;
    const sets: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
    for (const u of unitsOf(spec)) for (const a of u.cells) for (const b of u.cells) if (a !== b) sets[a].add(b);
    const out = sets.map((s) => [...s]);
    peerCache.set(key, out);
    return out;
}

const popcount = (m: number) => {
    let c = 0;
    for (; m; m &= m - 1) c++;
    return c;
};

/** Bit (v-1) is set when value v can go in cell i. */
export function candidates(spec: SudokuSpec, grid: readonly number[], i: number): number {
    let mask = (1 << spec.size) - 1;
    for (const p of peersOf(spec)[i]) if (grid[p]) mask &= ~(1 << (grid[p] - 1));
    return mask;
}

export type SearchResult = { count: number; nodes: number; first: number[] | null };

/** Backtracking search. Stops after `limit` solutions. With an rng the value order is shuffled. */
export function search(spec: SudokuSpec, start: readonly number[], limit = 2, rng?: Rng): SearchResult {
    const grid = start.slice();
    let count = 0;
    let nodes = 0;
    let first: number[] | null = null;
    const rec = () => {
        nodes++;
        let best = -1;
        let bestMask = 0;
        let bestCount = 99;
        for (let i = 0; i < grid.length; i++) {
            if (grid[i]) continue;
            const m = candidates(spec, grid, i);
            const c = popcount(m);
            if (c < bestCount) {
                best = i;
                bestMask = m;
                bestCount = c;
                if (c === 0) return;
            }
        }
        if (best < 0) {
            count++;
            if (!first) first = grid.slice();
            return;
        }
        let values: number[] = [];
        for (let v = 1; v <= spec.size; v++) if (bestMask & (1 << (v - 1))) values.push(v);
        if (rng) values = shuffle(rng, values);
        for (const v of values) {
            grid[best] = v;
            rec();
            grid[best] = 0;
            if (count >= limit) return;
        }
    };
    // a start grid with a clash can never be solved
    for (let i = 0; i < grid.length; i++) {
        if (!grid[i]) continue;
        const v = grid[i];
        for (const p of peersOf(spec)[i]) if (grid[p] === v) return { count: 0, nodes: 1, first: null };
    }
    rec();
    return { count, nodes, first };
}

export type Single = { index: number; value: number; how: "naked" | "hidden"; unit?: Unit };

/** Finds one naked or hidden single in a grid, or null. */
export function findSingle(spec: SudokuSpec, grid: readonly number[]): Single | null {
    for (let i = 0; i < grid.length; i++) {
        if (grid[i]) continue;
        const m = candidates(spec, grid, i);
        if (popcount(m) === 1) return { index: i, value: Math.log2(m) + 1, how: "naked" };
    }
    for (const unit of unitsOf(spec)) {
        for (let v = 1; v <= spec.size; v++) {
            if (unit.cells.some((c) => grid[c] === v)) continue;
            const spots = unit.cells.filter((c) => !grid[c] && candidates(spec, grid, c) & (1 << (v - 1)));
            if (spots.length === 1) return { index: spots[0], value: v, how: "hidden", unit };
        }
    }
    return null;
}

export function solveBySingles(spec: SudokuSpec, start: readonly number[]): { solved: boolean; grid: number[] } {
    const grid = start.slice();
    for (;;) {
        const s = findSingle(spec, grid);
        if (!s) break;
        grid[s.index] = s.value;
    }
    return { solved: grid.every((v) => v > 0), grid };
}

export function makeSudoku(spec: SudokuSpec, targetGivens: number, logicOnly: boolean, seed: number): SudokuPuzzle {
    const rng = makeRng(seed);
    const solution = search(spec, new Array(spec.size * spec.size).fill(0), 1, rng).first as number[];
    const grid = solution.slice();
    let givens = grid.length;
    for (const i of shuffle(rng, grid.map((_, k) => k))) {
        if (givens <= targetGivens) break;
        const old = grid[i];
        grid[i] = 0;
        const ok = logicOnly ? solveBySingles(spec, grid).solved : search(spec, grid, 2).count === 1;
        if (ok) givens--;
        else grid[i] = old;
    }
    const s = search(spec, grid, 2);
    return { spec, givens: grid, solution, rating: { givens, logic: solveBySingles(spec, grid).solved, nodes: s.nodes } };
}

/** Build a puzzle from hand-written rows ("1..4" style, dots for blanks). */
export function sudokuFromRows(spec: SudokuSpec, rows: string[]): SudokuPuzzle {
    const givens = rows.join("").split("").map((ch) => (ch === "." ? 0 : Number(ch)));
    const s = search(spec, givens, 2);
    return {
        spec,
        givens,
        solution: s.first ?? [],
        rating: { givens: givens.filter(Boolean).length, logic: solveBySingles(spec, givens).solved, nodes: s.nodes },
    };
}

export type SudokuHint = { index: number; value: number; kind: "fix" | "naked" | "hidden" | "search"; reason: string };

const cellName = (spec: SudokuSpec, i: number) => `row ${Math.floor(i / spec.size) + 1}, column ${(i % spec.size) + 1}`;

/** One cell that is certain, with a short reason. `label` turns a value into text (a number or a picture name). */
export function sudokuHint(puzzle: SudokuPuzzle, grid: readonly number[], label: (v: number) => string = String): SudokuHint | null {
    const { spec, solution } = puzzle;
    const wrong = grid.findIndex((v, i) => v !== 0 && v !== solution[i]);
    if (wrong >= 0) {
        return { index: wrong, value: solution[wrong], kind: "fix", reason: `Something is not right at ${cellName(spec, wrong)}. Look at its row, column and box again.` };
    }
    if (grid.every((v) => v > 0)) return null;
    const single = findSingle(spec, grid);
    if (single) {
        const { index, value } = single;
        if (single.how === "naked") {
            const seen = [...new Set(peersOf(spec)[index].map((p) => grid[p]).filter(Boolean))].sort((a, b) => a - b);
            const list = seen.map(label);
            const text = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0];
            return { index, value, kind: "naked", reason: `Its row, column and box already have ${text}, so this must be ${label(value)}.` };
        }
        return { index, value, kind: "hidden", reason: `In this ${single.unit?.kind}, ${label(value)} has no other place to go, so it belongs here.` };
    }
    let best = -1;
    let bestCount = 99;
    for (let i = 0; i < grid.length; i++) {
        if (grid[i]) continue;
        const c = popcount(candidates(spec, grid, i));
        if (c < bestCount) {
            best = i;
            bestCount = c;
        }
    }
    return { index: best, value: solution[best], kind: "search", reason: `This one is tricky. Only ${label(solution[best])} works here, because every other choice leads to a clash later.` };
}

export const hasClash = (spec: SudokuSpec, grid: readonly number[], i: number): boolean =>
    grid[i] !== 0 && peersOf(spec)[i].some((p) => grid[p] === grid[i]);

/** Units that are completely filled with no repeats. */
export function completeUnits(spec: SudokuSpec, grid: readonly number[]): number {
    let n = 0;
    for (const u of unitsOf(spec)) {
        const vals = u.cells.map((c) => grid[c]);
        if (vals.every((v) => v > 0) && new Set(vals).size === spec.size) n++;
    }
    return n;
}
