// A small JavaScript/TypeScript tokenizer. It only needs to be good enough for the type stripper:
// it keeps every token's position, knows about line breaks, strings, templates and regular expressions,
// and never merges ">" characters (so Map<string, Array<number>> is easy to read).

export class StripError extends Error {
    line: number;
    constructor(message: string, line: number) {
        super(`Line ${line}: ${message}`);
        this.name = "StripError";
        this.line = line;
    }
}

export type Tok = {
    k: "id" | "num" | "str" | "tpl" | "re" | "p";
    v: string;
    s: number;
    e: number;
    /** A line break sits between the previous token and this one */
    nl: boolean;
    /** For template literals: the ranges of the ${ } expressions */
    parts?: Array<[number, number]>;
};

/** Words after which a "/" starts a regular expression and a "!" is a prefix, not a postfix */
export const NON_ENDER = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await", "extends", "const", "let", "var", "function", "class", "if", "for", "while", "switch", "import", "export", "default", "with", "catch", "try", "finally", "break", "continue", "as", "satisfies"]);

const PUNCT = ["...", "===", "!==", "**=", "<<=", "&&=", "||=", "??=", "=>", "==", "!=", "<=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "**", "<<"];
const ID_START = /[A-Za-z_$\u0080-\uffff]/;
const ID_PART = /[\w$\u0080-\uffff]/;

export function lineOf(src: string, pos: number): number {
    let n = 1;
    for (let i = 0; i < pos && i < src.length; i++) if (src[i] === "\n") n++;
    return n;
}

function regexAllowed(prev: Tok | undefined): boolean {
    if (!prev) return true;
    if (prev.k === "num" || prev.k === "str" || prev.k === "tpl" || prev.k === "re") return false;
    if (prev.k === "id") return NON_ENDER.has(prev.v);
    return !(prev.v === ")" || prev.v === "]" || prev.v === "}");
}

type Lexed = { toks: Tok[]; end: number };

function lex(src: string, start: number, inTemplate: boolean): Lexed {
    const toks: Tok[] = [];
    let i = start;
    let depth = 0;
    let nl = false;
    const n = src.length;
    const fail = (msg: string, at: number): never => {
        throw new StripError(msg, lineOf(src, at));
    };
    while (i < n) {
        const c = src[i];
        if (c === "\n" || c === "\r" || c === "\u2028" || c === "\u2029") {
            nl = true;
            i++;
            continue;
        }
        if (c === " " || c === "\t" || c === "\f" || c === "\v" || c === "\u00a0" || c === "\ufeff") {
            i++;
            continue;
        }
        if (c === "/" && src[i + 1] === "/") {
            while (i < n && src[i] !== "\n") i++;
            continue;
        }
        if (c === "/" && src[i + 1] === "*") {
            const j = src.indexOf("*/", i + 2);
            if (j < 0) fail("This comment never ends", i);
            if (src.slice(i, j).includes("\n")) nl = true;
            i = j + 2;
            continue;
        }
        const s = i;
        const push = (k: Tok["k"], e: number, extra?: Partial<Tok>) => {
            toks.push({ k, v: src.slice(s, e), s, e, nl, ...extra });
            nl = false;
            i = e;
        };
        if (ID_START.test(c) || (c === "#" && ID_START.test(src[i + 1] ?? ""))) {
            let j = i + 1;
            while (j < n && ID_PART.test(src[j])) j++;
            push("id", j);
        } else if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
            const m = /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(\d[\d_]*)?\.?\d[\d_]*([eE][+-]?\d+)?|\d[\d_]*\.?)n?/.exec(src.slice(i, i + 80));
            push("num", i + (m ? m[0].length : 1));
        } else if (c === '"' || c === "'") {
            let j = i + 1;
            while (j < n && src[j] !== c) {
                if (src[j] === "\\") j++;
                if (src[j] === "\n") fail("This string is not closed", i);
                j++;
            }
            if (j >= n) fail("This string is not closed", i);
            push("str", j + 1);
        } else if (c === "`") {
            let j = i + 1;
            const parts: Array<[number, number]> = [];
            while (j < n && src[j] !== "`") {
                if (src[j] === "\\") j += 2;
                else if (src[j] === "$" && src[j + 1] === "{") {
                    const inner = lex(src, j + 2, true);
                    parts.push([j + 2, inner.end]);
                    j = inner.end + 1;
                } else j++;
            }
            if (j >= n) fail("This template string is not closed", i);
            push("tpl", j + 1, { parts });
        } else if (c === "/" && regexAllowed(toks[toks.length - 1])) {
            let j = i + 1;
            let inClass = false;
            while (j < n && (src[j] !== "/" || inClass)) {
                if (src[j] === "\\") j++;
                else if (src[j] === "[") inClass = true;
                else if (src[j] === "]") inClass = false;
                else if (src[j] === "\n") fail("This regular expression is not closed", i);
                j++;
            }
            j++;
            while (j < n && /[a-z]/.test(src[j])) j++;
            push("re", j);
        } else {
            if (c === "@") fail("Decorators (@) are not supported in this lab", i);
            let len = 1;
            for (const p of PUNCT) {
                if (src.startsWith(p, i)) {
                    if (p === "?." && /[0-9]/.test(src[i + 2] ?? "")) continue;
                    len = p.length;
                    break;
                }
            }
            if (inTemplate) {
                if (c === "{") depth++;
                else if (c === "}") {
                    if (depth === 0) return { toks, end: i };
                    depth--;
                }
            }
            push("p", i + len);
        }
    }
    if (inTemplate) fail("A ${ in a template string is never closed", start);
    return { toks, end: n };
}

export function tokenize(src: string): Tok[] {
    return lex(src, 0, false).toks;
}
