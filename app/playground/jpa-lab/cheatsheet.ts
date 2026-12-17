// Cheat sheet content. The isolation table is the same table the tests check against the engine.
export interface Cheat {
    id: string;
    title: string;
    intro?: string;
    header: string[];
    rows: string[][];
    notes?: string[];
    links: { label: string; url: string }[];
}

const yes = "possible";
const no = "prevented";
const err = "error, retry";

export const CHEATS: Cheat[] = [
    {
        id: "isolation",
        title: "Isolation levels and anomalies",
        intro: "What this simulator shows for the lost update (read in Java, write the sum back) and write skew (two transactions change different rows).",
        header: ["Database and level", "Dirty read", "Non-repeatable read", "Phantom (plain SELECT)", "Lost update", "Write skew"],
        rows: [
            ["MySQL READ UNCOMMITTED", yes, yes, yes, yes, yes],
            ["MySQL READ COMMITTED", no, yes, yes, yes, yes],
            ["MySQL REPEATABLE READ (default)", no, no, no, yes, yes],
            ["MySQL SERIALIZABLE", no, no, no, "deadlock (1213)", "deadlock (1213)"],
            ["PostgreSQL READ UNCOMMITTED (= READ COMMITTED)", no, yes, yes, yes, yes],
            ["PostgreSQL READ COMMITTED (default)", no, yes, yes, yes, yes],
            ["PostgreSQL REPEATABLE READ", no, no, no, "error 40001", yes],
            ["PostgreSQL SERIALIZABLE", no, no, no, "error 40001", err],
        ],
        notes: [
            "InnoDB: REPEATABLE READ takes one snapshot at the first plain SELECT. UPDATE, DELETE and locking reads (FOR UPDATE / FOR SHARE) work on the latest committed row and take locks.",
            "InnoDB SERIALIZABLE with autocommit off turns a plain SELECT into SELECT ... FOR SHARE.",
            "PostgreSQL has no dirty reads. REPEATABLE READ is snapshot isolation: a concurrent update gives 'could not serialize access due to concurrent update'.",
            "Simplified in this simulator: locks are per row. Next-key and gap locks are modelled in one coarse way only: in MySQL SERIALIZABLE a scan shares-locks every row and blocks inserts into the table (what happens when the filter column has no index). Locking reads in REPEATABLE READ do not take gap locks here.",
            "Simplified: PostgreSQL SERIALIZABLE (SSI) detects the classic write skew between two transactions (two read/write dependencies). Real SSI also finds longer cycles.",
            "Simplified: the MySQL deadlock victim is the transaction with the smaller weight (rows changed plus locks held); on a tie, the one that asked last. PostgreSQL: the transaction that waited longest aborts itself.",
        ],
        links: [
            { label: "MySQL: InnoDB transaction isolation levels", url: "https://dev.mysql.com/doc/refman/8.0/en/innodb-transaction-isolation-levels.html" },
            { label: "MySQL: consistent nonlocking reads", url: "https://dev.mysql.com/doc/refman/8.0/en/innodb-consistent-read.html" },
            { label: "PostgreSQL: transaction isolation", url: "https://www.postgresql.org/docs/current/transaction-iso.html" },
        ],
    },
    {
        id: "locks",
        title: "Lock modes and the SQL they produce",
        header: ["JPA call", "SQL on MySQL 8", "What it means"],
        rows: [
            ["LockModeType.NONE", "select ...", "No lock. A plain snapshot read."],
            ["OPTIMISTIC", "select version ... at commit", "At commit, check that the version is still the one you read. Does not change the row."],
            ["OPTIMISTIC_FORCE_INCREMENT", "update t set version=? where id=? and version=?", "Bump the version at commit, even if the entity did not change."],
            ["PESSIMISTIC_READ", "select ... for share", "Others can read and share-lock, nobody can write."],
            ["PESSIMISTIC_WRITE", "select ... for update", "Exclusive row lock until commit."],
            ["PESSIMISTIC_WRITE + lock.timeout = 0", "select ... for update nowait", "Fail at once (error 3572) if the row is locked."],
            ["PESSIMISTIC_WRITE + lock.timeout = -2", "select ... for update skip locked", "Skip locked rows. Good for job queues."],
        ],
        notes: [
            "Hint name: jakarta.persistence.lock.timeout. The MySQL dialect cannot set a timeout in milliseconds per statement. Without a hint the server setting innodb_lock_wait_timeout (50 s) applies, then error 1205.",
            "JPA spec: if the failure rolls back the transaction, the provider throws PessimisticLockException. If only the statement is rolled back, it throws LockTimeoutException.",
            "Errors: MySQL 1213 'Deadlock found when trying to get lock; try restarting transaction', 1205 'Lock wait timeout exceeded; try restarting transaction'.",
        ],
        links: [
            { label: "Jakarta Persistence 3.1: LockModeType", url: "https://jakarta.ee/specifications/persistence/3.1/apidocs/jakarta.persistence/jakarta/persistence/LockModeType.html" },
            { label: "MySQL: locking reads", url: "https://dev.mysql.com/doc/refman/8.0/en/innodb-locking-reads.html" },
            { label: "MySQL: deadlocks in InnoDB", url: "https://dev.mysql.com/doc/refman/8.0/en/innodb-deadlocks.html" },
        ],
    },
    {
        id: "version",
        title: "@Version rules",
        header: ["Rule", "Detail"],
        rows: [
            ["The check", "update t set ..., version=? where id=? and version=?  -> 0 rows means OptimisticLockException (cause StaleObjectStateException)."],
            ["Who bumps it", "Hibernate, at flush, for each dirty entity. You never set it by hand."],
            ["Bulk JPQL update", "Does not touch the version and ignores the persistence context."],
            ["Detached entities", "Keep the version in the form or DTO. merge() compares it with the database."],
            ["Spring Data", "The exception is translated to ObjectOptimisticLockingFailureException."],
            ["What to do", "Retry the whole transaction with a fresh read, or tell the user."],
            ["Children", "Use OPTIMISTIC_FORCE_INCREMENT on the root if a child change must conflict."],
        ],
        links: [{ label: "Hibernate ORM 6 user guide: locking", url: "https://docs.jboss.org/hibernate/orm/6.4/userguide/html_single/Hibernate_User_Guide.html#locking" }],
    },
    {
        id: "spring",
        title: "@Transactional rules",
        header: ["Topic", "Rule"],
        rows: [
            ["Rollback", "RuntimeException and Error roll back. Checked exceptions commit unless rollbackFor says otherwise."],
            ["REQUIRED (default)", "Join the current transaction, or start one. An exception in a joined method marks the whole transaction rollback-only."],
            ["REQUIRES_NEW", "Suspend the current transaction and start a separate one (second connection). Commits on its own."],
            ["NESTED", "A JDBC savepoint in the current transaction. A failure rolls back to the savepoint only."],
            ["MANDATORY", "Join the current transaction, or throw IllegalTransactionStateException."],
            ["Rollback-only", "Outer commit then throws UnexpectedRollbackException: Transaction silently rolled back because it has been marked as rollback-only."],
            ["Self-invocation", "this.method() does not go through the proxy, so the annotation is ignored."],
            ["readOnly = true", "Hibernate flush mode MANUAL: dirty entities are not flushed. Spring also marks the JDBC connection read-only."],
            ["Retry", "Retry outside the transaction boundary (for example @Retryable on the caller), so each try gets a new transaction."],
        ],
        links: [
            { label: "Spring Framework: rolling back a declarative transaction", url: "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html" },
            { label: "Spring Framework: using @Transactional", url: "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html" },
            { label: "Spring Framework: transaction propagation", url: "https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html" },
        ],
    },
    {
        id: "context",
        title: "Persistence context",
        header: ["Topic", "Rule"],
        rows: [
            ["First-level cache", "One instance per id in one EntityManager. find() checks it first. JPQL always runs SQL."],
            ["States", "new/transient -> persist -> managed -> detach/clear/close -> detached. remove -> removed."],
            ["Dirty checking", "At flush, Hibernate compares managed entities with their loaded state and sends UPDATE (all columns unless @DynamicUpdate)."],
            ["Flush order", "inserts, updates, collection changes, deletes."],
            ["Flush mode AUTO", "Flush before a JPQL query that touches the changed tables, and at commit."],
            ["persist / merge", "persist: new entities only. merge: copies detached state onto a managed instance and returns that instance."],
            ["Bulk update", "Goes straight to SQL, skips the persistence context. Clear or refresh afterwards."],
        ],
        links: [{ label: "Hibernate ORM 6 user guide: persistence context", url: "https://docs.jboss.org/hibernate/orm/6.4/userguide/html_single/Hibernate_User_Guide.html#pc" }],
    },
    {
        id: "fetch",
        title: "Fetching rules",
        header: ["Problem", "Fix", "Cost"],
        rows: [
            ["N+1 queries", "JOIN FETCH, @EntityGraph, or batch fetching", "1 query / 1 query / 1 + ceil(N / batch)"],
            ["LazyInitializationException", "Load what you need inside the transaction (fetch join, graph, DTO)", "Do not make everything EAGER"],
            ["Pagination with a collection fetch", "Page the parents without the join, then batch-fetch the children", "Otherwise: warning HHH90003004 (Hibernate 6) 'firstResult/maxResults specified with collection fetch; applying in memory'"],
            ["Two collections fetched at once", "Fetch one per query, or use batch fetching", "Cartesian product, or MultipleBagFetchException"],
            ["JOIN FETCH vs EntityGraph", "JOIN FETCH is an inner join. An entity graph uses a left join.", "Parents without children disappear with an inner join"],
        ],
        links: [{ label: "Hibernate ORM 6 user guide: fetching", url: "https://docs.jboss.org/hibernate/orm/6.4/userguide/html_single/Hibernate_User_Guide.html#fetching" }],
    },
];
