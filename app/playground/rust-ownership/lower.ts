// Lowering: type-check the small Rust subset and turn each function into the flow IR (see ir.ts).
// Type errors (E0308, E0106, E0425 ...) are reported here. Borrow errors are found later in flow.ts.

import type { Diag, Label } from "./diag";
import type { Act, FnIR, Loan, Place, Proj, Src, VarInfo } from "./ir";
import { placeKey } from "./ir";
import type { Block, Expr, FnItem, Param, Program, Span, Stmt, StructItem, TypeAst } from "./lang";
import { BOOL, ERR, INT, INT_NAMES, Infer, STR, STRING, UNIT, hasRefs, isAnon, lifetimesOf, refTo, tyStr, type Ty } from "./types";

type StructInfo = { item: StructItem; fields: Map<string, Ty>; derives: Set<string> };
export type FnSig = {
    item: FnItem;
    key: string;
    selfKind?: "val" | "ref" | "mut";
    /** self first (when there is one), then the parameters */
    inputs: { name: string; ty: Ty; span: Span }[];
    ret: Ty;
    retSpan?: Span;
    /** which inputs share a lifetime with the return type */
    conn: number[];
    /** inputs that share the return lifetime through the reference itself, not only what it points at */
    connOuter: number[];
    implTy?: Ty;
};

type V = { ty: Ty; srcs: Src[]; inner?: Src[]; heap?: Record<string, string> };
type P = { place: Place; ty: Ty; span: Span };
type TyEnv = { lts: Set<string>; selfTy?: Ty; elided: (span: Span) => string; where: "sig" | "field" | "let" };

const copyKinds = new Set(["int", "bool", "unit", "never", "err", "range"]);

class ProgramInfo {
    structs = new Map<string, StructInfo>();
    sigs = new Map<string, FnSig>();
    uses = new Set<string>();
    constructor(
        public diags: Diag[],
        public src: string,
    ) {}
}

// ------------------------------------------------------------------ type conversion
function convertTy(ast: TypeAst, env: TyEnv, prog: ProgramInfo): Ty {
    switch (ast.k) {
        case "unit":
            return UNIT;
        case "slice":
            return { k: "slice", t: convertTy(ast.inner, env, prog) };
        case "ref": {
            let lt: string;
            if (!ast.lt || ast.lt === "'_") lt = env.elided({ s: ast.span.s, e: ast.span.s + 1 });
            else {
                lt = ast.lt;
                if (lt !== "'static" && !env.lts.has(lt)) {
                    prog.diags.push({
                        code: "E0261",
                        msg: `use of undeclared lifetime name \`${lt}\``,
                        labels: [{ span: { s: ast.span.s + 1, e: ast.span.s + 1 + lt.length }, text: "undeclared lifetime", primary: true }],
                        helps: [`consider introducing lifetime \`${lt}\` here: \`<${lt}>\``],
                    });
                }
            }
            return { k: "ref", mut: ast.mut, t: convertTy(ast.inner, env, prog), lt };
        }
        case "path": {
            const n = ast.name;
            const arg = (i: number) => (ast.args[i] ? convertTy(ast.args[i], env, prog) : ERR);
            if (INT_NAMES.includes(n)) return INT(n);
            if (n === "bool") return BOOL;
            if (n === "String") return STRING;
            if (n === "str") return STR;
            if (n === "Rc" && !prog.uses.has("Rc")) {
                prog.diags.push({ code: "E0412", msg: "cannot find type `Rc` in this scope", labels: [{ span: ast.span, text: "not found in this scope", primary: true }], helps: ["consider importing this struct: `use std::rc::Rc;`"] });
                return ERR;
            }
            if (n === "Vec" || n === "Box" || n === "Rc") return { k: n, t: arg(0) };
            if (n === "Self" && env.selfTy) return env.selfTy;
            const st = prog.structs.get(n);
            if (st) {
                const want = st.item.lts.length;
                let lts: string[];
                if (ast.lts.length) {
                    lts = ast.lts.map((l) => {
                        if (l !== "'static" && l !== "'_" && !env.lts.has(l)) {
                            prog.diags.push({ code: "E0261", msg: `use of undeclared lifetime name \`${l}\``, labels: [{ span: ast.span, text: "undeclared lifetime", primary: true }] });
                        }
                        return l === "'_" ? env.elided(ast.span) : l;
                    });
                } else lts = Array.from({ length: want }, () => env.elided(ast.span));
                return { k: "adt", name: n, lts };
            }
            prog.diags.push({ code: "E0412", msg: `cannot find type \`${n}\` in this scope`, labels: [{ span: ast.span, text: "not found in this scope", primary: true }] });
            return ERR;
        }
    }
}

export const isCopyTy = (t: Ty, inf: Infer, prog?: { structs: Map<string, { derives: Set<string> }> }): boolean => {
    t = inf.resolve(t);
    if (copyKinds.has(t.k)) return true;
    if (t.k === "var") return t.int;
    if (t.k === "ref") return !t.mut;
    if (t.k === "adt") return !!prog?.structs.get(t.name)?.derives.has("Copy");
    return false;
};

// ------------------------------------------------------------------ built-in methods
type MSig = { self: "ref" | "mut" | "val"; params: Ty[]; ret: Ty; borrowsSelf?: boolean };

function builtinMethod(ty: Ty, name: string, prog: ProgramInfo): MSig | undefined {
    const usize = INT("usize");
    const refStr = refTo(STR, false, "'#m");
    switch (ty.k) {
        case "String":
            switch (name) {
                case "len":
                    return { self: "ref", params: [], ret: usize };
                case "is_empty":
                    return { self: "ref", params: [], ret: BOOL };
                case "clear":
                    return { self: "mut", params: [], ret: UNIT };
                case "push_str":
                    return { self: "mut", params: [refTo(STR, false, "'#p")], ret: UNIT };
                case "as_str":
                    return { self: "ref", params: [], ret: refStr, borrowsSelf: true };
                case "clone":
                case "to_string":
                case "to_uppercase":
                case "to_lowercase":
                    return { self: "ref", params: [], ret: STRING };
            }
            return undefined;
        case "str":
            switch (name) {
                case "len":
                    return { self: "ref", params: [], ret: usize };
                case "is_empty":
                    return { self: "ref", params: [], ret: BOOL };
                case "to_string":
                case "to_owned":
                case "to_uppercase":
                case "to_lowercase":
                    return { self: "ref", params: [], ret: STRING };
            }
            return undefined;
        case "Vec":
            switch (name) {
                case "len":
                    return { self: "ref", params: [], ret: usize };
                case "is_empty":
                    return { self: "ref", params: [], ret: BOOL };
                case "clear":
                    return { self: "mut", params: [], ret: UNIT };
                case "push":
                    return { self: "mut", params: [ty.t], ret: UNIT };
                case "insert":
                    return { self: "mut", params: [usize, ty.t], ret: UNIT };
                case "remove":
                    return { self: "mut", params: [usize], ret: ty.t };
                case "clone":
                    return { self: "ref", params: [], ret: ty };
            }
            return undefined;
        case "slice":
            if (name === "len") return { self: "ref", params: [], ret: usize };
            if (name === "is_empty") return { self: "ref", params: [], ret: BOOL };
            return undefined;
        case "Box":
        case "Rc":
            return name === "clone" ? { self: "ref", params: [], ret: ty } : undefined;
        case "int":
            if (name === "clone") return { self: "ref", params: [], ret: ty };
            if (name === "to_string") return { self: "ref", params: [], ret: STRING };
            if (name === "abs") return { self: "val", params: [], ret: ty };
            if (name === "pow") return { self: "val", params: [INT("u32")], ret: ty };
            return undefined;
        case "var":
            if (ty.int && name === "to_string") return { self: "ref", params: [], ret: STRING };
            if (ty.int && name === "clone") return { self: "ref", params: [], ret: ty };
            return undefined;
        case "bool":
            if (name === "clone") return { self: "ref", params: [], ret: BOOL };
            if (name === "to_string") return { self: "ref", params: [], ret: STRING };
            return undefined;
        case "adt": {
            const user = prog.sigs.get(`${ty.name}::${name}`);
            if (user && user.selfKind) return undefined; // handled as a user method
            if (name === "clone" && prog.structs.get(ty.name)?.derives.has("Clone")) return { self: "ref", params: [], ret: ty };
            return undefined;
        }
    }
    return undefined;
}

const FMT_RE = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)?(?::([^}]*))?\}/g;

