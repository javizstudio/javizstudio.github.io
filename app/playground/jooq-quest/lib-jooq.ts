// jOOQ Quest: the jOOQ part of the runtime. DSL functions, fields, conditions, the query builders, DSLContext, records
// and results. Each builder step checks that the call is allowed at that point (like the real step interfaces), checks
// the Java types (like javac does), and renders the SQL with sqlgen.ts. Execution runs on real SQLite with bind values.

import { JError, type Pos } from "./java-parse";
import type { Interp, LogEntry } from "./interp";
import type { Table } from "./db";
import {
    Cfg,
    ClassRef,
    Conn,
    Ctx,
    Cond,
    BatchQ,
    BetweenStep,
    DeleteQ,
    DialectV,
    DtoObj,
    Fld,
    InsertQ,
    JList,
    Lambda,
    ParamTypeV,
    PlainQ,
    PrintStream,
    Rec,
    Res,
    S_FROM,
    S_GROUP,
    S_HAVING,
    S_LIMIT,
    S_OFFSET,
    S_ON,
    S_ORDER,
    S_SELECT,
    S_WHERE,
    SelectQ,
    SortF,
    TableV,
    UpdateQ,
    compileErr,
    noSymbol,
    str,
    thrown,
    typeName,
    type AnyQuery,
    type RCol,
} from "./runtime";
import { CUSTOMER, ORDERS, camel, pascal, type ColDef, type JT, type TableDef } from "./schema";
import {
    D,
    DEC,
    I,
    L,
    allColumns,
    combine,
    emptySelect,
    isNum,
    literal,
    newRC,
    nodeJt,
    renderNode,
    renderSelect,
    toCell,
    type Node,
    type RC,
    type SelectState,
    type TRef,
    type Val,
} from "./sqlgen";

const TABLE_DEFS = [CUSTOMER, ORDERS];
const unsupported = (msg: string, pos: Pos) => new JError("unsupported", msg, pos.line, pos.col);

// ---------- small helpers ----------

/** Java type shown for a value in javac messages (fields are TableFields when they are columns) */
function tn(v: Val): string {
    if (v instanceof Fld && v.node.n === "col") return `TableField<${v.node.t.def.record},${v.jt}>`;
    return typeName(v);
}
const sig = (args: Val[]) => args.map(tn).join(",");
const tref = (def: TableDef): TRef => ({ def });
const colFld = (t: TRef, col: ColDef) => new Fld({ n: "col", t, col }, col.jt);

const fits = (jt: JT, v: Val): boolean => {
    if (v === null || jt === "Object") return true;
    switch (jt) {
        case "String":
            return typeof v === "string";
        case "Boolean":
            return typeof v === "boolean";
        case "Integer":
            return isNum(v) && v.t === "int";
        case "Long":
            return isNum(v) && v.t === "long";
        case "Double":
            return isNum(v) && v.t === "double";
        case "BigDecimal":
            return isNum(v) && v.t === "dec";
    }
};
const sameJt = (a: JT, b: JT) => a === b || a === "Object" || b === "Object";

/** a value or a field as a node */
function asNode(v: Val): Node {
    if (v instanceof Fld) return v.node;
    if (v instanceof Cond) return v.node;
    if (v instanceof SortF) return v.node;
    return { n: "val", v };
}
const condNode = (v: Val, pos: Pos, what = "Condition"): Node => {
    if (v instanceof Cond) return v.node;
    throw compileErr(`incompatible types: ${tn(v)} cannot be converted to ${what}`, pos);
};

/** plain SQL arguments: jOOQ fields and conditions travel as their nodes, so {0} can render them */
const unwrapArgs = (a: Val[]): Val[] => a.map((x) => (x instanceof Fld || x instanceof Cond ? (x.node as unknown as Val) : x));

function noSuitable(pos: Pos, method: string, args: Val[], owner: string, cands: [string, string][]): JError {
    return compileErr(`no suitable method found for ${method}(${sig(args)})`, pos, cands.flatMap(([s, why]) => [`    method ${owner}.${s} is not applicable`, `      (${why})`]));
}
function badCompare(pos: Pos, method: string, f: Fld, arg: Val): JError {
    const T = f.jt;
    const why = (t: string) => `argument mismatch; ${tn(arg)} cannot be converted to ${t}`;
    return noSuitable(pos, method, [arg], "Field", [
        [`${method}(${T})`, why(T)],
        [`${method}(Field<${T}>)`, why(`Field<${T}>`)],
        [`${method}(Select<? extends Record1<${T}>>)`, why(`Select<? extends Record1<${T}>>`)],
        [`${method}(QuantifiedSelect<? extends Record1<${T}>>)`, why(`QuantifiedSelect<? extends Record1<${T}>>`)],
    ]);
}
/** set(field, value) with a value of the wrong type: javac reports a failed type inference */
function badSet(pos: Pos, owner: string, f: Fld, arg: Val): JError {
    const boxed = isNum(arg) ? { int: "Integer", long: "Long", double: "Double", dec: "BigDecimal" }[arg.t] : tn(arg);
    return noSuitable(pos, "set", [f, arg], owner, [
        [`<T#1>set(Field<T#1>,T#1)`, `inference variable T#1 has incompatible bounds\n        equality constraints: ${f.jt}\n        lower bounds: ${boxed}`],
        [`<T#2>set(Field<T#2>,Field<T#2>)`, `inference variable T#2 has incompatible bounds\n        equality constraints: ${f.jt}\n        lower bounds: ${tn(arg)}`],
    ]);
}

/** the right-hand side of a comparison: a value, a field or a one-column subquery */
function rhs(pos: Pos, method: string, f: Fld, a: Val): Node {
    if (a instanceof Fld) {
        if (!sameJt(f.jt, a.jt)) throw badCompare(pos, method, f, a);
        return a.node;
    }
    if (a instanceof SelectQ) {
        const fl = a.s.fields;
        if (!fl || fl.length !== 1 || !sameJt(f.jt, nodeJt(fl[0]))) throw badCompare(pos, method, f, a);
        a.used = true;
        return { n: "sub", q: a.s };
    }
    if (!fits(f.jt, a)) throw badCompare(pos, method, f, a);
    return { n: "val", v: a };
}

// ---------- results and records ----------

function toVal(cell: string | number | null, jt: JT, real = false): Val {
    if (cell === null) return null;
    switch (jt) {
        case "Integer":
            return I(Number(cell), true);
        case "Long":
            return L(Number(cell), true);
        case "Double":
            return D(Number(cell), true);
        case "BigDecimal":
            return DEC(Number(cell), real);
        case "String":
            return String(cell);
        case "Boolean":
            return Number(cell) !== 0;
        default:
            return typeof cell === "number" ? (Number.isInteger(cell) ? I(cell, true) : D(cell, true)) : String(cell);
    }
}

function rcolOf(n: Node): RCol {
    const key = renderNode(n, newRC(true));
    const name = n.n === "col" ? n.col.name : n.n === "alias" ? n.name : n.n === "fn" ? n.name : n.n === "raw" ? n.sql : key;
    return { name, jt: nodeJt(n), key, col: n.n === "col" ? n.col : undefined, real: isReal(n) };
}
/** does this expression give REAL values in SQLite? (so that BigDecimal prints 74.0) */
function isReal(n: Node): boolean {
    if (n.n === "alias") return isReal(n.e);
    if (n.n === "fn") return n.name === "avg" || (n.name === "sum" && n.args.length > 0 && nodeJt(n.args[0]) === "Double");
    return false;
}

/** the column of a record that a field points at: exact match first, then by name, like jOOQ */
function findCol(cols: RCol[], f: Fld, pos: Pos): number {
    const key = renderNode(f.node, newRC(true));
    let i = cols.findIndex((c) => c.key === key);
    if (i < 0) {
        const name = f.node.n === "col" ? f.node.col.name : f.node.n === "alias" ? f.node.name : key;
        const same = cols.map((c, k) => (c.name === name ? k : -1)).filter((k) => k >= 0);
        if (same.length === 1) i = same[0];
    }
    if (i < 0) throw thrown("IllegalArgumentException", `Field (${key}) is not contained in Row (${cols.map((c) => c.key).join(", ")})`, pos);
    return i;
}
function colIndex(r: { cols: RCol[] }, a: Val, pos: Pos): number {
    if (a instanceof Fld) return findCol(r.cols, a, pos);
    if (isNum(a)) {
        if (a.v < 0 || a.v >= r.cols.length) throw thrown("IllegalArgumentException", `Field index ${a.v} is out of range (the row has ${r.cols.length} fields)`, pos);
        return a.v;
    }
    if (typeof a === "string") {
        const i = r.cols.findIndex((c) => c.name === a);
        if (i < 0) throw thrown("IllegalArgumentException", `Field ("${a}") is not contained in Row (${r.cols.map((c) => c.key).join(", ")})`, pos);
        return i;
    }
    throw compileErr(`incompatible types: ${tn(a)} cannot be converted to Field<?>`, pos);
}

/** convert a value to another Java type, like Record.get(field, Class) does */
function convertTo(v: Val, cls: string, pos: Pos): Val {
    if (v === null) return null;
    const n = isNum(v) ? v.v : typeof v === "string" ? Number(v) : NaN;
    switch (cls) {
        case "String":
            return str(v);
        case "Integer":
            return Number.isNaN(n) ? thrownConv(v, cls, pos) : I(Math.trunc(n), true);
        case "Long":
            return Number.isNaN(n) ? thrownConv(v, cls, pos) : L(Math.trunc(n), true);
        case "Double":
            return Number.isNaN(n) ? thrownConv(v, cls, pos) : D(n, true);
        case "BigDecimal":
            return Number.isNaN(n) ? thrownConv(v, cls, pos) : DEC(n);
    }
    throw unsupported(`Converting to ${cls} is not supported here. Use String, Integer, Long, Double or BigDecimal.`, pos);
}
const thrownConv = (v: Val, cls: string, pos: Pos): never => {
    throw thrown("DataTypeException", `Cannot convert from ${str(v)} (${tn(v)}) to class java.lang.${cls}`, pos);
};

