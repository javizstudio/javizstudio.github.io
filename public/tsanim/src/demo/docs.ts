/**
 * Short scenes, one per feature, shown live on the docs page (docs/index.html).
 * The docs page code blocks are generated from this file's Clojure original (docs/build.py).
 */
import {
  defscene, play, wait, add, create, transform, rotate, shift, scale, moveTo, indicate, fadeIn, fadeOut,
  setColor, withRate, circle, square, triangle, star, regularPolygon, rectangle, line, dot, text, code, group,
  tau, deg, setCamera, sphere, torus, cube, surface, axes, parametricCurve, animation, image, tex, write,
  arrange, surroundingRect, brace, braceLabel, toEdge, arrow, edgePoint, say, voiceover, waitUntilBookmark,
  graph, circumscribe, wiggle, flash, focusOn, showPassingFlash, applyWave, succession, spinIn,
  cameraView, screenRect, follow, moveView, moveAlongPath, moveCamera, orbitCamera,
} from "../clanim/index.ts";

defscene("gallery",
  play({ runTime: 2 },
    create("a", circle({ at: [-4.5, 1.3], fillOpacity: 0.5 })),
    create("b", square({ side: 1.6, at: [-1.5, 1.3], color: "blue", fillOpacity: 0.5 })),
    create("c", triangle({ radius: 1, at: [1.5, 1.1], fillOpacity: 0.5 })),
    create("d", star({ at: [4.5, 1.3], fillOpacity: 0.5 })),
    create("e", regularPolygon(6, { at: [-4.5, -1.6], color: "teal", fillOpacity: 0.5 })),
    create("f", rectangle({ width: 2, height: 1.2, at: [-1.5, -1.6], color: "pink", fillOpacity: 0.5 })),
    create("g", line([0.7, -2.3], [2.3, -0.9], { color: "yellow" })),
    create("h", dot({ radius: 0.25, at: [4.5, -1.6], color: "red" }))),
  wait(1));

defscene("morph",
  play(create("s", circle({ radius: 1.8, color: "blue", fillOpacity: 0.6 }))),
  play(transform("s", square({ side: 3, color: "green", fillOpacity: 0.6 }))),
  play(transform("s", triangle({ radius: 2, color: "orange", fillOpacity: 0.6 }))),
  play(transform("s", star({ outer: 2.2, color: "gold", fillOpacity: 0.6 }))),
  play(transform("s", circle({ radius: 1.8, color: "blue", fillOpacity: 0.6 }))));

defscene("animate",
  play(fadeIn("sq", square({ color: "blue", fillOpacity: 0.6 }), { shift: [0, -1] })),
  play(shift("sq", [-3, 0]), rotate("sq", tau / 4)),
  play(scale("sq", 1.6), setColor("sq", "pink")),
  play(indicate("sq")),
  play(moveTo("sq", [3, 0]), scale("sq", 0.5)),
  play(fadeOut("sq")));

defscene("easing",
  ["linear", "smooth", "ease-in", "there-and-back"].map((r, i) => {
    const y = 2 - 1.4 * i;
    return [add(`l${i}`, text(r, { fontSize: 28, at: [-4.8, y] })),
      add(`d${i}`, dot({ radius: 0.18, at: [-2.5, y], color: "yellow" }))];
  }),
  play({ runTime: 2.5 },
    withRate(shift("d0", [6, 0]), "linear"),
    withRate(shift("d1", [6, 0]), "smooth"),
    withRate(shift("d2", [6, 0]), "ease-in"),
    withRate(shift("d3", [6, 0]), "there-and-back")),
  wait(0.5));

defscene("text-and-code",
  play(write("t", text("Text types on", { fontSize: 56, at: [0, 2.2], color: "yellow" }))),
  play({ runTime: 2.5, rate: "linear" },
    write("c", code("(defscene hello\n  (play (create :c (circle)))\n  (play (transform :c (square))))",
      { fontSize: 26, at: [0, -0.6] }))),
  play(indicate("t")),
  wait(0.5));

