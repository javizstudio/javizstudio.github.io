// The timeline runner: lanes of steps (plain SQL, JPA/Hibernate, Spring @Transactional) on top of db.ts.
import { Db, type DbErr, type DbKind, type Iso, type Res, type Row, type Tx, type Val } from "./db";

export type { DbKind, Iso, Row, Val };
export type Lane = "A" | "B" | "C";
export type Num = number | { v: string; add?: number; mul?: number };
export type Cond = { v: string; gte?: number; lt?: number; eq?: number };
export type LockMode = "NONE" | "OPTIMISTIC" | "OPTIMISTIC_FORCE_INCREMENT" | "PESSIMISTIC_READ" | "PESSIMISTIC_WRITE";
export type Prop = "REQUIRED" | "REQUIRES_NEW" | "NESTED" | "MANDATORY";
export type TxAttr = { prop: Prop; readOnly?: boolean; rollbackFor?: boolean };
export type ExcSpec = { cls: string; checked: boolean; msg?: string };
export type Fetch = "lazy" | "join" | "graph" | "batch";
export type Timeout = "wait" | "nowait" | "skip";

export type Op =
    | { k: "nop"; note: string }
    | { k: "begin" }
    | { k: "commit" }
    | { k: "rollback" }
    | { k: "crash"; exc: ExcSpec }
    | { k: "sel"; t: string; id: number; col: string; into: string }
    | { k: "selLock"; t: string; id: number; col: string; into: string; mode: "share" | "update"; timeout?: Timeout }
    | { k: "count"; t: string; where?: [string, Val]; into: string }
    | { k: "upd"; t: string; id: number; col: string; to: Num | { inc: number } }
    | { k: "ins"; t: string; row: Row }
    | { k: "del"; t: string; id: number }
    | { k: "find"; e: string; id: number; col?: string; into?: string; lock?: LockMode; timeout?: Timeout }
    | { k: "set"; e: string; id: number; f: string; to: Num; det?: boolean }
    | { k: "emLock"; e: string; id: number; mode: LockMode }
    | { k: "flush" }
    | { k: "clear" }
    | { k: "detach"; e: string; id: number }
    | { k: "persist"; e: string; row: Row }
    | { k: "remove"; e: string; id: number }
    | { k: "merge"; e: string; id: number }
    | { k: "jpql"; e: string; where?: [string, Val]; into: string }
    | { k: "bulk"; e: string; col: string; mul: number }
    | { k: "listAuthors"; fetch: Fetch; batch?: number; page?: number }
    | { k: "touchBooks"; fetch: Fetch; batch?: number }
    | { k: "svcEnter"; name: string; tx: TxAttr | null }
    | { k: "svcDo"; op: Op }
    | { k: "svcCall"; name: string; via: "proxy" | "self"; tx: TxAttr | null; body: Op[]; throws?: ExcSpec; catches?: boolean }
    | { k: "svcThrow"; exc: ExcSpec }
    | { k: "svcExit" };

export interface Step {
    id: string;
    lane: Lane;
    label: string;
    op: Op;
    when?: Cond;
}

export interface Config {
    db: DbKind;
    iso: Iso;
    versioned: boolean;
    flushMode?: "AUTO" | "COMMIT";
    /** true when the lanes use an EntityManager (Hibernate). Changes the exception names. */
    jpa?: boolean;
    retries?: Partial<Record<Lane, number>>;
}

export interface Built {
    cfg: Config;
    data: Record<string, Row[]>;
    tables: string[];
    lanes: Lane[];
    steps: Step[];
}

export interface Exc {
    cls: string;
    msg: string;
    cause?: string;
    code?: string;
    spring?: string;
    kind: "optimistic" | "deadlock" | "timeout" | "serialize" | "nowait" | "lazy" | "app" | "state" | "unexpected" | "dup";
    retryable?: boolean;
}

export interface LogEntry {
    lane: Lane;
    kind: "sql" | "info" | "wait" | "commit" | "rollback" | "err" | "skip" | "warn";
    text: string;
    params?: string;
}

export interface LockView {
    table: string;
    id: number | "gap";
    mode: "X" | "S" | "gap";
    holder: Lane;
}
export interface RowShown {
    id: number;
    committed: Row | null;
    pending?: { lane: Lane; row: Row | null };
}
export interface LaneView {
    status: string;
    waitingFor: Lane[];
    sql: number;
    vars: Record<string, Val>;
}
export interface Frame {
    stepId: string | null;
    lane: Lane | null;
    title: string;
    log: LogEntry[];
    tables: Record<string, RowShown[]>;
    locks: LockView[];
    lanes: Record<Lane, LaneView>;
}
export interface ReadFact {
    seq: number;
    lane: Lane;
    v: string;
    value: Val;
    dirty: boolean;
    contended: boolean;
}
export interface LaneResult {
    status: "idle" | "open" | "committed" | "rolled back" | "failed";
    exc: Exc[];
    vars: Record<string, Val>;
    sql: number;
    waited: boolean;
    retried: number;
    /** statements that started with "select" */
    selects: number;
}
export interface Trace {
    frames: Frame[];
    lanes: Record<Lane, LaneResult>;
    final: Record<string, Row[]>;
    reads: ReadFact[];
    warnings: string[];
    deadlock: { victim: Lane; survivors: Lane[] } | null;
    autoFlushes: number;
    cacheHits: number;
    savepoints: number;
    /** crash happened after at least one write by that lane */
    crashAfterWrite: boolean;
    commits: { lane: Lane; seq: number }[];
    log: LogEntry[];
}

// ---------------------------------------------------------------- entities and SQL text
export interface EntMeta {
    cls: string;
    table: string;
    cols: string[];
    version?: boolean;
}
export const ENTITIES: Record<string, EntMeta> = {
    Account: { cls: "com.example.Account", table: "account", cols: ["balance", "owner"], version: true },
    Doctor: { cls: "com.example.Doctor", table: "doctor", cols: ["name", "on_call"] },
    Purchase: { cls: "com.example.Purchase", table: "purchase", cols: ["item", "status"] },
    AuditLog: { cls: "com.example.AuditLog", table: "audit_log", cols: ["message"] },
    Author: { cls: "com.example.Author", table: "author", cols: ["name"] },
    Book: { cls: "com.example.Book", table: "book", cols: ["author_id", "title"] },
};
const alias = (t: string) => `${t[0]}1_0`;
const fmt = (v: Val) => (typeof v === "string" ? `'${v}'` : String(v));
const fmtParams = (p: Val[]) => `[${p.map(fmt).join(", ")}]`;

class Thrown extends Error {
    constructor(public exc: Exc) {
        super(exc.msg);
    }
}
class Block extends Error {
    constructor(public on: number[]) {
        super("blocked");
    }
}

