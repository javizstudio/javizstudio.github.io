// A small HCL parser for the part of the Terraform language this game teaches (no React here).
// Supported: blocks, attributes, strings with ${} interpolation, heredocs, numbers, bools, null, lists, maps,
// references, function calls, operators, conditionals, for expressions and splats.

export class HclError extends Error {
    constructor(
        public file: string,
        public line: number,
        public summary: string,
        public detail: string,
    ) {
        super(`${file}:${line}: ${summary}`);
    }
}

export type Expr =
    | { k: "lit"; v: unknown; line: number }
    | { k: "tmpl"; parts: (string | Expr)[]; line: number }
    | { k: "id"; name: string; line: number }
    | { k: "get"; base: Expr; attr?: string; idx?: Expr; splat?: boolean; line: number }
    | { k: "call"; name: string; args: Expr[]; line: number }
    | { k: "bin"; op: string; l: Expr; r: Expr; line: number }
    | { k: "un"; op: string; e: Expr; line: number }
    | { k: "cond"; c: Expr; t: Expr; f: Expr; line: number }
    | { k: "list"; items: Expr[]; line: number }
    | { k: "obj"; items: { key: Expr; val: Expr }[]; line: number }
    | { k: "for"; keyVar?: string; valVar: string; coll: Expr; keyExpr?: Expr; valExpr: Expr; cond?: Expr; isObj: boolean; line: number };

export type Attr = { name: string; expr: Expr; line: number };
export type Block = { type: string; labels: string[]; body: Body; line: number; file: string };
export type Body = { attrs: Attr[]; blocks: Block[] };

type Part = string | { src: string; line: number };
type Tok = { t: "id" | "num" | "str" | "op" | "nl" | "eof"; v: string; line: number; parts?: Part[] };

const OPS3 = ["..."];
const OPS2 = ["==", "!=", "<=", ">=", "&&", "||", "=>"];
const OPS1 = "{}[]().,:=?+-*/%<>!";

