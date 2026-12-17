// jOOQ Quest: runs the Java that java-parse.ts read. This file is the Java part: variables, statements, operators,
// strings, lists, exceptions, System.out and the "does this class exist" checks. The jOOQ part is in lib-jooq.ts.

import {
    JError,
    type ClassDecl,
    type Expr,
    type Import,
    type MethodDecl,
    type Pos,
    type Program,
    type Stmt,
    type TypeRef,
} from "./java-parse";
import type { Cell, JDb, Table } from "./db";
import { DEC, D, I, L, isNum, javaDouble, type Num, type Val } from "./sqlgen";
import {
    CLASS_PKG,
    ClassRef,
    Conn,
    DSL_FUNCS,
    DtoObj,
    JExc,
    JList,
    KNOWN_PACKAGES,
    Lambda,
    PrintStream,
    QueryBase,
    STATIC_HOSTS,
    Scope,
    compileErr,
    fqName,
    isExceptionClass,
    isSubclass,
    noSymbol,
    str,
    thrown,
    toJExc,
    typeName,
} from "./runtime";
import { libCall, libDsl, libNew, libStatic, libStaticField } from "./lib-jooq";

export type LogKind = "select" | "insert" | "update" | "delete" | "plain" | "tx";
export type LogEntry = {
    kind: LogKind;
    /** the SQL with ? markers (or the text of a transaction step) */
    sql: string;
    /** the bind values as SQL literals */
    binds: string[];
    /** the same SQL with the values filled in */
    inlined: string;
    /** the rows a SELECT (or RETURNING) gave back */
    rows?: Table;
    /** rows changed by INSERT, UPDATE or DELETE */
    affected?: number;
    /** a batch ran this statement once per bind list */
    batch?: number;
    /** something to tell the player, e.g. "failed" or a warning that jOOQ would only log */
    note?: string;
    line: number;
};

class Ret {
    constructor(public v: Val) {}
}
class Brk {}
class Cont {}

const STEP_LIMIT = 200_000;

export class Interp {
    stdout: string[] = [];
    log: LogEntry[] = [];
    queries: QueryBase[] = [];
    lastRows: Table | null = null;
    /** the position of the statement or call that is running, for errors thrown by the library */
    pos: Pos = { line: 0, col: 0 };
    txDepth = 0;
    private steps = 0;
    private classes = new Map<string, ClassDecl>();
    private methods = new Map<string, MethodDecl[]>();
    private statics = new Map<string, { v: Val; type: string }>();
    private explicit = new Map<string, string>();
    private wildcards = new Set<string>();
    private staticStars = new Set<string>();
    private staticNames = new Map<string, string>();
    private mainClass = "Main";

    constructor(public db: JDb) {}

    /** the components of a record declared in the program: [{ name, type }], or null */
    userRecord(name: string): { name: string; type: string }[] | null {
        const c = this.classes.get(name);
        return c && c.kind === "record" ? c.comps.map((p) => ({ name: p.name, type: p.type.name })) : null;
    }

    out(line: string) {
        this.stdout.push(line);
    }
    tick() {
        if (++this.steps > STEP_LIMIT) throw thrown("Error", `The game stopped your program after ${STEP_LIMIT} steps. Is there a loop that never ends?`, this.pos);
    }

    // ---------- loading ----------

    load(prog: Program) {
        this.checkImports(prog.imports);
        for (const c of prog.classes) {
            if (this.classes.has(c.name)) throw compileErr(`duplicate class: ${c.name}`, c.pos);
            this.classes.set(c.name, c);
            this.methods.set(c.name, c.methods);
        }
        const root = new Scope();
        for (const c of prog.classes) {
            for (const f of c.fields) {
                if (!f.isStatic) throw compileErr("non-static variable cannot be referenced from a static context. Declare it static.", f.pos);
                this.pos = f.pos;
                this.resolveType(f.type);
                const v = f.init ? this.eval(f.init, root) : null;
                this.checkAssign(f.type, v, f.init?.pos ?? f.pos);
                this.statics.set(f.name, { v, type: f.type.name });
            }
        }
        const host = prog.classes.find((c) => c.methods.some((m) => m.name === "main"));
        if (!host) throw new JError("runtime", "Main method not found in class " + prog.classes[0].name + ", please define the main method as:\n   public static void main(String[] args)", 0, 0, "");
        this.mainClass = host.name;
    }

    runMain() {
        const m = this.methods.get(this.mainClass)!.find((x) => x.name === "main")!;
        if (!m.isStatic) throw new JError("runtime", `Main method is not static in class ${this.mainClass}, please define the main method as:\n   public static void main(String[] args)`, 0, 0, "");
        this.invoke(m, [new JList()]);
    }

