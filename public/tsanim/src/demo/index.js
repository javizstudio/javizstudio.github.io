/**
 * The demo scenes. Importing this module registers them, in the order of the Clojure build's
 * shadow-cljs entries: scenes docs gallery chess ds physics geo hanzi cloud algo tutorial movie
 * rubik story scripts. `ready` resolves when all of them (including the script scenes, which
 * are loaded from text files) are in.
 *
 * The modules are imported one after another: some have top-level await (stroke data, script
 * files), and plain `import` lines would not wait for them, so the registration order would vary.
 */
async function load()                {
  await import("./scenes.js");
  await import("./docs.js");
  await import("./gallery.js");
  await import("./chess.js");
  await import("./ds.js");
  await import("./physics.js");
  await import("./geo.js");
  await import("./hanzi.js");
  await import("./cloud.js");
  await import("./algo.js");
  await import("./tutorial.js");
  await import("./movie.js");
  await import("./rubik.js");
  await import("./story.js");
  await import("./story-ts.js");
  await (await import("./scripts.js")).ready;
}

export const ready                = load();
await ready;
