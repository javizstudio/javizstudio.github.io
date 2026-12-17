// jOOQ Quest: the SQL that jOOQ renders. A query is a small tree (Node). Rendering it gives the SQL text with ?
// markers and the list of bind values, exactly what jOOQ's debug log shows. The same text runs on SQLite.
//
// Rendering rules (SQLite dialect, default settings): names are quoted with ", keywords are lower case, conditions that
// are combined with and / or are wrapped in parentheses, field aliases use "as", table aliases do not, and limit / offset
// are bind values.

import type { ColDef, JT, TableDef } from "./schema";

// ---------- values ----------

/** boxed: the number came out of the database (Integer, Double...), not from a literal (int, double) */
export type Num = { k: "num"; t: "int" | "long" | "double" | "dec"; v: number; boxed?: boolean; /** a BigDecimal that came from a REAL value prints with a decimal point: 74.0 */ real?: boolean };
export const I = (v: number, boxed = false): Num => ({ k: "num", t: "int", v, boxed });
export const L = (v: number, boxed = false): Num => ({ k: "num", t: "long", v, boxed });
export const D = (v: number, boxed = false): Num => ({ k: "num", t: "double", v, boxed });
export const DEC = (v: number, real = false): Num => ({ k: "num", t: "dec", v, boxed: true, real });
export type Val = null | boolean | string | Num | object;
export const isNum = (v: unknown): v is Num => typeof v === "object" && v !== null && (v as Num).k === "num";

/** Java's Double.toString for the numbers we meet: 19.0, 5.5, 1.0E7 */
export function javaDouble(v: number): string {
    if (Number.isNaN(v)) return "NaN";
    if (!Number.isFinite(v)) return v > 0 ? "Infinity" : "-Infinity";
    const a = Math.abs(v);
    if (a !== 0 && (a >= 1e7 || a < 1e-3)) {
        const [m, e] = v.toExponential().split("e");
        return `${m.includes(".") ? m : m + ".0"}E${Number(e)}`;
    }
    return Number.isInteger(v) ? v.toFixed(1) : String(v);
}
export const numStr = (n: Num) => (n.t === "double" ? javaDouble(n.v) : n.t === "dec" && n.real && Number.isInteger(n.v) ? n.v.toFixed(1) : String(n.v));

// ---------- the tree ----------

export type TRef = { def: TableDef; alias?: string };
export const refName = (t: TRef) => t.alias ?? t.def.name;

export type Node =
    | { n: "col"; t: TRef; col: ColDef }
    | { n: "val"; v: Val }
    | { n: "inline"; v: Val }
    | { n: "fn"; name: string; args: Node[]; distinct?: boolean }
    | { n: "alias"; e: Node; name: string }
    | { n: "raw"; sql: string; args: Val[] }
    | { n: "bin"; op: "+" | "-" | "*" | "/"; l: Node; r: Node }
    | { n: "sub"; q: SelectState }
    | { n: "cmp"; op: "=" | "<>" | ">" | ">=" | "<" | "<="; l: Node; r: Node }
    | { n: "like"; l: Node; r: Node; neg: boolean }
    | { n: "in"; l: Node; items: Node[]; q?: SelectState; neg: boolean }
    | { n: "between"; l: Node; a: Node; b: Node }
    | { n: "isnull"; e: Node; neg: boolean }
    | { n: "and" | "or"; items: Node[] }
    | { n: "not"; e: Node }
    | { n: "exists"; q: SelectState; neg: boolean }
    | { n: "const"; v: boolean }
    | { n: "none" }
    | { n: "sort"; e: Node; dir: "asc" | "desc" };

export type JoinKind = "join" | "left outer join";
export type SelectState = {
    fields: Node[] | null;
    distinct: boolean;
    from: TRef[];
    joins: { kind: JoinKind; t: TRef; on: Node | null }[];
    where: Node | null;
    groupBy: Node[];
    having: Node | null;
    orderBy: Node[];
    limit: Val | undefined;
    offset: Val | undefined;
};
export const emptySelect = (): SelectState => ({ fields: null, distinct: false, from: [], joins: [], where: null, groupBy: [], having: null, orderBy: [], limit: undefined, offset: undefined });

