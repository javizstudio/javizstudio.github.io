// The terminal: npx wrangler ..., npx supabase ..., curl, npm run build and a few basics.

import type { SimLine } from "../components/sim/types";
import { ACCOUNT_EMAIL, PROJECT_REF, WORKER_NAME } from "./consts";
import { build, err, info, out, pagesDeploy, siteFetch, type ExecResult, type LaunchHost, workerUrlOf } from "./host";
import { lsApi } from "./lemon";
import { dbPushRemote, migrationNew, restFetch } from "./supabase";
import { workerDeploy, workerFetch } from "./worker";

export const HELP: SimLine[] = [
    info("Commands you can use here:"),
    out("  npm run build                         build the site into out/"),
    out("  npx wrangler login | whoami | deploy | tail | secret put NAME | secret list"),
    out("  npx wrangler pages project create NAME --production-branch main"),
    out("  npx wrangler pages deploy DIR --project-name NAME [--branch BRANCH]"),
    out("  npx wrangler pages deployment list --project-name NAME"),
    out("  npx supabase login | init | link --project-ref REF | migration new NAME | db push --remote"),
    out("  curl URL [-X METHOD] [-H 'Name: value'] [-d 'body'] [-i]"),
    out("  ls [folder]   cat FILE   grep -r TEXT FOLDER   clear"),
    info("Edit files in the Files tab. Dashboards (Cloudflare, Supabase, Lemon Squeezy) are in the Services tab."),
];

function tokenize(line: string): string[] {
    const out: string[] = [];
    let cur = "";
    let quote = "";
    let has = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quote) {
            if (ch === quote) quote = "";
            else if (ch === "\\" && quote === '"' && i + 1 < line.length) cur += line[++i];
            else cur += ch;
        } else if (ch === '"' || ch === "'") {
            quote = ch;
            has = true;
        } else if (/\s/.test(ch)) {
            if (cur || has) out.push(cur);
            cur = "";
            has = false;
        } else if (ch === "\\" && line[i + 1] === "\n") i++;
        else cur += ch;
    }
    if (cur || has) out.push(cur);
    return out;
}

function splitPipe(line: string): string[] {
    const parts: string[] = [];
    let cur = "";
    let quote = "";
    for (const ch of line) {
        if (quote) {
            cur += ch;
            if (ch === quote) quote = "";
        } else if (ch === '"' || ch === "'") {
            quote = ch;
            cur += ch;
        } else if (ch === "|") {
            parts.push(cur.trim());
            cur = "";
        } else cur += ch;
    }
    parts.push(cur.trim());
    return parts;
}

function parseArgs(args: string[]): { pos: string[]; flags: Record<string, string | true> } {
    const pos: string[] = [];
    const flags: Record<string, string | true> = {};
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a.startsWith("--")) {
            const eq = a.indexOf("=");
            if (eq > 0) flags[a.slice(2, eq)] = a.slice(eq + 1);
            else if (args[i + 1] !== undefined && !args[i + 1].startsWith("-") && !["remote", "yes", "device", "force", "linked", "local", "json"].includes(a.slice(2))) flags[a.slice(2)] = args[++i];
            else flags[a.slice(2)] = true;
        } else pos.push(a);
    }
    return { pos, flags };
}

const strFlag = (f: string | true | undefined) => (typeof f === "string" ? f : undefined);

export class LaunchShell {
    pending: { kind: "secret"; name: string } | null = null;
    constructor(public h: LaunchHost) {}

