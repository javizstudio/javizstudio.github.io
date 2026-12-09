// Doodle Studio lessons. Each lesson is a list of small steps. In a step the child traces one or more dashed guide
// shapes, and each traced shape is redrawn in colour by rough.js. The last lessons are little story scenes.
// All the characters are original (a "Little Wizard" with round glasses is NOT a licensed character).

import type { Pt, Shade, Shape, Stipple } from "./geometry";
import type { Style } from "./render";
import { PEOPLE_WORLD, peopleLessons } from "./people";
import { POSE_WORLD, poseLessons } from "./pose-lessons";
import { WIZARD_WORLD, wizardLessons } from "./wizards";
import { ANIMAL_WORLD, animalLessons } from "./animals";
import { MIRROR_WORLD, mirrorLessons } from "./mirror";
import { LETTER_WORLD, letterLessons } from "./lettering";
import { BOX_WORLD, boxLessons } from "./boxes";
import { PERSPECTIVE_WORLD, perspectiveLessons } from "./perspective";
import { SHADING2_WORLD, shading2Lessons } from "./shading2";

export type Step = {
    say: string;
    /** shapes to trace (empty in a shading step) */
    shapes: Shape[];
    style: Style;
    /** a shading step: the child shades a region with pencil lines instead of tracing a line */
    shade?: Shade;
    /** a stippling step: the child taps dots inside a region. More dots close together look darker. */
    stipple?: Stipple;
    /** x of a mirror line: the game draws the reflection of the traced shapes (and extras) for the child */
    mirror?: number;
    /** every straight line of this step (traced or dashed) points at the lesson's vanishing point */
    toVp?: boolean;
    /** small details (eyes, whiskers) need a more careful line, so the guide is checked more closely */
    fine?: boolean;
    /** small details drawn for the child once the step is traced (a face, spokes): too small to trace by hand */
    extras?: { shape: Shape; style: Style }[];
    /** words that appear on the picture once the step is done */
    text?: { x: number; y: number; t: string; size?: number };
};
export type Lesson = {
    id: string;
    world: number;
    icon: string;
    /** practice lessons of a world that lists them in groups (the stick-figure poses): the group id */
    group?: string;
    title: string;
    /** the drawing skill this lesson practises */
    skill: string;
    tip: string;
    steps: Step[];
    /** the vanishing point of a perspective lesson */
    vp?: Pt;
    story?: { title: string; /** [top line, bottom line] pairs for a meme caption */ captions: [string, string][] };
};

export const WORLDS = [
    { icon: "✏️", title: "Lines & shapes", blurb: "Warm up your hand: lines, circles, squares, curves." },
    { icon: "🙂", title: "Faces", blurb: "Happy faces, kid faces and feelings." },
    { icon: "🌳", title: "Everyday things", blurb: "A book, a tree, the sun, a star and a heart." },
    { icon: "✏️", title: "Pencil shading", blurb: "Make things look round and real with hatching: light, shade and the shadow on the ground." },
    { icon: "📖", title: "Draw a story", blurb: "Little pictures with a caption: reading, playing and magic." },
    WIZARD_WORLD,
    ANIMAL_WORLD,
    MIRROR_WORLD,
    LETTER_WORLD,
    BOX_WORLD,
    PERSPECTIVE_WORLD,
    SHADING2_WORLD,
    POSE_WORLD,
    PEOPLE_WORLD,
] as const;

// ---------- small helpers to write shapes quickly ----------
const line = (x1: number, y1: number, x2: number, y2: number): Shape => ({ k: "line", a: [x1, y1], b: [x2, y2] });
const circle = (cx: number, cy: number, d: number): Shape => ({ k: "ellipse", cx, cy, w: d, h: d });
const oval = (cx: number, cy: number, w: number, h: number): Shape => ({ k: "ellipse", cx, cy, w, h });
const rect = (x: number, y: number, w: number, h: number): Shape => ({ k: "rect", x, y, w, h });
const poly = (...pts: Pt[]): Shape => ({ k: "poly", pts });
const path = (...pts: Pt[]): Shape => ({ k: "path", pts });
const curve = (...pts: Pt[]): Shape => ({ k: "curve", pts });
const arc = (cx: number, cy: number, w: number, h: number, from: number, to: number, closed = false): Shape => ({ k: "arc", cx, cy, w, h, from, to, closed });
const PI = Math.PI;

const star = (cx: number, cy: number, R: number, r = R * 0.45): Shape => poly(...Array.from({ length: 10 }, (_, i): Pt => [cx + (i % 2 ? r : R) * Math.cos(-PI / 2 + (i * PI) / 5), cy + (i % 2 ? r : R) * Math.sin(-PI / 2 + (i * PI) / 5)]));
const heart = (cx: number, cy: number, size: number): Shape =>
    poly(...Array.from({ length: 36 }, (_, i): Pt => {
        const t = (i / 36) * 2 * PI;
        return [cx + (size / 34) * 16 * Math.sin(t) ** 3, cy - (size / 34) * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) + size * 0.06];
    }));
