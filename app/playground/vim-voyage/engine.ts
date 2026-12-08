// A small but real Vim: Normal, Insert, Replace, Visual (v V Ctrl-v) and command-line modes, motions, operators,
// text objects, counts, registers, dot repeat, undo and redo, search, :s, marks and macros.
// Pure TypeScript, no React. The Vim source behaviour was checked against the help pages listed in levels.ts.
//
// Simplifications (also told to the player in the cheat sheet): the whole buffer is "the screen" (so H M L use all
// the lines), shiftwidth is 2 with spaces, no tabs, no folds, no sentences ( ) and no tag objects, a pattern is a
// subset of Vim magic patterns on one line, undo is a straight line (no branches), marks do not follow edits.

import { runEx, confirmKey, type ConfirmState } from "./ex";
import { parseCmd, tokensOf, typedText, type Cmd } from "./parse";
import {
    bckEndWord,
    bckWord,
    blockObject,
    cmpPos,
    endWord,
    findChar,
    firstNonBlank,
    fwdWord,
    isBlank,
    isWordCh,
    matchBracket,
    matchesIn,
    paragraphMove,
    paragraphObject,
    quoteObject,
    vimRegex,
    wordObject,
    type Pos,
    type Region,
} from "./text";

export type { Pos } from "./text";
export type RegType = "c" | "l" | "b";
export type Reg = { lines: string[]; type: RegType };
export type Mode = "normal" | "insert" | "replace" | "visual" | "confirm";
type Snap = { lines: string[]; row: number; col: number; cur0?: { row: number; col: number } };
type Dot = { reg?: string; count?: number; body: string[]; visual?: { vmode: "v" | "V" | "B"; rows: number; cols: number; toEnd: boolean } };
type Motion = { row: number; col: number; linewise?: boolean; inclusive?: boolean; jump?: boolean; want?: number };
type Range = { s: Pos; e: Pos; linewise: boolean; eol?: boolean; block?: { c1: number; c2: number; toEnd: boolean } };
type Ins = {
    count: number;
    kind: "i" | "o" | "O";
    typed: string[];
    waitReg: boolean;
    saved: (string | null)[];
    block?: { r1: number; r2: number; col: number; kind: "I" | "A" | "c"; toEnd: boolean };
};

const END = Number.POSITIVE_INFINITY;

// ---------- key names <-> characters (registers keep macros as plain characters) ----------
export function keyToChar(k: string): string {
    if (k.length === 1) return k;
    if (k === "Esc") return "\x1b";
    if (k === "Enter") return "\r";
    if (k === "BS") return "\x7f";
    const m = /^C-(.)$/.exec(k);
    return m ? String.fromCharCode(m[1].toLowerCase().charCodeAt(0) & 0x1f) : "";
}
export function charToKey(ch: string): string {
    const c = ch.charCodeAt(0);
    if (ch === "\x1b") return "Esc";
    if (ch === "\r" || ch === "\n") return "Enter";
    if (ch === "\x7f" || ch === "\b") return "BS";
    if (c < 32) return `C-${String.fromCharCode(c + 96)}`;
    return ch;
}
/** A readable form of a register text: control characters as ^[ ^M and so on. */
export function showCtrl(s: string): string {
    return s.replace(/[\x00-\x1f\x7f]/g, (c) => (c === "\x7f" ? "^?" : `^${String.fromCharCode(c.charCodeAt(0) + 64)}`));
}

/** Vim-style key list: "dw<Esc>ihi<CR>" -> ["d","w","Esc","i","h","i","Enter"]. Supported: <Esc> <CR> <BS> <C-x> <lt> <Space>. */
export function keysOf(s: string): string[] {
    const out: string[] = [];
    for (let i = 0; i < s.length; i++) {
        if (s[i] === "<") {
            const e = s.indexOf(">", i);
            if (e > i) {
                const name = s.slice(i + 1, e);
                const map: Record<string, string> = { Esc: "Esc", CR: "Enter", Enter: "Enter", BS: "BS", lt: "<", Space: " ", Tab: "Tab" };
                if (map[name] !== undefined) {
                    out.push(map[name]);
                    i = e;
                    continue;
                }
                const m = /^C-(.)$/i.exec(name);
                if (m) {
                    out.push(`C-${m[1].toLowerCase()}`);
                    i = e;
                    continue;
                }
            }
        }
        out.push(s[i]);
    }
    return out;
}

const eqLines = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const firstDiff = (a: string[], b: string[]) => {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
};
const copyReg = (r: Reg): Reg => ({ lines: r.lines.slice(), type: r.type });

export class Vim {
    lines: string[];
    row = 0;
    col = 0;
    want = 0;
    mode: Mode = "normal";
    vmode: "v" | "V" | "B" = "v";
    anchor: Pos = { row: 0, col: 0 };
    pending: string[] = [];
    message = "";
    regs: Record<string, Reg> = {};
    marks: Record<string, Pos> = {};
    undoStack: Snap[] = [];
    redoStack: Snap[] = [];
    tx: Snap | null = null;
    dirty = false;
    savedLines: string[];
    written = false;
    exited = false;
    exitHow = "";
    lastFind: { ch: string; forward: boolean; till: boolean } | null = null;
    lastSearch: { pat: string; forward: boolean } | null = null;
    lastSub: { pat: string; repl: string } | null = null;
    dot: Dot | null = null;
    dotBuild: Dot | null = null;
    recReg: string | null = null;
    recBuf: string[] = [];
    lastMacro: string | null = null;
    queue: string[] = [];
    running = false;
    replaying = 0;
    failed = false;
    denied = false;
    ins: Ins | null = null;
    lastVisual: { vmode: "v" | "V" | "B"; anchor: Pos; cursor: Pos; want: number } | null = null;
    confirm: ConfirmState | null = null;
    /** Called with the commands (tokens) a command needs. Return a message to refuse it. */
    gate?: (tokens: string[]) => string | null;
    /** How many keys were pressed (for keystroke counting by the game). */
    keyCount = 0;
    /** the last plain motion that ran in Normal mode (the game checks h j k l with a count walk over free tiles) */
    lastMove: { key: string; from: Pos; to: Pos } | null = null;

    constructor(text: string[] | string = [""]) {
        this.lines = (typeof text === "string" ? text.split("\n") : text.slice()).map((l) => l);
        if (this.lines.length === 0) this.lines = [""];
        this.savedLines = this.lines.slice();
    }

    // ---------- reading the state ----------
    text(): string {
        return this.lines.join("\n");
    }
    get line(): string {
        return this.lines[this.row];
    }
    clone(): Vim {
        const gate = this.gate;
        this.gate = undefined;
        const copy = structuredClone(this) as Vim;
        this.gate = gate;
        const v = Object.assign(new Vim(), copy);
        v.gate = gate;
        return v;
    }
    /** The line typed so far after : / ? (empty when no command line is open). */
    cmdline(): { prefix: string; text: string } | null {
        const p = this.pending;
        for (let i = 0; i < p.length; i++) {
            const k = p[i];
            if (k === ":" || k === "/" || k === "?") return { prefix: k, text: typedText(p.slice(i)) };
            if ("fFtT'`rmq@\"".includes(k)) i++;
        }
        return null;
    }
    /** Highlighted cells for Visual mode: row, first and last column (last may be the line length: the line break). */
    selection(): { row: number; c1: number; c2: number }[] {
        if (this.mode !== "visual") return [];
        const a = this.anchor;
        const c = { row: this.row, col: this.col };
        const [s, e] = cmpPos(a, c) <= 0 ? [a, c] : [c, a];
        const out: { row: number; c1: number; c2: number }[] = [];
        for (let r = s.row; r <= e.row; r++) {
            const len = this.lines[r].length;
            if (this.vmode === "V") out.push({ row: r, c1: 0, c2: Math.max(0, len - 1) });
            else if (this.vmode === "B") {
                const c1 = Math.min(a.col, c.col);
                const c2 = this.want === END ? Math.max(len - 1, c1) : Math.max(a.col, c.col);
                out.push({ row: r, c1, c2 });
            } else {
                const c1 = r === s.row ? s.col : 0;
                let c2 = r === e.row ? e.col : len;
                if (r === e.row && this.want === END && cmpPos(c, a) >= 0) c2 = len;
                out.push({ row: r, c1, c2 });
            }
        }
        return out;
    }
    searchRegex(): RegExp | null {
        return this.lastSearch ? vimRegex(this.lastSearch.pat, "g") : null;
    }

