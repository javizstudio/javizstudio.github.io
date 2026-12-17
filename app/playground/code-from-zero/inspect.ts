// How values are written out. showValue follows the layout rules of Node's console.log (so the output matches
// real JavaScript); boxText is a short one-line version for the variable boxes.

import { Namespace, NativeFn, UserFn, type Value } from "./values";

const BREAK = 80;
const MAX_ITEMS = 100;
const DEPTH = 2;

const IDENT = /^[a-zA-Z_][a-zA-Z_0-9]*$/;

function quote(s: string): string {
    let q = "'";
    if (s.includes("'")) {
        if (!s.includes('"')) q = '"';
        else if (!s.includes("`") && !s.includes("${")) q = "`";
    }
    let out = "";
    for (const ch of s) {
        if (ch === q) out += "\\" + ch;
        else if (ch === "\\") out += "\\\\";
        else if (ch === "\n") out += "\\n";
        else if (ch === "\t") out += "\\t";
        else if (ch === "\r") out += "\\r";
        else if (ch === "\b") out += "\\b";
        else if (ch < " " || ch === "\x7f") out += "\\x" + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");
        else out += ch;
    }
    return q + out + q;
}

export function fnLabel(f: UserFn | NativeFn): string {
    return f.name ? `[Function: ${f.name}]` : "[Function (anonymous)]";
}

type Ctx = { indent: number; seen: unknown[] };

function formatValue(ctx: Ctx, v: Value, level: number, top = false): string {
    if (typeof v === "string") return top ? v : quote(v);
    if (typeof v === "number") return Object.is(v, -0) ? "-0" : String(v);
    if (typeof v === "boolean" || v === null || v === undefined) return String(v);
    if (v instanceof UserFn || v instanceof NativeFn) return fnLabel(v);
    if (v instanceof Namespace) return `Object [${v.name}] {}`;
    if (ctx.seen.includes(v)) return "[Circular *1]";
    const isArr = Array.isArray(v);
    if (level > DEPTH) return isArr ? "[Array]" : "[Object]";
    ctx.seen.push(v);
    const output: string[] = [];
    let braces: [string, string];
    if (isArr) {
        braces = ["[", "]"];
        const arr = v as Value[];
        const n = Math.min(arr.length, MAX_ITEMS);
        for (let i = 0; i < n; i++) {
            ctx.indent += 2;
            output.push(formatValue(ctx, arr[i], level + 1));
            ctx.indent -= 2;
        }
        if (arr.length > n) output.push(`... ${arr.length - n} more item${arr.length - n > 1 ? "s" : ""}`);
    } else {
        braces = ["{", "}"];
        for (const k of Object.keys(v)) {
            ctx.indent += 2;
            const s = formatValue(ctx, (v as Record<string, Value>)[k], level + 1);
            ctx.indent -= 2;
            output.push(`${IDENT.test(k) ? k : quote(k)}: ${s}`);
        }
    }
    ctx.seen.pop();
    if (output.length === 0) return braces[0] + braces[1];
    const entries = output.length;
    let lines = output;
    if (isArr && entries > 6) lines = groupArrayElements(ctx, output, v as Value[]);
    if (entries === lines.length) {
        const start = lines.length + ctx.indent + braces[0].length + 10;
        let total = lines.length + start;
        let ok = total + lines.length <= BREAK;
        if (ok) {
            for (const l of lines) total += l.length;
            ok = total <= BREAK;
        }
        if (ok) {
            const joined = lines.join(", ");
            if (!joined.includes("\n")) return `${braces[0]} ${joined} ${braces[1]}`;
        }
    }
    const pad = "\n" + " ".repeat(ctx.indent);
    return `${braces[0]}${pad}  ${lines.join("," + pad + "  ")}${pad}${braces[1]}`;
}

