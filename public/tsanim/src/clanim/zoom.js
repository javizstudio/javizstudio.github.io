/**
 * A zoomed inset (Manim's ZoomedScene): the scene inside `frame` is drawn again, magnified, in
 * the `display` rectangle. Both are [centerX, centerY, width, height] in scene units. Animate
 * it like any mobject: `transform` to a new zoomedView moves, resizes or pops the display out.
 */
import { base } from "./shapes.js";
                                          

                                             

/** A zoom mobject. Defaults: `frame: [0, 0, 1.8, 0.3]`, `display: [3.6, 2, 6, 1]`. */
export function zoomedView({ frame = [0, 0, 1.8, 0.3], display = [3.6, 2, 6, 1] }                                   = {})          {
  return { ...base, kind: "zoom", frame, display };
}

/** The display collapsed onto the frame (the start of Manim's pop-out animation). */
export function popOutFrom(zv         )          {
  return { ...zv, display: zv.frame };
}
