// Loading .tf files into a configuration, and `terraform validate` (no React here).
import { HclError, callsOf, parseHcl, refsOf, type Attr, type Block, type Body, type Expr, type Ref } from "./hcl";
import { FUNCS } from "./eval";
import { DATA_TYPES, PROVIDER_PREFIXES, RESOURCE_TYPES, dataDef, resDef, providerOf, type AttrDef } from "./providers";

export type Diag = { severity: "Error" | "Warning"; summary: string; detail?: string; file?: string; line?: number; extra?: string[]; syntax?: boolean };

export type Lifecycle = { preventDestroy: boolean; createBeforeDestroy: boolean; ignore: string[]; ignoreAll: boolean };
export type ResBlock = {
    kind: "resource" | "data";
    type: string;
    name: string;
    file: string;
    line: number;
    count?: Expr;
    forEach?: Expr;
    dependsOn: Expr[];
    lifecycle: Lifecycle;
    attrs: Attr[];
    blocks: Block[];
};
export type Validation = { cond: Expr; msg: Expr; line: number };
export type VarDef = { name: string; type?: Expr; hasDefault: boolean; def?: Expr; sensitive: boolean; validations: Validation[]; file: string; line: number };
export type LocalDef = { name: string; expr: Expr; file: string; line: number };
export type OutDef = { name: string; value?: Expr; sensitive: boolean; dependsOn: Expr[]; file: string; line: number };
export type ModCall = { name: string; source: string; args: Attr[]; file: string; line: number };
export type BackendCfg = { kind: string; attrs: Attr[]; file: string; line: number };

export type Config = {
    dir: string;
    files: string[];
    vars: VarDef[];
    locals: LocalDef[];
    resources: ResBlock[];
    datas: ResBlock[];
    outputs: OutDef[];
    modules: ModCall[];
    providers: Block[];
    backend?: BackendCfg;
    requiredProviders: Record<string, string | undefined>;
    diags: Diag[];
    children: Record<string, Config>;
};

const META = new Set(["count", "for_each", "depends_on", "provider", "lifecycle"]);

const srcLine = (files: Record<string, string>, file: string, line: number) => files[file]?.split("\n")[line - 1]?.replace(/\r$/, "");

/** Edit distance, to say "Did you mean ...?" */
function distance(a: string, b: string): number {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
}
export const suggest = (word: string, options: string[]): string | undefined => {
    const best = options.map((o) => ({ o, d: distance(word, o) })).sort((x, y) => x.d - y.d)[0];
    return best && best.d <= Math.max(1, Math.floor(word.length / 3)) ? best.o : undefined;
};

const litBool = (e: Expr | undefined): boolean => e?.k === "lit" && e.v === true;

function readLifecycle(body: Body | undefined): Lifecycle {
    const lc: Lifecycle = { preventDestroy: false, createBeforeDestroy: false, ignore: [], ignoreAll: false };
    if (!body) return lc;
    for (const a of body.attrs) {
        if (a.name === "prevent_destroy") lc.preventDestroy = litBool(a.expr);
        else if (a.name === "create_before_destroy") lc.createBeforeDestroy = litBool(a.expr);
        else if (a.name === "ignore_changes") {
            if (a.expr.k === "id" && a.expr.name === "all") lc.ignoreAll = true;
            else if (a.expr.k === "list")
                for (const it of a.expr.items) {
                    let e: Expr = it;
                    while (e.k === "get") e = e.base;
                    if (e.k === "id") lc.ignore.push(e.name);
                }
        }
    }
    return lc;
}

function blockOf(kind: "resource" | "data", b: Block): ResBlock {
    const r: ResBlock = { kind, type: b.labels[0], name: b.labels[1], file: b.file, line: b.line, dependsOn: [], lifecycle: readLifecycle(b.body.blocks.find((x) => x.type === "lifecycle")?.body), attrs: [], blocks: [] };
    for (const a of b.body.attrs) {
        if (a.name === "count") r.count = a.expr;
        else if (a.name === "for_each") r.forEach = a.expr;
        else if (a.name === "depends_on") r.dependsOn = a.expr.k === "list" ? a.expr.items : [];
        else if (!META.has(a.name)) r.attrs.push(a);
    }
    r.blocks = b.body.blocks.filter((x) => x.type !== "lifecycle");
    return r;
}

/** Which files belong to the module in `dir` ("" is the root folder). */
export function moduleFiles(files: Record<string, string>, dir: string): string[] {
    const prefix = dir ? dir + "/" : "";
    return Object.keys(files)
        .filter((f) => f.startsWith(prefix) && !f.slice(prefix.length).includes("/") && f.endsWith(".tf"))
        .sort();
}

