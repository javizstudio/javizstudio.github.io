/* eslint-disable @typescript-eslint/no-explicit-any */
// Kotlin Quest: the standard library. Methods of String, numbers, collections, sequences, Result and the coroutine helpers.
import { KError } from "../../exposed-quest/kotlin-parse";
import { formatString } from "./format";
import type { Interp } from "./interp";
import type { N } from "./parse";
import { KC, KD, KFun, KJob, KList, KMap, KNs, KObj, KRange, KResult, KSB, KSeq, KSet, KTuple, LazyV, Thrown, UNIT, type Scope, type V } from "./values";

export const NF: unique symbol = Symbol("not found");
type R = V | typeof NF;
type Names = (string | undefined)[];

const dbl = (x: number) => new KD(x);
const num = (v: V): number => (v instanceof KD ? v.v : v instanceof KC ? v.c : Number(v as any));

export function mkSet(I: Interp, items: V[], mutable = false): KSet {
    const s = new KSet(mutable);
    for (const x of items) {
        const k = I.keyOf(x);
        if (!s.m.has(k)) s.m.set(k, x);
    }
    return s;
}
export function mkMap(I: Interp, pairs: [V, V][], mutable = false): KMap {
    const m = new KMap(mutable);
    for (const [k, v] of pairs) m.m.set(I.keyOf(k), [k, v]);
    return m;
}
const pair = (a: V, b: V) => new KTuple([a, b], "Pair");
const entry = (a: V, b: V) => new KTuple([a, b], "Entry");

function* rangeIter(r: KRange): Generator<V> {
    if (r.start instanceof KC) {
        const e = (r.end as KC).c;
        const s = r.start.c;
        if (r.step > 0) for (let i = s; r.excl ? i < e : i <= e; i += r.step) yield new KC(i);
        else for (let i = s; i >= e; i += r.step) yield new KC(i);
    } else if (typeof r.start === "bigint") {
        const e = r.end as bigint;
        const st = BigInt(r.step);
        if (r.step > 0) for (let i = r.start; r.excl ? i < e : i <= e; i += st) yield i;
        else for (let i = r.start; i >= e; i += st) yield i;
    } else {
        const e = r.end as number;
        if (r.step > 0) for (let i = r.start; r.excl ? i < e : i <= e; i += r.step) yield i;
        else for (let i = r.start; i >= e; i += r.step) yield i;
    }
}

export function* iterOf(I: Interp, v: V): Generator<V> {
    if (v instanceof KList) {
        for (let i = 0; i < v.items.length; i++) yield v.items[i];
    } else if (v instanceof KRange) yield* rangeIter(v);
    else if (v instanceof KSet) yield* [...v.m.values()];
    else if (v instanceof KMap) for (const [k, x] of [...v.m.values()]) yield entry(k, x);
    else if (v instanceof KSeq) {
        const it = v.gen();
        for (let r = it.next(); !r.done; r = it.next()) yield r.value;
    } else if (typeof v === "string") for (let i = 0; i < v.length; i++) yield new KC(v.charCodeAt(i));
    else if (v instanceof KObj) {
        const m = I.findMethod(v.cls, "iterator", []);
        if (!m) throw I.cerr("For-loop range must have an 'iterator()' method");
        const it = I.callDef(m.def, [], [], v, m.owner);
        if (it instanceof KObj) {
            for (;;) {
                if (I.callMember(it, "hasNext", [], [], null, I.line) !== true) break;
                yield I.callMember(it, "next", [], [], null, I.line);
            }
        } else yield* iterOf(I, it);
    } else if (v === null || v === undefined) throw I.cerr("For-loop range must have an 'iterator()' method");
    else throw I.cerr("For-loop range must have an 'iterator()' method");
}
const items = (I: Interp, v: V): V[] => (v instanceof KList ? v.items : [...iterOf(I, v)]);

export function globalNs(I: Interp, name: string): V | undefined {
    switch (name) {
        case "Int":
        case "Long":
        case "Double":
        case "String":
        case "Char":
        case "Boolean":
        case "Math":
        case "System":
        case "Dispatchers":
        case "Result":
        case "Integer":
        case "Collections":
        case "GlobalScope":
        case "Comparator":
            return new KNs(name);
        case "PI":
            return dbl(Math.PI);
        case "E":
            return dbl(Math.E);
        case "Unit":
            return UNIT;
    }
    void I;
    return undefined;
}

export function nsProp(I: Interp, ns: KNs, name: string): R {
    const n = ns.name;
    if (n === "Int" || n === "Integer") {
        if (name === "MAX_VALUE") return 2147483647;
        if (name === "MIN_VALUE") return -2147483648;
    }
    if (n === "Long") {
        if (name === "MAX_VALUE") return BigInt("9223372036854775807");
        if (name === "MIN_VALUE") return -BigInt("9223372036854775808");
    }
    if (n === "Double") {
        if (name === "MAX_VALUE") return dbl(Number.MAX_VALUE);
        if (name === "MIN_VALUE") return dbl(5e-324);
        if (name === "POSITIVE_INFINITY") return dbl(Infinity);
        if (name === "NEGATIVE_INFINITY") return dbl(-Infinity);
        if (name === "NaN") return dbl(NaN);
    }
    if (n === "Math" && name === "PI") return dbl(Math.PI);
    if (n === "System" && name === "out") return new KNs("System.out");
    if (n === "Dispatchers") return new KNs("Dispatchers." + name);
    if (name === "simpleName" || name === "name") return n.replace(/^.*\./, "");
    void I;
    return NF;
}

const MATH1: Record<string, (x: number) => number> = { sqrt: Math.sqrt, floor: Math.floor, ceil: Math.ceil, sin: Math.sin, cos: Math.cos, tan: Math.tan, atan: Math.atan, asin: Math.asin, acos: Math.acos, exp: Math.exp, ln: Math.log, log10: Math.log10, log2: Math.log2, cbrt: Math.cbrt, truncate: Math.trunc, abs: Math.abs };
const rint = (x: number) => {
    const f = Math.floor(x);
    const d = x - f;
    return d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 === 0 ? f : f + 1;
};

function mathCall(I: Interp, name: string, a: V[]): R {
    if (name === "abs") {
        const x = a[0];
        if (typeof x === "number") return Math.abs(x) | 0;
        if (typeof x === "bigint") return x < BigInt(0) ? -x : x;
        return dbl(Math.abs(num(x)));
    }
    if (name === "max" || name === "min") {
        const [x, y] = a;
        const c = I.cmp(x, y);
        return name === "max" ? (c >= 0 ? x : y) : c <= 0 ? x : y;
    }
    if (name === "round") return dbl(rint(num(a[0])));
    if (name === "pow") return dbl(Math.pow(num(a[0]), num(a[1])));
    if (name === "hypot") return dbl(Math.hypot(num(a[0]), num(a[1])));
    if (name === "atan2") return dbl(Math.atan2(num(a[0]), num(a[1])));
    if (name === "log") return dbl(a.length > 1 ? Math.log(num(a[0])) / Math.log(num(a[1])) : Math.log(num(a[0])));
    if (name === "sign") return dbl(Math.sign(num(a[0])));
    const f = MATH1[name];
    if (f && a.length === 1) return dbl(f(num(a[0])));
    return NF;
}

export function nsCall(I: Interp, ns: KNs, name: string, a: V[], names: Names, sc: Scope | null): R {
    const n = ns.name;
    void sc;
    void names;
    if (n === "Math") {
        const r = mathCall(I, name, a);
        if (r !== NF) return r;
        if (name === "random") throw I.cerr("Math.random() is not part of this game, because the output must be repeatable.");
    }
    if (n === "System") {
        if (name === "currentTimeMillis") return BigInt(1_700_000_000_000 + I.clock);
        if (name === "nanoTime") return BigInt(I.clock) * BigInt(1000000);
        if (name === "lineSeparator") return "\n";
    }
    if (n === "System.out") {
        if (name === "println") {
            I.print((a.length ? I.str(a[0]) : "") + "\n");
            return UNIT;
        }
        if (name === "print") {
            I.print(I.str(a[0]));
            return UNIT;
        }
    }
    if (n === "String" && name === "format") return fmt(I, a[0] as string, a.slice(1));
    if (n === "String" && name === "valueOf") return I.str(a[0]);
    if (n === "Integer" || n === "Int") {
        if (name === "parseInt" || name === "valueOf") return parseIntStrict(I, I.str(a[0]));
        if (name === "toBinaryString") return ((a[0] as number) >>> 0).toString(2);
        if (name === "toHexString") return ((a[0] as number) >>> 0).toString(16);
        if (name === "max" || name === "min") return mathCall(I, name, a);
    }
    if (n === "Double" && name === "parseDouble") return parseDbl(I, I.str(a[0]));
    if (n === "Result") {
        if (name === "success") return new KResult(true, a[0]);
        if (name === "failure") return new KResult(false, a[0]);
    }
    if (n === "Comparator") return a[0];
    if (n === "GlobalScope" && (name === "launch" || name === "async")) return I.launch(a[0], name === "async");
    if (n === "Collections") {
        if (name === "emptyList") return new KList([]);
        if (name === "sort" && a[0] instanceof KList) return nativeCall(I, a[0], "sort", [], [], null);
        if (name === "reverse" && a[0] instanceof KList) return nativeCall(I, a[0], "reverse", [], [], null);
        if (name === "max") return nativeCall(I, a[0], "max", [], [], null);
        if (name === "min") return nativeCall(I, a[0], "min", [], [], null);
        if (name === "unmodifiableList") return new KList((a[0] as KList).items);
    }
    return NF;
}