/** A cloud: a flat bottom with three round bumps on top */
const cloud = (cx: number, cy: number, w: number): Shape => {
    const k = w / 200;
    const pts: Pt[] = [[cx - 90 * k, cy + 30 * k]];
    const bump = (bx: number, by: number, r: number, from: number, to: number) => {
        for (let i = 0; i <= 8; i++) {
            const a = from + ((to - from) * i) / 8;
            pts.push([bx + r * k * Math.cos(a), by + r * k * Math.sin(a)]);
        }
    };
    bump(cx - 62 * k, cy + 2 * k, 30, PI * 0.5, PI * 1.5);
    bump(cx - 10 * k, cy - 22 * k, 40, PI * 1.05, PI * 1.95);
    bump(cx + 58 * k, cy + 2 * k, 30, PI * 1.5, PI * 2.5);
    pts.push([cx + 90 * k, cy + 32 * k]);
    return poly(...pts);
};

/** The shadow side of a ball: the part of the circle that is NOT inside a second circle nudged towards the light. */
const crescent = (cx: number, cy: number, r: number, lightX: number, lightY: number, shift: number): Shape => {
    const len = Math.hypot(lightX, lightY);
    const c2: Pt = [cx + (lightX / len) * shift, cy + (lightY / len) * shift];
    const N = 120;
    const ring = (x: number, y: number, rad: number) => Array.from({ length: N }, (_, i): Pt => [x + rad * Math.cos((2 * PI * i) / N), y + rad * Math.sin((2 * PI * i) / N)]);
    // keep the points of one circle that are on the right side of the other, as one run of neighbours
    const run = (pts: Pt[], keep: (p: Pt) => boolean): Pt[] => {
        const k = pts.map(keep);
        const start = k.findIndex((v, i) => v && !k[(i + N - 1) % N]);
        const out: Pt[] = [];
        for (let n = 0; n < N; n++) if (k[(start + n) % N]) out.push(pts[(start + n) % N]);
        return out;
    };
    const outer = run(ring(cx, cy, r), (p) => Math.hypot(p[0] - c2[0], p[1] - c2[1]) > r);
    const inner = run(ring(c2[0], c2[1], r), (p) => Math.hypot(p[0] - cx, p[1] - cy) < r);
    const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const gap = (x: Pt[]) => d(outer[outer.length - 1], x[0]) + d(x[x.length - 1], outer[0]);
    const back = [...inner].reverse();
    return poly(...outer, ...(gap(inner) <= gap(back) ? inner : back));
};
const GRAPHITE = "#475569";
const shade = (region: Shape, ...layers: [angle: number, cover: number][]): Shade => ({ region, layers: layers.map(([angle, cover]) => ({ angle, cover })), tone: GRAPHITE });
const NONE: Style = { stroke: "none" };

const INK = "#334155";
const SKIN = "#fcd9b6";
const GREEN = "#86d98c";
const BROWN = "#b9835a";
const YELLOW = "#fde047";
const RED = "#f87171";
const BLUE = "#7cc4f5";
const PINK = "#f9a8d4";
const ORANGE = "#fdba74";
const WHITE = "#ffffff";
const s = (stroke: string, fill?: string, weight = 3, fillStyle?: Style["fillStyle"]): Style => ({ stroke, fill, weight, fillStyle });
const solid = (stroke: string, fill: string, weight = 3): Style => s(stroke, fill, weight, "solid");

/** A friendly face: head, hair on top, two eyes, a smile. (x, y) is the middle of the head, r its radius. */
function face(x: number, y: number, r: number, hair: string, skin = SKIN): Step[] {
    const e = r * 0.46;
    return [
        { say: "Draw a round head. Start at the top and go all the way around.", shapes: [circle(x, y, 2 * r)], style: solid(INK, skin) },
        { say: "Hair! Draw a curve over the top of the head.", shapes: [arc(x, y, 2 * r + 8, 2 * r + 8, PI * 1.12, PI * 1.88, true)], style: s(INK, hair, 3, "zigzag") },
        { say: "Two little eyes. Draw one circle, then the other.", shapes: [circle(x - e, y + r * 0.1, r * 0.34), circle(x + e, y + r * 0.1, r * 0.34)], style: solid(INK, INK, 2), fine: true },
        { say: "A big smile! Draw a happy curve.", shapes: [arc(x, y + r * 0.28, r * 0.95, r * 0.62, PI * 0.12, PI * 0.88)], style: s("#be123c", undefined, 3), fine: true },
    ];
}