    private checkImports(imports: Import[]) {
        for (const i of imports) {
            const dot = i.path.lastIndexOf(".");
            const at = { line: i.pos.line, col: i.pos.col + 7 + (i.isStatic ? 7 : 0) + (i.star ? i.path.length : dot) };
            if (i.isStatic) {
                const host = i.star ? i.path : i.path.slice(0, dot);
                const member = i.star ? "*" : i.path.slice(dot + 1);
                const known = STATIC_HOSTS[host];
                if (!known) {
                    const simple = host.slice(host.lastIndexOf(".") + 1);
                    const p = host.slice(0, host.lastIndexOf("."));
                    throw compileErr(KNOWN_PACKAGES.has(p) ? "cannot find symbol" : `package ${p} does not exist`, at, KNOWN_PACKAGES.has(p) ? [`  symbol:   class ${simple}`, `  location: package ${p}`] : []);
                }
                if (member === "*") this.staticStars.add(host);
                else {
                    const ok = known === "dsl" ? DSL_FUNCS.has(member) : known.includes(member);
                    if (!ok) throw compileErr("cannot find symbol", at, [`  symbol:   static ${member}`, `  location: class ${host.slice(host.lastIndexOf(".") + 1)}`]);
                    this.staticNames.set(member, host);
                }
                continue;
            }
            if (i.star) {
                if (!KNOWN_PACKAGES.has(i.path)) throw compileErr(`package ${i.path} does not exist`, at);
                this.wildcards.add(i.path);
                continue;
            }
            const pkg = i.path.slice(0, dot);
            const name = i.path.slice(dot + 1);
            if (!KNOWN_PACKAGES.has(pkg)) throw compileErr(`package ${pkg} does not exist`, at);
            if (CLASS_PKG[name] !== pkg && !(name === "Record" && pkg === "java.lang")) throw compileErr("cannot find symbol", at, [`  symbol:   class ${name}`, `  location: package ${pkg}`]);
            this.explicit.set(name, i.path);
        }
    }

    /** Is this class name visible here? Throws the javac error if not. Returns the simple name. */
    resolveClass(name: string, pos: Pos): string {
        if (this.classes.has(name)) return name;
        if (name.includes(".")) {
            const simple = name.slice(name.lastIndexOf(".") + 1);
            if (CLASS_PKG[simple] && fqName(simple) === name) return simple;
            const pkg = name.slice(0, name.lastIndexOf("."));
            throw compileErr(KNOWN_PACKAGES.has(pkg) ? "cannot find symbol" : `package ${pkg} does not exist`, pos, KNOWN_PACKAGES.has(pkg) ? [`  symbol:   class ${simple}`, `  location: package ${pkg}`] : []);
        }
        if (name === "Record") {
            if (this.explicit.has("Record")) return name;
            if (this.wildcards.has("org.jooq")) throw compileErr("reference to Record is ambiguous", pos, ["  both class org.jooq.Record in org.jooq and class java.lang.Record in java.lang match", "  (Add import org.jooq.Record; to say which one you mean.)"]);
            return name;
        }
        if (/^(int|long|double|boolean|char|byte|short|float|void|var)$/.test(name)) return name;
        const pkg = CLASS_PKG[name];
        if (pkg === "java.lang" || this.explicit.has(name) || (pkg && this.wildcards.has(pkg))) return name;
        throw noSymbol(pos, "class", name, `class ${this.mainClass}`);
    }
    resolveType(t: TypeRef) {
        this.resolveClass(t.name, t.pos);
        t.args.forEach((a) => this.resolveType(a));
    }

    // ---------- type checks of assignments ----------

    checkAssign(type: TypeRef, v: Val, pos: Pos) {
        if (type.dims > 0) return;
        const tn = type.name.replace(/^java\.lang\./, "");
        const bad = (what = typeName(v)) => compileErr(`incompatible types: ${what} cannot be converted to ${tn}`, pos);
        const n = isNum(v) ? v : null;
        switch (tn) {
            case "String":
                if (v !== null && typeof v !== "string") throw bad();
                return;
            case "boolean":
            case "Boolean":
                if (typeof v !== "boolean" && !(v === null && tn === "Boolean")) throw bad();
                return;
            case "int":
            case "long":
            case "double": {
                if (!n || n.t === "dec") throw bad();
                const rank = { int: 0, long: 1, double: 2, dec: 3 };
                if (rank[n.t] > rank[tn]) throw compileErr(`incompatible types: possible lossy conversion from ${n.t} to ${tn}`, pos);
                return;
            }
            case "Integer":
            case "Long":
            case "Double": {
                if (v === null) return;
                const want = tn === "Integer" ? "int" : tn === "Long" ? "long" : "double";
                if (!n || n.t !== want) throw bad();
                return;
            }
            case "BigDecimal":
                if (v !== null && !(n && n.t === "dec")) throw bad();
                return;
            case "List":
            case "ArrayList":
                if (v !== null && !(v instanceof JList)) throw bad();
                return;
        }
    }

