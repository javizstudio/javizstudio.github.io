/* eslint-disable @typescript-eslint/no-explicit-any */
// Kotlin Quest: the interpreter. Walks the syntax tree. Values are dynamic, but Int, Long, Double and Char keep their own kinds,
// so 7 / 2 is 3, 7 / 2.0 is 3.5 and 1.0 prints as 1.0 like in real Kotlin.
import { KError } from "../../exposed-quest/kotlin-parse";
import type { ClassDef, FunDef, Member, N, Param, Program, TypeRef } from "./parse";
import { globalCall, globalNs, nativeCall, nativeProp, nsCall, nsProp, NF, iterOf } from "./stdlib";
import { KC, KClass, KClassRef, KD, KFun, KJob, KList, KMap, KNs, KObj, KRange, KRef, KResult, KSB, KSeq, KSet, KTuple, LazyV, Thrown, UNIT, dblStr, type Scope, type V } from "./values";

class BreakSig {
    constructor(public label?: string) {}
}
class ContSig {
    constructor(public label?: string) {}
}
class RetSig {
    constructor(
        public value: V,
        public label?: string,
    ) {}
}
const UNINIT = { uninit: true };
const FNMARK = new KFun({});

export const QUAL: Record<string, string> = {
    Throwable: "java.lang.Throwable",
    Exception: "java.lang.Exception",
    Error: "java.lang.Error",
    RuntimeException: "java.lang.RuntimeException",
    IllegalArgumentException: "java.lang.IllegalArgumentException",
    IllegalStateException: "java.lang.IllegalStateException",
    ArithmeticException: "java.lang.ArithmeticException",
    NullPointerException: "java.lang.NullPointerException",
    IndexOutOfBoundsException: "java.lang.IndexOutOfBoundsException",
    NumberFormatException: "java.lang.NumberFormatException",
    UnsupportedOperationException: "java.lang.UnsupportedOperationException",
    ClassCastException: "java.lang.ClassCastException",
    NoSuchElementException: "java.util.NoSuchElementException",
    StackOverflowError: "java.lang.StackOverflowError",
    NotImplementedError: "kotlin.NotImplementedError",
    UninitializedPropertyAccessException: "kotlin.UninitializedPropertyAccessException",
    TimeoutCancellationException: "kotlinx.coroutines.TimeoutCancellationException",
    CancellationException: "java.util.concurrent.CancellationException",
    IOException: "java.io.IOException",
};

export const PRELUDE = `
open class Throwable(open val message: String? = null, open val cause: Throwable? = null)
open class Exception(message: String? = null, cause: Throwable? = null) : Throwable(message, cause)
open class Error(message: String? = null, cause: Throwable? = null) : Throwable(message, cause)
open class RuntimeException(message: String? = null, cause: Throwable? = null) : Exception(message, cause)
open class IllegalArgumentException(message: String? = null, cause: Throwable? = null) : RuntimeException(message, cause)
open class IllegalStateException(message: String? = null, cause: Throwable? = null) : RuntimeException(message, cause)
open class ArithmeticException(message: String? = null) : RuntimeException(message)
open class NullPointerException(message: String? = null) : RuntimeException(message)
open class IndexOutOfBoundsException(message: String? = null) : RuntimeException(message)
open class NumberFormatException(message: String? = null) : IllegalArgumentException(message)
open class UnsupportedOperationException(message: String? = null) : RuntimeException(message)
open class ClassCastException(message: String? = null) : RuntimeException(message)
open class NoSuchElementException(message: String? = null) : RuntimeException(message)
open class IOException(message: String? = null) : Exception(message)
open class CancellationException(message: String? = null) : IllegalStateException(message)
open class TimeoutCancellationException(message: String? = null) : CancellationException(message)
open class UninitializedPropertyAccessException(message: String? = null) : RuntimeException(message)
open class StackOverflowError(message: String? = null) : Error(message)
open class NotImplementedError(message: String? = "An operation is not implemented.") : Error(message)
`;

const mkScope = (parent: Scope | null, extra: Partial<Scope> = {}): Scope => ({ vars: new Map(), parent, ...extra });

export class Interp {
    chunks: { t: number; seq: number; text: string }[] = [];
    seq = 0;
    steps = 0;
    maxSteps = 2_500_000;
    clock = 0;
    line = 0;
    depth = 0;
    stdin: string[] = [];
    stdinPos = 0;
    globals: Scope = mkScope(null);
    classes = new Map<string, KClass>();
    funs = new Map<string, FunDef[]>();
    exts = new Map<string, FunDef[]>();
    extProps = new Map<string, Extract<Member, { k: "prop" }>[]>();
    unlinked: KClass[] = [];
    nextId = 1;
    scopeQ: { queue: KJob[]; failed: Thrown | null; maxFinish: number }[] = [];
    usedClock = false;

    // ---------- output ----------
    print(text: string) {
        this.chunks.push({ t: this.clock, seq: this.seq++, text });
    }
    cerr(msg: string, line = this.line): KError {
        return new KError("compile", msg, line);
    }
    exc(name: string, msg: string | null = null): Thrown {
        const cls = this.classes.get(name);
        if (!cls) return new Thrown(new KObj(this.classes.get("Exception")!, this.nextId++), this.line);
        const o = new KObj(cls, this.nextId++);
        o.f.set("message", msg);
        o.f.set("cause", null);
        return new Thrown(o, this.line);
    }

    // ---------- loading ----------
    load(prog: Program, prelude = false) {
        for (const c of prog.classes) this.declareClass(c, this.globals, null, prelude);
        for (const f of prog.funs) {
            if (f.recv) {
                const l = this.exts.get(f.name) ?? [];
                l.push(f);
                this.exts.set(f.name, l);
            } else {
                const l = this.funs.get(f.name) ?? [];
                l.push(f);
                this.funs.set(f.name, l);
            }
        }
        for (const l of this.unlinked) this.link(l);
        this.unlinked = [];
    }
    runTop(prog: Program) {
        // top-level properties run in order
        for (const m of prog.props) {
            if (m.recv) {
                const l = this.extProps.get(m.name) ?? [];
                l.push(m);
                this.extProps.set(m.name, l);
            } else this.declareProp(m, this.globals);
        }
    }
    declareClass(def: ClassDef, scope: Scope, outer: KClass | null, prelude = false): KClass {
        const cls = new KClass(def, scope);
        cls.outer = outer;
        cls.prelude = prelude;
        cls.isData = def.mods.includes("data");
        for (const p of def.ctor ?? []) if (p.prop) cls.cparams.set(p.name, p);
        for (const m of def.members) {
            if (m.k === "fun") {
                const l = cls.methods.get(m.def.name) ?? [];
                l.push(m.def);
                cls.methods.set(m.def.name, l);
            } else if (m.k === "prop") cls.props.set(m.name, m);
            else if (m.k === "class") {
                const n = this.declareClass(m.def, scope, cls, prelude);
                cls.nested.set(m.def.name, n);
            }
        }
        if (def.companion) {
            cls.companion = this.declareClass(def.companion, scope, cls, prelude);
            cls.companion.name = "Companion";
        }
        if (def.name) this.classes.set(def.name, cls);
        this.unlinked.push(cls);
        return cls;
    }
    link(cls: KClass) {
        for (const s of cls.def.supers) {
            const t = this.classes.get(s.type.n);
            if (!t) continue;
            if (t.def.kind === "interface") cls.ifaces.push(t);
            else cls.sup = t;
        }
    }
    linear(cls: KClass): KClass[] {
        if (cls.lin) return cls.lin;
        const out: KClass[] = [];
        const seen = new Set<KClass>();
        const add = (c: KClass | null) => {
            if (!c || seen.has(c)) return;
            seen.add(c);
            out.push(c);
        };
        for (let c: KClass | null = cls; c; c = c.sup) add(c);
        for (let i = 0; i < out.length; i++) for (const f of out[i].ifaces) add(f);
        for (let i = 0; i < out.length; i++) for (const f of out[i].ifaces) for (const g of f.ifaces) add(g);
        return (cls.lin = out);
    }
    isSub(cls: KClass, name: string): boolean {
        return this.linear(cls).some((c) => c.name === name);
    }

    // ---------- scopes ----------
    lookup(sc: Scope | null, name: string): KRef | undefined {
        for (let s = sc; s; s = s.parent) {
            const r = s.vars.get(name);
            if (r) return r;
        }
        return undefined;
    }
    declare(sc: Scope, name: string, v: V, mutable = true, ty?: TypeRef) {
        sc.vars.set(name, new KRef(this.coerce(ty, v), mutable, ty));
    }
    coerce(t: TypeRef | undefined, v: V): V {
        if (!t || v === null || v === undefined) return v;
        if (t.n === "Long" && typeof v === "number") return BigInt(v);
        if (t.n === "Double" && typeof v === "number") return new KD(v);
        return v;
    }
    curClass(sc: Scope | null): KClass | undefined {
        for (let s = sc; s; s = s.parent) if (s.cls) return s.cls;
        return undefined;
    }
    selfOf(sc: Scope | null, label?: string): V {
        for (let s = sc; s; s = s.parent) {
            if (s.self !== undefined && (!label || s.selfLabel === label || (s.self instanceof KObj && this.isSub(s.self.cls, label)))) return s.self;
        }
        return undefined;
    }
    canSee(sc: Scope | null, owner: KClass): boolean {
        for (let s = sc; s; s = s.parent) {
            if (s.cls && (s.cls === owner || s.cls.outer === owner || owner.outer === s.cls || (s.cls.outer && s.cls.outer === owner.outer && owner.outer))) return true;
        }
        return false;
    }

