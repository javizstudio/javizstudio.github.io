import type { Value } from "./values";

export type Box = { value: Value; kind: "let" | "const" | "var" | "param" | "fn"; ready: boolean };

export class Scope {
    vars = new Map<string, Box>();
    parent: Scope | null;
    /** Set for the scope that belongs to a function call */
    frame: Frame | null;
    constructor(parent: Scope | null, frame: Frame | null = null) {
        this.parent = parent;
        this.frame = frame;
    }
    find(name: string): Box | undefined {
        const b = this.vars.get(name);
        if (b) return b;
        return this.parent ? this.parent.find(name) : undefined;
    }
}

/** One entry of the call stack, for the debugger view */
export type Frame = { title: string; scope: Scope };
