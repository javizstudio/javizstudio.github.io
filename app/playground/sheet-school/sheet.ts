// The spreadsheet itself: cells, formulas, recalculation in dependency order, circular references, spills,
// fill, copy and paste, sorting.

import { evaluate } from "./eval";
import { serialToYmd, showNumber, sameFmt, ymdToSerial, type NumFmt } from "./format";
import { parseFormula, refsOf, shiftFormula, SyntaxErr, type Node } from "./parser";
import { addr, cellsOf, colName, inBounds, inRect, MAXC, MAXR, normRect, parseAddr, type Rect } from "./refs";
import { cmpVals, E, isMat, strToNum, XErr, type Val } from "./value";

type Cell = { raw: string; ast?: Node; val?: Val; deps?: Rect[] };

/** Fixed "today" for tests and for the lessons: 15 June 2024 */
export const FIXED_TODAY = 45458;

export type Buffer = { raws: (string | undefined)[][]; fmts: (NumFmt | undefined)[][]; c: number; r: number };

/** Turns what you typed into a value. "12%" is 0.12 shown as a percent, "2024-03-05" is a date. */
export function parseTyped(raw: string): { val: Val; fmt?: NumFmt } {
    if (raw.startsWith("'")) return { val: raw.slice(1) };
    const t = raw.trim();
    if (t === "") return { val: raw };
    const n = strToNum(t);
    if (!Number.isNaN(n)) {
        if (t.endsWith("%")) return { val: n, fmt: { kind: "percent", dp: (t.split(".")[1] ?? "").replace("%", "").length } };
        return { val: n };
    }
    if (/^true$/i.test(t)) return { val: true };
    if (/^false$/i.test(t)) return { val: false };
    const cur = /^(-?)\$([\d,]+(?:\.\d+)?)$/.exec(t);
    if (cur && !/,,/.test(cur[2])) return { val: Number(cur[1] + cur[2].replace(/,/g, "")), fmt: { kind: "currency", dp: (cur[2].split(".")[1] ?? "").length || 2 } };
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
    if (m) return dateVal(+m[1], +m[2], +m[3]) ?? { val: raw };
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
    if (m) return dateVal(+m[3], +m[1], +m[2]) ?? { val: raw };
    return { val: raw };
}

function dateVal(y: number, m: number, d: number): { val: Val; fmt: NumFmt } | null {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const s = ymdToSerial(y, m, d);
    const back = serialToYmd(s);
    if (back.m !== m || back.d !== d) return null;
    return { val: s, fmt: { kind: "date" } };
}

export class Sheet {
    cells = new Map<string, Cell>();
    fmts = new Map<string, NumFmt>();
    today = FIXED_TODAY;
    /** formula cells that are part of a circular reference */
    circular = new Set<string>();
    private values = new Map<string, Val>();
    private spill = new Map<string, { anchor: string; v: Val }>();
    /** spilled ranges by anchor address */
    spills = new Map<string, Rect>();

    clone(): Sheet {
        const s = new Sheet();
        s.today = this.today;
        for (const [a, c] of this.cells) s.cells.set(a, { raw: c.raw, ast: c.ast, val: c.val, deps: c.deps });
        for (const [a, f] of this.fmts) s.fmts.set(a, { ...f });
        s.recalc();
        return s;
    }

    /** Types something into a cell. Returns a message if the formula has a typo (and then nothing changes). */
    set(a: string, raw: string, recalc = true): string | null {
        const p = parseAddr(a);
        if (!p || !inBounds(p.c, p.r)) return "That cell is outside the sheet.";
        const key = addr(p.c, p.r);
        if (raw === "") {
            this.cells.delete(key);
        } else if (raw.startsWith("=") && raw.length > 1 && !raw.startsWith("'")) {
            let ast: Node;
            try {
                ast = parseFormula(raw);
            } catch (e) {
                if (e instanceof SyntaxErr) return e.message;
                throw e;
            }
            this.cells.set(key, { raw, ast, deps: refsOf(ast) });
        } else {
            const t = parseTyped(raw);
            this.cells.set(key, { raw, val: t.val });
            if (t.fmt && !this.fmts.has(key)) this.fmts.set(key, t.fmt);
        }
        if (recalc) this.recalc();
        return null;
    }

