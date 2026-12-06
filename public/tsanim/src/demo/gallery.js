/**
 * Ports of the Manim Community example gallery:
 * https://docs.manim.community/en/stable/examples.html
 * Scene names follow the Manim class names (PointMovingOnShapes -> point-moving-on-shapes).
 */
import {
  defscene, play, wait, add, create, write, transform, shift, rotate, scale, fadeIn, fadeOut, uncreate,
  setFill, growFromCenter, moveAlongPath, moveCamera, orbitCamera, setCamera, setLight, setBackground,
  setValue, value, tracker, always, stopAlways, trace, cameraId, animation, applyFunction, laggedStart, inPart,
  group, triangle, square, circle, ellipse, dot, line, arc, arrow, path, polygon, rectangle, text, tex, texText,
  axes, plotOn, c2p, image, surface, brace, braceBetween, braceLabel, numberPlane, axisLabels, verticalLine,
  riemannRects, area, surroundingRect, union, intersection, difference, exclusion, nextTo, arrange, toCorner,
  alignTo, centeredAt, shifted, center, bbox, height, part, edgePoint, zoomedView, popOutFrom, removeMob,
  pi, tau, deg, lerp, rgb, pointAt,
} from "../clanim/index.js";

// --- Basic Concepts ----------------------------------------------------------

{
  const logo = group([triangle({ color: "#e07a5f", fillOpacity: 1, at: [1, 0] }),      // order matters
    square({ color: "#525893", fillOpacity: 1, at: [0, 1] }),
    circle({ color: "#87c2a5", fillOpacity: 1, at: [-1, 0] }),
    tex("\\mathbb{M}", { color: "#343434", fontSize: 48 * 7, at: [-2.25, 1.5] })]);
  defscene("manim-ce-logo",
    setBackground("#ece6e2"),
    add("logo", centeredAt(logo, [0, 0])),                    // logo.move_to(ORIGIN)
    wait());
}

{
  const p = [-2, -1], q = [2, 1];
  const ln = line(p, q, { color: "orange" });
  const b1 = brace(ln);                                   // below the line
  const b2 = braceBetween(p, q);                          // along it, tip up-left
  defscene("brace-annotation",
    add("line", ln), add("dot", dot({ at: p })), add("dot2", dot({ at: q })),
    play(create("b1", b1), create("b2", b2)),
    play(write("b1text", braceLabel(b1, "Horizontal distance")),
      write("b2text", braceLabel(b2, tex("x-x_1", { fontSize: 40 })))),
    wait());
}

{
  const ar = arrow([0, 0], [2, 2]);
  defscene("vector-arrow",
    add("plane", numberPlane()),
    add("dot", dot()),
    play(create("arrow", ar)),
    play(write("origin-text", nextTo(text("(0, 0)", { fontSize: 36 }), dot(), "down")),
      write("tip-text", nextTo(text("(2, 2)", { fontSize: 36 }), [2, 2], "right"))),
    wait());
}

{
  // a 256 x 256 grey ramp, scaled 2x, with a green surrounding rectangle
  const img = image({ pixels: (u        , _v        ) => [u, u, u], size: [256, 256] }       , { width: 4, height: 4 });
  defscene("gradient-image-from-array",
    add("image", img),
    add("background-rectangle", surroundingRect(img, { color: "green" })),
    wait());
}

