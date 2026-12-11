// jOOQ Quest: a reader for the small part of Java that the game understands. It turns source text into a tree.
// Errors are worded like javac ("';' expected", "illegal start of expression") and carry the line and column.

export type ErrKind = "syntax" | "unsupported" | "compile" | "runtime";

export class JError extends Error {
    constructor(
        public kind: ErrKind,
        message: string,
        public line = 0,
        public col = 0,
        /** for runtime errors: the Java exception class, e.g. "org.jooq.exception.TooManyRowsException" */
        public exception?: string,
        /** extra lines javac prints under the caret ("symbol: ...", "location: ...") */
        public detail: string[] = [],
    ) {
        super(message);
    }
}

export type Pos = { line: number; col: number };

// ---------- tokens ----------

type Tok = { k: "id" | "num" | "str" | "chr" | "op" | "eof"; v: string; line: number; col: number; endLine: number; endCol: number; nt?: "int" | "long" | "double" };

const OPS3 = ["<<=", ">>=", "..."];
const OPS2 = ["->", "::", "==", "!=", "<=", ">=", "&&", "||", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="];

export function lex(src: string): Tok[] {
    const out: Tok[] = [];
    let i = 0;
    let line = 1;
    let col = 1;
    const adv = (n = 1) => {
        for (let k = 0; k < n; k++) {
            if (src[i] === "\n") {
                line++;
                col = 1;
            } else col++;
            i++;
        }
    };
    const push = (k: Tok["k"], v: string, l: number, c: number, nt?: Tok["nt"]) => out.push({ k, v, line: l, col: c, endLine: line, endCol: col, nt });
    while (i < src.length) {
        const ch = src[i];
        if (/\s/.test(ch)) {
            adv();
            continue;
        }
        if (src.startsWith("//", i)) {
            while (i < src.length && src[i] !== "\n") adv();
            continue;
        }
        if (src.startsWith("/*", i)) {
            const l = line;
            const c = col;
            const end = src.indexOf("*/", i + 2);
            if (end < 0) throw new JError("syntax", "unclosed comment", l, c);
            adv(end + 2 - i);
            continue;
        }
        const l = line;
        const c = col;
        if (/[A-Za-z_$]/.test(ch)) {
            let j = i;
            while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++;
            const text = src.slice(i, j);
            adv(j - i);
            push("id", text, l, c);
        } else if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
            const m = /^(?:[0-9][0-9_]*)?(?:\.[0-9][0-9_]*)?(?:[eE][+-]?[0-9]+)?[LlDdFf]?/.exec(src.slice(i))!;
            let text = m[0];
            adv(text.length);
            if (/[Ff]$/.test(text)) throw new JError("unsupported", "float literals are not supported here. Use double (for example 1.5).", l, c);
            let nt: "int" | "long" | "double" = "int";
            if (/[Ll]$/.test(text)) {
                nt = "long";
                text = text.slice(0, -1);
            } else if (/[Dd]$/.test(text)) {
                nt = "double";
                text = text.slice(0, -1);
            } else if (/[.eE]/.test(text)) nt = "double";
            push("num", text.replace(/_/g, ""), l, c, nt);
        } else if (ch === '"') {
            if (src.startsWith('"""', i)) throw new JError("unsupported", "text blocks (triple quotes) are not supported here. Use a normal string with \\n.", l, c);
            let j = i + 1;
            let s = "";
            while (j < src.length && src[j] !== '"') {
                if (src[j] === "\n") throw new JError("syntax", "unclosed string literal", l, c);
                if (src[j] === "\\") {
                    const e = src[j + 1];
                    s += e === "n" ? "\n" : e === "t" ? "\t" : e === "r" ? "\r" : e === "0" ? "\0" : e;
                    j += 2;
                } else s += src[j++];
            }
            if (j >= src.length) throw new JError("syntax", "unclosed string literal", l, c);
            adv(j + 1 - i);
            push("str", s, l, c);
        } else if (ch === "'") {
            const m = /^'(\\.|[^'\\\n])'/.exec(src.slice(i));
            if (!m) throw new JError("syntax", "unclosed character literal", l, c);
            adv(m[0].length);
            const body = m[1];
            push("chr", body.length === 2 ? ({ n: "\n", t: "\t" } as Record<string, string>)[body[1]] ?? body[1] : body, l, c);
        } else {
            const three = OPS3.find((o) => src.startsWith(o, i));
            const two = OPS2.find((o) => src.startsWith(o, i));
            const op = three ?? two ?? ch;
            if (!/[-+*/%=<>!&|^~?:;,.(){}\[\]@]/.test(op[0])) throw new JError("syntax", `illegal character: '${ch}'`, l, c);
            adv(op.length);
            push("op", op, l, c);
        }
    }
    out.push({ k: "eof", v: "<EOF>", line, col, endLine: line, endCol: col });
    return out;
}

