// Sketch Academy: line references made by code. Perspective boxes, outlines, the Loomis head and stick-figure poses.
// The poses come from Doodle Studio (read only).

import { place, type Joints } from "../doodle-studio/poses";
import { poseById } from "../doodle-studio/pose-data";
import { band, dist, distToPath, lineFit, orient, orientDiff, rad, resample, strokeLength, pointsOf, drawn, type Pt } from "./geom";
import type { Stroke } from "./paper";

// ---------- guides: what the overlay canvas and the reference panel draw ----------
export type Guide =
    | { k: "dot"; p: Pt; label?: string }
    | { k: "line"; a: Pt; b: Pt; dashed?: boolean }
    | { k: "poly"; pts: Pt[]; closed?: boolean }
    | { k: "rect"; x: number; y: number; w: number; h: number; label?: string }
    | { k: "ellipse"; c: Pt; rx: number; ry: number; rot?: number }
    | { k: "text"; p: Pt; text: string };

// ---------- vanishing points ----------
export type VP = { kind: "point"; p: Pt } | { kind: "dir"; angle: number };
export const vpPoint = (x: number, y: number): VP => ({ kind: "point", p: [x, y] });
export const VERTICAL: VP = { kind: "dir", angle: 90 };

/** How far (degrees) a stroke is from pointing at a vanishing point. 0 is perfect. */
export function convergenceError(s: Stroke, vp: VP): number {
    const pts = pointsOf(s);
    if (pts.length < 2) return 90;
    const f = lineFit(pts);
    if (vp.kind === "dir") return orientDiff(f.angle, vp.angle);
    if (dist(f.c, vp.p) < 25) return 90;
    return orientDiff(f.angle, orient(f.c, vp.p));
}

/** Where two lines cross. a1-a2 and b1-b2 are points on the lines. Null when they are parallel. */
export function intersect(a1: Pt, a2: Pt, b1: Pt, b2: Pt): Pt | null {
    const d = (a1[0] - a2[0]) * (b1[1] - b2[1]) - (a1[1] - a2[1]) * (b1[0] - b2[0]);
    if (Math.abs(d) < 1e-9) return null;
    const x = ((a1[0] * a2[1] - a1[1] * a2[0]) * (b1[0] - b2[0]) - (a1[0] - a2[0]) * (b1[0] * b2[1] - b1[1] * b2[0])) / d;
    const y = ((a1[0] * a2[1] - a1[1] * a2[0]) * (b1[1] - b2[1]) - (a1[1] - a2[1]) * (b1[0] * b2[1] - b1[1] * b2[0])) / d;
    return [x, y];
}

export type Edge = { a: Pt; b: Pt; vp: VP };
/** One-point box: a front rectangle and four edges running back to the vanishing point. depth 0..1 is how far back (1 = at the VP). */
export function onePointBox(front: { x: number; y: number; w: number; h: number }, vp: Pt, depth: number): { edges: Edge[]; anchors: { from: Pt; vp: VP }[]; back: Pt[] } {
    const corners: Pt[] = [
        [front.x, front.y],
        [front.x + front.w, front.y],
        [front.x + front.w, front.y + front.h],
        [front.x, front.y + front.h],
    ];
    const back = corners.map((c) => [c[0] + (vp[0] - c[0]) * depth, c[1] + (vp[1] - c[1]) * depth] as Pt);
    const v = vpPoint(vp[0], vp[1]);
    const edges: Edge[] = [];
    for (let i = 0; i < 4; i++) edges.push({ a: corners[i], b: back[i], vp: v });
    for (let i = 0; i < 4; i++) {
        edges.push({ a: corners[i], b: corners[(i + 1) % 4], vp: i % 2 === 0 ? { kind: "dir", angle: 0 } : VERTICAL });
        edges.push({ a: back[i], b: back[(i + 1) % 4], vp: i % 2 === 0 ? { kind: "dir", angle: 0 } : VERTICAL });
    }
    return { edges, anchors: corners.map((c) => ({ from: c, vp: v })), back };
}

