// The type model of Type Quest's small TypeScript engine: type shapes, unions, printing, identity and assignability.
// It follows the real compiler where the course needs it (unions sorted by creation order, optional properties include
// undefined, intersections are not flattened into objects) and does not try to be the whole language.
import type { TypeNode } from "./syntax";

export type Alias = { name: string; args: Type[] };
export type Prop = { name: string; type: Type; optional: boolean; readonly: boolean; method?: boolean };
export type SParam = { name: string; type: Type; optional: boolean; rest: boolean };
export type Sig = { tparams: TParamType[]; params: SParam[]; ret: Type; guard?: { index: number; type: Type } };
export type TupleElType = { type: Type; optional: boolean; rest: boolean; name?: string };
export type IndexSig = { keyName: string; key: "string" | "number"; type: Type; readonly: boolean };

type Base = { id: number; alias?: Alias; iface?: Alias; err?: boolean };
export type TParamType = Base & { k: "param"; name: string; constraint?: Type; def?: Type };
export type Type = Base &
    (
        | { k: "any" | "unknown" | "never" | "void" | "undefined" | "null" | "string" | "number" | "bigint" | "symbol" | "object" }
        | { k: "lit"; v: string | number | boolean; fresh: boolean }
        | { k: "union"; ts: Type[] }
        | { k: "inter"; ts: Type[] }
        | { k: "obj"; props: Prop[]; index?: IndexSig; fresh?: boolean }
        | { k: "array"; el: Type; ro: boolean }
        | { k: "tuple"; els: TupleElType[]; ro: boolean }
        | { k: "fn"; sig: Sig }
        | { k: "param"; name: string; constraint?: Type; def?: Type }
        | { k: "tpl"; texts: string[]; types: Type[] }
        | { k: "keyof"; type: Type }
        | { k: "index"; obj: Type; idx: Type }
        | { k: "ref"; name: string; args: Type[] }
        | { k: "defer"; node: TypeNode; env: Env; text: string }
        | { k: "infer"; name: string }
    );
export type Env = Map<string, Type>;
export type Kind = Type["k"];

// ---------- ids and constructors ----------
let counter = 100;
let litIds = new Map<string, number>();
let unionCache = new Map<string, Type>();
let arrayCache = new Map<string, Type>();
export const newId = () => counter++;
/** Start a fresh numbering. Literal types are numbered in the order they are first met, like the real compiler does. */
export function resetTypes() {
    counter = 100;
    litIds = new Map();
    unionCache = new Map();
    arrayCache = new Map();
}

const intrinsicIds: Record<string, number> = { undefined: 1, null: 2, string: 3, number: 4, bigint: 5, symbol: 6, void: 9, never: 10, object: 11, any: 12, unknown: 13 };
const intrinsics = new Map<string, Type>();
export function prim(k: "any" | "unknown" | "never" | "void" | "undefined" | "null" | "string" | "number" | "bigint" | "symbol" | "object"): Type {
    let t = intrinsics.get(k);
    if (!t) {
        t = { k, id: intrinsicIds[k] } as Type;
        intrinsics.set(k, t);
    }
    return t;
}
export const ANY = prim("any");
/** the type of something that could not be worked out (a name that does not exist): it hides follow-up errors */
export const ERR: Type = { k: "any", id: 12, err: true };
export const UNKNOWN = prim("unknown");
export const NEVER = prim("never");
export const VOID = prim("void");
export const UNDEFINED = prim("undefined");
export const NULL = prim("null");
export const STRING = prim("string");
export const NUMBER = prim("number");

const litObjs = new Map<string, Type>();
export function lit(v: string | number | boolean, fresh = false): Type {
    const key = `${typeof v}:${String(v)}`;
    let id: number;
    if (typeof v === "boolean") id = v ? 8 : 7;
    else {
        id = litIds.get(key) ?? newId();
        litIds.set(key, id);
    }
    const k2 = key + (fresh ? "!" : "") + "#" + id;
    let t = litObjs.get(k2);
    if (!t) {
        t = { k: "lit", v, fresh, id };
        litObjs.set(k2, t);
    }
    return t;
}
export const TRUE = lit(true);
export const FALSE = lit(false);
export const BOOLEAN: Type = { k: "union", ts: [FALSE, TRUE], id: 14 };

export const litBase = (t: Type): Type => (t.k === "lit" ? (typeof t.v === "string" ? STRING : typeof t.v === "number" ? NUMBER : BOOLEAN) : t);
export const isNullish = (t: Type) => t.k === "null" || t.k === "undefined";
export const isUnit = (t: Type) => t.k === "lit" || isNullish(t) || t.k === "void";

function unionKey(ts: Type[], alias?: Alias): string {
    return ts.map((t) => t.id + (t.k === "lit" && t.fresh ? "!" : "")).join(",") + (alias ? `@${alias.name}<${alias.args.map((a) => a.id).join(",")}>` : "");
}

