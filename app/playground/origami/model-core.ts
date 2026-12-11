// Shared types and helpers for the origami models.
import { Builder, type Step } from "./builder";
import { lerp, type Pt } from "./geometry";
import { bbox, type Layer, type Paper } from "./paper";

export type Deco =
    | { t: "circle"; c: Pt; r: number; fill: string; stroke?: string }
    | { t: "poly"; pts: Pt[]; fill: string; stroke?: string }
    | { t: "line"; a: Pt; b: Pt; w: number; stroke: string };

export type Model = {
    id: string;
    name: string;
    icon: string;
    /** "basics" lessons come first, then the models in order of difficulty */
    group: "basics" | "model";
    level: number;
    colour: string;
    blurb: string;
    /** shown in the UI when a model is a simplified version */
    note?: string;
    steps: Step[];
    /** Drawings added on top of the finished paper (eyes, nose...), placed in the final paper's coordinates. */
    decor?: (final: Paper) => Deco[];
};

export const WHITE = "#fffdf7";

export const make = (start: Paper, fn: (b: Builder) => void): Step[] => {
    const b = new Builder(start);
    fn(b);
    return b.steps;
};

/** The centre and size of a paper, to place pre-drawn pictures on it. */
export function frameOfPaper(p: Paper) {
    const b = bbox(p);
    return { c: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as Pt, w: b.x1 - b.x0, h: b.y1 - b.y0 };
}

/**
 * Place a pre-drawn picture. The picture is drawn in a box of -50..50 in both directions,
 * with y down, then moved to the centre of the paper and scaled by s.
 */
export function place(p: Paper, s: number, shapes: { poly: Pt[]; front: boolean; creases?: [Pt, Pt][] }[]): Layer[] {
    const { c } = frameOfPaper(p);
    const m = (q: Pt): Pt => [c[0] + q[0] * s, c[1] + q[1] * s];
    return shapes.map((sh) => ({ poly: sh.poly.map(m), front: sh.front, creases: (sh.creases ?? []).map(([a, b]) => [m(a), m(b)] as [Pt, Pt]) }));
}

export const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 20): Pt[] => Array.from({ length: n }, (_, i) => [cx + rx * Math.cos((2 * Math.PI * i) / n), cy + ry * Math.sin((2 * Math.PI * i) / n)] as Pt);

export const frac = (a: Pt, b: Pt, t: number): Pt => lerp(a, b, t);
