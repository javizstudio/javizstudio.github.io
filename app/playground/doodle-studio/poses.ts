// Doodle Studio, "Stick-figure poses": the skeleton. A stick figure has fixed bone lengths. A pose is only a set of
// bone directions (angles), so every pose keeps the same body proportions. Angles are in degrees on the screen:
// 0 = right, 90 = down, 180 = left, -90 = up. Each angle is the direction of one bone, measured from the screen,
// not from the bone before it.

import type { Pt, Shape } from "./geometry";
import { W, H } from "./geometry";

/** Bone lengths in drawing units. The head is big and friendly, like a drawing by a child. */
export const SKELETON = {
    /** radius of the head circle */
    headR: 34,
    /** from the top of the spine (the shoulders) to the middle of the head */
    neck: 48,
    spine: 92,
    upperArm: 54,
    foreArm: 48,
    thigh: 64,
    shin: 60,
    /** the hand is a small circle at the end of the arm */
    handR: 6,
    /** the foot is a short line from the ankle */
    foot: 22,
} as const;

/** The y of the ground line under the feet */
export const GROUND = 400;
/** Poses stay inside this frame, so nothing touches the edge of the paper */
export const MARGIN = 8;

export type Angles = {
    /** hip to shoulders */
    spine: number;
    /** shoulders to the middle of the head */
    head: number;
    /** [upper arm, forearm]. The "far" limbs are the ones behind the body: they are drawn first. */
    armFar: [number, number];
    armNear: [number, number];
    /** [thigh, shin] */
    legFar: [number, number];
    legNear: [number, number];
};
/** Optional direction of each foot (far, near); null means "flat on the ground", at a right angle to the shin */
export type FootAngles = [number | null, number | null];

export type Joints = {
    hip: Pt;
    neck: Pt;
    head: Pt;
    elbowFar: Pt;
    handFar: Pt;
    elbowNear: Pt;
    handNear: Pt;
    kneeFar: Pt;
    ankleFar: Pt;
    kneeNear: Pt;
    ankleNear: Pt;
    toeFar: Pt;
    toeNear: Pt;
};
export type JointName = Exclude<keyof Joints, "toeFar" | "toeNear">;
/** The joints a child can drag in the pose maker */
export const DRAGGABLE: JointName[] = ["hip", "neck", "head", "elbowFar", "handFar", "elbowNear", "handNear", "kneeFar", "ankleFar", "kneeNear", "ankleNear"];

const rad = (d: number) => (d * Math.PI) / 180;
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The point `len` away from `from`, in direction `deg` */
export const step = (from: Pt, deg: number, len: number): Pt => [from[0] + Math.cos(rad(deg)) * len, from[1] + Math.sin(rad(deg)) * len];
/** The direction from a to b in degrees, from -180 to 180 */
export const angleTo = (a: Pt, b: Pt) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/** Where all the joints are, for a hip position. This is the only place that turns angles into points. */
export function jointsOf(a: Angles, hip: Pt, o: { facing?: 1 | -1; foot?: FootAngles } = {}): Joints {
    const S = SKELETON;
    const facing = o.facing ?? 1;
    const neck = step(hip, a.spine, S.spine);
    const head = step(neck, a.head, S.neck);
    const elbowFar = step(neck, a.armFar[0], S.upperArm);
    const handFar = step(elbowFar, a.armFar[1], S.foreArm);
    const elbowNear = step(neck, a.armNear[0], S.upperArm);
    const handNear = step(elbowNear, a.armNear[1], S.foreArm);
    const kneeFar = step(hip, a.legFar[0], S.thigh);
    const ankleFar = step(kneeFar, a.legFar[1], S.shin);
    const kneeNear = step(hip, a.legNear[0], S.thigh);
    const ankleNear = step(kneeNear, a.legNear[1], S.shin);
    const flat = (shin: number) => shin - 90 * facing;
    const toeFar = step(ankleFar, o.foot?.[0] ?? flat(a.legFar[1]), S.foot);
    const toeNear = step(ankleNear, o.foot?.[1] ?? flat(a.legNear[1]), S.foot);
    return { hip, neck, head, elbowFar, handFar, elbowNear, handNear, kneeFar, ankleFar, kneeNear, ankleNear, toeFar, toeNear };
}

/** Angles that make a two-bone limb reach a point (for the author of a pose). `target` is measured from the start of the limb.
 * bend 1 turns the joint one way and -1 the other. For a leg that reaches straight down, -1 puts the knee in front (to the right). */
