// The command line (":"): ranges, :s with the g, c, i, I, e and n flags, :d, :g and :v with d, :w :q :wq :x :q!, :u :redo,
// :noh, :set (ignored) and ":N" to go to a line. Kept apart from the Normal-mode code.
import type { Vim } from "./engine";
import { expandReplacement, firstNonBlank, matchesIn, vimRegex } from "./text";

export type ConfirmState = {
    re: RegExp;
    repl: string;
    global: boolean;
    firstRow: number;
    lastRow: number;
    row: number;
    col: number;
    subs: number;
    lines: Set<number>;
    lastSubRow: number;
    /** the match being asked about */
    current: { row: number; s: number; e: number; text: string } | null;
};

type Addr = { row: number } | null;

function parseAddr(v: Vim, s: string, pos: { i: number }): Addr {
    const t = s;
    let row: number | null = null;
    const skip = () => {
        while (t[pos.i] === " ") pos.i++;
    };
    skip();
    const c = t[pos.i];
    if (c === ".") {
        row = v.row;
        pos.i++;
    } else if (c === "$") {
        row = v.lines.length - 1;
        pos.i++;
    } else if (c !== undefined && /[0-9]/.test(c)) {
        let n = "";
        while (t[pos.i] !== undefined && /[0-9]/.test(t[pos.i])) n += t[pos.i++];
        row = Number(n) - 1;
    } else if (c === "'") {
        const m = v.marks[t[pos.i + 1]];
        if (!m) throw new Error("E20: Mark not set");
        row = m.row;
        pos.i += 2;
    } else if (c === "+" || c === "-") row = v.row;
    if (row === null) return null;
    for (;;) {
        skip();
        const d = t[pos.i];
        if (d !== "+" && d !== "-") break;
        pos.i++;
        let n = "";
        while (t[pos.i] !== undefined && /[0-9]/.test(t[pos.i])) n += t[pos.i++];
        row += (d === "+" ? 1 : -1) * (n === "" ? 1 : Number(n));
    }
    return { row };
}

/** Run one command line. Returns false when it failed (an error message is set). */
export function runEx(v: Vim, text: string): boolean {
    let s = text.replace(/^[\s:]+/, "");
    if (s === "") return true;
    const pos = { i: 0 };
    let first: number | null = null;
    let second: number | null = null;
    try {
        if (s[0] === "%") {
            first = 0;
            second = v.lines.length - 1;
            pos.i = 1;
        } else {
            const a = parseAddr(v, s, pos);
            if (a) first = a.row;
            if (s[pos.i] === "," || s[pos.i] === ";") {
                pos.i++;
                const b = parseAddr(v, s, pos);
                second = b ? b.row : v.row;
                if (first === null) first = v.row;
            }
        }
    } catch (e) {
        v.message = (e as Error).message;
        return false;
    }
    s = s.slice(pos.i).replace(/^\s+/, "");
    const last = v.lines.length - 1;
    const hasRange = first !== null;
    const r1 = Math.max(0, Math.min(last, first ?? v.row));
    const r2 = Math.max(0, Math.min(last, second ?? first ?? v.row));
    const [from, to] = r1 <= r2 ? [r1, r2] : [r2, r1];
    if (first !== null && (first > last + 0 || (second !== null && second > last)) && first > last) {
        v.message = "E16: Invalid range";
        return false;
    }

    if (s === "") {
        if (hasRange) {
            v.row = to;
            v.col = firstNonBlank(v.lines[v.row]);
            v.want = v.col;
        }
        return true;
    }
    const m = /^([a-zA-Z]+|&&?|[<>])(!?)/.exec(s);
    if (!m) {
        v.message = `E492: Not an editor command: ${s}`;
        return false;
    }
    let name = m[1];
    const bang = m[2] === "!";
    let rest = s.slice(m[0].length);
    // ":s" can be followed by its delimiter without a space, and ":g/..." too
    if (/^s[a-z]+$/.test(name) && !/^(su|sub|subs|subst|substi|substit|substitu|substitut|substitute|se|set|sil|sig|sno|sp|sl|sn|sre)$/.test(name)) {
        // :sg, :sc ... (repeat with flags)
        rest = name.slice(1) + rest;
        name = "s";
    }
    switch (name) {
        case "w":
        case "write":
            return write(v);
        case "q":
        case "quit":
        case "qa":
        case "qall":
            return quit(v, bang);
        case "wq":
        case "wqa":
            write(v);
            return quit(v, true);
        case "x":
        case "xit":
        case "exi":
        case "exit":
        case "xa": {
            // like :wq, but writes only when there are changes
            if (v.dirty) write(v);
            return quit(v, true);
        }
        case "noh":
        case "nohlsearch":
        case "set":
        case "se":
            return true;
        case "u":
        case "undo":
            v.undo(1);
            return true;
        case "red":
        case "redo":
            v.redo(1);
            return true;
        case "d":
        case "delete": {
            const lines = v.lines.slice(from, to + 1);
            v.regs['"'] = { lines, type: "l" };
            for (let i = 9; i > 1; i--) if (v.regs[String(i - 1)]) v.regs[String(i)] = v.regs[String(i - 1)];
            v.regs["1"] = { lines, type: "l" };
            v.lines.splice(from, to - from + 1);
            if (v.lines.length === 0) v.lines = [""];
            v.row = Math.min(from, v.lines.length - 1);
            v.col = firstNonBlank(v.lines[v.row]);
            v.want = v.col;
            return true;
        }
        case "g":
        case "global":
        case "v":
        case "vglobal":
            return global(v, rest, name[0] === "v" || bang, hasRange ? from : 0, hasRange ? to : v.lines.length - 1);
        case "s":
        case "substitute":
        case "su":
        case "sub":
        case "&":
        case "&&":
            return substitute(v, rest, from, to, hasRange, name);
    }
    v.message = `E492: Not an editor command: ${s}`;
    return false;
}

