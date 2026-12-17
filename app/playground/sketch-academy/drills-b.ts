// Sketch Academy: drills, part 2. Units 4 to 8: form shading, proportion, gesture and figure, textures, composition.

import { dist, mean, mk, orient, band, bandUp, straight, type Pt } from "./geom";
import type { Grade, Stroke } from "./paper";
import { contourMatch, contourScore, GRID_SHAPE, guidePath, lineOfAction, loomis, loomisGuides, mannequinGuides, poseDraw, poseGuides, type Guide } from "./refs";
import { DRAPE_BOX, renderDrapery, type Light, type ShapeName } from "./render3d";
import { combine, edgeProfile, part, scoreAgainstRender, scoreBands, scoreClean, scoreCloth, scoreFocalContrast, scoreFur, scoreGesture, scoreLoomis, scoreNegative, scoreRatio, scoreThirds, scoreThumbnails, scoreWood, THIRDS, type Band, type Rect } from "./score";
import { shadeToTarget } from "./shade";
import { through, wavy } from "./strokes";
import { dotG, H, rectGuide, renderCached, shadeRender, W, type Drill } from "./drill-types";
import { shadeRects, valuePicture } from "./drills-a";

const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

// ============ UNIT 4: form shading ============
function litDrill(o: { id: string; title: string; why: string; steps: string[]; tip: string; scene: ShapeName; light: Light; grade?: Grade }): Drill {
    return {
        id: o.id,
        unit: "form",
        title: o.title,
        why: o.why,
        steps: o.steps,
        tip: o.tip,
        grade: o.grade ?? "4B",
        light: o.light,
        scene: o.scene,
        setup: (c) => ({ guides: [], refValues: renderCached(o.scene, c.light).value }),
        score: (_s, p, c) => {
            const r = renderCached(o.scene, c.light);
            const base = scoreAgainstRender(p, r);
            return combine([...base.parts, scoreClean(p, r)], [3, 3, 2, 1]);
        },
        good: (c) => shadeRender(renderCached(o.scene, c.light)),
        bad: (c) => shadeRender(renderCached(o.scene, { az: 180 - c.light.az, el: c.light.el }), { passes: 20 }),
    };
}

export const UNIT_SPHERE5: Drill = litDrill({
    id: "value-sphere",
    title: "Five elements of light on a sphere",
    why: "Art schools teach five zones on a lit ball. They are the highlight, the light, the core shadow, reflected light and the cast shadow. The core shadow is the darkest band, just past the terminator where the light turns away. Reflected light is a little light bouncing up from the table, so the shadow edge is not black.",
    steps: ["Look at the reference sphere. Find the five zones.", "Leave the highlight white. Make the core shadow the darkest part of the ball.", "Keep the reflected light lighter than the core shadow. Add the cast shadow on the table."],
    tip: "Squint at the reference. It blurs small details and shows you the big value shapes.",
    scene: "sphere",
    light: { az: 15, el: 45 },
});
// the unit field of the five-elements drill is "value"
UNIT_SPHERE5.unit = "value";

const EDGE_BOXES = [R(30, 120, 170, 200), R(215, 120, 170, 200), R(400, 120, 170, 200)];
const DARK_V = 0.4;
const rampBox = (r: Rect, half: "full" | "top" | "bottom", kind: "hard" | "soft" | "lost"): { target: Float32Array; mask: Uint8Array } => {
    const target = new Float32Array(W * H).fill(1);
    const mask = new Uint8Array(W * H);
    const mid = r.x + r.w / 2;
    for (let y = r.y + 3; y < r.y + r.h - 3; y++)
        for (let x = r.x + 3; x < r.x + r.w - 3; x++) {
            const lower = y >= r.y + r.h / 2;
            const k = kind === "lost" && lower ? "lostRamp" : kind === "soft" ? "soft" : "hard";
            let v = 1;
            if (k === "hard") v = x >= mid ? DARK_V : 1;
            else if (k === "soft") v = 1 - (1 - DARK_V) * Math.min(1, Math.max(0, (x - (mid - 22)) / 44));
            else v = 1 - (1 - DARK_V) * Math.min(1, Math.max(0, (x - (mid - 55)) / 45));
            target[y * W + x] = v;
            mask[y * W + x] = v < 0.97 ? 1 : 0;
        }
    void half;
    return { target, mask };
};
const edgesStrokes = (kinds: ("hard" | "soft" | "lost")[]): Stroke[] =>
    kinds.flatMap((k, i) => {
        const t = rampBox(EDGE_BOXES[i], "full", k);
        return shadeToTarget(W, H, t.target, t.mask, { grade: "6B", spacing: 2, angle: 90, passes: 50 });
    });
const stripDiff = (p: Parameters<typeof edgeProfile>[0], r: Rect, y0: number, y1: number) => {
    const mid = r.x + r.w / 2;
    return Math.abs(p.meanValue(mid - 25, y0, mid - 5, y1) - p.meanValue(mid + 5, y0, mid + 25, y1));
};

