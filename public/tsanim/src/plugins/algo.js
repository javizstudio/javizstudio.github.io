/**
 * Algorithm walkthroughs (LeetCode style): code with the current line highlighted, a variables
 * box, and grids for BFS / path finding. Combine with the ds plugin (arrays, pointers, graphs).
 *
 *     import * as algo from "./plugins/algo.js";
 *
 *     defscene("trace",
 *       algo.codePanel("code", "lo, hi = 0, n - 1\nwhile lo <= hi:", { language: "python", at: [-3.5, 0] }),
 *       algo.vars("v", { lo: 0, hi: 7 }, { at: [3, 2] }),
 *       play(algo.line("code", 1)),
 *       play(algo.line("code", 2), algo.setVar("v", "lo", 4)));
 *
 * Grid cells are [row, col] pairs. `walls` is a list of cells; `labels` is a list of
 * [cell, text] pairs (the Clojure version took a set and a map keyed by cell).
 */
import * as m from "../clanim/index.js";
import * as g from "../clanim/geom.js";
                                                              

                                
                                    

// --- code with a moving line highlight ----------------------------------------------
/**
 * Steps that show code with a (hidden) line highlight. Options: language "python",
 * fontSize 22, at [x, y].
 */
export function codePanel(id        , src        , { language = "python", fontSize = 22, at = [0, 0] }       = {})        {
  const cm = m.code(src, { language, fontSize, at });
  const em = fontSize * 0.0125;
  const lines = src.split("\n");
  const [[x0], [x1, y1]] = m.bbox(cm);
  const geo = { top: y1 - 0.6 * em, lh: 1.3 * em, x0, x1 };
  return [
    m.add(id, { ...cm, algo: geo }),
    m.add(`${id}/bar`, {
      ...m.rectangle({
        width: x1 - x0 - 0.1, height: 1.3 * em, at: [(x0 + x1) / 2, geo.top - 0.5 * geo.lh],
        color: "yellow", fillOpacity: 0.18, strokeWidth: 0, z: 5,
      }),
      opacity: 0, algo: { n: lines.length },
    }),
  ];
}

/** Move the highlight to line n (1-based) of a code panel. */
export function line(id        , n        )       {
  const bid = `${id}/bar`;
  return m.animation((s, a) => {
    const { top, lh } = s.mobs[id]?.algo ?? {};
    const bar = s.mobs[bid];
    if (top === undefined || !bar) return s;
    const y = top - (n - 0.5) * lh;
    const [bx, by] = bar.pos;
    return { ...s, mobs: { ...s.mobs, [bid]: { ...bar, pos: [bx, g.lerp(by, y, a), 0], opacity: g.lerp(bar.opacity, 1, a) } } };
  });
}

/** A step that highlights line n and plays animations with it. */
export function step(codeId        , n        , ...anims                      )       {
  return m.play({ runTime: 0.6 }, line(codeId, n), ...anims.filter(Boolean)          );
}

// --- variables box --------------------------------------------------------------------
const varText = (k        , v     , at          )          => m.text(`${k} = ${v}`, { fontSize: 28, at, color: "#9CDCFE" });

/** Steps that show variables in a column: vars("v", { lo: 0, hi: 7 }, { at: [4, 2] }). */
export function vars(id        , kvs                     , { at = [4, 2] }       = {})        {
  return Object.entries(kvs).map(([k, v], i) => {
    const p = [at[0], at[1] - 0.55 * i];
    return m.add(`${id}/${k}`, { ...varText(k, v, p), algo: { at: p } });
  });
}

/** Change a variable's shown value (it flashes yellow). */
export function setVar(id        , k        , v     )       {
  const vid = `${id}/${k}`;
  return m.animation((s, a) => {
    const old = s.mobs[vid];
    if (!old) return s;
    const nw = { ...varText(k, v, old.algo.at), algo: old.algo };
    const mb = a < 0.5 ? old : nw;
    const hot = 1 - Math.abs(2 * a - 1);
    return { ...s, mobs: { ...s.mobs, [vid]: { ...mb, fillColor: g.lerpVec(mb.fillColor , m.rgb("yellow"), hot) } } };
  });
}

// --- grids --------------------------------------------------------------------------------
/** Id of the grid cell [r, c]: "g/r1c2". */
export const cellId = (id        , [r, c]      )         => `${id}/r${r}c${c}`;

