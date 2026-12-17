// Timeline scenarios. Each one has a few settings (dropdowns) and builds the steps for the lanes.
import type { Built, Config, Fetch, LockMode, Op, Prop, Step, Timeout, Lane, Cond } from "./engine";
import type { Row } from "./db";

export type Settings = Record<string, string>;
export interface SettingDef {
    key: string;
    label: string;
    options: { value: string; label: string }[];
}
export interface Scenario {
    id: string;
    settings: SettingDef[];
    build(s: Settings): Built;
}

const st = (id: string, lane: Lane, label: string, op: Op, when?: Cond): Step => ({ id, lane, label, op, when });

export const ISO_DEF: SettingDef = {
    key: "iso",
    label: "Isolation level",
    options: [
        { value: "RU", label: "READ UNCOMMITTED" },
        { value: "RC", label: "READ COMMITTED" },
        { value: "RR", label: "REPEATABLE READ" },
        { value: "SER", label: "SERIALIZABLE" },
    ],
};
export const DB_DEF: SettingDef = {
    key: "db",
    label: "Database",
    options: [
        { value: "mysql", label: "MySQL 8 (InnoDB)" },
        { value: "postgres", label: "PostgreSQL" },
    ],
};
const opt = (key: string, label: string, options: [string, string][]): SettingDef => ({ key, label, options: options.map(([value, label]) => ({ value, label })) });
const VERSION_DEF = opt("versioned", "@Version on Account", [
    ["off", "off (no @Version)"],
    ["on", "on (@Version long version)"],
]);

const BANK: Record<string, Row[]> = {
    account: [
        { id: 1, owner: "alice", balance: 100, version: 0 },
        { id: 2, owner: "bob", balance: 50, version: 0 },
    ],
};
const cfgOf = (s: Settings, jpa: boolean, extra: Partial<Config> = {}): Config => ({ db: (s.db as Config["db"]) ?? "mysql", iso: (s.iso as Config["iso"]) ?? "RR", versioned: s.versioned === "on", jpa, ...extra });
const bank = (s: Settings, steps: Step[], jpa = false, extra: Partial<Config> = {}): Built => ({ cfg: cfgOf(s, jpa, extra), data: BANK, tables: ["account"], lanes: ["A", "B"], steps });

// ---------------------------------------------------------------- world 1: transactions
const transfer: Scenario = {
    id: "transfer",
    settings: [
        opt("tx", "Transaction", [
            ["auto", "autocommit (no BEGIN)"],
            ["tx", "BEGIN ... COMMIT"],
        ]),
    ],
    build(s) {
        const auto = s.tx !== "tx";
        return bank(s, [
            st("A1", "A", "BEGIN", auto ? { k: "nop", note: "autocommit: there is no BEGIN" } : { k: "begin" }),
            st("A2", "A", "debit alice: UPDATE account SET balance = balance - 30 WHERE id = 1", { k: "upd", t: "account", id: 1, col: "balance", to: { inc: -30 } }),
            st("A3", "A", "💥 the app crashes (RuntimeException)", { k: "crash", exc: { cls: "java.lang.RuntimeException", checked: false, msg: "bank service is down" } }),
            st("A4", "A", "credit bob: UPDATE account SET balance = balance + 30 WHERE id = 2", { k: "upd", t: "account", id: 2, col: "balance", to: { inc: 30 } }),
            st("A5", "A", "COMMIT", auto ? { k: "nop", note: "autocommit: there is no COMMIT" } : { k: "commit" }),
        ]);
    },
};

const rollback: Scenario = {
    id: "rollback",
    settings: [
        opt("end", "How the transaction ends", [
            ["commit", "COMMIT"],
            ["rollback", "ROLLBACK"],
        ]),
    ],
    build(s) {
        return bank(s, [
            st("A1", "A", "BEGIN", { k: "begin" }),
            st("A2", "A", "UPDATE account SET balance = 80 WHERE id = 1", { k: "upd", t: "account", id: 1, col: "balance", to: 80 }),
            st("A3", "A", "SELECT balance FROM account WHERE id = 1  (my own change)", { k: "sel", t: "account", id: 1, col: "balance", into: "mine" }),
            st("A4", "A", s.end === "rollback" ? "ROLLBACK" : "COMMIT", { k: s.end === "rollback" ? "rollback" : "commit" }),
        ]);
    },
};