    // ---------- calling ----------

    private invoke(m: MethodDecl, args: Val[]): Val {
        this.tick();
        if (args.length !== m.params.length) throw compileErr(`method ${m.name} cannot be applied to given types`, this.pos, [`  required: ${m.params.map((p) => p.type.name).join(",") || "no arguments"}`, `  found:    ${args.map(typeName).join(",") || "no arguments"}`, "  reason: actual and formal argument lists differ in length"]);
        const scope = new Scope();
        m.params.forEach((p, i) => {
            this.checkAssign(p.type, args[i], this.pos);
            scope.vars.set(p.name, { v: args[i], type: p.type.name });
        });
        try {
            this.exec(m.body, scope);
        } catch (e) {
            if (e instanceof Ret) return e.v;
            throw e;
        }
        return null;
    }

    callLambda(l: Lambda, args: Val[]): Val {
        this.tick();
        const scope = new Scope(l.scope);
        l.params.forEach((p, i) => scope.vars.set(p, { v: args[i] ?? null }));
        if ("t" in l.body && (l.body as Stmt).t === "block") {
            try {
                this.exec(l.body as Stmt, scope);
            } catch (e) {
                if (e instanceof Ret) return e.v;
                throw e;
            }
            return null;
        }
        return this.eval(l.body as Expr, scope);
    }

    // ---------- statements ----------

    exec(s: Stmt, scope: Scope): void {
        this.tick();
        this.pos = s.pos;
        switch (s.t) {
            case "block": {
                const inner = new Scope(scope);
                for (const x of s.body) this.exec(x, inner);
                return;
            }
            case "local": {
                this.resolveType(s.type);
                if (scope.find(s.name)) throw compileErr(`variable ${s.name} is already defined in method main(String[])`, s.pos);
                let v: Val = null;
                if (s.init) {
                    v = this.eval(s.init, scope);
                    this.pos = s.init.pos;
                    this.checkAssign(s.type, v, s.init.pos);
                } else if (s.type.name === "var") throw compileErr("cannot infer type for local variable " + s.name, s.pos, ["  (cannot use 'var' on variable without initializer)"]);
                scope.vars.set(s.name, { v, type: s.type.name });
                return;
            }
            case "expr":
                this.eval(s.e, scope);
                return;
            case "if":
                if (this.truthy(this.eval(s.c, scope), s.c.pos)) this.exec(s.a, new Scope(scope));
                else if (s.b) this.exec(s.b, new Scope(scope));
                return;
            case "while":
                while (this.truthy(this.eval(s.c, scope), s.c.pos)) {
                    this.tick();
                    try {
                        this.exec(s.body, new Scope(scope));
                    } catch (e) {
                        if (e instanceof Brk) break;
                        if (!(e instanceof Cont)) throw e;
                    }
                }
                return;
            case "for": {
                const inner = new Scope(scope);
                if (s.init) this.exec(s.init, inner);
                while (!s.c || this.truthy(this.eval(s.c, inner), s.c.pos)) {
                    this.tick();
                    try {
                        this.exec(s.body, new Scope(inner));
                    } catch (e) {
                        if (e instanceof Brk) break;
                        if (!(e instanceof Cont)) throw e;
                    }
                    s.update.forEach((u) => this.eval(u, inner));
                }
                return;
            }
            case "foreach": {
                this.resolveType(s.type);
                const it = this.eval(s.iter, scope);
                const items = this.iterate(it, s.iter.pos);
                for (const item of items) {
                    this.tick();
                    this.pos = s.pos;
                    this.checkAssign(s.type, item, s.iter.pos);
                    const inner = new Scope(scope);
                    inner.vars.set(s.name, { v: item, type: s.type.name });
                    try {
                        this.exec(s.body, inner);
                    } catch (e) {
                        if (e instanceof Brk) break;
                        if (!(e instanceof Cont)) throw e;
                    }
                }
                return;
            }
            case "return":
                throw new Ret(s.e ? this.eval(s.e, scope) : null);
            case "break":
                throw new Brk();
            case "continue":
                throw new Cont();
            case "throw": {
                const v = this.eval(s.e, scope);
                if (v === null) throw thrown("NullPointerException", 'Cannot throw exception because "<expr>" is null', s.pos);
                if (!(v instanceof JExc)) throw compileErr(`incompatible types: ${typeName(v)} cannot be converted to Throwable`, s.e.pos);
                throw thrown(v.cls, v.msg, s.pos);
            }
            case "try":
                return this.execTry(s, scope);
        }
    }

