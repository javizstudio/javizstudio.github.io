// The Logic Lab course: six worlds, thirty levels. Hand-made tutorial puzzles come first in each world.
// Every level has a fixed seed, so the first puzzle is always the same. "New puzzle" uses a fresh seed.

import { makeGridPuzzle, gridFromClues, THEMES, type Clue, type ClueKind, type GridPuzzle } from "./gridlogic";
import { makeLights, press, type LightsPuzzle } from "./lights";
import { makeMaze, type Maze } from "./maze";
import { fromRows, makeRandomNonogram, type Nonogram } from "./nonogram";
import { PICTURES } from "./pictures";
import { makeRound, type SeqPuzzle } from "./sequences";
import { makeSudoku, sudokuFromRows, SPEC4, SPEC6, type SudokuPuzzle } from "./sudoku";

export type LevelKind = "sudoku" | "nonogram" | "maze" | "grid" | "sequence" | "lights";

export type Spec =
    | { kind: "sudoku"; size: 4 | 6; givens: number; logic: boolean; rows?: string[] }
    | { kind: "nonogram"; picture?: string; w: number; h: number; density: number }
    | { kind: "maze"; w: number; h: number; key: boolean }
    | { kind: "grid"; n: number; kinds: ClueKind[]; fixed?: Clue[] }
    | { kind: "sequence"; mode: "next" | "odd" | "mixed"; tier: 1 | 2 | 3 }
    | { kind: "lights"; n: number; fixed?: boolean };

export type Level = { id: string; world: number; title: string; intro: string; seed: number; spec: Spec };

export type World = { id: number; title: string; icon: string; blurb: string; colour: string };

export const WORLDS: World[] = [
    { id: 0, title: "Number Garden", icon: "🌱", blurb: "Mini sudoku. Every row, column and box needs each picture or number once.", colour: "#16a34a" },
    { id: 1, title: "Picture Pixels", icon: "🖼️", blurb: "Use the number clues to colour in a hidden picture.", colour: "#2563eb" },
    { id: 2, title: "Maze Woods", icon: "🌲", blurb: "Draw a path from the start to the exit. Watch for keys and doors.", colour: "#b45309" },
    { id: 3, title: "Detective Den", icon: "🕵️", blurb: "Read the clues and work out who has what.", colour: "#7c3aed" },
    { id: 4, title: "Pattern Peak", icon: "🏔️", blurb: "Spot the rule. Find what comes next or the odd one out.", colour: "#db2777" },
    { id: 5, title: "Light Tower", icon: "💡", blurb: "Press buttons to switch every light off.", colour: "#ca8a04" },
];

const L = (id: string, world: number, title: string, intro: string, seed: number, spec: Spec): Level => ({ id, world, title, intro, seed, spec });

const TUTORIAL_GRID: Clue[] = [
    { t: "is", p: 0, x: 0 },
    { t: "not", p: 1, x: 1 },
];

