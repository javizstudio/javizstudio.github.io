// A small TypeScript type stripper for the subset this lab teaches. It does NOT check types.
// It only removes what TypeScript would remove, and keeps everything else (even spaces and line numbers).
//
// Handled: type annotations on parameters, variables, properties and return values; optional "?" and "!";
// interface and type declarations; "as" and "satisfies" casts; non-null "!"; generics on calls, functions,
// classes and arrow functions; "implements"; class member modifiers (public, private, protected, readonly,
// override, declare, abstract class); "import type"; "declare" statements.
// Not handled (clear error): enums, namespaces, decorators, parameter properties, <T>x casts, overloads.

import { NON_ENDER, StripError, lineOf, tokenize, type Tok } from "./tokens";

export { StripError };

const CONTROL = new Set(["if", "for", "while", "switch", "with", "return", "typeof", "void", "delete", "new", "in", "of", "await", "yield", "case", "else", "do", "throw", "super", "catch", "function", "import"]);
const NOT_A_TYPE = new Set(["if", "else", "for", "while", "do", "return", "function", "class", "let", "var", "switch", "case", "try", "throw", "import", "export", "break", "continue", "delete"]);
const DELETE_MODS = new Set(["public", "private", "protected", "readonly", "override", "declare", "abstract"]);
const KEEP_MODS = new Set(["static", "async", "get", "set"]);
const PARAM_MODS = new Set(["public", "private", "protected", "readonly", "override"]);

type Edit = { s: number; e: number; text?: string };

class Stripper {
    toks: Tok[];
    match: Int32Array;
    dead: Uint8Array;
    edits: Edit[] = [];
    classBodies = new Set<number>();
    declHeads = new Set<number>();

    constructor(public src: string) {
        this.toks = tokenize(src);
        this.dead = new Uint8Array(this.toks.length);
        this.match = new Int32Array(this.toks.length).fill(-1);
        const stack: number[] = [];
        this.toks.forEach((t, i) => {
            if (t.k !== "p") return;
            if (t.v === "(" || t.v === "[" || t.v === "{") stack.push(i);
            else if (t.v === ")" || t.v === "]" || t.v === "}") {
                const o = stack.pop();
                const want = t.v === ")" ? "(" : t.v === "]" ? "[" : "{";
                if (o === undefined || this.toks[o].v !== want) this.fail(i, `Unexpected "${t.v}"`);
                else {
                    this.match[o] = i;
                    this.match[i] = o;
                }
            }
        });
        if (stack.length) this.fail(stack[stack.length - 1], `This "${this.toks[stack[stack.length - 1]].v}" is never closed`);
    }

    fail(i: number, msg: string): never {
        const at = this.toks[Math.min(i, this.toks.length - 1)]?.s ?? 0;
        throw new StripError(msg, lineOf(this.src, at));
    }

    isP(i: number, v: string) {
        const t = this.toks[i];
        return !!t && t.k === "p" && t.v === v;
    }
    isId(i: number, v?: string) {
        const t = this.toks[i];
        return !!t && t.k === "id" && (v === undefined || t.v === v);
    }
    prevLive(i: number) {
        let j = i - 1;
        while (j >= 0 && this.dead[j]) j--;
        return j;
    }

    /** Can the token before an operator end an expression? */
    isEnder(j: number, allowBrace: boolean) {
        const t = this.toks[j];
        if (!t) return false;
        if (t.k === "num" || t.k === "str" || t.k === "tpl" || t.k === "re") return true;
        if (t.k === "id") return !NON_ENDER.has(t.v);
        return t.v === ")" || t.v === "]" || (allowBrace && t.v === "}");
    }

    /** Delete tokens [from, to) and keep any line breaks inside them */
    del(from: number, to: number, charStart?: number) {
        if (to <= from) return;
        this.edits.push({ s: charStart ?? this.toks[from].s, e: this.toks[to - 1].e });
        for (let k = from; k < to; k++) this.dead[k] = 1;
    }
    skipDead(from: number, to: number) {
        for (let k = from; k < to; k++) this.dead[k] = 1;
    }

