/**
 * A small code editor for the playground, with no libraries: a transparent <textarea> over a
 * highlighted copy of its text, a line-number gutter, error and current-line marks, and
 * autocomplete.
 *
 *     const ed = create(parent, { onChange, words, onGutterClick, onKey });
 *     value(ed); setValue(ed, s); mark(ed, { error: 3, current: 7 });
 *
 * The highlighting and script-mode functions are pure (no DOM), so tests run them in Node.
 */

export const fontSize = 14;
export const lineHeight = 22;
export const padX = 14;
export const padY = 12;
export const font = `${fontSize}px/${lineHeight}px Menlo,Consolas,monospace`;

let styleAdded = false;

function addStyle()       {
  if (styleAdded) return;
  styleAdded = true;
  const st = document.createElement("style");
  st.textContent =
    ".ce-ta::selection{background:#264f78;color:transparent}" +
    ".ce-ta{caret-color:#fff}" +
    `.ce-l{min-height:${lineHeight}px}` +
    ".ce-err{background:rgba(252,98,85,.16)}" +
    ".ce-cur{background:rgba(88,196,221,.09)}" +
    ".ce-pick{background:rgba(255,234,0,.22);box-shadow:inset 3px 0 #FFEA00}" +
    ".ce-used{background:rgba(255,234,0,.08)}" +
    `.ce-g div{height:${lineHeight}px;padding-right:8px;cursor:pointer}` +
    ".ce-g div:hover{color:#ccc}" +
    ".ce-g .ce-gerr{color:#FC6255;font-weight:bold}" +
    ".ce-g .ce-gcur{color:#58C4DD}" +
    ".t-comment{color:#6a9955}.t-string{color:#ce9178}.t-kw{color:#569cd6}" +
    ".t-fn{color:#dcdcaa}.t-num{color:#b5cea8}.t-sym{color:#9cdcfe}" +
    ".ce-ac{position:absolute;z-index:20;background:#252a31;border:1px solid #3a414b;border-radius:4px;" +
    "font:13px Menlo,Consolas,monospace;color:#ddd;min-width:160px;max-height:220px;overflow:auto;box-shadow:0 4px 14px #0008}" +
    ".ce-ac div{padding:3px 10px;cursor:pointer;white-space:nowrap}" +
    ".ce-ac div.sel{background:#2f6f8f;color:#fff}" +
    ".ce-ac span{color:#8a929c;margin-left:10px}";
  document.head.appendChild(st);
}

// --- highlighting ------------------------------------------------------------------
/** All matches of re in s, left to right (^ means the start of s). Each match is an array of groups. */
function matches(re        , s        )                           {
  const g = new RegExp(re.source, "g");
  const out                           = [];
  let m                        ;
  while ((m = g.exec(s))) {
    if (m[0].length === 0) g.lastIndex++;
    out.push([...m]);
  }
  return out;
}

const esc = (s        )         => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const span = (cls        , s        )         => `<span class="${cls}">${esc(s)}</span>`;

const jsKeywords = new Set([
  "const", "let", "var", "function", "return", "if", "else", "for", "while", "do", "switch", "case", "break",
  "continue", "new", "class", "import", "export", "from", "of", "in", "typeof", "async", "await", "try", "catch",
  "finally", "throw", "null", "undefined", "true", "false", "this", "default", "void", "delete", "yield",
]);

/** One line of JavaScript as HTML (strings, comments, numbers, keywords, calls). */
export function highlightJsLine(line        )         {
  const re = /(\/\/.*)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)(\s*\()?|([\s\S])/;
  let out = "";
  for (const m of matches(re, line)) {
    const [, c, s, n, id, open, other] = m;
    if (c) out += span("t-comment", c);
    else if (s) out += span("t-string", s);
    else if (n) out += span("t-num", n);
    else if (id) out += (jsKeywords.has(id) ? span("t-kw", id) : open ? span("t-fn", id) : esc(id)) + esc(open ?? "");
    else out += esc(other ?? "");
  }
  return out;
}

