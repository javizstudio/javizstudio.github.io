// Sketch Academy: the paper and the pencil. Pure TypeScript, no React, so every part can be tested.
//
// The paper is a grid of "tone" numbers. 0 is bare paper, 1 is as much graphite as the pencil can hold. A pencil grade
// has a ceiling ("cap"): a 2H can never get dark, a 6B gets close to black. Each pass moves the tone a fraction of the
// way to the ceiling, so layering has diminishing returns. Paper has a seeded grain (the "tooth"): light pressure only
// catches the peaks of the tooth, firm pressure fills the valleys too.

export const PW = 600;
export const PH = 450;
/** How dark full graphite looks: the value of a pixel with tone 1 is 1 - DARK (1 is white paper, 0 is black) */
export const DARK = 0.92;

export type Grade = "2H" | "HB" | "2B" | "4B" | "6B";
export const GRADES: Grade[] = ["2H", "HB", "2B", "4B", "6B"];
export type Tool = "pencil" | "kneaded" | "hard" | "stump";

export type GradeInfo = { radius: number; flow: number; cap: number; fill: number; blurb: string };
/** Harder = lighter and finer. Softer = darker and broader. */
export const GRADE_INFO: Record<Grade, GradeInfo> = {
    "2H": { radius: 0.9, flow: 0.12, cap: 0.34, fill: 0.85, blurb: "Hard. Light, fine, good for first guide lines." },
    HB: { radius: 1.2, flow: 0.17, cap: 0.6, fill: 1, blurb: "Middle. The everyday sketching pencil." },
    "2B": { radius: 1.6, flow: 0.22, cap: 0.78, fill: 1.1, blurb: "Soft. Good for mid tones and bolder lines." },
    "4B": { radius: 2.0, flow: 0.28, cap: 0.9, fill: 1.2, blurb: "Softer. Rich darks, broad marks." },
    "6B": { radius: 2.5, flow: 0.34, cap: 0.99, fill: 1.3, blurb: "Very soft. The darkest darks, smudges easily." },
};

/** One sample of a stroke. p is pen pressure 0..1, t is time in milliseconds, tx and ty are the pen tilt in degrees. */
export type SPoint = { x: number; y: number; p: number; t: number; tx?: number; ty?: number };
export type Stroke = { tool: Tool; grade: Grade; pts: SPoint[]; /** radius of an eraser or a stump */ size?: number };

export const DEFAULT_SIZE: Record<Exclude<Tool, "pencil">, number> = { kneaded: 7, hard: 4.5, stump: 8 };

// ---------- seeded noise ----------
export function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Paper tooth: 0 is a valley, 1 is a peak. Three scales of noise, so it looks like paper and not like TV static. */
export function makeGrain(w: number, h: number, seed: number): Float32Array {
    const rnd = mulberry32(seed);
    const out = new Float32Array(w * h);
    const layer = (cell: number, weight: number) => {
        const gw = Math.ceil(w / cell) + 2;
        const gh = Math.ceil(h / cell) + 2;
        const g = new Float32Array(gw * gh);
        for (let i = 0; i < g.length; i++) g[i] = rnd();
        for (let y = 0; y < h; y++) {
            const fy = y / cell;
            const y0 = Math.floor(fy);
            const ty = fy - y0;
            for (let x = 0; x < w; x++) {
                const fx = x / cell;
                const x0 = Math.floor(fx);
                const tx = fx - x0;
                const a = g[y0 * gw + x0] * (1 - tx) + g[y0 * gw + x0 + 1] * tx;
                const b = g[(y0 + 1) * gw + x0] * (1 - tx) + g[(y0 + 1) * gw + x0 + 1] * tx;
                out[y * w + x] += weight * (a * (1 - ty) + b * ty);
            }
        }
    };
    layer(1, 0.3);
    layer(2, 0.4);
    layer(4, 0.3);
    for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, 0.5 + (out[i] - 0.5) * 2.2));
    return out;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** How much of the pencil's graphite lands at a spot of the paper with this tooth, at this effective pressure. */
export function catchWeight(effectivePressure: number, tooth: number): number {
    return clamp(0.5 + (effectivePressure * 1.4 - tooth) / 0.75, 0, 1);
}

export type Box = { x0: number; y0: number; x1: number; y1: number };

export class Paper {
    readonly w: number;
    readonly h: number;
    tone: Float32Array;
    readonly grain: Float32Array;

