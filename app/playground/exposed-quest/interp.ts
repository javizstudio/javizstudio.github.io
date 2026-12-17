// Exposed Quest: the interpreter. It runs the Kotlin subset (variables, lambdas, calls, loops, try/catch) and hands
// everything that is about Exposed to the library modules (lib-dsl.ts, lib-dao.ts, lib-std.ts).

import { KError, type Arg, type Decl, type Expr, type Stmt } from "./kotlin-parse";
import { compileErr, isObj, kEq, kStr, typeName, type Db, type Env, type EntityV, type FnV, type Table, type Value } from "./model";
import { daoFlush, daoGlobal, daoInfix, daoInvoke, daoMember, daoSetMember, initClass } from "./lib-dao";
import { dslIndex, dslIndexSet, dslInfix, initObject } from "./lib-dsl";
import { dslGlobal, dslInvoke, dslMember } from "./lib-dml";
import { stdBinary, stdGlobal, stdInvoke, stdMember } from "./lib-std";

export const NF = Symbol("not found");
export type Args = { pos: Value[]; named: Record<string, Value> };
export type Tx = { logger: boolean; cache: Map<string, Map<number, EntityV>>; pending: EntityV[]; isolation: string | null };
export type SqlKind = "select" | "insert" | "update" | "delete" | "ddl";
export type TxLog = { isolation: string | null; nested: boolean; committed: boolean; rolledBack: boolean };

class ReturnSig {
    value: Value;
    constructor(value: Value) {
        this.value = value;
    }
}

const PACKAGE: Record<string, string> = { core: "org.jetbrains.exposed.v1.core", id: "org.jetbrains.exposed.v1.core.dao.id", jdbc: "org.jetbrains.exposed.v1.jdbc", tx: "org.jetbrains.exposed.v1.jdbc.transactions", dao: "org.jetbrains.exposed.v1.dao" };
/** every name from Exposed that must be imported, with the package it lives in */
export const NEEDS: Record<string, string> = {};
for (const n of ["Table", "SortOrder", "JoinType", "StdOutSqlLogger", "ResultRow", "eq", "neq", "less", "lessEq", "greater", "greaterEq", "like", "notLike", "inList", "notInList", "isNull", "isNotNull", "and", "or", "not", "between", "count", "sum", "avg", "min", "max", "alias", "wrapAsExpression", "inSubQuery"]) NEEDS[n] = PACKAGE.core;
for (const n of ["IntIdTable", "EntityID"]) NEEDS[n] = PACKAGE.id;
for (const n of ["Database", "SchemaUtils", "selectAll", "select", "insert", "insertAndGetId", "batchInsert", "update", "deleteWhere", "upsert", "andWhere", "orWhere"]) NEEDS[n] = PACKAGE.jdbc;
NEEDS.transaction = PACKAGE.tx;
for (const n of ["IntEntity", "IntEntityClass", "with", "load"]) NEEDS[n] = PACKAGE.dao;
NEEDS.Connection = "java.sql";

/** Every import this game accepts: [package, names]. A name or a * is allowed after the package. */
export const KNOWN_IMPORTS: Record<string, string[]> = {};
for (const [name, pkg] of Object.entries(NEEDS)) (KNOWN_IMPORTS[pkg] ??= []).push(name);
KNOWN_IMPORTS[PACKAGE.core].push("Op", "Column", "Expression", "SqlLogger");
KNOWN_IMPORTS[PACKAGE.jdbc].push("Query");

export class Session {
    db: Db;
    imports: { path: string; star: boolean; line: number }[] = [];
    decls = new Map<string, Decl>();
    objects = new Map<string, Value>();
    initializing = new Set<string>();
    global: Env = { vars: new Map() };
    stdout: string[] = [];
    sqlLog: { sql: string; kind: SqlKind }[] = [];
    lastRows: Table | null = null;
    txLog: TxLog[] = [];
    tx: Tx | null = null;
    connected = false;
    steps = 0;
    flushing = false;

    constructor(db: Db) {
        this.db = db;
    }

    // ----- errors -----
    rt(type: string, message: string, line = 0): KError {
        return new KError("runtime", message, line, type);
    }