    private execTry(s: Extract<Stmt, { t: "try" }>, scope: Scope) {
        const inner = new Scope(scope);
        try {
            try {
                for (const r of s.resources) this.exec(r, inner);
                this.exec(s.body, inner);
            } finally {
                for (const r of [...s.resources].reverse()) {
                    const v = inner.vars.get(r.name)?.v;
                    if (v instanceof Conn) v.closed = true;
                }
            }
        } catch (e) {
            if (!(e instanceof JError) || e.kind !== "runtime") {
                if (e instanceof JError || e instanceof Ret || e instanceof Brk || e instanceof Cont) throw e;
                throw e;
            }
            const exc = toJExc(e);
            const hit = s.catches.find((c) =>
                c.types.some((t) => {
                    const simple = this.resolveClass(t.name, t.pos);
                    if (!isExceptionClass(simple)) throw compileErr(`incompatible types: ${simple} cannot be converted to Throwable`, t.pos);
                    return isSubclass(exc.cls, simple);
                }),
            );
            if (!hit) {
                if (s.fin) this.exec(s.fin, new Scope(scope));
                throw e;
            }
            const cs = new Scope(scope);
            cs.vars.set(hit.name, { v: exc });
            try {
                this.exec(hit.body, cs);
            } finally {
                if (s.fin) this.exec(s.fin, new Scope(scope));
            }
            return;
        }
        if (s.fin) this.exec(s.fin, new Scope(scope));
    }

    private truthy(v: Val, pos: Pos): boolean {
        if (typeof v !== "boolean") throw compileErr(`incompatible types: ${typeName(v)} cannot be converted to boolean`, pos);
        return v;
    }

    iterate(v: Val, pos: Pos): Val[] {
        if (v instanceof JList) return [...v.items];
        if (v && typeof v === "object" && "recs" in v) return [...(v as { recs: Val[] }).recs];
        if (v === null) throw thrown("NullPointerException", 'Cannot invoke "java.lang.Iterable.iterator()" because the value is null', pos);
        throw compileErr("for-each not applicable to expression type", pos, ["  required: array or java.lang.Iterable", `  found:    ${typeName(v)}`]);
    }

    // ---------- expressions ----------

    private qualified(e: Expr): string | null {
        const parts: string[] = [];
        let cur = e;
        while (cur.t === "field") {
            parts.unshift(cur.name);
            cur = cur.obj;
        }
        if (cur.t !== "name") return null;
        parts.unshift(cur.name);
        return parts.join(".");
    }

    private lookup(name: string, scope: Scope, pos: Pos): Val {
        const sc = scope.find(name);
        if (sc) return sc.vars.get(name)!.v;
        const st = this.statics.get(name);
        if (st) return st.v;
        const host = this.staticNames.get(name);
        if (host) return libStaticField(this, host.slice(host.lastIndexOf(".") + 1), name, pos);
        for (const h of this.staticStars) {
            const known = STATIC_HOSTS[h];
            if (known !== "dsl" && known.includes(name)) return libStaticField(this, h.slice(h.lastIndexOf(".") + 1), name, pos);
        }
        if (this.classes.has(name) || CLASS_PKG[name]) return new ClassRef(this.resolveClass(name, pos));
        throw noSymbol(pos, "variable", name, `class ${this.mainClass}`);
    }

    private args(list: Expr[], scope: Scope): Val[] {
        const out = list.map((a) => this.eval(a, scope));
        for (const v of out) if (v instanceof QueryBase) v.used = true;
        return out;
    }

