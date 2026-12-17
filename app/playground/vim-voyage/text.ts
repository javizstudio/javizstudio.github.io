// Pure text helpers for the Vim engine: word motions (ported step by step from how Vim moves a cursor over
// characters), bracket matching, text objects, and a small Vim-regex to JavaScript-regex translator.
// No React in here, so it can be tested with `npx tsx`.

export type Pos = { row: number; col: number };

export const isWordCh = (ch: string) => /[\p{L}\p{N}_]/u.test(ch);
export const isBlank = (ch: string | undefined) => ch === " " || ch === "\t";

/** Index of the first non-blank character; for an all-blank line, the last character (like Vim's cursor). */
export function firstNonBlank(line: string): number {
    let i = 0;
    while (i < line.length && isBlank(line[i])) i++;
    return Math.min(i, Math.max(0, line.length - 1));
}

export const cmpPos = (a: Pos, b: Pos) => (a.row !== b.row ? a.row - b.row : a.col - b.col);

// ---------- word motions ----------
// A cursor that may stand on the "end of line" spot (col == line length), like Vim does inside these loops.
class WC {
    constructor(
        public lines: string[],
        public l: number,
        public c: number,
        public big: boolean,
    ) {}
    cls(): number {
        const ch = this.lines[this.l][this.c];
        if (ch === undefined || isBlank(ch)) return 0;
        if (this.big) return 1;
        return isWordCh(ch) ? 2 : 1;
    }
    /** 0 normal, 2 moved onto the end-of-line spot, 1 moved to the next line, -1 at the end of the buffer. */
    inc(): number {
        const len = this.lines[this.l].length;
        if (this.c < len) {
            this.c++;
            return this.c < len ? 0 : 2;
        }
        if (this.l < this.lines.length - 1) {
            this.l++;
            this.c = 0;
            return 1;
        }
        return -1;
    }
    /** 0 normal, 1 moved to the end-of-line spot of the previous line, -1 at the start of the buffer. */
    dec(): number {
        if (this.c > 0) {
            this.c--;
            return 0;
        }
        if (this.l > 0) {
            this.l--;
            this.c = this.lines[this.l].length;
            return 1;
        }
        return -1;
    }
    emptyHere(): boolean {
        return this.c === 0 && this.lines[this.l].length === 0;
    }
    skip(cls: number, forward: boolean): boolean {
        while (this.cls() === cls) if ((forward ? this.inc() : this.dec()) === -1) return true;
        return false;
    }
    pos(): Pos {
        return { row: this.l, col: this.c };
    }
}

export type WordResult = { pos: Pos; ok: boolean };

/** `w` / `W`. With `eol` (an operator is pending) the last word of a line stops at the end of that line. */
export function fwdWord(lines: string[], from: Pos, count: number, big: boolean, eol: boolean): WordResult {
    const w = new WC(lines, from.row, from.col, big);
    let n = count;
    while (--n >= 0) {
        const sclass = w.cls();
        const lastLine = w.l === lines.length - 1;
        let i = w.inc();
        if (i === -1 || (i >= 1 && lastLine)) return { pos: w.pos(), ok: false };
        if (i >= 1 && eol && n === 0) return { pos: w.pos(), ok: true };
        if (sclass !== 0) {
            while (w.cls() === sclass) {
                i = w.inc();
                if (i === -1 || (i >= 1 && eol && n === 0)) return { pos: w.pos(), ok: true };
            }
        }
        while (w.cls() === 0) {
            if (w.emptyHere()) break;
            i = w.inc();
            if (i === -1 || (i >= 1 && lastLine)) return { pos: w.pos(), ok: true };
        }
    }
    return { pos: w.pos(), ok: true };
}

/** `b` / `B`. */
export function bckWord(lines: string[], from: Pos, count: number, big: boolean, stop = false): WordResult {
    const w = new WC(lines, from.row, from.col, big);
    let n = count;
    let stp = stop;
    while (--n >= 0) {
        const sclass = w.cls();
        if (w.dec() === -1) return { pos: w.pos(), ok: false };
        let finished = false;
        if (!stp || sclass === w.cls() || sclass === 0) {
            while (w.cls() === 0) {
                if (w.emptyHere()) {
                    finished = true;
                    break;
                }
                if (w.dec() === -1) return { pos: w.pos(), ok: true };
            }
            if (!finished && w.skip(w.cls(), false)) return { pos: w.pos(), ok: true };
        }
        if (!finished) w.inc();
        stp = false;
    }
    return { pos: w.pos(), ok: true };
}

