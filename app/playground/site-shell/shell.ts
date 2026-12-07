// Site terminal: move around the site with typed commands, like a command prompt (cd, ls, pwd, open, find...).
// The pages are a tree of paths: / has /algorithms and /playground, and /playground has all the games.
// Every page is also a "folder" of the pages below it. No React here, so the tests can run it.

import type { Route } from "./routes";

export type ShellLine = { kind: "cmd" | "out" | "err" | "info" | "dim" | "head"; text: string };
export type ShellResult = {
    lines: ShellLine[];
    /** Go to this page (a path, maybe with ?query) */
    go?: string;
    /** Like the browser's back button */
    back?: boolean;
    clear?: boolean;
    close?: boolean;
    /** Change the look of the site: a theme name, or "next" for the one after the current theme */
    theme?: string;
};

export const COMMANDS = ["cd", "ls", "dir", "pwd", "open", "go", "find", "tree", "home", "back", "lab", "theme", "help", "clear", "cls", "exit", "close"];
export const THEME_NAMES = ["light", "dark", "terminal"];
const LABS = ["docker", "eks", "aws", "redis", "kafka", "spring", "git"];

const out = (text: string): ShellLine => ({ kind: "out", text });
const err = (text: string): ShellLine => ({ kind: "err", text });
const info = (text: string): ShellLine => ({ kind: "info", text });
const dim = (text: string): ShellLine => ({ kind: "dim", text });

export const parentOf = (path: string) => (path === "/" ? "/" : path.replace(/\/[^/]+$/, "") || "/");
export const nameOf = (path: string) => (path === "/" ? "/" : path.slice(path.lastIndexOf("/") + 1));
/** "docker captain", "Docker-Captain" and "dockercaptain" all compare equal */
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

export class SiteShell {
    /** Pages offered by the last search that found several, so the next number picks one */
    pending: Route[] = [];
    private byPath: Map<string, Route>;

    constructor(readonly routes: Route[]) {
        this.byPath = new Map(routes.map((r) => [r.path, r]));
    }

    route(path: string) {
        return this.byPath.get(path);
    }
    children(path: string): Route[] {
        return this.routes.filter((r) => r.path !== path && parentOf(r.path) === path && r.path !== "/").sort((a, b) => nameOf(a.path).localeCompare(nameOf(b.path)));
    }

    /** Make a typed path absolute and tidy: "../redis-lab" from /playground/kafka-lab is /playground/redis-lab */
    resolve(cwd: string, arg: string): string {
        const raw = arg === "~" ? "/" : arg.startsWith("~/") ? arg.slice(1) : arg;
        const parts = (raw.startsWith("/") ? [] : cwd.split("/").filter(Boolean)).concat(raw.split("/").filter((p) => p && p !== "."));
        const stack: string[] = [];
        for (const p of parts) {
            if (p === "..") stack.pop();
            else stack.push(p);
        }
        return "/" + stack.join("/");
    }

    /** Find pages by a typed name: exact name, then name starts with it, then it is part of a name or title. The first group that has anything wins. */
    find(query: string, among: Route[] = this.routes, withText = true): Route[] {
        const q = squash(query);
        if (!q) return [];
        const pages = among.filter((r) => r.path !== "/");
        const tiers: ((r: Route) => boolean)[] = [
            (r) => squash(nameOf(r.path)) === q || squash(r.title) === q,
            (r) => squash(nameOf(r.path)).startsWith(q) || squash(r.title).startsWith(q),
            (r) => squash(nameOf(r.path)).includes(q) || squash(r.title).includes(q),
            (r) => squash(r.description).includes(q) || squash(r.tag) === q,
        ];
        for (const t of withText ? tiers : tiers.slice(0, 3)) {
            const hit = pages.filter(t);
            if (hit.length) return hit;
        }
        return [];
    }

