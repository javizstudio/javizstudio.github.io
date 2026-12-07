// Physics Playground: the physics and the levels (no React here, so the tests can check them).
// Light reflecting off mirrors, springs (period, launching, damping), throwing with gravity and wind, and a boat
// crossing a river with a current. The drawing area is 600 x 400; y grows downwards on the screen.

export const W = 600;
export const H = 400;
export const G = 9.8;
export type Pt = { x: number; y: number };
const rad = (d: number) => (d * Math.PI) / 180;

// ---------- light ----------
export type Mirror = { x: number; y: number; angle: number; len: number; movable?: boolean; turnable?: boolean };
export type Seg = { a: Pt; b: Pt };
export const mirrorSeg = (m: Mirror): Seg => {
    const [dx, dy] = [(Math.cos(rad(m.angle)) * m.len) / 2, (Math.sin(rad(m.angle)) * m.len) / 2];
    return { a: { x: m.x - dx, y: m.y - dy }, b: { x: m.x + dx, y: m.y + dy } };
};

/** Where a ray from p in direction d first hits segment s: the distance along the ray, or null */
function hitSeg(p: Pt, d: Pt, s: Seg): number | null {
    const e = { x: s.b.x - s.a.x, y: s.b.y - s.a.y };
    const den = d.x * e.y - d.y * e.x;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((s.a.x - p.x) * e.y - (s.a.y - p.y) * e.x) / den;
    const u = ((s.a.x - p.x) * d.y - (s.a.y - p.y) * d.x) / den;
    return t > 1e-6 && u >= 0 && u <= 1 ? t : null;
}
function hitCircle(p: Pt, d: Pt, c: Pt, r: number): number | null {
    const f = { x: p.x - c.x, y: p.y - c.y };
    const b = f.x * d.x + f.y * d.y;
    const disc = b * b - (f.x * f.x + f.y * f.y - r * r);
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    return t > 1e-6 ? t : null;
}
/** The mirror's reflection: the angle out equals the angle in. d' = d - 2 (d . n) n */
export function reflect(d: Pt, s: Seg): Pt {
    const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    const n = { x: -(s.b.y - s.a.y) / len, y: (s.b.x - s.a.x) / len };
    const k = 2 * (d.x * n.x + d.y * n.y);
    return { x: d.x - k * n.x, y: d.y - k * n.y };
}
export type Ray = { points: Pt[]; hit: boolean; bounces: number };
/** Follow a light ray: it bounces off mirrors, stops at walls, the edge, or the target */
export function traceRay(from: Pt, angle: number, mirrors: Mirror[], walls: Seg[], target: { x: number; y: number; r: number }): Ray {
    let p = from;
    let d = { x: Math.cos(rad(angle)), y: Math.sin(rad(angle)) };
    const points = [p];
    const edges: Seg[] = [
        { a: { x: 0, y: 0 }, b: { x: W, y: 0 } },
        { a: { x: W, y: 0 }, b: { x: W, y: H } },
        { a: { x: W, y: H }, b: { x: 0, y: H } },
        { a: { x: 0, y: H }, b: { x: 0, y: 0 } },
    ];
    for (let bounce = 0; bounce < 12; bounce++) {
        let best: { t: number; kind: "mirror" | "wall" | "target"; seg?: Seg } = { t: Infinity, kind: "wall" };
        for (const m of mirrors) {
            const s = mirrorSeg(m);
            const t = hitSeg(p, d, s);
            if (t !== null && t < best.t) best = { t, kind: "mirror", seg: s };
        }
        for (const s of [...walls, ...edges]) {
            const t = hitSeg(p, d, s);
            if (t !== null && t < best.t) best = { t, kind: "wall" };
        }
        const tt = hitCircle(p, d, target, target.r);
        if (tt !== null && tt < best.t) best = { t: tt, kind: "target" };
        if (!Number.isFinite(best.t)) return { points, hit: false, bounces: bounce };
        p = { x: p.x + d.x * best.t, y: p.y + d.y * best.t };
        points.push(p);
        if (best.kind === "target") return { points, hit: true, bounces: bounce };
        if (best.kind === "wall") return { points, hit: false, bounces: bounce };
        d = reflect(d, best.seg!);
    }
    return { points, hit: false, bounces: 12 };
}

