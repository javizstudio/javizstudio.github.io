/**
 * The Manim Community tutorials, step by step, in clanim:
 * Quickstart (docs.manim.community/en/stable/tutorials/quickstart.html) and
 * Manim's building blocks (.../tutorials/building_blocks.html).
 * The same steps as clanim scripts are in demo/scripts/tutorial/.
 */
import {
  defscene, play, wait, add, create, transform, replacementTransform, rotate, shift, fadeIn, fadeOut, setFill,
  circle, square, triangle, rectangle, dot, text, path, nextTo, centeredAt, alignTo, toCorner, bbox, center,
  pointAt, pi, tracker, always, value, setValue, setBackground, removeMob,
} from "../clanim/index.ts";

// --- Quickstart ---

// Animating a circle. A circle, filled pink and half see-through, drawn on screen.
defscene("create-circle",
  play(create("circle", circle({ color: "pink", fillOpacity: 0.5 }))));

// Transforming a square into a circle. The square is turned 45 degrees before it is drawn;
// transform keeps the square's id ("square") and gives it the circle's shape.
defscene("square-to-circle",
  play(create("square", square({ rot: pi / 4, color: "white" }))),
  play(transform("square", circle({ color: "pink", fillOpacity: 0.5 }))),
  play(fadeOut("square")));

// Positioning mobjects. nextTo puts the square to the right of the circle, 0.5 apart;
// both are drawn in one play, so at the same time.
{
  const c = circle({ color: "pink", fillOpacity: 0.5 });
  const s = nextTo(square({ color: "blue", fillOpacity: 0.5 }), c, "right", { buff: 0.5 });
  defscene("square-and-circle",
    play(create("circle", c), create("square", s)));
}

// Using .animate syntax. In clanim every change is already an animation, played with play.
defscene("animated-square-to-circle",
  play(create("square", square({ color: "white" }))),
  play(rotate("square", pi / 4)),
  play(transform("square", circle({ color: "white" }))),
  play(setFill("square", "pink", { opacity: 0.5 })));

// Two ways to rotate. Two squares turn 180 degrees, side by side, for 2 seconds. In Manim,
// .animate.rotate takes the shortest way (the square shrinks); in clanim both turn smoothly.
defscene("different-rotations",
  play({ runTime: 2 },
    create("left", square({ color: "blue", fillOpacity: 0.7, at: [-2, 0] })),
    create("right", square({ color: "green", fillOpacity: 0.7, at: [2, 0] }))),
  play({ runTime: 2 }, rotate("left", pi), rotate("right", pi)),
  wait());

// Transform vs ReplacementTransform. transform: "a" takes each new shape and keeps its id.
// replacementTransform: "a" becomes "b", then "b" becomes "c" (the old id is gone).
defscene("two-transforms",
  add("a", circle({ color: "white" })),
  play(transform("a", square({ color: "white" }))),
  play(transform("a", triangle({ color: "white" }))),
  play(fadeOut("a")),
  wait(0.5),
  add("a", circle({ color: "white" })),
  play(replacementTransform("a", "b", square({ color: "white" }))),
  play(replacementTransform("b", "c", triangle({ color: "white" }))),
  play(fadeOut("c")));

// Transforming in a loop. One play per shape.
defscene("transform-cycle",
  add("a", circle({ color: "white" })),
  wait(),
  [square({ color: "white" }), triangle({ color: "white" })].map(t => play(transform("a", t))));

// --- Building blocks ---

// Creating and displaying mobjects. add shows a circle at once, removeMob takes it away.
defscene("creating-mobjects",
  add("circle", circle({ color: "white" })),
  wait(1),
  removeMob("circle"),
  wait(1));

// Shapes. A circle, a square and a triangle, moved one unit left, up and right.
defscene("shapes",
  add("circle", circle({ at: [-1, 0], color: "white" })),
  add("square", square({ at: [0, 1], color: "white" })),
  add("triangle", triangle({ at: [1, 0], color: "white" })),
  wait(1));

// Placing mobjects. centeredAt (Manim's move_to), nextTo and alignTo.
{
  const c = centeredAt(circle({ color: "white" }), [-2, 0]);
  const s = nextTo(square({ color: "white" }), c, "left");
  const t = alignTo(triangle({ color: "white" }), c, "left");
  defscene("mobject-placement", add("circle", c), add("square", s), add("triangle", t), wait(1));
}

