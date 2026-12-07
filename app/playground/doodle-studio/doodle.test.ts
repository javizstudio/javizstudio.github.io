// Checks Doodle Studio without a browser: that a good trace is accepted and a bad one is turned away (for EVERY shape in
// EVERY lesson), that the shapes in a step cannot be mixed up, that the lessons are well made, and that rough.js draws them.
// Run with: npm run test:doodle
import { EASY, FINE, H, W, angleDiff, bounds, contains, length, levelFor, lineAngle, matchStroke, outline, resample, shadeProgress, trace, type Pt, type Shape } from "./geometry";
import { LESSONS, WORLDS } from "./lessons";
import { layoutMeme } from "./meme";
import { drawable, guide, sceneParts, seedOf, shadeDrawables, stepDrawables, svgParts } from "./render";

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
const FORBIDDEN = /potter|hogwarts|gryffindor|slytherin|hufflepuff|ravenclaw|expecto|quidditch|dumbledore|voldemort|hermione|weasley|hagrid|dobby|buckbeak|malfoy|draco|muggle|leviosa|levi-o-sa/i;
for (const l of LESSONS) {
    const where = `lesson ${l.id}`;
    if (l.world < 0 || l.world >= WORLDS.length) fail(where, "bad world");
    if (!l.title || !l.skill || !l.tip || l.tip.length < 30) fail(where, "missing text");
    if (l.steps.length < 2) fail(where, "fewer than 2 steps");
    if (FORBIDDEN.test(JSON.stringify(l))) fail(where, "uses a trademarked name");
    for (const [i, st] of l.steps.entries()) {
        if (!st.say || st.say.length > 100) fail(where, `step ${i + 1}: the instruction is missing or too long`);
        if (!st.shapes.length && !st.shade) fail(where, `step ${i + 1} has nothing to draw`);
        if (st.shapes.length && st.shade) fail(where, `step ${i + 1} both traces and shades`);
        if (!(st.style.stroke === "none" || /^#[0-9a-f]{6}$/i.test(st.style.stroke)) || (st.style.fill && !/^#[0-9a-f]{6}$/i.test(st.style.fill))) fail(where, `step ${i + 1}: bad colour`);
        if (st.text && (st.text.x < 0 || st.text.x > W || st.text.y < 0 || st.text.y > H || !st.text.t)) fail(where, `step ${i + 1}: bad text`);
    }
    if (l.story) {
        if (!l.story || l.story.captions.length < 3) fail(where, "a story needs at least 3 captions");
        for (const c of l.story?.captions ?? []) if (c.some((t) => !t || t.length > 40)) fail(where, `caption too long or empty: ${c}`);
        if (l.steps.length < 8) fail(where, "a story scene should have at least 8 steps");
    }
}
eq("the pencil shading lessons come before the stories", [...new Set(LESSONS.filter((l) => l.steps.some((s) => s.shade)).map((l) => l.world))], [3]);
eq("the story lessons are in the story world and wizard school", [...new Set(LESSONS.filter((l) => l.story).map((l) => l.world))], [4, 5]);
// ---------- Wizard school (an easy level) ----------
{
    const wiz = LESSONS.filter((l) => l.world === 5);
    eq("wizard school is world 6", WORLDS[5].title, "Wizard school");
    eq("wizard school has its seven characters", wiz.map((l) => l.id), ["wiz-headmaster", "wiz-redhead", "wiz-clever", "wiz-hippogriff", "wiz-elf", "wiz-giant", "wiz-rival"]);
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
    const people = LESSONS.filter((l) => l.world === 6);
    eq("people in action is the last world", WORLDS.length - 1, 6);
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
            if (s.extras?.length && stepDrawables(s, i).length !== s.shapes.length + (s.shade ? s.shade.layers.length : 0) + s.extras.length) fail(`${l.id} step ${i + 1}`, "extras are not drawn");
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

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${shapes} shapes and ${shadeSteps} shading steps in ${LESSONS.length} lessons were tried well, wobbly, half-way, far away and as scribbles; rough.js drew them all, hatching at the right angle`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