    // ---------- feeding keys ----------
    key(k: string): void {
        if (this.exited) return;
        this.keyCount++;
        this.lastMove = null;
        this.failed = false;
        this.denied = false;
        if (this.recReg !== null && !this.running) this.recBuf.push(k);
        this.queue.push(k);
        if (this.running) return;
        this.running = true;
        let guard = 0;
        try {
            while (this.queue.length > 0 && guard++ < 50000) {
                const x = this.queue.shift() as string;
                this.step(x);
                if (this.failed && this.queue.length > 0) this.queue.length = 0;
                if (this.exited) this.queue.length = 0;
            }
            if (guard >= 50000) {
                this.queue.length = 0;
                this.message = "Macro stopped: too many steps.";
            }
        } finally {
            this.running = false;
        }
    }
    keys(list: string[] | string): void {
        for (const k of typeof list === "string" ? keysOf(list) : list) this.key(k);
    }

    private step(k: string) {
        if (this.mode === "insert" || this.mode === "replace") this.insertKey(k);
        else if (this.mode === "confirm") {
            confirmKey(this, k);
            if (this.mode !== "confirm") this.finishCmd();
        } else this.normalKey(k);
        if (this.replaying === 0 && (this.mode === "normal" || this.mode === "visual")) this.commit();
        this.clampCursor();
    }

    private finishCmd() {
        this.clampCursor();
    }

    private clampCursor() {
        if (this.row >= this.lines.length) this.row = this.lines.length - 1;
        if (this.row < 0) this.row = 0;
        const len = this.lines[this.row].length;
        const insertLike = this.mode === "insert" || this.mode === "replace";
        const max = insertLike ? len : Math.max(0, len - 1);
        if (this.col > max) this.col = max;
        if (this.col < 0) this.col = 0;
    }

    // ---------- undo ----------
    private snap(): Snap {
        return { lines: this.lines.slice(), row: this.row, col: this.col };
    }
    private commit() {
        const t = this.tx;
        this.tx = null;
        if (!t || eqLines(t.lines, this.lines)) return;
        this.undoStack.push(t);
        this.redoStack = [];
        this.dirty = true;
    }
    undo(n: number) {
        for (let i = 0; i < n; i++) {
            const s = this.undoStack.pop();
            if (!s) {
                this.message = "Already at oldest change";
                return;
            }
            this.redoStack.push({ lines: this.lines.slice(), row: this.row, col: this.col, cur0: { row: s.row, col: s.col } });
            this.restore(s, s);
            this.dirty = true;
        }
    }
    redo(n: number) {
        for (let i = 0; i < n; i++) {
            const s = this.redoStack.pop();
            if (!s) {
                this.message = "Already at newest change";
                return;
            }
            this.undoStack.push({ lines: this.lines.slice(), row: s.cur0?.row ?? this.row, col: s.cur0?.col ?? this.col });
            this.restore(s, { row: s.cur0?.row ?? 0, col: s.cur0?.col ?? 0 });
            this.dirty = true;
        }
    }
    private restore(to: { lines: string[] }, cur: { row: number; col: number }) {
        const top = firstDiff(this.lines, to.lines);
        this.lines = to.lines.slice();
        let row = top;
        if (cur.row + 1 === row && row > 0) row--;
        if (row < this.lines.length) {
            this.row = row;
            this.col = cur.row === row ? cur.col : firstNonBlank(this.lines[row]);
        } else {
            this.row = this.lines.length - 1;
            this.col = 0;
        }
        this.clampCursor();
        this.want = this.col;
    }

    // ---------- registers ----------
    private writeReg(name: string | undefined, reg: Reg, isDelete: boolean, force1 = false) {
        if (name === "_") return;
        const r = copyReg(reg);
        if (name && /^[A-Z]$/.test(name)) {
            const low = name.toLowerCase();
            const old = this.regs[low];
            if (old) {
                if (old.type === "c" && r.type === "c") {
                    const lines = old.lines.slice();
                    lines[lines.length - 1] += r.lines[0];
                    lines.push(...r.lines.slice(1));
                    this.regs[low] = { lines, type: "c" };
                } else this.regs[low] = { lines: [...old.lines, ...r.lines], type: "l" };
            } else this.regs[low] = r;
            this.regs['"'] = copyReg(this.regs[low]);
            return;
        }
        if (name && /^[a-z]$/.test(name)) {
            this.regs[name] = r;
            this.regs['"'] = copyReg(r);
            return;
        }
        if (name === "*" || name === "+") {
            this.regs[name] = r;
            this.regs['"'] = copyReg(r);
            return;
        }
        // unnamed
        if (!isDelete) this.regs["0"] = copyReg(r);
        else if (r.type === "l" || r.lines.length > 1 || force1) {
            for (let i = 9; i > 1; i--) if (this.regs[String(i - 1)]) this.regs[String(i)] = this.regs[String(i - 1)];
            this.regs["1"] = copyReg(r);
            if (r.type !== "l" && r.lines.length === 1) this.regs["-"] = copyReg(r);
        } else this.regs["-"] = copyReg(r);
        this.regs['"'] = copyReg(r);
    }
    private readReg(name: string | undefined): Reg | null {
        const n = !name || name === '"' ? '"' : name.toLowerCase();
        return this.regs[n === "*" || n === "+" ? n : n] ?? (n === "*" || n === "+" ? (this.regs['"'] ?? null) : null);
    }

    // ---------- the normal-mode loop ----------
    private normalKey(k: string) {
        if (k === "Esc" || k === "C-c") {
            if (this.pending.length > 0) this.pending = [];
            else if (this.mode === "visual") this.exitVisual();
            return;
        }
        if (this.pending.length === 0 && this.mode === "visual" && k === ":") {
            this.exitVisual();
            this.pending = [":", "'", "<", ",", "'", ">"];
            return;
        }
        this.pending.push(k);
        const p = parseCmd(this.pending, this.mode === "visual", this.recReg !== null);
        if (p.kind === "need") return;
        this.pending = [];
        if (p.kind === "bad") {
            this.failed = true;
            return;
        }
        this.run(p.cmd);
    }

