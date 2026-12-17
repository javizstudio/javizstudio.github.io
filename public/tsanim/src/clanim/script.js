/**
 * clanim script: a plain-text language for animations, for people who don't write code.
 * One action per line; actions run one after another.
 *
 *     title "Area under a curve"
 *     axes x from 0 to 5, y from 0 to 6
 *     plot f(x) = x^2/4 + 1
 *     label f
 *     area under f from 1 to 4
 *     say "The shaded part is the area under f."
 *
 * `compile` turns the text into a scene; `run` returns `{ scene }` or `{ error, line }`.
 * The language is described in docs/script.md.
 */
import * as geom from "./geom.js";
import * as color from "./color.js";
import * as s from "./shapes.js";
import * as a from "./anim.js";
import * as tex from "./tex.js";
import * as ann from "./annotate.js";
import * as lay from "./layout.js";
import * as fx from "./fx.js";
import * as rate from "./rate.js";
import * as brand from "./brand.js";
import * as charts from "./charts.js";
import * as voice from "./voice.js";
import * as video from "./video.js";
                                                             
import { atom, exData, exInfo, exMessage, flattenMaps, isMap, maxBy, merge, minBy, selectKeys } from "./util.js";

/** An environment: the objects made so far, the time, and so on (immutable, like the Clojure map). */
                                      
/** A token of a script line: a word, a "quoted text", or a separator (`,` or `=`). */
                                                             
/** What one action compiles to: instant steps before, animations, steps after (or ready-made steps). */
                                                                                                                              

const hasOwn = (o        , k                    )          => k !== undefined && Object.prototype.hasOwnProperty.call(o, k);
const str = (x         )         => (x === undefined || x === null ? "" : String(x));

/** Throw a script error (a message the user reads). */
export function fail(msg        )        {
  throw exInfo(msg, { script: true });
}

// =============================================================================
// Math formulas: "x^2/2 + 3sin(x)" -> a function of x, and LaTeX for labels
// =============================================================================
const mathFns = new Map                               ([
  ["sin", Math.sin], ["cos", Math.cos], ["tan", Math.tan],
  ["asin", Math.asin], ["acos", Math.acos], ["atan", Math.atan],
  ["sqrt", Math.sqrt], ["abs", Math.abs], ["exp", Math.exp],
  ["ln", Math.log], ["log", Math.log10], ["floor", Math.floor], ["ceil", Math.ceil],
]);

const mathTex                         = {
  sin: "\\sin", cos: "\\cos", tan: "\\tan", asin: "\\arcsin", acos: "\\arccos",
  atan: "\\arctan", ln: "\\ln", log: "\\log",
};

const consts = new Map                ([["pi", Math.PI], ["e", Math.E], ["tau", 2 * Math.PI]]);

                                                         

const trim = (x        ) => x.trim();
const isBlank = (x                           ) => x === undefined || x === null || x.trim() === "";

function formulaTokens(src        )         {
  let rest = trim(src);
  const out         = [];
  while (!isBlank(rest)) {
    const r = /^\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-z\u03c0]+)|(\*\*|[-+*/^()|\u00b7\u00d7]))/.exec(rest);
    if (!r) fail(`I can't read '${trim(rest)[0]}' in the formula`);
    const [m, num, id, op] = r;
    rest = trim(rest.slice(m.length));
    if (num !== undefined) out.push({ num: parseFloat(num) });
    else if (id !== undefined) out.push({ id: id === "\u03c0" ? "pi" : id });
    else out.push({ op: op === "**" ? "^" : op === "\u00b7" || op === "\u00d7" ? "*" : op });
  }
  return out;
}

const isOp = (t                  , o        ) => t?.op === o;

/** A syntax tree node: `["num", 2]`, `["add", l, r]`, ... */
                        
                            

function parseAtom(ts        , i        )         {
  const t = ts[i];
  if (t === undefined) fail("the formula ends too early");
  if (t.num !== undefined) return [["num", t.num], i + 1];
  if (t.id !== undefined) {
    const id = t.id;
    if (mathFns.has(id) && isOp(ts[i + 1], "(")) {
      const [arg, j] = parseSum(ts, i + 2);
      if (!isOp(ts[j], ")")) fail(`missing ) after ${id}(`);
      return [["call", id, arg], j + 1];
    }
    if (mathFns.has(id)) fail(`${id} needs brackets, like ${id}(x)`);
    if (consts.has(id)) return [["const", id], i + 1];
    if (id === "x") return [["var"], i + 1];
    fail(`unknown name '${id}' in the formula (use x, pi, e, sin, cos, sqrt, ...)`);
  }
  if (isOp(t, "(")) {
    const [e, j] = parseSum(ts, i + 1);
    if (!isOp(ts[j], ")")) fail("a bracket ( is not closed");
    return [["paren", e], j + 1];
  }
  if (isOp(t, "|")) {
    const [e, j] = parseSum(ts, i + 1);
    if (!isOp(ts[j], "|")) fail("missing the closing |");
    return [["call", "abs", e], j + 1];
  }
  fail(`unexpected '${t.op}' in the formula`);
}

function parsePower(ts        , i        )         {
  const [b, j] = parseAtom(ts, i);
  if (isOp(ts[j], "^")) {
    const [e, k] = parseUnary(ts, j + 1);
    return [["pow", b, e], k];
  }
  return [b, j];
}

function parseUnary(ts        , i        )         {
  if (isOp(ts[i], "-")) { const [e, j] = parseUnary(ts, i + 1); return [["neg", e], j]; }
  if (isOp(ts[i], "+")) return parseUnary(ts, i + 1);
  return parsePower(ts, i);
}

function parseProduct(ts        , i        )         {
  let [l, j] = parseUnary(ts, i);
  for (;;) {
    const t = ts[j];
    if (isOp(t, "*") || isOp(t, "/")) {
      const [r, k] = parseUnary(ts, j + 1);
      l = [isOp(t, "*") ? "mul" : "div", l, r]; j = k;
    } else if (t !== undefined && (t.num !== undefined || t.id !== undefined || isOp(t, "("))) {   // 2x, 3sin(x), x(x+1)
      const [r, k] = parsePower(ts, j);
      l = ["imul", l, r]; j = k;
    } else return [l, j];
  }
}

function parseSum(ts        , i        )         {
  let [l, j] = parseProduct(ts, i);
  for (;;) {
    const t = ts[j];
    if (isOp(t, "+") || isOp(t, "-")) {
      const [r, k] = parseProduct(ts, j + 1);
      l = [isOp(t, "+") ? "add" : "sub", l, r]; j = k;
    } else return [l, j];
  }
}

/** `"x^2 + 1"` -> a syntax tree. Throws with a readable message. */
export function parseFormula(src        )      {
  const ts = formulaTokens(src);
  if (ts.length === 0) fail("the formula is empty");
  const [e, j] = parseSum(ts, 0);
  if (j < ts.length) {
    const t = ts[j];
    fail(`unexpected '${t.op ?? t.id ?? t.num}' in the formula`);
  }
  return e;
}

/** Syntax tree -> `(x) => number`. */
export function formulaFn(e     )                        {
  const [k, a0, b0] = e;
  switch (k) {
    case "num": return () => a0;
    case "const": { const v = consts.get(a0) ; return () => v; }
    case "var": return x => x;
    case "paren": return formulaFn(a0);
    case "neg": { const f = formulaFn(a0); return x => -f(x); }
    case "call": { const h = mathFns.get(a0) ; const f = formulaFn(b0); return x => h(f(x)); }
  }
  const f = formulaFn(a0), h = formulaFn(b0);
  switch (k) {
    case "add": return x => f(x) + h(x);
    case "sub": return x => f(x) - h(x);
    case "mul": case "imul": return x => f(x) * h(x);
    case "div": return x => f(x) / h(x);
    case "pow": return x => Math.pow(f(x), h(x));
    default: return fail(`bad formula ${JSON.stringify(e)}`);
  }
}

function prec([k]     )         {
  switch (k) {
    case "add": case "sub": return 1;
    case "mul": case "imul": case "div": case "neg": return 2;
    case "pow": return 3;
    default: return 4;
  }
}
const unparen = (e     )      => (e[0] === "paren" ? unparen(e[1]) : e);
const wrap = (e     , p        )         => (prec(e) < p ? `\\left(${formulaTex(e)}\\right)` : formulaTex(e));
const numTex = (n        ) => String(n);

/** Syntax tree -> LaTeX, e.g. `"\\frac{x^{2}}{2} + 1"`. */
export function formulaTex(e     )         {
  const [k, a0, b0] = e;
  switch (k) {
    case "num": return numTex(a0);
    case "const": return ({ pi: "\\pi", e: "e", tau: "\\tau" }                          )[a0];
    case "var": return "x";
    case "paren": return `\\left(${formulaTex(a0)}\\right)`;
    case "neg": return `-${wrap(a0, 2)}`;
    case "call":
      switch (a0) {
        case "sqrt": return `\\sqrt{${formulaTex(unparen(b0))}}`;
        case "abs": return `\\left|${formulaTex(unparen(b0))}\\right|`;
        case "exp": return `e^{${formulaTex(unparen(b0))}}`;
        case "floor": return `\\lfloor ${formulaTex(unparen(b0))} \\rfloor`;
        case "ceil": return `\\lceil ${formulaTex(unparen(b0))} \\rceil`;
        default: return `${mathTex[a0]}\\left(${formulaTex(unparen(b0))}\\right)`;
      }
    case "add": return `${formulaTex(a0)} + ${wrap(b0, 1)}`;
    case "sub": return `${formulaTex(a0)} - ${wrap(b0, 2)}`;
    case "mul": return `${wrap(a0, 2)} \\cdot ${wrap(b0, 2)}`;
    case "imul": return `${wrap(a0, 2)} ${wrap(b0, 3)}`;
    case "div": return `\\frac{${formulaTex(unparen(a0))}}{${formulaTex(unparen(b0))}}`;
    case "pow": return `${wrap(a0, 4)}^{${formulaTex(unparen(b0))}}`;
    default: return fail(`bad formula ${JSON.stringify(e)}`);
  }
}

/** A number written as a formula without x: 2, -1.5, pi/2, 2*pi, sqrt(2). */
function numberOf(src        )         {
  const v = formulaFn(parseFormula(src))(NaN);
  if (!Number.isFinite(v)) fail(`'${src}' is not a number`);
  return v;
}

// =============================================================================
// Lines: comments, indentation, tokens
// =============================================================================
const isQuote = (c        ) => c === "\"" || c === "\u201c" || c === "\u201d";

