// The interpreter: walks the parsed program and runs it. No eval, no Function.
// It can record a step-by-step trace (current line, variable boxes, output) for the debugger view.

import { ARRAY_PROPS, ARR_METHODS, BOOL_METHODS, makeGlobals, NUMBER_PROPS, NUM_METHODS, STRING_PROPS, STR_METHODS, type Host } from "./builtins";
import { didYouMean, ZeroError } from "./errors";
import { boxText, kindLabel, showArgs } from "./inspect";
import { parse, type Expr, type Program, type Stmt } from "./parser";
import { Scope, type Frame } from "./scope";
import { isFn, Namespace, NativeFn, newObject, UserFn, type Value } from "./values";

export type VarBox = { name: string; text: string; kind: string; isFn: boolean; isConst: boolean };
export type FrameSnap = { title: string; vars: VarBox[] };
export type Step = { line: number; note: string; frames: FrameSnap[]; out: number; error?: boolean };

export type RunResult = {
    ok: boolean;
    output: string[];
    error?: ZeroError;
    trace: Step[];
    truncated: boolean;
    tips: string[];
    ticks: number;
};

/** firstLine lets the given lines before the player's code have numbers of 0 and below, so the player's code starts at line 1 */
export type RunOptions = { trace?: boolean; maxTicks?: number; maxTrace?: number; firstLine?: number };

type Signal = { k: "break" | "continue" | "return"; v?: Value };

const MAX_DEPTH = 200;
const MAX_STRING = 2_000_000;
const MAX_INDEX = 1_000_000;

const PRINT_WORDS = new Set(["print", "println", "echo", "printf", "alert", "write", "say", "display", "puts", "show", "printLn", "log"]);

type CallFrame = Frame & { cur: Scope };

class Interp {
    out: string[] = [];
    ticks = 0;
    line: number;
    trace: Step[] = [];
    truncated = false;
    tips = new Set<string>();
    stack: CallFrame[] = [];
    lastFrames: FrameSnap[] = [];
    builtin: Scope;
    global: Scope;
    host: Host;
    outChars = 0;
    constructor(
        public prog: Program,
        public opts: Required<RunOptions>,
    ) {
        this.line = opts.firstLine;
        this.host = {
            call: (f, args) => this.call(f, args),
            toStr: (v) => this.toStr(v),
            toNum: (v) => this.toNum(v),
            line: () => this.line,
            log: (text, args) => this.log(text, args),
        };
        this.builtin = new Scope(null);
        const g = makeGlobals(this.host);
        for (const k of Object.keys(g)) this.builtin.vars.set(k, { value: g[k], kind: "const", ready: true });
        this.global = new Scope(this.builtin, null);
        const frame: CallFrame = { title: "The main program", scope: this.global, cur: this.global };
        this.global.frame = frame;
        this.stack.push(frame);
    }

    // ---------- helpers ----------
    err(kind: ZeroError["kind"], message: string, means: string): never {
        throw new ZeroError(kind, this.line, message, means);
    }

    tick() {
        if (++this.ticks > this.opts.maxTicks) {
            this.err("too-long", `Your program was still running after ${this.opts.maxTicks.toLocaleString("en-US")} small steps, so I stopped it.`, "This usually means a loop that never ends. Check that something inside the loop changes, so the loop's question eventually becomes false.");
        }
    }

    log(text: string, args: Value[]) {
        for (const a of args) {
            if (typeof a === "number" && Number.isNaN(a)) this.tips.add("NaN means \"not a number\". It appears when maths uses something that is not a number, such as a missing value or text. Check the values that went into the calculation.");
            if (a === undefined) this.tips.add("undefined means \"no value\". Often a function forgot to return its answer, or a name was never given a value, or a list position does not exist.");
            if (typeof a === "string" && a.includes("[object Object]")) this.tips.add("[object Object] means you put a whole object into text. Pick one part of it, like person.name, or use JSON.stringify(person).");
            if (isFn(a)) {
                const name = (a as UserFn | NativeFn).name;
                this.err("not-called", `You asked to show the function "${name || "anonymous"}" itself, not its answer.`, `A function is a recipe. To get what it makes, add brackets to call it: ${name || "myFunction"}(). Without the brackets you only point at the recipe.`);
            }
        }
        this.outChars += text.length + 1;
        if (this.out.length >= 2000 || this.outChars > 100_000) this.err("too-big", "Your program printed far too much text, so I stopped it.", "Print less. A loop that prints forever or a huge repeat can fill the screen.");
        this.out.push(text);
    }

