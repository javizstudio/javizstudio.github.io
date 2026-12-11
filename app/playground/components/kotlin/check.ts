/* eslint-disable @typescript-eslint/no-explicit-any */
// Kotlin Quest: the checks that kotlinc does before a program runs: types of declarations, val reassignment, null safety,
// exhaustive when, class rules (open, override, abstract) and suspend calls. It is small and careful: when it is not sure, it stays quiet.
import { KError } from "../../exposed-quest/kotlin-parse";
import type { ClassDef, FunDef, Member, N, Program, TypeRef } from "./parse";
import type { KClass } from "./values";

type VarInfo = { type?: string; mutable: boolean; prop?: boolean };
const PRIMS = new Set(["Int", "Long", "Double", "String", "Boolean", "Char"]);
const COROUTINE_BUILDERS = new Set(["runBlocking", "launch", "async", "coroutineScope", "withContext", "supervisorScope"]);
const SUSPEND_GLOBALS = new Set(["delay", "withContext", "coroutineScope", "supervisorScope", "yield"]);
const NULLABLE_OK = new Set(["toString", "equals", "hashCode", "isNullOrEmpty", "isNullOrBlank", "orEmpty"]);
const MATH = "kotlin.math";
const CO = "kotlinx.coroutines";
const GLOBAL_IMPORTS: Record<string, string> = { sqrt: MATH, abs: MATH, floor: MATH, ceil: MATH, round: MATH, sin: MATH, cos: MATH, tan: MATH, atan: MATH, atan2: MATH, exp: MATH, ln: MATH, log10: MATH, log2: MATH, hypot: MATH, cbrt: MATH, truncate: MATH, sign: MATH, PI: MATH, E: MATH, max: MATH, min: MATH, runBlocking: CO, launch: CO, async: CO, delay: CO, coroutineScope: CO, withContext: CO, supervisorScope: CO, Dispatchers: CO, GlobalScope: CO, joinAll: CO, awaitAll: CO, yield: CO, measureTimeMillis: "kotlin.system" };
const MEMBER_IMPORTS: Record<string, string> = { pow: MATH, roundToInt: MATH, roundToLong: MATH, absoluteValue: MATH };
const ts = (t: TypeRef | undefined) => (t ? (t.fn ? "Function" : t.n) + (t.nullable ? "?" : "") : undefined);
const isIntLit = (e: N): boolean => (e.k === "num" && e.kind === "int") || (e.k === "paren" && isIntLit(e.e)) || (e.k === "un" && e.op === "-" && isIntLit(e.e));

class Checker {
    classes = new Map<string, ClassDef>();
    funs = new Map<string, FunDef[]>();
    suspendNames = new Set<string>();
    scopes: Map<string, VarInfo>[] = [];
    tparams = new Set<string>();
    ret: TypeRef | undefined;
    inSuspend = false;
    inCtor = false;
    cls: ClassDef | undefined;
    narrowed = new Set<string>();
    imports: string[] = [];

    err(msg: string, line: number): never {
        throw new KError("compile", msg, line);
    }

