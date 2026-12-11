// Stroke paths for any kana in the game, and the check that decides if a drawn stroke matches.
//   Voiced kana (が, ぱ) = the base kana, smaller, plus the two ticks or the circle.
//   Yoon (きゃ) = the base kana, then the small や/ゆ/よ.

import { HIRA_STROKES, KATA_STROKES, MARKS } from "./stroke-data";

export type Pt = { x: number; y: number };

const SMALL_FROM: Record<string, string> = { ゃ: "や", ゅ: "ゆ", ょ: "よ", っ: "つ", ャ: "ヤ", ュ: "ユ", ョ: "ヨ", ッ: "ツ" };
const MARK_DAKUTEN = "\u3099";
const MARK_HANDAKUTEN = "\u309a";

// ---------- paths ----------
type Cmd = { c: string; n: number[] };
const ARGS: Record<string, number> = { M: 2, L: 2, C: 6, Q: 4 };

export function parsePath(d: string): Cmd[] {
    const out: Cmd[] = [];
    for (const m of d.matchAll(/([MLCQ])([^MLCQ]*)/g)) {
        const n = m[2].trim().split(/\s+/).filter(Boolean).map(Number);
        if (n.some((v) => !Number.isFinite(v)) || n.length !== ARGS[m[1]]) throw new Error(`bad path piece "${m[0]}"`);
        out.push({ c: m[1], n });
    }
    return out;
}
const fmt = (v: number) => String(Math.round(v * 10) / 10);
/** Scale a path by s, then move it by (tx, ty) */
export function transformPath(d: string, s: number, tx: number, ty: number): string {
    return parsePath(d)
        .map(({ c, n }) => c + n.map((v, i) => fmt(v * s + (i % 2 === 0 ? tx : ty))).join(" "))
        .join(" ");
}

/** Points along a path. Curves are cut into 16 steps each. */
export function flatten(d: string): Pt[] {
    const pts: Pt[] = [];
    let cur: Pt = { x: 0, y: 0 };
    for (const { c, n } of parsePath(d)) {
        if (c === "M" || c === "L") {
            cur = { x: n[0], y: n[1] };
            pts.push(cur);
        } else if (c === "C") {
            const [x1, y1, x2, y2, x, y] = n;
            for (let i = 1; i <= 16; i++) {
                const t = i / 16, u = 1 - t;
                pts.push({
                    x: u * u * u * cur.x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x,
                    y: u * u * u * cur.y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y,
                });
            }
            cur = { x, y };
        } else {
            const [x1, y1, x, y] = n;
            for (let i = 1; i <= 16; i++) {
                const t = i / 16, u = 1 - t;
                pts.push({ x: u * u * cur.x + 2 * u * t * x1 + t * t * x, y: u * u * cur.y + 2 * u * t * y1 + t * t * y });
            }
            cur = { x, y };
        }
    }
    return pts;
}
export const pathLength = (pts: Pt[]) => pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);

/** n points spread evenly along the line (by distance walked) */
export function resample(pts: Pt[], n: number): Pt[] {
    if (pts.length === 0) return [];
    if (pts.length === 1) return Array.from({ length: n }, () => pts[0]);
    const total = pathLength(pts);
    if (total === 0) return Array.from({ length: n }, () => pts[0]);
    const out: Pt[] = [pts[0]];
    let walked = 0;
    let seg = 1;
    for (let k = 1; k < n - 1; k++) {
        const want = (total * k) / (n - 1);
        while (seg < pts.length - 1 && walked + Math.hypot(pts[seg].x - pts[seg - 1].x, pts[seg].y - pts[seg - 1].y) < want) {
            walked += Math.hypot(pts[seg].x - pts[seg - 1].x, pts[seg].y - pts[seg - 1].y);
            seg++;
        }
        const a = pts[seg - 1], b = pts[seg];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const f = Math.min(1, Math.max(0, (want - walked) / len));
        out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    }
    out.push(pts[pts.length - 1]);
    return out;
}

// ---------- strokes of a kana ----------
function glyph(c: string): string[] {
    const direct = HIRA_STROKES[c] ?? KATA_STROKES[c];
    if (direct) return direct;
    const small = SMALL_FROM[c];
    if (small) return glyph(small).map((d) => transformPath(d, 0.55, 22, 36));
    const parts = [...c.normalize("NFD")];
    if (parts.length === 2 && (parts[1] === MARK_DAKUTEN || parts[1] === MARK_HANDAKUTEN)) {
        const base = glyph(parts[0]).map((d) => transformPath(d, 0.8, 2, 16));
        return [...base, ...(parts[1] === MARK_DAKUTEN ? MARKS.dakuten : MARKS.handakuten)];
    }
    throw new Error(`no strokes for ${c}`);
}

/** The strokes of one kana, or of a yoon pair like きゃ, in writing order */
export function strokesFor(ch: string): string[] {
    const chars = [...ch];
    if (chars.length === 1) return glyph(ch);
    if (chars.length === 2 && SMALL_FROM[chars[1]]) {
        return [...glyph(chars[0]).map((d) => transformPath(d, 0.68, 0, 8)), ...glyph(chars[1]).map((d) => transformPath(d, 0.4, 50, 46))];
    }
    throw new Error(`no strokes for ${ch}`);
}
export const strokeCount = (ch: string) => strokesFor(ch).length;
/** Kana you can trace one stroke at a time: every single kana, voiced ones included */
export const canTrace = (ch: string) => [...ch].length === 1;

// ---------- does a drawn stroke match? ----------
const SAMPLES = 24;
export const TOL = { start: 22, end: 20, mean: 10 };

/** Is `drawn` a good copy of the guide stroke `refPath`? Direction counts: a stroke drawn backwards fails. */
export function matchStroke(drawn: Pt[], refPath: string): boolean {
    if (drawn.length < 2) return false;
    const ref = flatten(refPath);
    const refLen = pathLength(ref);
    const len = pathLength(drawn);
    if (len < Math.max(5, refLen * 0.5) || len > refLen * 2.2 + 20) return false;
    const u = resample(drawn, SAMPLES);
    const r = resample(ref, SAMPLES);
    const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
    if (d(u[0], r[0]) > TOL.start || d(u[SAMPLES - 1], r[SAMPLES - 1]) > TOL.end) return false;
    const mean = u.reduce((sum, p, i) => sum + d(p, r[i]), 0) / SAMPLES;
    return mean <= TOL.mean;
}

/** All strokes of a kana, in order: true only if every stroke matches the guide for its place */
export function matchKana(ch: string, drawn: Pt[][]): boolean {
    const guide = strokesFor(ch);
    return drawn.length === guide.length && guide.every((g, i) => matchStroke(drawn[i], g));
}
