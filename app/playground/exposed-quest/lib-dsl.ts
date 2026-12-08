// Exposed Quest: the Exposed DSL. Table objects, columns, expressions (eq, and, count ...), queries, insert / update /
// delete / upsert, joins, SchemaUtils and transaction { }. Each construct builds a model and renders the SQL that
// Exposed would generate for SQLite.

import type { Decl } from "./kotlin-parse";
import { NF, type Args, type Session } from "./interp";
import { asList } from "./lib-std";
import {
    allColumns, colExpr, compileErr, countSql, exprKey, fromTables, isObj, kt, ktName, label, render, selectSql, typeName, unsupported,
    type Cell, type ColDef, type From, type FnV, type JoinV, type Kt, type KtBase, type QState, type RowV, type SqlExpr, type SqlV, type TableDef, type TableRef, type Value,
} from "./model";

export const sqlV = (e: SqlExpr): SqlV => ({ t: "sql", e });
export const isSql = (v: Value): v is SqlV => isObj(v) && !Array.isArray(v) && v.t === "sql";
export const isFn = (v: Value): v is FnV => isObj(v) && !Array.isArray(v) && v.t === "fn";
const BOOL = kt("Boolean");

// ---------- type checks, the way the Kotlin compiler would report them ----------

const sameBase = (want: KtBase, got: KtBase) => want === got || (want === "Long" && got === "Int") || (want === "Int" && got === "Long");

/** Turn a Kotlin value into an SQL expression, checking that it fits `want`. */
export function coerce(want: Kt, v: Value, line: number): SqlExpr {
    const mismatch = (got: string) => compileErr(`Type mismatch: inferred type is ${got} but ${ktName(want)} was expected`, line);
    if (v === null) {
        if (!want.n) throw compileErr(`Null can not be a value of a non-null type ${want.b}`, line);
        return { k: "lit", v: null, kt: want };
    }
    if (typeof v === "number") {
        if (want.b === "Double" || want.b === "Decimal") throw compileErr(`The integer literal does not conform to the expected type ${want.b === "Decimal" ? "BigDecimal" : "Double"}. Write it with a decimal point, like ${v}.0`, line);
        if (!sameBase(want.b, "Int")) throw mismatch("Int");
        return { k: "lit", v, kt: kt("Int") };
    }
    if (typeof v === "string") {
        if (want.b !== "String") throw mismatch("String");
        return { k: "lit", v, kt: kt("String") };
    }
    if (typeof v === "boolean") {
        if (want.b !== "Boolean") throw mismatch("Boolean");
        return { k: "lit", v: v ? 1 : 0, kt: BOOL };
    }
    if (Array.isArray(v)) throw mismatch("List<*>");
    if (v === undefined) throw mismatch("Unit");
    switch (v.t) {
        case "dbl":
            if (want.b !== "Double" && !(want.b === "Decimal" && v.scale)) throw mismatch(v.scale ? "BigDecimal" : "Double");
            return { k: "lit", v: v.v, kt: kt("Double") };
        case "eid":
            if (!sameBase(want.b, "Int")) throw mismatch("EntityID<Int>");
            return { k: "lit", v: v.v, kt: kt("Int") };
        case "entity":
            if (!sameBase(want.b, "Int") || v.id === null) throw mismatch(v.cls.name);
            return { k: "lit", v: v.id, kt: kt("Int") };
        case "sql":
            if (!sameBase(want.b, v.e.kt.b) && !(want.b === "Decimal" || v.e.kt.b === "Decimal")) throw mismatch(typeName(v));
            return v.e;
        default:
            throw mismatch(typeName(v));
    }
}

const plain = (e: SqlExpr): Cell => (e.k === "lit" ? e.v : null);

// ---------- table objects ----------

const deriveName = (obj: string) => obj.replace(/Table$/, "") || obj;