// ---------- the tree ----------

export type TypeRef = { name: string; args: TypeRef[]; dims: number; pos: Pos };

export type Expr =
    | { t: "lit"; kind: "int" | "long" | "double" | "str" | "bool" | "null" | "char"; v: string | number | boolean | null; pos: Pos }
    | { t: "name"; name: string; pos: Pos }
    | { t: "field"; obj: Expr; name: string; pos: Pos }
    | { t: "call"; obj: Expr | null; name: string; args: Expr[]; pos: Pos }
    | { t: "new"; type: TypeRef; args: Expr[]; pos: Pos }
    | { t: "lambda"; params: string[]; body: Expr | Stmt; pos: Pos }
    | { t: "bin"; op: string; l: Expr; r: Expr; pos: Pos }
    | { t: "un"; op: string; e: Expr; pos: Pos }
    | { t: "cond"; c: Expr; a: Expr; b: Expr; pos: Pos }
    | { t: "assign"; op: string; target: Expr; value: Expr; pos: Pos }
    | { t: "incdec"; op: "++" | "--"; target: Expr; prefix: boolean; pos: Pos }
    | { t: "classlit"; type: TypeRef; pos: Pos }
    | { t: "cast"; type: TypeRef; e: Expr; pos: Pos };

export type Stmt =
    | { t: "local"; type: TypeRef; name: string; init: Expr | null; pos: Pos }
    | { t: "expr"; e: Expr; pos: Pos }
    | { t: "if"; c: Expr; a: Stmt; b: Stmt | null; pos: Pos }
    | { t: "for"; init: Stmt | null; c: Expr | null; update: Expr[]; body: Stmt; pos: Pos }
    | { t: "foreach"; type: TypeRef; name: string; iter: Expr; body: Stmt; pos: Pos }
    | { t: "while"; c: Expr; body: Stmt; pos: Pos }
    | { t: "return"; e: Expr | null; pos: Pos }
    | { t: "throw"; e: Expr; pos: Pos }
    | { t: "break"; pos: Pos }
    | { t: "continue"; pos: Pos }
    | { t: "try"; resources: Extract<Stmt, { t: "local" }>[]; body: Stmt; catches: { types: TypeRef[]; name: string; body: Stmt; pos: Pos }[]; fin: Stmt | null; pos: Pos }
    | { t: "block"; body: Stmt[]; pos: Pos };

export type Param = { type: TypeRef; name: string };
export type MethodDecl = { name: string; params: Param[]; ret: TypeRef; body: Stmt; isStatic: boolean; pos: Pos };
export type FieldDecl = { name: string; type: TypeRef; init: Expr | null; isStatic: boolean; pos: Pos };
export type ClassDecl = { name: string; kind: "class" | "record"; comps: Param[]; methods: MethodDecl[]; fields: FieldDecl[]; pos: Pos };
export type Import = { path: string; isStatic: boolean; star: boolean; pos: Pos };
export type Program = { imports: Import[]; classes: ClassDecl[] };

// ---------- the parser ----------

const MODIFIERS = new Set(["public", "private", "protected", "static", "final", "abstract", "synchronized", "native", "transient", "volatile", "strictfp"]);
const RESERVED = new Set(["abstract", "assert", "boolean", "break", "byte", "case", "catch", "char", "class", "const", "continue", "default", "do", "double", "else", "enum", "extends", "final", "finally", "float", "for", "goto", "if", "implements", "import", "instanceof", "int", "interface", "long", "native", "new", "package", "private", "protected", "public", "return", "short", "static", "strictfp", "super", "switch", "synchronized", "this", "throw", "throws", "transient", "try", "void", "volatile", "while", "true", "false", "null"]);
const PRIMS = new Set(["int", "long", "double", "boolean", "char", "byte", "short", "float", "void"]);
const UNSUPPORTED_STMT: Record<string, string> = {
    switch: "switch is not supported here. Use if / else.",
    do: "do-while loops are not supported here. Use while or for.",
    synchronized: "synchronized is not supported here.",
    assert: "assert is not supported here.",
    enum: "enum is not supported here.",
    interface: "interface is not supported here.",
};

