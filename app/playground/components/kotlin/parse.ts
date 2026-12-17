/* eslint-disable @typescript-eslint/no-explicit-any */
// Kotlin Quest: the parser. Reads the Kotlin that this course teaches and builds a syntax tree.
import { KError } from "../../exposed-quest/kotlin-parse";
import { lex, type Tok } from "./lex";

export type N = { k: string; line: number } & Record<string, any>;
export type TypeRef = { n: string; args: TypeRef[]; nullable: boolean; fn?: { recv?: TypeRef; params: TypeRef[]; ret: TypeRef } };
export type Param = { name: string; type?: TypeRef; def?: N; vararg?: boolean; prop?: "val" | "var"; mods: string[]; line: number };
export type FunDef = { name: string; tparams: string[]; recv?: TypeRef; params: Param[]; ret?: TypeRef; body?: N; mods: string[]; line: number };
export type Member = { k: "prop"; name: string; pat?: string[]; mutable: boolean; type?: TypeRef; init?: N; getter?: N; setter?: { param: string; body: N }; delegate?: N; mods: string[]; recv?: TypeRef; privateSet?: boolean; line: number } | { k: "init"; body: N; line: number } | { k: "fun"; def: FunDef } | { k: "class"; def: ClassDef };
export type SuperRef = { type: TypeRef; args?: N[]; named?: (string | undefined)[]; by?: N };
export type ClassDef = {
    name: string;
    kind: "class" | "interface" | "object" | "enum";
    mods: string[];
    tparams: string[];
    ctor?: Param[];
    supers: SuperRef[];
    members: Member[];
    secondary: { params: Param[]; deleg?: { kind: "this" | "super"; args: N[] }; body?: N; line: number }[];
    entries: { name: string; args: N[]; named: (string | undefined)[]; body?: Member[]; line: number }[];
    companion?: ClassDef;
    line: number;
    anon?: boolean;
};
export type PropMember = Extract<Member, { k: "prop" }>;
export type Program = { imports: string[]; funs: FunDef[]; classes: ClassDef[]; props: PropMember[]; order: (FunDef | ClassDef | Member)[] };

export const KEYWORDS = new Set(["fun", "val", "var", "if", "else", "when", "for", "while", "do", "return", "break", "continue", "class", "interface", "object", "is", "in", "as", "try", "catch", "finally", "throw", "null", "true", "false", "this", "super", "typealias", "package", "import"]);
const MODS = new Set(["public", "private", "protected", "internal", "open", "final", "abstract", "override", "sealed", "data", "enum", "inner", "companion", "lateinit", "const", "vararg", "inline", "operator", "infix", "suspend", "tailrec", "reified", "crossinline", "noinline", "annotation", "external", "expect", "actual"]);
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%="]);
const LEVELS: string[][] = [[], ["||"], ["&&"], ["==", "!=", "===", "!=="], ["<", ">", "<=", ">="], [], [], [], ["..", "..<"], ["+", "-"], ["*", "/", "%"]];

class Parser {
    toks: Tok[];
    p = 0;
    ign = 0;
    constructor(toks: Tok[]) {
        this.toks = toks;
    }
    get tok() {
        return this.toks[this.p];
    }
    at(n = 1) {
        return this.toks[Math.min(this.p + n, this.toks.length - 1)];
    }
    isOp(v: string, t: Tok = this.tok) {
        return t.t === "op" && t.v === v;
    }
    isId(v: string, t: Tok = this.tok) {
        return t.t === "id" && t.v === v;
    }
    nlStop(t: Tok = this.tok) {
        return t.nl && this.ign === 0;
    }
    describe(t: Tok = this.tok) {
        return t.t === "eof" ? "the end of the file" : t.t === "str" ? "a string" : `'${t.v}'`;
    }
    err(msg: string, line = this.tok.line): never {
        throw new KError("syntax", msg, line);
    }
    next() {
        return this.toks[this.p++];
    }
    accept(v: string) {
        if (this.isOp(v)) {
            this.p++;
            return true;
        }
        return false;
    }
    acceptId(v: string) {
        if (this.isId(v)) {
            this.p++;
            return true;
        }
        return false;
    }
    expect(v: string) {
        if (!this.accept(v)) this.err(`Expecting '${v}' but found ${this.describe()}`);
    }
    expectId(v: string) {
        if (!this.acceptId(v)) this.err(`Expecting '${v}' but found ${this.describe()}`);
    }
    ident(): string {
        const t = this.tok;
        if (t.t !== "id" || (KEYWORDS.has(t.v) && !t.v.startsWith("`"))) this.err(`Expecting an identifier but found ${this.describe()}`);
        this.p++;
        return t.v.startsWith("`") ? t.v.slice(1) : t.v;
    }
    skipSemis() {
        while (this.isOp(";")) this.p++;
    }
    node(k: string, line: number, rest: Record<string, any> = {}): N {
        return { k, line, ...rest };
    }

