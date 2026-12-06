/**
 * Evaluate clanim code typed in the browser: JavaScript, with the whole public API
 * (clanim/index.ts) in scope as plain names, like the body of a defscene. Plugins are in
 * scope under their alias: chess.board(...), ds.array(...).
 *
 * There is no compiler in the browser, so the code is plain JavaScript run with `new Function`
 * style evaluation (an indirect eval of a generated function). The rules, also shown in the
 * playground's Help:
 *
 *  - The code is a sequence of statements. `const`, `let`, `function` ... work as usual.
 *  - Every top-level *expression statement* is evaluated. The value of the last one that is
 *    not `undefined` is the result of the run (a `return` also works).
 *  - The result must be a scene, or a step / steps (play(...), wait(...), arrays of them),
 *    which are wrapped with scene(...). Other values are only shown.
 *  - A statement starts on its own line at the left margin of the code (or after a `;`).
 *    A line that continues the statement before it must be indented, or start with `.`,
 *    an operator or a closing bracket.
 *  - Errors are reported with the line of the code (not of the generated function).
 *
 * No DOM is needed at import, so tests run this in Node.
 */
import * as api from "./index.js";
import * as anim from "./anim.js";
import * as player from "./player.js";
import * as script from "./script.js";
import { plugins, pluginAliases } from "./plugins.js";
import { exData, exInfo, exMessage, isMap } from "./util.js";
                                        

// --- what is in scope ------------------------------------------------------------------------------
const lastPart = (s        )         => s.split(".").pop() ?? s;
const isIdent = (s        )          => /^[A-Za-z_$][\w$]*$/.test(s);

/** The name a plugin module is known by: its alias, or the last part of its module name. */
export function pluginName(moduleName        )         {
  return (pluginAliases.deref()[moduleName] ?? lastPart(moduleName)).replace(/[^\w$]/g, "_");
}

/** [alias, { fn }] of every installed plugin that has a usable alias. */
function pluginScopes()                                  {
  const out                                  = [];
  for (const [mod, fs] of Object.entries(plugins.deref())) {
    const n = pluginName(mod);
    if (isIdent(n) && !(n in api)) out.push([n, fs]);
  }
  return out;
}

/**
 * Every function the playground knows, optionally only those containing `part`:
 * API names, and `alias.fn` for plugins. Sorted.
 */
export function names(part         )           {
  const core = Object.keys(api);
  const plug = pluginScopes().flatMap(([n, fs]) => Object.keys(fs).map(f => `${n}.${f}`));
  const p = part === undefined || part === null ? undefined : String(part);
  return [...core, ...plug].filter(x => p === undefined || x.includes(p)).sort();
}

const r2 = (x        )         => Math.round(100 * x) / 100;

/** What is on screen now: { id: { kind, at: [x, y], text?, parts?, opacity? } }. */
export function objects()                      {
  const sc = player.currentScene();
  if (!sc) return {};
  const out                      = {};
  const mobs = anim.stateAt(sc, player.state.deref().t).mobs;
  for (const id of Object.keys(mobs).sort()) {
    const m      = mobs[id];
    if (id.includes("/") || m.kind === "value") continue;
    const o                      = { kind: m.kind, at: m.pos.slice(0, 2).map(r2) };
    if (m.text) o.text = m.text;
    if (m.kind === "group") o.parts = m.children?.length ?? 0;
    if (m.opacity < 1) o.opacity = m.opacity;
    out[id] = o;
  }
  return out;
}

// --- docs ------------------------------------------------------------------------------------------
                                                     
let apiDocs                                 ;

/** Give the sandbox the docs (the contents of api-docs.json): [{ name, doc }]. */
export function setApiDocs(list          )       {
  apiDocs = new Map(list.map(d => [d.name, d.doc]));
}

/** Function value -> its API name (circle -> "circle"), for doc(circle). */
function nameOfFunction(f         )                     {
  for (const [k, v] of Object.entries(api)) if (v === f) return k;
  for (const [n, fs] of pluginScopes()) for (const [k, v] of Object.entries(fs)) if (v === f) return `${n}.${k}`;
  return undefined;
}