// ---------- springs ----------
export const springPeriod = (m: number, k: number) => 2 * Math.PI * Math.sqrt(m / k);
/** Speed of a mass pushed by a spring compressed by x: all the spring's energy (k x^2 / 2) becomes motion (m v^2 / 2) */
export const launchSpeed = (k: number, m: number, x: number) => x * Math.sqrt(k / m);
export const dampingRatio = (c: number, m: number, k: number) => c / (2 * Math.sqrt(k * m));
/** Simulate a mass on a spring with damping (semi-implicit Euler, which keeps the energy honest) */
export function springMotion(m: number, k: number, c: number, x0: number, seconds: number, dt = 1 / 600): { t: number[]; x: number[]; energy: number[] } {
    let x = x0;
    let v = 0;
    const out = { t: [0], x: [x0], energy: [0.5 * k * x0 * x0] };
    for (let i = 1; i * dt <= seconds; i++) {
        v += ((-k * x - c * v) / m) * dt;
        x += v * dt;
        if (i % 10 === 0) {
            out.t.push(i * dt);
            out.x.push(x);
            out.energy.push(0.5 * k * x * x + 0.5 * m * v * v);
        }
    }
    return out;
}
/** Time after which the spring stays within 2% of its start distance */
export function settleTime(m: number, k: number, c: number): number {
    const s = springMotion(m, k, c, 1, 12);
    let last = 0;
    s.x.forEach((x, i) => {
        if (Math.abs(x) > 0.02) last = s.t[i];
    });
    return last;
}
/** Does it swing past the middle (overshoot)? */
export const overshoots = (m: number, k: number, c: number) => springMotion(m, k, c, 1, 12).x.some((x) => x < -0.01);

// ---------- throwing ----------
export type Flight = { points: Pt[]; landX: number; time: number; hitWall: boolean };
/** A throw from (x0, ground) with speed v (m/s) and angle (degrees), with gravity and a steady wind pushing sideways (m/s^2). Distances in metres. */
export function throwPath(v: number, angle: number, wind = 0, wall?: { x: number; h: number }, x0 = 0, y0 = 0): Flight {
    const [vx, vy] = [v * Math.cos(rad(angle)), v * Math.sin(rad(angle))];
    const points: Pt[] = [{ x: x0, y: y0 }];
    const dt = 0.002;
    let prevX = x0;
    for (let t = dt; t < 60; t += dt) {
        const x = x0 + vx * t + 0.5 * wind * t * t;
        const y = y0 + vy * t - 0.5 * G * t * t;
        // the wall is hit when the path crosses its x position below its top
        if (wall && (prevX - wall.x) * (x - wall.x) <= 0 && prevX !== x && y < wall.h) return { points: [...points, { x: wall.x, y }], landX: wall.x, time: t, hitWall: true };
        prevX = x;
        if (y < 0) {
            // the exact landing time: solve y = 0
            const tl = (vy + Math.sqrt(vy * vy + 2 * G * y0)) / G;
            const xl = x0 + vx * tl + 0.5 * wind * tl * tl;
            return { points: [...points, { x: xl, y: 0 }], landX: xl, time: tl, hitWall: false };
        }
        if (Math.round(t / dt) % 10 === 0) points.push({ x, y });
    }
    return { points, landX: NaN, time: 60, hitWall: false };
}
/** On flat ground, with no wind: R = v^2 sin(2 angle) / g */
export const rangeFormula = (v: number, angle: number) => (v * v * Math.sin(2 * rad(angle))) / G;

// ---------- river ----------
/** A boat crosses a river `width` wide. It moves at `boat` m/s through the water, aimed `heading` degrees upstream from straight across. The current carries it downstream at `current` m/s. */
export function crossRiver(boat: number, heading: number, current: number, width: number) {
    const across = boat * Math.cos(rad(heading));
    if (across <= 1e-9) return { time: Infinity, drift: Infinity, groundSpeed: 0 };
    const time = width / across;
    const down = current - boat * Math.sin(rad(heading));
    return { time, drift: down * time, groundSpeed: Math.hypot(across, down) };
}

// ---------- the levels ----------
export type Level =
    | { kind: "mirror"; id: string; world: number; title: string; story: string; tip: string; laser: Pt & { angle: number }; target: { x: number; y: number; r: number }; walls: Seg[]; mirrors: Mirror[]; solution: Mirror[] }
    | { kind: "period"; id: string; world: number; title: string; story: string; tip: string; target: number; start: { m: number; k: number }; solution: { m: number; k: number } }
    | { kind: "launch"; id: string; world: number; title: string; story: string; tip: string; m: number; basket: { x: number; w: number }; start: { k: number; x: number }; solution: { k: number; x: number } }
    | { kind: "damping"; id: string; world: number; title: string; story: string; tip: string; m: number; k: number; start: { c: number }; solution: { c: number } }
    | { kind: "throw"; id: string; world: number; title: string; story: string; tip: string; target: { x: number; w: number }; wind: number; wall?: { x: number; h: number }; start: { v: number; angle: number }; solution: { v: number; angle: number } }
    | { kind: "river"; id: string; world: number; title: string; story: string; tip: string; width: number; current: number; boat: number; dock: number; tol: number; start: { heading: number }; solution: { heading: number } };

