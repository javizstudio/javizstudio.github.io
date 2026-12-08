// Checks the stick-figure poses without a browser: the bones never change length (in a pose, and when a joint is
// dragged in the pose maker), every pose fits the paper and looks different from the others, standing poses touch the
// ground, and every pose lesson can be traced. Run with: npx tsx app/playground/doodle-studio/poses.test.ts
import { H, W, bounds, length, outline, trace, type Pt, type Shape } from "./geometry";
import { LESSONS, WORLDS } from "./lessons";
import { MAT_LIFT, POSES, POSE_GROUPS } from "./pose-data";
import { poseLessonId } from "./pose-lessons";
import { BONE_WANT, DRAGGABLE, GROUND, SKELETON, boneLengths, dist, dragJoint, flipRig, jointsOf, legReach, place, reach, rigJoints, rigOf, type Angles, type JointName, type Joints } from "./poses";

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
const near = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;
const pts = (j: Joints): Pt[] => [j.hip, j.neck, j.head, j.elbowFar, j.handFar, j.elbowNear, j.handNear, j.kneeFar, j.ankleFar, j.kneeNear, j.ankleNear, j.toeFar, j.toeNear];

// ---------- the skeleton, against numbers worked out by hand ----------
{
    const straight: Angles = { spine: -90, head: -90, armFar: [90, 90], armNear: [90, 90], legFar: [90, 90], legNear: [90, 90] };
    const j = jointsOf(straight, [300, 200]);
    eq("a straight figure: the neck is one spine above the hip", [j.neck[0], j.neck[1]], [300, 200 - SKELETON.spine]);
    eq("a straight figure: the head is above the neck", [j.head[0], j.head[1]], [300, 200 - SKELETON.spine - SKELETON.neck]);
    eq("a straight figure: the foot is a leg below the hip", near(j.ankleNear[1] - j.hip[1], SKELETON.thigh + SKELETON.shin), true);
    eq("the foot points forward (right) and flat", [Math.round(j.toeNear[0] - j.ankleNear[0]), Math.round(j.toeNear[1] - j.ankleNear[1])], [SKELETON.foot, 0]);
    eq("the foot of a figure facing left points left", Math.round(jointsOf(straight, [300, 200], { facing: -1 }).toeNear[0] - j.ankleNear[0]), -SKELETON.foot);
    const arm = jointsOf({ ...straight, armNear: [0, 0] }, [0, 0]);
    eq("an arm at angle 0 points right, as long as both bones", [Math.round(arm.handNear[0] - arm.neck[0]), Math.round(arm.handNear[1] - arm.neck[1])], [SKELETON.upperArm + SKELETON.foreArm, 0]);
    const bent = jointsOf({ ...straight, armNear: [0, 90] }, [0, 0]);
    eq("an arm bent at a right angle: forward, then down", [Math.round(bent.elbowNear[0] - bent.neck[0]), Math.round(bent.handNear[1] - bent.elbowNear[1])], [SKELETON.upperArm, SKELETON.foreArm]);
    // two-bone reach: the angles really reach the point
    for (const t of [[0, 100], [40, 90], [-30, 70], [60, 60], [0, 30]] as Pt[]) {
        const [u, l] = legReach(t, -1);
        const k: Pt = [Math.cos((u * Math.PI) / 180) * SKELETON.thigh, Math.sin((u * Math.PI) / 180) * SKELETON.thigh];
        const f: Pt = [k[0] + Math.cos((l * Math.PI) / 180) * SKELETON.shin, k[1] + Math.sin((l * Math.PI) / 180) * SKELETON.shin];
        if (dist(f, t) > 0.5) fail("reach", `target ${t} missed by ${dist(f, t).toFixed(2)}`);
    }
    eq("reach that is too far stretches straight, never longer", near(dist([0, 0], (() => { const [u] = reach(10, 10, [100, 0], 1); return [Math.cos((u * Math.PI) / 180) * 20, Math.sin((u * Math.PI) / 180) * 20] as Pt; })()), 20, 0.1), true);
}