    // ---------- classes ----------
    allClasses(defs: ClassDef[], out: ClassDef[] = []) {
        for (const d of defs) {
            out.push(d);
            this.allClasses(
                d.members.flatMap((m) => (m.k === "class" ? [m.def] : [])),
                out,
            );
            if (d.companion) out.push(d.companion);
        }
        return out;
    }
    supersOf(d: ClassDef): ClassDef[] {
        return d.supers.map((s) => this.classes.get(s.type.n)).filter(Boolean) as ClassDef[];
    }
    lin(d: ClassDef, seen = new Set<ClassDef>()): ClassDef[] {
        if (seen.has(d)) return [];
        seen.add(d);
        return [d, ...this.supersOf(d).flatMap((s) => this.lin(s, seen))];
    }
    isSub(a: string, b: string): boolean {
        if (a === b) return true;
        const d = this.classes.get(a);
        return !!d && this.lin(d).some((c) => c.name === b);
    }
    subclassesOf(name: string): ClassDef[] {
        return [...this.classes.values()].filter((c) => c.supers.some((s) => s.type.n === name));
    }
    checkClasses(list: ClassDef[]) {
        for (const d of list) {
            const unknownSuper = d.supers.some((s) => !this.classes.has(s.type.n));
            for (const s of d.supers) {
                const t = this.classes.get(s.type.n);
                if (!t) continue;
                if (t.kind === "interface") {
                    if (s.args) this.err("Interface doesn't have constructors", d.line);
                    continue;
                }
                const open = t.mods.includes("open") || t.mods.includes("abstract") || t.mods.includes("sealed");
                if (!open && t.kind !== "object") this.err("This type is final, so it cannot be inherited from", d.line);
                if (!s.args && t.kind === "class" && (d.ctor !== undefined || d.secondary.length === 0) && !d.anon) this.err("This type has a constructor, and thus must be initialized here", d.line);
            }
            const chain = this.lin(d).slice(1);
            // override rules for functions and properties
            for (const m of d.members) {
                if (m.k === "fun") {
                    const f = m.def;
                    const over = f.mods.includes("override");
                    const sup = this.findSuperFun(chain, f);
                    if (over && !sup && !unknownSuper && f.name !== "toString" && f.name !== "equals" && f.name !== "hashCode") this.err(`'${f.name}' overrides nothing`, f.line);
                    if (sup && !over) this.err(`'${f.name}' hides member of supertype '${sup.owner.name}' and needs 'override' modifier`, f.line);
                    if (sup && over && !this.isOpenMember(sup.owner, sup.def.mods, !!sup.def.body)) this.err(`'${f.name}' in '${sup.owner.name}' is final and cannot be overridden`, f.line);
                } else if (m.k === "prop") {
                    const over = m.mods.includes("override");
                    const sup = this.findSuperProp(chain, m.name);
                    if (sup && !over) this.err(`'${m.name}' hides member of supertype '${sup.owner.name}' and needs 'override' modifier`, m.line);
                    if (over && !sup && !unknownSuper) this.err(`'${m.name}' overrides nothing`, m.line);
                    if (sup && over && !this.isOpenMember(sup.owner, sup.mods, true)) this.err(`'${m.name}' in '${sup.owner.name}' is final and cannot be overridden`, m.line);
                }
            }
            for (const p of d.ctor ?? []) {
                if (!p.prop) continue;
                const sup = this.findSuperProp(chain, p.name);
                if (sup && !p.mods.includes("override")) this.err(`'${p.name}' hides member of supertype '${sup.owner.name}' and needs 'override' modifier`, p.line);
                if (!sup && p.mods.includes("override") && !unknownSuper) this.err(`'${p.name}' overrides nothing`, p.line);
                if (sup && p.mods.includes("override") && !this.isOpenMember(sup.owner, sup.mods, true)) this.err(`'${p.name}' in '${sup.owner.name}' is final and cannot be overridden`, p.line);
            }
            // abstract members must be implemented by concrete classes
            const concrete = (d.kind === "class" || d.kind === "object") && !d.mods.includes("abstract") && !d.mods.includes("sealed") && !d.anon;
            if (concrete && !unknownSuper) this.checkAbstract(d);
        }
    }
    isOpenMember(owner: ClassDef, mods: string[], hasBody: boolean) {
        if (owner.kind === "interface") return true;
        if (mods.includes("abstract") || mods.includes("open")) return true;
        if (mods.includes("override") && !mods.includes("final")) return owner.kind !== "object";
        void hasBody;
        return false;
    }
    findSuperFun(chain: ClassDef[], f: FunDef) {
        for (const c of chain) {
            for (const m of c.members) {
                if (m.k === "fun" && m.def.name === f.name && m.def.params.length === f.params.length && m.def.params.every((p, i) => (p.type?.n ?? "") === (f.params[i].type?.n ?? "") || this.tparams.has(p.type?.n ?? ""))) return { def: m.def, owner: c };
            }
        }
        return undefined;
    }
    findSuperProp(chain: ClassDef[], name: string) {
        for (const c of chain) {
            for (const m of c.members) if (m.k === "prop" && m.name === name) return { m, owner: c, mods: m.mods };
            for (const p of c.ctor ?? []) if (p.prop && p.name === name) return { m: undefined, owner: c, mods: p.mods };
        }
        return undefined;
    }
    checkAbstract(d: ClassDef) {
        const chain = this.lin(d);
        const delegated = d.supers.filter((x) => x.by).flatMap((x) => (this.classes.get(x.type.n) ? this.lin(this.classes.get(x.type.n)!) : []));
        const implemented = (name: string, isProp: boolean) =>
            delegated.some((c) => c.members.some((m) => (m.k === "fun" && m.def.name === name) || (m.k === "prop" && m.name === name))) ||
            chain.some((c) =>
                c.members.some((m) => (isProp ? m.k === "prop" && m.name === name && (m.init || m.getter || m.delegate || c.kind !== "interface") && !m.mods.includes("abstract") : m.k === "fun" && m.def.name === name && !!m.def.body)) || (isProp && (c.ctor ?? []).some((p) => p.prop && p.name === name)),
            );
        for (const c of chain.slice(1)) {
            for (const m of c.members) {
                if (m.k === "fun" && !m.def.body && !implemented(m.def.name, false)) this.err(`Class '${d.name}' is not abstract and does not implement abstract member '${m.def.name}'`, d.line);
                if (m.k === "prop" && !m.init && !m.getter && !m.delegate && (c.kind === "interface" || m.mods.includes("abstract")) && !implemented(m.name, true)) this.err(`Class '${d.name}' is not abstract and does not implement abstract member '${m.name}'`, d.line);
            }
        }
    }