    /** Sets many cells at once and recalculates once. Returns the first typo, if any. */
    setMany(entries: Record<string, string>): string | null {
        let err: string | null = null;
        for (const [a, raw] of Object.entries(entries)) err = this.set(a, raw, false) ?? err;
        this.recalc();
        return err;
    }

    clear(a: string) {
        this.cells.delete(a);
        this.recalc();
    }

    setFormat(a: string, f: NumFmt | undefined) {
        if (!f || f.kind === "general") this.fmts.delete(a);
        else this.fmts.set(a, f);
    }

    raw = (a: string) => this.cells.get(a)?.raw ?? "";
    isFormula = (a: string) => !!this.cells.get(a)?.ast;
    fmt = (a: string) => this.fmts.get(a);
    hasContent = (a: string) => this.cells.has(a);

    /** The computed value of a cell (spilled cells included) */
    value(a: string): Val {
        return this.readKey(a);
    }

    private readKey(a: string): Val {
        const c = this.cells.get(a);
        if (c) return c.ast ? (this.values.get(a) ?? null) : (c.val ?? null);
        return this.spill.get(a)?.v ?? null;
    }

    /** What the cell shows on screen */
    text(a: string): string {
        const v = this.value(a);
        if (v === null) return "";
        if (v instanceof XErr) return v.code;
        if (typeof v === "number") return showNumber(v, this.fmts.get(a));
        if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
        return v;
    }

    /** Where the spill that covers this cell started, if any */
    spillAnchor(a: string): string | null {
        return this.spill.get(a)?.anchor ?? null;
    }

    /** Bottom-right of the used part of the sheet */
    used(): { cols: number; rows: number } {
        let cols = 0;
        let rows = 0;
        for (const a of [...this.cells.keys(), ...this.spill.keys()]) {
            const p = parseAddr(a)!;
            cols = Math.max(cols, p.c + 1);
            rows = Math.max(rows, p.r + 1);
        }
        return { cols, rows };
    }

    // ---------- recalculation ----------

    recalc() {
        this.circular = new Set();
        const formulas = [...this.cells.entries()].filter(([, c]) => c.ast).map(([a]) => a);
        const pos = new Map(formulas.map((a) => [a, parseAddr(a)!]));
        const deps = new Map<string, string[]>();
        for (const a of formulas) {
            const out = new Set<string>();
            for (const g of this.cells.get(a)!.deps ?? []) for (const b of formulas) if (inRect(g, pos.get(b)!.c, pos.get(b)!.r)) out.add(b);
            deps.set(a, [...out]);
        }
        const order = tarjan(formulas, deps);
        let before = "";
        for (let pass = 0; pass < 6; pass++) {
            const prev = this.spill;
            this.spill = new Map();
            this.spills = new Map();
            const stale = (a: string) => this.spill.get(a) ?? prev.get(a);
            this.readFn = (a) => {
                const c = this.cells.get(a);
                if (c) return c.ast ? (this.values.get(a) ?? null) : (c.val ?? null);
                return stale(a)?.v ?? null;
            };
            this.values = new Map();
            for (const group of order) {
                const cyc = group.length > 1 || deps.get(group[0])!.includes(group[0]);
                if (cyc) {
                    for (const a of group) {
                        this.values.set(a, E.ref);
                        this.circular.add(a);
                    }
                    continue;
                }
                this.evalCell(group[0]);
            }
            const sig = [...this.spill.entries()].map(([k, v]) => k + "=" + String(v.v instanceof XErr ? v.v.code : v.v)).sort().join("|");
            if (sig === before) break;
            before = sig;
        }
    }

    private readFn: (a: string) => Val = (a) => this.readKey(a);