    /** Check that the player imported `name` from its package. Prelude code (trusted) is not checked. */
    needImport(name: string, line: number, trusted: boolean | undefined) {
        if (trusted) return;
        const pkg = NEEDS[name];
        if (!pkg) return;
        const ok = this.imports.some((i) => (i.star ? i.path === pkg : i.path === `${pkg}.${name}`));
        if (ok) return;
        const how = pkg === "java.sql" ? `import java.sql.${name}` : `import ${pkg}.${name}`;
        throw compileErr(`Unresolved reference '${name}'. Add this import at the top: ${how}${pkg.startsWith("org.") && !pkg.endsWith("transactions") && !pkg.endsWith(".id") ? ` (or ${pkg}.*)` : ""}`, line);
    }

    // ----- SQL -----
    requireTx(): Tx {
        if (!this.tx) throw this.rt("java.lang.IllegalStateException", "No transaction in context.");
        return this.tx;
    }

    runSql(sql: string, kind: SqlKind): Table | null {
        this.requireTx();
        if (!this.flushing) daoFlush(this);
        this.sqlLog.push({ sql, kind });
        if (this.tx!.logger) this.stdout.push(`SQL: ${sql}`);
        try {
            if (kind === "select") return this.db.query(sql);
            this.db.exec(sql);
            return null;
        } catch (e) {
            const m = (e as Error).message.replace(/^.*?(SQLite|SQLITE_[A-Z_]+)[^:]*:\s*/, "");
            throw this.rt("org.jetbrains.exposed.v1.exceptions.ExposedSQLException", `${m}\nSQL: [${sql}]`);
        }
    }

    /** rows changed by the last INSERT, UPDATE or DELETE */
    changes(): number {
        return Number(this.db.query("SELECT changes()").rows[0][0]);
    }
    lastId(): number {
        return Number(this.db.query("SELECT last_insert_rowid()").rows[0][0]);
    }

    // ----- program -----
    load(decls: Decl[]) {
        for (const d of decls) {
            if (this.decls.has(d.k === "val" ? d.name : d.name)) throw compileErr(`Redeclaration: ${d.name}`, d.line);
            this.decls.set(d.name, d);
        }
    }

    global_(name: string, line: number): Value | typeof NF {
        if (this.objects.has(name)) return this.objects.get(name);
        const d = this.decls.get(name);
        if (d) {
            if (this.initializing.has(name) && d.k !== "class") throw this.rt("java.lang.ExceptionInInitializerError", `${name} refers to itself while it is being created.`, line);
            this.initializing.add(name);
            let v: Value;
            if (d.k === "object") v = initObject(this, d);
            else if (d.k === "class") v = initClass(this, d);
            else if (d.k === "fun") v = { t: "fn", params: d.params, body: d.body, env: this.global } as FnV;
            else v = this.eval(d.init, this.global);
            this.initializing.delete(name);
            this.objects.set(name, v);
            return v;
        }
        return NF;
    }

    runMain(): void {
        for (const d of this.decls.values()) if (d.k === "val") this.global_(d.name, d.line);
        const main = this.decls.get("main");
        if (!main || main.k !== "fun") throw compileErr("There is no fun main() in your code. Put your code inside: fun main() { ... }", 1);
        this.callFn(this.global_("main", main.line) as FnV, []);
    }

    // ----- environments and names -----
    child(parent: Env, self?: Value): Env {
        return { vars: new Map(), parent, self };
    }

    selfs(env: Env): Value[] {
        const out: Value[] = [];
        for (let e: Env | undefined = env; e; e = e.parent) if (e.self !== undefined) out.push(e.self);
        return out;
    }

    lookup(name: string, env: Env, line: number, trusted: boolean | undefined): Value {
        for (let e: Env | undefined = env; e; e = e.parent) {
            if (e.vars.has(name)) return e.vars.get(name);
            if (e.self !== undefined) {
                const m = this.member(e.self, name, line, trusted, true);
                if (m !== NF) return m;
            }
        }
        const g = this.global_(name, line);
        if (g !== NF) return g;
        const b = this.globalBuiltin(name, line, trusted);
        if (b !== NF) return b;
        throw compileErr(`Unresolved reference '${name}'.`, line);
    }