defscene("groups",
  play(create("g", group([circle({ radius: 0.6, at: [-1.6, 0] }),
    square({ side: 1.1 }),
    triangle({ radius: 0.7, at: [1.6, -0.1] })],
  { color: "teal" }))),
  play(shift("g", [0, 1.5]), rotate("g", tau / 8)),
  play(setColor("g", "orange"), scale("g", 1.4)),
  play(shift("g", [0, -1.5]), rotate("g", -(tau / 8))));

defscene("solids",
  setCamera({ phi: deg(65), theta: deg(-50), projection: "persp" }),
  play(create("s", sphere({ radius: 1.6, color: "blue" }))),
  play(transform("s", torus({ major: 1.6, minor: 0.6, color: "teal" }))),
  play(transform("s", cube({ side: 2.6, color: "red" }))),
  play(transform("s", surface((u, v) => [u, v, 0.5 * Math.sin(2 * u) * Math.cos(2 * v)],
    { u: [-2.5, 2.5], v: [-2.5, 2.5], color: "purple" }))),
  play(transform("s", sphere({ radius: 1.6, color: "blue" }))));

defscene("camera",
  play(create("ax", axes({ x: [-4, 4], y: [-4, 4], z: [-3, 3] })),
    create("h", parametricCurve(
      t => [2.5 * Math.cos(t), 2.5 * Math.sin(t), 0.22 * t],
      -2 * tau, 2 * tau, { color: "yellow" }))),
  play({ runTime: 2 }, moveCamera({ phi: deg(70), theta: deg(-45), projection: "persp" })),
  play({ runTime: 4 }, orbitCamera(deg(180))),
  play({ runTime: 2 }, moveCamera({ phi: 0, theta: deg(270), zoom: 1.3 })));

defscene("custom",
  add("c", dot({ radius: 0.2, color: "pink" })),
  add("path", parametricCurve(t => [4 * Math.sin(t), 2 * Math.sin(2 * t)],
    0, tau, { color: "grey", strokeWidth: 2 })),
  // any (state, alpha) => state' is an animation; here: follow a figure-eight
  play({ runTime: 4, rate: "linear" },
    animation((state: any, a: number) => {
      const t = tau * a;
      return { ...state, mobs: { ...state.mobs, c: { ...state.mobs.c, pos: [4 * Math.sin(t), 2 * Math.sin(2 * t), 0] } } };
    })));

defscene("textures",
  setCamera({ phi: deg(65), theta: deg(-60), projection: "persp" }),
  play(create("p", sphere({ radius: 1.8, texture: "textures/planet.png" }))),
  play({ runTime: 3, rate: "linear" }, rotate("p", tau)),
  play(transform("p", image("textures/planet.png", { width: 6, height: 3 }))),
  play(moveCamera({ phi: 0, theta: deg(-90) })),
  play(transform("p", torus({ major: 1.6, minor: 0.6, texture: { checker: ["blue", "teal"], n: [24, 12] } }))));

defscene("math",
  play({ runTime: 2 }, write("eq", tex("e^{i\\pi} + 1 = 0", { fontSize: 80 }))),
  play(transform("eq", tex("a^2 + b^2 = c^2", { fontSize: 80, color: "yellow" }))),
  play(transform("eq", tex("\\int_0^1 x^2\\,dx = \\frac{1}{3}", { fontSize: 80, color: "blue" }))),
  play(shift("eq", [0, 1.6]),
    write("sum", tex("\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}",
      { fontSize: 64, color: "green", at: [0, -1.4] }))),
  play(indicate("sum")),
  wait());

