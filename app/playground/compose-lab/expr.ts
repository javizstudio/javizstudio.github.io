// The small expression language of GitHub Actions: ${{ ... }}.
// Supported: 'strings', numbers, true/false/null, dotted contexts (github.ref), == != && || ! ( ),
// and the functions contains, startsWith, endsWith, format, hashFiles, success, failure, always, cancelled.
// Not supported: [ ] indexing, * filters, < > comparisons, fromJSON/toJSON.

export type Ctx = Record<string, unknown>;
export type Fns = { hashFiles: (patterns: string[]) => string; status: "success" | "failure" | "cancelled" };

type Tok = { t: "str" | "num" | "id" | "op"; v: string };

function tokenize(src: string): Tok[] {
    const out: Tok[] = [];
    let i = 0;
    while (i < src.length) {
        const ch = src[i];
        if (/\s/.test(ch)) i++;
        else if (ch === "'") {
            let j = i + 1;
            let s = "";
            for (;;) {
                if (j >= src.length) throw new Error("Unterminated string in expression");
                if (src[j] === "'") {
                    if (src[j + 1] === "'") {
                        s += "'";
                        j += 2;
                        continue;
                    }
                    break;
                }
                s += src[j++];
            }
            out.push({ t: "str", v: s });
            i = j + 1;
        } else if (/\d/.test(ch)) {
            const m = /^\d+(\.\d+)?/.exec(src.slice(i))!;
            out.push({ t: "num", v: m[0] });
            i += m[0].length;
        } else if (/[A-Za-z_]/.test(ch)) {
            const m = /^[A-Za-z_][\w-]*(\.[A-Za-z_*][\w-]*)*/.exec(src.slice(i))!;
            out.push({ t: "id", v: m[0] });
            i += m[0].length;
        } else if (src.startsWith("==", i) || src.startsWith("!=", i) || src.startsWith("&&", i) || src.startsWith("||", i)) {
            out.push({ t: "op", v: src.slice(i, i + 2) });
            i += 2;
        } else if ("!(),".includes(ch)) {
            out.push({ t: "op", v: ch });
            i++;
        } else throw new Error(`Unexpected symbol: '${ch}' in expression`);
    }
    return out;
}

const truthy = (v: unknown) => !(v === false || v === 0 || v === "" || v === null || v === undefined);
const loose = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : v === undefined ? null : v);
const same = (a: unknown, b: unknown) => {
    const x = loose(a);
    const y = loose(b);
    if (typeof x === typeof y) return x === y;
    if (x === null) return y === "" || y === 0 || y === false;
    if (y === null) return x === "" || x === 0 || x === false;
    return Number(x) === Number(y);
};

export function evalExpr(src: string, ctx: Ctx, fns: Fns): unknown {
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const eat = (v?: string) => {
        const t = toks[p];
        if (!t || (v !== undefined && t.v !== v)) throw new Error(`Unexpected end of expression${v ? `, expected '${v}'` : ""}`);
        p++;
        return t;
    };
    const lookup = (path: string): unknown => {
        let cur: unknown = ctx;
        for (const k of path.split(".")) {
            if (cur !== null && typeof cur === "object" && k in (cur as object)) cur = (cur as Record<string, unknown>)[k];
            else return "";
        }
        return cur;
    };
    const call = (name: string, args: unknown[]): unknown => {
        const s = (v: unknown) => String(v ?? "");
        switch (name.toLowerCase()) {
            case "success":
                return fns.status === "success";
            case "failure":
                return fns.status === "failure";
            case "cancelled":
                return fns.status === "cancelled";
            case "always":
                return true;
            case "contains":
                return Array.isArray(args[0]) ? args[0].some((x) => same(x, args[1])) : s(args[0]).toLowerCase().includes(s(args[1]).toLowerCase());
            case "startswith":
                return s(args[0]).toLowerCase().startsWith(s(args[1]).toLowerCase());
            case "endswith":
                return s(args[0]).toLowerCase().endsWith(s(args[1]).toLowerCase());
            case "format":
                return s(args[0]).replace(/\{(\d+)\}/g, (_, n: string) => s(args[Number(n) + 1]));
            case "hashfiles":
                return fns.hashFiles(args.map(s));
            default:
                throw new Error(`Unrecognized function: '${name}'`);
        }
    };
    const primary = (): unknown => {
        const t = peek();
        if (!t) throw new Error("Unexpected end of expression");
        if (t.t === "op" && t.v === "(") {
            eat("(");
            const v = or();
            eat(")");
            return v;
        }
        if (t.t === "op" && t.v === "!") {
            eat("!");
            return !truthy(primary());
        }
        eat();
        if (t.t === "str") return t.v;
        if (t.t === "num") return Number(t.v);
        if (t.t === "id") {
            if (peek()?.v === "(" && peek()?.t === "op") {
                eat("(");
                const args: unknown[] = [];
                while (peek() && peek()!.v !== ")") {
                    args.push(or());
                    if (peek()?.v === ",") eat(",");
                }
                eat(")");
                return call(t.v, args);
            }
            if (t.v === "true") return true;
            if (t.v === "false") return false;
            if (t.v === "null") return null;
            return lookup(t.v);
        }
        throw new Error(`Unexpected symbol: '${t.v}'`);
    };
    const eq = (): unknown => {
        let l = primary();
        while (peek()?.t === "op" && (peek()!.v === "==" || peek()!.v === "!=")) {
            const op = eat().v;
            const r = primary();
            l = op === "==" ? same(l, r) : !same(l, r);
        }
        return l;
    };
    const and = (): unknown => {
        let l = eq();
        while (peek()?.v === "&&") {
            eat();
            const r = eq();
            l = truthy(l) ? r : l;
        }
        return l;
    };
    function or(): unknown {
        let l = and();
        while (peek()?.v === "||") {
            eat();
            const r = and();
            l = truthy(l) ? l : r;
        }
        return l;
    }
    const v = or();
    if (p < toks.length) throw new Error(`Unexpected symbol: '${toks[p].v}'`);
    return v;
}

export const isTrue = (v: unknown) => truthy(v);

/** Replace every ${{ expr }} in a string. */
export function expand(text: string, ctx: Ctx, fns: Fns): string {
    return text.replace(/\$\{\{([\s\S]*?)\}\}/g, (_, e: string) => {
        const v = evalExpr(e.trim(), ctx, fns);
        return v === null || v === undefined ? "" : String(v);
    });
}
