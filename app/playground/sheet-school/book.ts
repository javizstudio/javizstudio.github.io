// Everything around the cells: sort and filter state, conditional formatting, data validation, charts and pivot tables.

import { Sheet } from "./sheet";
import { addr, inBounds, inRect, parseRange, rectStr, type Rect } from "./refs";
import { makeCriteria, numToStr, XErr, type Val } from "./value";
import type { NumFmt } from "./format";

// ---------- filters ----------

/** Show only the rows of `range` (first row is the header) where the column matches the criteria, e.g. "North" or ">100". */
export type Filter = { range: string; col: number; crit: string };

export function hiddenRows(sheet: Sheet, filters: Filter[]): Set<number> {
    const hidden = new Set<number>();
    for (const f of filters) {
        const g = parseRange(f.range);
        if (!g || !f.crit.trim()) continue;
        const test = makeCriteria(f.crit.trim());
        for (let r = g.r1 + 1; r <= g.r2; r++) if (!test(sheet.value(addr(g.c1 + f.col, r)))) hidden.add(r);
    }
    return hidden;
}

// ---------- conditional formatting ----------

export type CfRule =
    | { kind: "gt" | "lt"; range: string; value: number; color: string }
    | { kind: "equals"; range: string; text: string; color: string }
    | { kind: "scale"; range: string; low: string; high: string };

export const CF_COLORS = { red: "#fecaca", yellow: "#fef08a", green: "#bbf7d0", blue: "#bfdbfe" };

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => {
    const x = hex(a);
    const y = hex(b);
    return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
};

/** The background colour a cell gets from the rules, or undefined */
export function cfColor(sheet: Sheet, rules: CfRule[], a: string, c: number, r: number): string | undefined {
    let out: string | undefined;
    for (const rule of rules) {
        const g = parseRange(rule.range);
        if (!g || !inRect(g, c, r)) continue;
        const v = sheet.value(a);
        if (rule.kind === "gt" && typeof v === "number" && v > rule.value) out = rule.color;
        else if (rule.kind === "lt" && typeof v === "number" && v < rule.value) out = rule.color;
        else if (rule.kind === "equals" && typeof v === "string" && v.toLowerCase() === rule.text.toLowerCase()) out = rule.color;
        else if (rule.kind === "scale" && typeof v === "number") {
            const nums: number[] = [];
            for (let rr = g.r1; rr <= g.r2; rr++) for (let cc = g.c1; cc <= g.c2; cc++) {
                const x = sheet.value(addr(cc, rr));
                if (typeof x === "number") nums.push(x);
            }
            const lo = Math.min(...nums);
            const hi = Math.max(...nums);
            out = mix(rule.low, rule.high, hi === lo ? 0.5 : (v - lo) / (hi - lo));
        }
    }
    return out;
}

// ---------- data validation ----------

export type DvRule = { range: string; list: string[] };

export function dvList(rules: DvRule[], c: number, r: number): string[] | null {
    for (const rule of rules) {
        const g = parseRange(rule.range);
        if (g && inRect(g, c, r)) return rule.list;
    }
    return null;
}

/** Is this typed text allowed in the cell? (Blank is always allowed. Matching ignores case, like Excel's list.) */
export function dvAllows(rules: DvRule[], c: number, r: number, raw: string): boolean {
    const list = dvList(rules, c, r);
    return !list || raw === "" || list.some((x) => x.toLowerCase() === raw.toLowerCase());
}

// ---------- charts ----------

export type ChartType = "column" | "line" | "pie";
export type ChartSpec = { type: ChartType; range: string };
export type ChartData = { labels: string[]; series: { name: string; values: number[] }[] };

