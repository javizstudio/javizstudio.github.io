// Pure text helpers for the Emacs Dojo: lines, columns, words, sentences, filling, case, searching and rectangles.
// Positions are 0-based offsets into a string. Emacs positions start at 1, so "position 1" in the manual is offset 0 here.

export const isWordCh = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

export function lineStart(t: string, p: number): number {
    return p <= 0 ? 0 : t.lastIndexOf("\n", p - 1) + 1;
}
export function lineEnd(t: string, p: number): number {
    const i = t.indexOf("\n", p);
    return i < 0 ? t.length : i;
}
/** 1-based line number of position p. */
export function lineOf(t: string, p: number): number {
    let n = 1;
    for (let i = 0; i < p && i < t.length; i++) if (t[i] === "\n") n++;
    return n;
}
export const colOf = (t: string, p: number) => p - lineStart(t, p);
export const lineCount = (t: string) => t.split("\n").length;
/** Start of 1-based line n. Past the last line gives the end of the buffer. */
export function posOfLine(t: string, n: number): number {
    if (n <= 1) return 0;
    let p = 0;
    for (let l = 1; l < n; l++) {
        const i = t.indexOf("\n", p);
        if (i < 0) return t.length;
        p = i + 1;
    }
    return p;
}
/** What forward-line N does: move to the start of the line N lines down (or up when negative). Stops at the buffer ends. */
export function forwardLine(t: string, p: number, n: number): number {
    if (n <= 0) {
        let q = lineStart(t, p);
        for (let i = 0; i < -n && q > 0; i++) q = lineStart(t, q - 1);
        return q;
    }
    let q = p;
    for (let i = 0; i < n; i++) {
        const e = t.indexOf("\n", q);
        if (e < 0) return t.length;
        q = e + 1;
    }
    return q;
}

// ---------- words ----------
/** Where M-f N would leave point. Skips non-word characters, then a word. Stops quietly at the end of the buffer. */
export function forwardWord(t: string, p: number, n = 1): number {
    if (n < 0) return backwardWord(t, p, -n);
    for (let i = 0; i < n; i++) {
        while (p < t.length && !isWordCh(t[p])) p++;
        while (p < t.length && isWordCh(t[p])) p++;
    }
    return p;
}
export function backwardWord(t: string, p: number, n = 1): number {
    if (n < 0) return forwardWord(t, p, -n);
    for (let i = 0; i < n; i++) {
        while (p > 0 && !isWordCh(t[p - 1])) p--;
        while (p > 0 && isWordCh(t[p - 1])) p--;
    }
    return p;
}

// ---------- sentences and paragraphs ----------
/** Ranges of paragraphs: runs of lines that are not blank. [start, end) where end is the end of the last line (no newline). */
export function paragraphs(t: string): [number, number][] {
    const out: [number, number][] = [];
    let p = 0;
    let start = -1;
    let end = 0;
    for (;;) {
        const e = lineEnd(t, p);
        const blank = /^[ \t]*$/.test(t.slice(p, e));
        if (!blank) {
            if (start < 0) start = p;
            end = e;
        } else if (start >= 0) {
            out.push([start, end]);
            start = -1;
        }
        if (e >= t.length) break;
        p = e + 1;
    }
    if (start >= 0) out.push([start, end]);
    return out;
}

/** Sentence starts and ends the way Emacs sees them by default: a . ? or ! (then any ) ] ' ") followed by the end of a line or two spaces. */
export function sentenceBounds(t: string): { starts: number[]; ends: number[] } {
    const starts: number[] = [];
    const ends: number[] = [];
    for (const [ps, pe] of paragraphs(t)) {
        const body = t.slice(ps, pe);
        const re = /[.?!][)\]'"]*(?=\n|  |$)/g;
        let at = ps;
        const cut: number[] = [];
        for (let m = re.exec(body); m; m = re.exec(body)) cut.push(ps + m.index + m[0].length);
        const lastNonWs = ps + body.replace(/\s+$/, "").length;
        if (!cut.includes(lastNonWs)) cut.push(lastNonWs);
        for (const e of cut) {
            while (at < e && /\s/.test(t[at])) at++;
            if (at < e) starts.push(at);
            ends.push(e);
            at = e;
        }
    }
    return { starts, ends };
}
export function forwardSentence(t: string, p: number, n = 1): number {
    if (n < 0) return backwardSentence(t, p, -n);
    const { ends } = sentenceBounds(t);
    for (let i = 0; i < n; i++) {
        const e = ends.find((x) => x > p);
        p = e === undefined ? (ends.length ? ends[ends.length - 1] : t.length) : e;
    }
    return p;
}
export function backwardSentence(t: string, p: number, n = 1): number {
    if (n < 0) return forwardSentence(t, p, -n);
    const { starts } = sentenceBounds(t);
    for (let i = 0; i < n; i++) {
        const s = [...starts].reverse().find((x) => x < p);
        p = s === undefined ? 0 : s;
    }
    return p;
}

