// The Terraform engine of the lab: plan, apply, refresh, variables and outputs (no React here).
// A plan walks the configuration lazily: asking for aws_s3_bucket.logs.id plans the bucket first, so the order in which blocks
// finish IS the dependency order. Apply then runs the same walk against the real (fake) cloud.
import { parseExprSrc, parseHcl, refsOf, type Expr } from "./hcl";
import { EvalError, TfSet, cmp, UNKNOWN, deepEqual, evalExpr, hasUnknown, isPlainObject, plain, q, sortedKeys, typeName, type Ctx } from "./eval";
import { ProviderError, changedKeys, cloneVal, dataDef, providerErrorText, resDef, type AttrDef, type Attrs, type DataDef, type Kind, type ResDef } from "./providers";
import type { Config, Diag, ModCall, ResBlock, VarDef } from "./config";
import type { Inst, OutVal, TfHost, TfState } from "./host";

// ---------------------------------------------------------------- module tree and addresses

export type ModInst = { addr: string; cfg: Config; parent: ModInst | null; call: ModCall | null; children: Map<string, ModInst> };

export function buildTree(cfg: Config, parent: ModInst | null = null, call: ModCall | null = null): ModInst {
    const addr = call ? (parent!.addr ? `${parent!.addr}.module.${call.name}` : `module.${call.name}`) : "";
    const mi: ModInst = { addr, cfg, parent, call, children: new Map() };
    for (const m of cfg.modules) if (cfg.children[m.name]) mi.children.set(m.name, buildTree(cfg.children[m.name], mi, m));
    return mi;
}

export const keySuffix = (k: string | number | null) => (k === null ? "" : typeof k === "number" ? `[${k}]` : `[${JSON.stringify(k)}]`);
export const blockAddrOf = (mod: string, kind: "resource" | "data", type: string, name: string) => `${mod ? mod + "." : ""}${kind === "data" ? "data." : ""}${type}.${name}`;

export class PlanFailure extends Error {
    constructor(public diags: Diag[]) {
        super(diags[0]?.summary ?? "failed");
    }
}

export const evalDiag = (e: EvalError, file?: string): Diag => ({ severity: "Error", summary: e.summary, detail: e.detail || undefined, file: e.file ?? file, line: e.line || undefined, extra: e.extra });

// ---------------------------------------------------------------- types of plan results

export type Action = "create" | "update" | "replace" | "delete" | "noop";
export type Scope = { count?: number; each?: { key: string; value: unknown } };
export type Change = {
    addr: string;
    blockAddr: string;
    mod: string;
    type: string;
    name: string;
    key: string | number | null;
    action: Action;
    cbd: boolean;
    requested: boolean;
    before: Attrs | null;
    after: Attrs | null;
    forces: string[];
    reason?: string;
    sensitive: string[];
    scope: Scope;
    deps: string[];
};
export type Drift = { addr: string; type: string; name: string; kind: "changed" | "deleted"; before: Attrs; after: Attrs | null };
export type OutChange = { name: string; before: OutVal | null; after: OutVal | null };
export type DataRead = { addr: string; id: string };
export type PlanResult = {
    changes: Change[];
    order: string[];
    blockDeps: Map<string, string[]>;
    drift: Drift[];
    outputs: OutChange[];
    dataReads: DataRead[];
    refreshLines: string[];
    prior: TfState;
    vars: Record<string, unknown>;
    mode: "normal" | "destroy" | "refresh-only";
    counts: { add: number; change: number; destroy: number };
    warnings: Diag[];
};
export type PlanOpts = { destroy?: boolean; refreshOnly?: boolean; refresh?: boolean; replace?: string[]; vars: Record<string, unknown> };

export const cloneState = (s: TfState): TfState => ({ serial: s.serial, lineage: s.lineage, instances: s.instances.map((i) => ({ ...i, attrs: cloneVal(i.attrs), deps: [...i.deps] })), outputs: Object.fromEntries(Object.entries(s.outputs).map(([k, v]) => [k, { value: cloneVal(v.value), sensitive: v.sensitive }])) });

// ---------------------------------------------------------------- variables

function typeText(t: Expr | undefined): string {
    if (!t) return "any";
    if (t.k === "id") return t.name;
    if (t.k === "call") return t.name;
    return "any";
}

const KIND_TEXT: Record<string, string> = { string: "a string", number: "a number", bool: "a bool", list: "a list", set: "a set", map: "a map", object: "an object" };

/** Convert a value to a variable's declared type, or say why it does not fit. */
export function convertVar(def: VarDef, v: unknown): { ok: true; value: unknown } | { ok: false; why: string } {
    const t = typeText(def.type);
    if (v === null || v === UNKNOWN) return { ok: true, value: v };
    const no = (): { ok: false; why: string } => ({ ok: false, why: `${KIND_TEXT[t] ?? t} is required.` });
    switch (t) {
        case "string":
            if (typeof v === "string") return { ok: true, value: v };
            if (typeof v === "number" || typeof v === "boolean") return { ok: true, value: String(v) };
            return no();
        case "number":
            if (typeof v === "number") return { ok: true, value: v };
            if (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v))) return { ok: true, value: Number(v) };
            return no();
        case "bool":
            if (typeof v === "boolean") return { ok: true, value: v };
            if (v === "true" || v === "false") return { ok: true, value: v === "true" };
            return no();
        case "list":
            return Array.isArray(v) ? { ok: true, value: v } : v instanceof TfSet ? { ok: true, value: v.items } : no();
        case "set":
            return Array.isArray(v) || v instanceof TfSet ? { ok: true, value: new TfSet(Array.isArray(v) ? v : v.items) } : no();
        case "map":
        case "object":
            return isPlainObject(v) ? { ok: true, value: v } : no();
        default:
            return { ok: true, value: v };
    }
}

export type VarSource = { cli: { name: string; raw: string }[]; files: string[] };

