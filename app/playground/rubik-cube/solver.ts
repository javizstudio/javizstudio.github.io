// The beginner layer-by-layer solver. It works stage by stage, the same way the lessons teach:
// white cross, white corners, middle edges, yellow cross, yellow edges, yellow corners (place, then twist).
// It does not look for short answers. It only has to work from every state you can reach with face turns.
import {
    CORNER_SLOTS,
    EDGE_SLOTS,
    RIGHT_OF,
    STAGE_CHECKS,
    STAGE_ORDER,
    applyMoves,
    cornerAt,
    edgeAt,
    invertSeq,
    normalOf,
    orientation,
    parseSeq,
    piecePos,
    relabelY,
    stickerIndex,
    topCornersPlaced,
    topEdgesMatching,
    yellowEdgesUp,
    type Cube,
    type Face,
    type StageName,
} from "./cube";

export type SolveStep = { stage: StageName | "orient"; moves: string[] };

export const ALG = {
    trigger: "R U R' U'",
    tripleTwist: "R' D' R D",
    middleRight: "U R U' R' U' F' U F",
    middleLeft: "U' L' U L U F U' F'",
    yellowCross: "F R U R' U' F'",
    edgeSwap: "R U R' U R U2 R' U",
    cornerCycle: "U R U' L' U R' U' L",
    cornerTwist: "R' D' R D",
};

const SIDES: Face[] = ["F", "R", "B", "L"];
const U_TURNS: string[][] = [[], ["U"], ["U2"], ["U'"]];

class Run {
    cube: Face[];
    moves: string[] = [];
    constructor(cube: Cube) {
        this.cube = [...cube];
    }
    do(seq: string | readonly string[]) {
        const m = parseSeq(seq);
        this.cube = applyMoves(this.cube, m);
        this.moves.push(...m);
    }
}

const sameSet = (a: readonly Face[], b: readonly Face[]) => [...a].sort().join("") === [...b].sort().join("");
const sameFaces = (a: readonly Face[], b: readonly Face[]) => sameSet(a, b);

function findEdge(cube: Cube, a: Face, b: Face) {
    for (const slot of EDGE_SLOTS) {
        const p = edgeAt(cube, slot);
        if (sameSet(p.colours, [a, b])) return { slot, colours: p.colours };
    }
    throw new Error(`edge ${a}${b} not found`);
}
function findCorner(cube: Cube, a: Face, b: Face, c: Face) {
    for (const slot of CORNER_SLOTS) {
        const p = cornerAt(cube, slot);
        if (sameSet(p.colours, [a, b, c])) return { slot, colours: p.colours };
    }
    throw new Error(`corner ${a}${b}${c} not found`);
}
/** The colour showing on a given face of the piece at a slot. */
const colourOn = (cube: Cube, slot: readonly Face[], face: Face): Face => cube[stickerIndex(piecePos(slot), normalOf(face))];

/** Turns the top layer until `done` is true. Returns false when no turn works. */
function alignU(r: Run, done: (cube: Cube) => boolean): boolean {
    for (const t of U_TURNS) {
        if (done(applyMoves(r.cube, t))) {
            r.do(t);
            return true;
        }
    }
    return false;
}
const prime = (f: Face) => `${f}'`;

// ---------- stage 1: the white cross ----------
function solveCross(r: Run) {
    for (const s of SIDES) {
        for (let guard = 0; guard < 12; guard++) {
            const e = findEdge(r.cube, "D", s);
            const dFace = e.slot[e.colours.indexOf("D")];
            if (e.slot.includes("D")) {
                const other = e.slot[0] === "D" ? e.slot[1] : e.slot[0];
                if (dFace === "D" && other === s) break;
                r.do([`${other}2`]); // lift it out of the bottom layer
                continue;
            }
            if (!e.slot.includes("U")) {
                // middle layer: lift it with g, turn U to get it out of the way, put g back
                const [g1, g2] = e.slot;
                let lifted = false;
                for (const g of [g1, g2])
                    for (const [a, b] of [
                        [g, prime(g)],
                        [prime(g), g],
                    ]) {
                        if (lifted) break;
                        const test = applyMoves(r.cube, [a, "U", b]);
                        if (EDGE_SLOTS.some((slot) => slot.includes("U") && sameSet(edgeAt(test, slot).colours, ["D", s]))) {
                            r.do([a, "U", b]);
                            lifted = true;
                        }
                    }
                if (!lifted) throw new Error("could not lift a middle edge");
                continue;
            }
            if (dFace === "U") {
                // white on top: turn U until it sits above its home, then flip it down
                const ok = alignU(r, (c) => sameFaces(findEdge(c, "D", s).slot, ["U", s]));
                if (!ok) throw new Error("U align failed (cross)");
                r.do([`${s}2`]);
            } else {
                // white on the side: park it above the right neighbour, then r' s r
                const rt = RIGHT_OF[s];
                const ok = alignU(r, (c) => sameFaces(findEdge(c, "D", s).slot, ["U", rt]));
                if (!ok) throw new Error("U align failed (cross flip)");
                r.do([prime(rt), s, rt]);
            }
        }
    }
}