export function reach(l1: number, l2: number, target: Pt, bend: 1 | -1): [number, number] {
    const d = Math.min(Math.hypot(target[0], target[1]), l1 + l2 - 0.01);
    const phi = Math.atan2(target[1], target[0]);
    const alpha = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
    const upper = phi + bend * alpha;
    const joint: Pt = [Math.cos(upper) * l1, Math.sin(upper) * l1];
    const lower = Math.atan2(target[1] - joint[1], target[0] - joint[0]);
    return [Math.round(((upper * 180) / Math.PI) * 10) / 10, Math.round(((lower * 180) / Math.PI) * 10) / 10];
}
export const legReach = (target: Pt, bend: 1 | -1) => reach(SKELETON.thigh, SKELETON.shin, target, bend);
export const armReach = (target: Pt, bend: 1 | -1) => reach(SKELETON.upperArm, SKELETON.foreArm, target, bend);

/** Every point of the figure that can touch something (the head counts by its edge unless the figure is lying down) */
const extent = (j: Joints, lying: boolean) => {
    const R = SKELETON.headR;
    const pts: Pt[] = [j.hip, j.neck, j.elbowFar, j.handFar, j.elbowNear, j.handNear, j.kneeFar, j.ankleFar, j.kneeNear, j.ankleNear, j.toeFar, j.toeNear];
    const xs = [...pts.map((p) => p[0]), j.head[0] - R, j.head[0] + R];
    const ys = [...pts.map((p) => p[1]), j.head[1] - R, lying ? j.head[1] : j.head[1] + R];
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
};
export const bodyBox = (j: Joints) => extent(j, false);

export type Stance = "stand" | "air" | "floor";
export type Mood = "smile" | "open" | "sad" | "scared" | "angry" | "sleep";
export type PoseGroup = "everyday" | "moving" | "sports" | "resting" | "feelings";

export type Pose = {
    /** a stable id: the lesson is `pose-<id>` */
    id: string;
    name: string;
    group: PoseGroup;
    /** one line: what makes the pose readable */
    tip: string;
    angles: Angles;
    /** stand: a foot is on the ground. air: the figure is off the ground (lift, or hipAbove). floor: sitting or lying on it. */
    stance: Stance;
    /** how far the lowest point is above the ground line (air) */
    lift?: number;
    /** or: how far the hip is above the ground line (for a figure on a bike) */
    hipAbove?: number;
    /** the figure is lying down: the head may rest on the ground */
    lying?: boolean;
    /** moves the figure to the left (negative) or right, from the middle of the paper */
    dx?: number;
    facing?: 1 | -1;
    /** where the eyes look, in degrees: negative is up, positive is down */
    gaze?: number;
    mood?: Mood;
    foot?: FootAngles;
};

/** The joints of a pose, put in the drawing area: in the middle, with the lowest point on the ground (or lifted). */
export function place(p: Pose): Joints {
    const raw = jointsOf(p.angles, [0, 0], { facing: p.facing, foot: p.foot });
    const box = extent(raw, !!p.lying);
    const shiftX = W / 2 + (p.dx ?? 0) - (box.minX + box.maxX) / 2;
    const shiftY = p.hipAbove !== undefined ? GROUND - p.hipAbove : GROUND - (p.lift ?? 0) - box.maxY;
    return jointsOf(p.angles, [shiftX, shiftY], { facing: p.facing, foot: p.foot });
}

// ---------- drawing the figure as traceable shapes ----------
export type Extra = { shape: Shape; style: { stroke: string; fill?: string; fillStyle?: "solid"; weight?: number } };

export const LOOK = {
    far: "#64748b",
    near: "#0f172a",
    spine: "#1e293b",
    headFill: "#fef3c7",
    skin: "#fcd9b6",
};

export type Figure = {
    head: Shape;
    spine: Shape;
    /** each limb is a path of two bones, from the shoulder or the hip: [start, bend, end] */
    armFar: Shape;
    armNear: Shape;
    legFar: Shape;
    legNear: Shape;
    /** small details the game draws when the limb or the head is traced */
    neck: Extra;
    face: Extra[];
    handFar: Extra;
    handNear: Extra;
    footFar: Extra;
    footNear: Extra;
};

const circle = (c: Pt, d: number): Shape => ({ k: "ellipse", cx: c[0], cy: c[1], w: d, h: d });