    exec(raw: string): ExecResult {
        const h = this.h;
        h.pass(2);
        if (this.pending) {
            const { name } = this.pending;
            this.pending = null;
            return { echo: "***", lines: this.putSecret(name, raw.trim()) };
        }
        const line = raw.trim();
        const segs = splitPipe(line);
        let stdin: string | undefined;
        let cmdLine = line;
        if (segs.length === 2) {
            const first = tokenize(segs[0]);
            if (first[0] !== "echo" && first[0] !== "printf") return { lines: [err("Only echo VALUE | command is supported here.")] };
            stdin = first.slice(1).join(" ");
            cmdLine = segs[1];
        } else if (segs.length > 2) return { lines: [err("Only one | is supported here.")] };
        const t = tokenize(cmdLine);
        if (t.length === 0) return { lines: [] };
        if (t[0] === "clear") return { lines: [], clear: true };
        if (t[0] === "help") return { lines: HELP };
        if (t[0] === "pwd") return { lines: [out("~/javiz-games")] };
        if (t[0] === "echo") return { lines: [out(t.slice(1).join(" "))] };
        if (t[0] === "ls") return { lines: this.ls(t.slice(1)) };
        if (t[0] === "cat") return { lines: this.cat(t.slice(1)) };
        if (t[0] === "grep") return { lines: this.grep(t.slice(1)) };
        if (t[0] === "curl") return { lines: this.curl(t.slice(1)) };
        if (t[0] === "npm") return { lines: this.npm(t.slice(1)) };
        let rest = t;
        if (t[0] === "npx") rest = t.slice(1).filter((a) => a !== "--yes" && a !== "-y");
        if (/^wrangler(@\S+)?$/.test(rest[0] ?? "")) return { lines: this.wrangler(rest.slice(1), stdin) };
        if (/^supabase(@\S+)?$/.test(rest[0] ?? "")) return { lines: this.supabase(rest.slice(1)) };
        if (rest[0] === "next" && rest[1] === "build") return { lines: build(h).lines };
        return { lines: [err(`${t[0]}: command not found in this simulator. Type help to see what works.`)] };
    }

    completions(): string[] {
        return [...Object.keys(this.h.files), ...this.h.listDir(".")];
    }

    // ---------- basics ----------
    private ls(args: string[]): SimLine[] {
        const target = args.filter((a) => !a.startsWith("-"))[0] ?? ".";
        if (!this.h.isDir(target)) return [err(`ls: cannot access '${target}': No such file or directory`)];
        return [out(this.h.listDir(target).join("  "))];
    }

