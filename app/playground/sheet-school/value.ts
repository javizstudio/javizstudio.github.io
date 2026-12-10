// Values, errors and conversions the way a spreadsheet does them.

export type ErrCode = "#DIV/0!" | "#VALUE!" | "#NAME?" | "#N/A" | "#REF!" | "#NUM!" | "#SPILL!" | "#CALC!";

export class XErr {
    constructor(public code: ErrCode) {}
    toString() {
        return this.code;
    }
}

export const E = {
    div0: new XErr("#DIV/0!"),
    value: new XErr("#VALUE!"),
    name: new XErr("#NAME?"),
    na: new XErr("#N/A"),
    ref: new XErr("#REF!"),
    num: new XErr("#NUM!"),
    spill: new XErr("#SPILL!"),
    calc: new XErr("#CALC!"),
};

export const ERR_CODES: ErrCode[] = ["#DIV/0!", "#VALUE!", "#NAME?", "#N/A", "#REF!", "#NUM!", "#SPILL!", "#CALC!"];
export const errFromCode = (s: string): XErr | null => {
    const code = ERR_CODES.find((c) => c === s.toUpperCase());
    return code ? new XErr(code) : null;
};

/** null is an empty cell */
export type Val = number | string | boolean | null | XErr;
/** A rectangle of values (a range, or the result of an array function) */
export type Mat = { mat: Val[][] };
export type Arg = Val | Mat;

export const isMat = (a: Arg): a is Mat => typeof a === "object" && a !== null && "mat" in a;
export const isErr = (v: unknown): v is XErr => v instanceof XErr;

/** The text of a number the way "General" shows it (up to 15 digits). */
export function numToStr(n: number, digits = 15): string {
    if (!isFinite(n)) return "#NUM!";
    if (n === 0) return "0";
    const s = String(parseFloat(n.toPrecision(digits)));
    return s.replace(/e([+-])(\d)$/, "E$10$2").replace("e", "E");
}

/** "12", "-3.5", "1e3", "5%" -> number. Anything else -> NaN. */
export function strToNum(s: string): number {
    const t = s.trim();
    if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return Number(t);
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+))%$/.exec(t);
    if (m) return Number(m[1]) / 100;
    return NaN;
}

export function toNum(v: Val): number {
    if (v instanceof XErr) throw v;
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (v === null) return 0;
    const n = strToNum(v);
    if (Number.isNaN(n)) throw E.value;
    return n;
}

export function toStr(v: Val): string {
    if (v instanceof XErr) throw v;
    if (typeof v === "string") return v;
    if (typeof v === "number") return numToStr(v);
    if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
    return "";
}

export function toBool(v: Val): boolean {
    if (v instanceof XErr) throw v;
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return v !== 0;
    if (v === null) return false;
    const u = v.toUpperCase();
    if (u === "TRUE") return true;
    if (u === "FALSE") return false;
    throw E.value;
}

const rank = (v: Val) => (typeof v === "number" ? 0 : typeof v === "string" ? 1 : 2);

/** Ordering used by comparison operators, sorting and lookups: numbers < text < logicals; text ignores case. Blank counts as 0, "" or FALSE. */
export function cmpVals(a: Val, b: Val): number {
    if (a === null) a = typeof b === "string" ? "" : typeof b === "boolean" ? false : 0;
    if (b === null) b = typeof a === "string" ? "" : typeof a === "boolean" ? false : 0;
    if (a instanceof XErr || b instanceof XErr) throw (a instanceof XErr ? a : b) as XErr;
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (typeof a === "number") return a - (b as number);
    if (typeof a === "string") {
        const x = a.toLowerCase();
        const y = (b as string).toLowerCase();
        return x < y ? -1 : x > y ? 1 : 0;
    }
    return Number(a) - Number(b as boolean);
}

/** Same type and equal (text ignores case). No coercion. */
export function sameVal(a: Val, b: Val): boolean {
    if (a === null || b === null) return a === b;
    if (a instanceof XErr || b instanceof XErr) return a instanceof XErr && b instanceof XErr && a.code === b.code;
    if (rank(a) !== rank(b)) return false;
    return cmpVals(a, b) === 0;
}