const rowlock: Scenario = {
    id: "rowlock",
    settings: [],
    build(s) {
        return bank(s, [
            st("A1", "A", "BEGIN", { k: "begin" }),
            st("A2", "A", "UPDATE account SET balance = balance + 10 WHERE id = 1", { k: "upd", t: "account", id: 1, col: "balance", to: { inc: 10 } }),
            st("A3", "A", "COMMIT", { k: "commit" }),
            st("B1", "B", "BEGIN", { k: "begin" }),
            st("B2", "B", "UPDATE account SET balance = balance + 20 WHERE id = 1", { k: "upd", t: "account", id: 1, col: "balance", to: { inc: 20 } }),
            st("B3", "B", "COMMIT", { k: "commit" }),
        ]);
    },
};

// ---------------------------------------------------------------- world 2: anomalies
const dirty: Scenario = {
    id: "dirty",
    settings: [DB_DEF, ISO_DEF],
    build(s) {
        return bank(s, [
            st("A1", "A", "BEGIN", { k: "begin" }),
            st("A2", "A", "UPDATE account SET balance = 200 WHERE id = 1", { k: "upd", t: "account", id: 1, col: "balance", to: 200 }),
            st("A3", "A", "ROLLBACK (changed my mind)", { k: "rollback" }),
            st("B1", "B", "BEGIN", { k: "begin" }),
            st("B2", "B", "SELECT balance FROM account WHERE id = 1", { k: "sel", t: "account", id: 1, col: "balance", into: "seen" }),
            st("B3", "B", "COMMIT", { k: "commit" }),
        ]);
    },
};

const nonrep: Scenario = {
    id: "nonrep",
    settings: [DB_DEF, ISO_DEF],
    build(s) {
        return bank(s, [
            st("A1", "A", "BEGIN", { k: "begin" }),
            st("A2", "A", "UPDATE account SET balance = 70 WHERE id = 1", { k: "upd", t: "account", id: 1, col: "balance", to: 70 }),
            st("A3", "A", "COMMIT", { k: "commit" }),
            st("B1", "B", "BEGIN", { k: "begin" }),
            st("B2", "B", "SELECT balance ... (first read)", { k: "sel", t: "account", id: 1, col: "balance", into: "x1" }),
            st("B3", "B", "SELECT balance ... (second read)", { k: "sel", t: "account", id: 1, col: "balance", into: "x2" }),
            st("B4", "B", "COMMIT", { k: "commit" }),
        ]);
    },
};

const phantom: Scenario = {
    id: "phantom",
    settings: [DB_DEF, ISO_DEF],
    build(s) {
        return bank(s, [
            st("A1", "A", "BEGIN", { k: "begin" }),
            st("A2", "A", "INSERT INTO account (id, owner, balance) VALUES (3, 'carol', 20)", { k: "ins", t: "account", row: { id: 3, owner: "carol", balance: 20, version: 0 } }),
            st("A3", "A", "COMMIT", { k: "commit" }),
            st("B1", "B", "BEGIN", { k: "begin" }),
            st("B2", "B", "SELECT COUNT(*) FROM account  (first count)", { k: "count", t: "account", into: "c1" }),
            st("B3", "B", "SELECT COUNT(*) FROM account  (second count)", { k: "count", t: "account", into: "c2" }),
            st("B4", "B", "COMMIT", { k: "commit" }),
        ]);
    },
};

