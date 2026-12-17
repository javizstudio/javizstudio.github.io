// Sketch Academy: reference images made by our own code. A tiny ray caster draws simple solids (sphere, egg, cube,
// cylinder, cone) on a white table with Lambert shading, a cast shadow, an occlusion shadow where an object touches the
// table, and a little light bounced back up from the table. No image files are used.
//
// World axes: x to the right, y up, z toward the viewer. The camera looks down at the table with a pitch angle and is
// orthographic (parallel rays), which keeps the maths easy to check.

import { PH, PW } from "./paper";

export type V3 = [number, number, number];
export type Obj =
    | { kind: "sphere"; c: V3; r: number }
    /** an ellipsoid: r holds the three radii */
    | { kind: "egg"; c: V3; r: V3 }
    /** c is the centre, half the half-sizes, yaw the turn about the vertical axis in degrees */
    | { kind: "box"; c: V3; half: V3; yaw: number }
    /** c is the centre of the base */
    | { kind: "cyl"; c: V3; r: number; h: number }
    | { kind: "cone"; c: V3; r: number; h: number };

/** az: 0 = light comes from the left, 90 = from the front (the viewer), 180 = from the right. el: height above the table in degrees. */
export type Light = { az: number; el: number };
export type Camera = { pitch: number; scale: number; cx: number; cy: number };

export const CAMERA: Camera = { pitch: 24, scale: 62, cx: PW / 2, cy: 320 };
export const AMBIENT = 0.07;
/** A bit of light bounces from the table onto surfaces that face down */
export const BOUNCE = 0.14;
/** Image value (1 = white) of the darkest and the lightest lighting. Graphite cannot go to pure black. */
export const V_MIN = 0.2;

export const ZONE = { none: 0, highlight: 1, light: 2, core: 3, reflected: 4, cast: 5 } as const;
export const ZONE_NAMES: Record<number, string> = { 1: "highlight", 2: "light", 3: "core shadow", 4: "reflected light", 5: "cast shadow" };

const rad = (d: number) => (d * Math.PI) / 180;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
};

/** Unit vector pointing from the scene toward the light */
export function lightVec(l: Light): V3 {
    const el = rad(l.el);
    const az = rad(l.az);
    return [-Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];
}

/** Lambert's law with a small ambient term. n and l must be unit vectors. */
export function lambert(n: V3, l: V3, ambient = AMBIENT): number {
    return ambient + (1 - ambient) * Math.max(0, dot(n, l));
}
export const lightToValue = (L: number) => V_MIN + (1 - V_MIN) * Math.min(1, Math.max(0, L));

const viewDir = (cam: Camera): V3 => [0, -Math.sin(rad(cam.pitch)), -Math.cos(rad(cam.pitch))];
const rightVec: V3 = [1, 0, 0];
const upVec = (cam: Camera): V3 => [0, Math.cos(rad(cam.pitch)), -Math.sin(rad(cam.pitch))];

/** World point to pixel */
export function project(p: V3, cam: Camera = CAMERA): [number, number] {
    const up = upVec(cam);
    return [cam.cx + cam.scale * dot(p, rightVec), cam.cy - cam.scale * dot(p, up)];
}

// ---------- ray tests ----------
type Hit = { t: number; n: V3 };
const EPS = 1e-4;

function quad(a: number, b: number, c: number): [number, number] | null {
    const disc = b * b - 4 * a * c;
    if (disc < 0 || a === 0) return null;
    const s = Math.sqrt(disc);
    return [(-b - s) / (2 * a), (-b + s) / (2 * a)];
}

function hitEllipsoid(c: V3, r: V3, o: V3, d: V3): Hit | null {
    const po: V3 = [(o[0] - c[0]) / r[0], (o[1] - c[1]) / r[1], (o[2] - c[2]) / r[2]];
    const pd: V3 = [d[0] / r[0], d[1] / r[1], d[2] / r[2]];
    const ts = quad(dot(pd, pd), 2 * dot(po, pd), dot(po, po) - 1);
    if (!ts) return null;
    const t = ts[0] > EPS ? ts[0] : ts[1] > EPS ? ts[1] : -1;
    if (t < 0) return null;
    const q: V3 = [po[0] + pd[0] * t, po[1] + pd[1] * t, po[2] + pd[2] * t];
    return { t, n: norm([q[0] / r[0], q[1] / r[1], q[2] / r[2]]) };
}

