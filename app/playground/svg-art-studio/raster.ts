// A small pure-TypeScript rasteriser for the SVG subset taught in this game. It is used for the mission checks
// (what colour is at this point, how much is painted, do the tile edges match). The pictures you SEE are drawn by
// the browser. This one is close but simplified: group opacity is applied to each shape, mask regions
// (x/y/width/height) and dashes are ignored, and curves are drawn as short straight pieces.

import { apply, boxOf, invert, mul, parseTransform, scaleM, strokePolys, transformSubs, translate, type Mat, type Pt, type Sub } from "./geometry";
import { parseColor, type Rgba } from "./colour";
import { buildInner, buildScene, urlId, type Item, type Scene } from "./scene";
import type { El } from "./sanitize";

export type Raster = { w: number; h: number; scale: number; data: Float32Array };

type Stop = { o: number; c: Rgba };
type Grad = { type: "linear" | "radial"; bboxUnits: boolean; p: number[]; stops: Stop[]; gt: Mat; spread: string };

const MAX_PIXELS = 1_500_000;

// ---------------------------------------------------------------- coverage

type Cov = { x0: number; y0: number; bw: number; bh: number; a: Float32Array };

/** How much of each pixel the polygons cover, by sampling ss x ss points per pixel. */
export function coverage(polys: Pt[][], rule: "nonzero" | "evenodd", w: number, h: number, ss: number): Cov | null {
    const box = boxOf(polys);
    if (!box) return null;
    const x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1]));
    const x1 = Math.min(w, Math.ceil(box[2])), y1 = Math.min(h, Math.ceil(box[3]));
    if (x1 <= x0 || y1 <= y0) return null;
    const bw = x1 - x0, bh = y1 - y0;
    const a = new Float32Array(bw * bh);
    // edges
    const ex: number[] = [], ey0: number[] = [], ey1: number[] = [], edx: number[] = [], dir: number[] = [];
    for (const p of polys) {
        for (let i = 0; i < p.length; i++) {
            const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
            if (ay === by) continue;
            const up = ay < by;
            ex.push(up ? ax : bx);
            ey0.push(up ? ay : by);
            ey1.push(up ? by : ay);
            edx.push((bx - ax) / (by - ay));
            dir.push(up ? 1 : -1);
        }
    }
    const weight = 1 / (ss * ss);
    const xs: Array<[number, number]> = [];
    for (let py = y0; py < y1; py++) {
        for (let sy = 0; sy < ss; sy++) {
            const y = py + (sy + 0.5) / ss;
            xs.length = 0;
            for (let k = 0; k < ex.length; k++) {
                if (y >= ey0[k] && y < ey1[k]) xs.push([ex[k] + (y - ey0[k]) * edx[k], dir[k]]);
            }
            if (xs.length < 2) continue;
            xs.sort((p, q) => p[0] - q[0]);
            let wind = 0;
            for (let k = 0; k < xs.length - 1; k++) {
                wind += xs[k][1];
                const inside = rule === "nonzero" ? wind !== 0 : (k + 1) % 2 === 1;
                if (!inside) continue;
                const from = Math.max(x0 * ss, Math.ceil(xs[k][0] * ss - 0.5));
                const to = Math.min(x1 * ss, Math.ceil(xs[k + 1][0] * ss - 0.5));
                for (let s = from; s < to; s++) a[(py - y0) * bw + Math.floor(s / ss) - x0] += weight;
            }
        }
    }
    return { x0, y0, bw, bh, a };
}

// ---------------------------------------------------------------- paint

function lengthOrFraction(v: string | undefined, fallback: number): number {
    if (v === undefined) return fallback;
    const s = v.trim();
    const n = parseFloat(s);
    if (!Number.isFinite(n)) return fallback;
    return s.endsWith("%") ? n / 100 : n;
}