const lostSql: Scenario = {
    id: "lostSql",
    settings: [
        DB_DEF,
        ISO_DEF,
        opt("read", "How each side reads the balance", [
            ["plain", "plain SELECT"],
            ["update", "SELECT ... FOR UPDATE"],
            ["share", "SELECT ... FOR SHARE"],
        ]),
        opt("write", "How each side writes it", [
            ["literal", "SET balance = ? (the number my code computed)"],
            ["inc", "SET balance = balance + ?"],
        ]),
    ],
    build(s) {
        const lane = (l: Lane, n: number): Step[] => [
            st(`${l}1`, l, "BEGIN", { k: "begin" }),
            st(`${l}2`, l, s.read === "update" ? "SELECT balance ... FOR UPDATE" : s.read === "share" ? "SELECT balance ... FOR SHARE" : "SELECT balance FROM account WHERE id = 1", s.read === "plain" ? { k: "sel", t: "account", id: 1, col: "balance", into: "bal" } : { k: "selLock", t: "account", id: 1, col: "balance", into: "bal", mode: s.read === "update" ? "update" : "share" }),
            st(`${l}3`, l, s.write === "inc" ? `UPDATE ... SET balance = balance + ${n}` : `UPDATE ... SET balance = <balance I read> + ${n}`, s.write === "inc" ? { k: "upd", t: "account", id: 1, col: "balance", to: { inc: n } } : { k: "upd", t: "account", id: 1, col: "balance", to: { v: "bal", add: n } }),
            st(`${l}4`, l, "COMMIT", { k: "commit" }),
        ];
        return bank(s, [...lane("A", 10), ...lane("B", 20)]);
    },
};

const DOCS: Record<string, Row[]> = {
    doctor: [
        { id: 1, name: "alice", on_call: 1 },
        { id: 2, name: "bob", on_call: 1 },
    ],
};
const writeSkew: Scenario = {
    id: "writeSkew",
    settings: [DB_DEF, ISO_DEF],
    build(s) {
        const lane = (l: Lane, id: number, who: string): Step[] => [
            st(`${l}1`, l, "BEGIN", { k: "begin" }),
            st(`${l}2`, l, "SELECT COUNT(*) FROM doctor WHERE on_call = 1", { k: "count", t: "doctor", where: ["on_call", 1], into: "n" }),
            st(`${l}3`, l, `if (n >= 2) UPDATE doctor SET on_call = 0 WHERE id = ${id}  (${who} goes off call)`, { k: "upd", t: "doctor", id, col: "on_call", to: 0 }, { v: "n", gte: 2 }),
            st(`${l}4`, l, "COMMIT", { k: "commit" }),
        ];
        return { cfg: cfgOf(s, false), data: DOCS, tables: ["doctor"], lanes: ["A", "B"], steps: [...lane("A", 1, "alice"), ...lane("B", 2, "bob")] };
    },
};

// ---------------------------------------------------------------- world 3: optimistic locking
const jpaLanes = (s: Settings, steps: Step[], extra: Partial<Config> = {}) => bank(s, steps, true, extra);
const lostJpa: Scenario = {
    id: "lostJpa",
    settings: [
        VERSION_DEF,
        opt("retry", "When the transaction fails with OptimisticLockException", [
            ["0", "do nothing (the error reaches the user)"],
            ["1", "retry the transaction once"],
        ]),
    ],
    build(s) {
        const lane = (l: Lane, n: number): Step[] => [
            st(`${l}1`, l, "begin transaction (new EntityManager)", { k: "begin" }),
            st(`${l}2`, l, "Account a = em.find(Account.class, 1)", { k: "find", e: "Account", id: 1, col: "balance", into: "ba" }),
            st(`${l}3`, l, `a.setBalance(a.getBalance() + ${n})`, { k: "set", e: "Account", id: 1, f: "balance", to: { v: "ba", add: n } }),
            st(`${l}4`, l, "commit (flush + COMMIT)", { k: "commit" }),
        ];
        return jpaLanes(s, [...lane("A", 10), ...lane("B", 20)], { retries: { B: Number(s.retry ?? 0) } });
    },
};