{
  const e1 = ellipse({ width: 4, height: 5, fillOpacity: 0.5, color: "blue", strokeWidth: 10, at: [-1, 0] });
  const e2 = ellipse({ width: 4, height: 5, fillOpacity: 0.5, color: "red", strokeWidth: 10, at: [1, 0] });
  const title0 = nextTo(text("Boolean Operation", { fontSize: 48 }), e1, "up", { buff: 0.75 });
  const ul0 = line(edgePoint(title0, "dl"), edgePoint(title0, "dr"));     // <u>...</u>
  const c0 = center(group([title0, e1, e2]));
  const off = [-3 - c0[0], 0 - c0[1]];                          // Group(...).move_to(LEFT * 3)
  const [E1, E2, titleM, ul] = [e1, e2, title0, ul0].map(m => shifted(m, off));
  const small = (m     , k        ) => ({ ...m, scale: k });
  const label = (s        , m     ) => nextTo(text(s, { fontSize: 23 }), m, "up");
  const h = height(text("Union", { fontSize: 23 }));
  const i = intersection(E1, E2, { color: "green" });
  const i2 = centeredAt(small(i, 0.25), [5, 2.5]);
  const u = union(E1, E2, { color: "orange" });
  const u2 = nextTo(small(u, 0.3), i2, "down", { buff: 3 * h });
  const e = exclusion(E1, E2, { color: "yellow" });
  const e2b = nextTo(small(e, 0.3), u2, "down", { buff: 3.5 * h });
  const d = difference(E1, E2, { color: "pink" });
  const d2 = nextTo(small(d, 0.3), u2, "left", { buff: 3.5 * h });
  defscene("boolean-operations",
    play(fadeIn("ellipses", group([titleM, ul, E1, E2]), {})),
    add("i", i), play(transform("i", i2)),
    play(fadeIn("i-text", label("Intersection", i2), {})),
    add("u", u), play(transform("u", u2)),
    play(fadeIn("u-text", label("Union", u2), {})),
    add("e", e), play(transform("e", e2b)),
    play(fadeIn("e-text", label("Exclusion", e2b), {})),
    add("d", d), play(transform("d", d2)),
    play(fadeIn("d-text", label("Difference", d2), {})));
}

// --- Animations --------------------------------------------------------------

defscene("point-moving-on-shapes",
  add("dot", dot()),
  add("line", line([3, 0], [5, 0])),
  play(growFromCenter("circle", circle({ radius: 1, color: "blue" }))),
  play(transform("dot", dot({ at: [1, 0] }))),
  play({ runTime: 2, rate: "linear" }, moveAlongPath("dot", "circle")),
  play({ runTime: 1.5, rate: "linear" }, rotate("dot", tau, { about: [2, 0] })),
  wait());

defscene("moving-around",
  add("square", square({ color: "blue", fillOpacity: 1 })),
  play(shift("square", [-1, 0])),
  play(setFill("square", "orange")),
  play(scale("square", 0.3)),
  play(rotate("square", 0.4)));

{
  // line1 is fixed; line_moving turns about LEFT by theta (a tracker, in degrees)
  const ctr = [-1, 0];
  const moving = (s     , _t        ) => {
    const a = deg(value(s, "theta") );
    return line(ctr, [-1 + 2 * Math.cos(a), 2 * Math.sin(a)]);
  };
  const angle = (s     , _t        ) => arc({ radius: 0.5, angle: deg(value(s, "theta") ), at: ctr });
  const labelAt = (s     ) => {
    const a = deg(value(s, "theta") ) / 2;
    return [-1 + 0.8 * Math.cos(a), 0.8 * Math.sin(a)];
  };
  defscene("moving-angle",
    add("theta", tracker(110)),
    add("red", tracker(0)),                                   // tex.animate.set_color(RED)
    add("line1", line([-1, 0], [1, 0])),
    always("line-moving", moving),
    always("a", angle),
    always("tex", (s     , _t        ) => tex("\\theta", {
      at: labelAt(s),
      color: rgb("white").map((x, i) => lerp(x, rgb("red")[i], value(s, "red") )),
    })),
    wait(),
    play(setValue("theta", 40)),
    play(setValue("theta", 180)),                            // increment_value(140)
    play({ runTime: 0.5 }, setValue("red", 1)),
    play(setValue("theta", 350)));
}

defscene("moving-dots",
  add("x", tracker(0)),
  add("y", tracker(0)),
  // updaters: recomputed from the trackers every frame
  always("d1", (s     ) => dot({ color: "blue", at: [value(s, "x") , 0] })),
  always("d2", (s     ) => dot({ color: "green", at: [0.58, value(s, "y") ] })),
  always("l1", (s     ) => line(s.mobs.d1.pos, s.mobs.d2.pos, { color: "red", z: -1 })),
  play(setValue("x", 5)),
  play(setValue("y", 4)),
  wait());

