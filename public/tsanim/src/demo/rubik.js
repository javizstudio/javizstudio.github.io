/**
 * A Rubik's cube film: a sphere morphs into a cube, the cube splits into 27 lit cubies,
 * gets scrambled, and is solved again move by move.
 * Export it: node docs/export-scenes.mjs rubik-cube out/movie (with the dev server running).
 */
import {
  defscene, title, play, write, create, transform, fadeOut, setLight, setCamera, animation, add, always,
  stopAlways, tracker, value, setValue, orbitCamera, moveCamera, wait, sphere, torus, cube, surface, group,
  text, deg, tau,
} from "../clanim/index.js";
import { mod } from "../clanim/util.js";

// --- rotations ----------------------------------------------------------------------------
// A cubie is one rotation matrix M (row-major, 9 numbers). Every turn is about the origin,
// so a point p of the solved cube is at M·p now.
const identityM = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function matMul(a          , b          )           {
  const out           = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += a[3 * i + k] * b[3 * k + j];
      out.push(s);
    }
  }
  return out;
}

const applyM = (mt          , [x, y, z]          )           => [
  mt[0] * x + mt[1] * y + mt[2] * z,
  mt[3] * x + mt[4] * y + mt[5] * z,
  mt[6] * x + mt[7] * y + mt[8] * z,
];

/** Rotation by angle about axis 0 (x), 1 (y) or 2 (z). Quarter turns come out as exact integers. */
function rotM(axis        , angle        )           {
  const quarter = mod(Math.round(1e6 * (angle / (Math.PI / 2))), 1e6) === 0;
  const c = quarter ? Math.round(Math.cos(angle)) : Math.cos(angle);
  const s = quarter ? Math.round(Math.sin(angle)) : Math.sin(angle);
  switch (axis) {
    case 0: return [1, 0, 0, 0, c, -s, 0, s, c];
    case 1: return [c, 0, s, 0, 1, 0, -s, 0, c];
    case 2: return [c, -s, 0, s, c, 0, 0, 0, 1];
  }
  throw new Error(`no axis ${axis}`);
}

// --- moves ----------------------------------------------------------------------------------
/**
 * Face letter -> [axis, layer, quarter-turns]: clockwise as seen looking at that face.
 * x is right (R), y is back (B), z is up (U).
 */
const faces                           = {
  R: [0, 1, -1], L: [0, -1, 1], B: [1, 1, -1], F: [1, -1, 1], U: [2, 1, -1], D: [2, -1, 1],
};

                                                                           

