// Sketch Academy: drills, part 1. Units 1 to 3: line control, value, construction and perspective.

import { dist, fitEllipse, mean, mk, pointsOf, drawn, strokeLength, orientDiff, orient, xy, band, ellipsePoints, type Pt } from "./geom";
import { scaleValue, type Stroke } from "./paper";
import { contourMatch, contourScore, edgeGuides, guidePath, onePointBox, OUTLINES, outlineGuide, twoPointBox, type Guide } from "./refs";
import { combine, part, scoreAnchors, scoreBlend, scoreCircles, scoreConfident, scoreCrossHatch, scoreEllipseTargets, scoreGradation, scoreHatching, scoreStipple, scoreStraightLines, scoreValueBoxes, scoreVerticals, type EllipseTarget, type LineTarget, type Rect } from "./score";
import { shadeToTarget } from "./shade";
import { ellipseStroke, hatchLines, stipple, stumpOver, through, wavy } from "./strokes";
import { dotG, H, rectGuide, W, type Drill, type Setup } from "./drill-types";

const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** Shade several rectangles, each to its own value */
export function shadeRects(items: { r: Rect; v: number }[], o: Parameters<typeof shadeToTarget>[4] & { inset?: number } = {}): Stroke[] {
    const inset = o.inset ?? 3;
    const target = new Float32Array(W * H).fill(1);
    const mask = new Uint8Array(W * H);
    for (const { r, v } of items)
        for (let y = r.y + inset; y < r.y + r.h - inset; y++) for (let x = r.x + inset; x < r.x + r.w - inset; x++) {
            target[y * W + x] = v;
            mask[y * W + x] = 1;
        }
    return shadeToTarget(W, H, target, mask, { grade: "6B", spacing: 2, blend: true, ...o });
}
/** A grey picture of rectangles with values, for the reference panel */
export function valuePicture(items: { r: Rect; v: number }[]): Float32Array {
    const out = new Float32Array(W * H).fill(1);
    for (const { r, v } of items) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out[y * W + x] = v;
    return out;
}

// ============ UNIT 1: line control ============
const DOTS_A: LineTarget[] = [
    { a: [50, 70], b: [290, 70] },
    { a: [330, 60], b: [550, 130] },
    { a: [60, 160], b: [250, 340] },
    { a: [330, 210], b: [550, 210] },
    { a: [340, 270], b: [540, 400] },
    { a: [60, 400], b: [280, 400] },
];
const DOTS_B: LineTarget[] = [
    { a: [40, 60], b: [560, 90] },
    { a: [40, 150], b: [560, 120] },
    { a: [60, 200], b: [180, 420] },
    { a: [250, 200], b: [330, 420] },
    { a: [420, 200], b: [540, 400] },
];
const dotsSetup = (t: LineTarget[]): Setup => ({ guides: t.flatMap((x, i) => [dotG(x.a, String(i + 1)), dotG(x.b)]) });
const goodLines = (t: LineTarget[], o: { speed?: number; p?: number } = {}) => t.map((x, i) => wavy(x.a, x.b, 0.8, { seed: i + 1, speed: o.speed ?? 320, p: o.p ?? 0.5, grade: "HB" }));

const CIRCLE_C: Pt[] = [[130, 225], [300, 225], [470, 225]];
const ELL_T: EllipseTarget[] = [
    { c: [140, 120], rx: 90, ry: 30, rot: 0 },
    { c: [440, 130], rx: 80, ry: 40, rot: -30 },
    { c: [160, 330], rx: 70, ry: 50, rot: 25 },
    { c: [450, 340], rx: 100, ry: 22, rot: 10 },
];