    imported(pkg: string, name: string) {
        return this.imports.some((i) => i === `${pkg}.*` || i === `${pkg}.${name}`);
    }
    needImport(name: string, line: number, member = false) {
        const table = member ? MEMBER_IMPORTS : GLOBAL_IMPORTS;
        if (!Object.prototype.hasOwnProperty.call(table, name)) return;
        const m = table[name];
        if (this.lookup(name) || this.funs.has(name) || this.classes.has(name)) return;
        if (!this.imported(m, name)) this.err(`Unresolved reference: ${name}`, line);
    }

    // ---------- scopes and types ----------
    lookup(name: string): VarInfo | undefined {
        for (let i = this.scopes.length - 1; i >= 0; i--) {
            const v = this.scopes[i].get(name);
            if (v) return v;
        }
        return undefined;
    }
    declare(name: string, type: string | undefined, mutable: boolean, prop = false) {
        this.scopes[this.scopes.length - 1].set(name, { type, mutable, prop });
    }
    push() {
        this.scopes.push(new Map());
    }
    pop() {
        this.scopes.pop();
    }
    infer(e: N): string | undefined {
        switch (e.k) {
            case "num":
                return e.kind === "dbl" ? "Double" : e.kind === "long" ? "Long" : "Int";
            case "str":
                return "String";
            case "chr":
                return "Char";
            case "bool":
                return "Boolean";
            case "null":
                return "Nothing?";
            case "paren":
                return this.infer(e.e);
            case "id": {
                const v = this.lookup(e.name);
                if (!v?.type) return undefined;
                if (v.type.endsWith("?") && this.narrowed.has(e.name)) return undefined;
                return v.type;
            }
            case "un":
                return e.op === "!" ? "Boolean" : this.infer(e.e);
            case "and":
            case "or":
            case "in":
            case "is":
                return "Boolean";
            case "bin": {
                if (["==", "!=", "<", ">", "<=", ">=", "===", "!=="].includes(e.op)) return "Boolean";
                const l = this.infer(e.l);
                const r = this.infer(e.r);
                if (l === "String" && e.op === "+") return "String";
                const rank: Record<string, number> = { Int: 1, Long: 2, Double: 3 };
                if (l && r && rank[l] && rank[r]) return rank[l] >= rank[r] ? l : r;
                return undefined;
            }
            case "call": {
                const fn: N = e.fn;
                if (fn.k === "id") {
                    const fs = this.funs.get(fn.name);
                    if (fs?.length === 1 && fs[0].ret && !fs[0].tparams.length && !fs[0].recv && !this.lookup(fn.name)) return ts(fs[0].ret);
                    if (this.classes.has(fn.name) && !this.lookup(fn.name)) return fn.name;
                    if (fn.name === "readLine") return "String?";
                } else if (fn.k === "mem") {
                    const o = this.infer(fn.obj);
                    if (fn.name === "toIntOrNull") return "Int?";
                    if (fn.name === "toDoubleOrNull") return "Double?";
                    if (o === "String") {
                        if (["uppercase", "lowercase", "trim", "substring", "reversed", "repeat", "padStart", "padEnd", "replace", "take", "drop"].includes(fn.name)) return "String";
                        if (["indexOf", "toInt"].includes(fn.name)) return "Int";
                        if (fn.name === "toDouble") return "Double";
                    }
                    if ((o === "Int" || o === "Double") && fn.name === "toString") return "String";
                    if (o === "Int" && fn.name === "toDouble") return "Double";
                    if (o === "Double" && fn.name === "toInt") return "Int";
                }
                return undefined;
            }
            case "mem": {
                if (e.name === "length" && this.infer(e.obj) === "String" && !e.safe) return "Int";
                return undefined;
            }
            case "if": {
                if (!e.else || e.then.k === "block" || e.else.k === "block") return undefined;
                const a = this.infer(e.then);
                const b = this.infer(e.else);
                return a && a === b ? a : undefined;
            }
            case "nn": {
                const t = this.infer(e.e);
                return t?.endsWith("?") ? t.slice(0, -1) : t;
            }
            case "as":
                return e.type.fn ? undefined : e.type.n + (e.type.nullable || e.safe ? "?" : "");
            case "elvis": {
                const l = this.infer(e.l);
                const r = this.infer(e.r);
                if (l?.endsWith("?") && r && !r.endsWith("?") && r !== "Nothing?") return l.slice(0, -1) === r ? r : undefined;
                return undefined;
            }
        }
        return undefined;
    }
    compat(exp: TypeRef | undefined, e: N, actualIn?: string): string | null {
        if (!exp || exp.fn) return null;
        const actual = actualIn ?? this.infer(e);
        if (!actual) return null;
        if (this.tparams.has(exp.n) || (exp.n.length === 1 && exp.n === exp.n.toUpperCase())) return null;
        const expS = exp.n + (exp.nullable ? "?" : "");
        if (actual === "Nothing?") return exp.nullable ? null : `Null can not be a value of a non-null type ${exp.n}`;
        const aNull = actual.endsWith("?");
        const base = aNull ? actual.slice(0, -1) : actual;
        if (aNull && !exp.nullable && exp.n !== "Any") return `Type mismatch: inferred type is ${actual} but ${expS} was expected`;
        if (exp.n === "Any" || base === exp.n) return null;
        if (PRIMS.has(base) && PRIMS.has(exp.n)) {
            if (base === "Int" && exp.n === "Long" && isIntLit(e)) return null;
            if (base === "Int" && exp.n === "Double" && isIntLit(e)) return "The integer literal does not conform to the expected type Double";
            return `Type mismatch: inferred type is ${actual} but ${expS} was expected`;
        }
        if ((PRIMS.has(base) && this.classes.has(exp.n)) || (this.classes.has(base) && PRIMS.has(exp.n))) return `Type mismatch: inferred type is ${actual} but ${expS} was expected`;
        if (this.classes.has(base) && this.classes.has(exp.n) && !this.isSub(base, exp.n)) return `Type mismatch: inferred type is ${actual} but ${expS} was expected`;
        return null;
    }
    expect(exp: TypeRef | undefined, e: N, line: number) {
        const m = this.compat(exp, e);
        if (m) this.err(m, line);
    }