{
  // VGroup(Dot(LEFT), Dot(ORIGIN), Dot(RIGHT, color=RED), Dot(2*RIGHT)).scale(1.4)
  const xs = [-1, 0, 1, 2].map(x => 0.5 + 1.4 * (x - 0.5));      // scaled about the group centre
  const dots = xs.map((x, i) => dot({ at: [x, 0], scale: 1.4, color: i === 2 ? "red" : "white" }));
  defscene("moving-group-to-destination",
    add("group", group(dots)),
    add("dest", dot({ at: [4, 3], color: "yellow" })),
    play(shift("group", [4 - xs[2], 3])),                // dest - group[2]
    wait(0.5));
}

{
  const eq = tex(["\\frac{d}{dx}f(x)g(x)=", "f(x)\\frac{d}{dx}g(x)", "+", "g(x)\\frac{d}{dx}f(x)"]);
  defscene("moving-frame-box",
    play(write("text", eq)),
    play(create("framebox", surroundingRect(part(eq, 1), { buff: 0.1 }))),
    wait(),
    play(transform("framebox", surroundingRect(part(eq, 3), { buff: 0.1 }))),   // ReplacementTransform
    wait());
}

defscene("rotation-updater",
  add("reference", line([0, 0], [-1, 0], { color: "white" })),
  // rotate forth for 2 s, back for 2 s (an updater is a function of time here)
  always("moving", (_s     , t        ) =>
    line([0, 0], [-1, 0], { color: "yellow", rot: t < 2 ? t : Math.max(0, 4 - t) })),
  wait(2),
  wait(2),
  wait(0.5));

defscene("point-with-trace",
  add("dot", dot()),
  trace("path", "dot", { color: "white" }),                          // TracedPath(dot.get_center)
  play({ runTime: 2, rate: "linear" }, rotate("dot", pi, { about: [1, 0] })),   // Rotating(..., about_point=RIGHT)
  wait(),
  play(shift("dot", [0, 1])),
  play(shift("dot", [-1, 0])),
  wait());

// --- Plotting with Manim -----------------------------------------------------

{
  const ax = axes({ x: [-10, 10.3], y: [-1.5, 1.5], xLength: 10, yLength: 6, color: "green", numbers: { x: 2 } });
  const sin = plotOn(ax, Math.sin, { color: "blue" });
  const cos = plotOn(ax, Math.cos, { color: "red" });
  const top = c2p(ax, [tau, Math.cos(tau)]);
  const plus = (a          , b          ) => a.map((x, i) => x + b[i]);
  defscene("sin-and-cos-function-plot",
    play(create("axes", ax)),
    play(create("sin", sin), create("cos", cos)),
    play(create("vert", line(c2p(ax, [tau, 0]), top, { color: "yellow" })),
      write("sin-label", text("sin(x)", { fontSize: 30, color: "blue",
        at: plus(c2p(ax, [-10, Math.sin(-10)]), [0.2, 0.6]) })),
      write("cos-label", text("cos(x)", { fontSize: 30, color: "red",
        at: plus(c2p(ax, [10.3, Math.cos(10.3)]), [0.6, 0.4]) })),
      write("line-label", text("x=2\u03C0", { fontSize: 30, at: plus(top, [0.6, 0.4]) })),
      write("x-label", text("x", { fontSize: 30, at: plus(c2p(ax, [10.3, 0]), [0.3, -0.3]) })),
      write("y-label", text("y", { fontSize: 30, at: plus(c2p(ax, [0, 1.5]), [0.3, 0]) }))),
    wait());
}

{
  const ax = axes({ x: [0, 10], y: [0, 100], step: [1, 10], xLength: 12, yLength: 6 });
  const func = (x        ) => 2 * Math.pow(x - 5, 2);
  const xs = Array.from({ length: 200 }, (_, i) => 10 * (i / 199));
  const xmin = xs.reduce((best, x) => (func(best) < func(x) ? best : x));      // min-key: ties go to the later one
  defscene("arg-min-example",
    add("ax", ax),
    add("labels", axisLabels(ax, "x", "f(x)")),
    add("graph", plotOn(ax, func, { color: "maroon" })),
    add("t", tracker(0)),
    always("dot", (s     ) => dot({ at: c2p(ax, [value(s, "t") , func(value(s, "t") )]), z: 1 })),
    play(setValue("t", xmin)),
    wait());
}