function lex(src: string, file: string, baseLine = 1): Tok[] {
    const toks: Tok[] = [];
    let i = 0;
    let line = baseLine;
    const n = src.length;
    const fail = (summary: string, detail: string, at = line): never => {
        throw new HclError(file, at, summary, detail);
    };
    // Read the inside of a quoted string or heredoc body into text and ${} parts.
    const template = (text: string, startLine: number, quoted: boolean): Part[] => {
        const parts: Part[] = [];
        let cur = "";
        let ln = startLine;
        for (let j = 0; j < text.length; j++) {
            const c = text[j];
            if (c === "\n") ln++;
            if (quoted && c === "\\") {
                const d = text[++j];
                if (d === "n") cur += "\n";
                else if (d === "t") cur += "\t";
                else if (d === "r") cur += "\r";
                else if (d === '"' || d === "\\") cur += d;
                else if (d === "u") {
                    cur += String.fromCharCode(parseInt(text.slice(j + 1, j + 5), 16));
                    j += 4;
                } else fail("Invalid escape sequence", "The symbol after the backslash is not a valid escape. Valid escapes are \\n, \\r, \\t, \\\", \\\\, \\uNNNN.", ln);
            } else if (c === "$" && text[j + 1] === "$" && text[j + 2] === "{") {
                cur += "${";
                j += 2;
            } else if (c === "$" && text[j + 1] === "{") {
                let depth = 1;
                let k = j + 2;
                let inStr = false;
                while (k < text.length && depth > 0) {
                    const d = text[k];
                    if (inStr) {
                        if (d === "\\") k++;
                        else if (d === '"') inStr = false;
                    } else if (d === '"') inStr = true;
                    else if (d === "{") depth++;
                    else if (d === "}") depth--;
                    k++;
                }
                if (depth > 0) fail("Unclosed template interpolation sequence", "There is no closing brace for this interpolation sequence before the end of the quoted template.", ln);
                if (cur) parts.push(cur);
                cur = "";
                parts.push({ src: text.slice(j + 2, k - 1), line: ln });
                j = k - 1;
            } else cur += c;
        }
        if (cur || parts.length === 0) parts.push(cur);
        return parts;
    };

    while (i < n) {
        const c = src[i];
        if (c === " " || c === "\t" || c === "\r") {
            i++;
        } else if (c === "\n") {
            toks.push({ t: "nl", v: "\n", line });
            line++;
            i++;
        } else if (c === "#" || (c === "/" && src[i + 1] === "/")) {
            while (i < n && src[i] !== "\n") i++;
        } else if (c === "/" && src[i + 1] === "*") {
            const end = src.indexOf("*/", i + 2);
            if (end < 0) fail("Unterminated multi-line comment", "Expected a closing marker for the multi-line comment.");
            for (const ch of src.slice(i, end)) if (ch === "\n") line++;
            i = end + 2;
        } else if (c === '"') {
            const startLine = line;
            let j = i + 1;
            let depth = 0;
            let inner = false;
            while (j < n) {
                const d = src[j];
                if (d === "\n" && depth > 0) fail("Unclosed template interpolation sequence", "There is no closing brace for this interpolation sequence before the end of the quoted template.", startLine);
                if (d === "\n") fail("Invalid multi-line string", 'Quoted strings may not be split over multiple lines. To produce a multi-line string, either use the \\n escape to represent a newline character or use the "heredoc" multi-line template syntax.', startLine);
                if (d === "\\" && depth === 0) j++;
                else if (d === "$" && src[j + 1] === "{" && src[j - 1] !== "$") {
                    depth++;
                    j++;
                } else if (depth > 0 && d === '"') inner = !inner;
                else if (depth > 0 && !inner && d === "{") depth++;
                else if (depth > 0 && !inner && d === "}") depth--;
                else if (depth === 0 && d === '"') break;
                j++;
            }
            if (j >= n) fail("Unterminated template string", "No closing marker was found for the string.", startLine);
            toks.push({ t: "str", v: src.slice(i + 1, j), line: startLine, parts: template(src.slice(i + 1, j), startLine, true) });
            i = j + 1;
        } else if (c === "<" && src[i + 1] === "<" && /^<<-?[A-Za-z_]\w*[ \t\r]*\n/.test(src.slice(i, i + 80))) {
            const m = /^<<(-?)([A-Za-z_]\w*)[ \t\r]*\n/.exec(src.slice(i, i + 80))!;
            const startLine = line;
            const marker = m[2];
            let j = i + m[0].length;
            line++;
            const bodyLines: string[] = [];
            let closed = false;
            while (j <= n) {
                let e = src.indexOf("\n", j);
                if (e < 0) e = n;
                const ln = src.slice(j, e).replace(/\r$/, "");
                if ((m[1] ? ln.trim() : ln) === marker) {
                    closed = true;
                    j = e;
                    break;
                }
                bodyLines.push(ln);
                line++;
                j = e + 1;
                if (e >= n) break;
            }
            if (!closed) fail("Unterminated heredoc", `There is no closing marker "${marker}" for this heredoc.`, startLine);
            let lines = bodyLines;
            if (m[1]) {
                const indents = lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)![0].length);
                const cut = indents.length ? Math.min(...indents) : 0;
                lines = lines.map((l) => l.slice(cut));
            }
            const text = lines.length ? lines.join("\n") + "\n" : "";
            toks.push({ t: "str", v: text, line: startLine, parts: template(text, startLine + 1, false) });
            i = j;
        } else if (/[0-9]/.test(c)) {
            const m = /^[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?/.exec(src.slice(i))!;
            toks.push({ t: "num", v: m[0], line });
            i += m[0].length;
        } else if (/[A-Za-z_]/.test(c)) {
            const m = /^[A-Za-z_][A-Za-z0-9_-]*/.exec(src.slice(i))!;
            toks.push({ t: "id", v: m[0], line });
            i += m[0].length;
        } else if (OPS3.includes(src.slice(i, i + 3))) {
            toks.push({ t: "op", v: src.slice(i, i + 3), line });
            i += 3;
        } else if (OPS2.includes(src.slice(i, i + 2))) {
            toks.push({ t: "op", v: src.slice(i, i + 2), line });
            i += 2;
        } else if (OPS1.includes(c)) {
            toks.push({ t: "op", v: c, line });
            i++;
        } else {
            fail("Invalid character", "This character is not used within the language.");
        }
    }
    toks.push({ t: "eof", v: "", line });
    return toks;
}

