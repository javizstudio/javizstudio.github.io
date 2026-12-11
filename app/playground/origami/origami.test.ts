// Tests for the origami paper model, the models, and the levels.
// Run: npx tsx app/playground/origami/origami.test.ts
import { ARROW_MEANING, LEVELS, orderSteps, quizOrder, shuffleNotSorted, solved, startState, starsFor, type Level, type State } from "./levels";
import { stepFrame } from "./diagram";
import { area, bisector, dist, hull, inside, lineThrough, reflect, side, type Pt } from "./geometry";
import { ALL } from "./models";
import { bbox, foldPaper, frameOf, outline, silhouetteArea, squarePaper, totalArea, turnPaper, type Layer, type Paper } from "./paper";

let failures = 0;
let checks = 0;
const ok = (cond: boolean, msg: string) => {
    checks++;
    if (!cond) {
        failures++;
        console.log(`✗ ${msg}`);
    }
};
const near = (a: number, b: number, tol: number, msg: string) => ok(Math.abs(a - b) <= tol, `${msg}: got ${a.toFixed(3)}, expected ${b.toFixed(3)}`);
const nearPt = (a: Pt, b: Pt, tol: number, msg: string) => ok(dist(a, b) <= tol, `${msg}: got ${a.map((x) => x.toFixed(2))}, expected ${b.map((x) => x.toFixed(2))}`);

// ---------- reflection maths ----------
let reflections = 0;
for (let i = 0; i < 40; i++) {
    const a: Pt = [(i * 37) % 91, (i * 53) % 83];
    const b: Pt = [20 + ((i * 29) % 70), 5 + ((i * 17) % 90)];
    if (dist(a, b) < 1) continue;
    const ln = lineThrough(a, b);
    const q: Pt = [(i * 13) % 100, (i * 7) % 100];
    const r = reflect(ln, q);
    const rr = reflect(ln, r);
    nearPt(rr, q, 1e-9, "reflecting twice gives the point back");
    near(side(ln, q), -side(ln, r), 1e-9, "a mirror image is on the other side at the same distance");
    near(dist(q, a), dist(r, a), 1e-9, "reflection keeps distances");
    nearPt(reflect(ln, a), a, 1e-9, "a point on the line stays");
    reflections += 1;
    const bis = bisector(q, r);
    if (dist(q, r) > 1e-6) nearPt(reflect(bis, q), r, 1e-9, "folding a onto b creases along the bisector");
}

// ---------- fold a square corner to corner ----------
const sq = squarePaper(true);
const tri = foldPaper(sq, { line: bisector([0, 100], [100, 0]), moving: side(bisector([0, 100], [100, 0]), [0, 100]) >= 0 ? 1 : -1, kind: "valley" });
const triHull = outline(tri);
near(totalArea(tri), 10000, 1e-6, "folding keeps the total area of all layers");
near(silhouetteArea(tri, 300), 5000, 60, "a square folded corner to corner covers half the area");
ok(triHull.length === 3, "corner to corner gives a triangle (3 corners)");
const sides = triHull.map((p, i) => dist(p, triHull[(i + 1) % 3])).sort((a, b) => a - b);
near(sides[0], 100, 1e-6, "triangle leg");
near(sides[1], 100, 1e-6, "triangle leg");
near(sides[2], 100 * Math.SQRT2, 1e-6, "triangle long side");
near(tri.layers.length, 2, 0, "two layers after one fold");

// ---------- layer order ----------
const two: Paper = { layers: [{ poly: [[0, 0], [100, 0], [100, 100], [0, 100]], front: true, creases: [] }, { poly: [[0, 0], [100, 0], [100, 100], [0, 100]], front: false, creases: [] }] };
const halfLine = lineThrough([50, 0], [50, 100]);
const valley = foldPaper(two, { line: halfLine, moving: side(halfLine, [10, 50]) >= 0 ? 1 : -1, kind: "valley" });
ok(valley.layers.map((l) => l.front).join() === "true,false,true,false", `valley fold stacks the moved layers on top, in reverse order (${valley.layers.map((l) => l.front)})`);
const mountain = foldPaper(two, { line: halfLine, moving: side(halfLine, [10, 50]) >= 0 ? 1 : -1, kind: "mountain" });
ok(mountain.layers.map((l) => l.front).join() === "true,false,true,false" && mountain.layers[2].poly.every((p) => p[0] >= 50 - 1e-9 && p[0] <= 100 + 1e-9), "mountain fold puts the moved layers underneath");
const topOnly = foldPaper(two, { line: halfLine, moving: side(halfLine, [10, 50]) >= 0 ? 1 : -1, kind: "valley", count: 1 });
near(topOnly.layers.length, 3, 0, "folding only the top layer leaves the lower layer whole");
near(totalArea(topOnly), 20000, 1e-6, "area kept when only the top layer folds");
const flipped = turnPaper(turnPaper(two, "horizontal"), "horizontal");
ok(flipped.layers.every((l, i) => l.front === two.layers[i].front && Math.abs(area(l.poly) - 10000) < 1e-6), "turning over twice gives the same paper");
const once = turnPaper(two, "horizontal");
ok(once.layers[0].front === !two.layers[1].front, "turning over reverses the stack and flips the colours");

