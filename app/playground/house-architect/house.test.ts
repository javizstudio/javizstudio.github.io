// Checks House Architect: the maths against independent formulas (spherical sun height, numeric beam integration,
// brute-force sweeps, cell-by-cell floor plan checks), and every level: solvable, not solved at the start, wrong answers rejected.
// Run with: npm run test:house
import { OPPOSITE, TILT, insulationNeededMm, noonAltitude, overhangOk, overhangRange, shadowDrop, solarSide, uValue, ventOk, type Side } from "./climate";
import { pickStock, rafterLengthM, realMetres, ridgeRiseM, roomAreaM2, stairProblems, stairStats, sweepHitsRect, doorSweep, triangleLegs, triangleProblems, type Swing } from "./geometry";
import { BEAM_JOB, BEAM_SECTIONS, DOOR_JOB, DOOR_SWINGS, FOOTING_JOB, JOIST_JOB, LEVELS, WORLDS, clearSwings, evaluate, parseNumber, solutionAns, solved, startAns, starsFor, tuneResult, type Ans, type Level } from "./levels";
import { checkPlan, type Placement, type PlanSpec } from "./plan";
import { PLAN_BRIEFS } from "./plans";
import { E_TIMBER, carriesLoad, correctWalls, lintelMinMm, maxSpanMm, padSideM, sagMm, secondMoment, smallestPassing, widestSpacing } from "./structure";

let failed = 0;
let checks = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    checks++;
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};

let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const rint = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
const dr = (d: number) => (d * Math.PI) / 180;

// ---------- sun ----------
{
    // spherical astronomy at hour angle 0: sin(alt) = sin(lat) sin(decl) + cos(lat) cos(decl)
    for (let lat = -60; lat <= 60; lat += 7.5)
        for (const decl of [-TILT, 0, TILT]) {
            const alt = (Math.asin(Math.sin(dr(lat)) * Math.sin(dr(decl)) + Math.cos(dr(lat)) * Math.cos(dr(decl))) * 180) / Math.PI;
            near(`noon sun height at ${lat}°, decl ${decl}`, noonAltitude(lat, decl), alt, 1e-9);
        }
    near("sun at the equator on the equinox is overhead", noonAltitude(0, 0), 90, 1e-12);
    near("London 21 December", noonAltitude(51.5, -TILT), 15.06, 1e-9);
    near("Sydney 21 December", noonAltitude(-34, -TILT), 79.44, 1e-9);
    eq("the sun is south in the north", [solarSide(51), solarSide(-34), solarSide(0)], ["S", "N", "S"]);
    near("shadow drop is depth × tan", shadowDrop(1, 45), 1, 1e-12);
    near("shadow drop at 30°", shadowDrop(2, 30), 2 / Math.sqrt(3), 1e-12);
}

// ---------- overhang: brute-force scan against the geometry of a sun ray ----------
for (const spec of [
    { lat: 40, topGap: 0.3, winH: 1.5, winterShade: 0.3 },
    { lat: -34, topGap: 0.3, winH: 1.2, winterShade: 0.3 },
    { lat: 51.5, topGap: 0.2, winH: 1.0, winterShade: 0.2 },
    { lat: 25, topGap: 0.4, winH: 1.4, winterShade: 0.4 },
]) {
    // Independent test: follow the sun ray that just clears the tip of the overhang, and see where it meets the wall.
    const sunHits = (depth: number, decl: number) => {
        const alt = dr(90 - Math.abs(spec.lat - decl));
        const ray = depth * Math.tan(alt); // ray drops this far while it travels `depth` toward the wall
        return ray; // metres below the underside of the overhang where the first sunlight reaches the wall
    };
    const sd = spec.lat >= 0 ? TILT : -TILT;
    let lo = Infinity;
    let hi = -Infinity;
    for (let d = 0; d <= 3; d += 0.005) {
        const summerOk = sunHits(d, sd) >= spec.topGap + spec.winH; // whole window in shade
        const winterOk = sunHits(d, -sd) <= spec.topGap + spec.winterShade; // winter sun reaches all but the top strip
        const both = summerOk && winterOk;
        eq(`overhang ok at ${d.toFixed(3)} for lat ${spec.lat}`, overhangOk(spec, d), both);
        if (both) {
            lo = Math.min(lo, d);
            hi = Math.max(hi, d);
        }
    }
    const r = overhangRange(spec);
    near(`overhang minimum, lat ${spec.lat}`, r.min, lo, 0.006);
    near(`overhang maximum, lat ${spec.lat}`, r.max, Math.min(hi, 3), 0.006);
}

