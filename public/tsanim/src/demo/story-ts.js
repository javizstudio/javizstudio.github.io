/**
 * A clone of story.ts for the TypeScript port. A Rubik's cube hops onto a dark stage, a
 * spotlight finds it, it solves itself, then hops past what tsanim can do (animation, physics,
 * chess, Chinese) and finally turns into the name: tsanim.
 * Differences from story.ts: the Chinese station turns a picture of an eye into the
 * character 目 and shows its pinyin, mù; the last word is "tsanim".
 * Export it: node tools/export-scenes.mjs cube-story-ts out (with `npm run dev` running).
 */
import {
  defscene, rotate, registerPlugin, play, wait, add, fadeIn, fadeOut, create, transform, indicate, withRate, setValue, value, tracker,
  always, stopAlways, setLight, setCamera, moveLight, moveCamera, orbitCamera, circle, square, star, heart,
  surface, sphere, group, text, rgb, deg,
} from "../clanim/index.js";
import { lerpVec } from "../clanim/geom.js";
import { mod } from "../clanim/util.js";
import * as chess from "../plugins/chess.js";
import * as zh from "../plugins/hanzi.js";
import * as movie from "./movie.js";
import * as rubik from "./rubik.js";
import * as player from "../clanim/player.js";

const size = 0.5;                         // one cubie: the cube is 1.5 units
const nMoves = rubik.scramble.length;
const pi = Math.PI;

const clamp01 = (x        ) => Math.max(0, Math.min(1, x));
const smooth = (a0        ) => { const a = clamp01(a0); return a * a * (3 - 2 * a); };

// --- where things are: one station per feature, along the x axis ----------------------------
const animAt = [11.5, 1];
const physAt = [22.5, 1];
const chessAt = [33.5, 1];
const zhAt = [44.5, 1];
const endAt = [56, 0];

/** Where the cube lands after each hop: [x, y, yaw]. */
const stops             = (() => {
  const q = pi / 2;
  return [[-11, 0, 0], [-7, 0, 0.4], [-3.5, 0, -0.4], [0, 0, 0],          // hops onto the stage
    [0, 0, q],                                                            // a happy spin, once solved
    [3.8, -1, q], [7.5, -2, 1.3 * q],                                     // to the animation station
    [13, -1.5, 2 * q], [18.5, -2, 2.3 * q],                               // physics
    [24, -1.5, 3 * q], [29.5, -2, 3.3 * q],                               // chess
    [35, -1.5, 4 * q], [40.5, -2, 4.3 * q],                               // Chinese
    [45.5, -1.2, 5 * q], [50.5, -0.6, 5.5 * q], [56, 0, 6 * q]];          // centre stage again
})();

                                                            

/**
 * The cube's pose when it has made `k` hops (fractional: in the air). Each hop crouches,
 * stretches as it leaves the floor, flies in an arc and squashes when it lands.
 */
function hopPose(k0        )       {
  const lastI = stops.length - 1;
  const k = Math.max(0, Math.min(lastI, k0));
  const i = Math.min(lastI - 1, Math.floor(k));
  const f = k - i;
  const [x0, y0, w0] = stops[i], [x1, y1, w1] = stops[i + 1];
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const height = dist < 0.1 ? 1.4 : 0.7 + 0.12 * dist;
  if (f < 0.2) return { at: [x0, y0, 0], squash: 1 - 0.3 * Math.sin((pi / 2) * (f / 0.2)), yaw: w0 };
  if (f < 0.8) {
    const u = (f - 0.2) / 0.6, e = smooth(u);
    return {
      at: [x0 + e * (x1 - x0), y0 + e * (y1 - y0), height * 4 * u * (1 - u)],
      squash: 1 + 0.22 * Math.abs(Math.cos(pi * u)),
      yaw: w0 + e * (w1 - w0),
    };
  }
  return { at: [x1, y1, 0], squash: 1 - 0.35 * Math.sin(pi * ((f - 0.8) / 0.2)), yaw: w1 };
}

