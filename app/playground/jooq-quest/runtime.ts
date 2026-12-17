// jOOQ Quest: the objects that the Java program passes around (fields, conditions, queries, records...), the list of
// Java and jOOQ classes the game knows, the exception tree, and javac-style error helpers.

import { JError, type Expr, type Pos, type Stmt } from "./java-parse";
import { isNum, javaDouble, numStr, type Node, type Num, type SelectState, type TRef, type Val } from "./sqlgen";
import type { ColDef, JT, TableDef } from "./schema";

// ---------- runtime objects ----------

export class Fld {
    constructor(
        public node: Node,
        public jt: JT,
    ) {}
}
export class Cond {
    constructor(public node: Node) {}
}
export class SortF {
    constructor(public node: Node) {}
}
export class BetweenStep {
    constructor(
        public l: Node,
        public a: Node,
    ) {}
}
export class TableV {
    constructor(public ref: TRef) {}
}
export class ClassRef {
    constructor(
        /** the simple name: "Tables", "DSL", "CustomerRecord", or a class declared in the program */
        public name: string,
    ) {}
}
export class Lambda {
    constructor(
        public params: string[],
        public body: Expr | Stmt,
        public scope: Scope,
    ) {}
}
export class JList {
    constructor(public items: Val[] = []) {}
}
/** an instance of a record declared in the program */
export class DtoObj {
    constructor(
        public cls: string,
        public comps: string[],
        public vals: Val[],
    ) {}
}
export class JExc {
    constructor(
        public cls: string,
        public msg: string | null,
    ) {}
}
export class PrintStream {
    constructor(public err: boolean) {}
}
export class Conn {
    closed = false;
}
export class ParamTypeV {
    constructor(public name: string) {}
}
export class DialectV {
    constructor(public name: string) {}
}

export type RCol = { name: string; jt: JT; key: string; col?: ColDef; /** a BigDecimal column computed from REAL values (sum of a Double column, avg) */ real?: boolean };
export class Rec {
    changed = new Set<number>();
    /** loaded from the database or inserted (store() updates) versus new (store() inserts) */
    stored: boolean;
    constructor(
        public cols: RCol[],
        public vals: Val[],
        public def: TableDef | null,
        public ctx: object | null,
        stored = true,
    ) {
        this.stored = stored;
    }
}
export class Res {
    constructor(
        public cols: RCol[],
        public recs: Rec[],
    ) {}
}

export class Scope {
    vars = new Map<string, { v: Val; type?: string }>();
    constructor(public parent: Scope | null = null) {}
    find(name: string): Scope | null {
        if (this.vars.has(name)) return this;
        return this.parent ? this.parent.find(name) : null;
    }
}

// ---------- queries ----------

export class QueryBase {
    /** the query was executed, rendered or handed to something else: the game does not warn about it */
    used = false;
    constructor(
        public ctx: object | null,
        public line: number,
    ) {}
}
export const S_ON = -2;
export const S_SELECT = -1;
export const S_FROM = 0;
export const S_WHERE = 1;
export const S_GROUP = 2;
export const S_HAVING = 3;
export const S_ORDER = 4;
export const S_LIMIT = 5;
export const S_OFFSET = 6;

export class SelectQ extends QueryBase {
    stage = S_SELECT;
    lastCond: "where" | "having" | null = null;
    pendingJoin: { kind: "join" | "left outer join"; t: TRef } | null = null;
    /** selectFrom(table): the rows are records of that table */
    recDef: TableDef | null = null;
    /** the type shown in javac messages, e.g. Record2<Integer,String> */
    rtype = "Record";
    s!: SelectState;
}
export type InsertRow = Map<string, Val>;
export class InsertQ extends QueryBase {
    table!: TRef;
    cols: ColDef[] = [];
    rows: Val[][] = [];
    /** the row that set(...) is filling */
    current: Val[] | null = null;
    returning: null | { cols: ColDef[]; typed: boolean } = null;
    /** insertInto(table, fields...) fixed the columns: only values(...) follows */
    fixed = false;
}
export class UpdateQ extends QueryBase {
    table!: TRef;
    sets: { col: ColDef; value: Node }[] = [];
    where: Node | null = null;
    returning: null | { cols: ColDef[]; typed: boolean } = null;
}
export class DeleteQ extends QueryBase {
    table!: TRef;
    where: Node | null = null;
    returning: null | { cols: ColDef[]; typed: boolean } = null;
}
export class BatchQ extends QueryBase {
    recs: Rec[] = [];
}
export class PlainQ extends QueryBase {
    sql = "";
    args: Val[] = [];
}
export type AnyQuery = SelectQ | InsertQ | UpdateQ | DeleteQ | BatchQ | PlainQ;

// ---------- Java and jOOQ classes ----------