// ---------- roofs ----------
{
    for (const [half, over, pitch] of [[4, 0.6, 30], [5, 0, 35], [3, 0.5, 45], [6, 0.3, 20]] as const) {
        const run = half + over;
        const rise = run * Math.tan(dr(pitch));
        near(`rafter length by Pythagoras (${half},${over},${pitch})`, rafterLengthM(half, over, pitch), Math.hypot(run, rise), 1e-9);
        near(`ridge rise ${half} m at ${pitch}°`, ridgeRiseM(half, pitch), half * Math.tan(dr(pitch)), 1e-9);
    }
    near("rafter: 4.6 m run at 30° is 5.31 m", rafterLengthM(4, 0.6, 30), 5.3116, 0.001);
    eq("stock length", [pickStock([4.8, 5.4, 6], 5.31), pickStock([4.8, 5.4, 6], 5.4), pickStock([4.8], 5), pickStock([4.8, 5.4], 4.8)], [5.4, 5.4, null, 4.8]);
}

// ---------- scale ----------
{
    near("1:50, 84 mm is 4.2 m", realMetres(84, 50), 4.2, 1e-12);
    near("1:100, 30 mm is 3 m", realMetres(30, 100), 3, 1e-12);
    near("area of 84 × 66 mm at 1:50", roomAreaM2(84, 66, 50), 4.2 * 3.3, 1e-12);
    near("the paper area × denom² is wrong by a factor", roomAreaM2(84, 66, 50), (84 * 66 * 50 * 50) / 1e6, 1e-9);
}

// ---------- stairs: brute-force the comfort rule ----------
{
    let comfortable = 0;
    for (let n = 6; n <= 25; n++)
        for (let g = 150; g <= 400; g += 5) {
            const R = 2700 / n;
            const indep = R >= 150 && R <= 200 && g >= 220 && g <= 300 && 2 * R + g >= 600 && 2 * R + g <= 650 && (n - 1) * g <= 4000 && (Math.atan(R / g) * 180) / Math.PI <= 42;
            const got = stairProblems(2700, n, g, 4000).length === 0;
            if (got) comfortable++;
            eq(`stairs n=${n} g=${g}`, got, indep);
        }
    eq("there are comfortable stairs", comfortable > 5, true);
    const s = stairStats(2700, 15, 260);
    near("riser", s.riser, 180, 1e-9);
    near("2R + G", s.rule, 620, 1e-9);
    near("run", s.run, 3640, 1e-9);
    near("stair angle", s.angle, Math.atan2(180, 260) * (180 / Math.PI), 1e-9);
    eq("a stair with 10 risers is too steep to be comfortable", stairProblems(2700, 10, 250, 4000).length > 0, true);
}