export const WORLDS = [
    { icon: "🔦", title: "Light and mirrors", blurb: "Bounce a laser to the diamond. Drag the mirrors and turn them." },
    { icon: "🌀", title: "Springs", blurb: "Stiff or soft, heavy or light: make things bounce, launch and settle." },
    { icon: "🍉", title: "Throwing and wind", blurb: "Angle, speed, gravity, and a wind that pushes everything." },
    { icon: "🚤", title: "River drift", blurb: "The water carries your boat. Steer so you still reach the dock." },
] as const;

const wall = (x1: number, y1: number, x2: number, y2: number): Seg => ({ a: { x: x1, y: y1 }, b: { x: x2, y: y2 } });

export const LEVELS: Level[] = [
    {
        kind: "mirror",
        id: "mirror-1",
        world: 0,
        title: "One mirror",
        story: "The laser shines to the right. Turn the mirror so the light bounces up to the diamond.",
        tip: "A mirror bounces light like a ball off a wall: the angle going in equals the angle coming out. A mirror at 45° turns light by 90°.",
        laser: { x: 40, y: 320, angle: 0 },
        target: { x: 400, y: 60, r: 24 },
        walls: [],
        mirrors: [{ x: 400, y: 320, angle: 0, len: 80, turnable: true }],
        solution: [{ x: 400, y: 320, angle: -45, len: 80, turnable: true }],
    },
    {
        kind: "mirror",
        id: "mirror-2",
        world: 0,
        title: "Around the wall",
        story: "A wall is in the way. Use two mirrors: drag them into place and turn them so the light goes around.",
        tip: "Two 45° mirrors make a periscope: the light goes up, then sideways again. Each bounce follows the same rule.",
        laser: { x: 40, y: 330, angle: 0 },
        target: { x: 540, y: 120, r: 28 },
        walls: [wall(300, 200, 300, 400)],
        mirrors: [
            { x: 150, y: 250, angle: 0, len: 70, movable: true, turnable: true },
            { x: 450, y: 250, angle: 0, len: 70, movable: true, turnable: true },
        ],
        solution: [
            { x: 200, y: 330, angle: -45, len: 70, movable: true, turnable: true },
            { x: 200, y: 120, angle: -45, len: 70, movable: true, turnable: true },
        ],
    },
    {
        kind: "mirror",
        id: "mirror-3",
        world: 0,
        title: "The zigzag",
        story: "Walls make a maze. Place three mirrors to zigzag the light down, across and down again to the diamond.",
        tip: "Work backwards from the diamond: where must the light come from to reach it? Then make the mirror before it send light there.",
        laser: { x: 40, y: 60, angle: 0 },
        target: { x: 480, y: 350, r: 22 },
        walls: [wall(200, 0, 200, 230), wall(250, 300, 420, 300), wall(560, 120, 560, 400)],
        mirrors: [
            { x: 100, y: 300, angle: 0, len: 70, movable: true, turnable: true },
            { x: 300, y: 120, angle: 90, len: 70, movable: true, turnable: true },
            { x: 500, y: 200, angle: 0, len: 70, movable: true, turnable: true },
        ],
        solution: [
            { x: 120, y: 60, angle: 45, len: 70, movable: true, turnable: true },
            { x: 120, y: 260, angle: 45, len: 70, movable: true, turnable: true },
            { x: 480, y: 260, angle: 45, len: 70, movable: true, turnable: true },
        ],
    },
    {
        kind: "period",
        id: "spring-period",
        world: 1,
        title: "Bounce in time",
        story: "The music has a beat every 1 second. Make the ball on the spring bounce once per beat: change the mass and the stiffness.",
        tip: "Period T = 2π√(m/k). A heavier ball swings slower; a stiffer spring swings faster. Four times the mass doubles the time.",
        target: 1,
        start: { m: 2, k: 20 },
        solution: { m: 1, k: 39.5 },
    },
    {
        kind: "launch",
        id: "spring-launch",
        world: 1,
        title: "Frog launcher",
        story: "Squeeze the spring and let go: the frog flies up at 45°. Choose the stiffness and how far you squeeze to land the frog in the basket.",
        tip: "The spring's energy ½kx² becomes the frog's motion ½mv², so v = x√(k/m). At 45° it lands v²/g away: squeezing twice as far makes it land 4 times as far.",
        m: 0.5,
        basket: { x: 8, w: 1 },
        start: { k: 50, x: 0.2 },
        solution: { k: 200, x: 0.44 },
    },
    {
        kind: "damping",
        id: "spring-damping",
        world: 1,
        title: "Stop the wobble",
        story: "A car's spring needs a shock absorber (damping). Too little and the car wobbles for ages. Too much and it is slow to come back. Find the amount that settles fastest without swinging past the middle.",
        tip: "That sweet spot is 'critical damping': c = 2√(km). Car suspensions and door closers are tuned near it.",
        m: 1,
        k: 25,
        start: { c: 1 },
        solution: { c: 10 },
    },
    {
        kind: "throw",
        id: "throw-1",
        world: 2,
        title: "Hit the watermelon target",
        story: "Fire the watermelon at the target. Change the angle and the speed.",
        tip: "With no wind, the furthest throw is at 45°. Angles that add up to 90° (30° and 60°) land in the same place: one high, one low.",
        target: { x: 30, w: 3 },
        wind: 0,
        start: { v: 12, angle: 30 },
        solution: { v: 17.2, angle: 45 },
    },
    {
        kind: "throw",
        id: "throw-wind",
        world: 2,
        title: "Headwind!",
        story: "A strong wind blows against you. It slows the watermelon down all the way. Adjust and hit the target.",
        tip: "A steady wind pushes sideways the whole time, like gravity pushes down. The longer the flight, the more it drifts: high throws drift more.",
        target: { x: 26, w: 3 },
        wind: -2,
        start: { v: 17.2, angle: 45 },
        solution: { v: 17.5, angle: 40 },
    },
    {
        kind: "throw",
        id: "throw-wall",
        world: 2,
        title: "Over the castle wall",
        story: "A tall wall stands between you and the target. Throw high enough to clear it, but still land on the target.",
        tip: "A steep angle goes high but not far; you need more speed to make up for it. Physics has more than one answer here.",
        target: { x: 24, w: 3 },
        wind: 0,
        wall: { x: 14, h: 9 },
        start: { v: 16, angle: 45 },
        solution: { v: 17.5, angle: 64 },
    },
    {
        kind: "river",
        id: "river-straight",
        world: 3,
        title: "Straight across",
        story: "The river flows to the right. Your boat must land at the dock exactly opposite. If you point straight across, the water carries you downstream!",
        tip: "Aim upstream so the current is cancelled: sin(angle) = current / boat speed. You cross a bit slower, but you land where you want.",
        width: 40,
        current: 2,
        boat: 4,
        dock: 0,
        tol: 2,
        start: { heading: 0 },
        solution: { heading: 30 },
    },
    {
        kind: "river",
        id: "river-down",
        world: 3,
        title: "Ride the current",
        story: "This time the dock is downstream. Use the current to help you: where should you point?",
        tip: "Pointing straight across is the FASTEST way over (all your speed goes across); the current just carries you along. Drift = current × time.",
        width: 40,
        current: 2,
        boat: 4,
        dock: 20,
        tol: 2,
        start: { heading: 30 },
        solution: { heading: 0 },
    },
];