    // ---------- walking ----------
    narrowFrom(body: N | N[] | undefined): Set<string> {
        const s = new Set<string>();
        const visit = (n: any) => {
            if (!n || typeof n !== "object") return;
            if (Array.isArray(n)) return n.forEach(visit);
            if (n.k === "bin" && (n.op === "==" || n.op === "!=")) {
                if (n.l?.k === "id") s.add(n.l.name);
                if (n.r?.k === "id") s.add(n.r.name);
            }
            if (n.k === "is" && n.e?.k === "id") s.add(n.e.name);
            if (n.k === "nn" && n.e?.k === "id") s.add(n.e.name);
            if (n.k === "when" && n.subj?.k === "id") s.add(n.subj.name);
            if (n.k === "elvis" && n.l?.k === "id") s.add(n.l.name);
            if (n.k === "assign" && n.target?.k === "id") s.add(n.target.name);
            for (const key in n) if (key !== "line" && key !== "k") visit(n[key]);
        };
        visit(body);
        return s;
    }
    checkFun(f: FunDef, cls?: ClassDef) {
        if (!f.body) return;
        const saved = { ret: this.ret, inSuspend: this.inSuspend, inCtor: this.inCtor, narrowed: this.narrowed, tp: this.tparams, cls: this.cls };
        this.ret = f.ret;
        this.inSuspend = f.mods.includes("suspend");
        this.inCtor = false;
        this.tparams = new Set([...this.tparams, ...f.tparams]);
        this.narrowed = this.narrowFrom(f.body);
        this.cls = cls ?? this.cls;
        this.push();
        if (f.recv) this.declare("this", ts({ ...f.recv, nullable: false }), false);
        for (const p of f.params) {
            this.declare(p.name, p.vararg ? undefined : ts(p.type), false);
            if (p.def) this.expr(p.def, true);
        }
        if (f.body.k === "ret1") {
            if (f.ret) this.expect(f.ret, f.body.e, f.body.e.line ?? f.line);
            this.expr(f.body.e, true);
        } else {
            this.block(f.body, false, false);
            if (f.ret && f.ret.n !== "Unit" && !this.terminates(f.body)) this.err("A 'return' expression required in a function with a block body ('{...}')", this.endLine(f.body));
        }
        this.pop();
        Object.assign(this, saved);
    }
    endLine(b: N) {
        const last = b.stmts[b.stmts.length - 1];
        return (last?.line ?? b.line) + 1;
    }
    terminates(n: N | undefined): boolean {
        if (!n) return false;
        switch (n.k) {
            case "block":
                return n.stmts.length > 0 && n.stmts.some((s: N, i: number) => i === n.stmts.length - 1 ? this.terminates(s) : s.k === "ret" || s.k === "throw");
            case "ret":
            case "throw":
                return true;
            case "if":
                return !!n.else && this.terminates(n.then) && this.terminates(n.else);
            case "when":
                return n.br.some((b: N) => b.isElse) && n.br.every((b: N) => this.terminates(b.body));
            case "try":
                return (this.terminates(n.body) && n.catches.every((c: any) => this.terminates(c.body))) || (!!n.fin && this.terminates(n.fin));
            case "while":
                return n.cond.k === "bool" && n.cond.v === true;
            case "call": {
                const fn = n.fn;
                return fn.k === "id" && (fn.name === "TODO" || fn.name === "error");
            }
        }
        return false;
    }
    block(b: N, used: boolean, fresh = true) {
        if (fresh) this.push();
        const n = b.stmts.length;
        (b.stmts as N[]).forEach((s, i) => this.stmt(s, used && i === n - 1));
        if (fresh) this.pop();
    }
    stmt(s: N, used: boolean) {
        switch (s.k) {
            case "val": {
                const m: Extract<Member, { k: "prop" }> = s.m;
                if (m.init) {
                    if (m.type) this.expect(m.type, m.init, m.line);
                    this.expr(m.init, true);
                }
                if (m.delegate) this.expr(m.delegate, true);
                if (m.pat) m.pat.forEach((n) => this.declare(n, undefined, m.mutable));
                else this.declare(m.name, m.type ? ts(m.type) : m.init ? this.infer(m.init) : undefined, m.mutable);
                return;
            }
            case "fundecl": {
                const f: FunDef = s.def;
                this.declare(f.name, undefined, false);
                const saved = this.scopes;
                this.checkFun(f);
                this.scopes = saved;
                return;
            }
            case "classdecl":
                return;
            case "for":
                this.expr(s.iter, true);
                this.push();
                for (const v of s.vars as string[]) this.declare(v, undefined, false);
                this.body(s.body, false);
                this.pop();
                return;
            case "while":
            case "dowhile":
                this.expr(s.cond, true);
                this.body(s.body, false);
                return;
        }
        this.expr(s, used);
    }
    body(n: N, used: boolean) {
        if (n.k === "block") this.block(n, used);
        else this.stmt(n, used);
    }
    expr(e: N, used: boolean): void {
        if (!e) return;
        switch (e.k) {
            case "num":
            case "chr":
            case "bool":
            case "null":
            case "this":
            case "super":
            case "brk":
            case "cont":
            case "fnref":
            case "classref":
                if (e.k === "classref" || (e.k === "fnref" && e.recv)) this.expr(e.e ?? e.recv, true);
                return;
            case "str":
                for (const p of e.parts) if (typeof p !== "string") this.expr(p, true);
                return;
            case "paren":
                return this.expr(e.e, used);
            case "id":
                this.needImport(e.name, e.line);
                return;
            case "block":
                return this.block(e, used);
            case "mem":
                this.nullRecv(e.obj, e.name, e.safe, e.line);
                this.needImport(e.name, e.line, true);
                return this.expr(e.obj, true);
            case "idx":
                this.expr(e.obj, true);
                e.args.forEach((a: N) => this.expr(a, true));
                return;
            case "un":
                if (e.op === "-" || e.op === "+") this.nullOp(e.e, "unaryMinus", e.line);
                return this.expr(e.e, true);
            case "bin":
                if (["+", "-", "*", "/", "%", "<", ">", "<=", ">="].includes(e.op)) this.nullOp(e.l, ({ "+": "plus", "-": "minus", "*": "times", "/": "div", "%": "rem", "<": "compareTo", ">": "compareTo", "<=": "compareTo", ">=": "compareTo" } as any)[e.op], e.line, e.r);
                this.badArith(e);
                this.expr(e.l, true);
                return this.expr(e.r, true);
            case "and":
            case "or":
            case "elvis":
            case "infix":
                this.expr(e.l, true);
                return this.expr(e.r, true);
            case "in":
                this.expr(e.e, true);
                return this.expr(e.r, true);
            case "is":
            case "as":
            case "nn":
                return this.expr(e.e, true);
            case "throw":
                return this.expr(e.e, true);
            case "ret": {
                if (e.e) {
                    this.expect(this.ret, e.e, e.line);
                    this.expr(e.e, true);
                }
                return;
            }
            case "ret1":
                return this.expr(e.e, true);
            case "assign":
                return this.assign(e);
            case "incdec": {
                this.assignTarget(e.target, e.line, e.op);
                return this.expr(e.target, true);
            }
            case "if": {
                this.expr(e.cond, true);
                this.push();
                this.body(e.then, used);
                this.pop();
                if (e.else) {
                    this.push();
                    this.body(e.else, used);
                    this.pop();
                }
                return;
            }
            case "when":
                return this.when(e, used);
            case "try":
                this.block(e.body, used);
                for (const c of e.catches) {
                    this.push();
                    this.declare(c.name, ts(c.type), false);
                    this.block(c.body, used, false);
                    this.pop();
                }
                if (e.fin) this.block(e.fin, false);
                return;
            case "lambda": {
                this.push();
                for (const p of (e.params ?? []) as { name?: string; pat?: string[] }[]) {
                    if (p.name) this.declare(p.name, undefined, false);
                    p.pat?.forEach((n) => this.declare(n, undefined, false));
                }
                if (!e.params) this.declare("it", undefined, false);
                const savedRet = this.ret;
                this.ret = undefined;
                this.block(e.body, true, false);
                this.ret = savedRet;
                this.pop();
                return;
            }
            case "objlit":
                return;
            case "call":
                return this.call(e);
        }
    }
    badArith(e: N) {
        if (!["+", "-", "*", "/", "%"].includes(e.op)) return;
        const l = this.infer(e.l);
        const r = this.infer(e.r);
        if (!l || !r) return;
        const num = (t: string) => t === "Int" || t === "Long" || t === "Double";
        if (num(l) && r === "String") this.err(`None of the following candidates is applicable: operator '${e.op}' cannot be applied to '${l}' and 'String'`, e.line);
        if (l === "Boolean" && r !== "String" && (num(r) || r === "Boolean")) this.err(`Unresolved reference: ${({ "+": "plus", "-": "minus", "*": "times", "/": "div", "%": "rem" } as any)[e.op]}`, e.line);
        if (l === "String" && e.op !== "+" && (num(r) || r === "String")) this.err(`Unresolved reference: ${({ "-": "minus", "*": "times", "/": "div", "%": "rem" } as any)[e.op]}`, e.line);
    }
    nullRecv(obj: N, name: string, safe: boolean, line: number) {
        if (safe || NULLABLE_OK.has(name)) return;
        const t = this.infer(obj);
        if (t && t.endsWith("?") && t !== "Nothing?") this.err(`Only safe (?.) or non-null asserted (!!.) calls are allowed on a nullable receiver of type ${t}`, line);
    }
    nullOp(l: N, opName: string, line: number, r?: N) {
        const t = this.infer(l);
        if (t && t.endsWith("?") && t !== "Nothing?" && l.k === "id")
            this.err(`Operator call corresponds to a dot-qualified call '${l.name}.${opName}(${r && r.k === "id" ? r.name : r && r.k === "num" ? String(r.v) : "..."})' which is not allowed on a nullable receiver '${l.name}'.`, line);
    }
    assignTarget(t: N, line: number, op = "=") {
        if (t.k === "id") {
            const v = this.lookup(t.name);
            if (v && !v.mutable) {
                if (v.prop && this.inCtor) return;
                // val list += x is plusAssign on a mutable collection: only plain values are errors
                if (op !== "=" && op !== "++" && op !== "--" && !(v.type && PRIMS.has(v.type.replace(/\?$/, "")))) return;
                this.err("Val cannot be reassigned", line);
            }
        }
    }
    assign(e: N) {
        this.assignTarget(e.target, e.line, e.op);
        if (e.op === "=" && e.target.k === "id") {
            const v = this.lookup(e.target.name);
            if (v?.type && !v.type.endsWith("?")) {
                const m = this.compat({ n: v.type, args: [], nullable: false }, e.value);
                if (m) this.err(m, e.line);
            } else if (v?.type) {
                const m = this.compat({ n: v.type.slice(0, -1), args: [], nullable: true }, e.value);
                if (m) this.err(m, e.line);
            }
        }
        if (e.target.k === "mem" || e.target.k === "idx") this.expr(e.target, true);
        this.expr(e.value, true);
    }
    call(e: N) {
        const fn: N = e.fn;
        const callee = fn.k === "paren" ? fn.e : fn;
        let name: string | undefined;
        if (callee.k === "id") {
            name = callee.name;
            this.needImport(callee.name, e.line);
        }
        if (callee.k === "mem") {
            this.needImport(callee.name, e.line, true);
            this.nullRecv(callee.obj, callee.name, callee.safe, e.line);
            if ((callee.name === "await" || callee.name === "join") && !this.inSuspend) this.err(`Suspend function '${callee.name}' should be called only from a coroutine or another suspend function`, e.line);
            this.expr(callee.obj, true);
            if (callee.obj.k === "id" && callee.obj.name === "GlobalScope") name = callee.name;
            else if (this.suspendNames.has(callee.name) && !this.inSuspend) this.err(`Suspend function '${callee.name}' should be called only from a coroutine or another suspend function`, e.line);
        } else if (callee.k !== "id") this.expr(callee, true);
        if (name && callee.k === "id" && !this.lookup(name)) {
            if ((SUSPEND_GLOBALS.has(name) || this.suspendNames.has(name)) && !this.inSuspend && !(this.funs.get(name)?.[0] && !this.funs.get(name)![0].mods.includes("suspend"))) this.err(`Suspend function '${name}' should be called only from a coroutine or another suspend function`, e.line);
            const fs = this.funs.get(name);
            if (fs?.length === 1) this.checkArgs(fs[0].params, e);
            const cd = this.classes.get(name);
            if (cd && cd.ctor && !cd.secondary.length) this.checkArgs(cd.ctor, e);
        }
        const builder = name !== undefined && COROUTINE_BUILDERS.has(name);
        const savedS = this.inSuspend;
        for (const a of e.args as { e: N }[]) {
            if (a.e.k === "lambda" && builder) this.inSuspend = true;
            this.expr(a.e, true);
            this.inSuspend = savedS;
        }
    }
    checkArgs(params: { name: string; type?: TypeRef; vararg?: boolean }[], e: N) {
        const args = e.args as { name?: string; spread?: boolean; e: N }[];
        let pos = 0;
        for (const a of args) {
            if (a.spread) return;
            let p;
            if (a.name) p = params.find((q) => q.name === a.name);
            else p = params[pos++];
            if (p && !p.vararg) this.expect(p.type, a.e, e.line);
        }
    }