export function initObject(s: Session, d: Extract<Decl, { k: "object" }>): Value {
    if (d.superName !== "IntIdTable" && d.superName !== "Table") throw unsupported(`This game understands objects that extend IntIdTable or Table, like: object ${d.name} : IntIdTable("${d.name.toLowerCase()}"). (I found ${d.superName ? `": ${d.superName}"` : "no parent type"}.)`, d.line);
    s.needImport(d.superName, d.line, d.trusted);
    const first = d.superArgs[0] ? s.eval(d.superArgs[0].value, s.global) : undefined;
    if (first !== undefined && typeof first !== "string") throw compileErr(`The table name must be a string, like ${d.superName}("${d.name.toLowerCase()}").`, d.line);
    const def: TableDef = { objName: d.name, name: first ?? deriveName(d.name), idTable: d.superName === "IntIdTable", cols: [] };
    if (def.idTable) def.cols.push({ name: "id", varName: "id", table: def, kt: kt("Int"), sqlType: "INTEGER", isId: true, unique: false, entityId: true });
    const env = s.child(s.global, { t: "obj", kind: "tbuild", def });
    for (const m of d.members) {
        if (m.delegate) throw unsupported("`by` delegates are for entities, not for tables.", m.line);
        const v = s.eval(m.init!, env);
        if (m.override) {
            if (m.name !== "primaryKey") throw unsupported(`Only "override val primaryKey = PrimaryKey(...)" can be overridden in a table here.`, m.line);
            if (isObj(v) && !Array.isArray(v) && v.t === "obj" && v.kind === "pk") def.pk = v.cols;
            else throw compileErr("primaryKey must be PrimaryKey(column, ...)", m.line);
            continue;
        }
        if (isSql(v) && v.e.k === "col" && v.e.col.table === def) {
            v.e.col.varName = m.name;
            env.vars.set(m.name, v);
        } else throw unsupported(`Inside a table, each line should declare a column, like: val ${m.name} = varchar("${m.name}", 50). (This line is ${typeName(v)}.)`, m.line);
    }
    return { t: "table", ref: { def } };
}

const COLUMN_TYPES: Record<string, [KtBase, string]> = { integer: ["Int", "INT"], long: ["Long", "BIGINT"], double: ["Double", "DOUBLE PRECISION"], bool: ["Boolean", "BOOLEAN"], text: ["String", "TEXT"] };

export function builderMethod(s: Session, def: TableDef, name: string, a: Args, line: number): Value | typeof NF {
    const p = a.pos;
    const add = (c: Omit<ColDef, "table" | "unique" | "entityId" | "isId"> & { entityId?: boolean }): SqlV => {
        if (typeof c.name !== "string") throw compileErr(`The first argument of ${name}() is the column name, a string, like ${name}("name").`, line);
        if (def.cols.some((x) => x.name === c.name)) throw s.rt("java.lang.IllegalStateException", `Duplicate column name "${c.name}" in table "${def.name}"`, line);
        const col: ColDef = { ...c, table: def, unique: false, isId: false, entityId: !!c.entityId };
        def.cols.push(col);
        return sqlV(colExpr(col));
    };
    if (name === "varchar") {
        if (typeof p[1] !== "number") throw compileErr(`varchar needs a name and a length: varchar("name", 50).`, line);
        return add({ name: p[0] as string, kt: kt("String"), sqlType: `VARCHAR(${p[1]})` });
    }
    if (COLUMN_TYPES[name]) return add({ name: p[0] as string, kt: kt(COLUMN_TYPES[name][0]), sqlType: COLUMN_TYPES[name][1] });
    if (name === "reference" || name === "optReference") {
        const target = p[1];
        let ref: ColDef | undefined;
        if (isObj(target) && !Array.isArray(target) && target.t === "table" && target.ref.def.idTable) ref = target.ref.def.cols[0];
        else if (isSql(target) && target.e.k === "col") ref = target.e.col;
        if (!ref) throw compileErr(`${name}("name", Table) needs the table it points to. IdTables (IntIdTable) have an id to point at.`, line);
        const v = add({ name: p[0] as string, kt: kt(ref.kt.b, name === "optReference"), sqlType: ref.isId ? "INT" : ref.sqlType, refTo: ref, entityId: ref.entityId });
        return v;
    }
    if (name === "PrimaryKey") return NF;
    if (name === "autoIncrement" || name === "uuid" || name === "datetime" || name === "date" || name === "decimal" || name === "enumeration" || name === "json")
        throw unsupported(`This game understands the column types varchar, text, integer, long, double, bool, reference and optReference. (${name} is not one of them yet.)`, line);
    return NF;
}

