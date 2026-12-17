// Checks Gesture Lab: the hand model gives MediaPipe's 21 landmarks in order, the reference reader names every synthetic
// pose (with noise, many seeds) and rejects near-misses, the player's rule builder, mirroring and left/right, every level,
// and that every fact in the cultural table has a source comment.
// Run with: npm run test:gesture
import { readFileSync } from "node:fs";
import { LANDMARKS, ASPECT, FINGER_START, localHand, mirrorImage, place, poseOf, defaultView, type PoseName } from "./hand-model";
import { synthFrame, nearMissFrame, NEAR_MISSES, rng } from "./synth";
import { fingerStates, handFromThumb, readHand, realHand, thumbAngle, world, handSize, dist, angleAt, type Reading } from "./reference";
import { LiveDebounce, debounce, defaultRule, fingersOut, matches, pinchGap, runRule, wrongFrames, type Rule } from "./rules";
import { FACTS } from "./facts";
import { LEVELS, WORLDS, buildSolved, handedSolved, ruleSolved, sampleResults, sequenceSolved, tapSolved, type BuildLevel, type HandedLevel, type RuleLevel, type SeqLevel, type TapLevel } from "./levels";
import { drawHand, look } from "./draw";
import { builtHand } from "./view";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
const SEEDS = 400;

// ---------- 1. the hand model and the order of the landmarks ----------
// MediaPipe's own list of connections between landmarks (the lines of its hand drawing)
const CONNECTIONS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
const PALM_EDGES = [[0, 5], [0, 17], [5, 9], [9, 13], [13, 17]];
const ALL_POSES: PoseName[] = ["open", "fist", "one", "peace", "three", "four", "thumbsUp", "thumbsDown", "pinch", "ok", "rock", "call", "ell", "hook", "sevenPinch", "crossed", "fig", "purse", "thumbThree", "thumbTwo", "thumbOne", "wave", "beckon"];
{
    eq("21 landmarks", LANDMARKS, 21);
    eq("finger starts", FINGER_START, [1, 5, 9, 13, 17]);
    // bones are rigid: each chain link keeps its length in every pose (so the points really are in chain order)
    const open = localHand(poseOf("open"));
    const bone = (h: { x: number; y: number; z: number }[], a: number, b: number) => Math.hypot(h[a].x - h[b].x, h[a].y - h[b].y, h[a].z - h[b].z);
    for (const p of ALL_POSES) {
        const h = localHand(poseOf(p));
        eq(`${p}: 21 points`, h.length, 21);
        for (const [a, b] of CONNECTIONS) {
            if (PALM_EDGES.some(([x, y]) => x === a && y === b)) continue; // palm edges are not bones
            near(`${p}: bone ${a}-${b} keeps its length`, bone(h, a, b), bone(open, a, b), 1e-9);
        }
    }
    // a hand with the palm to the viewer, fingers up: knuckles go index, middle, ring, pinky from the thumb side; tips are above knuckles
    eq("wrist is the origin", [open[0].x, open[0].y, open[0].z], [0, 0, 0]);
    eq("knuckles run from the thumb side", open[5].x > open[9].x && open[9].x > open[13].x && open[13].x > open[17].x, true);
    eq("middle knuckle is 1 from the wrist", Math.abs(bone(open, 0, 9) - 1) < 0.01, true);
    for (const s of [5, 9, 13, 17]) eq(`open hand: tip of the finger starting at ${s} is the highest of its finger`, open[s + 3].y > open[s + 2].y && open[s + 2].y > open[s + 1].y && open[s + 1].y > open[s].y, true);
    eq("thumb points sideways in an open hand", open[4].x > open[2].x, true);
    // the middle finger is the longest
    const len = (s: number) => bone(open, s, s + 1) + bone(open, s + 1, s + 2) + bone(open, s + 2, s + 3);
    eq("middle is the longest finger, pinky the shortest", len(9) > len(5) && len(9) > len(13) && len(17) < len(13) && len(17) < len(5), true);
    // a curled finger brings its tip back near its knuckle (fist)
    const fist = localHand(poseOf("fist"));
    eq("fist: fingertips are close to the palm", [8, 12, 16, 20].every((t) => bone(fist, t, t - 3) < 0.55), true);
    // placing: image coordinates, y grows downwards, z is depth
    const placed = place(poseOf("open"), { ...defaultView(), cx: 0.5, cy: 0.5, scale: 0.3 });
    eq("in the picture the fingers are above the wrist (smaller y)", placed[12].y < placed[0].y, true);
    near("hand size in the picture (wrist to middle knuckle, in picture heights)", dist(world(placed)[0], world(placed)[9]), 0.3 * ASPECT, 0.005);
    // rolling the hand 90° turns the fingers to the left
    const rolled = place(poseOf("open"), { ...defaultView(), roll: 90 });
    eq("roll 90 turns the fingers to the left", rolled[12].x < rolled[0].x - 0.2, true);
}