{
  const ax = axes({ x: [0, 5], y: [0, 6], xLength: 12, yLength: 6, numbers: { x: [2, 3] } });
  const f1 = (x        ) => 4 * x - x * x;
  const f2 = (x        ) => 0.8 * x * x + -3 * x + 4;
  defscene("graph-area-plot",
    add("ax", ax),
    add("labels", axisLabels(ax)),
    add("curve-1", plotOn(ax, f1, { xRange: [0, 4], color: "#58C4DD" })),
    add("curve-2", plotOn(ax, f2, { xRange: [0, 4], color: "#C9E2AE" })),
    add("line-1", verticalLine(ax, 2, f1)),
    add("line-2", verticalLine(ax, 3, f1)),
    add("riemann", riemannRects(ax, f1, { xRange: [0.3, 0.6], dx: 0.03, color: "blue" })),
    add("area", area(ax, f2, [2, 3], { boundedBy: f1, color: "grey" })),
    wait());
}

{
  const ax = axes({ x: [0, 10], y: [0, 10], xLength: 6, yLength: 6 });
  const k = 25;
  const rect = (t        ) => polygon([[t, k / t], [0, k / t], [0, 0], [t, 0]].map(p => c2p(ax, p)),
    { stroke: "#FFEA94", fill: "blue", fillOpacity: 0.5, strokeWidth: 1 });
  defscene("polygon-on-axes",
    add("ax", ax),
    add("graph", plotOn(ax, (x        ) => k / x, { color: "#F4D345", xRange: [k / 10, 10] })),
    add("t", tracker(5)),
    always("dot", (s     ) => dot({ at: c2p(ax, [value(s, "t") , k / value(s, "t") ]), z: 10 })),
    play(create("polygon", rect(5))),                       // Create(always_redraw(...))
    always("polygon", (s     ) => rect(value(s, "t") )),
    play(setValue("t", 10)),
    play(setValue("t", k / 10)),
    play(setValue("t", 5)));
}

{
  const ax = axes({ x: [0, 40], y: [-8, 32], step: [5, 5], xLength: 9, yLength: 6, numbers: { x: 5, y: 5 } });
  const xsP = [0, 8, 38, 39], ysP = [20, 0, 0, -5];
  const pts = xsP.map((x, i) => [x, ysP[i]]);
  defscene("heat-diagram-plot",
    add("ax", ax),
    add("labels", axisLabels(ax, "\\Delta Q", "T[^\\circ C]")),
    add("graph", group([path(pts.map(p => c2p(ax, p)), { color: "yellow" }),
      ...pts.map(p => dot({ at: c2p(ax, p), color: "yellow" }))])),
    wait());
}

// --- Special Camera Settings -------------------------------------------------

{
  const ax = axes({ x: [-1, 10], y: [-1, 10], xLength: 12, yLength: 6 });
  const graph = plotOn(ax, Math.sin, { color: "blue", xRange: [0, 3 * pi] });
  const start = c2p(ax, [0, 0]);
  const end = c2p(ax, [3 * pi, Math.sin(3 * pi)]);
  defscene("following-graph-camera",
    add("ax", ax), add("graph", graph),
    add("dot-1", dot({ at: start })), add("dot-2", dot({ at: end })),
    add("moving-dot", dot({ at: start, color: "orange", z: 1 })),
    play(moveCamera({ zoom: 2, center: start })),              // frame.scale(0.5).move_to(dot)
    always(cameraId, (s     ) => ({ ...s.camera, center: s.mobs["moving-dot"].pos })),
    play({ rate: "linear" }, moveAlongPath("moving-dot", graph)),
    stopAlways(cameraId),
    play(moveCamera({ zoom: 1, center: [0, 0] })));
}