    toPrim(v: Value): Value {
        if (isFn(v)) this.notCalled(v);
        if (v === null || typeof v !== "object") return v;
        if (Array.isArray(v)) return v.map((x) => (x === null || x === undefined ? "" : this.toStr(x))).join(",");
        if (v instanceof Namespace) return "[object Object]";
        this.tips.add("[object Object] means you put a whole object into text. Pick one part of it, like person.name, or use JSON.stringify(person).");
        return "[object Object]";
    }

    notCalled(f: UserFn | NativeFn): never {
        const name = f.name || "the function";
        return this.err("not-called", `You used ${name} as if it were a value, but it is a function.`, `A function does its work only when you call it with brackets: ${f.name || "myFunction"}(). Without the brackets you only point at the function. Add ( ) after the name, with the inputs inside.`);
    }

    toStr(v: Value): string {
        const p = this.toPrim(v);
        return typeof p === "string" ? p : String(p);
    }

    toNum(v: Value): number {
        const p = this.toPrim(v);
        return Number(p);
    }

    describe(e: Expr): string {
        switch (e.type) {
            case "id":
                return e.name;
            case "member":
                return `${this.describe(e.obj)}.${e.prop}`;
            case "index":
                return `${this.describe(e.obj)}[…]`;
            case "call":
                return `${this.describe(e.callee)}(…)`;
            default:
                return "this value";
        }
    }

    // ---------- trace ----------
    snapshot(): FrameSnap[] {
        return this.stack.map((f, i) => {
            const names = new Map<string, VarBox>();
            const chain: Scope[] = [];
            for (let s: Scope | null = f.cur; s; s = s.parent) {
                chain.push(s);
                if (s === f.scope) break;
            }
            for (const s of chain.reverse()) {
                for (const [name, b] of s.vars) {
                    if (!b.ready) continue;
                    names.set(name, { name, text: boxText(b.value), kind: kindLabel(b.value), isFn: isFn(b.value), isConst: b.kind === "const" });
                }
            }
            return { title: i === 0 ? f.title : f.title, vars: [...names.values()] };
        });
    }

    step(line: number, note: string, scope: Scope) {
        this.line = line;
        if (!this.opts.trace) return;
        this.stack[this.stack.length - 1].cur = scope;
        if (this.trace.length >= this.opts.maxTrace) {
            this.truncated = true;
            return;
        }
        this.lastFrames = this.snapshot();
        this.trace.push({ line, note, frames: this.lastFrames, out: this.out.length });
    }

    // ---------- scopes ----------
    declare(scope: Scope, name: string, kind: "let" | "const" | "var" | "param" | "fn", value: Value, ready = true) {
        let target = scope;
        if (kind === "var") while (!target.frame && target.parent) target = target.parent;
        const old = target.vars.get(name);
        if (old && kind !== "var" && kind !== "fn" && old.ready) {
            this.err("already-exists", `The box "${name}" already exists, so you cannot create it again with ${kind}.`, `Create a box once with let or const. To change it later, write just the name: ${name} = newValue; (without let).`);
        }
        target.vars.set(name, { value, kind, ready });
    }

    lookup(name: string, scope: Scope) {
        const b = scope.find(name);
        if (b) return b;
        return this.unknownName(name, scope);
    }

    allNames(scope: Scope): string[] {
        const names = new Set<string>();
        for (let s: Scope | null = scope; s; s = s.parent) for (const k of s.vars.keys()) names.add(k);
        return [...names].filter((n) => n !== "undefined" && n !== "NaN" && n !== "Infinity");
    }

