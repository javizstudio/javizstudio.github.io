// Checks Doodle Studio without a browser: that a good trace is accepted and a bad one is turned away (for EVERY shape in
// EVERY lesson), that the shapes in a step cannot be mixed up, that the lessons are well made, and that rough.js draws them.
// Run with: npm run test:doodle
import { EASY, FINE, H, W, bounds, length, levelFor, matchStroke, outline, resample, trace, type Pt, type Shape } from "./geometry";
import { LESSONS, WORLDS } from "./lessons";
import { layoutMeme } from "./meme";
import { drawable, guide, sceneParts, seedOf, svgParts } from "./render";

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
const FORBIDDEN = /potter|hogwarts|gryffindor|expecto|quidditch|dumbledore|voldemort|hermione|muggle/i;
for (const l of LESSONS) {
    const where = `lesson ${l.id}`;
    if (l.world < 0 || l.world >= WORLDS.length) fail(where, "bad world");
    if (!l.title || !l.skill || !l.tip || l.tip.length < 30) fail(where, "missing text");
    if (l.steps.length < 2) fail(where, "fewer than 2 steps");
    if (FORBIDDEN.test(JSON.stringify(l))) fail(where, "uses a trademarked name");
    for (const [i, st] of l.steps.entries()) {
        if (!st.say || st.say.length > 100) fail(where, `step ${i + 1}: the instruction is missing or too long`);
        if (!st.shapes.length) fail(where, `step ${i + 1} has no shapes`);
        if (!/^#[0-9a-f]{6}$/i.test(st.style.stroke) || (st.style.fill && !/^#[0-9a-f]{6}$/i.test(st.style.fill))) fail(where, `step ${i + 1}: bad colour`);
        if (st.text && (st.text.x < 0 || st.text.x > W || st.text.y < 0 || st.text.y > H || !st.text.t)) fail(where, `step ${i + 1}: bad text`);
    }
    if (l.world === 3 || l.story) {
        if (!l.story || l.story.captions.length < 3) fail(where, "a story needs at least 3 captions");
        for (const c of l.story?.captions ?? []) if (c.some((t) => !t || t.length > 40)) fail(where, `caption too long or empty: ${c}`);
        if (l.steps.length < 8) fail(where, "a story scene should have at least 8 steps");
    }
}
eq("the story lessons are in the last world", LESSONS.filter((l) => l.story).every((l) => l.world === WORLDS.length - 1), true);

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

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: ${shapes} shapes in ${LESSONS.length} lessons were traced well, wobbly, half-way, far away and as scribbles; rough.js drew them all`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