    private run(cmd: Cmd) {
        const visual = this.mode === "visual";
        if (this.replaying === 0 && this.gate) {
            const msg = this.gate(tokensOf(cmd, visual));
            if (msg) {
                this.message = msg;
                this.denied = true;
                this.failed = true;
                return;
            }
        }
        const isUndo = cmd.key === "u" || cmd.key === "C-r" || (cmd.key === ":" && /^\s*(u|undo|red|redo)\s*$/.test(cmd.arg ?? ""));
        if (!isUndo && !this.tx) this.tx = this.snap();
        this.message = "";
        const changing = this.isChange(cmd, visual);
        if (changing && this.replaying === 0) {
            const b: Dot = { reg: cmd.reg, count: cmd.count !== undefined || cmd.count2 !== undefined ? (cmd.count ?? 1) * (cmd.count2 ?? 1) : undefined, body: cmd.body.slice() };
            if (visual) {
                const r = this.visualRange();
                b.visual = { vmode: this.vmode, rows: r.e.row - r.s.row, cols: r.s.row === r.e.row ? r.e.col - r.s.col : r.e.col, toEnd: this.want === END };
                b.count = cmd.count;
            }
            this.dotBuild = b;
        }
        const ok = visual ? this.runVisual(cmd) : this.runNormal(cmd);
        if (!ok) this.failed = true;
        if (this.dotBuild && this.mode !== "insert" && this.mode !== "replace") {
            if (ok && this.replaying === 0) this.dot = this.dotBuild;
            this.dotBuild = null;
        }
    }

    private isChange(cmd: Cmd, visual: boolean): boolean {
        if (visual) return !!cmd.key && !["y", "Y", "v", "V", "C-v", "o", "O", ":"].includes(cmd.key);
        if (cmd.op) return cmd.op !== "y";
        if (cmd.key) return ["x", "X", "s", "S", "C", "D", "p", "P", "J", "gJ", "~", "r", "R", "i", "a", "I", "A", "o", "O"].includes(cmd.key);
        return false;
    }

    // ---------- motions ----------
    private colFor(row: number, want: number): number {
        const len = this.lines[row].length;
        if (want === END) return Math.max(0, len - 1);
        return Math.min(want, Math.max(0, len - 1));
    }
    private fnb(row: number) {
        return firstNonBlank(this.lines[row]);
    }

    /** Where a motion goes. Null means it failed (Vim would beep). `op` is the pending operator, if any. */
    private motion(key: string, arg: string | undefined, cnt: number | undefined, op: string | null): Motion | null {
        const n = cnt ?? 1;
        const row = this.row;
        const col = this.col;
        const lines = this.lines;
        const len = lines[row].length;
        const visual = this.mode === "visual";
        switch (key) {
            case "h":
                if (col === 0) return null;
                return { row, col: Math.max(0, col - n) };
            case "l": {
                if (op) {
                    if (len === 0) return { row, col: 0 };
                    return { row, col: Math.min(len, col + n) };
                }
                if (col >= len - 1) return null;
                return { row, col: Math.min(len - 1, col + n) };
            }
            case "j": {
                if (row >= lines.length - 1) return null;
                const r = Math.min(lines.length - 1, row + n);
                return { row: r, col: this.colFor(r, this.want), linewise: true, want: this.want };
            }
            case "k": {
                if (row <= 0) return null;
                const r = Math.max(0, row - n);
                return { row: r, col: this.colFor(r, this.want), linewise: true, want: this.want };
            }
            case "0":
                return { row, col: 0, want: 0 };
            case "^": {
                const c = this.fnb(row);
                return { row, col: c, want: c };
            }
            case "$": {
                const r = row + n - 1;
                if (r >= lines.length) return null;
                return { row: r, col: Math.max(0, lines[r].length - 1), inclusive: true, want: END };
            }
            case "+":
            case "-":
            case "_": {
                const r = key === "-" ? row - n : key === "+" ? row + n : row + n - 1;
                if (r < 0 || r >= lines.length) return null;
                const c = this.fnb(r);
                return { row: r, col: c, linewise: true, want: c };
            }
            case "G":
            case "gg": {
                const r = cnt === undefined ? (key === "G" ? lines.length - 1 : 0) : Math.min(lines.length, Math.max(1, cnt)) - 1;
                const c = this.fnb(r);
                return { row: r, col: c, linewise: true, jump: true, want: c };
            }
            case "w":
            case "W": {
                const r = fwdWord(lines, { row, col }, n, key === "W", op !== null);
                if (!r.ok && !op) return null;
                const m: Motion = { row: r.pos.row, col: r.pos.col, want: r.pos.col };
                if (m.col > 0 && m.col >= lines[m.row].length) {
                    m.col = lines[m.row].length - 1;
                    m.inclusive = true;
                    m.want = m.col;
                }
                return m;
            }
            case "b":
            case "B": {
                const r = bckWord(lines, { row, col }, n, key === "B");
                if (!r.ok && !op) return null;
                return { row: r.pos.row, col: Math.min(r.pos.col, Math.max(0, lines[r.pos.row].length)), want: r.pos.col };
            }
            case "e":
            case "E": {
                const r = endWord(lines, { row, col }, n, key === "E");
                if (!r.ok && !op) return null;
                return { row: r.pos.row, col: r.pos.col, inclusive: true, want: r.pos.col };
            }
            case "ge":
            case "gE": {
                const r = bckEndWord(lines, { row, col }, n, key === "gE");
                if (!r.ok && !op) return null;
                return { row: r.pos.row, col: Math.min(r.pos.col, Math.max(0, lines[r.pos.row].length - 1)), inclusive: true, want: r.pos.col };
            }
            case "f":
            case "F":
            case "t":
            case "T": {
                if (!arg) return null;
                const forward = key === "f" || key === "t";
                const till = key === "t" || key === "T";
                this.lastFind = { ch: arg, forward, till };
                const c = findChar(lines[row], col, arg, forward, till, n, false);
                if (c < 0) return null;
                return { row, col: c, inclusive: forward, want: c };
            }
            case ";":
            case ",": {
                const lf = this.lastFind;
                if (!lf) return null;
                const forward = key === ";" ? lf.forward : !lf.forward;
                const c = findChar(lines[row], col, lf.ch, forward, lf.till, n, lf.till && n === 1);
                if (c < 0) return null;
                return { row, col: c, inclusive: forward, want: c };
            }
            case "%": {
                if (cnt !== undefined) {
                    if (cnt > 100) return null;
                    const r = Math.min(lines.length, Math.max(1, Math.floor((cnt * lines.length + 99) / 100))) - 1;
                    const c = this.fnb(r);
                    return { row: r, col: c, linewise: true, jump: true, want: c };
                }
                const m = matchBracket(lines, { row, col });
                if (!m) return null;
                return { row: m.row, col: m.col, inclusive: true, jump: true, want: m.col };
            }
            case "H":
            case "L":
            case "M": {
                const last = lines.length - 1;
                let r: number;
                if (key === "H") r = Math.min(last, (cnt ?? 1) - 1);
                else if (key === "L") r = Math.max(0, last - ((cnt ?? 1) - 1));
                else r = Math.floor(last / 2);
                const c = this.fnb(r);
                return { row: r, col: c, linewise: true, jump: true, want: c };
            }
            case "{":
            case "}": {
                const forward = key === "}";
                const r = paragraphMove(lines, row, n, forward);
                if (!r) return null;
                if (forward && r.atEnd) {
                    const l = lines[r.row].length;
                    return { row: r.row, col: Math.max(0, l - 1), inclusive: l > 0, jump: true, want: Math.max(0, l - 1) };
                }
                return { row: r.row, col: 0, jump: true, want: 0 };
            }
            case "n":
            case "N":
            case "*":
            case "#":
            case "/":
            case "?": {
                let forward: boolean;
                let from: Pos = { row, col };
                if (key === "/" || key === "?") {
                    forward = key === "/";
                    if (arg !== undefined && arg !== "") this.lastSearch = { pat: arg, forward };
                    else if (!this.lastSearch) {
                        this.message = "E35: No previous regular expression";
                        return null;
                    } else this.lastSearch = { pat: this.lastSearch.pat, forward };
                } else if (key === "n" || key === "N") {
                    if (!this.lastSearch) {
                        this.message = "E35: No previous regular expression";
                        return null;
                    }
                    forward = key === "n" ? this.lastSearch.forward : !this.lastSearch.forward;
                } else {
                    const w = this.wordUnderCursor();
                    if (!w) {
                        this.message = "E348: No string under cursor";
                        return null;
                    }
                    forward = key === "*";
                    this.lastSearch = { pat: w.pat, forward };
                    from = { row, col: w.start };
                }
                const re = vimRegex(this.lastSearch.pat, "g");
                if (!re) {
                    this.message = `E486: Pattern not found: ${this.lastSearch.pat}`;
                    return null;
                }
                const p = this.searchFrom(re, from, forward, n);
                if (!p) {
                    this.message = `E486: Pattern not found: ${this.lastSearch.pat}`;
                    return null;
                }
                return { row: p.row, col: p.col, jump: true, want: p.col };
            }
            case "'":
            case "`": {
                const mk = arg === "`" ? this.marks["'"] : arg === "'" ? this.marks["'"] : this.marks[arg ?? ""];
                if (!mk) {
                    this.message = "E20: Mark not set";
                    return null;
                }
                const r = Math.min(mk.row, lines.length - 1);
                if (key === "'") {
                    const c = this.fnb(r);
                    return { row: r, col: c, linewise: true, jump: true, want: c };
                }
                const c = Math.min(mk.col, Math.max(0, lines[r].length - (op || visual ? 0 : 1)));
                return { row: r, col: c, jump: true, want: c };
            }
        }
        void isBlank;
        return null;
    }

