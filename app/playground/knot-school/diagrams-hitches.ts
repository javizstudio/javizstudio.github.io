import type { P3 } from "./geometry";
import { stage } from "./diagrams-loops";

// Hitches are drawn from the front. Rope in front of a post has z > 0, behind it z < 0.
export const K = 72;
const S = (list: number[][], ox = 200, oy = 150) => stage(list, ox, oy, K, K);

export const postPts = (ox = 200): P3[] => S([[0, 2.3, 0], [0, -2.3, 0]], ox);

/**
 * The core of a clove hitch around an upright object at x = 0 (half width about 0.33).
 * Rope arrives from the left at the top, makes two turns, and leaves to the right at the bottom.
 * The second pass in front (the diagonal) lies over both ends. `endOver` makes the classic mistake: the end goes over it.
 */
export function cloveCore(endOver = false, zs = 1): number[][] {
    const e = endOver ? 3 : 0.6;
    return [
        [-0.9, 0.85, 0], [-0.4, 0.85, 1 * zs], [0.1, 0.85, 1 * zs], [0.42, 0.82, 0.5 * zs], [0.62, 0.7, 0], [0.55, 0.45, -1 * zs], [0, -0.2, -1 * zs], [-0.55, -0.9, -1 * zs], [-0.72, -1.15, 0],
        [-0.62, -1.32, 0], [-0.5, -1.0, 2 * zs], [-0.2, -0.35, 2 * zs], [0.15, 0.4, 2 * zs], [0.42, 0.95, 2 * zs], [0.62, 1.22, 0], [0.55, 1.36, -1.5 * zs], [0, 0.5, -1.5 * zs], [-0.6, -0.55, -1.5 * zs], [-0.78, -0.8, 0],
        [-0.72, -0.55, 0.5 * zs], [-0.33, -0.55, e * zs], [0.05, -0.6, 1 * zs], [0.42, -0.62, 0.5 * zs], [0.9, -0.62, 0],
    ];
}

/** Clove hitch on a post. */
export const clovePts = (endOver = false): P3[] => S([[-2.7, 0.85, 0], [-1.8, 0.85, 0], ...cloveCore(endOver), [1.8, -0.62, 0], [2.7, -0.62, 0]]);

/** One half hitch around the standing part (lying along y = sy), tied by an end that arrives from the left below it. */
export function halfHitch(x: number, sy: number, flip: boolean): number[][] {
    const f = flip ? -1 : 1;
    const k = 1.7;
    return [[-0.35, -0.45, 0], [0, 0, f], [-0.12, 0.38, 0], [-0.33, 0.4, 0], [-0.45, 0, -f], [-0.42, -0.25, 0], [-0.18, -0.32, f], [0.2, -0.45, 0]].map(([a, b, z]) => [x + a * k, sy + b * k, z]);
}

/**
 * Two half hitches: the rope goes around the post (`turns` times), then the end ties two half hitches around its own
 * standing part, both the same way round. The load pulls to the right. `wrongWay` ties the second one the other way (it slips).
 */
export function turnHitchPts(nTurns: number, wrongWay = false): P3[] {
    const y = 0.9;
    const turn = (i: number) => {
        const yy = y - 0.34 * i;
        return [[0.3, yy - 0.06, -1], [-0.3, yy - 0.12, -1], [-0.64, yy - 0.2, 0], [-0.3, yy - 0.28, 1], [0.3, yy - 0.34, 1]];
    };
    const last = y - 0.34 * nTurns;
    return S([
        [4.4, y, 0], [3.6, y, 0], [2.6, y, 0], [1.6, y, 0], [0.9, y, 0], [0.62, y - 0.02, 0], ...Array.from({ length: nTurns }, (_, i) => turn(i)).flat(), [0.65, last - 0.04, 0], [0.95, last - 0.12, 0],
        ...halfHitch(1.9, y, false), ...halfHitch(3.3, y, wrongWay), [3.95, y - 1.1, 0], [4.1, y - 1.6, 0],
    ], 70);
}

/** Taut-line hitch: around the post, two turns round the standing part inside the loop, then one half hitch outside them. */
export function tautLinePts(): P3[] {
    const y = 0.9;
    const wrap = (x: number) => [[x + 0.3, y - 0.5, 0], [x, y, 1], [x - 0.15, y + 0.5, 0], [x - 0.38, y + 0.45, 0], [x - 0.5, y, -1], [x - 0.55, y - 0.45, 0]];
    return S([
        [4.6, y, 0], [3.8, y, 0], [2.6, y, 0], [1.6, y, 0], [0.9, y, 0], [0.62, y - 0.02, 0], [0.3, y - 0.06, -1], [-0.3, y - 0.12, -1], [-0.64, y - 0.2, 0], [-0.3, y - 0.28, 1], [0.3, y - 0.34, 1],
        [0.8, -0.3, 0], [1.8, -0.55, 0], [2.7, -0.4, 0], [3.0, 0.1, 0], ...wrap(2.75), ...wrap(2.05), [1.6, 0.2, 0], [2.3, 0.05, 1], [3.0, -0.05, 0.4], [3.4, 0.1, 0], ...halfHitch(4.0, y, false), [4.3, y - 1.0, 0], [4.35, y - 1.6, 0],
    ], 70);
}

/** Trucker's hitch: a fixed loop in the standing part, the end goes round the hook, up through the loop, and back down. */
export function truckersPts(): P3[] {
    return stage([
        [0, 2.1, 0], [0, 1.5, 0], [0, 1.0, 0], [0.05, 0.55, 1], [0.55, 0.3, 0], [0.75, 0.6, 0], [0.5, 0.95, 0], [0.1, 0.85, 0], [-0.05, 0.55, -1], [-0.2, 0.0, 0], [-0.25, -0.8, 0], [-0.25, -1.6, 0],
        [-0.2, -2.0, 0.5], [0.25, -2.25, 1], [0.65, -2.0, 0.5], [0.7, -1.6, 0], [0.62, -0.8, 0], [0.6, 0.0, 0], [0.62, 0.3, -1], [0.62, 0.7, 1], [0.7, 1.2, 0], [1.05, 1.45, 0], [1.4, 1.1, 0], [1.4, 0.0, 0], [1.4, -1.0, 0], [1.4, -1.6, 0],
    ], 170, 150, 85, 62);
}
export const hookPts = (): P3[] => stage([[-0.8, -2.15, 0], [1.2, -2.15, 0]], 170, 150, 85, 62);
