// Exposed Quest: Database.connect, SchemaUtils, transaction { }, and the statements that change data
// (insert, insertAndGetId, batchInsert, update, deleteWhere, upsert), plus the dispatch for tables, queries and columns.

import { NF, type Args, type Session } from "./interp";
import { daoDiscard, daoFlush } from "./lib-dao";
import { asFrom, builderMethod, coerce, columnMethod, dslInfix, fieldList, isFn, isSql, joinWith, newQuery, queryMethod, sqlV, whereOf } from "./lib-dsl";
import { compileErr, createSql, isObj, kt, render, typeName, unsupported, type ColDef, type Eid, type StmtV, type TableDef, type TableV, type Value } from "./model";

const obj = (kind: string, extra: object = {}): Value => ({ t: "obj", kind, ...extra }) as Value;
const ISOLATION: Record<number, string> = { 1: "READ_UNCOMMITTED", 2: "READ_COMMITTED", 4: "REPEATABLE_READ", 8: "SERIALIZABLE" };
const VALUE_NAMES = ["Database", "SchemaUtils", "StdOutSqlLogger", "SortOrder", "JoinType", "Connection"];

export function dslGlobal(s: Session, name: string, line: number, trusted: boolean | undefined, a?: Args): Value | typeof NF {
    if (a) {
        if (name === "transaction") return runTransaction(s, a, line, trusted);
        if (name === "PrimaryKey") {
            const cols = a.pos.map((c) => (isSql(c) && c.e.k === "col" ? c.e.col : null));
            if (!cols.length || cols.some((c) => !c)) throw compileErr("PrimaryKey needs columns of this table: PrimaryKey(user, tag)", line);
            return obj("pk", { cols });
        }
        if (name === "not") return dslInfix(s, "not", a.pos[0], undefined, line, trusted);
        if (name === "wrapAsExpression") {
            s.needImport(name, line, trusted);
            const q = a.pos[0];
            if (!isObj(q) || Array.isArray(q) || q.t !== "query") throw compileErr(`Type mismatch: inferred type is ${typeName(q)} but AbstractQuery<*> was expected`, line);
            return sqlV({ k: "sub", q: q.s, kt: kt("Int", true) });
        }
        return NF;
    }
    if (!VALUE_NAMES.includes(name)) return NF;
    s.needImport(name, line, trusted);
    return obj(name);
}

export function dslMember(s: Session, o: Value, name: string): Value | typeof NF {
    void s;
    if (!isObj(o) || Array.isArray(o)) return NF;
    if (o.t === "obj") {
        if (o.kind === "SortOrder" && (name === "ASC" || name === "DESC")) return { t: "enum", kind: "SortOrder", name };
        if (o.kind === "JoinType" && (name === "INNER" || name === "LEFT")) return { t: "enum", kind: "JoinType", name };
        if (o.kind === "JoinType" && ["RIGHT", "FULL", "CROSS"].includes(name)) throw unsupported(`This game understands JoinType.INNER and JoinType.LEFT. (${name} is not part of it.)`, 0);
        if (o.kind === "Connection") {
            const m = /^TRANSACTION_(READ_UNCOMMITTED|READ_COMMITTED|REPEATABLE_READ|SERIALIZABLE)$/.exec(name);
            if (m) return Number(Object.entries(ISOLATION).find(([, v]) => v === m[1])![0]);
        }
        return NF;
    }
    if (o.t === "table" && !o.ref.alias) {
        if (name === "columns") return o.ref.def.cols.map((c) => sqlV({ k: "col", col: c, kt: c.kt }));
        const c = o.ref.def.cols.find((x) => x.varName === name);
        if (c) return sqlV({ k: "col", col: c, kt: c.kt });
    }
    return NF;
}

// ---------- transaction ----------