export function wildcardRe(p: string): RegExp {
    let out = "";
    for (let i = 0; i < p.length; i++) {
        const ch = p[i];
        if (ch === "~" && i + 1 < p.length) out += p[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        else if (ch === "*") out += "[\\s\\S]*";
        else if (ch === "?") out += "[\\s\\S]";
        else out += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    return new RegExp(`^${out}$`, "i");
}

export const hasWildcard = (s: string) => /[*?~]/.test(s);

/**
 * Criteria like the ones in COUNTIF and SUMIF: 5, "apple", ">10", "<>x", "=", "<>", "A*", "?ob".
 * Numbers match numbers. Text matches text without caring about case, with * and ? wildcards.
 */
export function makeCriteria(crit: Val): (v: Val) => boolean {
    if (crit instanceof XErr) throw crit;
    if (crit === null) crit = 0;
    if (typeof crit === "number") return (v) => typeof v === "number" && v === crit;
    if (typeof crit === "boolean") return (v) => typeof v === "boolean" && v === crit;
    const m = /^(>=|<=|<>|>|<|=)?([\s\S]*)$/.exec(crit)!;
    const op = m[1] ?? "=";
    const rest = m[2];
    const n = strToNum(rest);
    const isNum = rest.trim() !== "" && !Number.isNaN(n);
    if (op === "=" && rest === "") return (v) => v === null || v === "";
    if (op === "<>" && rest === "") return (v) => !(v === null || v === "");
    if (isNum) {
        // text that looks like the number counts for = and <>, like in Excel
        const eq = (v: Val) => (typeof v === "number" ? v === n : typeof v === "string" && strToNum(v) === n && v.trim() !== "");
        switch (op) {
            case "=":
                return eq;
            case "<>":
                return (v) => !eq(v);
            case ">":
                return (v) => typeof v === "number" && v > n;
            case "<":
                return (v) => typeof v === "number" && v < n;
            case ">=":
                return (v) => typeof v === "number" && v >= n;
            default:
                return (v) => typeof v === "number" && v <= n;
        }
    }
    if (/^(true|false)$/i.test(rest) && (op === "=" || op === "<>")) {
        const b = rest.toLowerCase() === "true";
        return op === "=" ? (v) => v === b : (v) => v !== b;
    }
    const re = wildcardRe(rest);
    const text = (v: Val) => (typeof v === "string" ? v : typeof v === "number" ? numToStr(v) : "");
    switch (op) {
        case "=":
            return (v) => typeof v === "string" && re.test(v);
        case "<>":
            return (v) => !(typeof v === "string" && re.test(v));
        default: {
            const low = rest.toLowerCase();
            return (v) => {
                if (typeof v !== "string") return false;
                const x = text(v).toLowerCase();
                return op === ">" ? x > low : op === "<" ? x < low : op === ">=" ? x >= low : x <= low;
            };
        }
    }
}

/** ROUND half away from zero, working on the printed decimal digits so ROUND(2.675, 2) is 2.68 like in Excel. */
export function roundTo(n: number, digits: number, mode: "half" | "up" | "down" = "half"): number {
    if (!isFinite(n)) return n;
    const abs = Math.abs(n);
    const s = abs.toPrecision(15);
    const sign = n < 0 ? -1 : 1;
    const f = (x: number) => (mode === "half" ? Math.round(x) : mode === "up" ? Math.ceil(x) : Math.floor(x));
    if (/e/i.test(s)) return sign * (f(abs * 10 ** digits) / 10 ** digits);
    const scaled = Number(`${s}e${digits}`);
    let k = f(scaled);
    // 15 digits of noise: 1.0000000000000002 should count as 1 for ROUNDUP
    if (mode === "up" && Math.abs(scaled - Math.round(scaled)) < 1e-9) k = Math.round(scaled);
    return sign * Number(`${k}e${-digits}`);
}