/** Reads a chart's data from a range: a text header row names the series, a text first column gives the labels. */
export function chartData(sheet: Sheet, g: Rect): ChartData | null {
    const cell = (c: number, r: number): Val => sheet.value(addr(c, r));
    const isText = (v: Val) => typeof v === "string" && v !== "";
    const isLabel = (c: number, r: number) => isText(cell(c, r)) || (typeof cell(c, r) === "number" && sheet.fmt(addr(c, r))?.kind === "date");
    let r1 = g.r1;
    let c1 = g.c1;
    const headerRow = g.c2 > g.c1 && g.r2 > g.r1 && Array.from({ length: g.c2 - g.c1 }, (_, i) => cell(g.c1 + 1 + i, g.r1)).every(isText);
    let hasLabels = g.c2 > g.c1;
    for (let r = headerRow ? g.r1 + 1 : g.r1; r <= g.r2; r++) if (!isLabel(g.c1, r)) hasLabels = false;
    if (headerRow) r1++;
    if (hasLabels && g.c2 > g.c1) c1++;
    const labels: string[] = [];
    for (let r = r1; r <= g.r2; r++) labels.push(hasLabels && g.c2 > g.c1 ? sheet.text(addr(g.c1, r)) : String(r - r1 + 1));
    const series: ChartData["series"] = [];
    for (let c = c1; c <= g.c2; c++) {
        const values: number[] = [];
        for (let r = r1; r <= g.r2; r++) {
            const v = cell(c, r);
            values.push(typeof v === "number" ? v : 0);
        }
        series.push({ name: headerRow ? sheet.text(addr(c, g.r1)) : `Series ${series.length + 1}`, values });
    }
    if (!series.length || !labels.length) return null;
    return { labels, series };
}

// ---------- pivot tables ----------

export type Agg = "sum" | "count" | "average";
export type PivotSpec = { source: string; row: string; col?: string; value: string; agg: Agg };
export type PivotResult = { header: string[]; rows: (string | number)[][]; total: (string | number)[]; error?: string };

/** Builds a pivot table from a source range with a header row. Row and column keys are sorted A to Z (or small to large). */
export function buildPivot(sheet: Sheet, spec: PivotSpec): PivotResult {
    const empty = (error: string): PivotResult => ({ header: [], rows: [], total: [], error });
    const g = parseRange(spec.source);
    if (!g || g.r2 <= g.r1) return empty("Pick a source range with a header row and some data.");
    const names = Array.from({ length: g.c2 - g.c1 + 1 }, (_, i) => sheet.headerOf(g.c1 + i, g.r1));
    const find = (n: string) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase());
    const ri = find(spec.row);
    const ci = spec.col ? find(spec.col) : -1;
    const vi = find(spec.value);
    if (ri < 0) return empty("Choose a field for the rows.");
    if (vi < 0) return empty("Choose a field for the values.");
    if (spec.col && ci < 0) return empty("That column field is not in the source.");
    type Acc = { sum: number; n: number };
    const key = (v: Val) => (v === null ? "(blank)" : v instanceof XErr ? v.code : typeof v === "number" ? numToStr(v) : String(v));
    const rowKeys = new Map<string, Val>();
    const colKeys = new Map<string, Val>();
    const cells = new Map<string, Acc>();
    const rowTot = new Map<string, Acc>();
    const colTot = new Map<string, Acc>();
    const grand: Acc = { sum: 0, n: 0 };
    const add = (m: Map<string, Acc>, k: string, x: number | null) => {
        const a = m.get(k) ?? { sum: 0, n: 0 };
        if (x !== null) a.sum += x;
        a.n += x === null ? 0 : 1;
        m.set(k, a);
    };
    for (let r = g.r1 + 1; r <= g.r2; r++) {
        const rv = sheet.value(addr(g.c1 + ri, r));
        const cv = ci >= 0 ? sheet.value(addr(g.c1 + ci, r)) : null;
        const vv = sheet.value(addr(g.c1 + vi, r));
        const rk = key(rv);
        const ck = ci >= 0 ? key(cv) : "";
        rowKeys.set(rk, rv);
        colKeys.set(ck, cv);
        // COUNT counts filled cells, SUM and AVERAGE use numbers only
        const x = spec.agg === "count" ? (vv === null || vv === "" ? null : 1) : typeof vv === "number" ? vv : null;
        add(cells, rk + "\u0001" + ck, x);
        add(rowTot, rk, x);
        add(colTot, ck, x);
        if (x !== null) {
            grand.sum += x;
            grand.n++;
        }
    }
    const order = (m: Map<string, Val>) =>
        [...m.entries()].sort(([ak, av], [bk, bv]) => (typeof av === "number" && typeof bv === "number" ? av - bv : ak.toLowerCase() < bk.toLowerCase() ? -1 : ak.toLowerCase() > bk.toLowerCase() ? 1 : 0)).map(([k]) => k);
    const rks = order(rowKeys);
    const cks = ci >= 0 ? order(colKeys) : [""];
    const out = (a: Acc | undefined): number | string => {
        if (!a || a.n === 0) return spec.agg === "average" ? "" : 0;
        return spec.agg === "sum" ? a.sum : spec.agg === "count" ? a.n : a.sum / a.n;
    };
    const label = { sum: "Sum of", count: "Count of", average: "Average of" }[spec.agg];
    const header = [ci >= 0 ? `${label} ${names[vi]}` : names[ri], ...(ci >= 0 ? cks : [`${label} ${names[vi]}`]), ...(ci >= 0 ? ["Grand total"] : [])];
    const rows = rks.map((rk) => (ci >= 0 ? [rk, ...cks.map((ck) => out(cells.get(rk + "\u0001" + ck))), out(rowTot.get(rk))] : [rk, out(cells.get(rk + "\u0001"))]));
    const total = ci >= 0 ? ["Grand total", ...cks.map((ck) => out(colTot.get(ck))), out(grand)] : ["Grand total", out(grand)];
    return { header, rows, total };
}