function runTransaction(s: Session, a: Args, line: number, trusted: boolean | undefined): Value {
    s.needImport("transaction", line, trusted);
    if (!s.connected) throw s.rt("java.lang.IllegalStateException", "Please call Database.connect() before using this code", line);
    const fn = a.pos[a.pos.length - 1];
    if (!isFn(fn)) throw compileErr("transaction needs a block: transaction { ... }", line);
    const iso = a.named.transactionIsolation;
    let isolation: string | null = null;
    if (iso !== undefined) {
        isolation = typeof iso === "number" ? (ISOLATION[iso] ?? null) : null;
        if (!isolation) throw compileErr("transactionIsolation takes a constant like Connection.TRANSACTION_SERIALIZABLE.", line);
    }
    for (const k of Object.keys(a.named)) if (!["transactionIsolation", "db", "readOnly"].includes(k)) throw compileErr(`transaction has no parameter called ${k}.`, line);
    const self = obj("tx");
    const log = { isolation, nested: !!s.tx, committed: false, rolledBack: false };
    s.txLog.push(log);
    if (s.tx) return s.callFn(fn, [], self);
    s.tx = { logger: false, cache: new Map(), pending: [], isolation };
    s.db.exec("BEGIN");
    try {
        const r = s.callFn(fn, [], self);
        daoFlush(s);
        s.db.exec("COMMIT");
        log.committed = true;
        s.tx = null;
        return r;
    } catch (e) {
        try {
            s.db.exec("ROLLBACK");
        } catch {
            /* nothing was open */
        }
        log.rolledBack = true;
        s.tx = null;
        throw e;
    }
}

// ---------- statements ----------

function newStmt(def: TableDef): StmtV {
    return { t: "stmt", table: def, values: new Map(), order: [] };
}

function insertSql(def: TableDef, st: StmtV[], line: number): string {
    const cols = def.cols.filter((c) => st.some((x) => x.values.has(c)));
    if (!cols.length) return `INSERT INTO ${def.name} DEFAULT VALUES`;
    const row = (x: StmtV) => `(${cols.map((c) => (x.values.has(c) ? render(coerce(c.kt, x.values.get(c), line)) : "NULL")).join(", ")})`;
    return `INSERT INTO ${def.name} (${cols.map((c) => c.name).join(", ")}) VALUES ${st.map(row).join(", ")}`;
}

const idOf = (s: Session, def: TableDef): Value => (def.idTable ? ({ t: "eid", v: s.lastId(), table: def } as Eid) : undefined);

function doInsert(s: Session, t: TableV, a: Args, line: number): StmtV {
    const fn = a.pos[a.pos.length - 1];
    if (!isFn(fn)) throw compileErr("insert needs a block: insert { it[Users.name] = \"Ann\" }", line);
    const st = newStmt(t.ref.def);
    s.callFn(fn, [st], t);
    s.runSql(insertSql(t.ref.def, [st], line), "insert");
    st.ret = idOf(s, t.ref.def);
    return st;
}

function doUpdate(s: Session, t: TableV, a: Args, line: number): Value {
    const fns = a.pos.filter(isFn);
    if (!fns.length) throw compileErr("update needs a block: update({ where }) { it[Users.age] = 30 }", line);
    const body = fns[fns.length - 1];
    const where = fns.length > 1 ? whereOf(s, fns[0], line) : null;
    const st = newStmt(t.ref.def);
    s.callFn(body, [st], t);
    if (!st.order.length) throw s.rt("java.lang.IllegalStateException", "UPDATE with no columns to set.", line);
    const sets = st.order.map((c) => `${c.name}=${render(coerce(c.kt, st.values.get(c), line))}`).join(", ");
    s.runSql(`UPDATE ${t.ref.def.name} SET ${sets}${where ? ` WHERE ${render(where)}` : ""}`, "update");
    return s.changes();
}

