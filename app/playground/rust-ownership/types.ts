// Types of the small Rust subset, with a tiny unifier for `Vec::new()` and integer literals.

export type Ty =
    | { k: "int"; n: string }
    | { k: "bool" }
    | { k: "unit" }
    | { k: "str" }
    | { k: "String" }
    | { k: "never" }
    | { k: "err" }
    | { k: "Vec" | "Box" | "Rc"; t: Ty }
    | { k: "slice"; t: Ty }
    | { k: "range"; t: Ty }
    | { k: "ref"; mut: boolean; t: Ty; lt: string }
    | { k: "adt"; name: string; lts: string[] }
    | { k: "var"; id: number; int: boolean };

export const INT = (n = "i32"): Ty => ({ k: "int", n });
export const UNIT: Ty = { k: "unit" };
export const BOOL: Ty = { k: "bool" };
export const STRING: Ty = { k: "String" };
export const STR: Ty = { k: "str" };
export const ERR: Ty = { k: "err" };
export const refTo = (t: Ty, mut = false, lt = "'static"): Ty => ({ k: "ref", mut, t, lt });

export const INT_NAMES = ["i32", "u32", "i64", "u64", "usize", "u8"];

/** Names of lifetimes made up by the checker start with '# */
export const isAnon = (lt: string) => lt.startsWith("'#");

export class Infer {
    private binds: (Ty | undefined)[] = [];
    private ints: boolean[] = [];
    fresh(int = false): Ty {
        this.binds.push(undefined);
        this.ints.push(int);
        return { k: "var", id: this.binds.length - 1, int };
    }
    resolve(t: Ty): Ty {
        while (t.k === "var") {
            const b = this.binds[t.id];
            if (!b) return t.int === this.ints[t.id] ? t : { k: "var", id: t.id, int: this.ints[t.id] };
            t = b;
        }
        return t;
    }
    /** Resolve everywhere inside the type. Unbound integer variables become i32. */
    deep(t: Ty): Ty {
        t = this.resolve(t);
        switch (t.k) {
            case "Vec":
            case "Box":
            case "Rc":
            case "slice":
            case "range":
                return { ...t, t: this.deep(t.t) } as Ty;
            case "ref":
                return { ...t, t: this.deep(t.t) };
            case "var":
                return t.int ? INT() : t;
            default:
                return t;
        }
    }
    /** Make two types equal (ignoring lifetimes). Returns false when they can never be equal. */
    unify(a: Ty, b: Ty): boolean {
        a = this.resolve(a);
        b = this.resolve(b);
        if (a.k === "err" || b.k === "err" || a.k === "never" || b.k === "never") return true;
        if (a.k === "var" && b.k === "var") {
            if (a.id === b.id) return true;
            this.binds[a.id] = b;
            if (a.int) this.ints[b.id] = true;
            return true;
        }
        if (a.k === "var") return this.bind(a, b);
        if (b.k === "var") return this.bind(b, a);
        if (a.k !== b.k) return false;
        switch (a.k) {
            case "int":
                return a.n === (b as typeof a).n;
            case "Vec":
            case "Box":
            case "Rc":
            case "slice":
            case "range":
                return this.unify(a.t, (b as typeof a).t);
            case "ref":
                return a.mut === (b as typeof a).mut && this.unify(a.t, (b as typeof a).t);
            case "adt":
                return a.name === (b as typeof a).name;
            default:
                return true;
        }
    }
    private bind(v: Extract<Ty, { k: "var" }>, t: Ty): boolean {
        if (this.ints[v.id] && t.k !== "int") return false;
        if (this.occurs(v.id, t)) return false;
        this.binds[v.id] = t;
        return true;
    }
    private occurs(id: number, t: Ty): boolean {
        t = this.resolve(t);
        if (t.k === "var") return t.id === id;
        if (t.k === "Vec" || t.k === "Box" || t.k === "Rc" || t.k === "slice" || t.k === "range" || t.k === "ref") return this.occurs(id, t.t);
        return false;
    }
}

export function tyStr(t: Ty, inf?: Infer): string {
    if (inf) t = inf.resolve(t);
    const s = (x: Ty) => tyStr(x, inf);
    switch (t.k) {
        case "int":
            return t.n;
        case "bool":
            return "bool";
        case "unit":
            return "()";
        case "str":
            return "str";
        case "String":
            return "String";
        case "never":
            return "!";
        case "err":
            return "{error}";
        case "Vec":
        case "Box":
        case "Rc":
            return `${t.k}<${s(t.t)}>`;
        case "slice":
            return `[${s(t.t)}]`;
        case "range":
            return `Range<${s(t.t)}>`;
        case "ref":
            return `&${isAnon(t.lt) || t.lt === "'static" ? "" : t.lt + " "}${t.mut ? "mut " : ""}${s(t.t)}`;
        case "adt":
            return t.lts.length ? `${t.name}<${t.lts.map((l) => (isAnon(l) ? "'_" : l)).join(", ")}>` : t.name;
        case "var":
            return t.int ? "{integer}" : "_";
    }
}

/** All lifetime names mentioned in a type */
export function lifetimesOf(t: Ty, out: string[] = []): string[] {
    switch (t.k) {
        case "ref":
            out.push(t.lt);
            lifetimesOf(t.t, out);
            break;
        case "adt":
            out.push(...t.lts);
            break;
        case "Vec":
        case "Box":
        case "Rc":
        case "slice":
        case "range":
            lifetimesOf(t.t, out);
            break;
    }
    return out;
}

/** Can a value of this type hold a borrow? */
export function hasRefs(t: Ty): boolean {
    return lifetimesOf(t).length > 0;
}
