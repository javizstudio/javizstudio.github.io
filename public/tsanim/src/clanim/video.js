/**
 * Video editing: put video clips, text, images and sounds on a timeline.
 *
 *     defscene("my-edit",
 *       edit({ format: "landscape" },
 *         clip("intro.mp4", { from: 2, to: 8 }),               // seconds 2..8 of the file, at 0..6
 *         clip("b.mp4", { from: 0, to: 4, speed: 2 }),         // follows it: 4 s of file at 2x = 2 s
 *         textAt(1, [-3, 2], "Hello", { for: 3, fontSize: 48 }),  // at t = 1 s, x = -3, y = 2, 3 s long
 *         assetAt(2, [5, -2.5], "logo.png", { for: 4, width: 2 }),
 *         audioAt(0, "music.mp3", { volume: 0.3 })));
 *
 * `edit` gives the steps (for defscene), `timeline` the same as a finished scene.
 *
 * Positions are Manim's: scene units, [0, 0] the centre, y up, the frame 8 units tall
 * (14.2 x 8 landscape). Instead of `pos` a corner or an edge: `{ corner: "dr" }`,
 * `{ edge: "up" }` (with `buff`). Times are seconds on the timeline.
 *
 * Every item has `at` (start; for textAt and assetAt the first argument), `for` (how long it
 * shows), `fade` (seconds of fade in and out) and `z`. The result is an ordinary scene, so
 * seeking, preview and export (with the sound mixed in) work as for any other scene.
 *
 * A clip needs its length: give `to` (end in the file), `for` (length on the timeline) or call
 * `probe` with the file names first so the browser can read it. Clips without `at` follow the
 * previous clip. `speed` changes the speed, `volume` the sound (0 mutes), `size: [w, h]` the
 * box the picture is fitted in (default: the whole frame), and `from` / `to` cut the file.
 */
import * as a from "./anim.js";
import * as lay from "./layout.js";
import * as s from "./shapes.js";
import * as solids from "./solids.js";
                                                                     
import { atom, exData, exInfo, exMessage, fail, flattenMaps, isMap } from "./util.js";

                                
/** A timeline item: what `clip`, `textAt`, `showAt`, `audioAt` and `assetAt` return. */
                                       

// --- what we know about files ---------------------------------------------------------
/** src -> { dur seconds, width px, height px }, filled by `probe` or `registerMedia`. */
export const media = atom                      ({});

/** Tell clanim a file's length: `registerMedia("a.mp4", { dur: 12.5 })`. */
export function registerMedia(src        , info      )       {
  media.swap(m => ({ ...m, [src]: { ...m[src], ...info } }));
}

