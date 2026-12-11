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

/** A little flapping bat: two pointy wings and a body, drawn around (cx, cy) and scaled by s */
const bat = (cx: number, cy: number, s: number): Shape =>
    poly(...([[-70, -14], [-44, 4], [-26, -22], [-10, -8], [0, -22], [10, -8], [26, -22], [44, 4], [70, -14], [52, 30], [22, 14], [0, 34], [-22, 14], [-52, 30]] as Pt[]).map(([x, y]): Pt => [cx + x * s, cy + y * s]));
/** A ghost: a round top, straight sides and a wavy bottom. (cx, cy) is the middle of the round top, r its radius, h the height of the whole ghost. */
const ghostBody = (cx: number, cy: number, r: number, h: number): Shape => {
    const top = Array.from({ length: 25 }, (_, i): Pt => [cx - r * Math.cos((i * PI) / 24), cy - r * Math.sin((i * PI) / 24)]);
    const base = cy + h - 16;
    const bottom = Array.from({ length: 33 }, (_, i): Pt => [cx + r - (2 * r * i) / 32, base + 14 * Math.sin((i * 3 * PI) / 16) * -1]);
    return poly(...top, ...bottom);
};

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
        {
            id: "wiz-shadow",
            world,
            icon: "🦇",
            title: "The Shadow Sorcerer",
            skill: "A pointed hood and a long cloak",
            tip: "A spooky wizard is mostly cloak! Draw the cloak wide, then a pointed hood on top. The face is just a dark oval, and the glowing eyes appear by magic.",
            story: {
                title: "The Shadow Sorcerer",
                captions: [
                    ["I AM THE SCARIEST WIZARD HERE", "MY CLOAK HAS POCKETS"],
                    ["MY BATS ARE LATE AGAIN", "SO MUCH FOR SPOOKY"],
                    ["WHEN THE LIGHTS GO OFF", "AND IT IS JUST ME. SORRY."],
                ],
            },
            steps: [
                step("A long dark cloak: a wide shape.", [poly([225, 235], [375, 235], [455, 425], [145, 425])], solid("#1e1b4b")),
                step("A pointed hood on top.", [poly([226, 245], [258, 125], [300, 35], [342, 125], [374, 245])], solid("#312e81")),
                step("A dark, empty face. Two glowing eyes appear!", [oval(300, 170, 92, 106)], solid("#0f172a"), {
                    extras: [280, 320].map((x) => ({ shape: oval(x, 164, 22, 13), style: solid(YELLOW, 2) })),
                }),
                step("A crooked staff.", [curve([440, 175], [412, 270], [428, 428])], pen(BROWN, 8)),
                step("A glowing purple crystal on top.", [poly([440, 112], [464, 148], [440, 188], [416, 148])], solid("#a855f7", 3), { extras: [{ shape: star(440, 148, 12), style: solid(WHITE, 1.5) }] }),
                step("A long sleeve holding the staff.", [line(352, 290, 424, 262)], pen("#1e1b4b", 16)),
                step("Two little bats flapping in the sky.", [bat(110, 120, 1), bat(520, 290, 0.8)], solid("#475569", 2)),
                step("Mist on the ground: two soft ovals.", [oval(150, 424, 190, 36), oval(470, 428, 180, 32)], solid("#cbd5e1", 2)),
                step("A pale moon behind the bats.", [circle(500, 80, 70)], solid("#fef9c3", 2), { extras: [circle(488, 70, 14), circle(512, 94, 10)].map((shape) => ({ shape, style: solid("#fde68a", 1.5) })) }),
            ],
        },
        {
            id: "wiz-strict",
            world,
            icon: "⏰",
            title: "The Strict Teacher",
            skill: "A tall hat, square glasses and a straight mouth",
            tip: "Straight lines look strict. Make the glasses square and the mouth a flat line. Then add a scroll and a pocket watch, because this teacher says time matters.",
            story: {
                title: "The Strict Teacher",
                captions: [
                    ["LATE BY ONE MINUTE", "I NOTICED. I ALWAYS NOTICE."],
                    ["MY WATCH SAYS THE HOMEWORK", "WAS DUE YESTERDAY"],
                    ["QUIET PLEASE", "I CAN HEAR YOU THINKING"],
                ],
            },
            steps: [
                step("A long dark robe.", [poly([245, 262], [355, 262], [405, 425], [195, 425])], solid("#1e293b")),
                step("The head: a circle.", [circle(300, 195, 92)], solid(SKIN)),
                step("A tall dark hat. A gold band appears!", [poly([252, 155], [268, 18], [332, 18], [348, 155])], solid("#111827"), { extras: [{ shape: rect(259, 118, 82, 16), style: solid("#fbbf24", 2) }] }),
                step("The brim of the hat: a wide flat oval.", [oval(300, 158, 176, 30)], solid("#1f2937")),
                step("Square glasses: two little squares. The eyes appear!", [rect(262, 182, 34, 28), rect(304, 182, 34, 28)], pen(INK, 4), {
                    fine: true,
                    extras: [...(eyes(279, 321, 196, 7) ?? []), { shape: line(296, 190, 304, 190), style: pen(INK, 3) }],
                }),
                step("A flat, stern mouth: a straight line.", [line(278, 232, 322, 232)], pen("#9f1239", 5), { fine: true }),
                step("An arm, holding something out.", [line(355, 295, 418, 315)], pen("#1e293b", 16)),
                step("A rolled scroll.", [rect(410, 305, 112, 36)], solid("#fef3c7", 2), {
                    extras: [oval(410, 323, 18, 40), oval(522, 323, 18, 40), line(430, 316, 502, 316), line(430, 330, 490, 330)].map((shape, i) => ({ shape, style: i < 2 ? solid("#fde68a", 2) : pen("#92400e", 2) })),
                }),
                step("A gold pocket watch: a circle. Tick tock!", [circle(262, 340, 48)], solid("#fbbf24"), {
                    extras: [oval(262, 311, 14, 14), line(262, 340, 262, 318), line(262, 340, 278, 348)].map((shape, i) => ({ shape, style: i === 0 ? pen("#92400e", 3) : pen(INK, 3) })),
                }),
            ],
        },
        {
            id: "wiz-potion",
            world,
            icon: "🧪",
            title: "The Potion Brewer",
            skill: "A big pot, bubbles and goggles",
            tip: "Bubbles are circles of different sizes: small ones high up, big ones low down. The brewer wears a hood and big goggles to stay safe from splashes.",
            story: {
                title: "The Potion Brewer",
                captions: [
                    ["IT IS NOT SOUP", "IT IS A VERY SERIOUS SOUP"],
                    ["I ADDED ONE MORE BUBBLE", "NOW IT WANTS TO BE A POND"],
                    ["MY GOGGLES ARE FOR SAFETY", "AND ALSO FOR LOOKING COOL"],
                ],
            },
            steps: [
                step("A dark cloak: a wide shape.", [poly([165, 255], [275, 255], [325, 425], [115, 425])], solid("#1f2937")),
                step("The head: a circle.", [circle(220, 190, 98)], solid(SKIN)),
                step("A hood: a half circle over the head.", [arc(220, 184, 124, 108, PI, 2 * PI, true)], solid("#374151")),
                step("Big goggles: two round lenses. The grin appears!", [circle(194, 196, 38), circle(246, 196, 38)], solid("#67e8f9", 3), {
                    fine: true,
                    extras: [{ shape: arc(220, 228, 50, 26, PI * 0.1, PI * 0.9), style: pen("#9f1239", 3) }, ...[194, 246].map((x) => ({ shape: circle(x, 198, 12), style: solid(INK, 1.5) }))],
                }),
                step("A big round cauldron.", [oval(430, 335, 200, 140)], solid("#1f2937")),
                step("The rim of the cauldron. Green potion appears!", [oval(430, 270, 190, 34)], solid("#4b5563"), { extras: [{ shape: oval(430, 270, 150, 20), style: solid("#86efac", 2) }] }),
                step("Big green bubbles. Little ones appear!", [circle(462, 232, 30), circle(500, 198, 38)], solid("#4ade80", 2), {
                    extras: [circle(530, 150, 16), circle(446, 176, 14)].map((shape) => ({ shape, style: solid("#bbf7d0", 1.5) })),
                }),
                step("An arm reaching over the pot.", [line(285, 295, 388, 215)], pen("#1f2937", 15)),
                step("A long stirring stick.", [line(340, 130, 420, 268)], pen(BROWN, 8)),
            ],
        },
        {
            id: "wiz-moon",
            world,
            icon: "🌕",
            title: "The Moonlight Teacher",
            skill: "A big moon, a lantern and a fox friend",
            tip: "Draw the big round moon first, so everything else sits in front of it. A star badge makes the coat special. A lantern and a friendly fox make the night feel cosy.",
            story: {
                title: "The Moonlight Teacher",
                captions: [
                    ["I TEACH BEST AT NIGHT", "THE MOON IS MY WHITEBOARD"],
                    ["MY FOX READS THE STARS", "BETTER THAN I DO"],
                    ["MY FOX ATE THE HOMEWORK", "THEN WROTE A BETTER ONE"],
                ],
            },
            steps: [
                step("A huge full moon. Craters appear!", [circle(340, 160, 240)], solid("#fef9c3", 3), {
                    extras: [oval(380, 100, 44, 36), oval(300, 190, 56, 44), circle(400, 200, 26)].map((shape) => ({ shape, style: solid("#fde68a", 1.5) })),
                }),
                step("A warm coat: a wide shape.", [poly([170, 252], [270, 252], [308, 425], [132, 425])], solid("#b45309")),
                step("The head: a circle.", [circle(220, 195, 88)], solid(SKIN)),
                step("Soft grey hair: a half circle. A kind smile appears!", [arc(220, 186, 104, 84, PI, 2 * PI, true)], solid("#d1d5db"), {
                    extras: [...(eyes(204, 236, 200, 8) ?? []), { shape: arc(220, 222, 34, 20, PI * 0.1, PI * 0.9), style: pen("#9f1239", 3) }],
                }),
                step("A shiny star badge on the coat.", [star(214, 330, 24)], solid(YELLOW, 2)),
                step("An arm holding out a lantern.", [line(268, 288, 336, 305)], pen("#b45309", 15)),
                step("A glowing lantern. A handle appears!", [rect(332, 305, 46, 60)], solid(YELLOW), { extras: [{ shape: arc(355, 305, 34, 40, PI, 2 * PI), style: pen(INK, 3) }] }),
                step("A fox friend: an orange oval body.", [oval(490, 400, 110, 48)], solid("#fb923c")),
                step("The fox's round head. Ears and a nose appear!", [circle(430, 382, 54)], solid("#fdba74"), {
                    extras: [poly([408, 366], [412, 336], [432, 358]), poly([430, 356], [452, 336], [456, 368]), circle(424, 385, 7), circle(442, 385, 7), circle(433, 398, 8)].map((shape, i) => ({ shape, style: solid(i < 2 ? "#ea580c" : INK, 1.5) })),
                }),
            ],
        },
        {
            id: "wiz-gardener",
            world,
            icon: "🌼",
            title: "The Plant-Loving Student",
            skill: "A big jumper and a plant in a pot",
            tip: "A shy kid hides behind a long fringe and a huge jumper. Draw the fringe as a half circle over the eyes. The plant grows from the pot with a stem, two leaves and a flower.",
            story: {
                title: "The Plant-Loving Student",
                captions: [
                    ["MY PLANT TALKS BACK", "ONLY WHEN I AM NOT LISTENING"],
                    ["I WATERED IT ONCE", "NOW IT WANTS A BIGGER POT"],
                    ["SHY? ME? NO WAY", "I AM JUST LEAF-ING YOU ALONE"],
                ],
            },
            steps: [
                step("A big cosy jumper. Stripes appear!", [poly([150, 258], [292, 258], [326, 425], [116, 425])], solid("#fb923c"), {
                    extras: [320, 360].map((y) => ({ shape: line(y === 320 ? 148 : 140, y, y === 320 ? 296 : 304, y), style: pen("#fde68a", 5) })),
                }),
                step("The head: a circle. Rosy cheeks appear!", [circle(220, 192, 94)], solid(SKIN), { extras: [[188, 216], [252, 216]].map(([x, y]) => ({ shape: oval(x, y, 20, 12), style: solid("#fda4af", 1) })) }),
                step("A long fringe: a half circle. Shy eyes peek out!", [arc(220, 178, 112, 84, PI, 2 * PI, true)], solid("#78350f"), {
                    extras: [...(eyes(200, 240, 200, 8) ?? []), { shape: arc(220, 226, 22, 12, PI * 0.1, PI * 0.9), style: pen("#9f1239", 3) }],
                }),
                step("A flower pot. The rim appears!", [poly([395, 335], [495, 335], [482, 418], [408, 418])], solid("#c2410c"), { extras: [{ shape: rect(388, 324, 114, 16), style: solid("#9a3412", 2) }] }),
                step("An arm hugging the pot.", [line(285, 305, 402, 360)], pen("#fb923c", 15)),
                step("A thin green stem.", [curve([445, 326], [440, 255], [448, 190])], pen("#16a34a", 6)),
                step("Two leaves.", [oval(408, 272, 58, 26), oval(484, 244, 58, 26)], solid("#4ade80", 2)),
                step("A flower with a little face. It smiles!", [bumpy(448, 158, 40, 7)], solid("#f472b6", 3), {
                    extras: [
                        { shape: circle(448, 158, 30), style: solid(YELLOW, 2) },
                        ...[440, 456].map((x) => ({ shape: circle(x, 154, 5), style: solid(INK, 1) })),
                        { shape: arc(448, 166, 14, 8, PI * 0.1, PI * 0.9), style: pen(INK, 2) },
                    ],
                }),
                step("Two magic sparkles.", [star(508, 108, 17), star(378, 130, 13)], solid(YELLOW, 2)),
            ],
        },
        {
            id: "wiz-ghost",
            world,
            icon: "👻",
            title: "The Tower Ghost",
            skill: "A wavy bottom and a tower with battlements",
            tip: "A friendly ghost has a round top and a wavy bottom, with no legs at all. The tower has little blocks on top called battlements, like gaps in a gap-toothed smile.",
            story: {
                title: "The Tower Ghost",
                captions: [
                    ["I HAVE LIVED HERE 400 YEARS", "AND THE STAIRS STILL WIN"],
                    ["I CAN WALK THROUGH WALLS", "BUT I STILL USE THE DOOR"],
                    ["MY CANDLE IS FOR MOOD", "NOT FOR LIGHT"],
                ],
            },
            steps: [
                step("A tall stone tower.", [rect(410, 170, 110, 255)], solid("#a8a29e")),
                step("Battlements on top: a zig-zag of blocks.", [poly([400, 170], [400, 125], [428, 125], [428, 145], [451, 145], [451, 125], [479, 125], [479, 145], [502, 145], [502, 125], [530, 125], [530, 170])], solid("#78716c")),
                step("An arched window. Stones appear!", [rect(452, 240, 32, 54)], solid("#1e293b", 2), {
                    extras: [line(414, 340, 516, 340), line(414, 390, 516, 390), line(466, 340, 466, 390)].map((shape) => ({ shape, style: pen("#57534e", 2) })),
                }),
                step("The ghost: a round top and a wavy bottom. A smile appears!", [ghostBody(230, 185, 80, 160)], solid("#f8fafc"), {
                    extras: [
                        ...[205, 255].map((x) => ({ shape: oval(x, 180, 16, 24), style: solid(INK, 1.5) })),
                        { shape: arc(230, 220, 40, 26, PI * 0.1, PI * 0.9), style: pen(INK, 3) },
                        ...[[186, 212], [274, 212]].map(([x, y]) => ({ shape: oval(x, y, 22, 12), style: solid("#fda4af", 1) })),
                    ],
                }),
                step("Two floaty arms.", [line(155, 250, 98, 218), line(305, 250, 358, 268)], pen("#cbd5e1", 16)),
                step("A candle in the ghost's hand.", [rect(352, 268, 22, 48)], solid("#fef3c7", 2)),
                step("A bright little flame.", [oval(363, 246, 20, 34)], solid("#fb923c", 2), { extras: [{ shape: oval(363, 250, 9, 16), style: solid(YELLOW, 1) }] }),
                step("A soft shadow on the ground: the ghost floats!", [oval(230, 412, 170, 22)], solid("#cbd5e1", 2)),
                step("Two stars in the night sky.", [star(110, 70, 20), star(330, 50, 15)], solid(YELLOW, 2)),
            ],
        },
    ];
}