// ---------- the workbook the player works in ----------

export class Book {
    sheet = new Sheet();
    filters: Filter[] = [];
    cf: CfRule[] = [];
    dv: DvRule[] = [];
    chart: ChartSpec | null = null;
    pivot: PivotSpec | null = null;

    clone(): Book {
        const b = new Book();
        b.sheet = this.sheet.clone();
        b.filters = this.filters.map((f) => ({ ...f }));
        b.cf = this.cf.map((r) => ({ ...r }));
        b.dv = this.dv.map((r) => ({ ...r, list: [...r.list] }));
        b.chart = this.chart && { ...this.chart };
        b.pivot = this.pivot && { ...this.pivot };
        return b;
    }

    /** Typing into a cell. Validation rules apply, like in a real spreadsheet. */
    enter(a: string, raw: string): string | null {
        const p = parseRange(a);
        if (p && !dvAllows(this.dv, p.c1, p.r1, raw)) return `That cell only accepts: ${dvList(this.dv, p.c1, p.r1)!.join(", ")}.`;
        return this.sheet.set(a, raw);
    }

    fill(from: string, to: string) {
        const a = parseRange(from);
        const b = parseRange(to);
        if (a && b) this.sheet.fill(a, b);
    }

    format(range: string, f: NumFmt) {
        const g = parseRange(range);
        if (!g) return;
        for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) if (inBounds(c, r)) this.sheet.setFormat(addr(c, r), f);
    }

    /** Sort the table around `at` (first row is the header) by the column of `at`. */
    sort(at: string, ascending: boolean): string | null {
        const p = parseRange(at);
        if (!p) return "Pick a cell in the table first.";
        const g = this.sheet.region(p.c1, p.r1);
        if (g.r2 <= g.r1) return "I need a table with a header row and at least two rows.";
        this.sheet.sortRows({ c1: g.c1, r1: g.r1 + 1, c2: g.c2, r2: g.r2 }, p.c1, ascending);
        return null;
    }

    filter(range: string, col: number, crit: string) {
        this.filters = this.filters.filter((f) => !(f.range === range && f.col === col));
        if (crit.trim()) this.filters.push({ range, col, crit });
    }

    hidden(): Set<number> {
        return hiddenRows(this.sheet, this.filters);
    }

    /** Rows that are shown by the filters, as data row numbers (0-based) inside the filtered range */
    visibleRows(range: string): number[] {
        const g = parseRange(range)!;
        const h = this.hidden();
        const out: number[] = [];
        for (let r = g.r1 + 1; r <= g.r2; r++) if (!h.has(r)) out.push(r);
        return out;
    }

    setChart(type: ChartType, range: string): string | null {
        const g = parseRange(range);
        if (!g || (g.c1 === g.c2 && g.r1 === g.r2)) return "Select a range with some numbers first, like A1:B6.";
        if (!chartData(this.sheet, g)) return "I could not find numbers to draw in that range.";
        this.chart = { type, range: rectStr(g) };
        return null;
    }
}
