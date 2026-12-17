// Sketch Academy tests. Run: npx tsx app/playground/sketch-academy/sketch.test.ts
// The brush is checked against its own rules (pressure, grade, layering, erasers, stump, grain), the renderer against
// geometry we can work out by hand (Lambert's law, the lit share of a sphere, where a cast shadow falls), the
// scoring against hand-made strokes (perfect, a little off, very off), and every drill against a good and a bad example.

import { SketchBoard } from "./board";
import { drillById, DRILLS, scoreDrill, UNITS } from "./drills";
import { ctxFor } from "./drill-types";
import { ellipseError, ellipsePoints, fitEllipse, mk, orientDiff, straight, type Pt } from "./geom";
import { DARK, GRADES, GRADE_INFO, makeGrain, Paper, posterize, PH, PW, scaleValue, stepValue, type Grade, type Stroke } from "./paper";
import { convergenceError, intersect, lineOfAction, loomis, onePointBox, poseDraw, twoPointBox, vpPoint, VERTICAL } from "./refs";
import { AMBIENT, CAMERA, CONE_SCENE, CUBE_SCENE, CYLINDER_SCENE, EGG_SCENE, hitObj, lambert, lightVec, project, renderScene, SPHERE_SCENE, STILL_LIFE, V_MIN, ZONE, zoneMean, type Light, type V3 } from "./render3d";
import { edgeProfile, hatchStats, levelsUsed, PASS_SCORE, scoreCircles, scoreCrossHatch, scoreEllipseTargets, scoreGradation, scoreHatching, scoreLoomis, scoreStraightLines, scoreThirds, scoreValueBoxes, starsFor, strokesIn, twoFamilies, verdictFor, type LineTarget } from "./score";
import { POSES } from "../doodle-studio/pose-data";
import { addToGallery, dayKey, decodeGray, emptyProgress, encodeGray, GALLERY_MAX, makeThumb, parseProgress, recordScore, removeFromGallery, streak, THUMB_H, THUMB_W, unitStars } from "./store";
import { ellipseStroke, hatchLines, wavy } from "./strokes";

let fails = 0;
let checks = 0;
const fail = (m: string) => {
    fails++;
    console.log("✗ " + m);
};
function ok(cond: boolean, msg: string) {
    checks++;
    if (!cond) fail(msg);
}
const near = (a: number, b: number, tol: number, msg: string) => ok(Math.abs(a - b) <= tol, `${msg}: got ${a.toFixed(4)}, want ${b.toFixed(4)} ± ${tol}`);
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

// ================= 1. the pencil =================
const line = (g: Grade, p: number, y = 60, x0 = 20, x1 = 200, tx = 0, ty = 0): Stroke => ({ tool: "pencil", grade: g, pts: [{ x: x0, y, p, t: 0, tx, ty }, { x: x1, y, p, t: 100, tx, ty }] });
/** mean tone along the middle of a horizontal stroke, over a band of rows around it */
const toneOn = (pa: Paper, y = 60) => {
    let s = 0;
    let n = 0;
    for (let x = 50; x < 170; x++) for (let k = -1; k <= 1; k++) {
        s += pa.tone[(y + k) * pa.w + x];
        n++;
    }
    return s / n;
};
const widthOf = (pa: Paper, y = 60) => {
    let w = 0;
    for (let k = -12; k <= 12; k++) if (pa.tone[(y + k) * pa.w + 110] > 0.01) w++;
    return w;
};
const cv = (pa: Paper, y = 60) => {
    const v: number[] = [];
    for (let x = 50; x < 170; x++) v.push(pa.tone[y * pa.w + x]);
    const m = mean(v);
    return Math.sqrt(mean(v.map((q) => (q - m) ** 2))) / (m || 1);
};