    eval(e: Expr, scope: Scope): Val {
        switch (e.t) {
            case "lit":
                if (e.kind === "int") return I(e.v as number);
                if (e.kind === "long") return L(e.v as number);
                if (e.kind === "double") return D(e.v as number);
                return e.v as Val;
            case "name":
                return this.lookup(e.name, scope, e.pos);
            case "field": {
                const q = this.qualified(e);
                if (q && !scope.find(q.split(".")[0]) && !this.statics.has(q.split(".")[0]) && q.includes(".")) {
                    const simple = q.slice(q.lastIndexOf(".") + 1);
                    if (CLASS_PKG[simple] && fqName(simple) === q) return new ClassRef(simple);
                }
                const obj = this.eval(e.obj, scope);
                this.pos = e.pos;
                if (obj instanceof ClassRef) {
                    if (this.classes.has(obj.name)) {
                        const st = this.statics.get(e.name);
                        if (st) return st.v;
                    }
                    return libStaticField(this, obj.name, e.name, e.pos);
                }
                if (obj === null) throw thrown("NullPointerException", `Cannot read field "${e.name}" because ${this.describe(e.obj)} is null`, e.pos);
                return libCall(this, obj, "$field", [e.name], e.pos);
            }
            case "call":
                return this.evalCall(e, scope);
            case "new":
                return this.evalNew(e, scope);
            case "lambda":
                return new Lambda(e.params, e.body, scope);
            case "classlit":
                return new ClassRef(this.resolveClass(e.type.name, e.type.pos));
            case "cast": {
                const v = this.eval(e.e, scope);
                const tn = e.type.name;
                if (isNum(v) && (tn === "int" || tn === "long" || tn === "double")) {
                    const t = Math.trunc(v.v);
                    return tn === "int" ? I(v.t === "double" || v.t === "dec" ? t | 0 : v.v | 0) : tn === "long" ? L(t) : D(v.v);
                }
                this.checkAssign(e.type, v, e.pos);
                return v;
            }
            case "un": {
                const v = this.eval(e.e, scope);
                if (e.op === "!") return !this.truthy(v, e.e.pos);
                if (!isNum(v)) throw compileErr(`bad operand type ${typeName(v)} for unary operator '${e.op}'`, e.pos);
                return e.op === "-" ? { ...v, v: -v.v, boxed: false } : v;
            }
            case "cond":
                return this.truthy(this.eval(e.c, scope), e.c.pos) ? this.eval(e.a, scope) : this.eval(e.b, scope);
            case "bin":
                return this.evalBin(e, scope);
            case "assign": {
                const val = this.eval(e.value, scope);
                this.pos = e.pos;
                if (e.target.t !== "name") throw compileErr("unexpected type", e.target.pos, ["  required: variable", "  found:    value"]);
                const name = e.target.name;
                const sc = scope.find(name);
                const slot = sc ? sc.vars.get(name)! : this.statics.get(name);
                if (!slot) throw noSymbol(e.target.pos, "variable", name, `class ${this.mainClass}`);
                let next = val;
                if (e.op !== "=") next = this.binop(e.op.slice(0, -1), slot.v, val, e.pos);
                if (slot.type) this.checkAssign({ name: slot.type, args: [], dims: 0, pos: e.pos }, next, e.value.pos);
                slot.v = next;
                return next;
            }
            case "incdec": {
                if (e.target.t !== "name") throw compileErr("unexpected type", e.pos, ["  required: variable", "  found:    value"]);
                const sc = scope.find(e.target.name);
                const slot = sc ? sc.vars.get(e.target.name)! : this.statics.get(e.target.name);
                if (!slot) throw noSymbol(e.target.pos, "variable", e.target.name, `class ${this.mainClass}`);
                const old = slot.v;
                if (!isNum(old)) throw compileErr(`bad operand type ${typeName(old)} for unary operator '${e.op}'`, e.pos);
                slot.v = { ...old, v: old.v + (e.op === "++" ? 1 : -1), boxed: false };
                return e.prefix ? slot.v : old;
            }
        }
    }

    /** how javac-style helpful NullPointerException messages name an expression */
    private describe(e: Expr): string {
        if (e.t === "name") return `"${e.name}"`;
        if (e.t === "call") return `the return value of "${e.name}()"`;
        return "the value";
    }

    private evalBin(e: Extract<Expr, { t: "bin" }>, scope: Scope): Val {
        if (e.op === "&&" || e.op === "||") {
            const l = this.truthy(this.eval(e.l, scope), e.l.pos);
            if (e.op === "&&" ? !l : l) return l;
            return this.truthy(this.eval(e.r, scope), e.r.pos);
        }
        const l = this.eval(e.l, scope);
        const r = this.eval(e.r, scope);
        return this.binop(e.op, l, r, e.pos);
    }

    binop(op: string, l: Val, r: Val, pos: Pos): Val {
        if (op === "+" && (typeof l === "string" || typeof r === "string")) return str(l) + str(r);
        if (op === "==" || op === "!=") {
            let eq: boolean;
            if (isNum(l) && isNum(r)) eq = l.v === r.v;
            else eq = l === r;
            return op === "==" ? eq : !eq;
        }
        if (!isNum(l) || !isNum(r)) {
            throw compileErr(`bad operand types for binary operator '${op}'`, pos, [`  first type:  ${typeName(l)}`, `  second type: ${typeName(r)}`]);
        }
        const rank = { int: 0, long: 1, double: 2, dec: 3 };
        const t = rank[l.t] >= rank[r.t] ? l.t : r.t;
        const make = (v: number): Num => (t === "int" ? I(v | 0) : t === "long" ? L(v) : t === "double" ? D(v) : DEC(v));
        switch (op) {
            case "+":
                return make(l.v + r.v);
            case "-":
                return make(l.v - r.v);
            case "*":
                return make(l.v * r.v);
            case "/":
            case "%":
                if ((t === "int" || t === "long") && r.v === 0) throw thrown("ArithmeticException", "/ by zero", pos);
                if (op === "%") return make(l.v % r.v);
                return make(t === "int" || t === "long" ? Math.trunc(l.v / r.v) : l.v / r.v);
            case "<":
                return l.v < r.v;
            case ">":
                return l.v > r.v;
            case "<=":
                return l.v <= r.v;
            case ">=":
                return l.v >= r.v;
        }
        throw compileErr(`bad operand types for binary operator '${op}'`, pos);
    }

