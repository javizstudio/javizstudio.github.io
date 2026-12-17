// Checked against (fetched while building this game):
//  - PostgreSQL, transaction isolation: https://www.postgresql.org/docs/current/transaction-iso.html
//    (READ UNCOMMITTED acts as READ COMMITTED, snapshot at first statement in REPEATABLE READ, "could not serialize access due to
//    concurrent update", SSI error "could not serialize access due to read/write dependencies among transactions", SQLSTATE 40001)
//  - Jakarta Persistence 3.1 LockModeType: https://jakarta.ee/specifications/persistence/3.1/apidocs/jakarta.persistence/jakarta/persistence/LockModeType.html
//    (OPTIMISTIC, OPTIMISTIC_FORCE_INCREMENT, PESSIMISTIC_READ / WRITE, PessimisticLockException vs LockTimeoutException)
//  - Spring, rolling back: https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html
//    (RuntimeException and Error roll back, checked exceptions do not)
//  - Spring, @Transactional (proxy mode, self-invocation): https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html
//  - Spring source, AbstractPlatformTransactionManager (globalRollbackOnParticipationFailure, UnexpectedRollbackException at the outermost boundary):
//    https://github.com/spring-projects/spring-framework/blob/main/spring-tx/src/main/java/org/springframework/transaction/support/AbstractPlatformTransactionManager.java
//  - Spring source, HibernateJpaDialect (readOnly sets FlushMode.MANUAL and Connection.setReadOnly):
//    https://github.com/spring-projects/spring-framework/blob/main/spring-orm/src/main/java/org/springframework/orm/jpa/vendor/HibernateJpaDialect.java
//  - Hibernate source, MySQLDialect (error 1205 and 3572 -> PessimisticLockException, SQLState 40001 -> LockAcquisitionException,
//    supportsLockTimeouts = false): https://github.com/hibernate/hibernate-orm/blob/6.4/hibernate-core/src/main/java/org/hibernate/dialect/MySQLDialect.java
// NOT verified against the primary source (the MySQL manual blocked the fetch, so these come from memory and web search snippets):
//  - InnoDB isolation details (RU dirty reads, RR snapshot at the first consistent read, locking reads use the latest row), deadlock victim = smaller
//    transaction, error texts 1205 / 1213 / 3572, SERIALIZABLE turning plain SELECT into FOR SHARE.
//  - The warning code HHH90003004 (Hibernate 6). The message text "firstResult/maxResults specified with collection fetch; applying in memory" is
//    confirmed by web search, where it appears as HHH000104 (Hibernate 5).
//  - Spring exception translation names (DeadlockLoserDataAccessException, CannotAcquireLockException ...) and the exact Hibernate SQL text layout.

import type { SimMission, SimWorld, Rank } from "../components/sim/types";
import { run, type Trace } from "./engine";
import { SCENARIOS, defaultSettings, type Settings } from "./scenarios";

export const WORLDS: SimWorld[] = [
    { icon: "💳", title: "Transaction basics", summary: "BEGIN, COMMIT, ROLLBACK, autocommit and row locks." },
    { icon: "👻", title: "Anomalies", summary: "Dirty reads, repeatable reads, phantoms, lost updates and write skew." },
    { icon: "🏷", title: "Optimistic locking", summary: "@Version, retries, FORCE_INCREMENT and stale merges." },
    { icon: "🔒", title: "Pessimistic locking", summary: "FOR UPDATE, NOWAIT, deadlocks and lock order." },
    { icon: "🧠", title: "Persistence context", summary: "First-level cache, dirty checking, flush, merge, readOnly and bulk updates." },
    { icon: "🌱", title: "Spring @Transactional", summary: "Rollback rules, proxies, REQUIRES_NEW, rollback-only and NESTED." },
    { icon: "🚚", title: "Fetching", summary: "Lazy loading, N+1, JOIN FETCH, batch size and pagination." },
];

const RANKS: (Rank & { from: number })[] = [
    { icon: "🥚", title: "Fresh Connection", from: 0 },
    { icon: "🔑", title: "Lock Holder", from: 5 },
    { icon: "🧵", title: "Thread Tamer", from: 11 },
    { icon: "🛡", title: "Isolation Keeper", from: 18 },
    { icon: "⚙", title: "Hibernate Mechanic", from: 25 },
    { icon: "🏅", title: "Transaction Master", from: 35 },
];
export function rankFor(completed: number, total: number): Rank {
    if (completed >= total) return { icon: "🏅", title: "Transaction Master" };
    const r = [...RANKS].reverse().find((x) => completed >= x.from)!;
    return { icon: r.icon, title: r.title };
}

type Ctx = { s: Settings; order: string[] };
/** Returns null when the goal is met, otherwise a short, friendly reason. */
export type Check = (t: Trace, c: Ctx) => string | null;
export type Setup = { s: Partial<Settings>; order: string[] };
export type Wrong = { why: string; s?: Partial<Settings>; order?: string[] };

export type JpaMission = SimMission & {
    scenario: string;
    /** setting keys the player may change */
    controls: string[];
    hint: string;
    start: Setup;
    solution: Setup;
    wrongs: Wrong[];
    check: Check;
};

// ---------------------------------------------------------------- small helpers for the checks
const bal = (t: Trace, id = 1) => Number(t.final.account?.find((r) => r.id === id)?.balance);
const rows = (t: Trace, table: string) => t.final[table]?.length ?? 0;
const failed = (t: Trace, l: "A" | "B") => t.lanes[l].exc.map((e) => e.cls.split(".").pop()).join(", ");
const anyExc = (t: Trace) => (["A", "B"] as const).some((l) => t.lanes[l].exc.length > 0);
const readOf = (t: Trace, lane: string, v: string) => [...t.reads].reverse().find((r) => r.lane === lane && r.v === v);
const sqlCount = (t: Trace, prefix: string) => t.log.filter((l) => l.kind === "sql" && l.text.startsWith(prefix)).length;
const before = (o: string[], a: string, b: string) => o.indexOf(a) >= 0 && o.indexOf(a) < o.indexOf(b);

const SERIAL = ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4"];
const INTER = ["A1", "B1", "A2", "B2", "A3", "B3", "A4", "B4"];
const lane = (l: string, n: number) => Array.from({ length: n }, (_, i) => `${l}${i + 1}`);

type Def = Omit<JpaMission, "world" | "icon" | "id"> & { id: string; world: number; icon: string };
const D: Def[] = [];
const add = (m: Def) => D.push(m);