// ---------- rendering ----------

export type RC = { binds: Val[]; inline: boolean };
export const newRC = (inline = false): RC => ({ binds: [], inline });

const q = (s: string) => `"${s}"`;

/** A value as a SQL literal, for the "with bind values" line and for inlined SQL */
export function literal(v: Val): string {
    if (v === null) return "null";
    if (typeof v === "string") return `'${v.replace(/'/g, "''")}'`;
    if (typeof v === "boolean") return v ? "1" : "0";
    if (isNum(v)) return numStr(v);
    return String(v);
}

/** The value as SQLite receives it */
export function toCell(v: Val): string | number | null {
    if (v === null) return null;
    if (typeof v === "string") return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (isNum(v)) return v.v;
    return String(v);
}

const bind = (v: Val, rc: RC) => {
    if (rc.inline) return literal(v);
    rc.binds.push(v);
    return "?";
};

export function allColumns(t: TRef): Node[] {
    return t.def.cols.map((col) => ({ n: "col", t, col }));
}

function joinAnd(items: Node[], op: "and" | "or", rc: RC): string {
    const parts = items.filter((i) => i.n !== "none").map((i) => renderNode(i, rc));
    if (parts.length === 0) return "";
    if (parts.length === 1) return parts[0];
    return `(${parts.join(` ${op} `)})`;
}

/** plain SQL templates: ? takes the next bind value, {0} puts the QueryPart (or a bind value) at that position */
function renderRaw(sql: string, args: Val[], rc: RC): string {
    let out = "";
    let next = 0;
    let i = 0;
    while (i < sql.length) {
        const c = sql[i];
        if (c === "'" || c === '"') {
            const end = sql.indexOf(c, i + 1);
            const stop = end < 0 ? sql.length : end + 1;
            out += sql.slice(i, stop);
            i = stop;
        } else if (c === "?") {
            out += bind(args[next++] ?? null, rc);
            i++;
        } else if (c === "{") {
            const m = /^\{(\d+)\}/.exec(sql.slice(i));
            if (m) {
                const a = args[Number(m[1])];
                out += isNode(a) ? renderNode(a, rc) : bind(a ?? null, rc);
                i += m[0].length;
            } else {
                out += c;
                i++;
            }
        } else {
            out += c;
            i++;
        }
    }
    return out;
}

/** Fields and conditions are wrapped in objects with a node. Plain SQL arguments can be such wrappers. */
const isNode = (a: unknown): a is Node => typeof a === "object" && a !== null && "n" in a && typeof (a as Node).n === "string";

export function renderNode(n: Node, rc: RC, decl = false): string {
    switch (n.n) {
        case "col":
            return `${q(refName(n.t))}.${q(n.col.name)}`;
        case "val":
            return bind(n.v, rc);
        case "inline":
            return literal(n.v);
        case "fn":
            return `${n.name}(${n.distinct ? "distinct " : ""}${n.args.length ? n.args.map((a) => renderNode(a, rc)).join(", ") : n.name === "count" ? "*" : ""})`;
        case "alias":
            return decl ? `${renderNode(n.e, rc)} as ${q(n.name)}` : q(n.name);
        case "raw":
            return renderRaw(n.sql, n.args, rc);
        case "bin":
            return `(${renderNode(n.l, rc)} ${n.op} ${renderNode(n.r, rc)})`;
        case "sub":
            return `(${renderSelect(n.q, rc)})`;
        case "cmp":
            return `${renderNode(n.l, rc)} ${n.op} ${renderNode(n.r, rc)}`;
        case "like":
            return `${renderNode(n.l, rc)} ${n.neg ? "not like" : "like"} ${renderNode(n.r, rc)}`;
        case "in": {
            const l = renderNode(n.l, rc);
            if (n.q) return `${l} ${n.neg ? "not in" : "in"} (${renderSelect(n.q, rc)})`;
            if (!n.items.length) return n.neg ? "1 = 1" : "1 = 0";
            return `${l} ${n.neg ? "not in" : "in"} (${n.items.map((i) => renderNode(i, rc)).join(", ")})`;
        }
        case "between":
            return `${renderNode(n.l, rc)} between ${renderNode(n.a, rc)} and ${renderNode(n.b, rc)}`;
        case "isnull":
            return `${renderNode(n.e, rc)} ${n.neg ? "is not null" : "is null"}`;
        case "and":
        case "or":
            return joinAnd(n.items, n.n, rc);
        case "not":
            return `not (${renderNode(n.e, rc)})`;
        case "exists":
            return `${n.neg ? "not exists" : "exists"} (${renderSelect(n.q, rc)})`;
        case "const":
            return n.v ? "1 = 1" : "1 = 0";
        case "none":
            return "";
        case "sort":
            return `${renderNode(n.e, rc)} ${n.dir}`;
    }
}

