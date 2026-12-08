// A small tmux server in plain TypeScript: sessions, windows, panes, the layout tree, one attached client with the real
// default key bindings, the command prompt, copy mode, choose-tree, display-panes, options and ~/.tmux.conf.
// Simplified on purpose, see the cheat sheet notes in missions.ts. No React in here.

import { COPY_KEYS, DEFAULT_PREFIX, fromEvent, normKey, type KeyEventLike } from "./keys";
import { LAYOUT_NAMES, growSign, neighbour, panesOf, presetLayout, rects, removePane, resizePane, shapeOf, splitPane, swapPanes, leaf, type Dir, type LayoutName, type Node, type Rect, type Side } from "./pane-tree";
import { HISTORY_LIMIT, STATIC_FILES, TREE, USER, HOST, contentRows, homePath, newShell, normPath, promptOf, type Row, type Shell } from "./shell";

export const SCREEN = { w: 80, h: 24 };
export const CLOCK = "09:41 07-Dec-26";
export const CREATED = "Mon Dec  7 09:41:00 2026";
export const CONF = "~/.tmux.conf";

export type Copy = { rows: Row[]; x: number; y: number; top: number; h: number; sel: { x: number; y: number } | null };
export type Pane = { id: number; shell: Shell; copy: Copy | null };
export type Win = { idx: number; name: string; auto: boolean; root: Node; mru: number[]; zoomed: number | null; layoutIdx: number; opts: Record<string, string> };
export type Sess = { id: number; name: string; wins: Win[]; mru: number[]; activity: number };
export type Prompt = { label: string; text: string; template: string | null };
export type TreeItem = { key: string; sid: number; idx: number | null; text: string };
export type Client = { sid: number | null; prefix: boolean; prompt: Prompt | null; confirm: { text: string; cmd: string } | null; tree: { mode: "s" | "w"; sel: number } | null; panes: boolean; msg: string | null };
type Ctx = { sid: number | null; pane: number | null; shell: boolean };
type Res = { out: string[]; err: string | null };
type Tok = { text: string; sep: boolean };

const DEFAULT_OPTS: Record<string, string> = {
    prefix: "C-b", prefix2: "None", "base-index": "0", "pane-base-index": "0", mouse: "off", "mode-keys": "emacs", status: "on",
    "status-style": "bg=green,fg=black", "renumber-windows": "off", "automatic-rename": "on", "synchronize-panes": "off", "history-limit": "2000",
    "escape-time": "500", "status-position": "bottom", "repeat-time": "500", "display-panes-time": "1000", "aggressive-resize": "off",
    "default-terminal": "screen", "set-clipboard": "external", "allow-rename": "off", "focus-events": "off", "monitor-activity": "off",
    "status-interval": "15", "detach-on-destroy": "on", "remain-on-exit": "off", "status-left": "[#S] ", "status-right": '"#{=21:pane_title}" %H:%M %d-%b-%y',
    "pane-border-style": "default", "pane-active-border-style": "fg=green", "status-justify": "left",
};
const WINDOW_OPTS = new Set(["mode-keys", "synchronize-panes", "automatic-rename", "pane-base-index", "aggressive-resize", "monitor-activity", "remain-on-exit"]);
const FLAG_OPTS = new Set(["mouse", "status", "renumber-windows", "automatic-rename", "synchronize-panes", "aggressive-resize", "allow-rename", "focus-events", "monitor-activity", "remain-on-exit", "detach-on-destroy"]);

const ALIASES: Record<string, string> = {
    new: "new-session", ls: "list-sessions", attach: "attach-session", a: "attach-session", at: "attach-session", detach: "detach-client", neww: "new-window",
    splitw: "split-window", selectp: "select-pane", selectw: "select-window", killp: "kill-pane", killw: "kill-window", lsw: "list-windows", lsp: "list-panes",
    rename: "rename-session", renamew: "rename-window", resizep: "resize-pane", selectl: "select-layout", breakp: "break-pane", swapp: "swap-pane",
    displayp: "display-panes", set: "set-option", setw: "set-window-option", bind: "bind-key", unbind: "unbind-key", source: "source-file", send: "send-keys",
    confirm: "confirm-before", display: "display-message", lastp: "last-pane", last: "last-window", lastw: "last-window", next: "next-window", nextw: "next-window",
    prev: "previous-window", prevw: "previous-window", nextl: "next-layout", prevl: "previous-layout", pasteb: "paste-buffer", has: "has-session", switchc: "switch-client",
    refresh: "refresh-client", killsession: "kill-session", showb: "show-buffer", deleteb: "delete-buffer", copy: "copy-mode",
};
const NOT_IN_DOJO = new Set(["rotate-window", "suspend-client", "list-buffers", "choose-buffer", "list-keys", "choose-client", "find-window", "clock-mode", "show-messages", "move-window", "list-clients"]);
const COMMANDS = [
    "new-session", "list-sessions", "attach-session", "kill-session", "rename-session", "detach-client", "kill-server", "has-session", "switch-client", "new-window", "rename-window",
    "select-window", "next-window", "previous-window", "last-window", "kill-window", "list-windows", "split-window", "select-pane", "last-pane", "kill-pane", "list-panes", "resize-pane",
    "select-layout", "next-layout", "previous-layout", "break-pane", "swap-pane", "display-panes", "copy-mode", "paste-buffer", "delete-buffer", "choose-tree", "command-prompt",
    "confirm-before", "display-message", "set-option", "set-window-option", "bind-key", "unbind-key", "source-file", "send-prefix", "send-keys", "refresh-client", "show-buffer",
    ...NOT_IN_DOJO,
];

/** Split a command line into words, the way tmux and the shell do (quotes, backslashes, ; between commands). */
export function tokenize(s: string, comments = false): Tok[] {
    const out: Tok[] = [];
    let cur = "";
    let has = false;
    const flush = () => {
        if (has) out.push({ text: cur, sep: false });
        cur = "";
        has = false;
    };
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === "'") {
            has = true;
            const j = s.indexOf("'", i + 1);
            const end = j < 0 ? s.length : j;
            cur += s.slice(i + 1, end);
            i = end;
        } else if (c === '"') {
            has = true;
            i++;
            while (i < s.length && s[i] !== '"') {
                if (s[i] === "\\" && i + 1 < s.length && /["\\$]/.test(s[i + 1])) i++;
                cur += s[i++];
            }
        } else if (c === "\\" && s[i + 1] === ";") {
            has = true;
            cur += ";";
            i++;
        } else if (c === "\\" && i + 1 < s.length) {
            has = true;
            cur += s[++i];
        } else if (c === ";") {
            flush();
            out.push({ text: ";", sep: true });
        } else if (/\s/.test(c)) flush();
        else if (c === "#" && comments && !has) break;
        else {
            has = true;
            cur += c;
        }
    }
    flush();
    return out;
}

