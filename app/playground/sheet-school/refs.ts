// Cell addresses and ranges: A1 style, 0-based columns and rows inside the code.

export const MAXC = 26;
export const MAXR = 200;

export type Rect = { c1: number; r1: number; c2: number; r2: number };

export function colName(c: number): string {
    let s = "";
    let n = c + 1;
    while (n > 0) {
        const m = (n - 1) % 26;
        s = String.fromCharCode(65 + m) + s;
        n = Math.floor((n - 1) / 26);
    }
    return s;
}

export function colIndex(s: string): number {
    let n = 0;
    for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
    return n - 1;
}

export const addr = (c: number, r: number) => colName(c) + (r + 1);

export type RefParts = { c: number; r: number; cAbs: boolean; rAbs: boolean };

/** Parses "A1", "$A$1", "B$2". Does not check the sheet size. */
export function parseRef(s: string): RefParts | null {
    const m = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,6})$/.exec(s);
    if (!m) return null;
    const r = parseInt(m[4], 10) - 1;
    if (r < 0) return null;
    return { c: colIndex(m[2]), r, cAbs: m[1] === "$", rAbs: m[3] === "$" };
}

export function parseAddr(s: string): { c: number; r: number } | null {
    const p = parseRef(s.trim());
    return p ? { c: p.c, r: p.r } : null;
}

export const inBounds = (c: number, r: number) => c >= 0 && r >= 0 && c < MAXC && r < MAXR;

export function normRect(c1: number, r1: number, c2: number, r2: number): Rect {
    return { c1: Math.min(c1, c2), r1: Math.min(r1, r2), c2: Math.max(c1, c2), r2: Math.max(r1, r2) };
}

/** "A1:B3" or "A1" */
export function parseRange(s: string): Rect | null {
    const parts = s.trim().replace(/\$/g, "").split(":");
    if (parts.length > 2) return null;
    const a = parseAddr(parts[0]);
    const b = parts.length === 2 ? parseAddr(parts[1]) : a;
    if (!a || !b) return null;
    return normRect(a.c, a.r, b.c, b.r);
}

export const rectStr = (g: Rect) => (g.c1 === g.c2 && g.r1 === g.r2 ? addr(g.c1, g.r1) : `${addr(g.c1, g.r1)}:${addr(g.c2, g.r2)}`);
export const inRect = (g: Rect, c: number, r: number) => c >= g.c1 && c <= g.c2 && r >= g.r1 && r <= g.r2;
export const rectRows = (g: Rect) => g.r2 - g.r1 + 1;
export const rectCols = (g: Rect) => g.c2 - g.c1 + 1;

export function* cellsOf(g: Rect): Generator<{ c: number; r: number }> {
    for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) yield { c, r };
}

/** F4 while editing: the last cell reference in the text goes A1 -> $A$1 -> A$1 -> $A1 -> A1 */
export function cycleRef(text: string): string {
    const re = /\$?[A-Za-z]{1,3}\$?\d+/g;
    let last: RegExpExecArray | null = null;
    // skip text inside quotes
    const inQuote: boolean[] = [];
    let q = false;
    for (let i = 0; i < text.length; i++) {
        if (text[i] === '"') q = !q;
        inQuote[i] = q;
    }
    for (let m = re.exec(text); m; m = re.exec(text)) if (!inQuote[m.index] && !/[A-Za-z]/.test(text[m.index - 1] ?? "")) last = m;
    if (!last) return text;
    const p = parseRef(last[0]);
    if (!p) return text;
    const next = !p.cAbs && !p.rAbs ? [true, true] : p.cAbs && p.rAbs ? [false, true] : !p.cAbs && p.rAbs ? [true, false] : [false, false];
    const s = (next[0] ? "$" : "") + colName(p.c) + (next[1] ? "$" : "") + (p.r + 1);
    return text.slice(0, last.index) + s + text.slice(last.index + last[0].length);
}
