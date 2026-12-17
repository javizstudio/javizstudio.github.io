// Sketch Academy: makes pencil strokes that reproduce a target picture. Used by the tests and the demos, so that
// "a good drawing" is made by the real pencil model and not by editing the paper directly.
// It works like a careful learner: it lays down parallel lines and looks at what is on the paper after each pass,
// pressing harder where it is still too light and lifting off where it is dark enough.

import { DARK, GRADE_INFO, Paper, type Grade, type SPoint, type Stroke } from "./paper";
import { mulberry32 } from "./paper";

export type ShadeOpts = {
    grade?: Grade;
    /** angle of the hatching lines, degrees (0 = left to right) */
    angle?: number;
    /** distance between the lines, pixels */
    spacing?: number;
    passes?: number;
    /** wobble of the line positions (pixels), to look hand made */
    jitter?: number;
    seed?: number;
    /** after how many passes the angle turns by 90 degrees (cross-hatching); 0 means never */
    crossAfter?: number;
    /** finish with the blending stump: rows of small stump strokes over the shaded area, like a careful artist */
    blend?: boolean;
};

/** target: values (1 = white). mask: where to shade (1 = shade). */
export function shadeToTarget(w: number, h: number, target: ArrayLike<number>, mask: ArrayLike<number>, o: ShadeOpts = {}): Stroke[] {
    const grade = o.grade ?? "6B";
    const cap = GRADE_INFO[grade].cap;
    const spacing = o.spacing ?? 2;
    const passes = o.passes ?? 60;
    const rnd = mulberry32(o.seed ?? 3);
    const jitter = o.jitter ?? 0;
    const paper = new Paper(w, h);
    const want = new Float32Array(w * h);
    let x0 = w;
    let x1 = 0;
    let y0 = h;
    let y1 = 0;
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const i = y * w + x;
            if (!mask[i]) continue;
            want[i] = Math.min(cap, Math.max(0, (1 - target[i]) / DARK));
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
        }
    const strokes: Stroke[] = [];
    if (x1 < x0) return strokes;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const D = Math.hypot(x1 - x0, y1 - y0) / 2 + 2;
    let t = 0;
    for (let pass = 0; pass < passes; pass++) {
        const ang = ((o.angle ?? 0) + (o.crossAfter && pass >= o.crossAfter ? 90 : 0)) * (Math.PI / 180);
        const dx = Math.cos(ang);
        const dy = Math.sin(ang);
        const off = (pass % 2) * (spacing / 2);
        for (let r = -D + off; r <= D; r += spacing) {
            let run: SPoint[] = [];
            const flush = () => {
                if (run.length >= 2) {
                    const s: Stroke = { tool: "pencil", grade, pts: run };
                    paper.paintStroke(s);
                    strokes.push(s);
                }
                run = [];
            };
            const jr = r + (jitter ? (rnd() - 0.5) * jitter : 0);
            for (let s = -D; s <= D; s += 3) {
                const x = Math.round(cx + dx * s - dy * jr);
                const y = Math.round(cy + dy * s + dx * jr);
                const inside = x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x];
                let p = 0;
                if (inside) {
                    const i = y * w + x;
                    const at = (xx: number, yy: number) => paper.tone[Math.min(h - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx))];
                    const local = (paper.tone[i] + at(x - 3, y) + at(x + 3, y) + at(x, y - 3) + at(x, y + 3)) / 5;
                    const err = want[i] - local;
                    if (err > 0.015 * cap) p = Math.min(1, 0.03 + (err / cap) * 0.6);
                }
                if (p > 0) {
                    t += 10;
                    run.push({ x: cx + dx * s - dy * jr, y: cy + dy * s + dx * jr, p, t });
                } else flush();
            }
            flush();
        }
    }
    if (o.blend) {
        const stump = (horizontal: boolean) => {
            const n = horizontal ? h : w;
            const m = horizontal ? w : h;
            for (let a = 0; a < n; a += 4) {
                let run: SPoint[] = [];
                const flush = () => {
                    if (run.length >= 2) {
                        const s: Stroke = { tool: "stump", grade, size: 5, pts: run };
                        paper.paintStroke(s);
                        strokes.push(s);
                    }
                    run = [];
                };
                for (let b = 0; b < m; b += 3) {
                    const x = horizontal ? b : a;
                    const y = horizontal ? a : b;
                    if (mask[y * w + x]) {
                        t += 10;
                        run.push({ x, y, p: 0.9, t });
                    } else flush();
                }
                flush();
            }
        };
        stump(true);
        stump(false);
    }
    return strokes;
}

/** A target filled with one value inside a rectangle */
export function flatTarget(w: number, h: number, rect: { x: number; y: number; w: number; h: number }, value: number) {
    const target = new Float32Array(w * h).fill(1);
    const mask = new Uint8Array(w * h);
    for (let y = Math.max(0, rect.y); y < Math.min(h, rect.y + rect.h); y++)
        for (let x = Math.max(0, rect.x); x < Math.min(w, rect.x + rect.w); x++) {
            target[y * w + x] = value;
            mask[y * w + x] = 1;
        }
    return { target, mask };
}
