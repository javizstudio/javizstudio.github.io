// A small reader for the part of Java that Spring Security configuration uses.
// It turns source text into a syntax tree. It does not run anything and it does not understand all of Java:
// anything outside the subset gives a friendly error with a line number.

export class JavaError extends Error {
    constructor(
        message: string,
        public line: number,
        public file = "",
    ) {
        super(message);
    }
}

type Tok = { t: "id" | "str" | "num" | "p" | "eof"; v: string; line: number; start: number; end: number };

export type Expr =
    | { k: "str"; v: string; line: number }
    | { k: "num"; v: number; line: number }
    | { k: "bool"; v: boolean; line: number }
    | { k: "null"; line: number }
    | { k: "name"; name: string; line: number }
    | { k: "field"; target: Expr; name: string; line: number }
    | { k: "call"; target: Expr | null; name: string; args: Expr[]; line: number }
    | { k: "new"; cls: string; args: Expr[]; line: number }
    | { k: "lambda"; params: string[]; body: Expr | Stmt[]; line: number }
    | { k: "mref"; target: string; name: string; line: number };

export type Stmt = { k: "return"; e: Expr | null; line: number } | { k: "decl"; type: string; name: string; e: Expr; line: number } | { k: "expr"; e: Expr; line: number };

export type Annotation = { name: string; args: { name?: string; value: Expr }[]; line: number };
export type Param = { type: string; name: string; annotations: Annotation[] };
export type Member =
    | { kind: "method"; annotations: Annotation[]; name: string; retType: string; params: Param[]; body: Stmt[] | null; bodyText: string; line: number }
    | { kind: "field"; annotations: Annotation[]; type: string; name: string; line: number };
export type ClassDecl = { name: string; annotations: Annotation[]; implementsList: string[]; extendsName: string | null; members: Member[]; line: number };
export type JavaFile = { classes: ClassDecl[] };

const PUNCT3 = ["..."];
const PUNCT2 = ["->", "::", "==", "!=", "&&", "||", "<=", ">=", "++", "--", "+=", "-="];

function tokenize(src: string): Tok[] {
    const out: Tok[] = [];
    let i = 0;
    let line = 1;
    const n = src.length;
    while (i < n) {
        const c = src[i];
        if (c === "\n") {
            line++;
            i++;
        } else if (c === " " || c === "\t" || c === "\r") {
            i++;
        } else if (c === "/" && src[i + 1] === "/") {
            while (i < n && src[i] !== "\n") i++;
        } else if (c === "/" && src[i + 1] === "*") {
            const startLine = line;
            i += 2;
            while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
                if (src[i] === "\n") line++;
                i++;
            }
            if (i >= n) throw new JavaError("This comment starts with /* but never ends with */.", startLine);
            i += 2;
        } else if (c === '"') {
            const start = i;
            const startLine = line;
            if (src.startsWith('"""', i)) throw new JavaError('Text blocks ("""...""") are not supported in this lab. Use a normal "string".', line);
            i++;
            let v = "";
            while (i < n && src[i] !== '"') {
                if (src[i] === "\n") throw new JavaError('This string starts with " but is not closed on the same line.', startLine);
                if (src[i] === "\\") {
                    const e = src[i + 1];
                    v += e === "n" ? "\n" : e === "t" ? "\t" : e;
                    i += 2;
                } else v += src[i++];
            }
            if (i >= n) throw new JavaError('This string starts with " but is never closed.', startLine);
            i++;
            out.push({ t: "str", v, line: startLine, start, end: i });
        } else if (c === "'") {
            let j = i + 1;
            while (j < n && src[j] !== "'" && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
            if (src[j] !== "'") throw new JavaError("This character literal is not closed.", line);
            out.push({ t: "str", v: src.slice(i + 1, j), line, start: i, end: j + 1 });
            i = j + 1;
        } else if (/[0-9]/.test(c)) {
            const start = i;
            while (i < n && /[0-9_.]/.test(src[i])) i++;
            if (/[LlFfDd]/.test(src[i] ?? "")) i++;
            out.push({ t: "num", v: src.slice(start, i).replace(/_/g, ""), line, start, end: i });
        } else if (/[A-Za-z_$]/.test(c)) {
            const start = i;
            while (i < n && /[A-Za-z0-9_$]/.test(src[i])) i++;
            out.push({ t: "id", v: src.slice(start, i), line, start, end: i });
        } else {
            const three = src.slice(i, i + 3);
            const two = src.slice(i, i + 2);
            if (PUNCT3.includes(three)) {
                out.push({ t: "p", v: three, line, start: i, end: i + 3 });
                i += 3;
            } else if (PUNCT2.includes(two)) {
                out.push({ t: "p", v: two, line, start: i, end: i + 2 });
                i += 2;
            } else if ("(){}[];,.@<>=?!:+-*/&|%".includes(c)) {
                out.push({ t: "p", v: c, line, start: i, end: i + 1 });
                i++;
            } else {
                throw new JavaError(`I do not understand the character "${c}".`, line);
            }
        }
    }
    out.push({ t: "eof", v: "", line, start: n, end: n });
    return out;
}