// ------------------------------------------------------------------ the lowering of one function
class FnCx {
    inf = new Infer();
    vars = new Map<string, VarInfo>();
    scopes: Map<string, string>[] = [new Map()];
    blocks: { acts: Act[]; succ: number[] }[] = [{ acts: [], succ: [] }];
    cur = 0;
    loans: Loan[] = [];
    moves = 0;
    counter = 0;
    stmtTemps: string[] = [];
    extended: Expr | undefined;
    heapOf = new Map<string, Record<string, string>>();
    allocs: FnIR["allocs"] = [];
    retTy: Ty = UNIT;
    retLts: string[] = [];
    retSpan?: Span;
    implTy?: Ty;
    lts = new Set<string>();
    anon = 0;

    constructor(
        public prog: ProgramInfo,
        public sig: FnSig,
    ) {}

    get diags() {
        return this.prog.diags;
    }
    err(code: string | undefined, msg: string, labels: Label[], notes?: string[], helps?: string[]) {
        this.diags.push({ code, msg, labels, notes, helps });
    }
    emit(a: Act) {
        this.blocks[this.cur].acts.push(a);
    }
    newBlock() {
        this.blocks.push({ acts: [], succ: [] });
        return this.blocks.length - 1;
    }
    edge(a: number, b: number) {
        if (!this.blocks[a].succ.includes(b)) this.blocks[a].succ.push(b);
    }
    ty(t: Ty) {
        return this.inf.resolve(t);
    }
    str(t: Ty) {
        return tyStr(this.inf.deep(t));
    }
    isCopy(t: Ty) {
        return isCopyTy(t, this.inf, this.prog);
    }

    // ---- variables
    declare(name: string, ty: Ty, mut: boolean, span: Span, extra: Partial<VarInfo> = {}): string {
        const id = `${name}#${++this.counter}`;
        this.vars.set(id, { id, name, mut, ty, declSpan: span, isParam: false, temp: false, lts: [], ...extra });
        this.scopes[this.scopes.length - 1].set(name, id);
        return id;
    }
    temp(ty: Ty, display = "temporary value", mut = true): string {
        const id = `$t${++this.counter}`;
        this.vars.set(id, { id, name: display, mut, ty, declSpan: { s: 0, e: 0 }, isParam: false, temp: true, lts: [], display });
        this.emit({ k: "init", v: id, span: { s: 0, e: 0 } });
        return id;
    }
    lookup(name: string): string | undefined {
        for (let i = this.scopes.length - 1; i >= 0; i--) {
            const v = this.scopes[i].get(name);
            if (v) return v;
        }
        return undefined;
    }
    errVar(): string {
        if (!this.vars.has("$err")) this.vars.set("$err", { id: "$err", name: "?", mut: true, ty: ERR, declSpan: { s: 0, e: 0 }, isParam: false, temp: true, lts: [] });
        return "$err";
    }

    alloc(kind: "String" | "Vec" | "Box" | "Rc", label: string, span: Span): Record<string, string> {
        const id = `h${this.allocs.length + 1}`;
        this.allocs.push({ id, kind, label, span });
        return { "": id };
    }

    // ---- places
    isPlaceExpr(e: Expr): boolean {
        if (e.k === "path") return e.segs.length === 1 && e.segs[0] !== "()";
        if (e.k === "field" || e.k === "index") return true;
        return e.k === "unary" && e.op === "*";
    }
    derefProj(t: Ty): Proj | undefined {
        t = this.ty(t);
        if (t.k === "ref") return { k: "deref", via: t.mut ? "mutref" : "ref" };
        if (t.k === "Box") return { k: "deref", via: "box" };
        if (t.k === "Rc") return { k: "deref", via: "rc" };
        return undefined;
    }
    derefTy(t: Ty): Ty {
        t = this.ty(t);
        return t.k === "ref" || t.k === "Box" || t.k === "Rc" ? t.t : ERR;
    }
    withProj(p: P, proj: Proj, ty: Ty): P {
        return { place: { root: p.place.root, proj: [...p.place.proj, proj] }, ty, span: p.span };
    }
    /** keep dereferencing while the type is a reference, Box or Rc and `stop` is false */
    autoDeref(p: P, stop: (t: Ty) => boolean): P {
        let guard = 0;
        while (guard++ < 6) {
            const t = this.ty(p.ty);
            if (stop(t)) break;
            const d = this.derefProj(t);
            if (!d) break;
            p = this.withProj(p, d, this.derefTy(t));
        }
        return p;
    }

