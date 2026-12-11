// A small articulated hand: a palm and five fingers made of joints, in 3D-ish coordinates.
// It gives the 21 landmarks in the same order as the MediaPipe Hand Landmarker, so the same hand can be
// drawn as an SVG, used as "recorded camera data" with noise, and used to test the classifiers.
//
// Landmark order (MediaPipe): 0 wrist; thumb 1 CMC, 2 MCP, 3 IP, 4 tip; index 5 MCP, 6 PIP, 7 DIP, 8 tip;
// middle 9-12; ring 13-16; pinky 17-20.

export type V3 = { x: number; y: number; z: number };
/** Landmarks in image form: x and y in 0..1 (y grows downwards), z is depth in the same scale as x, smaller = closer to the camera. */
export type Landmark = V3;
export type Hand = Landmark[];

export const LANDMARKS = 21;
/** What MediaPipe calls a hand */
export type Label = "Left" | "Right";
export const LANDMARK_NAMES = [
    "wrist",
    "thumb CMC",
    "thumb MCP",
    "thumb IP",
    "thumb tip",
    "index MCP",
    "index PIP",
    "index DIP",
    "index tip",
    "middle MCP",
    "middle PIP",
    "middle DIP",
    "middle tip",
    "ring MCP",
    "ring PIP",
    "ring DIP",
    "ring tip",
    "pinky MCP",
    "pinky PIP",
    "pinky DIP",
    "pinky tip",
];
export const FINGER_NAMES = ["thumb", "index", "middle", "ring", "pinky"] as const;
export type FingerName = (typeof FINGER_NAMES)[number];
/** First landmark of each finger: thumb 1, index 5, middle 9, ring 13, pinky 17 */
export const FINGER_START = [1, 5, 9, 13, 17];
/** Camera pictures are wider than they are tall. x and y are both 0..1, so one unit of x is longer than one unit of y. */
export const ASPECT = 4 / 3;

// ---------- the hand in its own space ----------
// Right hand, palm towards the viewer, fingers pointing up (+y), thumb on the +x side, +z towards the viewer.
// The distance from the wrist to the knuckle of the middle finger is 1.

export type FingerPose = { a1: number; a2: number; a3: number; spread: number };
export type ThumbPose = { h: [number, number, number]; f: [number, number, number] };
export type Pose = { thumb: ThumbPose; fingers: [FingerPose, FingerPose, FingerPose, FingerPose] };

const MCP: [number, number][] = [
    [0.3, 0.93],
    [0, 1],
    [-0.25, 0.94],
    [-0.5, 0.82],
];
const SEG: [number, number, number][] = [
    [0.43, 0.25, 0.21],
    [0.47, 0.28, 0.22],
    [0.43, 0.26, 0.21],
    [0.34, 0.19, 0.18],
];
const THUMB_BASE: V3 = { x: 0.18, y: 0.08, z: 0.04 };
const THUMB_SEG = [0.4, 0.3, 0.25];
const rad = (d: number) => (d * Math.PI) / 180;

/** A finger bent by `curl`: 0 is straight, 1 is fully curled into the palm. Spread is the sideways angle (+ is away from the middle finger on the right hand). */
export const finger = (curl: number, spread = 0): FingerPose => ({ a1: curl * 80, a2: curl * 95, a3: curl * 60, spread });

/** The first joint index for a finger's bend: used by the classifiers' tests */
export function localHand(p: Pose): V3[] {
    const out: V3[] = [{ x: 0, y: 0, z: 0 }];
    // thumb
    let cur: V3 = { ...THUMB_BASE };
    out.push(cur);
    for (let i = 0; i < 3; i++) {
        const h = rad(p.thumb.h[i]);
        const f = rad(p.thumb.f[i]);
        cur = { x: cur.x + THUMB_SEG[i] * Math.sin(h) * Math.cos(f), y: cur.y + THUMB_SEG[i] * Math.cos(h) * Math.cos(f), z: cur.z + THUMB_SEG[i] * Math.sin(f) };
        out.push(cur);
    }
    // four fingers
    for (let k = 0; k < 4; k++) {
        const fp = p.fingers[k];
        let q: V3 = { x: MCP[k][0], y: MCP[k][1], z: 0 };
        out.push(q);
        let a = 0;
        for (let i = 0; i < 3; i++) {
            a += [fp.a1, fp.a2, fp.a3][i];
            const s = rad(fp.spread);
            const c = Math.cos(rad(a));
            q = { x: q.x + SEG[k][i] * Math.sin(s) * c, y: q.y + SEG[k][i] * Math.cos(s) * c, z: q.z + SEG[k][i] * Math.sin(rad(a)) };
            out.push(q);
        }
    }
    return out;
}

