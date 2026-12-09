// Values, functions and the expression evaluator for the Terraform lab (no React here).
import { refDepth, type Expr } from "./hcl";

export const UNKNOWN: unique symbol = Symbol("known after apply");
export type Unknown = typeof UNKNOWN;

/** A Terraform set. It keeps unique items in a stable order (strings and numbers sorted). */
export class TfSet {
    items: unknown[];
    constructor(items: unknown[]) {
        const out: unknown[] = [];
        for (const it of items) if (!out.some((o) => deepEqual(o, it))) out.push(it);
        if (out.every((x) => typeof x === "string")) (out as string[]).sort();
        else if (out.every((x) => typeof x === "number")) (out as number[]).sort((a, b) => a - b);
        this.items = out;
    }
}

export class EvalError extends Error {
    constructor(
        public summary: string,
        public detail: string,
        public line: number,
        public extra: string[] = [],
        public file?: string,
    ) {
        super(summary);
    }
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof TfSet);
}

export function deepEqual(a: unknown, b: unknown): boolean {
    if (a === b) return a !== UNKNOWN;
    if (a === UNKNOWN || b === UNKNOWN) return false;
    if (a instanceof TfSet && b instanceof TfSet) return deepEqual(a.items, b.items);
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
    if (isPlainObject(a) && isPlainObject(b)) {
        const ka = Object.keys(a);
        const kb = Object.keys(b);
        return ka.length === kb.length && ka.every((k) => k in b && deepEqual(a[k], b[k]));
    }
    return false;
}

export function hasUnknown(v: unknown): boolean {
    if (v === UNKNOWN) return true;
    if (v instanceof TfSet) return v.items.some(hasUnknown);
    if (Array.isArray(v)) return v.some(hasUnknown);
    if (isPlainObject(v)) return Object.values(v).some(hasUnknown);
    return false;
}

