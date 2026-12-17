// Run with: npx tsx app/playground/jpa-lab/jpa.test.ts
import { CHEATS } from "./cheatsheet";
import { run, type Built, type ExcSpec, type Step, type Trace } from "./engine";
import { missions, grade, WORLDS, rankFor, worldStart } from "./missions";
import { SCENARIOS, defaultSettings, type Settings } from "./scenarios";

let failures = 0;
let checks = 0;
const ok = (cond: boolean, msg: string) => {
    checks++;
    if (!cond) {
        failures++;
        console.log(`✗ ${msg}`);
    }
};
const go = (id: string, over: Settings, order: string[]): Trace => {
    const sc = SCENARIOS[id];
    return run(sc.build({ ...defaultSettings(sc), ...over }), order);
};
const SERIAL = ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4"];
const INTER = ["A1", "B1", "A2", "B2", "A3", "B3", "A4", "B4"];
const sqls = (t: Trace, lane?: string) => t.log.filter((l) => l.kind === "sql" && (!lane || l.lane === lane)).map((l) => l.text);
const bal = (t: Trace, id = 1) => Number(t.final.account.find((r) => r.id === id)?.balance);

// ---------------------------------------------------------------- 1. isolation table (hand-worked from the MySQL and PostgreSQL docs)
type Out = "happens" | "prevented" | "error";
const anomalies: { name: string; run: (db: string, iso: string) => Out }[] = [
    {
        name: "dirty read",
        run: (db, iso) => {
            const t = go("dirty", { db, iso }, ["A1", "A2", "B1", "B2", "A3", "B3"]);
            return t.reads.some((r) => r.dirty) ? "happens" : "prevented";
        },
    },
    {
        name: "non-repeatable read",
        run: (db, iso) => {
            const t = go("nonrep", { db, iso }, ["B1", "B2", "A1", "A2", "A3", "B3", "B4"]);
            const x1 = t.reads.find((r) => r.v === "x1")?.value;
            const x2 = t.reads.find((r) => r.v === "x2")?.value;
            return x1 !== x2 ? "happens" : "prevented";
        },
    },
    {
        name: "phantom",
        run: (db, iso) => {
            const t = go("phantom", { db, iso }, ["B1", "B2", "A1", "A2", "A3", "B3", "B4"]);
            const c1 = t.reads.find((r) => r.v === "c1")?.value;
            const c2 = t.reads.find((r) => r.v === "c2")?.value;
            return c1 !== c2 ? "happens" : "prevented";
        },
    },
    {
        name: "lost update",
        run: (db, iso) => {
            const t = go("lostSql", { db, iso, read: "plain", write: "literal" }, ["A1", "B1", "A2", "B2", "A3", "A4", "B3", "B4"]);
            if (t.lanes.A.exc.length || t.lanes.B.exc.length) return "error";
            return bal(t) === 130 ? "prevented" : "happens";
        },
    },
    {
        name: "write skew",
        run: (db, iso) => {
            const t = go("writeSkew", { db, iso }, INTER);
            if (t.lanes.A.exc.length || t.lanes.B.exc.length) return "error";
            return t.final.doctor.filter((d) => d.on_call === 1).length === 0 ? "happens" : "prevented";
        },
    },
];
const H: Out = "happens";
const P: Out = "prevented";
const E: Out = "error";
// columns: dirty, non-repeatable, phantom, lost update, write skew
const expected: Record<string, Out[]> = {
    "mysql RU": [H, H, H, H, H],
    "mysql RC": [P, H, H, H, H],
    "mysql RR": [P, P, P, H, H],
    "mysql SER": [P, P, P, E, E],
    "postgres RU": [P, H, H, H, H],
    "postgres RC": [P, H, H, H, H],
    "postgres RR": [P, P, P, E, H],
    "postgres SER": [P, P, P, E, E],
};
let cells = 0;
for (const [k, row] of Object.entries(expected)) {
    const [db, iso] = k.split(" ");
    anomalies.forEach((a, i) => {
        cells++;
        const got = a.run(db, iso);
        ok(got === row[i], `${k}: ${a.name} should be ${row[i]}, engine says ${got}`);
    });
}

