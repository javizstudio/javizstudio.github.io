// Type Quest's small TypeScript engine: it reads a program, works out types and reports the errors a learner should see.
// It handles only the slice of the language the course teaches. The tests compare it with the real compiler.
import { PRELUDE } from "./prelude";
import { parseProgram, SyntaxErr, type Expr, type Member, type Param, type Stmt, type TParam, type TypeNode } from "./syntax";
import {
    ANY,
    BOOLEAN,
    ERR,
    FALSE,
    NEVER,
    NULL,
    NUMBER,
    STRING,
    TRUE,
    UNDEFINED,
    UNKNOWN,
    VOID,
    hooks,
    hooks2,
    identical,
    indexOf,
    inferInto,
    litBase,
    isAssignable,
    isGeneric,
    isNullish,
    lit,
    mkArray,
    mkFn,
    mkInter,
    mkObj,
    mkParam,
    mkRef,
    mkTpl,
    mkTuple,
    mkUnion,
    newId,
    prim,
    propsOf,
    regular,
    resetTypes,
    show,
    subst,
    widen,
    withAlias,
    withUndefined,
    withoutUndefined,
    type Alias,
    type Env,
    type IndexSig,
    type Prop,
    type SParam,
    type Sig,
    type Subst,
    type TParamType,
    type Type,
} from "./types";

export type Diag = { line: number; code: number; message: string };
type TN<K extends TypeNode["t"]> = Extract<TypeNode, { t: K }>;
type EN<K extends Expr["e"]> = Extract<Expr, { e: K }>;
type SN<K extends Stmt["s"]> = Extract<Stmt, { s: K }>;

type VarInfo = { type?: Type; get?: () => Type; isConst: boolean };
class Scope {
    vars = new Map<string, VarInfo>();
    constructor(public parent?: Scope) {}
    find(name: string): VarInfo | undefined {
        return this.vars.get(name) ?? this.parent?.find(name);
    }
}
type Flow = Map<string, Type>;
type FnCx = { ret?: Type; returns: Type[]; sawReturn: boolean };
type Cx = { scope: Scope; flow: Flow; tenv: Env; fn?: FnCx; expecting?: Type };

const PRIM_NAMES: Record<string, () => Type> = {
    string: () => STRING,
    number: () => NUMBER,
    boolean: () => BOOLEAN,
    bigint: () => prim("bigint"),
    symbol: () => prim("symbol"),
    any: () => ANY,
    unknown: () => UNKNOWN,
    never: () => NEVER,
    void: () => VOID,
    object: () => prim("object"),
    null: () => NULL,
    undefined: () => UNDEFINED,
};
const TYPEOF_TAGS = ["string", "number", "bigint", "boolean", "symbol", "undefined", "object", "function"] as const;

let preludeCache: Stmt[] | null = null;
const preludeStmts = () => (preludeCache ??= parseProgram(PRELUDE));

const lazyObj = (build: () => { props: Prop[]; index?: IndexSig }, iface?: Alias): Type => {
    let memo: { props: Prop[]; index?: IndexSig } | undefined;
    let busy = false;
    const get = () => {
        if (memo) return memo;
        if (busy) return { props: [] as Prop[] };
        busy = true;
        try {
            memo = build();
        } finally {
            busy = false;
        }
        return memo;
    };
    const t = { k: "obj", id: newId(), iface } as unknown as Type;
    Object.defineProperty(t, "props", { get: () => get().props, enumerable: true });
    Object.defineProperty(t, "index", { get: () => get().index, enumerable: true });
    return t;
};
const lazyArray = (el: () => Type, ro: boolean): Type => {
    let memo: Type | undefined;
    const t = { k: "array", ro, id: newId() } as unknown as Type;
    Object.defineProperty(t, "el", { get: () => (memo ??= el()), enumerable: true });
    return t;
};
const lazyFn = (sig: () => Sig): Type => {
    let memo: Sig | undefined;
    const t = { k: "fn", id: newId() } as unknown as Type;
    Object.defineProperty(t, "sig", { get: () => (memo ??= sig()), enumerable: true });
    return t;
};

function children(n: TypeNode): TypeNode[] {
    switch (n.t) {
        case "ref":
            return n.args;
        case "union":
        case "inter":
            return n.ts;
        case "array":
            return [n.el];
        case "tuple":
            return n.els.map((e) => e.type);
        case "obj":
            return n.members.flatMap((m) => (m.m === "prop" ? [m.type] : m.m === "index" ? [m.keyType, m.type] : [...m.params.flatMap((p) => (p.type ? [p.type] : [])), m.ret]));
        case "fn":
            return [...n.params.flatMap((p) => (p.type ? [p.type] : [])), n.ret, ...(n.guard ? [n.guard.type] : [])];
        case "keyof":
            return [n.type];
        case "index":
            return [n.obj, n.idx];
        case "cond":
            return [n.check, n.ext, n.yes, n.no];
        case "mapped":
            return [n.over, ...(n.as ? [n.as] : []), n.value];
        case "tpl":
            return n.types;
        default:
            return [];
    }
}
function mentions(n: TypeNode, names: Set<string>): boolean {
    if (n.t === "ref" && names.has(n.name)) return true;
    return children(n).some((c) => mentions(c, names));
}
function inferConstraints(n: TypeNode, out: Map<string, TypeNode> = new Map()): Map<string, TypeNode> {
    if (n.t === "infer" && n.constraint) out.set(n.name, n.constraint);
    children(n).forEach((c) => inferConstraints(c, out));
    return out;
}
function inferNames(n: TypeNode, out: Set<string> = new Set()): Set<string> {
    if (n.t === "infer") out.add(n.name);
    children(n).forEach((c) => inferNames(c, out));
    return out;
}

/** Text for a type that cannot be worked out yet because it mentions a type parameter */
function nodeText(n: TypeNode, env: Env): string {
    const t = (x: TypeNode) => nodeText(x, env);
    const wrap = (x: TypeNode) => (x.t === "union" || x.t === "inter" || x.t === "cond" || x.t === "fn" ? `(${t(x)})` : t(x));
    switch (n.t) {
        case "ref": {
            const b = env.get(n.name);
            if (b && n.args.length === 0) return show(b);
            return n.args.length ? `${n.name}<${n.args.map(t).join(", ")}>` : n.name;
        }
        case "lit":
            return typeof n.v === "string" ? JSON.stringify(n.v) : String(n.v);
        case "union":
            return n.ts.map((x) => (x.t === "cond" || x.t === "fn" ? `(${t(x)})` : t(x))).join(" | ");
        case "inter":
            return n.ts.map(wrap).join(" & ");
        case "array":
            return `${wrap(n.el)}[]`;
        case "tuple":
            return `[${n.els.map((e) => (e.rest ? "..." : "") + t(e.type) + (e.optional ? "?" : "")).join(", ")}]`;
        case "keyof":
            return `keyof ${wrap(n.type)}`;
        case "index":
            return `${wrap(n.obj)}[${t(n.idx)}]`;
        case "cond":
            return `${t(n.check)} extends ${t(n.ext)} ? ${t(n.yes)} : ${t(n.no)}`;
        case "infer":
            return `infer ${n.name}`;
        case "typeof":
            return `typeof ${n.name}`;
        case "tpl":
            return "`" + n.texts.map((s, i) => s + (i < n.types.length ? `\${${t(n.types[i])}}` : "")).join("") + "`";
        case "obj":
            return `{ ${n.members.map((m) => (m.m === "prop" ? `${m.readonly ? "readonly " : ""}${m.name}${m.optional ? "?" : ""}: ${t(m.type)};` : m.m === "index" ? `[${m.key}: ${t(m.keyType)}]: ${t(m.type)};` : `${m.name}(): ${t(m.ret)};`)).join(" ")} }`;
        case "mapped":
            return `{ ${n.ro === "-" ? "-readonly " : n.ro === "+" ? "readonly " : ""}[${n.param} in ${t(n.over)}]${n.opt === "-" ? "-?" : n.opt ? "?" : ""}: ${t(n.value)}; }`;
        case "fn":
            return `(${n.params.map((p) => `${p.rest ? "..." : ""}${p.name}${p.optional ? "?" : ""}: ${p.type ? t(p.type) : "any"}`).join(", ")}) => ${t(n.ret)}`;
    }
}

const isFnType = (t: Type) => t.k === "fn";
/** "a" becomes string, but an object literal inside keeps its fresh state (so extra properties are still caught) */
const widenLit = (t: Type): Type => (t.k === "obj" ? t : widen(t));
const isStringLike = (t: Type) => t.k === "string" || t.k === "tpl" || (t.k === "lit" && typeof t.v === "string");
const isNumberLike = (t: Type) => t.k === "number" || (t.k === "lit" && typeof t.v === "number");
const members = (t: Type): Type[] => (t.k === "union" ? t.ts : [t]);

export type CheckResult = {
    errors: Diag[];
    /** the type shown when you hover a name, written the way the compiler writes it */
    hover: (name: string) => string | undefined;
    /** the type of a variable, function or type alias as a value, for further checks */
    typeOf: (name: string) => Type | undefined;
    /** names declared at the top level: type aliases, interfaces, variables, functions */
    names: string[];
};

export class Engine {
    diags: { pos: number; code: number; message: string }[] = [];
    private seen = new Set<string>();
    private mute = 0;
    private lineStarts: number[] = [0];
    private userAliases = new Map<string, SN<"alias">>();
    private userIfaces = new Map<string, SN<"iface">>();
    private preAliases = new Map<string, SN<"alias">>();
    private preIfaces = new Map<string, SN<"iface">>();
    private aliasCache = new Map<string, Type>();
    private ifaceCache = new Map<string, Type>();
    private inProgress = new Set<string>();
    private inProgressNames = new Set<string>();
    private lastDistributed = false;
    private depth = 0;
    private global = new Scope();
    private preScope = new Scope();
    private funcs = new Map<Stmt, { type?: Type; busy?: boolean; checked?: boolean }>();
    private varInfos = new Map<Stmt, VarInfo>();
    private varBusy = new Set<Stmt>();
    private hoverNames = new Map<string, () => Type | undefined>();
    private tenvTop: Env = new Map();
    private locals = new Map<string, Type>();

    constructor(private src: string) {
        for (let i = 0; i < src.length; i++) if (src[i] === "\n") this.lineStarts.push(i + 1);
        hooks.evalDeferred = (node, env) => this.ev(node, env);
        hooks.index = (o, i) => this.indexAccess(o, i, undefined, false);
        hooks.keyof = (t) => this.keyofType(t);
        hooks2.apparent = (t) => this.apparent(t);
        hooks.instNamed = (name, args, iface) => {
            if (iface) {
                const d = this.userIfaces.get(name) ?? this.preIfaces.get(name);
                return d ? this.instIface(d, args, { pos: 0 }) : null;
            }
            const d = this.userAliases.get(name) ?? this.preAliases.get(name);
            return d ? this.quiet(() => this.instAlias(d, args, { pos: 0 })) : null;
        };
    }

