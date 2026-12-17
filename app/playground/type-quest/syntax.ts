// A small lexer and parser for the slice of TypeScript that Type Quest teaches.
// It is not the real compiler: anything outside the slice raises a SyntaxError that the game shows as a friendly message.

export class SyntaxErr extends Error {
    constructor(
        message: string,
        public pos: number,
    ) {
        super(message);
    }
}

// ---------- tokens ----------
export type Tok = { k: "id" | "num" | "str" | "tpl" | "p" | "eof"; v: string; pos: number; end: number; nl: boolean; tpl?: { texts: string[]; parts: Tok[][] } };

const PUNCT = ["...", "===", "!==", "=>", "==", "!=", "<=", "&&", "||", "??", "?.", "+", "-", "*", "/", "%", "<", ">", "=", "!", "?", ":", ";", ",", ".", "(", ")", "[", "]", "{", "}", "|", "&", "~", "@", "#"];
const isIdStart = (c: string) => /[A-Za-z_$]/.test(c);
const isIdPart = (c: string) => /[A-Za-z0-9_$]/.test(c);

export function lex(src: string, from = 0, to = src.length): Tok[] {
    const out: Tok[] = [];
    let i = from;
    let nl = false;
    while (i < to) {
        const c = src[i];
        if (c === "\n") {
            nl = true;
            i++;
        } else if (c === " " || c === "\t" || c === "\r") i++;
        else if (c === "/" && src[i + 1] === "/") {
            while (i < to && src[i] !== "\n") i++;
        } else if (c === "/" && src[i + 1] === "*") {
            const e = src.indexOf("*/", i + 2);
            if (e < 0 || e >= to) throw new SyntaxErr("This comment never ends.", i);
            if (src.slice(i, e).includes("\n")) nl = true;
            i = e + 2;
        } else if (isIdStart(c)) {
            let j = i + 1;
            while (j < to && isIdPart(src[j])) j++;
            out.push({ k: "id", v: src.slice(i, j), pos: i, end: j, nl });
            nl = false;
            i = j;
        } else if (/[0-9]/.test(c)) {
            let j = i + 1;
            while (j < to && /[0-9_.]/.test(src[j])) j++;
            out.push({ k: "num", v: src.slice(i, j).replace(/_/g, ""), pos: i, end: j, nl });
            nl = false;
            i = j;
        } else if (c === '"' || c === "'") {
            let j = i + 1;
            let s = "";
            while (j < to && src[j] !== c) {
                if (src[j] === "\n") throw new SyntaxErr("This string never ends.", i);
                if (src[j] === "\\") {
                    const n = src[j + 1];
                    s += n === "n" ? "\n" : n === "t" ? "\t" : n;
                    j += 2;
                } else s += src[j++];
            }
            if (j >= to) throw new SyntaxErr("This string never ends.", i);
            out.push({ k: "str", v: s, pos: i, end: j + 1, nl });
            nl = false;
            i = j + 1;
        } else if (c === "`") {
            const texts: string[] = [];
            const parts: Tok[][] = [];
            let j = i + 1;
            let cur = "";
            for (;;) {
                if (j >= to) throw new SyntaxErr("This template never ends.", i);
                if (src[j] === "`") break;
                if (src[j] === "\\") {
                    cur += src[j + 1];
                    j += 2;
                } else if (src[j] === "$" && src[j + 1] === "{") {
                    let depth = 1;
                    let k = j + 2;
                    while (k < to && depth > 0) {
                        if (src[k] === "{") depth++;
                        else if (src[k] === "}") depth--;
                        k++;
                    }
                    if (depth > 0) throw new SyntaxErr("This template never ends.", i);
                    texts.push(cur);
                    cur = "";
                    parts.push(lex(src, j + 2, k - 1));
                    j = k;
                } else cur += src[j++];
            }
            texts.push(cur);
            out.push({ k: "tpl", v: "`", pos: i, end: j + 1, nl, tpl: { texts, parts } });
            nl = false;
            i = j + 1;
        } else {
            const p = PUNCT.find((x) => src.startsWith(x, i));
            if (!p) throw new SyntaxErr(`I do not know the character '${c}'.`, i);
            out.push({ k: "p", v: p, pos: i, end: i + p.length, nl });
            nl = false;
            i += p.length;
        }
    }
    out.push({ k: "eof", v: "", pos: to, end: to, nl });
    return out;
}

