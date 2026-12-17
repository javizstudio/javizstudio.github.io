// A tiny multi-version database with row locks. It follows MySQL 8 InnoDB or PostgreSQL.
// Simplifications (also listed in the cheat sheet):
//  - Locks are per row. MySQL gap locks are modelled in one coarse way only: in SERIALIZABLE a scan of a table
//    shared-locks every row and blocks inserts into that table (what InnoDB does when the filter column has no index).
//  - PostgreSQL SERIALIZABLE only detects the classic two-transaction write skew (two read/write dependencies).

export type Val = number | string | boolean | null;
export type Row = Record<string, Val>;
export type DbKind = "mysql" | "postgres";
export type Iso = "RU" | "RC" | "RR" | "SER";

export type DbErr = { kind: "nowait" | "serialize" | "readwrite" | "dup"; code: string; state: string; message: string };
export type Res<T> = { t: "ok"; v: T } | { t: "blocked"; on: number[] } | { t: "err"; e: DbErr };

type Version = { seq: number; row: Row | null };
type Rec = { versions: Version[]; pending?: { tx: number; row: Row | null }; xLock?: number; sLocks: Set<number> };

export interface Tx {
    id: number;
    lane: string;
    iso: Iso;
    snap: number | null;
    startSeq: number;
    state: "active" | "committed" | "rolledback";
    commitSeq: number;
    reads: Set<string>;
    writes: Set<string>;
    keys: Set<string>;
    gaps: Set<string>;
    modified: number;
}

export interface RowView {
    id: number;
    committed: Row | null;
    pending?: { tx: number; row: Row | null };
    x?: number;
    s: number[];
}

const key = (t: string, id: number) => `${t}#${id}`;
const copy = (r: Row): Row => ({ ...r });
const err = (kind: DbErr["kind"], code: string, state: string, message: string): Res<never> => ({ t: "err", e: { kind, code, state, message } });

export class Db {
    seq = 0;
    private nextTx = 1;
    txs: Tx[] = [];
    private tables: Record<string, Map<number, Rec>> = {};

    constructor(
        public kind: DbKind,
        initial: Record<string, Row[]>,
    ) {
        for (const [t, rows] of Object.entries(initial)) {
            const m = new Map<number, Rec>();
            for (const r of rows) m.set(r.id as number, { versions: [{ seq: 0, row: copy(r) }], sLocks: new Set() });
            this.tables[t] = m;
        }
    }

    begin(lane: string, iso: Iso): Tx {
        const tx: Tx = { id: this.nextTx++, lane, iso, snap: null, startSeq: this.seq, state: "active", commitSeq: 0, reads: new Set(), writes: new Set(), keys: new Set(), gaps: new Set(), modified: 0 };
        this.txs.push(tx);
        return tx;
    }

    /** PostgreSQL has no READ UNCOMMITTED: it behaves as READ COMMITTED. */
    eff(tx: Tx): Iso {
        return this.kind === "postgres" && tx.iso === "RU" ? "RC" : tx.iso;
    }

    private snapLevel(tx: Tx) {
        const i = this.eff(tx);
        return i === "RR" || i === "SER";
    }
    private ensureSnap(tx: Tx) {
        if (this.snapLevel(tx) && tx.snap === null) tx.snap = this.seq;
    }
    /** PostgreSQL takes the transaction snapshot at the first statement of any kind. MySQL waits for the first plain SELECT. */
    private rec(t: string, id: number) {
        return this.tables[t]?.get(id);
    }
    private latest(r: Rec): Row | null {
        return r.versions.length ? r.versions[r.versions.length - 1].row : null;
    }
    private latestSeq(r: Rec) {
        return r.versions.length ? r.versions[r.versions.length - 1].seq : 0;
    }
    private current(tx: Tx, r: Rec): Row | null {
        return r.pending && r.pending.tx === tx.id ? r.pending.row : this.latest(r);
    }

    private visible(tx: Tx, r: Rec): { row: Row | null; dirty: boolean } {
        if (r.pending && r.pending.tx === tx.id) return { row: r.pending.row, dirty: false };
        const iso = this.eff(tx);
        if (iso === "RU" && r.pending) return { row: r.pending.row, dirty: true };
        const upto = iso === "RR" || iso === "SER" ? (tx.snap ?? this.seq) : Infinity;
        let row: Row | null = null;
        for (const v of r.versions) if (v.seq <= upto) row = v.row;
        return { row, dirty: false };
    }

    private holders(r: Rec, tx: Tx, mode: "share" | "update"): number[] {
        const out = new Set<number>();
        if (r.xLock !== undefined && r.xLock !== tx.id) out.add(r.xLock);
        if (mode === "update") for (const s of r.sLocks) if (s !== tx.id) out.add(s);
        return [...out];
    }