    wordUnderCursor(): { pat: string; start: number } | null {
        const line = this.line;
        let c = this.col;
        if (!isWordCh(line[c] ?? "")) {
            while (c < line.length && !isWordCh(line[c])) c++;
        }
        if (c < line.length) {
            let s = c;
            let e = c;
            while (s > 0 && isWordCh(line[s - 1])) s--;
            while (e + 1 < line.length && isWordCh(line[e + 1])) e++;
            return { pat: `\\<${line.slice(s, e + 1)}\\>`, start: s };
        }
        c = this.col;
        while (c < line.length && isBlank(line[c])) c++;
        if (c >= line.length) return null;
        let s = c;
        let e = c;
        while (s > 0 && !isBlank(line[s - 1])) s--;
        while (e + 1 < line.length && !isBlank(line[e + 1])) e++;
        return { pat: line.slice(s, e + 1).replace(/[\\/.*$^~[\]]/g, "\\$&"), start: s };
    }

    /** The next match of `re` after (or before) `from`, wrapping around the buffer. */
    searchFrom(re: RegExp, from: Pos, forward: boolean, count: number): Pos | null {
        let pos = from;
        const n = this.lines.length;
        for (let c = 0; c < count; c++) {
            let found: Pos | null = null;
            for (let off = 0; off <= n && !found; off++) {
                const r = forward ? (pos.row + off) % n : (((pos.row - off) % n) + n) % n;
                const ms = matchesIn(this.lines[r], re);
                const list = forward ? ms : ms.slice().reverse();
                for (const m of list) {
                    if (forward) {
                        if (off === 0 && m.s <= pos.col) continue;
                        if (off === n && m.s > pos.col) continue;
                    } else {
                        if (off === 0 && m.s >= pos.col) continue;
                        if (off === n && m.s < pos.col) continue;
                    }
                    found = { row: r, col: m.s };
                    if (forward ? pos.row + off >= n : pos.row - off < 0) this.message = forward ? "search hit BOTTOM, continuing at TOP" : "search hit TOP, continuing at BOTTOM";
                    break;
                }
            }
            if (!found) return null;
            pos = found;
        }
        return pos;
    }

    private setJump() {
        this.marks["'"] = { row: this.row, col: this.col };
    }

    // ---------- text objects ----------
    private objectRegion(obj: string, cnt: number): Region | null {
        const around = obj[0] === "a";
        const c = obj[1];
        const at = { row: this.row, col: this.col };
        switch (c) {
            case "w":
            case "W":
                return wordObject(this.lines, at, cnt, around, c === "W");
            case '"':
            case "'":
            case "`":
                return quoteObject(this.lines, at, c, around);
            case "(":
            case ")":
            case "b":
                return blockObject(this.lines, at, "(", ")", around, cnt);
            case "{":
            case "}":
            case "B":
                return blockObject(this.lines, at, "{", "}", around, cnt);
            case "[":
            case "]":
                return blockObject(this.lines, at, "[", "]", around, cnt);
            case "<":
            case ">":
                return blockObject(this.lines, at, "<", ">", around, cnt);
            case "p":
                return paragraphObject(this.lines, at, cnt, around);
        }
        return null;
    }

    // ---------- text editing helpers ----------
    private extract(r: Range): Reg {
        if (r.linewise) return { lines: this.lines.slice(r.s.row, r.e.row + 1), type: "l" };
        if (r.block) {
            const out: string[] = [];
            for (let row = r.s.row; row <= r.e.row; row++) {
                const l = this.lines[row];
                out.push(l.slice(r.block.c1, r.block.toEnd ? l.length : r.block.c2 + 1));
            }
            return { lines: out, type: "b" };
        }
        const { s } = r;
        let e = r.e;
        if (r.eol && e.row + 1 < this.lines.length) e = { row: e.row + 1, col: 0 };
        if (s.row === e.row) return { lines: [this.lines[s.row].slice(s.col, e.col)], type: "c" };
        const out = [this.lines[s.row].slice(s.col)];
        for (let i = s.row + 1; i < e.row; i++) out.push(this.lines[i]);
        out.push(this.lines[e.row].slice(0, e.col));
        return { lines: out, type: "c" };
    }
    private remove(r: Range) {
        if (r.linewise) {
            this.lines.splice(r.s.row, r.e.row - r.s.row + 1);
            if (this.lines.length === 0) this.lines = [""];
            return;
        }
        if (r.block) {
            for (let row = r.s.row; row <= r.e.row; row++) {
                const l = this.lines[row];
                this.lines[row] = l.slice(0, r.block.c1) + (r.block.toEnd ? "" : l.slice(r.block.c2 + 1));
            }
            return;
        }
        let e = r.e;
        if (r.eol && e.row + 1 < this.lines.length) e = { row: e.row + 1, col: 0 };
        const head = this.lines[r.s.row].slice(0, r.s.col);
        const tail = this.lines[e.row].slice(e.col);
        this.lines.splice(r.s.row, e.row - r.s.row + 1, head + tail);
    }

    private rangeFromMotion(cur: Pos, m: Motion, visual: boolean): Range {
        const target = { row: m.row, col: m.col };
        const [s, t] = cmpPos(cur, target) <= 0 ? [cur, target] : [target, cur];
        if (m.linewise) return { s: { row: s.row, col: s.col }, e: { row: t.row, col: t.col }, linewise: true };
        let e: Pos;
        if (m.inclusive) e = { row: t.row, col: Math.min(t.col + 1, this.lines[t.row].length) };
        else e = t;
        // the two exceptions in ":help exclusive": an exclusive end in column 0 moves to the previous line,
        // and the motion becomes linewise when it starts at or before the first non-blank.
        if (!m.inclusive && !visual && e.col === 0 && e.row > s.row) {
            const endRow = e.row - 1;
            if (/^[ \t]*$/.test(this.lines[s.row].slice(0, s.col))) return { s, e: { row: endRow, col: 0 }, linewise: true };
            e = { row: endRow, col: this.lines[endRow].length };
        }
        return { s: { row: s.row, col: s.col }, e, linewise: false };
    }
    private rangeFromRegion(g: Region): Range {
        if (g.linewise) return { s: { row: g.start.row, col: this.col }, e: { row: g.end.row, col: 0 }, linewise: true };
        let e = g.end;
        const s = g.start;
        if (e.col === 0 && e.row > s.row) {
            const endRow = e.row - 1;
            if (/^[ \t]*$/.test(this.lines[s.row].slice(0, s.col))) return { s, e: { row: endRow, col: 0 }, linewise: true };
            e = { row: endRow, col: this.lines[endRow].length };
        }
        return { s, e, linewise: false };
    }