// ---------- AST ----------
export type Param = { name: string; type?: TypeNode; optional: boolean; rest: boolean; def?: Expr };
export type TParam = { name: string; constraint?: TypeNode; def?: TypeNode };
export type Member =
    | { m: "prop"; name: string; optional: boolean; readonly: boolean; type: TypeNode }
    | { m: "method"; name: string; optional: boolean; tparams: TParam[]; params: Param[]; ret: TypeNode }
    | { m: "index"; key: string; keyType: TypeNode; type: TypeNode; readonly: boolean };
export type TupleEl = { type: TypeNode; optional: boolean; rest: boolean; name?: string };
export type TypeNode = { pos: number } & (
    | { t: "ref"; name: string; args: TypeNode[] }
    | { t: "lit"; v: string | number | boolean }
    | { t: "union"; ts: TypeNode[] }
    | { t: "inter"; ts: TypeNode[] }
    | { t: "array"; el: TypeNode; readonly: boolean }
    | { t: "tuple"; els: TupleEl[]; readonly: boolean }
    | { t: "obj"; members: Member[] }
    | { t: "fn"; tparams: TParam[]; params: Param[]; ret: TypeNode; guard?: { param: string; type: TypeNode } }
    | { t: "typeof"; name: string }
    | { t: "keyof"; type: TypeNode }
    | { t: "index"; obj: TypeNode; idx: TypeNode }
    | { t: "cond"; check: TypeNode; ext: TypeNode; yes: TypeNode; no: TypeNode }
    | { t: "infer"; name: string; constraint?: TypeNode }
    | { t: "mapped"; param: string; over: TypeNode; as?: TypeNode; ro: "" | "+" | "-"; opt: "" | "+" | "-"; value: TypeNode }
    | { t: "tpl"; texts: string[]; types: TypeNode[] }
);
export type Expr = { pos: number } & (
    | { e: "num"; v: number }
    | { e: "str"; v: string }
    | { e: "id"; name: string }
    | { e: "obj"; props: { key: string; value: Expr; pos: number; spread?: boolean }[] }
    | { e: "arr"; els: Expr[] }
    | { e: "spread"; expr: Expr }
    | { e: "member"; obj: Expr; name: string; optional: boolean }
    | { e: "index"; obj: Expr; idx: Expr }
    | { e: "call"; callee: Expr; targs: TypeNode[]; args: Expr[]; isNew?: boolean }
    | { e: "arrow"; tparams: TParam[]; params: Param[]; ret?: TypeNode; body: Expr | Stmt[] }
    | { e: "as"; expr: Expr; type: TypeNode | "const" }
    | { e: "satisfies"; expr: Expr; type: TypeNode }
    | { e: "nonnull"; expr: Expr }
    | { e: "bin"; op: string; l: Expr; r: Expr }
    | { e: "un"; op: string; expr: Expr }
    | { e: "cond"; test: Expr; yes: Expr; no: Expr }
    | { e: "tpl"; texts: string[]; exprs: Expr[] }
    | { e: "assign"; target: Expr; value: Expr }
);
export type Stmt = { pos: number } & (
    | { s: "alias"; name: string; tparams: TParam[]; type: TypeNode }
    | { s: "iface"; name: string; tparams: TParam[]; extends: TypeNode[]; members: Member[] }
    | { s: "var"; kind: "const" | "let"; declare: boolean; name: string; type?: TypeNode; init?: Expr }
    | { s: "destructure"; kind: "const" | "let"; shape: "array" | "object"; names: { name: string; key: string }[]; init: Expr }
    | { s: "forof"; kind: "const" | "let"; name: string; iter: Expr; body: Stmt[] }
    | { s: "func"; name: string; tparams: TParam[]; params: Param[]; ret?: TypeNode; body?: Stmt[]; guard?: { param: string; type: TypeNode } }
    | { s: "if"; test: Expr; yes: Stmt[]; no?: Stmt[] }
    | { s: "return"; expr?: Expr }
    | { s: "throw"; expr: Expr }
    | { s: "break" }
    | { s: "switch"; subject: Expr; cases: { test?: Expr; body: Stmt[]; pos: number }[] }
    | { s: "block"; body: Stmt[] }
    | { s: "expr"; expr: Expr }
);

const PRIMS = new Set(["string", "number", "boolean", "bigint", "symbol", "any", "unknown", "never", "void", "object", "null", "undefined"]);