    unknownName(name: string, scope: Scope): never {
        if (PRINT_WORDS.has(name) && name !== "log") {
            this.err("unknown-name", `I do not know "${name}". To show something on the screen here, use console.log(...).`, `Every language has its own word for "show this". In JavaScript it is console.log. For example: console.log("Hello").`);
        }
        const near = didYouMean(name, this.allNames(scope));
        if (this.prog.declared.has(name)) {
            this.err("out-of-scope", `I cannot find "${name}" here, but a box with that name is created somewhere else in your program.`, "Either you use the box on a line before the line that creates it, or the box lives inside a different { } block or function and cannot be seen from here. Create it earlier, or outside the block.");
        }
        this.err("unknown-name", `I do not know the name "${name}".${near ? ` Did you mean "${near}"?` : ""}`, "Names must be spelt exactly the same every time, including capital letters. Also, a box must be created first with let or const before you use it.");
    }

    hoist(body: Stmt[], scope: Scope) {
        for (const s of body) {
            if (s.type === "funcdecl") this.declare(scope, s.name, "fn", new UserFn(s.fn, scope, s.name));
        }
    }

    // ---------- statements ----------
    execBody(body: Stmt[], scope: Scope): Signal | undefined {
        this.hoist(body, scope);
        for (const s of body) {
            const r = this.exec(s, scope);
            if (r) return r;
        }
        return undefined;
    }

    exec(s: Stmt, scope: Scope): Signal | undefined {
        this.tick();
        this.line = s.line;
        switch (s.type) {
            case "var": {
                this.step(s.line, s.decls.some((d) => d.init) ? `Make a box called ${s.decls.map((d) => `"${d.name}"`).join(" and ")} and put a value in it.` : `Make an empty box called "${s.decls[0].name}".`, scope);
                for (const d of s.decls) {
                    const v = d.init ? this.evaluate(d.init, scope) : undefined;
                    this.declare(scope, d.name, s.kind, v);
                }
                return undefined;
            }
            case "expr": {
                this.step(s.line, this.noteFor(s.expr), scope);
                const v = this.evaluate(s.expr, scope);
                if (isFn(v) && (s.expr.type === "id" || s.expr.type === "member")) this.notCalled(v);
                return undefined;
            }
            case "funcdecl":
                this.step(s.line, `Teach the computer a new function called "${s.name}". It does not run yet. It runs when something calls it.`, scope);
                return undefined;
            case "empty":
                return undefined;
            case "block": {
                const inner = new Scope(scope);
                return this.execBody(s.body, inner);
            }
            case "if": {
                this.step(s.line, "Look at the question in the brackets.", scope);
                const t = this.test(s.test, scope);
                this.step(s.line, t ? "The answer is yes (true), so the computer goes inside the { }." : s.no ? "The answer is no (false), so it skips this block and goes to the else part." : "The answer is no (false), so it skips the { } block.", scope);
                if (t) return this.execBlockOrStmt(s.yes, scope);
                if (s.no) return this.execBlockOrStmt(s.no, scope);
                return undefined;
            }
            case "while": {
                for (;;) {
                    this.tick();
                    this.step(s.line, "Ask the loop question again.", scope);
                    const t = this.test(s.test, scope);
                    this.step(s.line, t ? "Yes (true): run the block once more." : "No (false): the loop is finished.", scope);
                    if (!t) return undefined;
                    const r = this.execBlockOrStmt(s.body, scope);
                    if (r) {
                        if (r.k === "break") return undefined;
                        if (r.k === "return") return r;
                    }
                }
            }
            case "for": {
                let iter = new Scope(scope);
                if (s.init) {
                    this.step(s.line, "Start of the loop: set up the counter.", iter);
                    this.exec(s.init, iter);
                }
                for (;;) {
                    this.tick();
                    let t = true;
                    if (s.test) {
                        this.step(s.line, "Ask the loop question.", iter);
                        t = this.test(s.test, iter);
                        this.step(s.line, t ? "Yes (true): run the block once more." : "No (false): the loop is finished.", iter);
                    }
                    if (!t) return undefined;
                    const r = this.execBlockOrStmt(s.body, iter);
                    if (r) {
                        if (r.k === "break") return undefined;
                        if (r.k === "return") return r;
                    }
                    const next = new Scope(scope);
                    for (const [k, b] of iter.vars) next.vars.set(k, { ...b });
                    iter = next;
                    if (s.update) {
                        this.step(s.line, "End of the round: update the counter.", iter);
                        this.evaluate(s.update, iter);
                    }
                }
            }
            case "forof":
            case "forin": {
                this.step(s.line, s.type === "forof" ? "Start the loop: go through the items one by one." : "Start the loop: go through the names one by one.", scope);
                const src = this.evaluate(s.type === "forof" ? s.iter : s.obj, scope);
                let items: Value[];
                if (s.type === "forof") {
                    if (Array.isArray(src)) items = src;
                    else if (typeof src === "string") items = [...src];
                    else this.err("wrong-use", `A for ... of loop needs a list or text to go through, but it got ${src === undefined ? "undefined" : kindLabel(src)}.`, "for (const item of list) { ... } runs the block once for every item in the list.");
                } else {
                    if (src === null || typeof src !== "object") this.err("wrong-use", "A for ... in loop needs an object to go through.", "for (const key in object) { ... } runs the block once for every name in the object.");
                    items = Array.isArray(src) ? src.map((_, i) => String(i)) : Object.keys(src);
                }
                for (let i = 0; i < items.length; i++) {
                    this.tick();
                    const iter = new Scope(scope);
                    this.declare(iter, s.name, s.kind === "var" ? "let" : s.kind, items[i]);
                    this.step(s.line, `Take the next one and put it in the box "${s.name}".`, iter);
                    const r = this.execBlockOrStmt(s.body, iter);
                    if (r) {
                        if (r.k === "break") return undefined;
                        if (r.k === "return") return r;
                    }
                }
                return undefined;
            }
            case "return": {
                this.step(s.line, "Hand back an answer and leave the function.", scope);
                return { k: "return", v: s.arg ? this.evaluate(s.arg, scope) : undefined };
            }
            case "break":
                this.step(s.line, "Jump out of the loop.", scope);
                return { k: "break" };
            case "continue":
                this.step(s.line, "Skip the rest of this round and start the next one.", scope);
                return { k: "continue" };
        }
    }

