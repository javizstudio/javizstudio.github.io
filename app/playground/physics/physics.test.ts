// Checks Physics Playground: the physics against textbook formulas (reflection, spring period, energy, damping,
// range, wind, river crossing), and every level: solvable, not solved at the start, and with more than one way in.
// Run with: npm run test:physics
import { G, LEVELS, WORLDS, crossRiver, dampingRatio, launchSpeed, mirrorSeg, overshoots, rangeFormula, reflect, settleTime, solutionControls, solved, springMotion, springPeriod, startControls, throwPath, traceRay, type Level } from "./physics";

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

// ---------- light ----------
{
    const r = reflect({ x: 1, y: 0 }, mirrorSeg({ x: 0, y: 0, angle: 45, len: 10 }));
    near("a 45° mirror turns light by 90° (x)", r.x, 0, 1e-9);
    near("a 45° mirror turns light by 90° (y)", Math.abs(r.y), 1, 1e-9);
    const d = { x: Math.cos(0.4), y: Math.sin(0.4) };
    const out = reflect(d, mirrorSeg({ x: 0, y: 0, angle: 0, len: 10 }));
    near("a flat mirror flips the vertical part only", out.x, d.x, 1e-12);
    near("angle in = angle out", out.y, -d.y, 1e-12);
    near("reflection keeps the speed of light", Math.hypot(out.x, out.y), 1, 1e-12);
    const straight = traceRay({ x: 10, y: 100 }, 0, [], [], { x: 300, y: 100, r: 10 });
    eq("a straight ray hits a target in line", straight.hit, true);
    eq("a wall blocks it", traceRay({ x: 10, y: 100 }, 0, [], [{ a: { x: 150, y: 0 }, b: { x: 150, y: 200 } }], { x: 300, y: 100, r: 10 }).hit, false);
    const tiny = traceRay({ x: 10, y: 100 }, 0, [{ x: 100, y: 100, angle: 90, len: 20 }], [], { x: 300, y: 100, r: 10 });
    eq("a mirror facing the ray sends it back", [tiny.hit, tiny.points.length >= 3, tiny.points[2]?.x < 50], [false, true, true]);
}
// ---------- springs ----------
{
    near("period formula", springPeriod(1, 4 * Math.PI * Math.PI), 1, 1e-12);
    const s = springMotion(1, 4 * Math.PI * Math.PI, 0, 1, 3);
    // find the time of the first return to the top after t = 0.5
    let tTop = 0;
    for (let i = 1; i < s.t.length - 1; i++) if (s.t[i] > 0.5 && s.x[i] >= s.x[i - 1] && s.x[i] >= s.x[i + 1]) {
        tTop = s.t[i];
        break;
    }
    near("the simulated period matches T = 2π√(m/k)", tTop, 1, 0.02);
    const e = s.energy;
    near("no damping: energy is kept (within 2%, and it does not drift)", Math.max(...e) / Math.min(...e), 1, 0.02);
    near("no damping: energy at the end equals the start", e[e.length - 1] / e[0], 1, 0.02);
    const damped = springMotion(1, 25, 2, 1, 5).energy;
    eq("damping takes energy away", damped[damped.length - 1] < damped[0] * 0.2, true);
    near("launch speed from energy", launchSpeed(200, 0.5, 0.1), 0.1 * Math.sqrt(400), 1e-12);
    near("critical damping ratio", dampingRatio(10, 1, 25), 1, 1e-12);
    eq("under-damped overshoots, critical does not", [overshoots(1, 25, 2), overshoots(1, 25, 10), overshoots(1, 25, 20)], [true, false, false]);
    eq("critical settles faster than heavy damping", settleTime(1, 25, 10) < settleTime(1, 25, 30), true);
}
// ---------- throwing ----------
{
    for (const [v, a] of [[10, 45], [20, 30], [15, 60], [25, 15]] as const) near(`range formula v=${v} angle=${a}`, throwPath(v, a).landX, rangeFormula(v, a), 0.02);
    near("30° and 60° land together", throwPath(20, 30).landX, throwPath(20, 60).landX, 0.02);
    eq("45° goes furthest", [30, 40, 50, 60].every((a) => throwPath(20, a).landX < throwPath(20, 45).landX + 1e-9), true);
    eq("a headwind shortens, a tailwind lengthens", throwPath(20, 45, -2).landX < throwPath(20, 45).landX && throwPath(20, 45, 2).landX > throwPath(20, 45).landX, true);
    // with wind a: x(T) = v cos θ T + a T²/2, T = 2 v sin θ / g
    const T = (2 * 20 * Math.sin(Math.PI / 4)) / G;
    near("wind drift formula", throwPath(20, 45, -2).landX, 20 * Math.cos(Math.PI / 4) * T - T * T, 0.02);
    eq("a low throw hits a tall wall", throwPath(20, 20, 0, { x: 10, h: 9 }).hitWall, true);
    eq("a high throw clears it", throwPath(20, 70, 0, { x: 10, h: 9 }).hitWall, false);
}
// ---------- river ----------
{
    const r = crossRiver(4, 30, 2, 40);
    near("aiming upstream at asin(c/b) cancels the drift", r.drift, 0, 1e-9);
    near("crossing time", r.time, 40 / (4 * Math.cos(Math.PI / 6)), 1e-9);
    const s = crossRiver(4, 0, 2, 40);
    near("straight across: drift = current × time", s.drift, 2 * 10, 1e-9);
    eq("straight across is the fastest crossing", [10, 20, 30, 40].every((h) => crossRiver(4, h, 2, 40).time > s.time), true);
    eq("pointing too far upstream never arrives", crossRiver(4, 90, 2, 40).time, Infinity);
}