const pkg = (p: string, names: string) => names.split(" ").map((n) => [n, p] as const);
/** simple name -> package. java.lang is always visible. */
export const CLASS_PKG: Record<string, string> = Object.fromEntries([
    ...pkg("java.lang", "String Integer Long Double Boolean Object Number Math System Character Throwable Exception RuntimeException Error IllegalStateException IllegalArgumentException NullPointerException ArithmeticException UnsupportedOperationException IndexOutOfBoundsException Iterable StringBuilder Void Record"),
    ...pkg("java.util", "List ArrayList Arrays Collection Optional Objects"),
    ...pkg("java.math", "BigDecimal"),
    ...pkg("java.sql", "Connection DriverManager SQLException"),
    ...pkg("org.jooq", "DSLContext Record Record1 Record2 Record3 Record4 Record5 Result Field Condition Table Query Select ResultQuery Configuration SQLDialect TableField SortField UpdatableRecord TableRecord Param Batch Transaction ResultQuery Insert Update Delete SelectConditionStep SelectJoinStep SelectLimitStep SelectHavingStep InsertValuesStep3 InsertSetMoreStep"),
    ...pkg("org.jooq.impl", "DSL"),
    ...pkg("org.jooq.conf", "ParamType Settings"),
    ...pkg("org.jooq.exception", "DataAccessException TooManyRowsException NoDataFoundException InvalidResultException DataTypeException MappingException"),
    ...pkg("com.example.db", "Tables"),
    ...pkg("com.example.db.tables", "Customer Orders"),
    ...pkg("com.example.db.tables.records", "CustomerRecord OrdersRecord"),
]);
export const KNOWN_PACKAGES = new Set(Object.values(CLASS_PKG));
/** extra packages that exist but hold nothing the game uses, so that "import org.jooq.impl.*;" works */
["java.util.function", "java.util.stream", "java.io", "java.time", "org.jooq.tools"].forEach((p) => KNOWN_PACKAGES.add(p));
export const fqName = (simple: string) => (CLASS_PKG[simple] ? `${CLASS_PKG[simple]}.${simple}` : simple);

/** static imports: the class and what you can import from it */
export const STATIC_HOSTS: Record<string, string[] | "dsl"> = {
    "org.jooq.impl.DSL": "dsl",
    "com.example.db.Tables": ["CUSTOMER", "ORDERS"],
    "com.example.db.tables.Customer": ["CUSTOMER"],
    "com.example.db.tables.Orders": ["ORDERS"],
};
export const DSL_FUNCS = new Set(["count", "countDistinct", "sum", "avg", "max", "min", "val", "inline", "field", "condition", "select", "selectOne", "selectCount", "selectFrom", "selectDistinct", "exists", "notExists", "not", "and", "or", "trueCondition", "falseCondition", "noCondition", "upper", "lower", "length", "coalesce", "using", "multiset", "asterisk", "table", "name", "row", "concat", "currentTimestamp", "rand"]);

// ---------- exceptions ----------

const PARENT: Record<string, string> = {
    Exception: "Throwable",
    Error: "Throwable",
    RuntimeException: "Exception",
    SQLException: "Exception",
    IllegalStateException: "RuntimeException",
    IllegalArgumentException: "RuntimeException",
    NullPointerException: "RuntimeException",
    ArithmeticException: "RuntimeException",
    UnsupportedOperationException: "RuntimeException",
    IndexOutOfBoundsException: "RuntimeException",
    DataAccessException: "RuntimeException",
    InvalidResultException: "DataAccessException",
    DataTypeException: "DataAccessException",
    MappingException: "DataAccessException",
    TooManyRowsException: "InvalidResultException",
    NoDataFoundException: "InvalidResultException",
};
export const isExceptionClass = (c: string) => c === "Throwable" || c in PARENT;
export function isSubclass(cls: string, of: string): boolean {
    for (let c: string | undefined = cls; c; c = PARENT[c]) if (c === of) return true;
    return false;
}

/** A Java exception as a JError, so that it travels up the JavaScript stack */
export function thrown(cls: string, msg: string | null, pos?: Pos): JError {
    const e = new JError("runtime", msg ?? "", pos?.line ?? 0, pos?.col ?? 0, fqName(cls));
    (e as JError & { msgNull?: boolean }).msgNull = msg === null;
    return e;
}
export const toJExc = (e: JError): JExc => new JExc(e.exception ? e.exception.slice(e.exception.lastIndexOf(".") + 1) : "Exception", (e as JError & { msgNull?: boolean }).msgNull ? null : e.message);

// ---------- javac-style compile errors ----------

export function compileErr(msg: string, pos: Pos, detail: string[] = []): JError {
    return new JError("compile", msg, pos.line, pos.col, undefined, detail);
}
export const noSymbol = (pos: Pos, kind: "method" | "variable" | "class", sym: string, location: string) => compileErr("cannot find symbol", pos, [`  symbol:   ${kind} ${sym}`, `  location: ${location}`]);

