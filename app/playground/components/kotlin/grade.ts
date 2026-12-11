// Kotlin Quest: grade a mission. The player's code runs against hidden tests, like an online judge.
import type { Case, KMission } from "./kit";
import { runKotlin, type RunResult } from "./run";

export type Grade = {
    passed: boolean;
    message: string;
    /** the run that is shown to the player: the first test */
    shown: RunResult;
    /** the main that the first test uses (fn missions) */
    shownMain?: string;
    /** a failing test, for the "expected / got" panel */
    failed?: { main?: string; stdin?: string; expected: string; got: string };
};

export const norm = (s: string) =>
    s
        .replace(/\r/g, "")
        .split("\n")
        .map((l) => l.trimEnd())
        .join("\n")
        .trimEnd();

export const sourceFor = (m: KMission, code: string, c: Case) => (m.kind === "fn" ? code.trimEnd() + "\n\n" + (c.main ?? "fun main() {}\n") : code);
const stripComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

export function errorText(r: RunResult): string {
    const e = r.error;
    if (!e) return "";
    if (e.kind === "runtime") return e.message + (e.line ? ` (line ${e.line})` : "");
    const label = e.kind === "syntax" ? "Syntax error" : e.kind === "unsupported" ? "Not supported here" : "Compile error";
    return `${label}${e.line ? ` on line ${e.line}` : ""}: ${e.message}`;
}

export function gradeMission(m: KMission, code: string): Grade {
    let first: RunResult | null = null;
    for (const c of m.cases) {
        const r = runKotlin(sourceFor(m, code, c), { stdin: c.stdin });
        first ??= r;
        if (r.error) {
            if (r.error.kind !== "runtime") return { passed: false, message: errorText(r), shown: first, shownMain: m.cases[0].main };
            return { passed: false, message: `Your program crashed on a test. ${errorText(r)}`, shown: first, shownMain: m.cases[0].main, failed: { main: c.main, stdin: c.stdin, expected: c.out, got: r.out } };
        }
        if (norm(r.out) !== norm(c.out)) {
            return { passed: false, message: m.cases.length > 1 && c !== m.cases[0] ? "Almost. It works on the first test, but a hidden test gives a different answer." : "The output is not what the test expects yet.", shown: first, shownMain: m.cases[0].main, failed: { main: c.main, stdin: c.stdin, expected: c.out, got: r.out } };
        }
    }
    const plain = stripComments(code);
    for (const rule of m.need ?? []) if (!rule.re.test(plain)) return { passed: false, message: rule.why, shown: first!, shownMain: m.cases[0].main };
    for (const rule of m.ban ?? []) if (rule.re.test(plain)) return { passed: false, message: rule.why, shown: first!, shownMain: m.cases[0].main };
    return { passed: true, message: "All tests pass.", shown: first!, shownMain: m.cases[0].main };
}