// ---------- poses ----------
const OUT = (spread: number) => finger(0.03, spread);
const CURL = (spread = 0) => finger(1, spread);
const THUMB_OUT: ThumbPose = { h: [42, 38, 30], f: [8, 4, 2] };
const THUMB_TUCK: ThumbPose = { h: [15, -50, -75], f: [40, 48, 38] };
const THUMB_SIDE: ThumbPose = { h: [85, 88, 90], f: [10, 5, 0] };

const base = (thumb: ThumbPose, fingers: Pose["fingers"]): Pose => ({ thumb, fingers });

/** Searches for thumb angles that bring the thumb tip to `target` (a small grid search, so no maths library is needed). */
export function reachThumb(fingers: Pose["fingers"], target: V3): ThumbPose {
    let best: ThumbPose = THUMB_OUT;
    let bestD = Infinity;
    const tryIt = (t: ThumbPose) => {
        const tip = localHand({ thumb: t, fingers })[4];
        const d = Math.hypot(tip.x - target.x, tip.y - target.y, tip.z - target.z);
        if (d < bestD) {
            bestD = d;
            best = t;
        }
    };
    for (let h1 = 10; h1 <= 80; h1 += 10)
        for (let f1 = 0; f1 <= 70; f1 += 10)
            for (let dh = -40; dh <= 40; dh += 20)
                for (let f2 = 0; f2 <= 80; f2 += 10) tryIt({ h: [h1, h1 + dh, h1 + dh], f: [f1, f2, f2 * 0.7] });
    // refine around the best answer
    for (let round = 0; round < 3; round++) {
        const c = best;
        for (let a = -6; a <= 6; a += 3)
            for (let b = -6; b <= 6; b += 3)
                for (let e = -6; e <= 6; e += 3) tryIt({ h: [c.h[0] + a, c.h[1] + b, c.h[2] + e], f: [c.f[0] + a, c.f[1] + b, c.f[2] + e] });
    }
    return best;
}

export function tipOf(fingers: Pose["fingers"], k: number): V3 {
    return localHand({ thumb: THUMB_OUT, fingers })[8 + 4 * k];
}

export type PoseName =
    | "open"
    | "fist"
    | "one"
    | "peace"
    | "three"
    | "four"
    | "thumbsUp"
    | "thumbsDown"
    | "pinch"
    | "ok"
    | "rock"
    | "call"
    | "ell"
    | "hook"
    | "sevenPinch"
    | "crossed"
    | "fig"
    | "purse"
    | "beckon"
    | "thumbThree"
    | "thumbTwo"
    | "thumbOne"
    | "wave";

const cache = new Map<PoseName, Pose>();

function makePose(name: PoseName): Pose {
    const sp = { i: 7, m: 1, r: -5, p: -12 };
    const F = (i: FingerPose, m: FingerPose, r: FingerPose, p: FingerPose): Pose["fingers"] => [i, m, r, p];
    switch (name) {
        case "open":
        case "wave":
            return base(THUMB_OUT, F(OUT(sp.i), OUT(sp.m), OUT(sp.r), OUT(sp.p)));
        case "fist":
            return base(THUMB_TUCK, F(CURL(), CURL(), CURL(), CURL()));
        case "one":
            return base(THUMB_TUCK, F(OUT(2), CURL(), CURL(), CURL()));
        case "peace":
            return base(THUMB_TUCK, F(OUT(10), OUT(-6), CURL(), CURL()));
        case "three":
            return base(THUMB_TUCK, F(OUT(8), OUT(0), OUT(-8), CURL()));
        case "four":
            return base(THUMB_TUCK, F(OUT(sp.i), OUT(sp.m), OUT(sp.r), OUT(sp.p)));
        case "thumbOne":
            return base(THUMB_OUT, F(CURL(), CURL(), CURL(), CURL()));
        case "thumbTwo":
            return base(THUMB_OUT, F(OUT(8), CURL(), CURL(), CURL()));
        case "thumbThree":
            return base(THUMB_OUT, F(OUT(8), OUT(0), CURL(), CURL()));
        case "thumbsUp":
            return base(THUMB_SIDE, F(CURL(), CURL(), CURL(), CURL()));
        case "thumbsDown":
            return base(THUMB_SIDE, F(CURL(), CURL(), CURL(), CURL()));
        case "rock":
            return base(THUMB_TUCK, F(OUT(10), CURL(), CURL(), OUT(-14)));
        case "call":
            return base({ h: [60, 62, 62], f: [8, 4, 0] }, F(CURL(), CURL(), CURL(), OUT(-16)));
        case "ell":
            return base({ h: [70, 70, 70], f: [8, 3, 0] }, F(OUT(2), CURL(), CURL(), CURL()));
        case "hook":
            return base(THUMB_TUCK, F({ a1: 8, a2: 92, a3: 50, spread: 2 }, CURL(), CURL(), CURL()));
        case "pinch": {
            const fingers = F({ a1: 48, a2: 70, a3: 40, spread: 4 }, CURL(), CURL(), CURL());
            return base(reachThumb(fingers, tipOf(fingers, 0)), fingers);
        }
        case "ok": {
            const fingers = F({ a1: 48, a2: 70, a3: 40, spread: 4 }, OUT(-1), OUT(-8), OUT(-16));
            return base(reachThumb(fingers, tipOf(fingers, 0)), fingers);
        }
        case "sevenPinch": {
            const fingers = F({ a1: 52, a2: 70, a3: 40, spread: -13 }, { a1: 52, a2: 70, a3: 40, spread: 6 }, CURL(), CURL());
            const a = tipOf(fingers, 0);
            const b = tipOf(fingers, 1);
            return base(reachThumb(fingers, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }), fingers);
        }
        case "crossed":
            return base(THUMB_TUCK, F(OUT(-14), OUT(14), CURL(), CURL()));
        case "fig": {
            // a fist with the thumb tip pushed up between the index and middle fingers
            const fingers = F(CURL(), CURL(), CURL(), CURL());
            return base(reachThumb(fingers, { x: 0.15, y: 1.0, z: 0.6 }), fingers);
        }
        case "beckon":
            return base(THUMB_TUCK, F({ a1: 15, a2: 62, a3: 38, spread: 1 }, CURL(), CURL(), CURL()));
        case "purse": {
            const fingers = F({ a1: 40, a2: 55, a3: 30, spread: -18 }, { a1: 40, a2: 55, a3: 30, spread: -2 }, { a1: 42, a2: 55, a3: 30, spread: 14 }, { a1: 46, a2: 55, a3: 30, spread: 30 });
            const a = tipOf(fingers, 1);
            return base(reachThumb(fingers, a), fingers);
        }
    }
}

