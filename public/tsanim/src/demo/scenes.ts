/**
 * Example scenes. This is all user code: one import, then `defscene`.
 * Save the file and the open scene updates in place.
 */
import {
  defscene, title, play, write, create, transform, rotate, shift, indicate, fadeOut, fadeIn, tau, pi, deg,
  circle, square, triangle, star, regularPolygon, setColor, scale, wait, axes, graph, dot, growFromCenter,
  uncreate, code, moveCamera, sphere, torus, cube, orbitCamera, parametricCurve, surface,
} from "../clanim/index.ts";

/** The smallest useful scene. */
defscene("hello",
  play(write("t", title("Hello, clanim"))),
  play(create("c", circle({ radius: 1.5, color: "blue", fillOpacity: 0.5 }))),
  play(transform("c", square({ side: 2.5, color: "green", fillOpacity: 0.5 }))),
  play(rotate("c", tau / 4), shift("c", [2, 0])),
  play(indicate("c")),
  play(fadeOut("c"), fadeOut("t")));

defscene("shapes",
  play(write("title", title("Shapes"))),
  play(create("c", circle({ radius: 1.5, color: "blue", fillOpacity: 0.5 }))),
  play(transform("c", triangle({ radius: 1.8, color: "orange", fillOpacity: 0.5 }))),
  play(transform("c", star({ outer: 1.8, color: "gold", fillOpacity: 0.5 }))),
  play({ runTime: 1.5 },
    shift("c", [-3.5, 0]),
    rotate("c", tau / 4),
    fadeIn("p", regularPolygon(6, { radius: 1.2, color: "pink", fillOpacity: 0.6, at: [3.5, 0] }),
      { shift: [0, -1] })),
  play(indicate("p")),
  play(setColor("c", "teal"), scale("p", 0.6)),
  wait(0.5),
  play(fadeOut("c"), fadeOut("p"), fadeOut("title")));

defscene("graphs",
  play({ runTime: 1.5 },
    write("title", title("y = sin(2x)")),
    create("ax", axes({ x: [-6, 6], y: [-2, 2] }))),
  play({ runTime: 2 }, create("sin", graph(x => Math.sin(2 * x), -6, 6, { color: "yellow" }))),
  play(growFromCenter("d", dot({ radius: 0.12, at: [pi / 4, 1], color: "red" }))),
  play(transform("sin", graph(x => 0.5 * Math.cos(x), -6, 6, { color: "blue" })),
    transform("title", title("y = cos(x) / 2")),
    fadeOut("d")),
  wait(1),
  play(uncreate("sin"), fadeOut("ax"), fadeOut("title")));

export const fibSrc = `(defn fib [n]
  ;; the classic, slow on purpose
  (if (< n 2)
    n
    (+ (fib (- n 1)) (fib (- n 2)))))

(map fib (range 10)) ; => (0 1 1 2 3 5 8 13 21 34)`;

defscene("code-block",
  play(write("title", title("Code"))),
  play({ runTime: 3, rate: "linear" }, write("code", code(fibSrc, { fontSize: 26 }))),
  play(indicate("code", { scaleBy: 1.05 })),
  play(shift("code", [0, -0.6]),
    fadeIn("py", code("def fib(n):\n    return n if n < 2 else fib(n-1) + fib(n-2)",
      { language: "python", fontSize: 22, at: [0, 1.9] }))),
  wait(1),
  play(fadeOut("code"), fadeOut("py"), fadeOut("title")));

defscene("three-d",
  play(write("title", title("3D"))),
  play({ runTime: 2 },
    moveCamera({ phi: deg(70), theta: deg(-45), projection: "persp" }),
    create("axes", axes({ x: [-4, 4], y: [-4, 4], z: [-3, 3] }))),
  play(create("ball", sphere({ radius: 1.5, color: "blue" }))),
  play(transform("ball", torus({ color: "teal" }))),
  play(transform("ball", cube({ side: 2.4, color: "red" }))),
  play({ runTime: 4, rate: "linear" },
    orbitCamera(deg(180)),
    create("helix", parametricCurve(
      t => [2.5 * Math.cos(t), 2.5 * Math.sin(t), 0.22 * t],
      -2 * tau, 2 * tau, { color: "yellow" }))),
  play(transform("ball", surface((u, v) => [u, v, 0.4 * Math.sin(2 * u) * Math.cos(2 * v)],
    { u: [-2.5, 2.5], v: [-2.5, 2.5], color: "purple" }))),
  play({ runTime: 2 },
    moveCamera({ phi: 0, theta: deg(270) }),
    fadeOut("helix"), fadeOut("axes"), fadeOut("ball")),
  play(fadeOut("title")));