    // ---------- types ----------
    skipType(i: number): number {
        if (this.isP(i, "|") || this.isP(i, "&")) i++;
        for (;;) {
            i = this.typeOperand(i);
            if (i < 0) return -1;
            if (this.isP(i, "|") || this.isP(i, "&")) {
                i++;
                continue;
            }
            return i;
        }
    }

    postfix(i: number) {
        while (this.isP(i, "[") && !this.toks[i].nl) i = this.match[i] + 1;
        return i;
    }

    typeOperand(i: number): number {
        const t = this.toks[i];
        if (!t) return -1;
        if (t.k === "id" && ["keyof", "typeof", "readonly", "unique", "infer", "asserts"].includes(t.v)) {
            const nx = this.toks[i + 1];
            if (nx && (nx.k === "id" || nx.v === "(" || nx.v === "[" || nx.v === "{") && !nx.nl) return this.typeOperand(i + 1);
        }
        if (t.k === "p" && t.v === "-" && this.toks[i + 1]?.k === "num") return this.postfix(i + 2);
        if (t.k === "id" && t.v === "new" && (this.isP(i + 1, "(") || this.isP(i + 1, "<"))) return this.functionType(i + 1);
        if (t.k === "p" && t.v === "(") {
            const m = this.match[i];
            if (this.isP(m + 1, "=>")) return this.skipType(m + 2);
            const inner = this.skipType(i + 1);
            if (inner !== m) return -1;
            return this.postfix(m + 1);
        }
        if (t.k === "p" && t.v === "<") return this.functionType(i);
        if (t.k === "p" && (t.v === "{" || t.v === "[")) return this.postfix(this.match[i] + 1);
        if (t.k === "str" || t.k === "num" || t.k === "tpl") return this.postfix(i + 1);
        if (t.k === "id") {
            if (NOT_A_TYPE.has(t.v)) return -1;
            if (this.isId(i + 1, "is") && !this.toks[i + 1].nl && this.toks[i + 2]) return this.skipType(i + 2);
            let j = i + 1;
            while (this.isP(j, ".") && this.isId(j + 1) && !this.toks[j].nl) j += 2;
            if (this.isP(j, "<") && !this.toks[j].nl) {
                const e = this.skipTypeArgs(j);
                if (e < 0) return -1;
                j = e;
            }
            return this.postfix(j);
        }
        return -1;
    }

    functionType(i: number): number {
        if (this.isP(i, "<")) {
            i = this.skipTypeArgs(i);
            if (i < 0) return -1;
        }
        if (!this.isP(i, "(")) return -1;
        const m = this.match[i];
        if (!this.isP(m + 1, "=>")) return -1;
        return this.skipType(m + 2);
    }

    /** At "<": skips <A, B extends C = D> and returns the index after ">" (or -1). Works for arguments and parameters. */
    skipTypeArgs(i: number): number {
        i++;
        for (;;) {
            if (this.isP(i, ">")) return i + 1;
            if ((this.isId(i, "const") || this.isId(i, "in") || this.isId(i, "out")) && this.isId(i + 1)) i++;
            let j = this.skipType(i);
            if (j < 0) return -1;
            if (this.isId(j, "extends")) {
                j = this.skipType(j + 1);
                if (j < 0) return -1;
            }
            if (this.isP(j, "=")) {
                j = this.skipType(j + 1);
                if (j < 0) return -1;
            }
            if (this.isP(j, ",")) {
                i = j + 1;
                continue;
            }
            return this.isP(j, ">") ? j + 1 : -1;
        }
    }

    mustType(i: number): number {
        const e = this.skipType(i);
        if (e < 0) this.fail(i, "I could not read this type. Try a simpler type.");
        return e;
    }

