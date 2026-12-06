/**
 * Boolean operations on shapes (Manim's Union, Intersection, Difference, Exclusion), using the
 * polygon-clipping library. Results are groups of filled pieces (with holes), centred on their
 * own middle so scale and moveTo work.
 */
// @ts-ignore: the package ships its own types, but not for every resolution mode
import polygonClipping from "polygon-clipping";
import * as g from "./geom.js";
import * as s from "./shapes.js";
import * as layout from "./layout.js";
                                          
import { merge } from "./util.js";

                               
                   

/** A mobject (curve, or group of curves) as polygon-clipping input. */
function toPoly(m         )         {
  const curves            = m.kind === "group"
    ? m.children .map(c => ({ ...c, pos: m.pos.map((v, i) => v + c.pos[i])        }))
    : [m];
  return curves.filter(c => c.closed).map(c => [
    layout.worldPoints(c).map(p => [p[0], p[1]]                    ),
    ...(c.holes ?? []).map(h => h.map(([x, y]) => [x + c.pos[0], y + c.pos[1]]                    )),
  ]);
}

function toGroup(result        , opts                     )          {
  const pts = result.flatMap(p => p[0]);
  let cx = 0, cy = 0;
  if (pts.length) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  }
  const local = (ring      ) => ring.slice(0, -1).map(([x, y]) => [x - cx, y - cy]);   // drop the repeated end
  return s.group(result.map(([outer, ...holes]) => ({
    ...s.polygon(local(outer), merge({ fillOpacity: 0.5 }, opts)),
    holes: holes.map(h => g.resample(local(h).map(g.v3), true, 64)),
  })), { at: [cx, cy] });
}

                                
/** The union of two shapes (Manim's Union). Options are the usual colour options. */
export const union = (a         , b         , opts       = {})          => toGroup(polygonClipping.union(toPoly(a)       , toPoly(b)       )       , opts);
/** The overlap of two shapes (Manim's Intersection). */
export const intersection = (a         , b         , opts       = {})          => toGroup(polygonClipping.intersection(toPoly(a)       , toPoly(b)       )       , opts);
/** `a` minus `b` (Manim's Difference). */
export const difference = (a         , b         , opts       = {})          => toGroup(polygonClipping.difference(toPoly(a)       , toPoly(b)       )       , opts);
/** What is in exactly one of the two shapes (Manim's Exclusion). */
export const exclusion = (a         , b         , opts       = {})          => toGroup(polygonClipping.xor(toPoly(a)       , toPoly(b)       )       , opts);
