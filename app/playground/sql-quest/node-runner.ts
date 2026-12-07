// Runs SQL with Node's built-in SQLite, for the tests. (The browser uses the same SQLite, compiled to WebAssembly.)
import { splitStatements, type Runner, type ScriptOut, type Table } from "./check";
import { SEEDS } from "./data";

type Stmt = { columns: () => { name: string }[]; setReturnArrays: (on: boolean) => void; all: () => unknown[][]; run: () => unknown };
type Db = { exec: (sql: string) => void; prepare: (sql: string) => Stmt; close: () => void };
type SqliteModule = { DatabaseSync: new (path: string) => Db };
const sqlite = (globalThis as unknown as { process: { getBuiltinModule: (name: string) => unknown } }).process.getBuiltinModule("node:sqlite") as SqliteModule;

export const nodeRunner: Runner = async (dataset, setup, scripts) => {
    const db = new sqlite.DatabaseSync(":memory:");
    db.exec(SEEDS[dataset]);
    if (setup) db.exec(setup);
    const outs: ScriptOut[] = [];
    for (const script of scripts) {
        const out: ScriptOut = { tables: [] };
        const t0 = performance.now();
        try {
            for (const s of splitStatements(script)) {
                const st = db.prepare(s);
                const cols = st.columns().map((c) => c.name);
                if (cols.length) {
                    st.setReturnArrays(true);
                    out.tables.push({ columns: cols, rows: st.all() as Table["rows"] });
                } else st.run();
            }
        } catch (e) {
            out.error = (e as Error).message;
        }
        out.ms = performance.now() - t0;
        outs.push(out);
    }
    db.close();
    return outs;
};
