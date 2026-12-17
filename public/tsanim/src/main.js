/**
 * Page entry (index.html and playground.html): load the API, the demo scenes if there are
 * any, then start the player (or the playground).
 */
import * as boot from "./clanim/boot.js";

const w = window       ;
try {
  w.clanim.api = await import("./clanim/index.js");     // the whole public API, for the console
} catch (e) {
  console.error("clanim: could not load the API", e);
}
// The demo scenes register themselves. They are ported separately, so tolerate their absence
// (but report a demo file that exists and fails).
const demos = new URL("./demo/index.js", import.meta.url).href;
if ((await fetch(demos, { method: "HEAD" }).catch(() => undefined))?.ok) {
  try {
    const demo      = await import("./demo/index.js");
    await demo.ready;                                    // scripts are registered once fetched
  } catch (e) {
    console.error("clanim: demo scenes failed", e);
  }
} else {
  console.info("clanim: no demo scenes (src/demo/index.ts)");
}
await boot.init();
