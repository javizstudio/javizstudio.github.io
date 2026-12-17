// Sketch Academy: what a drill is, and helpers the drill lists share.

import type { Guide } from "./refs";
import { PH, PW, type Grade, type Paper, type Stroke } from "./paper";
import { renderScene, SHAPES, type Light, type Render, type ShapeName } from "./render3d";
import type { Result } from "./score";
import { shadeToTarget, type ShadeOpts } from "./shade";

/** What the learner can change: the light on the reference, and which pose is up */
export type Ctx = { light: Light; pose: string };

export type Setup = {
    /** drawn on top of the drawing area (dots, boxes, grids) */
    guides: Guide[];
    /** drawn on the reference panel, on top of the reference picture. Default: the same as guides. */
    refGuides?: Guide[];
    /** a grey picture for the reference panel (PW x PH values, 1 is white) */
    refValues?: Float32Array;
    /** the "construction overlay": shown on request, to compare with your drawing */
    answer?: Guide[];
};

export type Drill = {
    id: string;
    unit: string;
    title: string;
    /** a short explanation of the idea */
    why: string;
    steps: string[];
    tip: string;
    /** the pencil to start with */
    grade: Grade;
    /** the learner can move the light, starting here */
    light?: Light;
    scene?: ShapeName;
    /** gesture drills: the poses to draw and the time in seconds */
    poses?: string[];
    seconds?: number;
    /** the "Watch me" button replays the good example */
    demo?: boolean;
    setup: (c: Ctx) => Setup;
    score: (strokes: Stroke[], paper: Paper, c: Ctx) => Result;
    /** an example attempt that should score well, and one that should not (used by the demo and the tests) */
    good: (c: Ctx) => Stroke[];
    bad: (c: Ctx) => Stroke[];
};

export const DEFAULT_CTX: Ctx = { light: { az: 20, el: 40 }, pose: "run" };
export const ctxFor = (d: Drill, pose?: string): Ctx => ({ light: d.light ?? DEFAULT_CTX.light, pose: pose ?? d.poses?.[0] ?? DEFAULT_CTX.pose });

// ---------- cached reference renders ----------
const cache = new Map<string, Render>();
export function renderCached(scene: ShapeName, light: Light): Render {
    const key = `${scene}:${Math.round(light.az)}:${Math.round(light.el)}`;
    let r = cache.get(key);
    if (!r) {
        r = renderScene(SHAPES[scene], light);
        cache.set(key, r);
        if (cache.size > 24) cache.delete(cache.keys().next().value as string);
    }
    return r;
}

/** Shade the objects of a render (and their shadows) as a careful learner would */
export function shadeRender(r: Render, o: ShadeOpts = {}): Stroke[] {
    const mask = new Uint8Array(r.w * r.h);
    for (let i = 0; i < mask.length; i++) mask[i] = r.obj[i] >= 0 || r.value[i] < 0.93 ? 1 : 0;
    return shadeToTarget(r.w, r.h, r.value, mask, { grade: "6B", spacing: 2.2, passes: 36, blend: true, ...o });
}

export const W = PW;
export const H = PH;
export const rectGuide = (x: number, y: number, w: number, h: number, label?: string): Guide => ({ k: "rect", x, y, w, h, label });
export const dotG = (p: [number, number], label?: string): Guide => ({ k: "dot", p, label });