/** Find a value for every root variable: tfvars files, then -var-file and -var in the order given. Missing ones are listed. */
export function resolveRootVars(host: TfHost, root: Config, src: VarSource): { vars: Record<string, unknown>; missing: string[]; diags: Diag[]; warnings: Diag[] } {
    const diags: Diag[] = [];
    const warnings: Diag[] = [];
    const given: Record<string, { value: unknown; from: string; file?: string; line?: number }> = {};
    const fileNames = ["terraform.tfvars", ...Object.keys(host.files).filter((f) => f.endsWith(".auto.tfvars")).sort(), ...src.files];
    for (const f of fileNames) {
        const text = host.files[f];
        if (text === undefined) {
            if (src.files.includes(f)) diags.push({ severity: "Error", summary: "Failed to read variables file", detail: `Given variables file ${f} does not exist.` });
            continue;
        }
        let body;
        try {
            body = parseHcl(text, f);
        } catch (e) {
            const err = e as { summary?: string; detail?: string; line?: number };
            diags.push({ severity: "Error", summary: err.summary ?? "Invalid variables file", detail: err.detail, file: f, line: err.line });
            continue;
        }
        for (const a of body.attrs) {
            try {
                const value = evalExpr(a.expr, { scope: {}, ref: () => { throw new EvalError("Variables not allowed", "Variables may not be used here.", a.expr.line); }, readFile: () => undefined });
                if (!root.vars.some((v) => v.name === a.name)) {
                    warnings.push({ severity: "Warning", summary: "Value for undeclared variable", detail: `The root module does not declare a variable named ${q(a.name)} but a value was found in file ${q(f)}. If you meant to use this value, add a "variable" block to the configuration.\n\nTo silence these warnings, use Terraform's -var-file option or remove the unused assignment.` });
                    continue;
                }
                given[a.name] = { value, from: f, file: f, line: a.line };
            } catch (e) {
                if (e instanceof EvalError) diags.push({ severity: "Error", summary: e.summary, detail: e.detail, file: f, line: e.line });
                else throw e;
            }
        }
    }
    for (const c of src.cli) {
        const def = root.vars.find((v) => v.name === c.name);
        if (!def) {
            diags.push({ severity: "Error", summary: "Value for undeclared variable", detail: `A variable named ${q(c.name)} was assigned on the command line, but the root module does not declare a variable of that name. To use this value, add a "variable" block to the configuration.` });
            continue;
        }
        const t = typeText(def.type);
        let value: unknown = c.raw;
        if (["list", "set", "map", "object", "any"].includes(t) && def.type) {
            try {
                value = evalExpr(parseExprSrc(c.raw, "<command line>", 1), { scope: {}, ref: () => { throw new EvalError("Variables not allowed", "Variables may not be used here.", 1); }, readFile: () => undefined });
            } catch {
                diags.push({ severity: "Error", summary: "Invalid value for input variable", detail: `The given value is not valid HCL for var.${c.name}. Quote strings, and use [..] for lists and {..} for maps.` });
                continue;
            }
        }
        given[c.name] = { value, from: "-var" };
    }
    const vars: Record<string, unknown> = {};
    const missing: string[] = [];
    for (const def of root.vars) {
        let raw: unknown;
        let from = "default";
        if (def.name in given) {
            raw = given[def.name].value;
            from = given[def.name].from;
        } else if (def.hasDefault) raw = evalExpr(def.def!, { scope: {}, ref: () => null, readFile: () => undefined });
        else {
            missing.push(def.name);
            continue;
        }
        const r = convertVar(def, raw);
        if (!r.ok) {
            diags.push({ severity: "Error", summary: "Invalid value for input variable", detail: `The given value is not suitable for var.${def.name} declared at ${def.file}:${def.line}: ${r.why}`, file: from.endsWith(".tfvars") ? from : undefined, line: given[def.name]?.line });
            continue;
        }
        vars[def.name] = r.value;
    }
    return { vars, missing, diags, warnings };
}

// ---------------------------------------------------------------- the evaluator

type Frame = { deps: Set<string> };
type BlockPlan = { changes: Change[]; value: unknown; deps: string[] };

const KIND_WORD: Record<Kind, string> = { string: "string", number: "number", bool: "bool", map: "map of string", list: "list of string", set: "set of string", any: "any" };

function convertAttr(kind: Kind, v: unknown, name: string, line: number): unknown {
    if (v === UNKNOWN || v === null || kind === "any") return v;
    const bad = () => new EvalError("Incorrect attribute value type", `Inappropriate value for attribute ${q(name)}: ${KIND_WORD[kind]} required.`, line);
    switch (kind) {
        case "string":
            if (typeof v === "string") return v;
            if (typeof v === "number" || typeof v === "boolean") return String(v);
            throw bad();
        case "number":
            if (typeof v === "number") return v;
            if (typeof v === "string" && v.trim() !== "" && !isNaN(Number(v))) return Number(v);
            throw bad();
        case "bool":
            if (typeof v === "boolean") return v;
            if (v === "true" || v === "false") return v === "true";
            throw bad();
        case "map":
            if (isPlainObject(v)) return v;
            throw bad();
        case "list":
            if (Array.isArray(v)) return v;
            if (v instanceof TfSet) return v.items;
            throw bad();
        case "set":
            if (Array.isArray(v)) return new TfSet(v);
            if (v instanceof TfSet) return v;
            throw bad();
    }
}

const describe = (v: unknown): string => {
    if (Array.isArray(v)) return v.length && v.every((x) => typeof x === "string") ? "list of string" : "tuple";
    return typeName(v);
};

export class Evaluator {
    private stack: string[] = [];
    private memo = new Map<string, { value: unknown; deps: Set<string> }>();
    private blocks = new Map<string, BlockPlan>();
    order: string[] = [];
    blockDeps = new Map<string, string[]>();
    dataReads: DataRead[] = [];
    planned = new Set<string>();

    constructor(
        public host: TfHost,
        public root: ModInst,
        public rootVars: Record<string, unknown>,
        public live: boolean,
        public state: TfState,
        public opts: { replace: string[] } = { replace: [] },
    ) {}

    // ---------- helpers
    private label(key: string) {
        const i = key.indexOf("|");
        const mod = key.slice(0, i);
        return mod ? `${mod}.${key.slice(i + 1)}` : key.slice(i + 1);
    }
    private cycle(key: string): EvalError {
        const from = this.stack.indexOf(key);
        const names = [...new Set(this.stack.slice(from).map((k) => this.label(k)))].sort();
        return new EvalError(`Cycle: ${names.join(", ")}`, "", 0);
    }
    private cached<T>(key: string, frame: Frame, fn: (sub: Frame) => T): T {
        const hit = this.memo.get(key);
        if (hit) {
            hit.deps.forEach((d) => frame.deps.add(d));
            return hit.value as T;
        }
        if (this.stack.includes(key)) throw this.cycle(key);
        this.stack.push(key);
        const sub: Frame = { deps: new Set() };
        try {
            const value = fn(sub);
            this.memo.set(key, { value, deps: sub.deps });
            sub.deps.forEach((d) => frame.deps.add(d));
            return value;
        } finally {
            this.stack.pop();
        }
    }
    private evalIn(mi: ModInst, expr: Expr, file: string, scope: Scope, frame: Frame): unknown {
        try {
            return evalExpr(expr, this.ctxFor(mi, scope, frame));
        } catch (e) {
            if (e instanceof EvalError && !e.file) e.file = file;
            throw e;
        }
    }
    ctxFor(mi: ModInst, scope: Scope, frame: Frame): Ctx {
        return {
            scope: {},
            ref: (root, path, line) => this.resolve(mi, root, path, line, scope, frame),
            readFile: (p) => this.host.files[p] ?? this.host.files[(mi.cfg.dir ? mi.cfg.dir + "/" : "") + p],
        };
    }

