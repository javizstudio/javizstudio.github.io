/** Pure geometry on plain [x, y, z] arrays. */
                                              
import { minBy, mod, range, sum } from "./util.js";

export const pi = Math.PI;
export const tau = 2 * pi;

/** Degrees -> radians, like Manim's `* DEGREES`. */
export const deg = (d        ) => d * (pi / 180);

/** Pad [x, y] to [x, y, 0]. */
export const v3 = (p                          )       => [p?.[0] ?? 0, p?.[1] ?? 0, p?.[2] ?? 0];

export const lerp = (a        , b        , t        ) => a + (b - a) * t;

export function lerpVec                    (u   , v          , t        )    {
  const n = Math.min(u.length, v.length);
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = u[i] + (v[i] - u[i]) * t;
  return out     ;
}

export function dist(a          , b          )         {
  const n = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < n; i++) { const d = b[i] - a[i]; s += d * d; }
  return Math.sqrt(s);
}

export const add = (a          , b          ) => a.map((x, i) => x + (b[i] ?? 0));
export const sub = (a          , b          ) => a.map((x, i) => x - (b[i] ?? 0));
export const mul = (a          , k        ) => a.map(x => x * k);

/**
 * n points along a path. closed = the path returns to its first point.
 * When the path has fewer corners than n, every original point is kept (so polygon corners
 * stay sharp) and the rest are spread along each segment by length. Every curve gets the
 * same n, so any curve can morph into any other.
 */
export function resample(pts        , closed         , n        )         {
  const path = closed ? [...pts, pts[0]] : pts.slice();
  const segs = path.length - 1;
  const slots = closed ? n : n - 1;                       // points to place before the end
  if (segs > slots || segs < 1) return resampleByLength(pts, closed, n);
  const lens = range(segs).map(k => dist(path[k], path[k + 1]));
  const total = sum(lens);
  const raw = lens.map(l => (total > 0 ? (slots - segs) * (l / total) : 0));   // extra points per segment
  const base = raw.map(Math.floor);
  const left = slots - segs - sum(base);
  // sort-by is stable: equal keys keep segment order
  const order = range(segs).map(k => [base[k] - raw[k], k]).sort((a, b) => a[0] - b[0]).slice(0, left).map(x => x[1]);
  const extra = base.slice();
  for (const k of order) extra[k]++;
  const out         = [];
  for (let k = 0; k < segs; k++) {
    const c = extra[k] + 1;
    for (let j = 0; j < c; j++) out.push(lerpVec(path[k], path[k + 1], j / c));
  }
  if (!closed) out.push(path[path.length - 1]);
  return out;
}

/** n points evenly spaced by arc length (corners may be cut). */
function resampleByLength(pts        , closed         , n        )         {
  const path = closed ? [...pts, pts[0]] : pts.slice();
  const lens = range(path.length - 1).map(k => dist(path[k], path[k + 1]));
  const cum = [0];
  for (const l of lens) cum.push(cum[cum.length - 1] + l);
  const total = cum[cum.length - 1];
  const steps = closed ? n : n - 1;
  const lastSeg = lens.length - 1;
  const out         = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const d = total * (i / steps);
    while (k < lastSeg && d > cum[k + 1]) k++;
    const len = lens[k];
    const u = len === 0 ? 0 : (d - cum[k]) / len;
    out.push(lerpVec(path[k], path[k + 1], u));
  }
  return out;
}

/** Points around a circle of radius r in the xy plane, starting at angle `start`. */
export function arcPoints(r        , start        , n        )         {
  return range(n).map(i => {
    const a = start + tau * (i / n);
    return [r * Math.cos(a), r * Math.sin(a), 0];
  });
}

/** Cyclically shift a closed point list by k. */
export function rotateSeq   (pts     , k        )      {
  const n = pts.length;
  const j = mod(k, n);
  return [...pts.slice(j), ...pts.slice(0, j)];
}

const alignCache = new WeakMap                                 ();

/**
 * Cyclic shift of `to` that best matches `from` point-for-point. Stops shapes twisting during
 * a morph. During a transform the same pair is asked every frame, so results are cached by
 * identity.
 */
export function bestAlignment(from        , to        )         {
  let inner = alignCache.get(from);
  if (!inner) { inner = new WeakMap(); alignCache.set(from, inner); }
  const hit = inner.get(to);
  if (hit) return hit;
  const n = Math.min(from.length, to.length);
  const cost = (k        ) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += dist(from[i], to[(i + k) % to.length]);
    return s;
  };
  const res = rotateSeq(to, minBy(range(0, to.length, 2), cost));
  inner.set(to, res);
  return res;
}
