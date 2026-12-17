// Sketch Academy: the course. Eight units, 42 drills.

import { UNIT1, UNIT2, UNIT3 } from "./drills-a";
import { UNIT4, UNIT5, UNIT6, UNIT7, UNIT8, UNIT_SPHERE5 } from "./drills-b";
import type { Drill } from "./drill-types";

export type Unit = { id: string; icon: string; title: string; blurb: string };
export const UNITS: Unit[] = [
    { id: "lines", icon: "✏️", title: "Line control", blurb: "Straight lines, hatching, circles, ellipses and contour. Steady hands first." },
    { id: "value", icon: "🌗", title: "Value", blurb: "From white to dark: scales, gradations, the five elements of light, and shading techniques." },
    { id: "construction", icon: "📐", title: "Construction and perspective", blurb: "Boxes, cubes and cylinders in perspective, then simple objects built from them." },
    { id: "form", icon: "🔮", title: "Form shading", blurb: "Shade a sphere, cube, cylinder and egg under a light you can move. Hard, soft and lost edges." },
    { id: "proportion", icon: "📏", title: "Proportion and measuring", blurb: "Compare lengths and angles, draw negative space, and copy with a grid." },
    { id: "figure", icon: "🧍", title: "Gesture and figure", blurb: "Timed gestures, the mannequin and the Loomis head." },
    { id: "textures", icon: "🪵", title: "Textures", blurb: "Wood, fur, metal, glass and cloth." },
    { id: "composition", icon: "🖼️", title: "Composition", blurb: "Thumbnails, thirds, focal contrast and a final still life." },
];

const sphere5Index = UNIT2.findIndex((d) => d.id === "value-gradation") + 1;
const unit2 = [...UNIT2.slice(0, sphere5Index), UNIT_SPHERE5, ...UNIT2.slice(sphere5Index)];
export const DRILLS: Drill[] = [...UNIT1, ...unit2, ...UNIT3, ...UNIT4, ...UNIT5, ...UNIT6, ...UNIT7, ...UNIT8];
export const drillById = (id: string) => DRILLS.find((d) => d.id === id);
export const drillsOf = (unit: string) => DRILLS.filter((d) => d.unit === unit);

import type { Paper, Stroke } from "./paper";
import { combine, part, type Result } from "./score";
import { ctxFor, type Ctx } from "./drill-types";

/** Score a drill. An empty page scores 0 whatever the drill is. */
export function scoreDrill(d: Drill, strokes: Stroke[], paper: Paper, ctx: Ctx = ctxFor(d)): Result {
    if (!strokes.some((s) => s.pts.length > 0)) return combine([part("Something to score", 0, "Draw something first, then check it.")]);
    return d.score(strokes, paper, ctx);
}