const MODIFIERS = new Set(["public", "private", "protected", "static", "final", "abstract", "synchronized", "default", "transient", "volatile"]);

class Parser {
    toks: Tok[];
    pos = 0;
    constructor(
        private src: string,
        private skipBodies: boolean,
    ) {
        this.toks = tokenize(src);
    }
    get cur() {
        return this.toks[this.pos];
    }
    peek(o = 1) {
        return this.toks[Math.min(this.pos + o, this.toks.length - 1)];
    }
    is(v: string) {
        const c = this.cur;
        return c.t !== "str" && c.t !== "eof" && c.v === v;
    }
    isAt(o: number, v: string) {
        const c = this.peek(o);
        return c.t !== "str" && c.t !== "eof" && c.v === v;
    }
    eat(v: string) {
        if (this.is(v)) {
            this.pos++;
            return true;
        }
        return false;
    }
    fail(msg: string, tok = this.cur): never {
        throw new JavaError(msg, tok.line);
    }
    expect(v: string, why = "") {
        if (!this.eat(v)) {
            const c = this.cur;
            const found = c.t === "eof" ? "the end of the file" : c.t === "str" ? "a string" : `"${c.v}"`;
            // Report a missing ; or ) on the line where the previous token ended: that is where the Java compiler points.
            const at = (v === ";" || v === ")") && this.pos > 0 ? this.toks[this.pos - 1] : c;
            this.fail(`Expected "${v}"${why ? " " + why : ""} but found ${found}.`, at);
        }
    }
    ident(what = "a name"): string {
        const c = this.cur;
        if (c.t !== "id") this.fail(`Expected ${what} but found ${c.t === "eof" ? "the end of the file" : `"${c.v}"`}.`);
        this.pos++;
        return c.v;
    }

    // ---------- file and class ----------
    file(): JavaFile {
        const classes: ClassDecl[] = [];
        if (this.is("package")) {
            while (!this.is(";") && this.cur.t !== "eof") this.pos++;
            this.expect(";");
        }
        while (this.is("import")) {
            while (!this.is(";") && this.cur.t !== "eof") this.pos++;
            this.expect(";", "at the end of the import");
        }
        while (this.cur.t !== "eof") {
            if (this.eat(";")) continue;
            classes.push(this.classDecl());
        }
        return { classes };
    }

    annotations(): Annotation[] {
        const out: Annotation[] = [];
        while (this.is("@") && !(this.peek().v === "interface")) {
            const line = this.cur.line;
            this.pos++;
            let name = this.ident("an annotation name");
            while (this.is(".")) {
                this.pos++;
                name = this.ident();
            }
            const args: Annotation["args"] = [];
            if (this.eat("(")) {
                while (!this.is(")")) {
                    if (this.cur.t === "id" && this.isAt(1, "=")) {
                        const an = this.ident();
                        this.pos++;
                        args.push({ name: an, value: this.expr() });
                    } else args.push({ value: this.expr() });
                    if (!this.eat(",")) break;
                }
                this.expect(")", `to close @${name}(`);
            }
            out.push({ name, args, line });
        }
        return out;
    }

    modifiers() {
        while (this.cur.t === "id" && MODIFIERS.has(this.cur.v)) this.pos++;
    }

    type(): string {
        let s = this.ident("a type");
        while (this.is(".") && this.peek().t === "id") {
            this.pos++;
            s += "." + this.ident();
        }
        if (this.is("<")) {
            let depth = 0;
            do {
                if (this.is("<")) depth++;
                else if (this.is(">")) depth--;
                else if (this.cur.t === "eof" || this.is(";") || this.is("{") || this.is("(")) this.fail("This generic type <...> is not closed.");
                this.pos++;
            } while (depth > 0);
        }
        while (this.is("[") && this.isAt(1, "]")) this.pos += 2;
        if (this.is("...")) this.pos++;
        return s.split(".").pop()!;
    }