/** The Java type that javac would print for a value */
export function typeName(v: Val): string {
    if (v === null) return "<null>";
    if (typeof v === "string") return "String";
    if (typeof v === "boolean") return "boolean";
    if (isNum(v)) return v.t === "dec" ? "BigDecimal" : v.boxed ? { int: "Integer", long: "Long", double: "Double" }[v.t] : v.t;
    if (v instanceof Fld) return `Field<${v.jt}>`;
    if (v instanceof Cond) return "Condition";
    if (v instanceof SortF) return "SortField<Object>";
    if (v instanceof TableV) return v.ref.def.cls;
    if (v instanceof SelectQ) return `Select<${v.rtype}>`;
    if (v instanceof Rec) return v.def ? v.def.record : "Record";
    if (v instanceof Res) return "Result<Record>";
    if (v instanceof JList) return "List<Object>";
    if (v instanceof DtoObj) return v.cls;
    if (v instanceof ClassRef) return `Class<${v.name}>`;
    if (v instanceof Lambda) return "lambda";
    if (v instanceof Ctx) return "DSLContext";
    if (v instanceof Cfg) return "Configuration";
    return v.constructor.name;
}

// ---------- number helpers ----------

export const asNum = (v: Val): Num | null => (isNum(v) ? v : null);

/** String.valueOf for the values that the game has */
export function str(v: Val): string {
    if (v === null) return "null";
    if (typeof v === "string") return v;
    if (typeof v === "boolean") return String(v);
    if (isNum(v)) return numStr(v);
    if (v instanceof JList) return `[${v.items.map(str).join(", ")}]`;
    if (v instanceof DtoObj) return `${v.cls}[${v.comps.map((c, i) => `${c}=${str(v.vals[i])}`).join(", ")}]`;
    if (v instanceof JExc) return `${fqName(v.cls)}${v.msg === null ? "" : ": " + v.msg}`;
    if (v instanceof Res) return formatResult(v);
    if (v instanceof Rec) return formatResult(new Res(v.cols, [v]));
    if (v instanceof ClassRef) return `class ${fqName(v.name)}`;
    if (v instanceof TableV) return `"${v.ref.def.name}"`;
    return v.constructor.name;
}

/**
 * Result.format(): the text table that jOOQ prints for a Result (and for println(result)).
 * Follows AbstractResult.format in the jOOQ sources: columns are at least 4 wide, numbers are right aligned with equal
 * decimal places, NULL is {null}, every line ends with a newline, and only the first 50 rows are shown.
 */
export function formatResult(r: Res): string {
    const MAX_COL = 50;
    const numeric = r.cols.map((c) => c.jt === "Integer" || c.jt === "Long" || c.jt === "Double" || c.jt === "BigDecimal");
    const shown = r.recs.slice(0, 50);
    const raw = shown.map((rec) => rec.vals.map((v) => (v === null ? "{null}" : str(v).replace(/\n/g, "{lf}").replace(/\r/g, "{cr}").replace(/\t/g, "{tab}"))));
    const dp = r.cols.map((_, i) => (numeric[i] ? Math.max(0, ...raw.map((row) => (row[i] === "{null}" || !row[i].includes(".") ? 0 : row[i].length - row[i].indexOf(".") - 1))) : 0));
    const align = (v: string, i: number) => {
        if (v === "{null}" || dp[i] === 0) return v;
        const places = v.includes(".") ? v.length - v.indexOf(".") - 1 : 0;
        return v.padEnd(v.length + dp[i] - places + (places === 0 ? 1 : 0));
    };
    const cells = raw.map((row) => row.map((v, i) => (numeric[i] ? align(v, i) : v)));
    const cap = (i: number) => (numeric[i] ? MAX_COL * 2 : MAX_COL);
    const widths = r.cols.map((c, i) => Math.max(Math.min(cap(i), Math.max(4, c.name.length)), ...cells.map((row) => Math.min(cap(i), row[i].length))));
    const fit = (s: string, i: number) => (s.length > widths[i] && widths[i] >= 4 ? s.slice(0, widths[i] - 3) + "..." : s);
    const pad = (s: string, i: number) => fit(numeric[i] ? s.padStart(widths[i]) : s.padEnd(widths[i]), i);
    const line = "+" + widths.map((w) => "-".repeat(w)).join("+") + "+\n";
    let out = line + "|" + r.cols.map((c, i) => pad(c.name, i)).join("|") + "|\n" + line;
    for (const row of cells) out += "|" + row.map((s, i) => pad(s, i)).join("|") + "|\n";
    if (cells.length) out += line;
    if (r.recs.length > shown.length) out += "|...record(s) truncated...\n";
    return out;
}

export { javaDouble };

/** A DSLContext. The connection is shared; `tx` marks one that was handed out inside a transaction. */
export class Ctx {
    constructor(
        public conn: Conn,
        public tx = false,
    ) {}
}
/** The Configuration that a transaction lambda receives */
export class Cfg {
    constructor(public ctx: Ctx) {}
}
export class Opt {
    constructor(public v: Val) {}
}