    // ---------- references
    private resolve(mi: ModInst, root: string, path: string[], line: number, scope: Scope, frame: Frame): unknown {
        switch (root) {
            case "var":
                return this.varValue(mi, path[0], frame, line);
            case "local":
                return this.localValue(mi, path[0], frame, line);
            case "data": {
                const b = mi.cfg.datas.find((d) => d.type === path[0] && d.name === path[1]);
                if (!b) throw new EvalError("Reference to undeclared resource", `A data resource ${q(path[0])} ${q(path[1])} has not been declared in ${mi.addr ? `module ${mi.cfg.dir}` : "the root module"}.`, line);
                frame.deps.add(blockAddrOf(mi.addr, "data", b.type, b.name));
                return this.blockValue(mi, b);
            }
            case "module": {
                const child = mi.children.get(path[0]);
                if (!child) throw new EvalError("Reference to undeclared module", `No module call named ${q(path[0])} is declared in ${mi.addr ? `module ${mi.cfg.dir}` : "the root module"}.`, line);
                if (path.length < 2) return Object.fromEntries(child.cfg.outputs.map((o) => [o.name, this.outputValue(child, o.name, frame, line)]));
                return this.outputValue(child, path[1], frame, line);
            }
            case "count":
                if (scope.count === undefined) throw new EvalError("Invalid reference", 'The "count" object can only be used in "module", "resource", and "data" blocks, and only when the "count" argument is set.', line);
                return pick({ index: scope.count }, path, line);
            case "each":
                if (!scope.each) throw new EvalError("Invalid reference", 'The "each" object can only be used in "module", "resource", and "data" blocks, and only when the "for_each" argument is set.', line);
                return pick({ key: scope.each.key, value: scope.each.value }, path, line);
            case "terraform":
                return pick({ workspace: this.host.workspace }, path, line);
            case "path":
                return pick({ module: mi.cfg.dir || ".", root: ".", cwd: "." }, path, line);
        }
        const b = mi.cfg.resources.find((r) => r.type === root && r.name === path[0]);
        if (path.length === 0) throw new EvalError("Invalid reference", "A reference to a resource type must be followed by at least one attribute access, specifying the resource name.", line);
        if (!b) throw new EvalError("Reference to undeclared resource", `A managed resource ${q(root)} ${q(path[0])} has not been declared in ${mi.addr ? `module ${mi.cfg.dir}` : "the root module"}.`, line);
        frame.deps.add(blockAddrOf(mi.addr, "resource", b.type, b.name));
        return this.blockValue(mi, b);
    }

    private varValue(mi: ModInst, name: string, frame: Frame, line: number): unknown {
        const def = mi.cfg.vars.find((v) => v.name === name);
        if (!def) throw new EvalError("Reference to undeclared input variable", `An input variable with the name ${q(name)} has not been declared. This variable can be declared with a variable ${q(name)} {} block.`, line);
        return this.cached(`${mi.addr}|var.${name}`, frame, (sub) => {
            let raw: unknown;
            if (!mi.parent) {
                if (!(name in this.rootVars)) throw new EvalError("No value for required variable", `The root module input variable ${q(name)} is not set, and has no default value. Use a -var or -var-file command line argument to provide a value for this variable.`, def.line, [], def.file);
                raw = this.rootVars[name];
            } else {
                const arg = mi.call!.args.find((a) => a.name === name);
                if (arg) raw = this.evalIn(mi.parent, arg.expr, mi.call!.file, {}, sub);
                else if (def.hasDefault) raw = this.evalIn(mi, def.def!, def.file, {}, sub);
                else throw new EvalError("Missing required argument", `The argument ${q(name)} is required, but no definition was found.`, mi.call!.line, [], mi.call!.file);
            }
            const r = convertVar(def, raw);
            if (!r.ok) throw new EvalError("Invalid value for input variable", `The given value is not suitable for var.${name} declared at ${def.file}:${def.line}: ${r.why}`, mi.call?.line ?? def.line, [], mi.call?.file ?? def.file);
            const value = r.value;
            if (value !== UNKNOWN)
                for (const v of def.validations) {
                    const c = evalExpr(v.cond, { scope: {}, ref: (rt, p) => (rt === "var" && p[0] === name ? value : this.resolve(mi, rt, p, v.line, {}, sub)), readFile: () => undefined });
                    if (c === false) {
                        const msg = evalExpr(v.msg, { scope: {}, ref: () => null, readFile: () => undefined });
                        throw new EvalError("Invalid value for variable", `${String(msg)}\n\nThis was checked by the validation rule at ${def.file}:${v.line}.`, def.line, ["    ├────────────────", `    │ var.${name} is ${show(value)}`], def.file);
                    }
                }
            return value;
        });
    }

    private localValue(mi: ModInst, name: string, frame: Frame, line: number): unknown {
        const l = mi.cfg.locals.find((x) => x.name === name);
        if (!l) throw new EvalError("Reference to undeclared local value", `A local value with the name ${q(name)} has not been declared.`, line);
        return this.cached(`${mi.addr}|local.${name}`, frame, (sub) => this.evalIn(mi, l.expr, l.file, {}, sub));
    }

    private outputValue(mi: ModInst, name: string, frame: Frame, line: number): unknown {
        const o = mi.cfg.outputs.find((x) => x.name === name);
        if (!o) throw new EvalError("Unsupported attribute", `This object does not have an attribute named ${q(name)}.`, line);
        return this.cached(`${mi.addr}|output.${name}`, frame, (sub) => (o.value ? this.evalIn(mi, o.value, o.file, {}, sub) : null));
    }

    /** True when an expression is built from a sensitive variable. */
    exprSensitive(mi: ModInst, e: Expr, depth = 0): boolean {
        if (depth > 8) return false;
        for (const r of refsOf(e)) {
            if (r.root === "var" && mi.cfg.vars.find((v) => v.name === r.path[0])?.sensitive) return true;
            if (r.root === "local") {
                const l = mi.cfg.locals.find((x) => x.name === r.path[0]);
                if (l && this.exprSensitive(mi, l.expr, depth + 1)) return true;
            }
            if (r.root === "module") {
                const child = mi.children.get(r.path[0]);
                const o = child?.cfg.outputs.find((x) => x.name === r.path[1]);
                if (child && o && (o.sensitive || (o.value && this.exprSensitive(child, o.value, depth + 1)))) return true;
            }
        }
        return false;
    }

    // ---------- resource blocks
    private blockValue(mi: ModInst, b: ResBlock): unknown {
        return this.live ? this.liveValue(mi, b) : this.planBlock(mi, b).value;
    }

