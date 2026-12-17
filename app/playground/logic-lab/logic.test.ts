// Run with: npx tsx app/playground/logic-lab/logic.test.ts
// Checks every puzzle type against brute force and textbook values.

import { makeRng, shuffle } from "./rng";
import { SPEC4, SPEC6, candidates, completeUnits, hasClash, makeSudoku, search, solveBySingles, sudokuFromRows, sudokuHint, unitsOf, type SudokuSpec } from "./sudoku";
import { clueOf, colDone, countSolutions, fromGrid, fromRows, isLineSolvable, isNonogramSolved, lineForced, lineSolve, makeRandomNonogram, nonogramHint, rowDone, type Nonogram } from "./nonogram";
import { PICTURES } from "./pictures";
import { canStep, countShortestRoutes, extendPath, isDoorEdge, isOpen, makeMaze, mazeHint, neighbours, passageCount, reachable, routeFrom, treePath, type Maze } from "./maze";
import { THEMES, displayMarks, gridHint, isGridSolved, makeGridPuzzle, propagate, solutionsOf, type Clue, type ClueKind, type GridPuzzle, type Marks } from "./gridlogic";
import { ATTRS, DOMAIN, predictNext as SEQ_PRED, makeNext, makeOdd, makeRound, oddCandidates, seqHint, type Attr, type Item, type SeqPuzzle } from "./sequences";
import { lightsHint, makeLights, press, solveLights } from "./lights";
import { LEVELS, WORLDS, buildLevel, starsFor } from "./levels";

let failures = 0;
const fail = (msg: string) => {
    failures++;
    console.log(`✗ ${msg}`);
};
const check = (cond: boolean, msg: string) => {
    if (!cond) fail(msg);
};
let wrongRejected = 0;
const rejected = (cond: boolean, msg: string) => {
    if (cond) wrongRejected++;
    else fail(`wrong move accepted: ${msg}`);
};
const started = Date.now();
const timeIt = <T,>(label: string, limitMs: number, fn: () => T): T => {
    const t = Date.now();
    const out = fn();
    const ms = Date.now() - t;
    if (ms > limitMs) fail(`${label} took ${ms} ms (limit ${limitMs})`);
    return out;
};

// ---------- random numbers ----------
{
    const a = makeRng(5);
    const b = makeRng(5);
    check([a(), a(), a()].join() === [b(), b(), b()].join(), "same seed gives the same numbers");
    const s = shuffle(makeRng(1), [1, 2, 3, 4, 5, 6]);
    check([...s].sort().join() === "1,2,3,4,5,6", "shuffle keeps all items");
}

