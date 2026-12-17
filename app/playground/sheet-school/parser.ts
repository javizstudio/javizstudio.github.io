// A parser for spreadsheet formulas, with Excel's operator precedence.
//
// From the tightest to the loosest:  :  (range)   - (unary minus)   %   ^   * /   + -   &   = <> < > <= >=
// Two things surprise people who know maths or JavaScript:
//   =-2^2   is 4, because unary minus binds tighter than ^ in Excel.
//   =2^3^2  is 64, because ^ goes left to right in Excel: (2^3)^2.

import { colIndex, colName, MAXR, parseRef, rectStr, type Rect } from "./refs";
import { errFromCode } from "./value";

export type RefNode = { t: "ref"; c: number; r: number; cAbs: boolean; rAbs: boolean };
export type Node =
    | { t: "num"; v: number }
    | { t: "str"; v: string }
    | { t: "bool"; v: boolean }
    | { t: "err"; v: string }
    | { t: "empty" }
    | { t: "name"; v: string }
    | RefNode
    | { t: "range"; a: RefNode; b: RefNode; cols?: boolean }
    | { t: "paren"; x: Node }
    | { t: "un"; op: "-" | "+"; x: Node }
    | { t: "pct"; x: Node }
    | { t: "bin"; op: string; l: Node; r: Node }
    | { t: "fn"; name: string; args: Node[] };

export class SyntaxErr extends Error {}

type Tok = { k: "num" | "str" | "id" | "op" | "(" | ")" | "," | "err"; v: string };