/** Record.into(Class) and fetchInto(Class) for one record */
function mapRecord(ip: Interp, r: Rec, a: Val, pos: Pos): Val {
    if (!(a instanceof ClassRef)) throw compileErr(`incompatible types: ${tn(a)} cannot be converted to Class<? extends E>`, pos);
    const name = a.name;
    const decl = ip.userRecord(name);
    if (decl) {
        const vals = decl.map((c) => {
            const i = r.cols.findIndex((x) => camel(x.name).toLowerCase() === c.name.toLowerCase() || x.name.toLowerCase() === c.name.toLowerCase());
            if (i < 0) return null;
            const v = r.vals[i];
            return c.type === "String" && v !== null && typeof v !== "string" ? str(v) : v;
        });
        return new DtoObj(name, decl.map((c) => c.name), vals);
    }
    const def = TABLE_DEFS.find((t) => t.record === name);
    if (def) {
        const cols = allColumns(tref(def)).map(rcolOf);
        const vals = cols.map((c) => {
            const i = r.cols.findIndex((x) => x.name === c.name);
            return i < 0 ? null : r.vals[i];
        });
        return new Rec(cols, vals, def, r.ctx, true);
    }
    if (["String", "Integer", "Long", "Double", "BigDecimal"].includes(name)) {
        if (r.cols.length !== 1) throw thrown("MappingException", `Cannot map a record of ${r.cols.length} fields to ${name}. Select exactly one field.`, pos);
        return convertTo(r.vals[0], name, pos);
    }
    throw unsupported(`Mapping to ${name} is not supported here. Use a record that you declare yourself, or one of the generated records.`, pos);
}

// ---------- running SQL ----------

function sqliteDetail(msg: string): string {
    const m = msg.replace(/^.*?Error:\s*/, "");
    let r: RegExpExecArray | null;
    if (/FOREIGN KEY/i.test(m)) return "[SQLITE_CONSTRAINT_FOREIGNKEY] A foreign key constraint failed (FOREIGN KEY constraint failed)";
    if ((r = /NOT NULL constraint failed: (.*)/i.exec(m))) return `[SQLITE_CONSTRAINT_NOTNULL] A NOT NULL constraint failed (NOT NULL constraint failed: ${r[1]})`;
    if ((r = /UNIQUE constraint failed: (.*)/i.exec(m))) return `[SQLITE_CONSTRAINT_${/\.ID\b/.test(r[1]) ? "PRIMARYKEY] A PRIMARY KEY" : "UNIQUE] A UNIQUE"} constraint failed (UNIQUE constraint failed: ${r[1]})`;
    return `[SQLITE_ERROR] SQL error or missing database (${m})`;
}

function logEntry(ip: Interp, kind: LogEntry["kind"], render: (rc: RC) => string, extra: Partial<LogEntry>, line: number): { sql: string; cells: (string | number | null)[] } {
    const rc = newRC(false);
    const sql = render(rc);
    const inl = render(newRC(true));
    ip.log.push({ kind, sql, binds: rc.binds.map(literal), inlined: inl, line, ...extra });
    return { sql, cells: rc.binds.map(toCell) };
}

function sqlFail(ip: Interp, sql: string, e: unknown, pos: Pos): JError {
    return thrown("DataAccessException", `SQL [${sql}]; ${sqliteDetail((e as Error).message ?? String(e))}`, pos);
}

/** run a statement that reads rows (SELECT, or INSERT ... RETURNING) */
function queryRows(ip: Interp, kind: LogEntry["kind"], render: (rc: RC) => string, line: number, pos: Pos): Table {
    const entry = logEntry(ip, kind, render, {}, line);
    const last = ip.log[ip.log.length - 1];
    try {
        const t = ip.db.query(entry.sql, entry.cells);
        last.rows = t;
        if (kind === "select" || kind === "plain") ip.lastRows = t;
        return t;
    } catch (e) {
        last.note = "failed";
        throw sqlFail(ip, entry.sql, e, pos);
    }
}
/** run a statement that changes rows */
function runStatement(ip: Interp, kind: LogEntry["kind"], render: (rc: RC) => string, line: number, pos: Pos, note?: string): number {
    const entry = logEntry(ip, kind, render, { note }, line);
    const last = ip.log[ip.log.length - 1];
    try {
        const n = ip.db.run(entry.sql, entry.cells);
        last.affected = n;
        return n;
    } catch (e) {
        last.note = "failed";
        throw sqlFail(ip, entry.sql, e, pos);
    }
}

function selectFields(s: SelectState): Node[] {
    return s.fields ?? [...s.from, ...s.joins.map((j) => j.t)].flatMap(allColumns);
}

function execSelect(ip: Interp, q: SelectQ, pos: Pos): Res {
    q.used = true;
    if (q.s.offset !== undefined && q.s.limit === undefined) throw unsupported("offset(...) without limit(...) is not supported here. Write limit(n).offset(m).", pos);
    if (q.stage === S_ON) throw compileErr("cannot find symbol", pos, ["  symbol:   method fetch()", "  location: interface SelectOnStep<Record>"]);
    const t = queryRows(ip, "select", (rc) => renderSelect(q.s, rc), q.line, pos);
    const cols = selectFields(q.s).map(rcolOf);
    return new Res(cols, t.rows.map((r) => new Rec(cols, r.map((c, i) => toVal(c, cols[i].jt, cols[i].real)), q.recDef, q.ctx, true)));
}

/** plain SQL: the result columns take their Java type from the values */
function execPlain(ip: Interp, q: PlainQ, pos: Pos): Res {
    q.used = true;
    const node: Node = { n: "raw", sql: q.sql, args: q.args };
    const t = queryRows(ip, "plain", (rc) => renderNode(node, rc), q.line, pos);
    const cols: RCol[] = t.columns.map((name, i) => {
        const vals = t.rows.map((r) => r[i]).filter((v) => v !== null);
        const jt: JT = vals.length === 0 ? "Object" : vals.every((v) => typeof v === "string") ? "String" : vals.every((v) => typeof v === "number" && Number.isInteger(v)) ? "Integer" : vals.every((v) => typeof v === "number") ? "Double" : "Object";
        return { name, jt, key: `"${name}"` };
    });
    return new Res(cols, t.rows.map((r) => new Rec(cols, r.map((c, i) => toVal(c, cols[i].jt, cols[i].real)), null, q.ctx, true)));
}

function resultOf(ip: Interp, q: AnyQuery, pos: Pos): Res {
    if (q instanceof SelectQ) return execSelect(ip, q, pos);
    if (q instanceof PlainQ) return execPlain(ip, q, pos);
    if (q instanceof InsertQ || q instanceof DeleteQ || q instanceof UpdateQ) return execReturning(ip, q, pos);
    throw noSymbol(pos, "method", "fetch()", `class ${q.constructor.name}`);
}

// ---------- fetch methods (shared by every ResultQuery) ----------

function fetchCall(ip: Interp, q: AnyQuery, name: string, a: Val[], pos: Pos): Val | undefined {
    const one = (res: Res, mode: "one" | "single" | "any"): Rec | null => {
        if (res.recs.length > 1 && mode !== "any") throw thrown("TooManyRowsException", "Cursor returned more than one result", pos);
        if (res.recs.length === 0) {
            if (mode === "single") throw thrown("NoDataFoundException", "Cursor returned no rows", pos);
            return null;
        }
        return res.recs[0];
    };
    const value = (res: Res, args: Val[], first: boolean): Val => {
        const i = colIndex(res, args[0], pos);
        const cls = args[1] instanceof ClassRef ? args[1].name : null;
        const rows = res.recs.map((r) => (cls ? convertTo(r.vals[i], cls, pos) : r.vals[i]));
        return first ? rows[0] ?? null : new JList(rows);
    };
    switch (name) {
        case "fetch": {
            const res = resultOf(ip, q, pos);
            if (a.length === 0) return res;
            return value(res, a, false);
        }
        case "fetchOne": {
            const res = resultOf(ip, q, pos);
            if (a.length === 0) return one(res, "one");
            one(res, "one");
            return value(res, a, true);
        }
        case "fetchSingle": {
            const res = resultOf(ip, q, pos);
            if (a.length === 0) return one(res, "single");
            one(res, "single");
            return value(res, a, true);
        }
        case "fetchAny": {
            const res = resultOf(ip, q, pos);
            if (a.length === 0) return one(res, "any");
            return one(res, "any") === null ? null : value(res, a, true);
        }
        case "fetchInto": {
            const res = resultOf(ip, q, pos);
            return new JList(res.recs.map((r) => mapRecord(ip, r, a[0], pos)));
        }
        case "execute":
            if (q instanceof SelectQ || q instanceof PlainQ) return I(resultOf(ip, q, pos).recs.length);
            return undefined;
        case "stream":
        case "fetchStream":
        case "fetchLazy":
        case "fetchMap":
        case "fetchMaps":
        case "fetchGroups":
        case "fetchArray":
        case "fetchSet":
        case "fetchOptional":
            throw unsupported(`${name}() is a real jOOQ method that this game does not run. Use fetch(), fetchOne(), fetchAny() or fetchInto(...).`, pos);
    }
    return undefined;
}

// ---------- SelectQ ----------