interface Managed {
    e: string;
    id: number;
    loaded: Row;
    cur: Row;
    state: "managed" | "new" | "removed";
    lock: LockMode;
}
interface EM {
    map: Map<string, Managed>;
    flushMode: "AUTO" | "COMMIT" | "MANUAL";
    open: boolean;
    booksLoaded: Set<number>;
}
interface SFrame {
    name: string;
    owns: boolean;
    attr: TxAttr | null;
    suspended?: { tx: Tx | null; em: EM | null };
    sp?: Map<string, Row | null>;
}
interface LS {
    lane: Lane;
    tx: Tx | null;
    em: EM | null;
    vars: Record<string, Val>;
    queue: Step[];
    blocked: { step: Step; on: Lane[]; order: number } | null;
    logged: Set<string>;
    progress: Set<string>;
    status: LaneResult["status"];
    dead: boolean;
    exc: Exc[];
    sql: number;
    selects: number;
    retries: number;
    retried: number;
    txSteps: Step[];
    waited: boolean;
    wrote: boolean;
    sp: { frames: SFrame[]; pending: ExcSpec | null } | null;
    rbo: Set<number>;
}

export function run(b: Built, order: string[]): Trace {
    return new Runner(b).run(order);
}

class Runner {
    db: Db;
    ls: Record<Lane, LS>;
    cur: LogEntry[] = [];
    all: LogEntry[] = [];
    frames: Frame[] = [];
    reads: ReadFact[] = [];
    warnings: string[] = [];
    deadlock: Trace["deadlock"] = null;
    autoFlushes = 0;
    cacheHits = 0;
    savepoints = 0;
    crashAfterWrite = false;
    commits: { lane: Lane; seq: number }[] = [];
    blockCounter = 0;
    byId: Record<string, Step> = {};

    constructor(public b: Built) {
        this.db = new Db(b.cfg.db, b.data);
        const mk = (lane: Lane): LS => ({ lane, tx: null, em: null, vars: {}, queue: [], blocked: null, logged: new Set(), progress: new Set(), status: "idle", dead: false, exc: [], sql: 0, selects: 0, retries: b.cfg.retries?.[lane] ?? 0, retried: 0, txSteps: [], waited: false, wrote: false, sp: null, rbo: new Set() });
        this.ls = { A: mk("A"), B: mk("B"), C: mk("C") };
        for (const s of b.steps) this.byId[s.id] = s;
    }

    // ---------------------------------------------------------------- logging
    say(L: LS, kind: LogEntry["kind"], text: string, params?: string) {
        const e: LogEntry = { lane: L.lane, kind, text, params };
        this.cur.push(e);
        this.all.push(e);
    }
    /** Print a SQL statement once, even if the step has to be retried after a lock wait. */
    sql(L: LS, text: string, params: Val[]) {
        const p = fmtParams(params);
        const k = text + p;
        if (L.logged.has(k)) return;
        L.logged.add(k);
        L.sql++;
        if (text.startsWith("select")) L.selects++;
        this.say(L, "sql", text, p);
    }
    laneOfTx(id: number): Lane {
        return (this.db.txs.find((t) => t.id === id)?.lane ?? "A") as Lane;
    }

    // ---------------------------------------------------------------- exceptions
    excOf(L: LS, e: DbErr): Exc {
        const my = this.b.cfg.db === "mysql";
        const jpa = !!this.b.cfg.jpa;
        if (e.kind === "nowait") {
            return { kind: "nowait", cls: jpa ? "jakarta.persistence.PessimisticLockException" : "org.springframework.dao.CannotAcquireLockException", msg: `could not execute statement [${e.message}]`, cause: `${my ? "com.mysql.cj.jdbc.exceptions.MySQLTransactionRollbackException" : "org.postgresql.util.PSQLException"}: ${e.message}`, code: `error ${e.code}, SQLState ${e.state}`, spring: jpa ? "org.springframework.dao.PessimisticLockingFailureException" : undefined };
        }
        if (e.kind === "dup") return { kind: "dup", cls: "org.springframework.dao.DataIntegrityViolationException", msg: e.message, code: `error ${e.code}` };
        return {
            kind: "serialize",
            cls: jpa ? "org.hibernate.exception.LockAcquisitionException" : "org.springframework.dao.CannotSerializeTransactionException",
            msg: `could not execute statement [ERROR: ${e.message}]`,
            cause: `org.postgresql.util.PSQLException: ERROR: ${e.message}`,
            code: `SQLState ${e.state}`,
            spring: jpa ? "org.springframework.dao.CannotAcquireLockException" : undefined,
            retryable: true,
        };
    }
    deadlockExc(): Exc {
        if (this.b.cfg.db === "mysql") {
            return { kind: "deadlock", cls: this.b.cfg.jpa ? "org.hibernate.exception.LockAcquisitionException" : "org.springframework.dao.DeadlockLoserDataAccessException", msg: "could not execute statement [Deadlock found when trying to get lock; try restarting transaction]", cause: "com.mysql.cj.jdbc.exceptions.MySQLTransactionRollbackException: Deadlock found when trying to get lock; try restarting transaction", code: "MySQL error 1213, SQLState 40001", spring: this.b.cfg.jpa ? "org.springframework.dao.CannotAcquireLockException" : undefined, retryable: true };
        }
        return { kind: "deadlock", cls: this.b.cfg.jpa ? "org.hibernate.exception.LockAcquisitionException" : "org.springframework.dao.DeadlockLoserDataAccessException", msg: "could not execute statement [ERROR: deadlock detected]", cause: "org.postgresql.util.PSQLException: ERROR: deadlock detected", code: "SQLState 40P01", spring: this.b.cfg.jpa ? "org.springframework.dao.CannotAcquireLockException" : undefined, retryable: true };
    }
    timeoutExc(): Exc {
        if (this.b.cfg.db === "mysql") {
            return { kind: "timeout", cls: this.b.cfg.jpa ? "jakarta.persistence.PessimisticLockException" : "org.springframework.dao.CannotAcquireLockException", msg: "could not execute statement [Lock wait timeout exceeded; try restarting transaction]", cause: "com.mysql.cj.jdbc.exceptions.MySQLTransactionRollbackException: Lock wait timeout exceeded; try restarting transaction", code: "MySQL error 1205 (after innodb_lock_wait_timeout, 50 s by default)", spring: this.b.cfg.jpa ? "org.springframework.dao.PessimisticLockingFailureException" : undefined };
        }
        return { kind: "timeout", cls: "org.springframework.dao.CannotAcquireLockException", msg: "canceling statement due to lock timeout", cause: "org.postgresql.util.PSQLException: ERROR: canceling statement due to lock timeout", code: "SQLState 55P03" };
    }
    optimistic(e: string, id: number): Exc {
        const cls = ENTITIES[e].cls;
        const m = `Row was updated or deleted by another transaction (or unsaved-value mapping was incorrect) : [${cls}#${id}]`;
        return { kind: "optimistic", cls: "jakarta.persistence.OptimisticLockException", msg: m, cause: `org.hibernate.StaleObjectStateException: ${m}`, spring: "org.springframework.orm.ObjectOptimisticLockingFailureException", retryable: true };
    }
    appExc(x: ExcSpec): Exc {
        return { kind: "app", cls: x.cls, msg: x.msg ?? "boom" };
    }

