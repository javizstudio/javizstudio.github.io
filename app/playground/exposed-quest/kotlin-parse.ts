// Exposed Quest: a lexer and parser for the small part of Kotlin that Exposed code needs.
// It turns source text into a syntax tree. Anything outside this subset throws a KError("unsupported", ...) that says
// what the game understands, so the player gets a friendly message instead of a crash.

export type ErrorKind = "syntax" | "unsupported" | "compile" | "runtime";

export class KError extends Error {
    kind: ErrorKind;
    line: number;
    /** the Kotlin exception name for runtime errors, like java.lang.IllegalStateException */
    exception?: string;
    constructor(kind: ErrorKind, message: string, line = 0, exception?: string) {
        super(message);
        this.kind = kind;
        this.line = line;
        this.exception = exception;
    }
}

// ---------- syntax tree ----------

export type Arg = { name?: string; value: Expr };
type Base = { line: number; trusted?: boolean };
export type Expr = Base &
    (
        | { k: "int"; v: number }
        | { k: "dbl"; v: number }
        | { k: "str"; parts: (string | Expr)[] }
        | { k: "bool"; v: boolean }
        | { k: "null" }
        | { k: "this" }
        | { k: "name"; name: string }
        | { k: "member"; obj: Expr; name: string; safe: boolean }
        | { k: "call"; fn: Expr; args: Arg[]; lambda?: Expr }
        | { k: "index"; obj: Expr; args: Expr[] }
        | { k: "bin"; op: string; l: Expr; r: Expr }
        | { k: "infix"; name: string; l: Expr; r: Expr }
        | { k: "un"; op: string; e: Expr }
        | { k: "lambda"; params: string[]; body: Stmt[] }
        | { k: "ref"; cls: string; name: string }
        | { k: "if"; cond: Expr; then: Stmt[]; else?: Stmt[] }
    );

export type Stmt = Base &
    (
        | { k: "val"; name: string; mutable: boolean; init: Expr }
        | { k: "assign"; target: Expr; op: string; value: Expr }
        | { k: "expr"; e: Expr }
        | { k: "for"; name: string; iter: Expr; body: Stmt[] }
        | { k: "try"; body: Stmt[]; catchName?: string; catchType?: string; catchBody?: Stmt[]; fin?: Stmt[] }
        | { k: "throw"; e: Expr }
        | { k: "return"; e?: Expr }
    );

export type Member = { name: string; mutable: boolean; override: boolean; init?: Expr; delegate?: Expr; line: number };
export type Decl = Base &
    (
        | { k: "object"; name: string; superName?: string; superArgs: Arg[]; members: Member[] }
        | { k: "class"; name: string; params: string[]; superName?: string; superArgs: Arg[]; members: Member[]; companion?: { superName: string; typeArgs: string[]; superArgs: Arg[] } }
        | { k: "fun"; name: string; params: string[]; body: Stmt[] }
        | { k: "val"; name: string; init: Expr }
    );
export type Import = { path: string; star: boolean; line: number };
export type Program = { imports: Import[]; decls: Decl[]; stray: { line: number; text: string }[] };

// ---------- lexer ----------

type Tok = { t: "id" | "int" | "long" | "dbl" | "str" | "op" | "eof"; v: string; nl: boolean; line: number; parts?: (string | { code: string })[] };

const OPS = ["...", "?:", "?.", "::", "->", "==", "!=", "<=", ">=", "&&", "||", "++", "--", "+=", "-=", "..", "(", ")", "{", "}", "[", "]", ",", ".", ":", ";", "=", "<", ">", "+", "-", "*", "/", "%", "!", "?", "@"];

