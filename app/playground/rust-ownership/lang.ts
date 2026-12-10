// Lexer and parser for the small Rust subset taught in Rust Ownership.
// Pure TypeScript, no React. Every node keeps a span (character offsets) so errors can point at the code.

export type Span = { s: number; e: number };

export type TypeAst =
    | { k: "path"; name: string; args: TypeAst[]; lts: string[]; span: Span }
    | { k: "ref"; mut: boolean; lt?: string; inner: TypeAst; span: Span }
    | { k: "slice"; inner: TypeAst; span: Span }
    | { k: "unit"; span: Span };

export type Expr =
    | { k: "int"; v: number; span: Span }
    | { k: "bool"; v: boolean; span: Span }
    | { k: "str"; v: string; span: Span }
    | { k: "path"; segs: string[]; span: Span }
    | { k: "field"; obj: Expr; name: string; span: Span; nameSpan: Span }
    | { k: "unary"; op: "-" | "!" | "*"; e: Expr; span: Span }
    | { k: "ref"; mut: boolean; e: Expr; span: Span }
    | { k: "bin"; op: string; l: Expr; r: Expr; span: Span }
    | { k: "assign"; op: string; l: Expr; r: Expr; span: Span }
    | { k: "call"; f: Expr; args: Expr[]; span: Span }
    | { k: "mcall"; recv: Expr; name: string; args: Expr[]; span: Span; nameSpan: Span }
    | { k: "index"; obj: Expr; idx: Expr; span: Span }
    | { k: "range"; lo?: Expr; hi?: Expr; span: Span }
    | { k: "macro"; name: string; fmt?: string; fmtSpan?: Span; args: Expr[]; span: Span }
    | { k: "struct"; name: string; fields: { name: string; e: Expr; span: Span }[]; span: Span }
    | { k: "if"; cond: Expr; then: Block; els?: Expr; span: Span }
    | { k: "block"; b: Block; span: Span }
    | { k: "return"; e?: Expr; span: Span }
    | { k: "for"; name: string; nameSpan: Span; iter: Expr; body: Block; span: Span }
    | { k: "while"; cond: Expr; body: Block; span: Span };

export type Stmt = { k: "let"; name: string; mut: boolean; ty?: TypeAst; init?: Expr; span: Span; nameSpan: Span } | { k: "expr"; e: Expr; semi: boolean; span: Span };
export type Block = { stmts: Stmt[]; tail?: Expr; span: Span };

export type Param = { name: string; mut: boolean; ty: TypeAst; nameSpan: Span };
export type FnItem = {
    name: string;
    nameSpan: Span;
    lts: string[];
    self?: { kind: "val" | "ref" | "mut"; span: Span };
    params: Param[];
    ret?: TypeAst;
    body: Block;
    impl?: { name: string; lts: string[] };
    span: Span;
};
export type StructItem = { name: string; nameSpan: Span; lts: string[]; fields: { name: string; ty: TypeAst; span: Span }[]; derives: string[]; derivesSpan?: Span; span: Span };
export type Program = { structs: StructItem[]; fns: FnItem[]; uses: string[] };

/** A syntax problem. `unsupported` means valid Rust that this small checker does not know. */
export class ParseError extends Error {
    constructor(
        message: string,
        public span: Span,
        public unsupported = false,
    ) {
        super(message);
    }
}

// ---------------------------------------------------------------- lexer
type Tok = { t: "id" | "int" | "str" | "lt" | "p" | "eof"; v: string; s: number; e: number };

const PUNCT3 = ["..="];
const PUNCT2 = ["::", "->", "==", "!=", "<=", ">=", "&&", "||", "+=", "-=", "*=", "/=", "..", "=>"];

