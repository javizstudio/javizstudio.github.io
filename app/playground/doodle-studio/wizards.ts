// Doodle Studio, "Wizard school": an easy level of magic-school characters. Each one is a few big shapes plus the
// props that make the character: a long beard, red hair and a pet rat, bushy hair and books, a hippogriff, big elf
// ears and a sock, a giant's beard and lantern, slicked hair and a green scarf.
// All the characters are original, with generic names (no licensed names: see the test).

import type { Pt, Shape } from "./geometry";
import type { Lesson, Step } from "./lessons";
import type { Style } from "./render";

const PI = Math.PI;
const INK = "#334155";
const SKIN = "#fcd9b6";
const WHITE = "#ffffff";
const YELLOW = "#fde047";
const BROWN = "#b9835a";

const solid = (fill: string, weight = 3): Style => ({ stroke: INK, fill, fillStyle: "solid", weight });
const pen = (stroke: string, weight = 4): Style => ({ stroke, weight });
const step = (say: string, shapes: Shape[], style: Style, more: Partial<Step> = {}): Step => ({ say, shapes, style, ...more });

const line = (x1: number, y1: number, x2: number, y2: number): Shape => ({ k: "line", a: [x1, y1], b: [x2, y2] });
const circle = (cx: number, cy: number, d: number): Shape => ({ k: "ellipse", cx, cy, w: d, h: d });
const oval = (cx: number, cy: number, w: number, h: number): Shape => ({ k: "ellipse", cx, cy, w, h });
const rect = (x: number, y: number, w: number, h: number): Shape => ({ k: "rect", x, y, w, h });
const poly = (...pts: Pt[]): Shape => ({ k: "poly", pts });
const curve = (...pts: Pt[]): Shape => ({ k: "curve", pts });
const arc = (cx: number, cy: number, w: number, h: number, from: number, to: number, closed = false): Shape => ({ k: "arc", cx, cy, w, h, from, to, closed });
const star = (cx: number, cy: number, R: number, r = R * 0.45): Shape => poly(...Array.from({ length: 10 }, (_, i): Pt => [cx + (i % 2 ? r : R) * Math.cos(-PI / 2 + (i * PI) / 5), cy + (i % 2 ? r : R) * Math.sin(-PI / 2 + (i * PI) / 5)]));
/** Bushy hair or a beard: a circle (or part of one) with soft bumps all round */
const bumpy = (cx: number, cy: number, r: number, bumps = 10, from = 0, to = 2 * PI): Shape => {
    const n = 72;
    const pts = Array.from({ length: n + 1 }, (_, i): Pt => {
        const a = from + ((to - from) * i) / n;
        const rr = r + r * 0.1 * Math.sin(bumps * a);
        return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
    });
    return poly(...(to - from < 2 * PI ? pts : pts.slice(0, n)));
};
/** Two dot eyes, done for the child */
const eyes = (x1: number, x2: number, y: number, d = 9): Step["extras"] => [x1, x2].map((x) => ({ shape: circle(x, y, d), style: solid(INK, 1.5) }));

export const WIZARD_WORLD = { icon: "🪄", title: "Wizard school", blurb: "An easy level: a magic school full of characters. Big shapes, then the props that make each one special." } as const;