const PREC: Record<string, number> = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };

class Parser {
    pos = 0;
    constructor(
        private toks: Tok[],
        private file: string,
    ) {}
    private cur(): Tok {
        return this.toks[this.pos];
    }
    private isOp(v: string) {
        return this.cur().t === "op" && this.cur().v === v;
    }
    private fail(summary: string, detail: string, line = this.cur().line): never {
        throw new HclError(this.file, line, summary, detail);
    }
    private skipNl() {
        while (this.cur().t === "nl") this.pos++;
    }
    private expectOp(v: string, summary: string, detail: string) {
        if (!this.isOp(v)) this.fail(summary, detail);
        this.pos++;
    }

    parseFile(): Body {
        const body = this.parseBody(false, 0);
        return body;
    }

    private parseBody(inBlock: boolean, openLine: number): Body {
        const body: Body = { attrs: [], blocks: [] };
        for (;;) {
            this.skipNl();
            if (this.cur().t === "eof") {
                if (inBlock) this.fail("Unclosed configuration block", "There is no closing brace for this block before the end of the file. This may be caused by incorrect brace nesting elsewhere in this file.", openLine);
                return body;
            }
            if (this.isOp("}")) {
                if (inBlock) return body;
                this.fail("Unbalanced closing brace", "Terraform uses braces to delimit blocks. This closing brace has no matching opening brace.");
            }
            if (this.cur().t !== "id") this.fail("Argument or block definition required", "An argument or block definition is required here.");
            const name = this.cur().v;
            const line = this.cur().line;
            this.pos++;
            if (this.isOp("=")) {
                this.pos++;
                const expr = this.parseExpr();
                if (!["nl", "eof"].includes(this.cur().t)) this.fail("Missing newline after argument", "An argument definition must end with a newline.");
                body.attrs.push({ name, expr, line });
                continue;
            }
            const labels: string[] = [];
            for (;;) {
                const lt = this.toks[this.pos];
                if (lt.t === "str") {
                    if (lt.parts!.length !== 1 || typeof lt.parts![0] !== "string") this.fail("Invalid block label", "Block labels must be plain quoted strings.");
                    labels.push(lt.parts![0] as string);
                } else if (lt.t === "id") labels.push(lt.v);
                else break;
                this.pos++;
            }
            if (!this.isOp("{")) {
                if (labels.length === 0 && this.cur().t !== "op") this.fail("Argument or block definition required", 'An argument or block definition is required here. To set an argument, use the equals sign "=" to introduce the argument value.');
                this.fail("Argument or block definition required", 'An argument or block definition is required here. To set an argument, use the equals sign "=" to introduce the argument value.');
            }
            this.pos++;
            let inner: Body;
            if (this.cur().t === "nl" || this.cur().t === "eof") inner = this.parseBody(true, line);
            else {
                // one-line block: { name = value }
                inner = { attrs: [], blocks: [] };
                if (!this.isOp("}")) {
                    if (this.cur().t !== "id") this.fail("Invalid single-argument block definition", "A single-line block definition can contain only a single argument.");
                    const an = this.cur().v;
                    const al = this.cur().line;
                    this.pos++;
                    this.expectOp("=", "Invalid single-argument block definition", "A single-line block definition can contain only a single argument. If you meant to define an argument, use an equals sign.");
                    inner.attrs.push({ name: an, expr: this.parseExpr(), line: al });
                }
            }
            if (!this.isOp("}")) this.fail("Invalid single-argument block definition", "A single-line block definition must end with a closing brace immediately after its single argument definition.");
            this.pos++;
            if (!["nl", "eof"].includes(this.cur().t)) this.fail("Missing newline after block definition", "A block definition must end with a newline.");
            body.blocks.push({ type: name, labels, body: inner, line, file: this.file });
        }
    }

