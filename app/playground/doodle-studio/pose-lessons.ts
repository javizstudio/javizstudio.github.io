// Doodle Studio, "Stick-figure poses": two short lessons about the line of action and fixed bones, then one small lesson
// for each pose. A pose lesson has six easy steps: the spine, the head, the far arm, the near arm, the far leg and the
// near leg. The far limbs come first because they are behind the body. Hands, feet, face and props are drawn for the child.

import type { Pt, Shape } from "./geometry";
import type { Lesson, Step } from "./lessons";
import { POSES, poseById } from "./pose-data";
import { propsOf, wordsOf } from "./pose-props";
import { GROUND, LOOK, SKELETON, angleTo, figureOf, place, type Extra, type Figure, type Joints, type Pose } from "./poses";

export const POSE_WORLD = { icon: "🤸", title: "Stick-figure poses", blurb: "Learn how a body bends. Draw a stick figure in over 50 poses: stand, run, kick, dance and more." } as const;
/** The practice lessons of this world are `pose-<id>`. The two lessons before them are not in a group. */
export const poseLessonId = (poseId: string) => `pose-${poseId}`;

const stroke = (colour: string, weight = 5): Step["style"] => ({ stroke: colour, weight });
const headStyle: Step["style"] = { stroke: LOOK.spine, fill: LOOK.headFill, fillStyle: "solid", weight: 4.5 };
const ground: Extra = { shape: { k: "line", a: [24, GROUND + 4], b: [576, GROUND + 4] }, style: { stroke: "#65a30d", weight: 5 } };
const bend = (path: Shape) => {
    if (path.k !== "path") return 0;
    const [a, b, c] = path.pts;
    const d = Math.abs(((angleTo(b, c) - angleTo(a, b) + 540) % 360) - 180);
    return 180 - d;
};

/** What the spine does, in words a child can use */
function spineSay(p: Pose, j: Joints): string {
    const lean = p.angles.spine + 90;
    const forward = (p.facing ?? 1) * lean;
    if (j.neck[1] > j.hip[1] + 10) return "The spine: one straight line. It bends over, so the shoulders are lower than the hips.";
    if (Math.abs(j.neck[1] - j.hip[1]) < 30) return "The spine: one straight line from the hips to the shoulders. The body is lying almost flat.";
    if (Math.abs(lean) <= 8) return "The spine: one straight line from the hips up to the shoulders. It stands up tall.";
    return `The spine: one straight line from the hips to the shoulders. It leans ${forward > 0 ? "forward" : "back"}.`;
}
const armSay = (far: boolean, path: Shape) => {
    const side = far ? "The far arm, the one behind the body" : "The near arm, in front of the body";
    return bend(path) < 12 ? `${side}. It is almost straight.` : `${side}. It bends at the elbow.`;
};
const legSay = (far: boolean, path: Shape) => {
    const side = far ? "The far leg, the one behind" : "The near leg, in front";
    return bend(path) < 12 ? `${side}. It is almost straight.` : `${side}. It bends at the knee.`;
};

type Says = Partial<Record<"spine" | "head" | "armFar" | "armNear" | "legFar" | "legNear", string>>;

/** The six steps that draw a pose, from the spine out to the feet */
export function poseSteps(p: Pose, says: Says = {}): Step[] {
    const j = place(p);
    const f: Figure = figureOf(j, p.angles, { facing: p.facing, mood: p.mood, gaze: p.gaze });
    const props = propsOf(p.id, j);
    const words = wordsOf(p.id, j);
    const step = (say: string, shape: Shape, style: Step["style"], extras: Extra[] = [], text?: Step["text"]): Step => ({ say, shapes: [shape], style, extras: extras.length ? extras : undefined, text });
    return [
        step(says.spine ?? spineSay(p, j), f.spine, stroke(LOOK.spine, 5.5), [ground, ...props.behind]),
        step(says.head ?? "The head: a big circle at the end of the spine. A short neck joins them. The face appears!", f.head, headStyle, [f.neck, ...f.face]),
        step(says.armFar ?? armSay(true, f.armFar), f.armFar, stroke(LOOK.far), [f.handFar]),
        step(says.armNear ?? armSay(false, f.armNear), f.armNear, stroke(LOOK.near), [f.handNear]),
        step(says.legFar ?? legSay(true, f.legFar), f.legFar, stroke(LOOK.far), [f.footFar]),
        step(says.legNear ?? legSay(false, f.legNear), f.legNear, stroke(LOOK.near), [f.footNear, ...props.front], words),
    ];
}

export const poseLesson = (p: Pose, world: number): Lesson => ({
    id: poseLessonId(p.id),
    world,
    icon: "🤸",
    group: p.group,
    title: p.name,
    skill: "A pose with bones that stay the same length",
    tip: `${p.tip} Keep every bone the same length in every pose.`,
    steps: poseSteps(p),
});

const lineOfAction = (j: Joints): Shape => ({ k: "curve", pts: [j.head, j.neck, j.hip, [(j.kneeFar[0] + j.ankleFar[0]) / 2, (j.kneeFar[1] + j.ankleFar[1]) / 2] as Pt] });

export function poseLessons(world: number): Lesson[] {
    const run = poseById("run")!;
    const stand = poseById("wave")!;
    const jr = place(run);
    const action = poseSteps(run, { spine: "Now hang the spine on the curve: a straight line from the hips to the shoulders." });
    const bones = poseSteps(stand, {
        spine: "The spine: one straight line. Every bone keeps its length in every pose, so this line is your ruler.",
        head: "The head: a circle. The neck is short, shorter than the head is wide.",
        armFar: "An arm has two bones of about the same length: the upper arm and the forearm. Draw the far arm.",
        armNear: "The near arm. It bends at the elbow, but it does not get longer or shorter.",
        legFar: "A leg is longer than an arm. Two bones again: the thigh and the shin. Draw the far leg.",
        legNear: "The near leg. Bend it at the knee and its length stays the same.",
    });
    bones[5] = { ...bones[5], text: { x: 150, y: 70, t: "Bones never stretch!", size: 24 } };
    return [
        {
            id: "pose-line",
            world,
            icon: "〰",
            title: "The line of action",
            skill: "Start with one curved line that shows how the whole body moves",
            tip: "Before the bones, draw one smooth curve for the whole body. This is the line of action. A runner leans forward on a long curve, so the figure looks fast. Then hang the head, the spine and the legs on that curve.",
            steps: [
                {
                    say: "The line of action: one smooth curve from the head down to the back foot. Draw it first!",
                    shapes: [lineOfAction(jr)],
                    style: { stroke: "#f43f5e", weight: 4 },
                    extras: [ground],
                    text: { x: 130, y: 70, t: "line of action", size: 22 },
                },
                ...action,
            ],
        },
        {
            id: "pose-bones",
            world,
            icon: "📏",
            title: "Bones stay the same length",
            skill: "Keep the body in proportion: the same bones in every pose",
            tip: `A stick figure is a skeleton. The spine, the arms and the legs do not stretch when the pose changes. They only turn at the joints. Here the spine is ${SKELETON.spine} units long, and a leg is longer than an arm.`,
            steps: bones,
        },
        ...POSES.map((p) => poseLesson(p, world)),
    ];
}
