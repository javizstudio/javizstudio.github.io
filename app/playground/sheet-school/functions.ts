// The spreadsheet functions.
//
// Checked against Microsoft's function documentation (support.microsoft.com):
//  - VLOOKUP   https://support.microsoft.com/en-us/office/vlookup-function-0bbc8083-26fe-4963-8ab8-93a18ad188a1
//              (range_lookup defaults to TRUE = approximate; needs a sorted first column; smaller than the smallest gives #N/A; col_index too big gives #REF!)
//  - MATCH     https://support.microsoft.com/en-us/office/match-function-e8dffd45-c762-47d6-bf89-533f4a37673a
//              (1 or omitted: largest value <= lookup, ascending list; 0: exact, wildcards allowed; -1: smallest value >= lookup, descending list; no match is #N/A)
//  - SUMIFS    https://support.microsoft.com/en-us/office/sumifs-function-c9e748f5-7ea7-455d-9406-611cebce642b
//              (criteria "=A*" and "<>Bananas", ? and * wildcards, ~ escapes them; sum_range comes FIRST in SUMIFS but THIRD in SUMIF)
//  - PMT       https://support.microsoft.com/en-us/office/pmt-function-0214da64-9a63-4996-bc20-214433fa6441
//              (PMT(8%/12,10,10000) is -1037.03; with type 1 it is -1030.16; PMT(6%/12,18*12,0,50000) is -129.08. Money you pay out is negative.)
//  - ROUND     https://support.microsoft.com/en-us/office/round-function-c018c5d8-40fb-4053-90b1-b3e7f61a213c
//              (ROUND(2.15,1)=2.2, ROUND(-1.475,2)=-1.48, ROUND(21.5,-1)=20: half goes away from zero; ROUNDUP/ROUNDDOWN go away from / toward zero)
//  - TEXT      https://support.microsoft.com/en-us/office/text-function-20d5ac4d-7b94-49fd-bb38-93d29371225c
//  - Dates     https://support.microsoft.com/en-us/office/date-systems-in-excel-e7fe7167-48a9-4b96-bb53-5612a800b487
//              https://learn.microsoft.com/en-us/troubleshoot/microsoft-365-apps/excel/wrongly-assumes-1900-is-leap-year
// Other functions follow the behaviour described on their support.microsoft.com pages; where a corner case is not
// described there, the simple, common behaviour is used.

import { formatCode, serialToYmd, weekdayOf, ymdToSerial } from "./format";
import { cmpVals, E, hasWildcard, isMat, makeCriteria, roundTo, sameVal, strToNum, toBool, toNum, toStr, wildcardRe, XErr, type Arg, type Mat, type Val } from "./value";

export type Ctx = { cell: (c: number, r: number) => Val; today: number };
export type Fn = (a: Arg[], x: Ctx) => Arg;
export type LazyFn = (a: (() => Arg)[], x: Ctx) => Arg;

// ---------- helpers ----------

const matOf = (a: Arg): Val[][] => (isMat(a) ? a.mat : [[a]]);
const mat = (m: Val[][]): Mat => ({ mat: m });
/** a scalar from an argument: a single cell is fine, a bigger range is a #VALUE! */
function one(a: Arg | undefined): Val {
    if (a === undefined) return null;
    if (!isMat(a)) return a;
    if (a.mat.length === 1 && a.mat[0].length === 1) return a.mat[0][0];
    throw E.value;
}
const num = (a: Arg | undefined) => toNum(one(a));
const str = (a: Arg | undefined) => toStr(one(a));
const bool = (a: Arg | undefined) => toBool(one(a));
const given = (a: Arg | undefined) => a !== undefined && !(a === null);
const numOr = (a: Arg | undefined, d: number) => (given(a) ? num(a) : d);
const flat = (a: Arg): Val[] => matOf(a).flat();
const isVec = (m: Val[][]) => m.length === 1 || m[0].length === 1;
const vec = (m: Val[][]): Val[] => m.flat();

