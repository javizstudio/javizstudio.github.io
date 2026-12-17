// Puts a pose in front of the viewer the way the lessons show it: a right hand (or the given one), turned a little so
// bent fingers can be seen, and with the right turn for poses like a thumbs up.
import { DEFAULT_ROLL, DEFAULT_YAW, defaultView, place, poseFromFingers, poseOf, type Hand, type PoseName } from "./hand-model";

export type Facing = "palm" | "back";

/** `facing` is the side the person looking at the picture sees */
export function showHand(pose: PoseName, facing: Facing, hand: "left" | "right" = "right", yaw?: number): Hand {
    const sign = (hand === "left" ? -1 : 1) * (facing === "back" ? -1 : 1);
    return place(poseOf(pose), {
        ...defaultView(),
        hand,
        facing,
        roll: (DEFAULT_ROLL[pose] ?? 0) * sign,
        yaw: (yaw ?? DEFAULT_YAW[pose] ?? 10) * (facing === "palm" ? 1 : -1) * (hand === "left" ? -1 : 1),
        pitch: 6,
    });
}

/** The hand that the finger buttons make */
export function builtHand(up: boolean[], facing: Facing): Hand {
    return place(poseFromFingers(up), { ...defaultView(), hand: "right", facing, yaw: facing === "palm" ? 12 : -12, pitch: 6 });
}