export function wizardLessons(world: number): Lesson[] {
    return [
        {
            id: "wiz-headmaster",
            world,
            icon: "🧙",
            title: "The Old Headmaster",
            skill: "A long beard and half-moon glasses",
            tip: "A very old wizard is mostly beard and hat! Draw the beard as one long triangle over the robe. Half-moon glasses sit low on the nose.",
            story: {
                title: "The Old Headmaster",
                captions: [
                    ["I HAVE A BEARD", "FOR EVERY SPELL"],
                    ["WHEN YOU ASK FOR MORE HOMEWORK", "AND HE SAYS YES"],
                    ["THIS HAT IS 300 YEARS OLD", "AND STILL STYLISH"],
                ],
            },
            steps: [
                step("A long robe: a wide shape, narrow at the top.", [poly([240, 250], [360, 250], [410, 420], [190, 420])], solid("#a78bfa")),
                step("The head: a circle on top of the robe.", [circle(300, 190, 90)], solid(SKIN)),
                step("A long white beard: one big triangle, pointing down.", [poly([258, 205], [342, 205], [300, 375])], solid(WHITE)),
                step("A tall pointy hat.", [poly([245, 160], [300, 30], [355, 160])], solid("#6d28d9")),
                step("The brim of the hat: a flat oval.", [oval(300, 162, 150, 28)], solid("#7c3aed")),
                step("Half-moon glasses: two little half circles.", [arc(279, 184, 32, 26, 0, PI, true), arc(321, 184, 32, 26, 0, PI, true)], pen(INK, 4), { fine: true, extras: eyes(279, 321, 186, 7) }),
                step("A star on the hat.", [star(300, 112, 20)], solid(YELLOW, 2)),
                step("A magic wand: a thin line.", [line(372, 330, 470, 250)], pen(BROWN, 6)),
                step("A sparkle at the tip of the wand.", [star(482, 238, 24)], solid(YELLOW, 2)),
            ],
        },
        {
            id: "wiz-redhead",
            world,
            icon: "🐀",
            title: "The Red-Haired Friend",
            skill: "Hair as one shape, freckles and a pet",
            tip: "Bright orange hair and freckles make this friend easy to spot. Draw the hair as a half circle sitting on the head, like a hat.",
            story: {
                title: "The Red-Haired Friend",
                captions: [
                    ["MY RAT IS NOT LAZY", "HE IS SAVING ENERGY"],
                    ["WHEN MUM SENDS A JUMPER", "WITH YOUR LETTER ON IT"],
                    ["SPIDERS?", "NOPE. NOPE. NOPE."],
                ],
            },
            steps: [
                step("A cosy jumper: a wide shape for the body.", [poly([240, 270], [360, 270], [378, 410], [222, 410])], solid("#b91c1c")),
                step("A big letter on the jumper.", [poly([280, 300], [320, 300], [320, 350], [280, 350])], solid("#facc15", 2)),
                step("The head: a round circle.", [circle(300, 200, 110)], solid(SKIN)),
                step("Orange hair: a half circle on top of the head.", [arc(300, 186, 124, 100, PI, 2 * PI, true)], solid("#f97316")),
                step("A big smile. The eyes and freckles appear by magic!", [arc(300, 222, 44, 28, PI * 0.12, PI * 0.88)], pen("#be123c", 4), {
                    fine: true,
                    extras: [...(eyes(280, 320, 202) ?? []), ...[[270, 216], [278, 222], [322, 222], [330, 216]].map(([x, y]) => ({ shape: circle(x, y, 4), style: solid("#c2410c", 1) }))],
                }),
                step("A pet rat: a grey oval body.", [oval(475, 388, 90, 46)], solid("#9ca3af")),
                step("The rat's round ear.", [circle(448, 362, 24)], solid("#f9a8d4", 2), { fine: true, extras: [{ shape: circle(436, 384, 6), style: solid(INK, 1) }] }),
                step("A long curly tail.", [curve([518, 395], [545, 370], [568, 400])], pen("#f9a8d4", 4)),
            ],
        },
        {
            id: "wiz-clever",
            world,
            icon: "📚",
            title: "The Clever Friend",
            skill: "Bushy hair and a pile of books",
            tip: "Bushy hair is a big bumpy circle. Draw it first, so the face goes on top of it. A pile of books shows she loves to read.",
            story: {
                title: "The Clever Friend",
                captions: [
                    ["I READ THE WHOLE BOOK", "BEFORE CLASS STARTED"],
                    ["I KNOW THE ANSWER", "TO NEXT WEEK'S QUESTION"],
                    ["WHEN THE TEACHER ASKS", "AND MY HAND IS ALREADY UP"],
                ],
            },
            steps: [
                step("Bushy hair: a big bumpy circle.", [bumpy(300, 200, 92, 11)], solid("#92400e")),
                step("A school robe: a wide shape below the hair.", [poly([245, 285], [355, 285], [395, 415], [205, 415])], solid("#475569")),
                step("The face: a circle in the middle of the hair.", [circle(300, 205, 100)], solid(SKIN)),
                step("A red and yellow tie.", [poly([290, 288], [310, 288], [306, 340], [294, 340])], solid("#dc2626", 2)),
                step("A happy smile. The eyes appear by magic!", [arc(300, 228, 40, 24, PI * 0.12, PI * 0.88)], pen("#be123c", 4), { fine: true, extras: eyes(282, 318, 204) }),
                step("A pile of books. The big blue book at the bottom.", [rect(420, 375, 130, 32)], solid("#60a5fa")),
                step("The red book on top.", [rect(432, 338, 106, 32)], solid("#f87171")),
                step("The green book on the very top.", [rect(426, 301, 118, 32)], solid("#4ade80")),
            ],
        },
        {
            id: "wiz-hippogriff",
            world,
            icon: "🦅",
            title: "The Hippogriff",
            skill: "Two animals in one: a bird's head and a horse's body",
            tip: "A hippogriff is an old magic creature: the front of an eagle and the back of a horse. Draw the horse body first, then put the eagle head and wing on top.",
            story: {
                title: "The Hippogriff",
                captions: [
                    ["BOW FIRST", "OR NO RIDE FOR YOU"],
                    ["HALF BIRD, HALF HORSE", "FULLY FABULOUS"],
                    ["WHEN SOMEONE IS RUDE", "AND YOU HAVE CLAWS"],
                ],
            },
            steps: [
                step("A strong neck, leaning forward.", [poly([185, 232], [238, 220], [282, 272], [248, 300])], solid("#e7e5e4")),
                step("A big horse body: a wide oval.", [oval(335, 300, 220, 110)], solid("#d6d3d1")),
                step("Two front legs.", [line(262, 335, 255, 418), line(310, 345, 310, 418)], pen("#78716c", 10)),
                step("Two back legs.", [line(372, 345, 372, 418), line(420, 335, 428, 418)], pen("#78716c", 10)),
                step("A swishy tail.", [curve([442, 288], [485, 278], [505, 330])], pen("#78716c", 7)),
                step("The eagle head: a round circle.", [circle(205, 212, 82)], solid(WHITE)),
                step("A sharp hooked beak.", [poly([168, 200], [128, 224], [170, 232])], solid("#f59e0b", 2), { fine: true, extras: [{ shape: circle(200, 202, 10), style: solid("#ea580c", 2) }] }),
                step("A big feathery wing on its back.", [poly([300, 282], [352, 178], [430, 196], [404, 232], [448, 246], [392, 292])], solid("#a8a29e")),
            ],
        },
        {
            id: "wiz-elf",
            world,
            icon: "🧦",
            title: "The House Elf",
            skill: "Big ears and big eyes make a cute face",
            tip: "Make the ears and eyes much bigger than real ones. That is the secret of cute characters! The elf is small, so keep the body short.",
            story: {
                title: "The House Elf",
                captions: [
                    ["SOMEONE GAVE ME A SOCK", "BEST DAY EVER"],
                    ["I CLEANED THE WHOLE CASTLE", "BEFORE BREAKFAST"],
                    ["EARS THIS BIG", "HEAR EVERY SECRET"],
                ],
            },
            steps: [
                step("Two huge pointy ears, one on each side.", [poly([255, 196], [140, 150], [258, 240]), poly([345, 196], [460, 150], [342, 240])], solid("#cfe0b4")),
                step("The head: a round circle between the ears.", [circle(300, 210, 120)], solid("#cfe0b4")),
                step("Two big round eyes.", [circle(276, 200, 40), circle(324, 200, 40)], solid(WHITE, 3), { fine: true, extras: [circle(278, 204, 16), circle(322, 204, 16)].map((shape) => ({ shape, style: solid("#15803d", 2) })) }),
                step("A small smile.", [arc(300, 240, 36, 20, PI * 0.12, PI * 0.88)], pen("#9f1239", 4), { fine: true }),
                step("Two skinny legs.", [line(272, 380, 268, 428), line(328, 380, 332, 428)], pen("#a3b18a", 8)),
                step("A tunic made from an old pillowcase.", [poly([250, 272], [350, 272], [366, 395], [234, 395])], solid("#e7e5e4")),
                step("An arm, holding something up.", [line(346, 300, 404, 290)], pen("#a3b18a", 9)),
                step("A sock! The best present an elf can get.", [curve([404, 268], [404, 330], [412, 356], [446, 362], [474, 352], [470, 334], [440, 326], [436, 268], [404, 268])], solid("#ef4444"), {
                    extras: [{ shape: rect(402, 262, 36, 14), style: solid(WHITE, 2) }],
                }),
            ],
        },
        {
            id: "wiz-giant",
            world,
            icon: "🏮",
            title: "The Gentle Giant",
            skill: "A wild beard and a huge coat",
            tip: "A giant fills the whole page! Draw the wild hair as one big bumpy shape first. The beard is half a bumpy circle under the nose.",
            story: {
                title: "The Gentle Giant",
                captions: [
                    ["SORRY, DID I SIT", "ON YOUR CHAIR AGAIN?"],
                    ["MY PET IS A DRAGON", "HIS NAME IS CUDDLES"],
                    ["BIG HANDS", "BIGGER HEART"],
                ],
            },
            steps: [
                step("Wild hair: a big bumpy circle.", [bumpy(300, 150, 96, 12)], solid("#3f2a1d")),
                step("A huge coat: a very wide shape.", [poly([190, 232], [410, 232], [450, 420], [150, 420])], solid("#92400e")),
                step("The face: a circle in the hair. The eyes appear by magic!", [circle(300, 150, 112)], solid(SKIN), { extras: eyes(280, 320, 138, 10) }),
                step("A bushy beard: half a bumpy circle under the nose.", [bumpy(300, 168, 74, 9, 0, PI)], solid("#3f2a1d")),
                step("A big round nose.", [circle(300, 158, 26)], solid("#f4a582", 2), { fine: true }),
                step("A wide belt across the coat.", [rect(172, 330, 256, 22)], solid("#1f2937", 2)),
                step("A long arm.", [line(410, 262, 470, 318)], pen("#92400e", 14)),
                step("A glowing lantern in his hand.", [rect(452, 318, 44, 58)], solid(YELLOW)),
            ],
        },
        {
            id: "wiz-rival",
            world,
            icon: "🐍",
            title: "The Proud Rival",
            skill: "Slicked hair, a smirk and a striped scarf",
            tip: "A smirk is a smile that goes up on one side only. With neat slicked hair and a green scarf, this rival looks very pleased with himself.",
            story: {
                title: "The Proud Rival",
                captions: [
                    ["I'M THE BEST AT EVERYTHING", "EXCEPT LOSING"],
                    ["WHEN YOUR HAIR IS PERFECT", "AND YOU KNOW IT"],
                    ["I'M NOT JEALOUS", "I'M JUST GREEN"],
                ],
            },
            steps: [
                step("A long dark robe.", [poly([245, 272], [355, 272], [395, 415], [205, 415])], solid("#1f2937")),
                step("The head: a round circle.", [circle(300, 200, 104)], solid("#fde7d4")),
                step("Slicked hair: a smooth half circle, very neat.", [arc(300, 188, 114, 88, PI, 2 * PI, true)], solid("#fef08a")),
                step("A smirk: a line that goes up on one side. The eyes appear by magic!", [curve([280, 230], [300, 234], [322, 220])], pen("#9f1239", 4), { fine: true, extras: eyes(282, 318, 202, 8) }),
                step("A green scarf around the neck.", [rect(256, 254, 88, 24)], solid("#16a34a")),
                step("The end of the scarf hangs down. Silver stripes appear!", [rect(318, 278, 26, 80)], solid("#16a34a"), {
                    extras: [298, 318, 338].map((y) => ({ shape: line(320, y, 342, y), style: pen("#d1d5db", 4) })),
                }),
                step("Two shiny black shoes.", [oval(262, 422, 46, 18), oval(338, 422, 46, 18)], solid("#111827", 2)),
                step("A pet snake, wiggling on the ground.", [curve([420, 402], [450, 372], [480, 402], [510, 372], [540, 398])], pen("#15803d", 8), { extras: [{ shape: circle(542, 396, 12), style: solid("#15803d", 2) }] }),
            ],
        },
    ];
}
