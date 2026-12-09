// Logic grid puzzles: n people stand in a row, each has a different thing (pet, snack, toy).
// Clues are checked against every permutation, so "exactly one solution" is proven by brute force.
// A small clue-by-clue propagation gives hints that follow from the clues.

import { makeRng, shuffle, type Rng } from "./rng";

export type Theme = { id: string; title: string; people: string[]; things: { name: string; emoji: string }[] };

export const THEMES: Theme[] = [
    {
        id: "pets",
        title: "Who has which pet?",
        people: ["Ann", "Ben", "Cy", "Di"],
        things: [
            { name: "cat", emoji: "🐱" },
            { name: "dog", emoji: "🐶" },
            { name: "fish", emoji: "🐟" },
            { name: "rabbit", emoji: "🐰" },
        ],
    },
    {
        id: "snacks",
        title: "Who eats which snack?",
        people: ["Mia", "Leo", "Zoe", "Sam"],
        things: [
            { name: "apple", emoji: "🍎" },
            { name: "banana", emoji: "🍌" },
            { name: "grapes", emoji: "🍇" },
            { name: "cookie", emoji: "🍪" },
        ],
    },
    {
        id: "toys",
        title: "Who plays with which toy?",
        people: ["Kai", "Eve", "Raj", "Uma"],
        things: [
            { name: "ball", emoji: "⚽" },
            { name: "kite", emoji: "🪁" },
            { name: "robot", emoji: "🤖" },
            { name: "drum", emoji: "🥁" },
        ],
    },
];

export type Clue =
    | { t: "is"; p: number; x: number }
    | { t: "not"; p: number; x: number }
    | { t: "either"; p: number; x: number; y: number }
    | { t: "next"; x: number; y: number }
    | { t: "left"; x: number; y: number };

export type ClueKind = Clue["t"];

/** perm[p] = the thing person p has. */
export function holds(c: Clue, perm: readonly number[]): boolean {
    const owner = (x: number) => perm.indexOf(x);
    switch (c.t) {
        case "is": return perm[c.p] === c.x;
        case "not": return perm[c.p] !== c.x;
        case "either": return perm[c.p] === c.x || perm[c.p] === c.y;
        case "next": return Math.abs(owner(c.x) - owner(c.y)) === 1;
        case "left": return owner(c.x) < owner(c.y);
    }
}

export function clueText(c: Clue, theme: Theme): string {
    const th = (x: number) => `the ${theme.things[x].name}`;
    const who = (p: number) => theme.people[p];
    switch (c.t) {
        case "is": return `${who(c.p)} has ${th(c.x)}.`;
        case "not": return `${who(c.p)} does not have ${th(c.x)}.`;
        case "either": return `${who(c.p)} has ${th(c.x)} or ${th(c.y)}.`;
        case "next": return `The owner of ${th(c.x)} stands right next to the owner of ${th(c.y)}.`;
        case "left": return `The owner of ${th(c.x)} stands somewhere to the left of the owner of ${th(c.y)}.`;
    }
}

export function permutations(n: number): number[][] {
    const out: number[][] = [];
    const rec = (cur: number[], used: boolean[]) => {
        if (cur.length === n) { out.push(cur.slice()); return; }
        for (let x = 0; x < n; x++) {
            if (used[x]) continue;
            used[x] = true;
            cur.push(x);
            rec(cur, used);
            cur.pop();
            used[x] = false;
        }
    };
    rec([], new Array(n).fill(false));
    return out;
}

export const solutionsOf = (n: number, clues: readonly Clue[]): number[][] => permutations(n).filter((perm) => clues.every((c) => holds(c, perm)));

export type GridPuzzle = { n: number; theme: Theme; clues: Clue[]; solution: number[]; texts: string[] };