function fmt(I: Interp, f: string, args: V[]): string {
    return formatString(f, args, { str: (v) => I.str(v), fail: (cls, msg) => failure(I, cls, msg) });
}
function failure(I: Interp, cls: string, msg: string): Error {
    const short = cls.replace(/^.*\./, "");
    const c = I.classes.get(short);
    if (c) return I.exc(short, msg) as unknown as Error;
    return new KError("runtime", `${cls}: ${msg}`, I.line, cls);
}
function parseIntStrict(I: Interp, s: string): number {
    if (!/^[+-]?\d+$/.test(s) || Math.abs(Number(s)) > 2147483647 + (s.startsWith("-") ? 1 : 0)) throw I.exc("NumberFormatException", `For input string: "${s}"` + (/^[+-]?\d+$/.test(s) ? "" : ""));
    return parseInt(s, 10);
}
function parseDbl(I: Interp, s: string): KD {
    const t = s.trim();
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) && !/^[+-]?(NaN|Infinity)$/.test(t)) throw I.exc("NumberFormatException", t === "" ? "empty String" : `For input string: "${s}"`);
    return dbl(Number(t));
}

// ---------- properties ----------
export function nativeProp(I: Interp, v: V, name: string): R {
    if (typeof v === "string") {
        if (name === "length") return v.length;
        if (name === "indices") return new KRange(0, v.length - 1, 1);
        if (name === "lastIndex") return v.length - 1;
        return NF;
    }
    if (v instanceof KList) {
        if (name === "size") return v.items.length;
        if (name === "indices") return new KRange(0, v.items.length - 1, 1);
        if (name === "lastIndex") return v.items.length - 1;
        return NF;
    }
    if (v instanceof KSet) return name === "size" ? v.m.size : NF;
    if (v instanceof KMap) {
        if (name === "size") return v.m.size;
        if (name === "keys") return mkSet(I, [...v.m.values()].map((x) => x[0]));
        if (name === "values") return new KList([...v.m.values()].map((x) => x[1]));
        if (name === "entries") return mkSet(I, [...v.m.values()].map(([k, x]) => entry(k, x)));
        return NF;
    }
    if (v instanceof KTuple) {
        if (name === "first" || name === "key" || name === "index") return v.items[0];
        if (name === "second" || name === "value") return v.items[1];
        if (name === "third" && v.items.length > 2) return v.items[2];
        return NF;
    }
    if (v instanceof KRange) {
        if (name === "first") return v.start as V;
        if (name === "last") return v.excl ? ((typeof v.end === "number" ? v.end - 1 : v.end) as V) : (v.end as V);
        if (name === "step") return v.step;
        return NF;
    }
    if (v instanceof KC) return name === "code" ? v.c : NF;
    if (v instanceof KSB) return name === "length" ? v.s.length : NF;
    if (v instanceof KResult) {
        if (name === "isSuccess") return v.ok;
        if (name === "isFailure") return !v.ok;
        return NF;
    }
    if (v instanceof KJob) {
        if (name === "isActive") return !v.done && !v.cancelled;
        if (name === "isCompleted") return v.done && !v.cancelled;
        if (name === "isCancelled") return v.cancelled;
        return NF;
    }
    if (typeof v === "number") return name === "absoluteValue" ? Math.abs(v) : NF;
    if (v instanceof KD) return name === "absoluteValue" ? dbl(Math.abs(v.v)) : NF;
    return NF;
}

const isMutator = new Set(["add", "addAll", "remove", "removeAt", "removeAll", "removeIf", "clear", "set", "sort", "sortBy", "sortDescending", "sortWith", "reverse", "removeFirst", "removeLast", "put", "putAll", "addFirst", "addLast", "retainAll", "fill", "getOrPut", "shuffle", "sortByDescending"]);

// ---------- calls ----------
export function nativeCall(I: Interp, recv: V, name: string, a: V[], names: Names, sc: Scope | null, typed?: boolean): R {
    if (typed !== false) {
        const r = typedCall(I, recv, name, a, names, sc);
        if (r !== NF) return r;
    }
    if (typed !== true) return anyCall(I, recv, name, a, sc);
    return NF;
}

function anyCall(I: Interp, v: V, name: string, a: V[], sc: Scope | null): R {
    void sc;
    switch (name) {
        case "let":
            return I.call(a[0], [v]);
        case "also":
            I.call(a[0], [v]);
            return v;
        case "apply":
            I.call(a[0], [], v);
            return v;
        case "run":
            return I.call(a[0], [], v);
        case "takeIf":
            return I.call(a[0], [v]) === true ? v : null;
        case "takeUnless":
            return I.call(a[0], [v]) === true ? null : v;
        case "to":
            return pair(v, a[0]);
        case "toString":
            return I.str(v);
        case "equals":
            return I.eq(v, a[0]);
        case "hashCode":
            return hash(I, v);
        case "plus":
            if (typeof v === "string") return v + I.str(a[0]);
            return NF;
        case "javaClass":
            return NF;
    }
    return NF;
}
export function hash(I: Interp, v: V): number {
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1231 : 1237;
    if (v instanceof KC) return v.c;
    if (typeof v === "string") {
        let h = 0;
        for (let i = 0; i < v.length; i++) h = (Math.imul(h, 31) + v.charCodeAt(i)) | 0;
        return h;
    }
    const k = I.keyOf(v);
    let h = 0;
    for (let i = 0; i < k.length; i++) h = (Math.imul(h, 31) + k.charCodeAt(i)) | 0;
    return h;
}

function typedCall(I: Interp, v: V, name: string, a: V[], names: Names, sc: Scope | null): R {
    if (typeof v === "string") {
        const r = stringCall(I, v, name, a);
        if (r !== NF) return r;
        return collCall(I, v, name, a, names);
    }
    if (typeof v === "number") return intCall(I, v, name, a);
    if (v instanceof KD) return dblCall(I, v, name, a);
    if (v instanceof KList) {
        if (!v.mutable && !v.arr && isMutator.has(name)) throw I.cerr(`Unresolved reference: ${name}`);
        const r = listCall(I, v, name, a);
        if (r !== NF) return r;
        return collCall(I, v, name, a, names);
    }
    if (v instanceof KSet) {
        if (!v.mutable && isMutator.has(name)) throw I.cerr(`Unresolved reference: ${name}`);
        const r = setCall(I, v, name, a);
        if (r !== NF) return r;
        return collCall(I, v, name, a, names);
    }
    if (v instanceof KMap) {
        if (!v.mutable && isMutator.has(name)) throw I.cerr(`Unresolved reference: ${name}`);
        const r = mapCall(I, v, name, a);
        if (r !== NF) return r;
        return collCall(I, v, name, a, names);
    }
    if (v instanceof KSeq) return seqCall(I, v, name, a, names);
    if (v instanceof KRange) {
        const r = rangeCall(I, v, name, a);
        if (r !== NF) return r;
        return collCall(I, v, name, a, names);
    }
    if (v instanceof KC) return charCall(I, v, name, a);
    if (v instanceof KTuple) {
        if (name === "toList") return new KList([...v.items]);
        if (/^component\d$/.test(name)) return v.items[Number(name.slice(9)) - 1];
        if (name === "copy") return NF;
        return NF;
    }
    if (typeof v === "bigint") return longCall(I, v, name, a);
    if (typeof v === "boolean") {
        if (name === "not") return !v;
        if (name === "and") return v && a[0] === true;
        if (name === "or") return v || a[0] === true;
        if (name === "xor") return v !== (a[0] === true);
        return NF;
    }
    if (v instanceof KSB) return sbCall(I, v, name, a);
    if (v instanceof KResult) return resultCall(I, v, name, a);
    if (v instanceof KJob) return jobCall(I, v, name, a);
    if (v instanceof KFun) return funCall(I, v, name, a);
    if (v instanceof KNs) return NF;
    void sc;
    return NF;
}

function funCall(I: Interp, f: KFun, name: string, a: V[]): R {
    // comparators and function values
    const cmpFn = (g: (x: V, y: V) => number) => new KFun({ native: (args) => g(args[0], args[1]) });
    const call2 = (x: V, y: V) => Number(I.call(f, [x, y]));
    switch (name) {
        case "invoke":
            return I.call(f, a);
        case "reversed":
            return cmpFn((x, y) => call2(y, x));
        case "thenBy":
            return cmpFn((x, y) => call2(x, y) || I.cmp(I.call(a[0], [x]), I.call(a[0], [y])));
        case "thenByDescending":
            return cmpFn((x, y) => call2(x, y) || I.cmp(I.call(a[0], [y]), I.call(a[0], [x])));
        case "then":
        case "thenComparator":
            return cmpFn((x, y) => call2(x, y) || Number(I.call(a[0], [x, y])));
        case "compare":
            return call2(a[0], a[1]);
    }
    return NF;
}

function longCall(I: Interp, v: bigint, name: string, a: V[]): R {
    switch (name) {
        case "toInt":
            return Number(BigInt.asIntN(32, v));
        case "toLong":
            return v;
        case "toDouble":
            return dbl(Number(v));
        case "toString":
            return v.toString();
        case "coerceAtLeast":
            return I.cmp(v, a[0]) < 0 ? a[0] : v;
        case "coerceAtMost":
            return I.cmp(v, a[0]) > 0 ? a[0] : v;
        case "compareTo":
            return I.cmp(v, a[0]);
        case "shl":
            return BigInt.asIntN(64, v << BigInt(a[0] as number));
        case "shr":
            return v >> BigInt(a[0] as number);
        case "and":
            return v & BigInt(a[0] as any);
        case "or":
            return v | BigInt(a[0] as any);
        case "xor":
            return v ^ BigInt(a[0] as any);
        case "plus":
        case "minus":
        case "times":
        case "div":
        case "rem":
            return I.arith(({ plus: "+", minus: "-", times: "*", div: "/", rem: "%" } as any)[name], v, a[0], I.line);
        case "until":
            return new KRange(v, BigInt(a[0] as any), 1, true);
        case "downTo":
            return new KRange(v, BigInt(a[0] as any), -1);
        case "rangeTo":
            return new KRange(v, BigInt(a[0] as any), 1);
    }
    return NF;
}