// ---------- beams: compare with numeric integration of the bending curve ----------
{
    // deflection of a simply supported beam with an even load: integrate curvature M/EI twice (trapezoid), then fix the ends
    const numeric = (w: number, L: number, b: number, h: number) => {
        const N = 4000;
        const dx = L / N;
        const EI = E_TIMBER * ((b * h ** 3) / 12);
        const slope = new Array(N + 1).fill(0);
        const defl = new Array(N + 1).fill(0);
        const curv = (x: number) => (w * x * (L - x)) / 2 / EI;
        for (let i = 1; i <= N; i++) slope[i] = slope[i - 1] + ((curv((i - 1) * dx) + curv(i * dx)) / 2) * dx;
        for (let i = 1; i <= N; i++) defl[i] = defl[i - 1] + ((slope[i - 1] + slope[i]) / 2) * dx;
        const tilt = defl[N] / L; // remove the straight line so both ends sit at zero
        return -Math.min(...defl.map((d, i) => d - tilt * i * dx));
    };
    for (const [w, L, b, h] of [[8, 3600, 90, 290], [5, 3600, 90, 240], [1, 4200, 45, 220], [3, 2500, 45, 145], [12, 5000, 90, 340]] as const) near(`sag ${w} N/mm over ${L} mm, ${b}×${h}`, sagMm(w, L, { b, h }), numeric(w, L, b, h), 0.002 * numeric(w, L, b, h) + 1e-6);
    near("I = b h³ / 12", secondMoment(90, 240), 103680000, 1);
    // maxSpan by brute-force search
    for (const [w, b, h] of [[5, 90, 240], [8, 90, 290], [2, 45, 195]] as const) {
        let L = 500;
        while (sagMm(w, L, { b, h }) <= L / 360) L += 1;
        near(`max span for ${w}, ${b}×${h}`, maxSpanMm(w, { b, h }), L - 0.5, 1);
    }
    near("a taller beam is 8× stiffer when twice as deep", secondMoment(90, 480) / secondMoment(90, 240), 8, 1e-12);
    // the picked beam is the smallest that passes (by brute force)
    const passing = BEAM_SECTIONS.filter((s) => sagMm(BEAM_JOB.w, BEAM_JOB.spanMm, s) <= BEAM_JOB.spanMm / 360);
    eq("smallest passing beam", smallestPassing(BEAM_SECTIONS, BEAM_JOB.w, BEAM_JOB.spanMm)?.id, passing.sort((a, b) => a.h - b.h)[0].id);
    eq("the beam level has a unique right answer: 90 × 290", smallestPassing(BEAM_SECTIONS, BEAM_JOB.w, BEAM_JOB.spanMm)?.id, "90x290");
    // joists
    const okSp = JOIST_JOB.spacings.filter((sp) => numeric(JOIST_JOB.floorKnM2 * (sp / 1000), JOIST_JOB.spanMm, JOIST_JOB.b, JOIST_JOB.h) <= JOIST_JOB.spanMm / 360);
    eq("widest joist spacing equals the numeric answer", widestSpacing(JOIST_JOB.spacings, JOIST_JOB.floorKnM2, JOIST_JOB.spanMm, JOIST_JOB), Math.max(...okSp));
    eq("joists at 400 mm pass and 600 mm fail", [okSp.includes(400), okSp.includes(600)], [true, false]);
    // footings and lintels
    near("pad side: area = load / soil", padSideM(160, 80) ** 2, 160 / 80, 1e-12);
    near("pad side of 1.414 m carries 160 kN at 80 kPa", padSideM(FOOTING_JOB.load, FOOTING_JOB.soil) ** 2 * FOOTING_JOB.soil, FOOTING_JOB.load, 1e-9);
    eq("lintel length", lintelMinMm(1200), 1500);
}

// ---------- walls ----------
{
    const plans = LEVELS.flatMap((l) => (l.kind === "walls" ? [l] : []));
    eq("two wall levels", plans.length, 2);
    for (const l of plans) {
        // independent: a vertical inside wall crosses horizontal joists, a horizontal one crosses vertical joists
        const bearing = l.plan.walls.filter((w) => !w.exterior && (l.plan.joist === "x" ? w.x1 === w.x2 : w.y1 === w.y2)).map((w) => w.id);
        const free = l.plan.walls.filter((w) => !w.exterior && !bearing.includes(w.id)).map((w) => w.id);
        eq(`${l.id}: the right set`, correctWalls(l.plan, l.want).sort(), (l.want === "bearing" ? bearing : free).sort());
        eq(`${l.id}: outside walls always carry load`, l.plan.walls.filter((w) => w.exterior).every((w) => carriesLoad(l.plan, w)), true);
    }
    eq("plan A bearing walls", correctWalls((plans[0] as Level & { kind: "walls" }).plan, "bearing").sort(), ["A", "D"]);
    eq("plan B free walls", correctWalls((plans[1] as Level & { kind: "walls" }).plan, "free").sort(), ["P", "R"]);
}

