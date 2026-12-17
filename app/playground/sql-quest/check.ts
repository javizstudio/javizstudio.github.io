// SQL Quest: runs the player's SQL and decides whether a mission is done. The same code runs in the browser (SQLite
// compiled to WebAssembly, in a worker) and in the tests (Node's built-in SQLite), so both agree on every answer.

import type { Dataset } from "./data";

export type Cell = string | number | null;
export type Table = { columns: string[]; rows: Cell[][] };
/** What running one script gave: a table for every statement that returns rows, or the first error */
export type ScriptOut = { tables: Table[]; error?: string; ms?: number };
/** Builds a fresh database (`dataset` + `setup`) and runs the scripts one after another in it */
export type Runner = (dataset: Dataset, setup: string | undefined, scripts: string[]) => Promise<ScriptOut[]>;

/** Split SQL into statements on `;`, but not inside quotes, comments or a trigger's BEGIN ... END */
export function splitStatements(sql: string): string[] {
    const out: string[] = [];
    let cur = "";
    let i = 0;
    let depth = 0;
    while (i < sql.length) {
        const c = sql[i];
        const two = sql.slice(i, i + 2);
        if (two === "--") {
            const end = sql.indexOf("\n", i);
            i = end < 0 ? sql.length : end;
            continue;
        }
        if (two === "/*") {
            const end = sql.indexOf("*/", i + 2);
            i = end < 0 ? sql.length : end + 2;
            cur += " ";
            continue;
        }
        if (c === "'" || c === '"' || c === "`" || c === "[") {
            const close = c === "[" ? "]" : c;
            let j = i + 1;
            while (j < sql.length) {
                if (sql[j] === close) {
                    if (close !== "]" && sql[j + 1] === close) j += 2;
                    else break;
                } else j++;
            }
            cur += sql.slice(i, j + 1);
            i = j + 1;
            continue;
        }
        if (/[A-Za-z_]/.test(c) && !/[A-Za-z0-9_]/.test(sql[i - 1] ?? " ")) {
            const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(sql.slice(i))![0];
            const up = word.toUpperCase();
            if (up === "BEGIN" && /\bCREATE\s+(TEMP\s+|TEMPORARY\s+)?TRIGGER\b/i.test(cur)) depth++;
            else if (up === "END" && depth > 0) depth--;
            cur += word;
            i += word.length;
            continue;
        }
        if (c === ";" && depth === 0) {
            if (cur.trim()) out.push(cur.trim());
            cur = "";
            i++;
            continue;
        }
        cur += c;
        i++;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
}

/** The SQL without comments and string contents, upper case: for "did they use X" checks */
export function codeOnly(sql: string): string {
    return sql
        .replace(/--[^\n]*/g, " ")
        .replace(/\/\*[\s\S]*?\*\//g, " ")
        .replace(/'(?:[^']|'')*'/g, "''")
        .toUpperCase();
}

export type Check =
    /** the last table the player's SQL returns must equal the solution's */
    | { kind: "result"; ordered?: boolean; names?: boolean }
    /** after running the player's SQL, these queries must give what they give after the solution */
    | { kind: "state"; probes: string[] }
    /** the query plan of `probe` (or of the player's last query) must look like this */
    | { kind: "plan"; probe?: string; match: { re: RegExp; why: string }[]; avoid?: { re: RegExp; why: string }[]; sameResult?: boolean }
    /** anything else: look at the outputs of the player's SQL and some probes, return a message if it is not right */
    | { kind: "custom"; probes: string[]; test: (player: ScriptOut, probes: ScriptOut[]) => string | null };

export type SqlMission = {
    id: string;
    solution: string;
    check: Check;
    /** SQL run after the seed, for both the player and the solution (e.g. an index that already exists) */
    setup?: string;
    /** the SQL must contain these (on code, not strings) */
    uses?: { re: RegExp; why: string }[];
    /** the SQL must not contain these */
    avoid?: { re: RegExp; why: string }[];
};

export type Verdict = { passed: boolean; message: string; shown?: Table; error?: string };

const norm = (v: Cell): Cell => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v);
const key = (row: Cell[]) => JSON.stringify(row.map(norm));
const show = (row: Cell[]) => `(${row.map((v) => (v === null ? "NULL" : typeof v === "string" ? `'${v}'` : String(norm(v)))).join(", ")})`;

/** Compare two tables. Returns null if they match, otherwise what is different, in words. */
export function compareTables(got: Table, want: Table, opts: { ordered?: boolean; names?: boolean } = {}): string | null {
    if (got.columns.length !== want.columns.length) return `Your result has ${got.columns.length} column${got.columns.length === 1 ? "" : "s"} (${got.columns.join(", ")}), but ${want.columns.length} are needed${opts.names ? ` (${want.columns.join(", ")})` : ""}.`;
    if (opts.names) {
        const bad = want.columns.findIndex((c, i) => c.toLowerCase() !== got.columns[i].toLowerCase());
        if (bad >= 0) return `Column ${bad + 1} should be called ${want.columns[bad]}, not ${got.columns[bad]}. Use AS to name it.`;
    }
    const g = got.rows.map(key);
    const w = want.rows.map(key);
    if (opts.ordered && JSON.stringify(g) === JSON.stringify(w)) return null;
    const count = (xs: string[]) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());
    const [cg, cw] = [count(g), count(w)];
    const missing = want.rows.find((r) => (cg.get(key(r)) ?? 0) < (cw.get(key(r)) ?? 0));
    const extra = got.rows.find((r) => (cw.get(key(r)) ?? 0) < (cg.get(key(r)) ?? 0));
    if (!missing && !extra) return opts.ordered ? "The rows are right, but not in the right order. Check your ORDER BY." : null;
    const parts = [`Your result has ${got.rows.length} row${got.rows.length === 1 ? "" : "s"}, the right answer has ${want.rows.length}.`];
    if (missing) parts.push(`Missing, for example: ${show(missing)}.`);
    if (extra) parts.push(`Should not be there, for example: ${show(extra)}.`);
    return parts.join(" ");
}