export function lex(src: string): Tok[] {
    const out: Tok[] = [];
    let i = 0;
    const n = src.length;
    while (i < n) {
        const c = src[i];
        if (/\s/.test(c)) {
            i++;
        } else if (c === "/" && src[i + 1] === "/") {
            while (i < n && src[i] !== "\n") i++;
        } else if (c === "/" && src[i + 1] === "*") {
            const end = src.indexOf("*/", i + 2);
            i = end < 0 ? n : end + 2;
        } else if (/[A-Za-z_]/.test(c)) {
            const s = i;
            while (i < n && /[A-Za-z0-9_]/.test(src[i])) i++;
            out.push({ t: "id", v: src.slice(s, i), s, e: i });
        } else if (/[0-9]/.test(c)) {
            const s = i;
            while (i < n && /[0-9_]/.test(src[i])) i++;
            // a number suffix such as 5i32 or 7usize
            const sfx = /^(i32|u32|i64|u64|usize|u8)/.exec(src.slice(i));
            const v = src.slice(s, i).replace(/_/g, "");
            if (sfx) i += sfx[0].length;
            out.push({ t: "int", v, s, e: i });
        } else if (c === '"') {
            const s = i;
            i++;
            let v = "";
            while (i < n && src[i] !== '"') {
                if (src[i] === "\\" && i + 1 < n) {
                    const nx = src[i + 1];
                    v += nx === "n" ? "\n" : nx === "t" ? "\t" : nx;
                    i += 2;
                } else v += src[i++];
            }
            if (i >= n) throw new ParseError("this string is never closed", { s, e: Math.min(n, s + 1) });
            i++;
            out.push({ t: "str", v, s, e: i });
        } else if (c === "'") {
            const m = /^'([A-Za-z_][A-Za-z0-9_]*)(?!')/.exec(src.slice(i));
            if (!m) throw new ParseError("characters in single quotes are not supported here (only lifetimes like 'a)", { s: i, e: i + 1 }, true);
            out.push({ t: "lt", v: "'" + m[1], s: i, e: i + m[0].length });
            i += m[0].length;
        } else {
            const three = src.slice(i, i + 3);
            const two = src.slice(i, i + 2);
            const p = PUNCT3.includes(three) ? three : PUNCT2.includes(two) ? two : c;
            if (!"{}()[]<>;:,.&*+-/%=!#|".includes(p[0])) throw new ParseError(`unknown character \`${c}\``, { s: i, e: i + 1 });
            out.push({ t: "p", v: p, s: i, e: i + p.length });
            i += p.length;
        }
    }
    out.push({ t: "eof", v: "", s: n, e: n });
    return out;
}

// ---------------------------------------------------------------- parser
const UNSUPPORTED_WORDS = new Set(["match", "loop", "impl_trait", "trait", "enum", "mod", "const", "static", "unsafe", "async", "move", "dyn", "where", "pub", "type"]);