export const LESSONS: Lesson[] = [
    // ---------- 0: Lines & shapes ----------
    {
        id: "lines",
        world: 0,
        icon: "📏",
        title: "Straight lines",
        skill: "Drawing lines in one smooth go",
        tip: "Move your whole arm, not just your fingers, and look at where the line is GOING, not at your pen. Lines come out much straighter.",
        steps: [
            { say: "Draw a straight line across, from the dot on the left to the right.", shapes: [line(90, 70, 510, 70)], style: s("#ef4444", undefined, 5) },
            { say: "Now a line straight down, starting at the dot.", shapes: [line(90, 130, 90, 410)], style: s("#3b82f6", undefined, 5) },
            { say: "A slanted line, like a slide.", shapes: [line(170, 410, 300, 140)], style: s("#22c55e", undefined, 5) },
            { say: "A zigzag, like a mountain range. Do not lift your pencil!", shapes: [path([340, 400], [380, 300], [420, 400], [460, 300], [500, 400], [540, 300])], style: s("#a855f7", undefined, 5) },
        ],
    },
    {
        id: "circles",
        world: 0,
        icon: "⭕",
        title: "Circles and ovals",
        skill: "Round shapes that join up",
        tip: "Draw a circle in one go, and turn it a little each time you practise. Let the end of the line meet the start. Do not stop halfway.",
        steps: [
            { say: "A big circle. Start at the dot and go around.", shapes: [circle(170, 200, 200)], style: solid(INK, "#fecaca") },
            { say: "A smaller circle inside the big one.", shapes: [circle(170, 200, 80)], style: solid(INK, "#fca5a5") },
            { say: "A wide oval, like an egg lying down.", shapes: [oval(420, 200, 220, 120)], style: solid(INK, "#bfdbfe") },
            { say: "Three little circles in a row.", shapes: [circle(150, 370, 70), circle(300, 370, 70), circle(450, 370, 70)], style: solid(INK, "#fde68a") },
        ],
    },
    {
        id: "shapes",
        world: 0,
        icon: "🔷",
        title: "Squares and triangles",
        skill: "Corners and straight sides",
        tip: "For a corner, slow down, stop, and turn. Four equal sides make a square. A triangle has only three corners.",
        steps: [
            { say: "A square: four sides, all the same.", shapes: [rect(50, 100, 160, 160)], style: solid(INK, "#a7f3d0") },
            { say: "A triangle with a point at the top.", shapes: [poly([300, 260], [380, 100], [460, 260])], style: solid(INK, "#fde68a") },
            { say: "A long rectangle.", shapes: [rect(60, 300, 230, 100)], style: solid(INK, "#bfdbfe") },
            { say: "A diamond: a square standing on its corner.", shapes: [poly([430, 350], [490, 300], [550, 350], [490, 400])], style: solid(INK, "#fbcfe8") },
        ],
    },
    {
        id: "curves",
        world: 0,
        icon: "🌈",
        title: "Waves and rainbows",
        skill: "Smooth curves",
        tip: "Curves are drawn faster than careful lines. Swing your arm like a pendulum, and the curve comes out smooth.",
        steps: [
            { say: "A wavy line, like the sea.", shapes: [curve([40, 90], [110, 50], [180, 90], [250, 50], [320, 90], [390, 50], [460, 90], [530, 50])], style: s("#0ea5e9", undefined, 5) },
            { say: "A rainbow: three curves, one inside the next.", shapes: [arc(300, 420, 420, 420, PI, 2 * PI), arc(300, 420, 330, 330, PI, 2 * PI), arc(300, 420, 240, 240, PI, 2 * PI)], style: s("#f43f5e", undefined, 6) },
        ],
    },
    {
        id: "house",
        world: 0,
        icon: "🏠",
        title: "Build a house",
        skill: "Putting shapes together",
        tip: "Almost everything is made of simple shapes. A house is a square, a triangle and some rectangles. Look for shapes before you draw.",
        steps: [
            { say: "The walls: a big square.", shapes: [rect(200, 230, 200, 150)], style: solid(INK, "#fde68a") },
            { say: "The roof: a triangle on top.", shapes: [poly([180, 230], [300, 120], [420, 230])], style: solid(INK, "#fca5a5") },
            { say: "A door: a tall rectangle.", shapes: [rect(275, 300, 50, 80)], style: solid(INK, BROWN) },
            { say: "A window: a small square.", shapes: [rect(215, 255, 45, 45)], style: solid(INK, BLUE), fine: true },
            { say: "The sun: a circle in the sky.", shapes: [circle(500, 80, 70)], style: solid("#ca8a04", YELLOW) },
            { say: "Some grass along the ground.", shapes: [curve([40, 395], [200, 380], [400, 398], [560, 382])], style: s("#16a34a", undefined, 6) },
        ],
    },

    // ---------- 1: Faces ----------
    {
        id: "smiley",
        world: 1,
        icon: "😀",
        title: "Happy face",
        skill: "Faces from circles and curves",
        tip: "Where you put the eyes changes the whole face. Eyes in the middle of the head, mouth below, and it looks friendly.",
        steps: [
            { say: "A big round face.", shapes: [circle(300, 225, 300)], style: solid("#ca8a04", YELLOW, 4) },
            { say: "Two eyes: one circle, then another.", shapes: [circle(240, 190, 36), circle(360, 190, 36)], style: solid(INK, INK, 3) },
            { say: "A big smile under the eyes.", shapes: [arc(300, 235, 170, 130, PI * 0.12, PI * 0.88)], style: s("#be123c", undefined, 6) },
            { say: "Rosy cheeks. Draw two little ovals.", shapes: [oval(205, 265, 44, 28), oval(395, 265, 44, 28)], style: solid("#fb7185", "#fda4af", 2), fine: true },
        ],
    },
    {
        id: "kid-face",
        world: 1,
        icon: "🧒",
        title: "A cute kid",
        skill: "Drawing a head, hair and a nose",
        tip: "Start with the biggest shape (the head) and add smaller things, from big to small. That is how artists keep a drawing in proportion.",
        steps: [
            { say: "The head: a big circle.", shapes: [circle(300, 230, 280)], style: solid(INK, SKIN, 4) },
            { say: "Hair: a curve over the top.", shapes: [arc(300, 230, 300, 300, PI * 1.07, PI * 1.93, true)], style: s(INK, "#8b5a2b", 4, "zigzag") },
            { say: "Big round eyes. Oval, then oval.", shapes: [oval(245, 235, 30, 44), oval(355, 235, 30, 44)], style: solid(INK, INK, 3), fine: true },
            { say: "A tiny curve for the nose.", shapes: [curve([288, 270], [300, 280], [312, 270])], style: s("#c2410c", undefined, 4), fine: true },
            { say: "A big smile.", shapes: [arc(300, 285, 120, 90, PI * 0.12, PI * 0.88)], style: s("#be123c", undefined, 5) },
            { say: "Round cheeks.", shapes: [circle(205, 285, 38), circle(395, 285, 38)], style: solid("#fb7185", "#fda4af", 2), fine: true },
        ],
    },
    {
        id: "feelings",
        world: 1,
        icon: "😮",
        title: "Feelings",
        skill: "A little curve changes a feeling",
        tip: "A curve that goes UP at the ends looks happy. DOWN at the ends looks sad. A round O looks surprised. Cartoonists use this all the time.",
        steps: [
            { say: "Three round faces in a row.", shapes: [circle(110, 220, 170), circle(300, 220, 170), circle(490, 220, 170)], style: solid("#ca8a04", YELLOW, 4) },
            { say: "Two eyes on each face.", shapes: [circle(80, 195, 20), circle(140, 195, 20), circle(270, 195, 20), circle(330, 195, 20), circle(460, 195, 20), circle(520, 195, 20)], style: solid(INK, INK, 2), fine: true },
            { say: "The first face is happy: a smile.", shapes: [arc(110, 235, 90, 70, PI * 0.1, PI * 0.9)], style: s("#be123c", undefined, 5) },
            { say: "The middle face is sad: the curve goes the other way.", shapes: [arc(300, 285, 90, 70, PI * 1.1, PI * 1.9)], style: s("#1d4ed8", undefined, 5) },
            { say: "The last face is surprised: a round mouth.", shapes: [oval(490, 260, 38, 52)], style: solid("#be123c", "#fb7185", 4) },
        ],
    },

    // ---------- 2: Everyday things ----------
    {
        id: "book",
        world: 2,
        icon: "📖",
        title: "An open book",
        skill: "Seeing a shape in space",
        tip: "An open book looks like two tilted rectangles that meet in the middle. Draw the cover first, then pages on top, and it looks real.",
        steps: [
            { say: "The cover is a big six-sided shape.", shapes: [poly([135, 150], [300, 182], [465, 150], [465, 345], [300, 378], [135, 345])], style: solid(INK, "#f97316", 4) },
            { say: "The left page.", shapes: [poly([150, 165], [300, 196], [300, 362], [150, 330])], style: solid(INK, WHITE, 3) },
            { say: "The right page.", shapes: [poly([300, 196], [450, 165], [450, 330], [300, 362])], style: solid(INK, WHITE, 3) },
            { say: "Little lines of words on the left page. Three short lines.", shapes: [line(175, 225, 275, 245), line(175, 260, 275, 280), line(175, 295, 275, 315)], style: s("#64748b", undefined, 3), fine: true },
            { say: "Words on the right page too.", shapes: [line(325, 245, 425, 225), line(325, 280, 425, 260), line(325, 315, 425, 295)], style: s("#64748b", undefined, 3), fine: true },
            { say: "A little ribbon for a bookmark.", shapes: [poly([360, 362], [380, 358], [380, 400], [370, 390], [360, 400])], style: solid(INK, RED, 2), fine: true },
        ],
    },
    {
        id: "tree",
        world: 2,
        icon: "🌳",
        title: "A tree",
        skill: "Overlapping shapes",
        tip: "Draw the thing at the back first, then the thing in front. Overlapping shapes make a picture feel deep.",
        steps: [
            { say: "The trunk: a tall rectangle.", shapes: [rect(270, 260, 60, 150)], style: solid(INK, BROWN) },
            { say: "The leaves: one big round shape on top.", shapes: [circle(300, 170, 180)], style: solid(INK, GREEN) },
            { say: "More leaves on the left and the right.", shapes: [circle(215, 225, 120), circle(385, 225, 120)], style: solid(INK, "#6ee7a0") },
            { say: "Three red apples.", shapes: [circle(260, 160, 26), circle(330, 130, 26), circle(350, 210, 26)], style: solid(INK, RED, 2), fine: true },
            { say: "Grass under the tree.", shapes: [curve([40, 415], [200, 400], [400, 418], [560, 402])], style: s("#16a34a", undefined, 6) },
        ],
    },
    {
        id: "sun-cloud",
        world: 2,
        icon: "☀️",
        title: "Sun and cloud",
        skill: "Round shapes and short lines",
        tip: "Short lines around a circle make it shine. Spread them out evenly, like numbers on a clock.",
        steps: [
            { say: "The sun: a circle.", shapes: [circle(180, 160, 130)], style: solid("#ca8a04", YELLOW, 4) },
            { say: "Eight rays. Draw them in a ring, like a clock.", shapes: Array.from({ length: 8 }, (_, i) => line(180 + 78 * Math.cos((i * PI) / 4), 160 + 78 * Math.sin((i * PI) / 4), 180 + 112 * Math.cos((i * PI) / 4), 160 + 112 * Math.sin((i * PI) / 4))), style: s("#ca8a04", undefined, 5), fine: true },
            { say: "A fluffy cloud with three bumps.", shapes: [cloud(430, 300, 260)], style: solid("#64748b", WHITE, 4) },
        ],
    },
    {
        id: "star-heart",
        world: 2,
        icon: "⭐",
        title: "Star and heart",
        skill: "Symmetry: the same on both sides",
        tip: "A heart and a star are the same on the left and on the right. Draw one side, then try to copy it on the other side. This is called symmetry.",
        steps: [
            { say: "A five-pointed star. Go point to point.", shapes: [star(160, 220, 110)], style: solid("#ca8a04", YELLOW, 4) },
            { say: "A heart: two bumps on top and a point at the bottom.", shapes: [heart(430, 215, 220)], style: solid("#be123c", "#fb7185", 4) },
        ],
    },


    // ---------- 3: Pencil shading ----------
    {
        id: "shade-hatching",
        world: 3,
        icon: "✏️",
        title: "Hatching",
        skill: "Shading with parallel pencil lines",
        tip: "Shading is just lots of lines. Keep them all going the same way, close together, and draw lightly. The closer the lines, the darker it looks. A second layer in the other direction (cross-hatching) is darker still.",
        steps: [
            { say: "First a plain rectangle to shade.", shapes: [rect(150, 100, 300, 190)], style: s(INK, undefined, 3) },
            { say: "Hatching: fill it with slanting lines like /, parallel and close. Go back and forth, lightly.", shapes: [], style: NONE, shade: shade(rect(150, 100, 300, 190), [45, 0.6]) },
            { say: "Cross-hatching: add lines going the other way, like \\, on top of the first ones. It gets darker!", shapes: [], style: NONE, shade: shade(rect(150, 100, 300, 190), [135, 0.6]), text: { x: 300, y: 330, t: "two layers = darker", size: 18 } },
            { say: "A gradient: make only the bottom half darker, with more / lines pressed close together.", shapes: [], style: NONE, shade: shade(rect(150, 195, 300, 95), [45, 0.75]), text: { x: 300, y: 365, t: "darker at the bottom", size: 18 } },
        ],
    },
    {
        id: "shade-values",
        world: 3,
        icon: "🌗",
        title: "From light to dark",
        skill: "A value scale: four shades of grey",
        tip: "Artists make a value scale to learn their pencil. Light shade = few lines far apart. Darker = lines closer together. Darkest = two layers of close lines, crossing. Practise it, and every drawing gets easier.",
        steps: [
            { say: "Four squares in a row. Draw them one after another.", shapes: [rect(40, 150, 100, 100), rect(185, 150, 100, 100), rect(330, 150, 100, 100), rect(475, 150, 100, 100)], style: s(INK, undefined, 3) },
            { say: "Square 1, light: a few / lines, not too close.", shapes: [], style: NONE, shade: shade(rect(40, 150, 100, 100), [45, 0.45]), text: { x: 90, y: 280, t: "light", size: 17 } },
            { say: "Square 2, medium: / lines closer together.", shapes: [], style: NONE, shade: shade(rect(185, 150, 100, 100), [45, 0.7]), text: { x: 235, y: 280, t: "medium", size: 17 } },
            { say: "Square 3, dark: / lines, then \\ lines across them.", shapes: [], style: NONE, shade: shade(rect(330, 150, 100, 100), [45, 0.65], [135, 0.55]), text: { x: 380, y: 280, t: "dark", size: 17 } },
            { say: "Square 4, darkest: two layers, very close together.", shapes: [], style: NONE, shade: shade(rect(475, 150, 100, 100), [45, 0.8], [135, 0.7]), text: { x: 525, y: 280, t: "darkest", size: 17 } },
        ],
    },
    {
        id: "shade-ball",
        world: 3,
        icon: "🏀",
        title: "A round ball",
        skill: "Light, shade and a cast shadow",
        tip: "To make a flat circle look round, decide where the light comes from. The side facing the light stays white. The side away from it gets shade, darkest near the edge. The ball also throws a shadow on the ground, on the opposite side from the light.",
        steps: [
            { say: "First the ground: a flat line.", shapes: [line(50, 312, 550, 312)], style: s(INK, undefined, 3) },
            { say: "A circle sitting on the ground. The light comes from the top left ☀.", shapes: [circle(300, 202, 220)], style: solid(INK, WHITE, 3), text: { x: 90, y: 60, t: "☀ light", size: 22 } },
            { say: "The side away from the light is darker. Shade the crescent on the lower right with / lines.", shapes: [], style: NONE, shade: shade(crescent(300, 202, 110, -1, -1, 52), [45, 0.6]) },
            { say: "Darkest right at the edge. Add a thin band of cross-hatching there.", shapes: [], style: NONE, shade: shade(crescent(300, 202, 110, -1, -1, 24), [135, 0.65]) },
            { say: "The cast shadow: the ball blocks the light, so the ground on the right is dark. Flat lines.", shapes: [], style: NONE, shade: shade(oval(425, 330, 200, 42), [0, 0.7]) },
        ],
    },
    {
        id: "shade-box",
        world: 3,
        icon: "📦",
        title: "A box in the light",
        skill: "Three faces, three shades",
        tip: "A box shows three faces. The top faces the light and stays lightest, the left side is in the middle, and the right side is darkest. A flat shadow lands on the ground, on the side away from the light.",
        steps: [
            { say: "The top of the box: a flat diamond.", shapes: [poly([300, 100], [420, 140], [300, 180], [180, 140])], style: solid(INK, WHITE, 3) },
            { say: "The left side.", shapes: [poly([180, 140], [300, 180], [300, 320], [180, 280])], style: solid(INK, WHITE, 3) },
            { say: "The right side.", shapes: [poly([300, 180], [420, 140], [420, 280], [300, 320])], style: solid(INK, WHITE, 3), text: { x: 120, y: 80, t: "☀ light from above", size: 18 } },
            { say: "The left side is a little darker than the top: shade it with / lines.", shapes: [], style: NONE, shade: shade(poly([180, 140], [300, 180], [300, 320], [180, 280]), [45, 0.55]) },
            { say: "The right side faces away from the light: the darkest. Cross-hatch it.", shapes: [], style: NONE, shade: shade(poly([300, 180], [420, 140], [420, 280], [300, 320]), [45, 0.65], [135, 0.55]) },
            { say: "The cast shadow on the ground, to the right: flat lines.", shapes: [], style: NONE, shade: shade(poly([300, 322], [422, 284], [530, 318], [410, 352]), [0, 0.65]) },
        ],
    },
    {
        id: "shade-tree",
        world: 3,
        icon: "🌳",
        title: "The shadow of a tree",
        skill: "Using shade to make a drawing feel real",
        tip: "Put it all together: light from one side means shade on the other side of every object, and one long shadow on the ground. Use the same light direction everywhere, and the picture feels real.",
        steps: [
            { say: "The ground.", shapes: [curve([30, 400], [200, 390], [400, 404], [570, 392])], style: s("#16a34a", undefined, 5) },
            { say: "The trunk: a tall rectangle.", shapes: [rect(270, 250, 60, 148)], style: solid(INK, BROWN) },
            { say: "The leaves: a big circle. The light comes from the top left ☀.", shapes: [circle(300, 160, 190)], style: solid(INK, GREEN, 3), text: { x: 70, y: 60, t: "☀ light", size: 22 } },
            { say: "Shade the right side of the leaves with / lines.", shapes: [], style: NONE, shade: shade(crescent(300, 160, 95, -1, -1, 50), [45, 0.6]) },
            { say: "Shade the right side of the trunk with / lines.", shapes: [], style: NONE, shade: shade(rect(300, 250, 30, 148), [45, 0.65]) },
            { say: "The shadow on the grass, far to the right: flat lines.", shapes: [], style: NONE, shade: shade(oval(435, 422, 250, 44), [0, 0.6]) },
        ],
    },

    // ---------- 4: Draw a story ----------
    {
        id: "story-reading",
        world: 4,
        icon: "📚",
        title: "Reading under the tree",
        skill: "A whole scene: a character, a place, a feeling",
        tip: "A story picture has WHO, WHERE and WHAT. Who: a child. Where: under a tree. What: reading a good book. Add a thought bubble and the picture tells a story.",
        story: {
            title: "Reading under the tree",
            captions: [
                ["ME: JUST ONE MORE PAGE", "ALSO ME, THREE HOURS LATER"],
                ["WHEN THE BOOK IS SO GOOD", "THE WHOLE WORLD DISAPPEARS"],
                ["SHHH... THE DRAGON", "IS ABOUT TO APPEAR"],
                ["MY HAPPY PLACE", "HAS PAGES"],
            ],
        },
        steps: [
            { say: "Where are we? Draw the grass.", shapes: [curve([20, 385], [200, 372], [400, 390], [580, 375])], style: s("#16a34a", undefined, 7) },
            { say: "A tree: first the trunk.", shapes: [rect(62, 210, 40, 170)], style: solid(INK, BROWN) },
            { say: "Leaves on top of the trunk.", shapes: [oval(85, 150, 160, 140)], style: solid(INK, GREEN) },
            { say: "The sun in the sky.", shapes: [circle(520, 70, 70)], style: solid("#ca8a04", YELLOW) },
            ...face(330, 215, 41, "#7c4a1e"),
            { say: "A shirt: a rectangle under the head.", shapes: [rect(300, 260, 60, 70)], style: solid(INK, "#fb923c") },
            { say: "Crossed legs on the grass.", shapes: [path([302, 330], [262, 372], [332, 376], [398, 372], [358, 330])], style: s("#2563eb", undefined, 8) },
            { say: "Two arms holding the book.", shapes: [line(302, 275, 284, 322), line(358, 275, 376, 322)], style: s("#fb923c", undefined, 7) },
            { say: "The book: left page, then right page.", shapes: [poly([284, 298], [330, 310], [330, 362], [284, 350]), poly([330, 310], [376, 298], [376, 350], [330, 362])], style: solid(INK, WHITE, 3) },
            { say: "A thought bubble: what is the story about?", shapes: [oval(480, 170, 170, 80)], style: solid("#64748b", WHITE, 3), text: { x: 480, y: 176, t: "Once upon a time...", size: 17 } },
            { say: "Two little bubbles that lead to the head.", shapes: [circle(405, 222, 20), circle(380, 244, 12)], style: solid("#64748b", WHITE, 2), fine: true },
        ],
    },
    {
        id: "story-playing",
        world: 4,
        icon: "🤝",
        title: "Playing together",
        skill: "Two characters who interact",
        tip: "To show two friends playing together, point them at each other, and let something connect them: here, a ball. Arms stretched towards the ball say 'let's play!'.",
        story: {
            title: "Playing together",
            captions: [
                ["BEST FRIENDS", "BEST GAME EVER"],
                ["NOBODY CAN CATCH US", "WE ARE TOO FAST"],
                ["ME AND MY BEST FRIEND", "AGAINST THE WHOLE WORLD"],
                ["THROW IT HERE!", "NO, HERE!"],
            ],
        },
        steps: [
            { say: "The grass they play on.", shapes: [curve([20, 392], [200, 380], [400, 396], [580, 384])], style: s("#16a34a", undefined, 7) },
            { say: "A bright sun.", shapes: [circle(510, 70, 66)], style: solid("#ca8a04", YELLOW) },
            ...face(165, 215, 34, "#7c4a1e"),
            { say: "A red shirt for the first friend.", shapes: [rect(140, 252, 50, 64)], style: solid(INK, RED) },
            { say: "Legs: one line that makes an upside-down U.", shapes: [path([150, 374], [150, 316], [180, 316], [180, 374])], style: s("#2563eb", undefined, 7) },
            { say: "One arm up to the ball, one arm down.", shapes: [line(190, 268, 262, 180), line(142, 268, 118, 318)], style: s(RED, undefined, 7) },
            ...face(435, 215, 34, "#1f2937", "#e9b98f"),
            { say: "A blue shirt for the second friend.", shapes: [rect(410, 252, 50, 64)], style: solid(INK, BLUE) },
            { say: "Legs for the second friend.", shapes: [path([420, 374], [420, 316], [450, 316], [450, 374])], style: s("#7c3aed", undefined, 7) },
            { say: "This friend reaches for the ball too!", shapes: [line(410, 268, 338, 180), line(458, 268, 482, 318)], style: s(BLUE, undefined, 7) },
            { say: "The ball, flying between them.", shapes: [circle(300, 150, 52)], style: solid(INK, ORANGE, 3) },
            { say: "Little flowers in the grass.", shapes: [circle(80, 420, 26), circle(300, 425, 26), circle(540, 420, 26)], style: solid("#be185d", PINK, 2), fine: true },
        ],
    },
    {
        id: "story-wizard",
        world: 4,
        icon: "🧙",
        title: "The Little Wizard",
        skill: "Characters with props: a hat, glasses, a wand",
        tip: "What makes a character special? Props! Round glasses, a pointy hat and a wand say 'little wizard' before you even see the face. Pick two or three clear details.",
        story: {
            title: "The Little Wizard",
            captions: [
                ["WHEN HOMEWORK SAYS 'DO ME NOW'", "ABRA-SNACKS FIRST"],
                ["MY MAGIC WAND CAN DO ANYTHING", "EXCEPT FIND MY OTHER SOCK"],
                ["LEVEL 1 WIZARD", "STILL SCARED OF THE DARK"],
                ["WHEN THE BOOK OF SPELLS", "IS ACTUALLY A COOKBOOK"],
            ],
        },
        steps: [
            { say: "A long robe: draw a wide trapezoid, narrow at the top.", shapes: [poly([255, 282], [345, 282], [390, 405], [210, 405])], style: solid(INK, "#818cf8") },
            { say: "The head: a round circle on top of the robe.", shapes: [circle(300, 232, 100)], style: solid(INK, SKIN, 4) },
            { say: "Round glasses: two circles. This is a wizard's special sign.", shapes: [circle(268, 238, 42), circle(332, 238, 42)], style: s(INK, undefined, 5), fine: true },
            { say: "Two tiny eyes inside the glasses.", shapes: [circle(268, 238, 11), circle(332, 238, 11)], style: solid(INK, INK, 2), fine: true },
            { say: "A little smile.", shapes: [arc(300, 270, 40, 28, PI * 0.12, PI * 0.88)], style: s("#be123c", undefined, 4), fine: true },
            { say: "A pointy hat: a tall triangle.", shapes: [poly([232, 196], [300, 60], [368, 196])], style: solid(INK, "#4c1d95") },
            { say: "The brim of the hat: a flat oval.", shapes: [oval(300, 198, 170, 34)], style: solid(INK, "#5b21b6") },
            { say: "A lucky star on the hat.", shapes: [star(300, 130, 20)], style: solid("#ca8a04", YELLOW, 2) },
            { say: "Two arms. One holds up the wand.", shapes: [line(256, 300, 224, 350), line(344, 300, 398, 326)], style: s("#818cf8", undefined, 8) },
            { say: "The magic wand: a thin line.", shapes: [line(398, 326, 462, 252)], style: s(BROWN, undefined, 5) },
            { say: "A shiny star at the tip of the wand.", shapes: [star(474, 232, 26)], style: solid("#ca8a04", YELLOW, 3) },
            { say: "A pet owl! First two pointy ears.", shapes: [poly([474, 322], [482, 296], [496, 316]), poly([546, 322], [538, 296], [524, 316])], style: solid(INK, "#a16207", 3), fine: true },
            { say: "Now the owl's round body.", shapes: [oval(510, 356, 78, 100)], style: solid(INK, "#d6a574") },
            { say: "Two big owl eyes.", shapes: [circle(492, 340, 18), circle(528, 340, 18)], style: solid(INK, WHITE, 3), fine: true },
            { say: "A small beak: a tiny triangle.", shapes: [poly([502, 356], [518, 356], [510, 374])], style: solid(INK, ORANGE, 2), fine: true },
        ],
    },
    ...wizardLessons(5),
    ...animalLessons(6),
    ...mirrorLessons(7),
    ...letterLessons(8),
    ...boxLessons(9),
    ...perspectiveLessons(10),
    ...shading2Lessons(11),
    ...poseLessons(12),
    ...peopleLessons(13),
];

export const lessonsOf = (world: number) => LESSONS.filter((l) => l.world === world);
