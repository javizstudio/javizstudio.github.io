// Doodle Studio: small helpers shared by the newer worlds (animals, mirror, lettering, 3D, perspective, shading).
// They only build shapes, styles and steps. The older lesson files keep their own copies, so nothing there changes.

import type { Pt, Shade, Shape, Stipple } from "./geometry";
import type { Step } from "./lessons";
import type { Style } from "./render";

export const PI = Math.PI;
export const INK = "#334155";
export const SKIN = "#fcd9b6";
export const WHITE = "#ffffff";
export const YELLOW = "#fde047";
export const RED = "#f87171";
export const BLUE = "#7cc4f5";
export const GREEN = "#86d98c";
export const PINK = "#f9a8d4";
export const ORANGE = "#fdba74";
export const BROWN = "#b9835a";
export const GRAPHITE = "#475569";

export const solid = (fill: string, weight = 3, stroke = INK): Style => ({ stroke, fill, fillStyle: "solid", weight });
export const pen = (stroke: string, weight = 4): Style => ({ stroke, weight });
/** a dashed helper line the game draws for the child */
export const dashed = (stroke = "#94a3b8", weight = 2.5): Style => ({ stroke, weight, dash: true });
export const NONE: Style = { stroke: "none" };
export const step = (say: string, shapes: Shape[], style: Style, more: Partial<Step> = {}): Step => ({ say, shapes, style, ...more });

export const line = (x1: number, y1: number, x2: number, y2: number): Shape => ({ k: "line", a: [x1, y1], b: [x2, y2] });
export const circle = (cx: number, cy: number, d: number): Shape => ({ k: "ellipse", cx, cy, w: d, h: d });
export const oval = (cx: number, cy: number, w: number, h: number): Shape => ({ k: "ellipse", cx, cy, w, h });
export const rect = (x: number, y: number, w: number, h: number): Shape => ({ k: "rect", x, y, w, h });
export const poly = (...pts: Pt[]): Shape => ({ k: "poly", pts });
export const path = (...pts: Pt[]): Shape => ({ k: "path", pts });
export const curve = (...pts: Pt[]): Shape => ({ k: "curve", pts });
export const arc = (cx: number, cy: number, w: number, h: number, from: number, to: number, closed = false): Shape => ({ k: "arc", cx, cy, w, h, from, to, closed });
export const star = (cx: number, cy: number, R: number, r = R * 0.45): Shape =>
    poly(...Array.from({ length: 10 }, (_, i): Pt => [cx + (i % 2 ? r : R) * Math.cos(-PI / 2 + (i * PI) / 5), cy + (i % 2 ? r : R) * Math.sin(-PI / 2 + (i * PI) / 5)]));

/** A dot eye (an extra: too small to trace) */
export const dot = (x: number, y: number, d = 10, colour = INK): { shape: Shape; style: Style } => ({ shape: circle(x, y, d), style: solid(colour, 1.5) });
/** A small drawn-for-you line (whisker, spoke, crease) */
export const tick = (x1: number, y1: number, x2: number, y2: number, colour = INK, weight = 2.5): { shape: Shape; style: Style } => ({ shape: line(x1, y1, x2, y2), style: pen(colour, weight) });
export const bit = (shape: Shape, style: Style): { shape: Shape; style: Style } => ({ shape, style });

export const shade = (region: Shape, ...layers: [angle: number, cover: number][]): Shade => ({ region, layers: layers.map(([angle, cover]) => ({ angle, cover })), tone: GRAPHITE });
export const stipple = (region: Shape, density: number): Stipple => ({ region, density, tone: GRAPHITE });

export type World = { icon: string; title: string; blurb: string };

/** A smooth closed shape through the points (a wing, a petal, a leaf), as a many-cornered polygon so it can be filled */
export function blob(...pts: Pt[]): Shape {
    const n = pts.length;
    const out: Pt[] = [];
    for (let i = 0; i < n; i++) {
        const [p0, p1, p2, p3] = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
        for (let s = 0; s < 8; s++) {
            const t = s / 8;
            const f = (k: 0 | 1) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t ** 3);
            out.push([f(0), f(1)]);
        }
    }
    return poly(...out);
}

/** A petal pointing away from (cx, cy) at `deg` degrees (0 = right, 90 = down), from radius r0 to r1 and `wide` wide */
export function petal(cx: number, cy: number, deg: number, r0: number, r1: number, wide: number): Shape {
    const a = (deg * PI) / 180;
    const at = (r: number, side: number): Pt => [cx + r * Math.cos(a) - side * Math.sin(a), cy + r * Math.sin(a) + side * Math.cos(a)];
    const mid = (r0 + r1) / 2;
    return blob(at(r0, 0), at(mid, -wide / 2), at(r1, 0), at(mid, wide / 2));
}

/** The crescent between a circle and a narrower oval, on its right or left side (the shadow side of a ball). inner is the oval's width as a share of the circle's. */
export function lune(cx: number, cy: number, r: number, inner: number, side: "right" | "left"): Shape {
    const sign = side === "right" ? 1 : -1;
    const angles = Array.from({ length: 19 }, (_, i) => -PI / 2 + (PI * i) / 18);
    const outer = angles.map((a): Pt => [cx + sign * r * Math.cos(a), cy + r * Math.sin(a)]);
    const back = [...angles].reverse().map((a): Pt => [cx + sign * r * inner * Math.cos(a), cy + r * Math.sin(a)]);
    return poly(...outer, ...back.slice(1, -1));
}