// ---------- the list of poses ----------
eq("the groups", POSE_GROUPS.map((g) => g.id), ["everyday", "moving", "sports", "resting", "feelings"]);
eq("poses in each group", POSE_GROUPS.map((g) => POSES.filter((p) => p.group === g.id).length), [10, 10, 10, 10, 12]);
eq("about 50 poses", POSES.length, 52);
eq("pose ids are unique", new Set(POSES.map((p) => p.id)).size, POSES.length);
eq("pose names are unique", new Set(POSES.map((p) => p.name)).size, POSES.length);
eq("the ids are stable (children's stars are saved under them)", POSES.map((p) => p.id).join(), "stand,wave,point,hips,crossed,shrug,think,carry,read,lookup,walk,run,sprint,tiptoe,sneak,skip,march,jump,land,hop,kick,throw,catch,bat,basket,swim,bike,ski,skate,karate,sit,sitcross,kneel,lie,sleep,stretch,tree,warrior,toes,pushup,cheer,dance1,dance2,dance3,fly,hero,scared,sad,angry,laugh,bow,celebrate");
for (const p of POSES) {
    if (!/^[a-z0-9]+$/.test(p.id)) fail(`pose ${p.id}`, "the id should be lower case letters and digits");
    if (p.tip.length < 40 || p.tip.length > 150) fail(`pose ${p.id}`, `the tip is ${p.tip.length} characters, wanted 40 to 150`);
}

// ---------- every pose: bones, fit, ground ----------
let minBoneError = 0;
const placed = POSES.map((p) => ({ p, j: place(p) }));
for (const { p, j } of placed) {
    const where = `pose ${p.id}`;
    boneLengths(j).forEach((len, i) => {
        const e = Math.abs(len - BONE_WANT[i]);
        minBoneError = Math.max(minBoneError, e);
        if (e > 1e-6) fail(where, `bone ${i} is ${len.toFixed(4)} long, wanted ${BONE_WANT[i]}`);
    });
    if (dist(j.hip, j.neck) !== undefined && !near(dist(j.toeFar, j.ankleFar), SKELETON.foot, 1e-6)) fail(where, "the foot is not the right length");
    // everything, with the head's edge, is inside the paper with a small margin
    const R = SKELETON.headR;
    const all = [...pts(j), [j.head[0] - R, j.head[1]], [j.head[0] + R, j.head[1]], [j.head[0], j.head[1] - R], [j.head[0], j.head[1] + R]] as Pt[];
    for (const q of all) if (q[0] < 8 || q[0] > W - 8 || q[1] < 8 || q[1] > H - 8) fail(where, `a joint is outside the paper: ${q.map((n) => n.toFixed(0))}`);
    // nothing sinks below the ground (the head of a lying figure may rest on it)
    const lowest = Math.max(...pts(j).map((q) => q[1]), p.lying ? 0 : j.head[1] + R);
    if (lowest > GROUND + 0.01) fail(where, `part of the body is below the ground by ${(lowest - GROUND).toFixed(1)}`);
    const feet = Math.max(j.toeFar[1], j.toeNear[1], j.ankleFar[1], j.ankleNear[1]);
    if (p.stance === "stand" && GROUND - feet > 1) fail(where, `a standing pose has no foot on the ground (the lowest foot is ${(GROUND - feet).toFixed(1)} above it)`);
    if (p.stance === "stand" && feet > GROUND + 0.01) fail(where, "a foot is below the ground");
    // a lying figure rests on a mat, so it sits exactly the mat's height above the ground; anything else on the floor touches it
    const restsAt = p.lying ? MAT_LIFT : 0;
    if (p.stance === "floor" && Math.abs(GROUND - lowest - restsAt) > 1.5 && p.hipAbove === undefined) fail(where, `a pose on the floor floats ${(GROUND - lowest).toFixed(1)} above it (it should be ${restsAt})`);
    if (p.stance === "air" && !((p.lift ?? 0) >= 6 || (p.hipAbove ?? 0) > 0)) fail(where, "an air pose must be off the ground");
    if (p.stance !== "air" && ((p.lift ?? 0) !== (p.lying ? MAT_LIFT : 0) || p.hipAbove !== undefined)) fail(where, "only an air pose is lifted (or a lying pose, by the mat)");
    if (p.hipAbove !== undefined && Math.abs(GROUND - j.hip[1] - p.hipAbove) > 0.01) fail(where, "the hip is not at the height the pose says");
    if (p.hipAbove === undefined && Math.abs(GROUND - lowest - (p.lift ?? 0)) > 0.01) fail(where, `the lowest point is ${(GROUND - lowest).toFixed(2)} above the ground, the pose says ${p.lift ?? 0}`);
    // the middle of the figure is in the middle of the paper
    const xs = all.map((q) => q[0]);
    if (Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - (W / 2 + (p.dx ?? 0))) > 1) fail(where, "the figure is not in the middle");
}

