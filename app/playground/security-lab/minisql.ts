// A toy SQL engine for the fake shop. It understands only:
//   SELECT col[, col] | * FROM table [WHERE a = b [AND|OR ...]] [;]
// with = != <> < > <= >=, parentheses, 'strings' (a doubled '' is a quote), numbers, -- comments and ? parameters.
// A "?" parameter is bound AFTER parsing, so its value can never change the shape of the query. That is the whole
// idea of a parameterised query. This is a teaching toy: it is not SQL, and it does nothing outside the page.

export type Value = string | number;
export type Row = Record<string, Value>;
export type Tables = Record<string, Row[]>;

export class SqlError extends Error {}

type Tok = { t: "word" | "str" | "num" | "op" | "punct" | "param"; v: string };

function tokenize(sql: string): Tok[] {
    const out: Tok[] = [];
    let i = 0;
    while (i < sql.length) {
        const c = sql[i];
        if (/\s/.test(c)) {
            i++;
        } else if (c === "-" && sql[i + 1] === "-") {
            break; // a comment runs to the end of the line, and our queries are one line
        } else if (c === "'") {
            let v = "";
            i++;
            for (;;) {
                if (i >= sql.length) throw new SqlError("unterminated quoted string");
                if (sql[i] === "'") {
                    if (sql[i + 1] === "'") {
                        v += "'";
                        i += 2;
                        continue;
                    }
                    i++;
                    break;
                }
                v += sql[i++];
            }
            out.push({ t: "str", v });
        } else if (/[0-9]/.test(c)) {
            let v = "";
            while (i < sql.length && /[0-9.]/.test(sql[i])) v += sql[i++];
            out.push({ t: "num", v });
        } else if (/[A-Za-z_]/.test(c)) {
            let v = "";
            while (i < sql.length && /[A-Za-z0-9_]/.test(sql[i])) v += sql[i++];
            out.push({ t: "word", v });
        } else if (c === "?") {
            out.push({ t: "param", v: "?" });
            i++;
        } else if (/[=<>!]/.test(c)) {
            const two = sql.slice(i, i + 2);
            if (["<=", ">=", "!=", "<>"].includes(two)) {
                out.push({ t: "op", v: two });
                i += 2;
            } else if (c === "!") {
                throw new SqlError(`syntax error near "!"`);
            } else {
                out.push({ t: "op", v: c });
                i++;
            }
        } else if ("(),*;".includes(c)) {
            out.push({ t: "punct", v: c });
            i++;
        } else {
            throw new SqlError(`syntax error near "${c}"`);
        }
    }
    return out;
}

type Operand = { k: "col"; name: string } | { k: "lit"; v: Value } | { k: "param"; at: number };
type Expr = { k: "cmp"; l: Operand; op: string; r: Operand } | { k: "and" | "or"; a: Expr; b: Expr };
type Query = { cols: string[]; table: string; where: Expr | null };

function parse(toks: Tok[]): Query {
    let p = 0;
    let params = 0;
    const peek = () => toks[p];
    const isWord = (w: string) => peek()?.t === "word" && peek().v.toUpperCase() === w;
    const near = () => (peek() ? `"${peek().v}"` : "the end");
    const expectWord = (w: string) => {
        if (!isWord(w)) throw new SqlError(`syntax error near ${near()}, expected ${w}`);
        p++;
    };
    expectWord("SELECT");
    const cols: string[] = [];
    if (peek()?.v === "*") {
        cols.push("*");
        p++;
    } else {
        for (;;) {
            if (peek()?.t !== "word") throw new SqlError(`syntax error near ${near()}`);
            cols.push(toks[p++].v);
            if (peek()?.v === ",") p++;
            else break;
        }
    }
    expectWord("FROM");
    if (peek()?.t !== "word") throw new SqlError(`syntax error near ${near()}`);
    const table = toks[p++].v;
    let where: Expr | null = null;
    const operand = (): Operand => {
        const t = toks[p];
        if (!t) throw new SqlError("syntax error at the end");
        p++;
        if (t.t === "word") return { k: "col", name: t.v };
        if (t.t === "str") return { k: "lit", v: t.v };
        if (t.t === "num") return { k: "lit", v: Number(t.v) };
        if (t.t === "param") return { k: "param", at: params++ };
        throw new SqlError(`syntax error near "${t.v}"`);
    };
    const cmp = (): Expr => {
        if (peek()?.v === "(") {
            p++;
            const e = or();
            if (peek()?.v !== ")") throw new SqlError(`syntax error near ${near()}, expected )`);
            p++;
            return e;
        }
        const l = operand();
        if (peek()?.t !== "op") throw new SqlError(`syntax error near ${near()}, expected a comparison`);
        const op = toks[p++].v;
        return { k: "cmp", l, op, r: operand() };
    };
    const and = (): Expr => {
        let e = cmp();
        while (isWord("AND")) {
            p++;
            e = { k: "and", a: e, b: cmp() };
        }
        return e;
    };
    const or = (): Expr => {
        let e = and();
        while (isWord("OR")) {
            p++;
            e = { k: "or", a: e, b: and() };
        }
        return e;
    };
    if (isWord("WHERE")) {
        p++;
        where = or();
    }
    if (peek()?.v === ";") p++;
    if (p < toks.length) throw new SqlError(`syntax error near ${near()}`);
    return { cols, table, where };
}

function compare(a: Value, op: string, b: Value): boolean {
    if (op === "=") return String(a) === String(b);
    if (op === "!=" || op === "<>") return String(a) !== String(b);
    const x = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
    return op === "<" ? x < 0 : op === ">" ? x > 0 : op === "<=" ? x <= 0 : x >= 0;
}

/** Run one query. `params` fill the ? marks. Throws SqlError for anything it cannot parse or find. */
export function runSql(sql: string, tables: Tables, params: Value[] = []): Row[] {
    const q = parse(tokenize(sql));
    const rows = tables[q.table];
    if (!rows) throw new SqlError(`no such table: ${q.table}`);
    const val = (o: Operand, row: Row): Value => {
        if (o.k === "lit") return o.v;
        if (o.k === "param") {
            if (o.at >= params.length) throw new SqlError("missing parameter");
            return params[o.at];
        }
        if (!(o.name in row)) throw new SqlError(`no such column: ${o.name}`);
        return row[o.name];
    };
    const test = (e: Expr, row: Row): boolean => (e.k === "cmp" ? compare(val(e.l, row), e.op, val(e.r, row)) : e.k === "and" ? test(e.a, row) && test(e.b, row) : test(e.a, row) || test(e.b, row));
    const hit = q.where ? rows.filter((r) => test(q.where!, r)) : rows;
    if (q.cols[0] === "*") return hit.map((r) => ({ ...r }));
    return hit.map((r) => Object.fromEntries(q.cols.map((c) => [c, val({ k: "col", name: c }, r)])));
}