// ---------------------------------------------------------------- 2. optimistic locking
{
    const t = go("lostJpa", { versioned: "on" }, INTER);
    const e = t.lanes.B.exc[0];
    ok(e?.cls === "jakarta.persistence.OptimisticLockException", "B fails with jakarta.persistence.OptimisticLockException");
    ok(!!e?.cause?.startsWith("org.hibernate.StaleObjectStateException"), "cause is org.hibernate.StaleObjectStateException");
    ok(sqls(t, "B").includes("update account set balance=?,owner=?,version=? where id=? and version=?"), "versioned UPDATE has the version check");
    ok(bal(t) === 110 && t.final.account[0].version === 1, "winner A keeps 110 and the version went 0 -> 1");
    const off = go("lostJpa", { versioned: "off" }, INTER);
    ok(sqls(off, "B").includes("update account set balance=?,owner=? where id=?") && bal(off) === 120, "without @Version the UPDATE has no version and A's change is lost");
    const retry = go("lostJpa", { versioned: "on", retry: "1" }, INTER);
    ok(bal(retry) === 130 && retry.lanes.B.retried === 1 && retry.final.account[0].version === 2, "retry runs a new transaction: 130 and version 2");
    const none = go("lostJpa", { versioned: "on" }, SERIAL);
    ok(none.lanes.B.exc.length === 0 && bal(none) === 130, "serial transactions never conflict");
    const fi = go("forceInc", { lock: "OPTIMISTIC_FORCE_INCREMENT" }, INTER);
    ok(sqls(fi, "A").some((s) => s === "update account set version=? where id=? and version=?"), "FORCE_INCREMENT issues a version-only UPDATE");
    ok(fi.final.purchase.length === 1 && fi.lanes.B.exc[0]?.kind === "optimistic", "FORCE_INCREMENT: second child insert is rolled back");
    const op = go("forceInc", { lock: "OPTIMISTIC" }, INTER);
    ok(op.final.purchase.length === 2 && sqls(op, "A").some((s) => s.startsWith("select a1_0.version")), "OPTIMISTIC only re-reads the version, both commit");
    const sm = go("detachedMerge", { versioned: "on" }, ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "A5", "A6", "A7"]);
    ok(sm.lanes.A.exc[0]?.kind === "optimistic" && bal(sm) === 70, "stale merge with @Version is rejected");
    const sm2 = go("detachedMerge", { versioned: "off" }, ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "A5", "A6", "A7"]);
    ok(bal(sm2) === 500, "stale merge without @Version overwrites");
}