    // ---------- when ----------
    covers(name: string, covered: Set<string>, seen = new Set<string>()): boolean {
        if (covered.has(name)) return true;
        if (seen.has(name)) return false;
        seen.add(name);
        const d = this.classes.get(name);
        if (!d) return false;
        if (d.kind === "enum") return d.entries.every((x) => covered.has(x.name) || covered.has(`${name}.${x.name}`));
        if (d.mods.includes("sealed") || (d.kind === "interface" && d.mods.includes("sealed"))) {
            const subs = this.subclassesOf(name);
            return subs.length > 0 && subs.every((s) => this.covers(s.name, covered, seen));
        }
        return false;
    }
    missing(name: string, covered: Set<string>): string[] {
        const d = this.classes.get(name)!;
        if (d.kind === "enum") return d.entries.filter((x) => !covered.has(x.name)).map((x) => `'${x.name}'`);
        const out: string[] = [];
        for (const s of this.subclassesOf(name)) {
            if (this.covers(s.name, covered)) continue;
            const sealedChild = s.mods.includes("sealed");
            if (sealedChild) out.push(...this.missing(s.name, covered));
            else out.push(s.kind === "object" ? `'${s.name}'` : `'is ${s.name}'`);
        }
        return out;
    }
    when(e: N, used: boolean) {
        if (e.subj) this.expr(e.subj, true);
        this.push();
        if (e.bind) this.declare(e.bind, e.subj ? this.infer(e.subj) : undefined, false);
        const hasElse = (e.br as N[]).some((b) => b.isElse);
        const covered = new Set<string>();
        let allConst = true;
        let subjType: string | undefined = e.subj ? this.infer(e.subj)?.replace(/\?$/, "") : undefined;
        let anyIs: string | undefined;
        const bools = new Set<boolean>();
        for (const b of e.br as N[]) {
            for (const c of b.conds as N[]) {
                if (c.k === "cexpr") {
                    this.expr(c.e, true);
                    const x: N = c.e;
                    if (x.k === "id") covered.add(x.name);
                    else if (x.k === "mem" && x.obj.k === "id") {
                        covered.add(x.name);
                        covered.add(`${x.obj.name}.${x.name}`);
                    } else if (x.k === "bool") bools.add(x.v);
                    if (!["num", "str", "chr", "bool"].includes(x.k)) allConst = false;
                } else {
                    allConst = false;
                    if (c.k === "cis" && !c.neg) {
                        covered.add(c.type.n);
                        anyIs ??= c.type.n;
                    } else if (c.k === "cin") this.expr(c.e, true);
                }
            }
            this.push();
            this.body(b.body, used);
            this.pop();
        }
        this.pop();
        if (hasElse) return;
        if (!subjType && anyIs) {
            // find the sealed root of the first 'is' type
            let d = this.classes.get(anyIs);
            while (d) {
                const p = d.supers.map((s) => this.classes.get(s.type.n)).find((x) => x && (x.mods.includes("sealed") || x.kind === "enum"));
                if (!p) break;
                d = p;
                subjType = p.name;
                if (!p.supers.length) break;
            }
        }
        if (!subjType && e.subj) {
            const enumGuess = [...this.classes.values()].find((c) => c.kind === "enum" && c.entries.length > 0 && c.entries.some((x) => covered.has(x.name) || covered.has(`${c.name}.${x.name}`)) && [...covered].every((n) => c.entries.some((x) => x.name === n || `${c.name}.${x.name}` === n)));
            if (enumGuess) subjType = enumGuess.name;
        }
        const d = subjType ? this.classes.get(subjType) : undefined;
        if (d && (d.kind === "enum" || d.mods.includes("sealed"))) {
            if (!this.covers(subjType!, covered)) {
                const miss = this.missing(subjType!, covered);
                const what = miss.length ? `add necessary ${miss.join(", ")} ${miss.length > 1 ? "branches" : "branch"} or 'else' branch instead` : "add necessary 'else' branch";
                this.err(`'when' expression must be exhaustive, ${what}`, e.line);
            }
            return;
        }
        if (subjType === "Boolean" && (bools.size === 2)) return;
        if (used && (!e.subj || allConst || subjType === "Boolean" || (subjType && PRIMS.has(subjType)))) this.err("'when' expression must be exhaustive, add necessary 'else' branch", e.line);
    }

