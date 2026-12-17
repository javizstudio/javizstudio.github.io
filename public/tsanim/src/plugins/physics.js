/**
 * Physics for clanim: bouncing balls, pendulums, springs and orbits.
 *
 *     import * as phys from "./plugins/physics.js";
 *
 *     defscene("drop",
 *       phys.balls("w", { bodies: [{ pos: [-2, 3], vel: [2, 0] }, { pos: [1, 2], radius: 0.4 }] }),
 *       phys.run("w", 5));                  // let it play for 5 seconds
 *
 * A system is simulated once, with a fixed time step, when the scene is built. It only moves
 * while `run` plays, so you can pause it, narrate over it, and seeking stays exact. Every body
 * is a normal mobject, so you can highlight it, trace it (trace("path", "w/b0")) or follow it
 * with the camera. Body ids are "<id>/b0", "<id>/b1", ... (see `body`).
 */
import * as m from "../clanim/index.js";
import * as g from "../clanim/geom.js";
                                                

/** Simulation step (seconds). */
export const dt = 1 / 240;

                  
                                

const clockId = (id        ) => `${id}/clock`;
const bodyId = (id        , i        ) => `${id}/b${i}`;

/** Interpolated value of `frames` (one per dt) at time t. */
function sample(frames       , t        )      {
  const f = t * (1 / dt);
  const i = Math.min(Math.max(0, Math.floor(f)), frames.length - 2);
  const a = Math.max(0, Math.min(1, f - i));
  if (frames.length < 2) return frames[0];
  const f0 = frames[i], f1 = frames[i + 1];
  if (Array.isArray(f0[0])) return f0.map((x   , k        ) => g.lerpVec(x, f1[k], a));   // one [x, y] per body
  return g.lerpVec(f0, f1, a);
}

/** Run (step state) from state0 for `duration` seconds, keeping (extract state). */
function simulate   (state0   , step             , extract               , duration        )        {
  let s = state0;
  const out = [extract(state0)];
  for (let n = Math.ceil(duration / dt); n > 0; n--) {
    s = step(s);
    out.push(extract(s));
  }
  return out;
}

/** A step that lets system `id` move for `seconds`. */
export function run(id        , seconds        ) {
  return m.play({ runTime: seconds, rate: "linear" },
    m.animation((s, a) => {
      const k = clockId(id);
      const mb = s.mobs[k];
      return mb ? { ...s, mobs: { ...s.mobs, [k]: { ...mb, value: (mb.value ?? 0) + seconds * a } } } : s;
    }));
}

const clock = (s       , id        )         => s.mobs[clockId(id)]?.value ?? 0;

// --- bouncing balls ------------------------------------------------------------------
const add2 = (a   , b   ) => [a[0] + b[0], a[1] + b[1]];