    private evalNew(e: Extract<Expr, { t: "new" }>, scope: Scope): Val {
        const name = this.resolveClass(e.type.name, e.type.pos);
        e.type.args.forEach((a) => this.resolveType(a));
        const args = this.args(e.args, scope);
        this.pos = e.pos;
        const decl = this.classes.get(name);
        if (decl) {
            if (decl.kind !== "record") throw new JError("unsupported", "Only records can be created with new here.", e.pos.line, e.pos.col);
            if (args.length !== decl.comps.length) throw compileErr(`constructor ${name} in record ${name} cannot be applied to given types;`, e.pos, [`  required: ${decl.comps.map((c) => c.type.name).join(",")}`, `  found:    ${args.map(typeName).join(",") || "no arguments"}`, "  reason: actual and formal argument lists differ in length"]);
            decl.comps.forEach((c, i) => this.checkAssign(c.type, args[i], e.args[i].pos));
            return new DtoObj(name, decl.comps.map((c) => c.name), args);
        }
        if (name === "ArrayList") return new JList(args[0] instanceof JList ? [...args[0].items] : []);
        if (isExceptionClass(name)) {
            if (typeof args[0] !== "string" && args.length && args[0] !== null) throw compileErr(`incompatible types: ${typeName(args[0])} cannot be converted to String`, e.args[0].pos);
            return new JExc(name, args.length ? (args[0] as string | null) : null);
        }
        if (name === "BigDecimal") {
            const a = args[0];
            return DEC(typeof a === "string" ? Number(a) : isNum(a) ? a.v : NaN);
        }
        if (name === "Object") return new ClassRef("Object");
        return libNew(this, name, args, e.pos);
    }

    private evalCall(e: Extract<Expr, { t: "call" }>, scope: Scope): Val {
        // unqualified: a method of the program, or a statically imported DSL function
        if (!e.obj) {
            const args = this.args(e.args, scope);
            this.pos = e.pos;
            const mine = [...this.methods.values()].flat().filter((m) => m.name === e.name);
            if (mine.length) return this.invoke(mine.find((m) => m.params.length === args.length) ?? mine[0], args);
            const host = this.staticNames.get(e.name);
            if (host === "org.jooq.impl.DSL" || (!host && [...this.staticStars].includes("org.jooq.impl.DSL") && DSL_FUNCS.has(e.name))) return libDsl(this, e.name, args, e.pos);
            throw noSymbol(e.pos, "method", `${e.name}(${args.map(typeName).join(",")})`, `class ${this.mainClass}`);
        }
        const target = this.eval(e.obj, scope);
        const args = this.args(e.args, scope);
        this.pos = e.pos;
        if (target === null) throw thrown("NullPointerException", `Cannot invoke "${e.name}()" because ${this.describe(e.obj)} is null`, e.pos);
        if (target instanceof ClassRef && (e.name === "getSimpleName" || e.name === "getName") && !args.length) return this.callOn(target, e.name, args, e.pos);
        if (target instanceof ClassRef) {
            if (this.classes.has(target.name)) {
                const mine = (this.methods.get(target.name) ?? []).filter((m) => m.name === e.name);
                if (mine.length) return this.invoke(mine.find((m) => m.params.length === args.length) ?? mine[0], args);
            }
            return this.staticCall(target.name, e.name, args, e.pos);
        }
        return this.callOn(target, e.name, args, e.pos);
    }

    // ---------- methods of Java objects ----------

    callOn(target: Val, name: string, args: Val[], pos: Pos): Val {
        const no = () => noSymbol(pos, "method", `${name}(${args.map(typeName).join(",")})`, `class ${typeName(target)}`);
        if (typeof target === "string") return this.stringMethod(target, name, args, no);
        if (isNum(target)) return this.numMethod(target, name, args, no);
        if (typeof target === "boolean") {
            if (name === "toString") return String(target);
            if (name === "equals") return target === args[0];
            throw no();
        }
        if (target instanceof PrintStream) return this.printMethod(target, name, args, no);
        if (target instanceof JList) return this.listMethod(target, name, args, pos, no);
        if (target instanceof JExc) {
            switch (name) {
                case "getMessage":
                case "getLocalizedMessage":
                    return target.msg;
                case "toString":
                    return str(target);
                case "getCause":
                    return null;
                case "printStackTrace":
                    this.out(`(stderr) ${str(target)}`);
                    return null;
                case "getClass":
                    return new ClassRef(target.cls);
            }
            throw no();
        }
        if (target instanceof ClassRef) {
            if (name === "getSimpleName") return target.name;
            if (name === "getName") return fqName(target.name);
            throw no();
        }
        if (target instanceof DtoObj) {
            const i = target.comps.indexOf(name);
            if (i >= 0 && !args.length) return target.vals[i];
            if (name === "toString") return str(target);
            if (name === "equals") return args[0] instanceof DtoObj && args[0].cls === target.cls && args[0].vals.every((v, k) => str(v) === str(target.vals[k]));
            throw no();
        }
        if (target instanceof Conn) {
            if (name === "close") {
                target.closed = true;
                return null;
            }
            if (name === "isClosed") return target.closed;
            throw no();
        }
        if (target instanceof Lambda) throw no();
        return libCall(this, target, name, args, pos);
    }