/** A pose from five on/off fingers: thumb, index, middle, ring, pinky. Fingers that are on are out, the others are curled. */
export function poseFromFingers(up: boolean[]): Pose {
    const spread = [7, 1, -5, -12];
    // when only some fingers are out they lean away from each other a little
    const fingers = [0, 1, 2, 3].map((k) => (up[k + 1] ? finger(0.03, spread[k] * (k < 2 ? 1.2 : 1)) : finger(1, 0))) as Pose["fingers"];
    return { thumb: up[0] ? THUMB_OUT : THUMB_TUCK, fingers };
}

export function poseOf(name: PoseName): Pose {
    let p = cache.get(name);
    if (!p) {
        p = makePose(name);
        cache.set(name, p);
    }
    return p;
}

/** How much the hand is turned on the screen for a pose by default, in degrees (a thumbs up is a fist turned on its side) */
export const DEFAULT_ROLL: Partial<Record<PoseName, number>> = { thumbsUp: 90, thumbsDown: -90 };
/** Poses with a bent finger read better seen a little from the side (turned about the long axis, in degrees) */
export const DEFAULT_YAW: Partial<Record<PoseName, number>> = { pinch: 55, ok: 55, hook: 85, beckon: 80, sevenPinch: 55, fig: 12, purse: 50, thumbsUp: 25, thumbsDown: 25 };

// ---------- placing the hand in a picture ----------
export type View = {
    hand: "left" | "right";
    /** which side of the hand the camera sees */
    facing: "palm" | "back";
    /** turning the hand on the screen, in degrees (counter-clockwise) */
    roll: number;
    /** turning it about its long axis, in degrees */
    yaw: number;
    /** tipping it towards or away from the camera, in degrees */
    pitch: number;
    /** hand size in the picture, as a fraction of the picture width (wrist to middle knuckle) */
    scale: number;
    cx: number;
    cy: number;
};

export const defaultView = (): View => ({ hand: "right", facing: "palm", roll: 0, yaw: 0, pitch: 0, scale: 0.3, cx: 0.5, cy: 0.55 });

/** The 21 landmarks of a pose seen from a view: as a camera that is NOT mirrored would see them. */
export function place(pose: Pose, v: View): Hand {
    const pts = localHand(pose);
    const yaw = rad(v.yaw + (v.facing === "back" ? 180 : 0));
    const pitch = rad(v.pitch);
    const roll = rad(v.roll);
    // The hand is rolled about its middle, so cx, cy are the middle of the palm
    const mid = { x: 0, y: 0.5 };
    const out = pts.map((p0) => {
        let x = (v.hand === "left" ? -1 : 1) * p0.x - mid.x;
        let y = p0.y - mid.y;
        let z = p0.z;
        // about the long axis (y)
        [x, z] = [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
        // tip towards the camera (x axis)
        [y, z] = [y * Math.cos(pitch) - z * Math.sin(pitch), y * Math.sin(pitch) + z * Math.cos(pitch)];
        // roll on the screen (z axis)
        [x, y] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];
        return { x: v.cx + x * v.scale, y: v.cy - y * v.scale * ASPECT, z: -z * v.scale };
    });
    return out;
}

/** Flip a picture left to right, like a selfie mirror: x becomes 1 - x */
export const mirrorImage = (h: Hand): Hand => h.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
