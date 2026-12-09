// Exposed Quest: SQLite for the tests, with Node's built-in node:sqlite. (The browser uses the same SQLite, compiled to
// WebAssembly: see db-browser.ts.)
import type { Db, Table } from "./model";

type Stmt = { columns: () => { name: string }[]; setReturnArrays: (on: boolean) => void; all: () => unknown[][] };
type Raw = { exec: (sql: string) => void; prepare: (sql: string) => Stmt; close: () => void };
type SqliteModule = { DatabaseSync: new (path: string) => Raw };
const sqlite = (globalThis as unknown as { process: { getBuiltinModule: (name: string) => unknown } }).process.getBuiltinModule("node:sqlite") as SqliteModule;

export type NodeDb = Db & { close: () => void };

/** A fresh in-memory database, with foreign keys on, seeded with `seed` */
export function nodeDb(seed = ""): NodeDb {
    const raw = new sqlite.DatabaseSync(":memory:");
    raw.exec("PRAGMA foreign_keys = ON");
    if (seed) raw.exec(seed);
    return {
        exec: (sql) => raw.exec(sql),
        query: (sql): Table => {
            const st = raw.prepare(sql);
            const columns = st.columns().map((c) => c.name);
            st.setReturnArrays(true);
            return { columns, rows: st.all() as Table["rows"] };
        },
        close: () => raw.close(),
    };
}
