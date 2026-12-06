/**
 * Manim-style animations, as pure functions of time.
 *
 * The scene state is `{mobs: {id: mobject}, camera: {projection, phi, theta, zoom, center, fov}, ...}`.
 * An animation is `{f: (state, alpha) => state, rate: "smooth"}`; alpha is eased progress 0..1
 * and `state` is the state when the step began.
 *
 * A scene is a list of steps, built with `play`, `wait`, `add`, `removeMob` and `setCamera`:
 *
 *     scene(
 *       play(create("c", circle())),
 *       play({ runTime: 2 }, transform("c", square()), shift("c", [2, 0])),
 *       wait(1))
 *
 * `stateAt` computes the state at any time t, so you can jump anywhere instantly.
 */
import * as g from "./geom.js";
import * as rate from "./rate.js";
import { toRgb } from "./color.js";
                                                                                                                                               
import { flattenMaps, isMap, last, range } from "./util.js";

// Camera angles follow Manim: phi = angle down from the +z axis, theta = angle around it.
// phi 0, theta -90deg is the flat 2D view.
export const defaultCamera         = {
  projection: "ortho", phi: 0, theta: -(g.pi / 2), zoom: 1, center: [0, 0, 0], fov: 30,
};

/** Manim's default light source. */
export const defaultLight        = { pos: [-7, -9, 10], intensity: 2.2, ambient: 0.9 };

export const emptyState        = {
  mobs: {}, camera: defaultCamera, light: defaultLight, always: [], traces: [], background: [0, 0, 0],
};

/** Pass to `always` to recompute the camera every frame (Manim's camera updaters). */
export const cameraId     = "clanim.anim/camera";

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------
/** Wrap an update fn (state, alpha) => state as an animation. */
export function anim(f                                , opts                = {})       {
  return { f, rate: "smooth", ...opts };
}

const mob = (s       , id    )                      => s.mobs[id];
const putMob = (s       , id    , m         )        => ({ ...s, mobs: { ...s.mobs, [id]: m } });
const dropMob = (s       , id    )        => {
  if (!(id in s.mobs)) return s;
  const mobs = { ...s.mobs };
  delete mobs[id];
  return { ...s, mobs };
};
const updateMob = (s       , id    , f                         )        => {
  const m = mob(s, id);
  return m ? putMob(s, id, f(m)) : s;
};

/** Exported for modules that build their own animations on the state. */
export const stateHelpers = { mob, putMob, dropMob, updateMob };

export function recolor(m         , c     , a        )          {
  const out          = { ...m };
  if (m.strokeColor) out.strokeColor = g.lerpVec(m.strokeColor, c, a);
  if (m.fillColor) out.fillColor = g.lerpVec(m.fillColor, c, a);
  if (m.children) out.children = m.children.map(ch => recolor(ch, c, a));
  return out;
}

const vecKeys = ["strokeColor", "fillColor", "pos", "rot"]         ;
const numKeys = ["strokeWidth", "fillOpacity", "opacity", "scale"]         ;

function lerpFields(m         , target         , a        )          {
  const out          = { ...m };
  for (const k of vecKeys) if (m[k] !== undefined && target[k] !== undefined) out[k] = g.lerpVec(m[k]            , target[k]            , a)       ;
  for (const k of numKeys) if (m[k] !== undefined && target[k] !== undefined) out[k] = g.lerp(m[k]          , target[k]          , a);
  return out;
}

const fade = (m         , k        )          => ({ ...m, opacity: (m.opacity ?? 0) * k });

/**
 * Morph mobject m towards target by a (0..1). Shapes of the same kind morph point by point;
 * anything else cross-fades.
 */
