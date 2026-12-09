// A small simulated GNU Emacs: one frame, windows, buffers, point and mark, kill ring, undo, isearch, query-replace,
// the minibuffer, files, keyboard macros, rectangles and registers. Pure TypeScript, no React.
// The dojo simplifies things in places. The list is in missions.ts (SIMPLIFIED) and in the cheat sheet.
import { CMDS, describeResult } from "./commands";
import { AREA, DEFAULT_FILES, SCRATCH_TEXT, baseName, modeForFile } from "./consts";
import { lookup } from "./keymap";
import { emacsLabel, emacsLabels, normKey } from "./keys";
import { findBackward, findForward, foldFor, lineCount, lineEnd, lineOf, matchCase, posOfLine } from "./text";
import { canSplit, layout, leaf, order, remove, shapeOf, split, type Rect, type WNode } from "./window-tree";

export { AREA, COLS, ROWS, DEFAULT_FILES, SCRATCH_TEXT, TUTORIAL_TEXT, FILL_COLUMN, baseName } from "./consts";

export class EmacsError extends Error {}

export type Snap = { text: string; pt: number };
export type Buf = {
    name: string;
    text: string;
    file: string | null;
    mode: string;
    mod: boolean;
    readOnly: boolean;
    mark: number | null;
    markActive: boolean;
    markRing: number[];
    hist: Snap[];
    savedText: string;
    lastPt: number;
    groupOpen: boolean;
    groupN: number;
};
export type Win = { id: number; buf: string; pt: number; top: number; popup: boolean; prev: string[] };
export type Arg = { n: number; given: boolean; plain: boolean };
export const NOARG: Arg = { n: 1, given: false, plain: false };

type Kind = "strict" | "confirm" | "free" | "yesno" | "number";
export type Mini = { prompt: string; input: string; pos: number; kind: Kind; cands: string[]; def: string; done: (v: string) => void; partialTab: boolean; xcmd: boolean };
type IState = { text: string; pt: number; ms: number; me: number; failing: boolean; wrapped: boolean };
type Isearch = { fwd: boolean; start: number; states: IState[] };
type Qr = { from: string; to: string; fold: boolean; limit: number | null; at: number; cur: { s: number; e: number } | null; count: number; waitNext: boolean };
type ReadChar = { prompt: string; yn: boolean; cb: (ch: string) => void };
type Reg = { kind: "text"; text: string } | { kind: "point"; buf: string; pos: number };
type ArgState = { cu: number; digits: string; neg: boolean; closed: boolean; meta: boolean };

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const printable = (k: string) => k === "Space" || (k.length === 1 && k >= " ");

export class Emacs {
    fs: Record<string, string>;
    bufs: Buf[] = [];
    recent: string[] = [];
    wins = new Map<number, Win>();
    tree: WNode;
    sel: number;
    private nextWin = 1;
    // kill ring and friends
    kr: string[] = [];
    krPtr = 0;
    yankInfo: { start: number; end: number; plain: boolean } | null = null;
    killed = false;
    prevKilled = false;
    killedLast = false;
    last = "";
    cur = "";
    rectKill: string[] | null = null;
    registers: Record<string, Reg> = {};
    lastSearch = "";
    goalCol: number | null = null;
    recenterStep = 0;
    undoPtr = -1;
    // input state
    pending: string[] = [];
    argState: ArgState | null = null;
    metaPending = false;
    msg = "";
    completions: string[] | null = null;
    mini: Mini | null = null;
    isearch: Isearch | null = null;
    qr: Qr | null = null;
    readChar: ReadChar | null = null;
    describing: "full" | "brief" | null = null;
    // macros
    macro: string[] | null = null;
    defining = false;
    rec: string[] = [];
    counter = 0;
    replaying = 0;
    macroRepeat = false;
    private cmdRaw = 0;
    // bookkeeping
    keyCount = 0;
    bells = 0;
    errored = false;
    private touched = new Set<string>();
    private groupInsert = false;
    /** Commands that ran, in order (the last 200). Handy for checks and tests. */
    log: string[] = [];

    constructor(files: Record<string, string> = DEFAULT_FILES) {
        this.fs = { ...files };
        const scratch = this.newBuffer("*scratch*", SCRATCH_TEXT, null, "Lisp Interaction");
        const id = this.nextWin++;
        this.wins.set(id, { id, buf: scratch.name, pt: 0, top: 0, popup: false, prev: [] });
        this.tree = leaf(id);
        this.sel = id;
        this.recent = [scratch.name];
    }