// --- the end: the cube breaks into particles, which swirl and settle into the name -------
/** A pixel font, 7 rows: rows 0-1 are for the tall letters (l, the dot of i). */
const glyphs                           = {
  c: ["....", "....", ".###", "#...", "#...", "#...", ".###"],
  l: ["#", "#", "#", "#", "#", "#", "#"],
  a: ["....", "....", ".##.", "...#", ".###", "#..#", ".###"],
  n: ["....", "....", "###.", "#..#", "#..#", "#..#", "#..#"],
  i: ["#", ".", "#", "#", "#", "#", "#"],
  t: ["...", ".#.", "###", ".#.", ".#.", ".#.", "..#"],
  s: ["....", "....", ".###", "#...", ".##.", "...#", "###."],
  m: [".....", ".....", "##.#.", "#.#.#", "#.#.#", "#.#.#", "#.#.#"],
};

/** {cells: [[column, row] ...], width: columns} of 'tsanim'. */
const wordCells = (() => {
  const cells             = [];
  let col = 0;
  for (const ch of "tsanim") {
    const rows = glyphs[ch], w = rows[0].length;
    rows.forEach((row, r) => [...row].forEach((px, c) => { if (px === "#") cells.push([col + c, r]); }));
    col += w + 1;
  }
  return { cells, width: col - 1 };
})();

const cell = 0.3;          // one pixel of the font, in scene units
const sub = 3;             // each pixel is sub x sub particles

/** A seeded random number generator (the film is the same every time). */
function rng(seed        )               {
  let s = seed;
  return () => { s = mod(s * 1103515245 + 12345, 2147483648); return s / 2147483648; };
}

const wordColors = ["blue", "teal", "green", "yellow", "orange", "red"].map(c => rgb(c));

const mix = (c1          , c2          , a        ) => c1.map((x, i) => x + a * (c2[i] - x));

function gradient(u        )           {
  const k = u * (wordColors.length - 1), i = Math.min(wordColors.length - 2, Math.floor(k));
  return mix(wordColors[i], wordColors[i + 1], k - i);
}

const cubeCenter = [endAt[0], endAt[1], 1.5 * size];

                                                                                                                                       

/**
 * Each particle: where it starts on the cube, where it swirls, where it ends in the word,
 * its colours (a sticker's, then the word's) and when it sets off.
 */
const particles             = (() => {
  const r = rng(7);
  const { cells, width } = wordCells;
  const [ex, ey] = endAt;
  const [cx, cy, cz] = cubeCenter;
  const half = 1.5 * size;
  const stickerRgb = ["red", "orange", "green", "blue", "white", "yellow"].map(c => rgb(c));
  const out             = [];
  for (const [c, row] of cells) {
    for (let i = 0; i < sub; i++) {
      for (let j = 0; j < sub; j++) {
        const u = (c + (i + 0.5) / sub) / width;
        const target = [ex + cell * ((c + (i + 0.5) / sub) - width / 2),
          ey + 1.2,
          3.6 - cell * (row + (j + 0.5) / sub)];
        const face = Math.floor(6 * r());
        const axis = Math.trunc(face / 2), sign = face % 2 === 0 ? 1 : -1;
        const start = [2 * half * r() - half, 2 * half * r() - half, 2 * half * r() - half];
        start[axis] = sign * half;
        const theta = 2 * pi * r(), phi = Math.acos(2 * r() - 1), rad = 1.6 + 1.6 * r();
        out.push({
          start: [cx + start[0], cy + start[1], cz + start[2]],
          cloud: [rad * Math.sin(phi) * Math.cos(theta), rad * Math.sin(phi) * Math.sin(theta), 0.7 * rad * Math.cos(phi)],
          target,
          from: stickerRgb[face], to: gradient(u),
          delay: 0.28 * u + 0.06 * r(),
          twinkle: 2 * pi * r(),
        });
      }
    }
  }
  return out;
})();

const particleTemplate = surface((u, v) => [u, 0, v], { res: [1, 1], unlit: true, color: "white" });

