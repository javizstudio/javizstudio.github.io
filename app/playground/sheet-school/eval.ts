// Evaluates a parsed formula. Errors are thrown as XErr and caught by the cell (or by IFERROR).

import { FUNCS, LAZY, type Ctx } from "./functions";
import type { Node } from "./parser";
import { MAXC, MAXR } from "./refs";
import { cmpVals, E, errFromCode, isMat, toNum, toStr, XErr, type Arg, type Mat, type Val } from "./value";

function scalar(a: Arg): Val {
    if (!isMat(a)) {
        if (a instanceof XErr) throw a;
        return a;
    }
    if (a.mat.length === 1 && a.mat[0].length === 1) {
        const v = a.mat[0][0];
        if (v instanceof XErr) throw v;
        return v;
    }
    return a as unknown as Val;
}

function arith(op: string, a: Val, b: Val): Val {
    if (op === "&") return toStr(a) + toStr(b);
    if (["=", "<>", "<", ">", "<=", ">="].includes(op)) {
        const c = cmpVals(a, b);
        switch (op) {
            case "=":
                return c === 0;
            case "<>":
                return c !== 0;
            case "<":
                return c < 0;
            case ">":
                return c > 0;
            case "<=":
                return c <= 0;
            default:
                return c >= 0;
        }
    }
    const x = toNum(a);
    const y = toNum(b);
    let r: number;
    switch (op) {
        case "+":
            r = x + y;
            break;
        case "-":
            r = x - y;
            break;
        case "*":
            r = x * y;
            break;
        case "/":
            if (y === 0) throw E.div0;
            r = x / y;
            break;
        default:
            if (x === 0 && y === 0) throw E.num;
            r = x ** y;
    }
    if (!isFinite(r)) throw E.num;
    return r;
}

function bin(op: string, l: Arg, r: Arg): Arg {
    const lm = isMat(l) && !(l.mat.length === 1 && l.mat[0].length === 1) ? l : null;
    const rm = isMat(r) && !(r.mat.length === 1 && r.mat[0].length === 1) ? r : null;
    if (!lm && !rm) return arith(op, scalar(l) as Val, scalar(r) as Val);
    const A = lm ? lm.mat : [[scalar(l) as Val]];
    const B = rm ? rm.mat : [[scalar(r) as Val]];
    const rows = Math.max(A.length, B.length);
    const cols = Math.max(A[0].length, B[0].length);
    if ((A.length !== 1 && A.length !== rows) || (B.length !== 1 && B.length !== rows) || (A[0].length !== 1 && A[0].length !== cols) || (B[0].length !== 1 && B[0].length !== cols)) throw E.value;
    const out: Val[][] = [];
    for (let i = 0; i < rows; i++) {
        const row: Val[] = [];
        for (let j = 0; j < cols; j++) {
            try {
                row.push(arith(op, A[A.length === 1 ? 0 : i][A[0].length === 1 ? 0 : j], B[B.length === 1 ? 0 : i][B[0].length === 1 ? 0 : j]));
            } catch (e) {
                if (e instanceof XErr) row.push(e);
                else throw e;
            }
        }
        out.push(row);
    }
    return { mat: out };
}

export function evaluate(n: Node, x: Ctx, argMode = false): Arg {
    switch (n.t) {
        case "num":
        case "str":
        case "bool":
            return n.v;
        case "empty":
            return null;
        case "err":
            throw errFromCode(n.v) ?? E.value;
        case "name":
            throw E.name;
        case "ref": {
            if (n.c >= MAXC || n.r >= MAXR) throw E.ref;
            const v = x.cell(n.c, n.r);
            if (argMode) return { mat: [[v]] };
            if (v instanceof XErr) throw v;
            return v;
        }
        case "range": {
            const c1 = Math.min(n.a.c, n.b.c);
            const c2 = Math.max(n.a.c, n.b.c);
            const r1 = Math.min(n.a.r, n.b.r);
            const r2 = Math.max(n.a.r, n.b.r);
            if (c2 >= MAXC || r2 >= MAXR) throw E.ref;
            const m: Val[][] = [];
            for (let r = r1; r <= r2; r++) {
                const row: Val[] = [];
                for (let c = c1; c <= c2; c++) row.push(x.cell(c, r));
                m.push(row);
            }
            return { mat: m };
        }
        case "paren":
            return evaluate(n.x, x, argMode);
        case "un": {
            const v = evaluate(n.x, x);
            if (n.op === "+") return v;
            return bin("*", v, -1);
        }
        case "pct":
            return bin("/", evaluate(n.x, x), 100);
        case "bin":
            return bin(n.op, evaluate(n.l, x), evaluate(n.r, x));
        case "fn": {
            const lazy = LAZY[n.name];
            if (lazy) return lazy(n.args.map((a) => () => evaluate(a, x, true)), x);
            const f = FUNCS[n.name];
            if (!f) throw E.name;
            return f(n.args.map((a) => evaluate(a, x, true)), x);
        }
    }
}

export type { Mat };
