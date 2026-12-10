// Dates as Excel serial numbers (1900 system) and number formats (the codes used by TEXT and Format Cells).
//
// Checked against:
//  - https://support.microsoft.com/en-us/office/date-systems-in-excel-e7fe7167-48a9-4b96-bb53-5612a800b487
//    (1 January 1900 is serial 1, 5 July 2011 is 40729)
//  - https://learn.microsoft.com/en-us/troubleshoot/microsoft-365-apps/excel/wrongly-assumes-1900-is-leap-year
//    (Excel treats 1900 as a leap year, so serial 60 is the date "29 February 1900", which never existed)
//  - https://support.microsoft.com/en-us/office/text-function-20d5ac4d-7b94-49fd-bb38-93d29371225c (format codes)

import { numToStr, roundTo } from "./value";

const DAY = 86400000;
const EPOCH = Date.UTC(1899, 11, 30);
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Serial number -> year, month, day. Serial 60 is the fake 29 Feb 1900, serial 0 is "0 Jan 1900". */
export function serialToYmd(serial: number): { y: number; m: number; d: number } {
    const s = Math.floor(serial);
    if (s === 0) return { y: 1900, m: 1, d: 0 };
    if (s === 60) return { y: 1900, m: 2, d: 29 };
    // before the fake leap day the real calendar is one day behind the serial numbers
    const real = s < 60 ? s + 1 : s;
    const dt = new Date(EPOCH + real * DAY);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

/** DATE(y, m, d): months and days may overflow (DATE(2024, 14, 1) is February 2025). */
export function ymdToSerial(y: number, m: number, d: number): number {
    if (y >= 0 && y < 1900) y += 1900;
    if (y === 1900 && m === 2 && d === 29) return 60;
    const ms = Date.UTC(y, m - 1, d);
    const real = Math.round((ms - EPOCH) / DAY);
    return real < 61 ? real - 1 : real;
}

/** 1 = Sunday ... 7 = Saturday. Like Excel, before 1 March 1900 this is off because of the fake leap day. */
export function weekdayOf(serial: number): number {
    const s = Math.floor(serial);
    return ((((s - 1) % 7) + 7) % 7) + 1;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

// ---------- format codes ----------

type Tok = { k: "lit" | "digit" | "dot" | "comma" | "pct" | "date" | "sci"; v: string };

function splitSections(code: string): string[] {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (const ch of code) {
        if (ch === '"') q = !q;
        if (ch === ";" && !q) {
            out.push(cur);
            cur = "";
        } else cur += ch;
    }
    out.push(cur);
    return out;
}

function tokenize(sec: string): Tok[] {
    const toks: Tok[] = [];
    for (let i = 0; i < sec.length; ) {
        const ch = sec[i];
        const rest = sec.slice(i);
        if (ch === '"') {
            const j = sec.indexOf('"', i + 1);
            const end = j < 0 ? sec.length : j;
            toks.push({ k: "lit", v: sec.slice(i + 1, end) });
            i = end + 1;
        } else if (ch === "\\" || ch === "_" || ch === "*") {
            if (ch === "\\" && i + 1 < sec.length) toks.push({ k: "lit", v: sec[i + 1] });
            i += 2;
        } else if (ch === "[") {
            const j = sec.indexOf("]", i);
            i = j < 0 ? sec.length : j + 1; // colours and conditions are ignored
        } else if (/^E[+-]0+/i.test(rest)) {
            const m = /^E[+-]0+/i.exec(rest)!;
            toks.push({ k: "sci", v: m[0] });
            i += m[0].length;
        } else if (/^(AM\/PM|A\/P)/i.test(rest)) {
            const m = /^(AM\/PM|A\/P)/i.exec(rest)!;
            toks.push({ k: "date", v: m[0] });
            i += m[0].length;
        } else if (/^(y+|m+|d+|h+|s+)/i.test(rest)) {
            const m = /^(y+|m+|d+|h+|s+)/i.exec(rest)!;
            toks.push({ k: "date", v: m[0] });
            i += m[0].length;
        } else if (ch === "0" || ch === "#" || ch === "?") {
            toks.push({ k: "digit", v: ch });
            i++;
        } else if (ch === ".") {
            toks.push({ k: "dot", v: ch });
            i++;
        } else if (ch === ",") {
            toks.push({ k: "comma", v: ch });
            i++;
        } else if (ch === "%") {
            toks.push({ k: "pct", v: ch });
            i++;
        } else {
            toks.push({ k: "lit", v: ch });
            i++;
        }
    }
    return toks;
}

function formatDate(n: number, toks: Tok[]): string {
    const { y, m, d } = serialToYmd(n);
    const frac = n - Math.floor(n);
    const secs = Math.round(frac * 86400);
    const hh = Math.floor(secs / 3600) % 24;
    const mi = Math.floor(secs / 60) % 60;
    const ss = secs % 60;
    const ampm = toks.some((t) => t.k === "date" && /^(AM\/PM|A\/P)$/i.test(t.v));
    const wd = weekdayOf(n);
    let out = "";
    toks.forEach((t, i) => {
        if (t.k !== "date") {
            out += t.v;
            return;
        }
        const v = t.v.toLowerCase();
        if (v[0] === "y") out += v.length <= 2 ? pad(y % 100) : pad(y, 4);
        else if (v[0] === "d") out += v.length === 1 ? String(d) : v.length === 2 ? pad(d) : v.length === 3 ? DAYS[wd - 1].slice(0, 3) : DAYS[wd - 1];
        else if (v[0] === "h") out += ampm ? pad(hh % 12 === 0 ? 12 : hh % 12, v.length) : pad(hh, v.length);
        else if (v[0] === "s") out += pad(ss, v.length);
        else if (v[0] === "m") {
            // "m" after an hour or before a second means minutes
            const prev = toks.slice(0, i).reverse().find((x) => x.k === "date");
            const next = toks.slice(i + 1).find((x) => x.k === "date");
            if ((prev && /^h/i.test(prev.v)) || (next && /^s/i.test(next.v))) out += pad(mi, v.length);
            else out += v.length === 1 ? String(m) : v.length === 2 ? pad(m) : v.length === 3 ? MONTHS[m - 1].slice(0, 3) : MONTHS[m - 1];
        } else if (/^am\/pm$/.test(v)) out += hh < 12 ? "AM" : "PM";
        else if (v === "a/p") out += hh < 12 ? "A" : "P";
    });
    return out;
}

function formatNumberSec(n: number, toks: Tok[]): string {
    const pcts = toks.filter((t) => t.k === "pct").length;
    let x = Math.abs(n) * 100 ** pcts;
    const sci = toks.find((t) => t.k === "sci");
    const dotAt = toks.findIndex((t) => t.k === "dot");
    const digitIdx = toks.map((t, i) => (t.k === "digit" ? i : -1)).filter((i) => i >= 0);
    if (digitIdx.length === 0) return toks.map((t) => (t.k === "pct" ? "%" : t.v)).join("");
    const firstD = digitIdx[0];
    const lastD = digitIdx[digitIdx.length - 1];
    const intToks = toks.filter((t, i) => t.k === "digit" && (dotAt < 0 || i < dotAt));
    const decToks = toks.filter((t, i) => t.k === "digit" && dotAt >= 0 && i > dotAt);
    const grouping = toks.some((t, i) => t.k === "comma" && i > firstD && i < lastD);
    const trailingCommas = toks.filter((t, i) => t.k === "comma" && i > lastD).length;
    x /= 1000 ** trailingCommas;
    let body: string;
    if (sci) {
        const d = decToks.length;
        let exp = x === 0 ? 0 : Math.floor(Math.log10(x));
        let mant = x === 0 ? 0 : x / 10 ** exp;
        mant = roundTo(mant, d);
        if (mant >= 10) {
            mant /= 10;
            exp++;
        }
        const w = sci.v.length - 2;
        body = mant.toFixed(d) + "E" + (exp < 0 ? "-" : sci.v[1] === "+" ? "+" : "") + pad(Math.abs(exp), w);
    } else {
        const d = decToks.length;
        const r = roundTo(x, d);
        let [ip, dp = ""] = r.toFixed(d).split(".");
        const minInt = intToks.filter((t) => t.v === "0").length;
        if (ip === "0" && minInt === 0) ip = "";
        ip = ip.padStart(minInt, "0");
        if (grouping) ip = ip.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
        // optional decimal digits (#) drop their trailing zeros
        let keep = decToks.length;
        while (keep > 0 && decToks[keep - 1].v === "#" && dp[keep - 1] === "0") keep--;
        dp = dp.slice(0, keep);
        body = ip + (dp ? "." + dp : "");
    }
    let out = "";
    toks.forEach((t, i) => {
        if (i === firstD) out += body;
        if (i >= firstD && i <= lastD && (t.k === "digit" || t.k === "dot" || t.k === "comma")) return;
        if (t.k === "sci") return;
        if (t.k === "comma" && i > lastD) return;
        out += t.k === "pct" ? "%" : t.v;
    });
    return out;
}

/** Applies a format code like "#,##0.00", "0.0%", "yyyy-mm-dd" or "$#,##0;($#,##0)" to a number. */
export function formatCode(n: number, code: string): string {
    if (!isFinite(n)) return "#NUM!";
    if (code === "" || code.toLowerCase() === "general") return numToStr(n, 10);
    const secs = splitSections(code);
    let sec = secs[0];
    let neg = n < 0;
    if (n < 0 && secs.length >= 2) {
        sec = secs[1];
        neg = false;
    } else if (n === 0 && secs.length >= 3) sec = secs[2];
    const toks = tokenize(sec);
    const isDate = toks.some((t) => t.k === "date") && !toks.some((t) => t.k === "digit");
    if (isDate) return n < 0 ? "#######" : formatDate(n, toks);
    const text = formatNumberSec(n, toks);
    const zero = Number(text.replace(/[^0-9.]/g, "")) === 0;
    return (neg && !zero ? "-" : "") + text;
}

// ---------- the formats a player can pick in the toolbar ----------

export type NumFmt = { kind: "general" | "number" | "currency" | "percent" | "date"; dp?: number };

export const FORMAT_NAMES: Record<NumFmt["kind"], string> = { general: "General", number: "Number", currency: "Currency", percent: "Percent", date: "Date" };

export function codeOf(f: NumFmt): string {
    const dp = f.dp ?? (f.kind === "percent" ? 0 : 2);
    const zeros = dp > 0 ? "." + "0".repeat(dp) : "";
    switch (f.kind) {
        case "number":
            return "#,##0" + zeros;
        case "currency":
            return "$#,##0" + zeros;
        case "percent":
            return "0" + zeros + "%";
        case "date":
            return "d mmm yyyy";
        default:
            return "General";
    }
}

export const sameFmt = (a: NumFmt | undefined, b: NumFmt | undefined) => (a?.kind ?? "general") === (b?.kind ?? "general") && (a?.dp ?? -1) === (b?.dp ?? -1);

/** What a cell shows for a number */
export function showNumber(n: number, f?: NumFmt): string {
    if (!f || f.kind === "general") return numToStr(n, 10);
    return formatCode(n, codeOf(f));
}
