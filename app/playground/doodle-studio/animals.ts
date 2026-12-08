// Doodle Studio, "Shapes into animals": every animal is built from a few big circles, ovals and triangles first.
// The eyes, whiskers and other tiny details are drawn for the child as extras, so each step is a big, easy shape.
// All the animals are original and generic.

import type { Pt, Shape } from "./geometry";
import type { Lesson } from "./lessons";
import { PI, INK, WHITE, YELLOW, PINK, GREEN, BLUE, BROWN, arc, bit, circle, curve, dot, line, oval, pen, poly, rect, solid, step, tick, type World } from "./kit";

export const ANIMAL_WORLD: World = { icon: "🐾", title: "Shapes into animals", blurb: "See the big shapes first: circles, ovals and triangles turn into a cat, a fish, a bunny and more." };

const TIP = "Every animal is a few simple shapes. Before you draw, ask: what is the BIG shape? What are the medium shapes? Add the tiny details last.";
const grass = (y: number) => step("Some grass to sit on.", [curve([30, y], [200, y - 10], [400, y + 4], [570, y - 8])], pen("#16a34a", 7));
const spiral = (cx: number, cy: number, r0: number, r1: number, turns: number): Pt[] =>
    Array.from({ length: Math.round(turns * 10) + 1 }, (_, i): Pt => {
        const t = i / Math.round(turns * 10);
        const a = turns * 2 * PI * t - PI / 2;
        const r = r1 + (r0 - r1) * t;
        return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });

/** A tapering ribbon along a smooth path (a trunk): wide at the start, thin at the end */
function ribbon(centre: Pt[], w0: number, w1: number): Shape {
    const pts: Pt[] = [];
    const n = 8;
    const p = [centre[0], ...centre, centre[centre.length - 1]];
    for (let i = 1; i < p.length - 2; i++)
        for (let s = 0; s < n; s++) {
            const t = s / n;
            const f = (k: 0 | 1) => 0.5 * (2 * p[i][k] + (-p[i - 1][k] + p[i + 1][k]) * t + (2 * p[i - 1][k] - 5 * p[i][k] + 4 * p[i + 1][k] - p[i + 2][k]) * t * t + (-p[i - 1][k] + 3 * p[i][k] - 3 * p[i + 1][k] + p[i + 2][k]) * t ** 3);
            pts.push([f(0), f(1)]);
        }
    pts.push(centre[centre.length - 1]);
    const left: Pt[] = [];
    const right: Pt[] = [];
    pts.forEach((q, i) => {
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(pts.length - 1, i + 1)];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = -(b[1] - a[1]) / len;
        const ny = (b[0] - a[0]) / len;
        const w = (w0 + (w1 - w0) * (i / (pts.length - 1))) / 2;
        left.push([q[0] + nx * w, q[1] + ny * w]);
        right.push([q[0] - nx * w, q[1] - ny * w]);
    });
    return poly(...left, ...right.reverse());
}

