/**
 * A one-minute 3D film: lights, solids, textures, a surface plot and physics.
 * Export it: node docs/export-scenes.mjs movie-3d out/movie (with the dev server running).
 */
import {
  defscene, title, play, wait, add, write, create, transform, fadeIn, fadeOut, rotate, setLight, setCamera,
  moveCamera, orbitCamera, animation, always, tracker, value, setValue, axes, sphere, torus, cube, surface, line,
  deg, tau, pi,
} from "../clanim/index.ts";

// --- 3D physics, simulated once when the scene is built ------------------------------------
const floorZ = -1;
const wall = 3.6;

export interface Ball { p: number[]; v: number[]; r: number }

/**
 * One small step for balls {p: [x, y, z], v: [vx, vy, vz], r}: gravity, the floor, the walls,
 * and elastic knocks between balls.
 */
export function stepBalls(balls: Ball[], dt: number): Ball[] {
  const moved = balls.map(b => {
    const { p, v, r } = b;
    let vx = v[0], vy = v[1], vz = v[2] - 9.8 * dt;
    let x = p[0] + dt * vx, y = p[1] + dt * vy, z = p[2] + dt * vz;
    if (z < floorZ + r) { z = floorZ + r; vz = -0.82 * vz; }
    if (Math.abs(x) > wall - r) { x = Math.sign(x) * (wall - r); vx = -0.9 * vx; }
    if (Math.abs(y) > wall - r) { y = Math.sign(y) * (wall - r); vy = -0.9 * vy; }
    return { ...b, p: [x, y, z], v: [vx, vy, vz] };
  });
  let bs = moved;
  for (let i = 0; i < moved.length; i++) {
    for (let j = i + 1; j < moved.length; j++) {
      const { p: p1, v: v1, r: r1 } = bs[i], { p: p2, v: v2, r: r2 } = bs[j];
      const d = p2.map((x, k) => x - p1[k]);
      const dist = Math.sqrt(d.reduce((s, x) => s + x * x, 0));
      if (dist < r1 + r2 && dist > 0) {
        const n = d.map(x => x / dist);
        const rel = v1.map((x, k) => x - v2[k]).reduce((s, x, k) => s + x * n[k], 0);
        if (rel > 0) {                                   // coming together: swap the normal speeds
          bs = bs.slice();
          bs[i] = { ...bs[i], v: v1.map((x, k) => x - rel * n[k]) };
          bs[j] = { ...bs[j], v: v2.map((x, k) => x + rel * n[k]) };
        }
      }
    }
  }
  return bs;
}

/** Positions of every ball, 60 times a second, for 8 seconds. */
const ballFrames: number[][][] = (() => {
  let bs: Ball[] = [{ p: [-2.5, -1, 3.5], v: [2.2, 1, 0], r: 0.45 }, { p: [0, 0, 4.5], v: [0, 0, 0], r: 0.6 },
    { p: [2.4, 1.5, 3], v: [-2, -0.6, 1], r: 0.4 }, { p: [1, -2.2, 5], v: [-0.5, 1.5, 0], r: 0.5 },
    { p: [-1.5, 2.2, 4], v: [1, -1.8, 0], r: 0.35 }];
  const out: number[][][] = [];
  for (let f = 0; f < 60 * 8; f++) {
    out.push(bs.map(b => b.p));
    for (let k = 0; k < 4; k++) bs = stepBalls(bs, 1 / 240);
  }
  return out;
})();

/** The swing of a pendulum (length 2.2, starting 1.1 rad out, a little damping) at time t. */
function pendulumAngle(t: number): number {
  let th = 1.1, w = 0, tt = 0;
  while (!(tt >= t)) {
    const dt = 1 / 240, a = (-9.8 / 2.2) * Math.sin(th) - 0.25 * w;
    [th, w, tt] = [th + dt * w, w + dt * a, tt + dt];
  }
  return th;
}

const swing: number[] = Array.from({ length: 60 * 8 }, (_, i) => pendulumAngle(i / 60));

const frameAt = <T>(v: T[], t: number): T => v[Math.min(v.length - 1, Math.max(0, Math.round(60 * t)))];

const ballColors = ["red", "blue", "yellow", "green", "pink"];
const ballRadii = [0.45, 0.6, 0.4, 0.5, 0.35];

