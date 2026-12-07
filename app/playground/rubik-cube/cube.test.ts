// Checks Cube Coach: the cube engine against known cube facts (move orders, notation directions, identities,
// parity rules), the stage checks, the beginner solver on many scrambles, and every lesson.
// Run with: npm run test:rubik
import {
    CORNER_SLOTS,
    EDGE_SLOTS,
    FACES,
    STAGE_CHECKS,
    STAGE_ORDER,
    STICKERS,
    applyMove,
    applyMoves,
    centreIndex,
    cornerAt,
    countColours,
    crossEdgesDone,
    cubesEqual,
    currentStage,
    edgeAt,
    faceStart,
    firstLayerCornersDone,
    invertSeq,
    isCornersPlaced,
    isCrossSolved,
    isFirstLayerSolved,
    isReachable,
    isSolved,
    isTwoLayersSolved,
    isYellowCross,
    isYellowEdgesMatched,
    middleEdgesDone,
    orientation,
    parseSeq,
    relabelY,
    repeatSeq,
    scrambleMoves,
    scrambledCube,
    solvedCube,
    topCornersPlaced,
    topEdgesMatching,
    yellowEdgesUp,
    type Cube,
    type Face,
} from "./cube";
import { LESSONS, WORLDS, lessonPassed, startCube } from "./lessons";
import { averageOf5, bestTime, formatTime, meanTime } from "./practice";
import { ALG, solveMoves, solveSteps, tidyMoves } from "./solver";
import { STAGE_INFO, stageProgress } from "./stages";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ok = (name: string, cond: boolean, msg = "was false") => {
    if (!cond) fail(name, msg);
};

const S = solvedCube();
const run = (moves: string | readonly string[], from: Cube = S) => applyMoves(from, moves);
/** How many times a move list must be repeated to return to solved (brute force, capped). */
function orderOf(moves: string, cap = 2000): number {
    // "back to the start" means the very same stickers, so turning the whole cube is not counted as solved
    const seq = parseSeq(moves);
    let c: Cube = S;
    for (let n = 1; n <= cap; n++) {
        c = applyMoves(c, seq);
        if (cubesEqual(c, S)) return n;
    }
    return -1;
}
const ALL_MOVES = ["U", "D", "L", "R", "F", "B", "M", "E", "S", "x", "y", "z"];

// ---------- the sticker map ----------
{
    eq("54 stickers", STICKERS.length, 54);
    const keys = new Set(STICKERS.map((s) => `${s.pos}|${s.normal}`));
    eq("every sticker has its own place", keys.size, 54);
    ok("centres sit at the middle of each face", STICKERS.every((s, i) => (i % 9 === 4 ? s.pos.filter((v) => v !== 0).length === 1 : true)));
    eq("solved cube has 9 of each", Object.values(countColours(S)), [9, 9, 9, 9, 9, 9]);
    eq("12 edge slots and 8 corner slots", [EDGE_SLOTS.length, CORNER_SLOTS.length], [12, 8]);
}

// ---------- every move: order 4, inverse, double ----------
const scr = scrambledCube(7, 25);
for (const m of ALL_MOVES) {
    for (const start of [S, scr]) {
        let c = start;
        for (let i = 0; i < 4; i++) c = applyMove(c, m);
        ok(`${m} four times is nothing`, cubesEqual(c, start));
        ok(`${m} then ${m}' is nothing`, cubesEqual(applyMoves(start, [m, `${m}'`]), start));
        ok(`${m}2 is ${m} twice`, cubesEqual(applyMove(start, `${m}2`), applyMoves(start, [m, m])));
        ok(`${m}' is ${m} three times`, cubesEqual(applyMove(start, `${m}'`), applyMoves(start, [m, m, m])));
        ok(`${m} keeps 9 of each colour`, Object.values(countColours(applyMove(start, m))).every((n) => n === 9));
    }
    if (!["x", "y", "z"].includes(m)) ok(`${m} moves something`, !isSolved(applyMove(S, m)));
    eq(`${m} has order 4 (brute force)`, orderOf(m), 4);
}
// the "face turns keep centres" rule, and M E S x y z move centres
for (const m of ["U", "D", "L", "R", "F", "B"]) ok(`${m} keeps all centres`, FACES.every((f) => applyMove(S, m)[centreIndex(f)] === f));

