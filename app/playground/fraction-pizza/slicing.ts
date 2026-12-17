// The cutting model. A pizza is cut by straight cuts from the middle to the edge ("rays").
// Angles are in degrees, measured clockwise from the top. Parts are fair only when every slice is the same size.
import { frac, type Frac } from "./fraction";

/** Rays for n fair slices. One slice (or none) means the pizza is not cut. */
export const equalRays = (n: number): number[] => (n <= 1 ? [] : Array.from({ length: n }, (_, i) => (i * 360) / n));

/** Rays for n slices where the second cut is moved, so the slices are not the same size. */
export function unevenRays(n: number, sign: 1 | -1 = 1, amount = 0.4): number[] {
    const rays = equalRays(n);
    if (n >= 2) rays[1] += (sign * amount * 360) / n;
    return rays;
}

/** Size of each slice in degrees. They always add up to 360. */
export function arcs(rays: number[]): number[] {
    if (rays.length <= 1) return [360];
    const s = [...rays].sort((a, b) => a - b);
    return s.map((r, i) => (i + 1 < s.length ? s[i + 1] : s[0] + 360) - r);
}

/** True when all parts are the same size (within a small tolerance). Works for slice angles and bar widths. */
export function partsEqual(sizes: number[], tolerance = 0.5): boolean {
    return sizes.every((x) => Math.abs(x - sizes[0]) <= tolerance);
}

export const isFairCut = (rays: number[], tolerance = 0.5): boolean => partsEqual(arcs(rays), tolerance);

/** The fraction a set of coloured slices makes. null when the slices are not equal, because then it has no name. */
export function nameShaded(rays: number[], shaded: number[]): Frac | null {
    if (!isFairCut(rays)) return null;
    return frac(new Set(shaded).size, arcs(rays).length);
}

/** Point on a circle. Angle in degrees clockwise from the top. */
export const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => {
    const a = (deg * Math.PI) / 180;
    return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
};

const r2 = (x: number) => Math.round(x * 100) / 100;

/** SVG path of a slice from angle a0 to a1. */
export function slicePath(cx: number, cy: number, r: number, a0: number, a1: number): string {
    const [x0, y0] = polar(cx, cy, r, a0);
    const [x1, y1] = polar(cx, cy, r, a1);
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M${cx} ${cy}L${r2(x0)} ${r2(y0)}A${r} ${r} 0 ${large} 1 ${r2(x1)} ${r2(y1)}Z`;
}

/** Start and end angle of every slice. */
export function sliceAngles(rays: number[]): [number, number][] {
    if (rays.length <= 1) return [[0, 360]];
    const s = [...rays].sort((a, b) => a - b);
    return s.map((r, i) => [r, i + 1 < s.length ? s[i + 1] : s[0] + 360] as [number, number]);
}
