// Kotlin Quest: String.format, like java.util.Formatter for the common conversions.
import { KC, KD, type V } from "./values";

/** Round the shortest decimal form of x to d digits, ties away from zero (what Java does). */
export function fixedHalfUp(x: number, d: number): string {
    if (!Number.isFinite(x)) return Number.isNaN(x) ? "NaN" : x < 0 ? "-Infinity" : "Infinity";
    const neg = x < 0 || Object.is(x, -0);
    const a = Math.abs(x);
    let s = String(a);
    if (/e/.test(s)) s = a.toFixed(Math.min(100, d + 25));
    let [ip, fp = ""] = s.split(".");
    if (fp.length <= d) fp = fp.padEnd(d, "0");
    else {
        const up = fp.charCodeAt(d) >= 53;
        fp = fp.slice(0, d);
        if (up) {
            const digits = (ip + fp).split("");
            let i = digits.length - 1;
            while (i >= 0) {
                if (digits[i] === "9") {
                    digits[i] = "0";
                    i--;
                } else {
                    digits[i] = String(Number(digits[i]) + 1);
                    break;
                }
            }
            if (i < 0) digits.unshift("1");
            const all = digits.join("");
            ip = all.slice(0, all.length - d);
            fp = all.slice(all.length - d);
        }
    }
    const out = d > 0 ? `${ip}.${fp}` : ip;
    return (neg ? "-" : "") + out;
}

const group = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export type FormatHooks = { str: (v: V) => string; fail: (cls: string, msg: string) => Error };

export function formatString(fmt: string, args: V[], h: FormatHooks): string {
    let ai = 0;
    return fmt.replace(/%(\d+\$)?([-#+ 0,(]*)(\d+)?(\.\d+)?([a-zA-Z%])/g, (_m, idx, flags: string, width: string | undefined, prec: string | undefined, conv: string) => {
        if (conv === "%") return "%";
        if (conv === "n") return "\n";
        let arg: V;
        if (idx) arg = args[parseInt(idx) - 1];
        else {
            if (ai >= args.length) throw h.fail("java.util.MissingFormatArgumentException", `Format specifier '${_m}'`);
            arg = args[ai++];
        }
        let out: string;
        const p = prec ? parseInt(prec.slice(1)) : undefined;
        const lower = conv.toLowerCase();
        const bad = () => h.fail("java.util.IllegalFormatConversionException", `${conv} != ${arg instanceof KD ? "java.lang.Double" : typeof arg === "number" ? "java.lang.Integer" : typeof arg === "bigint" ? "java.lang.Long" : typeof arg === "string" ? "java.lang.String" : arg instanceof KC ? "java.lang.Character" : "java.lang.Object"}`);
        if (lower === "d") {
            if (typeof arg !== "number" && typeof arg !== "bigint") throw bad();
            let s = (arg < 0 ? -arg : arg).toString();
            if (flags.includes(",")) s = group(s);
            const sign = arg < 0 ? "-" : flags.includes("+") ? "+" : flags.includes(" ") ? " " : "";
            out = sign + s;
            if (flags.includes("0") && width) out = sign + s.padStart(parseInt(width) - sign.length, "0");
        } else if (lower === "f" || lower === "e") {
            if (!(arg instanceof KD)) throw bad();
            const x = arg.v;
            if (lower === "f") {
                let s = fixedHalfUp(Math.abs(x), p ?? 6);
                if (flags.includes(",")) {
                    const [i, f] = s.split(".");
                    s = group(i) + (f !== undefined ? "." + f : "");
                }
                const sign = x < 0 || Object.is(x, -0) ? "-" : flags.includes("+") ? "+" : flags.includes(" ") ? " " : "";
                out = sign + s;
                if (flags.includes("0") && width) out = sign + s.padStart(parseInt(width) - sign.length, "0");
            } else {
                const s = x.toExponential(p ?? 6).replace(/e([+-])(\d)$/, "e$10$2");
                out = s;
            }
        } else if (lower === "s") {
            out = h.str(arg);
            if (p !== undefined) out = out.slice(0, p);
        } else if (lower === "x") {
            if (typeof arg !== "number" && typeof arg !== "bigint") throw bad();
            out = (typeof arg === "number" && arg < 0 ? (arg >>> 0).toString(16) : arg.toString(16));
            if (flags.includes("0") && width) out = out.padStart(parseInt(width), "0");
        } else if (lower === "c") {
            out = arg instanceof KC ? String.fromCharCode(arg.c) : typeof arg === "number" ? String.fromCharCode(arg) : (() => { throw bad(); })();
        } else if (lower === "b") {
            out = String(arg !== null && arg !== false);
        } else throw h.fail("java.util.UnknownFormatConversionException", `Conversion = '${conv}'`);
        if (conv === conv.toUpperCase() && conv !== "%") out = out.toUpperCase();
        if (width) {
            const w = parseInt(width);
            out = flags.includes("-") ? out.padEnd(w) : out.padStart(w);
        }
        return out;
    });
}