export const UNIT4: Drill[] = [
    litDrill({
        id: "form-sphere",
        title: "Shade a sphere with a moving light",
        why: "Move the light, then shade the ball to match. The side facing the light is bright and the side turned away is dark. The edge between them (the terminator) is a soft curve that turns with the light.",
        steps: ["Move the light with the sliders on the reference.", "Find the highlight, the terminator and the core shadow.", "Shade the ball and its cast shadow to match."],
        tip: "The cast shadow always points away from the light. If the light is high, the shadow is short.",
        scene: "sphere",
        light: { az: 35, el: 38 },
    }),
    litDrill({
        id: "form-cube",
        title: "Shade a cube",
        why: "A cube has flat sides, so each side has one steady value, not a gradation. The side that faces the light most is lightest, the top often next, and the side turned away is darkest. The edges between the sides are sharp.",
        steps: ["Move the light and look at the three sides.", "Shade each side with one flat value. Keep the edges sharp.", "Add the cast shadow, with a hard edge."],
        tip: "Use hatching in one direction on each side. A different direction for each side makes the form clear.",
        scene: "cube",
        light: { az: 30, el: 45 },
    }),
    litDrill({
        id: "form-cylinder",
        title: "Shade a cylinder",
        why: "A cylinder is curved across and straight along its length. It has a gradation across the width, with its own highlight, core shadow and reflected light, like a sphere stretched. The top is flat and has one flat value.",
        steps: ["Move the light and look at the stripes of light across the cylinder.", "Shade them as long strokes along its length.", "Add the cast shadow."],
        tip: "Shade in the direction of the form. Strokes that go around or along the cylinder help the eye read its shape.",
        scene: "cylinder",
        light: { az: 25, el: 42 },
    }),
    litDrill({
        id: "form-egg",
        title: "Shade an egg",
        why: "An egg is a sphere that is longer in one direction, with a gentler curve on top. The same five zones apply. The longer form means the core shadow band is longer too.",
        steps: ["Look for the terminator, where the light turns away.", "Shade the egg from dark core to light.", "Keep the highlight clean, and add the shadow."],
        tip: "Leave the paper bare for the highlight. It is easier than lifting graphite later.",
        scene: "egg",
        light: { az: 60, el: 35 },
    }),
    {
        id: "form-edges",
        unit: "form",
        title: "Hard, soft and lost edges",
        why: "Not all edges should be sharp. A hard edge pulls the eye. A soft edge is blurred and feels round or far away. A lost edge disappears into the background, so the viewer fills it in. Mixing the three makes a drawing feel natural.",
        steps: ["Each box has a dark right half. In box 1 make the edge hard and crisp.", "In box 2 make it soft: blend it into a gentle fade over about 30 pixels.", "In box 3 keep the top edge sharp but lose it in the bottom half, where the dark side blends into the paper."],
        tip: "Blend soft edges with the stump. For a lost edge, bring the dark tone across the edge until the two sides match.",
        grade: "4B",
        setup: () => ({
            guides: EDGE_BOXES.flatMap((r, i) => [rectGuide(r.x, r.y, r.w, r.h, ["1 hard", "2 soft", "3 lost below"][i]), { k: "line", a: [r.x + r.w / 2, r.y], b: [r.x + r.w / 2, r.y + r.h], dashed: true } as Guide]),
        }),
        score: (_s, p) => {
            const [a, b, c] = EDGE_BOXES;
            const e1 = edgeProfile(p, a, a.y + 10, a.y + a.h - 10);
            const e2 = edgeProfile(p, b, b.y + 10, b.y + b.h - 10);
            const e3top = edgeProfile(p, c, c.y + 10, c.y + c.h / 2 - 10);
            const lost = stripDiff(p, c, c.y + c.h / 2 + 15, c.y + c.h - 10);
            const hard = e1.contrast < 0.15 ? 0 : (band(e1.width, 4, 12) + bandUp(e1.contrast, 0.1, 0.3)) / 2;
            const soft = e2.contrast < 0.15 ? 0 : (e2.width < 14 ? bandUp(e2.width, 3, 14) : band(e2.width, 40, 100) ) * 0.7 + bandUp(e2.contrast, 0.1, 0.3) * 0.3;
            const found = e3top.contrast < 0.15 ? 0 : band(e3top.width, 5, 14);
            const lostScore = e3top.contrast < 0.15 ? 0 : band(lost, 0.05, 0.22);
            return combine([
                part("Hard edge (box 1)", hard, e1.contrast < 0.15 ? "Shade the right half of box 1." : `The edge takes about ${e1.width} px to change from light to dark. Aim for under 5.`),
                part("Soft edge (box 2)", soft, e2.contrast < 0.15 ? "Shade the right half of box 2." : `The edge takes about ${e2.width} px. A soft edge is roughly 14 to 40 px.`),
                part("Found edge (box 3, top)", found, "The top half should keep a crisp edge."),
                part("Lost edge (box 3, bottom)", lostScore, "In the bottom half the tone on both sides of the dashed line should match."),
            ]);
        },
        good: () => edgesStrokes(["hard", "soft", "lost"]),
        bad: () => edgesStrokes(["soft", "soft", "soft"]),
    },
];

