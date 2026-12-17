// The learner's whole world: the project folder, a Cloudflare account, a Supabase project and a Lemon Squeezy store.
// Everything is plain data, so the missions and tests can look at it. Nothing here touches the network.

import type { SimLine } from "../components/sim/types";
import { parseDotenv } from "./analyze";
import { SIM_NOW, WORKERS_SUBDOMAIN } from "./consts";
import { emptyDb, type Db } from "./sql";
import { starterFiles } from "./templates";

export type ExecResult = { lines: SimLine[]; clear?: boolean; echo?: string };

export type User = { id: string; email: string; name: string; token: string };
export type Deployment = { id: string; n: number; env: "production" | "preview"; branch: string; url: string; aliasUrl?: string; dir: string; bundle: Record<string, string>; analytics: boolean };
export type Domain = { name: string; status: "pending" | "active"; note: string };
export type PagesProject = { name: string; productionBranch: string; deployments: Deployment[]; domains: Domain[]; analytics: boolean };
export type WorkerDeployed = { name: string; source: string; vars: Record<string, string>; deployedAt: string; version: number };

export type Product = { id: string; name: string; status: "draft" | "published"; testMode: boolean };
export type Variant = { id: string; productId: string; name: string; kind: "one_time" | "subscription"; price: number; interval?: "month" | "year"; slug: string; testMode: boolean };
export type LsWebhook = { id: string; url: string; events: string[]; secret: string; testMode: boolean };
export type Order = { id: string; identifier: string; email: string; name: string; status: "paid" | "refunded"; refunded: boolean; testMode: boolean; variantId: string; productId: string; productName: string; variantName: string; total: number; customData: Record<string, string> };
export type Attempt = { n: number; status: number; at: string; note: string };
export type Delivery = { id: number; webhookId: string; event: string; orderId: string; body: string; signature: string; attempts: Attempt[]; kind: "event" | "resend" | "tampered" };

export class LaunchHost {
    files: Record<string, string> = starterFiles();
    version = 0;
    clock = 0;
    /** Things that happened, for the missions to check ("a forged request was rejected", "tail was run"...) */
    flags: Record<string, number | boolean> = {};

    cf = {
        loggedIn: false,
        project: null as PagesProject | null,
        worker: null as WorkerDeployed | null,
        secrets: {} as Record<string, string>,
        logs: [] as string[],
        deploySeq: 0,
    };

    sb = {
        project: null as null | { name: string; ref: string; url: string; keys: { publishable: string; secret: string }; revoked: string[]; keySeq: number },
        cli: { loggedIn: false, linkedRef: null as string | null },
        db: emptyDb() as Db,
        applied: [] as string[],
        users: [] as User[],
        session: null as string | null,
        migSeq: 0,
    };

    ls = {
        testMode: true,
        products: [] as Product[],
        variants: [] as Variant[],
        apiKeys: [] as string[],
        webhooks: [] as LsWebhook[],
        orders: [] as Order[],
        deliveries: [] as Delivery[],
        seq: 0,
        deliverySeq: 0,
    };

