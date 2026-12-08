// Exposed Quest: the entry point. Reads Kotlin Exposed code, runs it against SQLite, and reports what Exposed would
// print: the SQL it generates, the console output, the last rows read, and a friendly error when something is wrong.
//
// The Kotlin that this understands is a subset, described in missions.ts ("What this game understands").

import { KError, parseProgram, type ErrorKind } from "./kotlin-parse";
import { KNOWN_IMPORTS, Session, type SqlKind, type TxLog } from "./interp";
import { compileErr, type Db, type Table } from "./model";

export type { Db, Table } from "./model";
export type RunError = { kind: ErrorKind; message: string; line: number; exception?: string };
export type RunResult = {
    error?: RunError;
    /** what println and the SQL logger printed, in order */
    stdout: string[];
    /** every statement sent to SQLite, in order */
    sql: { sql: string; kind: SqlKind }[];
    /** the rows of the last SELECT */
    lastRows: Table | null;
    transactions: TxLog[];
};

const OLD_PACKAGE = /^org\.jetbrains\.exposed\.(sql|dao|jdbc)\b/;

function checkImports(imports: { path: string; star: boolean; line: number }[]) {
    for (const i of imports) {
        if (OLD_PACKAGE.test(i.path)) throw compileErr(`Unresolved reference: ${i.path}. Exposed 1.x moved its packages to org.jetbrains.exposed.v1.* (core, jdbc, dao). For example: import org.jetbrains.exposed.v1.jdbc.*`, i.line);
        const dot = i.path.lastIndexOf(".");
        const pkg = i.star ? i.path : i.path.slice(0, dot);
        const name = i.star ? "*" : i.path.slice(dot + 1);
        const known = KNOWN_IMPORTS[pkg];
        if (!known || (name !== "*" && !known.includes(name))) {
            throw compileErr(`Unresolved reference: ${i.path}${i.star ? ".*" : ""}. This game understands imports from org.jetbrains.exposed.v1.core, core.dao.id, jdbc, jdbc.transactions and dao, and java.sql.Connection.`, i.line);
        }
    }
}

/**
 * Run a Kotlin file against `db`. `prelude` is extra Kotlin that is part of the project (the tables), so it does not
 * need imports. The database must already be empty or seeded; this function never builds it.
 */
export function runProgram(code: string, db: Db, prelude = ""): RunResult {
    const s = new Session(db);
    const fail = (e: unknown): RunResult => {
        const err: RunError = e instanceof KError ? { kind: e.kind, message: e.message, line: e.line, exception: e.exception } : { kind: "runtime", message: `Something went wrong inside the game: ${(e as Error).message}`, line: 0, exception: "InternalError" };
        const compile = err.kind !== "runtime";
        return { error: err, stdout: compile ? [] : s.stdout, sql: compile ? [] : s.sqlLog, lastRows: compile ? null : s.lastRows, transactions: s.txLog };
    };
    try {
        if (prelude) {
            const pre = parseProgram(prelude, true);
            s.load(pre.decls);
        }
        const prog = parseProgram(code, false);
        s.imports = prog.imports;
        checkImports(prog.imports);
        s.load(prog.decls);
        s.runMain();
    } catch (e) {
        return fail(e);
    }
    return { stdout: s.stdout, sql: s.sqlLog, lastRows: s.lastRows, transactions: s.txLog };
}

/** The first line a player sees for an error: what kind, where, and what to do */
export function describeError(e: RunError): string {
    const at = e.line ? ` (line ${e.line})` : "";
    switch (e.kind) {
        case "syntax":
            return `Kotlin cannot read this${at}: ${e.message}`;
        case "unsupported":
            return `This game understands a part of Kotlin and Exposed, and this is outside it${at}. ${e.message}`;
        case "compile":
            return `The Kotlin compiler would stop here${at}: ${e.message}`;
        case "runtime": {
            const name = e.exception ? (e.exception.includes(".") ? e.exception : `java.lang.${e.exception}`) : "java.lang.Exception";
            return `Exception in thread "main" ${name}: ${e.message}`;
        }
    }
}