    /** What Tab can complete here */
    completions(cwd: string): string[] {
        const here = this.children(cwd).length ? this.children(cwd) : this.children(parentOf(cwd));
        return [...COMMANDS, "..", ...here.map((r) => nameOf(r.path)), ...this.children("/").map((r) => nameOf(r.path)), ...LABS, ...THEME_NAMES];
    }

    private row(r: Route): ShellLine {
        const kids = this.children(r.path).length;
        return out(`  ${r.icon} ${(nameOf(r.path) + (kids ? "/" : "")).padEnd(22)} ${r.title}${r.tag ? ` · ${r.tag}` : ""}`);
    }

    private offer(matches: Route[], what: string): ShellResult {
        this.pending = matches.slice(0, 9);
        return { lines: [info(`"${what}" matches ${matches.length} pages. Type a number to open one:`), ...this.pending.map((r, i) => out(`  ${i + 1}) ${r.icon} ${r.path}  ${r.title}`)), ...(matches.length > 9 ? [dim("  … be more specific to see the rest")] : [])] };
    }

    /** Go to the page the player named, or explain why not. `cwd` is the page they are on now. */
    private target(cwd: string, arg: string): ShellResult & { path?: string } {
        // a number picks from the last list
        if (/^\d+$/.test(arg) && this.pending.length) {
            const r = this.pending[Number(arg) - 1];
            return r ? { lines: [], path: r.path } : { lines: [err(`Pick a number from 1 to ${this.pending.length}.`)] };
        }
        const path = this.resolve(cwd, arg);
        if (this.byPath.has(path) && (arg.includes("/") || arg === ".." || arg === "." || arg === "~")) return { lines: [], path };
        // a plain name: first look beside you, then anywhere on the site
        const here = this.find(arg, [...this.children(cwd), ...this.children(parentOf(cwd))], false);
        const hit = here.length ? here : this.find(arg);
        if (hit.length === 1) return { lines: [], path: hit[0].path };
        if (hit.length > 1) return this.offer(hit, arg);
        if (this.byPath.has(path)) return { lines: [], path };
        return { lines: [err(`No page called "${arg}". Try ls to see where you can go, or find ${arg.split("/").pop()}.`)] };
    }