/** Two-point box standing on the ground. The near vertical edge is given; xl and xr are where the far left and far right vertical edges stand. */
export function twoPointBox(vpL: Pt, vpR: Pt, near: { x: number; top: number; bot: number }, xl: number, xr: number) {
    const nt: Pt = [near.x, near.top];
    const nb: Pt = [near.x, near.bot];
    const at = (from: Pt, vp: Pt, x: number): Pt => [x, from[1] + ((vp[1] - from[1]) * (x - from[0])) / (vp[0] - from[0])];
    const lt = at(nt, vpL, xl);
    const lb = at(nb, vpL, xl);
    const rt = at(nt, vpR, xr);
    const rb = at(nb, vpR, xr);
    const ft = intersect(lt, vpR, rt, vpL) as Pt;
    const fb = intersect(lb, vpR, rb, vpL) as Pt;
    const L = vpPoint(vpL[0], vpL[1]);
    const R = vpPoint(vpR[0], vpR[1]);
    const edges: Edge[] = [
        { a: nt, b: lt, vp: L },
        { a: nb, b: lb, vp: L },
        { a: nt, b: rt, vp: R },
        { a: nb, b: rb, vp: R },
        { a: lt, b: ft, vp: R },
        { a: lb, b: fb, vp: R },
        { a: rt, b: ft, vp: L },
        { a: rb, b: fb, vp: L },
        { a: nt, b: nb, vp: VERTICAL },
        { a: lt, b: lb, vp: VERTICAL },
        { a: rt, b: rb, vp: VERTICAL },
        { a: ft, b: fb, vp: VERTICAL },
    ];
    const anchors = [
        { from: nt, vp: L },
        { from: nb, vp: L },
        { from: nt, vp: R },
        { from: nb, vp: R },
    ];
    return { edges, anchors, pts: { nt, nb, lt, lb, rt, rb, ft, fb } };
}

export const edgeGuides = (edges: Edge[]): Guide[] => edges.map((e) => ({ k: "line", a: e.a, b: e.b }));

/** Lines radiating from a vanishing point through a row of points: the "grid" of a perspective view */
export function radiatingLines(vp: Pt, through: Pt[]): Guide[] {
    return through.map((p) => ({ k: "line", a: vp, b: [vp[0] + (p[0] - vp[0]) * 6, vp[1] + (p[1] - vp[1]) * 6] as Pt, dashed: true }));
}
const ring = (n: number, f: (i: number) => Pt): Pt[] => Array.from({ length: n }, (_, i) => f(i));
export const GRIDS = {
    one: (): Guide[] => [{ k: "line", a: [0, 190], b: [600, 190], dashed: true }, ...radiatingLines([300, 190], ring(9, (i) => [i * 75, 450] as Pt)), ...radiatingLines([300, 190], ring(5, (i) => [i * 150, 0] as Pt)), { k: "dot", p: [300, 190], label: "VP" }],
    two: (): Guide[] => [{ k: "line", a: [0, 190], b: [600, 190], dashed: true }, ...radiatingLines([30, 190], ring(7, (i) => [600, i * 75] as Pt)), ...radiatingLines([570, 190], ring(7, (i) => [0, i * 75] as Pt)), { k: "dot", p: [30, 190], label: "VP1" }, { k: "dot", p: [570, 190], label: "VP2" }],
    three: (): Guide[] => [
        { k: "line", a: [0, 150], b: [600, 150], dashed: true },
        ...radiatingLines([20, 150], ring(5, (i) => [600, 100 + i * 80] as Pt)),
        ...radiatingLines([580, 150], ring(5, (i) => [0, 100 + i * 80] as Pt)),
        ...radiatingLines([300, 900], ring(7, (i) => [i * 100, 0] as Pt)),
        { k: "dot", p: [20, 150], label: "VP1" },
        { k: "dot", p: [580, 150], label: "VP2" },
    ],
};