    evalPlace(e: Expr, needMut: boolean): P {
        switch (e.k) {
            case "path": {
                const id = this.lookup(e.segs[0]);
                if (e.segs.length === 1 && id) return { place: { root: id, proj: [] }, ty: this.vars.get(id)!.ty, span: e.span };
                this.err("E0425", `cannot find value \`${e.segs.join("::")}\` in this scope`, [{ span: e.span, text: "not found in this scope", primary: true }]);
                return { place: { root: this.errVar(), proj: [] }, ty: ERR, span: e.span };
            }
            case "field": {
                let base = this.isPlaceExpr(e.obj) ? this.evalPlace(e.obj, needMut) : this.rvalueAsPlace(e.obj);
                base = this.autoDeref(base, (t) => t.k === "adt");
                const t = this.ty(base.ty);
                if (t.k === "adt") {
                    const st = this.prog.structs.get(t.name);
                    const f = st?.fields.get(e.name);
                    if (f) return { place: { root: base.place.root, proj: [...base.place.proj, { k: "field", name: e.name }] }, ty: f, span: e.span };
                    this.err("E0609", `no field \`${e.name}\` on type \`${this.str(t)}\``, [{ span: e.nameSpan, text: "unknown field", primary: true }], st ? [`available fields are: ${[...st.fields.keys()].map((k) => `\`${k}\``).join(", ")}`] : undefined);
                } else if (t.k !== "err") {
                    this.err("E0610", `\`${this.str(t)}\` is a primitive type and therefore doesn't have fields`, [{ span: e.nameSpan, text: "", primary: true }]);
                }
                return { place: { root: this.errVar(), proj: [] }, ty: ERR, span: e.span };
            }
            case "unary": {
                const base = this.isPlaceExpr(e.e) ? this.evalPlace(e.e, needMut) : this.rvalueAsPlace(e.e);
                const t = this.ty(base.ty);
                const d = this.derefProj(t);
                if (!d) {
                    if (t.k !== "err") this.err("E0614", `type \`${this.str(t)}\` cannot be dereferenced`, [{ span: e.span, text: "", primary: true }]);
                    return { place: { root: this.errVar(), proj: [] }, ty: ERR, span: e.span };
                }
                return { ...this.withProj(base, d, this.derefTy(t)), span: e.span };
            }
            case "index": {
                let base = this.isPlaceExpr(e.obj) ? this.evalPlace(e.obj, needMut) : this.rvalueAsPlace(e.obj);
                base = this.autoDeref(base, (t) => t.k === "Vec" || t.k === "String" || t.k === "slice" || t.k === "str");
                const bt = this.ty(base.ty);
                const iv = this.evalExpr(e.idx);
                const it = this.ty(iv.ty);
                const isRange = it.k === "range";
                let elem: Ty = ERR;
                if (bt.k === "Vec" || bt.k === "slice") {
                    elem = isRange ? { k: "slice", t: bt.t } : bt.t;
                    if (!isRange && !(it.k === "int" && it.n === "usize") && !(it.k === "var" && it.int)) {
                        if (it.k !== "err") this.err("E0277", `the type \`[${this.str(bt.t)}]\` cannot be indexed by \`${this.str(it)}\``, [{ span: e.idx.span, text: "slice indices are of type `usize` or ranges of `usize`", primary: true }]);
                    }
                } else if (bt.k === "String" || bt.k === "str") {
                    if (isRange) elem = STR;
                    else {
                        this.err("E0277", "the type `str` cannot be indexed by `{integer}`", [{ span: e.idx.span, text: "string indices are ranges of `usize`", primary: true }], ["you can use `.chars().nth()` or `.bytes().nth()`"]);
                    }
                } else if (bt.k !== "err") {
                    this.err("E0608", `cannot index into a value of type \`${this.str(bt)}\``, [{ span: e.span, text: "", primary: true }]);
                }
                if (isRange) this.inf.unify((it as { t: Ty }).t, INT("usize"));
                else this.inf.unify(iv.ty, INT("usize"));
                const baseName = this.vars.get(base.place.root)?.display ?? this.vars.get(base.place.root)?.name ?? "?";
                const b = this.borrow(base.place, needMut, e.obj.span, "index", base.ty);
                const tmp = this.temp(refTo(elem, needMut, "'#ix"), `${baseName}[_]`, true);
                this.emit({ k: "set", v: tmp, srcs: b.srcs, span: e.span });
                return { place: { root: tmp, proj: [{ k: "deref", via: needMut ? "mutref" : "ref", index: true }] }, ty: elem, span: e.span };
            }
            default:
                return this.rvalueAsPlace(e);
        }
    }
    rvalueAsPlace(e: Expr): P {
        const v = this.evalExpr(e);
        const id = this.temp(v.ty);
        this.stmtTemps.push(id);
        this.emit({ k: "set", v: id, srcs: v.srcs, span: e.span });
        if (v.heap) this.heapOf.set(id, v.heap);
        return { place: { root: id, proj: [] }, ty: v.ty, span: e.span };
    }

    borrow(place: Place, mut: boolean, span: Span, kind: Loan["kind"], rootTy?: Ty, useSpan?: Span): V & { loan: number } {
        const id = this.loans.length;
        this.loans.push({ id, place, mut, span, kind });
        this.emit({ k: "borrow", place, mut, span, loan: id, useSpan });
        const root = this.vars.get(place.root);
        const viaPointer = place.proj.some((x) => x.k === "deref" && x.via !== "box");
        const inner: Src[] = root && (viaPointer || (rootTy ? hasRefs(this.inf.deep(rootTy)) : hasRefs(this.inf.deep(root.ty)))) ? [{ k: "var", v: place.root }] : [];
        return { ty: ERR, srcs: [{ k: "loan", id }, ...inner], inner, loan: id };
    }

    /** Read a place as a value: a copy for Copy types, a move otherwise */
    useAsValue(p: P, call?: string): V {
        const ty = this.inf.deep(p.ty);
        const srcs: Src[] = hasRefs(ty) ? [{ k: "var", v: p.place.root }] : [];
        let heap: Record<string, string> | undefined;
        const h = this.heapOf.get(p.place.root);
        if (h) {
            if (!p.place.proj.length) heap = h;
            else if (p.place.proj.length === 1 && p.place.proj[0].k === "field" && h[p.place.proj[0].name]) heap = { "": h[p.place.proj[0].name] };
        }
        if (this.isCopy(ty)) this.emit({ k: "copy", place: p.place, span: p.span });
        else if (ty.k !== "err") {
            this.emit({ k: "move", place: p.place, span: p.span, ty, id: this.moves++, call });
            if (heap && !p.place.proj.length) this.heapOf.delete(p.place.root);
        }
        return { ty: p.ty, srcs, heap };
    }

    // ---- coercions
    coerceOk(from: Ty, to: Ty): boolean {
        const f = this.ty(from);
        const t = this.ty(to);
        if (f.k === "ref" && t.k === "ref") {
            if (t.mut && !f.mut) return false;
            let cur = f.t;
            for (let i = 0; i < 6; i++) {
                const c = this.ty(cur);
                const want = this.ty(t.t);
                if (this.inf.unify(c, want)) return true;
                if (c.k === "String" && want.k === "str") return true;
                if (c.k === "Vec" && want.k === "slice") return this.inf.unify(c.t, want.t);
                if (c.k === "Box" || c.k === "Rc" || c.k === "ref") cur = c.t;
                else return false;
            }
            return false;
        }
        return this.inf.unify(f, t);
    }
    mismatch(expected: Ty, found: Ty, span: Span, why?: Label, notes?: string[], helps?: string[]) {
        const e = this.str(expected);
        const f = this.str(found);
        const labels: Label[] = [{ span, text: `expected \`${e}\`, found \`${f}\``, primary: true }];
        if (why) labels.push(why);
        const h = [...(helps ?? [])];
        const ef = this.ty(expected);
        const ff = this.ty(found);
        if (ef.k === "ref" && this.coerceOk(ff, ef.t) && ff.k !== "ref") h.push(`consider borrowing here: \`&${this.src(span)}\``);
        if (ef.k === "String" && ff.k === "ref" && this.ty(ff.t).k === "str") h.push("try using a conversion method: `.to_string()`");
        this.err("E0308", "mismatched types", labels, notes, h);
    }
    src(span: Span) {
        return this.prog.src.slice(span.s, span.e);
    }
    /** check a value against the type a place expects; report E0308 if it does not fit */
    coerce(v: V, expected: Ty, span: Span, why?: Label, notes?: string[]) {
        if (this.ty(v.ty).k === "err" || this.ty(expected).k === "err") return;
        if (!this.coerceOk(v.ty, expected)) this.mismatch(expected, v.ty, span, why, notes);
    }

    // ---- expressions
    /** evaluate an expression; `expected` is only a hint (it makes `&mut` variables reborrow instead of move) */
    evalExpr(e: Expr, expected?: Ty): V {
        if (this.isPlaceExpr(e)) {
            const p = this.evalPlace(e, false);
            const t = this.ty(p.ty);
            const ex = expected ? this.ty(expected) : undefined;
            if (t.k === "ref" && t.mut && ex && ex.k === "ref" && p.place.root !== "$err") {
                // passing a `&mut` variable where a reference is expected is a reborrow: `&mut *r`
                const q: Place = { root: p.place.root, proj: [...p.place.proj, { k: "deref", via: "mutref" }] };
                const b = this.borrow(q, ex.mut, e.span, "reborrow", p.ty);
                return { ty: ex.mut ? p.ty : refTo(t.t, false, t.lt), srcs: [...b.srcs, { k: "var", v: p.place.root }], inner: b.inner };
            }
            return this.useAsValue(p);
        }
        switch (e.k) {
            case "int":
                return { ty: this.inf.fresh(true), srcs: [] };
            case "bool":
                return { ty: BOOL, srcs: [] };
            case "str":
                return { ty: refTo(STR, false, "'static"), srcs: [] };
            case "path":
                if (e.segs[0] === "()") return { ty: UNIT, srcs: [] };
                this.err("E0425", `cannot find value \`${e.segs.join("::")}\` in this scope`, [{ span: e.span, text: "not found in this scope", primary: true }]);
                return { ty: ERR, srcs: [] };
            case "unary":
                return this.evalUnary(e);
            case "ref":
                return this.evalRef(e);
            case "bin":
                return this.evalBin(e);
            case "assign":
                return this.evalAssign(e);
            case "call":
                return this.evalCall(e);
            case "mcall":
                return this.evalMethod(e);
            case "range": {
                const t = this.inf.fresh(true);
                for (const x of [e.lo, e.hi]) {
                    if (!x) continue;
                    const v = this.evalExpr(x);
                    if (!this.inf.unify(t, this.derefInt(v.ty))) this.mismatch(INT("usize"), v.ty, x.span);
                }
                return { ty: { k: "range", t }, srcs: [] };
            }
            case "macro":
                return this.evalMacro(e);
            case "struct":
                return this.evalStruct(e);
            case "if":
                return this.evalIf(e);
            case "block": {
                return this.lowerBlock(e.b, expected);
            }
            case "return": {
                const v = e.e ? this.evalExpr(e.e, this.retTy) : { ty: UNIT, srcs: [] as Src[] };
                this.coerce(v, this.retTy, e.e?.span ?? e.span, this.retSpan ? { span: this.retSpan, text: "expected because of this return type" } : undefined);
                this.emit({ k: "ret", srcs: v.srcs, span: e.e?.span ?? e.span, ty: v.ty });
                this.cur = this.newBlock();
                return { ty: { k: "never" }, srcs: [] };
            }
            case "for":
                return this.evalFor(e);
            case "while":
                return this.evalWhile(e);
            default:
                return { ty: ERR, srcs: [] };
        }
    }
    derefInt(t: Ty): Ty {
        let c = this.ty(t);
        while (c.k === "ref") c = this.ty(c.t);
        return c;
    }
    evalUnary(e: Extract<Expr, { k: "unary" }>): V {
        const v = this.evalExpr(e.e);
        const t = this.derefInt(v.ty);
        if (e.op === "!") {
            if (t.k !== "bool" && t.k !== "err") this.mismatch(BOOL, v.ty, e.e.span);
            return { ty: BOOL, srcs: [] };
        }
        if (t.k !== "int" && !(t.k === "var" && t.int) && t.k !== "err") this.err("E0600", `cannot apply unary operator \`-\` to type \`${this.str(t)}\``, [{ span: e.span, text: "", primary: true }]);
        return { ty: t, srcs: [] };
    }
    evalRef(e: Extract<Expr, { k: "ref" }>): V {
        if (this.isPlaceExpr(e.e)) {
            const p = this.evalPlace(e.e, e.mut);
            if (p.place.root === "$err") return { ty: ERR, srcs: [] };
            const b = this.borrow(p.place, e.mut, e.span, "expl", p.ty);
            return { ty: refTo(p.ty, e.mut, "'#b"), srcs: b.srcs, inner: b.inner };
        }
        // a borrow of a temporary value
        const v = this.evalExpr(e.e);
        const id = this.temp(v.ty);
        if (this.extended !== e) this.stmtTemps.push(id);
        this.emit({ k: "set", v: id, srcs: v.srcs, span: e.e.span });
        if (v.heap) this.heapOf.set(id, v.heap);
        const b = this.borrow({ root: id, proj: [] }, e.mut, e.span, "expl", v.ty);
        return { ty: refTo(v.ty, e.mut, "'#b"), srcs: b.srcs, inner: b.inner };
    }
    evalBin(e: Extract<Expr, { k: "bin" }>): V {
        const op = e.op;
        if (["==", "!=", "<", ">", "<=", ">="].includes(op)) {
            const l = this.cmpOperand(e.l);
            const r = this.cmpOperand(e.r);
            const lt = this.derefInt(l);
            const rt = this.derefInt(r);
            const strLike = (t: Ty) => t.k === "String" || t.k === "str";
            if (!(strLike(lt) && strLike(rt)) && !this.inf.unify(lt, rt)) this.mismatch(lt, r, e.r.span, undefined, [`expected \`${this.str(lt)}\`, found \`${this.str(rt)}\``]);
            return { ty: BOOL, srcs: [] };
        }
        if (op === "&&" || op === "||") {
            for (const x of [e.l, e.r]) {
                const v = this.evalExpr(x);
                if (this.derefInt(v.ty).k !== "bool" && this.ty(v.ty).k !== "err") this.mismatch(BOOL, v.ty, x.span);
            }
            return { ty: BOOL, srcs: [] };
        }
        const l = this.evalExpr(e.l);
        const lt = this.ty(l.ty);
        if (lt.k === "String" && op === "+") {
            const r = this.evalExpr(e.r, refTo(STR));
            if (!this.coerceOk(r.ty, refTo(STR)) && this.ty(r.ty).k !== "err") this.mismatch(refTo(STR), r.ty, e.r.span);
            return { ty: STRING, srcs: [], heap: l.heap ?? this.alloc("String", "", e.span) };
        }
        const r = this.evalExpr(e.r);
        const a = this.derefInt(l.ty);
        const b = this.derefInt(r.ty);
        const numeric = (t: Ty) => t.k === "int" || (t.k === "var" && t.int);
        if (!numeric(a) && a.k !== "err" && a.k !== "var") {
            this.err("E0369", `cannot ${op === "+" ? "add" : op === "-" ? "subtract" : op === "*" ? "multiply" : "apply \`" + op + "\` to"} \`${this.str(b)}\` ${op === "+" ? "to" : op === "-" ? "from" : "with"} \`${this.str(a)}\``, [{ span: e.l.span, text: this.str(a), primary: false }, { span: e.span, text: "", primary: true }]);
            return { ty: ERR, srcs: [] };
        }
        if (!this.inf.unify(a, b)) {
            this.mismatch(a, r.ty, e.r.span);
            return { ty: a, srcs: [] };
        }
        return { ty: a, srcs: [] };
    }
    /** operands of == and < are only looked at, not moved */
    cmpOperand(x: Expr): Ty {
        if (this.isPlaceExpr(x)) {
            const p = this.evalPlace(x, false);
            if (p.place.root !== "$err") this.borrow(p.place, false, x.span, "cmp", p.ty);
            return p.ty;
        }
        return this.evalExpr(x).ty;
    }
    evalAssign(e: Extract<Expr, { k: "assign" }>): V {
        if (!this.isPlaceExpr(e.l)) {
            this.err("E0070", "invalid left-hand side of assignment", [{ span: e.l.span, text: "cannot assign to this expression", primary: true }]);
            this.evalExpr(e.r);
            return { ty: UNIT, srcs: [] };
        }
        // the right-hand side runs first
        const compound = e.op !== "=";
        const rv = this.evalExpr(e.r, undefined);
        const p = this.evalPlace(e.l, true);
        if (p.place.root === "$err") return { ty: UNIT, srcs: [] };
        if (compound) {
            this.emit({ k: "copy", place: p.place, span: e.l.span });
            const lt = this.ty(p.ty);
            if (lt.k === "String" && e.op === "+=") {
                if (!this.coerceOk(rv.ty, refTo(STR)) && this.ty(rv.ty).k !== "err") this.mismatch(refTo(STR), rv.ty, e.r.span);
            } else {
                const a = this.derefInt(lt);
                const b = this.derefInt(rv.ty);
                if (!(a.k === "int" || (a.k === "var" && a.int)) && a.k !== "err") this.err("E0368", `binary assignment operation \`${e.op}\` cannot be applied to type \`${this.str(a)}\``, [{ span: e.span, text: "", primary: true }]);
                else this.inf.unify(a, b);
            }
        } else if (!this.coerceOk(rv.ty, p.ty) && this.ty(rv.ty).k !== "err" && this.ty(p.ty).k !== "err") {
            this.mismatch(p.ty, rv.ty, e.r.span, { span: e.l.span, text: `expected because this has type \`${this.str(p.ty)}\`` });
        }
        this.emit({ k: "assign", place: p.place, span: e.span, compound, heap: !compound && !p.place.proj.length ? rv.heap : undefined });
        if (!compound) {
            const whole = !p.place.proj.length;
            if (hasRefs(this.inf.deep(p.ty)) || hasRefs(this.inf.deep(rv.ty))) {
                const viaRef = p.place.proj.some((x) => x.k === "deref");
                if (!viaRef) this.emit({ k: "set", v: p.place.root, srcs: rv.srcs, weak: !whole, span: e.span });
            }
            if (whole && rv.heap) this.heapOf.set(p.place.root, rv.heap);
        }
        return { ty: UNIT, srcs: [] };
    }

    // ---- calls
    /** Evaluate arguments against parameter types; returns the values and the temps that keep their borrows alive until the call */
    evalArgs(inputs: Ty[], args: Expr[], callSpan: Span, name: string, prefix: V[] = [], temps: string[] = []): V[] {
        const vals: V[] = [...prefix];
        const offset = prefix.length;
        for (let i = 0; i < args.length; i++) {
            const want = inputs[i + offset];
            const v = this.evalExpr(args[i], want);
            vals.push(v);
            if (want) this.coerce(v, want, args[i].span, { span: callSpan, text: "arguments to this function are incorrect" }, undefined);
            // the borrow must stay alive while the next arguments are evaluated
            this.hold(v, args[i].span, temps);
        }
        void name;
        return vals;
    }
    /** keep the borrows a value carries alive in a temporary until the call happens */
    hold(v: V, span: Span, temps: string[]) {
        if (!v.srcs.length) return;
        const t = this.temp(v.ty, "argument");
        this.emit({ k: "set", v: t, srcs: v.srcs, span });
        temps.push(t);
    }
    holdArgs(vals: V[], span: Span) {
        const temps: string[] = [];
        for (const v of vals) this.hold(v, span, temps);
        if (temps.length) this.emit({ k: "use", vars: temps, span });
    }
    resultSrcs(sig: FnSig, vals: V[]): { srcs: Src[]; inner: Src[] } {
        const srcs: Src[] = [];
        const inner: Src[] = [];
        if (!hasRefs(this.inf.deep(sig.ret))) return { srcs, inner };
        for (const i of sig.conn) {
            const v = vals[i];
            if (!v) continue;
            if (sig.connOuter.includes(i)) srcs.push(...v.srcs);
            else srcs.push(...(v.inner ?? v.srcs));
        }
        return { srcs, inner };
    }
    callUser(sig: FnSig, args: Expr[], span: Span, prefix: V[] = []): V {
        const want = sig.inputs.length;
        const have = args.length + prefix.length;
        if (want !== have) {
            this.err("E0061", `this function takes ${want} argument${want === 1 ? "" : "s"} but ${have} argument${have === 1 ? " was" : "s were"} supplied`, [{ span, text: have < want ? "argument missing" : "unexpected argument", primary: true }, { span: sig.item.nameSpan, text: "function defined here" }]);
            for (const a of args) this.evalExpr(a);
            return { ty: sig.ret, srcs: [] };
        }
        const temps: string[] = [];
        for (const pv of prefix) this.hold(pv, span, temps);
        const vals = this.evalArgs(
            sig.inputs.map((i) => i.ty),
            args,
            span,
            sig.item.name,
            prefix,
            temps,
        );
        if (temps.length) this.emit({ k: "use", vars: temps, span });
        const r = this.resultSrcs(sig, vals);
        return { ty: sig.ret, srcs: r.srcs, inner: r.inner };
    }
    markCall(from: number, name: string) {
        // label the moves emitted since `from` as moves into a call
        const acts = this.blocks[this.cur].acts;
        for (let i = from; i < acts.length; i++) {
            const a = acts[i];
            if (a.k === "move" && !a.call) a.call = name;
        }
    }
    evalCall(e: Extract<Expr, { k: "call" }>): V {
        const f = e.f as Extract<Expr, { k: "path" }>;
        const segs = f.segs;
        const name = segs.join("::");
        const from = this.blocks[this.cur].acts.length;
        const mark = (v: V) => {
            // moves made by evaluating the arguments of a plain call
            this.markCall(from, name);
            return v;
        };
        const user = segs.length === 1 ? this.prog.sigs.get(segs[0]) : this.prog.sigs.get(`${segs[0] === "Self" ? (this.implTy as { name: string } | undefined)?.name : segs[0]}::${segs[1]}`);
        if (user && !(segs.length === 1 && user.selfKind)) return mark(this.callUser(user, e.args, e.span));
        if (segs.length === 1 && segs[0] === "drop") {
            const vals = this.evalArgs([], e.args, e.span, "drop");
            if (e.args.length !== 1) this.err("E0061", `this function takes 1 argument but ${e.args.length} arguments were supplied`, [{ span: e.span, text: "", primary: true }]);
            void vals;
            return mark({ ty: UNIT, srcs: [] });
        }
        if (segs.length === 2 && segs[0] === "Rc" && !this.prog.uses.has("Rc")) {
            this.err("E0433", "failed to resolve: use of undeclared type `Rc`", [{ span: { s: f.span.s, e: f.span.s + 2 }, text: "use of undeclared type `Rc`", primary: true }], undefined, ["consider importing this struct: `use std::rc::Rc;`"]);
            for (const a of e.args) this.evalExpr(a);
            return { ty: ERR, srcs: [] };
        }
        if (segs.length === 2) {
            const [a, b] = segs;
            const arg0 = (want?: Ty) => (e.args[0] ? this.evalExpr(e.args[0], want) : undefined);
            if (a === "String" && b === "from") {
                const v = arg0();
                if (v) this.coerce(v, refTo(STR), e.args[0].span, { span: e.span, text: "arguments to this function are incorrect" });
                return { ty: STRING, srcs: [], heap: this.alloc("String", e.args[0]?.k === "str" ? (e.args[0] as { v: string }).v : "", e.span) };
            }
            if (a === "String" && b === "new") return { ty: STRING, srcs: [], heap: this.alloc("String", "", e.span) };
            if (a === "Vec" && b === "new") return { ty: { k: "Vec", t: this.inf.fresh() }, srcs: [], heap: this.alloc("Vec", "[]", e.span) };
            if ((a === "Box" || a === "Rc") && b === "new") {
                const v = arg0();
                if (!v) return { ty: ERR, srcs: [] };
                return mark({ ty: { k: a, t: v.ty }, srcs: v.srcs, heap: this.alloc(a, "", e.span) });
            }
            if (a === "Rc" && b === "clone") {
                const want = refTo({ k: "Rc", t: this.inf.fresh() });
                const v = arg0(want);
                if (!v) return { ty: ERR, srcs: [] };
                const t = this.ty(v.ty);
                if (t.k !== "ref" || this.ty(t.t).k !== "Rc") {
                    this.mismatch(want, v.ty, e.args[0].span, { span: e.span, text: "arguments to this function are incorrect" });
                    return { ty: ERR, srcs: [] };
                }
                this.holdArgs([v], e.span);
                const h = this.heapOfBorrowed(e.args[0]);
                return { ty: t.t, srcs: v.inner ?? [], heap: h };
            }
            if (a === "Rc" && b === "strong_count") {
                const v = arg0(refTo({ k: "Rc", t: this.inf.fresh() }));
                void v;
                return { ty: INT("usize"), srcs: [] };
            }
        }
        this.err("E0425", `cannot find function \`${name}\` in this scope`, [{ span: f.span, text: "not found in this scope", primary: true }]);
        for (const a of e.args) this.evalExpr(a);
        return { ty: ERR, srcs: [] };
    }
    heapOfBorrowed(e: Expr): Record<string, string> | undefined {
        if (e.k === "ref" && e.e.k === "path") {
            const id = this.lookup(e.e.segs[0]);
            return id ? this.heapOf.get(id) : undefined;
        }
        return undefined;
    }
    evalMethod(e: Extract<Expr, { k: "mcall" }>): V {
        const name = e.name;
        let p: P = this.isPlaceExpr(e.recv) ? this.evalPlace(e.recv, false) : this.rvalueAsPlace(e.recv);
        if (p.place.root === "$err") {
            for (const a of e.args) this.evalExpr(a);
            return { ty: ERR, srcs: [] };
        }
        // find the method, dereferencing as many times as needed (like Rust's auto-deref)
        let found: { sig: MSig; user?: FnSig; place: P } | undefined;
        for (let i = 0; i < 6 && !found; i++) {
            const t = this.ty(p.ty);
            if (t.k === "adt") {
                const us = this.prog.sigs.get(`${t.name}::${name}`);
                if (us?.selfKind) {
                    found = { sig: { self: us.selfKind, params: us.inputs.slice(1).map((x) => x.ty), ret: us.ret }, user: us, place: p };
                    break;
                }
            }
            const b = builtinMethod(t, name, this.prog);
            if (b) {
                found = { sig: b, place: p };
                break;
            }
            const d = this.derefProj(t);
            if (!d) break;
            p = this.withProj(p, d, this.derefTy(t));
        }
        if (!found) {
            const t = this.ty(p.ty);
            if (t.k !== "err") {
                const kind = t.k === "adt" ? "struct" : "type";
                const labels: Label[] = [{ span: e.nameSpan, text: `method not found in \`${this.str(t)}\``, primary: true }];
                const helps = name === "clone" && t.k === "adt" ? [`the trait \`Clone\` is not implemented for \`${t.name}\`, add \`#[derive(Clone)]\` to the struct`] : undefined;
                this.err("E0599", `no method named \`${name}\` found for ${kind} \`${this.str(t)}\` in the current scope`, labels, undefined, helps);
            }
            for (const a of e.args) this.evalExpr(a);
            return { ty: ERR, srcs: [] };
        }
        const { sig, user } = found;
        p = found.place;
        const from = this.blocks[this.cur].acts.length;
        let recvV: V | undefined;
        if (sig.self === "val") {
            recvV = this.useAsValue(p, `method:${name}`);
            const acts = this.blocks[this.cur].acts;
            const last = acts[acts.length - 1];
            if (last?.k === "move") last.call = `method:${name}:${e.nameSpan.s}:${e.nameSpan.e}`;
        }
        void from;
        if (e.args.length !== sig.params.length) {
            this.err("E0061", `this method takes ${sig.params.length} argument${sig.params.length === 1 ? "" : "s"} but ${e.args.length} argument${e.args.length === 1 ? " was" : "s were"} supplied`, [{ span: e.nameSpan, text: e.args.length < sig.params.length ? "argument missing" : "unexpected argument", primary: true }]);
            for (const a of e.args) this.evalExpr(a);
            return { ty: sig.ret, srcs: [] };
        }
        let sharedRecv: (V & { loan: number }) | undefined;
        const temps: string[] = [];
        if (sig.self === "ref") {
            sharedRecv = this.borrow(p.place, false, e.recv.span, "auto", p.ty);
            this.hold(sharedRecv, e.recv.span, temps);
        }
        if (recvV) this.hold(recvV, e.recv.span, temps);
        const argVals = this.evalArgs(sig.params, e.args, e.nameSpan, name, [], temps);
        let mutRecv: (V & { loan: number }) | undefined;
        if (sig.self === "mut") mutRecv = this.borrow(p.place, true, e.span, "auto", p.ty, e.recv.span);
        const recvBorrow = sharedRecv ?? mutRecv;
        const selfV: V = recvV ?? { ty: refTo(p.ty, sig.self === "mut", "'#self"), srcs: recvBorrow?.srcs ?? [], inner: recvBorrow?.inner };
        if (mutRecv) this.hold(mutRecv, e.span, temps);
        if (temps.length) this.emit({ k: "use", vars: temps, span: e.span });
        if (user) {
            const r = this.resultSrcs(user, [selfV, ...argVals]);
            return { ty: user.ret, srcs: r.srcs, inner: r.inner };
        }
        // push / insert fix the element type of `Vec::new()`
        let ret = sig.ret;
        const pt = this.ty(p.ty);
        let heap: Record<string, string> | undefined;
        if (name === "clone" || name === "to_string" || name === "to_owned" || name === "to_uppercase" || name === "to_lowercase") {
            const srcHeap = this.heapOf.get(p.place.root)?.[""];
            const srcLabel = this.allocs.find((a) => a.id === srcHeap)?.label ?? "";
            if (pt.k === "Rc") heap = this.heapOf.get(p.place.root);
            else if (pt.k === "String" || pt.k === "str") heap = this.alloc("String", srcLabel, e.span);
            else if (pt.k === "Vec") heap = this.alloc("Vec", srcLabel, e.span);
            else if (pt.k === "Box") heap = this.alloc("Box", srcLabel, e.span);
        }
        if (sig.borrowsSelf) return { ty: ret, srcs: recvBorrow?.srcs ?? [], inner: recvBorrow?.inner };
        if (name === "clone") {
            // a clone keeps what the original holds, but not the borrow made to read it
            ret = this.ty(ret);
            return { ty: ret, srcs: hasRefs(this.inf.deep(ret)) ? [{ k: "var", v: p.place.root }] : [], heap };
        }
        return { ty: ret, srcs: [], heap };
    }

    // ---- macros
    evalMacro(e: Extract<Expr, { k: "macro" }>): V {
        if (e.name === "vec") {
            const elem = this.inf.fresh();
            const vals: V[] = [];
            for (const a of e.args) {
                const v = this.evalExpr(a, elem);
                vals.push(v);
                if (!this.coerceOk(v.ty, elem)) this.mismatch(elem, v.ty, a.span, undefined, ["all elements of a `vec!` must have the same type"]);
            }
            const label = e.args.every((a) => a.k === "int") ? `[${e.args.map((a) => (a as { v: number }).v).join(", ")}]` : "";
            return { ty: { k: "Vec", t: elem }, srcs: vals.flatMap((v) => v.srcs), heap: this.alloc("Vec", label, e.span) };
        }
        // println! and format!: every argument is borrowed, never moved
        const fmt = e.fmt ?? "";
        const slots: { named?: string; debug: boolean }[] = [];
        let m: RegExpExecArray | null;
        FMT_RE.lastIndex = 0;
        while ((m = FMT_RE.exec(fmt))) {
            if (m[0] === "{{" || m[0] === "}}") continue;
            slots.push({ named: m[1], debug: (m[2] ?? "").includes("?") });
        }
        const positional = slots.filter((s) => !s.named).length;
        if (positional !== e.args.length) {
            const sp = e.fmtSpan ?? e.span;
            this.err(undefined, `${positional} positional argument${positional === 1 ? "" : "s"} in format string, but there ${e.args.length === 1 ? "is" : "are"} ${e.args.length === 0 ? "no" : e.args.length} argument${e.args.length === 1 ? "" : "s"}`, [{ span: sp, text: "", primary: true }]);
        }
        const temps: string[] = [];
        const argExprs: { e: Expr; debug: boolean }[] = [];
        let pi = 0;
        for (const s of slots) {
            if (s.named) argExprs.push({ e: { k: "path", segs: [s.named], span: e.fmtSpan ?? e.span }, debug: s.debug });
            else if (e.args[pi]) argExprs.push({ e: e.args[pi++], debug: s.debug });
        }
        for (let i = pi; i < e.args.length; i++) argExprs.push({ e: e.args[i], debug: false });
        for (const { e: a, debug } of argExprs) {
            let ty: Ty;
            let srcs: Src[] = [];
            if (this.isPlaceExpr(a)) {
                const p = this.evalPlace(a, false);
                if (p.place.root === "$err") continue;
                const b = this.borrow(p.place, false, a.span, "macro", p.ty);
                srcs = b.srcs;
                ty = p.ty;
            } else {
                const v = this.evalExpr(a);
                ty = v.ty;
                srcs = v.srcs;
            }
            this.checkFormat(ty, debug, a.span);
            if (srcs.length) {
                const t = this.temp(ty, "argument");
                this.emit({ k: "set", v: t, srcs, span: a.span });
                temps.push(t);
            }
        }
        if (temps.length) this.emit({ k: "use", vars: temps, span: e.span });
        if (e.name === "format") return { ty: STRING, srcs: [], heap: this.alloc("String", "", e.span) };
        return { ty: UNIT, srcs: [] };
    }
    checkFormat(ty: Ty, debug: boolean, span: Span) {
        let t = this.inf.deep(ty);
        while (t.k === "ref" || t.k === "Box" || t.k === "Rc") t = this.inf.deep(t.t);
        const name = this.str(this.inf.deep(ty)).replace(/^&(mut )?/, "");
        const shown = this.str(t);
        if (t.k === "err" || t.k === "var") return;
        if (debug) {
            if (t.k === "adt" && !this.prog.structs.get(t.name)?.derives.has("Debug")) {
                this.err("E0277", `\`${shown}\` doesn't implement \`Debug\``, [{ span, text: `\`${shown}\` cannot be formatted using \`{:?}\``, primary: true }], [`add \`#[derive(Debug)]\` to \`${t.name}\` or manually \`impl Debug for ${t.name}\``]);
            }
            return;
        }
        if (t.k === "Vec" || t.k === "adt" || t.k === "unit" || t.k === "slice" || t.k === "range") {
            this.err("E0277", `\`${t.k === "adt" ? t.name : name.replace(/^&/, "")}\` doesn't implement \`std::fmt::Display\``, [{ span, text: `\`${t.k === "adt" ? t.name : shown}\` cannot be formatted with the default formatter`, primary: true }], ["in format strings you may be able to use `{:?}` (or {:#?} for pretty-print) instead"]);
        }
    }

    // ---- struct literals
    evalStruct(e: Extract<Expr, { k: "struct" }>): V {
        const name = e.name === "Self" ? (this.implTy as { name: string } | undefined)?.name ?? e.name : e.name;
        const st = this.prog.structs.get(name);
        if (!st) {
            this.err("E0422", `cannot find struct, variant or union type \`${e.name}\` in this scope`, [{ span: e.span, text: "not found in this scope", primary: true }]);
            for (const f of e.fields) this.evalExpr(f.e);
            return { ty: ERR, srcs: [] };
        }
        const srcs: Src[] = [];
        const heap: Record<string, string> = {};
        const seen = new Set<string>();
        for (const f of e.fields) {
            const want = st.fields.get(f.name);
            if (!want) {
                this.err("E0560", `struct \`${name}\` has no field named \`${f.name}\``, [{ span: f.span, text: `\`${name}\` does not have this field`, primary: true }]);
                this.evalExpr(f.e);
                continue;
            }
            seen.add(f.name);
            const v = this.evalExpr(f.e, want);
            this.coerce(v, want, f.e.span, { span: f.span, text: `expected because of the type of field \`${f.name}\`` });
            srcs.push(...v.srcs);
            if (v.heap?.[""]) heap[f.name] = v.heap[""];
        }
        const missing = [...st.fields.keys()].filter((k) => !seen.has(k));
        if (missing.length) this.err("E0063", `missing field${missing.length > 1 ? "s" : ""} ${missing.map((m) => `\`${m}\``).join(", ")} in initializer of \`${name}\``, [{ span: { s: e.span.s, e: e.span.s + name.length }, text: `missing ${missing.map((m) => `\`${m}\``).join(", ")}`, primary: true }]);
        const lts = st.item.lts.map(() => `'#s${++this.anon}`);
        return { ty: { k: "adt", name, lts }, srcs, heap };
    }

    // ---- control flow
    evalIf(e: Extract<Expr, { k: "if" }>): V {
        const c = this.evalExpr(e.cond);
        if (this.derefInt(c.ty).k !== "bool" && this.ty(c.ty).k !== "err") this.mismatch(BOOL, c.ty, e.cond.span, { span: e.span, text: "" });
        const head = this.cur;
        const thenB = this.newBlock();
        const elseB = this.newBlock();
        const join = this.newBlock();
        this.edge(head, thenB);
        this.edge(head, elseB);
        const result = e.els ? this.inf.fresh() : UNIT;
        const holder = e.els ? this.temp(result, "if value") : undefined;
        this.cur = thenB;
        const tv = this.lowerBlock(e.then, undefined);
        if (e.els) {
            if (holder) this.emit({ k: "set", v: holder, srcs: tv.srcs, span: e.then.span });
            this.inf.unify(result, tv.ty);
        }
        this.edge(this.cur, join);
        this.cur = elseB;
        if (e.els) {
            const ev = this.evalExpr(e.els);
            if (this.ty(tv.ty).k !== "never" && !this.coerceOk(ev.ty, result) && this.ty(ev.ty).k !== "err") this.mismatch(tv.ty, ev.ty, e.els.span, { span: e.then.span, text: "expected because of this" }, ["`if` and `else` have incompatible types"]);
            if (holder) this.emit({ k: "set", v: holder, srcs: ev.srcs, span: e.els.span });
        }
        this.edge(this.cur, join);
        this.cur = join;
        if (!e.els) {
            const t = this.ty(tv.ty);
            if (t.k !== "unit" && t.k !== "never" && t.k !== "err") this.err("E0317", "`if` may be missing an `else` clause", [{ span: e.span, text: `expected \`${this.str(t)}\`, found \`()\``, primary: true }]);
            return { ty: UNIT, srcs: [] };
        }
        return { ty: this.ty(tv.ty).k === "never" ? result : tv.ty, srcs: holder ? [{ k: "var", v: holder }] : [] };
    }
    evalWhile(e: Extract<Expr, { k: "while" }>): V {
        const head = this.newBlock();
        this.edge(this.cur, head);
        this.cur = head;
        const c = this.evalExpr(e.cond);
        if (this.derefInt(c.ty).k !== "bool" && this.ty(c.ty).k !== "err") this.mismatch(BOOL, c.ty, e.cond.span);
        const condEnd = this.cur;
        const body = this.newBlock();
        const exit = this.newBlock();
        this.edge(condEnd, body);
        this.edge(condEnd, exit);
        this.cur = body;
        this.lowerBlock(e.body, undefined);
        this.edge(this.cur, head);
        this.cur = exit;
        return { ty: UNIT, srcs: [] };
    }
    evalFor(e: Extract<Expr, { k: "for" }>): V {
        const it = this.evalExpr(e.iter);
        const t = this.ty(it.ty);
        let elem: Ty = ERR;
        let srcs = it.srcs;
        if (t.k === "range") elem = t.t;
        else if (t.k === "Vec") elem = t.t;
        else if (t.k === "ref") {
            const inner = this.ty(t.t);
            if (inner.k === "Vec" || inner.k === "slice") elem = refTo(inner.t, t.mut, "'#it");
        }
        if (elem.k === "err" && t.k !== "err") {
            this.err("E0277", `\`${this.str(t)}\` is not an iterator`, [{ span: e.iter.span, text: `\`${this.str(t)}\` is not an iterator`, primary: true }], undefined, t.k === "ref" ? undefined : ["the trait `Iterator` is not implemented here; try `&" + this.src(e.iter.span) + "`"]);
        }
        const holder = this.temp(it.ty, "iterator");
        this.emit({ k: "set", v: holder, srcs, span: e.iter.span });
        srcs = [{ k: "var", v: holder }];
        const head = this.newBlock();
        this.edge(this.cur, head);
        this.cur = head;
        this.emit({ k: "use", vars: [holder], span: e.iter.span });
        const body = this.newBlock();
        const exit = this.newBlock();
        this.edge(head, body);
        this.edge(head, exit);
        this.cur = body;
        this.scopes.push(new Map());
        const x = this.declare(e.name, elem, false, e.nameSpan);
        this.emit({ k: "init", v: x, span: e.nameSpan });
        this.emit({ k: "set", v: x, srcs, span: e.nameSpan });
        this.lowerBlock(e.body, undefined);
        this.scopes.pop();
        this.edge(this.cur, head);
        this.cur = exit;
        return { ty: UNIT, srcs: [] };
    }

    // ---- blocks and statements
    lowerBlock(b: Block, expected?: Ty, isFnBody = false): V {
        this.scopes.push(new Map());
        const declared: string[] = [];
        let endsWithReturn = false;
        for (const s of b.stmts) {
            const id = this.lowerStmt(s);
            if (id) declared.push(id);
            if (s.k === "expr" && s.e.k === "return") endsWithReturn = true;
        }
        let v: V = { ty: UNIT, srcs: [] };
        if (b.tail) {
            v = this.evalExpr(b.tail, expected);
            // temporaries of the tail expression live to the end of the statement that holds the block
        } else if (endsWithReturn) v = { ty: { k: "never" }, srcs: [] };
        let out = v;
        if (!isFnBody) {
            if (v.srcs.length && declared.length) {
                const t = this.temp(v.ty, "block value");
                this.emit({ k: "set", v: t, srcs: v.srcs, span: b.tail?.span ?? b.span });
                out = { ...v, srcs: [{ k: "var", v: t }] };
            }
            const end: Span = { s: b.span.e - 1, e: b.span.e };
            for (const id of [...declared].reverse()) this.emit({ k: "dead", v: id, span: end });
        }
        for (const id of declared) this.vars.get(id)!.scopeEnd = { s: b.span.e - 1, e: b.span.e };
        this.scopes.pop();
        return out;
    }
    lowerStmt(s: Stmt): string | undefined {
        const temps0 = this.stmtTemps;
        this.stmtTemps = [];
        let declared: string | undefined;
        if (s.k === "let") {
            const env: TyEnv = { lts: this.lts, selfTy: this.implTy, elided: () => `'#l${++this.anon}`, where: "let" };
            const ann = s.ty ? convertTy(s.ty, env, this.prog) : undefined;
            let v: V | undefined;
            if (s.init) {
                this.extended = s.init;
                v = this.evalExpr(s.init, ann);
                this.extended = undefined;
                if (ann) this.coerce(v, ann, s.init.span, { span: s.ty!.span, text: "expected due to this" });
            }
            const ty = ann ?? v?.ty ?? this.inf.fresh();
            const id = this.declare(s.name, ty, s.mut, s.nameSpan, { declaredUninit: !s.init });
            declared = id;
            if (v) {
                const lit = s.init!.k === "int" ? String(s.init!.v) : s.init!.k === "bool" ? String(s.init!.v) : s.init!.k === "str" ? JSON.stringify(s.init!.v) : undefined;
                this.emit({ k: "init", v: id, span: s.nameSpan, heap: v.heap, val: lit });
                if (v.heap) this.heapOf.set(id, v.heap);
                if (hasRefs(this.inf.deep(ty)) || v.srcs.length) this.emit({ k: "set", v: id, srcs: v.srcs, span: s.span });
            } else this.emit({ k: "decl", v: id, span: s.nameSpan });
        } else {
            this.evalExpr(s.e);
        }
        for (const t of [...this.stmtTemps].reverse()) this.emit({ k: "dead", v: t, span: { s: s.span.e - 1, e: s.span.e } });
        this.stmtTemps = temps0;
        return declared;
    }
}