// ---------- every model ----------
const ids = new Set<string>();
let steps = 0;
let flat = 0;
let keyframes = 0;
const pictureSteps: string[] = [];
const sig = (p: Paper) => p.layers.map((l) => l.poly.map((q) => q.map((x) => x.toFixed(3)).join(",")).join(";") + (l.front ? "F" : "B")).join("|");
for (const m of ALL) {
    ok(!ids.has(m.id), `model id ${m.id} is unique`);
    ids.add(m.id);
    ok(m.steps.length >= 3, `${m.id} has at least 3 steps`);
    ok(m.name.length > 2 && m.blurb.length > 10 && /^#[0-9a-f]{6}$/i.test(m.colour), `${m.id} has a name, a blurb and a colour`);
    const texts = new Set<string>();
    m.steps.forEach((s, i) => {
        steps++;
        const tag = `${m.id} step ${i + 1}`;
        ok(s.text.length >= 12 && s.text.length <= 230 && /[.!?]$/.test(s.text), `${tag} has an instruction that is a short sentence`);
        ok(s.tip.length >= 12 && s.tip.length <= 260, `${tag} has a tip`);
        texts.add(s.text);
        ok(i === 0 || sig(m.steps[i - 1].after) === sig(s.before), `${tag} starts where the last step ended`);
        const a0 = totalArea(s.before);
        const a1 = totalArea(s.after);
        if (s.keyframe) {
            keyframes++;
            // a keyframe is either the same paper as real folds would give (area kept) or a pre-drawn picture of the finished model
            if (Math.abs(a1 - a0) > 0.01 * a0) {
                pictureSteps.push(tag);
                ok(i === m.steps.length - 1, `${tag}: only the last step may be a pre-drawn picture (area ${a0.toFixed(0)} -> ${a1.toFixed(0)})`);
            }
        } else {
            flat++;
            near(a1, a0, 1e-6 * a0 + 1e-6, `${tag}: the total paper area is kept`);
        }
        if (s.fold) {
            const f = s.fold;
            ok(!!s.chord && dist(s.chord[0], s.chord[1]) > 1, `${tag}: the fold line lies on the paper (chord ${s.chord ? dist(s.chord[0], s.chord[1]).toFixed(1) : "none"})`);
            if (s.chord) {
                const mid: Pt = [(s.chord[0][0] + s.chord[1][0]) / 2, (s.chord[0][1] + s.chord[1][1]) / 2];
                ok(s.before.layers.some((l) => inside(l.poly, mid) || l.poly.some((q) => dist(q, mid) < 1e-6)), `${tag}: the middle of the fold line is on a layer`);
                // both ends touch the paper edge
                for (const e of s.chord) ok(s.before.layers.some((l) => l.poly.some((q, k) => segDist(e, q, l.poly[(k + 1) % l.poly.length]) < 1e-6)), `${tag}: the fold line ends on the edge of the paper`);
            }
            const movedArea = s.before.layers.reduce((acc, l) => acc + sideArea(l, f.line, f.moving), 0);
            ok(movedArea > 1, `${tag}: some paper moves`);
            if (s.op === "fold") ok(s.arrow === f.kind, `${tag}: the arrow matches the fold kind`);
            if (s.op === "crease") ok(s.arrow === "fold-unfold", `${tag}: a crease uses the fold and unfold arrow`);
            if (s.op === "fold") ok(sig(foldPaper(s.before, f)) === sig(s.after), `${tag}: replaying the fold gives the same paper`);
        }
        if (s.op === "turn") ok(s.arrow === "turn", `${tag}: turning over has the turn arrow`);
        // frames at the start and the end of the step match the before and after paper
        ok(sig({ layers: stepFrame(s, 0).layers }) === sig(s.before), `${tag}: animation starts on the before paper`);
        ok(sig({ layers: stepFrame(s, 1).layers }) === sig(s.after), `${tag}: animation ends on the after paper`);
        for (const u of [0.3, 0.5, 0.7]) {
            const fr = stepFrame(s, u);
            ok(fr.layers.every((l) => l.poly.every((q) => isFinite(q[0]) && isFinite(q[1]))), `${tag}: frame at ${u} has no NaN`);
        }
    });
    ok(texts.size === m.steps.length, `${m.id}: every step has its own wording`);
    if (m.decor) ok(m.decor(m.steps[m.steps.length - 1].after).length > 0, `${m.id}: has face details`);
}

function segDist(p: Pt, a: Pt, b: Pt): number {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    return dist(p, [a[0] + dx * t, a[1] + dy * t]);
}
function sideArea(l: Layer, ln: ReturnType<typeof lineThrough>, sign: 1 | -1): number {
    let s = 0;
    const pts = l.poly.filter((q) => sign * side(ln, q) > 1e-6);
    // a layer has paper on the moving side when any corner is strictly on that side
    if (pts.length) s = area(l.poly);
    return s;
}

// ---------- animation: the flap shortens as it turns ----------
{
    const m = ALL.find((x) => x.id === "valley-mountain")!;
    const s = m.steps[0];
    const movedArea = (u: number) => {
        const fr = stepFrame(s, u);
        const l = fr.layers[fr.layers.length - 1];
        return area(l.poly);
    };
    const span = 0.82 - 0.2;
    const at = (a: number) => 0.2 + span * a;
    near(movedArea(at(0.0001)), 5000, 20, "flap at the start of a fold has its full area");
    near(movedArea(at(0.5)), 0, 5, "flap seen edge-on at the half-way point has no area");
    near(movedArea(at(0.25)), 5000 * Math.cos(Math.PI * 0.25), 20, "flap at 45 degrees is foreshortened by the cosine");
    near(movedArea(at(0.75)), 5000 * Math.abs(Math.cos(Math.PI * 0.75)), 20, "flap at 135 degrees is foreshortened by the cosine");
    ok(stepFrame(s, at(0.2)).layers[1].front === true && stepFrame(s, at(0.8)).layers[1].front === false, "the flap shows its other side after half way");
}

// ---------- known results ----------
const model = (id: string) => ALL.find((m) => m.id === id)!;
{
    const cup = model("cup");
    const last = cup.steps[cup.steps.length - 2].after; // before the cup opens
    const h = outline(last);
    const w = Math.hypot(...[0, 0]) + bbox(last).x1 - bbox(last).x0;
    const ht = bbox(last).y1 - bbox(last).y0;
    near(w, 100 * (2 - Math.SQRT2), 0.05, "cup: width of the rim");
    near(ht, 100 * (Math.SQRT2 - 1), 0.05, "cup: height after the folds");
    ok(h.length === 4, `cup: the flat cup is a four sided shape (got ${h.length})`);
    const widths = [...h].sort((a, b) => a[1] - b[1]);
    near(Math.abs(widths[0][0] - widths[1][0]), 100 * (2 - Math.SQRT2), 0.05, "cup: the rim is the wide side");
    near(Math.abs(widths[2][0] - widths[3][0]), 2 * (3 - 2 * Math.SQRT2) * 100 * Math.SQRT1_2, 0.05, "cup: the bottom is the narrow side");
    near(silhouetteArea(last, 400), ((100 * (2 - Math.SQRT2) + 2 * (3 - 2 * Math.SQRT2) * 100 * Math.SQRT1_2) / 2) * 100 * (Math.SQRT2 - 1), 15, "cup: area of the flat cup");
    near(totalArea(last), 10000, 1e-6, "cup: all paper is still there");
}
{
    const plane = model("plane");
    const dart = plane.steps[4].after;
    const h = outline(dart);
    // independent maths: the creases leave the nose at 22.5 degrees from the middle line;
    // the paper that is folded over pokes a little below the bottom edge
    const t8 = Math.tan(Math.PI / 8);
    const u: Pt = [-Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)];
    const v: Pt = [-50, 100];
    const k = 2 * (v[0] * u[0] + v[1] * u[1]);
    const tipL: Pt = [50 + k * u[0] - v[0], k * u[1] - v[1]];
    const want: Pt[] = [[50, 0], [50 - 100 * t8, 100], [50 + 100 * t8, 100], tipL, [100 - tipL[0], tipL[1]]];
    ok(h.length === 5, `plane: the dart outline has 5 corners (got ${h.length})`);
    ok(want.every((w) => h.some((p) => dist(p, w) < 0.01)), "plane: the nose is at the top, the creases meet the bottom edge at 22.5 degrees, and the folded corners poke out below");
    near(area(hull(want)), area(h), 0.01, "plane: area of the dart outline");
}
{
    const p = model("preliminary-base").steps.at(-1)!.after;
    near(silhouetteArea(p, 300), 2500, 30, "preliminary base: a square of side 50");
    near(p.layers.length, 4, 0, "preliminary base: four layers");
    near(totalArea(p), 10000, 1e-6, "preliminary base: no paper lost");
    const b = bbox(p);
    near(b.x1 - b.x0, 50 * Math.SQRT2, 0.01, "preliminary base: width is the diagonal of a side-50 square");
    ok(p.layers.every((l) => Math.abs(area(l.poly) - 2500) < 1e-6), "preliminary base: every layer is a full square");
}
{
    const p = model("waterbomb-base").steps.at(-1)!.after;
    near(silhouetteArea(p, 300), 2500, 30, "waterbomb base: a triangle with a base of 100 and height 50");
    const b = bbox(p);
    near(b.x1 - b.x0, 100, 1e-6, "waterbomb base: bottom edge is one paper side");
    near(b.y1 - b.y0, 50, 1e-6, "waterbomb base: height is half a side");
}
{
    const t = model("fortune-teller");
    near(silhouetteArea(t.steps[3].after, 300), 5000, 40, "fortune teller: four corners to the middle halve the area");
    near(silhouetteArea(t.steps[8].after, 300), 2500, 30, "fortune teller: eight corner folds leave a quarter");
}
{
    const c = model("crane");
    const bird = c.steps[c.steps.findIndex((s) => s.text.startsWith("This is the bird base"))].before;
    const b = bbox(bird);
    near(b.y1 - b.y0, 100, 0.01, "crane: bird base is as tall as one paper side");
    near(totalArea(bird), 10000, 1e-6, "crane: bird base keeps all the paper");
    const narrow = c.steps.at(-3)!.before;
    near(bbox(narrow).x1 - bbox(narrow).x0, 100 * (Math.SQRT2 - 1), 0.5, "crane: the legs are as wide as the base of the petals");
}
{
    // the kite base ends with a 45 degree point
    const k = model("kite-base").steps.at(-1)!.after;
    const h = outline(k);
    const top = h.reduce((a, p) => (p[1] < a[1] ? p : a));
    const nbrs = h.filter((p) => p !== top).sort((a, b) => dist(a, top) - dist(b, top)).slice(0, 2);
    const v1: Pt = [nbrs[0][0] - top[0], nbrs[0][1] - top[1]];
    const v2: Pt = [nbrs[1][0] - top[0], nbrs[1][1] - top[1]];
    const ang = Math.acos((v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2)));
    near((ang * 180) / Math.PI, 45, 0.1, "kite base: the top point is 45 degrees");
    near(totalArea(k), 10000, 1e-6, "kite base: area kept");
}
{
    // hull helper against a known set
    const hh = hull([[0, 0], [10, 0], [10, 10], [0, 10], [5, 5]]);
    ok(hh.length === 4, "hull ignores inner points");
}

