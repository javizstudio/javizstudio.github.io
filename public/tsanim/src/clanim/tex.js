/**
 * LaTeX -> mobjects. MathJax renders TeX to SVG paths (no LaTeX install, works in Node too);
 * each glyph becomes a filled curve with holes, grouped like Manim's MathTex so `write`
 * traces it and `transform` morphs it.
 *
 * MathJax in the page
 * -------------------
 * In Node (tests, scripts) MathJax is loaded from `mathjax-full/js/...` with `createRequire`,
 * lazily on the first formula. In the browser CommonJS cannot be imported, so the page must
 * load the prebuilt SVG bundle as a classic script, configured BEFORE it, with the font cache
 * off (every glyph must be an inline <path>, not a <use> into <defs>):
 *
 *     <script>
 *       window.MathJax = {
 *         startup: { typeset: false },
 *         svg: { fontCache: "none" },
 *         tex: { packages: { "[+]": ["ams", "boldsymbol", "cancel", "color", "mathtools", "physics"] } },
 *       };
 *     </script>
 *     <script src="node_modules/mathjax-full/es5/tex-svg.js"></script>
 *
 * (The `tex` packages line is optional; tex-svg.js already has the common ones.) `texSvg`
 * uses `globalThis.MathJax.tex2svg` when it exists, else the Node route.
 */
import { createRequire } from "node:module";
import * as g from "./geom.js";
import * as svg from "./svg.js";
import * as shapes from "./shapes.js";
import * as annotate from "./annotate.js";
                                          
import { dissoc } from "./util.js";

                                

let engine                                              = null;

/** The SVG markup MathJax makes for a formula (display style), in the browser or in Node. */
export function texSvg(tex        )         {
  const mj = (globalThis       ).MathJax;
  if (mj && typeof mj.tex2svg === "function") {
    const node = mj.tex2svg(tex, { display: true });
    return node.outerHTML ?? String(node);
  }
  if (!engine) {
    const require = createRequire(import.meta.url);
    const { mathjax } = require("mathjax-full/js/mathjax.js");
    const { TeX } = require("mathjax-full/js/input/tex.js");
    const { SVG } = require("mathjax-full/js/output/svg.js");
    const { liteAdaptor } = require("mathjax-full/js/adaptors/liteAdaptor.js");
    const { RegisterHTMLHandler } = require("mathjax-full/js/handlers/html.js");
    const { AllPackages } = require("mathjax-full/js/input/tex/AllPackages.js");
    const adaptor = liteAdaptor();
    RegisterHTMLHandler(adaptor);
    const doc = mathjax.document("", {
      InputJax: new TeX({ packages: AllPackages }),
      OutputJax: new SVG({ fontCache: "none" }),
    });
    engine = { convert: (t        ) => adaptor.outerHTML(doc.convert(t, { display: true })) };
  }
  return engine.convert(tex);
}

                                                                          