/** `e` / `E`. `stop` is used by `cw`: on the last character of a word, stay there for the first count. */
export function endWord(lines: string[], from: Pos, count: number, big: boolean, stop = false): WordResult {
    const w = new WC(lines, from.row, from.col, big);
    let n = count;
    let stp = stop;
    while (--n >= 0) {
        const sclass = w.cls();
        if (w.inc() === -1) return { pos: w.pos(), ok: false };
        if (w.cls() === sclass && sclass !== 0) {
            if (w.skip(sclass, true)) return { pos: w.pos(), ok: false };
        } else if (!stp || sclass === 0) {
            while (w.cls() === 0) if (w.inc() === -1) return { pos: w.pos(), ok: false };
            if (w.skip(w.cls(), true)) return { pos: w.pos(), ok: false };
        }
        w.dec();
        stp = false;
    }
    return { pos: w.pos(), ok: true };
}

/** `ge` / `gE`. */
export function bckEndWord(lines: string[], from: Pos, count: number, big: boolean): WordResult {
    const w = new WC(lines, from.row, from.col, big);
    let n = count;
    while (--n >= 0) {
        const sclass = w.cls();
        if (w.dec() === -1) return { pos: w.pos(), ok: false };
        if (sclass !== 0) {
            while (w.cls() === sclass) if (w.dec() === -1) return { pos: w.pos(), ok: true };
        }
        while (w.cls() === 0) {
            if (w.emptyHere()) break;
            if (w.dec() === -1) return { pos: w.pos(), ok: true };
        }
    }
    return { pos: w.pos(), ok: true };
}

// ---------- f F t T ----------
/** Column reached by f/F/t/T, or -1. `skipFirst` is the "repeat with ; after t" rule: do not stop on the very next character. */
export function findChar(line: string, col: number, ch: string, forward: boolean, till: boolean, count: number, skipFirst: boolean): number {
    let c = col;
    let stop = !skipFirst;
    let n = count;
    while (n-- > 0) {
        for (;;) {
            c += forward ? 1 : -1;
            if (c < 0 || c >= line.length) return -1;
            if (line[c] === ch && stop) break;
            stop = true;
        }
    }
    if (till) c += forward ? -1 : 1;
    return c;
}

