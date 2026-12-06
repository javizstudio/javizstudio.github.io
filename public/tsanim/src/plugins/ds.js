/**
 * Data structures for clanim: array, stack, heap, tree and graph.
 *
 *     import * as ds from "./plugins/ds.js";
 *
 *     defscene("sorting",
 *       ds.array("a", [5, 2, 8, 1]),            // steps that show it
 *       play(ds.highlight("a", 0), ds.highlight("a", 1)),
 *       play(ds.swap("a", 0, 1)),
 *       play(ds.unhighlight("a", 0), ds.unhighlight("a", 1)));
 *
 * Builders (array, stack, graph, tree, heap) return steps. Operations return animations for
 * `play` (highlight, swap, push, ...) or steps (traverse, heap). Animations find elements by
 * their current index in the scene, so they keep working after swaps, and seeking stays exact.
 *
 * Ids: the parts of a structure `id` are "id/e0" (elements), "id/i0" (index labels),
 * "id/nA" (graph nodes), "id/edge-A-B" (edges), "id/edge-A-B-w" (weights). Graph and tree
 * node labels, which are keywords in the Clojure version, are plain strings.
 *
 * Script commands registered on import: array, pointer, stack, push, pop, graph, tree, heap
 * (plus the verbs the objects they make understand: highlight, swap, set, sort, move,
 * connect, weight, walk, ...).
 */
import * as m from "../clanim/index.js";
import * as g from "../clanim/geom.js";
import * as anim from "../clanim/anim.js";
import * as sc from "../clanim/script.js";
                                                                     

export const palette = { cell: "#0f172a", line: "white", hi: "yellow", visit: "green", edge: "grey" };

                                

// --- shared ----------------------------------------------------------------------
const kid = (id        , ...parts                     )         => `${id}/${parts.join("")}`;

function boxCell(v     , pos          , { cell, font }      )          {
  return m.group([
    m.square({ side: cell, color: palette.line, fill: palette.cell, fillOpacity: 1, strokeWidth: 3 }),
    m.text(String(v), { fontSize: font || 40 * cell, z: 1 }),
  ], { at: pos });
}

function nodeCell(v     , pos          , { r, font }      )          {
  return m.group([
    m.circle({ radius: r, color: palette.line, fill: palette.cell, fillOpacity: 1, strokeWidth: 3 }),
    m.text(String(v), { fontSize: font || 60 * r, z: 1 }),
  ], { at: pos });
}

const putMob = (s       , id        , mb         )        => ({ ...s, mobs: { ...s.mobs, [id]: mb } });
const dropMob = (s       , id        )        => {
  const mobs = { ...s.mobs };
  delete mobs[id];
  return { ...s, mobs };
};

/** Animate the shape (child 0) of element `eid` to a fill colour. */
function recolorShape(s       , eid        , color        , a        )        {
  const mb = s.mobs[eid];
  if (!mb) return s;
  const children = mb.children .slice();
  children[0] = { ...children[0], fillColor: g.lerpVec(children[0].fillColor , m.rgb(color), a) };
  return putMob(s, eid, { ...mb, children });
}

const layout = (s       , id        )                   => s.mobs[id]?.ds;

function atIndex(s       , id        , i        )                     {
  for (const [k, mb] of Object.entries(s.mobs)) {
    if (mb.ds && mb.ds.of === id && mb.ds.index === i) return k;
  }
  return undefined;
}

// --- array -------------------------------------------------------------------------
function slot({ at, cell, vertical }      , i        )           {
  const [x, y] = at;
  return vertical ? [x, y + i * cell] : [x + i * cell, y];
}

/** Steps that show an array. Options: at [x, y] (centre), cell 0.9, indices true. */
export function array(id        , values       , opts                                                                     = {})        {
  const { at = [0, 0], cell = 0.9, indices = true } = opts;
  const n = values.length;
  const x0 = at[0] - cell * ((n - 1) / 2);
  const lay = { at: [x0, at[1]], cell, n, next: n, font: opts.font };
  return [
    m.add(id, { ...m.tracker(0), ds: lay }),
    values.map((v, i) => m.add(kid(id, "e", i), { ...boxCell(v, slot(lay, i), lay), ds: { of: id, index: i, value: v } })),
    indices
      ? Array.from({ length: n }, (_, i) => {
          const [x, y] = slot(lay, i);
          return m.add(kid(id, "i", i), m.text(String(i), { fontSize: 22, color: "grey", at: [x + 0, y + -0.75 * cell] }));
        })
      : undefined,
  ];
}

