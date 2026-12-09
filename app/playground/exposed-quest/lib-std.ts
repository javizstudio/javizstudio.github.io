// Exposed Quest: the parts of Kotlin's standard library the game understands: println, lists, strings, numbers,
// pairs, exceptions and the operators between plain values.

import { NF, type Args, type Session } from "./interp";
import { execQuery, sqlArith } from "./lib-dsl";
import { compileErr, isObj, kEq, kStr, typeName, type Dbl, type FnV, type Value } from "./model";

const EXC = new Set(["Exception", "RuntimeException", "IllegalStateException", "IllegalArgumentException", "Throwable", "ArithmeticException", "NoSuchElementException"]);

/** println, listOf and friends. Without `a` it only answers "is this a name I know" (none are plain values). */
export function stdGlobal(name: string, a?: Args, s?: Session, line = 0): Value | typeof NF {
    if (!a || !s) return NF;
    const p = a.pos;
    switch (name) {
        case "println":
            s.stdout.push(p.length ? kStr(p[0]) : "");
            return undefined;
        case "print":
            s.stdout.push(kStr(p[0]));
            return undefined;
        case "listOf":
        case "mutableListOf":
        case "arrayListOf":
        case "setOf":
            return name === "setOf" ? p.filter((x, i) => p.findIndex((y) => kEq(x, y)) === i) : [...p];
        case "emptyList":
            return [];
        case "error":
            throw s.rt("java.lang.IllegalStateException", kStr(p[0]), line);
        default:
            if (EXC.has(name)) return { t: "exc", type: name, message: p.length ? kStr(p[0]) : "" };
            return NF;
    }
}

const isFn = (v: Value): v is FnV => isObj(v) && !Array.isArray(v) && v.t === "fn";

/** A list view of anything you can loop over */
export function asList(s: Session, v: Value): Value[] | null {
    if (Array.isArray(v)) return v;
    if (isObj(v)) {
        if (v.t === "iter") return v.load();
        if (v.t === "query") return execQuery(s, v.s);
        if (v.t === "range") return Array.from({ length: Math.max(0, v.to - v.from + 1) }, (_, i) => v.from + i);
    }
    return null;
}

export function stdMember(s: Session, obj: Value, name: string): Value | typeof NF {
    void s;
    if (typeof obj === "string" && name === "length") return obj.length;
    if (Array.isArray(obj) && name === "size") return obj.length;
    if (isObj(obj)) {
        if (obj.t === "pair") {
            if (name === "first") return obj.a;
            if (name === "second") return obj.b;
        }
        if (obj.t === "exc" && name === "message") return obj.message;
        if (obj.t === "eid" && name === "value") return obj.v;
        if (obj.t === "iter" && name === "size") return obj.load().length;
    }
    return NF;
}

const num = (v: Value): number => (typeof v === "number" ? v : isObj(v) && v.t === "dbl" ? v.v : NaN);