    // ---------- the current buffer, window and point ----------
    get win(): Win {
        return this.wins.get(this.sel)!;
    }
    get cb(): Buf {
        return this.bufByName(this.win.buf)!;
    }
    get text(): string {
        return this.cb.text;
    }
    get pt(): number {
        return this.win.pt;
    }
    set pt(v: number) {
        this.win.pt = clamp(v, 0, this.cb.text.length);
    }
    bufByName(name: string): Buf | undefined {
        return this.bufs.find((b) => b.name === name);
    }
    bufText(name: string): string | undefined {
        return this.bufByName(name)?.text;
    }
    newBuffer(name: string, text = "", file: string | null = null, mode = "Fundamental"): Buf {
        const b: Buf = { name, text, file, mode, mod: false, readOnly: false, mark: null, markActive: false, markRing: [], hist: [], savedText: text, lastPt: 0, groupOpen: false, groupN: 0 };
        this.bufs.push(b);
        return b;
    }
    say(s: string) {
        this.msg = s;
    }
    err(s: string): never {
        throw new EmacsError(s);
    }
    get windowOrder(): number[] {
        return order(this.tree);
    }
    rects(): Map<number, Rect> {
        return layout(this.tree, AREA);
    }
    rowsOf(id: number): number {
        return this.rects().get(id)!.h - 1;
    }
    /** The window layout as a string: a buffer name, or v(top,bottom) / h(left,right). */
    shape(): string {
        return shapeOf(this.tree, (id) => this.wins.get(id)!.buf);
    }
    /** Index (in C-x o order) of the selected window. */
    get selIndex(): number {
        return this.windowOrder.indexOf(this.sel);
    }
    /** Names of the buffers shown in the windows, in C-x o order. */
    get shown(): string[] {
        return this.windowOrder.map((id) => this.wins.get(id)!.buf);
    }
    get region(): [number, number] | null {
        const b = this.cb;
        if (b.mark === null || !b.markActive) return null;
        return [Math.min(b.mark, this.pt), Math.max(b.mark, this.pt)];
    }

    // ---------- editing primitives ----------
    /** Replace text[a, b) by s in buffer bf. Records undo, moves marks and the points of other windows, and sets the modified flag. */
    edit(a: number, b: number, s: string, bf: Buf = this.cb) {
        if (bf.readOnly) this.err(`Buffer is read-only: #<buffer ${bf.name}>`);
        if (!this.touched.has(bf.name)) {
            this.touched.add(bf.name);
            const point = this.cb === bf ? this.pt : bf.lastPt;
            if (this.groupInsert && bf.groupOpen && bf.groupN < 20) bf.groupN++;
            else {
                bf.hist.push({ text: bf.text, pt: point });
                bf.groupOpen = this.groupInsert;
                bf.groupN = 1;
            }
        }
        const d = s.length - (b - a);
        const adj = (p: number) => (p >= b && p > a ? p + d : p > a ? a : p);
        bf.text = bf.text.slice(0, a) + s + bf.text.slice(b);
        if (bf.mark !== null) bf.mark = adj(bf.mark);
        bf.markRing = bf.markRing.map(adj);
        for (const w of this.wins.values()) if (w.buf === bf.name) w.pt = clamp(adj(w.pt), 0, bf.text.length);
        for (const r of Object.values(this.registers)) if (r.kind === "point" && r.buf === bf.name) r.pos = clamp(adj(r.pos), 0, bf.text.length);
        bf.mod = true;
    }
    /** Insert s at point, leaving point after it. */
    insert(s: string) {
        const at = this.pt;
        this.edit(at, at, s);
        this.pt = at + s.length;
    }
    /** Set the text of a special buffer (*Help*, *Buffer List*) without undo or the read-only check. */
    setRaw(b: Buf, text: string) {
        b.text = text;
        b.savedText = text;
        b.mod = false;
        b.hist = [];
        for (const w of this.wins.values()) if (w.buf === b.name) w.pt = clamp(w.pt, 0, text.length);
    }
    /** Kill text: push on the kill ring, or join the last kill when the previous command also killed. */
    killNew(text: string, backward = false) {
        if (this.prevKilled && this.kr.length) this.kr[0] = backward ? text + this.kr[0] : this.kr[0] + text;
        else {
            this.kr.unshift(text);
            if (this.kr.length > 60) this.kr.pop();
        }
        this.krPtr = 0;
        this.killed = true;
    }
    setMark(pos: number, activate: boolean, b: Buf = this.cb) {
        if (b.mark !== null) {
            b.markRing.unshift(b.mark);
            if (b.markRing.length > 16) b.markRing.pop();
        }
        b.mark = pos;
        b.markActive = activate;
    }
    deactivateMark() {
        this.cb.markActive = false;
    }