    private liveValue(mi: ModInst, b: ResBlock): unknown {
        if (b.kind === "data" && !this.state.instances.some((i) => i.mod === mi.addr && i.mode === "data" && i.type === b.type && i.name === b.name)) this.readDataLive(mi, b);
        const mode = b.kind === "data" ? "data" : "managed";
        const insts = this.state.instances.filter((i) => i.mod === mi.addr && i.mode === mode && i.type === b.type && i.name === b.name);
        if (b.count) return insts.filter((i) => typeof i.key === "number").sort((x, y) => (x.key as number) - (y.key as number)).map((i) => i.attrs);
        if (b.forEach) return Object.fromEntries(insts.filter((i) => typeof i.key === "string").sort((x, y) => cmp(String(x.key), String(y.key))).map((i) => [i.key as string, i.attrs]));
        if (!insts[0]) throw new EvalError("Reference to a resource that does not exist yet", `${b.type}.${b.name} has not been created.`, b.line);
        return insts[0].attrs;
    }

    /** Expand count / for_each into the instance keys. */
    private expand(mi: ModInst, b: ResBlock, frame: Frame): { key: string | number | null; scope: Scope }[] {
        if (b.count) {
            const n = this.evalIn(mi, b.count, b.file, {}, frame);
            if (n === UNKNOWN) throw new EvalError("Invalid count argument", 'The "count" value depends on resource attributes that cannot be determined until apply, so Terraform cannot predict how many instances will be created. To work around this, use the -target argument to first apply only the resources that the count depends on.', b.line, [], b.file);
            if (typeof n !== "number" || !Number.isInteger(n) || n < 0) throw new EvalError("Invalid count argument", `The given "count" argument value is unsuitable: ${typeof n === "number" ? "must not be negative or fractional" : "number required"}.`, b.line, [], b.file);
            return Array.from({ length: n }, (_, i) => ({ key: i, scope: { count: i } }));
        }
        if (b.forEach) {
            const v = this.evalIn(mi, b.forEach, b.file, {}, frame);
            if (v === UNKNOWN || (v instanceof TfSet && hasUnknown(v))) throw unknownForEach(b);
            if (v instanceof TfSet) {
                if (v.items.some((x) => typeof x !== "string")) throw new EvalError("Invalid for_each set argument", `The given "for_each" argument value is unsuitable: "for_each" supports maps and sets of strings, but you have provided a set containing type ${typeName(v.items.find((x) => typeof x !== "string"))}.`, b.line, [], b.file);
                return v.items.map((k) => ({ key: k as string, scope: { each: { key: k as string, value: k } } }));
            }
            if (isPlainObject(v)) {
                return sortedKeys(v).map((k) => ({ key: k, scope: { each: { key: k, value: v[k] } } }));
            }
            throw new EvalError("Invalid for_each argument", `The given "for_each" argument value is unsuitable: the "for_each" argument must be a map, or set of strings, and you have provided a value of type ${describe(v)}.`, b.line, [], b.file);
        }
        return [{ key: null, scope: {} }];
    }

    /** Evaluate the arguments of one resource instance, check required ones, add defaults. */
    evalAttrs(mi: ModInst, b: ResBlock, def: ResDef | DataDef, scope: Scope, frame: Frame): { attrs: Attrs; sensitive: string[] } {
        const attrs: Attrs = {};
        const sensitive: string[] = [];
        for (const a of b.attrs) {
            const d: AttrDef | undefined = def.attrs[a.name];
            if (!d || d.out) throw new EvalError("Unsupported argument", `An argument named ${q(a.name)} is not expected here.`, a.line, [], b.file);
            const v = this.evalIn(mi, a.expr, b.file, scope, frame);
            attrs[a.name] = convertAttr(d.kind, v, a.name, a.line);
            if (this.exprSensitive(mi, a.expr)) sensitive.push(a.name);
        }
        const blocks = "blocks" in def ? def.blocks : undefined;
        for (const nb of b.blocks) {
            if (!blocks?.[nb.type]) throw new EvalError("Unsupported block type", `Blocks of type ${q(nb.type)} are not expected here.`, nb.line, [], b.file);
            if (nb.type in attrs && !b.blocks.some((x) => x === nb)) continue;
            const obj: Attrs = {};
            for (const a of nb.body.attrs) obj[a.name] = this.evalIn(mi, a.expr, b.file, scope, frame);
            const list = (attrs[nb.type] as Attrs[] | undefined) ?? [];
            if (!Array.isArray(list)) continue;
            attrs[nb.type] = [...list, obj];
        }
        for (const [n, d] of Object.entries(def.attrs)) {
            if (d.out) continue;
            if (d.required && !(n in attrs)) throw new EvalError("Missing required argument", `The argument ${q(n)} is required, but no definition was found.`, b.line, [], b.file);
            if (!(n in attrs)) {
                if (d.defaultValue !== undefined) attrs[n] = cloneVal(d.defaultValue);
                else if (d.pick) attrs[n] = UNKNOWN;
            }
        }
        if ("blocks" in def && def.blocks)
            for (const [n, bd] of Object.entries(def.blocks)) if (bd.as === "block" && !(n in attrs)) throw new EvalError(`Insufficient ${n} blocks`, `At least 1 ${q(n)} block is required.`, b.line, [], b.file);
        return { attrs, sensitive };
    }

    private instAddr(mi: ModInst, b: ResBlock, key: string | number | null) {
        return blockAddrOf(mi.addr, b.kind, b.type, b.name) + keySuffix(key);
    }

    allBlocks(): BlockPlan[] {
        return [...this.blocks.values()];
    }

    planBlock(mi: ModInst, b: ResBlock): BlockPlan {
        const baddr = blockAddrOf(mi.addr, b.kind, b.type, b.name);
        const hit = this.blocks.get(baddr);
        if (hit) return hit;
        const skey = `${mi.addr}|${b.kind === "data" ? "data." : ""}${b.type}.${b.name}`;
        if (this.stack.includes(skey)) throw this.cycle(skey);
        this.stack.push(skey);
        try {
            const frame: Frame = { deps: new Set() };
            for (const d of b.dependsOn) {
                try {
                    evalExpr(d, this.ctxFor(mi, {}, frame));
                } catch (e) {
                    if (e instanceof EvalError && !e.file) e.file = b.file;
                    throw e;
                }
            }
            const def = b.kind === "resource" ? resDef(b.type) : dataDef(b.type);
            if (!def) throw new EvalError("Invalid resource type", `The provider does not support ${q(b.type)}.`, b.line, [], b.file);
            const keys = this.expand(mi, b, frame);
            const changes: Change[] = [];
            for (const k of keys) changes.push(b.kind === "resource" ? this.planInstance(mi, b, def as ResDef, k.key, k.scope, frame) : this.planData(mi, b, def as DataDef, k.key, k.scope, frame));
            let value: unknown;
            const vis = (c: Change) => (c.action === "noop" ? c.before! : c.after!);
            if (b.count) value = changes.map(vis);
            else if (b.forEach) value = Object.fromEntries(changes.map((c) => [c.key as string, vis(c)]));
            else value = vis(changes[0]);
            const deps = [...frame.deps].filter((d) => d !== baddr);
            for (const c of changes) c.deps = deps;
            const bp: BlockPlan = { changes, value, deps };
            this.blocks.set(baddr, bp);
            this.blockDeps.set(baddr, deps);
            this.order.push(baddr);
            for (const c of changes) this.planned.add(c.addr);
            return bp;
        } finally {
            this.stack.pop();
        }
    }

