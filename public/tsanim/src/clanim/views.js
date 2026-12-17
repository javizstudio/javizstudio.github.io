/**
 * Several cameras at once: an overview plus a zoomed-in view, or a split screen.
 *
 *     cameraView("close", { display: screenRect("top-right"),
 *                           camera: { phi: deg(60), theta: deg(-30), zoom: 3, projection: "persp" },
 *                           label: "close-up" })
 *     follow("close", "ball")                 // keep the view's camera on a moving object
 *
 * A view is a mobject of kind "view": `display` [cx, cy, w, h] is where it appears on screen
 * (frame units, like Manim: 8 tall, origin in the middle), `camera` is a full camera like the
 * main one (phi, theta, zoom, center, projection, fov). `transform` to another view moves it,
 * resizes it or turns its camera.
 */
import * as anim from "./anim.js";
import { toRgb } from "./color.js";
import * as s from "./shapes.js";
import * as layout from "./layout.js";
                                                                    
import { merge } from "./util.js";

export const frameW = layout.frameWidth;
export const frameH = layout.frameHeight;

/** The id without any namespace, like Clojure's `name`. */
const nameOf = (id        ) => id.slice(id.lastIndexOf("/") + 1);

/**
 * [cx, cy, w, h] for a part of the screen: "left" "right" "top" "bottom" halves,
 * "top-left" "top-right" "bottom-left" "bottom-right" quarters (with a margin), or "full".
 */
export function screenRect(where        )                                   {
  const hw = frameW / 2, hh = frameH / 2, m = 0.25;
  switch (where) {
    case "full": return [0, 0, frameW, frameH];
    case "left": return [-(hw / 2), 0, hw, frameH];
    case "right": return [hw / 2, 0, hw, frameH];
    case "top": return [0, hh / 2, frameW, hh];
    case "bottom": return [0, -(hh / 2), frameW, hh];
    case "top-left": return [-(hw / 2), hh / 2, hw - m, hh - m];
    case "top-right": return [hw / 2, hh / 2, hw - m, hh - m];
    case "bottom-left": return [-(hw / 2), -(hh / 2), hw - m, hh - m];
    case "bottom-right": return [hw / 2, -(hh / 2), hw - m, hh - m];
    default: throw new Error(`screenRect: no case for ${JSON.stringify(where)}`);
  }
}

                           
                                             
                           
                     
                         
                 
 

/** The view mobject (see `cameraView` for options). */
export function view({ display, camera, background }           = {})          {
  return {
    ...s.base, kind: "view",
    display: display ?? screenRect("top-right"),
    camera: merge({}, anim.defaultCamera, camera),
    background: background ? toRgb(background) : undefined,
  };
}

/**
 * Steps that add a camera view with a border and an optional label.
 * Options: `display: [cx, cy, w, h]` (see `screenRect`), `camera: {...}`, `border` colour
 * (default "white", false for none), `label` text, `background` colour (default: the scene's).
 */
export function cameraView(id    , opts           = {})          {
  const { border = "white", label } = opts;
  const bid = `${nameOf(id)}/border`, lid = `${nameOf(id)}/label`;
  return [
    anim.add(id, view(opts)),
    border ? anim.always(bid, (st) => {
      const v = st.mobs[id];
      if (!v) return undefined;
      const [x, y, w, h] = v.display;
      return s.rectangle({ width: w, height: h, at: [x, y], color: border, strokeWidth: 3, fixed: true, opacity: v.opacity, z: 90 });
    }) : undefined,
    label ? anim.always(lid, (st) => {
      const v = st.mobs[id];
      if (!v) return undefined;
      const [x, y, w, h] = v.display;
      return s.text(label, {
        fontSize: 24, fixed: true, z: 91, opacity: v.opacity,
        at: [(x - w / 2) + 0.15 + 0.0075 * 24 * label.length, (y + h / 2) - 0.3],
      });
    }) : undefined,
  ];
}

/** Keep view `id`'s camera centred on mobject `target` every frame. Stop with `stopAlways(id)`. */
export function follow(id    , target    ) {
  return anim.always(id, (st) => {
    const v = st.mobs[id];
    if (!v) return undefined;
    const p = st.mobs[target]?.pos;
    return p ? { ...v, camera: { ...v.camera, center: p } } : v;
  });
}

/** Animate a view to new `display` and/or `camera` values (merged into its own). */
export function moveView(id    , { display, camera }                                                                           = {}) {
  return anim.anim((st, a) => {
    const v = st.mobs[id];
    if (!v) return st;
    let to = v;
    if (display) to = { ...to, display };
    if (camera) to = { ...to, camera: { ...to.camera, ...camera } };
    return { ...st, mobs: { ...st.mobs, [id]: anim.lerpMob(v, to, a) } };
  });
}