function allTrueClues(n: number, sol: number[], kinds: readonly ClueKind[]): Clue[] {
    const out: Clue[] = [];
    const owner = (x: number) => sol.indexOf(x);
    for (let p = 0; p < n; p++) {
        for (let x = 0; x < n; x++) {
            if (kinds.includes("is") && sol[p] === x) out.push({ t: "is", p, x });
            if (kinds.includes("not") && sol[p] !== x) out.push({ t: "not", p, x });
            for (let y = 0; y < n; y++) {
                if (kinds.includes("either") && x < y && (sol[p] === x || sol[p] === y)) out.push({ t: "either", p, x, y });
            }
        }
    }
    for (let x = 0; x < n; x++) {
        for (let y = 0; y < n; y++) {
            if (x === y) continue;
            if (kinds.includes("next") && x < y && Math.abs(owner(x) - owner(y)) === 1) out.push({ t: "next", x, y });
            if (kinds.includes("left") && owner(x) < owner(y)) out.push({ t: "left", x, y });
        }
    }
    return out;
}

export type Marks = ("" | "no" | "yes")[];

export type Step = { p: number; x: number; value: "no" | "yes"; reason: string };

/** Clue-by-clue reasoning. cand[p][x] says whether person p may still have thing x. */
export function propagate(n: number, clues: readonly Clue[], theme: Theme, marks?: Marks): { cand: boolean[][]; steps: Step[]; solved: boolean } {
    const cand = Array.from({ length: n }, () => new Array(n).fill(true));
    if (marks) {
        for (let p = 0; p < n; p++) {
            for (let x = 0; x < n; x++) {
                if (marks[p * n + x] === "no") cand[p][x] = false;
                if (marks[p * n + x] === "yes") {
                    for (let q = 0; q < n; q++) if (q !== p) cand[q][x] = false;
                    for (let y = 0; y < n; y++) if (y !== x) cand[p][y] = false;
                }
            }
        }
    }
    const perms = permutations(n);
    const steps: Step[] = [];
    const announcedYes = new Set<number>();
    let changed = true;
    while (changed) {
        changed = false;
        for (const clue of clues) {
            const ok = perms.filter((perm) => holds(clue, perm) && perm.every((x, p) => cand[p][x]));
            for (let p = 0; p < n; p++) {
                for (let x = 0; x < n; x++) {
                    if (cand[p][x] && !ok.some((perm) => perm[p] === x)) {
                        cand[p][x] = false;
                        changed = true;
                        steps.push({ p, x, value: "no", reason: `The clue "${clueText(clue, theme)}" rules this out.` });
                    }
                }
            }
        }
        for (let p = 0; p < n; p++) {
            const open = cand[p].map((v, x) => (v ? x : -1)).filter((x) => x >= 0);
            if (open.length === 1) {
                for (let q = 0; q < n; q++) {
                    if (q !== p && cand[q][open[0]]) {
                        cand[q][open[0]] = false;
                        changed = true;
                        steps.push({ p: q, x: open[0], value: "no", reason: `${theme.people[p]} can only have the ${theme.things[open[0]].name} now, so nobody else has it.` });
                    }
                }
            }
        }
        for (let x = 0; x < n; x++) {
            const open = cand.map((row, p) => (row[x] ? p : -1)).filter((p) => p >= 0);
            if (open.length === 1) {
                for (let y = 0; y < n; y++) {
                    if (y !== x && cand[open[0]][y]) {
                        cand[open[0]][y] = false;
                        changed = true;
                        steps.push({ p: open[0], x: y, value: "no", reason: `Only ${theme.people[open[0]]} can have the ${theme.things[x].name} now, so ${theme.people[open[0]]} has nothing else.` });
                    }
                }
            }
        }
    }
    for (let p = 0; p < n; p++) {
        const open = cand[p].map((v, x) => (v ? x : -1)).filter((x) => x >= 0);
        if (open.length === 1 && !announcedYes.has(p)) {
            announcedYes.add(p);
            steps.push({ p, x: open[0], value: "yes", reason: `Every other choice is crossed out for ${theme.people[p]}, so ${theme.people[p]} has the ${theme.things[open[0]].name}.` });
        }
    }
    return { cand, steps, solved: cand.every((row) => row.filter(Boolean).length === 1) };
}

