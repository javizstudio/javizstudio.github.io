// Doodle Studio, "Mirror and patterns": symmetry (the game mirrors what the child traces), a mandala of petals and
// rings, and pattern fills. All the pictures are original.

import type { Lesson } from "./lessons";
import { INK, PI, WHITE, YELLOW, arc, bit, blob, circle, curve, dashed, dot, line, oval, pen, petal, rect, solid, step, tick, type World } from "./kit";
import type { Style } from "./render";

export const MIRROR_WORLD: World = { icon: "🦋", title: "Mirror and patterns", blurb: "Draw one half and a magic mirror draws the other. Then petals, rings and patterns." };

/** The vertical mirror line, as x */
const AXIS = 300;
const MIRROR_TIP = "Many living things are the same on the left and on the right. That is symmetry. Draw one half carefully, and the mirror gives you the other half for free.";
const mirrorLine = (top: number, bottom: number) => step("This is the mirror line. Draw it top to bottom. The mirror copies the left to the right!", [line(AXIS, top, AXIS, bottom)], dashed("#6366f1", 3));
const patterned = (stroke: string, fill: string, fillStyle: NonNullable<Style["fillStyle"]>): Style => ({ stroke, fill, fillStyle, weight: 3 });

export function mirrorLessons(world: number): Lesson[] {
    const ring = (cx: number, cy: number, r: number, n: number, d: number, off = 0) => Array.from({ length: n }, (_, i) => dot(cx + r * Math.cos(off + (2 * PI * i) / n), cy + r * Math.sin(off + (2 * PI * i) / n), d, "#be185d"));
    return [
        {
            id: "mi-butterfly",
            world,
            icon: "🦋",
            title: "A butterfly",
            skill: "Symmetry: draw one half, the mirror draws the other",
            tip: MIRROR_TIP,
            steps: [
                mirrorLine(50, 410),
                step("The upper wing, on the left side. Watch the mirror copy it!", [blob([283, 205], [245, 105], [150, 62], [75, 100], [72, 180], [150, 238], [283, 250])], solid("#c4b5fd"), { mirror: AXIS }),
                step("The lower wing, a smaller shape under it.", [blob([283, 258], [200, 262], [122, 315], [135, 385], [210, 380], [280, 325])], solid("#f9a8d4"), { mirror: AXIS }),
                step("Round spots on the wings: two circles.", [circle(150, 150, 70), circle(190, 322, 54)], solid(YELLOW, 2, "#ca8a04"), { mirror: AXIS }),
                step("The body: a long oval down the middle.", [oval(300, 245, 38, 210)], solid("#475569")),
                step("The head: a circle. The eyes appear!", [circle(300, 120, 56)], solid("#475569"), { extras: [dot(284, 116, 12, WHITE), dot(316, 116, 12, WHITE)] }),
                step("Antennae: one curve on the left. The mirror makes the other.", [curve([288, 98], [275, 55], [238, 32])], pen(INK, 4), { mirror: AXIS, extras: [dot(236, 30, 14, "#be185d")] }),
            ],
        },
        {
            id: "mi-ladybug",
            world,
            icon: "🐞",
            title: "A ladybug",
            skill: "Half shapes that become whole",
            tip: MIRROR_TIP + " Here every shape is a half circle. The mirror joins it into a whole one.",
            steps: [
                mirrorLine(60, 420),
                step("The head peeks out at the top: a half circle on the left.", [arc(300, 125, 140, 96, PI / 2, (3 * PI) / 2, true)], solid("#334155"), { mirror: AXIS, extras: [dot(268, 95, 14, WHITE), dot(332, 95, 14, WHITE)] }),
                step("The shell: a big half circle. The mirror finishes the round shell.", [arc(300, 265, 290, 290, PI / 2, (3 * PI) / 2, true)], solid("#ef4444"), { mirror: AXIS }),
                step("Black spots: two circles on the left wing.", [circle(228, 225, 56), circle(236, 330, 48)], solid("#334155", 2), { mirror: AXIS }),
                step("Two legs on the left. They are on the right too!", [line(162, 215, 108, 190), line(165, 325, 112, 355)], pen(INK, 5), { mirror: AXIS, extras: [tick(155, 270, 100, 270, INK, 5)] }),
                step("A feeler: one curve. The mirror draws the other one.", [curve([282, 68], [262, 34], [228, 24])], pen(INK, 4), { mirror: AXIS, extras: [dot(226, 24, 12)] }),
            ],
        },
        {
            id: "mi-mandala",
            world,
            icon: "🌸",
            title: "A mandala",
            skill: "Repeating petals and rings around a middle",
            tip: "A mandala repeats the same shape around a middle point, like a flower. Start with the petals, then add rings from the inside out. Everything goes around the same centre.",
            steps: [
                step("Two petals: one up, one down.", [petal(300, 225, -90, 30, 135, 60), petal(300, 225, 90, 30, 135, 60)], solid("#f9a8d4"), { extras: [] }),
                step("Two more petals, left and right. Four more appear in between!", [petal(300, 225, 0, 30, 135, 60), petal(300, 225, 180, 30, 135, 60)], solid("#f9a8d4"), {
                    extras: [-45, 45, 135, 225].map((deg) => bit(petal(300, 225, deg, 30, 120, 52), solid("#c4b5fd", 2))),
                }),
                step("The middle: a circle on top of the petals.", [circle(300, 225, 70)], solid(YELLOW, 3, "#ca8a04")),
                step("A small circle in the very middle.", [circle(300, 225, 30)], solid("#fb923c", 2)),
                step("A ring around the petals.", [circle(300, 225, 310)], pen("#7c3aed", 4)),
                step("A bigger ring. Little dots appear in between.", [circle(300, 225, 360)], pen("#7c3aed", 4), { extras: ring(300, 225, 167, 24, 8) }),
                step("Two sun circles in the corners.", [circle(62, 62, 70), circle(538, 388, 70)], solid("#fde68a", 3, "#ca8a04")),
                step("Two more in the other corners.", [circle(538, 62, 70), circle(62, 388, 70)], solid("#fde68a", 3, "#ca8a04")),
            ],
        },
        {
            id: "mi-patterns",
            world,
            icon: "🔶",
            title: "Pattern fills",
            skill: "Zig-zags, dots, hatching and checks inside shapes",
            tip: "Patterns make a plain shape interesting. Zig-zags, dots, stripes and checks are enough for a whole zentangle drawing. Keep each pattern the same size, and it looks tidy.",
            steps: [
                step("Zig-zags: a rectangle with a zig-zag pattern inside.", [rect(40, 40, 250, 160)], patterned(INK, "#38bdf8", "zigzag")),
                step("Dots: a rectangle full of dots.", [rect(310, 40, 250, 160)], patterned(INK, "#f472b6", "dots")),
                step("Crossing lines: a rectangle of little diamonds.", [rect(40, 250, 250, 160)], patterned(INK, "#16a34a", "cross-hatch")),
                step("Stripes: a rectangle with slanting lines.", [rect(310, 250, 250, 160)], patterned(INK, "#f59e0b", "hachure")),
                step("A white circle in the middle to cover the corners.", [circle(300, 225, 170)], solid(WHITE)),
                step("A small circle. A checkerboard appears inside!", [circle(300, 225, 100)], solid("#fef9c3", 3), {
                    extras: [0, 2, 4, 6, 8].map((i) => bit(rect(264 + (i % 3) * 24, 189 + Math.floor(i / 3) * 24, 24, 24), solid("#334155", 1))),
                }),
            ],
        },
    ];
}