    execBlockOrStmt(s: Stmt, scope: Scope): Signal | undefined {
        if (s.type === "block") return this.execBody(s.body, new Scope(scope));
        return this.exec(s, new Scope(scope));
    }

    test(e: Expr, scope: Scope): boolean {
        const v = this.evaluate(e, scope);
        if (isFn(v)) this.notCalled(v);
        return Boolean(v);
    }

    noteFor(e: Expr): string {
        if (e.type === "assign") return e.target.type === "id" ? `Put a new value in the box "${e.target.name}".` : "Change a part of a list or an object.";
        if (e.type === "update") return e.target.type === "id" ? `Change the number in the box "${e.target.name}" by 1.` : "Change a number by 1.";
        if (e.type === "call") {
            const c = this.describe(e.callee);
            if (c === "console.log") return "Show something in the output.";
            if (c.endsWith(".push")) return "Add an item to the list.";
            return `Run ${c}.`;
        }
        return "Work out a value.";
    }

    // ---------- expressions ----------
    evaluate(e: Expr, scope: Scope): Value {
        switch (e.type) {
            case "num":
            case "str":
            case "lit":
                return e.value;
            case "tpl": {
                let s = "";
                for (const p of e.parts) s += typeof p === "string" ? p : this.toStr(this.evaluate(p, scope));
                if (s.length > MAX_STRING) this.err("too-big", "That text is far too long.", "Use shorter text.");
                return s;
            }
            case "id": {
                const b = this.lookup(e.name, scope);
                if (!b.ready) this.err("out-of-scope", `"${e.name}" is used before it is ready.`, "Create the box on an earlier line.");
                return b.value;
            }
            case "array": {
                const out: Value[] = [];
                for (const it of e.items) {
                    if ("spread" in it) {
                        const v = this.evaluate(it.spread, scope);
                        if (Array.isArray(v)) out.push(...v);
                        else if (typeof v === "string") out.push(...v);
                        else this.err("wrong-use", "The three dots ... need a list in front of them.", "[...list, item] copies the list and adds an item.");
                    } else out.push(this.evaluate(it, scope));
                }
                return out;
            }
            case "object": {
                const o = newObject();
                for (const p of e.props) {
                    if ("spread" in p) {
                        const v = this.evaluate(p.spread, scope);
                        if (v && typeof v === "object" && !Array.isArray(v)) for (const k of Object.keys(v)) o[k] = v[k];
                    } else {
                        const k = typeof p.key === "string" ? p.key : this.toStr(this.evaluate(p.key, scope));
                        o[k] = this.evaluate(p.value, scope);
                    }
                }
                return o;
            }
            case "fn":
                return new UserFn(e, scope, e.name);
            case "unary": {
                if (e.op === "typeof") {
                    if (e.arg.type === "id" && !scope.find(e.arg.name)) return "undefined";
                    const v = this.evaluate(e.arg, scope);
                    return isFn(v) ? "function" : typeof v === "object" || v instanceof Namespace ? "object" : typeof v;
                }
                const v = this.evaluate(e.arg, scope);
                if (e.op === "!") {
                    if (isFn(v)) this.notCalled(v);
                    return !v;
                }
                const n = this.toNum(v);
                return e.op === "-" ? -n : n;
            }
            case "update": {
                const old = this.toNum(this.evaluate(e.target, scope));
                const nv = e.op === "++" ? old + 1 : old - 1;
                this.assign(e.target, nv, scope);
                return e.prefix ? nv : old;
            }
            case "binary": {
                const l = this.evaluate(e.left, scope);
                const r = this.evaluate(e.right, scope);
                this.line = e.line;
                return this.binop(e.op, l, r);
            }
            case "logical": {
                const l = this.evaluate(e.left, scope);
                if (e.op === "&&") return l ? this.evaluate(e.right, scope) : l;
                if (e.op === "||") return l ? l : this.evaluate(e.right, scope);
                return l !== null && l !== undefined ? l : this.evaluate(e.right, scope);
            }
            case "cond": {
                return this.test(e.test, scope) ? this.evaluate(e.yes, scope) : this.evaluate(e.no, scope);
            }
            case "assign": {
                if (e.op === "=") {
                    const v = this.evaluate(e.value, scope);
                    this.assign(e.target, v, scope);
                    return v;
                }
                const old = this.evaluate(e.target, scope);
                const rhs = this.evaluate(e.value, scope);
                this.line = e.line;
                const v = this.binop(e.op.slice(0, -1), old, rhs);
                this.assign(e.target, v, scope);
                return v;
            }
            case "member": {
                const o = this.evaluate(e.obj, scope);
                if (e.optional && (o === null || o === undefined)) return undefined;
                this.line = e.line;
                return this.getProp(o, e.prop, e.obj);
            }
            case "index": {
                const o = this.evaluate(e.obj, scope);
                if (e.optional && (o === null || o === undefined)) return undefined;
                const k = this.evaluate(e.index, scope);
                this.line = e.line;
                return this.getProp(o, k, e.obj);
            }
            case "call":
                return this.evalCall(e, scope);
        }
    }

