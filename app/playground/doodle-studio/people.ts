// Doodle Studio, "People in action": a harder level where you draw natural-looking people doing things: standing,
// biking, swimming, studying, playing football and flying a kite. Bodies are built from parts (see figures.ts), drawn
// from the back to the front, so the arm and leg that are further away go first and the rest overlaps them.

import { levelFor, outline, trace, type Pt, type Shape } from "./geometry";
import { face, limb, part, ring, type Pose } from "./figures";
import type { Lesson, Step } from "./lessons";
import type { Style } from "./render";

const PI = Math.PI;
const INK = "#334155";
const solid = (fill: string, weight = 2.6): Style => ({ stroke: INK, fill, fillStyle: "solid", weight });
const line = (stroke: string, weight = 3): Style => ({ stroke, weight });
const hatch = (stroke: string, fill: string, weight = 2.6): Style => ({ stroke, fill, fillStyle: "hachure", weight });
const step = (say: string, shapes: Shape[], style: Style, more: Partial<Step> = {}): Step => ({ say, shapes, style, ...more });
const bar = (a: Pt, b: Pt, w = 9) => limb(a, b, w, w);
const poly = (...pts: Pt[]): Shape => ({ k: "poly", pts });
const curve = (...pts: Pt[]): Shape => ({ k: "curve", pts });
const rect = (x: number, y: number, w: number, h: number): Shape => ({ k: "rect", x, y, w, h });
const oval = (cx: number, cy: number, w: number, h: number): Shape => ({ k: "ellipse", cx, cy, w, h });

type Look = { skin: string; hair: string; top: string; topDark: string; bottom: string; bottomDark: string; shoes: string; longHair?: number };
const KID_A: Look = { skin: "#f5c9a0", hair: "#5c3d2e", top: "#40c057", topDark: "#2f9e44", bottom: "#4263eb", bottomDark: "#364fc7", shoes: "#343a40" };
const KID_B: Look = { skin: "#d9a070", hair: "#1f1f1f", top: "#f59f00", topDark: "#e8890c", bottom: "#7048e8", bottomDark: "#5f3dc4", shoes: "#c92a2a", longHair: 26 };
const KID_C: Look = { skin: "#f8d7b8", hair: "#e8a33c", top: "#e64980", topDark: "#c2255c", bottom: "#1c7ed6", bottomDark: "#1864ab", shoes: "#f8f9fa", longHair: 34 };

/** The face details that appear when the hair is drawn: eyes, ears and a mouth */
function faceExtras(p: Pose, look: Look, mood: "smile" | "open" | "focus" = "smile", gaze: Pt = [0, 0]): Step["extras"] {
    const f = face(p, mood, gaze);
    return [...f.ears.map((shape) => ({ shape, style: solid(look.skin, 2) })), ...f.eyes.map((shape) => ({ shape, style: solid(INK, 1.4) })), { shape: f.mouth, style: mood === "open" ? solid("#c92a2a", 2) : line("#a61e4d", 2.4) }];
}

/**
 * The steps that draw one person, from the back to the front.
 * far / near say which arm and leg are further from us; `hands` "end" draws both hands last (over everything).
 */
