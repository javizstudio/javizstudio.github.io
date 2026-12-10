// The "inspector": reads the player's SVG once and offers questions the mission checks ask:
// what is painted where, what colour is at a point, how big is a shape, which colours are used.

import { areaOf, boxOf, strokePolys, transformSubs, type Box, type Pt } from "./geometry";
import { brightness, hex, parseColor, type Rgba } from "./colour";
import { pixel, rasterize, resolvePaint, type Raster } from "./raster";
import { buildScene, readViewBox, type Item, type Scene } from "./scene";
import { sanitizeSvg, walk, type El } from "./sanitize";

export type Ctx = {
    text: string;
    root: El;
    scene: Scene;
    /** The picture size in viewBox units */
    w: number;
    h: number;
    items: Item[];
    /** Samples per unit used by at() and painted() */
    sc: number;
    raster: (scale?: number) => Raster;
    /** Colour at a point (viewBox units). Alpha is 0..1, channels 0..255 */
    at: (x: number, y: number) => Rgba;
    painted: (x: number, y: number) => boolean;
    /** Share of the picture that is painted (0..1) */
    coverage: () => number;
    all: (tag: string) => El[];
    itemsOf: (tag: string) => Item[];
    /** Where the item paints (fill and stroke), in viewBox units */
    box: (it: Item) => Box | null;
    /** The same, for the fill only */
    fillBox: (it: Item) => Box | null;
    fillArea: (it: Item) => number;
    /** Distinct solid colours used by fills and strokes (hex), plus gradient stop colours */
    colors: () => string[];
    /** The visible colour of a fill or stroke of an item */
    fillColor: (it: Item) => Rgba | null;
    strokeColor: (it: Item) => Rgba | null;
};

export type Analysis = { ok: true; ctx: Ctx; warnings: string[]; svg: string } | { ok: false; error: string };

export function analyse(text: string): Analysis {
    const s = sanitizeSvg(text);
    if (!s.ok) return s;
    const scene = buildScene(s.root);
    if (scene.errors.length) return { ok: false, error: scene.errors[0] };
    const w = scene.size.w, h = scene.size.h;
    const sc = Math.max(1, Math.min(4, Math.floor(128 / Math.max(w, h, 1))));
    const cache = new Map<number, Raster>();
    const raster = (scale = sc) => {
        let r = cache.get(scale);
        if (!r) {
            r = rasterize(scene, scale) ?? { w: 1, h: 1, scale, data: new Float32Array(4) };
            cache.set(scale, r);
        }
        return r;
    };
    const vx = scene.vb?.x ?? 0, vy = scene.vb?.y ?? 0;
    const at = (x: number, y: number) => pixel(raster(sc), Math.floor((x - vx) * sc), Math.floor((y - vy) * sc));
    const strokeBox = (it: Item): Pt[][] => {
        if (it.style.sw <= 0 || !resolvePaint(it.style.stroke, scene.ids)) return [];
        return strokePolys(it.subs, { width: it.style.sw, cap: it.style.cap, join: it.style.join, miterLimit: it.style.miter }).map((p) => transformSubs([{ pts: p, closed: true }], it.ctm)[0].pts);
    };
    const fillPolys = (it: Item): Pt[][] => transformSubs(it.subs, it.ctm).map((x) => x.pts);
    const solid = (v: string): Rgba | null => {
        const p = resolvePaint(v, scene.ids);
        if (!p) return null;
        if (p.kind === "color") return p.c;
        return p.fallback ?? p.g.stops[0].c;
    };
    const ctx: Ctx = {
        text,
        root: s.root,
        scene,
        w,
        h,
        items: scene.items,
        sc,
        raster,
        at,
        painted: (x, y) => at(x, y).a > 0.5,
        coverage: () => {
            const r = raster(1);
            let a = 0;
            for (let i = 3; i < r.data.length; i += 4) a += r.data[i];
            return a / (r.w * r.h);
        },
        all: (tag) => {
            const out: El[] = [];
            walk(s.root, (e) => e.tag === tag && out.push(e));
            return out;
        },
        itemsOf: (tag) => scene.items.filter((i) => i.tag === tag),
        box: (it) => {
            const polys: Pt[][] = [];
            if (resolvePaint(it.style.fill, scene.ids) || it.tag === "line") polys.push(...fillPolys(it));
            polys.push(...strokeBox(it));
            return boxOf(polys);
        },
        fillBox: (it) => boxOf(fillPolys(it)),
        fillArea: (it) => areaOf(transformSubs(it.subs, it.ctm)),
        colors: () => {
            const set = new Set<string>();
            for (const it of scene.items) {
                for (const v of [it.style.fill, it.style.stroke === "none" || it.style.sw <= 0 ? "none" : it.style.stroke]) {
                    const p = resolvePaint(v, scene.ids);
                    if (!p) continue;
                    if (p.kind === "color") set.add(hex(p.c));
                    else for (const st of p.g.stops) set.add(hex(st.c));
                }
            }
            return [...set];
        },
        fillColor: (it) => solid(it.style.fill),
        strokeColor: (it) => (it.style.sw > 0 ? solid(it.style.stroke) : null),
    };
    return { ok: true, ctx, warnings: s.warnings, svg: s.svg };
}

export { brightness, parseColor, readViewBox };
