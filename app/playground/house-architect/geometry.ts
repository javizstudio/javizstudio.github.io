// Simple geometry for House Architect: roofs, scale drawings, stairs, door swings and the kitchen triangle.
// All numbers are SIMPLIFIED for learning. They are not for real construction.

export type Pt = { x: number; y: number };

export const rad = (deg: number) => (deg * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;

// ---------- roofs ----------
/** Height of the ridge above the top of the walls, for a symmetric roof */
export const ridgeRiseM = (halfSpanM: number, pitchDeg: number) => halfSpanM * Math.tan(rad(pitchDeg));

/** Length of one rafter: the horizontal run (half span + eave overhang) divided by cos(pitch) */
export const rafterLengthM = (halfSpanM: number, overhangM: number, pitchDeg: number) => (halfSpanM + overhangM) / Math.cos(rad(pitchDeg));

/** Smallest stock length that is long enough, or null if none is */
export function pickStock(stock: number[], need: number): number | null {
    const ok = stock.filter((s) => s >= need).sort((a, b) => a - b);
    return ok.length ? ok[0] : null;
}

// ---------- scale drawings ----------
/** A length drawn in mm on paper at 1:denom, as metres in real life */
export const realMetres = (drawnMm: number, denom: number) => (drawnMm * denom) / 1000;
export const roomAreaM2 = (drawnWmm: number, drawnHmm: number, denom: number) => realMetres(drawnWmm, denom) * realMetres(drawnHmm, denom);

// ---------- stairs ----------
export const STAIR = { riserMin: 150, riserMax: 200, goingMin: 220, goingMax: 300, ruleMin: 600, ruleMax: 650, maxAngle: 42 };

export function stairStats(floorMm: number, risers: number, goingMm: number) {
    const riser = floorMm / risers;
    return { riser, rule: 2 * riser + goingMm, run: (risers - 1) * goingMm, angle: deg(Math.atan(riser / goingMm)) };
}

/** What is wrong with a staircase (empty list = comfortable) */
export function stairProblems(floorMm: number, risers: number, goingMm: number, runAvailMm: number): string[] {
    const s = stairStats(floorMm, risers, goingMm);
    const out: string[] = [];
    if (s.riser < STAIR.riserMin) out.push(`Each riser is only ${s.riser.toFixed(0)} mm. Too low for a normal stride.`);
    if (s.riser > STAIR.riserMax) out.push(`Each riser is ${s.riser.toFixed(0)} mm. Too tall and tiring.`);
    if (goingMm < STAIR.goingMin) out.push(`A ${goingMm} mm going is too short for a foot.`);
    if (goingMm > STAIR.goingMax) out.push(`A ${goingMm} mm going is too long. You would stretch to reach the next step.`);
    if (s.rule < STAIR.ruleMin) out.push(`2R + G = ${s.rule.toFixed(0)} mm. Under ${STAIR.ruleMin}: it feels steep.`);
    if (s.rule > STAIR.ruleMax) out.push(`2R + G = ${s.rule.toFixed(0)} mm. Over ${STAIR.ruleMax}: it feels long and flat.`);
    if (s.run > runAvailMm) out.push(`The stair needs ${(s.run / 1000).toFixed(2)} m of floor. Only ${(runAvailMm / 1000).toFixed(2)} m is free.`);
    return out;
}

// ---------- door swings ----------
export type Swing = "LI" | "RI" | "LO" | "RO"; // hinge Left/Right, swing In/Out
export type Rect = { x: number; y: number; w: number; h: number };
export type Sweep = { cx: number; cy: number; r: number; sx: 1 | -1; sy: 1 | -1 };

/** The quarter disc a door sweeps. The door is in a wall along y = wallY, the gap runs from x0 to x0 + width. Inside the room is y < wallY. */
export function doorSweep(x0: number, wallY: number, width: number, swing: Swing): Sweep {
    const left = swing[0] === "L";
    const inside = swing[1] === "I";
    return { cx: left ? x0 : x0 + width, cy: wallY, r: width, sx: left ? 1 : -1, sy: inside ? -1 : 1 };
}

/** Does the swept quarter disc touch the rectangle? (touching only an edge does not count) */
export function sweepHitsRect(s: Sweep, r: Rect): boolean {
    const xa = s.sx === 1 ? Math.max(r.x, s.cx) : r.x;
    const xb = s.sx === 1 ? r.x + r.w : Math.min(r.x + r.w, s.cx);
    const ya = s.sy === 1 ? Math.max(r.y, s.cy) : r.y;
    const yb = s.sy === 1 ? r.y + r.h : Math.min(r.y + r.h, s.cy);
    if (xa >= xb || ya >= yb) return false;
    const nx = Math.min(Math.max(s.cx, xa), xb);
    const ny = Math.min(Math.max(s.cy, ya), yb);
    return Math.hypot(nx - s.cx, ny - s.cy) < s.r;
}

// ---------- kitchen work triangle ----------
export const TRIANGLE = { legMin: 1.2, legMax: 2.7, sumMin: 4.0, sumMax: 7.9 };
export type Triangle = { fridge: Pt; sink: Pt; cooker: Pt };

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

export function triangleLegs(t: Triangle) {
    const a = dist(t.fridge, t.sink);
    const b = dist(t.sink, t.cooker);
    const c = dist(t.cooker, t.fridge);
    return { fridgeSink: a, sinkCooker: b, cookerFridge: c, sum: a + b + c };
}

export function triangleProblems(t: Triangle, room: { w: number; h: number }): string[] {
    const l = triangleLegs(t);
    const out: string[] = [];
    for (const [name, v] of [["fridge to sink", l.fridgeSink], ["sink to cooker", l.sinkCooker], ["cooker to fridge", l.cookerFridge]] as const) {
        if (v < TRIANGLE.legMin) out.push(`The ${name} leg is ${v.toFixed(1)} m. Too cramped (at least ${TRIANGLE.legMin} m).`);
        if (v > TRIANGLE.legMax) out.push(`The ${name} leg is ${v.toFixed(1)} m. Too far (at most ${TRIANGLE.legMax} m).`);
    }
    if (l.sum > TRIANGLE.sumMax) out.push(`The three legs add up to ${l.sum.toFixed(1)} m. Keep it under ${TRIANGLE.sumMax} m.`);
    if (l.sum < TRIANGLE.sumMin) out.push(`The three legs add up to ${l.sum.toFixed(1)} m. At least ${TRIANGLE.sumMin} m, or you cannot work.`);
    for (const p of [t.fridge, t.sink, t.cooker]) if (p.x < 0 || p.y < 0 || p.x > room.w || p.y > room.h) out.push("Keep everything inside the kitchen.");
    return [...new Set(out)];
}