export function makeGridPuzzle(n: number, kinds: readonly ClueKind[], seed: number): GridPuzzle {
    for (let salt = 0; salt < 200; salt++) {
        const rng: Rng = makeRng(seed * 977 + salt);
        const theme = THEMES[Math.floor(rng() * THEMES.length)];
        const solution = shuffle(rng, Array.from({ length: n }, (_, i) => i));
        const pool = shuffle(rng, allTrueClues(n, solution, kinds));
        let clues: Clue[] = [];
        for (const c of pool) {
            clues.push(c);
            if (solutionsOf(n, clues).length === 1) break;
        }
        if (solutionsOf(n, clues).length !== 1) continue;
        for (const c of shuffle(rng, clues.slice())) {
            const rest = clues.filter((k) => k !== c);
            if (solutionsOf(n, rest).length === 1) clues = rest;
        }
        const puzzle: GridPuzzle = { n, theme, clues, solution, texts: clues.map((c) => clueText(c, theme)) };
        if (clues.length >= n - 1 && propagate(n, clues, theme).solved) return puzzle;
    }
    throw new Error("could not build a logic grid");
}

/** Hand-made puzzle from a theme and a clue list. */
export function gridFromClues(n: number, theme: Theme, clues: Clue[]): GridPuzzle {
    const sols = solutionsOf(n, clues);
    return { n, theme, clues, solution: sols[0] ?? [], texts: clues.map((c) => clueText(c, theme)) };
}

/** What the screen shows: ✗ marks implied by ✓ marks are added when `auto` is on. */
export function displayMarks(n: number, manual: Marks, auto: boolean): Marks {
    const out = manual.slice();
    if (!auto) return out;
    for (let p = 0; p < n; p++) {
        for (let x = 0; x < n; x++) {
            if (manual[p * n + x] !== "yes") continue;
            for (let q = 0; q < n; q++) if (q !== p && !out[q * n + x]) out[q * n + x] = "no";
            for (let y = 0; y < n; y++) if (y !== x && !out[p * n + y]) out[p * n + y] = "no";
        }
    }
    return out;
}

export function isGridSolved(puzzle: GridPuzzle, shown: Marks): boolean {
    const { n, solution } = puzzle;
    for (let p = 0; p < n; p++) for (let x = 0; x < n; x++) if ((shown[p * n + x] === "yes") !== (solution[p] === x)) return false;
    return true;
}

export type GridHint = { p: number; x: number; value: "no" | "yes"; reason: string; kind: "fix" | "clue" };

export function gridHint(puzzle: GridPuzzle, shown: Marks): GridHint | null {
    const { n, solution, theme } = puzzle;
    for (let p = 0; p < n; p++) {
        for (let x = 0; x < n; x++) {
            const m = shown[p * n + x];
            if (m && (m === "yes") !== (solution[p] === x)) {
                return { p, x, value: solution[p] === x ? "yes" : "no", kind: "fix", reason: `${theme.people[p]} and the ${theme.things[x].name}: this mark is not right. Check the clues again.` };
            }
        }
    }
    if (isGridSolved(puzzle, shown)) return null;
    const { steps } = propagate(n, puzzle.clues, theme, shown);
    const first = steps.find((s) => shown[s.p * n + s.x] !== s.value);
    if (first) return { ...first, kind: "clue" };
    // should not happen: puzzles are built so the clues alone lead to the answer
    for (let p = 0; p < n; p++) if (shown[p * n + solution[p]] !== "yes") return { p, x: solution[p], value: "yes", kind: "clue", reason: "Think about which pets are left." };
    return null;
}