    // ---------- errors and strings ----------
    tick() {
        if (++this.steps > this.maxSteps) throw new KError("runtime", "Your program ran for too long. It may have an infinite loop.", this.line, "TimeLimit");
    }
    truthy(v: V): boolean {
        if (typeof v !== "boolean") throw this.cerr(`Type mismatch: inferred type is ${this.typeName(v)} but Boolean was expected`);
        return v;
    }
    typeName(v: V): string {
        if (v === null || v === undefined) return "Nothing?";
        if (typeof v === "number") return "Int";
        if (typeof v === "bigint") return "Long";
        if (typeof v === "string") return "String";
        if (typeof v === "boolean") return "Boolean";
        if (v instanceof KD) return "Double";
        if (v instanceof KC) return "Char";
        if (v instanceof KList) return v.arr ? "Array" : v.mutable ? "MutableList" : "List";
        if (v instanceof KSet) return v.mutable ? "MutableSet" : "Set";
        if (v instanceof KMap) return v.mutable ? "MutableMap" : "Map";
        if (v instanceof KTuple) return v.kind;
        if (v instanceof KObj) return v.cls.name;
        if (v instanceof KFun) return "Function";
        if (v instanceof KRange) return "IntRange";
        if (v === UNIT) return "Unit";
        return "Any";
    }
    str(v: V): string {
        if (v === null || v === undefined) return "null";
        if (typeof v === "string") return v;
        if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint") return String(v);
        if (v instanceof KD) return dblStr(v.v);
        if (v instanceof KC) return String.fromCharCode(v.c);
        if (v instanceof KList) return v.arr ? "[Ljava.lang.Object;@1b6d3586" : "[" + v.items.map((x) => this.str(x)).join(", ") + "]";
        if (v instanceof KSet) return "[" + [...v.m.values()].map((x) => this.str(x)).join(", ") + "]";
        if (v instanceof KMap) return "{" + [...v.m.values()].map(([k, x]) => this.str(k) + "=" + this.str(x)).join(", ") + "}";
        if (v instanceof KTuple) return v.kind === "Entry" ? `${this.str(v.items[0])}=${this.str(v.items[1])}` : "(" + v.items.map((x) => this.str(x)).join(", ") + ")";
        if (v instanceof KObj) return this.objStr(v);
        if (v instanceof KResult) return v.ok ? `Success(${this.str(v.value)})` : `Failure(${this.str(v.value)})`;
        if (v instanceof KSB) return v.s;
        if (v instanceof KRange) return v.step === 1 ? `${this.str(v.start as V)}${v.excl ? "..<" : ".."}${this.str(v.end as V)}` : v.step < 0 ? `${this.str(v.start as V)} downTo ${this.str(v.end as V)}` : `${this.str(v.start as V)}..${this.str(v.end as V)} step ${v.step}`;
        if (v instanceof KClassRef) return `class ${v.cls.name}`;
        if (v instanceof KFun) return "Function";
        if (v instanceof KSeq) return "kotlin.sequences.Sequence";
        if (v === UNIT) return "kotlin.Unit";
        if (v instanceof LazyV) return "Lazy";
        if (v instanceof KJob) return v.isDeferred ? "DeferredCoroutine{Completed}" : "StandaloneCoroutine{Completed}";
        return "Object";
    }
    qualName(cls: KClass): string {
        return cls.prelude ? (QUAL[cls.name] ?? cls.name) : cls.name;
    }
    objStr(o: KObj): string {
        const m = this.findMethod(o.cls, "toString", []);
        if (m) return this.str(this.callDef(m.def, [], [], o, m.owner));
        if (o.entryName !== undefined) return o.entryName;
        if (this.isSub(o.cls, "Throwable")) {
            const msg = o.f.get("message");
            return this.qualName(this.firstNonAnon(o.cls)) + (msg === null || msg === undefined ? "" : ": " + this.str(msg));
        }
        if (o.cls.isData) return `${o.cls.name}(${[...o.cls.cparams.keys()].map((k) => `${k}=${this.str(this.getField(o, k))}`).join(", ")})`;
        return `${o.cls.name}@${((o.id * 2654435761) % 268435456).toString(16)}`;
    }
    firstNonAnon(c: KClass): KClass {
        return c.name ? c : (c.sup ?? c);
    }
    getField(o: KObj, name: string): V {
        const v = o.f.get(name);
        return v instanceof LazyV ? this.force(v) : v;
    }
    force(l: LazyV): V {
        if (!l.done) {
            l.v = this.call(l.thunk, []);
            l.done = true;
        }
        return l.v;
    }

    // ---------- equality, hashing, comparing ----------
    eq(a: V, b: V): boolean {
        if (a === b) return true;
        if (a === null || b === null || a === undefined || b === undefined) return false;
        const ta = typeof a;
        if (ta === "number" || ta === "bigint") return (typeof b === "number" || typeof b === "bigint") && Number(a) === Number(b);
        if (ta === "string" || ta === "boolean") return false;
        if (a instanceof KD) return b instanceof KD && a.v === b.v;
        if (a instanceof KC) return b instanceof KC && a.c === b.c;
        if (a instanceof KList) return b instanceof KList && a.items.length === b.items.length && a.items.every((x, i) => this.eq(x, b.items[i]));
        if (a instanceof KSet) return b instanceof KSet && a.m.size === b.m.size && [...a.m.keys()].every((k) => b.m.has(k));
        if (a instanceof KMap) return b instanceof KMap && a.m.size === b.m.size && [...a.m].every(([k, [, v]]) => b.m.has(k) && this.eq(v, b.m.get(k)![1]));
        if (a instanceof KTuple) return b instanceof KTuple && a.kind === b.kind && a.items.every((x, i) => this.eq(x, b.items[i]));
        if (a instanceof KResult) return b instanceof KResult && a.ok === b.ok && this.eq(a.value, b.value);
        if (a instanceof KRange) return b instanceof KRange && this.str(a) === this.str(b);
        if (a instanceof KObj) {
            const m = this.findMethod(a.cls, "equals", [b]);
            if (m) return this.call2(m.def, [b], a, m.owner) === true;
            if (a.cls.isData && b instanceof KObj && b.cls === a.cls) return [...a.cls.cparams.keys()].every((k) => this.eq(this.getField(a, k), this.getField(b, k)));
        }
        return false;
    }
    call2(def: FunDef, vals: V[], self: KObj, owner: KClass) {
        return this.callDef(def, vals, [], self, owner);
    }
    keyOf(v: V): string {
        if (v === null || v === undefined) return "null";
        switch (typeof v) {
            case "number":
                return "n" + v;
            case "bigint":
                return "n" + v;
            case "string":
                return "s" + v;
            case "boolean":
                return "b" + v;
        }
        if (v instanceof KD) return "d" + v.v;
        if (v instanceof KC) return "c" + v.c;
        if (v instanceof KList) return "[" + v.items.map((x) => this.keyOf(x)).join(",") + "]";
        if (v instanceof KSet) return "S{" + [...v.m.keys()].sort().join(",") + "}";
        if (v instanceof KMap) return "M{" + [...v.m].map(([k, [, x]]) => k + ":" + this.keyOf(x)).sort().join(",") + "}";
        if (v instanceof KTuple) return "(" + v.items.map((x) => this.keyOf(x)).join(",") + ")";
        if (v instanceof KObj) {
            const h = this.findMethod(v.cls, "hashCode", []);
            if (h) return "H" + this.str(this.callDef(h.def, [], [], v, h.owner));
            if (v.cls.isData) return "D" + v.cls.name + "(" + [...v.cls.cparams.keys()].map((k) => this.keyOf(this.getField(v, k))).join(",") + ")";
            return "o" + v.id;
        }
        if (v instanceof KResult) return "R" + v.ok + this.keyOf(v.value);
        return "x" + this.str(v);
    }
    cmp(a: V, b: V): number {
        if (typeof a === "number" && typeof b === "number") return a < b ? -1 : a > b ? 1 : 0;
        if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
        if (a instanceof KD || b instanceof KD || typeof a === "bigint" || typeof b === "bigint") {
            const x = a instanceof KD ? a.v : Number(a as any);
            const y = b instanceof KD ? b.v : Number(b as any);
            if (typeof a === "bigint" && typeof b === "bigint") return a < b ? -1 : a > b ? 1 : 0;
            return x < y ? -1 : x > y ? 1 : 0;
        }
        if (a instanceof KC && b instanceof KC) return a.c < b.c ? -1 : a.c > b.c ? 1 : 0;
        if (typeof a === "boolean" && typeof b === "boolean") return a === b ? 0 : a ? 1 : -1;
        if (a instanceof KObj) {
            const m = this.findMethod(a.cls, "compareTo", [b]);
            if (m) return Number(this.callDef(m.def, [b], [], a, m.owner));
            if (a.entryName !== undefined && b instanceof KObj) return (a.ordinal ?? 0) - (b.ordinal ?? 0);
        }
        throw this.cerr(`Type mismatch: ${this.typeName(a)} is not comparable`);
    }

    // ---------- types ----------
    isInstance(v: V, t: TypeRef): boolean {
        if (v === null || v === undefined) return t.nullable;
        if (t.fn) return v instanceof KFun;
        switch (t.n) {
            case "Any":
                return true;
            case "Int":
                return typeof v === "number";
            case "Long":
                return typeof v === "bigint";
            case "Double":
                return v instanceof KD;
            case "Number":
                return typeof v === "number" || typeof v === "bigint" || v instanceof KD;
            case "String":
            case "CharSequence":
                return typeof v === "string";
            case "Boolean":
                return typeof v === "boolean";
            case "Char":
                return v instanceof KC;
            case "List":
            case "Collection":
            case "Iterable":
                return v instanceof KList || (t.n !== "List" && (v instanceof KSet));
            case "MutableList":
                return v instanceof KList && v.mutable;
            case "Set":
                return v instanceof KSet;
            case "MutableSet":
                return v instanceof KSet && v.mutable;
            case "Map":
                return v instanceof KMap;
            case "MutableMap":
                return v instanceof KMap && v.mutable;
            case "Pair":
                return v instanceof KTuple && v.kind === "Pair";
            case "Triple":
                return v instanceof KTuple && v.kind === "Triple";
            case "Unit":
                return v === UNIT;
            case "Comparable":
                return typeof v === "string" || typeof v === "number" || v instanceof KD || v instanceof KC || (v instanceof KObj && this.isSub(v.cls, "Comparable"));
            case "Result":
                return v instanceof KResult;
            case "StringBuilder":
                return v instanceof KSB;
        }
        if (v instanceof KObj) return this.isSub(v.cls, t.n);
        return false;
    }