/**
 * M-q on the paragraph around p. Joins the lines and breaks them again at fillColumn.
 * Two spaces after a sentence stay as two spaces (the Emacs default), other runs of spaces become one. Leading indentation is dropped.
 * Point stays after the same number of non-space characters.
 */
export function fillParagraph(t: string, p: number, fillColumn: number): { text: string; point: number } | null {
    let range = paragraphs(t).find(([s, e]) => p >= s && p <= e);
    if (!range) range = paragraphs(t).find(([s]) => s >= p);
    if (!range) return null;
    const [s, e] = range;
    const body = t.slice(s, e);
    const tokens: { w: string; gap: string }[] = [];
    const re = /(\S+)(\s*)/g;
    for (let m = re.exec(body); m; m = re.exec(body)) tokens.push({ w: m[1], gap: m[2] });
    let out = "";
    let col = 0;
    tokens.forEach((tok, i) => {
        const prev = tokens[i - 1];
        if (i === 0) {
            out += tok.w;
            col = tok.w.length;
            return;
        }
        const sep = /[.?!][)\]'"]*$/.test(prev.w) && /^ {2,}$/.test(prev.gap) ? "  " : " ";
        if (col + sep.length + tok.w.length > fillColumn) {
            out += "\n" + tok.w;
            col = tok.w.length;
        } else {
            out += sep + tok.w;
            col += sep.length + tok.w.length;
        }
    });
    const before = t.slice(s, Math.min(Math.max(p, s), e)).replace(/\s/g, "").length;
    let point = 0;
    let seen = 0;
    while (point < out.length && seen < before) {
        if (!/\s/.test(out[point])) seen++;
        point++;
    }
    // point was in the white space before a word: land on that word
    if (p > s && /\s/.test(t[p - 1])) while (point < out.length && /\s/.test(out[point])) point++;
    return { text: t.slice(0, s) + out + t.slice(e), point: s + point };
}

// ---------- case ----------
/** Change the case of t[a, b). mode "capitalize" upcases a letter only when the character before it is not a word character. */
export function changeCase(t: string, a: number, b: number, mode: "up" | "down" | "capitalize"): string {
    let mid = "";
    for (let i = a; i < b; i++) {
        const c = t[i];
        if (mode === "up") mid += c.toUpperCase();
        else if (mode === "down") mid += c.toLowerCase();
        else mid += isWordCh(c) && !isWordCh(t[i - 1]) ? c.toUpperCase() : c.toLowerCase();
    }
    return t.slice(0, a) + mid + t.slice(b);
}

/** case-replace: keep the case style of the matched text when replacing (foo -> bar, Foo -> Bar, FOO -> BAR). */
export function matchCase(matched: string, replacement: string): string {
    const letters = [...matched].filter((c) => c.toLowerCase() !== c.toUpperCase());
    if (!letters.length) return replacement;
    if (letters.length > 1 && letters.every((c) => c === c.toUpperCase())) return replacement.toUpperCase();
    let initialsUpper = true;
    let othersLower = true;
    for (let i = 0; i < matched.length; i++) {
        const c = matched[i];
        if (c.toLowerCase() === c.toUpperCase()) continue;
        if (!isWordCh(matched[i - 1])) {
            if (c !== c.toUpperCase()) initialsUpper = false;
        } else if (c !== c.toLowerCase()) othersLower = false;
    }
    if (initialsUpper && othersLower) return [...replacement].map((c, i) => (isWordCh(c) && !isWordCh(replacement[i - 1]) ? c.toUpperCase() : c)).join("");
    return replacement;
}