/** Cut a # comment (outside quotes); #RRGGBB colours stay. */
function stripComment(src        )         {
  let inQ = false;
  for (let i = 0; i < src.length; i++) {
    const c = src.charAt(i);
    if (isQuote(c)) inQ = !inQ;
    else if (c === "#" && !inQ && !/^#[0-9A-Fa-f]{6}\b/.test(src.slice(i))) return src.slice(0, i);
  }
  return src;
}

/**
 * Words, "quoted text", and the separators , and =. A bracket at the start of a word is
 * dropped, so (2, 3) reads like 2, 3; sqrt(2) stays one word.
 */
export function tokenize(src        )        {
  const out        = [];
  let cur                = null, depth = 0;
  const flush = () => { if (cur !== null) out.push({ w: cur }); };
  let i = 0;
  while (i < src.length) {
    const c = src.charAt(i);
    if (cur === null && isQuote(c)) {
      let end = i + 1;
      for (;;) {
        if (end >= src.length) fail("a text in quotes \" is not closed");
        if (isQuote(src.charAt(end))) break;
        end++;
      }
      out.push({ str: src.slice(i + 1, end) });
      cur = null; depth = 0; i = end + 1;
    } else if (depth === 0 && /^\s$/.test(c)) {
      flush(); cur = null; depth = 0; i++;
    } else if (depth === 0 && (c === "," || c === "=")) {
      flush(); out.push({ p: c }); cur = null; depth = 0; i++;
    } else if (c === "(") {
      if (cur === null) { depth = 0; i++; }
      else { cur += c; depth++; i++; }
    } else if (c === ")") {
      if (depth > 0) { cur = str(cur) + c; depth--; i++; }
      else { flush(); cur = null; depth = 0; i++; }
    } else {
      cur = str(cur) + c; i++;
    }
  }
  flush();
  return out;
}

/**
 * `"at 8s: hide everything"` -> `["at 8s", "hide everything"]`; undefined if the line is
 * not a block header (together / at / say "...":).
 */
function headerSplit(text        )                               {
  let i                    ;
  let inQ = false;
  for (let k = 0; k < text.length; k++) {
    const c = text.charAt(k);
    if (isQuote(c)) inQ = !inQ;
    else if (c === ":" && !inQ) { i = k; break; }
  }
  if (i !== undefined && /^(together|at\s)/i.test(text)) return [trim(text.slice(0, i)), trim(text.slice(i + 1))];
  if (i !== undefined && /^say\s/i.test(text) && i === text.length - 1) return [trim(text.slice(0, i)), ""];
  return undefined;
}

/** A command added by a plugin: (env, tokens after the verb, raw block text) -> [env, unit]. */
                                                                         
/** A noun added by a plugin: (env, tokens) -> [opts, mobject, extra object fields?]. */
                                                                                                 

/** verb -> (env, tokens, raw) => [env, unit]: commands added by plugins. */
export const commands = atom                         ({});
/** noun -> (env, tokens) => [opts, mob, extra]: things that can be made or changed into. */
export const nouns = atom                      ({});
const rawVerbs = new Set        (["code"]);   // `verb ...:` takes the indented lines as they are

const getCommand = (v                    )                      => (hasOwn(commands.deref(), v) ? commands.deref()[v ] : undefined);
const getNoun = (v                    )                   => (hasOwn(nouns.deref(), v) ? nouns.deref()[v ] : undefined);

/**
 * Add a script command (for plugins). f gets env, the tokens after the verb, and for
 * `{ raw: true }` commands the indented text under `verb ...:`; it returns [env, unit].
 */
export function registerCommand(verb        , f         , { raw }                    = {})       {
  if (raw) rawVerbs.add(verb);
  commands.swap(m => ({ ...m, [verb]: f }));
}

/**
 * Add a thing scripts can make (`noun ... as x`) and change into (`change x to noun ...`).
 * f gets env and tokens and returns [opts, mob] or [opts, mob, extraObjectFields]; the mob is
 * placed by clanim.
 */
export function registerNoun(noun        , f      )       {
  nouns.swap(m => ({ ...m, [noun]: f }));
}

/** Set by index.ts: (name) => a registered scene, for `intro` and `outro`. */
export const findScene = atom                                     (() => undefined);

/**
 * Set by the playground (clanim/sandbox): a factory `() => (src, objFn) => value` that
 * evaluates ```js blocks. `objFn(name)` gives a script object's mobject.
 */
export const codeSession = atom                                                                   (null);

const indentOf = (x        ) => /^ */.exec(x) [0].length;

function dedent(ls          )         {
  const k = Math.min(1000, ...ls.filter(x => !isBlank(x)).map(indentOf));
  return ls.map(x => (isBlank(x) ? "" : x.slice(Math.min(k, x.length)))).join("\n");
}

                                                                                                                              

function splitLines(src        )           {
  const ls = src.split(/\r?\n/);
  while (ls.length > 1 && ls[ls.length - 1] === "") ls.pop();
  return ls;
}

/** Lines -> [{n, indent, text}]; ```js blocks and `code ...:` blocks keep their lines as raw text. */
function sourceLines(src        )         {
  const ls                     = splitLines(src).map((x, i) => [i + 1, x.replaceAll("\t", "  ")]);
  const out         = [];
  let k = 0;
  while (k < ls.length) {
    const [n, raw] = ls[k];
    const t = trim(raw), ind = indentOf(raw);
    const fm = /^```\s*(js|javascript|clojure|clj)?\s*$/.exec(t);
    if (fm) {
      let close = k + 1;
      while (close < ls.length && trim(ls[close][1]) !== "```") close++;
      if (close >= ls.length) throw exInfo(`a \`\`\`${fm[1] ?? "js"} block is not closed with \`\`\``, { line: n });
      out.push({ n, indent: ind, text: "js", raw: dedent(ls.slice(k + 1, close).map(x => x[1])), jsBlock: true, fence: fm[1] ?? "js" });
      k = close + 1;
      continue;
    }
    const line = stripComment(raw).trimEnd();
    const tt = trim(line);
    const v = (/^\S+/.exec(tt)?.[0] ?? "").toLowerCase();
    if (isBlank(line)) { k++; continue; }
    if (rawVerbs.has(v) && tt.endsWith(":")) {
      let body                     = [];
      for (let j = k + 1; j < ls.length && (isBlank(ls[j][1]) || indentOf(ls[j][1]) > ind); j++) body.push(ls[j]);
      while (body.length && isBlank(body[body.length - 1][1])) body.pop();
      out.push({ n, indent: ind, text: tt.slice(0, -1), raw: dedent(body.map(x => x[1])) });
      k += 1 + body.length;
    } else {
      out.push({ n, indent: ind, text: tt });
      k++;
    }
  }
  return out;
}

function blocks(lines        )         {
  const out         = [];
  let k = 0;
  while (k < lines.length) {
    const l = lines[k];
    let e = k + 1;
    while (e < lines.length && lines[e].indent > l.indent) e++;
    out.push({ ...l, children: blocks(lines.slice(k + 1, e)) });
    k = e;
  }
  return out;
}

// =============================================================================
// Reading words
// =============================================================================
/** The lower-case word of a token (undefined for quoted text and separators). */
export function word(t                 )                     {
  return t?.w === undefined ? undefined : t.w.toLowerCase();
}

/** A token as the user wrote it (for error messages). */
export function tokStr(t                 )                     {
  if (t === undefined) return undefined;
  return t.w ?? (t.str !== undefined ? `"${t.str}"` : t.p);
}

/** Read a number (or a formula like pi/2) -> [value, rest]. */
export function number(ts       , what        )                  {
  const t = ts[0];
  if (t?.w === undefined) fail(`expected a number for ${what}`);
  return [numberOf(t.w), ts.slice(1)];
}

/** Read a point like `2, 3` -> [[x, y], rest]. */
export function point(ts       , what        )                            {
  const [x, ts1] = number(ts, what);
  if (ts1[0]?.p !== ",") fail(`expected a point like 2, 3 for ${what}`);
  const [y, ts2] = number(ts1.slice(1), what);
  return [[x, y], ts2];
}

const timeUnits = new Set(["s", "sec", "secs", "second", "seconds"]);

/** Read a time like `2s` or `2 seconds` -> [seconds, rest]. */
export function duration(ts       )                  {
  const w = word(ts[0]);
  const m = w === undefined ? null : /^(-?[\d.]+)\s*(s|sec|secs|second|seconds)?$/.exec(w);
  if (!m) fail("expected a time, like 2s");
  const [, n, unit] = m;
  const rest = ts.slice(1);
  return [parseFloat(n), unit === undefined && timeUnits.has(word(rest[0]) ) ? rest.slice(1) : rest];
}

/** 0..5 | from 0 to 5 | 0 to 5 */
function readRange(ts0       , what        )                            {
  const ts = word(ts0[0]) === "from" ? ts0.slice(1) : ts0;
  const w = ts[0]?.w;
  const m = w === undefined ? null : /^(.+?)\.\.(.+)$/.exec(w);
  if (m) return [[numberOf(m[1]), numberOf(m[2])], ts.slice(1)];
  const [lo, ts1] = number(ts, what);
  if (word(ts1[0]) !== "to") fail(`expected a range like 0 to 5 for ${what}`);
  const [hi, ts2] = number(ts1.slice(1), what);
  if (!(lo < hi)) fail(`the range ${lo} to ${hi} goes backwards`);
  return [[lo, hi], ts2];
}

const places = new Map                ([
  ["top", "up"], ["bottom", "down"], ["left", "left"], ["right", "right"], ["center", "center"],
  ["centre", "center"], ["middle", "center"], ["top-left", "ul"], ["top-right", "ur"],
  ["bottom-left", "dl"], ["bottom-right", "dr"],
]);

const sideWords = new Map                ([["above", "up"], ["below", "down"], ["under", "down"], ["over", "up"]]);

/** The colour words a script knows (the palette and "gray"). */
export const colorWords              = new Set([...Object.keys(color.palette), "gray"]);

/** Is w a colour name? */
export const isColorWord = (w                    )          => w !== undefined && colorWords.has(w);
/** Alias of isColorWord (Clojure: `color-words*`). */
export const colorWordsStar = isColorWord;