    // ---------------------------------------------------------------- db helpers
    must<T>(L: LS, r: Res<T>): T {
        if (r.t === "ok") return r.v;
        if (r.t === "blocked") throw new Block(r.on);
        throw new Thrown(this.excOf(L, r.e));
    }
    /** Run a statement in the lane's transaction, or in its own transaction (autocommit) when none is open. */
    inTx<T>(L: LS, fn: (tx: Tx) => T): T {
        if (L.tx) return fn(L.tx);
        const tx = this.db.begin(L.lane, this.b.cfg.iso);
        try {
            const v = fn(tx);
            this.must(L, this.db.commit(tx));
            this.say(L, "info", "autocommit: the statement is its own transaction and is committed now");
            return v;
        } catch (e) {
            this.db.rollback(tx);
            throw e;
        }
    }
    newTx(L: LS) {
        L.tx = this.db.begin(L.lane, this.b.cfg.iso);
        L.status = "open";
    }
    newEm(mode: EM["flushMode"]): EM {
        return { map: new Map(), flushMode: mode, open: true, booksLoaded: new Set() };
    }
    endTx(L: LS, how: "commit" | "rollback") {
        if (!L.tx) return;
        if (how === "commit") {
            const r = this.db.commit(L.tx);
            if (r.t === "err") {
                this.db.rollback(L.tx);
                L.tx = null;
                this.closeEm(L);
                throw new Thrown(this.excOf(L, r.e));
            }
        } else this.db.rollback(L.tx);
        L.tx = null;
        this.closeEm(L);
    }
    closeEm(L: LS) {
        if (!L.em || !L.em.open) return;
        for (const [k, m] of L.em.map) if (m.state !== "new") this.detached.set(`${L.lane}:${k}`, { ...m.loaded });
        L.em.open = false;
    }
    num(L: LS, n: Num): number {
        if (typeof n === "number") return n;
        const v = Number(L.vars[n.v] ?? 0);
        return v * (n.mul ?? 1) + (n.add ?? 0);
    }
    condOk(L: LS, c?: Cond) {
        if (!c) return true;
        const v = Number(L.vars[c.v] ?? 0);
        return (c.gte === undefined || v >= c.gte) && (c.lt === undefined || v < c.lt) && (c.eq === undefined || v === c.eq);
    }
    recordRead(L: LS, v: string | undefined, value: Val, dirty: boolean, contended: boolean) {
        if (!v) return;
        L.vars[v] = value;
        this.reads.push({ seq: this.db.seq, lane: L.lane, v, value, dirty, contended });
    }

    // ---------------------------------------------------------------- scheduler
    run(order: string[]): Trace {
        this.snap(null, null, "Start");
        for (const id of order) {
            const step = this.byId[id];
            if (!step) continue;
            const L = this.ls[step.lane];
            if (L.dead) {
                this.say(L, "skip", `skipped: ${step.label} (lane ${L.lane} already failed)`);
                this.snap(step, L, step.label);
                continue;
            }
            L.queue.push(step);
            if (L.blocked) this.say(L, "wait", `queued: ${step.label} (lane ${L.lane} is still waiting for a lock)`);
            this.settle();
            this.snap(step, L, step.label);
        }
        // Whatever is still blocked at the end waits until the lock wait timeout fires.
        for (let guard = 0; guard < 6; guard++) {
            const waiting = Object.values(this.ls).filter((l) => l.blocked).sort((a, b) => a.blocked!.order - b.blocked!.order);
            if (!waiting.length) break;
            const L = waiting[0];
            this.say(L, "info", "…time passes. Nobody released the lock.");
            this.fail(L, this.timeoutExc(), L.blocked!.step);
            L.blocked = null;
            this.settle();
            this.snap(null, L, "Lock wait timeout");
        }
        const lanes = {} as Record<Lane, LaneResult>;
        for (const l of ["A", "B", "C"] as Lane[]) {
            const L = this.ls[l];
            lanes[l] = { status: L.status, exc: L.exc, vars: L.vars, sql: L.sql, waited: L.waited, retried: L.retried, selects: L.selects };
        }
        const final: Record<string, Row[]> = {};
        for (const t of this.db.tableNames()) final[t] = this.db.committedRows(t);
        return { frames: this.frames, lanes, final, reads: this.reads, warnings: this.warnings, deadlock: this.deadlock, autoFlushes: this.autoFlushes, cacheHits: this.cacheHits, savepoints: this.savepoints, crashAfterWrite: this.crashAfterWrite, commits: this.commits, log: this.all };
    }

    settle() {
        for (let guard = 0; guard < 200; guard++) {
            let progress = false;
            for (const L of Object.values(this.ls)) {
                if (L.blocked) {
                    const st = L.blocked.step;
                    const r = this.exec(L, st, true);
                    if (r === "blocked") continue;
                    progress = true;
                }
                while (!L.blocked && L.queue.length) {
                    const st = L.queue.shift()!;
                    if (L.dead) {
                        this.say(L, "skip", `skipped: ${st.label}`);
                        continue;
                    }
                    this.exec(L, st, false);
                    progress = true;
                }
            }
            if (this.resolveDeadlock()) progress = true;
            if (!progress) return;
        }
    }

    resolveDeadlock(): boolean {
        const blocked = Object.values(this.ls).filter((l) => l.blocked);
        const edges = (l: LS) => l.blocked!.on.filter((o) => o !== l.lane).map((o) => this.ls[o]).filter((o) => o.blocked);
        for (const start of blocked) {
            const path: LS[] = [];
            const seen = new Set<Lane>();
            const dfs = (l: LS): LS[] | null => {
                if (path.includes(l)) return path.slice(path.indexOf(l));
                if (seen.has(l.lane)) return null;
                seen.add(l.lane);
                path.push(l);
                for (const n of edges(l)) {
                    const c = dfs(n);
                    if (c) return c;
                }
                path.pop();
                return null;
            };
            const cycle = dfs(start);
            if (!cycle) continue;
            let victim: LS;
            if (this.b.cfg.db === "mysql") {
                // InnoDB rolls back the transaction with the lowest weight (rows changed + locks held). A tie goes to the one that asked last.
                const w = (l: LS) => this.db.weight(l.tx!);
                victim = [...cycle].sort((a, b) => w(a) - w(b) || b.blocked!.order - a.blocked!.order)[0];
            } else {
                // PostgreSQL: the transaction that has waited longest runs the deadlock check first and aborts itself.
                victim = [...cycle].sort((a, b) => a.blocked!.order - b.blocked!.order)[0];
            }
            const step = victim.blocked!.step;
            victim.blocked = null;
            this.deadlock = { victim: victim.lane, survivors: cycle.filter((c) => c !== victim).map((c) => c.lane) };
            this.say(victim, "warn", this.b.cfg.db === "mysql" ? `InnoDB found a deadlock between ${cycle.map((c) => c.lane).join(" and ")}. It rolls back ${victim.lane} (the smaller transaction).` : `PostgreSQL found a deadlock between ${cycle.map((c) => c.lane).join(" and ")}. ${victim.lane} waited longest, so it aborts.`);
            this.fail(victim, this.deadlockExc(), step);
            return true;
        }
        return false;
    }