class Parser {
    i = 0;
    constructor(public toks: Tok[]) {}
    get t() {
        return this.toks[this.i];
    }
    at(v: string) {
        return this.t.k === "p" && this.t.v === v;
    }
    atId(v: string) {
        return this.t.k === "id" && this.t.v === v;
    }
    peekAt(n: number) {
        return this.toks[Math.min(this.i + n, this.toks.length - 1)];
    }
    err(msg: string, pos = this.t.pos): never {
        throw new SyntaxErr(msg, pos);
    }
    eat(v: string) {
        if (this.at(v)) {
            this.i++;
            return true;
        }
        return false;
    }
    eatId(v: string) {
        if (this.atId(v)) {
            this.i++;
            return true;
        }
        return false;
    }
    expect(v: string) {
        if (!this.eat(v)) this.err(`I expected '${v}' here${this.t.k === "eof" ? " but the code ended" : ` but found '${this.t.v}'`}.`);
    }
    ident(): string {
        if (this.t.k !== "id") this.err(`I expected a name here${this.t.k === "eof" ? " but the code ended" : ` but found '${this.t.v}'`}.`);
        return this.toks[this.i++].v;
    }
    /** a property name: identifier, string or number */
    propName(): string {
        const t = this.t;
        if (t.k === "id" || t.k === "str" || t.k === "num") {
            this.i++;
            return t.v;
        }
        return this.err("I expected a property name here.");
    }
    semi() {
        this.eat(";");
    }