function cellPos({ rows, cols, cell, at }      , [r, c]      )           {
  return [at[0] + cell * (c - (cols - 1) / 2), at[1] - cell * (r - (rows - 1) / 2)];
}

const cellKey = ([r, c]      ) => `${r},${c}`;

/**
 * Steps that show a rows x cols grid. Options: cell 0.6, at [x, y], walls [[r, c], ...],
 * labels [[[r, c], "S"], ...] (or an object { "0,0": "S" }).
 */
export function grid(id        , rows        , cols        , { cell = 0.6, at = [0, 0], walls = [], labels = [] }       = {})        {
  const geo = { rows, cols, cell, at };
  const wallSet = new Set((walls          ).map(cellKey));
  const labelList                   = Array.isArray(labels)
    ? labels
    : Object.entries(labels).map(([k, t]) => [k.split(",").map(Number)        , t          ]);
  const out        = [m.add(id, { ...m.tracker(0), algo: geo })];
  const cells        = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push(m.add(cellId(id, [r, c]), m.square({
        side: 0.94 * cell, at: cellPos(geo, [r, c]), strokeWidth: 1, color: "#3a4250",
        fill: wallSet.has(cellKey([r, c])) ? "#555d6b" : "#0f172a", fillOpacity: 1,
      })));
    }
  }
  out.push(cells);
  out.push(labelList.map(([rc, txt]) =>
    m.add(`${id}/label-${rc[0]}-${rc[1]}`, m.text(txt, { fontSize: 45 * cell, at: cellPos(geo, rc), z: 2 }))));
  return out;
}

/** Colour grid cells: visit("g", [[0, 1], [1, 1]], "teal"). */
export function visit(id        , cells        , color     )       {
  const c = m.rgb(color);
  return m.animation((s, a) => {
    let mobs = s.mobs;
    for (const rc of cells) {
      const k = cellId(id, rc);
      const mb = mobs[k];
      if (mb) mobs = { ...mobs, [k]: { ...mb, fillColor: g.lerpVec(mb.fillColor , c, a) } };
    }
    return { ...s, mobs };
  });
}

/**
 * Steps that run breadth-first search on a grid from `start` to `goal` (4 neighbours, walls
 * blocked): each layer lights up, then the shortest path.
 * Options: walls (as given to grid), runTime 0.35 per layer.
 */
export function bfs(id        , rows        , cols        , start      , goal      , { walls = [], runTime = 0.35 }       = {})        {
  const wallSet = new Set((walls          ).map(cellKey));
  const ok = ([r, c]      ) => r > -1 && r < rows && c > -1 && c < cols && !wallSet.has(cellKey([r, c]));
  const nbrs = ([r, c]      )         => ([[r - 1, c], [r, c + 1], [r + 1, c], [r, c - 1]]          ).filter(ok);
  let frontier         = [start];
  const seen = new Set        ([cellKey(start)]);
  const parent = new Map              ();
  const layers           = [];
  for (;;) {
    if (frontier.length === 0 || seen.has(cellKey(goal)) || frontier.some(f => cellKey(f) === cellKey(goal))) {
      layers.push(frontier);
      break;
    }
    const nxt         = [];
    const nxtSeen = new Set        ();
    for (const p of frontier) {
      for (const n of nbrs(p)) {
        if (!seen.has(cellKey(n)) && !nxtSeen.has(cellKey(n))) { nxt.push(n); nxtSeen.add(cellKey(n)); }
      }
    }
    for (const n of nxt) {
      if (!parent.has(cellKey(n))) {
        const p = frontier.find(f => nbrs(f).some(x => cellKey(x) === cellKey(n)));
        if (p) parent.set(cellKey(n), p);
      }
    }
    layers.push(frontier);
    for (const n of nxt) seen.add(cellKey(n));
    frontier = nxt;
  }
  let path                    ;
  if (parent.has(cellKey(goal))) {
    path = [];
    for (let p                   = goal; p; p = parent.get(cellKey(p))) path.unshift(p);
  }
  return [
    ...layers.map(layer => m.play({ runTime }, visit(id, layer, "#1f6f78"))),
    ...(path ? [m.play({ runTime: 0.8 }, visit(id, path, "yellow"))] : []),
  ];
}

m.registerPlugin("clanim.plugin.algo", { codePanel, line, step, vars, setVar, grid, cellId, visit, bfs });
