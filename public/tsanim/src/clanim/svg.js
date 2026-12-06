/**
 * Pure SVG geometry: path data and transforms -> point contours.
 * Used to turn MathJax output into curves, and usable for any SVG paths.
 */
import * as g from "./geom.js";
import { maxBy } from "./util.js";

                                                                      
                                  

// --- affine transforms [a b c d e f] (SVG matrix order) -----------------------
export const identityMatrix         = [1, 0, 0, 1, 0, 0];

/** m1 * m2 (apply m2 first). */
export function mul([a1, b1, c1, d1, e1, f1]        , [a2, b2, c2, d2, e2, f2]        )         {
  return [a1 * a2 + c1 * b2, b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2, b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1];
}

export function applyMatrix([a, b, c, d, e, f]        , [x, y]          )     {
  return [a * x + c * y + e, b * x + d * y + f];
}

const NUM = "-?\\d*\\.?\\d+(?:e[-+]?\\d+)?";
const nums = (s        )           => (s.match(new RegExp(NUM, "g")) ?? []).map(parseFloat);

/** SVG transform attribute -> matrix. Supports translate, scale, matrix, rotate. */
export function parseTransform(s                           )         {
  let m = identityMatrix;
  for (const [, op, args] of (s ?? "").matchAll(/(translate|scale|matrix|rotate)\s*\(([^)]*)\)/g)) {
    const [p, q, r, t, u, v] = nums(args);
    let next        ;
    switch (op) {
      case "translate": next = [1, 0, 0, 1, p, q ?? 0]; break;
      case "scale": next = [p, 0, 0, q ?? p, 0, 0]; break;
      case "matrix": next = [p, q, r, t, u, v]; break;
      case "rotate": {
        const a = g.deg(p), c = Math.cos(a), sn = Math.sin(a);
        next = [c, sn, -sn, c, 0, 0];
        break;
      }
      default: next = identityMatrix;
    }
    m = mul(m, next);
  }
  return m;
}

// --- path data ------------------------------------------------------------------
const curveSteps = 8;

function quad(p0          , p1          , p2          )       {
  const out       = [];
  for (let i = 1; i <= curveSteps; i++) {
    const t = i / curveSteps, u = 1 - t;
    out.push(p0.map((_, k) => u * u * p0[k] + 2 * u * t * p1[k] + t * t * p2[k])      );
  }
  return out;
}

function cubic(p0          , p1          , p2          , p3          )       {
  const out       = [];
  for (let i = 1; i <= curveSteps; i++) {
    const t = i / curveSteps, u = 1 - t;
    out.push(p0.map((_, k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k])      );
  }
  return out;
}

const argCount                         = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };

/**
 * Path data string -> array of subpaths, each an array of [x, y] points.
 * Handles M L H V C S Q T Z (absolute and relative); curves are flattened, arcs become lines.
 */
export function parsePath(d        )         {
  const tokens = d.match(new RegExp(`[MmLlHhVvCcSsQqTtZzAa]|${NUM}`, "g")) ?? [];
  let pos = 0;
  let cmd                = null;
  let cur     = [0, 0];
  let start     = [0, 0];
  let ctrl            = null;
  let sub       = [];
  let out         = [];
  const flush = () => (sub.length > 1 ? [...out, sub] : out);
  while (pos < tokens.length) {
    const t = tokens[pos];
    if (/^[A-Za-z]$/.test(t)) {
      pos++;
      if (t === "Z" || t === "z") {
        out = flush();
        cmd = t; cur = start; ctrl = null; sub = [];
      } else {
        cmd = t;
      }
      continue;
    }
    // numbers: consume the arguments for the current command
    const c0 = cmd          ;
    const rel = c0 === c0.toLowerCase();
    const c = c0.toUpperCase();
    const n = argCount[c];
    const args = tokens.slice(pos, pos + n).map(parseFloat);
    pos += n;
    const [cx, cy] = cur;
    const pt = (i        )     => (rel ? [cx + args[i], cy + args[i + 1]] : [args[i], args[i + 1]]);
    const refl = ()     => (ctrl ? [cur[0] * 2 - ctrl[0], cur[1] * 2 - ctrl[1]] : cur);
    switch (c) {
      case "M": {
        const p = pt(0);
        out = flush();
        cmd = rel ? "l" : "L"; cur = p; start = p; ctrl = null; sub = [p];
        break;
      }
      case "L": { const p = pt(0); cur = p; ctrl = null; sub = [...sub, p]; break; }
      case "H": { const p     = [rel ? cx + args[0] : args[0], cy]; cur = p; ctrl = null; sub = [...sub, p]; break; }
      case "V": { const p     = [cx, rel ? cy + args[0] : args[0]]; cur = p; ctrl = null; sub = [...sub, p]; break; }
      case "Q": { const c1 = pt(0), p = pt(2); sub = [...sub, ...quad(cur, c1, p)]; cur = p; ctrl = c1; break; }
      case "T": { const c1 = refl(), p = pt(0); sub = [...sub, ...quad(cur, c1, p)]; cur = p; ctrl = c1; break; }
      case "C": { const c1 = pt(0), c2 = pt(2), p = pt(4); sub = [...sub, ...cubic(cur, c1, c2, p)]; cur = p; ctrl = c2; break; }
      case "S": { const c1 = refl(), c2 = pt(0), p = pt(2); sub = [...sub, ...cubic(cur, c1, c2, p)]; cur = p; ctrl = c2; break; }
      case "A": {                                      // arcs: straight line
        const p     = rel ? [cx + args[5], cy + args[6]] : [args[5], args[6]];
        cur = p; ctrl = null; sub = [...sub, p];
        break;
      }
      default: throw new Error(`svg: bad path command ${cmd}`);
    }
  }
  return sub.length > 1 ? [...out, sub] : out;
}

// --- contours -> filled shapes with holes -------------------------------------
export function signedArea(pts      )         {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

/** Even-odd test: is point [x, y] inside the polygon? */
export function inside([x, y]    , pts      )          {
  let n = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    if ((y1 > y) !== (y2 > y) && x < x1 + ((x2 - x1) * (y - y1)) / (y2 - y1)) n++;
  }
  return n % 2 === 1;
}

                                                         

/**
 * Split one glyph's subpaths into outlines and the holes inside them.
 * Returns [{outline, holes: [...]}, ...]. Fonts wind holes the opposite way to outlines,
 * so orientation decides which is which.
 */
export function groupContours(subpaths        )            {
  const subs = subpaths.filter(p => p.length > 2);
  if (subs.length === 0) return [];
  const main = maxBy(subs, p => Math.abs(signedArea(p)));
  const sign = signedArea(main) > 0;
  const outer = subs.filter(p => sign === signedArea(p) > 0);
  const holes = subs.filter(p => sign !== signedArea(p) > 0);
  return outer.map(o => ({ outline: o, holes: holes.filter(h => inside(h[0], o)) }));
}
