// Exposed Quest: the DAO API. Entity classes (IntEntity / IntEntityClass), properties with `by`, referencedOn and
// referrersOn, new { }, find, findById, all, the entity cache of a transaction, flushing, and eager loading with
// with() and load().

import type { Decl } from "./kotlin-parse";
import { NF, type Args, type Session } from "./interp";
import { coerce, execQuery, isFn, isSql } from "./lib-dsl";
import { allColumns, colExpr, compileErr, countSql, isObj, kt, render, typeName, unsupported, type ColDef, type EClassDef, type EClassV, type Eid, type EntityV, type PropDef, type QState, type RefV, type SqlExpr, type TableDef, type Value } from "./model";

const BOOL = kt("Boolean");
const isEntity = (v: Value): v is EntityV => isObj(v) && !Array.isArray(v) && v.t === "entity";
const isEClass = (v: Value): v is EClassV => isObj(v) && !Array.isArray(v) && v.t === "eclass";

export function initClass(s: Session, d: Extract<Decl, { k: "class" }>): Value {
    if (d.superName !== "IntEntity") throw unsupported(`This game understands entities that extend IntEntity, like: class User(id: EntityID<Int>) : IntEntity(id). (I found ${d.superName ? `": ${d.superName}"` : "no parent type"}.)`, d.line);
    s.needImport("IntEntity", d.line, d.trusted);
    const c = d.companion;
    if (!c || c.superName !== "IntEntityClass") throw unsupported(`Every entity needs a companion object that extends IntEntityClass, like: companion object : IntEntityClass<${d.name}>(Users)`, d.line);
    s.needImport("IntEntityClass", d.line, d.trusted);
    const table = c.superArgs[0] ? s.eval(c.superArgs[0].value, s.global) : null;
    if (!isObj(table) || Array.isArray(table) || table.t !== "table" || !table.ref.def.idTable) throw compileErr(`IntEntityClass<${d.name}>(...) needs an IntIdTable object, like IntEntityClass<${d.name}>(Users).`, d.line);
    for (const m of d.members) if (!m.delegate) throw unsupported(`Inside an entity, write properties with "by", like: var name by Users.name. (${m.name} is not one of those.)`, m.line);
    const def: EClassDef = { name: d.name, table: table.ref.def, decl: { members: d.members } };
    return { t: "eclass", def };
}

function props(s: Session, def: EClassDef): PropDef[] {
    if (def.props) return def.props;
    const out: PropDef[] = [];
    def.props = out;
    for (const m of def.decl.members) {
        const v = s.eval(m.delegate!, s.global);
        if (isSql(v) && v.e.k === "col") {
            if (v.e.col.table !== def.table) throw compileErr(`${def.name} reads columns of ${def.table.objName}, but ${m.name} points at ${v.e.col.table.objName}.${v.e.col.varName}.`, m.line);
            out.push({ name: m.name, kind: "col", col: v.e.col, mutable: m.mutable });
        } else if (isObj(v) && !Array.isArray(v) && v.t === "delegate") {
            if (v.kind === "referrers" && v.col.refTo!.table !== def.table) throw compileErr(`${m.name}: ${v.col.table.objName}.${v.col.varName} points at ${v.col.refTo!.table.objName}, but ${def.name} is the entity for ${def.table.objName}.`, m.line);
            if (v.kind !== "referrers" && v.col.table !== def.table) throw compileErr(`${m.name}: referencedOn needs a reference column of ${def.table.objName}, but ${v.col.table.objName}.${v.col.varName} belongs to ${v.col.table.objName}. (To list the ${v.col.table.objName} that point here, use referrersOn.)`, m.line);
            out.push({ name: m.name, kind: v.kind, col: v.col, target: v.cls, mutable: m.mutable });
        }
        else throw compileErr(`After "by" write a column (Users.name) or referencedOn / referrersOn. (${m.name} is ${typeName(v)}.)`, m.line);
    }
    return out;
}

const classByName = (s: Session, name: string, line: number): EClassDef => {
    const v = s.global_(name, line);
    if (v === NF || !isEClass(v)) throw compileErr(`Unresolved reference '${name}'.`, line);
    return v.def;
};

export const daoGlobal = (s: Session, name: string, line: number, trusted: boolean | undefined, a?: Args): Value | typeof NF => (void s, void name, void line, void trusted, void a, NF);