    exec(L: LS, step: Step, retry: boolean): "done" | "blocked" {
        if (!retry && step.op.k === "begin") L.txSteps = [];
        try {
            if (!this.condOk(L, step.when)) {
                this.say(L, "skip", `skipped: ${step.label} (condition is false)`);
            } else {
                this.doOp(L, step.op, step);
            }
            L.blocked = null;
            L.logged.clear();
            L.progress.clear();
            if (!L.txSteps.includes(step)) L.txSteps.push(step);
            return "done";
        } catch (e) {
            if (e instanceof Block) {
                const on = [...new Set(e.on.map((t) => this.laneOfTx(t)))];
                if (!L.blocked) {
                    L.blocked = { step, on, order: ++this.blockCounter };
                    L.waited = true;
                    this.say(L, "wait", `⏳ ${L.lane} waits for ${on.join(" and ")} to release a lock`);
                } else L.blocked.on = on;
                return "blocked";
            }
            L.blocked = null;
            L.logged.clear();
            L.progress.clear();
            if (!L.txSteps.includes(step)) L.txSteps.push(step);
            if (e instanceof Thrown) {
                this.fail(L, e.exc, step);
                return "done";
            }
            throw e;
        }
    }

    /** An exception reaches the application: the transaction is rolled back and the lane stops (or retries). */
    fail(L: LS, x: Exc, step: Step) {
        L.exc.push(x);
        this.say(L, "err", `${x.cls}: ${x.msg}`);
        if (x.cause) this.say(L, "err", `   Caused by: ${x.cause}`);
        if (x.code) this.say(L, "err", `   (${x.code})`);
        if (x.spring) this.say(L, "info", `With Spring Data the exception is translated to ${x.spring}`);
        if (L.sp) {
            // inside a Spring call tree the lane stops; the transaction manager rolls back whatever is open
            L.sp = null;
        }
        if (L.tx) {
            this.db.rollback(L.tx);
            L.tx = null;
            this.say(L, "rollback", `${L.lane}: transaction rolled back`);
        }
        this.closeEm(L);
        L.status = "failed";
        if (x.retryable && L.retries > 0 && L.txSteps.length) {
            L.retries--;
            L.retried++;
            this.say(L, "info", `↻ retry: ${L.lane} runs the whole transaction again`);
            const again = L.txSteps.map((s, i) => ({ ...s, id: `${s.id}~r${L.retried}`, label: i === 0 ? `${s.label} (retry)` : s.label }));
            L.queue = [...again, ...L.queue];
            L.txSteps = [];
            L.status = "idle";
            L.vars = { ...L.vars };
            return;
        }
        L.dead = true;
        L.queue = [];
        void step;
    }

    // ---------------------------------------------------------------- operations
    doOp(L: LS, op: Op, step: Step) {
        const cfg = this.b.cfg;
        switch (op.k) {
            case "nop":
                this.say(L, "skip", `(${op.note})`);
                return;
            case "begin":
                if (L.tx) return;
                this.newTx(L);
                if (cfg.jpa) L.em = this.newEm(cfg.flushMode ?? "AUTO");
                this.say(L, "info", cfg.jpa ? "begin  (a new EntityManager / persistence context is opened)" : "begin");
                return;
            case "commit":
                this.commit(L);
                return;
            case "rollback":
                if (L.tx) {
                    this.endTx(L, "rollback");
                    L.status = "rolled back";
                    this.say(L, "rollback", `${L.lane}: rollback. All uncommitted changes of ${L.lane} are undone`);
                } else this.say(L, "info", "rollback with no open transaction does nothing");
                return;
            case "crash":
                this.crashAfterWrite = this.crashAfterWrite || L.wrote;
                this.say(L, "err", `${op.exc.cls}: ${op.exc.msg ?? "boom"}`);
                L.exc.push(this.appExc(op.exc));
                if (L.tx) {
                    this.endTx(L, "rollback");
                    this.say(L, "rollback", `${L.lane}: the connection is rolled back because the application failed`);
                    L.status = "failed";
                } else L.status = "failed";
                L.dead = true;
                L.queue = [];
                return;
            case "sel": {
                this.sql(L, `select ${op.col} from ${op.t} where id=?`, [op.id]);
                const r = this.inTx(L, (tx) => this.must(L, this.db.read(tx, op.t, op.id)));
                this.recordRead(L, op.into, r.row ? r.row[op.col] : null, r.dirty, r.contended);
                if (r.dirty) this.say(L, "warn", `${L.lane} read an UNCOMMITTED value (a dirty read)`);
                return;
            }
            case "selLock": {
                const to = op.timeout ?? "wait";
                this.sql(L, `select ${op.col} from ${op.t} where id=? for ${op.mode === "update" ? "update" : "share"}${to === "nowait" ? " nowait" : to === "skip" ? " skip locked" : ""}`, [op.id]);
                const r = this.inTx(L, (tx) => this.must(L, this.db.lockRead(tx, op.t, op.id, op.mode, { nowait: to === "nowait", skip: to === "skip" })));
                this.recordRead(L, op.into, r.row ? r.row[op.col] : null, false, false);
                return;
            }
            case "count": {
                this.sql(L, `select count(*) from ${op.t}${op.where ? ` where ${op.where[0]}=?` : ""}`, op.where ? [op.where[1]] : []);
                const r = this.inTx(L, (tx) => this.must(L, this.db.scan(tx, op.t, (row) => !op.where || row[op.where[0]] === op.where[1])));
                this.recordRead(L, op.into, r.rows.length, false, false);
                return;
            }
            case "upd": {
                const inc = typeof op.to === "object" && "inc" in op.to;
                const value = inc ? (op.to as { inc: number }).inc : this.num(L, op.to as Num);
                this.sql(L, inc ? `update ${op.t} set ${op.col}=${op.col}+? where id=?` : `update ${op.t} set ${op.col}=? where id=?`, [value, op.id]);
                this.inTx(L, (tx) => this.must(L, this.db.write(tx, op.t, op.id, (r) => ({ ...r, [op.col]: inc ? Number(r[op.col]) + value : value }))));
                L.wrote = true;
                return;
            }
            case "ins": {
                const cols = [...Object.keys(op.row).filter((c) => c !== "id"), "id"];
                this.sql(L, `insert into ${op.t} (${cols.join(",")}) values (${cols.map(() => "?").join(",")})`, cols.map((c) => op.row[c]));
                this.inTx(L, (tx) => this.must(L, this.db.insert(tx, op.t, op.row)));
                L.wrote = true;
                return;
            }
            case "del":
                this.sql(L, `delete from ${op.t} where id=?`, [op.id]);
                this.inTx(L, (tx) => this.must(L, this.db.write(tx, op.t, op.id, () => null)));
                L.wrote = true;
                return;
            default:
                this.jpaOp(L, op, step);
        }
    }

    commit(L: LS) {
        if (!L.tx) {
            this.say(L, "info", "commit with no open transaction does nothing");
            return;
        }
        if (L.em && L.em.flushMode !== "MANUAL") this.flush(L, true);
        if (L.em) this.checkOptimisticLocks(L);
        this.endTx(L, "commit");
        this.commits.push({ lane: L.lane, seq: this.db.seq });
        L.status = "committed";
        this.say(L, "commit", `${L.lane}: commit. The changes of ${L.lane} are now visible to everyone`);
    }