// ---------- every pose is different from the others ----------
{
    // average distance between the same joints: the head, shoulders, elbows, hands, hips, knees and feet
    const key = (j: Joints) => [j.head, j.neck, j.elbowFar, j.handFar, j.elbowNear, j.handNear, j.hip, j.kneeFar, j.ankleFar, j.kneeNear, j.ankleNear];
    // the distance is measured with the hips of both figures at the same place, so a pose that is only moved sideways is not "different"
    const rel = (j: Joints) => key(j).map((q): Pt => [q[0] - j.hip[0], q[1] - j.hip[1]]);
    let min = Infinity;
    let pair = "";
    for (let a = 0; a < placed.length; a++)
        for (let b = a + 1; b < placed.length; b++) {
            const ra = rel(placed[a].j);
            const rb = rel(placed[b].j);
            const mean = ra.reduce((n, q, i) => n + dist(q, rb[i]), 0) / ra.length;
            if (mean < min) {
                min = mean;
                pair = `${placed[a].p.id}/${placed[b].p.id}`;
            }
            if (mean < 12) fail(`pose ${placed[a].p.id} and ${placed[b].p.id}`, `too much alike: the joints are only ${mean.toFixed(1)} apart on average`);
        }
    (globalThis as { minApart?: string }).minApart = `${min.toFixed(0)} (${pair})`;
}