    // ---------- parameters ----------
    paramList(open: number, isConstructor: boolean) {
        const close = this.match[open];
        let j = open + 1;
        while (j < close) {
            while (this.toks[j] && this.toks[j].k === "id" && PARAM_MODS.has(this.toks[j].v) && (this.isId(j + 1) || this.isP(j + 1, "{") || this.isP(j + 1, "["))) {
                if (isConstructor) this.fail(j, `"${this.toks[j].v}" in constructor parameters is not supported here. Declare the field in the class and set it in the constructor.`);
                this.del(j, j + 1);
                j++;
            }
            if (this.isP(j, "...")) j++;
            if (this.isId(j, "this") && this.isP(j + 1, ":")) {
                const e = this.mustType(j + 2);
                const stop = this.isP(e, ",") ? e + 1 : e;
                this.del(j, stop);
                j = stop;
                continue;
            }
            if (this.isId(j)) j++;
            else if (this.isP(j, "{") || this.isP(j, "[")) j = this.match[j] + 1;
            else break;
            if (this.isP(j, "?") && (this.isP(j + 1, ":") || this.isP(j + 1, ",") || j + 1 === close || this.isP(j + 1, "="))) {
                this.del(j, j + 1);
                j++;
            }
            if (this.isP(j, ":")) {
                const e = this.mustType(j + 1);
                this.del(j, e);
                j = e;
            }
            if (this.isP(j, "=")) {
                j++;
                while (j < close && !this.isP(j, ",")) {
                    const t = this.toks[j];
                    if (t.k === "p" && (t.v === "(" || t.v === "[" || t.v === "{")) j = this.match[j] + 1;
                    else if (t.k === "p" && t.v === "<" && this.isId(j - 1)) {
                        const e = this.skipTypeArgs(j);
                        j = e > 0 ? e : j + 1;
                    } else j++;
                }
            }
            if (this.isP(j, ",")) j++;
            else break;
        }
    }

    // ---------- class members ----------
    /** At the start of a class member: remove modifiers and the type of a property. Returns the index to continue at, or null. */
    memberHead(i: number): number | null {
        let j = i;
        const mods: number[] = [];
        for (;;) {
            const t = this.toks[j];
            if (!t || t.k !== "id" || !(DELETE_MODS.has(t.v) || KEEP_MODS.has(t.v))) break;
            const nx = this.toks[j + 1];
            if (!nx) break;
            const isName = nx.k === "p" && ["(", "=", ";", ":", "?", "!", "}", "<", ","].includes(nx.v);
            if (isName) break;
            if (nx.nl && !(nx.k === "id" || nx.k === "str" || nx.k === "num" || nx.v === "[")) break;
            if (DELETE_MODS.has(t.v)) mods.push(j);
            j++;
        }
        if (this.isP(j, "*")) j++;
        const t = this.toks[j];
        if (!t) return null;
        let afterName: number;
        if (t.k === "id" || t.k === "str" || t.k === "num") afterName = j + 1;
        else if (t.k === "p" && t.v === "[") afterName = this.match[j] + 1;
        else return null;
        const nx = this.toks[afterName];
        if (!nx) return null;
        const okNext = (nx.k === "p" && ["(", "<", "=", ";", ":", "?", "!", "}"].includes(nx.v)) || nx.nl;
        if (!okNext) return null;
        if (mods.some((m) => this.toks[m].v === "declare")) {
            let e = afterName;
            if (this.isP(e, "?") || this.isP(e, "!")) e++;
            if (this.isP(e, ":")) e = this.mustType(e + 1);
            if (this.isP(e, ";")) e++;
            this.del(mods[0], e);
            return e;
        }
        for (const m of mods) this.del(m, m + 1);
        let k = afterName;
        if ((this.isP(k, "?") || this.isP(k, "!")) && !this.isP(k + 1, "(")) {
            this.del(k, k + 1);
            k++;
        } else if (this.isP(k, "?") && this.isP(k + 1, "(")) {
            this.fail(k, "Optional methods are only for interfaces");
        }
        if (this.isP(k, ":")) {
            const e = this.mustType(k + 1);
            this.del(k, e);
            k = e;
        }
        return k;
    }