    // ---------- types ----------
    tparams(): TParam[] {
        const out: TParam[] = [];
        if (!this.eat("<")) return out;
        do {
            if (this.at(">")) break;
            this.eatId("const");
            const name = this.ident();
            const p: TParam = { name };
            if (this.eatId("extends")) p.constraint = this.type();
            if (this.eat("=")) p.def = this.type();
            out.push(p);
        } while (this.eat(","));
        this.expect(">");
        return out;
    }
    typeArgs(): TypeNode[] {
        const out: TypeNode[] = [];
        this.expect("<");
        do {
            if (this.at(">")) break;
            out.push(this.type());
        } while (this.eat(","));
        this.expect(">");
        return out;
    }
    params(): Param[] {
        this.expect("(");
        const out: Param[] = [];
        while (!this.at(")")) {
            const rest = this.eat("...");
            if (this.t.k !== "id") this.err("Parameters must be plain names in this course.");
            const name = this.ident();
            const optional = this.eat("?");
            const p: Param = { name, optional, rest };
            if (this.eat(":")) p.type = this.type();
            if (this.eat("=")) {
                p.def = this.expr();
                p.optional = true;
            }
            out.push(p);
            if (!this.eat(",")) break;
        }
        this.expect(")");
        return out;
    }
    /** return type, which may be a type predicate: x is T */
    retType(): { ret: TypeNode; guard?: { param: string; type: TypeNode } } {
        const pos = this.t.pos;
        if (this.t.k === "id" && this.peekAt(1).k === "id" && this.peekAt(1).v === "is" && !this.peekAt(1).nl) {
            const param = this.ident();
            this.i++;
            const type = this.type();
            return { ret: { t: "ref", name: "boolean", args: [], pos }, guard: { param, type } };
        }
        return { ret: this.type() };
    }
    isFnTypeStart() {
        if (this.at("<")) return true;
        if (!this.at("(")) return false;
        let depth = 0;
        for (let j = this.i; j < this.toks.length; j++) {
            const t = this.toks[j];
            if (t.k === "p" && (t.v === "(" || t.v === "[" || t.v === "{")) depth++;
            else if (t.k === "p" && (t.v === ")" || t.v === "]" || t.v === "}")) {
                depth--;
                if (depth === 0) {
                    const n = this.toks[j + 1];
                    return !!n && n.k === "p" && n.v === "=>";
                }
            }
        }
        return false;
    }
    fnType(): TypeNode {
        const pos = this.t.pos;
        const tparams = this.tparams();
        const params = this.params();
        this.expect("=>");
        const { ret, guard } = this.retType();
        return { t: "fn", tparams, params, ret, guard, pos };
    }
    type(): TypeNode {
        const pos = this.t.pos;
        if (this.isFnTypeStart()) return this.fnType();
        const check = this.unionType();
        if (this.atId("extends") && !this.noCond) {
            this.i++;
            const saved = this.noCond;
            this.noCond = true;
            const ext = this.isFnTypeStart() ? this.fnType() : this.unionType();
            this.noCond = saved;
            this.expect("?");
            const yes = this.type();
            this.expect(":");
            const no = this.type();
            return { t: "cond", check, ext, yes, no, pos };
        }
        return check;
    }
    noCond = false;
    unionType(): TypeNode {
        const pos = this.t.pos;
        this.eat("|");
        const first = this.interType();
        if (!this.at("|")) return first;
        const ts = [first];
        while (this.eat("|")) ts.push(this.interType());
        return { t: "union", ts, pos };
    }
    interType(): TypeNode {
        const pos = this.t.pos;
        this.eat("&");
        const first = this.typeOperator();
        if (!this.at("&")) return first;
        const ts = [first];
        while (this.eat("&")) ts.push(this.typeOperator());
        return { t: "inter", ts, pos };
    }
    typeOperator(): TypeNode {
        const pos = this.t.pos;
        if (this.atId("keyof")) {
            this.i++;
            return { t: "keyof", type: this.typeOperator(), pos };
        }
        if (this.atId("readonly")) {
            this.i++;
            const inner = this.typeOperator();
            if (inner.t === "array" || inner.t === "tuple") return { ...inner, readonly: true };
            return this.err("'readonly' only works on arrays and tuples here.", pos);
        }
        if (this.atId("infer")) {
            this.i++;
            const name = this.ident();
            let constraint: TypeNode | undefined;
            if (this.atId("extends")) {
                const save = this.i;
                const savedNoCond = this.noCond;
                this.i++;
                this.noCond = true;
                try {
                    constraint = this.unionType();
                } finally {
                    this.noCond = savedNoCond;
                }
                // `infer U extends X ? a : b` is the extends of the conditional type, not a constraint
                if (this.at("?")) {
                    this.i = save;
                    constraint = undefined;
                }
            }
            return { t: "infer", name, constraint, pos };
        }
        let base = this.primaryType();
        while (this.at("[") && !this.t.nl) {
            this.i++;
            if (this.eat("]")) base = { t: "array", el: base, readonly: false, pos };
            else {
                const idx = this.type();
                this.expect("]");
                base = { t: "index", obj: base, idx, pos };
            }
        }
        return base;
    }
    primaryType(): TypeNode {
        const t = this.t;
        const pos = t.pos;
        if (t.k === "str") {
            this.i++;
            return { t: "lit", v: t.v, pos };
        }
        if (t.k === "num") {
            this.i++;
            return { t: "lit", v: Number(t.v), pos };
        }
        if (t.k === "p" && t.v === "-" && this.peekAt(1).k === "num") {
            this.i += 2;
            return { t: "lit", v: -Number(this.toks[this.i - 1].v), pos };
        }
        if (t.k === "tpl") {
            this.i++;
            const types = t.tpl!.parts.map((p) => {
                const sub = new Parser(p);
                const ty = sub.type();
                if (sub.t.k !== "eof") sub.err("Unexpected text inside ${}.");
                return ty;
            });
            return { t: "tpl", texts: t.tpl!.texts, types, pos };
        }
        if (t.k === "p" && t.v === "(") {
            this.i++;
            const saved = this.noCond;
            this.noCond = false;
            const inner = this.type();
            this.noCond = saved;
            this.expect(")");
            return inner;
        }
        if (t.k === "p" && t.v === "[") return this.tupleType();
        if (t.k === "p" && t.v === "{") return this.objectOrMapped();
        if (t.k === "id") {
            if (t.v === "true" || t.v === "false") {
                this.i++;
                return { t: "lit", v: t.v === "true", pos };
            }
            if (t.v === "typeof") {
                this.i++;
                let name = this.ident();
                while (this.at(".")) {
                    this.i++;
                    name += "." + this.ident();
                }
                return { t: "typeof", name, pos };
            }
            this.i++;
            let args: TypeNode[] = [];
            if (this.at("<") && !this.t.nl) args = this.typeArgs();
            return { t: "ref", name: t.v, args, pos };
        }
        return this.err(`I expected a type here${t.k === "eof" ? " but the code ended" : ` but found '${t.v}'`}.`);
    }
    tupleType(): TypeNode {
        const pos = this.t.pos;
        this.expect("[");
        const els: TupleEl[] = [];
        while (!this.at("]")) {
            const rest = this.eat("...");
            let name: string | undefined;
            if (this.t.k === "id" && (this.peekAt(1).v === ":" || (this.peekAt(1).v === "?" && this.peekAt(2).v === ":"))) {
                name = this.ident();
                const opt = this.eat("?");
                this.expect(":");
                els.push({ type: this.type(), optional: opt, rest, name });
            } else {
                const type = this.type();
                els.push({ type, optional: this.eat("?"), rest });
            }
            if (!this.eat(",")) break;
        }
        this.expect("]");
        return { t: "tuple", els, readonly: false, pos };
    }
    objectOrMapped(): TypeNode {
        const pos = this.t.pos;
        this.expect("{");
        // mapped type?
        let j = this.i;
        let ro: "" | "+" | "-" = "";
        if (this.toks[j].v === "+" || this.toks[j].v === "-") {
            ro = this.toks[j].v as "+" | "-";
            j++;
        }
        if (this.toks[j].v === "readonly") {
            j++;
            if (this.toks[j].v === "[" && this.toks[j + 1].k === "id" && this.toks[j + 2].v === "in") {
                this.i = j;
                return this.mapped(pos, ro || "+");
            }
        } else if (this.toks[j].v === "[" && this.toks[j + 1].k === "id" && this.toks[j + 2].v === "in" && j === this.i) {
            return this.mapped(pos, "");
        }
        const members = this.members("}");
        return { t: "obj", members, pos };
    }
    mapped(pos: number, ro: "" | "+" | "-"): TypeNode {
        this.expect("[");
        const param = this.ident();
        this.i++; // in
        const over = this.type();
        let as: TypeNode | undefined;
        if (this.eatId("as")) as = this.type();
        this.expect("]");
        let opt: "" | "+" | "-" = "";
        if (this.at("+") || this.at("-")) {
            opt = this.t.v as "+" | "-";
            this.i++;
            this.expect("?");
        } else if (this.eat("?")) opt = "+";
        let value: TypeNode = { t: "ref", name: "any", args: [], pos };
        if (this.eat(":")) value = this.type();
        this.eat(";");
        this.eat(",");
        this.expect("}");
        return { t: "mapped", param, over, as, ro, opt, value, pos };
    }
    members(close: string): Member[] {
        const out: Member[] = [];
        while (!this.at(close)) {
            const ro = this.atId("readonly") && this.peekAt(1).v !== ":" && this.peekAt(1).v !== "?" && this.peekAt(1).v !== "(" ? (this.i++, true) : false;
            if (this.at("[")) {
                this.i++;
                const key = this.ident();
                this.expect(":");
                const keyType = this.type();
                this.expect("]");
                this.expect(":");
                out.push({ m: "index", key, keyType, type: this.type(), readonly: ro });
            } else {
                const name = this.propName();
                const optional = this.eat("?");
                if (this.at("(") || this.at("<")) {
                    const tparams = this.tparams();
                    const params = this.params();
                    this.expect(":");
                    out.push({ m: "method", name, optional, tparams, params, ret: this.type() });
                } else {
                    this.expect(":");
                    out.push({ m: "prop", name, optional, readonly: ro, type: this.type() });
                }
            }
            if (!this.eat(";") && !this.eat(",") && !this.at(close) && !this.t.nl) this.err(`I expected ';' or '${close}' here but found '${this.t.v}'.`);
        }
        this.expect(close);
        return out;
    }