/** numbers for SUM, AVERAGE...: in ranges only real numbers count, typed arguments are converted */
function numbers(args: Arg[]): number[] {
    const out: number[] = [];
    for (const a of args) {
        if (isMat(a)) {
            for (const v of a.mat.flat()) {
                if (v instanceof XErr) throw v;
                if (typeof v === "number") out.push(v);
            }
        } else if (a instanceof XErr) throw a;
        else if (a !== null) out.push(toNum(a));
    }
    return out;
}

function same2D(a: Val[][], b: Val[][]) {
    return a.length === b.length && a[0].length === b[0].length;
}

// ---------- criteria functions ----------

function critIndexes(pairs: Arg[]): { n: number; ok: (i: number, j: number) => boolean; rows: number; cols: number } {
    if (pairs.length < 2 || pairs.length % 2) throw E.value;
    const ranges: Val[][][] = [];
    const tests: ((v: Val) => boolean)[] = [];
    for (let i = 0; i < pairs.length; i += 2) {
        const m = matOf(pairs[i]);
        if (ranges.length && !same2D(ranges[0], m)) throw E.value;
        ranges.push(m);
        tests.push(makeCriteria(one(pairs[i + 1])));
    }
    return { n: ranges.length, rows: ranges[0].length, cols: ranges[0][0].length, ok: (i, j) => tests.every((t, k) => t(ranges[k][i][j])) };
}

function sumIfs(sum: Arg, pairs: Arg[]): number[] {
    const s = matOf(sum);
    const c = critIndexes(pairs);
    if (s.length !== c.rows || s[0].length !== c.cols) throw E.value;
    const out: number[] = [];
    for (let i = 0; i < c.rows; i++)
        for (let j = 0; j < c.cols; j++) {
            const v = s[i][j];
            if (c.ok(i, j)) {
                if (v instanceof XErr) throw v;
                if (typeof v === "number") out.push(v);
            }
        }
    return out;
}

/** SUMIF(range, criteria, [sum_range]): sum_range counts from its top-left corner, with the size of range */
function ifSum(a: Arg[]): number[] {
    const r = matOf(a[0]);
    const test = makeCriteria(one(a[1]));
    const s = given(a[2]) ? matOf(a[2]) : r;
    const out: number[] = [];
    for (let i = 0; i < r.length; i++)
        for (let j = 0; j < r[0].length; j++) {
            if (!test(r[i][j])) continue;
            const v = s[i]?.[j] ?? null;
            if (v instanceof XErr) throw v;
            if (typeof v === "number") out.push(v);
        }
    return out;
}

// ---------- lookups ----------

function exactIndex(v: Val, list: Val[], wild: boolean): number {
    if (typeof v === "string" && wild && hasWildcard(v)) {
        const re = wildcardRe(v);
        return list.findIndex((x) => typeof x === "string" && re.test(x));
    }
    return list.findIndex((x) => x !== null && sameVal(x, v) && !(x instanceof XErr));
}

/** Binary search for the largest item <= v in an ascending list (what Excel does for approximate matches). Mixed types are skipped. */
function approxIndex(v: Val, list: Val[]): number {
    let lo = 0;
    let hi = list.length - 1;
    let best = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const x = list[mid];
        let c: number;
        if (x === null) c = 1;
        else if (x instanceof XErr) c = 1;
        else c = cmpVals(x, v);
        if (c <= 0 && x !== null) {
            best = mid;
            lo = mid + 1;
        } else hi = mid - 1;
    }
    if (best >= 0 && typeof list[best] !== typeof v) {
        // a different type is no match: walk back to one of the same type
        for (let k = best; k >= 0; k--) if (typeof list[k] === typeof v && cmpVals(list[k], v) <= 0) return k;
        return -1;
    }
    return best;
}

/** Descending list: the smallest item >= v */
function approxIndexDesc(v: Val, list: Val[]): number {
    let lo = 0;
    let hi = list.length - 1;
    let best = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const x = list[mid];
        if (x !== null && !(x instanceof XErr) && cmpVals(x, v) >= 0) {
            best = mid;
            lo = mid + 1;
        } else hi = mid - 1;
    }
    return best;
}