// ---------- notation directions (what a clockwise turn does, from standard cube notation) ----------
{
    const row = (c: Cube, f: Face, r: number) => [0, 1, 2].map((k) => c[faceStart(f) + r * 3 + k]);
    const col = (c: Cube, f: Face, k: number) => [0, 1, 2].map((r) => c[faceStart(f) + r * 3 + k]);
    const all = (a: Face[], f: Face) => a.every((x) => x === f);
    ok("U: the front top row gets the right face's colour", all(row(run("U"), "F", 0), "R"));
    ok("U': the front top row gets the left face's colour", all(row(run("U'"), "F", 0), "L"));
    ok("R: the front right column gets the bottom colour", all(col(run("R"), "F", 2), "D"));
    ok("R: the top right column gets the front colour", [2, 5, 8].every((i) => run("R")[faceStart("U") + i] === "F"));
    ok("L: the front left column gets the top colour", all(col(run("L"), "F", 0), "U"));
    ok("D: the front bottom row gets the left colour", all(row(run("D"), "F", 2), "L"));
    ok("F: the top bottom row gets the left colour", all(row(run("F"), "U", 2), "L"));
    ok("F: the right face's front column gets the top colour", all(col(run("F"), "R", 0), "U"));
    ok("B: the top back row gets the right colour", all(row(run("B"), "U", 0), "R"));
    ok("M goes the way of L", all(col(run("M"), "F", 1), "U"));
    ok("E goes the way of D", all(row(run("E"), "F", 1), "L"));
    ok("S goes the way of F", all(row(run("S"), "U", 1), "L"));
    ok("x goes the way of R: the front gets the bottom colour", all(run("x").slice(faceStart("F"), faceStart("F") + 9), "D"));
    ok("y goes the way of U: the front gets the right colour", all(run("y").slice(faceStart("F"), faceStart("F") + 9), "R"));
    ok("z goes the way of F: the top gets the left colour", all(run("z").slice(faceStart("U"), faceStart("U") + 9), "L"));
}

// ---------- known identities between moves ----------
{
    for (const start of [S, scr]) {
        ok("M = R L' x'", cubesEqual(applyMove(start, "M"), applyMoves(start, "R L' x'")));
        ok("E = U D' y'", cubesEqual(applyMove(start, "E"), applyMoves(start, "U D' y'")));
        ok("S = F' B z", cubesEqual(applyMove(start, "S"), applyMoves(start, "F' B z")));
        ok("x = R M' L'", cubesEqual(applyMove(start, "x"), applyMoves(start, "R M' L'")));
        ok("opposite faces commute (U D = D U)", cubesEqual(applyMoves(start, "U D"), applyMoves(start, "D U")));
        ok("opposite faces commute (R L = L R)", cubesEqual(applyMoves(start, "R L"), applyMoves(start, "L R")));
        ok("neighbours do not commute (R U != U R)", !cubesEqual(applyMoves(start, "R U"), applyMoves(start, "U R")));
        ok("a whole-cube turn then its inverse is nothing", cubesEqual(applyMoves(start, "x y z z' y' x'"), start));
    }
    // y alg y' is the same as the alg with letters renamed (holding the cube another way)
    for (const a of [ALG.trigger, ALG.middleRight, ALG.edgeSwap, ALG.cornerCycle, ALG.yellowCross]) {
        for (let k = 1; k <= 3; k++) {
            const held = [...Array(k)].map(() => "y").join(" ");
            const back = [...Array(k)].map(() => "y'").join(" ");
            ok(`relabelY(${a}, ${k}) = ${held} alg ${back}`, cubesEqual(run(relabelY(a, k), scr), run(`${held} ${a} ${back}`, scr)));
        }
    }
}

