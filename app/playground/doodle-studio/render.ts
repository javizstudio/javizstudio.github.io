// Doodle Studio: turns shapes into hand-drawn looking pictures with rough.js. The generator part of rough.js needs no
// browser, so the same code gives the canvas drawing, the little pictures on the map, and what the tests look at.

import rough from "roughjs";
import type { Drawable, Options } from "roughjs/bin/core";
import type { Shade, Shape } from "./geometry";

export type FillStyle = "hachure" | "solid" | "zigzag" | "cross-hatch" | "dots";
export type Style = { stroke: string; fill?: string; fillStyle?: FillStyle; weight?: number };

const gen = rough.generator();

/** One hand-drawn shape. The same seed always gives the same wobble, so a picture does not shimmer when it is redrawn. */
export function drawable(shape: Shape, style: Style, seed: number, extra: Options = {}): Drawable {
    const o: Options = { stroke: style.stroke, strokeWidth: style.weight ?? 3, roughness: 1.2, bowing: 1, seed, ...(style.fill ? { fill: style.fill, fillStyle: style.fillStyle ?? "hachure", fillWeight: 2.2, hachureGap: 7 } : {}), ...extra };
    switch (shape.k) {
        case "line":
            return gen.line(shape.a[0], shape.a[1], shape.b[0], shape.b[1], o);
        case "rect":
            return gen.rectangle(shape.x, shape.y, shape.w, shape.h, o);
        case "ellipse":
            return gen.ellipse(shape.cx, shape.cy, shape.w, shape.h, o);
        case "poly":
            return gen.polygon(shape.pts, o);
        case "path":
            return gen.linearPath(shape.pts, o);
        case "curve":
            return gen.curve(shape.pts, o);
        case "arc":
            return gen.arc(shape.cx, shape.cy, shape.w, shape.h, shape.from, shape.to, shape.closed ?? false, o);
    }
}

/** The dashed grey guide the child traces */
export const guide = (shape: Shape, seed = 1) => drawable(shape, { stroke: "#94a3b8", weight: 3 }, seed, { roughness: 0.5, strokeLineDash: [7, 9], fill: undefined });

export type SvgPart = { d: string; stroke: string; fill: string; width: number };

/** The pieces of a drawable as SVG path data (so it can be shown without a canvas) */
export function svgParts(d: Drawable): SvgPart[] {
    return d.sets.map((set) => {
        const path = gen.opsToPath(set, 2);
        if (set.type === "fillPath") return { d: path, stroke: "none", fill: d.options.fill ?? "none", width: 0 };
        if (set.type === "fillSketch") return { d: path, stroke: d.options.fill ?? "none", fill: "none", width: d.options.fillWeight && d.options.fillWeight > 0 ? d.options.fillWeight : (d.options.strokeWidth ?? 2) / 2 };
        return { d: path, stroke: d.options.stroke, fill: "none", width: d.options.strokeWidth ?? 2 };
    });
}

/** The same seed for the same shape every time, so redrawing never changes the picture */
export const seedOf = (step: number, shape: number) => 100 + step * 17 + shape * 5;

/** The gap between pencil lines for a layer: more cover means lines closer together */
export const gapFor = (cover: number) => (cover >= 0.85 ? 4.5 : cover >= 0.7 ? 6 : cover >= 0.55 ? 8 : 11);

/** The tidy version of a child's shading: thin pencil lines at the same angle, one layer on top of the other */
export function shadeDrawables(shade: Shade, seed: number): Drawable[] {
    return shade.layers.map((l, k) =>
        // rough.js counts its hatch angle from upright lines: 0 is | , -45 is / , -90 is flat, -135 is \
        drawable(shade.region, { stroke: "none", fill: shade.tone, fillStyle: "hachure" }, seed + k * 3, { stroke: "none", hachureAngle: l.angle - 90, hachureGap: gapFor(l.cover), fillWeight: 1.1, roughness: 1.4, strokeWidth: 0 }),
    );
}

type SceneStep = { shapes: Shape[]; style: Style; shade?: Shade; extras?: { shape: Shape; style: Style }[] };
/** All the drawings of one step */
export const stepDrawables = (st: SceneStep, i: number): Drawable[] => [
    ...st.shapes.map((sh, j) => drawable(sh, st.style, seedOf(i, j))),
    ...(st.shade ? shadeDrawables(st.shade, seedOf(i, 0)) : []),
    ...(st.extras ?? []).map((x, j) => drawable(x.shape, x.style, seedOf(i, 40 + j), { roughness: 0.8 })),
];

/** The whole picture of the first `upTo` steps, as SVG pieces (used for the little pictures on the map and by the tests) */
export function sceneParts(steps: SceneStep[], upTo = steps.length): SvgPart[] {
    return steps.slice(0, upTo).flatMap((st, i) => stepDrawables(st, i).flatMap((d) => svgParts(d)));
}