// --- the film ----------------------------------------------------------------------------------
{
  const lightOrbit = (turns: number, r: number, h: number) =>
    animation((s: any, a: number) => {
      const t = tau * turns * a;
      return { ...s, light: { ...s.light, pos: [r * Math.cos(t), r * Math.sin(t), h] } };
    }, { rate: "linear" });
  const ripple = (phase: number) =>
    surface((u, v) => {
      const r = Math.hypot(u, v);
      return [u, v, 0.9 * Math.cos(2.2 * r - phase) * Math.exp(-0.18 * r)];
    }, { u: [-3.5, 3.5], v: [-3.5, 3.5], res: [48, 48], texture: { checker: ["orange", "blue"], n: [24, 24] } });
  const pivot = [0, 2, 3.2];
  const bobAt = (th: number) => [pivot[0] + 2.2 * Math.sin(th), pivot[1] + 0, pivot[2] + -2.2 * Math.cos(th)];

  defscene("movie-3d",
    // title, and into 3D
    setLight({ pos: [3, -3, 5] }),
    play(write("title", title("clanim in 3D"))),
    play({ runTime: 2 },
      moveCamera({ phi: deg(68), theta: deg(-50), projection: "persp" }),
      create("axes", axes({ x: [-4, 4], y: [-4, 4], z: [-3, 3] }))),

    // 1. light: the light circles a sphere, then the solids morph
    play(transform("title", title("Lights")), create("ball", sphere({ radius: 1.5, color: "blue" }))),
    play({ runTime: 4 }, lightOrbit(1, 5, 2.5)),
    play({ runTime: 1.5 }, transform("ball", torus({ major: 1.6, minor: 0.6, color: "teal" })), orbitCamera(deg(40))),
    play({ runTime: 1.5 }, transform("ball", cube({ side: 2.4, color: "red" })), orbitCamera(deg(40))),
    play({ runTime: 1 }, fadeOut("axes"), fadeOut("ball")),

    // 2. textures: a planet turning, then a checkered torus
    setLight({ pos: [4, -2, 4] }),
    play(transform("title", title("Textures")), fadeIn("planet", sphere({ radius: 1.8, texture: "textures/planet.png" }))),
    play({ runTime: 4, rate: "linear" }, rotate("planet", tau)),
    play({ runTime: 1.5 }, transform("planet", torus({ major: 1.7, minor: 0.6, texture: { checker: ["blue", "teal"], n: [24, 12] } }))),
    play({ runTime: 2, rate: "linear" }, rotate("planet", tau / 2), orbitCamera(deg(60))),
    play(fadeOut("planet")),

    // 3. surfaces: a ripple, changing, while the camera flies round
    play(transform("title", title("Surfaces")), fadeIn("wave", ripple(0))),
    play({ runTime: 5, rate: "linear" }, transform("wave", ripple(2 * pi)), orbitCamera(deg(120))),
    play(fadeOut("wave")),

    // 4. physics: balls fall, bounce and knock into each other; a pendulum swings
    setCamera({ phi: deg(66), theta: deg(-40), projection: "persp" }),
    setLight({ pos: [2, -4, 6] }),
    play(transform("title", title("Physics")),
      fadeIn("floor", surface((u, v) => [u, v, floorZ], { u: [-wall, wall], v: [-wall, wall], res: [2, 2],
        texture: { checker: ["#2b3038", "#3b4350"], n: [8, 8] } })),
      create("rod", line(pivot, bobAt(swing[0]), { color: "grey", strokeWidth: 3 }))),
    add("clock", tracker(0)),
    [0, 1, 2, 3, 4].map(i =>
      always(`ball${i}`, (s: any) => sphere({ radius: ballRadii[i], color: ballColors[i],
        at: frameAt(ballFrames, value(s, "clock")!)[i] }))),
    always("rod", (s: any) => line(pivot, bobAt(frameAt(swing, value(s, "clock")!)), { color: "grey", strokeWidth: 3 })),
    always("bob", (s: any) => sphere({ radius: 0.35, color: "gold", at: bobAt(frameAt(swing, value(s, "clock")!)) })),
    play({ runTime: 8, rate: "linear" }, setValue("clock", 8), orbitCamera(deg(50))),

    // the end
    play({ runTime: 1.5 }, transform("title", title("made with clanim"))),
    wait(1));
}