/** Colour the element at index i (array, stack) or the node `i` (graph, tree). */
export function highlight(id        , i                 , { color = palette.hi }                     = {})       {
  return m.animation((s, a) => recolorShape(s, atIndex(s, id, i          ) ?? kid(id, "n", i), color, a));
}

export function unhighlight(id        , i                 )       {
  return m.animation((s, a) => recolorShape(s, atIndex(s, id, i          ) ?? kid(id, "n", i), palette.cell, a));
}

/** Swap the elements at indices i and j, moving them along arcs. */
export function swap(id        , i        , j        )       {
  return m.animation((s, a) => {
    const ei = atIndex(s, id, i), ej = atIndex(s, id, j), lay = layout(s, id);
    if (!(ei && ej && lay)) return s;
    const pi = slot(lay, i), pj = slot(lay, j);
    const h = a >= 1 ? 0 : 0.9 * lay.cell * Math.sin(g.pi * a);
    const move = (s       , e        , from          , to          , up         )        =>
      putMob(s, e, { ...s.mobs[e], pos: g.v3(g.add(g.lerpVec(from, to, a), [0, up ? h : -h])) });
    let out = move(move(s, ei, pi, pj, true), ej, pj, pi, false);
    if (a >= 1) {
      out = putMob(out, ei, { ...out.mobs[ei], ds: { ...out.mobs[ei].ds, index: j } });
      out = putMob(out, ej, { ...out.mobs[ej], ds: { ...out.mobs[ej].ds, index: i } });
    }
    return out;
  });
}

/** Change the value shown at index i. */
export function setValue(id        , i        , v     )       {
  return m.animation((s, a) => {
    const e = atIndex(s, id, i);
    if (!e) return s;
    const lay = layout(s, id) , old = s.mobs[e];
    const nw = { ...boxCell(v, slot(lay, i), lay), ds: { ...old.ds, value: v } };
    return putMob(s, e, anim.lerpMob(old, nw, a));
  });
}

/** Steps that add a labelled arrow above index i: pointer("p", "a", 0, "i"). */
export function pointer(pid        , id        , i        , label        )        {
  return [
    m.always(pid, (s, _t) => {
      const lay = layout(s, id);
      if (!lay) return undefined;
      const k = s.mobs[kid(pid, "at")]?.value ?? i;
      const [x, y] = slot(lay, k), c = lay.cell;
      return m.group([
        m.arrow([x, y + 1.5 * c], [x, y + 0.6 * c], { color: "yellow", tip: 0.2 }),
        m.text(label, { fontSize: 28, color: "yellow", at: [x, y + 1.8 * c] }),
      ]);
    }),
    m.add(kid(pid, "at"), m.tracker(i)),
  ];
}

/** Slide a pointer to index i. */
export function movePointer(pid        , i        )       {
  return m.setValue(kid(pid, "at"), i);
}

// --- stack -------------------------------------------------------------------------
/** Steps that show a stack, bottom first, growing up. Options: at [x, y] (bottom), cell 0.8. */
export function stack(id        , values       , { at = [0, -2.5], cell = 0.8 }                                   = {})        {
  const lay = { at, cell, n: values.length, next: values.length, vertical: true };
  return [
    m.add(id, { ...m.tracker(0), ds: lay }),
    m.add(kid(id, "base"), m.line([at[0] + -0.7 * cell, at[1] + -0.6 * cell], [at[0] + 0.7 * cell, at[1] + -0.6 * cell], { color: "grey" })),
    values.map((v, i) => m.add(kid(id, "e", i), { ...boxCell(v, slot(lay, i), lay), ds: { of: id, index: i, value: v } })),
  ];
}

/** Drop a new value onto the top of the stack. */
export function push(id        , v     )       {
  return m.animation((s, a) => {
    const lay = layout(s, id);
    if (!lay) return s;
    const { n, next } = lay;
    const e = kid(id, "e", next);
    const top = slot(lay, n);
    const el = { ...boxCell(v, [top[0], top[1] + 2 * lay.cell * (1 - a)], lay), opacity: a, ds: { of: id, index: n, value: v } };
    let out = putMob(s, e, el);
    if (a >= 1) out = putMob(out, id, { ...out.mobs[id], ds: { ...out.mobs[id].ds, n: n + 1, next: next + 1 } });
    return out;
  });
}