// ---------- stage 2: white corners ----------
function solveFirstLayerCorners(r: Run) {
    for (const s of SIDES) {
        const rt = RIGHT_OF[s];
        const home = (c: Cube) => {
            const p = findCorner(c, "D", s, rt);
            return sameFaces(p.slot, ["D", s, rt]) && colourOn(c, p.slot, "D") === "D";
        };
        for (let guard = 0; guard < 12; guard++) {
            if (home(r.cube)) break;
            const p = findCorner(r.cube, "D", s, rt);
            if (p.slot.includes("D")) {
                // stuck in the bottom layer: lift it with b U b'
                const a = p.slot[1];
                const b = RIGHT_OF[a];
                r.do([b, "U", prime(b)]);
            } else {
                const ok = alignU(r, (c) => sameFaces(findCorner(c, "D", s, rt).slot, ["U", s, rt]));
                if (!ok) throw new Error("U align failed (corner)");
                for (let k = 0; k < 6 && !home(r.cube); k++) r.do([rt, "U", prime(rt), "U'"]);
            }
        }
        if (!home(r.cube)) throw new Error("corner did not come home");
    }
}

// ---------- stage 3: middle layer ----------
const middleHome = (c: Cube) => SIDES.every((s) => sameSet(edgeAt(c, [s, RIGHT_OF[s]]).colours, [s, RIGHT_OF[s]]) && edgeAt(c, [s, RIGHT_OF[s]]).colours[0] === s);
function solveMiddle(r: Run) {
    for (let guard = 0; guard < 40 && !middleHome(r.cube); guard++) {
        const top = EDGE_SLOTS.filter((slot) => slot.includes("U")).find((slot) => !edgeAt(r.cube, slot).colours.includes("U"));
        if (top) {
            const face = top[0] === "U" ? top[1] : top[0];
            const side = colourOn(r.cube, top, face);
            const up = colourOn(r.cube, top, "U");
            const ok = alignU(r, (c) => {
                const p = EDGE_SLOTS.filter((slot) => slot.includes("U")).find((slot) => sameSet(edgeAt(c, slot).colours, [side, up]));
                return !!p && sameFaces(p, ["U", side]);
            });
            if (!ok) throw new Error("U align failed (middle)");
            const k = SIDES.indexOf(side);
            r.do(relabelY(up === RIGHT_OF[side] ? ALG.middleRight : ALG.middleLeft, k));
        } else {
            // every top edge has yellow on it: kick a wrong middle edge out with the right-hand move
            const bad = SIDES.find((s) => {
                const p = edgeAt(r.cube, [s, RIGHT_OF[s]]);
                return !(p.colours[0] === s && p.colours[1] === RIGHT_OF[s]);
            }) as Face;
            r.do(relabelY(ALG.middleRight, SIDES.indexOf(bad)));
        }
    }
    if (!middleHome(r.cube)) throw new Error("middle layer did not finish");
}

// ---------- stage 4: yellow cross ----------
/** dot 0, L 1, line 2, cross 3: the yellow cross algorithm moves a cube up this ladder when held the right way. */
function crossRank(c: Cube): number {
    const up = SIDES.map((s) => edgeAt(c, ["U", s]).colours[0] === "U");
    const n = up.filter(Boolean).length;
    if (n === 4) return 3;
    if (n === 2) return up[0] === up[2] ? 2 : 1;
    return 0;
}
function solveYellowCross(r: Run) {
    for (let guard = 0; guard < 6 && yellowEdgesUp(r.cube) < 4; guard++) {
        let best: string[] = [];
        let bestScore = -1;
        // hold the cube four different ways (F becomes R, B, L) and keep the way that gives the most yellow edges
        for (let j = 0; j < 4; j++) {
            const seq = relabelY(ALG.yellowCross, j);
            const score = crossRank(applyMoves(r.cube, seq));
            if (score > bestScore) {
                bestScore = score;
                best = seq;
            }
        }
        r.do(best);
    }
    if (yellowEdgesUp(r.cube) < 4) throw new Error("yellow cross did not finish");
}