    // ---------------------------------------------------------------- JPA
    emOf(L: LS): EM {
        if (!L.em || !L.em.open || !L.tx) {
            this.say(L, "info", "(no transaction was open: a new one is started for you)");
            this.newTx(L);
            L.em = this.newEm(this.b.cfg.flushMode ?? "AUTO");
        }
        return L.em!;
    }
    versioned(e: string) {
        return !!ENTITIES[e].version && this.b.cfg.versioned;
    }
    selectSql(e: string, lock: LockMode, to: Timeout) {
        const m = ENTITIES[e];
        const a = alias(m.table);
        const cols = ["id", ...m.cols, ...(this.versioned(e) ? ["version"] : [])].map((c) => `${a}.${c}`).join(",");
        const suffix = lock === "PESSIMISTIC_WRITE" ? " for update" : lock === "PESSIMISTIC_READ" ? " for share" : "";
        const wait = suffix && to === "nowait" ? " nowait" : suffix && to === "skip" ? " skip locked" : "";
        return `select ${cols} from ${m.table} ${a} where ${a}.id=?${suffix}${wait}`;
    }
    dirty(m: Managed) {
        return ENTITIES[m.e].cols.some((c) => m.cur[c] !== m.loaded[c]);
    }

    jpaOp(L: LS, op: Op, step: Step) {
        void step;
        switch (op.k) {
            case "find": {
                const em = this.emOf(L);
                const key = `${op.e}#${op.id}`;
                const hit = em.map.get(key);
                const lock = op.lock ?? "NONE";
                if (hit && hit.state !== "removed") {
                    this.cacheHits++;
                    this.say(L, "info", `em.find(${op.e}, ${op.id}): found in the first-level cache, no SQL`);
                    if (lock === "PESSIMISTIC_WRITE" || lock === "PESSIMISTIC_READ") this.pessimisticOnManaged(L, hit, lock);
                    if (lock === "OPTIMISTIC" || lock === "OPTIMISTIC_FORCE_INCREMENT") hit.lock = lock;
                    this.recordRead(L, op.into, op.col ? hit.cur[op.col] : null, false, false);
                    return;
                }
                const to = op.timeout ?? "wait";
                this.sql(L, this.selectSql(op.e, lock, to), [op.id]);
                const t = ENTITIES[op.e].table;
                const res = this.must(
                    L,
                    lock === "PESSIMISTIC_WRITE" || lock === "PESSIMISTIC_READ"
                        ? ((): Res<{ row: Row | null; dirty: boolean; contended: boolean }> => {
                              const r = this.db.lockRead(L.tx!, t, op.id, lock === "PESSIMISTIC_WRITE" ? "update" : "share", { nowait: to === "nowait", skip: to === "skip" });
                              return r.t === "ok" ? { t: "ok", v: { row: r.v.row, dirty: false, contended: false } } : r;
                          })()
                        : this.db.read(L.tx!, t, op.id),
                );
                if (res.dirty) this.say(L, "warn", `${L.lane} read an UNCOMMITTED value (a dirty read)`);
                if (!res.row) {
                    this.say(L, "info", `em.find returned null (no row, or the row is locked and SKIP LOCKED was used)`);
                    this.recordRead(L, op.into, null, false, false);
                    return;
                }
                em.map.set(key, { e: op.e, id: op.id, loaded: { ...res.row }, cur: { ...res.row }, state: "managed", lock });
                this.recordRead(L, op.into, op.col ? res.row[op.col] : null, res.dirty, res.contended);
                return;
            }
            case "set": {
                const m = !op.det && L.em && L.em.open && L.tx ? L.em.map.get(`${op.e}#${op.id}`) : undefined;
                const v = this.num(L, op.to);
                if (!m) {
                    this.say(L, "info", `${op.e}#${op.id} is detached: the setter changes only your Java object, Hibernate does not see it`);
                    L.vars[`det:${op.e}#${op.id}.${op.f}`] = v;
                    return;
                }
                m.cur[op.f] = v;
                this.say(L, "info", `entity.set${op.f[0].toUpperCase()}${op.f.slice(1)}(${v})  (only in memory, no SQL yet)`);
                return;
            }
            case "emLock":
                this.emLock(L, op);
                return;
            case "flush":
                this.emOf(L);
                this.flush(L, true);
                return;
            case "clear": {
                if (!L.em || !L.em.open) {
                    this.say(L, "info", "em.clear(): the persistence context is already closed, nothing to do");
                    return;
                }
                const em = L.em;
                const n = em.map.size;
                for (const [k, m] of em.map) this.detachCopy(L, k, m);
                em.map.clear();
                this.say(L, "info", `em.clear(): ${n} entit${n === 1 ? "y is" : "ies are"} detached. Changes not yet flushed are lost`);
                return;
            }
            case "detach": {
                if (!L.em || !L.em.open) {
                    this.say(L, "info", "em.detach(): the persistence context is already closed, nothing to do");
                    return;
                }
                const em = L.em;
                const k = `${op.e}#${op.id}`;
                const m = em.map.get(k);
                if (m) {
                    this.detachCopy(L, k, m);
                    em.map.delete(k);
                    this.say(L, "info", `em.detach(${op.e}#${op.id}): it is no longer managed. Changes not yet flushed are lost`);
                }
                return;
            }
            case "persist": {
                const em = this.emOf(L);
                const k = `${op.e}#${op.row.id}`;
                if (this.detached.has(`${L.lane}:${k}`)) {
                    throw new Thrown({ kind: "app", cls: "jakarta.persistence.PersistenceException", msg: `org.hibernate.PersistentObjectException: detached entity passed to persist: ${ENTITIES[op.e].cls}` });
                }
                em.map.set(k, { e: op.e, id: op.row.id as number, loaded: {}, cur: { ...op.row }, state: "new", lock: "NONE" });
                this.say(L, "info", `em.persist(${op.e}#${op.row.id}): now managed. The INSERT happens at flush`);
                return;
            }
            case "remove": {
                const em = this.emOf(L);
                const m = em.map.get(`${op.e}#${op.id}`);
                if (m) {
                    m.state = "removed";
                    this.say(L, "info", `em.remove(${op.e}#${op.id}): the DELETE happens at flush`);
                }
                return;
            }
            case "merge":
                this.merge(L, op);
                return;
            case "jpql":
                this.jpql(L, op);
                return;
            case "bulk":
                this.bulk(L, op);
                return;
            case "listAuthors":
                this.listAuthors(L, op);
                return;
            case "touchBooks":
                this.touchBooks(L, op);
                return;
            default:
                this.svcOp(L, op, step);
        }
    }

    detached = new Map<string, Row>();
    detachCopy(L: LS, k: string, m: Managed) {
        this.detached.set(`${L.lane}:${k}`, { ...m.loaded });
        this.say(L, "info", `(${k} is now a detached object. Its state is kept in your variable)`);
    }

    pessimisticOnManaged(L: LS, m: Managed, mode: LockMode) {
        const t = ENTITIES[m.e].table;
        const a = alias(t);
        const v = this.versioned(m.e);
        this.sql(L, `select ${a}.id from ${t} ${a} where ${a}.id=?${v ? ` and ${a}.version=?` : ""} for ${mode === "PESSIMISTIC_WRITE" ? "update" : "share"}`, v ? [m.id, m.loaded.version ?? 0] : [m.id]);
        this.must(L, this.db.lockRead(L.tx!, t, m.id, mode === "PESSIMISTIC_WRITE" ? "update" : "share"));
    }