// ---------- brackets ----------
const PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}", ")": "(", "]": "[", "}": "{" };

/** `%`: the first bracket at or after the cursor on the line, and its partner. */
export function matchBracket(lines: string[], from: Pos): Pos | null {
    const line = lines[from.row];
    let c = from.col;
    while (c < line.length && !PAIRS[line[c]]) c++;
    if (c >= line.length) return null;
    const ch = line[c];
    const forward = "([{".includes(ch);
    const other = PAIRS[ch];
    let depth = 0;
    let r = from.row;
    let k = c;
    for (;;) {
        k += forward ? 1 : -1;
        while (k < 0 || k >= lines[r].length) {
            if (forward) {
                r++;
                k = 0;
            } else {
                r--;
                k = r >= 0 ? lines[r].length - 1 : 0;
            }
            if (r < 0 || r >= lines.length) return null;
            if (lines[r].length === 0) continue;
            break;
        }
        const x = lines[r][k];
        if (x === ch) depth++;
        else if (x === other) {
            if (depth === 0) return { row: r, col: k };
            depth--;
        }
    }
}

/** The `open` bracket around the cursor (counting `count` levels out), and its `close`. */
export function enclosing(lines: string[], from: Pos, open: string, close: string, count: number): { open: Pos; close: Pos } | null {
    let at: Pos = from;
    let found: Pos | null = null;
    for (let n = 0; n < count; n++) {
        if (n === 0 && lines[at.row][at.col] === open) found = at;
        else {
            let depth = 0;
            let r = at.row;
            let k = at.col;
            found = null;
            while (r >= 0) {
                k--;
                if (k < 0) {
                    r--;
                    if (r < 0) break;
                    k = lines[r].length;
                    continue;
                }
                const x = lines[r][k];
                if (x === close) depth++;
                else if (x === open) {
                    if (depth === 0) {
                        found = { row: r, col: k };
                        break;
                    }
                    depth--;
                }
            }
        }
        if (!found) return null;
        at = found;
    }
    if (!found) return null;
    let depth = 0;
    let r = found.row;
    let k = found.col;
    for (;;) {
        k++;
        while (k >= lines[r].length) {
            r++;
            k = 0;
            if (r >= lines.length) return null;
            if (lines[r].length === 0) continue;
            break;
        }
        const x = lines[r][k];
        if (x === open) depth++;
        else if (x === close) {
            if (depth === 0) return { open: found, close: { row: r, col: k } };
            depth--;
        }
    }
}

// ---------- text objects ----------
/** A region of text: from `start` up to but not including `end`, or whole lines. */
export type Region = { start: Pos; end: Pos; linewise: boolean };

type Run = { s: number; e: number; cls: number };
function runsOf(line: string, big: boolean): Run[] {
    const runs: Run[] = [];
    const k = (ch: string) => (isBlank(ch) ? 0 : big ? 1 : isWordCh(ch) ? 2 : 1);
    let i = 0;
    while (i < line.length) {
        const c = k(line[i]);
        let j = i;
        while (j + 1 < line.length && k(line[j + 1]) === c) j++;
        runs.push({ s: i, e: j, cls: c });
        i = j + 1;
    }
    return runs;
}

/** iw aw iW aW */
export function wordObject(lines: string[], from: Pos, count: number, around: boolean, big: boolean): Region | null {
    const line = lines[from.row];
    if (line.length === 0) return null;
    const runs = runsOf(line, big);
    const col = Math.min(from.col, line.length - 1);
    let idx = runs.findIndex((r) => col >= r.s && col <= r.e);
    if (idx < 0) return null;
    const first = idx;
    let last = idx;
    if (!around) {
        last = idx + count - 1;
        if (last >= runs.length) return null;
    } else {
        let units = count;
        let trailing = false;
        if (runs[idx].cls === 0) {
            // on blanks: the blanks and the word after them
            if (idx + 1 >= runs.length) return null;
            last = idx + 1;
            units--;
            trailing = true;
        } else {
            last = idx;
        }
        if (runs[idx].cls !== 0) {
            // a word, then the blanks after it
            if (runs[last + 1] && runs[last + 1].cls === 0) {
                last++;
                trailing = true;
            } else trailing = false;
            units--;
        }
        while (units > 0) {
            // next word and its blanks
            const w = last + 1;
            if (w >= runs.length) return null;
            last = w;
            if (runs[w].cls === 0) {
                if (w + 1 >= runs.length) return null;
                last = w + 1;
            }
            trailing = false;
            if (runs[last + 1] && runs[last + 1].cls === 0) {
                last++;
                trailing = true;
            }
            units--;
        }
        idx = first;
        if (!trailing && runs[first].cls !== 0 && first > 0 && runs[first - 1].cls === 0 && first - 1 > 0) {
            // no blanks after the last word: take the blanks before the first one (not plain indent)
            return { start: { row: from.row, col: runs[first - 1].s }, end: { row: from.row, col: runs[last].e + 1 }, linewise: false };
        }
    }
    return { start: { row: from.row, col: runs[first].s }, end: { row: from.row, col: runs[last].e + 1 }, linewise: false };
}

const escaped = (line: string, i: number) => {
    let n = 0;
    while (i - 1 - n >= 0 && line[i - 1 - n] === "\\") n++;
    return n % 2 === 1;
};
const nextQuote = (line: string, from: number, q: string, honourEscape: boolean) => {
    for (let i = from; i < line.length; i++) {
        if (line[i] === q && !(honourEscape && escaped(line, i))) return i;
    }
    return -1;
};
const prevQuote = (line: string, from: number, q: string) => {
    for (let i = from; i >= 0; i--) {
        if (line[i] === q && !escaped(line, i)) return i;
    }
    return -1;
};

/** i" a" i' a' i` a` (on one line, like Vim). */
export function quoteObject(lines: string[], from: Pos, q: string, around: boolean): Region | null {
    const line = lines[from.row];
    const col = from.col;
    let cs: number;
    let ce: number;
    if (line[col] === q) {
        cs = 0;
        for (;;) {
            cs = nextQuote(line, cs, q, false);
            if (cs < 0 || cs > col) return null;
            ce = nextQuote(line, cs + 1, q, true);
            if (ce < 0) return null;
            if (cs <= col && col <= ce) break;
            cs = ce + 1;
        }
    } else {
        cs = prevQuote(line, col, q);
        if (cs < 0) {
            cs = nextQuote(line, col, q, false);
            if (cs < 0) return null;
        }
        ce = nextQuote(line, cs + 1, q, true);
        if (ce < 0) return null;
    }
    if (!around) return { start: { row: from.row, col: cs + 1 }, end: { row: from.row, col: ce }, linewise: false };
    let s = cs;
    let e = ce;
    if (isBlank(line[e + 1])) while (isBlank(line[e + 1])) e++;
    else while (s > 0 && isBlank(line[s - 1])) s--;
    return { start: { row: from.row, col: s }, end: { row: from.row, col: e + 1 }, linewise: false };
}

/** i( a( i{ a{ i[ a[ i< a< */
export function blockObject(lines: string[], from: Pos, open: string, close: string, around: boolean, count: number): Region | null {
    const m = enclosing(lines, from, open, close, count);
    if (!m) return null;
    if (around) return { start: m.open, end: { row: m.close.row, col: m.close.col + 1 }, linewise: false };
    let start: Pos = { row: m.open.row, col: m.open.col + 1 };
    if (start.col >= lines[start.row].length && start.row < m.close.row) start = { row: start.row + 1, col: 0 };
    let end: Pos = m.close;
    if (/^[ \t]*$/.test(lines[m.close.row].slice(0, m.close.col)) && m.close.row > start.row) end = { row: m.close.row, col: 0 };
    return { start, end, linewise: false };
}

/** ip ap: whole lines. A line with only blanks counts as blank here (but not for the { and } motions). */
export function paragraphObject(lines: string[], from: Pos, count: number, around: boolean): Region | null {
    const blank = (r: number) => /^[ \t]*$/.test(lines[r]);
    const n = lines.length;
    let r = from.row;
    let s = r;
    while (s > 0 && blank(s - 1) === blank(r)) s--;
    let e = r;
    const extend = (from0: number): number => {
        let x = from0;
        while (x + 1 < n && blank(x + 1) === blank(from0)) x++;
        return x;
    };
    e = extend(r);
    if (!around) {
        for (let i = 1; i < count; i++) {
            if (e + 1 >= n) return null;
            e = extend(e + 1);
        }
    } else {
        const onBlank = blank(r);
        let units = count;
        // first unit
        if (e + 1 >= n && onBlank) return null;
        if (e + 1 < n) e = extend(e + 1);
        else if (!onBlank) {
            // paragraph at the end of the buffer: take the blank lines before it
            if (s > 0 && blank(s - 1)) {
                s--;
                while (s > 0 && blank(s - 1)) s--;
            }
        }
        units--;
        while (units > 0) {
            if (e + 1 >= n) return null;
            e = extend(e + 1);
            if (e + 1 < n) e = extend(e + 1);
            units--;
        }
    }
    r = s;
    return { start: { row: s, col: 0 }, end: { row: e, col: 0 }, linewise: true };
}

// ---------- paragraphs for { and } ----------
/** `}` and `{`: the line reached. Boundaries are completely empty lines. */
export function paragraphMove(lines: string[], row: number, count: number, forward: boolean): { row: number; atEnd: boolean } | null {
    let curr = row;
    const dir = forward ? 1 : -1;
    let n = count;
    while (n-- > 0) {
        let didSkip = false;
        for (let first = true; ; first = false) {
            if (lines[curr].length > 0) didSkip = true;
            if (!first && didSkip && lines[curr].length === 0) break;
            curr += dir;
            if (curr < 0 || curr >= lines.length) {
                if (n > 0) return null;
                curr -= dir;
                break;
            }
        }
    }
    return { row: curr, atEnd: forward && curr === lines.length - 1 };
}

// ---------- Vim patterns ----------
export type CompiledPattern = { re: RegExp; source: string };

/** Translate a Vim pattern (magic mode, a useful subset) into a JavaScript RegExp. Null when it cannot be used. */
export function vimRegex(pat: string, flags = "g"): RegExp | null {
    let out = "";
    let ic = false;
    let i = 0;
    const n = pat.length;
    const atStart = () => out === "" || out.endsWith("(") || out.endsWith("|") || out.endsWith("(?:");
    while (i < n) {
        const c = pat[i];
        if (c === "\\") {
            const d = pat[i + 1];
            i += 2;
            if (d === undefined) {
                out += "\\\\";
                break;
            }
            switch (d) {
                case "(":
                    out += "(";
                    break;
                case ")":
                    out += ")";
                    break;
                case "|":
                    out += "|";
                    break;
                case "+":
                    out += "+";
                    break;
                case "?":
                case "=":
                    out += "?";
                    break;
                case "<":
                    out += "\\b(?=\\w)";
                    break;
                case ">":
                    out += "\\b(?<=\\w)";
                    break;
                case "{": {
                    const end = pat.indexOf("}", i);
                    if (end < 0) return null;
                    let body = pat.slice(i, end);
                    if (body.endsWith("\\")) body = body.slice(0, -1);
                    i = end + 1;
                    if (body.startsWith("-")) {
                        const rest = body.slice(1);
                        out += rest === "" ? "*?" : `{${rest}}?`;
                    } else out += body === "" ? "*" : `{${body}}`;
                    break;
                }
                case "%":
                    if (pat[i] === "(") {
                        out += "(?:";
                        i++;
                    } else return null;
                    break;
                case "c":
                    ic = true;
                    break;
                case "C":
                    ic = false;
                    break;
                case "a":
                    out += "[A-Za-z]";
                    break;
                case "l":
                    out += "[a-z]";
                    break;
                case "u":
                    out += "[A-Z]";
                    break;
                case "h":
                    out += "[A-Za-z_]";
                    break;
                case "x":
                    out += "[0-9A-Fa-f]";
                    break;
                case "s":
                case "S":
                case "d":
                case "D":
                case "w":
                case "W":
                case "n":
                case "t":
                case "r":
                    out += `\\${d}`;
                    break;
                case "1":
                case "2":
                case "3":
                case "4":
                case "5":
                case "6":
                case "7":
                case "8":
                case "9":
                    out += `\\${d}`;
                    break;
                case "z":
                    return null;
                default:
                    out += /[A-Za-z0-9]/.test(d) ? d : `\\${d}`;
            }
            continue;
        }
        i++;
        switch (c) {
            case "(":
            case ")":
            case "|":
            case "+":
            case "?":
            case "{":
            case "}":
                out += `\\${c}`;
                break;
            case "*":
                out += atStart() || out.endsWith("^") ? "\\*" : "*";
                break;
            case "^":
                out += atStart() ? "^" : "\\^";
                break;
            case "$":
                out += i >= n || pat.startsWith("\\|", i) || pat.startsWith("\\)", i) ? "$" : "\\$";
                break;
            case ".":
                out += ".";
                break;
            case "[": {
                let j = i;
                if (pat[j] === "^") j++;
                if (pat[j] === "]") j++;
                while (j < n && pat[j] !== "]") j += pat[j] === "\\" ? 2 : 1;
                if (j >= n) {
                    out += "\\[";
                    break;
                }
                let body = pat.slice(i, j);
                body = body.replace(/\\(?![\\\]^\-nt])/g, "\\\\");
                out += `[${body}]`;
                i = j + 1;
                break;
            }
            default:
                out += /[\\/\]]/.test(c) ? `\\${c}` : c;
        }
    }
    try {
        return new RegExp(out, flags + (ic && !flags.includes("i") ? "i" : ""));
    } catch {
        return null;
    }
}