/** Usage, description and examples of an API function, by name (or the function itself). */
export function docText(x         )         {
  const n = typeof x === "function" ? (nameOfFunction(x) ?? x.name) : String(x);
  const short = lastPart(n);
  const doc = apiDocs?.get(n) ?? apiDocs?.get(short);
  if (doc !== undefined) return doc.trim() === "" ? `${short}: (no description)` : doc;
  if (names().includes(n)) return `${n}: a plugin function; see the Plugins page of the docs`;
  return `no function called ${n}. Try names("${short}")`;
}

/** { usage, doc, ex, script } parts of a docs entry. */
export function parseDoc(doc        )                                                             {
  const dedent = (s         ) => (s ? s.split("\n").map(l => l.replace(/^ {2}/, "")).join("\n") : "");
  let [text, scr] = doc.split(/\n\nIn a script:\n/);
  const [t2, ex] = text.split(/\n\nExamples:\n/);
  text = t2;
  let usage = "";
  if (/^[\w$.]+\(/.test(text)) {
    const i = text.indexOf("\n\n");
    usage = i < 0 ? text : text.slice(0, i);
    text = i < 0 ? "" : text.slice(i + 2);
  }
  return { usage, doc: text.replace(/\s*\n\s*/g, " ").trim(), ex: dedent(ex), script: dedent(scr) };
}

const helpText = [
  "names()          every function you can call; names(\"circ\") only matching ones",
  "objects()        what is on screen now, by id",
  "doc(circle)      what a function does (also doc(\"circle\"))",
  "seek(2) toggle() exportVideo()   control the player",
  "print(x)         show x here; the REPL keeps what const/let/function you define",
  "The Help button (F1) lists everything too, with examples.",
].join("\n");

// --- running code ----------------------------------------------------------------------------------
/** A clearer message for common mistakes. */
export function explain(msg        , _src         )         {
  let m                        ;
  if ((m = /^(\S+) is not defined$/.exec(msg))) return `unknown name ${m[1]} (a typo, or defined in code you haven't run yet?)`;
  if ((m = /^(.+) is not a function$/.exec(msg))) {
    return `${msg}: check the name (the API uses camelCase, like fadeIn) and the brackets`;
  }
  if (/^Cannot read propert(?:y|ies) of (undefined|null)/.test(msg)) {
    return `${msg}: something you used has no value; is an id or a variable spelled right?`;
  }
  if (/^Assignment to constant variable/.test(msg)) return `${msg} (const cannot change; use let)`;
  return msg;
}

/** A top-level statement: its range in the code, whether it is an expression statement. */
                                                                            

const canParse = (body        )          => {
  try { new Function(body); return true; } catch { return false; }
};
const canParseExpr = (e        )          => canParse(`return (\n${e}\n)`);

const declWord = /^(?:(?:const|let|var|function|class|async\s+function|if|for|while|do|switch|try|return|throw|import|export|break|continue|with|debugger)\b|\{)/;
const continuation = /^(?:[.+\-*/%&|^?:,=<>)\]}]|else\b|catch\b|finally\b)/;

/** Offset of the first character that is code (after blank space and comments). */
function skipTrivia(s        , from = 0)         {
  let i = from;
  for (;;) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (s.startsWith("//", i)) { const e = s.indexOf("\n", i); i = e < 0 ? s.length : e; }
    else if (s.startsWith("/*", i)) { const e = s.indexOf("*/", i + 2); i = e < 0 ? s.length : e + 2; }
    else return i;
  }
}

/** Split a statement that is several statements on one line at `;` (when both sides parse). */
function splitSemicolons(s        , base        , out         )       {
  for (let i = s.indexOf(";"); i >= 0 && i < s.length - 1; i = s.indexOf(";", i + 1)) {
    const left = s.slice(0, i + 1), right = s.slice(i + 1);
    if (canParse(left) && skipTrivia(right) < right.length && canParse(right)) {
      splitSemicolons(left, base, out);
      splitSemicolons(right, base + i + 1, out);
      return;
    }
  }
  out.push(classify(s, base));
}