    parseExpr(): Expr {
        const c = this.parseBin(1);
        if (this.isOp("?")) {
            const line = this.cur().line;
            this.pos++;
            this.skipNl();
            const t = this.parseExpr();
            this.skipNl();
            this.expectOp(":", "Invalid expression", "A conditional expression needs a colon (:) between the true and false results.");
            this.skipNl();
            const f = this.parseExpr();
            return { k: "cond", c, t, f, line };
        }
        return c;
    }

    private parseBin(min: number): Expr {
        let l = this.parseUnary();
        for (;;) {
            const t = this.cur();
            const p = t.t === "op" ? PREC[t.v] : undefined;
            if (p === undefined || p < min) return l;
            this.pos++;
            const r = this.parseBin(p + 1);
            l = { k: "bin", op: t.v, l, r, line: t.line };
        }
    }

    private parseUnary(): Expr {
        if (this.isOp("!") || this.isOp("-")) {
            const t = this.cur();
            this.pos++;
            return { k: "un", op: t.v, e: this.parseUnary(), line: t.line };
        }
        return this.parsePostfix(this.parsePrimary());
    }

    private parsePostfix(base: Expr): Expr {
        for (;;) {
            if (this.isOp(".")) {
                const line = this.cur().line;
                this.pos++;
                if (this.isOp("*")) {
                    this.pos++;
                    base = { k: "get", base, splat: true, line };
                } else if (this.cur().t === "id") {
                    base = { k: "get", base, attr: this.cur().v, line };
                    this.pos++;
                } else if (this.cur().t === "num") {
                    base = { k: "get", base, idx: { k: "lit", v: Number(this.cur().v), line }, line };
                    this.pos++;
                } else this.fail("Invalid attribute name", "An attribute name is required after a dot.");
            } else if (this.isOp("[")) {
                const line = this.cur().line;
                this.pos++;
                this.skipNl();
                if (this.isOp("*")) {
                    this.pos++;
                    this.expectOp("]", "Missing close bracket", "The splat expression needs a closing bracket: [*].");
                    base = { k: "get", base, splat: true, line };
                } else {
                    const idx = this.parseExpr();
                    this.skipNl();
                    this.expectOp("]", "Missing close bracket on index", "The index operator must end with a closing bracket (]).");
                    base = { k: "get", base, idx, line };
                }
            } else return base;
        }
    }

    private parsePrimary(): Expr {
        const t = this.cur();
        if (t.t === "num") {
            this.pos++;
            return { k: "lit", v: Number(t.v), line: t.line };
        }
        if (t.t === "str") {
            this.pos++;
            const parts = t.parts!.map((p) => (typeof p === "string" ? p : parseExprSrc(p.src, this.file, p.line)));
            if (parts.length === 1 && typeof parts[0] === "string") return { k: "lit", v: parts[0], line: t.line };
            return { k: "tmpl", parts, line: t.line };
        }
        if (t.t === "id") {
            this.pos++;
            if (t.v === "true" || t.v === "false") return { k: "lit", v: t.v === "true", line: t.line };
            if (t.v === "null") return { k: "lit", v: null, line: t.line };
            if (this.isOp("(")) {
                this.pos++;
                const args: Expr[] = [];
                this.skipNl();
                while (!this.isOp(")")) {
                    args.push(this.parseExpr());
                    this.skipNl();
                    if (this.isOp(",")) {
                        this.pos++;
                        this.skipNl();
                    } else if (!this.isOp(")")) this.fail("Missing argument separator", "A comma is required to separate each function argument from the next.");
                }
                this.pos++;
                return { k: "call", name: t.v, args, line: t.line };
            }
            return { k: "id", name: t.v, line: t.line };
        }
        if (t.t === "op" && t.v === "(") {
            this.pos++;
            this.skipNl();
            const e = this.parseExpr();
            this.skipNl();
            this.expectOp(")", "Missing closing parenthesis", "A closing parenthesis is needed to match the opening one.");
            return e;
        }
        if (t.t === "op" && t.v === "[") return this.parseList();
        if (t.t === "op" && t.v === "{") return this.parseObj();
        return this.fail("Invalid expression", "Expected the start of an expression, but found an invalid expression token.");
    }

