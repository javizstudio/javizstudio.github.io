/** Examples for the data-structures plugin. */
import { defscene, play, write, title, wait } from "../clanim/index.js";
import * as ds from "../plugins/ds.js";

defscene("ds-array",
  play(write("title", title("Bubble sort", { fontSize: 40 }))),
  ds.array("a", [5, 2, 8, 1, 4], { at: [0, 0], cell: 1 }),
  ds.pointer("i", "a", 0, "j"),
  // plain code works out the swaps; the plugin animates them
  (() => {
    const v = [5, 2, 8, 1, 4];
    const steps        = [];
    for (let pass = 0; pass < 4; pass++) {
      for (let j = 0; j < 4 - pass; j++) {
        const swap = v[j] > v[j + 1];
        if (swap) [v[j], v[j + 1]] = [v[j + 1], v[j]];
        steps.push([
          play({ runTime: 0.3 }, ds.movePointer("i", j), ds.highlight("a", j), ds.highlight("a", j + 1)),
          swap ? play({ runTime: 0.5 }, ds.swap("a", j, j + 1)) : undefined,
          play({ runTime: 0.2 }, ds.unhighlight("a", j), ds.unhighlight("a", j + 1)),
        ]);
      }
    }
    return steps;
  })(),
  play(ds.highlight("a", 0, { color: "green" }), ds.highlight("a", 1, { color: "green" }), ds.highlight("a", 2, { color: "green" }),
    ds.highlight("a", 3, { color: "green" }), ds.highlight("a", 4, { color: "green" })));

defscene("ds-stack",
  play(write("title", title("Stack", { fontSize: 40 }))),
  ds.stack("s", [3, 7]),
  play(ds.push("s", 1)),
  play(ds.push("s", 9)),
  play(ds.highlight("s", 3)),
  play(ds.pop("s")),
  play(ds.pop("s")),
  wait(0.5));

defscene("ds-heap",
  play(write("title", title("Min-heap: push 5 3 8 1 6, then pop", { fontSize: 34 }))),
  ds.heap("h", [5, 3, 8, 1, 6], [["pop"], ["push", 2]], { at: [0, 2] }),
  wait());

defscene("ds-tree",
  ds.tree("t", ["A", ["B", ["D"], ["E"]], ["C", ["F"], ["G"]]], { at: [0, 2.6], dx: 1.3, dy: 1.6 }),
  play(ds.highlightNode("t", "A")),
  ds.traverse("t", ["A", "B", "E"], { color: "orange" }),
  ds.traverse("t", ["A", "C", "G"], { color: "teal" }),
  wait());

defscene("ds-graph",
  ds.graph("g", {
    nodes: { A: [-4, 1], B: [-1.5, 2.5], C: [-1.5, -1], D: [1.5, 2], E: [1.5, -1.5], F: [4, 0.5] },
    edges: [["A", "B", 4], ["A", "C", 2], ["B", "D", 5], ["C", "E", 3], ["C", "B", 1], ["D", "F", 2], ["E", "F", 6]],
  }),
  play(ds.highlightNode("g", "A")),
  play(ds.showEdge("g", "E", "D", 1)),                          // a new edge with a weight
  play(ds.setWeight("g", "E", "F", 9)),                         // change a weight
  ds.traverse("g", ["A", "C", "E", "D", "F"]),                  // the path, node by node
  play(ds.highlightNode("g", "F", { color: "red" })),
  wait());