/** A small square facing the camera, centred at p. */
const quad = ([x, y, z]          , h        ) =>
  [[x - h, y, z - h], [x + h, y, z - h], [x - h, y, z + h], [x + h, y, z + h]];

/** Particle p at a = 0 (on the cube) .. 1 (in the word). */
function particleAt({ start, cloud, target, from, to, delay, twinkle }          , a        ) {
  const [cx, cy, cz] = cubeCenter;
  const burst = smooth(a / 0.25);
  const spin = 2.2 * pi * a;                                    // the cloud keeps turning
  const [qx, qy, qz] = cloud;
  const swirl = [cx + (qx * Math.cos(spin) - qy * Math.sin(spin)),
    cy + qx * Math.sin(spin) + qy * Math.cos(spin),
    cz + qz];
  const settle = smooth((a - 0.28 - delay) / 0.38);
  const p = lerpVec(lerpVec(start, swirl, burst), target, settle);
  const h = (cell / sub / 2) * (0.8 + (1 - settle) * 0.5 * (1 + Math.sin(twinkle + 40 * a)));
  return { ...particleTemplate, verts: quad(p, h), fillColor: mix(from, to, smooth((a - 0.2) / 0.5)) };
}

/** The end: a = 0 is the cube, 1 the word. The cube shrinks away as the particles burst out. */
function wordAt(a        ) {
  const [ex, ey] = endAt;
  let cube     ;
  if (a < 0.12) {
    const k = 1 - smooth(a / 0.12);
    cube = rubik.rubikAt(2 * nMoves, { size: size * Math.max(0.01, k), at: [ex, ey, 1.5 * size * (1 - k)],
      yaw: stops[stops.length - 1][2] });
  }
  return group(cube ? [group(particles.map(p => particleAt(p, a))), cube] : [group(particles.map(p => particleAt(p, a)))]);
}

// --- 3D balls for the physics station -----------------------------------------------------
const ballFrames                         = (() => {
  let bs               = [{ p: [-1.8, -0.5, 3.5], v: [2, 1, 0], r: 0.5 }, { p: [0.3, 0.4, 5], v: [0, 0, 0], r: 0.65 },
    { p: [2, 1.2, 3], v: [-2, -0.6, 1], r: 0.45 }, { p: [0.8, -2, 4.4], v: [-0.5, 1.5, 0], r: 0.55 },
    { p: [-1.4, 2, 4], v: [1, -1.8, 0], r: 0.4 }, { p: [-0.2, -0.2, 6.5], v: [0.3, 0.2, 0], r: 0.35 }];
  const out                         = [];
  for (let f = 0; f < 60 * 7; f++) {
    out.push(bs.map(b => [b.p, b.r]                      ));
    for (let k = 0; k < 4; k++) bs = movie.stepBalls(bs, 1 / 240);
  }
  return out;
})();

const ballColors = ["red", "blue", "yellow", "green", "pink", "orange"];

/** The balls at time t of the simulation, scaled down to fit the station. */
function ballsAt(t        ) {
  const frame = ballFrames[Math.min(ballFrames.length - 1, Math.max(0, Math.round(60 * t)))];
  const k = 0.6, [px, py] = physAt;
  return group(frame.map(([[x, y, z], r], i) =>
    sphere({ radius: k * r, color: ballColors[i], res: [24, 12], at: [px + k * x, py + k * y, k * (z + 1)] })));
}

// --- light ----------------------------------------------------------------------------------
/** A faint cone of light from above down to the floor at [x, y]. */
const beam = ([x, y]          , opacity        ) =>
  surface((u, v) => [x + v * 1.5 * Math.cos(u), y + v * 1.5 * Math.sin(u), 9 * (1 - v)],
    { u: [0, 2 * pi], v: [0, 1], res: [32, 2], unlit: true, color: "#fff2c0", opacity });

const spotOn = ([x, y]          , intensity        ) =>
  ({ ambient: 0.08, intensity: 0.25, spot: { pos: [x, y - 0.6, 9], target: [x, y, 0], intensity, angle: 0.24 } });

