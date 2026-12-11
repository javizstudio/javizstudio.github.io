// Checks a mission against the learner's code or SVG: runs it headless and asks the mission.
import { runHeadless } from "./runner";
import type { CodeMission, LabMission, SvgMission, Verdict } from "./types";

export type Evaluation = { passed: boolean; message: string; error?: { where: string; message: string; line?: number } };

export function evaluateCode(m: CodeMission, code: string): Evaluation {
    const trace: unknown[] = [];
    const r = runHeadless(code, {
        frames: m.run.frames,
        script: m.run.script,
        seed: m.run.seed ?? 1,
        probe: m.trace ? (g) => trace.push(m.trace!(g)) : undefined,
    });
    if (r.error) return { passed: false, message: `${r.error.where}: ${r.error.message}${r.error.line ? ` (line ${r.error.line})` : ""}`, error: r.error };
    let v: Verdict;
    try {
        v = m.check(r.game!, trace);
    } catch (e) {
        v = `I could not check this: ${(e as Error).message}`;
    }
    return v === null ? { passed: true, message: "" } : { passed: false, message: v };
}

export function evaluateSvg(m: SvgMission, svg: string): Evaluation {
    const v = m.check(svg);
    return v === null ? { passed: true, message: "" } : { passed: false, message: v };
}

export function evaluate(m: LabMission, text: string): Evaluation {
    if (m.kind === "code") return evaluateCode(m, text);
    if (m.kind === "svg") return evaluateSvg(m, text);
    return { passed: true, message: "" };
}

/** The starter with every fix applied */
export function solutionOf(m: CodeMission | SvgMission): string {
    return applyFixes(m.starter, m.fixes);
}

export function applyFixes(starter: string, fixes: Array<[string, string]>, replace?: { index: number; text: string }): string {
    let out = starter;
    fixes.forEach(([from, to], i) => {
        out = out.replace(from, () => (replace && replace.index === i ? replace.text : to));
    });
    return out;
}

export function wrongCodes(m: CodeMission | SvgMission): string[] {
    return m.wrong.map((w) => {
        const [index, text] = typeof w === "string" ? [0, w] : w;
        return applyFixes(m.starter, m.fixes, { index, text });
    });
}