class Parser {
    i = 0;
    constructor(
        private toks: Tok[],
        private src: string,
    ) {}

    get tok() {
        return this.toks[this.i];
    }
    peek(n = 1) {
        return this.toks[Math.min(this.i + n, this.toks.length - 1)];
    }
    pos(t: Tok = this.tok): Pos {
        return { line: t.line, col: t.col };
    }
    is(v: string, t: Tok = this.tok) {
        return (t.k === "op" || t.k === "id") && t.v === v;
    }
    eat(v: string) {
        if (this.is(v)) {
            this.i++;
            return true;
        }
        return false;
    }
    /** javac points at the end of the previous token for "';' expected" and friends */
    private prevEnd(): Pos {
        const p = this.toks[Math.max(0, this.i - 1)];
        return { line: p.endLine, col: p.endCol };
    }
    fail(msg: string, at: Pos = this.pos()): never {
        if (this.tok.k === "eof" && msg !== "reached end of file while parsing") throw new JError("syntax", "reached end of file while parsing", this.prevEnd().line, this.prevEnd().col);
        throw new JError("syntax", msg, at.line, at.col);
    }
    expect(v: string) {
        if (this.eat(v)) return;
        if (v === ";" || v === ")" || v === "]") this.fail(`'${v}' expected`, this.prevEnd());
        this.fail(`'${v}' expected`);
    }
    ident(): string {
        const t = this.tok;
        if (t.k !== "id" || RESERVED.has(t.v)) this.fail("<identifier> expected", t.k === "id" ? this.pos() : this.prevEnd());
        this.i++;
        return t.v;
    }

    // ----- types -----
    parseType(): TypeRef {
        const pos = this.pos();
        const t = this.tok;
        if (t.k !== "id" || (RESERVED.has(t.v) && !PRIMS.has(t.v))) this.fail("<identifier> expected");
        let name = this.ident0();
        while (this.is(".") && this.peek().k === "id" && !RESERVED.has(this.peek().v)) {
            this.i++;
            name += "." + this.ident0();
        }
        const args: TypeRef[] = [];
        if (this.is("<")) {
            this.i++;
            if (!this.is(">")) {
                do {
                    if (this.eat("?")) {
                        if (this.eat("extends") || this.eat("super")) args.push(this.parseType());
                        else args.push({ name: "Object", args: [], dims: 0, pos });
                    } else args.push(this.parseType());
                } while (this.eat(","));
            }
            this.expect(">");
        }
        let dims = 0;
        while (this.is("[") && this.is("]", this.peek())) {
            this.i += 2;
            dims++;
        }
        return { name, args, dims, pos };
    }
    private ident0() {
        const t = this.tok;
        this.i++;
        return t.v;
    }
    /** Is there a declaration here: Type name followed by =, ;, : or , ? Does not move the position. */
    private looksLikeDecl(): boolean {
        const save = this.i;
        try {
            const t = this.tok;
            if (t.k !== "id" || (RESERVED.has(t.v) && !PRIMS.has(t.v)) || this.is("void")) return false;
            this.parseType();
            const n = this.tok;
            return n.k === "id" && !RESERVED.has(n.v) && (this.is("=", this.peek()) || this.is(";", this.peek()) || this.is(":", this.peek()) || this.is(",", this.peek()));
        } catch {
            return false;
        } finally {
            this.i = save;
        }
    }