const unescapeAttr = (s        ) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Collect [matrix, kind, attrs] for every path and rect in the SVG markup. */
function walk(markup        )         {
  const out         = [];
  const stack               = [svg.identityMatrix];
  for (const [, closing, name, attrText, selfClosing] of markup.matchAll(/<(\/?)([A-Za-z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g)) {
    if (closing) { if (stack.length > 1) stack.pop(); continue; }
    const attrs                         = {};
    for (const [, k, v1, v2] of attrText.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[k] = unescapeAttr(v1 ?? v2 ?? "");
    const m = svg.mul(stack[stack.length - 1], svg.parseTransform(attrs.transform));
    if (name === "path") out.push([m, "path", attrs.d]);
    else if (name === "rect") out.push([m, "rect", ["x", "y", "width", "height"].map(k => parseFloat(attrs[k] ?? "0"))]);
    if (!selfClosing) stack.push(m);            // <path></path> pops again at the closing tag
  }
  return out;
}

                                                                                   

/** TeX string -> [{outline, holes}] in em units, y up. */
export function glyphContours(tex        )          {
  const parts = walk(texSvg(tex));
  const flip = (m            , pts            ) =>
    pts.map(p => { const [x, y] = svg.applyMatrix(m, p); return [x / 1000, y / -1000]                    ; });
  const out          = [];
  for (const [m, kind, v] of parts) {
    if (kind === "path") {
      for (const { outline, holes } of svg.groupContours(svg.parsePath(v)))
        out.push({ outline: flip(m, outline), holes: holes.map(h => flip(m, h)) });
    } else {
      const [x, y, w, h] = v;
      out.push({ outline: flip(m, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]), holes: [] });
    }
  }
  return out;
}

const cache = new Map                 ();

function contoursOf(s        )          {
  let c = cache.get(s);
  if (!c) { c = glyphContours(s); cache.set(s, c); }
  return c;
}

/**
 * Group glyphs by part: each part is rendered alone to count its glyphs, then the glyphs of
 * the whole formula are taken in order. undefined if the counts differ.
 */
function splitParts(m         , parts          )                      {
  const counts = parts.map(p => contoursOf(p).length);
  if (counts.reduce((a, b) => a + b, 0) !== m.children .length) return undefined;
  let rest = m.children ;
  const groups              = [];
  for (const n of counts) { groups.push(rest.slice(0, n)); rest = rest.slice(n); }
  return { ...m, children: groups.map(gr => shapes.group(gr)) };
}

/**
 * A LaTeX formula (Manim's MathTex), as a group of glyph shapes.
 *
 *     tex("e^{i\\pi} + 1 = 0", { fontSize: 48, color: "yellow", at: [0, 1] })
 *
 * Give an array of strings to get one sub-group per part, like MathTex("a", "b"):
 * `part(tex(["a^2", "+", "b^2"]), 2)` is the b^2. In JavaScript strings backslashes are
 * doubled: "\\frac{a}{b}".
 */
export function tex(s                   , opts       = {})          {
  const { fontSize = 48, color = "white" } = opts;
  if (Array.isArray(s)) {
    const whole = tex(s.join(" "), opts);
    return splitParts(whole, s) ?? whole;
  }
  const contours = contoursOf(s);
  const em = 0.62 * (fontSize / 48);                         // world units per em
  const all = contours.flatMap(c => c.outline);
  let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  if (all.length) {
    x0 = Math.min(...all.map(p => p[0])); x1 = Math.max(...all.map(p => p[0]));
    y0 = Math.min(...all.map(p => p[1])); y1 = Math.max(...all.map(p => p[1]));
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const place = (pts            ) => pts.map(([x, y]) => [em * (x - cx), em * (y - cy)]);
  const glyphs = contours.map(({ outline, holes }) => ({
    ...shapes.mobject(place(outline), true, { color, fillOpacity: 1, strokeWidth: 1.5 }),
    holes: holes.map(h => g.resample(place(h).map(g.v3), true, 64)),
  }));
  return shapes.group(glyphs, dissoc(opts, "color", "fontSize"));
}

/** The LaTeX logo built from kerns, since MathJax has no \LaTeX. */
export const latexLogo =
  "\\mathrm{L\\kern-.36em\\raise.21em{\\scriptstyle A}\\kern-.15em T\\kern-.1667em\\lower.5ex{E}\\kern-.125em X}";

function textToTex(line        )         {
  return line.split("\\LaTeX").map(p => (p.length ? `\\text{${p}}` : "")).join(latexLogo);
}

/** Java/Clojure `split` with limit 0: no match returns the input, trailing empty strings are dropped. */
function splitDropTrailing(s        , re        )           {
  const parts = s.split(re);
  if (parts.length === 1) return parts;
  while (parts.length && parts[parts.length - 1] === "") parts.pop();
  return parts;
}

/**
 * Text set by LaTeX (Manim's Tex): `texText("This is some \\LaTeX")`. `\\` breaks lines
 * (centred); $...$ is not supported, use `tex` for maths.
 */
export function texText(s        , opts       = {})          {
  const lines = splitDropTrailing(s, /\s*\\\\\s*/);
  return tex(lines.length === 1
    ? textToTex(lines[0])
    : `\\begin{array}{c}${lines.map(textToTex).join("\\\\")}\\end{array}`, opts);
}

annotate.setTexFn(tex);