const forceInc: Scenario = {
    id: "forceInc",
    settings: [
        opt("lock", "Lock mode for the root (Account)", [
            ["NONE", "no lock mode"],
            ["OPTIMISTIC", "OPTIMISTIC"],
            ["OPTIMISTIC_FORCE_INCREMENT", "OPTIMISTIC_FORCE_INCREMENT"],
        ]),
    ],
    build(s) {
        const lane = (l: Lane, pid: number, item: string): Step[] => [
            st(`${l}1`, l, "begin transaction", { k: "begin" }),
            st(`${l}2`, l, `Account root = em.find(Account.class, 1, ${s.lock === "NONE" ? "" : `LockModeType.${s.lock}`})`.replace(", )", ")"), { k: "find", e: "Account", id: 1, col: "balance", into: "r", lock: s.lock as LockMode }),
            st(`${l}3`, l, `em.persist(new Purchase(${pid}, "${item}"))   (a child of the root)`, { k: "persist", e: "Purchase", row: { id: pid, item, status: "NEW" } }),
            st(`${l}4`, l, "commit", { k: "commit" }),
        ];
        return { cfg: cfgOf({ ...s, versioned: "on" }, true), data: { ...BANK, purchase: [] }, tables: ["account", "purchase"], lanes: ["A", "B"], steps: [...lane("A", 10, "book"), ...lane("B", 11, "pen")] };
    },
};

const detachedMerge: Scenario = {
    id: "detachedMerge",
    settings: [VERSION_DEF],
    build(s) {
        return jpaLanes(s, [
            st("A1", "A", "user opens the edit form: begin", { k: "begin" }),
            st("A2", "A", "Account form = em.find(Account.class, 1)", { k: "find", e: "Account", id: 1, col: "balance", into: "shown" }),
            st("A3", "A", "commit (the entity is now DETACHED)", { k: "commit" }),
            st("A4", "A", "user types 500: form.setBalance(500)", { k: "set", e: "Account", id: 1, f: "balance", to: 500, det: true }),
            st("A5", "A", "user presses Save: begin", { k: "begin" }),
            st("A6", "A", "em.merge(form)", { k: "merge", e: "Account", id: 1 }),
            st("A7", "A", "commit", { k: "commit" }),
            st("B1", "B", "support agent: begin", { k: "begin" }),
            st("B2", "B", "Account a = em.find(Account.class, 1)", { k: "find", e: "Account", id: 1, col: "balance", into: "ba" }),
            st("B3", "B", "a.setBalance(70)", { k: "set", e: "Account", id: 1, f: "balance", to: 70 }),
            st("B4", "B", "commit", { k: "commit" }),
        ]);
    },
};

// ---------------------------------------------------------------- world 4: pessimistic locking
const pess: Scenario = {
    id: "pess",
    settings: [
        opt("lock", "LockModeType for em.find", [
            ["NONE", "NONE"],
            ["PESSIMISTIC_READ", "PESSIMISTIC_READ (FOR SHARE)"],
            ["PESSIMISTIC_WRITE", "PESSIMISTIC_WRITE (FOR UPDATE)"],
        ]),
    ],
    build(s) {
        const lane = (l: Lane, n: number): Step[] => [
            st(`${l}1`, l, "begin transaction", { k: "begin" }),
            st(`${l}2`, l, `em.find(Account.class, 1${s.lock === "NONE" ? "" : `, LockModeType.${s.lock}`})`, { k: "find", e: "Account", id: 1, col: "balance", into: "ba", lock: s.lock as LockMode }),
            st(`${l}3`, l, `a.setBalance(a.getBalance() + ${n})`, { k: "set", e: "Account", id: 1, f: "balance", to: { v: "ba", add: n } }),
            st(`${l}4`, l, "commit", { k: "commit" }),
        ];
        return jpaLanes({ ...s, db: "mysql", iso: "RR", versioned: "off" }, [...lane("A", 10), ...lane("B", 20)]);
    },
};

