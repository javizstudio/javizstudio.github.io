// Shape Builder engine: pure geometry on points and grid cells. No React in here.

export type Pt = { x: number; y: number };
export type V3 = { x: number; y: number; z: number };

const TOL = 1e-7;
export const near = (a: number, b: number, tol = TOL) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

// ---------- basic measures ----------
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const sideLengths = (p: Pt[]) => p.map((q, i) => dist(q, p[(i + 1) % p.length]));
export const perimeter = (p: Pt[]) => sideLengths(p).reduce((a, b) => a + b, 0);
/** Shoelace formula. Positive when the corners run anticlockwise (with y pointing up). */
export function signedArea(p: Pt[]): number {
    let s = 0;
    for (let i = 0; i < p.length; i++) {
        const a = p[i];
        const b = p[(i + 1) % p.length];
        s += a.x * b.y - b.x * a.y;
    }
    return s / 2;
}
export const polyArea = (p: Pt[]) => Math.abs(signedArea(p));
export const meanPoint = (p: Pt[]): Pt => ({ x: p.reduce((a, q) => a + q.x, 0) / p.length, y: p.reduce((a, q) => a + q.y, 0) / p.length });

const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });

// ---------- polygons ----------
const orient = (a: Pt, b: Pt, c: Pt) => {
    const v = cross(sub(b, a), sub(c, a));
    return Math.abs(v) < 1e-9 ? 0 : Math.sign(v);
};
const onSegment = (a: Pt, b: Pt, c: Pt) => Math.min(a.x, b.x) - 1e-9 <= c.x && c.x <= Math.max(a.x, b.x) + 1e-9 && Math.min(a.y, b.y) - 1e-9 <= c.y && c.y <= Math.max(a.y, b.y) + 1e-9;
function segmentsTouch(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
    const o1 = orient(a, b, c);
    const o2 = orient(a, b, d);
    const o3 = orient(c, d, a);
    const o4 = orient(c, d, b);
    if (o1 !== o2 && o3 !== o4) return true;
    return (o1 === 0 && onSegment(a, b, c)) || (o2 === 0 && onSegment(a, b, d)) || (o3 === 0 && onSegment(c, d, a)) || (o4 === 0 && onSegment(c, d, b));
}

/** A proper polygon: 3 or more corners, no repeated corners, no corner on a straight line, and the sides never cross or touch. */
export function isProperPolygon(p: Pt[]): boolean {
    const n = p.length;
    if (n < 3) return false;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (dist(p[i], p[j]) < 1e-9) return false;
    for (let i = 0; i < n; i++) if (orient(p[i], p[(i + 1) % n], p[(i + 2) % n]) === 0) return false;
    for (let i = 0; i < n; i++) {
        for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) continue; // these two sides share a corner
            if (segmentsTouch(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return false;
        }
    }
    return true;
}

/** The angle at corner `v`, between the two sides to `a` and `b`, from 0° to 180°. */
export function angleAt(a: Pt, v: Pt, b: Pt): number {
    const u = sub(a, v);
    const w = sub(b, v);
    return (Math.atan2(Math.abs(cross(u, w)), dot(u, w)) * 180) / Math.PI;
}

/** Inside angles in degrees. A dent (concave corner) gives more than 180°. */
export function interiorAngles(p: Pt[]): number[] {
    const s = Math.sign(signedArea(p)) || 1;
    return p.map((v, i) => {
        const prev = p[(i + p.length - 1) % p.length];
        const next = p[(i + 1) % p.length];
        const u = sub(next, v);
        const w = sub(prev, v);
        let t = Math.atan2(s * cross(u, w), dot(u, w));
        if (t < 0) t += 2 * Math.PI;
        return (t * 180) / Math.PI;
    });
}