    /** A plain SELECT by primary key. */
    read(tx: Tx, t: string, id: number): Res<{ row: Row | null; dirty: boolean; contended: boolean }> {
        if (this.kind === "mysql" && tx.iso === "SER") {
            // InnoDB: with autocommit off, SERIALIZABLE turns a plain SELECT into SELECT ... FOR SHARE.
            const r = this.lockRead(tx, t, id, "share");
            return r.t === "ok" ? { t: "ok", v: { row: r.v.row, dirty: false, contended: false } } : r;
        }
        if (this.kind === "postgres" || this.snapLevel(tx)) this.ensureSnap(tx);
        tx.reads.add(key(t, id));
        const r = this.rec(t, id);
        if (!r) return { t: "ok", v: { row: null, dirty: false, contended: false } };
        const v = this.visible(tx, r);
        return { t: "ok", v: { row: v.row ? copy(v.row) : null, dirty: v.dirty, contended: !!r.pending && r.pending.tx !== tx.id } };
    }

    /** SELECT ... FOR SHARE / FOR UPDATE. Works on the latest committed row. */
    lockRead(tx: Tx, t: string, id: number, mode: "share" | "update", o: { nowait?: boolean; skip?: boolean } = {}): Res<{ row: Row | null; skipped?: boolean }> {
        const r = this.rec(t, id);
        if (!r) return { t: "ok", v: { row: null } };
        const on = this.holders(r, tx, mode);
        if (on.length) {
            if (o.skip) return { t: "ok", v: { row: null, skipped: true } };
            if (o.nowait) {
                return this.kind === "mysql" ? err("nowait", "3572", "HY000", "Statement aborted because lock(s) could not be acquired immediately and NOWAIT is set.") : err("nowait", "55P03", "55P03", "could not obtain lock on row in relation");
            }
            return { t: "blocked", on };
        }
        if (this.kind === "postgres") this.ensureSnap(tx);
        const own = !!r.pending && r.pending.tx === tx.id;
        if (this.kind === "postgres" && this.snapLevel(tx) && !own && this.latestSeq(r) > (tx.snap ?? 0)) {
            return err("serialize", "40001", "40001", "could not serialize access due to concurrent update");
        }
        const cur = this.current(tx, r);
        if (mode === "update") r.xLock = tx.id;
        else r.sLocks.add(tx.id);
        tx.keys.add(key(t, id));
        tx.reads.add(key(t, id));
        return { t: "ok", v: { row: cur ? copy(cur) : null } };
    }

    /** UPDATE / DELETE of one row. fn returns the new row, or null to delete. */
    write(tx: Tx, t: string, id: number, fn: (r: Row) => Row | null, where?: (r: Row) => boolean): Res<{ affected: number }> {
        const r = this.rec(t, id);
        if (!r) return { t: "ok", v: { affected: 0 } };
        const on = this.holders(r, tx, "update");
        if (on.length) return { t: "blocked", on };
        if (this.kind === "postgres") this.ensureSnap(tx);
        const own = !!r.pending && r.pending.tx === tx.id;
        if (this.kind === "postgres" && this.snapLevel(tx) && !own && this.latestSeq(r) > (tx.snap ?? 0)) {
            return err("serialize", "40001", "40001", "could not serialize access due to concurrent update");
        }
        const cur = this.current(tx, r);
        if (!cur || (where && !where(cur))) return { t: "ok", v: { affected: 0 } };
        r.pending = { tx: tx.id, row: fn(copy(cur)) };
        r.xLock = tx.id;
        tx.keys.add(key(t, id));
        tx.writes.add(key(t, id));
        tx.modified++;
        return { t: "ok", v: { affected: 1 } };
    }

    insert(tx: Tx, t: string, row: Row): Res<void> {
        const id = row.id as number;
        if (this.kind === "mysql") {
            const on = this.txs.filter((o) => o !== tx && o.state === "active" && o.gaps.has(t)).map((o) => o.id);
            if (on.length) return { t: "blocked", on };
        }
        let r = this.rec(t, id);
        if (r) {
            if (r.pending && r.pending.tx !== tx.id) return { t: "blocked", on: [r.pending.tx] };
            if (this.current(tx, r)) return err("dup", this.kind === "mysql" ? "1062" : "23505", this.kind === "mysql" ? "23000" : "23505", this.kind === "mysql" ? `Duplicate entry '${id}' for key '${t}.PRIMARY'` : `duplicate key value violates unique constraint "${t}_pkey"`);
        } else {
            r = { versions: [], sLocks: new Set() };
            (this.tables[t] ??= new Map()).set(id, r);
        }
        if (this.kind === "postgres") this.ensureSnap(tx);
        r.pending = { tx: tx.id, row: copy(row) };
        r.xLock = tx.id;
        tx.keys.add(key(t, id));
        tx.writes.add(key(t, id));
        tx.modified++;
        return { t: "ok", v: undefined };
    }