function person(p: Pose, look: Look, o: { far: "L" | "R"; mood?: "smile" | "open" | "focus"; gaze?: Pt; facing?: 1 | -1; skipLegs?: boolean; skipShoes?: boolean; sleeves?: "long" | "short" }): Step[] {
    const far = o.far;
    const near = far === "L" ? "R" : "L";
    const sleeve = o.sleeves ?? "long";
    const arm = (side: "L" | "R") => (sleeve === "long" ? [part.upperArm(p, side), part.forearm(p, side)] : [part.upperArm(p, side)]);
    const steps: Step[] = [];
    if (!o.skipLegs) {
        steps.push(step("The leg that is further away first: the thigh, then the shin. It bends at the knee.", [part.thigh(p, far), part.shin(p, far)], solid(look.bottomDark)));
        if (!o.skipShoes) steps.push(step("Its shoe.", [part.shoe(p, far, o.facing ?? 1)], solid(look.shoes)));
    }
    steps.push(step("The arm behind the body: upper arm, then forearm. It bends at the elbow.", arm(far), solid(look.topDark)));
    if (sleeve === "short") steps.push(step("Its forearm, with bare skin.", [part.forearm(p, far)], solid(look.skin)));
    steps.push(step("A short neck.", [part.neck(p)], solid(look.skin)));
    steps.push(step("The body: wide at the shoulders, a little narrower at the waist.", [part.torso(p)], solid(look.top)));
    if (!o.skipLegs) {
        steps.push(step("The near leg, on top of the body: thigh, then shin.", [part.thigh(p, near), part.shin(p, near)], solid(look.bottom)));
        if (!o.skipShoes) steps.push(step("Its shoe.", [part.shoe(p, near, o.facing ?? 1)], solid(look.shoes)));
    }
    steps.push(step("The near arm: upper arm and forearm.", arm(near), solid(look.top)));
    if (sleeve === "short") steps.push(step("Its forearm.", [part.forearm(p, near)], solid(look.skin)));
    steps.push(step("Both hands: small round shapes at the end of the arms.", [part.hand(p, far), part.hand(p, near)], solid(look.skin), { fine: true }));
    steps.push(step("The head: an oval, a little taller than it is wide.", [part.head(p)], solid(look.skin)));
    steps.push(step("The hair, like a cap over the top of the head. The face appears: the eyes are halfway down the head!", [part.hair(p, look.longHair ?? 0)], solid(look.hair), { extras: faceExtras(p, look, o.mood, o.gaze) }));
    return steps;
}

const grass = (y: number): Step => step("The ground.", [curve([20, y + 6], [160, y - 6], [330, y + 8], [470, y - 4], [585, y + 4])], line("#2f9e44", 6));

// ---------- 1: standing, and how tall a body is ----------
const STAND: Pose = { head: [300, 96], size: 72, tilt: 0, neck: [300, 148], hip: [300, 250], elbowL: [240, 206], handL: [226, 258], elbowR: [360, 206], handR: [374, 258], kneeL: [282, 324], footL: [278, 394], kneeR: [318, 324], footR: [322, 394] };

// ---------- 2: biking ----------
const BIKE: Pose = { head: [330, 118], size: 48, tilt: 0.12, neck: [318, 156], hip: [262, 232], elbowL: [332, 196], handL: [374, 206], elbowR: [340, 188], handR: [380, 200], kneeL: [320, 266], footL: [300, 330], kneeR: [298, 252], footR: [262, 312] };

// ---------- 3: swimming (freestyle, going right) ----------
const SWIM: Pose = { head: [395, 236], size: 48, tilt: 1.2, neck: [352, 244], hip: [236, 254], elbowL: [450, 238], handL: [505, 250], elbowR: [302, 182], handR: [355, 160], kneeL: [178, 246], footL: [126, 236], kneeR: [184, 266], footR: [134, 284] };

// ---------- 4: studying at a desk ----------
const STUDY: Pose = { head: [262, 150], size: 50, tilt: 0.22, neck: [256, 190], hip: [228, 288], elbowL: [300, 266], handL: [356, 256], elbowR: [298, 258], handR: [282, 178], kneeL: [312, 294], footL: [306, 378], kneeR: [318, 300], footR: [318, 382] };

// ---------- 5: playing football ----------
const KICK: Pose = { head: [250, 106], size: 50, tilt: -0.08, neck: [250, 146], hip: [238, 240], elbowL: [292, 178], handL: [322, 140], elbowR: [196, 196], handR: [176, 236], kneeL: [222, 316], footL: [212, 392], kneeR: [298, 286], footR: [352, 316] };

// ---------- 6: flying a kite ----------
const KITE: Pose = { head: [182, 214], size: 46, tilt: -0.1, neck: [186, 251], hip: [190, 336], elbowL: [224, 222], handL: [252, 180], elbowR: [150, 296], handR: [146, 334], kneeL: [172, 382], footL: [156, 428], kneeR: [214, 384], footR: [226, 428] };