export function lerpMob(m         , target         , a        )          {
  const km = m.kind, kt = target.kind;
  const same = (k         ) => (m[k]?.length ?? 0) === (target[k]?.length ?? 0);
  if (a >= 1) return target;

  if (km === "curve" && kt === "curve") {
    const mp = m.points ;
    const n = mp.length;
    const tp = n === target.points .length ? target.points  : g.resample(target.points , !!target.closed, n);
    const to = m.closed && target.closed ? g.bestAlignment(mp, tp) : tp;
    const out          = {
      ...lerpFields(m, target, a),
      points: mp.map((p, i) => g.lerpVec(p, to[i], a)),
      closed: !!(m.closed && target.closed),
    };
    if (m.holes || target.holes) {                          // glyph holes: morph when they match
      const hm = m.holes ?? [], ht = target.holes ?? [];
      const sameShape = hm.length === ht.length && hm.every((h, i) => h.length === ht[i].length);
      out.holes = sameShape
        ? hm.map((p, i) => p.map((pt, j) => g.lerpVec(pt, ht[i][j], a)))
        : (a < 0.5 ? m.holes : target.holes);
    }
    return out;
  }

  if (km === "surface" && kt === "surface" && same("verts")) {
    return { ...lerpFields(m, target, a), verts: m.verts .map((p, i) => g.lerpVec(p, target.verts [i], a)) };
  }

  if (km === "group" && kt === "group") {                   // pair children; extras fade
    const cm = m.children , ct = target.children ;
    const n = Math.min(cm.length, ct.length);
    return {
      ...lerpFields(m, target, a),
      children: [
        ...range(n).map(i => lerpMob(cm[i], ct[i], a)),
        ...cm.slice(n).map(c => fade(c, 1 - a)),
        ...ct.slice(n).map(c => fade(c, a)),
      ],
    };
  }

  if (km === "view" && kt === "view") {
    const cm = m.camera, ct = target.camera;
    const cam      = { ...cm, projection: a < 0.5 ? cm.projection : ct.projection };
    for (const k of ["phi", "theta", "zoom", "fov", "center"]) {
      const x = cm[k], y = ct[k];
      if (x !== undefined && y !== undefined) cam[k] = Array.isArray(x) ? g.lerpVec(x, y, a) : g.lerp(x, y, a);
    }
    return { ...lerpFields(m, target, a), display: g.lerpVec(m.display, target.display, a), camera: cam };
  }

  if (km === "zoom" && kt === "zoom") {
    return {
      ...lerpFields(m, target, a),
      frame: g.lerpVec(m.frame, target.frame, a),
      display: g.lerpVec(m.display, target.display, a),
    };
  }

  if (km === kt && (km === "text" || km === "code") && m.text === target.text && m.code === target.code) {
    return lerpFields(m, target, a);
  }

  // cross-fade
  return a < 0.5 ? fade(m, 1 - 2 * a) : fade(target, 2 * a - 1);
}

/**
 * A glyph's shape, ignoring where it is: 12 points around its outline, relative to its own box
 * and rounded, plus its holes. Same glyph, same signature.
 */
function glyphSig(m         )                     {
  if (m.kind === "group") return `g${m.children .length}${m.children .map(c => glyphSig(c) ?? "").join("")}`;
  const points = m.points;
  if (!points || points.length === 0) return undefined;
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.max(1e-6, Math.max(...xs) - x0), h = Math.max(1e-6, Math.max(...ys) - y0);
  const n = points.length;
  let s = `${m.holes?.length ?? 0}:${Math.round(10 * (w / h))}:`;
  for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 12))) {
    const [x, y] = points[i];
    s += `${Math.round(8 * ((x - x0) / w))}${Math.round(8 * ((y - y0) / h))}`;
  }
  return s;
}

/**
 * Morph group m into group target, pairing children of the same shape (in order): pairs move
 * into place, the rest fade out or in. Like Manim's TransformMatchingTex.
 */