const STAGE_NAME: Record<number, string> = {
    [S_SELECT]: "SelectSelectStep",
    [S_ON]: "SelectOnStep",
    [S_FROM]: "SelectJoinStep",
    [S_WHERE]: "SelectConditionStep",
    [S_GROUP]: "SelectHavingStep",
    [S_HAVING]: "SelectHavingConditionStep",
    [S_ORDER]: "SelectSeekStepN",
    [S_LIMIT]: "SelectLimitPercentStep",
    [S_OFFSET]: "SelectForUpdateStep",
};

function newSelect(ip: Interp, ctx: Ctx | null, fields: Fld[] | null, pos: Pos, from?: TableV): SelectQ {
    const q = new SelectQ(ctx, pos.line);
    q.s = emptySelect();
    if (from) {
        q.recDef = from.ref.def;
        q.s.from = [from.ref];
        q.stage = S_FROM;
        q.rtype = from.ref.def.record;
    } else if (fields) {
        q.s.fields = fields.map((f) => f.node);
        q.rtype = fields.length >= 1 && fields.length <= 5 ? `Record${fields.length}<${fields.map((f) => f.jt).join(",")}>` : "Record";
    }
    ip.queries.push(q);
    return q;
}

function conds(ip: Interp, a: Val[], pos: Pos, method: string): Node {
    if (a.length === 0) throw noSuitable(pos, method, a, "SelectConditionStep", [[`${method}(Condition)`, "actual and formal argument lists differ in length"]]);
    let out: Node = { n: "none" };
    for (let i = 0; i < a.length; i++) {
        const v = a[i];
        let n: Node;
        if (v instanceof Cond) n = v.node;
        else if (typeof v === "string") {
            const rest = a.slice(i + 1);
            n = { n: "raw", sql: v, args: unwrapArgs(rest) };
            i = a.length;
        } else throw noSuitable(pos, method, a, "SelectWhereStep", [[`${method}(Condition...)`, `varargs mismatch; ${tn(v)} cannot be converted to Condition`], [`${method}(String)`, `argument mismatch; ${tn(v)} cannot be converted to String`], [`${method}(Boolean)`, `argument mismatch; ${tn(v)} cannot be converted to Boolean`]]);
        out = combine("and", out, n);
    }
    return out;
}

function selectCall(ip: Interp, q: SelectQ, name: string, a: Val[], pos: Pos): Val {
    const sigStr = `${name}(${sig(a)})`;
    const where = () => `interface ${STAGE_NAME[q.stage]}<${q.rtype}>`;
    const deny = () => noSymbol(pos, "method", sigStr, where());
    const s = q.s;
    const tables = (): TableV[] => {
        a.forEach((t) => {
            if (!(t instanceof TableV)) {
                if (t instanceof SelectQ) throw unsupported("A subquery in FROM (a derived table) is not supported here. Join the tables instead.", pos);
                throw compileErr(`incompatible types: ${tn(t)} cannot be converted to TableLike<?>`, pos);
            }
        });
        return a as TableV[];
    };
    switch (name) {
        case "from":
            if (q.stage !== S_SELECT) throw deny();
            s.from = tables().map((t) => t.ref);
            if (!s.from.length) throw noSuitable(pos, "from", a, "SelectFromStep", [["from(TableLike<?>)", "actual and formal argument lists differ in length"]]);
            q.stage = S_FROM;
            return q;
        case "join":
        case "innerJoin":
        case "leftJoin":
        case "leftOuterJoin": {
            if (q.stage !== S_FROM || q.recDef !== null) throw deny();
            const t = tables();
            if (t.length !== 1) throw deny();
            q.pendingJoin = { kind: name.startsWith("left") ? "left outer join" : "join", t: t[0].ref };
            q.stage = S_ON;
            return q;
        }
        case "rightJoin":
        case "fullOuterJoin":
        case "crossJoin":
        case "naturalJoin":
            if (q.stage !== S_FROM) throw deny();
            throw unsupported(`${name} is a real jOOQ method, but this game only runs join() and leftJoin(). SQLite supports other joins only in newer versions, and jOOQ emulates them differently.`, pos);
        case "on": {
            if (q.stage !== S_ON || !q.pendingJoin) throw deny();
            const c = conds(ip, a, pos, "on");
            s.joins.push({ ...q.pendingJoin, on: c });
            q.pendingJoin = null;
            q.stage = S_FROM;
            return q;
        }
        case "using":
        case "onKey":
            if (q.stage !== S_ON) throw deny();
            throw unsupported(`${name}(...) is not run in this game. Write the join condition with on(...).`, pos);
        case "where":
            if (q.stage !== S_FROM) throw deny();
            s.where = conds(ip, a, pos, "where");
            q.stage = S_WHERE;
            q.lastCond = "where";
            return q;
        case "and":
        case "or": {
            const target = q.lastCond === "where" && q.stage === S_WHERE ? "where" : q.lastCond === "having" && q.stage === S_HAVING ? "having" : null;
            if (!target) throw deny();
            const c = conds(ip, a, pos, name);
            const cur = target === "where" ? s.where! : s.having!;
            const next = combine(name, cur, c);
            if (target === "where") s.where = next;
            else s.having = next;
            return q;
        }
        case "andNot": {
            const target = q.lastCond === "where" && q.stage === S_WHERE ? "where" : null;
            if (!target) throw deny();
            s.where = combine("and", s.where!, { n: "not", e: condNode(a[0], pos) });
            return q;
        }
        case "groupBy": {
            if (q.stage !== S_FROM && q.stage !== S_WHERE) throw deny();
            s.groupBy = a.map((f) => {
                if (!(f instanceof Fld)) throw compileErr(`incompatible types: ${tn(f)} cannot be converted to GroupField`, pos);
                return f.node;
            });
            q.stage = S_GROUP;
            return q;
        }
        case "having":
            if (q.stage < S_FROM || q.stage > S_GROUP) throw deny();
            s.having = conds(ip, a, pos, "having");
            q.stage = S_HAVING;
            q.lastCond = "having";
            return q;
        case "orderBy": {
            if (q.stage < S_FROM || q.stage > S_HAVING) throw deny();
            s.orderBy = a.map((o) => {
                if (o instanceof SortF) return o.node;
                if (o instanceof Fld) return o.node;
                throw noSuitable(pos, "orderBy", a, "SelectOrderByStep", [["orderBy(OrderField<?>...)", `varargs mismatch; ${tn(o)} cannot be converted to OrderField<?>`], ["orderBy(Collection<? extends OrderField<?>>)", `argument mismatch; ${tn(o)} cannot be converted to Collection<? extends OrderField<?>>`]]);
            });
            q.stage = S_ORDER;
            return q;
        }
        case "limit":
            if (q.stage < S_FROM || q.stage > S_ORDER) throw deny();
            if (a.length !== 1 || !isNum(a[0]) || a[0].t === "double") throw noSuitable(pos, "limit", a, "SelectLimitStep", [["limit(int)", `argument mismatch; ${sig(a) || "no arguments"} cannot be converted to int`], ["limit(Number)", `argument mismatch; ${sig(a) || "no arguments"} cannot be converted to Number`]]);
            s.limit = a[0];
            q.stage = S_LIMIT;
            return q;
        case "offset":
            if (q.stage < S_FROM || q.stage > S_LIMIT) throw deny();
            if (a.length !== 1 || !isNum(a[0]) || a[0].t === "double") throw noSuitable(pos, "offset", a, "SelectLimitStep", [["offset(int)", `argument mismatch; ${sig(a) || "no arguments"} cannot be converted to int`], ["offset(Number)", `argument mismatch; ${sig(a) || "no arguments"} cannot be converted to Number`]]);
            s.offset = a[0];
            q.stage = S_OFFSET;
            return q;
    }
    const r = queryTerminal(ip, q, name, a, pos, (rc) => renderSelect(s, rc));
    if (r !== undefined) return r;
    throw deny();
}

/** getSQL, getBindValues and the fetch family */
function queryTerminal(ip: Interp, q: AnyQuery, name: string, a: Val[], pos: Pos, render: (rc: RC) => string): Val | undefined {
    if (q instanceof SelectQ && q.stage === S_ON) return undefined;
    if (name === "getSQL") {
        q.used = true;
        const inline = a[0] instanceof ParamTypeV && a[0].name === "INLINED";
        return render(newRC(inline));
    }
    if (name === "getBindValues") {
        q.used = true;
        const rc = newRC(false);
        render(rc);
        return new JList(rc.binds);
    }
    if (name === "toString" || name === "formatSQL") throw unsupported("jOOQ prints a query over several lines here. This game shows the SQL in the SQL tab instead. Use getSQL() to print it.", pos);
    return fetchCall(ip, q, name, a, pos);
}

// ---------- insert, update, delete ----------

function checkVal(pos: Pos, owner: string, f: Fld, v: Val) {
    if (v instanceof Fld) {
        if (!sameJt(f.jt, v.jt)) throw badSet(pos, owner, f, v);
        return;
    }
    if (!fits(f.jt, v)) throw badSet(pos, owner, f, v);
}
function colOf(q: { table: TRef }, f: Val, pos: Pos): ColDef {
    if (!(f instanceof Fld) || f.node.n !== "col") throw compileErr(`incompatible types: ${tn(f)} cannot be converted to Field<T>`, pos);
    const t = f.node.t;
    if (t.def !== q.table.def) throw compileErr(`incompatible types: ${tn(f)} cannot be converted to Field<?>`, pos, [`  (${q.table.def.name} has no column ${t.def.name}.${f.node.col.name})`]);
    return f.node.col;
}
function returningOf(q: { table: TRef; returning: null | { cols: ColDef[]; typed: boolean } }, name: string, a: Val[], pos: Pos) {
    const cols = a.length ? a.map((f) => colOf(q, f, pos)) : q.table.def.cols;
    q.returning = { cols, typed: name === "returning" };
}