export function mkUnion(input: Type[], alias?: Alias): Type {
    const flat: Type[] = [];
    const walk = (t: Type) => {
        if (t.k === "union") t.ts.forEach(walk);
        else flat.push(t);
    };
    input.forEach(walk);
    let sawUnknown = false;
    for (const t of flat) {
        if (t.k === "any") return ANY;
        if (t.k === "unknown") sawUnknown = true;
    }
    if (sawUnknown) return UNKNOWN;
    const seen = new Map<string, Type>();
    const hasPrim = new Set(flat.filter((t) => t.k === "string" || t.k === "number").map((t) => t.k));
    for (const t of flat) {
        if (t.k === "never") continue;
        if (t.k === "lit" && typeof t.v !== "boolean" && hasPrim.has(typeof t.v === "string" ? "string" : "number")) continue;
        let key: string;
        if (t.k === "lit") key = `lit:${typeof t.v}:${String(t.v)}`;
        else if (t.k === "obj" || t.k === "fn" || t.k === "param" || t.k === "defer" || t.k === "infer") key = `id:${t.id}`;
        else key = `k:${t.k}:${t.id}`;
        if (!seen.has(key)) seen.set(key, t);
    }
    const ts = [...seen.values()].sort((a, b) => a.id - b.id);
    if (ts.length === 0) return NEVER;
    if (ts.length === 1) return ts[0];
    const key = unionKey(ts, alias);
    const hit = unionCache.get(key);
    if (hit) return hit;
    const u: Type = { k: "union", ts, id: newId(), alias };
    unionCache.set(key, u);
    return u;
}

const primKinds = new Set(["string", "number", "bigint", "symbol", "null", "undefined", "void"]);
export function mkInter(input: Type[], alias?: Alias): Type {
    const flat: Type[] = [];
    const walk = (t: Type) => {
        if (t.k === "inter") t.ts.forEach(walk);
        else flat.push(t);
    };
    input.forEach(walk);
    if (flat.some((t) => t.k === "never")) return NEVER;
    if (flat.some((t) => t.k === "any")) return ANY;
    const parts = flat.filter((t) => t.k !== "unknown");
    if (parts.length === 0) return UNKNOWN;
    // distribute over a union
    const u = parts.find((t) => t.k === "union");
    if (u && u.k === "union") {
        const rest = parts.filter((t) => t !== u);
        return mkUnion(u.ts.map((m) => mkInter([m, ...rest])));
    }
    // `{}` adds nothing to a type that is already not null or undefined
    const isEmptyObj = (t: Type) => t.k === "obj" && t.props.length === 0 && !t.index;
    if (parts.length > 1 && parts.some(isEmptyObj)) {
        const rest = parts.filter((t) => !isEmptyObj(t));
        if (rest.some((t) => t.k === "null" || t.k === "undefined" || t.k === "void")) return NEVER;
        return mkInter(rest);
    }
    // dedupe
    const uniq: Type[] = [];
    for (const t of parts) if (!uniq.some((x) => x === t || (x.k === "lit" && t.k === "lit" && x.v === t.v) || (x.k !== "obj" && x.k !== "fn" && x.k === t.k && x.id === t.id))) uniq.push(t);
    // disjoint primitives and literals
    const units = uniq.filter((t) => t.k === "lit" || primKinds.has(t.k));
    for (let i = 0; i < units.length; i++)
        for (let j = i + 1; j < units.length; j++) {
            const a = units[i];
            const b = units[j];
            if (a.k === "lit" && b.k !== "lit" && litBase(a).k === b.k) continue;
            if (b.k === "lit" && a.k !== "lit" && litBase(b).k === a.k) continue;
            return NEVER;
        }
    // a literal swallows its own primitive
    const out = uniq.filter((t) => !((t.k === "string" || t.k === "number") && uniq.some((x) => x.k === "lit" && litBase(x).k === t.k)));
    // objects with clashing literal properties are never
    const objs = out.filter((t) => t.k === "obj");
    for (let i = 0; i < objs.length; i++)
        for (let j = i + 1; j < objs.length; j++) {
            const a = objs[i];
            const b = objs[j];
            if (a.k !== "obj" || b.k !== "obj") continue;
            for (const p of a.props) {
                const q = b.props.find((x) => x.name === p.name);
                if (q && isUnit(p.type) && isUnit(q.type) && !identical(p.type, q.type)) return NEVER;
            }
        }
    if (out.length === 1) return out[0];
    return { k: "inter", ts: out, id: newId(), alias };
}

export function mkArray(el: Type, ro = false): Type {
    const key = `${el.id}:${ro}`;
    const hit = arrayCache.get(key);
    if (hit) return hit;
    const t: Type = { k: "array", el, ro, id: newId() };
    arrayCache.set(key, t);
    return t;
}
export function mkObj(props: Prop[], index?: IndexSig, extra: Partial<{ fresh: boolean; alias: Alias; iface: Alias }> = {}): Type {
    return { k: "obj", props, index, fresh: extra.fresh, alias: extra.alias, iface: extra.iface, id: newId() };
}
export function mkFn(sig: Sig): Type {
    return { k: "fn", sig, id: newId() };
}
export function mkTuple(els: TupleElType[], ro = false): Type {
    return { k: "tuple", els, ro, id: newId() };
}
export function mkParam(name: string, constraint?: Type, def?: Type): TParamType {
    return { k: "param", name, constraint, def, id: newId() };
}
export function mkRef(name: string, args: Type[]): Type {
    const key = `ref:${name}:${args.map((a) => a.id).join(",")}`;
    const hit = arrayCache.get(key);
    if (hit) return hit;
    const t: Type = { k: "ref", name, args, id: newId() };
    arrayCache.set(key, t);
    return t;
}
/** A copy of t that remembers which type alias (or interface) it came from. Lazy members stay lazy. */
export function withAlias(t: Type, alias: Alias, kind: "alias" | "iface" = "alias"): Type {
    return Object.create(t, { id: { value: newId(), enumerable: true }, [kind]: { value: alias, enumerable: true } }) as Type;
}