    classDecl(): ClassDecl {
        const annotations = this.annotations();
        this.modifiers();
        const line = this.cur.line;
        if (this.is("interface") || this.is("enum") || this.is("record")) this.fail(`"${this.cur.v}" types are not supported in this lab. Write a plain class.`);
        if (!this.eat("class")) this.fail(`Expected "class" here, but found "${this.cur.v}". This lab reads one or more plain classes.`);
        const name = this.ident("the class name");
        let extendsName: string | null = null;
        const implementsList: string[] = [];
        if (this.eat("extends")) extendsName = this.type();
        if (this.eat("implements")) {
            do implementsList.push(this.type());
            while (this.eat(","));
        }
        this.expect("{", "to open the class body");
        const members: Member[] = [];
        while (!this.is("}")) {
            if (this.cur.t === "eof") this.fail(`The class ${name} is missing its closing "}".`, this.toks[this.toks.length - 2] ?? this.cur);
            if (this.eat(";")) continue;
            members.push(this.member(name));
        }
        this.expect("}");
        return { name, annotations, implementsList, extendsName, members, line };
    }

    member(className: string): Member {
        const annotations = this.annotations();
        this.modifiers();
        const line = this.cur.line;
        if (this.is("class") || this.is("interface") || this.is("enum") || this.is("record")) this.fail("Classes inside classes are not supported in this lab. Put each class in its own file.");
        if (this.is("{")) this.fail("Initializer blocks are not supported in this lab.");
        const isCtor = this.cur.t === "id" && this.cur.v === className && this.isAt(1, "(");
        const type = isCtor ? "" : this.type();
        const name = this.ident("a member name");
        if (this.eat("(")) {
            const params: Param[] = [];
            while (!this.is(")")) {
                const pa = this.annotations();
                this.modifiers();
                const pt = this.type();
                params.push({ type: pt, name: this.ident("a parameter name"), annotations: pa });
                if (!this.eat(",")) break;
            }
            this.expect(")", "to close the parameter list");
            if (this.eat("throws")) {
                do this.type();
                while (this.eat(","));
            }
            if (this.eat(";")) return { kind: "method", annotations, name, retType: type, params, body: null, bodyText: "", line };
            if (!this.is("{")) this.fail(`Expected "{" to start the body of ${name}() but found "${this.cur.v}".`);
            const open = this.cur;
            let body: Stmt[] | null = null;
            let bodyText = "";
            if (this.skipBodies && !annotations.some((a) => a.name === "Bean")) {
                const start = this.pos;
                this.skipBlock();
                bodyText = this.src.slice(this.toks[start].start, this.toks[this.pos - 1].end);
            } else {
                body = this.block();
                bodyText = this.src.slice(open.start, this.toks[this.pos - 1].end);
            }
            return { kind: "method", annotations, name, retType: type, params, body, bodyText, line };
        }
        // a field: skip the initializer
        if (this.eat("=")) {
            let depth = 0;
            while (this.cur.t !== "eof" && !(depth === 0 && this.is(";"))) {
                if (this.is("(") || this.is("{") || this.is("[")) depth++;
                if (this.is(")") || this.is("}") || this.is("]")) depth--;
                this.pos++;
            }
        }
        this.expect(";", "at the end of the field");
        return { kind: "field", annotations, type, name, line };
    }

    skipBlock() {
        const open = this.cur;
        this.expect("{");
        let depth = 1;
        while (depth > 0) {
            if (this.cur.t === "eof") this.fail('This "{" is never closed.', open);
            if (this.is("{")) depth++;
            else if (this.is("}")) depth--;
            this.pos++;
        }
    }

    // ---------- statements ----------
    block(): Stmt[] {
        const open = this.cur;
        this.expect("{");
        const out: Stmt[] = [];
        while (!this.is("}")) {
            if (this.cur.t === "eof") this.fail('This "{" is never closed.', open);
            if (this.eat(";")) continue;
            out.push(this.stmt());
        }
        this.expect("}");
        return out;
    }

    stmt(): Stmt {
        const line = this.cur.line;
        if (this.is("if") || this.is("for") || this.is("while") || this.is("try") || this.is("switch") || this.is("throw")) {
            this.fail(`"${this.cur.v}" statements are not supported inside configuration code in this lab. Keep it to simple calls.`);
        }
        if (this.eat("return")) {
            if (this.eat(";")) return { k: "return", e: null, line };
            const e = this.expr();
            this.expect(";", "at the end of the return statement");
            return { k: "return", e, line };
        }
        while (this.is("final")) this.pos++;
        // declaration: Type name = expr;
        const save = this.pos;
        if (this.cur.t === "id") {
            try {
                const type = this.type();
                if (this.cur.t === "id" && (this.isAt(1, "=") || this.isAt(1, ";"))) {
                    const name = this.ident();
                    if (this.eat("=")) {
                        const e = this.expr();
                        this.expect(";", "at the end of the line");
                        return { k: "decl", type, name, e, line };
                    }
                    this.fail(`The variable ${name} needs a value (use = ...).`);
                }
            } catch (err) {
                if (!(err instanceof JavaError) || this.pos > save + 40) throw err;
            }
            this.pos = save;
        }
        const e = this.expr();
        this.expect(";", "at the end of the line");
        return { k: "expr", e, line };
    }

