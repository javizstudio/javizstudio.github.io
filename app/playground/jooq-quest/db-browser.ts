// jOOQ Quest: SQLite in the browser. It is the same engine as in SQL Quest and Exposed Quest (sql.js, SQLite compiled to
// WebAssembly). The loader is shared with Exposed Quest. Each check builds a fresh in-memory database.

import { loadSqlJs, type SqlJs } from "../exposed-quest/db-browser";
import type { Cell, MakeDb, Table } from "./db";

export { loadSqlJs, type SqlJs };

type Stmt = { bind: (p: Cell[]) => boolean; getColumnNames: () => string[]; step: () => boolean; get: () => unknown[]; free: () => void };
type Raw = { run: (sql: string, p?: Cell[]) => void; prepare: (sql: string) => Stmt; getRowsModified: () => number; close: () => void };

export function browserDb(SQL: SqlJs): MakeDb {
    return (seed) => {
        const db = new SQL.Database() as unknown as Raw;
        db.run("PRAGMA foreign_keys = ON");
        if (seed) db.run(seed);
        return {
            exec: (script) => db.run(script),
            run: (sql, binds) => {
                db.run(sql, binds);
                return db.getRowsModified();
            },
            query: (sql, binds): Table => {
                const st = db.prepare(sql);
                try {
                    st.bind(binds);
                    const columns = st.getColumnNames();
                    const rows: Table["rows"] = [];
                    while (st.step()) rows.push(st.get() as Table["rows"][number]);
                    return { columns, rows };
                } finally {
                    st.free();
                }
            },
            close: () => db.close(),
        };
    };
}