/** Plain JSON copy: sets become arrays. */
export function plain(v: unknown): unknown {
    if (v === UNKNOWN) return null;
    if (v instanceof TfSet) return v.items.map(plain);
    if (Array.isArray(v)) return v.map(plain);
    if (isPlainObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
    return v;
}

export function typeName(v: unknown): string {
    if (v === null) return "null";
    if (v === UNKNOWN) return "dynamic";
    if (typeof v === "string") return "string";
    if (typeof v === "number") return "number";
    if (typeof v === "boolean") return "bool";
    if (v instanceof TfSet) return `set of ${v.items.length ? typeName(v.items[0]) : "dynamic"}`;
    if (Array.isArray(v)) return "tuple";
    return "object";
}

export interface Ctx {
    scope: Record<string, unknown>;
    ref(root: string, path: string[], line: number): unknown;
    readFile(p: string): string | undefined;
}

export const q = (s: string) => JSON.stringify(s);

/** Compare strings by character code, the way Terraform sorts addresses (so "." comes before "_"). */
export const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Sorted keys, like Terraform iterates maps. */
export const sortedKeys = (o: Record<string, unknown>) => Object.keys(o).sort();

// ---------------------------------------------------------------- functions

const ipToInt = (s: string): number | null => {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
    if (!m) return null;
    const p = m.slice(1).map(Number);
    if (p.some((x) => x > 255)) return null;
    return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
};
const intToIp = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");

export function cidrsubnet(prefix: string, newbits: number, netnum: number): string {
    const m = /^([\d.]+)\/(\d{1,2})$/.exec(prefix);
    const ip = m ? ipToInt(m[1]) : null;
    if (!m || ip === null || Number(m[2]) > 32) throw new Error(`Invalid value for "prefix" parameter: invalid CIDR address: ${prefix}.`);
    const p = Number(m[2]);
    if (!Number.isInteger(newbits) || newbits < 0) throw new Error(`Invalid value for "newbits" parameter: must be a whole number.`);
    if (p + newbits > 32) throw new Error(`Invalid value for "newbits" parameter: not enough remaining address space for a subnet with a prefix of ${p + newbits} bits after ${prefix}.`);
    if (!Number.isInteger(netnum) || netnum < 0 || netnum >= 2 ** newbits) throw new Error(`Invalid value for "netnum" parameter: prefix extension of ${newbits} does not accommodate a subnet numbered ${netnum}.`);
    const mask = p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0;
    const base = (ip & mask) >>> 0;
    const shift = 32 - p - newbits;
    const out = (base | ((netnum << shift) >>> 0)) >>> 0;
    return `${intToIp(out)}/${p + newbits}`;
}

function formatFn(spec: string, args: unknown[]): string {
    let ai = 0;
    return spec.replace(/%([-+0 ]*)(\d+)?(?:\.(\d+))?([sdvfqxXtT%])/g, (all, flags: string, width: string | undefined, prec: string | undefined, verb: string, off: number) => {
        if (verb === "%") return "%";
        if (ai >= args.length) throw new Error(`Invalid value for "args" parameter: not enough arguments for "${all}" at ${off}: argument count is ${args.length}.`);
        const a = args[ai++];
        let s: string;
        if (verb === "d") {
            if (typeof a !== "number" || !Number.isInteger(a)) throw new Error(`Invalid value for "args" parameter: the %d verb needs a whole number, but got ${typeName(a)}.`);
            s = String(a);
            if (flags.includes("+") && a >= 0) s = "+" + s;
        } else if (verb === "f") {
            if (typeof a !== "number") throw new Error(`Invalid value for "args" parameter: the %f verb needs a number.`);
            s = a.toFixed(prec === undefined ? 6 : Number(prec));
        } else if (verb === "x" || verb === "X") {
            s = Number(a).toString(16);
            if (verb === "X") s = s.toUpperCase();
        } else if (verb === "q") s = q(String(a));
        else if (verb === "t" || verb === "T") s = String(a);
        else s = typeof a === "string" ? a : a === null ? "null" : typeof a === "object" ? JSON.stringify(plain(a)) : String(a);
        if (width) {
            const w = Number(width);
            if (flags.includes("-")) s = s.padEnd(w);
            else s = s.padStart(w, flags.includes("0") && verb !== "s" ? "0" : " ");
        }
        return s;
    });
}

const asList = (v: unknown, fn: string): unknown[] => {
    if (Array.isArray(v)) return v;
    if (v instanceof TfSet) return v.items;
    throw new Error(`Invalid value for "${fn}" parameter: list of any single type required.`);
};
const asStr = (v: unknown, name: string): string => {
    if (typeof v === "string") return v;
    if (typeof v === "number" || typeof v === "boolean") return String(v);
    throw new Error(`Invalid value for "${name}" parameter: string required.`);
};
const asNum = (v: unknown, name: string): number => {
    if (typeof v === "number") return v;
    if (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v))) return Number(v);
    throw new Error(`Invalid value for "${name}" parameter: number required.`);
};
const asMap = (v: unknown, name: string): Record<string, unknown> => {
    if (isPlainObject(v)) return v;
    throw new Error(`Invalid value for "${name}" parameter: map of any single type required.`);
};

type Fn = { min: number; max: number; run: (a: unknown[], ctx: Ctx) => unknown };
const jsonOf = (v: unknown): string => JSON.stringify(sortObj(plain(v))).replace(/[<>&]/g, (c) => "\\u00" + c.charCodeAt(0).toString(16).padStart(2, "0"));
const sortObj = (v: unknown): unknown => (Array.isArray(v) ? v.map(sortObj) : isPlainObject(v) ? Object.fromEntries(sortedKeys(v).map((k) => [k, sortObj(v[k])])) : v);

