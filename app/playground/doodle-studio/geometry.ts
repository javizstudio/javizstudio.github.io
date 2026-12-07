// Doodle Studio: shapes, and how a child's stroke is compared with the dashed guide to trace (no React, no canvas,
// so the tests can run it). Coordinates are in a 600 x 450 drawing area.

export const W = 600;
export const H = 450;

export type Pt = [number, number];
export type Shape =
    | { k: "line"; a: Pt; b: Pt }
    | { k: "rect"; x: number; y: number; w: number; h: number }
    /** w and h are the full width and height */
    | { k: "ellipse"; cx: number; cy: number; w: number; h: number }
    /** a closed shape through these corners */
    | { k: "poly"; pts: Pt[] }
    /** straight pieces, left open */
    | { k: "path"; pts: Pt[] }
    /** a smooth open curve through these points */
    | { k: "curve"; pts: Pt[] }
    /** part of an ellipse. Angles in radians, 0 = right, going clockwise on the screen (so 1.5π is the top) */
    | { k: "arc"; cx: number; cy: number; w: number; h: number; from: number; to: number; /** join the ends with a straight line so the shape can be coloured in */ closed?: boolean };

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Length of a polyline */
export const length = (pts: Pt[]) => pts.slice(1).reduce((n, p, i) => n + dist(pts[i], p), 0);

/** Points spaced `gap` apart along a polyline (the first and last point are always kept). */
export function resample(pts: Pt[], gap: number): Pt[] {
    if (pts.length < 2) return pts.slice();
    const out: Pt[] = [pts[0]];
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]];
        const seg = dist(a, b);
        let at = gap - carry;
        while (at <= seg) {
            const t = at / seg;
            out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
            at += gap;
        }
        carry = seg - (at - gap);
    }
    const last = pts[pts.length - 1];
    if (dist(out[out.length - 1], last) > 0.01) out.push(last);
    return out;
}

/** A smooth curve through the points (Catmull-Rom), as many small steps */
function smooth(pts: Pt[], steps = 12): Pt[] {
    if (pts.length < 3) return pts.slice();
    const p = [pts[0], ...pts, pts[pts.length - 1]];
    const out: Pt[] = [];
    for (let i = 1; i < p.length - 2; i++) {
        for (let s = 0; s < steps; s++) {
            const t = s / steps;
            const t2 = t * t;
            const t3 = t2 * t;
            const f = (k: 0 | 1) => 0.5 * (2 * p[i][k] + (-p[i - 1][k] + p[i + 1][k]) * t + (2 * p[i - 1][k] - 5 * p[i][k] + 4 * p[i + 1][k] - p[i + 2][k]) * t2 + (-p[i - 1][k] + 3 * p[i][k] - 3 * p[i + 1][k] + p[i + 2][k]) * t3);
            out.push([f(0), f(1)]);
        }
    }
    out.push(pts[pts.length - 1]);
    return out;
}

/** The path of a shape as a list of points, spaced about 5 units apart */
export function outline(s: Shape): Pt[] {
    switch (s.k) {
        case "line":
            return resample([s.a, s.b], 5);
        case "rect":
            return resample([[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h], [s.x, s.y]], 5);
        case "ellipse": {
            const n = Math.max(24, Math.ceil(Math.PI * (s.w + s.h) / 2 / 4));
            return resample(Array.from({ length: n + 1 }, (_, i): Pt => [s.cx + (s.w / 2) * Math.cos((2 * Math.PI * i) / n), s.cy + (s.h / 2) * Math.sin((2 * Math.PI * i) / n)]), 5);
        }
        case "poly":
            return resample([...s.pts, s.pts[0]], 5);
        case "path":
            return resample(s.pts, 5);
        case "curve":
            return resample(smooth(s.pts), 5);
        case "arc": {
            const n = Math.max(12, Math.ceil(Math.abs(s.to - s.from) * Math.max(s.w, s.h) / 8));
            return resample(Array.from({ length: n + 1 }, (_, i): Pt => [s.cx + (s.w / 2) * Math.cos(s.from + ((s.to - s.from) * i) / n), s.cy + (s.h / 2) * Math.sin(s.from + ((s.to - s.from) * i) / n)]), 5);
        }
    }
}