    // ---------- operators ----------
    private doOp(cmd: Cmd): boolean {
        const op = cmd.op as string;
        const cnt = cmd.count === undefined && cmd.count2 === undefined ? undefined : (cmd.count ?? 1) * (cmd.count2 ?? 1);
        const cur = { row: this.row, col: this.col };
        let range: Range;
        let forced1 = false;
        if (cmd.dbl) {
            const n = cnt ?? 1;
            if (n > 1 && this.row >= this.lines.length - 1) return false;
            range = { s: cur, e: { row: Math.min(this.lines.length - 1, this.row + n - 1), col: 0 }, linewise: true };
        } else if (cmd.obj) {
            const g = this.objectRegion(cmd.obj, cnt ?? 1);
            if (!g) return false;
            range = this.rangeFromRegion(g);
        } else {
            const key = cmd.mkey as string;
            let m: Motion | null;
            const ch = this.lines[this.row][this.col];
            if (op === "c" && (key === "w" || key === "W") && ch !== undefined && !isBlank(ch)) {
                const r = endWord(this.lines, cur, cnt ?? 1, key === "W", true);
                m = { row: r.pos.row, col: r.pos.col, inclusive: true };
            } else m = this.motion(key, cmd.arg, cnt, op);
            if (!m) return false;
            if (m.jump) this.setJump();
            forced1 = ["%", "`", "/", "?", "n", "N", "{", "}"].includes(key);
            range = this.rangeFromMotion(cur, m, false);
        }
        return this.applyOp(op, range, cmd, false, forced1, 1);
    }

    private applyOp(op: string, r: Range, cmd: Cmd, visual: boolean, forced1: boolean, amount: number): boolean {
        const rowFirst = r.s.row;
        switch (op) {
            case "y": {
                const reg = this.extract(r);
                this.writeReg(cmd.reg, reg, false);
                this.setCursor(r.s.row, r.linewise ? (visual ? r.s.col : Math.min(r.s.col, Math.max(0, this.lines[r.s.row].length - 1))) : r.s.col);
                if (r.block) this.col = r.block.c1;
                return true;
            }
            case "d":
            case "c": {
                let rg = r;
                if (op === "d" && !visual && !rg.linewise && !rg.block && rg.s.row !== rg.e.row) {
                    const rest = this.lines[rg.e.row].slice(rg.e.col);
                    if (/^[ \t]*$/.test(rest) && /^[ \t]*$/.test(this.lines[rg.s.row].slice(0, rg.s.col))) rg = { ...rg, linewise: true };
                }
                const reg = this.extract(rg);
                const emptyRegion = !rg.linewise && !rg.block && rg.s.row === rg.e.row && rg.s.col === rg.e.col && !rg.eol;
                if (!emptyRegion) this.writeReg(cmd.reg, reg, true, forced1);
                if (op === "c" && rg.linewise) {
                    this.lines.splice(rg.s.row, rg.e.row - rg.s.row + 1, "");
                    this.row = rg.s.row;
                    this.col = 0;
                } else {
                    this.remove(rg);
                    this.row = Math.min(rg.s.row, this.lines.length - 1);
                    this.col = rg.linewise ? this.fnb(this.row) : rg.block ? rg.block.c1 : rg.s.col;
                }
                if (op === "c") {
                    if (rg.block) {
                        this.startInsert("i", 1);
                        this.ins!.block = { r1: rg.s.row, r2: rg.e.row, col: rg.block.c1, kind: "c", toEnd: false };
                        this.row = rg.s.row;
                        this.col = rg.block.c1;
                    } else this.startInsert("i", 1);
                } else {
                    this.clampCursor();
                    this.want = this.col;
                }
                return true;
            }
            case ">":
            case "<": {
                for (let row = r.s.row; row <= r.e.row; row++) {
                    const l = this.lines[row];
                    if (op === ">") {
                        if (l.length > 0) this.lines[row] = " ".repeat(2 * amount) + l;
                    } else {
                        let k = 0;
                        while (k < 2 * amount && (l[k] === " " || l[k] === "\t")) k++;
                        this.lines[row] = l.slice(k);
                    }
                }
                this.setCursor(rowFirst, this.fnb(rowFirst));
                return true;
            }
            case "g~":
            case "gU":
            case "gu": {
                this.mapCase(r, op);
                this.setCursor(r.s.row, r.linewise && !visual ? r.s.col : r.block ? r.block.c1 : r.s.col);
                return true;
            }
        }
        return false;
    }

    private mapCase(r: Range, op: string) {
        const f = (ch: string) => {
            const u = ch.toUpperCase();
            const l = ch.toLowerCase();
            const out = op === "gU" ? u : op === "gu" ? l : ch === u ? l : u;
            return out.length === 1 ? out : ch;
        };
        const conv = (s: string) => Array.from(s, f).join("");
        for (let row = r.s.row; row <= r.e.row; row++) {
            const l = this.lines[row];
            let a = 0;
            let b = l.length;
            if (!r.linewise) {
                if (r.block) {
                    a = r.block.c1;
                    b = r.block.toEnd ? l.length : r.block.c2 + 1;
                } else {
                    if (row === r.s.row) a = r.s.col;
                    if (row === r.e.row) b = Math.min(l.length, r.e.col);
                }
            }
            this.lines[row] = l.slice(0, a) + conv(l.slice(a, b)) + l.slice(b);
        }
    }

    private setCursor(row: number, col: number) {
        this.row = Math.max(0, Math.min(this.lines.length - 1, row));
        this.col = Math.max(0, col);
        this.clampCursor();
        this.want = this.col;
    }

    // ---------- paste ----------
    private put(after: boolean, count: number, regName: string | undefined): boolean {
        const reg = this.readReg(regName);
        if (!reg) {
            this.message = `E353: Nothing in register ${regName ?? '"'}`;
            return false;
        }
        const n = Math.max(1, count);
        if (reg.type === "l") {
            const block: string[] = [];
            for (let i = 0; i < n; i++) block.push(...reg.lines);
            const at = after ? this.row + 1 : this.row;
            this.lines.splice(at, 0, ...block);
            this.setCursor(at, this.fnb(at));
            return true;
        }
        if (reg.type === "b") {
            const width = Math.max(...reg.lines.map((l) => l.length));
            const at = this.line.length === 0 ? 0 : after ? this.col + 1 : this.col;
            for (let i = 0; i < reg.lines.length; i++) {
                const row = this.row + i;
                if (row >= this.lines.length) this.lines.push("");
                let l = this.lines[row].padEnd(at, " ");
                const piece = (reg.lines[i].padEnd(width, " ")).repeat(n);
                const rest = l.slice(at);
                l = l.slice(0, at) + (rest.length ? piece : piece.trimEnd()) + rest;
                this.lines[row] = l;
            }
            this.setCursor(this.row, at);
            return true;
        }
        const text = reg.lines.join("\n").repeat(n);
        const at = this.line.length === 0 ? 0 : after ? this.col + 1 : this.col;
        const head = this.line.slice(0, at);
        const tail = this.line.slice(at);
        const parts = (head + text + tail).split("\n");
        this.lines.splice(this.row, 1, ...parts);
        if (reg.lines.length === 1) this.setCursor(this.row, at + text.length - 1);
        else this.setCursor(this.row, at);
        return true;
    }