function doUpsert(s: Session, t: TableV, a: Args, line: number): Value {
    if (Object.keys(a.named).length || a.pos.length !== 1) throw unsupported("This game understands upsert { ... } with the default key (the primary key), without extra arguments.", line);
    const def = t.ref.def;
    const fn = a.pos[0];
    if (!isFn(fn)) throw compileErr("upsert needs a block: upsert { it[Users.id] = 1 ... }", line);
    const st = newStmt(def);
    s.callFn(fn, [st], t);
    const keys: ColDef[] = def.pk ?? def.cols.filter((c) => c.isId);
    if (!keys.length) throw unsupported("upsert needs a table with a primary key.", line);
    const cols = def.cols.filter((c) => st.values.has(c));
    const upd = cols.filter((c) => !keys.includes(c));
    const sql = `${insertSql(def, [st], line)} ON CONFLICT (${keys.map((c) => c.name).join(", ")}) DO ${upd.length ? `UPDATE SET ${upd.map((c) => `${c.name}=EXCLUDED.${c.name}`).join(", ")}` : "NOTHING"}`;
    s.runSql(sql, "insert");
    return st;
}

function doBatch(s: Session, t: TableV, a: Args, line: number): Value {
    const [items, fn] = a.pos;
    if (!Array.isArray(items) || !isFn(fn)) throw compileErr("batchInsert needs a list and a block: batchInsert(list) { item -> this[Cities.name] = item }", line);
    const def = t.ref.def;
    const stmts = items.map((item) => {
        const st = newStmt(def);
        s.callFn(fn, [item], st);
        return st;
    });
    if (!stmts.length) return [];
    if (a.named.useMultiRowValues === true) s.runSql(insertSql(def, stmts, line), "insert");
    else for (const st of stmts) s.runSql(insertSql(def, [st], line), "insert");
    return [];
}

function createTables(s: Session, a: Args, line: number) {
    const tables = a.pos.map((x) => (isObj(x) && !Array.isArray(x) && x.t === "table" ? x.ref.def : null));
    if (tables.some((x) => !x)) throw compileErr("SchemaUtils.create needs table objects: SchemaUtils.create(Users, Cities)", line);
    const ordered: TableDef[] = [];
    const visit = (d: TableDef) => {
        if (ordered.includes(d)) return;
        ordered.push(d);
        for (const c of d.cols) if (c.refTo && tables.includes(c.refTo.table) && c.refTo.table !== d) {
            ordered.splice(ordered.indexOf(d), 1);
            visit(c.refTo.table);
            if (!ordered.includes(d)) ordered.push(d);
        }
    };
    for (const d of tables as TableDef[]) visit(d);
    for (const d of ordered) {
        s.requireTx();
        const exists = s.db.query(`SELECT name FROM sqlite_master WHERE type='table' AND name='${d.name}'`).rows.length > 0;
        if (!exists) for (const sql of createSql(d)) s.runSql(sql, "ddl");
    }
}

// ---------- method dispatch for the DSL values ----------