export const FUNCS: Record<string, Fn> = {
    abs: { min: 1, max: 1, run: (a) => Math.abs(asNum(a[0], "num")) },
    ceil: { min: 1, max: 1, run: (a) => Math.ceil(asNum(a[0], "num")) },
    floor: { min: 1, max: 1, run: (a) => Math.floor(asNum(a[0], "num")) },
    max: { min: 1, max: 99, run: (a) => Math.max(...a.map((x) => asNum(x, "numbers"))) },
    min: { min: 1, max: 99, run: (a) => Math.min(...a.map((x) => asNum(x, "numbers"))) },
    upper: { min: 1, max: 1, run: (a) => asStr(a[0], "str").toUpperCase() },
    lower: { min: 1, max: 1, run: (a) => asStr(a[0], "str").toLowerCase() },
    title: { min: 1, max: 1, run: (a) => asStr(a[0], "str").replace(/(^|\s)(\S)/g, (_, s, c) => s + c.toUpperCase()) },
    trimspace: { min: 1, max: 1, run: (a) => asStr(a[0], "str").trim() },
    replace: { min: 3, max: 3, run: (a) => asStr(a[0], "str").split(asStr(a[1], "substr")).join(asStr(a[2], "replace")) },
    substr: {
        min: 3,
        max: 3,
        run: (a) => {
            const s = asStr(a[0], "str");
            let off = asNum(a[1], "offset");
            const len = asNum(a[2], "length");
            if (off < 0) off = Math.max(0, s.length + off);
            return len < 0 ? s.slice(off) : s.slice(off, off + len);
        },
    },
    join: { min: 2, max: 2, run: (a) => asList(a[1], "lists").map((x) => asStr(x, "lists")).join(asStr(a[0], "separator")) },
    split: { min: 2, max: 2, run: (a) => asStr(a[1], "str").split(asStr(a[0], "separator")) },
    format: { min: 1, max: 99, run: (a) => formatFn(asStr(a[0], "format"), a.slice(1)) },
    length: {
        min: 1,
        max: 1,
        run: (a) => {
            const v = a[0];
            if (typeof v === "string") return [...v].length;
            if (Array.isArray(v)) return v.length;
            if (v instanceof TfSet) return v.items.length;
            if (isPlainObject(v)) return Object.keys(v).length;
            throw new Error('Invalid value for "value" parameter: argument must be a string, a collection type, or a structural type.');
        },
    },
    concat: { min: 1, max: 99, run: (a) => a.flatMap((x) => asList(x, "seqs")) },
    merge: { min: 0, max: 99, run: (a) => Object.assign({}, ...a.map((x) => (x === null ? {} : asMap(x, "maps")))) },
    keys: { min: 1, max: 1, run: (a) => sortedKeys(asMap(a[0], "inputMap")) },
    values: { min: 1, max: 1, run: (a) => sortedKeys(asMap(a[0], "mapping")).map((k) => (a[0] as Record<string, unknown>)[k]) },
    lookup: {
        min: 2,
        max: 3,
        run: (a) => {
            const m = asMap(a[0], "inputMap");
            const k = asStr(a[1], "key");
            if (k in m) return m[k];
            if (a.length === 3) return a[2];
            throw new Error(`Invalid value for "inputMap" parameter: lookup failed to find key ${q(k)}.`);
        },
    },
    contains: { min: 2, max: 2, run: (a) => asList(a[0], "list").some((x) => deepEqual(x, a[1])) },
    element: {
        min: 2,
        max: 2,
        run: (a) => {
            const l = asList(a[0], "list");
            if (l.length === 0) throw new Error('Invalid value for "list" parameter: cannot use element function with an empty list.');
            const i = asNum(a[1], "index");
            return l[((i % l.length) + l.length) % l.length];
        },
    },
    toset: { min: 1, max: 1, run: (a) => new TfSet(asList(a[0], "v")) },
    tolist: { min: 1, max: 1, run: (a) => [...asList(a[0], "v")] },
    tomap: { min: 1, max: 1, run: (a) => ({ ...asMap(a[0], "v") }) },
    tostring: { min: 1, max: 1, run: (a) => asStr(a[0], "v") },
    tonumber: { min: 1, max: 1, run: (a) => asNum(a[0], "v") },
    sort: { min: 1, max: 1, run: (a) => asList(a[0], "list").map((x) => asStr(x, "list")).sort() },
    distinct: { min: 1, max: 1, run: (a) => asList(a[0], "list").filter((x, i, l) => l.findIndex((y) => deepEqual(x, y)) === i) },
    flatten: {
        min: 1,
        max: 1,
        run: (a) => {
            const f = (l: unknown[]): unknown[] => l.flatMap((x) => (Array.isArray(x) || x instanceof TfSet ? f(asList(x, "list")) : [x]));
            return f(asList(a[0], "list"));
        },
    },
    coalesce: {
        min: 1,
        max: 99,
        run: (a) => {
            const v = a.find((x) => x !== null && x !== "");
            if (v === undefined) throw new Error("no non-null, non-empty-string arguments");
            return v;
        },
    },
    zipmap: {
        min: 2,
        max: 2,
        run: (a) => {
            const k = asList(a[0], "keys");
            const v = asList(a[1], "values");
            if (k.length !== v.length) throw new Error(`Invalid value for "values" parameter: number of keys (${k.length}) does not match number of values (${v.length}).`);
            return Object.fromEntries(k.map((x, i) => [asStr(x, "keys"), v[i]]));
        },
    },
    range: {
        min: 1,
        max: 3,
        run: (a) => {
            const [start, limit, step] = a.length === 1 ? [0, asNum(a[0], "limit"), 1] : [asNum(a[0], "start"), asNum(a[1], "limit"), a[2] === undefined ? 1 : asNum(a[2], "step")];
            if (step === 0) throw new Error("step must not be zero");
            const out: number[] = [];
            for (let x = start; step > 0 ? x < limit : x > limit; x += step) out.push(x);
            return out;
        },
    },
    jsonencode: { min: 1, max: 1, run: (a) => jsonOf(a[0]) },
    cidrsubnet: { min: 3, max: 3, run: (a) => cidrsubnet(asStr(a[0], "prefix"), asNum(a[1], "newbits"), asNum(a[2], "netnum")) },
    file: {
        min: 1,
        max: 1,
        run: (a, ctx) => {
            const p = asStr(a[0], "path").replace(/^\.\//, "");
            const t = ctx.readFile(p);
            if (t === undefined) throw new Error(`Invalid value for "path" parameter: no file exists at ${p}; this function works only with files that are distributed as part of the configuration source code.`);
            return t;
        },
    },
};

// ---------------------------------------------------------------- evaluator

/** Terraform converts the strings "true" and "false" to bool, and numeric strings to numbers, where it needs them. */
const boolish = (v: unknown): unknown => (v === "true" ? true : v === "false" ? false : v);
const numish = (v: unknown): unknown => (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v)) ? Number(v) : v);