// ---------- has the player solved it? ----------
export type Controls = { mirrors?: Mirror[]; m?: number; k?: number; x?: number; c?: number; v?: number; angle?: number; heading?: number };

export function solved(level: Level, c: Controls): boolean {
    switch (level.kind) {
        case "mirror":
            return traceRay(level.laser, level.laser.angle, c.mirrors ?? level.mirrors, level.walls, level.target).hit;
        case "period":
            return Math.abs(springPeriod(c.m!, c.k!) - level.target) <= 0.03;
        case "launch": {
            const land = rangeFormula(launchSpeed(c.k!, level.m, c.x!), 45);
            return Math.abs(land - level.basket.x) <= level.basket.w / 2;
        }
        case "damping":
            return !overshoots(level.m, level.k, c.c!) && settleTime(level.m, level.k, c.c!) <= 1.25 * settleTime(level.m, level.k, 2 * Math.sqrt(level.m * level.k));
        case "throw": {
            const f = throwPath(c.v!, c.angle!, level.wind, level.wall);
            return !f.hitWall && Math.abs(f.landX - level.target.x) <= level.target.w / 2;
        }
        case "river": {
            const r = crossRiver(level.boat, c.heading!, level.current, level.width);
            return Math.abs(r.drift - level.dock) <= level.tol;
        }
    }
}

/** The controls a level starts with */
export function startControls(level: Level): Controls {
    switch (level.kind) {
        case "mirror":
            return { mirrors: level.mirrors.map((m) => ({ ...m })) };
        case "period":
            return { ...level.start };
        case "launch":
            return { ...level.start };
        case "damping":
            return { ...level.start };
        case "throw":
            return { ...level.start };
        case "river":
            return { ...level.start };
    }
}
export function solutionControls(level: Level): Controls {
    return level.kind === "mirror" ? { mirrors: level.solution.map((m) => ({ ...m })) } : { ...level.solution };
}
