/** Example clanim scripts (plain text in demo/scripts/), registered as scenes. */
import "../plugins/ds.js";                   // script commands: array, stack, graph, tree, ...
import "../plugins/hanzi.js";                // script commands: write, picture, lesson, ...
import { defscripts } from "./load-script.js";

const list                     = [
  // maths
  ["script-derivative", "derivative.txt"],
  ["script-area", "area.txt"],
  ["script-pythagoras", "pythagoras.txt"],
  ["script-functions", "functions.txt"],
  ["script-quadratic", "quadratic.txt"],
  ["script-vectors", "vectors.txt"],
  ["script-graph-area", "graph-area.txt"],
  ["script-early-maths", "early-maths.txt"],
  // features
  ["script-shapes", "shapes.txt"],
  ["script-groups", "groups.txt"],
  ["script-moving-dot", "moving-dot.txt"],
  ["script-voice", "voice.txt"],
  ["script-code", "code.txt"],
  ["script-sphere", "sphere.txt"],
  ["script-short", "short.txt"],
  // channel branding (intro and outro are scenes the third one uses)
  ["script-channel-intro", "channel-intro.txt"],
  ["script-channel-outro", "channel-outro.txt"],
  ["script-branded", "branded.txt"],
  ["script-movie", "movie.txt"],
  // plugins
  ["script-sorting", "sorting.txt"],
  ["script-graph-walk", "graph-walk.txt"],
  ["script-hanzi-eye", "hanzi-eye.txt"],
  ["script-hanzi-templates", "hanzi-templates.txt"],
  // the Manim tutorials (quickstart, building blocks) as scripts; the TypeScript versions are in demo/tutorial.ts
  ...["01-create-circle", "02-square-to-circle", "03-square-and-circle", "04-animated-square-to-circle",
    "05-different-rotations", "06-two-transforms", "07-transform-cycle", "08-creating-mobjects", "09-shapes",
    "10-mobject-placement", "11-mobject-styling", "12-mobject-z-order", "13-some-animations", "14-animate-example",
    "15-run-time", "16-counting", "17-mobject-coordinates", "18-example-transform", "19-example-rotation",
  ].map((n)                   => [`tutorial-${n}`, `tutorial/${n}.txt`]),
];

/** Resolves when every script is registered. */
export const ready                = defscripts(list);
await ready;
