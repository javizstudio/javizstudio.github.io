// The built-in tools: text, list and number methods, Math, Object, JSON, console.
// Everything is a whitelist. Nothing reaches the real JavaScript prototype chain.

import { ZeroError } from "./errors";
import { showArgs } from "./inspect";
import { isFn, Namespace, NativeFn, newObject, UserFn, type Value } from "./values";

export type Host = {
    call: (f: Value, args: Value[]) => Value;
    toStr: (v: Value) => string;
    toNum: (v: Value) => number;
    line: () => number;
    log: (text: string, args: Value[]) => void;
};

const LIMIT = 1_000_000;

export function bad(h: Host, message: string, means: string): never {
    throw new ZeroError("wrong-use", h.line(), message, means);
}

function needFn(h: Host, f: Value, method: string): void {
    if (!isFn(f)) bad(h, `${method} needs a function inside its brackets, but it got ${typeof f === "string" ? "text" : String(f)}.`, `Methods like ${method} run your function once for each item. Give it a function, for example ${method}(item => item * 2).`);
}

function guardSize(h: Host, n: number) {
    if (!(n <= LIMIT)) bad(h, "That would make something far too big for this little course computer.", "Use smaller numbers. Real computers can handle big sizes, but this practice area keeps things small.");
}

type StrFn = (s: string, a: Value[], h: Host) => Value;
type ArrFn = (a: Value[], x: Value[], h: Host) => Value;
type NumFn = (n: number, a: Value[], h: Host) => Value;

const str = (h: Host, v: Value) => h.toStr(v);

export const STR_METHODS: Record<string, StrFn> = {
    toUpperCase: (s) => s.toUpperCase(),
    toLowerCase: (s) => s.toLowerCase(),
    trim: (s) => s.trim(),
    trimStart: (s) => s.trimStart(),
    trimEnd: (s) => s.trimEnd(),
    includes: (s, a, h) => s.includes(str(h, a[0])),
    startsWith: (s, a, h) => s.startsWith(str(h, a[0])),
    endsWith: (s, a, h) => s.endsWith(str(h, a[0])),
    indexOf: (s, a, h) => s.indexOf(str(h, a[0])),
    lastIndexOf: (s, a, h) => s.lastIndexOf(str(h, a[0])),
    slice: (s, a) => s.slice(a[0], a[1]),
    substring: (s, a) => s.substring(a[0], a[1]),
    charAt: (s, a) => s.charAt(a[0] ?? 0),
    at: (s, a) => s.at(a[0] ?? 0),
    concat: (s, a, h) => s + a.map((x) => str(h, x)).join(""),
    repeat: (s, a, h) => {
        const n = h.toNum(a[0] ?? 0);
        guardSize(h, s.length * n);
        return s.repeat(n);
    },
    padStart: (s, a, h) => {
        guardSize(h, h.toNum(a[0]));
        return s.padStart(h.toNum(a[0]), a[1] === undefined ? " " : str(h, a[1]));
    },
    padEnd: (s, a, h) => {
        guardSize(h, h.toNum(a[0]));
        return s.padEnd(h.toNum(a[0]), a[1] === undefined ? " " : str(h, a[1]));
    },
    split: (s, a, h) => {
        if (a[0] !== undefined && typeof a[0] !== "string") bad(h, "split needs a piece of text to cut at, like split(\",\").", "split cuts text into a list at every place where the given text appears.");
        return a[0] === undefined ? [s] : s.split(a[0]);
    },
    replace: (s, a, h) => {
        if (typeof a[0] !== "string") bad(h, "replace needs the text to look for in quotes.", "replace(\"old\", \"new\") swaps the first old piece of text for a new one.");
        const rep = str(h, a[1]);
        return s.replace(a[0], () => rep);
    },
    replaceAll: (s, a, h) => {
        if (typeof a[0] !== "string") bad(h, "replaceAll needs the text to look for in quotes.", "replaceAll(\"old\", \"new\") swaps every old piece of text for a new one.");
        const rep = str(h, a[1]);
        return s.replaceAll(a[0], () => rep);
    },
    toString: (s: string) => s,
};

export const NUM_METHODS: Record<string, NumFn> = {
    toFixed: (n: number, a: Value[], h: Host) => {
        const d = a[0] === undefined ? 0 : h.toNum(a[0]);
        if (!(d >= 0 && d <= 20)) bad(h, "toFixed needs a number of decimals from 0 to 20.", "toFixed(2) shows two digits after the decimal point, like 3.50.");
        return n.toFixed(d);
    },
    toString: (n: number) => String(n),
};

export const BOOL_METHODS: Record<string, (b: boolean) => Value> = { toString: (b: boolean) => String(b) };

function cmpDefault(h: Host) {
    return (a: Value, b: Value) => {
        if (a === undefined) return b === undefined ? 0 : 1;
        if (b === undefined) return -1;
        const x = h.toStr(a);
        const y = h.toStr(b);
        return x < y ? -1 : x > y ? 1 : 0;
    };
}