// ================================================================ world 0: basics
add({
    id: "autocommit",
    world: 0,
    icon: "💥",
    title: "The half-finished transfer",
    scenario: "transfer",
    controls: ["tx"],
    story: "You move 30 from Alice to Bob. The app crashes after the first UPDATE. Alice paid, but Bob got nothing.",
    goal: "Make the crash harmless: Alice must still have 100 and Bob 50, even though the crash happens after the debit.",
    hint: "In autocommit mode every statement commits at once. Wrap the two updates in one transaction: choose BEGIN ... COMMIT.",
    start: { s: { tx: "auto" }, order: lane("A", 5) },
    solution: { s: { tx: "tx" }, order: lane("A", 5) },
    wrongs: [
        { why: "crash moved before the debit: nothing was written yet", order: ["A1", "A3", "A2", "A4", "A5"] },
        { why: "credit and debit both done before the crash, money moved", s: { tx: "auto" }, order: ["A1", "A2", "A4", "A3", "A5"] },
    ],
    check: (t) => (!t.crashAfterWrite ? "The crash must happen AFTER the debit, or nothing is tested." : bal(t, 1) === 100 && bal(t, 2) === 50 ? null : `Alice has ${bal(t, 1)} and Bob has ${bal(t, 2)}. The debit was committed on its own.`),
    learned: "Autocommit makes every statement its own transaction. A transaction makes several statements all-or-nothing: if the app fails, the database rolls back.",
    quiz: { question: "With autocommit ON, what does a crash between two UPDATE statements leave behind?", options: ["The first UPDATE is already committed", "Nothing, the database undoes both", "Both updates, because the database retries"], answer: 0 },
});
add({
    id: "rollback",
    world: 0,
    icon: "↩",
    title: "Change your mind",
    scenario: "rollback",
    controls: ["end"],
    story: "You set Alice's balance to 80 and read it back. Then you realise it was a mistake.",
    goal: "Alice must end with 100. Your own SELECT inside the transaction must still have seen 80.",
    hint: "A transaction sees its own changes. End it with ROLLBACK and the change disappears for everyone.",
    start: { s: { end: "commit" }, order: lane("A", 4) },
    solution: { s: { end: "rollback" }, order: lane("A", 4) },
    wrongs: [{ why: "rollback before the read: the read sees 100, not your own change", s: { end: "rollback" }, order: ["A1", "A2", "A4", "A3"] }],
    check: (t) => (readOf(t, "A", "mine")?.value !== 80 ? "Your SELECT must run while the change is still open, so it sees 80." : bal(t) !== 100 ? `Alice has ${bal(t)}. The change was committed.` : null),
    learned: "ROLLBACK undoes every change since BEGIN. Inside the transaction you still see your own uncommitted changes.",
    quiz: { question: "Who can see your uncommitted UPDATE in the default MySQL level?", options: ["Only your own transaction", "Everyone right away", "Only transactions that started later"], answer: 0 },
});
add({
    id: "rowlock",
    world: 0,
    icon: "🚦",
    title: "Two writers, one row",
    scenario: "rowlock",
    controls: [],
    story: "A adds 10 to Alice and B adds 20 to the same row. Right now they run one after the other, so nobody ever waits.",
    goal: "Arrange the steps so B tries to update while A is still open. B must wait, and in the end Alice has 130.",
    hint: "Move B's UPDATE (B2) to before A's COMMIT (A3). Watch the Locks panel: A holds an X lock on row 1.",
    start: { s: {}, order: SERIAL.filter((x) => !x.endsWith("4")).map((x) => x).slice(0, 0).concat(["A1", "A2", "A3", "B1", "B2", "B3"]) },
    solution: { s: {}, order: ["A1", "A2", "B1", "B2", "A3", "B3"] },
    wrongs: [{ why: "B goes first, so now A is the one that waits", order: ["B1", "B2", "A1", "A2", "B3", "A3"] }],
    check: (t) => (!t.lanes.B.waited ? "Nobody waited. B must try to update while A is still open." : bal(t) !== 130 ? `Alice has ${bal(t)}, expected 130.` : null),
    learned: "An UPDATE takes an exclusive row lock until COMMIT or ROLLBACK. A second writer waits, then continues with the new value. Two relative updates both survive.",
    quiz: { question: "When does A's row lock end?", options: ["At COMMIT or ROLLBACK", "After the UPDATE statement", "After 1 second"], answer: 0 },
});