    // ----- expressions -----
    expr(): Expr {
        return this.assignment();
    }
    private assignment(): Expr {
        const left = this.ternary();
        const t = this.tok;
        if (t.k === "op" && ["=", "+=", "-=", "*=", "/=", "%="].includes(t.v)) {
            if (!["name", "field"].includes(left.t)) this.fail("unexpected type\n  required: variable\n  found:    value", this.pos(t));
            this.i++;
            return { t: "assign", op: t.v, target: left, value: this.assignment(), pos: this.pos(t) };
        }
        return left;
    }
    private ternary(): Expr {
        const c = this.binary(0);
        if (this.is("?")) {
            const pos = this.pos();
            this.i++;
            const a = this.ternary();
            this.expect(":");
            const b = this.ternary();
            return { t: "cond", c, a, b, pos };
        }
        return c;
    }
    private static LEVELS = [["||"], ["&&"], ["==", "!="], ["<", ">", "<=", ">="], ["+", "-"], ["*", "/", "%"]];
    private binary(level: number): Expr {
        if (level >= Parser.LEVELS.length) return this.unary();
        let l = this.binary(level + 1);
        for (;;) {
            const t = this.tok;
            if (t.k === "op" && Parser.LEVELS[level].includes(t.v)) {
                this.i++;
                l = { t: "bin", op: t.v, l, r: this.binary(level + 1), pos: this.pos(t) };
            } else if (level === 3 && this.is("instanceof")) this.fail("instanceof is not supported here.");
            else return l;
        }
    }
    private unary(): Expr {
        const t = this.tok;
        if (t.k === "op" && (t.v === "!" || t.v === "-" || t.v === "+")) {
            this.i++;
            return { t: "un", op: t.v, e: this.unary(), pos: this.pos(t) };
        }
        if (t.k === "op" && (t.v === "++" || t.v === "--")) {
            this.i++;
            return { t: "incdec", op: t.v, target: this.unary(), prefix: true, pos: this.pos(t) };
        }
        return this.postfix(this.primary());
    }
    private args(): Expr[] {
        this.expect("(");
        const out: Expr[] = [];
        if (!this.is(")")) {
            do out.push(this.expr());
            while (this.eat(","));
        }
        this.expect(")");
        return out;
    }
    private postfix(e: Expr): Expr {
        for (;;) {
            const t = this.tok;
            if (this.is(".")) {
                this.i++;
                if (this.is("class")) {
                    this.i++;
                    const type = exprToType(e, this.pos(t));
                    if (!type) this.fail("<identifier> expected");
                    e = { t: "classlit", type, pos: this.pos(t) };
                    continue;
                }
                if (this.is("<")) this.fail("explicit generic method calls are not supported here.");
                const nameTok = this.tok;
                const name = this.ident();
                if (this.is("(")) e = { t: "call", obj: e, name, args: this.args(), pos: this.pos(t) };
                else e = { t: "field", obj: e, name, pos: this.pos(nameTok) };
            } else if (this.is("++") || this.is("--")) {
                this.i++;
                e = { t: "incdec", op: t.v as "++", target: e, prefix: false, pos: this.pos(t) };
            } else if (this.is("::")) this.fail("method references (::) are not supported here. Use a lambda: x -> ...", this.pos());
            else if (this.is("[")) this.fail("arrays are not supported here. Use a List.", this.pos());
            else return e;
        }
    }
    private lambdaAhead(): boolean {
        // ( ... ) ->
        let depth = 0;
        for (let k = this.i; k < this.toks.length; k++) {
            const t = this.toks[k];
            if (t.k === "op" && t.v === "(") depth++;
            else if (t.k === "op" && t.v === ")") {
                depth--;
                if (depth === 0) return this.is("->", this.toks[k + 1]);
            } else if (t.k === "eof" || (t.k === "op" && (t.v === ";" || t.v === "{" || t.v === "}"))) return false;
        }
        return false;
    }
    private lambdaBody(params: string[], pos: Pos): Expr {
        if (this.is("{")) return { t: "lambda", params, body: this.block(), pos };
        return { t: "lambda", params, body: this.expr(), pos };
    }
    private primary(): Expr {
        const t = this.tok;
        const pos = this.pos(t);
        if (t.k === "num") {
            this.i++;
            const v = Number(t.v);
            if (t.nt === "int" && v > 2147483647) throw new JError("syntax", "integer number too large", t.line, t.col);
            return { t: "lit", kind: t.nt!, v, pos };
        }
        if (t.k === "str") {
            this.i++;
            return { t: "lit", kind: "str", v: t.v, pos };
        }
        if (t.k === "chr") {
            this.i++;
            return { t: "lit", kind: "char", v: t.v, pos };
        }
        if (t.k === "op" && t.v === "(") {
            if (this.lambdaAhead()) {
                this.i++;
                const params: string[] = [];
                while (!this.is(")")) {
                    // optional types: take the last identifier of each parameter
                    let last = "";
                    while (!this.is(",") && !this.is(")")) {
                        if (this.tok.k === "id") last = this.tok.v;
                        else if (!this.is("<") && !this.is(">") && !this.is(".") && !this.is("?")) this.fail("<identifier> expected");
                        this.i++;
                    }
                    params.push(last);
                    this.eat(",");
                }
                this.expect(")");
                this.expect("->");
                return this.lambdaBody(params, pos);
            }
            // cast: (Type) expression
            const save = this.i;
            this.i++;
            try {
                const first = this.tok;
                if (first.k === "id" && (PRIMS.has(first.v) || /^[A-Z]/.test(first.v))) {
                    const type = this.parseType();
                    if (this.is(")")) {
                        const n = this.peek();
                        const startsOperand = n.k === "id" || n.k === "num" || n.k === "str" || n.k === "chr" || (n.k === "op" && (n.v === "(" || n.v === "!"));
                        if (startsOperand && !(n.k === "id" && n.v === "instanceof")) {
                            this.i++;
                            return { t: "cast", type, e: this.unary(), pos };
                        }
                    }
                }
            } catch (e) {
                if (!(e instanceof JError)) throw e;
            }
            this.i = save + 1;
            const e = this.expr();
            this.expect(")");
            return e;
        }
        if (t.k === "id") {
            if (this.is("->", this.peek())) {
                this.i += 2;
                return this.lambdaBody([t.v], pos);
            }
            if (t.v === "new") return this.creator();
            if (t.v === "true" || t.v === "false") {
                this.i++;
                return { t: "lit", kind: "bool", v: t.v === "true", pos };
            }
            if (t.v === "null") {
                this.i++;
                return { t: "lit", kind: "null", v: null, pos };
            }
            if (t.v === "this" || t.v === "super") this.fail(`'${t.v}' is not supported here. Use static methods.`);
            if (t.v === "switch") this.fail(UNSUPPORTED_STMT.switch);
            if (PRIMS.has(t.v) && this.is(".", this.peek()) && this.is("class", this.peek(2))) {
                this.i += 3;
                return { t: "classlit", type: { name: t.v, args: [], dims: 0, pos }, pos };
            }
            if (RESERVED.has(t.v)) this.fail("illegal start of expression");
            this.i++;
            if (this.is("(")) return { t: "call", obj: null, name: t.v, args: this.args(), pos };
            return { t: "name", name: t.v, pos };
        }
        if (t.k === "eof") this.fail("reached end of file while parsing");
        this.fail("illegal start of expression");
    }
    private creator(): Expr {
        const pos = this.pos();
        this.i++; // new
        const type = this.parseType0();
        if (this.is("[") || this.is("{")) this.fail("arrays are not supported here. Use a List.", pos);
        const args = this.args();
        if (this.is("{")) this.fail("anonymous classes are not supported here. Use a lambda.", pos);
        return { t: "new", type, args, pos };
    }
    /** a type after "new": allows the diamond <> */
    private parseType0(): TypeRef {
        return this.parseType();
    }