// ------------------------------------------------------------------ signatures
function buildSig(item: FnItem, prog: ProgramInfo): FnSig {
    const implTy: Ty | undefined = item.impl ? { k: "adt", name: item.impl.name, lts: prog.structs.get(item.impl.name)?.item.lts.map((_, i) => item.impl!.lts[i] ?? `'#i${i}`) ?? [] } : undefined;
    const lts = new Set<string>([...item.lts, ...(item.impl?.lts ?? [])]);
    let anon = 0;
    const inputLts: string[] = [];
    const env: TyEnv = {
        lts,
        selfTy: implTy,
        elided: () => {
            const l = `'#${++anon}`;
            return l;
        },
        where: "sig",
    };
    const inputs: FnSig["inputs"] = [];
    let selfLt: string | undefined;
    if (item.self) {
        const base = implTy ?? ERR;
        if (item.self.kind === "val") inputs.push({ name: "self", ty: base, span: item.self.span });
        else {
            selfLt = "'#self";
            inputs.push({ name: "self", ty: { k: "ref", mut: item.self.kind === "mut", t: base, lt: selfLt }, span: item.self.span });
        }
    }
    const paramTys: { p: Param; ty: Ty }[] = [];
    for (const p of item.params) {
        const ty = convertTy(p.ty, env, prog);
        paramTys.push({ p, ty });
        inputs.push({ name: p.name, ty, span: p.ty.span });
    }
    for (const i of inputs) lifetimesOf(i.ty, inputLts);
    const inputsForElision = item.self && item.self.kind !== "val" ? [] : inputLts.filter((l) => l !== "'static");
    let ret: Ty = UNIT;
    let elisionFailed = false;
    if (item.ret) {
        const outEnv: TyEnv = {
            lts,
            selfTy: implTy,
            elided: (span) => {
                if (selfLt) return selfLt;
                if (inputsForElision.length === 1) return inputsForElision[0];
                elisionFailed = true;
                const labels: Label[] = [{ span, text: "expected named lifetime parameter", primary: true }];
                for (const pt of paramTys) if (lifetimesOf(pt.ty).length) labels.push({ span: pt.p.ty.span, text: "" });
                const refParams = paramTys.filter((pt) => lifetimesOf(pt.ty).length);
                const names = refParams.map((pt) => `\`${pt.p.name}\``);
                const help = refParams.length
                    ? `this function's return type contains a borrowed value, but the signature does not say whether it is borrowed from ${names.length === 2 ? names.join(" or ") : names.slice(0, -1).join(", ") + ", or " + names[names.length - 1]}`
                    : "this function's return type contains a borrowed value, but there is no value for it to be borrowed from";
                const fix = refParams.length ? `consider introducing a named lifetime parameter: \`fn ${item.name}<'a>(...) -> &'a ...\`` : "consider using the `'static` lifetime, but this is likely not what you want";
                prog.diags.push({ code: "E0106", msg: "missing lifetime specifier", labels, helps: [help, fix] });
                return "'#err";
            },
            where: "sig",
        };
        ret = convertTy(item.ret, outEnv, prog);
    }
    void elisionFailed;
    const retLts = lifetimesOf(ret).filter((l) => l !== "'static");
    const conn: number[] = [];
    const connOuter: number[] = [];
    inputs.forEach((i, idx) => {
        const lts2 = lifetimesOf(i.ty);
        if (lts2.some((l) => retLts.includes(l))) conn.push(idx);
        const t = i.ty;
        if (t.k === "ref" && retLts.includes(t.lt)) connOuter.push(idx);
        if (t.k !== "ref" && lts2.some((l) => retLts.includes(l))) connOuter.push(idx);
    });
    return { item, key: item.impl ? `${item.impl.name}::${item.name}` : item.name, selfKind: item.self?.kind, inputs, ret, retSpan: item.ret?.span, conn, connOuter, implTy };
}