export function stdInvoke(s: Session, recv: Value, name: string, a: Args, line: number): Value | typeof NF {
    const p = a.pos;
    const f = p[p.length - 1];
    const call = (x: Value, y?: Value): Value => (isFn(f) ? s.callFn(f, y === undefined ? [x] : [x, y]) : undefined);
    if (name === "let" && isFn(f)) return s.callFn(f, [recv]);
    if (name === "toString" && !p.length) return kStr(recv);
    if (typeof recv === "string") {
        switch (name) {
            case "uppercase":
                return recv.toUpperCase();
            case "lowercase":
                return recv.toLowerCase();
            case "trim":
                return recv.trim();
            case "startsWith":
                return recv.startsWith(kStr(p[0]));
            case "contains":
                return recv.includes(kStr(p[0]));
            case "isEmpty":
                return recv.length === 0;
            case "toInt":
                return Number.parseInt(recv, 10);
        }
        return NF;
    }
    if (typeof recv === "number") {
        if (name === "toDouble") return { t: "dbl", v: recv };
        if (name === "toInt" || name === "toLong") return recv;
        return NF;
    }
    if (isObj(recv) && !Array.isArray(recv) && recv.t === "dbl") {
        if (name === "toInt") return Math.trunc(recv.v);
        if (name === "toDouble") return { t: "dbl", v: recv.v };
        return NF;
    }
    const list = asList(s, recv);
    if (!list) return NF;
    if (Array.isArray(recv)) {
        if (name === "add") {
            recv.push(p[0]);
            return true;
        }
        if (name === "addAll" && Array.isArray(p[0])) {
            recv.push(...p[0]);
            return true;
        }
        if (name === "toMutableList") return [...recv];
    }
    switch (name) {
        case "toList":
        case "toSet":
            return [...list];
        case "map":
            return list.map((x) => call(x));
        case "mapNotNull":
            return list.map((x) => call(x)).filter((x) => x !== null);
        case "flatMap":
            return list.flatMap((x) => (call(x) as Value[]) ?? []);
        case "forEach":
            list.forEach((x) => call(x));
            return undefined;
        case "forEachIndexed":
            list.forEach((x, i) => (isFn(f) ? s.callFn(f, [i, x]) : undefined));
            return undefined;
        case "filter":
            return list.filter((x) => call(x) === true);
        case "filterNot":
            return list.filter((x) => call(x) !== true);
        case "first":
            if (!list.length) throw s.rt("java.util.NoSuchElementException", "Collection is empty.", line);
            return isFn(f) ? (list.find((x) => call(x) === true) ?? null) : list[0];
        case "firstOrNull":
            return (isFn(f) ? list.find((x) => call(x) === true) : list[0]) ?? null;
        case "last":
            if (!list.length) throw s.rt("java.util.NoSuchElementException", "List is empty.", line);
            return list[list.length - 1];
        case "lastOrNull":
            return list[list.length - 1] ?? null;
        case "single":
            if (list.length !== 1) throw s.rt(list.length ? "java.lang.IllegalArgumentException" : "java.util.NoSuchElementException", list.length ? "Collection has more than one element." : "Collection is empty.", line);
            return list[0];
        case "singleOrNull":
            return list.length === 1 ? list[0] : null;
        case "count":
            return isFn(f) ? list.filter((x) => call(x) === true).length : list.length;
        case "isEmpty":
            return list.length === 0;
        case "isNotEmpty":
            return list.length > 0;
        case "any":
            return isFn(f) ? list.some((x) => call(x) === true) : list.length > 0;
        case "all":
            return list.every((x) => call(x) === true);
        case "none":
            return isFn(f) ? !list.some((x) => call(x) === true) : list.length === 0;
        case "contains":
            return list.some((x) => kEq(x, p[0]));
        case "distinct":
            return list.filter((x, i) => list.findIndex((y) => kEq(x, y)) === i);
        case "take":
            return list.slice(0, num(p[0]));
        case "sorted":
            return [...list].sort((x, y) => (num(x) - num(y)) || kStr(x).localeCompare(kStr(y)));
        case "sortedBy":
        case "sortedByDescending": {
            const keyed = list.map((x) => ({ x, k: call(x) }));
            const cmp = (x: Value, y: Value) => (typeof x === "string" && typeof y === "string" ? x.localeCompare(y) : num(x) - num(y));
            keyed.sort((m, n) => (name === "sortedBy" ? 1 : -1) * cmp(m.k, n.k));
            return keyed.map((m) => m.x);
        }
        case "sumOf": {
            const parts = list.map((x) => call(x));
            const dbl = parts.some((x) => isObj(x) && !Array.isArray(x) && x.t === "dbl");
            const total = parts.reduce((n: number, x) => n + num(x), 0);
            return dbl ? ({ t: "dbl", v: total } as Dbl) : total;
        }
        case "joinToString": {
            const sep = typeof a.named.separator === "string" ? a.named.separator : typeof p[0] === "string" ? p[0] : ", ";
            return list.map((x) => (isFn(f) && p.length > 0 && f === p[p.length - 1] && typeof p[0] !== "string" ? kStr(call(x)) : kStr(x))).join(sep);
        }
    }
    return NF;
}

/** Operators between plain values (and the cases where a column is used with a Kotlin operator by mistake) */
export function stdBinary(s: Session, op: string, l: Value, r: Value, line: number, trusted: boolean | undefined): Value {
    const isSql = (v: Value) => isObj(v) && !Array.isArray(v) && v.t === "sql";
    if (op === "in") {
        const list = asList(s, r);
        if (!list) throw compileErr(`Operator 'in' cannot be applied to ${typeName(r)}.`, line);
        return list.some((x) => kEq(x, l));
    }
    if (op === "..") {
        if (typeof l === "number" && typeof r === "number") return { t: "range", from: l, to: r };
        throw compileErr("Ranges like 1..5 need two Int numbers.", line);
    }
    if (isSql(l) || isSql(r)) {
        if (op === "+" || op === "-" || op === "*") return sqlArith(s, op, l, r, line, trusted);
        const nice: Record<string, string> = { "<": "less", ">": "greater", "<=": "lessEq", ">=": "greaterEq" };
        throw compileErr(`Operator '${op}' cannot be applied to '${typeName(l)}' and '${typeName(r)}'. In Exposed, compare columns with infix functions: ${nice[op] ? `Users.age ${nice[op]} 18` : "eq, neq, less, greater ..."}.`, line);
    }
    if (op === "+" && (typeof l === "string" || typeof r === "string")) return kStr(l) + kStr(r);
    if (op === "+" && Array.isArray(l)) return Array.isArray(r) ? [...l, ...r] : [...l, r];
    const [x, y] = [num(l), num(r)];
    if (Number.isNaN(x) || Number.isNaN(y)) {
        if (typeof l === "string" && typeof r === "string" && ["<", ">", "<=", ">="].includes(op)) return op === "<" ? l < r : op === ">" ? l > r : op === "<=" ? l <= r : l >= r;
        throw compileErr(`Operator '${op}' cannot be applied to '${typeName(l)}' and '${typeName(r)}'.`, line);
    }
    const dbl = !(typeof l === "number" && typeof r === "number");
    const out = op === "+" ? x + y : op === "-" ? x - y : op === "*" ? x * y : op === "/" ? (dbl ? x / y : Math.trunc(x / y)) : op === "%" ? x % y : undefined;
    if (out !== undefined) return dbl ? ({ t: "dbl", v: out } as Dbl) : out;
    return op === "<" ? x < y : op === ">" ? x > y : op === "<=" ? x <= y : x >= y;
}