export const isConvex = (p: Pt[]) => interiorAngles(p).every((a) => a < 180 - 1e-6);
export const isRight = (deg: number) => near(deg, 90, 1e-6);
export const isParallel = (a1: Pt, a2: Pt, b1: Pt, b2: Pt) => {
    const u = sub(a2, a1);
    const w = sub(b2, b1);
    return Math.abs(cross(u, w)) <= 1e-9 * Math.hypot(u.x, u.y) * Math.hypot(w.x, w.y);
};
export const isPerpendicular = (a1: Pt, a2: Pt, b1: Pt, b2: Pt) => {
    const u = sub(a2, a1);
    const w = sub(b2, b1);
    return Math.abs(dot(u, w)) <= 1e-9 * Math.hypot(u.x, u.y) * Math.hypot(w.x, w.y);
};

export function isRegular(p: Pt[]): boolean {
    if (!isProperPolygon(p) || !isConvex(p)) return false;
    const s = sideLengths(p);
    const a = interiorAngles(p);
    return s.every((x) => near(x, s[0], 1e-6)) && a.every((x) => near(x, a[0], 1e-6));
}

const POLYGON_NAMES: Record<number, string> = { 3: "triangle", 4: "quadrilateral", 5: "pentagon", 6: "hexagon", 7: "heptagon", 8: "octagon", 9: "nonagon", 10: "decagon" };
export const polygonName = (sides: number) => POLYGON_NAMES[sides] ?? `${sides}-sided shape`;

export function regularPolygon(n: number, r: number, turnDeg = 0, c: Pt = { x: 0, y: 0 }): Pt[] {
    return Array.from({ length: n }, (_, i) => {
        const t = ((turnDeg + (360 * i) / n) * Math.PI) / 180;
        return { x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) };
    });
}

// ---------- quadrilaterals ----------
export type QuadFamily = "square" | "rectangle" | "rhombus" | "parallelogram" | "kite" | "trapezium";
export type QuadInfo = { names: QuadFamily[]; best: string };

/** Every family a four-sided shape belongs to (a square is also a rectangle, a rhombus, a parallelogram, a kite and a trapezium). */
export function classifyQuad(p: Pt[]): QuadInfo {
    if (p.length !== 4 || !isProperPolygon(p)) return { names: [], best: "not a proper four-sided shape" };
    const s = sideLengths(p);
    const eq = (a: number, b: number) => near(a, b, 1e-6);
    const kiteLike = (eq(s[0], s[1]) && eq(s[2], s[3])) || (eq(s[1], s[2]) && eq(s[3], s[0]));
    if (!isConvex(p)) return kiteLike ? { names: [], best: "dart" } : { names: [], best: "quadrilateral with a dent" };
    const rhombus = s.every((x) => eq(x, s[0]));
    const rectangle = interiorAngles(p).every(isRight);
    const par02 = isParallel(p[0], p[1], p[2], p[3]);
    const par13 = isParallel(p[1], p[2], p[3], p[0]);
    const names: QuadFamily[] = [];
    if (rhombus && rectangle) names.push("square");
    if (rectangle) names.push("rectangle");
    if (rhombus) names.push("rhombus");
    if (par02 && par13) names.push("parallelogram");
    if (kiteLike) names.push("kite");
    if (par02 || par13) names.push("trapezium");
    const best = names.includes("square") ? "square" : names.includes("rectangle") ? "rectangle" : names.includes("rhombus") ? "rhombus" : names.includes("parallelogram") ? "parallelogram" : names.includes("kite") ? "kite" : names.includes("trapezium") ? "trapezium" : "quadrilateral";
    return { names, best };
}
/** Both names of a trapezium, since the UK and the US swap them. */
export const TRAPEZIUM_NAME = "trapezium (US: trapezoid)";

export type TriangleInfo = { bySides: "equilateral" | "isosceles" | "scalene"; byAngles: "right" | "acute" | "obtuse" };
export function classifyTriangle(p: Pt[]): TriangleInfo | null {
    if (p.length !== 3 || !isProperPolygon(p)) return null;
    const s = sideLengths(p);
    const eq = (a: number, b: number) => near(a, b, 1e-6);
    const pairs = [eq(s[0], s[1]), eq(s[1], s[2]), eq(s[0], s[2])].filter(Boolean).length;
    const a = interiorAngles(p);
    return { bySides: pairs === 3 ? "equilateral" : pairs >= 1 ? "isosceles" : "scalene", byAngles: a.some(isRight) ? "right" : a.some((x) => x > 90 + 1e-6) ? "obtuse" : "acute" };
}