// ================================================================ world 1: anomalies
const DIRTY_ORDER = ["A1", "A2", "B1", "B2", "A3", "B3"];
add({
    id: "dirty-read",
    world: 1,
    icon: "🤮",
    title: "Make a dirty read",
    scenario: "dirty",
    controls: ["db", "iso"],
    story: "A sets Alice's balance to 200 but has not committed. Later A rolls back. What if B reads in between?",
    goal: "Make B read the value 200, which is never committed.",
    hint: "B must read between A's UPDATE and A's ROLLBACK. And pick the one level where MySQL InnoDB really allows it: READ UNCOMMITTED.",
    start: { s: { db: "mysql", iso: "RC" }, order: ["A1", "A2", "A3", "B1", "B2", "B3"] },
    solution: { s: { db: "mysql", iso: "RU" }, order: DIRTY_ORDER },
    wrongs: [
        { why: "right level but B reads after the rollback", s: { iso: "RU" }, order: ["A1", "A2", "A3", "B1", "B2", "B3"] },
        { why: "right order but READ COMMITTED hides uncommitted rows", s: { iso: "RC" }, order: DIRTY_ORDER },
        { why: "right order but REPEATABLE READ hides uncommitted rows", s: { iso: "RR" }, order: DIRTY_ORDER },
        { why: "PostgreSQL treats READ UNCOMMITTED as READ COMMITTED", s: { db: "postgres", iso: "RU" }, order: DIRTY_ORDER },
        { why: "SERIALIZABLE makes B wait", s: { iso: "SER" }, order: DIRTY_ORDER },
    ],
    check: (t) => (t.reads.some((r) => r.lane === "B" && r.dirty && r.value === 200) ? null : `B read ${readOf(t, "B", "seen")?.value}. It must read the uncommitted 200.`),
    learned: "A dirty read sees data another transaction has not committed. MySQL InnoDB allows it in READ UNCOMMITTED. PostgreSQL has no dirty reads at all: its READ UNCOMMITTED works like READ COMMITTED.",
    quiz: { question: "Which database never gives dirty reads, even in READ UNCOMMITTED?", options: ["PostgreSQL", "MySQL InnoDB", "Both do"], answer: 0 },
});
add({
    id: "dirty-stop",
    world: 1,
    icon: "🧼",
    title: "Stop the dirty read",
    scenario: "dirty",
    controls: ["db", "iso"],
    story: "The same timeline, but now your bank is losing money: B reads A's temporary 200 and acts on it.",
    goal: "B reads while A is still open, and must see the committed value 100.",
    hint: "Keep the order. Raise the isolation level to READ COMMITTED (or higher).",
    start: { s: { db: "mysql", iso: "RU" }, order: DIRTY_ORDER },
    solution: { s: { iso: "RC" }, order: DIRTY_ORDER },
    wrongs: [
        { why: "rollback before the read: no conflict is tested", s: { iso: "RC" }, order: ["A1", "A2", "A3", "B1", "B2", "B3"] },
        { why: "still READ UNCOMMITTED", s: { iso: "RU" }, order: DIRTY_ORDER },
    ],
    check: (t, c) => (!before(c.order, "A2", "B2") || !before(c.order, "B2", "A3") ? "B must read after A's UPDATE and before A ends, or nothing is tested." : readOf(t, "B", "seen")?.value === 100 && !t.reads.some((r) => r.dirty) ? null : `B saw ${readOf(t, "B", "seen")?.value}, a value that was never committed.`),
    learned: "READ COMMITTED never shows uncommitted data. A plain SELECT reads the last committed version of the row (from the undo log in InnoDB).",
    quiz: { question: "What does READ COMMITTED show for a row that another transaction changed but did not commit?", options: ["The last committed value", "The new uncommitted value", "An error"], answer: 0 },
});
const NONREP_SERIAL = ["B1", "B2", "B3", "A1", "A2", "A3", "B4"];
const NONREP_INTER = ["B1", "B2", "A1", "A2", "A3", "B3", "B4"];
add({
    id: "non-repeatable",
    world: 1,
    icon: "🔁",
    title: "Same query, other answer",
    scenario: "nonrep",
    controls: ["db", "iso"],
    story: "B reads Alice's balance twice. In between, A changes it and commits.",
    goal: "Make B's two reads return different values (100 then 70).",
    hint: "Move A's whole change (A1 to A3) between B's two reads. Then pick the level where each statement sees fresh data: READ COMMITTED.",
    start: { s: { db: "mysql", iso: "RR" }, order: NONREP_SERIAL },
    solution: { s: { iso: "RC" }, order: NONREP_INTER },
    wrongs: [
        { why: "REPEATABLE READ keeps one snapshot", s: { iso: "RR" }, order: NONREP_INTER },
        { why: "right level, but A commits after both reads", s: { iso: "RC" }, order: NONREP_SERIAL },
        { why: "PostgreSQL REPEATABLE READ is a snapshot too", s: { db: "postgres", iso: "RR" }, order: NONREP_INTER },
        { why: "SERIALIZABLE: A has to wait for B's read lock", s: { iso: "SER" }, order: NONREP_INTER },
    ],
    check: (t) => {
        const a = readOf(t, "B", "x1")?.value;
        const b = readOf(t, "B", "x2")?.value;
        return a !== b && t.lanes.A.status === "committed" ? null : `B read ${a} and then ${b}. They must differ.`;
    },
    learned: "READ COMMITTED takes a fresh snapshot for every statement, so a second read can differ. That is a non-repeatable read.",
    quiz: { question: "In READ COMMITTED, when is the read snapshot taken?", options: ["For each statement", "Once, at the start of the transaction", "Never, it reads live rows"], answer: 0 },
});
add({
    id: "repeatable-read",
    world: 1,
    icon: "📸",
    title: "One snapshot per transaction",
    scenario: "nonrep",
    controls: ["db", "iso"],
    story: "Same timeline. B is building a report and needs both reads to match, even though A commits in between.",
    goal: "B's two reads must be equal while A changes the row between them.",
    hint: "InnoDB's default level, REPEATABLE READ, takes one snapshot at the first plain SELECT of the transaction.",
    start: { s: { db: "mysql", iso: "RC" }, order: NONREP_INTER },
    solution: { s: { iso: "RR" }, order: NONREP_INTER },
    wrongs: [
        { why: "READ UNCOMMITTED shows the new value too", s: { iso: "RU" }, order: NONREP_INTER },
        { why: "serial order cheats: A never runs in between", s: { iso: "RC" }, order: NONREP_SERIAL },
        { why: "PostgreSQL READ COMMITTED also re-reads", s: { db: "postgres", iso: "RC" }, order: NONREP_INTER },
    ],
    check: (t) => {
        const a = readOf(t, "B", "x1");
        const b = readOf(t, "B", "x2");
        const c = t.commits.find((x) => x.lane === "A");
        const between = !!c && !!a && !!b && c.seq > a.seq && c.seq <= b.seq;
        if (!between && !t.lanes.A.waited) return "A must commit between the two reads (or be made to wait). Keep that timeline.";
        return a?.value === b?.value ? null : `B read ${a?.value} and then ${b?.value}.`;
    },
    learned: "REPEATABLE READ gives every plain SELECT in the transaction the same snapshot. The change by A is invisible to B until B starts a new transaction.",
    quiz: { question: "Which level does InnoDB use by default?", options: ["REPEATABLE READ", "READ COMMITTED", "SERIALIZABLE"], answer: 0 },
});
add({
    id: "phantom",
    world: 1,
    icon: "🫥",
    title: "The phantom row",
    scenario: "phantom",
    controls: ["db", "iso"],
    story: "B counts the accounts twice. In between A inserts a new account (carol) and commits. A new row that appears like that is a phantom.",
    goal: "A must insert and commit before B's second count, and B must get the same count both times.",
    hint: "Keep A's insert between B's counts. A plain SELECT in REPEATABLE READ keeps its snapshot, so the new row stays invisible.",
    start: { s: { db: "mysql", iso: "RC" }, order: ["B1", "B2", "A1", "A2", "A3", "B3", "B4"] },
    solution: { s: { iso: "RR" }, order: ["B1", "B2", "A1", "A2", "A3", "B3", "B4"] },
    wrongs: [
        { why: "READ UNCOMMITTED sees the new row", s: { iso: "RU" } },
        { why: "PostgreSQL READ COMMITTED sees the new row", s: { db: "postgres", iso: "RC" } },
        { why: "serial order: the insert comes after both counts, nothing is tested", s: { iso: "RC" }, order: ["B1", "B2", "B3", "A1", "A2", "A3", "B4"] },
    ],
    check: (t, c) => {
        const a = readOf(t, "B", "c1")?.value;
        const b = readOf(t, "B", "c2")?.value;
        if (!before(c.order, "A2", "B3")) return "A's insert must come before B's second count.";
        if (t.lanes.A.status !== "committed") return "A did not commit its insert.";
        return a === b ? null : `B counted ${a} and then ${b}: a phantom appeared.`;
    },
    learned: "A phantom is a new row that matches an earlier query. A snapshot (REPEATABLE READ plain SELECT) hides it. Locking reads and writes in InnoDB use next-key locks, which this simulator only models in SERIALIZABLE (a coarse table-wide gap lock). PostgreSQL REPEATABLE READ also prevents phantoms.",
    quiz: { question: "Which statement is true for PostgreSQL REPEATABLE READ?", options: ["It prevents phantom reads", "It allows phantom reads, as the SQL standard says", "It is the same as READ UNCOMMITTED"], answer: 0 },
});
const LOST_ORDER = ["A1", "B1", "A2", "B2", "A3", "A4", "B3", "B4"];
add({
    id: "lost-update",
    world: 1,
    icon: "🕳",
    title: "The lost update",
    scenario: "lostSql",
    controls: ["db", "iso", "read", "write"],
    story: "A adds 10 and B adds 20 to Alice (100). Each reads the balance, adds in Java and writes the sum back. Both read 100 first.",
    goal: "Alice must end with 130 and nobody gets an error.",
    hint: "The simplest fix is to let the database add: SET balance = balance + ?. Another fix is SELECT ... FOR UPDATE, so B waits at the read.",
    start: { s: { db: "mysql", iso: "RC", read: "plain", write: "literal" }, order: LOST_ORDER },
    solution: { s: { write: "inc" }, order: LOST_ORDER },
    wrongs: [
        { why: "FOR SHARE: both hold a shared lock, then both want to write: deadlock", s: { read: "share" } },
        { why: "SERIALIZABLE turns the plain SELECT into FOR SHARE: deadlock", s: { iso: "SER" } },
        { why: "REPEATABLE READ does not stop a lost update in InnoDB", s: { iso: "RR", write: "literal" } },
        { why: "PostgreSQL REPEATABLE READ rejects the second writer", s: { db: "postgres", iso: "RR", write: "literal" } },
        { why: "PostgreSQL REPEATABLE READ rejects even the relative update after a concurrent change", s: { db: "postgres", iso: "RR", write: "inc" } },
    ],
    check: (t) => (anyExc(t) ? `An error happened (${failed(t, "A")} ${failed(t, "B")}). Alice has ${bal(t)}.` : bal(t) === 130 ? null : `Alice has ${bal(t)}, expected 130. One update was lost.`),
    learned: "Read-modify-write in application code loses updates. Fix it with an atomic UPDATE (balance = balance + ?), a locking read (FOR UPDATE), or @Version. FOR SHARE and SERIALIZABLE turn this into a deadlock in InnoDB.",
    quiz: { question: "Which statement avoids the lost update without any lock held by the application?", options: ["UPDATE ... SET balance = balance + 20", "SELECT balance, then UPDATE with the sum", "SELECT ... FOR SHARE, then UPDATE"], answer: 0 },
});
add({
    id: "write-skew",
    world: 1,
    icon: "🩺",
    title: "Write skew: the doctors",
    scenario: "writeSkew",
    controls: ["db", "iso"],
    story: "Alice and Bob are on call. The rule: at least one must stay on call. Each checks that two are on call, then takes themselves off. They run at the same time on PostgreSQL REPEATABLE READ.",
    goal: "Make sure at least one doctor is still on call at the end. (SERIALIZABLE is the real fix.)",
    hint: "The two transactions change different rows, so row locks never conflict. PostgreSQL SERIALIZABLE (SSI) notices that they read each other's writes and aborts one. This simulator detects the classic two-transaction case only.",
    start: { s: { db: "postgres", iso: "RR" }, order: INTER },
    solution: { s: { iso: "SER" }, order: INTER },
    wrongs: [
        { why: "READ COMMITTED allows write skew", s: { iso: "RC" } },
        { why: "MySQL REPEATABLE READ allows write skew too", s: { db: "mysql", iso: "RR" } },
        { why: "READ UNCOMMITTED does not help", s: { iso: "RU" } },
    ],
    check: (t) => {
        const on = (t.final.doctor ?? []).filter((d) => d.on_call === 1).length;
        return on >= 1 ? null : "Nobody is on call. Both doctors left.";
    },
    learned: "Write skew: two transactions read the same data, then write different rows, and together break a rule. Snapshot isolation (PostgreSQL REPEATABLE READ) allows it. SERIALIZABLE aborts one of them with SQLSTATE 40001, so the application must retry.",
    quiz: { question: "How do you handle the error 'could not serialize access' in PostgreSQL?", options: ["Retry the whole transaction", "Ignore it, the data is fine", "Switch to READ UNCOMMITTED"], answer: 0 },
});