    // ---------- classes ----------
    findMethod(cls: KClass, name: string, vals: V[], names: (string | undefined)[] = []): { def: FunDef; owner: KClass } | undefined {
        for (const c of this.linear(cls)) {
            const l = c.methods.get(name);
            if (!l) continue;
            const ok = l.filter((d) => d.body && this.arityOk(d.params, vals, names));
            if (ok.length === 1) return { def: ok[0], owner: c };
            if (ok.length > 1) {
                const typed = ok.find((d) => this.typesFit(d.params, vals));
                return { def: typed ?? ok[0], owner: c };
            }
        }
        return undefined;
    }
    hasMethodNamed(cls: KClass, name: string): boolean {
        return this.linear(cls).some((c) => c.methods.has(name));
    }
    lookupProp(cls: KClass, name: string): { m: Extract<Member, { k: "prop" }>; owner: KClass } | undefined {
        for (const c of this.linear(cls)) {
            const m = c.props.get(name);
            if (m) return { m, owner: c };
        }
        return undefined;
    }
    arityOk(params: Param[], vals: V[], names: (string | undefined)[]): boolean {
        let pos = 0;
        const named = new Set<string>();
        for (let i = 0; i < vals.length; i++) {
            const nm = names[i];
            if (nm === undefined) pos++;
            else named.add(nm);
        }
        const hasVararg = params.some((p) => p.vararg);
        if (!hasVararg && pos > params.length) return false;
        for (const n of named) if (!params.some((p) => p.name === n)) return false;
        for (let i = 0; i < params.length; i++) {
            const p = params[i];
            if (i < pos || named.has(p.name) || p.def || p.vararg) continue;
            return false;
        }
        return true;
    }
    typesFit(params: Param[], vals: V[]): boolean {
        return vals.every((v, i) => !params[i] || !params[i].type || params[i].vararg || this.isInstance(v, { ...params[i].type!, nullable: params[i].type!.nullable }) || (params[i].type!.n === "Double" && typeof v === "number") || this.tparamLike(params[i].type!));
    }
    tparamLike(t: TypeRef) {
        return t.n.length === 1 && t.n === t.n.toUpperCase();
    }
    ensureEntries(cls: KClass): KObj[] {
        if (cls.entries) return cls.entries;
        cls.entries = [];
        cls.def.entries.forEach((e, i) => {
            let c = cls;
            if (e.body) {
                const sub: ClassDef = { name: "", kind: "class", mods: [], tparams: [], supers: [], members: e.body, secondary: [], entries: [], line: e.line };
                c = this.declareClass(sub, cls.scope, cls);
                c.sup = cls;
                c.name = cls.name;
                this.unlinked = this.unlinked.filter((u) => u !== c);
            }
            const o = new KObj(c, this.nextId++);
            o.entryName = e.name;
            o.ordinal = i;
            cls.entries!.push(o);
            const sc = mkScope(cls.scope);
            const a = this.evalArgs(
                e.args.map((x, j) => ({ name: e.named[j], e: x })),
                sc,
            );
            this.constructInto(cls, o, a.vals, a.names, c);
        });
        return cls.entries;
    }
    ensureObject(cls: KClass): KObj {
        if (cls.instance) return cls.instance;
        const o = new KObj(cls, this.nextId++);
        cls.instance = o;
        this.constructInto(cls, o, [], []);
        return o;
    }
    companionOf(cls: KClass): KObj | undefined {
        for (const c of this.linear(cls)) if (c.companion) return this.ensureObject(c.companion);
        return undefined;
    }
    instantiate(cls: KClass, vals: V[], names: (string | undefined)[], line: number): V {
        const d = cls.def;
        if (d.kind === "interface" || d.mods.includes("abstract") || d.mods.includes("sealed")) throw this.cerr(`Cannot create an instance of an abstract class`, line);
        if (d.kind === "enum") throw this.cerr("Enum classes cannot be instantiated", line);
        if (d.kind === "object") throw this.cerr(`Cannot create an instance of an object`, line);
        const o = new KObj(cls, this.nextId++);
        this.constructInto(cls, o, vals, names);
        return o;
    }
    /** Run the constructor of cls on obj. */
    constructInto(cls: KClass, obj: KObj, vals: V[], names: (string | undefined)[], scopeCls: KClass = cls) {
        const d = cls.def;
        const prim = d.ctor ?? [];
        const hasPrimary = d.ctor !== undefined || d.secondary.length === 0;
        if (hasPrimary && this.arityOk(prim, vals, names)) {
            this.runCtor(cls, obj, prim, vals, names, undefined, scopeCls);
            return;
        }
        for (const s of d.secondary) {
            if (this.arityOk(s.params, vals, names)) {
                this.runCtor(cls, obj, s.params, vals, names, s, scopeCls);
                return;
            }
        }
        const where = `constructor of ${cls.name}`;
        if (hasPrimary) this.bindParams(prim, vals, names, mkScope(cls.scope), where);
        throw this.cerr(`None of the following functions can be called with the arguments supplied: ${where}`);
    }
    runCtor(cls: KClass, obj: KObj, params: Param[], vals: V[], names: (string | undefined)[], sec: ClassDef["secondary"][number] | undefined, scopeCls: KClass) {
        const sc = mkScope(cls.scope, { self: obj, selfLabel: cls.name, cls: scopeCls });
        this.bindParams(params, vals, names, sc, `constructor of ${cls.name}`);
        const superInit = (args?: N[], named?: (string | undefined)[]) => {
            const sup = cls.sup;
            if (!sup) return;
            const entry = cls.def.supers.find((s) => this.classes.get(s.type.n) === sup);
            const a = args ? this.evalArgs(args.map((x, j) => ({ name: named?.[j], e: x })), sc) : entry?.args ? this.evalArgs(entry.args.map((x, j) => ({ name: entry.named?.[j], e: x })), sc) : { vals: [], names: [] };
            this.constructInto(sup, obj, a.vals, a.names, sup);
        };
        const delegates = () => {
            for (const s of cls.def.supers) if (s.by) (obj.delegates ??= []).push(this.eval(s.by, sc));
        };
        const members = () => {
            for (const p of params) if (p.prop) obj.f.set(p.name, sc.vars.get(p.name)!.v);
            const ms = mkScope(sc, { self: obj });
            for (const m of cls.def.members) {
                if (m.k === "prop") this.initProp(m, obj, ms);
                else if (m.k === "init") this.execBlock(m.body, ms);
            }
        };
        if (!sec) {
            superInit();
            delegates();
            members();
            return;
        }
        if (sec.deleg?.kind === "this") {
            const a = this.evalArgs(sec.deleg.args.map((x) => ({ e: x })), sc);
            this.constructInto(cls, obj, a.vals, a.names, scopeCls);
        } else {
            superInit(sec.deleg?.args);
            delegates();
            members();
        }
        if (sec.body) this.execBlock(sec.body, sc);
    }
    initProp(m: Extract<Member, { k: "prop" }>, obj: KObj, ms: Scope) {
        if (m.delegate) {
            obj.f.set(m.name, this.eval(m.delegate, ms));
            return;
        }
        if (m.init) {
            const v = this.coerce(m.type, this.eval(m.init, ms));
            if (m.pat) m.pat.forEach((n, i) => obj.f.set(n, this.component(v, i)));
            else obj.f.set(m.name, v);
        } else if (m.mods.includes("lateinit")) obj.f.set(m.name, UNINIT as any);
    }

    // ---------- member access ----------
    objProp(o: KObj, name: string, sc: Scope | null): V | typeof NF {
        const lp = this.lookupProp(o.cls, name);
        if (lp) {
            if (lp.m.mods.includes("private") && !this.canSee(sc, lp.owner)) throw this.cerr(`Cannot access '${name}': it is private in '${lp.owner.name}'`);
            if (lp.m.getter) {
                const gs = mkScope(lp.owner.scope, { self: o, selfLabel: lp.owner.name, cls: lp.owner, field: { obj: o, name } });
                return this.runBody(lp.m.getter, gs);
            }
        }
        if (o.f.has(name)) {
            const v = o.f.get(name);
            if ((v as any) === UNINIT) throw this.exc("UninitializedPropertyAccessException", `lateinit property ${name} has not been initialized`);
            if (!lp) {
                for (const c of this.linear(o.cls)) {
                    const p = c.cparams.get(name);
                    if (p?.mods.includes("private") && !this.canSee(sc, c)) throw this.cerr(`Cannot access '${name}': it is private in '${c.name}'`);
                    if (p) break;
                }
            }
            return v instanceof LazyV ? this.force(v) : v;
        }
        if (o.entryName !== undefined) {
            if (name === "name") return o.entryName;
            if (name === "ordinal") return o.ordinal!;
        }
        if (o.delegates) for (const d of o.delegates) if (d instanceof KObj) {
            const r = this.objProp(d, name, sc);
            if (r !== NF) return r;
        }
        return NF;
    }
    getMember(recv: V, name: string, sc: Scope | null, safe = false): V {
        if (recv === null || recv === undefined) {
            if (safe) return null;
            throw this.cerr(`Only safe (?.) or non-null asserted (!!.) calls are allowed on a nullable receiver`);
        }
        if (recv instanceof KObj) {
            const r = this.objProp(recv, name, sc);
            if (r !== NF) return r;
            const ep = this.findExtProp(recv, name);
            if (ep) return this.runExtProp(ep, recv);
            if (recv.cls.nested.has(name)) return new KClassRef(recv.cls.nested.get(name)!);
            if (this.hasMethodNamed(recv.cls, name)) throw this.cerr(`Function invocation '${name}()' expected`);
            throw this.cerr(`Unresolved reference: ${name}`);
        }
        if (recv instanceof KClassRef) return this.staticMember(recv.cls, name, sc);
        if (recv instanceof KNs) {
            const r = nsProp(this, recv, name);
            if (r !== NF) return r;
            throw this.cerr(`Unresolved reference: ${name}`);
        }
        const r = nativeProp(this, recv, name);
        if (r !== NF) return r;
        const ep = this.findExtProp(recv, name);
        if (ep) return this.runExtProp(ep, recv);
        throw this.cerr(`Unresolved reference: ${name}`);
    }
    findExtProp(recv: V, name: string) {
        const l = this.extProps.get(name);
        return l?.find((m) => this.isInstance(recv, { ...m.recv!, nullable: true }) || this.tparamLike(m.recv!));
    }
    runExtProp(m: Extract<Member, { k: "prop" }>, recv: V): V {
        const gs = mkScope(this.globals, { self: recv });
        if (!m.getter) throw this.cerr("Extension property must have a getter");
        return this.runBody(m.getter, gs);
    }
    staticMember(cls: KClass, name: string, sc: Scope | null): V {
        if (cls.def.kind === "enum") {
            const es = this.ensureEntries(cls);
            const e = es.find((x) => x.entryName === name);
            if (e) return e;
            if (name === "entries") return new KList([...es]);
        }
        const n = cls.nested.get(name);
        if (n) return n.def.kind === "object" ? this.ensureObject(n) : new KClassRef(n);
        const comp = this.companionOf(cls);
        if (comp) {
            const r = this.objProp(comp, name, sc);
            if (r !== NF) return r;
        }
        throw this.cerr(`Unresolved reference: ${name}`);
    }
    callStatic(cls: KClass, name: string, vals: V[], names: (string | undefined)[], sc: Scope | null, line: number): V {
        if (cls.def.kind === "enum") {
            const es = this.ensureEntries(cls);
            if (name === "values") return new KList([...es]);
            if (name === "valueOf") {
                const e = es.find((x) => x.entryName === vals[0]);
                if (!e) throw this.exc("IllegalArgumentException", `No enum constant ${cls.name}.${this.str(vals[0])}`);
                return e;
            }
        }
        const n = cls.nested.get(name);
        if (n) return this.instantiate(n, vals, names, line);
        const comp = this.companionOf(cls);
        if (comp) return this.callMember(comp, name, vals, names, sc, line);
        throw this.cerr(`Unresolved reference: ${name}`, line);
    }
    setMember(recv: V, name: string, v: V, sc: Scope | null) {
        if (recv === null || recv === undefined) throw this.cerr("Only safe (?.) or non-null asserted (!!.) calls are allowed on a nullable receiver");
        if (recv instanceof KObj) {
            const lp = this.lookupProp(recv.cls, name);
            if (lp) {
                if (lp.m.mods.includes("private") && !this.canSee(sc, lp.owner)) throw this.cerr(`Cannot access '${name}': it is private in '${lp.owner.name}'`);
                if (lp.m.privateSet && !this.canSee(sc, lp.owner)) throw this.cerr(`Cannot assign to '${name}': the setter is private in '${lp.owner.name}'`);
                if (!lp.m.mutable && recv.f.has(name) && !this.inInit(sc)) throw this.cerr("Val cannot be reassigned");
                if (!lp.m.mutable && !lp.m.getter && !this.inInit(sc)) throw this.cerr("Val cannot be reassigned");
                if (lp.m.setter) {
                    const ss = mkScope(lp.owner.scope, { self: recv, selfLabel: lp.owner.name, cls: lp.owner, field: { obj: recv, name } });
                    this.declare(ss, lp.m.setter.param, v);
                    this.runBody(lp.m.setter.body, ss);
                    return;
                }
                recv.f.set(name, this.coerce(lp.m.type, v));
                return;
            }
            for (const c of this.linear(recv.cls)) {
                const p = c.cparams.get(name);
                if (p) {
                    if (p.prop === "val") throw this.cerr("Val cannot be reassigned");
                    if (p.mods.includes("private") && !this.canSee(sc, c)) throw this.cerr(`Cannot access '${name}': it is private in '${c.name}'`);
                    recv.f.set(name, this.coerce(p.type, v));
                    return;
                }
            }
            if (recv.f.has(name)) {
                recv.f.set(name, v);
                return;
            }
            throw this.cerr(`Unresolved reference: ${name}`);
        }
        if (recv instanceof KSB && name === "length") {
            recv.s = recv.s.slice(0, Number(v));
            return;
        }
        throw this.cerr(`Unresolved reference: ${name}`);
    }
    inInit(sc: Scope | null) {
        // assignments to a val are only fine inside constructors and init blocks (scope has no fn marker there)
        for (let s = sc; s; s = s.parent) if (s.fn) return false;
        return true;
    }