// ---------- angles ----------
export type AngleType = "zero" | "acute" | "right" | "obtuse" | "straight" | "reflex" | "full turn";
export function angleType(deg: number): AngleType {
    const d = ((deg % 360) + 360) % 360;
    if (deg !== 0 && d === 0) return "full turn";
    if (d === 0) return "zero";
    if (d < 90) return "acute";
    if (d === 90) return "right";
    if (d < 180) return "obtuse";
    if (d === 180) return "straight";
    return "reflex";
}
/** Turns as a fraction: 1/4 turn is 90°. */
export const turnToDegrees = (num: number, den: number) => (360 * num) / den;
export const missingOnLine = (known: number[]) => 180 - known.reduce((a, b) => a + b, 0);
export const missingInTriangle = (known: number[]) => 180 - known.reduce((a, b) => a + b, 0);
/** The smaller angle between the hour and minute hands. */
export function clockAngle(h: number, m: number): number {
    const hour = (h % 12) * 30 + m * 0.5;
    const minute = m * 6;
    const d = Math.abs(hour - minute) % 360;
    return Math.min(d, 360 - d);
}
/** A triangle with the given angles, as points (the first angle at the origin, on the base). */
export function triangleFromAngles(a: number, b: number, c: number, base = 1): Pt[] {
    const r = (d: number) => (d * Math.PI) / 180;
    const sideAB = base;
    const sideAC = (base * Math.sin(r(b))) / Math.sin(r(c));
    return [
        { x: 0, y: 0 },
        { x: sideAB, y: 0 },
        { x: sideAC * Math.cos(r(a)), y: sideAC * Math.sin(r(a)) },
    ];
}

// ---------- symmetry ----------
const reflectAcross = (q: Pt, c: Pt, theta: number): Pt => {
    const dx = q.x - c.x;
    const dy = q.y - c.y;
    const cs = Math.cos(2 * theta);
    const sn = Math.sin(2 * theta);
    return { x: c.x + dx * cs + dy * sn, y: c.y + dx * sn - dy * cs };
};
const rotateAbout = (q: Pt, c: Pt, theta: number): Pt => {
    const dx = q.x - c.x;
    const dy = q.y - c.y;
    return { x: c.x + dx * Math.cos(theta) - dy * Math.sin(theta), y: c.y + dx * Math.sin(theta) + dy * Math.cos(theta) };
};

/** Does `f` send the corners onto the corners and the sides onto the sides? */
function mapsOnto(p: Pt[], f: (q: Pt) => Pt): boolean {
    const n = p.length;
    const idx = p.map((q) => {
        const r = f(q);
        return p.findIndex((s) => dist(r, s) < 1e-6);
    });
    if (idx.some((i) => i < 0) || new Set(idx).size !== n) return false;
    const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
    const sides = new Set(p.map((_, i) => key(i, (i + 1) % n)));
    return p.every((_, i) => sides.has(key(idx[i], idx[(i + 1) % n])));
}

/** Is the line through `c` at `angleDeg` a line of symmetry? The reflection must map the shape onto itself. */
export function isSymmetryLine(p: Pt[], angleDeg: number, c: Pt = meanPoint(p)): boolean {
    const t = (angleDeg * Math.PI) / 180;
    return mapsOnto(p, (q) => reflectAcross(q, c, t));
}

/** All lines of symmetry of a polygon, as angles in [0°, 180°) through the middle point. */
export function symmetryLines(p: Pt[]): number[] {
    const c = meanPoint(p);
    const cands: number[] = [];
    const add = (t: number) => {
        let d = ((t * 180) / Math.PI) % 180;
        if (d < 0) d += 180;
        cands.push(d);
    };
    for (const v of p) if (dist(v, c) > 1e-9) add(Math.atan2(v.y - c.y, v.x - c.x));
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) add(Math.atan2(p[j].y - p[i].y, p[j].x - p[i].x) + Math.PI / 2);
    const found: number[] = [];
    for (const d of cands.sort((a, b) => a - b)) {
        if (found.some((f) => Math.abs(f - d) < 1e-6 || Math.abs(f - d) > 180 - 1e-6)) continue;
        if (isSymmetryLine(p, d, c)) found.push(d);
    }
    return found;
}