// ---------- doors ----------
{
    // brute-force: sample points in the quarter disc and in the rectangle
    const sampleHit = (swing: Swing, r: { x: number; y: number; w: number; h: number }) => {
        const d = DOOR_JOB;
        const left = swing[0] === "L";
        const cx = left ? d.x0 : d.x0 + d.width;
        const sx = left ? 1 : -1;
        const sy = swing[1] === "I" ? -1 : 1;
        for (let px = r.x; px <= r.x + r.w; px += 0.5)
            for (let py = r.y; py <= r.y + r.h; py += 0.5) {
                const dx = (px - cx) * sx;
                const dy = (py - d.wallY) * sy;
                if (dx > 0 && dy > 0 && Math.hypot(dx, dy) < d.width) return true;
            }
        return false;
    };
    for (const sw of DOOR_SWINGS)
        for (const r of [...DOOR_JOB.furniture, DOOR_JOB.hallStuff]) eq(`door ${sw} vs ${r.name}`, sweepHitsRect(doorSweep(DOOR_JOB.x0, DOOR_JOB.wallY, DOOR_JOB.width, sw), r), sampleHit(sw, r));
    eq("exactly one swing is clear", clearSwings(DOOR_JOB), ["RI"]);
    // random rectangles
    for (let i = 0; i < 400; i++) {
        const r = { x: rint(0, 280), y: rint(250, 420), w: rint(5, 60), h: rint(5, 60) };
        const sw = DOOR_SWINGS[i % 4];
        eq(`random rect ${i} ${sw}`, sweepHitsRect(doorSweep(100, 360, 80, sw), r), sampleHit(sw, r));
    }
    eq("touching only the edge is not a hit", sweepHitsRect(doorSweep(100, 360, 80, "LI"), { x: 100 - 30, y: 300, w: 30, h: 30 }), false);
}

// ---------- kitchen ----------
{
    const t = { fridge: { x: 0, y: 0 }, sink: { x: 3, y: 0 }, cooker: { x: 0, y: 4 } };
    const l = triangleLegs(t);
    eq("3-4-5 triangle legs", [l.fridgeSink, l.sinkCooker, l.cookerFridge, l.sum], [3, 5, 4, 12]);
    eq("a 3-4-5 triangle is rejected (too big)", triangleProblems(t, { w: 5, h: 5 }).length > 0, true);
    const nice = { fridge: { x: 0.5, y: 0.5 }, sink: { x: 2.5, y: 0.5 }, cooker: { x: 1.5, y: 2.5 } };
    near("legs sum", triangleLegs(nice).sum, 2 + Math.sqrt(5) * 2, 1e-12);
    eq("a good triangle passes", triangleProblems(nice, { w: 4.2, h: 3 }), []);
    eq("a cramped triangle fails", triangleProblems({ fridge: { x: 1, y: 1 }, sink: { x: 1.5, y: 1 }, cooker: { x: 2, y: 1.2 } }, { w: 4, h: 3 }).length > 0, true);
    eq("outside the kitchen fails", triangleProblems({ ...nice, sink: { x: 9, y: 0.5 } }, { w: 4.2, h: 3 }).length > 0, true);
}

// ---------- insulation ----------
{
    near("100 mm at 0.04 plus surfaces: U = 1 / (0.17 + 2.5)", uValue([{ name: "x", mm: 100, lambda: 0.04 }]), 1 / (0.17 + 2.5), 1e-12);
    near("an empty wall has only the air films: U = 1 / 0.17", uValue([]), 1 / 0.17, 1e-12);
    const fixed = [{ name: "a", mm: 102, lambda: 0.77 }, { name: "b", mm: 100, lambda: 0.51 }, { name: "c", mm: 13, lambda: 0.57 }];
    const need = insulationNeededMm(0.25, fixed, 0.035);
    near("needed insulation (hand sum)", need, (4 - (0.17 + 0.102 / 0.77 + 0.1 / 0.51 + 0.013 / 0.57)) * 35, 1e-9);
    near("with exactly that much, U is the target", uValue([...fixed, { name: "i", mm: need, lambda: 0.035 }]), 0.25, 1e-9);
    eq("more insulation lowers U", uValue([...fixed, { name: "i", mm: 100, lambda: 0.035 }]) > uValue([...fixed, { name: "i", mm: 150, lambda: 0.035 }]), true);
}

// ---------- ventilation: all 16 combinations ----------
{
    const sides: Side[] = ["N", "E", "S", "W"];
    let n = 0;
    for (let mask = 0; mask < 16; mask++) {
        const open = sides.filter((_, i) => mask & (1 << i));
        const want = open.includes("W") && open.includes("E") && open.length <= 2;
        eq(`vent ${open.join("") || "none"}`, ventOk(open, "W", 2), want);
        n++;
    }
    eq("opposite sides", [OPPOSITE.N, OPPOSITE.E, OPPOSITE.S, OPPOSITE.W], ["S", "W", "N", "E"]);
    eq("16 vent combinations", n, 16);
}

