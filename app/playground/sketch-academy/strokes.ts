// Sketch Academy: makes hand-like strokes from code. Used by the demos ("watch me") and by the tests as example
// drawings: a good attempt and a bad attempt for every drill.

import { ellipsePoints, mk, rad, type Pt } from "./geom";
import { mulberry32, type Grade, type Stroke } from "./paper";
import type { Rect } from "./score";

export type StrokeOpts = { p?: number; speed?: number; grade?: Grade };

/** A line from a to b that wanders sideways by up to `amp` pixels in a slow wave, like a nervous hand. */
export function wavy(a: Pt, b: Pt, amp: number, o: StrokeOpts & { seed?: number; waves?: number } = {}): Stroke {
    const rnd = mulberry32(o.seed ?? 1);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(4, Math.ceil(len / 5));
    const ph = rnd() * 6.28;
    const waves = o.waves ?? 2.5;
    const nx = -(b[1] - a[1]) / (len || 1);
    const ny = (b[0] - a[0]) / (len || 1);
    const pts: Pt[] = [];
    for (let i = 0; i <= n; i++) {
        const u = i / n;
        const off = amp * Math.sin(u * waves * Math.PI * 2 + ph) * Math.sin(u * Math.PI) + (rnd() - 0.5) * amp * 0.15;
        pts.push([a[0] + (b[0] - a[0]) * u + nx * off, a[1] + (b[1] - a[1]) * u + ny * off]);
    }
    return mk(pts, o);
}

/** A closed or open path through points with a little noise */
export function through(path: Pt[], noise = 0.8, o: StrokeOpts & { seed?: number } = {}): Stroke {
    const rnd = mulberry32(o.seed ?? 5);
    const dense: Pt[] = [];
    for (let i = 1; i < path.length; i++) {
        const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
        const n = Math.max(1, Math.ceil(d / 5));
        for (let k = 0; k < n; k++) dense.push([path[i - 1][0] + ((path[i][0] - path[i - 1][0]) * k) / n, path[i - 1][1] + ((path[i][1] - path[i - 1][1]) * k) / n]);
    }
    dense.push(path[path.length - 1]);
    return mk(dense.map((p) => [p[0] + (rnd() - 0.5) * 2 * noise, p[1] + (rnd() - 0.5) * 2 * noise] as Pt), o);
}

/** An ellipse drawn in one stroke that overshoots its start a little */
export function ellipseStroke(cx: number, cy: number, a: number, b: number, angle: number, o: StrokeOpts & { noise?: number; seed?: number; sweep?: number } = {}): Stroke {
    const rnd = mulberry32(o.seed ?? 9);
    const n = Math.max(24, Math.ceil(((a + b) * Math.PI) / 5));
    const noise = o.noise ?? 0.6;
    return mk(ellipsePoints(cx, cy, a, b, angle, n, -30, o.sweep ?? 390).map((p) => [p[0] + (rnd() - 0.5) * noise * 2, p[1] + (rnd() - 0.5) * noise * 2] as Pt), o);
}

/** Cut an endless line (a point and a direction) down to the part inside a rectangle. Returns the two ends or null. */
export function clipLine(p: Pt, dir: Pt, r: Rect): [Pt, Pt] | null {
    let t0 = -1e9;
    let t1 = 1e9;
    const lims: [number, number, number, number][] = [
        [p[0], dir[0], r.x, r.x + r.w],
        [p[1], dir[1], r.y, r.y + r.h],
    ];
    for (const [q, d, lo, hi] of lims) {
        if (Math.abs(d) < 1e-9) {
            if (q < lo || q > hi) return null;
            continue;
        }
        const a = (lo - q) / d;
        const b = (hi - q) / d;
        t0 = Math.max(t0, Math.min(a, b));
        t1 = Math.min(t1, Math.max(a, b));
    }
    if (t1 - t0 < 4) return null;
    return [
        [p[0] + dir[0] * t0, p[1] + dir[1] * t0],
        [p[0] + dir[0] * t1, p[1] + dir[1] * t1],
    ];
}

/** Parallel hatching lines across a rectangle. gapJitter 0 is a ruler, 0.4 is a steady hand. */
export function hatchLines(r: Rect, angle: number, gap: number, o: StrokeOpts & { gapJitter?: number; angleJitter?: number; wobble?: number; seed?: number; inset?: number } = {}): Stroke[] {
    const rnd = mulberry32(o.seed ?? 4);
    const inset = o.inset ?? 3;
    const box: Rect = { x: r.x + inset, y: r.y + inset, w: r.w - 2 * inset, h: r.h - 2 * inset };
    const th = rad(angle);
    const n: Pt = [-Math.sin(th), Math.cos(th)];
    const corners: Pt[] = [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]];
    const proj = corners.map((c) => c[0] * n[0] + c[1] * n[1]);
    let off = Math.min(...proj) + gap * 0.5;
    const out: Stroke[] = [];
    let i = 0;
    while (off < Math.max(...proj)) {
        const aj = (o.angleJitter ?? 0) * (rnd() - 0.5) * 2;
        const dd: Pt = [Math.cos(th + rad(aj)), Math.sin(th + rad(aj))];
        const cn = (box.x + box.w / 2) * n[0] + (box.y + box.h / 2) * n[1];
        const seg = clipLine([box.x + box.w / 2 + n[0] * (off - cn), box.y + box.h / 2 + n[1] * (off - cn)], dd, box);
        if (seg) {
            const s = (o.wobble ?? 0) > 0 ? wavy(seg[0], seg[1], o.wobble ?? 0, { ...o, seed: (o.seed ?? 4) + i, waves: 1.5 }) : mk([seg[0], [(seg[0][0] + seg[1][0]) / 2, (seg[0][1] + seg[1][1]) / 2], seg[1]], o);
            out.push(s);
        }
        off += gap * (1 + (o.gapJitter ?? 0) * (rnd() - 0.5) * 2);
        i++;
    }
    return out;
}

/** Tap dots inside a rectangle, like stippling */
export function stipple(r: Rect, count: number, o: StrokeOpts & { seed?: number } = {}): Stroke[] {
    const rnd = mulberry32(o.seed ?? 11);
    return Array.from({ length: count }, () => {
        const x = r.x + 3 + rnd() * (r.w - 6);
        const y = r.y + 3 + rnd() * (r.h - 6);
        return mk([[x, y], [x + 0.6, y + 0.4]], { ...o, speed: 40 });
    });
}

/** A scribble of stump strokes over a rectangle */
export function stumpOver(r: Rect, rows: number, o: { size?: number; p?: number } = {}): Stroke[] {
    const out: Stroke[] = [];
    for (let i = 0; i < rows; i++) {
        const y = r.y + ((i + 0.5) * r.h) / rows;
        out.push(mk([[r.x + 2, y], [r.x + r.w / 2, y + 2], [r.x + r.w - 2, y]], { tool: "stump", p: o.p ?? 0.8, size: o.size ?? 9, speed: 200 }));
    }
    for (let i = 0; i < rows; i++) {
        const x = r.x + ((i + 0.5) * r.w) / rows;
        out.push(mk([[x, r.y + 2], [x + 2, r.y + r.h / 2], [x, r.y + r.h - 2]], { tool: "stump", p: o.p ?? 0.8, size: o.size ?? 9, speed: 200 }));
    }
    return out;
}
