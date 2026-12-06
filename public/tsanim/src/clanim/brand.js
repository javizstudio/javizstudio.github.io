/**
 * Channel branding: an intro and outro around a lesson, and a watermark.
 *
 *     brand(lesson, { intro: channelIntro, outro: channelOutro, watermark: "Hanzi with Tam" })
 *
 * `join` plays scenes one after another, clearing the screen between them.
 */
import * as a from "./anim.js";
import * as s from "./shapes.js";
import * as solids from "./solids.js";
import * as lay from "./layout.js";
                                                            
import { selectKeys } from "./util.js";

export const watermarkId = "clanim.brand/watermark";

/** A step that removes everything and resets the camera and light. */
export function clearScreen()       {
  return {
    dur: 0,
    anims: [a.anim((st) => ({ ...st, ...selectKeys(a.emptyState, ["mobs", "camera", "light", "always", "traces", "background"]) }))],
  };
}

/**
 * One scene from several, in order, the screen cleared between them. The first one's format
 * is kept. `undefined` scenes are skipped.
 */
export function join(...scenesIn                              )        {
  const scenes = scenesIn.filter((x)             => x !== null && x !== undefined);
  const steps        = [a.setFormat(scenes[0]?.format ?? "landscape")];
  scenes.forEach((sc, i) => {
    if (i > 0) steps.push(clearScreen());
    steps.push(sc.steps);
  });
  return a.scene(...steps);
}

                                                                               

/** Text (or a .png / .jpg logo) in the bottom-right corner, half transparent. */
export function watermarkMob(x        , { corner = "dr", opacity = 0.55, size = 26 }            = {})          {
  const m = /\.(png|jpe?g|webp)$/i.test(x)
    ? solids.image(x, { width: 1.6, height: 0.9 })
    : s.text(x, { fontSize: size, color: "white" });
  return { ...lay.toCorner(m, corner       , { buff: 0.25 }), opacity, z: 100, fixed: true };
}

/**
 * The scene with an intro before it, an outro after it and a watermark on top (each
 * optional): `{ intro: scene, outro: scene, watermark: "text or logo.png" }`.
 */
export function brand(sc       , opts                                                                                        = {})        {
  const { intro, outro, watermark } = opts;
  const wm = watermark && watermark.trim() !== "" ? a.add(watermarkId, watermarkMob(watermark, opts)) : undefined;
  const withWm = (part               ) => (part ? { ...part, steps: [...(wm ? [wm] : []), ...part.steps] } : undefined);
  return join(withWm(intro), withWm(sc), withWm(outro));
}
