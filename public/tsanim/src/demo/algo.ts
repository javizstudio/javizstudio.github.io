/** Examples for the algorithms plugin (with the ds plugin). */
import { defscene, play, write, title, wait } from "../clanim/index.ts";
import * as algo from "../plugins/algo.ts";
import * as ds from "../plugins/ds.ts";

const binarySearchSrc = `def search(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if nums[mid] == target:
            return mid
        if nums[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1`;

// plain code runs the search and emits one step per line it executes
function searchSteps(): any[] {
  const nums = [-1, 0, 3, 5, 9, 12], target = 9;
  const steps: any[] = [algo.step("code", 2)];
  let lo = 0, hi = 5;
  for (;;) {
    steps.push(algo.step("code", 3));
    if (lo > hi) return steps;
    const mid = Math.trunc((lo + hi) / 2);
    steps.push(algo.step("code", 4, algo.setVar("v", "mid", mid), ds.highlight("a", mid)));
    steps.push(algo.step("code", 5));
    if (nums[mid] === target) {
      steps.push(algo.step("code", 6, ds.highlight("a", mid, { color: "green" })));
      return steps;
    } else if (nums[mid] < target) {
      steps.push(algo.step("code", 7), algo.step("code", 8, algo.setVar("v", "lo", mid + 1), ds.unhighlight("a", mid)));
      lo = mid + 1;
    } else {
      steps.push(algo.step("code", 7), algo.step("code", 10, algo.setVar("v", "hi", mid - 1), ds.unhighlight("a", mid)));
      hi = mid - 1;
    }
  }
}

defscene("binary-search",
  play(write("title", title("704. Binary Search   target = 9", { fontSize: 34 }))),
  algo.codePanel("code", binarySearchSrc, { at: [-3.6, -0.6], fontSize: 18 }),
  ds.array("a", [-1, 0, 3, 5, 9, 12], { at: [2.6, 0.8], cell: 0.8 }),
  algo.vars("v", { lo: 0, hi: 5, mid: "-" }, { at: [2.2, -1.4] }),
  searchSteps(),
  wait());

const walls: algo.Cell[] = [[1, 1], [1, 2], [1, 3], [3, 3], [3, 4], [3, 5], [2, 5], [0, 5], [4, 1]];

defscene("bfs-grid",
  play(write("title", title("BFS: shortest path on a grid", { fontSize: 34 }))),
  algo.grid("g", 6, 8, { cell: 0.8, at: [0, -0.5], walls, labels: [[[0, 0], "S"], [[5, 7], "G"]] }),
  algo.bfs("g", 6, 8, [0, 0], [5, 7], { walls }),
  wait());