    private cat(args: string[]): SimLine[] {
        if (!args[0]) return [err("cat: missing file name")];
        const f = this.h.files[args[0].replace(/^\.\//, "")];
        if (f === undefined) return [err(`cat: ${args[0]}: No such file or directory`)];
        return f.split("\n").map((l) => out(l));
    }

    private grep(args: string[]): SimLine[] {
        const flags = args.filter((a) => a.startsWith("-")).join("");
        const pos = args.filter((a) => !a.startsWith("-"));
        if (pos.length < 2) return [err("usage: grep [-r] [-i] [-l] TEXT FOLDER")];
        let re: RegExp;
        try {
            re = new RegExp(pos[0], flags.includes("i") ? "i" : "");
        } catch {
            re = new RegExp(pos[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
        }
        const root = pos[1].replace(/^\.\//, "").replace(/\/$/, "");
        const lines: SimLine[] = [];
        for (const [path, text] of Object.entries(this.h.files)) {
            if (root !== "." && path !== root && !path.startsWith(`${root}/`)) continue;
            if (path.startsWith(".next/") && root !== ".next") continue;
            const hits = text.split("\n").filter((l) => re.test(l));
            if (hits.length === 0) continue;
            if (flags.includes("l")) lines.push(out(path));
            else for (const l of hits) lines.push(out(`${path}:${l.trim().slice(0, 140)}`));
        }
        return lines.length ? lines : [info("(no matches)")];
    }

    private npm(args: string[]): SimLine[] {
        if (args[0] === "run" && args[1] === "build") return build(this.h).lines;
        if (args[0] === "install" || args[0] === "i") return [out("up to date (the simulator has already installed everything).")];
        return [err("In this simulator only  npm run build  does something.")];
    }

    // ---------- wrangler ----------
    private needLogin(): SimLine[] | null {
        return this.h.cf.loggedIn ? null : [err("✘ [ERROR] You are not logged in. Run npx wrangler login first.")];
    }

    private wrangler(args: string[], stdin?: string): SimLine[] {
        const h = this.h;
        const { pos, flags } = parseArgs(args);
        const [a, b, c] = pos;
        if (a === "login") {
            h.cf.loggedIn = true;
            h.bump();
            return [out(" ⛅️ wrangler 4 (simulated)"), out("Attempting to login via OAuth..."), out("Opening a link in your default browser: https://dash.cloudflare.com/oauth2/auth?..."), out("Successfully logged in.")];
        }
        if (a === "logout") {
            h.cf.loggedIn = false;
            return [out("Successfully logged out.")];
        }
        if (a === "whoami") return h.cf.loggedIn ? [out(`👋 You are logged in with an OAuth Token, associated with the email ${ACCOUNT_EMAIL}.`)] : [out("You are not authenticated. Please run `wrangler login`.")];
        if (a === "pages") {
            const nl = this.needLogin();
            if (nl) return nl;
            if (b === "project" && c === "create") return this.pagesCreate(pos[3], strFlag(flags["production-branch"]));
            if (b === "project" && c === "list") {
                const p = h.cf.project;
                return p ? [out("Project Name | Project Domains | Last Modified"), out(`${p.name} | ${p.name}.pages.dev${p.domains.filter((d) => d.status === "active").map((d) => `, ${d.name}`).join("")} | just now`)] : [out("No projects found.")];
            }
            if (b === "deploy") return pagesDeploy(h, c ?? ".", strFlag(flags["project-name"]), strFlag(flags.branch)).lines;
            if (b === "deployment" && c === "list") {
                const p = h.cf.project;
                if (!p || p.name !== strFlag(flags["project-name"])) return [err("✘ [ERROR] Project not found. The specified project name does not match any of your existing projects. [code: 8000007]")];
                return [out("Id        Environment  Branch  Deployment"), ...[...p.deployments].reverse().map((d) => out(`${d.id}  ${d.env.padEnd(11)}  ${d.branch.padEnd(6)}  ${d.url}`))];
            }
            return [err(`✘ [ERROR] Unknown pages command: ${pos.slice(1).join(" ")}`), info("Try: pages project create, pages deploy, pages deployment list")];
        }
        if (a === "deploy") {
            const r = workerDeploy(h);
            return r.lines;
        }
        if (a === "dev") return [out("⎔ Starting local server..."), out("[wrangler:info] Ready on http://localhost:8787"), info("(The simulator stops it right away. A real wrangler dev keeps running; press x to quit. Put local secrets in .dev.vars.)")];
        if (a === "secret") {
            const nl = this.needLogin();
            if (nl) return nl;
            if (b === "list") return h.cf.worker ? [out("["), ...Object.keys(h.cf.secrets).map((n, i, all) => out(`  {\n    "name": "${n}",\n    "type": "secret_text"\n  }${i < all.length - 1 ? "," : ""}`)), out("]")] : [err(`✘ [ERROR] There doesn't seem to be a Worker called "${WORKER_NAME}". Deploy it first with npx wrangler deploy.`)];
            if (b === "put") {
                if (!c) return [err("✘ [ERROR] Not enough non-option arguments: got 1, need at least 2. Usage: wrangler secret put <KEY>")];
                if (!h.cf.worker) return [err(`✘ [ERROR] There doesn't seem to be a Worker called "${WORKER_NAME}". Deploy it first with npx wrangler deploy.`)];
                if (stdin !== undefined) return this.putSecret(c, stdin);
                this.pending = { kind: "secret", name: c };
                return [out("? Enter a secret value:"), info("Type the value and press Enter. It will be hidden (shown as ***).")];
            }
            return [err(`✘ [ERROR] Unknown secret command: ${b ?? ""}`), info("Try: secret put NAME, secret list")];
        }
        if (a === "tail") {
            const nl = this.needLogin();
            if (nl) return nl;
            if (!h.cf.worker) return [err(`✘ [ERROR] There doesn't seem to be a Worker called "${WORKER_NAME}". Deploy it first with npx wrangler deploy.`)];
            h.flags.tailRan = true;
            const recent = h.cf.logs.slice(-24);
            h.flags.tailLines = recent.filter((l) => !l.startsWith(" ")).length;
            return [out(" ⛅️ wrangler 4 (simulated)"), out("Successfully created tail, expires at " + new Date(Date.parse(h.stamp()) + 4 * 3600 * 1000).toISOString()), out(`Connected to ${h.cf.worker.name}, waiting for logs...`), ...recent.map((l) => (l.includes("(error)") ? err(l) : out(l))), info("(The simulator prints the recent requests and stops. The real wrangler tail keeps running until you press Ctrl+C.)")];
        }
        return [err(`✘ [ERROR] Unknown argument: ${a ?? ""}`), info("Try: login, whoami, pages ..., deploy, dev, secret put, secret list, tail")];
    }

    private pagesCreate(name: string | undefined, branch: string | undefined): SimLine[] {
        const h = this.h;
        if (!name) return [err("✘ [ERROR] Not enough non-option arguments: got 0, need at least 1. Usage: wrangler pages project create <PROJECT-NAME>")];
        if (h.cf.project) return [err("✘ [ERROR] A project with that name already exists. [code: 8000002]")];
        h.cf.project = { name, productionBranch: branch ?? "main", deployments: [], domains: [], analytics: false };
        h.bump();
        return [out(`✨ Successfully created the '${name}' project. It will be available at https://${name}.pages.dev/ once you create your first deployment.`), out("To deploy a folder of assets, run 'wrangler pages deploy [directory]'.")];
    }

    private putSecret(name: string, value: string): SimLine[] {
        const h = this.h;
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return [err("✘ [ERROR] Secret names can only contain letters, numbers and underscores.")];
        if (!value) return [err("✘ [ERROR] The secret value cannot be empty.")];
        h.cf.secrets[name] = value;
        h.pass(2);
        h.bump();
        return [out(`🌀 Creating the secret for script ${h.cf.worker?.name ?? WORKER_NAME}`), out(`✨ Success! Uploaded secret ${name}`)];
    }

    // ---------- supabase ----------
    private supabase(args: string[]): SimLine[] {
        const h = this.h;
        const { pos, flags } = parseArgs(args);
        const [a, b] = pos;
        if (a === "login") {
            h.sb.cli.loggedIn = true;
            h.bump();
            return [out("Hello from Supabase! Press Enter to open browser and login automatically."), out("Here is your login link in case browser did not open https://supabase.com/dashboard/cli/login?session_id=..."), out("You are now logged in. Happy coding!")];
        }
        if (a === "logout") {
            h.sb.cli.loggedIn = false;
            return [out("Logged out.")];
        }
        if (a === "init") {
            if (h.files["supabase/config.jsonc"] !== undefined) return [err("Error: supabase/config.jsonc already exists. Use --force to overwrite.")];
            h.write("supabase/config.jsonc", `// For detailed configuration reference documentation, visit:\n// https://supabase.com/docs/guides/local-development/cli/config\n{\n    "project_id": "javiz-games"\n}\n`);
            return [out("Finished supabase init.")];
        }
        if (a === "link") {
            if (!h.sb.cli.loggedIn) return [err("You need to be logged in. Run supabase login first.")];
            const ref = strFlag(flags["project-ref"]) ?? b;
            if (!ref) return [err("Pass the project reference: supabase link --project-ref <ref>"), info(`Find it in the dashboard URL or Project Settings. Yours is ${PROJECT_REF}.`)];
            if (!h.sb.project || ref !== h.sb.project.ref) return [err('Unexpected error retrieving remote project status: {"message":"Forbidden resource"}'), info("Check the project reference. It is the 20-letter id in your project URL.")];
            h.sb.cli.linkedRef = ref;
            h.bump();
            return [out("Finished supabase link.")];
        }
        if (a === "migration" && b === "new") {
            if (!pos[2]) return [err("Error: accepts 1 arg(s), received 0. Usage: supabase migration new <migration name>")];
            return migrationNew(h, pos[2]);
        }
        if (a === "db" && b === "push") {
            const remote = flags.remote !== undefined || flags.linked !== undefined;
            if (!remote)
                return [
                    out("Pushing to the local database."),
                    info(h.sb.cli.linkedRef ? `Hint: this folder is linked to ${h.sb.cli.linkedRef}. Add --remote to push there. (Older CLI versions used --linked.)` : "Hint: add --remote to push to your hosted project (after supabase link)."),
                    err("failed to connect to the local database. Is it running? supabase start needs Docker, which this simulator does not have."),
                ];
            if (!h.sb.cli.loggedIn) return [err("You need to be logged in. Run supabase login first.")];
            if (!h.sb.cli.linkedRef) return [err("Cannot find project ref. Have you run supabase link?")];
            const lines: SimLine[] = flags.linked !== undefined ? [info("Warning: --linked is deprecated. Use --remote.")] : [];
            return [...lines, ...dbPushRemote(h).lines];
        }
        if (a === "start" || a === "stop" || a === "status" || a === "test") return [info("This needs Docker and a local Postgres. The simulator skips it: use db push --remote against the hosted project.")];
        return [err(`Error: unknown command "${a ?? ""}" for "supabase"`), info("Try: login, init, link --project-ref REF, migration new NAME, db push --remote")];
    }

    // ---------- curl ----------
    private curl(args: string[]): SimLine[] {
        const h = this.h;
        let method = "";
        let body = "";
        let include = false;
        const headers: Record<string, string> = {};
        let urlText = "";
        for (let i = 0; i < args.length; i++) {
            const a = args[i];
            if (a === "-X" || a === "--request") method = (args[++i] ?? "").toUpperCase();
            else if (a === "-H" || a === "--header") {
                const hv = args[++i] ?? "";
                const k = hv.indexOf(":");
                if (k > 0) headers[hv.slice(0, k).trim().toLowerCase()] = hv.slice(k + 1).trim();
            } else if (a === "-d" || a === "--data" || a === "--data-raw" || a === "--data-binary") body = args[++i] ?? "";
            else if (a === "-i" || a === "--include") include = true;
            else if (a.startsWith("-")) continue;
            else urlText = a;
        }
        if (!urlText) return [err("curl: try 'curl --help' for more information")];
        if (!method) method = body ? "POST" : "GET";
        let u: URL;
        try {
            u = new URL(/^https?:\/\//.test(urlText) ? urlText : `https://${urlText}`);
        } catch {
            return [err(`curl: (3) URL rejected: ${urlText}`)];
        }
        const query = Object.fromEntries(u.searchParams.entries());
        let status = 200;
        let text = "";
        let ctype = "application/json";
        if (u.hostname === "api.lemonsqueezy.com") {
            if (u.protocol !== "https:") return [err("(simulator) Lemon Squeezy only answers over HTTPS. Use https://api.lemonsqueezy.com")];
            const r = lsApi(h, { method, path: u.pathname, headers, body });
            if ("refused" in r) return [err(`(simulator) ${r.refused}`)];
            ctype = "application/vnd.api+json";
            status = r.status;
            text = JSON.stringify(r.body);
        } else if (u.hostname === `${PROJECT_REF}.supabase.co` && u.pathname.startsWith("/rest/v1/")) {
            let parsed: unknown;
            if (body) {
                try {
                    parsed = JSON.parse(body);
                } catch {
                    return [err("curl: the -d body is not valid JSON. Wrap it in single quotes.")];
                }
            }
            const r = restFetch(h, method, u.pathname.slice("/rest/v1/".length), query, headers, parsed);
            status = r.status;
            text = r.body === null ? "" : JSON.stringify(r.body);
        } else if (u.hostname === `${h.cf.worker?.name ?? WORKER_NAME}.javiz.workers.dev` || u.hostname.endsWith(".workers.dev")) {
            if (workerUrlOf(h) !== `${u.protocol}//${u.host}`) return [err(`curl: (6) Could not resolve host: ${u.host}`)];
            const r = workerFetch(h, { method, path: u.pathname, headers, body });
            status = r.status;
            text = r.body;
            ctype = text.startsWith("{") ? "application/json" : "text/plain";
        } else {
            const site = siteFetch(h, u.hostname, u.pathname);
            if (!site) return [err(`curl: (6) Could not resolve host: ${u.hostname}`)];
            status = site.status;
            text = site.body;
            ctype = "text/html";
        }
        const lines: SimLine[] = [];
        if (include) lines.push(out(`HTTP/2 ${status}`), out(`content-type: ${ctype}`), out(""));
        else if (status >= 300 || text === "") lines.push(info(`(HTTP ${status}${text === "" ? ", empty body" : ""})`));
        if (text) lines.push(...text.split("\n").map((l) => out(l)));
        return lines;
    }
}
