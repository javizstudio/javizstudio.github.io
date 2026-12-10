// Turns a clean SVG tree into a flat list of things to paint, in paint order, with styles resolved,
// transforms combined and shapes turned into polylines. The rasteriser and the mission checks both use this.

import { IDENT, ellipseSub, flatten, mul, num, parsePath, parseTransform, roundRectSub, scaleOf, translate, scaleM, type Mat, type Sub, parseNumbers } from "./geometry";
import type { El } from "./sanitize";

export type Style = {
    fill: string;
    stroke: string;
    sw: number;
    cap: "butt" | "round" | "square";
    join: "miter" | "round" | "bevel";
    miter: number;
    fo: number;
    so: number;
    rule: "nonzero" | "evenodd";
    crisp: boolean;
    opacity: number;
};

export const BASE_STYLE: Style = { fill: "#000000", stroke: "none", sw: 1, cap: "butt", join: "miter", miter: 4, fo: 1, so: 1, rule: "nonzero", crisp: false, opacity: 1 };

export type Ref = { kind: "clip" | "mask"; id: string; ctm: Mat };

export type Item = {
    el: El;
    tag: string;
    style: Style;
    /** Maps the shape's own coordinates to the root user space (the viewBox coordinates) */
    ctm: Mat;
    /** The shape as polylines, in its own coordinates */
    subs: Sub[];
    refs: Ref[];
    /** The element was drawn through a <use> */
    viaUse: boolean;
};

export type ViewBox = { x: number; y: number; w: number; h: number };

export type Scene = {
    root: El;
    vb: ViewBox | null;
    /** The size to draw at 1x: viewBox size, or width/height when there is no viewBox */
    size: { w: number; h: number };
    ids: Map<string, El>;
    items: Item[];
    errors: string[];
};

export function readViewBox(root: El): ViewBox | null {
    const v = root.attrs.viewBox;
    if (!v) return null;
    const a = parseNumbers(v);
    if (!a || a.length !== 4 || a[2] <= 0 || a[3] <= 0) return null;
    return { x: a[0], y: a[1], w: a[2], h: a[3] };
}

const len = (v: string | undefined, fallback: number, ref = 0): number => {
    if (v === undefined) return fallback;
    const s = v.trim();
    if (s.endsWith("%")) return (parseFloat(s) / 100) * ref;
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : fallback;
};