export function columnMethod(s: Session, v: SqlV, name: string, a: Args, line: number, trusted: boolean | undefined): Value | typeof NF {
    const e = v.e;
    const p = a.pos;
    if (e.k === "col" && (name === "nullable" || name === "default" || name === "uniqueIndex")) {
        const col = e.col;
        if (name === "nullable") col.kt = { ...col.kt, n: true };
        else if (name === "uniqueIndex") col.unique = true;
        else {
            const lit = coerce(col.kt, p[0], line);
            col.dflt = plain(lit);
        }
        return sqlV(colExpr(col, e.alias));
    }
    if (["count", "sum", "avg", "min", "max", "alias", "between", "isNull", "isNotNull"].includes(name)) s.needImport(name, line, trusted);
    switch (name) {
        case "count":
            return sqlV({ k: "fn", name: "COUNT", arg: e, kt: kt("Long") });
        case "sum":
            return sqlV({ k: "fn", name: "SUM", arg: e, kt: { ...e.kt, n: true } });
        case "avg":
            return sqlV({ k: "fn", name: "AVG", arg: e, kt: kt("Decimal", true) });
        case "min":
            return sqlV({ k: "fn", name: "MIN", arg: e, kt: { ...e.kt, n: true } });
        case "max":
            return sqlV({ k: "fn", name: "MAX", arg: e, kt: { ...e.kt, n: true } });
        case "alias":
            if (typeof p[0] !== "string") throw compileErr('alias needs a name: .alias("total")', line);
            return sqlV({ k: "alias", e, alias: p[0], kt: e.kt });
        case "between":
            return sqlV({ k: "between", e, lo: coerce(e.kt, p[0], line), hi: coerce(e.kt, p[1], line), kt: BOOL });
        case "isNull":
        case "isNotNull":
            return sqlV({ k: "isnull", e, neg: name === "isNotNull", kt: BOOL });
        case "eq": case "neq": case "less": case "lessEq": case "greater": case "greaterEq": case "like": case "notLike": case "inList": case "notInList": case "and": case "or":
            return dslInfix(s, name, v, p[0], line, trusted);
    }
    return NF;
}

// ---------- infix functions on expressions ----------

const CMP: Record<string, string> = { eq: "=", neq: "<>", less: "<", lessEq: "<=", greater: ">", greaterEq: ">=" };

export function sqlArith(s: Session, op: string, l: Value, r: Value, line: number, trusted: boolean | undefined): Value {
    void s;
    void trusted;
    if (!isSql(l)) throw compileErr(`Operator '${op}' cannot be applied to '${typeName(l)}' and '${typeName(r)}'. Put the column first, like Users.age ${op} 1.`, line);
    if (!["Int", "Long", "Double", "Decimal"].includes(l.e.kt.b)) throw compileErr(`Operator '${op}' needs a number column, but this one is ${ktName(l.e.kt)}.`, line);
    return sqlV({ k: "arith", op, l: l.e, r: coerce(l.e.kt, r, line), kt: l.e.kt });
}

const andOr = (k: "and" | "or", a: SqlExpr, b: SqlExpr): SqlExpr => ({ k, items: [...(a.k === k ? a.items : [a]), ...(b.k === k ? b.items : [b])], kt: BOOL });
const boolOperand = (v: Value, line: number): SqlExpr => {
    if (isSql(v) && v.e.kt.b === "Boolean") return v.e;
    throw compileErr(`Type mismatch: inferred type is ${typeName(v)} but Expression<Boolean> was expected. Put each condition in brackets: (a eq 1) and (b eq 2)`, line);
};