function ballStep({ gravity, floor, ceiling, left, right, drag }      , bodies        )         {
  const [gx, gy] = gravity;
  const moved = bodies.map(b => {
    const { pos, vel, radius, restitution: e } = b;
    let [vx, vy] = add2(vel, [gx * dt, gy * dt]).map(x => x * (1 - drag * dt));
    let [x, y] = add2(pos, [vx * dt, vy * dt]);
    if (y - radius < floor) { y = floor + radius; vy = -1 * e * vy; }
    else if (y + radius > ceiling) { y = ceiling - radius; vy = -1 * e * vy; }
    if (x - radius < left) { x = left + radius; vx = -1 * e * vx; }
    else if (x + radius > right) { x = right - radius; vx = -1 * e * vx; }
    return { ...b, pos: [x, y], vel: [vx, vy] };
  });
  // ball-ball collisions: push apart, exchange momentum along the contact normal
  const bs        = moved;
  for (let i = 0; i < moved.length; i++) {
    for (let j = i + 1; j < moved.length; j++) {
      const { pos: p1, vel: v1, radius: r1, mass: m1, restitution: e1 } = bs[i];
      const { pos: p2, vel: v2, radius: r2, mass: m2, restitution: e2 } = bs[j];
      const d = [p2[0] - p1[0], p2[1] - p1[1]];
      const dist = Math.hypot(d[0], d[1]);
      if (dist === 0 || dist >= r1 + r2) continue;
      const n = d.map(x => x / dist);
      const dv = [v2[0] - v1[0], v2[1] - v1[1]];
      const rv = dv[0] * n[0] + dv[1] * n[1];
      const overlap = (r1 + r2) - dist;
      const e = Math.min(e1, e2);
      const jn = rv < 0 ? (-(1 + e) * rv) / (1 / m1 + 1 / m2) : 0;
      const push = (p   , k        ) => [p[0] + k * n[0], p[1] + k * n[1]];
      bs[i] = { ...bs[i], vel: [v1[0] - (jn / m1) * n[0], v1[1] - (jn / m1) * n[1]], pos: push(bs[i].pos, -0.5 * overlap) };
      bs[j] = { ...bs[j], vel: [v2[0] + (jn / m2) * n[0], v2[1] + (jn / m2) * n[1]], pos: push(bs[j].pos, 0.5 * overlap) };
    }
  }
  return bs;
}

/**
 * Steps that show balls under gravity, bouncing off the floor, walls and each other.
 * Body: { pos: [x, y], vel: [vx, vy], radius: 0.3, mass: 1, restitution: 0.85, color }.
 * World: gravity [0, -9.8], floor -3.5, ceiling 4, walls [-7, 7], drag 0,
 * duration 30 (how long to simulate), ground true (draw the floor).
 */
export function balls(id        , {
  bodies: bodies0, gravity = [0, -9.8], floor = -3.5, ceiling = 4, walls = [-7, 7], drag = 0, duration = 30, ground = true,
}      )        {
  const colors = ["blue", "red", "green", "yellow", "orange", "pink", "teal", "purple"];
  const bodies         = bodies0.map((b      , i        ) => ({
    vel: [0, 0], radius: 0.3, mass: 1, restitution: 0.85, color: colors[i % colors.length], ...b,
  }));
  const world = { gravity, floor, ceiling, left: walls[0], right: walls[1], drag };
  const frames = simulate(bodies, bs => ballStep(world, bs), bs => bs.map(b => b.pos), duration);
  return [
    m.add(clockId(id), m.tracker(0)),
    ground ? m.add(`${id}/ground`, m.line([walls[0], floor], [walls[1], floor], { color: "grey" })) : undefined,
    bodies.map(({ radius, color }, i) =>
      m.always(bodyId(id, i), (s, _) => m.circle({ radius, color, fillOpacity: 0.8, at: sample(frames, clock(s, id))[i] }))),
  ];
}

// --- pendulum ------------------------------------------------------------------------
/**
 * Steps that show a swinging pendulum (exact equation, not small-angle).
 * pivot [0, 2.5], length 3, angle 1 (radians from straight down), damping 0, g 9.8.
 */
export function pendulum(id        , {
  pivot = [0, 2.5], length = 3, angle = 1, omega = 0, damping = 0, g: grav = 9.8, duration = 30, color = "blue",
}       = {})        {
  const step = ([th, w]   )    => {
    const acc = (-(grav / length) * Math.sin(th)) - damping * w;
    const w2 = w + acc * dt;
    return [th + w2 * dt, w2];
  };
  const frames = simulate([angle, omega], step, ([th]) => [th], duration);
  const bob = (th        ) => [pivot[0] + length * Math.sin(th), pivot[1] + -1 * length * Math.cos(th)];
  return [
    m.add(clockId(id), m.tracker(0)),
    m.add(`${id}/pivot`, m.dot({ at: pivot, radius: 0.08 })),
    m.always(`${id}/rod`, (s, _) => m.line(pivot, bob(sample(frames, clock(s, id))[0]), { color: "white", strokeWidth: 3 })),
    m.always(bodyId(id, 0), (s, _) => m.circle({ radius: 0.3, color, fillOpacity: 0.9, z: 1, at: bob(sample(frames, clock(s, id))[0]) })),
  ];
}

