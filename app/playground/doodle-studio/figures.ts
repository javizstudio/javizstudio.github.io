// Doodle Studio, "Draw people": shapes for natural-looking figures. A body is built the way artists build it: a head,
// a neck, a torso, and limbs in two parts (upper arm and forearm, thigh and shin) that bend at the elbow and the knee.
// Each part is a tapered shape around a bone line, so poses come from moving the joints, not from new drawings.

import type { Pt, Shape } from "./geometry";

const PI = Math.PI;

/** A rounded, tapered shape around the line from a to b: wide `wa` at a, `wb` at b. Arms, legs and fingers. */
export function limb(a: Pt, b: Pt, wa: number, wb: number): Shape {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / len, dy / len];
    const [nx, ny] = [-uy, ux];
    const pts: Pt[] = [];
    // a half circle round each end, joined by straight sides
    for (let i = 0; i <= 8; i++) {
        const t = -PI / 2 + (PI * i) / 8;
        pts.push([b[0] + (wb / 2) * (nx * -Math.sin(t) + ux * Math.cos(t)), b[1] + (wb / 2) * (ny * -Math.sin(t) + uy * Math.cos(t))]);
    }
    for (let i = 0; i <= 8; i++) {
        const t = PI / 2 + (PI * i) / 8;
        pts.push([a[0] + (wa / 2) * (nx * -Math.sin(t) + ux * Math.cos(t)), a[1] + (wa / 2) * (ny * -Math.sin(t) + uy * Math.cos(t))]);
    }
    return { k: "poly", pts };
}

/** A torso: wider at the shoulders, a little narrower at the waist, slightly wider at the hips */
export function torso(neck: Pt, hip: Pt, shoulders: number, waist: number, hips: number): Shape {
    const [dx, dy] = [hip[0] - neck[0], hip[1] - neck[1]];
    const len = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / len, dy / len];
    const [nx, ny] = [-uy, ux];
    const at = (t: number, half: number, side: 1 | -1): Pt => [neck[0] + dx * t + nx * half * side, neck[1] + dy * t + ny * half * side];
    const right = [at(0.02, shoulders * 0.42, 1), at(0.1, shoulders / 2, 1), at(0.55, waist / 2, 1), at(0.92, hips / 2, 1), at(1, hips * 0.44, 1)];
    const left = [at(1, hips * 0.44, -1), at(0.92, hips / 2, -1), at(0.55, waist / 2, -1), at(0.1, shoulders / 2, -1), at(0.02, shoulders * 0.42, -1)];
    // round the shoulders off with a gentle curve over the top, from the left shoulder back to the right
    const top: Pt[] = Array.from({ length: 7 }, (_, i) => {
        const s = -1 + (2 * (i + 1)) / 8;
        return [neck[0] + nx * shoulders * 0.42 * s - ux * shoulders * 0.06 * (1 - s * s), neck[1] + ny * shoulders * 0.42 * s - uy * shoulders * 0.06 * (1 - s * s)] as Pt;
    });
    return { k: "poly", pts: [...right, ...left, ...top] };
}

/** An oval head, tilted by `tilt` radians */
export function head(c: Pt, w: number, h: number, tilt = 0): Shape {
    return {
        k: "poly",
        pts: Array.from({ length: 40 }, (_, i): Pt => {
            const t = (2 * PI * i) / 40;
            const [x, y] = [(w / 2) * Math.cos(t), (h / 2) * Math.sin(t) * (Math.sin(t) > 0 ? 1.04 : 1)];
            return [c[0] + x * Math.cos(tilt) - y * Math.sin(tilt), c[1] + x * Math.sin(tilt) + y * Math.cos(tilt)];
        }),
    };
}

/** Hair as a cap over the top of the head, with a soft fringe, following the head's tilt. `long` adds hair down the back. */
export function hair(c: Pt, w: number, h: number, tilt = 0, long = 0): Shape {
    const pts: Pt[] = [];
    const rot = (x: number, y: number): Pt => [c[0] + x * Math.cos(tilt) - y * Math.sin(tilt), c[1] + x * Math.sin(tilt) + y * Math.cos(tilt)];
    // the outer edge, a little bigger than the head
    for (let i = 0; i <= 16; i++) {
        const t = PI * (1.0 - 0.05) + (PI * 1.1 * i) / 16;
        pts.push(rot(((w + 8) / 2) * Math.cos(t), ((h + 8) / 2) * Math.sin(t)));
    }
    if (long) {
        pts.push(rot((w / 2) * 0.98, h * 0.2 + long), rot((w / 2) * 0.72, h * 0.18 + long));
        pts.push(rot((w / 2) * 0.82, -h * 0.02));
    }
    // the fringe: a wavy line across the forehead, from the right side back to the left
    for (let i = 0; i <= 18; i++) {
        const f = 0.92 - (1.84 * i) / 18;
        // gentle scallops, lower at the sides like real hair falling over the temples
        pts.push(rot((w / 2) * f, -h * (0.17 - 0.04 * Math.abs(Math.sin((i * PI) / 4.5)) - 0.12 * f * f + 0.12)));
    }
    if (long) pts.push(rot(-(w / 2) * 0.82, -h * 0.02), rot(-(w / 2) * 0.72, h * 0.18 + long), rot(-(w / 2) * 0.98, h * 0.2 + long));
    return { k: "poly", pts };
}

/** A small rounded hand or foot */
export const blob = (c: Pt, w: number, h: number, tilt = 0): Shape => head(c, w, h, tilt);