export function matchLerp(m         , target         , a        )          {
  if (!(m.kind === "group" && target.kind === "group")) return lerpMob(m, target, a);
  if (a >= 1) return target;
  const cm = m.children , ct = target.children ;
  const sigs = cm.map(glyphSig);
  const used = new Set        ();
  const pairs                         = ct.map(c => {               // target child j -> source child i
    const sj = glyphSig(c);
    const i = range(cm.length).find(i => !used.has(i) && sj === sigs[i]);
    if (i !== undefined) used.add(i);
    return i;
  });
  // children live in their group's frame: express source children in the target's frame
  const dp = g.sub(m.pos, target.pos);
  const inTarget = (c         )          => ({ ...c, pos: g.add(c.pos, dp)         });
  return {
    ...lerpFields(m, target, a),
    pos: target.pos,
    children: [
      ...pairs.map((i, j) => (i !== undefined ? lerpMob(inTarget(cm[i]), ct[j], a) : fade(ct[j], a))),
      ...range(cm.length).filter(i => !used.has(i)).map(i => fade(inTarget(cm[i]), 1 - a)),
    ],
  };
}

/**
 * Like transform, but parts that are the same shape in both (the = sign, an x^2) move to their
 * new place instead of morphing into something else (Manim's TransformMatchingTex).
 */
export function transformMatching(id    , target         )       {
  return anim((s, a) => updateMob(s, id, m => matchLerp(m, target, a)));
}

/**
 * Morph `fromId` into `target`, which then stays as `toId` (Manim's ReplacementTransform):
 * afterwards `fromId` is gone and `toId` is on screen.
 */
export function replacementTransform(fromId    , toId    , target         )       {
  return anim((s, a) => (a >= 1 ? putMob(dropMob(s, fromId), toId, target) : updateMob(s, fromId, m => lerpMob(m, target, a))));
}

/** Give one animation its own easing: withRate(shift("c", [2, 0]), "linear"). */
export const withRate = (an      , r      )       => ({ ...an, rate: r });

// ---------------------------------------------------------------
// Mobject animations
// ---------------------------------------------------------------
/**
 * Draw progressively (Manim's Create). Curves trace their outline, then fill; text types on;
 * surfaces fade in. Pass `m` to add it, or omit if already added.
 */
export function create(id    , m                 )       {
  return anim((s, a) => {
    const x = m ?? mob(s, id);
    return x ? putMob(s, id, { ...x, draw: a }) : s;
  });
}

/** Manim's Write. Same as `create`; reads better for text. */
export const write = (id    , m                 )       => create(id, m);

export function uncreate(id    )       {
  return anim((s, a) => (a >= 1 ? dropMob(s, id) : updateMob(s, id, m => ({ ...m, draw: 1 - a }))));
}

/** Fade in. Optional {shift: [dx, dy, dz]} slides it in from that offset. */
export function fadeIn(id    , m                 , { shift }                    = {})       {
  return anim((s, a) => {
    const base = m ?? mob(s, id);
    if (!base) return s;
    let x = fade(base, a);
    if (shift) x = { ...x, pos: g.lerpVec(g.sub(x.pos, g.v3(shift))        , x.pos, a) };
    return putMob(s, id, x);
  });
}

/** Fade out and remove. Optional {shift: [dx, dy]} slides it away while fading. */
export function fadeOut(id    , { shift }                    = {})       {
  return anim((s, a) => {
    if (a >= 1) return dropMob(s, id);
    return updateMob(s, id, m => {
      let x = fade(m, 1 - a);
      if (shift) x = { ...x, pos: g.add(x.pos, g.mul(g.v3(shift), a))         };
      return x;
    });
  });
}

/** Scale up from 0 (Manim's GrowFromCenter). */
export function growFromCenter(id    , m         )       {
  return anim((s, a) => putMob(s, id, { ...m, scale: m.scale * a }));
}

export function shift(id    , offset       )       {
  const d = g.v3(offset);
  return anim((s, a) => updateMob(s, id, m => ({ ...m, pos: g.add(m.pos, g.mul(d, a))         })));
}

export function moveTo(id    , target       )       {
  const p = g.v3(target);
  return anim((s, a) => updateMob(s, id, m => ({ ...m, pos: g.lerpVec(m.pos, p, a) })));
}

