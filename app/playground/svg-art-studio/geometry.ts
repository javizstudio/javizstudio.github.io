// Geometry for the SVG subset: transforms, path parsing, flattening curves, strokes, areas and boxes.

export type Pt = [number, number];
export type Mat = [number, number, number, number, number, number]; // a b c d e f, like SVG matrix()
export type Sub = { pts: Pt[]; closed: boolean };

export const IDENT: Mat = [1, 0, 0, 1, 0, 0];

/** m applied after n (the point goes through n first) */
export const mul = (m: Mat, n: Mat): Mat => [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m: Mat, x: number, y: number): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const det = (m: Mat) => m[0] * m[3] - m[1] * m[2];
export function invert(m: Mat): Mat | null {
    const d = det(m);
    if (Math.abs(d) < 1e-12) return null;
    return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
}
export const translate = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
export const scaleM = (sx: number, sy = sx): Mat => [sx, 0, 0, sy, 0, 0];
export const rotate = (deg: number, cx = 0, cy = 0): Mat => {
    const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    return mul(translate(cx, cy), mul([c, s, -s, c, 0, 0], translate(-cx, -cy)));
};
/** How much the matrix stretches lengths, on average */
export const scaleOf = (m: Mat) => Math.sqrt(Math.abs(det(m)));

export const num = (s: string | undefined, fallback = 0): number => {
    if (s === undefined) return fallback;
    const v = parseFloat(s);
    return Number.isFinite(v) ? v : fallback;
};

export function parseNumbers(s: string): number[] | null {
    const out: number[] = [];
    const re = /[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;
    const rest = s.replace(re, (m) => {
        out.push(parseFloat(m));
        return " ";
    });
    return /^[\s,]*$/.test(rest) ? out : null;
}

/** Reads transform="translate(…) rotate(…)…". Null when it cannot be read. */
export function parseTransform(s: string | undefined): Mat | null {
    if (!s || !s.trim()) return IDENT;
    const re = /\s*,?\s*([a-zA-Z]+)\s*\(([^)]*)\)/y;
    let m: Mat = IDENT;
    let pos = 0;
    const t = s.trim();
    re.lastIndex = 0;
    while (pos < t.length) {
        re.lastIndex = pos;
        const r = re.exec(t);
        if (!r) return null;
        pos = re.lastIndex;
        const a = parseNumbers(r[2]);
        if (!a) return null;
        let k: Mat;
        switch (r[1]) {
            case "translate":
                if (a.length < 1 || a.length > 2) return null;
                k = translate(a[0], a[1] ?? 0);
                break;
            case "scale":
                if (a.length < 1 || a.length > 2) return null;
                k = scaleM(a[0], a[1] ?? a[0]);
                break;
            case "rotate":
                if (a.length !== 1 && a.length !== 3) return null;
                k = rotate(a[0], a[1] ?? 0, a[2] ?? 0);
                break;
            case "skewX":
                if (a.length !== 1) return null;
                k = [1, 0, Math.tan((a[0] * Math.PI) / 180), 1, 0, 0];
                break;
            case "skewY":
                if (a.length !== 1) return null;
                k = [1, Math.tan((a[0] * Math.PI) / 180), 0, 1, 0, 0];
                break;
            case "matrix":
                if (a.length !== 6) return null;
                k = a as Mat;
                break;
            default:
                return null;
        }
        m = mul(m, k);
    }
    return m;
}

// ---------------------------------------------------------------- paths

