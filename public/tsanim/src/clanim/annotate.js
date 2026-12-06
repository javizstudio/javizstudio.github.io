/** Arrows, vectors, number planes, braces and highlight boxes. */
import * as g from "./geom.js";
import * as s from "./shapes.js";
import * as layout from "./layout.js";
                                                 
import { dissoc, merge, range } from "./util.js";

                                
                           

                                                
let texFn               = null;

/** clanim's tex module registers itself here, so annotate does not load MathJax. */
export function setTexFn(f       )       { texFn = f; }
const resolveTex = ()        => texFn ?? ((str, opts) => s.text(str, opts));

const unit = ([x, y]          )     => { const l = Math.hypot(x, y); return l === 0 ? [1, 0] : [x / l, y / l]; };
const add = (a          , b          )     => [a[0] + b[0], a[1] + b[1]];
const mul = (v          , k        )     => [k * v[0], k * v[1]];

function tipAt(end    , u    , size        , opts      )          {
  const n     = [-u[1], u[0]];
  const base = add(end, mul(u, -size));
  return s.polygon([end, add(base, mul(n, 0.5 * size)), add(base, mul(n, -0.5 * size))],
    merge({ fillOpacity: 1, strokeWidth: 1 }, opts));
}

                                                                                                

/**
 * Arrow from `from` to `to` (Manim's Arrow). Options: `tip: 0.3` (tip length), `buff: 0`
 * (gap at both ends), `double: true` for a tip at each end, plus colours. The result has
 * `arrow: { start, end }`.
 */
export function arrow(from       , to       , opts            = {})          {
  const { tip = 0.3, buff = 0, double, color = "white", strokeWidth = 4 } = opts;
  const f     = [from[0], from[1]], t     = [to[0], to[1]];
  const u = unit([t[0] - f[0], t[1] - f[1]]);
  const start = add(f, mul(u, buff));
  const end = add(t, mul(u, -buff));
  const len = g.dist(start, end);
  const size = Math.min(tip, 0.5 * len);
  const style = { color, strokeWidth };
  const shaft = s.line(double ? add(start, mul(u, 0.9 * size)) : start, add(end, mul(u, -0.9 * size)), style);
  const parts = [shaft, tipAt(end, u, size, { color })];
  if (double) parts.push(tipAt(start, mul(u, -1), size, { color }));
  return { ...s.group(parts, dissoc(opts, "tip", "buff", "double", "color", "strokeWidth")), arrow: { start, end } };
}

/** An arrow with a tip at each end. */
export const doubleArrow = (from       , to       , opts            = {})          => arrow(from, to, { ...opts, double: true });

/** Arrow from the origin to `to` (Manim's Vector). */
export const vectorArrow = (to       , opts            = {})          => arrow([0, 0], to, merge({ color: "yellow" }, opts));

/** Background grid with axes (Manim's NumberPlane). Options `x: [-8, 8]`, `y: [-5, 5]`, `color`. */
export function numberPlane(opts                                                               = {})          {
  const { x = [-8, 8], y = [-5, 5], color = "#29ABCA" } = opts;
  const [x0, x1] = x, [y0, y1] = y;
  const grid = { color, strokeWidth: 2, opacity: 0.6 };
  const axis = { color: "white", strokeWidth: 2 };
  return s.group([
    ...range(Math.ceil(x0), Math.floor(x1) + 1).filter(i => i !== 0).map(i => s.line([i, y0], [i, y1], grid)),
    ...range(Math.ceil(y0), Math.floor(y1) + 1).filter(j => j !== 0).map(j => s.line([x0, j], [x1, j], grid)),
    s.line([x0, 0], [x1, 0], axis), s.line([0, y0], [0, y1], axis),
  ], dissoc(opts, "x", "y", "color"));
}

/**
 * Labels at the ends of the axes (Manim's get_axis_labels). Labels are mobjects or strings
 * (rendered as LaTeX). Returns a group.
 */
export function axisLabels(ax         , xLabel                   = "x", yLabel                   = "y")          {
  const { x, y } = ax.axes;
  const toM = (l                  ) => (typeof l === "string" ? resolveTex()(l, { fontSize: 36 }) : l);
  return s.group([
    layout.nextTo(toM(xLabel), s.c2p(ax, [x[1], 0]), "ur", { buff: 0.15 }),
    layout.nextTo(toM(yLabel), s.c2p(ax, [0, y[1]]), "ur", { buff: 0.15 }),
  ]);
}

/** Dashed line from the x axis up to the graph of f at x (Manim's get_vertical_line). `dashed: false` for solid. */
export function verticalLine(ax         , x        , f                       , opts                                     = {})          {
  const { dashed = true } = opts;
  return (dashed ? s.dashedLine : s.line)(s.c2p(ax, [x, 0]), s.c2p(ax, [x, f(x)]), merge({ color: "yellow" }, dissoc(opts, "dashed")));
}

