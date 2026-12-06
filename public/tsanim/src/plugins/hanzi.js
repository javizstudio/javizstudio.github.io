/**
 * Chinese characters for clanim: write them stroke by stroke in the right order, and morph
 * pictures into the characters they came from.
 *
 *     import * as zh from "./plugins/hanzi.js";
 *
 *     await zh.load("目");                    // browser: fetch the stroke data first (see below)
 *     const mu = zh.data("目");               // stroke data
 *
 *     defscene("eye",
 *       add("eye", zh.pictogram("eye", { at: [-3, 0] })),
 *       zh.write("mu", mu, { at: [3, 0] }),   // steps: one stroke after another
 *       play(transform("eye", zh.character(mu, { at: [-3, 0] }))));
 *
 * Stroke data comes from the npm package hanzi-writer-data (derived from the Make Me a Hanzi
 * project, Arphic Public License): npm install hanzi-writer-data@2.0.1.
 *
 * ## Loading the stroke data
 *
 * The Clojure macros `data` / `data-map` read node_modules/hanzi-writer-data/<char>.json when
 * the code compiles. TypeScript has no compile step, so the data lives in a cache (`known`) and
 * `data(c)` / `dataMap(s)` return from it synchronously. That keeps `stateAt` synchronous.
 *
 *  - `await load("目日山")` fills the cache. In the browser it fetches
 *    "node_modules/hanzi-writer-data/<c>.json" relative to the page (tools/serve.mjs serves
 *    /node_modules); in Node it reads the file with `fs` (loaded lazily, never in the browser).
 *    Already cached characters are skipped. Call it before building scenes, e.g. at the top of a
 *    demo module (top-level await) or in the page script before the demos are imported.
 *  - `data(c)` / `dataMap(s)` use the cache. In Node, a character that is not cached yet is read
 *    synchronously from node_modules, so tests and scripts need no `await`. In the browser it
 *    throws "No stroke data for X ..." with the hint to `await load(...)`.
 *  - `preload(chars)` (alias of `load`) is the name for script/demo code that wants the data
 *    ready: `await preload(allLessonChars)`.
 *  - Script commands (`write 目 ...`) use whatever is cached (plus on-demand reads in Node); a
 *    missing character gives "no stroke data for X in this build".
 *  - `remember(d)` (the macros' `remember!`) puts data you got elsewhere into the cache.
 */
import * as m from "../clanim/index.js";
import * as anim from "../clanim/anim.js";
import * as g from "../clanim/geom.js";
import * as svg from "../clanim/svg.js";
import * as sc from "../clanim/script.js";
                                                         
import * as lessons from "./hanzi-lessons.js";

                                

/** Stroke data of one character. */
                            
               
                                                           
                    
                                                          
                        
                                          
                     
 

// --- stroke data ---------------------------------------------------------------------
/** char -> data, for every character loaded so far. */
export const known = new Map                   ();

/** Remember a character's data (so the playground and script commands can find it). */
export function remember(d           )            {
  known.set(d.char, d);
  return d;
}

const dataFile = (c        ) => `node_modules/hanzi-writer-data/${c}.json`;

function fromJson(c        , text        )            {
  const { strokes, medians, radStrokes } = JSON.parse(text);
  return remember({ char: c, strokes, medians, ...(radStrokes ? { radical: radStrokes } : {}) });
}

const missing = (c        , hint        ) =>
  new Error(`No stroke data for ${c} (${hint}; npm install hanzi-writer-data@2.0.1)`);

const inNode = ()          => typeof process !== "undefined" && !!process.versions?.node;

/** Node's fs, found without import (so the browser never touches node:fs). */
function nodeFs()      {
  return (process       ).getBuiltinModule?.("node:fs");
}

/** Where the data may be in Node: the working directory, then next to this repository's ts/ and root. */
function nodeCandidates(c        )                   {
  return [
    dataFile(c),
    new URL(`../../${dataFile(c)}`, import.meta.url),
    new URL(`../../../${dataFile(c)}`, import.meta.url),
  ];
}

function readNodeSync(c        , fs      = nodeFs())                     {
  if (!fs) return undefined;
  for (const f of nodeCandidates(c)) {
    try { return fs.readFileSync(f, "utf8"); } catch { /* try the next place */ }
  }
  return undefined;
}

/** The data of a character if it is loaded (or, in Node, can be read right now). */
export function tryData(c        )                        {
  const d = known.get(c);
  if (d) return d;
  if (inNode()) {
    const text = readNodeSync(c);
    if (text !== undefined) return fromJson(c, text);
  }
  return undefined;
}