    // ---------- the main pass ----------
    run(): string {
        const { toks } = this;
        const ctx: Array<"class" | "other"> = [];
        for (let i = 0; i < toks.length; i++) {
            if (this.dead[i]) continue;
            const t = toks[i];
            const top = ctx[ctx.length - 1];

            if (top === "class") {
                const pl = this.prevLive(i);
                const p = toks[pl];
                const start = pl >= 0 && ((this.classBodies.has(pl) && p.v === "{") || (p.k === "p" && (p.v === ";" || p.v === "}")) || (t.nl && (p.k !== "p" || [")", "]", "}", ";", ">"].includes(p.v))));
                if (start) {
                    const r = this.memberHead(i);
                    if (r !== null) {
                        i = r - 1;
                        continue;
                    }
                }
            }

            if (this.declHeads.has(i)) this.declHead(i);

            if (t.k === "tpl") {
                for (const [a, b] of t.parts ?? []) {
                    const inner = this.src.slice(a, b);
                    const out = new Stripper(inner).run();
                    if (out !== inner) this.edits.push({ s: a, e: b, text: out });
                }
                continue;
            }
            if (t.k === "p") {
                if (t.v === "(") {
                    this.openParen(i);
                    ctx.push("other");
                } else if (t.v === "{") ctx.push(this.classBodies.has(i) ? "class" : "other");
                else if (t.v === "[") ctx.push("other");
                else if (t.v === ")" || t.v === "]" || t.v === "}") ctx.pop();
                else if (t.v === "!") {
                    const pl = this.prevLive(i);
                    if (pl >= 0 && !t.nl && this.isEnder(pl, false) && !this.isP(i + 1, "=")) this.del(i, i + 1);
                } else if (t.v === "<") this.openAngle(i);
                continue;
            }
            if (t.k !== "id") continue;
            const prevDot = i > 0 && this.isP(i - 1, ".") || i > 0 && this.isP(i - 1, "?.");
            if (prevDot) continue;
            switch (t.v) {
                case "as":
                case "satisfies": {
                    const pl = this.prevLive(i);
                    if (!t.nl && pl >= 0 && this.isEnder(pl, true)) {
                        const e = this.mustType(i + 1);
                        this.del(i, e, toks[i - 1].e);
                    }
                    break;
                }
                case "interface":
                    if (this.stmtStart(i) && this.isId(i + 1) && !toks[i + 1].nl && (this.isP(i + 2, "{") || this.isP(i + 2, "<") || this.isId(i + 2, "extends"))) {
                        let j = i + 2;
                        while (j < toks.length && !this.isP(j, "{")) {
                            if (this.isP(j, "<")) {
                                const e = this.skipTypeArgs(j);
                                j = e > 0 ? e : j + 1;
                            } else j++;
                        }
                        this.delStatement(i, this.match[j] + 1);
                    }
                    break;
                case "type":
                    if (this.stmtStart(i) && this.isId(i + 1) && !toks[i + 1].nl && (this.isP(i + 2, "=") || this.isP(i + 2, "<"))) {
                        let j = i + 2;
                        if (this.isP(j, "<")) j = this.skipTypeArgs(j);
                        if (j < 0 || !this.isP(j, "=")) this.fail(i, "I could not read this type alias");
                        let e = this.mustType(j + 1);
                        if (this.isP(e, ";")) e++;
                        this.delStatement(i, e);
                    }
                    break;
                case "declare":
                    if (this.stmtStart(i) && this.isId(i + 1)) this.declareStatement(i);
                    break;
                case "enum":
                    if (this.isId(i + 1) && this.isP(i + 2, "{")) this.fail(i, "enum is not supported in this lab. Use a const object instead.");
                    break;
                case "namespace":
                case "module":
                    if (this.isId(i + 1) && this.isP(i + 2, "{")) this.fail(i, `${t.v} is not supported in this lab.`);
                    break;
                case "abstract":
                    if (this.isId(i + 1, "class")) this.del(i, i + 1);
                    break;
                case "class":
                    this.classHeader(i);
                    break;
                case "const":
                case "let":
                case "var":
                    this.declarationList(i);
                    break;
                case "import":
                    this.importStatement(i);
                    break;
                case "export":
                    if (this.isP(i + 1, "{") || this.isP(i + 1, "*")) {
                        let j = i + 1;
                        if (this.isP(j, "{")) j = this.match[j] + 1;
                        else j += 2 + (this.isId(j + 1, "as") ? 2 : 0);
                        if (this.isId(j, "from")) j += 2;
                        this.skipDead(i, j);
                    } else if (this.isId(i + 1, "type") && (this.isP(i + 2, "{") || this.isP(i + 2, "*"))) {
                        let j = i + 2;
                        if (this.isP(j, "{")) j = this.match[j] + 1;
                        else j++;
                        if (this.isId(j, "from")) j += 2;
                        if (this.isP(j, ";")) j++;
                        this.del(i, j);
                    }
                    break;
            }
        }
        return this.apply();
    }

