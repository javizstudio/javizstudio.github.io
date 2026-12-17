// A small control-flow IR. The lowering step turns each function into blocks of these actions,
// and the flow step runs liveness (for non-lexical lifetimes), moves and loans over them.

import type { Span } from "./lang";
import type { Ty } from "./types";

export type Proj = { k: "field"; name: string } | { k: "deref"; via: "box" | "ref" | "mutref" | "rc"; index?: boolean };
export type Place = { root: string; proj: Proj[] };

export const placeKey = (p: Place) => p.root + p.proj.map((x) => (x.k === "field" ? "." + x.name : "*")).join("");

/** Where a value gets the borrows it carries: a fresh loan, or whatever a variable holds right now */
export type Src = { k: "loan"; id: number } | { k: "var"; v: string };

export type Loan = { id: number; place: Place; mut: boolean; span: Span; kind: "expl" | "auto" | "macro" | "index" | "cmp" | "reborrow" | "for"; line?: number };

export type Act =
    | { k: "move"; place: Place; span: Span; ty: Ty; id: number; call?: string }
    | { k: "copy"; place: Place; span: Span }
    | { k: "borrow"; place: Place; mut: boolean; span: Span; loan: number; useSpan?: Span }
    | { k: "assign"; place: Place; span: Span; compound?: boolean; heap?: Record<string, string> }
    | { k: "init"; v: string; span: Span; heap?: Record<string, string>; val?: string }
    | { k: "decl"; v: string; span: Span }
    | { k: "set"; v: string; srcs: Src[]; weak?: boolean; span: Span }
    | { k: "use"; vars: string[]; span: Span }
    | { k: "ret"; srcs: Src[]; span: Span; ty: Ty }
    | { k: "dead"; v: string; span: Span };

export type Block = { acts: Act[]; succ: number[] };

export type VarInfo = {
    id: string;
    name: string;
    mut: boolean;
    ty: Ty;
    declSpan: Span;
    isParam: boolean;
    temp: boolean;
    /** shown instead of the name in messages, e.g. `v[_]` */
    display?: string;
    /** lifetimes of the declared type (params only) */
    lts: string[];
    declaredUninit?: boolean;
    /** the scope (block) closes at this offset */
    scopeEnd?: Span;
};

export type FnIR = {
    name: string;
    span: Span;
    blocks: Block[];
    vars: Map<string, VarInfo>;
    loans: Loan[];
    moves: number;
    retLts: string[];
    params: string[];
    /** every use site of a variable, for "borrow later used here" */
    allocs: { id: string; kind: "String" | "Vec" | "Box" | "Rc"; label: string; span: Span }[];
};

export const uses = (a: Act): string[] => {
    switch (a.k) {
        case "move":
        case "copy":
        case "borrow":
            return [a.place.root];
        case "assign":
            return a.place.proj.length ? [a.place.root] : [];
        case "set":
            return a.srcs.filter((s): s is Extract<Src, { k: "var" }> => s.k === "var").map((s) => s.v);
        case "use":
            return a.vars;
        case "ret":
            return a.srcs.filter((s): s is Extract<Src, { k: "var" }> => s.k === "var").map((s) => s.v);
        default:
            return [];
    }
};

/** The variable this action completely overwrites, if any (the old value is dead before it) */
export const defs = (a: Act): string | undefined => {
    if (a.k === "set" && !a.weak) return a.v;
    if (a.k === "assign" && !a.place.proj.length) return a.place.root;
    return undefined;
};