/**
 * Stroke data for one character: data("目") -> { char, strokes: [svgPath, ...], medians: [[[x, y], ...], ...], radical? }.
 * Coordinates are in a 1024 box with y up (from the Make Me a Hanzi project).
 * Synchronous: the character must be loaded (see `load`); in Node it is read on demand.
 */
export function data(c        )            {
  const d = tryData(c);
  if (!d) throw missing(c, inNode() ? "no such file" : "await load(\"" + c + "\") first");
  return d;
}

/** { "目": data, ... } for every character in a string: dataMap("目口日山"). */
export function dataMap(s        )                            {
  return Object.fromEntries([...s].map(c => [c, data(c)]));
}

/**
 * Load the stroke data of every character in `chars` into the cache. Browser: fetch
 * "node_modules/hanzi-writer-data/<c>.json" relative to the page. Node: read the file.
 */
export async function load(chars        )                {
  const todo = [...new Set([...chars])].filter(c => !known.has(c));
  await Promise.all(todo.map(async c => {
    if (inNode()) {
      const fs = nodeFs() ?? await import("node:" + "fs");   // built at run time: never resolved in the browser
      const text = readNodeSync(c, fs);
      if (text === undefined) throw missing(c, "no such file");
      fromJson(c, text);
    } else {
      const url = new URL(dataFile(encodeURIComponent(c)), (globalThis       ).document?.baseURI ?? (globalThis       ).location?.href);
      const r = await fetch(url);
      if (!r.ok) throw missing(c, `HTTP ${r.status} for ${url}`);
      fromJson(c, await r.text());
    }
  }));
}

/** Alias of `load`: the name scripts and demos use to get their characters ready. */
export const preload = load;

// --- characters ---------------------------------------------------------------------
const box = 1024;
const center = [512, 388];        // middle of the character box (data y runs -124 .. 900)

function toScene([x, y]          , size        , [ax, ay]          )           {
  const k = size / box;
  const [cx, cy] = center;
  return [ax + k * (x - cx), ay + k * (y - cy)];
}

/**
 * A character as a group of filled strokes (in stroke order).
 * Options: size 3 (height in scene units), at [x, y], color "white".
 */
export function character({ strokes, medians, char }           , { size = 3, at = [0, 0], color = "white" }       = {})          {
  // built around its own centre, placed with the group's pos (so rotate/scale work in place)
  return {
    ...m.group(strokes.map(d => {
      const { outline, holes } = svg.groupContours(svg.parsePath(d))[0];
      return {
        ...m.polygon(outline.map(p => toScene(p, size, [0, 0])), { color, fillOpacity: 1, strokeWidth: 1 }),
        holes: holes.map(h => h.map(p => [...toScene(p, size, [0, 0]), 0])),
      }           ;
    }), { at }),
    hanzi: { char, medians, size, color },
  };
}

const rateClamp = (x        ) => Math.max(0, Math.min(1, x));

const brushId = (id        , i        ) => `clanim.hanzi/${id}-brush-${i}`;

/** Stroke i: a brush moves along the stroke's centre line, then the stroke fills in. */
function strokeAnim(id        , i        ) {
  return anim.anim((s       , a        ) => {
    const mb = s.mobs[id];
    if (!mb) return s;
    const { medians, size, color } = mb.hanzi;
    const at = mb.pos;
    const bid = brushId(id, i);
    const fill = rateClamp((a - 0.65) / 0.35);
    const children = mb.children .slice();
    children[i] = { ...children[i], opacity: fill };
    const mobs = { ...s.mobs, [id]: { ...mb, children } };
    if (a < 1) {
      mobs[bid] = {
        ...m.path(medians[i].map((p          ) => toScene(p, size, at)), { color, strokeWidth: 100 * (size / box) * 95, detail: 64 }),
        draw: Math.min(1, a / 0.7), opacity: 1 - fill, z: 1,
      };
    }
    if (a >= 1) delete mobs[bid];
    return { ...s, mobs };
  }, { rate: "linear" });
}

/**
 * Steps that write a character stroke by stroke, in stroke order.
 * Options as for `character`, plus strokeTime 0.6 (seconds per stroke).
 */
export function write(id        , d           , opts       = {})        {
  const { strokeTime = 0.6 } = opts;
  const ch = character(d, opts);
  return [
    m.add(id, { ...ch, children: ch.children .map(c => ({ ...c, opacity: 0 })) }),
    ...ch.children .map((_, i) => m.play({ runTime: strokeTime }, strokeAnim(id, i))),
  ];
}

/** Colour stroke i of a written character (e.g. to point at the radical). */
export function highlightStroke(id        , i        , color      = "yellow") {
  return m.inPart(id, i, tmp => m.setColor(tmp, color));
}