/** Lift the top value off the stack. */
export function pop(id        )       {
  return m.animation((s, a) => {
    const lay = layout(s, id);
    const e = lay && lay.n > 0 ? atIndex(s, id, lay.n - 1) : undefined;
    if (!e) return s;
    const n = lay .n;
    if (a >= 1) {
      const out = dropMob(s, e);
      return putMob(out, id, { ...out.mobs[id], ds: { ...out.mobs[id].ds, n: n - 1 } });
    }
    const p = slot(lay , n - 1);
    return putMob(s, e, { ...s.mobs[e], pos: g.v3([p[0], p[1] + 2 * lay .cell * a]), opacity: 1 - a });
  });
}

// --- graph -------------------------------------------------------------------------
/** Id of node k in graph or tree `id`. */
export const nodeId = (id        , k        )         => kid(id, "n", k);
/** Id of the edge a-b (sorted when undirected). */
export function edgeId(id        , a        , b        , directed          )         {
  const [x, y] = directed || a < b ? [a, b] : [b, a];
  return kid(id, "edge-", x, "-", y);
}
const weightId = (eid        )         => `${eid}-w`;

function circleLayout(ks          , [cx, cy]          , r        )                           {
  const out                           = {};
  ks.forEach((k, i) => {
    const t = g.pi / 2 + g.tau * (i / ks.length);
    out[k] = [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  });
  return out;
}

function edgeMob({ pos, directed, r }      , a        , b        , color        )          {
  const pa = pos[a], pb = pos[b];
  const d = g.dist(g.v3(pa), g.v3(pb));
  const u = [pb[0] - pa[0], pb[1] - pa[1]].map(x => x / Math.max(d, 1e-6));
  const p0 = [pa[0] + u[0] * r, pa[1] + u[1] * r], p1 = [pb[0] - u[0] * r, pb[1] - u[1] * r];
  return directed
    ? m.arrow(p0, p1, { color, strokeWidth: 3, tip: 0.22 })
    : m.line(p0, p1, { color, strokeWidth: 3 });
}

function weightMob({ pos }      , a        , b        , w     )          {
  const pa = pos[a], pb = pos[b];
  const mid = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
  const dx = pb[0] - pa[0], dy = pb[1] - pa[1];
  const l = Math.max(1e-6, Math.hypot(dx, dy));
  return m.text(String(w), { fontSize: 26, color: "#FFD580", z: 2, at: [mid[0] + 0.28 * (-dy / l), mid[1] + 0.28 * (dx / l)] });
}

const some = (x     ) => x !== undefined && x !== null;

/**
 * Steps that show a graph.
 *
 *     graph("g", { nodes: ["A", "B", "C"], edges: [["A", "B", 4], ["B", "C"]], directed: false })
 *
 * `nodes` is a list (laid out on a circle) or an object { A: [x, y] }. An edge is [from, to]
 * or [from, to, weight]. Options: at [x, y], radius 2.5 (circle layout), r 0.35 (node size).
 */
export function graph(
  id        ,
  { nodes, edges = [], directed }                                                                                     ,
  { at = [0, 0], radius = 2.5, r = 0.35 }                                                 = {},
)        {
  const pos = Array.isArray(nodes) ? circleLayout(nodes, at, radius) : nodes;
  const lay = { pos, directed: !!directed, r };
  return [
    m.add(id, { ...m.tracker(0), ds: lay }),
    [...edges].map(([a, b, w]) => [
      m.add(edgeId(id, a, b, directed), edgeMob(lay, a, b, palette.edge)),
      some(w) ? m.add(weightId(edgeId(id, a, b, directed)), weightMob(lay, a, b, w)) : undefined,
    ]),
    Object.entries(pos).map(([k, p]) => m.add(nodeId(id, k), nodeCell(k, p, { r }))),
  ];
}

export function highlightNode(id        , k        , { color = palette.hi }                     = {})       {
  return m.animation((s, a) => recolorShape(s, nodeId(id, k), color, a));
}

export const unhighlightNode = (id        , k        )       => highlightNode(id, k, { color: palette.cell });

/** Colour (and thicken) the edge a-b. */
export function highlightEdge(id        , a        , b        , { color = palette.hi }                     = {})       {
  return m.animation((s, t) => {
    const dir = layout(s, id)?.directed;
    const e = edgeId(id, a, b, dir);
    const c = m.rgb(color);
    const paint = (mb         )          => ({
      ...mb,
      strokeColor: g.lerpVec(mb.strokeColor , c, t),
      fillColor: g.lerpVec(mb.fillColor , c, t),
      strokeWidth: g.lerp(mb.strokeWidth , 6, t),
    });
    const mb = s.mobs[e];
    if (!mb) return s;
    return putMob(s, e, mb.kind === "group" ? { ...mb, children: mb.children .map(paint) } : paint(mb));
  });
}

/** Draw a new edge a-b, optionally with a weight. */
export function showEdge(id        , a        , b        , w      )       {
  return m.animation((s, t) => {
    const lay = layout(s, id);
    if (!lay) return s;
    const e = edgeId(id, a, b, lay.directed);
    let out = putMob(s, e, { ...edgeMob(lay, a, b, palette.edge), draw: t });
    if (some(w)) out = putMob(out, weightId(e), { ...weightMob(lay, a, b, w), opacity: t });
    return out;
  });
}

/** Show or change the weight on edge a-b. */
export function setWeight(id        , a        , b        , w     )       {
  return m.animation((s, t) => {
    const lay = layout(s, id);
    if (!lay) return s;
    const wid = weightId(edgeId(id, a, b, lay.directed));
    const nw = weightMob(lay, a, b, w);
    const old = s.mobs[wid];
    return putMob(s, wid, old ? anim.lerpMob(old, nw, t) : { ...nw, opacity: t });
  });
}

/** Steps that walk a path of nodes, lighting each node and the edge into it. */
export function traverse(id        , path          , { color = palette.visit, runTime = 0.5 }                                       = {})         {
  const out         = [m.play({ runTime }, highlightNode(id, path[0], { color }))];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1];
    out.push(m.play({ runTime }, highlightEdge(id, a, b, { color }), highlightNode(id, b, { color })));
  }
  return out;
}

