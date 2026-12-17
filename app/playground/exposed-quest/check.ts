// Exposed Quest: decides whether a mission is done. The player's Kotlin runs on the town data, then on hidden data with
// the same tables. The mission's own solution runs on the same data, and the two must agree on what the mission asks:
// the rows read, the text printed, and the state of the database afterwards.

import { compareTables } from "../sql-quest/check";
import type { Dataset, Start } from "./data";
import { seedSql } from "./data";
import { describeError, runProgram, type Db, type RunResult, type Table } from "./engine";

export type MakeDb = (seed: string) => Db & { close?: () => void };

export type Check = {
    /** what must match the solution: the rows of the last SELECT, the printed text, the database afterwards */
    compare: ("rows" | "stdout" | "state")[];
    ordered?: boolean;
    /** SQL that reads the database after the program ran (for "state") */
    probes?: string[];
    /** the program may send at most this many SELECT statements */
    maxSelects?: number;
    /** anything else: return a message if the run is not right */
    custom?: (player: RunResult, solution: RunResult) => string | null;
};

export type Runnable = { id: string; solution: string; start: Start; prelude: string; check: Check; uses?: { re: RegExp; why: string }[]; avoid?: { re: RegExp; why: string }[] };

export type Verdict = { passed: boolean; message: string; run?: RunResult };

const SQL_PREFIX = "SQL: ";
/** the lines the program printed itself (without the logger's SQL: lines) */
export const printed = (r: RunResult) => r.stdout.filter((l) => !l.startsWith(SQL_PREFIX));
export const selectCount = (r: RunResult) => r.sql.filter((s) => s.kind === "select").length;

/** The player's code without comments and string contents, for "did they use X" checks */
export const codeOnly = (kt: string) => kt.replace(/\/\/[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/"(?:[^"\\]|\\.)*"/g, '""');

function runOn(m: Runnable, code: string, dataset: Dataset, mk: MakeDb) {
    const db = mk(seedSql(m.start, dataset));
    const run = runProgram(code, db, m.prelude);
    const probes = (m.check.probes ?? []).map((p) => {
        try {
            return db.query(p);
        } catch (e) {
            return { columns: ["error"], rows: [[(e as Error).message]] } as Table;
        }
    });
    db.close?.();
    return { run, probes };
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Check the player's code. Returns the run on the town data, to show in the game. */
export async function checkMission(m: Runnable, code: string, mk: MakeDb): Promise<Verdict> {
    if (!code.trim()) return { passed: false, message: "Write some Kotlin first." };
    let shown: RunResult | undefined;
    for (const dataset of ["main", "hidden"] as const) {
        const mine = runOn(m, code, dataset, mk);
        const want = runOn(m, m.solution, dataset, mk);
        if (dataset === "main") shown = mine.run;
        if (want.run.error) throw new Error(`the solution of ${m.id} fails on ${dataset}: ${describeError(want.run.error)}`);
        const fail = (why: string): Verdict => ({ passed: false, run: shown, message: dataset === "main" ? why : `It works on the town data, but not on other data with the same tables: ${why} Use the data in the tables, not values typed by hand.` });
        if (mine.run.error) return { passed: false, run: shown, message: describeError(mine.run.error) };
        const c = m.check;
        if (c.compare.includes("rows")) {
            if (!mine.run.lastRows) return fail("Your code did not read any rows. Use selectAll() or select(...) and then loop over the result.");
            const diff = compareTables(mine.run.lastRows, want.run.lastRows!, { ordered: c.ordered });
            if (diff) return fail(diff);
        }
        if (c.compare.includes("stdout")) {
            const sort = (l: string[]) => (c.ordered ? l : [...l].sort());
            const [got, exp] = [sort(printed(mine.run)), sort(printed(want.run))];
            if (!same(got, exp)) {
                const bag = (l: string[]) => l.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());
                const [bg, be] = [bag(got), bag(exp)];
                const extra = got.find((l) => (bg.get(l) ?? 0) > (be.get(l) ?? 0));
                const missing = exp.find((l) => (be.get(l) ?? 0) > (bg.get(l) ?? 0));
                if (got.length === 0) return fail("Your code printed nothing. Use println(...) to show the result.");
                const parts = [`The printed text is not right yet (${got.length} line${got.length === 1 ? "" : "s"} printed, ${exp.length} expected).`];
                if (extra !== undefined) parts.push(`This line should not be there: "${extra}".`);
                if (missing !== undefined) parts.push(`This line is missing: "${missing}".`);
                if (extra === undefined && missing === undefined) parts.push("The lines are right, but in the wrong order.");
                return fail(parts.join(" "));
            }
        }
        if (c.compare.includes("state")) {
            for (let i = 0; i < mine.probes.length; i++) {
                const diff = compareTables(mine.probes[i], want.probes[i], { ordered: false });
                if (diff) return fail(`After your code ran, the database is not right yet (${(c.probes ?? [])[i].replace(/\s+/g, " ")}). ${diff}`);
            }
        }
        if (c.maxSelects !== undefined && selectCount(mine.run) > c.maxSelects) return fail(`Your code sent ${selectCount(mine.run)} SELECT statements. It should send at most ${c.maxSelects}. Look at the SQL panel: which statement repeats?`);
        const why = c.custom?.(mine.run, want.run);
        if (why) return fail(why);
    }
    const plain = codeOnly(code);
    for (const { re, why } of m.uses ?? []) if (!re.test(plain)) return { passed: false, message: why, run: shown };
    for (const { re, why } of m.avoid ?? []) if (re.test(plain)) return { passed: false, message: why, run: shown };
    return { passed: true, message: "", run: shown };
}