// --- pictograms: simple drawings of what early characters showed ---------------------
/**
 * A simple drawing of the thing a character came from: "eye" (目), "mouth" (口), "sun" (日),
 * "mountain" (山), "person" (人), "tree" (木), "moon" (月).
 * Options: size 3, at [x, y], color "white".
 */
export function pictogram(kind        , { size = 3, at = [0, 0], color = "white" }       = {})          {
  return { ...pictogramStar(kind, size / 3, color), pos: [at[0] ?? 0, at[1] ?? 0, 0] };
}

function pictogramStar(kind        , k        , color        )          {
  const at = [0, 0];
  const [ax, ay] = at;
  const p = (pts            ) => pts.map(([x, y]) => [ax + k * x, ay + k * y]);
  const st = { color, strokeWidth: 5 };
  switch (kind) {
    case "eye": return m.group([
      m.ellipse({ ...st, width: k * 3, height: k * 1.6, at }),
      m.circle({ ...st, radius: k * 0.5, at, fillOpacity: 0.8 }),
      m.dot({ radius: k * 0.15, at, color: "black" })]);
    case "mouth": return m.group([
      m.ellipse({ ...st, width: k * 2.4, height: k * 1.2, at }),
      m.path(p([[-1, 0], [-0.5, 0.2], [0, 0.25], [0.5, 0.2], [1, 0]]), st)]);
    case "sun": return m.group([
      m.circle({ ...st, radius: k * 1.2, at }),
      m.dot({ radius: k * 0.18, at, color })]);
    case "mountain": return m.group([
      m.path(p([[-1.6, -1], [-0.9, 0.1], [-0.5, -0.4], [0, 1.2], [0.5, -0.4], [0.9, 0.1], [1.6, -1]]), st),
      m.line(p([[-1.6, -1]])[0], p([[1.6, -1]])[0], st)]);
    case "person": return m.group([
      m.circle({ ...st, radius: k * 0.35, at: p([[0.15, 1.1]])[0] }),
      m.path(p([[0.15, 0.75], [0, 0.1], [-0.9, -1.2]]), st),
      m.path(p([[0, 0.1], [0.9, -1.2]]), st)]);
    case "tree": return m.group([
      m.line(p([[0, -1.3]])[0], p([[0, 1.3]])[0], st),
      m.line(p([[-1.3, 0.5]])[0], p([[1.3, 0.5]])[0], st),
      m.path(p([[0, 0.3], [-1.1, -0.9]]), st), m.path(p([[0, 0.3], [1.1, -0.9]]), st),
      m.path(p([[0, -1.3], [-0.5, -1.6]]), st), m.path(p([[0, -1.3], [0.5, -1.6]]), st)]);
    case "moon": {
      const outer             = [], inner             = [];
      for (let t = 0; t <= 32; t++) {
        const a = -0.45 * Math.PI + 0.9 * Math.PI * (t / 32);
        outer.push([1.2 * Math.cos(a), 1.2 * Math.sin(a)]);
      }
      for (let t = 32; t >= 0; t--) {
        const a = -0.45 * Math.PI + 0.9 * Math.PI * (t / 32);
        inner.push([1.2 * Math.cos(a) - 0.6, 1.0 * Math.sin(a)]);
      }
      return m.group([m.path([...p(outer), ...p(inner)], st)]);
    }
    default: throw new Error(`no pictogram for ${kind}`);
  }
}

// --- drawings from data, and ready-made lessons -----------------------------------
function catmull(pts            )             {
  const n = pts.length;
  const p = (i        ) => pts[Math.max(0, Math.min(n - 1, i))];
  const out             = [];
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < 12; s++) {
      const t = s / 12;
      const [p0, p1, p2, p3] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
      const f = (a        , b        , c        , d        ) =>
        0.5 * ((2 * b) + t * (c - a) + t * t * ((2 * a) + (-5 * b) + (4 * c) - d) + t * t * t * (-a + (3 * b) + (-3 * c) + d));
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[n - 1]);
  return out;
}

/**
 * A group from drawing data (see hanzi-lessons.ts), built around its centre and placed at `at`.
 * Options: size 3, at, color "white".
 */