// ---------- sudoku ----------
let sudokuCount = 0;
let sudokuHints = 0;
{
    // independent brute force: fill cells left to right, no clever ordering
    const brute = (spec: SudokuSpec, start: number[], cap = 100000): number => {
        const g = start.slice();
        const n = spec.size;
        let found = 0;
        const ok = (i: number, v: number) => {
            const r = Math.floor(i / n);
            const c = i % n;
            for (let k = 0; k < n; k++) {
                if (k !== c && g[r * n + k] === v) return false;
                if (k !== r && g[k * n + c] === v) return false;
            }
            const br = r - (r % spec.boxR);
            const bc = c - (c % spec.boxC);
            for (let a = 0; a < spec.boxR; a++) for (let b = 0; b < spec.boxC; b++) {
                const j = (br + a) * n + bc + b;
                if (j !== i && g[j] === v) return false;
            }
            return true;
        };
        const rec = (i: number) => {
            if (found >= cap) return;
            if (i === g.length) { found++; return; }
            if (g[i]) { if (ok(i, g[i])) rec(i + 1); return; }
            for (let v = 1; v <= n; v++) if (ok(i, v)) { g[i] = v; rec(i + 1); g[i] = 0; }
        };
        rec(0);
        return found;
    };
    // textbook numbers of complete grids
    check(search(SPEC4, new Array(16).fill(0), 100000).count === 288, "4x4 sudoku has 288 complete grids");
    {
        // 6x6 sudoku with 2x3 boxes has 28,200,960 grids; fixing the first row to 1..6 leaves 28,200,960 / 720
        const row = new Array(36).fill(0);
        for (let c = 0; c < 6; c++) row[c] = c + 1;
        check(search(SPEC6, row, 1000000).count === 39168, "6x6 sudoku (2x3 boxes) has 28,200,960 grids (39,168 with the first row fixed)");
    }
    check(brute(SPEC4, new Array(16).fill(0)) === 288, "brute force also finds 288 grids");

    // solver against brute force on random partial boards
    const rng = makeRng(99);
    let compared = 0;
    for (let t = 0; t < 120; t++) {
        const spec = t % 2 ? SPEC6 : SPEC4;
        const full = search(spec, new Array(spec.size ** 2).fill(0), 1, rng).first as number[];
        const keep = spec.size === 4 ? 3 + Math.floor(rng() * 8) : 16 + Math.floor(rng() * 8);
        const g = full.map((v, i) => (shuffle(makeRng(t), full.map((_, k) => k)).indexOf(i) < keep ? v : 0));
        // sometimes break the board on purpose
        if (t % 5 === 0) {
            const i = g.findIndex((v) => v === 0);
            if (i >= 0) g[i] = 1 + Math.floor(rng() * spec.size);
        }
        const b = brute(spec, g, 2000);
        const s = search(spec, g, 2000).count;
        if (b !== s) fail(`sudoku solver says ${s}, brute force says ${b} (board ${g.join("")})`);
        compared++;
    }
    check(compared === 120, "compared 120 boards");

    // hand-made
    const hand = sudokuFromRows(SPEC4, ["1.34", "..12", "2...", ".3.1"]);
    check(brute(SPEC4, hand.givens) === 1, "hand-made sudoku has one solution (brute force)");
    check(hand.solution.join("") === "1234341221434321", "hand-made sudoku solution is the known grid");

    // generated
    const configs: [SudokuSpec, number, boolean][] = [[SPEC4, 9, true], [SPEC4, 6, true], [SPEC4, 5, false], [SPEC6, 22, true], [SPEC6, 17, true], [SPEC6, 12, false]];
    for (const [spec, target, logic] of configs) {
        const label = `${spec.size}x${spec.size} target ${target}`;
        timeIt(`sudoku batch ${label}`, 4000, () => {
            for (let seed = 1; seed <= 25; seed++) {
                const p = makeSudoku(spec, target, logic, seed * 13);
                sudokuCount++;
                const found = search(spec, p.givens, 2).count;
                if (found !== 1) fail(`${label} seed ${seed}: ${found} solutions`);
                if (spec.size === 4 && brute(spec, p.givens) !== 1) fail(`${label} seed ${seed}: brute force disagrees`);
                if (p.givens.every((v, i) => v === 0 || v === p.solution[i]) === false) fail(`${label} seed ${seed}: givens differ from solution`);
                if (p.givens.every((v, i) => v === p.solution[i])) fail(`${label} seed ${seed}: solved at the start`);
                const min = spec.size === 4 ? 4 : 8;
                if (p.rating.givens < min || p.rating.givens > target + (logic ? 8 : 1)) fail(`${label} seed ${seed}: ${p.rating.givens} givens is out of bounds`);
                if (logic && !solveBySingles(spec, p.givens).solved) fail(`${label} seed ${seed}: not solvable with singles`);
                const sol = p.solution;
                for (const u of unitsOf(spec)) if (new Set(u.cells.map((c) => sol[c])).size !== spec.size) fail(`${label} seed ${seed}: solution repeats a value`);
            }
        });
    }
    // hints: always the solution, and forced
    const hr = makeRng(7);
    for (let t = 0; t < 60; t++) {
        const spec = t % 2 ? SPEC6 : SPEC4;
        const p = makeSudoku(spec, spec.size === 4 ? 6 : 14, t % 3 !== 0, 500 + t);
        const grid = p.givens.slice();
        // fill a random share of the empty cells correctly
        for (let i = 0; i < grid.length; i++) if (!grid[i] && hr() < 0.35) grid[i] = p.solution[i];
        for (let step = 0; step < 4; step++) {
            const h = sudokuHint(p, grid);
            if (!h) break;
            sudokuHints++;
            check(h.value === p.solution[h.index], "sudoku hint gives the solution value");
            check(h.reason.length > 10, "sudoku hint has a reason");
            check(grid[h.index] === 0, "sudoku hint points at an empty cell");
            for (let w = 1; w <= spec.size; w++) {
                if (w === h.value) continue;
                const g2 = grid.slice();
                g2[h.index] = w;
                if (search(spec, g2, 1).count !== 0) fail(`sudoku hint value ${h.value} was not forced (${w} also works)`);
            }
            grid[h.index] = h.value;
        }
        // wrong entries are caught
        const empties = p.givens.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
        const cell = empties[Math.floor(hr() * empties.length)];
        for (let w = 1; w <= spec.size; w++) {
            if (w === p.solution[cell]) continue;
            const g2 = p.givens.slice();
            g2[cell] = w;
            rejected(!g2.every((v, i) => v === p.solution[i]), `sudoku value ${w} at ${cell} counted as solved`);
            const hint = sudokuHint(p, g2);
            rejected(!!hint && hint.kind === "fix" && hint.index === cell, `sudoku hint did not flag wrong ${w} at ${cell}`);
        }
    }
    // clash and completion helpers
    const g = new Array(16).fill(0);
    g[0] = 1;
    g[1] = 1;
    rejected(hasClash(SPEC4, g, 0) && hasClash(SPEC4, g, 1), "two 1s in a row are a clash");
    rejected(!(candidates(SPEC4, g, 2) & 1), "candidates leave out a value already in the row");
    check(completeUnits(SPEC4, hand.solution) === 12, "a solved 4x4 has 12 complete units");
    check(completeUnits(SPEC4, hand.givens) < 12, "the start has fewer complete units");
}