function tokenize(src: string): Tok[] {
    const out: Tok[] = [];
    let i = 0;
    while (i < src.length) {
        const ch = src[i];
        const rest = src.slice(i);
        let m: RegExpExecArray | null;
        if (/\s/.test(ch)) i++;
        else if ((m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(rest))) {
            out.push({ k: "num", v: m[0] });
            i += m[0].length;
        } else if (ch === '"') {
            let s = "";
            let j = i + 1;
            for (;;) {
                if (j >= src.length) throw new SyntaxErr("A text value is missing its closing quote (\").");
                if (src[j] === '"') {
                    if (src[j + 1] === '"') {
                        s += '"';
                        j += 2;
                        continue;
                    }
                    break;
                }
                s += src[j++];
            }
            out.push({ k: "str", v: s });
            i = j + 1;
        } else if ((m = /^#(DIV\/0!|VALUE!|NAME\?|N\/A|REF!|NUM!|SPILL!|CALC!)/i.exec(rest))) {
            out.push({ k: "err", v: m[0].toUpperCase() });
            i += m[0].length;
        } else if ((m = /^[A-Za-z_$][A-Za-z0-9_.$]*/.exec(rest))) {
            out.push({ k: "id", v: m[0] });
            i += m[0].length;
        } else if ((m = /^(<>|<=|>=|[-+*/^&=<>%:])/.exec(rest))) {
            out.push({ k: "op", v: m[0] });
            i += m[0].length;
        } else if (ch === "(" || ch === ")" || ch === ",") {
            out.push({ k: ch, v: ch });
            i++;
        } else throw new SyntaxErr(`I do not understand the character "${ch}".`);
    }
    return out;
}

export function parseFormula(src: string): Node {
    const text = src.startsWith("=") ? src.slice(1) : src;
    const toks = tokenize(text);
    let p = 0;
    const peek = () => toks[p];
    const isOp = (...ops: string[]) => peek()?.k === "op" && ops.includes(peek().v);

    function compare(): Node {
        let l = concat();
        while (isOp("=", "<>", "<", ">", "<=", ">=")) {
            const op = toks[p++].v;
            l = { t: "bin", op, l, r: concat() };
        }
        return l;
    }
    function concat(): Node {
        let l = add();
        while (isOp("&")) {
            p++;
            l = { t: "bin", op: "&", l, r: add() };
        }
        return l;
    }
    function add(): Node {
        let l = mul();
        while (isOp("+", "-")) {
            const op = toks[p++].v;
            l = { t: "bin", op, l, r: mul() };
        }
        return l;
    }
    function mul(): Node {
        let l = pow();
        while (isOp("*", "/")) {
            const op = toks[p++].v;
            l = { t: "bin", op, l, r: pow() };
        }
        return l;
    }
    function pow(): Node {
        let l = unary();
        while (isOp("^")) {
            p++;
            l = { t: "bin", op: "^", l, r: unary() };
        }
        return l;
    }
    function unary(): Node {
        if (isOp("-", "+")) {
            const op = toks[p++].v as "-" | "+";
            return { t: "un", op, x: unary() };
        }
        return postfix();
    }
    function postfix(): Node {
        let x = primary();
        while (isOp("%")) {
            p++;
            x = { t: "pct", x };
        }
        return x;
    }
    function refOf(id: string): RefNode | null {
        const r = parseRef(id);
        return r ? { t: "ref", ...r } : null;
    }
    function primary(): Node {
        const t = toks[p++];
        if (!t) throw new SyntaxErr("The formula ends too early. Something is missing at the end.");
        if (t.k === "num") return { t: "num", v: Number(t.v) };
        if (t.k === "str") return { t: "str", v: t.v };
        if (t.k === "err") return { t: "err", v: t.v };
        if (t.k === "(") {
            const x = compare();
            if (peek()?.k !== ")") throw new SyntaxErr("A closing bracket ) is missing.");
            p++;
            return { t: "paren", x };
        }
        if (t.k === "id") {
            if (peek()?.k === "(") {
                p++;
                const args: Node[] = [];
                if (peek()?.k === ")") {
                    p++;
                    return { t: "fn", name: t.v.toUpperCase(), args };
                }
                for (;;) {
                    if (peek()?.k === "," || peek()?.k === ")") args.push({ t: "empty" });
                    else args.push(compare());
                    const n = toks[p++];
                    if (!n) throw new SyntaxErr(`The function ${t.v.toUpperCase()} is missing its closing bracket ).`);
                    if (n.k === ")") break;
                    if (n.k !== ",") throw new SyntaxErr(`Expected a comma or ) in ${t.v.toUpperCase()}(...), but found "${n.v}".`);
                }
                return { t: "fn", name: t.v.toUpperCase(), args };
            }
            if (/^true$/i.test(t.v)) return { t: "bool", v: true };
            if (/^false$/i.test(t.v)) return { t: "bool", v: false };
            const a = refOf(t.v);
            if (a) {
                if (isOp(":") && toks[p + 1]?.k === "id") {
                    const b = refOf(toks[p + 1].v);
                    if (b) {
                        p += 2;
                        return { t: "range", a, b };
                    }
                }
                return a;
            }
            // whole columns: A:A or $A:$C
            const col = /^(\$?)([A-Za-z]{1,3})$/.exec(t.v);
            if (col && isOp(":") && toks[p + 1]?.k === "id") {
                const c2 = /^(\$?)([A-Za-z]{1,3})$/.exec(toks[p + 1].v);
                if (c2) {
                    p += 2;
                    return {
                        t: "range",
                        cols: true,
                        a: { t: "ref", c: colIndex(col[2]), r: 0, cAbs: col[1] === "$", rAbs: true },
                        b: { t: "ref", c: colIndex(c2[2]), r: MAXR - 1, cAbs: c2[1] === "$", rAbs: true },
                    };
                }
            }
            return { t: "name", v: t.v };
        }
        throw new SyntaxErr(`I did not expect "${t.v}" here.`);
    }

    if (toks.length === 0) throw new SyntaxErr("The formula is empty.");
    const root = compare();
    if (p < toks.length) throw new SyntaxErr(`I did not expect "${toks[p].v}" here. Check the commas and brackets.`);
    return root;
}

// ---------- printing, so a formula can be copied to another cell ----------

const refStr = (n: RefNode) => (n.cAbs ? "$" : "") + colName(n.c) + (n.rAbs ? "$" : "") + (n.r + 1);

export function printNode(n: Node): string {
    switch (n.t) {
        case "num":
            return String(n.v);
        case "str":
            return `"${n.v.replace(/"/g, '""')}"`;
        case "bool":
            return n.v ? "TRUE" : "FALSE";
        case "err":
            return n.v;
        case "empty":
            return "";
        case "name":
            return n.v;
        case "ref":
            return refStr(n);
        case "range":
            return n.cols ? `${n.a.cAbs ? "$" : ""}${colName(n.a.c)}:${n.b.cAbs ? "$" : ""}${colName(n.b.c)}` : `${refStr(n.a)}:${refStr(n.b)}`;
        case "paren":
            return `(${printNode(n.x)})`;
        case "un":
            return n.op + printNode(n.x);
        case "pct":
            return printNode(n.x) + "%";
        case "bin":
            return printNode(n.l) + n.op + printNode(n.r);
        case "fn":
            return `${n.name}(${n.args.map(printNode).join(",")})`;
    }
}

/** Moves a formula the way copy and fill do: relative parts move, $ parts stay. Off the sheet gives #REF!. */
export function shiftNode(n: Node, dc: number, dr: number): Node {
    const sh = (r: RefNode): RefNode | null => {
        const c = r.cAbs ? r.c : r.c + dc;
        const row = r.rAbs ? r.r : r.r + dr;
        return c < 0 || row < 0 ? null : { ...r, c, r: row };
    };
    switch (n.t) {
        case "ref":
            return sh(n) ?? { t: "err", v: "#REF!" };
        case "range": {
            const a = sh(n.a);
            const b = sh(n.b);
            return a && b ? { ...n, a, b } : { t: "err", v: "#REF!" };
        }
        case "paren":
            return { t: "paren", x: shiftNode(n.x, dc, dr) };
        case "un":
            return { ...n, x: shiftNode(n.x, dc, dr) };
        case "pct":
            return { t: "pct", x: shiftNode(n.x, dc, dr) };
        case "bin":
            return { ...n, l: shiftNode(n.l, dc, dr), r: shiftNode(n.r, dc, dr) };
        case "fn":
            return { ...n, args: n.args.map((a) => shiftNode(a, dc, dr)) };
        default:
            return n;
    }
}

/** Shifts the text of a formula ("=A1+$B$2") by dc columns and dr rows. Other text is returned unchanged. */
export function shiftFormula(raw: string, dc: number, dr: number): string {
    if (!raw.startsWith("=") || raw.length < 2) return raw;
    try {
        return "=" + printNode(shiftNode(parseFormula(raw), dc, dr));
    } catch {
        return raw;
    }
}

/** Every reference a formula reads, as rectangles */
export function refsOf(n: Node, out: Rect[] = []): Rect[] {
    switch (n.t) {
        case "ref":
            out.push({ c1: n.c, r1: n.r, c2: n.c, r2: n.r });
            break;
        case "range":
            out.push({ c1: Math.min(n.a.c, n.b.c), r1: Math.min(n.a.r, n.b.r), c2: Math.max(n.a.c, n.b.c), r2: Math.max(n.a.r, n.b.r) });
            break;
        case "paren":
        case "un":
        case "pct":
            refsOf(n.x, out);
            break;
        case "bin":
            refsOf(n.l, out);
            refsOf(n.r, out);
            break;
        case "fn":
            n.args.forEach((a) => refsOf(a, out));
            break;
    }
    return out;
}

export const errNode = (code: string) => errFromCode(code);
export const rangeText = (g: Rect) => rectStr(g);