// ---------- floor plans: a second, cell-by-cell checker ----------
function indepPlan(spec: PlanSpec, pos: Placement): boolean {
    const cells = new Map<string, Set<string>>();
    const owner = new Map<string, string>();
    for (const r of spec.rooms) {
        const c = pos[r.id];
        if (!c) return false;
        const set = new Set<string>();
        for (let x = c.x; x < c.x + r.w; x++)
            for (let y = c.y; y < c.y + r.h; y++) {
                if (x < 0 || y < 0 || x >= spec.cols || y >= spec.rows) return false;
                const k = `${x},${y}`;
                if (owner.has(k)) return false;
                owner.set(k, r.id);
                set.add(k);
            }
        cells.set(r.id, set);
    }
    const touches = (a: string, b: string) => {
        for (const k of cells.get(a)!) {
            const [x, y] = k.split(",").map(Number);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (owner.get(`${x + dx},${y + dy}`) === b) return true;
        }
        return false;
    };
    const reach = (skip: string) => {
        const seen = new Set([spec.entry]);
        const q = [spec.entry];
        while (q.length) {
            const cur = q.shift()!;
            for (const r of spec.rooms) if (r.id !== skip && !seen.has(r.id) && touches(cur, r.id)) {
                    seen.add(r.id);
                    q.push(r.id);
                }
        }
        return seen;
    };
    const ys = (id: string) => [...cells.get(id)!].map((k) => Number(k.split(",")[1]));
    const xs = (id: string) => [...cells.get(id)!].map((k) => Number(k.split(",")[0]));
    for (const rule of spec.rules) {
        let ok = true;
        if (rule.t === "adj") ok = touches(rule.a, rule.b);
        else if (rule.t === "apart") ok = !touches(rule.a, rule.b);
        else if (rule.t === "connected") ok = reach("").size === spec.rooms.length;
        else if (rule.t === "noThrough") ok = spec.rooms.filter((r) => r.zone === "private").every((r) => reach(r.id).size === spec.rooms.length - 1);
        else if (rule.t === "north") ok = Math.min(...ys(rule.room)) === 0;
        else if (rule.t === "south") ok = Math.max(...ys(rule.room)) === spec.rows - 1;
        else if (rule.t === "west") ok = Math.min(...xs(rule.room)) === 0;
        else if (rule.t === "east") ok = Math.max(...xs(rule.room)) === spec.cols - 1;
        else if (rule.t === "notNorth") ok = Math.min(...ys(rule.room)) > 0;
        if (!ok) return false;
    }
    return true;
}

let planSamples = 0;
let planAgree = 0;
for (const brief of Object.values(PLAN_BRIEFS)) {
    const spec = brief.spec;
    eq(`${brief.id}: the known answer passes the cell checker`, indepPlan(spec, brief.solution), true);
    eq(`${brief.id}: the known answer passes the engine`, checkPlan(spec, brief.solution).ok, true);
    eq(`${brief.id}: an empty plot fails`, checkPlan(spec, {}).ok, false);
    eq(`${brief.id}: the rooms fit in the plot`, spec.rooms.reduce((a, r) => a + r.w * r.h, 0) < spec.cols * spec.rows, true);
    // nudge each room in every direction, and move it to random places: both checkers must agree
    let rejected = 0;
    for (const r of spec.rooms)
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [0, 2], [-2, 0], [0, -2]]) {
            const p = { ...brief.solution, [r.id]: { x: brief.solution[r.id]!.x + dx, y: brief.solution[r.id]!.y + dy } };
            const a = checkPlan(spec, p).ok;
            const b = indepPlan(spec, p);
            planSamples++;
            if (a === b) planAgree++;
            else fail(`${brief.id} nudge ${r.id} ${dx},${dy}`, `engine ${a}, cells ${b}`);
            if (!a) rejected++;
        }
    eq(`${brief.id}: most nudged plans are rejected`, rejected > 10, true);
    for (let i = 0; i < 3000; i++) {
        const p: Placement = {};
        for (const r of spec.rooms) p[r.id] = { x: rint(-1, spec.cols - r.w + 1), y: rint(-1, spec.rows - r.h + 1) };
        const a = checkPlan(spec, p).ok;
        const b = indepPlan(spec, p);
        planSamples++;
        if (a === b) planAgree++;
        else fail(`${brief.id} random ${i}`, `engine ${a}, cells ${b}`);
    }
}
// hand-made cases
{
    const spec = PLAN_BRIEFS.little.spec;
    const sol = PLAN_BRIEFS.little.solution;
    const corner = { ...sol, bath: { x: 5, y: 0 }, bed: { x: 7, y: 2 } };
    // bath at x5..6,y0..1 and bed at x7..9,y2..4 touch only at a corner: not a shared wall
    eq("corner touching is not a shared wall", checkPlan(spec, corner).rules.find((r) => r.text.includes("bathroom shares a wall with the bedroom"))?.ok, false);
    eq("overlap is reported", checkPlan(spec, { ...sol, kitchen: { x: 3, y: 2 } }).problems.some((p) => p.includes("overlap")), true);
    eq("out of the plot is reported", checkPlan(spec, { ...sol, bed: { x: 9, y: 1 } }).problems.some((p) => p.includes("sticks out")), true);
    // the bathroom only reachable through the bedroom breaks the no-walk-through rule
    const through = { hall: { x: 0, y: 0 }, living: { x: 0, y: 2 }, kitchen: { x: 4, y: 3 }, bed: { x: 4, y: 0 }, bath: { x: 7, y: 0 } };
    const tr = checkPlan(spec, through);
    eq("walk-through bedroom is caught", tr.rules.find((r) => r.text.includes("walk through"))?.ok, false);
}

