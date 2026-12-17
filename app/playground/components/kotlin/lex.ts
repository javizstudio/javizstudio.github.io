// Kotlin Quest: the lexer. Turns source text into tokens. Newlines are not tokens; each token remembers if a newline came before it.
import { KError } from "../../exposed-quest/kotlin-parse";

export type StrPart = { s: string } | { code: string; line: number };
export type Tok = {
    t: "id" | "num" | "str" | "chr" | "op" | "eof";
    v: string;
    line: number;
    nl: boolean;
    sp: boolean;
    parts?: StrPart[];
    kind?: "int" | "long" | "dbl";
    num?: number | bigint;
};

const OPS = ["===", "!==", "..<", "?.", "?:", "!!", "::", "..", "->", "==", "!=", "<=", ">=", "&&", "||", "++", "--", "+=", "-=", "*=", "/=", "%=", "<", ">", "=", "+", "-", "*", "/", "%", "!", "?", ":", ";", ",", ".", "(", ")", "{", "}", "[", "]", "@"];
const isIdStart = (c: string) => /[A-Za-z_\u00C0-\uFFFF]/.test(c);
const isIdPart = (c: string) => /[A-Za-z0-9_\u00C0-\uFFFF]/.test(c);
const isDigit = (c: string) => c >= "0" && c <= "9";

function escape(src: string, i: number, line: number): [string, number] {
    const c = src[i + 1];
    const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", "\\": "\\", '"': '"', "'": "'", $: "$" };
    if (c in map) return [map[c], i + 2];
    if (c === "u") {
        const h = src.slice(i + 2, i + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(h)) throw new KError("syntax", "Illegal escape: \\u must be followed by 4 hex digits", line);
        return [String.fromCharCode(parseInt(h, 16)), i + 6];
    }
    throw new KError("syntax", `Illegal escape: '\\${c ?? ""}'`, line);
}

/** Read the inside of a string with $name and ${expr} templates. Returns the parts and the index after the closing quote. */
function readString(src: string, start: number, line: number, raw: boolean): { parts: StrPart[]; end: number; line: number } {
    const parts: StrPart[] = [];
    let buf = "";
    let i = start;
    const flush = () => {
        if (buf) parts.push({ s: buf });
        buf = "";
    };
    for (;;) {
        if (i >= src.length) throw new KError("syntax", "Unclosed string literal", line);
        const c = src[i];
        if (raw) {
            if (src.startsWith('"""', i)) {
                i += 3;
                while (src[i] === '"') {
                    buf += '"';
                    i++;
                }
                break;
            }
        } else if (c === '"') {
            i++;
            break;
        } else if (c === "\n") throw new KError("syntax", "Unclosed string literal", line);
        if (c === "\n") line++;
        if (c === "\\" && !raw) {
            const [s, n] = escape(src, i, line);
            buf += s;
            i = n;
        } else if (c === "$" && src[i + 1] === "{") {
            let depth = 1;
            let j = i + 2;
            const startLine = line;
            while (j < src.length && depth > 0) {
                const d = src[j];
                if (d === '"') {
                    const inner = readString(src, j + 1, line, false);
                    j = inner.end;
                    continue;
                }
                if (d === "{") depth++;
                if (d === "}") depth--;
                if (d === "\n") line++;
                j++;
            }
            if (depth > 0) throw new KError("syntax", "Unclosed ${ in a string template", startLine);
            flush();
            parts.push({ code: src.slice(i + 2, j - 1), line: startLine });
            i = j;
        } else if (c === "$" && isIdStart(src[i + 1] ?? "")) {
            let j = i + 1;
            while (j < src.length && isIdPart(src[j])) j++;
            flush();
            parts.push({ code: src.slice(i + 1, j), line });
            i = j;
        } else {
            buf += c;
            i++;
        }
    }
    flush();
    return { parts, end: i, line };
}

