// "Recorded" camera data made from the hand model: no camera needed. Every frame is a hand pose, turned and
// placed a little differently, with measuring noise added to the landmarks, like a real tracker would give.
import { type Label, DEFAULT_ROLL, DEFAULT_YAW, defaultView, finger, mirrorImage, place, poseOf, reachThumb, tipOf, type Hand, type Pose, type PoseName, type View } from "./hand-model";

/** A small seeded random generator (mulberry32), so every level and every test run sees the same frames */
export function rng(seed: number) {
    let a = seed >>> 0;
    const next = () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const gauss = () => Math.sqrt(-2 * Math.log(next() || 1e-9)) * Math.cos(2 * Math.PI * next());
    return { next, gauss, range: (lo: number, hi: number) => lo + (hi - lo) * next() };
}
export type { Label };
export type Rng = ReturnType<typeof rng>;


export type Frame = {
    /** landmarks as the tracker reports them: x, y in 0..1, z depth */
    landmarks: Hand;
    /** how sure the tracker is that this is a hand (0..1) */
    score: number;
    /** the tracker's guess of the hand, in the image it was given */
    label: Label;
    /** what the picture really shows */
    truth: { pose: string; hand: "left" | "right"; facing: "palm" | "back"; mirrored: boolean };
};

export type Spec = {
    pose: PoseName | Pose;
    /** a name for the truth, when `pose` is a custom pose */
    name?: string;
    hand?: "left" | "right";
    facing?: "palm" | "back";
    /** is the picture a mirror image (like a selfie view)? */
    mirrored?: boolean;
    /** noise on each landmark, as a fraction of the hand size */
    noise?: number;
    /** how far the hand may be turned on the screen (±degrees), around the pose's own turn */
    rollJitter?: number;
    roll?: number;
    scale?: number;
    cx?: number;
    cy?: number;
    /** how much the finger angles wobble (±degrees, one sigma) */
    wobble?: number;
    score?: number;
};

const turn = (v: number, g: number, amount: number) => v + g * amount;

export function jitterPose(p: Pose, r: Rng, deg: number): Pose {
    return {
        thumb: { h: p.thumb.h.map((v) => turn(v, r.gauss(), deg)) as Pose["thumb"]["h"], f: p.thumb.f.map((v) => turn(v, r.gauss(), deg)) as Pose["thumb"]["f"] },
        fingers: p.fingers.map((f) => ({ a1: turn(f.a1, r.gauss(), deg), a2: turn(f.a2, r.gauss(), deg), a3: turn(f.a3, r.gauss(), deg), spread: turn(f.spread, r.gauss(), deg * 0.7) })) as Pose["fingers"],
    };
}

/** A hand's size in the picture: wrist to the knuckle of the middle finger, in units of the picture height. Used to scale the noise. */
const handUnits = (scale: number) => scale * (4 / 3);

export function synthFrame(spec: Spec, seed: number): Frame {
    const r = rng(seed * 7919 + 13);
    const hand = spec.hand ?? (r.next() < 0.5 ? "left" : "right");
    const facing = spec.facing ?? (r.next() < 0.5 ? "palm" : "back");
    const mirrored = spec.mirrored ?? false;
    const named = typeof spec.pose === "string" ? spec.pose : null;
    const base = typeof spec.pose === "string" ? poseOf(spec.pose) : spec.pose;
    const pose = jitterPose(base, r, spec.wobble ?? 2);
    // a roll is given for a right hand seen palm first; a left hand or the back of the hand turns the other way
    const baseRoll = (spec.roll ?? (named ? (DEFAULT_ROLL[named] ?? 0) : 0)) * (hand === "left" ? -1 : 1) * (facing === "back" ? -1 : 1);
    const scale = spec.scale ?? r.range(0.2, 0.34);
    const view: View = {
        ...defaultView(),
        hand,
        facing,
        roll: baseRoll + r.gauss() * (spec.rollJitter ?? 6),
        yaw: ((named ? DEFAULT_YAW[named] : undefined) ?? 0) * (facing === "palm" ? 1 : -1) * (hand === "left" ? -1 : 1) + r.gauss() * 8,
        pitch: r.gauss() * 8,
        scale,
        cx: spec.cx ?? r.range(0.4, 0.6),
        cy: spec.cy ?? r.range(0.45, 0.6),
    };
    const sigma = (spec.noise ?? 0.006) * handUnits(scale);
    let lm = place(pose, view).map((p) => ({ x: p.x + r.gauss() * sigma * 0.75, y: p.y + r.gauss() * sigma, z: p.z + r.gauss() * sigma * 1.5 }));
    if (mirrored) lm = mirrorImage(lm);
    // what MediaPipe says: it assumes the picture is a mirror image. Shown as the person's real hand if it is, swapped if it is not.
    const real = hand === "right" ? "Right" : "Left";
    const label: Label = mirrored ? real : real === "Right" ? "Left" : "Right";
    return {
        landmarks: lm,
        score: spec.score ?? r.range(0.86, 0.99),
        label,
        truth: { pose: spec.name ?? named ?? "custom", hand, facing, mirrored },
    };
}

// ---------- poses that are close to a gesture but are not it ----------
export type NearMissName = "halfFist" | "halfOpen" | "thumbSideways" | "looseOk" | "loosePinch" | "peaceHalfRing" | "oneHalfIndex";

const halfCurl = (c = 0.526) => finger(c, 0);

export function nearMiss(name: NearMissName): { pose: Pose; roll?: number } {
    const open = poseOf("open");
    const fist = poseOf("fist");
    switch (name) {
        case "halfFist":
            return { pose: { thumb: fist.thumb, fingers: [halfCurl(), halfCurl(), halfCurl(), halfCurl()] } };
        case "halfOpen":
            return { pose: { thumb: open.thumb, fingers: [halfCurl(), halfCurl(), halfCurl(), halfCurl()] } };
        case "thumbSideways":
            return { pose: poseOf("thumbsUp"), roll: 30 };
        case "looseOk":
        case "loosePinch": {
            // the index finger is only half curled and the thumb stops short of it
            const p = poseOf(name === "looseOk" ? "ok" : "pinch");
            const fingers: Pose["fingers"] = [{ a1: 25, a2: 50, a3: 25, spread: 4 }, p.fingers[1], p.fingers[2], p.fingers[3]];
            const tip = tipOf(fingers, 0);
            return { pose: { thumb: reachThumb(fingers, { x: tip.x + 0.3, y: tip.y - 0.25, z: tip.z - 0.1 }), fingers } };
        }
        case "peaceHalfRing": {
            const p = poseOf("peace");
            return { pose: { thumb: p.thumb, fingers: [p.fingers[0], p.fingers[1], halfCurl(), p.fingers[3]] } };
        }
        case "oneHalfIndex": {
            const p = poseOf("one");
            return { pose: { thumb: p.thumb, fingers: [halfCurl(), p.fingers[1], p.fingers[2], p.fingers[3]] } };
        }
    }
}
export const NEAR_MISSES: NearMissName[] = ["halfFist", "halfOpen", "thumbSideways", "looseOk", "loosePinch", "peaceHalfRing", "oneHalfIndex"];

export function nearMissFrame(name: NearMissName, seed: number, extra: Partial<Spec> = {}): Frame {
    const n = nearMiss(name);
    const base: Spec = { pose: n.pose, name, ...extra };
    if (n.roll !== undefined) base.roll = n.roll;
    return synthFrame(base, seed);
}
