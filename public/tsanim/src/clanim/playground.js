/**
 * In-browser playground: edit clanim code (JavaScript) or a clanim script on the left, see it
 * run on the right. The code is evaluated in the page (clanim/sandbox); no server or compiler
 * is needed beyond the static files. Open playground.html.
 *
 * Keys: Ctrl+Enter run, Ctrl+S save, Ctrl+O open, Ctrl+Shift+Enter send the selection (or the
 * line) to the REPL, which evaluates it in the page's sandbox and shows the result, F1 help.
 * Click a line number to jump the animation to that line (scripts). The text is kept in the
 * browser between visits.
 *
 * This module touches no DOM at import (tests import it for its pure helpers).
 */
import * as sandbox from "./sandbox.js";
import * as script from "./script.js";
import * as editor from "./editor.js";
import * as recorder from "./recorder.js";
import * as inspector from "./inspector.js";
import * as player from "./player.js";
import { plugins } from "./plugins.js";
                                        

                                                                    

export const helloExample =
  'scene(\n  play(write("t", title("Hello, playground"))),\n' +
  '  play(create("c", circle({ radius: 1.5, color: "blue", fillOpacity: 0.5 }))),\n' +
  '  play(transform("c", star({ outer: 2, color: "gold", fillOpacity: 0.5 }))),\n' +
  '  play(rotate("c", tau / 4), shift("c", [2, 0])),\n' +
  '  play(indicate("c")))';

/** [[group, name, source] ...]: the examples. The demo sources are fetched when the page starts. */
export const examples            = [["Start", "hello", helloExample]];

// --- example sources, read at run time -------------------------------------------------------------
/** Index just after the statement or bracketed form that starts at `start` (strings and comments skipped). */
export function formEnd(s        , start        )         {
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < s.length && s[i] !== c; i++) if (s[i] === "\\") i++;
    } else if (c === "/" && s[i + 1] === "/") {
      while (i < s.length && s[i] !== "\n") i++;
    } else if (c === "/" && s[i + 1] === "*") {
      i = s.indexOf("*/", i + 2) + 1;
      if (i === 0) return s.length;
    } else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) {
      depth--;
      if (depth === 0 && c === "}" && /^(?:function|class|async)/.test(s.slice(start))) return i + 1;
      if (depth < 0) return i;
    } else if (depth === 0 && c === ";") return i + 1;
  }
  return s.length;
}

/** The end of a `defscene(` call that starts at `start`: just after its closing bracket. */
function callEnd(s        , start        )         {
  const open = s.indexOf("(", start);
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < s.length && s[i] !== c; i++) if (s[i] === "\\") i++;
    } else if (c === "/" && s[i + 1] === "/") {
      while (i < s.length && s[i] !== "\n") i++;
    } else if (c === "/" && s[i + 1] === "*") {
      i = s.indexOf("*/", i + 2) + 1;
      if (i === 0) return s.length;
    } else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") { depth--; if (depth === 0) return i + 1; }
  }
  return s.length;
}

/** The text with the common left margin removed. */
function dedent(s        )         {
  const ls = s.split("\n");
  const k = Math.min(...ls.filter(l => l.trim() !== "").map(l => /^ */.exec(l) [0].length));
  return ls.map(l => l.slice(Math.min(k, l.length - l.trimStart().length))).join("\n").trim();
}

/**
 * [[group, name, source] ...] for every defscene of a demo source (TypeScript or the JavaScript
 * made from it), rewritten as playground code: defscene("name", ...) -> scene(...).
 * A `// --- Section ---` comment above a scene adds the section to its group.
 * Top-level `const` / `function` / `class` statements (data the scenes use) go in front of each
 * example. A scene inside a top-level `{ ... }` block (its own constants) is the block's contents.
 */