export function lex(src: string, firstLine = 1): Tok[] {
    const toks: Tok[] = [];
    let i = 0;
    let line = firstLine;
    let nl = false;
    let sp = false;
    const push = (t: Tok) => {
        toks.push(t);
        nl = false;
        sp = false;
    };
    while (i < src.length) {
        const c = src[i];
        if (c === "\n") {
            line++;
            nl = true;
            sp = true;
            i++;
        } else if (c === " " || c === "\t" || c === "\r") {
            sp = true;
            i++;
        } else if (c === "/" && src[i + 1] === "/") {
            while (i < src.length && src[i] !== "\n") i++;
        } else if (c === "/" && src[i + 1] === "*") {
            let depth = 1;
            i += 2;
            while (i < src.length && depth > 0) {
                if (src.startsWith("/*", i)) {
                    depth++;
                    i += 2;
                } else if (src.startsWith("*/", i)) {
                    depth--;
                    i += 2;
                } else {
                    if (src[i] === "\n") {
                        line++;
                        nl = true;
                    }
                    i++;
                }
            }
            sp = true;
        } else if (isDigit(c)) {
            let j = i;
            let text: string;
            if (c === "0" && (src[i + 1] === "x" || src[i + 1] === "X")) {
                j = i + 2;
                while (/[0-9a-fA-F_]/.test(src[j] ?? "")) j++;
                text = src.slice(i, j).replace(/_/g, "");
            } else if (c === "0" && (src[i + 1] === "b" || src[i + 1] === "B")) {
                j = i + 2;
                while (/[01_]/.test(src[j] ?? "")) j++;
                text = src.slice(i, j).replace(/_/g, "");
            } else {
                while (isDigit(src[j] ?? "") || src[j] === "_") j++;
                let dbl = false;
                if (src[j] === "." && isDigit(src[j + 1] ?? "")) {
                    dbl = true;
                    j++;
                    while (isDigit(src[j] ?? "") || src[j] === "_") j++;
                }
                if ((src[j] === "e" || src[j] === "E") && (isDigit(src[j + 1] ?? "") || ((src[j + 1] === "-" || src[j + 1] === "+") && isDigit(src[j + 2] ?? "")))) {
                    dbl = true;
                    j += 2;
                    while (isDigit(src[j] ?? "")) j++;
                }
                text = src.slice(i, j).replace(/_/g, "");
                if (src[j] === "f" || src[j] === "F") throw new KError("unsupported", "Float (like 1.5f) is not part of this game. Use Double: 1.5", line);
                if (dbl) {
                    push({ t: "num", v: text, line, nl, sp, kind: "dbl", num: Number(text) });
                    i = j;
                    continue;
                }
            }
            if (src[j] === "L") {
                j++;
                push({ t: "num", v: text, line, nl, sp, kind: "long", num: BigInt(text) });
            } else {
                const n = Number(text);
                if (n > 2147483647) {
                    push({ t: "num", v: text, line, nl, sp, kind: "long", num: BigInt(text) });
                } else push({ t: "num", v: text, line, nl, sp, kind: "int", num: n });
            }
            i = j;
        } else if (isIdStart(c)) {
            let j = i;
            while (j < src.length && isIdPart(src[j])) j++;
            push({ t: "id", v: src.slice(i, j), line, nl, sp });
            i = j;
        } else if (c === "`") {
            const j = src.indexOf("`", i + 1);
            if (j < 0) throw new KError("syntax", "Unclosed backtick name", line);
            push({ t: "id", v: "`" + src.slice(i + 1, j), line, nl, sp });
            i = j + 1;
        } else if (src.startsWith('"""', i)) {
            const startLine = line;
            const r = readString(src, i + 3, line, true);
            push({ t: "str", v: "", line: startLine, nl, sp, parts: r.parts });
            line = r.line;
            i = r.end;
        } else if (c === '"') {
            const r = readString(src, i + 1, line, false);
            push({ t: "str", v: "", line, nl, sp, parts: r.parts });
            line = r.line;
            i = r.end;
        } else if (c === "'") {
            let ch: string;
            let j: number;
            if (src[i + 1] === "\\") [ch, j] = escape(src, i + 1, line);
            else {
                ch = src[i + 1];
                j = i + 2;
            }
            if (src[j] !== "'" || ch === undefined) throw new KError("syntax", "Incorrect character literal. A Char holds exactly one character, like 'a'. Use double quotes for text.", line);
            push({ t: "chr", v: ch, line, nl, sp });
            i = j + 1;
        } else {
            const op = OPS.find((o) => src.startsWith(o, i));
            if (!op) throw new KError("syntax", `Illegal character: '${c}'`, line);
            push({ t: "op", v: op, line, nl, sp });
            i += op.length;
        }
    }
    toks.push({ t: "eof", v: "", line, nl: true, sp: true });
    return toks;
}