export function dslInfix(s: Session, name: string, l: Value, r: Value, line: number, trusted: boolean | undefined): Value | typeof NF {
    if (name === "not") {
        s.needImport("not", line, trusted);
        return sqlV({ k: "not", e: boolOperand(l, line), kt: BOOL });
    }
    if (name === "and" || name === "or") {
        if (typeof l === "boolean" && typeof r === "boolean") return name === "and" ? l && r : l || r;
        if (!isSql(l)) return NF;
        s.needImport(name, line, trusted);
        return sqlV(andOr(name, boolOperand(l, line), boolOperand(r, line)));
    }
    if (name === "innerJoin" || name === "leftJoin") return joinWith(s, l, r, name === "innerJoin" ? "INNER" : "LEFT", [], line);
    if (!isSql(l)) return NF;
    const e = l.e;
    if (name in CMP || name === "like" || name === "notLike" || name === "inList" || name === "notInList" || name === "inSubQuery") s.needImport(name, line, trusted);
    if (name in CMP) {
        if (e.kt.b === "Boolean" && name !== "eq" && name !== "neq") throw compileErr(`${name} does not work on Boolean columns.`, line);
        const rhs = coerce(e.kt, r, line);
        if (rhs.k === "lit" && rhs.v === null) {
            if (name === "eq" || name === "neq") return sqlV({ k: "isnull", e, neg: name === "neq", kt: BOOL });
        }
        return sqlV({ k: "cmp", op: CMP[name], l: e, r: rhs, kt: BOOL });
    }
    if (name === "like" || name === "notLike") {
        if (e.kt.b !== "String") throw compileErr(`${name} only works on String columns, but this column is ${ktName(e.kt)}. (Type mismatch: inferred type is ${typeName(l)} but Expression<String?> was expected)`, line);
        if (typeof r !== "string") throw compileErr(`Type mismatch: inferred type is ${typeName(r)} but String was expected`, line);
        return sqlV({ k: "like", l: e, pattern: r, neg: name === "notLike", kt: BOOL });
    }
    if (name === "inList" || name === "notInList") {
        const items = isObj(r) && !Array.isArray(r) && r.t === "range" ? asList(s, r) : r;
        if (!Array.isArray(items)) throw compileErr(`Type mismatch: inferred type is ${typeName(r)} but Iterable<${e.kt.b}> was expected`, line);
        return sqlV({ k: "in", l: e, vals: items.map((x) => coerce(e.kt, x, line)), neg: name === "notInList", kt: BOOL });
    }
    if (name === "inSubQuery") {
        if (!isObj(r) || Array.isArray(r) || r.t !== "query") throw compileErr(`Type mismatch: inferred type is ${typeName(r)} but AbstractQuery<*> was expected`, line);
        if (r.s.fields.length !== 1) throw compileErr("A subquery used with inSubQuery must select exactly one column.", line);
        return sqlV({ k: "insub", l: e, q: r.s, kt: BOOL });
    }
    return NF;
}

// ---------- joins ----------

export const asFrom = (v: Value): From | null => (isObj(v) && !Array.isArray(v) ? (v.t === "table" ? { base: v.ref, joins: [] } : v.t === "join" ? v.from : null) : null);

function implicitOn(s: Session, from: From, other: TableRef, line: number): [SqlExpr, SqlExpr] {
    const have = fromTables(from);
    const cands: [SqlExpr, SqlExpr][] = [];
    for (const c of other.def.cols) {
        const parent = c.refTo && have.find((t) => t.def === c.refTo!.table);
        if (parent) cands.push([colExpr(c.refTo!, parent.alias), colExpr(c, other.alias)]);
    }
    for (const t of have) for (const c of t.def.cols) if (c.refTo && c.refTo.table === other.def) cands.push([colExpr(c.refTo, other.alias), colExpr(c, t.alias)]);
    if (cands.length === 1) return cands[0];
    throw s.rt("java.lang.IllegalStateException", cands.length ? `Cannot join with ${other.def.objName} as there are multiple primary key <-> foreign key references.` : `Cannot join with ${other.def.objName} as there is no matching primary key/foreign key pair and constraint missing`, line);
}

