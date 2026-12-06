/**
 * Simple pictures for early maths: number lines, fractions and bar charts.
 *
 *     numberLine({ x: [-5, 5] })                          // works with c2p, like axes
 *     fraction(3, 4, { style: "pie" })                    // 3 of 4 parts filled
 *     barChart([["A", 3], ["B", 5], ["C", 2]])            // transform it to new values
 */
import * as g from "./geom.js";
import { toRgb } from "./color.js";
import * as s from "./shapes.js";
                                          
import { dissoc, fail, merge, range } from "./util.js";

const numStr = (v        ) => (v === Math.round(v) ? String(Math.round(v)) : v.toFixed(1));

/**
 * A number line from x0 to x1 (`x: [-5, 5]`), `length` 10 units long, ticks every `step` (1)
 * with numbers (`numbers: false` hides them), arrows at both ends. c2p works on it (y = 0 is
 * the line), so dots and arrows can use its numbers.
 */
export function numberLine(opts                                                                                            = {})          {
  const { x = [-5, 5], length = 10, step = 1, numbers = true, color = "white" } = opts;
  const [x0, x1] = x;
  const ux = length / (x1 - x0), xc = (x0 + x1) / 2;
  const p = (v        )                   => [ux * (v - xc), 0];
  const w = { color, strokeWidth: 3 };
  const ticks = range(step * Math.ceil(x0 / step), x1 + 1e-9, step);
  const [ax] = p(x0), [bx] = p(x1);
  const tip = (px        , dir        ) =>
    s.polygon([[px + dir * 0.25, 0], [px, 0.12], [px, -0.12]], { color, fillOpacity: 1, strokeWidth: 1 });
  return {
    ...s.group([
      s.line([ax - 0.3, 0], [bx + 0.3, 0], w), tip(bx + 0.3, 1), tip(ax - 0.3, -1),
      ...ticks.map(i => s.line([p(i)[0], p(i)[1] - 0.15], [p(i)[0], p(i)[1] + 0.15], w)),
      ...(numbers ? ticks.map(i => s.text(numStr(i), { fontSize: 26, color, at: [p(i)[0], p(i)[1] - 0.5] })) : []),
    ], dissoc(opts, "color", "x")),
    axes: { x, y: [-1, 1], ux, uy: 1, xc, yc: 0 },
  };
}

/**
 * `n` of `d` equal parts filled: a pie (`style: "pie"`, `radius: 1.5`) or a bar
 * (`style: "bar"`, `width: 4`, `height: 1`). Options `color`, `at`.
 */
export function fraction(n        , d        , opts                                                                                            = {})          {
  const { style = "pie", radius = 1.5, width = 4, height = 1, color = "blue" } = opts;
  if (!(d > 0 && 0 <= n && n <= d)) fail(`a fraction needs 0 <= ${n} <= ${d}`);
  const part = (i        ) => ({ color, stroke: toRgb("white"), strokeWidth: 3, fillOpacity: i < n ? 0.85 : 0 });
  const parts = style === "bar"
    ? range(d).map(i => {
      const w = width / d, x = w * (i + 0.5) - width / 2;
      return s.rectangle({ width: w, height, at: [x, 0], ...part(i) });
    })
    : range(d).map(i => {
      const a0 = g.pi / 2 + -(g.tau * (i / d)), a1 = a0 - g.tau / d;
      const arc = range(33).map(k => { const t = g.lerp(a0, a1, k / 32); return [radius * Math.cos(t), radius * Math.sin(t)]; });
      return d === 1 ? s.circle({ radius, ...part(i) }) : s.polygon([[0, 0], ...arc], part(i));
    });
  return s.group(parts, dissoc(opts, "color", "radius", "width", "height", "style"));
}

const barColors = ["blue", "yellow", "green", "red", "purple", "orange", "teal", "pink"];

/**
 * Bars for [[label, value], ...], `height` 4 for the biggest, `width` 8 in all, values shown
 * above. Transform one bar chart into another with the same labels to animate new values.
 * Options `color` (one colour), `max` (the value at full height), `at`.
 */
export function barChart(items                 , opts                                                                  = {})          {
  const { height = 4, width = 8, color, max: full } = opts;
  const n = items.length;
  const top = full ?? Math.max(1e-9, ...items.map(it => it[1]));
  const slot = width / n, bw = 0.65 * slot;
  const x = (i        ) => slot * (i + 0.5) - width / 2;
  const y0 = -(height / 2);
  const h = (v        ) => Math.max(0.001, height * (v / top));
  return s.group([
    ...items.map(([, v], i) => s.rectangle({
      width: bw, height: h(v), at: [x(i), y0 + h(v) / 2],
      color: color ?? barColors[i % barColors.length], fillOpacity: 0.8,
    })),
    ...items.map(([label], i) => s.text(String(label), { fontSize: 28, at: [x(i), y0 - 0.4] })),
    ...items.map(([, v], i) => s.text(numStr(v), { fontSize: 26, color: "grey", at: [x(i), y0 + h(v) + 0.35] })),
  ], dissoc(opts, "color", "height", "width", "max"));
}
