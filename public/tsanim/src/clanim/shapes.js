/**
 * Mobjects (Manim's "mathematical objects") as plain objects.
 *
 * Every mobject has
 *   kind     "curve" | "surface" | "text" | "code" | "group"
 *   pos [x, y, z], rot [rx, ry, rz], scale, opacity 0..1, z (draw order)
 *   draw     0..1, how much is drawn (Create / Write)
 *   fixed    true = stays on screen while the camera moves (titles)
 *
 * A curve also has
 *   points [[x, y, z], ...]   always nPoints long, so curves can morph
 *   closed                    closed outlines can be filled
 *   strokeColor [r, g, b], strokeWidth 4, fillColor [r, g, b], fillOpacity 0
 *
 * Constructors take an options object:
 *   circle({radius: 2, color: "blue", fillOpacity: 0.5, at: [-3, 0]})
 * Common options: color stroke fill fillOpacity strokeWidth at rot scale opacity z fixed
 */
import * as g from "./geom.js";
import { toRgb } from "./color.js";
import { pathMob } from "./anim.js";
                                                              
import { dissoc, range, selectKeys } from "./util.js";

export const nPoints = 128;

export const base = { opacity: 1, draw: 1, pos: [0, 0, 0]        , rot: [0, 0, 0]        , scale: 1, z: 0 };

                                                                                                                              
                                                                                                                      
                                                                                      

/** Apply the common placement options. */
export function place                   (m   , { at, rot, scale, opacity, z, fixed }            = {})    {
  const out      = { ...m };
  if (at) out.pos = g.v3(at);
  if (rot !== undefined && rot !== null) out.rot = typeof rot === "number" ? [0, 0, rot] : g.v3(rot);
  if (scale !== undefined) out.scale = scale;
  if (opacity !== undefined) out.opacity = opacity;
  if (z !== undefined) out.z = z;
  if (fixed) out.fixed = true;
  return out;
}

/** Apply color (stroke and fill), stroke, fill, fillOpacity, strokeWidth. */
export function colorize                   (m   , { color, stroke, fill, fillOpacity, strokeWidth }            = {})    {
  const out      = { ...m };
  if (color) { out.strokeColor = toRgb(color); out.fillColor = toRgb(color); }
  if (stroke) out.strokeColor = toRgb(stroke);
  if (fill) out.fillColor = toRgb(fill);
  if (fillOpacity !== undefined) out.fillOpacity = fillOpacity;
  if (strokeWidth !== undefined) out.strokeWidth = strokeWidth;
  return out;
}

/** Open paths (graphs, curves) get more points so long curves stay smooth. */
export const pathPoints = 400;

/** Build a curve mobject from raw points (2D or 3D). Option detail sets the point count. */
export function mobject(rawPoints         , closed         , opts            = {})          {
  const m          = {
    ...base, kind: "curve", closed,
    points: g.resample(rawPoints.map(g.v3), closed, opts.detail ?? nPoints),
    strokeColor: toRgb("white"), strokeWidth: 4, fillColor: toRgb("white"), fillOpacity: 0,
  };
  return place(colorize(m, opts), opts);
}

// ---------------------------------------------------------------
// 2D shapes (in the xy plane, but can be moved/rotated in 3D)
// ---------------------------------------------------------------
/** A circle, radius 1, centred on `at`. */
export function circle(opts                                  = {})          {
  return mobject(g.arcPoints(opts.radius ?? 1, 0, nPoints), true, { color: "red", ...opts });
}

/** An ellipse `width` 2 by `height` 1. */
export function ellipse(opts                                                  = {})          {
  const { width = 2, height = 1 } = opts;
  return mobject(g.arcPoints(1, 0, nPoints).map(([x, y, z]) => [x * (width / 2), y * (height / 2), z]),
    true, { color: "white", ...dissoc(opts, "width", "height") });
}

/** Closed polygon through the given corners. */
export const polygon = (corners         , opts            = {})          => mobject(corners, true, { color: "blue", ...opts });

/** A regular polygon with n corners (one at the top), radius 1 to the corners. */
export function regularPolygon(n        , opts                                  = {})          {
  return polygon(g.arcPoints(opts.radius ?? 1, g.pi / 2, n), opts);
}

/** An equilateral triangle pointing up, radius 1 to its corners. */
export const triangle = (opts                                  = {})          => regularPolygon(3, { color: "yellow", ...opts });

/** A rectangle `width` 4 by `height` 2, centred on `at`. */
export function rectangle(opts                                                  = {})          {
  const w = (opts.width ?? 4) / 2, h = (opts.height ?? 2) / 2;
  return polygon([[w, h], [-w, h], [-w, -h], [w, -h]], { color: "white", ...opts });
}