const friendly = (e: string) =>
    e
        .replace(/^.*?Error:\s*/, "")
        .replace(/ - should this be a string literal in single-quotes\?/, ". (Text goes in 'single quotes'.)")
        .replace(/^no such column: (.*)$/, "There is no column called $1. Look at the Tables tab for the right name.")
        .replace(/^no such table: (.*)$/, "There is no table called $1. Look at the Tables tab.")
        .replace(/^incomplete input$/, "The SQL stops in the middle. Is something missing at the end?");

/** The rows that EXPLAIN QUERY PLAN prints, as text */
export const planText = (t: Table | undefined) => (t ? t.rows.map((r) => String(r[r.length - 1])).join("\n") : "");

/** The player's last SELECT (or WITH) statement, for missions that look at its plan */
export function lastQuery(sql: string): string | undefined {
    return splitStatements(sql)
        .filter((s) => /^(SELECT|WITH)\b/i.test(s.trim()))
        .pop();
}

/** Decide whether the player's SQL completes the mission. Checked on the shop data first, then on the hidden data. */
export async function checkMission(m: SqlMission, sql: string, run: Runner): Promise<Verdict> {
    if (!splitStatements(sql).length) return { passed: false, message: "Write some SQL first." };
    const code = codeOnly(sql);
    let shown: Table | undefined;
    for (const dataset of ["main", "hidden"] as const) {
        const c = m.check;
        const probes = c.kind === "state" ? c.probes : c.kind === "custom" ? c.probes : [];
        let planProbe: string | undefined;
        if (c.kind === "plan") {
            planProbe = c.probe ?? lastQuery(sql);
            if (!planProbe) return { passed: false, message: "Write the SELECT query, so I can look at its plan." };
        }
        const extra = planProbe ? [`EXPLAIN QUERY PLAN ${planProbe}`] : [];
        const [mine, ...after] = await run(dataset, m.setup, [sql, ...probes, ...extra]);
        if (dataset === "main") shown = mine.tables[mine.tables.length - 1];
        if (mine.error) return { passed: false, message: friendly(mine.error), error: friendly(mine.error), shown };
        const failHidden = (why: string): Verdict => (dataset === "main" ? { passed: false, message: why, shown } : { passed: false, message: `It works on this data, but not on other data with the same tables: ${why} Use the data in the tables, not values typed by hand.`, shown });

        if (c.kind === "result" || c.kind === "state" || (c.kind === "plan" && c.sameResult)) {
            const [sol, ...solAfter] = await run(dataset, m.setup, [m.solution, ...probes]);
            if (sol.error) throw new Error(`the solution of ${m.id} fails: ${sol.error}`);
            if (c.kind === "state") {
                for (let i = 0; i < probes.length; i++) {
                    if (after[i].error) return failHidden(friendly(after[i].error!));
                    const diff = compareTables(after[i].tables.at(-1) ?? { columns: [], rows: [] }, solAfter[i].tables.at(-1)!, { ordered: false });
                    if (diff) return failHidden(`After your SQL, ${probes[i].replace(/\s+/g, " ")} is not right yet. ${diff}`);
                }
            } else {
                const got = mine.tables[mine.tables.length - 1];
                if (!got) return { passed: false, message: "Your SQL ran, but it did not return a table. Use SELECT to see rows.", shown };
                const diff = compareTables(got, sol.tables[sol.tables.length - 1], { ordered: c.kind === "result" && !!c.ordered, names: c.kind === "result" && !!c.names });
                if (diff) return failHidden(diff);
            }
        }
        if (c.kind === "plan") {
            const plan = after[after.length - 1];
            if (plan.error) return failHidden(friendly(plan.error));
            const text = planText(plan.tables[0]);
            for (const { re, why } of c.match) if (!re.test(text)) return failHidden(`${why} The plan says: ${text.replace(/\n/g, " · ")}`);
            for (const { re, why } of c.avoid ?? []) if (re.test(text)) return failHidden(`${why} The plan says: ${text.replace(/\n/g, " · ")}`);
        }
        if (c.kind === "custom") {
            const why = c.test(mine, after);
            if (why) return failHidden(why);
        }
    }
    for (const { re, why } of m.uses ?? []) if (!re.test(code)) return { passed: false, message: why, shown };
    for (const { re, why } of m.avoid ?? []) if (re.test(code)) return { passed: false, message: why, shown };
    return { passed: true, message: "", shown };
}