    // ---------- calling ----------
    evalArgs(args: { name?: string; spread?: boolean; e: N }[], sc: Scope): { vals: V[]; names: (string | undefined)[] } {
        const vals: V[] = [];
        const names: (string | undefined)[] = [];
        for (const a of args) {
            const v = this.eval(a.e, sc);
            if (a.spread) {
                for (const x of iterOf(this, v)) {
                    vals.push(x);
                    names.push(undefined);
                }
            } else {
                vals.push(v);
                names.push(a.name);
            }
        }
        return { vals, names };
    }
    bindParams(params: Param[], vals: V[], names: (string | undefined)[], sc: Scope, what: string) {
        const slot: (V | undefined)[] = new Array(params.length).fill(undefined);
        const given: boolean[] = new Array(params.length).fill(false);
        const vIdx = params.findIndex((p) => p.vararg);
        const varItems: V[] = [];
        let pi = 0;
        for (let i = 0; i < vals.length; i++) {
            if (names[i] !== undefined) continue;
            if (vIdx >= 0 && pi >= vIdx) {
                varItems.push(vals[i]);
                given[vIdx] = true;
            } else if (pi < params.length) {
                slot[pi] = vals[i];
                given[pi++] = true;
            } else throw this.cerr(`Too many arguments for ${what}`);
        }
        for (let i = 0; i < vals.length; i++) {
            const nm = names[i];
            if (nm === undefined) continue;
            const j = params.findIndex((p) => p.name === nm);
            if (j < 0) throw this.cerr(`Cannot find a parameter with this name: ${nm}`);
            if (given[j] && j !== vIdx) throw this.cerr(`An argument is already passed for this parameter: ${nm}`);
            if (j === vIdx) varItems.push(vals[i]);
            else slot[j] = vals[i];
            given[j] = true;
        }
        params.forEach((p, j) => {
            if (p.vararg) {
                sc.vars.set(p.name, new KRef(new KList(varItems), false));
                return;
            }
            let v: V;
            if (given[j]) v = slot[j];
            else if (p.def) v = this.eval(p.def, sc);
            else throw this.cerr(`No value passed for parameter '${p.name}'`);
            if (p.type?.fn?.recv && v instanceof KFun && !v.recv) v = new KFun({ ...v, recv: true });
            sc.vars.set(p.name, new KRef(this.coerce(p.type, v), p.prop !== "val" && true, p.type));
        });
    }
    callDef(def: FunDef, vals: V[], names: (string | undefined)[], self: V, owner?: KClass, closure?: Scope): V {
        if (!def.body) throw this.cerr(`Abstract function '${def.name}' cannot be called`);
        if (++this.depth > 100000) {
            this.depth = 0;
            throw this.exc("StackOverflowError");
        }
        try {
            const sc = mkScope(closure ?? owner?.scope ?? this.globals, { self, selfLabel: owner?.name, cls: owner, fn: FNMARK });
            if (self === undefined) delete sc.self;
            this.bindParams(def.params, vals, names, sc, `fun ${def.name}`);
            const r = this.runBody(def.body, sc);
            return def.ret ? this.coerce(def.ret, r) : r;
        } finally {
            this.depth--;
        }
    }
    runBody(body: N, sc: Scope): V {
        if (body.k === "ret1") {
            try {
                return this.eval(body.e, sc);
            } catch (e) {
                if (e instanceof RetSig && e.label === undefined) return e.value;
                throw e;
            }
        }
        try {
            let last: V = UNIT;
            for (const st of body.stmts as N[]) {
                if (st.k === "ret" && st.label === undefined) return st.e ? this.eval(st.e, sc) : UNIT;
                last = this.execStmt(st, sc);
            }
            void last;
            return UNIT;
        } catch (e) {
            if (e instanceof RetSig && e.label === undefined) return e.value;
            throw e;
        }
    }
    /** Call any function value */
    call(f: V, vals: V[], thisV?: V): V {
        if (!(f instanceof KFun)) {
            if (f instanceof KObj) {
                const m = this.findMethod(f.cls, "invoke", vals);
                if (m) return this.callDef(m.def, vals, [], f, m.owner);
            }
            throw this.cerr(`Expression of type ${this.typeName(f)} cannot be invoked as a function`);
        }
        if (f.native) return f.native(vals, thisV);
        if (f.def) {
            let self: V = f.thisV;
            let args = vals;
            if (f.ext) {
                self = thisV !== undefined ? thisV : vals[0];
                if (thisV === undefined) args = vals.slice(1);
            }
            return this.callDef(f.def, args, [], self, f.cls, f.scope);
        }
        const lam = f.lam!;
        if (++this.depth > 100000) {
            this.depth = 0;
            throw this.exc("StackOverflowError");
        }
        try {
            const sc = mkScope(f.scope!);
            let args = vals;
            let self = thisV ?? f.thisV;
            if (f.recv && self === undefined && vals.length) {
                self = vals[0];
                args = vals.slice(1);
            }
            if (self !== undefined) {
                sc.self = self;
                sc.selfLabel = undefined;
            }
            const ps = lam.params as { name?: string; pat?: string[] }[] | undefined;
            if (!ps) {
                if (args.length >= 1) sc.vars.set("it", new KRef(args[0], false));
            } else {
                if (ps.length > 1 && args.length === 1 && args[0] instanceof KTuple) args = args[0].items;
                ps.forEach((p, i) => {
                    const v = i < args.length ? args[i] : null;
                    if (p.pat) p.pat.forEach((n, j) => sc.vars.set(n, new KRef(this.component(v, j), false)));
                    else if (p.name !== "_") sc.vars.set(p.name!, new KRef(v, false));
                });
            }
            let last: V = UNIT;
            try {
                for (const st of lam.body.stmts as N[]) last = this.execStmt(st, sc);
            } catch (e) {
                if (e instanceof RetSig && e.label !== undefined) return e.value;
                throw e;
            }
            return last;
        } finally {
            this.depth--;
        }
    }
    component(v: V, i: number): V {
        if (v instanceof KTuple) {
            if (i >= v.items.length) throw this.cerr(`Destructuring declaration initializer of type ${v.kind} must have a 'component${i + 1}()' function`);
            return v.items[i];
        }
        if (v instanceof KList) {
            if (i >= v.items.length) throw this.exc("IndexOutOfBoundsException", `Index ${i} out of bounds for length ${v.items.length}`);
            return v.items[i];
        }
        if (v instanceof KObj) {
            const m = this.findMethod(v.cls, "component" + (i + 1), []);
            if (m) return this.callDef(m.def, [], [], v, m.owner);
            if (v.cls.isData) {
                const keys = [...v.cls.cparams.keys()];
                if (i < keys.length) return this.getField(v, keys[i]);
            }
        }
        throw this.cerr(`Destructuring declaration initializer of type ${this.typeName(v)} must have a 'component${i + 1}()' function`);
    }
    pickDef(cands: FunDef[], vals: V[], names: (string | undefined)[]): FunDef | undefined {
        const ok = cands.filter((d) => this.arityOk(d.params, vals, names));
        if (ok.length <= 1) return ok[0];
        return ok.find((d) => this.typesFit(d.params, vals)) ?? ok[0];
    }
    findExt(recv: V, name: string, vals: V[], names: (string | undefined)[]): FunDef | undefined {
        const l = this.exts.get(name);
        if (!l) return undefined;
        const matches = l.filter((d) => (this.isInstance(recv, { ...d.recv!, nullable: d.recv!.nullable }) || (d.tparams.includes(d.recv!.n) && recv !== null)) && this.arityOk(d.params, vals, names));
        if (!matches.length) return undefined;
        return matches.find((d) => !d.tparams.includes(d.recv!.n) && d.recv!.n !== "Any") ?? matches[0];
    }
    callMember(recv: V, name: string, vals: V[], names: (string | undefined)[], sc: Scope | null, line: number, safe = false): V {
        this.line = line;
        if (recv === null || recv === undefined) {
            if (safe) return null;
            if (name === "toString") return "null";
            if (name === "equals") return vals[0] === null;
            if (name === "hashCode") return 0;
            const ext = this.findExt(recv, name, vals, names);
            if (ext) return this.callDef(ext, vals, names, recv);
            if (name === "isNullOrEmpty") return true;
            if (name === "orEmpty") return new KList([]);
            if (name === "isNullOrBlank") return true;
            throw this.cerr(`Only safe (?.) or non-null asserted (!!.) calls are allowed on a nullable receiver`, line);
        }
        if (recv instanceof KObj) {
            const m = this.findMethod(recv.cls, name, vals, names);
            if (m) {
                if (m.def.mods.includes("private") && !this.canSee(sc, m.owner)) throw this.cerr(`Cannot access '${name}': it is private in '${m.owner.name}'`, line);
                return this.callDef(m.def, vals, names, recv, m.owner);
            }
            const fv = this.objProp(recv, name, sc);
            if (fv !== NF && (fv instanceof KFun || fv instanceof KObj)) return this.call(fv, vals);
            const r = this.objBuiltin(recv, name, vals, sc);
            if (r !== NF) return r;
            if (recv.delegates)
                for (const d of recv.delegates) {
                    try {
                        return this.callMember(d, name, vals, names, sc, line);
                    } catch (e) {
                        if (!(e instanceof KError && e.message.startsWith("Unresolved reference"))) throw e;
                    }
                }
            const ext = this.findExt(recv, name, vals, names);
            if (ext) return this.callDef(ext, vals, names, recv);
            const a = nativeCall(this, recv, name, vals, names, sc);
            if (a !== NF) return a;
            const lv = sc ? this.lookup(sc, name) : undefined;
            if (lv && lv.v instanceof KFun) return this.call(lv.v, vals, recv);
            throw this.cerr(`Unresolved reference: ${name}`, line);
        }
        if (recv instanceof KClassRef) return this.callStatic(recv.cls, name, vals, names, sc, line);
        if (recv instanceof KNs) {
            const r = nsCall(this, recv, name, vals, names, sc);
            if (r !== NF) return r;
            throw this.cerr(`Unresolved reference: ${name}`, line);
        }
        // builtin members win over extensions
        const r = nativeCall(this, recv, name, vals, names, sc, true);
        if (r !== NF) return r;
        const ext = this.findExt(recv, name, vals, names);
        if (ext) return this.callDef(ext, vals, names, recv);
        if (recv instanceof KFun && (name === "invoke")) return this.call(recv, vals);
        const r2 = nativeCall(this, recv, name, vals, names, sc, false);
        if (r2 !== NF) return r2;
        const pv = nativeProp(this, recv, name);
        if (pv instanceof KFun) return this.call(pv, vals);
        const lv = sc ? this.lookup(sc, name) : undefined;
        if (lv && lv.v instanceof KFun) return this.call(lv.v, vals, recv);
        throw this.cerr(`Unresolved reference: ${name}`, line);
    }
    objBuiltin(o: KObj, name: string, vals: V[], sc: Scope | null): V | typeof NF {
        switch (name) {
            case "toString":
                return vals.length === 0 ? this.objStr(o) : NF;
            case "equals":
                return vals.length === 1 ? this.eq(o, vals[0]) : NF;
            case "hashCode": {
                if (vals.length) return NF;
                const k = this.keyOf(o);
                let h = 0;
                for (let i = 0; i < k.length; i++) h = (Math.imul(h, 31) + k.charCodeAt(i)) | 0;
                return h;
            }
            case "copy": {
                if (!o.cls.isData) return NF;
                const n = new KObj(o.cls, this.nextId++);
                for (const [k, v] of o.f) n.f.set(k, v);
                return this.copyWith(o, n, vals, sc);
            }
            case "name":
                return o.entryName !== undefined && vals.length === 0 ? o.entryName : NF;
            case "ordinal":
                return o.entryName !== undefined ? o.ordinal! : NF;
            case "compareTo":
                return o.entryName !== undefined ? (o.ordinal ?? 0) - ((vals[0] as KObj).ordinal ?? 0) : NF;
            case "printStackTrace":
                if (this.isSub(o.cls, "Throwable")) {
                    this.print(this.str(o) + "\n");
                    return UNIT;
                }
                return NF;
            case "getMessage":
                return this.isSub(o.cls, "Throwable") ? this.getField(o, "message") : NF;
        }
        if (/^component\d+$/.test(name) && o.cls.isData) return this.component(o, Number(name.slice(9)) - 1);
        return NF;
    }
    copyWith(o: KObj, n: KObj, vals: V[], sc: Scope | null): V {
        // copy(a = 1, b = 2): named args arrive through copyNames set by the caller
        const names = this.copyNames;
        const keys = [...o.cls.cparams.keys()];
        vals.forEach((v, i) => {
            const k = names[i] ?? keys[i];
            if (!keys.includes(k)) throw this.cerr(`Cannot find a parameter with this name: ${k}`);
            n.f.set(k, this.coerce(o.cls.cparams.get(k)!.type, v));
        });
        void sc;
        return n;
    }
    copyNames: (string | undefined)[] = [];