    // ---------- insert and replace mode ----------
    private startInsert(kind: "i" | "o" | "O", count: number, replace = false) {
        this.mode = replace ? "replace" : "insert";
        this.ins = { count, kind, typed: [], waitReg: false, saved: [] };
        this.vmode = "v";
    }

    private insertKey(k: string) {
        const ins = this.ins as Ins;
        if (ins.waitReg) {
            ins.waitReg = false;
            const reg = this.readReg(k);
            if (reg) {
                const text = reg.lines.join("\n") + (reg.type === "l" ? "\n" : "");
                for (const ch of text) this.insertRaw(ch === "\n" ? "Enter" : ch);
                ins.typed.push(...Array.from(text, (ch) => (ch === "\n" ? "Enter" : ch)));
                this.dotBuild?.body.push("C-r", k);
            }
            return;
        }
        if (k === "Esc" || k === "C-c" || k === "C-[") {
            this.finishInsert();
            return;
        }
        if (k === "C-r") {
            ins.waitReg = true;
            return;
        }
        if (k.length > 1 && k !== "Enter" && k !== "BS" && k !== "C-w" && k !== "C-u" && k !== "C-h") return;
        if (k.length === 1 && k.charCodeAt(0) < 32) return;
        this.dotBuild?.body.push(k);
        ins.typed.push(k);
        this.insertRaw(k);
    }

    private insertRaw(k: string): void {
        const replace = this.mode === "replace";
        const ins = this.ins;
        const line = this.lines[this.row];
        if (k === "Enter") {
            this.lines.splice(this.row, 1, line.slice(0, this.col), line.slice(this.col));
            this.row++;
            this.col = 0;
            ins?.saved.push(null);
            return;
        }
        if (k === "BS" || k === "C-h") {
            if (replace && ins) {
                if (this.col === 0) return;
                const was = ins.saved.pop();
                this.col--;
                if (was === undefined) return;
                if (was === null) this.lines[this.row] = line.slice(0, this.col) + line.slice(this.col + 1);
                else this.lines[this.row] = line.slice(0, this.col) + was + line.slice(this.col + 1);
                return;
            }
            if (this.col > 0) {
                this.lines[this.row] = line.slice(0, this.col - 1) + line.slice(this.col);
                this.col--;
            } else if (this.row > 0) {
                const prev = this.lines[this.row - 1];
                this.lines.splice(this.row - 1, 2, prev + line);
                this.row--;
                this.col = prev.length;
            }
            return;
        }
        if (k === "C-w") {
            if (this.col === 0) {
                this.insertRaw("BS");
                return;
            }
            let c = this.col;
            while (c > 0 && isBlank(line[c - 1])) c--;
            if (c > 0) {
                const w = isWordCh(line[c - 1]);
                while (c > 0 && !isBlank(line[c - 1]) && isWordCh(line[c - 1]) === w) c--;
            }
            this.lines[this.row] = line.slice(0, c) + line.slice(this.col);
            this.col = c;
            return;
        }
        if (k === "C-u") {
            this.lines[this.row] = line.slice(this.col);
            this.col = 0;
            return;
        }
        if (replace && ins && this.col < line.length) {
            ins.saved.push(line[this.col]);
            this.lines[this.row] = line.slice(0, this.col) + k + line.slice(this.col + 1);
        } else {
            if (replace && ins) ins.saved.push(null);
            this.lines[this.row] = line.slice(0, this.col) + k + line.slice(this.col);
        }
        this.col++;
    }

    private finishInsert() {
        const ins = this.ins as Ins;
        const typed = ins.typed.slice();
        const mode = this.mode;
        if (ins.count > 1) {
            for (let i = 1; i < ins.count; i++) {
                if (ins.kind !== "i") {
                    this.lines.splice(this.row + 1, 0, "");
                    this.row++;
                    this.col = 0;
                }
                for (const t of typed) this.insertRaw(t);
            }
        }
        if (ins.block && typed.length > 0 && typed.every((t) => t.length === 1)) {
            const text = typed.join("");
            const b = ins.block;
            for (let r = b.r1 + (b.kind === "c" ? 1 : 0); r <= b.r2; r++) {
                if (r === b.r1 && b.kind !== "c") continue;
                const l = this.lines[r];
                if (b.kind === "A") {
                    const at = b.toEnd ? l.length : b.col;
                    this.lines[r] = l.padEnd(at, " ").slice(0, at) + text + l.slice(at);
                } else if (l.length >= b.col) this.lines[r] = l.slice(0, b.col) + text + l.slice(b.col);
            }
            this.row = b.r1;
            this.col = b.col + (b.kind === "A" ? 0 : 0);
            this.mode = "normal";
            this.ins = null;
            if (this.dotBuild) {
                this.dotBuild.body.push("Esc");
                this.dot = this.dotBuild;
                this.dotBuild = null;
            }
            this.want = this.col;
            return;
        }
        this.mode = "normal";
        this.ins = null;
        if (this.col > 0) this.col--;
        this.want = this.col;
        if (this.dotBuild) {
            this.dotBuild.body.push("Esc");
            if (this.replaying === 0) this.dot = this.dotBuild;
            this.dotBuild = null;
        }
        void mode;
    }

    // ---------- Normal-mode commands ----------
    private runNormal(cmd: Cmd): boolean {
        if (cmd.op) return this.doOp(cmd);
        if (cmd.mkey) {
            const cnt = cmd.count;
            const m = this.motion(cmd.mkey, cmd.arg, cnt, null);
            if (!m) return false;
            if (m.jump) this.setJump();
            this.lastMove = { key: cmd.mkey, from: { row: this.row, col: this.col }, to: { row: m.row, col: m.col } };
            this.row = m.row;
            this.col = m.col;
            this.want = m.want === undefined ? m.col : m.want;
            return true;
        }
        const n = cmd.count ?? 1;
        const key = cmd.key as string;
        switch (key) {
            case "x":
                return this.doOp({ ...cmd, op: "d", mkey: "l" });
            case "X":
                return this.doOp({ ...cmd, op: "d", mkey: "h" });
            case "s":
                return this.doOp({ ...cmd, op: "c", mkey: "l" });
            case "S":
                return this.doOp({ ...cmd, op: "c", dbl: true });
            case "D":
                return this.doOp({ ...cmd, op: "d", mkey: "$" });
            case "C":
                return this.doOp({ ...cmd, op: "c", mkey: "$" });
            case "Y":
                return this.doOp({ ...cmd, op: "y", dbl: true });
            case "p":
                return this.put(true, n, cmd.reg);
            case "P":
                return this.put(false, n, cmd.reg);
            case "u":
                this.undo(n);
                return true;
            case "C-r":
                this.redo(n);
                return true;
            case ".":
                return this.repeatDot(cmd.count);
            case "J":
            case "gJ":
                return this.join(Math.max(2, n), key === "J", this.row);
            case "~": {
                const line = this.line;
                if (line.length === 0) return true;
                const end = Math.min(line.length, this.col + n);
                this.mapCase({ s: { row: this.row, col: this.col }, e: { row: this.row, col: end }, linewise: false }, "g~");
                this.setCursor(this.row, Math.min(end, line.length - 1));
                return true;
            }
            case "r":
                return this.replaceChars(cmd.arg as string, n);
            case "R":
                this.startInsert("i", n, true);
                return true;
            case "i":
                this.startInsert("i", n);
                return true;
            case "a":
                if (this.line.length > 0) this.col++;
                this.startInsert("i", n);
                return true;
            case "I":
                this.col = this.line.length === 0 ? 0 : Math.min(this.line.length, /^[ \t]*/.exec(this.line)![0].length);
                this.startInsert("i", n);
                return true;
            case "A":
                this.col = this.line.length;
                this.startInsert("i", n);
                return true;
            case "o":
                this.lines.splice(this.row + 1, 0, "");
                this.row++;
                this.col = 0;
                this.startInsert("o", n);
                return true;
            case "O":
                this.lines.splice(this.row, 0, "");
                this.col = 0;
                this.startInsert("O", n);
                return true;
            case "v":
            case "V":
            case "C-v":
                this.anchor = { row: this.row, col: this.col };
                this.mode = "visual";
                this.vmode = key === "v" ? "v" : key === "V" ? "V" : "B";
                return true;
            case "gv":
                if (!this.lastVisual) return false;
                this.mode = "visual";
                this.vmode = this.lastVisual.vmode;
                this.anchor = { ...this.lastVisual.anchor };
                this.row = Math.min(this.lastVisual.cursor.row, this.lines.length - 1);
                this.col = this.lastVisual.cursor.col;
                this.want = this.lastVisual.want;
                return true;
            case "m":
                this.marks[cmd.arg as string] = { row: this.row, col: this.col };
                return true;
            case "q":
                return this.recordMacro(cmd.arg);
            case "@":
                return this.runMacro(cmd.arg as string, n);
            case ":":
                return runEx(this, cmd.arg ?? "");
            case "ZZ":
                return runEx(this, "x");
            case "ZQ":
                return runEx(this, "q!");
            case "&":
                return runEx(this, "s");
        }
        return false;
    }