    // ----- statements -----
    block(): Stmt {
        const pos = this.pos();
        this.expect("{");
        const body: Stmt[] = [];
        while (!this.is("}")) {
            if (this.tok.k === "eof") this.fail("reached end of file while parsing");
            body.push(this.statement());
        }
        this.i++;
        return { t: "block", body, pos };
    }
    private local(): Extract<Stmt, { t: "local" }> {
        const pos = this.pos();
        while (this.is("final")) this.i++;
        const type = this.parseType();
        const name = this.ident();
        let init: Expr | null = null;
        if (this.eat("=")) init = this.expr();
        if (this.is(",")) this.fail("declaring several variables in one statement is not supported here. Write one per line.");
        return { t: "local", type, name, init, pos };
    }
    statement(): Stmt {
        const t = this.tok;
        const pos = this.pos();
        if (t.k === "op") {
            if (t.v === "{") return this.block();
            if (t.v === ";") {
                this.i++;
                return { t: "block", body: [], pos };
            }
            if (t.v === "@") this.fail("annotations are not supported inside methods here.");
        }
        if (t.k === "id") {
            if (UNSUPPORTED_STMT[t.v]) this.fail(UNSUPPORTED_STMT[t.v]);
            switch (t.v) {
                case "if": {
                    this.i++;
                    this.expect("(");
                    const c = this.expr();
                    this.expect(")");
                    const a = this.statement();
                    const b = this.eat("else") ? this.statement() : null;
                    return { t: "if", c, a, b, pos };
                }
                case "while": {
                    this.i++;
                    this.expect("(");
                    const c = this.expr();
                    this.expect(")");
                    return { t: "while", c, body: this.statement(), pos };
                }
                case "for": {
                    this.i++;
                    this.expect("(");
                    if (this.looksLikeDecl()) {
                        const save = this.i;
                        while (this.is("final")) this.i++;
                        const type = this.parseType();
                        const name = this.ident();
                        if (this.eat(":")) {
                            const iter = this.expr();
                            this.expect(")");
                            return { t: "foreach", type, name, iter, body: this.statement(), pos };
                        }
                        this.i = save;
                    }
                    let init: Stmt | null = null;
                    if (!this.is(";")) init = this.looksLikeDecl() ? this.local() : { t: "expr", e: this.expr(), pos: this.pos() };
                    this.expect(";");
                    const c = this.is(";") ? null : this.expr();
                    this.expect(";");
                    const update: Expr[] = [];
                    if (!this.is(")")) {
                        do update.push(this.expr());
                        while (this.eat(","));
                    }
                    this.expect(")");
                    return { t: "for", init, c, update, body: this.statement(), pos };
                }
                case "return": {
                    this.i++;
                    const e = this.is(";") ? null : this.expr();
                    this.expect(";");
                    return { t: "return", e, pos };
                }
                case "throw": {
                    this.i++;
                    const e = this.expr();
                    this.expect(";");
                    return { t: "throw", e, pos };
                }
                case "break":
                case "continue":
                    this.i++;
                    this.expect(";");
                    return { t: t.v, pos } as Stmt;
                case "try":
                    return this.tryStmt();
                case "else":
                    this.fail("illegal start of statement");
                    break;
                case "catch":
                case "finally":
                    this.fail(`'${t.v}' without 'try'`);
                    break;
                case "case":
                case "default":
                    this.fail("orphaned " + t.v);
                    break;
                case "class":
                case "record":
                    if (t.v === "class" || (this.peek().k === "id" && this.is("(", this.peek(2)))) this.fail("declare classes and records outside the method, next to main.");
                    break;
            }
            if (t.v === "final" || this.looksLikeDecl()) {
                const s = this.local();
                this.expect(";");
                return s;
            }
        }
        const e = this.expr();
        if (!["call", "assign", "incdec", "new"].includes(e.t)) this.fail("not a statement", e.t === "bin" || e.t === "cond" ? e.pos : this.pos(t));
        this.expect(";");
        return { t: "expr", e, pos };
    }
    private tryStmt(): Stmt {
        const pos = this.pos();
        this.i++;
        const resources: Extract<Stmt, { t: "local" }>[] = [];
        if (this.eat("(")) {
            do {
                if (this.is(")")) break;
                resources.push(this.local());
            } while (this.eat(";"));
            this.expect(")");
        }
        const body = this.block();
        const catches: { types: TypeRef[]; name: string; body: Stmt; pos: Pos }[] = [];
        while (this.is("catch")) {
            const cpos = this.pos();
            this.i++;
            this.expect("(");
            while (this.is("final")) this.i++;
            const types = [this.parseType()];
            while (this.eat("|")) types.push(this.parseType());
            const name = this.ident();
            this.expect(")");
            catches.push({ types, name, body: this.block(), pos: cpos });
        }
        const fin = this.eat("finally") ? this.block() : null;
        if (!catches.length && !fin && !resources.length) this.fail("'try' without 'catch', 'finally' or resource declarations", pos);
        return { t: "try", resources, body, catches, fin, pos };
    }