/** The same type with literals made plain: "a" becomes string, and object literals lose their fresh literals too */
export function widen(t: Type): Type {
    if (t.k === "lit") return t.fresh ? litBase(t) : t;
    if (t.k === "union") return t.ts.some((m) => m.k === "lit" && m.fresh) ? mkUnion(t.ts.map(widen)) : t;
    if (t.k === "obj" && t.fresh) return mkObj(t.props.map((p) => ({ ...p, type: widen(p.type) })), t.index, { fresh: false });
    if (t.k === "array" && t.el.k !== "param") {
        const w = widen(t.el);
        return w === t.el ? t : mkArray(w, t.ro);
    }
    return t;
}
export function regular(t: Type): Type {
    if (t.k === "lit" && t.fresh) return lit(t.v, false);
    if (t.k === "union") return t.ts.some((m) => m.k === "lit" && m.fresh) ? mkUnion(t.ts.map(regular)) : t;
    return t;
}
/** Optional properties always include undefined, like in the real compiler */
export const withUndefined = (t: Type) => mkUnion([t, UNDEFINED]);
export const withoutUndefined = (t: Type) => (t.k === "union" ? mkUnion(t.ts.filter((m) => m.k !== "undefined")) : t.k === "undefined" ? NEVER : t);

// ---------- printing ----------
const quote = (s: string) => JSON.stringify(s);
const isIdent = (s: string) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s);
const propKey = (s: string) => (isIdent(s) || /^\d+$/.test(s) ? s : quote(s));