const nowait: Scenario = {
    id: "nowait",
    settings: [
        opt("timeout", "Lock timeout hint for B", [
            ["wait", "none (wait for the lock)"],
            ["nowait", "jakarta.persistence.lock.timeout = 0 (NOWAIT)"],
            ["skip", "jakarta.persistence.lock.timeout = -2 (SKIP LOCKED)"],
        ]),
    ],
    build(s) {
        const hint = s.timeout === "nowait" ? ", Map.of(\"jakarta.persistence.lock.timeout\", 0)" : s.timeout === "skip" ? ", Map.of(\"jakarta.persistence.lock.timeout\", -2)" : "";
        const lane = (l: Lane, n: number, withHint: boolean): Step[] => [
            st(`${l}1`, l, "begin transaction", { k: "begin" }),
            st(`${l}2`, l, `em.find(Account.class, 1, PESSIMISTIC_WRITE${withHint ? hint : ""})`, { k: "find", e: "Account", id: 1, col: "balance", into: "ba", lock: "PESSIMISTIC_WRITE", timeout: withHint ? (s.timeout as Timeout) : "wait" }),
            st(`${l}3`, l, `a.setBalance(a.getBalance() + ${n})`, { k: "set", e: "Account", id: 1, f: "balance", to: { v: "ba", add: n } }),
            st(`${l}4`, l, "commit", { k: "commit" }),
        ];
        return jpaLanes({ ...s, db: "mysql", iso: "RR", versioned: "off" }, [...lane("A", 10, false), ...lane("B", 20, true)]);
    },
};

const deadlock: Scenario = {
    id: "deadlock",
    settings: [DB_DEF],
    build(s) {
        const lock = (l: Lane, n: string, id: number): Step => st(`${l}${n}`, l, `SELECT ... WHERE id = ${id} FOR UPDATE`, { k: "selLock", t: "account", id, col: "balance", into: `r${id}`, mode: "update" });
        return bank({ ...s, iso: "RR" }, [
            st("A1", "A", "BEGIN", { k: "begin" }),
            lock("A", "2", 1),
            lock("A", "3", 2),
            st("A4", "A", "COMMIT", { k: "commit" }),
            st("B1", "B", "BEGIN", { k: "begin" }),
            lock("B", "2", 2),
            lock("B", "3", 1),
            st("B4", "B", "COMMIT", { k: "commit" }),
        ]);
    },
};

// ---------------------------------------------------------------- world 5: persistence context
const cache: Scenario = {
    id: "cache",
    settings: [
        opt("second", "The second lookup is", [
            ["find", "em.find(Account.class, 1)"],
            ["jpql", "createQuery(\"select a from Account a where a.id = :id\")"],
        ]),
    ],
    build(s) {
        return jpaLanes({ ...s, versioned: "off" }, [
            st("A1", "A", "begin transaction", { k: "begin" }),
            st("A2", "A", "first lookup: em.find(Account.class, 1)", { k: "find", e: "Account", id: 1, col: "balance", into: "x" }),
            st("A3", "A", "em.clear()", { k: "clear" }),
            st("A4", "A", s.second === "jpql" ? "second lookup: JPQL select ... where a.id = 1" : "second lookup: em.find(Account.class, 1)", s.second === "jpql" ? { k: "jpql", e: "Account", where: ["id", 1], into: "n" } : { k: "find", e: "Account", id: 1, col: "balance", into: "y" }),
            st("A5", "A", "commit", { k: "commit" }),
        ]);
    },
};

const dirtyCheck: Scenario = {
    id: "dirtyCheck",
    settings: [],
    build(s) {
        return jpaLanes({ ...s, versioned: "off" }, [
            st("A1", "A", "begin transaction", { k: "begin" }),
            st("A2", "A", "Account a = em.find(Account.class, 1)", { k: "find", e: "Account", id: 1, col: "balance", into: "ba" }),
            st("A3", "A", "em.detach(a)", { k: "detach", e: "Account", id: 1 }),
            st("A4", "A", "a.setBalance(a.getBalance() + 10)   (no save() call)", { k: "set", e: "Account", id: 1, f: "balance", to: { v: "ba", add: 10 } }),
            st("A5", "A", "commit", { k: "commit" }),
        ]);
    },
};

const autoFlush: Scenario = {
    id: "autoFlush",
    settings: [
        opt("flush", "FlushModeType", [
            ["COMMIT", "COMMIT (flush only at commit)"],
            ["AUTO", "AUTO (the default)"],
        ]),
    ],
    build(s) {
        return jpaLanes({ ...s, versioned: "off" }, [
            st("A1", "A", "begin transaction", { k: "begin" }),
            st("A2", "A", "Account a = em.find(Account.class, 1)", { k: "find", e: "Account", id: 1, col: "balance", into: "ba" }),
            st("A3", "A", "a.setBalance(a.getBalance() + 10)", { k: "set", e: "Account", id: 1, f: "balance", to: { v: "ba", add: 10 } }),
            st("A4", "A", "query: select a from Account a where a.balance = 110", { k: "jpql", e: "Account", where: ["balance", 110], into: "found" }),
            st("A5", "A", "commit", { k: "commit" }),
        ], { flushMode: s.flush === "AUTO" ? "AUTO" : "COMMIT" });
    },
};