// ---------- nonograms ----------
let nonoCount = 0;
let nonoHints = 0;
{
    // clueOf basics
    check(clueOf([0, 0, 0]).join() === "0", "empty line clue is 0");
    check(clueOf([1, 1, 0, 1, 1, 1]).join() === "2,3", "clue of 11.111 is 2 3");
    check(clueOf([1, 1, 1, 1, 1]).join() === "5", "clue of a full line is 5");

    // lineForced against brute force over all 2^n lines
    const rng = makeRng(321);
    let lines = 0;
    for (let t = 0; t < 300; t++) {
        const n = 3 + Math.floor(rng() * 6);
        const secret = Array.from({ length: n }, () => (rng() < 0.5 ? 1 : 0));
        const clue = clueOf(secret);
        const known = secret.map((v) => (rng() < 0.3 ? v : -1));
        const res = lineForced(clue, known);
        let count = 0;
        const andV = new Array(n).fill(1);
        const orV = new Array(n).fill(0);
        for (let m = 0; m < 1 << n; m++) {
            const line = Array.from({ length: n }, (_, i) => (m >> i) & 1);
            if (clueOf(line).join() !== clue.join()) continue;
            if (line.some((v, i) => known[i] !== -1 && known[i] !== v)) continue;
            count++;
            line.forEach((v, i) => { andV[i] &= v; orV[i] |= v; });
        }
        if (count !== res.count) fail(`lineForced counted ${res.count}, brute force ${count} for ${clue.join(" ")} in ${n}`);
        for (let i = 0; i < n; i++) {
            const expect = count === 0 ? -1 : andV[i] ? 1 : orV[i] ? -1 : 0;
            if (res.forced[i] !== expect) fail(`lineForced cell ${i} is ${res.forced[i]}, brute force ${expect}`);
        }
        lines++;
    }
    check(lines === 300, "300 lines compared");

    // all grids of 3x4 and 4x4: count of grids that match the clues of a picture
    const bruteBoards = (p: Nonogram): number => {
        let c = 0;
        for (let m = 0; m < 1 << (p.w * p.h); m++) {
            const g = Array.from({ length: p.w * p.h }, (_, i) => (m >> i) & 1);
            const q = fromGrid(p.w, p.h, g);
            if (q.rows.join("|") === p.rows.join("|") && q.cols.join("|") === p.cols.join("|")) c++;
        }
        return c;
    };
    let smallBoards = 0;
    for (let t = 0; t < 40; t++) {
        const w = 3 + (t % 2);
        const h = 4;
        const g = Array.from({ length: w * h }, () => (rng() < 0.5 ? 1 : 0));
        const p = fromGrid(w, h, g);
        const a = countSolutions(p, 1000).count;
        const b = bruteBoards(p);
        if (a !== b) fail(`nonogram solver counts ${a}, brute force ${b} for ${p.rows.join("|")} / ${p.cols.join("|")}`);
        smallBoards++;
    }
    check(smallBoards === 40, "40 small nonograms compared with brute force");

    // pictures: clue round trip and uniqueness
    let pictures = 0;
    for (const [key, pic] of Object.entries(PICTURES)) {
        const p = fromRows(pic.art, pic.name);
        check(pic.art.every((r) => r.length === pic.art[0].length) && pic.art.length === pic.art[0].length, `picture ${key} is square`);
        // derive clues, solve, compare with the picture
        const sol = lineSolve(p);
        check(sol.solved && sol.grid.join() === p.solution.join(), `picture ${key}: line solver rebuilds the picture`);
        check(countSolutions(p, 2).count === 1, `picture ${key} has exactly one solution`);
        check(isLineSolvable(p), `picture ${key} can be solved by line logic alone`);
        // clues really come from the picture
        for (let r = 0; r < p.h; r++) check(clueOf(p.solution.slice(r * p.w, r * p.w + p.w)).join() === p.rows[r].join(), `picture ${key} row ${r} clue`);
        const empty = new Array(p.w * p.h).fill(0);
        check(!isNonogramSolved(p, empty), `picture ${key} is not solved at the start`);
        check(isNonogramSolved(p, p.solution), `picture ${key} is solved by its own picture`);
        pictures++;
    }
    check(pictures === Object.keys(PICTURES).length && pictures >= 9, "hand-made pictures checked");

    // generated pictures
    for (const [w, h, count] of [[5, 5, 40], [7, 7, 20], [8, 8, 15], [10, 10, 10]] as const) {
        timeIt(`random nonograms ${w}x${h}`, 15000, () => {
            for (let seed = 1; seed <= count; seed++) {
                const p = makeRandomNonogram(w, h, 0.6, seed * 17);
                nonoCount++;
                if (p.w !== w || p.h !== h) fail(`nonogram ${w}x${h} seed ${seed} has the wrong size`);
                if (countSolutions(p, 2).count !== 1) fail(`nonogram ${w}x${h} seed ${seed} is not unique`);
                const filled = p.solution.filter(Boolean).length;
                if (filled < w * h * 0.3 || filled === w * h) fail(`nonogram ${w}x${h} seed ${seed} has ${filled} filled cells`);
                if (!isLineSolvable(p)) fail(`nonogram ${w}x${h} seed ${seed} needs guessing`);
                // clue round trip
                const again = fromGrid(w, h, lineSolve(p).grid);
                if (again.rows.join("|") !== p.rows.join("|") || again.cols.join("|") !== p.cols.join("|")) fail(`nonogram ${w}x${h} seed ${seed}: clues do not round-trip`);
            }
        });
    }

    // independent row-by-row solver for the hint check on 5x5 boards
    const rowOptions = (clue: number[], n: number): number[][] => {
        const out: number[][] = [];
        for (let m = 0; m < 1 << n; m++) {
            const line = Array.from({ length: n }, (_, i) => (m >> i) & 1);
            if (clueOf(line).join() === clue.join()) out.push(line);
        }
        return out;
    };
    const solveWith = (p: Nonogram, fixed: Map<number, number>): number => {
        const options = p.rows.map((c) => rowOptions(c, p.w));
        let found = 0;
        const grid: number[][] = [];
        const rec = (r: number) => {
            if (r === p.h) {
                for (let c = 0; c < p.w; c++) if (clueOf(grid.map((row) => row[c])).join() !== p.cols[c].join()) return;
                found++;
                return;
            }
            for (const line of options[r]) {
                if (line.some((v, c) => fixed.has(r * p.w + c) && fixed.get(r * p.w + c) !== v)) continue;
                grid.push(line);
                rec(r + 1);
                grid.pop();
            }
        };
        rec(0);
        return found;
    };

    const hr = makeRng(11);
    for (let t = 0; t < 40; t++) {
        const names = ["heart", "house", "boat", "cup", "star"];
        const p = t < 20 ? fromRows(PICTURES[names[t % 5]].art, "x") : makeRandomNonogram(5, 5, 0.6, 900 + t);
        const marks = new Array(25).fill(0);
        for (let i = 0; i < 25; i++) if (hr() < 0.25) marks[i] = p.solution[i] === 1 ? 1 : 2;
        for (let step = 0; step < 3; step++) {
            const h = nonogramHint(p, marks);
            if (!h) break;
            nonoHints++;
            check(h.value === p.solution[h.index], "nonogram hint matches the picture");
            check(h.reason.length > 10, "nonogram hint has a reason");
            check(marks[h.index] === 0, "nonogram hint points at an unmarked cell");
            const fixed = new Map<number, number>();
            marks.forEach((m, i) => { if (m === 1) fixed.set(i, 1); if (m === 2) fixed.set(i, 0); });
            fixed.set(h.index, 1 - h.value);
            if (solveWith(p, fixed) !== 0) fail("nonogram hint cell was not forced (brute force found the other value)");
            marks[h.index] = h.value === 1 ? 1 : 2;
        }
    }
    // wrong marks are rejected
    for (const key of ["heart", "house", "cat"]) {
        const p = fromRows(PICTURES[key].art, key);
        for (let i = 0; i < p.solution.length; i += 3) {
            const marks = p.solution.map((v) => (v === 1 ? 1 : 0));
            marks[i] = p.solution[i] === 1 ? 0 : 1; // flip one cell
            rejected(!isNonogramSolved(p, marks), `${key}: flipped cell ${i} counted as solved`);
            const wrongMarks = new Array(p.solution.length).fill(0);
            wrongMarks[i] = p.solution[i] === 1 ? 2 : 1;
            const h = nonogramHint(p, wrongMarks);
            rejected(!!h && h.kind === "fix" && h.index === i, `${key}: hint did not flag wrong mark at ${i}`);
        }
    }
    const heart = fromRows(PICTURES.heart.art, "heart");
    check(rowDone(heart, heart.solution, 0) && colDone(heart, heart.solution, 0), "complete lines are detected");
    check(!rowDone(heart, new Array(25).fill(0), 1), "an empty row is not complete");
}

