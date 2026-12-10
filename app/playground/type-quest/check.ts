// Checks a player's answer to a Type Quest mission with the small engine. No React, no browser APIs.
import { checkProgram, type CheckResult, type Diag } from "./engine";
import type { Rule, TqMission } from "./missions";
import { identical, show, type Type } from "./types";

export type Problem = { where: "code" | "tests"; line: number; message: string; source: string };
export type Verdict = {
    passed: boolean;
    /** one short message for the player */
    message: string;
    problems: Problem[];
    /** hover missions: for each name, whether the answer was right */
    marks?: boolean[];
};

const DEFAULT_FORBID: Rule[] = [
    { re: /\bany\b/, why: "any switches the checker off. Use a real type." },
    { re: /\btype\s+(Expect|Equal)\b/, why: "Expect and Equal are the tests. Do not redefine them." },
    { re: /\binterface\s+(Expect|Equal)\b/, why: "Expect and Equal are the tests. Do not redefine them." },
];

/** the code with comments removed, so a word inside a comment does not count */
export const stripComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");

/** The whole program: the player's code, then the locked tests. */
export function programOf(m: TqMission, code: string): { text: string; userLines: number } {
    const base = code.endsWith("\n") ? code : code + "\n";
    return { text: base + (m.locked ?? ""), userLines: base.split("\n").length - 1 };
}

/** Run the engine on the player's code plus the tests, and sort the problems into code and tests. */
export function runMission(m: TqMission, code: string): { result: CheckResult; problems: Problem[] } {
    const { text, userLines } = programOf(m, code);
    const result = checkProgram(text);
    const lines = text.split("\n");
    const lockedLines = (m.locked ?? "").split("\n");
    const problems: Problem[] = result.errors.map((d: Diag) =>
        d.line <= userLines
            ? { where: "code", line: d.line, message: d.message, source: (lines[d.line - 1] ?? "").trim() }
            : { where: "tests", line: d.line - userLines, message: d.message, source: (lockedLines[d.line - userLines - 1] ?? "").trim() },
    );
    return { result, problems };
}

/** Who is allowed to appear in the answer: identifiers the expected display itself uses */
const IDENT = /[A-Za-z_$][A-Za-z0-9_$]*/g;
const TYPE_WORDS = new Set(["readonly", "keyof", "string", "number", "boolean", "null", "undefined", "unknown", "never", "any", "void", "true", "false", "object", "bigint", "symbol", "Promise", "Array"]);

export function checkHover(m: TqMission, answers: string[]): Verdict {
    const asks = m.asks ?? [];
    const { result, problems } = runMission(m, m.starter);
    const marks: boolean[] = [];
    const bad: Problem[] = [];
    asks.forEach((name, i) => {
        const text = (answers[i] ?? "").trim();
        const expected = result.hover(name) ?? "";
        const want = result.typeOf(name);
        let ok = false;
        let why = "";
        if (!text) why = "Type an answer.";
        else if (/\btypeof\b/.test(text)) why = "Write the type itself, not typeof.";
        else {
            const allowed = new Set(expected.match(IDENT) ?? []);
            const usesName = (text.match(IDENT) ?? []).find((w) => result.names.includes(w) && !allowed.has(w) && !TYPE_WORDS.has(w));
            if (usesName) why = `Write the type itself. '${usesName}' is a name from the code.`;
            else {
                const probe = checkProgram(`${m.starter}\ntype __Answer = ${text};\n`);
                const own = probe.errors.find((e) => e.line > m.starter.split("\n").length - 1);
                const got = probe.typeOf("__Answer");
                if (own) why = `That is not a valid type: ${own.message.split("\n")[0]}`;
                else if (!got || !want) why = "I could not read that type.";
                else ok = identical(got, want) || show(got, true) === expected;
                if (!ok && !why) why = "Not quite.";
            }
        }
        marks.push(ok);
        if (!ok) bad.push({ where: "code", line: i + 1, message: `${name}: ${why}`, source: text });
    });
    const passed = marks.length === asks.length && marks.every(Boolean) && problems.filter((p) => p.where === "code").length === 0;
    return { passed, message: passed ? "All hovers match." : bad[0]?.message ?? "Check your answers.", problems: bad, marks };
}

export function checkMission(m: TqMission, code: string, answers: string[] = []): Verdict {
    if (m.kind === "hover") return checkHover(m, answers);
    const { problems } = runMission(m, code);
    if (problems.length) {
        const first = problems[0];
        return { passed: false, message: first.where === "tests" ? `A test fails: ${first.message.split("\n")[0]}` : `Line ${first.line}: ${first.message.split("\n")[0]}`, problems };
    }
    const bare = stripComments(code);
    const directives = (s: string) => (s.match(/@ts-(ignore|nocheck|expect-error)/g) ?? []).length;
    if (directives(code) > directives(m.starter)) return { passed: false, message: "Do not silence the checker with a comment.", problems: [] };
    for (const r of [...DEFAULT_FORBID, ...(m.forbid ?? [])]) if (r.re.test(bare)) return { passed: false, message: r.why, problems: [] };
    for (const r of m.require ?? []) if (!r.re.test(code)) return { passed: false, message: r.why, problems: [] };
    return { passed: true, message: "It type-checks.", problems: [] };
}

/** Name and type of everything declared at the top level, for the "what is the type of..." chips */
export function declaredTypes(m: TqMission, code: string): { name: string; type: string }[] {
    const { result } = runMission(m, code);
    return result.names.flatMap((name) => {
        const t: string | undefined = result.hover(name);
        return t === undefined ? [] : [{ name, type: t }];
    });
}
export type { Type };