function rotateAbout([x, y, z]      , [cx, cy]       , angle        )       {
  const c = Math.cos(angle), sn = Math.sin(angle), dx = x - cx, dy = y - cy;
  return [cx + (c * dx - sn * dy), cy + sn * dx + c * dy, z];
}

/**
 * Rotate by `angle` radians. Default axis "z" (in the screen plane); {axis: "x"} or "y" to tip
 * it in 3D. {about: [x, y]} also swings the mobject around that point.
 */
export function rotate(id    , angle        , { axis = "z", about }                                            = {})       {
  const i = { x: 0, y: 1, z: 2 }[axis];
  return anim((s, a) => updateMob(s, id, m => {
    const rot = m.rot.slice()        ;
    rot[i] += angle * a;
    return { ...m, rot, ...(about ? { pos: rotateAbout(m.pos, about, angle * a) } : {}) };
  }));
}

/** World position at proportion p (0..1) along a curve mobject. */
export function pointAt({ points, closed, pos, scale, rot }         , p        )       {
  const path = closed ? [...points , points [0]] : points ;
  const f = Math.max(0, Math.min(1, p)) * (path.length - 1);
  const k = Math.min(Math.floor(f), path.length - 2);
  const [x, y, z] = g.lerpVec(path[k], path[k + 1], f - k);
  const [px, py, pz] = pos;
  const rz = rot[2], c = Math.cos(rz), sn = Math.sin(rz);
  return [px + scale * (c * x - sn * y), py + scale * (sn * x + c * y), pz + scale * z];
}

/** Move along a curve (Manim's MoveAlongPath). `path` is a mobject or the id of one. */
export function moveAlongPath(id    , path              )       {
  return anim((s, a) => {
    const p = typeof path === "string" ? mob(s, path) : path;
    return p ? updateMob(s, id, m => ({ ...m, pos: pointAt(p, a) })) : s;
  });
}

// --- values (Manim's ValueTracker) -----------------------------------------
/** A number you can animate and read, but that is not drawn. */
export function tracker(v        )          {
  return { kind: "value", value: v, pos: [0, 0, 0], rot: [0, 0, 0], scale: 1, opacity: 1, draw: 1, z: 0 };
}

export function setValue(id    , v        )       {
  return anim((s, a) => updateMob(s, id, m => ({ ...m, value: g.lerp(m.value ?? 0, v, a) })));
}

/** Read a tracker's value from a state. */
export const value = (state       , id    )                     => state.mobs[id]?.value;

/** Multiply the scale by k. */
export function scale(id    , k        )       {
  return anim((s, a) => updateMob(s, id, m => ({ ...m, scale: m.scale * g.lerp(1, k, a) })));
}

export function setColor(id    , color       )       {
  const c = toRgb(color);
  return anim((s, a) => updateMob(s, id, m => recolor(m, c, a)));
}

/** Change only the fill colour (and optionally {opacity}), like Manim's set_fill. */
export function setFill(id    , color       , { opacity }                       = {})       {
  const c = toRgb(color);
  return anim((s, a) => updateMob(s, id, m => ({
    ...m,
    fillColor: g.lerpVec(m.fillColor ?? [1, 1, 1], c, a),
    ...(opacity !== undefined ? { fillOpacity: g.lerp(m.fillOpacity ?? 0, opacity, a) } : {}),
  })));
}

/**
 * Morph mobject `id` into `target`: shape, colour, position, size. Like Manim's Transform,
 * `id` keeps its name and becomes the target.
 */
export function transform(id    , target         )       {
  return anim((s, a) => updateMob(s, id, m => lerpMob(m, target, a)));
}

/** Apply f([x, y, z]) to every point of a mobject (scene coordinates), recursively. */
export function mapPoints(m         , f                    )          {
  const p = m.pos;
  const tf = (pt      )       => g.sub(g.v3(f(g.add(pt, p)        )), p)        ;
  switch (m.kind) {
    case "curve": return { ...m, points: m.points .map(tf), ...(m.holes ? { holes: m.holes.map(h => h.map(tf)) } : {}) };
    case "surface": return { ...m, verts: m.verts .map(tf) };
    case "group": return { ...m, children: m.children .map(c => mapPoints({ ...c, pos: g.add(c.pos, p)         }, f)) };
    default: return m;
  }
}