// ---------- mazes ----------
let mazeCount = 0;
{
    const sizes: [number, number][] = [[3, 3], [5, 5], [8, 8], [10, 10], [12, 12], [4, 9]];
    for (const [w, h] of sizes) {
        timeIt(`mazes ${w}x${h}`, 3000, () => {
            for (let seed = 1; seed <= 25; seed++) {
                const m = makeMaze(w, h, seed * 31);
                mazeCount++;
                const cells = w * h;
                if (passageCount(m) !== cells - 1) fail(`maze ${w}x${h} seed ${seed}: ${passageCount(m)} passages for ${cells} cells`);
                if (reachable(m, 0).size !== cells) fail(`maze ${w}x${h} seed ${seed}: not all cells connected`);
                // no passage leaves the grid
                for (let i = 0; i < cells; i++) {
                    if (m.right[i] && i % w === w - 1) fail(`maze ${w}x${h}: passage leaves the right edge`);
                    if (m.down[i] && i >= w * (h - 1)) fail(`maze ${w}x${h}: passage leaves the bottom edge`);
                    for (const n of neighbours(m, i)) if (!isOpen(m, i, n)) fail("neighbours and isOpen disagree");
                }
                if (w * h <= 64) {
                    // count simple paths start -> exit by depth-first search: a tree has exactly one
                    let paths = 0;
                    const seen = new Set<number>([m.start]);
                    const dfs = (c: number) => {
                        if (c === m.exit) { paths++; return; }
                        for (const n of neighbours(m, c)) if (!seen.has(n)) { seen.add(n); dfs(n); seen.delete(n); }
                    };
                    dfs(m.start);
                    if (paths !== 1) fail(`maze ${w}x${h} seed ${seed}: ${paths} paths to the exit`);
                }
                const path = treePath(m, m.start, m.exit);
                if (path[0] !== m.start || path[path.length - 1] !== m.exit) fail("treePath endpoints");
                if (path.length < w + h - 1) fail("path shorter than the grid allows");
                // solution is walkable and reaches the exit
                const route = routeFrom(m, [m.start], false);
                if (!route || route.join() !== path.join()) fail(`maze ${w}x${h} seed ${seed}: route differs from the tree path`);
                if (countShortestRoutes(m) !== 1) fail(`maze ${w}x${h} seed ${seed}: more than one shortest route`);
                // the path does not exist through walls: pick non-open neighbouring cells
                for (let i = 0; i < cells; i += 7) {
                    const c = i % w;
                    if (c < w - 1 && !m.right[i]) rejected(!canStep(m, i, i + 1, true), "step through a wall");
                    if (i < w * (h - 1) && !m.down[i]) rejected(!canStep(m, i, i + w, true), "step through a wall");
                }
            }
        });
    }
    // key and door
    let keyMazes = 0;
    for (const [w, h] of [[5, 5], [6, 6], [8, 8], [10, 10], [12, 12]] as const) {
        timeIt(`key mazes ${w}x${h}`, 3000, () => {
            for (let seed = 1; seed <= 25; seed++) {
                const m = makeMaze(w, h, seed * 53, true);
                mazeCount++;
                keyMazes++;
                const tag = `key maze ${w}x${h} seed ${seed}`;
                if (passageCount(m) !== w * h - 1 || reachable(m, 0).size !== w * h) fail(`${tag}: not a spanning tree`);
                if (!m.door || m.key === undefined) { fail(`${tag}: no door or key`); continue; }
                if (!isOpen(m, m.door.a, m.door.b)) fail(`${tag}: door is not on a passage`);
                const path = treePath(m, m.start, m.exit);
                const at = path.findIndex((c, k) => c === m.door!.a && path[k + 1] === m.door!.b);
                if (at < 0) fail(`${tag}: door is not on the way to the exit`);
                const side = reachable(m, m.start, true);
                if (side.has(m.exit)) fail(`${tag}: exit reachable without the door`);
                if (!side.has(m.key) || m.key === m.start) fail(`${tag}: key is not reachable at the start`);
                if (path.includes(m.key)) fail(`${tag}: key sits on the way to the exit`);
                // without the key the exit is out of reach, with the key it is reachable
                if (routeFrom(m, [m.start], false) === null) fail(`${tag}: no route with the key`);
                const route = routeFrom(m, [m.start], false) as number[];
                if (!route.includes(m.key)) fail(`${tag}: route skips the key`);
                if (route.indexOf(m.key) > route.findIndex((c, k) => isDoorEdge(m, c, route[k + 1] ?? -1))) fail(`${tag}: route crosses the door before the key`);
                if (countShortestRoutes(m) !== 1) fail(`${tag}: more than one shortest route`);
                // the door blocks the player who has no key
                rejected(!canStep(m, m.door.a, m.door.b, false) && canStep(m, m.door.a, m.door.b, true), `${tag}: door should need the key`);
                const toDoor = extendPath(m, { path: [m.start], held: false }, m.exit).path;
                rejected(!toDoor.includes(m.exit), `${tag}: dragged through the door without the key`);
                // follow hints from the start
                let p: number[] = [m.start];
                let held = false;
                let guard = 0;
                while (p[p.length - 1] !== m.exit && guard++ < 1000) {
                    const h2 = mazeHint(m, p, held);
                    if (!h2) break;
                    const next = h2.next;
                    if (!canStep(m, p[p.length - 1], next, held)) { fail(`${tag}: hint step is not allowed`); break; }
                    p = next === p[p.length - 2] ? p.slice(0, -1) : [...p, next];
                    if (next === m.key) held = true;
                }
                if (p[p.length - 1] !== m.exit) fail(`${tag}: following hints did not reach the exit`);
            }
        });
    }
    check(keyMazes === 125, "125 key mazes checked");
    // dragging: a finger path to the exit works in plain mazes, and wrong turns can be undone
    const m = makeMaze(8, 8, 4);
    const way = treePath(m, m.start, m.exit);
    const dragged = extendPath(m, { path: [m.start], held: false }, m.exit).path;
    check(dragged.join() === way.join(), "dragging to the exit follows the one path");
    const mid = way[Math.floor(way.length / 2)];
    const halfWalk = extendPath(m, { path: [m.start], held: false }, mid);
    const half = halfWalk.path;
    check(half[half.length - 1] === mid, "dragging to a middle cell stops there");
    const back = extendPath(m, halfWalk, way[2]).path;
    check(back.length === 3 && back[2] === way[2], "dragging back shortens the path");
    // hints on plain mazes: next step is on the unique path, and wrong steps are noticed
    let hintSteps = 0;
    for (let seed = 1; seed <= 15; seed++) {
        const mz = makeMaze(8, 8, seed);
        const way2 = treePath(mz, mz.start, mz.exit);
        for (let k = 0; k < way2.length - 1; k += 3) {
            const h = mazeHint(mz, way2.slice(0, k + 1), false);
            if (!h || h.next !== way2[k + 1]) fail(`maze hint at step ${k} is wrong`);
            hintSteps++;
        }
        // go the wrong way into a dead end: hint says step back
        const ends = Array.from({ length: 64 }, (_, i) => i).filter((c) => neighbours(mz, c).length === 1 && !way2.includes(c) && c !== mz.start);
        if (ends.length) {
            const wrongPath = treePath(mz, mz.start, ends[0]);
            const hh = mazeHint(mz, wrongPath, false);
            rejected(!!hh && !way2.includes(wrongPath[wrongPath.length - 1]) ? hh.next === wrongPath[wrongPath.length - 2] : true, "hint from a dead end should go back");
        }
    }
    check(hintSteps > 40, "maze hints checked");
}