function lex(src: string, firstLine = 1): Tok[] {
    const out: Tok[] = [];
    let i = 0;
    let line = firstLine;
    let nl = false;
    const push = (t: Tok["t"], v: string, extra: Partial<Tok> = {}) => {
        out.push({ t, v, nl, line, ...extra });
        nl = false;
    };
    while (i < src.length) {
        const c = src[i];
        if (c === "\n") {
            line++;
            nl = true;
            i++;
        } else if (c === " " || c === "\t" || c === "\r") i++;
        else if (src.startsWith("//", i)) {
            while (i < src.length && src[i] !== "\n") i++;
        } else if (src.startsWith("/*", i)) {
            const end = src.indexOf("*/", i + 2);
            const stop = end < 0 ? src.length : end + 2;
            for (const ch of src.slice(i, stop)) {
                if (ch === "\n") {
                    line++;
                    nl = true;
                }
            }
            i = stop;
        } else if (src.startsWith('"""', i)) {
            throw new KError("unsupported", 'This game does not read """raw strings""". Use a normal "string".', line);
        } else if (c === '"') {
            const parts: (string | { code: string })[] = [];
            let cur = "";
            i++;
            let closed = false;
            while (i < src.length) {
                const d = src[i];
                if (d === '"') {
                    closed = true;
                    i++;
                    break;
                }
                if (d === "\n") break;
                if (d === "\\") {
                    const e = src[i + 1];
                    cur += e === "n" ? "\n" : e === "t" ? "\t" : e;
                    i += 2;
                } else if (d === "$" && src[i + 1] === "{") {
                    let depth = 1;
                    let j = i + 2;
                    while (j < src.length && depth > 0) {
                        if (src[j] === "{") depth++;
                        else if (src[j] === "}") depth--;
                        j++;
                    }
                    if (cur) parts.push(cur);
                    cur = "";
                    parts.push({ code: src.slice(i + 2, j - 1) });
                    i = j;
                } else if (d === "$" && /[A-Za-z_]/.test(src[i + 1] ?? "")) {
                    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i + 1))![0];
                    if (cur) parts.push(cur);
                    cur = "";
                    parts.push({ code: m });
                    i += 1 + m.length;
                } else {
                    cur += d;
                    i++;
                }
            }
            if (!closed) throw new KError("syntax", "This string never ends. Add a closing \" on the same line.", line);
            if (cur || !parts.length) parts.push(cur);
            push("str", "", { parts });
        } else if (c === "'") {
            throw new KError("unsupported", "This game does not read 'c' character literals. Use a \"string\".", line);
        } else if (/[0-9]/.test(c)) {
            const m = /^[0-9][0-9_]*(\.[0-9][0-9_]*)?([eE][+-]?[0-9]+)?[LfF]?/.exec(src.slice(i))!;
            const text = m[0];
            i += text.length;
            const num = text.replace(/_/g, "");
            if (/[fF]$/.test(num)) push("dbl", num.slice(0, -1));
            else if (/L$/.test(num)) push("long", num.slice(0, -1));
            else if (m[1] || m[2]) push("dbl", num);
            else push("int", num);
        } else if (/[A-Za-z_]/.test(c) || c === "`") {
            if (c === "`") {
                const end = src.indexOf("`", i + 1);
                push("id", src.slice(i + 1, end));
                i = end + 1;
            } else {
                const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))![0];
                push("id", m);
                i += m.length;
            }
        } else {
            const op = OPS.find((o) => src.startsWith(o, i));
            if (!op) throw new KError("syntax", `I do not know the character "${c}".`, line);
            push("op", op);
            i += op.length;
        }
    }
    push("eof", "");
    return out;
}

// ---------- parser ----------

const KEYWORDS = new Set(["in", "is", "as", "else", "catch", "finally", "by", "if", "for", "try", "val", "var", "fun", "class", "object", "import", "package", "return", "throw", "while", "when", "do"]);
const UNSUPPORTED: Record<string, string> = {
    when: "`when` is not part of this game. Use `if ... else ...`.",
    while: "`while` loops are not part of this game. Use `for (x in list) { ... }`.",
    do: "`do ... while` is not part of this game. Use `for (x in list) { ... }`.",
    interface: "`interface` is not part of this game.",
    enum: "`enum class` is not part of this game.",
    data: "`data class` is not part of this game. Use `Pair` (a to b) or a plain list.",
    suspend: "Coroutines (`suspend`) are not part of this game. Exposed's blocking `transaction { }` is enough here.",
    lateinit: "`lateinit` is not part of this game.",
    typealias: "`typealias` is not part of this game.",
    abstract: "`abstract` is not part of this game.",
    open: "`open` is not part of this game.",
    sealed: "`sealed` is not part of this game.",
};