export function animalLessons(world: number): Lesson[] {
    const ORANGE = "#fdba74";
    const GREY = "#cbd5e1";
    return [
        {
            id: "an-cat",
            world,
            icon: "🐱",
            title: "A sitting cat",
            skill: "Big shapes first: an oval, a circle, triangles",
            tip: TIP,
            story: {
                title: "A sitting cat",
                captions: [
                    ["HUMAN: PLEASE DON'T KNOCK IT OFF", "ME: *KNOCKS IT OFF*"],
                    ["I AM NOT FAT", "I AM FLUFFY"],
                    ["8 AM: WHERE IS MY FOOD", "8:01 AM: STILL NO FOOD"],
                    ["CAT ON THE KEYBOARD", "WRITING THE NEXT BESTSELLER"],
                ],
            },
            steps: [
                step("The big shape first: a fat oval for the body.", [oval(300, 330, 210, 170)], solid(ORANGE)),
                step("Two pointy ears: triangles. The head will cover their bottoms.", [poly([232, 128], [240, 52], [290, 100]), poly([368, 128], [360, 52], [310, 100])], solid(ORANGE), {
                    extras: [bit(poly([246, 108], [250, 76], [272, 100]), solid(PINK, 1.5)), bit(poly([354, 108], [350, 76], [328, 100]), solid(PINK, 1.5))],
                }),
                step("A circle for the head, on top of the body.", [circle(300, 175, 150)], solid(ORANGE)),
                step("A lighter oval for the tummy.", [oval(300, 352, 92, 80)], solid("#fff7ed")),
                step("Two front paws: little ovals.", [oval(255, 405, 70, 46), oval(345, 405, 70, 46)], solid("#fff7ed")),
                step("A long curly tail: one smooth curve.", [curve([398, 360], [455, 345], [490, 290], [470, 225])], pen("#fb923c", 14)),
                step("A tiny nose: a triangle. Eyes and whiskers appear!", [poly([288, 185], [312, 185], [300, 199])], solid(PINK, 2), {
                    fine: true,
                    extras: [dot(262, 168, 16), dot(338, 168, 16), tick(195, 188, 245, 192), tick(195, 208, 245, 202), tick(405, 188, 355, 192), tick(405, 208, 355, 202), bit(curve([282, 206], [300, 218], [318, 206]), pen(INK, 2.5))],
                }),
                step("Stripes on the body: one on each side.", [line(210, 292, 240, 318), line(390, 292, 360, 318)], pen("#ea580c", 5)),
            ],
        },
        {
            id: "an-fish",
            world,
            icon: "🐟",
            title: "A fish",
            skill: "An oval body with triangle fins",
            tip: TIP,
            steps: [
                step("The big shape: a wide oval for the body.", [oval(270, 225, 310, 200)], solid(ORANGE)),
                step("The tail: a big triangle at the back.", [poly([415, 225], [525, 145], [525, 305])], solid("#fb923c")),
                step("Two stripes across the body.", [curve([240, 130], [265, 225], [240, 320]), curve([325, 135], [345, 225], [325, 315])], pen("#ea580c", 6)),
                step("A fin on top and a fin underneath: two triangles.", [poly([225, 140], [285, 60], [345, 135]), poly([250, 315], [300, 385], [350, 312])], solid("#fb923c")),
                step("A side fin: a small oval.", [oval(285, 255, 84, 46)], solid("#fb923c")),
                step("A big round eye. The black dot appears by magic!", [circle(180, 200, 50)], solid(WHITE), { extras: [dot(172, 202, 24)] }),
                step("A little smile.", [curve([128, 244], [146, 262], [172, 262])], pen(INK, 3), { fine: true }),
                step("Bubbles floating up: two circles.", [circle(88, 120, 38), circle(52, 62, 26)], solid("#e0f2fe", 2, "#38bdf8")),
            ],
        },
        {
            id: "an-bunny",
            world,
            icon: "🐰",
            title: "A bunny",
            skill: "Ovals for ears, circles for head and body",
            tip: TIP,
            steps: [
                step("The big shape: a round body.", [circle(300, 320, 200)], solid("#e7e5e4")),
                step("Two long ears: tall ovals. They stand behind the head.", [oval(255, 72, 54, 130), oval(345, 72, 54, 130)], solid("#e7e5e4"), {
                    extras: [bit(oval(255, 78, 24, 90), solid(PINK, 1.5)), bit(oval(345, 78, 24, 90), solid(PINK, 1.5))],
                }),
                step("A round head in front of the ears.", [circle(300, 170, 140)], solid("#e7e5e4")),
                step("Two big back feet: flat ovals.", [oval(232, 415, 96, 48), oval(368, 415, 96, 48)], solid("#e7e5e4")),
                step("A white muzzle. Eyes, nose and whiskers appear!", [oval(300, 205, 100, 62)], solid(WHITE, 2), {
                    extras: [dot(255, 162, 16), dot(345, 162, 16), bit(poly([290, 192], [310, 192], [300, 205]), solid(PINK, 1.5)), tick(300, 205, 300, 220), tick(205, 200, 250, 205), tick(205, 222, 250, 215), tick(395, 200, 350, 205), tick(395, 222, 350, 215)],
                }),
                step("A fluffy tail: a little circle at the side.", [circle(420, 360, 64)], solid(WHITE)),
                step("A carrot on the ground: a long triangle.", [poly([450, 410], [560, 372], [545, 432])], solid("#fb923c")),
                step("Green leaves on top of the carrot: a small triangle.", [poly([556, 374], [572, 330], [592, 388])], solid("#4ade80", 2)),
            ],
        },
        {
            id: "an-turtle",
            world,
            icon: "🐢",
            title: "A turtle",
            skill: "A half circle shell, ovals for the legs",
            tip: TIP,
            steps: [
                step("The big shape: a dome for the shell. Round on top, flat on the bottom.", [arc(300, 300, 320, 230, PI, 2 * PI, true)], solid(GREEN)),
                step("Two stubby legs: ovals under the shell.", [oval(215, 330, 72, 62), oval(385, 330, 72, 62)], solid("#a3d977")),
                step("A hexagon in the middle of the shell. The lines appear by magic!", [poly([262, 215], [338, 215], [372, 255], [338, 295], [262, 295], [228, 255])], solid("#6bbf74", 3), {
                    extras: [tick(262, 215, 232, 190), tick(338, 215, 368, 190), tick(372, 255, 420, 255), tick(228, 255, 180, 255), tick(262, 295, 262, 298), tick(338, 295, 338, 298)],
                }),
                step("A round head on a short neck.", [circle(495, 262, 88)], solid("#a3d977")),
                step("A little pointy tail.", [poly([148, 292], [92, 318], [150, 322])], solid("#a3d977")),
                step("A smile. The eye appears!", [curve([478, 285], [498, 298], [524, 284])], pen(INK, 3), { fine: true, extras: [dot(510, 245, 14)] }),
                grass(385),
                step("The sun in the sky.", [circle(90, 85, 80)], solid(YELLOW, 3, "#ca8a04")),
            ],
        },
        {
            id: "an-elephant",
            world,
            icon: "🐘",
            title: "An elephant",
            skill: "Big round shapes, a long trunk and a huge ear",
            tip: "An elephant is mostly BIG SHAPES: a huge oval body, a big round head, pillar legs and one giant ear. The trunk is the part that makes it an elephant, so make it long and curly!",
            steps: [
                step("Two pillar legs: tall rectangles. The body will cover their tops.", [rect(215, 285, 72, 130), rect(380, 285, 72, 130)], solid(GREY)),
                step("The big shape: a huge oval for the body.", [oval(335, 230, 300, 200)], solid(GREY)),
                step("A round head on the left.", [circle(180, 205, 160)], solid(GREY)),
                step("The long trunk: it hangs down and curls up at the end.", [ribbon([[132, 250], [108, 295], [102, 345], [124, 384], [162, 372]], 52, 26)], solid(GREY)),
                step("A giant ear: a big oval on the side of the head.", [oval(240, 190, 100, 150)], solid("#94a3b8")),
                step("A white tusk. The eye appears!", [poly([176, 262], [200, 270], [182, 326], [164, 316])], solid("#fffbeb", 2), { fine: true, extras: [dot(160, 172, 16)] }),
                step("A thin tail with a tuft.", [curve([480, 210], [510, 245], [505, 295])], pen("#94a3b8", 7), { extras: [bit(oval(505, 305, 18, 26), solid("#64748b", 1.5))] }),
                grass(418),
            ],
        },
        {
            id: "an-bird",
            world,
            icon: "🐦",
            title: "A little bird",
            skill: "A round body, a round head, a triangle beak",
            tip: TIP,
            steps: [
                step("The big shape: a round body.", [circle(285, 240, 215)], solid(BLUE)),
                step("A round head, up and to the right.", [circle(380, 150, 125)], solid(BLUE)),
                step("A beak: a small triangle. The eye and cheek appear!", [poly([435, 138], [510, 162], [435, 182])], solid("#fb923c"), { extras: [dot(398, 135, 16), bit(oval(360, 172, 32, 20), solid(PINK, 1.5))] }),
                step("A wing: an oval on the side of the body.", [oval(260, 250, 130, 90)], solid("#3b82f6")),
                step("The tail: a long triangle at the back.", [poly([190, 280], [80, 330], [120, 365], [210, 315])], solid("#3b82f6")),
                step("Two thin legs.", [line(268, 345, 262, 398), line(322, 348, 330, 398)], pen("#fb923c", 5)),
                step("The branch it sits on: one long line.", [curve([30, 402], [200, 394], [400, 404], [570, 392])], pen(BROWN, 14)),
                step("Two green leaves: pointy ovals.", [oval(440, 378, 76, 30), oval(535, 372, 76, 30)], solid(GREEN)),
            ],
        },
        {
            id: "an-snail",
            world,
            icon: "🐌",
            title: "A snail",
            skill: "A long oval, a big circle and a spiral",
            tip: TIP,
            steps: [
                step("The body: a long, low oval.", [oval(295, 350, 430, 72)], solid("#bef264")),
                step("The head: a tall oval at the front.", [oval(490, 305, 80, 130)], solid("#bef264")),
                step("The big shell: a huge circle on its back.", [circle(285, 240, 230)], solid("#fdba74")),
                step("A spiral inside the shell: round and round.", [curve(...spiral(285, 240, 100, 12, 2.1))], pen("#c2410c", 5)),
                step("Two feelers: lines with round tips.", [line(480, 258, 468, 180), line(530, 262, 560, 185)], pen("#65a30d", 6), { extras: [dot(466, 174, 20, "#65a30d"), dot(562, 179, 20, "#65a30d")] }),
                step("A smile. The eyes appear!", [curve([470, 305], [490, 318], [514, 304])], pen(INK, 3), { fine: true, extras: [dot(486, 282, 10), dot(512, 282, 10)] }),
                grass(398),
                step("The sun in the sky.", [circle(90, 80, 80)], solid(YELLOW, 3, "#ca8a04")),
            ],
        },
    ];
}
