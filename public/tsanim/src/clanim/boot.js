/**
 * Entry point: playground.html gets the playground, any other page the player.
 *
 * Also exposes `window.clanim = { boot, player, ... }`: the command line tools (render.mjs,
 * docs/export-scenes.mjs) drive the page through Chrome DevTools with these names, e.g.
 * `clanim.boot.render(name, script, opts)`.
 */
import * as player from "./player.js";
import * as recorder from "./recorder.js";
import * as script from "./script.js";
import * as brandMod from "./brand.js";
import * as voice from "./voice.js";
                                        

/** Start the page: the playground on playground.html, the player anywhere else. */
export async function init()                {
  if (location.pathname.includes("playground")) {
    // only loaded on the playground page, so a missing playground module doesn't break the player
    const pg = await import("./playground.js");
    pg.init();
  } else {
    player.init();
    recorder.load();          // narration recorded in this browser
  }
}

/**
 * For render.mjs: compile a script, show it and export it as <name>.mp4 (+ .srt).
 * Returns a promise of { ok: true, duration } or { error: message, line: n }.
 */
export async function render(name        , src        , opts                      = {})               {
  // window.clanim exists before the demos are loaded and the player is started: wait for it
  for (let i = 0; i < 300 && !player.app.deref(); i++) await new Promise(ok => setTimeout(ok, 100));
  if (!player.app.deref()) return { error: "the player did not start" };
  const r = registerScript(name, src, opts);
  if (r.error) return r;
  const o                      = {};
  if (opts.fps) o.fps = opts.fps;
  if (opts.lowMemory) o.lowMemory = true;
  if (opts.width) { o.width = opts.width; o.height = opts.height; }
  return Promise.resolve(player.exportVideo(o))
    .then(() => ({ ok: true, duration: r.duration }))
    .catch((e     ) => ({ error: `export failed: ${e?.message}` }));
}

/**
 * Compile a script (with opts.intro / outro / watermark) and register it as scene `name`.
 * -> { ok, duration } or { error, line }.
 */
export function registerScript(name        , src        , opts                      = {})      {
  const parts                  = ([["intro", opts.intro], ["main", src], ["outro", opts.outro]]                      )
    .filter(([, s]) => s)
    .map(([k, s]) => [k, script.run(s)]);
  const bad = parts.find(([, r]) => r.error);
  if (bad) {
    const [k, { error, line }] = bad;
    return { error: (k !== "main" ? `in the ${k}: ` : "") + error, line };
  }
  const got                        = Object.fromEntries(parts.map(([k, r]) => [k, r.scene]));
  const scene = got.intro || got.outro || opts.watermark
    ? brandMod.brand(got.main, { intro: got.intro, outro: got.outro, watermark: opts.watermark })
    : got.main;
  player.register(name, scene);
  player.show(name);
  return { ok: true, duration: scene.duration };
}

/**
 * For export-scenes.mjs: wrap registered scene `name` with registered scenes as intro
 * and outro (names or null) and a watermark text (or null), in place.
 */
export function brandScene(name        , intro                , outro                , watermark                )       {
  const find = (n                ) => (n ? player.registry.deref().find(([k]) => k === n)?.[1] : undefined);
  const sc = find(name);
  if (sc) player.register(name, brandMod.brand(sc, { intro: find(intro), outro: find(outro), watermark: watermark ?? undefined }));
}

/** { duration, srt, format } of scene `name`, for the exporters. */
export function info(name        )                                                    {
  player.show(name);
  const sc = player.currentScene()         ;
  return { duration: sc.duration, srt: voice.srt(sc), format: sc.format ?? "landscape" };
}

/** For render.mjs and export-scenes.mjs: [frame, frames] of the export running now, or null. */
export function progress()                          {
  const e = player.exporting.deref();
  return e ? [e.frame, e.frames] : null;
}

// --- window.clanim ---------------------------------------------------------------------
/**
 * Both spellings are provided where the Clojure build's munged names were used by the tools:
 * register_script, brand_scene, show_BANG_, export_BANG_ ...
 */
const bootApi = {
  init, render, registerScript, register_script: registerScript, brandScene, brand_scene: brandScene, info, progress,
};

const playerApi = {
  ...player,
  show_BANG_: player.show,
  export_BANG_: player.exportVideo,
  register_BANG_: player.register,
  seek_BANG_: player.seek,
  restart_BANG_: player.restart,
  toggle_BANG_: player.toggle,
  render_frame_BANG_: player.renderFrame,
  bench_BANG_: player.bench,
  current_scene: player.currentScene,
};

export const clanim                      = { boot: bootApi, player: playerApi, recorder };

if (typeof window !== "undefined") {
  const w = window       ;
  w.clanim = Object.assign(w.clanim ?? {}, clanim);
}