/**
 * Bend a mobject through a point function (Manim's ApplyPointwiseFunction): every point p
 * moves to f(p). Lines have many points, so grids bend smoothly.
 */
export function applyFunction(id    , f                    )       {
  return anim((s, a) => updateMob(s, id, m => lerpMob(m, mapPoints(m, f), a)));
}

/**
 * Run animations one after another with overlap (Manim's LaggedStart): each starts when the
 * previous is `lagRatio` of the way through.
 */
export function laggedStart(anims        , { lagRatio = 0.05 }                        = {})       {
  const n = anims.length;
  const d = 1 / (1 + Math.max(0, n - 1) * lagRatio);
  return anim((s, a) => anims.reduce((s, { f, rate: r }, i) => f(s, rate.toFn(r)(rate.clamp01((a - i * lagRatio * d) / d))), s),
    { rate: "linear" });
}

/**
 * Animate child i of group `id` on its own: inPart("eq", 2, id => fadeOut(id)).
 * `make` gets a temporary id to build the animation with.
 */
export function inPart(id    , i        , make                   )       {
  const tmp = "clanim.anim/part";
  const an = make(tmp);
  const { f } = an;
  return {
    ...an,
    f: (s, a) => {
      const parent = s.mobs[id];
      const child = parent?.children?.[i];
      if (!child) return s;
      const s2 = f(putMob(s, tmp, child), a);
      const done = s2.mobs[tmp] ?? { ...child, opacity: 0 };
      const s3 = dropMob(s2, tmp);
      const p = s3.mobs[id];
      const children = p.children .slice();
      children[i] = done;
      return putMob(s3, id, { ...p, children });
    },
  };
}

/** Briefly enlarge and highlight (Manim's Indicate). */
export function indicate(id    , { color = "yellow", scaleBy = 1.2 }                                      = {})       {
  const c = toRgb(color);
  return anim((s, a) => {
    const b = rate.thereAndBack(a);
    return updateMob(s, id, m => recolor({ ...m, scale: m.scale * g.lerp(1, scaleBy, b) }, c, b));
  }, { rate: "linear" });
}

// ---------------------------------------------------------------
// Camera
// ---------------------------------------------------------------
const cameraOpts = (opts                 )                  =>
  opts.center ? { ...opts, center: g.v3(opts.center) } : opts;

/**
 * Animate the camera to {phi, theta, zoom, center, fov}. A projection ("ortho" or "persp")
 * switches immediately at the start.
 */
export function moveCamera(opts                 )       {
  const o = cameraOpts(opts);
  return anim((s, a) => {
    let c      = { ...s.camera, ...(o.projection ? { projection: o.projection } : {}) };
    for (const k of ["phi", "theta", "zoom", "fov", "center"]) {
      const v = (o       )[k];
      if (v !== undefined && v !== null) c = { ...c, [k]: Array.isArray(v) ? g.lerpVec(c[k], v, a) : g.lerp(c[k], v, a) };
    }
    return { ...s, camera: c };
  });
}

/** Spin the camera around the z axis by `angle` (Manim's ambient rotation). */
export function orbitCamera(angle        )       {
  return anim((s, a) => ({ ...s, camera: { ...s.camera, theta: s.camera.theta + angle * a } }), { rate: "linear" });
}

// ---------------------------------------------------------------
// Steps
// ---------------------------------------------------------------
const isAnim = (x         )            => isMap(x) && "f" in x;

                                                           

/**
 * Run animations in parallel. Optional first arg: {runTime: secs, rate}. A step-level rate
 * overrides each animation's own rate (like Manim).
 */
