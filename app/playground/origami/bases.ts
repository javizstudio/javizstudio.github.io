// The two collapses that the flat-fold model does not do by itself: preliminary base and waterbomb base.
// Both start from a creased 100 x 100 square and end as a stack of four layers.
// This is a pre-drawn keyframe step. Each piece of paper is moved by a real isometry
// (the four pieces are exactly the pieces the creases cut), so the result is the true flat base.
import type { Pt } from "./geometry";
import type { Layer, Morph, Paper } from "./paper";

const O: Pt = [50, 50];
const H = 50 / Math.SQRT2; // 35.36: half the diagonal of the base square (side 50)

/** Quarter squares, each listed clockwise from its paper corner, third point is the paper centre. */
const QUARTERS: Pt[][] = [
    [[0, 0], [50, 0], O, [0, 50]],
    [[100, 0], [100, 50], O, [50, 0]],
    [[100, 100], [50, 100], O, [100, 50]],
    [[0, 100], [0, 50], O, [50, 100]],
];

/** Corner triangles (the four sides of the diagonals), clockwise, third point is the centre. */
const TRIS: Pt[][] = [
    [[0, 0], [100, 0], O],
    [[100, 0], [100, 100], O],
    [[100, 100], [0, 100], O],
    [[0, 100], [0, 0], O],
];

export const PRELIM = { t: [50, 50 - H] as Pt, r: [50 + H, 50] as Pt, b: [50, 50 + H] as Pt, l: [50 - H, 50] as Pt };
export const WATERBOMB = { apex: [50, 25] as Pt, left: [0, 75] as Pt, right: [100, 75] as Pt };

function build(p: Paper, from: Pt[][], to: [Pt[], Pt[]][]): Morph {
    const f0 = p.layers[0].front;
    // stack from the bottom: quarter 3 (not flipped), 2 (flipped), 1 (not flipped), 0 (flipped, on top)
    const order = [3, 2, 1, 0];
    const fromL: Layer[] = order.map((i) => ({ poly: from[i], front: f0, creases: [] }));
    const toL: Layer[] = order.map((i) => {
        const flipped = i % 2 === 0;
        return { poly: to[i][flipped ? 1 : 0], front: flipped ? !f0 : f0, creases: [] };
    });
    return { from: fromL, to: toL };
}

/** Preliminary base (square base): the paper centre is the top point, the four corners are the bottom point. */
export function prelimMorph(p: Paper): Morph {
    const { t, r, b, l } = PRELIM;
    return build(p, QUARTERS, QUARTERS.map(() => [[b, l, t, r], [b, r, t, l]]));
}

/** Waterbomb base: the paper centre is the top point, the four paper edges lie along the bottom. */
export function waterbombMorph(p: Paper): Morph {
    const { apex, left, right } = WATERBOMB;
    return build(p, TRIS, TRIS.map(() => [[right, left, apex], [left, right, apex]]));
}