    private parseFor(close: string, isObj: boolean, line: number): Expr {
        this.pos++; // "for"
        const names: string[] = [];
        for (;;) {
            if (this.cur().t !== "id") this.fail("Invalid 'for' expression", "A 'for' expression needs a variable name after 'for'.");
            names.push(this.cur().v);
            this.pos++;
            if (this.isOp(",")) this.pos++;
            else break;
        }
        if (this.cur().t !== "id" || this.cur().v !== "in") this.fail("Invalid 'for' expression", "A 'for' expression needs the keyword 'in' after the variable names.");
        this.pos++;
        const coll = this.parseExpr();
        this.expectOp(":", "Invalid 'for' expression", "A 'for' expression needs a colon (:) after the collection.");
        this.skipNl();
        let keyExpr: Expr | undefined;
        let valExpr = this.parseExpr();
        if (isObj) {
            this.expectOp("=>", "Invalid 'for' expression", "An object 'for' expression needs '=>' between the key and the value.");
            keyExpr = valExpr;
            valExpr = this.parseExpr();
        }
        let cond: Expr | undefined;
        if (this.toks[this.pos].t === "id" && this.toks[this.pos].v === "if") {
            this.pos++;
            cond = this.parseExpr();
        }
        this.skipNl();
        this.expectOp(close, "Invalid 'for' expression", `The 'for' expression must end with ${close}.`);
        const [a, b] = names;
        return { k: "for", keyVar: b ? a : undefined, valVar: b ?? a, coll, keyExpr, valExpr, cond, isObj, line };
    }

    private parseList(): Expr {
        const line = this.cur().line;
        this.pos++;
        this.skipNl();
        if (this.cur().t === "id" && this.cur().v === "for") return this.parseFor("]", false, line);
        const items: Expr[] = [];
        while (!this.isOp("]")) {
            items.push(this.parseExpr());
            this.skipNl();
            if (this.isOp(",")) {
                this.pos++;
                this.skipNl();
            } else if (!this.isOp("]")) this.fail("Missing item separator", "Expected a comma to mark the beginning of the next item.");
        }
        this.pos++;
        return { k: "list", items, line };
    }

    private parseObj(): Expr {
        const line = this.cur().line;
        this.pos++;
        this.skipNl();
        if (this.cur().t === "id" && this.cur().v === "for") return this.parseFor("}", true, line);
        const items: { key: Expr; val: Expr }[] = [];
        while (!this.isOp("}")) {
            let key: Expr;
            if (this.cur().t === "id") {
                key = { k: "lit", v: this.cur().v, line: this.cur().line };
                this.pos++;
            } else if (this.isOp("(")) {
                this.pos++;
                key = this.parseExpr();
                this.expectOp(")", "Missing closing parenthesis", "A closing parenthesis is needed to match the opening one.");
            } else if (this.cur().t === "str" || this.cur().t === "num") key = this.parsePrimary();
            else this.fail("Invalid object key", "An object key must be a name, a quoted string, a number or an expression in parentheses.");
            if (this.isOp("=") || this.isOp(":")) this.pos++;
            else this.fail("Missing key/value separator", "Expected an equals sign (=) to mark the beginning of the value for this key.");
            const val = this.parseExpr();
            items.push({ key, val });
            if (this.isOp(",")) this.pos++;
            else if (this.cur().t !== "nl" && !this.isOp("}")) this.fail("Missing item separator", "Expected a newline or comma to mark the beginning of the next item.");
            this.skipNl();
        }
        this.pos++;
        return { k: "obj", items, line };
    }
}