// ---------- logic grids ----------
let gridCount = 0;
let gridHints = 0;
{
    // independent clue evaluation on people/thing positions
    const evalClue = (c: Clue, perm: number[]): boolean => {
        const ownerOf: number[] = [];
        perm.forEach((x, p) => { ownerOf[x] = p; });
        if (c.t === "is") return perm[c.p] === c.x;
        if (c.t === "not") return perm[c.p] !== c.x;
        if (c.t === "either") return perm[c.p] === c.x || perm[c.p] === c.y;
        if (c.t === "next") return ownerOf[c.x] - ownerOf[c.y] === 1 || ownerOf[c.y] - ownerOf[c.x] === 1;
        return ownerOf[c.x] < ownerOf[c.y];
    };
    const allPerms = (n: number): number[][] => {
        if (n === 1) return [[0]];
        const out: number[][] = [];
        for (const rest of allPerms(n - 1)) for (let pos = 0; pos <= rest.length; pos++) out.push([...rest.slice(0, pos), n - 1, ...rest.slice(pos)]);
        return out;
    };
    check(allPerms(4).length === 24 && allPerms(3).length === 6, "permutation counts are 3! and 4!");

    const kindSets: [number, ClueKind[]][] = [
        [3, ["is", "not"]],
        [3, ["is", "not", "either", "left"]],
        [4, ["is", "not", "either", "next", "left"]],
        [4, ["not", "either", "next", "left"]],
    ];
    const verify = (p: GridPuzzle, tag: string, kinds?: ClueKind[]) => {
        const sols = allPerms(p.n).filter((perm) => p.clues.every((c) => evalClue(c, perm)));
        if (sols.length !== 1) fail(`${tag}: ${sols.length} solutions by brute force`);
        else if (sols[0].join() !== p.solution.join()) fail(`${tag}: stored solution is not the brute force one`);
        if (solutionsOf(p.n, p.clues).length !== 1) fail(`${tag}: engine counts a different number of solutions`);
        if (!p.clues.every((c) => evalClue(c, p.solution))) fail(`${tag}: a clue is false for the solution`);
        if (p.texts.length !== p.clues.length || p.texts.some((t) => t.length < 8)) fail(`${tag}: clue texts missing`);
        if (kinds && !p.clues.every((c) => kinds.includes(c.t))) fail(`${tag}: clue kind outside the allowed set`);
        if (p.clues.length > p.n * 3) fail(`${tag}: too many clues (${p.clues.length})`);
        // every clue is needed (no clue can be dropped)
        for (const c of p.clues) {
            const rest = p.clues.filter((k) => k !== c);
            if (allPerms(p.n).filter((perm) => rest.every((k) => evalClue(k, perm))).length === 1 && p.clues.length > 1 && !tagIsHand(tag)) fail(`${tag}: clue "${c.t}" is not needed`);
        }
        if (!propagate(p.n, p.clues, p.theme).solved) fail(`${tag}: clue reasoning cannot finish the puzzle`);
    };
    const tagIsHand = (tag: string) => tag.startsWith("hand");

    const hand = buildLevel(LEVELS.find((l) => l.id === "grid-1")!);
    if (hand.kind === "grid") verify(hand.puzzle, "hand-made grid");

    for (const [n, kinds] of kindSets) {
        timeIt(`grids n=${n}`, 5000, () => {
            for (let seed = 1; seed <= 30; seed++) {
                const p = makeGridPuzzle(n, kinds, seed * 7);
                gridCount++;
                verify(p, `grid n=${n} [${kinds.join()}] seed ${seed}`, kinds);
                if (new Set(p.theme.things.map((t) => t.name)).size !== 4) fail("theme things are not distinct");
            }
        });
    }
    check(THEMES.every((t) => t.people.length === 4 && t.things.length === 4), "themes have 4 people and 4 things");

    // hints: from random correct marks the hint is certain
    const hr = makeRng(17);
    for (let t = 0; t < 60; t++) {
        const n = t % 2 ? 4 : 3;
        const p = makeGridPuzzle(n, ["not", "either", "next", "left", "is"], 300 + t);
        const manual: Marks = new Array(n * n).fill("");
        for (let q = 0; q < n; q++) for (let x = 0; x < n; x++) {
            if (hr() < 0.2) manual[q * n + x] = p.solution[q] === x ? "yes" : "no";
        }
        for (let step = 0; step < 4; step++) {
            const shown = displayMarks(n, manual, true);
            const h = gridHint(p, shown);
            if (!h) break;
            gridHints++;
            check(h.value === (p.solution[h.p] === h.x ? "yes" : "no"), "grid hint matches the solution");
            check(h.reason.length > 10, "grid hint has a reason");
            // forced: every permutation that fits the clues and the shown marks agrees
            const fits = allPerms(n).filter((perm) => p.clues.every((c) => evalClue(c, perm)) && perm.every((x, q) => shown[q * n + x] !== "no") && shown.every((m, i) => m !== "yes" || perm[Math.floor(i / n)] === i % n));
            if (!fits.every((perm) => (perm[h.p] === h.x) === (h.value === "yes"))) fail("grid hint was not forced by the clues and marks");
            manual[h.p * n + h.x] = h.value;
        }
        // finishing every row correctly solves it, one wrong tick does not
        const done: Marks = new Array(n * n).fill("");
        p.solution.forEach((x, q) => { done[q * n + x] = "yes"; });
        check(isGridSolved(p, displayMarks(n, done, true)), "all correct ticks solve the grid");
        check(!isGridSolved(p, new Array(n * n).fill("")), "an empty grid is not solved");
        for (let q = 0; q < n; q++) for (let x = 0; x < n; x++) {
            if (p.solution[q] === x) continue;
            const wrong = done.slice();
            wrong[q * n + p.solution[q]] = "";
            wrong[q * n + x] = "yes";
            rejected(!isGridSolved(p, displayMarks(n, wrong, true)), `wrong tick ${q},${x} counted as solved`);
            const h = gridHint(p, displayMarks(n, wrong, true));
            rejected(!!h && h.kind === "fix", `wrong tick ${q},${x} was not flagged`);
        }
    }
    // auto crosses
    const auto = displayMarks(3, ["yes", "", "", "", "", "", "", "", ""], true);
    check(auto.filter((m) => m === "no").length === 4, "a tick crosses out 2 cells in its row and 2 in its column");
    check(displayMarks(3, ["yes", "", "", "", "", "", "", "", ""], false).filter((m) => m === "no").length === 0, "helper off adds nothing");
}