function intCall(I: Interp, v: number, name: string, a: V[]): R {
    switch (name) {
        case "toString":
            return a.length ? v.toString(a[0] as number) : String(v);
        case "toInt":
            return v;
        case "toLong":
            return BigInt(v);
        case "toDouble":
            return dbl(v);
        case "toChar":
            return new KC(v);
        case "toByte":
            return (v << 24) >> 24;
        case "toShort":
            return (v << 16) >> 16;
        case "inc":
            return (v + 1) | 0;
        case "dec":
            return (v - 1) | 0;
        case "plus":
        case "minus":
        case "times":
        case "div":
        case "rem":
            return I.arith(({ plus: "+", minus: "-", times: "*", div: "/", rem: "%" } as any)[name], v, a[0], I.line);
        case "mod": {
            const m = a[0] as number;
            if (m === 0) throw I.exc("ArithmeticException", "/ by zero");
            return ((v % m) + m) % m;
        }
        case "unaryMinus":
            return -v | 0;
        case "compareTo":
            return I.cmp(v, a[0]);
        case "coerceAtLeast":
            return I.cmp(v, a[0]) < 0 ? a[0] : v;
        case "coerceAtMost":
            return I.cmp(v, a[0]) > 0 ? a[0] : v;
        case "coerceIn": {
            if (a[0] instanceof KRange) {
                const r = a[0];
                const lo = r.start as number;
                const hi = r.end as number;
                return v < lo ? lo : v > hi ? hi : v;
            }
            return v < (a[0] as number) ? a[0] : v > (a[1] as number) ? a[1] : v;
        }
        case "until":
            return new KRange(v, a[0] as number, 1, true);
        case "downTo":
            return new KRange(v, a[0] as number, -1);
        case "rangeTo":
            return new KRange(v, a[0] as number, 1);
        case "shl":
            return v << (a[0] as number);
        case "shr":
            return v >> (a[0] as number);
        case "ushr":
            return v >>> (a[0] as number) | 0;
        case "and":
            return v & (a[0] as number);
        case "or":
            return v | (a[0] as number);
        case "xor":
            return v ^ (a[0] as number);
        case "inv":
            return ~v;
        case "sign":
            return Math.sign(v);
        case "pow":
            throw I.cerr("Unresolved reference: pow. Int has no pow. Use Math.pow or toDouble().pow(n).");
        case "isNaN":
            return NF;
        case "digitToChar":
            return new KC(v < 10 ? 48 + v : 87 + v);
        case "countOneBits":
            return v.toString(2).replace(/0/g, "").length;
        case "toUInt":
            return NF;
        case "repeat":
            return NF;
        case "absoluteValue":
            return Math.abs(v);
    }
    return NF;
}

function dblCall(I: Interp, v: KD, name: string, a: V[]): R {
    const x = v.v;
    switch (name) {
        case "toString":
            return I.str(v);
        case "toInt":
            return Number.isNaN(x) ? 0 : x >= 2147483647 ? 2147483647 : x <= -2147483648 ? -2147483648 : Math.trunc(x);
        case "toLong":
            return Number.isNaN(x) ? BigInt(0) : BigInt(Math.trunc(Math.max(-9.2e18, Math.min(9.2e18, x))));
        case "toDouble":
            return v;
        case "roundToInt":
            if (Number.isNaN(x)) throw I.exc("IllegalArgumentException", "Cannot round NaN value.");
            return Math.max(-2147483648, Math.min(2147483647, Math.floor(x + 0.5)));
        case "roundToLong":
            return BigInt(Math.floor(x + 0.5));
        case "isNaN":
            return Number.isNaN(x);
        case "isInfinite":
            return !Number.isFinite(x) && !Number.isNaN(x);
        case "pow":
            return dbl(Math.pow(x, num(a[0])));
        case "plus":
        case "minus":
        case "times":
        case "div":
        case "rem":
            return I.arith(({ plus: "+", minus: "-", times: "*", div: "/", rem: "%" } as any)[name], v, a[0], I.line);
        case "compareTo":
            return I.cmp(v, a[0]);
        case "coerceAtLeast":
            return x < num(a[0]) ? a[0] : v;
        case "coerceAtMost":
            return x > num(a[0]) ? a[0] : v;
        case "coerceIn":
            return x < num(a[0]) ? a[0] : x > num(a[1]) ? a[1] : v;
        case "unaryMinus":
            return dbl(-x);
        case "absoluteValue":
            return dbl(Math.abs(x));
        case "sign":
            return dbl(Math.sign(x));
        case "toChar":
            return NF;
    }
    return NF;
}

function charCall(I: Interp, c: KC, name: string, a: V[]): R {
    const s = String.fromCharCode(c.c);
    switch (name) {
        case "toString":
            return s;
        case "isDigit":
            return /[0-9]/.test(s);
        case "isLetter":
            return /\p{L}/u.test(s);
        case "isLetterOrDigit":
            return /[\p{L}0-9]/u.test(s);
        case "isUpperCase":
            return /\p{Lu}/u.test(s);
        case "isLowerCase":
            return /\p{Ll}/u.test(s);
        case "isWhitespace":
            return /\s/.test(s);
        case "uppercase":
            return s.toUpperCase();
        case "lowercase":
            return s.toLowerCase();
        case "uppercaseChar":
            return new KC(s.toUpperCase().charCodeAt(0));
        case "lowercaseChar":
            return new KC(s.toLowerCase().charCodeAt(0));
        case "digitToInt": {
            if (!/[0-9a-zA-Z]/.test(s) || parseInt(s, 36) > 9) throw I.exc("IllegalArgumentException", `Char ${s} is not a decimal digit`);
            return parseInt(s, 36);
        }
        case "digitToIntOrNull":
            return /[0-9]/.test(s) ? parseInt(s, 10) : null;
        case "plus":
            return typeof a[0] === "number" ? new KC(c.c + a[0]) : s + I.str(a[0]);
        case "minus":
            return a[0] instanceof KC ? c.c - a[0].c : new KC(c.c - (a[0] as number));
        case "compareTo":
            return I.cmp(c, a[0]);
        case "inc":
            return new KC(c.c + 1);
        case "dec":
            return new KC(c.c - 1);
        case "toInt":
            throw I.cerr("Unresolved reference: toInt. Use .code to get the number of a Char.");
    }
    return NF;
}

function sbCall(I: Interp, b: KSB, name: string, a: V[]): R {
    switch (name) {
        case "append":
            b.s += I.str(a[0]);
            return b;
        case "appendLine":
            b.s += (a.length ? I.str(a[0]) : "") + "\n";
            return b;
        case "toString":
            return b.s;
        case "reverse":
            b.s = [...b.s].reverse().join("");
            return b;
        case "insert":
            b.s = b.s.slice(0, a[0] as number) + I.str(a[1]) + b.s.slice(a[0] as number);
            return b;
        case "clear":
            b.s = "";
            return b;
        case "deleteCharAt":
            b.s = b.s.slice(0, a[0] as number) + b.s.slice((a[0] as number) + 1);
            return b;
        case "isEmpty":
            return b.s.length === 0;
        case "isNotEmpty":
            return b.s.length > 0;
        case "get":
            return new KC(b.s.charCodeAt(a[0] as number));
        case "setLength":
            b.s = b.s.slice(0, a[0] as number);
            return UNIT;
    }
    return stringCall(I, b.s, name, a);
}

function resultCall(I: Interp, r: KResult, name: string, a: V[]): R {
    switch (name) {
        case "getOrNull":
            return r.ok ? r.value : null;
        case "exceptionOrNull":
            return r.ok ? null : r.value;
        case "getOrThrow":
            if (r.ok) return r.value;
            throw new Thrown(r.value as KObj, I.line);
        case "getOrElse":
            return r.ok ? r.value : I.call(a[0], [r.value]);
        case "getOrDefault":
            return r.ok ? r.value : a[0];
        case "map":
            return r.ok ? new KResult(true, I.call(a[0], [r.value])) : r;
        case "mapCatching":
            return r.ok ? runCatching(I, () => I.call(a[0], [r.value])) : r;
        case "recover":
            return r.ok ? r : new KResult(true, I.call(a[0], [r.value]));
        case "onSuccess":
            if (r.ok) I.call(a[0], [r.value]);
            return r;
        case "onFailure":
            if (!r.ok) I.call(a[0], [r.value]);
            return r;
        case "fold":
            return r.ok ? I.call(a[0], [r.value]) : I.call(a[1], [r.value]);
        case "toString":
            return I.str(r);
    }
    return NF;
}

function runCatching(I: Interp, f: () => V): KResult {
    try {
        return new KResult(true, f());
    } catch (e) {
        if (e instanceof Thrown) return new KResult(false, e.obj);
        if (e instanceof RangeError) return new KResult(false, I.exc("StackOverflowError").obj);
        throw e;
    }
}

function jobCall(I: Interp, j: KJob, name: string, a: V[]): R {
    void a;
    switch (name) {
        case "join":
            I.join(j);
            return UNIT;
        case "await": {
            I.join(j);
            if (j.error) throw new Thrown(j.error, I.line);
            return j.value;
        }
        case "cancel":
            if (!j.done) {
                j.cancelled = true;
                j.done = true;
            }
            return UNIT;
        case "cancelAndJoin":
            if (!j.done) {
                j.cancelled = true;
                j.done = true;
            }
            return UNIT;
    }
    return NF;
}

