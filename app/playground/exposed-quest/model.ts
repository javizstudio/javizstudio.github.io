// Exposed Quest: the model. Tables, columns, SQL expressions, queries and the values the Kotlin interpreter passes
// around. Also: turning an expression or a query into the SQL text that Exposed generates for SQLite.

import { KError, type Expr, type Stmt } from "./kotlin-parse";

export type Cell = string | number | null;
export type Table = { columns: string[]; rows: Cell[][] };
/** A tiny SQLite handle. Both the browser (sql.js) and the tests (node:sqlite) provide one. */
export type Db = { exec: (sql: string) => void; query: (sql: string) => Table };

// ---------- Kotlin types of columns and expressions ----------

export type KtBase = "Int" | "Long" | "Double" | "String" | "Boolean" | "Decimal";
export type Kt = { b: KtBase; n: boolean };
export const kt = (b: KtBase, n = false): Kt => ({ b, n });

export type ColDef = {
    name: string;
    varName?: string;
    table: TableDef;
    kt: Kt;
    sqlType: string;
    /** the primary key of an IntIdTable */
    isId: boolean;
    refTo?: ColDef;
    onDelete?: string;
    dflt?: Cell;
    unique: boolean;
    /** holds an EntityID (an id or a reference to an IntIdTable) */
    entityId: boolean;
};
export type TableDef = { objName: string; name: string; idTable: boolean; cols: ColDef[]; pk?: ColDef[] };

// ---------- SQL expressions ----------

export type SqlExpr = { kt: Kt } & (
    | { k: "col"; col: ColDef; alias?: string }
    | { k: "lit"; v: Cell }
    | { k: "cmp"; op: string; l: SqlExpr; r: SqlExpr }
    | { k: "like"; l: SqlExpr; pattern: string; neg: boolean }
    | { k: "in"; l: SqlExpr; vals: SqlExpr[]; neg: boolean }
    | { k: "insub"; l: SqlExpr; q: QState }
    | { k: "isnull"; e: SqlExpr; neg: boolean }
    | { k: "between"; e: SqlExpr; lo: SqlExpr; hi: SqlExpr }
    | { k: "and" | "or"; items: SqlExpr[] }
    | { k: "not"; e: SqlExpr }
    | { k: "fn"; name: string; arg: SqlExpr | null }
    | { k: "arith"; op: string; l: SqlExpr; r: SqlExpr }
    | { k: "sub"; q: QState }
    | { k: "alias"; e: SqlExpr; alias: string }
);

export type TableRef = { def: TableDef; alias?: string };
export type JoinPart = { type: "INNER" | "LEFT"; table: TableRef; on: [SqlExpr, SqlExpr] | null };
export type From = { base: TableRef; joins: JoinPart[] };
export type QState = {
    from: From;
    fields: SqlExpr[];
    where?: SqlExpr;
    groupBy: SqlExpr[];
    having?: SqlExpr;
    orderBy: { e: SqlExpr; dir: "ASC" | "DESC" }[];
    limit?: number;
    offset?: number;
    distinct: boolean;
};

export const refName = (t: TableRef) => t.alias ?? t.def.name;
export const fromTables = (f: From) => [f.base, ...f.joins.map((j) => j.table)];
export const colExpr = (col: ColDef, alias?: string): SqlExpr => ({ k: "col", col, alias, kt: col.kt });
export const allColumns = (t: TableRef): SqlExpr[] => t.def.cols.map((c) => colExpr(c, t.alias));

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
export const litSql = (v: Cell, k: Kt): string => (v === null ? "NULL" : typeof v === "string" ? q(v) : k.b === "Double" && Number.isInteger(v) ? `${v}.0` : String(v));

/** The SQL text of an expression. `select` is true in the SELECT list, where an alias is written after the expression. */
export function render(e: SqlExpr, select = false): string {
    const wrap = (x: SqlExpr) => `(${render(x)})`;
    switch (e.k) {
        case "col":
            return `${e.alias ?? e.col.table.name}.${e.col.name}`;
        case "lit":
            return litSql(e.v, e.kt);
        case "cmp":
            return `${render(e.l)} ${e.op} ${render(e.r)}`;
        case "like":
            return `${render(e.l)} ${e.neg ? "NOT LIKE" : "LIKE"} ${q(e.pattern)}`;
        case "in":
            return e.vals.length ? `${render(e.l)} ${e.neg ? "NOT IN" : "IN"} (${e.vals.map((v) => render(v)).join(", ")})` : e.neg ? "TRUE" : "FALSE";
        case "insub":
            return `${render(e.l)} IN (${selectSql(e.q)})`;
        case "isnull":
            return `${render(e.e)} IS ${e.neg ? "NOT " : ""}NULL`;
        case "between":
            return `${render(e.e)} BETWEEN ${render(e.lo)} AND ${render(e.hi)}`;
        case "and":
            return e.items.map(wrap).join(" AND ");
        case "or":
            return e.items.map(wrap).join(" OR ");
        case "not":
            return `NOT (${render(e.e)})`;
        case "fn":
            return `${e.name}(${e.arg ? render(e.arg) : "*"})`;
        case "arith":
            return `(${render(e.l)} ${e.op} ${render(e.r)})`;
        case "sub":
            return `(${selectSql(e.q)})`;
        case "alias":
            return select ? `${render(e.e)} ${e.alias}` : e.alias;
    }
}