    stmtStart(i: number) {
        const pl = this.prevLive(i);
        if (pl < 0 || this.toks[i].nl) return true;
        const p = this.toks[pl];
        if (p.k === "p") return p.v === ";" || p.v === "}" || p.v === "{";
        return p.k === "id" && (p.v === "export" || p.v === "declare");
    }

    delStatement(i: number, end: number) {
        const pl = this.prevLive(i);
        let from = i;
        while (pl >= 0 && from > 0 && (this.isId(from - 1, "export") || this.isId(from - 1, "declare")) && !this.dead[from - 1]) from--;
        this.del(from, end);
    }

    declareStatement(i: number) {
        const { toks } = this;
        const kind = toks[i + 1].v;
        let j = i + 1;
        if (["class", "namespace", "module", "global", "interface", "enum", "abstract"].includes(kind)) {
            while (j < toks.length && !this.isP(j, "{")) j++;
            this.delStatement(i, this.match[j] + 1);
            return;
        }
        for (;;) {
            const t = toks[j];
            if (!t) break;
            if (t.k === "p" && (t.v === "(" || t.v === "[" || t.v === "{")) j = this.match[j] + 1;
            else if (this.isP(j, ";")) {
                j++;
                break;
            } else if (j > i + 1 && t.nl) break;
            else j++;
        }
        this.delStatement(i, j);
    }

    importStatement(i: number) {
        const { toks } = this;
        if (this.isP(i + 1, "(") || this.isP(i + 1, ".")) return;
        let j = i + 1;
        const isType = this.isId(j, "type") && !this.isId(j + 1, "from") && !this.isP(j + 1, ",");
        while (j < toks.length && toks[j].k !== "str") j++;
        j++;
        if (isType && this.isP(j, ";")) j++;
        if (isType) this.del(i, j);
        else this.skipDead(i, j);
    }

    classHeader(i: number) {
        let j = i + 1;
        if (this.isId(j) && !this.isId(j, "extends") && !this.isId(j, "implements")) j++;
        if (this.isP(j, "<")) {
            const e = this.skipTypeArgs(j);
            if (e < 0) this.fail(j, "I could not read these class type parameters");
            this.del(j, e);
            j = e;
        }
        if (this.isId(j, "extends")) {
            j++;
            while (j < this.toks.length && !this.isP(j, "{") && !this.isId(j, "implements")) {
                const t = this.toks[j];
                if (t.k === "p" && (t.v === "(" || t.v === "[")) j = this.match[j] + 1;
                else if (t.v === "<" && this.isId(j - 1)) {
                    const e = this.skipTypeArgs(j);
                    if (e < 0) this.fail(j, "I could not read these type arguments");
                    this.del(j, e);
                    j = e;
                } else j++;
            }
        }
        if (this.isId(j, "implements")) {
            const s = j;
            while (j < this.toks.length && !this.isP(j, "{")) j++;
            this.del(s, j);
        }
        if (this.isP(j, "{")) this.classBodies.add(j);
    }

