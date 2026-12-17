// Checks Knot School: the crossing model against textbook facts about knots (trefoil and figure-eight are alternating
// with 3 and 4 crossings, a reef is symmetric and a granny is not, a correct bowline ends inside its eye), that every
// tying sequence is complete, and that every level is solvable, not solved at the start, and rejects wrong answers.
// Run with: npx tsx app/playground/knot-school/knots.test.ts
import { knotCode, prepare, sampleStrand, tieEvents, visibleAt, visitCode, writhe, type KnotDiagram } from "./geometry";
import { KNOTS, knotById } from "./knots";
import { LEVELS, WORLDS, orderSteps, quizOrder, solutionState, solved, startState, tieAnswer, tieEventsFor, tieMoveOk, type Level, type State } from "./levels";

let failed = 0;
let wrongRejected = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const ok = (name: string, cond: boolean) => {
    if (!cond) fail(name);
};
const reject = (name: string, level: Level, s: State) => {
    if (solved(level, s)) fail(`${level.id}: wrong answer accepted (${name})`);
    else wrongRejected++;
};

const ropeCrossings = (d: KnotDiagram) => prepare(d).crossings.filter((c) => d.strands[c.a.strand].kind === "rope" && d.strands[c.b.strand].kind === "rope");
const alternates = (s: string) => [...s].every((ch, i) => i === 0 || ch !== s[i - 1]);

// ---------- textbook facts ----------
{
    const over = knotById("overhand").diagram;
    ok("overhand (trefoil) has 3 crossings", ropeCrossings(over).length === 3);
    ok(`overhand is alternating, got ${visitCode(over, 0)}`, visitCode(over, 0).length === 6 && alternates(visitCode(over, 0)));
    ok("overhand: |writhe| = 3 (all crossings the same hand, it is chiral)", Math.abs(writhe(over)) === 3);
    const f8 = knotById("figure-eight").diagram;
    ok("figure-eight has 4 crossings", ropeCrossings(f8).length === 4);
    ok(`figure-eight is alternating, got ${visitCode(f8, 0)}`, visitCode(f8, 0).length === 8 && alternates(visitCode(f8, 0)));
    ok("figure-eight: writhe 0 (it is the same as its mirror image)", writhe(f8) === 0);
}

// reef vs granny: a reef is symmetric top to bottom (left and right half knots), a granny is not
function mirrorSymmetric(d: KnotDiagram, H = 300) {
    const cs = ropeCrossings(d);
    return cs.every((c) => {
        const top = c.over === "a" ? c.a.strand : c.b.strand;
        return cs.some((m) => Math.hypot(m.x - c.x, m.y - (H - c.y)) < 4 && (m.over === "a" ? m.a.strand : m.b.strand) === top);
    });
}
{
    const reef = knotById("reef").diagram;
    const granny = knotById("granny").diagram;
    ok("reef is mirror symmetric (top to bottom)", mirrorSymmetric(reef));
    ok("granny is NOT mirror symmetric", !mirrorSymmetric(granny));
    ok(`reef writhe is 0, got ${writhe(reef)}`, writhe(reef) === 0);
    ok(`granny writhe is not 0, got ${writhe(granny)}`, writhe(granny) !== 0);
    ok("reef and granny have the same crossings, different over/under", ropeCrossings(reef).length === ropeCrossings(granny).length && knotCode(reef) !== knotCode(granny));
    // each rope's two legs pass the other bight the same way in a reef: red's walk reads the same forwards and backwards
    const r = visitCode(reef, 1);
    const g = visitCode(granny, 1);
    ok(`reef: red walk is a palindrome (${r})`, r === [...r].reverse().join(""));
    ok(`granny: red walk is not a palindrome (${g})`, g !== [...g].reverse().join(""));
    const bowR = knotById("bow").diagram;
    const bowG = knotById("bow-granny").diagram;
    ok("reef bow and granny bow differ", knotCode(bowR) !== knotCode(bowG));
}

// bowline: the end must finish inside the eye
function inside(px: number, py: number, poly: { x: number; y: number }[]) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
}
{
    for (const [id, want] of [["bowline", true], ["bowline-wrong", false]] as const) {
        const pts = knotById(id).diagram.strands[0].pts;
        const eye = sampleStrand(pts).filter((s) => s.u >= 10 && s.u <= 17);
        const tail = pts[pts.length - 1];
        ok(`${id}: the end is ${want ? "inside" : "outside"} the eye`, inside(tail[0], tail[1], eye) === want);
    }
    ok("bowline and the wrong bowline differ in their crossing pattern", knotCode(knotById("bowline").diagram) !== knotCode(knotById("bowline-wrong").diagram));
}
// clove hitch: the two ends leave in opposite directions, and the right one traps the end
{
    const d = knotById("clove").diagram;
    const pts = d.strands[1].pts;
    const postX = d.strands[0].pts[0][0];
    ok("clove: standing part on one side of the post, end on the other", pts[0][0] < postX && pts[pts.length - 1][0] > postX);
    ok("clove and the wrong clove differ only in the last tuck", (() => {
        const a = knotCode(d);
        const b = knotCode(knotById("clove-wrong").diagram);
        let diff = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
        return a.length === b.length && diff === 1;
    })());
}
// two half hitches the same way round = a clove hitch on the standing part; the wrong one has a different pattern
ok("two half hitches: right and wrong differ", knotCode(knotById("two-half-hitches").diagram) !== knotCode(knotById("two-half-hitches-wrong").diagram));
ok("figure-eight loop: dressed and crossed differ", knotCode(knotById("figure-eight-loop").diagram) !== knotCode(knotById("figure-eight-loop-wrong").diagram));