function renderInsert(q: InsertQ, rc: RC): string {
    const t = `"${q.table.def.name}"`;
    let sql = `insert into ${t}`;
    if (!q.cols.length) sql += " default values";
    else sql += ` (${q.cols.map((c) => `"${c.name}"`).join(", ")}) values ${q.rows.map((r) => `(${r.map((v) => renderNode({ n: "val", v }, rc)).join(", ")})`).join(", ")}`;
    if (q.returning) sql += ` returning ${q.returning.cols.map((c) => `${t}."${c.name}"`).join(", ")}`;
    return sql;
}
function renderUpdate(q: UpdateQ, rc: RC): string {
    let sql = `update "${q.table.def.name}" set ${q.sets.map((s) => `"${s.col.name}" = ${renderNode(s.value, rc)}`).join(", ")}`;
    const w = q.where ? renderNode(q.where, rc) : "";
    if (w) sql += ` where ${w}`;
    if (q.returning) sql += ` returning ${q.returning.cols.map((c) => `"${q.table.def.name}"."${c.name}"`).join(", ")}`;
    return sql;
}
function renderDelete(q: DeleteQ, rc: RC): string {
    let sql = `delete from "${q.table.def.name}"`;
    const w = q.where ? renderNode(q.where, rc) : "";
    if (w) sql += ` where ${w}`;
    if (q.returning) sql += ` returning ${q.returning.cols.map((c) => `"${q.table.def.name}"."${c.name}"`).join(", ")}`;
    return sql;
}

function execReturning(ip: Interp, q: InsertQ | UpdateQ | DeleteQ, pos: Pos): Res {
    q.used = true;
    if (!q.returning) throw noSymbol(pos, "method", "fetch()", `interface ${q instanceof InsertQ ? "InsertSetMoreStep" : q instanceof UpdateQ ? "UpdateConditionStep" : "DeleteConditionStep"}<${q.table.def.record}>`);
    const kind = q instanceof InsertQ ? "insert" : q instanceof UpdateQ ? "update" : "delete";
    const render = (rc: RC) => (q instanceof InsertQ ? renderInsert(q, rc) : q instanceof UpdateQ ? renderUpdate(q, rc) : renderDelete(q, rc));
    const t = queryRows(ip, kind, render, q.line, pos);
    ip.log[ip.log.length - 1].affected = t.rows.length;
    const def = q.returning.typed ? q.table.def : null;
    const cols = q.returning.cols.map((c) => rcolOf({ n: "col", t: q.table, col: c }));
    return new Res(cols, t.rows.map((r) => new Rec(cols, r.map((c, i) => toVal(c, cols[i].jt, cols[i].real)), def, q.ctx, true)));
}

function execStatement(ip: Interp, q: InsertQ | UpdateQ | DeleteQ, pos: Pos): Val {
    q.used = true;
    if (q.returning) return I(execReturning(ip, q, pos).recs.length);
    if (q instanceof InsertQ) return I(runStatement(ip, "insert", (rc) => renderInsert(q, rc), q.line, pos));
    if (q instanceof UpdateQ) {
        if (!q.sets.length) throw thrown("DataAccessException", "UPDATE statement has no SET clause", pos);
        const noWhere = !q.where || q.where.n === "none";
        return I(runStatement(ip, "update", (rc) => renderUpdate(q, rc), q.line, pos, noWhere ? "No where clause: every row of the table is updated. (jOOQ only logs this at DEBUG level.)" : undefined));
    }
    const noWhere = !q.where || q.where.n === "none";
    return I(runStatement(ip, "delete", (rc) => renderDelete(q, rc), q.line, pos, noWhere ? "No where clause: every row of the table is deleted. (jOOQ only logs this at DEBUG level.)" : undefined));
}

function insertCall(ip: Interp, q: InsertQ, name: string, a: Val[], pos: Pos): Val {
    const owner = q.fixed ? `InsertValuesStep${q.cols.length}` : "InsertSetStep";
    switch (name) {
        case "set": {
            if (q.fixed) throw noSymbol(pos, "method", `set(${sig(a)})`, `interface InsertValuesStep${q.cols.length}<${q.table.def.record},${q.cols.map((c) => c.jt).join(",")}>`);
            if (a.length !== 2) throw noSuitable(pos, "set", a, "InsertSetStep", [["<T>set(Field<T>,T)", "cannot infer type-variable(s) T\n        (actual and formal argument lists differ in length)"]]);
            const col = colOf(q, a[0], pos);
            checkVal(pos, "InsertSetStep", a[0] as Fld, a[1]);
            if (a[1] instanceof Fld) throw unsupported("Using another field as a value in insert...set(...) is not supported here.", pos);
            if (!q.current) {
                q.current = [];
                q.rows.push(q.current);
            }
            let i = q.cols.indexOf(col);
            if (i < 0) {
                if (q.rows.length > 1) throw unsupported("Every row of a multi-row insert must set the same columns.", pos);
                q.cols.push(col);
                i = q.cols.length - 1;
            }
            q.current[i] = a[1];
            return q;
        }
        case "newRecord":
            if (!q.current) throw noSymbol(pos, "method", "newRecord()", "interface InsertSetStep");
            q.current = null;
            return q;
        case "columns": {
            q.cols = a.map((f) => colOf(q, f, pos));
            q.fixed = true;
            return q;
        }
        case "values": {
            if (!q.fixed) throw noSymbol(pos, "method", `values(${sig(a)})`, `interface InsertSetStep<${q.table.def.record}>`);
            const T = q.cols.map((c) => c.jt);
            const own = `values(${T.join(",")})`;
            const fieldsSig = `values(${T.map((t) => `Field<${t}>`).join(",")})`;
            if (a.length !== q.cols.length) {
                throw noSuitable(pos, "values", a, owner, [
                    [own, "actual and formal argument lists differ in length"],
                    [fieldsSig, "actual and formal argument lists differ in length"],
                    ["values(Collection<?>)", "actual and formal argument lists differ in length"],
                ]);
            }
            const bad = a.findIndex((v, i) => !fits(T[i], v));
            if (bad >= 0) {
                throw noSuitable(pos, "values", a, owner, [
                    [own, `argument mismatch; ${tn(a[bad])} cannot be converted to ${T[bad]}`],
                    [fieldsSig, `argument mismatch; ${tn(a[bad])} cannot be converted to Field<${T[bad]}>`],
                ]);
            }
            q.rows.push([...a]);
            return q;
        }
        case "returning":
        case "returningResult":
            returningOf(q, name, a, pos);
            return q;
        case "execute":
            return execStatement(ip, q, pos);
    }
    const r = queryTerminal(ip, q, name, a, pos, (rc) => renderInsert(q, rc));
    if (r !== undefined) return r;
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, `interface ${owner}`);
}

function updateCall(ip: Interp, q: UpdateQ, name: string, a: Val[], pos: Pos): Val {
    const hasWhere = q.where !== null;
    switch (name) {
        case "set": {
            if (hasWhere) throw noSymbol(pos, "method", `set(${sig(a)})`, `interface UpdateConditionStep<${q.table.def.record}>`);
            if (a.length !== 2) throw noSuitable(pos, "set", a, "UpdateSetStep", [["<T>set(Field<T>,T)", "actual and formal argument lists differ in length"]]);
            const col = colOf(q, a[0], pos);
            checkVal(pos, "UpdateSetStep", a[0] as Fld, a[1]);
            q.sets.push({ col, value: asNode(a[1]) });
            return q;
        }
        case "where":
            if (hasWhere) throw noSymbol(pos, "method", `where(${sig(a)})`, `interface UpdateConditionStep<${q.table.def.record}>`);
            if (!q.sets.length) throw noSymbol(pos, "method", `where(${sig(a)})`, `interface UpdateSetFirstStep<${q.table.def.record}>`);
            q.where = conds(ip, a, pos, "where");
            return q;
        case "and":
        case "or":
            if (!hasWhere) throw noSymbol(pos, "method", `${name}(${sig(a)})`, `interface UpdateSetMoreStep<${q.table.def.record}>`);
            q.where = combine(name, q.where!, conds(ip, a, pos, name));
            return q;
        case "returning":
        case "returningResult":
            returningOf(q, name, a, pos);
            return q;
        case "execute":
            return execStatement(ip, q, pos);
    }
    const r = queryTerminal(ip, q, name, a, pos, (rc) => renderUpdate(q, rc));
    if (r !== undefined) return r;
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, `interface ${hasWhere ? "UpdateConditionStep" : "UpdateSetMoreStep"}<${q.table.def.record}>`);
}

function deleteCall(ip: Interp, q: DeleteQ, name: string, a: Val[], pos: Pos): Val {
    const hasWhere = q.where !== null;
    switch (name) {
        case "where":
            if (hasWhere) throw noSymbol(pos, "method", `where(${sig(a)})`, `interface DeleteConditionStep<${q.table.def.record}>`);
            q.where = conds(ip, a, pos, "where");
            return q;
        case "and":
        case "or":
            if (!hasWhere) throw noSymbol(pos, "method", `${name}(${sig(a)})`, `interface DeleteUsingStep<${q.table.def.record}>`);
            q.where = combine(name, q.where!, conds(ip, a, pos, name));
            return q;
        case "returning":
        case "returningResult":
            returningOf(q, name, a, pos);
            return q;
        case "execute":
            return execStatement(ip, q, pos);
    }
    const r = queryTerminal(ip, q, name, a, pos, (rc) => renderDelete(q, rc));
    if (r !== undefined) return r;
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, `interface ${hasWhere ? "DeleteConditionStep" : "DeleteUsingStep"}<${q.table.def.record}>`);
}

// ---------- fields, conditions, tables ----------