{
  const shapes = arrange([circle({ radius: 0.6, fillOpacity: 0.5 }),
    square({ side: 1.2, color: "blue", fillOpacity: 0.5 }),
    triangle({ radius: 0.7, fillOpacity: 0.5 }),
    star({ outer: 0.7, fillOpacity: 0.5 })],
  "right", { buff: 0.8, at: [0, 0.5] });
  const row = group(shapes);
  defscene("layout",
    play({ runTime: 1.5 }, create("row", row)),
    play(create("box", surroundingRect(row))),
    play(create("br", brace(row, "down"))),
    play(write("label", braceLabel(brace(row, "down"), "arrange :right, buff 0.8"))),
    play(write("title", toEdge(text("next-to, arrange, to-edge, brace", { fontSize: 34 }), "up")),
      create("arrow", arrow(edgePoint(shapes[3], "ur"), [5.5, 2.6], { color: "yellow" }))),
    wait());
}

defscene("voice",
  // ManimGX style: animations start on their [bracketed] words
  add("sq", tex("x^2", { fontSize: 96, at: [-2, 0.5] })),
  say("The derivative of [x squared] is [two x].",
    indicate("sq"),
    write("d", tex("2x", { fontSize: 96, at: [2, 0.5] }))),
  // Manim Voiceover style: the block waits for the narration; bookmarks mark words
  voiceover("Now we clear the board, <bookmark mark='c'/> and draw a circle.",
    play(fadeOut("sq"), fadeOut("d")),
    waitUntilBookmark("c"),
    play(create("c", circle({ radius: 1.5, color: "blue", fillOpacity: 0.5 })))));

defscene("attention",
  add("eq", tex("a^2 + b^2 = c^2", { fontSize: 72, at: [0, 1.5] })),
  add("sq", square({ side: 1.4, color: "blue", fillOpacity: 0.5, at: [-3.5, -1.5] })),
  add("wave", graph(x => 0.4 * Math.sin(2 * x), -1.5, 1.5, { color: "teal", at: [0, -1.5] })),
  add("c", circle({ radius: 0.7, color: "pink", fillOpacity: 0.5, at: [3.5, -1.5] })),
  play(circumscribe("eq")),
  play(indicate("eq")),
  play(wiggle("sq")),
  play(flash("c"), focusOn("c")),
  play({ runTime: 1.5 }, showPassingFlash("wave")),
  play({ runTime: 1.5 }, applyWave("eq")),
  play(circumscribe("c", { shape: "circle" })),
  play({ runTime: 2 }, succession(fadeOut("sq"), spinIn("s2", star({ fillOpacity: 0.6, at: [-3.5, -1.5] })))));

defscene("multi-camera",
  // the main camera: a high overview
  setCamera({ phi: deg(55), theta: deg(-70), zoom: 0.75, projection: "persp" }),
  add("ground", surface((u, v) => [u, v, 0.35 * Math.sin(u) * Math.cos(v)],
    { u: [-5, 5], v: [-5, 5], res: [40, 40], texture: { checker: ["#2e7d32", "#43a047"], n: [20, 20] } })),
  add("ball", sphere({ radius: 0.35, color: "red", at: [4, 0, 0.8] })),
  // a second camera, zoomed in, that follows the ball
  cameraView("close", {
    display: screenRect("top-right"),
    camera: { phi: deg(65), theta: deg(-40), zoom: 3.5, projection: "persp" },
    label: "close-up",
  }),
  follow("close", "ball"),
  play({ runTime: 4, rate: "linear" },
    moveAlongPath("ball", parametricCurve(t => [4 * Math.cos(t), 3 * Math.sin(t), 0.8], 0, tau))),
  // grow it into a split screen, turning its camera on the way
  play({ runTime: 1.5 }, moveView("close", { display: screenRect("right"), camera: { theta: deg(140) } })),
  play({ runTime: 4, rate: "linear" },
    moveAlongPath("ball", parametricCurve(t => [4 * Math.cos(t), 3 * Math.sin(t), 0.8], 0, tau))),
  wait(0.5));