/**
 * Riemann rectangles under f on axes `ax` (Manim's get_riemann_rectangles).
 * Options: `xRange: [a, b]`, `dx: 0.1`, `color`, `fillOpacity`.
 */
export function riemannRects(ax         , f                       , opts                                                           = {})          {
  const { xRange, dx = 0.1 } = opts;
  const [a, b] = xRange ?? ax.axes.x;
  return s.group(range(a, b - 1e-9, dx).map(x => {
    const [x0, y0] = s.c2p(ax, [x, 0]), [x1, y1] = s.c2p(ax, [x + dx, f(x)]);
    return s.polygon([[x0, y0], [x1, y0], [x1, y1], [x0, y1]],
      merge({ color: "blue", fillOpacity: 0.5, strokeWidth: 1 }, dissoc(opts, "xRange", "dx")));
  }));
}

/** Shaded area under f between x = a and b, or between f and `boundedBy` (Manim's get_area). */
export function area(ax         , f                       , [a, b]                  , opts                                                      = {})          {
  const { boundedBy } = opts;
  const xs = range(101).map(i => g.lerp(a, b, i / 100));
  const top = xs.map(x => s.c2p(ax, [x, f(x)]));
  const bot = xs.slice().reverse().map(x => s.c2p(ax, [x, boundedBy ? boundedBy(x) : 0]));
  return s.polygon([...top, ...bot], merge({ color: "grey", fillOpacity: 0.5, strokeWidth: 0 }, dissoc(opts, "boundedBy")));
}

/** A rectangle around a mobject (Manim's SurroundingRectangle). `buff` defaults to 0.2. */
export function surroundingRect(m         , opts                                  = {})          {
  const { buff = 0.2 } = opts;
  const [[x0, y0], [x1, y1]] = layout.bbox(m);
  return s.rectangle(merge({
    width: (x1 - x0) + 2 * buff, height: (y1 - y0) + 2 * buff,
    at: [(x0 + x1) / 2, (y0 + y1) / 2], color: "yellow",
  }, dissoc(opts, "buff")));
}

/**
 * A curly brace from p to q, its tip pointing to the left of the direction p -> q
 * (counter-clockwise). Remembers its tip for `braceLabel` in `brace: { tip, normal }`.
 */
export function braceBetween(p       , q       , opts                                  = {})          {
  const { buff = 0.2 } = opts;
  const p2     = [p[0], p[1]], q2     = [q[0], q[1]];
  const d     = [q2[0] - p2[0], q2[1] - p2[1]];
  const len = Math.hypot(d[0], d[1]);
  const u = unit(d), n     = [-u[1], u[0]];
  const r = Math.min(0.15, len / 8);
  const arc = (cx        , cy        , a0        , a1        )       =>
    range(9).map(i => { const a = g.lerp(a0, a1, i / 8); return [cx + r * Math.cos(a), cy + r * Math.sin(a)]      ; });
  const h = len / 2;
  const half = [...arc(r, 0, g.pi, g.pi / 2), ...arc(h - r, 2 * r, -(g.pi / 2), 0)];
  const local = [...half, ...half.map(([x, y]) => [len - x, y]      ).reverse()];
  const origin = add(p2, mul(n, buff));
  const world = local.map(([x, y]) => add(origin, add(mul(u, x), mul(n, y))));
  return {
    ...s.path(world, merge({ color: "white", strokeWidth: 3 }, dissoc(opts, "buff"))),
    brace: { tip: add(origin, add(mul(u, h), mul(n, 2 * r))), normal: n },
  };
}

/**
 * A brace along one side of a mobject's bounding box: "down" (default), "up", "left" or
 * "right" (Manim's Brace).
 */
export function brace(m         , side                                            = "down", opts                                  = {})          {
  const [[x0, y0], [x1, y1]] = layout.bbox(m);
  const ends                           = {
    down: [[x1, y0], [x0, y0]],
    up: [[x0, y1], [x1, y1]],
    left: [[x0, y0], [x0, y1]],
    right: [[x1, y1], [x1, y0]],
  };
  const [p, q] = ends[side];
  return braceBetween(p, q, opts);
}

/** Put a label (a mobject or a string, turned into text) at a brace's tip. */
export function braceLabel(b         , label                  , opts                                  = {})          {
  const { buff = 0.2 } = opts;
  const m = typeof label === "string" ? s.text(label, merge({ fontSize: 32 }, dissoc(opts, "buff"))) : label;
  const { tip, normal } = b.brace;
  const [nx, ny] = normal;
  const half = Math.abs(nx) * (layout.width(m) / 2) + Math.abs(ny) * (layout.height(m) / 2);
  return layout.centeredAt(m, add(tip, mul(normal, buff + half)));
}