/** How many ways the shape fits onto itself in one full turn (1 means only the full turn). */
export function rotationalOrder(p: Pt[]): number {
    const c = meanPoint(p);
    for (let k = p.length; k >= 2; k--) if (mapsOnto(p, (q) => rotateAbout(q, c, (2 * Math.PI) / k))) return k;
    return 1;
}

// ---------- grid cells ----------
export type Cell = { x: number; y: number };
export const cellKey = (x: number, y: number) => `${x},${y}`;
export const parseCell = (k: string): Cell => {
    const [x, y] = k.split(",").map(Number);
    return { x, y };
};
export const sameCells = (a: string[], b: string[]) => a.length === new Set(a).size && b.length === new Set(b).size && a.length === b.length && a.every((k) => b.includes(k));

/** Edges of the tiles that touch the outside. This is the distance round the shape. */
export function cellsPerimeter(cells: string[]): number {
    const set = new Set(cells);
    let n = 0;
    for (const k of set) {
        const { x, y } = parseCell(k);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!set.has(cellKey(x + dx, y + dy))) n++;
    }
    return n;
}
export const cellsArea = (cells: string[]) => new Set(cells).size;
export function cellsConnected(cells: string[]): boolean {
    const set = new Set(cells);
    if (set.size === 0) return false;
    const seen = new Set<string>();
    const todo = [[...set][0]];
    while (todo.length) {
        const k = todo.pop()!;
        if (seen.has(k)) continue;
        seen.add(k);
        const { x, y } = parseCell(k);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const m = cellKey(x + dx, y + dy);
            if (set.has(m) && !seen.has(m)) todo.push(m);
        }
    }
    return seen.size === set.size;
}
export function pointInPolygon(q: Pt, p: Pt[]): boolean {
    let inside = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if (p[i].y > q.y !== p[j].y > q.y && q.x < ((p[j].x - p[i].x) * (q.y - p[i].y)) / (p[j].y - p[i].y) + p[i].x) inside = !inside;
    }
    return inside;
}
/** The unit squares whose middle point lies inside the polygon. */
export function polyCells(p: Pt[]): string[] {
    const xs = p.map((q) => q.x);
    const ys = p.map((q) => q.y);
    const out: string[] = [];
    for (let y = Math.floor(Math.min(...ys)); y < Math.ceil(Math.max(...ys)); y++) {
        for (let x = Math.floor(Math.min(...xs)); x < Math.ceil(Math.max(...xs)); x++) if (pointInPolygon({ x: x + 0.5, y: y + 0.5 }, p)) out.push(cellKey(x, y));
    }
    return out;
}
/** A point that has walked `d` along the outline of the polygon. */
export function pointAlong(p: Pt[], d: number): Pt {
    const total = perimeter(p);
    let left = ((d % total) + total) % total;
    for (let i = 0; i < p.length; i++) {
        const a = p[i];
        const b = p[(i + 1) % p.length];
        const len = dist(a, b);
        if (left <= len) return { x: a.x + ((b.x - a.x) * left) / len, y: a.y + ((b.y - a.y) * left) / len };
        left -= len;
    }
    return p[0];
}
/** Pick's theorem for a polygon whose corners are on the grid: area = inside points + edge points / 2 − 1. */
export function pickArea(p: Pt[]): number {
    const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
    let onEdge = 0;
    for (let i = 0; i < p.length; i++) {
        const a = p[i];
        const b = p[(i + 1) % p.length];
        onEdge += gcd(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    }
    const xs = p.map((q) => q.x);
    const ys = p.map((q) => q.y);
    let inside = 0;
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
        for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
            const onBorder = p.some((a, i) => {
                const b = p[(i + 1) % p.length];
                return orient(a, b, { x, y }) === 0 && onSegment(a, b, { x, y });
            });
            if (!onBorder && pointInPolygon({ x, y }, p)) inside++;
        }
    }
    return inside + onEdge / 2 - 1;
}