    // ---------- types ----------
    type(): TypeRef {
        while (this.isId("suspend")) this.p++;
        let t: TypeRef;
        if (this.isOp("(")) {
            const save = this.p;
            this.p++;
            const params: TypeRef[] = [];
            this.ign++;
            while (!this.isOp(")")) {
                if (this.tok.t === "id" && this.isOp(":", this.at())) this.p += 2;
                params.push(this.type());
                if (!this.accept(",")) break;
            }
            this.ign--;
            this.expect(")");
            if (this.accept("->")) t = { n: "Function", args: [], nullable: false, fn: { params, ret: this.type() } };
            else {
                this.p = save + 1;
                this.ign++;
                t = this.type();
                this.ign--;
                this.expect(")");
            }
        } else {
            let name = this.ident();
            let args: TypeRef[] = [];
            const typeArgs = () => {
                if (!this.isOp("<")) return;
                this.p++;
                args = [];
                for (;;) {
                    if (this.accept("*")) args.push({ n: "Any", args: [], nullable: true });
                    else {
                        if (this.isId("out") || this.isId("in")) this.p++;
                        args.push(this.type());
                    }
                    if (!this.accept(",")) break;
                }
                this.expect(">");
            };
            typeArgs();
            while (this.isOp(".") && this.at().t === "id") {
                if (this.isOp("(", this.at())) break;
                this.p++;
                name = this.ident();
                typeArgs();
            }
            t = { n: name, args, nullable: false };
            if (this.isOp(".") && this.isOp("(", this.at())) {
                this.p += 2;
                const params: TypeRef[] = [];
                this.ign++;
                while (!this.isOp(")")) {
                    params.push(this.type());
                    if (!this.accept(",")) break;
                }
                this.ign--;
                this.expect(")");
                this.expect("->");
                t = { n: "Function", args: [], nullable: false, fn: { recv: t, params, ret: this.type() } };
            }
        }
        if (this.isOp("?") && !this.nlStop()) {
            this.p++;
            t.nullable = true;
        }
        return t;
    }
    tryTypeArgs(): TypeRef[] | null {
        if (!this.isOp("<")) return null;
        const save = this.p;
        try {
            this.p++;
            const args: TypeRef[] = [];
            for (;;) {
                if (this.accept("*")) args.push({ n: "Any", args: [], nullable: true });
                else args.push(this.type());
                if (!this.accept(",")) break;
            }
            this.expect(">");
            return args;
        } catch {
            this.p = save;
            return null;
        }
    }
    tparams(): string[] {
        const out: string[] = [];
        if (!this.accept("<")) return out;
        for (;;) {
            while (this.isId("out") || this.isId("in") || this.isId("reified")) this.p++;
            out.push(this.ident());
            if (this.accept(":")) this.type();
            if (!this.accept(",")) break;
        }
        this.expect(">");
        return out;
    }