function groupArrayElements(ctx: Ctx, output: string[], value: Value[]): string[] {
    let totalLength = 0;
    let maxLength = 0;
    let outputLength = output.length;
    if (value.length > MAX_ITEMS) outputLength--;
    const sep = 2;
    const dataLen: number[] = new Array(outputLength);
    for (let i = 0; i < outputLength; i++) {
        const len = [...output[i]].length;
        dataLen[i] = len;
        totalLength += len + sep;
        if (maxLength < len) maxLength = len;
    }
    const actualMax = maxLength + sep;
    if (actualMax * 3 + ctx.indent < BREAK && (totalLength / actualMax > 5 || maxLength <= 6)) {
        const averageBias = Math.sqrt(actualMax - totalLength / output.length);
        const biasedMax = Math.max(actualMax - 3 - averageBias, 1);
        const columns = Math.min(Math.round(Math.sqrt(2.5 * biasedMax * outputLength) / biasedMax), Math.floor((BREAK - ctx.indent) / actualMax), 3 * 4, 15);
        if (columns <= 1) return output;
        const tmp: string[] = [];
        const maxLineLength: number[] = [];
        for (let i = 0; i < columns; i++) {
            let lineLength = 0;
            for (let j = i; j < outputLength; j += columns) if (dataLen[j] > lineLength) lineLength = dataLen[j];
            maxLineLength.push(lineLength + sep);
        }
        let padStart = true;
        for (let i = 0; i < value.length && i < MAX_ITEMS; i++) {
            if (typeof value[i] !== "number") {
                padStart = false;
                break;
            }
        }
        for (let i = 0; i < outputLength; i += columns) {
            const max = Math.min(i + columns, outputLength);
            let str = "";
            let j = i;
            for (; j < max - 1; j++) {
                const cell = `${output[j]}, `;
                str += padStart ? cell.padStart(maxLineLength[j - i]) : cell.padEnd(maxLineLength[j - i]);
            }
            if (padStart) str += output[j].padStart(maxLineLength[j - i] - sep);
            else str += output[j];
            tmp.push(str);
        }
        if (value.length > MAX_ITEMS) tmp.push(output[outputLength]);
        return tmp;
    }
    return output;
}

/** What console.log shows for one argument */
export function showValue(v: Value, top = true): string {
    return formatValue({ indent: 0, seen: [] }, v, 0, top);
}

/** What console.log prints for a whole call */
export function showArgs(args: Value[]): string {
    return args.map((a) => showValue(a, true)).join(" ");
}

/** A short one-line text for a variable box, text in double quotes */
export function boxText(v: Value, max = 70): string {
    const s = oneLine(v, 0);
    return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

function oneLine(v: Value, depth: number): string {
    if (typeof v === "string") return JSON.stringify(v);
    if (typeof v === "number") return Object.is(v, -0) ? "-0" : String(v);
    if (typeof v === "boolean" || v === null || v === undefined) return String(v);
    if (v instanceof UserFn) return `function ${v.name || ""}`.trim();
    if (v instanceof NativeFn) return `function ${v.name}`;
    if (v instanceof Namespace) return v.name;
    if (depth > 2) return Array.isArray(v) ? "[…]" : "{…}";
    if (Array.isArray(v)) return v.length === 0 ? "[]" : `[ ${v.slice(0, 12).map((x) => oneLine(x, depth + 1)).join(", ")}${v.length > 12 ? `, … (${v.length} items)` : ""} ]`;
    const keys = Object.keys(v);
    return keys.length === 0 ? "{}" : `{ ${keys.map((k) => `${IDENT.test(k) ? k : JSON.stringify(k)}: ${oneLine(v[k], depth + 1)}`).join(", ")} }`;
}

/** A gentle name for the kind of value, for the labels on the boxes */
export function kindLabel(v: Value): string {
    if (typeof v === "string") return "text";
    if (typeof v === "number") return "number";
    if (typeof v === "boolean") return "yes/no";
    if (v === null) return "nothing (null)";
    if (v === undefined) return "not set (undefined)";
    if (v instanceof UserFn || v instanceof NativeFn) return "function";
    if (Array.isArray(v)) return "list";
    return "object";
}