{
  // contributed to Manim by TheoremofBeethoven
  const px = [[0, 100, 30, 200], [255, 0, 5, 33]];
  const img = image({
    pixels: (u        , v        ) => { const g = px[v > 0.5 ? 0 : 1][Math.round(u * 3)] / 255; return [g, g, g]; },
    size: [4, 2], nearest: true,
  }       , { width: 14, height: 7 });
  const zv = zoomedView({ frame: [-2, 2, 1.8, 0.3], display: [3.61, 2, 6, 1] });
  const rect = ([x, y, w, h]          , color        ) =>
    rectangle({ width: w, height: h, at: [x, y], color, strokeWidth: 3, fixed: true });
  const scaled = (z     , [kx, ky]          , which                     ) =>
    ({ ...z, [which]: ((([x, y, w, h]) => [x, y, w * kx, h * ky])(z[which])) });
  const zv2 = scaled(scaled(zv, [0.5, 1.5], "frame"), [0.5, 1.5], "display");
  const zv3 = scaled(zv2, [2, 2], "display");                       // ScaleInPlace(zoomed_display, 2)
  const zv4 = { ...zv3, frame: zv3.frame.map((x        , i        ) => (i === 1 ? x - 2.5 : x)) };   // frame.shift(2.5 * DOWN)
  const frameText = nextTo(text("Frame", { color: "purple", fontSize: 67 }), rect(zv.frame, "purple"), "down");
  const zoomText = nextTo(text("Zoomed camera", { color: "red", fontSize: 67 }), rect(zv.display, "red"), "down");
  defscene("moving-zoomed-scene-around",
    add("image", img),
    add("dot", dot({ at: [-2, 2] })),
    play(create("frame", rect(zv.frame, "purple")), fadeIn("frame-text", frameText, { shift: [0, 1] })),
    add("zoom", popOutFrom(zv)),                             // activate_zooming
    always("frame", (s     ) => rect(s.mobs.zoom.frame, "purple")),
    always("display-frame", (s     ) => rect(s.mobs.zoom.display, "red")),
    play(transform("zoom", zv)),                               // pop-out animation
    play(fadeIn("zoom-text", zoomText, { shift: [0, 1] })),
    play(transform("zoom", zv2), fadeOut("zoom-text"), fadeOut("frame-text")),
    wait(),
    play(transform("zoom", zv3)),
    wait(),
    play(transform("zoom", zv4)),
    wait(),
    play(transform("zoom", popOutFrom(zv4))),               // pop back in
    stopAlways("frame"), stopAlways("display-frame"), removeMob("zoom"),
    play(uncreate("display-frame"), fadeOut("frame")),
    wait());
}

defscene("fixed-in-frame-mobject-test",
  setCamera({ phi: deg(75), theta: deg(-45), projection: "persp" }),
  add("axes", axes({ x: [-6, 6], y: [-5, 5], z: [-4, 4] })),
  add("text3d", text("This is a 3D text", { fixed: true, at: [-4.6, 3.4] })),
  wait(),
  // not in the original: orbit to show the text stays fixed in the frame
  play({ runTime: 3 }, orbitCamera(deg(60))));

defscene("three-d-light-source-position",
  setLight({ pos: [0, 0, -3] }),                                 // light_source.move_to(3*IN)
  setCamera({ phi: deg(75), theta: deg(30), projection: "persp" }),
  add("axes", axes({ x: [-6, 6], y: [-5, 5], z: [-4, 4] })),
  add("sphere", surface((u, v) => [1.5 * Math.cos(u) * Math.cos(v),
    1.5 * Math.cos(u) * Math.sin(v),
    1.5 * Math.sin(u)],
  { u: [-(pi / 2), pi / 2], v: [0, tau], res: [15, 32],
    texture: { checker: ["#E65A4C", "#CF5044"], n: [15, 32] } })),
  wait(2));

defscene("three-d-camera-rotation",
  setCamera({ phi: deg(75), theta: deg(30), projection: "persp" }),
  add("circle", circle()),
  add("axes", axes({ x: [-6, 6], y: [-5, 5], z: [-4, 4] })),
  play({ runTime: 1, rate: "linear" }, orbitCamera(0.1)),       // ambient rotation, rate 0.1
  play(moveCamera({ phi: deg(75), theta: deg(30) })),
  wait());

