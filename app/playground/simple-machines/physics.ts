// Simple Machines: the physics (no React here, so the tests can check it).
// Every machine is described by a "trade": the force you push with, the distance you move,
// the force on the load and the distance the load moves. Without friction, work in = work out.
// Friction is left out on purpose. In real life it adds some extra effort.

export const G = 9.8; // N per kg

export const weightN = (kg: number) => kg * G;

export type Trade = { effort: number; effortDist: number; load: number; loadDist: number };

/** Work in joules: force (N) x distance (m) */
export const workIn = (t: Trade) => t.effort * t.effortDist;
export const workOut = (t: Trade) => t.load * t.loadDist;
/** How many times the machine multiplies your force */
export const advantage = (t: Trade) => t.load / t.effort;

// ---------- levers ----------
export type Side = { w: number; d: number }; // a kid of w kg, d metres from the middle

/** Turning power of one side of a seesaw in kg x m (multiply by g for N x m) */
export const sideTurn = (s: Side[]) => s.reduce((a, k) => a + k.w * k.d, 0);
/** Above 0: the right side goes down. Below 0: the left side goes down. */
export const seesawNet = (left: Side[], right: Side[]) => sideTurn(right) - sideTurn(left);
export const seesawBalanced = (left: Side[], right: Side[]) => Math.abs(seesawNet(left, right)) < 1e-9;

/** effort x effort distance = load x load distance */
export const leverEffort = (load: number, loadDist: number, effortDist: number) => (load * loadDist) / effortDist;
export const leverMA = (effortDist: number, loadDist: number) => effortDist / loadDist;

export function leverTrade(load: number, loadDist: number, effortDist: number, lift: number): Trade {
    return { effort: leverEffort(load, loadDist, effortDist), effortDist: (lift * effortDist) / loadDist, load, loadDist: lift };
}

/** A plank with the load on the left end and your push on the right end. f = distance from load to fulcrum. */
export function plankTrade(plank: number, f: number, loadN: number, lift: number): Trade {
    return leverTrade(loadN, f, plank - f, lift);
}

export type LeverClass = 1 | 2 | 3;
/** Positions along the lever. The part in the middle decides the class. */
export type LeverParts = { fulcrum: number; effort: number; load: number };
export function leverClass(p: LeverParts): LeverClass {
    const between = (x: number, a: number, b: number) => x > Math.min(a, b) && x < Math.max(a, b);
    if (between(p.fulcrum, p.effort, p.load)) return 1;
    if (between(p.load, p.fulcrum, p.effort)) return 2;
    return 3;
}

// ---------- wheel and axle ----------
export const wheelMA = (rim: number, axle: number) => rim / axle;
export function wheelTrade(load: number, axle: number, rim: number, turns: number): Trade {
    return { effort: (load * axle) / rim, effortDist: 2 * Math.PI * rim * turns, load, loadDist: 2 * Math.PI * axle * turns };
}

// ---------- pulleys ----------
export type RopeNode = "ceiling" | "load" | "fixed" | "movable" | "hand";

/** The rope, from where it is tied to where you pull. "movable" pulleys ride on the load. */
export function buildRope(m: number, tie: "ceiling" | "load", down: boolean): RopeNode[] {
    const nodes: RopeNode[] = [];
    if (m <= 0) {
        nodes.push("load");
        if (down) nodes.push("fixed");
        nodes.push("hand");
        return nodes;
    }
    if (tie === "load") nodes.push("load", "fixed");
    else nodes.push("ceiling");
    for (let i = 0; i < m; i++) {
        nodes.push("movable");
        if (i < m - 1) nodes.push("fixed");
    }
    if (down) nodes.push("fixed");
    nodes.push("hand");
    return nodes;
}

/** Count the rope pieces that hold up the load: a piece counts when exactly one end is on the moving block. */
export function ropeSegments(nodes: RopeNode[]): number {
    const onBlock = (n: RopeNode) => n === "movable" || n === "load";
    let count = 0;
    for (let i = 0; i + 1 < nodes.length; i++) if (onBlock(nodes[i]) !== onBlock(nodes[i + 1])) count++;
    return count;
}

/** Do you pull downwards? True when the last pulley before your hand is fixed. */
export const pullsDown = (nodes: RopeNode[]) => nodes.length >= 2 && nodes[nodes.length - 2] === "fixed";

export function pulleyTrade(load: number, segments: number, lift: number): Trade {
    return { effort: load / segments, effortDist: lift * segments, load, loadDist: lift };
}

// ---------- ramp, wedge, screw ----------
export const rampMA = (length: number, height: number) => length / height;
export function rampTrade(load: number, length: number, height: number): Trade {
    return { effort: (load * height) / length, effortDist: length, load, loadDist: height };
}

/** A wedge of the given length and width. Pushing it in by its length pushes the wood apart by its width. */
export const wedgeMA = (length: number, width: number) => length / width;
export function wedgeTrade(split: number, length: number, width: number): Trade {
    return { effort: (split * width) / length, effortDist: length, load: split, loadDist: width };
}

/** A screw is a ramp wrapped round a pole: one turn is a ramp of length 2 pi r and height pitch. */
export const screwMA = (radius: number, pitch: number) => (2 * Math.PI * radius) / pitch;
export function screwTrade(load: number, radius: number, pitch: number, turns: number): Trade {
    return { effort: (load * pitch) / (2 * Math.PI * radius), effortDist: 2 * Math.PI * radius * turns, load, loadDist: pitch * turns };
}

// ---------- gears ----------
export type Dir = "cw" | "ccw";
export const flip = (d: Dir): Dir => (d === "cw" ? "ccw" : "cw");
export type GearState = { teeth: number; dir: Dir; rpm: number };

/** Every gear that meshes with the one before turns the other way. Speed follows the teeth. */
export function gearTrain(teeth: number[], rpm: number, dir: Dir): GearState[] {
    return teeth.map((t, i) => ({ teeth: t, dir: i % 2 === 0 ? dir : flip(dir), rpm: (rpm * teeth[0]) / t }));
}
/** How many times the last gear multiplies the turning force of the first (idler gears change nothing). */
export const gearMA = (teeth: number[]) => teeth[teeth.length - 1] / teeth[0];

// ---------- helpers for the screen ----------
export function fmtN(n: number) {
    return n >= 100 ? `${Math.round(n)}` : n >= 10 ? n.toFixed(0) : n.toFixed(1);
}
export function fmtDist(m: number) {
    if (m >= 1) return `${Number(m.toFixed(2))} m`;
    if (m >= 0.01) return `${Number((m * 100).toFixed(1))} cm`;
    return `${Number((m * 1000).toFixed(1))} mm`;
}
