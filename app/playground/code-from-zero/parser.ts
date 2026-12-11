// A small recursive-descent parser for the part of JavaScript this course teaches.

import { ZeroError } from "./errors";
import { tokenize, type Token } from "./lexer";

export type Expr =
    | { type: "num"; value: number; line: number }
    | { type: "str"; value: string; line: number }
    | { type: "lit"; value: boolean | null; line: number }
    | { type: "tpl"; parts: (string | Expr)[]; line: number }
    | { type: "id"; name: string; line: number }
    | { type: "array"; items: (Expr | { spread: Expr })[]; line: number }
    | { type: "object"; props: ({ key: string | Expr; value: Expr } | { spread: Expr })[]; line: number }
    | { type: "fn"; name: string; params: { name: string; init?: Expr }[]; body: Stmt[] | Expr; arrow: boolean; line: number }
    | { type: "unary"; op: string; arg: Expr; line: number }
    | { type: "update"; op: "++" | "--"; prefix: boolean; target: Expr; line: number }
    | { type: "binary"; op: string; left: Expr; right: Expr; line: number }
    | { type: "logical"; op: string; left: Expr; right: Expr; line: number }
    | { type: "assign"; op: string; target: Expr; value: Expr; line: number }
    | { type: "cond"; test: Expr; yes: Expr; no: Expr; line: number }
    | { type: "call"; callee: Expr; args: (Expr | { spread: Expr })[]; line: number }
    | { type: "member"; obj: Expr; prop: string; optional: boolean; line: number }
    | { type: "index"; obj: Expr; index: Expr; optional: boolean; line: number };

export type Stmt =
    | { type: "var"; kind: "let" | "const" | "var"; decls: { name: string; init?: Expr; line: number }[]; line: number }
    | { type: "expr"; expr: Expr; line: number }
    | { type: "if"; test: Expr; yes: Stmt; no?: Stmt; line: number }
    | { type: "for"; init?: Stmt; test?: Expr; update?: Expr; body: Stmt; line: number }
    | { type: "forof"; kind: "let" | "const" | "var"; name: string; iter: Expr; body: Stmt; line: number }
    | { type: "forin"; kind: "let" | "const" | "var"; name: string; obj: Expr; body: Stmt; line: number }
    | { type: "while"; test: Expr; body: Stmt; line: number }
    | { type: "return"; arg?: Expr; line: number }
    | { type: "break"; line: number }
    | { type: "continue"; line: number }
    | { type: "block"; body: Stmt[]; line: number }
    | { type: "funcdecl"; name: string; fn: Extract<Expr, { type: "fn" }>; line: number }
    | { type: "empty"; line: number };

export type Program = { body: Stmt[]; declared: Set<string> };

const ASSIGN_OPS = new Set(["=", "+=", "-=", "*=", "/=", "%=", "**="]);

class Parser {
    toks: Token[];
    p = 0;
    declared: Set<string>;
    fnDepth = 0;
    loopDepth = 0;
    constructor(toks: Token[], declared: Set<string>) {
        this.toks = toks;
        this.declared = declared;
    }