export function drawing(spec                , { size = 3, at = [0, 0], color = "white" }       = {})          {
  const k = size / 3;
  const p = ([x, y]          ) => [k * x, k * y];
  const st = { color, strokeWidth: 5 };
  const prim = ([op, ...args]              )          => {
    switch (op) {
      case "line": return m.line(p(args[0]), p(args[1]), st);
      case "path": return m.path(args[0].map(p), st);
      case "curve": return m.path(catmull(args[0]).map(p), st);
      case "closed": return m.polygon(args[0].map(p), st);
      case "fill": return m.polygon(args[0].map(p), { ...st, fillOpacity: 0.8 });
      case "circle": return m.circle({ ...st, radius: k * args[1], at: p(args[0]) });
      case "disc": return m.circle({ ...st, radius: k * args[1], at: p(args[0]), fillOpacity: 1 });
      case "ellipse": { const [c, w, h] = args; return m.ellipse({ ...st, width: k * w, height: k * h, at: p(c) }); }
      case "arc": {
        const [c, r, a0, a1] = args;
        const pc = p(c);
        return m.path(Array.from({ length: 49 }, (_, i) => {
          const a = (Math.PI / 180) * (a0 + (a1 - a0) * (i / 48));
          return [pc[0] + k * r * Math.cos(a), pc[1] + k * r * Math.sin(a)];
        }), st);
      }
      case "rect": { const [c, w, h] = args; return m.rectangle({ ...st, width: k * w, height: k * h, at: p(c) }); }
      default: throw new Error(`unknown drawing primitive ${op}`);
    }
  };
  return { ...m.group(spec.map(prim)), pos: [at[0] ?? 0, at[1] ?? 0, 0] };
}

// --- pinyin with tone colours and contours; stroke numbers -----------------------------------
/** Tone 1 red, 2 orange, 3 green, 4 blue, neutral grey (like Pleco and Hanping). */
export const toneColors                         = { 1: "#FC6255", 2: "#FF862F", 3: "#83C167", 4: "#58C4DD", 5: "#9AA0A6" };

const toneMarks                     = [
  [1, "āēīōūǖĀĒĪŌŪǕ"], [2, "áéíóúǘÁÉÍÓÚǗ"], [3, "ǎěǐǒǔǚǍĚǏǑǓǙ"], [4, "àèìòùǜÀÈÌÒÙǛ"],
];

/** The tone of a pinyin syllable: 1-4 from its mark (or a final digit, ma3), else 5 (neutral). */
export function tone(syl        )         {
  for (const [t, cs] of toneMarks) if ([...syl].some(c => cs.includes(c))) return t;
  const d = /[1-5]$/.exec(syl);
  return d ? parseInt(d[0]) : 5;
}

// pitch, 1 (low) to 5 (high), along the syllable (Chao tone letters)
const toneContours                             = {
  1: [[0, 5], [1, 5]], 2: [[0, 3], [1, 5]], 3: [[0, 2], [0.45, 1], [1, 4]], 4: [[0, 5], [1, 1]], 5: [[0.4, 3], [0.6, 3]],
};

/**
 * Pinyin in tone colours, a pitch contour drawn over each syllable (contours: false to leave
 * them out). "shān shuǐ" is two syllables. Options: size 40, at [x, y].
 */