/** A square with sides `side` 2 long. */
export function square(opts                                = {})          {
  const side = opts.side ?? 2;
  return rectangle({ width: side, height: side, ...opts });
}

/** A star with n points (5), `outer` radius 1 to the points and `inner` 0.4 to the dips. */
export function star(opts                                                             = {})          {
  const { n = 5, outer = 1, inner = 0.4 } = opts;
  const pts = range(2 * n).map(i => {
    const r = i % 2 === 0 ? outer : inner;
    const a = g.pi / 2 + g.tau * (i / (2 * n));
    return [r * Math.cos(a), r * Math.sin(a)];
  });
  return polygon(pts, { color: "gold", ...opts });
}

/** A heart, `size` 2 wide (x = 16 sin^3 t, y = 13 cos t - 5 cos 2t - 2 cos 3t - cos 4t). */
export function heart(opts                                = {})          {
  const k = (opts.size ?? 2) / 32;
  return mobject(range(nPoints).map(i => {
    const t = g.tau * (i / nPoints);
    return [k * 16 * Math.pow(Math.sin(t), 3),
      k * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5)];
  }), true, { color: "red", ...dissoc(opts, "size") });
}

/** A small filled circle, radius 0.08: for points. */
export const dot = (opts                                  = {})          =>
  circle({ radius: 0.08, color: "white", fillOpacity: 1, ...opts });

// ---------------------------------------------------------------
// Open paths (2D or 3D)
// ---------------------------------------------------------------
/** A straight line from one point to another: line([0, 0], [3, 2]). */
export const line = (from       , to       , opts            = {})          => mobject([from, to], false, { color: "white", ...opts });

/** A dashed line (Manim's DashedLine): `dash` length 0.1, `gap` 0.08. */
export function dashedLine(from       , to       , opts                                              = {})          {
  const { dash = 0.1, gap = 0.08 } = opts;
  const a = g.v3(from), b = g.v3(to), len = g.dist(a, b);
  const n = Math.max(1, Math.floor((len + gap) / (dash + gap)));
  return group(range(n).map(i => {
    const t0 = (i * (dash + gap)) / len, t1 = Math.min(1, (i * (dash + gap) + dash) / len);
    return line(g.lerpVec(a, b, t0), g.lerpVec(a, b, t1), { color: "white", ...dissoc(opts, "dash", "gap") });
  }));
}

/** Open path through the given points. */
export const path = (pts         , opts            = {})          =>
  mobject(pts, false, { color: "white", detail: pathPoints, ...opts });

/** Plot y = f(x) for x in [x0, x1]. */
export function graph(f                       , x0        , x1        , opts            = {})          {
  return path(range(600).map(i => { const x = g.lerp(x0, x1, i / 599); return [x, f(x)]; }), { color: "blue", ...opts });
}

/** Circular arc (Manim's Arc): radius 1, start angle 0, angle (the sweep, default tau/4). */
export function arc(opts                                                                  = {})          {
  const { radius = 1, start = 0, angle = g.tau / 4 } = opts;
  return path(range(129).map(i => {
    const a = start + angle * (i / 128);
    return [radius * Math.cos(a), radius * Math.sin(a)];
  }), { color: "white", ...dissoc(opts, "radius", "start", "angle") });
}

/** Curve through f(t) for t in [t0, t1]. f returns [x, y] or [x, y, z]. */
export function parametricCurve(f                      , t0        , t1        , opts            = {})          {
  return path(range(600).map(i => f(g.lerp(t0, t1, i / 599))), { color: "blue", ...opts });
}

// ---------------------------------------------------------------
// Text and groups
// ---------------------------------------------------------------
/** Plain text. Use `write` to type it on. \n makes a new line. */
export function text(s        , opts                                                   = {})          {
  const m          = {
    ...base, kind: "text", text: s, fontSize: opts.fontSize ?? 48, font: opts.font ?? "sans-serif",
    strokeColor: toRgb("white"), fillColor: toRgb("white"),
  };
  return place(colorize(m, opts), opts);
}

/**
 * A syntax-highlighted code block on a dark panel. Use `write` to type it on.
 * language "clojure" (default), "python", "kotlin", "java" or "javascript".
 */
export function code(src        , opts                                                       = {})          {
  const m          = {
    ...base, kind: "code", code: src, language: opts.language ?? "clojure", fontSize: opts.fontSize ?? 28,
    strokeColor: toRgb("white"), fillColor: toRgb("white"),
  };
  return place(m, opts);
}