function stopsOf(g: El, ids: Map<string, El>, depth = 0): Stop[] {
    const own = g.children.filter((c) => c.tag === "stop");
    if (own.length || depth > 5) {
        let last = 0;
        return own.map((s) => {
            let o = lengthOrFraction(s.attrs.offset, 0);
            o = Math.max(last, Math.max(0, Math.min(1, o)));
            last = o;
            const base = parseColor(s.attrs["stop-color"] ?? "#000000") ?? { r: 0, g: 0, b: 0, a: 1 };
            const so = s.attrs["stop-opacity"] !== undefined ? Math.max(0, Math.min(1, parseFloat(s.attrs["stop-opacity"]) || 0)) : 1;
            return { o, c: { ...base, a: base.a * so } };
        });
    }
    const ref = g.attrs.href?.slice(1);
    const next = ref ? ids.get(ref) : undefined;
    return next ? stopsOf(next, ids, depth + 1) : [];
}

function attrOf(g: El, name: string, ids: Map<string, El>, depth = 0): string | undefined {
    if (g.attrs[name] !== undefined) return g.attrs[name];
    const ref = g.attrs.href?.slice(1);
    const next = ref && depth < 5 ? ids.get(ref) : undefined;
    return next ? attrOf(next, name, ids, depth + 1) : undefined;
}

function makeGrad(el: El, ids: Map<string, El>): Grad | null {
    if (el.tag !== "linearGradient" && el.tag !== "radialGradient") return null;
    const stops = stopsOf(el, ids);
    if (!stops.length) return null;
    const bboxUnits = attrOf(el, "gradientUnits", ids) !== "userSpaceOnUse";
    const A = (n: string) => attrOf(el, n, ids);
    const gt: Mat = parseTransform(A("gradientTransform")) ?? [1, 0, 0, 1, 0, 0];
    const spread = A("spreadMethod") ?? "pad";
    if (el.tag === "linearGradient") {
        const d = [0, 0, 1, 0];
        return { type: "linear", bboxUnits, stops, gt, spread, p: [lengthOrFraction(A("x1"), d[0]), lengthOrFraction(A("y1"), d[1]), lengthOrFraction(A("x2"), d[2]), lengthOrFraction(A("y2"), d[3])] };
    }
    const cx = lengthOrFraction(A("cx"), 0.5), cy = lengthOrFraction(A("cy"), 0.5), r = lengthOrFraction(A("r"), 0.5);
    return { type: "radial", bboxUnits, stops, gt, spread, p: [cx, cy, r, lengthOrFraction(A("fx"), cx), lengthOrFraction(A("fy"), cy)] };
}

function gradAt(g: Grad, x: number, y: number): Rgba {
    let t: number;
    if (g.type === "linear") {
        const [x1, y1, x2, y2] = g.p;
        const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
        t = l2 === 0 ? 1 : ((x - x1) * dx + (y - y1) * dy) / l2;
    } else {
        const [cx, cy, r] = g.p;
        t = r <= 0 ? 1 : Math.hypot(x - cx, y - cy) / r;
    }
    if (g.spread === "repeat") t -= Math.floor(t);
    else if (g.spread === "reflect") {
        t = Math.abs(t) % 2;
        if (t > 1) t = 2 - t;
    } else t = Math.max(0, Math.min(1, t));
    const s = g.stops;
    if (t <= s[0].o) return s[0].c;
    for (let i = 1; i < s.length; i++) {
        if (t <= s[i].o) {
            const a = s[i - 1], b = s[i];
            const k = b.o === a.o ? 1 : (t - a.o) / (b.o - a.o);
            return { r: a.c.r + (b.c.r - a.c.r) * k, g: a.c.g + (b.c.g - a.c.g) * k, b: a.c.b + (b.c.b - a.c.b) * k, a: a.c.a + (b.c.a - a.c.a) * k };
        }
    }
    return s[s.length - 1].c;
}

type Paint = { kind: "color"; c: Rgba } | { kind: "grad"; g: Grad; fallback: Rgba | null } | null;

export function resolvePaint(v: string, ids: Map<string, El>): Paint {
    const s = v.trim();
    if (!s || s === "none") return null;
    const id = urlId(s);
    if (id) {
        const el = ids.get(id);
        const g = el ? makeGrad(el, ids) : null;
        const fb = s.replace(/url\([^)]*\)/, "").trim();
        if (g) return { kind: "grad", g, fallback: fb ? parseColor(fb) : null };
        return fb ? (parseColor(fb) ? { kind: "color", c: parseColor(fb)! } : null) : null;
    }
    if (s === "currentColor") return { kind: "color", c: { r: 0, g: 0, b: 0, a: 1 } };
    const c = parseColor(s);
    return c ? { kind: "color", c } : null;
}