export const ARR_METHODS: Record<string, ArrFn> = {
    push: (a, x, h) => {
        guardSize(h, a.length + x.length);
        return a.push(...x);
    },
    pop: (a) => a.pop(),
    shift: (a) => a.shift(),
    unshift: (a, x, h) => {
        guardSize(h, a.length + x.length);
        return a.unshift(...x);
    },
    slice: (a, x) => a.slice(x[0], x[1]),
    splice: (a, x, h) => {
        if (x.length === 0) return [];
        guardSize(h, a.length + x.length);
        const start = x[0];
        return x.length === 1 ? a.splice(start) : a.splice(start, x[1], ...x.slice(2));
    },
    concat: (a, x) => {
        const out = a.slice();
        for (const v of x) {
            if (Array.isArray(v)) out.push(...v);
            else out.push(v);
        }
        return out;
    },
    join: (a, x, h) => a.map((v) => (v === null || v === undefined ? "" : h.toStr(v))).join(x[0] === undefined ? "," : h.toStr(x[0])),
    reverse: (a) => a.reverse(),
    indexOf: (a, x) => a.indexOf(x[0]),
    lastIndexOf: (a, x) => a.lastIndexOf(x[0]),
    includes: (a, x) => a.includes(x[0]),
    at: (a, x) => a.at(x[0] ?? 0),
    sort: (a, x, h) => {
        if (x[0] !== undefined) needFn(h, x[0], "sort");
        const f = x[0];
        return a.sort(f === undefined ? cmpDefault(h) : (p, q) => h.toNum(h.call(f, [p, q])) || 0);
    },
    map: (a, x, h) => {
        needFn(h, x[0], "map");
        const out: Value[] = [];
        for (let i = 0; i < a.length; i++) out.push(h.call(x[0], [a[i], i, a]));
        return out;
    },
    filter: (a, x, h) => {
        needFn(h, x[0], "filter");
        const out: Value[] = [];
        for (let i = 0; i < a.length; i++) if (h.call(x[0], [a[i], i, a])) out.push(a[i]);
        return out;
    },
    forEach: (a, x, h) => {
        needFn(h, x[0], "forEach");
        for (let i = 0; i < a.length; i++) h.call(x[0], [a[i], i, a]);
        return undefined;
    },
    find: (a, x, h) => {
        needFn(h, x[0], "find");
        for (let i = 0; i < a.length; i++) if (h.call(x[0], [a[i], i, a])) return a[i];
        return undefined;
    },
    findIndex: (a, x, h) => {
        needFn(h, x[0], "findIndex");
        for (let i = 0; i < a.length; i++) if (h.call(x[0], [a[i], i, a])) return i;
        return -1;
    },
    some: (a, x, h) => {
        needFn(h, x[0], "some");
        for (let i = 0; i < a.length; i++) if (h.call(x[0], [a[i], i, a])) return true;
        return false;
    },
    every: (a, x, h) => {
        needFn(h, x[0], "every");
        for (let i = 0; i < a.length; i++) if (!h.call(x[0], [a[i], i, a])) return false;
        return true;
    },
    reduce: (a, x, h) => {
        needFn(h, x[0], "reduce");
        let i = 0;
        let acc: Value;
        if (x.length >= 2) acc = x[1];
        else {
            if (a.length === 0) bad(h, "reduce was used on an empty list without a starting value.", "Give reduce a starting value, like reduce((sum, n) => sum + n, 0), so it knows what to answer for an empty list.");
            acc = a[0];
            i = 1;
        }
        for (; i < a.length; i++) acc = h.call(x[0], [acc, a[i], i, a]);
        return acc;
    },
    toString: (a: Value[], _x: Value[], h: Host) => a.map((v: Value) => (v === null || v === undefined ? "" : h.toStr(v))).join(","),
};
export const STRING_PROPS = ["length", ...Object.keys(STR_METHODS)];
export const ARRAY_PROPS = ["length", ...Object.keys(ARR_METHODS)];
export const NUMBER_PROPS = Object.keys(NUM_METHODS);

function fromHost(v: unknown): Value {
    if (Array.isArray(v)) return v.map(fromHost);
    if (v && typeof v === "object") {
        const o = newObject();
        for (const k of Object.keys(v)) o[k] = fromHost((v as Record<string, unknown>)[k]);
        return o;
    }
    return v;
}

function toHost(v: Value): unknown {
    if (v instanceof UserFn || v instanceof NativeFn || v instanceof Namespace) return undefined;
    if (Array.isArray(v)) return v.map((x) => (isFn(x) ? null : toHost(x)));
    if (v && typeof v === "object") {
        const o: Record<string, unknown> = {};
        for (const k of Object.keys(v)) {
            const x = toHost(v[k]);
            if (x !== undefined) o[k] = x;
        }
        return o;
    }
    return v;
}