const ext = (src         )                     =>
  /\.([A-Za-z0-9]+)(?:[?#].*)?$/.exec(String(src))?.[1]?.toLowerCase();
const videoExts = new Set(["mp4", "webm", "mov", "m4v", "ogv"]);
const audioExts = new Set(["mp3", "wav", "ogg", "m4a", "aac", "flac", "opus"]);
const imageExts = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg"]);

/**
 * Read the length and size of video, audio and image files in the browser. Returns a promise
 * that resolves when all are known; build the timeline after it:
 *
 *     probe(["a.mp4", "b.mp4"]).then(() => show(...))
 */
export function probe(srcs          )                    {
  const g = globalThis       ;
  return Promise.all(srcs.filter(src => !media.deref()[src]).map(src => new Promise        ((ok, no) => {
    const e = ext(src);
    if (e && imageExts.has(e)) {
      const im = new g.Image();
      im.onload = () => { registerMedia(src, { width: im.naturalWidth, height: im.naturalHeight }); ok(src); };
      im.onerror = () => no(new Error(`can't read ${src}`));
      im.src = src;
    } else {
      const el = g.document.createElement("video");
      el.preload = "metadata";
      el.addEventListener("loadedmetadata", () => {
        registerMedia(src, { dur: el.duration, width: el.videoWidth, height: el.videoHeight });
        ok(src);
      });
      el.addEventListener("error", () => no(new Error(`can't read ${src}`)));
      el.src = src;
    }
  })));
}

// --- items ------------------------------------------------------------------------------

/**
 * A video clip on the timeline. Options: `at from to for speed volume pos size corner edge
 * buff fade z` (see the module doc).
 */
export const clip = (src        , opts       = {})       => ({ ...opts, item: "clip", src });

/** Text shown from time t at position [x, y]: `textAt(1, [-3, 2], "Hello", { for: 3, fontSize: 48, color: "yellow" })`. */
export const textAt = (t        , pos                          , text        , opts       = {})       =>
  ({ ...opts, item: "mob", at: t, pos, text });

/** Any mobject (a shape, tex, group...) from time t at position [x, y]: `showAt(2, [0, 1], circle(), { for: 2 })`. */
export const showAt = (t        , pos                          , mob         , opts       = {})       =>
  ({ ...opts, item: "mob", at: t, pos, mob });

/** A sound from time t: `audioAt(0, "music.mp3", { volume: 0.3, from: 10, for: 30 })`. */
export const audioAt = (t        , src        , opts       = {})       =>
  ({ ...opts, item: "audio", at: t, src });

/**
 * A picture, video, sound or mobject from time t at position [x, y], chosen by file type:
 *
 *     assetAt(2, [5, -2.5], "logo.png", { for: 4, width: 2 })   // a picture 2 units wide
 *     assetAt(2, [5, -2.5], "b.mp4", { for: 4, width: 4 })      // a video, picture in picture
 *     assetAt(0, null, "music.mp3")                             // a sound
 *
 * `width` or `height` sets the size (the other follows the picture); `size: [w, h]` fits it in a box.
 */
export function assetAt(t        , pos                          , src                  , opts       = {})       {
  if (isMap(src)) return showAt(t, pos, src           , opts);
  const e = ext(src);
  if (e && videoExts.has(e)) return clip(src          , { ...opts, at: t, pos, overlay: true });
  if (e && audioExts.has(e)) return audioAt(t, src          , opts);
  if (e && imageExts.has(e)) return { ...opts, item: "image", at: t, pos, src };
  return fail(`asset-at: don't know the file type of ${JSON.stringify(src)} (use .png .jpg .mp4 .mp3 ... or pass a mobject)`, { src });
}

// --- compile ------------------------------------------------------------------------------

/**
 * [w, h, mode] for a picture: `size: [w, h]` fits inside a box; `width` or `height` fixes one
 * side (exact when the file was probed, else fitted once the browser has loaded it).
 */
function box({ size, width, height, src }      , dflt          )                           {
  const { width: pw, height: ph } = media.deref()[src] ?? {};
  const asp = pw && ph && ph > 0 ? pw / ph : undefined;
  if (size) return [size[0], size[1], "contain"];
  if (width !== undefined && asp) return [width, width / asp, "contain"];
  if (height !== undefined && asp) return [height * asp, height, "contain"];
  if (width !== undefined) return [width, width, "width"];
  if (height !== undefined) return [height, height, "height"];
  return [dflt[0], dflt[1], "contain"];
}

/** Move a built mobject to `pos`, or to a `corner` / `edge`. */
function position(m         , { pos, corner, edge, buff }      )          {
  const o = buff !== undefined && buff !== null ? { buff } : {};
  if (corner) return lay.toCorner(m, corner, o);
  if (edge) return lay.toEdge(m, edge, o);
  if (pos) return lay.centeredAt(m, pos);
  return m;
}

function pictureSize(bw        , bh        , mode        )                                    {
  const [gw, gh] = mode === "width" ? [bw, bw] : mode === "height" ? [bh, bh] : [bw, bh];
  return { width: gw, height: gh };
}

function clipMob(it      , idKey        )          {
  const { src, overlay, z } = it;
  const [bw, bh, mode] = box(it, overlay ? [4, 2.25] : lay.frameSize());
  const m = { ...solids.image(src, pictureSize(bw, bh, mode)), texture: { video: src, key: idKey }, fit: [bw, bh, mode], z: z ?? 0 };
  return position(m, it);
}

function imageMob(it      )          {
  const [bw, bh, mode] = box(it, [3, 3]);
  const m = { ...solids.image(it.src, pictureSize(bw, bh, mode)), fit: [bw, bh, mode], z: it.z ?? 10 };
  return position(m, it);
}

function textMob(it      )          {
  const { text, z, fontSize, color } = it;
  return position(s.text(text, { fontSize: fontSize ?? 40, z: z ?? 10, ...(color ? { color } : {}) }), it);
}

/** Fill in `from`, `to`, the timeline length `len` and the media length. */
function resolveClip(it      )       {
  const { src } = it;
  const from = it.from ?? 0, speed = it.speed ?? 1;
  if (!(speed > 0)) fail(`clip ${src}: speed must be above 0`, { src });
  const known = media.deref()[src]?.dur;
  let to        ;
  if (it.to !== undefined && it.to !== null) to = it.to;
  else if (it.for !== undefined && it.for !== null) to = from + speed * it.for;
  else if (known) to = known;
  else return fail(`clip ${src}: I don't know how long it is. Give to or for, or call probe(["${src}"]) first`, { src });
  if (!(to > from)) fail(`clip ${src}: to must be after from`, { src });
  return { ...it, from, to, speed, len: (to - from) / speed };
}

/** One item with t0, t1 and the mobject (or sound) built. `cursor` is where a clip without `at` starts. */
function prepare(i        , cursor        , item0      )       {
  const idKey = `clip${i}`;
  const id = `clanim.video/item${i}`;
  switch (item0.item) {
    case "clip": {
      const it = resolveClip(item0);
      const t0 = it.at ?? cursor;
      const len = it.for ?? it.len;
      return { ...it, id, t0, t1: t0 + len, mob: clipMob(it, idKey) };
    }
    case "image": {
      const t0 = item0.at;
      return { ...item0, id, t0, t1: t0 + (item0.for ?? 3), mob: imageMob(item0) };
    }
    case "mob": {
      const t0 = item0.at;
      const m = item0.mob ? position(item0.mob, item0) : textMob(item0);
      return { ...item0, id, t0, t1: t0 + (item0.for ?? 3), mob: m };
    }
    case "audio": {
      const t0 = item0.at;
      const len = (item0.for !== undefined && item0.for !== null ? Number(item0.for) : undefined)
        ?? (item0.to ? item0.to - (item0.from ?? 0) : undefined)
        ?? (media.deref()[item0.src]?.dur !== undefined ? media.deref()[item0.src].dur - (item0.from ?? 0) : undefined);
      return { ...item0, id, t0, t1: len !== undefined ? t0 + len : undefined };      // no length: plays to the end
    }
    default:
      return fail(`timeline: unknown item ${JSON.stringify(item0)}`, { item: item0 });
  }
}

function prepareAll(items        )         {
  let cursor = 0;
  const out         = [];
  items.forEach((it, i) => {
    let p      ;
    try {
      p = prepare(i, cursor, it);
    } catch (e) {
      throw it.line ? exInfo(exMessage(e), { ...exData(e), line: it.line }) : e;
    }
    if (p.item === "clip" && !p.overlay) cursor = Math.max(cursor, p.t1);
    out.push(p);
  });
  return out;
}

/** Fade in at t0 and out at t1 over `fade` seconds. */
function visualOpacity(t        , t0        , t1        , fade         )         {
  return fade && fade > 0 ? Math.min(1, (t - t0) / fade, (t1 - t) / fade) : 1;
}

/** The last frame still shows what lasts to the end. */
const isVisible = (t        , total        , { t0, t1 }      ) => t0 <= t && (t < t1 || t1 >= total - 1e-6);

/** The mobject of item `it` at time t. */
function shown({ mob, t0, t1, fade, item, from, speed, volume }      , t        )          {
  const op = visualOpacity(t, t0, t1, fade);
  const m = { ...mob, opacity: mob.opacity * Math.max(0, Math.min(1, op)) };
  return item === "clip" ? { ...m, mediaT: from + speed * (t - t0), volume: volume ?? 1 } : m;
}

function sounds(items        , total        )         {
  const out         = [];
  for (const { item, src, t0, t1: end, from, speed, volume } of items) {
    if (!(item === "audio" || item === "clip") || (volume ?? 1) === 0) continue;
    const t1 = Math.min(end ?? total, total), sp = speed ?? 1, dur = t1 - t0;
    if (!(dur > 0)) continue;
    out.push({ src, at: t0, offset: from ?? 0, len: sp * dur, dur, speed: sp, volume: volume ?? 1, kind: item });
  }
  return out;
}

/**
 * The steps of a timeline: what `defscene` (or `scene`) takes. Same arguments as `timeline`:
 *
 *     defscene("my-edit", edit(clip("a.mp4", { to: 5 }), textAt(1, [0, 2], "Hi")))
 */
export function timelineSteps(opts      , itemsIn     )         {
  const flat = flattenMaps      (itemsIn);
  if (opts.format) lay.useFormat(opts.format);
  const items = prepareAll(flat);
  const vis = items.filter(it => it.item === "clip" || it.item === "image" || it.item === "mob");
  const maxOf = (xs          ) => xs.reduce((m, x) => Math.max(m, x), 0);
  const total         = opts.dur ?? (() => {
    const m = maxOf(vis.map(it => it.t1));
    return m > 0 ? m : maxOf(items.map(it => it.t1).filter(x => x !== undefined && x !== null));
  })();
  const snds = sounds(items, total);
  const an = a.anim((st, alpha) => {
    const t = alpha * total;
    let mobs = st.mobs;
    for (const it of vis) if (isVisible(t, total, it)) mobs = { ...mobs, [it.id]: shown(it, t) };
    return mobs === st.mobs ? st : { ...st, mobs };
  }, { rate: "linear" });
  if (!(total > 0)) fail("timeline: nothing to show (it has no length)", {});
  return [
    ...(opts.format ? [a.setFormat(opts.format)] : []),
    ...(opts.background ? [a.setBackground(opts.background)] : []),
    { ...a.play({ runTime: total, rate: "linear" }, an), media: snds },
  ];
}

const splitArgs = (args       )                =>
  isMap(args[0]) && !args[0].item ? [args[0], args.slice(1)] : [{}, args];

/** Like `timeline`, as steps for `defscene`: `defscene("my-edit", edit(clip(...), textAt(...)))`. */
export function edit(...args       )         {
  const [opts, items] = splitArgs(args);
  return timelineSteps(opts, items);
}

/**
 * A scene from clips, texts, assets and sounds placed on a timeline (see the module doc).
 * Options (first, optional object): `format` "landscape" | "vertical" | "square", `dur` (total
 * length; default: when the last item ends), `background` colour.
 */
export function timeline(...args       )        {
  const [opts, items] = splitArgs(args);
  return a.scene(...(timelineSteps(opts, items)           ));
}

/**
 * The soundtracks of a scene's video clips for the export mixer:
 * `[{ src, start, offset, len, speed, volume }]`. In preview a clip plays its own sound through
 * its <video>; standalone sounds (audioAt) are in `narration` of voice.ts.
 */
export function clipAudio({ steps, starts }                                 )         {
  const out         = [];
  steps.forEach((st, i) => {
    for (const m of st.media ?? []) if (m.kind === "clip") out.push({ ...m, start: starts[i] + m.at });
  });
  return out;
}