    private planData(mi: ModInst, b: ResBlock, def: DataDef, key: string | number | null, scope: Scope, frame: Frame): Change {
        const { attrs } = this.evalAttrs(mi, b, def, scope, frame);
        const addr = this.instAddr(mi, b, key);
        let after: Attrs;
        if (hasUnknown(attrs)) {
            after = { ...attrs };
            for (const [n, d] of Object.entries(def.attrs)) if (d.out) after[n] = UNKNOWN;
        } else {
            after = this.readData(def, attrs, b, addr);
            this.dataReads.push({ addr, id: String(after.id ?? "") });
        }
        return { addr, blockAddr: blockAddrOf(mi.addr, "data", b.type, b.name), mod: mi.addr, type: b.type, name: b.name, key, action: "noop", cbd: false, requested: false, before: after, after, forces: [], sensitive: [], scope, deps: [] };
    }

    private readData(def: DataDef, attrs: Attrs, b: ResBlock, addr: string): Attrs {
        try {
            return def.read(attrs, this.host.cloud);
        } catch (e) {
            if (e instanceof ProviderError) {
                const bucket = typeof attrs.bucket === "string" ? attrs.bucket : "";
                throw new EvalError(`reading S3 Bucket (${bucket}): operation error S3: HeadBucket, https response error StatusCode: ${e.status}, RequestID: 5F6A8B21C3D4E5F6, api error ${e.code}: ${e.message}`, "", b.line, [`with ${addr},`], b.file);
            }
            throw e;
        }
    }

    ensureData(mi: ModInst, b: ResBlock) {
        if (!this.state.instances.some((i) => i.mod === mi.addr && i.mode === "data" && i.type === b.type && i.name === b.name)) this.readDataLive(mi, b);
    }

    private readDataLive(mi: ModInst, b: ResBlock) {
        const def = dataDef(b.type)!;
        const frame: Frame = { deps: new Set() };
        for (const k of this.expand(mi, b, frame)) {
            const { attrs } = this.evalAttrs(mi, b, def, k.scope, frame);
            const addr = this.instAddr(mi, b, k.key);
            const out = this.readData(def, attrs, b, addr);
            this.state.instances = this.state.instances.filter((i) => i.addr !== addr);
            this.state.instances.push({ addr, mode: "data", type: b.type, name: b.name, mod: mi.addr, key: k.key, attrs: out, deps: [...frame.deps] });
        }
    }

    private planInstance(mi: ModInst, b: ResBlock, def: ResDef, key: string | number | null, scope: Scope, frame: Frame): Change {
        const { attrs: cfg, sensitive } = this.evalAttrs(mi, b, def, scope, frame);
        const addr = this.instAddr(mi, b, key);
        const prior = this.state.instances.find((i) => i.addr === addr && i.mode === "managed");
        const base = { addr, blockAddr: blockAddrOf(mi.addr, "resource", b.type, b.name), mod: mi.addr, type: b.type, name: b.name, key, cbd: b.lifecycle.createBeforeDestroy, requested: false, forces: [] as string[], sensitive, scope, deps: [] as string[] };
        const fresh = (): Attrs => {
            const a: Attrs = { ...cfg };
            for (const [n, d] of Object.entries(def.attrs)) if (d.out) a[n] = UNKNOWN;
            return a;
        };
        if (!prior) return { ...base, action: "create", before: null, after: fresh() };

        const proposed: Attrs = { ...cfg };
        for (const [n, d] of Object.entries(def.attrs)) {
            if (d.out) proposed[n] = prior.attrs[n];
            else if (cfg[n] === UNKNOWN && d.pick && !(n in b.attrs.map((a) => a.name))) proposed[n] = prior.attrs[n];
        }
        if (b.lifecycle.ignoreAll) for (const n of Object.keys(def.attrs)) proposed[n] = prior.attrs[n];
        for (const n of b.lifecycle.ignore) if (n in def.attrs) proposed[n] = prior.attrs[n];
        // for blocks written as repeated blocks, ignore_changes names the block
        const requested = this.opts.replace.includes(addr);
        let changed = changedKeys(prior.attrs, proposed);
        const forces = changed.filter((k) => def.attrs[k]?.force);
        if (requested || forces.length) return { ...base, requested, action: "replace", before: prior.attrs, after: fresh(), forces };
        if (!changed.length) return { ...base, action: "noop", before: prior.attrs, after: prior.attrs };
        for (const [n, d] of Object.entries(def.derive ?? {})) if (d.from.some((f) => changed.includes(f))) proposed[n] = UNKNOWN;
        changed = changedKeys(prior.attrs, proposed);
        return { ...base, action: "update", before: prior.attrs, after: proposed, forces: [] };
    }

    // ---------- outputs
    rootOutputs(): Record<string, { value: unknown; sensitive: boolean }> {
        const out: Record<string, { value: unknown; sensitive: boolean }> = {};
        const frame: Frame = { deps: new Set() };
        for (const o of this.root.cfg.outputs) {
            if (!o.value) continue;
            const value = this.evalIn(this.root, o.value, o.file, {}, frame);
            if (!o.sensitive && this.exprSensitive(this.root, o.value))
                throw new EvalError(
                    "Output refers to sensitive values",
                    "To reduce the risk of accidentally exporting sensitive data that was intended to be only internal, Terraform requires that any root module output containing sensitive data be explicitly marked as sensitive, to confirm your intent.\n\nIf you do intend to export this data, annotate the output value as sensitive by adding the following argument:\n    sensitive = true",
                    o.line,
                    [],
                    o.file,
                );
            out[o.name] = { value, sensitive: o.sensitive };
        }
        return out;
    }
}

/** The first path step was already consumed by the reference, so pick it from the object. */
function pick(o: Record<string, unknown>, path: string[], line: number): unknown {
    if (!path.length) return o;
    if (!(path[0] in o)) throw new EvalError("Unsupported attribute", `This object does not have an attribute named ${q(path[0])}.`, line);
    return o[path[0]];
}