// darker with pressure, for every grade
for (const g of GRADES) {
    const t = [0.2, 0.4, 0.6, 0.8, 1].map((p) => {
        const pa = new Paper();
        pa.paintStroke(line(g, p));
        return toneOn(pa);
    });
    ok(t.every((v, i) => i === 0 || v > t[i - 1]), `${g}: tone should rise with pressure, got ${t.map((v) => v.toFixed(3)).join(", ")}`);
    ok(t[4] <= GRADE_INFO[g].cap + 1e-6, `${g}: tone must never pass its ceiling`);
}
// softer grades are darker and broader at the same pressure
{
    const tones = GRADES.map((g) => {
        const pa = new Paper();
        pa.paintStroke(line(g, 0.8));
        return { t: toneOn(pa), w: widthOf(pa) };
    });
    ok(tones.every((v, i) => i === 0 || v.t > tones[i - 1].t), `softer grades should be darker: ${tones.map((v) => v.t.toFixed(2)).join(", ")}`);
    ok(tones.every((v, i) => i === 0 || v.w >= tones[i - 1].w) && tones[4].w > tones[0].w, `softer grades should be broader: ${tones.map((v) => v.w).join(", ")}`);
}
// pressure and tilt widen the mark
{
    const w = (p: number, tilt: number) => {
        const pa = new Paper();
        pa.paintStroke(line("4B", p, 60, 20, 200, tilt, 0));
        return widthOf(pa);
    };
    ok(w(1, 0) > w(0.3, 0), "harder pressure should make a wider mark");
    ok(w(0.8, 65) > w(0.8, 0) + 3, `a tilted pencil should make a clearly wider mark (${w(0.8, 65)} vs ${w(0.8, 0)})`);
}
// layering: diminishing returns, ceiling, no pure black quickly
{
    for (const g of ["HB", "6B"] as Grade[]) {
        const pa = new Paper();
        const seq: number[] = [];
        for (let n = 1; n <= 12; n++) {
            pa.paintStroke(line(g, 0.6));
            seq.push(toneOn(pa));
        }
        const gain = seq.map((v, i) => (i === 0 ? v : v - seq[i - 1]));
        ok(gain.slice(1).every((v, i) => v <= gain[i] + 1e-4 && v >= 0), `${g}: each extra layer should add less than the one before`);
        ok(seq[11] <= GRADE_INFO[g].cap + 1e-6, `${g}: layers must stay under the ceiling`);
        ok(seq[0] < 0.7 * GRADE_INFO[g].cap, `${g}: one light layer is nowhere near the ceiling (${seq[0].toFixed(2)})`);
    }
    const pa = new Paper();
    pa.paintStroke(line("HB", 1));
    pa.paintStroke(line("HB", 1));
    pa.paintStroke(line("HB", 1));
    ok(1 - toneOn(pa) * DARK > 0.4, "three heavy HB strokes still look grey, not black");
    // a hard pencil over a soft one cannot lighten it, and over an area already past its ceiling adds nothing
    const soft = new Paper();
    soft.paintStroke(line("6B", 1));
    soft.paintStroke(line("6B", 1));
    const before = toneOn(soft);
    soft.paintStroke(line("2H", 1));
    near(toneOn(soft), before, 1e-6, "a 2H over dark 6B leaves it alone");
}
// grain: light strokes are patchy, heavy strokes are solid
{
    const light = new Paper();
    light.paintStroke(line("HB", 0.3));
    const heavy = new Paper();
    for (let i = 0; i < 3; i++) heavy.paintStroke(line("6B", 1));
    ok(cv(light) > 0.45, `a light stroke should be patchy (variation ${cv(light).toFixed(2)})`);
    ok(cv(heavy) < 0.1, `a heavy stroke should be solid (variation ${cv(heavy).toFixed(2)})`);
    const g1 = makeGrain(64, 64, 3);
    const g2 = makeGrain(64, 64, 3);
    const g3 = makeGrain(64, 64, 4);
    ok(g1.every((v, i) => v === g2[i]), "the grain is the same for the same seed");
    ok(g1.some((v, i) => v !== g3[i]), "another seed gives another grain");
    near(mean(Array.from(g1)), 0.5, 0.06, "grain is centred");
    ok(Math.min(...g1) >= 0 && Math.max(...g1) <= 1, "grain stays in 0..1");
}
// erasers
{
    const base = () => {
        const pa = new Paper();
        for (let i = 0; i < 4; i++) pa.paintStroke(line("4B", 0.9));
        return pa;
    };
    const wipe = (tool: "kneaded" | "hard", passes: number) => {
        const pa = base();
        const before = toneOn(pa);
        for (let i = 0; i < passes; i++) pa.paintStroke({ tool, grade: "HB", size: 8, pts: [{ x: 30, y: 60, p: 0.7, t: 0 }, { x: 190, y: 60, p: 0.7, t: 100 }] });
        return { before, after: toneOn(pa) };
    };
    const k1 = wipe("kneaded", 1);
    const h1 = wipe("hard", 1);
    ok(k1.after < k1.before && k1.after > 0.4 * k1.before, `one kneaded pass lifts some tone, not all (${k1.before.toFixed(2)} to ${k1.after.toFixed(2)})`);
    ok(h1.after < k1.after, "the hard eraser lifts more than the kneaded eraser");
    ok(wipe("hard", 3).after < 0.02, "a few hard passes clear the graphite");
    ok(wipe("kneaded", 6).after < k1.after, "more kneaded passes lift more");
    const bare = new Paper();
    bare.paintStroke({ tool: "hard", grade: "HB", size: 8, pts: [{ x: 30, y: 60, p: 1, t: 0 }, { x: 190, y: 60, p: 1, t: 100 }] });
    ok(bare.totalTone() === 0, "erasing bare paper changes nothing");
}
// the blending stump conserves tone and spreads it
{
    const pa = new Paper();
    for (let i = 0; i < 3; i++) pa.paintStroke(line("6B", 1, 100, 100, 160));
    const total = pa.totalTone();
    const outsideBefore = (() => {
        let s = 0;
        for (let y = 0; y < pa.h; y++) for (let x = 0; x < pa.w; x++) if (Math.abs(y - 100) > 4) s += pa.tone[y * pa.w + x];
        return s;
    })();
    const rows: Stroke[] = [];
    for (let k = 0; k < 4; k++) rows.push({ tool: "stump", grade: "HB", size: 9, pts: [{ x: 90, y: 100 + k * 2, p: 0.8, t: 0 }, { x: 170, y: 100 + k * 2, p: 0.8, t: 50 }] });
    pa.paintAll(rows);
    near(pa.totalTone() / total, 1, 0.04, "the stump keeps about the same total tone");
    let outside = 0;
    for (let y = 0; y < pa.h; y++) for (let x = 0; x < pa.w; x++) if (Math.abs(y - 100) > 4) outside += pa.tone[y * pa.w + x];
    ok(outside > outsideBefore + 0.5, "the stump spreads tone beyond the original line");
    let peak = 0;
    for (let x = 100; x < 160; x++) peak = Math.max(peak, pa.tone[100 * pa.w + x]);
    ok(peak < GRADE_INFO["6B"].cap * 0.95, "the stump softens the darkest part of the line");
}
// the board: undo, redo, clear
{
    const b = new SketchBoard();
    const snap0 = b.paper.snapshot();
    const draw = (y: number) => {
        b.begin("pencil", "2B", undefined, { x: 20, y, p: 0.8, t: 0 });
        b.move({ x: 100, y, p: 0.8, t: 30 });
        b.move({ x: 180, y, p: 0.8, t: 60 });
        b.end();
    };
    draw(50);
    const snap1 = b.paper.snapshot();
    draw(90);
    const snap2 = b.paper.snapshot();
    ok(b.strokes.length === 2 && b.canUndo && !b.canRedo, "two strokes are recorded");
    b.undo();
    ok(b.paper.tone.every((v, i) => v === snap1[i]) && b.strokes.length === 1, "undo restores the paper exactly");
    b.redo();
    ok(b.paper.tone.every((v, i) => v === snap2[i]) && b.strokes.length === 2, "redo brings the stroke back exactly");
    b.undo();
    draw(130);
    ok(!b.canRedo, "a new stroke empties the redo list");
    b.clear();
    ok(b.paper.totalTone() === 0 && b.strokes.length === 0, "clear wipes the paper");
    b.undo();
    ok(b.strokes.length === 2 && b.paper.totalTone() > 0, "clear can be undone");
    b.undo();
    b.undo();
    ok(b.paper.tone.every((v, i) => v === snap0[i]) && !b.canUndo, "undo all the way gives bare paper");
    b.lock(true);
    ok(b.begin("pencil", "HB", undefined, { x: 5, y: 5, p: 1, t: 0 }) === null, "a locked board ignores strokes");
    b.lock(false);
    for (let i = 0; i < 40; i++) draw(20 + (i % 20) * 3);
    let n = 0;
    while (b.undo()) n++;
    ok(n === 30, `undo is limited to 30 steps (got ${n})`);
}
// posterize and colours
{
    const v = [1, 0.8, 0.6, 0.4, 0.2, 0.08];
    const p5 = Array.from(posterize(v, 5));
    ok(p5[0] === 4 && p5[5] === 0 && p5.every((s, i) => i === 0 || s <= p5[i - 1]), `posterize 5 keeps the order: ${p5.join(",")}`);
    ok(new Set(Array.from(posterize(Array.from({ length: 200 }, (_, i) => 0.08 + (i / 199) * 0.92), 9))).size === 9, "9 values use all 9 steps");
    ok(stepValue(0, 5) < stepValue(4, 5), "step 0 is the darkest");
    const pa = new Paper(8, 8);
    pa.tone.fill(0);
    pa.tone[0] = 1;
    const out = new Uint8ClampedArray(8 * 8 * 4);
    pa.toRGBA(out);
    ok(out[4 * 9 + 0] > 220 && out[0] < 70, "bare paper is light and full graphite is dark");
    const sc = Array.from({ length: 9 }, (_, i) => scaleValue(i, 9));
    ok(sc[0] === 1 && sc.every((x, i) => i === 0 || x < sc[i - 1]) && sc[8] > 1 - DARK, "the 9-step scale runs from white to a dark graphite can reach");
}