    emLock(L: LS, op: Extract<Op, { k: "emLock" }>) {
        this.emOf(L);
        const m = L.em!.map.get(`${op.e}#${op.id}`);
        if (!m) return;
        if (op.mode === "PESSIMISTIC_WRITE" || op.mode === "PESSIMISTIC_READ") this.pessimisticOnManaged(L, m, op.mode);
        else {
            m.lock = op.mode;
            this.say(L, "info", `em.lock(${op.e}#${op.id}, ${op.mode}): remembered, it is applied at flush/commit`);
        }
    }

    /** Flush: inserts, then updates, then deletes (the order Hibernate uses). */
    flush(L: LS, atCommit = false) {
        const em = L.em;
        if (!em || !L.tx) return;
        const tx = L.tx;
        for (const m of [...em.map.values()].filter((x) => x.state === "new")) {
            const meta = ENTITIES[m.e];
            const cols = [...meta.cols, ...(this.versioned(m.e) ? ["version"] : []), "id"];
            if (this.versioned(m.e) && m.cur.version === undefined) m.cur.version = 0;
            this.sql(L, `insert into ${meta.table} (${cols.join(",")}) values (${cols.map(() => "?").join(",")})`, cols.map((c) => m.cur[c] ?? null));
            const row: Row = { id: m.id, ...m.cur };
            this.must(L, this.db.insert(tx, meta.table, row));
            L.wrote = true;
            m.state = "managed";
            m.loaded = { ...m.cur };
        }
        for (const m of [...em.map.values()].filter((x) => x.state === "managed")) {
            const meta = ENTITIES[m.e];
            const v = this.versioned(m.e);
            const forcedKey = `${L.lane}:${m.e}#${m.id}`;
            const forced = atCommit && v && m.lock === "OPTIMISTIC_FORCE_INCREMENT" && !this.forcedDone.has(forcedKey);
            const dirty = this.dirty(m);
            if (!dirty && !forced) continue;
            const oldV = Number(m.loaded.version ?? 0);
            const newV = oldV + 1;
            const cols = dirty ? meta.cols : [];
            const set = [...cols.map((c) => `${c}=?`), ...(v ? ["version=?"] : [])].join(",");
            this.sql(L, `update ${meta.table} set ${set} where id=?${v ? " and version=?" : ""}`, [...cols.map((c) => m.cur[c] ?? null), ...(v ? [newV] : []), m.id, ...(v ? [oldV] : [])]);
            const res = this.must(
                L,
                this.db.write(
                    tx,
                    meta.table,
                    m.id,
                    (r) => {
                        const out = { ...r };
                        for (const c of cols) out[c] = m.cur[c];
                        if (v) out.version = newV;
                        return out;
                    },
                    v ? (r) => Number(r.version ?? 0) === oldV : undefined,
                ),
            );
            L.wrote = true;
            if (res.affected === 0) throw new Thrown(this.optimistic(m.e, m.id));
            m.loaded = { ...m.cur };
            if (v) {
                m.loaded.version = newV;
                m.cur.version = newV;
            }
            if (m.lock === "OPTIMISTIC_FORCE_INCREMENT") this.forcedDone.add(forcedKey);
        }
        for (const m of [...em.map.values()].filter((x) => x.state === "removed")) {
            const meta = ENTITIES[m.e];
            const v = this.versioned(m.e);
            this.sql(L, `delete from ${meta.table} where id=?${v ? " and version=?" : ""}`, v ? [m.id, m.loaded.version ?? 0] : [m.id]);
            const oldV = Number(m.loaded.version ?? 0);
            const res = this.must(L, this.db.write(tx, meta.table, m.id, () => null, v ? (r) => Number(r.version ?? 0) === oldV : undefined));
            L.wrote = true;
            if (res.affected === 0 && v) throw new Thrown(this.optimistic(m.e, m.id));
            em.map.delete(`${m.e}#${m.id}`);
        }
    }
    forcedDone = new Set<string>();

    checkOptimisticLocks(L: LS) {
        const em = L.em!;
        for (const m of em.map.values()) {
            if (m.state !== "managed" || !this.versioned(m.e)) continue;
            if (m.lock === "OPTIMISTIC") {
                const t = ENTITIES[m.e].table;
                const a = alias(t);
                this.sql(L, `select ${a}.version from ${t} ${a} where ${a}.id=?`, [m.id]);
                const r = this.must(L, this.db.read(L.tx!, t, m.id));
                if (!r.row || Number(r.row.version ?? 0) !== Number(m.loaded.version ?? 0)) throw new Thrown(this.optimistic(m.e, m.id));
            }
        }
    }

    merge(L: LS, op: Extract<Op, { k: "merge" }>) {
        const em = this.emOf(L);
        const k = `${op.e}#${op.id}`;
        const det = this.detached.get(`${L.lane}:${k}`);
        const edits: Record<string, Val> = {};
        for (const c of ENTITIES[op.e].cols) {
            const v = L.vars[`det:${k}.${c}`];
            if (v !== undefined) edits[c] = v;
        }
        let m = em.map.get(k);
        if (!m) {
            this.sql(L, this.selectSql(op.e, "NONE", "wait"), [op.id]);
            const r = this.must(L, this.db.read(L.tx!, ENTITIES[op.e].table, op.id));
            if (!r.row) throw new Thrown({ kind: "app", cls: "jakarta.persistence.EntityNotFoundException", msg: "row is gone" });
            m = { e: op.e, id: op.id, loaded: { ...r.row }, cur: { ...r.row }, state: "managed", lock: "NONE" };
            em.map.set(k, m);
        }
        if (this.versioned(op.e) && det && Number(det.version ?? 0) !== Number(m.cur.version ?? 0)) {
            throw new Thrown(this.optimistic(op.e, op.id));
        }
        Object.assign(m.cur, edits);
        this.say(L, "info", `em.merge(${k}): the detached state is copied onto the managed instance${this.versioned(op.e) ? " (versions matched)" : " (no @Version, so nothing is compared)"}. The UPDATE happens at flush`);
    }

    jpql(L: LS, op: Extract<Op, { k: "jpql" }>) {
        const em = this.emOf(L);
        const meta = ENTITIES[op.e];
        const touched = [...em.map.values()].some((m) => ENTITIES[m.e].table === meta.table && (m.state !== "managed" || this.dirty(m)));
        if (em.flushMode === "AUTO" && touched) {
            this.say(L, "info", "auto flush: Hibernate flushes pending changes before a query that reads the same table");
            this.autoFlushes++;
            this.flush(L);
        } else if (touched) this.say(L, "info", `flush mode is ${em.flushMode}: pending changes are NOT flushed before the query, so the query cannot see them`);
        const a = alias(meta.table);
        const cols = ["id", ...meta.cols, ...(this.versioned(op.e) ? ["version"] : [])].map((c) => `${a}.${c}`).join(",");
        this.sql(L, `select ${cols} from ${meta.table} ${a}${op.where ? ` where ${a}.${op.where[0]}=?` : ""}`, op.where ? [op.where[1]] : []);
        const r = this.must(L, this.db.scan(L.tx!, meta.table, (row) => !op.where || row[op.where[0]] === op.where[1]));
        for (const row of r.rows) {
            const k = `${op.e}#${row.id}`;
            if (!em.map.has(k)) em.map.set(k, { e: op.e, id: row.id as number, loaded: { ...row }, cur: { ...row }, state: "managed", lock: "NONE" });
        }
        this.recordRead(L, op.into, r.rows.length, false, false);
    }