/** Mirror a set of painted squares on an n × n picture. "v" is a mirror standing in the middle (left ↔ right). */
export function mirrorCells(cells: string[], n: number, axis: "v" | "h"): string[] {
    return cells.map((k) => {
        const { x, y } = parseCell(k);
        return axis === "v" ? cellKey(n - 1 - x, y) : cellKey(x, n - 1 - y);
    });
}

// ---------- moves on a coordinate grid ----------
export const translate = (p: Pt[], dx: number, dy: number): Pt[] => p.map((q) => ({ x: q.x + dx, y: q.y + dy }));
/** Flip over the x-axis (up becomes down). */
export const reflectInXAxis = (p: Pt[]): Pt[] => p.map((q) => ({ x: q.x, y: -q.y + 0 }));
/** Flip over the y-axis (left becomes right). */
export const reflectInYAxis = (p: Pt[]): Pt[] => p.map((q) => ({ x: -q.x + 0, y: q.y }));
/** Quarter turn about a point. Anticlockwise is the usual way to turn on a graph. */
export const rotate90 = (p: Pt[], about: Pt, clockwise: boolean): Pt[] =>
    p.map((q) => {
        const dx = q.x - about.x;
        const dy = q.y - about.y;
        return clockwise ? { x: about.x + dy + 0, y: about.y - dx + 0 } : { x: about.x - dy + 0, y: about.y + dx + 0 };
    });
export const samePoints = (a: Pt[], b: Pt[]) => a.length === b.length && a.every((p) => b.some((q) => dist(p, q) < 1e-9)) && b.every((q) => a.some((p) => dist(p, q) < 1e-9));

export type MoveOp = "L" | "R" | "U" | "D" | "FX" | "FY" | "CW" | "CCW";
export const MOVE_LABEL: Record<MoveOp, string> = { L: "⬅ left 1", R: "➡ right 1", U: "⬆ up 1", D: "⬇ down 1", FX: "⇅ flip over the x-axis", FY: "⇄ flip over the y-axis", CW: "↻ turn ¼ clockwise", CCW: "↺ turn ¼ anticlockwise" };
export function applyOp(p: Pt[], op: MoveOp): Pt[] {
    switch (op) {
        case "L": return translate(p, -1, 0);
        case "R": return translate(p, 1, 0);
        case "U": return translate(p, 0, 1);
        case "D": return translate(p, 0, -1);
        case "FX": return reflectInXAxis(p);
        case "FY": return reflectInYAxis(p);
        case "CW": return rotate90(p, { x: 0, y: 0 }, true);
        case "CCW": return rotate90(p, { x: 0, y: 0 }, false);
    }
}
export const applyOps = (p: Pt[], ops: MoveOp[]) => ops.reduce(applyOp, p);

// ---------- cube nets ----------
export type FoldedNet = { ok: boolean; reason: string; faces: V3[][] };

type Hinge = { axis: "x" | "y"; h: number; sign: number };
const turn = (p: V3, hg: Hinge, ang: number): V3 => {
    const a = hg.sign * ang;
    const c = Math.cos(a);
    const s = Math.sin(a);
    if (hg.axis === "x") {
        const dy = p.y - hg.h;
        return { x: p.x, y: hg.h + dy * c - p.z * s, z: dy * s + p.z * c };
    }
    const dx = p.x - hg.h;
    return { x: hg.h + dx * c + p.z * s, y: p.y, z: -dx * s + p.z * c };
};

/**
 * Folds six squares as if they were paper. The first square (top-left) stays on the table; every other square turns up
 * round the edge it shares with the square it hangs from. `t` goes from 0 (flat) to 1 (all the way folded, 90° each).
 */