function write(v: Vim): boolean {
    v.savedLines = v.lines.slice();
    v.dirty = false;
    v.written = true;
    v.message = `"notes.txt" ${v.lines.length}L written`;
    return true;
}
function quit(v: Vim, force: boolean): boolean {
    if (v.dirty && !force) {
        v.message = "E37: No write since last change (add ! to override)";
        return false;
    }
    v.exited = true;
    v.exitHow = force && v.dirty ? "forced" : "clean";
    return true;
}

function global(v: Vim, rest: string, invert: boolean, from: number, to: number): boolean {
    const delim = rest[0];
    if (!delim || /[A-Za-z0-9\\"|]/.test(delim)) {
        v.message = "E146: Regular expressions can't be delimited by letters";
        return false;
    }
    let i = 1;
    let pat = "";
    while (i < rest.length && rest[i] !== delim) {
        if (rest[i] === "\\" && i + 1 < rest.length) {
            pat += rest[i] === "\\" && rest[i + 1] === delim ? delim : rest[i] + rest[i + 1];
            i += 2;
        } else pat += rest[i++];
    }
    const cmd = rest.slice(i + 1).trim();
    if (cmd !== "d" && cmd !== "delete") {
        v.message = "Only :g/pattern/d is supported here";
        return false;
    }
    const re = vimRegex(pat, "g");
    if (!re) {
        v.message = `E486: Pattern not found: ${pat}`;
        return false;
    }
    v.lastSearch = { pat, forward: true };
    const hit: number[] = [];
    for (let r = from; r <= to; r++) if (matchesIn(v.lines[r], re).length > 0 !== invert) hit.push(r);
    if (hit.length === 0) {
        v.message = `E486: Pattern not found: ${pat}`;
        return false;
    }
    const taken = hit.map((r) => v.lines[r]);
    for (const r of hit.slice().reverse()) v.lines.splice(r, 1);
    if (v.lines.length === 0) v.lines = [""];
    v.regs['"'] = { lines: [taken[taken.length - 1]], type: "l" };
    v.row = Math.min(hit[0], v.lines.length - 1);
    v.col = firstNonBlank(v.lines[v.row]);
    v.want = v.col;
    if (hit.length > 2) v.message = `${hit.length} fewer lines`;
    return true;
}

function substitute(v: Vim, rest: string, from: number, to: number, hasRange: boolean, name: string): boolean {
    let pat: string;
    let repl: string;
    let flags: string;
    let r = rest;
    if (name === "&" || name === "&&" || r === "" || /^[\sgciIen&0-9]/.test(r)) {
        if (!v.lastSub) {
            v.message = "E35: No previous regular expression";
            return false;
        }
        pat = v.lastSub.pat;
        repl = v.lastSub.repl;
        flags = r.replace(/\s/g, "");
        if (name === "&&") flags = "&" + flags;
        if (flags.startsWith("&")) flags = flags.slice(1);
    } else {
        const delim = r[0];
        if (/[A-Za-z0-9\\"|\s]/.test(delim)) {
            v.message = "E146: Regular expressions can't be delimited by letters";
            return false;
        }
        r = r.slice(1);
        const take = (): string => {
            let out = "";
            let i = 0;
            while (i < r.length && r[i] !== delim) {
                if (r[i] === "\\" && i + 1 < r.length) {
                    if (r[i + 1] === delim) out += delim === "/" ? "\\/" : delim;
                    else out += r[i] + r[i + 1];
                    i += 2;
                } else out += r[i++];
            }
            r = r.slice(i + 1);
            return out;
        };
        pat = take();
        repl = take();
        flags = r.trim();
        if (pat === "") {
            if (v.lastSearch) pat = v.lastSearch.pat;
            else if (v.lastSub) pat = v.lastSub.pat;
            else {
                v.message = "E35: No previous regular expression";
                return false;
            }
        }
    }
    const fm = /^([&cegiInp#lr]*)\s*(\d*)$/.exec(flags);
    if (!fm) {
        v.message = "E488: Trailing characters";
        return false;
    }
    const fl = fm[1];
    let first = from;
    let last = to;
    if (fm[2]) {
        first = hasRange ? to : v.row;
        last = Math.min(v.lines.length - 1, first + Number(fm[2]) - 1);
    } else if (!hasRange) {
        first = v.row;
        last = v.row;
    }
    const global = fl.includes("g");
    const re = vimRegex(pat, "g" + (fl.includes("i") ? "i" : ""));
    if (!re) {
        v.message = `E486: Pattern not found: ${pat}`;
        return false;
    }
    if (fl.includes("I") && re.flags.includes("i") && !fl.includes("i")) return false;
    v.lastSub = { pat, repl };
    v.lastSearch = { pat, forward: true };

    if (fl.includes("c")) {
        v.confirm = { re, repl, global, firstRow: first, lastRow: last, row: first, col: 0, subs: 0, lines: new Set(), lastSubRow: -1, current: null };
        v.mode = "confirm";
        if (!nextMatch(v)) {
            endConfirm(v);
            v.message = `E486: Pattern not found: ${pat}`;
            return false;
        }
        return true;
    }

    let subs = 0;
    const touched: number[] = [];
    const out: string[] = [];
    let lastRow = -1;
    for (let row = 0; row < v.lines.length; row++) {
        const line = v.lines[row];
        if (row < first || row > last) {
            out.push(line);
            continue;
        }
        const ms = matchesIn(line, re);
        if (ms.length === 0) {
            out.push(line);
            continue;
        }
        const use = global ? ms : ms.slice(0, 1);
        if (fl.includes("n")) {
            subs += use.length;
            touched.push(row);
            out.push(line);
            continue;
        }
        let res = "";
        let at = 0;
        for (const m of use) {
            res += line.slice(at, m.s) + expandReplacement(repl, m.m);
            at = m.e;
        }
        res += line.slice(at);
        subs += use.length;
        touched.push(row);
        const pieces = res.split("\n");
        lastRow = out.length + pieces.length - 1;
        out.push(...pieces);
    }
    if (subs === 0) {
        if (fl.includes("e")) return true;
        v.message = `E486: Pattern not found: ${pat}`;
        return false;
    }
    if (fl.includes("n")) {
        v.message = `${subs} match${subs === 1 ? "" : "es"} on ${touched.length} line${touched.length === 1 ? "" : "s"}`;
        return true;
    }
    v.lines = out;
    v.row = Math.max(0, Math.min(out.length - 1, lastRow));
    v.col = firstNonBlank(v.lines[v.row]);
    v.want = v.col;
    if (subs > 2) v.message = `${subs} substitutions on ${touched.length} line${touched.length === 1 ? "" : "s"}`;
    return true;
}

// ---------- the c (confirm) flag ----------
function nextMatch(v: Vim): boolean {
    const c = v.confirm as ConfirmState;
    while (c.row <= c.lastRow && c.row < v.lines.length) {
        const line = v.lines[c.row];
        const ms = matchesIn(line, c.re).filter((m) => m.s >= c.col);
        if (ms.length > 0) {
            const m = ms[0];
            c.current = { row: c.row, s: m.s, e: m.e, text: line.slice(m.s, m.e) };
            v.row = c.row;
            v.col = Math.min(m.s, Math.max(0, line.length - 1));
            return true;
        }
        c.row++;
        c.col = 0;
    }
    c.current = null;
    return false;
}

function endConfirm(v: Vim) {
    const c = v.confirm as ConfirmState;
    v.mode = "normal";
    if (c.subs > 0) {
        v.row = Math.min(c.lastSubRow, v.lines.length - 1);
        v.col = firstNonBlank(v.lines[v.row]);
        v.want = v.col;
        if (c.subs > 2) v.message = `${c.subs} substitutions on ${c.lines.size} line${c.lines.size === 1 ? "" : "s"}`;
    }
    v.confirm = null;
}

/** Keys while :s///c asks "replace with ...? (y/n/a/q/l)". */
export function confirmKey(v: Vim, k: string) {
    const c = v.confirm as ConfirmState;
    const cur = c.current;
    if (!cur) {
        endConfirm(v);
        return;
    }
    const doSub = (): boolean => {
        const line = v.lines[cur.row];
        const re = new RegExp(c.re.source, c.re.flags.replace("g", "") + "g");
        re.lastIndex = cur.s;
        const m = re.exec(line);
        if (!m || m.index !== cur.s) return false;
        const rep = expandReplacement(c.repl, m);
        const pieces = (line.slice(0, cur.s) + rep).split("\n");
        const tail = line.slice(cur.e);
        const lastPiece = pieces[pieces.length - 1];
        pieces[pieces.length - 1] = lastPiece + tail;
        v.lines.splice(cur.row, 1, ...pieces);
        c.row = cur.row + pieces.length - 1;
        c.col = lastPiece.length;
        c.lastRow += pieces.length - 1;
        c.subs++;
        c.lines.add(cur.row);
        c.lastSubRow = c.row;
        return true;
    };
    const skip = () => {
        c.row = cur.row;
        c.col = cur.e > cur.s ? cur.e : cur.e + 1;
    };
    const afterOne = () => {
        if (!c.global) {
            c.row++;
            c.col = 0;
        }
    };
    if (k === "y") {
        doSub();
        afterOne();
    } else if (k === "n") {
        skip();
        afterOne();
    } else if (k === "l") {
        doSub();
        endConfirm(v);
        return;
    } else if (k === "a") {
        doSub();
        afterOne();
        for (let guard = 0; guard < 10000 && nextMatch(v); guard++) {
            const cc = v.confirm as ConfirmState;
            const cu = cc.current as NonNullable<ConfirmState["current"]>;
            Object.assign(cur, cu);
            doSub();
            afterOne();
        }
        endConfirm(v);
        return;
    } else if (k === "q" || k === "Esc") {
        endConfirm(v);
        return;
    } else return;
    if (!nextMatch(v)) endConfirm(v);
}
