// A tiny SVG reader for the "draw the game art" missions. It checks that the SVG is well formed,
// only uses plain drawing elements, and tells the missions what the picture contains.
// (Pictures are shown through an <img>, which never runs scripts. This reader refuses scripts anyway.)

export type SvgEl = { tag: string; attrs: Record<string, string>; children: SvgEl[] };
export type SvgParse = { ok: true; root: SvgEl; all: SvgEl[] } | { ok: false; error: string };

const ALLOWED = new Set(["svg", "g", "rect", "circle", "ellipse", "line", "polyline", "polygon", "path", "defs", "lineargradient", "radialgradient", "stop", "title", "desc"]);

export function parseSvg(text: string): SvgParse {
    const src = text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " ")).replace(/<\?xml[\s\S]*?\?>/g, "");
    const re = /<\s*(\/)?\s*([A-Za-z][\w:-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/)?\s*>/g;
    const stack: SvgEl[] = [];
    const all: SvgEl[] = [];
    let root: SvgEl | null = null;
    let pos = 0;
    let m: RegExpExecArray | null;
    const between = (a: number, b: number) => src.slice(a, b);
    while ((m = re.exec(src))) {
        const gap = between(pos, m.index);
        if (gap.includes("<")) return { ok: false, error: "There is a < that does not start a tag. Check your tags." };
        if (gap.trim() && stack.length === 0) return { ok: false, error: "There is text outside the <svg> tag." };
        pos = m.index + m[0].length;
        const closing = !!m[1];
        const tag = m[2].toLowerCase();
        if (closing) {
            const top = stack.pop();
            if (!top || top.tag !== tag) return { ok: false, error: `The closing </${m[2]}> does not match. Every <tag> needs its </tag>.` };
            continue;
        }
        if (!ALLOWED.has(tag)) return { ok: false, error: `<${m[2]}> is not allowed here. Use shapes like rect, circle, ellipse, line, polygon and path.` };
        const attrs: Record<string, string> = {};
        const ar = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        let a: RegExpExecArray | null;
        while ((a = ar.exec(m[3]))) {
            const name = a[1].toLowerCase();
            if (name.startsWith("on")) return { ok: false, error: "Event attributes like onclick are not allowed in art." };
            attrs[name] = a[2] ?? a[3] ?? "";
        }
        const el: SvgEl = { tag, attrs, children: [] };
        if (stack.length) stack[stack.length - 1].children.push(el);
        else if (root) return { ok: false, error: "There is more than one top-level tag. Put everything inside one <svg>." };
        else root = el;
        all.push(el);
        if (!m[4]) stack.push(el);
    }
    if (between(pos, src.length).trim()) return { ok: false, error: "There is something after the last tag that is not a tag." };
    if (stack.length) return { ok: false, error: `<${stack[stack.length - 1].tag}> is never closed. Add </${stack[stack.length - 1].tag}> or end the tag with />.` };
    if (!root) return { ok: false, error: "There is no <svg> tag yet." };
    if (root.tag !== "svg") return { ok: false, error: "The first tag must be <svg>." };
    return { ok: true, root, all };
}

export type SvgInfo = {
    viewBox: { w: number; h: number } | null;
    shapes: SvgEl[];
    count: (tag: string) => number;
};

export function describe(parsed: Extract<SvgParse, { ok: true }>): SvgInfo {
    const vb = /^\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*$/.exec(parsed.root.attrs.viewbox ?? "");
    const shapes = parsed.all.filter((e) => ["rect", "circle", "ellipse", "line", "polyline", "polygon", "path"].includes(e.tag));
    return { viewBox: vb ? { w: Number(vb[3]), h: Number(vb[4]) } : null, shapes, count: (t) => shapes.filter((s) => s.tag === t).length };
}

export const paint = (v: string | undefined) => v !== undefined && v.trim() !== "" && v.trim().toLowerCase() !== "none";
export const num = (v: string | undefined, fallback = NaN) => {
    const n = parseFloat(v ?? "");
    return Number.isFinite(n) ? n : fallback;
};

/** The first problem with a drawing, or null. `size` is the viewBox the game needs, like "16x16". */
export function basicProblem(text: string, size: { w: number; h: number }): string | null {
    const p = parseSvg(text);
    if (!p.ok) return p.error;
    const info = describe(p);
    if (!info.viewBox) return `The <svg> needs viewBox="0 0 ${size.w} ${size.h}".`;
    if (info.viewBox.w !== size.w || info.viewBox.h !== size.h) return `The viewBox should be "0 0 ${size.w} ${size.h}" so the picture fits the game exactly.`;
    return null;
}