/** Face features, turned with the head: the eyes look the way `gaze` says */
export function faceExtras(head: Pt, headAngle: number, facing: 1 | -1, mood: Mood, gaze: number): Extra[] {
    const r = rad(headAngle + 90 + gaze * facing);
    const at = (x: number, y: number): Pt => [head[0] + (x * facing) * Math.cos(r) - y * Math.sin(r), head[1] + (x * facing) * Math.sin(r) + y * Math.cos(r)];
    const ink = LOOK.spine;
    const out: Extra[] = [];
    const eyeSize = mood === "scared" ? 10 : 8;
    for (const dx of [-8, 12])
        out.push(mood === "sleep" ? { shape: { k: "curve", pts: [at(dx - 5, -7), at(dx, -3), at(dx + 5, -7)] }, style: { stroke: ink, weight: 2.4 } } : { shape: circle(at(dx, -6), eyeSize), style: { stroke: ink, fill: ink, fillStyle: "solid", weight: 1.4 } });
    if (mood === "angry") {
        out.push({ shape: { k: "line", a: at(-16, -17), b: at(-2, -11) }, style: { stroke: ink, weight: 3 } });
        out.push({ shape: { k: "line", a: at(6, -11), b: at(20, -17) }, style: { stroke: ink, weight: 3 } });
    }
    const mx = 2;
    if (mood === "open" || mood === "scared") out.push({ shape: { k: "ellipse", cx: at(mx + 2, 17)[0], cy: at(mx + 2, 17)[1], w: mood === "scared" ? 11 : 17, h: mood === "scared" ? 14 : 15 }, style: { stroke: ink, fill: "#f87171", fillStyle: "solid", weight: 1.8 } });
    else if (mood === "sad" || mood === "angry") out.push({ shape: { k: "curve", pts: [at(mx - 9, 21), at(mx + 2, 14), at(mx + 13, 21)] }, style: { stroke: ink, weight: 2.6 } });
    else out.push({ shape: { k: "curve", pts: [at(mx - 10, 12), at(mx + 2, 20), at(mx + 14, 12)] }, style: { stroke: ink, weight: 2.6 } });
    return out;
}

/** The shapes a pose is drawn with */
export function figureOf(j: Joints, a: Angles, o: { facing?: 1 | -1; mood?: Mood; gaze?: number } = {}): Figure {
    const facing = o.facing ?? 1;
    const S = SKELETON;
    const toward = (from: Pt, to: Pt, len: number): Pt => [from[0] + ((to[0] - from[0]) / (dist(from, to) || 1)) * len, from[1] + ((to[1] - from[1]) / (dist(from, to) || 1)) * len];
    const hand = (elbow: Pt, h: Pt): Extra => ({ shape: circle(toward(elbow, h, S.foreArm + S.handR * 0.6), S.handR * 2), style: { stroke: LOOK.spine, fill: LOOK.skin, fillStyle: "solid", weight: 2 } });
    const foot = (ankle: Pt, toe: Pt, colour: string): Extra => ({ shape: { k: "line", a: ankle, b: toe }, style: { stroke: colour, weight: 5 } });
    return {
        head: circle(j.head, S.headR * 2),
        spine: { k: "line", a: j.hip, b: j.neck },
        armFar: { k: "path", pts: [j.neck, j.elbowFar, j.handFar] },
        armNear: { k: "path", pts: [j.neck, j.elbowNear, j.handNear] },
        legFar: { k: "path", pts: [j.hip, j.kneeFar, j.ankleFar] },
        legNear: { k: "path", pts: [j.hip, j.kneeNear, j.ankleNear] },
        // the neck: a short line from the shoulders to the edge of the head
        neck: { shape: { k: "line", a: j.neck, b: toward(j.head, j.neck, S.headR) }, style: { stroke: LOOK.spine, weight: 4.5 } },
        face: faceExtras(j.head, a.head, facing, o.mood ?? "smile", o.gaze ?? 0),
        handFar: hand(j.elbowFar, j.handFar),
        handNear: hand(j.elbowNear, j.handNear),
        footFar: foot(j.ankleFar, j.toeFar, LOOK.far),
        footNear: foot(j.ankleNear, j.toeNear, LOOK.near),
    };
}

// ---------- the pose maker: dragging a joint ----------
/** A figure that can be moved: where the hip is, and the bone directions */
export type Rig = { hip: Pt; angles: Angles; facing?: 1 | -1; foot?: FootAngles };

const copyAngles = (a: Angles): Angles => ({ spine: a.spine, head: a.head, armFar: [...a.armFar], armNear: [...a.armNear], legFar: [...a.legFar], legNear: [...a.legNear] });
export const rigJoints = (r: Rig) => jointsOf(r.angles, r.hip, { facing: r.facing, foot: r.foot });

/** Slide the whole figure so that all of it is inside the paper */
export function keepInside(r: Rig): Rig {
    const b = extent(rigJoints(r), false);
    const dx = b.minX < MARGIN ? MARGIN - b.minX : b.maxX > W - MARGIN ? W - MARGIN - b.maxX : 0;
    const dy = b.minY < MARGIN ? MARGIN - b.minY : b.maxY > H - MARGIN ? H - MARGIN - b.maxY : 0;
    return dx || dy ? { ...r, hip: [r.hip[0] + dx, r.hip[1] + dy] } : r;
}