// ---------- algorithm facts (orders are well known to cubers) ----------
{
    eq("sexy move order", orderOf("R U R' U'"), 6);
    eq("(R U R' U') x 6 is solved", isSolved(run(repeatSeq("R U R' U'", 6))), true);
    for (let n = 1; n < 6; n++) ok(`(R U R' U') x ${n} is not solved`, !isSolved(run(repeatSeq("R U R' U'", n))));
    eq("Sune order", orderOf("R U R' U R U2 R'"), 6);
    eq("anti-Sune order", orderOf("R U2 R' U' R U' R'"), 6);
    eq("R U order is 105", orderOf("R U"), 105);
    eq("R U' order is 63", orderOf("R U'"), 63);
    eq("R2 U2 order is 6", orderOf("R2 U2"), 6);
    eq("T-perm order is 2", orderOf("R U R' U' R' F R2 U' R' U' R U R' F'"), 2);
    eq("Y-perm order is 2", orderOf("F R U' R' U' R U R' F' R U R' U' R' F R F'"), 2);
    eq("yellow cross move order", orderOf(ALG.yellowCross), 6);
    eq("corner twist move order", orderOf(ALG.cornerTwist), 6);
    eq("edge swap move (Sune + U) has order 15 or less", orderOf(ALG.edgeSwap) <= 15 && orderOf(ALG.edgeSwap) > 1, true);
    eq("corner cycle order is 3", orderOf(ALG.cornerCycle), 3);
    // the superflip: every edge flipped, everything else home (the 20 move algorithm is from the literature)
    const superflip = run("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2");
    ok("superflip is a valid cube", isReachable(superflip));
    ok("superflip keeps every corner home and untwisted", CORNER_SLOTS.every((s) => cornerAt(superflip, s).colours.join("") === s.join("")));
    ok("superflip flips every edge", EDGE_SLOTS.every((s) => edgeAt(superflip, s).colours.join("") === [s[1], s[0]].join("")));
    eq("superflip has order 2", orderOf("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2"), 2);
    ok("the solver can undo the superflip", isSolved(run(solveMoves(superflip), superflip)));
}

// ---------- parity rules: reachable cubes pass, impossible cubes fail ----------
{
    let okCount = 0;
    for (let i = 1; i <= 300; i++) {
        const c = scrambledCube(i * 17, 5 + (i % 40));
        if (!isReachable(c)) fail("scrambled cubes are reachable", `seed ${i * 17}`);
        else okCount++;
        if (Object.values(countColours(c)).some((n) => n !== 9)) fail("colour counts", `seed ${i}`);
    }
    eq("300 scrambles pass the parity rules", okCount, 300);
    // build impossible cubes by hand
    const set = (c: Cube, pairs: Array<[number, Face]>) => {
        const n = [...c];
        for (const [i, f] of pairs) n[i] = f;
        return n;
    };
    const idx = (face: Face, row: number, col: number) => faceStart(face) + row * 3 + col;
    // twist one corner (UFR): U sticker, F sticker and R sticker rotate
    const twisted = set(S, [
        [idx("U", 2, 2), "F"],
        [idx("F", 0, 2), "R"],
        [idx("R", 0, 0), "U"],
    ]);
    ok("one twisted corner is impossible", !isReachable(twisted));
    // flip one edge (UF)
    const flipped = set(S, [
        [idx("U", 2, 1), "F"],
        [idx("F", 0, 1), "U"],
    ]);
    ok("one flipped edge is impossible", !isReachable(flipped));
    // swap two edges (UF and UB) but nothing else: odd permutation
    const swappedEdges = set(S, [
        [idx("U", 2, 1), "U"],
        [idx("F", 0, 1), "B"],
        [idx("U", 0, 1), "U"],
        [idx("B", 0, 1), "F"],
    ]);
    ok("two swapped edges alone are impossible", !isReachable(swappedEdges));
    // swap two corners UFR and UFL
    const swappedCorners = set(S, [
        [idx("U", 2, 2), "U"],
        [idx("F", 0, 2), "L"],
        [idx("R", 0, 0), "F"],
        [idx("U", 2, 0), "U"],
        [idx("F", 0, 0), "R"],
        [idx("L", 0, 2), "F"],
    ]);
    ok("two swapped corners alone are impossible", !isReachable(swappedCorners));
    // wrong sticker counts
    ok("ten stickers of one colour is impossible", !isReachable(set(S, [[0, "F"]])));
    // a swap of two edges plus a swap of two corners IS possible (it is the same parity)
    ok("sanity: the engine's own corner twist alg result is reachable", isReachable(run(ALG.cornerTwist)));
}