    // ---------- statements ----------
    execBlock(b: N, sc: Scope, fresh = true): V {
        const s = fresh ? mkScope(sc) : sc;
        let last: V = UNIT;
        for (const st of b.stmts as N[]) last = this.execStmt(st, s);
        return last;
    }
    execBody(n: N, sc: Scope): V {
        return n.k === "block" ? this.execBlock(n, sc) : this.execStmt(n, mkScope(sc));
    }
    declareProp(m: Extract<Member, { k: "prop" }>, sc: Scope) {
        if (m.delegate) {
            sc.vars.set(m.name, new KRef(this.eval(m.delegate, sc), false));
            return;
        }
        if (m.pat) {
            const v = this.eval(m.init!, sc);
            m.pat.forEach((n, i) => {
                if (n !== "_") sc.vars.set(n, new KRef(this.component(v, i), m.mutable));
            });
            return;
        }
        if (!m.init) {
            if (m.mods.includes("lateinit")) sc.vars.set(m.name, new KRef(UNINIT as any, true, m.type));
            else sc.vars.set(m.name, new KRef(undefined, m.mutable, m.type));
            return;
        }
        this.line = m.line;
        const v = this.eval(m.init, sc);
        sc.vars.set(m.name, new KRef(this.coerce(m.type, v), m.mutable, m.type));
    }
    execStmt(st: N, sc: Scope): V {
        this.tick();
        switch (st.k) {
            case "val":
                this.declareProp(st.m, sc);
                return UNIT;
            case "fundecl": {
                const d: FunDef = st.def;
                if (d.recv) {
                    const l = this.exts.get(d.name) ?? [];
                    l.push(d);
                    this.exts.set(d.name, l);
                } else sc.vars.set(d.name, new KRef(new KFun({ def: d, scope: sc, name: d.name }), false));
                return UNIT;
            }
            case "classdecl": {
                this.declareClass(st.def, sc, null);
                for (const l of this.unlinked) this.link(l);
                this.unlinked = [];
                return UNIT;
            }
            case "for":
                return this.execFor(st, sc);
            case "while": {
                const label = st.label;
                while (this.truthy(this.eval(st.cond, sc))) {
                    this.tick();
                    try {
                        this.execBody(st.body, sc);
                    } catch (e) {
                        if (e instanceof BreakSig && (!e.label || e.label === label)) break;
                        if (e instanceof ContSig && (!e.label || e.label === label)) continue;
                        throw e;
                    }
                }
                return UNIT;
            }
            case "dowhile": {
                const label = st.label;
                do {
                    this.tick();
                    try {
                        this.execBody(st.body, sc);
                    } catch (e) {
                        if (e instanceof BreakSig && (!e.label || e.label === label)) break;
                        if (e instanceof ContSig && (!e.label || e.label === label)) continue;
                        throw e;
                    }
                } while (this.truthy(this.eval(st.cond, sc)));
                return UNIT;
            }
        }
        return this.eval(st, sc);
    }
    execFor(st: N, sc: Scope): V {
        const label = st.label;
        const it = this.eval(st.iter, sc);
        const vars: string[] = st.vars;
        for (const x of iterOf(this, it)) {
            this.tick();
            const s = mkScope(sc);
            if (st.destruct) vars.forEach((n, i) => n !== "_" && s.vars.set(n, new KRef(this.component(x, i), false)));
            else s.vars.set(vars[0], new KRef(x, false));
            try {
                this.execBody(st.body, s);
            } catch (e) {
                if (e instanceof BreakSig && (!e.label || e.label === label)) break;
                if (e instanceof ContSig && (!e.label || e.label === label)) continue;
                throw e;
            }
        }
        return UNIT;
    }