    get tok() {
        return this.toks[this.p];
    }
    peek(k = 1) {
        return this.toks[Math.min(this.p + k, this.toks.length - 1)];
    }
    is(v: string) {
        const t = this.tok;
        return (t.t === "op" || t.t === "kw") && t.v === v;
    }
    eat(v: string) {
        if (this.is(v)) {
            this.p++;
            return true;
        }
        return false;
    }
    describe(t: Token) {
        if (t.t === "eof") return "the end of your program";
        if (t.t === "str") return `the text "${t.v}"`;
        if (t.t === "num") return `the number ${t.v}`;
        if (t.t === "tpl") return "a piece of backtick text";
        return `"${t.v}"`;
    }
    fail(expected: string, means?: string): never {
        const t = this.tok;
        if (t.t === "eof") {
            throw new ZeroError(
                "unexpected-end",
                this.toks[this.p - 1]?.line ?? 1,
                `Your program ends too soon. I was still waiting for ${expected}.`,
                means ?? "Something was opened but never closed. Every ( needs a ), every { needs a } and every [ needs a ]. Check the end of your code.",
            );
        }
        throw new ZeroError("syntax", t.line, `On line ${t.line} I found ${this.describe(t)}, but I expected ${expected}.`, means ?? "JavaScript reads code a bit like a sentence. A word or a symbol is missing or in the wrong place here. Look at this line and the one just above it.");
    }
    expect(v: string, what?: string) {
        if (!this.eat(v)) {
            const closing: Record<string, string> = {
                ")": "Every ( needs a matching ). Check that each bracket you open is closed.",
                "}": "Every { needs a matching }. Check that each curly bracket you open is closed.",
                "]": "Every [ needs a matching ]. Check that each square bracket you open is closed.",
            };
            this.fail(what ?? `"${v}"`, closing[v]);
        }
    }
    ident(what = "a name"): string {
        const t = this.tok;
        if (t.t === "id" || (t.t === "kw" && t.v === "of")) {
            this.p++;
            return t.v;
        }
        if (t.t === "kw" && ["let", "const", "var", "function", "return", "if", "else", "for", "while", "break", "continue", "typeof", "true", "false", "null", "in"].includes(t.v)) {
            throw new ZeroError("syntax", t.line, `"${t.v}" is a special word in JavaScript, so it cannot be used as a name (line ${t.line}).`, "Some words already have a job in the language. Pick a different name for your box.");
        }
        return this.fail(what);
    }
    endStatement() {
        if (this.eat(";")) return;
        const t = this.tok;
        if (t.t === "eof" || t.nl || (t.t === "op" && t.v === "}")) return;
        this.fail('a ";" or the end of the line', "Each instruction should end at the end of the line (or with a semicolon). Two instructions on one line need a ; between them. A comma or an operator may be missing.");
    }

    program(): Program {
        const body: Stmt[] = [];
        while (this.tok.t !== "eof") body.push(this.statement());
        return { body, declared: this.declared };
    }

    block(): Stmt[] {
        this.expect("{");
        const body: Stmt[] = [];
        while (!this.is("}")) {
            if (this.tok.t === "eof") this.fail('a "}" to close the block', "A { was opened but never closed. Every { needs a } at the end of the block.");
            body.push(this.statement());
        }
        this.expect("}");
        return body;
    }

    statement(): Stmt {
        const t = this.tok;
        const line = t.line;
        if (t.t === "op") {
            if (t.v === "{") return { type: "block", body: this.block(), line };
            if (t.v === ";") {
                this.p++;
                return { type: "empty", line };
            }
            if (t.v === "}") {
                throw new ZeroError("syntax", line, `There is a } on line ${line} that does not match any {.`, "A } closes a block that a { opened. There is one } too many here, or a { is missing earlier.");
            }
        }
        if (t.t === "kw") {
            switch (t.v) {
                case "let":
                case "const":
                case "var": {
                    const s = this.varDecl();
                    this.endStatement();
                    return s;
                }
                case "function": {
                    if (this.peek().t === "id") {
                        this.p++;
                        const name = this.ident();
                        this.declared.add(name);
                        const fn = this.functionRest(name, line);
                        return { type: "funcdecl", name, fn, line };
                    }
                    break;
                }
                case "if":
                    return this.ifStmt();
                case "for":
                    return this.forStmt();
                case "while": {
                    this.p++;
                    this.expect("(");
                    const test = this.condition("while");
                    this.expect(")");
                    this.loopDepth++;
                    const body = this.statement();
                    this.loopDepth--;
                    return { type: "while", test, body, line };
                }
                case "return": {
                    if (this.fnDepth === 0) throw new ZeroError("wrong-use", line, `"return" on line ${line} is outside of a function.`, "return hands a result back from a function. It only works inside a function's { } block.");
                    this.p++;
                    let arg: Expr | undefined;
                    const n = this.tok;
                    if (!(n.t === "eof" || n.nl || (n.t === "op" && (n.v === ";" || n.v === "}")))) arg = this.expression();
                    this.endStatement();
                    return { type: "return", arg, line };
                }
                case "break":
                case "continue": {
                    if (this.loopDepth === 0) throw new ZeroError("wrong-use", line, `"${t.v}" on line ${line} is outside of a loop.`, `${t.v} only makes sense inside a loop (for or while).`);
                    this.p++;
                    this.endStatement();
                    return { type: t.v, line } as Stmt;
                }
                case "else":
                    throw new ZeroError("syntax", line, `"else" on line ${line} has no "if" before it.`, "else must come right after the } of an if block: if (...) { ... } else { ... }. Check that the if is just above and that no line sits between them.");
            }
        }
        const expr = this.expression();
        this.endStatement();
        return { type: "expr", expr, line };
    }