/** A person in a pose. Joints are given as points; the parts are built around them. */
export type Pose = {
    head: Pt;
    /** head width; everything else is sized from it */
    size: number;
    tilt?: number;
    neck: Pt;
    hip: Pt;
    elbowL: Pt;
    handL: Pt;
    elbowR: Pt;
    handR: Pt;
    kneeL: Pt;
    footL: Pt;
    kneeR: Pt;
    footR: Pt;
};

/** The shoulder points of a pose, at the top corners of the torso */
export function shoulders(p: Pose): [Pt, Pt] {
    const [dx, dy] = [p.hip[0] - p.neck[0], p.hip[1] - p.neck[1]];
    const len = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [-dy / len, dx / len];
    const half = p.size * 0.62;
    const down: Pt = [p.neck[0] + (dx / len) * p.size * 0.18, p.neck[1] + (dy / len) * p.size * 0.18];
    // "L" is the left of the picture (the figure's own right hand, as when you face someone)
    return [
        [down[0] + nx * half, down[1] + ny * half],
        [down[0] - nx * half, down[1] - ny * half],
    ];
}
export function hips(p: Pose): [Pt, Pt] {
    const [dx, dy] = [p.hip[0] - p.neck[0], p.hip[1] - p.neck[1]];
    const len = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [-dy / len, dx / len];
    const half = p.size * 0.32;
    return [
        [p.hip[0] + nx * half, p.hip[1] + ny * half],
        [p.hip[0] - nx * half, p.hip[1] - ny * half],
    ];
}

export const part = {
    head: (p: Pose) => head(p.head, p.size, p.size * 1.18, p.tilt ?? 0),
    hair: (p: Pose, long = 0) => hair(p.head, p.size, p.size * 1.18, p.tilt ?? 0, long),
    neck: (p: Pose) => limb([p.head[0] * 0.15 + p.neck[0] * 0.85, p.head[1] * 0.15 + p.neck[1] * 0.85], [(p.head[0] + p.neck[0]) / 2, (p.head[1] + p.neck[1]) / 2], p.size * 0.34, p.size * 0.32),
    torso: (p: Pose) => torso(p.neck, p.hip, p.size * 1.36, p.size * 1.08, p.size * 1.12),
    upperArm: (p: Pose, side: "L" | "R") => limb(shoulders(p)[side === "L" ? 0 : 1], side === "L" ? p.elbowL : p.elbowR, p.size * 0.36, p.size * 0.3),
    forearm: (p: Pose, side: "L" | "R") => limb(side === "L" ? p.elbowL : p.elbowR, side === "L" ? p.handL : p.handR, p.size * 0.3, p.size * 0.24),
    hand: (p: Pose, side: "L" | "R") => {
        const [e, h] = side === "L" ? [p.elbowL, p.handL] : [p.elbowR, p.handR];
        const a = Math.atan2(h[1] - e[1], h[0] - e[0]);
        return blob([h[0] + Math.cos(a) * p.size * 0.12, h[1] + Math.sin(a) * p.size * 0.12], p.size * 0.34, p.size * 0.28, a);
    },
    thigh: (p: Pose, side: "L" | "R") => limb(hips(p)[side === "L" ? 0 : 1], side === "L" ? p.kneeL : p.kneeR, p.size * 0.48, p.size * 0.38),
    shin: (p: Pose, side: "L" | "R") => limb(side === "L" ? p.kneeL : p.kneeR, side === "L" ? p.footL : p.footR, p.size * 0.38, p.size * 0.28),
    shoe: (p: Pose, side: "L" | "R", facing: 1 | -1 = 1) => {
        const f = side === "L" ? p.footL : p.footR;
        return blob([f[0] + facing * p.size * 0.16, f[1] + p.size * 0.04], p.size * 0.56, p.size * 0.26);
    },
};

/** A smooth curve of points along an arc (for eyes, mouths, wheels and splashes) */
export const arcPts = (c: Pt, r: number, from: number, to: number, n = 10): Pt[] => Array.from({ length: n + 1 }, (_, i) => [c[0] + r * Math.cos(from + ((to - from) * i) / n), c[1] + r * Math.sin(from + ((to - from) * i) / n)]);

/** The face, drawn small and placed with the head's tilt: two eyes, a smile, and two ears. Eyes sit halfway down the head. */
export function face(p: Pose, mood: "smile" | "open" | "focus" = "smile", look: Pt = [0, 0]) {
    const t = p.tilt ?? 0;
    const at = (x: number, y: number): Pt => [p.head[0] + x * Math.cos(t) - y * Math.sin(t), p.head[1] + x * Math.sin(t) + y * Math.cos(t)];
    const s = p.size;
    const eyeY = s * 0.08;
    const eyes: Shape[] = [-1, 1].map((k) => head(at(k * s * 0.2 + look[0], eyeY + look[1]), s * 0.11, s * 0.15, t));
    const mouth: Shape =
        mood === "open"
            ? head(at(look[0] * 0.5, s * 0.34), s * 0.2, s * 0.15, t)
            : { k: "curve", pts: (mood === "focus" ? [-0.1, 0, 0.1] : [-0.17, 0, 0.17]).map((x, i): Pt => at(s * x + look[0] * 0.5, s * (0.3 + (mood === "focus" ? 0 : i === 1 ? 0.07 : 0)))) };
    const ears: Shape[] = [-1, 1].map((k) => head(at(k * s * 0.5, s * 0.1), s * 0.14, s * 0.22, t));
    return { eyes, mouth, ears };
}

/** A circle as a closed shape of points (for wheels) */
export const ring = (c: Pt, r: number): Shape => ({ k: "ellipse", cx: c[0], cy: c[1], w: 2 * r, h: 2 * r });