const CMP: Record<string, "=" | "<>" | ">" | ">=" | "<" | "<="> = { eq: "=", equal: "=", ne: "<>", notEqual: "<>", gt: ">", greaterThan: ">", ge: ">=", greaterOrEqual: ">=", lt: "<", lessThan: "<", le: "<=", lessOrEqual: "<=" };

function fieldCall(ip: Interp, f: Fld, name: string, a: Val[], pos: Pos): Val {
    const where = `interface ${f.node.n === "col" ? `TableField<${f.node.t.def.record},${f.jt}>` : `Field<${f.jt}>`}`;
    const needOne = (m: string) => {
        if (a.length !== 1) throw noSuitable(pos, m, a, "Field", [[`${m}(${f.jt})`, "actual and formal argument lists differ in length"], [`${m}(Field<${f.jt}>)`, "actual and formal argument lists differ in length"]]);
    };
    if (CMP[name]) {
        needOne(name);
        if (a[0] === null) {
            if (name === "eq" || name === "equal") return new Cond({ n: "isnull", e: f.node, neg: false });
            if (name === "ne" || name === "notEqual") return new Cond({ n: "isnull", e: f.node, neg: true });
        }
        return new Cond({ n: "cmp", op: CMP[name], l: f.node, r: rhs(pos, name, f, a[0]) });
    }
    switch (name) {
        case "like":
        case "notLike": {
            needOne(name);
            const x = a[0];
            if (typeof x !== "string" && !(x instanceof Fld && x.jt === "String")) {
                throw noSuitable(pos, name, a, "Field", [[`${name}(String)`, `argument mismatch; ${tn(x)} cannot be converted to String`], [`${name}(Field<String>)`, `argument mismatch; ${tn(x)} cannot be converted to Field<String>`]]);
            }
            return new Cond({ n: "like", l: f.node, r: asNode(x), neg: name === "notLike" });
        }
        case "in":
        case "notIn": {
            const neg = name === "notIn";
            if (a.length === 1 && a[0] instanceof SelectQ) {
                a[0].used = true;
                const fl = a[0].s.fields;
                if (!fl || fl.length !== 1 || !sameJt(f.jt, nodeJt(fl[0]))) throw noSuitable(pos, name, a, "Field", [[`${name}(Select<? extends Record1<${f.jt}>>)`, `argument mismatch; ${tn(a[0])} cannot be converted to Select<? extends Record1<${f.jt}>>`]]);
                return new Cond({ n: "in", l: f.node, items: [], q: a[0].s, neg });
            }
            const items = a.length === 1 && a[0] instanceof JList ? a[0].items : a;
            const bad = items.find((v) => (v instanceof Fld ? !sameJt(f.jt, v.jt) : !fits(f.jt, v)));
            if (bad !== undefined) {
                throw noSuitable(pos, name, a, "Field", [
                    [`${name}(${f.jt}...)`, `varargs mismatch; ${tn(bad)} cannot be converted to ${f.jt}`],
                    [`${name}(Field<?>...)`, `varargs mismatch; ${tn(bad)} cannot be converted to Field<?>`],
                    [`${name}(Collection<?>)`, `argument mismatch; ${tn(bad)} cannot be converted to Collection<?>`],
                ]);
            }
            return new Cond({ n: "in", l: f.node, items: items.map(asNode), neg });
        }
        case "between":
        case "notBetween": {
            needOne(name);
            return new BetweenStep(f.node, rhs(pos, name, f, a[0]));
        }
        case "isNull":
        case "isNotNull":
            if (a.length) throw noSuitable(pos, name, a, "Field", [[`${name}()`, "actual and formal argument lists differ in length"]]);
            return new Cond({ n: "isnull", e: f.node, neg: name === "isNotNull" });
        case "asc":
        case "desc":
            return new SortF({ n: "sort", e: f.node, dir: name });
        case "as": {
            if (typeof a[0] !== "string") throw noSuitable(pos, "as", a, "Field", [["as(String)", `argument mismatch; ${tn(a[0])} cannot be converted to String`]]);
            return new Fld({ n: "alias", e: f.node, name: a[0] }, f.jt);
        }
        case "plus":
        case "add":
        case "minus":
        case "sub":
        case "times":
        case "mul":
        case "div": {
            needOne(name);
            if (f.jt !== "Integer" && f.jt !== "Long" && f.jt !== "Double" && f.jt !== "BigDecimal") throw noSymbol(pos, "method", `${name}(${sig(a)})`, where);
            const op = name === "plus" || name === "add" ? "+" : name === "minus" || name === "sub" ? "-" : name === "div" ? "/" : "*";
            return new Fld({ n: "bin", op, l: f.node, r: rhs(pos, name, f, a[0]) }, f.jt);
        }
        case "getName":
            return f.node.n === "col" ? f.node.col.name : f.node.n === "alias" ? f.node.name : renderNode(f.node, newRC(true));
        case "contains":
        case "startsWith":
        case "endsWith":
        case "likeIgnoreCase":
        case "containsIgnoreCase":
            throw unsupported(`${name}(...) is a real jOOQ method. This game runs like(...) instead, for example like("A%"). jOOQ renders ${name} with extra escape code that differs between databases.`, pos);
    }
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, where);
}

function condCall(c: Cond, name: string, a: Val[], pos: Pos): Val {
    switch (name) {
        case "and":
        case "or": {
            if (a.length !== 1) throw noSuitable(pos, name, a, "Condition", [[`${name}(Condition)`, "actual and formal argument lists differ in length"]]);
            if (typeof a[0] === "string") return new Cond(combine(name, c.node, { n: "raw", sql: a[0], args: [] }));
            if (!(a[0] instanceof Cond)) throw noSuitable(pos, name, a, "Condition", [[`${name}(Condition)`, `argument mismatch; ${tn(a[0])} cannot be converted to Condition`], [`${name}(Field<Boolean>)`, `argument mismatch; ${tn(a[0])} cannot be converted to Field<Boolean>`]]);
            return new Cond(combine(name, c.node, a[0].node));
        }
        case "andNot":
            return new Cond(combine("and", c.node, { n: "not", e: condNode(a[0], pos) }));
        case "orNot":
            return new Cond(combine("or", c.node, { n: "not", e: condNode(a[0], pos) }));
        case "not":
            return new Cond({ n: "not", e: c.node });
    }
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, "interface Condition");
}

function tableCall(ip: Interp, t: TableV, name: string, a: Val[], pos: Pos): Val {
    if (name === "$field") {
        const col = t.ref.def.cols.find((c) => c.name === a[0]);
        if (!col) throw noSymbol(pos, "variable", String(a[0]), `variable ${t.ref.alias ? "alias" : t.ref.def.name} of type ${t.ref.def.cls}`);
        return colFld(t.ref, col);
    }
    if (name === "as") {
        if (typeof a[0] !== "string") throw noSuitable(pos, "as", a, "Table", [["as(String)", `argument mismatch; ${tn(a[0])} cannot be converted to String`]]);
        return new TableV({ def: t.ref.def, alias: a[0] });
    }
    if (name === "getName") return t.ref.def.name;
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, `class ${t.ref.def.cls}`);
}

// ---------- records and results ----------

function recCall(ip: Interp, r: Rec, name: string, a: Val[], pos: Pos): Val {
    const need = (n: number) => {
        if (a.length < n) throw compileErr(`method ${name} in interface Record cannot be applied to given types;`, pos, ["  reason: actual and formal argument lists differ in length"]);
    };
    switch (name) {
        case "get":
        case "getValue": {
            need(1);
            const i = colIndex(r, a[0], pos);
            return a[1] instanceof ClassRef ? convertTo(r.vals[i], a[1].name, pos) : r.vals[i];
        }
        case "set": {
            need(2);
            const i = colIndex(r, a[0], pos);
            if (a[0] instanceof Fld) {
                if (!fits(a[0].jt, a[1])) throw badSetRecord(pos, a[0], a[1]);
            }
            r.vals[i] = a[1];
            r.changed.add(i);
            return null;
        }
        case "size":
            return I(r.cols.length);
        case "into":
            return mapRecord(ip, r, a[0], pos);
        case "changed": {
            if (a.length === 0) return r.changed.size > 0;
            return r.changed.has(colIndex(r, a[0], pos));
        }
        case "toString":
            return str(r);
        case "value1":
        case "value2":
        case "value3":
        case "value4":
        case "value5": {
            const i = Number(name.slice(5)) - 1;
            if (i >= r.cols.length) throw noSymbol(pos, "method", `${name}()`, `interface Record${r.cols.length}`);
            return r.vals[i];
        }
        case "store":
        case "insert":
        case "update":
        case "delete":
        case "refresh":
            return recordCrud(ip, r, name, pos);
    }
    // generated getters and setters: getName(), setName("x")
    const m = /^(get|set)([A-Z][A-Za-z0-9]*)$/.exec(name);
    if (m && r.def) {
        const col = r.def.cols.findIndex((c) => pascal(c.name) === m[2]);
        if (col >= 0) {
            const def = r.def.cols[col];
            if (m[1] === "get") {
                if (a.length) throw compileErr(`method ${name} in class ${r.def.record} cannot be applied to given types;`, pos, ["  required: no arguments", `  found:    ${sig(a)}`, "  reason: actual and formal argument lists differ in length"]);
                return r.vals[col];
            }
            if (a.length !== 1) throw compileErr(`method ${name} in class ${r.def.record} cannot be applied to given types;`, pos, [`  required: ${def.jt}`, `  found:    ${sig(a) || "no arguments"}`, "  reason: actual and formal argument lists differ in length"]);
            if (!fits(def.jt, a[0])) throw compileErr(`incompatible types: ${tn(a[0])} cannot be converted to ${def.jt}`, pos);
            r.vals[col] = a[0];
            r.changed.add(col);
            return null;
        }
    }
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, `class ${r.def ? r.def.record : "Record"}`);
}
function badSetRecord(pos: Pos, f: Fld, v: Val): JError {
    return compileErr(`incompatible types: ${tn(v)} cannot be converted to ${f.jt}`, pos);
}