// ---------- the Loomis head ----------
/** Proportions of the Loomis method: a ball for the skull, the face plane split in thirds. u is one third of the face. */
export function loomis(cx: number, cy: number, R: number) {
    const u = 0.6 * R;
    return {
        u,
        hairline: cy - u,
        brow: cy,
        nose: cy + u,
        chin: cy + 2 * u,
        /** the eyes sit on the brow line, about halfway between the top of the skull and the chin */
        eyes: (cy - R + (cy + 2 * u)) / 2,
        centreX: cx,
        top: cy - R,
    };
}
export function loomisGuides(cx: number, cy: number, R: number): Guide[] {
    const m = loomis(cx, cy, R);
    const half = R * 0.8;
    const h = (y: number, label: string): Guide[] => [
        { k: "line", a: [cx - half, y], b: [cx + half, y] },
        { k: "text", p: [cx + half + 6, y + 4], text: label },
    ];
    return [
        { k: "ellipse", c: [cx, cy], rx: R, ry: R },
        { k: "line", a: [cx, m.top - 10], b: [cx, m.chin + 10] },
        ...h(m.hairline, "hairline"),
        ...h(m.brow, "brow"),
        ...h(m.nose, "nose"),
        ...h(m.chin, "chin"),
        { k: "ellipse", c: [cx, cy], rx: R * 0.82, ry: R, rot: 0 },
    ];
}

// ---------- outlines to copy ----------
export type Outline = { name: string; pts: Pt[]; closed: boolean };
const param = (n: number, f: (t: number) => Pt): Pt[] => Array.from({ length: n }, (_, i) => f(i / n));
export const OUTLINES: Record<string, Outline> = {
    pear: {
        name: "pear",
        closed: true,
        pts: param(90, (t) => {
            const a = t * Math.PI * 2;
            // wider at the bottom, narrower at the top
            const wide = 0.55 + 0.45 * ((1 - Math.cos(a)) / 2);
            return [300 + 115 * Math.sin(a) * wide, 235 - 150 * Math.cos(a)];
        }),
    },
    bottle: {
        name: "bottle",
        closed: true,
        pts: [
            [270, 60], [330, 60], [330, 110], [332, 140], [372, 190], [380, 230], [380, 390], [374, 410], [226, 410], [220, 390], [220, 230], [228, 190], [268, 140], [270, 110],
        ] as Pt[],
    },
    leaf: {
        name: "leaf",
        closed: true,
        pts: param(80, (t) => {
            const a = t * Math.PI * 2;
            return [300 + 190 * Math.cos(a) * (0.6 + 0.4 * Math.cos(a) * Math.cos(a)), 230 + 95 * Math.sin(a) * (1 - 0.35 * Math.cos(a))];
        }),
    },
    mug: {
        name: "mug",
        closed: false,
        pts: [
            [200, 120], [200, 340], [205, 365], [225, 378], [300, 382], [375, 378], [395, 365], [400, 340], [400, 120],
        ] as Pt[],
    },
};
export const outlineGuide = (o: Outline): Guide => ({ k: "poly", pts: o.pts, closed: o.closed });

/** The grid method: an outline that is easy to copy cell by cell (a house with a tree) */
export const GRID_SHAPE: Pt[] = [[90, 340], [90, 190], [210, 90], [330, 190], [330, 340], [90, 340]];

// ---------- stick-figure poses (from Doodle Studio) ----------
export type PoseDraw = { lines: [Pt, Pt][]; head: { c: Pt; r: number }; joints: Joints };
export function poseDraw(id: string): PoseDraw | null {
    const p = poseById(id);
    if (!p) return null;
    const j = place(p);
    const L: [Pt, Pt][] = [
        [j.hip, j.neck],
        [j.neck, j.head],
        [j.neck, j.elbowFar],
        [j.elbowFar, j.handFar],
        [j.neck, j.elbowNear],
        [j.elbowNear, j.handNear],
        [j.hip, j.kneeFar],
        [j.kneeFar, j.ankleFar],
        [j.hip, j.kneeNear],
        [j.kneeNear, j.ankleNear],
    ];
    return { lines: L, head: { c: j.head, r: 30 }, joints: j };
}
export function poseGuides(id: string): Guide[] {
    const d = poseDraw(id);
    if (!d) return [];
    return [...d.lines.map(([a, b]) => ({ k: "line", a, b }) as Guide), { k: "ellipse", c: d.head.c, rx: d.head.r, ry: d.head.r }];
}
/** The line of action: from the head to the middle of the feet. Angle in degrees, 0..180 (a line has no arrow). */
export function lineOfAction(id: string): number | null {
    const d = poseDraw(id);
    if (!d) return null;
    const j = d.joints;
    const feet: Pt = [(j.ankleFar[0] + j.ankleNear[0]) / 2, (j.ankleFar[1] + j.ankleNear[1]) / 2];
    return orient(feet, j.head);
}
/** What the learner drew as a line of action: the straight line from the start to the end of the longest stroke. */
export function drawnLineOfAction(strokes: Stroke[]): { angle: number; length: number } | null {
    const ds = drawn(strokes);
    if (!ds.length) return null;
    let best = ds[0];
    for (const s of ds) if (strokeLength(s) > strokeLength(best)) best = s;
    const a = best.pts[0];
    const b = best.pts[best.pts.length - 1];
    return { angle: orient([a.x, a.y], [b.x, b.y]), length: dist([a.x, a.y], [b.x, b.y]) };
}

