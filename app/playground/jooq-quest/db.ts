// jOOQ Quest: the tiny SQLite handle that the engine talks to, with real bind values (the ? markers jOOQ renders).
// The browser (sql.js, SQLite as WebAssembly) and the tests (node:sqlite) each provide one.

export type Cell = string | number | null;
export type Table = { columns: string[]; rows: Cell[][] };

export type JDb = {
    /** Run a script of statements without bind values (the seed) */
    exec: (script: string) => void;
    /** Run one statement with bind values. Returns the number of rows it changed. */
    run: (sql: string, binds: Cell[]) => number;
    /** Run one statement with bind values and read the rows it returns */
    query: (sql: string, binds: Cell[]) => Table;
    close?: () => void;
};

export type MakeDb = (seed: string) => JDb;