// ---------------------------------------------------------------- drawing

type Buf = { w: number; h: number; d: Float32Array };

type Env = { scene: Scene; ss: number; maps: Map<string, Float32Array | null>; depth: number };

function mapFor(ref: { kind: "clip" | "mask"; id: string; ctm: Mat }, D: Mat, buf: Buf, env: Env): Float32Array | null {
    const key = `${ref.kind}:${ref.id}:${ref.ctm.join(",")}`;
    if (env.maps.has(key)) return env.maps.get(key)!;
    const holder = env.scene.ids.get(ref.id);
    let out: Float32Array | null = null;
    if (holder && holder.tag === (ref.kind === "clip" ? "clipPath" : "mask") && env.depth < 3) {
        const inner = buildInner(env.scene, holder, ref.ctm);
        out = new Float32Array(buf.w * buf.h);
        if (ref.kind === "clip") {
            for (const it of inner) {
                const M = mul(D, it.ctm);
                const cov = coverage(transformSubs(it.subs, M).map((s) => s.pts), it.style.rule, buf.w, buf.h, env.ss);
                if (!cov) continue;
                for (let y = 0; y < cov.bh; y++) for (let x = 0; x < cov.bw; x++) {
                    const i = (y + cov.y0) * buf.w + x + cov.x0;
                    out[i] = 1 - (1 - out[i]) * (1 - Math.min(1, cov.a[y * cov.bw + x]));
                }
            }
        } else {
            const tmp: Buf = { w: buf.w, h: buf.h, d: new Float32Array(buf.w * buf.h * 4) };
            drawItems(inner, D, tmp, { ...env, depth: env.depth + 1 });
            for (let i = 0; i < out.length; i++) out[i] = 0.2126 * tmp.d[i * 4] + 0.7152 * tmp.d[i * 4 + 1] + 0.0722 * tmp.d[i * 4 + 2];
        }
    } else {
        // a clip or mask that does not exist: draw nothing for a clip, everything for a mask (like browsers)
        out = ref.kind === "clip" ? new Float32Array(buf.w * buf.h) : null;
    }
    env.maps.set(key, out);
    return out;
}

function drawItems(items: Item[], D: Mat, buf: Buf, env: Env) {
    for (const it of items) drawItem(it, D, buf, env);
}

function drawItem(it: Item, D: Mat, buf: Buf, env: Env) {
    const M = mul(D, it.ctm);
    const ss = it.style.crisp ? 1 : env.ss;
    const maps: Float32Array[] = [];
    for (const r of it.refs) {
        const m = mapFor({ ...r, ctm: r.ctm }, D, buf, env);
        if (m) maps.push(m);
    }
    const fillPaint = resolvePaint(it.style.fill, env.scene.ids);
    const strokePaint = it.style.sw > 0 ? resolvePaint(it.style.stroke, env.scene.ids) : null;
    const fillBox = boxOf(it.subs.map((s) => s.pts));
    const paintOne = (polys: Pt[][], rule: "nonzero" | "evenodd", paint: Paint, opacity: number) => {
        if (!paint) return;
        const cov = coverage(polys, rule, buf.w, buf.h, ss);
        if (!cov) return;
        let inv: Mat | null = null;
        if (paint.kind === "grad") {
            const g = paint.g;
            if (g.bboxUnits) {
                if (!fillBox || fillBox[2] - fillBox[0] <= 0 || fillBox[3] - fillBox[1] <= 0) return;
                inv = invert(mul(M, mul([fillBox[2] - fillBox[0], 0, 0, fillBox[3] - fillBox[1], fillBox[0], fillBox[1]], g.gt)));
            } else inv = invert(mul(M, g.gt));
            if (!inv) return;
        }
        for (let y = 0; y < cov.bh; y++) {
            for (let x = 0; x < cov.bw; x++) {
                let a = cov.a[y * cov.bw + x];
                if (a <= 0) continue;
                const px = x + cov.x0, py = y + cov.y0;
                const idx = py * buf.w + px;
                for (const m of maps) a *= m[idx];
                if (a <= 0) continue;
                let c: Rgba;
                if (paint.kind === "color") c = paint.c;
                else {
                    const q = apply(inv!, px + 0.5, py + 0.5);
                    c = gradAt(paint.g, q[0], q[1]);
                }
                const sa = Math.min(1, a) * c.a * opacity;
                const o = idx * 4;
                const k = 1 - sa;
                buf.d[o] = (c.r / 255) * sa + buf.d[o] * k;
                buf.d[o + 1] = (c.g / 255) * sa + buf.d[o + 1] * k;
                buf.d[o + 2] = (c.b / 255) * sa + buf.d[o + 2] * k;
                buf.d[o + 3] = sa + buf.d[o + 3] * k;
            }
        }
    };
    if (fillPaint) paintOne(transformSubs(it.subs, M).map((s) => s.pts), it.style.rule, fillPaint, it.style.fo * it.style.opacity);
    if (strokePaint) {
        const polys = strokePolys(it.subs, { width: it.style.sw, cap: it.style.cap, join: it.style.join, miterLimit: it.style.miter });
        const dev = polys.map((p) => p.map((q) => apply(M, q[0], q[1])));
        paintOne(dev, "nonzero", strokePaint, it.style.so * it.style.opacity);
    }
}