// ================= 2. the references =================
// Lambert
{
    const l: V3 = [0, 0.6, 0.8];
    near(lambert(l, l), 1, 1e-9, "a surface facing the light is fully lit");
    near(lambert([1, 0, 0], l), AMBIENT, 1e-9, "a surface at 90 degrees gets only ambient light");
    near(lambert([0, -0.6, -0.8], l), AMBIENT, 1e-9, "a surface facing away gets only ambient light");
    const n60: V3 = [Math.sin(Math.PI / 3), Math.cos(Math.PI / 3) * 0.6, Math.cos(Math.PI / 3) * 0.8];
    near(lambert(n60, l), AMBIENT + (1 - AMBIENT) * 0.5, 1e-9, "60 degrees from the light gives half the diffuse light");
    const v = lightVec({ az: 0, el: 0 });
    ok(v[0] < -0.99, "azimuth 0 means light from the left");
    ok(lightVec({ az: 180, el: 0 })[0] > 0.99, "azimuth 180 means light from the right");
    ok(lightVec({ az: 90, el: 0 })[2] > 0.99, "azimuth 90 means light from the front");
    near(lightVec({ az: 33, el: 90 })[1], 1, 1e-9, "elevation 90 is straight above");
    near(Math.hypot(...lightVec({ az: 33, el: 41 })), 1, 1e-9, "light vectors are unit length");
}
// ray tests on known surfaces
{
    const top = hitObj({ kind: "box", c: [0, 1, 0], half: [1, 1, 1], yaw: 0 }, [0.2, 10, 0.3], [0, -1, 0]);
    ok(!!top && Math.abs(top.n[1] - 1) < 1e-9 && Math.abs(top.t - 8) < 1e-6, "a ray from above hits the top of a cube, normal up, at the right distance");
    const side = hitObj({ kind: "box", c: [0, 1, 0], half: [1, 1, 1], yaw: 0 }, [-9, 1, 0.1], [1, 0, 0]);
    ok(!!side && Math.abs(side.n[0] + 1) < 1e-9, "a ray from the left hits the left face, normal pointing left");
    const turned = hitObj({ kind: "box", c: [0, 1, 0], half: [1, 1, 1], yaw: 45 }, [-9, 1, 0], [1, 0, 0]);
    ok(!!turned && Math.abs(Math.abs(turned.n[0]) - Math.SQRT1_2) < 1e-9 && Math.abs(turned.t - (9 - Math.SQRT2)) < 1e-6, "a cube turned 45 degrees shows a corner: normal at 45 degrees, nearer corner at sqrt(2)");
    const cyl = hitObj({ kind: "cyl", c: [0, 0, 0], r: 2, h: 3 }, [-9, 1, 0], [1, 0, 0]);
    ok(!!cyl && Math.abs(cyl.t - 7) < 1e-9 && Math.abs(cyl.n[0] + 1) < 1e-9 && cyl.n[1] === 0, "a ray hits a cylinder side with a flat radial normal");
    const cap = hitObj({ kind: "cyl", c: [0, 0, 0], r: 2, h: 3 }, [0.5, 9, 0.5], [0, -1, 0]);
    ok(!!cap && Math.abs(cap.t - 6) < 1e-9 && cap.n[1] === 1, "a ray from above hits the flat top of a cylinder");
    for (const y of [0.5, 1.5, 2.5]) {
        const cone = hitObj({ kind: "cone", c: [0, 0, 0], r: 2, h: 4 }, [-9, y, 0], [1, 0, 0]);
        ok(!!cone && Math.abs(cone.n[1] / Math.abs(cone.n[0]) - 2 / 4) < 1e-6, `a cone side leans the same at every height (y=${y})`);
        ok(!!cone && Math.abs(-9 + cone.t + 2 * (1 - y / 4)) < 1e-6, `a cone is narrower higher up (y=${y})`);
    }
    const sph = hitObj({ kind: "sphere", c: [0, 0, 0], r: 2 }, [0, 0, 9], [0, 0, -1]);
    ok(!!sph && Math.abs(sph.t - 7) < 1e-9 && Math.abs(sph.n[2] - 1) < 1e-9, "a sphere is hit at its near point, normal toward the ray");
    const egg = hitObj({ kind: "egg", c: [0, 0, 0], r: [1, 3, 1] }, [0, 9, 0], [0, -1, 0]);
    ok(!!egg && Math.abs(egg.t - 6) < 1e-9, "an egg is taller than wide");
    ok(hitObj({ kind: "sphere", c: [0, 0, 0], r: 1 }, [0, 5, 0], [1, 0, 0]) === null, "a ray that misses a sphere hits nothing");
}
// the sphere: size, the lit share of the disc and the cast shadow
{
    const SC = SPHERE_SCENE;
    const r0 = renderScene(SC, { az: 0, el: 40 });
    const c = project([0, 1.6, 0]);
    ok(r0.obj[Math.round(c[1]) * r0.w + Math.round(c[0])] === 0, "the sphere centre projects onto the sphere");
    let area = 0;
    for (let i = 0; i < r0.obj.length; i++) if (r0.obj[i] === 0) area++;
    near(area / (Math.PI * (1.6 * CAMERA.scale) ** 2), 1, 0.02, "the sphere's disc has the right size");
    // lit share of the visible disc = (1 + cos a) / 2, with a the angle between the light and the direction to the viewer
    const toViewer: V3 = [0, Math.sin((CAMERA.pitch * Math.PI) / 180), Math.cos((CAMERA.pitch * Math.PI) / 180)];
    for (const L of [{ az: 0, el: 20 }, { az: 45, el: 50 }, { az: 90, el: 10 }, { az: 135, el: 35 }, { az: 180, el: 60 }, { az: 70, el: 80 }] as Light[]) {
        const r = renderScene(SC, L);
        const lv = lightVec(L);
        const cosA = lv[0] * toViewer[0] + lv[1] * toViewer[1] + lv[2] * toViewer[2];
        let total = 0;
        let lit = 0;
        for (let i = 0; i < r.obj.length; i++)
            if (r.obj[i] === 0) {
                total++;
                if (r.nl[i] > 0) lit++;
            }
        near(lit / total, (1 + cosA) / 2, 0.015, `terminator: the lit share of the sphere for light az ${L.az} el ${L.el}`);
    }
    // the brightest point is where the surface faces the light
    {
        const L = { az: 30, el: 45 };
        const r = renderScene(SC, L);
        const lv = lightVec(L);
        const p = project([lv[0] * 1.6, 1.6 + lv[1] * 1.6, lv[2] * 1.6]);
        const here = r.value[Math.round(p[1]) * r.w + Math.round(p[0])];
        let best = 0;
        for (let i = 0; i < r.obj.length; i++) if (r.obj[i] === 0) best = Math.max(best, r.value[i]);
        near(here, best, 0.02, "the highlight is where the surface faces the light");
        near(best, 1, 0.03, "the brightest part of a lit sphere is nearly white");
    }
    // cast shadow: the shadow of the sphere's centre falls at c_xz - l_xz * r / l_y
    for (const L of [{ az: 0, el: 35 }, { az: 150, el: 30 }, { az: 60, el: 25 }] as Light[]) {
        const r = renderScene(SC, L);
        const lv = lightVec(L);
        const k = 1.6 / lv[1];
        const sh = project([-lv[0] * k, 0, -lv[2] * k]);
        const idx = Math.round(sh[1]) * r.w + Math.round(sh[0]);
        ok(r.zone[idx] === ZONE.cast && r.obj[idx] === -1, `the cast shadow covers the point under the light's line through the centre (az ${L.az})`);
        const away = project([lv[0] * k * 1.6, 0, lv[2] * k * 1.6]);
        ok(r.zone[Math.round(away[1]) * r.w + Math.round(away[0])] !== ZONE.cast, `no shadow on the lit side of the sphere (az ${L.az})`);
        // the shadow is darker than the lit table
        ok(r.value[idx] < 0.45, "the cast shadow is dark");
    }
    // straight overhead light: the shadow is under the sphere, hidden, and the table beside it is lit but darker near the contact
    {
        const r = renderScene(SC, { az: 90, el: 90 });
        const near_ = project([2.1, 0, 0.8]);
        const far = project([6.5, 0, 0.8]);
        const vNear = r.value[Math.round(near_[1]) * r.w + Math.round(near_[0])];
        const vFar = r.value[Math.round(far[1]) * r.w + Math.round(far[0])];
        ok(vFar > 0.97 && vNear < vFar - 0.04, `occlusion shadow: the table is darker near the sphere (${vNear.toFixed(2)} vs ${vFar.toFixed(2)})`);
    }
    // reflected light sits between the core shadow and the light
    {
        const r = renderScene(SC, { az: 10, el: 40 });
        const z = (n: number) => zoneMean(r.value, r, n);
        const [hi, li, co, re, ca] = [z(ZONE.highlight), z(ZONE.light), z(ZONE.core), z(ZONE.reflected), z(ZONE.cast)];
        ok([hi, li, co, re, ca].every((v) => v !== null), "all five zones exist on a lit sphere");
        ok(hi! > li! && li! > re! && re! > co!, `values order: highlight ${hi?.toFixed(2)} > light ${li?.toFixed(2)} > reflected ${re?.toFixed(2)} > core ${co?.toFixed(2)}`);
        ok(ca! < li!, "the cast shadow is darker than the light");
    }
}
// one object throws a shadow on another
{
    const two = renderScene([{ kind: "sphere", c: [0, 1, 0], r: 1 }, { kind: "sphere", c: [2.6, 1, 0], r: 1 }], { az: 0, el: 8 });
    const alone = renderScene([{ kind: "sphere", c: [2.6, 1, 0], r: 1 }], { az: 0, el: 8 });
    const shadowed = (r: typeof two, obj: number) => {
        let n = 0;
        for (let i = 0; i < r.obj.length; i++) if (r.obj[i] === obj && r.nl[i] > 0.3 && r.shadow[i] === 1) n++;
        return n;
    };
    ok(shadowed(two, 1) > 200 && shadowed(alone, 0) === 0, `a sphere in the shadow of another is dark where it faces the light (${shadowed(two, 1)} pixels, ${shadowed(alone, 0)} alone)`);
}
// every shape renders, stays in range, has a lit side and a dark side, and a shadow on the correct side
{
    const shapes: [string, typeof SPHERE_SCENE][] = [["sphere", SPHERE_SCENE], ["cube", CUBE_SCENE], ["cylinder", CYLINDER_SCENE], ["cone", CONE_SCENE], ["egg", EGG_SCENE], ["still life", STILL_LIFE]];
    for (const [name, sc] of shapes) {
        for (const L of [{ az: 20, el: 40 }, { az: 150, el: 40 }]) {
            const r = renderScene(sc, L);
            let lo = 1;
            let hi = 0;
            let bad = 0;
            let cx = 0;
            let cn = 0;
            let sx = 0;
            let sn = 0;
            for (let i = 0; i < r.value.length; i++) {
                const v = r.value[i];
                if (!(v >= V_MIN - 1e-6 && v <= 1 + 1e-6)) bad++;
                if (r.obj[i] >= 0) {
                    lo = Math.min(lo, v);
                    hi = Math.max(hi, v);
                    cx += i % r.w;
                    cn++;
                }
                if (r.zone[i] === ZONE.cast) {
                    sx += i % r.w;
                    sn++;
                }
            }
            ok(bad === 0, `${name}: all values within range`);
            ok(hi - lo > 0.4, `${name}: a clear range from light to dark (${(hi - lo).toFixed(2)})`);
            ok(sn > 200, `${name}: has a cast shadow`);
            // light from the left puts the shadow to the right of the objects' middle
            const side = sx / sn - cx / cn;
            ok(L.az < 90 ? side > 0 : side < 0, `${name}: shadow falls away from the light (az ${L.az}, offset ${side.toFixed(0)})`);
        }
    }
}
// vanishing point maths
{
    const b2 = twoPointBox([30, 190], [570, 190], { x: 300, top: 150, bot: 290 }, 170, 450);
    const cross = (a: Pt, b: Pt, p: Pt) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    let worst = 0;
    for (const e of b2.edges) {
        if (e.vp.kind === "point") worst = Math.max(worst, Math.abs(cross(e.a, e.b, e.vp.p)) / Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]));
        else worst = Math.max(worst, Math.abs(e.a[0] - e.b[0]));
    }
    ok(worst < 1e-6, `every edge of the two-point box lies on a line to its vanishing point (worst offset ${worst.toExponential(1)})`);
    const hits = intersect([0, 0], [10, 10], [0, 10], [10, 0]);
    ok(!!hits && Math.abs(hits[0] - 5) < 1e-9 && Math.abs(hits[1] - 5) < 1e-9, "line crossing is computed correctly");
    ok(intersect([0, 0], [1, 0], [0, 1], [1, 1]) === null, "parallel lines do not cross");
    const b1 = onePointBox({ x: 180, y: 215, w: 150, h: 120 }, [370, 120], 0.45);
    for (const e of b1.edges.slice(0, 4)) near(convergenceError(mk([e.a, e.b]), vpPoint(370, 120)), 0, 1e-6, "edges of a one-point box aim at the vanishing point");
    ok(convergenceError(mk([[180, 215], [420, 215]]), vpPoint(370, 120)) > 20, "a flat line does not aim at a vanishing point above it");
    near(convergenceError(mk([[100, 100], [300, 100]]), vpPoint(-400, 100)), 0, 1e-6, "a stroke along the line to the VP has no error");
    const tilted = mk([[200 - 100 * Math.cos(0.17453), 100 - 100 * Math.sin(0.17453)], [200 + 100 * Math.cos(0.17453), 100 + 100 * Math.sin(0.17453)]]);
    near(convergenceError(tilted, vpPoint(-400, 100)), 10, 0.05, "a stroke 10 degrees off the line to the VP has 10 degrees of error");
    near(convergenceError(straight([100, 100], [103, 300]), VERTICAL), orientDiff(Math.atan2(200, 3) * 57.2958, 90), 0.01, "verticals are measured from vertical");
    ok(b2.edges.length === 12 && b1.edges.length === 12, "a box has 12 edges");
}
// the Loomis head
{
    const m = loomis(300, 215, 95);
    near(m.brow - m.hairline, m.u, 1e-9, "hairline to brow is one third of the face");
    near(m.nose - m.brow, m.u, 1e-9, "brow to nose is one third of the face");
    near(m.chin - m.nose, m.u, 1e-9, "nose to chin is one third of the face");
    near(m.brow, 215, 1e-9, "the brow line runs across the middle of the ball");
    ok(Math.abs(m.eyes - m.brow) < 0.2 * m.u, "the eyes are about halfway down the head, near the brow line");
    near(m.eyes, (m.top + m.chin) / 2, 1e-9, "the eye line is halfway from the top of the skull to the chin");
    ok(m.chin > 215 + 95, "the chin is below the ball");
    const h = (y: number, seed: number) => wavy([220, y], [380, y], 0.6, { seed });
    const centre = wavy([300, m.top - 8], [300, m.chin + 8], 0.6, { seed: 8 });
    const perfect = scoreLoomis([h(m.hairline, 1), h(m.brow, 2), h(m.nose, 3), h(m.chin, 4), centre], 300, 215, 95, m).score;
    const slight = scoreLoomis([h(m.hairline - 6, 1), h(m.brow + 5, 2), h(m.nose - 6, 3), h(m.chin + 5, 4), wavy([312, m.top], [312, m.chin], 0.6, { seed: 8 })], 300, 215, 95, m).score;
    const off = scoreLoomis([h(m.hairline + 25, 1), h(m.brow + 22, 2), h(m.nose + 15, 3), h(m.chin - 30, 4), wavy([360, m.top], [350, m.chin], 0.6)], 300, 215, 95, m).score;
    ok(perfect >= 95 && perfect > slight && slight > off && off < 40, `Loomis scores should be ordered: ${perfect}, ${slight}, ${off}`);
    ok(scoreLoomis([], 300, 215, 95, m).score === 0, "no lines scores zero");
}