    varDecl(): Extract<Stmt, { type: "var" }> {
        const line = this.tok.line;
        const kind = this.tok.v as "let" | "const" | "var";
        this.p++;
        const decls: { name: string; init?: Expr; line: number }[] = [];
        do {
            const dl = this.tok.line;
            if (this.is("[") || this.is("{")) {
                throw new ZeroError("not-in-course", dl, "Unpacking a list or object into several names in one line is not used in this course.", "Create each box on its own line instead, for example: const first = list[0];");
            }
            const name = this.ident("a name for the box");
            this.declared.add(name);
            let init: Expr | undefined;
            if (this.eat("=")) {
                init = this.assignment();
                if (init.type === "fn" && !init.name) init.name = name;
            } else if (kind === "const") {
                throw new ZeroError("syntax", dl, `The box "${name}" is made with const, so it needs a value right away (line ${dl}).`, "const boxes can never change later, so they must be filled when they are made: const name = value;");
            }
            decls.push({ name, init, line: dl });
        } while (this.eat(","));
        return { type: "var", kind, decls, line };
    }

    condition(word: string): Expr {
        const start = this.tok;
        const e = this.expression();
        if (e.type === "assign" && e.op === "=") {
            throw new ZeroError(
                "equals-in-condition",
                start.line,
                `On line ${start.line} you wrote a single = inside the brackets of "${word}".`,
                "One = means \"put this value into the box\". To ask \"are these two the same?\" use three: ===. For example: if (age === 18).",
            );
        }
        return e;
    }

    ifStmt(): Stmt {
        const line = this.tok.line;
        this.p++;
        this.expect("(", '"(" after if');
        const test = this.condition("if");
        this.expect(")");
        const yes = this.statement();
        let no: Stmt | undefined;
        if (this.is("else")) {
            this.p++;
            no = this.statement();
        }
        return { type: "if", test, yes, no, line };
    }

    forStmt(): Stmt {
        const line = this.tok.line;
        this.p++;
        this.expect("(", '"(" after for');
        if ((this.is("let") || this.is("const") || this.is("var")) && (this.peek(2).v === "of" || this.peek(2).v === "in") && this.peek().t === "id") {
            const kind = this.tok.v as "let" | "const" | "var";
            this.p++;
            const name = this.ident();
            this.declared.add(name);
            const which = this.tok.v;
            this.p++;
            const iter = this.expression();
            this.expect(")");
            this.loopDepth++;
            const body = this.statement();
            this.loopDepth--;
            return which === "of" ? { type: "forof", kind, name, iter, body, line } : { type: "forin", kind, name, obj: iter, body, line };
        }
        let init: Stmt | undefined;
        if (!this.is(";")) {
            if (this.is("let") || this.is("const") || this.is("var")) init = this.varDecl();
            else init = { type: "expr", expr: this.expression(), line };
        }
        this.expect(";", 'a ";" after the start of the for loop');
        const test = this.is(";") ? undefined : this.condition("for");
        this.expect(";", 'a ";" after the check of the for loop');
        const update = this.is(")") ? undefined : this.expression();
        this.expect(")");
        this.loopDepth++;
        const body = this.statement();
        this.loopDepth--;
        return { type: "for", init, test, update, body, line };
    }