/** A colour word or #RRGGBB -> the colour the library takes ("gray" is "grey"). Throws if it isn't one. */
export function colorOf(w                    )         {
  if (w === "gray") return "grey";
  if (w !== undefined && colorWords.has(w)) return w;
  if (/^#[0-9a-fA-F]{6}$/.test(w ?? "")) return w ;
  return fail(`'${str(w)}' is not a colour (try ${[...colorWords].sort().join(", ")}, or #FF8800)`);
}

/** Read a name -> [name, rest]. */
export function name(ts       )                  {
  const w = ts[0]?.w;
  if (!(w !== undefined && /^[A-Za-z_][\w-]*$/.test(w))) fail("expected a name");
  return [w, ts.slice(1)];
}

/** x = 2 (or just 2). */
function xValue(ts0       )                  {
  const ts = word(ts0[0]) === "x" && ts0[1]?.p === "=" ? ts0.slice(2) : ts0;
  return number(ts, "x");
}

let lastEase                    ;   // `ease ...` on the line being compiled

const optionNames                         = {
  as: "as", at: "at", x: "at x =", filled: "filled", rel: "above/below/next to", range: "from ... to",
  enter: "fading/growing/spinning/instantly", strokeWidth: "stroke",
};

/** Read the options after an action. `allowed` is a set of option keys (camelCase). */
export function opts(ts0       , allowed                        , verb        )                      {
  const ok = allowed instanceof Set ? allowed : new Set(allowed);
  let ts = ts0;
  let o                      = {};
  while (ts.length > 0) {
    const t = ts[0];
    const w = word(t);
    const nxt = ts.slice(1);
    const num = (key        ) => { const [v, r] = number(nxt, w ); o = { ...o, [key]: v }; ts = r; };
    if (t.p === ",") ts = nxt;
    else if (w === "as") { const [n, r] = name(nxt); o = { ...o, as: n }; ts = r; }
    else if (w === "at") {
      const w2 = word(nxt[0]);
      const two = `${str(w2)}-${str(word(nxt[1]))}`;
      if (places.has(two)) { o = { ...o, at: places.get(two) }; ts = nxt.slice(2); }
      else if (w2 !== undefined && places.has(w2)) { o = { ...o, at: places.get(w2) }; ts = nxt.slice(1); }
      else if (w2 === "x" && nxt[1]?.p === "=") { const [v, r] = xValue(nxt); o = { ...o, x: v }; ts = r; }
      else { const [p, r] = point(nxt, "at"); o = { ...o, at: p }; ts = r; }
    }
    else if (w === "color" || w === "colour" || w === "in") { o = { ...o, color: colorOf(word(nxt[0])) }; ts = nxt.slice(1); }
    else if (isColorWord(w) || /^#[0-9a-fA-F]{6}$/.test(w ?? "")) { o = { ...o, color: colorOf(w) }; ts = nxt; }
    else if (w === "filled") { o = { ...o, filled: true }; ts = nxt; }
    else if (w === "fill") { o = { ...o, fill: colorOf(word(nxt[0])) }; ts = nxt.slice(1); }
    else if (w === "radius" || w === "size" || w === "width" || w === "height" || w === "length") num(w);
    else if (w === "over") { const [d, r] = duration(nxt); o = { ...o, over: d }; ts = r; }
    else if (w === "slowly") { o = { ...o, over: 2 }; ts = nxt; }
    else if (w === "quickly") { o = { ...o, over: 0.4 }; ts = nxt; }
    else if (w === "from") { const [rg, r] = readRange(ts, "from"); o = { ...o, range: rg }; ts = r; }
    else if (w !== undefined && sideWords.has(w)) { const [n, r] = name(nxt); o = { ...o, rel: [sideWords.get(w), n] }; ts = r; }
    else if ((w === "left" || w === "right") && word(nxt[0]) === "of") { const [n, r] = name(nxt.slice(1)); o = { ...o, rel: [w, n] }; ts = r; }
    else if (w === "next" && word(nxt[0]) === "to") { const [n, r] = name(nxt.slice(1)); o = { ...o, rel: ["right", n] }; ts = r; }
    else if (w === "dashed") { o = { ...o, dashed: true }; ts = nxt; }
    else if (w === "solid") { o = { ...o, solid: true }; ts = nxt; }
    else if (w === "fading" || w === "growing" || w === "spinning" || w === "drawing") { o = { ...o, enter: w }; ts = nxt; }
    else if (w === "ease") {
      const r = word(nxt[0]);
      if (!(r !== undefined && hasOwn(rate.byName, r))) {
        fail(`'${str(word(nxt[0]))}' is not an easing; try ${Object.keys(rate.byName).join(", ")}`);
      }
      lastEase = r;
      ts = nxt.slice(1);
    }
    else if (w === "linear" || w === "steadily") { lastEase = "linear"; ts = nxt; }
    else if (w === "gap") num("gap");
    else if (w === "stroke") num("strokeWidth");
    else if (w === "z") num("z");
    else if (w === "instantly") { o = { ...o, enter: "instantly", over: 0 }; ts = nxt; }
    else if (w === "opaque") { o = { ...o, opaque: true }; ts = nxt; }
    else if (w === "plain") { o = { ...o, plain: true }; ts = nxt; }
    else fail(`I don't understand '${tokStr(t)}' here`);
  }
  if (o.enter === "instantly" && !ok.has("enter")) { const { enter: _e, ...rest } = o; o = rest; }   // on an action: no time
  for (const k of Object.keys(o)) {
    if (!ok.has(k)) fail(`'${optionNames[k] ?? k}' can't be used with ${verb}`);
  }
  return o;
}

// =============================================================================
// Compiling: env holds the objects made so far
// =============================================================================
const emptyEnv      = { axes: undefined, objs: {}, last: undefined, shown: [], n: {}, t: 0 };

/** The scene id of script object n: "c" -> "c". */
export const mobId = (n        )         => n;

const objOf = (env     , n                    )      => (n !== undefined && hasOwn(env.objs, n) ? env.objs[n] : undefined);

/** The object called n (`it` is the last one made). Throws if there is none. */
export function obj(env     , n0        )      {
  const n = n0 === "it" ? (env.last ?? fail("'it' means the last thing made, but nothing is made yet")) : n0;
  const o = objOf(env, n);
  if (o) return o;
  const ns = Object.keys(env.objs);
  return fail(`there is nothing called '${n}'${ns.length ? ` (made so far: ${ns.sort().join(", ")})` : ""}`);
}

const freshName = (env     , base        ) => base + ((env.n[base] ?? 0) + 1);

/** A point in the script's coordinates: the axes' if there are axes, else the screen's. */
export function pt(env     , [x, y]          )           {
  return env.axes ? s.c2p(env.axes, [x, y]) : [x, y, 0];
}

function onScreen(m         )          {
  const [fw, fh] = lay.frameSize();
  const halfW = fw / 2 - 0.2, halfH = fh / 2 - 0.2;
  const [[x0, y0], [x1, y1]] = lay.bbox(m);
  const dx = x0 < -halfW ? -halfW - x0 : x1 > halfW ? halfW - x1 : 0;
  const dy = y0 < -halfH ? -halfH - y0 : y1 > halfH ? halfH - y1 : 0;
  return lay.shifted(m, [dx, dy]);
}

/** Move a shape's centre into pos, so it scales and turns about its middle. */
export function recenter(m         )          {
  const c = geom.v3(lay.center(m));
  const d = c.map((x, i) => x - m.pos[i]);
  const sub = (p          ) => p.map((x, i) => x - d[i]);
  switch (m.kind) {
    case "curve": {
      const out          = { ...m, points: m.points .map(sub)       , pos: c };
      if (m.holes) out.holes = m.holes.map(h => h.map(sub)       );
      return out;
    }
    case "group":
      return { ...m, children: m.children .map(ch => ({ ...ch, pos: sub(ch.pos)        })), pos: c };
    default: return m;
  }
}

/** Apply at / rel options to a new mobject. */
export function place(env     , m         , o                     )          {
  const { at, rel } = o;
  if (typeof at === "string") return at === "center" ? lay.centeredAt(m, [0, 0]) : lay.toEdge(m, at       );
  if (at) return lay.centeredAt(m, pt(env, at));
  if (rel) {
    const [d, n] = rel;
    return onScreen(lay.nextTo(m, obj(env, n).mob, d, o.gap !== undefined ? { buff: o.gap } : {}));
  }
  return m;
}

const mathLike = (x        ) => x.length <= 2 || /[\\^_=+\-*/<>()0-9]/.test(x);

/** A label: LaTeX when it looks like maths, plain text otherwise. */
export function labelMob(x        , { color: c, size }                                    = {})          {
  return mathLike(x)
    ? tex.tex(x, { fontSize: size ?? 40, color: c ?? "white" })
    : s.text(x, { fontSize: size ?? 32, color: c ?? "white" });
}

const plotColors = ["blue", "yellow", "green", "red", "purple", "orange", "teal", "pink"];

/** What one action compiles to: instant steps before, animations, steps after. */
export function unit(anims                         , dur        , { pre, post }                                = {})       {
  return { anims: [...anims], dur, pre: [...(pre ?? [])], post: [...(post ?? [])] };
}

/** The steps a unit stands for. */
export function unitSteps({ anims, dur, pre, post, steps }      )        {
  return steps ?? [...(pre ?? []), ...(anims && anims.length ? [a.play({ runTime: dur }, ...anims)] : []), ...(post ?? [])];
}

let line_                    ;   // the script line being compiled (objects remember where they were made)
/** The script line being compiled. */
export const currentLine = ()                     => line_;
/** Run f with the current line set to n (Clojure's `binding [*line* n]`). */
export function withLine   (n                    , f         )    {
  const old = line_;
  line_ = n;
  try { return f(); } finally { line_ = old; }
}

/** Record object `n` and show it. */
export function define(env     , n        , o                     )      {
  return {
    ...env,
    objs: { ...env.objs, [n]: { ...o, name: n, id: mobId(n), line: line_ ?? objOf(env, n)?.line } },
    last: n,
    shown: [...env.shown.filter((x        ) => x !== n), n],
  };
}

const bump = (env     , base        )      => ({ ...env, n: { ...env.n, [base]: (env.n[base] ?? 0) + 1 } });

/** A name for a new object: its `as` name, or base + a number -> [name, env]. */
export function newName(env     , o                     , base        )                {
  if (o.as !== undefined) {
    if (["it", "everything", "all"].includes(o.as)) fail(`'${o.as}' can't be used as a name`);
    return [o.as, env];
  }
  return [freshName(env, base), bump(env, base)];
}

// patch fields of object n
const patchObj = (env     , n        , patch                     )      =>
  ({ ...env, objs: { ...env.objs, [n]: { ...env.objs[n], ...patch } } });
const updateObj = (env     , n        , f                         )      => patchObj(env, n, { mob: f(env.objs[n].mob) });

// --- followers: things that sit on a graph and move with a value x -----------
const keptKeys = ["opacity", "draw", "scale", "strokeColor", "fillColor", "fillOpacity", "z"];

/**
 * Recompute mobject `id` from tracker `tid` each frame, keeping what animations did to it
 * (fades, colour, highlight). Gone if it was hidden.
 */
function follower(id        , tid        , atX                        )       {
  return a.always(id, (st, _t) => {
    const m = st.mobs[id];
    return m ? merge(atX(a.value(st, tid) ), selectKeys(m, keptKeys)) : undefined;
  });
}

const trackerId = (n        ) => `${n}.x`;

// =============================================================================
// Actions
// =============================================================================
function makeAxes(env     , ts0       )              {
  let ts = ts0;
  let xr                              , yr                              ;
  for (;;) {
    const w = word(ts[0]);
    if (ts[0]?.p === ",") ts = ts.slice(1);
    else if (w === "x") { [xr, ts] = readRange(ts.slice(1), "x"); }
    else if (w === "y") { [yr, ts] = readRange(ts.slice(1), "y"); }
    else break;
  }
  const o = opts(ts, new Set(["over", "plain", "width", "height", "color"]), "axes");
  const xrange = xr ?? [-5, 5], yrange = yr ?? [-3, 3];
  const step = (lo        , hi        ) => {
    const r = (hi - lo) / 8;
    const p = Math.pow(10, Math.floor(Math.log10(r)));
    const k = r / p;
    return p * (k < 1.5 ? 1 : k < 3.5 ? 2 : k < 7.5 ? 5 : 10);
  };
  const [fw, fh] = lay.frameSize();                      // landscape: 11 x 6
  const ax = s.axes({
    x: xrange, y: yrange,
    xLength: o.width ?? Math.min(11, fw - 3.2), yLength: o.height ?? (fh > fw ? 0.45 * fh : Math.min(6, fh - 2)),
    step: [step(xrange[0], xrange[1]), step(yrange[0], yrange[1])], numbers: !o.plain,
    color: o.color ?? "grey", at: [0, -0.4],
  });
  const labels = ann.axisLabels(ax, "x", "y");
  const env2 = define({ ...env, axes: ax }, "axes", { kind: "axes", mob: ax, extra: [["axes.labels", labels]] });
  return [env2, unit([a.create(mobId("axes"), ax), a.fadeIn(mobId("axes.labels"), labels)], o.over ?? 1.5)];
}

/** Plots need axes; make default ones if there are none yet. */
function ensureAxes(env     )                          {
  return env.axes ? [env, undefined] : makeAxes(env, []);
}

const formulaStop = /\s+(?=(?:from|as|color|colour|in|over|slowly|quickly|dashed|thick|white|black|grey|gray|blue|teal|green|yellow|gold|orange|red|maroon|pink|purple|#[0-9a-f]{6})\b)/i;

/** `"x^2 + 1 from 0 to 3 as g"` -> `["x^2 + 1", "from 0 to 3 as g"]`. */
function splitFormula(src        )                   {
  const m = formulaStop.exec(src);
  return m ? [trim(src.slice(0, m.index)), src.slice(m.index + m[0].length)] : [trim(src), ""];
}

/** `"f(x) = x^2"` | `"y = x^2"` | `"x^2"` -> [name-or-undefined, formula text, rest text]. */
function readPlotHead(text        )                                       {
  let fname                    , body        ;
  let m                        ;
  if ((m = /^\s*([A-Za-z]\w*)\s*\(\s*x\s*\)\s*=([\s\S]*)$/.exec(text))) [, fname, body] = m;
  else if ((m = /^\s*y\s*=([\s\S]*)$/.exec(text))) body = m[1];
  else body = text;
  const [f, more] = splitFormula(body);
  return [fname, f, more];
}

/**
 * The graph of f inside the axes: the longest stretch that stays within the y range (a path
 * has no gaps, so 1/x shows one branch).
 */
function plotMob(ax         , f                       , [x0, x1]                  , c        )          {
  const [y0, y1] = ax.axes.y;
  const m = 0.02 * (y1 - y0);
  const inside = ([, y]          ) => Number.isFinite(y) && y0 - m <= y && y <= y1 + m;
  const pts             = [];
  for (let i = 0; i < 600; i++) { const x = geom.lerp(x0, x1, i / 599); pts.push([x, f(x)]); }
  const runs               = [];                       // partition-by inside, keep the inside runs
  let cur             = [], curIn = false;
  for (const p of pts) {
    const ins = inside(p);
    if (cur.length && ins !== curIn) { if (curIn) runs.push(cur); cur = []; }
    cur.push(p); curIn = ins;
  }
  if (cur.length && curIn) runs.push(cur);
  const best = runs.length ? maxBy(runs, r => r.length) : [[x0, 0], [x1, 0]];
  if (runs.length === 0) fail("the graph is outside the axes; make the y range bigger");
  return recenter(s.path(best.map(p => s.c2p(ax, p)), { color: c }));
}

function buildPlot(env     , fname                    , ftext        , range                              , c        )                      {
  const ast = parseFormula(ftext);
  const f = formulaFn(ast);
  const ax = env.axes;
  const r = range ?? ax.axes.x;
  return {
    kind: "plot", f, range: r, color: c,
    tex: `${fname ? `${fname}(x)` : "y"} = ${formulaTex(ast)}`,
    fname,
    mob: plotMob(ax, f, r, c),
  };
}

function makePlot(env0     , restText        )              {
  const [env1, pre] = ensureAxes(env0);
  const [fname, ftext, more] = readPlotHead(restText);
  const o = opts(tokenize(more), new Set(["range", "color", "as", "over"]), "plot");
  const nPlots = Object.values(env1.objs).filter((x     ) => x.kind === "plot").length;
  const c = o.color ?? plotColors[nPlots % plotColors.length];
  const auto = ["f", "g", "h"].find(x => !objOf(env1, x));
  let n        , env2     ;
  if (o.as !== undefined) [n, env2] = [o.as, env1];
  else if (fname) [n, env2] = [fname, env1];
  else if (auto) [n, env2] = [auto, env1];
  else [n, env2] = newName(env1, {}, "plot");
  const p = buildPlot(env2, fname, ftext, o.range, c);
  const env3 = define(env2, n, p);
  const u = unit([a.create(mobId(n), p.mob)], o.over ?? 2);
  return [env3, pre ? { ...u, pre: [...unitSteps(pre), ...u.pre ] } : u];
}

function plotObj(env     , n        )      {
  const o = obj(env, n);
  if (o.kind !== "plot") fail(`'${n}' is not a plot`);
  return o;
}

const baseOpts = ["as", "at", "rel", "color", "filled", "fill", "over", "enter", "strokeWidth", "z", "gap", "opaque"];

function readPoints(ts0       , what        )                      {
  let ts = ts0;
  const pts             = [];
  while (ts[0]?.w !== undefined && ts[1]?.p === "," && /^[-\d.(]|^pi/.test(ts[0].w)) {
    const [p, r] = point(ts, what);
    pts.push(p); ts = r;
  }
  return [pts, ts];
}

function shapeMob(env     , verb        , ts0       )                                 {
  const base = new Set(baseOpts);
  const plus = (...ks          ) => new Set([...base, ...ks]);
  const minus = (...ks          ) => new Set([...base].filter(k => !ks.includes(k)));
  const style = (o                     , dflt        ) => {
    const r                      = { color: o.color ?? dflt };
    if (o.strokeWidth !== undefined) r.strokeWidth = o.strokeWidth;
    if (o.z !== undefined) r.z = o.z;
    if (o.filled || o.fill) r.fillOpacity = 0.5;
    if (o.opaque) r.fillOpacity = 1;
    if (o.fill) r.fill = o.fill;
    return r;
  };
  switch (verb) {
    case "circle": { const o = opts(ts0, plus("radius"), verb); return [o, s.circle({ radius: o.radius ?? 1, ...style(o, "red") })]; }
    case "square": { const o = opts(ts0, plus("size"), verb); return [o, s.square({ side: o.size ?? 2, ...style(o, "blue") })]; }
    case "rectangle": { const o = opts(ts0, plus("width", "height"), verb); return [o, s.rectangle({ width: o.width ?? 4, height: o.height ?? 2, ...style(o, "white") })]; }
    case "triangle": { const o = opts(ts0, plus("size"), verb); return [o, s.triangle({ radius: (o.size ?? 2) / 2, ...style(o, "yellow") })]; }
    case "heart": { const o = opts(ts0, plus("size"), verb); return [o, s.heart({ size: o.size ?? 2, ...style(o, "red") })]; }
    case "star": { const o = opts(ts0, plus("size"), verb); const sz = o.size ?? 2; return [o, s.star({ outer: sz / 2, inner: sz / 5, ...style(o, "gold") })]; }
    case "dot": case "point": { const o = opts(ts0, plus("radius"), verb); return [o, s.dot({ radius: o.radius ?? 0.08, ...style(o, "white") })]; }
    case "polygon": {
      const [pts, ts] = readPoints(ts0, "polygon");
      if (pts.length < 3) fail("a polygon needs at least 3 corners, like: polygon 0,0 4,0 0,3");
      const o = opts(ts, minus("at", "rel"), verb);
      return [o, s.polygon(pts.map(p => pt(env, p)), style(o, "blue"))];
    }
    case "path": {
      const [pts, ts] = readPoints(ts0, "path");
      if (pts.length < 2) fail("a path needs at least 2 points, like: path 0,0 1,1 2,0");
      const o = opts(ts, minus("at", "rel", "filled", "fill"), verb);
      return [o, s.path(pts.map(p => pt(env, p)), style(o, "white"))];
    }
    case "line": case "arrow": {
      const [p, q, ts] = fromTo(ts0, verb);
      const o = opts(ts, new Set(["as", "color", "dashed", "over", "enter"]), verb);
      const c = { color: o.color ?? (verb === "arrow" ? "yellow" : "white") };
      return [o, verb === "arrow" ? ann.arrow(pt(env, p), pt(env, q), c)
        : o.dashed ? s.dashedLine(pt(env, p), pt(env, q), c)
        : s.line(pt(env, p), pt(env, q), c)];
    }
    case "vector": {
      const [q, ts] = point(ts0, "vector");
      const o = opts(ts, new Set(["as", "color", "over", "enter"]), verb);
      return [o, ann.arrow(pt(env, [0, 0]), pt(env, q), { color: o.color ?? "yellow" })];
    }
  }
  return fail(`I don't know '${verb}'`);
}

/** The animation that brings m in: drawn (default), or as the `enter` option says. */
export function appear(id        , m         , o                     , dflt = "drawing")       {
  switch (o.enter ?? dflt) {
    case "fading": return a.fadeIn(id, m);
    case "growing": return a.growFromCenter(id, m);
    case "spinning": return fx.spinIn(id, m);
    case "instantly": return a.anim(s0 => ({ ...s0, mobs: { ...s0.mobs, [id]: m } }));
    default: return a.create(id, m);
  }
}

function fromTo(ts0       , verb        )                              {
  if (word(ts0[0]) !== "from") fail(`${verb} needs: ${verb} from 0,0 to 3,2`);
  const [p, ts1] = point(ts0.slice(1), verb);
  if (word(ts1[0]) !== "to") fail(`${verb} needs: ${verb} from 0,0 to 3,2`);
  const [q, ts2] = point(ts1.slice(1), verb);
  return [p, q, ts2];
}

const coreNouns = ["circle", "square", "rectangle", "triangle", "star", "heart", "dot", "point", "polygon", "path", "line", "arrow", "vector"];

function makeShape(env0     , verb        , ts       )              {
  const [o, m0, extra] = getNoun(verb) (env0, ts);
  const m = recenter(place(env0, m0, o));
  const [n, env] = newName(env0, o, verb === "point" ? "dot" : verb);
  const grow = verb === "dot" || verb === "point";
  return [
    define(env, n, { kind: "shape", mob: m, ...extra }),
    unit([appear(mobId(n), m, o, grow ? "growing" : "drawing")], o.over ?? (grow ? 0.5 : 1)),
  ];
}

/** dot on f at x = 1: a dot that slides along f with `move p to x = 3`. */
function makeDotOn(env0     , ts0       )              {
  const [pn, ts] = name(ts0);
  const p = plotObj(env0, pn);
  const o = opts(ts, new Set(["x", "as", "color", "radius", "over"]), "dot on");
  if (o.x === undefined) fail("say where on the graph: dot on f at x = 1");
  const ax = env0.axes, f = p.f;
  const r = o.radius ?? 0.1, c = o.color ?? "white";
  const atX = (x        ) => s.dot({ at: s.c2p(ax, [x, f(x)]), radius: r, color: c, z: 5 });
  const [n, env] = newName(env0, o, "p");
  const tid = trackerId(n);
  return [
    define(env, n, { kind: "follower", tracker: tid, atX, x: o.x, mob: atX(o.x), on: pn }),
    unit([a.growFromCenter(mobId(n), atX(o.x))], o.over ?? 0.5, { pre: [a.add(tid, a.tracker(o.x))], post: [follower(mobId(n), tid, atX)] }),
  ];
}

/** tangent to f at p (follows the dot p) | tangent to f at x = 2. */
function makeTangent(env0     , ts0       )              {
  const [pn, ts1] = name(ts0);
  const p = plotObj(env0, pn);
  let dotName                    , ts = ts1;
  if (word(ts[0]) === "at" && word(ts[1]) !== "x") [dotName, ts] = name(ts.slice(1));
  const dot = dotName !== undefined ? obj(env0, dotName) : undefined;
  if (dot && dot.kind !== "follower") fail(`'${dotName}' is not a dot on a graph`);
  const o = opts(ts, new Set(["x", "as", "color", "length", "over"]), "tangent");
  if (!(dot || o.x !== undefined)) fail("say where: tangent to f at x = 1, or tangent to f at p");
  const ax = env0.axes, f = p.f, half = (o.length ?? 4) / 2, c = o.color ?? "yellow", h = 1e-4;
  const atX = (x        ) => {
    const [px, py] = s.c2p(ax, [x, f(x)]);
    const [ax0, ay0] = s.c2p(ax, [x - h, f(x - h)]);
    const [ax1, ay1] = s.c2p(ax, [x + h, f(x + h)]);
    const dx = ax1 - ax0, dy = ay1 - ay0, l = Math.hypot(dx, dy);
    const [ux, uy] = Number.isFinite(l) && l > 0 ? [dx / l, dy / l] : [1, 0];
    return { ...s.line([-(half * ux), -(half * uy)], [half * ux, half * uy], { color: c, z: 4 }), pos: [px, py, 0] }           ;
  };
  const [n, env] = newName(env0, o, "tangent");
  const tid = dot ? dot.tracker : trackerId(n);
  const x0 = dot ? dot.x : o.x;
  return [
    define(env, n, { kind: "follower", tracker: tid, atX, x: x0, mob: atX(x0), on: pn, ownsTracker: !dot }),
    unit([a.create(mobId(n), atX(x0))], o.over ?? 1, { pre: dot ? [] : [a.add(tid, a.tracker(x0))], post: [follower(mobId(n), tid, atX)] }),
  ];
}

/** A plot's label, placed beside the end of the drawn curve. */
function plotLabelAt(m         , plot         , dir                    )          {
  const end = plot.points [plot.points .length - 1];
  return onScreen(lay.nextTo(m, plot.pos.map((x, i) => x + end[i]), (dir ?? "ur")       , { buff: 0.2 }));
}

function makeLabel(env0     , ts0       )              {
  const [tn, ts1] = name(ts0);
  const target = obj(env0, tn);
  let ts = ts1;
  let txt                    ;
  if (ts[0]?.str !== undefined) { txt = ts[0].str; ts = ts.slice(1); }
  const dirW = word(ts[0]);
  let dir                    ;
  if (dirW !== undefined && sideWords.has(dirW)) { dir = sideWords.get(dirW); ts = ts.slice(1); }
  else if (dirW === "left" || dirW === "right") { dir = dirW; ts = ts.slice(1); }
  const o = opts(ts, new Set(["as", "color", "size", "over"]), "label");
  txt = txt ?? target.tex ?? fail(`label ${tn} needs a text, like: label ${tn} "A"`);
  const m0 = target.tex
    ? tex.tex(txt , { fontSize: o.size ?? 36, color: o.color ?? target.color })
    : labelMob(txt , o);
  const base = `${target.name}-label`;
  const [n, env] = o.as !== undefined || objOf(env0, base) ? newName(env0, o, base) : [base, env0];
  switch (target.kind) {
    case "follower": {
      const d = dir ?? "ur";
      const atX = (x        ) => onScreen(lay.nextTo(m0, lay.center(target.atX(x)), d       , { buff: 0.3 }));
      return [
        define(env, n, { kind: "follower", tracker: target.tracker, atX, x: target.x, mob: atX(target.x) }),
        unit([a.fadeIn(mobId(n), atX(target.x))], o.over ?? 0.7, { post: [follower(mobId(n), target.tracker, atX)] }),
      ];
    }
    case "plot": {
      const m = plotLabelAt(m0, target.mob, dir);
      const env2 = ts0.some(t => t.str !== undefined) ? env : patchObjIn(env, tn, { label: { name: n, dir, opts: o } });
      return [define(env2, n, { kind: "shape", mob: m }), unit([a.write(mobId(n), m)], o.over ?? 1)];
    }
    default: {
      const m = onScreen(lay.nextTo(m0, target.mob, (dir ?? "up")       , { buff: 0.25 }));
      return [define(env, n, { kind: "shape", mob: m }), unit([a.write(mobId(n), m)], o.over ?? 1)];
    }
  }
}

// assoc-in [:objs n :k v]: creates the object when it is missing
const patchObjIn = (env     , n        , patch                     )      =>
  ({ ...env, objs: { ...env.objs, [n]: { ...objOf(env, n), ...patch } } });

function areaMob(env     , o                     , { f }                              , g                               )          {
  const [lo, hi] = o.range ?? fail("say where: area under f from 1 to 3");
  return recenter(ann.area(env.axes, f, [lo, hi], { color: o.color ?? "blue", fillOpacity: 0.45, ...(g ? { boundedBy: g.f } : {}) }));
}

function makeArea(env0     , ts0       )              {
  const kind = word(ts0[0]);
  if (kind !== "under" && kind !== "between") fail("write: area under f from 1 to 3, or area between f and g from 0 to 2");
  let [fname, ts] = name(ts0.slice(1));
  const f = plotObj(env0, fname);
  let g     ;
  if (kind === "between") {
    if (word(ts[0]) !== "and") fail("write: area between f and g from 0 to 2");
    const [gn, r] = name(ts.slice(1));
    g = plotObj(env0, gn); ts = r;
  }
  const o = opts(ts, new Set(["range", "color", "as", "over"]), "area");
  const m = areaMob(env0, o, f, g);
  const [n, env] = newName(env0, o, "area");
  return [define(env, n, { kind: "area", mob: m, f, g, color: o.color, range: o.range }), unit([a.fadeIn(mobId(n), m)], o.over ?? 1)];
}

function rectsMob(env     , o                     , f     )          {
  const [lo, hi] = o.range ?? env.axes.axes.x;
  const dx = o.width ?? (hi - lo) / 8;
  return recenter(ann.riemannRects(env.axes, f.f, { xRange: [lo, hi], dx, color: o.color ?? "blue", fillOpacity: 0.5 }));
}

function makeRects(env0     , ts0       )              {
  if (word(ts0[0]) !== "under") fail("write: rectangles under f from 0 to 4 width 0.5");
  const [fname, ts] = name(ts0.slice(1));
  const f = plotObj(env0, fname);
  const o = opts(ts, new Set(["range", "width", "color", "as", "over"]), "rectangles");
  const m = rectsMob(env0, o, f);
  const [n, env] = newName(env0, o, "rects");
  return [define(env, n, { kind: "rects", mob: m, f, opts: o }), unit([a.create(mobId(n), m)], o.over ?? 1.5)];
}

// --- early maths: number lines, fractions, bar charts --------------------------------------
/** number line from -5 to 5 [step 1] [length 10]: positions are then on the line (dot at 3, 0). */
function makeNumberLine(env0     , ts       )              {
  if (word(ts[0]) !== "line") fail("write: number line from -5 to 5");
  const o = opts(ts.slice(1), new Set(["range", "as", "at", "length", "gap", "over", "color"]), "number line");
  const nl = charts.numberLine({
    x: o.range ?? [-5, 5], length: o.length ?? 10, step: o.gap ?? 1,
    at: Array.isArray(o.at) ? o.at : [0, -0.5],
    ...(o.color ? { color: o.color } : {}),
  });
  const [n, env] = newName(env0, o, "numberline");
  return [define({ ...env, axes: nl }, n, { kind: "axes", mob: nl }), unit([appear(mobId(n), nl, o)], o.over ?? 1.5)];
}

function fractionOf(w                    )                   {
  const m = /^(\d+)\/(\d+)$/.exec(w ?? "");
  if (!m) fail("write a fraction like 3/4");
  return [parseInt(m[1], 10), parseInt(m[2], 10)];
}

function fractionMob(w                    , style        , o                     )          {
  const [n, d] = fractionOf(w);
  if (!(d > 0 && n <= d)) fail(`${w} is more than a whole; use a fraction like 3/4`);
  if (d > 24) fail("use at most 24 parts");
  return charts.fraction(n, d, {
    style: style       ,
    ...(o.color ? { color: o.color } : {}),
    ...(o.size ? { radius: o.size / 2, width: o.size, height: o.size / 4 } : {}),
  });
}

const fractionStyles = new Map([["pie", "pie"], ["bar", "bar"], ["circle", "pie"]]);

function fractionStyle(ts       )                  {
  const st = fractionStyles.get(word(ts[0]) ?? "");
  return st ? [st, ts.slice(1)] : ["pie", ts];
}

/** fraction 3/4 [pie | bar] [as fr]: 3 of 4 parts filled. */
function makeFraction(env0     , ts0       )              {
  const w = ts0[0]?.w;
  const [style, ts] = fractionStyle(ts0.slice(1));
  const o = opts(ts, new Set(["as", "at", "rel", "color", "size", "over", "enter"]), "fraction");
  const m = recenter(place(env0, fractionMob(w, style, o), o));
  const [n, env] = newName(env0, o, "fraction");
  return [define(env, n, { kind: "fraction", mob: m, style, o }), unit([appear(mobId(n), m, o)], o.over ?? 1)];
}

function chartItems(ts0       )                              {
  let ts = ts0;
  const out                     = [];
  for (;;) {
    const t = ts[0];
    if (t?.p === ",") { ts = ts.slice(1); continue; }
    const nx = ts[1]?.w;
    if (t !== undefined && (t.w !== undefined || t.str !== undefined) && nx !== undefined && Number.isFinite(Number(nx))
        && !["as", "at", "height", "width", "color", "over"].includes(word(t)          )) {
      out.push([t.str ?? t.w , Number(nx)]);
      ts = ts.slice(2);
    } else return [out, ts];
  }
}

function chartMob(items                    , o                     )          {
  return charts.barChart(items, {
    height: o.height ?? 4, width: o.width ?? Math.max(4, 1.6 * items.length),
    ...(o.color ? { color: o.color } : {}),
  });
}

/** bar chart A 3, B 5, C 2 [as bc] [height 4]: then change bc to A 4, B 1, C 6. */
function makeBarChart(env0     , ts0       )              {
  if (word(ts0[0]) !== "chart") fail("write: bar chart A 3, B 5, C 2");
  const [items, ts] = chartItems(ts0.slice(1));
  if (items.length === 0) fail("a bar chart needs labels and numbers: bar chart A 3, B 5");
  const o = opts(ts, new Set(["as", "at", "rel", "height", "width", "color", "over", "enter"]), "bar chart");
  const m = recenter(place(env0, chartMob(items, o), o));
  const [n, env] = newName(env0, o, "chart");
  return [define(env, n, { kind: "chart", mob: m, o, items }), unit([appear(mobId(n), m, o, "growing")], o.over ?? 1.2)];
}

const titleY = () => lay.frameSize()[1] / 2 - 0.7;

/** format vertical | square | landscape: the shape of the video (put it first). */
function makeFormat(env     , ts       )              {
  const f = word(ts[0]);
  if (!(f !== undefined && hasOwn(lay.formats, f))) fail("write: format vertical, format square, or format landscape");
  if (Object.keys(env.objs).length) fail("put format on the first line, before anything is drawn");
  lay.useFormat(f       );
  return [{ ...env, format: f }, { steps: [a.setFormat(f       )] }];
}

/** watermark "Hanzi with Tam" (or "logo.png"): in the corner for the whole video. */
function makeWatermark(env     , ts       )              {
  const x = ts[0]?.str ?? fail("write: watermark \"your channel\"");
  const o = opts(ts.slice(1), new Set(["at", "size"]), "watermark");
  const corner = typeof o.at === "string" ? o.at : "dr";
  return [env, { steps: [a.add(brand.watermarkId, brand.watermarkMob(x, { corner, ...(o.size !== undefined ? { size: o.size } : {}) }))] }];
}

/** intro NAME / outro NAME: a registered scene (e.g. a defscript) before or after this one. */
function makeBookend(env     , verb        , ts       )              {
  const n = ts[0]?.str ?? ts[0]?.w ?? fail(`write: ${verb} channel-intro`);
  const sc = findScene.deref()(n) ?? fail(`there is no scene called '${n}' to use as the ${verb}`);
  return [{ ...env, [verb]: sc }, { steps: [] }];
}

function makeText(env0     , verb        , ts       )              {
  const x = ts[0]?.str ?? fail(`${verb} needs text in quotes: ${verb} "..."`);
  const o = opts(ts.slice(1), verb === "title" ? new Set(["color", "size", "as", "over", "enter"]) : new Set(["color", "size", "as", "at", "rel", "over", "enter"]), verb);
  let m = verb === "title" ? s.text(x, { fontSize: o.size ?? 52, color: o.color ?? "white", at: [0, titleY()], fixed: true })
    : verb === "text" ? s.text(x, { fontSize: o.size ?? 40, color: o.color ?? "white" })
    : tex.tex(x, { fontSize: o.size ?? 60, color: o.color ?? "white" });
  if (verb !== "title") m = place(env0, m, o);
  const [n, env] = verb === "title" && o.as === undefined ? ["title", env0]                  : newName(env0, o, verb === "text" ? "text" : "eq");
  return [
    define(env, n, { kind: verb === "text" ? "text" : "formula", mob: m, style: o, verb }),
    unit([appear(mobId(n), m, o)], o.over ?? (verb === "formula" ? 1.5 : 1)),
  ];
}

function makeBrace(env0     , ts0       )              {
  const [tn, ts1] = name(ts0);
  const target = obj(env0, tn);
  const w0 = word(ts1[0]);
  const side = (w0 !== undefined && sideWords.get(w0)) || (w0 === "left" || w0 === "right" ? w0 : undefined);
  let ts = side ? ts1.slice(1) : ts1;
  let txt                    ;
  if (ts[0]?.str !== undefined) { txt = ts[0].str; ts = ts.slice(1); }
  const o = opts(ts, new Set(["as", "color", "over"]), "brace");
  const b = ann.brace(target.mob, (side || "down")       , { color: o.color ?? "white" });
  const m = recenter(s.group(txt !== undefined ? [b, ann.braceLabel(b, labelMob(txt, o))] : [b]));
  const [n, env] = newName(env0, o, "brace");
  return [define(env, n, { kind: "shape", mob: m }), unit([a.create(mobId(n), m)], o.over ?? 1)];
}

function makeGrid(env     , ts       )              {
  const o = opts(ts, new Set(["over", "color"]), "grid");
  const m = { ...ann.numberPlane(o.color ? { color: color.toRgb(o.color) } : {}), z: -1 };
  return [define(env, "grid", { kind: "grid", mob: m }), unit([a.create(mobId("grid"), m)], o.over ?? 1.5)];
}

// --- actions on things that exist ---------------------------------------------
const optionWords = new Set([
  "over", "slowly", "quickly", "in", "color", "colour", "as", "at", "to", "by", "from", "gap", "linear", "steadily",
  "ease", "fading", "growing", "spinning", "drawing", "stroke", "instantly", "opaque", "whole", "with",
]);

/** `a, b and c` -> [["a", "b", "c"], rest]: names up to the first option word. */
export function names(_env     , ts0       )                    {
  let ts = ts0;
  const out           = [];
  for (;;) {
    const t = ts[0], w = word(t);
    if (t?.p === "," || w === "and") ts = ts.slice(1);
    else if (w !== undefined && /^[A-Za-z_][\w-]*$/.test(t .w ) && !optionWords.has(w) && !colorWords.has(w)) { out.push(t .w ); ts = ts.slice(1); }
    else return [out, ts];
  }
}

/** The mobject ids of a script object: its own, the extra ones and `extraIds`. */
export function allIds(o                     )           {
  return [o.id, ...(o.extra ?? []).map((x     ) => x[0]), ...(o.extraIds ?? [])];
}

const nsOf = (id        )                     => { const i = id.indexOf("/"); return i < 0 ? undefined : id.slice(0, i); };
const nameOfId = (id        )         => { const i = id.indexOf("/"); return i < 0 ? id : id.slice(i + 1); };

/**
 * Fade out and remove mobject `id` and every part named id/... (plugin structures such as
 * arrays and graphs keep their parts that way).
 */
function fadeFamily(id        )       {
  const nm = nameOfId(id);
  return a.anim((s0, al) => {
    let st = s0;
    for (const k of Object.keys(s0.mobs)) {
      if (k === id || nm === nsOf(k)) {
        if (al >= 1) { const mobs = { ...st.mobs }; delete mobs[k]; st = { ...st, mobs }; }
        else st = { ...st, mobs: { ...st.mobs, [k]: { ...st.mobs[k], opacity: st.mobs[k].opacity * (1 - al) } } };
      }
    }
    return st;
  });
}

function hide(env0     , ts0       )              {
  let [ns, ts] = names(env0, ts0);
  const o = opts(ts, new Set(["over"]), "hide");
  const everything = ns.some(x => x === "everything" || x === "all");
  if (everything) ns = env0.shown;
  if (ns.length === 0 && !everything) fail("hide what? e.g. hide f, or hide everything");
  const objs = ns.map(x => obj(env0, x));
  const gone = new Set(objs.map(x => x.name));
  let env      = { ...env0, shown: env0.shown.filter((x        ) => !gone.has(x)) };
  if (objs.some(x => x.kind === "axes" && x.mob === env0.axes)) { const { axes: _a, ...rest } = env; env = { ...rest, axes: undefined }; }   // back to screen positions
  const anims         = [];
  for (const ob of objs) for (const id of allIds(ob)) anims.push(ob.family ? fadeFamily(id) : a.fadeOut(id));
  return [env, unit(anims, o.over ?? 0.7, {
    pre: objs.flatMap(x => x.beforeHide ?? []),
    post: objs.filter(x => x.kind === "trace").map(x => a.untrace(x.id)),
  })];
}

function show(env     , ts0       )              {
  const [ns, ts] = names(env, ts0);
  const o = opts(ts, new Set(["over"]), "show");
  if (ns.length === 0) fail("show what? e.g. show f");
  const objs = ns.map(x => obj(env, x));
  for (const ob of objs) if (!(ob.mob || ob.atX)) fail(`'${ob.name}' can't be shown again once hidden`);
  const names_ = new Set(objs.map(x => x.name));
  const anims         = [];
  for (const ob of objs) {
    const pairs                      = [[ob.id, ob.kind === "follower" ? ob.atX(ob.x) : ob.mob], ...(ob.extra ?? [])];
    for (const [id, m] of pairs) anims.push(a.fadeIn(id, m));
  }
  return [{ ...env, shown: [...env.shown.filter((x        ) => !names_.has(x)), ...objs.map(x => x.name)] }, unit(anims, o.over ?? 0.7)];
}

function attention(env     , verb        , ts0       )              {
  const [ns, ts] = names(env, ts0);
  const o = opts(ts, new Set(["over", "color"]), verb);
  if (ns.length === 0) fail(`${verb} what? e.g. ${verb} f`);
  const c = o.color ?? "yellow";
  const anims = ns.map(n => {
    const id = obj(env, n).id;
    switch (verb) {
      case "highlight": return a.indicate(id, { color: c });
      case "box": return fx.circumscribe(id, { color: c });
      case "flash": return fx.flash(id, { color: c });
      case "wiggle": return fx.wiggle(id);
      case "focus": return fx.focusOn(id);
      case "sweep": return fx.showPassingFlash(id, { color: c });
      case "wave": return fx.applyWave(id);
      default: return fail(`I don't know '${verb}'`);
    }
  });
  return [env, unit(anims, o.over ?? 1)];
}

const sub2 = (p          , q          ) => [p[0] - q[0], p[1] - q[1]];

function move(env0     , ts0       )              {
  let [n, ts] = name(ts0);
  const ob = obj(env0, n);
  n = ob.name;
  const w = word(ts[0]);
  if (ob.kind === "follower") {
    if (w === "to") ts = ts.slice(1);
    if (!(word(ts[0]) === "x" && ts[1]?.p === "=")) fail(`'${n}' sits on a graph; move it with: move ${n} to x = 3`);
    const [x, ts2] = xValue(ts);
    const o = opts(ts2, new Set(["over"]), "move");
    const objs                      = {};
    for (const [k, v] of Object.entries(env0.objs)                   ) objs[k] = v.tracker === ob.tracker ? { ...v, x } : v;
    objs[n] = { ...objs[n], x };
    return [{ ...env0, objs }, unit([a.setValue(ob.tracker, x)], o.over ?? 1.5)];
  }
  if (w === "along") {
    const [pn, ts2] = name(ts.slice(1));
    const path = obj(env0, pn).mob;
    if (path.kind !== "curve") fail(`'${pn}' is not a line or curve to move along`);
    const o = opts(ts2, new Set(["over"]), "move");
    const end = a.pointAt(path, 1);
    return [updateObj(env0, n, m => ({ ...m, pos: end })), unit([a.moveAlongPath(ob.id, path)], o.over ?? 2)];
  }
  const m = ob.mob;
  let delta          ;
  if (w === "by") {
    const [d, r] = point(ts.slice(1), "move by");
    delta = sub2(pt(env0, d), pt(env0, [0, 0]));
    ts = r;
  } else if (w === "to") {
    const nxt = ts.slice(1), w2 = word(nxt[0]);
    const two = `${str(w2)}-${str(word(nxt[1]))}`;
    if (places.has(two)) { delta = sub2(lay.center(place(env0, m, { at: places.get(two) })), lay.center(m)); ts = nxt.slice(2); }
    else if (w2 !== undefined && places.has(w2)) { delta = sub2(lay.center(place(env0, m, { at: places.get(w2) })), lay.center(m)); ts = nxt.slice(1); }
    else { const [p, r] = point(nxt, "move to"); delta = sub2(pt(env0, p), lay.center(m)); ts = r; }
  } else {
    const o = opts(ts, new Set(["rel", "over"]), "move");
    if (!o.rel) fail(`write: move ${n} to 2, 1 | move ${n} by 1, 0 | move ${n} to top | move ${n} below b`);
    delta = sub2(lay.center(place(env0, m, o)), lay.center(m));
    ts = o.over !== undefined ? [{ w: "over" }, { w: `${o.over}s` }] : [];
  }
  const o = opts(ts, new Set(["over"]), "move");
  const d = [delta[0], delta[1], 0];
  return [updateObj(env0, n, mm => lay.shifted(mm, d)), unit(allIds(ob).map(id => a.shift(id, d)), o.over ?? 1)];
}

function change(env0     , raw        )              {
  const m0 = /^\s*(\S+)\s*(?:[Tt][Oo]\b)?([\s\S]*)$/.exec(raw) ?? fail("change what? e.g. change eq to \"x = 2\"");
  const [, n0, after] = m0;
  const ob = obj(env0, n0);
  const n = ob.name;
  const ts = tokenize(after);
  const swap = (env     , m         , over                    )              =>
    [patchObj(env, n, { mob: m }), unit([a.transform(ob.id, m)], over ?? 1.5)];
  const w = word(ts[0]);
  const noun = ob.kind === "plot" || ob.kind === "follower" || ob.kind === "axes" ? undefined
    : getNoun(w) ? w
    : getNoun("character") && /^[\u3400-\u9fff]$/.test(ts[0]?.w ?? "") ? "character" : undefined;
  if (noun) {
    const [o, m1, extra] = getNoun(noun) (env0, noun === w ? ts.slice(1) : ts);
    const m = recenter(o.at || o.rel ? place(env0, m1, o) : lay.centeredAt(m1, lay.center(ob.mob)));
    const [env, u] = swap(env0, m, o.over);
    return [patchObj(env, n, { kind: "shape", ...extra }), u];
  }
  switch (ob.kind) {
    case "formula": case "text": {
      const x = ts[0]?.str ?? fail(`write: change ${n} to "..."`);
      const o = opts(ts.slice(1), new Set(["over", "color"]), "change");
      const st = merge(ob.style, selectKeys(o, ["color"]));
      let m = ob.kind === "text"
        ? s.text(x, { fontSize: st.size ?? 40, color: st.color ?? "white" })
        : tex.tex(x, { fontSize: st.size ?? 60, color: st.color ?? "white" });
      m = ob.verb === "title" ? { ...m, pos: [0, titleY(), 0], fixed: true } : lay.centeredAt(m, lay.center(ob.mob));
      if (ob.kind === "formula") {                            // matching parts move into place
        return [patchObj(patchObj(env0, n, { style: st }), n, { mob: m }), unit([a.transformMatching(ob.id, m)], o.over ?? 1.5)];
      }
      return swap(patchObj(env0, n, { style: st }), m, o.over);
    }
    case "plot": {
      const [fname, ftext, more] = readPlotHead(after);
      const o = opts(tokenize(more), new Set(["range", "color", "over"]), "change");
      const p = buildPlot(env0, fname ?? ob.fname, ftext, o.range ?? ob.range, o.color ?? ob.color);
      const [env, u] = swap(env0, p.mob, o.over);
      const { name: ln, dir, opts: lo } = ob.label ?? {};
      const lab = ln && env.shown.includes(ln)               // a default label follows the formula
        ? plotLabelAt(tex.tex(p.tex, { fontSize: lo?.size ?? 36, color: lo?.color ?? p.color }), p.mob, dir)
        : undefined;
      const { mob: _mob, ...pRest } = p;
      let env2 = patchObj(env, n, pRest);
      if (lab) env2 = patchObjIn(env2, ln, { mob: lab });
      return [env2, lab ? { ...u, anims: [...u.anims , a.transform(mobId(ln), lab)] } : u];
    }
    case "rects": {
      const o = merge(ob.opts, opts(ts, new Set(["range", "width", "color", "over"]), "change"));
      const m = rectsMob(env0, o, ob.f);
      return swap(patchObj(env0, n, { opts: o }), m, o.over);
    }
    case "fraction": {
      const w1 = ts[0]?.w;
      const [style, ts2] = fractionStyle(ts.slice(1));
      const o = merge(ob.o, opts(ts2, new Set(["color", "over"]), "change"));
      const m = lay.centeredAt(fractionMob(w1, style, o), lay.center(ob.mob));
      return swap(patchObj(env0, n, { o }), recenter(m), o.over);
    }
    case "chart": {
      const [items, ts2] = chartItems(ts);
      if (items.length === 0) fail(`write: change ${n} to A 4, B 1`);
      const o = merge(ob.o, opts(ts2, new Set(["over", "color"]), "change"));
      const m = lay.centeredAt(chartMob(items, o), lay.center(ob.mob));
      return swap(patchObj(env0, n, { items }), recenter(m), o.over);
    }
    case "area": {
      const o = merge(selectKeys(ob, ["range", "color"]), opts(ts, new Set(["range", "color", "over"]), "change"));
      return swap(env0, areaMob(env0, o, ob.f, ob.g), o.over);
    }
    default:
      return fail(`change works on shapes, formulas, text, plots, areas and rectangles; '${n}' is a ${ob.kind}`);
  }
}

/** color c red (outline and fill) | color c red filled (only the fill, half see-through). */
function recolor(env     , ts0       )              {
  const [n, ts] = name(ts0);
  const ob = obj(env, n);
  const c = colorOf(word(ts[0]));
  const o = opts(ts.slice(1), new Set(["over", "filled"]), "color");
  if (o.filled) {
    const cur = ob.mob.fillOpacity ?? 0;
    const op = cur > 0 ? cur : 0.5;                      // keep a fill's opacity
    return [updateObj(env, ob.name, m => ({ ...m, fillColor: color.toRgb(c), fillOpacity: op })),
      unit([a.setFill(ob.id, c, { opacity: op })], o.over ?? 1)];
  }
  return [updateObj(env, ob.name, m => s.colorize(m, { color: c })), unit([a.setColor(ob.id, c)], o.over ?? 1)];
}

/** replace a with square [options] as b: a morphs into the new shape, which is b from then on. */
function replaceWith(env0     , ts0       )              {
  const [n, ts] = name(ts0);
  const ob = obj(env0, n);
  if (word(ts[0]) !== "with") fail(`write: replace ${n} with square as b`);
  const noun = word(ts[1]);
  if (!getNoun(noun)) fail(`'${str(noun)}' is not a shape to replace with`);
  const [o, m1, extra] = getNoun(noun) (env0, ts.slice(2));
  const m = recenter(o.at || o.rel ? place(env0, m1, o) : lay.centeredAt(m1, lay.center(ob.mob)));
  const [nn, env1] = newName(env0, o, noun );
  const { [ob.name]: _gone, ...objs } = env1.objs;
  const env = { ...env1, objs, shown: env1.shown.filter((x        ) => x !== ob.name) };
  return [define(env, nn, { kind: "shape", mob: m, ...extra }), unit([a.replacementTransform(ob.id, mobId(nn), m)], o.over ?? 1.5)];
}

/** align t left with c: line t's left edge up with c's (also right, top, bottom). */
function alignCmd(env     , ts0       )              {
  const [n, ts1] = name(ts0);
  const ob = obj(env, n);
  const d = new Map([["left", "left"], ["right", "right"], ["top", "up"], ["bottom", "down"]]).get(word(ts1[0]) ?? "");
  if (!d) fail(`write: align ${n} left with c (or right, top, bottom)`);
  const w2 = word(ts1[1]);
  const ts2 = w2 === "with" || w2 === "to" ? ts1.slice(2) : ts1.slice(1);
  const [tn, ts] = name(ts2);
  const target = obj(env, tn);
  const o = opts(ts, new Set(["over"]), "align");
  const m2 = lay.alignTo(ob.mob, target.mob, d       );
  const delta = [...sub2(lay.center(m2), lay.center(ob.mob)), 0];
  return [updateObj(env, ob.name, () => m2), unit(allIds(ob).map(id => a.shift(id, delta)), o.over ?? 1)];
}

/**
 * counter from 0 to 100 [over 4s] [size 120] [as n]: a number that counts (two decimals, like
 * Manim's DecimalNumber; `whole` for whole numbers).
 */
function counterCmd(env0     , ts0       )              {
  const whole = ts0.some(t => word(t) === "whole");
  const ts = ts0.filter(t => word(t) !== "whole");
  const o = opts(ts, new Set(["range", "size", "color", "as", "at", "over"]), "counter");
  const [lo, hi] = o.range ?? [0, 100];
  const fmt = (v        ) => (whole ? String(Math.round(v)) : v.toFixed(2));
  const [n, env] = newName(env0, o, "counter");
  const tid = trackerId(n);
  const at = Array.isArray(o.at) ? pt(env, o.at).slice(0, 2) : [0, 0];
  const atX = (v        ) => lay.centeredAt(s.text(fmt(v), { fontSize: o.size ?? 120, color: o.color ?? "white" }), at);
  return [
    define(env, n, { kind: "follower", tracker: tid, atX, x: lo, mob: atX(lo) }),
    unit([a.setValue(tid, hi)], o.over ?? 4, { pre: [a.add(tid, a.tracker(lo)), a.add(mobId(n), atX(lo)), follower(mobId(n), tid, atX)] }),
  ];
}

function rescale(env     , ts0       )              {
  const [n, ts1] = name(ts0);
  const ob = obj(env, n);
  const [k, ts] = number(word(ts1[0]) === "by" ? ts1.slice(1) : ts1, "scale");
  const o = opts(ts, new Set(["over"]), "scale");
  return [updateObj(env, ob.name, m => ({ ...m, scale: m.scale * k })), unit([a.scale(ob.id, k)], o.over ?? 1)];
}

function turn(env     , ts0       )              {
  const [n, ts1] = name(ts0);
  const ob = obj(env, n);
  const [d, ts2] = number(word(ts1[0]) === "by" ? ts1.slice(1) : ts1, "rotate");
  const ts = ["degrees", "degree", "deg"].includes(word(ts2[0])          ) ? ts2.slice(1) : ts2;
  const o = opts(ts, new Set(["over"]), "rotate");
  const r = d * (Math.PI / 180);
  return [updateObj(env, ob.name, m => ({ ...m, rot: [m.rot[0], m.rot[1], m.rot[2] + r] })), unit([a.rotate(ob.id, r)], o.over ?? 1)];
}

function waitFor(env     , ts0       )              {
  const [d, ts] = ts0.length ? duration(ts0) : [1, ts0];
  if (ts.length) fail(`I don't understand '${tokStr(ts[0])}' here`);
  return [env, { steps: [a.wait(d)] }];
}

function sayLine(ts       )         {
  const x = ts[0]?.str ?? fail("say needs text in quotes: say \"Hello\"");
  if (ts.length > 1) fail(`I don't understand '${tokStr(ts[1])}' after say`);
  return x.replace(/[[\]]/g, "");
}

/** group a, b and c as g: one thing from several (they move, colour and hide together). */
function makeGroup(env0     , ts0       )              {
  const [ns, ts] = names(env0, ts0);
  const o = opts(ts, new Set(["as"]), "group");
  if (ns.length < 2) fail("group needs two or more things: group a, b and c as g");
  const objs = ns.map(x => obj(env0, x));
  for (const ob of objs) {
    if (!ob.mob || ["follower", "axes", "trace"].includes(ob.kind) || ob.family) fail(`'${ob.name}' can't be put in a group`);
  }
  const g = recenter(s.group(objs.map(x => x.mob)));
  const [n, env1] = newName(env0, o, "group");
  const gone = new Set(objs.map(x => x.name));
  const rest                      = {};
  for (const [k, v] of Object.entries(env1.objs)) if (!gone.has(k)) rest[k] = v;
  const env = { ...env1, objs: rest, shown: env1.shown.filter((x        ) => !gone.has(x)) };
  return [define(env, n, { kind: "shape", mob: g }),
    { steps: [...objs.flatMap(ob => allIds(ob).map(id => a.removeMob(id))), a.add(mobId(n), g)] }];
}

/** arrange a, b and c in a row | in a column [gap 0.5] [at x, y]; or arrange g (a group). */
function arrangeCmd(env     , ts0       )              {
  const [ns, ts1] = names(env, ts0);
  if (ns.length === 0) fail("arrange what? e.g. arrange a, b and c in a row");
  let dir = "right", ts = ts1;
  if (word(ts[0]) === "in") {
    ts = ts.slice(1);
    if (word(ts[0]) === "a") ts = ts.slice(1);
    const k = word(ts[0]);
    if (k === "row" || k === "line") dir = "right";
    else if (k === "column") dir = "down";
    else fail("write: in a row, or in a column");
    ts = ts.slice(1);
  }
  const o = opts(ts, new Set(["gap", "at", "over"]), "arrange");
  const at = Array.isArray(o.at) ? pt(env, o.at).slice(0, 2) : [0, 0];
  const opt = { buff: o.gap ?? 0.5, at };
  const objs = ns.map(x => obj(env, x));
  if (objs.length === 1) {
    const ob = objs[0], m = ob.mob;
    if (m.kind !== "group") fail(`arrange needs several things, or a group; '${ob.name}' is neither`);
    const m2          = (lay.arrange       )(m, dir, opt);
    return [updateObj(env, ob.name, () => m2), unit([a.transform(ob.id, m2)], o.over ?? 1)];
  }
  const placed = lay.arrange(objs.map(x => x.mob), dir       , opt);
  const ds = objs.map((ob, i) => [...sub2(lay.center(placed[i]), lay.center(ob.mob)), 0]);
  let env2 = env;
  objs.forEach((ob, i) => { env2 = updateObj(env2, ob.name, m => lay.shifted(m, ds[i])); });
  return [env2, unit(objs.flatMap((ob, i) => allIds(ob).map(id => a.shift(id, ds[i]))), o.over ?? 1)];
}

/** vertical line to f at x = 2 | vertical line to p (follows p); horizontal likewise. */
function makeGuide(env0     , verb        , ts0       )              {
  if (word(ts0[0]) !== "line") fail(`write: ${verb} line to f at x = 2`);
  let ts = ts0.slice(1);
  if (["to", "from", "on"].includes(word(ts[0])          )) ts = ts.slice(1);
  const [tn, ts2] = name(ts);
  const target = obj(env0, tn);
  const o = opts(ts2, new Set(["x", "as", "color", "solid", "over"]), `${verb} line`);
  const ax = env0.axes ?? fail("lines to a graph need axes");
  let plot     ;
  if (target.kind === "plot") plot = target;
  else if (target.kind === "follower") plot = objOf(env0, target.on) ?? fail(`'${tn}' is not on a graph`);
  else fail(`'${tn}' is not a graph or a dot on a graph`);
  const f = plot.f, c = o.color ?? "yellow";
  const mk = o.solid ? s.line : s.dashedLine;
  const atX = (x        ) => (verb === "vertical"
    ? mk(s.c2p(ax, [x, 0]), s.c2p(ax, [x, f(x)]), { color: c })
    : mk(s.c2p(ax, [0, f(x)]), s.c2p(ax, [x, f(x)]), { color: c }));
  const [n, env] = newName(env0, o, verb === "vertical" ? "vline" : "hline");
  if (target.kind === "follower") {
    return [define(env, n, { kind: "follower", tracker: target.tracker, atX, x: target.x, mob: atX(target.x), on: target.on }),
      unit([a.create(mobId(n), atX(target.x))], o.over ?? 0.7, { post: [follower(mobId(n), target.tracker, atX)] })];
  }
  const x = o.x ?? fail(`say where: ${verb} line to ${tn} at x = 2`);
  const m = atX(x);
  return [define(env, n, { kind: "shape", mob: m }), unit([a.create(mobId(n), m)], o.over ?? 0.7)];
}

/** trace p [color] [as path]: draw the path p leaves behind from now on. */
function makeTrace(env0     , ts0       )              {
  const [tn, ts] = name(ts0);
  const target = obj(env0, tn);
  const o = opts(ts, new Set(["as", "color"]), "trace");
  const base = `${target.name}-path`;
  const [n, env] = o.as !== undefined || objOf(env0, base) ? newName(env0, o, base) : [base, env0];
  return [define(env, n, { kind: "trace" }),
    { steps: [a.trace(mobId(n), target.id, { color: o.color ?? "yellow", strokeWidth: 3 })] }];
}

const languages                         = { clojure: "clojure", python: "python", kotlin: "kotlin", java: "java", javascript: "javascript", js: "javascript" };

/** code python [as c] [at ...]: followed by the indented code. */
function makeCode(env0     , ts0       , raw                    )              {
  if (isBlank(raw)) fail("code needs the code itself, indented on the lines below `code python:`");
  const lw = word(ts0[0]);
  const lang = hasOwn(languages, lw) ? languages[lw ] : undefined;
  const ts = lang ? ts0.slice(1) : ts0;
  const o = opts(ts, new Set(["as", "at", "rel", "size", "over", "enter"]), "code");
  const m = place(env0, s.code(raw , { language: lang ?? "clojure", fontSize: o.size ?? 26 }), o);
  const [n, env] = newName(env0, o, "code");
  return [define(env, n, { kind: "shape", mob: m }),
    unit([appear(mobId(n), m, o)], o.over ?? Math.min(4, Math.max(1, 0.25 * splitLines(raw ).length)))];
}

// --- video editing: video / caption / image / music lines ------------------------------------
/** One option at the start of ts -> [o', rest-ts]. */
function editOpt(o                     , ts       , verb        )                               {
  const t = ts[0], w = word(t), nxt = ts.slice(1);
  const num = (k        )                               => { const [v, r] = number(nxt, w ); return [{ ...o, [k]: v }, r]; };
  const dur = (k        )                               => { const [v, r] = duration(nxt); return [{ ...o, [k]: v }, r]; };
  if (t.p === ",") return [o, nxt];
  if (w === "start" || w === "when") return dur("start");
  if (w === "for") return dur("for");
  if (w === "trim") {
    const [lo, r] = duration(nxt);
    if (word(r[0]) !== "to") fail("write: trim 2 to 8 (seconds of the file)");
    const [hi, r2] = duration(r.slice(1));
    if (!(lo < hi)) fail(`trim ${lo} to ${hi} goes backwards`);
    return [{ ...o, from: lo, to: hi }, r2];
  }
  if (w === "speed") return num("speed");
  if (w === "volume") return num("volume");
  if (w === "fade") return dur("fade");
  if (w === "size") return num("size");
  if (w === "width") return num("width");
  if (w === "height") return num("height");
  if (w === "z") return num("z");
  if (w === "color" || w === "colour" || w === "in") return [{ ...o, color: colorOf(word(nxt[0])) }, nxt.slice(1)];
  if (isColorWord(w)) return [{ ...o, color: colorOf(w) }, nxt];
  if (w === "at") {
    const w2 = word(nxt[0]);
    const two = `${str(w2)}-${str(word(nxt[1]))}`;
    if (places.has(two)) return [{ ...o, place: places.get(two) }, nxt.slice(2)];
    if (w2 !== undefined && places.has(w2)) return [{ ...o, place: places.get(w2) }, nxt.slice(1)];
    const [p, r] = point(nxt, "at");
    return [{ ...o, pos: p }, r];
  }
  return fail(`I don't understand '${tokStr(t)}' in ${verb}`);
}

/**
 * Options of an editing line: start T, trim A to B, for D, speed S, volume V, fade F, size N,
 * width W, height H, z N, color C, at X, Y | at top-right | at bottom.
 */
function editOpts(ts0       , allowed          , verb        )                      {
  let o                      = {};
  let ts = ts0;
  while (ts.length) [o, ts] = editOpt(o, ts, verb);
  for (const k of Object.keys(o)) if (!allowed.includes(k)) fail(`'${k}' can't be used with ${verb}`);
  return o;
}

/** Turn the parsed options into the keys clanim/video wants. */
function editItem(o                     )                      {
  const { start, place: pl, size: _size, ...rest } = o;
  const out                      = rest;
  if (start !== undefined) out.at = start;
  if (["ul", "ur", "dl", "dr"].includes(pl)) out.corner = pl;
  if (["up", "down", "left", "right"].includes(pl)) out.edge = pl;
  if (pl === "center") out.pos = [0, 0];
  return out;
}

/** Record an editing line; it takes no time in the script (the timeline is built at the end). */
function addEdit(env     , item                     )              {
  return [{ ...env, edit: [...(env.edit ?? []), { ...item, line: line_ }] }, { steps: [] }];
}

const fileOf = (ts       , verb        )         => ts[0]?.str ?? fail(`${verb} needs a file name in quotes: ${verb} "file.mp4"`);

/**
 * video "a.mp4" [trim 2 to 8] [for 5] [speed 2] [volume 0.5] [start 10] [at 4, -2 | at top-right] [width 4]:
 * a clip on the timeline; clips without start follow the previous one.
 */
function makeVideo(env     , ts       )              {
  const f = fileOf(ts, "video");
  const o = editOpts(ts.slice(1), ["start", "for", "from", "to", "speed", "volume", "fade", "width", "height", "z", "pos", "place"], "video");
  const pip = o.pos !== undefined || o.place !== undefined || o.width !== undefined || o.height !== undefined;
  return addEdit(env, video.clip(f, { ...editItem(o), ...(pip ? { overlay: true } : {}) }));
}

/** caption "Hello" [start 1] [for 3] [at -3, 2 | at bottom] [size 48] [color yellow] [fade 0.5]: text on the video. */
function makeCaption(env     , ts       )              {
  const txt = fileOf(ts, "caption");
  const o = editOpts(ts.slice(1), ["start", "for", "fade", "size", "color", "z", "pos", "place"], "caption");
  const item = editItem(o);
  if (o.size !== undefined) item.fontSize = o.size;
  const { at, pos, ...rest } = item;
  return addEdit(env, video.textAt(at ?? 0, pos, txt, rest));
}

/** image "logo.png" [start 2] [for 4] [at 5, -2.5 | at top-right] [width 2] [fade 0.5]: a picture on the video. */
function makePicture(env     , ts       )              {
  const f = fileOf(ts, "image");
  const o = editOpts(ts.slice(1), ["start", "for", "fade", "width", "height", "z", "pos", "place"], "image");
  const { at, pos, ...rest } = editItem(o);
  return addEdit(env, video.assetAt(at ?? 0, pos, f, rest));
}

/** music "song.mp3" [start 0] [trim 10 to 40] [for 30] [volume 0.3]: a sound under the video. */
function makeMusic(env     , ts       )              {
  const f = fileOf(ts, "music");
  const o = editOpts(ts.slice(1), ["start", "for", "from", "to", "volume"], "music");
  const { at, ...rest } = editItem(o);
  return addEdit(env, video.audioAt(at ?? 0, f, rest));
}

const stepTime = (steps     )         => flattenMaps      (steps).reduce((t, st) => t + st.dur, 0);

/** The scene of an editing script: its video lines placed on a timeline. */
function finishEdit(env     , steps       )        {
  if (stepTime(steps) > 0) {
    fail("video, caption, image and music lines make an edit; they can't be mixed with animations (use timeline(...) in code for that)");
  }
  return a.scene(steps, video.timelineSteps({}, env.edit));
}

const verbs = [
  "title", "text", "formula", "math", "axes", "grid", "plot", "circle", "square", "rectangle", "triangle",
  "star", "heart", "dot", "point", "polygon", "line", "arrow", "vector", "label", "area", "rectangles", "tangent",
  "brace", "show", "hide", "clear", "move", "change", "color", "colour", "scale", "rotate", "highlight",
  "box", "flash", "wiggle", "focus", "sweep", "wave", "wait", "pause", "say", "together", "at",
  "group", "arrange", "vertical", "horizontal", "trace", "code", "format", "watermark", "intro", "outro",
  "number", "fraction", "bar", "replace", "align", "counter", "background", "path",
  "video", "caption", "image", "music",
];

function distance(x        , y        )         {
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (const ca of x) {
    const row = [prev[0] + 1];
    [...y].forEach((cb, j) => {
      row.push(Math.min(row[row.length - 1] + 1, prev[j + 1] + 1, prev[j] + (ca === cb ? 0 : 1)));
    });
    prev = row;
  }
  return prev[prev.length - 1];
}

function unknownVerb(w        )        {
  const best = minBy([...verbs, ...Object.keys(commands.deref()), ...Object.keys(nouns.deref())], v => distance(w, v));
  return fail(`I don't know '${w}'${distance(w, best) <= 2 ? `. Did you mean '${best}'?` : ""}`);
}

function dispatch(env     , verb        , restText        , ts       , raw                    )              {
  switch (verb) {
    case "plot": return makePlot(env, restText);
    case "change": return change(env, restText);
    case "title": case "text": case "formula": case "math": return makeText(env, verb === "math" ? "formula" : verb, ts);
    case "axes": return makeAxes(env, ts);
    case "grid": return makeGrid(env, ts);
    case "format": return makeFormat(env, ts);
    case "replace": return replaceWith(env, ts);
    case "align": return alignCmd(env, ts);
    case "counter": return counterCmd(env, ts);
    case "background": return [env, { steps: [a.setBackground(colorOf(word(ts[0])))] }];
    case "number": return makeNumberLine(env, ts);
    case "fraction": return makeFraction(env, ts);
    case "bar": return makeBarChart(env, ts);
    case "watermark": return makeWatermark(env, ts);
    case "intro": case "outro": return makeBookend(env, verb, ts);
    case "dot": case "point": return word(ts[0]) === "on" ? makeDotOn(env, ts.slice(1)) : makeShape(env, verb, ts);
    case "tangent": return makeTangent(env, word(ts[0]) === "to" || word(ts[0]) === "on" ? ts.slice(1) : ts);
    case "label": return makeLabel(env, ts);
    case "area": return makeArea(env, ts);
    case "rectangles": return makeRects(env, ts);
    case "brace": return makeBrace(env, ts);
    case "hide": return hide(env, ts);
    case "clear": return hide(env, [{ w: "everything" }, ...ts]);
    case "show": return show(env, ts);
    case "move": return move(env, ts);
    case "color": case "colour": return recolor(env, ts);
    case "scale": return rescale(env, ts);
    case "rotate": return turn(env, ts);
    case "highlight": case "box": case "flash": case "wiggle": case "focus": case "sweep": case "wave": return attention(env, verb, ts);
    case "wait": case "pause": return waitFor(env, ts);
    case "say": return [env, { steps: voice.say(sayLine(ts)), say: sayLine(ts) }];
    case "group": return makeGroup(env, ts);
    case "arrange": return arrangeCmd(env, ts);
    case "vertical": case "horizontal": return makeGuide(env, verb, ts);
    case "trace": return makeTrace(env, ts);
    case "code": return makeCode(env, ts, raw);
    case "video": return makeVideo(env, ts);
    case "caption": return makeCaption(env, ts);
    case "image": return makePicture(env, ts);
    case "music": return makeMusic(env, ts);
  }
  const cmd = getCommand(verb);
  if (cmd) return cmd(env, ts, raw);
  if (getNoun(verb)) return makeShape(env, verb, ts);
  return unknownVerb(verb);
}

/**
 * One line -> [env', unit]. `raw` is the indented text of a `code ...:` style block.
 * A verb the first-named object knows (e.g. `swap a 1 and 2` on an array) goes to it.
 */
export function compileLine(env     , text        , raw         )              {
  lastEase = undefined;
  const m = /^(\S+)\s*([\s\S]*)$/.exec(text) ?? fail("expected a command");
  const [, verbRaw, restText] = m;
  const verb = verbRaw.toLowerCase();
  const ts = verb === "plot" || verb === "change" ? undefined : tokenize(restText);
  const ob = objOf(env, ts?.[0]?.w);
  const own = ob?.verbs && hasOwn(ob.verbs, verb) ? ob.verbs[verb] : undefined;
  const [env2, u] = (own ? own(env, ob, ts .slice(1)) : undefined) ?? dispatch(env, verb, restText, ts         , raw);
  const ease = lastEase;
  return [env2, ease ? { ...u, anims: (u.anims ?? []).map((an      ) => a.withRate(an, ease)) } : u];
}

const atLine = (e         , n        ) => (exData(e).line ? e : exInfo(exMessage(e), { line: n }));

/** Lines under together: / say "...": -> units (animations only, or says). */
function compileKids(env0     , kids        )                {
  let env = env0;
  const us         = [];
  for (const k of kids) {
    if (k.children?.length) throw atLine(exInfo("blocks can't be nested here", {}), k.n);
    let u      ;
    [env, u] = withLine(k.n, () => {
      try { return compileLine(env, k.text, k.raw); } catch (e) { throw atLine(e, k.n); }
    });
    if (u.steps && !u.say) {
      throw atLine(exInfo(`'${k.text.split(/\s/)[0]}' can't run at the same time as other things; put it on its own line`, {}), k.n);
    }
    us.push(u);
  }
  return [env, us];
}

/** Children run at the same time. A `say` inside narrates while they play. */
function compileTogether(env0     , header        , kids        )              {
  if (kids.length === 0) fail("together needs indented lines under it");
  const o = opts(tokenize(header).slice(1), new Set(["over"]), "together");
  const [env, units] = compileKids(env0, kids);
  const said = units.filter(u => u.say !== undefined).map(u => u.say );
  const animUnits = units.filter(u => u.say === undefined);
  const d = o.over ?? (said.length ? voice.duration({ text: said.join(" ") }) : undefined)
    ?? Math.max(0, ...animUnits.map(u => u.dur ));
  const anims = animUnits.flatMap(u => u.anims ?? []);
  const body = [...animUnits.flatMap(u => u.pre ?? []), ...(anims.length ? [a.play({ runTime: d }, ...anims)] : []), ...animUnits.flatMap(u => u.post ?? [])];
  return [env, { steps: said.length ? voice.voiceover(said.join(" "), body) : body }];
}

/**
 * say "The derivative of [x squared] is [two x].": with one indented action per [bracketed]
 * part; each starts on its words.
 */
function compileSay(env0     , header        , kids        )              {
  const ts = tokenize(header.slice(3));
  const lineText = ts[0]?.str ?? fail("say needs text in quotes");
  if (ts.length > 1) fail(`I don't understand '${tokStr(ts[1])}' after say`);
  const spans = (lineText.match(/\[[^[\]]*\]/g) ?? []).length;
  if (spans !== kids.length) {
    fail(`this say has ${spans} [bracketed] part${spans !== 1 ? "s" : ""} but ${kids.length} indented action${kids.length !== 1 ? "s" : ""}; give one action per part`);
  }
  const [env, units] = compileKids(env0, kids);
  if (units.some(u => u.say !== undefined)) fail("a say can't go inside another say");
  return [env, {
    steps: [
      ...units.flatMap(u => u.pre ?? []),
      ...voice.say(lineText, ...units.map(u => a.laggedStart(u.anims ?? [], { lagRatio: 0 }))),
      ...units.flatMap(u => u.post ?? []),
    ],
  }];
}

const isStep = (x     )          => isMap(x) && "dur" in x && "anims" in x;

/**
 * A ```js block: its steps (play(...), wait(...)) run here. It sees the clanim library,
 * and obj("axes") gives a script thing itself.
 */
function compileCode(env0     , { n, raw, fence }      )              {
  const i = env0.blockI ?? 0;
  const objFn = (nm        ) => obj(env0, String(nm)).mob;
  const compiled = env0.opts?.blocks?.[i];
  let env = env0, ev                                                                ;
  if (compiled) { /* ready-made */ }
  else if (fence === "clojure" || fence === "clj") fail("code blocks must be JavaScript: start the block with ```js");
  else if (env0.session) ev = env0.session;
  else if (codeSession.deref()) { ev = codeSession.deref() (); env = { ...env0, session: ev }; }
  else fail("JavaScript blocks run in the playground or in a defscript file");
  let v     ;
  try {
    v = compiled ? compiled(objFn) : ev (raw , objFn);
  } catch (e) {
    const l = exData(e).line;
    throw exInfo(`in the code block: ${exMessage(e)}`, { line: l ? n + l : n });
  }
  return [{ ...env, blockI: i + 1 }, { steps: flattenMaps(v).filter(isStep) }];
}

function compileBlock(env     , ln      )              {
  const { n, text, children, raw } = ln;
  return withLine(n, () => {
    try {
      if (ln.jsBlock) return compileCode(env, ln);
      if (raw !== undefined) return compileLine(env, text, raw);
      const hs = headerSplit(text);
      if (hs) {
        const [header, inline] = hs;
        const kids         = [...(inline ? [{ n, indent: 0, text: inline, children: [] }] : []), ...(children ?? [])];
        if (/^together/i.test(header)) return compileTogether(env, header, kids);
        if (/^say/i.test(header)) return compileSay(env, header, kids);
        const [secs, more] = duration(tokenize(header).slice(1));
        if (more.length) fail(`I don't understand '${tokStr(more[0])}' in at`);
        if (secs < env.t - 1e-6) fail(`at ${secs}s is too early: the script is already at ${env.t.toFixed(1)}s`);
        const gap = [a.wait(secs - env.t)];
        if (kids.length === 0) fail("at needs something to do, like: at 5s: hide everything");
        const [env2, steps] = compileBlocks({ ...env, t: env.t + stepTime(gap) }, kids);
        return [{ ...env2, t: env.t }, { steps: [...gap, ...steps] }];
      }
      if (children?.length) fail("indented lines must come after a line ending with ':' (together: or at 5s:)");
      return compileLine(env, text);
    } catch (e) { throw atLine(e, n); }
  });
}

const lineNums = (b      )           => [b.n, ...(b.children ?? []).flatMap(lineNums)];

function compileBlocks(env0     , bs        )               {
  let env = env0;
  const steps        = [];
  for (const b of bs) {
    const lines = { ...(env.lines ?? {}) };
    for (const ln of lineNums(b)) lines[ln] = env.t;
    env = { ...env, lines };
    let u      ;
    [env, u] = compileBlock(env, b);
    const st = unitSteps(u);
    env = { ...env, t: env.t + stepTime(st) };
    steps.push(...flattenSteps(st));
  }
  return [env, steps];
}

// `(into steps st)`: st is a flat or nested sequence of steps; keep its items as they are
const flattenSteps = (st     )        => (Array.isArray(st) ? st : [st]);

/**
 * Script text -> clanim scene. Throws an error with `data.line` on mistakes.
 * Option `blocks` holds compiled ```js blocks (defscript makes them).
 */
export function compile(src        , opts_                      = {})        {
  const bs = blocks(sourceLines(src));
  const before = lay.currentFormat.deref();
  if (bs.length === 0) fail("the script is empty");
  lay.useFormat("landscape");                            // a script picks its own with `format`
  try {
    const [env, steps] = compileBlocks({ ...emptyEnv, opts: opts_ }, bs);
    const sc = env.edit?.length ? finishEdit(env, steps) : a.scene(steps);
    const { intro, outro } = env;
    const shift = intro ? intro.duration : 0;
    const base        = intro || outro ? brand.brand(sc, { intro, outro }) : sc;
    const lines                         = {};
    for (const [k, v] of Object.entries(env.lines ?? {})) lines[Number(k)] = (v          ) + shift;
    const objects                         = {};                // name -> line that made it
    for (const [k, o] of Object.entries(env.objs)                   ) if (o.line) objects[k] = o.line;
    return { ...base, lines, objects };
  } finally {
    lay.useFormat(before);
  }
}

const optionVocab = [
  "as", "at", "to", "by", "from", "over", "slowly", "quickly", "linear", "ease", "color", "filled", "fill",
  "radius", "size", "width", "height", "length", "gap", "dashed", "solid", "plain", "fading", "growing",
  "spinning", "above", "below", "left of", "right of", "next to", "everything", "and", "along", "in a row",
  "in a column", "top", "bottom", "left", "right", "center", "top-left", "top-right", "bottom-left", "bottom-right",
];

/** Words for an editor's autocomplete: `{ verbs, options }`. */
export function vocabulary()                                         {
  return {
    verbs: [...new Set([...verbs, ...Object.keys(commands.deref()), ...Object.keys(nouns.deref())])].sort(),
    options: [...optionVocab, ...[...colorWords].sort()],
  };
}

/** `{ scene }` or `{ error, line }`. */
export function run(src        , opts_                      = {})                                                   {
  try {
    return { scene: compile(src, opts_) };
  } catch (e) {
    return { error: exMessage(e), line: exData(e).line };
  }
}

/** Does this text look like a script (and not code)? */
export function isScript(src                           )          {
  const t = (src ?? "").trimStart();
  return t.length > 0 && ![ "(", ";", "[", "{" ].includes(t[0]);
}

for (const v of coreNouns) registerNoun(v, (env, ts) => shapeMob(env, v, ts));