// ================================================================ world 2: optimistic
const inter4 = INTER;
add({
    id: "add-version",
    world: 2,
    icon: "🏷",
    title: "Add @Version",
    scenario: "lostJpa",
    controls: ["versioned"],
    story: "Two users edit Alice's account in two EntityManagers. Both load 100, A adds 10, B adds 20. Without protection the last commit wins.",
    goal: "Stop the silent overwrite: Alice ends with 110 and B gets an OptimisticLockException.",
    hint: "Turn on @Version. Read the UPDATE in B's log: it now ends with WHERE id=? AND version=?.",
    start: { s: { versioned: "off", retry: "0" }, order: inter4 },
    solution: { s: { versioned: "on" }, order: inter4 },
    wrongs: [
        { why: "serial order: no conflict, so no protection is shown", s: { versioned: "on" }, order: SERIAL },
        { why: "no @Version: B overwrites A", s: { versioned: "off" } },
    ],
    check: (t) => (t.lanes.B.exc.some((e) => e.kind === "optimistic") && bal(t) === 110 ? null : `Alice has ${bal(t)} and B ${t.lanes.B.exc.length ? "failed with " + failed(t, "B") : "committed without any error"}.`),
    learned: "With @Version, Hibernate adds the version to the UPDATE: set version=? where id=? and version=?. If another transaction changed the row, 0 rows match and Hibernate throws OptimisticLockException (cause StaleObjectStateException). No database lock is held while the user thinks.",
    quiz: { question: "How does Hibernate notice that someone else changed the row?", options: ["The UPDATE ... WHERE version = ? affects 0 rows", "It locks the row at find()", "It compares all columns in Java at commit"], answer: 0 },
});
add({
    id: "retry",
    world: 2,
    icon: "🔄",
    title: "Retry the loser",
    scenario: "lostJpa",
    controls: ["versioned", "retry"],
    story: "@Version is on. B loses the race and the user sees an error, although nothing is really wrong: B just has to run again with fresh data.",
    goal: "Both changes must survive: Alice ends with 130. B must have retried.",
    hint: "Make B's transaction retry once on OptimisticLockException (like Spring's @Retryable). The retry must start a NEW transaction and re-read the entity.",
    start: { s: { versioned: "on", retry: "0" }, order: inter4 },
    solution: { s: { versioned: "on", retry: "1" }, order: inter4 },
    wrongs: [
        { why: "retry without @Version: there is nothing to retry, and the update is lost", s: { versioned: "off", retry: "1" } },
        { why: "catching the exception and doing nothing", s: { retry: "0" } },
    ],
    check: (t) => (bal(t) === 130 && t.lanes.B.retried === 1 && t.lanes.B.status === "committed" ? null : `Alice has ${bal(t)}; B retried ${t.lanes.B.retried} time(s).`),
    learned: "An optimistic failure means 'someone else was faster'. The cure is to retry the WHOLE transaction: new EntityManager, reload, apply the change again. Retrying inside the same persistence context keeps the stale entity.",
    quiz: { question: "What must a retry do after an OptimisticLockException?", options: ["Start a new transaction and reload the entity", "Call merge on the same stale entity", "Increase the version by hand"], answer: 0 },
});
add({
    id: "force-increment",
    world: 2,
    icon: "🌳",
    title: "Protect the aggregate root",
    scenario: "forceInc",
    controls: ["lock"],
    story: "Account is the root of an aggregate. A and B each add a Purchase (a child row). The children never touch the root's row, so @Version never changes. The business rule allows only one change at a time.",
    goal: "Only one Purchase may be saved. The second transaction must fail with OptimisticLockException.",
    hint: "Lock the root with LockModeType.OPTIMISTIC_FORCE_INCREMENT. At commit Hibernate runs UPDATE account SET version=version+1 ... WHERE version=?. OPTIMISTIC only re-checks the version and does not bump it.",
    start: { s: { lock: "NONE" }, order: inter4 },
    solution: { s: { lock: "OPTIMISTIC_FORCE_INCREMENT" }, order: inter4 },
    wrongs: [
        { why: "OPTIMISTIC only checks, both commit", s: { lock: "OPTIMISTIC" } },
        { why: "no lock mode", s: { lock: "NONE" } },
        { why: "serial order: the second one simply sees the first", s: { lock: "OPTIMISTIC_FORCE_INCREMENT" }, order: SERIAL },
    ],
    check: (t) => (rows(t, "purchase") === 1 && t.lanes.B.exc.some((e) => e.kind === "optimistic") ? null : `${rows(t, "purchase")} purchase(s) saved; B ${t.lanes.B.exc.length ? "failed" : "had no error"}.`),
    learned: "OPTIMISTIC_FORCE_INCREMENT bumps the root's version at commit even if only a child changed. OPTIMISTIC only verifies at commit that the version is still the one you read. Use FORCE_INCREMENT when changes to children must conflict.",
    quiz: { question: "Which lock mode makes two transactions that only add children conflict?", options: ["OPTIMISTIC_FORCE_INCREMENT on the root", "OPTIMISTIC on the root", "PESSIMISTIC_READ on the child"], answer: 0 },
});
const MERGE_START = ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "B1", "B2", "B3", "B4"];
add({
    id: "stale-merge",
    world: 2,
    icon: "🧾",
    title: "A stale form is merged",
    scenario: "detachedMerge",
    controls: ["versioned"],
    story: "A user opens an edit form (the entity is detached after the first transaction). Meanwhile support changes the balance to 70. Then the user saves the form with 500 using merge().",
    goal: "The stale save must be rejected with OptimisticLockException and Alice keeps 70.",
    hint: "Two things: support's change (B1 to B4) must commit before the user presses Save (A5), and the entity needs @Version so merge can compare versions.",
    start: { s: { versioned: "off" }, order: MERGE_START },
    solution: { s: { versioned: "on" }, order: ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "A5", "A6", "A7"] },
    wrongs: [
        { why: "@Version on, but the merge runs before support's change", s: { versioned: "on" }, order: MERGE_START },
        { why: "right order, but no @Version: the merge silently overwrites 70", s: { versioned: "off" }, order: ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "A5", "A6", "A7"] },
    ],
    check: (t) => (t.lanes.A.exc.some((e) => e.kind === "optimistic") && bal(t) === 70 ? null : `Alice has ${bal(t)}; the merge ${t.lanes.A.exc.length ? "failed" : "succeeded"}.`),
    learned: "merge() copies a detached state onto a managed entity. With @Version, Hibernate compares the detached version with the database and throws if they differ. Without @Version, the stale values win. Keep the version in your form (hidden field or DTO).",
    quiz: { question: "What does merge() do with a detached entity whose version is old?", options: ["Throws OptimisticLockException", "Overwrites the row silently", "Ignores the entity"], answer: 0 },
});