const show = (v: unknown): string => (typeof v === "string" ? JSON.stringify(v) : JSON.stringify(plain(v)));

function unknownForEach(b: ResBlock): EvalError {
    return new EvalError(
        "Invalid for_each argument",
        'The "for_each" set includes values derived from resource attributes that cannot be determined until apply, and so Terraform cannot determine the full set of keys that will identify the instances of this resource.\n\nWhen working with unknown values in for_each, it\'s better to use a map value where the keys are defined statically in your configuration and where only the values contain apply-time results.\n\nAlternatively, you could use the -target planning option to first apply only the resources that the for_each value depends on, and then apply a second time to fully converge.',
        b.line,
        [],
        b.file,
    );
}

// ---------------------------------------------------------------- refresh (drift)

export function refreshState(host: TfHost, st: TfState): { drift: Drift[]; lines: string[] } {
    const drift: Drift[] = [];
    const lines: string[] = [];
    for (const inst of [...st.instances]) {
        if (inst.mode !== "managed") continue;
        const def = resDef(inst.type);
        if (!def) continue;
        lines.push(`${inst.addr}: Refreshing state... [id=${String(inst.attrs.id)}]`);
        if (def.store === "cloud") {
            const obj = host.cloud.get(inst.type, String(inst.attrs.id));
            if (!obj) {
                drift.push({ addr: inst.addr, type: inst.type, name: inst.name, kind: "deleted", before: inst.attrs, after: null });
                st.instances = st.instances.filter((i) => i !== inst);
            } else if (changedKeys(inst.attrs, obj).length) {
                drift.push({ addr: inst.addr, type: inst.type, name: inst.name, kind: "changed", before: inst.attrs, after: obj });
                inst.attrs = obj;
            }
        } else if (def.store === "files") {
            const file = String(inst.attrs.filename);
            const text = host.files[file];
            if (text === undefined) {
                drift.push({ addr: inst.addr, type: inst.type, name: inst.name, kind: "deleted", before: inst.attrs, after: null });
                st.instances = st.instances.filter((i) => i !== inst);
            } else if (text !== inst.attrs.content) {
                const after: Attrs = { ...inst.attrs, content: text };
                for (const [n, d] of Object.entries(def.derive ?? {})) after[n] = d.fn(after);
                drift.push({ addr: inst.addr, type: inst.type, name: inst.name, kind: "changed", before: inst.attrs, after });
                inst.attrs = after;
            }
        }
    }
    return { drift, lines };
}

// ---------------------------------------------------------------- planning

function walkTree(mi: ModInst, fn: (m: ModInst) => void) {
    fn(mi);
    for (const c of mi.children.values()) walkTree(c, fn);
}

function findBlock(root: ModInst, mod: string, mode: "managed" | "data", type: string, name: string): { mi: ModInst; b: ResBlock | undefined } | null {
    let found: ModInst | null = null;
    walkTree(root, (m) => {
        if (m.addr === mod) found = m;
    });
    if (!found) return null;
    const mi: ModInst = found;
    return { mi, b: (mode === "managed" ? mi.cfg.resources : mi.cfg.datas).find((r) => r.type === type && r.name === name) };
}

function orphanReason(root: ModInst, i: Inst): string {
    const f = findBlock(root, i.mod, i.mode, i.type, i.name);
    const base = `${i.mod ? i.mod + "." : ""}${i.mode === "data" ? "data." : ""}${i.type}.${i.name}`;
    if (!f) {
        const top = i.mod.split(".").slice(0, 2).join(".");
        return `because ${top || base} is not in configuration`;
    }
    if (!f.b) return `because ${base} is not in configuration`;
    const b = f.b;
    if (typeof i.key === "number") {
        if (b.count) return `because index [${i.key}] is out of range for count`;
        return b.forEach ? "because resource uses for_each" : "because resource does not use count";
    }
    if (typeof i.key === "string") {
        if (b.forEach) return `because key [${JSON.stringify(i.key)}] is not in for_each map`;
        return b.count ? "because resource uses count" : "because resource does not use for_each";
    }
    return b.count ? "because resource uses count" : b.forEach ? "because resource uses for_each" : `because ${base} is not in configuration`;
}

function deleteChange(root: ModInst, i: Inst, reason?: string): Change {
    return { addr: i.addr, blockAddr: blockAddrOf(i.mod, i.mode === "data" ? "data" : "resource", i.type, i.name), mod: i.mod, type: i.type, name: i.name, key: i.key, action: "delete", cbd: false, requested: false, before: i.attrs, after: null, forces: [], reason: reason ?? orphanReason(root, i), sensitive: [], scope: {}, deps: i.deps };
}