    // ---------- buffers ----------
    private touch(name: string) {
        this.recent = [name, ...this.recent.filter((n) => n !== name)];
    }
    /** Show a buffer in a window. */
    showBuffer(w: Win, name: string) {
        const old = this.bufByName(w.buf);
        if (old) old.lastPt = w.pt;
        if (old && old.name !== name) w.prev = [...w.prev.filter((n) => n !== old.name), old.name].slice(-8);
        const nb = this.bufByName(name)!;
        w.buf = name;
        w.pt = clamp(nb.lastPt, 0, nb.text.length);
        w.top = 0;
        this.touch(name);
    }
    switchTo(name: string, create = true) {
        let b = this.bufByName(name);
        if (!b) {
            if (!create) this.err(`No such buffer: ${name}`);
            b = this.newBuffer(name);
            this.say("(New buffer)");
        }
        this.showBuffer(this.win, name);
    }
    /** The buffer C-x b picks when you press RET alone: the most recent one that is not on screen. */
    otherBuffer(exclude: string[] = [this.win.buf]): string | null {
        const shown = new Set(this.shown);
        const ok = (n: string) => !exclude.includes(n) && !n.startsWith(" ") && !!this.bufByName(n);
        return this.recent.find((n) => ok(n) && !shown.has(n)) ?? this.recent.find(ok) ?? null;
    }
    uniqueName(base: string): string {
        if (!this.bufByName(base)) return base;
        for (let i = 2; ; i++) if (!this.bufByName(`${base}<${i}>`)) return `${base}<${i}>`;
    }
    renameBuffer(b: Buf, name: string) {
        const old = b.name;
        b.name = name;
        this.recent = this.recent.map((n) => (n === old ? name : n));
        for (const w of this.wins.values()) {
            if (w.buf === old) w.buf = name;
            w.prev = w.prev.map((n) => (n === old ? name : n));
        }
        for (const r of Object.values(this.registers)) if (r.kind === "point" && r.buf === old) r.buf = name;
    }
    /** C-x C-f without the minibuffer. Opens or switches to the buffer visiting the file in the selected window. */
    visit(file: string) {
        const f = file.replace(/^~\//, "");
        if (!f || f.endsWith("/")) this.err("The dojo has no directory editor (Dired).");
        const have = this.bufs.find((b) => b.file === f);
        if (have) {
            this.showBuffer(this.win, have.name);
            return;
        }
        const exists = Object.prototype.hasOwnProperty.call(this.fs, f);
        const b = this.newBuffer(this.uniqueName(baseName(f)), exists ? this.fs[f] : "", f, modeForFile(f));
        if (!exists) this.say("(New file)");
        this.showBuffer(this.win, b.name);
    }
    killBuffer(name: string) {
        const b = this.bufByName(name);
        if (!b) this.err(`No such buffer: ${name}`);
        this.bufs = this.bufs.filter((x) => x !== b);
        this.recent = this.recent.filter((n) => n !== name);
        let repl = this.otherBuffer([name]);
        if (!repl) {
            this.newBuffer("*scratch*", SCRATCH_TEXT, null, "Lisp Interaction");
            repl = "*scratch*";
        }
        for (const w of this.wins.values()) if (w.buf === name) this.showBuffer(w, repl);
        this.undoPtr = -1;
    }
    /** Show a buffer in another window. With one window, split it. Returns the window used. The selection does not change. */
    displayOther(name: string): Win {
        const showing = [...this.wins.values()].find((w) => w.buf === name && w.id !== this.sel);
        if (showing) return showing;
        const ord = this.windowOrder;
        let target: Win;
        if (ord.length === 1) {
            const nw = this.splitSelected("v", false);
            nw.popup = true;
            target = nw;
        } else target = this.wins.get(ord[(ord.indexOf(this.sel) + 1) % ord.length])!;
        this.showBuffer(target, name);
        return target;
    }

    // ---------- windows ----------
    splitSelected(dir: "v" | "h", keepMsg = true): Win {
        const r = this.rects().get(this.sel)!;
        if (!canSplit(r, dir)) this.err(`Window #<window ${this.sel}> too small for splitting`);
        void keepMsg;
        const id = this.nextWin++;
        const w = this.win;
        const nw: Win = { id, buf: w.buf, pt: w.pt, top: w.top, popup: false, prev: [...w.prev] };
        this.wins.set(id, nw);
        this.tree = split(this.tree, this.sel, id, dir);
        return nw;
    }
    selectWindow(id: number) {
        const old = this.win;
        const ob = this.bufByName(old.buf);
        if (ob) ob.lastPt = old.pt;
        this.sel = id;
    }
    deleteWindow(id: number) {
        if (this.windowOrder.length === 1) this.err("Attempt to delete minibuffer or sole ordinary window");
        const r = remove(this.tree, id)!;
        const gone = this.wins.get(id)!;
        const ob = this.bufByName(gone.buf);
        if (ob) ob.lastPt = gone.pt;
        this.tree = r.tree;
        this.wins.delete(id);
        if (this.sel === id) this.sel = r.heir;
    }
    deleteOthers() {
        for (const id of this.windowOrder) if (id !== this.sel) this.wins.delete(id);
        this.tree = leaf(this.sel);
    }
    /** A click or tap on the screen: select the window under it and move point to the character there. */
    click(x: number, y: number) {
        if (this.mini || this.isearch || this.qr || this.readChar) return;
        for (const [id, r] of this.rects()) {
            if (x < r.x || x >= r.x + r.w || y < r.y || y >= r.y + r.h - 1) continue;
            if (id !== this.sel) this.selectWindow(id);
            const t = this.text;
            const li = this.win.top + (y - r.y);
            if (li < lineCount(t)) {
                const start = posOfLine(t, li + 1);
                this.pt = start + Math.min(x - r.x, lineEnd(t, start) - start);
            }
            this.goalCol = null;
            this.ensureVisible();
            return;
        }
    }
    /** Scroll so point is on the screen. Emacs recenters when point leaves the window. */
    ensureVisible() {
        const rects = this.rects();
        for (const w of this.wins.values()) {
            const r = rects.get(w.id);
            const b = this.bufByName(w.buf);
            if (!r || !b) continue;
            const rows = Math.max(1, r.h - 1);
            const total = b.text.split("\n").length;
            w.pt = clamp(w.pt, 0, b.text.length);
            const line = lineOf(b.text, w.pt) - 1;
            w.top = clamp(w.top, 0, Math.max(0, total - 1));
            if (line < w.top || line >= w.top + rows) w.top = clamp(line - Math.floor(rows / 2), 0, Math.max(0, total - 1));
        }
    }

    // ---------- minibuffer ----------
    openMini(prompt: string, kind: Kind, done: (v: string) => void, o: { cands?: string[]; def?: string; init?: string; xcmd?: boolean } = {}) {
        const init = o.init ?? "";
        this.mini = { prompt, input: init, pos: init.length, kind, cands: o.cands ?? [], def: o.def ?? "", done, partialTab: false, xcmd: !!o.xcmd };
    }
    /** One-key yes or no question (y-or-n-p). */
    askYN(prompt: string, cb: (yes: boolean) => void) {
        this.readChar = { prompt: `${prompt}(y or n) `, yn: true, cb: (c) => cb(c === "y") };
    }
    askChar(prompt: string, cb: (ch: string) => void) {
        this.readChar = { prompt, yn: false, cb };
    }
    private complete(m: Mini): boolean {
        const hits = m.cands.filter((c) => c.startsWith(m.input));
        if (!hits.length) {
            this.say("[No match]");
            return false;
        }
        let lcp = hits[0];
        for (const h of hits) while (!h.startsWith(lcp)) lcp = lcp.slice(0, -1);
        if (hits.length === 1) {
            m.input = hits[0];
            m.pos = m.input.length;
            this.say(hits[0] === lcp && m.input === hits[0] ? "[Sole completion]" : "");
            return true;
        }
        if (lcp.length > m.input.length) {
            m.input = lcp;
            m.pos = lcp.length;
            m.partialTab = true;
        } else this.completions = hits;
        if (hits.includes(m.input)) this.say("[Complete, but not unique]");
        return false;
    }
    private miniKey(k: string) {
        const m = this.mini!;
        const wasPartial = m.partialTab;
        m.partialTab = false;
        if (k === "C-g") {
            this.mini = null;
            this.say("Quit");
            return;
        }
        if (k === "Enter") {
            this.submitMini(m, wasPartial);
            return;
        }
        if (k === "Tab" || (k === "Space" && m.xcmd)) {
            if (m.cands.length) this.complete(m);
            else if (m.kind !== "yesno") this.say("[No completions]");
            return;
        }
        const ins = (s: string) => {
            m.input = m.input.slice(0, m.pos) + s + m.input.slice(m.pos);
            m.pos += s.length;
        };
        if (printable(k)) ins(k === "Space" ? " " : k);
        else if (k === "BSpace" && m.pos > 0) {
            m.input = m.input.slice(0, m.pos - 1) + m.input.slice(m.pos);
            m.pos--;
        } else if ((k === "C-d" || k === "DC") && m.pos < m.input.length) m.input = m.input.slice(0, m.pos) + m.input.slice(m.pos + 1);
        else if (k === "C-a" || k === "Home") m.pos = 0;
        else if (k === "C-e" || k === "End") m.pos = m.input.length;
        else if ((k === "C-f" || k === "Right") && m.pos < m.input.length) m.pos++;
        else if ((k === "C-b" || k === "Left") && m.pos > 0) m.pos--;
        else if (k === "C-k") m.input = m.input.slice(0, m.pos);
        else if (k === "C-y" && this.kr.length) ins(this.kr[this.krPtr].replace(/\n/g, " "));
        m.partialTab = false;
    }
    private submitMini(m: Mini, wasPartial: boolean) {
        let v = m.input;
        if (m.kind === "strict") {
            if (!m.cands.includes(v)) {
                const hits = m.cands.filter((c) => c.startsWith(v));
                if (hits.length === 1 && v) v = hits[0];
                else {
                    if (hits.length > 1) this.complete(m);
                    else this.say("[No match]");
                    return;
                }
            }
        } else if (m.kind === "confirm") {
            if (!v && m.def) v = m.def;
            else if (v && !m.cands.includes(v) && wasPartial) {
                this.say("[Confirm]");
                return;
            }
        } else if (m.kind === "yesno") {
            if (v !== "yes" && v !== "no") {
                this.say("Please answer yes or no.");
                return;
            }
        } else if (m.kind === "number") {
            if (!/^-?\d+$/.test(v.trim())) {
                this.say("Please enter a number.");
                return;
            }
        }
        this.mini = null;
        m.done(v);
    }

    // ---------- incremental search ----------
    startIsearch(fwd: boolean) {
        this.isearch = { fwd, start: this.pt, states: [{ text: "", pt: this.pt, ms: -1, me: -1, failing: false, wrapped: false }] };
    }
    get isearchState(): IState | null {
        return this.isearch ? this.isearch.states[this.isearch.states.length - 1] : null;
    }
    private isearchPush(s: IState) {
        this.isearch!.states.push(s);
        this.pt = s.pt;
    }
    private isearchFind(text: string, from: number, wrapped: boolean, s: IState) {
        const is = this.isearch!;
        const t = this.text;
        if (is.fwd) {
            const i = findForward(t, from, text);
            if (i >= 0) return this.isearchPush({ text, pt: i + text.length, ms: i, me: i + text.length, failing: false, wrapped });
        } else {
            const i = findBackward(t, from, text);
            if (i >= 0) return this.isearchPush({ text, pt: i, ms: i, me: i + text.length, failing: false, wrapped });
        }
        this.isearchPush({ ...s, text, failing: true, wrapped });
    }
    private isearchKey(k: string) {
        const is = this.isearch!;
        const s = this.isearchState!;
        if (k === "C-s" || k === "C-r") {
            const fwd = k === "C-s";
            if (fwd !== is.fwd) {
                is.fwd = fwd;
                let text = s.text;
                if (!text && this.lastSearch) text = this.lastSearch;
                if (text !== s.text) return this.isearchFind(text, this.pt, false, s);
                if (s.ms >= 0 && !s.failing) this.isearchPush({ ...s, pt: fwd ? s.me : s.ms });
                else this.isearchPush({ ...s });
                return;
            }
            let text = s.text;
            if (!text) {
                if (!this.lastSearch) return;
                text = this.lastSearch;
                return this.isearchFind(text, this.pt, false, s);
            }
            if (s.failing) return this.isearchFind(text, fwd ? 0 : this.text.length, true, s);
            return this.isearchFind(text, fwd ? s.me : s.ms, s.wrapped, s);
        }
        if (k === "BSpace") {
            if (is.states.length > 1) {
                is.states.pop();
                this.pt = this.isearchState!.pt;
            }
            return;
        }
        if (k === "Enter") return this.exitIsearch();
        if (k === "C-g") {
            if (s.failing) {
                while (is.states.length > 1 && is.states[is.states.length - 1].failing) is.states.pop();
                this.pt = this.isearchState!.pt;
                return;
            }
            this.pt = is.start;
            this.isearch = null;
            this.say("Quit");
            return;
        }
        if (printable(k)) {
            const text = s.text + (k === "Space" ? " " : k);
            if (is.fwd) return this.isearchFind(text, s.ms >= 0 ? s.ms : this.pt, s.wrapped, s);
            // a longer search text may still match at the same place, so the match may end later than before
            return this.isearchFind(text, s.ms >= 0 ? s.ms + text.length : this.pt, s.wrapped, s);
        }
        // any other key ends the search and then does its own job
        this.exitIsearch();
        this.process(k);
    }
    exitIsearch() {
        const is = this.isearch;
        if (!is) return;
        const s = this.isearchState!;
        this.isearch = null;
        if (s.text) this.lastSearch = s.text;
        if (this.pt !== is.start && !this.cb.markActive) {
            this.setMark(is.start, false);
            this.say("Mark saved where search started");
        }
        if (this.replaying && s.failing) this.err(`Failing I-search: ${s.text}`);
    }

    // ---------- query replace ----------
    startQuery(from: string, to: string, query: boolean) {
        if (!from) this.err("Empty search string");
        const reg = this.region;
        const q: Qr = { from, to, fold: foldFor(from), limit: reg ? reg[1] : null, at: reg ? reg[0] : this.pt, cur: null, count: 0, waitNext: false };
        if (reg) {
            this.pt = reg[0];
            this.deactivateMark();
        }
        this.qr = q;
        if (!query) {
            this.qrAll();
            return;
        }
        this.qrNext();
    }
    private qrFind(): { s: number; e: number } | null {
        const q = this.qr!;
        const i = findForward(this.text, q.at, q.from, q.fold);
        if (i < 0) return null;
        if (q.limit !== null && i + q.from.length > q.limit) return null;
        return { s: i, e: i + q.from.length };
    }
    private qrNext() {
        const q = this.qr!;
        q.waitNext = false;
        const m = this.qrFind();
        if (!m) return this.qrFinish();
        q.cur = m;
        this.pt = m.e;
    }
    private qrReplaceCur() {
        const q = this.qr!;
        const { s, e } = q.cur!;
        const matched = this.text.slice(s, e);
        const rep = q.fold ? matchCase(matched, q.to) : q.to;
        this.edit(s, e, rep);
        this.pt = s + rep.length;
        q.at = s + rep.length;
        if (q.limit !== null) q.limit += rep.length - (e - s);
        q.count++;
        q.cur = null;
    }
    private qrAll() {
        const q = this.qr!;
        for (let m = this.qrFind(); m; m = this.qrFind()) {
            q.cur = m;
            this.qrReplaceCur();
        }
        this.qrFinish();
    }
    private qrFinish(quit = false) {
        const q = this.qr!;
        this.qr = null;
        this.say(quit ? "Quit" : `Replaced ${q.count} occurrence${q.count === 1 ? "" : "s"}`);
    }
    private qrKey(k: string) {
        const q = this.qr!;
        if (q.waitNext) {
            if (k === "Space" || k === "BSpace" || k === "y" || k === "n" || k === "DC") return this.qrNext();
        } else if (k === "y" || k === "Space") {
            this.qrReplaceCur();
            return this.qrNext();
        } else if (k === "n" || k === "BSpace" || k === "DC") {
            q.at = q.cur!.e;
            return this.qrNext();
        } else if (k === ",") {
            this.qrReplaceCur();
            q.waitNext = true;
            return;
        } else if (k === ".") {
            this.qrReplaceCur();
            return this.qrFinish();
        } else if (k === "!") {
            this.qrReplaceCur();
            return this.qrAll();
        } else if (k === "q" || k === "Enter") return this.qrFinish();
        if (k === "C-g") return this.qrFinish(true);
        if (k === "?" || k === "C-h") {
            this.say("Type Space or y to replace, Delete or n to skip, RET or q to exit, . to replace and exit, ! to replace all.");
            return;
        }
        this.qrFinish();
        this.msg = "";
        this.process(k);
    }

    // ---------- keyboard input ----------
    private isIdle() {
        return !this.pending.length && !this.argState && !this.metaPending && !this.mini && !this.isearch && !this.qr && !this.readChar && !this.describing;
    }
    /** Press one key. Names as in keys.ts ("C-x", "M-f", "a", "Enter"). Unknown names are ignored. */
    key(raw: string) {
        const k = normKey(raw);
        if (!k) return;
        this.keyCount++;
        if (this.isIdle()) this.cmdRaw = 0;
        this.cmdRaw++;
        if (this.defining) this.rec.push(k);
        this.dispatch(k);
    }
    private dispatch(k: string) {
        this.errored = false;
        this.touched = new Set();
        try {
            this.process(k);
        } catch (e) {
            if (!(e instanceof EmacsError)) throw e;
            this.fail(e.message);
        }
        this.ensureVisible();
    }
    private fail(msg: string) {
        this.msg = msg;
        this.pending = [];
        this.argState = null;
        this.metaPending = false;
        this.describing = null;
        this.isearch = null;
        this.qr = null;
        this.readChar = null;
        this.macroRepeat = false;
        this.errored = true;
        this.last = "";
        this.killedLast = false;
        this.bells++;
    }
    /** Cancel what is going on (C-g). */
    quit() {
        this.pending = [];
        this.argState = null;
        this.metaPending = false;
        this.describing = null;
        this.macroRepeat = false;
    }
    private process(k0: string) {
        let k = k0 === "F1" ? "C-h" : k0;
        this.msg = "";
        this.completions = null;
        if (k === "Escape") {
            if (this.mini) return;
            if (this.readChar) {
                this.readChar = null;
                this.say("Quit");
                return;
            }
            if (this.isearch) this.exitIsearch();
            else if (this.qr) this.qrFinish();
            this.metaPending = true;
            return;
        }
        if (this.metaPending) {
            this.metaPending = false;
            if (!/^[CM]-/.test(k)) k = `M-${k}`;
        }
        if (this.mini) return this.miniKey(k);
        if (this.readChar) return this.readCharKey(k);
        if (this.isearch) return this.isearchKey(k);
        if (this.qr) return this.qrKey(k);
        this.normalKey(k);
    }
    private readCharKey(k: string) {
        const rc = this.readChar!;
        if (k === "C-g") {
            this.readChar = null;
            this.say("Quit");
            return;
        }
        if (rc.yn) {
            if (k === "y" || k === "Y" || k === "Space") {
                this.readChar = null;
                return rc.cb("y");
            }
            if (k === "n" || k === "N" || k === "BSpace") {
                this.readChar = null;
                return rc.cb("n");
            }
            this.say("Please answer y or n.");
            return;
        }
        if (printable(k)) {
            this.readChar = null;
            return rc.cb(k === "Space" ? " " : k);
        }
        this.say("Type one character, for example a letter.");
    }
    /** Handle C-u, M-digit and the digits that follow. Returns true when the key was part of a prefix argument. */
    private prefixKey(k: string): boolean {
        let s = this.argState;
        if (k === "C-u") {
            if (!s) this.argState = { cu: 1, digits: "", neg: false, closed: false, meta: false };
            else if (s.digits === "" && !s.neg && !s.meta) s.cu++;
            else s.closed = true;
            return true;
        }
        const m = /^M-([0-9-])$/.exec(k);
        if (m) {
            if (!s || s.closed) s = this.argState = { cu: 0, digits: "", neg: false, closed: false, meta: true };
            if (m[1] === "-") {
                if (!s.digits && !s.neg) s.neg = true;
            } else s.digits += m[1];
            return true;
        }
        if (s && !s.closed && s.cu <= 1) {
            if (/^[0-9]$/.test(k)) {
                s.digits += k;
                return true;
            }
            if (k === "-" && !s.digits && !s.neg) {
                s.neg = true;
                return true;
            }
        }
        return false;
    }
    private takeArg(): Arg {
        const s = this.argState;
        this.argState = null;
        if (!s) return NOARG;
        if (s.digits) return { n: (s.neg ? -1 : 1) * parseInt(s.digits, 10), given: true, plain: false };
        if (s.neg) return { n: -1, given: true, plain: false };
        return { n: 4 ** Math.max(1, s.cu), given: true, plain: true };
    }
    private specialKey(k: string): boolean {
        const m = this.cb.mode;
        if (m !== "Help" && m !== "Buffer Menu") return false;
        if (k === "q") {
            this.exec("quit-window", NOARG);
            return true;
        }
        if (k === "Enter" && m === "Buffer Menu") {
            this.exec("buffer-menu-this-window", NOARG);
            return true;
        }
        return false;
    }
    private normalKey(k: string) {
        if (k === "C-g") {
            this.quit();
            this.exec("keyboard-quit", NOARG);
            return;
        }
        if (this.macroRepeat) {
            this.macroRepeat = false;
            if (k === "e") {
                this.runMacro(1);
                this.macroRepeat = true;
                this.say("(Type e to repeat macro)");
                return;
            }
        }
        if (!this.describing && !this.pending.length && this.prefixKey(k)) return;
        if (!this.describing && !this.pending.length && this.specialKey(k)) return;
        this.pending.push(k);
        const r = lookup(this.pending);
        if (r === "prefix") return;
        const seq = this.pending;
        this.pending = [];
        if (this.describing) {
            const brief = this.describing === "brief";
            this.describing = null;
            const cmd = r ? r.cmd : seq.length === 1 && printable(k) ? "self-insert-command" : null;
            describeResult(this, seq, cmd, brief);
            return;
        }
        const arg = this.takeArg();
        if (r) return this.exec(r.cmd, arg);
        if (seq.length === 1 && printable(k)) {
            this.typed = k;
            return this.exec("self-insert-command", arg);
        }
        this.err(`${emacsLabels(seq)} is undefined`);
    }
    /** The key typed for self-insert-command. */
    typed = "";
    undoBuf = "";
    /** Run a command by name, with the bookkeeping Emacs does around every command. */
    exec(name: string, arg: Arg) {
        const fn = CMDS[name];
        if (!fn) this.err(`${name} is undefined`);
        this.cur = name;
        this.killed = false;
        this.prevKilled = this.killedLast;
        this.groupInsert = name === "self-insert-command";
        if (!this.groupInsert) for (const b of this.bufs) b.groupOpen = false;
        fn(this, arg);
        this.last = name;
        this.killedLast = this.killed;
        this.log.push(name);
        if (this.log.length > 200) this.log.shift();
    }
    /** Run a named command the way M-x does. */
    runNamed(name: string, arg: Arg) {
        this.exec(name, arg);
    }

    // ---------- keyboard macros ----------
    startMacro() {
        if (this.defining) this.err("Already defining kbd macro");
        this.defining = true;
        this.rec = [];
        this.counter = 0;
        this.say("Defining kbd macro...");
    }
    endMacro(): void {
        if (!this.defining) this.err("Not defining kbd macro");
        const keys = this.rec.slice(0, Math.max(0, this.rec.length - this.cmdRaw));
        this.defining = false;
        this.macro = keys;
        this.say("Keyboard macro defined");
    }
    runMacro(times: number) {
        if (!this.macro) this.err("No kbd macro has been defined");
        const keys = this.macro;
        this.replaying++;
        try {
            for (let i = 0; times === 0 ? i < 100000 : i < times; i++) {
                for (const key of keys) {
                    this.dispatch(key);
                    if (this.errored) return;
                }
            }
        } finally {
            this.replaying--;
        }
    }

    // ---------- reading the screen state ----------
    /** What the echo area shows right now. */
    echo(): { text: string; cursor: number | null } {
        if (this.mini) {
            const m = this.mini;
            return { text: m.prompt + m.input + (this.msg ? ` ${this.msg}` : ""), cursor: m.prompt.length + m.pos };
        }
        if (this.isearch) {
            const s = this.isearchState!;
            const label = `${s.failing ? "Failing " : ""}${s.wrapped ? "Wrapped " : ""}I-search${this.isearch.fwd ? "" : " backward"}: ${s.text}`;
            return { text: label, cursor: label.length };
        }
        if (this.qr?.cur) return { text: `Query replacing ${this.qr.from} with ${this.qr.to}: (? for help)`, cursor: null };
        if (this.readChar) return { text: this.readChar.prompt, cursor: this.readChar.prompt.length };
        if (this.describing) return { text: this.describing === "brief" ? "Describe the following key briefly: " : "Describe the following key, mouse click, or menu item: ", cursor: null };
        const keys: string[] = [];
        const s = this.argState;
        if (s) keys.push(s.meta ? `M-${s.neg ? "-" : ""}${s.digits}`.replace(/-$/, "") : `${"C-u ".repeat(s.cu)}${s.neg ? "-" : ""}${s.digits}`.trim());
        if (this.metaPending) keys.push("ESC");
        keys.push(...this.pending.map(emacsLabel));
        if (keys.length) return { text: `${keys.join(" ")}-`, cursor: null };
        return { text: this.msg, cursor: null };
    }
}

/** Play a list of steps. A step is key names separated by spaces ("C-x C-f"), or "type:" followed by text to type. */
export function play(e: Emacs, steps: string[]) {
    for (const step of steps) {
        if (step.startsWith("type:")) for (const ch of step.slice(5)) e.key(ch === " " ? "Space" : ch === "\n" ? "Enter" : ch);
        else for (const k of step.trim().split(/\s+/)) if (k) e.key(k);
    }
}
