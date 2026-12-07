// Cube Coach engine: a 3x3 cube as 54 stickers, with every turn, stage checks and a seeded scrambler.
//
// Sticker letters name the HOME face of the colour on a standard cube:
//   U = yellow, D = white, F = green, B = blue, R = orange, L = red.
// (White is opposite yellow, green opposite blue, orange opposite red.)
// A solved cube has every face filled with its own letter. The first layer is built on the white (D) side.
//
// Layout: faces in the order U R F D L B, 9 stickers each, read like a book when you look straight at the face
// (U with the F side at the bottom, D with the F side at the top, side faces with U at the top).
// Space: x to the right (R), y up (U), z towards you (F). Cubies sit at -1, 0, 1 on every axis.

export type Face = "U" | "R" | "F" | "D" | "L" | "B";
export type Cube = readonly Face[];
export type Vec = readonly [number, number, number];

export const FACES: readonly Face[] = ["U", "R", "F", "D", "L", "B"];
export const FACE_COLOUR: Record<Face, string> = { U: "yellow", D: "white", F: "green", B: "blue", R: "orange", L: "red" };
export const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", F: "B", B: "F", R: "L", L: "R" };
const FACE_NORMAL: Record<Face, Vec> = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };
/** The face on your right when you look at a side face (turning the whole cube with y moves F to the left of R). */
export const RIGHT_OF: Record<string, Face> = { F: "R", R: "B", B: "L", L: "F" };
export const LEFT_OF: Record<string, Face> = { R: "F", B: "R", L: "B", F: "L" };

export type Sticker = { pos: Vec; normal: Vec; face: Face; row: number; col: number };

function stickerAt(face: Face, row: number, col: number): Sticker {
    let pos: Vec;
    switch (face) {
        case "U":
            pos = [col - 1, 1, row - 1];
            break;
        case "D":
            pos = [col - 1, -1, 1 - row];
            break;
        case "F":
            pos = [col - 1, 1 - row, 1];
            break;
        case "B":
            pos = [1 - col, 1 - row, -1];
            break;
        case "R":
            pos = [1, 1 - row, 1 - col];
            break;
        default:
            pos = [-1, 1 - row, col - 1];
    }
    return { pos, normal: FACE_NORMAL[face], face, row, col };
}

export const STICKERS: readonly Sticker[] = FACES.flatMap((f) => Array.from({ length: 9 }, (_, i) => stickerAt(f, Math.floor(i / 3), i % 3)));
export const faceStart = (f: Face) => FACES.indexOf(f) * 9;
export const centreIndex = (f: Face) => faceStart(f) + 4;

const same = (a: Vec, b: Vec) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
/** Index of the sticker at a cubie position with a given normal, or -1. */
export function stickerIndex(pos: Vec, normal: Vec): number {
    return STICKERS.findIndex((s) => same(s.pos, pos) && same(s.normal, normal));
}
export const faceOf = (normal: Vec): Face => FACES.find((f) => same(FACE_NORMAL[f], normal)) as Face;
export const normalOf = (f: Face): Vec => FACE_NORMAL[f];

// ---------- moves ----------
// Every turn is a quarter turn about an axis, described the same way as the clockwise turn of a positive face:
// about +y: (x,z) -> (-z,x), about +x: (y,z) -> (z,-y), about +z: (x,y) -> (y,-x).
// D, L and B turn the other way round (looking at their own face), so they use a negative angle.
export type Axis = 0 | 1 | 2;
export type MoveInfo = { axis: Axis; layer: number | null; quarter: 1 | -1 };
const BASE: Record<string, MoveInfo> = {
    U: { axis: 1, layer: 1, quarter: 1 },
    D: { axis: 1, layer: -1, quarter: -1 },
    R: { axis: 0, layer: 1, quarter: 1 },
    L: { axis: 0, layer: -1, quarter: -1 },
    F: { axis: 2, layer: 1, quarter: 1 },
    B: { axis: 2, layer: -1, quarter: -1 },
    M: { axis: 0, layer: 0, quarter: -1 },
    E: { axis: 1, layer: 0, quarter: -1 },
    S: { axis: 2, layer: 0, quarter: 1 },
    x: { axis: 0, layer: null, quarter: 1 },
    y: { axis: 1, layer: null, quarter: 1 },
    z: { axis: 2, layer: null, quarter: 1 },
};
export const MOVE_LETTERS = Object.keys(BASE);