const mergePersist: Scenario = {
    id: "mergePersist",
    settings: [
        opt("save", "Save the edited object with", [
            ["persist", "em.persist(form)"],
            ["merge", "em.merge(form)"],
        ]),
    ],
    build(s) {
        return jpaLanes({ ...s, versioned: "off" }, [
            st("A1", "A", "begin transaction", { k: "begin" }),
            st("A2", "A", "Account form = em.find(Account.class, 1)", { k: "find", e: "Account", id: 1, col: "balance", into: "shown" }),
            st("A3", "A", "commit (form is now detached)", { k: "commit" }),
            st("A4", "A", "begin transaction (the Save button)", { k: "begin" }),
            st("A5", "A", s.save === "merge" ? "em.merge(form)" : "em.persist(form)", s.save === "merge" ? { k: "merge", e: "Account", id: 1 } : { k: "persist", e: "Account", row: { id: 1, owner: "alice", balance: 500 } }),
            st("A6", "A", "user typed 500: form.setBalance(500)", { k: "set", e: "Account", id: 1, f: "balance", to: 500, det: true }),
            st("A7", "A", "commit", { k: "commit" }),
        ]);
    },
};

const bulkStale: Scenario = {
    id: "bulkStale",
    settings: [],
    build(s) {
        return jpaLanes({ ...s, versioned: "off" }, [
            st("A1", "A", "begin transaction", { k: "begin" }),
            st("A2", "A", "Account a = em.find(Account.class, 1)", { k: "find", e: "Account", id: 1, col: "balance", into: "x1" }),
            st("A3", "A", "JPQL: update Account a set a.balance = a.balance * 2", { k: "bulk", e: "Account", col: "balance", mul: 2 }),
            st("A4", "A", "em.find(Account.class, 1) again", { k: "find", e: "Account", id: 1, col: "balance", into: "x2" }),
            st("A5", "A", "em.clear()", { k: "clear" }),
            st("A6", "A", "commit", { k: "commit" }),
        ]);
    },
};

const readOnly: Scenario = {
    id: "readOnly",
    settings: [
        opt("ro", "@Transactional", [
            ["on", "readOnly = true"],
            ["off", "readOnly = false (the default)"],
        ]),
    ],
    build(s) {
        return {
            cfg: cfgOf({ ...s, versioned: "off" }, true),
            data: BANK,
            tables: ["account"],
            lanes: ["A"],
            steps: [
                st("A1", "A", "enter raiseBalance()  @Transactional", { k: "svcEnter", name: "raiseBalance", tx: { prop: "REQUIRED", readOnly: s.ro === "on" } }),
                st("A2", "A", "Account a = repo.findById(1)", { k: "svcDo", op: { k: "find", e: "Account", id: 1, col: "balance", into: "ba" } }),
                st("A3", "A", "a.setBalance(a.getBalance() + 10)   (no save())", { k: "svcDo", op: { k: "set", e: "Account", id: 1, f: "balance", to: { v: "ba", add: 10 } } }),
                st("A4", "A", "leave raiseBalance()", { k: "svcExit" }),
            ],
        };
    },
};

// ---------------------------------------------------------------- world 6: Spring @Transactional
const SPRING_DATA: Record<string, Row[]> = { purchase: [], audit_log: [], account: BANK.account };
const springBuilt = (s: Settings, steps: Step[]): Built => ({ cfg: cfgOf({ ...s, db: "mysql", iso: "RR", versioned: "off" }, true), data: SPRING_DATA, tables: ["purchase", "audit_log"], lanes: ["A"], steps });
const purchase = (id: number, status = "NEW"): Op => ({ k: "ins", t: "purchase", row: { id, item: "book", status } });