    /** SELECT ... WHERE <filter>. A table scan. */
    scan(tx: Tx, t: string, pred: (r: Row) => boolean): Res<{ rows: Row[] }> {
        const recs = [...(this.tables[t]?.entries() ?? [])].sort((a, b) => a[0] - b[0]);
        const rows: Row[] = [];
        if (this.kind === "mysql" && tx.iso === "SER") {
            for (const [id, r] of recs) {
                const on = this.holders(r, tx, "share");
                if (on.length) return { t: "blocked", on };
                const cur = this.current(tx, r);
                if (cur) {
                    r.sLocks.add(tx.id);
                    tx.keys.add(key(t, id));
                    if (pred(cur)) rows.push(copy(cur));
                }
            }
            tx.gaps.add(t);
            return { t: "ok", v: { rows } };
        }
        if (this.kind === "postgres" || this.snapLevel(tx)) this.ensureSnap(tx);
        tx.reads.add(`${t}#*`);
        for (const [, r] of recs) {
            const v = this.visible(tx, r);
            if (v.row && pred(v.row)) rows.push(copy(v.row));
        }
        return { t: "ok", v: { rows } };
    }

    private overlaps(reads: Set<string>, writes: Set<string>) {
        for (const r of reads) {
            if (r.endsWith("#*")) {
                const p = r.slice(0, -1);
                for (const w of writes) if (w.startsWith(p)) return true;
            } else if (writes.has(r)) return true;
        }
        return false;
    }

    commit(tx: Tx): Res<void> {
        if (this.kind === "postgres" && tx.iso === "SER" && tx.writes.size) {
            for (const o of this.txs) {
                if (o === tx || o.state !== "committed" || o.commitSeq <= (tx.snap ?? tx.startSeq)) continue;
                if (this.overlaps(tx.reads, o.writes) && this.overlaps(o.reads, tx.writes)) {
                    return err("readwrite", "40001", "40001", "could not serialize access due to read/write dependencies among transactions");
                }
            }
        }
        this.seq++;
        for (const k of tx.keys) {
            const [t, id] = k.split("#");
            const r = this.rec(t, Number(id));
            if (!r) continue;
            if (r.pending && r.pending.tx === tx.id) {
                r.versions.push({ seq: this.seq, row: r.pending.row });
                r.pending = undefined;
            }
            this.release(r, tx);
        }
        tx.state = "committed";
        tx.commitSeq = this.seq;
        return { t: "ok", v: undefined };
    }

    rollback(tx: Tx) {
        for (const k of tx.keys) {
            const [t, id] = k.split("#");
            const r = this.rec(t, Number(id));
            if (!r) continue;
            if (r.pending && r.pending.tx === tx.id) r.pending = undefined;
            this.release(r, tx);
            if (!r.versions.length && !r.pending) this.tables[t].delete(Number(id));
        }
        tx.state = "rolledback";
        tx.gaps.clear();
    }

    private release(r: Rec, tx: Tx) {
        if (r.xLock === tx.id) r.xLock = undefined;
        r.sLocks.delete(tx.id);
    }

    /** Remember this transaction's own uncommitted changes, for SAVEPOINT. */
    savepoint(tx: Tx): Map<string, Row | null> {
        const m = new Map<string, Row | null>();
        for (const k of tx.keys) {
            const [t, id] = k.split("#");
            const r = this.rec(t, Number(id));
            if (r?.pending && r.pending.tx === tx.id) m.set(k, r.pending.row ? copy(r.pending.row) : null);
        }
        return m;
    }

    /** ROLLBACK TO SAVEPOINT. InnoDB keeps row locks taken after the savepoint (rows it inserted are released). */
    rollbackTo(tx: Tx, sp: Map<string, Row | null>) {
        for (const k of tx.keys) {
            const [t, id] = k.split("#");
            const r = this.rec(t, Number(id));
            if (!r || !r.pending || r.pending.tx !== tx.id) continue;
            if (sp.has(k)) r.pending.row = sp.get(k)! ? copy(sp.get(k)!) : null;
            else {
                r.pending = undefined;
                if (!r.versions.length) {
                    this.release(r, tx);
                    this.tables[t].delete(Number(id));
                }
            }
        }
    }

    committedRows(t: string): Row[] {
        return [...(this.tables[t]?.values() ?? [])].map((r) => this.latest(r)).filter((r): r is Row => !!r).map(copy).sort((a, b) => (a.id as number) - (b.id as number));
    }
    committedRow(t: string, id: number): Row | null {
        const r = this.rec(t, id);
        return r && this.latest(r) ? copy(this.latest(r)!) : null;
    }
    tableNames() {
        return Object.keys(this.tables);
    }
    view(t: string): RowView[] {
        return [...(this.tables[t]?.entries() ?? [])]
            .sort((a, b) => a[0] - b[0])
            .map(([id, r]) => ({ id, committed: this.latest(r) ? copy(this.latest(r)!) : null, pending: r.pending ? { tx: r.pending.tx, row: r.pending.row ? copy(r.pending.row) : null } : undefined, x: r.xLock, s: [...r.sLocks] }))
            .filter((v) => v.committed || v.pending);
    }
    /** Weight InnoDB uses to pick a deadlock victim: rows changed plus locks held. */
    weight(tx: Tx) {
        return tx.modified + tx.keys.size;
    }
}