export function dslInvoke(s: Session, recv: Value, name: string, a: Args, line: number, trusted: boolean | undefined): Value | typeof NF {
    if (!isObj(recv) || Array.isArray(recv)) return NF;
    const p = a.pos;
    switch (recv.t) {
        case "obj": {
            if (recv.kind === "tbuild") return builderMethod(s, recv.def!, name, a, line);
            if (recv.kind === "Database" && name === "connect") {
                s.connected = true;
                return obj("db");
            }
            if (recv.kind === "SchemaUtils" && name === "create") {
                createTables(s, a, line);
                return undefined;
            }
            if (recv.kind === "SchemaUtils" && name === "drop") {
                for (const x of p) if (isObj(x) && !Array.isArray(x) && x.t === "table") s.runSql(`DROP TABLE IF EXISTS ${x.ref.def.name}`, "ddl");
                return undefined;
            }
            if (recv.kind === "tx") {
                if (name === "addLogger") {
                    if (!isObj(p[0]) || Array.isArray(p[0]) || p[0].t !== "obj" || p[0].kind !== "StdOutSqlLogger") throw compileErr("addLogger needs a logger: addLogger(StdOutSqlLogger)", line);
                    s.requireTx().logger = true;
                    return undefined;
                }
                if (name === "rollback") {
                    s.requireTx();
                    daoDiscard(s);
                    s.db.exec("ROLLBACK");
                    s.db.exec("BEGIN");
                    const last = s.txLog[s.txLog.length - 1];
                    if (last) last.rolledBack = true;
                    return undefined;
                }
                if (name === "commit") {
                    daoFlush(s);
                    s.db.exec("COMMIT");
                    s.db.exec("BEGIN");
                    return undefined;
                }
                if (name === "flushCache") {
                    daoFlush(s);
                    return undefined;
                }
            }
            return NF;
        }
        case "table":
        case "join": {
            const from = asFrom(recv)!;
            const t = recv as TableV;
            switch (name) {
                case "selectAll":
                    s.needImport(name, line, trusted);
                    return newQuery(from);
                case "select":
                    s.needImport(name, line, trusted);
                    return newQuery(from, fieldList(p, line));
                case "innerJoin":
                case "leftJoin":
                    return joinWith(s, recv, p[0], name === "innerJoin" ? "INNER" : "LEFT", [], line);
                case "join": {
                    const ty = p[1] ?? a.named.joinType;
                    if (!isObj(ty) || Array.isArray(ty) || ty.t !== "enum" || ty.kind !== "JoinType") throw compileErr("join needs a join type: join(Other, JoinType.INNER, onColumn = ..., otherColumn = ...)", line);
                    const on = p[2] ?? a.named.onColumn;
                    const other = p[3] ?? a.named.otherColumn;
                    return joinWith(s, recv, p[0], ty.name === "LEFT" ? "LEFT" : "INNER", on === undefined ? [] : [on, other], line);
                }
            }
            if (recv.t === "table") {
                if (name === "alias") {
                    s.needImport("alias", line, trusted);
                    if (typeof p[0] !== "string") throw compileErr('alias needs a name: Users.alias("u")', line);
                    return { t: "table", ref: { def: t.ref.def, alias: p[0] } };
                }
                const dml = ["insert", "insertAndGetId", "batchInsert", "update", "deleteWhere", "upsert"];
                if (dml.includes(name)) s.needImport(name, line, trusted);
                if (name === "insert") return doInsert(s, t, a, line);
                if (name === "insertAndGetId") {
                    if (!t.ref.def.idTable) throw compileErr(`insertAndGetId needs a table with an id (IntIdTable). ${t.ref.def.objName} is a plain Table.`, line);
                    return doInsert(s, t, a, line).ret;
                }
                if (name === "batchInsert") return doBatch(s, t, a, line);
                if (name === "update") return doUpdate(s, t, a, line);
                if (name === "upsert") return doUpsert(s, t, a, line);
                if (name === "deleteWhere") return deleteRows(s, t, a, line);
            }
            return NF;
        }
        case "sql":
            return columnMethod(s, recv, name, a, line, trusted);
        case "query":
            return queryMethod(s, recv, name, a, line, trusted);
    }
    return NF;
}

export function deleteRows(s: Session, t: TableV, a: Args, line: number): Value {
    const fn = a.pos[a.pos.length - 1];
    if (!isFn(fn)) throw compileErr("deleteWhere needs a condition: deleteWhere { Users.id eq 1 }", line);
    const v = s.callFn(fn, [], t);
    if (typeof v === "boolean") throw compileErr("Type mismatch: inferred type is Boolean but Op<Boolean> was expected. (Did you use == ? Write: Users.id eq 1)", line);
    if (!isSql(v) || v.e.kt.b !== "Boolean") throw compileErr(`Type mismatch: inferred type is ${typeName(v)} but Op<Boolean> was expected`, line);
    s.runSql(`DELETE FROM ${t.ref.def.name} WHERE ${render(v.e)}`, "delete");
    return s.changes();
}