    bulk(L: LS, op: Extract<Op, { k: "bulk" }>) {
        const em = this.emOf(L);
        const meta = ENTITIES[op.e];
        const touched = [...em.map.values()].some((m) => ENTITIES[m.e].table === meta.table && (m.state !== "managed" || this.dirty(m)));
        if (em.flushMode === "AUTO" && touched) {
            this.autoFlushes++;
            this.say(L, "info", "auto flush before the bulk update");
            this.flush(L);
        }
        this.sql(L, `update ${meta.table} set ${op.col}=${op.col}*?`, [op.mul]);
        for (const row of this.db.committedRows(meta.table)) {
            const k = `bulk${row.id}`;
            if (L.progress.has(k)) continue;
            this.must(L, this.db.write(L.tx!, meta.table, row.id as number, (r) => ({ ...r, [op.col]: Number(r[op.col]) * op.mul })));
            L.progress.add(k);
            L.wrote = true;
        }
        this.say(L, "info", "a bulk JPQL update goes straight to the database. The persistence context is NOT updated: entities already loaded keep their old values");
    }

    listAuthors(L: LS, op: Extract<Op, { k: "listAuthors" }>) {
        const em = this.emOf(L);
        let authors = this.must(L, this.db.scan(L.tx!, "author", () => true)).rows;
        const collectionFetch = op.fetch === "join" || op.fetch === "graph";
        if (collectionFetch) {
            this.sql(L, `select a1_0.id,b1_0.author_id,b1_0.id,b1_0.title,a1_0.name from author a1_0 ${op.fetch === "join" ? "join" : "left join"} book b1_0 on a1_0.id=b1_0.author_id`, []);
            if (op.page) {
                const w = "HHH90003004: firstResult/maxResults specified with collection fetch; applying in memory";
                this.warnings.push(w);
                this.say(L, "warn", `WARN  ${w}`);
                this.say(L, "info", "Hibernate loaded every author with every book and cut the page in Java. The database never saw LIMIT.");
                authors = authors.slice(0, op.page);
            }
            for (const a of authors) em.booksLoaded.add(a.id as number);
        } else {
            this.sql(L, `select a1_0.id,a1_0.name from author a1_0${op.page ? " limit ?" : ""}`, op.page ? [op.page] : []);
            if (op.page) authors = authors.slice(0, op.page);
        }
        for (const a of authors) {
            const k = `Author#${a.id}`;
            if (!em.map.has(k)) em.map.set(k, { e: "Author", id: a.id as number, loaded: { ...a }, cur: { ...a }, state: "managed", lock: "NONE" });
        }
        L.vars.authors = authors.length;
    }

    touchBooks(L: LS, op: Extract<Op, { k: "touchBooks" }>) {
        const em = L.em;
        if (!em) throw new Thrown({ kind: "lazy", cls: "org.hibernate.LazyInitializationException", msg: "no persistence context" });
        const authors = [...em.map.values()].filter((m) => m.e === "Author").map((m) => m.id);
        let total = 0;
        const pending = authors.filter((id) => !em.booksLoaded.has(id));
        if (pending.length && (!em.open || !L.tx)) {
            throw new Thrown({ kind: "lazy", cls: "org.hibernate.LazyInitializationException", msg: "failed to lazily initialize a collection of role: com.example.Author.books: could not initialize proxy - no Session" });
        }
        const tx = L.tx!;
        if (op.fetch === "batch" && op.batch) {
            for (let i = 0; i < pending.length; i += op.batch) {
                const ids = pending.slice(i, i + op.batch);
                this.sql(L, `select b1_0.author_id,b1_0.id,b1_0.title from book b1_0 where b1_0.author_id in (${ids.map(() => "?").join(",")})`, ids);
                this.must(L, this.db.scan(tx, "book", () => true));
                for (const id of ids) em.booksLoaded.add(id);
            }
        } else {
            for (const id of pending) {
                this.sql(L, "select b1_0.author_id,b1_0.id,b1_0.title from book b1_0 where b1_0.author_id=?", [id]);
                this.must(L, this.db.scan(tx, "book", () => true));
                em.booksLoaded.add(id);
            }
        }
        for (const b of this.db.committedRows("book")) if (authors.includes(b.author_id as number)) total++;
        L.vars.books = total;
        this.say(L, "info", `the books of ${authors.length} authors were read (${total} books)`);
    }

    // ---------------------------------------------------------------- Spring @Transactional
    svc(L: LS) {
        if (!L.sp) L.sp = { frames: [], pending: null };
        return L.sp;
    }
    isChecked(x: ExcSpec) {
        return x.checked;
    }
    rollsBack(x: ExcSpec, attr: TxAttr | null) {
        return !x.checked || !!attr?.rollbackFor;
    }
    openFrame(L: LS, name: string, attr: TxAttr | null, via: "proxy" | "self"): SFrame {
        const sp = this.svc(L);
        const label = `${name}()`;
        if (!attr || via === "self") {
            if (attr && via === "self") this.say(L, "warn", `${label} was called with this.${name}(): it does not go through the Spring proxy, so its @Transactional is IGNORED`);
            return { name, owns: false, attr: null };
        }
        const tag = `@Transactional(${attr.prop === "REQUIRED" ? "" : `propagation = ${attr.prop}`}${attr.readOnly ? `${attr.prop === "REQUIRED" ? "" : ", "}readOnly = true` : ""}${attr.rollbackFor ? `${attr.prop === "REQUIRED" && !attr.readOnly ? "" : ", "}rollbackFor = Exception.class` : ""})`;
        const existing = !!L.tx;
        const mode = this.b.cfg.flushMode ?? "AUTO";
        const create = (susp?: SFrame["suspended"]): SFrame => {
            this.newTx(L);
            L.em = this.newEm(attr.readOnly ? "MANUAL" : mode);
            this.say(L, "info", `${label} ${tag}: new transaction${attr.readOnly ? " (readOnly: Hibernate flush mode MANUAL)" : ""}`);
            return { name, owns: true, attr, suspended: susp };
        };
        void sp;
        switch (attr.prop) {
            case "REQUIRED":
                if (existing) {
                    this.say(L, "info", `${label} ${tag}: joins the existing transaction`);
                    return { name, owns: false, attr };
                }
                return create();
            case "REQUIRES_NEW": {
                const susp = existing ? { tx: L.tx, em: L.em } : undefined;
                if (existing) {
                    this.say(L, "info", `${label} ${tag}: the outer transaction is suspended, a NEW one (new connection) starts`);
                    L.tx = null;
                    L.em = null;
                }
                return create(susp);
            }
            case "NESTED":
                if (existing) {
                    const sv = this.db.savepoint(L.tx!);
                    this.savepoints++;
                    this.say(L, "sql", "savepoint SAVEPOINT_1");
                    this.say(L, "info", `${label} ${tag}: runs in the same transaction, behind a savepoint`);
                    return { name, owns: false, attr, sp: sv };
                }
                return create();
            case "MANDATORY":
                if (existing) {
                    this.say(L, "info", `${label} ${tag}: joins the existing transaction`);
                    return { name, owns: false, attr };
                }
                throw new Thrown({ kind: "state", cls: "org.springframework.transaction.IllegalTransactionStateException", msg: "No existing transaction found for transaction marked with propagation 'mandatory'" });
        }
    }
    /** The method returns (x is the exception it threw, if any). Applies Spring's commit/rollback decision. May throw UnexpectedRollbackException. */
    closeFrame(L: LS, f: SFrame, x: ExcSpec | null) {
        const rb = !!x && this.rollsBack(x, f.attr);
        if (f.owns) {
            const tx = L.tx!;
            let unexpected = false;
            if (rb) {
                this.endTx(L, "rollback");
                this.say(L, "rollback", `${f.name}(): ${x!.cls} is ${x!.checked ? "checked but rollbackFor matches" : "unchecked"} → rollback`);
            } else if (L.rbo.has(tx.id)) {
                this.endTx(L, "rollback");
                this.say(L, "rollback", `${f.name}(): the transaction is marked rollback-only → rollback`);
                unexpected = true;
            } else {
                if (x) this.say(L, "info", `${f.name}(): ${x.cls} is a checked exception, no rollback rule matches → COMMIT anyway`);
                this.commit(L);
            }
            if (f.suspended) {
                L.tx = f.suspended.tx;
                L.em = f.suspended.em;
                this.say(L, "info", "the outer transaction is resumed");
            }
            if (unexpected && !x) throw new Thrown({ kind: "unexpected", cls: "org.springframework.transaction.UnexpectedRollbackException", msg: "Transaction silently rolled back because it has been marked as rollback-only" });
            return;
        }
        if (f.sp && x && rb) {
            this.db.rollbackTo(L.tx!, f.sp);
            this.say(L, "sql", "rollback to savepoint SAVEPOINT_1");
            this.say(L, "info", `${f.name}(): only the work after the savepoint is undone. The outer transaction can go on`);
            return;
        }
        if (f.attr && x && rb && L.tx) {
            L.rbo.add(L.tx.id);
            this.say(L, "warn", `${f.name}() joined the outer transaction and threw ${x.cls}: Spring marks the WHOLE transaction rollback-only`);
        }
    }