/** Make a plan. Throws PlanFailure with diagnostics (syntax-free: the config must already have loaded). */
export function makePlan(host: TfHost, root: ModInst, opts: PlanOpts): PlanResult {
    const prior = cloneState(host.state());
    let drift: Drift[] = [];
    let refreshLines: string[] = [];
    if (opts.refresh !== false) {
        const r = refreshState(host, prior);
        drift = r.drift;
        refreshLines = r.lines;
    }
    const mode = opts.destroy ? "destroy" : opts.refreshOnly ? "refresh-only" : "normal";
    const result: PlanResult = { changes: [], order: [], blockDeps: new Map(), drift, outputs: [], dataReads: [], refreshLines, prior, vars: opts.vars, mode, counts: { add: 0, change: 0, destroy: 0 }, warnings: [] };
    const fail = (e: unknown): never => {
        if (e instanceof EvalError) throw new PlanFailure([evalDiag(e)]);
        throw e;
    };

    if (mode === "destroy") {
        const errors: Diag[] = [];
        for (const i of prior.instances.filter((x) => x.mode === "managed")) {
            const f = findBlock(root, i.mod, "managed", i.type, i.name);
            if (f?.b?.lifecycle.preventDestroy) errors.push(preventDestroyDiag(i.addr, f.b));
            result.changes.push(deleteChange(root, i, "destroy mode"));
        }
        if (errors.length) throw new PlanFailure(errors);
        for (const [name, v] of Object.entries(prior.outputs)) result.outputs.push({ name, before: v, after: null });
        finish(result);
        return result;
    }

    const ev = new Evaluator(host, root, opts.vars, false, prior, { replace: opts.replace ?? [] });
    try {
        if (mode === "refresh-only") {
            // no changes to real objects: only record what the refresh saw and refresh the outputs
            const live = new Evaluator(host, root, opts.vars, true, prior);
            try {
                const outs = live.rootOutputs();
                for (const [name, v] of Object.entries(outs)) if (!prior.outputs[name] || !deepEqual(prior.outputs[name].value, v.value)) result.outputs.push({ name, before: prior.outputs[name] ?? null, after: v });
            } catch {
                /* outputs that cannot be computed from the refreshed state are left alone */
            }
            finish(result);
            return result;
        }
        walkTree(root, (mi) => {
            for (const b of mi.cfg.datas) ev.planBlock(mi, b);
            for (const b of mi.cfg.resources) ev.planBlock(mi, b);
        });
        for (const bp of ev.allBlocks()) result.changes.push(...bp.changes);
        for (const i of prior.instances) {
            if (ev.planned.has(i.addr)) continue;
            if (i.mode === "data") continue;
            result.changes.push(deleteChange(root, i));
        }
        result.order = ev.order;
        result.blockDeps = ev.blockDeps;
        result.dataReads = ev.dataReads;
        // create_before_destroy spreads to everything a CBD resource depends on
        const cbd = new Set<string>();
        const spread = (ba: string) => {
            if (cbd.has(ba)) return;
            cbd.add(ba);
            for (const d of ev.blockDeps.get(ba) ?? []) spread(d);
        };
        for (const c of result.changes) if (c.cbd) spread(c.blockAddr);
        for (const c of result.changes) if (cbd.has(c.blockAddr)) c.cbd = true;
        // lifecycle.prevent_destroy
        const errors: Diag[] = [];
        for (const c of result.changes) {
            if (c.action !== "delete" && c.action !== "replace") continue;
            const f = findBlock(root, c.mod, "managed", c.type, c.name);
            if (f?.b?.lifecycle.preventDestroy) errors.push(preventDestroyDiag(c.addr, f.b));
        }
        if (errors.length) throw new PlanFailure(errors);
        const outs = ev.rootOutputs();
        for (const [name, v] of Object.entries(outs)) {
            const old = prior.outputs[name] ?? null;
            if (!old || !deepEqual(old.value, v.value) || old.sensitive !== v.sensitive) result.outputs.push({ name, before: old, after: v });
        }
        for (const [name, v] of Object.entries(prior.outputs)) if (!(name in outs)) result.outputs.push({ name, before: v, after: null });
    } catch (e) {
        if (e instanceof PlanFailure) throw e;
        fail(e);
    }
    finish(result);
    return result;
}

function preventDestroyDiag(addr: string, b: ResBlock): Diag {
    return { severity: "Error", summary: "Instance cannot be destroyed", file: b.file, line: b.line, detail: `Resource ${addr} has lifecycle.prevent_destroy set, but the plan calls for this resource to be destroyed. To avoid this error and continue with the plan, either disable lifecycle.prevent_destroy or reduce the scope of the plan using the -target option.` };
}

function finish(r: PlanResult) {
    const c = { add: 0, change: 0, destroy: 0 };
    for (const x of r.changes) {
        if (x.action === "create") c.add++;
        else if (x.action === "update") c.change++;
        else if (x.action === "delete") c.destroy++;
        else if (x.action === "replace") {
            c.add++;
            c.destroy++;
        }
    }
    r.counts = c;
    r.changes.sort((a, b) => cmp(a.addr, b.addr));
}

export const hasChanges = (p: PlanResult) => p.changes.some((c) => c.action !== "noop") || p.outputs.length > 0 || p.drift.length > 0;
export const hasRealChanges = (p: PlanResult) => p.changes.some((c) => c.action !== "noop");

// ---------------------------------------------------------------- apply

export type ApplyResult = { events: string[]; diags: Diag[]; added: number; changed: number; destroyed: number; failed: boolean };

const TIMES: Record<string, number> = { aws_instance: 13, aws_security_group: 2, aws_s3_bucket: 1, aws_s3_bucket_versioning: 1 };
const secs = (type: string) => TIMES[type] ?? 0;

function orderDestroys(items: { addr: string; blockAddr: string; deps: string[] }[]): typeof items {
    const left = [...items].sort((a, b) => cmp(a.addr, b.addr));
    const out: typeof items = [];
    while (left.length) {
        // an object may go once nothing left still depends on its block
        const idx = left.findIndex((x) => !left.some((y) => y !== x && y.deps.includes(x.blockAddr)));
        out.push(left.splice(idx < 0 ? 0 : idx, 1)[0]);
    }
    return out;
}

function sortInstances(st: TfState) {
    st.instances.sort((a, b) => cmp(a.addr, b.addr));
}