    declarationList(i: number) {
        const { toks } = this;
        if (i > 0 && this.isP(i - 1, ".")) return;
        const first = toks[i + 1];
        if (!first || !(first.k === "id" || first.v === "{" || first.v === "[")) return;
        this.declHeads.add(i + 1);
        let j = i + 1;
        while (j < toks.length) {
            const t = toks[j];
            if (t.k === "p" && (t.v === "(" || t.v === "[" || t.v === "{")) {
                j = this.match[j] + 1;
                continue;
            }
            if (t.k === "p" && (t.v === ")" || t.v === "]" || t.v === "}" || t.v === ";")) break;
            if (t.k === "id" && (t.v === "of" || t.v === "in") && j > i + 1) break;
            if (j > i + 1 && t.nl) {
                const p = toks[j - 1];
                const prevEnds = p.k !== "p" ? !NON_ENDER.has(p.v) : [")", "]", "}", ">"].includes(p.v);
                if (prevEnds && t.k === "id" && !["in", "of", "instanceof", "as", "satisfies"].includes(t.v)) break;
            }
            if (t.k === "p" && t.v === ",") this.declHeads.add(j + 1);
            j++;
        }
    }

    declHead(i: number) {
        let j = i;
        if (this.isId(j)) j++;
        else if (this.isP(j, "{") || this.isP(j, "[")) j = this.match[j] + 1;
        else return;
        if (this.isP(j, "!") && this.isP(j + 1, ":")) {
            this.del(j, j + 1);
            j++;
        }
        if (this.isP(j, ":")) {
            const e = this.mustType(j + 1);
            this.del(j, e);
        }
    }

    openAngle(i: number) {
        const pl = this.prevLive(i);
        const t = this.toks[i];
        if (t.nl) return;
        if (pl >= 0 && this.toks[pl].k === "id" && !NON_ENDER.has(this.toks[pl].v)) {
            const e = this.skipTypeArgs(i);
            if (e > 0 && this.isP(e, "(")) this.del(i, e);
            return;
        }
        // generic arrow function: <T,>(x: T) => x
        if (pl < 0 || !this.isEnder(pl, true)) {
            if (this.isId(i + 1) && (this.isP(i + 2, ",") || this.isId(i + 2, "extends") || this.isP(i + 2, ">"))) {
                const e = this.skipTypeArgs(i);
                if (e > 0 && this.isP(e, "(") && (this.isP(this.match[e] + 1, "=>") || this.isP(this.match[e] + 1, ":"))) this.del(i, e);
            }
        }
    }

    openParen(i: number) {
        const m = this.match[i];
        const after = m + 1;
        const pl = this.prevLive(i);
        let retEnd = -1;
        let isParams = false;
        let isCtor = false;
        if (this.isP(after, "=>")) isParams = true;
        else if (this.isP(after, ":")) {
            const e = this.skipType(after + 1);
            if (e >= 0 && this.isP(e, "=>")) {
                isParams = true;
                retEnd = e;
            }
        }
        if (!isParams && pl >= 0) {
            const p = this.toks[pl];
            const bodyAfter = () => {
                if (this.isP(after, "{")) return after;
                if (this.isP(after, ":")) {
                    const e = this.skipType(after + 1);
                    if (e >= 0 && this.isP(e, "{")) {
                        retEnd = e;
                        return e;
                    }
                }
                return -1;
            };
            if (p.k === "id" && p.v === "function") isParams = true;
            else if (p.k === "p" && p.v === "*" && this.isId(this.prevLive(pl), "function")) isParams = true;
            else if (p.k === "id" && p.v === "catch") {
                isParams = true;
            } else if (p.k === "id" && !CONTROL.has(p.v) && !this.isP(pl - 1, ".") && bodyAfter() >= 0) {
                isParams = true;
                isCtor = p.v === "constructor";
            } else if (p.k === "id" && !CONTROL.has(p.v) && this.isId(this.prevLive(pl), "function")) isParams = true;
            else if ((p.k === "str" || (p.k === "p" && p.v === "]")) && bodyAfter() >= 0) isParams = true;
        }
        if (!isParams) return;
        this.paramList(i, isCtor);
        if (this.isP(after, ":")) {
            if (retEnd < 0) {
                const e = this.skipType(after + 1);
                if (e >= 0) retEnd = e;
            }
            if (retEnd >= 0) this.del(after, retEnd);
        }
    }

