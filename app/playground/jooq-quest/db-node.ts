// jOOQ Quest: SQLite for the tests, with Node's built-in node:sqlite. The browser uses the same SQLite compiled to
// WebAssembly (db-browser.ts). Both run the SQL with real bind values.
import type { Cell, JDb, MakeDb, Table } from "./db";

type Stmt = { columns: () => { name: string }[]; setReturnArrays: (on: boolean) => void; all: (...p: Cell[]) => unknown[][]; run: (...p: Cell[]) => { changes: number | bigint } };
type Raw = { exec: (sql: string) => void; prepare: (sql: string) => Stmt; close: () => void };
type SqliteModule = { DatabaseSync: new (path: string) => Raw };
const sqlite = (globalThis as unknown as { process: { getBuiltinModule: (name: string) => unknown } }).process.getBuiltinModule("node:sqlite") as SqliteModule;

/** A fresh in-memory database with foreign keys on, seeded with `seed` */
export const nodeDb: MakeDb = (seed = ""): JDb => {
    const raw = new sqlite.DatabaseSync(":memory:");
    raw.exec("PRAGMA foreign_keys = ON");
    if (seed) raw.exec(seed);
    return {
        exec: (script) => raw.exec(script),
        run: (sql, binds) => Number(raw.prepare(sql).run(...binds).changes),
        query: (sql, binds) => {
            const st = raw.prepare(sql);
            const columns = st.columns().map((c) => c.name);
            st.setReturnArrays(true);
            return { columns, rows: st.all(...binds) as Table["rows"] };
        },
        close: () => raw.close(),
    };
};