// ---------- strings ----------
function stringCall(I: Interp, s: string, name: string, a: V[]): R {
    const str = (i: number) => a[i] as string;
    const ic = a.some((x) => x === true && false);
    void ic;
    switch (name) {
        case "length":
            return NF;
        case "uppercase":
            return s.toUpperCase();
        case "lowercase":
            return s.toLowerCase();
        case "trim":
            return s.trim();
        case "trimStart":
            return s.trimStart();
        case "trimEnd":
            return s.trimEnd();
        case "isEmpty":
            return s.length === 0;
        case "isNotEmpty":
            return s.length > 0;
        case "isBlank":
            return s.trim().length === 0;
        case "isNotBlank":
            return s.trim().length > 0;
        case "isNullOrEmpty":
            return s.length === 0;
        case "isNullOrBlank":
            return s.trim().length === 0;
        case "toString":
            return s;
        case "get": {
            const i = a[0] as number;
            if (i < 0 || i >= s.length) throw I.exc("IndexOutOfBoundsException", `Index ${i} out of bounds for length ${s.length}`);
            return new KC(s.charCodeAt(i));
        }
        case "substring":
        case "slice": {
            if (a[0] instanceof KRange) {
                const r = a[0];
                const st = r.start as number;
                const en = (r.excl ? (r.end as number) : (r.end as number) + 1) as number;
                return s.slice(st, en);
            }
            const st = a[0] as number;
            const en = a.length > 1 ? (a[1] as number) : s.length;
            if (st < 0 || en > s.length || st > en) throw I.exc("IndexOutOfBoundsException", `begin ${st}, end ${en}, length ${s.length}`);
            return s.slice(st, en);
        }
        case "substringBefore": {
            const i = s.indexOf(str(0));
            return i < 0 ? (a[1] !== undefined ? (a[1] as string) : s) : s.slice(0, i);
        }
        case "substringAfter": {
            const i = s.indexOf(str(0));
            return i < 0 ? (a[1] !== undefined ? (a[1] as string) : s) : s.slice(i + str(0).length);
        }
        case "substringBeforeLast": {
            const i = s.lastIndexOf(str(0));
            return i < 0 ? s : s.slice(0, i);
        }
        case "substringAfterLast": {
            const i = s.lastIndexOf(str(0));
            return i < 0 ? s : s.slice(i + str(0).length);
        }
        case "contains": {
            const ic2 = a[1] === true;
            const x = a[0] instanceof KC ? String.fromCharCode(a[0].c) : (a[0] as string);
            if (typeof x !== "string") return NF;
            return ic2 ? s.toLowerCase().includes(x.toLowerCase()) : s.includes(x);
        }
        case "startsWith": {
            const x = a[0] instanceof KC ? String.fromCharCode(a[0].c) : (a[0] as string);
            return a[1] === true ? s.toLowerCase().startsWith(x.toLowerCase()) : s.startsWith(x);
        }
        case "endsWith": {
            const x = a[0] instanceof KC ? String.fromCharCode(a[0].c) : (a[0] as string);
            return a[1] === true ? s.toLowerCase().endsWith(x.toLowerCase()) : s.endsWith(x);
        }
        case "indexOf": {
            const x = a[0] instanceof KC ? String.fromCharCode(a[0].c) : (a[0] as string);
            return s.indexOf(x, (a[1] as number) ?? 0);
        }
        case "lastIndexOf": {
            const x = a[0] instanceof KC ? String.fromCharCode(a[0].c) : (a[0] as string);
            return s.lastIndexOf(x);
        }
        case "replace": {
            const f = a[0] instanceof KC ? String.fromCharCode(a[0].c) : (a[0] as string);
            const t = a[1] instanceof KC ? String.fromCharCode(a[1].c) : (a[1] as string);
            if (f === "") return s;
            return s.split(f).join(t);
        }
        case "replaceFirst": {
            const f = a[0] instanceof KC ? String.fromCharCode(a[0].c) : (a[0] as string);
            const t = a[1] instanceof KC ? String.fromCharCode(a[1].c) : (a[1] as string);
            return s.replace(f, () => t);
        }
        case "replaceFirstChar": {
            if (!s) return s;
            const r = I.call(a[0], [new KC(s.charCodeAt(0))]);
            return I.str(r) + s.slice(1);
        }
        case "capitalize":
            throw I.cerr("Unresolved reference: capitalize. It was removed. Use replaceFirstChar { it.uppercase() }.");
        case "toUpperCase":
        case "toLowerCase":
            throw I.cerr(`Unresolved reference: ${name}. Use ${name === "toUpperCase" ? "uppercase()" : "lowercase()"} instead.`);
        case "reversed":
            return [...s].reverse().join("");
        case "split": {
            const seps = a.filter((x) => typeof x === "string" || x instanceof KC).map((x) => (x instanceof KC ? String.fromCharCode(x.c) : (x as string)));
            if (!seps.length) return NF;
            let parts: string[] = [s];
            for (const sep of seps.length === 1 ? [seps[0]] : [seps[0]]) parts = s.split(sep);
            if (seps.length > 1) {
                const rx = new RegExp(seps.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"));
                parts = s.split(rx);
            }
            return new KList(parts);
        }
        case "lines":
            return new KList(s.split(/\r?\n/));
        case "toInt":
            return parseIntStrict(I, s);
        case "toIntOrNull":
            return /^[+-]?\d+$/.test(s) && Math.abs(Number(s)) <= 2147483647 + (s.startsWith("-") ? 1 : 0) ? parseInt(s, 10) : null;
        case "toLong":
            if (!/^[+-]?\d+$/.test(s)) throw I.exc("NumberFormatException", `For input string: "${s}"`);
            return BigInt(s);
        case "toLongOrNull":
            return /^[+-]?\d+$/.test(s) ? BigInt(s) : null;
        case "toDouble":
            return parseDbl(I, s);
        case "toDoubleOrNull":
            try {
                return parseDbl(I, s);
            } catch {
                return null;
            }
        case "toBoolean":
            return s.toLowerCase() === "true";
        case "padStart":
            return s.padStart(a[0] as number, a[1] instanceof KC ? String.fromCharCode(a[1].c) : " ");
        case "padEnd":
            return s.padEnd(a[0] as number, a[1] instanceof KC ? String.fromCharCode(a[1].c) : " ");
        case "repeat":
            if ((a[0] as number) < 0) throw I.exc("IllegalArgumentException", `Count 'n' must be non-negative, but was ${a[0]}.`);
            return s.repeat(a[0] as number);
        case "format":
            return fmt(I, s, a);
        case "plus":
            return s + I.str(a[0]);
        case "compareTo":
            return I.cmp(s, a[0]);
        case "equals":
            return a[1] === true ? typeof a[0] === "string" && a[0].toLowerCase() === s.toLowerCase() : I.eq(s, a[0]);
        case "removePrefix":
            return s.startsWith(str(0)) ? s.slice(str(0).length) : s;
        case "removeSuffix":
            return s.endsWith(str(0)) && str(0) !== "" ? s.slice(0, s.length - str(0).length) : s;
        case "toCharArray":
            return new KList(items(I, s), true, true);
        case "trimIndent": {
            const ls = s.split("\n");
            if (ls.length && ls[0].trim() === "") ls.shift();
            if (ls.length && ls[ls.length - 1].trim() === "") ls.pop();
            const ind = Math.min(...ls.filter((l) => l.trim()).map((l) => l.match(/^\s*/)![0].length), Infinity);
            return ls.map((l) => l.slice(Number.isFinite(ind) ? ind : 0)).join("\n");
        }
        case "trimMargin": {
            const m = typeof a[0] === "string" ? a[0] : "|";
            const ls = s.split("\n");
            if (ls.length && ls[0].trim() === "") ls.shift();
            if (ls.length && ls[ls.length - 1].trim() === "") ls.pop();
            return ls.map((l) => (l.trimStart().startsWith(m) ? l.trimStart().slice(m.length) : l)).join("\n");
        }
        case "filter":
        case "filterNot": {
            const out = [...s].filter((c) => (I.call(a[0], [new KC(c.charCodeAt(0))]) === true) === (name === "filter"));
            return out.join("");
        }
        case "take":
            return s.slice(0, Math.max(0, a[0] as number));
        case "drop":
            return s.slice(Math.max(0, a[0] as number));
        case "takeLast":
            return (a[0] as number) <= 0 ? "" : s.slice(-(a[0] as number));
        case "dropLast":
            return s.slice(0, Math.max(0, s.length - (a[0] as number)));
        case "toRegex":
        case "matches":
            throw I.cerr("Regex is not part of this game.");
        case "hashCode":
            return hash(I, s);
        case "toSet":
            return NF;
    }
    return NF;
}

// ---------- ranges ----------
function rangeCall(I: Interp, r: KRange, name: string, a: V[]): R {
    switch (name) {
        case "step": {
            const st = a[0] as number;
            if (st <= 0) throw I.exc("IllegalArgumentException", `Step must be positive, was: ${st}.`);
            return new KRange(r.start, r.end, r.step < 0 ? -st : st, r.excl);
        }
        case "reversed": {
            const end = r.excl && typeof r.end === "number" ? r.end - 1 : r.end;
            return new KRange(end, r.start, r.step > 0 ? -r.step : r.step * -1, false);
        }
        case "contains":
            return I.contains(r, a[0], I.line);
        case "isEmpty":
            return [...iterOf(I, r)].length === 0;
        case "first":
            if (!a.length) return r.start as V;
            return NF;
        case "last":
            if (!a.length) {
                const l = [...iterOf(I, r)];
                if (!l.length) throw I.exc("NoSuchElementException", "Progression " + I.str(r) + " is empty.");
                return l[l.length - 1];
            }
            return NF;
        case "count":
            if (!a.length) return [...iterOf(I, r)].length;
            return NF;
        case "sum":
            return NF;
    }
    return NF;
}

// ---------- lists ----------
const oob = (I: Interp, i: number, n: number) => I.exc("IndexOutOfBoundsException", `Index ${i} out of bounds for length ${n}`);

function listCall(I: Interp, l: KList, name: string, a: V[]): R {
    const it = l.items;
    switch (name) {
        case "get": {
            const i = a[0] as number;
            if (i < 0 || i >= it.length) throw oob(I, i, it.length);
            return it[i];
        }
        case "set": {
            const i = a[0] as number;
            if (i < 0 || i >= it.length) throw oob(I, i, it.length);
            const old = it[i];
            it[i] = a[1];
            return old;
        }
        case "add":
            if (a.length === 2) {
                if ((a[0] as number) < 0 || (a[0] as number) > it.length) throw oob(I, a[0] as number, it.length);
                it.splice(a[0] as number, 0, a[1]);
                return UNIT;
            }
            it.push(a[0]);
            return true;
        case "addAll":
            it.push(...items(I, a[0]));
            return true;
        case "addFirst":
            it.unshift(a[0]);
            return UNIT;
        case "addLast":
            it.push(a[0]);
            return UNIT;
        case "remove": {
            const i = it.findIndex((x) => I.eq(x, a[0]));
            if (i >= 0) it.splice(i, 1);
            return i >= 0;
        }
        case "removeAt": {
            const i = a[0] as number;
            if (i < 0 || i >= it.length) throw oob(I, i, it.length);
            return it.splice(i, 1)[0];
        }
        case "removeFirst":
            if (!it.length) throw I.exc("NoSuchElementException", "List is empty.");
            return it.shift();
        case "removeLast":
            if (!it.length) throw I.exc("NoSuchElementException", "List is empty.");
            return it.pop();
        case "removeAll":
        case "removeIf": {
            const before = it.length;
            const keep = it.filter((x) => (a[0] instanceof KFun ? I.call(a[0], [x]) !== true : !items(I, a[0]).some((y) => I.eq(x, y))));
            it.length = 0;
            it.push(...keep);
            return it.length !== before;
        }
        case "retainAll": {
            const other = items(I, a[0]);
            const keep = it.filter((x) => other.some((y) => I.eq(x, y)));
            it.length = 0;
            it.push(...keep);
            return true;
        }
        case "clear":
            it.length = 0;
            return UNIT;
        case "sort":
            it.sort((x, y) => I.cmp(x, y));
            return UNIT;
        case "sortDescending":
            it.sort((x, y) => I.cmp(y, x));
            return UNIT;
        case "sortBy": {
            const keys = it.map((x) => [I.call(a[0], [x]), x] as [V, V]);
            keys.sort((p, q) => I.cmp(p[0], q[0]));
            keys.forEach((p, i) => (it[i] = p[1]));
            return UNIT;
        }
        case "sortByDescending": {
            const keys = it.map((x) => [I.call(a[0], [x]), x] as [V, V]);
            keys.sort((p, q) => I.cmp(q[0], p[0]));
            keys.forEach((p, i) => (it[i] = p[1]));
            return UNIT;
        }
        case "sortWith":
            it.sort((x, y) => Number(I.call(a[0], [x, y])));
            return UNIT;
        case "reverse":
            it.reverse();
            return UNIT;
        case "fill":
            it.fill(a[0]);
            return UNIT;
        case "subList": {
            const s = a[0] as number;
            const e = a[1] as number;
            if (s < 0 || e > it.length || s > e) throw oob(I, s < 0 ? s : e, it.length);
            return new KList(it.slice(s, e));
        }
        case "toTypedArray":
        case "toIntArray":
            return new KList([...it], true, true);
        case "contentToString":
            return "[" + it.map((x) => I.str(x)).join(", ") + "]";
        case "contentEquals":
            return I.eq(new KList(it), new KList((a[0] as KList).items));
        case "toList":
            return new KList([...it]);
        case "toMutableList":
            return new KList([...it], true);
        case "size":
            return it.length;
        case "iterator":
            return NF;
        case "indexOf":
            return it.findIndex((x) => I.eq(x, a[0]));
        case "lastIndexOf": {
            for (let i = it.length - 1; i >= 0; i--) if (I.eq(it[i], a[0])) return i;
            return -1;
        }
        case "contains":
            return it.some((x) => I.eq(x, a[0]));
        case "isEmpty":
            return it.length === 0;
        case "isNotEmpty":
            return it.length > 0;
        case "joinToString":
            return NF;
    }
    return NF;
}

function setCall(I: Interp, s: KSet, name: string, a: V[]): R {
    switch (name) {
        case "add": {
            const k = I.keyOf(a[0]);
            if (s.m.has(k)) return false;
            s.m.set(k, a[0]);
            return true;
        }
        case "addAll": {
            let ch = false;
            for (const x of items(I, a[0])) {
                const k = I.keyOf(x);
                if (!s.m.has(k)) {
                    s.m.set(k, x);
                    ch = true;
                }
            }
            return ch;
        }
        case "remove":
            return s.m.delete(I.keyOf(a[0]));
        case "removeAll":
        case "removeIf": {
            let ch = false;
            for (const [k, x] of [...s.m]) {
                const hit = a[0] instanceof KFun ? I.call(a[0], [x]) === true : items(I, a[0]).some((y) => I.eq(x, y));
                if (hit) {
                    s.m.delete(k);
                    ch = true;
                }
            }
            return ch;
        }
        case "clear":
            s.m.clear();
            return UNIT;
        case "contains":
            return s.m.has(I.keyOf(a[0]));
        case "isEmpty":
            return s.m.size === 0;
        case "isNotEmpty":
            return s.m.size > 0;
        case "union":
            return mkSet(I, [...s.m.values(), ...items(I, a[0])]);
        case "intersect": {
            const o = mkSet(I, items(I, a[0]));
            return mkSet(I, [...s.m.values()].filter((x) => o.m.has(I.keyOf(x))));
        }
        case "subtract": {
            const o = mkSet(I, items(I, a[0]));
            return mkSet(I, [...s.m.values()].filter((x) => !o.m.has(I.keyOf(x))));
        }
        case "plus":
            return mkSet(I, [...s.m.values(), ...(a[0] instanceof KList || a[0] instanceof KSet ? items(I, a[0]) : [a[0]])]);
        case "minus": {
            const o = mkSet(I, a[0] instanceof KList || a[0] instanceof KSet ? items(I, a[0]) : [a[0]]);
            return mkSet(I, [...s.m.values()].filter((x) => !o.m.has(I.keyOf(x))));
        }
        case "toSet":
            return s;
        case "toMutableSet":
            return mkSet(I, [...s.m.values()], true);
        case "containsAll":
            return items(I, a[0]).every((x) => s.m.has(I.keyOf(x)));
        case "toList":
            return new KList([...s.m.values()]);
    }
    return NF;
}

function mapCall(I: Interp, m: KMap, name: string, a: V[]): R {
    const get = (k: V) => m.m.get(I.keyOf(k));
    const fn2 = (f: V, k: V, v: V) => (f instanceof KFun && f.lam && (f.lam.params as any[] | undefined)?.length === 2 && !(f.lam.params as any[])[0].pat ? I.call(f, [k, v]) : I.call(f, [entry(k, v)]));
    const ents = () => [...m.m.values()];
    switch (name) {
        case "get":
            return get(a[0])?.[1] ?? null;
        case "getValue": {
            const e = get(a[0]);
            if (!e) throw I.exc("NoSuchElementException", `Key ${I.str(a[0])} is missing in the map.`);
            return e[1];
        }
        case "getOrDefault":
            return get(a[0]) ? get(a[0])![1] : a[1];
        case "getOrElse":
            return get(a[0]) ? get(a[0])![1] : I.call(a[1], []);
        case "getOrPut": {
            const e = get(a[0]);
            if (e) return e[1];
            const v = I.call(a[1], []);
            m.m.set(I.keyOf(a[0]), [a[0], v]);
            return v;
        }
        case "put": {
            const old = get(a[0]);
            m.m.set(I.keyOf(a[0]), [a[0], a[1]]);
            return old ? old[1] : null;
        }
        case "set":
            m.m.set(I.keyOf(a[0]), [a[0], a[1]]);
            return UNIT;
        case "putAll":
            for (const [k, v] of a[0] instanceof KMap ? [...a[0].m.values()] : items(I, a[0]).map((p) => (p as KTuple).items as [V, V])) m.m.set(I.keyOf(k), [k, v]);
            return UNIT;
        case "remove": {
            const old = get(a[0]);
            m.m.delete(I.keyOf(a[0]));
            return old ? old[1] : null;
        }
        case "clear":
            m.m.clear();
            return UNIT;
        case "containsKey":
            return m.m.has(I.keyOf(a[0]));
        case "contains":
            return m.m.has(I.keyOf(a[0]));
        case "containsValue":
            return ents().some(([, v]) => I.eq(v, a[0]));
        case "isEmpty":
            return m.m.size === 0;
        case "isNotEmpty":
            return m.m.size > 0;
        case "forEach":
            for (const [k, v] of ents()) fn2(a[0], k, v);
            return UNIT;
        case "mapValues":
            return mkMap(I, ents().map(([k, v]) => [k, fn2(a[0], k, v)]));
        case "mapKeys":
            return mkMap(I, ents().map(([k, v]) => [fn2(a[0], k, v), v]));
        case "filter":
            return mkMap(I, ents().filter(([k, v]) => fn2(a[0], k, v) === true));
        case "filterNot":
            return mkMap(I, ents().filter(([k, v]) => fn2(a[0], k, v) !== true));
        case "filterKeys":
            return mkMap(I, ents().filter(([k]) => I.call(a[0], [k]) === true));
        case "filterValues":
            return mkMap(I, ents().filter(([, v]) => I.call(a[0], [v]) === true));
        case "map":
            return new KList(ents().map(([k, v]) => fn2(a[0], k, v)));
        case "flatMap":
            return new KList(ents().flatMap(([k, v]) => items(I, fn2(a[0], k, v))));
        case "mapNotNull":
            return new KList(ents().map(([k, v]) => fn2(a[0], k, v)).filter((x) => x !== null));
        case "any":
            return a.length ? ents().some(([k, v]) => fn2(a[0], k, v) === true) : m.m.size > 0;
        case "all":
            return ents().every(([k, v]) => fn2(a[0], k, v) === true);
        case "none":
            return a.length ? !ents().some(([k, v]) => fn2(a[0], k, v) === true) : m.m.size === 0;
        case "count":
            return a.length ? ents().filter(([k, v]) => fn2(a[0], k, v) === true).length : m.m.size;
        case "toMap":
            return mkMap(I, ents());
        case "toMutableMap":
            return mkMap(I, ents(), true);
        case "plus": {
            const o = a[0] instanceof KMap ? [...a[0].m.values()] : a[0] instanceof KTuple ? [a[0].items as [V, V]] : items(I, a[0]).map((p) => (p as KTuple).items as [V, V]);
            return mkMap(I, [...ents(), ...o], false);
        }
        case "minus":
            return mkMap(I, ents().filter(([k]) => !I.eq(k, a[0])));
        case "toSortedMap":
            return mkMap(I, ents().sort((x, y) => I.cmp(x[0], y[0])));
        case "toList":
            return new KList(ents().map(([k, v]) => pair(k, v)));
        case "maxByOrNull":
        case "minByOrNull":
        case "maxBy":
        case "minBy":
        case "sortedBy":
        case "sortedByDescending":
        case "sumOf":
            return NF;
        case "withDefault":
            return m;
        case "merge": {
            const e = get(a[0]);
            const v = e ? I.call(a[2], [e[1], a[1]]) : a[1];
            m.m.set(I.keyOf(a[0]), [a[0], v]);
            return v;
        }
        case "compute": {
            const e = get(a[0]);
            const v = I.call(a[1], [a[0], e ? e[1] : null]);
            if (v === null) m.m.delete(I.keyOf(a[0]));
            else m.m.set(I.keyOf(a[0]), [a[0], v]);
            return v;
        }
        case "keys":
        case "values":
        case "entries":
            return nativeProp(I, m, name);
    }
    return NF;
}

// ---------- general collection operations (lists, sets, ranges, strings, sequences, map entries) ----------
function collCall(I: Interp, recv: V, name: string, a: V[], names: Names): R {
    const isStr = typeof recv === "string";
    const f = a[0];
    const get = () => items(I, recv);
    const c1 = (x: V) => I.call(f, [x]);
    const T = (x: V) => x === true;
    const lst = (x: V[]) => new KList(x);
    const empty = (what = "List") => I.exc("NoSuchElementException", isStr ? "Char sequence is empty." : `${what} is empty.`);
    void names;
    switch (name) {
        case "size":
        case "length":
            return NF;
        case "count": {
            const xs = get();
            return a.length ? xs.filter((x) => T(c1(x))).length : xs.length;
        }
        case "isEmpty":
            return get().length === 0;
        case "isNotEmpty":
            return get().length > 0;
        case "any": {
            const xs = get();
            return a.length ? xs.some((x) => T(c1(x))) : xs.length > 0;
        }
        case "all":
            return get().every((x) => T(c1(x)));
        case "none": {
            const xs = get();
            return a.length ? !xs.some((x) => T(c1(x))) : xs.length === 0;
        }
        case "contains":
            return get().some((x) => I.eq(x, a[0]));
        case "containsAll":
            return items(I, a[0]).every((y) => get().some((x) => I.eq(x, y)));
        case "first":
        case "last": {
            const xs = get();
            if (a.length) {
                const hit = name === "first" ? xs.find((x) => T(c1(x))) : [...xs].reverse().find((x) => T(c1(x)));
                if (hit === undefined && !xs.some((x) => T(c1(x)))) throw I.exc("NoSuchElementException", "Collection contains no element matching the predicate.");
                return hit as V;
            }
            if (!xs.length) throw empty();
            return name === "first" ? xs[0] : xs[xs.length - 1];
        }
        case "firstOrNull":
        case "find": {
            const xs = get();
            if (a.length) return xs.find((x) => T(c1(x))) ?? null;
            return xs.length ? xs[0] : null;
        }
        case "lastOrNull":
        case "findLast": {
            const xs = get();
            if (a.length) return [...xs].reverse().find((x) => T(c1(x))) ?? null;
            return xs.length ? xs[xs.length - 1] : null;
        }
        case "single": {
            const xs = a.length ? get().filter((x) => T(c1(x))) : get();
            if (xs.length === 0) throw empty();
            if (xs.length > 1) throw I.exc("IllegalArgumentException", "List has more than one element.");
            return xs[0];
        }
        case "singleOrNull": {
            const xs = a.length ? get().filter((x) => T(c1(x))) : get();
            return xs.length === 1 ? xs[0] : null;
        }
        case "getOrNull": {
            const xs = get();
            const i = a[0] as number;
            return i >= 0 && i < xs.length ? xs[i] : null;
        }
        case "getOrElse": {
            const xs = get();
            const i = a[0] as number;
            return i >= 0 && i < xs.length ? xs[i] : I.call(a[1], [i]);
        }
        case "elementAt": {
            const xs = get();
            if ((a[0] as number) < 0 || (a[0] as number) >= xs.length) throw oob(I, a[0] as number, xs.length);
            return xs[a[0] as number];
        }
        case "indexOf":
            return get().findIndex((x) => I.eq(x, a[0]));
        case "indexOfFirst":
            return get().findIndex((x) => T(c1(x)));
        case "indexOfLast": {
            const xs = get();
            for (let i = xs.length - 1; i >= 0; i--) if (T(c1(xs[i]))) return i;
            return -1;
        }
        case "map":
            return lst(get().map((x) => c1(x)));
        case "mapIndexed":
            return lst(get().map((x, i) => I.call(f, [i, x])));
        case "mapNotNull":
            return lst(get().map((x) => c1(x)).filter((x) => x !== null && x !== undefined));
        case "flatMap":
            return lst(get().flatMap((x) => items(I, c1(x))));
        case "flatten":
            return lst(get().flatMap((x) => items(I, x)));
        case "filter":
            return lst(get().filter((x) => T(c1(x))));
        case "filterNot":
            return lst(get().filter((x) => !T(c1(x))));
        case "filterIndexed":
            return lst(get().filter((x, i) => T(I.call(f, [i, x]))));
        case "filterNotNull":
            return lst(get().filter((x) => x !== null && x !== undefined));
        case "forEach":
            for (const x of get()) c1(x);
            return UNIT;
        case "forEachIndexed":
            get().forEach((x, i) => I.call(f, [i, x]));
            return UNIT;
        case "onEach":
            for (const x of get()) c1(x);
            return recv;
        case "withIndex":
            return lst(get().map((x, i) => pair(i, x)));
        case "reduce": {
            const xs = get();
            if (!xs.length) throw I.exc("UnsupportedOperationException", "Empty collection can't be reduced.");
            return xs.slice(1).reduce((acc, x) => I.call(f, [acc, x]), xs[0]);
        }
        case "reduceOrNull": {
            const xs = get();
            return xs.length ? xs.slice(1).reduce((acc, x) => I.call(f, [acc, x]), xs[0]) : null;
        }
        case "fold":
            return get().reduce((acc, x) => I.call(a[1], [acc, x]), a[0]);
        case "foldRight":
            return [...get()].reverse().reduce((acc, x) => I.call(a[1], [x, acc]), a[0]);
        case "runningFold":
        case "scan": {
            let acc = a[0];
            const out = [acc];
            for (const x of get()) {
                acc = I.call(a[1], [acc, x]);
                out.push(acc);
            }
            return lst(out);
        }
        case "runningReduce": {
            const xs = get();
            if (!xs.length) return lst([]);
            let acc = xs[0];
            const out = [acc];
            for (const x of xs.slice(1)) {
                acc = I.call(f, [acc, x]);
                out.push(acc);
            }
            return lst(out);
        }
        case "sum": {
            const xs = get();
            if (!xs.length) return 0;
            return xs.slice(1).reduce((acc, x) => I.arith("+", acc, x, I.line), xs[0]);
        }
        case "sumOf": {
            const xs = get().map((x) => c1(x));
            if (!xs.length) return 0;
            return xs.slice(1).reduce((acc, x) => I.arith("+", acc, x, I.line), xs[0]);
        }
        case "average": {
            const xs = get();
            return dbl(xs.length ? xs.reduce<number>((s, x) => s + num(x), 0) / xs.length : NaN);
        }
        case "max":
        case "min": {
            const xs = get();
            if (!xs.length) throw I.exc("NoSuchElementException");
            return xs.reduce((m, x) => ((I.cmp(x, m) > 0) === (name === "max") && I.cmp(x, m) !== 0 ? x : m));
        }
        case "maxOrNull":
        case "minOrNull": {
            const xs = get();
            if (!xs.length) return null;
            return xs.reduce((m, x) => ((I.cmp(x, m) > 0) === (name === "maxOrNull") && I.cmp(x, m) !== 0 ? x : m));
        }
        case "maxBy":
        case "minBy":
        case "maxByOrNull":
        case "minByOrNull": {
            const xs = get();
            if (!xs.length) {
                if (name.endsWith("OrNull")) return null;
                throw I.exc("NoSuchElementException");
            }
            const isMax = name.startsWith("max");
            let best = xs[0];
            let bk = c1(best);
            for (const x of xs.slice(1)) {
                const k = c1(x);
                if (isMax ? I.cmp(k, bk) > 0 : I.cmp(k, bk) < 0) {
                    best = x;
                    bk = k;
                }
            }
            return best;
        }
        case "maxOf":
        case "minOf": {
            const ks = get().map((x) => c1(x));
            if (!ks.length) throw I.exc("NoSuchElementException");
            return ks.reduce((m, x) => ((I.cmp(x, m) > 0) === (name === "maxOf") && I.cmp(x, m) !== 0 ? x : m));
        }
        case "groupBy": {
            const m = new KMap(false);
            for (const x of get()) {
                const k = c1(x);
                const key = I.keyOf(k);
                const e = m.m.get(key);
                const val = a.length > 1 ? I.call(a[1], [x]) : x;
                if (e) (e[1] as KList).items.push(val);
                else m.m.set(key, [k, new KList([val])]);
            }
            return m;
        }
        case "associateBy":
            return mkMap(I, get().map((x) => [c1(x), a.length > 1 ? I.call(a[1], [x]) : x] as [V, V]));
        case "associate":
            return mkMap(I, get().map((x) => (c1(x) as KTuple).items as [V, V]));
        case "associateWith":
            return mkMap(I, get().map((x) => [x, c1(x)] as [V, V]));
        case "partition": {
            const yes: V[] = [];
            const no: V[] = [];
            for (const x of get()) (T(c1(x)) ? yes : no).push(x);
            return pair(lst(yes), lst(no));
        }
        case "zip": {
            const xs = get();
            const ys = items(I, a[0]);
            const n = Math.min(xs.length, ys.length);
            return lst(Array.from({ length: n }, (_, i) => (a.length > 1 ? I.call(a[1], [xs[i], ys[i]]) : pair(xs[i], ys[i]))));
        }
        case "zipWithNext": {
            const xs = get();
            return lst(xs.slice(1).map((x, i) => (a.length ? I.call(f, [xs[i], x]) : pair(xs[i], x))));
        }
        case "unzip": {
            const xs = get() as KTuple[];
            return pair(lst(xs.map((p) => p.items[0])), lst(xs.map((p) => p.items[1])));
        }
        case "take":
            if ((a[0] as number) < 0) throw I.exc("IllegalArgumentException", `Requested element count ${a[0]} is less than zero.`);
            return lst(get().slice(0, a[0] as number));
        case "drop":
            return lst(get().slice(a[0] as number));
        case "takeLast":
            return lst((a[0] as number) <= 0 ? [] : get().slice(-(a[0] as number)));
        case "dropLast": {
            const xs = get();
            return lst(xs.slice(0, Math.max(0, xs.length - (a[0] as number))));
        }
        case "takeWhile": {
            const out: V[] = [];
            for (const x of get()) {
                if (!T(c1(x))) break;
                out.push(x);
            }
            return lst(out);
        }
        case "dropWhile": {
            const xs = get();
            let i = 0;
            while (i < xs.length && T(c1(xs[i]))) i++;
            return lst(xs.slice(i));
        }
        case "sorted":
            return lst([...get()].sort((x, y) => I.cmp(x, y)));
        case "sortedDescending":
            return lst([...get()].sort((x, y) => I.cmp(y, x)));
        case "sortedBy":
            return lst(
                get()
                    .map((x) => [c1(x), x] as [V, V])
                    .sort((p, q) => I.cmp(p[0], q[0]))
                    .map((p) => p[1]),
            );
        case "sortedByDescending":
            return lst(
                get()
                    .map((x) => [c1(x), x] as [V, V])
                    .sort((p, q) => I.cmp(q[0], p[0]))
                    .map((p) => p[1]),
            );
        case "sortedWith":
            return lst([...get()].sort((x, y) => Number(I.call(f, [x, y]))));
        case "reversed":
            return lst([...get()].reverse());
        case "distinct":
            return lst([...mkSet(I, get()).m.values()]);
        case "distinctBy": {
            const seen = new Set<string>();
            return lst(
                get().filter((x) => {
                    const k = I.keyOf(c1(x));
                    if (seen.has(k)) return false;
                    seen.add(k);
                    return true;
                }),
            );
        }
        case "joinToString": {
            const sep = nm(a, names, "separator", 0, ", ") as string;
            const pre = nm(a, names, "prefix", 1, "") as string;
            const post = nm(a, names, "postfix", 2, "") as string;
            const limit = nm(a, names, "limit", 3, -1) as number;
            const trunc = nm(a, names, "truncated", 4, "...") as string;
            const tr = nm(a, names, "transform", 5, undefined);
            let xs = get().map((x) => (tr instanceof KFun ? I.str(I.call(tr, [x])) : I.str(x)));
            if (limit >= 0 && xs.length > limit) xs = [...xs.slice(0, limit), trunc];
            return pre + xs.join(sep) + post;
        }
        case "windowed": {
            const xs = get();
            const size = a[0] as number;
            const step = typeof a[1] === "number" ? a[1] : 1;
            const out: V[] = [];
            for (let i = 0; i + size <= xs.length; i += step) out.push(lst(xs.slice(i, i + size)));
            return lst(out);
        }
        case "chunked": {
            const xs = get();
            const size = a[0] as number;
            const out: V[] = [];
            for (let i = 0; i < xs.length; i += size) out.push(lst(xs.slice(i, i + size)));
            return lst(a[1] ? out.map((c) => I.call(a[1], [c])) : out);
        }
        case "plus": {
            const xs = get();
            if (recv instanceof KSet) return NF;
            return lst([...xs, ...(a[0] instanceof KList || a[0] instanceof KSet ? items(I, a[0]) : [a[0]])]);
        }
        case "minus": {
            const xs = get();
            if (a[0] instanceof KList || a[0] instanceof KSet) {
                const o = items(I, a[0]);
                return lst(xs.filter((x) => !o.some((y) => I.eq(x, y))));
            }
            const i = xs.findIndex((x) => I.eq(x, a[0]));
            return lst(i < 0 ? [...xs] : [...xs.slice(0, i), ...xs.slice(i + 1)]);
        }
        case "toList":
            return lst([...get()]);
        case "toMutableList":
            return new KList([...get()], true);
        case "toSet":
            return mkSet(I, get());
        case "toMutableSet":
            return mkSet(I, get(), true);
        case "toSortedSet":
            return mkSet(I, [...get()].sort((x, y) => I.cmp(x, y)));
        case "toMap":
            return mkMap(I, get().map((x) => (x as KTuple).items as [V, V]));
        case "asSequence":
            return new KSeq(() => iterOf(I, recv));
        case "asIterable":
            return recv;
        case "slice": {
            const xs = get();
            const idx = a[0] instanceof KRange ? [...iterOf(I, a[0])] : items(I, a[0]);
            return lst(idx.map((i) => xs[i as number]));
        }
        case "intersect": {
            const o = mkSet(I, items(I, a[0]));
            return mkSet(I, get().filter((x) => o.m.has(I.keyOf(x))));
        }
        case "union":
            return mkSet(I, [...get(), ...items(I, a[0])]);
        case "subtract": {
            const o = mkSet(I, items(I, a[0]));
            return mkSet(I, get().filter((x) => !o.m.has(I.keyOf(x))));
        }
        case "iterator":
            return NF;
        case "shuffled":
            throw I.cerr("shuffled() is random, so it is not part of this game.");
        case "withDefault":
            return NF;
        case "toCharArray":
            return NF;
        case "random":
            throw I.cerr("random() is random, so it is not part of this game.");
        case "reduceRight":
            return NF;
    }
    return NF;
}
function nm(a: V[], names: Names, key: string, pos: number, def: V): V {
    const i = names.indexOf(key);
    if (i >= 0) return a[i];
    const positional = a.filter((_, j) => names[j] === undefined);
    return pos < positional.length ? positional[pos] : def;
}

// ---------- sequences (lazy) ----------
function seqCall(I: Interp, s: KSeq, name: string, a: V[], names: Names): R {
    const f = a[0];
    const T = (x: V) => x === true;
    const lazy = (g: (src: Iterator<V>) => Generator<V>) => new KSeq(() => g(s.gen()));
    switch (name) {
        case "map":
            return lazy(function* (it) {
                for (let r = it.next(); !r.done; r = it.next()) yield I.call(f, [r.value]);
            });
        case "mapIndexed":
            return lazy(function* (it) {
                let i = 0;
                for (let r = it.next(); !r.done; r = it.next()) yield I.call(f, [i++, r.value]);
            });
        case "filter":
            return lazy(function* (it) {
                for (let r = it.next(); !r.done; r = it.next()) if (T(I.call(f, [r.value]))) yield r.value;
            });
        case "filterNot":
            return lazy(function* (it) {
                for (let r = it.next(); !r.done; r = it.next()) if (!T(I.call(f, [r.value]))) yield r.value;
            });
        case "mapNotNull":
            return lazy(function* (it) {
                for (let r = it.next(); !r.done; r = it.next()) {
                    const v = I.call(f, [r.value]);
                    if (v !== null) yield v;
                }
            });
        case "flatMap":
            return lazy(function* (it) {
                for (let r = it.next(); !r.done; r = it.next()) yield* iterOf(I, I.call(f, [r.value]));
            });
        case "onEach":
            return lazy(function* (it) {
                for (let r = it.next(); !r.done; r = it.next()) {
                    I.call(f, [r.value]);
                    yield r.value;
                }
            });
        case "take":
            return lazy(function* (it) {
                let n = a[0] as number;
                while (n-- > 0) {
                    const r = it.next();
                    if (r.done) return;
                    yield r.value;
                }
            });
        case "takeWhile":
            return lazy(function* (it) {
                for (let r = it.next(); !r.done; r = it.next()) {
                    if (!T(I.call(f, [r.value]))) return;
                    yield r.value;
                }
            });
        case "drop":
            return lazy(function* (it) {
                let n = a[0] as number;
                for (let r = it.next(); !r.done; r = it.next()) {
                    if (n-- > 0) continue;
                    yield r.value;
                }
            });
        case "dropWhile":
            return lazy(function* (it) {
                let dropping = true;
                for (let r = it.next(); !r.done; r = it.next()) {
                    if (dropping && T(I.call(f, [r.value]))) continue;
                    dropping = false;
                    yield r.value;
                }
            });
        case "distinct":
            return lazy(function* (it) {
                const seen = new Set<string>();
                for (let r = it.next(); !r.done; r = it.next()) {
                    const k = I.keyOf(r.value);
                    if (!seen.has(k)) {
                        seen.add(k);
                        yield r.value;
                    }
                }
            });
        case "withIndex":
            return lazy(function* (it) {
                let i = 0;
                for (let r = it.next(); !r.done; r = it.next()) yield pair(i++, r.value);
            });
        case "zip":
            return lazy(function* (it) {
                const other = iterOf(I, a[0]);
                for (let r = it.next(); !r.done; r = it.next()) {
                    const o = other.next();
                    if (o.done) return;
                    yield pair(r.value, o.value);
                }
            });
        case "asSequence":
            return s;
        case "first":
        case "firstOrNull":
        case "find": {
            const it = s.gen();
            for (let r = it.next(); !r.done; r = it.next()) if (!a.length || T(I.call(f, [r.value]))) return r.value;
            if (name === "first" && !a.length) throw I.exc("NoSuchElementException", "Sequence is empty.");
            if (name === "first") throw I.exc("NoSuchElementException", "Sequence contains no element matching the predicate.");
            return null;
        }
        case "any": {
            const it = s.gen();
            for (let r = it.next(); !r.done; r = it.next()) if (!a.length || T(I.call(f, [r.value]))) return true;
            return false;
        }
        case "all": {
            const it = s.gen();
            for (let r = it.next(); !r.done; r = it.next()) if (!T(I.call(f, [r.value]))) return false;
            return true;
        }
        case "none": {
            const it = s.gen();
            for (let r = it.next(); !r.done; r = it.next()) if (!a.length || T(I.call(f, [r.value]))) return false;
            return true;
        }
        case "forEach": {
            const it = s.gen();
            for (let r = it.next(); !r.done; r = it.next()) I.call(f, [r.value]);
            return UNIT;
        }
        case "toString":
            return "kotlin.sequences.Sequence";
        case "iterator":
            return NF;
    }
    // everything else is a terminal operation: run the sequence into a list first
    const all = new KList([...iterOf(I, s)]);
    return collCall(I, all, name, a, names);
}

// ---------- global functions ----------
const cmpFn = (I: Interp, g: (x: V, y: V) => number) => new KFun({ native: (args) => g(args[0], args[1]) });

export function globalCall(I: Interp, name: string, a: V[], names: Names, node: N, sc: Scope): R {
    void node;
    const lst = (x: V[], mutable = false) => new KList(x, mutable);
    switch (name) {
        case "println":
            I.print((a.length ? I.str(a[0]) : "") + "\n");
            return UNIT;
        case "print":
            I.print(I.str(a[0]));
            return UNIT;
        case "readLine":
            return I.readLine();
        case "readln": {
            const l = I.readLine();
            if (l === null) throw I.exc("RuntimeException", "EOF has already been reached");
            return l;
        }
        case "readlnOrNull":
            return I.readLine();
        case "listOf":
            return lst(a);
        case "mutableListOf":
        case "arrayListOf":
        case "ArrayList":
        case "LinkedList":
        case "ArrayDeque":
            return lst(a.length === 1 && (a[0] instanceof KList || a[0] instanceof KSet) && name !== "mutableListOf" && name !== "arrayListOf" ? [...items(I, a[0])] : name === "arrayListOf" || name === "mutableListOf" ? a : [], true);
        case "emptyList":
            return lst([]);
        case "listOfNotNull":
            return lst(a.filter((x) => x !== null));
        case "setOf":
        case "linkedSetOf":
            return mkSet(I, a);
        case "emptySet":
            return mkSet(I, []);
        case "mutableSetOf":
        case "hashSetOf":
        case "HashSet":
        case "LinkedHashSet":
        case "TreeSet":
            return mkSet(I, name === "mutableSetOf" || name === "hashSetOf" ? a : a[0] instanceof KList || a[0] instanceof KSet ? items(I, a[0]) : [], true);
        case "mapOf":
        case "linkedMapOf":
            return mkMap(I, a.map((p) => (p as KTuple).items as [V, V]));
        case "emptyMap":
            return mkMap(I, []);
        case "mutableMapOf":
        case "hashMapOf":
        case "HashMap":
        case "LinkedHashMap":
        case "TreeMap":
            return mkMap(I, name === "mutableMapOf" || name === "hashMapOf" ? a.map((p) => (p as KTuple).items as [V, V]) : [], true);
        case "sortedMapOf":
            return mkMap(I, a.map((p) => (p as KTuple).items as [V, V]).sort((x, y) => I.cmp(x[0], y[0])), true);
        case "arrayOf":
        case "intArrayOf":
        case "doubleArrayOf":
        case "charArrayOf":
        case "booleanArrayOf":
        case "longArrayOf":
            return new KList(a, true, true);
        case "emptyArray":
            return new KList([], true, true);
        case "IntArray":
        case "DoubleArray":
        case "BooleanArray":
        case "LongArray":
        case "CharArray": {
            const n = a[0] as number;
            const z: V = name === "IntArray" ? 0 : name === "DoubleArray" ? dbl(0) : name === "LongArray" ? BigInt(0) : name === "CharArray" ? new KC(0) : false;
            return new KList(a.length > 1 ? Array.from({ length: n }, (_, i) => I.call(a[1], [i])) : Array(n).fill(z), true, true);
        }
        case "Array":
        case "List":
        case "MutableList": {
            const n = a[0] as number;
            return new KList(
                Array.from({ length: n }, (_, i) => I.call(a[1], [i])),
                name !== "List",
                name === "Array",
            );
        }
        case "Pair":
            return pair(a[0], a[1]);
        case "Triple":
            return new KTuple([a[0], a[1], a[2]], "Triple");
        case "StringBuilder": {
            const b = new KSB();
            if (typeof a[0] === "string") b.s = a[0];
            return b;
        }
        case "buildString": {
            const b = new KSB();
            I.call(a[0], [], b);
            return b.s;
        }
        case "buildList": {
            const l = new KList([], true);
            I.call(a[0], [], l);
            return new KList(l.items);
        }
        case "buildMap": {
            const m = new KMap(true);
            I.call(a[0], [], m);
            return mkMap(I, [...m.m.values()]);
        }
        case "require":
        case "check": {
            if (a[0] === true) return UNIT;
            const msg = a.length > 1 ? I.str(I.call(a[1], [])) : name === "require" ? "Failed requirement." : "Check failed.";
            throw I.exc(name === "require" ? "IllegalArgumentException" : "IllegalStateException", msg);
        }
        case "requireNotNull":
        case "checkNotNull": {
            if (a[0] !== null && a[0] !== undefined) return a[0];
            const msg = a.length > 1 ? I.str(I.call(a[1], [])) : name === "requireNotNull" ? "Required value was null." : "Required value was null.";
            throw I.exc(name === "requireNotNull" ? "IllegalArgumentException" : "IllegalStateException", msg);
        }
        case "error":
            throw I.exc("IllegalStateException", I.str(a[0]));
        case "TODO":
            throw I.exc("NotImplementedError", a.length ? "An operation is not implemented: " + I.str(a[0]) : "An operation is not implemented.");
        case "assert":
            if (a[0] !== true) throw I.exc("IllegalStateException", "Assertion failed");
            return UNIT;
        case "repeat": {
            for (let i = 0; i < (a[0] as number); i++) I.call(a[1], [i]);
            return UNIT;
        }
        case "with":
            return I.call(a[1], [], a[0]);
        case "run":
            return I.call(a[0], [], undefined);
        case "lazy":
            return new LazyV(a[a.length - 1] as KFun);
        case "maxOf":
        case "minOf": {
            if (a.length < 2) return NF;
            return a.reduce((m, x) => ((I.cmp(x, m) > 0) === (name === "maxOf") && I.cmp(x, m) !== 0 ? x : m));
        }
        case "to":
            return NF;
        case "compareBy":
        case "compareByDescending": {
            const sign = name === "compareBy" ? 1 : -1;
            const sels = a;
            return cmpFn(I, (x, y) => {
                for (const s of sels) {
                    const c = I.cmp(I.call(s, [x]), I.call(s, [y]));
                    if (c) return c * sign;
                }
                return 0;
            });
        }
        case "naturalOrder":
            return cmpFn(I, (x, y) => I.cmp(x, y));
        case "reverseOrder":
            return cmpFn(I, (x, y) => I.cmp(y, x));
        case "Comparator":
            return a[0];
        case "sequenceOf":
            return new KSeq(() => a[Symbol.iterator]());
        case "generateSequence": {
            const hasSeed = a.length === 2;
            const next = a[a.length - 1];
            return new KSeq(function* () {
                let cur: V = hasSeed ? a[0] : I.call(a[0], []);
                while (cur !== null && cur !== undefined) {
                    yield cur;
                    cur = hasSeed ? I.call(next, [cur]) : I.call(a[0], []);
                }
            } as any);
        }
        case "runCatching":
            return runCatching(I, () => I.call(a[0], []));
        case "TimeoutCancellationException":
            return NF;
        case "runBlocking":
            return I.scoped(a[a.length - 1]);
        case "coroutineScope":
        case "supervisorScope":
            return I.scoped(a[0]);
        case "withContext":
            return I.scoped(a[a.length - 1]);
        case "launch":
            return I.launch(a[a.length - 1], false);
        case "async":
            return I.launch(a[a.length - 1], true);
        case "delay":
            I.delay(Number(a[0]));
            return UNIT;
        case "yield":
            I.flush();
            return UNIT;
        case "measureTimeMillis": {
            const t0 = I.clock;
            I.call(a[0], []);
            return BigInt(I.clock - t0);
        }
        case "joinAll":
            for (const j of a) I.join(j as KJob);
            return UNIT;
        case "awaitAll": {
            const js = a.length === 1 && a[0] instanceof KList ? (a[0].items as KJob[]) : (a as KJob[]);
            return new KList(js.map((j) => (I.join(j), j.error ? (() => { throw new Thrown(j.error!, I.line); })() : j.value)));
        }
        case "Result":
            return NF;
        case "String":
            return a[0] instanceof KList ? (a[0].items as V[]).map((c) => I.str(c)).join("") : NF;
        case "Char":
            return new KC(a[0] as number);
        case "maxOfOrNull":
            return NF;
        case "abs":
        case "max":
        case "min":
        case "sqrt":
        case "pow":
        case "floor":
        case "ceil":
        case "round":
        case "truncate":
        case "sin":
        case "cos":
        case "tan":
        case "atan":
        case "atan2":
        case "asin":
        case "acos":
        case "exp":
        case "ln":
        case "log":
        case "log10":
        case "log2":
        case "hypot":
        case "cbrt":
        case "sign": {
            const r = mathCall(I, name, a);
            return r;
        }
    }
    void sc;
    return NF;
}

export { runCatching };