// ---------- levels and quizzes ----------
const levelIds = new Set<string>();
let wrongRejected = 0;
let orderPerms = 0;
const perms = (n: number): number[][] => (n <= 1 ? [[0]] : perms(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)])));
const solutionOf = (l: Level): State => {
    switch (l.kind) {
        case "learn":
            return { kind: "learn", watched: true, answer: l.quiz.answer };
        case "order":
            return { kind: "order", order: Array.from({ length: l.count }, (_, i) => i) };
        case "lines":
            return { kind: "lines", pick: l.answer };
        case "arrow":
            return { kind: "arrow", pick: l.answer };
    }
};
for (const l of LEVELS) {
    ok(!levelIds.has(l.id), `level id ${l.id} is unique`);
    levelIds.add(l.id);
    ok(l.world >= 0 && l.world <= 4 && l.title.length > 3, `${l.id} has a world and a title`);
    ok(solved(l, solutionOf(l)), `${l.id}: the solution solves it`);
    ok(!solved(l, startState(l)), `${l.id}: the start state is not solved`);
    if (l.kind === "learn") {
        const m = ALL.find((x) => x.id === l.model);
        ok(!!m, `${l.id}: model ${l.model} exists`);
        ok(new Set(l.quiz.options).size === 3 && l.quiz.options.every((o) => o.length > 1), `${l.id}: three different answers`);
        ok(l.quiz.answer >= 0 && l.quiz.answer <= 2, `${l.id}: answer index is valid`);
        ok(l.quiz.q.endsWith("?"), `${l.id}: the question ends with a question mark`);
        const order = quizOrder(l.id);
        ok([...order].sort().join() === "0,1,2" && !order.every((v, i) => v === i), `${l.id}: answers are shuffled`);
        // answering without watching never solves
        ok(!solved(l, { kind: "learn", watched: false, answer: l.quiz.answer }), `${l.id}: must watch first`);
        for (let k = 0; k < 3; k++) {
            if (k === l.quiz.answer) continue;
            ok(!solved(l, { kind: "learn", watched: true, answer: k }), `${l.id}: wrong answer ${k} is rejected`);
            wrongRejected++;
        }
        ok(!solved(l, { kind: "learn", watched: true, answer: null }), `${l.id}: no answer is rejected`);
    }
    if (l.kind === "order") {
        const m = ALL.find((x) => x.id === l.model)!;
        ok(l.count >= 3 && l.from + l.count <= m.steps.length, `${l.id}: steps are inside the model`);
        const t = orderSteps(l).map((i) => m.steps[i].text);
        ok(new Set(t).size === t.length, `${l.id}: step texts differ`);
        const start = startState(l);
        ok(start.kind === "order" && [...start.order].sort((a, b) => a - b).every((v, i) => v === i), `${l.id}: start is a shuffle of the steps`);
        for (const p of perms(l.count)) {
            if (p.every((v, i) => v === i)) continue;
            ok(!solved(l, { kind: "order", order: p }), `${l.id}: order ${p} is rejected`);
            orderPerms++;
        }
    }
    if (l.kind === "lines") {
        const want = /mountain|backwards/.test(l.question) ? "mountain" : /valley/.test(l.question) ? "valley" : "";
        ok(l.lines[l.answer] === want, `${l.id}: the right line is the ${want}`);
        ok(new Set(l.lines).size === 3, `${l.id}: three different lines`);
        for (let k = 0; k < 3; k++) {
            if (k === l.answer) continue;
            ok(!solved(l, { kind: "lines", pick: k }), `${l.id}: wrong line ${k} is rejected`);
            wrongRejected++;
        }
    }
    if (l.kind === "arrow") {
        ok(new Set(l.options).size === 3, `${l.id}: three different meanings`);
        ok(l.options[l.answer] === ARROW_MEANING[l.arrow], `${l.id}: the answer is the real meaning`);
        const used = ALL.some((m) => m.steps.some((s) => s.arrow === l.arrow)) || l.arrow === "valley";
        ok(used, `${l.id}: the arrow appears in a model`);
        for (let k = 0; k < 3; k++) {
            if (k === l.answer) continue;
            ok(!solved(l, { kind: "arrow", pick: k }), `${l.id}: wrong meaning ${k} is rejected`);
            wrongRejected++;
        }
    }
}
// every model has a level that teaches it
for (const m of ALL) ok(LEVELS.some((l) => l.kind === "learn" && l.model === m.id), `${m.id} has a learn level`);
ok(starsFor(0) === 3 && starsFor(1) === 2 && starsFor(2) === 2 && starsFor(3) === 1 && starsFor(30) === 1, "stars go down with mistakes");
ok(shuffleNotSorted(2, 1).join() === "1,0", "a two item shuffle is never sorted");
for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) ok(!shuffleNotSorted(4, seed).every((v, i) => v === i), "shuffles are never sorted");
ok(frameOf(squarePaper()).layers.length === 1, "a new paper is one layer");

if (failures) {
    console.log(`${failures} of ${checks} checks failed`);
    process.exit(1);
}
console.log(`all good: ${ALL.length} lessons and models with ${steps} steps (${flat} real folds, ${keyframes} keyframes, ${pictureSteps.length} finished pictures), ${LEVELS.length} levels solvable and not solved at the start, ${wrongRejected + orderPerms} wrong answers rejected, ${reflections} reflection checks, ${checks} checks`);