    svcOp(L: LS, op: Op, step: Step) {
        const sp = this.svc(L);
        if (op.k === "svcEnter") {
            sp.frames.push(this.openFrameSafe(L, op.name, op.tx, "proxy"));
            return;
        }
        if (op.k === "svcExit") {
            const f = sp.frames.pop();
            if (!f) return;
            const x = sp.pending;
            sp.pending = null;
            try {
                this.closeFrame(L, f, x);
            } catch (e) {
                if (e instanceof Thrown) {
                    this.failQuiet(L, e.exc);
                    return;
                }
                throw e;
            }
            if (x) this.failQuiet(L, this.appExc(x));
            return;
        }
        if (sp.pending) {
            this.say(L, "skip", `skipped: ${step.label} (an exception is already flying)`);
            return;
        }
        if (op.k === "svcDo") {
            this.protect(L, () => this.doOp(L, op.op, step));
            return;
        }
        if (op.k === "svcThrow") {
            this.say(L, "err", `throw new ${op.exc.cls}("${op.exc.msg ?? "boom"}")`);
            sp.pending = op.exc;
            return;
        }
        if (op.k === "svcCall") {
            let f: SFrame;
            try {
                f = this.openFrame(L, op.name, op.tx, op.via);
            } catch (e) {
                if (e instanceof Thrown) {
                    this.say(L, "err", `${e.exc.cls}: ${e.exc.msg}`);
                    this.afterCall(L, sp, { cls: e.exc.cls, checked: false, msg: e.exc.msg }, op.catches);
                    return;
                }
                throw e;
            }
            let x: ExcSpec | null = null;
            this.protect(L, () => {
                for (const b of op.body) this.doOp(L, b, step);
            });
            if (L.dead) return;
            if (op.throws) {
                this.say(L, "err", `${op.name}() throws new ${op.throws.cls}("${op.throws.msg ?? "boom"}")`);
                x = op.throws;
            }
            try {
                this.closeFrame(L, f, x);
            } catch (e) {
                if (e instanceof Thrown) {
                    this.failQuiet(L, e.exc);
                    return;
                }
                throw e;
            }
            if (x) this.afterCall(L, sp, x, op.catches);
            return;
        }
        throw new Error(`unknown op ${op.k}`);
    }
    openFrameSafe(L: LS, name: string, attr: TxAttr | null, via: "proxy" | "self") {
        try {
            return this.openFrame(L, name, attr, via);
        } catch (e) {
            if (e instanceof Thrown) {
                this.failQuiet(L, e.exc);
                return { name, owns: false, attr: null } as SFrame;
            }
            throw e;
        }
    }
    afterCall(L: LS, sp: NonNullable<LS["sp"]>, x: ExcSpec, catches?: boolean) {
        if (catches) this.say(L, "info", `the caller catches ${x.cls} and goes on`);
        else sp.pending = x;
    }
    /** In a Spring call tree nobody else can release a lock, so a wait ends as a lock timeout. */
    protect(L: LS, fn: () => void) {
        try {
            fn();
        } catch (e) {
            if (e instanceof Block) {
                this.fail(L, this.timeoutExc(), L.queue[0] ?? ({} as Step));
                return;
            }
            throw e;
        }
    }
    /** An exception leaves the outermost Spring method. */
    failQuiet(L: LS, x: Exc) {
        L.exc.push(x);
        this.say(L, "err", `${x.cls}: ${x.msg}`);
        if (L.tx) {
            this.db.rollback(L.tx);
            L.tx = null;
        }
        this.closeEm(L);
        if (L.status !== "committed") L.status = "failed";
        L.dead = true;
        L.queue = [];
    }

    // ---------------------------------------------------------------- snapshots
    snap(step: Step | null, L: LS | null, title: string) {
        const tables: Record<string, RowShown[]> = {};
        const locks: LockView[] = [];
        for (const t of this.b.tables) {
            tables[t] = this.db.view(t).map((v) => {
                if (v.x !== undefined) locks.push({ table: t, id: v.id, mode: "X", holder: this.laneOfTx(v.x) });
                for (const s of v.s) locks.push({ table: t, id: v.id, mode: "S", holder: this.laneOfTx(s) });
                return { id: v.id, committed: v.committed, pending: v.pending ? { lane: this.laneOfTx(v.pending.tx), row: v.pending.row } : undefined };
            });
        }
        for (const tx of this.db.txs) if (tx.state === "active") for (const g of tx.gaps) locks.push({ table: g, id: "gap", mode: "gap", holder: tx.lane as Lane });
        const lanes = {} as Record<Lane, LaneView>;
        for (const l of ["A", "B", "C"] as Lane[]) {
            const x = this.ls[l];
            lanes[l] = { status: x.blocked ? "waiting for a lock" : x.status, waitingFor: x.blocked?.on ?? [], sql: x.sql, vars: { ...x.vars } };
        }
        this.frames.push({ stepId: step?.id ?? null, lane: L?.lane ?? null, title, log: this.cur, tables, locks, lanes });
        this.cur = [];
    }
}