export type ParsedMove = { letter: string; turns: 1 | 2 | 3 };
const MOVE_RE = /^([UDLRFBMESxyz])(2'?|'|)$/;
export function parseMove(m: string): ParsedMove | null {
    const g = MOVE_RE.exec(m);
    if (!g) return null;
    return { letter: g[1], turns: g[2] === "" ? 1 : g[2] === "'" ? 3 : 2 };
}
export const isMove = (m: string) => parseMove(m) !== null;

/** Splits "R U R' U'" (extra spaces, brackets and a leading "x3"-style repeat are not supported) into moves. */
export function parseSeq(s: string | readonly string[]): string[] {
    const list = typeof s === "string" ? s.replace(/[()]/g, " ").split(/\s+/).filter(Boolean) : [...s];
    for (const m of list) if (!isMove(m)) throw new Error(`Unknown move "${m}"`);
    return list.map((m) => {
        const p = parseMove(m) as ParsedMove;
        return p.turns === 1 ? p.letter : p.turns === 2 ? `${p.letter}2` : `${p.letter}'`;
    });
}

/** Geometry of a move for drawing: axis, which cubies move, and the signed angle (in degrees) of the whole move. */
export function moveGeometry(m: string): { axis: Axis; layer: number | null; degrees: number } {
    const p = parseMove(m);
    if (!p) throw new Error(`Unknown move "${m}"`);
    const b = BASE[p.letter];
    const signedQuarters = p.turns === 3 ? -1 : p.turns;
    return { axis: b.axis, layer: b.layer, degrees: 90 * b.quarter * signedQuarters };
}