class Parser {
    toks: Tok[];
    p = 0;
    depth = 0; // inside ( ) or [ ], newlines do not end a statement
    trusted: boolean;
    constructor(toks: Tok[], trusted: boolean) {
        this.toks = toks;
        this.trusted = trusted;
    }
    get tok() {
        return this.toks[this.p];
    }
    peek(n = 1) {
        return this.toks[Math.min(this.p + n, this.toks.length - 1)];
    }
    isOp(v: string, tk = this.tok) {
        return tk.t === "op" && tk.v === v;
    }
    isId(v: string, tk = this.tok) {
        return tk.t === "id" && tk.v === v;
    }
    /** a token that starts on a new line only continues the statement inside brackets */
    get brk() {
        return this.tok.nl && this.depth === 0;
    }
    next() {
        return this.toks[this.p++];
    }
    fail(msg: string, tk = this.tok): never {
        throw new KError("syntax", msg, tk.line);
    }
    describe(tk = this.tok) {
        return tk.t === "eof" ? "the end of the code" : tk.t === "str" ? "a string" : `"${tk.v}"`;
    }
    expectOp(v: string) {
        if (!this.isOp(v)) this.fail(`I expected "${v}" here, but found ${this.describe()}.`);
        return this.next();
    }
    expectId(what = "a name") {
        if (this.tok.t !== "id") this.fail(`I expected ${what} here, but found ${this.describe()}.`);
        return this.next().v;
    }
    skipSemis() {
        while (this.isOp(";")) this.next();
    }
    mk<T extends Expr["k"]>(k: T, line: number, rest: object): Expr {
        return { k, line, trusted: this.trusted, ...rest } as Expr;
    }

    // ----- top level -----
    program(): Program {
        const imports: Import[] = [];
        const decls: Decl[] = [];
        const stray: { line: number; text: string }[] = [];
        this.skipSemis();
        if (this.isId("package")) {
            this.next();
            this.qualified();
        }
        while (this.isId("import")) {
            const line = this.next().line;
            let path = this.expectId("an import path");
            let star = false;
            while (this.isOp(".")) {
                this.next();
                if (this.isOp("*")) {
                    this.next();
                    star = true;
                    break;
                }
                path += "." + this.expectId("a name");
            }
            if (this.isId("as")) this.fail("`import ... as ...` is not part of this game.");
            imports.push({ path, star, line });
            this.skipSemis();
        }
        while (this.tok.t !== "eof") {
            const d = this.decl();
            if (d) decls.push(d);
            else stray.push({ line: this.tok.line, text: "" });
            this.skipSemis();
        }
        return { imports, decls, stray };
    }

    qualified() {
        let s = this.expectId();
        while (this.isOp(".")) {
            this.next();
            s += "." + this.expectId();
        }
        return s;
    }

    skipAnnotations() {
        while (this.isOp("@")) {
            this.next();
            this.qualified();
            if (this.isOp("(")) this.args();
        }
    }

    decl(): Decl | null {
        this.skipAnnotations();
        while (this.isId("private") || this.isId("internal") || this.isId("public") || this.isId("const")) this.next();
        const tk = this.tok;
        if (tk.t === "id" && UNSUPPORTED[tk.v] && !this.isOp("(", this.peek()) && !this.isOp("=", this.peek()) && !this.isOp(".", this.peek())) {
            if (tk.v === "data" || tk.v === "enum" || tk.v === "sealed" || tk.v === "abstract" || tk.v === "open" || tk.v === "suspend" || tk.v === "lateinit" || tk.v === "interface" || tk.v === "typealias") throw new KError("unsupported", UNSUPPORTED[tk.v], tk.line);
        }
        if (this.isId("object")) return this.objectDecl();
        if (this.isId("class")) return this.classDecl();
        if (this.isId("fun")) return this.funDecl();
        if (this.isId("val") || this.isId("var")) {
            const line = this.tok.line;
            this.next();
            const name = this.expectId();
            if (this.isOp(":")) this.skipType();
            this.expectOp("=");
            return { k: "val", name, init: this.expr(), line, trusted: this.trusted };
        }
        // a statement at the top of the file: Kotlin does not allow it
        throw new KError("unsupported", `Kotlin does not run loose statements at the top of a file. Put your code inside fun main() { ... }. (I found ${this.describe()}.)`, tk.line);
    }