function vlookup(a: Arg[], horizontal: boolean): Arg {
    const v = one(a[0]);
    if (v instanceof XErr) throw v;
    const t = matOf(a[1]);
    const idx = Math.trunc(num(a[2]));
    const exact = given(a[3]) ? !bool(a[3]) : false;
    if (idx < 1) throw E.value;
    const n = horizontal ? t.length : t[0].length;
    if (idx > n) throw E.ref;
    const keys = horizontal ? t[0] : t.map((r) => r[0]);
    const k = exact ? exactIndex(v, keys, true) : approxIndex(v, keys);
    if (k < 0) throw E.na;
    return horizontal ? t[idx - 1][k] : t[k][idx - 1];
}

function matchFn(a: Arg[]): Arg {
    const v = one(a[0]);
    if (v instanceof XErr) throw v;
    const m = matOf(a[1]);
    if (!isVec(m)) throw E.na;
    const list = vec(m);
    const type = numOr(a[2], 1);
    const k = type === 0 ? exactIndex(v, list, true) : type > 0 ? approxIndex(v, list) : approxIndexDesc(v, list);
    if (k < 0) throw E.na;
    return k + 1;
}

function xlookup(a: Arg[]): Arg {
    const v = one(a[0]);
    const la = matOf(a[1]);
    const ra = matOf(a[2]);
    if (!isVec(la)) throw E.value;
    const vertical = la[0].length === 1;
    const keys = vec(la);
    if ((vertical ? ra.length : ra[0].length) !== keys.length) throw E.value;
    const mode = numOr(a[4], 0);
    const dir = numOr(a[5], 1) < 0 ? -1 : 1;
    const order = keys.map((_, i) => i);
    if (dir < 0) order.reverse();
    let hit = -1;
    for (const i of order) {
        const x = keys[i];
        const ok = mode === 2 && typeof v === "string" && typeof x === "string" ? wildcardRe(v).test(x) : x !== null && sameVal(x, v);
        if (ok) {
            hit = i;
            break;
        }
    }
    if (hit < 0 && (mode === 1 || mode === -1)) {
        for (const i of order) {
            const x = keys[i];
            if (x === null || x instanceof XErr || typeof x !== typeof v) continue;
            const c = cmpVals(x, v);
            if (mode === -1 ? c < 0 : c > 0) if (hit < 0 || (mode === -1 ? cmpVals(x, keys[hit]) > 0 : cmpVals(x, keys[hit]) < 0)) hit = i;
        }
    }
    if (hit < 0) {
        if (given(a[3])) return a[3];
        throw E.na;
    }
    if (vertical) return ra[hit].length === 1 ? ra[hit][0] : mat([ra[hit]]);
    return ra.length === 1 ? ra[0][hit] : mat(ra.map((r) => [r[hit]]));
}

// ---------- text ----------

function proper(s: string) {
    return s.toLowerCase().replace(/(^|[^a-zA-Z])([a-z])/g, (_, p, l) => p + l.toUpperCase());
}

function textFn(a: Arg[]): Arg {
    const v = one(a[0]);
    if (v instanceof XErr) throw v;
    const f = str(a[1]);
    if (typeof v === "string") {
        const n = strToNum(v);
        if (Number.isNaN(n)) return v;
        return formatCode(n, f);
    }
    return formatCode(toNum(v), f);
}

// ---------- dates ----------

function networkdays(a: Arg[]): number {
    let s = Math.floor(num(a[0]));
    let e = Math.floor(num(a[1]));
    const hol = new Set(given(a[2]) ? numbers([a[2]]).map(Math.floor) : []);
    let sign = 1;
    if (s > e) {
        [s, e] = [e, s];
        sign = -1;
    }
    let n = 0;
    for (let d = s; d <= e; d++) {
        const w = weekdayOf(d);
        if (w !== 1 && w !== 7 && !hol.has(d)) n++;
    }
    return sign * n;
}

// ---------- finance (sign convention: money you pay out is negative) ----------