    private evalCell(a: string) {
        const cell = this.cells.get(a)!;
        const ctx = { today: this.today, cell: (c: number, r: number) => (inBounds(c, r) ? this.readFn(addr(c, r)) : null) };
        let res: Val;
        try {
            const out = evaluate(cell.ast!, ctx);
            if (isMat(out)) {
                const h = out.mat.length;
                const w = out.mat[0].length;
                const p = parseAddr(a)!;
                if (h === 1 && w === 1) res = out.mat[0][0];
                else {
                    const blocked = p.c + w > MAXC || p.r + h > MAXR || [...cellsOf({ c1: p.c, r1: p.r, c2: p.c + w - 1, r2: p.r + h - 1 })].some(({ c, r }) => (c !== p.c || r !== p.r) && (this.cells.has(addr(c, r)) || this.spill.has(addr(c, r))));
                    if (blocked) res = E.spill;
                    else {
                        res = out.mat[0][0];
                        for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) if (i || j) this.spill.set(addr(p.c + j, p.r + i), { anchor: a, v: out.mat[i][j] });
                        this.spills.set(a, { c1: p.c, r1: p.r, c2: p.c + w - 1, r2: p.r + h - 1 });
                    }
                }
            } else res = out;
        } catch (e) {
            if (e instanceof XErr) res = e;
            else res = E.value;
        }
        this.values.set(a, res === null ? 0 : res);
    }

    // ---------- fill, copy, paste ----------

    copyRect(g: Rect): Buffer {
        const raws: (string | undefined)[][] = [];
        const fmts: (NumFmt | undefined)[][] = [];
        for (let r = g.r1; r <= g.r2; r++) {
            const rr: (string | undefined)[] = [];
            const ff: (NumFmt | undefined)[] = [];
            for (let c = g.c1; c <= g.c2; c++) {
                const a = addr(c, r);
                rr.push(this.cells.get(a)?.raw);
                ff.push(this.fmts.get(a));
            }
            raws.push(rr);
            fmts.push(ff);
        }
        return { raws, fmts, c: g.c1, r: g.r1 };
    }

    /** Paste a copied block with its top-left corner at (c, r). Relative references move with the block. */
    paste(b: Buffer, c: number, r: number) {
        b.raws.forEach((row, i) =>
            row.forEach((raw, j) => {
                const cc = c + j;
                const rr = r + i;
                if (!inBounds(cc, rr)) return;
                const a = addr(cc, rr);
                if (raw === undefined) this.cells.delete(a);
                else this.set(a, shiftFormula(raw, cc - (b.c + j), rr - (b.r + i)), false);
                this.setFormat(a, b.fmts[i][j]);
            }),
        );
        this.recalc();
    }

    /**
     * Fill the cells of `dest` from the first cells of `dest` (the "source", given by `src`).
     * Formulas move their relative references. Two or more numbers in a line continue as a series.
     */
    fill(src: Rect, dest: Rect) {
        const down = dest.r2 > src.r2 && dest.c1 === src.c1 && dest.c2 === src.c2;
        const right = dest.c2 > src.c2 && dest.r1 === src.r1 && dest.r2 === src.r2;
        if (!down && !right) return;
        const len = down ? src.r2 - src.r1 + 1 : src.c2 - src.c1 + 1;
        const lines = down ? src.c2 - src.c1 + 1 : src.r2 - src.r1 + 1;
        for (let line = 0; line < lines; line++) {
            const at = (k: number) => (down ? { c: src.c1 + line, r: src.r1 + k } : { c: src.c1 + k, r: src.r1 + line });
            const srcCells = Array.from({ length: len }, (_, k) => at(k));
            const nums = srcCells.map((p) => this.cells.get(addr(p.c, p.r)));
            const series = len >= 2 && nums.every((c) => c && !c.ast && typeof c.val === "number" && !c.raw.startsWith("'"));
            const step = series ? (nums[1]!.val as number) - (nums[0]!.val as number) : 0;
            const last = down ? dest.r2 : dest.c2;
            const first = down ? src.r2 + 1 : src.c2 + 1;
            for (let k = first; k <= last; k++) {
                const target = down ? { c: src.c1 + line, r: k } : { c: k, r: src.r1 + line };
                const idx = k - (down ? src.r1 : src.c1);
                const from = srcCells[idx % len];
                const fromAddr = addr(from.c, from.r);
                const toAddr = addr(target.c, target.r);
                if (series) this.set(toAddr, String(+((nums[0]!.val as number) + step * idx).toPrecision(12)), false);
                else {
                    const raw = this.cells.get(fromAddr)?.raw;
                    if (raw === undefined) this.cells.delete(toAddr);
                    else this.set(toAddr, shiftFormula(raw, target.c - from.c, target.r - from.r), false);
                }
                this.setFormat(toAddr, this.fmts.get(fromAddr));
            }
        }
        this.recalc();
    }

    /** The block of filled cells around a cell, like Ctrl+A inside a table */
    region(c: number, r: number): Rect {
        const filled = (cc: number, rr: number) => inBounds(cc, rr) && this.cells.has(addr(cc, rr));
        let g: Rect = { c1: c, r1: r, c2: c, r2: r };
        for (let grew = true; grew; ) {
            grew = false;
            const ext = { c1: g.c1 - 1, r1: g.r1 - 1, c2: g.c2 + 1, r2: g.r2 + 1 };
            for (const p of cellsOf(normRect(Math.max(0, ext.c1), Math.max(0, ext.r1), ext.c2, ext.r2))) {
                if (!inRect(g, p.c, p.r) && filled(p.c, p.r)) {
                    g = { c1: Math.min(g.c1, p.c), r1: Math.min(g.r1, p.r), c2: Math.max(g.c2, p.c), r2: Math.max(g.r2, p.r) };
                    grew = true;
                }
            }
        }
        return g;
    }

    /** Sorts the rows of `body` (no header) by one column. Blank cells go last. Relative references in each row follow the row. */
    sortRows(body: Rect, col: number, ascending: boolean) {
        const rows = [];
        for (let r = body.r1; r <= body.r2; r++) {
            const key = this.value(addr(col, r));
            rows.push({ r, key, buf: this.copyRect({ c1: body.c1, r1: r, c2: body.c2, r2: r }) });
        }
        const sorted = rows
            .map((x, i) => ({ x, i }))
            .sort((p, q) => {
                const a = p.x.key;
                const b = q.x.key;
                const ab = a === null || a === "";
                const bb = b === null || b === "";
                if (ab || bb) return ab === bb ? p.i - q.i : ab ? 1 : -1;
                let c: number;
                try {
                    c = cmpVals(a, b);
                } catch {
                    c = 0;
                }
                return (ascending ? c : -c) || p.i - q.i;
            })
            .map((p) => p.x);
        sorted.forEach((x, i) => this.paste(x.buf, body.c1, body.r1 + i));
    }

    /** All the values of a range as a grid */
    grid(g: Rect): Val[][] {
        const out: Val[][] = [];
        for (let r = g.r1; r <= g.r2; r++) {
            const row: Val[] = [];
            for (let c = g.c1; c <= g.c2; c++) row.push(this.value(addr(c, r)));
            out.push(row);
        }
        return out;
    }

    sameFormat(a: string, f: NumFmt | undefined) {
        return sameFmt(this.fmts.get(a), f);
    }

    headerOf(c: number, r: number): string {
        const v = this.value(addr(c, r));
        return typeof v === "string" ? v : v === null ? colName(c) : String(v);
    }
}

/** Strongly connected components, dependencies first */
function tarjan(nodes: string[], edges: Map<string, string[]>): string[][] {
    const index = new Map<string, number>();
    const low = new Map<string, number>();
    const on = new Set<string>();
    const stack: string[] = [];
    const out: string[][] = [];
    let i = 0;
    const visit = (v: string) => {
        index.set(v, i);
        low.set(v, i);
        i++;
        stack.push(v);
        on.add(v);
        for (const w of edges.get(v) ?? []) {
            if (!index.has(w)) {
                visit(w);
                low.set(v, Math.min(low.get(v)!, low.get(w)!));
            } else if (on.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
        }
        if (low.get(v) === index.get(v)) {
            const comp: string[] = [];
            let w: string;
            do {
                w = stack.pop()!;
                on.delete(w);
                comp.push(w);
            } while (w !== v);
            out.push(comp);
        }
    };
    for (const v of nodes) if (!index.has(v)) visit(v);
    return out;
}