    exec(raw: string, cwd: string): ShellResult {
        const line = raw.trim();
        if (!line) return { lines: [] };
        const echo: ShellLine = { kind: "cmd", text: `${cwd} $ ${raw}` };
        const [w, ...rest] = line.split(/\s+/);
        const cmd = w.toLowerCase();
        const arg = rest.join(" ");
        const done = (r: ShellResult): ShellResult => ({ ...r, lines: r.clear ? [] : [echo, ...r.lines] });

        // a bare number picks from the last list
        if (/^\d+$/.test(line) && this.pending.length) return this.arrive(echo, this.target(cwd, line));

        switch (cmd) {
            case "pwd":
                return done({ lines: [out(cwd), dim(this.route(cwd)?.title ?? "")].filter((l) => l.text) });
            case "ls":
            case "dir": {
                const base = arg ? this.target(cwd, arg) : { lines: [], path: cwd };
                if (!base.path) return done({ lines: base.lines });
                const kids = this.children(base.path);
                if (kids.length) return done({ lines: [dim(`${base.path === "/" ? "" : base.path}/ (${kids.length} pages)`), ...kids.map((r) => this.row(r))] });
                const sibs = this.children(parentOf(base.path));
                return done({ lines: [dim(`${base.path} has no pages below it. Pages beside it, in ${parentOf(base.path)}:`), ...sibs.map((r) => this.row(r))] });
            }
            case "tree": {
                const root = arg ? (this.target(cwd, arg).path ?? cwd) : cwd;
                const lines: ShellLine[] = [out(`${this.route(root)?.icon ?? ""} ${root}`)];
                const walk = (p: string, prefix: string) => {
                    const kids = this.children(p);
                    kids.forEach((k, i) => {
                        const last = i === kids.length - 1;
                        lines.push(out(`${prefix}${last ? "└─ " : "├─ "}${k.icon} ${nameOf(k.path)}`));
                        walk(k.path, prefix + (last ? "   " : "│  "));
                    });
                };
                walk(root, "");
                return done({ lines: lines.length > 1 ? lines : [out(lines[0].text), dim("(nothing below this page)")] });
            }
            case "cd":
            case "open":
            case "go": {
                if (!arg) return cmd === "cd" ? this.arrive(echo, { lines: [], path: "/" }) : done({ lines: [err(`${cmd} where? For example: ${cmd} docker`)] });
                return this.arrive(echo, this.target(cwd, arg));
            }
            case "home":
                return this.arrive(echo, { lines: [], path: "/" });
            case "back":
                return done({ lines: [dim("going back")], back: true });
            case "find": {
                if (!arg) return done({ lines: [err("Find what? For example: find python")] });
                const hit = this.find(arg);
                if (!hit.length) return done({ lines: [err(`Nothing matches "${arg}".`)] });
                this.pending = hit.slice(0, 9);
                return done({ lines: [info(`${hit.length} page${hit.length === 1 ? "" : "s"} for "${arg}". Type a number to open one:`), ...this.pending.map((r, i) => out(`  ${i + 1}) ${r.icon} ${r.path}  ${r.title}`))] });
            }
            case "lab": {
                const id = arg.toLowerCase();
                if (!LABS.includes(id)) return done({ lines: [err(`Which lab? One of: ${LABS.join(", ")}`)] });
                return done({ lines: [info(`⌨ Opening ${id} in terminal mode`)], go: `/playground/terminal?lab=${id}` });
            }
            case "theme": {
                const t = arg.toLowerCase();
                if (!t) return done({ lines: [info("Switching to the next theme."), dim(`Or choose one: theme ${THEME_NAMES.join(" | theme ")}`)], theme: "next" });
                if (!THEME_NAMES.includes(t)) return done({ lines: [err(`Unknown theme "${arg}". Choose one of: ${THEME_NAMES.join(", ")}`)] });
                return done({ lines: [info(`🎨 Theme: ${t}`)], theme: t });
            }
            case "clear":
            case "cls":
                return { lines: [], clear: true };
            case "exit":
            case "close":
                return done({ lines: [], close: true });
            case "help":
            case "?":
                return done({ lines: HELP });
            default: {
                // typing just a page name goes there, like an alias
                const t = this.target(cwd, line);
                if (t.path || t.lines.length > 1) return this.arrive(echo, t);
                return done({ lines: [err(`Unknown command "${cmd}". Type help.`)] });
            }
        }
    }

    private arrive(echo: ShellLine, t: ShellResult & { path?: string }): ShellResult {
        if (!t.path) return { lines: [echo, ...t.lines] };
        this.pending = [];
        const r = this.route(t.path);
        return { lines: [echo, info(`→ ${t.path}${r ? `  ${r.icon} ${r.title}` : ""}`)], go: t.path };
    }
}

const HELP: ShellLine[] = [
    { kind: "head", text: "Site terminal" },
    out("  ls [path]       list the pages here (or below a page)"),
    out("  cd <page>       go to a page: cd docker, cd playground, cd .., cd /playground/redis-lab, cd ~ (home)"),
    out("  open <name>     go to any page by name, even from far away: open chess, open kafka"),
    out("  find <word>     search the page names and descriptions; then type a number to open one"),
    out("  tree [path]     show the pages as a tree"),
    out("  pwd             where am I          back: the browser's back button          home: the first page"),
    out("  lab <name>      play a lab as text only: lab docker, lab eks, lab aws, lab redis, lab kafka, lab spring"),
    out("  theme [name]    change the look: theme terminal (plain and focused), theme dark, theme light. theme alone = next one"),
    out("  clear           clear this screen   exit (or Esc): close the terminal"),
    dim("Tab completes names, ↑ and ↓ go through what you typed. Open this terminal on any page with the ` key."),
];