function hitBox(o3: Obj & { kind: "box" }, o: V3, d: V3): Hit | null {
    const a = rad(o3.yaw);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // rotate the ray into the box's own frame
    const rel: V3 = [o[0] - o3.c[0], o[1] - o3.c[1], o[2] - o3.c[2]];
    const lo: V3 = [ca * rel[0] - sa * rel[2], rel[1], sa * rel[0] + ca * rel[2]];
    const ld: V3 = [ca * d[0] - sa * d[2], d[1], sa * d[0] + ca * d[2]];
    let t0 = -Infinity;
    let t1 = Infinity;
    let axis = 0;
    let sign = 1;
    for (let k = 0; k < 3; k++) {
        if (Math.abs(ld[k]) < 1e-12) {
            if (Math.abs(lo[k]) > o3.half[k]) return null;
            continue;
        }
        let ta = (-o3.half[k] - lo[k]) / ld[k];
        let tb = (o3.half[k] - lo[k]) / ld[k];
        let s = -1;
        if (ta > tb) {
            [ta, tb] = [tb, ta];
            s = 1;
        }
        if (ta > t0) {
            t0 = ta;
            axis = k;
            sign = s;
        }
        if (tb < t1) t1 = tb;
        if (t0 > t1) return null;
    }
    if (t0 <= EPS) return null;
    const ln: V3 = [0, 0, 0];
    ln[axis] = sign;
    // rotate the normal back into the world
    return { t: t0, n: [ca * ln[0] + sa * ln[2], ln[1], -sa * ln[0] + ca * ln[2]] };
}

function hitCyl(o3: Obj & { kind: "cyl" }, o: V3, d: V3): Hit | null {
    const px = o[0] - o3.c[0];
    const pz = o[2] - o3.c[2];
    let best: Hit | null = null;
    const ts = quad(d[0] * d[0] + d[2] * d[2], 2 * (px * d[0] + pz * d[2]), px * px + pz * pz - o3.r * o3.r);
    if (ts) {
        for (const t of ts) {
            if (t <= EPS) continue;
            const y = o[1] + d[1] * t - o3.c[1];
            if (y >= 0 && y <= o3.h) {
                best = { t, n: norm([px + d[0] * t, 0, pz + d[2] * t]) };
                break;
            }
        }
    }
    // the top cap
    if (Math.abs(d[1]) > 1e-12) {
        const t = (o3.c[1] + o3.h - o[1]) / d[1];
        if (t > EPS && (!best || t < best.t)) {
            const x = px + d[0] * t;
            const z = pz + d[2] * t;
            if (x * x + z * z <= o3.r * o3.r) best = { t, n: [0, 1, 0] };
        }
    }
    return best;
}

function hitCone(o3: Obj & { kind: "cone" }, o: V3, d: V3): Hit | null {
    const k = o3.r / o3.h;
    const px = o[0] - o3.c[0];
    const pz = o[2] - o3.c[2];
    const hy = o3.c[1] + o3.h - o[1]; // distance from the ray origin down to the apex, measured along -y
    // x^2 + z^2 = (k * (apexY - y))^2 with y = o1 + d1 t, so apexY - y = hy - d1 t
    const ts = quad(d[0] * d[0] + d[2] * d[2] - k * k * d[1] * d[1], 2 * (px * d[0] + pz * d[2]) + 2 * k * k * hy * d[1], px * px + pz * pz - k * k * hy * hy);
    if (!ts) return null;
    const lo = Math.min(ts[0], ts[1]);
    const hi = Math.max(ts[0], ts[1]);
    for (const t of [lo, hi]) {
        if (t <= EPS) continue;
        const y = o[1] + d[1] * t - o3.c[1];
        if (y >= 0 && y <= o3.h) {
            const x = px + d[0] * t;
            const z = pz + d[2] * t;
            return { t, n: norm([x, k * k * (o3.h - y), z]) };
        }
    }
    return null;
}

export function hitObj(ob: Obj, o: V3, d: V3): Hit | null {
    switch (ob.kind) {
        case "sphere":
            return hitEllipsoid(ob.c, [ob.r, ob.r, ob.r], o, d);
        case "egg":
            return hitEllipsoid(ob.c, ob.r, o, d);
        case "box":
            return hitBox(ob, o, d);
        case "cyl":
            return hitCyl(ob, o, d);
        case "cone":
            return hitCone(ob, o, d);
    }
}

