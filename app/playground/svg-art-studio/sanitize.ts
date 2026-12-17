// A small, safe SVG reader. It never uses innerHTML or DOMParser. It reads the text itself, and gives back
// a clean tree with only whitelisted elements and attributes. Dangerous input is REJECTED with a message:
// scripts, event handlers (on...), javascript: and data: links, foreignObject, external links, <style>, url() to
// anything but "#id". Harmless things it does not know (for example <text>) are dropped, with a warning.

export type El = { tag: string; attrs: Record<string, string>; children: El[] };
export type Sanitized = { ok: true; root: El; svg: string; warnings: string[] } | { ok: false; error: string };

export const MAX_LENGTH = 100_000;
const MAX_DEPTH = 32;
const MAX_ELEMENTS = 3000;
const MAX_ATTR = 30_000;

const TAGS = ["svg", "g", "defs", "use", "symbol", "rect", "circle", "ellipse", "line", "polyline", "polygon", "path", "linearGradient", "radialGradient", "stop", "clipPath", "mask"];
const TAG_MAP = new Map(TAGS.map((t) => [t.toLowerCase(), t]));

/** Elements that are never accepted. The whole input is refused. */
const DANGEROUS_TAGS = new Set(["script", "foreignobject", "iframe", "object", "embed", "style", "image", "a", "animate", "animatetransform", "animatemotion", "set", "link", "meta", "audio", "video", "html", "body", "base", "handler", "listener", "canvas", "feimage"]);

const PRESENTATION = [
    "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-opacity", "fill-opacity", "fill-rule", "clip-rule", "opacity",
    "stop-color", "stop-opacity", "shape-rendering", "display", "visibility", "clip-path", "mask",
];
const ATTRS = [
    "id", "x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "fx", "fy", "points", "d", "transform", "viewBox", "preserveAspectRatio",
    "offset", "gradientUnits", "gradientTransform", "spreadMethod", "clipPathUnits", "maskUnits", "maskContentUnits", "href", "xlink:href", "xmlns", "xmlns:xlink",
    ...PRESENTATION,
];
const ATTR_MAP = new Map(ATTRS.map((a) => [a.toLowerCase(), a]));
const PRESENTATION_SET = new Set(PRESENTATION);

const fail = (error: string): Sanitized => ({ ok: false, error });
class Reject extends Error {}
const reject = (m: string): never => {
    throw new Reject(m);
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decode(v: string): string {
    return v.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (m, e: string) => {
        if (e[0] === "#") {
            const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            if (!Number.isFinite(code) || code < 32 || code > 0x10ffff) return reject("A character code like &#...; is not valid here.");
            return String.fromCodePoint(code);
        }
        const r = ENTITIES[e.toLowerCase()];
        if (r === undefined) return reject(`The entity &${e}; is not supported. Use &amp; for an ampersand.`);
        return r;
    });
}