const toStr = (v: unknown, line: number): string => {
    if (typeof v === "string") return v;
    if (typeof v === "number" || typeof v === "boolean") return String(v);
    if (v === null) throw new EvalError("Invalid template interpolation value", "The expression result is null. Cannot include a null value in a string template.", line);
    throw new EvalError("Invalid template interpolation value", `Cannot include the given value in a string template: string required.`, line);
};

function applySteps(v: unknown, steps: Expr[], ctx: Ctx): unknown {
    for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        if (s.k !== "get") continue;
        if (s.splat) {
            if (v === UNKNOWN) return UNKNOWN;
            const items = v === null ? [] : Array.isArray(v) ? v : v instanceof TfSet ? v.items : [v];
            return items.map((it) => applySteps(it, steps.slice(i + 1), ctx));
        }
        if (v === UNKNOWN) return UNKNOWN;
        if (s.attr !== undefined) {
            if (v === null) throw new EvalError("Attempt to get attribute from null value", "This value is null, so it does not have any attributes.", s.line);
            if (!isPlainObject(v)) throw new EvalError("Unsupported attribute", `Can't access attributes on a primitive-typed value (${typeName(v)}).`, s.line);
            if (!(s.attr in v)) throw new EvalError("Unsupported attribute", `This object does not have an attribute named ${q(s.attr)}.`, s.line);
            v = v[s.attr];
        } else if (s.idx) {
            const k = evalExpr(s.idx, ctx);
            if (k === UNKNOWN) return UNKNOWN;
            if (Array.isArray(v)) {
                const n = typeof k === "number" ? k : typeof k === "string" && /^\d+$/.test(k) ? Number(k) : NaN;
                if (isNaN(n)) throw new EvalError("Invalid index", "The given key does not identify an element in this collection value: a number is required.", s.line);
                if (n < 0 || n >= v.length) throw new EvalError("Invalid index", `The given key does not identify an element in this collection value: the given index is ${n < 0 ? "negative" : "greater than or equal to the length of the collection"}.`, s.line);
                v = v[n];
            } else if (isPlainObject(v)) {
                const key = String(k);
                if (!(key in v)) throw new EvalError("Invalid index", "The given key does not identify an element in this collection value.", s.line);
                v = v[key];
            } else if (v instanceof TfSet) {
                throw new EvalError("Invalid index", "This value does not have any indices. A set has no order, so convert it with tolist() first.", s.line);
            } else throw new EvalError("Invalid index", "This value does not have any indices.", s.line);
        }
    }
    return v;
}