    // ---------- expressions ----------
    expr(): Expr {
        const pos = this.t.pos;
        const left = this.ternary();
        if (this.at("=") ) {
            this.i++;
            return { e: "assign", target: left, value: this.expr(), pos };
        }
        return left;
    }
    ternary(): Expr {
        const pos = this.t.pos;
        const test = this.binary(0);
        if (this.at("?") ) {
            this.i++;
            const yes = this.expr();
            this.expect(":");
            const no = this.expr();
            return { e: "cond", test, yes, no, pos };
        }
        return test;
    }
    binOp(): { op: string; prec: number; len: number } | null {
        const t = this.t;
        if (t.k === "id") {
            if (t.v === "in" || t.v === "instanceof") return { op: t.v, prec: 4, len: 1 };
            if (t.v === "as" || t.v === "satisfies") return t.nl ? null : { op: t.v, prec: 4, len: 1 };
            return null;
        }
        if (t.k !== "p") return null;
        const table: Record<string, number> = { "??": 1, "||": 1, "&&": 2, "===": 3, "!==": 3, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
        if (t.v === ">" && this.peekAt(1).v === "=" && this.peekAt(1).pos === t.end) return { op: ">=", prec: 4, len: 2 };
        const prec = table[t.v];
        return prec === undefined ? null : { op: t.v, prec, len: 1 };
    }
    binary(min: number): Expr {
        let left = this.unary();
        for (;;) {
            const o = this.binOp();
            if (!o || o.prec <= min - 1 || o.prec < min) break;
            const pos = this.t.pos;
            this.i += o.len;
            if (o.op === "as") {
                if (this.atId("const")) {
                    this.i++;
                    left = { e: "as", expr: left, type: "const", pos: left.pos };
                } else left = { e: "as", expr: left, type: this.typeOperatorForAs(), pos: left.pos };
                continue;
            }
            if (o.op === "satisfies") {
                left = { e: "satisfies", expr: left, type: this.typeOperatorForAs(), pos: left.pos };
                continue;
            }
            const right = this.binary(o.prec + 1);
            left = { e: "bin", op: o.op, l: left, r: right, pos };
        }
        return left;
    }
    typeOperatorForAs(): TypeNode {
        return this.type();
    }
    unary(): Expr {
        const t = this.t;
        const pos = t.pos;
        if (t.k === "p" && (t.v === "!" || t.v === "-" || t.v === "+")) {
            this.i++;
            return { e: "un", op: t.v, expr: this.unary(), pos };
        }
        if (t.k === "id" && t.v === "new") {
            this.i++;
            const callee = this.primary();
            let targs: TypeNode[] = [];
            if (this.at("<")) targs = this.typeArgs();
            const args = this.at("(") ? this.args() : [];
            return { e: "call", callee, targs, args, isNew: true, pos };
        }
        if (t.k === "id" && (t.v === "typeof" || t.v === "void")) {
            this.i++;
            return { e: "un", op: t.v, expr: this.unary(), pos };
        }
        return this.postfix();
    }
    tryArrow(): Expr | null {
        const save = this.i;
        const pos = this.t.pos;
        try {
            const tparams = this.tparams();
            if (!this.at("(")) throw new SyntaxErr("no", pos);
            const params = this.params();
            let ret: TypeNode | undefined;
            if (this.eat(":")) ret = this.type();
            if (!this.at("=>")) throw new SyntaxErr("no", pos);
            this.i++;
            return { e: "arrow", tparams, params, ret, body: this.arrowBody(), pos };
        } catch (e) {
            if (!(e instanceof SyntaxErr) || e.message !== "no") {
                // a real error inside a real arrow function: report it
                if (this.looksLikeArrow(save)) throw e;
            }
            this.i = save;
            return null;
        }
    }
    looksLikeArrow(from: number) {
        let depth = 0;
        for (let j = from; j < this.toks.length; j++) {
            const t = this.toks[j];
            if (t.k === "p" && "([{".includes(t.v) && t.v.length === 1) depth++;
            else if (t.k === "p" && ")]}".includes(t.v) && t.v.length === 1) {
                depth--;
                if (depth === 0) {
                    const n = this.toks[j + 1];
                    if (n && n.v === ":") return true;
                    return !!n && n.v === "=>";
                }
            }
        }
        return false;
    }
    arrowBody(): Expr | Stmt[] {
        if (this.at("{")) return this.block();
        return this.expr();
    }
    postfix(): Expr {
        let e = this.primary();
        for (;;) {
            const t = this.t;
            const pos = e.pos;
            if (t.k === "p" && t.v === "." ) {
                this.i++;
                e = { e: "member", obj: e, name: this.ident(), optional: false, pos };
            } else if (t.k === "p" && t.v === "?." ) {
                this.i++;
                if (this.at("[")) {
                    this.i++;
                    const idx = this.expr();
                    this.expect("]");
                    e = { e: "index", obj: e, idx, pos };
                } else e = { e: "member", obj: e, name: this.ident(), optional: true, pos };
            } else if (t.k === "p" && t.v === "[" && !t.nl) {
                this.i++;
                const idx = this.expr();
                this.expect("]");
                e = { e: "index", obj: e, idx, pos };
            } else if (t.k === "p" && t.v === "(" && !t.nl) {
                e = { e: "call", callee: e, targs: [], args: this.args(), pos };
            } else if (t.k === "p" && t.v === "<") {
                const save = this.i;
                try {
                    const targs = this.typeArgs();
                    if (!this.at("(")) throw new SyntaxErr("no", t.pos);
                    e = { e: "call", callee: e, targs, args: this.args(), pos };
                } catch (er) {
                    if (!(er instanceof SyntaxErr)) throw er;
                    this.i = save;
                    break;
                }
            } else if (t.k === "p" && t.v === "!" && !t.nl && !(this.peekAt(1).v === "=" && this.peekAt(1).pos === t.end) ) {
                this.i++;
                e = { e: "nonnull", expr: e, pos };
            } else break;
        }
        return e;
    }
    args(): Expr[] {
        this.expect("(");
        const out: Expr[] = [];
        while (!this.at(")")) {
            out.push(this.expr());
            if (!this.eat(",")) break;
        }
        this.expect(")");
        return out;
    }
    primary(): Expr {
        const t = this.t;
        const pos = t.pos;
        if (t.k === "num") {
            this.i++;
            return { e: "num", v: Number(t.v), pos };
        }
        if (t.k === "str") {
            this.i++;
            return { e: "str", v: t.v, pos };
        }
        if (t.k === "tpl") {
            this.i++;
            const exprs = t.tpl!.parts.map((p) => {
                const sub = new Parser(p);
                const ex = sub.expr();
                if (sub.t.k !== "eof") sub.err("Unexpected text inside ${}.");
                return ex;
            });
            return { e: "tpl", texts: t.tpl!.texts, exprs, pos };
        }
        if (t.k === "p" && t.v === "(") {
            const a = this.tryArrow();
            if (a) return a;
            this.i++;
            const inner = this.expr();
            this.expect(")");
            return inner;
        }
        if (t.k === "p" && t.v === "<") {
            const a = this.tryArrow();
            if (a) return a;
            return this.err("I did not expect '<' here.");
        }
        if (t.k === "p" && t.v === "[") {
            this.i++;
            const els: Expr[] = [];
            while (!this.at("]")) {
                if (this.at("...")) {
                    const sp = this.t.pos;
                    this.i++;
                    els.push({ e: "spread", expr: this.expr(), pos: sp });
                } else els.push(this.expr());
                if (!this.eat(",")) break;
            }
            this.expect("]");
            return { e: "arr", els, pos };
        }
        if (t.k === "p" && t.v === "{") {
            this.i++;
            const props: { key: string; value: Expr; pos: number; spread?: boolean }[] = [];
            while (!this.at("}")) {
                const kpos = this.t.pos;
                if (this.eat("...")) {
                    props.push({ key: "", value: this.expr(), pos: kpos, spread: true });
                    if (!this.eat(",")) break;
                    continue;
                }
                const key = this.propName();
                if (this.eat(":")) props.push({ key, value: this.expr(), pos: kpos });
                else if (this.at("(") || this.at("<")) {
                    const tparams = this.tparams();
                    const params = this.params();
                    let ret: TypeNode | undefined;
                    if (this.eat(":")) ret = this.type();
                    props.push({ key, value: { e: "arrow", tparams, params, ret, body: this.block(), pos: kpos }, pos: kpos });
                }
                else props.push({ key, value: { e: "id", name: key, pos: kpos }, pos: kpos });
                if (!this.eat(",")) break;
            }
            this.expect("}");
            return { e: "obj", props, pos };
        }
        if (t.k === "id") {
            if (this.peekAt(1).v === "=>" && this.peekAt(1).k === "p") {
                this.i += 2;
                return { e: "arrow", tparams: [], params: [{ name: t.v, optional: false, rest: false }], body: this.arrowBody(), pos };
            }
            this.i++;
            return { e: "id", name: t.v, pos };
        }
        return this.err(t.k === "eof" ? "The code ended too early." : `I did not expect '${t.v}' here.`);
    }

    // ---------- statements ----------
    block(): Stmt[] {
        this.expect("{");
        const out: Stmt[] = [];
        while (!this.at("}")) {
            if (this.t.k === "eof") this.err("A '}' is missing.");
            out.push(this.stmt());
        }
        this.expect("}");
        return out;
    }
    blockOrStmt(): Stmt[] {
        return this.at("{") ? this.block() : [this.stmt()];
    }
    stmt(): Stmt {
        const t = this.t;
        const pos = t.pos;
        if (t.k === "p" && t.v === ";") {
            this.i++;
            return { s: "block", body: [], pos };
        }
        if (t.k === "p" && t.v === "{") return { s: "block", body: this.block(), pos };
        if (t.k === "id") {
            const v = t.v;
            if (v === "export") {
                this.i++;
                return this.stmt();
            }
            if (v === "declare") {
                this.i++;
                const s = this.stmt();
                if (s.s === "var") return { ...s, declare: true };
                return s;
            }
            if (v === "type" && this.peekAt(1).k === "id" && (this.peekAt(2).v === "=" || this.peekAt(2).v === "<")) {
                this.i++;
                const name = this.ident();
                const tparams = this.tparams();
                this.expect("=");
                const type = this.type();
                this.semi();
                return { s: "alias", name, tparams, type, pos };
            }
            if (v === "interface") {
                this.i++;
                const name = this.ident();
                const tparams = this.tparams();
                const ext: TypeNode[] = [];
                if (this.eatId("extends")) {
                    do ext.push(this.primaryType());
                    while (this.eat(","));
                }
                this.expect("{");
                return { s: "iface", name, tparams, extends: ext, members: this.members("}"), pos };
            }
            if (v === "for") {
                this.i++;
                this.expect("(");
                const kw = this.ident();
                if (kw !== "const" && kw !== "let") this.err("Only for (const x of list) loops are part of this course.");
                const name = this.ident();
                if (!this.eatId("of")) this.err("Only for (const x of list) loops are part of this course.");
                const iter = this.expr();
                this.expect(")");
                return { s: "forof", kind: kw, name, iter, body: this.blockOrStmt(), pos };
            }
            if ((v === "const" || v === "let") && (this.peekAt(1).v === "[" || this.peekAt(1).v === "{") && this.peekAt(1).k === "p") {
                this.i++;
                const shape = this.at("[") ? "array" : "object";
                this.i++;
                const close = shape === "array" ? "]" : "}";
                const names: { name: string; key: string }[] = [];
                let idx = 0;
                while (!this.at(close)) {
                    if (shape === "array" && this.at(",")) {
                        this.i++;
                        idx++;
                        continue;
                    }
                    const key = this.ident();
                    let name = key;
                    if (shape === "object" && this.eat(":")) name = this.ident();
                    names.push({ name, key: shape === "array" ? String(idx) : key });
                    idx++;
                    if (!this.eat(",")) break;
                }
                this.expect(close);
                this.expect("=");
                const init = this.expr();
                this.semi();
                return { s: "destructure", kind: v, shape, names, init, pos };
            }
            if (v === "const" || v === "let" || v === "var") {
                this.i++;
                const name = this.ident();
                let type: TypeNode | undefined;
                if (this.eat(":")) type = this.type();
                let init: Expr | undefined;
                if (this.eat("=")) init = this.expr();
                this.semi();
                return { s: "var", kind: v === "const" ? "const" : "let", declare: false, name, type, init, pos };
            }
            if (v === "function") {
                this.i++;
                const name = this.ident();
                const tparams = this.tparams();
                const params = this.params();
                let ret: TypeNode | undefined;
                let guard: { param: string; type: TypeNode } | undefined;
                if (this.eat(":")) ({ ret, guard } = this.retType());
                let body: Stmt[] | undefined;
                if (this.at("{")) body = this.block();
                else this.semi();
                return { s: "func", name, tparams, params, ret, body, guard, pos };
            }
            if (v === "if") {
                this.i++;
                this.expect("(");
                const test = this.expr();
                this.expect(")");
                const yes = this.blockOrStmt();
                let no: Stmt[] | undefined;
                if (this.eatId("else")) no = this.blockOrStmt();
                return { s: "if", test, yes, no, pos };
            }
            if (v === "return") {
                this.i++;
                let expr: Expr | undefined;
                if (!this.at(";") && !this.at("}") && !this.t.nl && this.t.k !== "eof") expr = this.expr();
                this.semi();
                return { s: "return", expr, pos };
            }
            if (v === "throw") {
                this.i++;
                const expr = this.expr();
                this.semi();
                return { s: "throw", expr, pos };
            }
            if (v === "break") {
                this.i++;
                this.semi();
                return { s: "break", pos };
            }
            if (v === "switch") {
                this.i++;
                this.expect("(");
                const subject = this.expr();
                this.expect(")");
                this.expect("{");
                const cases: { test?: Expr; body: Stmt[]; pos: number }[] = [];
                while (!this.at("}")) {
                    const cpos = this.t.pos;
                    let test: Expr | undefined;
                    if (this.eatId("case")) test = this.expr();
                    else if (!this.eatId("default")) this.err("I expected 'case' or 'default' here.");
                    this.expect(":");
                    const body: Stmt[] = [];
                    while (!this.atId("case") && !this.atId("default") && !this.at("}")) {
                        if (this.t.k === "eof") this.err("A '}' is missing.");
                        body.push(this.stmt());
                    }
                    cases.push({ test, body, pos: cpos });
                }
                this.expect("}");
                return { s: "switch", subject, cases, pos };
            }
            if (v === "class" || v === "enum" || v === "namespace" || v === "import" || v === "while" || v === "do" || v === "try") this.err(`'${v}' is not part of this course.`);
        }
        const expr = this.expr();
        this.semi();
        return { s: "expr", expr, pos };
    }
    program(): Stmt[] {
        const out: Stmt[] = [];
        while (this.t.k !== "eof") out.push(this.stmt());
        return out;
    }
}

export function parseProgram(src: string): Stmt[] {
    return new Parser(lex(src)).program();
}
export function parseTypeText(src: string): TypeNode {
    const p = new Parser(lex(src));
    const t = p.type();
    if (p.t.k !== "eof") p.err(`I did not expect '${p.t.v}' here.`);
    return t;
}
export { PRIMS };