export function foldNet(cells: string[], t = 1): FoldedNet {
    const set = new Set(cells);
    const empty: V3[][] = [];
    if (set.size !== cells.length) return { ok: false, reason: "Some squares are drawn twice.", faces: empty };
    if (set.size !== 6) return { ok: false, reason: `A cube has 6 faces, but there ${set.size === 1 ? "is" : "are"} ${set.size} square${set.size === 1 ? "" : "s"}.`, faces: empty };
    if (!cellsConnected(cells)) return { ok: false, reason: "The squares must touch along whole edges.", faces: empty };
    const list = cells.map(parseCell).sort((a, b) => a.y - b.y || a.x - b.x);
    const root = list[0];
    const parent = new Map<string, string | null>([[cellKey(root.x, root.y), null]]);
    const order = [cellKey(root.x, root.y)];
    for (let i = 0; i < order.length; i++) {
        const { x, y } = parseCell(order[i]);
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
            const m = cellKey(x + dx, y + dy);
            if (set.has(m) && !parent.has(m)) {
                parent.set(m, order[i]);
                order.push(m);
            }
        }
    }
    const hinge = new Map<string, Hinge>();
    for (const k of order) {
        const par = parent.get(k);
        if (!par) continue;
        const a = parseCell(k);
        const b = parseCell(par);
        if (a.x !== b.x) {
            const h = Math.max(a.x, b.x);
            hinge.set(k, { axis: "y", h, sign: -Math.sign(a.x + 0.5 - h) });
        } else {
            const h = Math.max(a.y, b.y);
            hinge.set(k, { axis: "x", h, sign: Math.sign(a.y + 0.5 - h) });
        }
    }
    const fold = (k: string, p: V3): V3 => {
        let q = p;
        for (let g: string | null = k; g && parent.get(g); g = parent.get(g)!) q = turn(q, hinge.get(g)!, (t * Math.PI) / 2);
        return q;
    };
    const corners = (c: Cell): V3[] => [{ x: c.x, y: c.y, z: 0 }, { x: c.x + 1, y: c.y, z: 0 }, { x: c.x + 1, y: c.y + 1, z: 0 }, { x: c.x, y: c.y + 1, z: 0 }];
    const faces = list.map((c) => corners(c).map((p) => fold(cellKey(c.x, c.y), p)));
    if (t < 1 - 1e-9) return { ok: true, reason: "", faces };
    // Squares that touch in the flat net must still share their edge once folded.
    for (const k of set) {
        const a = parseCell(k);
        for (const [dx, dy] of [[1, 0], [0, 1]]) {
            const m = cellKey(a.x + dx, a.y + dy);
            if (!set.has(m)) continue;
            const ends: V3[] = dx ? [{ x: a.x + 1, y: a.y, z: 0 }, { x: a.x + 1, y: a.y + 1, z: 0 }] : [{ x: a.x, y: a.y + 1, z: 0 }, { x: a.x + 1, y: a.y + 1, z: 0 }];
            for (const e of ends) {
                const p = fold(k, e);
                const q = fold(m, e);
                if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 1e-6) return { ok: false, reason: "Squares that touch in the net pull apart when folded.", faces };
            }
        }
    }
    const want = new Set([[0.5, 0.5, 0], [0.5, 0.5, 1], [0, 0.5, 0.5], [1, 0.5, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5]].map(([x, y, z]) => `${x + root.x},${y + root.y},${z}`));
    const got = faces.map((f) => {
        const cx = f.reduce((a, p) => a + p.x, 0) / 4;
        const cy = f.reduce((a, p) => a + p.y, 0) / 4;
        const cz = f.reduce((a, p) => a + p.z, 0) / 4;
        return `${Math.round(cx * 2) / 2},${Math.round(cy * 2) / 2},${Math.round(cz * 2) / 2}`;
    });
    if (new Set(got).size < 6 || got.some((g) => !want.has(g))) return { ok: false, reason: "Two squares land on the same face, so one face of the cube is left open.", faces };
    return { ok: true, reason: "", faces };
}
export const foldsToCube = (cells: string[]) => foldNet(cells, 1).ok;

/** Turn a picture made of # and . into cells. */
export function cellsFromRows(rows: string[]): string[] {
    const out: string[] = [];
    rows.forEach((row, y) => [...row].forEach((ch, x) => ch === "#" && out.push(cellKey(x, y))));
    return out;
}