const norm = (p: string) => {
    const out: string[] = [];
    for (const part of p.split("/")) {
        if (part === "." || part === "") continue;
        if (part === "..") out.pop();
        else out.push(part);
    }
    return out.join("/");
};

export function loadConfig(files: Record<string, string>, dir = "", depth = 0): Config {
    const cfg: Config = { dir, files: moduleFiles(files, dir), vars: [], locals: [], resources: [], datas: [], outputs: [], modules: [], providers: [], requiredProviders: {}, diags: [], children: {} };
    const seen = new Map<string, string>();
    for (const f of cfg.files) {
        let body: Body;
        try {
            body = parseHcl(files[f], f);
        } catch (e) {
            if (e instanceof HclError) {
                cfg.diags.push({ severity: "Error", summary: e.summary, detail: e.detail, file: f, line: e.line, syntax: true });
                continue;
            }
            throw e;
        }
        for (const a of body.attrs) cfg.diags.push({ severity: "Error", summary: "Unsupported argument", detail: `An argument named ${JSON.stringify(a.name)} is not expected here.`, file: f, line: a.line });
        for (const b of body.blocks) {
            const need = (n: number) => {
                if (b.labels.length === n) return true;
                cfg.diags.push({ severity: "Error", summary: b.labels.length < n ? "Missing name for " + b.type : "Extraneous label for " + b.type, detail: `All ${b.type} blocks must have ${n} label${n === 1 ? "" : "s"} (${n === 2 ? "type and name" : "name"}).`, file: f, line: b.line });
                return false;
            };
            if (b.type === "variable" && need(1)) {
                const v: VarDef = { name: b.labels[0], hasDefault: false, sensitive: false, validations: [], file: f, line: b.line };
                for (const a of b.body.attrs) {
                    if (a.name === "type") v.type = a.expr;
                    else if (a.name === "default") {
                        v.hasDefault = true;
                        v.def = a.expr;
                    } else if (a.name === "sensitive") v.sensitive = litBool(a.expr);
                }
                for (const vb of b.body.blocks)
                    if (vb.type === "validation") {
                        const c = vb.body.attrs.find((x) => x.name === "condition");
                        const m = vb.body.attrs.find((x) => x.name === "error_message");
                        if (c && m) v.validations.push({ cond: c.expr, msg: m.expr, line: vb.line });
                    }
                cfg.vars.push(v);
            } else if (b.type === "locals") {
                for (const a of b.body.attrs) cfg.locals.push({ name: a.name, expr: a.expr, file: f, line: a.line });
            } else if (b.type === "output" && need(1)) {
                const o: OutDef = { name: b.labels[0], sensitive: false, dependsOn: [], file: f, line: b.line };
                for (const a of b.body.attrs) {
                    if (a.name === "value") o.value = a.expr;
                    else if (a.name === "sensitive") o.sensitive = litBool(a.expr);
                    else if (a.name === "depends_on" && a.expr.k === "list") o.dependsOn = a.expr.items;
                }
                cfg.outputs.push(o);
            } else if ((b.type === "resource" || b.type === "data") && need(2)) {
                const key = `${b.type}.${b.labels[0]}.${b.labels[1]}`;
                if (seen.has(key)) {
                    cfg.diags.push({ severity: "Error", summary: `Duplicate ${b.type} ${JSON.stringify(b.labels[0])} configuration`, detail: `A ${b.labels[0]} ${b.type} named ${JSON.stringify(b.labels[1])} was already declared at ${seen.get(key)}. ${b.type === "data" ? "Data" : "Resource"} names must be unique per type in each module.`, file: f, line: b.line });
                    continue;
                }
                seen.set(key, `${f}:${b.line}`);
                (b.type === "resource" ? cfg.resources : cfg.datas).push(blockOf(b.type, b));
            } else if (b.type === "module" && need(1)) {
                const src = b.body.attrs.find((a) => a.name === "source");
                const sv = src?.expr.k === "lit" && typeof src.expr.v === "string" ? src.expr.v : "";
                cfg.modules.push({ name: b.labels[0], source: sv, args: b.body.attrs.filter((a) => a.name !== "source" && a.name !== "depends_on"), file: f, line: b.line });
                if (!src) cfg.diags.push({ severity: "Error", summary: "Missing required argument", detail: 'The argument "source" is required, but no definition was found.', file: f, line: b.line });
            } else if (b.type === "provider" && need(1)) {
                cfg.providers.push(b);
            } else if (b.type === "terraform") {
                for (const tb of b.body.blocks) {
                    if (tb.type === "backend" && tb.labels.length === 1) cfg.backend = { kind: tb.labels[0], attrs: tb.body.attrs, file: f, line: tb.line };
                    if (tb.type === "required_providers")
                        for (const a of tb.body.attrs)
                            if (a.expr.k === "obj") {
                                const ver = a.expr.items.find((i) => i.key.k === "lit" && i.key.v === "version");
                                cfg.requiredProviders[a.name] = ver?.val.k === "lit" ? String(ver.val.v) : undefined;
                            }
                }
            } else if (!["variable", "output", "resource", "data", "module", "provider", "terraform", "locals", "moved", "import", "check"].includes(b.type)) {
                cfg.diags.push({ severity: "Error", summary: "Unsupported block type", detail: `Blocks of type ${JSON.stringify(b.type)} are not expected here.`, file: f, line: b.line });
            }
        }
    }
    if (depth < 6)
        for (const m of cfg.modules) {
            if (!m.source.startsWith("./") && !m.source.startsWith("../")) continue;
            const childDir = norm((dir ? dir + "/" : "") + m.source);
            cfg.children[m.name] = loadConfig(files, childDir, depth + 1);
        }
    return cfg;
}