/** store / insert / update / delete / refresh of an UpdatableRecord */
function recordCrud(ip: Interp, r: Rec, name: string, pos: Pos): Val {
    if (!r.def) throw noSymbol(pos, "method", `${name}()`, "interface Record");
    const def = r.def;
    const t = tref(def);
    const pk = def.cols.findIndex((c) => c.pk);
    const line = pos.line;
    const idNode = (): Node => ({ n: "cmp", op: "=", l: { n: "col", t, col: def.cols[pk] }, r: { n: "val", v: r.vals[pk] } });
    const doInsert = (): Val => {
        const changed = [...r.changed].sort((x, y) => x - y);
        const q = new InsertQ(r.ctx, line);
        q.table = t;
        q.cols = changed.map((i) => def.cols[i]);
        q.rows = changed.length ? [changed.map((i) => r.vals[i])] : [];
        const needKey = !r.changed.has(pk);
        if (needKey) q.returning = { cols: [def.cols[pk]], typed: false };
        q.used = true;
        let n = 1;
        if (needKey) {
            const res = execReturning(ip, q, pos);
            r.vals[pk] = res.recs[0].vals[0];
        } else n = runStatement(ip, "insert", (rc) => renderInsert(q, rc), line, pos);
        r.changed.clear();
        r.stored = true;
        return I(n);
    };
    const doUpdate = (): Val => {
        const changed = [...r.changed].filter((i) => i !== pk).sort((x, y) => x - y);
        if (!changed.length) return I(0);
        const q = new UpdateQ(r.ctx, line);
        q.table = t;
        q.sets = changed.map((i) => ({ col: def.cols[i], value: { n: "val", v: r.vals[i] } }));
        q.where = idNode();
        q.used = true;
        const n = runStatement(ip, "update", (rc) => renderUpdate(q, rc), line, pos);
        r.changed.clear();
        return I(n);
    };
    switch (name) {
        case "store":
            return r.stored ? doUpdate() : doInsert();
        case "insert":
            return doInsert();
        case "update":
            return doUpdate();
        case "delete": {
            if (!r.stored) return I(0);
            const q = new DeleteQ(r.ctx, line);
            q.table = t;
            q.where = idNode();
            q.used = true;
            const n = runStatement(ip, "delete", (rc) => renderDelete(q, rc), line, pos);
            r.stored = false;
            return I(n);
        }
        default: {
            // refresh
            const q = newSelect(ip, null, null, pos, new TableV(t));
            q.used = true;
            q.s.where = idNode();
            const res = execSelect(ip, q, pos);
            if (!res.recs.length) throw thrown("NoDataFoundException", "Exactly one row expected for refresh. Record does not exist in database.", pos);
            r.vals = [...res.recs[0].vals];
            r.changed.clear();
            return null;
        }
    }
}

function resCall(ip: Interp, r: Res, name: string, a: Val[], pos: Pos): Val {
    switch (name) {
        case "size":
            return I(r.recs.length);
        case "isEmpty":
            return r.recs.length === 0;
        case "isNotEmpty":
            return r.recs.length > 0;
        case "get": {
            if (!isNum(a[0])) throw compileErr(`incompatible types: ${tn(a[0])} cannot be converted to int`, pos);
            if (a[0].v < 0 || a[0].v >= r.recs.length) throw thrown("IndexOutOfBoundsException", `Index ${a[0].v} out of bounds for length ${r.recs.length}`, pos);
            return r.recs[a[0].v];
        }
        case "getValue": {
            if (!isNum(a[0])) throw compileErr(`incompatible types: ${tn(a[0])} cannot be converted to int`, pos);
            if (a[0].v < 0 || a[0].v >= r.recs.length) throw thrown("IndexOutOfBoundsException", `Index ${a[0].v} out of bounds for length ${r.recs.length}`, pos);
            return recCall(ip, r.recs[a[0].v], "get", a.slice(1), pos);
        }
        case "getValues": {
            const i = colIndex(r, a[0], pos);
            return new JList(r.recs.map((x) => (a[1] instanceof ClassRef ? convertTo(x.vals[i], a[1].name, pos) : x.vals[i])));
        }
        case "forEach": {
            const f = a[0];
            if (!(f instanceof Lambda)) throw compileErr(`incompatible types: ${tn(f)} cannot be converted to Consumer<? super Record>`, pos);
            for (const x of [...r.recs]) ip.callLambda(f, [x]);
            return null;
        }
        case "map": {
            const f = a[0];
            if (!(f instanceof Lambda)) throw compileErr(`incompatible types: ${tn(f)} cannot be converted to RecordMapper<? super Record,E>`, pos);
            return new JList(r.recs.map((x) => ip.callLambda(f, [x])));
        }
        case "into":
            return new JList(r.recs.map((x) => mapRecord(ip, x, a[0], pos)));
        case "format":
        case "toString":
            return str(r);
        case "intoMap":
        case "intoGroups":
        case "intoArray":
        case "intoMaps":
        case "stream":
        case "formatJSON":
        case "formatCSV":
        case "formatXML":
            throw unsupported(`${name}() is a real jOOQ method that this game does not run. Loop over the result with a for loop, or use format().`, pos);
    }
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, "interface Result<Record>");
}

// ---------- DSLContext ----------

function asCtx(ip: Interp, v: Val): Ctx | null {
    return v instanceof Ctx ? v : null;
}

function selectArgs(a: Val[], pos: Pos, method: string): Fld[] {
    return a.map((x) => {
        if (x instanceof Fld) return x;
        if (x instanceof TableV) throw unsupported("Selecting a whole table (select(CUSTOMER)) is not supported here. Use selectFrom(CUSTOMER) or list the columns.", pos);
        throw noSuitable(pos, method, a, "DSLContext", [[`${method}(SelectFieldOrAsterisk...)`, `varargs mismatch; ${tn(x)} cannot be converted to SelectFieldOrAsterisk`], [`${method}(Collection<? extends SelectFieldOrAsterisk>)`, `argument mismatch; ${tn(x)} cannot be converted to Collection<? extends SelectFieldOrAsterisk>`]]);
    });
}

function plainQuery(ip: Interp, ctx: Ctx | null, a: Val[], pos: Pos): PlainQ {
    if (typeof a[0] !== "string") throw compileErr(`incompatible types: ${tn(a[0])} cannot be converted to String`, pos);
    const q = new PlainQ(ctx, pos.line);
    q.sql = a[0];
    q.args = unwrapArgs(a.slice(1));
    ip.queries.push(q);
    return q;
}

function runTransaction(ip: Interp, ctx: Ctx, a: Val[], pos: Pos, result: boolean): Val {
    const f = a[0];
    if (!(f instanceof Lambda)) throw compileErr(`incompatible types: ${tn(f)} cannot be converted to TransactionalRunnable`, pos);
    const depth = ip.txDepth;
    const sp = `jOOQ_${depth}`;
    const step = (text: string, sql: string) => {
        ip.log.push({ kind: "tx", sql: text, binds: [], inlined: sql, line: pos.line });
        ip.db.exec(sql);
    };
    step(depth === 0 ? "begin transaction (JDBC: setAutoCommit(false))" : `begin nested transaction (savepoint ${sp})`, depth === 0 ? "BEGIN" : `SAVEPOINT ${sp}`);
    ip.txDepth++;
    let out: Val;
    try {
        out = ip.callLambda(f, [new Cfg(new Ctx(ctx.conn, true))]);
    } catch (e) {
        ip.txDepth--;
        if (e instanceof JError && e.kind === "runtime") {
            if (depth === 0) step("rollback (JDBC: rollback())", "ROLLBACK");
            else {
                step(`rollback to savepoint ${sp}`, `ROLLBACK TO ${sp}`);
                ip.db.exec(`RELEASE ${sp}`);
            }
        }
        throw e;
    }
    ip.txDepth--;
    if (depth === 0) step("commit (JDBC: commit())", "COMMIT");
    else step(`release savepoint ${sp}`, `RELEASE ${sp}`);
    return result ? out : null;
}