export function joinWith(s: Session, left: Value, right: Value, type: "INNER" | "LEFT", cols: Value[], line: number): Value {
    const from = asFrom(left);
    if (!from || !isObj(right) || Array.isArray(right) || right.t !== "table") throw compileErr(`Joins connect two tables, like Users innerJoin Cities. (I got ${typeName(left)} and ${typeName(right)}.)`, line);
    let on: [SqlExpr, SqlExpr];
    if (cols.length === 2 && isSql(cols[0]) && isSql(cols[1])) on = [cols[0].e, cols[1].e];
    else if (cols.length) throw compileErr("join needs both onColumn and otherColumn.", line);
    else on = implicitOn(s, from, right.ref, line);
    return { t: "join", from: { base: from.base, joins: [...from.joins, { type, table: right.ref, on }] } } as JoinV;
}

// ---------- queries ----------

export const newQuery = (from: From, fields?: SqlExpr[]): Value => ({ t: "query", s: { from, fields: fields ?? fromTables(from).flatMap(allColumns), groupBy: [], orderBy: [], distinct: false } as QState });

export function fieldList(args: Value[], line: number): SqlExpr[] {
    const out: SqlExpr[] = [];
    for (const x of args) {
        if (Array.isArray(x)) out.push(...fieldList(x, line));
        else if (isSql(x)) out.push(x.e);
        else if (isFn(x)) throw compileErr("Type mismatch: inferred type is () -> Op<Boolean> but Expression<*> was expected. Hint: select { ... } was removed in Exposed 0.46. Write selectAll().where { ... } instead, or select(columns).where { ... }.", line);
        else throw compileErr(`select() needs columns, but I got ${typeName(x)}.`, line);
    }
    return out;
}

export function whereOf(s: Session, f: Value, line: number): SqlExpr {
    if (!isFn(f)) throw compileErr("where needs a condition in braces: where { Users.age greater 18 }", line);
    const v = s.callFn(f, []);
    if (typeof v === "boolean") throw compileErr(`Type mismatch: inferred type is Boolean but Op<Boolean> was expected. (Did you use == ? In Exposed write: Users.age eq 18)`, line);
    return boolOperand(v, line);
}

function toRow(fields: SqlExpr[], raw: Cell[]): RowV {
    return {
        t: "row",
        fields,
        values: raw.map((c, i) => {
            const k = fields[i].kt;
            if (c === null) return null;
            if (k.b === "Double") return { t: "dbl", v: Number(c) };
            if (k.b === "Decimal") return { t: "dbl", v: Number(c), scale: 2 };
            if (k.b === "Boolean") return c === 1;
            return c;
        }),
    };
}

/** Run a SELECT and wrap the rows */
export function execQuery(s: Session, st: QState): RowV[] {
    const t = s.runSql(selectSql(st), "select")!;
    s.lastRows = { columns: st.fields.map(label), rows: t.rows };
    return t.rows.map((r) => toRow(st.fields, r));
}