    constructor(w = PW, h = PH, seed = 7, grain?: Float32Array) {
        this.w = w;
        this.h = h;
        this.tone = new Float32Array(w * h);
        this.grain = grain ?? makeGrain(w, h, seed);
    }
    clear() {
        this.tone.fill(0);
    }
    clone(): Paper {
        const p = new Paper(this.w, this.h, 0, this.grain);
        p.tone.set(this.tone);
        return p;
    }
    snapshot(): Float32Array {
        return this.tone.slice();
    }
    restore(s: Float32Array) {
        this.tone.set(s);
    }
    /** Value of one pixel: 1 is white paper, small is dark */
    value(i: number): number {
        return 1 - this.tone[i] * DARK;
    }
    values(): Float32Array {
        const v = new Float32Array(this.tone.length);
        for (let i = 0; i < v.length; i++) v[i] = 1 - this.tone[i] * DARK;
        return v;
    }
    /** Mean value inside a rectangle (x0, y0 inclusive, x1, y1 exclusive) */
    meanValue(x0: number, y0: number, x1: number, y1: number): number {
        let s = 0;
        let n = 0;
        for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, Math.ceil(y1)); y++)
            for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, Math.ceil(x1)); x++) {
                s += this.value(y * this.w + x);
                n++;
            }
        return n ? s / n : 1;
    }
    totalTone(): number {
        let s = 0;
        for (let i = 0; i < this.tone.length; i++) s += this.tone[i];
        return s;
    }

    // ---------- the four tools ----------
    private stampPencil(cx: number, cy: number, r: number, amount: number, pe: number, cap: number) {
        const { w, h, tone, grain } = this;
        const r2 = r * r;
        const ya = Math.max(0, Math.floor(cy - r));
        const yb = Math.min(h - 1, Math.ceil(cy + r));
        const xa = Math.max(0, Math.floor(cx - r));
        const xb = Math.min(w - 1, Math.ceil(cx + r));
        for (let y = ya; y <= yb; y++) {
            const dy = y - cy;
            for (let x = xa; x <= xb; x++) {
                const dx = x - cx;
                const d2 = dx * dx + dy * dy;
                if (d2 > r2) continue;
                const i = y * w + x;
                const t = tone[i];
                if (t >= cap) continue;
                const f = 1 - d2 / r2;
                const a = amount * f * catchWeight(pe, grain[i]);
                tone[i] = t + (cap - t) * a;
            }
        }
    }
    private stampErase(cx: number, cy: number, r: number, amount: number, hard: boolean) {
        const { w, h, tone } = this;
        const r2 = r * r;
        const ya = Math.max(0, Math.floor(cy - r));
        const yb = Math.min(h - 1, Math.ceil(cy + r));
        const xa = Math.max(0, Math.floor(cx - r));
        const xb = Math.min(w - 1, Math.ceil(cx + r));
        for (let y = ya; y <= yb; y++) {
            const dy = y - cy;
            for (let x = xa; x <= xb; x++) {
                const dx = x - cx;
                const d2 = dx * dx + dy * dy;
                if (d2 > r2) continue;
                const i = y * w + x;
                // the hard eraser has a crisp edge, the kneaded eraser a soft one
                const f = hard ? 1 : 1 - d2 / r2;
                const t = tone[i];
                if (t <= 0) continue;
                tone[i] = hard ? Math.max(0, t - t * amount * f - 0.02 * amount) : t - t * amount * f;
            }
        }
    }
    private stampStump(cx: number, cy: number, r: number, k: number) {
        const { w, h, tone } = this;
        const r2 = r * r;
        const ya = Math.max(0, Math.floor(cy - r));
        const yb = Math.min(h - 1, Math.ceil(cy + r));
        const xa = Math.max(0, Math.floor(cx - r));
        const xb = Math.min(w - 1, Math.ceil(cx + r));
        let sw = 0;
        let st = 0;
        for (let y = ya; y <= yb; y++) {
            const dy = y - cy;
            for (let x = xa; x <= xb; x++) {
                const dx = x - cx;
                const d2 = dx * dx + dy * dy;
                if (d2 > r2) continue;
                const f = 1 - d2 / r2;
                sw += f;
                st += f * tone[y * w + x];
            }
        }
        if (sw === 0) return;
        const mean = st / sw;
        for (let y = ya; y <= yb; y++) {
            const dy = y - cy;
            for (let x = xa; x <= xb; x++) {
                const dx = x - cx;
                const d2 = dx * dx + dy * dy;
                if (d2 > r2) continue;
                const f = 1 - d2 / r2;
                const i = y * w + x;
                tone[i] += (mean - tone[i]) * k * f;
            }
        }
    }

    /** Stamp the tool once at a point. Returns the box of pixels that may have changed. */
    stamp(s: Pick<Stroke, "tool" | "grade" | "size">, x: number, y: number, p: number, tx = 0, ty = 0): Box {
        const g = GRADE_INFO[s.grade];
        let r: number;
        if (s.tool === "pencil") {
            const tilt = Math.min(1, Math.hypot(tx, ty) / 70);
            r = g.radius * (0.65 + 0.7 * p) * (1 + 1.4 * tilt);
            const amount = g.flow * Math.pow(p, 1.3) * 1.3 * (1 - 0.4 * tilt);
            this.stampPencil(x, y, r, amount, p * g.fill, g.cap);
        } else {
            r = s.size ?? DEFAULT_SIZE[s.tool];
            const q = 0.4 + 0.6 * p;
            if (s.tool === "kneaded") this.stampErase(x, y, r, 0.1 * q, false);
            else if (s.tool === "hard") this.stampErase(x, y, r, 0.45 * q, true);
            else this.stampStump(x, y, r, 0.3 * q);
        }
        return { x0: Math.floor(x - r), y0: Math.floor(y - r), x1: Math.ceil(x + r) + 1, y1: Math.ceil(y + r) + 1 };
    }

    /** Draw the part of a stroke from sample `from` to sample `to` (inclusive of the segment ending at `to`). */
    paintStroke(s: Stroke, from = 0, to = s.pts.length): Box | null {
        const pts = s.pts;
        if (pts.length === 0) return null;
        let box: Box | null = null;
        const grow = (b: Box) => {
            box = box ? { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) } : b;
        };
        const radiusOf = (p: SPoint) => (s.tool === "pencil" ? GRADE_INFO[s.grade].radius * (0.65 + 0.7 * p.p) : (s.size ?? DEFAULT_SIZE[s.tool]));
        if (pts.length === 1) {
            if (from === 0) grow(this.stamp(s, pts[0].x, pts[0].y, pts[0].p, pts[0].tx, pts[0].ty));
            return box;
        }
        for (let i = Math.max(0, from); i < Math.min(to, pts.length) - 1; i++) {
            const a = pts[i];
            const b = pts[i + 1];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const sp = Math.max(0.6, Math.min(radiusOf(a), radiusOf(b)) * 0.3);
            const n = Math.max(1, Math.ceil(len / sp));
            const last = i === pts.length - 2 && to >= pts.length;
            for (let k = 0; k < n + (last ? 1 : 0); k++) {
                const u = k / n;
                grow(this.stamp(s, a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.p + (b.p - a.p) * u, (a.tx ?? 0) + ((b.tx ?? 0) - (a.tx ?? 0)) * u, (a.ty ?? 0) + ((b.ty ?? 0) - (a.ty ?? 0)) * u));
            }
        }
        return box;
    }

    paintAll(strokes: Stroke[]) {
        for (const s of strokes) this.paintStroke(s);
    }

    /** Write pixels into RGBA image data. Paper is warm white, graphite a cool dark grey. */
    toRGBA(out: Uint8ClampedArray, box?: Box) {
        const x0 = Math.max(0, box ? box.x0 : 0);
        const y0 = Math.max(0, box ? box.y0 : 0);
        const x1 = Math.min(this.w, box ? box.x1 : this.w);
        const y1 = Math.min(this.h, box ? box.y1 : this.h);
        for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++) {
                const i = y * this.w + x;
                const k = this.tone[i] * DARK;
                const tooth = 1 - 0.035 * this.grain[i];
                const o = i * 4;
                out[o] = (249 * (1 - k) + 34 * k) * tooth;
                out[o + 1] = (246 * (1 - k) + 36 * k) * tooth;
                out[o + 2] = (238 * (1 - k) + 42 * k) * tooth;
                out[o + 3] = 255;
            }
    }
}