function nearest(objs: Obj[], o: V3, d: V3): { i: number; hit: Hit } | null {
    let best: { i: number; hit: Hit } | null = null;
    for (let i = 0; i < objs.length; i++) {
        const h = hitObj(objs[i], o, d);
        if (h && (!best || h.t < best.hit.t)) best = { i, hit: h };
    }
    return best;
}
const blocked = (objs: Obj[], o: V3, d: V3, maxT = Infinity) => {
    for (const ob of objs) {
        const h = hitObj(ob, o, d);
        if (h && h.t < maxT) return true;
    }
    return false;
};

/** A rough sphere around each object, to skip work far from it */
function boundOf(ob: Obj): { c: V3; r: number } {
    switch (ob.kind) {
        case "sphere":
            return { c: ob.c, r: ob.r };
        case "egg":
            return { c: ob.c, r: Math.max(...ob.r) };
        case "box":
            return { c: ob.c, r: Math.hypot(...ob.half) };
        case "cyl":
            return { c: [ob.c[0], ob.c[1] + ob.h / 2, ob.c[2]], r: Math.hypot(ob.r, ob.h / 2) };
        case "cone":
            return { c: [ob.c[0], ob.c[1] + ob.h / 2, ob.c[2]], r: Math.hypot(ob.r, ob.h / 2) };
    }
}

const AO_MAX = 3;
const AO_DIRS: V3[] = [];
for (const elDeg of [22, 55]) {
    for (let k = 0; k < 10; k++) {
        const a = ((k + (elDeg > 30 ? 0.5 : 0)) / 10) * Math.PI * 2;
        const el = rad(elDeg);
        AO_DIRS.push([Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)]);
    }
}
/** Smooth contact shadow: each direction counts more the closer the thing it hits */
function occlusion(objs: Obj[], origin: V3): number {
    let s = 0;
    for (const dir of AO_DIRS) {
        let best = AO_MAX;
        for (const ob of objs) {
            const h = hitObj(ob, origin, dir);
            if (h && h.t < best) best = h.t;
        }
        if (best < AO_MAX) s += 1 - best / AO_MAX;
    }
    return s / AO_DIRS.length;
}

export type Render = {
    w: number;
    h: number;
    /** 1 is white paper. Never darker than V_MIN. */
    value: Float32Array;
    /** ZONE code of each pixel */
    zone: Uint8Array;
    /** which object is at the pixel: -1 table, -2 nothing (paper) */
    obj: Int8Array;
    /** n . l at the pixel (surfaces only, 0 elsewhere) */
    nl: Float32Array;
    /** was the pixel in cast shadow (table or object) */
    shadow: Uint8Array;
};

export function renderScene(objs: Obj[], light: Light, cam: Camera = CAMERA, w = PW, h = PH): Render {
    const l = lightVec(light);
    const d = viewDir(cam);
    const up = upVec(cam);
    const bounds = objs.map(boundOf);
    const value = new Float32Array(w * h);
    const zone = new Uint8Array(w * h);
    const objId = new Int8Array(w * h).fill(-2);
    const nlOut = new Float32Array(w * h);
    const shadow = new Uint8Array(w * h);
    for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
            const u = (px + 0.5 - cam.cx) / cam.scale;
            const v = (cam.cy - (py + 0.5)) / cam.scale;
            const o: V3 = [u - d[0] * 60, v * up[1] - d[1] * 60, v * up[2] - d[2] * 60];
            const i = py * w + px;
            const hit = nearest(objs, o, d);
            if (hit) {
                const p: V3 = [o[0] + d[0] * hit.hit.t, o[1] + d[1] * hit.hit.t, o[2] + d[2] * hit.hit.t];
                const n = hit.hit.n;
                const nl = dot(n, l);
                const origin: V3 = [p[0] + n[0] * 1e-3, p[1] + n[1] * 1e-3, p[2] + n[2] * 1e-3];
                const lit = nl > 0 && !blocked(objs, origin, l);
                const L = Math.min(1, AMBIENT + (1 - AMBIENT) * (lit ? nl : 0) + BOUNCE * Math.max(0, -n[1]));
                value[i] = lightToValue(L);
                objId[i] = hit.i;
                nlOut[i] = nl;
                shadow[i] = lit ? 0 : 1;
                zone[i] = lit && nl >= 0.9 ? ZONE.highlight : lit && nl >= 0.12 ? ZONE.light : n[1] < -0.3 ? ZONE.reflected : ZONE.core;
                continue;
            }
            // the table
            const t = -o[1] / d[1];
            const p: V3 = [o[0] + d[0] * t, 0, o[2] + d[2] * t];
            const origin: V3 = [p[0], 1e-3, p[2]];
            const inShadow = blocked(objs, origin, l);
            let L = inShadow ? 0.2 : 1;
            let occ = 0;
            for (const b of bounds) {
                if (Math.hypot(p[0] - b.c[0], p[2] - b.c[2]) < b.r * 2.4) {
                    occ = occlusion(objs, origin);
                    break;
                }
            }
            L *= 1 - Math.min(0.7, 1.6 * occ);
            value[i] = lightToValue(L);
            objId[i] = -1;
            shadow[i] = inShadow ? 1 : 0;
            zone[i] = inShadow ? ZONE.cast : ZONE.none;
        }
    }
    return { w, h, value, zone, obj: objId, nl: nlOut, shadow };
}