// --- tree --------------------------------------------------------------------------
                                       

/** [label, ...children] -> { label: [x, y] }, leaves spaced evenly, parents centred. */
function treeLayout(t      , { at, dx, dy }                                          )                           {
  let leaves = 0;
  const out                             = [];
  const walk = ([k, ...kids]      , depth        )         => {
    const xs = kids.length ? kids.map(c => walk(c, depth + 1)) : [++leaves];
    const x = (xs[0] + xs[xs.length - 1]) / 2;
    out.push([k, x, depth]);
    return x;
  };
  walk(t, 0);
  const cx = (leaves + 1) / 2;
  return Object.fromEntries(out.map(([k, x, d]) => [k, [at[0] + dx * (x - cx), at[1] - dy * d]]));
}

function treeEdges([k, ...kids]      )                     {
  return [...kids.map(([c]) => [k, c]                    ), ...kids.flatMap(treeEdges)];
}

/**
 * Steps that show a tree: ["root", ["a", ["c"], ["d"]], ["b"]] (labels must be unique).
 * Options: at [x, y] (root), dx 1.2, dy 1.2 spacing, r 0.35.
 */
export function tree(id        , t      , { at = [0, 2.5], dx = 1.2, dy = 1.2, r = 0.35 }                                                          = {})        {
  return graph(id, { nodes: treeLayout(t, { at, dx, dy }), edges: treeEdges(t) }, { r });
}

// --- heap --------------------------------------------------------------------------
function heapPos({ at, dx, dy, depth }      , i        )           {
  const level = Math.floor(Math.log2(i + 1));
  const firstI = Math.pow(2, level) - 1;
  const k = i - firstI, n = Math.pow(2, level);
  const width = dx * Math.pow(2, depth - 1);
  return [at[0] + width * ((k + 0.5) / n - 0.5), at[1] - dy * level];
}

/**
 * Steps that show a binary heap and animate operations on it:
 *
 *     heap("h", [5, 3, 8, 1], [["push", 2], ["pop"], ["push", 9]])
 *
 * Values are inserted one by one (sifting up), then ops run. `max: true` for a max-heap.
 * Options: at [x, y] (root), dx 1.4, dy 1.1, r 0.35, runTime 0.6.
 */