// ---------- values ----------
/** Squash values into a few flat steps (for the "show my values" check). Returns the step index 0 (darkest) .. levels-1 (lightest). */
export function posterize(values: ArrayLike<number>, levels: number, lo = 1 - DARK): Uint8Array {
    const out = new Uint8Array(values.length);
    for (let i = 0; i < values.length; i++) {
        const t = (values[i] - lo) / (1 - lo);
        out[i] = clamp(Math.floor(t * levels), 0, levels - 1);
    }
    return out;
}
/** The grey value (0..1) that a posterised step is drawn with */
export const stepValue = (step: number, levels: number, lo = 1 - DARK) => lo + ((step + 0.5) / levels) * (1 - lo);

/** The target value of step k in a scale of n steps: step 0 is bare paper, the last step is the darkest graphite */
export const scaleValue = (k: number, n: number) => 1 - (k / (n - 1)) * 0.76;

/** A tiny copy of the paper for the gallery: a grey PNG-ready 2D array, box-filtered down to w x h */
export function downscale(values: ArrayLike<number>, sw: number, sh: number, w: number, h: number): Uint8Array {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const x0 = Math.floor((x * sw) / w);
            const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * sw) / w));
            const y0 = Math.floor((y * sh) / h);
            const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * sh) / h));
            let s = 0;
            let n = 0;
            for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++, n++) s += values[yy * sw + xx];
            out[y * w + x] = Math.round(clamp(s / n, 0, 1) * 255);
        }
    return out;
}