defscene("three-d-camera-illusion-rotation",
  setCamera({ phi: deg(75), theta: deg(30), projection: "persp" }),
  add("circle", circle()),
  add("axes", axes({ x: [-6, 6], y: [-5, 5], z: [-4, 4] })),
  // 3D illusion rotation, rate 2: the camera wobbles around its start angle
  play({ runTime: pi / 2, rate: "linear" },
    animation((s     , a        ) => {
      const w = 2 * a * (pi / 2) * 2;
      return { ...s, camera: { ...s.camera,
        phi: deg(75) + 0.2 * Math.sin(w),
        theta: deg(30) + 0.2 * (1 - Math.cos(w)) } };
    })));

defscene("three-d-surface-plot",
  setCamera({ phi: deg(75), theta: deg(-30), projection: "persp" }),
  add("axes", axes({ x: [-6, 6], y: [-5, 5], z: [-4, 4] })),
  add("gauss", surface((u, v) => {
    const d2 = u * u + v * v;
    return [2 * u, 2 * v, 2 * Math.exp(-(d2 / (2 * 0.4 * 0.4)))];
  }, { u: [-2, 2], v: [-2, 2], res: [24, 24], opacity: 0.5,
    texture: { checker: ["orange", "blue"], n: [24, 24] } })),
  wait(2));

// --- Advanced Projects -------------------------------------------------------

{
  const [title, basel] = arrange([texText("This is some \\LaTeX"),
    tex("\\sum_{n=1}^\\infty \\frac{1}{n^2} = \\frac{\\pi^2}{6}")], "down");
  const transformTitle = toCorner(texText("That was a transform"), "ul");
  const grid = numberPlane();
  const gridTitle = centeredAt(texText("This is a grid", { fontSize: 72, z: 1 }), center(transformTitle));
  const gridTransformTitle = alignTo(texText("That was a non-linear function \\\\ applied to the grid", { z: 1 }),
    gridTitle, "ul");
  const nLines = grid.children .length;
  defscene("opening-manim",
    play(write("title", title), fadeIn("basel", basel, { shift: [0, -1] })),
    wait(),
    play(transform("title", transformTitle),
      laggedStart(basel.children .map((_     , i        ) => inPart("basel", i, tmp => fadeOut(tmp, { shift: [0, -1] }))))),
    wait(),
    add("grid", { ...grid, children: grid.children .map(c => ({ ...c, draw: 0 })) }),
    play({ runTime: 3 },
      fadeOut("title"),
      fadeIn("grid-title", gridTitle, { shift: [0, 1] }),
      laggedStart(Array.from({ length: nLines }, (_, i) => inPart("grid", i, tmp => create(tmp))), { lagRatio: 0.1 })),
    wait(),
    play({ runTime: 3 },
      applyFunction("grid", ([x, y]) => [x + Math.sin(y), y + Math.sin(x), 0])),
    wait(),
    play(transform("grid-title", gridTransformTitle)),
    wait());
}

{
  // contributed to Manim by heejin_park, https://infograph.tistory.com/230
  const offset = (t        ) => 0.25 * Math.min(t, 8.5);                  // turns around the circle
  const dotAt = (t        ) => {
    const a = tau * offset(t);
    return [-4 + Math.cos(a), Math.sin(a)];
  };
  defscene("sine-curve-unit-circle",
    add("x-axis", line([-6, 0], [6, 0])),
    add("y-axis", line([-4, -2], [-4, 2])),
    ["\u03C0", "2\u03C0", "3\u03C0", "4\u03C0"].map((label, i) =>
      add(`label${i}`, text(label, { fontSize: 34, at: [-1 + 2 * i, -0.45] }))),
    add("circle", circle({ radius: 1, at: [-4, 0] })),
    always("dot", (_s     , t        ) => dot({ radius: 0.08, color: "yellow", at: dotAt(t), z: 2 })),
    always("to-circle", (_s     , t        ) => line([-4, 0], dotAt(t), { color: "blue" })),
    always("to-curve", (_s     , t        ) => line(dotAt(t), [-3 + 4 * offset(t), dotAt(t)[1]],
      { color: "#FFF1B6", strokeWidth: 2 })),
    always("curve", (_s     , t        ) => {
      if (!(offset(t) > 0)) return undefined;
      return path(Array.from({ length: 200 }, (_, k) => {
        const o = offset(t) * (k / 199);
        return [-3 + 4 * o, Math.sin(tau * o)];
      }), { color: "#F4D345" });
    }),
    wait(8.5),
    wait());
}