    skipType() {
        // : Type<A, B>?
        if (this.isOp(":")) this.next();
        if (this.isOp("(")) {
            let d = 0;
            do {
                if (this.isOp("(")) d++;
                if (this.isOp(")")) d--;
                this.next();
            } while (d > 0 && this.tok.t !== "eof");
            if (this.isOp("->")) {
                this.next();
                this.skipType();
            }
            return;
        }
        this.qualified();
        if (this.isOp("<")) {
            let d = 0;
            do {
                if (this.isOp("<")) d++;
                else if (this.isOp(">")) d--;
                this.next();
            } while (d > 0 && this.tok.t !== "eof");
        }
        if (this.isOp("?")) this.next();
    }

    typeArgs(): string[] {
        const out: string[] = [];
        if (!this.isOp("<")) return out;
        this.next();
        while (!this.isOp(">")) {
            out.push(this.qualified());
            if (this.isOp("?")) this.next();
            if (this.isOp(",")) this.next();
        }
        this.next();
        return out;
    }

    superClause(): { superName?: string; superArgs: Arg[] } {
        if (!this.isOp(":")) return { superArgs: [] };
        this.next();
        const superName = this.qualified();
        this.typeArgs();
        const superArgs = this.isOp("(") ? this.args() : [];
        if (this.isOp(",")) throw new KError("unsupported", "A class with more than one parent type is not part of this game.", this.tok.line);
        return { superName, superArgs };
    }

    objectDecl(): Decl {
        const line = this.next().line;
        const name = this.expectId("the object name");
        const { superName, superArgs } = this.superClause();
        const members = this.isOp("{") ? this.members().members : [];
        return { k: "object", name, superName, superArgs, members, line, trusted: this.trusted };
    }

    classDecl(): Decl {
        const line = this.next().line;
        const name = this.expectId("the class name");
        const params: string[] = [];
        if (this.isOp("(")) {
            this.next();
            while (!this.isOp(")")) {
                if (this.isId("val") || this.isId("var")) this.next();
                params.push(this.expectId("a parameter name"));
                if (this.isOp(":")) this.skipType();
                if (this.isOp(",")) this.next();
            }
            this.next();
        }
        const { superName, superArgs } = this.superClause();
        const body = this.isOp("{") ? this.members() : { members: [] as Member[], companion: undefined };
        return { k: "class", name, params, superName, superArgs, members: body.members, companion: body.companion, line, trusted: this.trusted };
    }

    members(): { members: Member[]; companion?: { superName: string; typeArgs: string[]; superArgs: Arg[] } } {
        this.expectOp("{");
        const saved = this.depth;
        this.depth = 0;
        const members: Member[] = [];
        let companion: { superName: string; typeArgs: string[]; superArgs: Arg[] } | undefined;
        this.skipSemis();
        while (!this.isOp("}")) {
            if (this.tok.t === "eof") this.fail('A "}" is missing: this block never closes.');
            this.skipAnnotations();
            let override = false;
            if (this.isId("override")) {
                override = true;
                this.next();
            }
            if (this.isId("private") || this.isId("internal") || this.isId("public")) this.next();
            if (this.isId("companion")) {
                this.next();
                if (!this.isId("object")) this.fail('I expected "object" after "companion".');
                this.next();
                if (this.tok.t === "id" && !this.isOp(":")) this.next();
                if (!this.isOp(":")) throw new KError("unsupported", "A companion object here must extend IntEntityClass, like: companion object : IntEntityClass<City>(Cities)", this.tok.line);
                this.next();
                const superName = this.qualified();
                const typeArgs = this.typeArgs();
                const superArgs = this.isOp("(") ? this.args() : [];
                companion = { superName, typeArgs, superArgs };
                if (this.isOp("{")) this.members();
            } else if (this.isId("val") || this.isId("var")) {
                const mutable = this.next().v === "var";
                const line = this.tok.line;
                const name = this.expectId("a property name");
                if (this.isOp(":")) this.skipType();
                if (this.isId("by")) {
                    this.next();
                    members.push({ name, mutable, override, delegate: this.expr(), line });
                } else if (this.isOp("=")) {
                    this.next();
                    members.push({ name, mutable, override, init: this.expr(), line });
                } else this.fail(`I expected "= value" or "by ..." after ${name}.`);
            } else if (this.isId("init")) {
                throw new KError("unsupported", "init { } blocks are not part of this game. Declare columns with val, one per line.", this.tok.line);
            } else if (this.isId("fun")) {
                throw new KError("unsupported", "Functions inside a table or entity are not part of this game. Put them next to fun main().", this.tok.line);
            } else this.fail(`I did not expect ${this.describe()} inside this block. Inside a table, write: val name = varchar("name", 50)`);
            this.skipSemis();
        }
        this.next();
        this.depth = saved;
        return { members, companion };
    }