    // ---------- declarations ----------
    skipAnnotations() {
        while (this.isOp("@") && this.at().t === "id") {
            this.p += 2;
            if (this.isOp("(") && !this.tok.sp) this.skipParens();
        }
    }
    skipParens() {
        let d = 0;
        do {
            if (this.isOp("(")) d++;
            if (this.isOp(")")) d--;
            this.p++;
        } while (d > 0 && this.toks[this.p].t !== "eof");
    }
    modifiers(): string[] {
        const mods: string[] = [];
        for (;;) {
            this.skipAnnotations();
            const t = this.tok;
            if (t.t === "id" && MODS.has(t.v) && !this.nlStopMod() && (this.at().t === "id" || this.isOp("@", this.at()))) {
                // a modifier is followed by another word (not by '=', '(' or '.')
                mods.push(t.v);
                this.p++;
            } else break;
        }
        return mods;
    }
    nlStopMod() {
        return false;
    }
    isDeclStart() {
        const save = this.p;
        try {
            this.modifiers();
            const t = this.tok;
            return t.t === "id" && (["fun", "val", "var", "class", "interface", "object", "typealias", "init"].includes(t.v) || (t.v === "constructor" && this.isOp("(", this.at())));
        } finally {
            this.p = save;
        }
    }
    program(): Program {
        const prog: Program = { imports: [], funs: [], classes: [], props: [], order: [] };
        this.skipSemis();
        if (this.isId("package")) {
            this.p++;
            this.qname();
        }
        for (;;) {
            this.skipSemis();
            if (!this.isId("import")) break;
            this.p++;
            let q = this.qname();
            if (this.accept(".")) {
                this.expect("*");
                q += ".*";
            }
            if (this.acceptId("as")) this.ident();
            prog.imports.push(q);
        }
        while (this.tok.t !== "eof") {
            this.skipSemis();
            if ((this.tok.t as string) === "eof") break;
            const line = this.tok.line;
            const mods = this.modifiers();
            const t = this.tok;
            if (this.isId("fun")) {
                const f = this.funDecl(mods);
                prog.funs.push(f);
                prog.order.push(f);
            } else if (this.isId("class") || this.isId("interface") || this.isId("object")) {
                const c = this.classDecl(mods);
                prog.classes.push(c);
                prog.order.push(c);
            } else if (this.isId("val") || this.isId("var")) {
                const m = this.propDecl(mods);
                prog.props.push(m);
                prog.order.push(m);
            } else if (this.isId("typealias")) {
                this.p++;
                this.ident();
                this.tparams();
                this.expect("=");
                this.type();
            } else if (this.isId("import")) this.err("Imports must come at the top of the file", line);
            else
                this.err(`Kotlin does not run loose statements at the top of a file. Put your code inside fun main() { ... }. (I found ${this.describe(t)}.)`, t.line);
        }
        return prog;
    }
    qname(): string {
        let q = this.ident();
        while (this.isOp(".") && this.at().t === "id") {
            this.p++;
            q += "." + this.ident();
        }
        return q;
    }
    funDecl(mods: string[]): FunDef {
        const line = this.tok.line;
        this.expectId("fun");
        const tparams = this.tparams();
        // name, maybe with receiver: List<T>.foo or String?.foo
        let recv: TypeRef | undefined;
        let name = "";
        for (;;) {
            let seg = this.ident();
            let args: TypeRef[] = [];
            if (this.isOp("<")) args = this.tryTypeArgs() ?? [];
            let nullable = false;
            if (this.isOp("?") && this.isOp(".", this.at())) {
                this.p++;
                nullable = true;
            }
            if (this.isOp(".")) {
                this.p++;
                recv = { n: seg, args, nullable };
                seg = "";
                continue;
            }
            name = seg;
            break;
        }
        const params = this.params();
        let ret: TypeRef | undefined;
        if (this.accept(":")) ret = this.type();
        let body: N | undefined;
        if (this.isOp("{")) body = this.block();
        else if (this.accept("=")) body = this.node("ret1", this.tok.line, { e: this.expr() });
        return { name, tparams, recv, params, ret, body, mods, line };
    }
    params(): Param[] {
        this.expect("(");
        this.ign++;
        const out: Param[] = [];
        while (!this.isOp(")")) {
            const mods = this.modifiers();
            const line = this.tok.line;
            let prop: "val" | "var" | undefined;
            if (this.isId("val") || this.isId("var")) prop = this.next().v as "val" | "var";
            const name = this.ident();
            let type: TypeRef | undefined;
            if (this.accept(":")) type = this.type();
            let def: N | undefined;
            if (this.accept("=")) def = this.expr();
            out.push({ name, type, def, vararg: mods.includes("vararg"), prop, mods, line });
            if (!this.accept(",")) break;
        }
        this.ign--;
        this.expect(")");
        return out;
    }
    propDecl(mods: string[]): Member & { k: "prop" } {
        const line = this.tok.line;
        const mutable = this.next().v === "var";
        this.tparams();
        let recv: TypeRef | undefined;
        let name = "";
        let pat: string[] | undefined;
        if (this.isOp("(")) {
            pat = [];
            this.p++;
            while (!this.isOp(")")) {
                pat.push(this.ident());
                if (this.accept(":")) this.type();
                if (!this.accept(",")) break;
            }
            this.expect(")");
        } else {
            for (;;) {
                const seg = this.ident();
                if (this.isOp("<")) this.tryTypeArgs();
                if (this.isOp(".")) {
                    this.p++;
                    recv = { n: seg, args: [], nullable: false };
                    continue;
                }
                name = seg;
                break;
            }
        }
        let type: TypeRef | undefined;
        if (this.accept(":")) type = this.type();
        const m: Member & { k: "prop" } = { k: "prop", name, pat, mutable, type, mods, recv, line };
        if (this.accept("=")) m.init = this.expr();
        else if (this.isId("by")) {
            this.p++;
            m.delegate = this.expr();
        }
        // getter / setter
        for (;;) {
            const save = this.p;
            const t = this.tok;
            if (t.t === "id" && (t.v === "private" || t.v === "protected") && this.isId("set", this.at()) && !this.isOp("(", this.at(2))) {
                this.p += 2;
                m.privateSet = true;
                continue;
            }
            if (t.t === "id" && (t.v === "get" || t.v === "set") && this.isOp("(", this.at())) {
                this.p++;
                this.expect("(");
                let pn = "value";
                if (!this.isOp(")")) {
                    pn = this.ident();
                    if (this.accept(":")) this.type();
                }
                this.expect(")");
                if (this.accept(":")) this.type();
                let body: N;
                if (this.accept("=")) body = this.node("ret1", t.line, { e: this.expr() });
                else body = this.block();
                if (t.v === "get") m.getter = body;
                else m.setter = { param: pn, body };
            } else {
                this.p = save;
                break;
            }
        }
        return m;
    }
    classDecl(mods: string[]): ClassDef {
        const line = this.tok.line;
        let kw = this.next().v;
        if (kw === "interface" || (kw === "class" && mods.includes("enum")) === false) {
            /* keep kw */
        }
        let kind: ClassDef["kind"] = kw === "interface" ? "interface" : kw === "object" ? "object" : "class";
        if (kw === "class" && mods.includes("enum")) kind = "enum";
        if (kw === "interface" && this.isId("class")) kw = "interface";
        const name = this.tok.t === "id" && !this.isOp("{") ? this.ident() : "";
        const def: ClassDef = { name, kind, mods, tparams: this.tparams(), supers: [], members: [], secondary: [], entries: [], line };
        if (kind === "class" || kind === "enum") {
            const save = this.p;
            this.modifiers();
            if (this.isOp("(") || this.isId("constructor")) {
                if (this.isId("constructor")) this.p++;
                def.ctor = this.params();
            } else this.p = save;
        }
        if (this.accept(":")) this.superList(def);
        if (this.isId("where")) this.err("'where' constraints are not part of this game");
        if (this.isOp("{")) this.classBody(def);
        return def;
    }
    superList(def: ClassDef) {
        for (;;) {
            const type = this.type();
            const s: SuperRef = { type };
            if (this.isOp("(") && !this.nlStop()) {
                const a = this.callArgs();
                s.args = a.map((x) => x.e);
                s.named = a.map((x) => x.name);
            }
            if (this.isId("by")) {
                this.p++;
                s.by = this.expr();
            }
            def.supers.push(s);
            if (!this.accept(",")) break;
        }
    }
    classBody(def: ClassDef) {
        this.expect("{");
        const savedIgn = this.ign;
        this.ign = 0;
        this.skipSemis();
        if (def.kind === "enum") {
            while (this.tok.t === "id" && !this.isOp(";") && !this.isOp("}")) {
                this.skipAnnotations();
                const line = this.tok.line;
                const name = this.ident();
                let args: N[] = [];
                let named: (string | undefined)[] = [];
                if (this.isOp("(")) {
                    const a = this.callArgs();
                    args = a.map((x) => x.e);
                    named = a.map((x) => x.name);
                }
                let body: Member[] | undefined;
                if (this.isOp("{")) {
                    const sub: ClassDef = { name: "", kind: "class", mods: [], tparams: [], supers: [], members: [], secondary: [], entries: [], line };
                    this.classBody(sub);
                    body = sub.members;
                }
                def.entries.push({ name, args, named, body, line });
                if (!this.accept(",")) break;
            }
            this.accept(";");
        }
        for (;;) {
            this.skipSemis();
            if (this.isOp("}")) break;
            if (this.tok.t === "eof") this.err("Expecting '}' to close the class body");
            const line = this.tok.line;
            const mods = this.modifiers();
            if (this.isId("fun")) def.members.push({ k: "fun", def: this.funDecl(mods) });
            else if (this.isId("val") || this.isId("var")) def.members.push(this.propDecl(mods));
            else if (this.isId("init") && this.isOp("{", this.at())) {
                this.p++;
                def.members.push({ k: "init", body: this.block(), line });
            } else if (this.isId("constructor")) {
                this.p++;
                const params = this.params();
                let deleg: { kind: "this" | "super"; args: N[] } | undefined;
                if (this.accept(":")) {
                    const kw = this.next().v;
                    if (kw !== "this" && kw !== "super") this.err("Expecting 'this' or 'super' after ':' in a constructor", line);
                    deleg = { kind: kw, args: this.callArgs().map((x) => x.e) };
                }
                def.secondary.push({ params, deleg, body: this.isOp("{") ? this.block() : undefined, line });
            } else if (this.isId("companion") || (mods.includes("companion") && this.isId("object"))) {
                if (this.isId("companion")) this.p++;
                const c = this.classDecl([...mods, "companion"]);
                c.name = c.name || "Companion";
                def.companion = c;
            } else if (this.isId("class") || this.isId("interface") || this.isId("object")) def.members.push({ k: "class", def: this.classDecl(mods) });
            else this.err(`Unexpected ${this.describe()} in a class body`);
        }
        this.expect("}");
        this.ign = savedIgn;
    }