    bump() {
        this.version++;
    }
    /** Each command takes a few simulated seconds. */
    pass(sec = 3) {
        this.clock += sec;
    }
    stamp(): string {
        return new Date(SIM_NOW + this.clock * 1000).toISOString();
    }
    localStamp(): string {
        return new Date(SIM_NOW + this.clock * 1000).toLocaleString("en-US", { timeZone: "UTC" });
    }
    write(path: string, text: string) {
        this.files[path] = text;
        this.bump();
    }
    remove(path: string) {
        delete this.files[path];
        this.bump();
    }
    flag(name: string): number {
        return Number(this.flags[name] ?? 0);
    }
    inc(name: string) {
        this.flags[name] = this.flag(name) + 1;
    }
    env(): Record<string, string> {
        return parseDotenv(this.files[".env"] ?? "");
    }
    /** Files you edit (the generated out/ and .next/ folders are hidden from the Files tab) */
    sourceFiles(): Record<string, string> {
        return Object.fromEntries(Object.entries(this.files).filter(([k]) => !k.startsWith("out/") && !k.startsWith(".next/")));
    }
    listDir(path: string): string[] {
        const dir = path.replace(/^\.\//, "").replace(/\/$/, "");
        const prefix = dir === "." || dir === "" ? "" : `${dir}/`;
        const names = new Set<string>();
        for (const f of Object.keys(this.files)) if (f.startsWith(prefix)) names.add(f.slice(prefix.length).split("/")[0] + (f.slice(prefix.length).includes("/") ? "/" : ""));
        return [...names].sort();
    }
    isDir(path: string): boolean {
        const dir = path.replace(/^\.\//, "").replace(/\/$/, "");
        return dir === "." || dir === "" || Object.keys(this.files).some((f) => f.startsWith(`${dir}/`));
    }
}

export const hash8 = (n: number) => (Math.imul(n + 7, 0x9e3779b1) >>> 0).toString(16).padStart(8, "0");
export const workerUrlOf = (h: LaunchHost) => `https://${h.cf.worker?.name ?? "launch-api"}.${WORKERS_SUBDOMAIN}.workers.dev`;

export const info = (text: string): SimLine => ({ kind: "info", text });
export const out = (text: string): SimLine => ({ kind: "out", text });
export const err = (text: string): SimLine => ({ kind: "err", text });

// ---------- building the site ----------
const INDEX_HTML = `<!DOCTYPE html><html><head><title>Javiz Games</title></head><body><h1>Javiz Games</h1><script src="/_next/static/chunks/app.js"></script></body></html>`;

export function build(h: LaunchHost): { ok: boolean; lines: SimLine[] } {
    const lines: SimLine[] = [];
    if (!h.files["package.json"]) return { ok: false, lines: [err("npm error enoent Could not read package.json. Are you in the project folder?")] };
    const env = h.env();
    let code = "";
    for (const [path, text] of Object.entries(h.files)) {
        if (!path.startsWith("app/") || !/\.tsx?$/.test(path) || path.endsWith("page.tsx")) continue;
        // Next.js swaps process.env.NEXT_PUBLIC_X for its value while building. Other variables are not available in the browser.
        const inlined = text.replace(/process\.env\.([A-Z0-9_]+)/g, (_m, k: string) => (k.startsWith("NEXT_PUBLIC_") && env[k] !== undefined ? JSON.stringify(env[k]) : "undefined"));
        code += `// ${path}\n${inlined}\n`;
    }
    for (const k of Object.keys(h.files)) if (k.startsWith("out/") || k.startsWith(".next/")) delete h.files[k];
    h.files[".next/BUILD_ID"] = "sim-build";
    h.files[".next/server/app/index.html"] = INDEX_HTML;
    lines.push(out("> javiz-games@ build"), out("> next build"), out(""), out("▲ Next.js (simulated build)"), out("   Creating an optimized production build ..."), out("✓ Compiled successfully"), out("✓ Generating static pages (3/3)"));
    if (/output:\s*["']export["']/.test(h.files["next.config.ts"] ?? "")) {
        h.files["out/index.html"] = INDEX_HTML;
        h.files["out/404.html"] = "<!DOCTYPE html><html><body>Page not found</body></html>";
        h.files["out/_next/static/chunks/app.js"] = code;
        lines.push(out(""), out("Route (app)"), out("┌ ○ /"), out("└ ○ /_not-found"), out(""), out("○  (Static)  prerendered as static content"), info("📦 Static site written to the out/ folder."));
    } else {
        lines.push(info('⚠ next.config.ts has no output: "export", so Next.js did not write an out/ folder.'));
    }
    h.bump();
    return { ok: true, lines };
}

// ---------- Cloudflare Pages ----------
const normDir = (d: string) => d.replace(/^\.\//, "").replace(/\/+$/, "") || ".";

export function pagesDeploy(h: LaunchHost, dirArg: string, projectName: string | undefined, branchArg?: string): { ok: boolean; lines: SimLine[]; deployment?: Deployment } {
    if (!h.cf.loggedIn) return { ok: false, lines: [err("✘ [ERROR] You are not logged in. Run npx wrangler login first.")] };
    if (!projectName) return { ok: false, lines: [err("✘ [ERROR] Must specify a project name in non-interactive mode.")] };
    const p = h.cf.project;
    if (!p || p.name !== projectName) return { ok: false, lines: [err("✘ [ERROR] Project not found. The specified project name does not match any of your existing projects. [code: 8000007]")] };
    const dir = normDir(dirArg);
    const bundle: Record<string, string> = {};
    for (const [path, text] of Object.entries(h.files)) {
        if (path.startsWith("node_modules/") || path.startsWith(".git/")) continue;
        if (dir === ".") bundle[path] = text;
        else if (path.startsWith(`${dir}/`)) bundle[path.slice(dir.length + 1)] = text;
    }
    if (Object.keys(bundle).length === 0) return { ok: false, lines: [err(`✘ [ERROR] ENOENT: no such file or directory, scandir '${dirArg}'`)] };
    const branch = branchArg ?? "main";
    const env = branch === p.productionBranch ? "production" : "preview";
    const n = ++h.cf.deploySeq;
    const id = hash8(n);
    const alias = env === "preview" ? `https://${branch.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${p.name}.pages.dev` : undefined;
    const d: Deployment = { id, n, env, branch, url: `https://${id}.${p.name}.pages.dev`, aliasUrl: alias, dir, bundle, analytics: p.analytics };
    p.deployments.push(d);
    h.pass(5);
    h.bump();
    const lines = [out(`🌍  Uploading... (${Object.keys(bundle).length}/${Object.keys(bundle).length})`), out(""), out(`✨ Success! Uploaded ${Object.keys(bundle).length} files (1.2 sec)`), out(""), out(`✨ Deployment complete! Take a peek over at ${d.url}`)];
    if (alias) lines.push(info(`Branch alias: ${alias}  (production at https://${p.name}.pages.dev is untouched)`));
    else lines.push(info(`Production: https://${p.name}.pages.dev`));
    return { ok: true, lines, deployment: d };
}

export function setAnalytics(h: LaunchHost, on: boolean) {
    if (h.cf.project) h.cf.project.analytics = on;
    h.bump();
}

export const latestProduction = (h: LaunchHost): Deployment | undefined => [...(h.cf.project?.deployments ?? [])].reverse().find((d) => d.env === "production");

const BEACON = `<script defer src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "0123456789abcdef"}'></script>`;

/** A request to a *.pages.dev or custom domain. Returns null when the host is not one of ours. */
export function siteFetch(h: LaunchHost, host: string, path: string): { status: number; body: string } | null {
    const p = h.cf.project;
    if (!p) return null;
    let dep: Deployment | undefined;
    const sub = host.match(new RegExp(`^([a-z0-9-]+)\\.${p.name}\\.pages\\.dev$`));
    if (host === `${p.name}.pages.dev` || p.domains.some((d) => d.name === host && d.status === "active")) dep = latestProduction(h);
    else if (sub) dep = p.deployments.find((d) => d.id === sub[1]) ?? [...p.deployments].reverse().find((d) => d.aliasUrl === `https://${host}`);
    else return null;
    if (!dep) return { status: 404, body: "There is nothing here yet." };
    const clean = path.split("?")[0].replace(/^\/+/, "");
    const key = clean === "" ? "index.html" : dep.bundle[clean] !== undefined ? clean : dep.bundle[`${clean}/index.html`] !== undefined ? `${clean}/index.html` : clean;
    const body = dep.bundle[key];
    if (body === undefined) return { status: 404, body: dep.bundle["404.html"] ?? "Not found" };
    return { status: 200, body: dep.analytics && key.endsWith(".html") ? body.replace("</body>", `${BEACON}</body>`) : body };
}

export function addDomain(h: LaunchHost, name: string): { ok: boolean; message: string } {
    const p = h.cf.project;
    const d = name.trim().toLowerCase();
    if (!p) return { ok: false, message: "Create the Pages project first." };
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(d)) return { ok: false, message: "That does not look like a domain name." };
    if (p.domains.some((x) => x.name === d)) return { ok: false, message: "That domain is already added." };
    const apex = d.split(".").length === 2;
    p.domains.push({
        name: d,
        status: "pending",
        note: apex ? `${d} is an apex domain. Add the site to Cloudflare as a zone and point your nameservers to Cloudflare. A CNAME record is not enough.` : `Add a CNAME record at your DNS provider: ${d} -> ${p.name}.pages.dev`,
    });
    h.bump();
    return { ok: true, message: p.domains[p.domains.length - 1].note };
}

export function confirmDns(h: LaunchHost, name: string): { ok: boolean; message: string } {
    const d = h.cf.project?.domains.find((x) => x.name === name);
    if (!d) return { ok: false, message: "Unknown domain." };
    if (d.name.split(".").length === 2) return { ok: false, message: "An apex domain needs Cloudflare nameservers. A CNAME record is not enough, so it stays pending." };
    d.status = "active";
    d.note = "Active. HTTPS certificate issued.";
    h.bump();
    return { ok: true, message: `${d.name} is active.` };
}