export function play(...args                                                         )       {
  const flat = args.flat().filter(Boolean)                       ;
  const [opts, anims] = flat.length && isMap(flat[0]) && !isAnim(flat[0])
    ? [flat[0]            , flat.slice(1)          ]
    : [{}            , flat          ];
  const step       = { dur: opts.runTime ?? 1, anims: anims.filter(Boolean) };
  if (opts.rate !== undefined) step.rate = opts.rate;
  return step;
}

export const wait = (secs = 1)       => ({ dur: secs, anims: [] });

const instant = (f                     )       => ({ dur: 0, anims: [anim(s => f(s))] });

/** Show a mobject instantly (Manim's self.add). */
export const add = (id    , m         )       => instant(s => putMob(s, id, m));

/** Remove a mobject instantly (Manim's self.remove). */
export const removeMob = (id    )       => instant(s => dropMob(s, id));

/** Set the camera instantly (Manim's set_camera_orientation). */
export const setCamera = (opts                 )       =>
  instant(s => ({ ...s, camera: { ...s.camera, ...cameraOpts(opts) } }));

const lightDefaults      = {
  pos: [-7, -9, 10], target: [0, 0, 0], intensity: 2.2, ambient: 0.9,
  spot: { pos: [0, 0, 8], target: [0, 0, 0], intensity: 0, angle: 0.35 },
};

function lightOpts(opts     )      {
  const o = { ...opts };
  if (o.pos) o.pos = g.v3(o.pos);
  if (o.target) o.target = g.v3(o.target);
  if (o.spot) {
    o.spot = { ...o.spot };
    if (o.spot.pos) o.spot.pos = g.v3(o.spot.pos);
    if (o.spot.target) o.spot.target = g.v3(o.spot.target);
  }
  return o;
}

function blend(from     , to     , a        , defaults     )      {
  const out = { ...(from ?? {}) };
  for (const [k, v] of Object.entries(to)) {
    const f = from?.[k] ?? defaults?.[k];
    out[k] = isMap(v) ? blend(f, v, a, defaults?.[k])
      : Array.isArray(v) ? g.lerpVec(f, v            , a)
      : typeof v === "number" ? g.lerp(f, v, a)
      : v;
  }
  return out;
}

/**
 * Set the lights instantly: setLight({pos: [0, 0, -3]}).
 *   pos, target   the main light shines from pos towards target (default [0, 0, 0])
 *   intensity     its brightness (default 2.2)
 *   ambient       light from everywhere (default 0.9)
 *   spot {pos, target, intensity, angle}   a spotlight (off until intensity > 0)
 */
export function setLight(opts                )       {
  const o = lightOpts(opts);
  return instant(s => {
    const l      = { ...s.light };
    for (const [k, v] of Object.entries(o)) l[k] = isMap(v) ? { ...(l[k] ?? {}), ...v } : v;
    return { ...s, light: l };
  });
}

/** Animate the lights to new values (any of setLight's options). */
export function moveLight(opts                )       {
  const o = lightOpts(opts);
  return anim((s, a) => ({ ...s, light: blend(s.light, o, a, lightDefaults) }));
}

/** Set the background colour instantly. */
export const setBackground = (color       )       => instant(s => ({ ...s, background: toRgb(color) }));

/**
 * Draw the path a mobject moves along from now on (Manim's TracedPath):
 * trace("path", "dot", {color: "yellow"}). Computed from the scene, so seeking still works.
 */
export const trace = (id    , target    , opts                      = {})       =>
  ({ dur: 0, anims: [], trace: [id, target, opts] });

/**
 * Mark the scene's format, "landscape" (default), "vertical" or "square": the player frames it
 * and export sizes the video to it. Build the layout for it too with useFormat("vertical").
 */
export const setFormat = (fmt        )       => ({ dur: 0, anims: [], format: fmt });

/** Stop drawing a traced path and remove it. */
export const untrace = (id    )       => ({ dur: 0, anims: [], untrace: id });

/**
 * Recompute mobject `id` every frame from the scene (Manim's always_redraw and updaters):
 * always("line", (state, t) => line(...)). `t` is the scene time. Return undefined to hide it.
 * Later `always` entries see earlier ones' results.
 */