const daylight = { ambient: 0.75, intensity: 1.8, pos: [-4, -8, 10], spot: { intensity: 0 } };

const caption = (s        ) => text(s, { fontSize: 40, fixed: true, at: [0, -3.3], color: "#f1e6c8" });

const stationView = ([x, y]          ) => ({ center: [x - 1.8, y - 0.8, 0.4], phi: deg(52), theta: deg(-90), zoom: 1 });

await zh.load("目");                 // the browser fetches the stroke data first
const zi = zh.dataMap("目");

// --- the film -------------------------------------------------------------------------------
defscene("cube-story-ts",
  // a dark stage
  setLight({ ambient: 0.06, intensity: 0.15, pos: [-4, -8, 10] }),
  setCamera({ phi: deg(72), theta: deg(-90), center: [0, 0, 0.9], projection: "persp" }),
  add("floor", surface((u, v) => [u, v, -0.02], { u: [-16, 76], v: [-6, 10], res: [2, 2],
    texture: { checker: ["#23262d", "#2b2f37"], n: [92, 16] } })),
  add("hop", tracker(0)), add("turns", tracker(nMoves)), add("look", tracker(0)),
  add("word", tracker(0)), add("beam", tracker(0)), add("clock", tracker(0)),
  always("cube", (s     ) => {
    const w = value(s, "word") ;
    if (w > 0) return wordAt(w);
    const { at, squash, yaw } = hopPose(value(s, "hop") );
    return rubik.rubikAt(value(s, "turns") , { size, at, squash, yaw: yaw + value(s, "look")  });
  }),
  always("beam", (s     ) => {
    const b = value(s, "beam") ;
    if (b > 0) {
      const { at: [x, y] } = hopPose(value(s, "hop") );
      return beam([x, y], 0.1 * b);
    }
    return undefined;
  }),
  wait(0.6),

  // a scrambled cube hops in ... and looks around
  play({ runTime: 2.4 }, withRate(setValue("hop", 3), "linear")),
  play({ runTime: 0.5 }, setValue("look", 0.6)),
  play({ runTime: 0.6 }, setValue("look", -0.6)),
  play({ runTime: 0.4 }, setValue("look", 0)),

  // a spotlight finds it
  play({ runTime: 1.2 }, moveLight(spotOn([0, 0], 7)), setValue("beam", 1),
    moveCamera({ center: [0, 0, 0.8], phi: deg(66), zoom: 1.6 })),
  wait(0.4),

  // it solves itself
  play({ runTime: 0.42 * nMoves, rate: "linear" }, setValue("turns", 2 * nMoves), orbitCamera(deg(50))),
  play({ runTime: 0.9 }, withRate(setValue("hop", 4), "linear"), withRate(orbitCamera(deg(-50)), "smooth")),     // a happy spin
  wait(0.3),

  // lights up: off to see what tsanim can do
  play({ runTime: 1 }, moveLight(daylight), setValue("beam", 0), moveCamera({ zoom: 1, phi: deg(60) })),
  play({ runTime: 1.5 }, withRate(setValue("hop", 6), "linear"), moveCamera(stationView(animAt))),

  // animation: shapes that turn into each other
  play(fadeIn("cap", caption("animation"))),
  play(create("shape", circle({ radius: 1.3, color: "blue", fillOpacity: 0.6, at: animAt }))),
  play(transform("shape", square({ side: 2.4, color: "green", fillOpacity: 0.6, at: animAt }))),
  play(transform("shape", star({ outer: 1.5, inner: 0.6, color: "gold", fillOpacity: 0.7, at: animAt }))),
  play(transform("shape", heart({ size: 2.6, color: "red", fillOpacity: 0.7, at: animAt }))),
  play(indicate("shape")),

  // physics: balls fall, bounce and knock into each other
  play({ runTime: 1.5 }, withRate(setValue("hop", 8), "linear"), moveCamera(stationView(physAt)),
    fadeOut("cap"), fadeOut("shape")),
  always("balls", (s     ) => ballsAt(value(s, "clock") )),
  play({ runTime: 0.5 }, fadeIn("cap", caption("physics"))),
  play({ runTime: 5.5, rate: "linear" }, setValue("clock", 5.5)),
  stopAlways("balls"),

  // chess: a quick checkmate
  play({ runTime: 1.5 }, withRate(setValue("hop", 10), "linear"), moveCamera(stationView(chessAt)),
    fadeOut("cap"), fadeOut("balls")),
  play({ runTime: 0.8 }, fadeIn("cap", caption("chess")),
    fadeIn("board", chess.board({ size: 4.4, at: chessAt, coords: false })),
    ...Object.entries(chess.parseFen(chess.start)).map(([sq, c]) =>
      fadeIn(chess.pieceId(sq), chess.piece(c, sq, { size: 4.4, at: chessAt })))),
  chess.moves(chess.start, ["e2e4", "e7e5", "f1c4", "b8c6", "d1h5", "g8f6", "h5f7"],
    { size: 4.4, at: chessAt, runTime: 0.55 }),
  play(indicate(chess.pieceId("d1"))),

  // Chinese: a picture of an eye turns into 目, with its pinyin
  play({ runTime: 1.5 }, withRate(setValue("hop", 12), "linear"), moveCamera(stationView(zhAt)),
    fadeOut("cap"), fadeOut("board"),
    ...Object.keys(chess.parseFen(chess.start)).map(sq => fadeOut(chess.pieceId(sq)))),
  play({ runTime: 0.5 }, fadeIn("cap", caption("中文  Chinese"))),
  play(create("pic", zh.pictogram("eye", { size: 2.4, at: [zhAt[0] - 1.3, zhAt[1] + 0.3], color: "#f1e6c8" }))),
  play(rotate("pic", pi / 2)),
  play({ runTime: 1.5 }, transform("pic", zh.character(zi["目"], { size: 2.4, at: [zhAt[0] - 1.3, zhAt[1] + 0.3], color: "#f1e6c8" }))),
  zh.write("mu", zi["目"], { size: 2.4, at: [zhAt[0] + 1.3, zhAt[1] + 0.3], strokeTime: 0.22, color: "#f1e6c8" }),
  play(fadeIn("py", zh.pinyin("mù", { size: 44, at: [zhAt[0] + 1.3, zhAt[1] - 1.6] }))),
  wait(0.6),

  // back on stage, in the dark, for the last trick
  play({ runTime: 0.8 }, fadeOut("cap"), fadeOut("pic"), fadeOut("mu"), fadeOut("py")),
  play({ runTime: 2.4 }, withRate(setValue("hop", 15), "linear"),
    moveCamera({ center: [endAt[0], 0, 1.6], phi: deg(78), theta: deg(-90), zoom: 1.15 })),
  play({ runTime: 1.2 }, moveLight(spotOn(endAt, 7)), setValue("beam", 1)),
  play({ runTime: 0.5 }, setValue("look", 0.5)),
  play({ runTime: 0.5 }, setValue("look", 0)),

  // the cube becomes the name
  play({ runTime: 5, rate: "linear" }, setValue("word", 1), setValue("beam", 0),
    moveLight({ ambient: 0.7, intensity: 1.6, pos: [endAt[0], -9, 6], target: [endAt[0], 1, 1.5],
      spot: { intensity: 0 } })),
  play({ runTime: 1 }, fadeIn("tag", text("animations in TypeScript", { fontSize: 40, fixed: true, at: [0, -2.6],
    color: "#f1e6c8" }))),
  wait(2.5));

/**
 * Lets the playground run a registered film: `film.get("cube-story-ts")`. The film's own code
 * uses modules the playground sandbox does not have (rubik, movie), so it is looked up by name.
 */
registerPlugin("clanim.plugin.film", {
  get: (name        ) => player.registry.deref().find(([n]) => n === name)?.[1]
    ?? (() => { throw new Error(`there is no film called '${name}'`); })(),
}, { alias: "film" });