// ================================================================ world 3: pessimistic
add({
    id: "for-update",
    world: 3,
    icon: "🔐",
    title: "FOR UPDATE makes B wait",
    scenario: "pess",
    controls: ["lock"],
    story: "A and B add 10 and 20 to Alice (JPA, no @Version). Both read first. You want both changes without any error.",
    goal: "Alice ends with 130, no exception.",
    hint: "Find the account with PESSIMISTIC_WRITE (SELECT ... FOR UPDATE). Then B waits at the find and loads the fresh value after A commits. PESSIMISTIC_READ (FOR SHARE) ends in a deadlock when both want to write.",
    start: { s: { lock: "NONE" }, order: INTER },
    solution: { s: { lock: "PESSIMISTIC_WRITE" }, order: INTER },
    wrongs: [
        { why: "PESSIMISTIC_READ: both hold a shared lock, both then UPDATE: deadlock", s: { lock: "PESSIMISTIC_READ" } },
        { why: "no lock: lost update", s: { lock: "NONE" } },
    ],
    check: (t) => (anyExc(t) ? `An error happened: ${failed(t, "A")}${failed(t, "B")}.` : bal(t) === 130 ? null : `Alice has ${bal(t)}. An update was lost.`),
    learned: "PESSIMISTIC_WRITE issues SELECT ... FOR UPDATE: the row is locked until commit and others wait. PESSIMISTIC_READ issues FOR SHARE (MySQL 8): many readers, but nobody can write. Upgrading from a share lock to a write lock is the classic deadlock.",
    quiz: { question: "Which SQL does LockModeType.PESSIMISTIC_WRITE produce on MySQL 8?", options: ["SELECT ... FOR UPDATE", "SELECT ... LOCK IN SHARE MODE", "UPDATE ... SET version = version + 1"], answer: 0 },
});
const NW = ["A1", "A2", "B1", "B2", "A3", "B3", "A4", "B4"];
add({
    id: "nowait",
    world: 3,
    icon: "⏱",
    title: "Do not wait for the lock",
    scenario: "nowait",
    controls: ["timeout"],
    story: "A holds a FOR UPDATE lock on Alice while it calls a slow service. B is a web request and should answer the user quickly instead of hanging for up to 50 seconds (innodb_lock_wait_timeout).",
    goal: "B must not wait. It must fail at once with a lock exception. A finishes normally (Alice = 110).",
    hint: "Set the hint jakarta.persistence.lock.timeout to 0. On MySQL 8 Hibernate then adds NOWAIT (error 3572). A non-zero timeout is not supported by the MySQL dialect: the server setting applies. SKIP LOCKED returns no row instead of an error.",
    start: { s: { timeout: "wait" }, order: NW },
    solution: { s: { timeout: "nowait" }, order: NW },
    wrongs: [
        { why: "SKIP LOCKED: B gets no row and no error", s: { timeout: "skip" } },
        { why: "no hint: B waits for A", s: { timeout: "wait" } },
    ],
    check: (t) => (t.lanes.B.waited ? "B waited for the lock." : !t.lanes.B.exc.some((e) => e.kind === "nowait") ? "B did not get a lock exception." : bal(t) === 110 ? null : `Alice has ${bal(t)}, expected 110.`),
    learned: "Lock timeout 0 means NOWAIT: fail at once with PessimisticLockException (MySQL error 3572). Without a hint you wait until the other side ends, or until error 1205 (lock wait timeout exceeded). Hibernate's MySQL dialect cannot set a per-statement timeout.",
    quiz: { question: "What does SKIP LOCKED do?", options: ["Ignores rows that are locked, no error", "Waits until the lock is free", "Breaks the other lock"], answer: 0 },
});
add({
    id: "make-deadlock",
    world: 3,
    icon: "☠",
    title: "Build a deadlock",
    scenario: "deadlock",
    controls: ["db"],
    story: "A locks row 1 and then row 2. B locks row 2 and then row 1. Right now they run one after the other, so nothing happens.",
    goal: "Interleave the steps so the database finds a deadlock. One transaction is rolled back, the other commits.",
    hint: "Order: A locks 1, B locks 2, then A asks for 2 and B asks for 1. Each waits for the other.",
    start: { s: { db: "mysql" }, order: SERIAL },
    solution: { s: { db: "mysql" }, order: INTER },
    wrongs: [
        { why: "A takes both locks before B starts", order: ["A1", "A2", "A3", "B1", "B2", "B3", "A4", "B4"] },
        { why: "B waits for A, but A never waits for B", order: ["A1", "A2", "A3", "B1", "B2", "A4", "B3", "B4"] },
    ],
    check: (t) => (!t.deadlock ? "No deadlock. Somebody can always finish first." : t.lanes[t.deadlock.survivors[0]].status === "committed" ? null : "The survivor did not commit."),
    learned: "A deadlock is a cycle of waits. InnoDB detects it at once, rolls back the smaller transaction and returns error 1213 (SQLState 40001). The other transaction continues. PostgreSQL reports 'deadlock detected' (40P01). Always retry the loser.",
    quiz: { question: "What happens to the other transaction when InnoDB breaks a deadlock?", options: ["It continues and can commit", "It is rolled back too", "It waits 50 seconds"], answer: 0 },
});
add({
    id: "lock-order",
    world: 3,
    icon: "🔢",
    title: "Lock in a fixed order",
    scenario: "deadlock",
    controls: ["db"],
    story: "Same timeline as before, which deadlocks. The cure is a rule everyone follows: always lock the lowest id first.",
    goal: "No deadlock. Both transactions commit. Change the order of B's two locks (B2 and B3).",
    hint: "Swap B2 and B3 in the list, so B locks row 1 first. Then B just waits for A.",
    start: { s: { db: "mysql" }, order: INTER },
    solution: { s: { db: "mysql" }, order: ["A1", "B1", "A2", "B3", "A3", "B2", "A4", "B4"] },
    wrongs: [
        { why: "B locks row 2 first while A holds row 1 and wants row 2", order: ["B1", "B2", "A1", "A2", "B3", "A3", "A4", "B4"] },
        { why: "the original deadlock order", order: INTER },
    ],
    check: (t) => (t.deadlock ? "There is still a deadlock." : t.lanes.A.status === "committed" && t.lanes.B.status === "committed" ? null : "Both must commit."),
    learned: "If all transactions take locks in the same global order (for example by ascending id), a cycle cannot form. In JPA, sort the ids before calling find with PESSIMISTIC_WRITE or a query with ORDER BY id.",
    quiz: { question: "What is the standard way to prevent deadlocks between two transactions?", options: ["Take locks in the same order", "Use a longer lock timeout", "Use READ UNCOMMITTED"], answer: 0 },
});

