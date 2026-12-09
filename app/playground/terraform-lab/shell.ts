// The terminal of the Terraform lab: `terraform` (and `tofu`) commands plus a few shell basics (no React here).
import type { SimLine } from "../components/sim/types";
import { loadConfig, validateConfig, type Config, type Diag } from "./config";
import { PlanFailure, applyDestroy, applyPlan, applyRefreshOnly, buildTree, cloneState, makePlan, resolveRootVars, type ModInst, type PlanResult } from "./engine";
import { cmp } from "./eval";
import { formatHcl, unformatted } from "./fmt";
import type { ExecResult, Inst, InitRecord, LockInfo, TfHost } from "./host";
import { PROVIDER_VERSIONS, providerOf, resDef, cloneVal } from "./providers";
import { outputJson, outputText, renderDiag, renderOutputList, renderPlan, renderStateShow, stateJson } from "./render";

export type { ExecResult } from "./host";

const VERSION = "1.9.8";
const esc = (a: string) => a.replace(/"/g, '\\"');

type FlagSpec = { bool: string[]; value: string[] };
const COMMON_LOCK = { bool: ["lock", "no-color"], value: ["lock-timeout"] };
const SPECS: Record<string, FlagSpec> = {
    init: { bool: ["input", "lock", "no-color", "upgrade", "json", "backend", "reconfigure", "migrate-state", "force-copy", "get"], value: ["lock-timeout", "backend-config", "from-module", "plugin-dir", "lockfile"] },
    validate: { bool: ["json", "no-color"], value: ["var", "var-file"] },
    plan: { bool: ["destroy", "refresh-only", "refresh", "input", "lock", "no-color", "json", "compact-warnings", "detailed-exitcode", "minimal-refresh"], value: ["replace", "target", "var", "var-file", "out", "lock-timeout", "parallelism", "state", "state-out", "backup"] },
    apply: { bool: ["destroy", "refresh-only", "refresh", "input", "lock", "no-color", "json", "compact-warnings", "auto-approve", "minimal-refresh"], value: ["replace", "target", "var", "var-file", "lock-timeout", "parallelism", "state", "state-out", "backup"] },
    destroy: { bool: ["refresh", "input", "lock", "no-color", "json", "compact-warnings", "auto-approve"], value: ["target", "var", "var-file", "lock-timeout", "parallelism", "state", "state-out", "backup"] },
    output: { bool: ["json", "raw", "no-color"], value: ["state"] },
    fmt: { bool: ["list", "write", "diff", "check", "no-color", "recursive"], value: [] },
    show: { bool: ["json", "no-color"], value: [] },
    version: { bool: ["json"], value: [] },
    import: { bool: ["input", "lock", "no-color"], value: ["config", "lock-timeout", "parallelism", "var", "var-file", "provider", "state", "state-out", "backup"] },
    "state list": { bool: [], value: ["state", "id"] },
    "state show": { bool: [], value: ["state"] },
    "state mv": { bool: ["dry-run", "lock"], value: ["lock-timeout", "state", "state-out", "backup"] },
    "state rm": { bool: ["dry-run", "lock"], value: ["lock-timeout", "state", "backup"] },
    "state pull": { bool: [], value: [] },
    "force-unlock": { bool: ["force"], value: [] },
    "workspace new": { ...COMMON_LOCK, value: ["lock-timeout", "state"] },
    "workspace delete": { bool: ["force", "lock", "no-color"], value: ["lock-timeout"] },
    "workspace list": { bool: [], value: [] },
    "workspace select": { bool: [], value: [] },
    "workspace show": { bool: [], value: [] },
};

type Flags = { f: Map<string, string[]>; pos: string[]; error?: string };

function parseFlags(spec: FlagSpec, args: string[]): Flags {
    const f = new Map<string, string[]>();
    const pos: string[] = [];
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (!a.startsWith("-") || a === "-") {
            pos.push(a);
            continue;
        }
        const body = a.replace(/^--?/, "");
        const eq = body.indexOf("=");
        const name = eq < 0 ? body : body.slice(0, eq);
        let val = eq < 0 ? undefined : body.slice(eq + 1);
        if (spec.value.includes(name)) {
            if (val === undefined) {
                if (i + 1 >= args.length) return { f, pos, error: `flag needs an argument: -${name}` };
                val = args[++i];
            }
        } else if (spec.bool.includes(name)) val = val ?? "true";
        else return { f, pos, error: `flag provided but not defined: -${name}` };
        f.set(name, [...(f.get(name) ?? []), val]);
    }
    return { f, pos };
}

/** Split a command line like a shell: spaces separate words, single and double quotes group. */
export function splitArgs(s: string): string[] {
    const out: string[] = [];
    let cur = "";
    let q: string | null = null;
    let has = false;
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (q) {
            if (c === q) q = null;
            else if (c === "\\" && q === '"' && (s[i + 1] === '"' || s[i + 1] === "\\")) cur += s[++i];
            else cur += c;
        } else if (c === "'" || c === '"') {
            q = c;
            has = true;
        } else if (c === " " || c === "\t") {
            if (cur || has) out.push(cur);
            cur = "";
            has = false;
        } else cur += c;
    }
    if (cur || has) out.push(cur);
    return out;
}