    apply(): string {
        const list = [...this.edits].sort((a, b) => a.s - b.s || a.e - b.e);
        const merged: Edit[] = [];
        for (const ed of list) {
            const last = merged[merged.length - 1];
            if (last && ed.s < last.e && last.text === undefined && ed.text === undefined) last.e = Math.max(last.e, ed.e);
            else if (last && ed.s < last.e) continue;
            else merged.push({ ...ed });
        }
        let out = "";
        let pos = 0;
        for (const ed of merged) {
            out += this.src.slice(pos, ed.s);
            out += ed.text !== undefined ? ed.text : this.src.slice(ed.s, ed.e).replace(/[^\n]/g, "");
            pos = ed.e;
        }
        return out + this.src.slice(pos);
    }
}

/** Remove TypeScript-only syntax and return plain JavaScript. Line numbers stay the same. */
export function stripTypes(src: string): string {
    return new Stripper(src).run();
}

/**
 * Put a counter call at the start of every loop body, so a loop that never ends stops with a message
 * instead of freezing the page. Loops without { } around the body are refused (except for...of and for...in).
 */
export function guardLoops(js: string, call = "__tick();"): string {
    const toks = tokenize(js);
    const match = new Int32Array(toks.length).fill(-1);
    const stack: number[] = [];
    toks.forEach((t, i) => {
        if (t.k !== "p") return;
        if (t.v === "(" || t.v === "[" || t.v === "{") stack.push(i);
        else if (t.v === ")" || t.v === "]" || t.v === "}") {
            const o = stack.pop();
            if (o !== undefined) {
                match[o] = i;
                match[i] = o;
            }
        }
    });
    const inserts: number[] = [];
    const fail = (i: number, msg: string): never => {
        throw new StripError(msg, lineOf(js, toks[i].s));
    };
    for (let i = 0; i < toks.length; i++) {
        const t = toks[i];
        if (t.k !== "id" || (i > 0 && toks[i - 1].v === ".")) continue;
        if (t.v === "do" && toks[i + 1]?.v === "{") inserts.push(toks[i + 1].e);
        else if (t.v === "while" || t.v === "for") {
            let h = i + 1;
            if (t.v === "for" && toks[h]?.v === "await") h++;
            if (toks[h]?.v !== "(") continue;
            const close = match[h];
            const after = toks[close + 1];
            if (after?.v === "{") {
                inserts.push(after.e);
                continue;
            }
            if (t.v === "while" && after?.v === ";") continue;
            let ofIn = false;
            let semis = 0;
            for (let j = h + 1; j < close; j++) {
                const x = toks[j];
                if (x.k === "p" && (x.v === "(" || x.v === "[" || x.v === "{")) j = match[j];
                else if (x.k === "id" && (x.v === "of" || x.v === "in")) ofIn = true;
                else if (x.k === "p" && x.v === ";") semis++;
            }
            if (t.v === "for" && ofIn && semis === 0) continue;
            fail(i, `Put { } around the body of this ${t.v} loop.`);
        }
    }
    let out = "";
    let pos = 0;
    for (const at of inserts.sort((a, b) => a - b)) {
        out += js.slice(pos, at) + " " + call;
        pos = at;
    }
    return out + js.slice(pos);
}