    globalBuiltin(name: string, line: number, trusted: boolean | undefined): Value | typeof NF {
        const v = dslGlobal(this, name, line, trusted);
        if (v !== NF) return v;
        const d = daoGlobal(this, name, line, trusted);
        if (d !== NF) return d;
        return stdGlobal(name);
    }

    // ----- member access and calls -----
    member(obj: Value, name: string, line: number, trusted: boolean | undefined, implicit = false): Value | typeof NF {
        void trusted;
        const a = daoMember(this, obj, name, line);
        if (a !== NF) return a;
        const b = dslMember(this, obj, name);
        if (b !== NF) return b;
        const c = stdMember(this, obj, name);
        if (c !== NF) return c;
        if (implicit) return NF;
        throw compileErr(`Unresolved reference '${name}'${isObj(obj) || typeof obj === "string" ? ` on ${typeName(obj)}` : ""}.`, line);
    }

    invoke(recv: Value, name: string, a: Args, line: number, trusted: boolean | undefined, implicit = false): Value | typeof NF {
        for (const f of [daoInvoke, dslInvoke, stdInvoke]) {
            const v = f(this, recv, name, a, line, trusted);
            if (v !== NF) return v;
        }
        if (implicit) return NF;
        throw compileErr(`Unresolved reference '${name}' on ${typeName(recv)}.`, line);
    }

    callFn(fn: FnV, args: Value[], self?: Value): Value {
        if (++this.steps > 300000) throw this.rt("java.lang.StackOverflowError", "The program ran for too long, so I stopped it.");
        if (fn.native) return fn.native(args);
        const env = this.child(fn.env, self);
        if (fn.params.length) fn.params.forEach((p, i) => env.vars.set(p, args[i]));
        else if (args.length) env.vars.set("it", args[0]);
        try {
            return this.block(fn.body, env);
        } catch (e) {
            if (e instanceof ReturnSig) return e.value;
            throw e;
        }
    }

    evalArgs(args: Arg[], lambda: Expr | undefined, env: Env): Args {
        const a: Args = { pos: [], named: {} };
        for (const x of args) {
            const v = this.eval(x.value, env);
            if (x.name) a.named[x.name] = v;
            else a.pos.push(v);
        }
        if (lambda) a.pos.push(this.eval(lambda, env));
        return a;
    }

    call(e: Extract<Expr, { k: "call" }>, env: Env): Value {
        const a = this.evalArgs(e.args, e.lambda, env);
        const fn = e.fn;
        if (fn.k === "member") {
            const obj = this.eval(fn.obj, env);
            if (fn.safe && obj === null) return null;
            // a property that holds a function, or a method
            return this.invoke(obj, fn.name, a, fn.line, e.trusted) as Value;
        }
        if (fn.k === "name") {
            for (let en: Env | undefined = env; en; en = en.parent) {
                if (en.vars.has(fn.name)) {
                    const f = en.vars.get(fn.name);
                    if (isObj(f) && f.t === "fn") return this.callFn(f, a.pos);
                }
                if (en.self !== undefined) {
                    const v = this.invoke(en.self, fn.name, a, fn.line, e.trusted, true);
                    if (v !== NF) return v;
                }
            }
            const g = this.global_(fn.name, fn.line);
            if (g !== NF) {
                if (isObj(g) && g.t === "fn") return this.callFn(g, a.pos);
                throw compileErr(`${fn.name} is not a function.`, fn.line);
            }
            const v = this.freeCall(fn.name, a, fn.line, e.trusted);
            if (v !== NF) return v;
            throw compileErr(`Unresolved reference '${fn.name}'.`, fn.line);
        }
        const f = this.eval(fn, env);
        if (isObj(f) && f.t === "fn") return this.callFn(f, a.pos);
        throw compileErr("This is not something you can call.", e.line);
    }

    freeCall(name: string, a: Args, line: number, trusted: boolean | undefined): Value | typeof NF {
        const v = dslGlobal(this, name, line, trusted, a);
        if (v !== NF) return v;
        const d = daoGlobal(this, name, line, trusted, a);
        if (d !== NF) return d;
        return stdGlobal(name, a, this, line);
    }

