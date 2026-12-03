// A small YAML reader/writer for the subset Kubernetes manifests use:
// block maps and lists, scalars, quoted strings, flow [a, b] / {a: b}, "|" and ">" block text,
// comments and "---" multi-document files. No anchors, tags or complex keys. Runs offline.

export class YamlError extends Error {}

type Line = { indent: number; text: string; raw: string; no: number };

function stripComment(s: string): string {
    let q = "";
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (q) {
            if (ch === "\\" && q === '"') i++;
            else if (ch === q) q = "";
        } else if (ch === '"' || ch === "'") {
            if (i === 0 || /[\s:[{,-]/.test(s[i - 1])) q = ch;
        } else if (ch === "#" && (i === 0 || /\s/.test(s[i - 1]))) {
            return s.slice(0, i);
        }
    }
    return s;
}

function scalar(raw: string): unknown {
    const s = raw.trim();
    if (s === "" || s === "~" || s === "null") return null;
    if (s === "true") return true;
    if (s === "false") return false;
    if (/^-?\d+$/.test(s)) return Number(s);
    if (/^-?\d*\.\d+$/.test(s)) return Number(s);
    if (s[0] === '"') {
        try {
            return JSON.parse(s);
        } catch {
            throw new YamlError(`invalid quoted string: ${s}`);
        }
    }
    if (s[0] === "'") return s.slice(1, -1).replace(/''/g, "'");
    if (s[0] === "[" || s[0] === "{") return flow(s);
    return s;
}

function flow(src: string): unknown {
    let i = 0;
    const ws = () => {
        while (i < src.length && /\s/.test(src[i])) i++;
    };
    const value = (): unknown => {
        ws();
        if (src[i] === "[") {
            i++;
            const arr: unknown[] = [];
            ws();
            while (src[i] !== "]") {
                if (i >= src.length) throw new YamlError("unterminated [ in flow list");
                arr.push(value());
                ws();
                if (src[i] === ",") i++;
                ws();
            }
            i++;
            return arr;
        }
        if (src[i] === "{") {
            i++;
            const obj: Record<string, unknown> = {};
            ws();
            while (src[i] !== "}") {
                if (i >= src.length) throw new YamlError("unterminated { in flow map");
                const k = String(token(":,}"));
                ws();
                if (src[i] === ":") {
                    i++;
                    obj[k] = value();
                } else obj[k] = null;
                ws();
                if (src[i] === ",") i++;
                ws();
            }
            i++;
            return obj;
        }
        return token(",]}");
    };
    const token = (stops: string): unknown => {
        ws();
        if (src[i] === '"' || src[i] === "'") {
            const q = src[i];
            let j = i + 1;
            while (j < src.length && (src[j] !== q || (q === '"' && src[j - 1] === "\\"))) j++;
            const t = src.slice(i, j + 1);
            i = j + 1;
            return scalar(t);
        }
        let j = i;
        while (j < src.length && !stops.includes(src[j])) j++;
        const t = src.slice(i, j);
        i = j;
        return scalar(t);
    };
    return value();
}

/** Split "key: value" at the first colon that ends a key. Returns null when the line is not a map entry. */
function splitKey(text: string): [string, string] | null {
    let q = "";
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (q) {
            if (ch === q) q = "";
        } else if (ch === '"' || ch === "'") {
            if (i === 0) q = ch;
        } else if (ch === ":" && (i === text.length - 1 || text[i + 1] === " ")) {
            let key = text.slice(0, i).trim();
            if (/^(".*"|'.*')$/.test(key)) key = key.slice(1, -1);
            return [key, text.slice(i + 1).trim()];
        }
    }
    return null;
}