// ================================================================ world 4: persistence context
add({
    id: "first-level-cache",
    world: 4,
    icon: "🗃",
    title: "Find twice, one SELECT",
    scenario: "cache",
    controls: ["second"],
    story: "You look up the same Account twice in one transaction. Something in the middle makes Hibernate go to the database twice.",
    goal: "Only one SELECT in total.",
    hint: "em.find() checks the persistence context first. em.clear() empties it. Move clear() out from between the two lookups. A JPQL query always hits the database.",
    start: { s: { second: "find" }, order: ["A1", "A2", "A3", "A4", "A5"] },
    solution: { s: { second: "find" }, order: ["A1", "A2", "A4", "A3", "A5"] },
    wrongs: [
        { why: "a JPQL query always runs SQL", s: { second: "jpql" }, order: ["A1", "A2", "A4", "A3", "A5"] },
        { why: "clear() is still between the lookups", s: { second: "find" }, order: lane("A", 5) },
    ],
    check: (t) => (t.lanes.A.selects === 1 ? null : `${t.lanes.A.selects} SELECTs ran.`),
    learned: "The persistence context is the first-level cache: one instance per id per EntityManager. find() hits it first. clear() and detach() remove entities from it. JPQL queries always run SQL (they may return the cached instance).",
    quiz: { question: "How many SELECTs does em.find(Account.class, 1) run the second time in the same transaction?", options: ["None, it is in the persistence context", "One", "It depends on the isolation level"], answer: 0 },
});
add({
    id: "dirty-checking",
    world: 4,
    icon: "🪄",
    title: "Change without save()",
    scenario: "dirtyCheck",
    controls: [],
    story: "You load an entity and call a setter. There is no save() call. Hibernate still writes the change, but only for MANAGED entities. Here something detaches the entity first.",
    goal: "Alice ends with 110, with exactly one UPDATE.",
    hint: "Hibernate compares each managed entity to its loaded copy at flush. Move detach() to after the commit, where it does nothing.",
    start: { s: {}, order: lane("A", 5) },
    solution: { s: {}, order: ["A1", "A2", "A4", "A5", "A3"] },
    wrongs: [
        { why: "detach after the setter still loses the change", order: ["A1", "A2", "A4", "A3", "A5"] },
        { why: "detach right after find", order: lane("A", 5) },
    ],
    check: (t) => (bal(t) === 110 && sqlCount(t, "update") === 1 ? null : `Alice has ${bal(t)} and ${sqlCount(t, "update")} UPDATE(s) ran.`),
    learned: "At flush (commit, an auto flush before a query, or em.flush()) Hibernate dirty-checks every managed entity and writes an UPDATE for the changed ones. It lists all columns unless you use @DynamicUpdate. Detached or removed-from-context entities are ignored.",
    quiz: { question: "When does Hibernate send the UPDATE for a changed managed entity?", options: ["At flush, usually at commit", "Immediately at the setter", "Only when you call save()"], answer: 0 },
});
add({
    id: "auto-flush",
    world: 4,
    icon: "🚽",
    title: "Flush before the query",
    scenario: "autoFlush",
    controls: ["flush"],
    story: "You change Alice's balance to 110 and then ask JPQL for accounts with balance 110. Hibernate has not sent the UPDATE yet.",
    goal: "The query must find Alice (1 result).",
    hint: "With FlushModeType.AUTO, Hibernate flushes pending changes before a query that reads the same table. With COMMIT it does not.",
    start: { s: { flush: "COMMIT" }, order: lane("A", 5) },
    solution: { s: { flush: "AUTO" }, order: lane("A", 5) },
    wrongs: [
        { why: "AUTO but the query runs before the change", s: { flush: "AUTO" }, order: ["A1", "A2", "A4", "A3", "A5"] },
        { why: "COMMIT mode keeps changes in memory", s: { flush: "COMMIT" } },
    ],
    check: (t) => (readOf(t, "A", "found")?.value === 1 ? null : "The query found nothing: the change was still only in memory."),
    learned: "In AUTO flush mode (the default) Hibernate flushes before a JPQL/HQL query that touches the changed tables, so queries see your own changes. Native SQL queries are different: Hibernate may not know the tables, so flush by hand.",
    quiz: { question: "Which flush mode flushes before a query?", options: ["AUTO", "COMMIT", "MANUAL"], answer: 0 },
});
add({
    id: "merge-persist",
    world: 4,
    icon: "🧬",
    title: "persist or merge?",
    scenario: "mergePersist",
    controls: ["save"],
    story: "The user edited a detached Account (balance 500) and presses Save.",
    goal: "Alice ends with 500 and no exception.",
    hint: "persist() is for NEW entities only: a detached one is rejected. merge() copies the state onto a managed copy. And the setter has to run BEFORE merge(), because merge copies the state it sees.",
    start: { s: { save: "persist" }, order: lane("A", 7) },
    solution: { s: { save: "merge" }, order: ["A1", "A2", "A3", "A6", "A4", "A5", "A7"] },
    wrongs: [
        { why: "merge happens before the user typed 500", s: { save: "merge" }, order: lane("A", 7) },
        { why: "persist rejects a detached entity", s: { save: "persist" }, order: ["A1", "A2", "A3", "A6", "A4", "A5", "A7"] },
    ],
    check: (t) => (t.lanes.A.exc.length ? `Error: ${t.lanes.A.exc[0].msg}` : bal(t) === 500 ? null : `Alice has ${bal(t)}. The edit was not saved.`),
    learned: "persist(): new entity becomes managed. merge(): copies a detached or new state onto a managed instance and returns THAT instance (the argument stays detached). persist on a detached entity throws PersistentObjectException (detached entity passed to persist).",
    quiz: { question: "Which entity does merge() return as managed?", options: ["A different, managed instance", "The same object you passed in", "A proxy of the passed object"], answer: 0 },
});
add({
    id: "readonly",
    world: 4,
    icon: "📖",
    title: "readOnly means no flush",
    scenario: "readOnly",
    controls: ["ro"],
    story: "raiseBalance() loads Alice and calls a setter. It is annotated readOnly = true, and the new balance never reaches the database.",
    goal: "Alice ends with 110.",
    hint: "Spring sets the Hibernate flush mode to MANUAL for a readOnly transaction, so dirty entities are not flushed at commit. Remove readOnly.",
    start: { s: { ro: "on" }, order: lane("A", 4) },
    solution: { s: { ro: "off" }, order: lane("A", 4) },
    wrongs: [
        { why: "readOnly still on", s: { ro: "on" } },
        { why: "setter runs before the entity is loaded", s: { ro: "off" }, order: ["A1", "A3", "A2", "A4"] },
    ],
    check: (t) => (bal(t) === 110 ? null : `Alice has ${bal(t)}. No UPDATE was sent.`),
    learned: "readOnly = true: Spring sets Hibernate's flush mode to MANUAL (and calls Connection.setReadOnly(true), which some drivers or databases enforce). Dirty entities are not written. Use it for query methods only.",
    quiz: { question: "Why is nothing written in a readOnly transaction?", options: ["The flush mode is MANUAL", "Hibernate throws away the entity", "The database blocks every UPDATE"], answer: 0 },
});
add({
    id: "bulk-stale",
    world: 4,
    icon: "🥶",
    title: "Bulk update and stale entities",
    scenario: "bulkStale",
    controls: [],
    story: "You load Alice (100), then run one JPQL UPDATE that doubles every balance. Then you read Alice again and still get 100.",
    goal: "The second read must return 200.",
    hint: "A bulk JPQL update goes directly to the database and skips the persistence context. Call em.clear() after the bulk update and before the second find.",
    start: { s: {}, order: lane("A", 6) },
    solution: { s: {}, order: ["A1", "A2", "A3", "A5", "A4", "A6"] },
    wrongs: [
        { why: "clear() after the second read is too late", order: lane("A", 6) },
        { why: "clear() before the entity was even loaded", order: ["A1", "A5", "A2", "A3", "A4", "A6"] },
    ],
    check: (t) => (readOf(t, "A", "x2")?.value === 200 ? null : `The second read returned ${readOf(t, "A", "x2")?.value}: a stale entity from the persistence context.`),
    learned: "Bulk JPQL updates and deletes bypass the persistence context and ignore @Version unless you add it. Loaded entities keep their old state. Clear or refresh afterwards, or run bulk updates first.",
    quiz: { question: "After a bulk UPDATE, what does em.find() return for an entity that is already managed?", options: ["The cached, stale instance", "A fresh row from the database", "null"], answer: 0 },
});

