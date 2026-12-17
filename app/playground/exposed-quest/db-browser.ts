// Exposed Quest: SQLite in the browser. It is the same engine as in SQL Quest (sql.js, SQLite compiled to WebAssembly),
// loaded once from a CDN. Each check builds a fresh in-memory database, so every Run starts from the same data.

import type { MakeDb } from "./check";
import type { Table } from "./model";

const VERSION = "1.17.0";
const CDN = `https://cdn.jsdelivr.net/npm/sql.js@${VERSION}/dist/`;

type SqlJsStatement = { getColumnNames: () => string[]; step: () => boolean; get: () => unknown[]; free: () => void };
type SqlJsDatabase = { run: (sql: string) => void; prepare: (sql: string) => SqlJsStatement; close: () => void };
export type SqlJs = { Database: new () => SqlJsDatabase };
type InitSqlJs = (config: { locateFile: (file: string) => string }) => Promise<SqlJs>;

let loading: Promise<SqlJs> | null = null;

/** Load sql.js once. A failed load can be tried again. */
export function loadSqlJs(): Promise<SqlJs> {
    if (loading) return loading;
    const p = new Promise<SqlJs>((resolve, reject) => {
        const w = window as unknown as { initSqlJs?: InitSqlJs };
        const start = () => w.initSqlJs!({ locateFile: (f) => CDN + f }).then(resolve, reject);
        if (w.initSqlJs) return void start();
        const tag = document.createElement("script");
        tag.src = `${CDN}sql-wasm.js`;
        tag.async = true;
        tag.onload = start;
        tag.onerror = () => reject(new Error("SQLite could not load. It needs an internet connection the first time."));
        document.head.appendChild(tag);
    });
    loading = p;
    p.catch(() => {
        loading = null;
    });
    return p;
}

/** A database factory for checkMission: a new database for every call, with foreign keys on */
export function browserDb(SQL: SqlJs): MakeDb {
    return (seed) => {
        const db = new SQL.Database();
        db.run("PRAGMA foreign_keys = ON");
        if (seed) db.run(seed);
        return {
            exec: (sql) => db.run(sql),
            query: (sql): Table => {
                const st = db.prepare(sql);
                try {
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