    private stringMethod(s: string, name: string, a: Val[], no: () => JError): Val {
        const sa = (i: number) => {
            if (typeof a[i] !== "string") throw compileErr(`incompatible types: ${typeName(a[i])} cannot be converted to String`, this.pos);
            return a[i] as string;
        };
        const na = (i: number) => (isNum(a[i]) ? (a[i] as Num).v : 0);
        switch (name) {
            case "length":
                return I(s.length);
            case "isEmpty":
                return s.length === 0;
            case "isBlank":
                return s.trim().length === 0;
            case "toUpperCase":
                return s.toUpperCase();
            case "toLowerCase":
                return s.toLowerCase();
            case "trim":
            case "strip":
                return s.trim();
            case "equals":
                return a[0] === s;
            case "equalsIgnoreCase":
                return typeof a[0] === "string" && a[0].toLowerCase() === s.toLowerCase();
            case "contains":
                return s.includes(sa(0));
            case "startsWith":
                return s.startsWith(sa(0));
            case "endsWith":
                return s.endsWith(sa(0));
            case "indexOf":
                return I(s.indexOf(sa(0)));
            case "substring":
                return s.substring(na(0), a.length > 1 ? na(1) : undefined);
            case "replace":
                return s.split(sa(0)).join(sa(1));
            case "concat":
                return s + sa(0);
            case "repeat":
                return s.repeat(na(0));
            case "toString":
                return s;
            case "hashCode":
                return I([...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 0));
        }
        throw no();
    }

    private numMethod(n: Num, name: string, a: Val[], no: () => JError): Val {
        switch (name) {
            case "intValue":
                return I(Math.trunc(n.v));
            case "longValue":
                return L(Math.trunc(n.v));
            case "doubleValue":
                return D(n.v);
            case "toString":
                return str(n);
            case "equals":
                return isNum(a[0]) && a[0].t === n.t && a[0].v === n.v;
            case "compareTo":
                return I(isNum(a[0]) ? Math.sign(n.v - a[0].v) : 0);
        }
        throw no();
    }

    private listMethod(l: JList, name: string, a: Val[], pos: Pos, no: () => JError): Val {
        const idx = () => (isNum(a[0]) ? a[0].v : -1);
        switch (name) {
            case "add":
                if (a.length === 2) l.items.splice(idx(), 0, a[1]);
                else l.items.push(a[0]);
                return true;
            case "get": {
                const i = idx();
                if (i < 0 || i >= l.items.length) throw thrown("IndexOutOfBoundsException", `Index ${i} out of bounds for length ${l.items.length}`, pos);
                return l.items[i];
            }
            case "size":
                return I(l.items.length);
            case "isEmpty":
                return l.items.length === 0;
            case "contains":
                return l.items.some((x) => str(x) === str(a[0]));
            case "indexOf":
                return I(l.items.findIndex((x) => str(x) === str(a[0])));
            case "clear":
                l.items.length = 0;
                return null;
            case "toString":
                return str(l);
            case "forEach": {
                const f = a[0];
                if (!(f instanceof Lambda)) throw no();
                for (const x of [...l.items]) this.callLambda(f, [x]);
                return null;
            }
            case "stream":
                throw new JError("unsupported", "Streams are not supported here. Use a for loop.", pos.line, pos.col);
        }
        throw no();
    }

    private printMethod(p: PrintStream, name: string, a: Val[], no: () => JError): Val {
        const emit = (text: string) => {
            const full = this.buf + text;
            this.buf = "";
            this.out(p.err ? full.split("\n").map((x) => `(stderr) ${x}`).join("\n") : full);
        };
        if (name === "println") {
            emit(a.length ? str(a[0]) : "");
            return null;
        }
        if (name === "print") {
            this.buf += str(a[0]);
            return null;
        }
        if (name === "printf" || name === "format") {
            const lines = javaFormat(a[0], a.slice(1), this.pos).split("\n");
            lines.forEach((ln, i) => {
                if (i < lines.length - 1) emit(ln);
                else this.buf += ln;
            });
            return p;
        }
        throw no();
    }
    /** text printed with print() that is waiting for the end of its line */
    private buf = "";
    /** call when the program ends: a last print() without a newline still shows up */
    flush() {
        if (this.buf) this.out(this.buf);
        this.buf = "";
    }

    // ---------- static members of Java classes ----------

