// Doodle Studio, "Boxes and 3D": a cube, a can, an ice cream cone, a 3D house and "near is big, far is small".
// Flat shapes become solid objects when they overlap, share corners, and have a lighter and a darker side.

import type { Pt } from "./geometry";
import type { Lesson } from "./lessons";
import { PI, INK, YELLOW, arc, bit, circle, curve, line, oval, pen, poly, rect, solid, star, step, tick, type World } from "./kit";

export const BOX_WORLD: World = { icon: "📦", title: "Boxes and 3D", blurb: "Make flat shapes look solid: a cube, a can, an ice cream, a 3D house and trees that get smaller far away." };

/** points along the bottom half of an ellipse, left to right (a round bottom of a can) */
const lowerHalf = (cx: number, cy: number, rx: number, ry: number): Pt[] => Array.from({ length: 13 }, (_, i): Pt => [cx - rx * Math.cos((PI * i) / 12), cy + ry * Math.sin((PI * i) / 12)]);

export function boxLessons(world: number): Lesson[] {
    const CAN_X = [170, 430];
    const band = (y0: number, y1: number) => poly([CAN_X[0], y0], ...lowerHalf(300, y0, 130, 40).slice(1, -1), [CAN_X[1], y0], [CAN_X[1], y1], ...lowerHalf(300, y1, 130, 40).slice(1, -1).reverse());
    return [
        {
            id: "bx-cube",
            world,
            icon: "🧊",
            title: "A cube",
            skill: "Two squares joined at the corners make a box",
            tip: "Draw one square, then a second square behind it, shifted up and to the right. Join the matching corners with straight lines and you have a cube. The three faces are the front, the top and the side.",
            steps: [
                step("Two squares, one behind the other. Draw the back one first, then the front one.", [rect(230, 90, 200, 200), rect(130, 190, 200, 200)], solid("#bae6fd")),
                step("Join the top corners with two slanting lines.", [line(130, 190, 230, 90), line(330, 190, 430, 90)], pen(INK, 4)),
                step("One more line joins the bottom right corners.", [line(330, 390, 430, 290)], pen(INK, 4)),
                step("The top face is the lightest. Colour it in.", [poly([130, 190], [230, 90], [430, 90], [330, 190])], solid("#e0f2fe")),
                step("The side face is the darkest.", [poly([330, 190], [430, 90], [430, 290], [330, 390])], solid("#38bdf8")),
                step("Turn it into a die: two dots. The other three appear!", [circle(180, 240, 44), circle(280, 340, 44)], solid(INK, 2), { extras: [bit(circle(280, 240, 44), solid(INK, 2)), bit(circle(180, 340, 44), solid(INK, 2)), bit(circle(230, 290, 44), solid(INK, 2))] }),
            ],
        },
        {
            id: "bx-can",
            world,
            icon: "🥫",
            title: "A can",
            skill: "A cylinder: two ovals and two straight lines",
            tip: "A cylinder is a flat oval on top, two straight sides, and a curved bottom. The bottom is only HALF an oval, because the other half is hidden. Ovals are circles seen from the side.",
            steps: [
                step("A flat oval on the ground for the shadow.", [oval(330, 352, 320, 46)], solid("#cbd5e1", 2, "#94a3b8")),
                step("The body: two straight sides and a round bottom.", [poly([170, 110], [170, 330], ...lowerHalf(300, 330, 130, 40).slice(1, -1), [430, 330], [430, 110])], solid("#fca5a5")),
                step("The top: a flat oval.", [oval(300, 110, 260, 80)], solid("#e2e8f0")),
                step("The opening: a smaller oval inside the top.", [oval(300, 112, 220, 60)], solid("#94a3b8", 2)),
                step("A label band: two curves that follow the round shape.", [band(170, 270)], solid(YELLOW, 3, "#ca8a04")),
                step("A star on the label.", [star(300, 255, 40)], solid("#f87171", 2)),
            ],
        },
        {
            id: "bx-cone",
            world,
            icon: "🍦",
            title: "An ice cream cone",
            skill: "A cone is a triangle with a round top",
            tip: "A cone is a triangle that points down. A scoop is a circle. Overlap them: the scoop sits IN FRONT of the cone, so it hides the top of the triangle.",
            steps: [
                step("The cone: a triangle pointing down.", [poly([205, 250], [395, 250], [300, 432])], solid("#fcd9a0"), { extras: [tick(235, 270, 300, 385, "#b9835a"), tick(365, 270, 300, 385, "#b9835a"), tick(300, 255, 300, 425, "#b9835a")] }),
                step("Crossing lines on the cone, like a waffle. Draw two!", [line(222, 262, 322, 392), line(378, 262, 278, 392)], pen("#b9835a", 4)),
                step("The first scoop: a big circle on top.", [circle(300, 205, 190)], solid("#f9a8d4")),
                step("A frilly edge where the ice cream meets the cone: a flat oval.", [oval(300, 255, 200, 44)], solid("#f472b6")),
                step("A second, smaller scoop on top.", [circle(300, 118, 140)], solid("#fde68a")),
                step("A cherry on top. The stem appears!", [circle(300, 44, 46)], solid("#ef4444"), { extras: [bit(curve([300, 22], [312, 10], [330, 8]), pen("#16a34a", 3))] }),
            ],
        },
        {
            id: "bx-house",
            world,
            icon: "🏡",
            title: "A 3D house",
            skill: "Show the front and a side of a house",
            tip: "To make a house look 3D, show the front AND one side. The front is a rectangle. The side is slanted, going back and up to the right. Lines that are parallel in real life stay parallel in your drawing.",
            steps: [
                step("The front wall: a rectangle.", [rect(120, 230, 200, 150)], solid("#fde68a")),
                step("The side wall: a slanted four-sided shape on the right.", [poly([320, 230], [440, 190], [440, 340], [320, 380])], solid("#fcd34d")),
                step("The front of the roof: a triangle.", [poly([110, 232], [220, 140], [330, 232])], solid("#fca5a5")),
                step("The side of the roof: another slanted shape.", [poly([220, 140], [340, 100], [450, 190], [330, 232])], solid("#f87171")),
                step("A door on the front: a tall rectangle.", [rect(195, 300, 60, 80)], solid("#b9835a")),
                step("A window on the front: a square. The cross appears!", [rect(138, 260, 44, 44)], solid("#bae6fd"), { fine: true, extras: [tick(160, 260, 160, 304), tick(138, 282, 182, 282)] }),
                step("A window on the side: a slanted four-sided shape.", [poly([350, 262], [410, 244], [410, 298], [350, 316])], solid("#7cc4f5"), { fine: true }),
                step("Grass along the bottom.", [curve([30, 392], [200, 382], [400, 396], [570, 384])], pen("#16a34a", 7)),
            ],
        },
        {
            id: "bx-trees",
            world,
            icon: "🌲",
            title: "Near is big, far is small",
            skill: "Things far away are smaller and sit higher up",
            tip: "Three trees of the same size look very different in a picture. The one that is NEAR is big and low. The one that is FAR is small and high up. Hills in front hide the hills behind.",
            steps: [
                step("The hill far away: a half oval.", [arc(400, 300, 360, 140, PI, 2 * PI, true)], solid("#bbf7d0")),
                step("A tree far away: small. The trunk appears!", [circle(500, 170, 80)], solid("#4ade80"), { text: { x: 500, y: 112, t: "far: small", size: 17 }, extras: [bit(rect(495, 206, 10, 42), solid("#b9835a", 2))] }),
                step("A closer hill. It hides part of the far one.", [arc(210, 330, 400, 180, PI, 2 * PI, true)], solid("#86efac")),
                step("A tree in the middle: bigger.", [circle(340, 182, 130)], solid("#22c55e"), { text: { x: 340, y: 100, t: "middle", size: 17 }, extras: [bit(rect(330, 240, 20, 60), solid("#b9835a", 2))] }),
                step("The hill that is nearest to us.", [arc(300, 440, 580, 150, PI, 2 * PI, true)], solid("#4ade80")),
                step("A tree very near: huge! The trunk appears.", [circle(150, 185, 200)], solid("#16a34a"), { text: { x: 150, y: 62, t: "near: big", size: 17 }, extras: [bit(rect(128, 280, 44, 130), solid("#b9835a", 2.5))] }),
                step("The sun, far away in the sky.", [circle(70, 62, 70)], solid(YELLOW, 3, "#ca8a04")),
            ],
        },
    ];
}