    funDecl(): Decl {
        const line = this.next().line;
        const name = this.expectId("the function name");
        this.expectOp("(");
        const params: string[] = [];
        while (!this.isOp(")")) {
            params.push(this.expectId("a parameter name"));
            if (this.isOp(":")) this.skipType();
            if (this.isOp(",")) this.next();
        }
        this.next();
        if (this.isOp(":")) this.skipType();
        if (this.isOp("=")) {
            this.next();
            const e = this.expr();
            return { k: "fun", name, params, body: [{ k: "return", e, line }], line, trusted: this.trusted };
        }
        return { k: "fun", name, params, body: this.block(), line, trusted: this.trusted };
    }

    // ----- statements -----
    block(): Stmt[] {
        this.expectOp("{");
        const saved = this.depth;
        this.depth = 0;
        const out = this.stmts();
        this.expectOp("}");
        this.depth = saved;
        return out;
    }

    stmts(): Stmt[] {
        const out: Stmt[] = [];
        this.skipSemis();
        while (!this.isOp("}") && this.tok.t !== "eof") {
            out.push(this.stmt());
            this.skipSemis();
        }
        if (this.tok.t === "eof" && this.depth === 0 && this.toks.some((t) => t.v === "{")) {
            // the caller reports the missing brace when it expects "}"
        }
        return out;
    }

    stmt(): Stmt {
        const tk = this.tok;
        const line = tk.line;
        if (tk.t === "id") {
            if (UNSUPPORTED[tk.v] && (tk.v === "when" || tk.v === "while" || tk.v === "do")) throw new KError("unsupported", UNSUPPORTED[tk.v], line);
            if (tk.v === "val" || tk.v === "var") {
                this.next();
                if (this.isOp("(")) throw new KError("unsupported", "Destructuring like val (a, b) = pair is not part of this game. Use pair.first and pair.second.", line);
                const name = this.expectId("a variable name");
                if (this.isOp(":")) this.skipType();
                this.expectOp("=");
                return { k: "val", name, mutable: tk.v === "var", init: this.expr(), line };
            }
            if (tk.v === "for") {
                this.next();
                this.expectOp("(");
                this.depth++;
                if (this.isOp("(")) throw new KError("unsupported", "Destructuring in for loops is not part of this game.", line);
                const name = this.expectId("a loop variable");
                if (!this.isId("in")) this.fail('I expected "in" in this for loop: for (x in list) { ... }');
                this.next();
                const iter = this.expr();
                this.depth--;
                this.expectOp(")");
                return { k: "for", name, iter, body: this.body(), line };
            }
            if (tk.v === "try") {
                this.next();
                const body = this.block();
                let catchName: string | undefined;
                let catchType: string | undefined;
                let catchBody: Stmt[] | undefined;
                let fin: Stmt[] | undefined;
                if (this.isId("catch")) {
                    this.next();
                    this.expectOp("(");
                    catchName = this.expectId("the exception name");
                    this.expectOp(":");
                    catchType = this.qualified();
                    this.expectOp(")");
                    catchBody = this.block();
                }
                if (this.isId("finally")) {
                    this.next();
                    fin = this.block();
                }
                if (!catchBody && !fin) this.fail('A "try" needs a catch or finally block.');
                return { k: "try", body, catchName, catchType, catchBody, fin, line };
            }
            if (tk.v === "throw") {
                this.next();
                return { k: "throw", e: this.expr(), line };
            }
            if (tk.v === "return") {
                this.next();
                if (this.tok.nl || this.isOp("}")) return { k: "return", line };
                return { k: "return", e: this.expr(), line };
            }
            if (tk.v === "fun" || tk.v === "class" || tk.v === "object") throw new KError("unsupported", "Declare functions, classes and tables at the top of the file, outside fun main().", line);
        }
        const e = this.expr();
        if (this.tok.t === "op" && (this.tok.v === "=" || this.tok.v === "+=" || this.tok.v === "-=") && !this.brk) {
            const op = this.next().v;
            return { k: "assign", target: e, op, value: this.expr(), line };
        }
        return { k: "expr", e, line };
    }