    // ---------- statements ----------
    block(): N {
        const line = this.tok.line;
        this.expect("{");
        const savedIgn = this.ign;
        this.ign = 0;
        const stmts: N[] = [];
        for (;;) {
            this.skipSemis();
            if (this.isOp("}")) break;
            if (this.tok.t === "eof") this.err("Expecting '}' but found the end of the file", line);
            stmts.push(this.stmt());
        }
        this.expect("}");
        this.ign = savedIgn;
        return this.node("block", line, { stmts });
    }
    endStmt() {
        if (this.isOp(";") || this.isOp("}") || this.tok.t === "eof" || this.tok.nl) return;
        this.err(`Unexpected ${this.describe()}. Use ';' or a new line to separate statements.`);
    }
    stmt(): N {
        const s = this.stmt1();
        this.endStmt();
        return s;
    }
    stmt1(): N {
        const t = this.tok;
        const line = t.line;
        this.skipAnnotations();
        // labels: name@ for ...
        if (t.t === "id" && this.isOp("@", this.at()) && !this.at().sp && !KEYWORDS.has(t.v)) {
            this.p += 2;
            const s = this.stmt1();
            s.label = t.v;
            return s;
        }
        if (this.isDeclStart()) {
            const mods = this.modifiers();
            if (this.isId("fun")) return this.node("fundecl", line, { def: this.funDecl(mods) });
            if (this.isId("val") || this.isId("var")) {
                const m = this.propDecl(mods);
                return this.node("val", line, { m });
            }
            if (this.isId("class") || this.isId("interface") || this.isId("object")) return this.node("classdecl", line, { def: this.classDecl(mods) });
        }
        if (this.isId("for")) return this.forStmt();
        if (this.isId("while")) {
            this.p++;
            this.expect("(");
            this.ign++;
            const cond = this.expr();
            this.ign--;
            this.expect(")");
            const body = this.body();
            return this.node("while", line, { cond, body });
        }
        if (this.isId("do")) {
            this.p++;
            const body = this.body();
            this.expectId("while");
            this.expect("(");
            this.ign++;
            const cond = this.expr();
            this.ign--;
            this.expect(")");
            return this.node("dowhile", line, { cond, body });
        }
        return this.expr();
    }
    body(): N {
        if (this.isOp("{")) return this.block();
        if (this.isOp(";")) {
            this.p++;
            return this.node("block", this.tok.line, { stmts: [] });
        }
        return this.stmt1();
    }
    forStmt(): N {
        const line = this.tok.line;
        this.p++;
        this.expect("(");
        this.ign++;
        let vars: string[];
        let destruct = false;
        if (this.accept("(")) {
            destruct = true;
            vars = [];
            while (!this.isOp(")")) {
                vars.push(this.ident());
                if (!this.accept(",")) break;
            }
            this.expect(")");
        } else vars = [this.ident()];
        if (this.accept(":")) this.type();
        this.expectId("in");
        const iter = this.expr();
        this.ign--;
        this.expect(")");
        const body = this.body();
        return this.node("for", line, { vars, destruct, iter, body });
    }