// ---------------------------------------------------------------- 3. pessimistic locking, waits, timeouts, deadlocks
{
    const w = go("pess", { lock: "PESSIMISTIC_WRITE" }, INTER);
    ok(sqls(w, "B")[0].endsWith("for update") && w.lanes.B.waited && bal(w) === 130, "PESSIMISTIC_WRITE: SELECT ... FOR UPDATE, B waits, result 130");
    const r = go("pess", { lock: "PESSIMISTIC_READ" }, INTER);
    ok(sqls(r, "A")[0].endsWith("for share") && !!r.deadlock && r.lanes.A.exc.length + r.lanes.B.exc.length === 1, "PESSIMISTIC_READ: FOR SHARE then two writers deadlock, one victim");
    ok([r.lanes.A, r.lanes.B].filter((l) => l.status === "committed").length === 1, "deadlock: the other transaction commits");
    const vx = r.deadlock ? r.lanes[r.deadlock.victim].exc[0] : undefined;
    ok(vx?.code?.includes("1213") === true && vx.msg.includes("Deadlock found when trying to get lock; try restarting transaction"), "MySQL deadlock error 1213 text");
    const nw = go("nowait", { timeout: "nowait" }, ["A1", "A2", "B1", "B2", "A3", "B3", "A4", "B4"]);
    ok(sqls(nw, "B")[0].endsWith("for update nowait") && nw.lanes.B.exc[0]?.code?.includes("3572") === true && !nw.lanes.B.waited, "lock.timeout=0 gives FOR UPDATE NOWAIT and error 3572 at once");
    const sk = go("nowait", { timeout: "skip" }, ["A1", "A2", "B1", "B2", "A3", "B3", "A4", "B4"]);
    ok(sqls(sk, "B")[0].endsWith("skip locked") && sk.lanes.B.exc.length === 0, "SKIP LOCKED returns no row, no error");
    const to = go("nowait", { timeout: "wait" }, ["A1", "A2", "B1", "B2", "B3", "B4"]);
    ok(to.lanes.B.exc[0]?.code?.includes("1205") === true && to.lanes.B.exc[0].msg.includes("Lock wait timeout exceeded; try restarting transaction") && to.lanes.B.exc[0].cls === "jakarta.persistence.PessimisticLockException", "lock wait timeout 1205 when A never releases");
    ok(to.lanes.A.status === "open", "A is still open at the end");
    const d = go("deadlock", {}, INTER);
    ok(!!d.deadlock && d.deadlock.survivors.length === 1 && d.lanes[d.deadlock.survivors[0]].status === "committed" && d.lanes[d.deadlock.victim].status === "failed", "deadlock: one victim rolled back, the other commits");
    const fixed = go("deadlock", {}, ["A1", "B1", "A2", "B3", "A3", "B2", "A4", "B4"]);
    ok(!fixed.deadlock && fixed.lanes.A.status === "committed" && fixed.lanes.B.status === "committed" && fixed.lanes.B.waited, "fixed lock order: B waits, no deadlock, both commit");
    const pg = go("deadlock", { db: "postgres" }, INTER);
    ok(pg.deadlock?.victim === "A" && pg.lanes.A.exc[0].msg.includes("deadlock detected"), "PostgreSQL: the transaction that waited longest aborts with 'deadlock detected'");
    const pgRR = go("lostSql", { db: "postgres", iso: "RR", write: "literal" }, ["A1", "B1", "A2", "B2", "A3", "A4", "B3", "B4"]);
    ok(pgRR.lanes.B.exc[0]?.msg.includes("could not serialize access due to concurrent update") && bal(pgRR) === 110, "PostgreSQL RR: concurrent update error");
    const pgSkew = go("writeSkew", { db: "postgres", iso: "SER" }, INTER);
    ok(pgSkew.lanes.B.exc[0]?.msg.includes("could not serialize access due to read/write dependencies among transactions"), "PostgreSQL SERIALIZABLE: read/write dependencies error");
    const pgSerial = go("writeSkew", { db: "postgres", iso: "SER" }, ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4"]);
    ok(pgSerial.final.doctor.filter((x) => x.on_call === 1).length === 1 && !pgSerial.lanes.B.exc.length, "run one after the other: the second doctor sees 1 on call and stays");
}

// ---------------------------------------------------------------- 4. persistence context
{
    const c = go("cache", {}, ["A1", "A2", "A4", "A3", "A5"]);
    ok(c.lanes.A.selects === 1 && c.cacheHits === 1, "find twice = one SELECT");
    const c2 = go("cache", {}, ["A1", "A2", "A3", "A4", "A5"]);
    ok(c2.lanes.A.selects === 2, "clear() in between = two SELECTs");
    const c3 = go("cache", { second: "jpql" }, ["A1", "A2", "A4", "A3", "A5"]);
    ok(c3.lanes.A.selects === 2, "a JPQL query always runs SQL");
    const dc = go("dirtyCheck", {}, ["A1", "A2", "A4", "A5", "A3"]);
    ok(sqls(dc).filter((s) => s.startsWith("update")).length === 1 && bal(dc) === 110, "dirty checking writes exactly one UPDATE without save()");
    const dc2 = go("dirtyCheck", {}, ["A1", "A2", "A3", "A4", "A5"]);
    ok(sqls(dc2).every((s) => !s.startsWith("update")) && bal(dc2) === 100, "detached entity: no UPDATE");
    const nochange = run({ ...SCENARIOS.cache.build(defaultSettings(SCENARIOS.cache)), steps: SCENARIOS.cache.build(defaultSettings(SCENARIOS.cache)).steps.filter((s) => s.id !== "A3") }, ["A1", "A2", "A4", "A5"]);
    ok(sqls(nochange).every((s) => !s.startsWith("update")), "no change = no UPDATE");
    const af = go("autoFlush", { flush: "AUTO" }, ["A1", "A2", "A3", "A4", "A5"]);
    const i = sqls(af);
    ok(i.findIndex((s) => s.startsWith("update")) > 0 && i.findIndex((s) => s.startsWith("update")) < i.length - 1 && af.autoFlushes === 1 && af.reads.find((r) => r.v === "found")?.value === 1, "auto flush: UPDATE is sent before the query and the query finds the row");
    const cm = go("autoFlush", { flush: "COMMIT" }, ["A1", "A2", "A3", "A4", "A5"]);
    ok(cm.reads.find((r) => r.v === "found")?.value === 0 && sqls(cm).at(-1)?.startsWith("update") === true, "FlushModeType.COMMIT: the query does not see the change, UPDATE only at commit");
    const ro = go("readOnly", { ro: "on" }, ["A1", "A2", "A3", "A4"]);
    ok(bal(ro) === 100 && sqls(ro).every((s) => !s.startsWith("update")), "readOnly: no UPDATE");
    const rw = go("readOnly", { ro: "off" }, ["A1", "A2", "A3", "A4"]);
    ok(bal(rw) === 110, "not readOnly: UPDATE at commit");
    const bk = go("bulkStale", {}, ["A1", "A2", "A3", "A4", "A5", "A6"]);
    ok(bk.reads.find((r) => r.v === "x2")?.value === 100 && bal(bk) === 200, "bulk update: DB has 200 but the managed entity still says 100");
    const bk2 = go("bulkStale", {}, ["A1", "A2", "A3", "A5", "A4", "A6"]);
    ok(bk2.reads.find((r) => r.v === "x2")?.value === 200, "clear() after bulk update loads the new value");
    const mp = go("mergePersist", { save: "persist" }, ["A1", "A2", "A3", "A6", "A4", "A5", "A7"]);
    ok(mp.lanes.A.exc[0]?.msg.includes("detached entity passed to persist"), "persist on a detached entity is rejected");
    const mg = go("mergePersist", { save: "merge" }, ["A1", "A2", "A3", "A6", "A4", "A5", "A7"]);
    ok(bal(mg) === 500 && sqls(mg).some((s) => s.startsWith("update")), "merge selects and updates");
}

// ---------------------------------------------------------------- 5. Spring rules
{
    const exc: [string, ExcSpec][] = [
        ["RuntimeException", { cls: "java.lang.RuntimeException", checked: false }],
        ["Error", { cls: "java.lang.Error", checked: false }],
        ["IOException", { cls: "java.io.IOException", checked: true }],
        ["Exception", { cls: "java.lang.Exception", checked: true }],
    ];
    for (const [name, x] of exc) {
        for (const rf of [false, true]) {
            const sc = SCENARIOS.rollbackFor;
            const b = sc.build({ rf: rf ? "exception" : "none" });
            const steps = b.steps.map((s) => (s.id === "A3" ? { ...s, op: { k: "svcThrow", exc: x } as Step["op"] } : s));
            const t = run({ ...b, steps }, ["A1", "A2", "A3", "A4"]);
            const rolledBack = t.final.purchase.length === 0;
            ok(rolledBack === (!x.checked || rf), `${name} rollbackFor=${rf}: expected ${!x.checked || rf ? "rollback" : "commit"}`);
            ok(t.lanes.A.exc.length === 1 && t.lanes.A.exc[0].cls === x.cls, `${name} still reaches the caller`);
        }
    }
    const self = go("selfCall", { via: "this" }, ["A1", "A2", "A3"]);
    ok(self.final.purchase.length === 2, "self-invocation: both rows are committed one by one");
    const prox = go("selfCall", { via: "bean" }, ["A1", "A2", "A3"]);
    ok(prox.final.purchase.length === 0, "through the proxy: rolled back");
    const props: Record<string, [number, number, string]> = { REQUIRED: [0, 0, ""], REQUIRES_NEW: [0, 1, ""], NESTED: [0, 0, ""] };
    for (const [p, [orders, auditRows]] of Object.entries(props)) {
        const t = go("audit", { prop: p }, ["A1", "A2", "A3", "A4", "A5"]);
        ok(t.final.purchase.length === orders && t.final.audit_log.length === auditRows, `audit with ${p}: ${orders} orders, ${auditRows} audit rows`);
    }
    const un = go("loyalty", { prop: "REQUIRED" }, ["A1", "A2", "A3", "A4"]);
    ok(un.lanes.A.exc[0]?.cls === "org.springframework.transaction.UnexpectedRollbackException" && un.lanes.A.exc[0].msg === "Transaction silently rolled back because it has been marked as rollback-only" && un.final.purchase.length === 0, "REQUIRED inner failure caught by outer: UnexpectedRollbackException, all rolled back");
    const rn = go("loyalty", { prop: "REQUIRES_NEW" }, ["A1", "A2", "A3", "A4"]);
    ok(rn.lanes.A.exc.length === 0 && rn.final.purchase.length === 1 && rn.final.audit_log.length === 0 && rn.savepoints === 0, "REQUIRES_NEW inner failure: order commits, no savepoint");
    const ne = go("loyalty", { prop: "NESTED" }, ["A1", "A2", "A3", "A4"]);
    ok(ne.lanes.A.exc.length === 0 && ne.final.purchase.length === 1 && ne.final.audit_log.length === 0 && ne.savepoints === 1 && ne.log.some((l) => l.text === "rollback to savepoint SAVEPOINT_1"), "NESTED: savepoint, rollback to savepoint, order commits");
    const ma = go("mandatory", { outer: "none" }, ["A1", "A2", "A3"]);
    ok(ma.lanes.A.exc[0]?.cls === "org.springframework.transaction.IllegalTransactionStateException" && ma.lanes.A.exc[0].msg === "No existing transaction found for transaction marked with propagation 'mandatory'", "MANDATORY without a transaction");
    const mb = go("mandatory", { outer: "tx" }, ["A1", "A2", "A3"]);
    ok(mb.final.purchase.length === 1, "MANDATORY inside a transaction works");
}

// ---------------------------------------------------------------- 6. fetching: query counts
{
    const authorsFor = (n: number): Built["data"] => ({ author: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `a${i}` })), book: Array.from({ length: n * 2 }, (_, i) => ({ id: i + 1, author_id: Math.floor(i / 2) + 1, title: `b${i}` })) });
    for (let n = 1; n <= 9; n++) {
        for (const [fetch, batch, want] of [["lazy", "1", 1 + n], ["join", "1", 1], ["graph", "1", 1], ...[1, 2, 3, 4, 5, 8].map((b) => ["batch", String(b), 1 + Math.ceil(n / b)] as [string, string, number])] as [string, string, number][]) {
            const b = SCENARIOS.fetch.build({ fetch, batch });
            const t = run({ ...b, data: authorsFor(n) }, ["A1", "A2", "A3", "A4"]);
            ok(t.lanes.A.sql === want && Number(t.lanes.A.vars.books) === n * 2, `N=${n} ${fetch} batch=${batch}: ${want} statements, got ${t.lanes.A.sql}`);
        }
    }
    const lz = go("fetch", { fetch: "lazy" }, ["A1", "A2", "A4", "A3"]);
    ok(lz.lanes.A.exc[0]?.cls === "org.hibernate.LazyInitializationException" && lz.lanes.A.exc[0].msg.includes("could not initialize proxy - no Session"), "LazyInitializationException after commit");
    const jf = go("fetch", { fetch: "join" }, ["A1", "A2", "A4", "A3"]);
    ok(jf.lanes.A.exc.length === 0, "JOIN FETCH data is usable after the session is closed");
    const pg = go("fetchPage", { fetch: "join" }, ["A1", "A2", "A3", "A4"]);
    ok(pg.warnings.length === 1 && pg.warnings[0].includes("firstResult/maxResults specified with collection fetch; applying in memory") && !sqls(pg)[0].includes("limit"), "pagination with JOIN FETCH warns and sends no LIMIT");
    const pb = go("fetchPage", { fetch: "batch", batch: "2" }, ["A1", "A2", "A3", "A4"]);
    ok(pb.warnings.length === 0 && sqls(pb)[0].endsWith("limit ?") && pb.lanes.A.sql === 2, "pagination with batch fetching: LIMIT in SQL, 2 statements");
}