// ---------- 2. the reference classifier: every pose, many seeds, with noise ----------
const LABEL_OF: Partial<Record<PoseName, Reading>> = { open: "open", fist: "fist", one: "one", peace: "peace", three: "three", four: "four", thumbsUp: "thumbsUp", thumbsDown: "thumbsDown", pinch: "pinch", ok: "ok", rock: "rock", call: "call", ell: "ell", thumbThree: "thumbThree", thumbTwo: "ell" };
// which of thumb, index, middle, ring, pinky are out, written by hand (not taken from the model)
const BITS: Partial<Record<PoseName, string>> = { open: "11111", fist: "00000", one: "01000", peace: "01100", three: "01110", four: "01111", thumbsUp: "10000", thumbsDown: "10000", rock: "01001", call: "10001", ell: "11000", thumbThree: "11100", thumbTwo: "11000" };
let readings = 0;
for (const [pose, want] of Object.entries(LABEL_OF) as [PoseName, Reading][]) {
    let wrong = 0;
    let wrongBits = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
        const f = synthFrame({ pose, mirrored: seed % 3 === 0, scale: 0.12 + (seed % 7) * 0.05 }, seed);
        readings++;
        if (readHand(f.landmarks) !== want) wrong++;
        const bits = fingerStates(f.landmarks)
            .map((s) => (s === "out" ? "1" : s === "curled" ? "0" : "?"))
            .join("");
        if (BITS[pose] && bits !== BITS[pose] && !(pose === "pinch" || pose === "ok")) wrongBits++;
    }
    if (wrong) fail(`reads ${pose}`, `${wrong} of ${SEEDS} noisy frames were not read as ${want}`);
    if (wrongBits) fail(`fingers of ${pose}`, `${wrongBits} of ${SEEDS} frames have the wrong fingers out`);
}
// near-misses are rejected: the reader says "unknown" for all of them
let rejected = 0;
for (const name of NEAR_MISSES) {
    let bad = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
        const f = nearMissFrame(name, seed, { mirrored: seed % 3 === 0, scale: 0.12 + (seed % 7) * 0.05 });
        const r = readHand(f.landmarks);
        rejected++;
        if (r !== "unknown") bad++;
    }
    if (bad) fail(`near miss ${name}`, `${bad} of ${SEEDS} frames were read as a gesture`);
}
// the reader does not depend on where the hand is or how far: the same reading everywhere
{
    for (const [cx, cy, scale] of [[0.2, 0.3, 0.15], [0.8, 0.7, 0.4], [0.5, 0.5, 0.25]]) {
        eq(`position ${cx},${cy} size ${scale}`, readHand(synthFrame({ pose: "peace", hand: "right", facing: "palm", cx, cy, scale }, 5).landmarks), "peace");
    }
}
// a clean hand: the finger bend angles are exactly the model's (180° minus the bend)
{
    const clean = place(poseOf("fist"), defaultView());
    const w = world(clean);
    near("fist: middle joint bend 85°", angleAt(w[9], w[10], w[11]), 85, 1e-6);
    const flat = world(place(poseOf("four"), defaultView()));
    near("straight finger is about 180°", angleAt(flat[9], flat[10], flat[11]), 177.15, 0.5);
    eq("hand size of a clean hand", Math.abs(handSize(w) - 0.3 * ASPECT) < 1e-9, true);
}