// ================= 3. fitting and scoring =================
// ellipse fitting
{
    let worst = 0;
    let worstAng = 0;
    let n = 0;
    for (const [cx, cy, a, b, ang] of [[300, 200, 80, 40, 0], [250, 220, 100, 30, 35], [320, 180, 60, 55, 120], [200, 300, 90, 20, 170], [400, 250, 50, 50, 0]] as number[][]) {
        for (const sweep of [360, 300]) {
            const e = fitEllipse(ellipsePoints(cx, cy, a, b, ang, 90, 20, sweep));
            ok(e.ok, `a clean ellipse fits (${cx},${cy},${a},${b},${ang}, sweep ${sweep})`);
            worst = Math.max(worst, Math.abs(e.cx - cx) / a, Math.abs(e.cy - cy) / a, Math.abs(e.a - Math.max(a, b)) / a, Math.abs(e.b - Math.min(a, b)) / a);
            if (Math.abs(a - b) > 10) worstAng = Math.max(worstAng, orientDiff(e.angle, a > b ? ang : ang + 90));
            near(e.err, 0, 0.05, "a perfect ellipse has no error");
            n++;
        }
    }
    ok(worst < 0.01, `ellipse fit recovers centre and radii to 1% (worst ${(worst * 100).toFixed(2)}%)`);
    ok(worstAng < 0.5, `ellipse fit recovers the axis angle (worst ${worstAng.toFixed(2)} degrees)`);
    ok(!fitEllipse([...Array(30)].map((_, i) => [i * 5, i * 2] as Pt)).ok, "a straight line is not an ellipse");
    ok(!fitEllipse([[0, 0], [1, 1]]).ok, "too few points do not fit");
    const pts = ellipsePoints(300, 200, 80, 40, 20, 90);
    const exact = ellipseError(pts, { cx: 300, cy: 200, a: 80, b: 40, angle: 20 });
    const wrong = ellipseError(pts, { cx: 300, cy: 200, a: 70, b: 40, angle: 20 });
    ok(exact < 1e-6 && wrong > 3, "ellipse error is zero on the ellipse and grows when the size is wrong");
    // noise
    const noisy = pts.map((p, i) => [p[0] + Math.sin(i * 12.9898) * 1.5, p[1] + Math.cos(i * 78.233) * 1.5] as Pt);
    const e = fitEllipse(noisy);
    ok(e.ok && Math.abs(e.a - 80) < 3 && Math.abs(e.b - 40) < 3, "a slightly noisy ellipse still fits");
    void n;
}
// straight lines
const TL: LineTarget[] = [{ a: [50, 70], b: [290, 70] }, { a: [330, 60], b: [550, 130] }, { a: [60, 160], b: [250, 340] }];
{
    const mkSet = (amp: number, miss = 0) => TL.map((t, i) => wavy(t.a, [t.b[0] + miss, t.b[1] + miss], amp, { seed: i + 1 }));
    const perfect = scoreStraightLines(TL.map((t) => straight(t.a, t.b)), TL).score;
    const slight = scoreStraightLines(mkSet(4), TL).score;
    const wobbly = scoreStraightLines(mkSet(14), TL).score;
    const worse = scoreStraightLines(mkSet(22, 28), TL).score;
    ok(perfect >= 99, `a perfect straight line scores about 100 (${perfect})`);
    ok(perfect > slight && slight > wobbly && wobbly > worse, `line scores are ordered: ${perfect} > ${slight} > ${wobbly} > ${worse}`);
    ok(scoreStraightLines([], TL).score === 0, "no lines scores zero");
    ok(scoreStraightLines([straight([300, 400], [500, 400])], TL).score < 20, "a line far from the dots is rejected");
    ok(scoreStraightLines([straight([50, 70], [290, 70])], TL).score < perfect - 30, "one line of three scores much lower");
}
// hatching
{
    const box = { x: 150, y: 100, w: 300, h: 250 };
    const sc = (strokes: Stroke[]) => scoreHatching(strokes, box).score;
    const perfect = hatchLines(box, 45, 12, { gapJitter: 0.05, seed: 1 });
    const slight = hatchLines(box, 45, 12, { gapJitter: 0.5, angleJitter: 5, seed: 2 });
    const bad = hatchLines(box, 45, 12, { gapJitter: 1.6, angleJitter: 35, seed: 3 });
    ok(sc(perfect) > 90 && sc(perfect) > sc(slight) && sc(slight) > sc(bad) && sc(bad) < 45, `hatching scores ordered: ${sc(perfect)} > ${sc(slight)} > ${sc(bad)}`);
    const st = hatchStats(strokesIn(perfect, box));
    near(st.angle, 45, 0.5, "hatch angle is measured");
    near(st.meanGap, 12, 0.6, "hatch gap is measured");
    ok(st.dev < 0.5 && st.cv < 0.1, "perfect hatching has no spread");
    // cross hatching
    const cross = [...hatchLines(box, 30, 9, { seed: 4 }), ...hatchLines(box, 120, 9, { seed: 5 })];
    ok(scoreCrossHatch(cross, box).score > 90, "two sets across each other score high as cross-hatching");
    ok(scoreCrossHatch(hatchLines(box, 30, 9, { seed: 4 }), box).score < 40, "one set alone is not cross-hatching");
    const fam = twoFamilies([30, 31, 29, 120, 119, 121]);
    ok(!!fam && Math.abs(orientDiff(fam.a, fam.b) - 90) < 1.5, "two families of angles are found");
    ok(twoFamilies([30, 31, 29, 30.5]) === null || orientDiff(twoFamilies([30, 31, 29, 30.5])!.a, twoFamilies([30, 31, 29, 30.5])!.b) < 5, "one family is not split into two");
}
// circles and ellipses
{
    const circ = (rx: number, ry: number, noise: number) => [130, 300, 470].map((x, i) => ellipseStroke(x, 225, rx, ry, 0, { noise, seed: i + 1 }));
    const perfect = scoreCircles(circ(50, 50, 0.3), 3).score;
    const egg = scoreCircles(circ(60, 38, 0.3), 3).score;
    const rough = scoreCircles(circ(50, 50, 5), 3).score;
    ok(perfect > 95 && perfect > rough && rough > 0 && egg < perfect - 20, `circle scores: perfect ${perfect}, rough ${rough}, oval ${egg}`);
    ok(scoreCircles([], 3).score === 0, "no circles scores zero");
    ok(scoreCircles([straight([100, 100], [300, 300])], 3).score === 0, "a straight line is not a circle");
    const T = [{ c: [140, 120] as Pt, rx: 90, ry: 30, rot: 0 }, { c: [440, 130] as Pt, rx: 80, ry: 40, rot: -30 }];
    const good = scoreEllipseTargets(T.map((t, i) => ellipseStroke(t.c[0], t.c[1], t.rx, t.ry, t.rot, { seed: i + 1 })), T).score;
    const tiltWrong = scoreEllipseTargets(T.map((t, i) => ellipseStroke(t.c[0], t.c[1], t.rx, t.ry, t.rot + 50, { seed: i + 1 })), T).score;
    const roundWrong = scoreEllipseTargets(T.map((t, i) => ellipseStroke(t.c[0], t.c[1], 60, 60, 0, { seed: i + 1 })), T).score;
    ok(good > 95 && tiltWrong < good - 10 && roundWrong < good - 25, `ellipse targets: ${good} > tilt wrong ${tiltWrong}, round wrong ${roundWrong}`);
}
// values on the paper, made directly from numbers
{
    const boxes = Array.from({ length: 9 }, (_, i) => ({ x: 24 + i * 61, y: 170, w: 56, h: 110 }));
    const paperFrom = (vals: number[]) => {
        const p = new Paper();
        boxes.forEach((b, i) => {
            for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) p.tone[y * p.w + x] = (1 - vals[i]) / DARK;
        });
        return p;
    };
    const targets = boxes.map((_, i) => scaleValue(i, 9));
    const perfect = scoreValueBoxes(paperFrom(targets), boxes, targets).score;
    const slight = scoreValueBoxes(paperFrom(targets.map((v, i) => v + (i % 2 ? 0.06 : -0.06))), boxes, targets).score;
    const flat = scoreValueBoxes(paperFrom(targets.map(() => 0.6)), boxes, targets).score;
    const reversed = scoreValueBoxes(paperFrom([...targets].reverse()), boxes, targets).score;
    ok(perfect === 100 && perfect > slight && slight > flat && reversed < 50 && flat < 60, `value scale scores: ${perfect} > ${slight} > ${flat}, reversed ${reversed}`);
    // gradation
    const strip = { x: 60, y: 140, w: 480, h: 170 };
    const ramp = (f: (t: number) => number) => {
        const p = new Paper();
        for (let y = strip.y; y < strip.y + strip.h; y++) for (let x = strip.x; x < strip.x + strip.w; x++) p.tone[y * p.w + x] = (1 - f((x - strip.x) / strip.w)) / DARK;
        return p;
    };
    const smooth = scoreGradation(ramp((t) => 0.95 - 0.7 * t), strip).score;
    const stepped = scoreGradation(ramp((t) => 0.95 - 0.7 * (Math.floor(t * 4) / 3)), strip).score;
    const reversedRamp = scoreGradation(ramp((t) => 0.25 + 0.7 * t), strip).score;
    const flatRamp = scoreGradation(ramp(() => 0.6), strip).score;
    const bumpy = scoreGradation(ramp((t) => 0.95 - 0.7 * t + 0.12 * Math.sin(t * 40)), strip);
    ok(bumpy.parts[1].score < 70 && scoreGradation(ramp((t) => 0.95 - 0.7 * t), strip).parts[1].score === 100, `a ramp that goes back and forth is not always getting darker (part ${bumpy.parts[1].score})`);
    ok(smooth > 95 && stepped < smooth - 10 && reversedRamp < 40 && flatRamp < 40, `gradation scores: smooth ${smooth}, 4 steps ${stepped}, reversed ${reversedRamp}, flat ${flatRamp}`);
    // edges
    const edgeBox = { x: 215, y: 120, w: 170, h: 200 };
    const edgeP = (w: number) => {
        const p = new Paper();
        for (let y = 130; y < 310; y++) for (let x = edgeBox.x; x < edgeBox.x + edgeBox.w; x++) {
            const t = Math.min(1, Math.max(0, (x - (300 - w / 2)) / w));
            p.tone[y * p.w + x] = (0.6 * t) / DARK;
        }
        return p;
    };
    const hard = edgeProfile(edgeP(1), edgeBox, 130, 310);
    const soft = edgeProfile(edgeP(30), edgeBox, 130, 310);
    ok(hard.width <= 2 && soft.width >= 20 && soft.width <= 28, `edge widths: hard ${hard.width}, soft ${soft.width} (a 30 px ramp is 24 px from 10% to 90%)`);
    ok(hard.contrast > 0.4, "edge contrast is measured");
    // levels
    const lv = new Paper();
    const thumb = { x: 25, y: 130, w: 170, h: 130 };
    for (let y = thumb.y; y < thumb.y + thumb.h; y++) for (let x = thumb.x + 56; x < thumb.x + thumb.w; x++) lv.tone[y * lv.w + x] = x < thumb.x + 113 ? 0.4 : 0.85;
    ok(levelsUsed(lv, thumb).used === 3, `three flat tones count as 3 values (got ${levelsUsed(lv, thumb).used})`);
    ok(levelsUsed(new Paper(), thumb).used === 1, "blank paper is 1 value");
    // thirds
    const blob = (cx: number, cy: number) => {
        const p = new Paper();
        for (let y = cy - 36; y <= cy + 36; y++) for (let x = cx - 40; x <= cx + 40; x++) if (((x - cx) / 40) ** 2 + ((y - cy) / 36) ** 2 < 1) p.tone[y * p.w + x] = 0.8;
        return p;
    };
    const onThird = scoreThirds(blob(200, 150)).score;
    const nearThird = scoreThirds(blob(240, 190)).score;
    const centre = scoreThirds(blob(300, 225)).score;
    ok(onThird > 95 && onThird > nearThird && nearThird > centre && centre < 40, `thirds scores: ${onThird} > ${nearThird} > ${centre}`);
}
// poses and the line of action
{
    for (const id of ["run", "throw", "kick", "jump", "dance1", "bow", "walk", "catch", "stretch", "skate", "hero", "warrior", "karate", "sit", "lookup"]) ok(POSES.some((p) => p.id === id), `pose ${id} exists in Doodle Studio`);
    const stand = lineOfAction("stand");
    ok(stand !== null && orientDiff(stand, 90) < 6, `a standing figure's line of action is upright (${stand?.toFixed(1)})`);
    const run = lineOfAction("run");
    ok(run !== null && orientDiff(run, 90) > 3, `a running figure leans (${run?.toFixed(1)})`);
    ok(poseDraw("stand")!.lines.length === 10 && poseDraw("nope") === null, "pose drawings have 10 bones; unknown poses give nothing");
    const sleep = lineOfAction("lie");
    ok(sleep !== null && orientDiff(sleep, 0) < 30, `a lying figure's line of action is flat (${sleep?.toFixed(1)})`);
}
// the progress file
{
    ok(parseProgress(null).v === 1 && parseProgress("{not json").v === 1 && parseProgress('{"v":9}').v === 1, "broken or old saves give a fresh progress");
    let p = emptyProgress();
    p = recordScore(p, "a", 60, "2026-03-01");
    p = recordScore(p, "a", 40, "2026-03-01");
    p = recordScore(p, "b", 92.4, "2026-03-02");
    ok(p.best.a === 60 && p.tries.a === 2 && p.best.b === 92 && p.log["2026-03-01"] === 2, "the best score is kept, tries are counted");
    ok(unitStars(p, ["a", "b", "c"]).got === 1 + 3 && unitStars(p, ["a", "b", "c"]).max === 9, "stars are added up per unit");
    const again = parseProgress(JSON.stringify(p));
    ok(again.best.b === 92 && again.log["2026-03-02"] === 1, "saving and loading round-trips");
    ok(starsFor(89) === 2 && starsFor(90) === 3 && starsFor(75) === 2 && starsFor(74) === 1 && starsFor(55) === 1 && starsFor(54) === 0, "star bands: 55, 75 and 90");
    ok(verdictFor(90) === "Excellent" && verdictFor(40) === "Keep practising", "verdict words");
    ok(PASS_SCORE === 55, "pass mark");
    const log = { "2026-03-05": 1, "2026-03-04": 2, "2026-03-03": 1, "2026-03-01": 4 };
    ok(streak(log, "2026-03-05") === 3, "streak counts back from today");
    ok(streak(log, "2026-03-06") === 3, "streak is alive until the day is over");
    ok(streak(log, "2026-03-07") === 0, "streak breaks after a missed day");
    ok(streak({ "2026-02-28": 1, "2026-03-01": 1 }, "2026-03-01") === 2, "streak crosses a month end");
    ok(dayKey(new Date(2026, 0, 5)) === "2026-01-05", "day keys are YYYY-MM-DD");
    // gallery
    const vals = new Float32Array(PW * PH).fill(1);
    for (let i = 0; i < 5000; i++) vals[i] = 0.3;
    const thumb = makeThumb(vals, PW, PH);
    ok(decodeGray(thumb).length === THUMB_W * THUMB_H && thumb.length < 16000, `a gallery thumbnail is small (${thumb.length} characters)`);
    ok(decodeGray(encodeGray(Uint8Array.from([0, 1, 254, 255]))).join() === "0,1,254,255", "grey bytes round-trip through base64");
    let g = emptyProgress();
    for (let i = 0; i < GALLERY_MAX + 5; i++) g = addToGallery(g, { id: String(i), title: "t", day: "2026-03-01", g: thumb });
    ok(g.gallery.length === GALLERY_MAX && g.gallery[0].id === String(GALLERY_MAX + 4), "the gallery keeps the newest drawings only");
    ok(JSON.stringify(g).length < 250000, `the saved gallery stays small (${JSON.stringify(g).length} characters)`);
    ok(removeFromGallery(g, "10").gallery.length === GALLERY_MAX - 1, "a gallery picture can be deleted");
}

