// Kotlin Quest: runtime values. Int is a JS number, Long is a bigint, Double is KD, Char is KC, String is a JS string.
import type { ClassDef, FunDef, N, Param, TypeRef } from "./parse";

export class KD {
    v: number;
    constructor(v: number) {
        this.v = v;
    }
}
export class KC {
    c: number;
    constructor(c: number) {
        this.c = c;
    }
    toString() {
        return String.fromCharCode(this.c);
    }
}
export const UNIT = { unit: true } as const;
export type V = null | undefined | boolean | number | bigint | string | KD | KC | KList | KSet | KMap | KTuple | KObj | KFun | KRange | KSeq | KResult | KSB | KClassRef | KNs | KRef | KJob | LazyV | typeof UNIT;

export class KList {
    items: V[];
    mutable: boolean;
    arr: boolean;
    constructor(items: V[], mutable = false, arr = false) {
        this.items = items;
        this.mutable = mutable;
        this.arr = arr;
    }
}
export class KSet {
    m = new Map<string, V>();
    mutable: boolean;
    constructor(mutable = false) {
        this.mutable = mutable;
    }
}
export class KMap {
    m = new Map<string, [V, V]>();
    mutable: boolean;
    constructor(mutable = false) {
        this.mutable = mutable;
    }
}
export class KTuple {
    items: V[];
    kind: "Pair" | "Triple" | "Entry";
    constructor(items: V[], kind: "Pair" | "Triple" | "Entry" = "Pair") {
        this.items = items;
        this.kind = kind;
    }
}
export class KRange {
    constructor(
        public start: number | bigint | KC,
        public end: number | bigint | KC,
        public step: number,
        public excl = false,
    ) {}
}
export class KSeq {
    constructor(public gen: () => Iterator<V>) {}
}
export class KResult {
    constructor(
        public ok: boolean,
        public value: V,
    ) {}
}
export class KSB {
    s = "";
}
export class KRef {
    constructor(
        public v: V,
        public mutable = true,
        public ty?: TypeRef,
    ) {}
}
export class KJob {
    done = true;
    cancelled = false;
    value: V = UNIT;
    error: KObj | null = null;
    finish = 0;
    run: (() => void) | null = null;
    isDeferred = false;
}
export class KNs {
    constructor(public name: string) {}
}

export type Scope = {
    vars: Map<string, KRef>;
    parent: Scope | null;
    self?: V;
    selfLabel?: string;
    fn?: KFun;
    field?: { obj: KObj; name: string };
    cls?: KClass;
};
export class KFun {
    def?: FunDef;
    lam?: N;
    scope?: Scope;
    native?: (args: V[], thisV?: V) => V;
    recv = false;
    thisV?: V;
    bound = false;
    name = "";
    ext?: boolean;
    cls?: KClass;
    constructor(init: Partial<KFun>) {
        Object.assign(this, init);
    }
}
export class KClass {
    name: string;
    def: ClassDef;
    sup: KClass | null = null;
    ifaces: KClass[] = [];
    methods = new Map<string, FunDef[]>();
    props = new Map<string, Extract<ClassDef["members"][number], { k: "prop" }>>();
    scope: Scope;
    nested = new Map<string, KClass>();
    entries: KObj[] | null = null;
    instance: KObj | null = null;
    companion: KClass | null = null;
    outer: KClass | null = null;
    isData = false;
    prelude = false;
    cparams = new Map<string, Param>();
    lin: KClass[] | null = null;
    constructor(def: ClassDef, scope: Scope) {
        this.name = def.name;
        this.def = def;
        this.scope = scope;
    }
}
export class KObj {
    f = new Map<string, V>();
    id: number;
    constructor(
        public cls: KClass,
        id: number,
    ) {
        this.id = id;
    }
    entryName?: string;
    ordinal?: number;
    delegates?: V[];
}
export class KClassRef {
    constructor(public cls: KClass) {}
}

/** A thrown Kotlin exception travelling through JS */
export class Thrown {
    constructor(
        public obj: KObj,
        public line = 0,
    ) {}
}
export class LazyV {
    done = false;
    v: V = null;
    constructor(public thunk: KFun) {}
}

// ---------- number formatting ----------
export function dblStr(x: number): string {
    if (Number.isNaN(x)) return "NaN";
    if (x === Infinity) return "Infinity";
    if (x === -Infinity) return "-Infinity";
    if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
    const a = Math.abs(x);
    if (a >= 1e-3 && a < 1e7) {
        const s = String(x);
        return s.includes(".") ? s : s + ".0";
    }
    // scientific, like Java: 1.0E7, 1.234E-5
    const exp = x.toExponential(); // d.ddde+n
    const [m, e] = exp.split("e");
    const mant = m.includes(".") ? m : m + ".0";
    return `${mant}E${e.replace("+", "")}`;
}

export const typeLabel = (t: TypeRef): string => (t.fn ? "Function" : t.n) + (t.args.length ? `<${t.args.map(typeLabel).join(", ")}>` : "") + (t.nullable ? "?" : "");