    binop(op: string, a: Value, b: Value): Value {
        switch (op) {
            case "===":
                return a === b;
            case "!==":
                return a !== b;
            case "+": {
                const x = this.toPrim(a);
                const y = this.toPrim(b);
                const r = x + y;
                if (typeof r === "string" && r.length > MAX_STRING) this.err("too-big", "That text is far too long.", "Use shorter text.");
                return r;
            }
            case "-":
                return this.toNum(a) - this.toNum(b);
            case "*":
                return this.toNum(a) * this.toNum(b);
            case "/":
                return this.toNum(a) / this.toNum(b);
            case "%":
                return this.toNum(a) % this.toNum(b);
            case "**":
                return this.toNum(a) ** this.toNum(b);
            case "<":
            case ">":
            case "<=":
            case ">=": {
                const x = this.toPrim(a);
                const y = this.toPrim(b);
                if (op === "<") return x < y;
                if (op === ">") return x > y;
                if (op === "<=") return x <= y;
                return x >= y;
            }
        }
        return this.err("syntax", `Unknown operator ${op}`, "");
    }

    getProp(o: Value, key: Value, objExpr?: Expr): Value {
        const name = typeof key === "number" ? String(key) : key;
        if (o === null || o === undefined) {
            const what = objExpr ? this.describe(objExpr) : "this value";
            this.err("nothing-has-parts", `I cannot look inside ${what}, because it holds ${o === null ? "null" : "undefined"} (no value).`, `${what} is empty, so it has no parts such as .${typeof key === "string" ? key : "item"}. Common causes: a name that was never given a value, a list position that does not exist, or a function that forgot to return something.`);
        }
        if (typeof o === "string") {
            if (name === "length") return o.length;
            if (typeof key === "number") return o[key];
            if (typeof name === "string" && /^\d+$/.test(name)) return o[Number(name)];
            if (typeof name === "string" && Object.prototype.hasOwnProperty.call(STR_METHODS, name)) {
                const f = STR_METHODS[name];
                return new NativeFn(name, (a) => f(o, a, this.host));
            }
            return this.noPart("Text", name, STRING_PROPS);
        }
        if (Array.isArray(o)) {
            if (name === "length") return o.length;
            if (typeof key === "number") return o[key];
            if (typeof name === "string" && /^\d+$/.test(name)) return o[Number(name)];
            if (typeof name === "string" && Object.prototype.hasOwnProperty.call(ARR_METHODS, name)) {
                const f = ARR_METHODS[name];
                return new NativeFn(name, (a) => f(o, a, this.host));
            }
            return this.noPart("A list", name, ARRAY_PROPS);
        }
        if (typeof o === "number") {
            if (typeof name === "string" && Object.prototype.hasOwnProperty.call(NUM_METHODS, name)) {
                const f = NUM_METHODS[name];
                return new NativeFn(name, (a) => f(o, a, this.host));
            }
            return this.noPart("A number", name, NUMBER_PROPS);
        }
        if (typeof o === "boolean") {
            if (typeof name === "string" && Object.prototype.hasOwnProperty.call(BOOL_METHODS, name)) return new NativeFn(name, () => BOOL_METHODS[name](o));
            return this.noPart("A yes/no value", name, ["toString"]);
        }
        if (o instanceof Namespace) {
            if (typeof name === "string" && Object.prototype.hasOwnProperty.call(o.members, name)) return o.members[name];
            const near = didYouMean(String(name), Object.keys(o.members));
            return this.err("wrong-use", `${o.name} has nothing called "${String(name)}".${near ? ` Did you mean "${near}"?` : ""}`, `Spelling and capital letters matter. ${o.name} offers: ${Object.keys(o.members).join(", ")}.`);
        }
        if (o instanceof NativeFn) {
            if (o.props && typeof name === "string" && Object.prototype.hasOwnProperty.call(o.props, name)) return o.props[name];
            return undefined;
        }
        if (o instanceof UserFn) return name === "name" ? o.name : undefined;
        const k = String(name);
        if (Object.prototype.hasOwnProperty.call(o, k)) return o[k];
        const near = didYouMean(k, Object.keys(o));
        if (near) this.tips.add(`This object has no "${k}". Did you mean "${near}"? Reading a part that is not there gives undefined.`);
        return undefined;
    }