    // ----- expressions -----
    eval(e: Expr, env: Env): Value {
        if (++this.steps > 300000) throw this.rt("java.lang.StackOverflowError", "The program ran for too long, so I stopped it.");
        switch (e.k) {
            case "int":
                return e.v;
            case "dbl":
                return { t: "dbl", v: e.v };
            case "bool":
                return e.v;
            case "null":
                return null;
            case "str":
                return e.parts.map((p) => (typeof p === "string" ? p : kStr(this.eval(p, env)))).join("");
            case "this": {
                const s = this.selfs(env)[0];
                if (s === undefined) throw compileErr("`this` has no meaning here.", e.line);
                return s;
            }
            case "name":
                return this.lookup(e.name, env, e.line, e.trusted);
            case "member": {
                const obj = this.eval(e.obj, env);
                if (e.safe && obj === null) return null;
                return this.member(obj, e.name, e.line, e.trusted) as Value;
            }
            case "call":
                return this.call(e, env);
            case "index": {
                const obj = this.eval(e.obj, env);
                const args = e.args.map((x) => this.eval(x, env));
                return dslIndex(this, obj, args, e.line, e.trusted);
            }
            case "un": {
                const v = this.eval(e.e, env);
                if (e.op === "!") {
                    if (typeof v === "boolean") return !v;
                    return dslInfix(this, "not", v, undefined, e.line, e.trusted) as Value;
                }
                if (typeof v === "number") return -v;
                if (isObj(v) && v.t === "dbl") return { ...v, v: -v.v };
                throw compileErr("The minus sign needs a number.", e.line);
            }
            case "bin":
                return this.binary(e, env);
            case "infix": {
                const l = this.eval(e.l, env);
                const r = this.eval(e.r, env);
                if (e.name === "to") return { t: "pair", a: l, b: r };
                for (const f of [daoInfix, dslInfix]) {
                    const v = f(this, e.name, l, r, e.line, e.trusted);
                    if (v !== NF) return v;
                }
                const v = this.invoke(l, e.name, { pos: [r], named: {} }, e.line, e.trusted, true);
                if (v !== NF) return v;
                throw compileErr(`Unresolved reference '${e.name}'.`, e.line);
            }
            case "lambda":
                return { t: "fn", params: e.params, body: e.body, env };
            case "ref":
                return { t: "ref", cls: e.cls, name: e.name };
            case "if": {
                const c = this.eval(e.cond, env);
                if (typeof c !== "boolean") throw compileErr(`Type mismatch: inferred type is ${typeName(c)} but Boolean was expected`, e.line);
                if (c) return this.block(e.then, this.child(env));
                return e.else ? this.block(e.else, this.child(env)) : undefined;
            }
        }
    }

    binary(e: Extract<Expr, { k: "bin" }>, env: Env): Value {
        if (e.op === "&&" || e.op === "||") {
            const l = this.eval(e.l, env);
            if (typeof l !== "boolean") throw compileErr(`Type mismatch: inferred type is ${typeName(l)} but Boolean was expected`, e.line);
            if (e.op === "&&" ? !l : l) return l;
            const r = this.eval(e.r, env);
            if (typeof r !== "boolean") throw compileErr(`Type mismatch: inferred type is ${typeName(r)} but Boolean was expected`, e.line);
            return r;
        }
        if (e.op === "?:") {
            const l = this.eval(e.l, env);
            return l === null ? this.eval(e.r, env) : l;
        }
        const l = this.eval(e.l, env);
        const r = this.eval(e.r, env);
        if (e.op === "==" || e.op === "!=") {
            const sql = (v: Value) => isObj(v) && !Array.isArray(v) && v.t === "sql";
            if (sql(l) !== sql(r)) throw compileErr(`Operator '${e.op}' cannot be applied to '${typeName(l)}' and '${typeName(r)}'. In Exposed, compare a column with ${e.op === "==" ? "eq" : "neq"}: Users.age ${e.op === "==" ? "eq" : "neq"} 18`, e.line);
            return e.op === "==" ? kEq(l, r) : !kEq(l, r);
        }
        return stdBinary(this, e.op, l, r, e.line, e.trusted);
    }

    // ----- statements -----
    block(stmts: Stmt[], env: Env): Value {
        let last: Value;
        for (const s of stmts) last = this.exec(s, env);
        return last;
    }