    // ---------- expressions ----------
    findImplicit(sc: Scope, name: string): V | typeof NF {
        for (let s: Scope | null = sc; s; s = s.parent) {
            if (s.self === undefined) continue;
            const self = s.self;
            if (self instanceof KObj) {
                const r = this.objProp(self, name, sc);
                if (r !== NF) return r;
                const comp = this.companionOf(self.cls);
                if (comp) {
                    const r2 = this.objProp(comp, name, sc);
                    if (r2 !== NF) return r2;
                }
                if (self.cls.outer?.companion) {
                    const r3 = this.objProp(this.ensureObject(self.cls.outer.companion), name, sc);
                    if (r3 !== NF) return r3;
                }
            } else {
                const r = nativeProp(this, self, name);
                if (r !== NF) return r;
            }
        }
        // companion of the class we are inside (for lambdas and nested helpers)
        const cc = this.curClass(sc);
        if (cc) {
            const comp = this.companionOf(cc);
            if (comp) {
                const r2 = this.objProp(comp, name, sc);
                if (r2 !== NF) return r2;
            }
        }
        return NF;
    }
    idValue(name: string, sc: Scope, line: number): V {
        const ref = this.lookup(sc, name);
        if (ref) {
            const v = ref.v;
            if (v instanceof LazyV) return this.force(v);
            if ((v as any) === UNINIT) throw this.exc("UninitializedPropertyAccessException", `lateinit property ${name} has not been initialized`);
            return v;
        }
        if (name === "field") {
            for (let s: Scope | null = sc; s; s = s.parent) if (s.field) return s.field.obj.f.get(s.field.name) ?? null;
        }
        const im = this.findImplicit(sc, name);
        if (im !== NF) return im;
        const cls = this.classes.get(name);
        if (cls) return cls.def.kind === "object" ? this.ensureObject(cls) : new KClassRef(cls);
        if (name === "entries" || name === "values") {
            const en = this.enclosingEnum(sc);
            if (en) return this.staticMember(en, "entries", sc);
        }
        const ns = globalNs(this, name);
        if (ns !== undefined) return ns;
        throw this.cerr(`Unresolved reference: ${name}`, line);
    }
    evalCall(n: N, sc: Scope): V {
        const fn: N = n.fn;
        this.line = n.line;
        const callee = fn.k === "paren" ? fn.e : fn;
        if (callee.k === "mem") return this.callOnMember(n, callee, sc);
        if (callee.k === "id") return this.callOnId(n, callee, sc);
        // calling the result of an expression: f(1)(2), (fn)(x)
        const f = this.eval(callee, sc);
        const { vals } = this.evalArgs(n.args, sc);
        return this.call(f, vals);
    }
    callOnMember(n: N, callee: N, sc: Scope): V {
        const line = n.line;
        {
            // super.method(...)
            if (callee.obj.k === "super") {
                const { vals, names } = this.evalArgs(n.args, sc);
                const cls = this.curClass(sc);
                const self = this.selfOf(sc);
                if (cls && self instanceof KObj) {
                    const parents = [cls.sup, ...cls.ifaces].filter(Boolean) as KClass[];
                    for (const p of parents) {
                        const m = this.findMethod(p, callee.name, vals, names);
                        if (m) return this.callDef(m.def, vals, names, self, m.owner);
                    }
                    const r = this.objBuiltin(self, callee.name, vals, sc);
                    if (r !== NF) {
                        if (callee.name === "toString" || callee.name === "equals") {
                            if (callee.name === "toString") return this.defaultStr(self);
                            return self === vals[0];
                        }
                        return r;
                    }
                }
                throw this.cerr(`Unresolved reference: ${callee.name}`, line);
            }
            const recv = this.eval(callee.obj, sc);
            if ((recv === null || recv === undefined) && callee.safe) return null;
            const { vals, names } = this.evalArgs(n.args, sc);
            if (callee.name === "copy" && recv instanceof KObj) this.copyNames = names;
            // calling a function-typed variable with a receiver: block(x) style
            return this.callMember(recv, callee.name, vals, names, sc, line, callee.safe);
        }
    }
    callOnId(n: N, callee: N, sc: Scope): V {
        const line = n.line;
        {
            const name = callee.name;
            const { vals, names } = this.evalArgs(n.args, sc);
            this.line = line;
            const ref = this.lookup(sc, name);
            if (ref) {
                const v = ref.v instanceof LazyV ? this.force(ref.v) : ref.v;
                if (v instanceof KFun || v instanceof KObj) return this.call(v, vals);
                if (!(v instanceof KClassRef)) throw this.cerr(`Expression '${name}' of type ${this.typeName(v)} cannot be invoked as a function`, line);
            }
            for (let s: Scope | null = sc; s; s = s.parent) {
                if (s.self === undefined) continue;
                const self = s.self;
                if (self instanceof KObj) {
                    const m = this.findMethod(self.cls, name, vals, names);
                    if (m) return this.callDef(m.def, vals, names, self, m.owner);
                    const comp = this.companionOf(self.cls) ?? (self.cls.outer?.companion ? this.ensureObject(self.cls.outer.companion) : undefined);
                    if (comp) {
                        const m2 = this.findMethod(comp.cls, name, vals, names);
                        if (m2) return this.callDef(m2.def, vals, names, comp, m2.owner);
                    }
                    const fv = this.objProp(self, name, sc);
                    if (fv instanceof KFun) return this.call(fv, vals);
                    const b = this.objBuiltin(self, name, vals, sc);
                    if (b !== NF && name !== "toString" && name !== "equals" && name !== "hashCode") return b;
                } else {
                    const r = nativeCall(this, self, name, vals, names, sc, true);
                    if (r !== NF) return r;
                }
            }
            const cc = this.curClass(sc);
            if (cc) {
                const comp = this.companionOf(cc);
                if (comp) {
                    const m2 = this.findMethod(comp.cls, name, vals, names);
                    if (m2) return this.callDef(m2.def, vals, names, comp, m2.owner);
                }
            }
            const defs = this.funs.get(name);
            if (defs) {
                const d = this.pickDef(defs, vals, names);
                if (d) return this.callDef(d, vals, names, undefined, undefined, this.globals);
                this.bindParams(defs[0].params, vals, names, mkScope(this.globals), `fun ${name}`);
            }
            const cls = this.classes.get(name);
            if (cls) {
                if (cls.def.kind === "object") return this.call(this.ensureObject(cls), vals);
                return this.instantiate(cls, vals, names, line);
            }
            // extension function called on implicit this
            const selfV = this.selfOf(sc);
            if (selfV !== undefined) {
                const ext = this.findExt(selfV, name, vals, names);
                if (ext) return this.callDef(ext, vals, names, selfV);
            }
            if (name === "values" || name === "valueOf") {
                const en = this.enclosingEnum(sc);
                if (en) return this.callStatic(en, name, vals, names, sc, line);
            }
            const g = globalCall(this, name, vals, names, n, sc);
            if (g !== NF) return g;
            // scope-function style lookups on implicit this
            if (selfV !== undefined) {
                const r = nativeCall(this, selfV, name, vals, names, sc, false);
                if (r !== NF) return r;
            }
            throw this.cerr(`Unresolved reference: ${name}`, line);
        }
    }
    enclosingEnum(sc: Scope): KClass | undefined {
        const cc = this.curClass(sc);
        return cc ? this.linear(cc).find((c) => c.def.kind === "enum") : undefined;
    }
    defaultStr(o: KObj): string {
        if (this.isSub(o.cls, "Throwable")) {
            const msg = o.f.get("message");
            return this.qualName(o.cls) + (msg === null || msg === undefined ? "" : ": " + this.str(msg));
        }
        if (o.entryName !== undefined) return o.entryName;
        if (o.cls.isData) return `${o.cls.name}(${[...o.cls.cparams.keys()].map((k) => `${k}=${this.str(this.getField(o, k))}`).join(", ")})`;
        return `${o.cls.name}@${((o.id * 2654435761) % 268435456).toString(16)}`;
    }
    assignTo(target: N, v: V, sc: Scope) {
        if (target.k === "id") {
            const ref = this.lookup(sc, target.name);
            if (ref) {
                if (!ref.mutable) throw this.cerr("Val cannot be reassigned", target.line);
                ref.v = this.coerce(ref.ty, v);
                return;
            }
            if (target.name === "field") {
                for (let s: Scope | null = sc; s; s = s.parent)
                    if (s.field) {
                        s.field.obj.f.set(s.field.name, v);
                        return;
                    }
            }
            for (let s: Scope | null = sc; s; s = s.parent) {
                if (s.self instanceof KObj) {
                    const o = s.self;
                    const has = this.lookupProp(o.cls, target.name) || o.f.has(target.name) || [...this.linear(o.cls)].some((c) => c.cparams.has(target.name));
                    if (has) {
                        this.setMember(o, target.name, v, sc);
                        return;
                    }
                    const comp = this.companionOf(o.cls);
                    if (comp && (this.lookupProp(comp.cls, target.name) || comp.f.has(target.name))) {
                        this.setMember(comp, target.name, v, sc);
                        return;
                    }
                }
            }
            const cc = this.curClass(sc);
            const comp = cc ? this.companionOf(cc) : undefined;
            if (comp && (this.lookupProp(comp.cls, target.name) || comp.f.has(target.name))) {
                this.setMember(comp, target.name, v, sc);
                return;
            }
            throw this.cerr(`Unresolved reference: ${target.name}`, target.line);
        }
        if (target.k === "mem") {
            const o = this.eval(target.obj, sc);
            if ((o === null || o === undefined) && target.safe) return;
            if (o instanceof KClassRef) {
                const comp = this.companionOf(o.cls);
                if (comp) return this.setMember(comp, target.name, v, sc);
            }
            return this.setMember(o, target.name, v, sc);
        }
        if (target.k === "idx") {
            const o = this.eval(target.obj, sc);
            const idx = target.args.map((a: N) => this.eval(a, sc));
            this.setIndex(o, idx, v, target.line);
            return;
        }
        throw this.cerr("The left side of an assignment must be a variable", target.line);
    }
    setIndex(o: V, idx: V[], v: V, line: number) {
        if (o instanceof KList) {
            if (!o.mutable && !o.arr) throw this.cerr("No set method providing array access", line);
            const i = Number(idx[0]);
            if (i < 0 || i >= o.items.length) throw this.exc("IndexOutOfBoundsException", `Index ${i} out of bounds for length ${o.items.length}`);
            o.items[i] = v;
            return;
        }
        if (o instanceof KMap) {
            if (!o.mutable) throw this.cerr("No set method providing array access", line);
            o.m.set(this.keyOf(idx[0]), [idx[0], v]);
            return;
        }
        if (o instanceof KObj) {
            const m = this.findMethod(o.cls, "set", [...idx, v]);
            if (m) {
                this.callDef(m.def, [...idx, v], [], o, m.owner);
                return;
            }
        }
        throw this.cerr("No set method providing array access", line);
    }
    getIndex(o: V, idx: V[], line: number): V {
        if (o === null || o === undefined) throw this.cerr("Only safe (?.) or non-null asserted (!!.) calls are allowed on a nullable receiver", line);
        if (o instanceof KObj) {
            const m = this.findMethod(o.cls, "get", idx);
            if (m) return this.callDef(m.def, idx, [], o, m.owner);
            throw this.cerr("No get method providing array access", line);
        }
        return this.callMember(o, "get", idx, [], null, line);
    }
    arith(op: string, a: V, b: V, line: number): V {
        if (typeof a === "number" && typeof b === "number") {
            switch (op) {
                case "+":
                    return (a + b) | 0;
                case "-":
                    return (a - b) | 0;
                case "*":
                    return Math.imul(a, b);
                case "/":
                    if (b === 0) throw this.exc("ArithmeticException", "/ by zero");
                    return Math.trunc(a / b) | 0;
                case "%":
                    if (b === 0) throw this.exc("ArithmeticException", "/ by zero");
                    return a % b | 0;
            }
        }
        if (op === "+" && typeof a === "string") return a + this.str(b);
        if (a instanceof KD || b instanceof KD) {
            if ((a instanceof KD || typeof a === "number" || typeof a === "bigint") && (b instanceof KD || typeof b === "number" || typeof b === "bigint")) {
                const x = a instanceof KD ? a.v : Number(a);
                const y = b instanceof KD ? b.v : Number(b);
                switch (op) {
                    case "+":
                        return new KD(x + y);
                    case "-":
                        return new KD(x - y);
                    case "*":
                        return new KD(x * y);
                    case "/":
                        return new KD(x / y);
                    case "%":
                        return new KD(x % y);
                }
            }
        }
        if ((typeof a === "bigint" || typeof a === "number") && (typeof b === "bigint" || typeof b === "number")) {
            const x = BigInt(a);
            const y = BigInt(b);
            switch (op) {
                case "+":
                    return BigInt.asIntN(64, x + y);
                case "-":
                    return BigInt.asIntN(64, x - y);
                case "*":
                    return BigInt.asIntN(64, x * y);
                case "/":
                    if (y === BigInt(0)) throw this.exc("ArithmeticException", "/ by zero");
                    return BigInt.asIntN(64, x / y);
                case "%":
                    if (y === BigInt(0)) throw this.exc("ArithmeticException", "/ by zero");
                    return x % y;
            }
        }
        if (a instanceof KC) {
            if (op === "+" && typeof b === "number") return new KC(a.c + b);
            if (op === "-" && typeof b === "number") return new KC(a.c - b);
            if (op === "-" && b instanceof KC) return a.c - b.c;
        }
        if (a instanceof KObj) {
            const nm = ({ "+": "plus", "-": "minus", "*": "times", "/": "div", "%": "rem" } as Record<string, string>)[op];
            const m = this.findMethod(a.cls, nm, [b]);
            if (m) return this.callDef(m.def, [b], [], a, m.owner);
            const ext = this.findExt(a, nm, [b], []);
            if (ext) return this.callDef(ext, [b], [], a);
        }
        if (op === "+" && (a instanceof KList || a instanceof KSet || a instanceof KMap)) return this.callMember(a, "plus", [b], [], null, line);
        if (op === "-" && (a instanceof KList || a instanceof KSet || a instanceof KMap)) return this.callMember(a, "minus", [b], [], null, line);
        const ext = this.findExt(a, ({ "+": "plus", "-": "minus", "*": "times", "/": "div", "%": "rem" } as Record<string, string>)[op], [b], []);
        if (ext) return this.callDef(ext, [b], [], a);
        throw this.cerr(`None of the following candidates is applicable: operator '${op}' cannot be applied to ${this.typeName(a)} and ${this.typeName(b)}`, line);
    }
    binary(op: string, a: V, b: V, line: number): V {
        switch (op) {
            case "==":
                return this.eq(a, b);
            case "!=":
                return !this.eq(a, b);
            case "===":
                return a === b || (a instanceof KD && b instanceof KD && a.v === b.v) || (typeof a !== "object" && a === b);
            case "!==":
                return !(a === b);
            case "<":
            case ">":
            case "<=":
            case ">=": {
                if (a === null || b === null || a === undefined || b === undefined) throw this.cerr("Operator call corresponds to a dot-qualified call which is not allowed on a nullable receiver", line);
                if (typeof a === "string" !== (typeof b === "string")) throw this.cerr(`Type mismatch: inferred type is ${this.typeName(b)} but ${this.typeName(a)} was expected`, line);
                const c = this.cmp(a, b);
                return op === "<" ? c < 0 : op === ">" ? c > 0 : op === "<=" ? c <= 0 : c >= 0;
            }
            case "..":
            case "..<": {
                if (a instanceof KC && b instanceof KC) return new KRange(a, b, 1, op === "..<");
                if (typeof a === "bigint" || typeof b === "bigint") return new KRange(BigInt(a as any), BigInt(b as any), 1, op === "..<");
                if ((a instanceof KD) || (b instanceof KD)) throw this.cerr("Ranges of Double are not supported here. Use Int ranges.", line);
                if (a instanceof KObj) return this.callMember(a, "rangeTo", [b], [], null, line);
                if (typeof a !== "number" || typeof b !== "number") throw this.cerr(`Type mismatch: cannot make a range from ${this.typeName(a)} and ${this.typeName(b)}`, line);
                return new KRange(a, b, 1, op === "..<");
            }
            default:
                return this.arith(op, a, b, line);
        }
    }
    infix(name: string, a: V, b: V, line: number, sc: Scope): V {
        this.line = line;
        if (a instanceof KObj) {
            const m = this.findMethod(a.cls, name, [b]);
            if (m) return this.callDef(m.def, [b], [], a, m.owner);
        }
        return this.callMember(a, name, [b], [], sc, line);
    }
    contains(r: V, x: V, line: number): boolean {
        if (r instanceof KRange) {
            if (x instanceof KC || typeof x === "number" || typeof x === "bigint") {
                const v = x instanceof KC ? x.c : Number(x);
                const s = r.start instanceof KC ? r.start.c : Number(r.start);
                const e = r.end instanceof KC ? r.end.c : Number(r.end);
                if (r.step > 0) return v >= s && (r.excl ? v < e : v <= e) && (v - s) % r.step === 0;
                return v <= s && v >= e && (s - v) % -r.step === 0;
            }
            if (x instanceof KD) return x.v >= Number(r.start) && x.v <= Number(r.end);
            return false;
        }
        return this.callMember(r, "contains", [x], [], null, line) === true;
    }
    eval(n: N, sc: Scope): V {
        this.tick();
        switch (n.k) {
            case "num":
                return n.kind === "dbl" ? new KD(n.v) : n.kind === "long" ? BigInt(n.v) : n.v;
            case "str":
                return this.evStr(n, sc);
            case "chr":
                return new KC(n.v.charCodeAt(0));
            case "bool":
                return n.v;
            case "null":
                return null;
            case "paren":
                return this.eval(n.e, sc);
            case "id":
                return this.idValue(n.name, sc, n.line);
            case "this":
                return this.evThis(n, sc);
            case "block":
                return this.execBlock(n, sc);
            case "call":
                return this.evalCall(n, sc);
            case "mem":
                return this.evMem(n, sc);
            case "idx":
                return this.getIndex(this.eval(n.obj, sc), this.evList(n.args, sc), n.line);
            case "un":
                return this.evUn(n, sc);
            case "bin":
                return this.binary(n.op, this.eval(n.l, sc), this.eval(n.r, sc), n.line);
            case "and":
                return this.truthy(this.eval(n.l, sc)) && this.truthy(this.eval(n.r, sc));
            case "or":
                return this.truthy(this.eval(n.l, sc)) || this.truthy(this.eval(n.r, sc));
            case "elvis":
                return this.evElvis(n, sc);
            case "infix":
                return this.infix(n.name, this.eval(n.l, sc), this.eval(n.r, sc), n.line, sc);
            case "in":
                return this.contains(this.eval(n.r, sc), this.eval(n.e, sc), n.line) !== n.neg;
            case "is":
                return this.isInstance(this.eval(n.e, sc), n.type) !== n.neg;
            case "as":
                return this.evAs(n, sc);
            case "nn":
                return this.evNn(n, sc);
            case "assign":
                return this.evalAssign(n, sc);
            case "incdec":
                return this.evIncDec(n, sc);
            case "if":
                return this.truthy(this.eval(n.cond, sc)) ? this.execBody(n.then, sc) : n.else ? this.execBody(n.else, sc) : UNIT;
            case "when":
                return this.evalWhen(n, sc);
            case "try":
                return this.evalTry(n, sc);
            case "throw":
                return this.evThrow(n, sc);
            case "ret":
                throw new RetSig(n.e ? this.eval(n.e, sc) : UNIT, n.label);
            case "brk":
                throw new BreakSig(n.label);
            case "cont":
                throw new ContSig(n.label);
            case "lambda":
                return new KFun({ lam: n, scope: sc });
            case "objlit":
                return this.evObjLit(n, sc);
            case "fnref":
                return this.evalFnRef(n, sc);
            case "classref":
                return this.evClassRef(n, sc);
            case "ret1":
                return this.eval(n.e, sc);
            case "val":
            case "fundecl":
            case "classdecl":
            case "for":
            case "while":
            case "dowhile":
                return this.execStmt(n, sc);
        }
        throw this.cerr(`Unsupported syntax: ${n.k}`, n.line);
    }
    evList(args: N[], sc: Scope): V[] {
        return args.map((a) => this.eval(a, sc));
    }
    evStr(n: N, sc: Scope): V {
        let s = "";
        for (const p of n.parts) s += typeof p === "string" ? p : this.str(this.eval(p, sc));
        return s;
    }
    evThis(n: N, sc: Scope): V {
        const s = this.selfOf(sc, n.label);
        if (s === undefined) throw this.cerr("'this' is not defined in this context", n.line);
        return s;
    }
    evMem(n: N, sc: Scope): V {
        const o = this.eval(n.obj, sc);
        if ((o === null || o === undefined) && n.safe) return null;
        this.line = n.line;
        return this.getMember(o, n.name, sc, n.safe);
    }
    evUn(n: N, sc: Scope): V {
        const v = this.eval(n.e, sc);
        if (n.op === "!") return !this.truthy(v);
        if (n.op === "-") {
            if (typeof v === "number") return -v | 0;
            if (typeof v === "bigint") return -v;
            if (v instanceof KD) return new KD(-v.v);
            if (v instanceof KObj) {
                const m = this.findMethod(v.cls, "unaryMinus", []);
                if (m) return this.callDef(m.def, [], [], v, m.owner);
            }
            throw this.cerr(`Unary operator '-' cannot be applied to ${this.typeName(v)}`, n.line);
        }
        return v;
    }
    evElvis(n: N, sc: Scope): V {
        const a = this.eval(n.l, sc);
        return a === null || a === undefined ? this.eval(n.r, sc) : a;
    }
    evAs(n: N, sc: Scope): V {
        const v = this.eval(n.e, sc);
        if (this.isInstance(v, n.type)) return v;
        if (n.safe) return null;
        if (v === null || v === undefined) throw this.exc("NullPointerException", `null cannot be cast to non-null type ${n.type.n}`);
        throw this.exc("ClassCastException", `class ${this.javaName(v)} cannot be cast to class ${this.javaNameOfType(n.type.n)}`);
    }
    evNn(n: N, sc: Scope): V {
        const v = this.eval(n.e, sc);
        if (v === null || v === undefined) throw this.exc("NullPointerException");
        return v;
    }
    evIncDec(n: N, sc: Scope): V {
        const cur = this.eval(n.target, sc);
        const next = this.arith(n.op === "++" ? "+" : "-", cur, 1, n.line);
        this.assignTo(n.target, cur instanceof KC ? new KC(cur.c + (n.op === "++" ? 1 : -1)) : next, sc);
        return n.prefix ? next : cur;
    }
    evThrow(n: N, sc: Scope): V {
        const v = this.eval(n.e, sc);
        if (!(v instanceof KObj) || !this.isSub(v.cls, "Throwable")) throw this.cerr("Type mismatch: inferred type is not Throwable", n.line);
        throw new Thrown(v, n.line);
    }
    evObjLit(n: N, sc: Scope): V {
        const def: ClassDef = n.def;
        let cls: KClass | undefined = def.anon ? (n as any).cls : undefined;
        if (!cls || cls.scope !== sc) {
            cls = this.declareClass(def, sc, null);
            for (const l of this.unlinked) this.link(l);
            this.unlinked = [];
            cls.name = "";
            (n as any).cls = cls;
        }
        const o = new KObj(cls, this.nextId++);
        this.constructInto(cls, o, [], []);
        return o;
    }
    evClassRef(n: N, sc: Scope): V {
        const v = this.eval(n.e, sc);
        return new KNs(v instanceof KObj ? v.cls.name : v instanceof KClassRef ? v.cls.name : this.typeName(v));
    }
    javaName(v: V): string {
        const t = this.typeName(v);
        return ({ String: "java.lang.String", Int: "java.lang.Integer", Double: "java.lang.Double", Boolean: "java.lang.Boolean" } as Record<string, string>)[t] ?? t;
    }
    javaNameOfType(t: string) {
        return ({ String: "java.lang.String", Int: "java.lang.Integer", Double: "java.lang.Double", Boolean: "java.lang.Boolean" } as Record<string, string>)[t] ?? t;
    }
    evalFnRef(n: N, sc: Scope): V {
        const name: string = n.name;
        if (!n.recv) {
            return new KFun({
                name,
                native: (args) => {
                    const ref = this.lookup(sc, name);
                    if (ref && ref.v instanceof KFun) return this.call(ref.v, args);
                    const defs = this.funs.get(name);
                    if (defs) {
                        const d = this.pickDef(defs, args, []);
                        if (d) return this.callDef(d, args, [], undefined, undefined, this.globals);
                    }
                    const cls = this.classes.get(name);
                    if (cls) return this.instantiate(cls, args, [], n.line);
                    const g = globalCall(this, name, args, [], n, sc);
                    if (g !== NF) return g;
                    throw this.cerr(`Unresolved reference: ${name}`, n.line);
                },
            });
        }
        const recvNode: N = n.recv;
        // Type::member
        if (recvNode.k === "id" && !this.lookup(sc, recvNode.name) && (this.classes.has(recvNode.name) || /^[A-Z]/.test(recvNode.name))) {
            const tn = recvNode.name;
            return new KFun({
                name,
                native: (args) => {
                    const cls = this.classes.get(tn);
                    if (name === "new" || (cls && name === tn)) return this.instantiate(cls!, args, [], n.line);
                    if (args.length === 0) {
                        const comp = cls ? this.companionOf(cls) : undefined;
                        if (comp) return this.callMember(comp, name, [], [], sc, n.line);
                        throw this.cerr(`Unresolved reference: ${name}`, n.line);
                    }
                    const [first, ...rest] = args;
                    if (cls && cls.def.kind !== "object") {
                        const comp = this.companionOf(cls);
                        if (comp && this.findMethod(comp.cls, name, args)) return this.callMember(comp, name, args, [], sc, n.line);
                    }
                    if (cls && !(first instanceof KObj)) return this.callMember(this.companionOf(cls)!, name, args, [], sc, n.line);
                    if (rest.length === 0 && first instanceof KObj) {
                        const p = this.objProp(first, name, sc);
                        if (p !== NF && !this.hasMethodNamed(first.cls, name)) return p;
                    }
                    if (rest.length === 0 && !(first instanceof KObj)) {
                        const p = nativeProp(this, first, name);
                        if (p !== NF) return p;
                    }
                    return this.callMember(first, name, rest, [], sc, n.line);
                },
            });
        }
        const recv = this.eval(recvNode, sc);
        return new KFun({
            name,
            native: (args) => {
                if (recv instanceof KObj) {
                    const p = this.findMethod(recv.cls, name, args);
                    if (!p && args.length === 0) {
                        const v = this.objProp(recv, name, sc);
                        if (v !== NF) return v;
                    }
                }
                return this.callMember(recv, name, args, [], sc, n.line);
            },
        });
    }
    evalAssign(n: N, sc: Scope): V {
        const t: N = n.target;
        if (n.op === "=") {
            const v = this.eval(n.value, sc);
            this.assignTo(t, v, sc);
            return UNIT;
        }
        const cur = this.eval(t, sc);
        const rhs = this.eval(n.value, sc);
        const op = n.op[0];
        if ((cur instanceof KList && cur.mutable) || (cur instanceof KSet && cur.mutable) || (cur instanceof KMap && cur.mutable)) {
            if (op === "+") {
                this.callMember(cur, rhs instanceof KList || rhs instanceof KSet || rhs instanceof KMap || (cur instanceof KMap && rhs instanceof KTuple) ? "addAll" : "add", [rhs], [], sc, n.line);
                return UNIT;
            }
            if (op === "-") {
                this.callMember(cur, "remove", [rhs], [], sc, n.line);
                return UNIT;
            }
        }
        if (cur instanceof KObj) {
            const nm = ({ "+": "plusAssign", "-": "minusAssign" } as Record<string, string>)[op];
            const m = nm ? this.findMethod(cur.cls, nm, [rhs]) : undefined;
            if (m) {
                this.callDef(m.def, [rhs], [], cur, m.owner);
                return UNIT;
            }
        }
        this.assignTo(t, this.arith(op, cur, rhs, n.line), sc);
        return UNIT;
    }
    evalWhen(n: N, sc: Scope): V {
        const s = mkScope(sc);
        let subj: V = undefined;
        const has = !!n.subj;
        if (has) {
            subj = this.eval(n.subj, sc);
            if (n.bind) s.vars.set(n.bind, new KRef(subj, false));
        }
        for (const br of n.br as N[]) {
            if (br.isElse) return this.execBody(br.body, s);
            for (const c of br.conds as N[]) {
                let hit: boolean;
                if (c.k === "cexpr") {
                    const v = this.eval(c.e, s);
                    hit = has ? this.eq(subj, v) || (v instanceof KRange && false) : this.truthy(v);
                } else if (c.k === "cin") hit = this.contains(this.eval(c.e, s), subj, c.line) !== c.neg;
                else hit = this.isInstance(subj, c.type) !== c.neg;
                if (hit) return this.execBody(br.body, s);
            }
        }
        return UNIT;
    }
    evalTry(n: N, sc: Scope): V {
        try {
            try {
                return this.execBlock(n.body, sc);
            } catch (e) {
                let thrown: Thrown | null = null;
                if (e instanceof Thrown) thrown = e;
                else if (e instanceof RangeError) thrown = this.exc("StackOverflowError");
                if (!thrown) throw e;
                for (const c of n.catches as { name: string; type: TypeRef; body: N }[]) {
                    if (this.isInstance(thrown.obj, { ...c.type, nullable: false })) {
                        const s = mkScope(sc);
                        s.vars.set(c.name, new KRef(thrown.obj, false));
                        return this.execBlock(c.body, s);
                    }
                }
                throw thrown;
            }
        } finally {
            if (n.fin) this.execBlock(n.fin, sc);
        }
    }