export function applyPlan(host: TfHost, root: ModInst, plan: PlanResult): ApplyResult {
    const res: ApplyResult = { events: [], diags: [], added: 0, changed: 0, destroyed: 0, failed: false };
    const st = plan.prior;
    host.states()[host.workspace] = st;
    st.serial++;
    const ev = new Evaluator(host, root, plan.vars, true, st);
    const say = (s: string) => res.events.push(s);
    const failedBlocks = new Set<string>();
    const blockOfFile = (c: Change) => findBlock(root, c.mod, "managed", c.type, c.name)?.b;

    const fail = (c: Change, e: unknown) => {
        if (e instanceof ProviderError) {
            const def = resDef(c.type)!;
            const b = blockOfFile(c);
            res.diags.push({ severity: "Error", summary: providerErrorText(def, c.action === "update" ? "updating" : c.action === "delete" ? "deleting" : "creating", (c.after && !hasUnknown(c.after) ? c.after : c.before) ?? {}, e), file: b?.file, line: b?.line, extra: [`with ${c.addr},`] });
        } else if (e instanceof EvalError) res.diags.push(evalDiag(e, blockOfFile(c)?.file));
        else throw e;
        failedBlocks.add(c.blockAddr);
        res.failed = true;
    };

    const destroy = (c: Change, label: string) => {
        const inst = st.instances.find((i) => i.addr === c.addr);
        if (!inst && c.action !== "replace") return;
        const old = c.before!;
        const id = String(old.id ?? "");
        say(`${label}: Destroying... [id=${id}]`);
        const def = resDef(c.type);
        if (def?.store === "cloud") host.cloud.remove(c.type, id);
        if (def?.store === "files") delete host.files[String(old.filename)];
        st.instances = st.instances.filter((i) => !(i.addr === c.addr && String(i.attrs.id) === id));
        say(`${label}: Destruction complete after ${secs(c.type)}s`);
        res.destroyed++;
    };

    // phase 1: destroy what has to go before anything is created
    const first = plan.changes.filter((c) => c.action === "delete" || (c.action === "replace" && !c.cbd));
    for (const c of orderDestroys(first) as Change[]) {
        if (c.action === "replace" && [...failedBlocks].some((f) => c.deps.includes(f))) continue;
        destroy(c, c.addr);
    }

    // phase 2: create and update in dependency order
    const deposed: { c: Change; old: Inst }[] = [];
    const todo = new Map<string, Change[]>();
    for (const c of plan.changes) if (c.action === "create" || c.action === "update" || c.action === "replace") todo.set(c.blockAddr, [...(todo.get(c.blockAddr) ?? []), c]);
    for (const ba of plan.order) {
        for (const c of (todo.get(ba) ?? []).sort((a, b) => cmp(a.addr, b.addr))) {
            if (c.deps.some((d) => failedBlocks.has(d))) {
                failedBlocks.add(c.blockAddr);
                continue;
            }
            const found = findBlock(root, c.mod, "managed", c.type, c.name)!;
            const def = resDef(c.type)!;
            const frame = { deps: new Set<string>() };
            try {
                const { attrs: cfg } = ev.evalAttrs(found.mi, found.b!, def, c.scope, frame);
                const old = st.instances.find((i) => i.addr === c.addr);
                const deps = [...new Set([...frame.deps, ...c.deps])];
                if (c.action === "update") {
                    if (!old) continue;
                    say(`${c.addr}: Modifying... [id=${String(old.attrs.id)}]`);
                    const next: Attrs = { ...cfg };
                    for (const [n, d] of Object.entries(def.attrs)) if (d.out) next[n] = old.attrs[n];
                    for (const [n, d] of Object.entries(def.attrs)) if (d.pick && (next[n] === UNKNOWN || next[n] === undefined)) next[n] = old.attrs[n];
                    for (const n of found.b!.lifecycle.ignore) if (n in def.attrs) next[n] = old.attrs[n];
                    if (found.b!.lifecycle.ignoreAll) for (const n of Object.keys(def.attrs)) next[n] = old.attrs[n];
                    const changedNow = changedKeys(old.attrs, next);
                    for (const [n, d] of Object.entries(def.derive ?? {})) if (d.from.some((f) => changedNow.includes(f))) next[n] = d.fn(next);
                    const err = def.check?.(next, host.cloud, old.attrs);
                    if (err) throw err;
                    if (def.store === "cloud") host.cloud.put(c.type, String(next.id), next);
                    if (def.store === "files") host.files[String(next.filename)] = String(next.content ?? "");
                    old.attrs = next;
                    old.deps = deps;
                    say(`${c.addr}: Modifications complete after 1s [id=${String(next.id)}]`);
                    res.changed++;
                } else {
                    const oldInst = c.action === "replace" ? old : undefined;
                    say(`${c.addr}: Creating...`);
                    const err = def.check?.(cfg, host.cloud, undefined);
                    if (err) throw err;
                    const attrs: Attrs = { ...cfg };
                    Object.assign(attrs, def.gen?.(cfg, host.gen) ?? {});
                    for (const [n, d] of Object.entries(def.attrs)) if (d.pick && attrs[n] === UNKNOWN) attrs[n] = undefined;
                    for (const [n, d] of Object.entries(def.derive ?? {})) attrs[n] = d.fn(attrs);
                    for (const k of Object.keys(attrs)) if (attrs[k] === undefined) delete attrs[k];
                    if (def.store === "cloud") host.cloud.put(c.type, String(attrs.id), attrs);
                    if (def.store === "files") host.files[String(attrs.filename)] = String(attrs.content ?? "");
                    if (oldInst) {
                        st.instances = st.instances.filter((i) => i !== oldInst);
                        deposed.push({ c, old: oldInst });
                    }
                    st.instances.push({ addr: c.addr, mode: "managed", type: c.type, name: c.name, mod: c.mod, key: c.key, attrs, deps, cbd: c.cbd });
                    say(`${c.addr}: Creation complete after ${secs(c.type)}s [id=${String(attrs.id)}]`);
                    res.added++;
                }
            } catch (e) {
                fail(c, e);
            }
        }
    }

    // phase 3: with create_before_destroy the old objects go last
    for (const { c, old } of deposed.sort((a, b) => cmp(a.c.addr, b.c.addr))) {
        const label = `${c.addr} (deposed object ${host.gen.hex(8)})`;
        const id = String(old.attrs.id);
        say(`${label}: Destroying... [id=${id}]`);
        const def = resDef(c.type);
        if (def?.store === "cloud") host.cloud.remove(c.type, id);
        say(`${label}: Destruction complete after ${secs(c.type)}s`);
        res.destroyed++;
    }

    // data sources and outputs
    if (!res.failed) {
        try {
            walkTree(root, (mi) => {
                for (const b of mi.cfg.datas) ev.ensureData(mi, b);
            });
            const outs = ev.rootOutputs();
            st.outputs = Object.fromEntries(Object.entries(outs).map(([k, v]) => [k, { value: cloneVal(v.value), sensitive: v.sensitive }]));
        } catch (e) {
            if (e instanceof EvalError) {
                res.diags.push(evalDiag(e));
                res.failed = true;
            } else throw e;
        }
        // data sources that are no longer in the configuration leave the state
        const live = new Set<string>();
        walkTree(root, (mi) => mi.cfg.datas.forEach((b) => live.add(blockAddrOf(mi.addr, "data", b.type, b.name))));
        st.instances = st.instances.filter((i) => i.mode !== "data" || live.has(blockAddrOf(i.mod, "data", i.type, i.name)));
    }
    sortInstances(st);
    return res;
}

/** Apply a refresh-only plan: the refreshed state (and outputs) become the new state. */
export function applyRefreshOnly(host: TfHost, plan: PlanResult) {
    const st = plan.prior;
    host.states()[host.workspace] = st;
    st.serial++;
    for (const o of plan.outputs) if (o.after) st.outputs[o.name] = { value: cloneVal(o.after.value), sensitive: o.after.sensitive };
    sortInstances(st);
}

/** The actual `terraform destroy` mode: nothing to re-evaluate, remove every object in dependency order. */
export function applyDestroy(host: TfHost, plan: PlanResult): ApplyResult {
    const res: ApplyResult = { events: [], diags: [], added: 0, changed: 0, destroyed: 0, failed: false };
    const st = plan.prior;
    host.states()[host.workspace] = st;
    st.serial++;
    for (const c of orderDestroys(plan.changes.map((c) => ({ ...c, deps: c.deps }))) as Change[]) {
        const id = String(c.before?.id ?? "");
        res.events.push(`${c.addr}: Destroying... [id=${id}]`);
        const def = resDef(c.type);
        if (def?.store === "cloud") host.cloud.remove(c.type, id);
        if (def?.store === "files") delete host.files[String(c.before?.filename)];
        st.instances = st.instances.filter((i) => i.addr !== c.addr);
        res.events.push(`${c.addr}: Destruction complete after ${secs(c.type)}s`);
        res.destroyed++;
    }
    st.instances = st.instances.filter((i) => i.mode !== "data");
    st.outputs = {};
    return res;
}