export const UNIT1: Drill[] = [
    {
        id: "line-straight",
        unit: "lines",
        title: "Straight lines between two dots",
        why: "A confident straight line is the base of everything in drawing. Look at the end dot, not at your pencil, and pull the whole arm.",
        steps: ["Put the pencil on dot 1.", "Look at the other dot and draw to it in one stroke.", "Do all six lines. Do not lift in the middle."],
        tip: "Move from the shoulder, not the wrist. Short wrist strokes make curved lines.",
        grade: "HB",
        demo: true,
        setup: () => dotsSetup(DOTS_A),
        score: (s) => scoreStraightLines(s, DOTS_A),
        good: () => goodLines(DOTS_A),
        bad: () => DOTS_A.map((x, i) => wavy(x.a, [x.b[0] + 26, x.b[1] + 22], 22, { seed: i + 3, speed: 120 })),
    },
    {
        id: "line-ghost",
        unit: "lines",
        title: "Ghosting and confident strokes",
        why: "Ghosting means moving your hand over the line a few times in the air before you touch the paper. Then you draw the line once, quickly. Quick strokes are usually smoother than slow, careful ones.",
        steps: ["Hover over the line from dot to dot two or three times.", "Land and draw it in one quick stroke.", "Do all five lines."],
        tip: "If a line is wrong, do not fix it. Draw a new one next to it. Speed builds control.",
        grade: "HB",
        demo: true,
        setup: () => dotsSetup(DOTS_B),
        score: (s) => scoreConfident(s, DOTS_B),
        good: () => goodLines(DOTS_B, { speed: 520 }),
        bad: () => DOTS_B.map((x, i) => wavy(x.a, x.b, 4, { seed: i + 2, speed: 45, waves: 7 })),
    },
    {
        id: "line-hatch",
        unit: "lines",
        title: "Parallel hatching",
        why: "Hatching is a row of parallel lines. Even spacing and one steady angle make a clean tone. Uneven hatching looks messy even when the shape is right.",
        steps: ["Fill the box with parallel lines at one angle.", "Keep the gaps about the same.", "Try to draw all lines in the same direction."],
        tip: "Rotate the paper (or tilt your head) so the hatching direction is the one your hand does best.",
        grade: "HB",
        demo: true,
        setup: () => ({ guides: [rectGuide(150, 100, 300, 250)] }),
        score: (s) => scoreHatching(s, R(150, 100, 300, 250)),
        good: () => hatchLines(R(150, 100, 300, 250), 45, 12, { gapJitter: 0.12, angleJitter: 1.5, wobble: 0.6 }),
        bad: () => hatchLines(R(150, 100, 300, 250), 45, 14, { gapJitter: 1.4, angleJitter: 30, wobble: 1.5, seed: 9 }),
    },
    {
        id: "line-circles",
        unit: "lines",
        title: "Circles",
        why: "Drawing a circle in one go trains the shoulder and the eye. Go round once or twice in the air, then draw it with one stroke. A small overlap at the end is fine.",
        steps: ["Draw a circle around each dot, about 100 px across.", "Use one flowing stroke for each.", "Try to make them round, not egg-shaped."],
        tip: "Circles drawn fast and loose are better practice than slow, tidy ones.",
        grade: "HB",
        demo: true,
        setup: () => ({ guides: CIRCLE_C.map((c, i) => dotG(c, String(i + 1))) }),
        score: (s) => scoreCircles(s, 3),
        good: () => CIRCLE_C.map((c, i) => ellipseStroke(c[0], c[1], 50, 50, 0, { seed: i + 1, noise: 0.7, speed: 400 })),
        bad: () => CIRCLE_C.map((c, i) => ellipseStroke(c[0], c[1], 62, 34, 20, { seed: i + 1, noise: 4, speed: 300 })),
    },
    {
        id: "line-ellipses",
        unit: "lines",
        title: "Ellipses at any tilt",
        why: "An ellipse is a circle seen at an angle. It has a long side, a short side and a tilt. Drawing them over a guide helps you feel how the three change.",
        steps: ["Draw one ellipse on top of each blue guide.", "Match the length, the width and the tilt.", "One stroke each, with a little overlap."],
        tip: "Keep the ends of the ellipse round, not pointed. Pointed ends are the most common mistake.",
        grade: "HB",
        demo: true,
        setup: () => ({ guides: ELL_T.map((t) => ({ k: "ellipse", c: t.c, rx: t.rx, ry: t.ry, rot: t.rot }) as Guide) }),
        score: (s) => scoreEllipseTargets(s, ELL_T),
        good: () => ELL_T.map((t, i) => ellipseStroke(t.c[0], t.c[1], t.rx, t.ry, t.rot, { seed: i + 1, noise: 0.8, speed: 400 })),
        bad: () => ELL_T.map((t, i) => ellipseStroke(t.c[0] + 10, t.c[1] + 10, 55, 55, 0, { seed: i + 1, noise: 3 })),
    },
    {
        id: "line-contour",
        unit: "lines",
        title: "Contour drawing",
        why: "Contour drawing means following the outline of a shape slowly, with your eyes on the shape and your hand moving at the same time. Betty Edwards describes this as a way to slow down the part of the mind that wants to label things.",
        steps: ["Look at the pear outline on the reference.", "Trace it with your eye while the pencil follows, in one slow stroke.", "Try not to look down at your drawing."],
        tip: "Look at the edge, not the paper. A wobbly line that is in the right place is better than a smooth line that is in the wrong place.",
        grade: "2B",
        demo: true,
        setup: () => ({ guides: [{ ...outlineGuide(OUTLINES.pear) }] }),
        score: (s) => {
            const c = contourScore(contourMatch(s, [guidePath(outlineGuide(OUTLINES.pear))], 12));
            return combine([part("Covers the outline", c.coverage, "How much of the outline has a pencil line near it."), part("Stays on the outline", c.accuracy, "How close your line stays to the outline."), part("No wandering", c.stray, "Marks far from the outline.")]);
        },
        good: () => [through([...OUTLINES.pear.pts, OUTLINES.pear.pts[0]], 1.5, { speed: 150, grade: "2B" })],
        bad: () => [through([...OUTLINES.pear.pts, OUTLINES.pear.pts[0]].map((p) => [p[0] * 0.6 + 140, p[1] * 0.6 + 100] as Pt), 1.5, { speed: 150, grade: "2B" })],
    },
];