export const bounds = (pts: Pt[]) => ({ minX: Math.min(...pts.map((p) => p[0])), maxX: Math.max(...pts.map((p) => p[0])), minY: Math.min(...pts.map((p) => p[1])), maxY: Math.max(...pts.map((p) => p[1])) });

/** Where a drawing hint arrow or start dot should go */
export const startPoint = (s: Shape): Pt => outline(s)[0];

// ---------- comparing a stroke with a guide ----------
export type Trace = { /** how much of the guide the stroke touched, 0 to 1 */ coverage: number; /** how much of the stroke stayed near the guide, 0 to 1 */ near: number; /** stroke length divided by guide length */ ratio: number; passed: boolean; why: string };

export type Strictness = { tol: number; coverage: number; near: number; minRatio: number };
/** Kid-friendly: a wobbly line within about 3 cm on screen is fine. */
export const EASY: Strictness = { tol: 30, coverage: 0.78, near: 0.72, minRatio: 0.55 };
/** For small details such as eyes and rows of lines */
export const FINE: Strictness = { tol: 16, coverage: 0.8, near: 0.75, minRatio: 0.6 };
export const levelFor = (fine?: boolean) => (fine ? FINE : EASY);

function nearestDistances(from: Pt[], to: Pt[]): number[] {
    return from.map((p) => {
        let best = Infinity;
        for (const q of to) {
            const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
            if (d < best) best = d;
        }
        return Math.sqrt(best);
    });
}

/** Decide whether a stroke (the points the finger moved through) traces a guide shape. */
export function trace(guide: Shape, stroke: Pt[], level: Strictness = EASY): Trace {
    const g = outline(guide);
    const gLen = length(g);
    const s = resample(stroke, 5);
    const sLen = length(s);
    if (s.length < 2 || sLen < 12) return { coverage: 0, near: 0, ratio: 0, passed: false, why: "That was only a dot. Draw a longer line, following the dashes." };
    const covered = nearestDistances(g, s).filter((d) => d <= level.tol).length / g.length;
    const near = nearestDistances(s, g).filter((d) => d <= level.tol * 1.5).length / s.length;
    const ratio = sLen / gLen;
    let why = "";
    if (covered < level.coverage) why = near >= level.near ? "Nice line, but it stops early. Follow the dashes all the way along." : "Try to stay on the dashes. Go slowly, and look at where you are going.";
    else if (near < level.near) why = "Good start, but part of your line wandered away from the dashes.";
    else if (ratio < level.minRatio) why = "Follow the whole shape.";
    return { coverage: covered, near, ratio, passed: why === "", why };
}

/**
 * A stroke was drawn in a step with several shapes. Which of the shapes that are not done yet does it trace?
 * If it traces more than one, the best match wins. Returns the index, or the closest failed try so we can say what went wrong.
 */
export function matchStroke(shapes: Shape[], done: boolean[], stroke: Pt[], level: Strictness): { index: number; trace: Trace } | { index: -1; trace: Trace } {
    let best: { index: number; trace: Trace } | null = null;
    let closest: Trace | null = null;
    shapes.forEach((sh, i) => {
        if (done[i]) return;
        const t = trace(sh, stroke, level);
        const score = t.coverage + t.near;
        if (t.passed && (!best || score > best.trace.coverage + best.trace.near)) best = { index: i, trace: t };
        if (!closest || score > closest.coverage + closest.near) closest = t;
    });
    return best ?? { index: -1, trace: closest ?? { coverage: 0, near: 0, ratio: 0, passed: false, why: "Look at the dashes and trace them." } };
}