/** Draws the picture at `scale` pixels per viewBox unit. Returns null if it would be too large. */
export function rasterize(scene: Scene, scale = 1, ss = 4): Raster | null {
    const w = Math.max(1, Math.round(scene.size.w * scale)), h = Math.max(1, Math.round(scene.size.h * scale));
    if (w * h > MAX_PIXELS) return null;
    const buf: Buf = { w, h, d: new Float32Array(w * h * 4) };
    const vb = scene.vb ?? { x: 0, y: 0, w: scene.size.w, h: scene.size.h };
    const D: Mat = mul(scaleM(w / vb.w, h / vb.h), translate(-vb.x, -vb.y));
    drawItems(scene.items, D, buf, { scene, ss, maps: new Map(), depth: 0 });
    return { w, h, scale, data: buf.d };
}

export const rasterizeRoot = (root: El, scale = 1, ss = 4) => rasterize(buildScene(root), scale, ss);

/** Colour at a pixel, 0..255, not premultiplied */
export function pixel(r: Raster, x: number, y: number): Rgba {
    if (x < 0 || y < 0 || x >= r.w || y >= r.h) return { r: 0, g: 0, b: 0, a: 0 };
    const o = (y * r.w + x) * 4;
    const a = r.data[o + 3];
    if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    return { r: (r.data[o] / a) * 255, g: (r.data[o + 1] / a) * 255, b: (r.data[o + 2] / a) * 255, a };
}

/** Sum of alpha over the picture, in pixels */
export function paintedArea(r: Raster): number {
    let s = 0;
    for (let i = 3; i < r.data.length; i += 4) s += r.data[i];
    return s;
}

/** Cut a rectangle out of a raster */
export function crop(r: Raster, x: number, y: number, w: number, h: number): Raster {
    const out = new Float32Array(w * h * 4);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const sx = x + i, sy = y + j;
        if (sx < 0 || sy < 0 || sx >= r.w || sy >= r.h) continue;
        const so = (sy * r.w + sx) * 4, o = (j * w + i) * 4;
        for (let k = 0; k < 4; k++) out[o + k] = r.data[so + k];
    }
    return { w, h, scale: r.scale, data: out };
}

export const toRgba8 = (r: Raster): Uint8ClampedArray => {
    const o = new Uint8ClampedArray(r.w * r.h * 4);
    for (let i = 0; i < r.w * r.h; i++) {
        const a = r.data[i * 4 + 3];
        if (a > 0) {
            o[i * 4] = (r.data[i * 4] / a) * 255;
            o[i * 4 + 1] = (r.data[i * 4 + 1] / a) * 255;
            o[i * 4 + 2] = (r.data[i * 4 + 2] / a) * 255;
        }
        o[i * 4 + 3] = a * 255;
    }
    return o;
};

export type { Sub };
