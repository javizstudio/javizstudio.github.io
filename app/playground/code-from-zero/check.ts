// Checks a mission: runs the player's code on the example and on hidden inputs, and compares what it prints.

import { ZeroError } from "./errors";
import { run, type RunResult } from "./interp";
import { sourceFor, type Case, type ZeroMission } from "./missions";

export type Verdict = {
    passed: boolean;
    message: string;
    /** A runtime or syntax error, with the line counted inside the player's own code (0 when it is in the given lines) */
    error?: ZeroError;
    errorLine?: number;
    /** Index of the case that failed (0 is the example the player sees) */
    failedCase?: number;
};

const stripComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/** Which line of the player's code an error line belongs to. 0 means it is in the given lines. */
export function codeLine(c: Case, code: string, line: number): number {
    const { codeLines } = sourceFor(c, code);
    return line >= 1 && line <= codeLines ? line : 0;
}

export function describeGiven(c: Case): string {
    return [c.pre, c.post].filter(Boolean).join("\n");
}

/** Run the whole program of one case (used for checking and for the step-by-step view) */
export function runCase(c: Case, code: string, trace = false): { result: RunResult; src: string } {
    const { src, firstLine } = sourceFor(c, code);
    return { result: run(src, { trace, firstLine }), src };
}

export function checkMission(m: ZeroMission, code: string): Verdict {
    const plain = stripComments(code);
    if (plain.trim() === "") return { passed: false, message: "There is no code yet. Write your instructions in the code box, then press Run." };
    for (let i = 0; i < m.cases.length; i++) {
        if (i === 1) {
            // the example works; now the code must really use the idea of the mission, not just print the answer
            for (const n of m.needs ?? []) {
                if (!n.re.test(plain)) return { passed: false, message: n.why };
            }
        }
        const c = m.cases[i];
        const { result } = runCase(c, code);
        if (result.error) {
            return { passed: false, message: i === 0 ? result.error.message : `Your code works for the example, but it stopped with an error when I tried other values: ${result.error.message}`, error: result.error, errorLine: codeLine(c, code, result.error.line), failedCase: i };
        }
        const got = result.output.join("\n");
        const want = c.out.join("\n");
        if (got !== want) {
            const showGot = result.output.length ? result.output.join("\n") : "(nothing)";
            const showWant = c.out.length ? c.out.join("\n") : "(nothing)";
            if (i === 0) {
                const hint = result.output.length === 0 ? " Remember to show something with console.log." : "";
                return { passed: false, message: `Not yet. Your program showed:\n${showGot}\n\nIt should show:\n${showWant}${hint}`, failedCase: 0 };
            }
            return {
                passed: false,
                message: `Your code works for the example, but not for other values. I tried this:\n${describeGiven(c)}\n\nYour program showed:\n${showGot}\n\nIt should show:\n${showWant}\n\nWrite code that works for any value, not only for the example.`,
                failedCase: i,
            };
        }
    }
    for (const n of m.needs ?? []) {
        if (!n.re.test(plain)) return { passed: false, message: n.why };
    }
    return { passed: true, message: "All checks passed, including the hidden ones." };
}