    noPart(what: string, name: unknown, options: string[]): never {
        const n = String(name);
        const near = didYouMean(n, options);
        return this.err("wrong-use", `${what} has no part called "${n}".${near ? ` Did you mean "${near}"?` : ""}`, "Spelling and capital letters matter: toUpperCase is not toUppercase, and length is not lenght.");
    }

    assign(target: Expr, v: Value, scope: Scope) {
        if (target.type === "id") {
            const b = scope.find(target.name);
            if (!b) {
                if (this.prog.declared.has(target.name)) this.err("out-of-scope", `I cannot find the box "${target.name}" here to put a value in it.`, "The box is created somewhere else, maybe inside another { } block or after this line. Create it before you use it.");
                this.err("unknown-name", `The box "${target.name}" does not exist yet.`, `Create a box first with let: let ${target.name} = ...; After that you can change it by writing just the name.`);
            }
            if (b.kind === "const" || b.kind === "fn") {
                this.err("const-change", `You cannot change "${target.name}" because it was made with ${b.kind === "fn" ? "function" : "const"}.`, `const means "this box never changes". If the value must change later, create it with let instead of const.`);
            }
            b.value = v;
            return;
        }
        if (target.type !== "member" && target.type !== "index") return this.err("wrong-use", "I can only put a value in a box or in a part of a list or object.", "Write a box name, list[0] or person.name on the left of =.");
        const obj = this.evaluate(target.obj, scope);
        const key = target.type === "member" ? target.prop : this.evaluate(target.index, scope);
        this.line = target.line;
        if (obj === null || obj === undefined) this.err("nothing-has-parts", `I cannot change a part of ${this.describe(target.obj)}, because it holds ${String(obj)}.`, "A box with no value has no parts to change.");
        if (typeof obj === "string") this.err("wrong-use", "Text cannot be changed in place.", "To change text, build a new text and put it in the box: name = name.toUpperCase();");
        if (Array.isArray(obj)) {
            if (key === "length") {
                if (typeof v !== "number" || v < 0 || v > MAX_INDEX) this.err("wrong-use", "A list length must be a number from 0 up.", "");
                obj.length = v;
                return;
            }
            const n = typeof key === "number" ? key : Number(key);
            if (!Number.isInteger(n) || n < 0 || n > MAX_INDEX) this.err("wrong-use", `A list position must be a whole number from 0 up, not ${String(key)}.`, "List positions are 0, 1, 2 ... counted from the start.");
            while (obj.length < n) obj.push(undefined);
            obj[n] = v;
            return;
        }
        if (obj instanceof UserFn || obj instanceof NativeFn || obj instanceof Namespace || typeof obj !== "object") return;
        obj[String(key)] = v;
    }