    exec(s: Stmt, env: Env): Value {
        if (++this.steps > 300000) throw this.rt("java.lang.StackOverflowError", "The program ran for too long, so I stopped it.");
        switch (s.k) {
            case "val":
                env.vars.set(s.name, this.eval(s.init, env));
                return undefined;
            case "expr":
                return this.eval(s.e, env);
            case "assign":
                this.assign(s, env);
                return undefined;
            case "for": {
                const items = this.iterate(this.eval(s.iter, env), s.line);
                for (const it of items) {
                    const inner = this.child(env);
                    inner.vars.set(s.name, it);
                    this.block(s.body, inner);
                }
                return undefined;
            }
            case "return":
                throw new ReturnSig(s.e ? this.eval(s.e, env) : undefined);
            case "throw": {
                const v = this.eval(s.e, env);
                if (isObj(v) && v.t === "exc") throw this.rt(v.type, v.message, s.line);
                throw compileErr(`Type mismatch: inferred type is ${typeName(v)} but Throwable was expected`, s.line);
            }
            case "try": {
                try {
                    return this.block(s.body, this.child(env));
                } catch (err) {
                    if (!(err instanceof KError) || err.kind !== "runtime" || !s.catchBody) throw err;
                    const simple = (err.exception ?? "java.lang.Exception").split(".").pop()!;
                    if (!excMatches(s.catchType!.split(".").pop()!, simple)) throw err;
                    const inner = this.child(env);
                    inner.vars.set(s.catchName!, { t: "exc", type: simple, message: err.message });
                    return this.block(s.catchBody, inner);
                } finally {
                    if (s.fin) this.block(s.fin, this.child(env));
                }
            }
        }
    }

    iterate(v: Value, line: number): Value[] {
        if (Array.isArray(v)) return v;
        if (isObj(v)) {
            if (v.t === "iter") return v.load();
            if (v.t === "range") return Array.from({ length: Math.max(0, v.to - v.from + 1) }, (_, i) => v.from + i);
            if (v.t === "query") return dslInvoke(this, v, "toList", { pos: [], named: {} }, line, true) as Value[];
        }
        throw compileErr(`For loops need a list, but this is ${typeName(v)}.`, line);
    }

    assign(s: Extract<Stmt, { k: "assign" }>, env: Env) {
        const t = s.target;
        const compute = (old: Value): Value => {
            const v = this.eval(s.value, env);
            if (s.op === "=") return v;
            return stdBinary(this, s.op === "+=" ? "+" : "-", old, v, s.line, s.trusted);
        };
        if (t.k === "name") {
            for (let en: Env | undefined = env; en; en = en.parent) {
                if (en.vars.has(t.name)) {
                    en.vars.set(t.name, compute(en.vars.get(t.name)));
                    return;
                }
                if (en.self !== undefined) {
                    const cur = this.member(en.self, t.name, t.line, t.trusted, true);
                    if (cur !== NF) {
                        daoSetMember(this, en.self, t.name, compute(cur), t.line);
                        return;
                    }
                }
            }
            throw compileErr(`Unresolved reference '${t.name}'.`, t.line);
        }
        if (t.k === "member") {
            const obj = this.eval(t.obj, env);
            const cur = s.op === "=" ? undefined : (this.member(obj, t.name, t.line, t.trusted) as Value);
            daoSetMember(this, obj, t.name, compute(cur), t.line);
            return;
        }
        if (t.k === "index") {
            const obj = this.eval(t.obj, env);
            const args = t.args.map((x) => this.eval(x, env));
            dslIndexSet(this, obj, args, compute(s.op === "=" ? undefined : dslIndex(this, obj, args, t.line, t.trusted)), t.line, t.trusted);
            return;
        }
        throw compileErr("You can only assign to a variable or a property.", s.line);
    }
}

const EXC_PARENT: Record<string, string> = { IllegalStateException: "RuntimeException", IllegalArgumentException: "RuntimeException", ExposedSQLException: "Exception", RuntimeException: "Exception", Exception: "Throwable", ArithmeticException: "RuntimeException", NoSuchElementException: "RuntimeException", IllegalStateExceptionX: "Exception" };
export function excMatches(catchType: string, thrown: string): boolean {
    for (let t: string | undefined = thrown; t; t = EXC_PARENT[t]) if (t === catchType) return true;
    return false;
}
