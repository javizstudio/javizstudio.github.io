// A small version of `terraform fmt` (no React here): two-space indentation, one space around "=",
// a space before "{", aligned "=" for neighbouring one-line arguments, no trailing spaces.
// The real command handles more cases (for example long expressions and comments inside lists).

type Line = { text: string; indent: number; raw: boolean; kind: "blank" | "comment" | "attr" | "other" };

/** Count brackets that are not inside strings or comments. Returns opens and closes. */
function brackets(s: string): { open: number; close: number; leadClose: number } {
    let open = 0;
    let close = 0;
    let inStr = false;
    let lead = 0;
    let leading = true;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (inStr) {
            if (c === "\\") i++;
            else if (c === '"') inStr = false;
            continue;
        }
        if (c === "#" || (c === "/" && s[i + 1] === "/")) break;
        if (c === '"') {
            inStr = true;
            leading = false;
        } else if (c === "{" || c === "[" || c === "(") {
            open++;
            leading = false;
        } else if (c === "}" || c === "]" || c === ")") {
            close++;
            if (leading) lead++;
        } else if (c !== " " && c !== "\t" && c !== ",") leading = false;
    }
    return { open, close, leadClose: lead };
}

const ATTR = /^("(?:[^"\\]|\\.)*"|[A-Za-z_][\w-]*)\s*=(?![=>])\s*(.*)$/;

export function formatHcl(src: string): string {
    const lines = src.replace(/\r\n/g, "\n").split("\n");
    if (lines[lines.length - 1] === "") lines.pop();
    const out: Line[] = [];
    let depth = 0;
    let heredoc: { marker: string; dash: boolean } | null = null;
    let inComment = false;
    for (const orig of lines) {
        if (heredoc) {
            const t = orig.trim();
            if (t === heredoc.marker) {
                out.push({ text: orig.replace(/\s+$/, ""), indent: 0, raw: true, kind: "other" });
                heredoc = null;
            } else out.push({ text: orig, indent: 0, raw: true, kind: "other" });
            continue;
        }
        let t = orig.trim();
        if (inComment) {
            out.push({ text: t ? " " + t : "", indent: Math.max(depth, 0) * 2 - 0, raw: false, kind: "comment" });
            if (t.includes("*/")) inComment = false;
            continue;
        }
        if (!t) {
            out.push({ text: "", indent: 0, raw: false, kind: "blank" });
            continue;
        }
        if (t.startsWith("#") || t.startsWith("//")) {
            out.push({ text: t, indent: depth * 2, raw: false, kind: "comment" });
            continue;
        }
        if (t.startsWith("/*")) {
            out.push({ text: t, indent: depth * 2, raw: false, kind: "comment" });
            if (!t.includes("*/")) inComment = true;
            continue;
        }
        const b = brackets(t);
        const indent = Math.max(depth - b.leadClose, 0) * 2;
        let kind: Line["kind"] = "other";
        const m = ATTR.exec(t);
        if (m) {
            t = `${m[1]} = ${m[2]}`;
            kind = "attr";
        }
        t = t.replace(/(\S)\{$/, "$1 {");
        const hm = /<<(-?)([A-Za-z_]\w*)\s*$/.exec(t);
        if (hm) heredoc = { marker: hm[2], dash: hm[1] === "-" };
        const bb = brackets(t);
        // an argument whose value opens a bracket or heredoc is not aligned with its neighbours
        if (kind === "attr" && (bb.open > bb.close || hm)) kind = "other";
        out.push({ text: t, indent, raw: false, kind });
        depth = Math.max(depth + bb.open - bb.close, 0);
    }
    // align "=" in runs of neighbouring one-line arguments at the same indent
    for (let i = 0; i < out.length; ) {
        if (out[i].kind !== "attr") {
            i++;
            continue;
        }
        let j = i;
        while (j < out.length && out[j].kind === "attr" && out[j].indent === out[i].indent) j++;
        const w = Math.max(...out.slice(i, j).map((l) => ATTR.exec(l.text)![1].length));
        for (let k = i; k < j; k++) {
            const mm = ATTR.exec(out[k].text)!;
            out[k].text = `${mm[1].padEnd(w)} = ${mm[2]}`;
        }
        i = j;
    }
    return out.map((l) => (l.raw ? l.text : l.text ? " ".repeat(l.indent) + l.text : "")).join("\n") + "\n";
}

export const isFormatted = (src: string) => formatHcl(src) === (src.endsWith("\n") ? src : src + "\n");

/** Names of .tf and .tfvars files in the folder (or below it with recursive) whose text is not in canonical form. */
export function unformatted(files: Record<string, string>, opts: { recursive?: boolean; only?: string } = {}): string[] {
    return Object.keys(files)
        .filter((f) => (f.endsWith(".tf") || f.endsWith(".tfvars")) && (opts.only ? f === opts.only : opts.recursive || !f.includes("/")))
        .sort()
        .filter((f) => !isFormatted(files[f]));
}