// ================================================================ world 5: Spring
add({
    id: "rollback-for",
    world: 5,
    icon: "📜",
    title: "Checked exceptions do not roll back",
    scenario: "rollbackFor",
    controls: ["rf"],
    story: "importFile() saves a row and then throws IOException, a checked exception. You expect the save to be undone.",
    goal: "The row must NOT be in the database, and the IOException must still reach the caller.",
    hint: "By default Spring rolls back only for RuntimeException and Error. Add rollbackFor = Exception.class.",
    start: { s: { rf: "none" }, order: lane("A", 4) },
    solution: { s: { rf: "exception" }, order: lane("A", 4) },
    wrongs: [
        { why: "default rules: the checked exception commits", s: { rf: "none" } },
        { why: "the throw comes before the save, so nothing is tested", s: { rf: "exception" }, order: ["A1", "A3", "A2", "A4"] },
    ],
    check: (t) => (sqlCount(t, "insert into purchase") < 1 ? "The save must happen before the exception." : rows(t, "purchase") === 0 ? null : "The row was committed. A checked exception does not roll back by default."),
    learned: "Spring rolls back for unchecked exceptions (RuntimeException, Error). A checked exception commits unless you set rollbackFor. This is an EJB tradition that surprises many people.",
    quiz: { question: "Which exception rolls back a @Transactional method by default?", options: ["IllegalStateException", "IOException", "Exception"], answer: 0 },
});
add({
    id: "self-invocation",
    world: 5,
    icon: "🪞",
    title: "The call that skips the proxy",
    scenario: "selfCall",
    controls: ["via"],
    story: "importAll() has no annotation. It calls saveBoth(), which IS @Transactional and fails after saving. You expect an empty table.",
    goal: "No row in the database after the failure.",
    hint: "@Transactional works through a proxy. this.saveBoth() skips the proxy, so the annotation is ignored and each save commits alone. Call it through another bean (or inject self).",
    start: { s: { via: "this" }, order: lane("A", 3) },
    solution: { s: { via: "bean" }, order: lane("A", 3) },
    wrongs: [
        { why: "this.saveBoth() skips the proxy", s: { via: "this" } },
    ],
    check: (t) => (sqlCount(t, "insert into purchase") < 1 ? "saveBoth() never ran." : rows(t, "purchase") === 0 ? null : `${rows(t, "purchase")} row(s) stayed in the database: the transaction was not applied.`),
    learned: "In proxy mode (the default) only calls that come through the Spring proxy start a transaction. A call from a method in the same object does not. Fix it by moving the method to another bean, injecting the proxy, or using AspectJ mode.",
    quiz: { question: "Why is the @Transactional ignored in this.saveBoth()?", options: ["The call does not go through the proxy", "Private methods cannot be transactional", "Spring only supports one level of calls"], answer: 0 },
});
add({
    id: "requires-new",
    world: 5,
    icon: "🧾",
    title: "The audit log must survive",
    scenario: "audit",
    controls: ["prop"],
    story: "placeOrder() saves an order, writes an audit line and then fails because payment fails. The order must be gone, but the audit line must stay.",
    goal: "No purchase, one audit_log row.",
    hint: "The audit method must commit on its own: propagation = REQUIRES_NEW. It suspends the outer transaction and uses a new connection. NESTED is not enough: a savepoint is released but still belongs to the outer transaction.",
    start: { s: { prop: "REQUIRED" }, order: lane("A", 5) },
    solution: { s: { prop: "REQUIRES_NEW" }, order: lane("A", 5) },
    wrongs: [
        { why: "REQUIRED joins the outer transaction and is rolled back with it", s: { prop: "REQUIRED" } },
        { why: "NESTED rolls back with the outer transaction", s: { prop: "NESTED" } },
        { why: "the failure comes before the audit call", s: { prop: "REQUIRES_NEW" }, order: ["A1", "A2", "A4", "A3", "A5"] },
    ],
    check: (t) => (rows(t, "purchase") === 0 && rows(t, "audit_log") === 1 ? null : `${rows(t, "purchase")} purchase(s) and ${rows(t, "audit_log")} audit row(s).`),
    learned: "REQUIRES_NEW suspends the current transaction and starts an independent one. It commits even if the outer one rolls back. Careful: it uses a second connection, and if it waits for a lock that the outer transaction holds, it waits forever (until the lock timeout).",
    quiz: { question: "What does propagation REQUIRES_NEW do?", options: ["Suspends the outer transaction and starts a new one", "Joins the outer transaction if there is one", "Fails if there is no outer transaction"], answer: 0 },
});
add({
    id: "rollback-only",
    world: 5,
    icon: "🪤",
    title: "Silently rolled back",
    scenario: "loyalty",
    controls: ["prop"],
    story: "placeOrder() saves an order. Then it calls addPoints() in a try/catch, because points are optional. addPoints() throws. The order is gone, and you get UnexpectedRollbackException.",
    goal: "The order is saved, the failed points are not, and no exception reaches the caller.",
    hint: "With REQUIRED the inner method joins the outer transaction. When it throws, Spring marks the WHOLE transaction rollback-only, even if you catch the exception. Give addPoints() its own scope: REQUIRES_NEW or NESTED.",
    start: { s: { prop: "REQUIRED" }, order: lane("A", 4) },
    solution: { s: { prop: "NESTED" }, order: lane("A", 4) },
    wrongs: [
        { why: "REQUIRED: the catch does not help", s: { prop: "REQUIRED" } },
        { why: "REQUIRED, points called first", s: { prop: "REQUIRED" }, order: ["A1", "A3", "A2", "A4"] },
    ],
    check: (t) => (t.lanes.A.exc.length ? `${t.lanes.A.exc[0].cls.split(".").pop()}: ${t.lanes.A.exc[0].msg}` : rows(t, "purchase") === 1 && rows(t, "audit_log") === 0 ? null : `${rows(t, "purchase")} purchase(s), ${rows(t, "audit_log")} points row(s).`),
    learned: "A participating REQUIRED method that throws marks the shared transaction rollback-only (by default). The outer commit then rolls back and throws UnexpectedRollbackException: 'Transaction silently rolled back because it has been marked as rollback-only'. Catching the exception does not clear the mark.",
    quiz: { question: "Why does the outer method get UnexpectedRollbackException?", options: ["The inner method marked the shared transaction rollback-only", "The database lost the connection", "The inner method used the wrong isolation level"], answer: 0 },
});
add({
    id: "nested",
    world: 5,
    icon: "🪜",
    title: "NESTED uses a savepoint",
    scenario: "loyalty",
    controls: ["prop"],
    story: "REQUIRES_NEW also fixed the last mission, but it uses a second connection. NESTED does the same job inside one transaction.",
    goal: "Same result as before, but it must use a savepoint (one transaction, one connection).",
    hint: "Choose NESTED. Look for 'savepoint SAVEPOINT_1' and 'rollback to savepoint' in the log. Spring's JPA transaction manager does this with JDBC savepoints. Entity state in memory is NOT rolled back.",
    start: { s: { prop: "REQUIRES_NEW" }, order: lane("A", 4) },
    solution: { s: { prop: "NESTED" }, order: lane("A", 4) },
    wrongs: [
        { why: "REQUIRES_NEW: two transactions, no savepoint", s: { prop: "REQUIRES_NEW" } },
        { why: "REQUIRED fails with UnexpectedRollbackException", s: { prop: "REQUIRED" } },
    ],
    check: (t) => (t.lanes.A.exc.length ? `${t.lanes.A.exc[0].cls.split(".").pop()}` : t.savepoints !== 1 ? "It worked, but without a savepoint." : rows(t, "purchase") === 1 && rows(t, "audit_log") === 0 ? null : "Wrong rows in the database."),
    learned: "NESTED sets a JDBC savepoint, and a failure rolls back only to it. The outer transaction goes on and commits. It needs a transaction manager that supports savepoints. REQUIRES_NEW is fully independent and can commit although the outer one rolls back. NESTED cannot.",
    quiz: { question: "What happens to a NESTED method's work if the outer transaction rolls back?", options: ["It is rolled back too", "It stays committed", "It is committed again later"], answer: 0 },
});
add({
    id: "mandatory",
    world: 5,
    icon: "📌",
    title: "MANDATORY needs an owner",
    scenario: "mandatory",
    controls: ["outer"],
    story: "writeLine() demands that a transaction already exists (propagation = MANDATORY). importAll() calls it, but has no annotation.",
    goal: "The row is saved and nothing throws.",
    hint: "MANDATORY joins an existing transaction or throws IllegalTransactionStateException. Put @Transactional on importAll().",
    start: { s: { outer: "none" }, order: lane("A", 3) },
    solution: { s: { outer: "tx" }, order: lane("A", 3) },
    wrongs: [{ why: "no outer transaction", s: { outer: "none" } }],
    check: (t) => (t.lanes.A.exc.length ? `${t.lanes.A.exc[0].cls.split(".").pop()}: ${t.lanes.A.exc[0].msg}` : rows(t, "purchase") === 1 ? null : "No row saved."),
    learned: "MANDATORY: join the caller's transaction, otherwise throw IllegalTransactionStateException ('No existing transaction found for transaction marked with propagation mandatory'). Use it for code that must never run outside a transaction.",
    quiz: { question: "What does MANDATORY do when there is no transaction?", options: ["Throws IllegalTransactionStateException", "Starts a new transaction", "Runs without a transaction"], answer: 0 },
});