    // ---------- coroutines (simplified: one after another, ordered by a virtual clock) ----------
    flush() {
        const q = this.scopeQ[this.scopeQ.length - 1];
        if (!q) return;
        while (q.queue.length) {
            const job = q.queue.shift()!;
            if (q.failed) {
                job.cancelled = true;
                job.done = true;
                continue;
            }
            this.runJob(job);
        }
    }
    runJob(job: KJob) {
        if (job.done || !job.run) return;
        job.done = true;
        const q = this.scopeQ[this.scopeQ.length - 1];
        const start = this.clock;
        try {
            job.run();
        } catch (e) {
            if (e instanceof Thrown) {
                job.error = e.obj;
                if (q && !job.isDeferred) q.failed = q.failed ?? e;
            } else throw e;
        }
        job.finish = this.clock;
        if (q) q.maxFinish = Math.max(q.maxFinish, job.finish);
        this.clock = start;
    }
    launch(block: V, deferred: boolean): KJob {
        const job = new KJob();
        job.done = false;
        job.isDeferred = deferred;
        job.run = () => {
            const v = this.call(block, [], undefined);
            job.value = v;
        };
        const q = this.scopeQ[this.scopeQ.length - 1];
        if (!q) throw this.cerr("Unresolved reference: launch. Use it inside runBlocking { }.");
        q.queue.push(job);
        return job;
    }
    join(job: KJob) {
        if (!job.done) {
            this.flush();
            this.runJob(job);
        }
        this.clock = Math.max(this.clock, job.finish);
        if (job.error && !job.isDeferred) {
            /* failure is reported at scope end */
        }
    }
    scoped(block: V, thisV?: V): V {
        this.scopeQ.push({ queue: [], failed: null, maxFinish: this.clock });
        const q = this.scopeQ[this.scopeQ.length - 1];
        let result: V = UNIT;
        let err: unknown = null;
        try {
            result = this.call(block, [], thisV);
        } catch (e) {
            err = e;
        }
        try {
            if (!err) this.flush();
        } finally {
            this.scopeQ.pop();
        }
        this.clock = Math.max(this.clock, q.maxFinish);
        if (err) throw err;
        if (q.failed) throw q.failed;
        return result;
    }
    delay(ms: number) {
        this.flush();
        this.clock += ms;
        const q = this.scopeQ[this.scopeQ.length - 1];
        if (q) q.maxFinish = Math.max(q.maxFinish, this.clock);
    }
    readLine(): string | null {
        if (this.stdinPos >= this.stdin.length) return null;
        return this.stdin[this.stdinPos++];
    }
}
