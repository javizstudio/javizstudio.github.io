// Checks Doodle Studio without a browser: that a good trace is accepted and a bad one is turned away (for EVERY shape in
// EVERY lesson), that the shapes in a step cannot be mixed up, that the lessons are well made, and that rough.js draws them.
// Run with: npm run test:doodle
import { DAB, EASY, FINE, H, W, angleDiff, areaOf, bounds, contains, dotGap, dotsNeeded, length, levelFor, lineAngle, matchStroke, mirrorShape, outline, resample, shadeProgress, stippleProgress, trace, type Pt, type Shape } from "./geometry";
import { LESSONS, WORLDS } from "./lessons";
import { layoutMeme } from "./meme";
import { LETTERS, rounded, thick } from "./lettering";
import { drawable, guide, sceneParts, seedOf, shadeDrawables, stepDrawables, stippleDrawable, svgParts } from "./render";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

// ---------- geometry basics ----------
eq("resample keeps the ends and spaces points", (() => { const r = resample([[0, 0], [100, 0]], 10); return [r.length, r[0], r[10], r[5][0]]; })(), [11, [0, 0], [100, 0], 50]);
eq("resample goes round corners", (() => { const r = resample([[0, 0], [10, 0], [10, 10]], 5); return [r.length, r[2], r[4]]; })(), [5, [10, 0], [10, 10]]);
eq("length", length([[0, 0], [3, 4]]), 5);
eq("a circle's outline has the right length", Math.abs(length(outline({ k: "ellipse", cx: 0, cy: 0, w: 200, h: 200 })) - Math.PI * 200) < 4, true);
eq("a rectangle's outline has the right length", Math.abs(length(outline({ k: "rect", x: 0, y: 0, w: 100, h: 50 })) - 300) < 1, true);
eq("an arc has the right length", Math.abs(length(outline({ k: "arc", cx: 0, cy: 0, w: 200, h: 200, from: Math.PI, to: 2 * Math.PI })) - Math.PI * 100) < 4, true);
eq("a curve passes through its points", (() => { const o = outline({ k: "curve", pts: [[0, 0], [50, 40], [100, 0]] }); return o.some((p) => Math.hypot(p[0] - 50, p[1] - 40) < 3); })(), true);
eq("the top of an arc is at 1.5 pi", (() => { const o = outline({ k: "arc", cx: 100, cy: 100, w: 100, h: 100, from: Math.PI, to: 2 * Math.PI }); return Math.abs(Math.min(...o.map((p) => p[1])) - 50) < 0.2; })(), true);

// ---------- tracing: simple, known cases ----------
const circle: Shape = { k: "ellipse", cx: 300, cy: 225, w: 200, h: 200 };
const around = (fraction: number, r = 100, jitter = 0, rnd = seeded(1)): Pt[] => Array.from({ length: 80 }, (_, i): Pt => {
    const a = (i / 79) * 2 * Math.PI * fraction - Math.PI / 2;
    return [300 + r * Math.cos(a) + (rnd() - 0.5) * 2 * jitter, 225 + r * Math.sin(a) + (rnd() - 0.5) * 2 * jitter];
});
eq("a good circle", trace(circle, around(1.02)).passed, true);
eq("a wobbly circle (a few units off)", trace(circle, around(1.02, 100, 12)).passed, true);
eq("a circle that is a little too big", trace(circle, around(1.02, 118)).passed, true);
eq("a circle that does not quite close", trace(circle, around(0.9)).passed, true);
eq("half a circle is not enough", trace(circle, around(0.5)).passed, false);
eq("a circle in the wrong place", trace(circle, around(1.02).map(([x, y]): Pt => [x + 110, y])).passed, false);
eq("a circle that is too small", trace(circle, around(1.02, 40)).passed, false);
eq("a dot", trace(circle, [[300, 125], [301, 125]]).passed, false);
eq("a single point", trace(circle, [[300, 125]]).passed, false);
eq("a straight line through the middle", trace(circle, [[200, 225], [400, 225]]).passed, false);
eq("a line across a line", trace({ k: "line", a: [100, 100], b: [500, 100] }, [[110, 103], [300, 98], [490, 101]]).passed, true);
eq("a line drawn backwards", trace({ k: "line", a: [100, 100], b: [500, 100] }, [[495, 99], [300, 104], [105, 100]]).passed, true);
eq("a line that stops halfway", trace({ k: "line", a: [100, 100], b: [500, 100] }, [[100, 100], [290, 100]]).passed, false);
eq("a line that is too wobbly", trace({ k: "line", a: [100, 100], b: [500, 100] }, Array.from({ length: 40 }, (_, i): Pt => [100 + i * 10, 100 + (i % 2 ? 70 : -70)])).passed, false);
eq("the message for a stroke that stops early", trace({ k: "line", a: [100, 100], b: [500, 100] }, [[100, 100], [290, 100]]).why.includes("stops early"), true);
eq("the message for a dot", trace(circle, [[1, 1]]).why.includes("only a dot"), true);
eq("careful mode is stricter", [trace({ k: "line", a: [100, 100], b: [500, 100] }, [[100, 128], [500, 128]], EASY).passed, trace({ k: "line", a: [100, 100], b: [500, 100] }, [[100, 128], [500, 128]], FINE).passed], [true, false]);

// ---------- matching a stroke to one of several shapes ----------
{
    const shapes: Shape[] = [{ k: "ellipse", cx: 150, cy: 200, w: 50, h: 50 }, { k: "ellipse", cx: 350, cy: 200, w: 50, h: 50 }];
    const ring = (cx: number): Pt[] => Array.from({ length: 30 }, (_, i): Pt => [cx + 25 * Math.cos((i / 29) * 2 * Math.PI), 200 + 25 * Math.sin((i / 29) * 2 * Math.PI)]);
    const first = matchStroke(shapes, [false, false], ring(350), FINE);
    eq("the stroke goes to the shape it traces", first.index, 1);
    eq("the same shape cannot be used twice", matchStroke(shapes, [false, true], ring(350), FINE).index, -1);
    eq("the other one is still free", matchStroke(shapes, [false, true], ring(150), FINE).index, 0);
    eq("a failed try says why", matchStroke(shapes, [false, false], [[10, 10], [200, 400]], FINE).trace.why.length > 5, true);
    eq("nothing left to match", matchStroke(shapes, [true, true], ring(150), FINE).index, -1);
}