const pmt = (rate: number, n: number, pv: number, fv = 0, type = 0) => {
    if (rate === 0) return -(pv + fv) / n;
    const g = (1 + rate) ** n;
    return -(rate * (fv + pv * g)) / ((1 + rate * type) * (g - 1));
};
const fv = (rate: number, n: number, p: number, pv = 0, type = 0) => {
    if (rate === 0) return -(pv + p * n);
    const g = (1 + rate) ** n;
    return -(pv * g + (p * (1 + rate * type) * (g - 1)) / rate);
};
const pv = (rate: number, n: number, p: number, f = 0, type = 0) => {
    if (rate === 0) return -(f + p * n);
    const g = (1 + rate) ** n;
    return -(f + (p * (1 + rate * type) * (g - 1)) / rate) / g;
};

// ---------- dynamic arrays ----------

const rowKey = (r: Val[]) => r.map((v) => (v === null ? "∅" : typeof v === "string" ? "s" + v.toLowerCase() : typeof v === "number" ? "n" + v : String(v))).join("\u0001");
const transpose = (m: Val[][]) => m[0].map((_, j) => m.map((r) => r[j]));

function uniqueFn(a: Arg[]): Arg {
    let m = matOf(a[0]);
    const byCol = given(a[1]) && bool(a[1]);
    const once = given(a[2]) && bool(a[2]);
    if (byCol) m = transpose(m);
    const count = new Map<string, number>();
    m.forEach((r) => count.set(rowKey(r), (count.get(rowKey(r)) ?? 0) + 1));
    const seen = new Set<string>();
    const rows = m.filter((r) => {
        const k = rowKey(r);
        if (once ? count.get(k) !== 1 : seen.has(k)) return false;
        seen.add(k);
        return true;
    });
    if (!rows.length) throw E.calc;
    return mat(byCol ? transpose(rows) : rows);
}

function filterFn(a: Arg[]): Arg {
    const m = matOf(a[0]);
    const inc = matOf(a[1]);
    const byRow = inc[0].length === 1 && inc.length === m.length;
    const byCol = inc.length === 1 && inc[0].length === m[0].length;
    if (!byRow && !byCol) throw E.value;
    const keep = vec(inc).map((v) => {
        if (v instanceof XErr) throw v;
        return typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : false;
    });
    const out = byRow ? m.filter((_, i) => keep[i]) : transpose(transpose(m).filter((_, j) => keep[j]));
    if (!out.length || !out[0].length) {
        if (given(a[2])) return a[2];
        throw E.calc;
    }
    return mat(out);
}

function sortFn(a: Arg[]): Arg {
    let m = matOf(a[0]);
    const idx = Math.trunc(numOr(a[1], 1));
    const desc = numOr(a[2], 1) < 0;
    const byCol = given(a[3]) && bool(a[3]);
    if (byCol) m = transpose(m);
    if (idx < 1 || idx > m[0].length) throw E.value;
    const rows = m.map((r, i) => ({ r, i }));
    rows.sort((x, y) => {
        const p = x.r[idx - 1];
        const q = y.r[idx - 1];
        if (p === null || q === null) return p === q ? x.i - y.i : p === null ? 1 : -1;
        const c = cmpVals(p, q);
        return (desc ? -c : c) || x.i - y.i;
    });
    const out = rows.map((x) => x.r);
    return mat(byCol ? transpose(out) : out);
}

// ---------- the tables ----------