// ---------- every diagram: complete, ordered steps, clear crossings ----------
let steps = 0;
let crossings = 0;
for (const k of KNOTS) {
    const d = k.diagram;
    ok(`${k.id}: has at least 2 steps`, d.steps.length >= 2);
    ok(`${k.id}: step texts are filled in`, d.steps.every((s) => s.text.trim().length > 5));
    ok(`${k.id}: start has one value per strand`, d.start.length === d.strands.length && d.steps.every((s) => s.to.length === d.strands.length));
    d.strands.forEach((s, i) => {
        const full = s.fixedFrom ?? s.pts.length - 1;
        let prev = d.start[i];
        for (const st of d.steps) {
            ok(`${k.id}: strand ${s.id} never goes backwards`, st.to[i] >= prev - 1e-9);
            prev = st.to[i];
        }
        ok(`${k.id}: strand ${s.id} is complete at the last step`, Math.abs(d.steps[d.steps.length - 1].to[i] - full) < 1e-9);
        ok(`${k.id}: the first step moves the rope`, d.steps[0].to.some((v, j) => v > d.start[j]));
    });
    const vis0 = visibleAt(d, 0);
    const visEnd = visibleAt(d, d.steps.length);
    ok(`${k.id}: nothing is complete at the start`, vis0.some((v, i) => v < (d.strands[i].fixedFrom ?? d.strands[i].pts.length - 1)));
    ok(`${k.id}: everything is there at the end`, visEnd.every((v, i) => Math.abs(v - (d.strands[i].fixedFrom ?? d.strands[i].pts.length - 1)) < 1e-6));
    for (let t = 0; t < d.steps.length; t += 0.1) {
        const a = visibleAt(d, t);
        const b = visibleAt(d, t + 0.1);
        if (a.some((v, i) => b[i] < v - 1e-9)) {
            fail(`${k.id}: the animation goes backwards at t=${t.toFixed(1)}`);
            break;
        }
    }
    for (const c of prepare(d).crossings) {
        if (d.strands[c.a.strand].kind === "post" && d.strands[c.b.strand].kind === "post") continue;
        crossings++;
        if (c.dz < 0.25) fail(`${k.id}: unclear over/under at (${c.x.toFixed(0)}, ${c.y.toFixed(0)}), heights differ by only ${c.dz.toFixed(2)}`);
    }
    ok(`${k.id}: has crossings`, ropeCrossings(d).length > 0 || d.strands.some((s) => s.kind === "post"));
    steps += d.steps.length;
}

// ---------- levels ----------
ok("level ids are unique", new Set(LEVELS.map((l) => l.id)).size === LEVELS.length);
ok(`at least 30 levels (${LEVELS.length})`, LEVELS.length >= 30);
WORLDS.forEach((w, i) => ok(`world ${w.title} has levels`, LEVELS.some((l) => l.world === i)));
ok("every real knot is taught in a learn level", KNOTS.filter((k) => !k.mistakeOf).every((k) => LEVELS.some((l) => l.kind === "learn" && l.knot === k.id)));
const kinds = new Set(LEVELS.map((l) => l.kind));
ok("all five level kinds are used", kinds.size === 5);