function parseDoc(rawLines: string[]): unknown {
    const lines: Line[] = [];
    rawLines.forEach((raw, no) => {
        const t = stripComment(raw).replace(/\s+$/, "");
        if (t.trim() === "") lines.push({ indent: -1, text: "", raw, no: no + 1 });
        else lines.push({ indent: t.length - t.trimStart().length, text: t.trim(), raw, no: no + 1 });
    });
    let i = 0;
    const skipBlank = () => {
        while (i < lines.length && lines[i].indent === -1) i++;
    };

    function block(indent: number): unknown {
        skipBlank();
        if (i >= lines.length) return null;
        const l = lines[i];
        if (l.indent < indent) return null;
        if (l.text === "-" || l.text.startsWith("- ")) return list(l.indent);
        if (splitKey(l.text)) return map(l.indent);
        i++;
        return scalar(l.text);
    }

    function blockScalar(style: string, parentIndent: number): string {
        const out: string[] = [];
        let base = -1;
        while (i < lines.length) {
            const l = lines[i];
            if (l.indent === -1) {
                out.push("");
                i++;
                continue;
            }
            const raw = l.raw;
            const ind = raw.length - raw.trimStart().length;
            if (ind <= parentIndent) break;
            if (base < 0) base = ind;
            out.push(raw.slice(base));
            i++;
        }
        while (out.length && out[out.length - 1] === "") out.pop();
        const text = style.startsWith("|") ? out.join("\n") : out.join(" ").replace(/ {2,}/g, " ");
        return style.endsWith("-") ? text : text + "\n";
    }

    function map(indent: number): Record<string, unknown> {
        const obj: Record<string, unknown> = {};
        for (;;) {
            skipBlank();
            if (i >= lines.length) break;
            const l = lines[i];
            if (l.indent < indent) break;
            if (l.indent > indent) throw new YamlError(`line ${l.no}: unexpected indentation`);
            if (l.text.startsWith("- ")) break;
            const kv = splitKey(l.text);
            if (!kv) throw new YamlError(`line ${l.no}: could not find expected ':'`);
            const [key, rest] = kv;
            if (key in obj) throw new YamlError(`line ${l.no}: duplicate key "${key}"`);
            i++;
            if (rest === "") {
                skipBlank();
                const n = lines[i];
                if (n && (n.indent > indent || (n.indent === indent && n.text.startsWith("- ")))) {
                    obj[key] = block(n.indent);
                } else obj[key] = null;
            } else if (/^[|>][+-]?$/.test(rest)) {
                obj[key] = blockScalar(rest, indent);
            } else {
                obj[key] = scalar(rest);
            }
        }
        return obj;
    }

    function list(indent: number): unknown[] {
        const arr: unknown[] = [];
        for (;;) {
            skipBlank();
            if (i >= lines.length) break;
            const l = lines[i];
            if (l.indent !== indent || !(l.text === "-" || l.text.startsWith("- "))) break;
            const rest = l.text === "-" ? "" : l.text.slice(2).trim();
            if (rest === "") {
                i++;
                skipBlank();
                const n = lines[i];
                arr.push(n && n.indent > indent ? block(n.indent) : null);
            } else if (/^[|>][+-]?$/.test(rest)) {
                i++;
                arr.push(blockScalar(rest, indent));
            } else if (splitKey(rest) && !/^["'[{]/.test(rest)) {
                // "- key: value" starts an inline map whose keys line up after the dash
                const inner = indent + (l.text.length - rest.length);
                lines[i] = { ...l, indent: inner, text: rest };
                arr.push(map(inner));
            } else {
                i++;
                arr.push(scalar(rest));
            }
        }
        return arr;
    }

    const v = block(0);
    skipBlank();
    if (i < lines.length) throw new YamlError(`line ${lines[i].no}: unexpected content "${lines[i].text}"`);
    return v;
}

/** Parse every document in a YAML string. Empty documents are dropped. */
export function parseAll(text: string): unknown[] {
    const docs: string[][] = [[]];
    for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
        if (/^---\s*(#.*)?$/.test(line)) docs.push([]);
        else if (/^\.\.\.\s*$/.test(line)) continue;
        else docs[docs.length - 1].push(line);
    }
    return docs.filter((d) => d.some((l) => stripComment(l).trim() !== "")).map(parseDoc);
}

export function parse(text: string): unknown {
    return parseAll(text)[0] ?? null;
}

// ---------- writer ----------
const needsQuote = (s: string) =>
    s === "" ||
    /^(true|false|null|~|yes|no|on|off)$/i.test(s) ||
    /^-?\d+(\.\d+)?$/.test(s) ||
    /^[\s\-?:,[\]{}#&*!|>'"%@`]/.test(s) ||
    /:\s|\s#|:$|\s$/.test(s);

function str(s: string): string {
    return needsQuote(s) ? JSON.stringify(s) : s;
}

function emit(v: unknown, indent: number, out: string[], inList = false): void {
    const pad = " ".repeat(indent);
    if (Array.isArray(v)) {
        if (v.length === 0) return void out.push(pad + "[]");
        for (const item of v) {
            if (item !== null && typeof item === "object" && !Array.isArray(item) && Object.keys(item).length) {
                const sub: string[] = [];
                emit(item, indent + 2, sub, true);
                sub[0] = pad + "- " + sub[0].trimStart();
                out.push(...sub);
            } else {
                const sub: string[] = [];
                emit(item, indent + 2, sub, true);
                out.push(pad + "- " + sub[0].trimStart(), ...sub.slice(1));
            }
        }
        return;
    }
    if (v !== null && typeof v === "object") {
        const keys = Object.keys(v as object)
            .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
            .sort();
        if (keys.length === 0) return void out.push(pad + "{}");
        for (const k of keys) {
            const val = (v as Record<string, unknown>)[k];
            const key = str(k);
            if (Array.isArray(val) && val.length) {
                out.push(`${pad}${key}:`);
                // kubectl style: list dashes sit at the same indent as their key
                const sub: string[] = [];
                emit(val, indent, sub);
                out.push(...sub);
            } else if (val !== null && typeof val === "object" && Object.keys(val).length) {
                out.push(`${pad}${key}:`);
                emit(val, indent + 2, out);
            } else if (typeof val === "string" && val.includes("\n")) {
                out.push(`${pad}${key}: |${val.endsWith("\n") ? "" : "-"}`);
                for (const l of val.replace(/\n$/, "").split("\n")) out.push(l === "" ? "" : `${pad}  ${l}`);
            } else {
                out.push(`${pad}${key}: ${inline(val)}`);
            }
        }
        return;
    }
    out.push(pad + inline(v));
    void inList;
}

function inline(v: unknown): string {
    if (v === null || v === undefined) return "null";
    if (Array.isArray(v)) return "[]";
    if (typeof v === "object") return "{}";
    if (typeof v === "string") return str(v);
    return String(v);
}

export function stringify(v: unknown): string {
    const out: string[] = [];
    emit(v, 0, out);
    return out.join("\n") + "\n";
}