export type Seg =
    | { t: "M"; x: number; y: number }
    | { t: "L"; x: number; y: number }
    | { t: "Q"; x1: number; y1: number; x: number; y: number }
    | { t: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
    | { t: "A"; rx: number; ry: number; rot: number; large: boolean; sweep: boolean; x: number; y: number }
    | { t: "Z" };

export type PathInfo = { segs: Seg[]; letters: string[]; error?: string };

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/** Parses a path "d" into absolute segments. `letters` lists the command letters the player wrote (upper case). */
export function parsePath(d: string): PathInfo {
    const segs: Seg[] = [];
    const letters: string[] = [];
    const s = d;
    let i = 0;
    const ws = () => {
        while (i < s.length && /[\s,]/.test(s[i])) i++;
    };
    const readNum = (): number | null => {
        ws();
        const m = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(s.slice(i, i + 40));
        if (!m) return null;
        i += m[0].length;
        return parseFloat(m[0]);
    };
    const readFlag = (): boolean | null => {
        ws();
        if (s[i] === "0" || s[i] === "1") return s[i++] === "1";
        return null;
    };
    let cx = 0, cy = 0, sx = 0, sy = 0;
    let lastC: Pt | null = null; // last cubic control, for S
    let lastQ: Pt | null = null; // last quad control, for T
    let cmd = "";
    let first = true;
    const err = (m: string): PathInfo => ({ segs, letters, error: m });
    for (;;) {
        ws();
        if (i >= s.length) break;
        const ch = s[i];
        if (/[a-zA-Z]/.test(ch)) {
            if (!/[MmLlHhVvCcSsQqTtAaZz]/.test(ch)) return err(`"${ch}" is not a path command. Use M L H V C S Q T A Z.`);
            cmd = ch;
            i++;
            letters.push(ch.toUpperCase());
        } else if (!cmd || /[Zz]/.test(cmd)) {
            return err(first ? "A path must start with M (move to)." : "There are extra numbers after Z. Start a new command letter.");
        }
        if (first && cmd.toUpperCase() !== "M") return err("A path must start with M (move to).");
        first = false;
        const up = cmd.toUpperCase();
        const rel = cmd !== up;
        if (up === "Z") {
            segs.push({ t: "Z" });
            cx = sx;
            cy = sy;
            lastC = lastQ = null;
            continue;
        }
        const need = ARGS[up];
        const a: number[] = [];
        for (let k = 0; k < need; k++) {
            const v = up === "A" && (k === 3 || k === 4) ? readFlag() : readNum();
            if (v === null) return err(`The ${cmd} command needs ${need} numbers.`);
            a.push(typeof v === "boolean" ? (v ? 1 : 0) : v);
        }
        const ox = rel ? cx : 0, oy = rel ? cy : 0;
        switch (up) {
            case "M":
                cx = a[0] + ox;
                cy = a[1] + oy;
                sx = cx;
                sy = cy;
                segs.push({ t: "M", x: cx, y: cy });
                cmd = rel ? "l" : "L"; // extra pairs are lines
                lastC = lastQ = null;
                break;
            case "L":
                cx = a[0] + ox;
                cy = a[1] + oy;
                segs.push({ t: "L", x: cx, y: cy });
                lastC = lastQ = null;
                break;
            case "H":
                cx = a[0] + ox;
                segs.push({ t: "L", x: cx, y: cy });
                lastC = lastQ = null;
                break;
            case "V":
                cy = a[0] + oy;
                segs.push({ t: "L", x: cx, y: cy });
                lastC = lastQ = null;
                break;
            case "Q": {
                const x1 = a[0] + ox, y1 = a[1] + oy;
                cx = a[2] + ox;
                cy = a[3] + oy;
                segs.push({ t: "Q", x1, y1, x: cx, y: cy });
                lastQ = [x1, y1];
                lastC = null;
                break;
            }
            case "T": {
                const x1: number = lastQ ? 2 * cx - (lastQ as Pt)[0] : cx, y1: number = lastQ ? 2 * cy - (lastQ as Pt)[1] : cy;
                cx = a[0] + ox;
                cy = a[1] + oy;
                segs.push({ t: "Q", x1, y1, x: cx, y: cy });
                lastQ = [x1, y1];
                lastC = null;
                break;
            }
            case "C": {
                const x1 = a[0] + ox, y1 = a[1] + oy, x2 = a[2] + ox, y2 = a[3] + oy;
                cx = a[4] + ox;
                cy = a[5] + oy;
                segs.push({ t: "C", x1, y1, x2, y2, x: cx, y: cy });
                lastC = [x2, y2];
                lastQ = null;
                break;
            }
            case "S": {
                const x1: number = lastC ? 2 * cx - (lastC as Pt)[0] : cx, y1: number = lastC ? 2 * cy - (lastC as Pt)[1] : cy;
                const x2 = a[0] + ox, y2 = a[1] + oy;
                cx = a[2] + ox;
                cy = a[3] + oy;
                segs.push({ t: "C", x1, y1, x2, y2, x: cx, y: cy });
                lastC = [x2, y2];
                lastQ = null;
                break;
            }
            case "A": {
                const x = a[5] + ox, y = a[6] + oy;
                segs.push({ t: "A", rx: a[0], ry: a[1], rot: a[2], large: a[3] === 1, sweep: a[4] === 1, x, y });
                cx = x;
                cy = y;
                lastC = lastQ = null;
                break;
            }
        }
    }
    if (!segs.length) return err("The path is empty. Start with M x y.");
    return { segs, letters };
}

/** Points along an SVG arc, start point excluded */
export function arcPoints(x0: number, y0: number, rx: number, ry: number, rotDeg: number, large: boolean, sweep: boolean, x: number, y: number, steps = 32): Pt[] {
    if ((x0 === x && y0 === y) || rx === 0 || ry === 0) return [[x, y]];
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    const phi = (rotDeg * Math.PI) / 180, cp = Math.cos(phi), sp = Math.sin(phi);
    const dx = (x0 - x) / 2, dy = (y0 - y) / 2;
    const x1 = cp * dx + sp * dy, y1 = -sp * dx + cp * dy;
    const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
    if (lam > 1) {
        rx *= Math.sqrt(lam);
        ry *= Math.sqrt(lam);
    }
    const num2 = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
    const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
    const coef = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num2 / den));
    const cxp = (coef * rx * y1) / ry, cyp = (-coef * ry * x1) / rx;
    const cx = cp * cxp - sp * cyp + (x0 + x) / 2, cy = sp * cxp + cp * cyp + (y0 + y) / 2;
    const ang = (ux: number, uy: number, vx: number, vy: number) => {
        const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
        return a;
    };
    const th1 = ang(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry);
    let dth = ang((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry);
    if (!sweep && dth > 0) dth -= 2 * Math.PI;
    else if (sweep && dth < 0) dth += 2 * Math.PI;
    const n = Math.max(2, Math.ceil((Math.abs(dth) / (2 * Math.PI)) * steps));
    const out: Pt[] = [];
    for (let k = 1; k <= n; k++) {
        const t = th1 + (dth * k) / n;
        const ex = rx * Math.cos(t), ey = ry * Math.sin(t);
        out.push([cp * ex - sp * ey + cx, sp * ex + cp * ey + cy]);
    }
    out[out.length - 1] = [x, y];
    return out;
}