/**
 * Drag a joint to `target`. The bone that ends at this joint turns about its start, so it keeps its length: the joint
 * goes to the nearest point on the circle round the start, never further away. The bones beyond it turn with it.
 * Dragging the hip moves the whole figure.
 */
export function dragJoint(r: Rig, joint: JointName, target: Pt): Rig {
    const j = rigJoints(r);
    const a = copyAngles(r.angles);
    if (joint === "hip") return keepInside({ ...r, hip: target });
    const turn = (from: Pt, old: number) => wrap(angleTo(from, target) - old);
    switch (joint) {
        case "neck": {
            const d = turn(j.hip, a.spine);
            a.spine += d;
            a.head += d;
            a.armFar = [a.armFar[0] + d, a.armFar[1] + d];
            a.armNear = [a.armNear[0] + d, a.armNear[1] + d];
            break;
        }
        case "head":
            a.head = angleTo(j.neck, target);
            break;
        case "elbowFar": {
            const d = turn(j.neck, a.armFar[0]);
            a.armFar = [a.armFar[0] + d, a.armFar[1] + d];
            break;
        }
        case "elbowNear": {
            const d = turn(j.neck, a.armNear[0]);
            a.armNear = [a.armNear[0] + d, a.armNear[1] + d];
            break;
        }
        case "handFar":
            a.armFar = [a.armFar[0], angleTo(j.elbowFar, target)];
            break;
        case "handNear":
            a.armNear = [a.armNear[0], angleTo(j.elbowNear, target)];
            break;
        case "kneeFar": {
            const d = turn(j.hip, a.legFar[0]);
            a.legFar = [a.legFar[0] + d, a.legFar[1] + d];
            break;
        }
        case "kneeNear": {
            const d = turn(j.hip, a.legNear[0]);
            a.legNear = [a.legNear[0] + d, a.legNear[1] + d];
            break;
        }
        case "ankleFar":
            a.legFar = [a.legFar[0], angleTo(j.kneeFar, target)];
            break;
        case "ankleNear":
            a.legNear = [a.legNear[0], angleTo(j.kneeNear, target)];
            break;
    }
    return keepInside({ ...r, angles: a });
}

/** The same figure, turned to face the other way */
export function flipRig(r: Rig): Rig {
    const f = (d: number) => wrap(180 - d);
    const a = r.angles;
    const j = rigJoints(r);
    const mirrored: Angles = { spine: f(a.spine), head: f(a.head), armFar: [f(a.armFar[0]), f(a.armFar[1])], armNear: [f(a.armNear[0]), f(a.armNear[1])], legFar: [f(a.legFar[0]), f(a.legFar[1])], legNear: [f(a.legNear[0]), f(a.legNear[1])] };
    // keep the middle of the figure where it was
    const b = extent(j, false);
    const after = extent(jointsOf(mirrored, r.hip, { facing: r.facing === -1 ? 1 : -1 }), false);
    const hip: Pt = [r.hip[0] + (b.minX + b.maxX) / 2 - (after.minX + after.maxX) / 2, r.hip[1]];
    return keepInside({ hip, angles: mirrored, facing: r.facing === -1 ? 1 : -1, foot: r.foot ? [r.foot[0] === null ? null : f(r.foot[0]), r.foot[1] === null ? null : f(r.foot[1])] : undefined });
}

export const rigOf = (p: Pose): Rig => {
    const j = place(p);
    return { hip: j.hip, angles: copyAngles(p.angles), facing: p.facing, foot: p.foot };
};

/** The length of every bone, for checking. In the order: head, spine, upper arm x2, forearm x2, thigh x2, shin x2 */
export function boneLengths(j: Joints): number[] {
    return [dist(j.neck, j.head), dist(j.hip, j.neck), dist(j.neck, j.elbowFar), dist(j.neck, j.elbowNear), dist(j.elbowFar, j.handFar), dist(j.elbowNear, j.handNear), dist(j.hip, j.kneeFar), dist(j.hip, j.kneeNear), dist(j.kneeFar, j.ankleFar), dist(j.kneeNear, j.ankleNear)];
}
export const BONE_WANT = [SKELETON.neck, SKELETON.spine, SKELETON.upperArm, SKELETON.upperArm, SKELETON.foreArm, SKELETON.foreArm, SKELETON.thigh, SKELETON.thigh, SKELETON.shin, SKELETON.shin];