/** A wheel with spokes, drawn as a ring; the spokes come as extras */
const spokes = (c: Pt, r: number): Step["extras"] => Array.from({ length: 4 }, (_, i) => ({ shape: { k: "line", a: [c[0] + r * Math.cos((i * PI) / 4), c[1] + r * Math.sin((i * PI) / 4)], b: [c[0] - r * Math.cos((i * PI) / 4), c[1] - r * Math.sin((i * PI) / 4)] } as Shape, style: line("#868e96", 1.6) }));

export const PEOPLE_WORLD = { icon: "🚴", title: "People in action", blurb: "A harder level: natural-looking people who bend and move: biking, swimming, studying and playing." } as const;

/** Shapes in one step must not be mistaken for each other. When two are too close (two hands on a handlebar),
 * draw them in separate steps instead: "First this one", "Now the other one". */
function separate(steps: Step[]): Step[] {
    return steps.flatMap((st) => {
        if (st.shapes.length < 2) return [st];
        const level = levelFor(st.fine);
        const clash = st.shapes.some((a, i) => st.shapes.some((b, j) => i !== j && trace(a, outline(b), level).passed));
        if (!clash) return [st];
        return st.shapes.map((shape, i) => ({ ...st, shapes: [shape], say: i === 0 ? st.say : "Now the other one, right next to it.", extras: i === st.shapes.length - 1 ? st.extras : undefined, text: i === st.shapes.length - 1 ? st.text : undefined }));
    });
}

export function peopleLessons(world: number): Lesson[] {
    return lessons(world).map((l) => ({ ...l, steps: separate(l.steps) }));
}