/** Turns segments into polylines. `steps` is how many pieces a curve gets. */
export function flatten(segs: Seg[], steps = 24): Sub[] {
    const subs: Sub[] = [];
    let cur: Sub | null = null;
    let cx = 0, cy = 0, sx = 0, sy = 0;
    const begin = (x: number, y: number) => {
        cur = { pts: [[x, y]], closed: false };
        subs.push(cur);
    };
    for (const g of segs) {
        if (g.t === "M") {
            cx = sx = g.x;
            cy = sy = g.y;
            begin(cx, cy);
            continue;
        }
        if (g.t === "Z") {
            if (cur) (cur as Sub).closed = true;
            cx = sx;
            cy = sy;
            cur = null;
            continue;
        }
        if (!cur) begin(cx, cy);
        const c = cur as unknown as Sub;
        if (g.t === "L") c.pts.push([g.x, g.y]);
        else if (g.t === "Q") {
            for (let k = 1; k <= steps; k++) {
                const t = k / steps, u = 1 - t;
                c.pts.push([u * u * cx + 2 * u * t * g.x1 + t * t * g.x, u * u * cy + 2 * u * t * g.y1 + t * t * g.y]);
            }
        } else if (g.t === "C") {
            for (let k = 1; k <= steps; k++) {
                const t = k / steps, u = 1 - t;
                c.pts.push([
                    u * u * u * cx + 3 * u * u * t * g.x1 + 3 * u * t * t * g.x2 + t * t * t * g.x,
                    u * u * u * cy + 3 * u * u * t * g.y1 + 3 * u * t * t * g.y2 + t * t * t * g.y,
                ]);
            }
        } else if (g.t === "A") {
            for (const p of arcPoints(cx, cy, g.rx, g.ry, g.rot, g.large, g.sweep, g.x, g.y, steps * 2)) c.pts.push(p);
        }
        cx = g.x;
        cy = g.y;
    }
    return subs;
}

export function ellipseSub(cx: number, cy: number, rx: number, ry: number, steps = 48): Sub {
    const pts: Pt[] = [];
    for (let k = 0; k < steps; k++) {
        const t = (2 * Math.PI * k) / steps;
        pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
    }
    return { pts, closed: true };
}

export function roundRectSub(x: number, y: number, w: number, h: number, rx: number, ry: number): Sub {
    if (rx <= 0 || ry <= 0) {
        return { pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true };
    }
    const pts: Pt[] = [];
    const corner = (ccx: number, ccy: number, a0: number) => {
        for (let k = 0; k <= 8; k++) {
            const a = a0 + (Math.PI / 2) * (k / 8);
            pts.push([ccx + rx * Math.cos(a), ccy + ry * Math.sin(a)]);
        }
    };
    corner(x + w - rx, y + ry, -Math.PI / 2);
    corner(x + w - rx, y + h - ry, 0);
    corner(x + rx, y + h - ry, Math.PI / 2);
    corner(x + rx, y + ry, Math.PI);
    return { pts, closed: true };
}