/** All the matches of `re` in `line` as [start, end, execArray], without overlap, zero-width matches included. */
export function matchesIn(line: string, re: RegExp): { s: number; e: number; m: RegExpExecArray }[] {
    const r = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    const out: { s: number; e: number; m: RegExpExecArray }[] = [];
    let m: RegExpExecArray | null;
    while ((m = r.exec(line))) {
        out.push({ s: m.index, e: m.index + m[0].length, m });
        if (m[0].length === 0) r.lastIndex++;
        if (r.lastIndex > line.length) break;
    }
    return out;
}

/** Expand the `string` part of :s: & \& \0..\9 \r \t \\ \/ and \u \U \l \L \e \E. */
export function expandReplacement(repl: string, m: RegExpExecArray): string {
    let out = "";
    let mode: "" | "U" | "L" = "";
    let once: "" | "u" | "l" = "";
    const add = (s: string) => {
        for (const ch of s) {
            let x = ch;
            if (once) {
                x = once === "u" ? x.toUpperCase() : x.toLowerCase();
                once = "";
            } else if (mode) x = mode === "U" ? x.toUpperCase() : x.toLowerCase();
            out += x;
        }
    };
    for (let i = 0; i < repl.length; i++) {
        const c = repl[i];
        if (c === "&") add(m[0]);
        else if (c === "\\") {
            const d = repl[++i];
            if (d === undefined) add("\\");
            else if (d >= "0" && d <= "9") add(m[Number(d)] ?? "");
            else if (d === "r") out += "\n";
            else if (d === "t") add("\t");
            else if (d === "u" || d === "l") once = d;
            else if (d === "U" || d === "L") mode = d;
            else if (d === "e" || d === "E") {
                mode = "";
                once = "";
            } else add(d);
        } else add(c);
    }
    return out;
}