// ---------- 3. the player's rule builder ----------
const cleanOf = (pose: PoseName, extra = {}) => synthFrame({ pose, hand: "right", facing: "palm", noise: 0, wobble: 0, rollJitter: 0, scale: 0.3, cx: 0.5, cy: 0.5, ...extra }, 1).landmarks;
const R = (r: Partial<Rule>): Rule => ({ ...defaultRule(), ...r });
{
    const angle = { method: "angle", threshold: 146 } as const;
    // finger tests on clean hands
    const popcount = (s: string) => [...s].filter((c) => c === "1").length;
    for (const [pose, bits] of Object.entries(BITS) as [PoseName, string][]) {
        const out = fingersOut(angle, cleanOf(pose)).map((b) => (b ? "1" : "0")).join("");
        eq(`fingers out (angle) for ${pose}`, out, bits);
        eq(`count rule for ${pose}`, matches(R({ ...angle, count: popcount(bits) }), { landmarks: cleanOf(pose), score: 1 }), true);
        eq(`count rule off by one for ${pose}`, matches(R({ ...angle, count: popcount(bits) + 1 }), { landmarks: cleanOf(pose), score: 1 }), false);
        const dist = fingersOut({ method: "distance", threshold: 1.08 }, cleanOf(pose)).map((b) => (b ? "1" : "0")).join("");
        eq(`fingers out (distance) for ${pose}`, dist, bits);
    }
    // the height method works for an upright hand and fails for a hand on its side
    eq("height method: upright one", fingersOut({ method: "height", threshold: 0 }, cleanOf("one")).join(), "false,true,false,false,false");
    eq("height method: sideways one is wrong", fingersOut({ method: "height", threshold: 0 }, cleanOf("one", { roll: 180 }))[1], false);
    eq("angle method: sideways one is right", fingersOut(angle, cleanOf("one", { roll: 90 }))[1], true);
    // thresholds: the angle of a straight finger is 177°, so 178 is too strict and 100 is fine
    eq("angle threshold 178 misses a straight finger", fingersOut({ method: "angle", threshold: 178 }, cleanOf("one"))[1], false);
    eq("angle threshold 100 sees a straight finger", fingersOut({ method: "angle", threshold: 100 }, cleanOf("one"))[1], true);
    // want
    eq("want out and curled", matches(R({ ...angle, want: ["any", "out", "curled", "curled", "curled"] }), { landmarks: cleanOf("one"), score: 1 }), true);
    eq("want index out but it is curled", matches(R({ ...angle, want: ["any", "out", "any", "any", "any"] }), { landmarks: cleanOf("fist"), score: 1 }), false);
    eq("want index curled but it is out", matches(R({ ...angle, want: ["any", "curled", "any", "any", "any"] }), { landmarks: cleanOf("one"), score: 1 }), false);
    // pinch gap, measured in two units
    {
        const h = cleanOf("pinch");
        near("pinch gap in the picture is the plain distance", pinchGap({ pinchUnit: "image" }, h), Math.hypot(h[4].x - h[8].x, h[4].y - h[8].y), 1e-12);
        const w = world(h);
        near("pinch gap in hand sizes", pinchGap({ pinchUnit: "hand" }, h), dist(w[4], w[8]) / dist(w[0], w[9]), 1e-12);
        eq("a clean pinch touches within 0.15 hand sizes", pinchGap({ pinchUnit: "hand" }, h) < 0.15, true);
        const far = cleanOf("pinch", { scale: 0.1 });
        near("the same pinch far away has a different picture gap", pinchGap({ pinchUnit: "image" }, far) / pinchGap({ pinchUnit: "image" }, h), 1 / 3, 0.02);
        near("but the same gap in hand sizes", pinchGap({ pinchUnit: "hand" }, far), pinchGap({ pinchUnit: "hand" }, h), 0.01);
        eq("pinch yes", matches(R({ ...angle, pinch: "yes", pinchUnit: "hand", pinchMax: 0.25 }), { landmarks: h, score: 1 }), true);
        eq("pinch no on a pinch", matches(R({ ...angle, pinch: "no", pinchUnit: "hand", pinchMax: 0.25 }), { landmarks: h, score: 1 }), false);
        eq("pinch yes on an open hand", matches(R({ ...angle, pinch: "yes", pinchUnit: "hand", pinchMax: 0.25 }), { landmarks: cleanOf("open"), score: 1 }), false);
    }
    // thumb direction
    {
        const up = cleanOf("thumbsUp", { roll: 90 });
        const down = cleanOf("thumbsDown", { roll: -90 });
        near("thumbs up points up (0°)", Math.abs(thumbAngle(up)), 0, 10);
        near("thumbs down points down (180°)", Math.abs(thumbAngle(down)), 180, 10);
        const want: Rule["want"] = ["out", "curled", "curled", "curled", "curled"];
        eq("direction up accepts thumbs up", matches(R({ ...angle, want, thumbDir: "up", thumbTol: 35 }), { landmarks: up, score: 1 }), true);
        eq("direction up rejects thumbs down", matches(R({ ...angle, want, thumbDir: "up", thumbTol: 35 }), { landmarks: down, score: 1 }), false);
        eq("direction down accepts thumbs down", matches(R({ ...angle, want, thumbDir: "down", thumbTol: 35 }), { landmarks: down, score: 1 }), true);
        eq("direction left rejects thumbs up", matches(R({ ...angle, want, thumbDir: "left", thumbTol: 35 }), { landmarks: up, score: 1 }), false);
        eq("any direction accepts both", [up, down].every((h) => matches(R({ ...angle, want }), { landmarks: h, score: 1 })), true);
        // turning a thumbs up by 60° leaves 35° tolerance, but not 70°
        const turned = cleanOf("thumbsUp", { roll: 90 - 60 });
        eq("60° off is outside 35°", matches(R({ ...angle, want, thumbDir: "up", thumbTol: 35 }), { landmarks: turned, score: 1 }), false);
        eq("60° off is inside 70°", matches(R({ ...angle, want, thumbDir: "up", thumbTol: 70 }), { landmarks: turned, score: 1 }), true);
    }
    // confidence gate
    eq("score below the minimum is ignored", matches(R({ ...angle, minScore: 0.7 }), { landmarks: cleanOf("one"), score: 0.69 }), false);
    eq("score at the minimum counts", matches(R({ ...angle, minScore: 0.7 }), { landmarks: cleanOf("one"), score: 0.7 }), true);
    // the debouncer, by hand
    eq("debounce hold 3 release 2", debounce([true, true, false, true, true, true, true, false, true, false, false, true], 3, 2), [false, false, false, false, false, true, true, true, true, true, false, false]);
    eq("debounce hold 1 release 1 is the identity", debounce([true, false, true, true, false], 1, 1), [true, false, true, true, false]);
    eq("a one-frame blip never switches on (hold 2)", debounce([false, true, false, false], 2, 1), [false, false, false, false]);
    eq("a one-frame gap does not switch off (release 2)", debounce([true, true, false, true, true], 1, 2), [true, true, true, true, true]);
    // ... and against a second, independent way to write it: look back over a window of the last frames
    {
        const r = rng(77);
        let mismatches = 0;
        for (let t = 0; t < 2000; t++) {
            const n = 5 + Math.floor(r.next() * 40);
            const raw = Array.from({ length: n }, () => r.next() < 0.5);
            const hold = 1 + Math.floor(r.next() * 5);
            const release = 1 + Math.floor(r.next() * 5);
            const got = debounce(raw, hold, release);
            const want: boolean[] = [];
            for (let i = 0; i < n; i++) {
                const prev = i ? want[i - 1] : false;
                const lastHold = raw.slice(Math.max(0, i - hold + 1), i + 1);
                const lastRel = raw.slice(Math.max(0, i - release + 1), i + 1);
                const turnsOn = lastHold.length === hold && lastHold.every(Boolean);
                const turnsOff = lastRel.length === release && lastRel.every((x) => !x);
                want.push(prev ? !turnsOff : turnsOn);
            }
            if (JSON.stringify(got) !== JSON.stringify(want)) mismatches++;
        }
        eq("debounce matches the window version on 2000 random recordings", mismatches, 0);
        // the live (one frame at a time) debouncer gives the same answers
        let liveWrong = 0;
        for (let t = 0; t < 500; t++) {
            const raw = Array.from({ length: 30 }, () => r.next() < 0.55);
            const hold = 1 + Math.floor(r.next() * 5);
            const release = 1 + Math.floor(r.next() * 5);
            const live = new LiveDebounce();
            if (JSON.stringify(raw.map((x) => live.push(x, hold, release))) !== JSON.stringify(debounce(raw, hold, release))) liveWrong++;
        }
        eq("live debouncer equals the recording debouncer", liveWrong, 0);
    }
    // judging a recording: the first `slack` frames after a change may be late
    eq("late by 2 frames with slack 3 is fine", wrongFrames([false, false, false, true, true, true], [false, false, true, true, true, true], 3), []);
    eq("late by 3 frames with slack 3 is fine", wrongFrames([false, false, false, false, false, true], [false, false, true, true, true, true], 3), []);
    eq("late by 4 frames with slack 3 is wrong", wrongFrames([false, false, false, false, false, false, true], [false, false, true, true, true, true, true], 3), [5]);
    eq("an early switch-on is wrong", wrongFrames([true, true, true], [false, true, true], 2), [0]);
    eq("runRule on a clean recording", runRule(R({ ...angle, want: ["any", "out", "curled", "curled", "curled"] }), [cleanOf("one"), cleanOf("fist"), cleanOf("one")].map((l) => ({ landmarks: l, score: 1 }))), [true, false, true]);
}