// ================================================================ world 6: fetching
const F = lane("A", 4);
const FETCH_START = ["A1", "A2", "A4", "A3"];
add({
    id: "lazy-init",
    world: 6,
    icon: "💤",
    title: "LazyInitializationException",
    scenario: "fetch",
    controls: ["fetch", "batch"],
    story: "The service loads the authors, the transaction ends, and then the view reads each author's books. Lazy collections need an open persistence context.",
    goal: "Read all 8 books without an exception.",
    hint: "Either read the books before the commit, or fetch them in the query (JOIN FETCH). Keeping the session open for the whole web request (open-in-view) hides the problem but keeps a connection busy.",
    start: { s: { fetch: "lazy", batch: "1" }, order: FETCH_START },
    solution: { s: { fetch: "lazy", batch: "1" }, order: F },
    wrongs: [
        { why: "books touched after the commit", s: { fetch: "lazy" }, order: FETCH_START },
        { why: "batch size does not keep the session open", s: { fetch: "batch", batch: "4" }, order: FETCH_START },
    ],
    check: (t) => (t.lanes.A.exc.length ? `${t.lanes.A.exc[0].cls.split(".").pop()}: ${t.lanes.A.exc[0].msg}` : Number(t.lanes.A.vars.books) === 8 ? null : "The books were not read."),
    learned: "A lazy collection loads on first access and needs an open EntityManager. After commit or close it throws org.hibernate.LazyInitializationException. Fix it by loading what you need inside the transaction (JOIN FETCH, @EntityGraph, DTO projection), not by making everything EAGER.",
    quiz: { question: "When is LazyInitializationException thrown?", options: ["A lazy collection is read after the session is closed", "A query returns no rows", "Two transactions update the same row"], answer: 0 },
});
add({
    id: "n-plus-one",
    world: 6,
    icon: "🐌",
    title: "The N+1 problem",
    scenario: "fetch",
    controls: ["fetch", "batch"],
    story: "4 authors, 2 books each. The code reads each author's books inside the transaction. Count the statements in the log: 1 for the authors plus 4, one per author.",
    goal: "Read all 8 books with at most 2 SQL statements.",
    hint: "Fetch the books in the same query with JOIN FETCH. One statement, no matter how many authors.",
    start: { s: { fetch: "lazy", batch: "1" }, order: F },
    solution: { s: { fetch: "join" }, order: F },
    wrongs: [
        { why: "lazy: 1 + N statements", s: { fetch: "lazy" } },
        { why: "batch size 2 still needs 3 statements", s: { fetch: "batch", batch: "2" } },
        { why: "batch size 1 is no batching", s: { fetch: "batch", batch: "1" } },
    ],
    check: (t) => (t.lanes.A.sql <= 2 && Number(t.lanes.A.vars.books) === 8 ? null : `${t.lanes.A.sql} SQL statements ran.`),
    learned: "Lazy loading inside a loop costs 1 + N queries. JOIN FETCH, @EntityGraph or a batch size cut that down. JOIN FETCH returns the parent once per child row: with two collections fetched at once you also risk a cartesian product.",
    quiz: { question: "How many statements does the lazy version run for N authors?", options: ["N + 1", "1", "2 * N"], answer: 0 },
});
add({
    id: "batch-size",
    world: 6,
    icon: "📦",
    title: "Batch fetching",
    scenario: "fetch",
    controls: ["batch"],
    story: "You cannot change the query, but you can tell Hibernate to load collections in groups with @BatchSize or hibernate.default_batch_fetch_size.",
    goal: "Keep lazy loading with batching and use at most 2 statements in total.",
    hint: "For 4 authors you need a batch size of at least 4: 1 + ceil(4 / size) statements.",
    start: { s: { fetch: "batch", batch: "1" }, order: F },
    solution: { s: { fetch: "batch", batch: "4" }, order: F },
    wrongs: [
        { why: "batch size 2: 1 + 2 = 3 statements", s: { fetch: "batch", batch: "2" } },
        { why: "JOIN FETCH is not batching", s: { fetch: "join" } },
        { why: "batch size 1 is no batching", s: { fetch: "batch", batch: "1" } },
    ],
    check: (t, c) => (c.s.fetch !== "batch" ? "Use lazy loading with a batch size." : t.lanes.A.sql <= 2 ? null : `${t.lanes.A.sql} statements ran.`),
    learned: "With a batch size B, Hibernate loads the collections of up to B authors with one 'where author_id in (?, ?, ...)' query: 1 + ceil(N / B) statements. It keeps the query simple and works with pagination.",
    quiz: { question: "How many statements for 10 authors with batch size 5?", options: ["3", "2", "11"], answer: 0 },
});
add({
    id: "entity-graph",
    world: 6,
    icon: "🕸",
    title: "Use an @EntityGraph",
    scenario: "fetch",
    controls: ["fetch", "batch"],
    story: "Your Spring Data repository method is derived (findAll). You cannot write JPQL there, but you can add an annotation.",
    goal: "Load the authors and their books with one statement using @EntityGraph.",
    hint: "Choose @EntityGraph. Hibernate builds a LEFT JOIN, so authors without books still appear.",
    start: { s: { fetch: "lazy", batch: "1" }, order: F },
    solution: { s: { fetch: "graph" }, order: F },
    wrongs: [
        { why: "JOIN FETCH is a JPQL feature, not an entity graph", s: { fetch: "join" } },
        { why: "lazy", s: { fetch: "lazy" } },
    ],
    check: (t, c) => (c.s.fetch !== "graph" ? "Use @EntityGraph." : t.lanes.A.sql === 1 && Number(t.lanes.A.vars.books) === 8 ? null : `${t.lanes.A.sql} statements ran.`),
    learned: "An entity graph tells Hibernate which associations to fetch for one call. It becomes a LEFT JOIN. JOIN FETCH in JPQL is an INNER JOIN, which drops parents without children.",
    quiz: { question: "How does an @EntityGraph load the association?", options: ["With a join in the same query", "With one extra query per row", "It marks the field EAGER for ever"], answer: 0 },
});
add({
    id: "pagination-warning",
    world: 6,
    icon: "📄",
    title: "Pagination with JOIN FETCH",
    scenario: "fetchPage",
    controls: ["fetch", "batch"],
    story: "You need page 1 with 2 authors and their books. The log shows a warning and every author is loaded.",
    goal: "No HHH90003004 warning, all 4 books of the page, and at most 3 SQL statements.",
    hint: "A limit on a joined collection cannot work in SQL (rows are authors × books), so Hibernate loads everything and cuts the page in memory. Page the authors without the join and use batch fetching for the books.",
    start: { s: { fetch: "join", batch: "1" }, order: F },
    solution: { s: { fetch: "batch", batch: "2" }, order: F },
    wrongs: [
        { why: "JOIN FETCH warns", s: { fetch: "join" } },
        { why: "@EntityGraph on a collection warns too", s: { fetch: "graph" } },
    ],
    check: (t) => (t.warnings.length ? "Hibernate warned: " + t.warnings[0] : Number(t.lanes.A.vars.books) !== 4 ? "The page must read 4 books." : t.lanes.A.sql <= 3 ? null : `${t.lanes.A.sql} statements ran.`),
    learned: "firstResult/maxResults with a collection fetch makes Hibernate apply the page in memory (warning HHH90003004 in Hibernate 6, HHH000104 in 5). With 100000 authors that is an out-of-memory risk. Page the parent ids first, or use batch fetching.",
    quiz: { question: "Why does Hibernate paginate in memory with JOIN FETCH on a collection?", options: ["SQL LIMIT would count joined rows, not authors", "The database has no LIMIT", "Lazy loading is disabled"], answer: 0 },
});

export const missions: JpaMission[] = D.map((m) => ({ ...m }));
export const worldStart = (w: number) => missions.findIndex((m) => m.world === w);

/** All settings of a mission setup, with the scenario defaults filled in. */
export function settingsOf(m: JpaMission, setup: Setup): Settings {
    return { ...defaultSettings(SCENARIOS[m.scenario]), ...m.start.s, ...setup.s } as Settings;
}
export function runSetup(m: JpaMission, setup: Setup) {
    const s = settingsOf(m, setup);
    const b = SCENARIOS[m.scenario].build(s);
    return { s, built: b, trace: run(b, setup.order) };
}
export function grade(m: JpaMission, setup: Setup) {
    const r = runSetup(m, setup);
    return { ...r, problem: m.check(r.trace, { s: r.s, order: setup.order }) };
}
