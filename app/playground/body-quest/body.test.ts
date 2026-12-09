// Checks Body Quest: the facts, every level (solvable, not solved at the start, wrong answers rejected),
// the muscle pair rules, the heart-rate model, reaction scoring and the wording rules.
// Run with: npm run test:body
import { ADULT_BONES, BLOOD_LOOP, DIGESTIVE_ORDER, EYE_PATH, HANDWASH_SECONDS, SENSE_ORGAN, SLEEP_HOURS_SCHOOL_AGE } from "./data";
import {
    HEART_ACTIVITIES, JOINTS, MAX_BPM, MUSCLE_OPTIONS, REST_BPM, activityBpm, approachBpm, armMuscles, assignSolved, beatMs, exerciseOk, heartRate, jointClamp, jointReach, journeyStep,
    lungFill, place, pulseScore, reactionRating, reactionResult, solutionState, solved, startState, starsFor, whichShortens, type BreathEvent, type PlayState, type Placed,
} from "./engine";
import { LEVELS, SCENES, TRACT, WORLDS, type AssignLevel, type ChoicesLevel, type JourneyLevel, type Level, type ReactionLevel } from "./levels";

let failed = 0;
const problems: string[] = [];
const fail = (where: string, msg: string) => {
    failed++;
    problems.push(`${where}: ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const lvl = <T extends Level>(id: string) => {
    const l = LEVELS.find((x) => x.id === id);
    if (!l) throw new Error(`no level ${id}`);
    return l as T;
};
let wrongRejected = 0;
const rejects = (where: string, l: Level, s: PlayState) => {
    if (solved(l, s)) fail(where, "a wrong answer was accepted");
    else wrongRejected++;
};

// ---------- facts (typed in by hand from the sources listed in data.ts) ----------
eq("an adult has 206 bones", ADULT_BONES, 206);
eq("digestive order", [...DIGESTIVE_ORDER], ["mouth", "oesophagus", "stomach", "small-intestine", "large-intestine"]);
eq("blood loop order", [...BLOOD_LOOP], ["body", "heart-right", "lungs", "heart-left"]);
eq("sense and organ pairs", SENSE_ORGAN, { sight: "eye", hearing: "ear", smell: "nose", taste: "tongue", touch: "skin" });
eq("eye path", [...EYE_PATH], ["cornea", "pupil", "lens", "retina", "optic-nerve"]);
eq("hand washing takes about 20 seconds", HANDWASH_SECONDS, 20);
eq("school-age sleep", SLEEP_HOURS_SCHOOL_AGE, { min: 9, max: 12 });

/** Item ids of an ordered level, in slot order. */
const orderOf = (l: AssignLevel) =>
    Object.entries(l.answer)
        .sort((a, b) => Number(a[1].slice(1)) - Number(b[1].slice(1)))
        .map(([id]) => id);
eq("level: food tube is in the real order", orderOf(lvl<AssignLevel>("digest-order")), ["mouth", "oesophagus", "stomach", "small-intestine", "large-intestine"]);
eq("level: blood loop is in the real order", orderOf(lvl<AssignLevel>("blood-loop")), ["body", "heart-right", "lungs", "heart-left"]);
eq("level: eye path", orderOf(lvl<AssignLevel>("eye-path")), ["cornea", "pupil", "lens", "retina", "optic-nerve"]);
eq("level: air path", orderOf(lvl<AssignLevel>("air-path")), ["nose", "windpipe", "bronchi", "alveoli"]);
eq("level: message path", orderOf(lvl<AssignLevel>("message-path")), ["see", "nerve-up", "brain", "nerve-down", "move"]);
eq("level: hand washing", orderOf(lvl<AssignLevel>("wash-hands")), ["wet", "soap", "scrub", "rinse", "dry"]);
eq("level: senses", lvl<AssignLevel>("senses").answer, { sight: "eye", hearing: "ear", smell: "nose", taste: "tongue", touch: "skin" });
eq("level: teeth", lvl<AssignLevel>("teeth-types").answer, { incisors: "cut", canines: "tear", molars: "grind" });
eq("level: brain parts", lvl<AssignLevel>("brain-jobs").answer, { "job-think": "cerebrum", "job-balance": "cerebellum", "job-breath": "brain-stem" });
eq("level: food groups", lvl<AssignLevel>("food-groups").answer, { apple: "fruit-veg", carrot: "fruit-veg", bread: "starchy", rice: "starchy", egg: "protein", beans: "protein", milk: "dairy", cheese: "dairy" });
eq("level: arteries go away, veins come back", lvl<AssignLevel>("artery-vein").answer, { "to-lungs": "artery", "to-body": "artery", "from-body": "vein", "from-lungs": "vein" });
eq("level: thigh is femur, shin is tibia, upper arm is humerus", [lvl<AssignLevel>("bones-limbs").answer.femur, lvl<AssignLevel>("bones-limbs").answer.tibia, lvl<AssignLevel>("bones-limbs").answer.humerus], ["femur", "tibia", "humerus"]);
eq("level: gases", lvl<AssignLevel>("gas-swap").answer, { oxygen: "in", co2: "out" });
{
    const q = lvl<ChoicesLevel>("bones-quiz").questions[0];
    eq("bone quiz: the right option is 206", q.options[q.answer], "206");
    const s = lvl<ChoicesLevel>("healthy-habits").questions[0];
    eq("sleep quiz: 9 to 12 hours", s.options[s.answer], "9 to 12 hours");
    const j = lvl<JourneyLevel>("sandwich-journey");
    eq("sandwich stops follow the food tube", j.stops.map((x) => x.id), [...DIGESTIVE_ORDER]);
    eq("sandwich stops sit on the tract drawing", j.stops.map((x) => [(x as unknown as { x: number }).x, (x as unknown as { y: number }).y]), TRACT.map((t) => [t.x, t.y]));
}

// ---------- muscles ----------
eq("bending the arm tightens the biceps", whichShortens(180, 30), "biceps");
eq("straightening the arm tightens the triceps", whichShortens(30, 180), "triceps");
eq("no move, nothing shortens", whichShortens(90, 90), "none");
eq("a small bend still shortens the biceps", whichShortens(170, 160), "biceps");
{
    let prev = armMuscles(30);
    let ok = true;
    for (let a = 31; a <= 180; a++) {
        const m = armMuscles(a);
        if (!(m.biceps > prev.biceps && m.triceps < prev.triceps)) ok = false;
        if (!(m.biceps > 0 && m.biceps <= 1 && m.triceps > 0 && m.triceps <= 1)) ok = false;
        prev = m;
    }
    eq("as the arm straightens the biceps gets longer and the triceps shorter (31 to 180 degrees)", ok, true);
    eq("muscle names offered", MUSCLE_OPTIONS.map((o) => o.id), ["biceps", "triceps", "none"]);
    // a pair: when one is short, the other is long
    let pair = true;
    for (let a = 30; a <= 180; a += 5) {
        const m = armMuscles(a);
        if (Math.abs(m.biceps + m.triceps - 1.7) > 0.01) pair = false;
    }
    eq("the pair always adds up: one shortens as the other lengthens", pair, true);
}

// ---------- joints ----------
eq("knee is a hinge", JOINTS.knee.type, "hinge");
eq("shoulder is ball and socket", JOINTS.shoulder.type, "ball and socket");
eq("a hinge moves one way only", Object.values(JOINTS.knee.axes).filter(([a, b]) => b > a).length, 1);
eq("a ball and socket moves two ways or more", Object.values(JOINTS.shoulder.axes).filter(([a, b]) => b > a).length >= 2, true);
eq("knee cannot swing sideways", jointClamp("knee", "side", 50), 0);
eq("knee bend stops at its limit", jointClamp("knee", "bend", 400), 140);
eq("negative moves stop at 0", jointClamp("shoulder", "forward", -20), 0);
eq("unknown axis is 0", jointClamp("knee", "wiggle", 20), 0);
eq("reach keeps the biggest move", jointReach(jointReach({}, "bend", 80), "bend", 30), { bend: 80 });

// ---------- heart ----------
{
    let up = true;
    for (let i = 1; i < HEART_ACTIVITIES.length; i++) if (!(activityBpm(HEART_ACTIVITIES[i].id) > activityBpm(HEART_ACTIVITIES[i - 1].id))) up = false;
    eq("more effort means a faster heart", up, true);
    eq("resting rate", heartRate(0), REST_BPM);
    eq("hardest effort", heartRate(1), MAX_BPM);
    eq("intensity is clamped", [heartRate(-3), heartRate(9)], [REST_BPM, MAX_BPM]);
    eq("60 beats a minute is one beat a second", beatMs(60), 1000);
    eq("120 beats a minute is two beats a second", beatMs(120), 500);
    let ok = true;
    for (let from = 60; from <= 180; from += 10)
        for (let to = 60; to <= 180; to += 10)
            for (const s of [0, 0.5, 2, 10, 100]) {
                const r = approachBpm(from, to, s);
                const between = r >= Math.min(from, to) - 1e-9 && r <= Math.max(from, to) + 1e-9;
                const closer = Math.abs(r - to) <= Math.abs(from - to) + 1e-9;
                if (!between || !closer) ok = false;
            }
    eq("the heart rate moves towards its goal and never overshoots (13x13x5 cases)", ok, true);
    eq("no time passes, no change", approachBpm(100, 150, 0), 100);
    eq("sprinting is above 140 and sitting is below 80", [activityBpm("sprint") > 140, activityBpm("sit") < 80], [true, true]);
    eq("running is above 140", activityBpm("run") > 140, true);
}

// ---------- pulse tapping ----------
{
    const beat = beatMs(80);
    const perfect = Array.from({ length: 8 }, (_, i) => i * beat);
    eq("steady taps at 80 pass", pulseScore(perfect, 80).ok, true);
    eq("average rate of perfect taps", pulseScore(perfect, 80).avgBpm, 80);
    eq("7 taps are not enough", pulseScore(perfect.slice(0, 7), 80).ok, false);
    eq("no taps", pulseScore([], 80).ok, false);
    eq("taps twice as fast fail", pulseScore(Array.from({ length: 8 }, (_, i) => i * beat * 0.5), 80).ok, false);
    eq("taps twice as slow fail", pulseScore(Array.from({ length: 8 }, (_, i) => i * beat * 2), 80).ok, false);
    const wobbly = perfect.map((t, i) => t + (i % 2 ? 400 : 0));
    eq("uneven taps fail", pulseScore(wobbly, 80).ok, false);
    const slight = perfect.map((t, i) => t + (i % 2 ? 60 : 0));
    eq("slightly uneven taps still pass", pulseScore(slight, 80).ok, true);
    wrongRejected += 5;
}

// ---------- breathing ----------
{
    eq("diaphragm down fills the lungs", lungFill(1), 1);
    eq("diaphragm up empties the lungs", lungFill(0), 0);
    let up = true;
    for (let d = 0.05; d <= 1; d += 0.05) if (!(lungFill(d) >= lungFill(d - 0.05))) up = false;
    eq("lungs fill as the diaphragm goes down", up, true);
    const mk = (gaps: number[], first: "in" | "out" = "in"): BreathEvent[] => {
        let t = 0;
        const ev: BreathEvent[] = [{ kind: first, t }];
        gaps.forEach((g, i) => {
            t += g;
            ev.push({ kind: (first === "in" ? i % 2 === 0 : i % 2 === 1) ? "out" : "in", t });
        });
        return ev;
    };
    eq("3 slow breaths pass", exerciseOk(mk([4000, 4000, 4000, 4000, 4000, 4000]), 3), true);
    eq("quick puffs fail", exerciseOk(mk([1000, 1000, 1000, 1000, 1000, 1000]), 3), false);
    eq("too long fails", exerciseOk(mk([9000, 9000, 9000, 9000, 9000, 9000]), 3), false);
    eq("2 breaths are not enough", exerciseOk(mk([4000, 4000, 4000, 4000]), 3), false);
    eq("starting with out fails", exerciseOk(mk([4000, 4000, 4000, 4000, 4000, 4000], "out"), 3), false);
    eq("one rushed phase fails", exerciseOk(mk([4000, 4000, 1500, 4000, 4000, 4000]), 3), false);
    const twoIn = mk([4000, 4000, 4000, 4000, 4000, 4000]);
    twoIn[2] = { kind: "out", t: twoIn[2].t };
    eq("two taps of the same kind fail", exerciseOk(twoIn, 3), false);
    wrongRejected += 6;
}

// ---------- reaction time ----------
{
    eq("click 300 ms after the change", reactionResult(1000, 1300), { falseStart: false, ms: 300 });
    eq("click before the change is a false start", reactionResult(1000, 900), { falseStart: true });
    eq("click before the box was ready", reactionResult(null, 900), { falseStart: true });
    eq("rounds to whole milliseconds", reactionResult(0, 249.6), { falseStart: false, ms: 250 });
    eq("click at the exact moment", reactionResult(500, 500), { falseStart: false, ms: 0 });
    const order = [200, 300, 400, 600, 900].map((ms) => reactionRating(ms));
    eq("every speed gets a different message", new Set(order).size, 5);
    for (const l of LEVELS) {
        if (l.kind !== "reaction") continue;
        const slow = { kind: "reaction", ms: l.goalMs + 1 } as PlayState;
        rejects(`${l.id}: one millisecond too slow`, l, slow);
        rejects(`${l.id}: no result yet`, l, { kind: "reaction", ms: null });
        rejects(`${l.id}: a zero from a false start`, l, { kind: "reaction", ms: 0 });
        eq(`${l.id}: exactly on the goal passes`, solved(l, { kind: "reaction", ms: l.goalMs }), true);
    }
    eq("the faster reaction level has a smaller goal", lvl<ReactionLevel>("react-fast").goalMs < lvl<ReactionLevel>("react-easy").goalMs, true);
}

// ---------- stars ----------
eq("stars", [0, 1, 2, 3, 4, 9].map(starsFor), [3, 3, 2, 2, 1, 1]);

// ---------- drag and drop rules ----------
{
    const l = lvl<AssignLevel>("bones-trunk");
    let p: Placed = place(l, {}, "skull", "skull");
    eq("placing an item", p, { skull: "skull" });
    p = place(l, p, "ribs", "skull");
    eq("a one-item slot sends the old item back to the tray", p, { ribs: "skull" });
    p = place(l, p, "ribs", "ribs");
    eq("moving an item frees its old slot", p, { ribs: "ribs" });
    p = place(l, p, "ribs", null);
    eq("dropping on the tray removes it", p, {});
    eq("unknown item is ignored", place(l, { skull: "skull" }, "nope", "ribs"), { skull: "skull" });
    eq("unknown slot is ignored", place(l, { skull: "skull" }, "ribs", "nope"), { skull: "skull" });
    const bins = lvl<AssignLevel>("food-groups");
    let q: Placed = place(bins, {}, "apple", "fruit-veg");
    q = place(bins, q, "carrot", "fruit-veg");
    eq("a group can hold many foods", q, { apple: "fruit-veg", carrot: "fruit-veg" });
}

// ---------- every level ----------
const ids = new Set<string>();
for (const l of LEVELS) {
    const w = l.id;
    if (ids.has(w)) fail(w, "duplicate id");
    ids.add(w);
    if (!(l.world >= 0 && l.world < WORLDS.length)) fail(w, "bad world");
    if (!l.title || !l.story || !l.hint || !l.tip) fail(w, "missing text");
    if (!solved(l, solutionState(l))) fail(w, "its solution does not solve it");
    if (solved(l, startState(l))) fail(w, "solved at the start");
    if (solved(l, { kind: "reaction", ms: 1 }) && l.kind !== "reaction") fail(w, "accepts a state of another kind");
}
for (let wi = 0; wi < WORLDS.length; wi++) if (!LEVELS.some((l) => l.world === wi)) fail(`world ${wi}`, "has no levels");

// assign levels
let assignCount = 0;
for (const l of LEVELS) {
    if (l.kind !== "assign") continue;
    assignCount++;
    const w = l.id;
    const itemIds = l.items.map((i) => i.id);
    if (new Set(itemIds).size !== itemIds.length) fail(w, "duplicate item ids");
    if (new Set(l.items.map((i) => i.label)).size !== itemIds.length) fail(w, "duplicate item labels");
    if (new Set(l.slots.map((s) => s.id)).size !== l.slots.length) fail(w, "duplicate slot ids");
    for (const id of itemIds) if (!l.slots.some((s) => s.id === l.answer[id])) fail(w, `item ${id} has no valid slot`);
    if (l.capacity === "one" && new Set(Object.values(l.answer)).size !== itemIds.length) fail(w, "two items share an answer slot in a one-item level");
    if (l.capacity === "one" && l.slots.length !== itemIds.length) fail(w, "slot count differs from item count");
    if (l.capacity === "many" && l.slots.some((s) => !Object.values(l.answer).includes(s.id))) fail(w, "a group is empty in the answer");
    // the tray is not already in the answer order
    if (l.capacity === "one" && l.scene === "list" && l.slots[0]?.id === "s1" && JSON.stringify(itemIds) === JSON.stringify(orderOf(l))) fail(w, "the tray shows the answer order");
    // scenes: slots have places inside the drawing and are not on top of each other
    if (l.scene !== "list") {
        const { w: sw, h: sh } = SCENES[l.scene];
        for (const s of l.slots) if (s.x === undefined || s.y === undefined || s.x < 0 || s.x > sw || s.y < 0 || s.y > sh) fail(w, `slot ${s.id} is outside the picture`);
        for (let a = 0; a < l.slots.length; a++)
            for (let b = a + 1; b < l.slots.length; b++) {
                const A = l.slots[a], B = l.slots[b];
                if (Math.hypot((A.x ?? 0) - (B.x ?? 0), (A.y ?? 0) - (B.y ?? 0)) < 30) fail(w, `slots ${A.id} and ${B.id} are too close`);
            }
    }
    // wrong arrangements
    const right = l.answer;
    const place1 = (p: Placed): PlayState => ({ kind: "assign", placed: p });
    // 1. leave one item out
    for (const id of itemIds) {
        const p = { ...right };
        delete p[id];
        rejects(`${w}: ${id} left in the tray`, l, place1(p));
    }
    // 2. move one item to a wrong slot
    for (const id of itemIds)
        for (const s of l.slots) {
            if (s.id === right[id]) continue;
            rejects(`${w}: ${id} in ${s.id}`, l, place1({ ...right, [id]: s.id }));
        }
    // 3. swap two items with different answers
    for (let a = 0; a < itemIds.length; a++)
        for (let b = a + 1; b < itemIds.length; b++) {
            if (right[itemIds[a]] === right[itemIds[b]]) continue;
            rejects(`${w}: swap ${itemIds[a]} and ${itemIds[b]}`, l, place1({ ...right, [itemIds[a]]: right[itemIds[b]], [itemIds[b]]: right[itemIds[a]] }));
        }
    // 4. everything in the first slot
    rejects(`${w}: all in one slot`, l, place1(Object.fromEntries(itemIds.map((id) => [id, l.slots[0].id]))));
    if (assignSolved(l, { ...right, extra: "x" } as Placed)) fail(w, "an unknown entry should not be accepted");
}
// hand picked wrong arrangements (the mistakes kids really make)
{
    const limbs = lvl<AssignLevel>("bones-limbs");
    rejects("femur on the shin, tibia on the thigh", limbs, { kind: "assign", placed: { ...limbs.answer, femur: "tibia", tibia: "femur" } });
    rejects("humerus on the thigh", limbs, { kind: "assign", placed: { ...limbs.answer, humerus: "femur", femur: "humerus" } });
    const tube = lvl<AssignLevel>("digest-order");
    const flipped: Placed = {};
    for (const [k, v] of Object.entries(tube.answer)) flipped[k] = `s${6 - Number(v.slice(1))}`;
    rejects("food tube upside down", tube, { kind: "assign", placed: flipped });
    const swapped = { ...tube.answer, stomach: "s4", "small-intestine": "s3" };
    rejects("stomach and small intestine swapped", tube, { kind: "assign", placed: swapped });
    const loop = lvl<AssignLevel>("blood-loop");
    rejects("blood goes body, lungs, heart", loop, { kind: "assign", placed: { body: "s1", lungs: "s2", "heart-right": "s3", "heart-left": "s4" } });
    rejects("blood loop backwards", loop, { kind: "assign", placed: { body: "s1", "heart-left": "s2", lungs: "s3", "heart-right": "s4" } });
    const av = lvl<AssignLevel>("artery-vein");
    rejects("every vessel called an artery", av, { kind: "assign", placed: Object.fromEntries(av.items.map((i) => [i.id, "artery"])) });
    rejects("arteries and veins swapped", av, { kind: "assign", placed: { "to-lungs": "vein", "to-body": "vein", "from-body": "artery", "from-lungs": "artery" } });
    const senses = lvl<AssignLevel>("senses");
    rejects("taste with the nose, smell with the tongue", senses, { kind: "assign", placed: { ...senses.answer, taste: "nose", smell: "tongue" } });
    const gas = lvl<AssignLevel>("gas-swap");
    rejects("oxygen out and carbon dioxide in", gas, { kind: "assign", placed: { oxygen: "out", co2: "in" } });
    const wash = lvl<AssignLevel>("wash-hands");
    rejects("soap before water", wash, { kind: "assign", placed: { ...wash.answer, wet: "s2", soap: "s1" } });
    const eye = lvl<AssignLevel>("eye-path");
    rejects("retina before the lens", eye, { kind: "assign", placed: { ...eye.answer, lens: "s4", retina: "s3" } });
}

// choices levels
for (const l of LEVELS) {
    if (l.kind !== "choices") continue;
    for (const [qi, q] of l.questions.entries()) {
        if (new Set(q.options).size !== 3) fail(l.id, `question ${qi + 1} needs 3 different options`);
        if (![0, 1, 2].includes(q.answer)) fail(l.id, `question ${qi + 1} has a bad answer`);
        for (let o = 0; o < 3; o++) {
            if (o === q.answer) continue;
            const picks = l.questions.map((x) => x.answer as number | null);
            picks[qi] = o;
            rejects(`${l.id}: question ${qi + 1} option ${o}`, l, { kind: "choices", picks });
        }
    }
    const answers = new Set(l.questions.map((q) => q.answer));
    if (l.questions.length > 2 && answers.size < 2) fail(l.id, "every right answer sits in the same place");
}
// journey
{
    const l = lvl<JourneyLevel>("sandwich-journey");
    for (const [i, s] of l.stops.entries()) {
        if (new Set(s.options).size !== 3) fail(l.id, `stop ${i + 1} needs 3 different options`);
        eq(`stop ${i + 1}: the right answer moves on`, journeyStep(l as never, i, s.answer), i + 1);
        for (let o = 0; o < 3; o++) {
            if (o === s.answer) continue;
            eq(`stop ${i + 1}: option ${o} stays`, journeyStep(l as never, i, o), i);
            wrongRejected++;
        }
    }
    eq("past the end nothing moves", journeyStep(l as never, 9, 0), 9);
}
// joints
for (const l of LEVELS) {
    if (l.kind !== "joint") continue;
    if (new Set(l.options).size !== 3) fail(l.id, "needs 3 different options");
    const reachedAll = Object.fromEntries(l.goals.map((g) => [g.axis, g.reach]));
    for (const g of l.goals) if (jointClamp(l.joint, g.axis, 999) < g.reach) fail(l.id, `goal ${g.axis} is beyond what the joint can do`);
    for (let o = 0; o < 3; o++) if (o !== l.answer) rejects(`${l.id}: wrong joint type ${o}`, l, { kind: "joint", reached: reachedAll, answer: o });
    rejects(`${l.id}: right answer, never moved`, l, { kind: "joint", reached: {}, answer: l.answer });
    for (const g of l.goals) rejects(`${l.id}: ${g.axis} not moved far enough`, l, { kind: "joint", reached: { ...reachedAll, [g.axis]: g.reach - 1 }, answer: l.answer });
    rejects(`${l.id}: moved but no answer`, l, { kind: "joint", reached: reachedAll, answer: null });
}
// muscles
for (const l of LEVELS) {
    if (l.kind !== "muscle") continue;
    const want = whichShortens(l.start, l.goal);
    eq(`${l.id}: the shortening muscle`, want, l.dir === "bend" ? "biceps" : "triceps");
    for (const a of ["biceps", "triceps", "none"]) if (a !== want) rejects(`${l.id}: answer ${a}`, l, { kind: "muscle", angle: l.goal, answer: a });
    rejects(`${l.id}: right answer, arm not moved enough`, l, { kind: "muscle", angle: l.dir === "bend" ? l.goal + 5 : l.goal - 5, answer: want });
    rejects(`${l.id}: moved the wrong way`, l, { kind: "muscle", angle: l.start, answer: want });
    rejects(`${l.id}: no answer`, l, { kind: "muscle", angle: l.goal, answer: null });
}
// breathing
for (const l of LEVELS) {
    if (l.kind !== "breath") continue;
    rejects(`${l.id}: diaphragm not moved enough`, l, { kind: "breath", d: l.dir === "in" ? l.goal - 0.1 : l.goal + 0.1 });
    rejects(`${l.id}: moved the wrong way`, l, { kind: "breath", d: l.dir === "in" ? 0 : 1 });
}
// exercise
for (const l of LEVELS) {
    if (l.kind !== "exercise") continue;
    rejects(`${l.id}: no taps`, l, { kind: "exercise", events: [] });
    const good = (solutionState(l) as { events: BreathEvent[] }).events;
    rejects(`${l.id}: one breath missing`, l, { kind: "exercise", events: good.slice(0, -2) });
    rejects(`${l.id}: far too fast`, l, { kind: "exercise", events: good.map((e, i) => ({ ...e, t: i * 500 })) });
}
// pulse
for (const l of LEVELS) {
    if (l.kind !== "pulse") continue;
    rejects(`${l.id}: no taps`, l, { kind: "pulse", taps: [] });
    rejects(`${l.id}: too slow`, l, { kind: "pulse", taps: Array.from({ length: 8 }, (_, i) => i * beatMs(l.bpm) * 1.6) });
}
// activity
for (const l of LEVELS) {
    if (l.kind !== "activity") continue;
    const good = HEART_ACTIVITIES.filter((a) => activitySolvedBy(l, a.id));
    const bad = HEART_ACTIVITIES.filter((a) => !activitySolvedBy(l, a.id));
    if (!good.length || !bad.length) fail(l.id, "needs both right and wrong activities");
    for (const a of bad) rejects(`${l.id}: ${a.id}`, l, { kind: "activity", activity: a.id });
}
function activitySolvedBy(l: Level, id: string) {
    return solved(l, { kind: "activity", activity: id });
}

// ---------- words ----------
{
    const texts: [string, string][] = [];
    const walk = (where: string, v: unknown) => {
        if (typeof v === "string") texts.push([where, v]);
        else if (Array.isArray(v)) v.forEach((x) => walk(where, x));
        else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (k !== "id") walk(where, x);
    };
    for (const l of LEVELS) walk(l.id, l);
    for (const w of WORLDS) walk(`world ${w.title}`, w);
    let longest = 0;
    for (const [where, t] of texts) {
        if (/[\u2013\u2014]/.test(t)) fail(where, `dash in "${t}"`);
        if (t.includes("  ")) fail(where, `double space in "${t}"`);
        if (t !== t.trim()) fail(where, `spaces around "${t}"`);
    }
    for (const l of LEVELS)
        for (const key of ["story", "hint", "tip"] as const) {
            const sentences = l[key].split(/(?<=[.!?])\s+/);
            for (const s of sentences) {
                const n = s.split(/\s+/).length;
                longest = Math.max(longest, n);
                if (n > 22) fail(l.id, `${key} sentence has ${n} words: "${s}"`);
            }
            if (!/[.!?]$/.test(l[key])) fail(l.id, `${key} should end with a full stop`);
        }
    for (const l of LEVELS) if (l.title.length > 32) fail(l.id, "title is long");
    eq("longest sentence is 22 words or fewer", longest <= 22, true);
}

const mix = (k: string) => LEVELS.filter((l) => l.kind === k).length;
if (LEVELS.length < 30) fail("levels", `only ${LEVELS.length} levels`);
if (wrongRejected < 30) fail("wrong answers", `only ${wrongRejected} wrong answers were tried`);

if (failed) {
    for (const p of problems.slice(0, 40)) console.log(`✗ ${p}`);
    console.log(`${failed} failure(s)`);
    process.exit(1);
}
console.log(`all good: ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable and none is solved at the start (${assignCount} drag-and-drop, ${mix("choices")} quiz, ${mix("muscle")} muscle, ${mix("joint")} joint, ${mix("reaction")} reaction), ${wrongRejected} wrong answers rejected, facts match the sources (${ADULT_BONES} bones), heart-rate and reaction rules hold, no dashes and no sentence over 22 words`);
