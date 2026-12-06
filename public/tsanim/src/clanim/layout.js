/**
 * Placing mobjects relative to each other and to the frame (Manim's next_to, to_edge, arrange).
 * All functions return moved copies.
 */
import * as g from "./geom.js";
                                                                          
import { atom } from "./util.js";

export const frameHeight = 8;
export const frameWidth = 8 * (16 / 9);   // 16:9 frame, like Manim

/** Frame sizes in scene units: 16:9, 9:16 (phones, YouTube Shorts) and 1:1. */
export const formats                                   = {
  landscape: [frameWidth, 8], vertical: [8, frameWidth], square: [8, 8],
};

/** The format scenes are being built for (edges, titles); see useFormat. */
export const currentFormat = atom        ("landscape");

/** Build the next scenes for "landscape" (default), "vertical" or "square". */
export function useFormat(fmt        )       {
  if (!formats[fmt]) throw new Error(`unknown format ${fmt}; use "landscape", "vertical" or "square"`);
  currentFormat.reset(fmt);
}

/** [width, height] of the current format. */
export const frameSize = ()                   => formats[currentFormat.deref()];

export const directions                       = {
  up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0],
  ul: [-1, 1], ur: [1, 1], dl: [-1, -1], dr: [1, -1], center: [0, 0],
};

const dirVec = (d     )       => (typeof d === "string" ? directions[d] : [d[0], d[1]]);

// --- bounding boxes -------------------------------------------------------------
function textBox(m         )               {
  const src = m.kind === "code" ? m.code : m.text;
  const lines = (src ?? "").split("\n");
  const em = (m.fontSize ?? 48) * 0.0125;
  const pad = m.kind === "code" ? 0.6 * em : 0;
  const w = 0.6 * em * Math.max(1, ...lines.map(l => l.length)) + 2 * pad;
  const h = 1.3 * em * lines.length + 2 * pad;
  return [[-(w / 2), -(h / 2), 0], [w / 2, h / 2, 0]];
}

function localPoints(m         )         {
  switch (m.kind) {
    case "curve": return m.points ?? [];
    case "surface": return m.verts ?? [];
    case "text":
    case "code": {
      const [[x0, y0], [x1, y1]] = textBox(m);
      return [[x0, y0, 0], [x1, y1, 0], [x0, y1, 0], [x1, y0, 0]];
    }
    case "group": return (m.children ?? []).flatMap(worldPoints);
    default: return [];
  }
}

function toWorld({ pos, scale, rot }         , [x, y, z]      )       {
  const rz = rot[2], c = Math.cos(rz), s = Math.sin(rz);
  const [px, py, pz] = pos;
  return [px + scale * (c * x - s * y), py + scale * (s * x + c * y), pz + scale * z];
}

export const worldPoints = (m         )         => localPoints(m).map(p => toWorld(m, p));

/** [[x0, y0], [x1, y1]] of a mobject in scene coordinates. */
export function bbox(m         )               {
  const ps = worldPoints(m);
  if (ps.length === 0) { const [x, y] = m.pos; return [[x, y], [x, y]]; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ps) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [[x0, y0], [x1, y1]];
}

export const center = (m         )       => { const [[x0, y0], [x1, y1]] = bbox(m); return [(x0 + x1) / 2, (y0 + y1) / 2]; };
export const width = (m         )         => { const [[x0], [x1]] = bbox(m); return x1 - x0; };
export const height = (m         )         => { const [[, y0], [, y1]] = bbox(m); return y1 - y0; };

/** Point on the bounding box in direction d ("up" -> top centre, "ur" -> corner). */
export function edgePoint(m         , d     )       {
  const [[x0, y0], [x1, y1]] = bbox(m), [dx, dy] = dirVec(d);
  return [g.lerp(x0, x1, (dx + 1) / 2), g.lerp(y0, y1, (dy + 1) / 2)];
}

// --- moving ---------------------------------------------------------------------
/**
 * Child i of a group, placed in scene coordinates (so bbox, nextTo and surroundingRect work
 * on it). For tex parts and group members.
 */
export function part(m         , i        )          {
  const c = m.children [i], s = m.scale;
  return { ...c, pos: g.add(m.pos, g.mul(c.pos, s))        , scale: s * c.scale };
}

export const shifted = (m         , d       )          => ({ ...m, pos: g.add(m.pos, g.v3(d))         });

/** Move m so its bounding-box centre is at p (Manim's move_to). */
export function centeredAt(m         , p       )          {
  const c = center(m);
  return shifted(m, [p[0] - c[0], p[1] - c[1]]);
}

/**
 * Place m beside `target` (a mobject or a point) in direction d, `buff` apart, centred on the
 * other axis (Manim's next_to).
 */
export function nextTo(m         , target                 , d     , { buff = 0.25 }                    = {})          {
  const [dx, dy] = dirVec(d);
  const [tc, tw, th] = Array.isArray(target)
    ? [[target[0], target[1]]        , 0, 0]
    : [center(target), width(target), height(target)];
  const mw = width(m), mh = height(m);
  return centeredAt(m, [tc[0] + dx * (tw / 2 + buff + mw / 2), tc[1] + dy * (th / 2 + buff + mh / 2)]);
}

/** Push m to the frame edge in direction d, `buff` from it (Manim's to_edge). */
export function toEdge(m         , d     , { buff = 0.5 }                    = {})          {
  const [dx, dy] = dirVec(d), [cx, cy] = center(m);
  const [fw, fh] = frameSize();
  const hw = fw / 2 - buff - width(m) / 2;
  const hh = fh / 2 - buff - height(m) / 2;
  return centeredAt(m, [dx === 0 ? cx : dx * hw, dy === 0 ? cy : dy * hh]);
}

/** Push m to a frame corner ("ul", "ur", "dl", "dr"). */
export const toCorner = (m         , corner     , opts                    = {})          => toEdge(m, corner, opts);

/**
 * Lay mobjects out in a row/column in direction d (default "right"), `buff` apart, centred on
 * `at` (default the origin). Takes an array or a group.
 */
                                                                                                 
                                                                                             
export function arrange(ms                     , d      = "right", { buff = 0.25, at = [0, 0] }                                = {})      {
  if (!Array.isArray(ms)) return { ...ms, children: arrange(ms.children , d, { buff, at }) };
  const placed            = [];
  for (const m of ms) placed.push(placed.length === 0 ? m : nextTo(m, placed[placed.length - 1], d, { buff }));
  const all = placed.flatMap(worldPoints);
  const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const off = [at[0] - (Math.min(...xs) + Math.max(...xs)) / 2, at[1] - (Math.min(...ys) + Math.max(...ys)) / 2];
  return placed.map(m => shifted(m, off));
}

/** Line m up with `target` on one side: alignTo(m, target, "left"). */
export function alignTo(m         , target                 , d     )          {
  const [dx, dy] = dirVec(d);
  const [mx, my] = edgePoint(m, d);
  const [tx, ty] = Array.isArray(target) ? target : edgePoint(target, d);
  return shifted(m, [dx === 0 ? 0 : tx - mx, dy === 0 ? 0 : ty - my]);
}
