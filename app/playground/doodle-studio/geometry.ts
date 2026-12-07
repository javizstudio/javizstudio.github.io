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

// ---------- shading with a pencil ----------
// Hatching is many close, parallel lines. A "shade" step gives a region and one or more layers. A layer is a direction
// (45 means lines like / , 135 means lines like \ , 0 is flat, 90 is upright) and how much of the region the lines must
// cover. Lines that are closer together cover more, so denser hatching is darker. Two layers in different directions
// make cross-hatching, darker still.

export type Layer = { angle: number; cover: number };
export type Shade = { region: Shape; layers: Layer[]; /** the pencil colour of the finished, tidy shading */ tone: string };
export type LayerProgress = { angle: number; need: number; cover: number; done: boolean };
export type ShadeResult = { layers: LayerProgress[]; /** how much of the line in the region ran in a wanted direction */ aligned: number; /** how much of the wanted-direction line fell outside the region */ outside: number; passed: boolean; why: string };

export const CELL = 6;
/** a pencil line marks the squares of the grid within about this distance */
const MARK = 4.2;
/** how far a line may lean from the wanted direction, in degrees */
export const TILT = 28;
const OUTSIDE_MAX = 0.55;

/** The direction of a movement on the screen as a line angle: / is 45, \ is 135, flat is 0, upright is 90 */
export const lineAngle = (dx: number, dy: number) => ((((Math.atan2(-dy, dx) * 180) / Math.PI) % 180) + 180) % 180;
export const angleDiff = (a: number, b: number) => {
    const d = Math.abs(a - b) % 180;
    return d > 90 ? 180 - d : d;
};

/** Is the point inside the polygon? */
export function contains(poly: Pt[], p: Pt): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i];
        const [xj, yj] = poly[j];
        if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

export const DIRECTION_WORD = (angle: number) => (angle < 22 || angle > 158 ? "flat lines →" : angle < 68 ? "slanting lines like /" : angle < 112 ? "upright lines ↑" : "slanting lines like \\");

/** How well the strokes shade the region: coverage per layer, how parallel the lines are, and whether they stayed inside. */
export function shadeProgress(region: Shape, layers: Layer[], strokes: Pt[][]): ShadeResult {
    const poly = outline(region);
    const b = bounds(poly);
    const cols = Math.ceil((b.maxX - b.minX) / CELL) + 1;
    const rows = Math.ceil((b.maxY - b.minY) / CELL) + 1;
    const centre = (c: number, r: number): Pt => [b.minX + c * CELL + CELL / 2, b.minY + r * CELL + CELL / 2];
    const inCell = new Uint8Array(cols * rows);
    let total = 0;
    for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
            if (!contains(poly, centre(c, r))) continue;
            inCell[r * cols + c] = 1;
            total++;
        }
    const marked = layers.map(() => new Uint8Array(cols * rows));
    let inAligned = 0;
    let inTotal = 0;
    let outAligned = 0;
    for (const stroke of strokes) {
        const s = resample(stroke, 6);
        for (let i = 1; i < s.length - 1; i++) {
            const [a, p, n] = [s[i - 1], s[i], s[i + 1]];
            const v1: Pt = [p[0] - a[0], p[1] - a[1]];
            const v2: Pt = [n[0] - p[0], n[1] - p[1]];
            const l1 = Math.hypot(v1[0], v1[1]);
            const l2 = Math.hypot(v2[0], v2[1]);
            if (!l1 || !l2) continue;
            // the turn-around at the end of a back-and-forth stroke is not a line: skip it
            if ((v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2) < -0.17) continue;
            const ang = lineAngle(n[0] - a[0], n[1] - a[1]);
            const k = layers.findIndex((l) => angleDiff(ang, l.angle) <= TILT);
            if (!contains(poly, p)) {
                if (k >= 0) outAligned++;
                continue;
            }
            inTotal++;
            if (k < 0) continue;
            inAligned++;
            const c0 = Math.floor((p[0] - b.minX) / CELL);
            const r0 = Math.floor((p[1] - b.minY) / CELL);
            for (let r = r0 - 1; r <= r0 + 1; r++)
                for (let c = c0 - 1; c <= c0 + 1; c++) {
                    if (c < 0 || r < 0 || c >= cols || r >= rows || !inCell[r * cols + c]) continue;
                    const q = centre(c, r);
                    if (Math.hypot(q[0] - p[0], q[1] - p[1]) <= MARK) marked[k][r * cols + c] = 1;
                }
        }
    }
    const progress: LayerProgress[] = layers.map((l, k) => {
        const cover = total ? marked[k].reduce((n, v) => n + v, 0) / total : 0;
        return { angle: l.angle, need: l.cover, cover, done: cover >= l.cover };
    });
    const aligned = inTotal ? inAligned / inTotal : 0;
    const outside = inAligned + outAligned ? outAligned / (inAligned + outAligned) : 0;
    const alignNeed = layers.length > 1 ? 0.7 : 0.6;
    const first = progress.find((p) => !p.done);
    let why = "";
    if (!strokes.length || inTotal === 0) why = `Draw short lines inside the shape: ${DIRECTION_WORD(layers[0].angle)}. Go back and forth, like colouring.`;
    else if (aligned < alignNeed) why = "Keep your lines parallel, like the teeth of a comb: all going the same way.";
    else if (outside > OUTSIDE_MAX) why = "A lot of your lines went outside the shape. Press Erase and try shorter lines that stop at the edge.";
    else if (first) why = first.cover < 0.04 ? `Now add ${DIRECTION_WORD(first.angle)} on top. Two directions make cross-hatching, which is darker.` : `Keep going: ${Math.round(first.cover * 100)}% shaded, you need ${Math.round(first.need * 100)}%. Put the lines closer together.`;
    return { layers: progress, aligned, outside, passed: why === "", why };
}