export function evalExpr(e: Expr, ctx: Ctx): unknown {
    switch (e.k) {
        case "lit":
            return e.v;
        case "tmpl": {
            if (e.parts.length === 1 && typeof e.parts[0] !== "string") return evalExpr(e.parts[0], ctx);
            let out = "";
            let unknown = false;
            for (const p of e.parts) {
                if (typeof p === "string") out += p;
                else {
                    const v = evalExpr(p, ctx);
                    if (v === UNKNOWN) unknown = true;
                    else out += toStr(v, e.line);
                }
            }
            return unknown ? UNKNOWN : out;
        }
        case "id":
            if (e.name in ctx.scope) return ctx.scope[e.name];
            return ctx.ref(e.name, [], e.line);
        case "get": {
            const steps: Expr[] = [];
            let cur: Expr = e;
            while (cur.k === "get") {
                steps.unshift(cur);
                cur = cur.base;
            }
            let v: unknown;
            let i = 0;
            if (cur.k === "id" && !(cur.name in ctx.scope)) {
                const depth = refDepth(cur.name);
                const path: string[] = [];
                while (i < steps.length && path.length < depth && steps[i].k === "get" && (steps[i] as { attr?: string }).attr !== undefined) {
                    path.push((steps[i] as { attr: string }).attr);
                    i++;
                }
                v = ctx.ref(cur.name, path, cur.line);
            } else v = evalExpr(cur, ctx);
            return applySteps(v, steps.slice(i), ctx);
        }
        case "call": {
            const f = FUNCS[e.name];
            if (!f) throw new EvalError("Call to unknown function", `There is no function named ${q(e.name)}.`, e.line);
            if (e.args.length < f.min || e.args.length > f.max) throw new EvalError(e.args.length < f.min ? "Not enough function arguments" : "Too many function arguments", `Function ${q(e.name)} expects ${f.min === f.max ? f.min : `${f.min} to ${f.max}`} argument(s). Got ${e.args.length}.`, e.line);
            const args = e.args.map((a) => evalExpr(a, ctx));
            if (args.some((a) => a === UNKNOWN)) return UNKNOWN;
            try {
                return f.run(args, ctx);
            } catch (err) {
                if (err instanceof EvalError) throw err;
                throw new EvalError("Invalid function argument", (err as Error).message, e.line, [`│     ├────────────────`, `│     │ while calling ${e.name}(${args.map((a) => JSON.stringify(plain(a))).join(", ")})`]);
            }
        }
        case "un": {
            const v = evalExpr(e.e, ctx);
            if (v === UNKNOWN) return UNKNOWN;
            if (e.op === "!") {
                if (typeof v !== "boolean") throw new EvalError("Invalid operand", "Unsuitable value for unary operand: a bool is required.", e.line);
                return !v;
            }
            if (typeof v !== "number") throw new EvalError("Invalid operand", "Unsuitable value for unary operand: a number is required.", e.line);
            return -v;
        }
        case "bin": {
            let l = evalExpr(e.l, ctx);
            if (e.op === "&&" || e.op === "||") {
                l = boolish(l);
                if (l !== UNKNOWN && typeof l !== "boolean") throw new EvalError("Invalid operand", "Unsuitable value for left operand: a bool is required.", e.line);
                if (l === (e.op === "||")) return l;
                const r = boolish(evalExpr(e.r, ctx));
                if (r !== UNKNOWN && typeof r !== "boolean") throw new EvalError("Invalid operand", "Unsuitable value for right operand: a bool is required.", e.line);
                return l === UNKNOWN || r === UNKNOWN ? UNKNOWN : r;
            }
            let r = evalExpr(e.r, ctx);
            if (l === UNKNOWN || r === UNKNOWN) return UNKNOWN;
            if (e.op === "==") return deepEqual(l, r);
            if (e.op === "!=") return !deepEqual(l, r);
            l = numish(l);
            r = numish(r);
            if (typeof l !== "number") throw new EvalError("Invalid operand", "Unsuitable value for left operand: a number is required.", e.line);
            if (typeof r !== "number") throw new EvalError("Invalid operand", "Unsuitable value for right operand: a number is required.", e.line);
            switch (e.op) {
                case "+":
                    return l + r;
                case "-":
                    return l - r;
                case "*":
                    return l * r;
                case "/":
                    return l / r;
                case "%":
                    return l % r;
                case "<":
                    return l < r;
                case ">":
                    return l > r;
                case "<=":
                    return l <= r;
                default:
                    return l >= r;
            }
        }
        case "cond": {
            const c = boolish(evalExpr(e.c, ctx));
            if (c === UNKNOWN) return UNKNOWN;
            if (typeof c !== "boolean") throw new EvalError("Incorrect condition type", "The condition expression must be of type bool.", e.line);
            return evalExpr(c ? e.t : e.f, ctx);
        }
        case "list":
            return e.items.map((i) => evalExpr(i, ctx));
        case "obj": {
            const out: Record<string, unknown> = {};
            for (const it of e.items) {
                const k = evalExpr(it.key, ctx);
                if (k === UNKNOWN) return UNKNOWN;
                out[toStr(k, e.line)] = evalExpr(it.val, ctx);
            }
            return out;
        }
        case "for": {
            const coll = evalExpr(e.coll, ctx);
            if (coll === UNKNOWN) return UNKNOWN;
            let entries: [unknown, unknown][];
            if (Array.isArray(coll)) entries = coll.map((v, i) => [i, v]);
            else if (coll instanceof TfSet) entries = coll.items.map((v) => [v, v]);
            else if (isPlainObject(coll)) entries = sortedKeys(coll).map((k) => [k, coll[k]]);
            else throw new EvalError("Iteration over non-iterable value", `A value of type ${typeName(coll)} cannot be used as the collection in a 'for' expression.`, e.line);
            const out: unknown[] = [];
            const obj: Record<string, unknown> = {};
            for (const [k, v] of entries) {
                const inner: Ctx = { ...ctx, scope: { ...ctx.scope, [e.valVar]: v, ...(e.keyVar ? { [e.keyVar]: k } : {}) } };
                if (e.cond) {
                    const c = evalExpr(e.cond, inner);
                    if (c === UNKNOWN) return UNKNOWN;
                    if (c !== true) continue;
                }
                if (e.isObj) {
                    const kk = evalExpr(e.keyExpr!, inner);
                    if (kk === UNKNOWN) return UNKNOWN;
                    obj[toStr(kk, e.line)] = evalExpr(e.valExpr, inner);
                } else out.push(evalExpr(e.valExpr, inner));
            }
            return e.isObj ? obj : out;
        }
    }
}