// ============ UNIT 5: proportion and measuring ============
const REF_LEN = 140;
const ANGLES = [25, 70, 125];
const ANGLE_DOTS: Pt[] = [[100, 330], [300, 330], [500, 330]];
const dirOf = (a: number): Pt => [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
const SOLIDS = [R(140, 90, 330, 36), R(140, 126, 36, 210), R(300, 126, 36, 210), R(434, 126, 36, 210)];
const HOLLOWS = [R(176, 126, 124, 210), R(336, 126, 98, 210)];
const GRID_CELL = 100;
const gridGuides = (): Guide[] => {
    const g: Guide[] = [];
    for (let x = 0; x <= W; x += GRID_CELL) g.push({ k: "line", a: [x, 25], b: [x, 425], dashed: true });
    for (let y = 25; y <= 425; y += GRID_CELL) g.push({ k: "line", a: [0, y], b: [W, y], dashed: true });
    return g;
};

export const UNIT5: Drill[] = [
    {
        id: "prop-ratio",
        unit: "proportion",
        title: "Comparing lengths",
        why: "Measuring by eye means comparing one length with another. Pick one length as your unit, then ask: how many of these fit in that one? This is called comparative measurement, and it is the main skill of drawing from life.",
        steps: ["Line A on the left is your unit.", "From dot 1 draw a line 1.5 times as long as A.", "From dot 2 draw a line half as long as A. Keep both parallel to A."],
        tip: "Mark A's length with your thumb on the pencil, then step it along. Check with the screen ruler only afterwards.",
        grade: "HB",
        demo: true,
        setup: () => ({ guides: [{ k: "line", a: [80, 90], b: [80 + REF_LEN, 90] }, { k: "text", p: [80, 78], text: "A" }, dotG([80, 200], "1.5 × A"), dotG([80, 330], "0.5 × A")] }),
        score: (s) => {
            const a = scoreRatio(s.filter((x) => x.pts[0].y < 270), [80, 200], 0, REF_LEN, 1.5);
            const b = scoreRatio(s.filter((x) => x.pts[0].y >= 270), [80, 330], 0, REF_LEN, 0.5);
            return combine([{ ...a[0], label: "Length 1.5 ×" }, { ...b[0], label: "Length 0.5 ×" }, { ...a[1], label: "Parallel (1)" }, { ...b[1], label: "Parallel (2)" }]);
        },
        good: () => [straight([80, 200], [290, 201], { speed: 300 }), straight([80, 330], [150, 330], { speed: 300 })],
        bad: () => [straight([80, 200], [220, 200], { speed: 300 }), straight([80, 330], [250, 380], { speed: 300 })],
    },
    {
        id: "prop-angle",
        unit: "proportion",
        title: "Judging angles",
        why: "Angles are the second thing to measure by eye. Hold a pencil at arm's length, tilt it to match the line, and compare it with the vertical or horizontal. Then copy the angle.",
        steps: ["The reference shows three slanted lines.", "Draw a line through each dot with the same slant.", "Make each line about 140 px long."],
        tip: "Compare each line with the horizontal. Is it closer to flat, to a 45° slant, or to upright?",
        grade: "HB",
        demo: true,
        setup: () => ({
            guides: ANGLE_DOTS.map((d, i) => dotG(d, String(i + 1))),
            refGuides: ANGLE_DOTS.map((d, i) => ({ k: "line", a: [d[0] - dirOf(ANGLES[i])[0] * 70, d[1] - dirOf(ANGLES[i])[1] * 70], b: [d[0] + dirOf(ANGLES[i])[0] * 70, d[1] + dirOf(ANGLES[i])[1] * 70] }) as Guide),
        }),
        score: (s) => {
            const errs = ANGLE_DOTS.map((d, i) => {
                const near = s.filter((x) => x.tool === "pencil" && x.pts.length > 1 && dist([x.pts[0].x, x.pts[0].y], d) < 90);
                if (!near.length) return null;
                const x = near[near.length - 1];
                const a: Pt = [x.pts[0].x, x.pts[0].y];
                const b: Pt = [x.pts[x.pts.length - 1].x, x.pts[x.pts.length - 1].y];
                if (dist(a, b) < 60) return null;
                const diff = Math.abs(orient(a, b) - ANGLES[i]);
                return Math.min(diff, 180 - diff);
            });
            const done = errs.filter((e): e is number => e !== null);
            return combine([part("Angles match", done.length ? (mean(done.map((e) => band(e, 3, 20))) * done.length) / 3 : 0, done.length ? `Your angles are ${mean(done).toFixed(1)}° off on average.` : "Draw a line through each dot."), part("Lines drawn", (done.length / 3) * 100, `${done.length} of 3.`)]);
        },
        good: () => ANGLE_DOTS.map((d, i) => straight([d[0] - dirOf(ANGLES[i] + 1)[0] * 70, d[1] - dirOf(ANGLES[i] + 1)[1] * 70], [d[0] + dirOf(ANGLES[i] + 1)[0] * 70, d[1] + dirOf(ANGLES[i] + 1)[1] * 70])),
        bad: () => ANGLE_DOTS.map((d) => straight([d[0] - 50, d[1] - 50], [d[0] + 50, d[1] + 50])),
    },
    {
        id: "prop-negative",
        unit: "proportion",
        title: "Negative space",
        why: "Negative space is the empty shape around and between things. Drawing the gaps instead of the object helps you see true shapes, because the gaps do not have names, so your mind does not replace them with symbols. This is a core exercise from Betty Edwards' book.",
        steps: ["The reference is a simple bench. The gaps between its legs are the negative space.", "Shade only the gaps.", "Leave the bench itself white."],
        tip: "If you can see the gaps as plain shapes, the bench is drawn for free.",
        grade: "2B",
        setup: () => ({
            guides: [...SOLIDS, ...HOLLOWS].map((r) => rectGuide(r.x, r.y, r.w, r.h)),
            refValues: valuePicture([...SOLIDS.map((r) => ({ r, v: 0.75 })), ...HOLLOWS.map((r) => ({ r, v: 0.3 }))]),
        }),
        score: (_s, p) => scoreNegative(p, HOLLOWS, SOLIDS.slice(1), 0.45),
        good: () => shadeRects(HOLLOWS.map((r) => ({ r, v: 0.45 })), { inset: 5 }),
        bad: () => shadeRects(SOLIDS.map((r) => ({ r, v: 0.45 })), { inset: 5 }),
    },
    {
        id: "prop-grid",
        unit: "proportion",
        title: "The grid method",
        why: "To copy a picture accurately, draw a grid over it and an equal grid on your paper. Then you only draw what is in one box at a time. Where does the line enter the box? Where does it leave? Many artists have used grids since the Renaissance.",
        steps: ["The reference shows the shape with a grid.", "Your paper has the same grid, in the same place.", "Copy the shape box by box."],
        tip: "Look at where the line crosses each box edge first. Then connect the points.",
        grade: "HB",
        demo: true,
        setup: () => ({ guides: gridGuides(), refGuides: [...gridGuides(), { k: "poly", pts: GRID_SHAPE }] }),
        score: (s) => {
            const c = contourScore(contourMatch(s, [GRID_SHAPE], 14));
            return combine([part("Covers the shape", c.coverage, "How much of the outline has a line near it."), part("Stays on the outline", c.accuracy, "How close your lines stay to it."), part("No wandering", c.stray, "Marks far from the outline.")]);
        },
        good: () => [through(GRID_SHAPE, 1.5, { speed: 200 })],
        bad: () => [through(GRID_SHAPE.map((p) => [p[0] * 0.55 + 250, p[1] * 0.6 + 60] as Pt), 1.5, { speed: 200 })],
    },
];

// ============ UNIT 6: gesture and figure ============
const gestureGood = (pose: string): Stroke[] => {
    const d = poseDraw(pose);
    const loa = lineOfAction(pose);
    if (!d || loa === null) return [];
    const j = d.joints;
    const feet: Pt = [(j.ankleFar[0] + j.ankleNear[0]) / 2, (j.ankleFar[1] + j.ankleNear[1]) / 2];
    const main = straight(feet, j.head, { speed: 600 });
    const limbs = d.lines.slice(2).map(([a, b]) => straight(a, b, { speed: 600 }));
    return [main, ...limbs];
};
const gestureBad = (pose: string): Stroke[] => {
    const loa = lineOfAction(pose) ?? 0;
    const a = ((loa + 70) * Math.PI) / 180;
    return [straight([300 - Math.cos(a) * 120, 225 - Math.sin(a) * 120], [300 + Math.cos(a) * 120, 225 + Math.sin(a) * 120], { speed: 600 })];
};
function gestureDrill(id: string, title: string, seconds: number, poses: string[], why: string): Drill {
    return {
        id,
        unit: "figure",
        title,
        why,
        steps: ["Press Start. A pose appears on the reference and the clock runs.", "Draw one long line first: the line of action, from the feet up through the body to the head.", "Then add the arms and legs quickly. Do not draw details."],
        tip: "This is not scored for beauty. The score only checks the lean of your first long line, the size of the drawing and the time.",
        grade: "2B",
        seconds,
        poses,
        setup: (c) => ({ guides: [], refGuides: poseGuides(c.pose) }),
        score: (s, _p, c) => {
            const pts = s.flatMap((x) => x.pts);
            const used = pts.length ? (Math.max(...pts.map((p) => p.t)) - Math.min(...pts.map((p) => p.t))) / 1000 : 0;
            return scoreGesture(s, lineOfAction(c.pose) ?? 90, seconds, used);
        },
        good: (c) => gestureGood(c.pose),
        bad: (c) => gestureBad(c.pose),
    };
}
const LOOMIS = { cx: 300, cy: 215, R: 95 };
const LM = loomis(LOOMIS.cx, LOOMIS.cy, LOOMIS.R);

export const UNIT6: Drill[] = [
    gestureDrill("gest-30", "30-second gestures", 30, ["run", "throw", "kick", "jump", "dance1", "bow"], "A gesture drawing captures the energy of a pose in seconds. Start with the line of action: the main curve or lean that runs through the whole body. A strong line of action gives a figure life before any detail exists."),
    gestureDrill("gest-60", "1-minute gestures", 60, ["walk", "catch", "stretch", "skate", "hero"], "With one minute you can add the rhythm: the tilt of the shoulders against the tilt of the hips, and the direction each limb takes. Keep your lines big and loose."),
    gestureDrill("gest-120", "2-minute gestures", 120, ["warrior", "karate", "sit", "lookup"], "Two minutes is enough to simplify the body into a few shapes: a ball for the head, a box for the chest, tubes for the limbs. Still, start with the line of action."),
    {
        id: "fig-mannequin",
        unit: "figure",
        title: "The mannequin",
        why: "Artists build figures from simple solids: a ball for the head, a box for the chest, and cylinders for the arms and legs. This mannequin keeps proportions and direction clear, and you can add the detail later.",
        steps: ["Look at the mannequin on the reference. It is also drawn faintly on your paper.", "Trace the head, the chest box and the limbs with clean lines.", "Draw the cylinders as if you can see through them."],
        tip: "Draw through the forms. Show the back lines lightly too: it helps the forms feel solid.",
        grade: "2B",
        demo: true,
        setup: () => ({ guides: mannequinGuides("walk"), refGuides: [...mannequinGuides("walk"), ...poseGuides("walk")] }),
        score: (s) => {
            const paths = mannequinGuides("walk").map(guidePath);
            const c = contourScore(contourMatch(s, paths, 12));
            return combine([part("Covers the forms", c.coverage, "How much of the mannequin has a line near it."), part("Stays on the forms", c.accuracy, "How close your lines stay to it."), part("No wandering", c.stray, "Marks far from the forms.")]);
        },
        good: () => mannequinGuides("walk").map((g) => through(guidePath(g), 1.2, { speed: 250 })),
        bad: () => mannequinGuides("walk").map((g) => through(guidePath(g).map((p) => [p[0] + 38, p[1] - 30] as Pt), 1.2, { speed: 250 })),
    },
    {
        id: "fig-loomis",
        unit: "figure",
        title: "The Loomis head",
        why: "In the Loomis method (from Andrew Loomis), the head starts as a ball. Slice off the sides to make the flat side planes. The face then divides into thirds: hairline to brow, brow to the base of the nose, and nose to chin. The brow line runs across the middle of the ball. The eyes sit about halfway between the top of the skull and the chin.",
        steps: ["The ball is given. Draw a centre line down the middle of the face.", "Draw four straight lines across: hairline, brow (across the middle of the ball), nose, and chin. Keep the gaps equal.", "Use the overlay to compare."],
        tip: "The chin line is below the ball. The skull is a ball plus a jaw, so the head is a bit taller than it is round.",
        grade: "HB",
        demo: true,
        setup: () => ({
            guides: [{ k: "ellipse", c: [LOOMIS.cx, LOOMIS.cy], rx: LOOMIS.R, ry: LOOMIS.R }, dotG([LOOMIS.cx, LOOMIS.cy])],
            answer: loomisGuides(LOOMIS.cx, LOOMIS.cy, LOOMIS.R),
        }),
        score: (s) => scoreLoomis(s, LOOMIS.cx, LOOMIS.cy, LOOMIS.R, LM),
        good: () => [LM.hairline, LM.brow, LM.nose, LM.chin].map((y, i) => wavy([LOOMIS.cx - 76, y], [LOOMIS.cx + 76, y], 0.8, { seed: i + 1 })).concat([wavy([LOOMIS.cx, LM.top - 8], [LOOMIS.cx, LM.chin + 8], 0.8, { seed: 9 })]),
        bad: () => [-0.5, 0.0, 0.5, 0.95].map((f, i) => wavy([LOOMIS.cx - 76, LOOMIS.cy + f * LOOMIS.R * 0.4 - 30], [LOOMIS.cx + 76, LOOMIS.cy + f * LOOMIS.R * 0.4 - 30], 0.8, { seed: i + 1 })),
    },
];

// ============ UNIT 7: textures ============
const WOOD = R(60, 110, 480, 230);
const FUR_C: Pt = [300, 230];
const FUR_R = R(110, 70, 380, 320);
const METAL = R(200, 100, 200, 260);
const METAL_BANDS: Band[] = [
    { x0: 200, x1: 214, v: 0.3 },
    { x0: 214, x1: 244, v: 0.9 },
    { x0: 244, x1: 262, v: 0.25 },
    { x0: 262, x1: 302, v: 0.97 },
    { x0: 302, x1: 332, v: 0.55 },
    { x0: 332, x1: 352, v: 0.25 },
    { x0: 352, x1: 382, v: 0.7 },
    { x0: 382, x1: 400, v: 0.3 },
];
const GLASS = R(220, 90, 160, 280);
const GLASS_BANDS: Band[] = [
    { x0: 220, x1: 232, v: 0.3 },
    { x0: 232, x1: 256, v: 0.82 },
    { x0: 256, x1: 270, v: 1 },
    { x0: 270, x1: 320, v: 0.7 },
    { x0: 320, x1: 342, v: 0.45 },
    { x0: 342, x1: 354, v: 0.95 },
    { x0: 354, x1: 368, v: 0.5 },
    { x0: 368, x1: 380, v: 0.28 },
];
const bandItems = (box: Rect, bands: Band[]) => bands.map((b) => ({ r: R(b.x0, box.y, b.x1 - b.x0, box.h), v: b.v }));
const DRAPE_LIGHT: Light = { az: 20, el: 45 };
const CLOTH_RECT = R(DRAPE_BOX.x0, DRAPE_BOX.y0, DRAPE_BOX.x1 - DRAPE_BOX.x0, DRAPE_BOX.y1 - DRAPE_BOX.y0);
const clothRef = (() => {
    let c: Float32Array | null = null;
    return () => (c ??= renderDrapery(DRAPE_LIGHT));
})();

function woodStrokes(ok: boolean): Stroke[] {
    const out: Stroke[] = [];
    const gaps = [16, 24, 13, 30, 18, 26, 14, 28, 20, 15, 25];
    let y = WOOD.y + 12;
    for (let i = 0; i < gaps.length && y < WOOD.y + WOOD.h - 8; i++) {
        if (ok) out.push(wavy([WOOD.x + 8, y], [WOOD.x + WOOD.w - 8, y + (i % 3) * 2], 3, { seed: i + 1, waves: 1.3, speed: 400, p: 0.6, grade: "2B" }));
        else out.push(wavy([WOOD.x + 20 + i * 38, WOOD.y + 8], [WOOD.x + 24 + i * 38, WOOD.y + WOOD.h - 8], 3, { seed: i + 1, waves: 1.3, speed: 400, p: 0.6, grade: "2B" }));
        y += gaps[i];
    }
    return out;
}
function furStrokes(ok: boolean): Stroke[] {
    const out: Stroke[] = [];
    for (let i = 0; i < 110; i++) {
        const a = (i * 2.399963) % (Math.PI * 2);
        const r = 25 + ((i * 37) % 95);
        const len = 14 + ((i * 53) % 30);
        const dir = ok ? a : a + Math.PI / 2 + ((i % 5) - 2) * 0.3;
        const p0: Pt = [FUR_C[0] + Math.cos(a) * r * 1.3, FUR_C[1] + Math.sin(a) * r];
        const p1: Pt = [p0[0] + Math.cos(dir) * len, p0[1] + Math.sin(dir) * len];
        out.push(mk([p0, [(p0[0] + p1[0]) / 2 + 0.6, (p0[1] + p1[1]) / 2 - 0.6], p1], { speed: 300, p: 0.5, grade: "2B" }));
    }
    return out;
}
const smoothBands = (box: Rect): { target: Float32Array; mask: Uint8Array } => {
    const target = new Float32Array(W * H).fill(1);
    const mask = new Uint8Array(W * H);
    for (let y = box.y + 3; y < box.y + box.h - 3; y++)
        for (let x = box.x + 3; x < box.x + box.w - 3; x++) {
            const t = (x - box.x) / box.w;
            target[y * W + x] = 0.85 - 0.5 * Math.sin(t * Math.PI);
            mask[y * W + x] = 1;
        }
    return { target, mask };
};

export const UNIT7: Drill[] = [
    {
        id: "tex-wood",
        unit: "textures",
        title: "Wood grain",
        why: "Wood grain is a set of long flowing lines that follow the length of the board, bunching together in some places and spreading in others. Do not make the lines evenly spaced or perfectly straight.",
        steps: ["Draw long, slightly wavy lines along the board.", "Space them unevenly: close in some places, wide in others.", "Keep your pressure light. Add a few darker lines for variety."],
        tip: "Draw one line at a time, with a fast, light pull. Let the pencil wander a little.",
        grade: "2B",
        demo: true,
        setup: () => ({ guides: [rectGuide(WOOD.x, WOOD.y, WOOD.w, WOOD.h)] }),
        score: (s, p) => scoreWood(s, p, WOOD),
        good: () => woodStrokes(true),
        bad: () => woodStrokes(false),
    },
    {
        id: "tex-fur",
        unit: "textures",
        title: "Fur",
        why: "Fur is drawn with many short, quick strokes that all follow the direction the hair grows. The hairs flow away from a point and curve a little. Vary the lengths so it looks soft and not like a brush.",
        steps: ["The dot is where the fur grows from, like a nose.", "Draw many short flicks that point away from the dot.", "Mix short and long strokes. Aim for 60 or more."],
        tip: "Flick the pencil off the paper at the end of each stroke so each hair has a thin tip.",
        grade: "2B",
        demo: true,
        setup: () => ({ guides: [dotG(FUR_C, "start")] }),
        score: (s) => scoreFur(s, FUR_C, FUR_R),
        good: () => furStrokes(true),
        bad: () => furStrokes(false),
    },
    {
        id: "tex-metal",
        unit: "textures",
        title: "Metal",
        why: "Shiny metal is high contrast. Dark and light bands sit right next to each other, with sharp edges, because the surface is a mirror that reflects the room. Compare this with a matte surface, which has smooth, soft gradations.",
        steps: ["The reference is a shiny metal cylinder.", "Fill each band with its value.", "Keep the edges between the bands sharp. Do not blend them."],
        tip: "Squint to see the bands as flat shapes. Draw each shape's edge with a firm, clean line.",
        grade: "4B",
        setup: () => ({ guides: METAL_BANDS.map((b) => ({ k: "line", a: [b.x0, METAL.y], b: [b.x0, METAL.y + 12], dashed: false }) as Guide).concat([rectGuide(METAL.x, METAL.y, METAL.w, METAL.h)]), refValues: valuePicture(bandItems(METAL, METAL_BANDS)) }),
        score: (_s, p) => scoreBands(p, METAL, METAL_BANDS, true),
        good: () => shadeRects(bandItems(METAL, METAL_BANDS).filter((b) => b.v < 0.95), { inset: 0, angle: 90, passes: 60, blend: false }),
        bad: () => {
            const t = smoothBands(METAL);
            return shadeToTarget(W, H, t.target, t.mask, { grade: "6B", spacing: 2, angle: 90, passes: 30 });
        },
    },
    {
        id: "tex-glass",
        unit: "textures",
        title: "Glass",
        why: "Glass is mostly clear, so you draw what you see through it and what it reflects. Dark edges show where the glass is thick. Bright highlights are clean paper, with soft mid tones between. Keep the highlights crisp and the dark edges thin.",
        steps: ["The reference is a glass tumbler seen from the side.", "Shade the darks first. Leave the highlight stripes as white paper.", "Keep the edges of the highlights crisp."],
        tip: "Highlights are made by what you do not draw. Plan them first.",
        grade: "4B",
        setup: () => ({ guides: [rectGuide(GLASS.x, GLASS.y, GLASS.w, GLASS.h)], refValues: valuePicture(bandItems(GLASS, GLASS_BANDS)) }),
        score: (_s, p) => scoreBands(p, GLASS, GLASS_BANDS, true),
        good: () => shadeRects(bandItems(GLASS, GLASS_BANDS).filter((b) => b.v < 0.97), { inset: 0, angle: 90, passes: 60, blend: false }),
        bad: () => shadeRects([{ r: GLASS, v: 0.65 }], { passes: 20 }),
    },
    {
        id: "tex-fabric",
        unit: "textures",
        title: "Fabric folds",
        why: "Cloth folds are ridges and valleys. The ridges catch the light and the valleys fall into shadow. Draw the pattern of light and dark across the folds first, and the cloth appears. Fold lines are long, and they taper where the cloth is tight.",
        steps: ["Look at the reference. Find the main dark valleys.", "Shade the valleys first, then the soft sides of the ridges.", "Leave the tops of the ridges light."],
        tip: "Shade along the direction of the folds. Blend the edges of the folds softly.",
        grade: "4B",
        setup: () => ({ guides: [rectGuide(DRAPE_BOX.x0, DRAPE_BOX.y0, DRAPE_BOX.x1 - DRAPE_BOX.x0, DRAPE_BOX.y1 - DRAPE_BOX.y0)], refValues: clothRef() }),
        score: (_s, p) => scoreCloth(p, clothRef(), CLOTH_RECT),
        good: () => {
            const ref = clothRef();
            const mask = new Uint8Array(W * H);
            for (let y = DRAPE_BOX.y0; y < DRAPE_BOX.y1; y++) for (let x = DRAPE_BOX.x0; x < DRAPE_BOX.x1; x++) mask[y * W + x] = 1;
            return shadeToTarget(W, H, ref, mask, { grade: "6B", spacing: 2.5, angle: 90, passes: 40 });
        },
        bad: () => shadeRects([{ r: R(DRAPE_BOX.x0, DRAPE_BOX.y0, DRAPE_BOX.x1 - DRAPE_BOX.x0, DRAPE_BOX.y1 - DRAPE_BOX.y0), v: 0.7 }], { passes: 20 }),
    },
];

// ============ UNIT 8: composition ============
const THUMBS = [R(25, 130, 170, 130), R(215, 130, 170, 130), R(405, 130, 170, 130)];
const thirdsGuides = (): Guide[] => [
    { k: "line", a: [200, 0], b: [200, H], dashed: true },
    { k: "line", a: [400, 0], b: [400, H], dashed: true },
    { k: "line", a: [0, 150], b: [W, 150], dashed: true },
    { k: "line", a: [0, 300], b: [W, 300], dashed: true },
    ...THIRDS.map((p) => dotG(p)),
];
const FOCAL = R(340, 90, 120, 120);
function ellipseShade(items: { c: Pt; rx: number; ry: number; v: number }[], o: { wash?: number } = {}): Stroke[] {
    const target = new Float32Array(W * H).fill(1);
    const mask = new Uint8Array(W * H);
    if (o.wash !== undefined) {
        for (let y = 20; y < H - 20; y++) for (let x = 20; x < W - 20; x++) {
            target[y * W + x] = o.wash;
            mask[y * W + x] = 1;
        }
    }
    for (const b of items)
        for (let y = Math.floor(b.c[1] - b.ry); y <= b.c[1] + b.ry; y++)
            for (let x = Math.floor(b.c[0] - b.rx); x <= b.c[0] + b.rx; x++) {
                if (((x - b.c[0]) / b.rx) ** 2 + ((y - b.c[1]) / b.ry) ** 2 > 1) continue;
                target[y * W + x] = b.v;
                mask[y * W + x] = 1;
            }
    return shadeToTarget(W, H, target, mask, { grade: "6B", spacing: 2.2, passes: 36 });
}

export const UNIT8: Drill[] = [
    {
        id: "comp-thumbs",
        unit: "composition",
        title: "Value thumbnails",
        why: "A thumbnail is a tiny, quick sketch that plans a picture. Limit it to three or four values (for example white, light grey, dark grey and near black). Fewer values make a clear, bold picture. Plan before you draw large.",
        steps: ["There are three small frames.", "Fill each one with 3 or 4 different values, as flat shapes.", "Leave some bare paper in each. White counts as a value."],
        tip: "Use the 'Show my values' button to check how many values you really have.",
        grade: "4B",
        setup: () => ({ guides: THUMBS.map((r, i) => rectGuide(r.x, r.y, r.w, r.h, String(i + 1))) }),
        score: (_s, p) => scoreThumbnails(p, THUMBS),
        good: () => shadeRects(THUMBS.flatMap((r) => [{ r: R(r.x + 58, r.y, 56, r.h), v: 0.6 }, { r: R(r.x + 114, r.y, 56, r.h), v: 0.3 }]), { inset: 1, passes: 40 }),
        bad: () => shadeRects(THUMBS.map((r) => ({ r, v: 0.55 })), { passes: 24 }),
    },
    {
        id: "comp-thirds",
        unit: "composition",
        title: "Rule of thirds and the focal point",
        why: "Divide the picture into thirds with two lines each way. Placing the main subject near where the lines cross often feels balanced and lively, more than dead centre. It is a guide, not a law.",
        steps: ["The dots are the four thirds points.", "Draw a bold, dark shape (a ball, a leaf, a mug) near one of them.", "Keep the centre of the page empty."],
        tip: "Put your focal point on a dot, then balance it with something small and light on the other side.",
        grade: "4B",
        setup: () => ({ guides: thirdsGuides() }),
        score: (_s, p) => scoreThirds(p),
        good: () => ellipseShade([{ c: THIRDS[0], rx: 38, ry: 34, v: 0.3 }]),
        bad: () => ellipseShade([{ c: [300, 225], rx: 38, ry: 34, v: 0.3 }]),
    },
    {
        id: "comp-contrast",
        unit: "composition",
        title: "Value contrast at the focal point",
        why: "The eye goes to the place with the strongest contrast, where the darkest dark meets the lightest light. Keep the rest of the picture calmer, with a smaller range of values, and the focal point stands out.",
        steps: ["The square marks the focal area.", "Put a dark shape on bare white paper inside it.", "Shade the rest of the page with a soft, even mid tone."],
        tip: "Squint. The area that jumps out should be the one you chose.",
        grade: "4B",
        setup: () => ({ guides: [...thirdsGuides(), rectGuide(FOCAL.x, FOCAL.y, FOCAL.w, FOCAL.h, "focal point")] }),
        score: (_s, p) => scoreFocalContrast(p, FOCAL, R(20, 20, 560, 410)),
        good: () => ellipseShade([{ c: [400, 150], rx: 34, ry: 34, v: 0.25 }], { wash: 0.86 }),
        bad: () => ellipseShade([{ c: [400, 150], rx: 34, ry: 34, v: 0.25 }, { c: [130, 330], rx: 40, ry: 40, v: 0.25 }, { c: [470, 360], rx: 40, ry: 40, v: 0.25 }, { c: [100, 100], rx: 40, ry: 40, v: 0.25 }]),
    },
    {
        id: "comp-still",
        unit: "composition",
        title: "Final project: still life",
        why: "Put it all together. A cylinder, a cube and a sphere stand on a table. Build the drawing in stages: place the objects with light lines, check proportions, then add values from big shapes to small ones. Finish with edges and the cast shadows.",
        steps: ["Block in the three objects with light construction lines.", "Shade each: the light, the core shadow, the reflected light, and the cast shadows.", "Check yourself with the list under the drawing."],
        tip: "Work the whole drawing together. Do not finish one object while the others are blank.",
        grade: "2B",
        light: { az: 20, el: 42 },
        scene: "still",
        setup: (c) => ({ guides: [], refValues: renderCached("still", c.light).value }),
        score: (_s, p, c) => {
            const r = renderCached("still", c.light);
            const base = scoreAgainstRender(p, r);
            return combine([...base.parts, scoreClean(p, r)], [3, 3, 2, 1]);
        },
        good: (c) => shadeRender(renderCached("still", c.light), { passes: 30 }),
        bad: (c) => shadeRender(renderCached("still", { az: 180 - c.light.az, el: c.light.el }), { passes: 16 }),
    },
];