// ---------- 4. mirroring, left and right ----------
{
    // a mirror image of a right hand is a left hand
    const v = { ...defaultView(), cx: 0.5, scale: 0.3 };
    const r = place(poseOf("peace"), { ...v, hand: "right" });
    const l = place(poseOf("peace"), { ...v, hand: "left" });
    const m = mirrorImage(r);
    let worst = 0;
    for (let i = 0; i < 21; i++) worst = Math.max(worst, Math.abs(m[i].x - l[i].x), Math.abs(m[i].y - l[i].y), Math.abs(m[i].z - l[i].z));
    near("mirroring a right hand gives a left hand", worst, 0, 1e-9);
    near("mirror twice is the same picture", Math.max(...mirrorImage(mirrorImage(r)).map((p, i) => Math.abs(p.x - r[i].x) + Math.abs(p.y - r[i].y) + Math.abs(p.z - r[i].z))), 0, 1e-12);
    near("mirroring maps x to 1 - x", mirrorImage(r)[8].x, 1 - r[8].x, 1e-12);
    // handedness over all combinations of hand, side and mirror
    let checked = 0;
    for (const hand of ["left", "right"] as const)
        for (const facing of ["palm", "back"] as const)
            for (const mirrored of [false, true])
                for (let seed = 0; seed < 100; seed++) {
                    const f = synthFrame({ pose: seed % 2 ? "four" : "peace", hand, facing, mirrored }, seed);
                    checked++;
                    eq(`thumb rule: ${hand} ${facing} mirrored=${mirrored}`, handFromThumb(f.landmarks, facing, mirrored), hand);
                    eq(`label rule: ${hand} ${facing} mirrored=${mirrored}`, realHand(f.label, mirrored), hand);
                }
    // the facts about the tracker's label: right hand in a selfie mirror is "Right"; the same hand in a raw picture is "Left"
    eq("mirrored picture keeps the real hand", [synthFrame({ pose: "open", hand: "right", mirrored: true }, 1).label, synthFrame({ pose: "open", hand: "left", mirrored: true }, 1).label], ["Right", "Left"]);
    eq("raw picture swaps the label", [synthFrame({ pose: "open", hand: "right", mirrored: false }, 1).label, synthFrame({ pose: "open", hand: "left", mirrored: false }, 1).label], ["Left", "Right"]);
    eq("palm to a raw camera: right hand has its thumb on the right", handFromThumb(place(poseOf("open"), { ...defaultView(), hand: "right", facing: "palm" }), "palm", false), "right");
    eq("back of the hand to a raw camera: right hand has its thumb on the left", place(poseOf("open"), { ...defaultView(), hand: "right", facing: "back" })[1].x < place(poseOf("open"), { ...defaultView(), hand: "right", facing: "back" })[17].x, true);
    void checked;
}