    private join(count: number, spaces: boolean, row: number): boolean {
        const last = Math.min(this.lines.length - 1, row + count - 1);
        if (row >= this.lines.length - 1) return false;
        if (row + count - 1 > this.lines.length - 1 && count <= 2) return false;
        let acc = this.lines[row];
        let col = 0;
        for (let r = row + 1; r <= last; r++) {
            let next = this.lines[r];
            col = acc.length;
            if (spaces) {
                next = next.replace(/^[ \t]+/, "");
                const tail = acc[acc.length - 1];
                if (next.length > 0 && next[0] !== ")" && acc.length > 0 && tail !== "\t") {
                    if (tail === " ") col = acc.length - 1;
                    else acc += " ";
                }
                if (next.length === 0) col = Math.max(0, acc.length - 1);
            }
            acc += next;
        }
        this.lines.splice(row, last - row + 1, acc);
        this.setCursor(row, col);
        return true;
    }

    private replaceChars(ch: string, n: number): boolean {
        const line = this.line;
        if (this.col + n > line.length) return false;
        if (ch === "Enter") {
            this.lines.splice(this.row, 1, line.slice(0, this.col), line.slice(this.col + n));
            this.setCursor(this.row + 1, 0);
            return true;
        }
        if (ch.length !== 1) return false;
        this.lines[this.row] = line.slice(0, this.col) + ch.repeat(n) + line.slice(this.col + n);
        this.setCursor(this.row, this.col + n - 1);
        return true;
    }

    // ---------- dot repeat ----------
    private repeatDot(count: number | undefined): boolean {
        const d = this.dot;
        if (!d) return false;
        if (count !== undefined) d.count = count;
        if (d.visual) {
            const v = d.visual;
            this.anchor = { row: this.row, col: this.col };
            this.vmode = v.vmode;
            this.mode = "visual";
            const row = Math.min(this.lines.length - 1, this.row + v.rows);
            this.row = row;
            if (v.vmode === "v") this.col = v.rows === 0 ? this.anchor.col + Math.max(0, v.cols - 1) : Math.max(0, v.cols - 1);
            else if (v.vmode === "B") this.col = this.anchor.col + Math.max(0, v.cols - 1);
            this.want = v.toEnd ? END : this.col;
            this.clampCursor();
        }
        const keys: string[] = [];
        if (d.reg) keys.push('"', d.reg);
        if (d.count !== undefined) keys.push(...String(d.count).split(""));
        keys.push(...d.body);
        const saved = this.pending;
        this.pending = [];
        this.replaying++;
        const keep = this.dotBuild;
        try {
            for (const k of keys) this.step(k);
        } finally {
            this.replaying--;
        }
        this.dotBuild = keep;
        this.pending = saved;
        return !this.failed;
    }

    // ---------- macros ----------
    private recordMacro(reg: string | undefined): boolean {
        if (this.recReg !== null) {
            this.recBuf.pop(); // the q that stops the recording
            const text = this.recBuf.map(keyToChar).join("");
            const r = this.recReg;
            this.recReg = null;
            this.recBuf = [];
            if (r !== "_") {
                const low = r.toLowerCase();
                const old = this.regs[low];
                const content = /[A-Z]/.test(r) && old ? old.lines.join("\n") + text : text;
                this.regs[low] = { lines: [content], type: "c" };
            }
            return true;
        }
        if (!reg) return false;
        this.recReg = reg;
        this.recBuf = [];
        return true;
    }
    private runMacro(name: string, n: number): boolean {
        const r = name === "@" ? this.lastMacro : name;
        if (!r) {
            this.message = "E748: No previously used register";
            return false;
        }
        const reg = this.regs[r.toLowerCase()];
        if (!reg) {
            this.message = `E353: Nothing in register ${r}`;
            return false;
        }
        this.lastMacro = r;
        const text = reg.lines.join("\r") + (reg.type === "l" ? "\r" : "");
        const keys = Array.from(text, charToKey);
        const all: string[] = [];
        for (let i = 0; i < n; i++) all.push(...keys);
        this.queue.unshift(...all);
        return true;
    }

    // ---------- Visual mode ----------
    exitVisual() {
        if (this.mode !== "visual") return;
        const a = this.anchor;
        const c = { row: this.row, col: this.col };
        this.lastVisual = { vmode: this.vmode, anchor: { ...a }, cursor: c, want: this.want };
        const [s, e] = cmpPos(a, c) <= 0 ? [a, c] : [c, a];
        this.marks["<"] = { row: s.row, col: this.vmode === "V" ? 0 : s.col };
        this.marks[">"] = { row: e.row, col: this.vmode === "V" ? Math.max(0, this.lines[e.row].length - 1) : e.col };
        this.mode = "normal";
        this.clampCursor();
    }

    private visualRange(): Range {
        const a = this.anchor;
        const c = { row: this.row, col: this.col };
        const [s, e] = cmpPos(a, c) <= 0 ? [a, c] : [c, a];
        if (this.vmode === "V") return { s: { row: s.row, col: s.col }, e: { row: e.row, col: e.col }, linewise: true };
        if (this.vmode === "B") {
            const c1 = Math.min(a.col, c.col);
            return { s: { row: s.row, col: c1 }, e: { row: e.row, col: Math.max(a.col, c.col) }, linewise: false, block: { c1, c2: Math.max(a.col, c.col), toEnd: this.want === END } };
        }
        const len = this.lines[e.row].length;
        const toEol = (this.want === END && cmpPos(c, a) >= 0) || len === 0;
        const endCol = Math.min(e.col + 1, len);
        return { s: { row: s.row, col: s.col }, e: { row: e.row, col: endCol }, linewise: false, eol: toEol && (this.want === END || len === 0) };
    }