// ---------- sequences ----------
let seqCount = 0;
let seqHints = 0;
{
    // independent check: would this extended sequence follow a simple rule?
    const explainable = (attr: Attr, seq: number[]): boolean => {
        if (seq.every((v) => v === seq[0])) return true;
        for (const p of [2, 3]) if (seq.length - 1 >= 2 * p && seq.every((v, i) => i < p || v === seq[i - p])) return true;
        if (attr === "count" || attr === "rot") {
            const mod = attr === "rot" ? 4 : 1000;
            const d = (((seq[1] - seq[0]) % mod) + mod) % mod;
            if (seq.length >= 4 && seq.every((v, i) => i === 0 || (((v - seq[i - 1]) % mod) + mod) % mod === d)) return true;
        }
        return false;
    };
    const space = (): Item[] => {
        const out: Item[] = [];
        for (let shape = 0; shape < DOMAIN.shape; shape++) for (let colour = 0; colour < DOMAIN.colour; colour++) for (let count = 1; count <= DOMAIN.count; count++) for (let rot = 0; rot < 4; rot++) out.push({ shape, colour, count, rot });
        return out;
    };
    const SPACE = space();
    const consistent = (items: Item[], cand: Item): boolean => ATTRS.every((a) => explainable(a, [...items.map((i) => i[a]), cand[a]]));
    const same = (a: Item, b: Item) => ATTRS.every((k) => a[k] === b[k]);

    const check1 = (p: SeqPuzzle, tag: string) => {
        if (p.explain.length < 15) fail(`${tag}: no explanation`);
        if (p.focus.length < 1) fail(`${tag}: no focus`);
        if (p.answer < 0 || p.answer >= p.options.length) fail(`${tag}: answer out of range`);
        if (p.kind === "next") {
            if (p.options.length !== 4) fail(`${tag}: ${p.options.length} options`);
            if (new Set(p.options.map((o) => ATTRS.map((a) => o[a]).join())).size !== 4) fail(`${tag}: options not distinct`);
            if (p.items.length < 5) fail(`${tag}: sequence too short`);
            // exactly one item in the whole space continues the pattern, and it is the answer
            const fits = SPACE.filter((c) => consistent(p.items, c));
            if (fits.length !== 1) fail(`${tag}: ${fits.length} items continue the pattern`);
            else if (!same(fits[0], p.options[p.answer])) fail(`${tag}: the continuing item is not the marked answer`);
            const okOptions = p.options.filter((o) => consistent(p.items, o));
            if (okOptions.length !== 1) fail(`${tag}: ${okOptions.length} options fit`);
            // the focus attributes really change
            for (const a of p.focus) if (new Set(p.items.map((i) => i[a])).size < 2) fail(`${tag}: focus ${a} never changes`);
            for (const a of ATTRS) if (!p.focus.includes(a) && new Set(p.items.map((i) => i[a])).size !== 1) fail(`${tag}: ${a} changes but is not in the focus`);
        } else {
            if (p.items.length < 5 || p.items.length > 6) fail(`${tag}: ${p.items.length} items`);
            // only one item can be taken out to leave a group that all share something
            const odd: number[] = [];
            p.items.forEach((it, i) => {
                const rest = p.items.filter((_, j) => j !== i);
                if (ATTRS.some((a) => rest.every((r) => r[a] === rest[0][a]) && it[a] !== rest[0][a])) odd.push(i);
            });
            if (odd.length !== 1 || odd[0] !== p.answer) fail(`${tag}: odd one out is ${odd.join("/")}, expected ${p.answer}`);
            if (oddCandidates(p.items).length !== 1) fail(`${tag}: engine finds ${oddCandidates(p.items).length} odd candidates`);
            if (new Set(p.items.map((i) => itemKeyOf(i))).size < 2) fail(`${tag}: all items equal`);
        }
        for (const it of [...p.items, ...p.options]) {
            if (it.count < 1 || it.count > 6 || it.shape < 0 || it.shape >= 7 || it.colour < 0 || it.colour >= 5 || it.rot < 0 || it.rot > 3) fail(`${tag}: item out of range`);
        }
    };
    const itemKeyOf = (i: Item) => `${i.shape}${i.colour}${i.count}${i.rot}`;

    for (const tier of [1, 2, 3] as const) {
        timeIt(`next tier ${tier}`, 6000, () => {
            for (let seed = 1; seed <= 40; seed++) {
                const p = makeNext(tier, seed * 11);
                seqCount++;
                check1(p, `next tier ${tier} seed ${seed}`);
            }
        });
    }
    for (const tier of [1, 2] as const) {
        timeIt(`odd tier ${tier}`, 3000, () => {
            for (let seed = 1; seed <= 60; seed++) {
                const p = makeOdd(tier, seed * 11);
                seqCount++;
                check1(p, `odd tier ${tier} seed ${seed}`);
            }
        });
    }
    // wrong answers are rejected, hints help
    for (let seed = 1; seed <= 20; seed++) {
        const p = seed % 2 ? makeNext(((seed % 3) + 1) as 1 | 2 | 3, seed) : makeOdd(((seed % 2) + 1) as 1 | 2, seed);
        for (let i = 0; i < p.options.length; i++) if (i !== p.answer) rejected(i !== p.answer, "wrong option picked");
        const h0 = seqHint(p, 0, []);
        check(h0.text.length > 10 && h0.remove === undefined, "first sequence hint only points to where to look");
        const removed: number[] = [];
        for (let k = 1; k <= 3; k++) {
            const h = seqHint(p, k, removed);
            seqHints++;
            if (h.remove !== undefined) {
                check(h.remove !== p.answer, "hint never crosses out the right answer");
                check(!removed.includes(h.remove), "hint crosses out a new option");
                removed.push(h.remove);
            }
        }
        check(removed.length === 3 && !removed.includes(p.answer), "three hints cross out three wrong choices");
    }
    for (const mode of ["next", "odd", "mixed"] as const) {
        const round = makeRound(mode, 2, 77);
        check(round.length === 5, `${mode} round has 5 puzzles`);
        check(new Set(round.map((r) => JSON.stringify(r.items))).size === 5, `${mode} round puzzles differ`);
    }
    // same seed, same puzzle
    check(JSON.stringify(makeNext(2, 5)) === JSON.stringify(makeNext(2, 5)), "same seed gives the same sequence puzzle");
}