function classify(s        , base        )        {
  const p = skipTrivia(s);
  const start = base + p, end = base + s.length;
  if (p >= s.length) return { start, end, expr: false, code: false };
  const body = s.slice(p);
  if (declWord.test(body)) {
    return { start, end, expr: false, code: true };
  }
  const noSemi = body.replace(/;(\s*(?:\/\/[^\n]*)?)$/, "$1");
  return { start, end, expr: canParseExpr(noSemi), code: true };
}

/** Top-level statements, as pieces with their character range in `code`. */
function splitStatements(code        )                      {
  const lines = code.split("\n");
  const offs           = [];
  let o = 0;
  for (const l of lines) { offs.push(o); o += l.length + 1; }
  const indent = (l        ) => /^[ \t]*/.exec(l) [0].length;
  const real = lines.filter(l => l.trim() !== "" && !/^\s*(\/\/|\/\*|\*)/.test(l));
  if (real.length === 0) return [];
  const min = Math.min(...real.map(indent));
  const isStart = (l        ) => l.trim() !== "" && indent(l) === min && !continuation.test(l.trim());
  const out          = [];
  let from = 0;                                           // first line of the current chunk
  const flush = (to        )          => {               // chunk = lines [from, to)
    const s = code.slice(offs[from], to >= lines.length ? code.length : offs[to] - 1);
    if (!canParse(s)) return false;
    splitSemicolons(s, offs[from], out);
    from = to;
    return true;
  };
  for (let j = 1; j < lines.length; j++) {
    if (isStart(lines[j])) flush(j);                      // when the chunk so far is incomplete, keep going
  }
  return flush(lines.length) ? out : undefined;
}

let seq = 0;

/** Make the code's line number from a generated function's line, from an error's stack. */
function userLine(e         , tag        , offset        )                     {
  const st = String((e       )?.stack ?? "");
  const m = new RegExp(`${tag}:(\\d+):\\d+`).exec(st);
  if (!m) return undefined;
  const n = Number(m[1]) - offset;
  return n >= 1 ? n : undefined;
}

/** Brackets that do not match: { line, message } of the first problem, if any. */
function bracketProblem(code        )                                                {
  const stack                     = [];
  const close                         = { ")": "(", "]": "[", "}": "{" };
  const shut                         = { "(": ")", "[": "]", "{": "}" };
  let line = 1;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === "\n") line++;
    else if (c === "/" && code[i + 1] === "/") { while (i < code.length && code[i] !== "\n") i++; i--; }
    else if (c === "/" && code[i + 1] === "*") {
      const e = code.indexOf("*/", i + 2);
      const end = e < 0 ? code.length : e + 2;
      line += (code.slice(i, end).match(/\n/g) ?? []).length;
      i = end - 1;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < code.length && code[j] !== c && !(c !== "`" && code[j] === "\n")) { if (code[j] === "\\") j++; if (code[j] === "\n") line++; j++; }
      if (code[j] !== c) return { line, message: `a ${c} string is not closed` };
      i = j;
    } else if (shut[c]) stack.push([c, line]);
    else if (close[c]) {
      const top = stack.pop();
      if (!top) return { line, message: `unexpected ${c}: nothing is open` };
      if (top[0] !== close[c]) return { line, message: `unexpected ${c}: the ${top[0]} on line ${top[1]} needs ${shut[top[0]]}` };
    }
  }
  const top = stack.pop();
  return top ? { line: top[1], message: `the ${top[0]} on line ${top[1]} is never closed (missing ${shut[top[0]]})` } : undefined;
}

/** The line where a syntax error is, and what is wrong. */
export function syntaxErrorLine(code        )                                                {
  try { new Function(code); return undefined; } catch (e) { var msg = (e         ).message; }
  const bp = bracketProblem(code);
  if (bp) return bp;
  // the first line after which the text cannot even be the start of a program
  const lines = code.split("\n");
  const incomplete = /end of input|Unterminated|missing \)|Unexpected end|Unexpected token '}'/;
  for (let n = 1; n <= lines.length; n++) {
    try { new Function(lines.slice(0, n).join("\n")); } catch (e) {
      const m = (e         ).message;
      if (!incomplete.test(m)) return { message: m, line: n };
    }
  }
  return { message: msg, line: lines.length };
}