export function urlId(v: string | undefined): string | null {
    if (!v) return null;
    const m = /url\(\s*['"]?#([\w.:-]+)['"]?\s*\)/.exec(v);
    return m ? m[1] : null;
}

function resolveStyle(el: El, parent: Style): Style {
    const a = el.attrs;
    const s: Style = { ...parent, opacity: parent.opacity * (a.opacity !== undefined ? Math.max(0, Math.min(1, num(a.opacity, 1))) : 1) };
    if (a.fill !== undefined) s.fill = a.fill.trim();
    if (a.stroke !== undefined) s.stroke = a.stroke.trim();
    if (a["stroke-width"] !== undefined) s.sw = Math.max(0, num(a["stroke-width"], 1));
    if (a["stroke-linecap"] === "butt" || a["stroke-linecap"] === "round" || a["stroke-linecap"] === "square") s.cap = a["stroke-linecap"];
    if (a["stroke-linejoin"] === "miter" || a["stroke-linejoin"] === "round" || a["stroke-linejoin"] === "bevel") s.join = a["stroke-linejoin"];
    if (a["stroke-miterlimit"] !== undefined) s.miter = Math.max(1, num(a["stroke-miterlimit"], 4));
    if (a["fill-opacity"] !== undefined) s.fo = Math.max(0, Math.min(1, num(a["fill-opacity"], 1)));
    if (a["stroke-opacity"] !== undefined) s.so = Math.max(0, Math.min(1, num(a["stroke-opacity"], 1)));
    if (a["fill-rule"] === "evenodd" || a["fill-rule"] === "nonzero") s.rule = a["fill-rule"];
    if (a["shape-rendering"] !== undefined) s.crisp = a["shape-rendering"] === "crispEdges" || a["shape-rendering"] === "optimizeSpeed";
    return s;
}

function shapeSubs(el: El, vb: ViewBox): Sub[] | null {
    const a = el.attrs;
    switch (el.tag) {
        case "rect": {
            const w = len(a.width, 0, vb.w), h = len(a.height, 0, vb.h);
            if (w <= 0 || h <= 0) return [];
            let rx = a.rx !== undefined ? len(a.rx, 0, w) : undefined;
            let ry = a.ry !== undefined ? len(a.ry, 0, h) : undefined;
            if (rx === undefined && ry === undefined) rx = ry = 0;
            else if (rx === undefined) rx = ry;
            else if (ry === undefined) ry = rx;
            return [roundRectSub(len(a.x, 0, vb.w), len(a.y, 0, vb.h), w, h, Math.min(rx!, w / 2), Math.min(ry!, h / 2))];
        }
        case "circle": {
            const r = len(a.r, 0, Math.hypot(vb.w, vb.h) / Math.SQRT2);
            return r > 0 ? [ellipseSub(len(a.cx, 0, vb.w), len(a.cy, 0, vb.h), r, r)] : [];
        }
        case "ellipse": {
            let rx = a.rx !== undefined ? len(a.rx, 0, vb.w) : undefined;
            let ry = a.ry !== undefined ? len(a.ry, 0, vb.h) : undefined;
            if (rx === undefined) rx = ry;
            if (ry === undefined) ry = rx;
            return rx && ry && rx > 0 && ry > 0 ? [ellipseSub(len(a.cx, 0, vb.w), len(a.cy, 0, vb.h), rx, ry)] : [];
        }
        case "line":
            return [{ pts: [[len(a.x1, 0, vb.w), len(a.y1, 0, vb.h)], [len(a.x2, 0, vb.w), len(a.y2, 0, vb.h)]], closed: false }];
        case "polyline":
        case "polygon": {
            const n = parseNumbers(a.points ?? "");
            if (!n || n.length < 4) return [];
            const pts: [number, number][] = [];
            for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
            return [{ pts, closed: el.tag === "polygon" }];
        }
        case "path": {
            const p = parsePath(a.d ?? "");
            return p.segs.length ? flatten(p.segs) : [];
        }
        default:
            return null;
    }
}

const SHAPES = new Set(["rect", "circle", "ellipse", "line", "polyline", "polygon", "path"]);

/** The matrix that fits a viewBox into a width x height box (aspect ratio kept, centred: "xMidYMid meet") */
export function fitViewBox(vb: ViewBox, w: number, h: number): Mat {
    const s = Math.min(w / vb.w, h / vb.h);
    return mul(translate((w - vb.w * s) / 2, (h - vb.h * s) / 2), mul(scaleM(s), translate(-vb.x, -vb.y)));
}

export function buildScene(root: El): Scene {
    const vb0 = readViewBox(root);
    const rw = len(root.attrs.width, vb0?.w ?? 300), rh = len(root.attrs.height, vb0?.h ?? 150);
    const vb: ViewBox = vb0 ?? { x: 0, y: 0, w: rw, h: rh };
    const ids = new Map<string, El>();
    const errors: string[] = [];
    const visit = (e: El) => {
        const id = e.attrs.id;
        if (id !== undefined) {
            if (ids.has(id)) errors.push(`The id "${id}" is used twice.`);
            else ids.set(id, e);
        }
        e.children.forEach(visit);
    };
    visit(root);
    const items: Item[] = [];
    let budget = 4000;

    const go = (el: El, parentStyle: Style, ctm: Mat, refs: Ref[], viaUse: boolean, depth: number) => {
        if (depth > 12 || budget-- <= 0) return;
        if (el.attrs.display === "none") return;
        const style = resolveStyle(el, parentStyle);
        const own = parseTransform(el.attrs.transform);
        if (!own) errors.push(`The transform "${el.attrs.transform}" on <${el.tag}> could not be read.`);
        const m = mul(ctm, own ?? IDENT);
        const myRefs = [...refs];
        const clip = urlId(el.attrs["clip-path"]);
        if (clip) myRefs.push({ kind: "clip", id: clip, ctm: m });
        const mask = urlId(el.attrs.mask);
        if (mask) myRefs.push({ kind: "mask", id: mask, ctm: m });
        if (SHAPES.has(el.tag)) {
            const subs = shapeSubs(el, vb);
            if (subs) items.push({ el, tag: el.tag, style, ctm: m, subs, refs: myRefs, viaUse });
            return;
        }
        if (el.tag === "g" || el.tag === "svg") {
            let mm = m;
            if (el.tag === "svg" && el !== root) mm = mul(m, translate(len(el.attrs.x, 0), len(el.attrs.y, 0)));
            for (const c of el.children) go(c, style, mm, myRefs, viaUse, depth + 1);
            return;
        }
        if (el.tag === "use") {
            const ref = el.attrs.href?.slice(1);
            const target = ref ? ids.get(ref) : undefined;
            if (!target) {
                errors.push(`<use> points to #${ref ?? "?"}, but no element has that id.`);
                return;
            }
            const um = mul(m, translate(len(el.attrs.x, 0), len(el.attrs.y, 0)));
            if (target.tag === "symbol" || target.tag === "svg") {
                const tv = readViewBox(target);
                const uw = el.attrs.width !== undefined ? len(el.attrs.width, 0) : tv?.w ?? 0;
                const uh = el.attrs.height !== undefined ? len(el.attrs.height, 0) : tv?.h ?? 0;
                const sm = tv && uw > 0 && uh > 0 ? mul(um, fitViewBox(tv, uw, uh)) : um;
                for (const c of target.children) go(c, style, sm, myRefs, true, depth + 1);
            } else go(target, style, um, myRefs, true, depth + 1);
        }
        // defs, symbol, clipPath, mask, gradients and stops are not painted on their own
    };
    go(root, BASE_STYLE, IDENT, [], false, 0);
    return { root, vb: vb0, size: { w: vb.w, h: vb.h }, ids, items, errors };
}

/** Items inside a clipPath or mask, in the same coordinates */
export function buildInner(scene: Scene, holder: El, ctm: Mat): Item[] {
    const sub = buildSceneFrom(scene, holder, ctm);
    return sub;
}

function buildSceneFrom(scene: Scene, holder: El, ctm: Mat): Item[] {
    // A tiny copy of the walker, started from the children of the clipPath/mask
    const g: El = { tag: "g", attrs: {}, children: holder.children };
    const fake: El = { tag: "svg", attrs: { viewBox: scene.vb ? `${scene.vb.x} ${scene.vb.y} ${scene.vb.w} ${scene.vb.h}` : `0 0 ${scene.size.w} ${scene.size.h}` }, children: [g] };
    const s = buildScene(fake);
    // ids inside the holder are not needed. Move the shapes by ctm.
    return s.items.map((it) => ({ ...it, ctm: mul(ctm, it.ctm) }));
}

/** The stretch factor of an item's matrix, used for curve quality */
export const itemScale = (it: Item) => scaleOf(it.ctm);
