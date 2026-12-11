// Small 2D geometry helpers for the origami paper model. Pure TypeScript, no React.
// Screen coordinates: x to the right, y down.

export type Pt = [number, number];
export type Poly = Pt[];

export const EPS = 1e-7;

export const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
export const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mid = (a: Pt, b: Pt): Pt => lerp(a, b, 0.5);

/** A fold line through point p with unit direction d. */
export type Line = { p: Pt; d: Pt };

export function lineThrough(a: Pt, b: Pt): Line {
    const l = dist(a, b);
    return { p: a, d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] };
}

/** The perpendicular bisector of a and b: folding a onto b creases along it. */
export function bisector(a: Pt, b: Pt): Line {
    const m = mid(a, b);
    const l = dist(a, b);
    return { p: m, d: [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] };
}

/** Signed distance of a point from the line. Positive on the "left" of the direction (in math terms, with y down it is the clockwise side). */
export const side = (ln: Line, q: Pt) => (q[0] - ln.p[0]) * ln.d[1] - (q[1] - ln.p[1]) * ln.d[0];

/** Mirror a point across the line. */
export function reflect(ln: Line, q: Pt): Pt {
    const vx = q[0] - ln.p[0];
    const vy = q[1] - ln.p[1];
    const dot = vx * ln.d[0] + vy * ln.d[1];
    return [ln.p[0] + 2 * dot * ln.d[0] - vx, ln.p[1] + 2 * dot * ln.d[1] - vy];
}

export const area = (poly: Poly) => {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) / 2;
};

export const centroid = (poly: Poly): Pt => {
    let x = 0;
    let y = 0;
    for (const p of poly) {
        x += p[0];
        y += p[1];
    }
    return [x / poly.length, y / poly.length];
};

/** Keep the part of a convex polygon where sign * side(line) >= 0. */
export function clip(poly: Poly, ln: Line, sign: 1 | -1): Poly {
    const out: Poly = [];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const da = sign * side(ln, a);
        const db = sign * side(ln, b);
        if (da >= -EPS) out.push(a);
        if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
            const t = da / (da - db);
            out.push(lerp(a, b, t));
        }
    }
    return cleanPoly(out);
}

/** Remove repeated points. Returns [] when the polygon has no area. */
export function cleanPoly(poly: Poly): Poly {
    const out: Poly = [];
    for (const p of poly) {
        if (out.length === 0 || dist(out[out.length - 1], p) > 1e-6) out.push(p);
    }
    if (out.length > 1 && dist(out[0], out[out.length - 1]) <= 1e-6) out.pop();
    if (out.length < 3 || area(out) < 1e-6) return [];
    return out;
}

/** Part of segment a-b where sign * side(line) >= 0, or null. */
export function clipSeg(a: Pt, b: Pt, ln: Line, sign: 1 | -1): [Pt, Pt] | null {
    const da = sign * side(ln, a);
    const db = sign * side(ln, b);
    if (da < EPS && db < EPS) return null;
    if (da >= -EPS && db >= -EPS) return [a, b];
    const t = da / (da - db);
    const x = lerp(a, b, t);
    const r: [Pt, Pt] = da > 0 ? [a, x] : [x, b];
    return dist(r[0], r[1]) > 1e-6 ? r : null;
}

/** Part of segment a-b inside a convex polygon, or null. */
export function clipSegToPoly(a: Pt, b: Pt, poly: Poly): [Pt, Pt] | null {
    let seg: [Pt, Pt] | null = [a, b];
    const sgn = signedArea(poly) >= 0 ? 1 : -1;
    for (let i = 0; i < poly.length && seg; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        // For a polygon wound with positive signed area (y down: clockwise on screen) the inside is where side() > 0 ... use sgn
        seg = clipSeg(seg[0], seg[1], lineThrough(p, q), sgn > 0 ? -1 : 1);
    }
    return seg;
}

export const signedArea = (poly: Poly) => {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        s += a[0] * b[1] - b[0] * a[1];
    }
    return s / 2;
};

export function inside(poly: Poly, q: Pt): boolean {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if (a[1] > q[1] !== b[1] > q[1] && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
}

/** Convex hull (monotone chain). */
export function hull(points: Pt[]): Poly {
    const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo: Pt[] = [];
    for (const q of p) {
        while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-9) lo.pop();
        lo.push(q);
    }
    const up: Pt[] = [];
    for (const q of [...p].reverse()) {
        while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 1e-9) up.pop();
        up.push(q);
    }
    lo.pop();
    up.pop();
    return [...lo, ...up];
}

export const rotatePt = (q: Pt, c: Pt, deg: number): Pt => {
    const r = (deg * Math.PI) / 180;
    const x = q[0] - c[0];
    const y = q[1] - c[1];
    return [c[0] + x * Math.cos(r) - y * Math.sin(r), c[1] + x * Math.sin(r) + y * Math.cos(r)];
};

/** Where a line meets the infinite line through a and b (null when parallel). */
export function meetLine(ln: Line, a: Pt, b: Pt): Pt | null {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const den = ln.d[0] * dy - ln.d[1] * dx;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((a[0] - ln.p[0]) * dy - (a[1] - ln.p[1]) * dx) / den;
    return [ln.p[0] + ln.d[0] * t, ln.p[1] + ln.d[1] * t];
}