    body(): Stmt[] {
        if (this.isOp("{")) return this.block();
        return [this.stmt()];
    }

    // ----- expressions -----
    expr(): Expr {
        return this.disj();
    }
    disj(): Expr {
        let l = this.conj();
        while (this.isOp("||") && !this.brkOp()) {
            const line = this.next().line;
            l = this.mk("bin", line, { op: "||", l, r: this.conj() });
        }
        return l;
    }
    /** operators that may start a new line: && || ?: . ?. */
    brkOp() {
        return false;
    }
    conj(): Expr {
        let l = this.equality();
        while (this.isOp("&&")) {
            const line = this.next().line;
            l = this.mk("bin", line, { op: "&&", l, r: this.equality() });
        }
        return l;
    }
    equality(): Expr {
        let l = this.comparison();
        while ((this.isOp("==") || this.isOp("!=")) && !this.brk) {
            const t = this.next();
            l = this.mk("bin", t.line, { op: t.v, l, r: this.comparison() });
        }
        return l;
    }
    comparison(): Expr {
        let l = this.namedChecks();
        while ((this.isOp("<") || this.isOp(">") || this.isOp("<=") || this.isOp(">=")) && !this.brk) {
            const t = this.next();
            l = this.mk("bin", t.line, { op: t.v, l, r: this.namedChecks() });
        }
        return l;
    }
    namedChecks(): Expr {
        let l = this.elvis();
        while (this.isId("in") && !this.brk) {
            const t = this.next();
            l = this.mk("bin", t.line, { op: "in", l, r: this.elvis() });
        }
        if (this.isId("is") || this.isId("as")) throw new KError("unsupported", "`is` and `as` type checks are not part of this game.", this.tok.line);
        return l;
    }
    elvis(): Expr {
        let l = this.infix();
        while (this.isOp("?:")) {
            const t = this.next();
            l = this.mk("bin", t.line, { op: "?:", l, r: this.infix() });
        }
        return l;
    }
    infix(): Expr {
        let l = this.range();
        while (this.tok.t === "id" && !KEYWORDS.has(this.tok.v) && !this.brk) {
            const t = this.next();
            l = this.mk("infix", t.line, { name: t.v, l, r: this.range() });
        }
        return l;
    }
    range(): Expr {
        const l = this.additive();
        if (this.isOp("..") && !this.brk) {
            const t = this.next();
            return this.mk("bin", t.line, { op: "..", l, r: this.additive() });
        }
        return l;
    }
    additive(): Expr {
        let l = this.mult();
        while ((this.isOp("+") || this.isOp("-")) && !this.brk) {
            const t = this.next();
            l = this.mk("bin", t.line, { op: t.v, l, r: this.mult() });
        }
        return l;
    }
    mult(): Expr {
        let l = this.unary();
        while ((this.isOp("*") || this.isOp("/") || this.isOp("%")) && !this.brk) {
            const t = this.next();
            l = this.mk("bin", t.line, { op: t.v, l, r: this.unary() });
        }
        return l;
    }
    unary(): Expr {
        if (this.isOp("!") || this.isOp("-")) {
            const t = this.next();
            return this.mk("un", t.line, { op: t.v, e: this.unary() });
        }
        if (this.isOp("++") || this.isOp("--")) throw new KError("unsupported", "++ and -- are not part of this game. Use x += 1.", this.tok.line);
        return this.postfix();
    }