const escapeAttr = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Every url( must point to an element in this same file: url(#id) */
function checkUrls(value: string) {
    const rest = value.replace(/url\(\s*(['"]?)#[\w.:-]+\1\s*\)/gi, "");
    if (/url\s*\(/i.test(rest)) reject("A url(...) can only point to something in your own SVG, like url(#sky). External links are not allowed.");
}

function checkValue(name: string, value: string) {
    const flat = value.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, "").toLowerCase();
    if (/(javascript|vbscript|livescript|data):/.test(flat)) reject(`The ${name} attribute has a script or data link. That is not allowed.`);
    if (flat.includes("<script") || flat.includes("expression(") || flat.includes("@import")) reject(`The ${name} attribute has code in it. That is not allowed.`);
    checkUrls(value);
}

type Raw = { tag: string; attrs: Record<string, string>; children: Raw[]; keep: boolean };

export function sanitizeSvg(input: string): Sanitized {
    try {
        return run(input);
    } catch (e) {
        if (e instanceof Reject) return fail(e.message);
        throw e;
    }
}

function run(input: string): Sanitized {
    if (input.length > MAX_LENGTH) return fail(`The SVG is too long (${input.length} characters). The limit is ${MAX_LENGTH}.`);
    const src = input.replace(/^\uFEFF/, "");
    if (/<!doctype|<!entity|<!\[cdata\[/i.test(src)) return fail("DOCTYPE, ENTITY and CDATA are not allowed in art.");
    const warnings: string[] = [];
    const warn = (m: string) => {
        if (!warnings.includes(m)) warnings.push(m);
    };
    let i = 0;
    let count = 0;
    const stack: Raw[] = [];
    let root: Raw | null = null;
    let done = false;
    const n = src.length;
    while (i < n) {
        const lt = src.indexOf("<", i);
        const text = src.slice(i, lt < 0 ? n : lt);
        if (text.trim()) {
            if (!stack.length) return fail("There is text outside the <svg> tag.");
            warn("Text inside shapes is ignored.");
        }
        if (lt < 0) break;
        i = lt;
        if (src.startsWith("<!--", i)) {
            const end = src.indexOf("-->", i + 4);
            if (end < 0) return fail("A comment starts with <!-- but never ends with -->.");
            i = end + 3;
            continue;
        }
        if (src.startsWith("<?", i)) {
            const end = src.indexOf("?>", i + 2);
            if (end < 0) return fail("A <? ... ?> declaration is not closed.");
            i = end + 2;
            continue;
        }
        if (src.startsWith("<!", i)) return fail("This <! tag is not allowed.");
        if (src[i + 1] === "/") {
            const m = /^<\/\s*([A-Za-z][\w:.-]*)\s*>/.exec(src.slice(i, i + 200));
            if (!m) return fail("A closing tag looks wrong. It should look like </g>.");
            const top = stack.pop();
            if (!top || top.tag !== m[1].toLowerCase()) return fail(`The closing </${m[1]}> does not match. Every <tag> needs its </tag>.`);
            if (!stack.length) done = true;
            i += m[0].length;
            continue;
        }
        // an opening tag
        const nm = /^<([A-Za-z][\w:.-]*)/.exec(src.slice(i, i + 200));
        if (!nm) return fail("There is a < that does not start a tag. Write &lt; if you mean the character.");
        if (done) return fail("There is more than one top-level tag. Put everything inside one <svg>.");
        const lower = nm[1].toLowerCase();
        if (DANGEROUS_TAGS.has(lower)) return fail(`<${nm[1]}> is not allowed. Scripts, links, images and styles cannot be used in art.`);
        i += nm[0].length;
        const attrs: Record<string, string> = {};
        let selfClose = false;
        for (;;) {
            while (i < n && /\s/.test(src[i])) i++;
            if (i >= n) return fail(`The <${nm[1]}> tag never ends. Add a > at the end of it.`);
            if (src[i] === ">") {
                i++;
                break;
            }
            if (src[i] === "/" && src[i + 1] === ">") {
                selfClose = true;
                i += 2;
                break;
            }
            const am = /^[^\s=/>"'<]+/.exec(src.slice(i, i + 200));
            if (!am) return fail(`Something is wrong inside the <${nm[1]}> tag near "${src.slice(i, i + 12)}".`);
            const aname = am[0];
            i += aname.length;
            while (i < n && /\s/.test(src[i])) i++;
            if (src[i] !== "=") return fail(`The attribute ${aname} needs a value, like ${aname}="1".`);
            i++;
            while (i < n && /\s/.test(src[i])) i++;
            const q = src[i];
            if (q !== '"' && q !== "'") return fail(`The value of ${aname} needs quotes, like ${aname}="1".`);
            const end = src.indexOf(q, i + 1);
            if (end < 0) return fail(`The value of ${aname} is missing its closing quote.`);
            const raw = src.slice(i + 1, end);
            i = end + 1;
            if (raw.length > MAX_ATTR) return fail(`The value of ${aname} is too long.`);
            const lname = aname.toLowerCase();
            if (lname.startsWith("on")) return fail(`Event attributes like ${aname} are not allowed. Art cannot run code.`);
            const value = decode(raw);
            checkValue(aname, value);
            if (lname === "href" || lname === "xlink:href") {
                if (!/^#[\w.:-]+$/.test(value.trim())) return fail("Links can only point to something in your own SVG, like href=\"#coin\". External links are not allowed.");
            }
            if (lname === "style") {
                if (/url\s*\(/i.test(value)) return fail("A style with url(...) is not allowed. Use the fill attribute with url(#id) instead.");
                for (const decl of value.split(";")) {
                    const k = decl.indexOf(":");
                    if (k < 0) continue;
                    const prop = decl.slice(0, k).trim().toLowerCase();
                    if (PRESENTATION_SET.has(prop)) attrs[prop] = decl.slice(k + 1).trim();
                    else warn(`The style property "${prop}" is ignored.`);
                }
                continue;
            }
            const canon = ATTR_MAP.get(lname);
            if (!canon) {
                warn(`The attribute "${aname}" is ignored.`);
                continue;
            }
            if (canon === "xmlns" || canon === "xmlns:xlink") {
                const std = canon === "xmlns" ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xlink";
                if (value !== std) warn(`The ${canon} value is ignored.`);
                else attrs[canon] = value;
                continue;
            }
            attrs[canon === "xlink:href" ? "href" : canon] = value;
        }
        if (++count > MAX_ELEMENTS) return fail(`Too many elements (the limit is ${MAX_ELEMENTS}).`);
        const canonTag = TAG_MAP.get(lower);
        const node: Raw = { tag: lower, attrs, children: [], keep: !!canonTag };
        if (!canonTag) warn(`<${nm[1]}> is not supported, so it is left out.`);
        const parent = stack[stack.length - 1];
        if (!parent) {
            if (lower !== "svg") return fail("The first tag must be <svg>.");
            root = node;
        } else {
            parent.children.push(node);
        }
        if (stack.length + 1 > MAX_DEPTH) return fail("The tags are nested too deeply.");
        if (selfClose) {
            if (!stack.length) done = true;
        } else stack.push(node);
    }
    if (!root) return fail("There is no <svg> tag. Start with <svg viewBox=\"0 0 16 16\">.");
    if (stack.length) return fail(`The <${stack[stack.length - 1].tag}> tag is never closed. Add </${stack[stack.length - 1].tag}>.`);

    const clean = (r: Raw): El => ({
        tag: TAG_MAP.get(r.tag)!,
        attrs: r.attrs,
        children: r.children.filter((c) => c.keep).map(clean),
    });
    const tree = clean(root);
    tree.attrs.xmlns = "http://www.w3.org/2000/svg";
    return { ok: true, root: tree, svg: serialize(tree), warnings };
}

export function serialize(el: El): string {
    const a = Object.entries(el.attrs)
        .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
        .join("");
    if (!el.children.length) return `<${el.tag}${a}/>`;
    return `<${el.tag}${a}>${el.children.map(serialize).join("")}</${el.tag}>`;
}

/** Walk every element of a tree, parents first */
export function walk(el: El, fn: (e: El, parent: El | null) => void, parent: El | null = null) {
    fn(el, parent);
    for (const c of el.children) walk(c, fn, el);
}