// ---------- cache, loading, flushing ----------

const cacheOf = (s: Session, t: TableDef) => {
    const tx = s.requireTx();
    let m = tx.cache.get(t.name);
    if (!m) tx.cache.set(t.name, (m = new Map()));
    return m;
};

function wrap(s: Session, def: EClassDef, values: Value[]): EntityV {
    const id = values[0] as number;
    const cache = cacheOf(s, def.table);
    const hit = cache.get(id);
    if (hit) return hit;
    const vals = new Map<string, Value>();
    def.table.cols.forEach((c, i) => vals.set(c.name, values[i]));
    const e: EntityV = { t: "entity", cls: def, id, vals, dirty: new Set(), deleted: false, pre: new Map() };
    cache.set(id, e);
    return e;
}

const baseQuery = (def: EClassDef, where?: SqlExpr): QState => ({ from: { base: { def: def.table }, joins: [] }, fields: allColumns({ def: def.table }), where, groupBy: [], orderBy: [], distinct: false });
const idCol = (def: EClassDef) => def.table.cols[0];
const eqExpr = (col: ColDef, v: number): SqlExpr => ({ k: "cmp", op: "=", l: colExpr(col), r: { k: "lit", v, kt: kt("Int") }, kt: BOOL });
const inExpr = (col: ColDef, ids: number[]): SqlExpr => ({ k: "in", l: colExpr(col), vals: ids.map((v) => ({ k: "lit", v, kt: kt("Int") }) as SqlExpr), neg: false, kt: BOOL });

function select(s: Session, def: EClassDef, where?: SqlExpr): EntityV[] {
    return execQuery(s, baseQuery(def, where)).map((r) => wrap(s, def, r.values));
}

function findById(s: Session, def: EClassDef, id: number): EntityV | null {
    s.requireTx();
    const hit = cacheOf(s, def.table).get(id);
    if (hit && !hit.deleted) return hit;
    return select(s, def, eqExpr(idCol(def), id))[0] ?? null;
}

export function daoDiscard(s: Session) {
    if (!s.tx) return;
    s.tx.cache.clear();
    s.tx.pending.length = 0;
}

const lit = (c: ColDef, v: Value) => render(coerce(c.kt, v, 0));

/** Send the pending inserts, updates and deletes of this transaction's entities */
export function daoFlush(s: Session) {
    const tx = s.tx;
    if (!tx || s.flushing || !tx.pending.length) return;
    s.flushing = true;
    try {
        const todo = tx.pending.splice(0);
        for (const e of todo) {
            const t = e.cls.table;
            if (e.deleted) continue;
            const cols = t.cols.filter((c) => !c.isId && e.dirty.has(c.name));
            if (e.id === null) {
                const sql = cols.length ? `INSERT INTO ${t.name} (${cols.map((c) => c.name).join(", ")}) VALUES (${cols.map((c) => lit(c, e.vals.get(c.name))).join(", ")})` : `INSERT INTO ${t.name} DEFAULT VALUES`;
                s.runSql(sql, "insert");
                e.id = s.lastId();
                e.vals.set("id", e.id);
                cacheOf(s, t).set(e.id, e);
            } else if (cols.length) s.runSql(`UPDATE ${t.name} SET ${cols.map((c) => `${c.name}=${lit(c, e.vals.get(c.name))}`).join(", ")} WHERE ${t.name}.id = ${e.id}`, "update");
            e.dirty.clear();
        }
    } finally {
        s.flushing = false;
    }
}

// ---------- eager loading ----------