    private runVisual(cmd: Cmd): boolean {
        const n = cmd.count ?? 1;
        if (cmd.mkey) {
            const m = this.motion(cmd.mkey, cmd.arg, cmd.count, null);
            if (!m) return false;
            if (m.jump) this.setJump();
            this.row = m.row;
            this.col = m.col;
            this.want = m.want === undefined ? m.col : m.want;
            return true;
        }
        if (cmd.obj) {
            const g = this.objectRegion(cmd.obj, n);
            if (!g) return false;
            const same = this.anchor.row === this.row && this.anchor.col === this.col;
            if (g.linewise) {
                this.vmode = "V";
                if (same || g.start.row < this.anchor.row) this.anchor = { row: g.start.row, col: 0 };
                this.row = g.end.row;
                return true;
            }
            const endPos = { row: g.end.row, col: Math.max(0, g.end.col - 1) };
            if (same) this.anchor = { ...g.start };
            else if (cmpPos(g.start, this.anchor) < 0) this.anchor = { ...g.start };
            this.row = endPos.row;
            this.col = endPos.col;
            this.want = this.col;
            return true;
        }
        const key = cmd.key as string;
        switch (key) {
            case "v":
            case "V":
            case "C-v": {
                const to = key === "v" ? "v" : key === "V" ? "V" : "B";
                if (this.vmode === to) this.exitVisual();
                else this.vmode = to;
                return true;
            }
            case "o":
            case "O": {
                if (key === "O" && this.vmode === "B") {
                    const ac = this.anchor.col;
                    this.anchor.col = this.col;
                    this.col = ac;
                    return true;
                }
                const a = this.anchor;
                this.anchor = { row: this.row, col: this.col };
                this.row = a.row;
                this.col = a.col;
                this.want = this.col;
                return true;
            }
            case "gJ":
            case "J": {
                const r = this.visualRange();
                this.exitVisual();
                return this.join(Math.max(2, r.e.row - r.s.row + 1), key === "J", r.s.row);
            }
            case ":":
                return true;
            case "p":
            case "P":
                return this.visualPut(cmd, key === "P");
            case "r": {
                const ch = cmd.arg as string;
                if (ch.length !== 1) return false;
                const r = this.visualRange();
                this.exitVisual();
                for (let row = r.s.row; row <= r.e.row; row++) {
                    const l = this.lines[row];
                    let a = 0;
                    let b = l.length;
                    if (!r.linewise) {
                        if (r.block) {
                            a = r.block.c1;
                            b = r.block.toEnd ? l.length : r.block.c2 + 1;
                        } else {
                            if (row === r.s.row) a = r.s.col;
                            if (row === r.e.row) b = Math.min(l.length, r.e.col);
                        }
                    }
                    b = Math.min(b, l.length);
                    if (b > a) this.lines[row] = l.slice(0, a) + ch.repeat(b - a) + l.slice(b);
                }
                this.setCursor(r.s.row, r.block ? r.block.c1 : r.linewise ? r.s.col : r.s.col);
                return true;
            }
            case "I":
            case "A": {
                if (this.vmode !== "B") return false;
                const r = this.visualRange();
                this.exitVisual();
                const b = r.block as NonNullable<Range["block"]>;
                const col = key === "I" ? b.c1 : b.toEnd ? this.lines[r.s.row].length : b.c2 + 1;
                this.row = r.s.row;
                this.col = Math.min(col, this.lines[r.s.row].length);
                this.startInsert("i", 1);
                (this.ins as Ins).block = { r1: r.s.row, r2: r.e.row, col, kind: key, toEnd: b.toEnd };
                return true;
            }
        }
        // operators
        const r0 = this.visualRange();
        let r = r0;
        let op: string;
        switch (key) {
            case "d":
            case "x":
                op = "d";
                break;
            case "X":
            case "D":
                op = "d";
                if (key === "D" && this.vmode === "B") r = { ...r0, block: { ...(r0.block as NonNullable<Range["block"]>), toEnd: true } };
                else r = { ...r0, linewise: true, block: undefined, eol: false };
                break;
            case "c":
            case "s":
                op = "c";
                break;
            case "C":
            case "S":
            case "R":
                op = "c";
                if (!(key === "C" && this.vmode === "B")) r = { ...r0, linewise: true, block: undefined, eol: false };
                else r = { ...r0, block: { ...(r0.block as NonNullable<Range["block"]>), toEnd: true } };
                break;
            case "y":
                op = "y";
                break;
            case "Y":
                op = "y";
                if (this.vmode !== "B") r = { ...r0, linewise: true, eol: false };
                break;
            case ">":
            case "<":
                op = key;
                r = { ...r0, linewise: true, block: undefined };
                break;
            case "~":
            case "gU":
            case "gu":
            case "g~":
            case "U":
            case "u":
                op = key === "~" || key === "g~" ? "g~" : key === "U" || key === "gU" ? "gU" : "gu";
                break;
            default:
                return false;
        }
        this.exitVisual();
        if (op === "y" && this.vmode === "B") {
            this.writeReg(cmd.reg, this.extract(r), false);
            this.setCursor(r.s.row, (r.block as NonNullable<Range["block"]>).c1);
            return true;
        }
        if (r.s.row === r.e.row && !r.linewise && !r.block && r.e.col <= r.s.col && !r.eol) r = { ...r, e: { row: r.e.row, col: Math.min(r.s.col + 1, this.lines[r.s.row].length) } };
        return this.applyOp(op, r, cmd, true, false, n);
    }

    private visualPut(cmd: Cmd, keepUnnamed: boolean): boolean {
        const src = this.readReg(cmd.reg);
        if (!src) {
            this.message = `E353: Nothing in register ${cmd.reg ?? '"'}`;
            return false;
        }
        const reg = copyReg(src);
        const r = this.visualRange();
        this.exitVisual();
        const saved = this.regs['"'];
        const savedNumbered = { ...this.regs };
        const old = this.extract(r);
        this.remove(r);
        const atEnd = !r.linewise && !r.block && r.s.col >= this.lines[r.s.row].length && this.lines[r.s.row].length > 0;
        if (keepUnnamed) {
            this.regs = savedNumbered;
            if (saved) this.regs['"'] = saved;
        } else {
            this.regs = savedNumbered;
            this.writeReg(undefined, old, true);
        }
        if (r.linewise) {
            const wasEmptied = this.lines.length === 1 && this.lines[0] === "" && r.s.row === 0 && r.e.row >= 0 && old.lines.length >= 1;
            const at = Math.min(r.s.row, this.lines.length);
            const newLines = reg.type === "l" ? reg.lines : [reg.lines.join("\n")];
            if (wasEmptied && this.lines.length === 1 && this.lines[0] === "") this.lines.splice(0, 1, ...newLines);
            else this.lines.splice(at, 0, ...newLines);
            this.setCursor(at, this.fnb(at));
            return true;
        }
        this.row = Math.min(r.s.row, this.lines.length - 1);
        this.col = r.s.col;
        if (reg.type === "l") {
            const l = this.lines[this.row];
            this.lines.splice(this.row, 1, l.slice(0, this.col), ...reg.lines, l.slice(this.col));
            this.setCursor(this.row + 1, this.fnb(this.row + 1));
            return true;
        }
        this.regs['"'] = this.regs['"'] ?? reg;
        const tmp = this.regs["\u0001"];
        this.regs["\u0001"] = reg;
        this.col = Math.min(this.col, this.lines[this.row].length);
        const after = atEnd;
        if (after) this.col = Math.max(0, this.lines[this.row].length - 1);
        const ok = this.put(after, 1, "\u0001");
        if (tmp) this.regs["\u0001"] = tmp;
        else delete this.regs["\u0001"];
        return ok;
    }
}

/** Makes a Vim, optionally runs keys on it. */
export function vimWith(text: string, keys = ""): Vim {
    const v = new Vim(text);
    v.keys(keys);
    return v;
}