function lessons(world: number): Lesson[] {
    return [
        {
            id: "people-standing",
            world,
            icon: "🧍",
            title: "A real body",
            skill: "Proportions: a child is about four heads tall",
            tip: "Measure with the head. A child is about 4 heads tall, an adult about 7. The elbows reach the waist and the hands reach the top of the legs. Arms and legs have two parts each, and they get a little thinner towards the hands and feet.",
            steps: [
                step("A measuring line, from the top of the head down to the feet. Each mark is one head.", [{ k: "line", a: [130, 54], b: [130, 400] }], line("#adb5bd", 3), {
                    extras: [0, 1, 2, 3, 4].map((i) => ({ shape: { k: "line", a: [118, 54 + i * 86.5], b: [142, 54 + i * 86.5] } as Shape, style: line("#adb5bd", 3) })),
                    text: { x: 130, y: 425, t: "4 heads tall", size: 16 },
                }),
                grass(400),
                ...person(STAND, KID_A, { far: "L" }),
            ],
        },
        {
            id: "people-biking",
            world,
            icon: "🚴",
            title: "Biking",
            skill: "Fitting a body to an object: hands on the handlebar, feet on the pedals",
            tip: "Draw the bike first, then put the body on it. The hands go where the handlebar is, the bottom sits on the saddle and the feet reach the pedals. A rider leans forward, so the body is slanted, not upright: that slant makes it look like it is moving.",
            steps: [
                grass(398),
                step("Two big wheels. Draw one circle, then the other.", [ring([190, 330], 60), ring([412, 330], 60)], line(INK, 4), { extras: [...(spokes([190, 330], 58) ?? []), ...(spokes([412, 330], 58) ?? [])] }),
                step("The frame: a slanted triangle from the back wheel to the saddle and the pedals.", [poly([190, 330], [262, 238], [290, 326])], { stroke: "#e03131", weight: 6 }),
                step("The front of the frame, to the front wheel and up to the handlebar.", [{ k: "path", pts: [[262, 238], [372, 214], [412, 330]] }], { stroke: "#e03131", weight: 6 }),
                step("A bar from the pedals to the front.", [{ k: "line", a: [290, 326], b: [372, 214] }], { stroke: "#e03131", weight: 6 }),
                step("The saddle and the handlebar.", [poly([236, 230], [282, 226], [276, 238], [240, 240]), bar([368, 212], [392, 198], 8)], solid("#343a40")),
                ...person(BIKE, KID_A, { far: "R", gaze: [6, 0] }),
                step("Speed lines behind the bike show it is moving.", [{ k: "line", a: [40, 270], b: [110, 270] }, { k: "line", a: [52, 300], b: [112, 300] }], line("#adb5bd", 4)),
            ],
        },
        {
            id: "people-swimming",
            world,
            icon: "🏊",
            title: "Swimming",
            skill: "A body lying flat, and things partly hidden by water",
            tip: "A swimmer is lying almost flat. One arm reaches far forward, the other swings up over the water. Only part of the body is above the surface: draw the whole body first, then the water on top, with lines you can see through. Little splashes at the hands and the feet bring it to life.",
            steps: [
                ...person(SWIM, KID_C, { far: "L", skipShoes: true, mood: "open", sleeves: "short" }).map((s) => (/hair/.test(s.say) ? { ...s, say: "A swim cap instead of hair. The face appears: one eye, because we see the face from the side!" } : s)),
                step("Goggles over the eyes.", [oval(408, 246, 30, 18)], solid("#1c7ed6", 2.4), { fine: true }),
                step("The water, over the lower half of the body. Draw the wavy top of the water.", [curve([20, 262], [90, 250], [160, 266], [230, 252], [300, 266], [370, 254], [440, 268], [510, 254], [585, 264])], line("#1971c2", 5), {
                    extras: [{ shape: poly([20, 266], [90, 254], [160, 270], [230, 256], [300, 270], [370, 258], [440, 272], [510, 258], [585, 268], [585, 445], [20, 445]), style: hatch("#74c0fc", "#a5d8ff", 0.1) }],
                }),
                step("Splashes where the hand goes into the water.", [curve([492, 246], [508, 222], [522, 246]), curve([520, 252], [540, 236], [552, 254])], line("#339af0", 3.5)),
                step("Splashes behind the kicking feet.", [curve([92, 250], [108, 224], [122, 248]), curve([64, 262], [80, 240], [94, 262])], line("#339af0", 3.5)),
            ],
        },
        {
            id: "people-studying",
            world,
            icon: "📚",
            title: "Studying",
            skill: "Sitting: the body folds at the hips and the knees",
            tip: "A sitting body folds twice: at the hips (the thighs go forward, flat) and at the knees (the shins go down). The back is not straight up: a student leans forward towards the book. A hand on the cheek shows they are thinking.",
            steps: [
                step("The chair: a back and a seat.", [rect(170, 190, 22, 120), rect(170, 296, 110, 16)], solid("#b08968")),
                step("The chair legs.", [{ k: "line", a: [178, 312], b: [178, 400] }, { k: "line", a: [268, 312], b: [268, 400] }], line("#7f5539", 6)),
                ...person(STUDY, KID_B, { far: "L", mood: "focus", gaze: [8, 4] }).filter((s) => !/arm|hands/.test(s.say)),
                step("The desk top, in front of the body.", [rect(296, 270, 270, 18)], solid("#ddb892")),
                step("The desk legs.", [{ k: "line", a: [312, 288], b: [312, 404] }, { k: "line", a: [552, 288], b: [552, 404] }], line("#9c6644", 7)),
                step("An open book on the desk.", [poly([340, 268], [392, 258], [444, 268], [444, 262], [392, 250], [340, 262])], solid("#ffffff")),
                step("The arms rest on the desk: the writing arm first.", [part.upperArm(STUDY, "L"), part.forearm(STUDY, "L")], solid(KID_B.topDark)),
                step("The other arm bends up, and the hand holds the cheek.", [part.upperArm(STUDY, "R"), part.forearm(STUDY, "R")], solid(KID_B.top)),
                step("Both hands.", [part.hand(STUDY, "L"), part.hand(STUDY, "R")], solid(KID_B.skin), { fine: true }),
                step("A pencil in the writing hand.", [{ k: "line", a: [354, 266], b: [384, 236] }], line("#f59f00", 5)),
                step("A lamp stand, to light the book.", [{ k: "line", a: [495, 158], b: [495, 268] }], line(INK, 4)),
                step("The lamp shade on top.", [poly([470, 120], [520, 120], [534, 158], [456, 158])], solid("#ffd43b")),
            ],
        },
        {
            id: "people-football",
            world,
            icon: "⚽",
            title: "Playing football",
            skill: "Action: the line of action and the opposite arm",
            tip: "Every action pose has a line of action: one bold curve through the whole body. When the right leg kicks forward, the left arm swings forward too, and the other arm goes back for balance. Arms and legs that go opposite ways make a pose look alive.",
            steps: [
                grass(400),
                step("The line of action: one curve through the body, from the head to the kicking foot.", [curve([252, 86], [244, 180], [270, 262], [352, 318])], line("#ff8787", 4)),
                step("The goal, on the far right.", [{ k: "path", pts: [[470, 400], [470, 200], [585, 200]] }], line("#495057", 6), {
                    extras: [0, 1, 2, 3, 4].flatMap((i) => [
                        { shape: { k: "line", a: [470, 220 + i * 40], b: [585, 220 + i * 40] } as Shape, style: line("#ced4da", 1.4) },
                        { shape: { k: "line", a: [490 + i * 22, 200], b: [490 + i * 22, 400] } as Shape, style: line("#ced4da", 1.4) },
                    ]),
                }),
                ...person(KICK, KID_B, { far: "R", mood: "open", gaze: [6, 0], sleeves: "short" }),
                step("The ball, just in front of the kicking foot.", [ring([392, 318], 28)], solid("#ffffff", 3), { extras: [{ shape: poly([392, 306], [402, 314], [398, 326], [386, 326], [382, 314]), style: solid("#343a40", 1.5) }] }),
                step("Motion lines show the ball flying.", [curve([428, 300], [446, 296], [462, 288]), curve([430, 330], [450, 330], [466, 326])], line("#adb5bd", 4)),
            ],
        },
        {
            id: "people-kite",
            world,
            icon: "🪁",
            title: "Flying a kite",
            skill: "A long line that tells the story: the string",
            tip: "A thin line can tell the whole story. The string joins the hand to the kite, high in the sky, so the eye follows it from the child up to the kite. Wind makes the tail wave and the hair blow the same way: keep everything moving in one direction.",
            steps: [
                grass(430),
                step("A cloud in the sky.", [poly([40, 84], [46, 60], [74, 50], [96, 34], [130, 38], [148, 56], [176, 58], [188, 80], [176, 92], [50, 92])], solid("#ffffff", 3)),
                step("The kite: a diamond, high up on the right.", [poly([470, 40], [520, 92], [470, 168], [420, 92])], solid("#fa5252", 3), { extras: [{ shape: { k: "line", a: [470, 40], b: [470, 168] }, style: line(INK, 2) }, { shape: { k: "line", a: [420, 92], b: [520, 92] }, style: line(INK, 2) }] }),
                step("The kite's tail, waving in the wind.", [curve([470, 168], [450, 200], [478, 232], [454, 266], [480, 300])], line("#495057", 3), {
                    extras: [[454, 200], [476, 236], [458, 268]].map((c) => ({ shape: poly([c[0] - 10, c[1] - 6], [c[0] + 10, c[1] + 6], [c[0] + 10, c[1] - 6], [c[0] - 10, c[1] + 6]), style: solid("#fcc419", 1.6) })),
                }),
                ...person(KITE, KID_C, { far: "R", gaze: [6, -6] }),
                step("The string: a long, gentle curve from the hand up to the kite.", [curve([258, 174], [330, 140], [400, 118], [470, 104])], line("#495057", 2.4)),
                step("Wind lines, all blowing the same way.", [curve([290, 220], [340, 210], [390, 220]), curve([300, 260], [360, 250], [410, 260])], line("#a5d8ff", 4)),
            ],
        },
    ];
}