export function exampleSources(label        , src        )            {
  const defs           = [];
  // a plugin imported under another name than the playground's: import * as zh from "../plugins/hanzi.js"
  for (const m of src.matchAll(/^import \* as (\w+) from ["']\.\.\/plugins\/([\w-]+)\.(?:ts|js)["'];?/gm)) {
    const mod = `clanim.plugin.${m[2]}`;
    const n = sandbox.pluginName(mod);
    if (mod in plugins.deref() && n !== m[1]) defs.push(`const ${m[1]} = ${n};`);
  }
  for (const m of src.matchAll(/^(?:export\s+)?(?:const|let|function|class)\s/gm)) {
    defs.push(src.slice(m.index , formEnd(src, m.index )).replace(/^export\s+/, ""));
  }
  const defText = defs.join("\n\n");
  const headers = [...src.matchAll(/(?:\/\/|;;) --- ([^-\n]+?) -+/g)].map(m => [m.index , m[1].trim()]                    );
  const out            = [];
  const calls = [...src.matchAll(/^([ \t]*)defscene\(\s*["']([\w-]+)["']/gm)];
  for (const m of calls) {
    const start = m.index  + m[1].length;
    const nested = m[1].length > 0;
    const section = headers.filter(([i]) => i < start).map(([, h]) => h).pop();
    const toScene = (form        ) => form.replace(/^defscene\(\s*["'][\w-]+["']\s*,?/, "scene(");
    let body        ;
    if (!nested) body = toScene(src.slice(start, callEnd(src, start)));
    else {
      const open = src.lastIndexOf("\n{\n", start);                 // the top-level block this scene is in
      const close = src.indexOf("\n}", start);
      if (open < 0 || close < 0) continue;
      const base = open + 3;
      let inner = src.slice(base, close + 1);
      const inBlock = calls.map(o => o.index  + o[1].length).filter(i => i >= base && i < close).sort((x, y) => y - x);
      for (const i of inBlock) {                                    // last first, so the offsets hold
        const p = i - base;
        if (i === start) inner = inner.slice(0, p) + toScene(inner.slice(p));
        else inner = inner.slice(0, p) + inner.slice(callEnd(inner, p)).replace(/^;/, "");   // another scene of the block
      }
      body = dedent(inner);
    }
    out.push([section ? `${label}: ${section}` : label, m[2], defText ? `${defText}\n\n${body}` : body]);
  }
  return out;
}

/**
 * Readable JavaScript from TypeScript `orig` and `stripped`, the same text with its types blanked
 * out (Node's stripTypeScriptTypes keeps every position): the blanked characters are removed, so
 * `function f(t: number): number {` reads `function f(t) {`.
 */
export function compactStripped(orig        , stripped        )         {
  if (orig.length !== stripped.length) return stripped;
  const blank = (i        ) => stripped[i] !== orig[i] && !/\s/.test(orig[i]);   // a type character
  let out = "";
  for (let i = 0; i < orig.length; i++) {
    if (!blank(i)) { out += stripped[i]; continue; }
    // a run of type characters, with the spaces between them: `: number`, `<T>`, `as any`
    let j = i;
    for (;;) {
      while (j < orig.length && blank(j)) j++;
      let k = j;
      while (k < orig.length && (orig[k] === " " || orig[k] === "\t") && stripped[k] === orig[k]) k++;
      if (k > j && k < orig.length && blank(k)) j = k; else break;
    }
    const kept = stripped.slice(i, j).replace(/[^;]/g, "");      // a statement's ; stays
    out += kept;
    i = j - 1;
  }
  return out.replace(/^[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n");
}

/** [group, name, source] of a script file's text. */
export function scriptSource(group        , path        , text        )          {
  return [group, path.replace(/.*\//, "").replace(/\.txt$/, ""), text];
}

/** The demo sources the examples come from: [label, file in src/demo/]. Missing files are skipped. */
export const demoFiles                     = [
  ["Tutorial", "tutorial.ts"], ["Features", "docs.ts"], ["Manim", "gallery.ts"], ["Plugins", "chess.ts"],
  ["Plugins", "ds.ts"], ["Plugins", "physics.ts"], ["Plugins", "geo.ts"], ["Plugins", "hanzi.ts"],
  ["Plugins", "cloud.ts"], ["Plugins", "algo.ts"],
];

/** Films that are too big for the editor: the playground runs the registered scene by name. */
export const filmExamples            = [
  ["Films", "cube-story-ts",
    '// A cube hops onto a stage, solves itself, visits animation, physics, chess and Chinese\n' +
    '// (an eye becomes 目, mù), then bursts into the word tsanim. Source: src/demo/story-ts.ts\n' +
    'film.get("cube-story-ts")'],
];

/** The script examples: [group, files in src/demo/scripts/]. */
export const scriptFiles                       = [
  ["Script: Math", ["derivative", "area", "functions", "quadratic", "pythagoras", "vectors", "graph-area", "early-maths"]],
  ["Script: Features", ["shapes", "groups", "moving-dot", "voice", "code", "sphere", "short", "channel-intro", "channel-outro", "branded", "movie"]],
  ["Script: Plugins", ["sorting", "graph-walk", "hanzi-eye", "hanzi-templates"]],
  ["Tutorial: Quickstart (script)", ["tutorial/01-create-circle", "tutorial/02-square-to-circle", "tutorial/03-square-and-circle",
    "tutorial/04-animated-square-to-circle", "tutorial/05-different-rotations", "tutorial/06-two-transforms", "tutorial/07-transform-cycle"]],
  ["Tutorial: Building blocks (script)", ["tutorial/08-creating-mobjects", "tutorial/09-shapes", "tutorial/10-mobject-placement",
    "tutorial/11-mobject-styling", "tutorial/12-mobject-z-order", "tutorial/13-some-animations", "tutorial/14-animate-example",
    "tutorial/15-run-time", "tutorial/16-counting", "tutorial/17-mobject-coordinates", "tutorial/18-example-transform",
    "tutorial/19-example-rotation"]],
];

async function fetchText(rel        )                              {
  const get = async (r        ) => {
    try {
      const res = await fetch(new URL(r, import.meta.url).href);
      return res.ok ? await res.text() : undefined;
    } catch { return undefined; }
  };
  return get(rel);
}

/**
 * A demo source as JavaScript to show in the editor. The dev server strips the types of
 * src/**.ts and gives the original with ?raw; dist/ has the stripped .js beside the original .ts.
 */
async function demoSource(f        )                              {
  const raw = await fetchText(`../demo/${f}?raw`);
  let js = await fetchText(`../demo/${f}`);
  // the same text: a file without types (dev server), or dist/'s copy of the original (its .js is beside it)
  if (js !== undefined && js === raw) js = (await fetchText(`../demo/${f.replace(/\.ts$/, ".js")}`)) ?? js;
  if (js === undefined) return undefined;
  return raw !== undefined && raw !== js ? compactStripped(raw, js) : js;
}

/** Fetch the example sources (demo scenes, scripts) and the API docs; fills `examples`. */
export async function loadExamples()                  {
  const docs = await fetchText("./api-docs.json");
  if (docs) { try { sandbox.setApiDocs(JSON.parse(docs)); } catch (e) { console.warn("clanim playground: api-docs.json", e); } }
  const scripts = await Promise.all(scriptFiles.map(async ([group, files]) =>
    (await Promise.all(files.map(async f => {
      const t = await fetchText(`../demo/scripts/${f}.txt`);
      return t === undefined ? undefined : scriptSource(group, f, t);
    }))).filter((x)               => !!x)));
  const demos = await Promise.all(demoFiles.map(async ([label, f]) => {
    const t = await demoSource(f);
    return t === undefined ? [] : exampleSources(label, t);
  }));
  const tut = (g        ) => scripts.flat().filter(e => e[0] === g);
  const all            = [
    ["Start", "hello", helloExample],
    ...scripts.flat().filter(e => !e[0].startsWith("Tutorial")),
    ...tut("Tutorial: Quickstart (script)"), ...tut("Tutorial: Building blocks (script)"),
    ...demos.flat(),
    ...filmExamples,
  ];
  examples.splice(0, examples.length, ...all);
  return all.length;
}

// --- state -----------------------------------------------------------------------------------------
              
                                                                                                             
                                                                                                             
                                                                                                                  
                                         
 
let ui                ;
let timer                                           ;
const file                                                  = { dirty: false };
let lastLines                                    ;       // { line: start time } of the running script
const storeKey = "clanim.playground.text";

// --- share links: the code lives in the URL hash ---------------------------------------------------------
const encode = (s        )         => btoa(unescape(encodeURIComponent(s)));
const decode = (s        )         => decodeURIComponent(escape(atob(s)));

function codeFromUrl()                     {
  const h = location.hash;
  if (h.startsWith("#code=")) { try { return decode(h.slice(6)); } catch { return undefined; } }
  return undefined;
}

const ed = ()                => ui .editor;
const text = ()         => editor.value(ed());

const esc = (s         )         => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

// --- status line -----------------------------------------------------------------------------------
function status(kind                         , msg        )       {
  if (!ui) return;
  ui.status.textContent = msg;
  ui.status.style.color = kind === "error" ? "#FC6255" : kind === "ok" ? "#83C167" : "#8a929c";
}

function showFileName()       {
  if (ui) ui.fname.textContent = (file.name ?? "untitled") + (file.dirty ? " \u2022" : "");
}

// --- run ---------------------------------------------------------------------------------------------
function showScene(scene       )       {
  player.register("playground", scene);
  player.current.reset("playground");
  player.state.swap(s => ({ ...s, t: 0, playing: true }));
}

/** Evaluate the editor contents and show the resulting scene. */
export function runCode()       {
  if (!ui) return;
  const src = text();
  const isScript = editor.scriptMode(src);
  const { scene, value, error, line } = (isScript ? script.run(src) : sandbox.run(src))                     ;
  editor.mark(ed(), { error: error ? line : undefined });
  lastLines = scene ? (scene       ).lines : undefined;
  setTimeout(renderTimeline, 0);
  if (error) status("error", (line ? `line ${line}: ` : "") + error);
  else if (scene) {
    showScene(scene);
    status("ok", `\u2713 ${scene.duration.toFixed(1)} s ${isScript ? "script" : "scene"}${isScript ? "  \u00b7  click a line number to jump there" : ""}`);
  } else status("info", `=> ${sandbox.show(value, 300)}   (end with a scene(...) to animate)`);
}

function scheduleRun()       {
  if (timer) clearTimeout(timer);
  if (ui?.auto.checked) timer = setTimeout(runCode, 700);
}

function changed()       {
  file.dirty = true;
  showFileName();
  try { localStorage.setItem(storeKey, text()); } catch { /* storage full or off */ }
  scheduleRun();
}

// --- jump to a line, and show the line that is playing --------------------------------------------------
/** Start time of the last line <= n that has one. */
export function lineTime(lines                                    , n        )                     {
  if (!lines) return undefined;
  let best                              ;
  for (const [k, t] of Object.entries(lines)) if (Number(k) <= n && (!best || Number(k) > best[0])) best = [Number(k), t];
  return best?.[1];
}

function jumpToLine(n        )       {
  const t = lineTime(lastLines, n);
  if (t !== undefined) {
    player.seek(t + 0.001);
    status("ok", `line ${n} starts at ${t.toFixed(1)} s`);
  } else status("info", "jumping to a line works for scripts");
}

/** The line that is playing at time t: the last-started line with the greatest number. */
export function currentLineAt(lines                                    , t        )                     {
  const ls = Object.entries(lines ?? {}).map(([k, s]) => [Number(k), s]                    );
  const started = ls.filter(([, s]) => s <= t + 1e-6);
  if (started.length === 0) return undefined;
  const latest = Math.max(...started.map(([, s]) => s));
  return Math.max(...started.filter(([, s]) => s === latest).map(([k]) => k));
}

function followPlayback()       {
  if (!ui) return;
  const cur = player.current.deref() === "playground" ? currentLineAt(lastLines, player.state.deref().t) : undefined;
  editor.mark(ed(), { ...ed().marks, current: cur });
}

// --- timeline: a block per line, as long as it takes; drag an edge to change it --------------------------------
let drag                                                                                             ;

                                                                                    

/** [{ line, start, dur, lines }] from a script's { line: start }: lines that start together share a block. */
export function timelineBlocks(lines                        , total        )          {
  const groups = new Map                  ();
  for (const [k, s] of Object.entries(lines)) groups.set(s, [...(groups.get(s) ?? []), Number(k)]);
  const starts = [...groups.keys()].sort((a, b) => a - b);
  return starts.map((start, i) => {
    const ns = groups.get(start) .sort((a, b) => a - b);
    return { line: ns[0], lines: ns, start, dur: (starts[i + 1] ?? total) - start };
  });
}

const lineText = (n        )         => text().split("\n")[n - 1] ?? "";

const resizable = (t0        )          => {
  const t = t0.trim();
  return !(t === "" || /^(say|at|intro|outro|format|watermark|```)/i.test(t));
};

/** The line rewritten to take `secs`: the number of a wait, else `over Ns`. */
export function withDuration(t        , secs        )         {
  const d = secs.toFixed(1);
  const i = t.indexOf(" #");
  const [code, comment] = i < 0 ? [t, ""] : [t.slice(0, i), t.slice(i)];
  let out        ;
  if (/^\s*(wait|pause)\b/i.test(code)) out = code.replace(/^(\s*(?:wait|pause))\b.*/i, `$1 ${d}`);
  else if (/\bover\s+[\d.]+\s*s?\b/.test(code)) out = code.replace(/\bover\s+[\d.]+\s*s?\b/, `over ${d}s`);
  else if (/:\s*$/.test(code)) out = code.replace(/\s*:\s*$/, ` over ${d}s:`);
  else out = `${code.trimEnd()} over ${d}s`;
  return out + comment;
}

function setLine(n        , line        )       {
  const ls = text().split("\n");
  ls[n - 1] = line;
  editor.setValue(ed(), ls.join("\n"));
  changed();
  runCode();
}

function renderTimeline()       {
  if (!ui) return;
  const { tl } = ui;
  const sc = player.currentScene();
  const ls = lastLines;
  if (!sc || !ls || Object.keys(ls).length === 0 || player.current.deref() !== "playground") {
    tl.style.display = "none";
    return;
  }
  const total = Math.max(0.1, sc.duration);
  const width = Math.max(200, tl.clientWidth - 4);
  const px = width / total;
  tl.style.display = "block";
  tl.innerHTML = '<div class="tl-head"></div>' + timelineBlocks(ls, total).map(({ line, start, dur }) => {
    const t = lineText(line), verb = /^\s*\S+/.exec(t)?.[0] ?? "";
    return `<div class="tl-b" data-line="${line}" data-start="${start}" data-dur="${dur}" style="left:${px * start}px;width:${Math.max(2, px * dur - 2)}px"` +
      ` title="line ${line}: ${esc(recorder.esc(t))} (${dur.toFixed(1)} s)"><span>${line} ${recorder.esc(verb.trim())}</span>` +
      `${resizable(t) ? '<i class="tl-h"></i>' : ""}</div>`;
  }).join("");
  ui.tlPx = px;
}

function followTimeline()       {
  const head = ui?.tl.querySelector(".tl-head")                      ;
  if (ui && head) head.style.left = `${(ui.tlPx ?? 0) * player.state.deref().t}px`;
}

function timelineEvents(tl             )       {
  tl.addEventListener("mousedown", e => {
    const t = e.target               ;
    const b = t.closest(".tl-b")                      ;
    if (!b) return;
    const n = parseInt(b.getAttribute("data-line") );
    if (t.classList.contains("tl-h")) {
      e.preventDefault();
      drag = { n, b, x: e.clientX, w: b.offsetWidth, dur: parseFloat(b.getAttribute("data-dur") ) };
    } else {
      player.seek(0.001 + parseFloat(b.getAttribute("data-start") ));
      editor.goToLine(ed(), n);
    }
  });
  window.addEventListener("mousemove", e => {
    if (!drag || !ui) return;
    const nw = Math.max(6, drag.w + (e.clientX - drag.x));
    const secs = Math.max(0.1, nw / (ui.tlPx ?? 1));
    drag.b.style.width = `${nw}px`;
    drag.secs = secs;
    drag.b.querySelector("span") .textContent = `${secs.toFixed(1)} s`;
  });
  window.addEventListener("mouseup", () => {
    if (!drag) return;
    const { n, secs } = drag;
    drag = undefined;
    if (secs) {
      setLine(n, withDuration(lineText(n), secs));
      status("ok", `line ${n} now takes ${secs.toFixed(1)} s`);
    }
  });
}

// --- files: open, save, keep in the browser -----------------------------------------------------------------
const fileTypes = [{ description: "clanim script or code", accept: { "text/plain": [".txt", ".js", ".mjs", ".clanim"] } }];

function loadText(s        , name                    , handle     )       {
  editor.setValue(ed(), s);
  file.name = name; file.handle = handle; file.dirty = false;
  showFileName();
  try { localStorage.setItem(storeKey, s); } catch { /* ignore */ }
  runCode();
}

const confirmDiscard = ()          => !file.dirty || confirm("Discard the changes in the editor?");

/** Starting points for New...: [name, text]. */
export const templates                     = [
  ["Blank script", 'title "New animation"\n\n'],
  ["Maths lesson", "# A maths lesson: a graph, a formula, narration.\ntitle \"Lesson title\"\n\n" +
    "axes x from -1 to 5, y from -1 to 6\nplot f(x) = x^2 / 4 + 1\nlabel f\n" +
    "say \"Here is the graph of f.\"\n\n" +
    "formula \"f(2) = 2\" at top-right as eq\ndot on f at x = 2 as p\nhighlight p\n" +
    "say \"At x equals two, f is two.\"\n"],
  ["Algorithm walkthrough", "# An algorithm, step by step.\ntitle \"Bubble sort\"\n\n" +
    "array 5 2 8 1 4 as a at 0, 1\n" +
    "say \"Compare neighbours, swap if they are in the wrong order.\"\n" +
    "sort a\n\ncode python at 0, -2 size 22 as c:\n" +
    "  for i in range(n):\n      for j in range(n - 1 - i):\n" +
    "          if a[j] > a[j + 1]:\n              a[j], a[j + 1] = a[j + 1], a[j]\n"],
  ["Chinese lesson", "# A character lesson: picture, character, strokes, pinyin, quiz.\n" +
    "picture eye at -3.2, 0.2 as pic\ntext \"an eye\" below pic size 32\n" +
    "say \"This picture is an eye.\"\nrotate pic 90\nchange pic to 目 yellow over 1.5s\n\n" +
    "write 目 at 3, 0.2 as mu\npinyin \"mù\" below mu\ncount strokes of mu\nwait 1\nclear\n\nquiz 目\n"],
  ["Vertical short", "format vertical\ntitle \"One fact\"\n\n" +
    "formula \"a^2 + b^2 = c^2\" at 0, 2 size 64 as eq\n" +
    "say \"In a right triangle, the squares of the two short sides add up.\"\nbox eq\n"],
  ["JavaScript scene", 'const r = 1.5;\n\nscene(\n  play(write("t", title("Hello"))),\n' +
    '  play(create("c", circle({ radius: r, color: "blue", fillOpacity: 0.5 }))),\n' +
    '  play(transform("c", square({ side: 3 }))))\n'],
];

/** Start from a template (by name). */
export function newFile(tname = "Blank script")       {
  if (confirmDiscard()) loadText(templates.find(([n]) => n === tname) [1], undefined, undefined);
}

export function openFile()       {
  if (!confirmDiscard()) return;
  const w = window       ;
  if (w.showOpenFilePicker) {
    w.showOpenFilePicker({ types: fileTypes })
      .then((hs       ) => hs[0].getFile().then((f      ) => f.text().then(t => loadText(t, f.name, hs[0]))))
      .catch(() => {});
  } else {
    const input = document.createElement("input");           // other browsers
    input.type = "file";
    input.accept = ".txt,.js,.mjs,.clanim";
    input.addEventListener("change", () => {
      const f = input.files?.[0];
      if (f) f.text().then(t => loadText(t, f.name, undefined));
    });
    input.click();
  }
}

function saved(name        , handle     )       {
  file.name = name; file.handle = handle; file.dirty = false;
  showFileName();
  status("ok", `\u2713 saved ${name}`);
}

function writeHandle(h     )       {
  h.createWritable()
    .then((w     ) => w.write(text()).then(() => w.close()))
    .then(() => saved(h.name, h))
    .catch((e     ) => status("error", `could not save: ${e?.message}`));
}

/** Save to the open file; with `as` (or no file yet) ask for a name. */
export function saveFile(as = false)       {
  const { handle, name } = file;
  const suggested = name ?? (editor.scriptMode(text()) ? "animation.txt" : "scene.js");
  const w = window       ;
  if (handle && !as) writeHandle(handle);
  else if (w.showSaveFilePicker) w.showSaveFilePicker({ suggestedName: suggested, types: fileTypes }).then(writeHandle).catch(() => {});
  else {                                                     // other browsers: download
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text()], { type: "text/plain" }));
    a.download = suggested;
    a.click();
    saved(suggested, undefined);
  }
}

// --- autocomplete words ------------------------------------------------------------------------------------
let nameCache                                                   ;

function codeWords()                {
  const key = Object.keys(plugins.deref()).join();
  if (nameCache?.key !== key) {
    nameCache = { key, words: sandbox.names().map(n => [n, n.includes(".") ? "plugin" : undefined]               ) };
  }
  return nameCache.words;
}

export function namesInScript(src        )           {
  const out = [
    ...[...src.matchAll(/\bas\s+([A-Za-z_][\w-]*)/g)].map(m => m[1]),
    ...[...src.matchAll(/^\s*plot\s+([A-Za-z]\w*)\s*\(/gm)].map(m => m[1]),
    ...(/^\s*title\b/m.test(src) ? ["title"] : []),
    ...(/^\s*axes\b/m.test(src) ? ["axes"] : []),
    "it", "everything",
  ];
  return [...new Set(out)];
}

function words({ firstWord, text: t }                 )                {
  if (editor.scriptMode(t)) {
    const { verbs, options } = script.vocabulary();
    return firstWord
      ? verbs.map(v => [v, "command"]               )
      : [...namesInScript(t).map(n => [n, "name"]               ), ...options.map(o => [o]               )];
  }
  return codeWords();
}

// --- help panel ---------------------------------------------------------------------------------------------------
export const scriptHelp                                 = [
  ["Draw", [["title \"Hello\"", "a heading"],
    ["text \"Hi\" at top-left size 32", "plain text"],
    ["formula \"a^2 + b^2 = c^2\" as eq", "LaTeX maths"],
    ["circle radius 1.5 blue filled as c", "also square, rectangle, triangle, star, dot"],
    ["polygon 0,0 4,0 4,3 filled", "corners in order"],
    ["line from 0,0 to 3,4", "add dashed for a dashed line"],
    ["arrow from 0,0 to 3,4", "an arrow"],
    ["grid", "background grid"],
    ["brace eq below \"sum\"", "a curly brace with a label"],
    ["code python as c:", "then the code, indented"]]],
  ["Graphs", [["axes x from -1 to 5, y from 0 to 10", "add plain for no numbers"],
    ["plot f(x) = x^2 - 2x", "or plot y = sin(x)"],
    ["label f", "the formula beside the graph"],
    ["dot on f at x = 1 as p", "a dot on the graph"],
    ["move p to x = 4", "slide it along"],
    ["tangent to f at p", "moves with p"],
    ["vertical line to f at x = 2", "dashed line from the x axis"],
    ["area under f from 1 to 3", "shaded area"],
    ["area between f and g from 0 to 2", "between two graphs"],
    ["rectangles under f from 0 to 4 width 0.5 as r", "Riemann rectangles"],
    ["change f to f(x) = x^3", "morph the graph"]]],
  ["Change", [["move c to 2, 1", "also: by 1, 0 / to top / below eq / along f"],
    ["change c to star size 3 gold", "morph into another shape"],
    ["change eq to \"c = 5\"", "morph a formula"],
    ["scale c 2", "bigger"],
    ["rotate c 90", "degrees"],
    ["color c red", "recolour"],
    ["group a, b and c as g", "one thing from several"],
    ["arrange a, b and c in a row gap 0.5", "or in a column"],
    ["trace d", "draw the path d leaves"],
    ["hide c", "or hide everything"],
    ["show c", "bring it back"]]],
  ["Attention", [["highlight c", "grow and glow"],
    ["box c", "draw a box around it"],
    ["flash c", "lines burst out"],
    ["wiggle c", "shake"],
    ["focus c", "spotlight"],
    ["wave eq", "a wave passes through"],
    ["sweep f", "light runs along a curve"]]],
  ["Timing", [["wait 2", "pause"],
    ["together:", "run the indented lines at once"],
    ["at 20s: hide everything", "start at an exact time"],
    ["... over 3s", "any action: take 3 seconds (slowly, quickly)"],
    ["... linear", "steady speed (ease ease-in / rush-into ...)"],
    ["... fading", "come in fading (growing, spinning)"]]],
  ["Voice", [["say \"Hello there.\"", "speak, with a caption"],
    ["say \"The [square] turns.\":", "then one indented action per [part]"]]],
  ["Data structures", [["array 5 2 8 1 4 as a", "boxes"],
    ["swap a 0 and 3", "also set a 2 to 7"],
    ["highlight a 0 and 1 green", "unhighlight a 0"],
    ["sort a", "bubble sort"],
    ["pointer j on a at 0", "then move j to 3"],
    ["stack 3 7 as s", "push 9 onto s / pop s"],
    ["graph A-B 4, A-C 2, B-D as g", "highlight g A / walk g A C D"],
    ["heap 5 3 8 then pop, push 2", "a min-heap"],
    ["tree as t:", "then labels, indented"]]],
  ["Chinese", [["write 目 at 3, 0 as mu", "stroke by stroke"],
    ["picture eye as pic", "eye mouth sun mountain person tree moon"],
    ["change pic to 目 yellow", "picture into character"],
    ["highlight mu stroke 2", "one stroke"],
    ["lesson 日", "a whole lesson"]]],
  ["JavaScript", [["```js", "lines of JavaScript (the clanim API is in scope), closed by ```; obj(\"c\") is the thing named c"]]],
];

/** What the Help panel says about the code rules (the sandbox's rules, in short). */
export const codeRules           = [
  "Code is JavaScript with the whole clanim API in scope as plain names, like a defscene body: circle, play, create ... Plugins are there under their name: chess.board(...), ds.array(...).",
  "Write statements. const, let and function work before the end.",
  "Every expression statement at the left margin is evaluated; the value of the last one that is not undefined is the result. return also works.",
  "The result must be a scene(...), or steps (play(...), wait(...), or an array of them), which are wrapped with scene. Anything else is only shown.",
  "A statement starts on its own line at the left margin, or after a ;. A line that continues it is indented, or starts with . + - * ) ] } or else.",
  "Errors name the line of your code. Ctrl+Shift+Enter evaluates the selection (or the line) in the REPL.",
];

/** Script commands and the API function that does the same, for the Help panel. */
export const verbToApi                         = {
  formula: "tex", math: "tex", move: "moveTo", change: "transform", highlight: "indicate", box: "circumscribe",
  hide: "fadeOut", clear: "fadeOut", plot: "plotOn", number: "numberLine", bar: "barChart",
  rectangles: "riemannRects", grid: "numberPlane", vector: "vectorArrow", "together:": "play", focus: "focusOn",
  sweep: "showPassingFlash", wave: "applyWave", format: "setFormat", watermark: "brand", intro: "brand",
  outro: "brand", color: "setColor", point: "dot", show: "fadeIn", pause: "wait", tangent: "always",
  label: "nextTo", vertical: "verticalLine", "...over": "play", at: "wait",
};

let apiHelp                                                              ;
let apiHelpFrom = "";

/** { name: { usage, doc, ex, script } } from the API docs (sandbox.docText of each name). */
function helpEntries()                                                   {
  const names = sandbox.names();
  const key = String(names.length);
  if (!apiHelp || apiHelpFrom !== key) {
    apiHelp = new Map(names.map(n => [n, sandbox.parseDoc(sandbox.docText(n))]         ));
    apiHelpFrom = key;
  }
  return apiHelp;
}

function renderHelp()       {
  if (!ui) return;
  const { helpList, helpQ } = ui;
  const q = helpQ.value.trim().toLowerCase();
  const hit = (...ss           ) => q === "" || ss.some(s => String(s ?? "").toLowerCase().includes(q));
  const api = helpEntries();
  const isScript = editor.scriptMode(text());
  const block = (label        , code         ) => code
    ? `<div class="hp-l">${label}</div><pre class="hp-ex" data-ins="${esc(code)}" title="click to insert">${esc(code)}</pre>` : "";
  const apiItem = (n        , { usage, doc, ex, script: scr }                                                            ) =>
    `<div class="hp-i"><code>${esc(usage || n)}</code><span>${esc(doc)}</span>${block("JavaScript", ex)}${block("Script", scr)}</div>`;
  const scriptItem = (ex        , d        ) => {
    const verb = ex.trim().split(/\s+/)[0];
    const a = api.get(verbToApi[verb] ?? verb);
    return `<div class="hp-i"><span>${esc(d)}</span>${block("Script", ex.startsWith("...") ? ex.slice(4) : ex)}` +
      `${a ? block("JavaScript", a.ex.split("\n\n")[0]) : ""}</div>`;
  };
  const scriptPart = scriptHelp.map(([group, entries]) => {
    const es = entries.filter(([ex, d]) => hit(ex, d, group));
    return es.length ? `<h4>Script: ${esc(group)}</h4>${es.map(([ex, d]) => scriptItem(ex, d)).join("")}` : "";
  }).join("");
  let hits = [...api].filter(([n, e]) => hit(n, e.doc, e.ex, e.script));
  if (q !== "") hits = hits.sort(([a], [b]) => Number(a !== q) - Number(b !== q) || Number(!a.startsWith(q)) - Number(!b.startsWith(q)) || (a < b ? -1 : 1));
  const rules = q === "" && !isScript
    ? `<h4>Code rules</h4>${codeRules.map(r => `<div class="hp-i"><span>${esc(r)}</span></div>`).join("")}` : "";
  const apiPart = hits.length ? `${rules}<h4>JavaScript API</h4>${hits.map(([n, e]) => apiItem(n, e)).join("")}` : rules;
  helpList.innerHTML = q !== "" ? (isScript ? scriptPart + apiPart : apiPart + scriptPart) : isScript ? scriptPart : apiPart;
}

function toggleHelp()       {
  if (!ui) return;
  const { help, helpQ } = ui;
  const open = help.style.display === "none";
  help.style.display = open ? "flex" : "none";
  if (open) { renderHelp(); helpQ.focus(); }
}

// --- select an object in the animation: highlight its code --------------------------------------------------------
const wordRe = (w        )         => new RegExp(`(?:^|[^\\w-])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^\\w-])`);

function onSelect(id                    )       {
  if (!ui) return;
  const e = ed();
  const { primary: _p, selected: _s, ...marks } = e.marks;
  if (id === undefined) return editor.mark(e, marks);
  const lines = text().split("\n");
  const isScript = editor.scriptMode(text());
  const re = isScript ? wordRe(id) : new RegExp(`["'\`]${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\`]`);
  const used = lines.flatMap((l, i) => (re.test(l) ? [i + 1] : []));
  const made = isScript ? (player.currentScene()       )?.objects?.[id]                       : used[0];
  editor.mark(e, { ...marks, primary: made, selected: used });
  if (made) editor.goToLine(e, made);
  status("ok", `selected ${id}${made ? `: made on line ${made}` : " (not made by this code)"}${used.length > 1 ? `, used on ${used.length} lines` : ""}`);
}

// --- voice recorder --------------------------------------------------------------------------------------------------------
function renderVoice()       {
  if (!ui) return;
  const { voiceList, voiceSum } = ui;
  const sc = player.currentScene();
  const ls = sc ? recorder.lines(sc) : [];
  const rec = recorder.recordingKey();
  voiceSum.textContent = ls.length && sc ? recorder.summary(sc) : "This scene has no say / voiceover lines.";
  voiceList.innerHTML = ls.map(({ text: t, lang, key, recorded, dur }, i) =>
    `<div class="vr" data-i="${i}"><div class="vr-t">${recorder.esc(t)}</div><div class="vr-m">${lang} \u00b7 ` +
    (recorded ? `<b style="color:#83C167">recorded ${(dur ?? 0).toFixed(1)} s</b>` : `not recorded (about ${(dur ?? 0).toFixed(1)} s)`) +
    `</div><div class="vr-b">` +
    (rec === key ? '<button data-a="stop" class="on">\u25A0 stop</button>' : '<button data-a="rec">\u25CF record</button>') +
    (recorded ? '<button data-a="play">\u25B6</button><button data-a="del">\u2715</button>' : "") +
    "</div></div>").join("");
}

function voiceAction(a        , i        )       {
  const sc = player.currentScene();
  const l = sc ? recorder.lines(sc)[i] : undefined;
  const done = () => { runCode(); setTimeout(renderVoice, 300); };
  if (a === "rec" && l) { recorder.start(l, done); setTimeout(renderVoice, 200); }
  else if (a === "stop") { recorder.stop(); renderVoice(); }
  else if (a === "play" && l) recorder.play(l);
  else if (a === "del" && l) { recorder.deleteClip(l); setTimeout(done, 200); }
}

function toggleVoice()       {
  if (!ui) return;
  const open = ui.voice.style.display === "none";
  ui.voice.style.display = open ? "flex" : "none";
  if (open) renderVoice();
}

// --- REPL --------------------------------------------------------------------------------------------------------------------------
const history           = [];
let histPos = 0;

function replPrint(cls        , s        )       {
  if (!ui) return;
  const d = document.createElement("div");
  d.className = cls;
  d.textContent = s;
  ui.replOut.appendChild(d);
  ui.replOut.scrollTop = ui.replOut.scrollHeight;
}

/**
 * Evaluate JavaScript in the REPL: it sees what the last run defined (const, let, function; those
 * definitions run again) and what earlier REPL inputs defined.
 */
export function replEval(src        )       {
  if (src.trim() === "") return;
  history.push(src);
  histPos = history.length;
  replPrint("r-in", `js> ${src}`);
  const { value, out, error, scene, line } = sandbox.replEval(src);
  if (out) replPrint("r-out", out.trimEnd());
  if (error) replPrint("r-err", (line ? `line ${line}: ` : "") + error);
  else if (scene) {
    showScene(scene);
    replPrint("r-val", `a scene, ${scene.duration.toFixed(1)} s: now showing`);
  } else if (value === undefined && out) { /* print(x): the output is the answer */ }
  else replPrint("r-val", sandbox.show(value));
}

function toggleRepl()       {
  if (!ui) return;
  const open = ui.repl.style.display === "none";
  ui.repl.style.display = open ? "flex" : "none";
  if (open) ui.replIn.focus();
}

function onReplKey(e               )       {
  const input = e.target                       ;
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    const src = input.value;
    input.value = "";
    replEval(src);
  } else if (e.key === "ArrowUp" && history.length && !input.value.includes("\n")) {
    e.preventDefault();
    histPos = Math.max(0, histPos - 1);
    input.value = history[histPos];
  } else if (e.key === "ArrowDown" && history.length && !input.value.includes("\n")) {
    e.preventDefault();
    histPos = Math.min(history.length, histPos + 1);
    input.value = history[histPos] ?? "";
  }
}

/** Ctrl+Shift+Enter: the selection (or the caret's line) goes to the REPL. */
function sendToRepl()       {
  if (!ui) return;
  const sel = editor.selection(ed());
  const src = sel.trim() === "" ? editor.caretLine(ed())[1] : sel;
  if (ui.repl.style.display === "none") toggleRepl();
  replEval(src);
}

// --- keys ---------------------------------------------------------------------------------------------------------------------------------
function onEditorKey(e               )          {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === "Enter" && e.shiftKey) { e.preventDefault(); sendToRepl(); return true; }
  if (mod && e.key === "Enter") { e.preventDefault(); runCode(); return true; }
  return false;
}

function onGlobalKey(e               )       {
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === "s") { e.preventDefault(); saveFile(e.shiftKey); }
  else if (mod && k === "o") { e.preventDefault(); openFile(); }
  else if (k === "f1") { e.preventDefault(); toggleHelp(); }
  else if (mod && k === "`") { e.preventDefault(); toggleRepl(); }
}

// --- layout ---------------------------------------------------------------------------------------------------------------------------------
function el                                       (tag   , css        , txt         )                           {
  const e = document.createElement(tag);
  e.style.cssText = css;
  if (txt) e.textContent = txt;
  return e;
}

const panelCss =
  ".hp h4{margin:12px 0 4px;color:#8a929c;font:600 11px sans-serif;text-transform:uppercase;letter-spacing:.05em}" +
  ".hp-i{padding:4px 6px;border-radius:4px;cursor:pointer}.hp-i:hover{background:#252a31}" +
  ".hp-i code{display:block;color:#dcdcaa;font:12.5px Menlo,Consolas,monospace;white-space:pre-wrap}" +
  ".hp-i span{color:#8a929c;font:12px sans-serif}" +
  ".hp-l{margin-top:5px;color:#6b7480;font:600 10px sans-serif;text-transform:uppercase;letter-spacing:.06em}" +
  ".hp-ex{cursor:pointer}.hp-ex:hover{outline:1px solid #2f6f8f}" +
  ".hp-ex{margin:4px 0 2px;padding:4px 6px;background:#0d0f12;border-radius:4px;color:#b5cea8;" +
  "font:11.5px Menlo,Consolas,monospace;white-space:pre-wrap}" +
  ".vr{padding:8px 4px;border-bottom:1px solid #252a31}.vr-t{color:#ddd;font:13px sans-serif}" +
  ".vr-m{color:#8a929c;font:11.5px sans-serif;margin:3px 0}.vr-b button{background:#2b3038;color:#ddd;border:0;" +
  "border-radius:4px;padding:3px 9px;margin-right:6px;cursor:pointer;font:12px sans-serif}" +
  ".vr-b button.on{background:#FC6255;color:#fff}" +
  ".tl-b{position:absolute;top:4px;bottom:4px;background:#24303c;border:1px solid #33404d;border-radius:4px;" +
  "overflow:hidden;cursor:pointer;font:11px sans-serif;color:#b8c2cc;white-space:nowrap}" +
  ".tl-b:hover{background:#2c3b4a}.tl-b span{padding:0 4px;line-height:26px}" +
  ".tl-h{position:absolute;right:0;top:0;bottom:0;width:6px;cursor:ew-resize;background:#3b4b5c}" +
  ".tl-head{position:absolute;top:0;bottom:0;width:2px;background:#FC6255;z-index:2;pointer-events:none}" +
  ".rp div{white-space:pre-wrap;word-break:break-word}.rp .r-in{color:#9cdcfe}.rp .r-val{color:#d4d4d4}" +
  ".rp .r-out{color:#b5cea8}.rp .r-err{color:#FC6255}";

function option(value        , label        )                    {
  const o = document.createElement("option");
  o.value = value;
  o.textContent = label;
  return o;
}

/** (Re)fill the examples menu: one <optgroup> per section. */
function fillExamples(pick                   )       {
  pick.innerHTML = "";
  pick.appendChild(option("", "examples\u2026"));
  let og                                 , last                    ;
  for (const [g, n] of examples) {
    if (g !== last) { og = document.createElement("optgroup"); og.label = g; pick.appendChild(og); last = g; }
    og .appendChild(option(n, n));
  }
}

function build()              {
  const btn = "background:#2b3038;color:#ddd;border:0;border-radius:5px;padding:5px 10px;font:13px sans-serif;cursor:pointer";
  const root = el("div", "position:fixed;inset:0;display:grid;grid-template-columns:minmax(380px,44%) 1fr;background:#0d0f12");
  const left = el("div", "position:relative;display:flex;flex-direction:column;min-width:0;min-height:0;border-right:1px solid #252a31");
  const bar = el("div", "display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 10px;background:#15181d;border-bottom:1px solid #252a31;font:13px sans-serif;color:#aaa");
  const logo = el("b", "color:#fff;font-size:15px;margin-right:2px", "clanim");
  const fname = el("span", "color:#ddd;font:12.5px Menlo,Consolas,monospace;margin-right:6px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap");
  const newB = el("select", `${btn};padding:5px 4px`);
  const openB = el("button", btn, "Open");
  const saveB = el("button", btn, "Save");
  const pick = el("select", `${btn};padding:5px 4px;max-width:150px`);
  const run = el("button", `${btn};background:#2f6f8f;color:#fff`, "\u25B6 Run");
  const autoL = el("label", "display:flex;gap:4px;align-items:center;cursor:pointer", "auto");
  const auto = el("input", "");
  const share = el("button", btn, "Share");
  const helpB = el("button", btn, "Help");
  const replB = el("button", btn, "REPL");
  const voiceB = el("button", btn, "Voice");
  const gridB = el("button", btn, "Grid");
  const voice = el("div", "display:none;position:absolute;top:0;right:0;bottom:0;width:min(400px,85%);z-index:31;flex-direction:column;background:#15181d;border-left:1px solid #2b3038;box-shadow:-6px 0 18px #0008;font:13px sans-serif;color:#aaa");
  const voiceH = el("div", "display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px;border-bottom:1px solid #252a31");
  const voiceSum = el("span", "flex:1;min-width:140px");
  const voiceSave = el("button", btn, "Save to folder");
  const voiceLoad = el("button", btn, "Load folder");
  const voiceX = el("button", btn, "\u2715");
  const voiceTip = el("div", "padding:6px 10px;color:#8a929c;font:12px sans-serif;border-bottom:1px solid #252a31",
    "Record each line in your voice; exported videos then have sound. Save to folder, choosing public/voice/, so every page and the batch export use the clips.");
  const voiceList = el("div", "flex:1;overflow:auto;padding:0 10px 12px");
  const docs = el("a", "margin-left:auto;color:#58C4DD;text-decoration:none", "docs");
  const main = el("div", "position:relative;flex:1;display:flex;flex-direction:column;min-height:0");
  const help = el("div", "display:none;position:absolute;top:0;right:0;bottom:0;width:min(380px,80%);z-index:30;flex-direction:column;background:#15181d;border-left:1px solid #2b3038;box-shadow:-6px 0 18px #0008");
  const helpH = el("div", "display:flex;gap:6px;padding:8px;border-bottom:1px solid #252a31");
  const helpQ = el("input", "flex:1;background:#0d0f12;color:#ddd;border:1px solid #2b3038;border-radius:4px;padding:4px 8px;font:13px sans-serif");
  const helpX = el("button", btn, "\u2715");
  const helpList = el("div", "flex:1;overflow:auto;padding:0 10px 12px");
  const repl = el("div", "display:none;flex-direction:column;height:32%;min-height:120px;border-top:1px solid #252a31;background:#111418");
  const replOut = el("div", "flex:1;overflow:auto;padding:6px 12px;font:12.5px/1.5 Menlo,Consolas,monospace;color:#d4d4d4");
  const replIn = el("textarea", "height:44px;resize:none;border:0;border-top:1px solid #252a31;outline:0;padding:6px 12px;background:#0d0f12;color:#fff;font:13px Menlo,Consolas,monospace");
  const tl = el("div", "display:none;position:relative;height:36px;overflow-x:auto;overflow-y:hidden;background:#111418;border-top:1px solid #252a31");
  const statusEl = el("div", "padding:6px 12px;font:12.5px Menlo,Consolas,monospace;background:#15181d;border-top:1px solid #252a31;min-height:28px;white-space:pre-wrap");
  const right = el("div", "position:relative;min-width:0;overflow:hidden");
  const style = el("style", "");
  style.textContent = panelCss;
  document.head.appendChild(style);
  helpList.className = "hp";
  replOut.className = "rp";
  helpQ.placeholder = "search commands";
  replIn.placeholder = "JavaScript here, Enter to run (Shift+Enter: new line, \u2191 history). Try seek(2) or 1 + 2";
  replIn.spellcheck = false;
  auto.type = "checkbox";
  auto.checked = true;
  autoL.prepend(auto);
  newB.title = "start from a template";
  openB.title = "Ctrl+O: open a .txt or .js file";
  saveB.title = "Ctrl+S: save (Ctrl+Shift+S: save as)";
  helpB.title = "F1: every script command, or the clanim API";
  replB.title = "Ctrl+`: a JavaScript REPL; Ctrl+Shift+Enter in the editor sends the selection";
  run.title = "Ctrl+Enter";
  (docs                     ).href = "http://localhost:8081/";
  fillExamples(pick);
  for (const c of [helpQ, helpX]) helpH.appendChild(c);
  for (const c of [helpH, helpList]) help.appendChild(c);
  for (const c of [replOut, replIn]) repl.appendChild(c);
  for (const c of [voiceSum, voiceSave, voiceLoad, voiceX]) voiceH.appendChild(c);
  for (const c of [voiceH, voiceTip, voiceList]) voice.appendChild(c);
  voiceB.title = "record the narration (say / voiceover lines) in your voice";
  gridB.title = "a coordinate grid and the mouse position over the animation; click an object to select it";
  gridB.addEventListener("click", () => {
    const on = inspector.toggleGrid();
    gridB.style.background = on ? "#2f6f8f" : "";
    status("ok", on ? "grid on: click any object to see it and its code" : "grid off");
  });
  for (const c of [logo, fname, newB, openB, saveB, pick, run, autoL, share, helpB, replB, voiceB, gridB, docs]) bar.appendChild(c);
  left.appendChild(bar);
  left.appendChild(main);
  const e = editor.create(main, { onChange: changed, words, onGutterClick: jumpToLine, onKey: onEditorKey });
  main.appendChild(help);
  main.appendChild(voice);
  for (const c of [tl, repl, statusEl]) left.appendChild(c);
  root.appendChild(left);
  root.appendChild(right);
  document.body.appendChild(root);
  ui = {
    editor: e, status: statusEl, auto, right, fname, help, helpQ, helpList, repl, replOut, replIn,
    voice, voiceList, voiceSum, tl, pick,
  };
  timelineEvents(tl);
  window.addEventListener("resize", () => renderTimeline());
  voiceB.addEventListener("click", toggleVoice);
  voiceX.addEventListener("click", toggleVoice);
  voiceList.addEventListener("click", ev => {
    const b = (ev.target               ).closest("button[data-a]");
    if (b) voiceAction(b.getAttribute("data-a") , parseInt(b.closest(".vr") .getAttribute("data-i") ));
  });
  voiceSave.addEventListener("click", () => {
    recorder.saveFolder().then(n => status("ok", `\u2713 saved ${n} clips`)).catch((err     ) => status("error", `not saved: ${err?.message}`));
  });
  voiceLoad.addEventListener("click", () => {
    recorder.loadFolder().then(n => { status("ok", `\u2713 loaded ${n} clips`); runCode(); renderVoice(); })
      .catch((err     ) => status("error", `not loaded: ${err?.message}`));
  });
  pick.addEventListener("change", () => {
    const n = pick.value;
    if (n && confirmDiscard()) {
      loadText(examples.find(([, nm]) => nm === n) [2], undefined, undefined);
      file.name = n + (editor.scriptMode(text()) ? ".txt" : ".js");
      file.dirty = true;
      showFileName();
    }
    pick.value = "";
  });
  run.addEventListener("click", () => runCode());
  newB.appendChild(option("", "New\u2026"));
  for (const [n] of templates) newB.appendChild(option(n, n));
  newB.addEventListener("change", () => { if (newB.value) newFile(newB.value); newB.value = ""; });
  openB.addEventListener("click", () => openFile());
  saveB.addEventListener("click", ev => saveFile(ev.shiftKey));
  helpB.addEventListener("click", toggleHelp);
  helpX.addEventListener("click", toggleHelp);
  replB.addEventListener("click", toggleRepl);
  helpQ.addEventListener("input", renderHelp);
  helpQ.addEventListener("keydown", ev => { if (ev.key === "Escape") toggleHelp(); });
  helpList.addEventListener("click", ev => {
    const ins = (ev.target               ).closest("[data-ins]")?.getAttribute("data-ins");
    if (ins) editor.insert(ed(), ins + "\n");
  });
  replIn.addEventListener("keydown", onReplKey);
  share.addEventListener("click", () => {
    location.hash = `code=${encode(text())}`;
    navigator.clipboard?.writeText(location.href);
    status("ok", "\u2713 link copied: the code is in the URL");
  });
  window.addEventListener("keydown", onGlobalKey);
  window.addEventListener("beforeunload", ev => { if (file.dirty && file.handle) ev.preventDefault(); });
  let kept                = null;
  try { kept = localStorage.getItem(storeKey); } catch { /* storage off */ }
  editor.setValue(e, codeFromUrl() ?? kept ?? examples[0][2]);
  file.name = undefined; file.handle = undefined; file.dirty = false;
  showFileName();
  replPrint("r-out", "clanim REPL (JavaScript). It sees what your code defined (after Run). help() lists the REPL commands: names(), objects(), doc(circle), seek(2).");
  setInterval(followPlayback, 150);
  setInterval(followTimeline, 50);
  return right;
}

/** Start the playground (once): the editor, the player on the right, the example sources. */
export function init()                {
  if (ui) return Promise.resolve();
  const right = build();
  player.init({ parent: right });
  inspector.attach(right, onSelect);
  const w = window       ;
  w.clanim = Object.assign(w.clanim ?? {}, { playground: { runCode, replEval, loadText, examples, sandbox, editor: ed, text } });
  runCode();
  return Promise.all([
    loadExamples().then(() => { if (ui) fillExamples(ui.pick); runCode(); }),
    recorder.load().then(() => runCode()),              // recorded clips change the timing
  ]).then(() => undefined);
}