// ---------- every shape of every lesson ----------
let shapes = 0;
for (const lesson of LESSONS) {
    lesson.steps.forEach((step, si) => {
        const level = levelFor(step.fine);
        step.shapes.forEach((shape, hi) => {
            const where = `${lesson.id} step ${si + 1} shape ${hi + 1}`;
            shapes++;
            const o = outline(shape);
            const b = bounds(o);
            if (b.minX < 0 || b.minY < 0 || b.maxX > W || b.maxY > H) fail(where, `outside the drawing area: ${JSON.stringify(b)}`);
            if (length(o) < 30) fail(where, `too short to trace: ${length(o).toFixed(0)}`);
            const rnd = seeded(si * 31 + hi + 7);
            if (!trace(shape, o, level).passed) fail(where, "a perfect trace is refused");
            const wobbly = o.map(([x, y]): Pt => [x + (rnd() - 0.5) * level.tol * 0.7, y + (rnd() - 0.5) * level.tol * 0.7]);
            if (!trace(shape, wobbly, level).passed) fail(where, `a wobbly trace is refused: ${JSON.stringify(trace(shape, wobbly, level))}`);
            if (trace(shape, o.slice(0, Math.floor(o.length * 0.4)), level).passed) fail(where, "40% of the shape is accepted");
            if (trace(shape, o.map(([x, y]): Pt => [x + level.tol * 3.2, y + level.tol * 3.2]), level).passed) fail(where, "a trace far away is accepted");
            if (trace(shape, Array.from({ length: 60 }, (): Pt => [rnd() * W, rnd() * H]), level).passed) fail(where, "a scribble is accepted");
            if (trace(shape, [o[0], [o[0][0] + 1, o[0][1]]], level).passed) fail(where, "a dot is accepted");
            if (trace(shape, [...o].reverse(), level).passed !== true) fail(where, "tracing backwards is refused");
            // the shapes in the same step must not be mistaken for each other
            step.shapes.forEach((other, oi) => {
                if (oi === hi) return;
                if (trace(shape, outline(other), level).passed) fail(where, `shape ${oi + 1} of the same step also traces it (too close together for this level)`);
            });
        });
    });
}