// ================= 4. the course =================
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
{
    ok(DRILLS.length >= 40 && DRILLS.length <= 45, `about 40 drills (${DRILLS.length})`);
    ok(UNITS.length === 8, "eight units");
    ok(new Set(DRILLS.map((d) => d.id)).size === DRILLS.length, "drill ids are unique");
    ok(new Set(DRILLS.map((d) => d.title)).size === DRILLS.length, "drill titles are unique");
    for (const u of UNITS) ok(DRILLS.filter((d) => d.unit === u.id).length >= 4, `unit ${u.id} has at least 4 drills`);
    ok(DRILLS.every((d) => UNITS.some((u) => u.id === d.unit)), "every drill belongs to a unit");
    const order = DRILLS.map((d) => UNITS.findIndex((u) => u.id === d.unit));
    ok(order.every((v, i) => i === 0 || v >= order[i - 1]), "drills are listed unit by unit");
    for (const d of DRILLS) {
        const all = [d.why, ...d.steps, d.tip].join(" ");
        ok(d.why.length > 20 && d.steps.length >= 2 && d.steps.length <= 4 && d.tip.length > 10, `${d.id}: has an explanation, 2 to 4 steps and a tip`);
        ok(words(d.why) <= 70, `${d.id}: the explanation is short (${words(d.why)} words)`);
        const longest = Math.max(...all.split(/(?<=[.!?])\s+/).map(words));
        ok(longest <= 40, `${d.id}: sentences are short (longest ${longest} words)`);
        ok(!/—|–/.test(JSON.stringify([d.title, d.why, d.steps, d.tip])), `${d.id}: no dash chains in the text`);
        ok(!/\s{2,}/.test(all) && !/\bTODO\b/i.test(all), `${d.id}: tidy text`);
    }
    for (const d of DRILLS.filter((x) => x.seconds)) ok((d.poses?.length ?? 0) >= 4 && d.poses!.every((p) => POSES.some((q) => q.id === p)), `${d.id}: timed drill has real poses`);
    ok(DRILLS.filter((d) => d.seconds).map((d) => d.seconds).join() === "30,60,120", "gesture sessions are 30 s, 1 min and 2 min");
}