    // ---------- program ----------
    run(prog: Program, builtin: Map<string, KClass>) {
        this.imports = prog.imports;
        for (const [n, c] of builtin) this.classes.set(n, c.def);
        const user = this.allClasses(prog.classes);
        for (const c of user) if (c.name) this.classes.set(c.name, c);
        for (const f of prog.funs) {
            if (!f.recv) {
                const l = this.funs.get(f.name) ?? [];
                l.push(f);
                this.funs.set(f.name, l);
            }
            if (f.mods.includes("suspend")) this.suspendNames.add(f.name);
        }
        for (const c of user) for (const m of c.members) if (m.k === "fun" && m.def.mods.includes("suspend")) this.suspendNames.add(m.def.name);
        this.checkClasses(user);
        this.push();
        for (const m of prog.props) {
            if (m.init && m.type) this.expect(m.type, m.init, m.line);
            this.declare(m.name, m.type ? ts(m.type) : m.init ? this.infer(m.init) : undefined, m.mutable);
        }
        for (const f of prog.funs) {
            const sus = this.suspendNames;
            void sus;
            this.checkFun(f);
        }
        for (const c of user) this.checkClassBodies(c);
        this.pop();
    }
    checkClassBodies(c: ClassDef) {
        const savedCls = this.cls;
        this.cls = c;
        this.push();
        for (const p of c.ctor ?? []) if (p.prop) this.declare(p.name, ts(p.type), p.prop === "var", true);
        for (const d of this.lin(c)) {
            for (const p of d.ctor ?? []) if (p.prop && !this.scopes[this.scopes.length - 1].has(p.name)) this.declare(p.name, ts(p.type), p.prop === "var", true);
            for (const m of d.members) if (m.k === "prop" && !this.scopes[this.scopes.length - 1].has(m.name)) this.declare(m.name, m.type ? ts(m.type) : undefined, m.mutable, true);
        }
        for (const m of c.members) {
            if (m.k === "fun") this.checkFun(m.def, c);
            else if (m.k === "prop") {
                if (m.init && m.type) this.expect(m.type, m.init, m.line);
                const savedC = this.inCtor;
                this.inCtor = true;
                if (m.init) this.expr(m.init, true);
                this.inCtor = savedC;
                for (const acc of [m.getter, m.setter?.body]) {
                    if (!acc) continue;
                    const sv = { ret: this.ret, narrowed: this.narrowed };
                    this.ret = acc === m.getter ? m.type : undefined;
                    this.narrowed = this.narrowFrom(acc);
                    this.push();
                    if (m.setter && acc === m.setter.body) this.declare(m.setter.param, ts(m.type), false);
                    if (acc.k === "ret1") this.expr(acc.e, true);
                    else this.block(acc, false, false);
                    this.pop();
                    Object.assign(this, sv);
                }
            } else if (m.k === "init") {
                const savedC = this.inCtor;
                this.inCtor = true;
                this.narrowed = this.narrowFrom(m.body);
                this.block(m.body, false);
                this.inCtor = savedC;
            }
        }
        for (const s of c.secondary) {
            this.push();
            for (const p of s.params) this.declare(p.name, ts(p.type), false);
            const savedC = this.inCtor;
            this.inCtor = true;
            if (s.body) this.block(s.body, false);
            this.inCtor = savedC;
            this.pop();
        }
        this.pop();
        this.cls = savedCls;
    }
}

export function checkProgram(prog: Program, builtin: Map<string, KClass>) {
    new Checker().run(prog, builtin);
}