    evalCall(e: Extract<Expr, { type: "call" }>, scope: Scope): Value {
        let self: Value;
        let fnv: Value;
        const c = e.callee;
        if (c.type === "member" || c.type === "index") {
            self = this.evaluate(c.obj, scope);
            if (c.optional && (self === null || self === undefined)) return undefined;
            const k = c.type === "member" ? c.prop : this.evaluate(c.index, scope);
            this.line = c.line;
            fnv = this.getProp(self, k, c.obj);
        } else fnv = this.evaluate(c, scope);
        const args: Value[] = [];
        for (const a of e.args) {
            if ("spread" in a) {
                const v = this.evaluate(a.spread, scope);
                if (Array.isArray(v)) args.push(...v);
                else this.err("wrong-use", "The three dots ... need a list in front of them.", "");
            } else args.push(this.evaluate(a, scope));
        }
        this.line = e.line;
        if (!isFn(fnv)) this.notAFunction(fnv, c, self);
        return this.call(fnv, args);
    }

    notAFunction(v: Value, c: Expr, self: Value): never {
        const name = this.describe(c);
        if (v === undefined && (c.type === "member" || c.type === "index")) {
            const opts = typeof self === "string" ? STRING_PROPS : Array.isArray(self) ? ARRAY_PROPS : typeof self === "number" ? NUMBER_PROPS : self && typeof self === "object" ? Object.keys(self) : [];
            const near = c.type === "member" ? didYouMean(c.prop, opts) : null;
            this.err("not-a-function", `${name} is not a function${near ? `. Did you mean "${near}"?` : ""}`, `You put brackets () after ${name}, but there is nothing to run with that name. Check the spelling (capital letters matter) and that the name exists.`);
        }
        const kind = v === undefined ? "undefined (no value)" : v === null ? "null (no value)" : `${kindLabel(v)} (${boxText(v, 30)})`;
        this.err("not-a-function", `${name} is not a function. It is a ${kind}.`, `Brackets () after a name mean "run this function". ${name} holds a value instead, so remove the brackets to use the value.`);
    }