    args(): Arg[] {
        this.expectOp("(");
        this.depth++;
        const out: Arg[] = [];
        while (!this.isOp(")")) {
            if (this.tok.t === "eof") this.fail('A ")" is missing: this call never closes.');
            let name: string | undefined;
            if (this.tok.t === "id" && this.isOp("=", this.peek())) {
                name = this.next().v;
                this.next();
            }
            out.push({ name, value: this.expr() });
            if (this.isOp(",")) this.next();
            else if (!this.isOp(")")) this.fail(`I expected "," or ")" here, but found ${this.describe()}. Did you forget a comma or a bracket?`);
        }
        this.depth--;
        this.next();
        return out;
    }

    isLambdaStart() {
        // { a, b -> ...  or  { -> ... }
        let q = this.p + 1;
        if (this.isOp("->", this.toks[q])) return true;
        while (this.toks[q].t === "id" && (this.isOp(",", this.toks[q + 1]) || this.isOp("->", this.toks[q + 1]))) {
            if (this.isOp("->", this.toks[q + 1])) return true;
            q += 2;
        }
        return false;
    }

    lambda(): Expr {
        const line = this.tok.line;
        this.expectOp("{");
        const saved = this.depth;
        this.depth = 0;
        const params: string[] = [];
        if (this.isLambdaStart()) {
            while (!this.isOp("->")) {
                params.push(this.expectId("a lambda parameter"));
                if (this.isOp(",")) this.next();
            }
            this.next();
        } else if (this.isOp("(") ) {
            // { (a, b) -> ...
            let q = this.p + 1;
            while (this.toks[q] && !this.isOp(")", this.toks[q])) q++;
            if (this.isOp("->", this.toks[q + 1])) throw new KError("unsupported", "Destructuring like { (a, b) -> ... } is not part of this game. Use { it.first } and { it.second }.", line);
        }
        const body = this.stmts();
        this.expectOp("}");
        this.depth = saved;
        return this.mk("lambda", line, { params, body });
    }

    postfix(): Expr {
        let e = this.primary();
        for (;;) {
            const tk = this.tok;
            if (tk.t !== "op") break;
            const dotOnNewLine = (tk.v === "." || tk.v === "?.") && true; // a leading dot continues the chain
            if (tk.v === "." || tk.v === "?.") {
                void dotOnNewLine;
                this.next();
                const name = this.expectId("a member name after the dot");
                e = this.mk("member", tk.line, { obj: e, name, safe: tk.v === "?." });
            } else if (tk.v === "::" && !this.brk) {
                throw new KError("unsupported", "Only references like City::users are supported (a class name before ::).", tk.line);
            } else if (tk.v === "<" && !this.brk && (e.k === "name" || e.k === "member") && this.genericCallAhead()) {
                this.typeArgs();
            } else if (tk.v === "(" && !this.brk) {
                const args = this.args();
                let lam: Expr | undefined;
                if (this.isOp("{") && !this.tok.nl) lam = this.lambda();
                e = this.mk("call", tk.line, { fn: e, args, lambda: lam });
            } else if (tk.v === "{" && !this.tok.nl && (e.k === "name" || e.k === "member" || e.k === "call") && this.lambdaAllowed) {
                e = this.mk("call", tk.line, { fn: e, args: [], lambda: this.lambda() });
            } else if (tk.v === "[" && !this.brk) {
                this.next();
                this.depth++;
                const args: Expr[] = [];
                while (!this.isOp("]")) {
                    args.push(this.expr());
                    if (this.isOp(",")) this.next();
                }
                this.depth--;
                this.next();
                e = this.mk("index", tk.line, { obj: e, args });
            } else if (tk.v === "!" && this.isOp("!", this.peek()) && !this.brk) {
                throw new KError("unsupported", "The !! operator is not part of this game.", tk.line);
            } else break;
        }
        return e;
    }
    lambdaAllowed = true;