/** The text shown for a result column */
export const label = (e: SqlExpr) => (e.k === "alias" ? e.alias : render(e));
/** Two expressions that render the same select the same field of a row */
export const exprKey = (e: SqlExpr) => (e.k === "alias" ? `alias:${e.alias}` : render(e));

const fromSql = (f: From) =>
    [`${f.base.def.name}${f.base.alias ? " " + f.base.alias : ""}`, ...f.joins.map((j) => `${j.type} JOIN ${j.table.def.name}${j.table.alias ? " " + j.table.alias : ""} ON ${render(j.on![0])} = ${render(j.on![1])}`)].join(" ");

export function selectSql(s: QState): string {
    let sql = `SELECT ${s.distinct ? "DISTINCT " : ""}${s.fields.map((f) => render(f, true)).join(", ")} FROM ${fromSql(s.from)}`;
    if (s.where) sql += ` WHERE ${render(s.where)}`;
    if (s.groupBy.length) sql += ` GROUP BY ${s.groupBy.map((g) => render(g)).join(", ")}`;
    if (s.having) sql += ` HAVING ${render(s.having)}`;
    if (s.orderBy.length) sql += ` ORDER BY ${s.orderBy.map((o) => `${render(o.e)} ${o.dir}`).join(", ")}`;
    if (s.limit !== undefined) sql += ` LIMIT ${s.limit}`;
    if (s.offset !== undefined) sql += ` OFFSET ${s.offset}`;
    return sql;
}

/** COUNT(*) of a query. A plain query is counted directly, a grouped or limited one through a subquery. */
export function countSql(s: QState): string {
    if (s.groupBy.length || s.limit !== undefined || s.offset !== undefined || s.distinct) return `SELECT COUNT(*) FROM (${selectSql(s)}) subquery`;
    return selectSql({ ...s, fields: [], orderBy: [] }).replace(/^SELECT\s+FROM/, "SELECT COUNT(*) FROM");
}

// ---------- DDL ----------

export function createSql(t: TableDef): string[] {
    const parts: string[] = [];
    for (const c of t.cols) {
        if (c.isId) {
            parts.push(`${c.name} INTEGER PRIMARY KEY AUTOINCREMENT`);
            continue;
        }
        const dflt = c.dflt === undefined ? "" : ` DEFAULT ${litSql(c.dflt, c.kt)}`;
        parts.push(`${c.name} ${c.sqlType}${dflt} ${c.kt.n ? "NULL" : "NOT NULL"}`);
    }
    if (t.pk) parts.push(`CONSTRAINT pk_${t.name} PRIMARY KEY (${t.pk.map((c) => c.name).join(", ")})`);
    for (const c of t.cols) if (c.refTo) parts.push(`CONSTRAINT fk_${t.name}_${c.name}__${c.refTo.name} FOREIGN KEY (${c.name}) REFERENCES ${c.refTo.table.name}(${c.refTo.name}) ON DELETE ${c.onDelete ?? "RESTRICT"} ON UPDATE RESTRICT`);
    const out = [`CREATE TABLE IF NOT EXISTS ${t.name} (${parts.join(", ")})`];
    for (const c of t.cols) if (c.unique) out.push(`CREATE UNIQUE INDEX ${t.name}_${c.name}_unique ON ${t.name} (${c.name})`);
    return out;
}

// ---------- values the interpreter passes around ----------