    // ---------- expressions ----------
    args(): Expr[] {
        const out: Expr[] = [];
        while (!this.is(")")) {
            out.push(this.expr());
            if (!this.eat(",")) break;
        }
        return out;
    }

    isLambdaParen(): boolean {
        // ( a, b ) ->   or   ( ) ->
        let i = this.pos + 1;
        while (this.toks[i] && (this.toks[i].t === "id" || this.toks[i].v === ",") && this.toks[i].t !== "eof") i++;
        return this.toks[i]?.v === ")" && this.toks[i + 1]?.v === "->";
    }

    expr(): Expr {
        const e = this.primary();
        if (this.is("+") || this.is("-") || this.is("*") || this.is("/") || this.is("&&") || this.is("||") || this.is("==") || this.is("!=") || this.is("?")) {
            this.fail(`The operator "${this.cur.v}" is not supported in configuration code in this lab. Use plain values.`);
        }
        return e;
    }

    primary(): Expr {
        const c = this.cur;
        const line = c.line;
        let e: Expr;
        if (c.t === "str") {
            this.pos++;
            e = { k: "str", v: c.v, line };
        } else if (c.t === "num") {
            this.pos++;
            const v = Number(c.v.replace(/[LlFfDd]$/, ""));
            if (Number.isNaN(v)) this.fail(`I cannot read the number ${c.v}.`, c);
            e = { k: "num", v, line };
        } else if (this.is("(")) {
            if (this.isLambdaParen()) {
                this.pos++;
                const params: string[] = [];
                while (!this.is(")")) {
                    params.push(this.ident());
                    if (!this.eat(",")) break;
                }
                this.expect(")");
                this.expect("->");
                return this.lambdaBody(params, line);
            }
            this.pos++;
            e = this.expr();
            this.expect(")", "to close the bracket");
        } else if (c.t === "id") {
            if (c.v === "new") {
                this.pos++;
                const cls = this.type();
                if (this.is("[")) this.fail("Arrays (new X[]) are not supported in this lab. Pass the values directly, for example hasAnyRole(\"A\", \"B\").");
                this.expect("(", `after new ${cls}`);
                const args = this.args();
                this.expect(")", `to close new ${cls}(`);
                if (this.is("{")) this.fail("Anonymous classes are not supported in this lab. Write a small named class or use a method that returns the value.");
                e = { k: "new", cls, args, line };
            } else if (c.v === "true" || c.v === "false") {
                this.pos++;
                e = { k: "bool", v: c.v === "true", line };
            } else if (c.v === "null") {
                this.pos++;
                e = { k: "null", line };
            } else if (this.isAt(1, "->")) {
                this.pos += 2;
                return this.lambdaBody([c.v], line);
            } else if (this.isAt(1, "(")) {
                this.pos += 2;
                const args = this.args();
                this.expect(")", `to close ${c.v}(`);
                e = { k: "call", target: null, name: c.v, args, line };
            } else {
                this.pos++;
                e = { k: "name", name: c.v, line };
            }
        } else {
            this.fail(c.t === "eof" ? "The code ends too early. Something is missing." : `I did not expect "${c.v}" here.`);
        }
        // postfix: .name, .call(...), ::name
        for (;;) {
            if (this.is(".")) {
                this.pos++;
                if (this.is("<")) this.fail("Explicit generic method calls like .<T>name() are not supported in this lab.");
                const nameTok = this.cur;
                const name = this.ident("a method name after the dot");
                if (this.eat("(")) {
                    const args = this.args();
                    this.expect(")", `to close ${name}(`);
                    e = { k: "call", target: e, name, args, line: nameTok.line };
                } else e = { k: "field", target: e, name, line: nameTok.line };
            } else if (this.is("::")) {
                this.pos++;
                const name = this.is("new") ? (this.pos++, "new") : this.ident();
                if (e.k !== "name" && e.k !== "field") this.fail("A method reference needs a class name before ::");
                e = { k: "mref", target: e.k === "name" ? e.name : e.name, name, line };
            } else break;
        }
        return e;
    }

    lambdaBody(params: string[], line: number): Expr {
        if (this.is("{")) return { k: "lambda", params, body: this.block(), line };
        return { k: "lambda", params, body: this.expr(), line };
    }
}

/** Read one Java file. Method bodies of methods without @Bean are skipped (their text is kept). */
export function parseJava(src: string, fileName = ""): JavaFile {
    try {
        return new Parser(src.replace(/\r\n/g, "\n"), true).file();
    } catch (e) {
        if (e instanceof JavaError) {
            e.file = fileName;
            throw e;
        }
        throw e;
    }
}

export const fmtJavaError = (e: JavaError) => `${e.file || "Java"}:${e.line}: ${e.message}`;