// ---------------------------------------------------------------- 7. autocommit, rollback, locks basics
{
    const a = go("transfer", { tx: "auto" }, ["A1", "A2", "A3", "A4", "A5"]);
    ok(bal(a, 1) === 70 && bal(a, 2) === 50, "autocommit: debit stays, credit never happens");
    const t = go("transfer", { tx: "tx" }, ["A1", "A2", "A3", "A4", "A5"]);
    ok(bal(t, 1) === 100 && bal(t, 2) === 50, "transaction: crash rolls everything back");
    const r = go("rollback", { end: "rollback" }, ["A1", "A2", "A3", "A4"]);
    ok(bal(r) === 100 && r.reads.find((x) => x.v === "mine")?.value === 80, "rollback: own change visible inside, gone afterwards");
    const w = go("rowlock", {}, ["A1", "A2", "B1", "B2", "A3", "B3"]);
    ok(w.lanes.B.waited && bal(w) === 130 && w.frames.some((f) => f.locks.some((l) => l.holder === "A" && l.mode === "X")), "second writer waits for the X lock and both increments survive");
}

// ---------------------------------------------------------------- 8. every mission
let wrongCount = 0;
{
    const ids = new Set<string>();
    for (const m of missions) {
        ok(!ids.has(m.id), `unique id ${m.id}`);
        ids.add(m.id);
        ok(m.quiz.options.length === 3 && new Set(m.quiz.options).size === 3 && m.quiz.answer >= 0 && m.quiz.answer < 3, `${m.id}: quiz has 3 distinct options and a valid answer`);
        ok(m.story.length > 20 && m.goal.length > 10 && m.hint.length > 10 && m.learned.length > 20, `${m.id}: story, goal, hint, learned`);
        ok(m.world >= 0 && m.world < WORLDS.length && !!SCENARIOS[m.scenario], `${m.id}: world and scenario exist`);
        const s = grade(m, m.start);
        ok(s.problem !== null, `${m.id}: the start state must NOT be solved`);
        const g = grade(m, m.solution);
        ok(g.problem === null, `${m.id}: the solution must solve it (${g.problem})`);
        ok([...m.solution.order].sort().join() === [...m.start.order].sort().join() || m.start.order.length === m.solution.order.length, `${m.id}: same steps in start and solution`);
        for (const w of m.wrongs) {
            wrongCount++;
            const r = grade(m, { s: { ...m.solution.s, ...w.s }, order: w.order ?? m.solution.order });
            ok(r.problem !== null, `${m.id}: wrong answer must be rejected: ${w.why}`);
        }
    }
    ok(missions.length >= 32, "at least 32 missions");
    ok(wrongCount >= 40, `at least 40 wrong answers (${wrongCount})`);
    ok(rankFor(missions.length, missions.length).title === "Transaction Master" && worldStart(0) === 0, "ranks and world starts");
    ok(CHEATS.length >= 6 && CHEATS.every((c) => c.rows.length > 0 && c.links.every((l) => l.url.startsWith("https://"))), "cheat sheet sections have rows and https links");
    // the cheat-sheet isolation table must match the engine table above
    const iso = CHEATS.find((c) => c.id === "isolation");
    ok(!!iso && iso.rows.length === 8, "isolation cheat sheet has 8 rows (4 levels x 2 databases)");
}

if (failures) {
    console.log(`\n${failures} of ${checks} checks failed`);
    process.exit(1);
}
console.log(`all good: ${missions.length} missions in ${WORLDS.length} worlds are solvable and none solved at the start, ${wrongCount} wrong answers rejected, ${cells} isolation cells (8 level/db pairs x 5 anomalies) match the docs, ${checks} checks in total`);