// ---------------------------------------------------------------- terraform validate

type Seen = { cfg: Config };

export function validateConfig(root: Config): Diag[] {
    const out: Diag[] = [];
    const walk = (cfg: Config) => {
        out.push(...cfg.diags);
        checkModule({ cfg }, out);
        for (const c of Object.values(cfg.children)) walk(c);
    };
    walk(root);
    return out;
}

function attrSet(def: Record<string, AttrDef>) {
    return Object.keys(def).filter((k) => !def[k].out);
}

function checkModule({ cfg }: Seen, out: Diag[]) {
    const push = (d: Omit<Diag, "severity">) => out.push({ ...d, severity: "Error" });
    const resNames = new Set(cfg.resources.map((r) => `${r.type}.${r.name}`));
    const dataNames = new Set(cfg.datas.map((r) => `${r.type}.${r.name}`));
    const varNames = cfg.vars.map((v) => v.name);
    const localNames = cfg.locals.map((l) => l.name);
    const modNames = cfg.modules.map((m) => m.name);

    const checkExpr = (e: Expr, file: string, scope: { count: boolean; each: boolean }) => {
        for (const c of callsOf(e)) {
            if (!FUNCS[c.name]) {
                const s = suggest(c.name, Object.keys(FUNCS));
                push({ summary: "Call to unknown function", detail: `There is no function named ${JSON.stringify(c.name)}.${s ? ` Did you mean ${JSON.stringify(s)}?` : ""}`, file, line: c.line });
            }
        }
        for (const r of refsOf(e)) checkRef(r, file, scope);
    };

    const checkRef = (r: Ref, file: string, scope: { count: boolean; each: boolean }) => {
        const at = { file, line: r.line };
        if (r.root === "var") {
            if (r.path[0] && !varNames.includes(r.path[0])) push({ summary: "Reference to undeclared input variable", detail: `An input variable with the name ${JSON.stringify(r.path[0])} has not been declared. This variable can be declared with a variable ${JSON.stringify(r.path[0])} {} block.`, ...at });
        } else if (r.root === "local") {
            if (r.path[0] && !localNames.includes(r.path[0])) push({ summary: "Reference to undeclared local value", detail: `A local value with the name ${JSON.stringify(r.path[0])} has not been declared.`, ...at });
        } else if (r.root === "data") {
            if (r.path.length === 2 && !dataNames.has(r.path.join("."))) push({ summary: "Reference to undeclared resource", detail: `A data resource ${JSON.stringify(r.path[0])} ${JSON.stringify(r.path[1])} has not been declared in ${cfg.dir ? `module ${cfg.dir}` : "the root module"}.`, ...at });
        } else if (r.root === "module") {
            const child = cfg.children[r.path[0]];
            if (!modNames.includes(r.path[0])) push({ summary: "Reference to undeclared module", detail: `No module call named ${JSON.stringify(r.path[0])} is declared in ${cfg.dir ? `module ${cfg.dir}` : "the root module"}.`, ...at });
            else if (child && r.path[1] && !child.outputs.some((o) => o.name === r.path[1])) push({ summary: "Unsupported attribute", detail: `This object does not have an attribute named ${JSON.stringify(r.path[1])}.`, ...at });
        } else if (r.root === "count") {
            if (!scope.count) push({ summary: "Invalid reference", detail: 'The "count" object can only be used in "module", "resource", and "data" blocks, and only when the "count" argument is set.', ...at });
        } else if (r.root === "each") {
            if (!scope.each) push({ summary: "Invalid reference", detail: 'The "each" object can only be used in "module", "resource", and "data" blocks, and only when the "for_each" argument is set.', ...at });
        } else if (["terraform", "path", "self"].includes(r.root)) {
            /* built in */
        } else if (RESOURCE_TYPES.includes(r.root) || PROVIDER_PREFIXES.includes(providerOf(r.root))) {
            if (r.path.length === 0) push({ summary: "Invalid reference", detail: "A reference to a resource type must be followed by at least one attribute access, specifying the resource name.", ...at });
            else if (!resNames.has(`${r.root}.${r.path[0]}`)) push({ summary: "Reference to undeclared resource", detail: `A managed resource ${JSON.stringify(r.root)} ${JSON.stringify(r.path[0])} has not been declared in ${cfg.dir ? `module ${cfg.dir}` : "the root module"}.`, ...at });
        } else {
            push({ summary: "Reference to undeclared input variable", detail: `Unknown reference ${JSON.stringify(r.root)}. Use var., local., data., module. or a resource address like aws_s3_bucket.name.`, ...at });
        }
    };

    // attribute names on resource references: aws_s3_bucket.logs.idd
    const checkAttrNames = (e: Expr, file: string) => {
        const visit = (x: Expr): void => {
            if (x.k === "get") {
                const steps: Expr[] = [];
                let cur: Expr = x;
                while (cur.k === "get") {
                    steps.unshift(cur);
                    cur = cur.base;
                }
                if (cur.k === "id" && RESOURCE_TYPES.includes(cur.name)) {
                    const def = resDef(cur.name)!;
                    // resource name, then optional index/splat, then the attribute
                    let i = 1;
                    while (i < steps.length && steps[i].k === "get" && ((steps[i] as { idx?: Expr }).idx || (steps[i] as { splat?: boolean }).splat)) i++;
                    const s = steps[i];
                    if (s && s.k === "get" && s.attr !== undefined && resNames.has(`${cur.name}.${(steps[0] as { attr?: string }).attr}`)) {
                        const known = [...Object.keys(def.attrs), ...Object.keys(def.blocks ?? {})];
                        if (!known.includes(s.attr)) {
                            const sg = suggest(s.attr, known);
                            push({ summary: "Unsupported attribute", detail: `This object has no argument, nested block, or exported attribute named ${JSON.stringify(s.attr)}.${sg ? ` Did you mean ${JSON.stringify(sg)}?` : ""}`, file, line: s.line });
                        }
                    }
                }
            }
            switch (x.k) {
                case "tmpl":
                    x.parts.forEach((p) => typeof p !== "string" && visit(p));
                    break;
                case "get":
                    visit(x.base);
                    if (x.idx) visit(x.idx);
                    break;
                case "call":
                    x.args.forEach(visit);
                    break;
                case "bin":
                    visit(x.l);
                    visit(x.r);
                    break;
                case "un":
                    visit(x.e);
                    break;
                case "cond":
                    visit(x.c);
                    visit(x.t);
                    visit(x.f);
                    break;
                case "list":
                    x.items.forEach(visit);
                    break;
                case "obj":
                    x.items.forEach((i) => {
                        visit(i.key);
                        visit(i.val);
                    });
                    break;
                case "for":
                    visit(x.coll);
                    if (x.keyExpr) visit(x.keyExpr);
                    visit(x.valExpr);
                    if (x.cond) visit(x.cond);
                    break;
            }
        };
        visit(e);
    };

    for (const v of cfg.vars) {
        if (v.def) checkExpr(v.def, v.file, { count: false, each: false });
        for (const val of v.validations) checkExpr(val.cond, v.file, { count: false, each: false });
    }
    for (const l of cfg.locals) {
        checkExpr(l.expr, l.file, { count: false, each: false });
        checkAttrNames(l.expr, l.file);
    }
    for (const o of cfg.outputs) {
        if (!o.value) push({ summary: "Missing required argument", detail: 'The argument "value" is required, but no definition was found.', file: o.file, line: o.line });
        else {
            checkExpr(o.value, o.file, { count: false, each: false });
            checkAttrNames(o.value, o.file);
        }
    }
    for (const m of cfg.modules) {
        const child = cfg.children[m.name];
        if (!child) {
            if (m.source && !m.source.startsWith("./") && !m.source.startsWith("../")) continue;
            continue;
        }
        if (child.files.length === 0) {
            push({ summary: "Unreadable module directory", detail: `There is no .tf file in ${JSON.stringify(m.source)}. Check the "source" path.`, file: m.file, line: m.line });
            continue;
        }
        for (const a of m.args) {
            checkExpr(a.expr, m.file, { count: false, each: false });
            if (!child.vars.some((v) => v.name === a.name)) push({ summary: "Unsupported argument", detail: `An argument named ${JSON.stringify(a.name)} is not expected here.`, file: m.file, line: a.line });
        }
        for (const v of child.vars) if (!v.hasDefault && !m.args.some((a) => a.name === v.name)) push({ summary: "Missing required argument", detail: `The argument ${JSON.stringify(v.name)} is required, but no definition was found.`, file: m.file, line: m.line });
    }

    for (const r of [...cfg.resources, ...cfg.datas]) {
        const scope = { count: !!r.count, each: !!r.forEach };
        const def = r.kind === "resource" ? resDef(r.type) : dataDef(r.type);
        const at = { file: r.file, line: r.line };
        if (!def) {
            const known = r.kind === "resource" ? RESOURCE_TYPES : DATA_TYPES;
            const sg = suggest(r.type, known);
            if (!PROVIDER_PREFIXES.includes(providerOf(r.type))) push({ summary: `Invalid ${r.kind} type`, detail: `This game only has the aws, random and local providers, so ${JSON.stringify(r.type)} is not available.`, ...at });
            else push({ summary: `Invalid ${r.kind === "resource" ? "resource" : "data source"} type`, detail: `The provider hashicorp/${providerOf(r.type)} does not support ${r.kind === "resource" ? "resource" : "data resource"} type ${JSON.stringify(r.type)}.${sg ? ` Did you mean ${JSON.stringify(sg)}?` : ""}`, ...at });
            continue;
        }
        if (r.count && r.forEach) push({ summary: 'Invalid combination of "count" and "for_each"', detail: 'The "count" and "for_each" meta-arguments are mutually-exclusive, only one should be used to be explicit about the number of resources to be created.', ...at });
        const allowed = attrSet(def.attrs);
        const blocks = "blocks" in def ? ((def as { blocks?: Record<string, { multi: boolean; args: Record<string, { required?: boolean }> }> }).blocks ?? {}) : {};
        for (const a of r.attrs) {
            if (!allowed.includes(a.name)) {
                const sg = suggest(a.name, allowed);
                push({ summary: "Unsupported argument", detail: `An argument named ${JSON.stringify(a.name)} is not expected here.${sg ? ` Did you mean ${JSON.stringify(sg)}?` : ""}`, file: r.file, line: a.line });
            }
            checkExpr(a.expr, r.file, scope);
            checkAttrNames(a.expr, r.file);
        }
        for (const b of r.blocks) {
            if (!blocks[b.type]) push({ summary: "Unsupported block type", detail: `Blocks of type ${JSON.stringify(b.type)} are not expected here.`, file: r.file, line: b.line });
            else {
                for (const a of b.body.attrs) {
                    checkExpr(a.expr, r.file, scope);
                    if (Object.keys(blocks[b.type].args).length && !(a.name in blocks[b.type].args)) push({ summary: "Unsupported argument", detail: `An argument named ${JSON.stringify(a.name)} is not expected here.`, file: r.file, line: a.line });
                }
                for (const [an, ad] of Object.entries(blocks[b.type].args)) if (ad.required && !b.body.attrs.some((x) => x.name === an)) push({ summary: "Missing required argument", detail: `The argument ${JSON.stringify(an)} is required, but no definition was found.`, file: r.file, line: b.line });
            }
        }
        for (const [bn, bd] of Object.entries(blocks)) {
            if (!bd.multi && Object.values(bd.args).some((x) => x.required) && !r.blocks.some((b) => b.type === bn)) push({ summary: `Insufficient ${bn} blocks`, detail: `At least 1 ${JSON.stringify(bn)} block is required.`, ...at });
        }
        for (const n of allowed) {
            const ad = def.attrs[n];
            if (ad.required && !r.attrs.some((a) => a.name === n)) push({ summary: "Missing required argument", detail: `The argument ${JSON.stringify(n)} is required, but no definition was found.`, ...at });
        }
        if (r.count) checkExpr(r.count, r.file, { count: false, each: false });
        if (r.forEach) checkExpr(r.forEach, r.file, { count: false, each: false });
        for (const d of r.dependsOn) checkExpr(d, r.file, scope);
    }
}

export const diagSource = srcLine;