    /** f<Int>(...): type arguments before a call's parenthesis */
    genericCallAhead() {
        let q = this.p + 1;
        let d = 1;
        while (this.toks[q] && d > 0) {
            const t = this.toks[q];
            if (t.t === "id" || this.isOp(",", t) || this.isOp("?", t) || this.isOp(".", t)) q++;
            else if (this.isOp("<", t) || this.isOp(">", t)) {
                d += this.isOp("<", t) ? 1 : -1;
                q++;
            }
            else return false;
        }
        return d === 0 && this.isOp("(", this.toks[q]);
    }

    primary(): Expr {
        const tk = this.tok;
        const line = tk.line;
        switch (tk.t) {
            case "int":
                this.next();
                return this.mk("int", line, { v: Number(tk.v) });
            case "long":
                this.next();
                return this.mk("int", line, { v: Number(tk.v), long: true });
            case "dbl":
                this.next();
                return this.mk("dbl", line, { v: Number(tk.v) });
            case "str": {
                this.next();
                const parts = tk.parts!.map((p) => (typeof p === "string" ? p : subExpr(p.code, line, this.trusted)));
                return this.mk("str", line, { parts });
            }
            case "id": {
                if (tk.v === "true" || tk.v === "false") {
                    this.next();
                    return this.mk("bool", line, { v: tk.v === "true" });
                }
                if (tk.v === "null") {
                    this.next();
                    return this.mk("null", line, {});
                }
                if (tk.v === "this") {
                    this.next();
                    return this.mk("this", line, {});
                }
                if (tk.v === "if") return this.ifExpr();
                if (UNSUPPORTED[tk.v] && (tk.v === "when" || tk.v === "while")) throw new KError("unsupported", UNSUPPORTED[tk.v], line);
                if (tk.v === "object") throw new KError("unsupported", "Anonymous `object : ...` expressions are not part of this game.", line);
                if (KEYWORDS.has(tk.v) && tk.v !== "in") this.fail(`I did not expect "${tk.v}" here.`);
                this.next();
                if (this.isOp("::") && !this.brk) {
                    this.next();
                    return this.mk("ref", line, { cls: tk.v, name: this.expectId("a property name") });
                }
                return this.mk("name", line, { name: tk.v });
            }
            case "op": {
                if (tk.v === "(") {
                    this.next();
                    this.depth++;
                    const e = this.expr();
                    this.depth--;
                    this.expectOp(")");
                    return e;
                }
                if (tk.v === "{") return this.lambda();
                if (tk.v === "::") throw new KError("unsupported", "Function references like ::name are not part of this game. Use a lambda: { x -> ... }.", line);
                this.fail(`I did not expect ${this.describe()} here. Is something missing before it?`);
                break;
            }
            default:
                this.fail(`I did not expect ${this.describe()} here. Is the code finished?`);
        }
        return this.fail("unreachable");
    }

    ifExpr(): Expr {
        const line = this.next().line;
        this.expectOp("(");
        this.depth++;
        const cond = this.expr();
        this.depth--;
        this.expectOp(")");
        const savedLam = this.lambdaAllowed;
        const then = this.body();
        this.lambdaAllowed = savedLam;
        let els: Stmt[] | undefined;
        if (this.isId("else")) {
            this.next();
            els = this.isId("if") ? [{ k: "expr", e: this.ifExpr(), line: this.tok.line }] : this.body();
        }
        return this.mk("if", line, { cond, then, else: els });
    }
}

function subExpr(code: string, line: number, trusted: boolean): Expr {
    const p = new Parser(lex(code, line), trusted);
    const e = p.expr();
    if (p.tok.t !== "eof") throw new KError("syntax", `I could not read this part of the string: \${${code}}`, line);
    return e;
}

/** Read a whole Kotlin file. Statements are only allowed inside functions, like in real Kotlin. */
export function parseProgram(src: string, trusted = false): Program {
    const p = new Parser(lex(src), trusted);
    return p.program();
}
