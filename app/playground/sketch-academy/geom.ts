// Sketch Academy: geometry helpers for scoring. Pure functions on points and strokes.

import type { SPoint, Stroke } from "./paper";

export type Pt = [number, number];

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const deg = (r: number) => (r * 180) / Math.PI;
export const rad = (d: number) => (d * Math.PI) / 180;
export const xy = (p: SPoint): Pt => [p.x, p.y];
export const pointsOf = (s: Stroke): Pt[] => s.pts.map(xy);

/** 100 when err <= good, 0 when err >= bad, a straight ramp between */
export function band(err: number, good: number, bad: number): number {
    if (!Number.isFinite(err)) return 0;
    return Math.round(100 * (1 - clamp((err - good) / (bad - good), 0, 1)));
}
/** Same, for numbers where bigger is better */
export const bandUp = (v: number, bad: number, good: number) => band(good - v, 0, good - bad);

export const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
export const median = (a: number[]) => {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
export const stdev = (a: number[]) => {
    const m = mean(a);
    return Math.sqrt(mean(a.map((v) => (v - m) ** 2)));
};

export function pathLength(pts: Pt[]): number {
    let n = 0;
    for (let i = 1; i < pts.length; i++) n += dist(pts[i - 1], pts[i]);
    return n;
}

/** Points spaced `gap` apart along the path */
export function resample(pts: Pt[], gap: number): Pt[] {
    if (pts.length < 2) return pts.slice();
    const out: Pt[] = [pts[0]];
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
        let a = pts[i - 1];
        const b = pts[i];
        let seg = dist(a, b);
        while (carry + seg >= gap && seg > 0) {
            const u = (gap - carry) / seg;
            a = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
            out.push(a);
            seg = dist(a, b);
            carry = 0;
        }
        carry += seg;
    }
    const last = pts[pts.length - 1];
    if (dist(out[out.length - 1], last) > gap * 0.3) out.push(last);
    return out;
}

export function distToSegment(p: Pt, a: Pt, b: Pt): number {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const u = l2 === 0 ? 0 : clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, 0, 1);
    return Math.hypot(p[0] - (a[0] + dx * u), p[1] - (a[1] + dy * u));
}
export function distToPath(p: Pt, path: Pt[], closed = false): number {
    let best = Infinity;
    const n = path.length;
    if (n === 1) return dist(p, path[0]);
    for (let i = 0; i < n - 1; i++) best = Math.min(best, distToSegment(p, path[i], path[i + 1]));
    if (closed && n > 2) best = Math.min(best, distToSegment(p, path[n - 1], path[0]));
    return best;
}

/** The direction of a line as an angle in degrees in [0, 180). Lines have no arrow, so 0 and 180 are the same. */
export function orient(a: Pt, b: Pt): number {
    let d = deg(Math.atan2(b[1] - a[1], b[0] - a[0]));
    d = ((d % 180) + 180) % 180;
    return d;
}
/** The smallest difference between two line directions, 0..90 degrees */
export function orientDiff(a: number, b: number): number {
    const d = Math.abs(((a - b) % 180) + 180) % 180;
    return d > 90 ? 180 - d : d;
}

/** Best straight line through points (principal axis): centre, unit direction and length of the spread */
export function lineFit(pts: Pt[]): { c: Pt; dir: Pt; angle: number } {
    const n = pts.length;
    const cx = mean(pts.map((p) => p[0]));
    const cy = mean(pts.map((p) => p[1]));
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    for (const p of pts) {
        sxx += (p[0] - cx) ** 2;
        sxy += (p[0] - cx) * (p[1] - cy);
        syy += (p[1] - cy) ** 2;
    }
    if (n < 2) return { c: [cx, cy], dir: [1, 0], angle: 0 };
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const dir: Pt = [Math.cos(th), Math.sin(th)];
    return { c: [cx, cy], dir, angle: ((deg(th) % 180) + 180) % 180 };
}

// ---------- ellipse fitting ----------
export type Ellipse = { cx: number; cy: number; a: number; b: number; /** direction of the long axis, 0..180 degrees */ angle: number; /** mean distance of the points from the ellipse, in pixels */ err: number; ok: boolean };

function solveLinear(M: number[][], v: number[]): number[] | null {
    const n = v.length;
    const A = M.map((r, i) => [...r, v[i]]);
    for (let c = 0; c < n; c++) {
        let piv = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
        if (Math.abs(A[piv][c]) < 1e-12) return null;
        [A[c], A[piv]] = [A[piv], A[c]];
        for (let r = 0; r < n; r++) {
            if (r === c) continue;
            const f = A[r][c] / A[c][c];
            for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k];
        }
    }
    return A.map((r, i) => r[n] / r[i]);
}