export function heap(
  id        , values          , ops          = [],
  { at = [0, 2.5], dx = 1.4, dy = 1.1, r = 0.35, max, runTime = 0.6 }                                                                                           = {},
)        {
  const allOps          = [...values.map(v => ["push", v]), ...ops];
  let n = 0, mx = 0;
  for (const [op] of allOps) { n = op === "push" ? n + 1 : n - 1; mx = Math.max(mx, n); }
  const depth = 1 + Math.floor(Math.log2(Math.max(1, mx)));
  const lay = { at, dx, dy, depth };
  const p = (i        ) => heapPos(lay, i);
  const better = (a        , b        ) => (max ? a > b : a < b);
  const vid = (k        ) => kid(id, "v", k);
  const eid = (i        ) => kid(id, "edge", i);
  const play = (...anims                      ) => m.play({ runTime }, ...anims.filter(Boolean)          );
  const mv = (e        , i        ) => m.moveTo(e, p(i));
  let hp                     = [];
  let k = 0;
  const steps        = [m.add(id, m.tracker(0))];
  for (const [op, v] of allOps) {
    if (op === "push") {
      let i = hp.length;
      const e = vid(k);
      const q = p(i);
      steps.push(
        m.add(e, nodeCell(v, [q[0] + 0, q[1] + 0.6], { r })),
        play(mv(e, i), i > 0 ? m.create(eid(i), m.line(p(Math.floor((i - 1) / 2)), p(i), { color: "grey", z: -1 })) : undefined));
      hp = [...hp, [e, v]];
      for (;;) {   // sift up
        const par = Math.floor((i - 1) / 2);
        if (!(i > 0 && better(hp[i][1], hp[par][1]))) break;
        steps.push(play(mv(hp[i][0], par), mv(hp[par][0], i)));
        const h2 = hp.slice();
        h2[i] = hp[par]; h2[par] = hp[i];
        hp = h2;
        i = par;
      }
      k++;
    } else if (op === "pop") {
      if (hp.length === 0) continue;
      const lastI = hp.length - 1;
      const [rootE] = hp[0];
      steps.push(play(m.indicate(rootE)));
      steps.push(play(
        m.fadeOut(rootE, { shift: [0, 1] }),
        lastI > 0 ? mv(hp[lastI][0], 0) : undefined,
        lastI > 0 ? m.uncreate(eid(lastI)) : undefined));
      let h                    ;
      if (lastI > 0) { h = hp.slice(0, lastI); h[0] = hp[lastI]; } else h = [];
      let i = 0;
      for (;;) {   // sift down
        const l = 2 * i + 1, rr = 2 * i + 2;
        let best = i;
        for (const c of [l, rr]) if (c < h.length && better(h[c][1], h[best][1])) best = c;
        if (best === i) break;
        steps.push(play(mv(h[i][0], best), mv(h[best][0], i)));
        const h2 = h.slice();
        h2[i] = h[best]; h2[best] = h[i];
        h = h2;
        i = best;
      }
      hp = h;
    } else {
      throw new Error(`heap: unknown op ${op}`);
    }
  }
  return steps;
}

m.registerPlugin("clanim.plugin.ds", {
  array, highlight, unhighlight, swap, setValue, pointer, movePointer, stack, push, pop,
  graph, tree, heap, nodeId, edgeId, highlightNode, unhighlightNode, highlightEdge, showEdge, setWeight, traverse,
});

// --- clanim script commands ---------------------------------------------------------
//   array 5 2 8 1 4 as a          highlight a 0 and 1 [green]   swap a 0 and 1
//   set a 2 to 7                  sort a                         pointer j on a at 0
//   move j to 3                   stack 3 7 as s                 push 9 onto s    pop s
//   graph A-B 4, A-C 2, B-D as g  highlight g A   highlight g A-B   connect g C-D 3
//   weight g A-B 9                walk g A C D                   heap 5 3 8 then pop, push 2
//   tree as t:   (then the labels, indented under their parent)
const stopWords = new Set(["as", "at", "cell", "size", "then", "radius", "over", "slowly", "quickly", "color", "in", "onto", "on", "to", "from"]);

const valueOf = (w        )                  => {
  const n = Number(w);
  return w.length > 0 && Number.isFinite(n) ? n : w;
};

/** 5 2 8, 1 -> [[5, 2, 8, 1], rest]: words up to the first option word. */
function values(ts0          )                    {
  let ts = ts0;
  const out        = [];
  for (;;) {
    const t = ts[0], w = sc.word(t);
    if (t?.p === ",") ts = ts.slice(1);
    else if (t?.w !== undefined && !stopWords.has(w ) && !sc.colorWordsStar(w) && w !== "and") { out.push(valueOf(t.w)); ts = ts.slice(1); }
    else if (w === "and") ts = ts.slice(1);
    else return [out, ts];
  }
}