export function renderSelect(s: SelectState, rc: RC): string {
    const tables = [...s.from, ...s.joins.map((j) => j.t)];
    const fields = s.fields ?? tables.flatMap(allColumns);
    const tbl = (t: TRef) => (t.alias ? `${q(t.def.name)} ${q(t.alias)}` : q(t.def.name));
    let sql = `select ${s.distinct ? "distinct " : ""}${fields.map((f) => renderNode(f, rc, true)).join(", ")}`;
    if (s.from.length) sql += ` from ${s.from.map(tbl).join(", ")}`;
    for (const j of s.joins) sql += ` ${j.kind} ${tbl(j.t)}${j.on ? ` on ${renderNode(j.on, rc)}` : ""}`;
    const where = s.where ? renderNode(s.where, rc) : "";
    if (where) sql += ` where ${where}`;
    if (s.groupBy.length) sql += ` group by ${s.groupBy.map((g) => renderNode(g, rc)).join(", ")}`;
    const having = s.having ? renderNode(s.having, rc) : "";
    if (having) sql += ` having ${having}`;
    if (s.orderBy.length) sql += ` order by ${s.orderBy.map((o) => renderNode(o, rc)).join(", ")}`;
    if (s.limit !== undefined) sql += ` limit ${bind(s.limit, rc)}`;
    if (s.offset !== undefined) sql += ` offset ${bind(s.offset, rc)}`;
    return sql;
}

/** Combine two conditions the way Condition.and / or do: nested conditions of the same kind are flattened */
export function combine(op: "and" | "or", a: Node, b: Node): Node {
    if (a.n === "none") return b;
    if (b.n === "none") return a;
    const items = [...(a.n === op ? a.items : [a]), ...(b.n === op ? b.items : [b])];
    return { n: op, items };
}

export const isBool = (n: Node) => ["cmp", "like", "in", "between", "isnull", "and", "or", "not", "exists", "const", "none", "raw"].includes(n.n);

/** The Java type of a node, for the type checks */
export function nodeJt(n: Node): JT {
    switch (n.n) {
        case "col":
            return n.col.jt;
        case "val":
        case "inline": {
            const v = n.v;
            if (typeof v === "string") return "String";
            if (typeof v === "boolean") return "Boolean";
            if (isNum(v)) return v.t === "int" ? "Integer" : v.t === "long" ? "Long" : v.t === "double" ? "Double" : "BigDecimal";
            return "Object";
        }
        case "fn":
            if (n.name === "count") return "Integer";
            if (n.name === "sum" || n.name === "avg") return "BigDecimal";
            if (n.name === "length") return "Integer";
            if (n.name === "upper" || n.name === "lower") return "String";
            return n.args.length ? nodeJt(n.args[0]) : "Object";
        case "alias":
            return nodeJt(n.e);
        case "bin":
            return nodeJt(n.l);
        case "sub":
            return n.q.fields?.length === 1 ? nodeJt(n.q.fields[0]) : "Object";
        default:
            return "Object";
    }
}