// ---------- the levels ----------
const ids = new Set<string>();
const kinds = new Set<string>();
for (const l of LEVELS) {
    checks++;
    if (ids.has(l.id)) fail(l.id, "duplicate id");
    ids.add(l.id);
    kinds.add(l.kind);
    if (l.world < 0 || l.world >= WORLDS.length) fail(l.id, "bad world");
    if (!l.story || !l.goal || !l.hint || !l.tip || !l.title) fail(l.id, "missing text");
    if (!solved(l, solutionAns(l))) fail(l.id, `its own solution fails: ${evaluate(l, solutionAns(l)).notes.join(" ")}`);
    if (solved(l, startAns(l))) fail(l.id, "solved at the start");
    checks += 2;
    if (l.kind === "choose") {
        const labels = new Set(l.options.map((o) => o.label));
        const oids = new Set(l.options.map((o) => o.id));
        if (l.options.length < 3 || labels.size !== l.options.length || oids.size !== l.options.length) fail(l.id, "options must be 3 or more and all different");
        if (!oids.has(l.correct)) fail(l.id, "the right answer is not an option");
        if (!l.options.every((o) => o.why.length > 5)) fail(l.id, "an option has no explanation");
    }
    if (l.kind === "order") {
        eq(`${l.id}: start and solution are permutations`, [[...l.start].sort(), [...l.solution].sort(), [...l.items.map((i) => i.id)].sort()].every((a, _i, all) => JSON.stringify(a) === JSON.stringify(all[0])), true);
        eq(`${l.id}: start is not the answer`, JSON.stringify(l.start) !== JSON.stringify(l.solution), true);
    }
    if (l.kind === "match") eq(`${l.id}: styles are all used once`, [...Object.values(l.answer)].sort(), l.styles.map((s) => s.id).sort());
    if (l.kind === "select") eq(`${l.id}: correct parts are options`, l.correct.every((c) => l.options.some((o) => o.id === c)), true);
}
eq("number of levels", LEVELS.length, 34);
eq("every world has levels", WORLDS.every((_, w) => LEVELS.some((l) => l.world === w)), true);
eq("all kinds of interaction are used", [...kinds].sort(), ["calc", "choose", "kitchen", "match", "order", "plan", "select", "tune", "vent", "walls"]);
eq("the simplified flag is set where there are engineering numbers", LEVELS.filter((l) => l.kind === "tune" || l.kind === "calc").filter((l) => ["lintel", "pitch", "span", "footing", "stairs", "access", "overhang-n", "overhang-s", "insulation", "stilts"].includes(l.id)).every((l) => l.simple), true);