// ============ UNIT 2: value ============
const SCALE_BOXES = Array.from({ length: 9 }, (_, i) => R(24 + i * 61, 170, 56, 110));
const SCALE_ITEMS = SCALE_BOXES.map((r, i) => ({ r, v: scaleValue(i, 9) }));
const RAMP = R(60, 140, 480, 170);
const rampTarget = () => {
    const target = new Float32Array(W * H).fill(1);
    const mask = new Uint8Array(W * H);
    for (let y = RAMP.y + 3; y < RAMP.y + RAMP.h - 3; y++) for (let x = RAMP.x + 3; x < RAMP.x + RAMP.w - 3; x++) {
        target[y * W + x] = 0.95 - (0.7 * (x - RAMP.x)) / RAMP.w;
        mask[y * W + x] = 1;
    }
    return { target, mask };
};
const TECH = R(160, 100, 280, 250);
const TECH_VALUE = { hatch: 0.72, cross: 0.66, stipple: 0.7, blend: 0.72 };

export const UNIT2: Drill[] = [
    {
        id: "value-scale",
        unit: "value",
        title: "The 9-step value scale",
        why: "Value means how light or dark something is. A value scale is a row of boxes from white paper to the darkest graphite you can make. Learning to make steady steps is the base of all shading.",
        steps: ["Leave box 1 as white paper.", "Fill the other boxes, each a bit darker than the one before.", "Use a soft pencil (4B or 6B) for the darkest boxes. Use the stump to even out each box."],
        tip: "Pencil cannot reach pure black quickly. Build the dark boxes in layers, and press harder only at the end.",
        grade: "4B",
        setup: () => ({ guides: SCALE_BOXES.map((r, i) => rectGuide(r.x, r.y, r.w, r.h, String(i + 1))), refValues: valuePicture(SCALE_ITEMS) }),
        score: (_s, p) => scoreValueBoxes(p, SCALE_BOXES, SCALE_ITEMS.map((i) => i.v)),
        good: () => shadeRects(SCALE_ITEMS.slice(1)),
        bad: () => shadeRects(SCALE_ITEMS.map((i) => ({ r: i.r, v: 0.62 }))),
    },
    {
        id: "value-gradation",
        unit: "value",
        title: "Smooth gradation",
        why: "A gradation is a smooth change from light to dark with no jumps. It is how you show a curved surface. Build it in layers: draw the dark end first, then fade each pass a little shorter.",
        steps: ["Start light on the left and get darker toward the right.", "Layer your pencil so the steps are the same size.", "Blend with the stump to remove any stripes."],
        tip: "Change pressure slowly. Lifting the pencil a little between passes keeps the steps small.",
        grade: "2B",
        setup: () => ({ guides: [rectGuide(RAMP.x, RAMP.y, RAMP.w, RAMP.h)], refValues: rampTarget().target }),
        score: (_s, p) => scoreGradation(p, RAMP),
        good: () => {
            const t = rampTarget();
            return shadeToTarget(W, H, t.target, t.mask, { grade: "6B", spacing: 2, passes: 70 });
        },
        bad: () => shadeRects([{ r: RAMP, v: 0.65 }]),
    },
    {
        id: "value-hatch",
        unit: "value",
        title: "Hatching for tone",
        why: "Hatching builds tone with parallel lines. Close lines and heavier pressure make it darker. Far lines and light pressure make it lighter. Your eye blends the lines into a flat tone.",
        steps: ["Fill the box with one set of parallel lines.", "Aim for a light-mid tone (the target is shown on the reference).", "Keep the spacing even so the tone looks flat."],
        tip: "If it looks stripy, make the lines closer together, not harder.",
        grade: "2B",
        setup: () => ({ guides: [rectGuide(TECH.x, TECH.y, TECH.w, TECH.h)], refValues: valuePicture([{ r: TECH, v: TECH_VALUE.hatch }]) }),
        score: (s, p) => {
            const h = scoreHatching(s, TECH);
            if (h.parts.length < 3) return h;
            const v = scoreValueBoxes(p, [TECH], [TECH_VALUE.hatch]);
            return combine([h.parts[0], h.parts[1], v.parts[0], v.parts[2]]);
        },
        good: () => hatchLines(TECH, 40, 4.4, { gapJitter: 0.1, angleJitter: 1, p: 0.6, grade: "4B" }),
        bad: () => hatchLines(TECH, 40, 14, { gapJitter: 1.2, angleJitter: 25, p: 0.3, grade: "HB", seed: 6 }),
    },
    {
        id: "value-cross",
        unit: "value",
        title: "Cross-hatching",
        why: "Cross-hatching lays a second set of lines across the first. Each layer makes the tone deeper without pressing hard. Many pen-and-pencil artists use it to shade darker areas and to follow the direction of a form.",
        steps: ["Draw a set of parallel lines.", "Draw a second set across the first, at a different angle.", "Keep each set tidy, and leave the same gap."],
        tip: "Use a different angle for each layer. Matching angles hide the grid and make a flat tone.",
        grade: "2B",
        setup: () => ({ guides: [rectGuide(TECH.x, TECH.y, TECH.w, TECH.h)], refValues: valuePicture([{ r: TECH, v: TECH_VALUE.cross }]) }),
        score: (s, p) => {
            const c = scoreCrossHatch(s, TECH);
            if (c.parts.length < 3) return c;
            const v = scoreValueBoxes(p, [TECH], [TECH_VALUE.cross]);
            return combine([...c.parts, v.parts[0]]);
        },
        good: () => [...hatchLines(TECH, 35, 6.5, { gapJitter: 0.1, angleJitter: 1, p: 0.6, grade: "4B" }), ...hatchLines(TECH, 125, 6.5, { gapJitter: 0.1, angleJitter: 1, p: 0.6, grade: "4B", seed: 8 })],
        bad: () => hatchLines(TECH, 35, 12, { gapJitter: 0.4, angleJitter: 2, p: 0.4 }),
    },
    {
        id: "value-stipple",
        unit: "value",
        title: "Stippling",
        why: "Stippling builds tone from dots. More dots in an area make it darker. It is slow, but it is very controlled and has no direction, so it is good for soft surfaces such as skin or stone.",
        steps: ["Tap the pencil to make dots inside the box.", "Pack them closer for dark and spread them for light.", "Cover the box evenly."],
        tip: "Tap with a sharp pencil and a loose wrist. Do not drag.",
        grade: "2B",
        setup: () => ({ guides: [rectGuide(TECH.x, TECH.y, TECH.w, TECH.h)], refValues: valuePicture([{ r: TECH, v: TECH_VALUE.stipple }]) }),
        score: (s, p) => scoreStipple(s, p, TECH, TECH_VALUE.stipple),
        good: () => stipple(TECH, 2400, { p: 0.9, grade: "6B" }),
        bad: () => hatchLines(TECH, 20, 10, { p: 0.6 }),
    },
    {
        id: "value-blend",
        unit: "value",
        title: "Blending with the stump",
        why: "A blending stump is a rolled paper stick. It pushes graphite into the tooth of the paper and smooths hatching into soft, even tone. It spreads tone more than it adds, so lay down enough graphite first.",
        steps: ["Hatch the box with the pencil.", "Switch to the Stump tool and rub over it in small overlapping strokes.", "Stop when the lines have melted into a smooth tone."],
        tip: "Blend in one direction, then the other. Avoid your finger: skin oil leaves greasy marks.",
        grade: "4B",
        setup: () => ({ guides: [rectGuide(TECH.x, TECH.y, TECH.w, TECH.h)], refValues: valuePicture([{ r: TECH, v: TECH_VALUE.blend }]) }),
        score: (s, p) => scoreBlend(s, p, TECH, TECH_VALUE.blend),
        good: () => [...hatchLines(TECH, 40, 4.4, { p: 0.6, grade: "4B", gapJitter: 0.1 }), ...stumpOver(TECH, 24)],
        bad: () => hatchLines(TECH, 40, 8, { p: 0.7, grade: "4B" }),
    },
];