/** Least-squares conic fit, then the centre, the two radii and the tilt. Works on a drawn loop or on part of an ellipse. */
export function fitEllipse(points: Pt[]): Ellipse {
    const bad: Ellipse = { cx: 0, cy: 0, a: 0, b: 0, angle: 0, err: Infinity, ok: false };
    if (points.length < 8) return bad;
    const mx = mean(points.map((p) => p[0]));
    const my = mean(points.map((p) => p[1]));
    const P = points.map((p) => [p[0] - mx, p[1] - my]);
    // scale so the numbers are near 1
    const sc = Math.sqrt(mean(P.map((p) => p[0] * p[0] + p[1] * p[1]))) || 1;
    const Q = P.map((p) => [p[0] / sc, p[1] / sc]);
    const rows = Q.map(([x, y]) => [x * x, x * y, y * y, x, y]);
    const M = Array.from({ length: 5 }, () => new Array(5).fill(0));
    const v = new Array(5).fill(0);
    for (const r of rows) for (let i = 0; i < 5; i++) { v[i] += r[i]; for (let j = 0; j < 5; j++) M[i][j] += r[i] * r[j]; }
    const sol = solveLinear(M, v);
    if (!sol) return bad;
    const [A, B, C, D, E] = sol;
    const det = 4 * A * C - B * B;
    if (!(det > 1e-9)) return bad;
    const x0 = (B * E - 2 * C * D) / det;
    const y0 = (B * D - 2 * A * E) / det;
    const q0 = A * x0 * x0 + B * x0 * y0 + C * y0 * y0 + D * x0 + E * y0 - 1;
    const k = -q0;
    if (!(k > 1e-12)) return bad;
    // eigen-decomposition of [[A, B/2], [B/2, C]]
    const tr = A + C;
    const disc = Math.sqrt(Math.max(0, ((A - C) / 2) ** 2 + (B / 2) ** 2));
    const l1 = tr / 2 + disc;
    const l2 = tr / 2 - disc;
    if (!(l2 > 1e-12)) return bad;
    const ra = Math.sqrt(k / l2); // the long radius belongs to the smaller eigenvalue
    const rb = Math.sqrt(k / l1);
    const th = 0.5 * Math.atan2(B, A - C); // axis of the larger eigenvalue (the short one)
    const longAngle = (((deg(th) + 90) % 180) + 180) % 180;
    const e: Ellipse = { cx: mx + x0 * sc, cy: my + y0 * sc, a: ra * sc, b: rb * sc, angle: longAngle, err: 0, ok: true };
    e.err = ellipseError(points, e);
    return e;
}

/** Mean distance (pixels, approximate) of points from an ellipse outline */
export function ellipseError(points: Pt[], e: Pick<Ellipse, "cx" | "cy" | "a" | "b" | "angle">): number {
    const c = Math.cos(rad(e.angle));
    const s = Math.sin(rad(e.angle));
    let sum = 0;
    for (const p of points) {
        const dx = p[0] - e.cx;
        const dy = p[1] - e.cy;
        const u = dx * c + dy * s;
        const w = -dx * s + dy * c;
        const r = Math.hypot(u / e.a, w / e.b);
        const g = Math.hypot(u / (e.a * e.a), w / (e.b * e.b)); // gradient size gives a real distance
        sum += g > 0 ? Math.abs(r * r - 1) / (2 * g) : e.b;
    }
    return sum / points.length;
}

/** Points on an ellipse, for tests and demos. `start` and `sweep` are in degrees. */
export function ellipsePoints(cx: number, cy: number, a: number, b: number, angle: number, n = 60, start = 0, sweep = 360): Pt[] {
    const c = Math.cos(rad(angle));
    const s = Math.sin(rad(angle));
    return Array.from({ length: n + 1 }, (_, i) => {
        const t = rad(start + (sweep * i) / n);
        const u = a * Math.cos(t);
        const w = b * Math.sin(t);
        return [cx + u * c - w * s, cy + u * s + w * c] as Pt;
    });
}

// ---------- stroke helpers ----------
export const strokeLength = (s: Stroke) => pathLength(pointsOf(s));
export const strokeEnds = (s: Stroke): [Pt, Pt] => [xy(s.pts[0]), xy(s.pts[s.pts.length - 1])];
/** Pencil strokes only. Erasers and the stump do not count as drawn lines. */
export const drawn = (strokes: Stroke[]) => strokes.filter((s) => s.tool === "pencil" && s.pts.length >= 2);

/** Average speed in pixels per second. Needs the sample times. */
export function strokeSpeed(s: Stroke): number {
    const t = s.pts[s.pts.length - 1].t - s.pts[0].t;
    return t > 0 ? (strokeLength(s) / t) * 1000 : 0;
}
/** Mean turning angle (degrees) per sample, measured on a path re-sampled every 10 px. Small means smooth. */
export function wobble(s: Stroke): number {
    const r = resample(pointsOf(s), 10);
    if (r.length < 3) return 0;
    const turns: number[] = [];
    for (let i = 1; i < r.length - 1; i++) {
        const a = Math.atan2(r[i][1] - r[i - 1][1], r[i][0] - r[i - 1][0]);
        const b = Math.atan2(r[i + 1][1] - r[i][1], r[i + 1][0] - r[i][0]);
        let d = deg(b - a);
        while (d > 180) d -= 360;
        while (d < -180) d += 360;
        turns.push(Math.abs(d));
    }
    return mean(turns);
}

/** A stroke from points, with a steady pressure and speed. Handy for tests and demos. */
export function mk(pts: Pt[], o: { p?: number; speed?: number; grade?: Stroke["grade"]; tool?: Stroke["tool"]; size?: number } = {}): Stroke {
    const speed = o.speed ?? 300;
    let t = 0;
    const sp: SPoint[] = pts.map((q, i) => {
        if (i > 0) t += (dist(pts[i - 1], q) / speed) * 1000;
        return { x: q[0], y: q[1], p: o.p ?? 0.5, t };
    });
    return { tool: o.tool ?? "pencil", grade: o.grade ?? "HB", pts: sp, size: o.size };
}
/** A straight stroke with evenly spaced samples */
export function straight(a: Pt, b: Pt, o: Parameters<typeof mk>[1] = {}, step = 4): Stroke {
    const n = Math.max(2, Math.ceil(dist(a, b) / step));
    return mk(Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as Pt), o);
}
