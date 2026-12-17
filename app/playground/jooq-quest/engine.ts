// jOOQ Quest: the entry point. Reads Java that uses jOOQ, runs it against SQLite, and reports what jOOQ would show:
// the SQL it renders (with ? markers and bind values), the console output, the rows of the last SELECT, and an error
// worded like javac or like a Java stack trace when something is wrong.
//
// The Java that this understands is a subset, described at the top of missions.ts ("What this game understands").

import type { JDb, Table } from "./db";
import { Interp, type LogEntry } from "./interp";
import { JError, parseJava, type ErrKind } from "./java-parse";

export type { JDb, Table } from "./db";
export type { LogEntry } from "./interp";
export type RunError = { kind: ErrKind; message: string; line: number; col: number; exception?: string; detail: string[] };
export type RunResult = {
    error?: RunError;
    /** what System.out printed, in order */
    stdout: string[];
    /** every statement sent to SQLite, in order (and the transaction steps) */
    log: LogEntry[];
    /** the rows of the last SELECT */
    lastRows: Table | null;
    /** things worth saying that are not errors, e.g. a query that was built but never executed */
    notes: string[];
};

export function runProgram(code: string, db: JDb): RunResult {
    const ip = new Interp(db);
    const notes = () => ip.queries.filter((q) => !q.used).map((q) => `Line ${q.line}: a query was built but never executed. Add execute() (or fetch()) at the end, or nothing happens.`);
    try {
        ip.load(parseJava(code));
        ip.runMain();
        ip.flush();
    } catch (e) {
        ip.flush();
        const err: RunError =
            e instanceof JError
                ? { kind: e.kind, message: e.message, line: e.line, col: e.col, exception: e.exception, detail: e.detail }
                : { kind: "runtime", message: `Something went wrong inside the game: ${(e as Error).message}`, line: 0, col: 0, exception: "InternalError", detail: [] };
        const compile = err.kind !== "runtime";
        return { error: err, stdout: compile ? [] : ip.stdout, log: compile ? [] : ip.log, lastRows: compile ? null : ip.lastRows, notes: compile ? [] : notes() };
    }
    return { stdout: ip.stdout, log: ip.log, lastRows: ip.lastRows, notes: notes() };
}

/** The error as the player sees it: javac style for compile errors, a stack trace first line for exceptions */
export function describeError(e: RunError, source: string): string {
    const at = e.line ? ` (line ${e.line})` : "";
    switch (e.kind) {
        case "syntax":
        case "compile": {
            const src = (source.split("\n")[e.line - 1] ?? "").replace(/\t/g, "    ");
            const out = [`Main.java:${e.line}: error: ${e.message}`];
            if (e.line > 0) out.push(src, " ".repeat(Math.max(0, e.col - 1)) + "^");
            out.push(...e.detail, "1 error");
            return out.join("\n");
        }
        case "unsupported":
            return `This game understands a part of Java and jOOQ, and this is outside it${at}. ${e.message}`;
        case "runtime": {
            if (e.exception === "") return `Error: ${e.message}`;
            const name = e.exception ?? "java.lang.Exception";
            return `Exception in thread "main" ${name}${e.message ? `: ${e.message}` : ""}${e.line ? `\n\tat Main.main(Main.java:${e.line})` : ""}`;
        }
    }
}

export const printed = (r: RunResult) => r.stdout.filter((l) => !l.startsWith("(stderr) "));
export const selectCount = (r: RunResult) => r.log.filter((l) => l.kind === "select" || l.kind === "plain").length;