// ---------- stage 5: yellow edges ----------
function solveYellowEdges(r: Run) {
    for (let guard = 0; guard < 8; guard++) {
        // best U turn first
        let bestT = U_TURNS[0];
        for (const t of U_TURNS) if (topEdgesMatching(applyMoves(r.cube, t)) > topEdgesMatching(applyMoves(r.cube, bestT))) bestT = t;
        r.do(bestT);
        if (topEdgesMatching(r.cube) === 4) return;
        let best: string[] = relabelY(ALG.edgeSwap, 0);
        let bestScore = -1;
        for (let j = 0; j < 4; j++) {
            const seq = relabelY(ALG.edgeSwap, j);
            const after = applyMoves(r.cube, seq);
            const score = Math.max(...U_TURNS.map((t) => topEdgesMatching(applyMoves(after, t))));
            if (score > bestScore) {
                bestScore = score;
                best = seq;
            }
        }
        r.do(best);
    }
    throw new Error("yellow edges did not finish");
}

// ---------- stage 6: yellow corners into place ----------
function solveCornersPlaced(r: Run) {
    for (let guard = 0; guard < 6 && topCornersPlaced(r.cube) < 4; guard++) {
        let best: string[] = [];
        let bestScore = -1;
        for (let j = 0; j < 4; j++) {
            const seq = relabelY(ALG.cornerCycle, j);
            const score = topCornersPlaced(applyMoves(r.cube, seq));
            if (score > bestScore) {
                bestScore = score;
                best = seq;
            }
        }
        r.do(best);
    }
    if (topCornersPlaced(r.cube) < 4) throw new Error("corners did not get placed");
}

// ---------- stage 7: twist the yellow corners ----------
function solveCornerTwist(r: Run) {
    for (let i = 0; i < 4 && !STAGE_CHECKS.solved(r.cube); i++) {
        for (let k = 0; k < 6 && cornerAt(r.cube, ["U", "F", "R"]).colours[0] !== "U"; k++) r.do(ALG.cornerTwist);
        if (STAGE_CHECKS.solved(r.cube)) break;
        r.do("U");
    }
    if (!STAGE_CHECKS.solved(r.cube)) alignU(r, STAGE_CHECKS.solved);
}

const STAGE_SOLVERS: Array<[StageName, (r: Run) => void]> = [
    ["cross", solveCross],
    ["firstLayer", solveFirstLayerCorners],
    ["twoLayers", solveMiddle],
    ["yellowCross", solveYellowCross],
    ["yellowEdges", solveYellowEdges],
    ["cornersPlaced", solveCornersPlaced],
    ["solved", solveCornerTwist],
];

/**
 * The solver's moves, one entry per stage, from the cube as it is now.
 * Stages that are already finished give empty entries. Pass `upTo` to stop after a stage.
 * If the cube was turned as a whole, the first entry ("orient") turns it back so white is down and green in front.
 */
export function solveSteps(cube: Cube, upTo: StageName = "solved"): SolveStep[] {
    const steps: SolveStep[] = [];
    const rot = orientation(cube);
    const r = new Run(cube);
    r.do(rot);
    steps.push({ stage: "orient", moves: [...rot] });
    const last = STAGE_ORDER.indexOf(upTo);
    for (const [stage, fn] of STAGE_SOLVERS) {
        if (STAGE_ORDER.indexOf(stage) > last) break;
        const before = r.moves.length;
        fn(r);
        if (!STAGE_CHECKS[stage](r.cube)) throw new Error(`solver: stage ${stage} check failed`);
        steps.push({ stage, moves: tidyMoves(r.moves.slice(before)) });
    }
    return steps;
}
export const solveMoves = (cube: Cube, upTo: StageName = "solved"): string[] => solveSteps(cube, upTo).flatMap((s) => s.moves);

/** Merges neighbouring moves on the same face (R R becomes R2, R R' disappears). Does not change what the moves do. */
export function tidyMoves(moves: readonly string[]): string[] {
    const out: Array<{ letter: string; turns: number }> = [];
    for (const m of parseSeq(moves)) {
        const letter = m[0];
        const t = m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1;
        const top = out[out.length - 1];
        if (top && top.letter === letter && "UDLRFB".includes(letter)) {
            top.turns = (top.turns + t) % 4;
            if (top.turns === 0) out.pop();
        } else out.push({ letter, turns: t });
    }
    return out.map((o) => o.letter + ["", "", "2", "'"][o.turns]);
}
export { invertSeq };