export const LEVELS: Level[] = [
    // Number Garden
    L("sudoku-1", 0, "First sudoku", "Put each picture once in every row, column and 2x2 box. Tap a square, then tap a picture.", 11, { kind: "sudoku", size: 4, givens: 8, logic: true, rows: ["1.34", "..12", "2...", ".3.1"] }),
    L("sudoku-2", 0, "Four by four", "Same rules, fewer helpers.", 12, { kind: "sudoku", size: 4, givens: 8, logic: true }),
    L("sudoku-3", 0, "Four by four, tricky", "Fewer starting numbers. Look for the squares with only one choice.", 13, { kind: "sudoku", size: 4, givens: 5, logic: false }),
    L("sudoku-4", 0, "Six by six", "Now six pictures. The boxes are 2 tall and 3 wide.", 14, { kind: "sudoku", size: 6, givens: 22, logic: true }),
    L("sudoku-5", 0, "Six by six, medium", "Use pencil marks if you like.", 15, { kind: "sudoku", size: 6, givens: 17, logic: true }),
    L("sudoku-6", 0, "Six by six, hard", "For sudoku fans. Some squares need careful thinking.", 16, { kind: "sudoku", size: 6, givens: 12, logic: false }),
    // Picture Pixels
    L("nono-1", 1, "The heart", "The numbers tell you how many filled squares in a row, in order. Fill them to see a picture.", 21, { kind: "nonogram", picture: "heart", w: 5, h: 5, density: 0.6 }),
    L("nono-2", 1, "The house", "A clue of 5 in a row of 5 fills the whole row.", 22, { kind: "nonogram", picture: "house", w: 5, h: 5, density: 0.6 }),
    L("nono-3", 1, "Mystery picture", "A new picture every time. Cross out squares you know are empty.", 23, { kind: "nonogram", w: 5, h: 5, density: 0.6 }),
    L("nono-4", 1, "The cat", "Seven by seven. Start with the biggest numbers.", 24, { kind: "nonogram", picture: "cat", w: 7, h: 7, density: 0.6 }),
    L("nono-5", 1, "Mystery picture, 8 by 8", "A bigger mystery. Work on the rows and columns in turns.", 25, { kind: "nonogram", w: 8, h: 8, density: 0.62 }),
    L("nono-6", 1, "The castle", "Ten by ten. Take your time.", 26, { kind: "nonogram", picture: "castle", w: 10, h: 10, density: 0.6 }),
    // Maze Woods
    L("maze-1", 2, "Small maze", "Press on the start and drag your finger along the path to the flag.", 31, { kind: "maze", w: 5, h: 5, key: false }),
    L("maze-2", 2, "Bigger maze", "More turns and more dead ends.", 32, { kind: "maze", w: 8, h: 8, key: false }),
    L("maze-3", 2, "Key and door", "The door needs the key. Pick up the key first.", 33, { kind: "maze", w: 5, h: 5, key: true }),
    L("maze-4", 2, "Big maze", "Ten by ten. Dead ends are everywhere.", 34, { kind: "maze", w: 10, h: 10, key: false }),
    L("maze-5", 2, "Key and door, bigger", "Find the key, then go back to the door.", 35, { kind: "maze", w: 8, h: 8, key: true }),
    L("maze-6", 2, "The great maze", "A twelve by twelve maze with a key and a door.", 36, { kind: "maze", w: 12, h: 12, key: true }),
    // Detective Den
    L("grid-1", 3, "Three friends", "Tap a square once for ✗, twice for ✓. Each person has a different thing.", 41, { kind: "grid", n: 3, kinds: ["is", "not"], fixed: TUTORIAL_GRID }),
    L("grid-2", 3, "Three friends, more clues", "Some clues say 'this or that'.", 42, { kind: "grid", n: 3, kinds: ["is", "not", "either", "left"] }),
    L("grid-3", 3, "Four friends", "Four people and four things. The helper crosses out squares for you.", 43, { kind: "grid", n: 4, kinds: ["is", "not", "either", "next", "left"] }),
    L("grid-4", 3, "Four friends, tricky", "No direct answers this time. Use the clues together.", 44, { kind: "grid", n: 4, kinds: ["not", "either", "next", "left"] }),
    // Pattern Peak
    L("seq-1", 4, "Odd one out", "Five pictures. Four match in some way. Tap the one that does not.", 51, { kind: "sequence", mode: "odd", tier: 1 }),
    L("seq-2", 4, "What comes next?", "Look at how the pictures change. Pick the one that comes next.", 52, { kind: "sequence", mode: "next", tier: 1 }),
    L("seq-3", 4, "Two changes", "Now two things change at once.", 53, { kind: "sequence", mode: "next", tier: 2 }),
    L("seq-4", 4, "Sneaky odd one out", "Some pictures match in two ways. Look closely.", 54, { kind: "sequence", mode: "odd", tier: 2 }),
    L("seq-5", 4, "Pattern master", "Turning arrows and longer patterns.", 55, { kind: "sequence", mode: "mixed", tier: 3 }),
    // Light Tower
    L("lights-1", 5, "Four lights", "Pressing a button flips its light and the lights next to it. Switch all lights off.", 61, { kind: "lights", n: 2, fixed: true }),
    L("lights-2", 5, "Nine lights", "A three by three board. Plan your presses.", 62, { kind: "lights", n: 3 }),
    L("lights-3", 5, "The big tower", "Six by six. Work from the top row down.", 63, { kind: "lights", n: 6 }),
];

export const levelById = (id: string): Level | undefined => LEVELS.find((l) => l.id === id);

export type Built =
    | { kind: "sudoku"; puzzle: SudokuPuzzle }
    | { kind: "nonogram"; puzzle: Nonogram }
    | { kind: "maze"; puzzle: Maze }
    | { kind: "grid"; puzzle: GridPuzzle }
    | { kind: "sequence"; puzzles: SeqPuzzle[]; mode: "next" | "odd" | "mixed" }
    | { kind: "lights"; puzzle: LightsPuzzle };

/** Build the puzzle for a level. The level's own seed gives the hand-made version where there is one. */
export function buildLevel(level: Level, seed: number = level.seed): Built {
    const first = seed === level.seed;
    const s = level.spec;
    switch (s.kind) {
        case "sudoku": {
            const spec = s.size === 4 ? SPEC4 : SPEC6;
            if (first && s.rows) return { kind: "sudoku", puzzle: sudokuFromRows(spec, s.rows) };
            return { kind: "sudoku", puzzle: makeSudoku(spec, s.givens, s.logic, seed) };
        }
        case "nonogram": {
            const pic = s.picture ? PICTURES[s.picture] : undefined;
            if (first && pic) return { kind: "nonogram", puzzle: fromRows(pic.art, pic.name) };
            return { kind: "nonogram", puzzle: makeRandomNonogram(s.w, s.h, s.density, seed) };
        }
        case "maze":
            return { kind: "maze", puzzle: makeMaze(s.w, s.h, seed, s.key) };
        case "grid":
            if (first && s.fixed) return { kind: "grid", puzzle: gridFromClues(s.n, THEMES[0], s.fixed) };
            return { kind: "grid", puzzle: makeGridPuzzle(s.n, s.kinds, seed) };
        case "sequence":
            return { kind: "sequence", puzzles: makeRound(s.mode, s.tier, seed), mode: s.mode };
        case "lights":
            if (first && s.fixed) return { kind: "lights", puzzle: { n: s.n, lights: press(s.n, new Array(s.n * s.n).fill(false), 0) } };
            return { kind: "lights", puzzle: makeLights(s.n, seed) };
    }
}

export const starsFor = (hints: number): number => (hints === 0 ? 3 : hints <= 2 ? 2 : 1);