    // ---------- expressions ----------
    expr(): N {
        const left = this.binary(1);
        const t = this.tok;
        if (t.t === "op" && ASSIGN.has(t.v) && !(this.nlStop(t) && false)) {
            if (left.k !== "id" && left.k !== "mem" && left.k !== "idx") this.err("The left side of an assignment must be a variable, a property or an index", t.line);
            this.p++;
            const value = this.expr();
            return this.node("assign", t.line, { op: t.v, target: left, value });
        }
        return left;
    }
    binary(level: number): N {
        if (level > 11) return this.prefix();
        if (level === 11) {
            let left = this.prefix();
            while (this.isId("as") && !this.nlStop()) {
                const line = this.next().line;
                const safe = this.accept("?");
                left = this.node("as", line, { e: left, type: this.type(), safe });
            }
            return left;
        }
        let left = this.binary(level + 1);
        for (;;) {
            const t = this.tok;
            const line = t.line;
            if (level === 5) {
                // in, !in, is, !is
                if (this.nlStop(t)) break;
                if (this.isId("in")) {
                    this.p++;
                    left = this.node("in", line, { e: left, r: this.binary(6), neg: false });
                    continue;
                }
                if (this.isId("is")) {
                    this.p++;
                    left = this.node("is", line, { e: left, type: this.type(), neg: false });
                    continue;
                }
                if (this.isOp("!") && !this.at().sp && (this.isId("in", this.at()) || this.isId("is", this.at()))) {
                    this.p++;
                    const w = this.next().v;
                    left = w === "in" ? this.node("in", line, { e: left, r: this.binary(6), neg: true }) : this.node("is", line, { e: left, type: this.type(), neg: true });
                    continue;
                }
                break;
            }
            if (level === 6) {
                if (this.isOp("?:")) {
                    this.p++;
                    left = this.node("elvis", line, { l: left, r: this.binary(7) });
                    continue;
                }
                break;
            }
            if (level === 7) {
                if (t.t === "id" && !KEYWORDS.has(t.v) && !this.nlStop(t) && !(t.v === "by" || t.v === "where") && !this.isOp("{", this.at()) && !(this.isOp("->", this.at()) && false)) {
                    this.p++;
                    const right = this.binary(8);
                    left = this.node("infix", line, { name: t.v, l: left, r: right });
                    continue;
                }
                break;
            }
            if (t.t === "op" && LEVELS[level].includes(t.v) && !(this.nlStop(t) && level !== 1 && level !== 2)) {
                this.p++;
                const right = this.binary(level + 1);
                left = this.node(level === 1 ? "or" : level === 2 ? "and" : "bin", line, { op: t.v, l: left, r: right });
                continue;
            }
            break;
        }
        return left;
    }
    prefix(): N {
        const t = this.tok;
        if (t.t === "op" && (t.v === "-" || t.v === "+" || t.v === "!")) {
            this.p++;
            const e = this.prefix();
            if (t.v === "-" && e.k === "num" && !e.neg) return { ...e, v: typeof e.v === "bigint" ? -e.v : -e.v, neg: true };
            return this.node("un", t.line, { op: t.v, e });
        }
        if (t.t === "op" && (t.v === "++" || t.v === "--")) {
            this.p++;
            return this.node("incdec", t.line, { op: t.v, prefix: true, target: this.prefix() });
        }
        return this.postfix();
    }
    callArgs(): { name?: string; spread?: boolean; e: N }[] {
        this.expect("(");
        this.ign++;
        const args: { name?: string; spread?: boolean; e: N }[] = [];
        while (!this.isOp(")")) {
            let name: string | undefined;
            let spread = false;
            if (this.tok.t === "id" && this.isOp("=", this.at()) && !KEYWORDS.has(this.tok.v)) {
                name = this.ident();
                this.p++;
            }
            if (this.accept("*")) spread = true;
            args.push({ name, spread, e: this.expr() });
            if (!this.accept(",")) break;
        }
        this.ign--;
        this.expect(")");
        return args;
    }
    trailing(args: { name?: string; spread?: boolean; e: N }[]): boolean {
        if (this.isOp("{") && !this.nlStop()) {
            args.push({ e: this.lambda() });
            return true;
        }
        // label@ { ... }
        return false;
    }
    postfix(): N {
        let e = this.primary();
        for (;;) {
            const t = this.tok;
            const line = t.line;
            if (this.isOp(".") || this.isOp("?.") || ((this.isOp("!!") || false) && false)) {
                this.p++;
                const safe = t.v === "?.";
                if (this.isOp("(")) this.err("Unexpected '(' after '.'");
                const name = this.ident();
                const save = this.p;
                const targs = this.tryTypeArgs();
                if (targs && !(this.isOp("(") || this.isOp("{"))) this.p = save;
                if (this.isOp("(") && !this.nlStop()) {
                    const args = this.callArgs();
                    this.trailing(args);
                    e = this.node("call", line, { fn: this.node("mem", line, { obj: e, name, safe }), args });
                } else if (this.isOp("{") && !this.nlStop() && targs) {
                    const args: any[] = [];
                    this.trailing(args);
                    e = this.node("call", line, { fn: this.node("mem", line, { obj: e, name, safe }), args });
                } else if (this.isOp("{") && !this.nlStop()) {
                    const args: any[] = [];
                    this.trailing(args);
                    e = this.node("call", line, { fn: this.node("mem", line, { obj: e, name, safe }), args });
                } else e = this.node("mem", line, { obj: e, name, safe });
            } else if (this.isOp("(") && !this.nlStop()) {
                const args = this.callArgs();
                this.trailing(args);
                e = this.node("call", line, { fn: e, args });
            } else if (this.isOp("[") && !this.nlStop()) {
                this.p++;
                this.ign++;
                const args: N[] = [];
                while (!this.isOp("]")) {
                    args.push(this.expr());
                    if (!this.accept(",")) break;
                }
                this.ign--;
                this.expect("]");
                e = this.node("idx", line, { obj: e, args });
            } else if ((this.isOp("++") || this.isOp("--")) && !this.nlStop()) {
                this.p++;
                e = this.node("incdec", line, { op: t.v, prefix: false, target: e });
            } else if (this.isOp("!!") && !this.nlStop()) {
                this.p++;
                e = this.node("nn", line, { e });
            } else if (this.isOp("::") && !this.nlStop()) {
                this.p++;
                if (this.isId("class")) {
                    this.p++;
                    e = this.node("classref", line, { e });
                } else e = this.node("fnref", line, { recv: e, name: this.ident() });
            } else break;
        }
        return e;
    }
    lambda(): N {
        const line = this.tok.line;
        this.expect("{");
        const savedIgn = this.ign;
        this.ign = 0;
        let params: { name?: string; pat?: string[] }[] | undefined;
        // look ahead for 'params ->'
        let q = this.p;
        let ok = false;
        for (; q < this.toks.length; q++) {
            const t = this.toks[q];
            if (t.t === "op" && t.v === "->") {
                ok = true;
                break;
            }
            if (t.t === "id" && !KEYWORDS.has(t.v)) continue;
            if (t.t === "op" && [",", ":", "?", "<", ">", "(", ")", ".", "*"].includes(t.v)) continue;
            break;
        }
        if (ok) {
            params = [];
            while (!this.isOp("->")) {
                if (this.accept("(")) {
                    const pat: string[] = [];
                    while (!this.isOp(")")) {
                        pat.push(this.ident());
                        if (this.accept(":")) this.type();
                        if (!this.accept(",")) break;
                    }
                    this.expect(")");
                    params.push({ pat });
                } else {
                    const name = this.ident();
                    if (this.accept(":")) this.type();
                    params.push({ name });
                }
                if (!this.accept(",")) break;
            }
            this.expect("->");
        }
        const stmts: N[] = [];
        for (;;) {
            this.skipSemis();
            if (this.isOp("}")) break;
            if (this.tok.t === "eof") this.err("Expecting '}' to close the lambda", line);
            stmts.push(this.stmt());
        }
        this.expect("}");
        this.ign = savedIgn;
        return this.node("lambda", line, { params, body: this.node("block", line, { stmts }) });
    }
    strNode(t: Tok): N {
        const parts: (string | N)[] = [];
        for (const p of t.parts ?? []) {
            if ("s" in p) parts.push(p.s);
            else {
                const sub = new Parser(lex(p.code, p.line));
                const e = sub.expr();
                if (sub.tok.t !== "eof") this.err(`I could not read this part of the string: \${${p.code}}`, p.line);
                parts.push(e);
            }
        }
        return this.node("str", t.line, { parts });
    }
    label(): string | undefined {
        if (this.isOp("@") && !this.tok.sp) {
            this.p++;
            return this.ident();
        }
        return undefined;
    }
    primary(): N {
        const t = this.tok;
        const line = t.line;
        if (t.t === "num") {
            this.p++;
            return this.node("num", line, { kind: t.kind, v: t.num });
        }
        if (t.t === "str") {
            this.p++;
            return this.strNode(t);
        }
        if (t.t === "chr") {
            this.p++;
            return this.node("chr", line, { v: t.v });
        }
        if (t.t === "op") {
            if (t.v === "(") {
                this.p++;
                this.ign++;
                const e = this.expr();
                this.ign--;
                this.expect(")");
                return this.node("paren", line, { e });
            }
            if (t.v === "{") return this.lambda();
            if (t.v === "::") {
                this.p++;
                return this.node("fnref", line, { name: this.ident() });
            }
            if (t.v === "@") this.err(`Unexpected '@'`);
            this.err(`Expecting an expression but found ${this.describe()}`);
        }
        if (t.t === "eof") this.err("Expecting an expression but found the end of the file");
        // identifiers and keywords
        switch (t.v) {
            case "true":
            case "false":
                this.p++;
                return this.node("bool", line, { v: t.v === "true" });
            case "null":
                this.p++;
                return this.node("null", line);
            case "this":
                this.p++;
                return this.node("this", line, { label: this.label() });
            case "super": {
                this.p++;
                if (this.isOp("<")) this.tryTypeArgs();
                this.label();
                return this.node("super", line);
            }
            case "if":
                return this.ifExpr();
            case "when":
                return this.whenExpr();
            case "try":
                return this.tryExpr();
            case "throw":
                this.p++;
                return this.node("throw", line, { e: this.expr() });
            case "return": {
                this.p++;
                const label = this.label();
                let e: N | undefined;
                if (!this.tok.nl && !this.isOp("}") && !this.isOp(";") && this.tok.t !== "eof") e = this.expr();
                return this.node("ret", line, { e, label });
            }
            case "break":
            case "continue":
                this.p++;
                return this.node(t.v === "break" ? "brk" : "cont", line, { label: this.label() });
            case "object": {
                this.p++;
                const def: ClassDef = { name: "", kind: "class", mods: [], tparams: [], supers: [], members: [], secondary: [], entries: [], line, anon: true };
                if (this.accept(":")) this.superList(def);
                if (this.isOp("{")) this.classBody(def);
                return this.node("objlit", line, { def });
            }
            case "fun":
                this.err("Anonymous functions are not part of this game. Use a lambda: { x -> ... }");
        }
        if (KEYWORDS.has(t.v) && !t.v.startsWith("`")) this.err(`Unexpected '${t.v}'`);
        const name = this.ident();
        const save = this.p;
        if (this.isOp("<") && !this.tok.sp) {
            const targs = this.tryTypeArgs();
            if (targs && (this.isOp("(") || this.isOp("{"))) {
                const args = this.isOp("(") ? this.callArgs() : [];
                this.trailing(args);
                return this.node("call", line, { fn: this.node("id", line, { name }), args, targs });
            }
            this.p = save;
        }
        if (this.isOp("{") && !this.nlStop() && !this.isLabelBrace()) {
            const args: any[] = [];
            this.trailing(args);
            return this.node("call", line, { fn: this.node("id", line, { name }), args });
        }
        return this.node("id", line, { name });
    }
    isLabelBrace() {
        return false;
    }
    ifExpr(): N {
        const line = this.next().line;
        this.expect("(");
        this.ign++;
        const cond = this.expr();
        this.ign--;
        this.expect(")");
        const then = this.body();
        let els: N | undefined;
        const save = this.p;
        this.skipSemis();
        if (this.isId("else")) {
            this.p++;
            els = this.body();
        } else this.p = save;
        return this.node("if", line, { cond, then, else: els });
    }
    whenExpr(): N {
        const line = this.next().line;
        let subj: N | undefined;
        let bind: string | undefined;
        if (this.accept("(")) {
            this.ign++;
            if ((this.isId("val") || this.isId("var")) && this.at().t === "id") {
                this.p++;
                bind = this.ident();
                this.expect("=");
            }
            subj = this.expr();
            this.ign--;
            this.expect(")");
        }
        this.expect("{");
        const savedIgn = this.ign;
        this.ign = 0;
        const br: N[] = [];
        for (;;) {
            this.skipSemis();
            if (this.isOp("}")) break;
            if (this.tok.t === "eof") this.err("Expecting '}' to close the 'when'", line);
            const bl = this.tok.line;
            const conds: N[] = [];
            let isElse = false;
            if (this.isId("else")) {
                this.p++;
                isElse = true;
            } else {
                for (;;) {
                    const cl = this.tok.line;
                    if (this.isId("in")) {
                        this.p++;
                        conds.push(this.node("cin", cl, { e: this.binary(6), neg: false }));
                    } else if (this.isId("is")) {
                        this.p++;
                        conds.push(this.node("cis", cl, { type: this.type(), neg: false }));
                    } else if (this.isOp("!") && (this.isId("in", this.at()) || this.isId("is", this.at()))) {
                        this.p++;
                        if (this.next().v === "in") conds.push(this.node("cin", cl, { e: this.binary(6), neg: true }));
                        else conds.push(this.node("cis", cl, { type: this.type(), neg: true }));
                    } else conds.push(this.node("cexpr", cl, { e: this.expr() }));
                    if (!this.accept(",")) break;
                    if (this.isOp("->")) break;
                }
            }
            if (!this.isOp("->")) this.err(`Expecting '->' in a 'when' branch but found ${this.describe()}`);
            this.p++;
            const body = this.isOp("{") ? this.block() : this.stmt1();
            this.endStmt();
            br.push(this.node("branch", bl, { conds, isElse, body }));
        }
        this.expect("}");
        this.ign = savedIgn;
        return this.node("when", line, { subj, bind, br });
    }
    tryExpr(): N {
        const line = this.next().line;
        const body = this.block();
        const catches: { name: string; type: TypeRef; body: N }[] = [];
        let fin: N | undefined;
        while (this.isId("catch")) {
            this.p++;
            this.expect("(");
            const name = this.ident();
            this.expect(":");
            const type = this.type();
            this.accept(",");
            this.expect(")");
            catches.push({ name, type, body: this.block() });
        }
        if (this.isId("finally")) {
            this.p++;
            fin = this.block();
        }
        if (!catches.length && !fin) this.err("A 'try' expression must have at least one 'catch' or a 'finally' block", line);
        return this.node("try", line, { body, catches, fin });
    }
}

export function parseProgram(src: string): Program {
    return new Parser(lex(src)).program();
}