/** One line of a clanim script as HTML. */
export function highlightScriptLine(line        )         {
  const re = /(#(?![0-9A-Fa-f]{6}\b).*)|("[^"]*"?)|(^\s*)([A-Za-z]+)|(\b-?\d+(?:\.\d+)?s?\b)|(\bas\s+)([A-Za-z_][\w-]*)|([\s\S])/;
  let out = "";
  for (const m of matches(re, line)) {
    const [, c, s, lead, verb, n, asKw, nm, other] = m;
    if (c) out += span("t-comment", c);
    else if (s) out += span("t-string", s);
    else if (verb) out += esc(lead ?? "") + span("t-kw", verb);
    else if (n) out += span("t-num", n);
    else if (asKw) out += esc(asKw) + span("t-sym", nm ?? "");
    else out += esc(other ?? "");
  }
  return out;
}

/**
 * Is the text a clanim script (and not JavaScript code)? Code starts (after blank lines and
 * `//` comments) with a bracket, `;`, a statement keyword (`const`, `let`, `function` ...) or a
 * call `name(`; a script starts with a command word, like `circle red as c`.
 */
export function scriptMode(src                           )          {
  const lines = (src ?? "").split("\n");
  let inBlock = false;
  for (const raw of lines) {
    const t = raw.trim();
    if (inBlock) { if (t.includes("*/")) inBlock = false; continue; }
    if (t === "") continue;
    if (t.startsWith("//")) return false;                 // scripts comment with #
    if (t.startsWith("/*")) { if (!t.includes("*/")) inBlock = true; continue; }
    if (/^[([{;]/.test(t)) return false;
    if (/^(?:const|let|var|function|class|async|await|import|export|if|for|while|return|new|do|switch|try|throw)\b/.test(t)) return false;
    if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\s*\(/.test(t)) return false;
    return true;
  }
  return false;
}

/** Text -> one HTML string per line. Scripts: their ```js blocks as JavaScript. */
export function highlightLines(src        )           {
  const lines = src.split("\n");
  if (!scriptMode(src)) return lines.map(highlightJsLine);
  const out           = [];
  let inCode = false;
  for (const l of lines) {
    if (/^\s*```.*$/.test(l)) { out.push(span("t-comment", l)); inCode = !inCode; }
    else out.push(inCode ? highlightJsLine(l) : highlightScriptLine(l));
  }
  return out;
}

// --- the widget -------------------------------------------------------------------
                                                                                                          
                                     
                                                                              
                          
                        
                                          
                                         
                                              
                                        
 
                         
                                                                                    
                                                                                      
                                                               
 

function el(tag        , css        , cls         )              {
  const e = document.createElement(tag);
  e.style.cssText = css;
  if (cls) e.className = cls;
  return e;
}

export const value = (ed        )         => ed.ta.value;

function caretLineCol(ta                     )                   {
  const before = ta.value.slice(0, ta.selectionStart);
  const nl = before.lastIndexOf("\n");
  return [(before.match(/\n/g) ?? []).length, before.length - (nl + 1)];
}

function render(ed        )         {
  const { ta, pre, gutter, marks } = ed;
  const { error, current, primary } = marks;
  const selected = new Set(marks.selected ?? []);
  const lines = highlightLines(ta.value);
  pre.innerHTML = lines.map((h, i) => {
    const n = i + 1;
    const cls = n === error ? "ce-l ce-err" : n === primary ? "ce-l ce-pick" : selected.has(n) ? "ce-l ce-used" : n === current ? "ce-l ce-cur" : "ce-l";
    return `<div class="${cls}">${h || " "}</div>`;
  }).join("");
  gutter.innerHTML = lines.map((_, i) => {
    const n = i + 1;
    const cls = n === error ? ' class="ce-gerr"' : n === current ? ' class="ce-gcur"' : "";
    return `<div data-line="${n}"${cls}>${n === current ? "\u25B8 " : ""}${n}</div>`;
  }).join("");
  return ed;
}

function syncScroll({ ta, pre, gutter }        )       {
  pre.scrollTop = ta.scrollTop;
  pre.scrollLeft = ta.scrollLeft;
  gutter.style.transform = `translateY(${-ta.scrollTop}px)`;
}

const sameMarks = (a       , b       )          =>
  a.error === b.error && a.current === b.current && a.primary === b.primary &&
  [...(a.selected ?? [])].join() === [...(b.selected ?? [])].join();

/** Mark lines: { error, current, primary, selected: [n ...] } (undefined clears). */
export function mark(ed        , m       )       {
  if (!sameMarks(m, ed.marks)) {
    ed.marks = m;
    render(ed);
  }
}

export function setValue(ed        , s        )       {
  ed.ta.value = s;
  render(ed);
  syncScroll(ed);
}

export const focus = (ed        )       => ed.ta.focus();

/** Insert text at the caret (replacing the selection). */
export function insert(ed        , s        )       {
  const ta = ed.ta;
  ta.setRangeText(s, ta.selectionStart, ta.selectionEnd, "end");
  render(ed);
  ed.onChange();
  ta.focus();
}

export function selection(ed        )         {
  return ed.ta.value.slice(ed.ta.selectionStart, ed.ta.selectionEnd);
}

/** The line the caret is on (1-based) and its text. */
export function caretLine(ed        )                   {
  const [n] = caretLineCol(ed.ta);
  return [n + 1, ed.ta.value.split("\n")[n] ?? ""];
}

/** Put the caret at the start of line n and scroll it into view. */
export function goToLine(ed        , n        )       {
  const ta = ed.ta;
  const lines = ta.value.split("\n");
  const pos = lines.slice(0, n - 1).reduce((a, l) => a + l.length + 1, 0);
  ta.focus();
  ta.setSelectionRange(pos, pos);
  const top = (n - 1) * lineHeight, h = ta.clientHeight;
  if (top < ta.scrollTop || top + lineHeight > ta.scrollTop + h) ta.scrollTop = Math.max(0, top - h / 3);
  syncScroll(ed);
}

// --- autocomplete -------------------------------------------------------------------
function wordBeforeCaret(ta                     )         {
  return /[\w$\-/!?*.>]+$/.exec(ta.value.slice(0, ta.selectionStart))?.[0] ?? "";
}

function closeAc(ed        )       {
  ed.ac = null;
  ed.acEl.style.display = "none";
}

function showAc(ed        )       {
  const { items, sel } = ed.ac ;
  ed.acEl.innerHTML = items.map(([w, hint], i) =>
    `<div data-i="${i}"${i === sel ? ' class="sel"' : ""}>${esc(w)}${hint ? `<span>${esc(hint)}</span>` : ""}</div>`).join("");
  ed.acEl.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
}

function acceptAc(ed        )       {
  if (!ed.ac) return;
  const { items, sel, prefix } = ed.ac;
  const end = ed.ta.selectionStart;
  ed.ta.setRangeText(items[sel][0], end - prefix.length, end, "end");
  closeAc(ed);
  render(ed);
  ed.onChange();
}

/** Suggest words that start with the word before the caret. */
function updateAc(ed        )       {
  const ta = ed.ta;
  const prefix = wordBeforeCaret(ta);
  const [line, col] = caretLineCol(ta);
  const lineText = ta.value.split("\n")[line] ?? "";
  const firstWord = /^\s*[\w-]*$/.test(lineText.slice(0, col));
  const cands = prefix.length > 0 ? [...ed.words({ prefix, firstWord, text: ta.value })] : [];
  const items = cands.filter(([w]) => w.startsWith(prefix) && w !== prefix).slice(0, 30);
  if (items.length === 0) return closeAc(ed);
  ed.ac = { items, sel: 0, prefix };
  ed.acEl.style.display = "block";
  ed.acEl.style.left = `${44 + padX + ed.cw * col - ta.scrollLeft}px`;
  ed.acEl.style.top = `${padY + (line + 1) * lineHeight - ta.scrollTop + 2}px`;
  showAc(ed);
}

// --- create -----------------------------------------------------------------------
/** Build the editor in `parent`. */
export function create(parent             , opts          = {})         {
  const { onChange, words, onGutterClick, onKey } = opts;
  addStyle();
  const wrap = el("div", "position:relative;flex:1;display:flex;overflow:hidden;background:#1e1e1e;min-height:0");
  const gwrap = el("div", "width:44px;flex:none;overflow:hidden;background:#1a1a1a;border-right:1px solid #2a2a2a;" +
    `color:#5a5f66;text-align:right;user-select:none;font:${font}`);
  const gutter = el("div", `padding-top:${padY}px`, "ce-g");
  const area = el("div", "position:relative;flex:1;min-width:0;overflow:hidden");
  const common = `position:absolute;inset:0;margin:0;border:0;padding:${padY}px ${padX}px;` +
    `font:${font};tab-size:2;white-space:pre;letter-spacing:0;box-sizing:border-box`;
  const pre = el("pre", `${common};overflow:hidden;color:#d4d4d4;pointer-events:none`);
  const ta = el("textarea", `${common};overflow:auto;resize:none;outline:0;background:transparent;color:transparent`, "ce-ta")                       ;
  const acEl = el("div", "display:none", "ce-ac");
  const ed         = {
    ta, pre, gutter, acEl, marks: {}, ac: null, cw: 8.4,
    onChange: onChange ?? (() => {}), words: words ?? (() => []),
  };
  ta.spellcheck = false;
  ta.setAttribute("autocapitalize", "off");
  ta.setAttribute("autocomplete", "off");
  gwrap.appendChild(gutter);
  area.appendChild(pre);
  area.appendChild(ta);
  for (const c of [gwrap, area, acEl]) wrap.appendChild(c);
  parent.appendChild(wrap);
  const ctx = document.createElement("canvas").getContext("2d");   // width of one character
  if (ctx) {
    ctx.font = `${fontSize}px Menlo,Consolas,monospace`;
    ed.cw = ctx.measureText("0000000000").width / 10;
  }
  ta.addEventListener("input", () => { render(ed); syncScroll(ed); updateAc(ed); ed.onChange(); });
  ta.addEventListener("scroll", () => { syncScroll(ed); closeAc(ed); });
  ta.addEventListener("blur", () => setTimeout(() => closeAc(ed), 150));
  ta.addEventListener("click", () => closeAc(ed));
  acEl.addEventListener("mousedown", e => {
    e.preventDefault();
    const i = (e.target               ).closest("div[data-i]")?.getAttribute("data-i");
    if (i !== null && i !== undefined && ed.ac) {
      ed.ac.sel = parseInt(i);
      acceptAc(ed);
    }
  });
  gwrap.addEventListener("click", e => {
    const n = (e.target               ).closest("div[data-line]")?.getAttribute("data-line");
    if (n && onGutterClick) onGutterClick(parseInt(n));
  });
  ta.addEventListener("keydown", e => {
    const k = e.key, ac = ed.ac;
    if (ac && (k === "ArrowDown" || k === "ArrowUp")) {
      e.preventDefault();
      ac.sel = (ac.sel + (k === "ArrowDown" ? 1 : -1) + ac.items.length) % ac.items.length;
      showAc(ed);
    } else if (ac && (k === "Enter" || k === "Tab") && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      acceptAc(ed);
    } else if (ac && k === "Escape") {
      e.preventDefault();
      closeAc(ed);
    } else if (onKey && onKey(e)) {
      // handled
    } else if (k === "Tab") {                               // tab inserts two spaces
      e.preventDefault();
      ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end");
      render(ed);
      ed.onChange();
    } else if (k === "Enter") {                             // keep the indentation
      const [line] = caretLineCol(ta);
      let ind = /^ */.exec(ta.value.split("\n")[line] ?? "") [0];
      const before = ta.value.slice(0, ta.selectionStart);
      if (/(?::|\{|\(|\[)\s*$/.test(before)) ind += "  ";
      e.preventDefault();
      ta.setRangeText(`\n${ind}`, ta.selectionStart, ta.selectionEnd, "end");
      render(ed);
      syncScroll(ed);
      ed.onChange();
    }
  });
  render(ed);
  return ed;
}