export function parseExprSrc(src: string, file: string, line: number): Expr {
    const p = new Parser(lex(src, file, line), file);
    const e = p.parseExpr();
    return e;
}

/** Parse a .tf or .tfvars file. Throws HclError with a line number. */
export function parseHcl(src: string, file: string): Body {
    return new Parser(lex(src, file), file).parseFile();
}

// ---------------------------------------------------------------- references (for the dependency graph and validate)

export type Ref = { root: string; path: string[]; line: number };

/** How many attribute steps after the first word belong to the reference (var.x = 1, data.t.n = 2, module.m.out = 2, aws_x.name = 1). */
export function refDepth(root: string): number {
    if (root === "data" || root === "module") return 2;
    return 1;
}

/** All references inside an expression. Names bound by `for` are skipped. */
export function refsOf(e: Expr, out: Ref[] = [], bound: Set<string> = new Set()): Ref[] {
    const visit = (x: Expr, b: Set<string>) => {
        switch (x.k) {
            case "lit":
                return;
            case "tmpl":
                for (const p of x.parts) if (typeof p !== "string") visit(p, b);
                return;
            case "id":
                if (!b.has(x.name)) out.push({ root: x.name, path: [], line: x.line });
                return;
            case "get": {
                // walk down to the root of the chain, collecting steps
                const steps: Expr[] = [];
                let cur: Expr = x;
                while (cur.k === "get") {
                    steps.unshift(cur);
                    cur = cur.base;
                }
                if (cur.k === "id" && !b.has(cur.name)) {
                    const path: string[] = [];
                    const depth = refDepth(cur.name);
                    for (const s of steps) {
                        if (s.k === "get" && s.attr !== undefined && path.length < depth) path.push(s.attr);
                        else break;
                    }
                    out.push({ root: cur.name, path, line: cur.line });
                } else if (cur.k !== "id") visit(cur, b);
                for (const s of steps) if (s.k === "get" && s.idx) visit(s.idx, b);
                return;
            }
            case "call":
                for (const a of x.args) visit(a, b);
                return;
            case "bin":
                visit(x.l, b);
                visit(x.r, b);
                return;
            case "un":
                visit(x.e, b);
                return;
            case "cond":
                visit(x.c, b);
                visit(x.t, b);
                visit(x.f, b);
                return;
            case "list":
                for (const i of x.items) visit(i, b);
                return;
            case "obj":
                for (const i of x.items) {
                    visit(i.key, b);
                    visit(i.val, b);
                }
                return;
            case "for": {
                visit(x.coll, b);
                const nb = new Set(b);
                nb.add(x.valVar);
                if (x.keyVar) nb.add(x.keyVar);
                if (x.keyExpr) visit(x.keyExpr, nb);
                visit(x.valExpr, nb);
                if (x.cond) visit(x.cond, nb);
            }
        }
    };
    visit(e, bound);
    return out;
}

/** Function names called in an expression. */
export function callsOf(e: Expr, out: { name: string; line: number }[] = []): { name: string; line: number }[] {
    const v = (x: Expr | undefined) => x && callsOf(x, out);
    switch (e.k) {
        case "call":
            out.push({ name: e.name, line: e.line });
            e.args.forEach(v);
            break;
        case "tmpl":
            e.parts.forEach((p) => typeof p !== "string" && v(p));
            break;
        case "get":
            v(e.base);
            v(e.idx);
            break;
        case "bin":
            v(e.l);
            v(e.r);
            break;
        case "un":
            v(e.e);
            break;
        case "cond":
            v(e.c);
            v(e.t);
            v(e.f);
            break;
        case "list":
            e.items.forEach(v);
            break;
        case "obj":
            e.items.forEach((i) => {
                v(i.key);
                v(i.val);
            });
            break;
        case "for":
            v(e.coll);
            v(e.keyExpr);
            v(e.valExpr);
            v(e.cond);
            break;
    }
    return out;
}
