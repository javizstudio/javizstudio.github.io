// The page the game embeds. It loads the tsanim engine (a copy of its build in /tsanim/), runs the
// code the game sends it, shows the animation, and sends back facts about the scene.
//
//   game  -> host: { type: "run", id, code }
//   host  -> game: { type: "ready" }  and  { type: "result", id, ok, error?, line?, facts? }
import { factsOf } from "./facts.js";

const src = new URL("../tsanim/src/clanim/", import.meta.url).href;
const [api, player, sandbox, anim, color] = await Promise.all(["index", "player", "sandbox", "anim", "color"].map((n) => import(`${src}${n}.js`)));

player.init();

const reply = (msg) => parent.postMessage(msg, location.origin);

function run(id, code) {
  const r = sandbox.run(String(code));
  if (r.error) return reply({ type: "result", id, ok: false, error: r.error, line: r.line });
  if (!r.scene) return reply({ type: "result", id, ok: false, error: "Your code must end with scene(...), or with a step like play(...)." });
  try {
    player.show(r.scene);
    const facts = factsOf(r.scene, { stateAt: anim.stateAt, bbox: api.bbox }, String(code), color.palette);
    reply({ type: "result", id, ok: true, facts });
  } catch (e) {
    reply({ type: "result", id, ok: false, error: String(e?.message ?? e) });
  }
}

window.addEventListener("message", (e) => {
  if (e.origin !== location.origin || e.source !== parent) return;
  const m = e.data;
  if (m && m.type === "run") run(m.id, m.code);
});
reply({ type: "ready" });