export const FUNCS: Record<string, Fn> = {
    SUM: (a) => numbers(a).reduce((s, x) => s + x, 0),
    AVERAGE: (a) => {
        const n = numbers(a);
        if (!n.length) throw E.div0;
        return n.reduce((s, x) => s + x, 0) / n.length;
    },
    MIN: (a) => Math.min(...numbers(a), ...(numbers(a).length ? [] : [0])),
    MAX: (a) => Math.max(...numbers(a), ...(numbers(a).length ? [] : [0])),
    MEDIAN: (a) => {
        const n = numbers(a).sort((x, y) => x - y);
        if (!n.length) throw E.num;
        const h = n.length >> 1;
        return n.length % 2 ? n[h] : (n[h - 1] + n[h]) / 2;
    },
    LARGE: (a) => {
        const n = numbers([a[0]]).sort((x, y) => y - x);
        const k = Math.trunc(num(a[1]));
        if (k < 1 || k > n.length) throw E.num;
        return n[k - 1];
    },
    SMALL: (a) => {
        const n = numbers([a[0]]).sort((x, y) => x - y);
        const k = Math.trunc(num(a[1]));
        if (k < 1 || k > n.length) throw E.num;
        return n[k - 1];
    },
    COUNT: (a) => {
        let n = 0;
        for (const x of a) {
            if (isMat(x)) n += x.mat.flat().filter((v) => typeof v === "number").length;
            else if (typeof x === "number" || typeof x === "boolean" || (typeof x === "string" && !Number.isNaN(strToNum(x)))) n++;
        }
        return n;
    },
    COUNTA: (a) => a.reduce<number>((n, x) => n + (isMat(x) ? x.mat.flat().filter((v) => v !== null).length : x === null ? 0 : 1), 0),
    COUNTBLANK: (a) => matOf(a[0]).flat().filter((v) => v === null || v === "").length,
    ROUND: (a) => roundTo(num(a[0]), Math.trunc(num(a[1]))),
    ROUNDUP: (a) => roundTo(num(a[0]), Math.trunc(num(a[1])), "up"),
    ROUNDDOWN: (a) => roundTo(num(a[0]), Math.trunc(num(a[1])), "down"),
    ABS: (a) => Math.abs(num(a[0])),
    INT: (a) => Math.floor(num(a[0])),
    MOD: (a) => {
        const d = num(a[1]);
        if (d === 0) throw E.div0;
        const n = num(a[0]);
        return n - d * Math.floor(n / d);
    },
    SQRT: (a) => {
        const n = num(a[0]);
        if (n < 0) throw E.num;
        return Math.sqrt(n);
    },
    POWER: (a) => {
        const r = num(a[0]) ** num(a[1]);
        if (!isFinite(r)) throw E.num;
        return r;
    },
    SUMPRODUCT: (a) => {
        const ms = a.map(matOf);
        if (!ms.every((m) => same2D(m, ms[0]))) throw E.value;
        let s = 0;
        for (let i = 0; i < ms[0].length; i++)
            for (let j = 0; j < ms[0][0].length; j++) s += ms.reduce((p, m) => p * (typeof m[i][j] === "number" ? (m[i][j] as number) : 0), 1);
        return s;
    },
    NOT: (a) => !bool(a[0]),
    AND: (a) => {
        const v = logicals(a);
        if (!v.length) throw E.value;
        return v.every(Boolean);
    },
    OR: (a) => {
        const v = logicals(a);
        if (!v.length) throw E.value;
        return v.some(Boolean);
    },
    SUMIF: (a) => ifSum(a).reduce((s, x) => s + x, 0),
    SUMIFS: (a) => sumIfs(a[0], a.slice(1)).reduce((s, x) => s + x, 0),
    COUNTIF: (a) => {
        const t = makeCriteria(one(a[1]));
        return matOf(a[0]).flat().filter(t).length;
    },
    COUNTIFS: (a) => {
        const c = critIndexes(a);
        let n = 0;
        for (let i = 0; i < c.rows; i++) for (let j = 0; j < c.cols; j++) if (c.ok(i, j)) n++;
        return n;
    },
    AVERAGEIF: (a) => {
        const n = ifSum(a);
        if (!n.length) throw E.div0;
        return n.reduce((s, x) => s + x, 0) / n.length;
    },
    AVERAGEIFS: (a) => {
        const n = sumIfs(a[0], a.slice(1));
        if (!n.length) throw E.div0;
        return n.reduce((s, x) => s + x, 0) / n.length;
    },
    VLOOKUP: (a) => vlookup(a, false),
    HLOOKUP: (a) => vlookup(a, true),
    MATCH: matchFn,
    XLOOKUP: xlookup,
    INDEX: (a) => {
        const m = matOf(a[0]);
        let r = Math.trunc(numOr(a[1], 0));
        let c = given(a[2]) ? Math.trunc(num(a[2])) : -1;
        if (c < 0 && m.length === 1) {
            c = r;
            r = 1;
        } else if (c < 0) c = m[0].length === 1 ? 1 : 0;
        if (r < 0 || c < 0) throw E.value;
        if (r > m.length || c > m[0].length) throw E.ref;
        if (r === 0 && c === 0) return mat(m);
        if (r === 0) return mat(m.map((row) => [row[c - 1]]));
        if (c === 0) return mat([m[r - 1]]);
        return m[r - 1][c - 1];
    },
    LEFT: (a) => str(a[0]).slice(0, Math.max(0, numOr(a[1], 1))),
    RIGHT: (a) => {
        const s = str(a[0]);
        const n = Math.max(0, numOr(a[1], 1));
        return n === 0 ? "" : s.slice(-n);
    },
    MID: (a) => {
        const st = Math.trunc(num(a[1]));
        const n = Math.trunc(num(a[2]));
        if (st < 1 || n < 0) throw E.value;
        return str(a[0]).slice(st - 1, st - 1 + n);
    },
    LEN: (a) => str(a[0]).length,
    TRIM: (a) => str(a[0]).replace(/ +/g, " ").trim(),
    UPPER: (a) => str(a[0]).toUpperCase(),
    LOWER: (a) => str(a[0]).toLowerCase(),
    PROPER: (a) => proper(str(a[0])),
    CONCAT: (a) => a.flatMap(flat).map(toStr).join(""),
    CONCATENATE: (a) => a.map(str).join(""),
    TEXTJOIN: (a) => {
        const d = str(a[0]);
        const skip = bool(a[1]);
        return a
            .slice(2)
            .flatMap(flat)
            .filter((v) => !(skip && (v === null || v === "")))
            .map(toStr)
            .join(d);
    },
    TEXT: textFn,
    VALUE: (a) => {
        const v = one(a[0]);
        if (typeof v === "number") return v;
        const n = strToNum(toStr(v).replace(/[$,]/g, ""));
        if (Number.isNaN(n)) throw E.value;
        return n;
    },
    FIND: (a) => {
        const i = str(a[1]).indexOf(str(a[0]), numOr(a[2], 1) - 1);
        if (i < 0) throw E.value;
        return i + 1;
    },
    SEARCH: (a) => {
        const i = str(a[1]).toLowerCase().indexOf(str(a[0]).toLowerCase(), numOr(a[2], 1) - 1);
        if (i < 0) throw E.value;
        return i + 1;
    },
    SUBSTITUTE: (a) => {
        const s = str(a[0]);
        const from = str(a[1]);
        if (from === "") return s;
        const to = str(a[2]);
        if (!given(a[3])) return s.split(from).join(to);
        let k = Math.trunc(num(a[3]));
        let out = "";
        let i = 0;
        for (;;) {
            const j = s.indexOf(from, i);
            if (j < 0) break;
            k--;
            out += s.slice(i, j) + (k === 0 ? to : from);
            i = j + from.length;
        }
        return out + s.slice(i);
    },
    TODAY: (_a, x) => x.today,
    DATE: (a) => ymdToSerial(Math.trunc(num(a[0])), Math.trunc(num(a[1])), Math.trunc(num(a[2]))),
    YEAR: (a) => serialToYmd(num(a[0])).y,
    MONTH: (a) => serialToYmd(num(a[0])).m,
    DAY: (a) => serialToYmd(num(a[0])).d,
    WEEKDAY: (a) => {
        const w = weekdayOf(num(a[0]));
        const t = numOr(a[1], 1);
        return t === 2 ? ((w + 5) % 7) + 1 : t === 3 ? (w + 5) % 7 : w;
    },
    EOMONTH: (a) => {
        const { y, m } = serialToYmd(num(a[0]));
        return ymdToSerial(y, m + Math.trunc(num(a[1])) + 1, 0);
    },
    NETWORKDAYS: (a) => networkdays(a),
    PMT: (a) => pmt(num(a[0]), num(a[1]), num(a[2]), numOr(a[3], 0), numOr(a[4], 0)),
    FV: (a) => fv(num(a[0]), num(a[1]), num(a[2]), numOr(a[3], 0), numOr(a[4], 0)),
    PV: (a) => pv(num(a[0]), num(a[1]), num(a[2]), numOr(a[3], 0), numOr(a[4], 0)),
    NA: () => {
        throw E.na;
    },
    UNIQUE: uniqueFn,
    FILTER: filterFn,
    SORT: sortFn,
    TRANSPOSE: (a) => mat(transpose(matOf(a[0]))),
    SEQUENCE: (a) => {
        const r = Math.trunc(num(a[0]));
        const c = Math.trunc(numOr(a[1], 1));
        const s = numOr(a[2], 1);
        const st = numOr(a[3], 1);
        if (r < 1 || c < 1) throw E.calc;
        return mat(Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => s + (i * c + j) * st)));
    },
};

