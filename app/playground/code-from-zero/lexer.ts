// Turns program text into tokens. Written by hand, no eval and no Function.

import { NOT_IN_COURSE, unsupportedWord, ZeroError } from "./errors";

export type Token = {
    t: "num" | "str" | "tpl" | "id" | "kw" | "op" | "eof";
    v: string;
    num?: number;
    /** For template text: the pieces, strings and source of ${...} parts */
    parts?: { text?: string; src?: string; line?: number }[];
    line: number;
    /** There was a line break before this token */
    nl: boolean;
};

const KEYWORDS = new Set(["let", "const", "var", "function", "return", "if", "else", "for", "while", "break", "continue", "typeof", "true", "false", "null", "of", "in"]);
const OPS3 = ["===", "!==", "**=", "...", "&&=", "||=", "??="];
const OPS2 = ["=>", "==", "!=", "<=", ">=", "&&", "||", "??", "++", "--", "+=", "-=", "*=", "/=", "%=", "**", "?."];
const OPS1 = "+-*/%=<>!?:;,.(){}[]";

const isDigit = (c: string) => c >= "0" && c <= "9";
const isIdStart = (c: string) => /[\p{L}_$]/u.test(c);
const isIdPart = (c: string) => /[\p{L}\p{N}_$]/u.test(c);

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", "0": "\0", b: "\b" };

export function tokenize(src: string, firstLine = 1): Token[] {
    const out: Token[] = [];
    let i = 0;
    let line = firstLine;
    let nl = false;
    const n = src.length;
    const push = (tok: Omit<Token, "nl">) => {
        out.push({ ...tok, nl });
        nl = false;
    };
    while (i < n) {
        const c = src[i];
        if (c === "\n") {
            line++;
            nl = true;
            i++;
        } else if (c === " " || c === "\t" || c === "\r" || c === "\u00a0") {
            i++;
        } else if (c === "/" && src[i + 1] === "/") {
            while (i < n && src[i] !== "\n") i++;
        } else if (c === "/" && src[i + 1] === "*") {
            const start = line;
            i += 2;
            while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
                if (src[i] === "\n") {
                    line++;
                    nl = true;
                }
                i++;
            }
            if (i >= n) throw new ZeroError("syntax", start, "A comment that starts with /* is never closed.", "A comment that starts with /* must end with */. Everything after it is treated as part of the comment.");
            i += 2;
        } else if (c === "“" || c === "”" || c === "‘" || c === "’") {
            throw new ZeroError(
                "curly-quote",
                line,
                `Line ${line} has a curly quote (${c}). Code needs plain, straight quotes: " or '.`,
                "Word processors and phones turn quotes into curly ones. The computer sees them as strange symbols. Type the straight quote from your keyboard instead.",
            );
        } else if (c === '"' || c === "'") {
            const start = line;
            let s = "";
            i++;
            for (;;) {
                if (i >= n || src[i] === "\n") {
                    throw new ZeroError(
                        "missing-quote",
                        start,
                        `The text on line ${start} starts with ${c} but the closing ${c} is missing.`,
                        `Text must sit between two matching quotes, like ${c}hello${c}. Put the missing ${c} at the end of the text.`,
                    );
                }
                const d = src[i];
                if (d === c) {
                    i++;
                    break;
                }
                if (d === "\\") {
                    const e = src[i + 1] ?? "";
                    s += Object.prototype.hasOwnProperty.call(ESCAPES, e) ? ESCAPES[e] : e;
                    i += 2;
                } else {
                    s += d;
                    i++;
                }
            }
            push({ t: "str", v: s, line: start });
        } else if (c === "`") {
            const start = line;
            const parts: NonNullable<Token["parts"]> = [];
            let s = "";
            i++;
            for (;;) {
                if (i >= n) throw new ZeroError("missing-quote", start, `The template text on line ${start} starts with a backtick (\`) but never ends.`, "Text between backticks must end with another backtick.");
                const d = src[i];
                if (d === "`") {
                    i++;
                    break;
                }
                if (d === "\\") {
                    const e = src[i + 1] ?? "";
                    s += Object.prototype.hasOwnProperty.call(ESCAPES, e) ? ESCAPES[e] : e;
                    if (e === "\n") line++;
                    i += 2;
                } else if (d === "$" && src[i + 1] === "{") {
                    if (s) parts.push({ text: s });
                    s = "";
                    i += 2;
                    const exprLine = line;
                    let depth = 1;
                    const from = i;
                    while (i < n && depth > 0) {
                        const e = src[i];
                        if (e === "{") depth++;
                        else if (e === "}") depth--;
                        else if (e === '"' || e === "'" || e === "`") {
                            const q = e;
                            i++;
                            while (i < n && src[i] !== q) {
                                if (src[i] === "\\") i++;
                                i++;
                            }
                        } else if (e === "\n") line++;
                        i++;
                    }
                    if (depth > 0) throw new ZeroError("syntax", exprLine, "A ${ in your text is never closed with }.", "Inside backtick text, ${ must be closed by a } after the value you want to insert.");
                    parts.push({ src: src.slice(from, i - 1), line: exprLine });
                } else {
                    if (d === "\n") line++;
                    s += d;
                    i++;
                }
            }
            if (s || parts.length === 0) parts.push({ text: s });
            push({ t: "tpl", v: "`", parts, line: start });
        } else if (isDigit(c) || (c === "." && isDigit(src[i + 1] ?? ""))) {
            let j = i;
            while (j < n && isDigit(src[j])) j++;
            if (src[j] === "." && isDigit(src[j + 1] ?? "")) {
                j++;
                while (j < n && isDigit(src[j])) j++;
            } else if (src[j] === "." && !isIdStart(src[j + 1] ?? "") && src[j + 1] !== ".") {
                j++;
            }
            if ((src[j] === "e" || src[j] === "E") && (isDigit(src[j + 1] ?? "") || ((src[j + 1] === "+" || src[j + 1] === "-") && isDigit(src[j + 2] ?? "")))) {
                j += 2;
                while (j < n && isDigit(src[j])) j++;
            }
            if (j < n && isIdStart(src[j])) {
                throw new ZeroError("syntax", line, `"${src.slice(i, j + 1)}" is not a valid number or name on line ${line}.`, "Names cannot start with a digit. If you meant a number, remove the letters. If you meant text, put quotes around it.");
            }
            const text = src.slice(i, j);
            push({ t: "num", v: text, num: Number(text), line });
            i = j;
        } else if (isIdStart(c)) {
            let j = i + 1;
            while (j < n && isIdPart(src[j])) j++;
            const w = src.slice(i, j);
            const bad = unsupportedWord(w);
            if (bad) throw NOT_IN_COURSE(w, line);
            push({ t: KEYWORDS.has(w) ? "kw" : "id", v: w, line });
            i = j;
        } else {
            const three = src.slice(i, i + 3);
            const two = src.slice(i, i + 2);
            if (OPS3.includes(three)) {
                push({ t: "op", v: three, line });
                i += 3;
            } else if (OPS2.includes(two)) {
                push({ t: "op", v: two, line });
                i += 2;
            } else if (OPS1.includes(c)) {
                push({ t: "op", v: c, line });
                i++;
            } else {
                throw new ZeroError("bad-character", line, `I do not understand the character "${c}" on line ${line}.`, "Code only uses letters, numbers, quotes, brackets and a few symbols like + - * / = < >. Check for a stray or mistyped symbol.");
            }
        }
    }
    out.push({ t: "eof", v: "", line, nl: true });
    return out;
}