const rollbackFor: Scenario = {
    id: "rollbackFor",
    settings: [
        opt("rf", "@Transactional", [
            ["none", "default rollback rules"],
            ["exception", "rollbackFor = Exception.class"],
        ]),
    ],
    build(s) {
        return springBuilt(s, [
            st("A1", "A", "enter importFile()  @Transactional", { k: "svcEnter", name: "importFile", tx: { prop: "REQUIRED", rollbackFor: s.rf === "exception" } }),
            st("A2", "A", "repo.save(new Purchase(1, \"book\"))", { k: "svcDo", op: purchase(1) }),
            st("A3", "A", "throw new IOException(\"file is broken\")   (checked)", { k: "svcThrow", exc: { cls: "java.io.IOException", checked: true, msg: "file is broken" } }),
            st("A4", "A", "leave importFile()", { k: "svcExit" }),
        ]);
    },
};

const selfCall: Scenario = {
    id: "selfCall",
    settings: [
        opt("via", "importAll() calls saveBoth() by", [
            ["this", "this.saveBoth()  (same class)"],
            ["bean", "another bean: importer.saveBoth()  (through the proxy)"],
        ]),
    ],
    build(s) {
        return springBuilt(s, [
            st("A1", "A", "enter importAll()   (no annotation)", { k: "svcEnter", name: "importAll", tx: null }),
            st("A2", "A", `${s.via === "this" ? "this" : "importer"}.saveBoth()   @Transactional: save 1, save 2, then fail`, {
                k: "svcCall",
                name: "saveBoth",
                via: s.via === "this" ? "self" : "proxy",
                tx: { prop: "REQUIRED" },
                body: [purchase(1), purchase(2)],
                throws: { cls: "java.lang.IllegalStateException", checked: false, msg: "second row is invalid" },
            }),
            st("A3", "A", "leave importAll()", { k: "svcExit" }),
        ]);
    },
};

const PROP_DEF = (label: string): SettingDef =>
    opt("prop", label, [
        ["REQUIRED", "REQUIRED (the default)"],
        ["REQUIRES_NEW", "REQUIRES_NEW"],
        ["NESTED", "NESTED"],
    ]);
const audit: Scenario = {
    id: "audit",
    settings: [PROP_DEF("audit.log() uses propagation")],
    build(s) {
        return springBuilt(s, [
            st("A1", "A", "enter placeOrder()  @Transactional", { k: "svcEnter", name: "placeOrder", tx: { prop: "REQUIRED" } }),
            st("A2", "A", "orders.save(new Purchase(1, \"book\"))", { k: "svcDo", op: purchase(1) }),
            st("A3", "A", "audit.log(\"order attempted\")", { k: "svcCall", name: "log", via: "proxy", tx: { prop: s.prop as Prop }, body: [{ k: "ins", t: "audit_log", row: { id: 1, message: "order attempted" } }] }),
            st("A4", "A", "throw new IllegalStateException(\"payment failed\")", { k: "svcThrow", exc: { cls: "java.lang.IllegalStateException", checked: false, msg: "payment failed" } }),
            st("A5", "A", "leave placeOrder()", { k: "svcExit" }),
        ]);
    },
};

const loyalty: Scenario = {
    id: "loyalty",
    settings: [PROP_DEF("loyalty.addPoints() uses propagation")],
    build(s) {
        return springBuilt(s, [
            st("A1", "A", "enter placeOrder()  @Transactional", { k: "svcEnter", name: "placeOrder", tx: { prop: "REQUIRED" } }),
            st("A2", "A", "orders.save(new Purchase(1, \"book\"))", { k: "svcDo", op: purchase(1) }),
            st("A3", "A", "try { loyalty.addPoints() } catch (RuntimeException e) { log }", {
                k: "svcCall",
                name: "addPoints",
                via: "proxy",
                tx: { prop: s.prop as Prop },
                body: [{ k: "ins", t: "audit_log", row: { id: 1, message: "points added" } }],
                throws: { cls: "java.lang.IllegalStateException", checked: false, msg: "points service is full" },
                catches: true,
            }),
            st("A4", "A", "leave placeOrder()", { k: "svcExit" }),
        ]);
    },
};

