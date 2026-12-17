import type { P3 } from "./geometry";
import { followBack, halfKnots, openCurve, stage, trefoil } from "./diagrams-loops";

const extend = (pts: P3[], len: number): P3[] => {
    const a = pts[pts.length - 2];
    const b = pts[pts.length - 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [...pts, [b[0] + ((b[0] - a[0]) / l) * len, b[1] + ((b[1] - a[1]) / l) * len, 0]];
};

/** Sheet bend: the blue rope makes a hole, the red bight comes up through it, around the blue standing part and back down. Same shape as a bowline, in two ropes. */
export function sheetBend(): { blue: P3[]; red: P3[] } {
    const blue = stage([[0, 3.9, 0], [0, 2.4, 0], [0, 1.4, 0], [0, 0.8, 0], [0, -0.2, 0], [-0.4, -1.4, 0], [-1.3, -1.95, 0], [-2.1, -1.1, 0], [-1.8, 0.1, 0], [-0.9, 0.55, 0.4], [0.3, 0.85, 1], [1.4, 0.95, 0.3], [2.4, 1.0, 0], [3.2, 1.0, 0]], 160, 150, 55, 38);
    const red = stage([
        [-1.0, -3.9, 0], [-1.0, -2.6, 0], [-1.0, -1.8, -1], [-1.0, -0.8, 0.6], [-1.0, 0.1, 1], [-1.0, 0.8, 0.7], [-0.6, 1.3, 0], [0, 1.8, -1], [0.6, 1.9, -1], [1.1, 2.3, -0.5],
        [1.0, 2.9, 0.8], [0.5, 3.2, 1.6], [-0.1, 3.0, 1.6], [-0.55, 2.5, 1.6], [-0.5, 1.5, 1.6], [-0.5, 0.5, 1.6], [-0.5, -0.5, 0.4], [-0.5, -1.5, -1], [-0.5, -2.6, 0], [-0.5, -3.9, 0],
    ], 160, 150, 55, 38);
    return { blue, red };
}

/** Slip knot: an overhand knot whose last tuck is a bight, so a pull on the end undoes it. */
export function slipKnot(): P3[] {
    const base = openCurve(trefoil, 16, 0.9, 200, 150, 38, 1, 30);
    // the last crossing happens near the end: double the rope from there
    const cut = base.length - 5;
    const head = base.slice(0, cut);
    const tail = base.slice(cut, base.length - 1);
    const doubled = followBack(tail, 18, 22);
    return extend(head.concat(doubled), 50);
}

/** Shoelace bow: a reef (or granny) knot where both ends are tucked as bights, making two loops. */
export function bow(granny: boolean): { a: P3[]; b: P3[] } {
    const h = halfKnots(granny);
    // blue working end runs from its bend (index 8) to the end; red from index 9 to the end
    const dbl = (pts: P3[], from: number, side: number) => extend(pts.slice(0, from).concat(followBack(pts.slice(from, pts.length - 1), 24 * side, 46, -1, 0.5)), 40);
    return { a: dbl(h.a, 12, 1), b: dbl(h.b, 11, -1) };
}

/** Timber hitch: around the log, around the standing part, then the end twists around its own turn three times. */
export function timber(): P3[] {
    const twists: number[][] = [];
    for (let i = 0; i < 3; i++) {
        const x = 2.0 - i * 0.42;
        twists.push([x, 0.25, 2], [x - 0.12, 0.62, 0], [x - 0.24, 0.25, -2], [x - 0.3, -0.12, 0]);
    }
    return stage([
        [4.4, 1.0, 0], [3.5, 1.0, 0], [2.8, 1.0, 0], [1.6, 1.0, 0], [0.7, 1.0, 0], [0.3, 0.98, -1], [-0.3, 0.9, -1], [-0.62, 0.62, 0], [-0.3, 0.32, 1], [0.3, 0.25, 1], [1.0, 0.25, 0], [1.8, 0.25, 0], [2.4, 0.25, 0],
        [2.8, 0.5, 0], [2.95, 1.0, -1], [2.8, 1.45, 0], [2.5, 1.3, 0], [2.4, 1.0, 1], [2.3, 0.62, 0], ...twists, [0.65, 0.0, 0], [0.55, -0.25, 0],
    ], 110, 160, 70, 70);
}

/** Cleat hitch (seen from above): a turn round the base, a figure-eight over the horns, then a locking hitch. */
export function cleat(): P3[] {
    return stage([
        [-3.2, -1.8, 0], [-2.0, -1.2, 0], [-0.5, -0.7, -0.5], [0.9, -0.55, -0.5], [1.4, -0.3, -1], [1.45, 0.1, -1], [1.2, 0.55, -0.5], [0.0, 0.62, -0.5], [-1.2, 0.55, -0.5], [-1.45, 0.1, -1], [-1.4, -0.3, -1], [-1.2, -0.6, -0.5],
        [-0.6, -0.3, 1], [0, 0, 1], [0.6, 0.3, 1], [1.2, 0.62, 0], [1.55, 0.3, -1], [1.55, -0.2, -1], [1.25, -0.62, 0],
        [0.6, -0.32, 2], [0, 0, 2], [-0.6, 0.32, 2], [-1.25, 0.66, 0], [-1.62, 0.25, -1], [-1.6, -0.25, -1], [-1.3, -0.66, 0], [-0.55, -0.3, 1.5], [0.6, -0.25, 1.5], [1.3, -0.25, 0.5], [2.0, -0.45, 0], [2.6, -0.7, 0],
    ], 200, 150, 60, 70);
}
export const cleatParts = (): P3[][] => [
    stage([[-1.7, 0, 0], [1.7, 0, 0]], 200, 150, 60, 70),
];

/** Double fisherman's: each end wraps twice round both ropes, back towards its own standing part, then tucks back through the wraps. */
export function fisherman(): { blue: P3[]; red: P3[] } {
    const half: number[][] = [
        [-4.3, 0.2, 0], [-3, 0.2, 0], [-1.5, 0.2, 0], [0, 0.2, 0], [1.2, 0.2, 0], [2.6, 0.2, 0], [3.25, 0.2, 0], [3.5, 0.0, -1], [3.35, -0.25, -1], [3.05, -0.5, 0],
        [2.85, -0.2, 1], [2.7, 0.2, 1], [2.55, 0.5, 0], [2.42, 0.2, -1], [2.3, -0.2, -1], [2.15, -0.5, 0],
        [2.0, -0.2, 1], [1.85, 0.2, 1], [1.7, 0.5, 0], [1.57, 0.2, -1], [1.45, -0.2, -1], [1.3, -0.5, 0],
        [1.1, -0.2, 0.5], [1.2, 0, 0.5], [1.75, 0, 0.5], [2.4, 0, 0.5], [3.1, 0, 0.5], [3.6, 0, 0.5], [4.0, 0.05, 0], [4.3, 0.1, 0],
    ];
    const blue = stage(half, 200, 150, 44, 80);
    const red = stage(half.map(([x, y, z]) => [-x, -y, z]), 200, 150, 44, 80);
    return { blue, red };
}