export const transformSubs = (subs: Sub[], m: Mat): Sub[] => subs.map((s) => ({ closed: s.closed, pts: s.pts.map((p) => apply(m, p[0], p[1])) }));

// ---------------------------------------------------------------- measuring

export const signedArea = (pts: Pt[]) => {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
};

/** Area of the filled shape. Each subpath counts on its own (holes are not subtracted). */
export const areaOf = (subs: Sub[]) => subs.reduce((s, sub) => s + Math.abs(signedArea(sub.pts)), 0);

export type Box = [number, number, number, number]; // x0 y0 x1 y1
export function boxOf(polys: Pt[][]): Box | null {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of polys) for (const [x, y] of p) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
    }
    return x0 === Infinity ? null : [x0, y0, x1, y1];
}

export function pointInPoly(pts: Pt[], x: number, y: number): boolean {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

// ---------------------------------------------------------------- strokes

export type StrokeOpts = { width: number; cap: "butt" | "round" | "square"; join: "miter" | "round" | "bevel"; miterLimit: number };

const orient = (p: Pt[]): Pt[] => (signedArea(p) < 0 ? [...p].reverse() : p);
const disc = (c: Pt, r: number): Pt[] => ellipseSub(c[0], c[1], r, r, 20).pts;

/** The outline of a stroke as pieces that all wind the same way (fill them together with non-zero). */
export function strokePolys(subs: Sub[], o: StrokeOpts): Pt[][] {
    const h = o.width / 2;
    const out: Pt[][] = [];
    if (h <= 0) return out;
    for (const sub of subs) {
        let pts: Pt[] = sub.pts.filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-9);
        if (sub.closed && pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts = pts.slice(0, -1);
        if (pts.length === 1) {
            if (o.cap === "round") out.push(disc(pts[0], h));
            else if (o.cap === "square") out.push([[pts[0][0] - h, pts[0][1] - h], [pts[0][0] + h, pts[0][1] - h], [pts[0][0] + h, pts[0][1] + h], [pts[0][0] - h, pts[0][1] + h]]);
            continue;
        }
        if (pts.length < 2) continue;
        const closed = sub.closed && pts.length > 2;
        const n = pts.length;
        const segCount = closed ? n : n - 1;
        const dirs: Pt[] = [];
        for (let i = 0; i < segCount; i++) {
            const a = pts[i], b = pts[(i + 1) % n];
            const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
            dirs.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]);
        }
        for (let i = 0; i < segCount; i++) {
            let a = pts[i], b = pts[(i + 1) % n];
            const d = dirs[i];
            if (!closed && o.cap === "square") {
                if (i === 0) a = [a[0] - d[0] * h, a[1] - d[1] * h];
                if (i === segCount - 1) b = [b[0] + d[0] * h, b[1] + d[1] * h];
            }
            const nx = -d[1] * h, ny = d[0] * h;
            out.push(orient([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]));
        }
        if (!closed && o.cap === "round") {
            out.push(disc(pts[0], h));
            out.push(disc(pts[n - 1], h));
        }
        // joins
        const joinAt = (p: Pt, d0: Pt, d1: Pt) => {
            const cross = d0[0] * d1[1] - d0[1] * d1[0];
            const dot = d0[0] * d1[0] + d0[1] * d1[1];
            if (Math.abs(cross) < 1e-9 && dot > 0) return;
            if (o.join === "round") {
                out.push(disc(p, h));
                return;
            }
            const side = cross > 0 ? -1 : 1;
            const a: Pt = [p[0] + side * -d0[1] * h, p[1] + side * d0[0] * h];
            const b: Pt = [p[0] + side * -d1[1] * h, p[1] + side * d1[0] * h];
            const cosHalf = Math.sqrt(Math.max(0, (1 + dot) / 2));
            const ratio = cosHalf > 1e-9 ? 1 / cosHalf : Infinity;
            if (o.join === "miter" && ratio <= o.miterLimit) {
                const mx = a[0] + b[0] - 2 * p[0], my = a[1] + b[1] - 2 * p[1];
                const ml = Math.hypot(mx, my);
                if (ml > 1e-9) {
                    const tip: Pt = [p[0] + (mx / ml) * h * ratio, p[1] + (my / ml) * h * ratio];
                    out.push(orient([p, a, tip, b]));
                    return;
                }
            }
            out.push(orient([p, a, b]));
        };
        for (let i = 1; i < segCount; i++) joinAt(pts[i], dirs[i - 1], dirs[i]);
        if (closed) joinAt(pts[0], dirs[segCount - 1], dirs[0]);
    }
    return out;
}