/** Show a type the way the compiler's hover does. `expand` skips the alias name at the top, like hovering a type alias. */
export function show(t: Type, expand = false): string {
    return print(t, expand, 0);
}
function paren(t: Type, s: string): string {
    if (t.k === "fn" || t.k === "keyof") return `(${s})`;
    if (t.alias && !t.iface && (t.k === "union" || t.k === "inter")) return s;
    if (t.k === "union") return s.includes(" | ") ? `(${s})` : s;
    if (t.k === "inter") return `(${s})`;
    return s;
}
function printSig(sig: Sig, arrow: " =>" | ":"): string {
    const tp = sig.tparams.length ? `<${sig.tparams.map((p) => p.name + (p.constraint ? ` extends ${print(p.constraint, false, 0)}` : "")).join(", ")}>` : "";
    const ps = sig.params.map((p, i) => {
        const g = sig.guard && sig.guard.index === i;
        void g;
        return `${p.rest ? "..." : ""}${p.name}${p.optional ? "?" : ""}: ${print(p.type, false, 0)}`;
    });
    const ret = sig.guard ? `${sig.params[sig.guard.index]?.name ?? "this"} is ${print(sig.guard.type, false, 0)}` : print(sig.ret, false, 0);
    return `${tp}(${ps.join(", ")})${arrow === " =>" ? " =>" : ":"} ${ret}`;
}
function print(t: Type, expand: boolean, depth: number): string {
    if (depth > 6) return "...";
    const named = (a: Alias) => (a.args.length ? `${a.name}<${a.args.map((x) => print(x, false, depth + 1)).join(", ")}>` : a.name);
    if (t.iface) return named(t.iface);
    if (t.alias && !expand) return named(t.alias);
    const d = depth + 1;
    switch (t.k) {
        case "lit":
            return typeof t.v === "string" ? quote(t.v) : String(t.v);
        case "union": {
            let parts = t.ts;
            const hasF = parts.some((x) => x.k === "lit" && x.v === false);
            const hasT = parts.some((x) => x.k === "lit" && x.v === true);
            const out: string[] = [];
            let boolDone = false;
            const plain = parts.filter((x) => !isNullish(x));
            for (const x of plain) {
                if (x.k === "lit" && typeof x.v === "boolean" && hasF && hasT) {
                    if (!boolDone) out.push("boolean");
                    boolDone = true;
                } else out.push(print(x, false, d) === "" ? "" : x.k === "fn" ? `(${print(x, false, d)})` : print(x, false, d));
            }
            parts = t.ts.filter((x) => x.k === "null");
            if (parts.length) out.push("null");
            if (t.ts.some((x) => x.k === "undefined")) out.push("undefined");
            return out.join(" | ");
        }
        case "inter":
            return t.ts.map((x) => (x.k === "union" && !x.alias) || x.k === "fn" ? `(${print(x, false, d)})` : print(x, false, d)).join(" & ");
        case "obj": {
            const parts: string[] = [];
            if (t.index) parts.push(`${t.index.readonly ? "readonly " : ""}[${t.index.keyName}: ${t.index.key}]: ${print(t.index.type, false, d)};`);
            for (const p of t.props) {
                const ro = p.readonly ? "readonly " : "";
                if (p.method && p.type.k === "fn") parts.push(`${ro}${propKey(p.name)}${p.optional ? "?" : ""}${printSig(p.type.sig, ":")};`);
                else parts.push(`${ro}${propKey(p.name)}${p.optional ? "?" : ""}: ${print(p.type, false, d)};`);
            }
            return parts.length ? `{ ${parts.join(" ")} }` : "{}";
        }
        case "array":
            return `${t.ro ? "readonly " : ""}${paren(t.el, print(t.el, false, d))}[]`;
        case "tuple": {
            const els = t.els.map((e) => {
                const inner = print(e.type, false, d);
                const body = e.rest ? `...${e.type.k === "array" ? inner : inner}` : inner;
                if (e.name) return `${e.rest ? "..." : ""}${e.name}${e.optional ? "?" : ""}: ${inner}`;
                return e.optional ? `${body}?` : body;
            });
            return `${t.ro ? "readonly " : ""}[${els.join(", ")}]`;
        }
        case "fn":
            return printSig(t.sig, " =>");
        case "param":
            return t.name;
        case "tpl": {
            let s = "`";
            t.texts.forEach((x, i) => {
                s += x.replace(/`/g, "\\`");
                if (i < t.types.length) s += `\${${print(t.types[i], false, d)}}`;
            });
            return s + "`";
        }
        case "keyof":
            return `keyof ${t.type.k === "union" || t.type.k === "inter" ? `(${print(t.type, false, d)})` : print(t.type, false, d)}`;
        case "index":
            return `${paren(t.obj, print(t.obj, false, d))}[${print(t.idx, false, d)}]`;
        case "ref":
            return `${t.name}<${t.args.map((x) => print(x, false, d)).join(", ")}>`;
        case "defer":
            return t.text;
        case "infer":
            return t.name;
        default:
            return t.k;
    }
}

// ---------- identity ----------
export function identical(a: Type, b: Type, seen: Set<string> = new Set()): boolean {
    if (a === b) return true;
    if (a.k !== b.k) return false;
    const key = `${a.id}/${b.id}`;
    if (seen.has(key)) return true;
    seen.add(key);
    const same = (x: Type, y: Type) => identical(x, y, seen);
    switch (a.k) {
        case "lit":
            return b.k === "lit" && a.v === b.v;
        case "union":
        case "inter": {
            const bt = (b as { ts: Type[] }).ts;
            return a.ts.length === bt.length && a.ts.every((x) => bt.some((y) => same(x, y))) && bt.every((y) => (a as { ts: Type[] }).ts.some((x) => same(x, y)));
        }
        case "obj": {
            const bo = b as Extract<Type, { k: "obj" }>;
            if (a.props.length !== bo.props.length) return false;
            if (!!a.index !== !!bo.index) return false;
            if (a.index && bo.index && (a.index.key !== bo.index.key || !same(a.index.type, bo.index.type) || a.index.readonly !== bo.index.readonly)) return false;
            return a.props.every((p) => {
                const q = bo.props.find((x) => x.name === p.name);
                return !!q && p.optional === q.optional && p.readonly === q.readonly && same(p.type, q.type);
            });
        }
        case "array":
            return a.ro === (b as typeof a).ro && same(a.el, (b as typeof a).el);
        case "tuple": {
            const bt = b as typeof a;
            return a.ro === bt.ro && a.els.length === bt.els.length && a.els.every((e, i) => e.optional === bt.els[i].optional && e.rest === bt.els[i].rest && same(e.type, bt.els[i].type));
        }
        case "fn": {
            const x = a.sig;
            const y = (b as typeof a).sig;
            if (x.tparams.length !== y.tparams.length || x.params.length !== y.params.length) return false;
            if (x.tparams.length) {
                const m: Subst = new Map(y.tparams.map((p, i) => [p, x.tparams[i]]));
                return x.params.every((p, i) => p.optional === y.params[i].optional && same(p.type, subst(y.params[i].type, m))) && same(x.ret, subst(y.ret, m));
            }
            return x.params.every((p, i) => p.optional === y.params[i].optional && p.rest === y.params[i].rest && same(p.type, y.params[i].type)) && same(x.ret, y.ret) && !!x.guard === !!y.guard;
        }
        case "tpl": {
            const bt = b as typeof a;
            return a.texts.length === bt.texts.length && a.texts.every((s, i) => s === bt.texts[i]) && a.types.every((x, i) => same(x, bt.types[i]));
        }
        case "keyof":
            return same(a.type, (b as typeof a).type);
        case "index":
            return same(a.obj, (b as typeof a).obj) && same(a.idx, (b as typeof a).idx);
        case "ref":
            return a.name === (b as typeof a).name && a.args.length === (b as typeof a).args.length && a.args.every((x, i) => same(x, (b as typeof a).args[i]));
        case "defer": {
            const bd = b as typeof a;
            if (a.node !== bd.node) return false;
            for (const [k, v] of a.env) {
                const w = bd.env.get(k);
                if (!w || !same(v, w)) return false;
            }
            return true;
        }
        case "param":
            return a.id === b.id;
        default:
            return true; // the same kind of intrinsic type
    }
}

// ---------- substitution (for generics) ----------
/** Hook set by the checker: re-evaluates a deferred type once its type parameters are known */
export type Subst = Map<Type, Type>;
export const hooks: { evalDeferred: (node: TypeNode, env: Env) => Type; index: (obj: Type, idx: Type) => Type | null; keyof: (t: Type) => Type; instNamed: (name: string, args: Type[], iface: boolean) => Type | null } = {
    instNamed: () => null,
    evalDeferred: () => ANY,
    index: () => null,
    keyof: () => NEVER,
};
export function subst(t: Type, m: Subst): Type {
    if (m.size === 0) return t;
    const named = t.iface ?? t.alias;
    if (named && named.args.length && (t.k === "obj" || t.k === "union" || t.k === "inter" || t.k === "fn")) {
        const args = named.args.map((x) => subst(x, m));
        if (args.every((x, i) => x === named.args[i])) return t;
        const r = hooks.instNamed(named.name, args, !!t.iface);
        if (r) return r;
    }
    switch (t.k) {
        case "param":
            return m.get(t) ?? t;
        case "union": {
            const ts = t.ts.map((x) => subst(x, m));
            return ts.every((x, i) => x === t.ts[i]) ? t : mkUnion(ts, t.alias && t.alias.args.length ? { name: t.alias.name, args: t.alias.args.map((x) => subst(x, m)) } : undefined);
        }
        case "inter": {
            const ts = t.ts.map((x) => subst(x, m));
            return ts.every((x, i) => x === t.ts[i]) ? t : mkInter(ts);
        }
        case "obj": {
            let changed = false;
            const props = t.props.map((p) => {
                const ty = subst(p.type, m);
                if (ty !== p.type) changed = true;
                return ty === p.type ? p : { ...p, type: ty };
            });
            const index = t.index ? { ...t.index, type: subst(t.index.type, m) } : undefined;
            if (index && index.type !== t.index!.type) changed = true;
            if (!changed) return t;
            return mkObj(props, index, { alias: t.alias && t.alias.args.length ? { name: t.alias.name, args: t.alias.args.map((x) => subst(x, m)) } : undefined, iface: t.iface ? { name: t.iface.name, args: t.iface.args.map((x) => subst(x, m)) } : undefined });
        }
        case "array": {
            const el = subst(t.el, m);
            return el === t.el ? t : mkArray(el, t.ro);
        }
        case "tuple":
            return mkTuple(t.els.map((e) => ({ ...e, type: subst(e.type, m) })), t.ro);
        case "fn": {
            const params = t.sig.params.map((p) => ({ ...p, type: subst(p.type, m) }));
            const ret = subst(t.sig.ret, m);
            return mkFn({ ...t.sig, params, ret, guard: t.sig.guard ? { index: t.sig.guard.index, type: subst(t.sig.guard.type, m) } : undefined });
        }
        case "tpl":
            return mkTpl(t.texts, t.types.map((x) => subst(x, m)));
        case "keyof":
            return hooks.keyof(subst(t.type, m));
        case "index": {
            const o = subst(t.obj, m);
            const i = subst(t.idx, m);
            return hooks.index(o, i) ?? { k: "index", obj: o, idx: i, id: newId() };
        }
        case "ref":
            return mkRef(t.name, t.args.map((x) => subst(x, m)));
        case "defer": {
            const env: Env = new Map();
            for (const [k, v] of t.env) env.set(k, subst(v, m));
            return hooks.evalDeferred(t.node, env);
        }
        default:
            return t;
    }
}

/** Does the type still mention a type parameter (or a deferred type)? */
export function isGeneric(t: Type, depth = 0): boolean {
    if (depth > 8) return false;
    switch (t.k) {
        case "param":
        case "defer":
        case "keyof":
        case "index":
            return true;
        case "union":
        case "inter":
            return t.ts.some((x) => isGeneric(x, depth + 1));
        case "array":
            return isGeneric(t.el, depth + 1);
        case "tuple":
            return t.els.some((e) => isGeneric(e.type, depth + 1));
        case "obj":
            return t.props.some((p) => isGeneric(p.type, depth + 1)) || (!!t.index && isGeneric(t.index.type, depth + 1));
        case "fn":
            return t.sig.params.some((p) => isGeneric(p.type, depth + 1)) || isGeneric(t.sig.ret, depth + 1);
        case "tpl":
            return t.types.some((x) => isGeneric(x, depth + 1));
        case "ref":
            return t.args.some((x) => isGeneric(x, depth + 1));
        default:
            return false;
    }
}

// ---------- template literal types ----------
export function mkTpl(texts: string[], types: Type[]): Type {
    // distribute unions, join literals, merge neighbours
    for (let i = 0; i < types.length; i++) {
        const ty = types[i];
        if (ty.k === "never") return NEVER;
        if (ty.k === "union") {
            const out: Type[] = [];
            for (const m of ty.ts) {
                const nt = types.slice();
                nt[i] = m;
                out.push(mkTpl(texts, nt));
            }
            return mkUnion(out);
        }
    }
    const nt: string[] = [texts[0]];
    const ntypes: Type[] = [];
    for (let i = 0; i < types.length; i++) {
        const ty = types[i];
        if (ty.k === "lit") nt[nt.length - 1] += String(ty.v) + texts[i + 1];
        else if (ty.k === "null" || ty.k === "undefined") nt[nt.length - 1] += ty.k + texts[i + 1];
        else if (ty.k === "string" && false) nt.push(texts[i + 1]);
        else {
            ntypes.push(ty);
            nt.push(texts[i + 1]);
        }
    }
    if (ntypes.length === 0) return lit(nt[0], false);
    if (ntypes.length === 1 && nt[0] === "" && nt[1] === "" && ntypes[0].k === "string") return STRING;
    return { k: "tpl", texts: nt, types: ntypes, id: newId() };
}

/** Match a string against a template type. Placeholders take the shortest match, the last one takes the rest. */
export function matchTemplate(s: string, texts: string[], onHole?: (i: number, piece: string) => void): boolean {
    if (!s.startsWith(texts[0])) return false;
    let pos = texts[0].length;
    for (let i = 1; i < texts.length; i++) {
        const next = texts[i];
        let end: number;
        if (i === texts.length - 1) {
            if (!s.endsWith(next) || s.length - next.length < pos) return false;
            end = s.length - next.length;
        } else if (next === "") end = pos + (s.length > pos ? 1 : 0) > s.length ? pos : pos + 1;
        else {
            end = s.indexOf(next, pos);
            if (end < 0) return false;
        }
        onHole?.(i - 1, s.slice(pos, end));
        pos = end + next.length;
        if (pos > s.length) return false;
    }
    return pos === s.length || texts.length === 1 ? pos === s.length : false;
}

// ---------- assignability ----------
export type Hooks2 = { props: (t: Type) => Prop[] | null };
/** Apparent properties of a type: object members, merged intersections, constraints of type parameters */
export function propsOf(t: Type): Prop[] | null {
    switch (t.k) {
        case "obj":
            return t.props;
        case "inter": {
            const out: Prop[] = [];
            for (const m of t.ts) {
                const ps = propsOf(m);
                if (!ps) continue;
                for (const p of ps) {
                    const at = out.findIndex((x) => x.name === p.name);
                    if (at < 0) out.push(p);
                    else out[at] = { ...out[at], type: mkInter([out[at].type, p.type]), optional: out[at].optional && p.optional, readonly: out[at].readonly && p.readonly };
                }
            }
            return out;
        }
        case "param":
            return t.constraint ? propsOf(t.constraint) : null;
        default:
            return null;
    }
}
export function indexOf(t: Type): IndexSig | undefined {
    if (t.k === "obj") return t.index;
    if (t.k === "inter") for (const m of t.ts) if (indexOf(m)) return indexOf(m);
    return undefined;
}

export const hooks2: { apparent: (t: Type) => Type | null } = { apparent: () => null };

function tupleMin(t: Extract<Type, { k: "tuple" }>) {
    return t.els.filter((e) => !e.optional && !e.rest).length;
}
const typeofTag = (t: Type): string => (t.k === "lit" ? typeof t.v : t.k === "tpl" ? "string" : t.k);

export function isAssignable(s: Type, t: Type, seen: Set<string> = new Set(), strictFresh = true): boolean {
    if (s === t) return true;
    if (t.k === "any" || t.k === "unknown") return true;
    if (s.k === "any") return t.k !== "never";
    if (s.k === "never") return true;
    if (t.k === "never") return false;
    const key = `${s.id}>${t.id}`;
    if (seen.has(key)) return true;
    seen.add(key);
    const rec = (a: Type, b: Type) => isAssignable(a, b, seen, strictFresh);
    if (s.k === "union") return s.ts.every((m) => rec(m, t));
    if (t.k === "union") {
        // an object literal is checked against every member of the union
        if (s.k === "obj" && s.fresh) {
            const names = new Set(t.ts.flatMap((m) => (propsOf(m) ?? []).map((p) => p.name)));
            if (strictFresh && !indexOf(t) && s.props.some((p) => !names.has(p.name)) && t.ts.every((m) => m.k === "obj" || m.k === "inter")) return false;
        }
        if (t.ts.some((m) => (s.k === "obj" && s.fresh ? isAssignable(s, m, seen, false) : rec(s, m)))) return true;
        // a type with a union-typed discriminant can be split: { k: "a" | "b" } to { k: "a" } | { k: "b" }
        if (s.k === "obj") {
            const disc = s.props.find((p) => p.type.k === "union" && p.type.ts.every(isUnit));
            if (disc && disc.type.k === "union" && disc.type.ts.length <= 25) return disc.type.ts.every((v) => rec({ ...s, props: s.props.map((p) => (p === disc ? { ...p, type: v } : p)), id: newId() } as Type, t));
        }
        return false;
    }
    if (t.k === "inter") {
        if (s.k === "obj" && s.fresh && strictFresh) {
            const names = new Set(t.ts.flatMap((m) => (propsOf(m) ?? []).map((p) => p.name)));
            if (!indexOf(t) && s.props.some((p) => !names.has(p.name))) return false;
        }
        return t.ts.every((m) => isAssignable(s, m, seen, false));
    }
    if (s.k === "inter") {
        if (s.ts.some((m) => rec(m, t))) return true;
        const ps = propsOf(s);
        if (ps && (t.k === "obj")) return rec(mkObj(ps, indexOf(s)), t);
        return false;
    }
    if (s.k === "param") {
        if (t.k === "param" && s.id === t.id) return true;
        return !!s.constraint && rec(s.constraint, t);
    }
    if (s.k === "index" || s.k === "keyof" || s.k === "defer") {
        if (identical(s, t)) return true;
        if (s.k === "index") {
            const c = indexConstraint(s);
            return !!c && rec(c, t);
        }
        if (s.k === "keyof") return t.k === "string" || t.k === "number" ? false : false;
        return false;
    }
    if (t.k === "param" || t.k === "index" || t.k === "keyof" || t.k === "defer") return identical(s, t);
    if (t.k === "infer" || s.k === "infer") return true;
    switch (t.k) {
        case "string":
        case "number":
        case "bigint":
        case "symbol":
            return typeofTag(s) === t.k;
        case "undefined":
        case "null":
            return s.k === t.k;
        case "void":
            return s.k === "void" || s.k === "undefined";
        case "object":
            return s.k === "obj" || s.k === "array" || s.k === "tuple" || s.k === "fn" || s.k === "object" || s.k === "ref";
        case "lit":
            return s.k === "lit" && s.v === t.v;
        case "tpl": {
            if (s.k === "lit" && typeof s.v === "string") return templateAccepts(s.v, t, rec);
            if (s.k === "tpl") return identical(s, t) || tplSubtype(s, t, rec);
            return false;
        }
        case "ref":
            if (s.k === "ref" && s.name === t.name) return s.args.every((a, i) => rec(a, t.args[i]));
            return false;
        case "array": {
            if (s.k === "array") return (t.ro || !s.ro) && rec(s.el, t.el);
            if (s.k === "tuple") return (t.ro || !s.ro) && s.els.every((e) => rec(e.type, t.el));
            return false;
        }
        case "tuple": {
            if (s.k !== "tuple") return false;
            if (!t.ro && s.ro) return false;
            const sMin = tupleMin(s);
            const tMin = tupleMin(t);
            const sRest = s.els.some((e) => e.rest);
            const tRest = t.els.some((e) => e.rest);
            if (sRest && !tRest) return false;
            if (sMin < tMin) return false;
            const tMax = tRest ? Infinity : t.els.length;
            const sMax = sRest ? Infinity : s.els.length;
            if (sMax > tMax) return false;
            for (let i = 0; i < s.els.length; i++) {
                const te = t.els[Math.min(i, t.els.length - 1)];
                if (!te) return false;
                const tel = te.rest && te.type.k === "array" ? te.type.el : te.type;
                const se = s.els[i];
                const sel = se.rest && se.type.k === "array" ? se.type.el : se.type;
                if (!rec(sel, tel)) return false;
            }
            return true;
        }
        case "fn": {
            const sf = s.k === "fn" ? s : s.k === "obj" ? null : null;
            if (!sf) return false;
            return sigAssignable(sf.sig, t.sig, rec);
        }
        case "obj": {
            let src: Type = s;
            if (s.k === "lit" || s.k === "tpl" || s.k === "string" || s.k === "number" || s.k === "array" || s.k === "tuple" || s.k === "ref" || s.k === "fn") {
                const ap = hooks2.apparent(s);
                if (!ap) return t.props.length === 0 && !t.index;
                src = ap;
            }
            if (src.k === "void" || src.k === "undefined" || src.k === "null" || src.k === "unknown") return false;
                if (src.k === "object") return t.props.length === 0 && !t.index;
            if (src.k === "lit") return false;
            const sp = propsOf(src);
            if (!sp) return t.props.length === 0 && !t.index;
            for (const p of t.props) {
                const q = sp.find((x) => x.name === p.name);
                if (!q) {
                    if (p.optional) continue;
                    // arrays and strings have members that are not in `props`
                    const ap = hooks2.apparent(src);
                    const ap2 = ap && propsOf(ap)?.find((x) => x.name === p.name);
                    if (ap2 && rec(ap2.type, p.type)) continue;
                    return false;
                }
                if (q.optional && !p.optional) return false;
                const bivariant = !!(q.method || p.method);
                if (!(bivariant ? rec(q.type, p.type) || rec(p.type, q.type) : rec(q.type, p.type))) return false;
            }
            if (t.index) {
                const si = indexOf(src);
                if (si) {
                    if (!rec(si.type, t.index.type)) return false;
                } else if (!(src.k === "obj" && (src.fresh || !src.iface))) return false;
                else if (!sp.every((p) => rec(p.type, t.index!.type))) return false;
                if (si) for (const p of sp) if (!rec(p.type, t.index.type)) return false;
            }
            // excess properties: only for fresh object literals
            if (strictFresh && s.k === "obj" && s.fresh && !t.index) {
                if (s.props.some((p) => !t.props.some((x) => x.name === p.name))) return false;
            }
            return true;
        }
        default:
            return false;
    }
}

function indexConstraint(s: Extract<Type, { k: "index" }>): Type | null {
    const o = s.obj.k === "param" ? s.obj.constraint : s.obj;
    if (!o) return null;
    const ap = s.idx.k === "param" && s.idx.constraint ? s.idx.constraint : s.idx;
    return hooks.index(o, ap);
}

function templateAccepts(str: string, t: Extract<Type, { k: "tpl" }>, rec: (a: Type, b: Type) => boolean): boolean {
    const holes: string[] = [];
    if (!matchTemplate(str, t.texts, (i, p) => (holes[i] = p))) return false;
    return t.types.every((ty, i) => {
        const piece = holes[i];
        if (ty.k === "string") return true;
        if (ty.k === "number") return piece !== "" && !Number.isNaN(Number(piece)) && String(Number(piece)) === piece;
        if (ty.k === "lit") return String(ty.v) === piece;
        if (ty.k === "tpl") return templateAccepts(piece, ty, rec);
        if (ty.k === "union") return ty.ts.some((m) => (m.k === "lit" ? String(m.v) === piece : m.k === "string"));
        return false;
    });
}
function tplSubtype(s: Extract<Type, { k: "tpl" }>, t: Extract<Type, { k: "tpl" }>, rec: (a: Type, b: Type) => boolean): boolean {
    // `a${string}` is assignable to `${string}` and to patterns that accept every string it can make
    if (t.types.length === 1 && t.texts[0] === "" && t.texts[1] === "" && t.types[0].k === "string") return true;
    if (t.texts[0] !== "" && !s.texts[0].startsWith(t.texts[0])) return false;
    const last = t.texts[t.texts.length - 1];
    if (last !== "" && !s.texts[s.texts.length - 1].endsWith(last)) return false;
    return t.types.length === 1 && t.types[0].k === "string" && rec(STRING, STRING);
}

/** (...args: [a: number, b?: string]) is the same as (a: number, b?: string) */
export function expandRest(sig: Sig): Sig {
    const last = sig.params[sig.params.length - 1];
    if (!last || !last.rest || last.type.k !== "tuple") return sig;
    const extra: SParam[] = last.type.els.map((e, i) => ({ name: e.name ?? `arg${i}`, type: e.rest && e.type.k === "array" ? e.type : e.type, optional: e.optional, rest: e.rest }));
    return { ...sig, params: [...sig.params.slice(0, -1), ...extra] };
}
export function sigAssignable(s0: Sig, t0: Sig, rec: (a: Type, b: Type) => boolean): boolean {
    const s = expandRest(s0);
    const t = expandRest(t0);
    let src = s;
    if (s.tparams.length) {
        // infer the source's own type parameters from the target's parameters
        const found = new Map<Type, Type>();
        s.params.forEach((p, i) => {
            const tp = t.params[i];
            if (tp) inferInto(p.type, tp.type, false, (x) => s.tparams.includes(x as TParamType), (x, ty) => found.set(x, found.has(x) ? mkUnion([found.get(x)!, ty]) : ty));
        });
        const m: Subst = new Map(s.tparams.map((p) => [p, found.get(p) ?? p.constraint ?? UNKNOWN]));
        src = { tparams: [], params: s.params.map((p) => ({ ...p, type: subst(p.type, m) })), ret: subst(s.ret, m), guard: s.guard };
    }
    const required = src.params.filter((p) => !p.optional && !p.rest).length;
    const tAll = t.params.length;
    const tRest = t.params.some((p) => p.rest);
    if (required > tAll && !tRest) return false;
    const n = Math.max(src.params.length, t.params.length);
    for (let i = 0; i < n; i++) {
        const a = src.params[i];
        const b = t.params[i];
        if (!a || !b) continue;
        const at = a.rest && a.type.k === "array" ? a.type.el : a.type;
        const bt = b.rest && b.type.k === "array" ? b.type.el : b.type;
        // parameters are compared contravariantly
        if (!rec(bt, at) && !(at.k === "param")) return false;
    }
    if (t.ret.k === "void") return true;
    if (t.guard && !src.guard) return false;
    return rec(src.ret, t.ret);
}

/** Where inferred candidates go: the name of the type parameter, the type, and whether it came from a covariant position */
export type Sink = (target: Type, source: Type, co: boolean) => void;

/** Match `pattern` (which mentions type parameters or `infer` placeholders) with `source` and report what each one stands for */
export function inferInto(pattern: Type, source: Type, co: boolean, isTarget: (t: Type) => boolean, sink: Sink): void {
    const go = (p: Type, s: Type, c: boolean) => inferInto(p, s, c, isTarget, sink);
    switch (pattern.k) {
        case "param":
        case "infer":
            if (isTarget(pattern)) sink(pattern, source, co);
            return;
        case "union": {
            const naked = pattern.ts.filter((m) => (m.k === "param" || m.k === "infer") && isTarget(m));
            const others = pattern.ts.filter((m) => !naked.includes(m));
            const fixed = others.filter((o) => !isGeneric(o) && o.k !== "infer");
            const holes = others.filter((o) => isGeneric(o) || o.k === "infer");
            if (source.k === "union") {
                const left = source.ts.filter((m) => !fixed.some((o) => isAssignable(m, o)));
                for (const o of holes) for (const m of source.ts) go(o, m, co);
                if (naked.length === 1 && left.length) go(naked[0], mkUnion(left), co);
            } else {
                for (const o of holes) go(o, source, co);
                if (naked.length === 1 && !fixed.some((o) => isAssignable(source, o))) go(naked[0], source, co);
            }
            return;
        }
        case "array":
            if (source.k === "array") go(pattern.el, source.el, co);
            else if (source.k === "tuple") go(pattern.el, mkUnion(source.els.map((e) => (e.rest && e.type.k === "array" ? e.type.el : e.type))), co);
            return;
        case "tuple": {
            if (source.k !== "tuple") return;
            let afterRest = false;
            pattern.els.forEach((e, i) => {
                if (e.rest) {
                    afterRest = true;
                    const rest = source.els.slice(i, Math.max(i, source.els.length - (pattern.els.length - 1 - i)));
                    if (e.type.k === "array") rest.forEach((r) => go((e.type as Extract<Type, { k: "array" }>).el, r.type, co));
                    else go(e.type, mkTuple(rest, source.ro), co);
                } else {
                    const at = afterRest ? source.els.length - (pattern.els.length - i) : i;
                    if (source.els[at]) go(e.type, source.els[at].type, co);
                }
            });
            return;
        }
        case "ref":
            if (source.k === "ref" && source.name === pattern.name) pattern.args.forEach((a, i) => go(a, source.args[i], co));
            return;
        case "fn":
            if (source.k === "fn") {
                pattern.sig.params.forEach((p, i) => {
                    if (p.rest && p.type.k !== "array") {
                        const rest = source.sig.params.slice(i).map((q) => ({ type: q.type, optional: q.optional, rest: q.rest, name: q.name }));
                        go(p.type, mkTuple(rest), !co);
                    } else if (source.sig.params[i]) go(p.type, source.sig.params[i].type, !co);
                });
                go(pattern.sig.ret, source.sig.ret, co);
                if (pattern.sig.guard && source.sig.guard) go(pattern.sig.guard.type, source.sig.guard.type, co);
            }
            return;
        case "obj": {
            const sp = propsOf(source);
            if (sp)
                for (const p of pattern.props) {
                    const q = sp.find((x) => x.name === p.name);
                    if (q) go(p.type, q.type, co);
                }
            if (pattern.index) {
                const si = indexOf(source);
                if (si) go(pattern.index.type, si.type, co);
                else if (sp) for (const q of sp) go(pattern.index.type, q.type, co);
            }
            return;
        }
        case "tpl": {
            if (source.k !== "lit" || typeof source.v !== "string") return;
            matchTemplate(source.v, pattern.texts, (i, piece) => {
                const h = pattern.types[i];
                if (h && h.k === "infer") sink(h, h.name.length >= 0 ? lit(piece, false) : lit(piece, false), co);
            });
            return;
        }
        default:
            return;
    }
}