function indices(ts          , what        )                       {
  const [vs, rest] = values(ts);
  if (vs.length === 0 || vs.some(v => !Number.isInteger(v))) sc.fail(`write the positions as numbers, like: ${what} 0 and 1`);
  return [vs, rest];
}

const atOf = (env        , o      , dflt          )           => (Array.isArray(o.at) ? sc.pt(env, o.at).slice(0, 2) : dflt);

function structure(env        , o      , base        , kind        , fields      )                   {
  const [n, env2] = sc.newName(env, o, base);
  return [n, sc.define(env2, n, { kind, family: true, ...fields })];
}

const setObj = (env        , name        , patch      )         =>
  ({ ...env, objs: { ...env.objs, [name]: { ...env.objs[name], ...patch } } });

                                                                                  

function arrayVerbs()                       {
  return {
    highlight: (env, ob, ts) => {
      if (ts[0]?.w === undefined) return undefined;
      if (typeof valueOf(ts[0].w) !== "number") return undefined;
      const [is, rest] = indices(ts, "highlight a");
      const o = sc.opts(rest, ["color", "over"], "highlight");
      return [env, sc.unit(is.map(i => highlight(ob.id, i, o.color ? { color: o.color } : {})), o.over ?? 0.5)];
    },
    unhighlight: (env, ob, ts) => {
      const [is, rest] = indices(ts, "unhighlight a");
      const o = sc.opts(rest, ["over"], "unhighlight");
      return [env, sc.unit(is.map(i => unhighlight(ob.id, i)), o.over ?? 0.4)];
    },
    swap: (env, ob, ts) => {
      const [is, rest] = indices(ts, "swap a");
      if (is.length !== 2) sc.fail("swap needs two positions: swap a 0 and 3");
      const o = sc.opts(rest, ["over"], "swap");
      const [i, j] = is;
      const vals = ob.values.slice();
      [vals[i], vals[j]] = [ob.values[j], ob.values[i]];
      return [setObj(env, ob.name, { values: vals }), sc.unit([swap(ob.id, i, j)], o.over ?? 0.7)];
    },
    set: (env, ob, ts) => {
      const [[i], rest] = indices(ts, "set a");
      if (sc.word(rest[0]) !== "to") sc.fail("write: set a 2 to 7");
      const [[v], rest2] = values(rest.slice(1));
      const o = sc.opts(rest2, ["over"], "set");
      const vals = ob.values.slice();
      vals[i] = v;
      return [setObj(env, ob.name, { values: vals }), sc.unit([setValue(ob.id, i, v)], o.over ?? 0.5)];
    },
    sort: (env, ob, ts) => {
      const o = sc.opts(ts, ["over"], "sort");
      const t = o.over ?? 0.4, id = ob.id;
      const v        = ob.values.slice();
      const n = v.length;
      const bigger = (a     , b     ) => (typeof a === "number" && typeof b === "number" ? a > b : String(a) > String(b));
      const steps        = [];
      for (let pass = 0; pass < n - 1; pass++) {
        for (let j = 0; j < n - 1 - pass; j++) {
          const sw = bigger(v[j], v[j + 1]);
          if (sw) [v[j], v[j + 1]] = [v[j + 1], v[j]];
          steps.push([
            m.play({ runTime: t }, highlight(id, j), highlight(id, j + 1)),
            sw ? m.play({ runTime: t }, swap(id, j, j + 1)) : undefined,
            m.play({ runTime: t / 2 }, unhighlight(id, j), unhighlight(id, j + 1)),
          ]);
        }
      }
      steps.push(m.play({ runTime: 0.6 }, ...Array.from({ length: n }, (_, i) => highlight(id, i, { color: "green" }))));
      return [setObj(env, ob.name, { values: v }), { steps }];
    },
  };
}

function scriptArray(env0        , ts          )                    {
  const [vs, rest] = values(ts);
  if (vs.length === 0) sc.fail("array needs values: array 5 2 8 1");
  const o = sc.opts(rest, ["as", "at", "size"], "array");
  const [n, env] = structure(env0, o, "array", "ds-array", { values: vs, verbs: arrayVerbs() });
  return [env, { steps: array(sc.mobId(n), vs, { at: atOf(env, o, [0, 0]), cell: o.size ?? 0.9 }) }];
}

