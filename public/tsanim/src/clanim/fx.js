/**
 * Attention animations, like Manim's indication family: circumscribe, flash, wiggle, focusOn,
 * showPassingFlash, applyWave, spinIn, and succession. Temporary helper shapes (the flash
 * lines, the circumscribing box) live only while the animation runs.
 */
import * as g from "./geom.js";
import * as rate from "./rate.js";
import * as anim from "./anim.js";
import * as s from "./shapes.js";
import * as layout from "./layout.js";
import * as annotate from "./annotate.js";
                                                                  
import { keyOf } from "./util.js";

                                

const nameOf = (id        ) => id.slice(id.lastIndexOf("/") + 1);
const hashOf = (x         ) => keyOf(x);
const tmpId = (kind        , id            )     => `clanim.fx/${kind}-${typeof id === "string" ? nameOf(id) : hashOf(id)}`;

/** Show make(s, a) under a temporary id while 0 < a < 1. */
function withTemp(kind        , id            , make                                              )       {
  const tid = tmpId(kind, id);
  return anim.anim((st, a) => {
    if (a <= 0 || a >= 1) {
      if (!(tid in st.mobs)) return { ...st, mobs: st.mobs };
      const mobs = { ...st.mobs };
      delete mobs[tid];
      return { ...st, mobs };
    }
    const m = make(st, a);
    return m ? { ...st, mobs: { ...st.mobs, [tid]: m } } : st;
  }, { rate: "linear" });
}

/** The centre of a target given as a mobject id or a point. */
function centerOf(st       , target            )                               {
  if (typeof target === "string") {
    const m = st.mobs[target];
    return m ? layout.center(m) : undefined;
  }
  return [target[0], target[1]];
}

/** Draw a box (or `{ shape: "circle" }`) around a mobject, then fade it (Manim's Circumscribe). */
export function circumscribe(id    , { shape = "rect", color = "yellow", buff = 0.2 }                                                 = {})       {
  return withTemp("circ", id, (st, a) => {
    const m = st.mobs[id];
    if (!m) return undefined;
    let r         ;
    if (shape === "circle") {
      const [cx, cy] = layout.center(m);
      const rad = buff + Math.hypot(layout.width(m), layout.height(m)) / 2;
      r = s.circle({ radius: rad, at: [cx, cy], color });
    } else {
      r = annotate.surroundingRect(m, { buff, color });
    }
    const t = rate.smooth(a);
    return { ...r, draw: Math.min(1, 2 * t), opacity: 1 - Math.max(0, 2 * t - 1), z: 50 };
  });
}

/** Lines burst out from a point or a mobject's centre (Manim's Flash). */
export function flash(target            , { color = "yellow", lines = 12, radius = 0.4, length = 0.4 }                                                                    = {})       {
  return withTemp("flash", target, (st, a) => {
    const c = centerOf(st, target);
    if (!c) return undefined;
    const [cx, cy] = c;
    const t = rate.smooth(a);
    const r0 = radius + length * t;                          // the lines move out...
    const r1 = r0 + length * (1 - t);                        // ...and shrink to nothing
    const ls            = [];
    for (let i = 0; i < lines; i++) {
      const ang = g.tau * (i / lines), cs = Math.cos(ang), sn = Math.sin(ang);
      ls.push(s.line([cx + r0 * cs, cy + r0 * sn], [cx + r1 * cs, cy + r1 * sn], { color, strokeWidth: 3 }));
    }
    return s.group(ls, { z: 50 });
  });
}

/** A quick shake: tilt back and forth while swelling (Manim's Wiggle). */
export function wiggle(id    , { angle = 0.2, scaleBy = 1.1, n = 6 }                                                   = {})       {
  return anim.anim((st, a) => {
    const m = st.mobs[id];
    if (!m) return st;
    const tb = rate.thereAndBack(a);
    const rot                           = [m.rot[0], m.rot[1], m.rot[2] + angle * Math.sin(n * g.pi * a) * tb];
    return { ...st, mobs: { ...st.mobs, [id]: { ...m, rot, scale: m.scale * g.lerp(1, scaleBy, tb) } } };
  }, { rate: "linear" });
}

/** A dim spotlight shrinks onto a point or mobject (Manim's FocusOn). */
export function focusOn(target            , { color = "grey", opacity = 0.3 }                                    = {})       {
  return withTemp("focus", target, (st, a) => {
    const c = centerOf(st, target);
    if (!c) return undefined;
    const t = rate.smooth(a);
    return s.circle({
      radius: g.lerp(6, 0.2, t), at: [c[0], c[1]], color, strokeWidth: 0,
      fillOpacity: opacity * rate.thereAndBack(a), z: 49,
    });
  });
}

/**
 * A bright piece of a curve travels along it (Manim's ShowPassingFlash).
 * `width` is the piece's length as a fraction of the curve.
 */
export function showPassingFlash(id    , { color = "yellow", width = 0.2 }                                  = {})       {
  return withTemp("pass", id, (st, a) => {
    const m = st.mobs[id];
    if (!m || !m.points) return undefined;
    const pts = m.closed ? [...m.points, m.points[0]] : m.points;
    const n = pts.length - 1;
    const hi = a * (1 + width), lo = hi - width;
    const i0 = Math.floor(n * Math.max(0, lo)), i1 = Math.ceil(n * Math.min(1, hi));
    if (!(i1 > i0)) return undefined;
    return {
      ...s.path(pts.slice(i0, i1 + 1), { color, strokeWidth: 2 + (m.strokeWidth ?? 4) }),
      pos: m.pos, rot: m.rot, scale: m.scale, z: 50,
    };
  });
}

/** A wave passes through a mobject from left to right (Manim's ApplyWave). */
export function applyWave(id    , { amplitude = 0.25 }                         = {})       {
  return anim.anim((st, a) => {
    const m = st.mobs[id];
    if (!m) return st;
    const [[x0], [x1]] = layout.bbox(m);
    const w = Math.max(1e-6, x1 - x0);
    const f = ([x, y, z]          )        => {
      const u = (x - x0) / w - g.lerp(-0.5, 1.5, a);          // position relative to the wave
      return [x, y + amplitude * (Math.abs(u) < 0.5 ? Math.sin(g.pi * (u + 0.5)) : 0), z];
    };
    return { ...st, mobs: { ...st.mobs, [id]: anim.lerpMob(m, anim.mapPoints(m, f), 1) } };
  }, { rate: "linear" });
}

/** Grow in from nothing while spinning (Manim's SpinInFromNothing). */
export function spinIn(id    , m         , { angle = g.pi / 2 }                     = {})       {
  return anim.anim((st, a) => {
    const rot                           = [m.rot[0], m.rot[1], m.rot[2] + angle * (1 - a)];
    return { ...st, mobs: { ...st.mobs, [id]: { ...m, scale: m.scale * a, rot } } };
  });
}

/** Animations one after another, inside one `play` (Manim's Succession). */
export function succession(...anims        )       {
  return anim.laggedStart(anims, { lagRatio: 1 });
}