function recolorAll(m         , opts           )          {
  return m.kind === "group" ? { ...m, children: m.children .map(c => recolorAll(c, opts)) } : colorize(m, opts);
}

/**
 * Treat several mobjects as one (Manim's VGroup). Animations on the group move, fade, colour
 * or create all children together.
 */
export function group(children                   , opts            = {})          {
  const m          = { ...base, kind: "group", children: [...children] };
  return place(recolorAll(m, selectKeys(opts, ["color", "stroke", "fill"])), opts);
}

/** Axes options. `z` is the 3D axis range here, not the draw order. */
                                                                   
                   
                                                                   
                                                                             
                                                                       
 

/**
 * Coordinate axes with ticks, centred on the origin like Manim's Axes.
 * x [-6, 6], y [-3.5, 3.5] ranges; z [-3, 3] for 3D. xLength / yLength set the drawn size
 * (default 1 unit per step); step [1, 1] tick spacing; numbers labels the ticks.
 * Use `plotOn` and `c2p` to draw in its coordinates.
 */
export function axes(opts           = {})          {
  const { x = [-6, 6], y = [-3.5, 3.5], z, color = "grey", tick = 0.1, xLength, yLength, step = [1, 1], numbers } = opts;
  const [x0, x1] = x, [y0, y1] = y, [sx, sy] = step;
  const ux = xLength ? xLength / (x1 - x0) : 1;
  const uy = yLength ? yLength / (y1 - y0) : 1;
  const spec = { x, y, ux, uy, xc: xLength ? (x0 + x1) / 2 : 0, yc: yLength ? (y0 + y1) / 2 : 0 };
  const p = ([cx, cy, cz]          )       => [ux * (cx - spec.xc), uy * (cy - spec.yc), cz ?? 0];
  const w = { color, strokeWidth: 2 };
  const ticks = (lo        , hi        , st        ) => {
    const out           = [];
    for (let i = st * Math.ceil(lo / st); i < hi + 1e-9; i += st) if (Math.abs(i) > 1e-9) out.push(i);
    return out;
  };
  const num = (v        ) => (v === Math.round(v) ? String(Math.round(v)) : v.toFixed(1));
  const lines            = [
    line(p([x0, 0]), p([x1, 0]), w),
    line(p([0, y0]), p([0, y1]), w),
    ...(z ? [line([0, 0, z[0]], [0, 0, z[1]], w)] : []),
    ...ticks(x0, x1, sx).map(i => line(p([i, -(tick / uy)]), p([i, tick / uy]), w)),
    ...ticks(y0, y1, sy).map(i => line(p([-(tick / ux), i]), p([tick / ux, i]), w)),
    ...(z ? ticks(z[0], z[1], 1).map(i => line([-tick, 0, i], [tick, 0, i], w)) : []),
  ];
  if (numbers) {                                       // true, or {x: step, y: step}
    const nx = typeof numbers === "object" ? numbers.x : sx;    // a step, or a list [2, 3]
    const ny = typeof numbers === "object" ? numbers.y : sy;
    const at = (n                   , lo        , hi        ) => (Array.isArray(n) ? n : ticks(lo, hi, n));
    if (nx) for (const i of at(nx, x0, x1)) lines.push(text(num(i), { fontSize: 20, at: g.add(p([i, 0]), [0, -0.35, 0]) }));
    if (ny) for (const i of at(ny, y0, y1)) lines.push(text(num(i), { fontSize: 20, at: g.add(p([0, i]), [-0.4, 0, 0]) }));
  }
  return { ...group(lines, dissoc(opts, "color", "z")             ), axes: spec };
}

/** Coordinates [x, y] on axes `ax` -> scene point (Manim's coords_to_point). */
export function c2p(ax         , [x, y, z]          )       {
  const { ux, uy, xc, yc } = ax.axes;
  const [px, py, pz] = ax.pos;
  return [px + ux * (x - xc), py + uy * (y - yc), pz + (z ?? 0)];
}

/** Plot y = f(x) in the coordinates of axes `ax` (Manim's axes.plot). xRange defaults to the whole axis. */
export function plotOn(ax         , f                       , opts                                            = {})          {
  const [x0, x1] = opts.xRange ?? ax.axes.x;
  return path(range(600).map(i => { const x = g.lerp(x0, x1, i / 599); return c2p(ax, [x, f(x)]); }),
    { color: "blue", ...dissoc(opts, "xRange") });
}

// traced paths are drawn as paths (see anim.trace)
pathMob.fn = (pts, opts) => path(pts, opts);