// ---------- searching ----------
/** Emacs ignores case when the search text has no capital letters. */
export const foldFor = (needle: string) => needle === needle.toLowerCase();
export function findForward(t: string, from: number, needle: string, fold = foldFor(needle)): number {
    if (!needle) return -1;
    return fold ? t.toLowerCase().indexOf(needle.toLowerCase(), from) : t.indexOf(needle, from);
}
/** The last match that ends at or before limit. Returns its start, or -1. */
export function findBackward(t: string, limit: number, needle: string, fold = foldFor(needle)): number {
    if (!needle) return -1;
    const h = fold ? t.toLowerCase() : t;
    const n = fold ? needle.toLowerCase() : needle;
    return limit - n.length < 0 ? -1 : h.lastIndexOf(n, limit - n.length);
}

// ---------- rectangles ----------
export type Rect = { l1: number; l2: number; c1: number; c2: number };
/** The rectangle with corners at positions a and b: lines are 0-based, columns c1 <= c2. */
export function rectBetween(t: string, a: number, b: number): Rect {
    const la = lineOf(t, a) - 1;
    const lb = lineOf(t, b) - 1;
    const ca = colOf(t, a);
    const cb = colOf(t, b);
    return { l1: Math.min(la, lb), l2: Math.max(la, lb), c1: Math.min(ca, cb), c2: Math.max(ca, cb) };
}
/** The text of each line of the rectangle, padded with spaces to the full width (a short line gives spaces). */
export function rectExtract(t: string, r: Rect): string[] {
    const lines = t.split("\n");
    const out: string[] = [];
    for (let l = r.l1; l <= r.l2; l++) {
        const line = lines[l] ?? "";
        out.push(line.slice(r.c1, r.c2).padEnd(r.c2 - r.c1, " "));
    }
    return out;
}
function mapLines(t: string, r: Rect, f: (line: string) => string): string {
    const lines = t.split("\n");
    for (let l = r.l1; l <= r.l2 && l < lines.length; l++) lines[l] = f(lines[l]);
    return lines.join("\n");
}
export const rectDelete = (t: string, r: Rect) => mapLines(t, r, (s) => (s.length <= r.c1 ? s : s.slice(0, r.c1) + s.slice(r.c2)));
/** C-x r c: replace the rectangle with spaces. Text past the end of a short line is not created. */
export const rectClear = (t: string, r: Rect) => mapLines(t, r, (s) => (s.length <= r.c1 ? s : s.slice(0, r.c1) + " ".repeat(Math.min(s.length, r.c2) - r.c1) + s.slice(r.c2)));
/** C-x r o: insert blank space as wide as the rectangle, pushing the text to the right. Short lines are left alone. */
export const rectOpen = (t: string, r: Rect) => mapLines(t, r, (s) => (s.length <= r.c1 ? s : s.slice(0, r.c1) + " ".repeat(r.c2 - r.c1) + s.slice(r.c1)));
/** C-x r t: replace the rectangle with str on every line. A short line is padded with spaces up to the left column first. */
export const rectString = (t: string, r: Rect, str: string) => mapLines(t, r, (s) => s.padEnd(r.c1, " ").slice(0, r.c1) + str + s.slice(r.c2));
/** C-x r y: put rows with the upper left corner at position p. Short lines are padded, and new lines are added at the end of the buffer. */
export function rectInsert(t: string, p: number, rows: string[]): { text: string; point: number } {
    const col = colOf(t, p);
    let line = lineOf(t, p) - 1;
    const lines = t.split("\n");
    let point = 0;
    rows.forEach((row, i) => {
        if (i > 0) {
            line++;
            if (line >= lines.length) lines.push("");
        }
        const cur = lines[line].padEnd(col, " ");
        lines[line] = cur.slice(0, col) + row + cur.slice(col);
        point = lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0) + col + row.length;
    });
    return { text: lines.join("\n"), point };
}