/** Rotates a point about an axis. Positive angles follow the clockwise turn of U, R and F. */
export function rotatePoint(p: readonly [number, number, number], axis: Axis, degrees: number): [number, number, number] {
    const a = (degrees * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const [x, y, z] = p;
    if (axis === 1) return [x * c - z * s, y, x * s + z * c];
    if (axis === 0) return [x, y * c + z * s, -y * s + z * c];
    return [x * c + y * s, -x * s + y * c, z];
}

const roundVec = (v: readonly [number, number, number]): Vec => [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];

// permutation tables: next[j] = prev[PERM[letter][j]]
const PERM: Record<string, number[]> = {};
for (const letter of MOVE_LETTERS) {
    const b = BASE[letter];
    const perm = STICKERS.map((_, i) => i);
    STICKERS.forEach((s, i) => {
        if (b.layer !== null && s.pos[b.axis] !== b.layer) return;
        const deg = 90 * b.quarter;
        const j = stickerIndex(roundVec(rotatePoint(s.pos, b.axis, deg)), roundVec(rotatePoint(s.normal, b.axis, deg)));
        perm[j] = i;
    });
    PERM[letter] = perm;
}

export const SOLVED: Cube = FACES.flatMap((f) => Array<Face>(9).fill(f));
export const solvedCube = (): Face[] => [...SOLVED];

export function applyMove(cube: Cube, move: string): Face[] {
    const p = parseMove(move);
    if (!p) throw new Error(`Unknown move "${move}"`);
    let cur: Cube = cube;
    for (let k = 0; k < p.turns; k++) {
        const perm = PERM[p.letter];
        cur = perm.map((from) => cur[from]);
    }
    return [...cur];
}
export function applyMoves(cube: Cube, moves: string | readonly string[]): Face[] {
    let cur: Face[] = [...cube];
    for (const m of parseSeq(moves)) cur = applyMove(cur, m);
    return cur;
}
export const invertMove = (m: string): string => {
    const p = parseMove(m);
    if (!p) throw new Error(`Unknown move "${m}"`);
    return p.turns === 1 ? `${p.letter}'` : p.turns === 2 ? `${p.letter}2` : p.letter;
};
export const invertSeq = (s: string | readonly string[]): string[] => parseSeq(s).reverse().map(invertMove);
export const seqToString = (s: readonly string[]) => s.join(" ");
export const repeatSeq = (s: string, n: number): string[] => Array.from({ length: n }, () => parseSeq(s)).flat();
/** Mirror-free relabelling: turn the whole algorithm as if you held the cube after y moves (F becomes R, and so on). */
export function relabelY(s: string | readonly string[], quarterTurns: number): string[] {
    const map: Record<string, string> = { F: "R", R: "B", B: "L", L: "F", U: "U", D: "D", E: "E", y: "y" };
    let cur = parseSeq(s);
    for (let k = 0; k < ((quarterTurns % 4) + 4) % 4; k++) {
        cur = cur.map((m) => {
            const p = parseMove(m) as ParsedMove;
            if (p.letter === "M" || p.letter === "S" || p.letter === "x" || p.letter === "z") throw new Error("relabelY does not support M, S, x, z");
            return map[p.letter] + (p.turns === 1 ? "" : p.turns === 2 ? "2" : "'");
        });
    }
    return cur;
}

export const isSolved = (cube: Cube) => FACES.every((f) => cube.slice(faceStart(f), faceStart(f) + 9).every((c) => c === cube[centreIndex(f)]));
export const cubesEqual = (a: Cube, b: Cube) => a.every((c, i) => c === b[i]);
export const countColours = (cube: Cube): Record<Face, number> => {
    const n: Record<Face, number> = { U: 0, R: 0, F: 0, D: 0, L: 0, B: 0 };
    for (const c of cube) n[c]++;
    return n;
};

// ---------- whole-cube orientation ----------
// The stage checks want white (D) at the bottom and green (F) in front. If you turned the whole cube with x, y or z,
// `orientation(cube)` finds the rotations that bring it back, so the checks keep working.
const ROT_MOVES = ["x", "x'", "x2", "y", "y'", "y2", "z", "z'", "z2"];
const centreKey = (c: Cube) => FACES.map((f) => c[centreIndex(f)]).join("");
const ORIENT: Map<string, string[]> = (() => {
    const map = new Map<string, string[]>();
    let frontier: Array<{ cube: Cube; seq: string[] }> = [{ cube: SOLVED, seq: [] }];
    map.set(centreKey(SOLVED), []);
    while (frontier.length) {
        const next: typeof frontier = [];
        for (const { cube, seq } of frontier)
            for (const r of ROT_MOVES) {
                const c = applyMove(cube, r);
                const k = centreKey(c);
                if (map.has(k)) continue;
                const s = [...seq, r];
                // we stored the way to GET to this key from the home key; the way back is the inverse
                map.set(k, invertSeq(s));
                next.push({ cube: c, seq: s });
            }
        frontier = next;
    }
    return map;
})();
/** The whole-cube rotations that put white at the bottom and green in front (empty when it already is). */
export function orientation(cube: Cube): string[] {
    return ORIENT.get(centreKey(cube)) ?? [];
}
export const oriented = (cube: Cube): Face[] => applyMoves(cube, orientation(cube));

// ---------- pieces ----------
const at = (cube: Cube, pos: Vec, face: Face) => cube[stickerIndex(pos, normalOf(face))];
const EDGE_FACES: Array<[Face, Face]> = [
    ["U", "F"],
    ["U", "R"],
    ["U", "B"],
    ["U", "L"],
    ["D", "F"],
    ["D", "R"],
    ["D", "B"],
    ["D", "L"],
    ["F", "R"],
    ["R", "B"],
    ["B", "L"],
    ["L", "F"],
];
const CORNER_FACES: Array<[Face, Face, Face]> = [
    ["U", "F", "R"],
    ["U", "R", "B"],
    ["U", "B", "L"],
    ["U", "L", "F"],
    ["D", "F", "R"],
    ["D", "R", "B"],
    ["D", "B", "L"],
    ["D", "L", "F"],
];
const addV = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Cubie position of a piece named by the faces it touches, such as ["U","F"] for the front-top edge. */
export const piecePos = (faces: readonly Face[]): Vec => faces.reduce<Vec>((p, f) => addV(p, normalOf(f)), [0, 0, 0]);

export type EdgePlace = { faces: [Face, Face]; colours: [Face, Face] };
export type CornerPlace = { faces: [Face, Face, Face]; colours: [Face, Face, Face] };
export const edgeAt = (cube: Cube, faces: [Face, Face]): EdgePlace => {
    const pos = piecePos(faces);
    return { faces, colours: [at(cube, pos, faces[0]), at(cube, pos, faces[1])] };
};
export const cornerAt = (cube: Cube, faces: [Face, Face, Face]): CornerPlace => {
    const pos = piecePos(faces);
    return { faces, colours: [at(cube, pos, faces[0]), at(cube, pos, faces[1]), at(cube, pos, faces[2])] };
};
export const allEdges = (cube: Cube): EdgePlace[] => EDGE_FACES.map((f) => edgeAt(cube, f));
export const allCorners = (cube: Cube): CornerPlace[] => CORNER_FACES.map((f) => cornerAt(cube, f));
export const EDGE_SLOTS = EDGE_FACES;
export const CORNER_SLOTS = CORNER_FACES;

// ---------- stage checks ----------
// Every check works on the cube as you hold it now: it first turns the whole cube so white is down and green in front.
export type StageName = "cross" | "firstLayer" | "twoLayers" | "yellowCross" | "yellowEdges" | "cornersPlaced" | "solved";
export const STAGE_ORDER: readonly StageName[] = ["cross", "firstLayer", "twoLayers", "yellowCross", "yellowEdges", "cornersPlaced", "solved"];

const SIDES: readonly Face[] = ["F", "R", "B", "L"];

/** Counts bottom cross edges that are home: white down and the side colour matching its centre. */
export function crossEdgesDone(cube: Cube): number {
    const c = oriented(cube);
    return SIDES.filter((s) => edgeAt(c, ["D", s]).colours[0] === "D" && edgeAt(c, ["D", s]).colours[1] === s).length;
}
export function firstLayerCornersDone(cube: Cube): number {
    const c = oriented(cube);
    return SIDES.filter((s) => {
        const r = RIGHT_OF[s];
        const p = cornerAt(c, ["D", s, r]);
        return p.colours[0] === "D" && p.colours[1] === s && p.colours[2] === r;
    }).length;
}
export function middleEdgesDone(cube: Cube): number {
    const c = oriented(cube);
    return SIDES.filter((s) => {
        const r = RIGHT_OF[s];
        const p = edgeAt(c, [s, r]);
        return p.colours[0] === s && p.colours[1] === r;
    }).length;
}
export const isCrossSolved = (cube: Cube) => crossEdgesDone(cube) === 4;
export const isFirstLayerSolved = (cube: Cube) => isCrossSolved(cube) && firstLayerCornersDone(cube) === 4;
export const isTwoLayersSolved = (cube: Cube) => isFirstLayerSolved(cube) && middleEdgesDone(cube) === 4;
/** Yellow stickers facing up on the four top edges. */
export function yellowEdgesUp(cube: Cube): number {
    const c = oriented(cube);
    return SIDES.filter((s) => edgeAt(c, ["U", s]).colours[0] === "U").length;
}
export const isYellowCross = (cube: Cube) => isTwoLayersSolved(cube) && yellowEdgesUp(cube) === 4;
/** Top edges whose side colour matches the centre below it. */
export function topEdgesMatching(cube: Cube): number {
    const c = oriented(cube);
    return SIDES.filter((s) => edgeAt(c, ["U", s]).colours[1] === s).length;
}
export const isYellowEdgesMatched = (cube: Cube) => isYellowCross(cube) && topEdgesMatching(cube) === 4;
/** Top corners sitting in the right spot (they may still be twisted). */
export function topCornersPlaced(cube: Cube): number {
    const c = oriented(cube);
    return SIDES.filter((s) => {
        const r = RIGHT_OF[s];
        const p = cornerAt(c, ["U", s, r]);
        return [...p.colours].sort().join("") === ["U", s, r].sort().join("");
    }).length;
}
export const isCornersPlaced = (cube: Cube) => isYellowEdgesMatched(cube) && topCornersPlaced(cube) === 4;

export const STAGE_CHECKS: Record<StageName, (cube: Cube) => boolean> = {
    cross: isCrossSolved,
    firstLayer: isFirstLayerSolved,
    twoLayers: isTwoLayersSolved,
    yellowCross: isYellowCross,
    yellowEdges: isYellowEdgesMatched,
    cornersPlaced: isCornersPlaced,
    solved: isSolved,
};
/** The first stage that is not finished yet, or "solved" when nothing is left. A rotated cube counts as the same cube. */
export function currentStage(cube: Cube): StageName {
    return STAGE_ORDER.find((s) => s !== "solved" && !STAGE_CHECKS[s](cube)) ?? "solved";
}

// ---------- random numbers and scrambles ----------
export function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const AXIS_OF: Record<string, number> = { U: 1, D: 1, R: 0, L: 0, F: 2, B: 2 };
/** A random-move scramble in the style of the official WCA scramblers: no face twice in a row, no R L R. */
export function scrambleMoves(seed: number, length = 20): string[] {
    const rnd = mulberry32(seed);
    const faces = ["U", "D", "R", "L", "F", "B"];
    const out: string[] = [];
    while (out.length < length) {
        const f = faces[Math.floor(rnd() * 6)];
        const last = out[out.length - 1]?.[0];
        const before = out[out.length - 2]?.[0];
        if (f === last) continue;
        if (last && before && AXIS_OF[last] === AXIS_OF[before] && AXIS_OF[f] === AXIS_OF[last]) continue;
        out.push(f + ["", "'", "2"][Math.floor(rnd() * 3)]);
    }
    return out;
}
export const scrambledCube = (seed: number, length = 20): Face[] => applyMoves(solvedCube(), scrambleMoves(seed, length));

// ---------- validity (for tests and sanity) ----------
const isUD = (f: Face) => f === "U" || f === "D";
const isFB = (f: Face) => f === "F" || f === "B";
const parityOf = (perm: number[]) => {
    let swaps = 0;
    const seen = Array<boolean>(perm.length).fill(false);
    for (let i = 0; i < perm.length; i++) {
        if (seen[i]) continue;
        let len = 0;
        for (let j = i; !seen[j]; j = perm[j]) {
            seen[j] = true;
            len++;
        }
        swaps += len - 1;
    }
    return swaps % 2;
};
/** Piece permutations, corner twists and edge flips of a cube that has its centres home (face turns only). */
export function pieceState(cube: Cube) {
    const key = (cols: readonly Face[]) => [...cols].sort().join("");
    const corners = allCorners(cube);
    const edges = allEdges(cube);
    const cornerHome = CORNER_SLOTS.map(key);
    const edgeHome = EDGE_SLOTS.map(key);
    const cp = corners.map((p) => cornerHome.indexOf(key(p.colours)));
    const ep = edges.map((p) => edgeHome.indexOf(key(p.colours)));
    // twist: where the yellow/white sticker sits, counted the same way round for every corner
    const twist = corners.reduce((sum, p) => {
        const k = p.colours.findIndex(isUD);
        const bottom = p.faces[0] === "D";
        return sum + (bottom ? [0, 2, 1][k] : k);
    }, 0);
    // flip: a piece's reference sticker is its yellow/white one, or its green/blue one for middle pieces
    const flip = edges.reduce((sum, p) => {
        const slotRef: Face = isUD(p.faces[0]) ? p.faces[0] : isUD(p.faces[1]) ? p.faces[1] : isFB(p.faces[0]) ? p.faces[0] : p.faces[1];
        const refColourTest = p.colours.some(isUD) ? isUD : isFB;
        return sum + (refColourTest(p.colours[p.faces.indexOf(slotRef)]) ? 0 : 1);
    }, 0);
    return { cp, ep, twist, flip };
}
/** A cube made with face turns satisfies: right sticker counts, every piece present, twist sum 0 (mod 3), flip sum 0 (mod 2), equal swap parity. */
export function isReachable(cube: Cube): boolean {
    const counts = countColours(cube);
    if (FACES.some((f) => counts[f] !== 9 || cube[centreIndex(f)] !== f)) return false;
    const { cp, ep, twist, flip } = pieceState(cube);
    if (cp.includes(-1) || ep.includes(-1) || new Set(cp).size !== 8 || new Set(ep).size !== 12) return false;
    return twist % 3 === 0 && flip % 2 === 0 && parityOf(cp) === parityOf(ep);
}