function scriptPointer(env0        , ts0          )                    {
  let [pn, ts] = sc.name(ts0);
  if (sc.word(ts[0]) !== "on") sc.fail("write: pointer j on a at 0");
  let an        ;
  [an, ts] = sc.name(ts.slice(1));
  const arr = sc.obj(env0, an);
  if (arr.kind !== "ds-array") sc.fail(`'${an}' is not an array`);
  if (sc.word(ts[0]) === "at") ts = ts.slice(1);
  const [[i], rest] = indices(ts, "pointer j on a at");
  sc.opts(rest, ["color"], "pointer");
  const pid = sc.mobId(pn);
  const env = sc.define(env0, pn, {
    kind: "ds-pointer", family: true, beforeHide: [m.stopAlways(pid)],
    verbs: {
      move: (env        , _ob     , ts          ) => {
        const t = sc.word(ts[0]) === "to" ? ts.slice(1) : ts;
        const [[k], rest] = indices(t, "move j to");
        const o = sc.opts(rest, ["over"], "move");
        return [env, sc.unit([movePointer(pid, k)], o.over ?? 0.4)];
      },
    },
  });
  return [env, { steps: pointer(pid, arr.id, i, pn) }];
}

function scriptStack(env0        , ts          )                    {
  const [vs, rest] = values(ts);
  const o = sc.opts(rest, ["as", "at", "size"], "stack");
  const av = arrayVerbs();
  const [n, env] = structure(env0, o, "stack", "ds-stack", { verbs: { highlight: av.highlight, unhighlight: av.unhighlight } });
  return [env, { steps: stack(sc.mobId(n), vs, { at: atOf(env, o, [0, -2.5]), cell: o.size ?? 0.8 }) }];
}

function stackOf(env        , n        )      {
  const ob = sc.obj(env, n);
  if (ob.kind !== "ds-stack") sc.fail(`'${n}' is not a stack`);
  return ob;
}

function scriptPush(env        , ts          )                    {
  const [[v], rest] = values(ts);
  if (!["onto", "on", "to"].includes(sc.word(rest[0])          )) sc.fail("write: push 9 onto s");
  const [sn, rest2] = sc.name(rest.slice(1));
  const ob = stackOf(env, sn);
  const o = sc.opts(rest2, ["over"], "push");
  return [env, sc.unit([push(ob.id, v)], o.over ?? 0.6)];
}

function scriptPop(env        , ts0          )                    {
  const ts = sc.word(ts0[0]) === "from" ? ts0.slice(1) : ts0;
  const [sn, rest] = sc.name(ts);
  const ob = stackOf(env, sn);
  const o = sc.opts(rest, ["over"], "pop");
  return [env, sc.unit([pop(ob.id)], o.over ?? 0.6)];
}

function edgeOf(w                    )                                        {
  const mt = w === undefined ? null : /^([^\s\->]+)(->|-)([^\s\->]+)$/.exec(w);
  return mt ? [mt[1], mt[3], mt[2] === "->"] : undefined;
}

function graphVerbs()                       {
  return {
    highlight: (env, ob, ts) => {
      const w = ts[0]?.w;
      const o = sc.opts(ts.slice(1), ["color", "over"], "highlight");
      const c = o.color ? { color: o.color } : {};
      if (w === undefined) return undefined;
      const e = edgeOf(w);
      return [env, sc.unit([e ? highlightEdge(ob.id, e[0], e[1], c) : highlightNode(ob.id, w, c)], o.over ?? 0.5)];
    },
    unhighlight: (env, ob, ts) => {
      const n = ts[0]?.w;
      const o = sc.opts(ts.slice(1), ["over"], "unhighlight");
      const e = edgeOf(n);
      return [env, sc.unit([e ? highlightEdge(ob.id, e[0], e[1], { color: palette.edge }) : unhighlightNode(ob.id, String(n))], o.over ?? 0.4)];
    },
    connect: (env, ob, ts) => {
      const e = edgeOf(ts[0]?.w) ?? sc.fail("write: connect g A-B (and a weight if you like)");
      const [[w], rest] = values(ts.slice(1));
      const o = sc.opts(rest, ["over"], "connect");
      return [env, sc.unit([showEdge(ob.id, e[0], e[1], w)], o.over ?? 0.7)];
    },
    weight: (env, ob, ts) => {
      const e = edgeOf(ts[0]?.w) ?? sc.fail("write: weight g A-B 9");
      const [[w], rest] = values(ts.slice(1));
      const o = sc.opts(rest, ["over"], "weight");
      return [env, sc.unit([setWeight(ob.id, e[0], e[1], w)], o.over ?? 0.5)];
    },
    walk: (env, ob, ts) => {
      const [ns, rest] = values(ts);
      const o = sc.opts(rest, ["color", "over"], "walk");
      if (ns.length < 2) sc.fail("write the path: walk g A B C");
      return [env, { steps: traverse(ob.id, ns.map(String), { runTime: o.over ?? 0.5, ...(o.color ? { color: o.color } : {}) }) }];
    },
  };
}