function parseMove(mv        )       {
  const [axis, layer, q] = faces[mv.slice(0, 1)];
  return {
    name: mv, axis, layer,
    angle: q * (Math.PI / 2) * (/'/.test(mv) ? -1 : /2/.test(mv) ? 2 : 1),
  };
}

const inverse = (mv        )         => (/2/.test(mv) ? mv : /'/.test(mv) ? mv.slice(0, 1) : mv + "'");

export const scramble = ["R", "U", "F'", "L", "D2", "B", "R'", "U'", "F", "L'", "D", "B'"];
export const solution = scramble.slice().reverse().map(inverse);
const moves         = [...scramble, ...solution].map(parseMove);

                                               

function turnCubies(cubies         , { axis, layer, angle }      , fraction        )          {
  const r = rotM(axis, angle * fraction);
  return cubies.map(c =>
    layer === Math.round(applyM(c.m, c.home)[axis]) ? { ...c, m: matMul(r, c.m) } : c);
}

const homes             = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
  if (!(x === 0 && y === 0 && z === 0)) homes.push([x, y, z]);
}

/** The cubies after 0, 1, 2 ... moves. */
const states            = (() => {
  const out            = [homes.map(h => ({ home: h, m: identityM }))];
  for (const mv of moves) out.push(turnCubies(out[out.length - 1], mv, 1));
  return out;
})();

// --- drawing -------------------------------------------------------------------------------
const stickerColor = (n          )         =>
  ({ "1,0,0": "red", "-1,0,0": "orange", "0,-1,0": "green", "0,1,0": "blue", "0,0,1": "white", "0,0,-1": "yellow" }                          )[n.join(",")];

/** Four corners of a square of half-size h, centred at c, facing along unit axis n. */
function squareCorners(c          , n          , h        )             {
  const axis = n.findIndex(x => x !== 0);
  const [a, b] = [0, 1, 2].filter(k => k !== axis);
  const at = (da        , db        ) => {
    const p = c.slice();
    p[a] = p[a] + da * h;
    p[b] = p[b] + db * h;
    return p;
  };
  return [at(-1, -1), at(1, -1), at(-1, 1), at(1, 1)];
}

                                                                                                                

/**
 * For every cubie: its six black faces, and a coloured sticker on each outside face.
 * {i: cubie, sticker: bool, color: c, corners: [4 points]}, in cubie units (cubies 1 apart).
 */
export const cubieFaces              = (() => {
  const out              = [];
  homes.forEach((h, i) => {
    for (const n of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const outside = 1 === h.reduce((s, x, k) => s + x * n[k], 0);
      const layers                                      = [[0.48, 0.48, "#15171c", false]];
      if (outside) layers.push([0.49, 0.41, stickerColor(n), true]);
      for (const [off, half, color, sticker] of layers) {
        out.push({ i, color, sticker, normal: n, corners: squareCorners(h.map((x, k) => x + off * n[k]), n, half) });
      }
    }
  });
  return out;
})();

/** One flat surface per face, made once; each frame only the corners move. */
export const faceTemplates = cubieFaces.map(({ color, corners }) =>
  surface((u, v) => corners[2 * v + u], { res: [1, 1], color, flat: true }));

const smooth = (a        )         => a * a * (3 - 2 * a);

                                                                                                           

/**
 * World corners of every face (in cubieFaces order) after `k` moves (k may be fractional:
 * the next move is part-way). Options:
 *   spread 0   pull the cubies apart       size 1    units per cubie
 *   at [x, y, z] put the cube's bottom there (default: its centre at the origin)
 *   squash 1   squash (< 1) or stretch (> 1) it upwards, keeping its volume
 *   yaw 0      turn it about the vertical
 */
export function rubikCorners(k0        , { spread = 0, size = 1, at, squash = 1, yaw = 0 }            = {})               {
  const n = moves.length;
  const k = Math.max(0, Math.min(n, k0));
  const i = Math.floor(k);
  const cubies = i < n ? turnCubies(states[i], moves[i], smooth(k - i)) : states[n];
  const half = 1.5 * size;
  const sx = 1 / Math.sqrt(squash);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pose = at
    ? ([x0, y0, z]          ) => {
      const [ax, ay, az] = at;
      const x = sx * x0, y = sx * y0;
      return [ax + (c * x - s * y), ay + s * x + c * y, az + squash * (z + half)];
    }
    : (p          ) => p;
  return cubieFaces.map(({ i, corners }) => {
    const { m, home } = cubies[i];
    const push = applyM(m, home).map(x => spread * x);
    return corners.map(p => pose(applyM(m, p).map((v, k2) => size * (v + push[k2]))));
  });
}

/** A group of the cube's faces with these corners (one list of 4 per face). */
export const facesGroup = (cornerLists              ) =>
  group(faceTemplates.map((t, i) => ({ ...t, verts: cornerLists[i] })));

/** The cube after `k` moves, as a group of lit faces: rubikAt(k, spread, size) or rubikAt(k, opts). */
export function rubikAt(k        , spreadOrOpts                    , size         ) {
  return facesGroup(rubikCorners(k,
    typeof spreadOrOpts === "number" ? { spread: spreadOrOpts, size } : spreadOrOpts));
}

function moveLabel(k        )         {
  const n = scramble.length, i = Math.min(moves.length - 1, Math.floor(k));
  return i < n
    ? `scramble ${i + 1}/${n}:  ${moves[i].name}`
    : `solve ${i + 1 - n}/${n}:  ${moves[i].name}`;
}

// --- the film -------------------------------------------------------------------------------
{
  const n = scramble.length;
  const lightOrbit = (turns        , r        , h        ) =>
    animation((s     , a        ) => {
      const t = 0.8 + tau * turns * a;
      return { ...s, light: { ...s.light, pos: [r * Math.cos(t), r * Math.sin(t), h] } };
    }, { rate: "linear" });
  const size = 0.9;
  const label = (s     ) => text(moveLabel(value(s, "turns") ), { fontSize: 34, fixed: true, at: [0, -3.3] });
  defscene("rubik-cube",
    setLight({ pos: [3, -4, 5] }),
    setCamera({ phi: deg(65), theta: deg(-55), projection: "persp" }),
    play(write("title", title("Rubik's cube"))),

    // Manim-style transforms: sphere -> torus -> cube, while the light circles
    play({ runTime: 1.5 }, create("solid", sphere({ radius: 1.6, color: "blue" }))),
    play({ runTime: 1.5 }, transform("solid", torus({ major: 1.6, minor: 0.55, color: "teal" })), lightOrbit(0.5, 6, 3)),
    play({ runTime: 1.5 }, transform("solid", cube({ side: 3 * size, color: "red" })), lightOrbit(0.5, 6, 3)),

    // the cube splits into 27 cubies, which come back together
    add("spread", tracker(1.2)),
    add("turns", tracker(0)),
    always("rubik", (s     ) => rubikAt(value(s, "turns") , value(s, "spread") , size)),
    play({ runTime: 0.8 }, fadeOut("solid")),
    play({ runTime: 2 }, setValue("spread", 0.03), orbitCamera(deg(50))),

    // scramble, fast
    play(transform("title", title("Scramble"))),
    always("label", label),
    play({ runTime: 0.5 * n, rate: "linear" }, setValue("turns", n), orbitCamera(deg(90))),
    stopAlways("label"),
    play(fadeOut("label")),
    wait(0.5),

    // solve: the scramble backwards, each move undone
    play(transform("title", title("Solve"))),
    always("label", label),
    play({ runTime: 0.8 * n, rate: "linear" }, setValue("turns", 2 * n), orbitCamera(deg(120)), lightOrbit(1, 6, 4)),
    stopAlways("label"),

    // solved: close the gaps, one turn round it
    play(transform("title", title("Solved!", { color: "yellow" })), fadeOut("label"),
      setValue("spread", 0)),
    play({ runTime: 3 }, orbitCamera(deg(360)), moveCamera({ phi: deg(55) })),
    play(fadeOut("title")),
    wait(0.5));
}