// --- sessions: definitions that later runs (REPL, ```js blocks) can see ------------------------------
/** The `const`/`let`/`function`/... statements of earlier runs, replayed in front of the next. */
export class Session {
  defs                                      = [];
  out           = [];

  capture         ;
  constructor(capture = false) { this.capture = capture; }

  get text()         { return this.defs.map(d => d.text).join("\n"); }

  /** Add statements; one that defines a name again replaces the earlier definition. */
  add(texts          )       {
    for (const text of texts) {
      const ns = declaredNames(text);
      this.defs = this.defs.filter(d => !d.names.some(n => ns.includes(n)));
      this.defs.push({ text, names: ns });
    }
  }
}

function declaredNames(stmt        )           {
  const s = stmt.trimStart();
  let m = /^(?:const|let|var)\s+([^=;]+?)\s*(?:=|;|$)/.exec(s);
  if (m) return (m[1].match(/[A-Za-z_$][\w$]*/g) ?? []);
  m = /^(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/.exec(s) ?? /^class\s+([A-Za-z_$][\w$]*)/.exec(s);
  return m ? [m[1]] : [];
}

// --- the evaluator ---------------------------------------------------------------------------------------------
                                                                                                     

                                                  

const reserved = new Set(["eval", "arguments", "let", "static", "yield", "await", "implements", "interface",
  "package", "private", "protected", "public", "default", "delete", "new", "this", "typeof", "void", "in", "of"]);

function baseScope(session                     , extra                     )        {
  const o                      = {
    ...api,
    names, objects, doc: docText, help: () => { print(helpText); },
  };
  for (const [n, fs] of pluginScopes()) o[n] = fs;
  function print(...xs       ) {
    const s = xs.map(x => (typeof x === "string" ? x : show(x))).join(" ");
    if (session?.capture) session.out.push(s); else console.log(s);
  }
  o.print = print;
  if (session?.capture) o.console = { ...console, log: print, info: print, warn: print, error: print };
  Object.assign(o, extra);
  const ns = Object.keys(o).filter(k => isIdent(k) && !reserved.has(k));
  return { names: ns, values: ns.map(k => o[k]) };
}

/** A short text of a value, for the REPL and the status line. */
export function show(v         , limit = 8000)         {
  const seen = new WeakSet        ();
  const fmt = (x         )         => {
    if (typeof x === "function") return `[function ${x.name || "anonymous"}]`;
    if (x === undefined) return "undefined";
    try {
      const s = JSON.stringify(x, (_k, y) => {
        if (typeof y === "function") return `[function ${y.name}]`;
        if (typeof y === "bigint") return String(y);
        if (y instanceof Map) return Object.fromEntries(y);
        if (y instanceof Set) return [...y];
        if (y && typeof y === "object") { if (seen.has(y)) return "[circular]"; seen.add(y); }
        return y;
      });
      return s ?? String(x);
    } catch { return String(x); }
  };
  const s = fmt(v);
  return s.length > limit ? `${s.slice(0, limit)} ...` : s;
}

/**
 * Evaluate `code`. `mode` "last": the result is the value of the last top-level expression
 * statement that is not undefined (or a `return`); `values` has all of them.
 * `session` supplies earlier definitions and receives the new ones.
 * Throws an Error with `data.line` (line in `code`) on a mistake.
 */
export function evaluate(code        , session          , extra                      = {})            {
  const pieces = splitStatements(code);
  if (!pieces) {
    const e = syntaxErrorLine(code) ?? { message: "syntax error", line: 1 };
    throw exInfo(explain(e.message), { line: e.line });
  }
  // rewrite each top-level expression statement as `__o.v = expr`: same lines, so line numbers stay
  let src = "", at = 0;
  const defs           = [];
  for (const p of pieces) {
    if (!p.code) continue;
    if (p.expr) {
      src += code.slice(at, p.start) + "__o.v = " + code.slice(p.start, p.end);
      at = p.end;
    } else {
      defs.push(code.slice(p.start, p.end));
    }
  }
  src += code.slice(at);
  const sc = baseScope(session, extra);
  const prefix = session?.text ?? "";
  const prefixLines = prefix ? prefix.split("\n").length : 0;
  const tag = `clanim-code-${++seq}`;
  // 1 header line, the replayed definitions, then the code on its own lines
  const gen = (body        ) =>
    `(function(${sc.names.join(",")}){return function(__o){"use strict";\n${prefix ? prefix + "\n" : ""}` +
    `return (function(){"use strict";${body}\n})()}})\n//# sourceURL=${tag}`;
  const offset = 1 + prefixLines;
  const make = (body        )                    => (0, eval)(gen(body))(...sc.values);
  let fn                 ;
  try {
    fn = make(src);
  } catch {
    try { fn = make(code); } catch (e) {
      const se = syntaxErrorLine(code);
      throw exInfo(explain(se?.message ?? exMessage(e)), { line: se?.line ?? 1 });
    }
    src = code;
  }
  const o = {
    values: []         , last: undefined       ,
    set v(x     ) { this.values.push(x); if (x !== undefined) this.last = x; },
  };
  let returned     ;
  try {
    returned = fn(o);
  } catch (e) {
    const line = userLine(e, tag, offset);
    const err = exInfo(explain(exMessage(e), code), { line });
    (err       ).cause = e;
    throw err;
  }
  session?.add(defs);
  return { values: o.values, last: returned !== undefined ? returned : o.last, returned, defs, out: session?.out ?? [] };
}

// --- results ---------------------------------------------------------------------------------------------
export const isScene = (x         )             => isMap(x) && "steps" in x && "duration" in x;
const isStep = (x         )          => isMap(x) && "dur" in x && "anims" in x;

function flatArrays(x         )            {
  return Array.isArray(x) ? x.flatMap(flatArrays) : [x];
}

/** A step, or a (nested) array of steps (nulls and false are ignored). */
export function isSteps(x         )          {
  if (isStep(x)) return true;
  if (!Array.isArray(x)) return false;
  const flat = flatArrays(x).filter(y => y !== null && y !== undefined && y !== false);
  return flat.length > 0 && flat.every(isStep);
}

                                                                                        

/**
 * Evaluate source. { scene } when the result is a scene (or steps, wrapped with scene),
 * { value } for any other value, or { error, line }.
 */
export function run(src        )            {
  try {
    const session = new Session(false);
    const r = evaluate(src, session);
    session.capture = true;                         // the REPL sees what this code defined
    replSession = session;
    return result(r.last);
  } catch (e) {
    return { error: exMessage(e), line: exData(e).line };
  }
}

function result(v     )            {
  if (isScene(v)) return { scene: v };
  if (isSteps(v)) return { scene: anim.scene(v) };
  return { value: v };
}

let replSession                     ;

/**
 * Evaluate REPL input in the context of the last run (a fresh one at first): it sees what
 * the last run defined (those definitions run again) and what earlier REPL inputs defined.
 * -> { value, out } plus { scene } when the value is a scene or steps, or { error, out }.
 */
export function replEval(src        )                                                                             {
  const s = (replSession ??= new Session(true));
  s.out = [];
  try {
    const r = evaluate(src, s);
    const res = result(r.last);
    return { value: res.scene ?? r.last, out: s.out.join("\n"), ...(res.scene ? { scene: res.scene } : {}) };
  } catch (e) {
    return { error: exMessage(e), line: exData(e).line, out: s.out.join("\n") };
  }
}

/** Forget the REPL's context (the next input starts fresh). */
export function resetRepl()       { replSession = undefined; }

// --- ```js blocks of scripts ------------------------------------------------------------------------------
/**
 * One session for all ```js blocks of a script, so a const in one block is seen by the next.
 * Returns (src, objFn) => what the block `return`s, else the values of its expression statements
 * (the steps among them are used; for a loop write `[1, 2, 3].map(i => play(...))`).
 */
export function blockSession()                                                       {
  const session = new Session(false);
  return (src, objFn) => {
    const r = evaluate(src, session, { obj: objFn });
    return r.returned !== undefined ? r.returned : r.values;      // a `return`, else every expression statement
  };
}

// scripts: ```js blocks run here
script.codeSession.reset(blockSession);