// ============ UNIT 3: construction and perspective ============
const BOX1 = onePointBox({ x: 180, y: 215, w: 150, h: 120 }, [370, 120], 0.45);
const BOX2 = twoPointBox([30, 190], [570, 190], { x: 300, top: 150, bot: 290 }, 170, 450);
const CUBE2 = twoPointBox([60, 180], [540, 180], { x: 330, top: 190, bot: 320 }, 215, 440);
const CYL_AXIS: [Pt, Pt] = [
    [270, 110],
    [330, 330],
];
const CYL_T: EllipseTarget[] = [
    { c: CYL_AXIS[0], rx: 80, ry: 24, rot: orient(CYL_AXIS[0], CYL_AXIS[1]) + 90 },
    { c: CYL_AXIS[1], rx: 80, ry: 34, rot: orient(CYL_AXIS[0], CYL_AXIS[1]) + 90 },
];
const strokesOf = (edges: { a: Pt; b: Pt }[], seed = 1, speed = 300): Stroke[] => edges.map((e, i) => wavy(e.a, e.b, 0.9, { seed: seed + i, speed }));

const EYE = 90;
const ROUND_C: Pt[] = [[300, 170], [300, 260], [300, 380]];
/** Ratio of short to long side for an ellipse that is `d` below the eye level, for a circle of radius `a`: the rounder, the further from eye level */
export const roundness = (d: number) => Math.min(1, d / 620);
export function scoreRounder(strokes: Stroke[], centres: Pt[]): ReturnType<typeof combine> {
    const fits = drawn(strokes)
        .filter((s) => strokeLength(s) > 90)
        .map((s) => fitEllipse(pointsOf(s)))
        .filter((e) => e.ok);
    const found = centres.map((c) => fits.filter((e) => dist([e.cx, e.cy], c) < 45).sort((a, b) => dist([a.cx, a.cy], c) - dist([b.cx, b.cy], c))[0]);
    const ok = found.filter(Boolean);
    if (ok.length < 2) return combine([part("Ellipses found", (ok.length / centres.length) * 100, "Draw a wide ellipse at each dot.")]);
    const ratios = found.map((e) => (e ? e.b / e.a : NaN));
    let ordered = 0;
    let pairs = 0;
    for (let i = 1; i < ratios.length; i++)
        if (Number.isFinite(ratios[i]) && Number.isFinite(ratios[i - 1])) {
            pairs++;
            if (ratios[i] > ratios[i - 1] + 0.04) ordered++;
        }
    const level = mean(ok.map((e) => band(orientDiff(e.angle, 0), 4, 25)));
    return combine([
        part("Rounder as they go down", pairs ? (ordered / pairs) * 100 : 0, `Short side to long side: ${ratios.map((r) => (Number.isFinite(r) ? r.toFixed(2) : "-")).join(", ")}. Each ellipse should be rounder than the one above it.`),
        part("Level ellipses", level, "Their long sides should be flat, parallel to the eye level."),
        part("Ellipses drawn", (ok.length / centres.length) * 100, `${ok.length} of ${centres.length}.`),
    ], [3, 1, 1]);
}