export type Lowered = { fns: FnIR[]; sigs: Map<string, FnSig>; structs: Map<string, StructInfo>; diags: Diag[] };

export function lowerProgram(program: Program, src: string): Lowered {
    const diags: Diag[] = [];
    const prog = new ProgramInfo(diags, src);
    for (const u of program.uses) prog.uses.add(u);
    // structs first, so field types can refer to each other
    for (const s of program.structs) {
        if (prog.structs.has(s.name)) {
            diags.push({ code: "E0428", msg: `the name \`${s.name}\` is defined multiple times`, labels: [{ span: s.nameSpan, text: "", primary: true }] });
            continue;
        }
        prog.structs.set(s.name, { item: s, fields: new Map(), derives: new Set(s.derives) });
    }
    for (const s of program.structs) {
        const info = prog.structs.get(s.name)!;
        const env: TyEnv = {
            lts: new Set(s.lts),
            elided: (span) => {
                diags.push({ code: "E0106", msg: "missing lifetime specifier", labels: [{ span, text: "expected named lifetime parameter", primary: true }], helps: [`consider introducing a named lifetime parameter: \`struct ${s.name}<'a> { ... &'a ... }\``] });
                return "'#err";
            },
            where: "field",
        };
        for (const f of s.fields) info.fields.set(f.name, convertTy(f.ty, env, prog));
    }
    // Copy needs every field to be Copy
    const inf0 = new Infer();
    for (const s of program.structs) {
        const info = prog.structs.get(s.name)!;
        if (info.derives.has("Copy")) {
            for (const f of s.fields) {
                const ft = info.fields.get(f.name)!;
                if (!isCopyTy(ft, inf0, prog)) {
                    diags.push({
                        code: "E0204",
                        msg: "the trait `Copy` cannot be implemented for this type",
                        labels: [
                            { span: s.derivesSpan ?? s.nameSpan, text: "", primary: true },
                            { span: f.span, text: `this field does not implement \`Copy\`` },
                        ],
                    });
                    break;
                }
            }
        }
    }
    const items: FnSig[] = [];
    for (const f of program.fns) {
        const sig = buildSig(f, prog);
        if (prog.sigs.has(sig.key)) diags.push({ code: "E0428", msg: `the name \`${sig.key}\` is defined multiple times`, labels: [{ span: f.nameSpan, text: "", primary: true }] });
        prog.sigs.set(sig.key, sig);
        items.push(sig);
    }
    const fns: FnIR[] = [];
    for (const sig of items) fns.push(lowerFn(sig, prog));
    return { fns, sigs: prog.sigs, structs: prog.structs, diags };
}