// tune levels: brute-force every combination of the controls
let tuneLevels = 0;
for (const l of LEVELS) {
    if (l.kind !== "tune") continue;
    tuneLevels++;
    const [c1, c2] = l.controls;
    const vals = (c: typeof c1) => {
        const out: number[] = [];
        for (let v = c.min; v <= c.max + 1e-9; v += c.step) out.push(Math.round(v * 1000) / 1000);
        return out;
    };
    let good = 0;
    let total = 0;
    for (const a of vals(c1))
        for (const b of c2 ? vals(c2) : [0]) {
            const num = c2 ? { [c1.key]: a, [c2.key]: b } : { [c1.key]: a };
            total++;
            if (tuneResult(l.rule, num).ok) good++;
        }
    eq(`${l.id}: some settings work`, good > 0, true);
    eq(`${l.id}: most settings do not work`, good < total * 0.5, true);
    eq(`${l.id}: the start setting does not work`, tuneResult(l.rule, startAns(l).num).ok, false);
}

// ---------- wrong answers ----------
let wrongCount = 0;
const wrong = (l: Level, a: Ans, why: string) => {
    wrongCount++;
    checks++;
    if (solved(l, a)) fail(`${l.id} wrong: ${why}`, "was accepted");
};
const find = (id: string) => LEVELS.find((l) => l.id === id)!;
for (const l of LEVELS) {
    const sol = solutionAns(l);
    const base = startAns(l);
    if (l.kind === "select") {
        wrong(l, { ...base, sel: [] }, "nothing");
        wrong(l, { ...base, sel: l.correct.slice(1) }, "one missing");
        wrong(l, { ...base, sel: [...l.correct, "window"] }, "one extra");
        wrong(l, { ...base, sel: ["window", "floorJoist", "roofCover"] }, "wrong parts");
    } else if (l.kind === "choose") {
        for (const o of l.options) if (o.id !== l.correct) wrong(l, { ...base, one: o.id }, `option ${o.id}`);
        wrong(l, { ...base, one: null }, "no choice");
    } else if (l.kind === "order") {
        wrong(l, { ...base, order: [...l.solution].reverse() }, "reversed");
        for (let i = 0; i + 1 < l.solution.length; i++) {
            const o = [...l.solution];
            [o[i], o[i + 1]] = [o[i + 1], o[i]];
            wrong(l, { ...base, order: o }, `swap ${i}`);
        }
    } else if (l.kind === "walls") {
        const right = correctWalls(l.plan, l.want);
        wrong(l, { ...base, sel: [] }, "none");
        wrong(l, { ...base, sel: right.slice(1) }, "one missing");
        const others = l.plan.walls.filter((w) => !w.exterior && !right.includes(w.id)).map((w) => w.id);
        wrong(l, { ...base, sel: [...right, others[0]] }, "one extra");
        wrong(l, { ...base, sel: others }, "the opposite set");
        wrong(l, { ...base, sel: l.plan.walls.map((w) => w.id) }, "everything");
    } else if (l.kind === "calc") {
        wrong(l, { ...base, text: "" }, "empty");
        wrong(l, { ...base, text: "abc" }, "not a number");
        wrong(l, { ...base, text: String(l.answer * 2) }, "double");
        wrong(l, { ...base, text: String(l.answer / 2) }, "half");
        wrong(l, { ...base, text: "0" }, "zero");
    } else if (l.kind === "kitchen") {
        wrong(l, { ...base, tri: { ...sol.tri, sink: { x: 4.1, y: 2.9 } } }, "sink too far");
        wrong(l, { ...base, tri: { fridge: { x: 1, y: 1 }, sink: { x: 1.3, y: 1 }, cooker: { x: 1.6, y: 1 } } }, "all crammed");
        wrong(l, { ...base, tri: { ...sol.tri, cooker: { x: 9, y: 9 } } }, "outside");
    } else if (l.kind === "plan") {
        wrong(l, { ...base, pos: {} }, "nothing placed");
        for (const r of l.spec.rooms) {
            const p = { ...sol.pos };
            delete p[r.id];
            wrong(l, { ...base, pos: p }, `${r.id} missing`);
        }
        const stack: Placement = {};
        for (const r of l.spec.rooms) stack[r.id] = { x: 0, y: 0 };
        wrong(l, { ...base, pos: stack }, "all piled up");
        const first = l.spec.rooms[1];
        wrong(l, { ...base, pos: { ...sol.pos, [first.id]: { x: 0, y: 0 } } }, "living room in the corner");
    } else if (l.kind === "vent") {
        wrong(l, { ...base, sel: ["W"] }, "only the windward side");
        wrong(l, { ...base, sel: ["E"] }, "only the leeward side");
        wrong(l, { ...base, sel: ["N", "S"] }, "sides across the wind");
        wrong(l, { ...base, sel: ["W", "N"] }, "adjacent sides");
        wrong(l, { ...base, sel: ["N", "E", "S", "W"] }, "everything open");
    } else if (l.kind === "match") {
        const keys = Object.keys(l.answer);
        wrong(l, { ...base, map: {} }, "empty");
        wrong(l, { ...base, map: { ...l.answer, [keys[0]]: l.answer[keys[1]], [keys[1]]: l.answer[keys[0]] } }, "swapped two");
        wrong(l, { ...base, map: Object.fromEntries(keys.map((k, i) => [k, l.answer[keys[(i + 1) % keys.length]]])) }, "rotated");
    }
}
// specific wrong settings for the tune levels
const T = (id: string, num: Record<string, number>, why: string) => {
    const l = find(id);
    wrong(l, { ...startAns(l), num }, why);
};
T("lintel", { len: 1200 }, "no bearing at all");
T("lintel", { len: 1300 }, "50 mm bearing");
T("lintel", { len: 2400 }, "far too long");
T("pitch", { pitch: 25 }, "too flat");
T("pitch", { pitch: 45 }, "too tall");
T("pitch", { pitch: 35 }, "just over the rise limit");
T("span", { span: 5 }, "far too long");
T("span", { span: 3.8 }, "just too long");
T("span", { span: 2.5 }, "too short to be the best");
T("stairs", { risers: 10, going: 250 }, "too steep");
T("stairs", { risers: 15, going: 330 }, "going too long");
T("stairs", { risers: 15, going: 200 }, "going too short");
T("stairs", { risers: 18, going: 300 }, "does not fit the floor length");
T("stairs", { risers: 12, going: 260 }, "riser too tall");
T("access", { door: 700, hall: 1100 }, "door too narrow");
T("access", { door: 900, hall: 800 }, "corridor too narrow");
T("access", { door: 900, hall: 1500 }, "corridor wasteful");
T("overhang-n", { depth: 0.2 }, "too short for summer");
T("overhang-n", { depth: 1.8 }, "blocks winter sun");
T("overhang-s", { depth: 0.1 }, "too short for summer");
T("overhang-s", { depth: 1.5 }, "blocks winter sun");
T("insulation", { mm: 0 }, "none");
T("insulation", { mm: 100 }, "not enough");
T("insulation", { mm: 250 }, "far too much");
T("stilts", { h: 1.8 }, "flood reaches the floor");
T("stilts", { h: 2.0 }, "no safety margin");
T("stilts", { h: 3.5 }, "over budget");
// specific wrong typed answers
const C = (id: string, text: string, why: string) => {
    const l = find(id);
    wrong(l, { ...startAns(l), text }, why);
};
C("scale", "5544", "paper area in mm²");
C("scale", "7.5", "added the sides");
C("scale", "13.86e3", "wrong units");
C("footing", "2", "gave the area, not the side");
C("footing", "1.0", "too small");
C("sun", "38.5", "equinox sun");
C("sun", "62", "summer sun");
C("sun", "74.5", "90 − 15.5");
// the right answers in other forms
{
    const sc = find("scale");
    const foot = find("footing");
    eq("comma decimal is accepted", solved(sc, { ...startAns(sc), text: "13,86" }), true);
    eq("a tidy rounded footing is accepted", solved(foot, { ...startAns(foot), text: "1.5" }), true);
    eq("parse", [parseNumber("12"), parseNumber(" 1,5 "), parseNumber("-3.5"), Number.isNaN(parseNumber("1.2.3")), Number.isNaN(parseNumber(""))], [12, 1.5, -3.5, true, true]);
    const door = find("door");
    eq("the right door is RI", door.kind === "choose" && door.correct, "RI");
    eq("the rafter answer", find("rafter").kind === "choose" && (find("rafter") as Level & { kind: "choose" }).correct, "5.4");
}
eq("stars", [starsFor(0), starsFor(1), starsFor(2), starsFor(3), starsFor(4), starsFor(20)], [3, 3, 2, 2, 1, 1]);

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} failure(s) in ${problems.size} place(s)`);
    process.exit(1);
}
console.log(`all good: ${LEVELS.length} levels in ${WORLDS.length} worlds (${tuneLevels} slider levels brute-forced) are solvable, none solved at the start, ${wrongCount} wrong answers rejected, ${planAgree}/${planSamples} floor plans agree with the cell checker, ${checks} checks`);