// ---------- the levels ----------
eq("level ids are unique", new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
for (let w = 0; w < WORLDS.length; w++) if (LEVELS.filter((l) => l.world === w).length < 2) fail("worlds", `world ${w} has fewer than 2 levels`);
const insideMirror = (l: Level & { kind: "mirror" }) => l.solution.every((m) => {
    const s = mirrorSeg(m);
    return [s.a, s.b].every((p) => p.x >= 0 && p.x <= 600 && p.y >= 0 && p.y <= 400);
});
for (const l of LEVELS) {
    const where = `level ${l.id}`;
    if (!l.title || !l.story || l.tip.length < 40) fail(where, "missing text");
    if (!solved(l, solutionControls(l))) fail(where, "the solution does not solve it");
    if (solved(l, startControls(l))) fail(where, "it is already solved at the start");
    if (l.kind === "mirror") {
        if (!insideMirror(l)) fail(where, "a solution mirror is outside the picture");
        // the player can only change what the level allows
        l.solution.forEach((m, i) => {
            const s = l.mirrors[i];
            if (!s.movable && (m.x !== s.x || m.y !== s.y)) fail(where, `mirror ${i + 1} moved but is not movable`);
            if (!s.turnable && m.angle !== s.angle) fail(where, `mirror ${i + 1} turned but is not turnable`);
            if (m.len !== s.len) fail(where, "mirror length changed");
        });
        // small nudges of the answer still work (not a pixel hunt)
        const ok = [-2, 2].every((da) => solved(l, { mirrors: l.solution.map((m, i) => (i === l.solution.length - 1 ? { ...m, angle: m.angle + da } : m)) }));
        if (!ok) fail(where, "the solution only works for an exact angle: make the target bigger");
    }
    // there is more than one way to solve it (a range of values works)
    if (l.kind === "period") {
        const ways = [0.5, 1, 2, 3].filter((m) => solved(l, { m, k: (4 * Math.PI * Math.PI * m) / (l.target * l.target) }));
        if (ways.length < 4) fail(where, "every mass should have a stiffness that works");
    }
    if (l.kind === "launch") {
        const ways = [100, 200, 300, 400].filter((k) => solved(l, { k, x: Math.sqrt((l.basket.x * G * l.m) / k) }));
        if (ways.length < 4) fail(where, "several stiffnesses should work");
    }
    if (l.kind === "throw") {
        let count = 0;
        for (let angle = 10; angle <= 80; angle += 1) for (let v = 5; v <= 30; v += 0.25) if (solved(l, { v, angle })) count++;
        if (count < 15) fail(where, `only ${count} angle and speed pairs work: too hard`);
        if (count > 600) fail(where, `${count} pairs work: too easy`);
    }
    if (l.kind === "river") {
        const ways = Array.from({ length: 121 }, (_, i) => i * 0.5 - 30).filter((h) => solved(l, { heading: h }));
        if (ways.length < 2 || ways.length > 30) fail(where, `${ways.length} headings work`);
    }
    if (l.kind === "damping") {
        const ways = Array.from({ length: 41 }, (_, i) => i).filter((c) => solved(l, { c }));
        if (ways.length < 1 || ways.length > 8) fail(where, `${ways.length} damping values work: ${ways}`);
    }
}
// the walls in the wall level matter: without the wall the low throw would land on target
{
    const l = LEVELS.find((x) => x.id === "throw-wall")! as Level & { kind: "throw" };
    let blocked = 0;
    for (let angle = 15; angle <= 40; angle++) for (let v = 10; v <= 25; v += 0.25) if (!solved(l, { v, angle }) && solved({ ...l, wall: undefined }, { v, angle })) blocked++;
    eq("the wall really blocks low throws", blocked > 0, true);
}

console.log(failed ? `${failed} failure(s) in ${problems.size} place(s)` : `all good: the physics matches the textbook formulas, and all ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable, not solved at the start, and have more than one way in`);
if (failed) {
    for (const [w, m] of problems) console.log(` ✗ ${w}: ${m}`);
    process.exit(1);
}