function lowerFn(sig: FnSig, prog: ProgramInfo): FnIR {
    const cx = new FnCx(prog, sig);
    const item = sig.item;
    cx.lts = new Set([...item.lts, ...(item.impl?.lts ?? [])]);
    cx.implTy = sig.implTy;
    cx.retTy = sig.ret;
    cx.retLts = lifetimesOf(sig.ret).filter((l) => l !== "'static");
    cx.retSpan = sig.retSpan;
    const params: string[] = [];
    // parameters
    let k = 0;
    if (item.self) {
        const inp = sig.inputs[0];
        const id = cx.declare("self", inp.ty, false, item.self.span, { isParam: true, lts: lifetimesOf(inp.ty) });
        params.push(id);
        k = 1;
    }
    for (const p of item.params) {
        const inp = sig.inputs[k++];
        const id = cx.declare(p.name, inp.ty, p.mut, p.nameSpan, { isParam: true, lts: lifetimesOf(inp.ty) });
        params.push(id);
    }
    for (const id of params) cx.vars.get(id)!.scopeEnd = { s: item.span.e - 1, e: item.span.e };
    for (const id of params) {
        const h = cx.inf.deep(cx.vars.get(id)!.ty);
        if (h.k === "String" || h.k === "Vec" || h.k === "Box" || h.k === "Rc") {
            const heap = cx.alloc(h.k, "", cx.vars.get(id)!.declSpan);
            cx.heapOf.set(id, heap);
            cx.emit({ k: "init", v: id, span: cx.vars.get(id)!.declSpan, heap });
        }
    }
    const v = cx.lowerBlock(item.body, sig.ret, true);
    const bt = cx.ty(v.ty);
    if (bt.k !== "never") {
        const tailSpan = item.body.tail?.span ?? { s: item.body.span.e - 1, e: item.body.span.e };
        if (!item.body.tail && cx.ty(sig.ret).k !== "unit" && cx.ty(sig.ret).k !== "err") {
            cx.err("E0308", "mismatched types", [{ span: item.nameSpan, text: `implicitly returns \`()\` as its body has no tail or \`return\` expression`, primary: true }, ...(sig.retSpan ? [{ span: sig.retSpan, text: `expected \`${cx.str(sig.ret)}\`` }] : [])]);
        } else if (item.body.tail) {
            cx.coerce(v, sig.ret, tailSpan, sig.retSpan ? { span: sig.retSpan, text: "expected `" + cx.str(sig.ret) + "` because of return type" } : undefined);
        }
        cx.emit({ k: "ret", srcs: v.srcs, span: tailSpan, ty: v.ty });
    }
    // make types final
    for (const vi of cx.vars.values()) vi.ty = cx.inf.deep(vi.ty);
    return { name: sig.key, span: item.span, blocks: cx.blocks, vars: cx.vars, loans: cx.loans, moves: cx.moves, retLts: cx.retLts, params, allocs: cx.allocs };
}

export { placeKey };
export type { Block as AstBlock };
void isAnon;