    functionRest(name: string, line: number): Extract<Expr, { type: "fn" }> {
        this.expect("(", '"(" after the function name');
        const params = this.params();
        this.fnDepth++;
        const savedLoop = this.loopDepth;
        this.loopDepth = 0;
        const body = this.block();
        this.loopDepth = savedLoop;
        this.fnDepth--;
        return { type: "fn", name, params, body, arrow: false, line };
    }

    params(): { name: string; init?: Expr }[] {
        const params: { name: string; init?: Expr }[] = [];
        if (!this.is(")")) {
            do {
                const name = this.ident("a name for the input");
                this.declared.add(name);
                let init: Expr | undefined;
                if (this.eat("=")) init = this.assignment();
                params.push({ name, init });
            } while (this.eat(","));
        }
        this.expect(")");
        return params;
    }

    // ---------- expressions ----------
    expression(): Expr {
        return this.assignment();
    }

    isArrowAhead(): boolean {
        // at "(": find the matching ")" and look for "=>"
        let depth = 0;
        for (let k = this.p; k < this.toks.length; k++) {
            const t = this.toks[k];
            if (t.t === "op" && (t.v === "(" || t.v === "[" || t.v === "{")) depth++;
            else if (t.t === "op" && (t.v === ")" || t.v === "]" || t.v === "}")) {
                depth--;
                if (depth === 0) {
                    const nx = this.toks[k + 1];
                    return !!nx && nx.t === "op" && nx.v === "=>";
                }
            } else if (t.t === "eof") return false;
        }
        return false;
    }

    arrowBody(params: { name: string; init?: Expr }[], line: number): Expr {
        this.expect("=>");
        this.fnDepth++;
        const savedLoop = this.loopDepth;
        this.loopDepth = 0;
        let body: Stmt[] | Expr;
        if (this.is("{")) body = this.block();
        else body = this.assignment();
        this.loopDepth = savedLoop;
        this.fnDepth--;
        return { type: "fn", name: "", params, body, arrow: true, line };
    }

    assignment(): Expr {
        const t = this.tok;
        if (t.t === "id" && this.peek().t === "op" && this.peek().v === "=>") {
            this.p++;
            this.declared.add(t.v);
            return this.arrowBody([{ name: t.v }], t.line);
        }
        if (t.t === "op" && t.v === "(" && this.isArrowAhead()) {
            this.p++;
            const params = this.params();
            return this.arrowBody(params, t.line);
        }
        const left = this.conditional();
        const op = this.tok;
        if (op.t === "op" && ASSIGN_OPS.has(op.v)) {
            if (left.type !== "id" && left.type !== "member" && left.type !== "index") {
                throw new ZeroError("bad-target", op.line, `You can only put a value into a named box (like price = 5), but line ${op.line} tries to put one somewhere else.`, "The left side of = must be the name of a box, or a part of a list or object, like list[0] or person.age.");
            }
            this.p++;
            const value = this.assignment();
            if (value.type === "fn" && !value.name && left.type === "id") value.name = left.name;
            return { type: "assign", op: op.v, target: left, value, line: op.line };
        }
        if (op.t === "op" && (op.v === "&&=" || op.v === "||=" || op.v === "??=")) {
            throw new ZeroError("not-in-course", op.line, `"${op.v}" is not used in this course.`, "Write it out in full with if or with && / || / ??.");
        }
        return left;
    }

    conditional(): Expr {
        const test = this.binary(0);
        if (this.is("?")) {
            const line = this.tok.line;
            this.p++;
            const yes = this.assignment();
            this.expect(":", 'a ":" in the ? : choice');
            const no = this.assignment();
            return { type: "cond", test, yes, no, line };
        }
        return test;
    }