const mandatory: Scenario = {
    id: "mandatory",
    settings: [
        opt("outer", "importAll() is", [
            ["none", "not annotated"],
            ["tx", "@Transactional"],
        ]),
    ],
    build(s) {
        return springBuilt(s, [
            st("A1", "A", `enter importAll()   ${s.outer === "tx" ? "@Transactional" : "(no annotation)"}`, { k: "svcEnter", name: "importAll", tx: s.outer === "tx" ? { prop: "REQUIRED" } : null }),
            st("A2", "A", "writer.writeLine()   @Transactional(propagation = MANDATORY)", { k: "svcCall", name: "writeLine", via: "proxy", tx: { prop: "MANDATORY" }, body: [purchase(1)] }),
            st("A3", "A", "leave importAll()", { k: "svcExit" }),
        ]);
    },
};

// ---------------------------------------------------------------- world 7: fetching
const LIB: Record<string, Row[]> = {
    author: [1, 2, 3, 4].map((id) => ({ id, name: ["Ann", "Ben", "Cy", "Di"][id - 1] })),
    book: [1, 2, 3, 4, 5, 6, 7, 8].map((id) => ({ id, author_id: Math.ceil(id / 2), title: `Book ${id}` })),
};
const FETCH_DEF = opt("fetch", "How the authors are loaded", [
    ["lazy", "lazy (the default for @OneToMany)"],
    ["join", "JOIN FETCH in JPQL"],
    ["graph", "@EntityGraph(attributePaths = \"books\")"],
    ["batch", "lazy + @BatchSize"],
]);
const BATCH_DEF = opt("batch", "@BatchSize(size = ...)", [
    ["1", "1 (no batching)"],
    ["2", "2"],
    ["4", "4"],
    ["8", "8"],
]);
const fetchLane = (s: Settings, page?: number): Step[] => [
    st("A1", "A", "begin transaction (@Transactional)", { k: "begin" }),
    st("A2", "A", `${page ? `page of ${page} authors: ` : ""}authors = repo.findAll(${s.fetch === "join" ? "JOIN FETCH a.books" : s.fetch === "graph" ? "@EntityGraph books" : ""})`, { k: "listAuthors", fetch: (s.fetch ?? "lazy") as Fetch, page }),
    st("A3", "A", "for (Author a : authors) a.getBooks().size()", { k: "touchBooks", fetch: (s.fetch ?? "lazy") as Fetch, batch: s.fetch === "batch" ? Number(s.batch ?? 1) : undefined }),
    st("A4", "A", "commit (the EntityManager is closed)", { k: "commit" }),
];
const fetching = (page?: number): Scenario => ({
    id: page ? "fetchPage" : "fetch",
    settings: page ? [FETCH_DEF, BATCH_DEF] : [FETCH_DEF, BATCH_DEF],
    build(s) {
        return { cfg: cfgOf({ ...s, versioned: "off", db: "mysql", iso: "RR" }, true), data: LIB, tables: ["author", "book"], lanes: ["A"], steps: fetchLane(s, page) };
    },
});

const onlyUsedLanes = (sc: Scenario): Scenario => ({
    ...sc,
    build(s) {
        const b = sc.build(s);
        return { ...b, lanes: (["A", "B", "C"] as Lane[]).filter((l) => b.steps.some((x) => x.lane === l)) };
    },
});

export const SCENARIOS: Record<string, Scenario> = Object.fromEntries(
    [transfer, rollback, rowlock, dirty, nonrep, phantom, lostSql, writeSkew, lostJpa, forceInc, detachedMerge, pess, nowait, deadlock, cache, dirtyCheck, autoFlush, mergePersist, bulkStale, readOnly, rollbackFor, selfCall, audit, loyalty, mandatory, fetching(), fetching(2)].map((s) => [s.id, onlyUsedLanes(s)]).map(([id, s]) => [id, s]),
);

export const defaultSettings = (sc: Scenario): Settings => Object.fromEntries(sc.settings.map((d) => [d.key, d.options[0].value]));
