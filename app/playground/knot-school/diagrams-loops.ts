import type { P3 } from "./geometry";

/** Convert hand-made points (x right, y up, in grid units) to stage points. */
export const stage = (list: number[][], ox = 170, oy = 150, kx = 55, ky = 38): P3[] => list.map(([x, y, z]) => [ox + kx * x, oy - ky * y, z] as P3);

const head = [
    [0, 3.9, 0], [0, 2.4, 0], [0, 1.4, 0], [0, 0.8, 0], [0, -0.2, 0], [-0.4, -1.4, 0], [-1.3, -1.95, 0], [-2.1, -1.1, 0], [-1.8, 0.1, 0], [-0.9, 0.55, 0.4],
    [0.3, 0.85, 1], [1.4, 0.9, 0.5], [2.0, 0.2, 0], [2.4, -1.2, 0], [1.8, -2.6, 0], [0.4, -3.1, 0], [-0.7, -2.8, -0.6],
];
/** The hole is a small loop in the standing part. The end comes up through it, around the standing part and back down. */
export const bowlinePts = (): P3[] =>
    stage([
        ...head,
        [-1.0, -1.8, -1], [-1.0, -0.8, 0.6], [-1.0, 0.1, 1], [-1.0, 0.8, 0.7], [-0.6, 1.3, 0], [0, 1.8, -1], [0.6, 1.9, -1], [1.1, 2.3, -0.5],
        [1.0, 2.9, 0.8], [0.5, 3.2, 1.6], [-0.1, 3.0, 1.6], [-0.55, 2.5, 1.6], [-0.5, 1.5, 1.6], [-0.5, 0.5, 1.6], [-0.5, -0.5, 0.4], [-0.5, -1.5, -1], [-0.5, -2.3, -1],
    ]);
/** The wrong way round: the end wraps the other way, so the tail ends up outside the eye. */
export const cowboyPts = (): P3[] =>
    stage([
        ...head,
        [-1.0, -1.8, -1], [-1.0, -0.8, 0.6], [-1.0, 0.1, 1], [-1.0, 0.8, 1.2], [-0.6, 1.3, 1.6], [0, 1.8, 1.6], [0.6, 1.9, 1.6], [1.1, 2.3, 0.4],
        [1.0, 2.9, -0.8], [0.5, 3.2, -1.6], [-0.1, 3.0, -1.6], [-0.9, 2.5, -1.6], [-1.6, 1.5, -1.6], [-1.6, 0.5, -1.6], [-1.6, -0.5, 0.4], [-1.6, -1.6, 1], [-1.6, -2.3, 1],
    ]);

/** Cut a closed curve open and pull the two ends out in a straight line. */
export function openCurve(f: (t: number) => P3, n: number, t0: number, cx: number, cy: number, sc: number, gap: number, ext: number, zs = 1): P3[] {
    const pts: P3[] = [];
    for (let k = 0; k <= n; k++) {
        const p = f(t0 + (k * 2 * Math.PI) / n);
        pts.push([cx + p[0] * sc, cy + p[1] * sc, p[2] * zs]);
    }
    const inner = pts.slice(gap, pts.length - gap);
    const a = inner[0];
    const b = inner[1];
    const y = inner[inner.length - 1];
    const x = inner[inner.length - 2];
    const norm = (dx: number, dy: number): [number, number] => {
        const l = Math.hypot(dx, dy) || 1;
        return [dx / l, dy / l];
    };
    const [sx, sy] = norm(a[0] - b[0], a[1] - b[1]);
    const [ex, ey] = norm(y[0] - x[0], y[1] - x[1]);
    return [[a[0] + sx * ext * 2, a[1] + sy * ext * 2, 0], [a[0] + sx * ext, a[1] + sy * ext, 0], ...inner, [y[0] + ex * ext, y[1] + ey * ext, 0], [y[0] + ex * ext * 2, y[1] + ey * ext * 2, 0]];
}

export const trefoil = (t: number): P3 => [Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t), -Math.sin(3 * t)];
export const fig8 = (t: number): P3 => [(2 + Math.cos(2 * t)) * Math.cos(3 * t), (2 + Math.cos(2 * t)) * Math.sin(3 * t), Math.sin(4 * t)];

export const overhandPts = openCurve(trefoil, 16, 0.9, 200, 150, 38, 1, 30);
export const fig8Pts = openCurve(fig8, 20, 0.2, 200, 150, 46, 1, 30);


const unit = (dx: number, dy: number): [number, number] => {
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
};