for (const level of LEVELS) {
    const start = startState(level);
    const sol = solutionState(level);
    ok(`${level.id}: solvable with its solution`, solved(level, sol));
    ok(`${level.id}: not solved at the start`, !solved(level, start));
    if (level.kind === "learn") {
        knotById(level.knot);
        const o = level.quiz.options;
        ok(`${level.id}: quiz has 3 different options`, new Set(o).size === 3);
        ok(`${level.id}: quiz answer is valid`, level.quiz.answer >= 0 && level.quiz.answer < 3);
        ok(`${level.id}: quiz order is a permutation`, [...quizOrder(level.id)].sort().join() === "0,1,2");
        for (let a = 0; a < 3; a++) if (a !== level.quiz.answer) reject(`quiz option ${a}`, level, { kind: "learn", watched: true, answer: a });
        reject("right answer but did not watch", level, { kind: "learn", watched: false, answer: level.quiz.answer });
    }
    if (level.kind === "order") {
        const n = orderSteps(level.knot).length;
        ok(`${level.id}: at least 4 steps to order`, n >= 4);
        const st = start as State & { kind: "order" };
        ok(`${level.id}: start order is a permutation`, [...st.order].sort((a, b) => a - b).every((v, i) => v === i));
        reject("reversed", level, { kind: "order", order: Array.from({ length: n }, (_, i) => n - 1 - i) });
        const d = knotById(level.knot).diagram;
        for (let i = 0; i + 1 < n; i++) {
            if (JSON.stringify(d.steps[i].to) === JSON.stringify(d.steps[i + 1].to)) continue;
            const o = Array.from({ length: n }, (_, j) => j);
            [o[i], o[i + 1]] = [o[i + 1], o[i]];
            reject(`swap steps ${i + 1} and ${i + 2}`, level, { kind: "order", order: o });
        }
        reject("too short", level, { kind: "order", order: Array.from({ length: n - 1 }, (_, j) => j) });
    }
    if (level.kind === "spot") {
        ok(`${level.id}: answer is one of the options`, level.options.includes(level.answer));
        ok(`${level.id}: answer is a mistake knot`, !!knotById(level.answer).mistakeOf);
        ok(`${level.id}: the other options are real knots it can be compared with`, level.options.filter((o) => o !== level.answer).every((o) => knotById(o).id === knotById(level.answer).mistakeOf));
        for (const o of level.options) if (o !== level.answer) reject(`pick ${o}`, level, { kind: "spot", pick: o });
    }
    if (level.kind === "pick") {
        ok(`${level.id}: 3 different options`, new Set(level.options).size === 3 && level.options.length === 3);
        ok(`${level.id}: answer is an option`, level.options.includes(level.answer));
        ok(`${level.id}: all options are real knots`, level.options.every((o) => !knotById(o).mistakeOf));
        ok(`${level.id}: has an explanation`, level.why.length > 20);
        for (const o of level.options) if (o !== level.answer) reject(`pick ${o}`, level, { kind: "pick", pick: o });
    }
    if (level.kind === "tie") {
        const ans = tieAnswer(level);
        const ev = tieEventsFor(level);
        ok(`${level.id}: has 3 or more crossings to make`, ans.length >= 3);
        ok(`${level.id}: answer has one move per crossing`, ans.length === ev.length);
        for (let i = 1; i < ev.length; i++) {
            if (Math.hypot(ev[i].x - ev[i - 1].x, ev[i].y - ev[i - 1].y) < 12) fail(`${level.id}: crossings ${i} and ${i + 1} are too close to tell apart`);
            if (ev[i].u - ev[i - 1].u < 0.3) fail(`${level.id}: crossings ${i} and ${i + 1} come too quickly`);
        }
        for (let i = 0; i < ans.length; i++) {
            const wrong = ans[i] === "O" ? "U" : "O";
            if (tieMoveOk(level, ans.slice(0, i), wrong)) fail(`${level.id}: wrong move ${i + 1} accepted`);
            else wrongRejected++;
            if (!tieMoveOk(level, ans.slice(0, i), ans[i] as "O" | "U")) fail(`${level.id}: right move ${i + 1} rejected`);
            reject(`flip move ${i + 1}`, level, { kind: "tie", moves: ans.slice(0, i) + wrong + ans.slice(i + 1) });
        }
        reject("half done", level, { kind: "tie", moves: ans.slice(0, ans.length - 1) });
        reject("all over", level, { kind: "tie", moves: "O".repeat(ans.length) });
        reject("all under", level, { kind: "tie", moves: "U".repeat(ans.length) });
    }
}
// the reef tie level must reject the granny pattern
{
    const reefTie = LEVELS.find((l) => l.kind === "tie" && l.knot === "reef") as Level & { kind: "tie" };
    const grannyCode = tieEvents(knotById("granny").diagram).filter((e) => e.mover === 1).map((e) => (e.answer === "over" ? "O" : "U")).join("");
    reject("tying a granny in the reef level", reefTie, { kind: "tie", moves: grannyCode });
    const bowTie = LEVELS.find((l) => l.kind === "tie" && l.knot === "bowline") as Level & { kind: "tie" };
    reject("tying the wrong bowline in the bowline level", bowTie, { kind: "tie", moves: knotCode(knotById("bowline-wrong").diagram) });
}

if (failed) {
    console.log(`${failed} problem(s)`);
    process.exit(1);
}
console.log(
    `all good: ${KNOTS.length} knot diagrams (${steps} steps, ${crossings} crossings all clear), reef≠granny and bowline right≠wrong by crossings, ${LEVELS.length} levels in ${WORLDS.length} worlds solvable and none solved at the start, ${wrongRejected} wrong answers rejected`,
);