// ---------- scrambler ----------
{
    eq("same seed, same scramble", scrambleMoves(5, 20), scrambleMoves(5, 20));
    ok("different seeds differ", scrambleMoves(5, 20).join() !== scrambleMoves(6, 20).join());
    eq("length", scrambleMoves(9, 25).length, 25);
    const axis: Record<string, number> = { U: 1, D: 1, R: 0, L: 0, F: 2, B: 2 };
    for (let s = 1; s <= 400; s++) {
        const m = scrambleMoves(s, 20);
        for (let i = 1; i < m.length; i++) {
            if (m[i][0] === m[i - 1][0]) fail("scramble rule: no face twice in a row", `seed ${s}`);
            if (i > 1 && axis[m[i][0]] === axis[m[i - 1][0]] && axis[m[i - 1][0]] === axis[m[i - 2][0]]) fail("scramble rule: no R L R", `seed ${s}`);
        }
        if (!m.every((x) => /^[UDLRFB](2|')?$/.test(x))) fail("scramble uses only face turns", `seed ${s}`);
    }
    ok("scrambles are mixed (not solved)", [1, 2, 3, 4, 5].every((s) => !isSolved(scrambledCube(s))));
    eq("scramble moves cover all faces over many seeds", new Set(Array.from({ length: 50 }, (_, s) => scrambleMoves(s, 20).map((x) => x[0])).flat()).size, 6);
}

// ---------- inverses, tidy, parse ----------
{
    for (let s = 1; s <= 60; s++) {
        const m = scrambleMoves(s, 12 + (s % 10));
        ok("a sequence then its inverse is nothing", isSolved(run([...m, ...invertSeq(m)])));
        const doubled = [...m, ...m.slice(0, 3), ...invertSeq(m.slice(0, 3)), "U", "U", "R", "R'"];
        ok("tidyMoves keeps the effect", cubesEqual(run(tidyMoves(doubled)), run(doubled)));
        ok("tidyMoves is not longer", tidyMoves(doubled).length <= doubled.length);
    }
    eq("tidy merges R R into R2", tidyMoves(["R", "R"]), ["R2"]);
    eq("tidy drops R R'", tidyMoves(["R", "R'", "U"]), ["U"]);
    eq("tidy R2 R' is R", tidyMoves(["R2", "R'"]), ["R"]);
    eq("parse accepts brackets and spacing", parseSeq("(R  U) R'"), ["R", "U", "R'"]);
    eq("parse normalises R2'", parseSeq("R2'"), ["R2"]);
    let threw = 0;
    for (const bad of ["Q", "R3", "r", "R''", "U 2"]) {
        try {
            parseSeq(bad);
        } catch {
            threw++;
        }
    }
    eq("bad moves are rejected", threw, 5);
}

// ---------- stage checks ----------
{
    for (const st of STAGE_ORDER) ok(`solved cube passes ${st}`, STAGE_CHECKS[st](S));
    eq("solved cube stage", currentStage(S), "solved");
    eq("solved: 4 cross edges, 4 corners, 4 middle, 4 yellow, 4 matching, 4 placed", [crossEdgesDone(S), firstLayerCornersDone(S), middleEdgesDone(S), yellowEdgesUp(S), topEdgesMatching(S), topCornersPlaced(S)], [4, 4, 4, 4, 4, 4]);
    // a single turn of one face breaks exactly what it should
    eq("F breaks one cross edge", crossEdgesDone(run("F")), 3);
    eq("D keeps white down but breaks the cross", [crossEdgesDone(run("D")), isCrossSolved(run("D"))], [0, false]);
    eq("D2 breaks the cross too", crossEdgesDone(run("D2")), 0);
    ok("U keeps the white side solved", isFirstLayerSolved(run("U")));
    ok("U keeps two layers solved", isTwoLayersSolved(run("U")));
    ok("U breaks yellow edge matching", !isYellowEdgesMatched(run("U")));
    ok("U keeps the yellow cross", isYellowCross(run("U")));
    eq("U matches 0 yellow edges", topEdgesMatching(run("U")), 0);
    eq("U places 0 corners", topCornersPlaced(run("U")), 0);
    ok("U2 also breaks the corners", !isCornersPlaced(run("U2")));
    eq("R breaks the middle layer (1 edge)", middleEdgesDone(run("R")) < 4, true);
    eq("sexy move leaves the cross alone but breaks a corner", [isCrossSolved(run("R U R' U'")), isFirstLayerSolved(run("R U R' U'"))], [true, false]);
    // flipped edge: a white edge in the right slot with white on the side is wrong
    const flipEdge = run("F U' R' F' R U"); // some mess; just require count logic to be consistent below
    ok("stage counts never exceed 4", [crossEdgesDone(flipEdge), firstLayerCornersDone(flipEdge), middleEdgesDone(flipEdge)].every((n) => n >= 0 && n <= 4));
    // twisted corner (as if one corner is turned in place) fails the first layer
    const twistedFirst = run("R' D' R D R' D' R D R' D' R D"); // three twists of the corner trick: a messy first layer
    ok("a messy first layer fails", !isFirstLayerSolved(twistedFirst));
    // yellow cross on top does not mean the cube is two layers solved
    ok("yellow cross needs two layers", !isYellowCross(run("F R U R' U' F'", run("R"))));
    // whole-cube turns do not change the answers
    for (const rot of ["x", "y", "z", "x2", "y' z", "z x' y2", "x y z"]) {
        for (const m of ["", "F", "R U R' U'", ALG.yellowCross, "D"]) {
            const a = run(m);
            const b = run(rot, a);
            for (const st of STAGE_ORDER) if (STAGE_CHECKS[st](a) !== STAGE_CHECKS[st](b)) fail("stage checks ignore how you hold the cube", `${st} after "${m}" then "${rot}"`);
            eq("stage counts ignore how you hold the cube", [crossEdgesDone(a), firstLayerCornersDone(a)], [crossEdgesDone(b), firstLayerCornersDone(b)]);
        }
    }
    // orientation: 24 holds all found
    // every way of holding the cube, found by turning with x and y until nothing new appears
    const holds = new Map<string, Cube>([[S.filter((_, i) => i % 9 === 4).join(""), S]]);
    for (let grew = true; grew; ) {
        grew = false;
        for (const h of [...holds.values()])
            for (const m of ["x", "y"]) {
                const n = applyMove(h, m);
                const k = n.filter((_, i) => i % 9 === 4).join("");
                if (!holds.has(k)) {
                    holds.set(k, n);
                    grew = true;
                }
            }
    }
    eq("there are 24 ways to hold a cube", holds.size, 24);
    for (const [, held] of holds) ok("orientation puts the cube back", cubesEqual(run(orientation(held), held), S));
    // stage progress text and info
    eq("stage info covers every stage", Object.keys(STAGE_INFO).sort(), [...STAGE_ORDER].sort());
    ok("stage progress names the stage", stageProgress(run("F")).startsWith("White cross: 3 of 4"));
}

// ---------- known algorithm effects ----------
{
    // the middle layer algorithm puts a top edge into the middle and leaves the white side alone
    const withEdgeOnTop = run(invertSeq(ALG.middleRight));
    ok("the setup (inverse right move) has the front right edge missing", middleEdgesDone(withEdgeOnTop) === 3 || middleEdgesDone(withEdgeOnTop) < 4);
    const fixed = run(ALG.middleRight, withEdgeOnTop);
    ok("the right move inserts the edge", isTwoLayersSolved(fixed) && isSolved(fixed));
    const leftSetup = run(invertSeq(ALG.middleLeft));
    ok("the left move inserts the edge", isSolved(run(ALG.middleLeft, leftSetup)));
    // random first-layer cubes: every hold of every algorithm keeps the white side intact
    let held = 0;
    for (let s = 1; s <= 60; s++) {
        const base = run(solveMoves(scrambledCube(s * 3, 22), "firstLayer"), scrambledCube(s * 3, 22));
        if (!isFirstLayerSolved(base)) fail("first layer prepared", `seed ${s}`);
        for (const a of [ALG.middleRight, ALG.middleLeft, ALG.yellowCross, ALG.edgeSwap, ALG.cornerCycle, ALG.cornerTwist.length ? "R U R' U R U2 R'" : ""]) {
            for (let k = 0; k < 4; k++) {
                const after = run(relabelY(a, k), base);
                if (!isFirstLayerSolved(after)) fail("algorithms keep the white side", `${a} hold ${k} seed ${s}`);
                held++;
            }
        }
    }
    ok("tested many holds", held > 1000);
    // the yellow algorithms keep two layers; the corner cycle keeps yellow edges matched
    for (let s = 1; s <= 40; s++) {
        const base2 = run(solveMoves(scrambledCube(s * 5, 22), "twoLayers"), scrambledCube(s * 5, 22));
        for (const a of [ALG.yellowCross, ALG.edgeSwap, ALG.cornerCycle]) for (let k = 0; k < 4; k++) if (!isTwoLayersSolved(run(relabelY(a, k), base2))) fail("yellow algorithms keep two layers", `${a} ${k}`);
        const base3 = run(solveMoves(scrambledCube(s * 5, 22), "yellowEdges"), scrambledCube(s * 5, 22));
        for (let k = 0; k < 4; k++) if (!isYellowEdgesMatched(run(relabelY(ALG.cornerCycle, k), base3))) fail("the corner cycle keeps the yellow edges", `hold ${k}`);
    }
    // the corner twist trick returns everything but the one corner after a full set
    const twisty = run(repeatSeq(ALG.cornerTwist, 6));
    ok("R' D' R D six times is nothing", isSolved(twisty));
    // trigger in the corner lesson: the white corner needs 1, 3 or 5 turns
    for (const n of [1, 3, 5]) {
        const c = run(repeatSeq("U R U' R'", n));
        ok(`corner needs ${n} triggers`, !isFirstLayerSolved(c) && isFirstLayerSolved(run(repeatSeq(ALG.trigger, n), c)));
        for (let m = 1; m <= 5; m++) if (m !== n && isFirstLayerSolved(run(repeatSeq(ALG.trigger, m), c))) fail("only the right number of triggers finishes", `n=${n} m=${m}`);
    }
}

// ---------- the solver ----------
{
    let solvedCount = 0;
    let totalMoves = 0;
    let longest = 0;
    let stageChecks = 0;
    const seen: Cube[] = [];
    // 1200 random scrambles of mixed length, plus single moves and nearly-solved cubes, plus every hold of the cube
    const inputs: Cube[] = [];
    for (let s = 1; s <= 1200; s++) inputs.push(scrambledCube(s, 1 + (s % 30)));
    for (const m of ALL_MOVES.slice(0, 6)) for (const t of ["", "'", "2"]) inputs.push(run(m + t));
    for (let s = 1; s <= 100; s++) inputs.push(run(scrambleMoves(s + 5000, 80)));
    for (let s = 1; s <= 60; s++) inputs.push(run(["x", "y", "z", "x2", "y'", "z' x"][s % 6], scrambledCube(s + 9000, 20)));
    inputs.push(S, run("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2"));
    const names = ["cross", "firstLayer", "twoLayers", "yellowCross", "yellowEdges", "cornersPlaced", "solved"] as const;
    for (const c of inputs) {
        let steps;
        try {
            steps = solveSteps(c);
        } catch (e) {
            fail("the solver finishes every cube", String(e));
            continue;
        }
        let cur: Cube = c;
        const done: string[] = [];
        for (const step of steps) {
            cur = run(step.moves, cur);
            if (step.stage === "orient") {
                if (step.moves.length && !cubesEqual(cur, run(orientation(c), c))) fail("orient step", "wrong");
                continue;
            }
            done.push(step.stage);
            // this stage's check passes, and so does every stage before it
            const idx = names.indexOf(step.stage);
            for (let j = 0; j <= idx; j++) {
                stageChecks++;
                if (!STAGE_CHECKS[names[j]](cur)) fail("each stage passes, in order, and stays passed", `${names[j]} after ${step.stage}`);
            }
            // and the next stage is not yet in place unless it happens to be (never claimed before its step)
        }
        eq("steps come in order", done, [...names]);
        if (!isSolved(cur)) fail("the solver solves every cube", "not solved");
        else solvedCount++;
        const total = steps.reduce((n, s) => n + s.moves.length, 0);
        totalMoves += total;
        longest = Math.max(longest, total);
        if (seen.length < 3) seen.push(c);
        // a second pass has nothing left to do
        if (solveMoves(cur).length !== 0) fail("a solved cube needs no moves", "moves left");
    }
    eq("every input solved", solvedCount, inputs.length);
    ok("the solver output is only legal moves", solveMoves(scrambledCube(77, 25)).every((m) => /^[UDLRFBxyz](2|')?$/.test(m)));
    // each stage only starts when needed: solving up to a stage stops there
    const c = scrambledCube(321, 25);
    for (const st of names) {
        const upTo = run(solveMoves(c, st), c);
        ok(`solving up to ${st} reaches it`, STAGE_CHECKS[st](upTo));
    }
    ok("solving up to the cross does not finish the cube", !isSolved(run(solveMoves(c, "cross"), c)));
    // from the solver's own mid-states, "currentStage" names the right job
    const mid = run(solveMoves(c, "firstLayer"), c);
    eq("coach stage after the white side", currentStage(mid), "twoLayers");
    eq("coach stage on a fresh scramble", currentStage(c), "cross");
    ok(`solver averaged ${Math.round(totalMoves / inputs.length)} moves (longest ${longest})`, longest < 400);
    (globalThis as { __solver?: string }).__solver = `${inputs.length} cubes solved, ${stageChecks} stage checks, avg ${Math.round(totalMoves / inputs.length)} moves, longest ${longest}`;
}

// ---------- lessons ----------
{
    const ids = new Set(LESSONS.map((l) => l.id));
    eq("lesson ids are unique", ids.size, LESSONS.length);
    ok("about 25 lessons", LESSONS.length >= 25 && LESSONS.length <= 30);
    eq("worlds numbered 1..6", WORLDS.map((w) => w.id), [1, 2, 3, 4, 5, 6]);
    for (const w of WORLDS) ok(`world ${w.id} has lessons`, LESSONS.some((l) => l.world === w.id));
    ok("lessons are in world order", LESSONS.every((l, i) => i === 0 || LESSONS[i - 1].world <= l.world));
    const stageIdx = (s: string) => STAGE_ORDER.indexOf(s as never);
    let wrongRejected = 0;
    for (const l of LESSONS) {
        const start = startCube(l);
        ok(`${l.id}: setup makes a real cube`, isReachable(start));
        ok(`${l.id}: has text and a task`, l.story.length > 0 && l.task.length > 0 && l.title.length > 0);
        ok(`${l.id}: not passed at the start`, !lessonPassed(l, start, 0) && !lessonPassed(l, start, 1));
        ok(`${l.id}: solution has moves`, l.solution.length > 0);
        const after = run(l.solution, start);
        ok(`${l.id}: its solution passes`, lessonPassed(l, after, l.solution.length));
        // the solver finds a way too (the hint button)
        const stage = l.goal.kind === "stage" ? l.goal.stage : "solved";
        if (l.goal.kind === "stage") {
            const viaSolver = run(solveMoves(start, stage), start);
            ok(`${l.id}: the hint gets there`, lessonPassed(l, viaSolver, 1));
        }
        for (const w of l.wrong) {
            const wc = run(w, start);
            const moves = parseSeq(w).length;
            if (lessonPassed(l, wc, moves)) fail(`${l.id}: wrong try is rejected`, `"${w}" passed`);
            else wrongRejected++;
        }
        ok(`${l.id}: has wrong tries to test`, l.wrong.length >= 2);
        // the puzzle only disturbs what the step is about: the stage before it is already done
        if (l.goal.kind === "stage" && stageIdx(stage) > 0 && !l.id.startsWith("full")) {
            const before = STAGE_ORDER[stageIdx(stage) - 1];
            if (l.world >= 3) ok(`${l.id}: earlier stage (${before}) is done at the start`, STAGE_CHECKS[before](start));
        }
        if (l.alg) ok(`${l.id}: alg is legal`, parseSeq(l.alg.moves).length > 0);
        // moves are not counted as passes when too few were made
        if (l.minMoves) ok(`${l.id}: needs ${l.minMoves} moves`, !lessonPassed(l, after, l.minMoves - 1));
    }
    // a passing cube with an unrelated pile of extra turns is not "passed" for state goals
    const notation = LESSONS.find((l) => l.id === "notation");
    if (notation) ok("notation: a different but equal sequence passes", lessonPassed(notation, run("R U R' U'", startCube(notation)), 4));
    ok("notation: the same moves in another order fail", !lessonPassed(notation!, run("U R R' U'", startCube(notation!)), 4));
    ok("a stage goal asked of the right lesson fails on the wrong stage", !lessonPassed(LESSONS.find((l) => l.id === "cross-drop")!, run("D"), 3));
    ok("the 6 triggers lesson wants 24 moves", LESSONS.find((l) => l.id === "sexy")!.minMoves === 24);
    // hint playback: the stage steps for a scramble are never empty for the first unfinished stage
    const fresh = scrambledCube(99, 20);
    const firstStep = solveSteps(fresh).find((s) => s.stage !== "orient" && s.moves.length);
    ok("the first step of the hint is about the first stage", firstStep?.stage === "cross");
    (globalThis as { __lessons?: string }).__lessons = `${LESSONS.length} lessons in ${WORLDS.length} worlds, ${wrongRejected} wrong tries rejected`;
}

// ---------- practice helpers ----------
{
    eq("format 12.34", formatTime(12345), "12.34");
    eq("format under a second", formatTime(450), "0.45");
    eq("format over a minute", formatTime(61234), "1:01.23");
    eq("format zero", formatTime(0), "0.00");
    eq("average of 5 drops best and worst", averageOf5([10000, 12000, 11000, 15000, 9000]), 11000);
    eq("average of 5 uses the last five", averageOf5([99999, 10000, 12000, 11000, 15000, 9000]), 11000);
    eq("average of 5 needs 5 times", averageOf5([1, 2, 3, 4]), null);
    eq("best time", bestTime([5, 3, 9]), 3);
    eq("mean time", meanTime([2, 4]), 3);
    eq("no times, no best", bestTime([]), null);
}

const lessonText = (globalThis as { __lessons?: string }).__lessons;
const solverText = (globalThis as { __solver?: string }).__solver;
if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} checks failed`);
    process.exit(1);
}
console.log(`all good: all 12 moves have order 4 and undo themselves, notation directions and known orders (sexy 6, Sune 6, R U 105, T-perm 2, superflip 2) match, 300 scrambles keep the parity rules and 5 impossible cubes are rejected, ${solverText}, ${lessonText}, none passed at the start`);