function ctxCall(ip: Interp, ctx: Ctx, name: string, a: Val[], pos: Pos): Val {
    const line = pos.line;
    switch (name) {
        case "select":
            return newSelect(ip, ctx, a.length ? selectArgs(a, pos, "select") : null, pos);
        case "selectDistinct": {
            const q = newSelect(ip, ctx, a.length ? selectArgs(a, pos, "selectDistinct") : null, pos);
            q.s.distinct = true;
            return q;
        }
        case "selectOne":
            return newSelect(ip, ctx, [new Fld({ n: "inline", v: I(1) }, "Integer")], pos);
        case "selectCount":
            return newSelect(ip, ctx, [new Fld({ n: "fn", name: "count", args: [] }, "Integer")], pos);
        case "selectFrom": {
            if (a.length !== 1 || !(a[0] instanceof TableV)) throw noSuitable(pos, "selectFrom", a, "DSLContext", [["<R>selectFrom(TableLike<R>)", `argument mismatch; ${sig(a) || "no arguments"} cannot be converted to TableLike<R>`]]);
            return newSelect(ip, ctx, null, pos, a[0]);
        }
        case "insertInto": {
            const t = a[0];
            if (!(t instanceof TableV)) throw noSuitable(pos, "insertInto", a, "DSLContext", [["<R>insertInto(Table<R>)", `argument mismatch; ${tn(t)} cannot be converted to Table<R>`]]);
            const q = new InsertQ(ctx, line);
            q.table = t.ref;
            if (a.length > 1) {
                q.cols = a.slice(1).map((f) => colOf(q, f, pos));
                q.fixed = true;
            }
            ip.queries.push(q);
            return q;
        }
        case "update":
        case "deleteFrom": {
            const t = a[0];
            if (!(t instanceof TableV) || a.length !== 1) throw noSuitable(pos, name, a, "DSLContext", [[`<R>${name}(Table<R>)`, `argument mismatch; ${sig(a) || "no arguments"} cannot be converted to Table<R>`]]);
            const q = name === "update" ? new UpdateQ(ctx, line) : new DeleteQ(ctx, line);
            q.table = t.ref;
            ip.queries.push(q);
            return q;
        }
        case "fetch": {
            const x = a[0];
            if (x instanceof TableV) {
                const q = newSelect(ip, ctx, null, pos, x);
                if (a.length > 1) q.s.where = conds(ip, a.slice(1), pos, "fetch");
                return execSelect(ip, q, pos);
            }
            if (x instanceof SelectQ) return execSelect(ip, x, pos);
            if (typeof x === "string") return execPlain(ip, plainQuery(ip, ctx, a, pos), pos);
            throw noSuitable(pos, "fetch", a, "DSLContext", [["fetch(ResultQuery<R>)", `argument mismatch; ${tn(x)} cannot be converted to ResultQuery<R>`], ["fetch(String)", `argument mismatch; ${tn(x)} cannot be converted to String`], ["fetch(Table<R>)", `argument mismatch; ${tn(x)} cannot be converted to Table<R>`]]);
        }
        case "fetchOne":
        case "fetchSingle":
        case "fetchAny": {
            const x = a[0];
            let q: AnyQuery;
            if (x instanceof TableV) {
                const sq = newSelect(ip, ctx, null, pos, x);
                if (a.length > 1) sq.s.where = conds(ip, a.slice(1), pos, name);
                q = sq;
            } else if (x instanceof SelectQ) q = x;
            else if (typeof x === "string") q = plainQuery(ip, ctx, a, pos);
            else throw noSuitable(pos, name, a, "DSLContext", [[`${name}(ResultQuery<R>)`, `argument mismatch; ${tn(x)} cannot be converted to ResultQuery<R>`], [`${name}(Table<R>)`, `argument mismatch; ${tn(x)} cannot be converted to Table<R>`]]);
            return fetchCall(ip, q, name, [], pos) as Val;
        }
        case "resultQuery":
            return plainQuery(ip, ctx, a, pos);
        case "fetchCount": {
            const x = a[0];
            const tv = x instanceof TableV ? x : null;
            if (!tv && !(x instanceof SelectQ)) throw noSuitable(pos, "fetchCount", a, "DSLContext", [["fetchCount(Table<?>)", `argument mismatch; ${tn(x)} cannot be converted to Table<?>`], ["fetchCount(Select<?>)", `argument mismatch; ${tn(x)} cannot be converted to Select<?>`]]);
            const q = newSelect(ip, ctx, [new Fld({ n: "fn", name: "count", args: [] }, "Integer")], pos);
            if (tv) {
                q.s.from = [tv.ref];
                if (a.length > 1) q.s.where = conds(ip, a.slice(1), pos, "fetchCount");
            } else throw unsupported("fetchCount(select) is not supported here. Use select(count()).from(...).fetchOne(0, int.class).", pos);
            q.stage = S_FROM;
            return execSelect(ip, q, pos).recs[0].vals[0];
        }
        case "fetchExists": {
            const x = a[0];
            if (!(x instanceof SelectQ) && !(x instanceof TableV)) throw noSuitable(pos, "fetchExists", a, "DSLContext", [["fetchExists(Select<?>)", `argument mismatch; ${tn(x)} cannot be converted to Select<?>`]]);
            const q = x instanceof SelectQ ? x : newSelect(ip, ctx, null, pos, x);
            const outer = newSelect(ip, ctx, [new Fld({ n: "inline", v: I(1) }, "Integer")], pos);
            outer.s.where = { n: "exists", q: q.s, neg: false };
            q.used = true;
            return execSelect(ip, outer, pos).recs.length > 0;
        }
        case "execute": {
            if (typeof a[0] !== "string") throw compileErr(`incompatible types: ${tn(a[0])} cannot be converted to String`, pos);
            const node: Node = { n: "raw", sql: a[0], args: unwrapArgs(a.slice(1)) };
            return I(runStatement(ip, "plain", (rc) => renderNode(node, rc), line, pos));
        }
        case "transaction":
            return runTransaction(ip, ctx, a, pos, false);
        case "transactionResult":
            return runTransaction(ip, ctx, a, pos, true);
        case "newRecord": {
            const t = a[0];
            if (!(t instanceof TableV)) throw noSuitable(pos, "newRecord", a, "DSLContext", [["<R>newRecord(Table<R>)", `argument mismatch; ${tn(t)} cannot be converted to Table<R>`]]);
            const cols = allColumns(t.ref).map(rcolOf);
            return new Rec(cols, cols.map(() => null), t.ref.def, ctx, false);
        }
        case "batchInsert":
        case "batchStore": {
            const recs = a.length === 1 && a[0] instanceof JList ? a[0].items : a;
            const q = new BatchQ(ctx, line);
            for (const r of recs) {
                if (!(r instanceof Rec) || !r.def) throw compileErr(`incompatible types: ${tn(r)} cannot be converted to TableRecord<?>`, pos);
                q.recs.push(r);
            }
            q.used = false;
            ip.queries.push(q);
            return q;
        }
        case "configuration":
            return new Cfg(ctx);
        case "dsl":
            return ctx;
        case "dialect":
            return new DialectV("SQLITE");
        case "render":
        case "renderInlined": {
            const x = a[0];
            if (x instanceof SelectQ) {
                x.used = true;
                return renderSelect(x.s, newRC(name === "renderInlined"));
            }
            throw unsupported(`${name}(...) works with select queries here. Use getSQL() on other queries.`, pos);
        }
        case "meta":
        case "ddl":
        case "loadInto":
        case "mergeInto":
        case "fetchLazy":
        case "fetchStream":
            throw unsupported(`${name}(...) is a real DSLContext method that this game does not run.`, pos);
    }
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, "interface DSLContext");
}

function batchCall(ip: Interp, q: BatchQ, name: string, a: Val[], pos: Pos): Val {
    if (name !== "execute") throw noSymbol(pos, "method", `${name}(${sig(a)})`, "interface Batch");
    q.used = true;
    // one statement per distinct shape, run once per record, like a JDBC batch
    const groups = new Map<string, { sqlRecs: Rec[]; changed: number[] }>();
    for (const r of q.recs) {
        const changed = [...r.changed].sort((x, y) => x - y);
        const key = changed.join(",");
        if (!groups.has(key)) groups.set(key, { sqlRecs: [], changed });
        groups.get(key)!.sqlRecs.push(r);
    }
    const counts: Val[] = [];
    for (const g of groups.values()) {
        const mk = (r: Rec) => {
            const iq = new InsertQ(q.ctx, q.line);
            iq.table = tref(r.def!);
            iq.cols = g.changed.map((i) => r.def!.cols[i]);
            iq.rows = [g.changed.map((i) => r.vals[i])];
            return iq;
        };
        const first = mk(g.sqlRecs[0]);
        const entry = logEntry(ip, "insert", (rc) => renderInsert(first, rc), { batch: g.sqlRecs.length }, q.line);
        const last = ip.log[ip.log.length - 1];
        let total = 0;
        for (const r of g.sqlRecs) {
            const rc = newRC(false);
            renderInsert(mk(r), rc);
            try {
                total += ip.db.run(entry.sql, rc.binds.map(toCell));
                counts.push(I(1));
            } catch (e) {
                last.note = "failed";
                throw sqlFail(ip, entry.sql, e, pos);
            }
            r.changed.clear();
            r.stored = true;
        }
        last.affected = total;
    }
    return new JList(counts);
}

// ---------- DSL (static functions) ----------

const UNSUPPORTED_DSL: Record<string, string> = {
    multiset: "MULTISET is real jOOQ. It nests a subquery as a collection inside each row. For SQLite jOOQ emulates it with JSON functions (json_group_array), which this game does not run. Join the tables instead.",
    asterisk: "asterisk() is real jOOQ (select *). This game runs select() and selectFrom(...), which list the columns.",
    table: "DSL.table(...) is real jOOQ for plain SQL tables. Use the generated tables such as CUSTOMER.",
    name: "DSL.name(...) is real jOOQ for quoted names. Not needed here.",
    row: "DSL.row(...) is real jOOQ for row values. Not run in this game.",
    concat: "DSL.concat(...) is real jOOQ. Not run in this game.",
    currentTimestamp: "Dates are not part of this game.",
    rand: "random() is not part of this game.",
};

function numericField(pos: Pos, f: Val, what: string): Fld {
    if (!(f instanceof Fld)) throw compileErr(`incompatible types: ${tn(f)} cannot be converted to Field<? extends Number>`, pos);
    if (f.jt !== "Integer" && f.jt !== "Long" && f.jt !== "Double" && f.jt !== "BigDecimal") {
        throw compileErr(`incompatible types: inference variable ... in ${what}`, pos, [`    ${what}(Field<? extends Number>) is not applicable`, `      (argument mismatch; ${tn(f)} cannot be converted to Field<? extends Number>)`]);
    }
    return f;
}