// --- spring ----------------------------------------------------------------------------
/**
 * Steps that show a mass on a vertical spring. anchor [0, 3], rest 2.5 (rest length),
 * stretch 1 (start displacement), k 20 (stiffness), mass 1, damping 0.3.
 */
export function spring(id        , {
  anchor = [0, 3], rest = 2.5, stretch = 1, k = 20, mass = 1, damping = 0.3, duration = 30, color = "orange",
}       = {})        {
  const step = ([x, v]   )    => {
    const a = (-(k / mass) * x) - damping * v;
    const v2 = v + a * dt;
    return [x + v2 * dt, v2];
  };
  const frames = simulate([stretch, 0], step, ([x]) => [x], duration);
  const [ax, ay] = anchor;
  const coil = (len        ) => m.path(
    Array.from({ length: 41 }, (_, i) => {
      const t = i / 40;
      const zig = i < 3 || i > 37 ? 0 : i % 2 === 0 ? 0.25 : -0.25;
      return [ax + zig, ay - t * len];
    }),
    { color: "white", strokeWidth: 2 });
  return [
    m.add(clockId(id), m.tracker(0)),
    m.add(`${id}/ceiling`, m.line([ax - 1, ay], [ax + 1, ay], { color: "grey", strokeWidth: 6 })),
    m.always(`${id}/coil`, (s, _) => coil(rest + sample(frames, clock(s, id))[0])),
    m.always(bodyId(id, 0), (s, _) => m.square({
      side: 0.7, color, fillOpacity: 0.9, z: 1, at: [ax, ay - rest - sample(frames, clock(s, id))[0] - 0.35],
    })),
  ];
}

// --- orbits ----------------------------------------------------------------------------
/**
 * Steps that show bodies pulling on each other by gravity (Newton, softened).
 * Body: { pos: [x, y], vel: [vx, vy], mass: 1, radius: 0.2, color }. G 1.
 */
export function orbits(id        , { bodies: bodies0, G = 1, duration = 30 }      )        {
  const colors = ["yellow", "blue", "red", "green", "teal", "pink"];
  const bodies         = bodies0.map((b      , i        ) => ({ vel: [0, 0], mass: 1, radius: 0.15, color: colors[i % 6], ...b }));
  const step = (bs        )         => {
    const acc = (i        )    => {
      let a = [0, 0];
      for (let j = 0; j < bs.length; j++) {
        if (i === j) continue;
        const d = [bs[j].pos[0] - bs[i].pos[0], bs[j].pos[1] - bs[i].pos[1]];
        const r2 = 0.01 + (d[0] * d[0] + d[1] * d[1]);
        const f = (G * bs[j].mass) / (r2 * Math.sqrt(r2));
        a = [a[0] + f * d[0], a[1] + f * d[1]];
      }
      return a;
    };
    return bs.map((b, i) => {
      const ac = acc(i);
      const v = [b.vel[0] + dt * ac[0], b.vel[1] + dt * ac[1]];
      return { ...b, vel: v, pos: [b.pos[0] + dt * v[0], b.pos[1] + dt * v[1]] };
    });
  };
  const frames = simulate(bodies, step, bs => bs.map(b => b.pos), duration);
  return [
    m.add(clockId(id), m.tracker(0)),
    bodies.map(({ radius, color }, i) =>
      m.always(bodyId(id, i), (s, _) => m.circle({ radius, color, fillOpacity: 1, at: sample(frames, clock(s, id))[i] }))),
  ];
}

/** Id of body i of system `id` (for trace, highlight, camera follow). */
export function body(id        , i        )         {
  return bodyId(id, i);
}

m.registerPlugin("clanim.plugin.physics", { balls, pendulum, spring, orbits, run, body, dt }, { alias: "phys" });