    // ---------- errors ----------
    lineOf(pos: number): number {
        let lo = 0;
        let hi = this.lineStarts.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (this.lineStarts[mid] <= pos) lo = mid;
            else hi = mid - 1;
        }
        return lo + 1;
    }
    err(pos: number, code: number, message: string) {
        if (this.mute) return;
        const key = `${pos}:${code}:${message}`;
        if (this.seen.has(key)) return;
        this.seen.add(key);
        this.diags.push({ pos, code, message });
    }
    private quiet<T>(f: () => T): T {
        this.mute++;
        try {
            return f();
        } finally {
            this.mute--;
        }
    }

    // ---------- declarations ----------
    private declare(stmts: Stmt[], user: boolean) {
        const aliases = user ? this.userAliases : this.preAliases;
        const ifaces = user ? this.userIfaces : this.preIfaces;
        for (const s of stmts) {
            if (s.s === "alias") {
                if (aliases.has(s.name) && user) this.err(s.pos, 2300, `Duplicate identifier '${s.name}'.`);
                aliases.set(s.name, s);
            } else if (s.s === "iface") {
                const prev = ifaces.get(s.name);
                if (prev && user) {
                    // interfaces with the same name merge their members
                    ifaces.set(s.name, { ...prev, members: [...prev.members, ...s.members], extends: [...prev.extends, ...s.extends] });
                } else ifaces.set(s.name, s);
            }
        }
    }

    // ---------- evaluating type nodes ----------
    ev(n: TypeNode, env: Env): Type {
        switch (n.t) {
            case "lit":
                return lit(n.v, false);
            case "union":
                return mkUnion(n.ts.map((x) => this.ev(x, env)));
            case "inter":
                return mkInter(n.ts.map((x) => this.ev(x, env)));
            case "array": {
                if (this.inProgressNames.size && mentions(n.el, this.inProgressNames)) return lazyArray(() => this.ev(n.el, env), n.readonly);
                return mkArray(this.ev(n.el, env), n.readonly);
            }
            case "tuple":
                return this.evTuple(n, env);
            case "obj":
                return this.evObj(n, env);
            case "fn": {
                if (this.inProgressNames.size && mentions(n, this.inProgressNames)) return lazyFn(() => this.sigFromNode(n.tparams, n.params, n.ret, n.guard, env));
                return mkFn(this.sigFromNode(n.tparams, n.params, n.ret, n.guard, env));
            }
            case "typeof":
                return this.evTypeof(n);
            case "keyof":
                return this.keyofType(this.ev(n.type, env));
            case "index": {
                const o = this.ev(n.obj, env);
                const i = this.ev(n.idx, env);
                const r = this.indexAccess(o, i, n.pos, true);
                return r ?? ERR;
            }
            case "cond":
                return this.evCond(n, env);
            case "infer":
                return env.get(n.name) ?? ANY;
            case "mapped":
                return this.evMapped(n, env);
            case "tpl":
                return mkTpl(n.texts, n.types.map((x) => this.ev(x, env)));
            case "ref":
                return this.evRef(n, env);
        }
    }

    private evTuple(n: TN<"tuple">, env: Env): Type {
        const els: { type: Type; optional: boolean; rest: boolean; name?: string }[] = [];
        for (const e of n.els) {
            const ty = this.ev(e.type, env);
            if (e.rest && ty.k === "tuple") els.push(...ty.els);
            else if (e.rest) els.push({ type: ty, optional: false, rest: true, name: e.name });
            else els.push({ type: e.optional ? withUndefined(ty) : ty, optional: e.optional, rest: false, name: e.name });
        }
        return mkTuple(els, n.readonly);
    }

    private evObj(n: TN<"obj">, env: Env): Type {
        const build = () => this.membersOf(n.members, env);
        if (this.inProgressNames.size && mentions(n, this.inProgressNames)) return lazyObj(build);
        const { props, index } = build();
        return mkObj(props, index);
    }
    private membersOf(ms: Member[], env: Env): { props: Prop[]; index?: IndexSig } {
        const props: Prop[] = [];
        let index: IndexSig | undefined;
        for (const m of ms) {
            if (m.m === "prop") {
                const t = this.ev(m.type, env);
                props.push({ name: m.name, type: m.optional ? withUndefined(t) : t, optional: m.optional, readonly: m.readonly });
            } else if (m.m === "method") {
                const f = mkFn(this.sigFromNode(m.tparams, m.params, m.ret, undefined, env));
                props.push({ name: m.name, type: m.optional ? withUndefined(f) : f, optional: m.optional, readonly: false, method: true });
            } else {
                const kt = this.ev(m.keyType, env);
                const key = kt.k === "number" ? "number" : "string";
                if (kt.k !== "string" && kt.k !== "number") this.err(m.keyType.pos, 1268, "An index signature parameter type must be 'string', 'number', 'symbol', or a template literal type.");
                index = { keyName: m.key, key, type: this.ev(m.type, env), readonly: m.readonly };
            }
        }
        return { props, index };
    }

    sigFromNode(tparams: TParam[], params: Param[], ret: TypeNode | undefined, guard: { param: string; type: TypeNode } | undefined, env: Env, retOverride?: Type): Sig {
        let env2 = env;
        const tps: TParamType[] = [];
        if (tparams.length) {
            env2 = new Map(env);
            for (const p of tparams) {
                const tp = mkParam(p.name);
                tps.push(tp);
                env2.set(p.name, tp);
            }
            tparams.forEach((p, i) => {
                if (p.constraint) tps[i].constraint = this.ev(p.constraint, env2);
                if (p.def) tps[i].def = this.ev(p.def, env2);
            });
        }
        const ps: SParam[] = params.map((p) => {
            let t = p.type ? this.ev(p.type, env2) : ANY;
            if (p.rest && t.k !== "array" && t.k !== "tuple" && p.type && t.k !== "any" && t.k !== "infer" && !isGeneric(t)) this.err(p.type.pos, 2370, "A rest parameter must be of an array type.");
            if (p.optional && p.type && !p.def) t = withUndefined(t);
            return { name: p.name, type: t, optional: p.optional, rest: p.rest };
        });
        const r = retOverride ?? (ret ? this.ev(ret, env2) : ANY);
        const g = guard ? { index: params.findIndex((p) => p.name === guard.param), type: this.ev(guard.type, env2) } : undefined;
        return { tparams: tps, params: ps, ret: r, guard: g && g.index >= 0 ? g : undefined };
    }

    private evTypeof(n: TN<"typeof">): Type {
        const parts = n.name.split(".");
        const info = this.curScope.find(parts[0]);
        if (!info) {
            this.err(n.pos, 2304, `Cannot find name '${parts[0]}'.`);
            return ANY;
        }
        let t = this.varType(info);
        for (const p of parts.slice(1)) {
            const pr = this.lookupProp(t, p);
            if (!pr) {
                this.err(n.pos, 2339, `Property '${p}' does not exist on type '${show(t)}'.`);
                return ANY;
            }
            t = pr.type;
        }
        return t;
    }
    curScope: Scope = this.global;

    private evRef(n: TN<"ref">, env: Env): Type {
        const name = n.name;
        const bound = env.get(name);
        if (bound && n.args.length === 0) return bound;
        const pr = PRIM_NAMES[name];
        if (pr) {
            if (n.args.length) this.err(n.pos, 2315, `Type '${name}' is not generic.`);
            return pr();
        }
        const userDeclared = this.userAliases.has(name) || this.userIfaces.has(name);
        const args = () => n.args.map((a) => this.ev(a, env));
        if (!userDeclared) {
            if (name === "Array" || name === "ReadonlyArray") {
                if (n.args.length !== 1) {
                    this.err(n.pos, 2314, `Generic type '${name}<T>' requires 1 type argument(s).`);
                    return ANY;
                }
                return mkArray(args()[0], name === "ReadonlyArray");
            }
            if (name === "Promise") {
                if (n.args.length !== 1) {
                    this.err(n.pos, 2314, `Generic type 'Promise<T>' requires 1 type argument(s).`);
                    return ANY;
                }
                return mkRef("Promise", args());
            }
            if (name === "Uppercase" || name === "Lowercase" || name === "Capitalize" || name === "Uncapitalize") {
                if (n.args.length !== 1) {
                    this.err(n.pos, 2314, `Generic type '${name}<S>' requires 1 type argument(s).`);
                    return ANY;
                }
                const a0 = args()[0];
                const okArg = a0.k === "param" ? !!a0.constraint && isAssignable(a0.constraint, STRING) : a0.k === "any" || isGeneric(a0) || isAssignable(a0, STRING);
                if (!okArg) this.err(n.args[0].pos, 2344, `Type '${show(a0)}' does not satisfy the constraint 'string'.`);
                return this.stringIntrinsic(name, a0);
            }
            if (name === "Equal" && n.args.length === 2) {
                const [a, b] = args();
                if (a.err || b.err) return TRUE;
                if (isGeneric(a) || isGeneric(b)) return { k: "defer", node: n, env, text: nodeText(n, env), id: newId() };
                return identical(a, b) ? TRUE : FALSE;
            }
        }
        const alias = this.userAliases.get(name) ?? (userDeclared ? undefined : this.preAliases.get(name));
        if (alias) return this.instAlias(alias, args(), n);
        const iface = this.userIfaces.get(name) ?? (userDeclared ? undefined : this.preIfaces.get(name));
        if (iface) return this.instIface(iface, args(), n);
        this.err(n.pos, 2304, `Cannot find name '${name}'.`);
        return ERR;
    }

    private stringIntrinsic(name: string, t: Type): Type {
        if (t.k === "union") return mkUnion(t.ts.map((m) => this.stringIntrinsic(name, m)));
        if (t.k === "lit" && typeof t.v === "string") {
            const s = t.v;
            const r = name === "Uppercase" ? s.toUpperCase() : name === "Lowercase" ? s.toLowerCase() : name === "Capitalize" ? s.charAt(0).toUpperCase() + s.slice(1) : s.charAt(0).toLowerCase() + s.slice(1);
            return lit(r, false);
        }
        return t;
    }

    private bindParams(tparams: TParam[], args: Type[], pos: number, name: string): Env | null {
        const required = tparams.filter((p) => !p.def).length;
        if (args.length > tparams.length || args.length < required) {
            if (tparams.length === 0) this.err(pos, 2315, `Type '${name}' is not generic.`);
            else this.err(pos, 2314, required === tparams.length ? `Generic type '${name}' requires ${required} type argument(s).` : `Generic type '${name}' requires between ${required} and ${tparams.length} type arguments.`);
            return null;
        }
        return new Map();
    }

    /** Use a generic type alias with type arguments */
    instAlias(decl: SN<"alias">, args: Type[], at: { pos: number; args?: TypeNode[] }): Type {
        const env = this.bindParams(decl.tparams, args, at.pos, decl.name);
        if (!env) return ANY;
        const bound: Type[] = [];
        decl.tparams.forEach((p, i) => {
            const arg = i < args.length ? args[i] : this.ev(p.def!, env);
            env.set(p.name, arg);
            bound.push(arg);
            if (p.constraint) {
                const c = this.ev(p.constraint, env);
                if (p.constraint.t === "keyof") env.set("keyof:" + p.name, this.ev(p.constraint.type, env));
                if (i < args.length && !isGeneric(arg) && !isGeneric(c) && !isAssignable(arg, c)) this.err(at.args?.[i]?.pos ?? at.pos, 2344, `Type '${show(arg)}' does not satisfy the constraint '${show(c)}'.`);
            }
        });
        const key = `${decl.name}<${bound.map((b) => b.id).join(",")}>`;
        const hit = this.aliasCache.get(key);
        if (hit) return hit;
        if (this.inProgress.has(key)) {
            this.err(decl.pos, 2456, `Type alias '${decl.name}' circularly references itself.`);
            return ANY;
        }
        if (this.depth > 40) {
            this.err(at.pos, 2589, "Type instantiation is excessively deep and possibly infinite.");
            return ERR;
        }
        this.depth++;
        this.inProgress.add(key);
        const isPre = this.preAliases.get(decl.name) === decl;
        if (isPre) this.mute++;
        const addedName = !this.inProgressNames.has(decl.name);
        this.inProgressNames.add(decl.name);
        let r: Type;
        try {
            this.lastDistributed = false;
            r = this.ev(decl.type, env);
            const body = decl.type;
            const viaGeneric = body.t === "ref" && body.args.length > 0 && !env.has(body.name) && !!(this.userAliases.get(body.name) ?? this.preAliases.get(body.name))?.tparams.length;
            const tagged = !r.iface && (r.k === "obj" || r.k === "union" || r.k === "inter" || r.k === "fn") && (!r.alias || viaGeneric);
            if (tagged && (viaGeneric || body.t === "union" || body.t === "inter" || body.t === "obj" || body.t === "fn" || body.t === "mapped")) {
                r = withAlias(r, { name: decl.name, args: bound });
            }
        } finally {
            this.depth--;
            if (isPre) this.mute--;
            this.inProgress.delete(key);
            if (addedName) this.inProgressNames.delete(decl.name);
        }
        this.aliasCache.set(key, r);
        return r;
    }

    instIface(decl: SN<"iface">, args: Type[], at: { pos: number }): Type {
        const env = this.bindParams(decl.tparams, args, at.pos, decl.name);
        if (!env) return ANY;
        const bound: Type[] = [];
        decl.tparams.forEach((p, i) => {
            const arg = i < args.length ? args[i] : this.ev(p.def!, env);
            env.set(p.name, arg);
            bound.push(arg);
        });
        const key = `${decl.name}<${bound.map((b) => b.id).join(",")}>`;
        const hit = this.ifaceCache.get(key);
        if (hit) return hit;
        const isPre = this.preIfaces.get(decl.name) === decl;
        const t = lazyObj(() => {
            if (isPre) this.mute++;
            try {
            const own = this.membersOf(decl.members, env);
            let props = own.props;
            let index = own.index;
            for (const e of decl.extends) {
                const base = this.ev(e, env);
                const bp = propsOf(base);
                if (!bp) {
                    this.err(e.pos, 2312, "An interface can only extend an object type.");
                    continue;
                }
                props = [...bp.filter((p) => !props.some((q) => q.name === p.name)), ...props];
                index = index ?? indexOf(base);
            }
            return { props, index };
            } finally {
                if (isPre) this.mute--;
            }
        }, { name: decl.name, args: bound });
        this.ifaceCache.set(key, t);
        return t;
    }

    // ---------- conditional types ----------
    private evCond(n: TN<"cond">, env: Env): Type {
        const checkT = this.ev(n.check, env);
        const naked = n.check.t === "ref" && n.check.args.length === 0 && env.has(n.check.name) ? n.check.name : null;
        if (naked && checkT.k === "never") return NEVER;
        if (naked && checkT.k === "union") {
            this.lastDistributed = true;
            const outs = checkT.ts.map((m) => {
                const e2 = new Map(env);
                e2.set(naked, m);
                return this.condOne(n, e2, m);
            });
            return mkUnion(outs);
        }
        return this.condOne(n, env, checkT);
    }
    private condOne(n: TN<"cond">, env: Env, checkT: Type): Type {
        const defer = (): Type => ({ k: "defer", node: n, env, text: nodeText(n, env), id: newId() });
        if (isGeneric(checkT)) return defer();
        const names = inferNames(n.ext);
        const env2 = new Map(env);
        const holes = new Map<string, Type>();
        for (const nm of names) {
            const ph: Type = { k: "infer", name: nm, id: newId() };
            holes.set(nm, ph);
            env2.set(nm, ph);
        }
        const ext = this.ev(n.ext, env2);
        if (isGeneric(ext)) return defer();
        if (checkT.k === "any") return mkUnion([this.ev(n.yes, env), this.ev(n.no, env)]);
        let env3 = env;
        let ext2 = ext;
        if (names.size) {
            const co = new Map<string, Type[]>();
            const contra = new Map<string, Type[]>();
            inferInto(ext, checkT, true, (t) => t.k === "infer", (target, src, isCo) => {
                const nm = (target as { name: string }).name;
                const m = isCo ? co : contra;
                m.set(nm, [...(m.get(nm) ?? []), src]);
            });
            env3 = new Map(env);
            for (const nm of names) {
                const c = co.get(nm);
                const k = contra.get(nm);
                env3.set(nm, c ? mkUnion(c) : k ? mkInter(k) : UNKNOWN);
            }
            ext2 = this.ev(n.ext, env3);
            for (const [nm, cn] of inferConstraints(n.ext)) {
                const c = this.ev(cn, env3);
                if (!isAssignable(env3.get(nm)!, c)) return this.ev(n.no, env);
            }
        }
        return isAssignable(checkT, ext2) ? this.ev(n.yes, env3) : this.ev(n.no, env);
    }

    // ---------- mapped types ----------
    private evMapped(n: TN<"mapped">, env: Env): Type {
        let homo: Type | null = null;
        let ordered = false;
        if (n.over.t === "keyof") {
            homo = this.ev(n.over.type, env);
            ordered = true;
        } else if (n.over.t === "ref" && env.has("keyof:" + n.over.name)) homo = env.get("keyof:" + n.over.name)!;
        const over = this.ev(n.over, env);
        if (n.over.t !== "keyof") {
            const keyLike = mkUnion([STRING, NUMBER, prim("symbol")]);
            const bad = over.k === "param" ? !over.constraint || !isAssignable(over.constraint, keyLike) : !isGeneric(over) && over.k !== "any" && !isAssignable(over, keyLike);
            if (bad) this.err(n.over.pos, 2322, `Type '${show(over)}' is not assignable to type 'string | number | symbol'.`);
        }
        const defer = (): Type => ({ k: "defer", node: n, env, text: nodeText(n, env), id: newId() });
        if ((homo && isGeneric(homo) && homo.k !== "array" && homo.k !== "tuple") || isGeneric(over)) return defer();
        if (ordered && homo && homo.k === "union" && n.over.t === "keyof" && n.over.type.t === "ref") {
            const nm = n.over.type.name;
            return mkUnion(homo.ts.map((m) => this.evMapped(n, new Map(env).set(nm, m))));
        }
        if (ordered && homo && (homo.k === "string" || homo.k === "number" || homo.k === "bigint" || homo.k === "symbol" || homo.k === "lit" || isNullish(homo) || homo.k === "void")) return homo;
        const valueFor = (key: Type, e: Env) => this.ev(n.value, new Map(e).set(n.param, key));
        if (ordered && homo && homo.k === "array") {
            const v = valueFor(NUMBER, env);
            return mkArray(n.opt === "+" ? withUndefined(v) : n.opt === "-" ? withoutUndefined(v) : v, n.ro === "+" || (n.ro === "" && homo.ro));
        }
        if (ordered && homo && homo.k === "tuple") {
            return mkTuple(
                homo.els.map((el, i) => {
                    const v = valueFor(lit(String(i), false), env);
                    const opt = n.opt === "+" ? true : n.opt === "-" ? false : el.optional;
                    return { ...el, optional: opt, type: opt ? withUndefined(v) : n.opt === "-" ? withoutUndefined(v) : v };
                }),
                n.ro === "+" || (n.ro === "" && homo.ro),
            );
        }
        const homoProps = homo ? propsOf(homo) : null;
        const keys: Type[] = [];
        if (ordered && homoProps) {
            for (const p of homoProps) keys.push(lit(p.name, false));
            const hi = homo ? indexOf(homo) : undefined;
            if (hi) keys.push(hi.key === "number" ? NUMBER : STRING);
        } else keys.push(...members(over));
        const props: Prop[] = [];
        let index: IndexSig | undefined;
        for (const k of keys) {
            const e2 = new Map(env).set(n.param, k);
            const names = n.as ? members(this.ev(n.as, e2)) : [k];
            const src = k.k === "lit" ? homoProps?.find((p) => p.name === String(k.v)) : undefined;
            for (const nm of names) {
                if (nm.k === "never") continue;
                const value = this.ev(n.value, e2);
                const optional = n.opt === "+" ? true : n.opt === "-" ? false : (src?.optional ?? false);
                const readonly = n.ro === "+" ? true : n.ro === "-" ? false : (src?.readonly ?? false);
                const type = optional ? withUndefined(value) : n.opt === "-" && src?.optional ? withoutUndefined(value) : value;
                if (nm.k === "lit") {
                    const name = String(nm.v);
                    if (!props.some((p) => p.name === name)) props.push({ name, type, optional, readonly, method: src?.method });
                } else if (nm.k === "string" || nm.k === "number") index = { keyName: "key", key: nm.k, type, readonly };
            }
        }
        return mkObj(props, index);
    }

    // ---------- keyof, indexed access and property lookup ----------
    keyofType(t: Type): Type {
        switch (t.k) {
            case "any":
            case "never":
                return mkUnion([STRING, NUMBER, prim("symbol")]);
            case "unknown":
                return NEVER;
            case "union":
                return mkInter(t.ts.map((m) => this.keyofType(m)));
            case "inter":
                return mkUnion(t.ts.map((m) => this.keyofType(m)));
            case "obj": {
                const ks: Type[] = t.props.map((p) => lit(p.name, false));
                if (t.index) ks.push(t.index.key === "number" ? NUMBER : mkUnion([STRING, NUMBER]));
                return mkUnion(ks);
            }
            case "param":
            case "defer":
            case "index":
            case "keyof":
                return { k: "keyof", type: t, id: newId() };
            case "fn":
            case "ref":
            case "null":
            case "undefined":
            case "void":
                return NEVER;
            default: {
                const ap = this.apparent(t);
                if (!ap) return NEVER;
                const ks = this.keyofType(ap);
                return t.k === "array" || t.k === "tuple" ? mkUnion([NUMBER, ks]) : ks;
            }
        }
    }

    /** What `ref.prop` can use on strings, numbers, arrays: the members of the built-in interface */
    apparent(t: Type): Type | null {
        const iface = (name: string, args: Type[]) => {
            const d = this.preIfaces.get(name);
            return d ? this.instIface(d, args, { pos: 0 }) : null;
        };
        if (isStringLike(t)) return iface("String", []);
        if (isNumberLike(t)) return iface("Number", []);
        if (t.k === "lit" && typeof t.v === "boolean") return iface("Boolean", []);
        if (t.k === "array") return iface(t.ro ? "ReadonlyArray" : "Array", [t.el]);
        if (t.k === "tuple") return iface(t.ro ? "ReadonlyArray" : "Array", [mkUnion(t.els.map((e) => (e.rest && e.type.k === "array" ? e.type.el : e.type)))]);
        return null;
    }

    lookupProp(t: Type, name: string): { type: Type; optional: boolean; readonly: boolean; method?: boolean } | null {
        switch (t.k) {
            case "any":
                return { type: ANY, optional: false, readonly: false };
            case "obj": {
                const p = t.props.find((x) => x.name === name);
                if (p) return p;
                if (t.index && (t.index.key === "string" || /^\d+$/.test(name))) return { type: t.index.type, optional: false, readonly: t.index.readonly };
                return null;
            }
            case "inter": {
                const hits = t.ts.map((m) => this.lookupProp(m, name)).filter((x): x is NonNullable<typeof x> => !!x);
                if (!hits.length) return null;
                return { type: mkInter(hits.map((h) => h.type)), optional: hits.every((h) => h.optional), readonly: hits.every((h) => h.readonly) };
            }
            case "union": {
                const hits: NonNullable<ReturnType<Engine["lookupProp"]>>[] = [];
                for (const m of t.ts) {
                    const h = this.lookupProp(m, name);
                    if (!h) return null;
                    hits.push(h);
                }
                return { type: mkUnion(hits.map((h) => h.type)), optional: hits.some((h) => h.optional), readonly: hits.some((h) => h.readonly) };
            }
            case "param":
                return t.constraint ? this.lookupProp(t.constraint, name) : null;
            case "tuple": {
                if (name === "length") {
                    const min = t.els.filter((e) => !e.optional && !e.rest).length;
                    const max = t.els.some((e) => e.rest) ? null : t.els.length;
                    if (max === null) return { type: NUMBER, optional: false, readonly: true };
                    const ns: Type[] = [];
                    for (let i = min; i <= max; i++) ns.push(lit(i, false));
                    return { type: mkUnion(ns), optional: false, readonly: true };
                }
                if (/^\d+$/.test(name)) {
                    const i = Number(name);
                    const el = t.els[i];
                    if (el && !el.rest) return { type: el.type, optional: el.optional, readonly: t.ro };
                    const rest = t.els.find((e) => e.rest);
                    if (rest) return { type: rest.type.k === "array" ? rest.type.el : rest.type, optional: false, readonly: t.ro };
                    return null;
                }
                const ap = this.apparent(t);
                return ap ? this.lookupProp(ap, name) : null;
            }
            case "array": {
                if (/^\d+$/.test(name)) return { type: t.el, optional: false, readonly: t.ro };
                const ap = this.apparent(t);
                return ap ? this.lookupProp(ap, name) : null;
            }
            default: {
                const ap = this.apparent(t);
                return ap ? this.lookupProp(ap, name) : null;
            }
        }
    }

    /** T[K]. Returns null when the access is not allowed (and reports it when `report` is on). */
    indexAccess(obj: Type, idx: Type, pos: number | undefined, report = true): Type | null {
        const fail = (msg: string, code = 2339) => {
            if (report && pos !== undefined) this.err(pos, code, msg);
            return null;
        };
        if (obj.k === "any") return ANY;
        if (idx.k === "union") {
            const parts: Type[] = [];
            for (const m of idx.ts) {
                const r = this.indexAccess(obj, m, pos, report);
                if (!r) return null;
                parts.push(r);
            }
            return mkUnion(parts);
        }
        if (obj.k === "union") {
            const parts: Type[] = [];
            for (const m of obj.ts) {
                const r = this.indexAccess(m, idx, pos, report);
                if (!r) return null;
                parts.push(r);
            }
            return mkUnion(parts);
        }
        const opaque = (t: Type) => t.k === "param" || t.k === "defer" || t.k === "index" || t.k === "keyof";
        if (isGeneric(idx) || (opaque(obj) && obj.k !== "param") || obj.k === "param") {
            if (obj.k === "param") {
                // T[K] stays deferred, but K must be a key of T
                const keys = this.keyofType(obj);
                const c = obj.constraint;
                const ok = idx.k === "lit" ? !!c && !!this.lookupProp(c, String(idx.v)) : isAssignable(idx, keys);
                if (!ok) return fail(`Type '${show(idx)}' cannot be used to index type '${show(obj)}'.`, 2536);
            }
            return { k: "index", obj, idx, id: newId() };
        }
        if (idx.k === "lit" && (typeof idx.v === "string" || typeof idx.v === "number")) {
            const p = this.lookupProp(obj, String(idx.v));
            if (p) return p.type;
            if (obj.k === "tuple") return fail(`Tuple type '${show(obj)}' of length '${obj.els.length}' has no element at index '${String(idx.v)}'.`, 2493);
            return fail(`Property '${String(idx.v)}' does not exist on type '${show(obj)}'.`);
        }
        if (idx.k === "number") {
            if (obj.k === "array") return obj.el;
            if (obj.k === "tuple") return mkUnion(obj.els.map((e) => (e.rest && e.type.k === "array" ? e.type.el : e.type)));
            const ix = indexOf(obj);
            if (ix) return ix.type;
        }
        if (idx.k === "string") {
            const ix = indexOf(obj);
            if (ix && ix.key === "string") return ix.type;
        }
        if (obj.k === "obj" || obj.k === "inter" || obj.k === "array" || obj.k === "tuple") return fail(`Type '${show(idx)}' cannot be used to index type '${show(obj)}'.`, 2536);
        return fail(`Type '${show(idx)}' cannot be used to index type '${show(obj)}'.`, 2536);
    }

    // ---------- variables ----------
    varType(v: VarInfo): Type {
        if (!v.type) {
            if (v.get) {
                const g = v.get;
                v.get = undefined;
                v.type = g();
            } else v.type = ANY;
        }
        return v.type;
    }

    // ---------- expressions ----------
    private containsLiteralOf(expected: Type | undefined, base: "string" | "number" | "boolean"): boolean {
        if (!expected) return false;
        const e = expected;
        switch (e.k) {
            case "lit":
                return typeof e.v === base;
            case "tpl":
                return base === "string";
            case "union":
                return e.ts.some((m) => this.containsLiteralOf(m, base));
            case "param":
                return !!e.constraint && members(e.constraint).some((m) => m.k === base || this.containsLiteralOf(m, base));
            case "keyof":
                return base === "string";
            case "inter":
                return e.ts.some((m) => this.containsLiteralOf(m, base));
            default:
                return false;
        }
    }

    private expectedProp(expected: Type | undefined, name: string): Type | undefined {
        if (!expected) return undefined;
        const parts = members(expected)
            .map((m) => (m.k === "param" ? m.constraint : m))
            .filter((m): m is Type => !!m)
            .map((m) => this.lookupProp(m, name)?.type)
            .filter((x): x is Type => !!x);
        return parts.length ? mkUnion(parts) : undefined;
    }

    refKey(e: Expr): string | null {
        if (e.e === "id") return e.name;
        if (e.e === "member" && !e.optional) {
            const k = this.refKey(e.obj);
            return k ? `${k}.${e.name}` : null;
        }
        if (e.e === "nonnull") return this.refKey(e.expr);
        return null;
    }

    expr(e: Expr, cx0: Cx, expected?: Type): Type {
        const cx: Cx = expected === cx0.expecting ? cx0 : { ...cx0, expecting: expected };
        switch (e.e) {
            case "num":
                return this.containsLiteralOf(expected, "number") ? lit(e.v, false) : lit(e.v, true);
            case "str":
                return this.containsLiteralOf(expected, "string") ? lit(e.v, false) : lit(e.v, true);
            case "id":
                return this.exprId(e, cx);
            case "tpl": {
                const parts = e.exprs.map((x) => this.expr(x, cx));
                if (expected && this.containsLiteralOf(expected, "string")) return mkTpl(e.texts, parts.map(regular));
                return STRING;
            }
            case "obj":
                return this.exprObj(e, cx, expected);
            case "arr":
                return this.exprArr(e, cx, expected);
            case "member":
                return this.exprMember(e, cx);
            case "index":
                return this.exprIndex(e, cx);
            case "call":
                return this.exprCall(e, cx, expected);
            case "arrow":
                return this.exprArrow(e, cx, expected);
            case "as":
                return this.exprAs(e, cx);
            case "satisfies": {
                const t = this.ev(e.type, cx.tenv);
                const v = this.expr(e.expr, cx, t);
                if (!isAssignable(v, t)) {
                    const at = this.elaborate(e.expr, v, t) ?? (isAssignable(v, t, new Set(), false) ? this.excessPos(e.expr, t) : null);
                    if (at !== null) this.err(at, 2322, this.explain(v, t));
                    else this.err(e.type.pos, 1360, `Type '${show(widen(v))}' does not satisfy the expected type '${show(t)}'.`);
                }
                return v;
            }
            case "nonnull": {
                const t = this.expr(e.expr, cx);
                return this.nonNullable(t);
            }
            case "bin":
                return this.exprBin(e, cx);
            case "un":
                return this.exprUn(e, cx);
            case "cond": {
                this.expr(e.test, cx);
                const yf = new Map(cx.flow);
                this.narrowBy(yf, e.test, true, cx);
                const nf = new Map(cx.flow);
                this.narrowBy(nf, e.test, false, cx);
                const a = this.expr(e.yes, { ...cx, flow: yf }, expected);
                const b = this.expr(e.no, { ...cx, flow: nf }, expected);
                return mkUnion([a, b]);
            }
            case "assign":
                return this.exprAssign(e, cx);
            case "spread":
                this.err(e.pos, 1005, "A spread can only be used inside an array or an object.");
                return ANY;
        }
    }

    /** The type of the items you get when you loop over a value */
    private iterElement(t: Type, pos: number): Type {
        if (t.k === "any") return ANY;
        const parts = members(t).map((m) => {
            if (m.k === "array") return m.el;
            if (m.k === "tuple") return mkUnion(m.els.map((x) => (x.rest && x.type.k === "array" ? x.type.el : x.type)));
            if (isStringLike(m)) return STRING;
            this.err(pos, 2488, `Type '${show(m)}' must have a '[Symbol.iterator]()' method that returns an iterator.`);
            return ANY;
        });
        return mkUnion(parts);
    }

    private nonNullable(t: Type): Type {
        if (t.k === "unknown") return mkObj([]);
        return mkUnion(members(t).filter((m) => !isNullish(m) && m.k !== "void"));
    }

    private exprId(e: EN<"id">, cx: Cx): Type {
        const nm = e.name;
        if (nm === "undefined") return UNDEFINED;
        if (nm === "null") return NULL;
        if (nm === "true" || nm === "false") return lit(nm === "true", !this.containsLiteralOf(cx.expecting, "boolean"));
        const info = cx.scope.find(nm) ?? this.preScope.find(nm);
        if (!info) {
            this.err(e.pos, 2304, `Cannot find name '${nm}'.`);
            return ANY;
        }
        const n = cx.flow.get(nm);
        if (n) return n;
        return this.varType(info);
    }

    private exprObj(e: EN<"obj">, cx: Cx, expected?: Type): Type {
        const props: Prop[] = [];
        for (const p of e.props) {
            if (p.spread) {
                const st = this.expr(p.value, cx);
                const sp = members(st).length === 1 ? propsOf(st) : null;
                if (!sp) {
                    if (st.k !== "any") this.err(p.pos, 2698, "Spread types may only be created from object types.");
                    continue;
                }
                for (const q of sp) {
                    const at = props.findIndex((x) => x.name === q.name);
                    const np: Prop = { ...q, readonly: false };
                    if (at >= 0) props[at] = np;
                    else props.push(np);
                }
                continue;
            }
            const ex = this.expectedProp(expected, p.key);
            const v = widenLit(this.expr(p.value, cx, ex));
            const at = props.findIndex((q) => q.name === p.key);
            const prop: Prop = { name: p.key, type: v, optional: false, readonly: false };
            if (at >= 0) props[at] = prop;
            else props.push(prop);
        }
        return mkObj(props, undefined, { fresh: true });
    }

    private exprArr(e: EN<"arr">, cx: Cx, expected?: Type): Type {
        const exp = expected ? members(expected).find((m) => m.k === "tuple" || m.k === "array") : undefined;
        if (exp && exp.k === "tuple") {
            const els = e.els.map((x, i) => {
                if (x.e === "spread") return { type: this.iterElement(this.expr(x.expr, cx), x.pos), optional: false, rest: false };
                const te = exp.els[Math.min(i, exp.els.length - 1)];
                const ety = te ? (te.rest && te.type.k === "array" ? te.type.el : te.type) : undefined;
                return { type: widenLit(this.expr(x, cx, ety)), optional: false, rest: false };
            });
            return mkTuple(els, false);
        }
        const elExp = exp && exp.k === "array" ? exp.el : undefined;
        const types = e.els.map((x) => (x.e === "spread" ? this.iterElement(this.expr(x.expr, cx), x.pos) : widenLit(this.expr(x, cx, elExp))));
        if (!types.length) return mkArray(NEVER);
        return mkArray(mkUnion(types));
    }

    private exprMember(e: EN<"member">, cx: Cx): Type {
        const key = this.refKey(e);
        if (key && cx.flow.has(key)) {
            this.expr(e.obj, cx);
            return cx.flow.get(key)!;
        }
        let ot = this.expr(e.obj, cx);
        if (e.optional) {
            const had = members(ot).some((m) => isNullish(m) || m.k === "void");
            ot = this.nonNullable(ot);
            const r = this.propOf(ot, e.name, e.pos, true);
            return had ? mkUnion([r, UNDEFINED]) : r;
        }
        return this.propOf(ot, e.name, e.pos, false, e.obj);
    }
    private describe(obj: Expr | undefined): string {
        if (!obj) return "Object";
        if (obj.e === "id") return `'${obj.name}'`;
        return "Object";
    }
    private propOf(ot: Type, name: string, pos: number, optionalChain: boolean, objExpr?: Expr): Type {
        if (ot.k === "any") return ANY;
        if (ot.k === "unknown") {
            this.err(pos, 18046, `${this.describe(objExpr)} is of type 'unknown'.`);
            return ANY;
        }
        const nullish = members(ot).filter((m) => isNullish(m) || m.k === "void");
        if (nullish.length && !optionalChain) {
            const what = nullish.every((m) => m.k === "null") ? "null" : nullish.every((m) => m.k === "undefined" || m.k === "void") ? "undefined" : "null' or 'undefined";
            if (ot.k === "null" || ot.k === "undefined") this.err(pos, ot.k === "null" ? 18047 : 18048, `${this.describe(objExpr)} is possibly '${ot.k}'.`);
            else this.err(pos, nullish.length > 1 ? 18049 : what === "null" ? 18047 : 18048, `${this.describe(objExpr)} is possibly '${what}'.`);
            ot = this.nonNullable(ot);
            if (ot.k === "never") return ANY;
        }
        if (ot.k === "never") {
            this.err(pos, 2339, `Property '${name}' does not exist on type 'never'.`);
            return ANY;
        }
        const p = this.lookupProp(ot, name);
        if (!p) {
            this.err(pos, 2339, `Property '${name}' does not exist on type '${show(ot)}'.`);
            return ANY;
        }
        return p.type;
    }

    private exprIndex(e: EN<"index">, cx: Cx): Type {
        let ot = this.expr(e.obj, cx);
        const it = this.expr(e.idx, cx);
        if (ot.k === "any") return ANY;
        if (members(ot).some(isNullish)) {
            this.err(e.pos, 18048, `${this.describe(e.obj)} is possibly 'undefined'.`);
            ot = this.nonNullable(ot);
        }
        const r = this.indexAccess(ot, it, undefined, false);
        if (r) return r;
        const idxShown = show(widen(it));
        this.err(e.pos, 7053, `Element implicitly has an 'any' type because expression of type '${it.k === "lit" ? show(it) : idxShown}' can't be used to index type '${show(ot)}'.`);
        return ANY;
    }

    private exprAs(e: EN<"as">, cx: Cx): Type {
        if (e.type === "const") return this.constExpr(e.expr, cx);
        const target = this.ev(e.type, cx.tenv);
        const src = this.expr(e.expr, cx, target);
        const s = mkUnion(members(src).map((m) => (m.k === "lit" ? litBase(m) : m)));
        if (!isAssignable(s, target, new Set(), false) && !isAssignable(target, s, new Set(), false) && !isAssignable(src, target, new Set(), false) && !this.comparable(s, target)) {
            this.err(e.pos, 2352, `Conversion of type '${show(widen(src))}' to type '${show(target)}' may be a mistake because neither type sufficiently overlaps with the other. If this was intentional, convert the expression to 'unknown' first.`);
        }
        return target;
    }

    /** `as const`: literals stay literal, arrays become readonly tuples, objects get readonly properties */
    private constExpr(e: Expr, cx: Cx): Type {
        switch (e.e) {
            case "num":
                return lit(e.v, false);
            case "str":
                return lit(e.v, false);
            case "id":
                if (e.name === "true" || e.name === "false") return lit(e.name === "true", false);
                break;
            case "tpl": {
                const parts = e.exprs.map((x) => this.expr(x, cx));
                return mkTpl(e.texts, parts.map(regular));
            }
            case "un":
                if (e.op === "-" && e.expr.e === "num") return lit(-e.expr.v, false);
                break;
            case "arr":
                return mkTuple(e.els.map((x) => ({ type: this.constExpr(x, cx), optional: false, rest: false })), true);
            case "obj":
                return mkObj(e.props.map((p) => ({ name: p.key, type: this.constExpr(p.value, cx), optional: false, readonly: true })));
            case "as":
                if (e.type === "const") return this.constExpr(e.expr, cx);
                break;
        }
        this.err(e.pos, 1355, "A 'const' assertion can only be applied to a string, number, boolean, array or object literal.");
        return this.expr(e, cx);
    }

    /** Loose "could be equal" test used by `as` and `===` */
    private comparable(a: Type, b: Type): boolean {
        if (a.k === "any" || b.k === "any" || a.k === "unknown" || b.k === "unknown") return true;
        if (a.k === "union") return a.ts.some((m) => this.comparable(m, b));
        if (b.k === "union") return b.ts.some((m) => this.comparable(a, m));
        if (a.k === "param" || b.k === "param" || a.k === "index" || b.k === "index" || a.k === "defer" || b.k === "defer") return true;
        if (isNullish(a) || isNullish(b)) return true;
        if (a.k === "lit" && b.k === "lit") return a.v === b.v;
        return isAssignable(a, b, new Set(), false) || isAssignable(b, a, new Set(), false) || isAssignable(widen(a), widen(b), new Set(), false) || isAssignable(widen(b), widen(a), new Set(), false);
    }

    private exprBin(e: EN<"bin">, cx: Cx): Type {
        const op = e.op;
        if (op === "&&" || op === "||" || op === "??") {
            const l = this.expr(e.l, cx);
            const f = new Map(cx.flow);
            if (op === "&&") this.narrowBy(f, e.l, true, cx);
            else if (op === "||") this.narrowBy(f, e.l, false, cx);
            else this.narrowNullish(f, e.l, cx);
            const r = this.expr(e.r, { ...cx, flow: f });
            if (op === "&&") return mkUnion([this.falsyPart(l), r]);
            if (op === "||") return mkUnion([this.truthyPart(l), r]);
            return mkUnion([this.nonNullable(l), r]);
        }
        const l = this.expr(e.l, cx);
        const r = this.expr(e.r, cx);
        const wl = widen(l);
        const wr = widen(r);
        const bad = (code: number, msg: string, pos: number) => {
            this.err(pos, code, msg);
            return ANY;
        };
        switch (op) {
            case "+": {
                if (l.k === "any" || r.k === "any") return ANY;
                if (members(l).every(isStringLike) || members(r).every(isStringLike) || (members(l).some(isStringLike) && true) || members(r).some(isStringLike)) {
                    if (isNullish(l) || isNullish(r) || l.k === "void" || r.k === "void") return bad(2365, `Operator '+' cannot be applied to types '${show(wl)}' and '${show(wr)}'.`, e.pos);
                    return STRING;
                }
                if (members(l).every(isNumberLike) && members(r).every(isNumberLike)) return NUMBER;
                return bad(2365, `Operator '+' cannot be applied to types '${show(wl)}' and '${show(wr)}'.`, e.pos);
            }
            case "-":
            case "*":
            case "/":
            case "%": {
                const ok = (t: Type) => t.k === "any" || members(t).every(isNumberLike);
                if (!ok(l)) return bad(2362, "The left-hand side of an arithmetic operation must be of type 'any', 'number', 'bigint' or an enum type.", e.l.pos);
                if (!ok(r)) return bad(2363, "The right-hand side of an arithmetic operation must be of type 'any', 'number', 'bigint' or an enum type.", e.r.pos);
                return NUMBER;
            }
            case "<":
            case ">":
            case "<=":
            case ">=": {
                if (l.k !== "any" && r.k !== "any") {
                    const ln = members(wl).every(isNumberLike);
                    const rn = members(wr).every(isNumberLike);
                    if (!((ln && rn) || (!ln && !rn && this.comparable(wl, wr)))) this.err(e.pos, 2365, `Operator '${op}' cannot be applied to types '${show(wl)}' and '${show(wr)}'.`);
                }
                return BOOLEAN;
            }
            case "===":
            case "!==":
            case "==":
            case "!=": {
                if (!this.comparable(l, r)) this.err(e.pos, 2367, `This comparison appears to be unintentional because the types '${show(l.k === "lit" ? l : wl)}' and '${show(r.k === "lit" ? r : wr)}' have no overlap.`);
                return BOOLEAN;
            }
            case "in":
                return BOOLEAN;
            case "instanceof":
                return BOOLEAN;
        }
        return ANY;
    }

    private falsyPart(t: Type): Type {
        const out: Type[] = [];
        for (const m of members(t)) {
            if (m.k === "string") out.push(lit("", false));
            else if (m.k === "number") out.push(lit(0, false));
            else if (m.k === "lit") {
                if (!m.v) out.push(m);
            } else if (isNullish(m) || m.k === "void") out.push(m);
            else if (m.k === "any" || m.k === "unknown" || m.k === "param") out.push(m);
        }
        return mkUnion(out);
    }
    private truthyPart(t: Type): Type {
        return mkUnion(members(t).filter((m) => !(isNullish(m) || m.k === "void" || (m.k === "lit" && !m.v))));
    }

    private exprUn(e: EN<"un">, cx: Cx): Type {
        if (e.op === "typeof") {
            this.expr(e.expr, cx);
            return mkUnion(TYPEOF_TAGS.map((t) => lit(t, false)));
        }
        const t = this.expr(e.expr, cx);
        if (e.op === "!") return BOOLEAN;
        if (e.op === "void") return UNDEFINED;
        if (t.k === "lit" && typeof t.v === "number") return lit(e.op === "-" ? -t.v : t.v, true);
        if (!(t.k === "any" || members(t).every(isNumberLike))) this.err(e.pos, 2365, `The operand of a unary '${e.op}' operator must be of type number here.`);
        return NUMBER;
    }

    private exprAssign(e: EN<"assign">, cx: Cx): Type {
        const t = e.target;
        if (t.e === "id") {
            const info = cx.scope.find(t.name);
            if (!info) {
                this.err(t.pos, 2304, `Cannot find name '${t.name}'.`);
                this.expr(e.value, cx);
                return ANY;
            }
            const declared = this.varType(info);
            const v = this.expr(e.value, cx, declared);
            if (info.isConst) this.err(t.pos, 2588, `Cannot assign to '${t.name}' because it is a constant.`);
            else {
                this.checkAssign(v, declared, e.value.pos, e.value);
                if (declared.k === "union") {
                    const kept = declared.ts.filter((m) => isAssignable(regular(v), m));
                    cx.flow.set(t.name, kept.length ? mkUnion(kept) : declared);
                } else cx.flow.delete(t.name);
            }
            for (const k of [...cx.flow.keys()]) if (k.startsWith(t.name + ".")) cx.flow.delete(k);
            return v;
        }
        if (t.e === "member") {
            const ot = this.expr(t.obj, cx);
            const p = ot.k === "any" ? { type: ANY, readonly: false, optional: false } : this.lookupProp(this.nonNullable(ot), t.name);
            if (!p) {
                this.err(t.pos, 2339, `Property '${t.name}' does not exist on type '${show(ot)}'.`);
                this.expr(e.value, cx);
                return ANY;
            }
            const v = this.expr(e.value, cx, p.type);
            if (p.readonly) this.err(t.pos, 2540, `Cannot assign to '${t.name}' because it is a read-only property.`);
            this.checkAssign(v, p.type, e.value.pos, e.value);
            const k = this.refKey(t);
            if (k) {
                if (p.type.k === "union") {
                    const kept = p.type.ts.filter((m) => isAssignable(regular(v), m));
                    if (kept.length) cx.flow.set(k, mkUnion(kept));
                    else cx.flow.delete(k);
                } else cx.flow.delete(k);
            }
            return v;
        }
        if (t.e === "index") {
            const ot = this.expr(t.obj, cx);
            const it = this.expr(t.idx, cx);
            const r = ot.k === "any" ? ANY : this.indexAccess(ot, it, undefined, false);
            const v = this.expr(e.value, cx, r ?? undefined);
            if (!r) this.err(t.pos, 7053, `Element implicitly has an 'any' type because expression of type '${show(widen(it))}' can't be used to index type '${show(ot)}'.`);
            else {
                if (ot.k === "tuple" && ot.ro) this.err(t.pos, 2542, `Index signature in type '${show(ot)}' only permits reading.`);
                else if (ot.k === "array" && ot.ro) this.err(t.pos, 2542, `Index signature in type '${show(ot)}' only permits reading.`);
                this.checkAssign(v, r, e.value.pos, e.value);
            }
            return v;
        }
        this.err(t.pos, 2364, "The left-hand side of an assignment expression must be a variable or a property access.");
        return ANY;
    }

    // ---------- assignment errors ----------
    explain(src: Type, target: Type): string {
        const hasLit = (t: Type): boolean => members(t).some((m) => (m.k === "lit" && typeof m.v !== "boolean") || m.k === "tpl" || m.k === "keyof");
        const sh = show(hasLit(target) ? src : widen(src));
        const head = `Type '${sh}' is not assignable to type '${show(target)}'.`;
        const tp = target.k === "obj" ? target : null;
        if (tp && (src.k === "obj" || src.k === "inter") && propsOf(src)) {
            const sp = propsOf(src)!;
            const missing = tp.props.find((p) => !p.optional && !sp.some((q) => q.name === p.name));
            if (missing) return `Property '${missing.name}' is missing in type '${sh}' but required in type '${show(target)}'.`;
            if (src.k === "obj" && src.fresh && !tp.index) {
                const extra = src.props.find((p) => !tp.props.some((q) => q.name === p.name));
                if (extra) return `Object literal may only specify known properties, and '${extra.name}' does not exist in type '${show(target)}'.`;
            }
            for (const p of tp.props) {
                const q = sp.find((x) => x.name === p.name);
                if (q && !isAssignable(q.type, p.type)) return `${head}\n  Types of property '${p.name}' are incompatible.\n    Type '${show(widen(q.type) === q.type || hasLit(p.type) ? q.type : widen(q.type))}' is not assignable to type '${show(p.type)}'.`;
                if (q && q.optional && !p.optional) return `Property '${p.name}' is optional in type '${sh}' but required in type '${show(target)}'.`;
            }
        }
        if (target.k === "union" && src.k === "obj" && src.fresh) {
            const names = new Set(target.ts.flatMap((m) => (propsOf(m) ?? []).map((p) => p.name)));
            const extra = src.props.find((p) => !names.has(p.name));
            if (extra) return `Object literal may only specify known properties, and '${extra.name}' does not exist in type '${show(target)}'.`;
        }
        return head;
    }
    /** where an object literal has a property the target does not know: the real compiler points at that property */
    private excessPos(node: Expr, target: Type): number | null {
        if (node.e !== "obj") return null;
        const known = new Set(members(target).flatMap((m) => (propsOf(m) ?? []).map((p) => p.name)));
        if (members(target).some((m) => indexOf(m))) return null;
        for (const p of node.props) {
            if (!known.has(p.key)) return p.pos;
            const ex = this.expectedProp(target, p.key);
            const inner = ex && p.value.e === "obj" ? this.excessPos(p.value, ex) : null;
            if (inner !== null) return inner;
        }
        return null;
    }
    /** a property of an object literal that has the wrong type: the real compiler points at that property */
    private elaborate(node: Expr, src: Type, target: Type): number | null {
        if (node.e !== "obj" || src.k !== "obj") return null;
        for (const p of node.props) {
            if (p.spread) continue;
            const sp = src.props.find((x) => x.name === p.key);
            const ex = this.expectedProp(target, p.key);
            if (!sp || !ex) continue;
            if (!isAssignable(sp.type, ex)) return this.elaborate(p.value, sp.type, ex) ?? p.pos;
        }
        return null;
    }
    checkAssign(src: Type, target: Type, pos: number, node?: Expr): boolean {
        if (isAssignable(src, target)) return true;
        const at = node ? (this.elaborate(node, src, target) ?? (isAssignable(src, target, new Set(), false) ? this.excessPos(node, target) : null)) : null;
        this.err(at ?? pos, 2322, this.explain(src, target));
        return false;
    }

    // ---------- calls ----------
    private isContextSensitive(a: Expr): boolean {
        return a.e === "arrow" && a.params.some((p) => !p.type);
    }
    private exprCall(e: EN<"call">, cx: Cx, expected?: Type): Type {
        if (e.isNew) {
            e.args.forEach((a) => this.expr(a, cx));
            const nm = e.callee.e === "id" ? e.callee.name : "";
            const decl = this.userIfaces.get(nm) ?? this.preIfaces.get(nm);
            if (!decl || decl.tparams.length) {
                this.err(e.pos, 2304, `Cannot find name '${nm}'.`);
                return ANY;
            }
            return this.instIface(decl, [], { pos: e.pos });
        }
        let ft = this.expr(e.callee, cx);
        if (ft.k === "any") {
            e.args.forEach((a) => this.expr(a, cx));
            return ANY;
        }
        if (ft.k === "union") {
            const fns = ft.ts.filter(isFnType);
            if (fns.length === ft.ts.length && fns.length) ft = fns[0];
        }
        if (ft.k !== "fn") {
            e.args.forEach((a) => this.expr(a, cx));
            this.err(e.pos, 2349, "This expression is not callable.");
            return ANY;
        }
        void expected;
        return this.applySig(ft.sig, e.args, e.targs, cx, e);
    }

    private applySig(sig: Sig, args: Expr[], targs: TypeNode[], cx: Cx, node: Expr): Type {
        const tps = sig.tparams;
        let m: Subst = new Map();
        let inferring = false;
        const cands = new Map<Type, { co: Type[]; contra: Type[] }>();
        if (tps.length) {
            if (targs.length) {
                const required = tps.filter((p) => !p.def).length;
                if (targs.length > tps.length || targs.length < required) {
                    this.err(node.pos, 2558, `Expected ${required === tps.length ? tps.length : `${required}-${tps.length}`} type arguments, but got ${targs.length}.`);
                }
                tps.forEach((p, i) => {
                    const a = targs[i] ? this.ev(targs[i], cx.tenv) : p.def ? subst(p.def, m) : (p.constraint ?? UNKNOWN);
                    m.set(p, a);
                    if (targs[i] && p.constraint) {
                        const c = subst(p.constraint, m);
                        if (!isGeneric(a) && !isGeneric(c) && !isAssignable(a, c)) this.err(targs[i].pos, 2344, `Type '${show(a)}' does not satisfy the constraint '${show(c)}'.`);
                    }
                });
            } else inferring = true;
        }
        const isTP = (t: Type) => tps.includes(t as TParamType);
        const sink = (target: Type, src: Type, co: boolean) => {
            const c = cands.get(target) ?? { co: [], contra: [] };
            (co ? c.co : c.contra).push(src);
            cands.set(target, c);
        };
        const paramAt = (i: number): Type | null => {
            const last = sig.params[sig.params.length - 1];
            if (i < sig.params.length && !sig.params[i].rest) return sig.params[i].type;
            if (last && last.rest) return last.type.k === "array" ? last.type.el : last.type.k === "tuple" ? (last.type.els[i - (sig.params.length - 1)]?.type ?? null) : last.type;
            return null;
        };
        const fixed = new Set<Type>();
        const frozen = new Map<Type, Type>();
        const solve = (): Subst => {
            const out: Subst = new Map(m);
            for (const p of tps) {
                if (frozen.has(p)) {
                    out.set(p, frozen.get(p)!);
                    continue;
                }
                const c = cands.get(p);
                const prim = p.constraint ? members(p.constraint).some((x) => x.k === "string" || x.k === "number" || x.k === "lit" || x.k === "keyof" || x.k === "tpl") : false;
                const atTop = !fixed.has(p) && (sig.ret === p || (sig.ret.k === "union" && sig.ret.ts.includes(p)));
                let inferred: Type | undefined;
                if (c && c.co.length) {
                    const list = prim ? c.co.map(regular) : atTop ? c.co : c.co.map(widen);
                    const sameBaseLits = list.length > 1 && list.every((x) => x.k === "lit" && typeof x.v === typeof (list[0] as { v: unknown }).v);
                    if (prim || sameBaseLits) inferred = mkUnion(list);
                    else inferred = list.find((x) => list.every((y) => isAssignable(y, x))) ?? list[0];
                } else if (c && c.contra.length) inferred = mkInter(c.contra);
                if (inferred) {
                    if (p.constraint) {
                        const con = subst(p.constraint, out);
                        if (!isGeneric(con) && !isAssignable(inferred, con)) inferred = con;
                    }
                    out.set(p, inferred);
                } else if (!out.has(p) || inferring) out.set(p, p.def ? subst(p.def, out) : (p.constraint ? subst(p.constraint, out) : UNKNOWN));
            }
            return out;
        };
        const argTypes: Type[] = [];
        const sensitive: number[] = [];
        args.forEach((a, i) => {
            const pt = paramAt(i);
            if (this.isContextSensitive(a)) {
                sensitive.push(i);
                return;
            }
            const expectedT = pt ? (inferring ? subst(pt, solveSoft()) : subst(pt, m)) : undefined;
            const at = this.expr(a, cx, expectedT);
            argTypes[i] = at;
            if (inferring && pt) inferInto(pt, at, true, isTP, sink);
        });
        function solveSoft(): Subst {
            return new Map();
        }
        if (inferring) m = solve();
        for (const i of sensitive) {
            const pt = paramAt(i);
            // the type parameters used by the callback's own parameters are settled now
            if (inferring && pt && pt.k === "fn") {
                const used = new Set<Type>();
                const collect = (t: Type, depth = 0) => {
                    if (depth > 6) return;
                    if (t.k === "param") used.add(t);
                    else if (t.k === "array") collect(t.el, depth + 1);
                    else if (t.k === "union" || t.k === "inter") t.ts.forEach((x) => collect(x, depth + 1));
                    else if (t.k === "tuple") t.els.forEach((x) => collect(x.type, depth + 1));
                    else if (t.k === "obj") t.props.forEach((x) => collect(x.type, depth + 1));
                    else if (t.k === "ref") t.args.forEach((x) => collect(x, depth + 1));
                    else if (t.k === "fn") t.sig.params.forEach((x) => collect(x.type, depth + 1));
                };
                pt.sig.params.forEach((x) => collect(x.type));
                for (const p of tps) {
                    if (used.has(p) && !frozen.has(p) && cands.has(p)) {
                        fixed.add(p);
                        frozen.set(p, solve().get(p)!);
                    }
                }
                m = solve();
            }
            const expectedT = pt ? subst(pt, m) : undefined;
            const at = this.expr(args[i], cx, expectedT);
            argTypes[i] = at;
            if (inferring && pt) {
                inferInto(pt, at, true, isTP, sink);
                m = solve();
            }
        }
        if (inferring) m = solve();
        // arity
        const required = sig.params.filter((p) => !p.optional && !p.rest).length;
        const hasRest = sig.params.some((p) => p.rest);
        const max = hasRest ? Infinity : sig.params.length;
        if (args.length < required || args.length > max) {
            const want = hasRest || required !== sig.params.length ? (args.length < required ? `at least ${required}` : `${required}-${max}`) : String(required);
            const msg = `Expected ${args.length > max ? (required === max ? String(max) : `${required}-${max}`) : want} arguments, but got ${args.length}.`;
            this.err(args.length > max ? args[max].pos : node.pos, 2554, msg);
        } else {
            args.forEach((a, i) => {
                const pt = paramAt(i);
                if (!pt) return;
                const target = subst(pt, m);
                const optionalParam = i < sig.params.length && sig.params[i].optional;
                if (!isAssignable(argTypes[i], target) && !(optionalParam && argTypes[i].k === "undefined")) {
                    const detail = argTypes[i].k === "obj" && (argTypes[i] as Extract<Type, { k: "obj" }>).fresh ? this.explain(argTypes[i], target) : null;
                    const hasLit = members(target).some((x) => x.k === "lit" || x.k === "tpl" || x.k === "keyof");
                    this.err(this.elaborate(a, argTypes[i], target) ?? this.excessPos(a, target) ?? a.pos, 2345, detail && !detail.startsWith("Type '") ? detail : `Argument of type '${show(hasLit ? argTypes[i] : widen(argTypes[i]))}' is not assignable to parameter of type '${show(target)}'.`);
                }
            });
        }
        return subst(sig.ret, m);
    }

    // ---------- functions and arrows ----------
    private exprArrow(e: EN<"arrow">, cx: Cx, expected?: Type): Type {
        let exp: Sig | undefined;
        if (expected) {
            const f = members(expected).find(isFnType);
            if (f && f.k === "fn") exp = f.sig;
        }
        let tenv = cx.tenv;
        const tps: TParamType[] = [];
        if (e.tparams.length) {
            tenv = new Map(tenv);
            for (const p of e.tparams) {
                const tp = mkParam(p.name);
                tps.push(tp);
                tenv.set(p.name, tp);
            }
            e.tparams.forEach((p, i) => {
                if (p.constraint) tps[i].constraint = this.ev(p.constraint, tenv);
            });
        }
        const scope = new Scope(cx.scope);
        const params: SParam[] = e.params.map((p, i) => {
            let t: Type;
            if (p.type) t = this.ev(p.type, tenv);
            else if (exp && exp.params[i]) {
                const ep = exp.params[i];
                t = p.rest ? (ep.rest ? ep.type : mkArray(ep.type)) : ep.rest && ep.type.k === "array" ? ep.type.el : ep.type;
                if (isGeneric(t) && t.k === "param") t = t.constraint ?? UNKNOWN;
            } else {
                this.err(e.pos, 7006, `Parameter '${p.name}' implicitly has an 'any' type.`);
                t = ANY;
            }
            const full = p.optional && !p.def ? withUndefined(t) : t;
            if (p.def) this.checkAssign(this.expr(p.def, cx, full), full, p.def.pos);
            scope.vars.set(p.name, { type: p.rest ? full : full, isConst: false });
            return { name: p.name, type: full, optional: p.optional, rest: p.rest };
        });
        const declaredRet = e.ret ? this.ev(e.ret, tenv) : undefined;
        const ctxRet = declaredRet ?? exp?.ret;
        const fnCx: FnCx = { ret: declaredRet, returns: [], sawReturn: false };
        const inner: Cx = { scope, flow: new Map(), tenv, fn: fnCx };
        let ret: Type;
        const saved = this.curScope;
        this.curScope = scope;
        try {
            if (Array.isArray(e.body)) {
                const reach = this.stmts(e.body, inner);
                ret = declaredRet ?? this.inferReturn(fnCx, reach, ctxRet);
                if (declaredRet && reach && !this.allowsImplicitReturn(declaredRet) && e.body.length >= 0 && fnCx.returns.length === 0 && !this.endsWithThrow(e.body)) {
                    this.err(e.ret ? e.ret.pos : e.pos, 2355, "A function whose declared type is neither 'undefined', 'void', nor 'any' must return a value.");
                } else if (declaredRet && reach && !this.allowsImplicitReturn(declaredRet) && fnCx.returns.length > 0) {
                    this.err(e.ret ? e.ret.pos : e.pos, 2366, "Function lacks ending return statement and return type does not include 'undefined'.");
                }
            } else {
                const bt = this.expr(e.body, inner, ctxRet);
                if (declaredRet) {
                    if (declaredRet.k !== "void") this.checkAssign(bt, declaredRet, e.body.pos, e.body as Expr);
                    ret = declaredRet;
                } else ret = ctxRet && members(ctxRet).some((m) => m.k === "lit") ? bt : widen(bt);
                if (!declaredRet && exp && exp.ret.k !== "void" && !isGeneric(exp.ret)) {
                    // a callback's result must fit what the caller wants
                }
            }
        } finally {
            this.curScope = saved;
        }
        return mkFn({ tparams: tps, params, ret });
    }
    private endsWithThrow(body: Stmt[]): boolean {
        const last = body[body.length - 1];
        return !!last && last.s === "throw";
    }
    private allowsImplicitReturn(ret: Type): boolean {
        return ret.k === "undefined" || members(ret).some((m) => m.k === "void" || m.k === "any");
    }
    private inferReturn(f: FnCx, reachableEnd: boolean, ctxRet?: Type): Type {
        const types = f.returns.slice();
        if (reachableEnd && types.length) types.push(UNDEFINED);
        if (!types.length) return reachableEnd ? VOID : NEVER;
        const u = mkUnion(types);
        return ctxRet && members(ctxRet).some((m) => m.k === "lit") ? u : u.k === "lit" ? widen(u) : u.k === "union" ? mkUnion(u.ts.map((m) => (m.k === "lit" ? m : widen(m)))) : widen(u);
    }

    // ---------- narrowing ----------
    private quietType(e: Expr, cx: Cx): Type {
        return this.quiet(() => this.expr(e, cx));
    }
    private setRef(flow: Flow, e: Expr, t: Type) {
        const k = this.refKey(e);
        if (k) flow.set(k, t);
    }

    narrowBy(flow: Flow, cond: Expr, assume: boolean, cx: Cx): void {
        const c2: Cx = { ...cx, flow };
        switch (cond.e) {
            case "un":
                if (cond.op === "!") this.narrowBy(flow, cond.expr, !assume, cx);
                return;
            case "bin": {
                const op = cond.op;
                if (op === "&&" || op === "||") {
                    const both = op === "&&" ? assume : !assume;
                    if (both) {
                        this.narrowBy(flow, cond.l, assume, cx);
                        this.narrowBy(flow, cond.r, assume, c2);
                    } else {
                        // one side decides: either the left one alone, or the left one the other way round and then the right one
                        const f1: Flow = new Map(flow);
                        this.narrowBy(f1, cond.l, assume, cx);
                        const f2: Flow = new Map(flow);
                        this.narrowBy(f2, cond.l, !assume, cx);
                        this.narrowBy(f2, cond.r, assume, { ...cx, flow: f2 });
                        this.mergeFlows(flow, f1, f2);
                    }
                    return;
                }
                if (op === "===" || op === "!==" || op === "==" || op === "!=") {
                    const eq = op === "===" || op === "==";
                    const loose = op === "==" || op === "!=";
                    const a = eq ? assume : !assume;
                    this.narrowEquals(flow, cond.l, cond.r, a, loose, cx);
                    return;
                }
                if (op === "instanceof" && cond.r.e === "id") {
                    const k = this.refKey(cond.l);
                    const decl = this.userIfaces.get(cond.r.name) ?? this.preIfaces.get(cond.r.name);
                    if (!k || !decl || decl.tparams.length) return;
                    const inst = this.instIface(decl, [], { pos: cond.pos });
                    const cur = flow.get(k) ?? this.quietType(cond.l, c2);
                    flow.set(k, this.narrowGuard(cur, inst, assume));
                    return;
                }
                if (op === "in" && cond.l.e === "str") {
                    const k = this.refKey(cond.r);
                    if (!k) return;
                    const cur = flow.get(k) ?? this.quietType(cond.r, c2);
                    flow.set(k, this.narrowIn(cur, cond.l.v, assume));
                }
                return;
            }
            case "call": {
                const ft = this.quietType(cond.callee, c2);
                if (ft.k !== "fn" || !ft.sig.guard) return;
                const arg = cond.args[ft.sig.guard.index];
                if (!arg) return;
                const k = this.refKey(arg);
                if (!k) return;
                const cur = flow.get(k) ?? this.quietType(arg, c2);
                flow.set(k, this.narrowGuard(cur, ft.sig.guard.type, assume));
                return;
            }
            default: {
                const k = this.refKey(cond);
                if (!k) return;
                const cur = flow.get(k) ?? this.quietType(cond, c2);
                flow.set(k, this.narrowTruthy(cur, assume));
            }
        }
    }

    private narrowNullish(flow: Flow, left: Expr, cx: Cx) {
        const k = this.refKey(left);
        if (!k) return;
        const cur = flow.get(k) ?? this.quietType(left, { ...cx, flow });
        flow.set(k, mkUnion(members(cur).filter((m) => isNullish(m) || m.k === "void")));
    }

    private narrowEquals(flow: Flow, l: Expr, r: Expr, assume: boolean, loose: boolean, cx: Cx) {
        const c2: Cx = { ...cx, flow };
        // typeof x === "string"
        const typeofSide = l.e === "un" && l.op === "typeof" ? l : r.e === "un" && r.op === "typeof" ? r : null;
        if (typeofSide && typeofSide.e === "un") {
            const other = typeofSide === l ? r : l;
            const k = this.refKey(typeofSide.expr);
            if (k && other.e === "str") {
                const cur = flow.get(k) ?? this.quietType(typeofSide.expr, c2);
                flow.set(k, this.narrowTypeof(cur, other.v, assume));
            }
            return;
        }
        let refSide = l;
        let valSide = r;
        if (!this.refKey(l) || (this.refKey(r) && this.isUnitExpr(l, c2))) {
            refSide = r;
            valSide = l;
        }
        const k = this.refKey(refSide);
        if (!k) return;
        const vt = this.quietType(valSide, c2);
        if (!(vt.k === "lit" || isNullish(vt))) return;
        const unit = regular(vt);
        const cur = flow.get(k) ?? this.quietType(refSide, c2);
        flow.set(k, this.narrowEq(cur, unit, assume, loose));
        // discriminant: x.kind === "a" narrows x
        if (refSide.e === "member" && !refSide.optional) {
            const pk = this.refKey(refSide.obj);
            if (pk) {
                const po = flow.get(pk) ?? this.quietType(refSide.obj, c2);
                if (po.k !== "any" && po.k !== "unknown") flow.set(pk, this.narrowDiscriminant(po, refSide.name, unit, assume));
            }
        }
    }
    private isUnitExpr(e: Expr, cx: Cx): boolean {
        if (e.e === "str" || e.e === "num") return true;
        if (e.e === "id" && ["null", "undefined", "true", "false"].includes(e.name)) return true;
        void cx;
        return false;
    }

    private typeofMatches(m: Type, tag: string): boolean {
        switch (tag) {
            case "string":
                return isStringLike(m);
            case "number":
                return isNumberLike(m);
            case "boolean":
                return m.k === "lit" && typeof m.v === "boolean";
            case "bigint":
                return m.k === "bigint";
            case "symbol":
                return m.k === "symbol";
            case "undefined":
                return m.k === "undefined" || m.k === "void";
            case "object":
                return m.k === "obj" || m.k === "array" || m.k === "tuple" || m.k === "ref" || m.k === "null" || m.k === "object";
            case "function":
                return m.k === "fn";
        }
        return false;
    }
    narrowTypeof(cur: Type, tag: string, assume: boolean): Type {
        const primFor = (): Type | null =>
            tag === "string" ? STRING : tag === "number" ? NUMBER : tag === "boolean" ? BOOLEAN : tag === "bigint" ? prim("bigint") : tag === "symbol" ? prim("symbol") : tag === "undefined" ? UNDEFINED : null;
        if (cur.k === "unknown") {
            if (!assume) return cur;
            if (tag === "object") return mkUnion([prim("object"), NULL]);
            return primFor() ?? cur;
        }
        if (cur.k === "any") return assume ? (primFor() ?? cur) : cur;
        const out: Type[] = [];
        for (const m of members(cur)) {
            if (m.k === "param") {
                const c = m.constraint;
                const ms = c ? members(c) : [];
                const all = ms.length > 0 && ms.every((x) => this.typeofMatches(x, tag));
                const none = ms.length > 0 && ms.every((x) => !this.typeofMatches(x, tag));
                if (assume) {
                    if (all) out.push(m);
                    else if (!none) out.push(primFor() ? mkInter([m, primFor()!]) : m);
                } else if (!all) out.push(m);
            } else if (this.typeofMatches(m, tag) === assume) out.push(m);
        }
        return mkUnion(out);
    }

    narrowEq(cur: Type, u: Type, assume: boolean, loose: boolean): Type {
        const nullishU = isNullish(u);
        if (cur.k === "any") return cur;
        if (cur.k === "unknown") return assume ? (u.k === "lit" || nullishU ? u : cur) : cur;
        const out: Type[] = [];
        for (const m of members(cur)) {
            if (assume) {
                let keep: boolean;
                if (nullishU) keep = loose ? isNullish(m) || m.k === "void" : m.k === u.k || (u.k === "undefined" && m.k === "void");
                else keep = m.k === "param" || isAssignable(u, m) || isAssignable(m, u);
                if (!keep) continue;
                // replace a wide primitive by the literal that was compared with
                if (!nullishU && (m.k === "string" || m.k === "number") && u.k === "lit") out.push(u);
                else out.push(m);
            } else {
                if (nullishU) {
                    if (loose ? isNullish(m) || m.k === "void" : m.k === u.k || (u.k === "undefined" && m.k === "void")) continue;
                } else if (m.k === "lit" && u.k === "lit" && m.v === u.v) continue;
                out.push(m);
            }
        }
        return mkUnion(out);
    }

    narrowTruthy(cur: Type, assume: boolean): Type {
        if (cur.k === "any") return cur;
        if (cur.k === "unknown") return assume ? mkObj([]) : cur;
        const out: Type[] = [];
        for (const m of members(cur)) {
            if (assume) {
                if (isNullish(m) || m.k === "void" || (m.k === "lit" && !m.v)) continue;
                out.push(m);
            } else {
                if (m.k === "lit") {
                    if (!m.v) out.push(m);
                } else if (m.k === "string") out.push(m);
                else if (m.k === "number") out.push(m);
                else if (isNullish(m) || m.k === "void" || m.k === "param") out.push(m);
            }
        }
        return mkUnion(out);
    }

    narrowIn(cur: Type, key: string, assume: boolean): Type {
        const out: Type[] = [];
        for (const m of members(cur)) {
            const p = m.k === "any" || m.k === "unknown" ? null : this.lookupProp(m, key);
            const objLike = m.k === "obj" || m.k === "inter" || m.k === "array" || m.k === "tuple" || m.k === "fn" || m.k === "param";
            if (!objLike) {
                if (!assume && !(m.k === "any")) out.push(m);
                else if (m.k === "any" || m.k === "unknown") out.push(m);
                continue;
            }
            if (assume) {
                if (p) out.push(m);
            } else if (!p || p.optional) out.push(m);
        }
        return mkUnion(out);
    }

    narrowGuard(cur: Type, g: Type, assume: boolean): Type {
        if (assume) {
            if (cur.k === "any") return g;
            const kept = members(cur).filter((m) => isAssignable(m, g));
            if (kept.length) return mkUnion(kept);
            if (isAssignable(g, cur)) return g;
            return mkInter([cur, g]);
        }
        if (cur.k === "any" || cur.k === "unknown") return cur;
        return mkUnion(members(cur).filter((m) => !isAssignable(m, g)));
    }

    narrowDiscriminant(cur: Type, prop: string, u: Type, assume: boolean): Type {
        return mkUnion(
            members(cur).filter((m) => {
                const p = this.lookupProp(m, prop);
                if (!p) return !assume;
                const pt = p.type;
                if (assume) return members(pt).some((x) => isAssignable(u, x) || isAssignable(x, u) || x.k === "param");
                return !(pt.k === "lit" && u.k === "lit" ? pt.v === u.v : isNullish(pt) && pt.k === u.k);
            }),
        );
    }

    // ---------- statements ----------
    /** Check a list of statements. Returns true when the end of the list can be reached. */
    stmts(list: Stmt[], cx: Cx): boolean {
        let reachable = true;
        let c = cx;
        for (const s of list) {
            if (!this.stmt(s, c)) {
                if (reachable) {
                    reachable = false;
                    // code after a return is still checked, with the declared types
                    c = { ...cx, flow: new Map() };
                }
            }
        }
        return reachable;
    }
    private mergeFlows(into: Flow, a: Flow, b: Flow) {
        into.clear();
        for (const [k, v] of a) {
            const w = b.get(k);
            if (w) into.set(k, identical(v, w) ? v : mkUnion([v, w]));
        }
    }

    private stmt(s: Stmt, cx: Cx): boolean {
        switch (s.s) {
            case "alias":
                this.touchAlias(s);
                return true;
            case "iface":
                this.touchIface(s);
                return true;
            case "var":
                this.stmtVar(s, cx);
                return true;
            case "func":
                this.stmtFunc(s, cx);
                return true;
            case "expr":
                this.expr(s.expr, cx);
                return true;
            case "block": {
                const inner: Cx = { ...cx, scope: new Scope(cx.scope), flow: new Map(cx.flow) };
                const r = this.stmts(s.body, inner);
                if (r) {
                    for (const [k, v] of inner.flow) if (cx.flow.has(k)) cx.flow.set(k, v);
                }
                return r;
            }
            case "return": {
                const f = cx.fn;
                if (!f) {
                    this.err(s.pos, 1108, "A 'return' statement can only be used within a function body.");
                    return false;
                }
                f.sawReturn = true;
                if (s.expr) {
                    const t = this.expr(s.expr, cx, f.ret);
                    if (f.ret) {
                        if (f.ret.k !== "void" || !isAssignable(t, UNDEFINED)) {
                            if (f.ret.k === "void" && t.k !== "undefined" && !isAssignable(t, VOID)) this.err(s.expr.pos, 2322, `Type '${show(widen(t))}' is not assignable to type 'void'.`);
                            else if (f.ret.k !== "void") this.checkAssign(t, f.ret, s.expr.pos, s.expr);
                        }
                    }
                    f.returns.push(t);
                } else {
                    if (f.ret && !this.allowsImplicitReturn(f.ret)) this.err(s.pos, 2322, `Type 'undefined' is not assignable to type '${show(f.ret)}'.`);
                    f.returns.push(UNDEFINED);
                }
                return false;
            }
            case "throw":
                this.expr(s.expr, cx);
                return false;
            case "destructure": {
                const it = this.expr(s.init, cx);
                for (const n of s.names) {
                    let t: Type;
                    if (it.k === "any") t = ANY;
                    else if (s.shape === "array") {
                        const r = this.indexAccess(it, lit(Number(n.key), false), undefined, false);
                        if (!r) this.err(s.pos, 2488, `Type '${show(it)}' is not an array type or a tuple.`);
                        t = r ?? ANY;
                    } else {
                        const p = this.lookupProp(this.nonNullable(it), n.key);
                        if (!p) this.err(s.pos, 2339, `Property '${n.key}' does not exist on type '${show(it)}'.`);
                        t = p?.type ?? ANY;
                    }
                    const info: VarInfo = { type: s.kind === "const" ? t : widen(t), isConst: s.kind === "const" };
                    cx.scope.vars.set(n.name, info);
                    if (!this.locals.has(n.name)) this.locals.set(n.name, info.type!);
                }
                return true;
            }
            case "forof": {
                const it = this.expr(s.iter, cx);
                const el = this.iterElement(it, s.iter.pos);
                const inner: Cx = { ...cx, scope: new Scope(cx.scope), flow: new Map(cx.flow) };
                inner.scope.vars.set(s.name, { type: s.kind === "const" ? el : widen(el), isConst: s.kind === "const" });
                if (!this.locals.has(s.name)) this.locals.set(s.name, el);
                this.stmts(s.body, inner);
                return true;
            }
            case "break":
                return false;
            case "if":
                return this.stmtIf(s, cx);
            case "switch":
                return this.stmtSwitch(s, cx);
        }
    }

    private stmtIf(s: SN<"if">, cx: Cx): boolean {
        this.expr(s.test, cx);
        const yf: Flow = new Map(cx.flow);
        this.narrowBy(yf, s.test, true, cx);
        const nf: Flow = new Map(cx.flow);
        this.narrowBy(nf, s.test, false, cx);
        const ry = this.stmts(s.yes, { ...cx, scope: new Scope(cx.scope), flow: yf });
        const rn = s.no ? this.stmts(s.no, { ...cx, scope: new Scope(cx.scope), flow: nf }) : true;
        if (ry && rn) this.mergeFlows(cx.flow, yf, nf);
        else if (ry) this.replaceFlow(cx.flow, yf);
        else if (rn) this.replaceFlow(cx.flow, nf);
        return ry || rn;
    }
    private replaceFlow(into: Flow, from: Flow) {
        into.clear();
        for (const [k, v] of from) into.set(k, v);
    }

    private stmtSwitch(s: SN<"switch">, cx: Cx): boolean {
        const entry = cx.flow;
        const synth = (test: Expr, op: "===" | "!=="): Expr => ({ e: "bin", op, l: s.subject, r: test, pos: test.pos });
        const subjectType = this.expr(s.subject, cx);
        for (const c of s.cases) {
            if (!c.test) continue;
            const tt = this.expr(c.test, cx);
            if (!this.comparable(tt, subjectType)) this.err(c.test.pos, 2678, `Type '${show(tt)}' is not comparable to type '${show(subjectType)}'.`);
        }
        let anyBreakOrEnd = false;
        let hasDefault = false;
        let pending: Expr[] = [];
        let lastReach = false;
        const afterFlows: Flow[] = [];
        for (const c of s.cases) {
            if (c.test) pending.push(c.test);
            else hasDefault = true;
            let f: Flow;
            if (!c.test) {
                f = new Map(entry);
                for (const o of s.cases) if (o.test) this.narrowBy(f, synth(o.test, "!=="), true, cx);
                // empty cases right above `default` fall into it
                for (const t of pending) {
                    const g = new Map(entry);
                    this.narrowBy(g, synth(t, "==="), true, cx);
                    const merged: Flow = new Map();
                    this.mergeFlows(merged, f, g);
                    f = merged;
                }
                pending = [];
            } else {
                const fs = pending.map((t) => {
                    const g = new Map(entry);
                    this.narrowBy(g, synth(t, "==="), true, cx);
                    return g;
                });
                f = fs[0];
                for (let i = 1; i < fs.length; i++) {
                    const merged: Flow = new Map();
                    this.mergeFlows(merged, f, fs[i]);
                    f = merged;
                }
            }
            if (c.body.length === 0) continue;
            pending = [];
            const hasBreak = this.containsBreak(c.body);
            const r = this.stmts(c.body.filter((x) => x.s !== "break"), { ...cx, scope: new Scope(cx.scope), flow: f });
            lastReach = r;
            if (hasBreak || r) {
                anyBreakOrEnd = true;
                afterFlows.push(f);
            }
        }
        const lastClause = s.cases[s.cases.length - 1];
        if (lastClause && lastClause.body.length === 0) anyBreakOrEnd = true;
        // exhaustive switch: every case is handled
        let exhaustive = hasDefault;
        if (!hasDefault) {
            const f = new Map(entry);
            for (const o of s.cases) if (o.test) this.narrowBy(f, synth(o.test, "!=="), true, cx);
            const t = this.quietType(s.subject, { ...cx, flow: f });
            exhaustive = t.k === "never";
        }
        void lastReach;
        if (!anyBreakOrEnd && exhaustive) return false;
        if (!exhaustive) return true;
        return anyBreakOrEnd;
    }
    private containsBreak(body: Stmt[]): boolean {
        return body.some((b) => b.s === "break" || (b.s === "if" && (this.containsBreak(b.yes) || (b.no ? this.containsBreak(b.no) : false))) || (b.s === "block" && this.containsBreak(b.body)));
    }

    private stmtVar(s: SN<"var">, cx: Cx) {
        const declared = s.type ? this.ev(s.type, cx.tenv) : undefined;
        if (cx.scope.vars.has(s.name) && cx.scope !== this.global) this.err(s.pos, 2451, `Cannot redeclare block-scoped variable '${s.name}'.`);
        let info = this.varInfos.get(s);
        if (!info) {
            info = { isConst: s.kind === "const" };
            if (!(cx.scope === this.global && cx.scope.vars.get(s.name) && this.varInfos.get(s))) this.varInfos.set(s, info);
        }
        if (info.type) {
            // already worked out while hoisting
            cx.scope.vars.set(s.name, info);
            return;
        }
        let t: Type;
        if (declared) {
            t = declared;
            info.type = declared;
            cx.scope.vars.set(s.name, info);
            if (!this.locals.has(s.name)) this.locals.set(s.name, declared);
            if (s.init) {
                const it = this.expr(s.init, cx, declared);
                if (this.checkAssign(it, declared, s.init.pos, s.init) && declared.k === "union") {
                    const kept = declared.ts.filter((m) => isAssignable(regular(it), m));
                    if (kept.length && kept.length < declared.ts.length) cx.flow.set(s.name, mkUnion(kept));
                }
            } else if (!s.declare && s.kind === "const") this.err(s.pos, 1155, "'const' declarations must be initialized.");
            return;
        }
        if (!s.init) {
            t = ANY;
        } else {
            const it = this.expr(s.init, cx);
            t = this.declTypeFromInit(s.kind, it);
        }
        info.type = t;
        cx.scope.vars.set(s.name, info);
        if (!this.locals.has(s.name)) this.locals.set(s.name, t);
    }

    private declTypeFromInit(kind: "const" | "let", it: Type): Type {
        if (kind === "let" && (it.k === "undefined" || it.k === "null")) return ANY;
        let t = kind === "const" ? (it.k === "lit" || (it.k === "union" && it.ts.every((m) => m.k === "lit")) ? it : widen(it)) : widen(it);
        if (t.k === "array" && t.el.k === "never") t = mkArray(ANY);
        return t;
    }
    private hoistVar(s: SN<"var">, scope: Scope, cx: Cx) {
        const info: VarInfo = { isConst: s.kind === "const" };
        this.varInfos.set(s, info);
        info.get = () => {
            if (this.varBusy.has(s)) return ANY;
            this.varBusy.add(s);
            try {
                const saved = this.curScope;
                this.curScope = scope;
                try {
                    if (s.type) return this.ev(s.type, cx.tenv);
                    // infer from the initializer, in the order of the file
                    const tmp: Cx = { ...cx, scope, flow: new Map() };
                    const sub = new Scope(scope);
                    void sub;
                    const it = s.init ? this.expr(s.init, tmp) : ANY;
                    return this.declTypeFromInit(s.kind, it);
                } finally {
                    this.curScope = saved;
                }
            } finally {
                this.varBusy.delete(s);
            }
        };
        scope.vars.set(s.name, info);
    }

    private funcSig(s: SN<"func">, cx: Cx): Sig {
        const sig = this.sigFromNode(s.tparams, s.params, s.ret, s.guard, cx.tenv);
        s.params.forEach((p, i) => {
            if (!p.type) this.err(s.pos, 7006, `Parameter '${p.name}' implicitly has an 'any' type.`);
            void i;
        });
        return sig;
    }
    private funcType(s: SN<"func">, cx: Cx): Type {
        let info = this.funcs.get(s);
        if (!info) {
            info = {};
            this.funcs.set(s, info);
        }
        if (info.type) return info.type;
        if (info.busy) return ANY;
        info.busy = true;
        try {
            const sig = this.funcSig(s, cx);
            if (!s.ret && s.body) {
                // infer the return type from the body
                info.type = mkFn({ ...sig, ret: ANY });
                const ret = this.checkBody(s, sig, cx, true);
                info.type = mkFn({ ...sig, ret });
                info.checked = true;
            } else info.type = mkFn(sig);
            return info.type;
        } finally {
            info.busy = false;
        }
    }
    /** Check a function body. When the return type is not written, returns the inferred one. */
    private checkBody(s: SN<"func">, sig: Sig, cx: Cx, infer: boolean): Type {
        const scope = new Scope(cx.scope);
        let tenv = cx.tenv;
        if (sig.tparams.length) {
            tenv = new Map(tenv);
            for (const p of sig.tparams) tenv.set(p.name, p);
        }
        s.params.forEach((p, i) => {
            scope.vars.set(p.name, { type: sig.params[i].type, isConst: false });
            if (p.def) this.checkAssign(this.expr(p.def, cx, sig.params[i].type), sig.params[i].type, p.def.pos);
        });
        const fnCx: FnCx = { ret: infer ? undefined : sig.ret, returns: [], sawReturn: false };
        const inner: Cx = { scope, flow: new Map(), tenv, fn: fnCx };
        const saved = this.curScope;
        this.curScope = scope;
        try {
            const reach = this.stmts(s.body ?? [], inner);
            if (infer) return this.inferReturn(fnCx, reach);
            if (reach && sig.ret.k === "never") this.err(s.ret ? s.ret.pos : s.pos, 2534, "A function returning 'never' cannot have a reachable end point.");
            else if (reach && !this.allowsImplicitReturn(sig.ret)) {
                this.err(s.ret ? s.ret.pos : s.pos, fnCx.returns.length ? 2366 : 2355, fnCx.returns.length ? "Function lacks ending return statement and return type does not include 'undefined'." : "A function whose declared type is neither 'undefined', 'void', nor 'any' must return a value.");
            }
            return sig.ret;
        } finally {
            this.curScope = saved;
        }
    }
    private stmtFunc(s: SN<"func">, cx: Cx) {
        const ft = this.funcType(s, cx);
        cx.scope.vars.set(s.name, { type: ft, isConst: true });
        const info = this.funcs.get(s)!;
        if (!info.checked && s.body && ft.k === "fn") {
            info.checked = true;
            this.checkBody(s, ft.sig, cx, false);
        }
    }

    private touchAlias(s: SN<"alias">) {
        if (s.tparams.length === 0) {
            this.instAlias(s, [], { pos: s.pos });
            return;
        }
        // a generic alias is only worked out when used, but a name that does not exist should still be reported
        const env: Env = new Map();
        for (const p of s.tparams) env.set(p.name, mkParam(p.name));
        for (const p of s.tparams) {
            if (p.constraint) {
                const c = this.ev(p.constraint, env);
                (env.get(p.name) as TParamType).constraint = c;
                if (p.constraint.t === "keyof") env.set("keyof:" + p.name, this.ev(p.constraint.type, env));
            }
        }
        this.ev(s.type, env);
        this.unknownNames(s.type, env);
    }
    private unknownNames(n: TypeNode, env: Env) {
        const infers = inferNames(n);
        const walk = (x: TypeNode, bound: Set<string>) => {
            if (x.t === "ref" && !bound.has(x.name) && !env.has(x.name) && !PRIM_NAMES[x.name]) {
                const known = this.userAliases.has(x.name) || this.userIfaces.has(x.name) || this.preAliases.has(x.name) || this.preIfaces.has(x.name) || ["Array", "ReadonlyArray", "Promise", "Equal", "Uppercase", "Lowercase", "Capitalize", "Uncapitalize"].includes(x.name);
                if (!known) this.err(x.pos, 2304, `Cannot find name '${x.name}'.`);
            }
            if (x.t === "mapped") {
                walk(x.over, bound);
                const b2 = new Set(bound).add(x.param);
                if (x.as) walk(x.as, b2);
                walk(x.value, b2);
                return;
            }
            children(x).forEach((c) => walk(c, bound));
        };
        walk(n, infers);
    }
    private touchIface(s: SN<"iface">) {
        if (s.tparams.length === 0) {
            const t = this.instIface(this.userIfaces.get(s.name) ?? s, [], { pos: s.pos });
            void (t as { props: Prop[] }).props;
        }
    }

    // ---------- the whole program ----------
    run(): CheckResult {
        let stmts: Stmt[];
        try {
            stmts = parseProgram(this.src);
        } catch (e) {
            if (e instanceof SyntaxErr) {
                this.diags.push({ pos: e.pos, code: 1005, message: e.message });
                return { errors: this.finish(), hover: () => undefined, typeOf: () => undefined, names: [] };
            }
            throw e;
        }
        const pre = preludeStmts();
        this.declare(pre, false);
        this.declare(stmts, true);
        // the prelude's values (Array.isArray, Math)
        for (const s of pre) {
            if (s.s === "var") this.hoistVar(s, this.preScope, { scope: this.preScope, flow: new Map(), tenv: this.tenvTop });
        }
        const cx: Cx = { scope: this.global, flow: new Map(), tenv: this.tenvTop };
        this.curScope = this.global;
        // hoist functions and variables so they can be used before their line
        for (const s of stmts) {
            if (s.s === "func") {
                this.global.vars.set(s.name, { isConst: true, get: () => this.funcType(s, cx) });
            } else if (s.s === "var") {
                if (this.global.vars.has(s.name)) this.err(s.pos, 2451, `Cannot redeclare block-scoped variable '${s.name}'.`);
                this.hoistVar(s, this.global, cx);
            }
        }
        for (const s of stmts) {
            if (s.s === "var") {
                const info = this.varInfos.get(s)!;
                // evaluate in file order, checking the initializer with the real flow
                if (info.get) {
                    const g = info.get;
                    info.get = undefined;
                    info.type = this.checkTopVar(s, g, cx);
                } else this.checkTopVar(s, () => info.type!, cx);
            } else this.stmt(s, cx);
        }
        const hover = (name: string): string | undefined => {
            const t = this.typeOfName(name);
            if (!t) return undefined;
            const isAlias = this.userAliases.has(name);
            return show(t, isAlias);
        };
        const names = stmts.flatMap((s) => (s.s === "alias" || s.s === "iface" || s.s === "var" || s.s === "func" ? [s.name] : []));
        return { errors: this.finish(), hover, typeOf: (n) => this.typeOfName(n), names };
    }

    private checkTopVar(s: SN<"var">, infer: () => Type, cx: Cx): Type {
        const declared = s.type ? this.ev(s.type, cx.tenv) : undefined;
        if (declared) {
            if (s.init) {
                const it = this.expr(s.init, cx, declared);
                this.checkAssign(it, declared, s.init.pos, s.init);
                if (declared.k === "union") {
                    const kept = declared.ts.filter((m) => isAssignable(regular(it), m));
                    if (kept.length && kept.length < declared.ts.length) cx.flow.set(s.name, mkUnion(kept));
                }
            } else if (!s.declare && s.kind === "const") this.err(s.pos, 1155, "'const' declarations must be initialized.");
            return declared;
        }
        if (s.init) {
            return this.declTypeFromInit(s.kind, this.expr(s.init, cx));
        }
        void infer;
        return ANY;
    }

    typeOfName(name: string): Type | undefined {
        const a = this.userAliases.get(name);
        if (a) {
            if (a.tparams.length === 0) return this.instAlias(a, [], { pos: a.pos });
            const env: Env = new Map();
            for (const p of a.tparams) env.set(p.name, mkParam(p.name));
            return this.quiet(() => this.ev(a.type, env));
        }
        const i = this.userIfaces.get(name);
        if (i && i.tparams.length === 0) return this.instIface(i, [], { pos: i.pos });
        const v = this.global.vars.get(name);
        if (v) return this.varType(v);
        return this.locals.get(name);
    }

    private finish(): Diag[] {
        const lines = this.src.split("\n");
        let out = this.diags.map((d) => ({ line: this.lineOf(d.pos), code: d.code, message: d.message }));
        // `// @ts-expect-error` hides the errors on the next line, and is itself an error when nothing is hidden
        for (let i = 0; i < lines.length; i++) {
            if (/^\s*\/\/\s*@ts-expect-error/.test(lines[i])) {
                let target = i + 1;
                while (target < lines.length && (lines[target].trim() === "" || /^\s*\/\//.test(lines[target]))) target++;
                const ln = target + 1;
                const hit = out.some((d) => d.line === ln);
                if (hit) out = out.filter((d) => d.line !== ln);
                else out.push({ line: i + 1, code: 2578, message: "Unused '@ts-expect-error' directive." });
            }
        }
        return out.sort((a, b) => a.line - b.line);
    }
}

/** Check a program. Each call starts from nothing, so results never depend on an earlier run. */
export function checkProgram(code: string): CheckResult {
    resetTypes();
    const engine = new Engine(code);
    try {
        return engine.run();
    } catch (e) {
        // never let a strange program break the game: report it as a problem instead
        const tooBig = e instanceof RangeError;
        return {
            errors: [{ line: 1, code: 9999, message: tooBig ? "This code is too tangled for the checker. Try something simpler." : "The checker could not read this code. Try something simpler." }],
            hover: () => undefined,
            typeOf: () => undefined,
            names: [],
        };
    }
}