export function libDsl(ip: Interp, name: string, a: Val[], pos: Pos): Val {
    const field = (i: number) => {
        if (!(a[i] instanceof Fld)) throw noSuitable(pos, name, a, "DSL", [[`${name}(Field<T>)`, `argument mismatch; ${sig(a) || "no arguments"} cannot be converted to Field<T>`]]);
        return a[i] as Fld;
    };
    switch (name) {
        case "count":
            if (!a.length) return new Fld({ n: "fn", name: "count", args: [] }, "Integer");
            return new Fld({ n: "fn", name: "count", args: [field(0).node] }, "Integer");
        case "countDistinct":
            return new Fld({ n: "fn", name: "count", args: [field(0).node], distinct: true }, "Integer");
        case "sum":
        case "avg": {
            const f = numericField(pos, a[0], name);
            return new Fld({ n: "fn", name, args: [f.node] }, "BigDecimal");
        }
        case "max":
        case "min": {
            const f = field(0);
            return new Fld({ n: "fn", name, args: [f.node] }, f.jt);
        }
        case "upper":
        case "lower": {
            const f = field(0);
            if (f.jt !== "String") throw compileErr(`incompatible types: ${tn(f)} cannot be converted to Field<String>`, pos);
            return new Fld({ n: "fn", name, args: [f.node] }, "String");
        }
        case "length": {
            const f = field(0);
            return new Fld({ n: "fn", name: "length", args: [f.node] }, "Integer");
        }
        case "coalesce": {
            const f = field(0);
            const rest = a.slice(1);
            if (rest.some((v) => (v instanceof Fld ? !sameJt(f.jt, v.jt) : !fits(f.jt, v) || v === null))) throw compileErr(`incompatible types: ${tn(rest[0])} cannot be converted to ${f.jt}`, pos);
            return new Fld({ n: "fn", name: "coalesce", args: [f.node, ...rest.map(asNode)] }, f.jt);
        }
        case "val":
        case "inline": {
            const v = a[0] ?? null;
            const jt: JT = nodeJt({ n: "val", v });
            return new Fld({ n: name === "val" ? "val" : "inline", v }, jt);
        }
        case "field": {
            if (a[0] instanceof SelectQ) {
                a[0].used = true;
                const fl = a[0].s.fields;
                return new Fld({ n: "sub", q: a[0].s }, fl && fl.length === 1 ? nodeJt(fl[0]) : "Object");
            }
            if (typeof a[0] !== "string") throw compileErr(`incompatible types: ${tn(a[0])} cannot be converted to String`, pos);
            let jt: JT = "Object";
            let rest = a.slice(1);
            if (rest[0] instanceof ClassRef) {
                const c = rest[0].name;
                jt = (["String", "Integer", "Long", "Double", "BigDecimal", "Boolean"].includes(c) ? c : "Object") as JT;
                rest = rest.slice(1);
            }
            return new Fld({ n: "raw", sql: a[0], args: unwrapArgs(rest) }, jt);
        }
        case "condition": {
            if (typeof a[0] !== "string") throw compileErr(`incompatible types: ${tn(a[0])} cannot be converted to String`, pos);
            return new Cond({ n: "raw", sql: a[0], args: unwrapArgs(a.slice(1)) });
        }
        case "select": {
            return newSelect(ip, null, a.length ? selectArgs(a, pos, "select") : null, pos);
        }
        case "selectOne":
            return newSelect(ip, null, [new Fld({ n: "inline", v: I(1) }, "Integer")], pos);
        case "selectCount":
            return newSelect(ip, null, [new Fld({ n: "fn", name: "count", args: [] }, "Integer")], pos);
        case "selectFrom": {
            if (!(a[0] instanceof TableV)) throw compileErr(`incompatible types: ${tn(a[0])} cannot be converted to TableLike<R>`, pos);
            return newSelect(ip, null, null, pos, a[0]);
        }
        case "selectDistinct": {
            const q = newSelect(ip, null, a.length ? selectArgs(a, pos, "selectDistinct") : null, pos);
            q.s.distinct = true;
            return q;
        }
        case "exists":
        case "notExists": {
            if (!(a[0] instanceof SelectQ)) throw noSuitable(pos, name, a, "DSL", [[`${name}(Select<?>)`, `argument mismatch; ${tn(a[0])} cannot be converted to Select<?>`]]);
            a[0].used = true;
            return new Cond({ n: "exists", q: a[0].s, neg: name === "notExists" });
        }
        case "not":
            return new Cond({ n: "not", e: condNode(a[0], pos) });
        case "and":
        case "or": {
            let out: Node = { n: "none" };
            for (const c of a) out = combine(name, out, condNode(c, pos));
            return new Cond(out);
        }
        case "trueCondition":
            return new Cond({ n: "const", v: true });
        case "falseCondition":
            return new Cond({ n: "const", v: false });
        case "noCondition":
            return new Cond({ n: "none" });
        case "using": {
            if (a[0] instanceof Cfg) return new Ctx(a[0].ctx.conn, true);
            if (a[0] instanceof Conn) {
                const d = a[1];
                if (!(d instanceof DialectV)) throw noSuitable(pos, "using", a, "DSL", [["using(Connection,SQLDialect)", `argument mismatch; ${tn(a[1])} cannot be converted to SQLDialect`], ["using(Configuration)", "actual and formal argument lists differ in length"]]);
                if (d.name !== "SQLITE") throw unsupported(`This lab runs on SQLite, so use SQLDialect.SQLITE. Real jOOQ would render ${d.name} SQL, which differs in details like quoting and limit syntax.`, pos);
                if (a[0].closed) throw thrown("DataAccessException", "Error getting connection from data source: connection is closed", pos);
                return new Ctx(a[0]);
            }
            throw noSuitable(pos, "using", a, "DSL", [["using(Connection,SQLDialect)", `argument mismatch; ${tn(a[0])} cannot be converted to Connection`], ["using(Configuration)", `argument mismatch; ${tn(a[0])} cannot be converted to Configuration`]]);
        }
    }
    if (UNSUPPORTED_DSL[name]) throw unsupported(UNSUPPORTED_DSL[name], pos);
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, "class DSL");
}

// ---------- entry points used by interp.ts ----------

export function libStatic(ip: Interp, cls: string, name: string, a: Val[], pos: Pos): Val {
    if (cls === "DSL") return libDsl(ip, name, a, pos);
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, `class ${cls}`);
}

export function libStaticField(ip: Interp, cls: string, name: string, pos: Pos): Val {
    void ip;
    const tableFor = (n: string) => TABLE_DEFS.find((t) => t.name === n);
    if (cls === "Tables" || cls === "Customer" || cls === "Orders") {
        const t = tableFor(name);
        if (t && (cls === "Tables" || t.cls === cls)) return new TableV(tref(t));
    } else if (cls === "System") {
        if (name === "out") return new PrintStream(false);
        if (name === "err") return new PrintStream(true);
    } else if (cls === "SQLDialect") {
        if (/^[A-Z_0-9]+$/.test(name)) return new DialectV(name);
    } else if (cls === "ParamType") {
        if (["INDEXED", "INLINED", "NAMED", "NAMED_OR_INLINED", "FORCE_INDEXED"].includes(name)) return new ParamTypeV(name);
    } else if (cls === "Integer") {
        if (name === "MAX_VALUE") return I(2147483647, true);
        if (name === "MIN_VALUE") return I(-2147483648, true);
    }
    throw noSymbol(pos, "variable", name, `class ${cls}`);
}

export function libNew(ip: Interp, cls: string, a: Val[], pos: Pos): Val {
    void ip;
    void a;
    throw unsupported(`new ${cls}(...) is not supported here.`, pos);
}

export function libCall(ip: Interp, t: Val, name: string, a: Val[], pos: Pos): Val {
    if (t instanceof Fld) return fieldCall(ip, t, name, a, pos);
    if (t instanceof Cond) return condCall(t, name, a, pos);
    if (t instanceof BetweenStep) {
        if (name === "and") {
            if (a.length !== 1) throw noSuitable(pos, "and", a, "BetweenAndStep", [["and(T)", "actual and formal argument lists differ in length"]]);
            const f = new Fld(t.l, nodeJt(t.l));
            return new Cond({ n: "between", l: t.l, a: t.a, b: rhs(pos, "and", f, a[0]) });
        }
        throw noSymbol(pos, "method", `${name}(${sig(a)})`, "interface BetweenAndStep");
    }
    if (t instanceof SortF) throw noSymbol(pos, "method", `${name}(${sig(a)})`, "interface SortField<Object>");
    if (t instanceof TableV) return tableCall(ip, t, name, a, pos);
    if (t instanceof SelectQ) return selectCall(ip, t, name, a, pos);
    if (t instanceof InsertQ) return insertCall(ip, t, name, a, pos);
    if (t instanceof UpdateQ) return updateCall(ip, t, name, a, pos);
    if (t instanceof DeleteQ) return deleteCall(ip, t, name, a, pos);
    if (t instanceof BatchQ) return batchCall(ip, t, name, a, pos);
    if (t instanceof PlainQ) {
        const r = queryTerminal(ip, t, name, a, pos, (rc) => renderNode({ n: "raw", sql: t.sql, args: t.args }, rc));
        if (r !== undefined) return r;
        throw noSymbol(pos, "method", `${name}(${sig(a)})`, "interface ResultQuery<Record>");
    }
    if (t instanceof Rec) return recCall(ip, t, name, a, pos);
    if (t instanceof Res) return resCall(ip, t, name, a, pos);
    if (t instanceof Ctx) return ctxCall(ip, t, name, a, pos);
    if (t instanceof Cfg) {
        if (name === "dsl") return new Ctx(t.ctx.conn, true);
        throw noSymbol(pos, "method", `${name}(${sig(a)})`, "interface Configuration");
    }
    if (name === "$field") throw noSymbol(pos, "variable", String(a[0]), `class ${typeName(t)}`);
    throw noSymbol(pos, "method", `${name}(${sig(a)})`, `class ${typeName(t)}`);
}

void asCtx;
void S_LIMIT;