    binary(minPrec: number): Expr {
        const PREC: Record<string, number> = {
            "??": 1,
            "||": 2,
            "&&": 3,
            "===": 7,
            "!==": 7,
            "<": 8,
            ">": 8,
            "<=": 8,
            ">=": 8,
            "+": 10,
            "-": 10,
            "*": 11,
            "/": 11,
            "%": 11,
            "**": 12,
        };
        let left = this.unary();
        for (;;) {
            const t = this.tok;
            if (t.t === "op" && (t.v === "==" || t.v === "!=")) {
                const strict = t.v === "==" ? "===" : "!==";
                throw new ZeroError(
                    "double-equals",
                    t.line,
                    `On line ${t.line} you wrote ${t.v}. In this course, use ${strict} instead.`,
                    t.v === "==" ? "=== asks \"are these exactly the same?\". The shorter == tries to be clever and can give surprising answers, so we always use three." : "!== asks \"are these different?\". The shorter != can give surprising answers, so we always use two = signs plus a !.",
                );
            }
            const prec = t.t === "op" ? PREC[t.v] : undefined;
            if (prec === undefined || prec < minPrec) break;
            this.p++;
            const right = t.v === "**" ? this.binary(prec) : this.binary(prec + 1);
            const type = t.v === "&&" || t.v === "||" || t.v === "??" ? "logical" : "binary";
            left = { type, op: t.v, left, right, line: t.line } as Expr;
        }
        return left;
    }

    unary(): Expr {
        const t = this.tok;
        if (t.t === "op" && (t.v === "!" || t.v === "-" || t.v === "+")) {
            this.p++;
            return { type: "unary", op: t.v, arg: this.unary(), line: t.line };
        }
        if (t.t === "kw" && t.v === "typeof") {
            this.p++;
            return { type: "unary", op: "typeof", arg: this.unary(), line: t.line };
        }
        if (t.t === "op" && (t.v === "++" || t.v === "--")) {
            this.p++;
            const target = this.unary();
            if (target.type !== "id" && target.type !== "member" && target.type !== "index") throw new ZeroError("bad-target", t.line, `${t.v} needs a box name after it (line ${t.line}).`, "++ and -- add or take away 1 from a box, like count++.");
            return { type: "update", op: t.v, prefix: true, target, line: t.line };
        }
        const e = this.postfix();
        const n = this.tok;
        if (n.t === "op" && (n.v === "++" || n.v === "--") && !n.nl) {
            if (e.type !== "id" && e.type !== "member" && e.type !== "index") throw new ZeroError("bad-target", n.line, `${n.v} needs a box name before it (line ${n.line}).`, "++ and -- add or take away 1 from a box, like count++.");
            this.p++;
            return { type: "update", op: n.v, prefix: false, target: e, line: n.line };
        }
        return e;
    }

    args(): (Expr | { spread: Expr })[] {
        const args: (Expr | { spread: Expr })[] = [];
        if (!this.is(")")) {
            do {
                if (this.is(")")) break;
                if (this.eat("...")) args.push({ spread: this.assignment() });
                else args.push(this.assignment());
            } while (this.eat(","));
        }
        this.expect(")");
        return args;
    }

    postfix(): Expr {
        let e = this.primary();
        for (;;) {
            const t = this.tok;
            if (t.t !== "op") break;
            if (t.v === "(") {
                this.p++;
                e = { type: "call", callee: e, args: this.args(), line: t.line };
            } else if (t.v === "." || t.v === "?.") {
                this.p++;
                if (t.v === "?." && this.is("[")) {
                    this.p++;
                    const index = this.expression();
                    this.expect("]");
                    e = { type: "index", obj: e, index, optional: true, line: t.line };
                    continue;
                }
                const n = this.tok;
                if (n.t !== "id" && n.t !== "kw") this.fail("a name after the dot", "A dot must be followed by the name of a part, like list.length or console.log.");
                this.p++;
                e = { type: "member", obj: e, prop: n.v, optional: t.v === "?.", line: n.line };
            } else if (t.v === "[") {
                this.p++;
                const index = this.expression();
                this.expect("]");
                e = { type: "index", obj: e, index, optional: false, line: t.line };
            } else break;
        }
        return e;
    }