    private staticCall(cls: string, name: string, a: Val[], pos: Pos): Val {
        const no = () => noSymbol(pos, "method", `${name}(${a.map(typeName).join(",")})`, `class ${cls}`);
        const num = (i: number) => (isNum(a[i]) ? (a[i] as Num) : null);
        switch (cls) {
            case "System":
                if (name === "currentTimeMillis" || name === "nanoTime") throw new JError("unsupported", "System time is not available in this game.", pos.line, pos.col);
                throw no();
            case "Math": {
                const x = num(0);
                const y = num(1);
                if (!x) throw no();
                const t = (v: number): Num => (x.t === "double" || y?.t === "double" ? D(v) : x.t === "long" || y?.t === "long" ? L(v) : I(v));
                if (name === "abs") return t(Math.abs(x.v));
                if (name === "max" && y) return t(Math.max(x.v, y.v));
                if (name === "min" && y) return t(Math.min(x.v, y.v));
                if (name === "round") return L(Math.round(x.v));
                if (name === "sqrt") return D(Math.sqrt(x.v));
                if (name === "pow" && y) return D(x.v ** y.v);
                throw no();
            }
            case "Integer":
            case "Long":
            case "Double": {
                const mk = (v: number) => (cls === "Integer" ? I(v, true) : cls === "Long" ? L(v, true) : D(v, true));
                if (name === "parseInt" || name === "parseLong" || name === "parseDouble" || name === "valueOf") {
                    if (typeof a[0] === "string") {
                        const v = Number(a[0]);
                        if (Number.isNaN(v) || a[0].trim() === "") throw thrown("IllegalArgumentException", `For input string: "${a[0]}"`, pos);
                        return mk(v);
                    }
                    if (num(0)) return mk(num(0)!.v);
                }
                if (name === "toString" && a.length === 1) return str(a[0]);
                if (name === "compare" && num(0) && num(1)) return I(Math.sign(num(0)!.v - num(1)!.v));
                throw no();
            }
            case "String":
                if (name === "valueOf") return str(a[0]);
                if (name === "format") return javaFormat(a[0], a.slice(1), pos);
                if (name === "join" && typeof a[0] === "string") {
                    const items = a.length === 2 && a[1] instanceof JList ? a[1].items : a.slice(1);
                    return items.map(str).join(a[0]);
                }
                throw no();
            case "List":
                if (name === "of") return new JList([...a]);
                throw no();
            case "Arrays":
                if (name === "asList") return new JList([...a]);
                throw no();
            case "Objects":
                if (name === "equals") return str(a[0]) === str(a[1]);
                if (name === "isNull") return a[0] === null;
                if (name === "nonNull") return a[0] !== null;
                throw no();
            case "BigDecimal":
                if (name === "valueOf" && num(0)) return DEC(num(0)!.v);
                throw no();
            case "DriverManager":
                if (name === "getConnection") {
                    if (typeof a[0] !== "string") throw no();
                    if (!a[0].startsWith("jdbc:sqlite:")) throw thrown("SQLException", `No suitable driver found for ${a[0]}`, pos);
                    return new Conn();
                }
                throw no();
        }
        return libStatic(this, cls, name, a, pos);
    }
}

/** String.format for the common conversions: %s %d %f %.2f %n %% with width and - flags */
export function javaFormat(fmt: Val, args: Val[], pos: Pos): string {
    if (typeof fmt !== "string") throw compileErr(`incompatible types: ${typeName(fmt)} cannot be converted to String`, pos);
    let k = 0;
    return fmt.replace(/%([-,0]*)(\d+)?(?:\.(\d+))?([sdfn%bc])/g, (_m, flags: string, width: string | undefined, prec: string | undefined, conv: string) => {
        if (conv === "n") return "\n";
        if (conv === "%") return "%";
        if (k >= args.length) throw thrown("IllegalArgumentException", `Format specifier '%${conv}'`, pos);
        const a = args[k++];
        let out: string;
        if (conv === "d") {
            if (!isNum(a) || a.t === "double" || a.t === "dec") throw thrown("IllegalArgumentException", `d != ${typeName(a) === "double" ? "java.lang.Double" : typeName(a)}`, pos);
            out = flags.includes(",") ? a.v.toLocaleString("en-US") : String(a.v);
        } else if (conv === "f") {
            if (!isNum(a) || a.t === "int" || a.t === "long") throw thrown("IllegalArgumentException", `f != ${isNum(a) ? "java.lang.Integer" : typeName(a)}`, pos);
            out = a.v.toFixed(prec === undefined ? 6 : Number(prec));
            if (flags.includes(",")) out = Number(out).toLocaleString("en-US", { minimumFractionDigits: Number(prec ?? 6) });
        } else out = str(a);
        const w = Number(width ?? 0);
        return flags.includes("-") ? out.padEnd(w) : flags.includes("0") && conv !== "s" ? out.padStart(w, "0") : out.padStart(w);
    });
}

export { javaDouble };
export type { Cell };
