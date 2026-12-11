// Helpers shared by the mission checks: colour words, viewBox tests, sheet slicing.

import type { Ctx } from "./analyse";
import { brightness, hueSat, type Rgba } from "./colour";
import { crop, type Raster } from "./raster";

export type Check = (c: Ctx) => string | null;

const solid = (c: Rgba) => c.a > 0.8;
export const isRed = (c: Rgba) => {
    const { h, s } = hueSat(c);
    return solid(c) && (h <= 20 || h >= 340) && s > 0.55 && c.r > 150;
};
export const isBlue = (c: Rgba) => {
    const { h, s } = hueSat(c);
    return solid(c) && h >= 190 && h <= 265 && s > 0.45;
};
export const isGreen = (c: Rgba) => {
    const { h, s } = hueSat(c);
    return solid(c) && h >= 85 && h <= 165 && s > 0.35;
};
export const isYellow = (c: Rgba) => {
    const { h, s } = hueSat(c);
    return solid(c) && h >= 35 && h <= 65 && s > 0.5 && brightness(c) > 130;
};
export const isLight = (c: Rgba) => solid(c) && brightness(c) > 200;
export const isDark = (c: Rgba) => solid(c) && brightness(c) < 100;

export const bright = (c: Rgba) => brightness(c);

export const viewBoxIs = (c: Ctx, w: number, h: number): string | null => {
    const v = c.scene.vb;
    if (!v) return `Add a viewBox to the <svg> tag: viewBox="0 0 ${w} ${h}".`;
    if (v.x !== 0 || v.y !== 0 || v.w !== w || v.h !== h) return `The viewBox is "${v.x} ${v.y} ${v.w} ${v.h}". It should be "0 0 ${w} ${h}".`;
    return null;
};

/** All painted shapes stay inside the viewBox (with a small allowance) */
export const insideViewBox = (c: Ctx, tol = 0.01): string | null => {
    const v = c.scene.vb ?? { x: 0, y: 0, w: c.w, h: c.h };
    for (const it of c.items) {
        const b = c.box(it);
        if (!b) continue;
        if (b[0] < v.x - tol || b[1] < v.y - tol || b[2] > v.x + v.w + tol || b[3] > v.y + v.h + tol) {
            return `A <${it.tag}> sticks out of the picture (it paints from ${r2(b[0])},${r2(b[1])} to ${r2(b[2])},${r2(b[3])}, the picture is ${v.w}×${v.h}). Move it inside.`;
        }
    }
    return null;
};

export const r2 = (n: number) => Math.round(n * 100) / 100;

export const needPoint = (c: Ctx, x: number, y: number, what: string, ok: (p: Rgba) => boolean = (p) => p.a > 0.5): string | null => (ok(c.at(x, y)) ? null : `${what} (the point ${x}, ${y}).`);
export const needEmpty = (c: Ctx, x: number, y: number, what: string): string | null => (c.at(x, y).a < 0.5 ? null : `${what} (the point ${x}, ${y} is painted).`);

/** The first message that is not null */
export const first = (...r: Array<string | null>): string | null => r.find((m) => m !== null) ?? null;

// ---------------------------------------------------------------- sprite sheets

/** Cut a sheet into frames of fw x fh, left to right, top to bottom. Returns null if the sheet size is not a whole number of frames. */
export function sliceSheet(r: Raster, fw: number, fh: number): Raster[] | null {
    if (fw <= 0 || fh <= 0 || r.w % fw !== 0 || r.h % fh !== 0) return null;
    const out: Raster[] = [];
    for (let y = 0; y < r.h; y += fh) for (let x = 0; x < r.w; x += fw) out.push(crop(r, x, y, fw, fh));
    return out;
}

/** Total difference between two frames in "pixels", looking only at rows y0..y1 */
export function frameDiff(a: Raster, b: Raster, y0 = 0, y1 = a.h): number {
    let d = 0;
    for (let y = y0; y < Math.min(y1, a.h); y++) for (let x = 0; x < a.w; x++) {
        const o = (y * a.w + x) * 4;
        d += (Math.abs(a.data[o] - b.data[o]) + Math.abs(a.data[o + 1] - b.data[o + 1]) + Math.abs(a.data[o + 2] - b.data[o + 2]) + Math.abs(a.data[o + 3] - b.data[o + 3])) / 4;
    }
    return d;
}

export function framePainted(a: Raster, y0 = 0, y1 = a.h): number {
    let s = 0;
    for (let y = y0; y < Math.min(y1, a.h); y++) for (let x = 0; x < a.w; x++) s += a.data[(y * a.w + x) * 4 + 3];
    return s;
}

/** Where the paint is, left to right (average x of the painted pixels) */
export function centreX(a: Raster): number {
    let s = 0, m = 0;
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
        const al = a.data[(y * a.w + x) * 4 + 3];
        s += al * (x + 0.5);
        m += al;
    }
    return m ? s / m : -1;
}

// ---------------------------------------------------------------- tiles

/** Compare the left and right edge columns (or top and bottom rows) of a tile. Returns the largest difference, 0..1. */
export function edgeMismatch(r: Raster, axis: "x" | "y"): number {
    let worst = 0;
    const n = axis === "x" ? r.h : r.w;
    for (let i = 0; i < n; i++) {
        const a = axis === "x" ? (i * r.w) * 4 : i * 4;
        const b = axis === "x" ? (i * r.w + r.w - 1) * 4 : ((r.h - 1) * r.w + i) * 4;
        let d = 0;
        for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(r.data[a + k] - r.data[b + k]));
        if (d > worst) worst = d;
    }
    return worst;
}
