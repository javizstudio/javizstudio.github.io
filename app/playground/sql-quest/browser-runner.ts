// Runs SQL in the browser: SQLite compiled to WebAssembly (sql.js), in a Web Worker so an endless query can be stopped.
// Each starting database (seed + setup) is built once and kept as a snapshot, so every check starts from fresh data.

import { splitStatements, type Runner, type ScriptOut } from "./check";
import { SEEDS, type Dataset } from "./data";

const VERSION = "1.17.0";
const CDN = `https://cdn.jsdelivr.net/npm/sql.js@${VERSION}/dist/`;
const TIMEOUT_MS = 8000;
const MAX_ROWS = 60000;

const WORKER = `
importScripts(${JSON.stringify(CDN + "sql-wasm.js")});
const ready = initSqlJs({ locateFile: (f) => ${JSON.stringify(CDN)} + f });
const snapshots = new Map();
let seeds = {};
function exec(db, statements, out) {
  for (const s of statements) {
    const st = db.prepare(s);
    try {
      const cols = st.getColumnNames();
      const rows = [];
      while (st.step()) if (cols.length && rows.length < ${MAX_ROWS}) rows.push(st.get());
      if (cols.length) out.tables.push({ columns: cols, rows });
    } finally { st.free(); }
  }
}
onmessage = async (e) => {
  const m = e.data;
  if (m.type === "seeds") { seeds = m.seeds; return; }
  try {
    const SQL = await ready;
    const key = m.dataset + "\\u0000" + m.setup.join(";");
    if (!snapshots.has(key)) {
      const db = new SQL.Database();
      db.exec(seeds[m.dataset]);
      for (const s of m.setup) db.exec(s);
      snapshots.set(key, db.export());
      db.close();
    }
    const db = new SQL.Database(snapshots.get(key));
    const outs = [];
    for (const script of m.scripts) {
      const out = { tables: [] };
      const t0 = performance.now();
      try { exec(db, script, out); } catch (err) { out.error = String(err && err.message ? err.message : err); }
      out.ms = performance.now() - t0;
      outs.push(out);
    }
    db.close();
    postMessage({ id: m.id, outs });
  } catch (err) {
    postMessage({ id: m.id, failed: String(err && err.message ? err.message : err) });
  }
};
`;

type Pending = { resolve: (o: ScriptOut[]) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };

/** One SQLite engine in a worker. Call `runner` to check missions; `stop` when the page closes. */
export class BrowserSql {
    private worker: Worker | null = null;
    private next = 1;
    private pending = new Map<number, Pending>();
    onTimeout?: () => void;

    private start() {
        const url = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
        const w = new Worker(url);
        URL.revokeObjectURL(url);
        w.postMessage({ type: "seeds", seeds: SEEDS });
        w.onmessage = (e: MessageEvent) => {
            const { id, outs, failed } = e.data as { id: number; outs?: ScriptOut[]; failed?: string };
            const p = this.pending.get(id);
            if (!p) return;
            clearTimeout(p.timer);
            this.pending.delete(id);
            if (failed) p.reject(new Error(failed));
            else p.resolve(outs!);
        };
        w.onerror = (e) => {
            for (const p of this.pending.values()) {
                clearTimeout(p.timer);
                p.reject(new Error(e.message || "SQLite could not start. It needs an internet connection the first time."));
            }
            this.pending.clear();
        };
        this.worker = w;
    }

    /** Load the engine and build the shop database, so the first Run is quick */
    async warmUp() {
        await this.runner("main", undefined, ["SELECT 1"]);
    }

    runner: Runner = (dataset: Dataset, setup, scripts) => {
        if (!this.worker) this.start();
        const id = this.next++;
        return new Promise<ScriptOut[]>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(id);
                this.worker?.terminate();
                this.worker = null;
                this.onTimeout?.();
                reject(new Error(`The query ran for more than ${TIMEOUT_MS / 1000} seconds, so I stopped it. Is a recursive WITH missing its stop condition, or is a join missing its ON?`));
            }, TIMEOUT_MS + 6000);
            this.pending.set(id, { resolve, reject, timer });
            this.worker!.postMessage({ id, dataset, setup: setup ? splitStatements(setup) : [], scripts: scripts.map(splitStatements) });
        });
    };

    stop() {
        this.worker?.terminate();
        this.worker = null;
        for (const p of this.pending.values()) clearTimeout(p.timer);
        this.pending.clear();
    }
}