export function always(id    , f          )       {
  return instant(s => ({ ...s, always: [...s.always.filter(([k]) => k !== id), [id, f]] }));
}

/** Stop recomputing `id`; it keeps its last state. */
export const stopAlways = (id    )       => ({ dur: 0, anims: [], stop: id });

// ---------------------------------------------------------------
// Scene: steps -> state at any time
// ---------------------------------------------------------------
function applyAlways(s       , t        )        {
  return s.always.reduce((s, [id, f]) => {
    if (id === cameraId) return { ...s, camera: f(s, t) };
    const m = f(s, t);
    return m ? putMob(s, id, m) : dropMob(s, id);
  }, s);
}

function applyStep(state       , { anims, rate: r }      , t        )        {
  return anims.reduce((s, an) => an.f(s, rate.toFn(r ?? an.rate)(t)), state);
}

/** State after a whole step. A stopAlways freezes its mobject at that time. */
function finishStep(s0       , step      , tEnd        )        {
  let s = applyStep(s0, step, 1);
  if (step.trace) s = { ...s, traces: [...s.traces, [...step.trace, tEnd]       ] };
  if (step.untrace !== undefined) {
    s = dropMob({ ...s, traces: s.traces.filter(([k]) => k !== step.untrace) }, step.untrace);
  }
  if (step.stop !== undefined) {
    const id = step.stop;
    s = applyAlways(s, tEnd);
    s = { ...s, always: s.always.filter(([k]) => k !== id) };
  }
  return s;
}

/**
 * Compile steps into a scene. Steps may be nested in arrays to any depth (e.g. from map);
 * null, undefined and false are ignored.
 */
export function scene(...stepsIn         )        {
  const steps = flattenMaps      (stepsIn);
  const starts = [0];
  for (const st of steps) starts.push(last(starts) + st.dur);
  const checkpoints = [emptyState];
  steps.forEach((st, i) => checkpoints.push(finishStep(last(checkpoints), st, starts[i + 1])));
  return {
    steps, starts, checkpoints, duration: last(starts),
    format: (steps.find(s => s.format)?.format ?? "landscape")          ,
    traceCache: new Map(),
  };
}

function stateAtRaw({ steps, starts, checkpoints, duration }       , t0        )        {
  const t = Math.max(0, Math.min(t0, duration));
  let i = -1;
  for (let k = 0; k < steps.length; k++) if (t < starts[k + 1]) { i = k; break; }
  if (i < 0) return applyAlways(last(checkpoints), t);
  const step = steps[i];
  return applyAlways(applyStep(checkpoints[i], step, (t - starts[i]) / step.dur), t);
}

const traceDt = 1 / 60;

/** Set by clanim/shapes (avoids an import cycle): points -> path mobject. */
export const pathMob                                                                       = { fn: null };

/** Traced paths: sample the target's position every 1/60 s (cached per scene). */
function applyTraces(sc       , s       , t        )        {
  return s.traces.reduce((s, [id, target, opts, t0]) => {
    const cache = sc.traceCache;
    const posAt = (k        )                   => {
      const key = `${target}|${k}`;
      if (cache.has(key)) return cache.get(key);
      const p = stateAtRaw(sc, k * traceDt).mobs[target]?.pos;
      cache.set(key, p);
      return p;
    };
    const k0 = Math.ceil(t0 / traceDt), k1 = Math.floor(t / traceDt);
    const pts         = [];
    for (let k = k0; k <= k1; k++) { const p = posAt(k); if (p) pts.push(p); }
    const now = s.mobs[target]?.pos;
    if (now) pts.push(now);
    return pts.length >= 2 && pathMob.fn ? putMob(s, id, pathMob.fn(pts, opts)) : s;
  }, s);
}

/** The scene state {mobs, camera, ...} at time t (seconds). */
export function stateAt(sc       , t        )        {
  const s = stateAtRaw(sc, t);
  return s.traces.length ? applyTraces(sc, s, Math.max(0, Math.min(t, sc.duration))) : s;
}