function logicals(a: Arg[]): boolean[] {
    const out: boolean[] = [];
    for (const x of a) {
        if (isMat(x)) {
            for (const v of x.mat.flat()) {
                if (v instanceof XErr) throw v;
                if (typeof v === "boolean") out.push(v);
                else if (typeof v === "number") out.push(v !== 0);
            }
        } else out.push(toBool(x));
    }
    return out;
}

function typeOf(f: () => Arg): string {
    try {
        const v = one(f());
        return v === null ? "null" : v instanceof XErr ? "error" : typeof v;
    } catch (e) {
        if (e instanceof XErr) return "error";
        throw e;
    }
}
const isErrorish = (f: () => Arg) => typeOf(f) === "error";

/** Functions that only look at the arguments they need */
export const LAZY: Record<string, LazyFn> = {
    ISERROR: (a) => isErrorish(a[0]),
    ISNA: (a) => {
        try {
            const v = one(a[0]());
            return v instanceof XErr && v.code === "#N/A";
        } catch (e) {
            if (e instanceof XErr) return e.code === "#N/A";
            throw e;
        }
    },
    ISNUMBER: (a) => typeOf(a[0]) === "number",
    ISTEXT: (a) => typeOf(a[0]) === "string",
    ISBLANK: (a) => typeOf(a[0]) === "null",
    IF: (a) => {
        if (a.length < 2 || a.length > 3) throw E.value;
        const c = bool(a[0]());
        if (c) return a[1]();
        return a.length > 2 ? a[2]() : false;
    },
    IFS: (a) => {
        if (a.length < 2 || a.length % 2) throw E.value;
        for (let i = 0; i < a.length; i += 2) if (bool(a[i]())) return a[i + 1]();
        throw E.na;
    },
    IFERROR: (a) => {
        if (a.length !== 2) throw E.value;
        let v: Arg;
        try {
            v = a[0]();
        } catch (e) {
            if (e instanceof XErr) return a[1]();
            throw e;
        }
        if (isMat(v)) {
            if (v.mat.length === 1 && v.mat[0].length === 1) return v.mat[0][0] instanceof XErr ? a[1]() : v.mat[0][0];
            let fb: Arg | undefined;
            return mat(v.mat.map((r) => r.map((x) => (x instanceof XErr ? one((fb ??= a[1]())) : x))));
        }
        return v instanceof XErr ? a[1]() : v;
    },
    IFNA: (a) => {
        try {
            const v = a[0]();
            const u = isMat(v) && v.mat.length === 1 && v.mat[0].length === 1 ? v.mat[0][0] : v;
            return u instanceof XErr && u.code === "#N/A" ? a[1]() : v;
        } catch (e) {
            if (e instanceof XErr && e.code === "#N/A") return a[1]();
            throw e;
        }
    },
};

export const FUNCTION_NAMES = [...Object.keys(FUNCS), ...Object.keys(LAZY)].sort();
