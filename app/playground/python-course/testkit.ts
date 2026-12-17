// Runs Python course missions with real python3: the starter must NOT pass, the solution must, and some
// plausible wrong answers must be rejected. Needs python3 on the PATH.
import { spawnSync } from "node:child_process";
import { HARNESS, type RunRequest, type RunResult } from "../python-captain/harness";
import type { PyMission } from "./kit";

export function run(req: RunRequest): RunResult {
    const script = `${HARNESS}\nimport sys\nprint(run_mission_json(sys.stdin.read()))`;
    const p = spawnSync("python3", ["-c", script], { input: JSON.stringify(req), encoding: "utf8", timeout: 15_000 });
    if (p.error && (p.error as NodeJS.ErrnoException).code === "ETIMEDOUT") return { output: "", error: "", passed: false, message: "timed out" };
    if (p.status !== 0) throw new Error(`python3 failed: ${p.stderr || p.error}`);
    return JSON.parse(p.stdout) as RunResult;
}

export type Wrong = [id: string, why: string, code: string];

export function runCourse(name: string, missions: PyMission[], wrong: Wrong[], opts: { worlds: number; minPerWorld?: number }) {
    let failed = 0;
    const fail = (msg: string) => {
        failed++;
        console.log(`✗ ${msg}`);
    };
    const ids = missions.map((m) => m.id);
    for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) fail(`duplicate mission id ${id}`);
    for (let w = 0; w < opts.worlds; w++) if (missions.filter((m) => m.world === w).length < (opts.minPerWorld ?? 3)) fail(`world ${w} has too few missions`);
    const answers = new Set<number>();
    for (const [i, m] of missions.entries()) {
        const label = `mission ${i + 1} ${m.id}`;
        if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2) fail(`${label}: bad quiz`);
        answers.add(m.quiz.answer);
        if (!m.story || !m.goal || !m.hint || !m.learned) fail(`${label}: missing text`);
        const starter = run({ code: m.starter, check: m.check });
        if (starter.passed) fail(`${label}: the starter code already passes`);
        if (starter.error) fail(`${label}: the starter has an error: ${starter.error}`);
        const solved = run({ code: m.solution, check: m.check });
        if (!solved.passed) fail(`${label}: solution fails. ${solved.error || solved.message}`);
    }
    if (answers.size !== 3) fail("quiz answers are not spread over the three positions");
    for (const [id, why, code] of wrong) {
        const m = missions.find((x) => x.id === id);
        if (!m) {
            fail(`no mission ${id}`);
            continue;
        }
        const r = run({ code, check: m.check });
        if (r.passed) fail(`${id}: a wrong answer was accepted (${why})`);
    }
    console.log(failed ? `${failed} failure(s)` : `${name}: all ${missions.length} missions pass with their solutions, and ${wrong.length} wrong answers are rejected`);
    process.exit(failed ? 1 : 0);
}