/** A mannequin drawn from a pose: a ball for the head, a box for the chest, cylinders for the limbs. Returned as polylines to trace. */
export function mannequinGuides(id: string): Guide[] {
    const d = poseDraw(id);
    if (!d) return [];
    const j = d.joints;
    const out: Guide[] = [{ k: "ellipse", c: j.head, rx: 26, ry: 30 }];
    const tube = (a: Pt, b: Pt, w: number): Guide => {
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
        const nx = Math.cos(ang) * w;
        const ny = Math.sin(ang) * w;
        return { k: "poly", pts: [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], closed: true };
    };
    out.push(tube(j.hip, j.neck, 26));
    for (const [a, b] of [[j.neck, j.elbowFar], [j.elbowFar, j.handFar], [j.neck, j.elbowNear], [j.elbowNear, j.handNear]] as [Pt, Pt][]) out.push(tube(a, b, 8));
    for (const [a, b] of [[j.hip, j.kneeFar], [j.kneeFar, j.ankleFar], [j.hip, j.kneeNear], [j.kneeNear, j.ankleNear]] as [Pt, Pt][]) out.push(tube(a, b, 11));
    return out;
}

// ---------- contour matching ----------
/** Points along every polyline of some guides, for matching */
export function guidePath(g: Guide): Pt[] {
    switch (g.k) {
        case "line":
            return [g.a, g.b];
        case "poly":
            return g.closed ? [...g.pts, g.pts[0]] : g.pts;
        case "ellipse": {
            const c = Math.cos(rad(g.rot ?? 0));
            const s = Math.sin(rad(g.rot ?? 0));
            return Array.from({ length: 49 }, (_, i) => {
                const t = (i / 48) * Math.PI * 2;
                const u = g.rx * Math.cos(t);
                const w = g.ry * Math.sin(t);
                return [g.c[0] + u * c - w * s, g.c[1] + u * s + w * c] as Pt;
            });
        }
        case "rect":
            return [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h], [g.x, g.y]];
        default:
            return [];
    }
}

export type Contour = { coverage: number; meanDist: number; strayFraction: number };
/** How well strokes follow some reference paths: how much of the reference is near a stroke, and how far strokes wander from it. */
export function contourMatch(strokes: Stroke[], paths: Pt[][], tol = 10): Contour {
    const ds = drawn(strokes);
    const mine = ds.map((s) => resample(pointsOf(s), 4));
    const flat = mine.flat();
    const ref = paths.map((p) => resample(p, 6)).flat();
    if (!flat.length || !ref.length) return { coverage: 0, meanDist: Infinity, strayFraction: 1 };
    const myPaths = mine;
    const nearMine = (p: Pt) => Math.min(...myPaths.map((m) => (m.length > 1 ? distToPath(p, m) : dist(p, m[0]))));
    let covered = 0;
    for (const p of ref) if (nearMine(p) <= tol) covered++;
    const refPaths = paths.filter((p) => p.length > 1);
    let sum = 0;
    let stray = 0;
    for (const p of flat) {
        const d = Math.min(...refPaths.map((r) => distToPath(p, r)));
        sum += d;
        if (d > tol * 2) stray++;
    }
    return { coverage: covered / ref.length, meanDist: sum / flat.length, strayFraction: stray / flat.length };
}
export const contourScore = (c: Contour) => ({
    coverage: band(1 - c.coverage, 0.1, 0.6),
    accuracy: band(c.meanDist, 3, 16),
    stray: band(c.strayFraction, 0.05, 0.5),
});