function preload(s: Session, entities: EntityV[], refs: Value[], line: number) {
    const loaded = new Map<string, EntityV[]>();
    loaded.set(entities[0]?.cls.name ?? "", entities);
    for (const r of refs) {
        if (!isObj(r) || Array.isArray(r) || r.t !== "ref") throw compileErr("with() and load() need property references like City::users.", line);
        const rf = r as RefV;
        const cls = classByName(s, rf.cls, line);
        const prop = props(s, cls).find((p) => p.name === rf.name);
        if (!prop || prop.kind === "col") throw compileErr(`${rf.cls}::${rf.name} is not a reference. with() works with referencedOn and referrersOn properties.`, line);
        const owners = loaded.get(cls.name) ?? [];
        if (!owners.length) continue;
        if (prop.kind === "referrers") {
            const kids = select(s, classOfCol(s, prop, line), inExpr(prop.col, owners.map((o) => o.id!)));
            for (const o of owners) o.pre.set(prop.name, kids.filter((k) => k.vals.get(prop.col.name) === o.id));
            const key = classOfCol(s, prop, line).name;
            loaded.set(key, [...(loaded.get(key) ?? []), ...kids]);
        } else {
            const target = prop.target!;
            const ids = [...new Set(owners.map((o) => o.vals.get(prop.col.name)).filter((x): x is number => typeof x === "number"))];
            const missing = ids.filter((i) => !cacheOf(s, target.table).has(i));
            if (missing.length) select(s, target, inExpr(idCol(target), missing));
            for (const o of owners) {
                const fk = o.vals.get(prop.col.name);
                o.pre.set(prop.name, typeof fk === "number" ? (cacheOf(s, target.table).get(fk) ?? null) : null);
            }
            loaded.set(target.name, [...(loaded.get(target.name) ?? []), ...ids.map((i) => cacheOf(s, target.table).get(i)!).filter(Boolean)]);
        }
    }
}

/** The entity class that owns the foreign key column of a referrersOn property */
function classOfCol(s: Session, prop: PropDef, line: number): EClassDef {
    if (!prop.target) throw compileErr("referrersOn needs the entity class on its left, like: City referrersOn Users.city", line);
    return prop.target;
}

// ---------- members ----------

export function daoMember(s: Session, o: Value, name: string, line: number): Value | typeof NF {
    if (!isEntity(o)) return NF;
    if (name === "id") {
        if (o.id === null) daoFlush(s);
        return { t: "eid", v: o.id!, table: o.cls.table } as Eid;
    }
    const p = props(s, o.cls).find((x) => x.name === name);
    if (!p) return NF;
    if (p.kind === "col") return o.vals.get(p.col.name);
    if (p.kind === "ref" || p.kind === "optref") {
        if (o.pre.has(p.name)) return o.pre.get(p.name);
        const fk = o.vals.get(p.col.name);
        if (typeof fk !== "number") return null;
        const e = findById(s, p.target!, fk);
        if (!e) throw s.rt("org.jetbrains.exposed.v1.dao.exceptions.EntityNotFoundException", `Entity ${p.target!.name}, id=${fk} not found in the database`, line);
        return e;
    }
    const kid = p.target!;
    const owner = o;
    if (owner.pre.has(p.name)) return { t: "iter", load: () => owner.pre.get(p.name) as EntityV[] };
    return {
        t: "iter",
        load: () => select(s, kid, eqExpr(p.col, owner.id!)),
        count: () => Number(s.runSql(countSql(baseQuery(kid, eqExpr(p.col, owner.id!))), "select")!.rows[0][0]),
    };
}

export function daoSetMember(s: Session, o: Value, name: string, v: Value, line: number): void {
    if (!isEntity(o)) throw compileErr(`You cannot assign to ${name} on ${typeName(o)}.`, line);
    const p = props(s, o.cls).find((x) => x.name === name);
    if (!p) throw compileErr(`Unresolved reference '${name}'.`, line);
    if (!p.mutable) throw compileErr(`Val cannot be reassigned. Declare ${name} with var, not val.`, line);
    if (p.kind === "referrers") throw compileErr(`${name} cannot be assigned here.`, line);
    if (p.kind === "col") {
        coerce(p.col.kt, v, line);
        o.vals.set(p.col.name, v);
    } else {
        if (v !== null && !(isEntity(v) && v.cls === p.target)) throw compileErr(`Type mismatch: inferred type is ${typeName(v)} but ${p.target!.name} was expected`, line);
        if (v === null && p.kind === "ref") throw compileErr(`Null can not be a value of a non-null type ${p.target!.name}`, line);
        if (v && (v as EntityV).id === null) daoFlush(s);
        o.vals.set(p.col.name, v ? (v as EntityV).id : null);
        o.pre.delete(p.name);
    }
    o.dirty.add(p.col.name);
    const tx = s.requireTx();
    if (!tx.pending.includes(o)) tx.pending.push(o);
}