/** Mean value of the pixels of a zone (optionally only the pixels of one object). Returns null if the zone is tiny. */
export function zoneMean(values: ArrayLike<number>, r: Render, zone: number, obj?: number, minPixels = 60): number | null {
    let s = 0;
    let n = 0;
    for (let i = 0; i < r.zone.length; i++) {
        if (r.zone[i] !== zone) continue;
        if (obj !== undefined && r.obj[i] !== obj) continue;
        s += values[i];
        n++;
    }
    return n >= minPixels ? s / n : null;
}

// ---------- ready-made scenes ----------
const TABLE_Y = 0;
export const SPHERE_SCENE: Obj[] = [{ kind: "sphere", c: [0, 1.6 + TABLE_Y, 0], r: 1.6 }];
export const CUBE_SCENE: Obj[] = [{ kind: "box", c: [0, 1.3, 0], half: [1.3, 1.3, 1.3], yaw: 28 }];
export const CYLINDER_SCENE: Obj[] = [{ kind: "cyl", c: [0, 0, 0], r: 1.25, h: 3.2 }];
export const CONE_SCENE: Obj[] = [{ kind: "cone", c: [0, 0, 0], r: 1.5, h: 3.3 }];
export const EGG_SCENE: Obj[] = [{ kind: "egg", c: [0, 1.75, 0], r: [1.25, 1.75, 1.25] }];
/** Sphere, cube and cylinder on the table, the final still life */
export const STILL_LIFE: Obj[] = [
    { kind: "cyl", c: [-3.1, 0, -0.6], r: 1.0, h: 2.6 },
    { kind: "box", c: [0.2, 0.9, 0.2], half: [0.9, 0.9, 0.9], yaw: 22 },
    { kind: "sphere", c: [2.9, 1.1, 0.7], r: 1.1 },
];
export const SHAPES = {
    sphere: SPHERE_SCENE,
    cube: CUBE_SCENE,
    cylinder: CYLINDER_SCENE,
    cone: CONE_SCENE,
    egg: EGG_SCENE,
    still: STILL_LIFE,
} as const;
export type ShapeName = keyof typeof SHAPES;

// ---------- drapery ----------
/** A simple hanging cloth: vertical folds that swell and fade. Returns values like Render.value (1 outside the cloth). */
export const DRAPE_BOX = { x0: 110, y0: 50, x1: 490, y1: 400 };
export function clothHeight(x: number, y: number): number {
    const u = (x - DRAPE_BOX.x0) / (DRAPE_BOX.x1 - DRAPE_BOX.x0);
    const v = (y - DRAPE_BOX.y0) / (DRAPE_BOX.y1 - DRAPE_BOX.y0);
    const sway = 0.35 * Math.sin(v * 3.1 + 0.8);
    return 28 * Math.sin((u * 3.6 + sway) * Math.PI * 2) * (0.55 + 0.45 * Math.sin(v * 2.2 + 1)) + 12 * Math.sin((u * 7.3 - sway) * Math.PI * 2 + 1.2) * 0.5;
}
export function renderDrapery(light: Light, w = PW, h = PH): Float32Array {
    const l = lightVec(light);
    const out = new Float32Array(w * h).fill(1);
    for (let y = DRAPE_BOX.y0; y < DRAPE_BOX.y1; y++)
        for (let x = DRAPE_BOX.x0; x < DRAPE_BOX.x1; x++) {
            const hx = (clothHeight(x + 1, y) - clothHeight(x - 1, y)) / 2;
            const hy = (clothHeight(x, y + 1) - clothHeight(x, y - 1)) / 2;
            const n = norm([-hx, hy * 0, 1]);
            // the cloth faces the viewer (+z); a little vertical slope too
            const n2 = norm([n[0], -hy, n[2]]);
            out[y * w + x] = lightToValue(lambert(n2, l));
        }
    return out;
}