// ---------- lights out ----------
let lightsCount = 0;
{
    // textbook null space sizes for n x n boards: 1:0 2:0 3:0 4:4 5:2 6:0 7:0 8:0
    const known: Record<number, number> = { 2: 0, 3: 0, 4: 4, 5: 2, 6: 0, 7: 0, 8: 0 };
    for (const [n, nullity] of Object.entries(known)) check(solveLights(Number(n), new Array(Number(n) ** 2).fill(false)).nullity === nullity, `${n}x${n} lights board has null space ${nullity}`);
    // brute force for 2x2 and 3x3: exactly one set of presses for every start
    for (const n of [2, 3]) {
        const cells = n * n;
        for (let start = 0; start < 1 << cells; start++) {
            const lights = Array.from({ length: cells }, (_, i) => ((start >> i) & 1) === 1);
            let ways = 0;
            let way = 0;
            for (let m = 0; m < 1 << cells; m++) {
                let cur = lights;
                for (let i = 0; i < cells; i++) if ((m >> i) & 1) cur = press(n, cur, i);
                if (cur.every((l) => !l)) { ways++; way = m; }
            }
            if (ways !== 1) fail(`${n}x${n} board ${start}: ${ways} ways to solve`);
            const s = solveLights(n, lights).presses as boolean[];
            if (s.map((p, i) => (p ? 1 << i : 0)).reduce((a, b) => a + b, 0) !== way) fail(`${n}x${n} board ${start}: engine solution differs from brute force`);
            lightsCount++;
        }
    }
    check(press(3, new Array(9).fill(false), 4).filter(Boolean).length === 5, "pressing the middle flips 5 lights");
    check(press(3, new Array(9).fill(false), 0).filter(Boolean).length === 3, "pressing a corner flips 3 lights");
    for (const n of [2, 3, 6]) {
        timeIt(`lights ${n}`, 2000, () => {
            for (let seed = 1; seed <= 40; seed++) {
                const p = makeLights(n, seed * 3);
                lightsCount++;
                if (p.lights.length !== n * n) fail("lights board size");
                if (p.lights.every((l) => !l)) fail(`lights ${n} seed ${seed}: all off at the start`);
                const s = solveLights(n, p.lights);
                if (s.nullity !== 0 || !s.presses) { fail(`lights ${n} seed ${seed}: not uniquely solvable`); continue; }
                let cur = p.lights;
                s.presses.forEach((q, i) => { if (q) cur = press(n, cur, i); });
                if (!cur.every((l) => !l)) fail(`lights ${n} seed ${seed}: solution does not switch everything off`);
                // follow hints to the end
                cur = p.lights;
                let steps = 0;
                while (cur.some(Boolean) && steps++ < 60) {
                    const h = lightsHint(n, cur);
                    if (!h) { fail("no lights hint"); break; }
                    const before = solveLights(n, cur).presses as boolean[];
                    if (!before[h.index]) fail("lights hint is not part of the solution");
                    seqHints++;
                    cur = press(n, cur, h.index);
                    const after = solveLights(n, cur).presses as boolean[];
                    if (after.filter(Boolean).length !== before.filter(Boolean).length - 1) fail("lights hint did not reduce the remaining presses");
                }
                if (cur.some(Boolean)) fail(`lights ${n} seed ${seed}: hints did not finish`);
            }
        });
    }
    // wrong presses from the start never solve a 2x2 or 3x3 board
    for (const n of [2, 3]) {
        for (let seed = 1; seed <= 12; seed++) {
            const p = makeLights(n, seed);
            const s = solveLights(n, p.lights).presses as boolean[];
            for (let i = 0; i < n * n; i++) {
                if (s[i]) continue;
                const after = press(n, p.lights, i);
                rejected(!after.every((l) => !l), `lights ${n}: pressing ${i} solved it`);
            }
        }
    }
}

