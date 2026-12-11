// Drawing code for the hand: turns 21 landmarks into simple shapes (thick rounded lines and a palm polygon).
// No React here, so the same shapes can be tested and rendered anywhere. All numbers are in SVG units.
import { ASPECT, type Hand } from "./hand-model";

export type Pt = { x: number; y: number };
export type Shape =
    | { kind: "line"; a: Pt; b: Pt; w: number; color: string; cap: "round" | "butt"; opacity?: number }
    | { kind: "poly"; pts: Pt[]; w: number; color: string; fill: string };
/** Shapes in drawing order (back to front) */
export type Drawing = { shapes: Shape[]; unit: number; points: Pt[] };

export type Look = { skin: string; outline: string; sleeve: string; nail: string; back: boolean };
export const SKINS = ["#f6cfae", "#e0a97c", "#b9805a", "#8a5a3c"];
export const look = (skinIndex = 0, back = false): Look => ({ skin: SKINS[skinIndex % SKINS.length], outline: "#5b3a29", sleeve: "#3b82f6", nail: "#fbe5d6", back });

const FINGERS = [
    { ids: [1, 2, 3, 4], w: 0.21 },
    { ids: [5, 6, 7, 8], w: 0.175 },
    { ids: [9, 10, 11, 12], w: 0.185 },
    { ids: [13, 14, 15, 16], w: 0.17 },
    { ids: [17, 18, 19, 20], w: 0.145 },
];
const TAPER = [1, 0.94, 0.86];
const PALM = [0, 1, 2, 5, 9, 13, 17];

/** Where each landmark lands on a picture of width W and height H (landmarks are 0..1 across the picture) */
export const toPixels = (h: Hand, W: number, H: number): Pt[] => h.map((p) => ({ x: p.x * W, y: p.y * H }));

const mid = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/**
 * Draws the hand to fit a W x H box (keeping its shape), or in place when `fit` is false (use that for camera-like pictures).
 * z (depth) decides what is in front: a curled finger on the palm side is drawn over the palm, one behind the hand is hidden.
 */
export function drawHand(h: Hand, W: number, H: number, lk: Look, fit = true, pad = 0.1): Drawing {
    // In "fit" mode the picture is treated as 4:3 whatever the box is, then scaled evenly to fit.
    let pts = fit ? h.map((p) => ({ x: p.x * ASPECT, y: p.y })) : toPixels(h, W, H);
    const depth = h.map((p) => -p.z * (fit ? ASPECT : W)); // bigger = closer to the viewer
    const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
    let u = dist(pts[0], pts[9]);
    // the forearm goes back from the wrist, away from the knuckles
    const knuckle = { x: (pts[5].x + pts[9].x + pts[13].x + pts[17].x) / 4, y: (pts[5].y + pts[9].y + pts[13].y + pts[17].y) / 4 };
    const dirLen = dist(pts[0], knuckle) || 1;
    const back = { x: (pts[0].x - knuckle.x) / dirLen, y: (pts[0].y - knuckle.y) / dirLen };
    const arm = (t: number): Pt => ({ x: pts[0].x + back.x * u * t, y: pts[0].y + back.y * u * t });
    if (fit) {
        const all = [...pts, arm(1.35)];
        // fingers are drawn with width, so leave room for it
        const xs = all.map((p) => p.x);
        const ys = all.map((p) => p.y);
        const bw = Math.max(...xs) - Math.min(...xs) || 1;
        const bh = Math.max(...ys) - Math.min(...ys) || 1;
        const k = Math.min((W * (1 - 2 * pad)) / bw, (H * (1 - 2 * pad)) / bh);
        const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
        const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
        pts = pts.map((p) => ({ x: W / 2 + (p.x - cx) * k, y: H / 2 + (p.y - cy) * k }));
        u *= k;
        for (let i = 0; i < depth.length; i++) depth[i] *= k;
    }
    const armAt = (t: number): Pt => ({ x: pts[0].x + back.x * u * t, y: pts[0].y + back.y * u * t });
    const o = u * 0.035; // outline thickness
    const shapes: Shape[] = [];

    // forearm and sleeve
    shapes.push({ kind: "line", a: armAt(-0.02), b: armAt(1.4), w: u * 0.62 + 2 * o, color: lk.outline, cap: "butt" });
    shapes.push({ kind: "line", a: armAt(-0.02), b: armAt(1.4), w: u * 0.62, color: lk.skin, cap: "butt" });
    shapes.push({ kind: "line", a: armAt(0.6), b: armAt(1.4), w: u * 0.72 + 2 * o, color: lk.outline, cap: "butt" });
    shapes.push({ kind: "line", a: armAt(0.6), b: armAt(1.4), w: u * 0.72, color: lk.sleeve, cap: "butt" });

    type Part = { z: number; make: () => Shape[] };
    const parts: Part[] = [];
    // palm
    const palmZ = PALM.reduce((s, i) => s + depth[i], 0) / PALM.length;
    parts.push({
        z: palmZ,
        make: () => {
            const poly = PALM.map((i) => pts[i]);
            return [
                { kind: "poly", pts: poly, w: u * 0.2 + 2 * o, color: lk.outline, fill: lk.outline },
                { kind: "poly", pts: poly, w: u * 0.2, color: lk.skin, fill: lk.skin },
            ];
        },
    });
    // fingers
    FINGERS.forEach(({ ids, w }, fi) => {
        const z = ids.reduce((s, i) => s + depth[i], 0) / 4;
        parts.push({
            z: z < palmZ - u * 0.06 ? z : Math.max(z, palmZ + 0.001),
            make: () => {
                const out: Shape[] = [];
                const segs = [0, 1, 2].map((i) => ({ a: pts[ids[i]], b: pts[ids[i + 1]], w: u * w * TAPER[i] }));
                for (const s of segs) out.push({ kind: "line", a: s.a, b: s.b, w: s.w + 2 * o, color: lk.outline, cap: "round" });
                for (const s of segs) out.push({ kind: "line", a: s.a, b: s.b, w: s.w, color: lk.skin, cap: "round" });
                // little creases at the joints, and a nail when we look at the back of the hand
                for (const j of [1, 2]) {
                    const p = pts[ids[j]];
                    const a = pts[ids[j - 1]];
                    const b = pts[ids[j + 1]];
                    const dx = b.x - a.x;
                    const dy = b.y - a.y;
                    const l = Math.hypot(dx, dy) || 1;
                    const nx = (-dy / l) * u * w * 0.3;
                    const ny = (dx / l) * u * w * 0.3;
                    out.push({ kind: "line", a: { x: p.x - nx, y: p.y - ny }, b: { x: p.x + nx, y: p.y + ny }, w: Math.max(1, o * 0.7), color: lk.outline, cap: "round", opacity: 0.35 });
                }
                if (lk.back) out.push({ kind: "line", a: mid(pts[ids[2]], pts[ids[3]], 0.55), b: mid(pts[ids[2]], pts[ids[3]], 0.92), w: u * w * TAPER[2] * 0.55, color: lk.nail, cap: "round", opacity: 0.9 });
                return out;
            },
        });
        void fi;
    });
    parts.sort((a, b) => a.z - b.z);
    for (const p of parts) shapes.push(...p.make());
    return { shapes, unit: u, points: pts };
}