function scriptGraph(env0        , ts0          )                    {
  let ts = ts0;
  const edges                                   = [];
  for (;;) {
    const t = ts[0];
    if (t?.p === ",") { ts = ts.slice(1); continue; }
    const e = edgeOf(t?.w);
    if (!e) break;
    const nxt = ts[1]?.w;
    const w = nxt !== undefined && Number.isFinite(Number(nxt)) ? valueOf(nxt) : undefined;
    edges.push([e[0], e[1], w, e[2]]);
    ts = ts.slice(w !== undefined ? 2 : 1);
  }
  if (edges.length === 0) sc.fail("graph needs edges: graph A-B 4, B-C, C-A");
  const o = sc.opts(ts, ["as", "at", "radius"], "graph");
  const nodes = [...new Set(edges.flatMap(([a, b]) => [a, b]))];
  const [n, env] = structure(env0, o, "graph", "ds-graph", { verbs: graphVerbs() });
  return [env, {
    steps: graph(sc.mobId(n), {
      nodes, edges: edges.map(([a, b, w]) => (w !== undefined ? [a, b, w] : [a, b])), directed: edges.some(e => e[3]),
    }, { at: atOf(env, o, [0, 0]), radius: o.radius ?? 2.5 }),
  }];
}

/** Indented labels -> ["A", ["B", ...], ...]. */
function treeOf(raw        )       {
  const ls                     = raw.split(/\r?\n/).filter(l => l.trim() !== "").map(l => [/^ */.exec(l) [0].length, l.trim()]);
  const build = (ls0                    )         => {
    let rest = ls0;
    const out         = [];
    while (rest.length) {
      const [ind, k] = rest[0];
      let j = 1;
      while (j < rest.length && rest[j][0] > ind) j++;
      out.push([k, ...build(rest.slice(1, j))]);
      rest = rest.slice(j);
    }
    return out;
  };
  const roots = build(ls);
  if (roots.length !== 1) sc.fail("a tree needs one top label, with the others indented under it");
  return roots[0];
}

function scriptTree(env0        , ts          , raw         )                    {
  if (raw === undefined || raw.trim() === "") sc.fail("write the labels indented under `tree as t:`");
  const o = sc.opts(ts, ["as", "at"], "tree");
  const [n, env] = structure(env0, o, "tree", "ds-graph", { verbs: graphVerbs() });
  return [env, { steps: tree(sc.mobId(n), treeOf(raw ), { at: atOf(env, o, [0, 2.6]) }) }];
}

function scriptHeap(env0        , ts0          )                    {
  const [vs, ts1] = values(ts0);
  let ts = ts1;
  const ops          = [];
  if (sc.word(ts[0]) === "then") {
    ts = ts.slice(1);
    for (;;) {
      const w = sc.word(ts[0]);
      if (ts[0]?.p === ",") ts = ts.slice(1);
      else if (w === "pop") { ops.push(["pop"]); ts = ts.slice(1); }
      else if (w === "push") { const [[v]] = values(ts.slice(1, 2)); ops.push(["push", v]); ts = ts.slice(2); }
      else break;
    }
  }
  const o = sc.opts(ts, ["as", "at", "over"], "heap");
  const [n, env] = structure(env0, o, "heap", "ds-heap", {});
  return [env, { steps: heap(sc.mobId(n), vs, ops, { at: atOf(env, o, [0, 2.5]), runTime: o.over ?? 0.6 }) }];
}

for (const [verb, f, raw] of [
  ["array", scriptArray], ["pointer", scriptPointer], ["stack", scriptStack],
  ["push", scriptPush], ["pop", scriptPop], ["graph", scriptGraph],
  ["tree", scriptTree, true], ["heap", scriptHeap],
]                                    ) {
  sc.registerCommand(verb, f, { raw });
}