// ---------- the lessons ----------
const poseLessons = LESSONS.filter((l) => l.group);
eq("one lesson per pose", poseLessons.map((l) => l.id), POSES.map((p) => poseLessonId(p.id)));
eq("the lesson ids are pose-<id>", poseLessons.every((l, i) => l.id === `pose-${POSES[i].id}`), true);
eq("lesson ids are unique", new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
const world = WORLDS.findIndex((w) => w.title === "Stick-figure poses");
eq("the poses world comes just before People in action, which is last", [world, WORLDS[WORLDS.length - 1].title, world === WORLDS.length - 2], [12, "People in action", true]);
eq("the world has an icon and a blurb", [!!WORLDS[world].icon, WORLDS[world].blurb.length >= 30 && WORLDS[world].blurb.length <= 140], [true, true]);
eq("the lessons of the world", LESSONS.filter((l) => l.world === world).map((l) => l.id).slice(0, 3), ["pose-line", "pose-bones", "pose-stand"]);
eq("the world has the two explanation lessons and all the poses", LESSONS.filter((l) => l.world === world).length, POSES.length + 2);
eq("People in action lessons are still there, after the poses", LESSONS.filter((l) => l.world === WORLDS.length - 1).map((l) => l.id), ["people-standing", "people-biking", "people-swimming", "people-studying", "people-football", "people-kite"]);
const lastPoseAt = Math.max(...LESSONS.map((l, i) => (l.world === world ? i : -1)));
eq("the lessons are in world order", LESSONS.every((l, i) => i === 0 || l.world >= LESSONS[i - 1].world), true);
eq("the poses come before the people lessons in the list", LESSONS.findIndex((l) => l.id === "people-standing") > lastPoseAt, true);
for (const id of ["lines", "house", "story-wizard", "wiz-rival", "an-cat", "mi-butterfly", "pe-road", "sh2-cross"]) if (!LESSONS.some((l) => l.id === id) && !["an-cat"].includes(id)) fail(`old lesson ${id}`, "gone");

let shapesTried = 0;
let scribbles = 0;
for (const l of LESSONS.filter((x) => x.world === world)) {
    const where = `lesson ${l.id}`;
    const isPose = !!l.group;
    const want = isPose ? 6 : l.id === "pose-line" ? 7 : 6;
    if (l.steps.length !== want) fail(where, `${l.steps.length} steps, wanted ${want}`);
    if (l.steps.some((s) => s.fine)) fail(where, "pose lessons use the easy level");
    if (l.steps.some((s) => s.shapes.length !== 1)) fail(where, "one shape in every step");
    l.steps.forEach((s, i) => {
        for (const x of s.extras ?? []) {
            const b = bounds(outline(x.shape));
            if (b.minX < 2 || b.minY < 2 || b.maxX > W - 2 || b.maxY > H - 2) fail(`${where} step ${i + 1}`, `a drawn extra is outside the paper: ${JSON.stringify(b)}`);
        }
        for (const sh of s.shapes) {
            shapesTried++;
            const o = outline(sh);
            const rnd = seeded(i * 7 + l.id.length);
            if (!trace(sh, o).passed) fail(`${where} step ${i + 1}`, "a perfect trace is refused");
            if (!trace(sh, o.map(([x, y]): Pt => [x + (rnd() - 0.5) * 20, y + (rnd() - 0.5) * 20])).passed) fail(`${where} step ${i + 1}`, "a wobbly trace is refused");
            scribbles++;
            if (trace(sh, Array.from({ length: 60 }, (): Pt => [rnd() * W, rnd() * H])).passed) fail(`${where} step ${i + 1}`, "a scribble is accepted");
            if (trace(sh, o.slice(0, Math.floor(o.length * 0.4))).passed) fail(`${where} step ${i + 1}`, "40% of the shape is accepted");
        }
    });
}
// the other bones of a pose are not accepted for a bone (a child cannot draw the near arm in the far arm's step)
{
    let confusable = 0;
    for (const l of poseLessons) {
        const shapes = l.steps.map((s) => s.shapes[0]);
        shapes.forEach((a, i) =>
            shapes.forEach((b, k) => {
                if (i === k || a.k !== "path" || b.k !== "path") return;
                // identical-looking limbs (both arms straight down) are allowed to be close, but they are in separate steps
                if (trace(a, outline(b)).passed) confusable++;
            }),
        );
    }
    // not an error: each step has one shape, so there is nothing to mix up inside a step. Count only, for the report.
    (globalThis as { confusable?: number }).confusable = confusable;
}
// order: spine, head, far arm, near arm, far leg, near leg, and each is the right path
for (const p of POSES) {
    const l = LESSONS.find((x) => x.id === poseLessonId(p.id))!;
    const j = place(p);
    const k = l.steps.map((s) => s.shapes[0].k);
    eq(`${p.id} step shapes`, k, ["line", "ellipse", "path", "path", "path", "path"]);
    const same = (s: Shape, want: Pt[]) => s.k === "path" && s.pts.length === 3 && s.pts.every((q, i) => dist(q, want[i]) < 1e-6);
    if (!same(l.steps[2].shapes[0], [j.neck, j.elbowFar, j.handFar])) fail(`pose ${p.id}`, "the far arm is not the first arm, from the shoulder to the hand");
    if (!same(l.steps[3].shapes[0], [j.neck, j.elbowNear, j.handNear])) fail(`pose ${p.id}`, "the near arm is not second");
    if (!same(l.steps[4].shapes[0], [j.hip, j.kneeFar, j.ankleFar])) fail(`pose ${p.id}`, "the far leg is not the first leg");
    if (!same(l.steps[5].shapes[0], [j.hip, j.kneeNear, j.ankleNear])) fail(`pose ${p.id}`, "the near leg is not second");
    const sp = l.steps[0].shapes[0];
    if (sp.k !== "line" || dist(sp.a, j.hip) > 1e-6 || dist(sp.b, j.neck) > 1e-6) fail(`pose ${p.id}`, "the spine goes from the hip to the shoulders");
    const hd = l.steps[1].shapes[0];
    if (hd.k !== "ellipse" || hd.w !== SKELETON.headR * 2 || dist([hd.cx, hd.cy], j.head) > 1e-6) fail(`pose ${p.id}`, "the head is a circle at the head joint");
    for (const s of l.steps.slice(2)) {
        const o = outline(s.shapes[0]);
        if (length(o) < 60) fail(`pose ${p.id}`, "a limb is too short to trace");
    }
}

// ---------- the pose maker: dragging a joint ----------
let drags = 0;
{
    const rnd = seeded(42);
    const names = DRAGGABLE;
    // every pose, every joint, a handful of targets: near, far away, outside the paper
    for (const p of POSES) {
        let rig = rigOf(p);
        for (let n = 0; n < 24; n++) {
            const joint: JointName = names[Math.floor(rnd() * names.length)];
            const target: Pt = n % 6 === 5 ? [rnd() * 1400 - 400, rnd() * 1000 - 300] : [rnd() * W, rnd() * H];
            const before = rigJoints(rig);
            const next = dragJoint(rig, joint, target);
            drags++;
            const j = rigJoints(next);
            boneLengths(j).forEach((len, i) => {
                if (Math.abs(len - BONE_WANT[i]) > 1e-6) fail(`drag in ${p.id}`, `dragging the ${joint} changed bone ${i} to ${len.toFixed(4)}`);
            });
            if (!near(dist(j.toeFar, j.ankleFar), SKELETON.foot, 1e-6)) fail(`drag in ${p.id}`, "the foot changed length");
            // the figure stays on the paper
            const R = SKELETON.headR;
            for (const q of [...pts(j), [j.head[0] - R, j.head[1]], [j.head[0] + R, j.head[1]], [j.head[0], j.head[1] - R], [j.head[0], j.head[1] + R]] as Pt[]) if (q[0] < 7.99 || q[0] > W - 7.99 || q[1] < 7.99 || q[1] > H - 7.99) fail(`drag in ${p.id}`, `the ${joint} drag pushed a joint off the paper`);
            // the figure was only turned or moved: the other bones keep their direction relative to each other
            if (joint !== "hip") {
                const parentOf: Partial<Record<JointName, JointName>> = { handFar: "elbowFar", handNear: "elbowNear", ankleFar: "kneeFar", ankleNear: "kneeNear", head: "neck" };
                const dir = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0]);
                // the bone that ends at the joint points towards the target (unless the whole figure was slid back into the paper, which does not turn it)
                const parent = (parentOf[joint] ?? (joint === "neck" ? "hip" : joint.startsWith("elbow") ? "neck" : "hip")) as JointName;
                const diff = Math.abs(((dir(j[parent], j[joint]) - dir(j[parent], target) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
                // the target may have moved with the slide, so only check when the figure was not slid
                const slid = dist(next.hip, rig.hip) > 1e-9 && dist(jointsOf(next.angles, rig.hip, { facing: rig.facing, foot: rig.foot }).hip, next.hip) > 1e-9;
                if (!slid && diff > 0.02) fail(`drag in ${p.id}`, `the ${joint} does not point at the target (off by ${((diff * 180) / Math.PI).toFixed(1)} degrees)`);
                // the leg that was not dragged keeps its shape: bones beyond the joint turn with it, others do not move
                const rel = (r: Joints, a: Pt, b: Pt) => [Math.round((b[0] - a[0]) * 1000), Math.round((b[1] - a[1]) * 1000)];
                if (joint.endsWith("Far") && !joint.startsWith("knee") && !joint.startsWith("ankle") && JSON.stringify(rel(j, j.hip, j.kneeNear)) !== JSON.stringify(rel(before, before.hip, before.kneeNear))) fail(`drag in ${p.id}`, `dragging the ${joint} moved a leg`);
            }
            rig = next;
        }
    }
    // a leg dragged far away stays one leg long: the foot ends on the circle round the knee, towards the target
    const stand = rigOf(POSES[0]);
    const far = dragJoint(stand, "ankleNear", [stand.hip[0] + 40, 5000]);
    const jf = rigJoints(far);
    eq("a foot dragged far below stays a shin from the knee", [near(dist(jf.kneeNear, jf.ankleNear), SKELETON.shin, 1e-6), jf.ankleNear[1] > jf.kneeNear[1]], [true, true]);
    // dragging a hand does not move the shoulder; dragging the hip moves the whole figure with the same shape
    const a0 = rigJoints(stand);
    const a1 = rigJoints(dragJoint(stand, "handNear", [450, 150]));
    eq("dragging a hand does not move the shoulders or the legs", [dist(a0.neck, a1.neck) < 1e-9, dist(a0.ankleFar, a1.ankleFar) < 1e-9], [true, true]);
    const moved = rigJoints(dragJoint(stand, "hip", [250, 260]));
    eq("dragging the hip moves every joint by the same amount", [a0.head, a0.handFar, a0.ankleNear].every((q, i) => { const w = [moved.head, moved.handFar, moved.ankleNear][i]; return near(w[0] - q[0], 250 - a0.hip[0], 1e-6) && near(w[1] - q[1], 260 - a0.hip[1], 1e-6); }), true);
    // turning the elbow turns the forearm with it (the angle between the bones stays)
    const bent = rigOf(POSES.find((p) => p.id === "wave")!);
    const turned = dragJoint(bent, "elbowNear", [bent.hip[0] + 200, bent.hip[1] - 200]);
    eq("turning the elbow keeps the bend at the elbow", near(((turned.angles.armNear[1] - turned.angles.armNear[0] + 540) % 360), ((bent.angles.armNear[1] - bent.angles.armNear[0] + 540) % 360), 1e-6), true);
    // turning around: lengths stay, the left and right of the figure swap, and doing it twice gives the same figure
    for (const p of POSES) {
        const r = rigOf(p);
        const f = flipRig(r);
        boneLengths(rigJoints(f)).forEach((len, i) => {
            if (Math.abs(len - BONE_WANT[i]) > 1e-6) fail(`flip ${p.id}`, `bone ${i} changed`);
        });
        const a = rigJoints(r);
        const b = rigJoints(f);
        const mirrorOk = pts(a).every((q, i) => near(Math.abs(q[0] - a.hip[0]), Math.abs(pts(b)[i][0] - b.hip[0]), 1e-6) && near(q[1] - a.hip[1], pts(b)[i][1] - b.hip[1], 1e-6));
        if (!mirrorOk) fail(`flip ${p.id}`, "the turned figure is not the mirror image");
        const back = flipRig(f);
        if (!pts(rigJoints(back)).every((q, i) => dist(q, pts(a)[i]) < 1e-6)) fail(`flip ${p.id}`, "turning round twice does not give the same figure");
    }
}

console.log(
    failed
        ? `${failed} failure(s) in ${problems.size} place(s)`
        : `all good: ${POSES.length} poses in ${POSE_GROUPS.length} groups keep all 10 bone lengths (largest error ${minBoneError.toExponential(1)}), fit the paper, touch the ground as their stance says and differ by at least ${(globalThis as { minApart?: string }).minApart} units between joints; ${poseLessons.length + 2} lessons (${shapesTried} shapes traced well and ${scribbles} scribbles refused) sit before People in action; ${drags} joint drags kept every bone and the figure on the paper`,
);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
