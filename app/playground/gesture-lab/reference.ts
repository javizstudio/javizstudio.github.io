// The reference reader: a careful classifier that looks at 21 landmarks and names the gesture, or says "unknown".
// The player's own rules (rules.ts) are simpler. The tests use this one to prove that the synthetic hands are fair.
import { ASPECT, type Hand, type Label, type V3 } from "./hand-model";

export const FINGER_IDS = [
    [1, 2, 3, 4],
    [5, 6, 7, 8],
    [9, 10, 11, 12],
    [13, 14, 15, 16],
    [17, 18, 19, 20],
];

/** Landmarks to a common scale: x is wider than y in a real picture, so both are put in units of picture height */
export const world = (h: Hand, aspect = ASPECT): V3[] => h.map((p) => ({ x: p.x * aspect, y: p.y, z: p.z * aspect }));

export const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** The angle at b between the lines to a and c, in degrees. 180 is a straight line. */
export function angleAt(a: V3, b: V3, c: V3): number {
    const u = { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
    const v = { x: c.x - b.x, y: c.y - b.y, z: c.z - b.z };
    const dot = u.x * v.x + u.y * v.y + u.z * v.z;
    const l = Math.hypot(u.x, u.y, u.z) * Math.hypot(v.x, v.y, v.z);
    if (!l) return 180;
    return (Math.acos(Math.max(-1, Math.min(1, dot / l))) * 180) / Math.PI;
}
/** The size of the hand: wrist (0) to the knuckle of the middle finger (9) */
export const handSize = (w: V3[]) => dist(w[0], w[9]) || 1e-6;

export type FingerState = "out" | "curled" | "half";

/** Bend at the middle joint of a finger (not the thumb): 180 is straight, about 90 is curled */
export const pipAngle = (w: V3[], f: number) => angleAt(w[FINGER_IDS[f][0]], w[FINGER_IDS[f][1]], w[FINGER_IDS[f][2]]);
/** How far the thumb tip is from the knuckle of the little finger, compared with the hand size */
export const thumbReach = (w: V3[]) => dist(w[4], w[17]) / handSize(w);

export function fingerStates(h: Hand, aspect = ASPECT): FingerState[] {
    const w = world(h, aspect);
    const t = thumbReach(w);
    const out: FingerState[] = [t >= THUMB_OUT ? "out" : t <= THUMB_TUCKED ? "curled" : "half"];
    for (let f = 1; f < 5; f++) {
        const a = pipAngle(w, f);
        out.push(a >= ANGLE_OUT ? "out" : a <= ANGLE_CURLED ? "curled" : "half");
    }
    return out;
}
export const ANGLE_OUT = 146;
export const ANGLE_CURLED = 114;
export const THUMB_OUT = 1.05;
export const THUMB_TUCKED = 0.96;
/** Thumb tip to index tip, compared with the hand size: closer than this counts as touching */
export const TOUCH = 0.3;

/** Direction of the thumb in the picture, in degrees from "up" (0), turning clockwise: 90 is right, 180 is down */
export function thumbAngle(h: Hand): number {
    const a = h[2];
    const b = h[4];
    const dx = (b.x - a.x) * ASPECT;
    const dy = b.y - a.y;
    return (Math.atan2(dx, -dy) * 180) / Math.PI;
}
/** Smallest turn between two directions, in degrees (0..180) */
export const turnBetween = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

export type Reading = "open" | "fist" | "one" | "peace" | "three" | "four" | "thumbsUp" | "thumbsDown" | "pinch" | "ok" | "rock" | "call" | "ell" | "thumbThree" | "unknown";

const KEY: Record<string, Reading> = {
    "11111": "open",
    "00000": "fist",
    "01000": "one",
    "01100": "peace",
    "01110": "three",
    "01111": "four",
    "01001": "rock",
    "10001": "call",
    "11000": "ell",
    "11100": "thumbThree",
};

/** The reference reading of one hand */
export function readHand(h: Hand, aspect = ASPECT): Reading {
    const w = world(h, aspect);
    const size = handSize(w);
    const st = fingerStates(h, aspect);
    // thumb tip and index tip together: a pinch or an OK sign, depending on the other three fingers
    if (dist(w[4], w[8]) / size < TOUCH) {
        const rest = st.slice(2);
        if (rest.every((s) => s === "out")) return "ok";
        if (rest.every((s) => s === "curled")) return "pinch";
        return "unknown";
    }
    if (st.includes("half")) return "unknown";
    const bits = st.map((s) => (s === "out" ? "1" : "0")).join("");
    if (bits === "10000") {
        const a = thumbAngle(h);
        if (turnBetween(a, 0) <= THUMB_TOLERANCE) return "thumbsUp";
        if (turnBetween(a, 180) <= THUMB_TOLERANCE) return "thumbsDown";
        return "unknown";
    }
    return KEY[bits] ?? "unknown";
}
export const THUMB_TOLERANCE = 35;

// ---------- left, right and mirrors ----------

/**
 * Which hand is it? Looking at where the thumb is: in the picture, compare the thumb base (1) with the little-finger
 * base (17) on the x axis. This only works when you also know which side of the hand the camera sees and whether
 * the picture is a mirror image.
 *
 * Right hand, palm towards a camera that is not mirrored: the thumb is on the right side of the picture.
 */
export function handFromThumb(h: Hand, facing: "palm" | "back", mirrored: boolean): "left" | "right" {
    const thumbOnRight = h[1].x > h[17].x;
    // a right hand has its thumb on the right when the palm faces a camera that is not mirrored; the back of the hand or a mirror each flip that
    const thumbOnRightIfRight = (facing === "palm") !== mirrored;
    return thumbOnRight === thumbOnRightIfRight ? "right" : "left";
}

/** MediaPipe assumes a mirror image. If it is given a picture that is not mirrored, its Left and Right are swapped, so swap them back. */
export const realHand = (label: Label, pictureIsMirrored: boolean): "left" | "right" => {
    const said = label === "Right" ? "right" : "left";
    return pictureIsMirrored ? said : said === "right" ? "left" : "right";
};