// every drill: a good example scores well, a bad one does not, the blank page scores 0
const t0 = Date.now();
const rows: string[] = [];
let goodMin = 100;
let badMax = 0;
// SKETCH_FAST=1 skips the slow drill examples, for quick mutation checks of the engine
for (const d of process.env.SKETCH_FAST === "1" ? [] : DRILLS) {
    for (const pose of d.poses?.slice(0, 2) ?? [undefined]) {
        const c = ctxFor(d, pose);
        const run = (strokes: Stroke[]) => {
            const p = new Paper();
            p.paintAll(strokes);
            return scoreDrill(d, strokes, p, c);
        };
        const g = run(d.good(c));
        const b = run(d.bad(c));
        const blank = run([]);
        goodMin = Math.min(goodMin, g.score);
        badMax = Math.max(badMax, b.score);
        ok(g.score >= 75, `${d.id}: the good example should score at least 75 (got ${g.score}: ${g.parts.map((p) => p.label + " " + p.score).join(", ")})`);
        ok(b.score < PASS_SCORE + 3 && b.score <= g.score - 30, `${d.id}: the bad example should score low (good ${g.score}, bad ${b.score}: ${b.parts.map((p) => p.label + " " + p.score).join(", ")})`);
        ok(blank.score === 0, `${d.id}: a blank page scores 0 (got ${blank.score})`);
        ok(g.parts.length >= 1 && g.parts.every((p) => p.score >= 0 && p.score <= 100 && p.label.length > 0), `${d.id}: parts are in range`);
        const s = d.setup(c);
        ok(s.guides.length > 0 || s.refValues !== undefined || (s.refGuides?.length ?? 0) > 0 || d.light !== undefined || d.seconds !== undefined, `${d.id}: has something to look at`);
        rows.push(`${d.id}:${g.score}/${b.score}`);
        if (!pose || pose === d.poses?.[0]) {
            // good strokes lie on the paper
            const inside = d.good(c).every((st) => st.pts.every((q) => q.x > -5 && q.x < PW + 5 && q.y > -5 && q.y < PH + 5));
            ok(inside, `${d.id}: the example stays on the paper`);
        }
    }
}
// a few specific wrong answers
{
    const d = (id: string) => drillById(id)!;
    const sc = (id: string, strokes: Stroke[], c = ctxFor(d(id))) => {
        const p = new Paper();
        p.paintAll(strokes);
        return scoreDrill(d(id), strokes, p, c).score;
    };
    // a sphere shaded for the wrong light direction
    const sphere = d("form-sphere");
    const ok1 = sc("form-sphere", sphere.good(ctxFor(sphere)));
    const flipped = sc("form-sphere", sphere.bad(ctxFor(sphere)));
    ok(ok1 > 85 && flipped < 40, `a sphere shaded for the wrong light is rejected (${ok1} vs ${flipped})`);
    // the same shading is wrong once the light moves
    const moved = { ...ctxFor(sphere), light: { az: 160, el: 40 } };
    ok(sc("form-sphere", sphere.good(ctxFor(sphere)), moved) < 50, "shading made for one light fails when the light has moved");
    ok(sc("form-sphere", sphere.good(moved), moved) > 85, "shading made for the new light passes");
    // lines pointing at the wrong vanishing point
    const one = d("persp-one");
    const wrongVp = onePointBox({ x: 180, y: 215, w: 150, h: 120 }, [120, 60], 0.45).edges.slice(0, 4).map((e) => straight(e.a, e.b));
    ok(sc("persp-one", wrongVp) < 45, "edges aimed at a different point are rejected");
    void one;
    // a flat, equal-tone value scale
    ok(sc("value-scale", drillById("value-scale")!.bad(ctxFor(d("value-scale")))) < 50, "a scale with the same tone in every box is rejected");
    // cylinder ellipses with the minor axis across the axis
    ok(sc("persp-cyl", d("persp-cyl").bad(ctxFor(d("persp-cyl")))) < 55, "ellipses turned the wrong way on the cylinder are rejected");
    // negative space: shading the object instead of the gaps
    ok(sc("prop-negative", d("prop-negative").bad(ctxFor(d("prop-negative")))) < 30, "shading the object instead of the gaps is rejected");
    // gesture: a line of action at the wrong angle
    const gc = ctxFor(d("gest-30"), "run");
    const wrong = sc("gest-30", d("gest-30").bad(gc), gc);
    ok(wrong < 55, `a gesture with the wrong lean is rejected (${wrong})`);
}
const secs = Math.round((Date.now() - t0) / 1000);

if (fails) {
    console.log(`\n${fails} of ${checks} checks failed`);
    process.exit(1);
}
if (process.env.SKETCH_FAST === "1") {
    console.log(`fast run (engine only, drill examples skipped): ${checks} checks passed`);
    process.exit(0);
}
console.log(`all good: ${DRILLS.length} drills in ${UNITS.length} units: good examples score ${goodMin}+ and bad ones at most ${badMax}, blank pages score 0; brush, renderer, fitting and scoring checked with ${checks} checks (${secs}s of drill examples)`);
void PH;
void CAMERA;