export function queryMethod(s: Session, qv: { t: "query"; s: QState }, name: string, a: Args, line: number, trusted: boolean | undefined): Value | typeof NF {
    const st = qv.s;
    const p = a.pos;
    switch (name) {
        case "where": {
            const w = whereOf(s, p[0], line);
            if (st.where) throw s.rt("java.lang.IllegalStateException", `WHERE clause is specified twice. Old value = '${render(st.where)}', new value = '${render(w)}'. Use andWhere { } to add a condition.`, line);
            st.where = w;
            return qv;
        }
        case "andWhere":
        case "orWhere": {
            s.needImport(name, line, trusted);
            const w = whereOf(s, p[0], line);
            st.where = st.where ? andOr(name === "andWhere" ? "and" : "or", st.where, w) : w;
            return qv;
        }
        case "orderBy": {
            const items: [Value, Value][] = [];
            if (p.length === 2 && isSql(p[0]) && isObj(p[1]) && !Array.isArray(p[1]) && p[1].t === "enum") items.push([p[0], p[1]]);
            else
                for (const x of p) {
                    if (isSql(x)) items.push([x, { t: "enum", kind: "SortOrder", name: "ASC" }]);
                    else if (isObj(x) && !Array.isArray(x) && x.t === "pair") items.push([x.a, x.b]);
                    else throw compileErr("orderBy needs column to SortOrder.ASC (or DESC), like: orderBy(Users.age to SortOrder.DESC)", line);
                }
            for (const [c, o] of items) {
                if (!isSql(c) || !isObj(o) || Array.isArray(o) || o.t !== "enum" || o.kind !== "SortOrder") throw compileErr("orderBy needs a column and a SortOrder: Users.age to SortOrder.DESC", line);
                st.orderBy.push({ e: c.e, dir: o.name === "DESC" ? "DESC" : "ASC" });
            }
            return qv;
        }
        case "limit":
            if (p.length !== 1 || typeof p[0] !== "number") throw compileErr(p.length > 1 ? "Too many arguments for fun limit(count: Int): Query. Use .limit(n).offset(start)." : "limit needs one Int: limit(5)", line);
            st.limit = p[0];
            return qv;
        case "offset":
            if (typeof p[0] !== "number") throw compileErr("offset needs a number: offset(10)", line);
            st.offset = p[0];
            return qv;
        case "groupBy":
            st.groupBy.push(...fieldList(p, line));
            return qv;
        case "having": {
            if (!isFn(p[0])) throw compileErr("having needs a condition in braces.", line);
            const v = s.callFn(p[0], []);
            st.having = boolOperand(v, line);
            return qv;
        }
        case "withDistinct":
            st.distinct = true;
            return qv;
        case "count": {
            if (p.length) return NF;
            const t = s.runSql(countSql(st), "select")!;
            s.lastRows = t;
            return Number(t.rows[0][0]);
        }
        case "alias":
            throw unsupported("Aliases for whole queries are not part of this game. Alias a table or an expression instead.", line);
    }
    return NF;
}

export function dslIndex(s: Session, obj: Value, args: Value[], line: number, trusted: boolean | undefined): Value {
    void trusted;
    const k = args[0];
    if (isObj(obj) && !Array.isArray(obj)) {
        if (obj.t === "row") {
            if (!isSql(k)) throw compileErr(`A row is read with a column: it[Users.name]. (I got ${typeName(k)}.)`, line);
            const i = obj.fields.findIndex((f) => exprKey(f) === exprKey(k.e));
            if (i < 0) throw s.rt("java.lang.IllegalStateException", `${render(k.e)} is not in record set`, line);
            return obj.values[i];
        }
        if (obj.t === "table" && obj.ref.alias) {
            if (!isSql(k) || k.e.k !== "col" || k.e.col.table !== obj.ref.def) throw compileErr(`${obj.ref.alias}[...] needs a column of ${obj.ref.def.objName}.`, line);
            return sqlV(colExpr(k.e.col, obj.ref.alias));
        }
        if (obj.t === "stmt") {
            if (!isSql(k) || k.e.k !== "col") throw compileErr("Read a generated value with a column: statement[Users.id]", line);
            if (k.e.col.isId && obj.ret !== undefined) return obj.ret;
            const v = obj.values.get(k.e.col);
            return v === undefined ? null : v;
        }
    }
    if (Array.isArray(obj) && typeof k === "number") {
        if (k < 0 || k >= obj.length) throw s.rt("java.lang.IndexOutOfBoundsException", `Index ${k} out of bounds for length ${obj.length}`, line);
        return obj[k];
    }
    throw compileErr(`You cannot use [ ] on ${typeName(obj)}.`, line);
}

export function dslIndexSet(s: Session, obj: Value, args: Value[], v: Value, line: number, trusted: boolean | undefined): void {
    void trusted;
    const k = args[0];
    if (isObj(obj) && !Array.isArray(obj) && obj.t === "stmt") {
        if (!isSql(k) || k.e.k !== "col") throw compileErr("Set a column with it[Users.name] = value", line);
        const col = k.e.col;
        if (col.table !== obj.table) throw s.rt("java.lang.IllegalStateException", `Column ${render(k.e)} does not belong to table ${obj.table.name}`, line);
        coerce(col.kt, v, line);
        if (!obj.order.includes(col)) obj.order.push(col);
        obj.values.set(col, v);
        return;
    }
    if (Array.isArray(obj) && typeof k === "number") {
        obj[k] = v;
        return;
    }
    throw compileErr(`You cannot assign with [ ] on ${typeName(obj)}.`, line);
}