const ADDR = /^((?:module\.[\w-]+\.)*)(data\.)?([A-Za-z0-9_]+)\.([\w-]+)(?:\[(\d+|"(?:[^"\\]|\\.)*")\])?$/;
export function parseAddr(a: string): { mod: string; mode: "managed" | "data"; type: string; name: string; key: string | number | null } | null {
    const m = ADDR.exec(a);
    if (!m) return null;
    const key = m[5] === undefined ? null : m[5].startsWith('"') ? (JSON.parse(m[5]) as string) : Number(m[5]);
    return { mod: m[1] ? m[1].slice(0, -1) : "", mode: m[2] ? "data" : "managed", type: m[3], name: m[4], key };
}

const HELP_LINES = [
    "terraform (or tofu, the open-source fork with the same commands):",
    "  terraform init                 get providers and modules, set up the backend",
    "  terraform fmt                  tidy your .tf files",
    "  terraform validate             check the files for mistakes",
    "  terraform plan                 show what would change",
    "  terraform apply                make the change (asks yes) or add -auto-approve",
    "  terraform destroy              remove everything",
    "  terraform output [NAME]        show outputs",
    "  terraform show                 show the state",
    "  terraform state list|show|mv|rm|pull",
    "  terraform import ADDRESS ID    adopt an existing object",
    "  terraform workspace list|show|new|select|delete",
    "  terraform force-unlock ID      release a stuck lock",
    "Shell: ls, cat FILE, clear. Edit files in the Files tab, then press Save.",
];
export const HELP: SimLine[] = HELP_LINES.map((text) => ({ kind: "out", text }));

type Loaded = { cfg: Config; root: ModInst };

export class TfShell {
    pending: ((answer: string) => ExecResult) | null = null;
    /** Text of the question being asked, if the shell is waiting for an answer */
    waiting: string | null = null;
    private tofu = false;

    constructor(public h: TfHost) {}

    // ---------- output helpers
    private res(lines: SimLine[]): ExecResult {
        return { lines };
    }
    private out(...t: string[]): SimLine[] {
        return t.map((text) => ({ kind: "out" as const, text }));
    }
    private err(t: string[]): SimLine[] {
        return t.map((text) => ({ kind: "err" as const, text }));
    }
    private diags(ds: Diag[]): SimLine[] {
        const lines: SimLine[] = [];
        for (const d of ds) lines.push(...(d.severity === "Warning" ? this.out(...renderDiag(d, this.h.files)) : this.err(renderDiag(d, this.h.files))));
        return lines;
    }
    private fail(summary: string, detail: string): ExecResult {
        return this.res(this.diags([{ severity: "Error", summary, detail }]));
    }
    private flagError(e: string): ExecResult {
        return this.fail("Failed to parse command-line flags", e);
    }
    private ask(question: string[], onAnswer: (a: string) => ExecResult): ExecResult {
        this.pending = onAnswer;
        this.waiting = question[question.length - 1] ?? "Enter a value:";
        return this.res(this.out(...question));
    }
    private branded(r: ExecResult): ExecResult {
        if (!this.tofu) return r;
        return { ...r, lines: r.lines.map((l) => ({ ...l, text: l.text.replace(/Terraform/g, "OpenTofu").replace(/\bterraform (?=[a-z-])/g, "tofu ") })) };
    }

    exec(raw: string): ExecResult {
        const cmd = raw.trim();
        if (this.pending) {
            const p = this.pending;
            this.pending = null;
            this.waiting = null;
            return this.branded(p(cmd));
        }
        if (!cmd) return this.res([]);
        this.h.log.push(cmd);
        const args = splitArgs(cmd);
        const prog = args[0];
        this.tofu = prog === "tofu";
        let r: ExecResult;
        if (prog === "terraform" || prog === "tofu") r = this.terraform(args.slice(1));
        else r = this.basic(prog, args.slice(1), cmd);
        this.h.bump();
        return this.branded(r);
    }

    completions(): string[] {
        const names = Object.keys(this.h.files);
        const addrs = this.h.state().instances.map((i) => i.addr);
        return [...names, ...addrs, "terraform", "init", "plan", "apply", "destroy", "validate", "fmt", "output", "state", "import", "workspace", "-auto-approve", "-refresh-only", "-replace=", "-var", "-var-file=", ...this.h.workspaceNames()];
    }

    // ---------- basic shell
    private basic(prog: string, args: string[], cmd: string): ExecResult {
        const h = this.h;
        switch (prog) {
            case "help":
                return this.res(HELP);
            case "clear":
                return { lines: [], clear: true };
            case "pwd":
                return this.res(this.out("/home/you/infra"));
            case "ls": {
                const all = args.includes("-a");
                const names = new Set<string>();
                for (const f of Object.keys(h.files)) {
                    if (f.startsWith(".terraform/")) continue;
                    const top = f.split("/")[0];
                    if (top.startsWith(".") && !all) continue;
                    names.add(f.includes("/") ? top + "/" : top);
                }
                if (h.init && all) names.add(".terraform/");
                if (!h.remoteBackend && h.local.default.serial > 0) names.add("terraform.tfstate");
                if (Object.keys(h.local).some((w) => w !== "default")) names.add("terraform.tfstate.d/");
                return this.res(this.out([...names].sort().join("  ") || ""));
            }
            case "cat": {
                const f = args[0];
                if (!f) return this.res(this.err(["cat: missing file name"]));
                if (f === "terraform.tfstate") {
                    if (h.remoteBackend || h.local.default.serial === 0) return this.res(this.err(["cat: terraform.tfstate: No such file or directory"]));
                    return this.res(this.out(...stateJson(h.local.default).split("\n")));
                }
                if (h.files[f] === undefined) return this.res(this.err([`cat: ${f}: No such file or directory`]));
                return this.res(this.out(...h.files[f].replace(/\n$/, "").split("\n")));
            }
            case "echo":
                return this.res(this.out(args.join(" ")));
            case "which":
                return this.res(this.out(args[0] === "terraform" ? "/usr/local/bin/terraform" : args[0] === "tofu" ? "/usr/local/bin/tofu" : ""));
            default:
                if (cmd.includes(">") || ["rm", "mv", "cp", "touch", "mkdir", "nano", "vim", "vi", "sed"].includes(prog)) return this.res(this.err([`${prog}: use the Files tab to change files in this game. Then press Save.`]));
                return this.res(this.err([`bash: ${prog}: command not found`]));
        }
    }

    // ---------- terraform
    private terraform(args: string[]): ExecResult {
        let sub = args[0];
        if (!sub || sub === "-help" || sub === "--help" || sub === "help") return this.res(HELP);
        if (sub === "-version" || sub === "--version") sub = "version";
        let rest = args.slice(1);
        if (sub === "state" || sub === "workspace") {
            const s2 = rest[0];
            if (!s2) return this.res(this.out(`Usage: terraform ${sub} <subcommand> [options] [args]`, "", sub === "state" ? "Subcommands: list, mv, pull, rm, show" : "Subcommands: delete, list, new, select, show"));
            sub = `${sub} ${s2}`;
            rest = rest.slice(1);
        }
        const spec = SPECS[sub];
        if (!spec) {
            const known = ["console", "graph", "taint", "untaint", "login", "logout", "providers", "test", "get", "metadata", "refresh", "push"];
            const first = sub.split(" ")[0];
            if (known.includes(first)) return this.res(this.out(`terraform ${first} is not part of this lab. Try: init, validate, fmt, plan, apply, destroy, output, show, state, import, workspace, force-unlock.`));
            return this.res(this.err([`Terraform has no command named "${sub}".`, "", 'To see all of Terraform\'s top-level commands, run:', "  terraform -help"]));
        }
        const fl = parseFlags(spec, rest);
        if (fl.error) return this.flagError(fl.error);
        switch (sub) {
            case "version":
                return this.res(this.out(`Terraform v${VERSION}`, "on linux_amd64", ...Object.entries(this.h.init?.providers ?? {}).map(([p, v]) => `+ provider registry.terraform.io/hashicorp/${p} v${v}`)));
            case "init":
                return this.cmdInit(fl);
            case "fmt":
                return this.cmdFmt(fl);
            case "validate":
                return this.cmdValidate(fl);
            case "plan":
            case "apply":
            case "destroy":
                return this.cmdPlanApply(sub, fl);
            case "output":
                return this.cmdOutput(fl);
            case "show":
                return this.cmdShow();
            case "import":
                return this.cmdImport(fl);
            case "state list":
            case "state show":
            case "state mv":
            case "state rm":
            case "state pull":
                return this.cmdState(sub.slice(6), fl);
            case "force-unlock":
                return this.cmdForceUnlock(fl);
            default:
                return this.cmdWorkspace(sub.slice(10), fl);
        }
    }

    // ---------- loading and checking
    private load(): { loaded: Loaded } | { error: ExecResult } {
        const cfg = loadConfig(this.h.files);
        const parse = collectDiags(cfg).filter((d) => d.syntax);
        if (parse.length) return { error: this.res(this.diags(parse)) };
        return { loaded: { cfg, root: buildTree(cfg) } };
    }

    private neededProviders(root: ModInst): string[] {
        const set = new Set<string>();
        const walk = (m: ModInst) => {
            for (const r of [...m.cfg.resources, ...m.cfg.datas]) set.add(providerOf(r.type));
            for (const p of Object.keys(m.cfg.requiredProviders)) set.add(p);
            m.children.forEach(walk);
        };
        walk(root);
        return [...set].filter((p) => p in PROVIDER_VERSIONS).sort();
    }

    private allModules(root: ModInst): { addr: string; source: string; line: number; file: string }[] {
        const out: { addr: string; source: string; line: number; file: string }[] = [];
        const walk = (m: ModInst) => {
            if (m.call) out.push({ addr: m.addr, source: m.call.source, line: m.call.line, file: m.call.file });
            m.children.forEach(walk);
        };
        walk(root);
        return out;
    }

    private backendSig(cfg: Config): { kind: "local" | "s3"; sig: string; lock: boolean } {
        const b = cfg.backend;
        if (!b || b.kind === "local") return { kind: "local", sig: "local", lock: false };
        const vals = b.attrs.map((a) => `${a.name}=${a.expr.k === "lit" ? String(a.expr.v) : "<expr>"}`).sort();
        const lock = b.attrs.some((a) => (a.name === "use_lockfile" && a.expr.k === "lit" && a.expr.v === true) || a.name === "dynamodb_table");
        return { kind: "s3", sig: `${b.kind}|${vals.join("|")}`, lock };
    }

    /** Has `terraform init` been run for this configuration? */
    private checkInit(l: Loaded, forValidate = false): Diag[] {
        const init = this.h.init;
        const ds: Diag[] = [];
        const b = this.backendSig(l.cfg);
        if (!forValidate && (init ? init.backendSig !== b.sig : b.kind !== "local")) {
            const reason = !init || init.backend === "local" ? `Initial configuration of the requested backend "${l.cfg.backend?.kind}"` : b.kind === "local" ? "Backend configuration block has changed" : "Backend configuration changed";
            ds.push({
                severity: "Error",
                summary: 'Backend initialization required, please run "terraform init"',
                detail: `Reason: ${reason}\n\nThe "backend" is the interface that Terraform uses to store state,\nperform operations, etc. If this message is showing up, it means that the\nTerraform configuration you're using is using a custom configuration for\nthe Terraform backend.\n\nChanges to backend configurations require reinitialization. This allows\nTerraform to set up the new configuration, copy existing state, etc. Run\n"terraform init" with either the "-reconfigure" or "-migrate-state" flags to\nuse the current configuration.\n\nIf the change reason above is incorrect, please verify your configuration\nhasn't changed and try again. At this point, no changes to your existing\nconfiguration or state have been made.`,
            });
            return ds;
        }
        for (const m of this.allModules(l.root)) {
            if (!init || init.modules[m.addr] !== m.source) ds.push({ severity: "Error", summary: "Module not installed", file: m.file, line: m.line, detail: 'This module is not yet installed. Run "terraform init" to install all modules required by this configuration.' });
        }
        if (ds.length) return ds;
        const missing = this.neededProviders(l.root).filter((p) => !init?.providers[p]);
        if (missing.length) {
            ds.push({
                severity: "Error",
                summary: forValidate ? "Missing required provider" : "Inconsistent dependency lock file",
                detail: forValidate
                    ? `This configuration requires provider registry.terraform.io/hashicorp/${missing[0]}, but that provider isn't available. You may be able to install it automatically by running:\n  terraform init`
                    : `The following dependency selections recorded in the lock file are inconsistent with the current configuration:\n${missing.map((p) => `  - provider registry.terraform.io/hashicorp/${p}: required by this configuration but no version is selected`).join("\n")}\n\nTo make the initial dependency selections that will initialize the dependency lock file, run:\n  terraform init`,
            });
        }
        return ds;
    }

    private lockCheck(f: Flags): SimLine[] | null {
        const h = this.h;
        if (!h.init?.lock || !h.lock) return null;
        if (f.f.get("lock")?.[0] === "false") return null;
        const l: LockInfo = h.lock;
        const lines: SimLine[] = [];
        if (f.f.has("lock-timeout")) lines.push(...this.out("Acquiring state lock. This may take a few moments..."));
        lines.push(
            ...this.err([
                "╷",
                "│ Error: Error acquiring the state lock",
                "│ ",
                "│ Error message: operation error S3: PutObject, https response error StatusCode: 412, RequestID: 5F6A8B21C3D4E5F6, api error PreconditionFailed: At least one of the pre-conditions you specified did not hold",
                "│ Lock Info:",
                `│   ID:        ${l.id}`,
                `│   Path:      ${l.path}`,
                `│   Operation: ${l.operation}`,
                `│   Who:       ${l.who}`,
                `│   Version:   ${VERSION}`,
                `│   Created:   ${l.created}`,
                "│   Info:      ",
                "│ ",
                "│ ",
                "│ Terraform acquires a state lock to protect the state from being written",
                "│ by multiple users at the same time. Please resolve the issue above and try",
                "│ again. For most commands, you can disable locking with the \"-lock=false\"",
                "│ flag, but this is not recommended.",
                "╵",
            ]),
        );
        return lines;
    }

    // ---------- init
    private cmdInit(fl: Flags): ExecResult {
        const h = this.h;
        const ld = this.load();
        if ("error" in ld) return ld.error;
        const { cfg, root } = ld.loaded;
        const lines: SimLine[] = [];
        const b = this.backendSig(cfg);
        const bk = cfg.backend;
        if (bk && bk.kind !== "local") {
            if (bk.kind !== "s3") return this.fail("Invalid backend type", `This game supports the "local" and "s3" backends. The backend ${JSON.stringify(bk.kind)} is not available here.`);
            for (const need of ["bucket", "key", "region"]) if (!bk.attrs.some((a) => a.name === need)) return this.res(this.diags([{ severity: "Error", summary: "Missing required argument", detail: `The argument ${JSON.stringify(need)} is required, but no definition was found.`, file: bk.file, line: bk.line }]));
        }
        const prev = h.init;
        const needMigrate = prev && prev.backend !== "local" && prev.backendSig !== b.sig && !fl.f.has("reconfigure") && !fl.f.has("migrate-state") && !fl.f.has("force-copy");
        if (needMigrate) return this.res(this.diags([{ severity: "Error", summary: "Backend configuration changed", detail: `A change in the backend configuration has been detected, which may require migrating existing state.\n\nIf you wish to attempt automatic migration of the state, use "terraform init -migrate-state".\nIf you wish to store the current configuration with no changes to the state, use "terraform init -reconfigure".` }]));
        for (const m of this.allModules(root)) {
            const mi = (function find(x: ModInst): ModInst | null {
                if (x.addr === m.addr) return x;
                for (const c of x.children.values()) {
                    const r = find(c);
                    if (r) return r;
                }
                return null;
            })(root);
            if (mi && mi.cfg.files.length === 0) return this.res(this.diags([{ severity: "Error", summary: "Unreadable module directory", file: m.file, line: m.line, detail: `Unable to evaluate directory symlink: lstat ${m.source}: no such file or directory\n\nThe given source directory for module.${m.addr.split(".").pop()} does not exist or has no .tf files.` }]));
        }
        lines.push(...this.out("", "Initializing the backend..."));
        const finish = (migrate: boolean): ExecResult => {
            // state moves between local and s3 when asked to
            if (migrate && (prev?.backend ?? "local") !== b.kind) {
                const from = (prev?.backend ?? "local") === "s3" ? h.remote : h.local;
                const to = b.kind === "s3" ? h.remote : h.local;
                for (const [ws, st] of Object.entries(from)) if (st.instances.length || st.serial > 0) to[ws] = cloneState(st);
                for (const ws of Object.keys(from)) from[ws] = { serial: 0, lineage: from[ws].lineage, instances: [], outputs: {} };
            }
            if (b.kind === "s3" && (!h.remote[h.workspace])) h.remote[h.workspace] = { serial: 0, lineage: `5f3c9a1e-7b2d-4c88-9e10-0000000000${h.workspace.length}1`, instances: [], outputs: {} };
            const providers: Record<string, string> = { ...(prev?.providers ?? {}) };
            const modules: Record<string, string> = {};
            const need = this.neededProviders(root);
            const mods = this.allModules(root);
            const out: SimLine[] = [...lines];
            if (b.kind === "s3" && (!prev || prev.backendSig !== b.sig)) out.push(...this.out("", `Successfully configured the backend "s3"! Terraform will automatically`, "use this backend unless the backend configuration changes."));
            if (mods.length) {
                out.push(...this.out("", "Initializing modules..."));
                for (const m of mods) {
                    modules[m.addr] = m.source;
                    out.push(...this.out(`- ${m.addr.split(".").pop()} in ${m.source.replace(/^\.\//, "")}`));
                }
            }
            out.push(...this.out("", "Initializing provider plugins..."));
            let first = !h.files[".terraform.lock.hcl"];
            const upgrade = fl.f.has("upgrade");
            for (const p of need) {
                const ver = PROVIDER_VERSIONS[p];
                const constraint = cfg.requiredProviders[p] ?? Object.values(this.collectConstraints(root, p))[0];
                if (providers[p] && !upgrade) {
                    out.push(...this.out(`- Reusing previous version of hashicorp/${p} from the dependency lock file`, `- Using previously-installed hashicorp/${p} v${providers[p]}`));
                } else {
                    out.push(...this.out(constraint ? `- Finding hashicorp/${p} versions matching "${constraint}"...` : `- Finding latest version of hashicorp/${p}...`, `- Installing hashicorp/${p} v${ver}...`, `- Installed hashicorp/${p} v${ver} (signed by HashiCorp)`));
                    providers[p] = ver;
                }
            }
            for (const p of Object.keys(providers)) if (!need.includes(p)) delete providers[p];
            h.files[".terraform.lock.hcl"] = lockFile(providers, (p) => cfg.requiredProviders[p] ?? Object.values(this.collectConstraints(root, p))[0]);
            if (need.length && first) out.push(...this.out("", "Terraform has created a lock file .terraform.lock.hcl to record the provider", "selections it made above. Include this file in your version control repository", "so that Terraform can guarantee to make the same selections by default when", 'you run "terraform init" in the future.'));
            else if (need.length) out.push(...this.out("", "Terraform has made some changes to the provider dependency selections recorded", "in the .terraform.lock.hcl file. Review those changes and commit them to your", "version control system if they represent changes you intended to make."));
            first = false;
            const rec: InitRecord = { providers, modules, backend: b.kind, backendSig: b.sig, lock: b.lock };
            h.init = rec;
            out.push(...this.out("", "Terraform has been successfully initialized!", "", 'You may now begin working with Terraform. Try running "terraform plan" to see', "any changes that are required for your infrastructure. All Terraform commands", "should now work.", "", "If you ever set or change modules or backend configuration for Terraform,", "rerun this command to reinitialize your working directory. If you forget, other", "commands will detect it and remind you to do so if necessary."));
            return this.res(out);
        };
        const fromKind = prev?.backend ?? "local";
        const hasState = Object.values(fromKind === "s3" ? h.remote : h.local).some((s) => s.instances.length > 0);
        const wantsMove = b.kind !== fromKind && hasState && !fl.f.has("reconfigure");
        if (wantsMove) {
            if (fl.f.has("force-copy")) return finish(true);
            const target = b.kind === "s3" ? "s3" : "local";
            return this.ask(
                ["", `Do you want to copy existing state to the new backend?`, `  Pre-existing state was found while migrating the previous "${fromKind}" backend to the`, `  newly configured "${target}" backend. No existing state was found in the newly`, `  configured "${target}" backend. Do you want to copy this state to the new "${target}"`, `  backend? Enter "yes" to copy and "no" to start with an empty state.`, "", "  Enter a value:"],
                (a) => {
                    if (a !== "yes" && a !== "no") return this.res(this.out("", "Error: Invalid answer. Enter yes or no."));
                    return finish(a === "yes");
                },
            );
        }
        return finish(false);
    }

    private collectConstraints(root: ModInst, p: string): Record<string, string> {
        const out: Record<string, string> = {};
        const walk = (m: ModInst) => {
            const c = m.cfg.requiredProviders[p];
            if (c) out[m.addr] = c;
            m.children.forEach(walk);
        };
        walk(root);
        return out;
    }

    // ---------- fmt
    private cmdFmt(fl: Flags): ExecResult {
        const h = this.h;
        const only = fl.pos[0];
        if (only && h.files[only] === undefined && only !== ".") return this.fail("No file or directory at " + only, `fmt: no such file or directory: ${only}`);
        const target = only && only !== "." ? only : undefined;
        const bad = unformatted(h.files, { recursive: fl.f.has("recursive"), only: target });
        if (fl.f.has("check")) return this.res(this.out(...bad));
        const lines: string[] = [];
        for (const f of bad) {
            if (fl.f.get("write")?.[0] !== "false") h.write(f, formatHcl(h.files[f]));
            if (fl.f.get("list")?.[0] !== "false") lines.push(f);
            if (fl.f.has("diff")) lines.push(`--- old/${f}`, `+++ new/${f}`);
        }
        return this.res(this.out(...lines));
    }

    // ---------- validate
    private cmdValidate(fl: Flags): ExecResult {
        const h = this.h;
        const cfg = loadConfig(h.files);
        const root = buildTree(cfg);
        const ds = validateConfig(cfg);
        const initErr = this.checkInit({ cfg, root }, true);
        const all = ds.length ? ds : initErr;
        h.memo.validateOk = all.filter((d) => d.severity === "Error").length === 0;
        if (fl.f.has("json")) {
            const errs = all.filter((d) => d.severity === "Error");
            return this.res(this.out(JSON.stringify({ format_version: "1.0", valid: errs.length === 0, error_count: errs.length, warning_count: 0, diagnostics: errs.map((d) => ({ severity: "error", summary: d.summary, detail: d.detail ?? "", ...(d.file ? { range: { filename: d.file, start: { line: d.line } } } : {}) })) }, null, 2)));
        }
        if (all.length) return this.res(this.diags(all));
        return this.res(this.out("Success! The configuration is valid.", ""));
    }

    // ---------- plan / apply / destroy
    private cmdPlanApply(sub: "plan" | "apply" | "destroy", fl: Flags): ExecResult {
        const h = this.h;
        const ld = this.load();
        if ("error" in ld) return ld.error;
        const { cfg, root } = ld.loaded;
        const initErr = this.checkInit(ld.loaded);
        if (initErr.length) return this.res(this.diags(initErr));
        const sem = validateConfig(cfg).filter((d) => d.severity === "Error");
        if (sem.length) return this.res(this.diags(sem));
        const destroy = sub === "destroy" || fl.f.has("destroy");
        const refreshOnly = fl.f.has("refresh-only");
        if (destroy && refreshOnly) return this.fail("Incompatible planning options", "The -destroy and -refresh-only options are mutually exclusive.");
        const replace = fl.f.get("replace") ?? [];
        if (replace.length && (destroy || refreshOnly)) return this.fail("Incompatible planning options", "The -replace option cannot be used together with -destroy or -refresh-only.");
        if (fl.f.get("refresh")?.[0] === "false" && refreshOnly) return this.fail("Incompatible refresh options", "Cannot skip refreshing in refresh-only mode. This setting would cause the planning operation to do nothing.");
        for (const r of replace) {
            const pa = parseAddr(r);
            if (!pa || !h.stateInst(r)) {
                const ex = h.state().instances.find((i) => i.addr === r);
                if (!ex) return this.fail("Invalid replace address", `Cannot plan to replace ${r}: no resource instance with that address is in the state. Use "terraform state list" to see the addresses.`);
            }
        }
        const lock = this.lockCheck(fl);
        if (lock) return this.res(lock);
        const cli = (fl.f.get("var") ?? []).map((v) => {
            const i = v.indexOf("=");
            return i < 0 ? { name: v, raw: "" } : { name: v.slice(0, i), raw: v.slice(i + 1) };
        });
        const badVar = (fl.f.get("var") ?? []).find((v) => !v.includes("="));
        if (badVar !== undefined) return this.fail("Invalid -var option", `The given -var option ${JSON.stringify(badVar)} is not correctly specified. Must be a variable name and value separated by an equals sign, like -var="key=value".`);
        const rv = resolveRootVars(h, cfg, { cli, files: fl.f.get("var-file") ?? [] });
        const pre: SimLine[] = [...this.diags(rv.warnings)];
        if (rv.diags.length) return this.res([...pre, ...this.diags(rv.diags)]);
        const input = fl.f.get("input")?.[0] !== "false";
        const run = (vars: Record<string, unknown>): ExecResult => this.runPlan(sub, fl, root, vars, destroy, refreshOnly, replace, pre);
        if (rv.missing.length) {
            if (!input) {
                const def = cfg.vars.find((v) => v.name === rv.missing[0])!;
                return this.res([...pre, ...this.diags([{ severity: "Error", summary: "No value for required variable", file: def.file, line: def.line, detail: `The root module input variable ${JSON.stringify(def.name)} is not set, and has no default value. Use a -var or -var-file command line argument to provide a value for this variable.` }])]);
            }
            const vars = { ...rv.vars };
            const queue = [...rv.missing];
            const next = (): ExecResult => {
                if (!queue.length) return run(vars);
                const name = queue[0];
                const def = cfg.vars.find((v) => v.name === name)!;
                return this.ask([`var.${name}`, "  Enter a value:"], (a) => {
                    const t = def.type?.k === "id" ? def.type.name : "string";
                    let value: unknown = a;
                    if (t === "number") value = Number(a);
                    else if (t === "bool") value = a === "true";
                    if (t === "number" && isNaN(Number(a))) return this.res(this.diags([{ severity: "Error", summary: "Invalid value for input variable", detail: `The given value is not suitable for var.${name} declared at ${def.file}:${def.line}: a number is required.` }]));
                    vars[name] = value;
                    queue.shift();
                    return next();
                });
            };
            return next();
        }
        return run(rv.vars);
    }

    private runPlan(sub: "plan" | "apply" | "destroy", fl: Flags, root: ModInst, vars: Record<string, unknown>, destroy: boolean, refreshOnly: boolean, replace: string[], pre: SimLine[]): ExecResult {
        const h = this.h;
        let plan: PlanResult;
        try {
            plan = makePlan(h, root, { destroy, refreshOnly, refresh: fl.f.get("refresh")?.[0] !== "false", replace, vars });
        } catch (e) {
            if (e instanceof PlanFailure) return this.res([...pre, ...this.diags(e.diags)]);
            throw e;
        }
        const lines: SimLine[] = [...pre];
        const head: string[] = [];
        for (const d of plan.dataReads) head.push(`${d.addr}: Reading...`, `${d.addr}: Read complete after 0s [id=${d.id}]`);
        head.push(...plan.refreshLines);
        if (head.length) lines.push(...this.out(...head, ""));
        const body = renderPlan(plan, { saved: sub !== "plan" });
        const planText = destroy && !plan.changes.length ? ["No changes. No objects need to be destroyed.", "", "Either you have not created any objects yet or the existing objects were", "already deleted outside of Terraform."] : body;
        lines.push(...this.out(...planText));
        h.lastPlanText = [...head, "", ...planText].join("\n");
        h.lastPlanSummary = { ...plan.counts };
        if (sub === "plan") return this.res(lines);

        const real = plan.changes.length > 0;
        const nothing = refreshOnly ? !plan.drift.length && !plan.outputs.length : !real && !plan.outputs.length;
        const doApply = (): ExecResult => this.doApply(plan, root, destroy, refreshOnly, sub === "destroy");
        if (nothing) {
            const r = doApply();
            return this.res([...lines, ...r.lines]);
        }
        if (fl.f.has("auto-approve")) {
            const r = doApply();
            return this.res([...lines, ...this.out(""), ...r.lines]);
        }
        const question = refreshOnly
            ? ["Would you like to update the Terraform state to reflect these detected changes?", "  Terraform will write these changes to the state without modifying any real infrastructure.", "  There is no undo. Only 'yes' will be accepted to confirm.", "", "  Enter a value:"]
            : sub === "destroy"
              ? ["Do you really want to destroy all resources?", "  Terraform will destroy all your managed infrastructure, as shown above.", "  There is no undo. Only 'yes' will be accepted to confirm.", "", "  Enter a value:"]
              : ["Do you want to perform these actions?", "  Terraform will perform the actions described above.", "  Only 'yes' will be accepted to approve.", "", "  Enter a value:"];
        this.pending = (a) => {
            if (a !== "yes") return this.res(this.out("", sub === "destroy" ? "Destroy cancelled." : "Apply cancelled."));
            const r = doApply();
            return { lines: [...this.out(""), ...r.lines] };
        };
        this.waiting = "Enter a value:";
        return this.res([...lines, ...this.out("", ...question)]);
    }

    private doApply(plan: PlanResult, root: ModInst, destroy: boolean, refreshOnly: boolean, destroyCmd: boolean): ExecResult {
        const h = this.h;
        if (refreshOnly) {
            applyRefreshOnly(h, plan);
            const lines = this.out("", "Apply complete! Resources: 0 added, 0 changed, 0 destroyed.");
            const st = h.state();
            if (Object.keys(st.outputs).length) lines.push(...this.out("", "Outputs:", "", ...renderOutputList(st.outputs, true)));
            return this.res(lines);
        }
        if (destroy) {
            const r = applyDestroy(h, plan);
            h.lastApply = r.events;
            return this.res(this.out(...r.events, "", destroyCmd ? `Destroy complete! Resources: ${r.destroyed} destroyed.` : `Apply complete! Resources: 0 added, 0 changed, ${r.destroyed} destroyed.`));
        }
        const r = applyPlan(h, root, plan);
        h.lastApply = r.events;
        const lines: SimLine[] = this.out(...r.events);
        if (r.diags.length) lines.push(...this.diags(r.diags));
        if (!r.failed) {
            lines.push(...this.out("", `Apply complete! Resources: ${r.added} added, ${r.changed} changed, ${r.destroyed} destroyed.`));
            const st = h.state();
            if (Object.keys(st.outputs).length) lines.push(...this.out("", "Outputs:", "", ...renderOutputList(st.outputs, true)));
        }
        return this.res(lines);
    }

    // ---------- output / show
    private cmdOutput(fl: Flags): ExecResult {
        const st = this.h.state();
        const name = fl.pos[0];
        const raw = fl.f.has("raw");
        const json = fl.f.has("json");
        if (raw && !name) return this.fail("Output name required", "You must give the name of a single output value when using the -raw option.");
        if (!name) {
            if (!Object.keys(st.outputs).length) return this.res(this.diags([{ severity: "Warning", summary: "No outputs found", detail: "The state file either has no outputs defined, or all the defined outputs are empty. Please define an output in your configuration with the `output` keyword and run `terraform refresh` for it to become available. If you are using interpolation, please verify the interpolated value is not empty. You can use the `terraform console` command to assist." }]));
            if (json) return this.res(this.out(JSON.stringify(Object.fromEntries(Object.entries(st.outputs).map(([k, v]) => [k, { sensitive: v.sensitive, type: typeof v.value === "string" ? "string" : "dynamic", value: JSON.parse(outputJson(v.value)) }])), null, 2)));
            return this.res(this.out(...renderOutputList(st.outputs, false)));
        }
        const o = st.outputs[name];
        if (!o) return this.fail(`Output "${name}" not found`, "The output variable requested could not be found in the state file. If you recently added this to your configuration, be sure to run `terraform apply`, since the state won't be updated with new output values until that command is run.");
        if (raw) {
            if (typeof o.value === "string" || typeof o.value === "number" || typeof o.value === "boolean") return this.res(this.out(String(o.value)));
            return this.fail("Unsupported value for raw output", `The -raw option only supports strings, numbers, and boolean values, but output value "${name}" is ${Array.isArray(o.value) ? "tuple" : "object"}.\n\nUse the -json option for machine-readable representations of output values that have complex types.`);
        }
        if (json) return this.res(this.out(...outputJson(o.value).split("\n")));
        return this.res(this.out(...outputText(o.value)));
    }

    private cmdShow(): ExecResult {
        const st = this.h.state();
        if (!st.instances.length) return this.res(this.out("The state file is empty. No resources are represented."));
        const lines: string[] = [];
        st.instances.forEach((i, n) => {
            if (n) lines.push("");
            lines.push(...renderStateShow(i));
        });
        if (Object.keys(st.outputs).length) lines.push("", "", "Outputs:", "", ...renderOutputList(st.outputs, false));
        return this.res(this.out(...lines));
    }

    // ---------- state commands
    private noState(): ExecResult | null {
        const st = this.h.state();
        if (st.serial === 0 && !st.instances.length) return this.res(this.err(["╷", "│ Error: No state file was found!", "│ ", "│ State management commands require a state file. Run this command in a directory", "│ where Terraform has been run or use the -state flag to point the command to a specific", "│ state location.", "╵"]));
        return null;
    }

    private matches(addr: string): Inst[] | null {
        const pa = parseAddr(addr);
        if (!pa) return null;
        return this.h.state().instances.filter((i) => i.mod === pa.mod && i.mode === pa.mode && i.type === pa.type && i.name === pa.name && (pa.key === null || i.key === pa.key));
    }

    private cmdState(sub: string, fl: Flags): ExecResult {
        const h = this.h;
        const st = h.state();
        const lk = sub === "mv" || sub === "rm" ? this.lockCheck(fl) : null;
        if (lk) return this.res(lk);
        const ns = this.noState();
        if (ns) return ns;
        if (sub === "pull") return this.res(this.out(...stateJson(st).split("\n")));
        if (sub === "list") {
            const want = fl.pos;
            const list = st.instances.filter((i) => !want.length || want.some((w) => i.addr === w || i.addr.startsWith(w + "[") || i.addr.startsWith(w + "."))).map((i) => i.addr);
            return this.res(this.out(...list));
        }
        if (sub === "show") {
            if (fl.pos.length !== 1) return this.res(this.err(["Exactly one argument expected.", "", "Usage: terraform state show [options] ADDRESS"]));
            const m = this.matches(fl.pos[0]);
            if (!m || !m.length) return this.res(this.err(["No instance found for the given address!", "", "This command requires that the address references one specific instance.", "To view the available instances, use \"terraform state list\". Please modify", "the address to reference a specific instance."]));
            return this.res(this.out(...renderStateShow(m[0])));
        }
        if (sub === "rm") {
            if (!fl.pos.length) return this.res(this.err(["At least one address is required.", "", "Usage: terraform state rm [options] ADDRESS..."]));
            const dry = fl.f.has("dry-run");
            const lines: string[] = [];
            let n = 0;
            for (const a of fl.pos) {
                const m = this.matches(a);
                if (!m || !m.length) return this.fail("Invalid target address", `No matching objects found. To view the available instances, use "terraform state list". Please modify the address to reference a specific instance.`);
                for (const i of m) {
                    lines.push(`${dry ? "Would remove" : "Removed"} ${i.addr}`);
                    n++;
                    if (!dry) st.instances = st.instances.filter((x) => x !== i);
                }
            }
            if (!dry) {
                st.serial++;
                lines.push(`Successfully removed ${n} resource instance(s).`);
            }
            return this.res(this.out(...lines));
        }
        // mv
        if (fl.pos.length !== 2) return this.res(this.err(["Exactly two arguments expected.", "", "Usage: terraform state mv [options] SOURCE DESTINATION"]));
        const [src, dst] = fl.pos;
        const ps = parseAddr(src);
        const pd = parseAddr(dst);
        if (!ps) return this.fail("Invalid source address", `Error parsing source address: ${src}`);
        if (!pd) return this.fail("Invalid target address", `Error parsing destination address: ${dst}`);
        const m = this.matches(src);
        if (!m || !m.length) return this.fail("Invalid source address", `Cannot move ${src}: does not match anything in the current state.`);
        if (ps.type !== pd.type || ps.mode !== pd.mode) return this.fail("Invalid target address", `Cannot move ${src} to ${dst}: resource types do not match.`);
        const moved = m.map((i) => {
            const key = ps.key === null ? (pd.key !== null && m.length === 1 ? pd.key : i.key) : pd.key;
            const addr = `${pd.mod ? pd.mod + "." : ""}${pd.mode === "data" ? "data." : ""}${pd.type}.${pd.name}${key === null ? "" : typeof key === "number" ? `[${key}]` : `[${JSON.stringify(key)}]`}`;
            return { i, key, addr };
        });
        for (const mv of moved) if (st.instances.some((x) => x.addr === mv.addr && !m.includes(x))) return this.fail("Invalid target address", `Cannot move ${mv.i.addr} to ${mv.addr}: the destination address is already in use in the state.`);
        const dry = fl.f.has("dry-run");
        const lines = moved.map((mv) => (dry ? `Would move "${esc(mv.i.addr)}" to "${esc(mv.addr)}"` : `Move "${esc(mv.i.addr)}" to "${esc(mv.addr)}"`));
        if (!dry) {
            for (const mv of moved) {
                mv.i.addr = mv.addr;
                mv.i.mod = pd.mod;
                mv.i.name = pd.name;
                mv.i.key = mv.key;
            }
            // anything that depended on the old block now depends on the new one
            const oldBlock = `${ps.mod ? ps.mod + "." : ""}${ps.type}.${ps.name}`;
            const newBlock = `${pd.mod ? pd.mod + "." : ""}${pd.type}.${pd.name}`;
            for (const x of st.instances) x.deps = x.deps.map((d) => (d === oldBlock ? newBlock : d));
            st.instances.sort((a, b) => cmp(a.addr, b.addr));
            st.serial++;
            lines.push(`Successfully moved ${moved.length} object(s).`);
        }
        return this.res(this.out(...lines));
    }

    // ---------- import
    private cmdImport(fl: Flags): ExecResult {
        const h = this.h;
        if (fl.pos.length !== 2) return this.res(this.err(["Error: The import command expects two arguments.", "", "Usage: terraform import [options] ADDR ID"]));
        const [addr, id] = fl.pos;
        const ld = this.load();
        if ("error" in ld) return ld.error;
        const initErr = this.checkInit(ld.loaded);
        if (initErr.length) return this.res(this.diags(initErr));
        const lk = this.lockCheck(fl);
        if (lk) return this.res(lk);
        const pa = parseAddr(addr);
        if (!pa || pa.mode !== "managed") return this.fail("Invalid address", `Error parsing resource address ${JSON.stringify(addr)}. Use something like aws_s3_bucket.name or module.net.aws_s3_bucket.name.`);
        let mi: ModInst | undefined;
        const walk = (m: ModInst) => {
            if (m.addr === pa.mod) mi = m;
            m.children.forEach(walk);
        };
        walk(ld.loaded.root);
        const block = (mi as ModInst | undefined)?.cfg.resources.find((r) => r.type === pa.type && r.name === pa.name);
        if (!block) return this.res(this.err(["╷", `│ Error: Resource address "${pa.mod ? pa.mod + "." : ""}${pa.type}.${pa.name}" does not exist in the configuration.`, "│ ", "│ Before importing this resource, please create its configuration in the root module. For example:", "│ ", `│ resource "${pa.type}" "${pa.name}" {`, "│   # (resource arguments)", "│ }", "╵"]));
        if (pa.key !== null && !block.count && !block.forEach) return this.fail("Invalid resource instance address", `Resource ${pa.type}.${pa.name} does not use count or for_each, so it cannot be imported with an index.`);
        if (pa.key === null && (block.count || block.forEach)) return this.fail("Invalid resource instance address", `Resource ${pa.type}.${pa.name} uses ${block.count ? "count" : "for_each"}, so the address needs an index, for example '${pa.type}.${pa.name}[${block.count ? 0 : '"key"'}]'.`);
        const def = resDef(pa.type)!;
        if (!def.importable) return this.fail("Resource not importable", `${pa.type} does not support import in this game (real providers document the import ID for each resource).`);
        const full = `${pa.mod ? pa.mod + "." : ""}${pa.type}.${pa.name}${pa.key === null ? "" : typeof pa.key === "number" ? `[${pa.key}]` : `[${JSON.stringify(pa.key)}]`}`;
        if (h.stateInst(full)) return this.fail("Resource already managed by Terraform", `Terraform is already managing a remote object for ${full}. To import to this address you must first remove the existing object from the state.`);
        const obj = h.cloud.get(pa.type, id);
        const lines = this.out(`${full}: Importing from ID ${JSON.stringify(id)}...`);
        if (!obj) return this.res([...lines, ...this.err(["╷", "│ Error: Cannot import non-existent remote object", "│ ", `│ While attempting to import an existing object to "${full}", the provider detected that no object exists with the given id. Only pre-existing objects can be imported; check that the id is correct and that it is associated with the provider's configured region or endpoint, or use "terraform apply" to create a new remote object for this resource.`, "╵"])]);
        if ([...h.state().instances].some((i) => i.type === pa.type && String(i.attrs.id) === id)) return this.fail("Resource already managed by Terraform", `The object ${id} is already managed at another address in this state.`);
        const st = h.state();
        st.instances.push({ addr: full, mode: "managed", type: pa.type, name: pa.name, mod: pa.mod, key: pa.key, attrs: cloneVal(obj), deps: [] });
        st.instances.sort((a, b) => cmp(a.addr, b.addr));
        st.serial++;
        lines.push(...this.out(`${full}: Import prepared!`, `  Prepared ${pa.type} for import`, `${full}: Refreshing state... [id=${id}]`, "", "Import successful!", "", "The resources that were imported are shown above. These resources are now in", "your Terraform state and will henceforth be managed by Terraform."));
        return this.res(lines);
    }

    // ---------- locks and workspaces
    private cmdForceUnlock(fl: Flags): ExecResult {
        const h = this.h;
        const id = fl.pos[0];
        if (!id) return this.res(this.err(["Expected a single argument: LOCK_ID", "", "Usage: terraform force-unlock LOCK_ID"]));
        if (!h.remoteBackend || !h.init?.lock) return this.fail("Failed to unlock state", "Local state cannot be unlocked by another process.");
        if (!h.lock) return this.fail("Failed to unlock state", `Lock ID ${JSON.stringify(id)} does not match any lock: the state is not locked.`);
        if (h.lock.id !== id) return this.fail("Failed to unlock state", `Lock ID ${JSON.stringify(id)} does not match existing lock ID ${JSON.stringify(h.lock.id)}`);
        const done = (): ExecResult => {
            h.lock = null;
            h.memo["forceUnlocked"] = true;
            return this.res(this.out("Terraform state has been successfully unlocked!", "", "The state has been unlocked, and Terraform commands should now be able to", "obtain a new lock on the remote state."));
        };
        if (fl.f.has("force")) return done();
        return this.ask(["Do you really want to force-unlock?", "  Terraform will remove the lock on the remote state.", "  This will allow local Terraform commands to modify this state, even though it", "  may be still be in use. Only 'yes' will be accepted to confirm.", "", "  Enter a value:"], (a) => (a === "yes" ? done() : this.res(this.out("", "force-unlock cancelled."))));
    }

    private cmdWorkspace(sub: string, fl: Flags): ExecResult {
        const h = this.h;
        const name = fl.pos[0];
        const names = h.workspaceNames();
        switch (sub) {
            case "show":
                return this.res(this.out(h.workspace));
            case "list":
                return this.res(this.out(...names.map((n) => `${n === h.workspace ? "*" : " "} ${n}`), ""));
            case "new": {
                if (!name) return this.res(this.err(["Expected a single argument: NAME.", "", "Usage: terraform workspace new [OPTIONS] NAME"]));
                if (!/^[A-Za-z0-9_.-]+$/.test(name)) return this.fail("Invalid workspace name", `The workspace name ${JSON.stringify(name)} is not allowed. Use letters, digits, dashes, underscores and dots.`);
                if (names.includes(name)) return this.fail("Workspace already exists", `Workspace ${JSON.stringify(name)} already exists`);
                const lk = this.lockCheck(fl);
                if (lk) return this.res(lk);
                h.states()[name] = { serial: 0, lineage: `5f3c9a1e-7b2d-4c88-9e10-${String(names.length + 1).padStart(12, "0")}`, instances: [], outputs: {} };
                h.workspace = name;
                return this.res(this.out(`Created and switched to workspace "${name}"!`, "", "You're now on a new, empty workspace. Workspaces isolate their state,", 'so if you run "terraform plan" Terraform will not see any existing state', "for this configuration."));
            }
            case "select":
                if (!name) return this.res(this.err(["Expected a single argument: NAME.", "", "Usage: terraform workspace select NAME"]));
                if (!names.includes(name)) return this.fail(`Workspace "${name}" doesn't exist.`, 'You can create this workspace with the "new" subcommand.');
                h.workspace = name;
                return this.res(this.out(`Switched to workspace "${name}".`));
            default: {
                if (!name) return this.res(this.err(["Expected a single argument: NAME.", "", "Usage: terraform workspace delete [OPTIONS] NAME"]));
                if (name === "default") return this.fail("Cannot delete the default workspace", "The default workspace cannot be deleted.");
                if (!names.includes(name)) return this.fail(`Workspace "${name}" doesn't exist.`, "You cannot delete a workspace that does not exist.");
                if (name === h.workspace) return this.fail(`Workspace "${name}" is your active workspace.`, "You cannot delete the currently active workspace. Please switch to another workspace and try again.");
                const st = h.states()[name];
                if (st.instances.length && !fl.f.has("force")) return this.fail(`Workspace "${name}" is not empty.`, `Deleting "${name}" can result in dangling resources: resources that exist but are no longer manageable by Terraform. Please destroy these resources first.  If you want to delete this workspace anyway and risk dangling resources, use the '-force' flag.`);
                delete h.states()[name];
                return this.res(this.out(`Deleted workspace "${name}"!`));
            }
        }
    }
}

function collectDiags(cfg: Config): Diag[] {
    return [...cfg.diags, ...Object.values(cfg.children).flatMap(collectDiags)];
}

function lockFile(providers: Record<string, string>, constraint: (p: string) => string | undefined): string {
    const parts = ['# This file is maintained automatically by "terraform init".', "# Manual edits may be lost in future updates.", ""];
    for (const p of Object.keys(providers).sort()) {
        const c = constraint(p);
        parts.push(`provider "registry.terraform.io/hashicorp/${p}" {`, `  version     = "${providers[p]}"`, ...(c ? [`  constraints = "${c}"`] : []), "  hashes = [", '    "h1:simulated-hash-for-this-game=",', "  ]", "}", "");
    }
    return parts.join("\n");
}