export function pinyin(py        , { size = 40, at = [0, 0], contours = true }       = {})          {
  const syls = py.trim().split(/[\s']+/).filter(s => s.trim() !== "");
  const em = size * 0.0125;
  const parts = syls.map(syl => {
    const t = tone(syl), c = toneColors[t];
    const w = 0.55 * em * syl.length, h = 0.45 * em;
    const txt = m.text(syl, { fontSize: size, color: c });
    const kids = [txt];
    if (contours) {
      kids.push(m.path(toneContours[t].map(([u, p]) => [w * (u - 0.5), 0.75 * em + h * ((p - 1) / 4)]), { color: c, strokeWidth: 3 }));
    }
    return m.group(kids);
  });
  return m.centeredAt(m.group(m.arrange(parts, "right", { buff: 0.35 * em })), at);
}

/**
 * Numbers 1, 2, 3 ... at the start of each stroke of a character mobject (from `character` or
 * `write`), in its place. Options: color "yellow", fontSize 22.
 */
export function strokeNumbers(ch         , { color = "yellow", fontSize = 22 }       = {})          {
  const { pos, scale, children } = ch;
  const { medians, size } = ch.hanzi;
  const off = children?.[0]?.pos ?? [0, 0, 0];
  const k = scale ?? 1;
  return {
    ...m.group(medians.map((med            , i        ) => {
      const [x, y] = toScene(med[0], size, [0, 0]);
      return m.text(String(i + 1), { fontSize, color, z: 3, at: [k * (x + off[0] + -0.12), k * (y + off[1] + 0.12)] });
    })),
    pos,
  };
}

const plainMap                         = {
  "ā": "a", "á": "a", "ǎ": "a", "à": "a", "ē": "e", "é": "e", "ě": "e", "è": "e", "ī": "i", "í": "i", "ǐ": "i", "ì": "i",
  "ō": "o", "ó": "o", "ǒ": "o", "ò": "o", "ū": "u", "ú": "u", "ǔ": "u", "ù": "u", "ǚ": "v", "ü": "v", "ǜ": "v", "ǘ": "v",
};
const plainPinyin = (py        ) => [...py].map(c => plainMap[c] ?? c).join("");

/** Scene name for lesson number n: "zh-012-mu". */
export function lessonName(n        , { pinyin: py }                    )         {
  return `zh-${String(n).padStart(3, "0")}-${plainPinyin(py)}`;
}

/** Data lookup for `lesson`: an object (dataMap) or a function. */
                                                                             

/**
 * Steps for one lesson from hanzi-lessons.ts. `zi` maps characters to stroke data
 * (dataMap(...), or a function). A pictograph lesson draws the picture, morphs it into the
 * character, writes the character in stroke order and shows pinyin and meaning. A compound
 * lesson writes the parts and joins them.
 * Options: number (shown in the title), voice true (English narration plus a Mandarin voice
 * reading the character).
 */
export function lesson(entry                , zi    , { number, voice }       = {})        {
  const { char, pinyin: py, meaning, pic, parts, story } = entry;
  const get = (c        )            => {
    const d = typeof zi === "function" ? zi(c) : zi[c];
    if (!d) throw missing(c, "load it first with `await load(...)`");
    return d;
  };
  const d = get(char);
  const ttl = m.title(`${number ? `${number}. ` : ""}${char}   ${py}   ${meaning}`, { fontSize: 34 });
  const label = m.group(m.arrange([pinyin(py, { size: 40 }), m.text(`· ${meaning}`, { fontSize: 40 })], "right", { buff: 0.3, at: [3, -2.3] }));
  const sayZh = (steps     ) => (voice ? m.voiceover({ text: char, lang: "zh-CN", rate: 0.8, caption: `${char}  ${py}` }, steps) : steps);
  const sayEn = (txt        , steps     ) => (voice ? m.voiceover({ text: txt, lang: "en-US" }, steps) : steps);
  if (pic) {
    return [
      m.play({ runTime: 0.8 }, m.write("title", ttl)),
      sayEn(`This picture means ${meaning}.`, [
        m.play({ runTime: 1.5 }, m.create("pic", drawing(pic, { size: 3, at: [-3.2, 0.2] }))),
        m.play({ runTime: 0.6 }, m.fadeIn("meaning", m.text(meaning, { fontSize: 34, at: [-3.2, -2.2] }), { shift: [0, -0.3] })),
      ]),
      m.wait(0.3),
      sayEn("Over time, it became a character.", [
        m.play({ runTime: 1.6 }, m.transform("pic", character(d, { at: [-3.2, 0.2], color: "yellow" }))),
      ]),
      sayZh([write("zi", d, { at: [3, 0.2], size: 3.4, strokeTime: 0.45 }), m.play({ runTime: 0.8 }, m.write("label", label))]),
      m.wait(1.5),
    ];
  }
  const [a, b] = parts ;
  return [
    m.play({ runTime: 0.8 }, m.write("title", ttl)),
    sayEn(`${story}.`, [
      write("a", get(a), { at: [-4.6, 0.2], size: 2.4, strokeTime: 0.3 }),
      m.play({ runTime: 0.4 }, m.fadeIn("plus", m.text("+", { fontSize: 60, at: [-3, 0.2] }))),
      write("b", get(b), { at: [-1.4, 0.2], size: 2.4, strokeTime: 0.3 }),
      m.play({ runTime: 0.6 }, m.fadeIn("story", m.text(story , { fontSize: 28, at: [-3, -2.2] }))),
    ]),
    sayZh([
      m.play({ runTime: 1.6 },
        m.transform("a", character(d, { at: [3, 0.2], size: 3.4, color: "yellow" })),
        m.transform("b", character(d, { at: [3, 0.2], size: 3.4, color: "yellow" })),
        m.fadeOut("plus")),
      m.removeMob("b"),
      m.play({ runTime: 0.8 }, m.write("label", label)),
    ]),
    m.wait(1.5),
  ];
}

m.registerPlugin("clanim.plugin.hanzi", {
  character, write, highlightStroke, pictogram, drawing, lesson, lessonName,
  // the playground looks characters up in the cache (loaded by `load`; read on demand in Node)
  data, dataMap, load, pinyin, tone,
}, { alias: "zh" });

// --- clanim script commands ---------------------------------------------------------
//   write 目 at 3, 0 [size 3] [yellow] [stroke 0.5s] as mu   (stroke by stroke)
//   character 目 at 3, 0 as mu                                 (all at once)
//   picture eye as pic      picture 马                         (a drawing; see `pictogram` / lessons)
//   change pic to 目         highlight mu stroke 2              lesson 日
const kinds = new Set(["eye", "mouth", "sun", "mountain", "person", "tree", "moon"]);

/** Read one Chinese character token -> [its data, rest]. */
function charOf(ts          )                        {
  const c = ts[0]?.w;
  if (!(c !== undefined && /^[\u3400-\u9fff\uf900-\ufaff]$/.test(c))) sc.fail("expected one Chinese character, like 目");
  const d = tryData(c );
  if (!d) sc.fail(`no stroke data for ${c} in this build (${known.size} characters are loaded)`);
  return [d , ts.slice(1)];
}

const strokeVerbs                                                                                        = {
  highlight: (env, ob, ts) => {
    if (sc.word(ts[0]) !== "stroke") return undefined;
    const [i, r] = sc.number(ts.slice(1), "stroke");
    const o = sc.opts(r, ["color", "over"], "highlight stroke");
    return [env, sc.unit([highlightStroke(ob.id, i - 1, o.color ?? "yellow")], o.over ?? 0.6)];
  },
};

/** `stroke 0.5s` anywhere in the tokens -> [seconds | undefined, tokens without it]. */
function strokeTime(ts          )                                 {
  const i = ts.findIndex(t => sc.word(t) === "stroke");
  if (i < 0) return [undefined, ts];
  const [d, r] = sc.duration(ts.slice(i + 1));
  return [d, [...ts.slice(0, i), ...r]];
}

sc.registerNoun("character", (_env, ts0) => {
  const [d, ts] = charOf(ts0);
  const o = sc.opts(ts, ["as", "at", "rel", "color", "size", "over", "enter"], "character");
  return [o, character(d, { size: o.size ?? 3, color: o.color ?? "white" }), { verbs: strokeVerbs }];
});

sc.registerNoun("picture", (_env, ts) => {
  const w = ts[0]?.w;
  const pic = w !== undefined ? lessons.all.find(e => e.char === w)?.pic : undefined;
  if (!(w !== undefined && kinds.has(w)) && !pic) {
    sc.fail(`no picture for '${w}'; try ${[...kinds].sort().join(", ")}, or a character with a lesson drawing, like 马`);
  }
  const o = sc.opts(ts.slice(1), ["as", "at", "rel", "color", "size", "over", "enter"], "picture");
  const opt = { size: o.size ?? 3, color: o.color ?? "white" };
  return [o, kinds.has(w ) ? pictogram(w , opt) : drawing(pic , opt)];
});

// --- lesson templates ----------------------------------------------------------------
const entryOf = (c        ) => lessons.all.find(e => e.char === c);

/** Pinyin (tone colours) and meaning under a character, from the lessons or given text. */
function captionFor(c        , given                      , at          )                      {
  const e = entryOf(c);
  const py = given?.[0] ?? e?.pinyin, mn = given?.[1] ?? e?.meaning;
  if (!(py || mn)) return undefined;
  const kids = [
    py ? pinyin(py, { size: 36 }) : undefined,
    mn ? m.text(`${py ? "· " : ""}${mn}`, { fontSize: 34 }) : undefined,
  ].filter(Boolean)             ;
  return m.group(m.arrange(kids, "right", { buff: 0.25, at }));
}

const strings = (ts          )                       => [ts.filter(t => t.str !== undefined).map(t => t.str ), ts.filter(t => t.str === undefined)];

/** A fresh object name -> [mobject id, name, env]. */
function named(env        , base        )                           {
  const [n, env2] = sc.newName(env, {}, base);
  return [sc.mobId(n), n, env2];
}

/** compare 日 月: both written side by side, with pinyin and meaning. */
function compareCmd(env0        , ts0          )                    {
  const [a, ts1] = charOf(ts0);
  const [b, ts] = charOf(sc.word(ts1[0]) === "and" ? ts1.slice(1) : ts1);
  sc.opts(ts, [], "compare");
  let env = env0;
  let ia        , na        , ib        , nb        , iv        , nv        , ica        , icb        ;
  [ia, na, env] = named(env, "left");
  [ib, nb, env] = named(env, "right");
  [iv, nv, env] = named(env, "vs");
  [ica, , env] = named(env, "left-caption");
  [icb, , env] = named(env, "right-caption");
  const capA = captionFor(a.char, undefined, [-3.2, -2.2]), capB = captionFor(b.char, undefined, [3.2, -2.2]);
  const vs = () => m.text("vs", { fontSize: 40, at: [0, 0.4], color: "grey" });
  env = sc.define(env, na, { kind: "shape", mob: character(a, { at: [-3.2, 0.4], size: 3 }) });
  env = sc.define(env, nb, { kind: "shape", mob: character(b, { at: [3.2, 0.4], size: 3 }) });
  env = sc.define(env, nv, { kind: "shape", mob: vs() });
  env = sc.define(env, ica, { kind: "shape", mob: capA });
  env = sc.define(env, icb, { kind: "shape", mob: capB });
  return [env, {
    steps: [
      ...write(ia, a, { at: [-3.2, 0.4], size: 3, strokeTime: 0.35 }),
      m.play({ runTime: 0.5 }, m.fadeIn(iv, vs())),
      ...write(ib, b, { at: [3.2, 0.4], size: 3, strokeTime: 0.35 }),
      m.play({ runTime: 0.8 }, ...[capA ? m.fadeIn(ica, capA) : undefined, capB ? m.fadeIn(icb, capB) : undefined].filter(Boolean)         ),
    ],
  }];
}

/** radical 好: write it, then light up the radical's strokes and show the parts. */
function radicalCmd(env0        , ts0          )                    {
  const [d, ts] = charOf(ts0);
  const o = sc.opts(ts, ["color"], "radical");
  let env = env0;
  let id        , n        , il        ;
  [id, n, env] = named(env, "zi");
  [il, , env] = named(env, "radical-label");
  const rad = d.radical;
  const e = entryOf(d.char);
  const label = m.text(
    e?.parts ? `${d.char} = ${e.parts.join(" + ")}${e.story ? `   ${e.story}` : ""}`
      : e?.meaning ? `${d.char} · ${e.meaning}   (radical in colour)`
      : "the radical, in colour",
    { fontSize: 34, at: [0, -2.6] });
  if (!rad?.length) sc.fail(`no radical data for ${d.char}`);
  env = sc.define(env, n, { kind: "shape", mob: character(d, { at: [0, 0.5], size: 3.6 }), verbs: strokeVerbs });
  env = sc.define(env, il, { kind: "shape", mob: label });
  return [env, {
    steps: [
      ...write(id, d, { at: [0, 0.5], size: 3.6, strokeTime: 0.35 }),
      m.play({ runTime: 1 }, ...rad .map(i => highlightStroke(id, i, o.color ?? "orange"))),
      m.play({ runTime: 0.8 }, m.write(il, label)),
    ],
  }];
}

/** write along 目: a faint guide, then each stroke numbered and drawn slowly, with a pause. */
function writeAlong(env0        , ts0          )                    {
  const [st, ts1] = strokeTime(ts0);
  const [d, ts] = charOf(ts1);
  const o = sc.opts(ts, ["as", "size"], "write along");
  const size = o.size ?? 3.6, at = [0, 0.2];
  let [n, env] = sc.newName(env0, o, "zi");
  const id = sc.mobId(n);
  let ig        , ng        ;
  [ig, ng, env] = named(env, "guide");
  const nums = strokeNumbers(character(d, { size, at }));
  const guide = { ...character(d, { size, at, color: "grey" }), opacity: 0.18 };
  const [w0, ...strokes] = write(id, d, { at, size, strokeTime: st ?? 0.9 });
  env = sc.define(env, n, { kind: "shape", mob: character(d, { size, at }), verbs: strokeVerbs });
  env = sc.define(env, ng, {
    kind: "shape", mob: guide,
    extraIds: nums.children .map((_, i) => `${n}-num${i}`),
  });
  return [env, {
    steps: [
      m.play({ runTime: 0.6 }, m.fadeIn(ig, guide)),
      w0,
      ...strokes.flatMap((step, i) => [
        m.play({ runTime: 0.3 }, m.fadeIn(`${n}-num${i}`, nums.children [i])),
        step,
        m.wait(0.8),
      ]),
    ],
  }];
}

/** quiz 目 (or quiz 目 "mù" "eye"): the character, a 3-2-1 countdown, then the answer. */
function quizCmd(env0        , ts0          )                    {
  const [d, ts1] = charOf(ts0);
  const [given, ts] = strings(ts1);
  const o = sc.opts(ts, ["over"], "quiz");
  const cap = captionFor(d.char, given, [0, -2.4])
    ?? sc.fail(`no lesson data for ${d.char}; write: quiz ${d.char} "pinyin" "meaning"`);
  let env = env0;
  let id        , n        , iq        , ic        , ia        , na        ;
  [id, n, env] = named(env, "zi");
  [iq, , env] = named(env, "question");
  [ic, , env] = named(env, "count");
  [ia, na, env] = named(env, "answer");
  const ch = character(d, { at: [0, 0.6], size: 3.6 });
  const num = (k        ) => m.text(String(k), { fontSize: 72, color: "yellow", at: [4.5, 0.6] });
  const per = (o.over ?? 3) / 3;
  env = sc.define(env, n, { kind: "shape", mob: ch, verbs: strokeVerbs });
  env = sc.define(env, na, { kind: "shape", mob: cap });
  return [env, {
    steps: [
      m.play({ runTime: 0.8 }, m.fadeIn(id, ch)),
      m.play({ runTime: 0.6 }, m.write(iq, m.text("What does it mean?", { fontSize: 36, at: [0, -2.4] }))),
      m.play({ runTime: 0.3 }, m.fadeIn(ic, num(3))),
      [2, 1].map(k => [m.wait(per - 0.3), m.play({ runTime: 0.3 }, m.transform(ic, num(k)))]),
      m.wait(per - 0.3),
      m.play({ runTime: 0.4 }, m.fadeOut(ic), m.fadeOut(iq)),
      m.play({ runTime: 0.8 }, m.fadeIn(ia, cap), m.indicate(id)),
    ],
  }];
}

for (const [v, f] of [["compare", compareCmd], ["radical", radicalCmd], ["quiz", quizCmd]]                          ) {
  sc.registerCommand(v, f);
}

sc.registerCommand("write", (env, ts0) => {
  if (sc.word(ts0[0]) === "along") return writeAlong(env, ts0.slice(1));
  const [st, ts1] = strokeTime(ts0);
  const [d, ts] = charOf(ts1);
  const o = sc.opts(ts, ["as", "at", "rel", "color", "size"], "write");
  const opt = { size: o.size ?? 3, color: o.color ?? "white" };
  const placed = sc.place(env, character(d, opt), o);
  const [n, env2] = sc.newName(env, o, "zi");
  const at = placed.pos.slice(0, 2);
  return [
    sc.define(env2, n, { kind: "shape", mob: placed, verbs: strokeVerbs }),
    { steps: write(sc.mobId(n), d, { ...opt, at, ...(st !== undefined ? { strokeTime: st } : {}) }) },
  ];
});

sc.registerNoun("pinyin", (_env, ts) => {
  const py = ts[0]?.str ?? sc.fail("write: pinyin \"mù\" below mu");
  const o = sc.opts(ts.slice(1), ["as", "at", "rel", "size", "plain", "over", "enter"], "pinyin");
  return [o, pinyin(py, { size: o.size ?? 40, contours: !o.plain })];
});

sc.registerCommand("count", (env, ts0) => {
  let ts = sc.word(ts0[0]) === "strokes" ? ts0.slice(1) : sc.fail("write: count strokes of mu");
  if (sc.word(ts[0]) === "of") ts = ts.slice(1);
  const [n, rest] = sc.name(ts);
  const ob = sc.obj(env, n);
  if (!ob.mob?.hanzi) sc.fail(`'${n}' is not a Chinese character`);
  const o = sc.opts(rest, ["as", "color", "over"], "count strokes");
  const nums = strokeNumbers(ob.mob, o.color ? { color: o.color } : {});
  const base = `${ob.name}-numbers`;
  const [nn, env2] = o.as !== undefined || env.objs[base] ? sc.newName(env, o, base) : [base, env];
  const id = sc.mobId(nn);
  const k = nums.children .length;
  return [
    sc.define(env2, nn, { kind: "shape", mob: nums }),
    sc.unit(
      [m.animation((st, a) => {                       // the numbers appear one after another
        const mb = st.mobs[id];
        if (!mb) return st;
        const children = mb.children .map((c, i) => ({ ...c, opacity: rateClamp(a * k - i) }));
        return { ...st, mobs: { ...st.mobs, [id]: { ...mb, children } } };
      }, { rate: "linear" })],
      o.over ?? Math.max(1, 0.35 * k),
      { pre: [m.add(id, { ...nums, children: nums.children .map(c => ({ ...c, opacity: 0 })) })] }),
  ];
});

sc.registerCommand("lesson", (env, ts) => {
  const c = ts[0]?.w;
  const e = lessons.all.find(x => x.char === c)
    ?? sc.fail(`there is no lesson for '${c}' (${lessons.all.length} lessons, e.g. 日 月 山 明 休)`);
  const o = sc.opts(ts.slice(1), ["as"], "lesson");
  const [n, env2] = sc.newName(env, o, "lesson");
  return [
    sc.define(env2, n, { kind: "lesson", extraIds: ["title", "pic", "meaning", "zi", "label", "a", "b", "plus", "story"] }),
    { steps: lesson(e, tryData, { voice: true }) },
  ];
});