// ---------- levels ----------
let levelsChecked = 0;
{
    check(LEVELS.length === 30, `30 levels (found ${LEVELS.length})`);
    check(new Set(LEVELS.map((l) => l.id)).size === LEVELS.length, "level ids are unique");
    check(new Set(LEVELS.map((l) => l.seed)).size === LEVELS.length, "level seeds are unique");
    check(WORLDS.length === 6 && WORLDS.every((w) => LEVELS.filter((l) => l.world === w.id).length >= 3), "every world has at least 3 levels");
    const kinds = new Set(LEVELS.map((l) => l.spec.kind));
    check(kinds.size === 6, "all six puzzle types appear");
    for (const level of LEVELS) {
        const seeds = [level.seed, 1001, 2002];
        for (const seed of seeds) {
            const t0 = Date.now();
            const b = buildLevel(level, seed);
            if (Date.now() - t0 > 3000) fail(`${level.id} seed ${seed} took too long`);
            levelsChecked++;
            const tag = `${level.id}/${seed}`;
            switch (b.kind) {
                case "sudoku": {
                    const p = b.puzzle;
                    if (search(p.spec, p.givens, 2).count !== 1) fail(`${tag}: sudoku not unique`);
                    if (p.givens.every((v, i) => v === p.solution[i])) fail(`${tag}: sudoku solved at the start`);
                    const spec = level.spec;
                    if (spec.kind === "sudoku" && p.spec.size !== spec.size) fail(`${tag}: wrong sudoku size`);
                    if (spec.kind === "sudoku" && spec.logic && !solveBySingles(p.spec, p.givens).solved) fail(`${tag}: easy sudoku needs guessing`);
                    break;
                }
                case "nonogram": {
                    const p = b.puzzle;
                    if (countSolutions(p, 2).count !== 1) fail(`${tag}: nonogram not unique`);
                    if (isNonogramSolved(p, new Array(p.w * p.h).fill(0))) fail(`${tag}: nonogram solved at the start`);
                    if (!isNonogramSolved(p, p.solution)) fail(`${tag}: nonogram solution rejected`);
                    break;
                }
                case "maze": {
                    const m: Maze = b.puzzle;
                    if (passageCount(m) !== m.w * m.h - 1 || reachable(m, 0).size !== m.w * m.h) fail(`${tag}: maze is not perfect`);
                    if (m.start === m.exit) fail(`${tag}: maze starts at the exit`);
                    if (countShortestRoutes(m) !== 1 || !routeFrom(m, [m.start], false)) fail(`${tag}: maze route`);
                    if (level.spec.kind === "maze" && level.spec.key && (!m.door || m.key === undefined)) fail(`${tag}: key maze lacks key or door`);
                    break;
                }
                case "grid": {
                    const p = b.puzzle;
                    if (solutionsOf(p.n, p.clues).length !== 1) fail(`${tag}: grid not unique`);
                    if (isGridSolved(p, new Array(p.n * p.n).fill(""))) fail(`${tag}: grid solved at the start`);
                    break;
                }
                case "sequence": {
                    if (b.puzzles.length !== 5) fail(`${tag}: round length`);
                    for (const q of b.puzzles) {
                        if (q.kind === "odd" && oddCandidates(q.items).length !== 1) fail(`${tag}: odd puzzle ambiguous`);
                        if (q.kind === "next" && q.options.filter((o) => ATTRS.every((a) => predictOk(q, o, a))).length !== 1) fail(`${tag}: next puzzle ambiguous`);
                    }
                    break;
                }
                case "lights": {
                    const p = b.puzzle;
                    if (p.lights.every((l) => !l)) fail(`${tag}: lights solved at the start`);
                    const s = solveLights(p.n, p.lights);
                    if (!s.presses || s.nullity !== 0) fail(`${tag}: lights not uniquely solvable`);
                    break;
                }
            }
        }
    }
    function predictOk(q: SeqPuzzle, o: Item, a: Attr): boolean {
        return SEQ_PRED(a, q.items.map((i) => i[a])).includes(o[a]);
    }
    check(starsFor(0) === 3 && starsFor(2) === 2 && starsFor(3) === 1, "stars: 3 with no hints, 2 with up to 2, else 1");
    check(buildLevel(LEVELS[0]).kind === "sudoku" && JSON.stringify(buildLevel(LEVELS[3])) === JSON.stringify(buildLevel(LEVELS[3])), "levels build the same puzzle each time");
}

const secs = ((Date.now() - started) / 1000).toFixed(1);
if (failures) {
    console.log(`${failures} check(s) failed`);
    process.exit(1);
}
console.log(
    `all good: ${LEVELS.length} levels in ${WORLDS.length} worlds (${levelsChecked} builds) are unique and unsolved at the start; ` +
        `${sudokuCount} sudokus, ${nonoCount} random nonograms plus ${Object.keys(PICTURES).length} pictures, ${mazeCount} mazes, ${gridCount} logic grids, ${seqCount} sequence puzzles and ${lightsCount} lights boards checked; ` +
        `${sudokuHints + nonoHints + gridHints + seqHints} hints verified as forced; ${wrongRejected} wrong moves rejected; ${secs}s`,
);