export type Dbl = { t: "dbl"; v: number; scale?: number };
export type Pair = { t: "pair"; a: Value; b: Value };
export type Eid = { t: "eid"; v: number; table: TableDef };
export type SqlV = { t: "sql"; e: SqlExpr };
export type TableV = { t: "table"; ref: TableRef };
export type JoinV = { t: "join"; from: From };
export type QueryV = { t: "query"; s: QState };
export type RowV = { t: "row"; fields: SqlExpr[]; values: Value[] };
export type Env = { vars: Map<string, Value>; parent?: Env; self?: Value };
export type FnV = { t: "fn"; params: string[]; body: Stmt[]; env: Env; native?: (args: Value[]) => Value };
export type IterV = { t: "iter"; load: () => Value[]; count?: () => number };
export type EnumV = { t: "enum"; kind: string; name: string };
export type ObjV = { t: "obj"; kind: string; def?: TableDef; cols?: ColDef[] };
export type ExcV = { t: "exc"; type: string; message: string };
export type RangeV = { t: "range"; from: number; to: number };
export type RefV = { t: "ref"; cls: string; name: string };
export type StmtV = { t: "stmt"; table: TableDef; values: Map<ColDef, Value>; ret?: Value; order: ColDef[] };
export type PropDef = { name: string; kind: "col" | "ref" | "optref" | "referrers"; col: ColDef; target?: EClassDef; mutable: boolean };
export type EClassDef = { name: string; table: TableDef; props?: PropDef[]; decl: { members: { name: string; mutable: boolean; delegate?: Expr; line: number }[] } };
export type EClassV = { t: "eclass"; def: EClassDef };
export type EntityV = { t: "entity"; cls: EClassDef; id: number | null; vals: Map<string, Value>; dirty: Set<string>; deleted: boolean; pre: Map<string, Value> };
export type DelegateV = { t: "delegate"; kind: PropDef["kind"]; cls?: EClassDef; col: ColDef };

export type Value = null | undefined | number | string | boolean | Dbl | Pair | Eid | SqlV | TableV | JoinV | QueryV | RowV | FnV | IterV | EnumV | ObjV | ExcV | RangeV | RefV | StmtV | EClassV | EntityV | DelegateV | Value[];

export const isObj = (v: Value): v is Exclude<Value, null | undefined | number | string | boolean | Value[]> => typeof v === "object" && v !== null && !Array.isArray(v);
export const tOf = (v: Value) => (isObj(v) ? v.t : undefined);

export function ktName(k: Kt) {
    return `${k.b}${k.n ? "?" : ""}`;
}

/** The Kotlin type name of a value, for error messages */
export function typeName(v: Value): string {
    if (v === null) return "Nothing?";
    if (v === undefined) return "Unit";
    if (typeof v === "number") return "Int";
    if (typeof v === "string") return "String";
    if (typeof v === "boolean") return "Boolean";
    if (Array.isArray(v)) return "List<*>";
    switch (v.t) {
        case "dbl":
            return v.scale ? "BigDecimal" : "Double";
        case "sql":
            return v.e.k === "col" ? `Column<${ktName(v.e.kt)}>` : v.e.kt.b === "Boolean" ? "Op<Boolean>" : `Expression<${ktName(v.e.kt)}>`;
        case "fn":
            return "() -> Unit";
        case "query":
            return "Query";
        case "table":
            return v.ref.def.objName;
        case "eclass":
            return `${v.def.name}.Companion`;
        case "entity":
            return v.cls.name;
        case "eid":
            return "EntityID<Int>";
        case "pair":
            return "Pair<*, *>";
        default:
            return v.t;
    }
}

const fmtDbl = (d: Dbl) => (d.scale ? d.v.toFixed(d.scale) : Number.isInteger(d.v) ? d.v.toFixed(1) : String(d.v));

/** println() formatting, like Kotlin's toString */
export function kStr(v: Value): string {
    if (v === null) return "null";
    if (v === undefined) return "kotlin.Unit";
    if (typeof v === "string") return v;
    if (typeof v === "number" || typeof v === "boolean") return String(v);
    if (Array.isArray(v)) return `[${v.map(kStr).join(", ")}]`;
    switch (v.t) {
        case "dbl":
            return fmtDbl(v);
        case "pair":
            return `(${kStr(v.a)}, ${kStr(v.b)})`;
        case "eid":
            return String(v.v);
        case "row":
            return v.fields.map((f, i) => `${label(f)}=${kStr(v.values[i])}`).join(", ");
        case "entity":
            return `${v.cls.name}(id=${v.id ?? "?"})`;
        case "enum":
            return v.name;
        case "exc":
            return `${v.type}: ${v.message}`;
        case "query":
            return selectSql(v.s);
        case "sql":
            return render(v.e);
        default:
            return `<${v.t}>`;
    }
}

/** Kotlin equality for the values this game has */
export function kEq(a: Value, b: Value): boolean {
    const un = (x: Value): Value => (isObj(x) && x.t === "eid" ? x.v : isObj(x) && x.t === "dbl" ? x.v : x);
    const [x, y] = [un(a), un(b)];
    if (Array.isArray(x) && Array.isArray(y)) return x.length === y.length && x.every((v, i) => kEq(v, y[i]));
    if (isObj(x) && isObj(y) && x.t === "pair" && y.t === "pair") return kEq(x.a, y.a) && kEq(x.b, y.b);
    return x === y;
}

export const compileErr = (msg: string, line: number) => new KError("compile", msg, line);
export const unsupported = (msg: string, line: number) => new KError("unsupported", msg, line);