const quoteWord = (w: string) => (/^[^\s"'\\;]+$/.test(w) ? w : `"${w.replace(/(["\\$])/g, "\\$1")}"`);
/** Put words back into a command line. A lone ";" stays a separator between commands. */
const joinWords = (words: string[]) => words.map((w) => (w === ";" ? ";" : quoteWord(w))).join(" ");

type Args = { flags: Set<string>; vals: Record<string, string>; rest: string[] };
/** Parse flags: bool is the flags without a value, val the flags that take one. Returns an error text for an unknown flag. */
function parseArgs(words: string[], bool: string, val: string): Args | string {
    const flags = new Set<string>();
    const vals: Record<string, string> = {};
    const rest: string[] = [];
    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (w === "--") {
            rest.push(...words.slice(i + 1));
            break;
        }
        if (/^-[A-Za-z]+$/.test(w) && rest.length === 0) {
            for (let k = 1; k < w.length; k++) {
                const f = w[k];
                if (bool.includes(f)) flags.add(f);
                else if (val.includes(f)) {
                    const attached = w.slice(k + 1);
                    if (attached) vals[f] = attached;
                    else if (i + 1 < words.length) vals[f] = words[++i];
                    else return `-${f} expects an argument`;
                    break;
                } else return `unknown flag -${f}`;
            }
        } else rest.push(w);
    }
    return { flags, vals, rest };
}

const NO_SERVER = "no server running on /tmp/tmux-1000/default";
const optionNames = Object.keys(DEFAULT_OPTS);

export class Tmux {
    running = false;
    sessions: Sess[] = [];
    panes = new Map<number, Pane>();
    opts: Record<string, string> = { ...DEFAULT_OPTS };
    binds: { prefix: Record<string, string>; root: Record<string, string> } = { prefix: {}, root: {} };
    files: Record<string, string> = {};
    buffers: string[] = [];
    outer: Shell = newShell();
    client: Client = { sid: null, prefix: false, prompt: null, confirm: null, tree: null, panes: false, msg: null };
    stats = { jumped: false, treeChosen: false, reloads: 0, used: new Set<string>(), promptCmds: [] as string[], keyRuns: {} as Record<string, number>, sentPrefix: 0, clicks: 0 };
    private nextPane = 0;
    private nextSess = 0;
    private tick = 0;

    constructor() {
        this.resetBindings();
        this.outer.lines.push("Welcome to the tmux dojo. This is a practice terminal.", "Type tmux new -s work to begin, or ls to look around.");
    }

    // ---------- the world ----------
    get session(): Sess | null {
        return this.sessions.find((s) => s.id === this.client.sid) ?? null;
    }
    get attached() {
        return this.session !== null;
    }
    private resetBindings() {
        this.binds = { prefix: {}, root: {} };
        for (const b of DEFAULT_PREFIX) this.binds.prefix[b.key] = b.cmd;
    }
    private stop() {
        this.running = false;
        this.opts = { ...DEFAULT_OPTS };
        this.resetBindings();
        this.panes.clear();
        this.buffers = [];
        this.client = { sid: null, prefix: false, prompt: null, confirm: null, tree: null, panes: false, msg: null };
    }
    private startServer(): string[] {
        this.running = true;
        const conf = this.files[CONF];
        return conf ? this.loadConf(conf) : [];
    }
    get area(): Rect {
        return { x: 0, y: 0, w: SCREEN.w, h: this.opts.status === "off" ? SCREEN.h : SCREEN.h - 1 };
    }
    get prefixKey() {
        return this.opts.prefix;
    }
    curWin(s: Sess | null = this.session): Win | null {
        return s ? (s.wins.find((w) => w.idx === s.mru[0]) ?? null) : null;
    }
    curPane(w: Win | null = this.curWin()): Pane | null {
        return w ? (this.panes.get(w.mru[0]) ?? null) : null;
    }
    winOpt(w: Win, name: string) {
        return w.opts[name] ?? this.opts[name];
    }
    winName(w: Win): string {
        if (!w.auto || this.winOpt(w, "automatic-rename") === "off") return w.name;
        return this.panes.get(w.mru[0])?.shell.prog ?? "bash";
    }
    paneList(w: Win): number[] {
        return panesOf(w.root);
    }
    paneLabel(w: Win, id: number) {
        return this.paneList(w).indexOf(id) + Number(this.winOpt(w, "pane-base-index"));
    }
    paneRect(w: Win, id: number): Rect | undefined {
        return rects(w.root, this.area).get(id);
    }
    shape(w: Win | null = this.curWin()): string {
        return w ? shapeOf(w.root) : "";
    }
    sessionByName(name: string) {
        return this.sessions.find((s) => s.name === name) ?? null;
    }
    winNames(s: Sess) {
        return s.wins.map((w) => this.winName(w));
    }
    private locatePane(pid: number): { s: Sess; w: Win } | null {
        for (const s of this.sessions) for (const w of s.wins) if (w.mru.includes(pid)) return { s, w };
        return null;
    }
    private touch(s: Sess) {
        s.activity = ++this.tick;
    }
    private recent() {
        return [...this.sessions].sort((a, b) => b.activity - a.activity)[0] ?? null;
    }

    // ---------- making and breaking things ----------
    private newPane(): Pane {
        const p: Pane = { id: this.nextPane++, shell: newShell(), copy: null };
        this.panes.set(p.id, p);
        return p;
    }
    private nextIdx(s: Sess) {
        let i = Number(this.opts["base-index"]) || 0;
        while (s.wins.some((w) => w.idx === i)) i++;
        return i;
    }
    private addWindow(s: Sess, name: string | null, pane = this.newPane()): Win {
        const w: Win = { idx: this.nextIdx(s), name: name ?? "bash", auto: name === null, root: leaf(pane.id), mru: [pane.id], zoomed: null, layoutIdx: -1, opts: {} };
        s.wins.push(w);
        s.wins.sort((a, b) => a.idx - b.idx);
        return w;
    }
    private selectWin(s: Sess, idx: number) {
        s.mru = [idx, ...s.mru.filter((i) => i !== idx)];
        this.touch(s);
    }
    private selectPaneId(w: Win, id: number) {
        w.mru = [id, ...w.mru.filter((i) => i !== id)];
    }
    private unzoom(w: Win) {
        w.zoomed = null;
    }
    private makeSession(name: string | null, winName: string | null): Sess {
        const id = this.nextSess++;
        const s: Sess = { id, name: (name ?? String(id)).replace(/[.:]/g, "_"), wins: [], mru: [], activity: 0 };
        this.sessions.push(s);
        const w = this.addWindow(s, winName);
        s.mru = [w.idx];
        this.touch(s);
        return s;
    }
    private closeSession(s: Sess, text: string) {
        const wasAttached = this.client.sid === s.id;
        for (const w of s.wins) for (const id of w.mru) this.panes.delete(id);
        this.sessions = this.sessions.filter((x) => x !== s);
        if (wasAttached) {
            this.client.sid = null;
            this.client.prefix = false;
            this.client.prompt = this.client.confirm = this.client.tree = null;
            this.client.panes = false;
            this.outer.lines.push(this.sessions.length ? text : "[server exited]");
        }
        if (!this.sessions.length) {
            const lines = this.outer.lines;
            this.stop();
            this.outer.lines = lines;
        }
    }
    private closeWindow(s: Sess, w: Win, text = "[exited]") {
        for (const id of w.mru) this.panes.delete(id);
        s.wins = s.wins.filter((x) => x !== w);
        s.mru = s.mru.filter((i) => i !== w.idx);
        if (!s.wins.length) this.closeSession(s, text);
        else if (this.opts["renumber-windows"] === "on") {
            s.wins.forEach((x, i) => {
                const old = x.idx;
                x.idx = (Number(this.opts["base-index"]) || 0) + i;
                s.mru = s.mru.map((m) => (m === old ? x.idx : m));
            });
        }
    }
    private closePane(s: Sess, w: Win, pid: number) {
        this.unzoom(w);
        const root = removePane(w.root, this.area, pid);
        if (!root) {
            this.closeWindow(s, w);
            return;
        }
        w.root = root;
        w.mru = w.mru.filter((i) => i !== pid);
        this.panes.delete(pid);
    }

    // ---------- config ----------
    /** Run every line of a config file. Returns the error lines (empty when all is well). */
    loadConf(text: string, path = CONF): string[] {
        const errs: string[] = [];
        text.split("\n").forEach((line, i) => {
            const t = line.trim();
            if (!t || t.startsWith("#")) return;
            const r = this.run(t, { sid: this.client.sid, pane: null, shell: false });
            if (r.err) errs.push(`${path}:${i + 1}: ${r.err}`);
        });
        return errs;
    }

    // ---------- running commands ----------
    run(line: string, ctx: Ctx): Res {
        const toks = tokenize(line);
        const cmds: string[][] = [[]];
        for (const t of toks) {
            if (t.sep) cmds.push([]);
            else cmds[cmds.length - 1].push(t.text);
        }
        const out: string[] = [];
        for (const words of cmds) {
            if (!words.length) continue;
            const r = this.runOne(words, ctx);
            out.push(...r.out);
            if (r.err) return { out, err: r.err };
        }
        return { out, err: null };
    }

    private runOne(words: string[], ctx: Ctx): Res {
        const name = this.resolveName(words[0]);
        if (!name) return { out: [], err: `unknown command: ${words[0]}` };
        this.stats.used.add(name);
        if (NOT_IN_DOJO.has(name)) return { out: [], err: `${name} is not part of the dojo` };
        const out: string[] = [];
        let msg: string | null = null;
        const err = (e: string): Res => ({ out, err: e });
        const a = this.args(name, words.slice(1));
        if (typeof a === "string") return err(`${name}: ${a}`);
        const { flags, vals, rest } = a;
        const fail = (e: string) => err(e);

        // current session, window and pane for this command
        let s: Sess | null = null;
        let w: Win | null = null;
        let p: Pane | null = null;
        if (ctx.pane !== null) {
            const at = this.locatePane(ctx.pane);
            if (at) {
                s = at.s;
                w = at.w;
                p = this.panes.get(ctx.pane) ?? null;
            }
        }
        if (!s) s = ctx.sid !== null ? (this.sessions.find((x) => x.id === ctx.sid) ?? null) : this.recent();
        if (s && !w) w = this.curWin(s);
        if (w && !p) p = this.curPane(w);

        const needServer = name !== "new-session";
        if (!this.running && needServer) return fail(name === "attach-session" ? "no sessions" : NO_SERVER);

        const sessionTarget = (spec: string | undefined): Sess | string => {
            if (spec === undefined) return s ?? "no current session";
            const sp = spec.replace(/^=/, "").replace(/:.*$/, "");
            const exact = this.sessions.find((x) => x.name === sp);
            if (exact) return exact;
            const pre = this.sessions.filter((x) => x.name.startsWith(sp));
            return pre.length === 1 ? pre[0] : `can't find session: ${spec}`;
        };
        const windowTarget = (spec: string | undefined): { s: Sess; w: Win } | string => {
            let sess = s;
            let ws = spec ?? "";
            if (spec !== undefined && spec.includes(":")) {
                const [sp, rest2] = [spec.slice(0, spec.indexOf(":")), spec.slice(spec.indexOf(":") + 1)];
                if (sp) {
                    const t = sessionTarget(sp);
                    if (typeof t === "string") return t;
                    sess = t;
                }
                ws = rest2.replace(/\..*$/, "");
            }
            if (!sess) return "no current session";
            const cur = this.curWin(sess)!;
            ws = ws.replace(/^=/, "");
            if (ws === "") return { s: sess, w: cur };
            if (ws === "+" || ws === "-") {
                const i = sess.wins.indexOf(cur);
                return { s: sess, w: sess.wins[(i + (ws === "+" ? 1 : -1) + sess.wins.length) % sess.wins.length] };
            }
            if (/^\d+$/.test(ws)) {
                const f = sess.wins.find((x) => x.idx === Number(ws));
                return f ? { s: sess, w: f } : `can't find window: ${ws}`;
            }
            const f = sess.wins.find((x) => this.winName(x) === ws) ?? sess.wins.filter((x) => this.winName(x).startsWith(ws))[0];
            return f ? { s: sess, w: f } : `can't find window: ${ws}`;
        };
        const paneTarget = (spec: string | undefined): { s: Sess; w: Win; p: Pane } | string => {
            if (spec === undefined) return s && w && p ? { s, w, p } : "no current pane";
            let winSpec: string | undefined;
            let pn = spec;
            const dot = spec.lastIndexOf(".");
            if (dot >= 0) {
                winSpec = spec.slice(0, dot);
                pn = spec.slice(dot + 1);
            } else if (spec.includes(":")) {
                winSpec = spec;
                pn = "";
            } else if (!/^[+-]?\d*$/.test(spec)) {
                winSpec = spec;
                pn = "";
            }
            const wt = windowTarget(winSpec === undefined || winSpec === "" ? undefined : winSpec);
            if (typeof wt === "string") return wt;
            const list = this.paneList(wt.w);
            const cur = wt.w.mru[0];
            let id: number | undefined;
            if (pn === "") id = cur;
            else if (pn === "+" || pn === "-") id = list[(list.indexOf(cur) + (pn === "+" ? 1 : -1) + list.length) % list.length];
            else {
                const k = Number(pn) - Number(this.winOpt(wt.w, "pane-base-index"));
                id = list[k];
            }
            if (id === undefined) return `can't find pane: ${spec}`;
            return { s: wt.s, w: wt.w, p: this.panes.get(id)! };
        };
        const needSW = (): { s: Sess; w: Win } | null => (s && w ? { s, w } : null);

        switch (name) {
            // ----- sessions -----
            case "new-session": {
                let nm: string | undefined = vals.s;
                if (nm !== undefined) nm = nm.replace(/[.:]/g, "_");
                if (this.running && ctx.shell && ctx.sid !== null && !flags.has("d")) return fail("sessions should be nested with care, unset $TMUX to force");
                const dup = nm !== undefined ? this.sessionByName(nm) : null;
                if (dup) {
                    if (!flags.has("A")) return fail(`duplicate session: ${nm}`);
                    if (!flags.has("d")) this.attachTo(dup);
                    return { out, err: null };
                }
                if (!this.running) {
                    const errs = this.startServer();
                    if (errs.length) msg = errs[0];
                }
                const ns = this.makeSession(nm ?? null, vals.n ?? null);
                if (!flags.has("d")) this.attachTo(ns);
                if (msg) this.client.msg = msg;
                break;
            }
            case "list-sessions": {
                for (const x of [...this.sessions].sort((m, n) => m.id - n.id)) out.push(`${x.name}: ${x.wins.length} windows (created ${CREATED})${this.client.sid === x.id ? " (attached)" : ""}`);
                break;
            }
            case "attach-session": {
                if (ctx.shell && ctx.sid !== null) return fail("sessions should be nested with care, unset $TMUX to force");
                const t = vals.t !== undefined ? sessionTarget(vals.t) : this.recent();
                if (!t) return fail("no sessions");
                if (typeof t === "string") return fail(t);
                this.attachTo(t);
                break;
            }
            case "has-session": {
                const t = sessionTarget(vals.t);
                if (typeof t === "string") return fail(t);
                break;
            }
            case "kill-session": {
                if (flags.has("a")) {
                    const keep = sessionTarget(vals.t);
                    if (typeof keep === "string") return fail(keep);
                    for (const x of [...this.sessions]) if (x !== keep) this.closeSession(x, "[exited]");
                    break;
                }
                const t = sessionTarget(vals.t);
                if (typeof t === "string") return fail(t);
                this.closeSession(t, "[exited]");
                break;
            }
            case "rename-session": {
                const t = sessionTarget(vals.t);
                if (typeof t === "string") return fail(t);
                const nm = rest.join(" ").replace(/[.:]/g, "_");
                if (!nm) return fail("rename-session: too few arguments");
                if (this.sessions.some((x) => x !== t && x.name === nm)) return fail(`duplicate session: ${nm}`);
                t.name = nm;
                break;
            }
            case "detach-client": {
                if (!this.session) return fail("no current client");
                this.outer.lines.push(`[detached (from session ${this.session.name})]`);
                this.client.sid = null;
                this.client.prefix = false;
                this.client.panes = false;
                break;
            }
            case "kill-server": {
                const lines = this.outer.lines;
                const was = this.client.sid !== null;
                this.sessions = [];
                this.stop();
                this.outer.lines = lines;
                if (was) this.outer.lines.push("[server exited]");
                break;
            }
            case "switch-client": {
                if (!this.session) return fail("no current client");
                const order = [...this.sessions].sort((m, n) => m.id - n.id);
                let t: Sess | string | undefined;
                if (vals.t !== undefined) t = sessionTarget(vals.t);
                else if (flags.has("n") || flags.has("p")) {
                    const i = order.indexOf(this.session);
                    t = order[(i + (flags.has("n") ? 1 : -1) + order.length) % order.length];
                } else if (flags.has("l")) t = [...this.sessions].sort((m, n) => n.activity - m.activity)[1];
                if (!t) return fail("can't find last session");
                if (typeof t === "string") return fail(t);
                this.attachTo(t);
                break;
            }
            // ----- windows -----
            case "new-window": {
                const t = vals.t !== undefined ? sessionTarget(vals.t) : s;
                if (!t) return fail("no current session");
                if (typeof t === "string") return fail(t);
                const nw = this.addWindow(t, vals.n ?? null);
                if (!flags.has("d")) this.selectWin(t, nw.idx);
                break;
            }
            case "rename-window": {
                const t = windowTarget(vals.t);
                if (typeof t === "string") return fail(t);
                const nm = rest.join(" ");
                if (!nm) return fail("rename-window: too few arguments");
                t.w.name = nm;
                t.w.auto = false;
                break;
            }
            case "select-window": {
                const base = s;
                if (!base) return fail("no current session");
                let target: { s: Sess; w: Win } | string;
                if (flags.has("l")) {
                    const last = base.mru[1];
                    const lw = base.wins.find((x) => x.idx === last);
                    target = lw ? { s: base, w: lw } : "no last window";
                } else if (flags.has("n") || flags.has("p")) {
                    const i = base.wins.indexOf(this.curWin(base)!);
                    target = { s: base, w: base.wins[(i + (flags.has("n") ? 1 : -1) + base.wins.length) % base.wins.length] };
                } else target = windowTarget(vals.t);
                if (typeof target === "string") return fail(target);
                this.selectWin(target.s, target.w.idx);
                break;
            }
            case "next-window":
            case "previous-window": {
                if (!s) return fail("no current session");
                const i = s.wins.indexOf(this.curWin(s)!);
                this.selectWin(s, s.wins[(i + (name === "next-window" ? 1 : -1) + s.wins.length) % s.wins.length].idx);
                break;
            }
            case "last-window": {
                if (!s) return fail("no current session");
                const lw = s.wins.find((x) => x.idx === s!.mru[1]);
                if (!lw) return fail("no last window");
                this.selectWin(s, lw.idx);
                break;
            }
            case "kill-window": {
                const t = windowTarget(vals.t);
                if (typeof t === "string") return fail(t);
                this.closeWindow(t.s, t.w);
                break;
            }
            case "list-windows": {
                const t = vals.t !== undefined ? sessionTarget(vals.t) : s;
                if (!t) return fail("no current session");
                if (typeof t === "string") return fail(t);
                for (const x of t.wins) out.push(`${x.idx}: ${this.winName(x)}${this.flagsOf(t, x)} (${this.paneList(x).length} panes) [${this.area.w}x${this.area.h}]`);
                break;
            }
            // ----- panes -----
            case "split-window": {
                const t = paneTarget(vals.t);
                if (typeof t === "string") return fail(t);
                if (!flags.has("Z")) this.unzoom(t.w);
                const dir: Dir = flags.has("h") ? "h" : "v";
                const r = rects(t.w.root, this.area).get(t.p.id)!;
                const span = dir === "h" ? r.w : r.h;
                let size: number | undefined;
                if (vals.l !== undefined) size = vals.l.endsWith("%") ? Math.round((span * parseInt(vals.l, 10)) / 100) : parseInt(vals.l, 10);
                if (vals.p !== undefined) size = Math.round((span * parseInt(vals.p, 10)) / 100);
                if (size !== undefined && !(size >= 1)) return fail("size is not a valid number");
                const np = this.newPane();
                const root = splitPane(t.w.root, this.area, t.p.id, np.id, dir, flags.has("b"), size);
                if (!root) {
                    this.panes.delete(np.id);
                    return fail("no space for new pane");
                }
                t.w.root = root;
                t.w.mru = flags.has("d") ? [...t.w.mru, np.id] : [np.id, ...t.w.mru];
                if (flags.has("Z")) t.w.zoomed = np.id;
                break;
            }
            case "select-pane": {
                const t = paneTarget(vals.t);
                if (typeof t === "string") return fail(t);
                if (flags.has("m") || flags.has("M")) return fail("select-pane -m is not part of the dojo");
                if (!flags.has("Z")) this.unzoom(t.w);
                let id = t.p.id;
                const side = (["L", "R", "U", "D"] as const).find((f) => flags.has(f));
                if (flags.has("l")) {
                    if (t.w.mru.length < 2) return fail("no last pane");
                    id = t.w.mru[1];
                } else if (side) {
                    id = neighbour(t.w.root, this.area, id, side as Side, (x) => t.w.mru.length - t.w.mru.indexOf(x));
                }
                this.selectPaneId(t.w, id);
                break;
            }
            case "last-pane": {
                const sw = needSW();
                if (!sw) return fail("no current window");
                if (sw.w.mru.length < 2) return fail("no last pane");
                this.unzoom(sw.w);
                this.selectPaneId(sw.w, sw.w.mru[1]);
                break;
            }
            case "kill-pane": {
                const t = paneTarget(vals.t);
                if (typeof t === "string") return fail(t);
                this.closePane(t.s, t.w, t.p.id);
                break;
            }
            case "list-panes": {
                const t = windowTarget(vals.t);
                if (typeof t === "string") return fail(t);
                const rs = rects(t.w.root, this.area);
                for (const id of this.paneList(t.w)) {
                    const r = rs.get(id)!;
                    out.push(`${this.paneLabel(t.w, id)}: [${r.w}x${r.h}] %${id}${t.w.mru[0] === id ? " (active)" : ""}`);
                }
                break;
            }
            case "resize-pane": {
                const t = paneTarget(vals.t);
                if (typeof t === "string") return fail(t);
                if (flags.has("Z")) {
                    if (t.w.zoomed !== null) this.unzoom(t.w);
                    else if (this.paneList(t.w).length > 1) t.w.zoomed = t.p.id;
                    break;
                }
                this.unzoom(t.w);
                const amount = rest[0] !== undefined ? Number(rest[0]) : 1;
                if (!Number.isInteger(amount) || amount < 0) return fail("adjustment is not a valid number");
                const r = rects(t.w.root, this.area).get(t.p.id)!;
                if (vals.x !== undefined) {
                    const want = vals.x.endsWith("%") ? Math.round((this.area.w * parseInt(vals.x, 10)) / 100) : parseInt(vals.x, 10);
                    resizePane(t.w.root, this.area, t.p.id, "h", growSign(t.w.root, this.area, t.p.id, "h") * (want - r.w));
                }
                if (vals.y !== undefined) {
                    const want = vals.y.endsWith("%") ? Math.round((this.area.h * parseInt(vals.y, 10)) / 100) : parseInt(vals.y, 10);
                    resizePane(t.w.root, this.area, t.p.id, "v", growSign(t.w.root, this.area, t.p.id, "v") * (want - r.h));
                }
                if (flags.has("L")) resizePane(t.w.root, this.area, t.p.id, "h", -amount);
                if (flags.has("R")) resizePane(t.w.root, this.area, t.p.id, "h", amount);
                if (flags.has("U")) resizePane(t.w.root, this.area, t.p.id, "v", -amount);
                if (flags.has("D")) resizePane(t.w.root, this.area, t.p.id, "v", amount);
                break;
            }
            case "select-layout":
            case "next-layout":
            case "previous-layout": {
                const t = windowTarget(vals.t);
                if (typeof t === "string") return fail(t);
                let idx: number;
                if (name === "select-layout" && !flags.has("n") && !flags.has("p") && rest[0]) {
                    idx = (LAYOUT_NAMES as readonly string[]).indexOf(rest[0]);
                    if (idx < 0) return fail(`can't set layout: ${rest[0]}`);
                } else {
                    const next = name === "next-layout" || flags.has("n");
                    const n = LAYOUT_NAMES.length;
                    idx = t.w.layoutIdx < 0 ? (next ? 0 : n - 1) : (t.w.layoutIdx + (next ? 1 : -1) + n) % n;
                }
                this.unzoom(t.w);
                t.w.root = presetLayout(LAYOUT_NAMES[idx] as LayoutName, this.paneList(t.w), this.area);
                t.w.layoutIdx = idx;
                break;
            }
            case "break-pane": {
                const t = paneTarget(vals.s);
                if (typeof t === "string") return fail(t);
                if (this.paneList(t.w).length < 2) return fail("can't break with only one pane");
                this.unzoom(t.w);
                const root = removePane(t.w.root, this.area, t.p.id)!;
                t.w.root = root;
                t.w.mru = t.w.mru.filter((i) => i !== t.p.id);
                const nw = this.addWindow(t.s, vals.n ?? null, t.p);
                if (!flags.has("d")) this.selectWin(t.s, nw.idx);
                break;
            }
            case "swap-pane": {
                const dst = paneTarget(vals.t);
                if (typeof dst === "string") return fail(dst);
                let other: number;
                const list = this.paneList(dst.w);
                if (vals.s !== undefined) {
                    const src = paneTarget(vals.s);
                    if (typeof src === "string") return fail(src);
                    if (src.w !== dst.w) return fail("swap-pane between windows is not part of the dojo");
                    other = src.p.id;
                } else {
                    const i = list.indexOf(dst.p.id);
                    other = list[(i + (flags.has("D") ? 1 : -1) + list.length) % list.length];
                }
                if (other !== dst.p.id) swapPanes(dst.w.root, dst.p.id, other);
                if (!flags.has("d")) this.selectPaneId(dst.w, dst.p.id);
                break;
            }
            case "display-panes": {
                if (!this.session) return fail("no current client");
                this.client.panes = true;
                break;
            }
            case "copy-mode": {
                const t = paneTarget(vals.t);
                if (typeof t === "string") return fail(t);
                this.enterCopy(t.w, t.p, flags.has("u"));
                break;
            }
            case "paste-buffer": {
                const t = paneTarget(vals.t);
                if (typeof t === "string") return fail(t);
                if (!this.buffers.length) return fail("no buffers");
                if (t.p.shell.prog === null) t.p.shell.input += this.buffers[0].replace(/\n/g, " ");
                break;
            }
            case "delete-buffer":
                if (!this.buffers.length) return fail("no buffers");
                this.buffers.shift();
                break;
            case "show-buffer":
                if (!this.buffers.length) return fail("no buffers");
                out.push(this.buffers[0]);
                break;
            case "choose-tree": {
                if (!this.session || !s) return fail("no current client");
                const mode = flags.has("s") ? "s" : "w";
                const items = this.treeItems(mode);
                const cur = items.findIndex((it) => it.sid === s!.id && (mode === "s" ? it.idx === null : it.idx === s!.mru[0]));
                this.client.tree = { mode, sel: Math.max(0, cur) };
                break;
            }
            // ----- prompts and messages -----
            case "command-prompt": {
                if (!this.session) return fail("no current client");
                const tpl = rest[0] ?? null;
                const init = vals.I !== undefined ? this.fmt(vals.I, s, w, p) : "";
                const label = vals.p ?? (tpl ? `(${tpl.split(/\s+/)[0]})` : ":");
                this.client.prompt = { label: tpl || vals.p ? `${label} ` : ":", text: init, template: tpl };
                break;
            }
            case "confirm-before": {
                if (!this.session) return fail("no current client");
                const cmd = rest.join(" ");
                if (!cmd) return fail("confirm-before: too few arguments");
                const text = vals.p !== undefined ? this.fmt(vals.p, s, w, p) : `Confirm '${cmd}'? (y/n)`;
                this.client.confirm = { text, cmd };
                break;
            }
            case "display-message": {
                const text = this.fmt(rest.join(" ") || "[#S] #I:#W, current pane #P - (" + CLOCK + ")", s, w, p);
                if (flags.has("p")) out.push(text);
                else this.client.msg = text;
                break;
            }
            case "refresh-client":
                break;
            // ----- options and bindings -----
            case "set-option":
            case "set-window-option": {
                const optName = rest[0];
                if (!optName) return fail("too few arguments");
                if (!optionNames.includes(optName)) return fail(`invalid option: ${optName}`);
                if (flags.has("u")) {
                    delete this.opts[optName];
                    this.opts[optName] = DEFAULT_OPTS[optName];
                    break;
                }
                let value = rest.slice(1).join(" ");
                if (value === "" && FLAG_OPTS.has(optName)) value = this.winOpt(w ?? ({ opts: {} } as Win), optName) === "on" ? "off" : "on";
                if (value === "") return fail(`empty value: ${optName}`);
                if (FLAG_OPTS.has(optName) && !["on", "off", "yes", "no", "1", "0"].includes(value)) return fail(`bad value: ${value}`);
                if (FLAG_OPTS.has(optName)) value = ["on", "yes", "1"].includes(value) ? "on" : "off";
                if (optName === "mode-keys" && !["vi", "emacs"].includes(value)) return fail(`bad value: ${value}`);
                if (/^(base-index|pane-base-index|history-limit|escape-time|repeat-time|display-panes-time|status-interval)$/.test(optName) && !/^\d+$/.test(value)) return fail(`value is not a number: ${value}`);
                if (optName === "prefix" || optName === "prefix2") {
                    const k = value === "None" ? "None" : normKey(value);
                    if (!k) return fail(`unknown key: ${value}`);
                    value = k;
                }
                if (flags.has("a") && !FLAG_OPTS.has(optName)) value = (this.opts[optName] ?? "") + value;
                if (WINDOW_OPTS.has(optName) && !flags.has("g") && w) w.opts[optName] = value;
                else this.opts[optName] = value;
                break;
            }
            case "bind-key": {
                const table = flags.has("n") ? "root" : "prefix";
                if (vals.T !== undefined && vals.T !== "prefix" && vals.T !== "root") return fail(`table ${vals.T} is not part of the dojo`);
                const real: "root" | "prefix" = vals.T === "root" ? "root" : table;
                const k = rest[0] !== undefined ? normKey(rest[0]) : null;
                if (rest[0] === undefined) return fail("too few arguments");
                if (!k) return fail(`unknown key: ${rest[0]}`);
                if (rest.length < 2) return fail("too few arguments");
                this.binds[real][k] = joinWords(rest.slice(1));
                break;
            }
            case "unbind-key": {
                const table = flags.has("n") ? "root" : "prefix";
                if (flags.has("a")) {
                    this.binds[table] = {};
                    break;
                }
                const k = rest[0] !== undefined ? normKey(rest[0]) : null;
                if (!k) return fail(rest[0] === undefined ? "too few arguments" : `unknown key: ${rest[0]}`);
                delete this.binds[table][k];
                break;
            }
            case "source-file": {
                if (!rest.length) return fail("too few arguments");
                const path = normPath(rest[0], "~");
                const text = path ? this.fileText(path) : undefined;
                if (text === undefined) {
                    if (flags.has("q")) break;
                    return fail(`${rest[0]}: No such file or directory`);
                }
                this.stats.reloads++;
                const errs = this.loadConf(text, rest[0]);
                if (errs.length) return fail(errs[0]);
                break;
            }
            case "send-prefix":
                this.stats.sentPrefix++;
                break;
            case "send-keys": {
                const t = paneTarget(vals.t);
                if (typeof t === "string") return fail(t);
                for (const k of rest) {
                    const nk = k.length > 1 ? normKey(k) : k;
                    if (nk && (k.length === 1 || ["Enter", "Space", "Escape", "BSpace", "Tab"].includes(nk) || /^C-./.test(nk))) this.paneKey(t.s, t.w, t.p, nk);
                    else for (const ch of k) this.paneKey(t.s, t.w, t.p, ch === " " ? "Space" : ch);
                }
                break;
            }
            default:
                return fail(`unknown command: ${words[0]}`);
        }
        return { out, err: null };
    }

    private args(name: string, words: string[]): Args | string {
        const spec: Record<string, [string, string]> = {
            "new-session": ["dAdDEPX", "csnFtxye"], "list-sessions": ["r", "Ff"], "attach-session": ["dErx", "ctf"], "kill-session": ["aCg", "ft"], "rename-session": ["", "t"], "detach-client": ["aP", "ts"],
            "has-session": ["", "t"], "switch-client": ["lnpErZ", "ctTO"], "new-window": ["abdkPS", "cenFtse"], "rename-window": ["", "t"], "select-window": ["lnpT", "t"], "next-window": ["a", "t"],
            "previous-window": ["a", "t"], "last-window": ["", "t"], "kill-window": ["a", "t"], "list-windows": ["r", "Ftf"], "split-window": ["bdefhIvPZk", "celEFpstTR"],
            "select-pane": ["DdeLlMmRUZ", "tT"], "last-pane": ["deZ", "t"], "kill-pane": ["a", "t"], "list-panes": ["asr", "Ft"], "resize-pane": ["DLMRTUZ", "txy"], "select-layout": ["Enop", "t"],
            "next-layout": ["", "t"], "previous-layout": ["", "t"], "break-pane": ["abdP", "Fnst"], "swap-pane": ["dDUZ", "st"], "display-panes": ["kNZ", "dstb"], "copy-mode": ["dekHMqSu", "st"],
            "paste-buffer": ["dpr", "bst"], "choose-tree": ["GhikNrswyZ", "FfKOtb"], "command-prompt": ["1bCeFikN", "IpTt"], "confirm-before": ["by", "pt"], "display-message": ["aIpv", "cFtd"],
            "set-option": ["aFgopqsuwU", "t"], "set-window-option": ["aFgoqu", "t"], "bind-key": ["nr", "NT"], "unbind-key": ["anq", "T"], "source-file": ["Fnqv", "t"], "send-prefix": ["2", "t"],
            "send-keys": ["FHlMRXN", "ct"], "refresh-client": ["cDlLSU", "ABCFtr"], "kill-server": ["", ""], "delete-buffer": ["", "b"], "show-buffer": ["", "b"],
        };
        const [b, v] = spec[name] ?? ["", ""];
        if (name === "bind-key") {
            // After the key, everything belongs to the command. Only read flags before the key.
            const flags = new Set<string>();
            const vals: Record<string, string> = {};
            let i = 0;
            for (; i < words.length; i++) {
                const wd = words[i];
                if (wd === "-n" || wd === "-r") flags.add(wd[1]);
                else if (wd === "-T" && i + 1 < words.length) vals.T = words[++i];
                else if (wd === "-N" && i + 1 < words.length) i++;
                else break;
            }
            return { flags, vals, rest: words.slice(i) };
        }
        if (name === "command-prompt" || name === "confirm-before" || name === "display-message" || name === "set-option" || name === "set-window-option") {
            // Flags first, then free text that may start with a dash (such as a template).
            return parseArgs(words, b, v);
        }
        return parseArgs(words, b, v);
    }

    private resolveName(w: string): string | null {
        if (ALIASES[w]) return ALIASES[w];
        if (COMMANDS.includes(w)) return w;
        const m = COMMANDS.filter((c) => c.startsWith(w));
        return m.length === 1 ? m[0] : null;
    }

    /** Save the text of ~/.tmux.conf (the config editor and the shell both write here). */
    writeConf(text: string) {
        this.files[CONF] = text;
    }

    fileText(path: string): string | undefined {
        return this.files[path] ?? STATIC_FILES[path];
    }

    private fmt(text: string, s: Sess | null, w: Win | null, p: Pane | null): string {
        return text
            .replace(/##/g, "\u0000")
            .replace(/#\{session_name\}|#S/g, s?.name ?? "")
            .replace(/#\{window_name\}|#W/g, w ? this.winName(w) : "")
            .replace(/#\{window_index\}|#I/g, w ? String(w.idx) : "")
            .replace(/#\{pane_index\}|#P/g, w && p ? String(this.paneLabel(w, p.id)) : "")
            .replace(/#H|#h/g, HOST)
            .replace(/\u0000/g, "#");
    }

    private attachTo(s: Sess) {
        this.client.sid = s.id;
        this.client.prefix = false;
                this.touch(s);
    }

    flagsOf(s: Sess, w: Win): string {
        let f = "";
        if (s.mru[0] === w.idx) f += "*";
        else if (s.mru[1] === w.idx) f += "-";
        if (w.zoomed !== null) f += "Z";
        return f;
    }

    // ---------- the status line ----------
    /** The left part, the window list and the window list entries with their columns. */
    statusParts(s: Sess) {
        const left = `[${s.name}] `.slice(0, 10);
        let text = left;
        const entries: { idx: number; start: number; end: number }[] = [];
        s.wins.forEach((w, i) => {
            const label = `${w.idx}:${this.winName(w)}${this.flagsOf(s, w)}`;
            if (i > 0) text += " ";
            entries.push({ idx: w.idx, start: text.length, end: text.length + label.length });
            text += label;
        });
        const right = `"${HOST}" ${CLOCK}`;
        return { left, text, entries, right };
    }
    statusLine(s: Sess): string {
        const { text, right } = this.statusParts(s);
        const width = SCREEN.w;
        if (text.length + 1 + right.length <= width) return text + " ".repeat(width - text.length - right.length) + right;
        return text.slice(0, width).padEnd(width);
    }

    // ---------- tree mode ----------
    treeItems(mode: "s" | "w"): TreeItem[] {
        const items: Omit<TreeItem, "key">[] = [];
        for (const s of [...this.sessions].sort((a, b) => a.name.localeCompare(b.name))) {
            items.push({ sid: s.id, idx: null, text: `${mode === "w" ? "- " : "+ "}${s.name}: ${s.wins.length} windows${this.client.sid === s.id ? " (attached)" : ""}` });
            if (mode === "w") {
                s.wins.forEach((w, i) => items.push({ sid: s.id, idx: w.idx, text: `  ${i === s.wins.length - 1 ? "└─>" : "├─>"} ${w.idx}: ${this.winName(w)}${this.flagsOf(s, w)} (${this.paneList(w).length} panes) [${this.area.w}x${this.area.h}]` }));
            }
        }
        const keys = "0123456789abcdefghijklmnopqrstuvwxyz";
        return items.map((it, i) => ({ ...it, key: keys[i] ?? " " }));
    }
    private treeChoose(it: TreeItem) {
        const s = this.sessions.find((x) => x.id === it.sid);
        if (!s) return;
        this.client.sid = s.id;
        if (it.idx !== null) this.selectWin(s, it.idx);
        else this.touch(s);
        this.client.tree = null;
        this.stats.treeChosen = true;
    }

    // ---------- copy mode ----------
    private enterCopy(w: Win, p: Pane, pageUp = false) {
        const r = rects(w.root, this.area).get(p.id)!;
        const full = w.zoomed === p.id ? this.area : r;
        const rows = contentRows(p.shell, full.w);
        const y = rows.length - 1;
        const top = Math.max(0, rows.length - full.h);
        p.copy = { rows, y, x: Math.min(rows[y].text.length, full.w - 1), top, h: full.h, sel: null };
        if (pageUp) this.copyAction(p, "page-up");
    }
    private copyAction(p: Pane, act: string) {
        const c = p.copy;
        if (!c) return;
        const last = c.rows.length - 1;
        const lim = (y: number) => Math.max(0, c.rows[y].text.length - 1);
        const follow = () => {
            if (c.y < c.top) c.top = c.y;
            if (c.y >= c.top + c.h) c.top = c.y - c.h + 1;
        };
        switch (act) {
            case "cursor-left":
                c.x = Math.max(0, Math.min(c.x, lim(c.y)) - 1);
                break;
            case "cursor-right":
                c.x = Math.min(lim(c.y), c.x + 1);
                break;
            case "cursor-up":
                if (c.y > 0) c.y--;
                c.x = Math.min(c.x, lim(c.y));
                follow();
                break;
            case "cursor-down":
                if (c.y < last) c.y++;
                c.x = Math.min(c.x, lim(c.y));
                follow();
                break;
            case "start-of-line":
                c.x = 0;
                break;
            case "end-of-line":
                c.x = lim(c.y);
                break;
            case "history-top":
                c.y = 0;
                c.x = 0;
                c.top = 0;
                break;
            case "history-bottom":
                c.y = last;
                c.x = lim(c.y);
                c.top = Math.max(0, c.rows.length - c.h);
                break;
            case "page-up":
            case "page-down": {
                const maxTop = Math.max(0, c.rows.length - c.h);
                const nt = act === "page-up" ? Math.max(0, c.top - c.h) : Math.min(maxTop, c.top + c.h);
                c.y = Math.max(0, Math.min(last, c.y + (nt - c.top)));
                c.top = nt;
                c.x = Math.min(c.x, lim(c.y));
                break;
            }
            case "next-word": {
                const t = c.rows[c.y].text;
                let i = c.x;
                while (i < t.length && t[i] !== " ") i++;
                while (i < t.length && t[i] === " ") i++;
                if (i >= t.length && c.y < last) {
                    c.y++;
                    c.x = 0;
                    follow();
                } else c.x = Math.min(i, lim(c.y));
                break;
            }
            case "previous-word": {
                const t = c.rows[c.y].text;
                let i = Math.min(c.x, t.length) - 1;
                while (i > 0 && t[i] === " ") i--;
                while (i > 0 && t[i - 1] !== " ") i--;
                c.x = Math.max(0, i);
                break;
            }
            case "begin-selection":
                c.sel = { x: c.x, y: c.y };
                break;
            case "clear-selection":
                c.sel = null;
                break;
            case "copy-selection-and-cancel":
                if (c.sel) this.buffers.unshift(this.selectedText(c));
                p.copy = null;
                break;
            case "cancel":
                p.copy = null;
                break;
        }
    }
    selectedText(c: Copy): string {
        if (!c.sel) return "";
        const a = c.sel.y < c.y || (c.sel.y === c.y && c.sel.x <= c.x) ? c.sel : { x: c.x, y: c.y };
        const b = a === c.sel ? { x: c.x, y: c.y } : c.sel;
        let out = "";
        for (let y = a.y; y <= b.y; y++) {
            const t = c.rows[y].text;
            if (y > a.y && !c.rows[y].cont) out += "\n";
            out += t.slice(y === a.y ? a.x : 0, y === b.y ? b.x + 1 : t.length);
        }
        return out;
    }

    // ---------- keys ----------
    /** One key press by the user. Names like "C-b", "%", "Up", "Enter", "Space", "M-Left". */
    key(raw: string) {
        const k = normKey(raw);
        if (!k) return;
        const c = this.client;
        c.msg = null;
        const s = this.session;
        if (!s) {
            this.shellKey(this.outer, k, { sid: null, pane: null, shell: true }, null);
            return;
        }
        if (c.prompt) return this.promptKey(k);
        if (c.confirm) {
            const cmd = c.confirm.cmd;
            c.confirm = null;
            if (k === "y") this.runFromClient(cmd);
            return;
        }
        if (c.panes) {
            c.panes = false;
            const w = this.curWin(s);
            if (w && /^\d$/.test(k)) {
                const id = this.paneList(w).find((pid) => this.paneLabel(w, pid) === Number(k));
                if (id !== undefined) {
                    this.unzoom(w);
                    this.selectPaneId(w, id);
                    this.stats.jumped = true;
                }
            }
            return;
        }
        if (c.tree) return this.treeKey(k);
        const w = this.curWin(s)!;
        const p = this.curPane(w)!;
        if (c.prefix) {
            c.prefix = false;
            const cmd = this.binds.prefix[k];
            if (cmd) {
                this.stats.keyRuns[k] = (this.stats.keyRuns[k] ?? 0) + 1;
                this.runFromClient(cmd);
            }
            return;
        }
        if (k === this.opts.prefix || (this.opts.prefix2 !== "None" && k === this.opts.prefix2)) {
            c.prefix = true;
            return;
        }
        const rootCmd = this.binds.root[k];
        if (rootCmd && !p.copy) {
            this.runFromClient(rootCmd);
            return;
        }
        if (p.copy) {
            const table = this.winOpt(w, "mode-keys") === "vi" ? COPY_KEYS.vi : COPY_KEYS.emacs;
            const act = table[k];
            if (act) this.copyAction(p, act);
            return;
        }
        if (this.winOpt(w, "synchronize-panes") === "on") {
            for (const id of this.paneList(w)) {
                const q = this.panes.get(id);
                if (q && !q.copy) this.paneKey(s, w, q, k);
            }
            return;
        }
        this.paneKey(s, w, p, k);
    }

    /** Keys from the browser. Returns true when the key was used. */
    keyEvent(e: KeyEventLike): boolean {
        const k = fromEvent(e);
        if (!k) return false;
        this.key(k);
        return true;
    }

    private runFromClient(cmd: string) {
        const r = this.run(cmd, { sid: this.client.sid, pane: null, shell: false });
        if (r.err) this.client.msg = r.err;
        else if (r.out.length && !this.client.msg) this.client.msg = r.out[0];
    }

    private promptKey(k: string) {
        const c = this.client;
        const pr = c.prompt!;
        if (k === "Escape" || k === "C-c" || k === "C-g") {
            c.prompt = null;
        } else if (k === "Enter") {
            c.prompt = null;
            const cmd = pr.template !== null ? pr.template.split("%%").join(pr.text) : pr.text;
            if (cmd.trim()) {
                this.stats.promptCmds.push(cmd.trim());
                this.runFromClient(cmd);
            }
        } else if (k === "BSpace") pr.text = pr.text.slice(0, -1);
        else if (k === "C-u") pr.text = "";
        else if (k === "C-w") pr.text = pr.text.replace(/\S*\s*$/, "");
        else if (k === "Space") pr.text += " ";
        else if (k.length === 1) pr.text += k;
    }

    private treeKey(k: string) {
        const c = this.client;
        const t = c.tree!;
        const items = this.treeItems(t.mode);
        if (k === "Up") t.sel = Math.max(0, t.sel - 1);
        else if (k === "Down") t.sel = Math.min(items.length - 1, t.sel + 1);
        else if (k === "Enter") this.treeChoose(items[t.sel]);
        else if (k === "q" || k === "Escape" || k === "C-c") c.tree = null;
        else {
            const hit = items.find((it) => it.key === k);
            if (hit) this.treeChoose(hit);
        }
    }

    /** A key typed into a pane: it goes to the shell of the pane. */
    private paneKey(s: Sess, w: Win, p: Pane, k: string) {
        this.shellKey(p.shell, k, { sid: s.id, pane: p.id, shell: true }, { s, w, p });
    }

    private shellKey(sh: Shell, k: string, ctx: Ctx, at: { s: Sess; w: Win; p: Pane } | null) {
        if (sh.prog) {
            if (k === "C-c" || k === "q") {
                if (k === "C-c" || sh.prog !== "tail") sh.prog = null;
            }
            return;
        }
        if (k === "Enter") {
            const line = sh.input;
            sh.input = "";
            this.shellRun(sh, line, ctx, at);
        } else if (k === "Space") sh.input += " ";
        else if (k === "BSpace") sh.input = sh.input.slice(0, -1);
        else if (k === "C-u") sh.input = "";
        else if (k === "C-c") {
            sh.lines.push(`${promptOf(sh)}${sh.input}^C`);
            sh.input = "";
        } else if (k === "C-l") sh.lines = [];
        else if (k === "C-d" && sh.input === "") {
            if (at) this.closePane(at.s, at.w, at.p.id);
        } else if (k.length === 1) sh.input += k;
        if (sh.lines.length > HISTORY_LIMIT) sh.lines.splice(0, sh.lines.length - HISTORY_LIMIT);
    }

    /** Mouse click on a cell of the screen (only when set -g mouse on). */
    click(col: number, row: number) {
        const s = this.session;
        if (!s || this.opts.mouse !== "on" || this.client.prompt || this.client.confirm || this.client.tree) return;
        this.stats.clicks++;
        this.client.panes = false;
        if (this.opts.status !== "off" && row === SCREEN.h - 1) {
            const hit = this.statusParts(s).entries.find((e) => col >= e.start && col < e.end);
            if (hit) this.selectWin(s, hit.idx);
            return;
        }
        const w = this.curWin(s)!;
        if (w.zoomed !== null) return;
        for (const [id, r] of rects(w.root, this.area)) {
            if (col >= r.x && col < r.x + r.w && row >= r.y && row < r.y + r.h) {
                this.selectPaneId(w, id);
                return;
            }
        }
    }

    /** Mouse wheel (only when set -g mouse on): up enters copy mode and scrolls. */
    wheel(up: boolean) {
        const s = this.session;
        if (!s || this.opts.mouse !== "on") return;
        const w = this.curWin(s)!;
        const p = this.curPane(w)!;
        if (!p.copy) {
            if (!up) return;
            this.enterCopy(w, p);
        }
        for (let i = 0; i < 3; i++) this.copyAction(p, up ? "cursor-up" : "cursor-down");
    }

    // ---------- the shell inside a pane ----------
    private shellRun(sh: Shell, line: string, ctx: Ctx, at: { s: Sess; w: Win; p: Pane } | null) {
        sh.lines.push(promptOf(sh) + line);
        const toks = tokenize(line, true);
        if (!toks.length) return;
        let words = toks.map((t) => (t.sep ? ";" : t.text));
        let redirect: { append: boolean; path: string } | null = null;
        const ri = words.findIndex((x, i) => (x === ">" || x === ">>") && !toks[i].sep);
        if (ri >= 0) {
            const path = words[ri + 1] ? normPath(words[ri + 1], sh.cwd) : null;
            if (!path) {
                sh.lines.push("bash: syntax error near unexpected token `newline'");
                return;
            }
            redirect = { append: words[ri] === ">>", path };
            words = words.slice(0, ri);
        }
        const cmd = words[0];
        const say = (...l: string[]) => sh.lines.push(...l);
        const home = sh.cwd;
        const listing = (dir: string, all: boolean) => {
            const base = TREE[dir];
            if (!base) return null;
            const extra = Object.keys(this.files).filter((f) => f.slice(0, f.lastIndexOf("/")) === dir && !f.slice(f.lastIndexOf("/") + 1).startsWith(".")).map((f) => f.slice(f.lastIndexOf("/") + 1));
            const hidden = all ? Object.keys(this.files).filter((f) => f.slice(0, f.lastIndexOf("/")) === dir && f.slice(f.lastIndexOf("/") + 1).startsWith(".")).map((f) => f.slice(f.lastIndexOf("/") + 1)) : [];
            return [...new Set([...base, ...extra, ...hidden])].sort();
        };
        let out: string[] = [];
        switch (cmd) {
            case "echo":
                out = [words.slice(1).join(" ")];
                break;
            case "ls": {
                const all = words.includes("-a") || words.includes("-la") || words.includes("-al");
                const target = words.slice(1).find((x) => !x.startsWith("-"));
                const dir = target ? normPath(target, home) : home;
                const l = dir ? listing(dir, all) : null;
                if (!l) say(`ls: cannot access '${target}': No such file or directory`);
                else out = [l.join("  ")];
                break;
            }
            case "pwd":
                out = [homePath(home)];
                break;
            case "cd": {
                const target = words[1] ?? "~";
                const dir = normPath(target, home);
                if (dir && TREE[dir]) sh.cwd = dir;
                else say(`bash: cd: ${target}: No such file or directory`);
                break;
            }
            case "clear":
                sh.lines = [];
                return;
            case "cat": {
                const path = words[1] ? normPath(words[1], home) : null;
                const text = path ? this.fileText(path) : undefined;
                if (text === undefined) say(`cat: ${words[1] ?? ""}: No such file or directory`);
                else out = text.split("\n");
                break;
            }
            case "whoami":
                out = [USER];
                break;
            case "hostname":
                out = [HOST];
                break;
            case "date":
                out = ["Mon Dec  7 09:41:00 UTC 2026"];
                break;
            case "seq": {
                const nums = words.slice(1).map(Number);
                const [from, to] = nums.length === 1 ? [1, nums[0]] : [nums[0], nums[1]];
                if (!Number.isInteger(from) || !Number.isInteger(to) || to - from > 500) say("seq: invalid argument");
                else for (let i = from; i <= to; i++) out.push(String(i));
                break;
            }
            case "top":
            case "htop":
                sh.prog = "top";
                return;
            case "tail":
                if (words[1] === "-f") {
                    sh.prog = "tail";
                    return;
                }
                say("tail: this practice shell only knows tail -f FILE");
                break;
            case "help":
                out = ["Try: echo, ls, pwd, cd, cat, clear, seq 30, top, tail -f app.log, exit and tmux ...", "Example: tmux new -s work"];
                break;
            case "exit":
            case "logout":
                if (at) {
                    this.closePane(at.s, at.w, at.p.id);
                    return;
                }
                say("logout (this is a practice terminal, so it stays open)");
                break;
            case "tmux": {
                const r = this.run(joinWords(words.slice(1)) || "new-session", ctx);
                out = r.out;
                if (r.err) say(r.err);
                break;
            }
            default:
                say(`bash: ${cmd}: command not found`);
        }
        if (redirect) {
            const text = out.join("\n");
            const old = this.fileText(redirect.path);
            this.files[redirect.path] = redirect.append && old !== undefined ? `${old.replace(/\n$/, "")}\n${text}` : text;
            return;
        }
        sh.lines.push(...out);
    }
}

// ---------- playing a list of steps (used by missions, the "do it for me" button and the tests) ----------
/**
 * Steps:  "$ text" types text and Enter in the active shell.  ": cmd" opens the tmux prompt (prefix then colon), types cmd and Enter.
 * "keys: C-b % Up" presses the keys in order.  "click 40 5" clicks a cell.  "conf: line1\nline2" writes ~/.tmux.conf.
 */
export function play(t: Tmux, steps: string[]) {
    const type = (text: string) => {
        for (const ch of text) t.key(ch === " " ? "Space" : ch);
    };
    for (const step of steps) {
        if (step.startsWith("$ ")) {
            type(step.slice(2));
            t.key("Enter");
        } else if (step.startsWith(": ")) {
            t.key(t.prefixKey);
            t.key(":");
            type(step.slice(2));
            t.key("Enter");
        } else if (step.startsWith("keys: ")) {
            for (const k of step.slice(6).trim().split(/\s+/)) t.key(k);
        } else if (step.startsWith("click ")) {
            const [x, y] = step.slice(6).split(/\s+/).map(Number);
            t.click(x, y);
        } else if (step.startsWith("conf: ")) {
            t.writeConf(step.slice(6));
        } else throw new Error(`bad step: ${step}`);
    }
}
