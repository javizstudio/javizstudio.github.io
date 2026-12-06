/**
 * The demo scenes. Importing this module registers them, in the order of the Clojure build's
 * shadow-cljs entries: scenes docs gallery chess ds physics geo hanzi cloud algo tutorial movie
 * rubik story scripts. `ready` resolves when all of them (including the script scenes, which
 * are loaded from text files) are in.
 *
 * The modules are imported one after another: some have top-level await (stroke data, script
 * files), and plain `import` lines would not wait for them, so the registration order would vary.
 */
async function load(): Promise<void> {
  await import("./scenes.ts");
  await import("./docs.ts");
  await import("./gallery.ts");
  await import("./chess.ts");
  await import("./ds.ts");
  await import("./physics.ts");
  await import("./geo.ts");
  await import("./hanzi.ts");
  await import("./cloud.ts");
  await import("./algo.ts");
  await import("./tutorial.ts");
  await import("./movie.ts");
  await import("./rubik.ts");
  await import("./story.ts");
  await import("./story-ts.ts");
  await (await import("./scripts.ts")).ready;
}

export const ready: Promise<void> = load();
await ready;