    primary(): Expr {
        const t = this.tok;
        const line = t.line;
        switch (t.t) {
            case "num":
                this.p++;
                return { type: "num", value: t.num!, line };
            case "str":
                this.p++;
                return { type: "str", value: t.v, line };
            case "tpl": {
                this.p++;
                const parts: (string | Expr)[] = [];
                for (const part of t.parts!) {
                    if (part.text !== undefined) parts.push(part.text);
                    else {
                        const sub = new Parser(tokenize(part.src!, part.line), this.declared);
                        sub.fnDepth = this.fnDepth;
                        const e = sub.expression();
                        if (sub.tok.t !== "eof") sub.fail('a "}" after the value inside ${ }');
                        parts.push(e);
                    }
                }
                return { type: "tpl", parts, line };
            }
            case "id":
                this.p++;
                return { type: "id", name: t.v, line };
            case "kw":
                if (t.v === "true" || t.v === "false") {
                    this.p++;
                    return { type: "lit", value: t.v === "true", line };
                }
                if (t.v === "null") {
                    this.p++;
                    return { type: "lit", value: null, line };
                }
                if (t.v === "function") {
                    this.p++;
                    let name = "";
                    if (this.tok.t === "id") name = this.ident();
                    return this.functionRest(name, line);
                }
                if (t.v === "of") {
                    this.p++;
                    return { type: "id", name: "of", line };
                }
                break;
            case "op":
                if (t.v === "(") {
                    this.p++;
                    const e = this.expression();
                    this.expect(")");
                    return e;
                }
                if (t.v === "[") {
                    this.p++;
                    const items: (Expr | { spread: Expr })[] = [];
                    while (!this.is("]")) {
                        if (this.tok.t === "eof") this.fail('a "]" to close the list', "A [ was opened but never closed. Every [ needs a ].");
                        if (this.eat("...")) items.push({ spread: this.assignment() });
                        else items.push(this.assignment());
                        if (!this.eat(",")) break;
                    }
                    this.expect("]", 'a "]" or a "," in the list');
                    return { type: "array", items, line };
                }
                if (t.v === "{") return this.objectLiteral();
                break;
        }
        if (t.t === "eof") this.fail("more code", "Your last line is not finished. A value or a closing bracket is missing at the end.");
        return this.fail("a value or a name");
    }

    objectLiteral(): Expr {
        const line = this.tok.line;
        this.p++;
        const props: ({ key: string | Expr; value: Expr } | { spread: Expr })[] = [];
        while (!this.is("}")) {
            if (this.tok.t === "eof") this.fail('a "}" to close the object', "A { was opened but never closed. Every { needs a }.");
            if (this.eat("...")) {
                props.push({ spread: this.assignment() });
            } else {
                const k = this.tok;
                let key: string | Expr;
                if (k.t === "id" || k.t === "kw") {
                    this.p++;
                    key = k.v;
                } else if (k.t === "str") {
                    this.p++;
                    key = k.v;
                } else if (k.t === "num") {
                    this.p++;
                    key = String(k.num);
                } else if (k.t === "op" && k.v === "[") {
                    this.p++;
                    key = this.expression();
                    this.expect("]");
                } else return this.fail("the name of a property", 'Inside { } each part looks like name: value, separated by commas, for example { name: "Sam", age: 30 }.');
                if (this.is(":")) {
                    this.p++;
                    const value = this.assignment();
                    if (value.type === "fn" && !value.name && typeof key === "string") value.name = key;
                    props.push({ key, value });
                } else if (this.is("(") && typeof key === "string") {
                    props.push({ key, value: this.functionRest(key, k.line) });
                } else if ((k.t === "id") && (this.is(",") || this.is("}"))) {
                    props.push({ key: k.v, value: { type: "id", name: k.v, line: k.line } });
                } else {
                    this.fail('a ":" and then a value', 'Inside { } each part looks like name: value, separated by commas, for example { name: "Sam", age: 30 }.');
                }
            }
            if (!this.eat(",")) break;
        }
        this.expect("}", 'a "}" or a "," in the object');
        return { type: "object", props, line };
    }
}

export function parse(src: string, firstLine = 1): Program {
    const declared = new Set<string>();
    const p = new Parser(tokenize(src, firstLine), declared);
    return p.program();
}
