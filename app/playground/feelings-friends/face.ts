// The face maker: five sliders make a face, and the closest feeling gets named.
import { FEELINGS, type FaceShape, type FeelingId } from "./data";

export const NEUTRAL_FACE: FaceShape = { tilt: 0, brow: 0, eye: 0.6, smile: 0, open: 0 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function clampFace(f: FaceShape): FaceShape {
    return { tilt: clamp(f.tilt, -1, 1), brow: clamp(f.brow, -1, 1), eye: clamp(f.eye, 0, 1), smile: clamp(f.smile, -1, 1), open: clamp(f.open, 0, 1) };
}

/** Every slider on the same -1..1 scale, so no slider counts more than another. */
function vector(f: FaceShape): number[] {
    return [f.tilt, f.brow, f.eye * 2 - 1, f.smile, f.open * 2 - 1];
}

export function faceDistance(a: FaceShape, b: FaceShape): number {
    const x = vector(a);
    const y = vector(b);
    let sum = 0;
    for (let i = 0; i < x.length; i++) sum += (x[i] - y[i]) ** 2;
    return Math.sqrt(sum);
}

export type Match = { id: FeelingId; distance: number; second: FeelingId; margin: number };

/** The closest feeling, and how far ahead of the second closest it is. */
export function classify(face: FaceShape): Match {
    const f = clampFace(face);
    const ranked = FEELINGS.map((x) => ({ id: x.id, d: faceDistance(f, x.face) })).sort((a, b) => a.d - b.d);
    return { id: ranked[0].id, distance: ranked[0].d, second: ranked[1].id, margin: ranked[1].d - ranked[0].d };
}
