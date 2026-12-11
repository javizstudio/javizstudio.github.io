// The values a running program can hold. Numbers, text, true/false, null and undefined are plain JavaScript values.
// Lists are arrays, objects are plain objects with no prototype. Functions are one of the classes below.

import type { Expr, Stmt } from "./parser";
import type { Scope } from "./scope";

export class UserFn {
    node: Extract<Expr, { type: "fn" }>;
    scope: Scope;
    name: string;
    constructor(node: Extract<Expr, { type: "fn" }>, scope: Scope, name: string) {
        this.node = node;
        this.scope = scope;
        this.name = name;
    }
}

export class NativeFn {
    name: string;
    fn: (args: Value[]) => Value;
    /** Parts reached with a dot, like Number.isInteger */
    props?: Record<string, Value>;
    constructor(name: string, fn: (args: Value[]) => Value) {
        this.name = name;
        this.fn = fn;
    }
}

/** console, Math, Object ... */
export class Namespace {
    name: string;
    members: Record<string, Value>;
    constructor(name: string, members: Record<string, Value>) {
        this.name = name;
        this.members = members;
    }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Value = any;
export type Body = Stmt[] | Expr;

export const isFn = (v: Value): v is UserFn | NativeFn => v instanceof UserFn || v instanceof NativeFn;
export const isObj = (v: Value): boolean => typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Namespace);
export const newObject = (): Record<string, Value> => Object.create(null);
