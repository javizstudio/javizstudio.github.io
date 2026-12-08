// Helpers that the missions, the page and the tests share (no React here).
import { loadConfig, type Config } from "./config";
import { buildTree, makePlan, resolveRootVars, type PlanResult } from "./engine";
import { refsOf } from "./hcl";
import { TfHost } from "./host";
import { TfShell } from "./shell";

/** One thing the solution does: a command, or an edit to a file. */
export type Step =
    | string
    | { file: string; text: string }
    | { file: string; replace: [string, string] }
    | { file: string; append: string }
    | { file: string; remove: true };

export const isFileStep = (s: Step): s is Exclude<Step, string> => typeof s !== "string";

/** Change a file the way a step says. Throws when a replace does not find its text, so a broken mission is caught by the tests. */
export function applyFileStep(h: TfHost, s: Exclude<Step, string>): void {
    if ("text" in s) h.files[s.file] = s.text;
    else if ("append" in s) h.files[s.file] = (h.files[s.file] ?? "") + s.append;
    else if ("remove" in s) delete h.files[s.file];
    else {
        const cur = h.files[s.file];
        if (cur === undefined || !cur.includes(s.replace[0])) throw new Error(`step cannot find ${JSON.stringify(s.replace[0])} in ${s.file}`);
        h.files[s.file] = cur.replace(s.replace[0], s.replace[1]);
    }
    h.bump();
}

/** Run steps in order. Commands go through the shell, so a "yes" answers a prompt. */
export function runSteps(h: TfHost, sh: TfShell, steps: Step[]): void {
    for (const s of steps) {
        if (typeof s === "string") sh.exec(s);
        else applyFileStep(h, s);
    }
}

export function newGame(): { host: TfHost; shell: TfShell } {
    const host = new TfHost();
    return { host, shell: new TfShell(host) };
}

/** Plan with the files and tfvars as they are now, without printing or changing anything. Null when the files do not load. */
export function quickPlan(h: TfHost): PlanResult | null {
    const cfg = loadConfig(h.files);
    if (cfgDiags(cfg).some((d) => d.syntax)) return null;
    const rv = resolveRootVars(h, cfg, { cli: [], files: [] });
    if (rv.missing.length || rv.diags.length) return null;
    try {
        return makePlan(h, buildTree(cfg), { vars: rv.vars });
    } catch {
        return null;
    }
}

const cfgDiags = (c: Config): { syntax?: boolean }[] => [...c.diags, ...Object.values(c.children).flatMap(cfgDiags)];

/** True when the configuration plans no change at all (drift that is only recorded does not count). */
export function planClean(h: TfHost): boolean {
    const p = quickPlan(h);
    return !!p && !p.changes.some((c) => c.action !== "noop") && p.outputs.length === 0;
}

export function config(h: TfHost): Config {
    return loadConfig(h.files);
}

/** Does any argument of this resource (in the root module) refer to the given thing, e.g. "aws_s3_bucket.logs" or "local.prefix"? */
export function refersTo(h: TfHost, type: string, name: string, target: string): boolean {
    const cfg = loadConfig(h.files);
    const r = cfg.resources.find((x) => x.type === type && x.name === name);
    if (!r) return false;
    const [root, ...path] = target.split(".");
    return r.attrs.some((a) => refsOf(a.expr).some((x) => x.root === root && path.every((p, i) => x.path[i] === p)));
}

export function countRefs(h: TfHost, root: string): number {
    const cfg = loadConfig(h.files);
    let n = 0;
    for (const r of [...cfg.resources, ...cfg.datas]) for (const a of r.attrs) n += refsOf(a.expr).filter((x) => x.root === root).length;
    return n;
}

export const inState = (h: TfHost, addr: string) => h.state().instances.some((i) => i.addr === addr);
export const attrOf = (h: TfHost, addr: string) => h.state().instances.find((i) => i.addr === addr)?.attrs;