export function makeGlobals(h: Host): Record<string, Value> {
    const fn = (name: string, f: (a: Value[]) => Value) => new NativeFn(name, f);
    const math = new Namespace("Math", {
        round: fn("round", (a) => Math.round(h.toNum(a[0]))),
        floor: fn("floor", (a) => Math.floor(h.toNum(a[0]))),
        ceil: fn("ceil", (a) => Math.ceil(h.toNum(a[0]))),
        trunc: fn("trunc", (a) => Math.trunc(h.toNum(a[0]))),
        abs: fn("abs", (a) => Math.abs(h.toNum(a[0]))),
        sign: fn("sign", (a) => Math.sign(h.toNum(a[0]))),
        sqrt: fn("sqrt", (a) => Math.sqrt(h.toNum(a[0]))),
        cbrt: fn("cbrt", (a) => Math.cbrt(h.toNum(a[0]))),
        pow: fn("pow", (a) => Math.pow(h.toNum(a[0]), h.toNum(a[1]))),
        max: fn("max", (a) => Math.max(...a.map(h.toNum))),
        min: fn("min", (a) => Math.min(...a.map(h.toNum))),
        random: fn("random", () => Math.random()),
        PI: Math.PI,
        E: Math.E,
    });
    const isNum = (v: Value) => typeof v === "number";
    const number = new NativeFn("Number", (a) => (a.length === 0 ? 0 : h.toNum(a[0])));
    number.props = {
        isInteger: fn("isInteger", (a) => Number.isInteger(a[0])),
        isNaN: fn("isNaN", (a) => isNum(a[0]) && Number.isNaN(a[0])),
        isFinite: fn("isFinite", (a) => Number.isFinite(a[0])),
        parseFloat: fn("parseFloat", (a) => parseFloat(h.toStr(a[0]))),
        parseInt: fn("parseInt", (a) => parseInt(h.toStr(a[0]), a[1])),
        MAX_SAFE_INTEGER: Number.MAX_SAFE_INTEGER,
        EPSILON: Number.EPSILON,
    };
    const object = new Namespace("Object", {
        keys: fn("keys", (a) => (a[0] !== null && typeof a[0] === "object" ? Object.keys(a[0]) : [])),
        values: fn("values", (a) => (a[0] !== null && typeof a[0] === "object" ? Object.values(a[0]) : [])),
        entries: fn("entries", (a) => (a[0] !== null && typeof a[0] === "object" ? Object.entries(a[0]).map(([k, v]) => [k, v]) : [])),
        assign: fn("assign", (a) => {
            const t = a[0];
            for (const s of a.slice(1)) if (s && typeof s === "object") for (const k of Object.keys(s)) t[k] = s[k];
            return t;
        }),
    });
    const array = new Namespace("Array", {
        isArray: fn("isArray", (a) => Array.isArray(a[0])),
        from: fn("from", (a) => {
            const src = a[0];
            let items: Value[];
            if (Array.isArray(src)) items = src.slice();
            else if (typeof src === "string") items = [...src];
            else if (src && typeof src === "object" && typeof src.length === "number") {
                guardSize(h, src.length);
                items = Array.from({ length: src.length }, () => undefined);
            } else items = [];
            if (a[1] !== undefined) {
                needFn(h, a[1], "Array.from");
                return items.map((x, i) => h.call(a[1], [x, i]));
            }
            return items;
        }),
    });
    const json = new Namespace("JSON", {
        stringify: fn("stringify", (a) => {
            const space = a[2] === undefined ? undefined : h.toNum(a[2]);
            return JSON.stringify(toHost(a[0]), null, space);
        }),
        parse: fn("parse", (a) => {
            try {
                return fromHost(JSON.parse(h.toStr(a[0])));
            } catch {
                return bad(h, "JSON.parse could not read that text.", "JSON is a way of writing data as text, with double quotes around names and text, like {\"name\": \"Sam\"}. The text you gave breaks one of its rules.");
            }
        }),
    });
    const consoleNs = new Namespace("console", {
        log: fn("log", (a) => {
            h.log(showArgs(a), a);
            return undefined;
        }),
    });
    return {
        console: consoleNs,
        Math: math,
        Number: number,
        Object: object,
        Array: array,
        JSON: json,
        String: fn("String", (a) => (a.length === 0 ? "" : h.toStr(a[0]))),
        Boolean: fn("Boolean", (a) => Boolean(a[0])),
        parseInt: fn("parseInt", (a) => parseInt(h.toStr(a[0]), a[1])),
        parseFloat: fn("parseFloat", (a) => parseFloat(h.toStr(a[0]))),
        isNaN: fn("isNaN", (a) => Number.isNaN(h.toNum(a[0]))),
        isFinite: fn("isFinite", (a) => Number.isFinite(h.toNum(a[0]))),
        undefined: undefined,
        NaN: NaN,
        Infinity: Infinity,
    };
}