class Parser {
    i = 0;
    constructor(
        private toks: Tok[],
        private src: string,
    ) {}
    get tok() {
        return this.toks[this.i];
    }
    peek(k = 1) {
        return this.toks[Math.min(this.i + k, this.toks.length - 1)];
    }
    is(v: string) {
        const t = this.tok;
        return (t.t === "p" || t.t === "id") && t.v === v;
    }
    isAt(k: number, v: string) {
        const t = this.peek(k);
        return (t.t === "p" || t.t === "id") && t.v === v;
    }
    eat(v: string) {
        if (this.is(v)) {
            this.i++;
            return true;
        }
        return false;
    }
    describe(t: Tok) {
        return t.t === "eof" ? "the end of the code" : `\`${this.src.slice(t.s, t.e)}\``;
    }
    expect(v: string, what?: string): Tok {
        if (!this.is(v)) throw new ParseError(`expected ${what ?? `\`${v}\``}, found ${this.describe(this.tok)}`, { s: this.tok.s, e: Math.max(this.tok.e, this.tok.s + (this.tok.t === "eof" ? 0 : 0)) });
        return this.toks[this.i++];
    }
    ident(what = "a name"): Tok {
        const t = this.tok;
        if (t.t !== "id") throw new ParseError(`expected ${what}, found ${this.describe(t)}`, { s: t.s, e: t.e });
        if (UNSUPPORTED_WORDS.has(t.v)) throw new ParseError(`\`${t.v}\` is not part of the small Rust used here`, { s: t.s, e: t.e }, true);
        this.i++;
        return t;
    }
    prevEnd() {
        return this.toks[this.i - 1].e;
    }

    // ---- items
    program(): Program {
        const structs: StructItem[] = [];
        const fns: FnItem[] = [];
        const uses: string[] = [];
        while (this.tok.t !== "eof") {
            if (this.is("use")) {
                this.i++;
                let last = "";
                while (!this.is(";")) {
                    if ((this.tok.t as string) === "eof") throw new ParseError("expected `;` after `use`", { s: this.tok.s, e: this.tok.s + 1 });
                    if (this.tok.t === "id") {
                        last = this.tok.v;
                        if (this.isAt(1, "," ) || this.isAt(1, "}") || this.isAt(1, ";")) uses.push(last);
                    }
                    this.i++;
                }
                this.i++;
                continue;
            }
            let derives: string[] = [];
            let derivesSpan: Span | undefined;
            if (this.is("#")) {
                const s = this.tok.s;
                this.i++;
                this.expect("[");
                const name = this.ident();
                if (name.v !== "derive") throw new ParseError("only #[derive(...)] is supported", { s: name.s, e: name.e }, true);
                this.expect("(");
                while (!this.is(")")) {
                    derives.push(this.ident().v);
                    if (!this.eat(",")) break;
                }
                this.expect(")");
                this.expect("]");
                derivesSpan = { s, e: this.prevEnd() };
                if (!this.is("struct")) throw new ParseError("#[derive] must be followed by a struct", { s: this.tok.s, e: this.tok.e }, true);
            }
            if (this.is("struct")) structs.push(this.struct(derives, derivesSpan));
            else if (this.is("fn")) fns.push(this.fn());
            else if (this.is("impl")) fns.push(...this.impl());
            else throw new ParseError(`expected \`fn\` or \`struct\`, found ${this.describe(this.tok)}`, { s: this.tok.s, e: this.tok.e });
            derives = [];
        }
        return { structs, fns, uses };
    }
    lifetimeParams(): string[] {
        const lts: string[] = [];
        if (this.eat("<")) {
            while (!this.is(">")) {
                if (this.tok.t !== "lt") throw new ParseError("only lifetime parameters like <'a> are supported here", { s: this.tok.s, e: this.tok.e }, true);
                lts.push(this.tok.v);
                this.i++;
                if (!this.eat(",")) break;
            }
            this.expect(">");
        }
        return lts;
    }
    struct(derives: string[], derivesSpan?: Span): StructItem {
        const s = this.expect("struct").s;
        const name = this.ident("a struct name");
        const lts = this.lifetimeParams();
        this.expect("{");
        const fields: StructItem["fields"] = [];
        while (!this.is("}")) {
            const f = this.ident("a field name");
            this.expect(":");
            const ty = this.type();
            fields.push({ name: f.v, ty, span: { s: f.s, e: this.prevEnd() } });
            if (!this.eat(",")) break;
        }
        this.expect("}");
        return { name: name.v, nameSpan: { s: name.s, e: name.e }, lts, fields, derives, derivesSpan, span: { s, e: this.prevEnd() } };
    }
    impl(): FnItem[] {
        this.expect("impl");
        const lts = this.lifetimeParams();
        const name = this.ident("a type name");
        if (this.eat("<")) {
            while (!this.is(">")) {
                if (this.tok.t === "lt") this.i++;
                else throw new ParseError("only lifetimes can be given here", { s: this.tok.s, e: this.tok.e }, true);
                if (!this.eat(",")) break;
            }
            this.expect(">");
        }
        this.expect("{");
        const out: FnItem[] = [];
        while (!this.is("}")) {
            if (!this.is("fn")) throw new ParseError(`expected \`fn\`, found ${this.describe(this.tok)}`, { s: this.tok.s, e: this.tok.e });
            const f = this.fn();
            f.impl = { name: name.v, lts };
            out.push(f);
        }
        this.expect("}");
        return out;
    }
    fn(): FnItem {
        const s = this.expect("fn").s;
        const name = this.ident("a function name");
        const lts = this.lifetimeParams();
        this.expect("(");
        const params: Param[] = [];
        let self: FnItem["self"];
        while (!this.is(")")) {
            const ps = this.tok.s;
            if (this.is("&") && (this.isAt(1, "self") || (this.isAt(1, "mut") && this.isAt(2, "self")) || (this.peek().t === "lt" && (this.isAt(2, "self") || (this.isAt(2, "mut") && this.isAt(3, "self")))))) {
                this.i++;
                if (this.tok.t === "lt") this.i++;
                const m = this.eat("mut");
                this.expect("self");
                self = { kind: m ? "mut" : "ref", span: { s: ps, e: this.prevEnd() } };
            } else if (this.is("self") || (this.is("mut") && this.isAt(1, "self"))) {
                this.eat("mut");
                this.expect("self");
                self = { kind: "val", span: { s: ps, e: this.prevEnd() } };
            } else {
                const m = this.eat("mut");
                const p = this.ident("a parameter name");
                this.expect(":");
                const ty = this.type();
                params.push({ name: p.v, mut: m, ty, nameSpan: { s: p.s, e: p.e } });
            }
            if (!this.eat(",")) break;
        }
        this.expect(")");
        let ret: TypeAst | undefined;
        if (this.eat("->")) ret = this.type();
        const body = this.block();
        return { name: name.v, nameSpan: { s: name.s, e: name.e }, lts, self, params, ret, body, span: { s, e: this.prevEnd() } };
    }

    // ---- types
    type(): TypeAst {
        const s = this.tok.s;
        if (this.is("&") || this.is("&&")) {
            const double = this.is("&&");
            this.i++;
            let lt: string | undefined;
            if (this.tok.t === "lt") {
                lt = this.tok.v;
                this.i++;
            }
            const mut = this.eat("mut");
            const inner = this.type();
            const r: TypeAst = { k: "ref", mut, lt, inner, span: { s, e: this.prevEnd() } };
            return double ? { k: "ref", mut: false, inner: r, span: r.span } : r;
        }
        if (this.eat("(")) {
            this.expect(")", "`)` (tuples are not supported, only the unit type `()`)");
            return { k: "unit", span: { s, e: this.prevEnd() } };
        }
        if (this.eat("[")) {
            const inner = this.type();
            this.expect("]");
            return { k: "slice", inner, span: { s, e: this.prevEnd() } };
        }
        const name = this.ident("a type");
        const args: TypeAst[] = [];
        const lts: string[] = [];
        if (this.eat("<")) {
            while (!this.is(">")) {
                if (this.tok.t === "lt") {
                    lts.push(this.tok.v);
                    this.i++;
                } else args.push(this.type());
                if (!this.eat(",")) break;
            }
            this.expect(">");
        }
        return { k: "path", name: name.v, args, lts, span: { s, e: this.prevEnd() } };
    }

    // ---- blocks and statements
    block(): Block {
        const s = this.expect("{").s;
        const stmts: Stmt[] = [];
        let tail: Expr | undefined;
        while (!this.is("}")) {
            if (this.tok.t === "eof") throw new ParseError("this block is never closed: expected `}`", { s, e: s + 1 });
            const ss = this.tok.s;
            if (this.eat(";")) continue;
            if (this.is("let")) {
                this.i++;
                const m = this.eat("mut");
                const nm = this.ident("a variable name");
                let ty: TypeAst | undefined;
                if (this.eat(":")) ty = this.type();
                let init: Expr | undefined;
                if (this.eat("=")) init = this.expr();
                this.expect(";");
                stmts.push({ k: "let", name: nm.v, mut: m, ty, init, span: { s: ss, e: this.prevEnd() }, nameSpan: { s: nm.s, e: nm.e } });
                continue;
            }
            const e = this.expr();
            if (this.eat(";")) stmts.push({ k: "expr", e, semi: true, span: { s: ss, e: this.prevEnd() } });
            else if (this.is("}")) tail = e;
            else if (e.k === "if" || e.k === "block" || e.k === "for" || e.k === "while") stmts.push({ k: "expr", e, semi: false, span: { s: ss, e: this.prevEnd() } });
            else throw new ParseError(`expected \`;\` or \`}\`, found ${this.describe(this.tok)}`, { s: this.tok.s, e: this.tok.e });
        }
        this.expect("}");
        return { stmts, tail, span: { s, e: this.prevEnd() } };
    }

    // ---- expressions (lowest precedence first)
    private noStruct = false;
    expr(): Expr {
        return this.assign();
    }
    exprNoStruct(): Expr {
        const old = this.noStruct;
        this.noStruct = true;
        try {
            return this.expr();
        } finally {
            this.noStruct = old;
        }
    }
    assign(): Expr {
        const l = this.range();
        for (const op of ["=", "+=", "-=", "*=", "/="]) {
            if (this.is(op)) {
                this.i++;
                const r = this.assign();
                return { k: "assign", op, l, r, span: { s: l.span.s, e: r.span.e } };
            }
        }
        return l;
    }
    range(): Expr {
        const s = this.tok.s;
        if (this.is("..")) {
            this.i++;
            const hi = this.canStartExpr() ? this.or() : undefined;
            return { k: "range", hi, span: { s, e: this.prevEnd() } };
        }
        const lo = this.or();
        if (this.is("..")) {
            this.i++;
            const hi = this.canStartExpr() ? this.or() : undefined;
            return { k: "range", lo, hi, span: { s: lo.span.s, e: this.prevEnd() } };
        }
        return lo;
    }
    canStartExpr() {
        const t = this.tok;
        if (t.t === "int" || t.t === "str") return true;
        if (t.t === "id") return !["as"].includes(t.v);
        return ["(", "&", "&&", "*", "-", "!", "{"].includes(t.v) && !(t.v === "{" && this.noStruct);
    }
    bin(next: () => Expr, ops: string[]): Expr {
        let l = next();
        for (;;) {
            const op = ops.find((o) => this.is(o));
            if (!op) return l;
            this.i++;
            const r = next();
            l = { k: "bin", op, l, r, span: { s: l.span.s, e: r.span.e } };
        }
    }
    or(): Expr {
        return this.bin(() => this.and(), ["||"]);
    }
    and(): Expr {
        return this.bin(() => this.cmp(), ["&&"]);
    }
    cmp(): Expr {
        return this.bin(() => this.add(), ["==", "!=", "<=", ">=", "<", ">"]);
    }
    add(): Expr {
        return this.bin(() => this.mul(), ["+", "-"]);
    }
    mul(): Expr {
        return this.bin(() => this.unary(), ["*", "/", "%"]);
    }
    unary(): Expr {
        const s = this.tok.s;
        if (this.is("&") || this.is("&&")) {
            const double = this.is("&&");
            this.i++;
            const mut = this.eat("mut");
            const e = this.unary();
            const inner: Expr = { k: "ref", mut, e, span: { s: s + (double ? 1 : 0), e: e.span.e } };
            return double ? { k: "ref", mut: false, e: inner, span: { s, e: e.span.e } } : inner;
        }
        if (this.is("*") || this.is("-") || this.is("!")) {
            const op = this.tok.v as "*" | "-" | "!";
            this.i++;
            const e = this.unary();
            return { k: "unary", op, e, span: { s, e: e.span.e } };
        }
        return this.postfix();
    }
    postfix(): Expr {
        let e = this.primary();
        for (;;) {
            if (this.is(".")) {
                this.i++;
                const nm = this.tok;
                if (nm.t === "int") throw new ParseError("tuples are not supported here", { s: nm.s, e: nm.e }, true);
                this.ident("a field or method name");
                if (this.is("(")) {
                    const args = this.args();
                    e = { k: "mcall", recv: e, name: nm.v, args, span: { s: e.span.s, e: this.prevEnd() }, nameSpan: { s: nm.s, e: nm.e } };
                } else e = { k: "field", obj: e, name: nm.v, span: { s: e.span.s, e: nm.e }, nameSpan: { s: nm.s, e: nm.e } };
            } else if (this.is("(") && e.k === "path") {
                const args = this.args();
                e = { k: "call", f: e, args, span: { s: e.span.s, e: this.prevEnd() } };
            } else if (this.is("[")) {
                this.i++;
                const old = this.noStruct;
                this.noStruct = false;
                const idx = this.expr();
                this.noStruct = old;
                this.expect("]");
                e = { k: "index", obj: e, idx, span: { s: e.span.s, e: this.prevEnd() } };
            } else return e;
        }
    }
    args(): Expr[] {
        this.expect("(");
        const old = this.noStruct;
        this.noStruct = false;
        const out: Expr[] = [];
        while (!this.is(")")) {
            out.push(this.expr());
            if (!this.eat(",")) break;
        }
        this.noStruct = old;
        this.expect(")");
        return out;
    }
    primary(): Expr {
        const t = this.tok;
        const s = t.s;
        if (t.t === "int") {
            this.i++;
            return { k: "int", v: Number(t.v), span: { s, e: t.e } };
        }
        if (t.t === "str") {
            this.i++;
            return { k: "str", v: t.v, span: { s, e: t.e } };
        }
        if (this.is("(")) {
            this.i++;
            const old = this.noStruct;
            this.noStruct = false;
            if (this.eat(")")) {
                this.noStruct = old;
                return { k: "path", segs: ["()"], span: { s, e: this.prevEnd() } };
            }
            const e = this.expr();
            this.noStruct = old;
            if (this.is(",")) throw new ParseError("tuples are not supported here", { s: this.tok.s, e: this.tok.e }, true);
            this.expect(")");
            return e;
        }
        if (this.is("{")) {
            const old = this.noStruct;
            this.noStruct = false;
            const b = this.block();
            this.noStruct = old;
            return { k: "block", b, span: b.span };
        }
        if (t.v === "||" || t.v === "|") throw new ParseError("closures are not part of the small Rust used here", { s: t.s, e: t.e }, true);
        if (t.t !== "id") throw new ParseError(`expected an expression, found ${this.describe(t)}`, { s: t.s, e: Math.max(t.e, t.s + 1) });
        if (t.v === "true" || t.v === "false") {
            this.i++;
            return { k: "bool", v: t.v === "true", span: { s, e: t.e } };
        }
        if (t.v === "if") return this.ifExpr();
        if (t.v === "return") {
            this.i++;
            const e = this.canStartExpr() ? this.expr() : undefined;
            return { k: "return", e, span: { s, e: this.prevEnd() } };
        }
        if (t.v === "for") {
            this.i++;
            const nm = this.ident("a loop variable");
            this.expect("in");
            const iter = this.exprNoStruct();
            const old = this.noStruct;
            this.noStruct = false;
            const body = this.block();
            this.noStruct = old;
            return { k: "for", name: nm.v, nameSpan: { s: nm.s, e: nm.e }, iter, body, span: { s, e: this.prevEnd() } };
        }
        if (t.v === "while") {
            this.i++;
            const cond = this.exprNoStruct();
            const old = this.noStruct;
            this.noStruct = false;
            const body = this.block();
            this.noStruct = old;
            return { k: "while", cond, body, span: { s, e: this.prevEnd() } };
        }
        const first = this.ident("an expression");
        // macros: println!, format!, vec!
        if (this.is("!") && this.isAt(1, "(") || (this.is("!") && this.isAt(1, "["))) {
            return this.macro(first);
        }
        const segs = [first.v];
        while (this.is("::")) {
            this.i++;
            segs.push(this.ident("a name").v);
        }
        // struct literal
        if (!this.noStruct && this.is("{") && /^[A-Z]/.test(segs[segs.length - 1]) && segs.length === 1) {
            this.i++;
            const fields: { name: string; e: Expr; span: Span }[] = [];
            while (!this.is("}")) {
                const f = this.ident("a field name");
                let e: Expr;
                if (this.eat(":")) e = this.expr();
                else e = { k: "path", segs: [f.v], span: { s: f.s, e: f.e } };
                fields.push({ name: f.v, e, span: { s: f.s, e: this.prevEnd() } });
                if (!this.eat(",")) break;
            }
            this.expect("}");
            return { k: "struct", name: segs[0], fields, span: { s, e: this.prevEnd() } };
        }
        return { k: "path", segs, span: { s, e: this.prevEnd() } };
    }
    macro(name: Tok): Expr {
        this.expect("!");
        const close = this.is("[") ? "]" : ")";
        this.i++;
        const old = this.noStruct;
        this.noStruct = false;
        let fmt: string | undefined;
        let fmtSpan: Span | undefined;
        const args: Expr[] = [];
        if (name.v === "println" || name.v === "print" || name.v === "format") {
            if (this.tok.t === "str") {
                fmt = this.tok.v;
                fmtSpan = { s: this.tok.s, e: this.tok.e };
                this.i++;
                while (this.eat(",")) {
                    if (this.is(close)) break;
                    args.push(this.expr());
                }
            } else if (!(name.v === "println" && this.is(close))) throw new ParseError("expected a format string like \"{}\"", { s: this.tok.s, e: this.tok.e });
        } else if (name.v === "vec") {
            while (!this.is(close)) {
                args.push(this.expr());
                if (this.eat(";")) {
                    throw new ParseError("vec![x; n] is not supported here, list the items instead", { s: this.tok.s, e: this.tok.e }, true);
                }
                if (!this.eat(",")) break;
            }
        } else throw new ParseError(`the macro \`${name.v}!\` is not supported here (try println!, format! or vec!)`, { s: name.s, e: name.e + 1 }, true);
        this.noStruct = old;
        this.expect(close);
        return { k: "macro", name: name.v, fmt, fmtSpan, args, span: { s: name.s, e: this.prevEnd() } };
    }
    ifExpr(): Expr {
        const s = this.expect("if").s;
        const cond = this.exprNoStruct();
        const old = this.noStruct;
        this.noStruct = false;
        const then = this.block();
        let els: Expr | undefined;
        if (this.eat("else")) {
            if (this.is("if")) els = this.ifExpr();
            else {
                const b = this.block();
                els = { k: "block", b, span: b.span };
            }
        }
        this.noStruct = old;
        return { k: "if", cond, then, els, span: { s, e: this.prevEnd() } };
    }
}

export function parse(src: string): Program {
    const toks = lex(src);
    return new Parser(toks, src).program();
}