// Styling mobjects. A thick green outline, a solid yellow fill, a half pink fill.
defscene("mobject-styling",
  add("circle", circle({ at: [-1, 0], color: "green", strokeWidth: 20 })),
  add("square", square({ at: [0, 1], color: "white", fill: "yellow", fillOpacity: 1 })),
  add("triangle", triangle({ at: [1, 0], color: "white", fill: "pink", fillOpacity: 0.5 })),
  wait(1));

// Mobject on-screen order. z decides what is drawn on top (higher is in front).
defscene("mobject-z-order",
  add("triangle", triangle({ at: [1, 0], color: "white", fill: "pink", fillOpacity: 0.5, z: 0 })),
  add("square", square({ at: [0, 1], color: "white", fill: "yellow", fillOpacity: 1, z: 1 })),
  add("circle", circle({ at: [-1, 0], color: "green", strokeWidth: 20, z: 2 })),
  wait(1));

// Animations. Some show mobjects, some move or turn them, some remove them.
defscene("some-animations",
  play(fadeIn("square", square({ color: "white" }))),
  play(rotate("square", pi / 4)),
  play(fadeOut("square")),
  wait(1));

// Animating methods. Change the colour, then move and turn at the same time.
defscene("animate-example",
  add("square", square({ color: "red", fillOpacity: 1 })),
  play(setFill("square", "white")),
  wait(1),
  play(shift("square", [0, 1]), rotate("square", pi / 3)),
  wait(1));

// Animation run time. runTime 3 makes this move take 3 seconds.
defscene("run-time",
  add("square", square({ color: "white" })),
  play({ runTime: 3 }, shift("square", [0, 1])),
  wait(1));

// Creating a custom animation. A tracker counts from 0 to 100 in 4 seconds, steadily, and
// `always` redraws the number from it every frame (Manim's updater).
defscene("counting-scene",
  add("n", tracker(0)),
  always("number", (s: any) => text(value(s, "n")!.toFixed(2), { fontSize: 160 })),
  wait(),
  play({ runTime: 4, rate: "linear" }, setValue("n", 100)),
  wait());

// Using coordinates of a mobject. A path's start, end, centre, top, bottom and middle, marked with dots.
{
  const a = path([[-1, -1], [1, -1], [1, 1], [-1, 1]], { detail: 4 });
  const [[x0, y0], [x1, y1]] = bbox(a);
  const start = [-1, -1], end = [-1, 1], mid = center(a);
  const label = (s: string, c: string) => text(s, { fontSize: 24, color: c });
  const l1 = toCorner(label("start = [-1.0, -1.0, 0.0]", "yellow"), "ur");
  const l2 = nextTo(label("end = [-1.0, 1.0, 0.0]", "red"), l1, "down");
  const l3 = nextTo(label("center = [0.0, 0.0, 0.0]", "blue"), l2, "down");
  const big = (p: number[], c: string) => dot({ at: p, color: c, radius: 0.16 });
  defscene("mobject-example",
    add("l1", l1), add("l2", l2), add("l3", l3),
    add("start", big(start, "yellow")), add("end", big(end, "red")),
    add("top", big([(x0 + x1) / 2, y1], "#C9E2AE")), add("bottom", big([(x0 + x1) / 2, y0], "#5E8C46")),
    add("center", big(mid, "blue")), add("middle", big(pointAt(a, 0.5), "orange")),
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((p, i) => add(`p${i}`, dot({ at: p }))),
    add("a", a),
    wait(1));
}

// Transforming mobjects into other mobjects. A square becomes a tilted rectangle, on a white background.
defscene("example-transform",
  setBackground("white"),
  add("m", square({ color: "red" })),
  play(transform("m", rectangle({ color: "red", rot: 0.2 }))));

// Lining up the points of a transform. Manim needs both shapes' start points to line up, or
// the morph twists; clanim picks the best starting point itself, so both pairs morph the same way.
defscene("example-rotation",
  setBackground("white"),
  add("m1", square({ color: "red", at: [-1, 0] })),
  add("m2", square({ color: "blue", at: [1, 0] })),
  play(transform("m1", circle({ color: "red", at: [-1, 0] })),
    transform("m2", circle({ color: "blue", at: [1, 0] }))));