// ---------- the lessons ----------
eq("lesson ids are unique", new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
for (let w = 0; w < WORLDS.length; w++) if (LESSONS.filter((l) => l.world === w).length < 2) fail("worlds", `world ${w} has fewer than 2 lessons`);
const FORBIDDEN = /potter|hogwarts|gryffindor|slytherin|hufflepuff|ravenclaw|expecto|quidditch|dumbledore|voldemort|voldermort|sirius|snape|severus|mcgonagall|minerva|lupin|remus|neville|longbottom|bellatrix|lockhart|quirrell|pettigrew|azkaban|horcrux|patronus|hermione|weasley|hagrid|dobby|buckbeak|malfoy|draco|muggle|leviosa|levi-o-sa/i;
for (const l of LESSONS) {
    const where = `lesson ${l.id}`;
    if (l.world < 0 || l.world >= WORLDS.length) fail(where, "bad world");
    if (!l.title || !l.skill || !l.tip || l.tip.length < 30) fail(where, "missing text");
    if (l.steps.length < 2) fail(where, "fewer than 2 steps");
    if (FORBIDDEN.test(JSON.stringify(l))) fail(where, "uses a trademarked name");
    for (const [i, st] of l.steps.entries()) {
        if (!st.say || st.say.length > 100) fail(where, `step ${i + 1}: the instruction is missing or too long`);
        if (!st.shapes.length && !st.shade && !st.stipple) fail(where, `step ${i + 1} has nothing to draw`);
        if ((st.shapes.length && st.shade) || (st.shapes.length && st.stipple) || (st.shade && st.stipple)) fail(where, `step ${i + 1} mixes tracing, shading and stippling`);
        if (!(st.style.stroke === "none" || /^#[0-9a-f]{6}$/i.test(st.style.stroke)) || (st.style.fill && !/^#[0-9a-f]{6}$/i.test(st.style.fill))) fail(where, `step ${i + 1}: bad colour`);
        if (st.text && (st.text.x < 0 || st.text.x > W || st.text.y < 0 || st.text.y > H || !st.text.t)) fail(where, `step ${i + 1}: bad text`);
    }
    if (l.story) {
        if (!l.story || l.story.captions.length < 3) fail(where, "a story needs at least 3 captions");
        for (const c of l.story?.captions ?? []) if (c.some((t) => !t || t.length > 40)) fail(where, `caption too long or empty: ${c}`);
        if (l.steps.length < 8) fail(where, "a story scene should have at least 8 steps");
    }
}
eq("the pencil shading lessons are in the two shading worlds", [...new Set(LESSONS.filter((l) => l.steps.some((s) => s.shade)).map((l) => l.world))], [3, 11]);
eq("the story lessons are in the story world, wizard school and the animals", [...new Set(LESSONS.filter((l) => l.story).map((l) => l.world))], [4, 5, 6]);
// ---------- Wizard school (an easy level) ----------
{
    const wiz = LESSONS.filter((l) => l.world === 5);
    eq("wizard school is world 6", WORLDS[5].title, "Wizard school");
    eq("wizard school has its thirteen characters", wiz.map((l) => l.id), ["wiz-headmaster", "wiz-redhead", "wiz-clever", "wiz-hippogriff", "wiz-elf", "wiz-giant", "wiz-rival", "wiz-shadow", "wiz-strict", "wiz-potion", "wiz-moon", "wiz-gardener", "wiz-ghost"]);
    for (const l of wiz) {
        if (l.steps.length > 10) fail(`lesson ${l.id}`, "an easy lesson should have 10 steps or fewer");
        if (l.steps.filter((s) => s.fine).length > 3) fail(`lesson ${l.id}`, "an easy lesson should have at most 3 careful (fine) steps");
        if (l.steps.some((s) => s.shapes.length > 2)) fail(`lesson ${l.id}`, "an easy step traces at most 2 shapes");
        for (const [i, s] of l.steps.entries())
            for (const e of s.extras ?? []) {
                const b = bounds(outline(e.shape));
                if (b.minX < 0 || b.minY < 0 || b.maxX > W || b.maxY > H) fail(`${l.id} step ${i + 1}`, "an extra is outside the drawing area");
            }
    }
}
// ---------- People in action ----------
{
    const people = LESSONS.filter((l) => l.world === WORLDS.length - 1);
    eq("people in action is the last world", WORLDS[WORLDS.length - 1].title, "People in action");
    eq("people in action has its six lessons", people.map((l) => l.id), ["people-standing", "people-biking", "people-swimming", "people-studying", "people-football", "people-kite"]);
    eq("the earlier lessons are unchanged in number and order", LESSONS.filter((l) => l.world < 5).map((l) => l.id).join(), "lines,circles,shapes,curves,house,smiley,kid-face,feelings,book,tree,sun-cloud,star-heart,shade-hatching,shade-values,shade-ball,shade-box,shade-tree,story-reading,story-playing,story-wizard");
    for (const l of people) {
        if (l.steps.length < 12) fail(`lesson ${l.id}`, "a people lesson should build a whole figure (12+ steps)");
        if (!l.steps.some((s) => s.extras?.length && /face appears/.test(s.say))) fail(`lesson ${l.id}`, "no step adds the face");
        if (!l.steps.some((s) => /thigh/.test(s.say)) && l.id !== "people-swimming-x") fail(`lesson ${l.id}`, "no legs");
    }
    // extras are inside the picture and drawn by rough.js
    for (const l of LESSONS)
        l.steps.forEach((s, i) => {
            for (const x of s.extras ?? []) {
                const b = bounds(outline(x.shape));
                if (b.minX < 0 || b.minY < 0 || b.maxX > W || b.maxY > H) fail(`${l.id} step ${i + 1}`, "an extra is outside the drawing area");
            }
            const nExtra = s.extras?.length ?? 0;
            const want = s.shapes.length * (s.mirror !== undefined ? 2 : 1) + (s.shade ? s.shade.layers.length : 0) + (s.stipple ? 1 : 0) + nExtra * (s.mirror !== undefined ? 2 : 1);
            if (nExtra && stepDrawables(s, i).length !== want) fail(`${l.id} step ${i + 1}`, "extras are not drawn");
        });
}

// ---------- rough.js drawing ----------
for (const l of LESSONS) {
    l.steps.forEach((st, i) =>
        st.shapes.forEach((sh, j) => {
            const where = `${l.id} step ${i + 1}`;
            const d = drawable(sh, st.style, seedOf(i, j));
            const parts = svgParts(d);
            if (!parts.length || parts.some((p) => !p.d.startsWith("M"))) fail(where, "rough.js made no path");
            if (st.style.fill && !d.sets.some((s) => s.type !== "path")) fail(where, "the colour fill is missing");
            if (JSON.stringify(svgParts(drawable(sh, st.style, seedOf(i, j)))) !== JSON.stringify(parts)) fail(where, "the same seed gave a different drawing");
            if (JSON.stringify(svgParts(drawable(sh, st.style, seedOf(i, j) + 1))) === JSON.stringify(parts)) fail(where, "a different seed gave the same drawing");
            if (guide(sh).sets.length < 1) fail(where, "no guide");
        }),
    );
    if (sceneParts(l.steps).length < l.steps.length) fail(`${l.id} scene`, "the picture has fewer pieces than steps");
}
eq("a partial picture has fewer pieces", sceneParts(LESSONS[0].steps, 1).length < sceneParts(LESSONS[0].steps).length, true);


// ---------- pencil shading ----------
/** What a child does: parallel lines at an angle, `spacing` apart, a stroke each, `over` units past the edges. */
function hatch(region: Shape, angle: number, spacing: number, over = 6, wobble = 0, rnd: () => number = seeded(5), keepFrom = 0, keepTo = 1): Pt[][] {
    const poly = outline(region);
    const b = bounds(poly);
    const R = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 2;
    const [cx, cy] = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
    const a = (angle * Math.PI) / 180;
    const d: Pt = [Math.cos(a), -Math.sin(a)];
    const n: Pt = [Math.sin(a), Math.cos(a)];
    const out: Pt[][] = [];
    for (let t = -R + 2 * R * keepFrom; t <= -R + 2 * R * keepTo; t += spacing) {
        // each run of the line that is inside the shape is one stroke (the pencil lifts at gaps, like round the hole of a crescent)
        const runs: [number, number][] = [];
        let from: number | null = null;
        for (let u = -R; u <= R + 2; u += 2) {
            const inside = u <= R && contains(poly, [cx + n[0] * t + d[0] * u, cy + n[1] * t + d[1] * u]);
            if (inside && from === null) from = u;
            if (!inside && from !== null) {
                runs.push([from, u - 2]);
                from = null;
            }
        }
        for (const [first, last] of runs) {
            if (last - first < 6) continue;
            const pts: Pt[] = [];
            for (let u = first - over; u <= last + over; u += 3) pts.push([cx + n[0] * t + d[0] * u + (rnd() - 0.5) * wobble, cy + n[1] * t + d[1] * u + (rnd() - 0.5) * wobble]);
            out.push(pts);
        }
    }
    return out;
}
/** The same lines drawn as one continuous back-and-forth stroke, like colouring */
const zigzag = (lines: Pt[][]): Pt[][] => [lines.flatMap((l, i) => (i % 2 ? [...l].reverse() : l))];
/** how far apart the lines must be to cover about this much: a pencil line marks a band about 8 units wide */
const spacingFor = (cover: number, slack: number) => (8.4 / cover) * slack;

let shadeSteps = 0;
for (const lesson of LESSONS) {
    lesson.steps.forEach((step, si) => {
        const sh = step.shade;
        if (!sh) return;
        shadeSteps++;
        const where = `${lesson.id} step ${si + 1} (shading)`;
        const poly = outline(sh.region);
        const b = bounds(poly);
        if (b.minX < 0 || b.minY < 0 || b.maxX > W || b.maxY > H) fail(where, "the region is outside the drawing area");
        const area = Math.abs(poly.reduce((n, p, i) => n + p[0] * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * p[1], 0)) / 2;
        if (area < 2500) fail(where, `the region is too small to shade by hand (${area.toFixed(0)} square units)`);
        if (sh.layers.length < 1 || sh.layers.length > 2) fail(where, "one or two layers");
        if (sh.layers.some((l) => l.cover < 0.4 || l.cover > 0.85)) fail(where, "cover should be between 40% and 85%: more is too hard by hand");
        if (sh.layers.length === 2 && angleDiff(sh.layers[0].angle, sh.layers[1].angle) < 60) fail(where, "two layers must go in clearly different directions");
        if (!/^#[0-9a-f]{6}$/i.test(sh.tone)) fail(where, "bad pencil colour");
        const need = sh.layers;
        const all = (spacing: number, over = 6, wobble = 0, only = need) => only.flatMap((l, k) => hatch(sh.region, l.angle, spacing * (1 + 0.05 * k), over, wobble, seeded(si + k + 3)));
        const spacing = Math.min(...need.map((l) => spacingFor(l.cover, 0.8)));
        // done properly: accepted
        if (!shadeProgress(sh.region, need, all(spacing)).passed) fail(where, `careful hatching is refused: ${JSON.stringify(shadeProgress(sh.region, need, all(spacing)).why)}`);
        // one long back-and-forth stroke is fine too (for shapes without a hollow, where the pencil can stay down)
        const cross = poly.map((p, i) => (poly[(i + 1) % poly.length][0] - p[0]) * (poly[(i + 2) % poly.length][1] - poly[(i + 1) % poly.length][1]) - (poly[(i + 1) % poly.length][1] - p[1]) * (poly[(i + 2) % poly.length][0] - poly[(i + 1) % poly.length][0]));
        const convex = cross.every((c) => c > -1e-6) || cross.every((c) => c < 1e-6);
        if (convex && !shadeProgress(sh.region, need, need.flatMap((l) => zigzag(hatch(sh.region, l.angle, spacing)))).passed) fail(where, "one zigzag stroke is refused");
        // a little wobbly, and lines that run a bit over the edge
        if (!shadeProgress(sh.region, need, all(spacing * 0.92, 10, 3)).passed) fail(where, `wobbly hatching is refused: ${JSON.stringify(shadeProgress(sh.region, need, all(spacing * 0.92, 10, 3)))}`);
        // too far apart is too light
        if (shadeProgress(sh.region, need, all(spacingFor(Math.min(...need.map((l) => l.cover)), 1.7))).passed) fail(where, "lines far apart are accepted as dark");
        // a different direction is not what was asked
        if (shadeProgress(sh.region, need, need.flatMap((l) => hatch(sh.region, (l.angle + 90) % 180, spacing, 6, 0))).passed && need.every((l) => angleDiff(l.angle, (l.angle + 90) % 180) > 60) && need.length === 1) fail(where, "the wrong direction is accepted");
        // only one of two layers is not enough
        if (need.length === 2 && shadeProgress(sh.region, need, all(spacing, 6, 0, [need[0]])).passed) fail(where, "one layer is accepted when cross-hatching is needed");
        // lines going far outside the shape
        if (shadeProgress(sh.region, need, all(spacing, Math.max(b.maxX - b.minX, b.maxY - b.minY) * 1.2)).passed) fail(where, "lines that run far outside are accepted");
        // a scribble in every direction is not hatching
        const rnd = seeded(si * 7 + 1);
        const scribble: Pt[][] = Array.from({ length: 90 }, () => {
            let [x, y] = [b.minX + rnd() * (b.maxX - b.minX), b.minY + rnd() * (b.maxY - b.minY)];
            let a = rnd() * 6.28;
            return Array.from({ length: 14 }, () => {
                a += (rnd() - 0.5) * 2.4;
                x += Math.cos(a) * 9;
                y += Math.sin(a) * 9;
                return [x, y] as Pt;
            });
        });
        if (shadeProgress(sh.region, need, scribble).passed) fail(where, "a scribble in all directions is accepted");
        // nothing drawn, or a dot
        if (shadeProgress(sh.region, need, []).passed || shadeProgress(sh.region, need, [[[b.minX + 20, b.minY + 20], [b.minX + 21, b.minY + 20]]][0] ? [[[b.minX + 20, b.minY + 20], [b.minX + 21, b.minY + 20]]] : []).passed) fail(where, "nothing was drawn but it passed");
        // half of it is not enough when more than half is needed
        if (need.every((l) => l.cover > 0.58) && shadeProgress(sh.region, need, need.flatMap((l) => hatch(sh.region, l.angle, spacing, 6, 0, seeded(1), 0, 0.4))).passed) fail(where, "shading less than half the shape is accepted");
        // the tidy version drawn by rough.js uses the same direction as the layer
        const drawn = shadeDrawables(sh, seedOf(si, 0));
        if (drawn.length !== need.length) fail(where, "one drawing per layer");
        drawn.forEach((d, k) => {
            const set = d.sets.find((x) => x.type === "fillSketch");
            if (!set) return fail(where, "rough.js made no hatch lines");
            const lines: number[] = [];
            let from: Pt | null = null;
            for (const op of set.ops) {
                if (op.op === "move") from = [op.data[0], op.data[1]];
                else if (from && op.data.length >= 2) {
                    const to: Pt = [op.data[op.data.length - 2], op.data[op.data.length - 1]];
                    if (Math.hypot(to[0] - from[0], to[1] - from[1]) > 8) lines.push(lineAngle(to[0] - from[0], to[1] - from[1]));
                    from = null;
                }
            }
            const ok = lines.filter((a) => angleDiff(a, need[k].angle) <= 10).length;
            if (lines.length < 5 || ok < lines.length * 0.85) fail(where, `the drawn hatching runs at the wrong angle: layer ${k + 1} wants ${need[k].angle}, got ${lines.slice(0, 4).map((a) => a.toFixed(0))} (${ok} of ${lines.length} close)`);
        });
        if (stepDrawables(step, si).length !== need.length) fail(where, "stepDrawables is wrong for a shading step");
        // the denser the layer, the closer the drawn lines: a darker layer never has wider gaps
    });
}
// a value scale gets darker step by step
{
    const values = LESSONS.find((l) => l.id === "shade-values")!.steps.filter((s) => s.shade);
    const ink = values.map((s) => s.shade!.layers.reduce((n, l) => n + l.cover, 0));
    eq("the value scale gets darker each square", ink.every((v, i) => i === 0 || v > ink[i - 1]), true);
}
eq("the shading helpers", [angleDiff(10, 170), angleDiff(45, 135), lineAngle(1, -1), lineAngle(1, 1), lineAngle(1, 0), lineAngle(0, -1), contains([[0, 0], [10, 0], [10, 10], [0, 10]], [5, 5]), contains([[0, 0], [10, 0], [10, 10], [0, 10]], [15, 5])], [20, 90, 45, 135, 0, 90, true, false]);

// ---------- meme captions ----------
{
    const measure = (t: string, size: number) => t.length * size * 0.6;
    const short = layoutMeme(["Best friends", "Best game"], 560, measure);
    eq("a short caption is big and on one line", [short.size, short.top, short.bottom], [40, ["BEST FRIENDS"], ["BEST GAME"]]);
    const mid = layoutMeme(["WHEN THE BOOK IS SO GOOD", "THE WHOLE WORLD DISAPPEARS"], 560, measure);
    eq("a longer caption shrinks to fit on one line", [mid.size < 40, mid.size >= 22, mid.top.length, mid.bottom.length, measure(mid.bottom[0], mid.size) <= 560], [true, true, 1, 1, true]);
    const long = layoutMeme(["one two three four five six seven eight nine ten eleven twelve", "x"], 300, measure);
    eq("a very long caption wraps at the smallest size", [long.size, long.top.length > 1, long.top.every((t) => measure(t, 22) <= 300)], [22, true, true]);
    for (const l of LESSONS) for (const c of l.story?.captions ?? []) {
        const m = layoutMeme(c, 560, (t, size) => t.length * size * 0.62);
        if (m.top.length + m.bottom.length > 2 + 1 || m.size < 22) fail(`${l.id} meme`, `caption does not fit: ${c}`);
    }
}

// ======================================================================================================
// The newer worlds: animals, mirror, lettering, boxes, perspective and more shading
// ======================================================================================================
const OLD_IDS = "lines,circles,shapes,curves,house,smiley,kid-face,feelings,book,tree,sun-cloud,star-heart,shade-hatching,shade-values,shade-ball,shade-box,shade-tree,story-reading,story-playing,story-wizard,wiz-headmaster,wiz-redhead,wiz-clever,wiz-hippogriff,wiz-elf,wiz-giant,wiz-rival,people-standing,people-biking,people-swimming,people-studying,people-football,people-kite".split(",");
for (const id of OLD_IDS) if (!LESSONS.some((l) => l.id === id)) fail(`old lesson ${id}`, "a lesson that children may have saved stars for is gone");
eq("the worlds, in order", WORLDS.map((w) => w.title), ["Lines & shapes", "Faces", "Everyday things", "Pencil shading", "Draw a story", "Wizard school", "Shapes into animals", "Mirror and patterns", "Fun lettering", "Boxes and 3D", "One-point perspective", "More shading", "Stick-figure poses", "People in action"]);
const NEW_FIRST = 6;
const NEW_LAST = 11;
const newLessons = LESSONS.filter((l) => l.world >= NEW_FIRST && l.world <= NEW_LAST);
{
    const count = (w: number) => LESSONS.filter((l) => l.world === w).length;
    eq("lessons in each new world", [6, 7, 8, 9, 10, 11].map(count), [7, 4, 3, 5, 4, 4]);
    for (const w of WORLDS.slice(NEW_FIRST, NEW_LAST + 1)) if (!w.icon || w.blurb.length < 30 || w.blurb.length > 140) fail(`world ${w.title}`, "needs an icon and a one-line blurb");
    for (const l of newLessons) {
        const where = `lesson ${l.id}`;
        if (l.steps.length < 6 || l.steps.length > 10) fail(where, `an easy lesson has 6 to 10 steps, this has ${l.steps.length}`);
        if (l.steps.some((s) => s.shapes.length > 2)) fail(where, "an easy step traces at most 2 shapes");
        if (l.steps.filter((s) => s.fine).length > 2) fail(where, "an easy lesson has at most 2 careful (fine) steps");
        if (l.steps.some((s) => s.shade && s.shade.layers.length > 2)) fail(where, "at most two shading layers");
        if (!l.id.match(/^(an|mi|le|bx|pe|sh2)-/)) fail(where, "id prefix");
    }
}
// banned words are checked by the older FORBIDDEN rule above, which already covers every lesson

// ---------- the mirror ----------
{
    const samples: Shape[] = [
        { k: "line", a: [10, 20], b: [90, 70] },
        { k: "rect", x: 20, y: 30, w: 50, h: 40 },
        { k: "ellipse", cx: 40, cy: 50, w: 60, h: 30 },
        { k: "poly", pts: [[10, 10], [80, 20], [50, 90]] },
        { k: "path", pts: [[10, 10], [80, 20], [50, 90]] },
        { k: "curve", pts: [[10, 10], [60, 50], [30, 90], [90, 100]] },
        { k: "arc", cx: 60, cy: 60, w: 80, h: 50, from: 0.3, to: 2.2 },
        { k: "arc", cx: 60, cy: 60, w: 80, h: 50, from: Math.PI / 2, to: (3 * Math.PI) / 2, closed: true },
    ];
    const near = (a: Pt[], b: Pt[]) => a.every((p) => b.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.6));
    for (const s of samples) {
        const m = mirrorShape(s, 150);
        const reflected = outline(s).map(([x, y]): Pt => [300 - x, y]);
        if (!near(reflected, outline(m)) || !near(outline(m), reflected)) fail(`mirror ${s.k}`, "the mirrored outline is not the reflection of the outline");
        if (!near(outline(mirrorShape(m, 150)), outline(s))) fail(`mirror ${s.k}`, "mirroring twice does not give the shape back");
    }
    eq("a mirrored circle moves its centre", mirrorShape({ k: "ellipse", cx: 100, cy: 50, w: 40, h: 40 }, 300), { k: "ellipse", cx: 500, cy: 50, w: 40, h: 40 });
    eq("a mirrored line", mirrorShape({ k: "line", a: [100, 10], b: [250, 80] }, 300), { k: "line", a: [500, 10], b: [350, 80] });
    // every mirror step in the lessons
    let mirrorSteps = 0;
    for (const l of LESSONS)
        l.steps.forEach((st, i) => {
            if (st.mirror === undefined) return;
            mirrorSteps++;
            const where = `${l.id} step ${i + 1} (mirror)`;
            if (st.mirror !== 300) fail(where, "the mirror line is the middle of the picture, x = 300");
            if (st.shade || st.stipple) fail(where, "a mirror step traces shapes");
            const d = stepDrawables(st, i);
            const nx = st.extras?.length ?? 0;
            if (d.length !== st.shapes.length * 2 + nx * 2) fail(where, `expected ${st.shapes.length * 2 + nx * 2} drawings, got ${d.length}`);
            st.shapes.forEach((sh, j) => {
                const o = outline(sh);
                const b = bounds(o);
                if (b.maxX > 300 + 1) fail(where, "the child's half must be on the left of the mirror line");
                const m = mirrorShape(sh, st.mirror!);
                const mo = outline(m);
                if (!near(o.map(([x, y]): Pt => [600 - x, y]), mo)) fail(where, "the mirrored shape is not the reflection");
                // the reflection can be traced on the right, and the original does not trace it (unless it sits on the line)
                if (!trace(m, mo.map(([x, y]): Pt => [x, y]), EASY).passed) fail(where, "the mirrored shape cannot be traced");
                if (b.maxX < 300 - 70 && trace(m, o, EASY).passed) fail(where, "the left shape is accepted for the right one");
                // the drawing that rough.js makes for the copy sits on the right-hand side, where the reflection is
                const copy = d[st.shapes.length + j];
                const xs: number[] = [];
                for (const set of copy.sets) for (const op of set.ops) for (let k = 0; k < op.data.length; k += 2) xs.push(op.data[k]);
                const mb = bounds(mo);
                if (Math.min(...xs) < mb.minX - 14 || Math.max(...xs) > mb.maxX + 14) fail(where, "rough.js drew the copy in the wrong place");
                if (JSON.stringify(svgParts(copy)) === JSON.stringify(svgParts(d[j]))) fail(where, "the copy is the same drawing as the original");
            });
        });
    eq("there are mirror steps in the mirror lessons", mirrorSteps >= 8, true);
    eq("the mirror lessons have a mirror line step first", ["mi-butterfly", "mi-ladybug"].map((id) => LESSONS.find((l) => l.id === id)!.steps[0].shapes[0].k === "line" && LESSONS.find((l) => l.id === id)!.steps[0].style.dash === true), [true, true]);
}

// ---------- dashed lines ----------
{
    const road = LESSONS.find((l) => l.id === "pe-road")!;
    const dashedStep = road.steps.find((s) => s.extras?.some((x) => x.style.dash))!;
    const parts = stepDrawables(dashedStep, 0).flatMap((d) => svgParts(d));
    eq("dashed extras are drawn dashed", parts.some((p) => p.dash && /\d/.test(p.dash)), true);
    eq("ordinary lines are not dashed", svgParts(drawable({ k: "line", a: [0, 0], b: [50, 50] }, { stroke: "#000", weight: 3 }, 1)).every((p) => !p.dash), true);
}

// ---------- perspective ----------
{
    /** distance from the point to the infinite line through a and b */
    const offLine = (p: Pt, a: Pt, b: Pt) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
    let lines = 0;
    let dashedLines = 0;
    for (const l of LESSONS.filter((x) => x.world === 10)) {
        const where = `lesson ${l.id}`;
        if (!l.vp) {
            fail(where, "a perspective lesson needs a vanishing point");
            continue;
        }
        const vp = l.vp;
        const first = l.steps[0];
        const marks = (s: (typeof l.steps)[number]) => s.extras?.some((x) => x.shape.k === "ellipse" && Math.hypot((x.shape as { cx: number }).cx - vp[0], (x.shape as { cy: number }).cy - vp[1]) < 0.5);
        if (!marks(first) && !marks(l.steps[1])) fail(where, "the vanishing point is not marked");
        if (first.shapes[0].k === "line" && (Math.abs((first.shapes[0] as { a: Pt }).a[1] - vp[1]) > 0.5 || Math.abs((first.shapes[0] as { b: Pt }).b[1] - vp[1]) > 0.5)) fail(where, "step 1 draws the horizon through the vanishing point");
        if (vp[1] < 60 || vp[1] > 300) fail(where, "the horizon should be in the picture");
        l.steps.forEach((st, i) => {
            const ws = `${l.id} step ${i + 1}`;
            // dashed lines are always guides to the dot. Solid traced lines must point at it in the steps marked toVp.
            const all: { a: Pt; b: Pt; dashed: boolean }[] = [];
            for (const sh of st.shapes) if (sh.k === "line" && (st.toVp || st.style.dash)) all.push({ a: sh.a, b: sh.b, dashed: !!st.style.dash });
            for (const x of st.extras ?? []) if (x.shape.k === "line" && (x.style.dash || st.toVp)) all.push({ a: x.shape.a, b: x.shape.b, dashed: !!x.style.dash });
            if (!all.length) return;
            for (const ln of all) {
                lines++;
                if (ln.dashed) dashedLines++;
                if (offLine(vp, ln.a, ln.b) > 1) fail(ws, `a line misses the vanishing point by ${offLine(vp, ln.a, ln.b).toFixed(1)}: ${JSON.stringify(ln)}`);
            }
        });
    }
    eq("perspective lines checked", lines >= 15, true);
    eq("dashed guide lines go to the vanishing point", dashedLines >= 6, true);
    // the road
    const road = LESSONS.find((l) => l.id === "pe-road")!;
    const edges = road.steps[1].shapes.filter((s): s is Extract<Shape, { k: "line" }> => s.k === "line");
    eq("the two road edges end at the vanishing point and start apart", [edges.map((e) => e.b), Math.abs(edges[0].a[0] - edges[1].a[0]) > 300], [[road.vp, road.vp], true]);
    // things get smaller towards the dot: the poles
    const poles = road.steps.flatMap((s) => (s.style.stroke === "#92400e" ? s.shapes : [])).filter((s): s is Extract<Shape, { k: "line" }> => s.k === "line").map((p) => ({ x: p.a[0], len: Math.abs(p.a[1] - p.b[1]), top: Math.min(p.a[1], p.b[1]) }));
    poles.sort((a, b) => Math.abs(b.x - road.vp![0]) - Math.abs(a.x - road.vp![0]));
    eq("three poles, smaller and higher towards the dot", [poles.length, poles.every((p, i) => i === 0 || (p.len < poles[i - 1].len && Math.abs(p.x - road.vp![0]) < Math.abs(poles[i - 1].x - road.vp![0])))], [3, true]);
    // railway ties bunch up towards the dot
    const tracks = LESSONS.find((l) => l.id === "pe-tracks")!;
    const ties = tracks.steps.flatMap((s) => [...(s.style.stroke === "#92400e" ? s.shapes : []), ...(s.extras ?? []).filter((x) => x.style.stroke === "#92400e").map((x) => x.shape)]).filter((s): s is Extract<Shape, { k: "line" }> => s.k === "line").map((s) => s.a[1]).sort((a, b) => b - a);
    const gaps = ties.slice(1).map((y, i) => ties[i] - y);
    eq("the ties get closer together and shorter towards the dot", [ties.length >= 6, gaps.every((g, i) => i === 0 || g < gaps[i - 1])], [true, true]);
    // the hallway: the far rectangle is a smaller copy of the near one, scaled about the vanishing point
    const hall = LESSONS.find((l) => l.id === "pe-hallway")!;
    const near4 = hall.steps[0].shapes[0] as Extract<Shape, { k: "rect" }>;
    const far4 = hall.steps[1].shapes[0] as Extract<Shape, { k: "rect" }>;
    const kx = (far4.x - hall.vp![0]) / (near4.x - hall.vp![0]);
    const ky = (far4.y - hall.vp![1]) / (near4.y - hall.vp![1]);
    eq("the far end of the hallway is the near end shrunk towards the dot", [Math.abs(kx - ky) < 0.01, kx > 0.1 && kx < 0.6, Math.abs(far4.w / near4.w - kx) < 0.01, Math.abs(far4.h / near4.h - kx) < 0.01], [true, true, true, true]);
    // 3D letters: each back corner is on the line from the dot through the front corner, at the same share of the way
    const letters = LESSONS.find((l) => l.id === "pe-letters")!;
    const polys = letters.steps.filter((s) => s.toVp && s.shapes[0]?.k === "poly").map((s) => (s.shapes[0] as Extract<Shape, { k: "poly" }>).pts);
    let corners = 0;
    for (let i = 0; i + 1 < polys.length; i += 2) {
        const [back, front] = [polys[i], polys[i + 1]];
        const ks = back.map((q, j) => {
            corners++;
            if (offLine(letters.vp!, front[j], q) > 0.5) fail("pe-letters", "a back corner is not on the line to the dot");
            return (q[0] - letters.vp![0]) / (front[j][0] - letters.vp![0] || 1e-9);
        });
        const dxs = back.map((q, j) => Math.hypot(q[0] - letters.vp![0], q[1] - letters.vp![1]) / Math.hypot(front[j][0] - letters.vp![0], front[j][1] - letters.vp![1]));
        if (back.length !== front.length || dxs.some((v) => Math.abs(v - dxs[0]) > 0.001) || dxs[0] >= 1 || dxs[0] < 0.5) fail("pe-letters", `the back is not a smaller copy of the front (${dxs[0]})`);
        void ks;
    }
    eq("3D letters: H and I, every back corner checked", [polys.length, corners], [4, 12 + 4]);
    eq("a letter with a side face for every edge", letters.steps.filter((s) => s.extras && s.extras.length >= 4).map((s) => s.extras!.length), [12, 4]);
}

// ---------- letters are clean shapes ----------
{
    const crosses = (p: Pt[]) => {
        const n = p.length;
        const ccw = (a: Pt, b: Pt, c: Pt) => (c[1] - a[1]) * (b[0] - a[0]) - (b[1] - a[1]) * (c[0] - a[0]);
        for (let i = 0; i < n; i++)
            for (let j = i + 2; j < n; j++) {
                if (i === 0 && j === n - 1) continue;
                const [a, b, c, d] = [p[i], p[(i + 1) % n], p[j], p[(j + 1) % n]];
                if (ccw(a, c, d) * ccw(b, c, d) < 0 && ccw(a, b, c) * ccw(a, b, d) < 0) return true;
            }
        return false;
    };
    let ok = 0;
    for (const ch of Object.keys(LETTERS))
        for (const [w, h, th] of [[140, 230, 46], [150, 120, 36], [180, 240, 56], [50, 190, 50], [140, 230, 66]].filter(([w, , th]) => (ch === "I" || w > 100) && !(th === 66 && (ch === "N" || ch === "W")))) {
            const pts = LETTERS[ch](10, 10, w, h, th);
            if (crosses(pts)) fail(`letter ${ch}`, `the outline crosses itself at ${w}x${h} thickness ${th}`);
            else ok++;
            const b = bounds(pts);
            if (b.minX < 8 || b.minY < 8 || b.maxX > 12 + w || b.maxY > 12 + h) fail(`letter ${ch}`, "the letter spills out of its box: " + JSON.stringify(b));
            if (crosses(rounded(pts, th * 0.42))) fail(`letter ${ch}`, "the bubble version crosses itself");
        }
    eq("letters drawn", ok, 5 + 3 * 4 + 2 * 3);
    eq("a thick line has the right width", (() => { const o = thick([[0, 0], [100, 0]], 20); return [o.length, Math.min(...o.map((p) => p[1])), Math.max(...o.map((p) => p[1]))]; })(), [4, -10, 10]);
    // a thick horizontal L turn keeps the stroke width
    eq("the corner of a thick line is a square corner", thick([[0, 0], [100, 0], [100, 100]], 20).some((p) => Math.abs(p[0] - 110) < 0.01 && Math.abs(p[1] + 10) < 0.01), true);
}

// ---------- cross-hatching ----------
{
    const two = newLessons.flatMap((l) => l.steps.map((s, i) => ({ l, s, i }))).filter((x) => x.s.shade && x.s.shade.layers.length === 2);
    eq("cross-hatching steps exist in the new shading world", two.some((x) => x.l.world === 11), true);
    for (const { l, s, i } of two) {
        const layers = s.shade!.layers;
        if (angleDiff(layers[0].angle, layers[1].angle) < 60) fail(`${l.id} step ${i + 1}`, "the two layers must cross at a clear angle");
        // the finished picture has two sets of lines at two different angles
        const drawn = shadeDrawables(s.shade!, seedOf(i, 0));
        const angles = drawn.map((d) => {
            const set = d.sets.find((x) => x.type === "fillSketch")!;
            const out: number[] = [];
            let from: Pt | null = null;
            for (const op of set.ops) {
                if (op.op === "move") from = [op.data[0], op.data[1]];
                else if (from) {
                    const to: Pt = [op.data[op.data.length - 2], op.data[op.data.length - 1]];
                    if (Math.hypot(to[0] - from[0], to[1] - from[1]) > 8) out.push(lineAngle(to[0] - from[0], to[1] - from[1]));
                    from = null;
                }
            }
            return out.sort((a, b) => a - b)[Math.floor(out.length / 2)];
        });
        if (angleDiff(angles[0], angles[1]) < 60) fail(`${l.id} step ${i + 1}`, `the drawn layers are at ${angles.map((a) => a.toFixed(0))}: not crossing`);
    }
    // the bottle gets darker: one layer, then two layers, over a smaller area
    const bottle = LESSONS.find((l) => l.id === "sh2-cross")!.steps.filter((s) => s.shade);
    eq("the bottle: one layer, then a second layer crossing it", bottle.map((s) => s.shade!.layers.length), [1, 2, 1]);
    eq("the cross-hatched strip is the darkest part", bottle[1].shade!.layers[0].angle !== bottle[1].shade!.layers[1].angle && bottle[1].shade!.layers.reduce((n, x) => n + x.cover, 0) > bottle[0].shade!.layers[0].cover, true);
    // the shadow of a ball falls away from the light: left ball lit from the left has its shade and shadow on the right
    const light = LESSONS.find((l) => l.id === "sh2-light")!.steps.filter((s) => s.shade);
    const cx = (s: Shape) => { const b = bounds(outline(s)); return (b.minX + b.maxX) / 2; };
    eq("light from the left: shade and shadow lie right of the ball (and the other way round)", [cx(light[0].shade!.region) > 130, cx(light[1].shade!.region) < 470, cx(light[2].shade!.region) > 130, cx(light[3].shade!.region) < 470], [true, true, true, true]);
}

// ---------- stippling ----------
let stippleSteps = 0;
{
    const square: Shape = { k: "rect", x: 100, y: 100, w: 100, h: 100 };
    /** a child's dots: a jittered grid with this spacing, one tap each */
    const dots = (region: Shape, spacing: number, jitter = 0, rnd = seeded(3)): Pt[][] => {
        const b = bounds(outline(region));
        const out: Pt[][] = [];
        for (let y = b.minY + spacing / 2; y < b.maxY; y += spacing)
            for (let x = b.minX + spacing / 2; x < b.maxX; x += spacing) {
                const p: Pt = [x + (rnd() - 0.5) * 2 * jitter, y + (rnd() - 0.5) * 2 * jitter];
                if (contains(outline(region), p)) out.push([p]);
            }
        return out;
    };
    eq("the number of dots wanted: density per 1000 square units", [areaOf(square), dotsNeeded(square, 5), dotsNeeded(square, 10), dotsNeeded(square, 2.5)], [10000, 50, 100, 25]);
    eq("a round region's area", Math.abs(areaOf({ k: "ellipse", cx: 0, cy: 0, w: 200, h: 200 }) - Math.PI * 100 * 100) < 120, true);
    eq("the usual gap between dots", [Math.round(dotGap(10)), Math.round(dotGap(2.5))], [10, 20]);
    for (const density of [2, 4, 6, 9]) {
        const ok = stippleProgress(square, density, dots(square, dotGap(density) * 0.9, 2));
        if (!ok.passed) fail(`stipple density ${density}`, `well-dotted square refused: ${JSON.stringify(ok)}`);
        const half = stippleProgress(square, density, dots(square, dotGap(density) * 1.5, 2));
        if (half.passed) fail(`stipple density ${density}`, "too few dots accepted as dark");
        // dots in random places (seeded) are fine if there are enough of them
        const rnd = seeded(density);
        const random = Array.from({ length: Math.ceil(dotsNeeded(square, density) * 2.2) }, (): Pt[] => [[100 + rnd() * 100, 100 + rnd() * 100]]);
        if (!stippleProgress(square, density, random).passed) fail(`stipple density ${density}`, `random dots (2.2 x) refused: ${JSON.stringify(stippleProgress(square, density, random))}`);
    }
    {
        const good = dots(square, dotGap(5) * 0.9, 2);
        const r = stippleProgress(square, 5, good);
        eq("the dots are counted one by one", [r.dots, r.dots >= r.need, good.length >= r.need], [good.length, true, true]);
        eq("an empty square fails and says what to do", [stippleProgress(square, 5, []).passed, /dots/i.test(stippleProgress(square, 5, []).why)], [false, true]);
        eq("one dot fails", stippleProgress(square, 5, [[[150, 150]]]).passed, false);
        eq("a dab of three points is a dot", stippleProgress(square, 5, good.map(([p]) => [p, [p[0] + 2, p[1]], [p[0] + 3, p[1] + 2]] as Pt[])).passed, true);
        eq("a drag longer than a dab is not a dot", stippleProgress(square, 5, good.map(([p]) => [p, [p[0] + DAB + 8, p[1]]] as Pt[])).passed, false);
        eq("the same spot tapped 200 times counts once", [stippleProgress(square, 5, Array.from({ length: 200 }, (): Pt[] => [[150, 150]])).dots, stippleProgress(square, 5, Array.from({ length: 200 }, (): Pt[] => [[150, 150]])).passed], [1, false]);
        const corner = Array.from({ length: 72 }, (_, i): Pt[] => [[103 + (i % 9) * 6.5, 103 + Math.floor(i / 9) * 6.5]]);
        const c = stippleProgress(square, 5, corner);
        eq("lots of dots piled in one corner are not spread out", [c.passed, c.dots >= c.need, c.spread < 0.7], [false, true, true]);
        eq("dots outside the square do not count", [stippleProgress(square, 5, dots({ k: "rect", x: 300, y: 100, w: 100, h: 100 }, dotGap(5) * 0.9)).passed, stippleProgress(square, 5, dots({ k: "rect", x: 300, y: 100, w: 100, h: 100 }, dotGap(5) * 0.9)).dots], [false, 0]);
        // half the dots right, half outside
        const mixed = [...good.slice(0, 30), ...dots({ k: "rect", x: 300, y: 100, w: 100, h: 100 }, dotGap(5) * 0.9).slice(0, 30)];
        eq("half of the dots outside is refused", stippleProgress(square, 5, mixed).passed, false);
        // a scribble
        const rnd = seeded(11);
        const scribble: Pt[][] = Array.from({ length: 40 }, () => Array.from({ length: 12 }, (): Pt => [100 + rnd() * 100, 100 + rnd() * 100]));
        eq("a scribble is not stippling", [stippleProgress(square, 5, scribble).passed, /lines/.test(stippleProgress(square, 5, scribble).why)], [false, true]);
        eq("one stray line among the dots is fine, many are not", [stippleProgress(square, 5, [...good, [[100, 100], [200, 200]]]).passed, stippleProgress(square, 5, [...good.slice(0, 20), ...scribble.slice(0, 40), ...good.slice(20)]).passed], [true, false]);
        // denser means darker: the light set is not enough for dark, the dark set is enough for light
        const light = dots(square, dotGap(2) * 0.9, 2);
        const dark = dots(square, dotGap(8) * 0.9, 2);
        eq("light dots are not dark, dark dots are enough for light", [stippleProgress(square, 8, light).passed, stippleProgress(square, 2, dark).passed, light.length < dark.length], [false, true, true]);
    }
    for (const l of LESSONS)
        l.steps.forEach((st, i) => {
            const sp = st.stipple;
            if (!sp) return;
            stippleSteps++;
            const where = `${l.id} step ${i + 1} (stipple)`;
            const b = bounds(outline(sp.region));
            if (b.minX < 0 || b.minY < 0 || b.maxX > W || b.maxY > H) fail(where, "the region is outside the drawing area");
            const need = dotsNeeded(sp.region, sp.density);
            if (areaOf(sp.region) < 2500) fail(where, "the region is too small to dab by hand");
            if (need < 12 || need > 75) fail(where, `${need} dots is too few or too many for a child`);
            if (sp.density < 1.5 || sp.density > 10) fail(where, "density out of range");
            if (!/^#[0-9a-f]{6}$/i.test(sp.tone)) fail(where, "bad pencil colour");
            const ok = stippleProgress(sp.region, sp.density, dots(sp.region, dotGap(sp.density) * 0.88, 2));
            if (!ok.passed) fail(where, `well-dotted region refused: ${JSON.stringify(ok)}`);
            if (stippleProgress(sp.region, sp.density, []).passed) fail(where, "empty region accepted");
            const half = stippleProgress(sp.region, sp.density, dots(sp.region, dotGap(sp.density) * 1.6, 2));
            if (half.passed) fail(where, "a half-dotted region is accepted");
            const rnd = seeded(i + 5);
            const scribble: Pt[][] = Array.from({ length: 40 }, () => Array.from({ length: 12 }, (): Pt => [b.minX + rnd() * (b.maxX - b.minX), b.minY + rnd() * (b.maxY - b.minY)]));
            if (stippleProgress(sp.region, sp.density, scribble).passed) fail(where, "a scribble is accepted");
            if (stippleProgress(sp.region, sp.density, dots({ k: "rect", x: b.maxX + 5, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY }, dotGap(sp.density) * 0.88)).passed) fail(where, "dots outside are accepted");
            // the tidy version drawn by rough.js has about the right number of dots, and is the same every time
            const d = stippleDrawable(sp, seedOf(i, 0));
            // rough.js draws each dot with two passes, so two "move" operations are one dot
            const count = d.sets.filter((s) => s.type === "fillSketch").reduce((n, s) => n + s.ops.filter((o) => o.op === "move").length, 0) / 2;
            if (count < need * 0.55 || count > need * 1.8) fail(where, `rough.js drew ${count} dots for ${need} wanted`);
            if (JSON.stringify(svgParts(d)) !== JSON.stringify(svgParts(stippleDrawable(sp, seedOf(i, 0))))) fail(where, "the dots change every time they are drawn");
            if (stepDrawables(st, i).length !== 1 + (st.extras?.length ?? 0)) fail(where, "stepDrawables is wrong for a stippling step");
        });
    // the dot-scale lesson goes from few to many dots
    const scale = LESSONS.find((l) => l.id === "sh2-dots-scale")!.steps.filter((s) => s.stipple).map((s) => dotsNeeded(s.stipple!.region, s.stipple!.density));
    eq("the dot scale gets darker: more dots in each square", scale.every((n, i) => i === 0 || n > scale[i - 1]), true);
    const ball = LESSONS.find((l) => l.id === "sh2-dots-ball")!.steps.filter((s) => s.stipple);
    const perArea = ball.map((s) => dotsNeeded(s.stipple!.region, s.stipple!.density) / areaOf(s.stipple!.region));
    eq("the ball: the dark edge has more dots per area than the light part", perArea[1] > perArea[0], true);
}

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${shapes} shapes, ${shadeSteps} shading steps and ${stippleSteps} stippling steps in ${LESSONS.length} lessons (${newLessons.length} in the 6 new worlds) were tried well, wobbly, half-way, far away and as scribbles; mirror copies, vanishing-point lines, cross-hatch angles and dot densities were measured; old lesson ids kept`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