export const UNIT3: Drill[] = [
    {
        id: "persp-one",
        unit: "construction",
        title: "A box in one-point perspective",
        why: "In one-point perspective the front of a box faces you. Its top, bottom, left and right edges stay flat or upright. The edges going back all aim at one spot on the horizon, the vanishing point.",
        steps: ["The front square is given. The vanishing point is the dot.", "Draw the four edges that run back, from each corner toward the dot.", "Stop part-way and close the back of the box."],
        tip: "Draw each line from the corner toward the dot with a quick stroke. Aim by looking at the dot.",
        grade: "HB",
        demo: true,
        setup: () => ({
            guides: [{ k: "line", a: [0, 120], b: [600, 120], dashed: true }, dotG([370, 120], "VP"), rectGuide(180, 215, 150, 120), ...BOX1.anchors.map((a) => dotG(a.from))],
            answer: edgeGuides(BOX1.edges),
        }),
        score: (s) => combine(scoreAnchors(s, BOX1.anchors), [3, 1]),
        good: () => strokesOf(BOX1.edges.slice(0, 4)),
        bad: () => BOX1.anchors.map((a, i) => wavy(a.from, [a.from[0] + 60, a.from[1] - 45 + i], 1, { seed: i, speed: 300 })),
    },
    {
        id: "persp-two",
        unit: "construction",
        title: "A box in two-point perspective",
        why: "In two-point perspective you see a corner of the box. Its sides go back to two vanishing points on the horizon, one on each side. The tall edges stay upright.",
        steps: ["The near corner edge and both vanishing points are given.", "From the top and bottom of the near edge, draw four lines, two toward each dot.", "Add the two far upright edges."],
        tip: "Draw the upright lines last. They must be vertical. If they lean, the whole box looks like it is falling.",
        grade: "HB",
        demo: true,
        setup: () => ({
            guides: [{ k: "line", a: [0, 190], b: [600, 190], dashed: true }, dotG([30, 190], "VP1"), dotG([570, 190], "VP2"), { k: "line", a: [300, 150], b: [300, 290] }],
            answer: edgeGuides(BOX2.edges),
        }),
        score: (s) => combine([...scoreAnchors(s, BOX2.anchors), scoreVerticals(s, 2)], [3, 1, 1]),
        good: () => strokesOf(BOX2.edges.slice(0, 8)).concat(strokesOf(BOX2.edges.slice(9, 11), 40)),
        bad: () => BOX2.anchors.map((a, i) => wavy(a.from, [a.from[0] + (i % 2 ? 150 : -150), a.from[1] + (i < 2 ? 10 : -10)], 1, { seed: i })).concat([wavy([170, 160], [190, 280], 1, { seed: 3 })]),
    },
    {
        id: "persp-cyl",
        unit: "construction",
        title: "Ellipses on a cylinder",
        why: "Every circle on a cylinder is an ellipse in perspective. The short side of the ellipse lies along the cylinder's axis, the line through its centre. If the axis leans, the ellipses lean with it, always at a right angle to it.",
        steps: ["The dashed line is the cylinder's axis. The dots are the centres of the top and the bottom.", "Draw an ellipse at each dot. The short side must point along the dashed line.", "Make the lower one a little rounder."],
        tip: "Draw the ellipse through its minor axis: imagine a stick through the middle, along the axis, and swing the ellipse around it.",
        grade: "HB",
        demo: true,
        setup: () => ({ guides: [{ k: "line", a: CYL_AXIS[0], b: CYL_AXIS[1], dashed: true }, dotG(CYL_AXIS[0]), dotG(CYL_AXIS[1])] }),
        score: (s) => scoreEllipseTargets(s, CYL_T),
        good: () => CYL_T.map((t, i) => ellipseStroke(t.c[0], t.c[1], t.rx, t.ry, t.rot, { seed: i + 1, speed: 400 })).concat([wavy([190, 118], [250, 336], 0.8, { seed: 5 }), wavy([350, 118], [410, 336], 0.8, { seed: 6 })]),
        bad: () => CYL_T.map((t, i) => ellipseStroke(t.c[0], t.c[1], t.rx, 60, 20, { seed: i + 1 })),
    },
    {
        id: "persp-rounder",
        unit: "construction",
        title: "Rounder away from the eye level",
        why: "An ellipse that is at your eye level looks like a flat line. The further above or below eye level it sits, the rounder it opens. Stacked rings on a tall object therefore get rounder as you go down.",
        steps: ["The dashed line is your eye level at the top.", "Draw a wide, level ellipse at each dot.", "Open each ellipse a little more than the one above."],
        tip: "All ellipses of one object share the same long-side direction. Only the width changes.",
        grade: "HB",
        demo: true,
        setup: () => ({ guides: [{ k: "line", a: [0, EYE], b: [600, EYE], dashed: true }, { k: "text", p: [10, EYE - 8], text: "eye level" }, ...ROUND_C.map((c) => dotG(c))] }),
        score: (s) => scoreRounder(s, ROUND_C),
        good: () => ROUND_C.map((c, i) => ellipseStroke(c[0], c[1], 90, 90 * roundness(c[1] - EYE), 0, { seed: i + 1, speed: 400 })),
        bad: () => ROUND_C.map((c, i) => ellipseStroke(c[0], c[1], 90, 90 * (0.5 - i * 0.12), 0, { seed: i + 1, speed: 400 })),
    },
    {
        id: "persp-cube",
        unit: "construction",
        title: "A cube seen from a new angle",
        why: "Turn the cube and the picture changes: one side gets wider, the other narrower, and the near edge moves along the horizon. The rules stay the same. Edges that are parallel in real life meet at a vanishing point.",
        steps: ["The near edge and the two vanishing points are given.", "Draw the four lines going back, then the far upright edges.", "Compare with the construction overlay."],
        tip: "Cubes look wrong when both vanishing points are too close. Keep them far apart.",
        grade: "HB",
        demo: true,
        setup: () => ({
            guides: [{ k: "line", a: [0, 180], b: [600, 180], dashed: true }, dotG([60, 180], "VP1"), dotG([540, 180], "VP2"), { k: "line", a: [330, 190], b: [330, 320] }],
            answer: edgeGuides(CUBE2.edges),
        }),
        score: (s) => combine([...scoreAnchors(s, CUBE2.anchors), scoreVerticals(s, 2)], [3, 1, 1]),
        good: () => strokesOf(CUBE2.edges.slice(0, 8)).concat(strokesOf(CUBE2.edges.slice(9, 11), 40)),
        bad: () => CUBE2.anchors.map((a, i) => wavy(a.from, [a.from[0] + (i % 2 ? 120 : -120), a.from[1] + 40], 1, { seed: i })),
    },
    {
        id: "persp-mug",
        unit: "construction",
        title: "From a cylinder to a mug",
        why: "Complex objects start as simple forms. A mug is a cylinder: two ellipses joined by two upright sides. Build the cylinder first, then add the handle and the details on top.",
        steps: ["Draw the top ellipse and the bottom ellipse at the dots.", "Join them with two straight upright sides.", "Add a handle if you like."],
        tip: "The bottom ellipse is a little rounder than the top. Its lowest edge is the bottom of the mug, so the sides end on it.",
        grade: "2B",
        demo: true,
        setup: () => ({ guides: [{ k: "line", a: [300, 100], b: [300, 350], dashed: true }, dotG([300, 120]), dotG([300, 330]), { k: "line", a: [220, 120], b: [220, 130], dashed: true }] }),
        score: (s) => {
            const e = scoreEllipseTargets(s, [{ c: [300, 120], rx: 80, ry: 24, rot: 0 }, { c: [300, 330], rx: 80, ry: 30, rot: 0 }]);
            return combine([...e.parts, scoreVerticals(s, 2, 5)]);
        },
        good: () => [ellipseStroke(300, 120, 80, 24, 0, { seed: 1 }), ellipseStroke(300, 330, 80, 30, 0, { seed: 2 }), wavy([220, 120], [220, 330], 0.8, { seed: 3 }), wavy([380, 120], [380, 330], 0.8, { seed: 4 }), through(ellipsePoints(410, 215, 40, 55, 0, 24, -80, 160), 1)],
        bad: () => [ellipseStroke(300, 120, 50, 50, 25, { seed: 1 }), ellipseStroke(300, 330, 50, 60, 0, { seed: 2 }), wavy([220, 120], [260, 330], 1, { seed: 3 })],
    },
];

export const UNITS_A = [...UNIT1, ...UNIT2, ...UNIT3];
export { xy, mk };