    // ----- declarations -----
    private skipAnnotations() {
        while (this.is("@") && this.peek().k === "id") {
            this.i += 2;
            while (this.eat(".")) this.ident();
            if (this.is("(")) {
                let depth = 0;
                do {
                    if (this.is("(")) depth++;
                    if (this.is(")")) depth--;
                    this.i++;
                } while (depth > 0 && this.tok.k !== "eof");
            }
        }
    }
    private modifiers(): Set<string> {
        const m = new Set<string>();
        for (;;) {
            this.skipAnnotations();
            if (this.tok.k === "id" && MODIFIERS.has(this.tok.v)) m.add(this.ident0());
            else return m;
        }
    }
    private params(): Param[] {
        this.expect("(");
        const out: Param[] = [];
        if (!this.is(")")) {
            do {
                while (this.is("final")) this.i++;
                const type = this.parseType();
                out.push({ type, name: this.ident() });
            } while (this.eat(","));
        }
        this.expect(")");
        return out;
    }
    /** records and classes declared inside another class are hoisted to the top level */
    private nested: ClassDecl[] = [];
    private classDecl(): ClassDecl {
        const pos = this.pos();
        this.modifiers();
        return this.classRest(pos);
    }
    private classRest(pos: Pos): ClassDecl {
        const kw = this.tok.v;
        if (kw !== "class" && kw !== "record") {
            if (kw === "interface" || kw === "enum") this.fail(`${kw} is not supported here.`);
            this.fail("class, interface, enum, or record expected");
        }
        this.i++;
        const name = this.ident();
        if (this.is("<")) this.fail("generic classes are not supported here.");
        const decl: ClassDecl = { name, kind: kw, comps: kw === "record" ? this.params() : [], methods: [], fields: [], pos };
        if (this.is("extends") || this.is("implements")) this.fail(`'${this.tok.v}' is not supported here.`);
        this.expect("{");
        while (!this.is("}")) {
            if (this.tok.k === "eof") this.fail("reached end of file while parsing");
            if (this.eat(";")) continue;
            const mpos = this.pos();
            const m = this.modifiers();
            if (this.is("class") || (this.is("record") && this.peek().k === "id" && this.is("(", this.peek(2)))) {
                this.nested.push(this.classRest(mpos));
                continue;
            }
            if (this.tok.k === "id" && this.is("(", this.peek()) && this.tok.v === name) this.fail("constructors are not supported here. Use static methods.");
            const ret = this.parseType();
            const mname = this.ident();
            if (this.is("(")) {
                const params = this.params();
                if (this.eat("throws")) {
                    do this.parseType();
                    while (this.eat(","));
                }
                if (kw === "record" || !m.has("static")) {
                    if (this.is("{")) this.fail("only static methods are supported here. Add the word static.", mpos);
                }
                decl.methods.push({ name: mname, params, ret, body: this.block(), isStatic: m.has("static"), pos: mpos });
            } else {
                let init: Expr | null = null;
                if (this.eat("=")) init = this.expr();
                this.expect(";");
                decl.fields.push({ name: mname, type: ret, init, isStatic: m.has("static"), pos: mpos });
            }
        }
        this.i++;
        return decl;
    }
    program(): Program {
        const imports: Import[] = [];
        if (this.is("package")) {
            this.i++;
            this.ident();
            while (this.eat(".")) this.ident();
            this.expect(";");
        }
        while (this.is("import")) {
            const pos = this.pos();
            this.i++;
            const isStatic = this.eat("static");
            let path = this.ident();
            let star = false;
            while (this.eat(".")) {
                if (this.eat("*")) {
                    star = true;
                    break;
                }
                path += "." + this.ident();
            }
            this.expect(";");
            imports.push({ path, isStatic, star, pos });
        }
        const classes: ClassDecl[] = [];
        while (this.tok.k !== "eof") {
            if (this.eat(";")) continue;
            classes.push(this.classDecl());
        }
        if (!classes.length) this.fail("reached end of file while parsing");
        void this.src;
        return { imports, classes: [...classes, ...this.nested] };
    }
}

/** A.B.C as an expression to a type, for X.class */
function exprToType(e: Expr, pos: Pos): TypeRef | null {
    const parts: string[] = [];
    let cur: Expr = e;
    while (cur.t === "field") {
        parts.unshift(cur.name);
        cur = cur.obj;
    }
    if (cur.t !== "name") return null;
    parts.unshift(cur.name);
    return { name: parts.join("."), args: [], dims: 0, pos };
}

export function parseJava(src: string): Program {
    return new Parser(lex(src), src).program();
}
