// What a tsanim scene looks like, as plain numbers. The game's missions check these facts.
// This file runs in the browser (host.js) and in Node (the mission tests), so it takes the
// engine functions it needs as arguments and touches no DOM.

/** A short, plain-data summary of one mobject. */
function mobFacts(m, bbox) {
  let box = [0, 0, 0, 0];
  try {
    const [[x0, y0], [x1, y1]] = bbox(m);
    box = [x0, y0, x1, y1];
  } catch {
    /* some kinds have no box */
  }
  return {
    kind: m.kind,
    x: m.pos?.[0] ?? 0,
    y: m.pos?.[1] ?? 0,
    rotY: m.rot?.[1] ?? 0,
    rotZ: m.rot?.[2] ?? 0,
    scale: m.scale ?? 1,
    opacity: m.opacity ?? 1,
    draw: m.draw ?? 1,
    stroke: m.strokeColor ?? null,
    fill: m.fillColor ?? null,
    fillOpacity: m.fillOpacity ?? 0,
    bbox: box,
    text: typeof m.text === "string" ? m.text : null,
    children: Array.isArray(m.children) ? m.children.length : 0,
    points: Array.isArray(m.points) ? m.points.length : 0,
    value: typeof m.value === "number" ? m.value : null,
  };
}

/**
 * Sample the scene every quarter second (or less often for long scenes) and at its end.
 * @param scene a tsanim scene
 * @param {{ stateAt: Function, bbox: Function }} engine
 * @param {string} source the code the player wrote
 * @param {Record<string, string>} palette colour names to hex
 */
export function factsOf(scene, engine, source, palette) {
  const duration = scene.duration;
  const step = Math.max(0.25, duration / 120);
  const times = [];
  for (let t = 0; t < duration; t += step) times.push(Math.round(t * 1e4) / 1e4);
  times.push(duration);
  let camera = { projection: "ortho", phi: 0, theta: 0, zoom: 1 };
  let background = [0, 0, 0];
  const frames = times.map((t) => {
    const s = engine.stateAt(scene, t);
    const mobs = {};
    for (const [id, m] of Object.entries(s.mobs)) if (!id.includes("/")) mobs[id] = mobFacts(m, engine.bbox);
    camera = { projection: s.camera.projection, phi: s.camera.phi, theta: s.camera.theta, zoom: s.camera.zoom };
    background = s.background;
    return { t, mobs };
  });
  return { duration, steps: scene.steps.length, frames, camera, background, palette, source };
}