/** The rope runs along `fwd`, makes a U-turn and comes back beside itself along the same way (a follow-through). */
export function followBack(fwd: P3[], delta: number, turn = 14, swapAt = -1, zLift = 0): P3[] {
    const n = fwd.length;
    const nrm = (i: number): [number, number] => {
        const a = fwd[Math.max(0, i - 1)];
        const b = fwd[Math.min(n - 1, i + 1)];
        const [tx, ty] = unit(b[0] - a[0], b[1] - a[1]);
        return [-ty, tx];
    };
    const last = fwd[n - 1];
    const [tx, ty] = unit(last[0] - fwd[n - 2][0], last[1] - fwd[n - 2][1]);
    const [nx, ny] = nrm(n - 1);
    const out: P3[] = [...fwd];
    out.push([last[0] + tx * turn + (nx * delta) / 2, last[1] + ty * turn + (ny * delta) / 2, last[2]]);
    for (let i = n - 1; i >= 0; i--) {
        const [qx, qy] = nrm(i);
        // a badly dressed knot: from swapAt on, the second strand swaps to the other side of the first
        const side = swapAt >= 0 && i <= swapAt ? -1 : 1;
        const lift = (swapAt >= 0 && (i === swapAt + 1 || i === swapAt) ? 1.2 : 0) + zLift;
        out.push([fwd[i][0] + qx * delta * side, fwd[i][1] + qy * delta * side, fwd[i][2] + lift]);
    }
    return out;
}

/** Figure-eight loop: tie a figure-eight, then follow the same path back with the end. */
export const fig8LoopPts = (crossed = false): P3[] => followBack(openCurve(fig8, 20, 0.2, 180, 155, 44, 1, 32), 22, 14, crossed ? 12 : -1);

/** Alpine butterfly: a bight is twisted into two eyes, then folded down behind the legs and up through the first eye. */
export function butterfly(): { pts: P3[]; fixedFrom: number } {
    const left: number[][] = [[-0.5, -3.6, 0], [-0.5, -2.2, 0], [-0.5, -1.0, 0], [-0.35, 0.1, 0], [0, 0.75, 1], [0.5, 1.4, 0.4], [0.5, 2.0, 0], [0, 2.7, -1], [-0.3, 3.4, 0]];
    const q: number[][] = [[-0.95, 3.0, 0.5], [-1.15, 1.5, 0.5], [-1.15, -0.6, 0], [-0.8, -1.4, -1], [0, -1.5, -1.5], [0.2, -0.4, -1.5], [0.1, 0.9, -1.2], [-0.05, 1.7, 1.2], [-0.2, 2.6, 2], [-0.1, 3.7, 2]];
    const right: number[][] = [[0.3, 3.4, 0], [0, 2.7, 1], [-0.5, 2.0, 0], [-0.5, 1.4, 0], [0, 0.75, -1], [0.35, 0.1, 0], [0.5, -1.0, 0], [0.5, -2.2, 0], [0.5, -3.6, 0]];
    const a = stage(left, 200, 190, 50, 34);
    const b = followBack(stage(q, 200, 190, 50, 34), 19);
    const c = stage(right, 200, 190, 50, 34);
    return { pts: [...a, ...b, ...c], fixedFrom: a.length + b.length };
}

/**
 * Square knot (reef) and granny, drawn loose as two bights hooked into each other.
 * Reef: both parts of each rope pass the other bight on the same side. Granny: one goes over, one goes under.
 */
export function halfKnots(granny: boolean): { a: P3[]; b: P3[] } {
    const lo = granny ? -1 : 1;
    // red: standing part top right, bend on the left, working end bottom right
    const b = stage([
        [4.3, 1, 0], [3.2, 1, 0], [2.05, 1, -1], [1.5, 1, 0], [0.9, 1, 1], [0, 1, 1], [-0.9, 0.95, 1], [-1.45, 0.45, 1], [-1.6, 0, 1], [-1.45, -0.45, granny ? -1 : 1], [-0.9, -0.95, 0], [0, -1, lo], [0.9, -1, lo], [1.5, -1, 0], [2.05, -1, -lo], [3.2, -1, 0], [4.3, -1, 0],
    ], 200, 150, 44, 62);
    // blue: standing part top left, bend on the right, working end bottom left
    const a = stage([
        [-4.3, 0.45, 0], [-3, 0.45, 0], [-1.45, 0.45, 0], [-0.2, 0.45, 0], [0.55, 0.65, 0], [0.9, 1, 0], [1.3, 1.45, 0], [1.85, 1.4, 0], [2.05, 1, 0], [2.2, 0, 0], [2.05, -1, 0], [1.85, -1.4, 0], [1.3, -1.45, 0], [0.9, -1, 0], [0.55, -0.65, 0], [-0.2, -0.45, 0], [-1.45, -0.45, 0], [-3, -0.45, 0], [-4.3, -0.45, 0],
    ], 200, 150, 44, 62);
    return { a, b };
}