    call(f: Value, args: Value[]): Value {
        if (f instanceof NativeFn) {
            this.tick();
            try {
                return f.fn(args);
            } catch (e) {
                if (e instanceof ZeroError) throw e;
                if (e instanceof RangeError || e instanceof TypeError) this.err("wrong-use", `${f.name} could not work with what it was given: ${e.message}.`, "Check the values you pass in. A number may be out of range, or text may be missing.");
                throw e;
            }
        }
        if (!(f instanceof UserFn)) return this.err("not-a-function", "That is not a function.", "Only functions can be called with brackets.");
        this.tick();
        if (this.stack.length > MAX_DEPTH) this.err("too-deep", "A function kept calling itself (or another function) too many times, so I stopped it.", "A function that calls itself needs a way to stop, a case where it just returns an answer. Otherwise it goes on forever.");
        const fscope = new Scope(f.scope);
        const title = `${f.name || "function"}(${args.slice(0, 4).map((a) => boxText(a, 14)).join(", ")}${args.length > 4 ? ", …" : ""})`;
        const frame: CallFrame = { title: `Inside ${title}`, scope: fscope, cur: fscope };
        fscope.frame = frame;
        const callerLine = this.line;
        const n = f.node;
        n.params.forEach((p, i) => {
            let v = args[i];
            if (v === undefined && p.init) v = this.evaluate(p.init, fscope);
            this.declare(fscope, p.name, "param", v);
        });
        this.stack.push(frame);
        try {
            if (Array.isArray(n.body)) {
                const r = this.execBody(n.body, fscope);
                return r && r.k === "return" ? r.v : undefined;
            }
            this.step(n.body.line, "Work out the answer and hand it back.", fscope);
            return this.evaluate(n.body, fscope);
        } finally {
            this.stack.pop();
            this.line = callerLine;
        }
    }
}

export function run(src: string, options: RunOptions = {}): RunResult {
    const opts = { trace: false, maxTicks: 400_000, maxTrace: 1500, firstLine: 1, ...options };
    let prog: Program;
    try {
        prog = parse(src, opts.firstLine);
    } catch (e) {
        if (e instanceof ZeroError) return { ok: false, output: [], error: e, trace: [], truncated: false, tips: [], ticks: 0 };
        throw e;
    }
    const it = new Interp(prog, opts);
    try {
        it.execBody(prog.body, it.global);
    } catch (e) {
        let err: ZeroError;
        if (e instanceof ZeroError) err = e;
        else if (e instanceof RangeError) err = new ZeroError("too-deep", it.line, "The program used up too much memory or too many nested calls.", "Check for a function that calls itself without stopping.");
        else err = new ZeroError("wrong-use", it.line, `Something unexpected went wrong: ${(e as Error).message}`, "Check the line shown. If everything looks right, try writing it a different way.");
        if (opts.trace) it.trace.push({ line: err.line, note: err.message, frames: it.lastFrames, out: it.out.length, error: true });
        return { ok: false, output: it.out, error: err, trace: it.trace, truncated: it.truncated, tips: [...it.tips], ticks: it.ticks };
    }
    it.stack[0].cur = it.global;
    if (opts.trace && it.trace.length < opts.maxTrace) {
        it.trace.push({ line: it.trace.length ? it.trace[it.trace.length - 1].line : 1, note: "The program is finished.", frames: it.snapshot(), out: it.out.length });
    }
    return { ok: true, output: it.out, trace: it.trace, truncated: it.truncated, tips: [...it.tips], ticks: it.ticks };
}

export { showArgs };