// ---------- methods ----------

const asId = (v: Value, line: number): number => {
    if (typeof v === "number") return v;
    if (isObj(v) && !Array.isArray(v) && v.t === "eid") return v.v;
    throw compileErr(`Type mismatch: inferred type is ${typeName(v)} but Int was expected`, line);
};

export function daoInvoke(s: Session, recv: Value, name: string, a: Args, line: number, trusted: boolean | undefined): Value | typeof NF {
    const p = a.pos;
    if (isEClass(recv)) {
        const def = recv.def;
        switch (name) {
            case "new": {
                const tx = s.requireTx();
                const fn = p[p.length - 1];
                if (!isFn(fn)) throw compileErr(`new needs a block: ${def.name}.new { name = "Ann" }`, line);
                const e: EntityV = { t: "entity", cls: def, id: null, vals: new Map(def.table.cols.map((c) => [c.name, null])), dirty: new Set(), deleted: false, pre: new Map() };
                s.callFn(fn, [], e);
                tx.pending.push(e);
                return e;
            }
            case "findById":
                return findById(s, def, asId(p[0], line));
            case "find": {
                if (!isFn(p[0])) throw compileErr(`find needs a condition: ${def.name}.find { Users.age greater 18 }`, line);
                const v = s.callFn(p[0], []);
                if (!isSql(v) || v.e.kt.b !== "Boolean") throw compileErr(`Type mismatch: inferred type is ${typeName(v)} but Op<Boolean> was expected`, line);
                const w = v.e;
                return { t: "iter", load: () => select(s, def, w), count: () => Number(s.runSql(countSql(baseQuery(def, w)), "select")!.rows[0][0]) };
            }
            case "all":
                return { t: "iter", load: () => select(s, def), count: () => Number(s.runSql(countSql(baseQuery(def)), "select")!.rows[0][0]) };
            case "count":
                return Number(s.runSql(countSql(baseQuery(def)), "select")!.rows[0][0]);
        }
        return NF;
    }
    if (isEntity(recv)) {
        if (name === "delete") {
            const tx = s.requireTx();
            daoFlush(s);
            s.runSql(`DELETE FROM ${recv.cls.table.name} WHERE ${recv.cls.table.name}.id = ${recv.id}`, "delete");
            recv.deleted = true;
            cacheOf(s, recv.cls.table).delete(recv.id!);
            tx.pending = tx.pending.filter((x) => x !== recv);
            return undefined;
        }
        if (name === "load") {
            s.needImport("load", line, trusted);
            daoFlush(s);
            preload(s, [recv], p, line);
            return recv;
        }
        return NF;
    }
    if (name === "with" && (Array.isArray(recv) || (isObj(recv) && !Array.isArray(recv) && recv.t === "iter"))) {
        s.needImport("with", line, trusted);
        const list = (Array.isArray(recv) ? recv : (recv as { load: () => Value[] }).load()) as Value[];
        const ents = list.filter(isEntity);
        if (ents.length) preload(s, ents, p, line);
        return list;
    }
    if (name === "count" && !p.length && isObj(recv) && !Array.isArray(recv) && recv.t === "iter" && recv.count) return recv.count();
    return NF;
}

export function daoInfix(s: Session, name: string, l: Value, r: Value, line: number): Value | typeof NF {
    void s;
    if (name !== "referencedOn" && name !== "optionalReferencedOn" && name !== "referrersOn") return NF;
    if (!isEClass(l)) throw compileErr(`${name} needs an entity class on its left, like: City ${name} Users.city`, line);
    if (!isSql(r) || r.e.k !== "col" || !r.e.col.refTo) throw compileErr(`${name} needs a reference column on its right, like: ${name === "referrersOn" ? "City referrersOn Users.city" : "City referencedOn Users.city"}`, line);
    const col = r.e.col;
    if (name === "referrersOn") return { t: "delegate", kind: "referrers", cls: l.def, col };
    if (col.refTo!.table !== l.def.table) throw compileErr(`${l.def.name} is the entity for ${l.def.table.objName}, but ${col.table.objName}.${col.varName} points at ${col.refTo!.table.objName}.`, line);
    return { t: "delegate", kind: name === "referencedOn" ? "ref" : "optref", cls: l.def, col };
}