// ---------- 5a. the finger buttons make the hand they say ----------
{
    for (let m = 0; m < 32; m++) {
        const up = [0, 1, 2, 3, 4].map((i) => !!(m & (1 << i)));
        for (const facing of ["palm", "back"] as const) {
            const out = fingersOut({ method: "angle", threshold: 146 }, builtHand(up, facing));
            if (JSON.stringify(out) !== JSON.stringify(up)) fail(`buttons ${up.map(Number).join("")} ${facing}`, `the hand shows ${out.map(Number).join("")}`);
        }
    }
}

// ---------- 5. the drawing code ----------
{
    for (const p of ALL_POSES) {
        const d = drawHand(place(poseOf(p), defaultView()), 400, 300, look());
        eq(`drawing ${p} gives shapes`, d.shapes.length > 20 && d.points.length === 21, true);
        // every point stays inside the box
        eq(`drawing ${p} stays in the box`, d.points.every((q) => q.x >= 0 && q.x <= 400 && q.y >= 0 && q.y <= 300), true);
    }
}

// ---------- 6. the cultural facts have sources ----------
{
    const text = readFileSync(new URL("./facts.ts", import.meta.url), "utf8").split("\n");
    let entries = 0;
    let withSource = 0;
    text.forEach((line, i) => {
        if (/^\s*\{\s*$/.test(line) && /^\s*id: "/.test(text[i + 1] ?? "")) {
            entries++;
            const above = text[i - 1] ?? "";
            if (/^\s*\/\/ source: .{25,}/.test(above)) withSource++;
            else fail(`source for ${text[i + 1].trim()}`, "the line above the entry is not a \"// source:\" comment");
        }
    });
    eq("every fact has a source comment", [entries, withSource], [FACTS.length, FACTS.length]);
    eq("fact ids are unique", new Set(FACTS.map((f) => f.id)).size, FACTS.length);
    for (const f of FACTS) {
        eq(`${f.id} has regions`, f.regions.length >= 2 && f.regions.every((r) => r.where && r.meaning), true);
        eq(`${f.id} has a name and a note`, !!f.name && f.note.length > 10, true);
        eq(`${f.id} uses a known pose`, ALL_POSES.includes(f.pose), true);
    }
    eq("some facts name a place where a gesture is rude", FACTS.filter((f) => f.regions.some((r) => r.rude)).length >= 8, true);
}

// ---------- 7. the levels ----------
const ids = LEVELS.map((l) => l.id);
eq("level ids are unique", new Set(ids).size, ids.length);
eq("17 levels in part A and 16 in part B", [LEVELS.filter((l) => l.part === "A").length, LEVELS.filter((l) => l.part === "B").length], [17, 16]);
eq("every level has a valid world of the right part", LEVELS.every((l) => WORLDS[l.world] && WORLDS[l.world].part === l.part), true);
const checkQuiz = (where: string, q: { q: string; options: string[]; answer: number; why: string }) => {
    eq(`${where}: 3 options`, q.options.length, 3);
    eq(`${where}: options are different`, new Set(q.options).size, 3);
    eq(`${where}: valid answer`, Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 3, true);
    eq(`${where}: has a question and an explanation`, q.q.length > 10 && q.why.length > 10, true);
};
let wrongAnswers = 0;
const answerSpread = [0, 0, 0];
let rulesChecked = 0;
for (const l of LEVELS) {
    eq(`${l.id}: story, hint and learned text`, l.story.length > 20 && l.hint.length > 10 && l.learned.length > 20, true);
    if (l.kind === "quiz") {
        checkQuiz(l.id, l.quiz);
        answerSpread[l.quiz.answer]++;
        eq(`${l.id}: fact exists`, FACTS.some((f) => f.id === l.fact), true);
        for (let i = 0; i < 3; i++) if (i !== l.quiz.answer) wrongAnswers++;
    } else {
        checkQuiz(`${l.id} check`, l.check);
        wrongAnswers += 2;
    }
}
eq("the correct answer is not always in the same place", answerSpread.filter((n) => n > 0).length >= 3, true);

// build levels: exactly one answer among all 32 finger sets (times 2 sides when the side matters)
for (const l of LEVELS.filter((x): x is BuildLevel => x.kind === "build")) {
    eq(`${l.id}: fact exists`, FACTS.some((f) => f.id === l.fact), true);
    eq(`${l.id}: target solves`, buildSolved(l, l.target, l.targetFacing ?? "palm"), true);
    eq(`${l.id}: start does not solve`, buildSolved(l, l.start.fingers, l.start.facing), false);
    let solutions = 0;
    for (let m = 0; m < 32; m++)
        for (const facing of ["palm", "back"] as const) {
            const fingers = [0, 1, 2, 3, 4].map((i) => !!(m & (1 << i)));
            if (buildSolved(l, fingers, facing)) solutions++;
            else wrongAnswers++;
        }
    eq(`${l.id}: number of solving hands`, solutions, l.askFacing ? 1 : 2);
}
// tap levels
for (const l of LEVELS.filter((x): x is TapLevel => x.kind === "tap")) {
    for (const s of l.steps) {
        eq(`${l.id}: ${s.prompt} has a frame with 21 points`, s.frame.landmarks.length, 21);
        eq(`${l.id}: ${s.prompt} accepts something`, s.accept.length >= 1 && s.accept.every((a) => a >= 0 && a < 21), true);
        for (const a of s.accept) eq(`${l.id}: ${s.prompt} accepts ${a}`, tapSolved(s, a), true);
        for (let id = 0; id < 21; id++) if (!s.accept.includes(id)) {
            wrongAnswers++;
            if (tapSolved(s, id)) fail(`${l.id} tap ${id}`, `${id} should be rejected`);
        }
    }
}
// the tap levels with named or numbered targets agree with the MediaPipe numbering
{
    const t = (id: string) => (LEVELS.find((x) => x.id === id) as TapLevel).steps;
    eq("b01 targets: wrist 0, thumb tip 4, index tip 8", t("b01-meet-points").map((s) => s.accept[0]), [0, 4, 8]);
    eq("b02 targets", t("b02-numbers").map((s) => s.accept[0]), [12, 17, 6, 20]);
    // b03: recompute the extreme points ourselves
    const s3 = t("b03-coordinates");
    const ys = (i: number) => s3[i].frame.landmarks.map((p) => p.y);
    eq("b03 smallest y", s3[0].accept[0], ys(0).indexOf(Math.min(...ys(0))));
    eq("b03 largest x", s3[1].accept[0], s3[1].frame.landmarks.map((p) => p.x).indexOf(Math.max(...s3[1].frame.landmarks.map((p) => p.x))));
    eq("b03 largest y", s3[2].accept[0], ys(2).indexOf(Math.max(...ys(2))));
}
// handed levels
for (const l of LEVELS.filter((x): x is HandedLevel => x.kind === "handed")) {
    for (const [i, s] of l.steps.entries()) {
        const tr = s.frame.truth;
        eq(`${l.id} step ${i}: answer matches the picture`, s.answer, tr.hand);
        eq(`${l.id} step ${i}: thumb rule agrees`, handFromThumb(s.frame.landmarks, tr.facing, tr.mirrored), s.answer);
        eq(`${l.id} step ${i}: label rule agrees`, realHand(s.frame.label, tr.mirrored), s.answer);
        eq(`${l.id} step ${i}: right answer accepted`, handedSolved(s, s.answer), true);
        const other = s.answer === "left" ? "right" : "left";
        eq(`${l.id} step ${i}: wrong answer rejected`, handedSolved(s, other), false);
        wrongAnswers++;
    }
    eq(`${l.id}: both hands appear`, new Set(l.steps.map((s) => s.answer)).size, 2);
}
// every hand in a tap or left/right picture is fully inside the picture
for (const l of LEVELS) {
    const frames = l.kind === "tap" ? l.steps.map((s) => s.frame) : l.kind === "handed" ? l.steps.map((s) => s.frame) : [];
    for (const [i, f] of frames.entries()) eq(`${l.id} picture ${i}: the hand is inside the picture`, f.landmarks.every((p) => p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99), true);
}
// rule levels: solvable, not solved at the start, wrong rules rejected, and a range of working values
const grid = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => +(from + i * step).toFixed(6));
const WRONG: Record<string, Partial<Rule>[]> = {
    "b06-index-out": [{ want: ["any", "out", "any", "any", "any"] }, { want: ["any", "curled", "curled", "curled", "curled"] }, { want: ["any", "out", "out", "curled", "curled"] }, { want: ["any", "any", "curled", "curled", "curled"] }],
    "b07-turned-hand": [{ method: "height" }, { threshold: 178, method: "angle" }],
    "b08-angle": [{ threshold: 90 }, { threshold: 120 }, { threshold: 178 }],
    "b09-hand-size": [{ pinchUnit: "image", pinchMax: 0.05 }, { pinchUnit: "hand", pinchMax: 0.9 }, { pinchUnit: "hand", pinchMax: 0.01 }],
    "b10-pinch-limit": [{ pinchMax: 0.9 }, { pinchMax: 0.01 }, { pinchMax: 0.7 }],
    "b11-count": [{ count: 2 }, { count: 4 }, { count: 5 }, { count: null }],
    "b12-thumb-up": [{ thumbDir: "down" }, { thumbDir: "any" }, { thumbDir: "up", thumbTol: 180 }, { thumbDir: "left" }, { thumbDir: "up", thumbTol: 90 }],
    "b13-ok-or-pinch": [{ want: ["any", "any", "any", "any", "any"] }, { want: ["any", "any", "curled", "any", "any"] }, { want: ["any", "any", "curled", "curled", "curled"] }, { pinch: "no" }, { pinch: "any" }],
    "b14-confidence": [{ minScore: 0 }, { minScore: 0.4 }, { minScore: 0.99 }],
};
const windows: string[] = [];
for (const l of LEVELS.filter((x): x is RuleLevel => x.kind === "rule")) {
    rulesChecked++;
    eq(`${l.id}: the solution solves it`, ruleSolved(l, l.solution), true);
    eq(`${l.id}: the start does not solve it`, ruleSolved(l, l.start), false);
    eq(`${l.id}: samples have both yes and no`, [l.samples.some((s) => s.expect), l.samples.some((s) => !s.expect)], [true, true]);
    eq(`${l.id}: every sample has 21 points and a score in 0..1`, l.samples.every((s) => s.frame.landmarks.length === 21 && s.frame.score >= 0 && s.frame.score <= 1), true);
    eq(`${l.id}: something can be edited`, l.editable.length >= 1, true);
    for (const w of WRONG[l.id] ?? []) {
        wrongAnswers++;
        if (ruleSolved(l, { ...l.solution, ...w })) fail(`${l.id} wrong rule`, `${JSON.stringify(w)} should not solve it`);
    }
    eq(`${l.id}: has wrong rules in the test`, (WRONG[l.id] ?? []).length >= 2, true);
    // how many samples does the start get right? (it must not be zero errors, and it should not be everything wrong)
    const startRight = sampleResults(l, l.start).filter(Boolean).length;
    eq(`${l.id}: the start is partly right`, startRight > 0 && startRight < l.samples.length, true);
}
{
    const lv = (id: string) => LEVELS.find((x) => x.id === id) as RuleLevel;
    const works = (l: RuleLevel, key: keyof Rule, values: (number | string)[], more: Partial<Rule> = {}) => values.filter((v) => ruleSolved(l, { ...l.solution, ...more, [key]: v } as Rule));
    // b08: a window of angle thresholds works
    const w8 = works(lv("b08-angle"), "threshold", grid(60, 179, 1));
    eq("b08 a window of thresholds works, 146 inside", w8.length > 8 && w8.includes(146), true);
    eq("b08 the window is narrower than the whole range", w8.length < 80, true);
    windows.push(`angle ${w8[0]}..${w8[w8.length - 1]}°`);
    // b09: no threshold on the raw picture gap works, but one in hand sizes does
    const imageOk = works(lv("b09-hand-size"), "pinchMax", grid(0.002, 0.4, 0.002), { pinchUnit: "image" });
    const handOk = works(lv("b09-hand-size"), "pinchMax", grid(0.02, 1.2, 0.01), { pinchUnit: "hand" });
    eq("b09 no limit on the picture gap works", imageOk.length, 0);
    eq("b09 a limit in hand sizes works", handOk.length > 5 && handOk.includes(0.25), true);
    windows.push(`pinch ${handOk[0]}..${handOk[handOk.length - 1]} hand sizes (none in picture units)`);
    // b10
    const w10 = works(lv("b10-pinch-limit"), "pinchMax", grid(0.01, 1.2, 0.01));
    eq("b10 a window of limits works", w10.length > 5 && w10.includes(0.25) && !w10.includes(0.9) && !w10.includes(0.01), true);
    windows.push(`pinch limit ${w10[0]}..${w10[w10.length - 1]}`);
    // b12
    const w12 = works(lv("b12-thumb-up"), "thumbTol", grid(5, 180, 1));
    eq("b12 a window of turns works", w12.length > 5 && w12.includes(35) && !w12.includes(180), true);
    windows.push(`thumb turn ${w12[0]}..${w12[w12.length - 1]}°`);
    // b14
    const w14 = works(lv("b14-confidence"), "minScore", grid(0, 1, 0.01));
    eq("b14 a window of scores works", w14.length > 5 && w14.includes(0.7) && !w14.includes(0) && !w14.includes(0.99), true);
    windows.push(`score ${w14[0]}..${w14[w14.length - 1]}`);
    // b07: the picture height method never works on turned hands, but angle and distance do
    const l7 = lv("b07-turned-hand");
    eq("b07 height fails at any threshold", works(l7, "method", ["height"]).length, 0);
    eq("b07 angle works", ruleSolved(l7, { ...l7.solution, method: "angle", threshold: 146 }), true);
    eq("b07 distance works too (more than one way in)", ruleSolved(l7, { ...l7.solution, method: "distance", threshold: 1.08 }), true);
    // b11 only count 3 works
    eq("b11 only 3 works", [0, 1, 2, 3, 4, 5].filter((n) => ruleSolved(lv("b11-count"), { ...lv("b11-count").solution, count: n })), [3]);
}
// sequence levels
for (const l of LEVELS.filter((x): x is SeqLevel => x.kind === "sequence")) {
    rulesChecked++;
    eq(`${l.id}: the solution solves it`, sequenceSolved(l, l.solution), true);
    eq(`${l.id}: the start does not solve it`, sequenceSolved(l, l.start), false);
    eq(`${l.id}: the recording has 70 frames and the gesture shown twice`, [l.frames.length, l.truth.length, l.truth.filter((t, i) => t && !l.truth[i - 1]).length], [70, 70, 2]);
    // which hold/release pairs work (all else the same as the solution)
    const ok: string[] = [];
    for (let h = 1; h <= 12; h++) for (let r = 1; r <= 12; r++) if (sequenceSolved(l, { ...l.solution, holdFrames: h, releaseFrames: r })) ok.push(`${h}/${r}`);
    eq(`${l.id}: some hold/release pairs work, 4/4 among them`, ok.length >= 4 && ok.includes("4/4"), true);
    for (const [h, r] of [[1, 1], [1, 4], [4, 1], [12, 12], [10, 4], [4, 10]]) {
        wrongAnswers++;
        if (sequenceSolved(l, { ...l.solution, holdFrames: h, releaseFrames: r })) fail(`${l.id} wrong ${h}/${r}`, `hold ${h}, release ${r} should not solve it`);
    }
    windows.push(`${l.id.slice(0, 3)} hold/release pairs that work: ${ok.length} of 144`);
}
{
    const l = LEVELS.find((x) => x.id === "b15-steady") as SeqLevel;
    eq("b15 the flicker needs the debouncer: 1/1 fails, 4/4 works", [sequenceSolved(l, l.start), sequenceSolved(l, l.solution)], [false, true]);
    const f = LEVELS.find((x) => x.id === "b16-final") as SeqLevel;
    // every piece of the final level matters: remove one and it fails
    eq("b16 needs the angle method", sequenceSolved(f, { ...f.solution, method: "height" }), false);
    eq("b16 needs the minimum score", sequenceSolved(f, { ...f.solution, minScore: 0 }), false);
    eq("b16 needs the debouncer", sequenceSolved(f, { ...f.solution, holdFrames: 1, releaseFrames: 1 }), false);
    eq("b16 needs the ring and pinky curled", sequenceSolved(f, { ...f.solution, want: ["any", "out", "out", "any", "any"] }), false);
    eq("b16 needs middle finger out", sequenceSolved(f, { ...f.solution, want: ["any", "out", "any", "curled", "curled"] }), false);
    wrongAnswers += 5;
}

const total = LEVELS.length;
console.log(
    failed
        ? `${failed} failure(s) in ${problems.size} place(s)`
        : `all good: ${total} levels (${LEVELS.filter((l) => l.part === "A").length} + ${LEVELS.filter((l) => l.part === "B").length}) in ${WORLDS.length} worlds are solvable, none solved at the start, ${wrongAnswers} wrong answers rejected; ${readings} noisy hands read right, ${rejected} near-misses rejected; ${FACTS.length} facts each with a source; working windows: ${windows.join("; ")}`,
);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
void rulesChecked;
